// 077 (10 Dec, goal-66 ruling (i) + (iii)): a web-grounded rupee range no longer says "not figures from a cited source" while its Sources list
// web pages; a model-only range keeps that estimate line. A range written in Western grouping ("30,000,000 rupees", 3 crore) is no generic
// band and is removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RUPEE_RANGE_HINT, splitAmountTail, withoutUnsourcedAmounts } from "../src/tools/catalog.js";

const ROLE = "A data analyst collects, cleans and interprets data to help businesses make decisions, building dashboards and running queries.";
// The caller (graph.ts amountsChecked) passes shownWeb = true when a web page survives the filters and is shown under Sources.
const WEB = [{ title: "promycareer.com", url: "https://promycareer.com/data-analyst-salary" }, { title: "prepinsta.com", url: "https://prepinsta.com/x" }];
const ESTIMATE = "These rupee ranges are typical estimates, not figures from a cited source.";

test("077 (i): a web-grounded range says it comes from the sites under Sources, not 'not from a cited source'", () => {
  const text = `${ROLE} In India, entry-level salaries typically range from 3,50,000 to 6,00,000 rupees per year, varying by city and experience.`;
  const out = withoutUnsourcedAmounts(text, WEB, "en", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(out, /3,50,000 to 6,00,000/u, out);
  assert.ok(!out.includes(ESTIMATE), out);
  assert.match(out, /listed under Sources/u, out);
  // The fixed tail still splits off for the chat-length cut.
  assert.ok(splitAmountTail(out, "en"), out);
});

test("077 (i): Hinglish and Hindi web-grounded ranges get their own web line", () => {
  const hl = withoutUnsourcedAmounts(`Data analyst data ko saaf karke business ko decisions mein madad karta hai. Fresher ki salary aam taur par 3 to 6 lakh rupees per year hoti hai.`, WEB, "hi-Latn", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(hl, /Sources mein di gayi websites/u, hl);
  assert.doesNotMatch(hl, /cited source ke figures nahi/u, hl);
});

test("077 (i): a model-only range (no web source) keeps the estimate line", () => {
  const text = `${ROLE} The salary for a data analyst in India typically ranges from 3,00,000 rupees to 10,00,000 rupees, and it varies by city and experience.`;
  const out = withoutUnsourcedAmounts(text, [], "en", RUPEE_RANGE_HINT) ?? "";
  assert.ok(out.includes(ESTIMATE), out);
});

test("077 (iii): Indian grouping '12,00,000 to 30,00,000' stays; Western 8-digit '30,000,000' is removed", () => {
  const ok = withoutUnsourcedAmounts(`${ROLE} Senior roles can range from 12,00,000 to 30,00,000 rupees per year. Entry roles start lower and grow with experience.`, WEB, "en", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(ok, /12,00,000 to 30,00,000/u, ok);
  const bad = withoutUnsourcedAmounts(`${ROLE} Entry-level salaries range from 3,50,000 to 6,00,000 rupees per year. Senior roles can range from 12,00,000 to 30,000,000 rupees per year.`, WEB, "en", RUPEE_RANGE_HINT, true) ?? "";
  assert.doesNotMatch(bad, /30,000,000/u, bad);
  assert.match(bad, /3,50,000 to 6,00,000/u, bad);
});

test("077 (iii): a wide but real Indian fee band (more than 10x) is kept; only Western grouping drops", () => {
  const ok = withoutUnsourcedAmounts(`${ROLE} Pay ranges from ₹1 lakh to ₹50 lakh per year. Entry roles start lower and grow with experience over time.`, [], "en", RUPEE_RANGE_HINT) ?? "";
  assert.match(ok, /₹1 lakh to ₹50 lakh/u, ok);
  const bad = withoutUnsourcedAmounts(`${ROLE} Pay ranges from 1,000,000 to 3,000,000 rupees per year. Entry roles start lower and grow with experience over time.`, [], "en", RUPEE_RANGE_HINT) ?? "";
  assert.doesNotMatch(bad, /3,000,000/u, bad);
});

// Review A/B (10 Dec): the label is true only where it is said, in every language, and splits off for the chat-length cut.
test("077 review: the Hindi web line, and the tail splits off in Hinglish and Hindi too", () => {
  const hi = withoutUnsourcedAmounts("डेटा एनालिस्ट डेटा को साफ़ करके कंपनियों को फ़ैसले लेने में मदद करता है। शुरुआत में सैलरी आम तौर पर 3 से 6 लाख रुपये सालाना होती है।", WEB, "hi", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(hi, /Sources में दी गई वेबसाइटों से हैं/u, hi);
  assert.ok(splitAmountTail(hi, "hi"), hi);
  const hl = withoutUnsourcedAmounts("Data analyst data ko saaf karke business ko decisions mein madad karta hai. Fresher ki salary aam taur par 3 to 6 lakh rupees per year hoti hai.", WEB, "hi-Latn", RUPEE_RANGE_HINT, true) ?? "";
  assert.ok(splitAmountTail(hl, "hi-Latn"), hl);
});

test("077 review: without the caller's shownWeb a range keeps the estimate line, whatever the raw citations are", () => {
  const text = `${ROLE} In India, entry-level salaries typically range from 3,50,000 to 6,00,000 rupees per year, varying by city and experience.`;
  const out = withoutUnsourcedAmounts(text, WEB, "en", RUPEE_RANGE_HINT) ?? "";
  assert.ok(out.includes(ESTIMATE), out);
});

test("077 review: when no web source is shown (the caller filtered them all), the range keeps the estimate line", () => {
  const text = `${ROLE} In India, entry-level salaries typically range from 3,50,000 to 6,00,000 rupees per year, varying by city and experience.`;
  const out = withoutUnsourcedAmounts(text, [{ title: "google.com", url: "https://www.google.com/search?q=x" }], "en", RUPEE_RANGE_HINT, false) ?? "";
  assert.ok(out.includes(ESTIMATE), out);
  assert.doesNotMatch(out, /listed under Sources/u, out);
});

test("077 review: beside an official page a range is never called 'not from official data', with or without a removed amount", () => {
  const official = [{ title: "nta.ac.in", url: "https://nta.ac.in/x" }];
  for (const text of [
    `${ROLE} Entry-level salaries typically range from 3,50,000 to 6,00,000 rupees per year. The exam fee is ₹1,450 for general candidates.`,
    `${ROLE} Entry-level salaries typically range from 3,50,000 to 6,00,000 rupees per year, varying by city and experience.`,
  ]) {
    const out = withoutUnsourcedAmounts(text, official, "en", RUPEE_RANGE_HINT) ?? "";
    assert.doesNotMatch(out, /not from official data|typical estimates/u, out);
  }
});

test("077 review: Indian crore grouping and Devanagari digits are never read as Western grouping", () => {
  const crore = withoutUnsourcedAmounts(`${ROLE} Senior pay can range from 50,00,000 to 1,00,00,000 rupees per year. Entry roles start lower and grow with experience.`, WEB, "en", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(crore, /50,00,000 to 1,00,00,000/u, crore);
  const dev = withoutUnsourcedAmounts("डेटा एनालिस्ट डेटा को साफ़ करके कंपनियों को फ़ैसले लेने में मदद करता है। सैलरी आम तौर पर ३,००,००० से ६,००,००० रुपये सालाना होती है।", WEB, "hi", RUPEE_RANGE_HINT, true) ?? "";
  assert.match(dev, /३,००,००० से ६,००,०००/u, dev);
});
