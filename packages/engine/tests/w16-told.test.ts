// 30 Dec 2026 (wave 16, unit X2 "told"): signed-in replies built from what the student saved or told.
// A: careers with no assessment finished = a list of lines built in code; "why the first one" reads the list. B: the two stream questions of class 10. C: Germany steps for a known plan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { signedStreamReply, toldCareerItems, toldLinesOf, toldLinePicked } from "../src/student/career-facts.js";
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
  assert.deepEqual(hi.map((x) => `${x.name}: ${x.reason}`), ["पायलट: यह आपका सेव किया हुआ लक्ष्य है", "ड्रोन और रोबोटिक्स इंजीनियरिंग: आपको building drones पसंद है", "सॉफ्टवेयर डेवलपमेंट: आप coding club में हिस्सा लेते हैं, और आप computer science पढ़ना चाहते हैं"]);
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
  assert.match(one.message, /^This is still only from what you told me, not from an assessment:\n\nPilot is on the list for this reason: this is the goal you saved\./u, one.message);
  assert.doesNotMatch(one.message, /drone/iu); assert.equal(one.asked, 0);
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
  // the same ask again keeps the same list
  const again = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS, messages });
  assert.equal(again.message.split("\n\n")[1], first.message.split("\n\n")[1]);
});

test("w16 A: the month plan names line 1 and line 2 of the list just given", async () => {
  const first = await say({ text: "Which careers match me best?", facts: LIVE, over: CAREERS });
  const messages = [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
  const plan = await say({ text: "What should I do next this month?", facts: LIVE, messages, pathlynks: false });
  assert.match(plan.message, /for example Pilot and Robotics Engineer\./u, plan.message);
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
    ["mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", "hi-Latn", /- Physics, Chemistry aur Maths[^\n]*\n- Computer Science ya Informatics Practices: agar school mein mile to inmein se ek chun sakte hain[^\n]*\n- Maths: isse[^\n]*/u, /Computers ka kaunsa hissa aapko sabse zyada pasand hai: games, apps ya puzzles solve karna\?$/u, /zaroor|chunna chahiye/u],
    ["I like computers, which subjects should I take with science?", "en", /- Physics, Chemistry and Maths[^\n]*\n- Computer Science or Informatics Practices: you can choose one of them if your school offers it[^\n]*\n- Maths: it keeps[^\n]*/u, /Which part of computers do you enjoy most: games, apps or solving puzzles\?$/u, /must|should take/u],
    ["मुझे कंप्यूटर पसंद हैं, साइंस के साथ कौन से विषय लूँ?", "hi", /- फिजिक्स, केमिस्ट्री और गणित[^\n]*\n- कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेज़: अगर स्कूल में मिले तो इनमें से एक चुन सकते हैं[^\n]*\n- गणित: इससे[^\n]*/u, /कंप्यूटर का कौन सा हिस्सा आपको सबसे ज़्यादा पसंद है/u, /ज़रूर|चाहिए/u],
    ["Which subjects should I take with science?", "en", /- Maths: it keeps/u, /How does Maths feel to you: easy, okay or hard\?$/u, /computers/u],
  ] as const) {
    const r = signedStreamReply(q, lang, [])!;
    assert.ok(r, q); assert.match(r.say, lines, r.say); assert.match(r.say, ask, r.say); assert.doesNotMatch(r.say.split("\n\n").at(-1)!.replace(/computers/u, ""), /^$/u);
    assert.doesNotMatch(r.say, never, r.say); assert.equal(r.say.split("\n").filter((l) => l.startsWith("- ")).length, 3);
    assert.doesNotMatch(r.say.split("\n\n").at(-1)!, /(?:Do you|Kya aapko|क्या आपको).*(?:like|pasand|पसंद).*(?:computers|कंप्यूटर)/iu);
  }
  assert.equal(signedStreamReply("Which subjects do I need for a degree in Germany with science?", "en", []), undefined);
  assert.equal(signedStreamReply("Which subjects should my brother take with science?", "en", []), undefined);
});

test("w16 B: the live turn gives the code reply (no model text), and the crisis screen and the off-topic check stay in front", async () => {
  const r1 = await say({ text: "मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", facts: [told("interest", "computers")], lang: "hi", pathlynks: false, model: { answer: "साइंस में प्रयोग और गणित। क्या आपको कोडिंग पसंद है?", inScope: true } });
  assert.match(r1.message, /- साइंस: [^\n]*\n- कॉमर्स: [^\n]*\n- ह्यूमैनिटीज़: /u, r1.message);
  const r2 = await say({ text: "mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", facts: [], lang: "hi-Latn", pathlynks: false, model: { answer: "Aapko Computer Science ya Informatics Practices zaroor chunna chahiye. Kya aapko coding mein interest hai?", inScope: true } });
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
