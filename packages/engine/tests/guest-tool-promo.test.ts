import { test } from "node:test";
import assert from "node:assert/strict";
import { guestToolPromo } from "../src/tools/navigate.js";

// 2 Dec (owner): a general study ask on the Vidysea key must point at Vidysea's own tool, with the tool in the sources.
const BASE = "https://dev-new.vidysea.com";

test("tool promo: a Vidysea guest who wants to look at universities or programmes is pointed at University Finder", () => {
  for (const q of [
    "I want to study in Germany. Where can I look at universities and programmes?",
    "Which German universities are cheapest?",
    "Where can I search colleges for an MBA?",
    "best universities for data science",
  ]) {
    const p = guestToolPromo("vidysea-dev", q, "en");
    assert.ok(p, q);
    assert.equal(p.source.url, `${BASE}/search?q=universities`, q);
    assert.match(p.line, new RegExp(`University Finder.*${BASE}/search\\?q=universities`), q);
  }
});

test("tool promo: compare asks go to College Compare / Course Compare, career asks to Career Library", () => {
  for (const lang of ["en", "hi", "hi-Latn"] as const) {
    for (const q of ["Where can I compare two colleges?", "How do I compare MBA courses?"]) {
      assert.match(guestToolPromo("vidysea-dev", q, lang)?.line ?? "", /sign[ -]?in|साइन[ -]?इन/iu, q);
    }
  }
  assert.equal(guestToolPromo("vidysea-dev", "Where can I compare two colleges?", "en")?.source.url, `${BASE}/college-compare`);
  assert.equal(guestToolPromo("vidysea-dev", "How do I compare MBA courses?", "en")?.source.url, `${BASE}/course-compare`);
  assert.equal(guestToolPromo("vidysea-dev", "Which careers can I explore after 12th?", "en")?.source.url, "https://preprodpathlynks.vidysea.com/career-library");
});

test("tool promo: Hinglish and Hindi asks get the line in their own script, links stay full", () => {
  const hl = guestToolPromo("vidysea-dev", "Germany mein university kahan dekh sakta hoon?", "hi-Latn");
  assert.ok(hl);
  assert.match(hl.line, /Aap .*University Finder/);
  assert.match(hl.line, new RegExp(`${BASE}/search\\?q=universities`));
  const hi = guestToolPromo("vidysea-dev", "जर्मनी में यूनिवर्सिटी कहाँ देखें?", "hi");
  assert.ok(hi);
  assert.match(hi.line, /आप .*University Finder/u);
});

test("tool promo: nothing for questions that are not about finding or comparing, and only on the Vidysea key", () => {
  for (const q of ["What IELTS score do I need for a Masters in the UK?", "Does Germany charge tuition fees?", "How do I get a student visa?", "hello", ""]) {
    assert.equal(guestToolPromo("vidysea-dev", q, "en"), undefined, q);
  }
  assert.equal(guestToolPromo("pathlynks-preprod", "Where can I look at universities?", "en"), undefined);
  assert.equal(guestToolPromo(undefined, "Where can I look at universities?", "en"), undefined);
});

test("tool promo: review A false positives get no tool line, and a course-and-college compare goes to Course Compare", () => {
  for (const q of [
    "Do I need a visa to study at a university in Germany, where do I apply?",
    "Does the university accept IELTS? Which score?",
    "I see my course fee is high, what should I do?",
    "Which college won the cricket match?",
    "I want to see a doctor about my course stress",
  ]) {
    assert.equal(guestToolPromo("vidysea-dev", q, "en"), undefined, q);
  }
  assert.equal(guestToolPromo("vidysea-dev", "How do I compare courses at this college?", "en")?.source.url, `${BASE}/course-compare`);
});

test("tool promo: linear time on long hostile input", () => {
  const long = "universities ".repeat(400) + "where ".repeat(400);
  const t0 = Date.now();
  guestToolPromo("vidysea-dev", long.slice(0, 4000), "en");
  assert.ok(Date.now() - t0 < 200);
});
