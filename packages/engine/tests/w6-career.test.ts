import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerNamesIn, entranceAsk, withEntrance, withoutCareerFiller, yearsReplyFixed } from "../src/student/career-facts.js";

const Q1 = "What are good careers for someone who likes maths?";
const A1 = "Good careers for someone who likes maths include data scientist, actuary, financial analyst, and cryptographer. A usual day involves analysing data.";
const FEW = "Which of these needs the least years of study?";

test("29 Dec T-03: the carried list keeps every career by its full name", () => {
  const q = resolveGuestFollowUp(FEW, [{ q: Q1, a: A1 }]);
  assert.match(q, /\(among data scientist, actuary, financial analyst, cryptographer\)$/u, q);
});
test("29 Dec T-03: one table gives the figures, the least follows from them, on every language", () => {
  const q = `${FEW} (among data scientist, actuary, financial analyst, cryptographer)`;
  const en = yearsReplyFixed(q, "Analyst needs the least study: 3 years.", "en");
  assert.match(en, /^Counting the years after class 12 by the usual shortest way in: actuary and financial analyst need the least study, usually 3 years/u);
  assert.match(en, /data scientist at 4 years/u); assert.match(en, /cryptographer at 4 years/u);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
  assert.equal(yearsReplyFixed(q, "x", "en"), en, "desktop and phone agree");
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /sabse kam padhai/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /सबसे कम पढ़ाई/u);
  // an unknown career or another question leaves the text alone
  assert.equal(yearsReplyFixed(`${FEW} (among actuary, beekeeper)`, "kept", "en"), "kept");
  assert.equal(yearsReplyFixed("Which pays most? (among actuary, doctor)", "kept", "en"), "kept");
});
test("29 Dec T-11: filler clause is dropped, the fact stays", () => {
  const out = withoutCareerFiller("A typical day involves building models, sharing a strong foundation in quantitative reasoning and critical data interpretation. Next.");
  assert.equal(out, "A typical day involves building models. Next.");
  assert.doesNotMatch(withoutCareerFiller("They all share strong analytical skills."), /share strong/u);
});
test("29 Dec T-05: a how-to-become ask names the entrance test and asks one question", () => {
  assert.match(withEntrance("How do I become a lawyer?", "Do a law degree.", "en"), /CLAT/u);
  assert.equal(withEntrance("How do I become a lawyer?", "Take CLAT after 12.", "en"), "Take CLAT after 12.");
  assert.match(withEntrance("वकील कैसे बनते हैं?", "डिग्री करें।", "hi"), /क्लैट/u);
  assert.match(entranceAsk("How do I become a doctor?", "en"), /NEET\?$/u);
  assert.equal(entranceAsk("What does a lawyer earn?", "en"), "");
  assert.deepEqual(careerNamesIn("software engineer and lawyer"), ["software developer", "lawyer"]);
});
