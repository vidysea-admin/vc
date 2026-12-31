// score-pl-guest-8 (8 Dec, run-8dec-live-a75d034b grades): the two weakest PathLynks guest site-help rows.
// PL-G-051 "Is PathLynks free?" got the overview twice and no yes/no on cost.
// PL-G-054 "Where can I compare universities?" pointed to Vidysea's College Compare without saying PathLynks has none of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksPublicGuidance, pathlynksSiteHelp } from "../src/tools/navigate.js";
import { renderToolLocation, toolLocation } from "../src/tools/catalog.js";

const P = "pathlynks-preprod";
const V = "vidysea-dev";
/** The three public PathLynks packages, as the Packages & Pricing page showed them on 30 Dec 2026, each with its GST, the page, and the line on the student's own price. */
function publicAssessmentPrices(m: string, q: string): void {
  assert.deepEqual(m.match(/₹[\d,]*\d \+ \d+% GST/gu), ["₹4,000 + 18% GST", "₹8,000 + 18% GST", "₹11,000 + 18% GST"], q);
  assert.equal(m.match(/₹/gu)?.length, 3, q);
  assert.doesNotMatch(m, /https?:\/\//, q); // 31 Dec: the page stays a Source; no address in the sentence
  assert.match(m, /public Packages & Pricing (?:page|पेज)/, q);
  assert.match(m, /After you sign in \(\/signin\), View packages on your dashboard shows the price that applies to you\.(?:\n\nWhich class are you in\?)?$/, q);
  assert.doesNotMatch(m, /discount|offer|[$€£]/i, q);
}

// r39 (13 Dec, r38 grade): a yes/no cost ask opens with "Yes"; a "how much / pricing" ask opens with the fact ("You can start PathLynks for free").
test("PL-G-051: a PathLynks cost ask gets a clear answer with what is free and what is paid", () => {
  const yesNo = ["Is PathLynks free?", "is pathlynks free to use", "Is this site free?", "Does PathLynks cost money?", "Kya PathLynks free hai?", "yeh platform free hai?", "क्या PathLynks मुफ़्त है?", "क्या पाथलिंक्स फ्री है?"];
  for (const q of [...yesNo, "How much does PathLynks cost?", "PathLynks pricing"]) {
    const r = pathlynksPublicGuidance(q, "home"); // the exact pattern alone, not the loose site-help check
    assert.ok(r, q);
    assert.match(r.message, yesNo.includes(q) ? /^Yes, you can start for free\./ : /^You can start PathLynks for free:/, q);
    assert.match(r.message, /Career Library \(\/career-library\)/, q);
    assert.match(r.message, /Career Discovery quiz \(\/discover\)/, q);
    assert.match(r.message, /Free Plan/, q);
    assert.match(r.message, /View packages/, q);
    publicAssessmentPrices(r.message, q); // 30 Dec (Umesh): the public prices are stated; the student's own price is still the one on the dashboard
  }
});

test("PL-G-051: other questions keep their own answer", () => {
  for (const q of ["What is PathLynks?", "Is Career Library free?", "How do I sign up?"]) {
    const r = pathlynksPublicGuidance(q, "home") ?? pathlynksSiteHelp(q, "home");
    assert.doesNotMatch(r.message, /^Yes, you can start for free/, q);
  }
  // site help with a planning or fee word is not the site's price
  for (const q of ["Can this platform help me plan my career?", "Does this site show university fees?"]) {
    assert.doesNotMatch(pathlynksSiteHelp(q, "home").message, /^Yes, you can start for free/, q);
  }
  // a tuition or study-cost question is never the site's price
  assert.equal(pathlynksPublicGuidance("Is MBBS free in Germany?", "home"), undefined);
  assert.equal(pathlynksPublicGuidance("How much does MBBS cost?", "home"), undefined);
});

test("PL-G-051 review: the loose site-help check answers the site's price only when the site is named", () => {
  for (const q of ["what is the pricing of MBA in canada", "Is MBBS free in Germany?", "free courses for design", "paid internship options", "is it free?", "yeh free hai?", "PathLynks plans for my career?"]) {
    assert.doesNotMatch(pathlynksSiteHelp(q, "home").message, /^Yes, you can start for free/, q);
  }
  for (const q of ["is this platform free or do I pay later?", "is pathlynks really completely free for students", "pathlynks subscription kitne ka hai"]) {
    assert.match(pathlynksSiteHelp(q, "home").message, /^Yes, you can start for free/, q);
  }
});

test("PL-G-051: site help on the home page never repeats the overview", () => {
  for (const page of ["home", "about"] as const) {
    const r = pathlynksSiteHelp("tell me something about this platform please", page);
    const n = r.message.split("PathLynks is Vidysea's career discovery platform").length - 1;
    assert.equal(n, 1, page + ": " + r.message);
  }
});

test("PL-G-054: compare universities on PathLynks says PathLynks has none and names Vidysea's College Compare", () => {
  for (const [lang, re] of [["en", /^PathLynks has no tool to compare universities\./], ["hi-Latn", /^PathLynks mein universities compare karne ka tool nahi hai\./], ["hi", /^PathLynks में यूनिवर्सिटी की तुलना का टूल नहीं है।/]] as const) {
    const t = toolLocation("Where can I compare universities?", P);
    assert.equal(t?.id, "college_compare");
    const shown = renderToolLocation(t!, lang, false, "pathlynks");
    assert.match(shown.message, re, lang);
    assert.match(shown.message, /College Compare/, lang);
    assert.match(shown.message, /Vidysea/, lang);
  }
});

test("PL-G-054: the same ask on Vidysea is unchanged", () => {
  const t = toolLocation("Where can I compare universities?", V)!;
  const a = renderToolLocation(t, "en", false, "vidysea");
  const b = renderToolLocation(t, "en");
  assert.equal(a.message, b.message);
  assert.doesNotMatch(a.message, /has no tool/);
});

// r37 P0 (15 Dec): "do I need to pay for the assessments?" fell to the model and came back about exam fees. Fixed facts from the
// PathLynks frontend (RetailPlanBadge: Free Plan, paid packages under View packages); only the public package prices, no exam fee.
test("r37: a PathLynks assessment-cost ask gets the plan facts, never exam fees", () => {
  const asks = ["Do I need to pay for the assessments?", "do i have to pay for the assessments", "Are the assessments free?",
    "Is the assessment free?", "are the career tests paid?", "Is the career quiz free?", "Do the assessments cost money?",
    "kya assessments free hai?", "assessment ke paise lagte hain kya?", "क्या असेसमेंट फ्री है?"];
  for (const q of asks) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r, q);
    assert.match(r.message, /Career Discovery quiz \(\/discover\)/, q);
    assert.match(r.message, /Free Plan/, q);
    assert.match(r.message, /View packages/, q);
    assert.match(r.message, /assessments/i, q);
    publicAssessmentPrices(r.message, q);
    assert.doesNotMatch(r.message, /exam|NEET|JEE/i, q);
  }
  // an exam's fee or an exam's own question is not the site's assessments
  for (const q of ["Do I need to pay for the NEET exam?", "Is the JEE free?", "Are entrance exams free?", "How much is the IELTS test?"]) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r === undefined || !/View packages/.test(r.message), q);
  }
});

test("r37 review: a bare 'test' is not the site's assessments, and the plan answer states no unsourced school claim", () => {
  for (const q of ["Is the test free?", "Are tests free?", "do I have to pay for the test"]) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r === undefined || !/View packages/.test(r.message), q);
  }
  const r = pathlynksPublicGuidance("Do I need to pay for the assessments?", "home");
  assert.ok(r);
  assert.doesNotMatch(r.message, /school/i);
  assert.match(r.message, /depends on your plan/i);
});
