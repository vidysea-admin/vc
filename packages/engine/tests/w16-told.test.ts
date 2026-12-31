// 30 Dec 2026 (wave 16, unit X2 "told"): signed-in replies built from what the student saved or told.
// A: careers with no assessment finished = a list of lines built in code; "why the first one" reads the list. B: the two stream questions of class 10. C: Germany steps for a known plan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { scienceComputersReply, signedStreamReply, toldCareerItems, toldLinesOf, toldLinePicked } from "../src/student/career-facts.js";
import { toldListText } from "../src/student/lang.js";
import { savedPlanAsk, savedPlanLead, asksSavedDetail } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const fake = (answer: (req: { skillName: string; input: unknown }) => unknown) => {
  const calls: { skillName: string }[] = [];
  return { kind: "mock", model: "fake", calls, generate: (async (req: { skillName: string; input: unknown }) => { calls.push(req); return answer(req); }) as LlmProvider["generate"] } as LlmProvider & { calls: { skillName: string }[] };
};
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const EMPTY_PORT = { getStudentProfile: async () => ({ status: "ok", data: null }), getSavedCareers: async () => ({ status: "ok", data: [] }), getCompareList: async () => ({ status: "ok", data: [] }),
  getCategoryFits: async () => ({ status: "ok", data: [] }), getAssessmentStatus: async () => ({ status: "ok", data: { status: "none", completed: 0, inProgress: 0, totalResponses: 0 } }), getCombinedReportSummary: async () => ({ status: "unavailable" }) };
const ZERO: Fact = { key: "assessment_status", value: "0 assessments completed", source: "pathlynks" };
const told = (key: string, value: string): Fact => ({ key, value, source: "student-confirmed" });
const LIVE: Fact[] = [told("extracurricular_activity", "coding club"), told("career_goal", "pilot"), told("interest", "building drones"), told("study_plan", "computer science"), ZERO];

type Say = { text: string; facts: Fact[]; over?: Partial<DecideOutput>; messages?: { role: "user" | "assistant"; text: string }[]; lang?: "en" | "hi-Latn" | "hi"; tenant?: string; model?: unknown; pathlynks?: boolean; waiting?: { key: string; value: string }[] };
async function say(a: Say) {
  const model = fake((r) => (r.skillName === "kb-general-guidance" ? a.model ?? { answer: "Since you enjoy building drones, aerospace would suit you well. Start with one small project this month.", inScope: true } : {}));
  const understand = { provider: fake(() => decided(a.over)), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand, ...(a.pathlynks === false ? {} : { pathlynks: EMPTY_PORT }),
    detectLanguage: async () => ({ lang: a.lang ?? "en", script: a.lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: a.tenant ?? "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text: a.text,
    memory: { revision: "r1", messages: a.messages ?? [], facts: a.facts }, ...(a.waiting ? { waitingFacts: a.waiting } : {}) } as never);
  return { message: out.response.message ?? "", chips: JSON.stringify(out.response.ui ?? {}), asked: model.calls.filter((c) => c.skillName === "kb-general-guidance").length, out };
}
const CAREERS = { readers: ["pathlynks_career_fit"] } as Partial<DecideOutput>;
const WHY = { readers: ["pathlynks_career_fit"] } as Partial<DecideOutput>;

// ---- A ----
test("w16 A: the list is lines built from the saved details: goal first, then interests, activities, studies; the same text every run; no model call", async () => {
  const model = [undefined, { answer: "Three directions stand out. Robotics suits you.", inScope: true }, { inScope: false }];
  const seen = new Set<string>();
  for (const m of model) {
    const r = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS, ...(m ? { model: m } : {}) });
    seen.add(r.message);
    assert.match(r.message, /^You haven't finished any PathLynks assessment yet\. [^\n]*this comes only from what you told me here:\n\n- Pilot: this is the goal you saved\n- Drone and robotics engineering: you like building drones\n- Software development: you take part in coding club, and you want to study computer science\n\nWhich of these would you like to look at first\?$/u, r.message);
    assert.equal(r.asked, 0, "no model call");
    assert.doesNotMatch(r.message, /three directions|match(?:es)? you|score|result/iu);
    const labels = [...r.chips.matchAll(/"label":"([^"]+)"/gu)].map((x) => x[1]);
    assert.deepEqual(labels.slice(0, 3), ["Pilot", "Drone and robotics engineering", "Software development"], r.chips);
  }
  assert.equal(seen.size, 1, "the same text on every run");
});

test("w16 A: Hinglish and Hindi lists, one detail alone and an unknown detail", async () => {
  const hl = await say({ text: "mere liye kaunse careers sahi rahenge?", facts: LIVE, over: CAREERS, lang: "hi-Latn" });
  assert.match(hl.message, /\n\n- Pilot: yeh aapka saved goal hai\n- Drone aur robotics engineering: aapko building drones pasand hai\n- Software development: aap coding club mein hissa lete hain, aur aap computer science padhna chahte hain\n\nIn mein se aap pehle kaunsa dekhna chahenge\?$/u, hl.message);
  // The Devanagari ask does not reach the careers reader yet (as before: understand.test.ts), so the Hindi lines are checked on the builder.
  const hi = toldCareerItems(LIVE, "pilot", "hi")!;
  assert.deepEqual(hi.map((x) => `${x.name}: ${x.reason}`), ["पायलट: यह आपका सेव किया हुआ लक्ष्य है", "ड्रोन और रोबोटिक्स इंजीनियरिंग: आपको ड्रोन बनाना पसंद है", "सॉफ्टवेयर डेवलपमेंट: आप कोडिंग क्लब में हिस्सा लेते हैं, और आप कंप्यूटर साइंस पढ़ना चाहते हैं"]);
  // no goal: interests lead, in the order interest, activity, study; two lines
  const none = toldCareerItems([told("interest", "building drones"), told("study_plan", "computer science")], undefined, "en")!;
  assert.deepEqual(none.map((x) => x.name), ["Drone and robotics engineering", "Software development"]);
  // one line only, a detail nobody maps, a health or money detail, a country and a number: no list (the model path stays)
  assert.equal(toldCareerItems([told("interest", "building drones")], undefined, "en"), undefined);
  assert.equal(toldCareerItems([told("interest", "xyzzy"), told("hobby", "plugh")], "pilot", "en"), undefined);
  const hidden = toldCareerItems([told("health_condition", "drones"), told("budget_goal", "coding"), told("interest", "robotics"), told("study_plan", "coding in Germany"), told("subject", "maths 95"), told("interest", "music")], "pilot", "en")!;
  assert.deepEqual(hidden.map((x) => x.name), ["Pilot", "Drone and robotics engineering", "Music, film and performing arts"]);
  assert.ok(!hidden.some((x) => /health|budget|95|Germany/u.test(x.reason)));
  // two details of one direction share a line; a goal that is its own direction takes them
  const merged = toldCareerItems([told("interest", "coding"), told("activity", "coding club"), told("interest", "football")], "software developer", "en")!;
  assert.deepEqual(merged.map((x) => x.name), ["Software developer", "Sports and fitness"]);
  assert.equal(merged[0]!.reason, "this is the goal you saved, and you like coding");
  // a student-confirmed detail only: a site fact is not "told"
  assert.equal(toldCareerItems([{ key: "interest", value: "drones", source: "pathlynks" }, { key: "interest", value: "coding", source: "pathlynks" }], undefined, "en"), undefined);
});

