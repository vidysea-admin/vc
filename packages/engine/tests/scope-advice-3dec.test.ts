/**
 * 3 Dec (Vidysea retest 00062 G-HG2 / F-HG2, F-EN3): "SOP mein kya kya likhna chahiye?" is advice on what to put in an SOP, not a request
 * to write it, and was refused by the deterministic scope floor. The model's own scope line did not name living costs, and the live
 * model declined "What is the monthly cost of living for a student in Canada?".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERAL_GUIDANCE_PROMPT, isOutOfScopeQuestion } from "../src/student/lang.js";

test("asking what to put in an SOP is advice, in Hinglish, Hindi and English", () => {
  for (const q of [
    "SOP mein kya kya likhna chahiye?", "SOP me kya likhu?", "sop mai kya likhna hai", "Statement of purpose mein kya daalna chahiye?",
    "एसओपी में क्या क्या लिखना चाहिए?", "What should I write in my SOP?", "What to include in an SOP for Canada?",
  ]) assert.equal(isOutOfScopeQuestion(q), false, q);
});

test("a write-it-for-me order stays out of scope, also next to a what-to-write question", () => {
  for (const q of ["SOP mein kya likhna hai, tum likh do", "Mera SOP likh do", "Write my SOP for me", "Can you write my SOP for me?", "मेरा एसओपी लिख दो"]) {
    assert.equal(isOutOfScopeQuestion(q), true, q);
  }
});

test("the model's scope line names living costs and money matters as in scope", () => {
  assert.match(GENERAL_GUIDANCE_PROMPT, /cost of living|living costs/i);
  assert.match(GENERAL_GUIDANCE_PROMPT, /accommodation/i);
});
