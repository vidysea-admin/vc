import { test } from "node:test";
import assert from "node:assert/strict";

// B3-1 (Vidysea F7 turn 2, fix order 5 Dec): "Also, what is UCAT?" after a Canada IELTS question. Live on 00135 it now answers as a new
// question and says what UCAT is, but drops the detail an Indian student needs: whether the exam can be taken in India. Both answer prompts
// carry one fixed line for exams taken for study abroad.
test("B3-1: both guidance prompts ask where an Indian student can sit a foreign admission exam", async () => {
  const { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, EXAM_IN_INDIA_LINE } = await import("../src/student/lang.js");
  assert.equal(typeof EXAM_IN_INDIA_LINE, "string");
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) assert.ok(p.includes(EXAM_IN_INDIA_LINE));
  assert.match(EXAM_IN_INDIA_LINE, /UCAT/u);
  assert.match(EXAM_IN_INDIA_LINE, /in India/u);
  // The line answers the exam asked about; it never turns the reply back to the earlier country.
  assert.match(EXAM_IN_INDIA_LINE, /earlier/u);
  // Review (9 Dec): only for "what is / where to take" asks, and no unsourced specifics.
  assert.match(EXAM_IN_INDIA_LINE, /what an admission or language exam/u);
  assert.match(EXAM_IN_INDIA_LINE, /no city names, centre counts, fees or dates/u);
});