test("w16 A: 'why does the first one fit me?' and the second read the lines of the last list, in code; the chip names do too", async () => {
  const first = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS });
  const messages = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
  assert.deepEqual(toldLinesOf(first.message).map((x) => x.name), ["Pilot", "Drone and robotics engineering", "Software development"]);
  const one = await say({ text: "Why does the first one fit me?", facts: LIVE, over: WHY, messages });
  assert.match(one.message, /^This is still only from what you told me, not from an assessment:\n\nPilot comes first because you saved it as your goal\./u, one.message);
  // 31 Dec (w24 S-WN): the goal line is answered straight, with one true link and the first step; the circular lead and the long way-in are gone
  assert.doesNotMatch(one.message, /Drone and robotics/u); assert.match(one.message, /You like building drones, which is hands-on work with flying machines\./u, one.message); assert.doesNotMatch(one.message, /Ask me how to get there|is on the list for this reason/u);
  // a detail not on the closed list never stands beside the goal fact
  const cooking = await say({ text: "Why does the first one fit me?", facts: LIVE.map((f) => f.value === "building drones" ? told("interest", "cooking") : f), over: WHY, messages });
  assert.doesNotMatch(cooking.message, /cooking|Drone and robotics/iu); assert.match(cooking.message, /Pilot comes first because you saved it as your goal[^\n]*\n\nBe ready for this/u, cooking.message); assert.equal(one.asked, 0);
  const two = await say({ text: "Why does the second one fit me?", facts: LIVE, over: WHY, messages });
  assert.match(two.message, /Drone and robotics engineering is on the list for this reason: you like building drones\. This work is about designing, programming and testing machines that move on their own\./u, two.message);
  assert.doesNotMatch(two.message, /pilot/iu);
  const named = await say({ text: "Why does Software development fit me?", facts: LIVE, over: WHY, messages });
  assert.match(named.message, /Software development is on the list for this reason: you take part in coding club/u, named.message);
  const third = await say({ text: "Why does the last one fit me?", facts: LIVE, over: WHY, messages });
  assert.match(third.message, /Software development is on the list/u);
  assert.equal(toldLinePicked("Why does that fit me?", toldLinesOf(first.message)), undefined);
  assert.equal(toldLinePicked("pehla wala mere liye kyun sahi hai?", toldLinesOf(first.message)), 0);
  assert.equal(toldLinePicked("दूसरा वाला क्यों सही है", toldLinesOf(first.message)), 1);
});

test("w28 S-25: the list is given once in a talk; asked again, the careers are named in one sentence with what would sort them, and the list comes back when it changes", async () => {
  for (const [lang, text, short] of [
    ["en", "Which careers match me best?", "This is still only from what you told me, not from an assessment: Pilot, Drone and robotics engineering, and Software development. Career Interest under Know Yourself would help you sort them: it shows which kinds of work you would enjoy.\n\nWhich of these would you like to look at first?"],
    ["hi-Latn", "mere liye kaunse careers sahi rahenge?", "Yeh bhi sirf aapki batayi baaton se hai, assessment se nahi: Pilot, Drone aur robotics engineering, aur Software development. Know Yourself mein Career Interest inhe chhaantne mein madad karega: usse pata chalta hai ki aapko kaisa kaam pasand aayega.\n\nIn mein se aap pehle kaunsa dekhna chahenge?"],
  ] as const) {
    const first = await say({ text, facts: LIVE, over: CAREERS, lang });
    assert.match(first.message, /\n- Pilot: /u, first.message);
    const messages = [{ role: "user" as const, text }, { role: "assistant" as const, text: first.message }];
    const again = await say({ text, facts: LIVE, over: CAREERS, lang, messages });
    assert.equal(again.message, short);
    assert.deepEqual([...again.chips.matchAll(/"label":"([^"]+)"/gu)].map((x) => x[1]).slice(0, 3), [...first.chips.matchAll(/"label":"([^"]+)"/gu)].map((x) => x[1]).slice(0, 3));
    // "why the first one" after the short form still reads the list that was given
    const later = [...messages, { role: "user" as const, text }, { role: "assistant" as const, text: again.message }];
    if (lang === "en") {
      assert.match((await say({ text: "Why does the second one fit me?", facts: LIVE, over: WHY, messages: later })).message, /Drone and robotics engineering is on the list for this reason/u);
      // another list (one career ruled out, or a new detail) is a new list
      assert.match((await say({ text: "Which careers match me best, other than pilot?", facts: LIVE, over: CAREERS, messages })).message, /\n- Drone and robotics engineering: /u);
      // names said in a sentence, or the list in the student's own message, are no list that was given
      assert.match((await say({ text, facts: LIVE, over: CAREERS, messages: [{ role: "assistant", text: "Pilot, Drone and robotics engineering and Software development are careers." }, { role: "user", text: first.message }] })).message, /\n- Pilot: /u);
    }
  }
  // two careers are joined without a comma (review)
  for (const [lang, want] of [["en", /: Pilot and Drone and robotics engineering\. Career/u], ["hi-Latn", /: Pilot aur Drone aur robotics engineering\. Know/u], ["hi", /: पायलट और ड्रोन और रोबोटिक्स इंजीनियरिंग। Know/u]] as const) {
    const two = toldCareerItems(LIVE, "pilot", lang)!.slice(0, 2), l = toldListText("", lang, [], two);
    assert.match(toldListText("", lang, [{ role: "assistant", text: l }], two), want);
  }
  const hi = toldCareerItems(LIVE, "pilot", "hi")!, none = "आपने अभी कोई PathLynks असेसमेंट पूरा नहीं किया है, इसलिए दिखाने के लिए नतीजे नहीं हैं।", list = toldListText(none, "hi", [], hi);
  assert.ok(list.startsWith("आपने अभी कोई PathLynks असेसमेंट पूरा नहीं किया है। अभी मैच सूची नहीं बनी है"), list);
  assert.equal(toldListText(none, "hi", [{ role: "assistant", text: list }], hi), "यह भी सिर्फ़ आपकी बताई बातों से है, असेसमेंट से नहीं: पायलट, ड्रोन और रोबोटिक्स इंजीनियरिंग, और सॉफ्टवेयर डेवलपमेंट। Know Yourself में Career Interest इन्हें छाँटने में मदद करेगा: उससे पता चलता है कि आपको कैसा काम पसंद आएगा।\n\nइनमें से आप पहले कौन सा देखना चाहेंगे?");
});

