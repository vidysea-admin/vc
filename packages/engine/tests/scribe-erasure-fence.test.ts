/**
 * T-011 cycle 2 / D-015: the scribe's start and resume honour the erasure fence.
 *   - fenced BEFORE the call -> refused with outcome `fenced`, before anything is written;
 *   - fenced DURING the call -> everything the call wrote for the thread is removed again
 *     (checkpoints, checkpoint writes, the claim it created; facts + edges by applyApprovedDiff's
 *     own post-write compensation) and the outcome is `fenced`.
 * Outcome-proven: every assertion scans every fake collection and the MemorySaver itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTION_NAMES,
  confirmErasure,
  executeErasure,
  FENCED_WRITER_DEADLINE_MS,
  FENCE_POSTCHECK_TIMEOUT_MS,
  FencedWriterDeadlineError,
  isStudentFenced,
  MINIMUM_FENCE_HOLD_MS,
  releaseExpiredErasureFences,
  requestErasure,
} from "@vc/db";
import { ensureScribeSessionRow, recordSessionTranscript } from "@vc/db";
import { ProviderAuthorizationRefusedError } from "@vc/providers";
import { confirmTwiceAndApprove } from "@vc/db/testing";
import { inspectScribe, resumeScribe, startScribe } from "../src/scribe/index.js";
import { baseInput, makeHarness, seedConsent, SESSION_ID, STUDENT_ID, type Harness } from "./scribe-fixtures.js";

type AnyDoc = { _id: string } & Record<string, unknown>;

async function fence(h: Harness, studentId = STUDENT_ID): Promise<string> {
  const { requestId } = await requestErasure(h.db, { studentId, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
  return requestId;
}

/** Every doc in every engine collection (except the audit log) that mentions one of `needles`. */
function residue(h: Harness, needles: string[] = [STUDENT_ID, SESSION_ID]): string[] {
  const hits: string[] = [];
  for (const name of Object.values(COLLECTION_NAMES)) {
    if (name === COLLECTION_NAMES.erasure_requests) continue;
    for (const doc of h.fakeDb.collection<AnyDoc>(name).all()) {
      const json = JSON.stringify(doc);
      if (needles.some((n) => json.includes(n))) hits.push(`${name}:${doc._id}`);
    }
  }
  return hits;
}

/** True if the MemorySaver holds any checkpoint or pending write for `threadId`. */
function threadStored(h: Harness, threadId: string): boolean {
  const saver = h.checkpointer as unknown as { storage: Record<string, unknown>; writes: Record<string, unknown> };
  return saver.storage[threadId] !== undefined || Object.keys(saver.writes).some((k) => k.includes(threadId));
}

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
}

test("D-015: startScribe for a FENCED student is refused with outcome `fenced` before any node runs (no provider call, no checkpoint, no write)", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  await fence(h);
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-f1" });
  assert.deepEqual(outcome, { kind: "fenced" });
  assert.equal(h.provider.calls.length, 0);
  assert.equal(threadStored(h, "thread-f1"), false, "no checkpoint written");
  assert.equal(h.facts.size() + h.edges.size(), 0);
});

test("D-015: a fence that appears DURING startScribe -> the run's checkpoints are removed and the outcome is `fenced`", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const realFindOne = h.consents.findOne.bind(h.consents);
  let fencedMidRun = false;
  h.consents.findOne = async (filter) => {
    // requireConsent's own fence check has already passed; the erasure is confirmed right now.
    if (!fencedMidRun) {
      fencedMidRun = true;
      await fence(h);
    }
    return realFindOne(filter);
  };
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-f2" });
  assert.ok(fencedMidRun);
  assert.deepEqual(outcome, { kind: "fenced" });
  assert.equal(threadStored(h, "thread-f2"), false, "the thread's checkpoints and writes were removed");
});

