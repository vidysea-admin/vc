import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { pathlynksTopicWords, pathlynksComparisonQuestion } from "../src/student/classify.js";

// PL-G-037 (10 Dec, live re-score 2015bd9d): the maths-careers answer named five careers; the follow-up "Which of these needs the fewest years
// of study?" carried only four. "actuarial" was not a topic word, so "actuarial science" shrank to "science" and was dropped.
const Q1 = "What are good careers for someone who likes maths?";
const LIVE_A = "If you like maths, careers like data science, actuarial science, software engineering, finance, and economics are great options. These fields let you use your analytical skills to solve complex problems and usually offer strong job prospects.";

test("PL-G-037: actuarial science is one topic item, kept together", () => {
  assert.deepEqual(pathlynksTopicWords("actuarial science"), ["actuarial", "science"]);
  assert.match(pathlynksComparisonQuestion("data science actuarial science shortest"), /actuarial science/u);
});

test("PL-G-037: the fewest-years follow-up carries actuarial science from the live answer", () => {
  const out = resolveGuestFollowUp("Which of these needs the fewest years of study?", [{ q: Q1, a: LIVE_A }]);
  assert.match(out, /\(among [^)]*actuarial science/u, out);
  assert.match(out, /\(among [^)]*data science/u, out);
});

test("PL-G-037: other comparison wordings carry it too", () => {
  for (const q of ["Which of these takes less time?", "Which of these is easiest?", "Which of these pays the most?"]) {
    const out = resolveGuestFollowUp(q, [{ q: Q1, a: LIVE_A }]);
    assert.match(out, /actuarial science/u, `${q} => ${out}`);
  }
});

test("PL-G-037: actuary and actuaries are topic words", () => {
  assert.deepEqual(pathlynksTopicWords("how to become an actuary"), ["actuary"]);
  assert.deepEqual(pathlynksTopicWords("do actuaries earn well"), ["actuaries"]);
});

// Review (10 Dec, both blind reviewers): a repeated pair added a stray word; the comparison options and the correction counted words.
test("PL-G-037 review: a repeated field pair stays one pair; two different pairs keep both", () => {
  assert.deepEqual(pathlynksTopicWords("data science data science"), ["data", "science"]);
  assert.deepEqual(pathlynksTopicWords("computer science and computer science"), ["computer", "science"]);
  assert.deepEqual(pathlynksTopicWords("computer science and data science"), ["computer", "science", "data", "science"]);
  assert.doesNotMatch(pathlynksComparisonQuestion("data science data science shortest"), /,\s*science\b/u);
});

test("PL-G-037 review: a carried five-field list keeps every option in the correction", async () => {
  const { guidanceCorrection } = await import("../src/student/graph.js");
  const q = "Which of these is easiest? (among data science actuarial science software engineering finance economics)";
  const fix = guidanceCorrection(q, "All of these fields need hard work and practice.");
  assert.equal(fix, "Answer only about these options: data science, actuarial science, software engineering, finance, economics. Start with one sentence that names which one of them it is.");
  // A pick naming one two-word option is a pick: no correction.
  assert.equal(guidanceCorrection(q, "Economics is usually the easiest of these to get into."), undefined);
  assert.equal(guidanceCorrection(q, "Data science is usually the easiest of these to start."), undefined);
});

test("PL-G-037 review: a repeated pair in the answer does not take a slot in the carried list", () => {
  const out = resolveGuestFollowUp("Which of these is shortest?", [{ q: Q1, a: "Data science is popular. Data science needs maths. Also actuarial science and finance." }]);
  assert.doesNotMatch(out, /science science/u, out);
  assert.match(out, /actuarial science/u, out);
});
