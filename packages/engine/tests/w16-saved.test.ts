// 30 Dec 2026 (wave 16, unit "saved"): one key and one label for a school stream, whatever name the model gave it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { extractStudentTurnFacts, STUDENT_TURN_ID } from "../src/index.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const cand = (key: string, value: unknown, quote: string) => ({ key, value, source: { type: "transcript", quote, turnId: STUDENT_TURN_ID }, confidence: 0.8, purposeTags: ["profile_synthesis"], sensitivity: "low" });
const run = (facts: unknown[], text: string) => extractStudentTurnFacts({ turnId: "t-1", text, now: NOW }, { provider: new MockProvider({ responses: { "fact-extraction": { facts } } }), skillsDir: SKILLS_DIR });

test("S-28: a school stream gets the key 'stream' whatever name the model gave it", async () => {
  for (const key of ["study_plan", "stream", "academic_stream", "preferred_stream", "current_stream"]) {
    const r = await run([cand(key, "science", "I will take science")], "I will take science after class 10");
    assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["stream", "science"]], key);
  }
  for (const value of ["commerce", "PCM", "arts"]) assert.equal((await run([cand("study_plan", value, `going for ${value}`)], `going for ${value}`)).facts[0]!.key, "stream", value);
});

test("S-28: a plan that is not a stream keeps its own key", async () => {
  const r = await run([cand("study_plan", "masters abroad", "masters abroad")], "my plan is masters abroad");
  assert.deepEqual(r.facts.map((f) => f.key), ["study_plan"]);
  const i = await run([cand("interest", "science", "love science")], "I love science");
  assert.deepEqual(i.facts.map((f) => f.key), ["interest"]);
});

const signed = (text: string, waiting: { key: string; value: string }[]) => {
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG } as unknown as StudentGraphDeps;
  return runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-16", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts: [], revision: "r1" }, waitingFacts: waiting } as never).then((o) => o.response.message ?? "");
};
test("S-28: an older 'study plan: science' row reads as 'Stream: science'; a plan that is no stream is not relabelled", async () => {
  const m = await signed("What do you remember about me?", [{ key: "study_plan", value: "science" }, { key: "interest", value: "computers" }]);
  assert.match(m, /Stream: science/u, m);
  assert.doesNotMatch(m, /Study plan/iu, m);
  const hi = await signed("तुम्हें मेरे बारे में क्या याद है?", [{ key: "study_plan", value: "science" }]);
  assert.match(hi, /स्ट्रीम: साइंस/u, hi);
  const hl = await signed("tumhe mere baare mein kya yaad hai?", [{ key: "study_plan", value: "science" }]);
  assert.match(hl, /Stream: science/u, hl);
});
