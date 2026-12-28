import assert from "node:assert/strict";
import { test } from "node:test";
import { decideProfileFact, listProfileFacts, proposeProfileFact, tenantScopedDb } from "../src/index.js";
import { createFakeDb } from "./fakes.js";

const studentId = "synthetic-student";
const then = new Date("2024-06-01T00:00:00Z");

// 28 Dec: saved "₹25 lakh a year", told "₹25 lakh" drew "Should I change ...?". The same thing with equal or less detail is no change; another amount,
// another period or a more exact value still is. One comparison (sameFactValue) serves every key.
async function pendingAfter(key: string, saved: string, told: string): Promise<string | undefined> {
  const site = tenantScopedDb(createFakeDb().db, "vidysea-dev");
  const fact = await proposeProfileFact(site, { studentId, key, value: saved }, { now: then });
  assert.ok(fact);
  await decideProfileFact(site, { studentId, factId: fact.factId, action: "confirm", value: saved }, { now: then });
  await proposeProfileFact(site, { studentId, key, value: told }, { now: then });
  const row = (await listProfileFacts(site, { studentId }))[0] as { value: string; pendingChange?: { value: string } };
  assert.equal(row.value, saved, "the saved value is never replaced by a proposal");
  return row.pendingChange?.value;
}

test("the same value with less detail is not a change", async () => {
  for (const [key, saved, told] of [
    ["budget", "₹25 lakh a year", "₹25 lakh"],
    ["budget", "₹25 lakh a year", "25 lakh"],
    ["budget", "₹25 lakh per year", "Rs 25 lakh"],
    ["target_country", "Germany (Munich)", "Germany"],
    ["target_country", "Germany", "germany."],
    ["budget", "₹25,000 a year", "₹25000"],
    ["budget", "₹25 lakh saal ka", "25 lakh"],
    ["budget", "25 lakh har saal", "₹25 lakh"],
    ["budget", "₹25 lakh सालाना", "25 lakh"],
    ["budget", "20000 per semester", "Rs 20,000"],
    ["budget", "25 lakh mahine ka", "25 lakh"],
    ["budget", "$25,000 a year", "$25000"],
    ["budget", "€10,000 a year", "10,000 euro"],
    ["budget", "25 lakh", "INR 25 lakh"],
    ["budget", "₹25,00,000 a year", "₹2500000"],
    ["budget", "₹1,25,00,000", "12500000"],
  ] as const) assert.equal(await pendingAfter(key, saved, told), undefined, `${saved} -> ${told}`);
});

test("another amount, another period or a more exact value is still a change", async () => {
  for (const [key, saved, told] of [
    ["budget", "₹25 lakh a year", "₹30 lakh"],
    ["budget", "₹25 lakh a year", "₹25 lakh in total"],
    ["budget", "₹25 lakh a year", "₹25 lakh a month"],
    ["budget", "₹25 lakh", "₹25 lakh a year"],
    ["target_country", "Germany", "Germany (Munich)"],
    ["target_country", "Germany or France", "Germany"],
    ["target_country", "Germany", "France"],
    ["budget", "₹25 lakh a year", "$25 lakh"],
    ["budget", "₹25 lakh", "€25 lakh"],
    ["budget", "$25 lakh", "€25 lakh"],
    ["budget", "C$20,000", "A$20,000"],
    ["budget", "£20,000 a year", "USD 20,000"],
    ["budget", "€10,000 a year", "10,000"],
    ["budget", "₹25 lakh saal ka", "25 lakh mahine ka"],
    ["budget", "20000 per semester", "20000 a year"],
    ["budget", "₹25 lakh सालाना", "25 lakh महीने"],
    ["target_country", "Germany (Munich)", "Germany (Berlin)"],
    ["subjects", "11,12", "1112"],
    ["marks", "10,5", "105"],
    ["target_country", "Germany", "not Germany"],
    ["target_country", "not Germany", "Germany"],
  ] as const) assert.equal(await pendingAfter(key, saved, told), told, `${saved} -> ${told}`);
});
