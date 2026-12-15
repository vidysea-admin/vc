// D-238 review (15 Dec): with grounding on, a turn that carries a stress or crisis signal never sends its text to the web search.
// The model-only answer and the existing stress handling stay as they were; only the grounded call is skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function world() {
  const webQuestions: string[] = [];
  const judge: LlmProvider = { kind: "mock", model: "judge", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "career_question" } as T;
  } };
  const screen: LlmProvider = { kind: "mock", model: "screen", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "Canada has many universities with strong programmes." } as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (req: { question: string }) => { webQuestions.push(req.question); return { text: "Canada has many universities.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return { webQuestions, ask: (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never) };
}

test("grounding: a plain no-source question goes to the web (control)", async () => {
  const w = world();
  await w.ask("which universities in Canada are good for computer science?");
  assert.ok(w.webQuestions.length >= 1, "the control question reaches the grounded call");
});

test("grounding: a question carrying stress never reaches the web search", async () => {
  for (const q of [
    "I am so stressed about exams, which universities in Canada are good for computer science?",
    "bahut tension ho rahi hai, Canada me computer science ke liye kaunsi university achhi hai?",
  ]) {
    const w = world();
    await w.ask(q);
    assert.deepEqual(w.webQuestions, [], q);
  }
});
