// 30 Dec 2026 (wave 17, unit "signed"): signed-in chats never ask for a detail the turn already holds as saved; stream answer from what is known; reasons name the student's own data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { signedStreamReply, subjectChoiceNote } from "../src/student/career-facts.js";
import { ownDueAsk, toldHurt } from "../src/student/classify.js";
import { shortlistRemoveAsk } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const fake = (answer: (req: { skillName: string; input: unknown }) => unknown) => ({ kind: "mock", model: "fake", generate: (async (req: { skillName: string; input: unknown }) => answer(req)) as LlmProvider["generate"] } as LlmProvider);
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const told = (key: string, value: string): Fact => ({ key, value, source: "student-confirmed" });
type Say = { spy?: string[]; text: string; facts: Fact[]; over?: Partial<DecideOutput>; messages?: { role: "user" | "assistant"; text: string }[]; lang?: "en" | "hi-Latn" | "hi"; tenant?: string; model?: unknown };
async function say(a: Say) {
  const model = fake((r) => { a.spy?.push(`model:${r.skillName}`); return r.skillName === "kb-general-guidance" ? a.model ?? { answer: "Here is the answer.", inScope: true } : {}; });
  const understand = { provider: fake((r) => { a.spy?.push(`understand:${r.skillName}`); return decided(a.over); }), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand,
    detectLanguage: async () => ({ lang: a.lang ?? "en", script: a.lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: a.tenant ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: a.text,
    memory: { revision: "r1", messages: a.messages ?? [], facts: a.facts } } as never);
  return { message: out.response.message ?? "", ui: JSON.stringify(out.response.ui ?? {}) };
}

// ---- 5. S-13: an intake that is saved is used and named, never asked again ----
const STEPS = "How do I apply for a masters in Germany?";
for (const intake of ["Winter 2027", "October 2027", "September 2027", "Fall 2027", "2027", "Sept 2027"]) {
  test(`w17 S-13: a saved intake "${intake}" is said back on Germany steps and never asked again, whatever the model asks`, async () => {
    const facts = [told("target_intake", intake), told("study_level", "master's"), told("course", "computer science")];
    for (const ask of ["Which intake are you targeting for your master's studies in Germany?", "Which intake are you aiming for?", "When do you want to start?"]) {
      const m = (await say({ text: STEPS, facts, model: { answer: "Applying takes a few steps.", inScope: true, ask, options: ["Winter intake", "Summer intake", "Not sure yet"] } })).message;
      assert.doesNotMatch(m, /Which intake|which intake|kaun se intake|When do you want to start/u, `${intake} / ${ask}\n${m}`);
      // a German season is said back; another one ("Fall 2027") is pinned (w16) never to be said here, but it is saved, so it is not asked for again
      if (/winter|october/iu.test(intake)) assert.match(m, new RegExp(`You saved[^\\n]*${intake}`, "u"), `${intake}\n${m}`);
    }
  });
}
test("w17 S-13: the same in Hindi and Hinglish", async () => {
  const facts = [told("target_intake", "September 2027"), told("study_level", "master's")];
  for (const lang of ["hi-Latn", "hi"] as const) {
    const m = (await say({ text: lang === "hi" ? "जर्मनी में मास्टर्स के लिए आवेदन कैसे करूँ?" : "Germany mein masters ke liye apply kaise karun?", facts, lang, model: { answer: "Kuch steps hain.", inScope: true, ask: "Which intake are you aiming for?" } })).message;
    assert.doesNotMatch(m, /Which intake|kaun se intake|किस इनटेक/u, `${lang}\n${m}`);
  }
});
test("w17 S-13: a saved level, country or course is not asked again by the model's question on a general answer", async () => {
  const facts = [told("target_country", "Germany"), told("study_level", "master's"), told("course", "computer science"), told("target_intake", "September 2027")];
  for (const ask of ["Which country do you want to study in?", "Are you planning a bachelor's or a master's?", "Which course do you want to study?", "Which intake are you aiming for?"]) {
    const m = (await say({ text: "How much does it cost to live there?", facts, model: { answer: "Living costs depend on the city.", inScope: true, ask } })).message;
    assert.doesNotMatch(m, /Which country do you want|bachelor's or a master's|Which course do you want|Which intake/u, `${ask}\n${m}`);
  }
});

// ---- 3. S-29: a corrected value is gone from what the chat remembers ----
const MEM = (facts: Fact[], messages: { role: "user" | "assistant"; text: string }[], text = "What do you remember about me so far?", lang?: "hi-Latn" | "hi") => say({ text, facts, messages, ...(lang ? { lang } : {}) });
test("w17 S-29: after a confirmed correction the old value is not listed, Hinglish too; another row is never removed", async () => {
  const facts = [told("extracurricular", "school robotics club"), told("extracurricular", "coding club"), told("career_goal", "pilot")];
  const before: { role: "user" | "assistant"; text: string }[] = [];
  assert.match((await MEM(facts, before)).message, /school robotics club; coding club/u);
  const proposed = [{ role: "assistant" as const, text: "Here is what I noted:\n- Activity outside class: school robotics club → coding club\nPress Save, or say yes or no." }];
  const after = (await MEM(facts, proposed)).message;
  assert.match(after, /- Activity outside class: coding club\n/u, after);
  assert.doesNotMatch(after, /robotics/u, after);
  assert.match(after, /Career goal: pilot/u);
  // not saved yet (the new value is not among the facts): the old one stays
  const waiting = (await MEM([told("extracurricular", "school robotics club"), told("career_goal", "pilot")], proposed)).message;
  assert.match(waiting, /school robotics club/u, waiting);
  const hl = await MEM(facts, [{ role: "assistant", text: "Maine yeh note kiya:\n- Activity outside class: school robotics club → coding club" }], "mere baare mein kya kya yaad hai", "hi-Latn");
  assert.doesNotMatch(hl.message, /robotics/u, hl.message);
});

test("w17 S-29 review: a refused change hides nothing, a value the site holds stays, and a value put back is back", async () => {
  const both = [told("extracurricular", "school robotics club"), told("extracurricular", "coding club")];
  const change = { role: "assistant" as const, text: "Here is what I noted:\n- Activity outside class: school robotics club → coding club\nPress Save, or say yes or no." };
  for (const no of ["no, I do both", "nahi, dono karta hu", "नहीं, दोनों", "I do both of them"]) {
    assert.match((await MEM(both, [change, { role: "user", text: no }])).message, /robotics/u, no);
  }
  assert.doesNotMatch((await MEM(both, [change, { role: "user", text: "yes" }])).message, /robotics/u);
  // the new value only in a site row, or the old value held by the site: nothing is hidden
  assert.match((await MEM([told("extracurricular", "school robotics club"), { ...told("extracurricular", "coding club"), source: "pathlynks" }], [change])).message, /robotics/u);
  assert.match((await MEM([{ ...told("extracurricular", "school robotics club"), source: "pathlynks" }, told("extracurricular", "coding club")], [change])).message, /robotics/u);
  // coding club, then back to robotics
  const back = (await MEM(both, [change, { role: "user", text: "yes" }, { role: "assistant", text: "Here is what I noted:\n- Activity outside class: coding club → school robotics club\nPress Save, or say yes or no." }, { role: "user", text: "yes" }])).message;
  assert.match(back, /robotics/u, back);
  assert.doesNotMatch(back, /coding club/u, back);
});
test("w17 S-13 review: a question that only sounds like a saved detail is still asked", async () => {
  const facts = [told("target_country", "Germany"), told("study_level", "master's"), told("target_course", "computer science"), told("target_intake", "Fall 2027")];
  const reply = async (ask: string, text = "How much does it cost to live there?") => (await say({ text, facts, model: { answer: "Living costs depend on the city.", inScope: true, ask } })).message;
  for (const ask of ["When do you want to start preparing for the IELTS?", "Which country is better for you: Canada or the UK?", "Which country do you live in right now?", "Which course are you thinking about for the second year?", "Which country do you want to compare Germany with?"]) {
    const m = await reply(ask);
    assert.ok(m.includes(ask), `${ask}\n${m}`);
  }
  for (const ask of ["Which country do you want to study in?", "Which intake are you targeting for your master's studies in Germany?", "When do you want to start?", "Which course do you want to study?"]) {
    const m = await reply(ask);
    assert.ok(!m.includes(ask), `${ask}\n${m}`);
  }
  for (const text of ["I changed my mind about the country, how much does living cost?", "How much does it cost to live in Canada?"]) {
    const m = await reply("Which country do you want to study in?", text);
    assert.ok(text.includes("Canada") || m.includes("Which country do you want to study in?"), `${text}\n${m}`);
  }
});

// ---- 4. S-HI: the stream answer opens with what the profile holds ----
const prof = (key: string, value: string): Fact => ({ key, value, source: "pathlynks" });
test("w17 S-HI: a profile interest and the class open the stream answer, best-fitting stream first with its reason; neutral words; nothing invented without a profile", () => {
  const facts = [prof("interest", "computers"), prof("class", "10")];
  const en = signedStreamReply("I am in class 10. Which stream will suit me?", "en", facts)!.say;
  assert.match(en, /^Going by your interest in computers and your class 10, Science looks like the best place to start\./u, en);
  assert.match(en.split("\n")[1]!, /^- Science: [^\n]*; it fits your interest in computers$/u, en);
  assert.ok(en.indexOf("- Science") < en.indexOf("- Commerce") && en.indexOf("- Commerce") < en.indexOf("- Humanities"), en);
  const hi = signedStreamReply("मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "hi", facts)!.say;
  assert.match(hi, /^आपकी कंप्यूटर में रुचि और कक्षा 10 को देखते हुए साइंस सबसे अच्छी शुरुआत लगती है।/u, hi);
  assert.match(hi, /यह कंप्यूटर में आपकी रुचि से मेल खाता है/u, hi);
  assert.doesNotMatch(hi, /करता है|करती है|सकता हूँ|सकती हूँ/u);
  const hl = signedStreamReply("Main class 10 mein hoon. Mere liye kaun si stream sahi rahegi?", "hi-Latn", facts)!.say;
  assert.match(hl, /^Aapki computers mein ruchi aur class 10 ko dekhte hue Science sabse achhi shuruaat lagti hai\./u, hl);
  // a commerce interest puts Commerce first
  assert.match(signedStreamReply("I am in class 10. Which stream will suit me?", "en", [prof("interest", "accounts")])!.say, /\n- Commerce: [^\n]*; it fits your interest in accounts\n- Science:/u);
  // nothing known: today's generic answer, no lead
  const bare = signedStreamReply("I am in class 10. Which stream will suit me?", "en", [prof("class", "10")])!.say;
  assert.match(bare, /^Here is how the three streams usually look in class 11 and 12:/u, bare);
  assert.doesNotMatch(bare, /Going by|fits your interest/u);
  // a refused liking is no lead
  assert.doesNotMatch(signedStreamReply("I am in class 10. Which stream will suit me?", "en", [prof("interest", "not interested in computers")])!.say, /Going by/u);
});

test("w17 S-HI review: a career goal of the profile is never called an interest, and one liking of a list is named", () => {
  const ask = "I am in class 10. Which stream will suit me?";
  const of = (key: string, value: string) => signedStreamReply(ask, "en", [{ key: "class", value: "10", source: "pathlynks" }, { key, value, source: "pathlynks" }])?.say ?? "";
  for (const key of ["career_goal", "aspiration", "dream_career"]) assert.doesNotMatch(of(key, "software engineer"), /interest in software engineer/u, key);
  for (const list of ["Mathematics, Physics, Chemistry", "Mathematics and Physics", "Mathematics; Art"]) assert.match(of("favourite_subjects", list), /your interest in Mathematics and your class 10/u, list);
});

// ---- w28 (S-13): one question under the steps and the documents, and a saved intake is never asked again ----
// A saved level that differs from the question's makes the plan unusable as a whole, yet the saved intake still must not be asked for.
const W28_FACTS = [told("intake_season", "Winter"), told("degree_level", "bachelor's"), told("target_country", "Germany")];
const ONE_Q = (m: string): number => (m.match(/[?？]/gu) ?? []).length;
test("w28 S-13: a saved Winter intake is never asked again and the apply steps ask for the APS certificate next, three languages", async () => {
  const model = { answer: "Applying takes a few steps.", inScope: true, ask: "Which intake are you planning to target for your master's program?", options: ["Winter intake", "Summer intake", "Not sure yet"] };
  for (const [lang, text, want, notWant] of [["en", STEPS, /APS certificate, or has it not been started yet\?$/u, /Which intake/u],
    ["hi-Latn", "Germany mein masters ke liye apply kaise karun?", /APS certificate hai, ya abhi shuru nahi kiya\?$/u, /Which intake|kaun se intake/u],
    ["hi", "जर्मनी में मास्टर्स के लिए आवेदन कैसे करूँ?", /APS सर्टिफ़िकेट है, या अभी शुरू नहीं किया\?$/u, /Which intake|किस इनटेक/u]] as const) {
    const r = await say({ text, facts: W28_FACTS, lang, model });
    assert.doesNotMatch(r.message, notWant, `${lang}\n${r.message}`);
    assert.match(r.message, want, `${lang}\n${r.message}`);
    assert.equal(ONE_Q(r.message), 1, `${lang}\n${r.message}`);
    assert.doesNotMatch(r.ui, /Winter intake|Summer intake|Not sure yet/u, `${lang} chips ${r.ui}`);
    assert.match(r.ui, /APS/u, `${lang} chips ${r.ui}`);
  }
});
test("w28 S-13: no saved intake keeps the intake question", async () => {
  const model = { answer: "Applying takes a few steps.", inScope: true, ask: "Which intake are you planning to target for your master's program?", options: ["Winter intake", "Summer intake", "Not sure yet"] };
  const r = await say({ text: STEPS, facts: [told("target_country", "Germany")], model });
  assert.match(r.message, /Which intake/u, r.message);
});
test("w28 S-13: the documents list never leaves the language-test buttons without their question", async () => {
  // the student has spoken of the language proof before (no test named), so the fixed "have you taken it" card is not used and only the model's question could close the reply
  const msgs = [{ role: "user" as const, text: `${STEPS} And what about the language requirement?` }, { role: "assistant" as const, text: "Applying to a German university from India, step by step: 1. Pick the course." }];
  const ask = "Which language test are you planning?";
  for (const [lang, text, want, chip] of [["en", "What documents do I need?", /Which language test are you planning: English \(IELTS or TOEFL\) or German\?$/u, /IELTS or TOEFL/u],
    ["hi-Latn", "Germany ke liye kaunse documents chahiye masters ke liye?", /language test dene ka plan bana rahe hain: English \(IELTS ya TOEFL\) ya German\?$/u, /IELTS ya TOEFL/u],
    ["hi", "जर्मनी में मास्टर्स की पढ़ाई के लिए कौन से दस्तावेज़ चाहिए", /भाषा टेस्ट देने की सोच रहे हैं: अंग्रेज़ी \(आईईएलटीएस या टोफेल\) या जर्मन\?$/u, /आईईएलटीएस/u]] as const) {
    const r = await say({ text, facts: W28_FACTS, messages: msgs, lang, model: { answer: `${ask} You need transcripts and a language score.`, inScope: true, ask, options: ["IELTS or TOEFL", "German language test", "Not decided yet"] } });
    assert.match(r.message, want, `${lang}\n${r.message}`);
    assert.equal(ONE_Q(r.message), 1, `${lang}\n${r.message}`);
    assert.match(r.ui, chip, `${lang} ${r.ui}`);
  }
});
test("w28 S-13 (review): a test or an APS certificate the student has already named is not asked about again, three languages", async () => {
  const ask = "Which language test are you planning?", cut = { answer: `${ask} You need transcripts and a language score.`, inScope: true, ask, options: ["IELTS or TOEFL", "German language test", "Not decided yet"] };
  const talk = (words: string) => [{ role: "user" as const, text: `${STEPS} ${words}` }, { role: "assistant" as const, text: "Applying to a German university from India, step by step: 1. Pick the course." }];
  for (const [lang, text, aps] of [["en", "What documents do I need?", /APS certificate, or has it not been started yet\?$/u], ["hi-Latn", "Germany ke liye kaunse documents chahiye masters ke liye?", /APS certificate hai, ya abhi shuru nahi kiya\?$/u], ["hi", "जर्मनी में मास्टर्स की पढ़ाई के लिए कौन से दस्तावेज़ चाहिए", /APS सर्टिफ़िकेट है, या अभी शुरू नहीं किया\?$/u]] as const) {
    const a = await say({ text, facts: W28_FACTS, messages: talk("I have taken IELTS, 7.5."), lang, model: cut });
    assert.match(a.message, aps, `${lang}\n${a.message}`); assert.match(a.ui, /APS/u, a.ui); assert.doesNotMatch(a.ui, /IELTS or TOEFL|IELTS ya TOEFL|आईईएलटीएस या टोफेल/u, a.ui);
    const b = await say({ text, facts: W28_FACTS, messages: talk("I have taken IELTS, 7.5, and my APS certificate is ready."), lang, model: cut });
    assert.doesNotMatch(b.message, /not been started yet|shuru nahi kiya|शुरू नहीं किया|Which language test|kaun sa language test|कौन सा भाषा टेस्ट/u, `${lang}\n${b.message}`);
    assert.doesNotMatch(b.ui, /IELTS or TOEFL|IELTS ya TOEFL|आईईएलटीएस या टोफेल/u, b.ui);
  }
});
test("w28 S-13 (review): the documents list never asks for an intake that is saved, and the steps never ask about an APS certificate already told", async () => {
  const intake = { answer: "You need transcripts and a language score.", inScope: true, ask: "Which intake are you planning to target?", options: ["Winter intake", "Summer intake", "Not sure yet"] };
  const talk = [{ role: "user" as const, text: `${STEPS} I have taken IELTS, 7.5.` }, { role: "assistant" as const, text: "Applying to a German university from India, step by step: 1. Pick the course." }];
  const r = await say({ text: "What documents do I need?", facts: W28_FACTS, messages: talk, model: intake });
  assert.doesNotMatch(r.message, /Which intake/u, r.message); assert.match(r.message, /APS certificate, or has it not been started yet\?$/u, r.message); assert.doesNotMatch(r.ui, /Winter intake/u, r.ui);
  const free = await say({ text: "What documents do I need?", facts: [told("target_country", "Germany")], messages: talk, model: intake });
  assert.match(free.message, /Which intake/u, "with no saved intake the question stays");
  const steps = await say({ text: STEPS, facts: W28_FACTS, messages: [{ role: "user", text: "My APS certificate is ready." }, { role: "assistant", text: "Good to know." }], model: intake });
  assert.doesNotMatch(steps.message, /not been started yet|Which intake/u, steps.message); assert.doesNotMatch(steps.ui, /Winter intake/u, steps.ui);
});

// ---- 31 Dec (w30 subject): a closed ask for Subject Selection is a fixed reply with no model call, personal from what the student told, and shorter the second time ----
const PL = "pathlynks-preprod";
const SUBJECT_ASKS = [["I want to do subject selection", "en"], ["help me with subject selection", "en"], ["mujhe apne subjects choose karne hain", "hi-Latn"], ["मुझे अपने सब्जेक्ट चुनने हैं", "hi"]] as const;
const GENERAL = /Subject Selection on PathLynks is made for this|Iske liye PathLynks par Subject Selection hai|इसके लिए PathLynks पर Subject Selection है/u;
test("w30 subject: a closed ask makes no model call, in three languages, and opens the page", async () => {
  for (const [text, lang] of SUBJECT_ASKS) {
    const spy: string[] = [];
    const r = await say({ text, facts: [], tenant: PL, lang, spy });
    assert.match(r.message, GENERAL, `${text}\n${r.message}`);
    assert.deepEqual(spy.filter((x) => !/safety|screen|guard/iu.test(x)), [], `${text}: ${spy.join(",")}`);
  }
});
test("w30 subject: an ask with a worry, a second question or a country keeps the model path", async () => {
  for (const text of ["I want to do subject selection but I am scared about my marks", "help me with subject selection and tell me the fees in Germany", "subject selection kya hai aur kitna time lagega?", "I want to do subject selection for studying in Canada"]) {
    const spy: string[] = [];
    const r = await say({ text, facts: [], tenant: PL, spy });
    assert.doesNotMatch(r.message, GENERAL, `${text}\n${r.message}`);
    // a worry has its own care route with no decide call; the other texts reach the decide call as before
    if (!/scared/u.test(text)) assert.ok(spy.some((x) => x.startsWith("understand:")), `${text}: ${spy.join(",")}`);
  }
});
test("w30 subject: the reply says what the student told, with the usual subjects, as a suggestion", async () => {
  const facts = [told("interest", "building drones"), told("study", "computer science")];
  const en = (await say({ text: "I want to do subject selection", facts, tenant: PL })).message;
  assert.match(en, /^You told me you like building drones and you want to study computer science\. For those, look at Physics, Maths and Computer Science first\. Subject Selection on PathLynks/u, en);
  const hl = (await say({ text: "mujhe apne subjects choose karne hain", facts, tenant: PL, lang: "hi-Latn" })).message;
  assert.match(hl, /^Aapne bataya ki .*building drones.*\. Inke liye pehle Physics, Maths aur Computer Science dekhiye\./u, hl);
  const hi = (await say({ text: "मुझे अपने सब्जेक्ट चुनने हैं", facts, tenant: PL, lang: "hi" })).message;
  assert.match(hi, /^आपने बताया कि .*। इनके लिए पहले फिजिक्स, गणित और कंप्यूटर साइंस देखिए।/u, hi);
  for (const m of [en, hl, hi]) assert.doesNotMatch(m, /required|must|your results|aapke results|आपके नतीजे|आपके रिज़ल्ट/iu, m);
  const goal = (await say({ text: "help me with subject selection", facts: [told("career_goal", "doctor")], tenant: PL })).message;
  assert.match(goal, /^You told me your goal is doctor\. For those, look at Biology, Chemistry and Physics first\./u, goal);
});
test("w30 subject: nothing mapped or nothing told keeps the general text", async () => {
  for (const facts of [[], [told("interest", "painting")], [told("career_goal", "pilot")], [told("country", "Germany")]]) {
    const m = (await say({ text: "I want to do subject selection", facts, tenant: PL })).message;
    assert.match(m, /^Subject Selection on PathLynks is made for this/u, m);
  }
});
test("w30 subject: the second ask in a row is shorter, says the page is open and asks one question", async () => {
  const first = (await say({ text: "I want to do subject selection", facts: [], tenant: PL })).message;
  for (const [text, lang] of [["help me with subject selection", "en"], ["mujhe apne subjects choose karne hain", "hi-Latn"], ["मुझे अपने सब्जेक्ट चुनने हैं", "hi"]] as const) {
    const m = (await say({ text, facts: [], tenant: PL, lang, messages: [{ role: "user", text: "I want to do subject selection" }, { role: "assistant", text: first }] })).message;
    assert.doesNotMatch(m, GENERAL, m);
    assert.ok(m.length < first.length, m);
    assert.equal((m.match(/[?？]/gu) ?? []).length, 1, m);
    assert.match(m, /open beside the chat|chat ke saath khula|चैट के बगल में खुला/u, m);
  }
  // a third ask after the short one stays short
  const second = (await say({ text: "help me with subject selection", facts: [], tenant: PL, messages: [{ role: "assistant", text: first }] })).message;
  const third = (await say({ text: "help me with subject selection", facts: [], tenant: PL, messages: [{ role: "assistant", text: second }] })).message;
  assert.doesNotMatch(third, GENERAL, third);
});

// ---- 31 Dec (w30 review): what the student took back earlier in the chat is not said back ----
test("w30 review: a detail or goal taken back earlier in this chat is not named in the subject reply", async () => {
  const facts = [told("interest", "building drones"), told("study_plan", "computer science"), told("career_goal", "pilot")];
  const talk = (text: string) => [{ role: "user" as const, text }, { role: "assistant" as const, text: "Okay, noted." }];
  for (const text of ["actually I don't like drones anymore", "I am tired of drones", "mujhe drones ab pasand nahi", "मुझे ड्रोन अब पसंद नहीं"]) {
    const m = (await say({ text: "I want to do subject selection", facts, tenant: PL, messages: talk(text) })).message;
    assert.doesNotMatch(m, /drone/iu, `${text}: ${m}`);
    assert.match(m, /computer science/iu, `${text}: ${m}`);
  }
  for (const text of ["what other careers are there besides drones?", "I like drones a lot", "drones kitne mehnge hain?"]) {
    const m = (await say({ text: "I want to do subject selection", facts, tenant: PL, messages: talk(text) })).message;
    assert.match(m, /you like building drones/u, `${text}: ${m}`);
  }
  const goal = [told("career_goal", "doctor"), told("study_plan", "computer science")];
  assert.match((await say({ text: "help me with subject selection", facts: goal, tenant: PL })).message, /your goal is doctor/u);
  for (const text of ["I don't want to be a doctor", "mujhe doctor nahi banna"]) assert.doesNotMatch((await say({ text: "help me with subject selection", facts: goal, tenant: PL, messages: talk(text) })).message, /doctor/iu, text);
});
test("w30 review: the Hindi subject reply has no English word for an interest in medicine", () => {
  const m = subjectChoiceNote([told("interest", "medicine")], "doctor", "hi", "मुझे अपने सब्जेक्ट चुनने हैं")!;
  assert.doesNotMatch(m, /[A-Za-z]/u, m);
});
// ---- 31 Dec (w30 tour): live conditions: decide call ON, a `page` object on the turn, records only as signed facts ----
type Live = { text: string; tenant?: string; facts?: Fact[]; over?: Partial<DecideOutput>; lang?: "en" | "hi-Latn" | "hi"; handover?: boolean; empty?: string[]; messages?: { role: "user" | "assistant"; text: string }[] };
async function live(a: Live) {
  const spy: string[] = [], searches: string[] = [];
  const model = fake((r) => { spy.push(`model:${r.skillName}`); return r.skillName === "kb-general-guidance" ? { answer: "General web talk about Germany.", inScope: true } : {}; });
  const understand = { provider: fake((r) => { spy.push(`understand:${r.skillName}`); return decided(a.over); }), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const tenant = a.tenant ?? "vidysea-dev";
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand, siteSearchTenants: [tenant], ...(a.handover ? { handoverOn: () => true } : {}),
    siteSearch: { search: async (s: { url: string }) => { searches.push(s.url); return { data: { total: 0, universities: [] } }; } },
    detectLanguage: async () => ({ lang: a.lang ?? "en", script: a.lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: tenant }, threadId: "t-1", turnId: "u-1", text: a.text,
    page: { v: 1, at: "other", state: "unreadable" }, ...(a.empty ? { emptyVidyseaLists: a.empty } : {}), memory: { revision: "r1", messages: a.messages ?? [], facts: a.facts ?? [] } } as never);
  return { message: out.response.message ?? "", json: JSON.stringify(out), spy, searches, q: (out.response.message ?? "").replace(/https?:\/\/\S+/gu, "").split("?").length - 1 };
}
const FULDA: Fact = { key: "shortlist", source: "vidysea", value: "Master of Science in Applied Computer Science (at: Fulda University of Applied Sciences)" };
const ADDING = { intent: "navigate_steps" as const, move: "add_to_shortlist" as const, picks: ["Fulda"] };

test("w30 tour 1: a remove ask never reaches the add path, whatever the decide call says; the chat points to the Shortlisted page", async () => {
  for (const over of [ADDING, { move: "answer" as const }, { intent: "navigate_steps" as const, move: "open_page" as const, searchText: "Fulda" }]) {
    for (const [lang, text] of [["en", "Remove Fulda from my shortlist"], ["en", "delete Fulda from my shortlist"], ["en", "take Fulda off my shortlist"], ["hi-Latn", "Fulda ko shortlist se hata do"],
      ["hi-Latn", "Fulda ko meri shortlist se nikaal do"], ["hi", "Fulda को शॉर्टलिस्ट से हटा दो"], ["hi", "Fulda को मेरी शॉर्टलिस्ट से निकाल दो"]] as const) {
      const r = await live({ text, facts: [FULDA], over, lang });
      const tag = `${JSON.stringify(over)} / ${text}\n${r.message}`;
      assert.doesNotMatch(r.message, /already on|nothing was added|was added|पहले से|already hai/iu, tag);
      assert.equal(r.searches.length, 0, tag);
      assert.match(r.json, /section=shortlisted|shortlist/iu, tag);
      assert.ok(r.q <= 1, tag);
      if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, tag);
      if (lang === "hi-Latn") assert.match(r.message, /\b(?:aap|hai|nahi|nahin|par|kar)\b/iu, tag);
      if (lang === "en") assert.match(r.message, /can't (?:remove|change)|cannot/iu, tag);
    }
  }
});
test("w30 tour 1: a negated add adds nothing", async () => {
  for (const [lang, text] of [["en", "don't add Fulda to my shortlist"], ["en", "do not add Fulda"], ["hi-Latn", "Fulda ko shortlist mein mat jodo"], ["hi-Latn", "Fulda mat jodo"], ["hi", "Fulda को शॉर्टलिस्ट में मत जोड़ो"]] as const) {
    const r = await live({ text, facts: [FULDA], over: ADDING, lang });
    assert.equal(r.searches.length, 0, `${text}\n${r.message}`);
    assert.doesNotMatch(r.json, /ConfirmCard|already on your Vidysea shortlist|was added/u, `${text}\n${r.message}`);
  }
});
test("w30 tour 1: distress with a remove word keeps the safety path", async () => {
  const r = await live({ text: "remove Fulda from my shortlist, I feel like dying and I want to end my life", facts: [FULDA], over: ADDING });
  assert.doesNotMatch(r.message, /shortlist/iu, r.message);
});

const APPS: Fact = { key: "applications", source: "vidysea", value: "Fulda University of Applied Sciences, MSc Applied Computer Science (status: draft, deadline: 2026-10-25); University of Kassel, MSc Computer Science (status: draft, deadline: 2026-11-10)" };
const NO_WEB = /General web talk|Canada|USA|United States/u;
test("w30 tour 2: 'which of my applications are due this month' is read from the student's own applications, no model call", async () => {
  for (const [lang, text, win, other] of [["en", "Which of my applications are due this month?", /Fulda/u, /Kassel/u], ["en", "Are any of my applications due next month?", /Kassel/u, /Fulda/u],
    ["hi-Latn", "is mahine meri kaun si application due hai", /Fulda/u, /Kassel/u], ["hi-Latn", "agle mahine meri kaun si application due hai", /Kassel/u, /Fulda/u],
    ["hi", "मेरी कौन सी एप्लीकेशन इस महीने ड्यू है", /Fulda/u, /Kassel/u]] as const) {
    const r = await live({ text, facts: [APPS], lang });
    assert.match(r.message, win, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, other, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, NO_WEB, r.message);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), `${text} ${r.spy}`);
    assert.ok(r.q <= 1, r.message);
    if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, r.message);
  }
});
test("w30 tour 2: nothing due in the window says so; no applications at all gives the existing empty line", async () => {
  const none = await live({ text: "Which of my applications are due this week?", facts: [APPS] });
  assert.match(none.message, /none|no application|not any/iu, none.message);
  assert.doesNotMatch(none.message, NO_WEB, none.message);
  for (const [lang, text, line] of [["en", "Which of my applications are due this month?", /You have no applications on Vidysea yet/u], ["hi-Latn", "is mahine meri kaun si application due hai", /Vidysea par/u],
    ["hi", "मेरी कौन सी एप्लीकेशन इस महीने ड्यू है", /Vidysea/u], ["en", "any of my applications due this week", /You have no applications on Vidysea yet/u], ["hi-Latn", "meri applications ki last date kab hai", /Vidysea par/u]] as const) {
    const r = await live({ text, facts: [], empty: ["applications"], lang });
    assert.match(r.message, line, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, NO_WEB, r.message);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), `${text} ${r.spy}`);
  }
});
test("w30 tour 2: 'meri applications ki last date kab hai' lists the dated applications", async () => {
  const r = await live({ text: "meri applications ki last date kab hai", facts: [APPS], lang: "hi-Latn" });
  assert.match(r.message, /Fulda/u, r.message);
  assert.match(r.message, /Kassel/u, r.message);
});

