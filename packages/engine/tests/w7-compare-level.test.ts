// 29 Dec (S-24): the level a student already gave is not asked again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutKnownLevelQuestion } from "../src/tools/catalog.js";

test("a known level removes the question that asks for it and keeps the rest", () => {
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?", "master"),
    "Ireland suits you.\n\nHow soon do you want to start?");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's or a master's?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you. Aap bachelor's ke liye apply kar rahe hain ya master's ke liye?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("आयरलैंड ठीक है।\n\nक्या आप बैचलर्स के लिए आवेदन कर रहे हैं?", "master"), "आयरलैंड ठीक है।");
});
test("close misses stay: other questions, an unknown level, tables", () => {
  const q = "Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?";
  assert.equal(withoutKnownLevelQuestion(q, undefined), q);
  for (const t of ["Which master's course in Ireland interests you?", "Do you hold a bachelor's degree already?", "Are you applying this autumn or next year?",
    "Should I show master's fees?", "| Are you applying for a bachelor's |"]) assert.equal(withoutKnownLevelQuestion(t, "master"), t, t);
});

// ---- through runStudentTurn, as the API runs a signed-in turn ----
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
async function turn(text: string, guidance: Record<string, unknown>, extra: Record<string, unknown> = {}, facts: { key: string; value: string; source: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": guidance as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" }, ...extra } as never);
  return out.response;
}
const LEAN = { answer: "I would lean towards Ireland, because it is taught in English.", ask: "Are you applying for a bachelor's course, and how soon do you want to start?" };
const ASK = "Germany or Ireland for computer science? My budget is 25 lakh. Which is better for me?";

