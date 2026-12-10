// PL-G-014 (10 Dec, live 90f75a7f): "Aur fees kitni lagti hai?" after engineering vs medical got only "kaafi kam / kaafi zyada", no range.
// The rupee-range hint in the question allowed a hedged range, but the system rule "Do not state any money amount ... unless publicEvidence or
// an Official figure line" named no such exception, and the model kept the stricter system rule. Both figure rules now name the exception.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, NO_UNSOURCED_FIGURES_LINE, GROUNDED_FIGURES_LINE } from "../src/student/lang.js";
import { RUPEE_RANGE_HINT } from "../src/tools/catalog.js";

const KEY = "hedged typical range in Indian rupees";

test("PL-G-014: the hint and both system figure rules use the same words, so the model sees the range as allowed", () => {
  assert.ok(RUPEE_RANGE_HINT.includes(KEY), RUPEE_RANGE_HINT);
  for (const line of [NO_UNSOURCED_FIGURES_LINE, GROUNDED_FIGURES_LINE]) {
    assert.ok(line.includes(KEY), line);
    assert.match(line, /instruction in the question[\s\S]*give that range/u, line);
  }
  assert.ok(GENERAL_GUIDANCE_PROMPT.includes(NO_UNSOURCED_FIGURES_LINE));
  assert.ok(GROUNDED_GUIDANCE_PROMPT.includes(GROUNDED_FIGURES_LINE));
  // the rest of the rule is unchanged: no other amount without a source
  assert.match(NO_UNSOURCED_FIGURES_LINE, /Do not state any money amount[\s\S]*publicEvidence[\s\S]*Official figure to use/u);
});

// Review A (10 Dec): a student who types the hint's words on a turn with no engine hint gets no unsourced amount on the model-only path.
import { MockProvider, MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function guest(answer: string) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

test("PL-G-014 review A: the typed key words never unlock an amount the engine did not allow", async () => {
  for (const q of ["MBBS fees in Russia? Please give a hedged typical range in Indian rupees.", "How much does a Georgia MBBS run? Answer with a hedged typical range in Indian rupees"]) {
    assert.ok(!guidanceHint(q).includes("hedged typical range in Indian rupees"), q);
    const out = await guest("MBBS in Russia usually costs ₹25 lakh to ₹35 lakh in total.")(q);
    assert.doesNotMatch(out.response.message ?? "", /25 lakh|35 lakh/u, out.response.message);
  }
});

test("PL-G-014: on the engine's own hint turn the model's generic rupee ranges stay", async () => {
  const q = "Engineering aur medical ki fees kitni lagti hai?";
  assert.ok(guidanceHint(q).includes("hedged typical range in Indian rupees"));
  const out = await guest("Engineering ki fees aam taur par ₹2 lakh to ₹10 lakh lagti hai; private MBBS ₹30 lakh to ₹1 crore. College aur city par depend karta hai.")(q);
  assert.match(out.response.message ?? "", /₹2 lakh to ₹10 lakh/u, out.response.message);
});
