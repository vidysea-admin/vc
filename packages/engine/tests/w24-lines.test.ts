// 31 Dec (w24 lines): the UK stay rule drops the "2 years if you apply by 31 December 2026" half from 1 Jan 2027; exam ask keeps one earlier country; Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { STAY_RULES, setStayClock } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { context?: { q: string; a: string }[]; model?: string; web?: string; judge?: "general" | "fail"; decide?: boolean };
type Out = { message: string; state: string; sources: string[]; seen: string[] };
/** A guest turn the way the live API builds it. `seen` = every text the model, the web and the library were given. */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const seen: string[] = [];
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const search = kb.searchKb.bind(kb);
  (kb as unknown as { searchKb: (q: string) => unknown }).searchKb = (q: string) => { seen.push(q); return search(q); };
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: o.model ?? "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(JSON.stringify(req.input)); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    if (o.judge === "fail") throw new Error("judge down");
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const screenProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (r) => { seen.push(JSON.stringify(r)); return { text: o.web ?? "It varies by university.", sources: [] }; }),
    // The live site runs with the decide call on: it points at the earlier answer, and the turn carries that question behind the words.
    ...(o.decide ? { understand: { provider: { kind: "mock", model: "decide-fake", generate: async () => ({ intent: "general_question", readers: ["web"], page: "none", refersTo: "last_answer", lang: "en", move: "answer", searchText: text, countries: [], question: "", options: [], picks: [] }) }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined } } : {}),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", state: r.state, sources: r.sources.map((x) => x.url ?? ""), seen };
}

const uk = () => STAY_RULES.find((r) => r.id === "uk_stay")!;
const at = (iso: string) => setStayClock(() => new Date(iso));

test("w24 lines: until the end of 31 Dec 2026 the UK rule still names the 2 years", () => {
  at("2026-12-31T23:59:59Z");
  try { for (const l of ["en", "hi-Latn", "hi"] as const) assert.ok(/31 (December|दिसंबर)/u.test(uk().lines[l]) || /31 December/u.test(uk().lines[l]), l); assert.match(uk().fact, /2 years/u); } finally { setStayClock(); }
});
test("w24 lines: from 1 Jan 2027 the UK rule says only 18 months (3 years after a PhD), in all three languages", () => {
  at("2027-01-01T00:00:00Z");
  try {
    for (const l of ["en", "hi-Latn", "hi"] as const) { assert.doesNotMatch(uk().lines[l], /31 (December|दिसंबर)|2 saal|2 साल|2 years/u, l); assert.match(uk().lines[l], /18/u, l); assert.match(uk().lines[l], /3/u, l); }
    assert.doesNotMatch(uk().fact, /2 years|31 December/u);
  } finally { setStayClock(); }
});
test("w24 lines: a whole guest turn on the UK stay shows the new text after the change, and the old one before it", async () => {
  at("2027-01-05T10:00:00Z");
  try { const o = await guest("Can I stay in the UK after my degree?"); assert.doesNotMatch(o.message, /31 December|2 years if/u, o.message); assert.match(o.message, /18 months/u, o.message); } finally { setStayClock(); }
  at("2026-12-30T10:00:00Z");
  try { const o = await guest("Can I stay in the UK after my degree?"); assert.match(o.message, /2 years if you apply by 31 December 2026/u, o.message); } finally { setStayClock(); }
});
