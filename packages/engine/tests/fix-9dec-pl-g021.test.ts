// PL-G-021 (9 Dec, live re-score on eea387a9): "and for masters?" after "What is the fees for MBBS in Russia?" was resolved to the fees topic,
// but the one-destination hint asked for "Russia's own requirements, figures and documents", so the answer listed entry documents instead of
// fees. A money ask about one foreign destination now gets a fees-only hint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint, resolveGuestFollowUp } from "../src/student/graph.js";

const CTX = [{ q: "What is the fees for MBBS in Russia?", a: "MBBS fees in Russia vary by university and city, and each university publishes its current tuition figure officially. Check the university's own site for the exact amount." }];

test("PL-G-021: a fees follow-up about one foreign country gets a fees-only hint, never 'requirements and documents'", () => {
  for (const t of ["and for masters?", "what about masters?", "aur masters ke liye?"]) {
    const q = resolveGuestFollowUp(t, CTX as never);
    const h = guidanceHint(q);
    assert.match(h, /fees? and costs? in Russia/iu, `${q} -> ${h}`);
    assert.match(h, /do not list entry requirements or documents/iu, h);
    assert.doesNotMatch(h, /requirements, figures and documents/iu, h);
  }
  for (const q of ["What are the fees for masters in Germany?", "MBA fees in the US?", "Canada mein masters ki fees kitni hai?"]) {
    assert.match(guidanceHint(q), /fees? and costs? in/iu, q);
  }
});

test("a figure, when given, comes with its academic year and the university's own page", () => {
  assert.match(guidanceHint("What are the fees for masters in Russia?"), /academic year/iu);
});

test("non-money asks about one foreign country keep the requirements hint; the curated funds hint still rides along", () => {
  assert.match(guidanceHint("What IELTS band do I need for Australia?"), /Australia's own requirements, figures and documents/u);
  assert.match(guidanceHint("What documents do I need for a Russia student visa?"), /requirements, figures and documents/u);
  const de = guidanceHint("What are the fees for masters in Germany?");
  assert.match(de, /specifically for Germany/u, "the 8 Dec guest9 test reads this phrase");
  assert.equal(de.includes("Indian rupees"), false);
});

test("review (9 Dec): pay asks and asks that also want documents keep the general hint", () => {
  for (const q of ["What is the salary after MBA in Germany?", "Can I earn while studying in Canada?", "UK student visa fee and documents needed?", "What documents and fee for a UK student visa?", "Russia mein MBBS ke liye documents aur fees kya hai?"]) {
    const h = guidanceHint(q);
    assert.doesNotMatch(h, /Do not list entry requirements or documents/u, q);
    assert.match(h, /requirements, figures and documents/u, q);
  }
});
