// VY-G-058 (10 Dec, live 6c5efd0b): "Which of these is cheapest?" after an Australian data-science list said the three were "about equal",
// with no source. The fixed hint offered that escape. A cost ask about the carried list now names the one usually cheapest; other
// comparisons keep the "about equal" option.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";

const LIST = " (among Australian National University, University of Western Australia, University of Queensland in Australia)";

test("058: a cheapest / costly ask about the carried list must name one, never 'about equal'", () => {
  for (const q of ["Which of these is cheapest?", "which one is the most affordable?", "inme se sabse sasta kaunsa hai?", "Which of them is least expensive?", "Which one is cheaper?"]) {
    const h = guidanceHint(q + LIST);
    assert.match(h, /usually the cheapest/, q);
    assert.doesNotMatch(h, /or says they are about equal/, q);
  }
});

test("27 Dec: a years-of-study ask over listed careers has one opening rule, the years rule", () => {
  assert.equal(guidanceHint("Which of these needs the least years of study? (among data science, law, finance)"), "");
  assert.match(guidanceHint("Which of these is easiest? (among data science, law, finance)"), /or says they are about equal/);
});

test("058: other comparisons about the list keep the 'about equal' option", () => {
  for (const q of ["Which of these is best for research?", "Which of these is better ranked?", "Which of these is not cheap?", "Which of these is the most expensive?"]) {
    assert.match(guidanceHint(q + LIST), /or says they are about equal/, q);
  }
});