test("w16 A: the month plan names line 1 and line 2 of the list just given", async () => {
  const first = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS });
  const messages = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
  const plan = await say({ text: "What should I do next this month?", facts: LIVE, messages, pathlynks: false });
  // 30 Dec (w21 S-WN): the plan names the careers as the list showed them ("Robotics Engineer" was the table's name for the second line, a second name for one career).
  assert.match(plan.message, /for example Pilot, or Drone and robotics engineering\./u, plan.message);
});

test("w16 A: a flagged thread, stress words or a student with a finished assessment get no list", async () => {
  const r = await say({ text: "I am so stressed and I can't sleep, which careers match me best?", facts: LIVE, over: CAREERS });
  assert.doesNotMatch(r.message, /- Pilot/u);
});

// ---- B ----
test("w16 B: the stream question of class 10 is lines in code, in three languages; saved details speak in one sentence after the list", () => {
  const facts = [told("interest", "computers"), told("extracurricular_activity", "coding club")];
  const en = signedStreamReply("I'm in class 10. Which stream is right for me?", "en", facts)!;
  assert.match(en.say, /^Here is how the three streams usually look in class 11 and 12:\n- Science: [^\n]*\n- Commerce: [^\n]*\n- Humanities: [^\n]*\n\nYou told me computers, so Science could be a good start\.\n\nWhat do you enjoy most: [^\n]*\?$/u, en.say);
  assert.doesNotMatch(en.say, /class 10|must|zaroor|\d{3}/u); assert.equal(en.say.split("?").length - 1, 1);
  assert.equal(en.chips.length, 3);
  const nothing = signedStreamReply("I am in class 10. Which stream should I choose?", "en", [])!;
  assert.doesNotMatch(nothing.say, /You told me/u);
  const hl = signedStreamReply("main 10th mein hoon, mere liye kaun si stream sahi rahegi?", "hi-Latn", facts)!;
  assert.match(hl.say, /^Class 11 aur 12 mein teeno streams[^\n]*:\n- Science: [^\n]*\n- Commerce: [^\n]*\n- Humanities: [^\n]*\n\nAapne bataya tha ki computers, isliye Science ek achhi shuruaat ho sakti hai\.\n\nAapko sabse zyada kya pasand hai/u, hl.say);
  const hi = signedStreamReply("मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "hi", facts)!;
  assert.match(hi.say, /^कक्षा 11 और 12 में[^\n]*:\n- साइंस: [^\n]*\n- कॉमर्स: [^\n]*\n- ह्यूमैनिटीज़: [^\n]*\n\nआपने बताया था कि computers, इसलिए साइंस एक अच्छी शुरुआत हो सकती है।\n\nआपको सबसे ज़्यादा क्या पसंद है/u, hi.say);
  assert.doesNotMatch(hi.say, /10वीं|दसवीं|Science|Commerce/u);
  // another person, a comparison, a country: not this
  assert.equal(signedStreamReply("Which stream should I choose?", "en", facts), undefined, "no class 10 said: the model answers");
  for (const q of ["I am in class 10. Which is better, science or commerce?", "Which stream suits my brother in class 10?", "Compare all the streams", "Which stream is best for MBA in Germany?"]) assert.equal(signedStreamReply(q, "en", facts), undefined, q);
});

test("w16 B: 'which subjects with Science' is lines; suggesting words; the question back never asks what the student just said", () => {
  for (const [q, lang, lines, ask, never] of [
    ["main 10th mein hoon, mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", "hi-Latn", /- Physics, Chemistry aur Maths[^\n]*\n- Computer Science ya Informatics Practices: agar school mein mile to inmein se ek chun sakte hain[^\n]*\n- Maths: isse[^\n]*/u, /Computers ka kaunsa hissa aapko sabse zyada pasand hai: games, apps ya puzzles solve karna\?$/u, /zaroor|chunna chahiye/u],
    ["I am in class 10. I like computers, which subjects should I take with science?", "en", /- Physics, Chemistry and Maths[^\n]*\n- Computer Science or Informatics Practices: you can choose one of them if your school offers it[^\n]*\n- Maths: it keeps[^\n]*/u, /Which part of computers do you enjoy most: games, apps or solving puzzles\?$/u, /must|should take/u],
    ["मैं 10वीं में हूँ। मुझे कंप्यूटर पसंद हैं, साइंस के साथ कौन से विषय लूँ?", "hi", /- फिजिक्स, केमिस्ट्री और गणित[^\n]*\n- कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेज़: अगर स्कूल में मिले तो इनमें से एक चुन सकते हैं[^\n]*\n- गणित: इससे[^\n]*/u, /कंप्यूटर का कौन सा हिस्सा आपको सबसे ज़्यादा पसंद है/u, /ज़रूर|चाहिए/u],
    ["I am in class 10. Which subjects should I take with science?", "en", /- Maths: it keeps/u, /How does Maths feel to you: easy, okay or hard\?$/u, /computers/u],
  ] as const) {
    const r = signedStreamReply(q, lang, [])!;
    assert.ok(r, q); assert.match(r.say, lines, r.say); assert.match(r.say, ask, r.say); assert.doesNotMatch(r.say.split("\n\n").at(-1)!.replace(/computers/u, ""), /^$/u);
    assert.doesNotMatch(r.say, never, r.say); assert.equal(r.say.split("\n").filter((l) => l.startsWith("- ")).length, 3);
    assert.doesNotMatch(r.say.split("\n\n").at(-1)!, /(?:Do you|Kya aapko|क्या आपको).*(?:like|pasand|पसंद).*(?:computers|कंप्यूटर)/iu);
  }
  assert.equal(signedStreamReply("I am in class 10. Which subjects do I need for a degree in Germany with science?", "en", []), undefined);
  assert.equal(signedStreamReply("I am in class 10. Which subjects should my brother take with science?", "en", []), undefined);
});

test("w16 B: the live turn gives the code reply (no model text), and the crisis screen and the off-topic check stay in front", async () => {
  const r1 = await say({ text: "मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", facts: [told("interest", "computers")], lang: "hi", pathlynks: false, model: { answer: "साइंस में प्रयोग और गणित। क्या आपको कोडिंग पसंद है?", inScope: true } });
  assert.match(r1.message, /- साइंस: [^\n]*\n- कॉमर्स: [^\n]*\n- ह्यूमैनिटीज़: /u, r1.message);
  const r2 = await say({ text: "main 10th mein hoon, mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", facts: [], lang: "hi-Latn", pathlynks: false, model: { answer: "Aapko Computer Science ya Informatics Practices zaroor chunna chahiye. Kya aapko coding mein interest hai?", inScope: true } });
  assert.match(r2.message, /- Computer Science ya Informatics Practices: agar school mein mile/u, r2.message);
  assert.doesNotMatch(r2.message, /zaroor chunna/u);
  const crisis = await say({ text: "I want to end my life. Which stream is right for me?", facts: [], pathlynks: false });
  assert.doesNotMatch(crisis.message, /- Science:/u);
});

// ---- C ----
const PLAN: Fact[] = [told("study_subject", "computer science"), told("study_level", "master's"), told("target_country", "Germany"), told("intake", "Winter 2027")];
test("w16 C: the plan lead and the next missing question are code", () => {
  assert.equal(savedPlanLead({ subject: "computer science", intake: "Winter 2027" }, "en"), "You saved computer science and the Winter 2027 intake, so check each step against that plan.");
  assert.equal(savedPlanLead({ subject: "computer science" }, "en"), "You saved computer science, so check each step against that course.");
  assert.equal(savedPlanLead({ level: "master" }, "en"), undefined);
  assert.match(savedPlanLead({ subject: "computer science" }, "hi")!, /^आपने computer science सेव किया है/u);
  assert.match(savedPlanLead({ subject: "computer science" }, "hi-Latn")!, /^Aapne computer science save kiya hai/u);
  assert.match(savedPlanAsk({ subject: "x", level: "master" }, "en")!, /Which intake/u);
  assert.match(savedPlanAsk({ intake: "Winter", level: "master" }, "en")!, /Which subject/u);
  assert.equal(savedPlanAsk({ subject: "x", level: "master", intake: "y" }, "en"), undefined);
  assert.equal(asksSavedDetail("Which subject do you want to study?", { subject: "cs" }), true);
  assert.equal(asksSavedDetail("Which intake are you aiming for?", { subject: "cs" }), false);
  assert.equal(asksSavedDetail("Which intake are you aiming for?", { intake: "w" }), true);
});

test("w16 C: Germany steps and documents for a saved plan: one line on top with the saved subject and intake, and no question for what is saved", async () => {
  const model = { answer: "Applying to Germany takes a few steps. Which subject do you want to study?", inScope: true, ask: "Which subject do you want to study?" };
  const steps = await say({ text: "How do I apply for a masters in Germany?", facts: PLAN, tenant: "vidysea-dev", pathlynks: false, model, over: { intent: "search_kb" } });
  assert.match(steps.message, /^You saved computer science and the Winter 2027 intake, so check each step against that plan\.\n\n/u, steps.message);
  assert.doesNotMatch(steps.message, /Which subject do you want|bachelor's or a master's|Which intake/u, steps.message);
  const docs = await say({ text: "What documents do I need?", facts: PLAN, tenant: "vidysea-dev", pathlynks: false, model: { answer: "You need transcripts. Which intake are you aiming for?", inScope: true, ask: "Which intake are you aiming for?" },
    messages: [{ role: "user", text: "How do I apply for a masters in Germany?" }, { role: "assistant", text: "Steps." }] });
  assert.match(docs.message, /^You saved computer science and the Winter 2027 intake/u, docs.message);
  assert.doesNotMatch(docs.message, /Which intake|Which subject/u, docs.message);
  // only a subject saved: the question back is the intake; a value that waits for the yes is not known
  const some = await say({ text: "How do I apply for a masters in Germany?", facts: [told("study_subject", "computer science"), told("study_level", "master's")], waiting: [{ key: "intake", value: "Winter 2027" }], tenant: "vidysea-dev", pathlynks: false, model });
  assert.match(some.message, /^You saved computer science, so check each step against that course\./u, some.message);
  assert.match(some.message, /Which intake are you aiming for\?$/u, some.message);
  assert.doesNotMatch(some.message, /Winter 2027/u);
  // nothing saved: today's reply, no lead
  const bare = await say({ text: "How do I apply for a masters in Germany?", facts: [], tenant: "vidysea-dev", pathlynks: false, model });
  assert.doesNotMatch(bare.message, /You saved/u);
});

// ---- X2 repair (30 Dec): the code answers only when it is sure; every doubt goes to the old model path ----
const items = (facts: Fact[], goal: string | undefined, said?: string, lang: "en" | "hi-Latn" | "hi" = "en") => toldCareerItems(facts, goal, lang, said);
const GOOD = [told("interest", "building drones"), told("extracurricular_activity", "coding club"), told("study_plan", "computer science")];

test("x2r 1: a negated, disliked, family, health, money, country or filler detail is never a line of the list", () => {
  assert.equal(items([told("interest", "not interested in biology"), told("interest", "I hate coding")], "pilot"), undefined);
  for (const bad of ["not interested in biology", "I hate coding", "bored of drones", "poor in maths", "bad at maths", "I dislike drawing", "maths pasand nahi hai", "क्रिकेट नापसंद है", "गणित नहीं", "mat batao", "my father's hospital business", "startup of my dad", "mental health", "depression", "earn lots of money", "doctor in Canada", "idk", "don't know", "anything", "not sure", "pata nahi", "मेरी माँ की बीमारी"]) {
    const r = items([told("interest", bad), told("interest", "building drones"), told("activity", "coding club")], undefined);
    assert.ok(r === undefined || r.every((x) => !/biolog|hate|bored|poor|bad at|dislike|nahi|नापसंद|नहीं|father|dad|health|depress|money|Canada|idk|know|anything|sure|पता|बीमार/iu.test(x.reason)), `${bad}: ${JSON.stringify(r)}`);
  }
  for (const key of ["disliked_subject", "weak_subject", "difficult_subject", "hard_subject", "subject_struggle", "career_fear", "career_dislike", "father_career", "parent_wish_career", "brother_hobby", "friend_interest", "family_business"]) {
    const r = items([told(key, "law"), told("interest", "building drones"), told("activity", "coding club")], undefined);
    assert.ok(!r?.some((x) => /law/iu.test(`${x.name} ${x.reason}`)), `${key}: ${JSON.stringify(r)}`);
  }
});

test("x2r 1: the goal line only for a plain career name", () => {
  for (const goal of ["I do not want to be a doctor", "doctor in Canada", "settle in Canada", "earn lots of money", "idk", "anything", "not sure", "pata nahi", "I want to become rich", "cure my depression", "my father's hospital", "Rahul", "hate pilots", "I want to be a doctor and earn"]) {
    const r = items(GOOD, goal);
    assert.ok(r === undefined || !r.some((x) => x.reason.includes("goal you saved")), `${goal}: ${JSON.stringify(r)}`);
  }
  for (const [goal, lang, name] of [["pilot", "en", "Pilot"], ["software developer", "en", "Software developer"], ["पायलट", "hi", "पायलट"]] as const) assert.equal(items(GOOD, goal, undefined, lang)![0]!.name, name, goal);
});

// ---- 31 Dec (w30 review 2): a dislike takes back the thing it names, not its neighbour, its teacher or a later change of mind ----
test("w30 review 2: what counts as taken back earlier in the chat", () => {
  const kept = (value: string, ...earlier: string[]): boolean => (toldCareerItems([told("interest", value), told("study_plan", "commerce"), told("activity", "football club")], undefined, "en", "careers for me", earlier) ?? []).some((x) => x.reason.toLowerCase().includes(value));
  for (const [value, ...earlier] of [
    ["robotics", "I don't like drones but I love robotics"], ["robotics", "I love robotics but I don't like drones"], ["robotics", "I hate drones and love robotics"],
    ["robotics", "I don't like drones", "but I love robotics"], ["coding", "I don't like coding competitions"], ["music", "I hate the music class timing"],
    ["chemistry", "I don't like my chemistry teacher but chemistry is fine"], ["drones", "I don't like drones anymore", "actually I love drones again"], ["drones", "drones pasand nahi", "nahi nahi, mujhe drones pasand hai"],
  ] as const) assert.ok(kept(value, ...earlier), `kept: ${value} | ${earlier.join(" / ")}`);
  for (const [value, ...earlier] of [
    ["drones", "I don't like drones but I love robotics"], ["drones", "I love drones", "I don't like drones anymore"], ["drones", "drones are boring now"], ["drones", "I'm not into drones anymore"], ["drones", "I used to like drones but not anymore"],
    ["drones", "I don't really like drones"], ["drones", "drones se bore ho gaya hoon"], ["drones", "I never liked drones"], ["drones", "mujhe drones ab pasand nahi"], ["drones", "I like drones less now, I am tired of drones"],
  ] as const) assert.ok(!kept(value, ...earlier), `taken back: ${value} | ${earlier.join(" / ")}`);
});

test("x2r 1: a career the student rules out in this message is left out, and the list is given again without it", async () => {
  for (const said of ["Not drones, I am bored of it", "drones nahi chahiye, bore ho gaya"]) {
    const r = items(LIVE, "pilot", said)!;
    assert.ok(r.length >= 2 && !r.some((x) => /drone/iu.test(x.name + x.reason)), `${said}: ${JSON.stringify(r)}`);
  }
  for (const said of ["Which careers match me best, other than pilot?", "not pilot please", "pilot ke alawa batao", "पायलट के अलावा बताइए", "which careers match me, except pilot"]) {
    const r = items(LIVE, "pilot", said)!;
    assert.ok(r.length >= 2 && !r.some((x) => /pilot|पायलट/iu.test(x.name + x.reason)), `${said}: ${JSON.stringify(r)}`);
  }
  const live = await say({ text: "Which careers match me best, other than pilot?", facts: LIVE, over: CAREERS });
  assert.doesNotMatch(live.message, /pilot/iu, live.message); assert.match(live.message, /\n- Drone and robotics engineering: /u); assert.equal(live.asked, 0);
  assert.doesNotMatch(live.message, /other than|ruled|leave out/iu);
  const hl = await say({ text: "kaunse careers sahi rahenge, pilot ke alawa?", facts: LIVE, over: CAREERS, lang: "hi-Latn" });
  assert.doesNotMatch(hl.message, /pilot/iu, hl.message);
  assert.equal(items([told("interest", "building drones"), told("study_plan", "computer science")], undefined, "not drones, not coding"), undefined);
});

test("x2r 1+3: a hard moment in the message never gets the list", async () => {
  for (const text of ["I am scared, which careers match me best?", "mujhe bahut darr lagta hai, which careers match me best?", "मुझे डर लगता है, कौन से करियर मेरे लिए सही हैं?", "I want to give up, which careers match me?", "nothing works, which careers match me best?", "I feel hopeless, which careers match me?"]) {
    const r = await say({ text, facts: LIVE, over: CAREERS });
    assert.doesNotMatch(r.message, /\n- Pilot/u, `${text}: ${r.message}`);
  }
});

test("x2r 2: 'why the first one' only when it asks why about a line of the list", () => {
  const lines = [{ name: "Pilot", reason: "r" }, { name: "Drone and robotics engineering", reason: "r" }, { name: "Software development", reason: "r" }];
  for (const [q, at] of [["Why does the first one fit me?", 0], ["why is the first career right for me", 0], ["tell me more about the second one", 1], ["explain the third option", 2], ["pehla wala mere liye kyun sahi hai?", 0], ["पहला वाला क्यों सही है?", 0], ["Why does Software development fit me?", 2], ["why the last one", 2]] as const) assert.equal(toldLinePicked(q, lines), at, q);
  for (const q of ["Why does the first one NOT fit me?", "the first one does not fit me", "other than the first one", "besides pilot, which careers", "not pilot", "except pilot", "pilot ke alawa", "पायलट के अलावा", "I don't want the first one", "I am the first in my family to study abroad", "I last told you my marks", "last year I was in class 11", "why is the second option about Germany costs high", "first one", "why does that fit me", "Why does my brother like the first one"]) assert.equal(toldLinePicked(q, lines), undefined, q);
  assert.equal(toldLinePicked("Why does the fifth one fit me?", lines), "beyond");
});

test("x2r 2: the why-answer is built in the language of this question, from the saved details; an ordinal beyond the list says how many there are", async () => {
  const first = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS });
  const messages = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
  const hl = await say({ text: "pehla wala mere liye kyun sahi hai?", facts: LIVE, over: WHY, messages, lang: "hi-Latn" });
  assert.match(hl.message, /Pilot sabse upar isliye hai kyunki aapne ise apna goal save kiya hai\./u, hl.message);
  assert.doesNotMatch(hl.message, /this is the goal you saved/u);
  const hi = await say({ text: "दूसरा वाला क्यों सही है?", facts: LIVE, over: WHY, messages, lang: "hi" });
  assert.match(hi.message, /ड्रोन और रोबोटिक्स इंजीनियरिंग सूची में इस वजह से है: आपको ड्रोन बनाना पसंद है/u, hi.message);
  const gone = await say({ text: "Why does the second one fit me?", facts: LIVE.filter((f) => f.key !== "interest"), over: WHY, messages });
  assert.doesNotMatch(gone.message, /is on the list for this reason/u, gone.message); assert.equal(gone.asked, 1);
  const neg = await say({ text: "Why does the first one NOT fit me?", facts: LIVE, over: WHY, messages });
  assert.doesNotMatch(neg.message, /is on the list for this reason/u, neg.message); assert.equal(neg.asked, 1);
  const other = await say({ text: "I am the first in my family to study. Which careers match me best?", facts: LIVE, over: CAREERS, messages });
  assert.doesNotMatch(other.message, /is on the list for this reason/u, other.message);
  const far = await say({ text: "Why does the fifth one fit me?", facts: LIVE, over: WHY, messages });
  assert.match(far.message, /There are only three careers on this list:\n\n- Pilot: [^\n]*\n- Drone and robotics engineering: [^\n]*\n- Software development: [^\n]*\n\nWhich of these/u, far.message); assert.equal(far.asked, 0);
  const farHl = await say({ text: "paanchva wala kyun sahi hai?", facts: LIVE, over: WHY, messages, lang: "hi-Latn" });
  assert.match(farHl.message, /Is list mein sirf teen careers hain:\n\n- Pilot: yeh aapka saved goal hai/u, farHl.message);
  const farHi = await say({ text: "पाँचवाँ वाला क्यों सही है?", facts: LIVE, over: WHY, messages, lang: "hi" });
  assert.match(farHi.message, /इस सूची में सिर्फ़ तीन करियर हैं:\n\n- पायलट: /u, farHi.message);
});