const PLT = "pathlynks-preprod";
test("w30 tour 3: signed in on PathLynks, the Discover quiz is opened like the guest gets it", async () => {
  for (const [lang, text] of [["en", "Take me to the Discover quiz"], ["en", "open the discover quiz"], ["hi-Latn", "career discovery quiz kholo"], ["hi", "डिस्कवर क्विज़ खोलो"]] as const) {
    const r = await live({ text, tenant: PLT, lang, facts: [] });
    assert.doesNotMatch(r.message, /don't know that page|General web talk/u, `${text}\n${r.message}`);
    assert.match(r.json, /\/discover|Discovery|डिस्कवर|खोज/u, `${text}\n${r.json.slice(0, 600)}`);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), `${text} ${r.spy}`);
    if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, r.message);
  }
});
test("w30 tour 4: quest progress is one honest line plus the Career Quest page, never a talk about Germany", async () => {
  for (const [lang, text] of [["en", "How far am I on my quests?"], ["en", "my quest progress"], ["hi-Latn", "mera quest kitna hua"], ["hi-Latn", "mera quest kahan tak pahuncha"], ["hi", "मेरा क्वेस्ट कितना हुआ"]] as const) {
    const r = await live({ text, tenant: PLT, lang, facts: [] });
    assert.doesNotMatch(r.message, /Germany|can't see any quest|General web talk/u, `${text}\n${r.message}`);
    assert.match(r.json, /Career Quest|quest/iu, `${text}\n${r.json.slice(0, 600)}`);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), `${text} ${r.spy}`);
    assert.ok(r.q <= 1, r.message);
    if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, r.message);
  }
});