test("D-015: resumeScribe for a FENCED student is refused BEFORE claiming (no claim insert attempted, the thread left as it was)", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const started = await startScribe(h.graph, baseInput(), { threadId: "thread-f3" });
  assert.equal(started.kind, "awaiting_approval");
  await fence(h);
  const claims = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions);
  const realInsert = claims.insertOne.bind(claims);
  let claimInserts = 0;
  claims.insertOne = async (doc) => {
    claimInserts += 1;
    return realInsert(doc);
  };
  const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-f3" });
  assert.deepEqual(outcome, { kind: "fenced" });
  assert.equal(claimInserts, 0, "a fenced resume must not even claim");
  assert.equal(h.facts.size() + h.edges.size(), 0);
  assert.equal(threadStored(h, "thread-f3"), true, "a refused resume touches nothing (the erasure purges the thread)");
});

test("D-015 H4b with the REAL scribe: a resume racing the erasure (released inside scribe_resolutions.countDocuments) -> `fenced`, zero residue anywhere, erasure verified", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const threadId = "thread-f4";
  const started = await startScribe(h.graph, baseInput(), { threadId });
  assert.equal(started.kind, "awaiting_approval");

  // Pause the resume inside applyApprovedDiff, after its pre-check and after the claim, before any fact write.
  const g = gate();
  const reached = gate();
  const realInsert = h.facts.insertOne.bind(h.facts);
  h.facts.insertOne = async (doc) => {
    reached.open();
    await g.opened;
    return realInsert(doc);
  };
  const resuming = resumeScribe(h.graph, { action: "approve" }, { threadId });
  await reached.opened;
  // T-029: first confirmation (the fence), second confirmation and approval, then the purge below.
  const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmTwiceAndApprove(h.db, { requestId, confirmedBy: "admin-2" });

  const claims = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions);
  const realCount = claims.countDocuments.bind(claims);
  let raced = false;
  let resumeOutcome: unknown = null;
  let lateWritesSeen = 0;
  const realEdgesDelete = h.edges.deleteMany.bind(h.edges);
  claims.countDocuments = async (filter) => {
    const n = await realCount(filter);
    if (!raced) {
      raced = true;
      h.edges.deleteMany = async (f) => {
        lateWritesSeen = Math.max(lateWritesSeen, h.facts.size() + h.edges.size());
        return realEdgesDelete(f);
      };
      g.open();
      resumeOutcome = await resuming;
      h.edges.deleteMany = realEdgesDelete;
    }
    return n;
  };
  // Grace 0: this test pins the D-016 technical hold (the 24h re-enrolment grace is T-029's own test).
  const erased = await executeErasure(h.db, requestId, { fenceGraceMs: 0 });
  assert.ok(raced, "the resume really completed during the erasure's read-back");
  assert.ok(lateWritesSeen > 0, "the resume's facts/edges really landed mid read-back before being compensated");
  assert.deepEqual(resumeOutcome, { kind: "fenced" });
  assert.equal(erased.receipt.verified, true);
  assert.deepEqual(residue(h), [], "no fact, edge, claim or consent of the student survives");
  assert.equal(threadStored(h, threadId), false, "the thread's checkpoints and writes are gone");
  // D-016: the fence is held until createdAt + MINIMUM_FENCE_HOLD_MS, then swept.
  assert.equal(await isStudentFenced(h.db, STUDENT_ID), true, "the fence is held after completion (minimum hold)");
  const [f] = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_fences).all();
  const holdEnd = Date.parse(f!.createdAt as string) + MINIMUM_FENCE_HOLD_MS;
  assert.equal(await releaseExpiredErasureFences(h.db, new Date(holdEnd)), 1);
  assert.equal(await isStudentFenced(h.db, STUDENT_ID), false, "released after the hold");
});

test("D-015: ANOTHER student's scribe runs normally while this student is fenced", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  await fence(h);
  const other = "student-synthetic-2";
  seedConsent(h.consents, { _id: `scribe-test:consent-${other}`, tenantId: "scribe-test", studentId: other } as never);
  const input = baseInput({ studentId: other, sessionId: "session-synthetic-2" });
  const started = await startScribe(h.graph, input, { threadId: "thread-f5" });
  assert.equal(started.kind, "awaiting_approval");
  const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-f5" });
  assert.equal(outcome.kind, "done");
  if (outcome.kind !== "done") return;
  assert.equal(outcome.result.status, "written");
  assert.equal(h.openFacts().filter((f) => f.studentId === other).length, 2);
});

