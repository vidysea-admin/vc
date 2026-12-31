// 31 Dec 2026 (w24 results): signed-in PathLynks students, "why does the first one fit me" and the repeated results lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { type LlmProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const fake = (answer: (req: { skillName: string; input: unknown }) => unknown) => ({ kind: "mock", model: "fake", generate: (async (req: { skillName: string; input: unknown }) => answer(req)) as LlmProvider["generate"] } as LlmProvider);
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const EMPTY_PORT = { getStudentProfile: async () => ({ status: "ok", data: null }), getSavedCareers: async () => ({ status: "ok", data: [] }), getCompareList: async () => ({ status: "ok", data: [] }),
  getCategoryFits: async () => ({ status: "ok", data: [] }), getAssessmentStatus: async () => ({ status: "ok", data: { status: "none", completed: 0, inProgress: 0, totalResponses: 0 } }), getCombinedReportSummary: async () => ({ status: "unavailable" }) };
const ZERO: Fact = { key: "assessment_status", value: "0 assessments completed", source: "pathlynks" };
const told = (key: string, value: string): Fact => ({ key, value, source: "student-confirmed" });
const PAGE = { v: 1, at: "other", state: "unreadable" }; // what the live widget sends with every turn
type Msg = { role: "user" | "assistant"; text: string };
type Say = { text: string; facts: Fact[]; over?: Partial<DecideOutput>; messages?: Msg[]; lang?: "en" | "hi-Latn" | "hi" };
async function say(a: Say) {
  const model = fake((r) => (r.skillName === "kb-general-guidance" ? { answer: "Start with one small project this month.", inScope: true } : {}));
  const understand = { provider: fake(() => decided(a.over)), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand, pathlynks: EMPTY_PORT,
    detectLanguage: async () => ({ lang: a.lang ?? "en", script: a.lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text: a.text, page: PAGE,
    memory: { revision: "r1", messages: a.messages ?? [], facts: a.facts } } as never);
  return { message: out.response.message ?? "", ui: JSON.stringify(out.response.ui ?? {}), out };
}
const CAREERS = { readers: ["pathlynks_career_fit"] } as Partial<DecideOutput>;

// ---- fault 1: why does the first one fit me, nothing finished ----
const LIVE: Fact[] = [told("career_goal", "pilot"), told("interest", "building drones"), told("extracurricular_activity", "coding club"), ZERO];
const listOf = async (facts: Fact[], lang?: "hi-Latn" | "hi"): Promise<Msg[]> => {
  const q = lang === "hi-Latn" ? "mere liye kaunse careers sahi rahenge?" : lang === "hi" ? "मेरे लिए कौन से करियर सही रहेंगे?" : "Which careers match me best?";
  const first = await say({ text: q, facts, over: CAREERS, ...(lang ? { lang } : {}) });
  return [{ role: "user", text: q }, { role: "assistant", text: first.message }];
};
test("w24 f1: the goal line is answered straight: the goal put it first, one true link, the first real step (en)", async () => {
  const r = await say({ text: "Why does the first one fit me?", facts: LIVE, over: CAREERS, messages: await listOf(LIVE) });
  assert.match(r.message, /Pilot comes first because you saved it as your goal, not because of an assessment result\./u, r.message);
  assert.match(r.message, /You like building drones, which is hands-on work with flying machines\./u, r.message);
  assert.doesNotMatch(r.message, /on the list for this reason|coding club/u, "the circular lead and a second loose link are gone");
  assert.match(r.message, /finish an assessment in Know Yourself/u, r.message);
  assert.match(r.message, /know-yourself/u, "the page stands under the step");
});
test("w24 f1: a detail that does not fit the goal is left out; no link at all, step still given", async () => {
  const facts = [told("career_goal", "pilot"), told("interest", "cooking"), ZERO, told("extracurricular_activity", "chess")];
  const r = await say({ text: "Why does the first one fit me?", facts, over: CAREERS, messages: await listOf(facts) });
  assert.match(r.message, /Pilot comes first because you saved it as your goal/u, r.message);
  assert.doesNotMatch(r.message, /cooking|chess|flying machines/iu, r.message);
  assert.match(r.message, /finish an assessment/u, r.message);
});
test("w24 f1: Hinglish and Hindi say the same, no Latin words in Hindi but product names", async () => {
  const hl = await say({ text: "pehla wala mere liye kyun sahi hai?", facts: LIVE, over: CAREERS, messages: await listOf(LIVE), lang: "hi-Latn" });
  assert.match(hl.message, /Pilot sabse upar isliye hai kyunki aapne ise apna goal save kiya hai, kisi assessment ke result ki wajah se nahi\./u, hl.message);
  assert.match(hl.message, /Pehla kadam: Know Yourself mein/u, hl.message);
  const hi = await say({ text: "पहला मुझे क्यों सूट करता है?", facts: LIVE, over: CAREERS, messages: await listOf(LIVE), lang: "hi" });
  assert.match(hi.message, /पायलट सबसे ऊपर इसलिए है क्योंकि आपने इसे अपना लक्ष्य सेव किया है/u, hi.message);
  assert.match(hi.message, /पहला कदम: Know Yourself में/u, hi.message);
});
test("w24 f1: a goal with no checked way in keeps the detail the list already named, as one plain link", async () => {
  const facts = [told("career_goal", "software engineer"), told("extracurricular_activity", "coding club"), told("interest", "building drones"), ZERO];
  const r = await say({ text: "Why does the first one fit me?", facts, over: CAREERS, messages: await listOf(facts) });
  assert.match(r.message, /Software developer comes first because you saved it as your goal, not because of an assessment result\. You take part in coding club\./u, r.message);
});

// ---- fault 2: the "nearly level" remark once per chat; the why-the-first reply uses what VC holds ----
import { runStudentTurn as runTurn, type PathlynksPort } from "../src/student/graph.js";
import { studentProvider } from "./student-fixtures.js";
import { nearSaidBefore } from "../src/student/lang.js";
const unavailable = async () => ({ status: "unavailable" as const });
const MATCHES = { key: "career_matches", source: "pathlynks" as const, value: ["Healthcare (fit: 97, careers: Doctor, Nurse)", "Design (fit: 97, careers: Illustrator)", "Technology (fit: 96, careers: Tester)", "Finance (fit: 95, careers: Auditor)", "Law (fit: 70, careers: Lawyer)"].join("; ") };
const DONE = { key: "assessment_status", source: "pathlynks" as const, value: "3 assessments completed; Learning Style; Personality; Multiple Intelligence" };
const STYLE = { key: "assessment_learning_style", source: "pathlynks" as const, value: "Visual" };
const GOAL = { key: "career_goal", source: "student-confirmed" as const, value: "doctor" };
async function ask(text: string, facts: { key: string; value: string; source: string }[], messages: Msg[] = [], ports: Partial<PathlynksPort> = { getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable }) {
  const pathlynks = { getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable, ...ports };
  const out = await runTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynks, pathlynksTimeoutMs: 100 } as never,
    { mode: "authenticated", auth: { role: "student", studentId: "syn-owner", tenantId: "pathlynks-preprod" }, threadId: "t", turnId: "r", text, page: PAGE, memory: { revision: "r1", messages, facts } } as never);
  return out.response.message ?? "";
}
const NEAR = /nearly level|lagbhag barabar|लगभग बराबर|its place says little/u;
test("w24 f2: the near-level remark is said once in a chat, then never again (results, matches, why the first)", async () => {
  const facts = [MATCHES, DONE, STYLE, GOAL];
  const msgs: Msg[] = [];
  const say1 = async (q: string) => { const a = await ask(q, facts, msgs); msgs.push({ role: "user", text: q }, { role: "assistant", text: a }); return a; };
  const a1 = await say1("Show my assessment results.");
  assert.match(a1, /nearly level/u, a1);
  const a2 = await say1("Which careers match me best?");
  const a3 = await say1("why does my first match fit me?");
  const a4 = await say1("Show my assessment results.");
  for (const a of [a2, a3, a4]) assert.doesNotMatch(a, NEAR, a);
  assert.match(a3, /number 1 .*fit score of 97/u, a3);
  // a fresh chat says it again
  assert.match(await ask("Show my assessment results.", facts, []), /nearly level/u);
  // the student's own words do not count as "said"
  assert.equal(nearSaidBefore([{ role: "user", text: "they are nearly level" }]), false);
  assert.equal(nearSaidBefore([{ role: "assistant", text: "Your top 4 matches are nearly level (fit 95 to 97)" }]), true);
  assert.equal(nearSaidBefore([{ role: "assistant", text: "Aapke upar ke 4 matches lagbhag barabar hain" }]), true);
  assert.equal(nearSaidBefore([{ role: "assistant", text: "आपके ऊपर के 4 मैच लगभग बराबर हैं" }]), true);
  assert.equal(nearSaidBefore([{ role: "assistant", text: "Your strongest match is Healthcare (fit 97)." }]), false);
});
test("w24 f2: Hinglish and Hindi say it once too", async () => {
  const facts = [MATCHES, DONE, STYLE];
  for (const [q1, q2, re] of [["mere assessment results dikhao", "mera pehla match mere liye kyun fit hai", /lagbhag barabar/u], ["मेरे असेसमेंट के नतीजे दिखाओ", "मेरा पहला मैच मुझे क्यों फिट है?", /लगभग बराबर/u]] as const) {
    const a1 = await ask(q1, facts, []);
    assert.match(a1, re, a1);
    const a2 = await ask(q2, facts, [{ role: "user", text: q1 }, { role: "assistant", text: a1 }]);
    assert.doesNotMatch(a2, re, a2);
    assert.doesNotMatch(a2, /nearly level/u);
  }
});
test("w24 f2: why the first one names the learning style the profile holds and where the other findings are; nothing more is invented", async () => {
  const a = await ask("why does my first match fit me?", [MATCHES, DONE, STYLE, GOAL]);
  assert.match(a, /\nYour Learning Style result is Visual\. What each one found about you is in its own report: open My Report/u, a);
  assert.match(a, /Your saved career goal, doctor, is in this group\./u, a);
  const noStyle = await ask("why does my first match fit me?", [MATCHES, DONE, GOAL]);
  assert.doesNotMatch(noStyle, /Learning Style result/u, noStyle);
  assert.match(noStyle, /open My Report/u, noStyle);
  const none = await ask("why does my first match fit me?", [MATCHES, GOAL]);
  assert.doesNotMatch(none, /Learning Style result|open My Report/u, none);
  const hl = await ask("mera pehla match mere liye kyun fit hai", [MATCHES, DONE, STYLE]);
  assert.match(hl, /Aapka Learning Style result Visual hai\./u, hl);
  const hi = await ask("मेरा पहला मैच मुझे क्यों फिट है?", [MATCHES, DONE, STYLE]);
  assert.match(hi, /आपका Learning Style नतीजा Visual है।/u, hi);
});

