/**
 * T-050 (28 Dec): a counsellor's thumb on a live card is stored once per (student, session, card, counsellor), can be
 * replaced and removed, is tenant-isolated, is read back, counted by card kind per week, and goes with the student
 * (erasure and export). Fake DB only. All ids invented.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTION_NAMES,
  ERASURE_PLAN,
  StudentFencedError,
  TenantScopeError,
  confirmErasure,
  countCardFeedbackByKind,
  executeErasure,
  exportStudent,
  listCardFeedback,
  recordCardFeedback,
  removeCardFeedback,
  requestErasure,
  tenantScopedDb,
} from "../src/index.js";
import { INDEX_PLAN } from "../scripts/db-init.js";
import { confirmTwiceAndApprove } from "../src/testing.js";
import { createFakeDb } from "./fakes.js";

function setup() {
  const { db, fakeDb } = createFakeDb();
  for (const spec of INDEX_PLAN) {
    if (!spec.unique) continue;
    fakeDb.collection<{ _id: string }>(spec.collection).declareUniqueIndex(Object.keys(spec.keys), { partialFilterExpression: spec.partialFilterExpression });
  }
  return { db, fakeDb, a: tenantScopedDb(db, "tenantA"), b: tenantScopedDb(db, "tenantB") };
}
const CARD = `card_${"a".repeat(24)}`;
const base = { studentId: "stu-1", sessionId: "ses-1", cardId: CARD, counsellorId: "c-1", cardKind: "widen" as const };
const rows = (fakeDb: ReturnType<typeof setup>["fakeDb"]) => fakeDb.collection(COLLECTION_NAMES.card_feedback).all() as unknown as Record<string, unknown>[];

test("the same thumb twice (a retry) leaves one record; a changed mind replaces the value; remove deletes it", async () => {
  const { a, fakeDb } = setup();
  await recordCardFeedback(a, { ...base, value: "up" });
  await recordCardFeedback(a, { ...base, value: "up" });
  assert.equal(rows(fakeDb).length, 1);
  await recordCardFeedback(a, { ...base, value: "down", reason: "unclear" });
  assert.equal(rows(fakeDb).length, 1);
  assert.deepEqual((await listCardFeedback(a, base)).map((r) => [r.cardId, r.value, r.reason]), [[CARD, "down", "unclear"]]);
  await recordCardFeedback(a, { ...base, value: "down" });
  assert.equal((await listCardFeedback(a, base))[0]!.reason, undefined, "a press without a reason clears the old reason");
  assert.equal(await removeCardFeedback(a, base), true);
  assert.equal(await removeCardFeedback(a, base), false, "removing twice is harmless");
  assert.equal(rows(fakeDb).length, 0);
});

test("one record per counsellor, per card and per session; a stored row holds ids, kind, value, reason and time only", async () => {
  const { a, fakeDb } = setup();
  await recordCardFeedback(a, { ...base, value: "up" });
  await recordCardFeedback(a, { ...base, counsellorId: "c-2", value: "down" });
  await recordCardFeedback(a, { ...base, cardId: `card_${"b".repeat(24)}`, value: "up" });
  await recordCardFeedback(a, { ...base, sessionId: "ses-2", value: "up" });
  assert.equal(rows(fakeDb).length, 4);
  assert.equal((await listCardFeedback(a, { ...base })).length, 2, "this counsellor, this session: two cards");
  assert.equal((await listCardFeedback(a, { ...base, counsellorId: "c-2" })).length, 1);
  const keys = Object.keys(rows(fakeDb)[0]!).filter((k) => k !== "tenantId").sort();
  assert.deepEqual(keys, ["_id", "cardId", "cardKind", "counsellorId", "createdAt", "sessionId", "studentId", "updatedAt", "value"]);
});

test("an unknown value, kind or reason, and an unscoped Db, are refused before any write", async () => {
  const { a, db, fakeDb } = setup();
  await assert.rejects(recordCardFeedback(a, { ...base, value: "meh" as never }), /value/);
  await assert.rejects(recordCardFeedback(a, { ...base, value: "up", reason: "free text" as never }), /reason/);
  await assert.rejects(recordCardFeedback(a, { ...base, cardKind: "x" as never, value: "up" }), /cardKind/);
  await assert.rejects(recordCardFeedback(db, { ...base, value: "up" }), TenantScopeError);
  assert.equal(rows(fakeDb).length, 0);
});

test("a tenant sees and removes only its own records, even for the same ids", async () => {
  const { a, b, fakeDb } = setup();
  await recordCardFeedback(a, { ...base, value: "up" });
  await recordCardFeedback(b, { ...base, value: "down" });
  assert.equal(rows(fakeDb).length, 2);
  assert.deepEqual((await listCardFeedback(a, base)).map((r) => r.value), ["up"]);
  assert.deepEqual((await listCardFeedback(b, base)).map((r) => r.value), ["down"]);
  await removeCardFeedback(b, base);
  assert.deepEqual((await listCardFeedback(a, base)).map((r) => r.value), ["up"]);
});

test("a fenced student gets no record", async () => {
  const { a, fakeDb } = setup();
  const { requestId } = await requestErasure(a, { studentId: "stu-1", requestedBy: "c-7", reason: "student_request" });
  await confirmErasure(a, { requestId, confirmedBy: "admin-2" });
  await assert.rejects(recordCardFeedback(a, { ...base, value: "up" }), StudentFencedError);
  assert.equal(rows(fakeDb).length, 0);
});

test("counts by card kind and week: up and down only, counts only, other tenants excluded", async () => {
  const { a, b } = setup();
  const t = (iso: string) => ({ now: new Date(iso) });
  // 2026-12-21 is a Monday: the week of 21 Dec runs to 27 Dec; 28 Dec starts the next week.
  await recordCardFeedback(a, { ...base, value: "up" }, t("2026-12-22T10:00:00Z"));
  await recordCardFeedback(a, { ...base, counsellorId: "c-2", value: "down" }, t("2026-12-27T23:00:00Z"));
  await recordCardFeedback(a, { ...base, counsellorId: "c-3", cardKind: "compare", value: "up" }, t("2026-12-28T00:30:00Z"));
  await recordCardFeedback(b, { ...base, value: "up" }, t("2026-12-22T10:00:00Z"));
  const out = await countCardFeedbackByKind(a);
  assert.deepEqual(out, [
    { weekStart: "2026-12-21", cardKind: "widen", up: 1, down: 1 },
    { weekStart: "2026-12-28", cardKind: "compare", up: 1, down: 0 },
  ]);
  assert.ok(!JSON.stringify(out).includes("stu-1"));
  assert.deepEqual(await countCardFeedbackByKind(a, { from: "2026-12-28" }), [{ weekStart: "2026-12-28", cardKind: "compare", up: 1, down: 0 }]);
});

test("erasing a student deletes their thumbs only, with the receipt line; the export lists them", async () => {
  const { a, fakeDb } = setup();
  await recordCardFeedback(a, { ...base, value: "up" });
  await recordCardFeedback(a, { ...base, studentId: "stu-2", value: "down" });
  assert.ok(ERASURE_PLAN.some((s) => s.collection === COLLECTION_NAMES.card_feedback));
  const out = await exportStudent(a, "stu-1");
  assert.deepEqual(out.cardFeedback.map((r) => [r.studentId, r.value]), [["stu-1", "up"]]);
  const { requestId } = await requestErasure(a, { studentId: "stu-1", requestedBy: "c-7", reason: "student_request" });
  await confirmTwiceAndApprove(a, { requestId, confirmedBy: "admin-2" });
  const done = await executeErasure(a, requestId);
  assert.equal(done.status, "completed");
  assert.deepEqual(rows(fakeDb).map((r) => r.studentId), ["stu-2"]);
  const line = done.receipt.collections.find((l) => l.collection === COLLECTION_NAMES.card_feedback);
  assert.deepEqual([line?.deleted, line?.remaining], [1, 0]);
});

test("two first presses racing: a duplicate-key error (11000) on the upsert is retried once, ending with one row", async () => {
  const { a, fakeDb } = setup();
  const coll = fakeDb.collection(COLLECTION_NAMES.card_feedback) as unknown as { updateOne: (...args: unknown[]) => Promise<unknown> };
  const real = coll.updateOne.bind(coll);
  let calls = 0;
  coll.updateOne = async (...args: unknown[]) => {
    calls += 1;
    if (calls === 1) {
      await real(...args); // the other press wins the insert, then ours collides
      throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    }
    return real(...args);
  };
  await recordCardFeedback(a, { ...base, value: "down" });
  assert.equal(calls, 2);
  assert.equal(rows(fakeDb).length, 1);
  assert.equal((await listCardFeedback(a, base))[0]!.value, "down");
  // Any other error is not swallowed.
  coll.updateOne = async () => { throw new Error("disk"); };
  await assert.rejects(recordCardFeedback(a, { ...base, cardId: `card_${"c".repeat(24)}`, value: "up" }), /disk/);
});

test("two presses with different values, one after the other or colliding on the first insert, end with one row holding the last one", async () => {
  const { a, fakeDb } = setup();
  await recordCardFeedback(a, { ...base, value: "up" });
  await recordCardFeedback(a, { ...base, value: "down" });
  await recordCardFeedback(a, { ...base, value: "up" });
  assert.deepEqual(rows(fakeDb).map((r) => r["value"]), ["up"]);
  const coll = fakeDb.collection(COLLECTION_NAMES.card_feedback) as unknown as { updateOne: (...args: unknown[]) => Promise<unknown> };
  const real = coll.updateOne.bind(coll);
  const second = { ...base, sessionId: "ses-2" };
  let first = true;
  coll.updateOne = async (...args: unknown[]) => {
    if (first) {
      first = false;
      await recordCardFeedback(a, { ...second, value: "up" }); // another press with the other value inserts first
      throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    }
    return real(...args);
  };
  await recordCardFeedback(a, { ...second, value: "down" });
  assert.deepEqual((await listCardFeedback(a, second)).map((f) => f.value), ["down"]);
  assert.equal(rows(fakeDb).length, 2, "one per session");
});

test("a thumb re-sent a week later stays in the week it was first given", async () => {
  const { a } = setup();
  await recordCardFeedback(a, { ...base, value: "up" }, { now: new Date("2026-12-22T10:00:00Z") });
  await recordCardFeedback(a, { ...base, value: "up" }, { now: new Date("2026-12-30T10:00:00Z") });
  assert.deepEqual(await countCardFeedbackByKind(a), [{ weekStart: "2026-12-21", cardKind: "widen", up: 1, down: 0 }]);
});
