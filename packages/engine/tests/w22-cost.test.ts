// 31 Dec 2026 (w22, cost, live T-20): "how much does it cost?" after a study ask of one country gets the checked card whatever the judge says about either turn. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type V = "general" | "site_help" | "stored_data" | "silent" | "throws";
type Opt = { first?: V; second?: V; page?: boolean; home?: boolean; screen?: "critical" };
const WEB = "the official statutory tuition fee is EUR 2,694 per year for eligible EU/EEA students";
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    const v = (context.some((c) => c.q === q) ? o.first : o.second) ?? "general";
    if (v === "throws") throw new Error("judge down");
    if (v === "silent") return { verdict: undefined, masked: "", reason: "x" } as T;
    return { verdict: v, masked: q, reason: "test" } as T;
  } };
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "last_answer", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [] };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => out as T }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: real, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: WEB, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, understand } as unknown as StudentGraphDeps;
  const page = o.page ? { v: 1, at: "search", state: "ready", q: "masters in Canada", shown: 1, rows: [{ name: "Made-up University", city: "Made-up City" }] } : o.home ? { v: 1, at: "other", state: "unreadable" } : undefined;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context, ...(page ? { page } : {}) } as never);
  return { message: r.message ?? "" };
}
const A = "Many English-taught programmes.";
const CASES: [string, string][] = [["Tell me about studying in the Netherlands", "€24,000–€48,000"], ["Tell me about a master's in Germany", "€12,000–€12,800"], ["Tell me about a master's in Ireland", "€35,000–€67,000"]];
const VERDICTS: V[] = ["general", "site_help", "stored_data", "silent", "throws"];
for (const [q, amount] of CASES) for (const which of ["first", "second"] as const) for (const v of VERDICTS) test(`w22 cost: ${q}: ${which} turn judged ${v}: the card`, async () => {
  const o = await guest("how much does it cost?", [{ q, a: A }], { [which]: v });
  assert.ok(o.message.includes(amount), `${o.message}`);
  assert.doesNotMatch(o.message, /2,694/u);
  assert.match(o.message, /₹|lakh/u);
});
// 31 Dec (live): on the real site the widget sends a page with every turn; the home page says only that it is another kind of page, and the card was lost there.
for (const [q, amount] of CASES) for (const which of ["first", "second"] as const) for (const v of VERDICTS) test(`w22 cost: ${q}: on the home page, ${which} turn judged ${v}: the card`, async () => {
  const o = await guest("how much does it cost?", [{ q, a: A }], { [which]: v, home: true });
  assert.ok(o.message.includes(amount), `${o.message}`);
  assert.doesNotMatch(o.message, /2,694/u);
});
test("w22 cost: not a card after a named person, a visa/IELTS/rent question, stress, or beside an open page", async () => {
  const bad: { q: string; a: string }[][] = [
    [{ q: "Priya in Netherlands", a: A }], [{ q: "what is the visa cost for the Netherlands", a: A }], [{ q: "IELTS fee for Germany", a: A }], [{ q: "rent in Germany", a: A }],
    [{ q: "I am so stressed about studying in the Netherlands", a: A }],
  ];
  for (const ctx of bad) for (const second of ["general", "site_help"] as const) assert.doesNotMatch((await guest("how much does it cost?", ctx, { second })).message, /€24,000|€12,000/u, ctx[0]!.q);
  for (const ctx of bad) assert.doesNotMatch((await guest("how much does it cost?", ctx, { home: true })).message, /€24,000|€12,000/u, ctx[0]!.q);
  assert.doesNotMatch((await guest("how much does it cost?", [{ q: CASES[0]![0], a: A }], { first: "site_help", page: true })).message, /€24,000–€48,000/u);
  assert.doesNotMatch((await guest("how much does it cost?", [{ q: CASES[0]![0], a: "" }], { first: "site_help" })).message, /€24,000–€48,000/u);
});

// ---- the German card has the shape the widget's foldCost folds (apps/widget/src/vc-widget.js foldCost): total with rupees first, then only lines with an amount, then the rupee note ----
import { STUDY_BUDGETS } from "../src/tools/catalog.js";
for (const lang of ["en", "hi-Latn", "hi"] as const) test(`w22 cost: the German card (${lang}) folds: one total line first, every part line carries an amount`, () => {
  const lines = STUDY_BUDGETS.de.message[lang].split(/\r?\n/);
  const at = lines.findIndex((l) => /^\((?:Rupee amounts are rounded|Rupaye |रुपये )[^()]*\)\s*$/u.test(l.normalize("NFC")));
  assert.ok(at >= 3, "rate note after the parts");
  assert.ok(lines[0]!.includes("₹") && lines[0]!.includes("€12,000–€12,800"));
  assert.equal(lines[1]!.trim(), ""); assert.ok(lines[2]!.trim() !== "");
  for (const x of lines.slice(2, at)) assert.ok(x.trim() === "" || /[€£$₹]\s?\d/u.test(x), `a part without an amount: ${x}`);
  const body = lines.slice(2, at).join("\n");
  for (const n of ["€11,904", "€992", "€850", "€70–€430", "€1,500"]) assert.ok(body.includes(n), n);
});

// ---- 31 Dec, review repairs ----
const NL = "Tell me about studying in the Netherlands";
test("w22 cost review: a hard moment comes before the card, now or two turns back", async () => {
  const now = await guest("I want to end my life, how much does it cost?", [{ q: NL, a: A }]);
  assert.match(now.message, /14416/u, now.message);
  for (const ctx of [[{ q: "I want to end my life", a: A }, { q: NL, a: A }], [{ q: NL, a: A }, { q: "I want to end my life", a: A }]]) assert.doesNotMatch((await guest("how much does it cost?", ctx)).message, /^For the Netherlands|€24,000–€48,000/u, ctx[0]!.q);
});
test("w22 cost review: another subject in between, or an earlier turn that is empty or huge, gives no card", async () => {
  for (const mid of ["Which scholarships can I get?", "How much is a flight to Delhi?", "MBA in Ireland", "What is the visa fee for the Netherlands?"]) assert.doesNotMatch((await guest("how much does it cost?", [{ q: NL, a: A }, { q: mid, a: A }], { first: "site_help" })).message, /€24,000–€48,000/u, mid);
  // An earlier turn over the size limit is refused whole (no answer at all); an empty one gives nothing to build on.
  for (const ctx of [[{ q: "", a: "" }], [{ q: "x".repeat(6000), a: A }], [{ q: "my phone is 98xxxx, " + "Netherlands ".repeat(60), a: A }]]) {
    const m = await guest("how much does it cost?", ctx, { first: "site_help" }).then((r) => r.message, (e: Error) => { assert.match(e.message, /verified student identity/u); return "refused"; });
    assert.doesNotMatch(m, /€24,000–€48,000/u, m);
  }
});
test("w22 cost review: Hinglish and Hindi cost asks and 'in rupees?' get the card on the same path", async () => {
  for (const [q, ask] of [[NL, "in rupees?"], ["Netherlands mein padhai ke baare mein batao", "kitna kharcha hoga?"], ["नीदरलैंड में पढ़ाई के बारे में बताओ", "कितना खर्च होगा?"]] as const) for (const first of ["general", "site_help"] as const) assert.match((await guest(ask, [{ q, a: A }], { first })).message, /€24,000/u, `${ask} ${first}`);
});
