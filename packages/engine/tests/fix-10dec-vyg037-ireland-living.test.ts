// VY-G-037 (10 Dec, live re-score of 90f75a7f): "and living cost?" after an Ireland MS Data Science fee question was answered with no
// figure at all (rent, food, transport; four blog sources), because Ireland had no curated figure and every undated blog amount was removed.
// The criterion asks for a sourced Ireland living-cost figure. Read from the official Immigration Service Delivery page on 10 Dec 2026:
// "immediate access to at least €10,000 ... the estimated cost of living in Ireland for a student for one academic year"; €833 a month
// (at most €6,665) for a stay of 8 months or less. No student or session data was sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { figureFor, figureForReply, figureLine, figureSource, FIGURES, fundsHint, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

const ISD_URL = "https://www.irishimmigration.ie/coming-to-study-in-ireland/what-are-my-study-options/a-fee-paying-private-primary-or-secondary-school/information-on-student-finances/";
const FOLLOW = 'and living cost? (follow-up to: "how much is tution fee for ms data sceince in ireland?")';

test("VY-G-037: the Ireland living-cost follow-up gets the ISD figure, its line and its link", () => {
  for (const q of [FOLLOW, "What is the cost of living in Ireland for a student?", "Ireland student visa proof of funds?",
    "Ireland mein rehne ka kharcha kitna hai?", "आयरलैंड में रहने का खर्च कितना है?", "how much money do I need to show for an Irish study visa?"]) {
    assert.equal(figureFor(q)?.id, "ie_living_funds", q);
  }
  const f = figureForReply(FOLLOW, "Rent is the largest expense.");
  assert.ok(f);
  assert.equal(figureSource(f).url, ISD_URL);
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const l = figureLine(f, lang);
    assert.ok(l.includes(ISD_URL), l);
    assert.match(l, /10,000/);
    assert.match(l, /833/);
  }
  assert.match(figureLine(f, "en"), /checked 10 Dec 2026/);
});

test("the Ireland figure is the one read from the official page", () => {
  const f = FIGURES.find((x) => x.id === "ie_living_funds");
  assert.ok(f);
  assert.equal(f.asOf, "2026-12-10");
  assert.equal(f.source.url, ISD_URL);
  assert.match(f.fact, /€10,000/);
  assert.match(f.fact, /€833 a month/);
  assert.match(f.fact, /€6,665/);
});

test("hostile: no Ireland figure for two places, Northern Ireland, the visa fee, tuition only, a non-student visa or distress", () => {
  for (const q of ["Ireland vs UK cost of living for students?", "Ireland and Germany living costs?", "Northern Ireland student living cost?",
    "Ireland student visa fee?", "tuition fee for MS in Ireland?", "Ireland tourist visa bank balance needed?", "Ireland work visa funds needed?",
    // review A (10 Dec)
    "N. Ireland student living cost?", "NI student living costs, northern-ireland", "Ireland or Holland student living cost?",
    "My son is 10, school in Ireland, living cost?"]) {
    assert.notEqual(figureFor(q)?.id, "ie_living_funds", q);
  }
  // The other figures are unchanged.
  assert.equal(figureFor("Germany student visa funds requirement?")?.id, "de_blocked_account");
  assert.equal(figureFor("UK student visa funds requirement?")?.id, "uk_living_funds");
  assert.equal(figureFor("New Zealand student visa funds requirement?")?.id, "nz_living_funds");
});

test("the ISD amounts pass the amount guard; a blog's other amount does not", () => {
  const hint = guidanceHint(FOLLOW);
  const ok = withoutUnsourcedAmounts("Immigration Service Delivery estimates a student's living costs at €10,000 for one academic year. Rent is the largest part. Food and transport vary by city.", [], "en", `${hint} 10000 833 6665`);
  assert.match(ok ?? "", /€10,000/);
  const bad = withoutUnsourcedAmounts("Living in Dublin costs about €1,800 a month. Rent is the largest part. Food and transport vary by city.", [], "en", `${hint} 10000 833 6665`);
  assert.ok(bad === undefined || !bad.includes("1,800"), String(bad));
});

test("fundsHint names the Ireland figure for a destination ask that names no amount, and stays silent for a ranking ask", () => {
  assert.match(fundsHint("ireland", "I want to do MS in Ireland"), /€10,000/);
  assert.equal(fundsHint("ireland", "best universities in Ireland for data science"), "");
});

test("review B (10 Dec): Northern Ireland gets no Irish funds hint; Irish work, salary, loan, exam and ranking asks get no figure", () => {
  for (const q of ["I want to study in Northern Ireland", "Queen's University Belfast, Northern Ireland MS", "Ireland vs Northern Ireland living cost"]) {
    assert.equal(fundsHint("ireland", q), "", q);
  }
  for (const q of ["Can I work part time in Ireland on a student visa? how much money can I earn?",
    "How much money can I earn in Ireland with a part time job?", "Ireland scholarship, how much money do I need to show?",
    "Ireland student loan how much money will I need?", "software engineer salary in Ireland how much money",
    "best universities in Ireland, how much money?", "What IELTS score for Ireland? how much money does it cost?",
    "Ireland high school for my 10 year old, cost of living"]) {
    const f = figureFor(q);
    assert.ok(f?.id !== "ie_living_funds", q);
  }
  assert.equal(figureFor("Ireland student visa living cost and part time work rules?")?.id, "ie_living_funds");
});

test("review B cycle 2: N years old counts as a child's age only as my N year old or before a child word", () => {
  assert.equal(figureFor("I have 5 years old experience, Ireland living costs?")?.id, "ie_living_funds");
  assert.equal(figureFor("Ireland living cost for my 10 year old?"), undefined);
  assert.equal(figureFor("Ireland living cost, 12 year old son"), undefined);
});