// ---------------------------------------------------------------------------
// Cycle 3 — D-016: the scribe's invoke runs under the writer deadline; its post-check always runs.
// ---------------------------------------------------------------------------

test("D-016 (ISS-t-011-c2-rev-5, kept by design): resumeScribe on an ALREADY-RESOLVED thread returns `fenced`, not `already_resolved`, while a fence is up (no student state is disclosed during an erasure)", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const threadId = "thread-f6";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const done = await resumeScribe(h.graph, { action: "approve" }, { threadId });
  assert.equal(done.kind, "done");
  // Unfenced, a second response is already_resolved...
  assert.equal((await resumeScribe(h.graph, { action: "reject", reason: "x" }, { threadId })).kind, "already_resolved");
  // ...but while an erasure is in progress the answer is `fenced`, with no decision echoed back.
  await fence(h);
  const outcome = await resumeScribe(h.graph, { action: "reject", reason: "x" }, { threadId });
  assert.deepEqual(outcome, { kind: "fenced" });
});

test("D-016 deadline: a startScribe whose run exceeds the writer deadline is ABORTED; its post-check still runs and, fenced meanwhile, removes the thread -> `fenced`", { timeout: 5000 }, async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const g = gate();
  const realFindOne = h.consents.findOne.bind(h.consents);
  let hung = false;
  h.consents.findOne = async (filter) => {
    if (!hung) {
      hung = true;
      await fence(h); // the erasure is confirmed while this run is stuck
      await g.opened; // a stuck node: only the deadline ends the run
    }
    return realFindOne(filter);
  };
  const started = Date.now();
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-d1", writerDeadlineMs: 50 });
  assert.ok(hung);
  assert.ok(Date.now() - started < 2000, "ended by the deadline, not by the stuck node");
  assert.deepEqual(outcome, { kind: "fenced" });
  g.open();
  await new Promise((r) => setTimeout(r, 50)); // let the aborted run settle; its late re-check runs
  assert.equal(threadStored(h, "thread-d1"), false, "the thread's checkpoints are gone, also after the stuck node settled");
  assert.equal(h.provider.calls.length, 0, "the aborted run never reached the provider");
});

for (const postcheck of ["unreadable", "held"] as const) {
  test(`T047 D016 initial consent expiry: ${postcheck} final fence is bounded and never starts personal work`, { timeout: 15_000 }, async () => {
    const h = makeHarness({ tenantId: "scribe-test" });
    const consentGate = gate();
    const fenceGate = gate();
    let consentEntered = false;
    let postcheckEntered = false;
    const realConsent = h.consents.findOne.bind(h.consents);
    h.consents.findOne = async (...args) => {
      consentEntered = true;
      await consentGate.opened;
      return realConsent(...args);
    };
    const fences = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_fences);
    const realFence = fences.findOne.bind(fences);
    fences.findOne = async (...args) => {
      if ((args[1] as { timeoutMS?: number } | undefined)?.timeoutMS === FENCE_POSTCHECK_TIMEOUT_MS) {
        postcheckEntered = true;
        if (postcheck === "unreadable") throw new Error("synthetic private fence failure");
        await fenceGate.opened;
      }
      return realFence(...args);
    };
    const started = Date.now();
    assert.deepEqual(await startScribe(h.graph, baseInput(), { threadId: `t047-${postcheck}`, writerDeadlineMs: 50 }), { kind: "fenced" });
    assert.equal(consentEntered, true);
    assert.equal(postcheckEntered, true);
    assert.ok(Date.now() - started < FENCE_POSTCHECK_TIMEOUT_MS + 2000);
    consentGate.open();
    fenceGate.open();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(h.provider.calls.length, 0);
    assert.equal(threadStored(h, `t047-${postcheck}`), false);
    for (const name of [COLLECTION_NAMES.sessions, COLLECTION_NAMES.session_transcripts, COLLECTION_NAMES.facts, COLLECTION_NAMES.edges]) {
      assert.deepEqual(h.fakeDb.collection<AnyDoc>(name).all(), []);
    }
  });
}
test("D-016 deadline: an UNFENCED run that exceeds the deadline throws FencedWriterDeadlineError and is aborted (no later node runs); a deadline above FENCED_WRITER_DEADLINE_MS is refused", { timeout: 5000 }, async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  const g = gate();
  const realFindOne = h.consents.findOne.bind(h.consents);
  let hung = false;
  h.consents.findOne = async (filter) => {
    if (!hung) {
      hung = true;
      await g.opened;
    }
    return realFindOne(filter);
  };
  const err = await startScribe(h.graph, baseInput(), { threadId: "thread-d2", writerDeadlineMs: 50 }).catch((e: unknown) => e);
  assert.ok(err instanceof FencedWriterDeadlineError, `expected FencedWriterDeadlineError, got ${String(err)}`);
  g.open();
  await err.settled;
  assert.equal(h.provider.calls.length, 0, "aborted: extract_facts never ran after the stuck consent node");
  await assert.rejects(
    startScribe(h.graph, baseInput(), { threadId: "thread-d3", writerDeadlineMs: FENCED_WRITER_DEADLINE_MS + 1 }),
    RangeError,
  );
});

