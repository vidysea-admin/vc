// goal-66 batch vc-82 item 2 (10 Dec): Northern Ireland is part of the UK. Before this fix "Northern Ireland student living cost?" got the
// hint "cost of living in Ireland", and "Belfast mein rehne ka kharcha" got the Indian-rupee range hint (no foreign place found at all).
import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesInLocalized } from "../src/student/lang.js";
import { guidanceHint, singleDestination } from "../src/student/graph.js";
import { figureFor, RUPEE_RANGE_HINT } from "../src/tools/catalog.js";

const NI_ASKS = [
  "Northern Ireland student living cost?",
  "N. Ireland student living cost?",
  "northern-ireland mein student ka rehne ka kharcha kitna hai?",
  "Belfast mein rehne ka kharcha kitna hai?",
  "उत्तरी आयरलैंड में पढ़ाई के दौरान रहने का खर्च कितना है?",
];

test("Northern Ireland and Belfast read as the UK, never Ireland", () => {
  for (const q of NI_ASKS) {
    assert.deepEqual(countriesInLocalized(q), ["uk"], q);
    assert.equal(singleDestination(q), "uk", q);
  }
});

test("a Northern Ireland living-cost ask gets UK context and the UK figure, not Ireland's and not the rupee range", () => {
  for (const q of NI_ASKS) {
    const hint = guidanceHint(q);
    assert.ok(!hint.includes(RUPEE_RANGE_HINT), q);
    assert.doesNotMatch(hint, /cost of living in Ireland/u, q);
    assert.equal(figureFor(q)?.id, "uk_living_funds", q);
  }
});

test("Ireland alone stays Ireland; Ireland and Northern Ireland together are two places", () => {
  assert.deepEqual(countriesInLocalized("Ireland student living cost?"), ["ireland"]);
  assert.equal(singleDestination("Ireland student living cost?"), "ireland");
  const both = countriesInLocalized("Ireland vs Northern Ireland living cost");
  assert.deepEqual([...both].sort(), ["ireland", "uk"]);
  assert.equal(singleDestination("Ireland vs Northern Ireland living cost"), undefined);
  assert.equal(figureFor("Ireland vs Northern Ireland living cost"), undefined);
  // "UK" beside Northern Ireland is still one place
  assert.equal(singleDestination("Northern Ireland, UK student living cost?"), "uk");
});

test("review (10 Dec): a home in Belfast is no destination; Dublin is Ireland; Northern Irish is the UK; bare 'n ireland' stays Ireland", () => {
  assert.deepEqual(countriesInLocalized("I am from Belfast, living cost in Germany"), ["germany"]);
  assert.equal(singleDestination("I am from Belfast, want to study in Canada"), "canada");
  assert.equal(figureFor("I am from Belfast, living cost in Germany")?.id, "de_blocked_account");
  assert.equal(singleDestination("Belfast or Dublin living cost"), undefined);
  assert.deepEqual([...countriesInLocalized("Belfast vs Dublin which is cheaper")].sort(), ["ireland", "uk"]);
  assert.equal(figureFor("Belfast or Dublin living cost"), undefined);
  assert.deepEqual(countriesInLocalized("Northern Irish living cost"), ["uk"]);
  assert.equal(figureFor("Northern Irish student living cost?")?.id, "uk_living_funds");
  assert.deepEqual(countriesInLocalized("visa n ireland living cost"), ["ireland"]);
});

test("review A (10 Dec): the in-order country reader never splits Northern Ireland into Ireland", () => {
  // countriesInOrder is private; the follow-up path reads it through listed countries, so check the whole-text reader and a window-sized cut.
  assert.deepEqual(countriesInLocalized("Ireland, can I"), ["ireland"]);
  assert.deepEqual([...countriesInLocalized("I am from Northern Ireland, can I study in Canada")], ["canada"]);
});

// Live 10 Dec (2015bd9d, guest): the guest mask turned "in Northern Ireland" into "[CITY] Ireland", and the answer used Ireland's ISD figure.
// Privacy reviews (10 Dec): only a study or cost sentence keeps the region readable; Belfast and a home stay masked.
test("the guest mask keeps 'in Northern Ireland' readable in a study or cost ask, end to end to the UK", async () => {
  const { maskGuestIdentifiers, finalGuestMask } = await import("../src/student/classify.js");
  for (const q of ["How much money do I need to show to study in Northern Ireland?", "What are the fees in Northern Ireland?", "Study at Northern Irish universities, cost?",
    "Northern Ireland me padhai ka kharcha?"]) {
    const floor = maskGuestIdentifiers(q);
    assert.doesNotMatch(floor.masked, /\[CITY\]/u, q);
    const fin = finalGuestMask(q, floor.spans, floor.masked);
    assert.equal(singleDestination(fin), "uk", fin);
  }
  assert.equal(singleDestination("नॉर्दर्न आयरलैंड में पढ़ाई का खर्च?"), "uk");
});

test("the guest mask still hides a home in Belfast or Northern Ireland", async () => {
  const { maskGuestIdentifiers } = await import("../src/student/classify.js");
  for (const q of ["I live in Belfast, can I study in Germany?", "I live near Belfast", "I go to school in Belfast", "my son is in Belfast",
    "I am in Northern Ireland now", "I live in Northern Ireland",
    // cycle 2: a study or cost word elsewhere in the text never unmasks a home
    "My son lives in Northern Ireland. Fees in Germany?", "my parents are in Northern Ireland, fees for Germany?", "Currently in Northern Ireland; need visa funds for Germany",
    "My house is at Northern Ireland. Want a course in Canada.", "my family is near Northern Ireland, fees for Germany?"]) {
    const m = maskGuestIdentifiers(q).masked;
    assert.match(m, /\[(?:CITY|SCHOOL|NAME)\]/u, q);
    assert.doesNotMatch(m, /Belfast|Northern Ireland/u, q + " => " + m);
  }
});

// r37 P0 (15 Dec): "I prefer English-speaking countries" after "Germany or Ireland?" was answered about England. The language is not a place.
test("r37: English as a language never names England as the destination", () => {
  for (const q of ["I prefer English-speaking countries", "english speaking country please", "Which English test for Germany?", "Can I study in English in Germany?", "English-medium universities in Europe"]) {
    assert.notEqual(singleDestination(q), "england", q);
    assert.ok(!countriesInLocalized(q).includes("england"), q);
  }
  assert.equal(singleDestination("Which English test for Germany?"), "germany");
  for (const q of ["I want to study in England", "MBA in England", "Top English universities for law"]) assert.equal(singleDestination(q), "england", q);
});