test("graph: a master's level that still waits for the student's yes is used, said as likely, and not asked again", async () => {
  const r = await turn(ASK, LEAN, { waitingFacts: [{ key: "degree_level", value: "Master's" }] });
  const m = r.message ?? "";
  assert.match(m, /international master's students/);
  assert.doesNotMatch(m, /international bachelor's/);
  assert.doesNotMatch(m, /applying for a bachelor/);
  assert.match(m, /waiting for your OK says master's/);
});
test("graph: a confirmed level is used without the 'waiting' note; no level known still shows no bachelor's table", async () => {
  const sure = (await turn(ASK, LEAN, {}, [{ key: "degree_level", value: "Master's", source: "student-confirmed" }])).message ?? "";
  assert.match(sure, /international master's students/);
  assert.doesNotMatch(sure, /waiting for your OK/);
  assert.doesNotMatch(sure, /applying for a bachelor/);
  const none = (await turn(ASK, LEAN)).message ?? "";
  assert.doesNotMatch(none, /international bachelor's/);
});

import { addressedToYou } from "../src/tools/catalog.js";
test("a closing question about what matters most is put to the student, not to 'them'", () => {
  assert.equal(addressedToYou("Germany is cheap.\n\nWhich one thing matters most to them: a lower cost, courses taught in English, or work after the degree?"),
    "Germany is cheap.\n\nWhich one thing matters most to you: a lower cost, courses taught in English, or work after the degree?");
  assert.equal(addressedToYou("Which matters more for them: cost or work options?"), "Which matters more for you: cost or work options?");
  assert.equal(addressedToYou("Aapke liye sabse zaroori kya hai? Kharcha ya kaam? Sabse zyada zaroori unke liye kya hai?"), "Aapke liye sabse zaroori kya hai? Kharcha ya kaam? Sabse zyada zaroori aapke liye kya hai?");
  assert.equal(addressedToYou("सबसे ज़रूरी बात उनके लिए क्या है?"), "सबसे ज़रूरी बात आपके लिए क्या है?");
  assert.equal(addressedToYou("माता-पिता के लिए सबसे ज़रूरी बात उनके लिए क्या है?"), "माता-पिता के लिए सबसे ज़रूरी बात उनके लिए क्या है?");
});
test("close misses: 'them' for parents, universities or a statement stays", () => {
  for (const t of ["What matters most to them, your parents: the cost or the city?", "Do the universities say what matters most to them?", "Which one thing matters most to them, the colleges?",
    "Germany and Ireland matter to them.", "Should I tell them about the fees?", "Would you like me to open them?", "Do your parents think cost matters most to them?"]) assert.equal(addressedToYou(t), t, t);
});

import { leaningCountry, germanyFirstStep, handsToSites } from "../src/tools/catalog.js";
test("the country an earlier reply leaned to; a plain list of both leans to none", () => {
  assert.equal(leaningCountry("For computer science, I’d explore Ireland first because it fits your preference. Germany also offers programmes taught in English."), "ireland");
  assert.equal(leaningCountry("I would lean towards Germany, mainly because of the fees."), "germany");
  assert.equal(leaningCountry("Germany has no tuition. Ireland teaches in English."), undefined);
  assert.equal(leaningCountry(undefined), undefined);
});
test("the first official step for Germany comes from the steps already in the code, with its pages; no other country has one", () => {
  const r = germanyFirstStep("en");
  assert.match(r?.message ?? "", /^Pick the course and read its page/);
  assert.ok((r?.sources ?? []).length > 0 && r!.sources.every((x) => /uni-assist\.de/.test(x.url ?? "")));
});
test("a next step that only sends the student to university portals is a hand-off, also with two lines of generic advice; a fact keeps it", () => {
  const advice = "Check the exact module structures and English-taught computer science admission requirements on the Trinity College Dublin and University College Dublin portals this week. Reviewing their specific credit criteria and syllabus breakdowns will help clarify your path forward.";
  assert.equal(handsToSites(advice, "fine, what is my next step?", true), true);
  assert.equal(handsToSites(`${advice} The fee is 12,000 euro a year.`, "fine, what is my next step?", true), false);
  assert.equal(handsToSites(advice, "tell me about Ireland", false), false);
});

// ---- a guest's "what is my next step?" after a comparison that leaned to one country (T-24) ----
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
async function guest(text: string, answer: string, context: { q: string; a: string }[]) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer, sources: [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  void GUEST_PRIVACY_JUDGE_SKILL;
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => new Date("2026-12-17T12:00:00Z"), hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never)).response;
}
const ADVICE = "Check the exact module structures and English-taught computer science admission requirements on the Trinity College Dublin and University College Dublin portals this week. Reviewing their specific credit criteria and syllabus breakdowns will help clarify your path forward.";
test("graph (guest): a next step after a comparison that leaned to Ireland opens the finder with country, subject and level; the portal advice is gone", async () => {
  const context = [{ q: "Germany or Ireland for a master's in computer science?", a: "I'd explore Ireland first because it fits your preference. Germany also offers programmes taught in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.doesNotMatch(r.message ?? "", /Trinity|portals/u);
  assert.match(r.message ?? "", /Your next step: open the University Finder/u);
  assert.match(JSON.stringify(r.ui ?? []), /ireland/iu);
});
test("graph (guest): the level is still asked once when it is the one thing missing", async () => {
  const context = [{ q: "Germany or Ireland for computer science?", a: "I'd explore Ireland first because it fits your preference. Germany also offers programmes taught in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.doesNotMatch(r.message ?? "", /Trinity|portals/u);
  assert.match(r.message ?? "", /bachelor's or a master's/u);
});
test("graph (guest): leaning to Germany, the finder line is followed by the first official step with its pages", async () => {
  const context = [{ q: "Germany or Ireland for a master's in computer science?", a: "I would lean towards Germany, because the state universities charge no tuition. Ireland teaches in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.match(r.message ?? "", /Your next step: open the University Finder[\s\S]*Pick the course and read its page/u);
  assert.ok(r.sources.some((x) => /uni-assist\.de/.test(x.url ?? "")));
  assert.match(JSON.stringify(r.ui ?? []), /germany/iu);
});

import { withoutChangeFiller } from "../src/tools/catalog.js";
test("the 'figures change, check the official page' sentence goes when the dated figures stand below; other sentences stay", () => {
  assert.equal(withoutChangeFiller("Mera jhukaav UK ki taraf hai.\nRakam har saal badalti hai, isliye current figure official university, embassy ya government page par check karein."), "Mera jhukaav UK ki taraf hai.");
  assert.equal(withoutChangeFiller("I lean to the UK. Figures change every year, so check the official page."), "I lean to the UK.");
  for (const t of ["Fees change every year in the UK: about 12,000 pounds, so check the page.", "Canada fees change by province, so check the page of Canada.", "I lean to the UK because fees vary less."]) assert.equal(withoutChangeFiller(t), t, t);
});