test("ISS-t-013r-c0-3: a fence that appears DURING startScribe removes the transcript turns THIS call created, and keeps turns an earlier run recorded", async () => {
  const h = makeHarness({ tenantId: "scribe-test" });
  // An earlier run already recorded t1 (e.g. a first pass over the start of the chat).
  const earlier = baseInput().turns[0]!;
  await recordSessionTranscript(h.db, { sessionId: SESSION_ID, studentId: STUDENT_ID, turns: [earlier] });
  const realFindOne = h.consents.findOne.bind(h.consents);
  let fencedMidRun = false;
  h.consents.findOne = async (filter) => {
    if (!fencedMidRun) {
      fencedMidRun = true;
      await fence(h);
    }
    return realFindOne(filter);
  };
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-f-transcript" });
  assert.ok(fencedMidRun);
  assert.deepEqual(outcome, { kind: "fenced" });
  const left = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.session_transcripts).all().map((d) => d._id);
  assert.deepEqual(left, [`scribe-test:${SESSION_ID}:t1`], "t2/t3 (created by the fenced call) are gone; the earlier t1 is not this call's to delete");
});

// ---------------------------------------------------------------------------
// ISS-121 (authority-guard-120-121): an outcome read from a STALE snapshot must not be returned
// after an erasure + regrant. The run's authority (consent and the profile snapshot) is re-read at
// the end and survives a purge + regrant unchanged, so only the session row's incarnation, captured
// when the invocation started, can tell the new life from the old.
// D-016 bounds the real-clock window of this race (the 90 s fence hold); these tests use a
// SIMULATED now (the final getState is gated, the fence hold is released with
// releaseExpiredErasureFences(createdAt + hold)) and wait on no real clock. Defense in depth.
// ---------------------------------------------------------------------------

