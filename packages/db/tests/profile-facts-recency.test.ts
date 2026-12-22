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

// Cycle 2 review of 14b395a2.
const seed = (site: ReturnType<typeof tenantScopedDb>, id: string, key: string, value: string, status: string, decidedAt?: string, owner = studentId) =>
  site.collection("profile_facts").insertOne({
    _id: id, factId: id, studentId: owner, key, value, status, source: "chat", proposedAt: then.toISOString(), ...(decidedAt ? { decidedAt } : {}),
  } as never);

test("a new career_goal value lands on an existing legacy alias row, never a second row, and is the one listed as pending", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "legacy-id", "intended_career", "Doctor", "confirmed", "2024-05-01T00:00:00.000Z");
  const row = await proposeProfileFact(site, { studentId, key: "career_goal", value: "dentist", threadId: "t1" }, { now: then });
  assert.equal(row?.factId, "legacy-id");
  assert.equal((await site.collection("profile_facts").find({ studentId } as never).toArray()).length, 1);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.pendingChange?.value, "dentist");
});

test("a new budget beside a saved one is a change of the saved row, even when an undecided budget_inr row was left behind", async () => {
  for (const leftFirst of [true, false]) {
    const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
    const left = () => seed(site, leftFirst ? "a-left" : "z-left", "budget_inr", "2500000", "proposed");
    if (leftFirst) await left();
    await seed(site, "m-saved", "budget", "20 lakh", "confirmed", "2024-05-01T00:00:00.000Z");
    if (!leftFirst) await left();
    const row = await proposeProfileFact(site, { studentId, key: "budget_inr", value: "3000000", threadId: "t1" }, { now: then });
    assert.equal(row?.factId, "m-saved", `left behind ${leftFirst ? "before" : "after"} the saved row`);
    assert.equal(row?.value, "20 lakh", "the saved value is untouched until the student decides");
    assert.equal((row as { pendingChange?: { value: string } } | null)?.pendingChange?.value, "3000000");
  }
});

test("a pending change on a losing alias row is never dropped by the read-side dedupe", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "a", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "b", factId: "b", studentId, key: "intended_career", value: "Teacher", status: "confirmed", source: "chat", proposedAt: then.toISOString(),
    decidedAt: "2024-05-01T00:00:00.000Z", pendingChange: { candidateId: "c1", version: "v1", value: "dentist", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.pendingChange?.value, "dentist");
});

test("duplicates do not hide the next page or repeat across pages", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  // factId order: a1 (alias), a2 (canonical) are one fact; b, c, d are others.
  await seed(site, "a1", "intended_career", "teacher", "confirmed", "2024-05-01T00:00:00.000Z");
  await seed(site, "a2", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await seed(site, "b", "target_country", "Germany", "confirmed", "2024-05-02T00:00:00.000Z");
  await seed(site, "c", "budget", "10 lakh", "confirmed", "2024-05-02T00:00:00.000Z");
  await seed(site, "d", "hobby", "chess", "confirmed", "2024-05-02T00:00:00.000Z");
  const seen: string[] = [];
  let after: string | undefined;
  for (let i = 0; i < 6; i++) {
    const page = await listProfileFacts(site, { studentId, limit: 3, ...(after ? { after } : {}) });
    seen.push(...page.slice(0, 2).map(r => r.factId));
    if (page.length <= 2) break;
    after = page[1]!.factId;
  }
  assert.deepEqual(seen.sort(), ["a2", "b", "c", "d"]);
});

test("erasing the visible career_goal also erases older alias rows of that student only", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "old", "intended_career", "teacher", "confirmed", "2024-05-01T00:00:00.000Z");
  await seed(site, "new", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await seed(site, "other", "intended_career", "pilot", "confirmed", "2024-05-01T00:00:00.000Z", "another-student");
  await seed(site, "major", "intended_major", "biology", "confirmed", "2024-05-02T00:00:00.000Z");
  await decideProfileFact(site, { studentId, factId: "new", action: "erase" }, { now: then });
  const left = ((await site.collection("profile_facts").find({} as never).toArray()) as Array<{ _id: string }>).map(r => r._id).sort();
  assert.deepEqual(left, ["major", "other"]);
});