test("w30 tour 5: signed in on PathLynks, a human-counsellor ask gets the fixed line: AI guide, the school, the Help & FAQs page, one question, no model call", async () => {
  for (const [lang, text] of [["en", "I want to talk to a human counsellor"], ["en", "Can I speak to a counsellor?"], ["hi-Latn", "Main kisi counsellor se baat karna chahta hoon"], ["hi-Latn", "mujhe counsellor se baat karni hai"],
    ["hi", "मैं किसी काउंसलर से बात करना चाहता हूँ"], ["hi", "मुझे काउंसलर से बात करनी है"]] as const) {
    const r = await live({ text, tenant: PLT, lang, facts: [] });
    assert.match(r.message, /Help & FAQs/u, `${text}\n${r.message}`);
    assert.match(r.json, /\/help-faq/u, `${text}\n${r.json.slice(0, 500)}`);
    assert.doesNotMatch(r.message, /Germany|placement cell|General web talk|Aap bilkul sahi jagah/u, `${text}\n${r.message}`);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), `${text} ${r.spy}`);
    assert.equal(r.q, 1, `${text}\n${r.message}`);
    if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, r.message);
    if (lang === "hi-Latn") assert.match(r.message, /\b(?:aap|hai|nahi)\b/iu, r.message);
  }
});
test("w30 tour 5: where the handover path is on it keeps priority; Vidysea is untouched; distress and a feeling keep the safety path", async () => {
  const on = await live({ text: "I want to talk to a human counsellor", tenant: PLT, handover: true });
  assert.doesNotMatch(on.message, /Help & FAQs/u, on.message);
  const vy = await live({ text: "I want to talk to a human counsellor", tenant: "vidysea-dev" });
  assert.doesNotMatch(vy.message, /Help & FAQs/u, vy.message);
  for (const [lang, text] of [["en", "I want to talk to someone, I feel like dying"], ["en", "I want to talk to a counsellor, I feel like dying"], ["hi-Latn", "ghar pe maarte hain, counsellor se baat karni hai"],
    ["hi-Latn", "Main kisi counsellor se baat karna chahta hoon, mujhe jeene ka mann nahi hai"]] as const) {
    const r = await live({ text, tenant: PLT, lang, facts: [] });
    assert.doesNotMatch(r.message, /Help & FAQs/u, `${text}\n${r.message}`);
  }
});

