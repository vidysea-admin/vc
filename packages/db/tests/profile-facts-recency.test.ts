import assert from "node:assert/strict";
import { test } from "node:test";
import { decideProfileFact, listProfileFacts, proposeProfileFact, recentProfileFacts, tenantScopedDb } from "../src/index.js";
import { createFakeDb } from "./fakes.js";

const studentId = "synthetic-student";
const then = new Date("2024-06-01T00:00:00Z");
const year = 365 * 24 * 60 * 60 * 1000;

test("legacy career interests expire at the same boundary as canonical interest without losing the saved value", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const at = then.toISOString();
  await site.collection("profile_facts").insertOne({
    _id: "legacy", factId: "legacy", studentId, key: "careerInterest", value: "travel",
    status: "confirmed", source: "chat", proposedAt: at, decidedAt: at,
  } as never);
  assert.equal((await recentProfileFacts(site, studentId, +then + year - 1))[0]?.key, "interest");
  assert.deepEqual(await recentProfileFacts(site, studentId, +then + year), []);
  assert.equal((await listProfileFacts(site, { studentId }))[0]?.value, "travel");
});

test("weekly availability expires with or without a qualifying prefix, while a stable goal remains", async () => {
  const site = tenantScopedDb(createFakeDb().db, "vidysea-dev");
  for (const [key, value] of [["hours_per_week", "6"], ["studyHoursPerWeek", "4"], ["career_goal", "teacher"]] as const) {
    const fact = await proposeProfileFact(site, { studentId, key, value }, { now: then });
    assert.ok(fact);
    await decideProfileFact(site, { studentId, factId: fact.factId, action: "confirm", value }, { now: then });
  }
  assert.equal((await recentProfileFacts(site, studentId, +then)).length, 3);
  assert.deepEqual((await recentProfileFacts(site, studentId, +then + year)).map(f => f.key), ["career_goal"]);
});
