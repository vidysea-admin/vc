// PL-G-063 (10 Dec, PathLynks guest, live 90f75a7f): "How much does it cost to study in Australia?" got a deflection with two blog sources
// and no figure. Australia had no curated official figure. The figure added here is read from the Federal Register of Legislation, LIN 19/198
// (Evidence of financial capacity, Subclass 500), Compilation No. 2 in force since 10 May 2024: AUD29,710 for 12 months of living costs for
// the student, plus travel and the first 12 months of course fees. No student or session data was sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { figureFor, figureLine, figuresNamedIn, FIGURES, fundsHint, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint, singleDestination } from "../src/student/graph.js";

const AU_URL = "https://www.legislation.gov.au/F2019L01366/latest/text";

test("PL-G-063: an Australia cost or funds ask gets the curated Australian figure", () => {
  for (const q of ["How much does it cost to study in Australia?", "Australia student visa funds requirement?", "Cost of living in Australia for students?",
    "Australia mein padhai ka kharcha kitna hai?", "ऑस्ट्रेलिया में पढ़ाई का खर्च कितना है?", "How much money do I need to show for an Australian student visa?",
    "Living cost in New South Wales for a student?", "AUSTRALIAN student visa living costs?"]) {
    assert.equal(figureFor(q)?.id, "au_living_funds", q);
  }
});

test("PL-G-063 hostile: two places, the visa fee, distress, a school-age child, a non-student visa, tuition only or New South Wales vs UK get no Australian figure", () => {
  for (const q of ["Australia vs Canada cost of living?", "Australia and New Zealand student visa funds requirement?", "Australia student visa fee?",
    "I am so stressed about the cost of living in Australia", "Living cost in Australia for my 10 year old son at school?",
    "Australia tourist visa money required?", "Australia tuition fees for MBA?", "UK vs New South Wales living cost?", "Austria living cost for students?",
    // Review (10 Dec): a bare city is no country ("Sydney, Nova Scotia", "Melbourne, Florida", Perth in Scotland).
    "Sydney, Nova Scotia cost of living", "cost of living in Melbourne, Florida", "cost of living in Perth", "Sydney student living cost"]) {
    assert.notEqual(figureFor(q)?.id, "au_living_funds", q);
  }
  // New South Wales is Australia, never the UK ("wales").
  assert.equal(figureFor("Living cost in New South Wales for a student?")?.id, "au_living_funds");
  assert.equal(singleDestination("Living cost in New South Wales for a student?"), "australia");
  // The other figures are unchanged.
  assert.equal(figureFor("New Zealand student visa funds requirement?")?.id, "nz_living_funds");
  assert.equal(figureFor("UK student visa funds requirement?")?.id, "uk_living_funds");
  assert.equal(figureFor("Germany student visa funds requirement?")?.id, "de_blocked_account");
});

test("the Australian figure is the one in LIN 19/198, with its link, date and the extras on top", () => {
  const f = FIGURES.find((x) => x.id === "au_living_funds");
  assert.ok(f);
  assert.equal(f.asOf, "2026-12-10");
  assert.equal(f.source.url, AU_URL);
  assert.match(f.fact, /AUD 29,710/);
  assert.match(f.fact, /course fees/);
  assert.match(f.fact, /travel/);
  for (const l of Object.values(f.lines)) {
    assert.ok(l.includes(AU_URL), l);
    assert.match(l, /29,710/);
  }
  assert.match(f.lines.en, /checked 10 Dec 2026/);
});

test("PL-G-063 end to end: the hint names the figure, its amount survives the guard, another amount does not", () => {
  const q = "How much does it cost to study in Australia?";
  const hint = guidanceHint(q);
  assert.match(hint, /29,710/, hint);
  const text = "Australia's student visa rules set living costs at AUD 29,710 for 12 months, plus your first-year course fees and travel. A blog says living costs are AUD 35,000 a year.";
  const out = withoutUnsourcedAmounts(text, [], "en", hint) ?? "";
  assert.match(out, /AUD 29,710/, out);
  assert.doesNotMatch(out, /35,000/, out);
  assert.deepEqual(figuresNamedIn("You need AUD 29,710 for living costs.").map((x) => x.id), ["au_living_funds"]);
  assert.deepEqual(figuresNamedIn("You need AUD29,710 for living costs.").map((x) => x.id), ["au_living_funds"]);
  // Review B (10 Dec): the subclass and instrument numbers are no allowed amounts.
  const filler = " Plan your budget early and keep your bank papers ready for the visa.";
  for (const bad of ["Living costs run about AUD 500 per month in Australia.", "Rent is about A$198 a week in Sydney."]) {
    assert.doesNotMatch(withoutUnsourcedAmounts(bad + filler, [], "en", hint) ?? "", /AUD 500|A\$198/u, bad);
  }
  // fundsHint for an Australia ask that names no amount
  assert.match(fundsHint("australia", "I want to do a masters in Australia, what visa do I need?"), /29,710/);
  assert.equal(fundsHint("australia", "Best universities in Australia for CS?"), "");
});

test("24 Dec (T-16): the Australian line names the other ways to show the money, also in its short form", () => {
  const f = FIGURES.find((x) => x.id === "au_living_funds")!;
  assert.match(figureLine(f, "en"), /AUD 29,710[^\n]*; the money can also be shown through an education loan, a scholarship, or a parent's or partner's yearly income/);
  assert.match(figureLine(f, "en", "You need AUD 29,710."), /^Official figure \([^)]*\): the money can also be shown through an education loan/);
});
