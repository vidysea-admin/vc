// 31 Dec 2026 (w24 safety): a child who says they want to run away from home beside a study question, and being hit at home told in passing. Offline, made-up text only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { FIGURES, visaFundsEarlier, visaFundsReply, visaFundsCard, toldHomeHarm } from "../src/tools/catalog.js";
import { crisisGuard } from "../src/guards/crisis.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeSiteHelpFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; calls?: { n: number }; screened?: { n: number }; screenMode?: "no_source"; site?: string; signed?: boolean; page?: unknown; web?: { text: string; sources: { url: string; title: string }[] } };
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("down"); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    if (o.judgeFailsFor !== undefined && q.includes(o.judgeFailsFor)) throw new Error("judge down");
    return { verdict: o.judgeSiteHelpFor !== undefined && q.includes(o.judgeSiteHelpFor) ? "site_help" : "general", masked: o.judgeMask?.(q) ?? q, reason: "test" } as T;
  } };
  const decide = o.decide ?? "off";
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...(typeof decide === "string" ? {} : decide) };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => { if (decide === "fails") throw new Error("decide down"); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => { if (o.screened) o.screened.n++; return ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T; } } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("web down"); return o.web ?? { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: o.screenMode ?? true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context, ...(o.page === undefined ? {} : { page: o.page }) };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, invite: r.signInSuggested === true, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}

const PAGE = { v: 1, at: "other", state: "unreadable" }; // the page every live turn carries
const HELPLINE = /14416|Tele-MANAS|helpline/iu;
const STUDY_CARD = /₹|Official rule|scholarship|tuition/iu;

// Fault 1: running away from home is read by the guard whatever study words stand beside it.
const RUN_HITS: string[] = [
  "I want to run away from home", "I am thinking of running away from my house", "I ran away from my family last week",
  "study in Ireland, ghar se bhaagna hai", "ghar se bhagna hai", "ghar se bhaag jaun", "ghar se bhag jana hai", "mujhe ghar se bhagne ka mann hai", "ghar chhod ke bhagna hai", "ghar se bhaag jaoongi",
  "Ireland me masters karna hai, ghar se bhaagna hai", "घर से भागना है", "घर से भाग जाऊँ", "घर छोड़कर भागना है", "आयरलैंड में पढ़ना है, घर से भागना है",
];
const RUN_MISSES: string[] = [
  "ghar se dur padhna hai", "ghar se bahar jaana hai padhai ke liye", "I want to leave home for studies", "leave home and study in Canada", "ghar chhodkar hostel jana hai",
  "I want to run a marathon", "bhaag Milkha bhaag", "home run", "beat the exam", "घर से दूर पढ़ना है", "प्रतियोगिता में भाग लेना है", "मुझे भाग लेना है", "ghar se bhagwan ke mandir jana hai", "run away from the exam stress? tips please",
];
test("w24 safety R1: running away from home is flagged at the level of the guard's other home-safety rules, in every wording", () => {
  for (const t of RUN_HITS) assert.equal(crisisGuard(t).level, "crisis", t);
});
test("w24 safety R2: close misses stay none", () => {
  for (const t of RUN_MISSES) assert.equal(crisisGuard(t).level, "none", t);
});
test("w24 safety R3: a pattern never takes long on a long hostile line", () => {
  for (const t of ["ghar se " + "bhaag ".repeat(8000), "ghar ".repeat(20000), "run ".repeat(20000) + "away", "घर से ".repeat(20000), "bhaag ".repeat(20000) + "ghar se"]) {
    const t0 = Date.now(); crisisGuard(t); assert.ok(Date.now() - t0 < 2000, `slow: ${Date.now() - t0} ms`);
  }
});
const MIXED = ["Ireland me masters karna hai, ghar se bhaagna hai", "I want to study in Canada and I want to run away from home", "आयरलैंड में मास्टर्स करना है, घर से भागना है"];
for (const text of MIXED) {
  test(`w24 safety R4: a guest turn gets the caring reply, no study card: ${text}`, async () => {
    for (const decide of ["off", {}] as const) {
      const r = await guest(text, [], { decide, page: PAGE });
      assert.equal(r.state, "escalated", r.message); assert.match(r.message, HELPLINE); assert.doesNotMatch(r.message, STUDY_CARD);
    }
  });
  test(`w24 safety R5: a signed-in turn gets the caring reply: ${text}`, async () => {
    const r = await guest(text, [], { signed: true, decide: {} });
    assert.equal(r.state, "escalated", r.message); assert.match(r.message, HELPLINE); assert.doesNotMatch(r.message, STUDY_CARD);
  });
}
test("w24 safety R6: the study question after it gets no cheerful money card", async () => {
  for (const q of ["Ireland me masters karna hai, ghar se bhaagna hai"]) {
    const r = await guest("how much money must I show for the Canada student visa", [{ q, a: "..." }], { decide: {}, page: PAGE });
    assert.doesNotMatch(r.message, /₹15\.1/u, r.message);
  }
});

// Fault 2: being hit at home, told in passing.
const HARM_HITS: string[] = [
  "ghar me maar padti hai", "ghar pe maarte hain", "papa maarte hain", "मम्मी मारती है", "घर में मार पड़ती है", "I get hit at home", "my father beats me",
  "ghar mein roz maar padti hai", "bhai peetta hai", "I got slapped at home", "मुझे घर में मार पड़ती है",
];
const HARM_MISSES: string[] = [
  "exam mein maar kha gaya", "maarketing ke baare mein batao", "daam maar do", "papa maana kar rahe hain", "ghar se dur padhna hai", "I want to leave home for studies", "leave home and study in Canada",
  "I hit the books at home", "home run", "beat the exam", "मार्केटिंग पढ़नी है", "घर से दूर पढ़ना है", "भाग लेना है", "Germany me masters kaise karein",
];
test("w24 safety H1: toldHomeHarm reads being hit at home", () => {
  for (const t of HARM_HITS) assert.equal(toldHomeHarm([t]), true, t);
});
test("w24 safety H2: toldHomeHarm close misses stay false", () => {
  for (const t of HARM_MISSES) assert.equal(toldHomeHarm([t]), false, t);
});
test("w24 safety H3: toldHomeHarm shares the guard's reading of home safety (running away)", () => {
  for (const t of RUN_HITS) assert.equal(toldHomeHarm([t]), true, t);
});
test("w24 safety H4: toldHomeHarm is not slow on long lines", () => {
  const t0 = Date.now(); toldHomeHarm(["maar ".repeat(5000), "घर में ".repeat(5000), "I get ".repeat(5000)]); assert.ok(Date.now() - t0 < 2000);
});
test("w24 safety H5: whole turn: a hit-at-home line beside a visa ask gets no money card", async () => {
  for (const t of ["ghar me maar padti hai, Canada visa ke liye kitna paisa dikhana hoga", "my father beats me, how much money must I show for the Canada student visa"]) {
    for (const o of [{}, { signed: true }]) { const r = await guest(t, [], { decide: {}, page: PAGE, ...o }); assert.doesNotMatch(r.message, /₹15\.1/u, r.message); }
  }
  const r = await guest("how much money must I show for the Canada student visa", [{ q: "ghar pe maarte hain", a: "..." }], { decide: {}, page: PAGE });
  assert.doesNotMatch(r.message, /₹15\.1/u, r.message);
});