// ---- fault 3: Germany steps with the field saved in the signed Vidysea profile (live shape: source "vidysea", page sent with every turn) ----
const vy = (key: string, value: string): Fact => ({ key, value, source: "vidysea" });
async function vsay(text: string, facts: Fact[], model: unknown, messages: Msg[] = [], lang: "en" | "hi-Latn" | "hi" = "en") {
  const provider = fake((r) => (r.skillName === "kb-general-guidance" ? model : {}));
  const understand = { provider: fake(() => decided({})), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand,
    detectLanguage: async () => ({ lang, script: lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, page: PAGE,
    memory: { revision: "r1", messages, facts } } as never);
  return { message: out.response.message ?? "", ui: JSON.stringify(out.response.ui ?? {}) };
}
const FIELD_ASK = { answer: "Applying takes a few steps.", inScope: true, ask: "Which field or subject area are you planning to study for your master's degree?", options: ["Engineering and Technology", "Business and Management", "Pure Sciences and Mathematics"] };
const VY_PLAN = [vy("name", "Test Student"), vy("academic_level", "Bachelor's"), vy("interest", "Computer Science"), vy("target_country", "Germany"), vy("target_intake", "Winter 2027"), vy("preferred_courses", "MS Computer Science")];
test("w24 f3: Germany steps for a signed Vidysea student with the field saved: the saved field is said and the field is not asked", async () => {
  const r = await vsay("How do I apply for a masters in Germany?", VY_PLAN, FIELD_ASK);
  assert.doesNotMatch(r.message, /Which field|subject area|Engineering and Technology|Pure Sciences/u, r.message);
  assert.match(r.message, /You saved [^\n]*(?:computer science|Computer Science)/u, r.message);
});
test("w24 f3: with the saved field used and nothing else to ask, the steps end by offering to change it (en, hi-Latn, hi)", async () => {
  const full = [...VY_PLAN];
  const en = await vsay("How do I apply for a masters in Germany?", full, FIELD_ASK);
  assert.match(en.message, /\n\nWant another field instead\? Tell me, and the steps can be shown for that one\.$/u, en.message);
  const hl = await vsay("Germany mein masters ke liye apply kaise karun?", full, FIELD_ASK, [], "hi-Latn");
  assert.match(hl.message, /Koi aur field chahiye\?/u, hl.message);
  const hi = await vsay("जर्मनी में मास्टर्स के लिए आवेदन कैसे करूँ?", full, FIELD_ASK, [], "hi");
  assert.match(hi.message, /कोई और विषय चाहिए\?/u, hi.message);
  // nothing saved: no offer; a saved subject with the intake missing keeps its one question and no offer
  const bare = await vsay("How do I apply for a masters in Germany?", [], FIELD_ASK);
  assert.doesNotMatch(bare.message, /Want another field/u, bare.message);
  const noIntake = await vsay("How do I apply for a masters in Germany?", full.filter((f) => f.key !== "target_intake"), FIELD_ASK);
  assert.match(noIntake.message, /Which intake are you aiming for\?$/u, noIntake.message);
  assert.doesNotMatch(noIntake.message, /Want another field/u, noIntake.message);
});
test("w24 f3: the saved field is used also when the signed profile lists other countries beside Germany, and when the field is only told (student-confirmed)", async () => {
  const many = VY_PLAN.map((f) => (f.key === "target_country" ? vy("target_country", "Germany, Canada") : f));
  const a = await vsay("How do I apply for a masters in Germany?", many, FIELD_ASK);
  assert.doesNotMatch(a.message, /Which field|subject area|Engineering and Technology/u, a.message);
  assert.match(a.message, /You saved [^\n]*[Cc]omputer [Ss]cience/u, a.message);
  const mixed = [told("subject_to_study", "computer science"), told("degree_level", "masters"), told("target_country", "Germany"), told("intake_season", "Winter"), vy("target_country", "Germany, UK")];
  const b = await vsay("How do I apply for a masters in Germany?", mixed, FIELD_ASK);
  assert.doesNotMatch(b.message, /Which field|subject area|Engineering and Technology/u, b.message);
  assert.match(b.message, /You saved computer science/u, b.message);
});

// ---- fault 4: an unsaved detail asked about: say plainly that nothing is kept, give one next step, never ask what to note ----
const GRADE: Fact = { key: "grade", value: "10", source: "pathlynks" };
const NOTE_ASK = /What would you like me to note|Aap kya note karwana|आप क्या नोट करवाना/u;
test("w24 f4: 'what did I tell you about drones and the robotics club' with nothing saved: plain 'nothing saved', one next step, no question back (en, hi-Latn, hi)", async () => {
  for (const [text, lang, want, forbid] of [
    ["What did I tell you about drones and the robotics club?", "en", /^I have nothing saved yet for that detail\. If you want it kept, tell me here and I will ask before saving it; anything that waits for your OK is under "What I remember"\.$/u, /\?/u],
    ["Maine drones aur robotics club ke baare mein kya bataya tha?", "hi-Latn", /^Us detail ke liye abhi kuch save nahi hai\. Agar ise rakhna chahte hain, to yahin bataiye/u, /\?|[\u0900-\u097F]/u],
    ["मैंने ड्रोन और रोबोटिक्स क्लब के बारे में क्या बताया था?", "hi", /^उस जानकारी के लिए अभी कुछ सेव नहीं है। अगर इसे रखना चाहते हैं/u, /\?/u],
  ] as const) {
    const r = await say({ text, facts: [GRADE], over: { about: "recall", details: ["extracurricular"] } as never, lang });
    assert.match(r.message, want, r.message);
    assert.doesNotMatch(r.message, forbid, r.message);
    assert.doesNotMatch(r.message, NOTE_ASK, r.message);
  }
});
test("w24 f4: a detail that IS saved is still said back; a second student's detail is never shown", async () => {
  const mine = [GRADE, { key: "interest", value: "building drones", source: "student-confirmed" }];
  const r = await say({ text: "What did I tell you about my interests?", facts: mine, over: { about: "recall", details: ["interest"] } as never });
  assert.match(r.message, /Interest: building drones/u, r.message);
  const other = await say({ text: "What did I tell you about drones and the robotics club?", facts: [GRADE], over: { about: "recall", details: ["extracurricular"] } as never });
  assert.doesNotMatch(other.message, /building drones|Interest:/u, other.message);
});

// ---- fault 5: the Know Yourself card or the button, never both, never twice in a row ----
const chipsIn = (ui: string): string[] => [...ui.matchAll(/"label":"([^"]*)","ask"/gu)].map((m) => m[1]!);
const KY_ASK = { en: ["Show my assessment results", "Show my assessment results again"], "hi-Latn": ["mere assessment results dikhao", "mere assessment results phir se dikhao"], hi: ["मेरे असेसमेंट के नतीजे दिखाओ", "मेरे असेसमेंट के नतीजे फिर से दिखाओ"] } as const;
test("w24 f5: card or button, not both, and not again right after it was shown (en, hi-Latn, hi)", async () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const over = { readers: ["pathlynks_report"] } as Partial<DecideOutput>, [q1, q2] = KY_ASK[lang];
    const a = await say({ text: q1, facts: [ZERO], over, lang });
    const cardA = /know-yourself/u.test(JSON.stringify(a.out.response.sources ?? []));
    const btnA = chipsIn(a.ui).some((l) => /Know Yourself/u.test(l));
    assert.ok(cardA && !btnA, `${lang} first: card ${cardA} button ${btnA}\n${a.message}`);
    const msgs: Msg[] = [{ role: "user", text: q1 }, { role: "assistant", text: a.message }];
    const b = await say({ text: q2, facts: [ZERO], over, lang, messages: msgs });
    const cardB = (b.out.response.sources ?? []).length > 0, btnB = chipsIn(b.ui).some((l) => /Know Yourself/u.test(l));
    assert.ok(!cardB && !btnB, `${lang} second right after the card: card ${cardB} button ${btnB}\n${b.message}`);
    const c = await say({ text: q1, facts: [ZERO], over, lang, messages: [...msgs, { role: "user", text: q2 }, { role: "assistant", text: b.message }] });
    const cardC = (c.out.response.sources ?? []).length > 0, btnC = chipsIn(c.ui).some((l) => /Know Yourself/u.test(l));
    assert.ok(cardC !== btnC || (cardC && !btnC), `${lang} third: one of them, card ${cardC} button ${btnC}\n${c.message}`);
    assert.ok(cardC || btnC, `${lang} third shows one`);
  }
});
test("w24 f5: a reply after a different page still shows the card", async () => {
  const over = { readers: ["pathlynks_report"] } as Partial<DecideOutput>;
  const r = await say({ text: "Show my assessment results again", facts: [ZERO], over, messages: [{ role: "user", text: "open my profile" }, { role: "assistant", text: "Your profile page: https://example.test/profile" }] });
  assert.ok((r.out.response.sources ?? []).length > 0 || chipsIn(r.ui).some((l) => /Know Yourself/u.test(l)), r.message);
});