async function eraseAndRelease(h: Harness): Promise<void> {
  const oldThreads = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all()
    .filter(row => row.studentId === STUDENT_ID).flatMap(row => row.scribeThreadIds as string[] ?? []);
  const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "requester", reason: "student_request" });
  await confirmTwiceAndApprove(h.db, { requestId, confirmedBy: "confirmer" });
  const outcome = await executeErasure(h.db, requestId, { fenceGraceMs: 0 });
  assert.equal(outcome.status, "completed");
  assert.equal(outcome.receipt.verified, true, "actual purge verified its receipt");
  assert.equal(outcome.receipt.totalRemaining, 0);
  for (const threadId of oldThreads) {
    assert.equal(await h.checkpointer.getTuple({ configurable: { thread_id: threadId } }), undefined, "old persisted checkpoint is absent before regrant");
  }
  for (const name of [COLLECTION_NAMES.sessions, COLLECTION_NAMES.facts, COLLECTION_NAMES.edges,
    COLLECTION_NAMES.consents, COLLECTION_NAMES.session_transcripts, COLLECTION_NAMES.scribe_resolutions]) {
    assert.equal(h.fakeDb.collection<AnyDoc>(name).all().filter(row => row.studentId === STUDENT_ID).length, 0, `${name}: no old student residue before regrant`);
  }
  const fenceDoc = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_fences).all()[0];
  assert.ok(fenceDoc, "the erasure left a fence to release");
  const released = await releaseExpiredErasureFences(h.db, new Date(Date.parse(fenceDoc.createdAt as string) + MINIMUM_FENCE_HOLD_MS + 1), 0);
  assert.ok(released >= 1, "the simulated clock released the fence");
  assert.equal(await isStudentFenced(h.db, STUDENT_ID), false, "unfenced again: only the incarnation can tell the lives apart");
}

function regrant(h: Harness): void {
  seedConsent(h.consents, { _id: `scribe-test:consent-${STUDENT_ID}`, tenantId: "scribe-test" } as never);
}

type Settled = { ok: { kind: string; request?: unknown } } | { err: unknown };

function assertNotAwaiting(settled: Settled): void {
  if ("ok" in settled) {
    assert.equal(settled.ok.kind, "fenced", `a stale outcome must be fenced or refused, got ${JSON.stringify(settled.ok).slice(0, 200)}`);
    assert.deepEqual(settled.ok, { kind: "fenced" }, "no private summary, facts, decision or request is returned");
    return;
  }
  assert.ok(settled.err instanceof ProviderAuthorizationRefusedError, `refused, got ${String(settled.err)}`);
}

/** Holds the FIRST getState of `h.graph` after it has read its snapshot (the "final getState" of the invocation). */
function holdFirstGetState(h: Harness, heldRead = 1) {
  const realGetState = h.graph.getState.bind(h.graph);
  const reached = gate();
  const hold = gate();
  let reads = 0;
  (h.graph as unknown as { getState: typeof h.graph.getState }).getState = (async (...args: Parameters<typeof realGetState>) => {
    const snapshot = await realGetState(...args);
    if (++reads === heldRead) {
      reached.open();
      await hold.opened;
    }
    return snapshot;
  }) as typeof h.graph.getState;
  return { reached: reached.opened, release: hold.open, restore: () => ((h.graph as unknown as { getState: typeof h.graph.getState }).getState = realGetState as typeof h.graph.getState) };
}

test("ISS-121 A3: a startScribe whose FINAL getState is held across erase + release + regrant (session row purged) does not return awaiting_approval and discloses no summary or facts", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const held = holdFirstGetState(h);
  t.after(() => { held.release(); held.restore(); });
  const running = startScribe(h.graph, baseInput(), { threadId: "thread-iss121-a" });
  const settled: Promise<Settled> = running.then((ok) => ({ ok }), (err: unknown) => ({ err }));
  await held.reached;
  await eraseAndRelease(h);
  regrant(h);
  held.release();
  assertNotAwaiting(await settled);
  assert.equal(h.facts.size() + h.edges.size(), 0, "nothing was written for the stale run");
});