test("rejecting a proposed career_goal does not resurface an older proposed alias row", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "old", "career_aspiration", "artist", "proposed");
  const p = await proposeProfileFact(site, { studentId, key: "career_goal", value: "chef", threadId: "t1" }, { now: then });
  assert.equal(p?.factId, "old");
  const pc = (p as { pendingChange: { candidateId: string; version: string; value: string } }).pendingChange;
  await decideProfileFact(site, { studentId, factId: "old", action: "reject", candidateId: pc.candidateId, expectedVersion: pc.version, value: pc.value }, { now: then });
  assert.equal((await listProfileFacts(site, { studentId })).length, 0);
});

test("ties on status and time are explicit: the canonical-key row wins, then the lower factId; unparseable dates tie too", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "a", "intended_career", "alias", "confirmed", "not-a-date");
  await seed(site, "z", "career_goal", "canon", "confirmed", "also-bad");
  let rows = await listProfileFacts(site, { studentId });
  assert.deepEqual(rows.map(r => r.value), ["canon"]);
  const site2 = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site2, "m", "desired_career", "m", "confirmed", "2024-05-01T00:00:00.000Z");
  await seed(site2, "k", "dream_career", "k", "confirmed", "2024-05-01T00:00:00.000Z");
  rows = await listProfileFacts(site2, { studentId });
  assert.deepEqual(rows.map(r => r.value), ["k"]);
});

// 14 Dec live store (17:57 check on 00185): a confirmed career_goal "Doctor" (with a case-only change stored before the fix)
// and a proposed legacy intended_career "doctor". The proposed alias row won the dedupe and was offered as "career goal: doctor".
test("a proposed alias row that only restates the saved value in another case is never offered", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  const pc = (value: string) => ({ candidateId: "c-" + value, version: "v1", value, proposedAt: then.toISOString() });
  await site.collection("profile_facts").insertOne({
    _id: "goal", factId: "goal", studentId, key: "career_goal", value: "Doctor", status: "confirmed", source: "chat",
    proposedAt: then.toISOString(), decidedAt: "2024-05-20T00:00:00.000Z", pendingChange: pc("doctor"),
  } as never);
  await site.collection("profile_facts").insertOne({
    _id: "alias", factId: "alias", studentId, key: "intended_career", value: "doctor", status: "proposed", source: "chat",
    proposedAt: then.toISOString(), pendingChange: pc(" DOCTOR "),
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; status: string; pendingChange?: unknown }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "goal");
  assert.equal(rows[0]?.value, "Doctor");
  assert.equal(rows[0]?.status, "confirmed");
  assert.equal(rows[0]?.pendingChange, undefined, "nothing to confirm: the value is already saved");
  assert.deepEqual((await listProfileFacts(site, { studentId, status: "proposed" })).length, 0);
});

test("a proposed alias row with a real new value is still offered over the saved one", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "goal", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "alias", factId: "alias", studentId, key: "intended_career", value: "dentist", status: "proposed", source: "chat",
    proposedAt: then.toISOString(), pendingChange: { candidateId: "c1", version: "v1", value: "dentist", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "alias");
  assert.equal(rows[0]?.pendingChange?.value, "dentist");
});

test("a confirmed alias row whose pending change only restates a sibling's saved value offers nothing", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "goal", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "alias", factId: "alias", studentId, key: "intended_career", value: "Teacher", status: "confirmed", source: "chat",
    proposedAt: then.toISOString(), decidedAt: "2024-05-01T00:00:00.000Z",
    pendingChange: { candidateId: "c1", version: "v1", value: "doctor", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; pendingChange?: unknown }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "goal");
  assert.equal(rows[0]?.value, "Doctor");
  assert.equal(rows[0]?.pendingChange, undefined);
});

// Review of the fix above: only the SHOWN saved value counts, never an older confirmed sibling.
test("a change back to a value an older confirmed sibling still holds is offered (proposed row)", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "goal", "career_goal", "Doctor", "confirmed", "2024-05-20T00:00:00.000Z");
  await seed(site, "old", "intended_career", "Teacher", "confirmed", "2024-05-01T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "new", factId: "new", studentId, key: "desired_career", value: "teacher", status: "proposed", source: "chat",
    proposedAt: then.toISOString(), pendingChange: { candidateId: "c1", version: "v1", value: "teacher", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "new");
  assert.equal(rows[0]?.pendingChange?.value, "teacher");
});

