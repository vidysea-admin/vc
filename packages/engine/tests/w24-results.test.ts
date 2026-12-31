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