test("ISS-121 A3: the same race when the SAME session id and thread id were recreated by a newer run (row exists again: only its incarnation differs) is fenced or refused", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const held = holdFirstGetState(h);
  t.after(() => { held.release(); held.restore(); });
  const threadId = "thread-iss121-b";
  const running = startScribe(h.graph, baseInput(), { threadId });
  const settled: Promise<Settled> = running.then((ok) => ({ ok }), (err: unknown) => ({ err }));
  await held.reached;
  const sessionRows = () => h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all().filter((r) => r.sessionId === SESSION_ID);
  const oldIncarnation = sessionRows()[0]?.incarnation;
  await eraseAndRelease(h);
  regrant(h);
  // scribeThreadId(sessionId) is deterministic, so the recreated row carries the SAME thread id.
  await ensureScribeSessionRow(h.db, { sessionId: SESSION_ID, studentId: STUDENT_ID, threadId });
  assert.equal(sessionRows().length, 1, "the row exists again");
  assert.equal(typeof oldIncarnation, "string");
  assert.equal(typeof sessionRows()[0]?.incarnation, "string");
  assert.notEqual(sessionRows()[0]?.incarnation, oldIncarnation, "a different incarnation");
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const winner = JSON.stringify(sessionRows());
  const checkpoint = await h.graph.getState({ configurable: { thread_id: threadId } });
  held.release();
  assertNotAwaiting(await settled);
  assert.equal(JSON.stringify(sessionRows()), winner, "new row survives stale publication refusal");
  assert.deepEqual(await h.graph.getState({ configurable: { thread_id: threadId } }), checkpoint, "new checkpoint survives");
  assert.equal(h.facts.size() + h.edges.size(), 0);
});

test("ISS-121 A3: a resumeScribe whose first getState is held across erase + release + regrant + a newer run on the same thread is refused BEFORE it claims or writes", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "thread-iss121-c";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const held = holdFirstGetState(h);
  t.after(() => { held.release(); held.restore(); });
  const running = resumeScribe(h.graph, { action: "approve" }, { threadId });
  const settled: Promise<Settled> = running.then((ok) => ({ ok }), (err: unknown) => ({ err }));
  await held.reached;
  await eraseAndRelease(h);
  regrant(h);
  // A newer run recreates the same session on the same thread and is itself awaiting approval.
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const winnerRow = JSON.stringify(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all());
  const winnerState = await h.graph.getState({ configurable: { thread_id: threadId } });
  held.release();
  const outcome = await settled;
  assertNotAwaiting(outcome);
  assert.equal(JSON.stringify(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all()), winnerRow);
  assert.deepEqual(await h.graph.getState({ configurable: { thread_id: threadId } }), winnerState);
  assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(), 0, "the stale resume claimed nothing");
  assert.equal(h.facts.size() + h.edges.size(), 0, "the stale resume wrote nothing");
});

test("ISS-121 A4: inspectScribe, a normal resume and an already-resolved thread are unchanged on one incarnation (no false positive)", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "thread-iss121-d";
  const started = await startScribe(h.graph, baseInput(), { threadId });
  assert.equal(started.kind, "awaiting_approval");
  assert.equal((await inspectScribe(h.graph, threadId)).kind, "awaiting_approval");
  const done = await resumeScribe(h.graph, { action: "approve" }, { threadId });
  assert.equal(done.kind, "done");
  assert.equal((await inspectScribe(h.graph, threadId)).kind, "done");
  assert.equal((await resumeScribe(h.graph, { action: "approve" }, { threadId })).kind, "already_resolved");
});

// Every operation captures before the first checkpoint read, including completed replay.
for (const operation of ["recover", "recover-under-lease", "duplicate-winner", "inspect-pending", "inspect-completed", "already-resolved"] as const) {
  test(`ISS-121 A3 ${operation}: held first state read rejects original authority after actual purge/regrant and preserves the new row/checkpoint`, { timeout: 10000 }, async (t) => {
    const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
    const threadId = `iss121-${operation}`;
    assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
    if (operation === "already-resolved" || operation === "inspect-completed") {
      assert.equal((await resumeScribe(h.graph, { action: "approve" }, { threadId })).kind, "done");
    }
    if (operation === "recover-under-lease" || operation === "duplicate-winner") {
      const invoke = h.graph.invoke.bind(h.graph);
      h.graph.invoke = (async () => { throw new Error("ISS121 crash after claim"); }) as typeof invoke;
      t.after(() => { h.graph.invoke = invoke; });
      await assert.rejects(resumeScribe(h.graph, { action: "approve" }, { threadId }), /ISS121 crash after claim/);
      h.graph.invoke = invoke;
      assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(), 1);
    }
    const held = holdFirstGetState(h, operation === "recover-under-lease" || operation === "duplicate-winner" ? 2 : 1);
    t.after(() => { held.release(); held.restore(); });
    const call = operation.startsWith("inspect") ? inspectScribe(h.graph, threadId)
      : resumeScribe(h.graph, operation.startsWith("recover") ? null : { action: "approve" }, { threadId });
    const settled: Promise<Settled> = call.then(ok => ({ ok }), (err: unknown) => ({ err }));
    await Promise.race([held.reached, settled.then(() => { throw new Error("settled before held checkpoint read"); })]);
    await eraseAndRelease(h);
    regrant(h);
    assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
    const winner = JSON.stringify(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all());
    const checkpoint = await h.graph.getState({ configurable: { thread_id: threadId } });
    held.release();
    assertNotAwaiting(await settled);
    assert.equal(JSON.stringify(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions).all()), winner);
    assert.deepEqual(await h.graph.getState({ configurable: { thread_id: threadId } }), checkpoint);
    assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(), 0);
    assert.equal(h.facts.size() + h.edges.size(), 0, "no stale claim/fact/edge writes");
  });
}

