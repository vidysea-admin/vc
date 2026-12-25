import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";
import { fundsHint } from "../src/tools/catalog.js";

// VY-G-049 / VY-G-106 (9 Dec, live on 00140): "Which are the best technical universities in Germany?" and "जर्मनी में नर्सिंग की पढ़ाई के लिए
// क्या योग्यता चाहिए?" were answered mostly with the blocked-account figure, and the cost follow-up got the visa funds as the cost of study.

test("VY-G-106: a ranking or choice ask gets no visa-funds figure", () => {
  for (const [d, q] of [
    ["germany", "Which are the best technical universities in Germany?"],
    ["germany", "top universities in germany for computer science"],
    ["germany", 'which of these is cheapest for a masters? (follow-up to: "Which are the best technical universities in Germany?")'],
    ["canada", "Which colleges in Canada are best for data science?"],
    ["uk", "UK ki sabse acchi universities kaun si hain?"],
    ["germany", "जर्मनी की सबसे अच्छी यूनिवर्सिटी कौन सी हैं?"],
  ] as const) assert.equal(fundsHint(d, q), "", q);
});

test("VY-G-048: an eligibility ask gets no visa-funds figure", () => {
  for (const [d, q] of [
    ["germany", "जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?"],
    ["germany", "What is the eligibility for a masters in Germany?"],
    ["canada", "canada me mba ke liye eligibility kya hai?"],
  ] as const) assert.equal(fundsHint(d, q), "", q);
});

test("a visa, living, funds or cost word keeps the figure; plain study-intent asks keep it too", () => {
  for (const [d, q] of [
    ["germany", "eligibility for a Germany student visa"],
    ["germany", "best universities in germany on a low budget"],
    ["canada", "कनाडा के स्टूडेंट वीज़ा के लिए क्या योग्यता चाहिए?"],
    ["germany", "i want btech from germany"],
    ["canada", "i want to do masters in canada"],
    ["germany", "low neet score, can i study in germany?"],
    // Review (9 Dec): "which ... them/these" and a bare "qualification" are no ranking or eligibility ask.
    ["germany", "which course should i take, i want to study in germany with them"],
    ["germany", "which country is good, I want to study in germany these days"],
    ["germany", "after my 12th qualification i want to study in germany"],
    ["uk", "medical school in the UK"],
  ] as const) assert.notEqual(fundsHint(d, q), "", q);
  for (const [d, q] of [
    ["germany", "what qualifications do i need for nursing in germany"],
    ["germany", "am i qualified for masters in germany"],
    ["canada", "qualification required for mba in canada"],
  ] as const) assert.equal(fundsHint(d, q), "", q);
  // A direct funds ask gets the figure through figureHint (fundsHint stays silent there by design).
  assert.match(guidanceHint("Which are the best universities in Germany and what visa funds do I need?"), /€11,904/u);
});

test("VY-G-049: a carried cost ask is a cost ask, and study fees lead before the visa funds figure", () => {
  const h = guidanceHint('इसमें कितना खर्च आएगा? (follow-up to: "जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?")');
  assert.ok(h.includes("what the fee depends on"), h);
  assert.ok(h.includes("Lead with the tuition or semester fee"), h);
  assert.ok(!h.includes("requirements, figures and documents"), h);
  // A place with no curated figure gets the published-range fee hint (PL-G-021, 10 Dec), with no funds order.
  const ru = guidanceHint("What are MBBS fees in Russia?");
  assert.ok(ru.includes("give the typical published tuition per year") && !ru.includes("Lead with the tuition"), ru);
  // An ask that itself wants documents keeps the general hint.
  assert.ok(guidanceHint("What documents and fees do I need for Germany?").includes("requirements, figures and documents"));
  // A follow-up whose own words name no cost still reads the carried question (PL-G-021 behaviour kept).
  assert.ok(guidanceHint('aur masters ke liye? (follow-up to: "Russia me MBBS ki fees kitni hai?")').includes("give the typical published tuition per year"));
});

test("VY-G-106: 'cheapest' is a cost ask", () => {
  const h = guidanceHint('which of these is cheapest for a masters? (follow-up to: "Which are the best technical universities in Germany?")');
  assert.ok(h.includes("what the fee depends on"), h);
  assert.ok(!/\d/u.test(h), h);
});

test("25 Dec (T-21): on a cost ask the fee leads and the visa funds get one short clause at the end", () => {
  assert.match(guidanceHint("जर्मनी में पढ़ाई का खर्च कितना है?"), /Lead with the tuition or semester fee for the course; [^.]*one short clause at the end and no monthly split\./);
});
