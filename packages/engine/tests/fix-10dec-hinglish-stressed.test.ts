// Bucket-B (a), 10 Dec scorecard: "bahut stressed hoon" got no check-in and no helpline. stressSignal knew "bahut stress" and
// "I am stressed" but not the English adjective "stressed" inside a Hinglish sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crisisGuard, stressSignal } from "../src/guards/crisis.js";

test("Hinglish and Hindi 'stressed' statements are a stress signal", () => {
  for (const q of ["bahut stressed hoon", "main bahut stressed hu", "bohot stressed feel kar raha hoon", "stressed hoon yaar",
    "mai stressed hu, kya karu", "stressed out hoon", "aajkal bht stressed rehta hoon", "kaafi overwhelmed ho gayi hoon",
    "स्ट्रेस्ड हूँ, क्या करूं", "मैं स्ट्रेस्ड महसूस कर रहा हूं"]) {
    assert.equal(stressSignal(q), true, q);
  }
});

test("a how-to or a word about a course is not a statement", () => {
  for (const q of ["stressed word ka matlab kya hai", "stress management course in Canada", "how to not get stressed in exams",
    "IELTS ki taiyari kaise karu"]) {
    assert.equal(stressSignal(q), false, q);
  }
});

test("the new forms stay at stress level, never crisis", () => {
  for (const q of ["bahut stressed hoon", "stressed hoon yaar"]) assert.equal(crisisGuard(q).level, "none", q);
});