for (const operation of ["start", "resume", "inspect"] as const) {
  test(`ISS-121 A3 ${operation}: unreadable row identity refuses rather than omitting expectation or becoming legacy`, { timeout: 10000 }, async (t) => {
    const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
    const threadId = `iss121-unreadable-${operation}`;
    if (operation !== "start") await startScribe(h.graph, baseInput(), { threadId });
    const coll = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.sessions);
    const original = coll.findOne.bind(coll);
    let reads = 0;
    coll.findOne = async () => { reads++; throw new Error("identity lookup unavailable"); };
    t.after(() => { coll.findOne = original; });
    const call = operation === "start" ? startScribe(h.graph, baseInput(), { threadId })
      : operation === "inspect" ? inspectScribe(h.graph, threadId)
      : resumeScribe(h.graph, { action: "approve" }, { threadId });
    await assert.rejects(call, ProviderAuthorizationRefusedError);
    assert.ok(reads > 0, "unreadable lookup was reached");
    assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(), 0);
    assert.equal(h.facts.size() + h.edges.size(), 0);
  });
}

test("ISS-121 A4: concurrent calls on one graph keep their own row identities through outer reads", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const held = holdFirstGetState(h);
  t.after(() => { held.release(); held.restore(); });
  const first = startScribe(h.graph, baseInput(), { threadId: "concurrent-original" });
  const settled = first.then(ok => ({ ok }), (err: unknown) => ({ err }));
  await held.reached;
  const other = await startScribe(h.graph, { ...baseInput(), sessionId: "concurrent-other-session" }, { threadId: "concurrent-other" });
  assert.equal(other.kind, "awaiting_approval");
  held.release();
  const result = await settled;
  assert.ok("ok" in result);
  assert.equal(result.ok.kind, "awaiting_approval");
});


for (const field of ["studentId", "sessionId", "thread_id"] as const) {
  for (const operation of ["resume", "inspect"] as const) {
    test(`ISS-121 A3 ${operation}: a returned checkpoint with the wrong ${field} cannot borrow captured row authority`, { timeout: 10000 }, async (t) => {
      const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
      const threadId = `binding-${field}-${operation}`;
      assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
      const real = h.graph.getState.bind(h.graph);
      h.graph.getState = (async (...args: Parameters<typeof real>) => {
        const state = await real(...args);
        return field === "thread_id"
          ? { ...state, config: { ...state.config, configurable: { ...state.config.configurable, thread_id: "different-thread" } } }
          : { ...state, values: { ...state.values, [field]: "different-subject" } };
      }) as typeof real;
      t.after(() => { h.graph.getState = real; });
      const call = operation === "inspect" ? inspectScribe(h.graph, threadId) : resumeScribe(h.graph, { action: "approve" }, { threadId });
      await assert.rejects(call, ProviderAuthorizationRefusedError);
      assert.equal(h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_resolutions).size(), 0);
      assert.equal(h.facts.size() + h.edges.size(), 0);
    });
  }
}
