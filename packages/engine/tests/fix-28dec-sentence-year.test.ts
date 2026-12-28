// 28 Dec: an official page plus a year somewhere in the reply used to keep every amount. The year must be in the sentence that holds the amount
// (or in the heading line directly above a list of amounts, or in a dated source line beside it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutUnsourcedAmounts } from "../src/tools/catalog.js";

const OFFICIAL = [{ title: "studyinaustralia.gov.au", url: "https://www.studyinaustralia.gov.au/fees" }];
const run = (text: string) => withoutUnsourcedAmounts(text, OFFICIAL, "en", "", true);

test("an undated amount is removed when the year sits in another sentence", () => {
  const out = run("Applications for the 2026 intake open in March. Tuition is $20000. Many students apply early to get a place on the course they want.");
  assert.ok(out !== undefined);
  assert.ok(!out.includes("20000"), out);
  assert.ok(out.includes("2026 intake"), out);
});

test("an amount with its own year stays", () => {
  const t = "Tuition for 2026 is $20000 a year. Many students apply early to get a place on the course they want.";
  assert.equal(run(t), t);
});

test("a list under a dated heading stays", () => {
  const t = "Fees for 2026/27:\n- Bachelor: $20000\n- Master: $24000\nCheck the university page before you plan.";
  assert.equal(run(t), t);
});

test("a list under an undated heading does not ride on a year further up", () => {
  const out = run("Applications for the 2026 intake open in March.\n\nTypical fees:\n- Bachelor: $20000\n- Master: $24000\nCheck the university page before you plan.");
  assert.ok(out !== undefined);
  assert.ok(!out.includes("20000") && !out.includes("24000"), out);
});

test("an amount with a dated source line beside it stays", () => {
  const t = "Tuition is $20000 a year. Source: university fees page, 2026. Many students apply early to get a place on the course they want.";
  assert.equal(run(t), t);
});

test("amount sentences in a row share the first one's year, but a sentence without an amount ends the run", () => {
  const t = "Fees for 2026 are $20000 a year. Hostel is $2000 a month. Many students apply early to get a place on the course they want.";
  assert.equal(run(t), t);
  const out = run("Fees for 2026 are $20000 a year. Applications close in March for most courses. Hostel is $2000 a month. Many students apply early.");
  assert.ok(out !== undefined && out.includes("20000") && !out.includes("2000 a month"), String(out));
});

// Review 28 Dec: Hindi source word, blank line under a dated heading.
test("a Hindi source line (स्रोत) with a year keeps the amount before it", () => {
  const t = "ट्यूशन ₹20,00,000 है। स्रोत: DAAD, २०२६";
  const out = withoutUnsourcedAmounts(t, OFFICIAL, "hi", "", true);
  assert.equal(out, t);
});

test("a blank line between a dated heading and its list or table keeps the amounts", () => {
  for (const t of ["**Fees for 2026/27**\n\n- Bachelor: $20000\n- Master: $24000\nCheck the university page before you plan.",
    "Fees for 2026/27:\n\n| Course | Fee |\n|---|---|\n| Bachelor | $20000 |\n| Master | $24000 |\nCheck the university page before you plan."]) {
    assert.equal(run(t), t);
  }
});

test("a year in an ordinary paragraph above a list does not date it, blank line or not", () => {
  const out = run("Applications for the 2026 intake open in March and close in June for most courses.\n\n- Bachelor: $20000\n- Master: $24000\nCheck the university page before you plan.");
  assert.ok(out !== undefined && !out.includes("20000") && !out.includes("24000"), String(out));
});