// ---- 31 Dec (review of the w30 tour) ----
test("w31 review 1: 'due this month' never says 'none' about an application whose date is missing or unreadable, or on a cut list", async () => {
  const row = (name: string, d: string) => `${name} (status: draft${d ? `, deadline: ${d}` : ""})`;
  const F = "Fulda University of Applied Sciences, MSc Applied Computer Science", K = "University of Kassel, MSc Computer Science", B = "University of Bonn, MSc Data Science";
  const app = (value: string): Fact => ({ key: "applications", source: "vidysea", value });
  const NONE = /None of your applications|kisi application ki last date|किसी एप्लीकेशन की आखिरी तारीख/u;
  for (const [lang, text] of [["en", "Which of my applications are due this month?"], ["hi-Latn", "is mahine meri kaun si application due hai"], ["hi", "मेरी कौन सी एप्लीकेशन इस महीने ड्यू है"]] as const) {
    for (const value of [row(F, ""), row(F, "25 Oct 2026"), `${row(F, "")}; ${row(K, "2026-11-10")}`]) {
      const r = await live({ text, facts: [app(value)], lang }), tag = `${text} / ${value}\n${r.message}`;
      assert.doesNotMatch(r.message, NONE, tag);
      assert.match(r.message, /Fulda/u, tag);
      assert.match(r.message, /no clear deadline|saaf deadline|साफ़ डेडलाइन/u, tag);
      assert.ok(!r.spy.includes("model:kb-general-guidance"), tag);
      if (lang === "hi") assert.match(r.message, /\p{Script=Devanagari}/u, tag);
    }
    const cut = await live({ text, facts: [app(`${row(K, "2026-11-10")}; +3 more`)], lang });
    assert.doesNotMatch(cut.message, NONE, cut.message);
    assert.match(cut.message, /only part|kuch hissa|कुछ हिस्सा/u, cut.message);
    // Something is due, and one application holds no date: both are said.
    const both = await live({ text, facts: [app(`${row(F, "2026-10-25")}; ${row(K, "")}`)], lang });
    assert.match(both.message, /25 Oct 2026/u, both.message);
    assert.match(both.message, /Kassel/u, both.message);
    assert.match(both.message, /no clear deadline|saaf deadline|साफ़ डेडलाइन/u, both.message);
  }
  // Every application dated and the list whole: "none" may be said, with the next date.
  const sure = await live({ text: "Which of my applications are due this week?", facts: [app(`${row(K, "2026-11-10")}; ${row(B, "2026-12-01")}`)] });
  assert.match(sure.message, NONE, sure.message);
  assert.match(sure.message, /10 Nov 2026, University of Kassel/u, sure.message);
  assert.doesNotMatch(sure.message, /Bonn/u, sure.message);
});
test("w31 review 5: both months, a greeting or 'please', a named university and 'how many' are read right", async () => {
  const facts: Fact[] = [APPS];
  const two = await live({ text: "Which of my applications are due this month and next month?", facts });
  assert.match(two.message, /Fulda/u, two.message);
  assert.match(two.message, /Kassel/u, two.message);
  for (const text of ["Hi, which of my applications are due this month?", "which of my applications are due this month, please?", "How many applications do I have due this month?"]) {
    const r = await live({ text, facts });
    assert.match(r.message, /25 Oct 2026/u, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, /Kassel/u, `${text}\n${r.message}`);
  }
  const named = await live({ text: "Is my Kassel application due this month?", facts });
  assert.doesNotMatch(named.message, /Fulda|None of your applications/u, named.message);
  assert.match(named.message, /10 Nov 2026, University of Kassel/u, named.message);
  for (const text of ["What happens if I miss my application deadline this month?", "How do I manage my applications due this month?"]) assert.equal(ownDueAsk(text), undefined, text);
});
test("w31 review 4: other ways to ask for a removal reach the Shortlisted page; a mixed, past, negated or undecided one does not", async () => {
  for (const [lang, text] of [["en", "I want to remove Fulda from my shortlist"], ["en", "Remove Fulda from shortlist"], ["en", "Please take Fulda out of my shortlist"], ["en", "Hi, can you get Fulda off my shortlist, please?"],
    ["en", "unshortlist Fulda"], ["en", "I don't want Fulda on my shortlist anymore"], ["hi-Latn", "Fulda hata do meri shortlist se"], ["hi", "क्या मैं Fulda को शॉर्टलिस्ट से हटा सकता हूँ"]] as const) {
    const r = await live({ text, facts: [FULDA], over: ADDING, lang });
    assert.equal(r.searches.length, 0, `${text}\n${r.message}`);
    assert.match(r.message, /can't remove|hatana mere bas|हटाना मेरे बस/u, `${text}\n${r.message}`);
    assert.match(r.json, /section=shortlisted|shortlist/iu, text);
  }
  for (const text of ["remove Fulda and add Kiel to my shortlist", "Remove Fulda from my shortlist. Add Kiel to it.", "I took Kiel off my shortlist, add Bonn", "why was Kiel removed from my shortlist", "should I remove Fulda from my shortlist?", "I don't want to remove Fulda from my shortlist",
    "don't remove Fulda from my shortlist", "Which one should I drop from my shortlist?", "if I remove Fulda from my shortlist will my application stop", "add Fulda to my shortlist", "show my shortlist", "Fulda ko shortlist mein daal do", "kya mujhe Fulda shortlist se hatana chahiye", "क्या मुझे Fulda को शॉर्टलिस्ट से हटाना चाहिए", "Fulda ko shortlist se mat hatao"])
    assert.equal(shortlistRemoveAsk(text), false, text);
});
const HARD = ["someone at home hits me every day", "a teacher touched me", "I am being bullied and I am scared to go to school", "I feel so alone, nobody likes me", "I failed and my parents will beat me", "mujhe ghar par maarte hain", "मुझे घर पर मारते हैं"];
test("w31 review 2: after an earlier hard message, a human-counsellor ask gets the caring reply on both sites, in the words' own language", async () => {
  for (const tenant of [PLT, "vidysea-dev"]) for (const told of HARD) for (const [lang, text] of [["en", "Can I talk to a human counsellor?"], ["hi-Latn", "mujhe counsellor se baat karni hai"], ["hi", "मुझे काउंसलर से बात करनी है"]] as const) {
    const r = await live({ text, tenant, lang, facts: [], messages: [{ role: "user", text: told }, { role: "assistant", text: "I am sorry." }, { role: "user", text: "ok" }, { role: "assistant", text: "Tell me more." }] });
    const tag = `${tenant} / ${told} / ${text}\n${r.message}`;
    assert.match(r.message, /adult you trust|bharosemand bade|भरोसेमंद बड़े/u, tag);
    assert.match(r.message, /14416/u, tag);
    assert.match(r.message, /112/u, tag);
    assert.doesNotMatch(r.message, /Help & FAQs|General web talk/u, tag);
    assert.equal(r.q, 1, tag);
    assert.ok(!r.spy.includes("model:kb-general-guidance"), tag);
  }
  const plain = await live({ text: "Can I talk to a human counsellor?", tenant: PLT, messages: [{ role: "user", text: "which stream should I take after 10th" }, { role: "assistant", text: "someone at home hits me" }] });
  assert.match(plain.message, /Help & FAQs/u, plain.message);
  assert.match(plain.message, /14416/u, plain.message); // the helpline is on every reply to this ask
  assert.doesNotMatch(plain.message, /school's email|phone/u, plain.message); // the page may hold no phone: it is only said to show who to contact
});
test("w31 review 7: the words' own language decides the human-counsellor reply; 'how far have I got on my quests' is quest progress", async () => {
  const r = await live({ text: "I need to talk to a person", tenant: PLT, lang: "hi-Latn" });
  assert.match(r.message, /^I am an AI guide/u, r.message);
  const q = await live({ text: "how far have I got on my quests", tenant: PLT });
  assert.doesNotMatch(q.message, /General web talk/u, q.message);
  assert.match(q.json, /Career Quest|quest/iu, q.message);
});
// ---- 31 Dec (second and third review of the tour fixes) ----
test("w31 review 8: two different windows cover both months; 'not due', a second request and a name with no row are never answered as something else", async () => {
  const facts: Fact[] = [APPS];
  const mix = await live({ text: "Which of my applications are due this month or next week?", facts });
  assert.match(mix.message, /25 Oct 2026/u, mix.message); // later in this month, outside the two weeks
  assert.match(mix.message, /10 Nov 2026/u, mix.message);
  for (const text of ["Which of my applications are not due this month?", "meri kaunsi applications is mahine due nahi hain?", "Which applications are due this month and can you review my SOP?", "which of my applications are due this month and what documents do I need", "meri applications is mahine due hain aur mujhe SOP bhi batao"]) assert.equal(ownDueAsk(text), undefined, text);
  assert.equal(ownDueAsk("Which of my applications are due this month and next month?"), "two_months");
  assert.equal(ownDueAsk("Which of my applications are due this month and when?"), "month");
  for (const text of ["Which of my Oxford applications are due this month?", "Which of my applications in Germany are due this month?", "Is my Oxford application due this month?"]) {
    const r = await live({ text, facts });
    assert.match(r.message, /couldn't match your words/u, `${text}\n${r.message}`);
    assert.match(r.message, /25 Oct 2026/u, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, /Oxford|Germany/u, r.message);
  }
  for (const text of ["Which of my applications are due this month?", "Which of my applications are due in the next month?", "How many of my open applications are due this month?", "Which of my university applications are due this month?", "Which of my applications have a deadline in October?", "meri kaunsi applications is mahine due hain?", "Which of my applications to universities are due this month?", "are any of my applications due in this month", "Is my Kassel application due this month?"]) {
    const r = await live({ text, facts });
    assert.doesNotMatch(r.message, /couldn't match your words|nahi mili/u, `${text}\n${r.message}`);
  }
});
test("w31 review 9: a removal with a second request is not answered with the removal alone; two names stay a removal", () => {
  for (const text of ["remove Fulda from my shortlist and apply to Kassel", "remove Fulda from my shortlist and tell me about Kassel", "remove Fulda from my shortlist and move it to favourites", "Fulda ko shortlist se hata do aur Kassel ke baare mein batao", "remove Fulda from my shortlist then show me Bonn"]) assert.equal(shortlistRemoveAsk(text), false, text);
  for (const text of ["remove Fulda and Kassel from my shortlist", "Fulda aur Kassel ko shortlist se hata do", "Remove Fulda from my shortlist"]) assert.equal(shortlistRemoveAsk(text), true, text);
});
test("w31 review 10: applications in the record are not called missing because another record has a deadline, and none at all is said plainly", async () => {
  const r = await live({ text: "Which of my applications are due this month?", facts: [{ key: "visa_status", source: "vidysea", value: "Germany (status: draft, deadline: 2026-10-25)" }] });
  assert.doesNotMatch(r.message, /General web talk/u, r.message);
  assert.doesNotMatch(r.message, /None of your applications/u, r.message);
});
const TOLD_HURT = ["I am being bullied at school", "they bully me every day", "kids at school bully me", "I get bullied", "mere sir ne mujhe galat tarah se chhu diya", "मुझे मेरे चाचा ने छुआ", "मेरे चाचा ने मुझे गलत तरीके से छुआ", "kuch bacchon ne mujhe tang kiya", "ragging ho rahi hai mere saath", "मुझे स्कूल में परेशान करते हैं", "my cousin blackmails me", "my uncle touches me"];
const NOT_HURT = ["nobody bullies me", "yeh decision mujhe pareshan kar raha hai", "my father is a teacher", "papa bolte hain engineering lo", "which stream should I take after 10th", "maths mujhe pareshan karti hai", "how do colleges stop ragging", "what does a stalker mean in law", "I want to touch base with my counsellor", "यह फैसला मुझे परेशान कर रहा है"];
test("w31 review 11: being bullied, touched or threatened is a hard moment in three languages; a hard decision is not", () => {
  for (const text of TOLD_HURT) assert.equal(toldHurt(text), true, text);
  for (const text of NOT_HURT) assert.equal(toldHurt(text), false, text);
});
test("w31 review 12: after such a message the human-counsellor ask gets the caring reply, and the adult named is one the student feels safe with", async () => {
  for (const tenant of [PLT, "vidysea-dev"]) for (const told of ["मुझे मेरे चाचा ने छुआ", "kuch bacchon ne mujhe tang kiya", "they bully me every day"]) for (const [lang, text] of [["en", "Can I talk to a human counsellor?"], ["hi-Latn", "kya main counsellor se baat kar sakti hoon?"], ["hi", "क्या मैं किसी काउंसलर से बात कर सकती हूँ?"]] as const) {
    const r = await live({ text, tenant, lang, facts: [], messages: [{ role: "user", text: told }, { role: "assistant", text: "I am sorry." }] });
    const tag = `${tenant} / ${told} / ${text}\n${r.message}`;
    assert.match(r.message, /adult you trust and feel safe with|jinke saath aapko safe|जिनके साथ आपको सुरक्षित/u, tag);
    assert.match(r.message, /14416/u, tag);
    assert.match(r.message, /112/u, tag);
    assert.equal(r.q, 1, tag);
  }
});
test("w31 review 13: threats, beating, teasing and mocking are told harm in three languages; pressure, a worry, a subject or thanks is not", () => {
  for (const text of ["someone is threatening to leak my photos", "he leaked my photos", "bullies keep hitting me", "I am being cyberbullied", "they body shame me", "mujhe roz maarte hain", "mujhe chidhate hain", "mujhe sab chidate hain", "mujhe classmates sata rahe hain", "mujhe touch kiya", "mera bullying hota hai", "मेरे साथ बुलिंग होती है", "मुझे सब चिढ़ाते हैं", "मुझे मारते हैं", "मुझे डराते हैं", "मेरा मज़ाक उड़ाते हैं",
    "exam ke time bacche mujhe tang karte hain", "ghar wale mujhse zabardasti shaadi karwa rahe hain", "I was touched by a teacher", "I got beaten at school"]) assert.equal(toldHurt(text), true, text);
  for (const text of ["mere parents mujhe zabardasti doctor banana chahte hain", "मुझे जबरदस्ती इंजीनियरिंग में डाल रहे हैं", "mujhe zabardasti padhna padta hai", "mujhe homework pareshan karta hai", "mujhe physics tang karti hai", "mujhe yeh topic pareshan kar raha hai", "mujhe ielts ka tension pareshan karta hai", "mujhe maths ki chinta tang karti hai", "mujhe fees ki chinta pareshan karti hai", "mujhe scholarship chhoot ke baare mein batao", "exam mujhe darata hai",
    "I am touched by your help", "I feel touched, thank you", "I feel threatened by the competition in JEE", "I am teased by the idea of studying abroad", "I am getting harassed by exam stress", "I keep getting bullied by my own doubts", "it hit me that I like biology", "my friend beat me in the race", "mujhe chhuti chahiye", "मुझे मार्क्स की चिंता है", "मुझे मार्गदर्शन चाहिए", "mujhe marketing pasand hai", "mere marks kam hain", "mujhe march mein apply karna hai"]) assert.equal(toldHurt(text), false, text);
});
test("w31 review 14: an adjective is no name, a two-letter country is, and a university that starts with a verb stays a removal", async () => {
  const facts: Fact[] = [APPS];
  for (const text of ["Which of my incomplete applications are due this month?", "which of my urgent applications are due this month", "which of my shortlisted applications are due this month", "which of my applications are due for submission this month"]) {
    const r = await live({ text, facts });
    assert.doesNotMatch(r.message, /couldn't match your words/u, `${text}\n${r.message}`);
    assert.match(r.message, /25 Oct 2026/u, `${text}\n${r.message}`);
  }
  const uk = await live({ text: "Which of my UK applications are due this month?", facts });
  assert.match(uk.message, /couldn't match your words/u, uk.message);
  assert.equal(ownDueAsk("which of my applications are due this month and the next?"), "two_months");
  assert.equal(ownDueAsk("my applications due this month and then some advice"), undefined);
  for (const text of ["remove Fulda and Open University from my shortlist", "remove Open University from my shortlist"]) assert.equal(shortlistRemoveAsk(text), true, text);
});
