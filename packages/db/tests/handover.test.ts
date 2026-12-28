/** 28 Dec, feature 21: the handover request store. Fake database only (B8); every id is invented. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTION_NAMES, HANDOVER_RETENTION_DAYS, HandoverMoveError, HandoverNotFoundError, createHandoverRequest, executeErasure, exportStudent,
  getHandoverRequest, handoverDetail, handoverSummary, handoverWaitingMinutes, listHandoverQueue, listStudentHandovers, markHandoverHelped, moveHandover, requestErasure, tenantScopedDb,
} from "../src/index.js";
import { INDEX_PLAN, confirmTwiceAndApprove } from "../src/testing.js";
import { createFakeDb } from "./fakes.js";

const KEY = (n: number) => `request-key-${String(n).padStart(8, "0")}`;
const PARTS = [{ key: "question" as const, value: "Which course fits me?" }, { key: "goal" as const, value: "Become a doctor" }];

function world() {
  const { db, fakeDb } = createFakeDb();
  // The production index plan is what enforces "one open request" and "one request per key": declare exactly those.
  for (const spec of INDEX_PLAN.filter((i) => i.collection === COLLECTION_NAMES.handover_requests && i.unique)) {
    fakeDb.collection(COLLECTION_NAMES.handover_requests).declareUniqueIndex(Object.keys(spec.keys), spec.partialFilterExpression ? { partialFilterExpression: spec.partialFilterExpression } : {});
  }
  let clock = Date.parse("2026-12-28T10:00:00Z");
  let n = 0;
  const opts = { now: () => new Date((clock += 60_000)), newId: () => `req-${++n}` };
  return { db, fakeDb, A: tenantScopedDb(db, "site-a"), B: tenantScopedDb(db, "site-b"), opts };
}
const mk = (db: ReturnType<typeof tenantScopedDb>, studentId: string, key: number, opts: ReturnType<typeof world>["opts"]) =>
  createHandoverRequest(db, { studentId, requestKey: KEY(key), lang: "en", parts: PARTS }, opts);

test("create stores the parts as sent; the same key returns the same request, a second key returns the open one", async () => {
  const { A, opts, fakeDb } = world();
  const first = await mk(A, "stu-1", 1, opts);
  assert.equal(first.outcome, "created");
  assert.equal(first.request.status, "sent");
  assert.deepEqual(first.request.parts, PARTS);
  assert.equal(first.request.history.length, 1);
  assert.equal(first.request.history[0]!.role, "student");
  const again = await mk(A, "stu-1", 1, opts);
  assert.equal(again.outcome, "same_request");
  assert.equal(again.request.requestId, first.request.requestId);
  const other = await mk(A, "stu-1", 2, opts);
  assert.equal(other.outcome, "already_open");
  assert.equal(other.request.requestId, first.request.requestId);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.handover_requests).all().length, 1);
});

test("a repeat of the key still returns the same request after it was withdrawn, and a new key then makes a new request", async () => {
  const { A, opts } = world();
  const first = await mk(A, "stu-1", 1, opts);
  await moveHandover(A, { requestId: first.request.requestId, to: "withdrawn", role: "student", studentId: "stu-1" }, opts);
  const again = await mk(A, "stu-1", 1, opts);
  assert.equal(again.outcome, "same_request");
  assert.equal(again.request.status, "withdrawn");
  const next = await mk(A, "stu-1", 2, opts);
  assert.equal(next.outcome, "created");
  assert.notEqual(next.request.requestId, first.request.requestId);
});

test("two students and two sites never meet: same key, same student id, different tenant are separate requests", async () => {
  const { A, B, opts } = world();
  const a = await mk(A, "stu-1", 1, opts);
  const b = await mk(B, "stu-1", 1, opts);
  const c = await mk(A, "stu-2", 1, opts);
  assert.deepEqual([a.outcome, b.outcome, c.outcome], ["created", "created", "created"]);
  assert.equal(await getHandoverRequest(B, { requestId: a.request.requestId }), null);
  assert.equal(await getHandoverRequest(A, { requestId: a.request.requestId, studentId: "stu-2" }), null);
  await assert.rejects(moveHandover(B, { requestId: a.request.requestId, to: "seen", role: "counsellor", actorId: "c1" }, opts), HandoverNotFoundError);
  assert.equal((await listStudentHandovers(A, { studentId: "stu-2" })).length, 1);
  assert.equal((await listHandoverQueue(B, {})).items.length, 1);
});

test("only legal moves: seen, reply, close for a counsellor; withdraw for a student until it is replied; each recorded with time and role", async () => {
  const { A, opts } = world();
  const r = (await mk(A, "stu-1", 1, opts)).request;
  const id = r.requestId;
  // a student cannot answer, a counsellor cannot withdraw
  await assert.rejects(moveHandover(A, { requestId: id, to: "replied", role: "student", studentId: "stu-1", reply: { text: "hi", counsellorId: "x" } }, opts), HandoverMoveError);
  await assert.rejects(moveHandover(A, { requestId: id, to: "withdrawn", role: "counsellor", actorId: "c1" }, opts), HandoverMoveError);
  const seen = await moveHandover(A, { requestId: id, to: "seen", role: "counsellor", actorId: "c1" }, opts);
  assert.equal(seen.status, "seen");
  await assert.rejects(moveHandover(A, { requestId: id, to: "seen", role: "counsellor", actorId: "c1" }, opts), HandoverMoveError);
  const replied = await moveHandover(A, { requestId: id, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "Try science with biology." } }, opts);
  assert.equal(replied.status, "replied");
  assert.equal(replied.reply?.text, "Try science with biology.");
  assert.equal(replied.reply?.counsellorId, "c1");
  await assert.rejects(moveHandover(A, { requestId: id, to: "withdrawn", role: "student", studentId: "stu-1" }, opts), HandoverMoveError);
  await assert.rejects(moveHandover(A, { requestId: id, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "again" } }, opts), HandoverMoveError);
  const closed = await moveHandover(A, { requestId: id, to: "closed", role: "counsellor", actorId: "c1" }, opts);
  assert.equal(closed.status, "closed");
  for (const to of ["seen", "closed", "withdrawn"] as const) {
    await assert.rejects(moveHandover(A, { requestId: id, to, role: to === "withdrawn" ? "student" : "counsellor", actorId: "c1", studentId: "stu-1" }, opts), HandoverMoveError);
  }
  assert.deepEqual(closed.history.map((h) => [h.status, h.role]), [["sent", "student"], ["seen", "counsellor"], ["replied", "counsellor"], ["closed", "counsellor"]]);
  assert.ok(closed.history.every((h) => !Number.isNaN(Date.parse(h.at))));
});

test("a reply needs text; a request can be closed without one; a reply frees the student to ask again", async () => {
  const { A, opts } = world();
  const r = (await mk(A, "stu-1", 1, opts)).request;
  await assert.rejects(moveHandover(A, { requestId: r.requestId, to: "replied", role: "counsellor", actorId: "c1" }, opts), HandoverMoveError);
  await moveHandover(A, { requestId: r.requestId, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "ok" } }, opts);
  assert.equal((await mk(A, "stu-1", 2, opts)).outcome, "created");
});

test("helped: only the owner, only after a reply, only once", async () => {
  const { A, opts } = world();
  const id = (await mk(A, "stu-1", 1, opts)).request.requestId;
  await assert.rejects(markHandoverHelped(A, { requestId: id, studentId: "stu-1", helped: true }, opts), HandoverMoveError);
  await moveHandover(A, { requestId: id, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "ok" } }, opts);
  await assert.rejects(markHandoverHelped(A, { requestId: id, studentId: "stu-2", helped: true }, opts), HandoverNotFoundError);
  const done = await markHandoverHelped(A, { requestId: id, studentId: "stu-1", helped: false }, opts);
  assert.equal(done.helped, false);
  await assert.rejects(markHandoverHelped(A, { requestId: id, studentId: "stu-1", helped: true }, opts), HandoverMoveError);
  assert.equal((await getHandoverRequest(A, { requestId: id }))?.helped, false);
});

test("the queue: unanswered first, newest first within each group, paged without gaps or repeats, filterable by status", async () => {
  const { A, opts } = world();
  const ids: string[] = [];
  for (let i = 1; i <= 5; i++) ids.push((await mk(A, `stu-${i}`, i, opts)).request.requestId);
  await moveHandover(A, { requestId: ids[4]!, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "ok" } }, opts); // newest, now answered
  await moveHandover(A, { requestId: ids[0]!, to: "seen", role: "counsellor", actorId: "c1" }, opts); // oldest, still unanswered
  const seenIds: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await listHandoverQueue(A, { limit: 2, ...(cursor ? { cursor } : {}) });
    seenIds.push(...page.items.map((x) => x.requestId));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(seenIds, [ids[3], ids[2], ids[1], ids[0], ids[4]]);
  assert.deepEqual((await listHandoverQueue(A, { status: "replied" })).items.map((x) => x.requestId), [ids[4]]);
  await assert.rejects(listHandoverQueue(A, { cursor: "not a cursor!" }), TypeError);
});

test("a terminal request expires after the retention window; an open one 180 days after it was sent", async () => {
  const { A, opts, fakeDb } = world();
  const open = (await mk(A, "stu-1", 1, opts)).request;
  const done = (await mk(A, "stu-2", 2, opts)).request;
  await moveHandover(A, { requestId: done.requestId, to: "closed", role: "counsellor", actorId: "c1" }, opts);
  const rows = fakeDb.collection(COLLECTION_NAMES.handover_requests).all() as unknown as Array<{ _id: string; expiresAt?: Date; updatedAt: string }>;
  const o = rows.find((r) => r._id.endsWith(open.requestId))!;
  const d = rows.find((r) => r._id.endsWith(done.requestId))!;
  assert.equal(o.expiresAt!.getTime() - Date.parse(open.createdAt), HANDOVER_RETENTION_DAYS * 86_400_000); // 28 Dec: waiting requests expire too
  assert.equal(d.expiresAt!.getTime() - Date.parse(d.updatedAt), HANDOVER_RETENTION_DAYS * 86_400_000);
  const ttl = INDEX_PLAN.find((i) => i.collection === COLLECTION_NAMES.handover_requests && i.expireAfterSeconds === 0);
  assert.deepEqual(ttl?.keys, { expiresAt: 1 });
});

test("erasure deletes the student's requests and no one else's; the export lists them", async () => {
  const { db, A, opts, fakeDb } = world();
  await mk(A, "stu-1", 1, opts);
  await mk(A, "stu-2", 2, opts);
  const exp = await exportStudent(A, "stu-1");
  assert.equal(exp.handoverRequests.length, 1);
  assert.equal(exp.handoverRequests[0]!.studentId, "stu-1");
  const { requestId } = await requestErasure(A, { studentId: "stu-1", requestedBy: "c-1", reason: "student_request" });
  await confirmTwiceAndApprove(A, { requestId, confirmedBy: "c-1" });
  const out = await executeErasure(A, requestId);
  assert.equal(out.status, "completed");
  assert.equal(out.receipt.collections.find((l) => l.collection === COLLECTION_NAMES.handover_requests)?.deleted, 1);
  const left = fakeDb.collection(COLLECTION_NAMES.handover_requests).all() as unknown as Array<{ studentId: string }>;
  assert.deepEqual(left.map((r) => r.studentId), ["stu-2"]);
  void db;
});

test("a fenced student gets no new request", async () => {
  const { A, opts } = world();
  const { requestId } = await requestErasure(A, { studentId: "stu-1", requestedBy: "c-1", reason: "student_request" });
  await (await import("../src/index.js")).confirmErasure(A, { requestId, confirmedBy: "c-1" });
  await assert.rejects(mk(A, "stu-1", 1, opts), /fence/i);
});

test("waiting time is a plain count of minutes for a waiting request and absent once answered; the list row shows the start of the question only", async () => {
  const { A, opts } = world();
  const r = (await createHandoverRequest(A, { studentId: "stu-1", requestKey: KEY(1), lang: "en", parts: [{ key: "goal", value: "g" }, { key: "question", value: "q".repeat(300) }] }, opts)).request;
  const later = new Date(Date.parse(r.createdAt) + 125 * 60_000 + 5_000);
  assert.equal(handoverWaitingMinutes(r, later), 125);
  const row = handoverSummary(r, later);
  assert.equal(row.waitingMinutes, 125);
  assert.equal(row.excerpt, "q".repeat(120));
  assert.equal("parts" in row, false);
  const done = await moveHandover(A, { requestId: r.requestId, to: "closed", role: "counsellor", actorId: "c1" }, opts);
  assert.equal(handoverWaitingMinutes(done, later), undefined);
  assert.equal("waitingMinutes" in handoverDetail(done, later), false);
  assert.equal(handoverDetail(r, later).parts.length, 2);
});

// 28 Dec fix round
test("a request still waiting expires 180 days after it was sent; seen does not move that; urgent sorts first", async () => {
  const { A, opts, fakeDb } = world();
  const r = (await createHandoverRequest(A, { studentId: "stu-1", requestKey: KEY(1), lang: "en", parts: PARTS }, opts)).request;
  const u = (await createHandoverRequest(A, { studentId: "stu-2", requestKey: KEY(2), lang: "en", parts: PARTS, urgent: true }, opts)).request;
  const rowsNow = () => fakeDb.collection(COLLECTION_NAMES.handover_requests).all() as unknown as Array<{ _id: string; expiresAt?: Date; createdAt: string; urgent?: true }>;
  const before = rowsNow().find((x) => x._id.endsWith(r.requestId))!;
  assert.equal(before.expiresAt!.getTime() - Date.parse(before.createdAt), HANDOVER_RETENTION_DAYS * 86_400_000);
  await moveHandover(A, { requestId: r.requestId, to: "seen", role: "counsellor", actorId: "c1", actorRole: "counsellor" }, opts);
  assert.equal(rowsNow().find((x) => x._id.endsWith(r.requestId))!.expiresAt!.getTime(), before.expiresAt!.getTime());
  assert.equal(u.urgent, true);
  assert.deepEqual((await listHandoverQueue(A, {})).items.map((x) => x.requestId), [u.requestId, r.requestId]);
});

test("the student's export leaves out counsellorId and actorId; the kind of user stays", async () => {
  const { A, opts } = world();
  const r = (await mk(A, "stu-1", 1, opts)).request;
  await moveHandover(A, { requestId: r.requestId, to: "replied", role: "counsellor", actorId: "c-secret-1", actorRole: "admin", reply: { text: "ok" } }, opts);
  const exp = await exportStudent(A, "stu-1");
  const text = JSON.stringify(exp.handoverRequests);
  assert.ok(!text.includes("c-secret-1"), text);
  assert.ok(!text.includes("counsellorId") && !text.includes("actorId"));
  assert.ok(text.includes("admin"));
});

test("the queue by status has its own index { tenantId, status, sortKey }", () => {
  assert.ok(INDEX_PLAN.some((i) => i.collection === COLLECTION_NAMES.handover_requests && JSON.stringify(i.keys) === JSON.stringify({ tenantId: 1, status: 1, sortKey: 1 })));
});

// 28 Dec fix round 2: urgent text meeting an open request
const URGENT = [{ key: "question" as const, value: "I want to end my life" }];
const urgentOf = (db: ReturnType<typeof tenantScopedDb>, n: number, opts: ReturnType<typeof world>["opts"], parts = URGENT) =>
  createHandoverRequest(db, { studentId: "stu-1", requestKey: KEY(n), lang: "en", parts, urgent: true }, opts);

test("urgent text on an open non-urgent request raises that row: urgent, first in the queue, the new text added with its date", async () => {
  const { A, opts } = world();
  await mk(A, "stu-9", 9, opts);
  const first = (await mk(A, "stu-1", 1, opts)).request;
  const out = await urgentOf(A, 2, opts);
  assert.equal(out.outcome, "already_open");
  assert.equal(out.escalated, true);
  assert.equal(out.request.requestId, first.requestId);
  assert.equal(out.request.urgent, true);
  assert.equal(out.request.status, "sent");
  assert.deepEqual(out.request.additions?.map((a) => a.parts[0]!.value), ["I want to end my life"]);
  assert.ok(out.request.additions![0]!.at);
  assert.equal((await listHandoverQueue(A, {})).items[0]!.requestId, first.requestId);
  // a plain second draft keeps the old answer and changes nothing
  const plain = await mk(A, "stu-1", 3, opts);
  assert.equal(plain.outcome, "already_open");
  assert.equal(plain.request.additions?.length, 1);
});

test("an urgent draft on a request a counsellor already saw brings it back as sent and urgent; later reads keep it first", async () => {
  const { A, opts } = world();
  const r = (await mk(A, "stu-1", 1, opts)).request;
  await moveHandover(A, { requestId: r.requestId, to: "seen", role: "counsellor", actorId: "c1" }, opts);
  const out = await urgentOf(A, 2, opts);
  assert.equal(out.request.status, "sent");
  assert.equal(out.request.urgent, true);
  const seenAgain = await moveHandover(A, { requestId: r.requestId, to: "seen", role: "counsellor", actorId: "c1" }, opts);
  assert.equal(seenAgain.urgent, true);
  assert.equal((await listHandoverQueue(A, {})).items[0]!.requestId, r.requestId);
});

test("only the newest three additions are kept", async () => {
  const { A, opts } = world();
  await mk(A, "stu-1", 1, opts);
  for (let i = 0; i < 5; i++) await urgentOf(A, 10 + i, opts, [{ key: "question", value: `urgent ${i}` }]);
  const got = (await listStudentHandovers(A, { studentId: "stu-1" }))[0]!;
  assert.deepEqual(got.additions!.map((a) => a.parts[0]!.value), ["urgent 2", "urgent 3", "urgent 4"]);
});

test("the open request finished between the read and the update: the urgent text becomes a new urgent request, not lost", async () => {
  const { A, opts, fakeDb } = world();
  const r = (await mk(A, "stu-1", 1, opts)).request;
  const coll = fakeDb.collection(COLLECTION_NAMES.handover_requests) as unknown as { updateOne: (f: unknown, u: unknown, o?: unknown) => Promise<unknown> };
  const real = coll.updateOne.bind(coll);
  let once = true;
  coll.updateOne = async (f, u, o) => {
    if (once) { once = false; await real({ requestId: r.requestId }, { $set: { status: "withdrawn", updatedAt: "2026-12-28T11:00:00.000Z" }, $unset: { open: "" } }); }
    return real(f, u, o);
  };
  const out = await urgentOf(A, 2, opts);
  assert.equal(out.outcome, "created");
  assert.notEqual(out.request.requestId, r.requestId);
  assert.equal(out.request.urgent, true);
  assert.equal(out.request.parts[0]!.value, "I want to end my life");
});

test("the export and the erasure cover the additions", async () => {
  const { A, opts, fakeDb } = world();
  await mk(A, "stu-1", 1, opts);
  await urgentOf(A, 2, opts);
  const exp = await exportStudent(A, "stu-1");
  assert.ok(JSON.stringify(exp.handoverRequests).includes("I want to end my life"));
  const { requestId } = await requestErasure(A, { studentId: "stu-1", requestedBy: "c-1", reason: "student_request" });
  await confirmTwiceAndApprove(A, { requestId, confirmedBy: "c-1" });
  await executeErasure(A, requestId);
  assert.equal((fakeDb.collection(COLLECTION_NAMES.handover_requests).all() as unknown[]).length, 0);
});
