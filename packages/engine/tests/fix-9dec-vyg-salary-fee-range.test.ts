// VY-G-027 / 029 / 132 (9 Dec, Vidysea guest rescore of 3bdef718): a salary or fee follow-up ended as "no sourced answer". The model's
// hedged rupee range was dropped by the amount guard, and with nothing left the turn had no answer:
// - a capitalised field or job word opening the sentence ("Fashion design freshers ...", "Chef freshers ...") was read as a name;
// - a range marked only by a trailing rupee word ("20,000 to 1,00,000 रुपये") was not read as a range.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isGenericRupeeRange, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

test("VY-G-029: a capitalised field or job word opening a pay sentence is no name", () => {
  assert.ok(isGenericRupeeRange("Fashion design freshers typically earn about ₹2.5 to 5 lakh a year, and with experience this can rise to roughly ₹8 to 20 lakh or more, though it varies by college, city and experience."));
  assert.ok(isGenericRupeeRange("Fashion design mein freshers ko aam taur par ₹2.5 lakh to ₹5 lakh saal ka milta hai, aur 4-5 saal ke experience ke baad ₹8 lakh to ₹20 lakh tak ho sakta hai; yeh college, city aur experience par depend karta hai."));
  assert.ok(isGenericRupeeRange("Chef freshers earn ₹2 to 4 lakh a year."));
  assert.ok(isGenericRupeeRange("Culinary diploma fees are about ₹1 lakh to ₹3 lakh a year."));
  assert.ok(isGenericRupeeRange("Chartered Accountants start at about ₹6 to 12 lakh a year."));
  // A capitalised word that is not a field or job word is still read as a name (an employer, a college).
  assert.equal(isGenericRupeeRange("Biocon pays freshers ₹3 to 6 lakh a year."), false);
  assert.equal(isGenericRupeeRange("Fashion freshers at Raymond earn ₹3 to 6 lakh a year."), false);
  assert.equal(isGenericRupeeRange("Pearl Academy fees are ₹4 to 8 lakh a year."), false);
  // Review (9 Dec): the opener words never make a lower-case institution or employer generic.
  assert.equal(isGenericRupeeRange("the music group pays ₹2 to 4 lakh."), false);
  assert.equal(isGenericRupeeRange("the fashion institute charges ₹2 to 4 lakh."), false);
  assert.equal(isGenericRupeeRange("the aviation academy charges ₹20 to 30 lakh."), false);
  assert.equal(isGenericRupeeRange("Chef freshers at taj hotels earn ₹2 to 4 lakh."), false);
  assert.equal(isGenericRupeeRange("Animators at pixar studios earn ₹2 to 4 lakh."), false);
  assert.ok(isGenericRupeeRange("Chefs in 5-star hotels earn ₹3 to 6 lakh a year."));
});

test("VY-G-132: a range marked only by a trailing rupee word is a range", () => {
  assert.ok(isGenericRupeeRange("फीस 20,000 to 1,00,000 रुपये होती है।"));
  assert.ok(isGenericRupeeRange("fees 20,000 to 1,00,000 rupees a year."));
  // Small bare numbers before a rupee word are still no range ("between 3 and 20 rupees" is not a fee band; "3 to 5 rupees" either).
  assert.equal(isGenericRupeeRange("It costs 3 to 5 rupees."), false);
  // Review (9 Dec): a near-exact band with only the trailing word is one amount, not a range.
  assert.equal(isGenericRupeeRange("Fees 1,000 to 1,200 rupees."), false);
  assert.equal(isGenericRupeeRange("1,000 to 5,000 students paid rupees."), false);
  // A label before the first number still makes it one amount.
  assert.equal(isGenericRupeeRange("Year 1 – 1,20,000 to 1,50,000 rupees."), false);
});

test("VY-G-029: the model-only salary answer is kept with the range tail, not dropped", () => {
  const q = 'salary kya milti hai? (follow-up to: "Career in fashion design?")';
  const hint = guidanceHint(q);
  const text = "Fashion design freshers typically earn about ₹2.5 to 5 lakh a year, and with experience this can rise to roughly ₹8 to 20 lakh or more, though it varies by college, city and experience.";
  const kept = withoutUnsourcedAmounts(text, [], "en", hint);
  assert.ok(kept !== undefined && kept.startsWith(text), String(kept));
});

test("VY-G-132: the Hindi dental fee answer is kept", () => {
  const q = 'कितनी फीस लगेगी? (follow-up to: "डेंटिस्ट कैसे बनें?")';
  const hint = guidanceHint(q);
  const text = "BDS की फीस सरकारी डेंटल कॉलेज में आम तौर पर लगभग 20,000 to 1,00,000 रुपये प्रति वर्ष और निजी कॉलेज में लगभग 3 लाख to 15 लाख रुपये प्रति वर्ष होती है।";
  const kept = withoutUnsourcedAmounts(text, [], "hi", hint);
  // VY-G-033/116 (10 Dec): a Devanagari reply joins the range ends with से, so the kept text is the same answer with से for "to".
  assert.ok(kept !== undefined && kept.startsWith(text.replace(/ to /g, " से ")), String(kept));
});

test("VY-G-125: a carried living-cost ask gets a living-cost hint, not a fee hint", () => {
  for (const q of ['वहाँ रहने का खर्च कितना है? (follow-up to: "रूस से MBBS कैसे करें?")', "What is the cost of living in Russia for students?",
    "russia me rehne ka kharcha kitna hai?"]) {
    const h = guidanceHint(q);
    assert.ok(h.includes("cost of living in Russia"), q + " => " + h);
    assert.ok(!h.includes("what the fee depends on") && !h.includes("give the typical published tuition per year"), q);
  }
  // A fee ask keeps the fee hint (the published-range wording since PL-G-021, 10 Dec).
  assert.ok(guidanceHint("What are MBBS fees in Russia?").includes("give the typical published tuition per year"));
});
