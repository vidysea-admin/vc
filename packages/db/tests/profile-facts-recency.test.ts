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

// 14 Dec (PathLynks signed-in retest): a saved goal "Doctor" drew "Should I change career goal from "Doctor" to "doctor"?".
// A value that differs from the confirmed one only in letter case or spacing is the same value: no change is proposed.
test("a confirmed value is not re-proposed when the new text differs only in case or spacing; a real change still is", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const fact = await proposeProfileFact(site, { studentId, key: "career_goal", value: "Doctor" }, { now: then });
  assert.ok(fact);
  await decideProfileFact(site, { studentId, factId: fact.factId, action: "confirm", value: "Doctor" }, { now: then });
  for (const same of ["doctor", "DOCTOR", "  doctor ", "Doctor"]) {
    await proposeProfileFact(site, { studentId, key: "career_goal", value: same }, { now: then });
    const row = (await listProfileFacts(site, { studentId }))[0] as { value: string; pendingChange?: unknown };
    assert.equal(row.pendingChange, undefined, JSON.stringify(same) + " is the saved value, so nothing is pending");
    assert.equal(row.value, "Doctor", "the saved spelling is kept");
  }
  await proposeProfileFact(site, { studentId, key: "career_goal", value: "dentist" }, { now: then });
  const changed = (await site.collection("profile_facts").findOne({ factId: fact.factId } as never)) as { pendingChange?: { value: string } } | null;
  assert.equal(changed?.pendingChange?.value, "dentist", "a different value is still proposed");
});

// 14 Dec review: restating the saved value while a different change waits ("dentist") clears that change, as a "no" would,
// so the stale question is not raised again on a turn that never mentioned it.
test("restating the confirmed value in other case clears a different pending change; the returned row has nothing pending", async () => {
  const site = tenantScopedDb(createFakeDb().db, "vidysea-dev");
  const fact = await proposeProfileFact(site, { studentId, key: "career_goal", value: "Doctor", threadId: "t1" }, { now: then });
  assert.ok(fact);
  await decideProfileFact(site, { studentId, factId: fact.factId, action: "confirm", value: "Doctor" }, { now: then });
  const waiting = await proposeProfileFact(site, { studentId, key: "career_goal", value: "dentist", threadId: "t1" }, { now: then });
  assert.equal((waiting as { pendingChange?: { value: string } } | null)?.pendingChange?.value, "dentist");
  const back = await proposeProfileFact(site, { studentId, key: "career_goal", value: "DOCTOR", threadId: "t1" }, { now: then });
  assert.equal((back as { pendingChange?: unknown } | null)?.pendingChange, undefined, "the returned row has no pending change");
  const row = (await site.collection("profile_facts").findOne({ factId: fact.factId } as never)) as { value: string; status: string; pendingChange?: unknown; proposalPending?: unknown } | null;
  assert.equal(row?.pendingChange, undefined, "the stale 'dentist' change is gone from the store");
  assert.equal(row?.proposalPending, undefined);
  assert.equal(row?.value, "Doctor"); assert.equal(row?.status, "confirmed");
});

// 14 Dec live check on revision 00183: a case-only change stored BEFORE the fix ("Doctor" -> "doctor") was still listed on the
// save card, because no later turn proposed that key again. Readers never see a pending change that equals the saved value.
test("a stored pending change that differs from the confirmed value only in case or spacing is not listed; a real one is", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const at = then.toISOString();
  const pending = (value: string, id: string) => ({ candidateId: id, version: id, value, proposedAt: at, source: "chat" });
  await site.collection("profile_facts").insertOne({
    _id: "legacy-goal", factId: "legacy-goal", studentId, key: "career_goal", value: "Doctor",
    status: "confirmed", source: "chat", proposedAt: at, decidedAt: at, pendingChange: pending("  doctor ", "c1"),
  } as never);
  await site.collection("profile_facts").insertOne({
    _id: "legacy-country", factId: "legacy-country", studentId, key: "target_country", value: "Canada",
    status: "confirmed", source: "chat", proposedAt: at, decidedAt: at, pendingChange: pending("New Zealand", "c2"),
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ key: string; value: string; pendingChange?: { value: string } }>;
  const goal = rows.find(r => r.key === "career_goal");
  assert.equal(goal?.value, "Doctor");
  assert.equal(goal?.pendingChange, undefined, "a case-only change is not offered");
  assert.equal(rows.find(r => r.key === "target_country")?.pendingChange?.value, "New Zealand", "a real change still is");
});

// 14 Dec: "career goal: Doctor" was saved and the chat then proposed "intended career: doctor" as a second fact.
test("a goal restated under a synonym key targets the same fact: same value proposes nothing, a new value changes it", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const fact = await proposeProfileFact(site, { studentId, key: "career_goal", value: "Doctor" }, { now: then });
  assert.ok(fact);
  await decideProfileFact(site, { studentId, factId: fact.factId, action: "confirm", value: "Doctor" }, { now: then });
  await proposeProfileFact(site, { studentId, key: "intended career", value: "doctor" }, { now: then });
  let rows = (await listProfileFacts(site, { studentId })) as Array<{ key: string; pendingChange?: unknown }>;
  assert.equal(rows.length, 1, "no second fact");
  assert.equal(rows[0]?.pendingChange, undefined);
  await proposeProfileFact(site, { studentId, key: "intendedCareer", value: "dentist" }, { now: then });
  rows = (await listProfileFacts(site, { studentId })) as Array<{ key: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.pendingChange?.value, "dentist");
});

test("legacy rows under an alias key show once per public key: the confirmed, most recently decided one", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const put = (id: string, key: string, value: string, status: string, decidedAt?: string) => site.collection("profile_facts").insertOne({
    _id: id, factId: id, studentId, key, value, status, source: "chat", proposedAt: then.toISOString(), ...(decidedAt ? { decidedAt } : {}),
  } as never);
  await put("a", "intended_career", "teacher", "confirmed", "2024-05-01T00:00:00.000Z");
  await put("b", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await put("c", "career_aspiration", "artist", "proposed");
  await put("d", "intended_major", "biology", "confirmed", "2024-05-02T00:00:00.000Z");
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ key: string; value: string }>;
  assert.deepEqual(rows.map(r => r.value).sort(), ["Doctor", "biology"]);
});