test("a change back to a value an older confirmed sibling still holds is offered (pending on the shown row)", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "old", "intended_career", "Doctor", "confirmed", "2024-05-01T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "goal", factId: "goal", studentId, key: "career_goal", value: "Nurse", status: "confirmed", source: "chat",
    proposedAt: then.toISOString(), decidedAt: "2024-05-20T00:00:00.000Z",
    pendingChange: { candidateId: "c1", version: "v1", value: "doctor", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "goal");
  assert.equal(rows[0]?.value, "Nurse");
  assert.equal(rows[0]?.pendingChange?.value, "doctor");
});

test("a proposed alias row made before the latest saved decision does not resurface as an offer", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "goal", "career_goal", "Nurse", "confirmed", "2024-07-01T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "alias", factId: "alias", studentId, key: "intended_career", value: "doctor", status: "proposed", source: "chat",
    proposedAt: then.toISOString(), pendingChange: { candidateId: "c1", version: "v1", value: "doctor", proposedAt: then.toISOString() },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; pendingChange?: unknown }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.factId, "goal");
  assert.equal(rows[0]?.value, "Nurse");
  assert.equal(rows[0]?.pendingChange, undefined);
});

test("a new proposal after that decision lands on the shown row and is offered", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "goal", "career_goal", "Nurse", "confirmed", "2024-05-20T00:00:00.000Z");
  const p = await proposeProfileFact(site, { studentId, key: "intended_career", value: "doctor", threadId: "t1" }, { now: then });
  assert.equal(p?.factId, "goal");
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.pendingChange?.value, "doctor");
});

// 14 Dec review cycle 2 follow-ups.
test("a pending change on an older confirmed alias row made before the latest saved decision is not offered", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "saved", "career_goal", "Nurse", "confirmed", "2024-07-01T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "old", factId: "old", studentId, key: "intended_career", value: "Teacher", status: "confirmed", source: "chat", proposedAt: then.toISOString(),
    decidedAt: "2024-05-01T00:00:00.000Z", pendingChange: { candidateId: "c1", version: "v1", value: "dentist", proposedAt: "2024-04-01T00:00:00.000Z" },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; pendingChange?: { value: string } }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.value, "Nurse");
  assert.equal(rows[0]?.pendingChange, undefined);
});

test("a proposal whose time cannot be read is still offered (its age is unknown, so it is never treated as overtaken)", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await seed(site, "saved", "career_goal", "Nurse", "confirmed", "2024-07-01T00:00:00.000Z");
  await site.collection("profile_facts").insertOne({
    _id: "p", factId: "p", studentId, key: "intended_career", value: "dentist", status: "proposed", source: "chat", proposedAt: "garbage",
    pendingChange: { candidateId: "c1", version: "v1", value: "dentist", proposedAt: "garbage" },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ factId: string; value: string; status: string }>;
  assert.ok(rows.some(r => r.value === "dentist"));
});

test("a saved row with no decision time falls back to its proposal time when judging an older proposal", async () => {
  const site = tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
  await site.collection("profile_facts").insertOne({
    _id: "saved", factId: "saved", studentId, key: "career_goal", value: "Nurse", status: "confirmed", source: "chat", proposedAt: "2024-07-01T00:00:00.000Z",
  } as never);
  await site.collection("profile_facts").insertOne({
    _id: "p", factId: "p", studentId, key: "intended_career", value: "dentist", status: "proposed", source: "chat", proposedAt: "2024-04-01T00:00:00.000Z",
    pendingChange: { candidateId: "c2", version: "v1", value: "dentist", proposedAt: "2024-04-01T00:00:00.000Z" },
  } as never);
  const rows = (await listProfileFacts(site, { studentId })) as Array<{ value: string }>;
  assert.deepEqual(rows.map(r => r.value), ["Nurse"]);
});
