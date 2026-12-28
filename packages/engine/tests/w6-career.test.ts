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
test("29 Dec T-03: one table gives the figures, the least follows from the low numbers, in every language", () => {
  const q = `${FEW} (among data scientist, actuary, financial analyst, cryptographer)`;
  const en = yearsReplyFixed(q, "Analyst needs the least study: 3 years.", "en");
  assert.match(en, /^Counting the years after class 12 by the usual shortest way in: financial analyst needs the least study, usually 3 years/u, en);
  assert.match(en, /data scientist, cryptographer at 4 years|data scientist and cryptographer at 4 years/u, en);
  assert.match(en, /actuary at 5 to 8 years to qualify fully/u);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
  assert.equal(yearsReplyFixed(q, "x", "en"), en, "desktop and phone agree");
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /sabse kam padhai/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /सबसे कम पढ़ाई/u);
  assert.equal(yearsReplyFixed(`${FEW} (among actuary, beekeeper)`, "kept", "en"), "kept");
  assert.equal(yearsReplyFixed("Which pays most? (among actuary, doctor)", "kept", "en"), "kept");
});
test("29 Dec ranges: a half year and a range print as written, in three languages", () => {
  const q = `${FEW} (among doctor, pilot, chartered accountant, software developer)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /about 5 and a half years/u, en);
  assert.match(en, /2 to 3 years/u, en);
  assert.match(en, /at least 3 and a half years, usually 4 to 5/u, en);
  assert.match(en, /3 to 4 years/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /lagbhag saade 5 saal/u);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /2 se 3 saal/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /लगभग साढ़े 5 साल/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /2 से 3 साल/u);
});
test("29 Dec overlap: rows whose ranges overlap are about the same, never ranked by a hair", () => {
  const en = yearsReplyFixed(`${FEW} (among pilot, software developer, journalist)`, "x", "en");
  assert.match(en, /about the same study, the least of these/u, en);
  assert.match(en, /pilot \(2 to 3 years/u); assert.match(en, /software developer \(3 to 4 years/u); assert.match(en, /journalist \(3 years/u);
  assert.doesNotMatch(en, /needs the least study/u);
});
test("29 Dec T-07: engineer and doctor, the least is engineer, from the numbers", () => {
  const en = yearsReplyFixed(`${FEW} (among doctor, engineer)`, "x", "en");
  assert.match(en, /engineer needs the least study, usually 4 years/u, en);
  assert.match(en, /Then come doctor at about 5 and a half years/u, en);
  assert.match(en, /4 and a half years of study plus 1 year of internship/u);
  assert.doesNotMatch(en, /NMC|ICAI|IAI\b/u);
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