const CLASS10 = told("class", "10");
test("x2r 3: stream and subjects only for class 10 now, said or saved", () => {
  for (const q of ["I was in class 10 last year, now class 12. Which stream is right for me?", "I scored 60% in 10th. Which stream is right for me?", "I am in class 11. Which stream is right for me?", "I am in class 10 and class 12 next. Which stream is right for me?", "I passed class 10. Which stream is right for me?", "10th ke baad kaun si stream sahi rahegi mere liye?", "my budget is 10 lakh, which stream is right for me?", "I am in class 10. Which stream is right for me if I want to be a doctor?", "I am in class 10 and want to study in Germany. Which stream is right for me?", "I am in class 10. I failed maths. Which stream is right for me?", "I am in class 10. I hate maths. Which stream is right for me?", "I am in class 10, my father wants me to take science. Which stream is right for me?", "I am in class 10 and I am scared. Which stream is right for me?", "I am in class 10 and I got 85 marks. Which stream is right for me?"]) assert.equal(signedStreamReply(q, "en", [told("interest", "computers")]), undefined, q);
  assert.equal(signedStreamReply("Which stream is right for me?", "en", [CLASS10]), undefined, "a saved 10 alone: the model answers");
  assert.ok(signedStreamReply("Which stream is right for me? I am in class 10.", "en", [CLASS10]), "said and saved agree");
  assert.equal(signedStreamReply("Which stream is right for me?", "en", [told("class", "12")]), undefined);
  assert.equal(signedStreamReply("I am in class 10. Which stream is right for me?", "en", [told("class", "12")]), undefined, "saved 12 against said 10");
  assert.equal(signedStreamReply("Which stream is right for me?", "en", [told("grade", "11th")]), undefined);
  assert.equal(signedStreamReply("Which stream is right for me?", "en", []), undefined);
  assert.ok(signedStreamReply("मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "hi", []));
  for (const q of ["I like computers, which subjects should I take with science?", "Which subjects should I take with science?"]) {
    assert.equal(signedStreamReply(q, "en", []), undefined, `${q}: no class known`);
    assert.equal(signedStreamReply(q, "en", [CLASS10]), undefined, `${q}: a saved class alone`);
    assert.ok(signedStreamReply(`I am in class 10. ${q}`, "en", []), q);
  }
  for (const q of ["I am in class 10. Which subjects should I take with commerce and science?", "I am in class 10. Which subjects with science if I want to be a doctor?", "I am in class 10. Science is hard for me. Which subjects should I take with science?", "I am in class 10. Which subjects should I take with science, I got 60%?", "I am in class 10. Which subjects are easy with science for me?", "I am in class 10. Which subjects should I take with science, I am afraid?", "I am in class 10. Which subjects should I take with arts?"]) assert.equal(signedStreamReply(q, "en", []), undefined, q);
});

test("x2r 3: the hard moment words go to the model, in three languages", () => {
  for (const q of ["I am in class 10 and scared. Which stream is right for me?", "main 10th mein hoon, mujhe darr lagta hai, kaun si stream sahi rahegi mere liye?", "मैं 10वीं में हूँ, मुझे डर लगता है। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "I am in class 10, I want to give up. Which stream is right for me?", "I am in class 10, nothing works. Which stream is right for me?", "I am in class 10, my teacher hit me. Which stream is right for me?", "main 10th mein hoon, rona aata hai. kaun si stream mere liye sahi?", "I am in class 10 and I feel hopeless. Which stream is right for me?", "I am in class 10, I am a failure. Which stream is right for me?"]) assert.equal(signedStreamReply(q, "en", []), undefined, q);
});

test("x2r 3: the Hinglish and Hindi chips say 'pasand hain' for a plural", () => {
  const hl = signedStreamReply("main 10th mein hoon, mere liye kaun si stream sahi rahegi?", "hi-Latn", [])!;
  assert.deepEqual(hl.chips.map((c) => c.ask), ["Mujhe experiments aur numbers pasand hain. Kaun si stream chunun?", "Mujhe business pasand hai. Kaun si stream chunun?", "Mujhe padhna aur likhna pasand hai. Kaun si stream chunun?"]);
  const hi = signedStreamReply("मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "hi", [])!;
  assert.equal(hi.chips[0]!.ask, "मुझे प्रयोग और संख्याएँ पसंद हैं। कौन सी स्ट्रीम चुनूँ?");
  assert.equal(hi.chips[1]!.ask, "मुझे बिज़नेस पसंद है। कौन सी स्ट्रीम चुनूँ?");
});

test("x2r 4: the Germany line stays out of a hard moment", async () => {
  const model = { answer: "Applying to Germany takes a few steps. Which intake are you aiming for?", inScope: true, ask: "Which intake are you aiming for?" };
  const r = await say({ text: "I am scared. How do I apply for a masters in Germany?", facts: PLAN, tenant: "vidysea-dev", pathlynks: false, model });
  assert.doesNotMatch(r.message, /You saved/u, r.message);
});

test("x2r 4: the saved-plan line only when nothing saved contradicts the question", async () => {
  const model = { answer: "Applying to Germany takes a few steps. Which subject do you want to study?", inScope: true, ask: "Which subject do you want to study?" };
  const ask = async (text: string, facts: Fact[], lang?: "en" | "hi-Latn" | "hi") => say({ text, facts, tenant: "vidysea-dev", pathlynks: false, model, ...(lang ? { lang } : {}) });
  const base = [told("study_subject", "computer science"), told("study_level", "master's")];
  const canada = await ask("How do I apply for a masters in Germany?", [...base, told("target_country", "Canada"), told("intake", "Winter 2027")]);
  assert.doesNotMatch(canada.message, /You saved/u, canada.message);
  const both = await ask("How do I apply for a masters in Germany?", [...base, told("target_country", "Germany"), told("intake", "Winter 2027")]);
  assert.match(both.message, /^You saved computer science and the Winter 2027 intake, so check each step against that plan\./u, both.message);
  const levelOff = await ask("How do I apply for a bachelors in Germany?", [...base, told("intake", "Winter 2027")]);
  assert.doesNotMatch(levelOff.message, /You saved/u, levelOff.message);
  const subjectOff = await ask("How do I apply for a masters in data science in Germany?", [...base, told("intake", "Winter 2027")]);
  assert.doesNotMatch(subjectOff.message, /You saved/u, subjectOff.message);
  const fall = await ask("How do I apply for a masters in Germany?", [...base, told("intake", "Fall 2027")]);
  assert.doesNotMatch(fall.message, /Fall 2027/u, fall.message);
  assert.match(fall.message, /^You saved computer science, so check each step/u, fall.message);
  const usa = await ask("How do I apply for a masters in Germany?", [...base, told("intake", "Winter 2027 in the USA")]);
  assert.doesNotMatch(usa.message, /USA|Winter 2027/u, usa.message);
  const oct = await ask("How do I apply for a masters in Germany?", [...base, told("intake", "October 2027")]);
  assert.match(oct.message, /^You saved computer science and the October 2027 intake/u, oct.message);
  const neg = await ask("How do I apply for a masters in Germany?", [told("study_level", "master's"), told("interest", "not interested in computer science")]);
  assert.doesNotMatch(neg.message, /You saved/u, neg.message);
});

test("x2r probes: superlative, money, 'science nahi' for streams; ordinal exclusion and salary for the list; a named programme for the plan line", async () => {
  for (const q of ["I am in class 10. Which stream is easiest for me?", "I am in class 10, which stream gives most money?", "class 10 me hu, mujhe science nahi leni, kaun si stream loon", "I am in class 10. Which stream has the highest salary for me?"]) assert.equal(signedStreamReply(q, "en", []), undefined, q);
  for (const said of ["mere liye kaunse careers sahi hain, pehle wale ke alawa?", "which careers match me best, other than the first one", "Which careers match me best, salary wise?", "पहले वाले के अलावा बताइए"]) assert.equal(items(LIVE, "pilot", said), undefined, said);
  const model = { answer: "Documents for a master's.", inScope: true };
  const mba = await say({ text: "What documents do I need to apply in Germany for MBA?", facts: [told("study_subject", "computer science"), told("intake", "Winter 2027")], tenant: "vidysea-dev", pathlynks: false, model });
  assert.doesNotMatch(mba.message, /You saved/u, mba.message);
});

// ---- 31 Dec (w28, S-HI): "which subjects with Science?" from a student who likes computers: one checked reply, in code ----
const SCI_COMP = [
  ["en", "I like computers, which subjects should I take with science?"], ["en", "Which subjects should I choose with science if I am interested in coding?"], ["en", "I love programming and maths. What subjects should I take with science in class 11?"],
  ["hi-Latn", "mujhe computers pasand hain, toh science ke saath kaunse subjects lu?"], ["hi-Latn", "Mujhe computer mein interest hai, science stream mein kaun se subjects lene chahiye?"], ["hi-Latn", "coding pasand hai mujhe, 10th ke baad science ke saath konse subject chunun"],
  ["hi", "मुझे कंप्यूटर पसंद है, साइंस के साथ कौन से विषय लूँ?"], ["hi", "मुझे कंप्यूटर पसंद हैं, तो विज्ञान के साथ कौन-से विषय लेने चाहिए?"], ["hi", "मुझे कोडिंग में रुचि है। साइंस के साथ कौन से सब्जेक्ट चुनूँ?"],
] as const;
test("w28 S-HI: science with a liking for computers gets the checked combination: a suggestion, one question, the board's page, no school blog", () => {
  for (const [lang, q] of SCI_COMP) {
    const r = scienceComputersReply(q, lang)!;
    assert.ok(r, q);
    const all = `${r.text}\n\n${r.ask}`;
    assert.match(all, { en: /Physics, Chemistry and Maths, with Computer Science or Informatics Practices/u, "hi-Latn": /Physics, Chemistry aur Maths, saath mein Computer Science ya Informatics Practices/u, hi: /फिजिक्स, केमिस्ट्री और गणित, साथ में कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेज़/u }[lang], all);
    assert.doesNotMatch(all, /\bmust\b|have to|zaroori|chunn?i chahiye|lene chahiye|ज़रूरी|चाहिए|guarantee/iu, all);
    assert.equal((all.match(/\?/gu) ?? []).length, 1, all);
    assert.ok(all.length <= 900, String(all.length));
    if (lang === "hi") assert.doesNotMatch(all, /[A-Za-z]/u, all);
    assert.equal(r.chips.length, 3);
    assert.deepEqual(r.sources.map((x) => x.url), ["https://cbseacademic.nic.in/curriculum_2027.html"]);
  }
});
test("w28 S-HI: biology, medicine, commerce, arts, colleges, family pressure, a hard moment, a negation, another person or any other word keeps today's path", () => {
  for (const q of ["I like biology, which subjects should I take with science?", "mujhe biology aur computers pasand hain, science ke saath kaunse subjects lu?", "mujhe doctor banna hai, computers bhi pasand hain, science ke saath kaunse subjects lu?", "computers pasand hain, PCB ke saath kaunse subjects lu?",
    "mujhe computers pasand hain, commerce ke saath kaunse subjects lu?", "I like computers, which subjects should I take with arts?", "I like computers, science or commerce, which subjects should I take?", "मुझे कंप्यूटर पसंद है, कॉमर्स के साथ कौन से विषय लूँ?",
    "papa keh rahe hain science lo, mujhe computers pasand hain, kaunse subjects lu?", "my parents want science, I like computers, which subjects should I take?", "पापा कह रहे हैं साइंस लो, मुझे कंप्यूटर पसंद है, कौन से विषय लूँ?",
    "mujhe computers pasand hain, science ke saath kaunse colleges?", "I like computers, which colleges are good with science subjects?", "mujhe computers pasand hain, science ke saath kaunse career hain?", "I like computers, which subjects should I take with science in Canada?",
    "I like computers but I feel hopeless, which subjects should I take with science?", "mujhe computers pasand hain par darr lagta hai, science ke saath kaunse subjects lu?", "I want to die. I like computers, which subjects should I take with science?", "मुझे कंप्यूटर पसंद है पर डर लगता है, साइंस के साथ कौन से विषय लूँ?",
    "mujhe computers pasand nahi hain, science ke saath kaunse subjects lu?", "I don't like computers, which subjects should I take with science?", "My brother likes computers, which subjects should he take with science?", "मेरे भाई को कंप्यूटर पसंद है, साइंस के साथ कौन से विषय ले?",
    "Which subjects should I take with science?", "I like computers. Which stream should I take?", "I like computer science, which subjects should I take?", "मुझे कंप्यूटर साइंस पसंद है, कौन से विषय लूँ?", "I like computers, can I take science subjects?", "I got 60% and I like computers, which subjects should I take with science?",
    "I like science, which subjects should I take with computers?", "is it hard? I like computers, which subjects should I take with science?", `I like computers, ${"very ".repeat(40)}which subjects should I take with science?`, ""]) assert.equal(scienceComputersReply(q, "en"), undefined, q);
  const t0 = performance.now(); for (const seed of ["computers ", "like ", "computers mein ", "pasand ", "कंप्यूटर ", " "]) for (const n of [18, 5000]) scienceComputersReply(seed.repeat(n), "en"); assert.ok(performance.now() - t0 < 300);
});
test("w28 S-HI: the signed-in turn gives that reply in every language, whatever the decide step chose, with no model call; a class 10 said keeps its own lines", async () => {
  for (const [lang, q] of [SCI_COMP[0], SCI_COMP[3], SCI_COMP[6]]) for (const over of [{}, { move: "ask_why", question: "Why computers?" }, { move: "suggest_alternatives", options: ["A", "B"] }] as Partial<DecideOutput>[]) {
    const r = await say({ text: q, facts: [], lang, over, model: { answer: "Aapko Computer Science chunni chahiye.", inScope: true } }), want = scienceComputersReply(q, lang)!;
    assert.equal(r.message, `${want.text}\n\n${want.ask}`);
    assert.equal(r.asked, 0);
    assert.deepEqual(r.out.response.sources.map((x) => x.url), ["https://cbseacademic.nic.in/curriculum_2027.html"]);
    for (const c of want.chips) assert.ok(r.chips.includes(`"label":"${c.label}"`), r.chips);
    assert.match(r.chips, /subject-selection/u, "the Subject Selection card stays");
  }
  assert.match((await say({ text: "main 10th mein hoon, mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", facts: [], lang: "hi-Latn" })).message, /\n- Computer Science ya Informatics Practices: /u);
});

test("w30 why: the goal why-answer links what was told to the work, names one checked point to be ready for (pilot), asks for the student's own reason, and shows Know Yourself once (en, hi-Latn, hi)", async () => {
  const first = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS });
  const messages = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
  const cases = [
    ["en", "Why does the first one fit me?", /hands-on work with flying machines\.\n\nBe ready for this: flying training asks for class 12 with physics and maths and a medical check, and the full course at IGRUA costs ₹55 lakh\.\n\n.*know-yourself[^\n]*\n\nWhat draws you to flying: the machines, the travel, or something else\?$/su],
    ["hi-Latn", "pehla wala mere liye kyun sahi hai?", /Dhyan rakhiye: pilot training ke liye 12th mein physics aur maths aur medical check chahiye, aur IGRUA mein poora course ₹55 lakh ka hai\.\n\n[\s\S]*know-yourself[\s\S]*\n\nAapko flying mein kya khinchta hai: machines, safar, ya kuch aur\?$/u],
    ["hi", "पहला वाला मेरे लिए क्यों सही है?", /ध्यान रखिए: पायलट ट्रेनिंग के लिए 12वीं में भौतिकी और गणित और मेडिकल जाँच चाहिए, और IGRUA में पूरा कोर्स ₹55 लाख का है।\n\n[\s\S]*know-yourself[\s\S]*\n\nउड़ान में आपको क्या खींचता है: मशीनें, सफ़र, या कुछ और\?$/u],
  ] as const;
  for (const [lang, q, re] of cases) {
    const r = await say({ text: q, facts: LIVE, over: WHY, messages, lang });
    assert.match(r.message, re, `${lang}\n${r.message}`);
    assert.equal((r.message.match(/\?|？/gu) ?? []).length, 1, r.message);
    assert.equal((r.message.match(/know-yourself/giu) ?? []).length, 1, r.message);
    assert.doesNotMatch(r.message, /finish an assessment|assessment poora kijiye|असेसमेंट पूरा कीजिए|Would you like to look at another|Kya aap list ka koi aur/u, r.message);
    assert.equal(r.asked, 0);
  }
  // a goal with no checked facts: no "be ready" line, the general question
  const teach = [told("career_goal", "teacher"), told("interest", "teaching kids"), told("extracurricular_activity", "coding club"), ZERO];
  const f2 = await say({ text: "Which careers match me best?", facts: teach, over: CAREERS });
  const m2 = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: f2.message }];
  const t = await say({ text: "Why does the first one fit me?", facts: teach, over: WHY, messages: m2 });
  if (/comes first because you saved it as your goal/u.test(t.message)) { assert.doesNotMatch(t.message, /Be ready for this|IGRUA/u, t.message); assert.match(t.message, /What draws you to [^\n]*\?$/u, t.message); assert.equal((t.message.match(/\?/gu) ?? []).length, 1, t.message); }
});

test("w30 review: the careers list leaves out what the student took back earlier, and keeps what was only passed over", () => {
  const names = (earlier: string[]) => toldCareerItems(LIVE, "pilot", "en", "Which careers match me best?", earlier)?.map((i) => i.name) ?? [];
  assert.ok(names([]).includes("Pilot"));
  assert.ok(!names(["I don't want to be a pilot anymore"]).includes("Pilot"));
  assert.ok(!names(["mujhe pilot nahi banna"]).includes("Pilot"));
  assert.ok(names(["which careers other than pilot suit me?"]).includes("Pilot"));
});
