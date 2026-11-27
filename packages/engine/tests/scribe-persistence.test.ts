/**
 * T-016: scribe persistence prerequisites for T-008 (outcome-proven, B14). Every assertion reads
 * the fake collections back. "mongo" runs use the REAL LangGraph MongoDBSaver class
 * (createScribeCheckpointer) over the in-process fake db with every production unique index, so
 * checkpoints really land in scribe_checkpoints / scribe_checkpoint_writes.
 *
 *   - ISS-t-011-rev-5: a session row (with the thread id) is written BEFORE the first checkpoint, so a
 *     run that ends WITHOUT an interrupt is found by export and erased to zero residue.
 *   - ISS-t-007-rev-7: the approved summary is stored durably on the session row; export and
 *     erasure cover it.
 *   - ISS-t-007-rev-9: a claim is never written with an empty studentId.
 *   - ISS-t-007-rev-10: resumeScribe(null) recovery takes the claim's lease (D-014 claim doc), so two
 *     concurrent recoveries, or a recovery racing an in-flight winner, invoke the graph exactly once.
 */
import { test } from "node:test";
import { ProviderAuthorizationRefusedError } from "@vc/providers";
import assert from "node:assert/strict";
import {
  COLLECTION_NAMES,
  confirmErasure,
  ensureScribeSessionRow,
  executeErasure,
  exportStudent,
  FencedWriterDeadlineError,
  isStudentFenced,
  MINIMUM_FENCE_HOLD_MS,
  recordApprovedSessionSummary,
  releaseExpiredErasureFences,
  requestErasure,
  SessionRowMissingError,
  type ScribeResolutionDoc,
  type SessionDoc,
} from "@vc/db";
import { confirmTwiceAndApprove } from "@vc/db/testing";
import { readSessionTranscript, resolveCitationSpan } from "@vc/db";
import { resumeScribe, startScribe, writeApproved, type ScribeOutcome } from "../src/scribe/index.js";
import type { Fact } from "@vc/schemas";
import {
  baseInput,
  DEFAULT_SUMMARY,
  makeHarness,
  mockProvider,
  seedConsent,
  SESSION_ID,
  STUDENT_ID,
  type Harness,
} from "./scribe-fixtures.js";

type AnyDoc = { _id: string } & Record<string, unknown>;
const SAVERS = ["memory", "mongo"] as const;

function sessions(h: Harness) {
  return h.fakeDb.collection<SessionDoc & AnyDoc>(COLLECTION_NAMES.sessions);
}
function claims(h: Harness) {
  return h.fakeDb.collection<ScribeResolutionDoc & AnyDoc>(COLLECTION_NAMES.scribe_resolutions);
}
function checkpointDocs(h: Harness, threadId: string): number {
  return (
    h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_checkpoints).all().filter((d) => d.thread_id === threadId).length +
    h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.scribe_checkpoint_writes).all().filter((d) => d.thread_id === threadId).length
  );
}

/** Every doc in every engine collection (except the audit log) that mentions one of `needles`. */
function residue(h: Harness, needles: string[]): string[] {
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

async function erase(h: Harness) {
  const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmTwiceAndApprove(h.db, { requestId, confirmedBy: "admin-2" });
  return executeErasure(h.db, requestId, { fenceGraceMs: 0 });
}

/** Counts graph.invoke calls from now on (the unit ISS-t-007-rev-10 is about). */
function countInvokes(h: Harness): { count: () => number } {
  const real = h.graph.invoke.bind(h.graph);
  let n = 0;
  (h.graph as unknown as { invoke: unknown }).invoke = async (...args: Parameters<typeof real>) => {
    n += 1;
    return real(...args);
  };
  return { count: () => n };
}

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
}

// ---------------------------------------------------------------------------
// ISS-t-011-rev-5: session row before the first checkpoint
// ---------------------------------------------------------------------------

for (const saver of SAVERS) {
  test(`ISS-t-011-rev-5 [${saver}]: the session row (with its thread id) exists BEFORE the first checkpoint is written`, async () => {
    const h = makeHarness({ tenantId: "scribe-test", saver });
    const seenAtFirstPut: Array<SessionDoc | null> = [];
    const cp = h.checkpointer as unknown as { put: (...a: unknown[]) => Promise<unknown> };
    const realPut = cp.put.bind(cp);
    cp.put = async (...args: unknown[]) => {
      if (seenAtFirstPut.length === 0) seenAtFirstPut.push(await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` }));
      return realPut(...args);
    };
    const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-order" });
    assert.equal(outcome.kind, "awaiting_approval");
    assert.equal(seenAtFirstPut.length, 1, "the checkpointer was called");
    const row = seenAtFirstPut[0];
    assert.ok(row, "a session row must exist before the first checkpoint");
    assert.equal(row.studentId, STUDENT_ID);
    assert.equal(row.sessionId, SESSION_ID);
    assert.deepEqual(row.scribeThreadIds, ["thread-order"]);
  });
}

for (const [label, harness] of [
  ["consent refused", () => makeHarness({ tenantId: "scribe-test", saver: "mongo", consent: false })],
  ["crisis escalated", () => makeHarness({ tenantId: "scribe-test", saver: "mongo" })],
] as const) {
  test(`ISS-t-011-rev-5 [mongo, ${label}]: a run that ends WITHOUT an interrupt is exported and erased to zero residue (checkpoints included)`, async () => {
    const h = harness();
    const threadId = "thread-no-interrupt"; // deliberately NOT scribeThreadId(sessionId)
    const input =
      label === "crisis escalated"
        ? baseInput({
            turns: [
              { turnId: "t1", speaker: "student", lang: "en", text: "I want to kill myself.", translatedText: "I want to kill myself.", ts: 1 },
            ],
          })
        : baseInput();
    const outcome = await startScribe(h.graph, input, { threadId });
    assert.equal(outcome.kind, "done", "the run ended without an interrupt");
    const exported = await exportStudent(h.db, STUDENT_ID);
    if (label === "consent refused") {
      assert.equal(outcome.kind === "done" && outcome.result.status, "refused");
      assert.equal(h.provider.calls.length, 0);
      assert.equal(checkpointDocs(h, threadId), 0);
      assert.equal(exported.checkpoints.threads.includes(threadId), false);
      assert.equal(exported.sessions.length, 0);
      assert.equal(exported.transcripts.length, 0);
      assert.equal(exported.facts.length, 0);
      assert.equal(exported.edges.length, 0);
    } else {
      assert.ok(checkpointDocs(h, threadId) > 0, "the real MongoDBSaver wrote checkpoints for the thread");
      assert.ok(exported.checkpoints.threads.includes(threadId), "export finds the thread through the session row");
      assert.equal(exported.checkpoints.checkpointDocs + exported.checkpoints.writeDocs, checkpointDocs(h, threadId), "export counts every checkpoint doc of the thread");
      assert.equal(exported.sessions.length, 1);
    }
    const erased = await erase(h);
    assert.equal(erased.status, "completed");
    assert.deepEqual(residue(h, [STUDENT_ID, SESSION_ID, threadId]), [], "zero residue after erasure");
    assert.equal(checkpointDocs(h, threadId), 0);
  });
}

test("ISS-t-011-rev-5: a second run of the same session on a NEW thread adds that thread to the row (both erased)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-a" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-b" });
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.deepEqual(row?.scribeThreadIds, ["thread-a", "thread-b"]);
  assert.equal(sessions(h).size(), 1, "one row per session");
  await erase(h);
  assert.deepEqual(residue(h, [STUDENT_ID, SESSION_ID, "thread-a", "thread-b"]), []);
});

test("ISS-t-011-rev-5 hostile: a sessionId already owned by ANOTHER student is refused before any checkpoint (no hijack of the row)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  sessions(h).seed({ _id: `scribe-test:${SESSION_ID}`, tenantId: "scribe-test", sessionId: SESSION_ID, studentId: "student-other" } as SessionDoc & AnyDoc);
  await assert.rejects(startScribe(h.graph, baseInput(), { threadId: "thread-hijack" }), (err: unknown) => (err as { code?: number }).code === 11000);
  assert.equal(checkpointDocs(h, "thread-hijack"), 0, "no checkpoint written");
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.equal(row?.studentId, "student-other", "the other student's row is untouched");
  assert.equal(row?.scribeThreadIds, undefined);
});

// ---------------------------------------------------------------------------
// ISS-t-007-rev-7: durable approved summary
// ---------------------------------------------------------------------------

for (const saver of SAVERS) {
  test(`ISS-t-007-rev-7 [${saver}]: approve stores the approved summary on the session row; export carries it; erasure removes it`, async () => {
    const h = makeHarness({ tenantId: "scribe-test", saver });
    await startScribe(h.graph, baseInput(), { threadId: "thread-sum" });
    const before = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
    assert.equal(before?.summary, undefined, "B3: no summary stored before approval");
    const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-sum" });
    assert.equal(outcome.kind === "done" && outcome.result.status, "written");
    const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
    assert.equal(row?.summary, DEFAULT_SUMMARY);
    assert.equal(typeof row?.summaryApprovedAt, "string");
    const exported = await exportStudent(h.db, STUDENT_ID);
    assert.equal(exported.sessions[0]?.summary, DEFAULT_SUMMARY, "export carries the approved summary");
    await erase(h);
    assert.deepEqual(residue(h, [STUDENT_ID, SESSION_ID, "Canada"]), []);
  });
}

test("ISS-t-007-rev-7: reject stores NO summary (B3: only an approved summary is durable)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-rej" });
  await resumeScribe(h.graph, { action: "reject", reason: "wrong student" }, { threadId: "thread-rej" });
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.ok(row, "the row exists (written at start)");
  assert.equal(row.summary, undefined);
  assert.equal(row.summaryApprovedAt, undefined);
});

test("ISS-t-007-rev-7: a withheld (script-like) summary is stored as withheld, never as text", async () => {
  const h = makeHarness({
    tenantId: "scribe-test",
    saver: "mongo",
    provider: mockProvider({ "session-summary": { summary: "Tell the student that Canada is the best option." } }),
  });
  const started = await startScribe(h.graph, baseInput(), { threadId: "thread-withheld" });
  assert.equal(started.kind, "awaiting_approval");
  if (started.kind !== "awaiting_approval") return;
  assert.ok(started.request.summaryWithheldReason, "the fixture really produces a withheld summary");
  await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-withheld" });
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.equal(row?.summary, started.request.summary);
  assert.equal(row?.summaryWithheldReason, started.request.summaryWithheldReason);
  assert.ok(!JSON.stringify(row).includes("Canada is the best option"), "the withheld text is never stored");
});

// ---------------------------------------------------------------------------
// ISS-t-007-rev-9: no empty studentId claim
// ---------------------------------------------------------------------------

for (const missing of [undefined, "", "  "] as const) {
  test(`ISS-t-007-rev-9: a paused thread whose state has studentId=${JSON.stringify(missing)} -> resume throws and writes NO claim`, async () => {
    const h = makeHarness({ tenantId: "scribe-test" });
    await startScribe(h.graph, baseInput(), { threadId: "thread-nostudent" });
    const realGetState = h.graph.getState.bind(h.graph);
    (h.graph as unknown as { getState: unknown }).getState = async (...args: Parameters<typeof realGetState>) => {
      const snap = await realGetState(...args);
      return { ...snap, values: { ...(snap.values as object), studentId: missing } };
    };
    const invokes = countInvokes(h);
    await assert.rejects(resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-nostudent" }), /studentId/);
    assert.equal(claims(h).size(), 0, "no claim (an empty-studentId claim would be invisible to erasure)");
    assert.equal(invokes.count(), 0);
    assert.equal(h.facts.size(), 0);
  });
}

// ---------------------------------------------------------------------------
// ISS-t-007-rev-10: recovery takes the claim's lease
// ---------------------------------------------------------------------------

/** Pauses a thread at the interrupt, then takes a claim whose invoke "crashes" (claim, no decision). */
async function crashAfterClaim(h: Harness, threadId: string) {
  await startScribe(h.graph, baseInput(), { threadId });
  const real = h.graph.invoke.bind(h.graph);
  (h.graph as unknown as { invoke: unknown }).invoke = async () => {
    (h.graph as unknown as { invoke: unknown }).invoke = real;
    throw new Error("simulated crash between the claim and the graph invoke");
  };
  await assert.rejects(resumeScribe(h.graph, { action: "approve" }, { threadId }), /simulated crash/);
  assert.equal(claims(h).size(), 1);
}

function kinds(outcomes: ScribeOutcome[]): string[] {
  return outcomes.map((o) => (o.kind === "done" ? `done:${o.result.status}` : o.kind)).sort();
}

for (const saver of SAVERS) {
  test(`ISS-t-007-rev-10 [${saver}]: two CONCURRENT recoveries after a crash-after-claim -> exactly one graph.invoke; the other is in_progress`, async () => {
    const h = makeHarness({ tenantId: "scribe-test", saver });
    await crashAfterClaim(h, "thread-rec-a");
    const invokes = countInvokes(h);
    const outcomes = await Promise.all([
      resumeScribe(h.graph, null, { threadId: "thread-rec-a" }),
      resumeScribe(h.graph, null, { threadId: "thread-rec-a" }),
    ]);
    assert.equal(invokes.count(), 1, "exactly one graph.invoke across both recoveries");
    assert.deepEqual(kinds(outcomes), ["done:written", "in_progress"]);
    assert.equal(h.openFacts().length, 2);
    assert.equal(h.facts.size(), 2, "no double write");
    const claim = await claims(h).findOne({ _id: "scribe-test:thread-rec-a" });
    assert.equal(claim?.lease, undefined, "the winner released its lease");
  });

  test(`ISS-t-007-rev-10 [${saver}]: two CONCURRENT recoveries of a crashed write (decision recorded) -> exactly one graph.invoke`, async () => {
    const h = makeHarness({ tenantId: "scribe-test", saver });
    const threadId = "thread-rec-b";
    await startScribe(h.graph, baseInput(), { threadId });
    const realUpdate = h.edges.updateOne.bind(h.edges);
    let crashes = 1;
    h.edges.updateOne = (async (...args: Parameters<typeof realUpdate>) => {
      if (crashes-- > 0) throw new Error("simulated crash inside the write node");
      return realUpdate(...args);
    }) as typeof h.edges.updateOne;
    await assert.rejects(resumeScribe(h.graph, { action: "approve" }, { threadId }), /simulated crash/);
    const invokes = countInvokes(h);
    const outcomes = await Promise.all([resumeScribe(h.graph, null, { threadId }), resumeScribe(h.graph, null, { threadId })]);
    assert.equal(invokes.count(), 1);
    assert.deepEqual(kinds(outcomes), ["done:written", "in_progress"]);
    assert.equal(h.openFacts().length, 2);
  });
}

test("ISS-t-007-rev-10: a recovery while the WINNER's resume is still in flight -> in_progress, no second invoke", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "thread-rec-c";
  await startScribe(h.graph, baseInput(), { threadId });
  const g = gate();
  const reached = gate();
  const realInsert = h.facts.insertOne.bind(h.facts);
  h.facts.insertOne = async (doc) => {
    reached.open();
    await g.opened;
    return realInsert(doc);
  };
  const invokes = countInvokes(h);
  const winner = resumeScribe(h.graph, { action: "approve" }, { threadId });
  await reached.opened;
  const recovery = await resumeScribe(h.graph, null, { threadId });
  assert.equal(recovery.kind, "in_progress", "recovery must not run concurrently with the in-flight winner");
  g.open();
  const won = await winner;
  assert.equal(won.kind === "done" && won.result.status, "written");
  assert.equal(invokes.count(), 1, "only the winner invoked");
  assert.equal(h.facts.size(), 2);
});

test("ISS-t-007-rev-10: an EXPIRED lease (a crashed holder) does not block recovery", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await crashAfterClaim(h, "thread-rec-d");
  await claims(h).updateOne({ _id: "scribe-test:thread-rec-d" }, { $set: { lease: { token: "dead-process", expiresAt: "2000-01-01T00:00:00.000Z" } } });
  const invokes = countInvokes(h);
  const out = await resumeScribe(h.graph, null, { threadId: "thread-rec-d" });
  assert.equal(out.kind === "done" && out.result.status, "written");
  assert.equal(invokes.count(), 1);
});

test("ISS-t-007-rev-10: a LIVE lease held by another process blocks recovery (in_progress, no invoke, lease untouched)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await crashAfterClaim(h, "thread-rec-e");
  const live = { token: "other-process", expiresAt: new Date(Date.now() + 60_000).toISOString() };
  await claims(h).updateOne({ _id: "scribe-test:thread-rec-e" }, { $set: { lease: live } });
  const invokes = countInvokes(h);
  const out = await resumeScribe(h.graph, null, { threadId: "thread-rec-e" });
  assert.equal(out.kind, "in_progress");
  assert.equal(invokes.count(), 0);
  assert.deepEqual((await claims(h).findOne({ _id: "scribe-test:thread-rec-e" }))?.lease, live, "a loser never touches the holder's lease");
  assert.equal(h.facts.size(), 0);
});

test("ISS-t-011-rev-5 + D-015: a fence that appears DURING startScribe removes the session row THIS call created (zero residue, checkpoints included)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const realFindOne = h.consents.findOne.bind(h.consents);
  let fenced = false;
  h.consents.findOne = async (filter) => {
    if (!fenced) {
      fenced = true;
      const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
      await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
    }
    return realFindOne(filter);
  };
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-fenced-start" });
  assert.deepEqual(outcome, { kind: "fenced" });
  assert.equal(await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` }), null, "the row this call created is removed");
  assert.equal(checkpointDocs(h, "thread-fenced-start"), 0);
});

test("ISS-t-011-rev-5 + D-015: a fenced start does NOT delete a session row that already existed (the erasure purges it)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-first" });
  const realFindOne = h.consents.findOne.bind(h.consents);
  let fenced = false;
  h.consents.findOne = async (filter) => {
    if (!fenced) {
      fenced = true;
      const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
      await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
    }
    return realFindOne(filter);
  };
  const outcome = await startScribe(h.graph, baseInput(), { threadId: "thread-second" });
  assert.deepEqual(outcome, { kind: "fenced" });
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.ok(row, "a pre-existing row is left for the erasure (compensation removes only what this call created)");
  assert.ok(row.scribeThreadIds?.includes("thread-first"));
});

// ---------------------------------------------------------------------------
// ISS-t-016-c0-2: a student with TWO DISTINCT sessions (not just one session with two threads),
// each with their own scribe thread, end-to-end through erasure.
// ---------------------------------------------------------------------------

test("ISS-t-016-c0-2: a student with TWO DISTINCT sessions (each its own thread) is exported and erased to zero residue for BOTH", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const SESSION_2 = "session-synthetic-2";
  await startScribe(h.graph, baseInput(), { threadId: "thread-multi-a" });
  await startScribe(h.graph, baseInput({ sessionId: SESSION_2 }), { threadId: "thread-multi-b" });

  assert.equal(sessions(h).size(), 2, "two distinct session rows, not one row with two threads");
  const rowA = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  const rowB = await sessions(h).findOne({ _id: `scribe-test:${SESSION_2}` });
  assert.deepEqual(rowA?.scribeThreadIds, ["thread-multi-a"]);
  assert.deepEqual(rowB?.scribeThreadIds, ["thread-multi-b"]);

  const exported = await exportStudent(h.db, STUDENT_ID);
  assert.equal(exported.sessions.length, 2);
  // resolveSelectors also derives scribe:<sessionId> per session (unused here, since each run used
  // its own explicit threadId) alongside the actually-recorded threads; both real threads must
  // still be found through their OWN session's scribeThreadIds (ISS-t-016-c0-2's point: a second
  // DISTINCT session, not just a second thread on the same session).
  assert.ok(exported.checkpoints.threads.includes("thread-multi-a"));
  assert.ok(exported.checkpoints.threads.includes("thread-multi-b"));

  const erased = await erase(h);
  assert.equal(erased.status, "completed");
  assert.deepEqual(residue(h, [STUDENT_ID, SESSION_ID, SESSION_2, "thread-multi-a", "thread-multi-b"]), [], "zero residue across BOTH sessions");
});

// ---------------------------------------------------------------------------
// ISS-t-016-rev-1: recordApprovedSessionSummary is fence-aware, matching applyApprovedDiff's own
// pre-check/post-check. A fence landing BETWEEN the summary write and applyApprovedDiff must not
// leave the approved summary on the row until executeErasure eventually purges it.
// ---------------------------------------------------------------------------

test("ISS-t-016-rev-1: a fence that appears BETWEEN the summary write and applyApprovedDiff removes the summary too, IMMEDIATELY (not just facts/checkpoints, and not only once executeErasure runs)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-sum-fence" });

  const sessionsColl = sessions(h);
  const realUpdate = sessionsColl.updateOne.bind(sessionsColl);
  let fenced = false;
  (sessionsColl as unknown as { updateOne: typeof sessionsColl.updateOne }).updateOne = (async (
    filter: Parameters<typeof realUpdate>[0],
    update: Parameters<typeof realUpdate>[1],
    opts: Parameters<typeof realUpdate>[2],
  ) => {
    const res = await realUpdate(filter, update, opts);
    const set = (update as { $set?: { summary?: unknown } } | undefined)?.$set;
    if (!fenced && set && set.summary !== undefined) {
      fenced = true;
      const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
      await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
    }
    return res;
  }) as typeof sessionsColl.updateOne;

  const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-sum-fence" });
  assert.deepEqual(outcome, { kind: "fenced" });

  // IMMEDIATELY after the fenced outcome, BEFORE executeErasure runs: the summary fields this call
  // wrote must already be gone.
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.equal(row?.summary, undefined, "ISS-t-016-rev-1: the summary this call wrote must be compensated, not left for the purge");
  assert.equal(row?.summaryApprovedAt, undefined);
  assert.equal(row?.summaryWithheldReason, undefined);
  assert.equal(h.facts.size(), 0, "applyApprovedDiff never ran (its own pre-check, or this call's, refused first)");
});

// ---------------------------------------------------------------------------
// ISS-t-017-rev-1: recordApprovedSessionSummary's OWN pre/post-check can only see a fence that
// exists by the time ITS post-check runs. A fence confirmed strictly AFTER that — during the
// applyApprovedDiff call right after it — is invisible to either write taken alone; writeApproved
// (nodes.ts) must close that window itself.
// ---------------------------------------------------------------------------

test("ISS-t-017-rev-1: a fence that appears DURING applyApprovedDiff (after recordApprovedSessionSummary's own post-check already ran clean) also removes the summary, IMMEDIATELY (not just facts/edges, and not only once executeErasure runs)", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-sum-fence-2" });

  // Intercept applyApprovedDiff's FIRST fact write. By construction this runs strictly after
  // recordApprovedSessionSummary has fully returned (writeApproved awaits it first) — including its
  // own post-check, which by then found no fence at all (the fence does not exist yet). Confirming
  // an erasure right here lands the fence exactly inside the window this issue is about: after the
  // summary write's own compensation already ran clean, before/during applyApprovedDiff.
  const realInsertOne = h.facts.insertOne.bind(h.facts);
  let fenced = false;
  (h.facts as unknown as { insertOne: typeof h.facts.insertOne }).insertOne = (async (
    doc: Parameters<typeof realInsertOne>[0],
    options?: Parameters<typeof realInsertOne>[1],
  ) => {
    if (!fenced) {
      fenced = true;
      const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
      await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
    }
    return realInsertOne(doc, options);
  }) as typeof h.facts.insertOne;

  const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-sum-fence-2" });
  assert.deepEqual(outcome, { kind: "fenced" });

  // IMMEDIATELY after the fenced outcome, BEFORE executeErasure runs: the summary
  // recordApprovedSessionSummary wrote (and whose OWN post-check found clean) must already be gone
  // too — undone by writeApproved, not left on the row for the eventual purge.
  const row = await sessions(h).findOne({ _id: `scribe-test:${SESSION_ID}` });
  assert.equal(row?.summary, undefined, "ISS-t-017-rev-1: the summary must be compensated by writeApproved, not left for the purge");
  assert.equal(row?.summaryApprovedAt, undefined);
  assert.equal(row?.summaryWithheldReason, undefined);
  assert.equal(h.facts.size(), 0, "applyApprovedDiff's own post-check compensated the facts it inserted, as before");
});

// ---------------------------------------------------------------------------
// ISS-t-017-c1-2: applyApprovedDiff can ALSO end FencedWriterDeadlineError instead of
// StudentFencedError — thrown only when its OWN post-check found the student NOT fenced at that
// exact instant. A fence confirmed strictly AFTER that read (but before writeApproved's catch runs)
// is invisible to applyApprovedDiff, so writeApproved must re-check the fence itself before deciding
// whether to compensate the summary.
// ---------------------------------------------------------------------------

/** A minimal, schema-valid Fact for a writeApproved decision.edits entry (facts.test.ts's own shape). */
function citedFact(overrides: Partial<Fact> = {}): Fact {
  return {
    key: "targetCountry",
    value: "Canada",
    source: { type: "transcript", quote: "I want to study in Canada", turnId: "t1" },
    confidence: 0.8,
    validFrom: "2026-09-25T00:00:00.000Z",
    purposeTags: ["counselling"],
    sensitivity: "low",
    ...overrides,
  };
}

/**
 * These two tests call `writeApproved` directly (not through startScribe/resumeScribe and its own
 * outer LangGraph invoke + invokeFenceAware deadline/AbortController), so the ONLY deadline racing
 * against the stalled write is applyApprovedDiff's own inner one — the exact mechanism ISS-t-017-c1-2
 * is about, isolated from the outer graph's competing timing.
 */
test("ISS-t-017-c1-2: an erasure confirmed strictly AFTER applyApprovedDiff's own post-check ran clean, surfacing as FencedWriterDeadlineError, still removes the summary IMMEDIATELY", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await ensureScribeSessionRow(h.db, { sessionId: "sess-c1-2-fenced", studentId: STUDENT_ID, threadId: "thread-c1-2-fenced" });

  // Stall applyApprovedDiff's first fact write so its own WriterDeadline (bound to the short
  // writerDeadlineExpiresAt below) actually expires — a genuine timeout, not a fence caught mid-write.
  let releaseInsert!: () => void;
  const insertGate = new Promise<void>((resolve) => (releaseInsert = resolve));
  const realInsertOne = h.facts.insertOne.bind(h.facts);
  (h.facts as unknown as { insertOne: typeof h.facts.insertOne }).insertOne = (async (
    doc: Parameters<typeof realInsertOne>[0],
    options?: Parameters<typeof realInsertOne>[1],
  ) => {
    await insertGate;
    return realInsertOne(doc, options);
  }) as typeof h.facts.insertOne;

  // Intercept the erasure-fence reads (isStudentFenced -> erasure_fences.findOne). In writeApproved's
  // own sequence, four such reads happen before applyApprovedDiff's OWN post-check returns:
  //   1. recordApprovedSessionSummary's pre-check
  //   2. recordApprovedSessionSummary's post-check
  //   3. applyApprovedDiff's pre-check
  //   4. applyApprovedDiff's post-check (compensateIfFenced, run after the deadline fires) — this
  //      MUST see "not fenced" (a genuine fence there throws StudentFencedError instead, a
  //      different, already-handled path).
  // On read #4, confirm a real erasure AFTER capturing its (not-fenced) result but BEFORE returning
  // it, so the fence document genuinely exists in the collection by the time writeApproved's own
  // re-check (read #5) runs — reproducing the checker's exact race deterministically, without
  // relying on wall-clock timing for the fence side of it.
  const fencesColl = h.fakeDb.collection(COLLECTION_NAMES.erasure_fences);
  const realFencesFindOne = fencesColl.findOne.bind(fencesColl);
  let fenceChecks = 0;
  (fencesColl as unknown as { findOne: typeof fencesColl.findOne }).findOne = (async (
    filter: Parameters<typeof realFencesFindOne>[0],
    options?: Parameters<typeof realFencesFindOne>[1],
  ) => {
    fenceChecks += 1;
    const result = await realFencesFindOne(filter, options);
    if (fenceChecks === 4) {
      const { requestId } = await requestErasure(h.db, { studentId: STUDENT_ID, requestedBy: "counsellor-7", reason: "student_request" });
      await confirmErasure(h.db, { requestId, confirmedBy: "admin-2" });
    }
    return result; // the ORIGINAL (pre-confirm) result: applyApprovedDiff's own post-check sees "not fenced"
  }) as typeof fencesColl.findOne;

  const rawInput = {
    sessionId: "sess-c1-2-fenced",
    studentId: STUDENT_ID,
    diff: { studentId: STUDENT_ID, summary: DEFAULT_SUMMARY, changes: [], citedFactIds: [] },
    decision: { approve: true, edits: [citedFact()] },
    summary: DEFAULT_SUMMARY,
  };

  const callPromise = writeApproved(rawInput, { db: h.db }, { writerDeadlineExpiresAt: Date.now() + 20 });
  callPromise.catch(() => undefined); // observed below; suppress a premature unhandledRejection warning
  await new Promise((resolve) => setTimeout(resolve, 60)); // let the 20ms deadline actually fire
  releaseInsert(); // let the stuck insert land afterwards (harmless; undone regardless)

  const err = await callPromise.catch((e: unknown) => e);
  assert.ok(err instanceof FencedWriterDeadlineError, `expected FencedWriterDeadlineError, got ${String(err)}`);
  assert.ok(fenceChecks >= 5, `expected at least 5 fence reads (4 pre-existing + writeApproved's own re-check), got ${fenceChecks}`);

  // IMMEDIATELY after the call rejects: the summary recordApprovedSessionSummary wrote (and whose
  // OWN post-check found clean) must already be gone too — undone by writeApproved's own re-check on
  // the FencedWriterDeadlineError, not left on the row for the eventual purge.
  const row = await sessions(h).findOne({ _id: "scribe-test:sess-c1-2-fenced" });
  assert.equal(row?.summary, undefined, "ISS-t-017-c1-2: the summary must be compensated on a FencedWriterDeadlineError too, when the student is genuinely fenced by the time writeApproved re-checks");
  assert.equal(row?.summaryApprovedAt, undefined);
  assert.equal(row?.summaryWithheldReason, undefined);
});

test("ISS-t-017-c1-2: an UNFENCED FencedWriterDeadlineError (a plain slow write) keeps the summary — legitimate, idempotent under D-012", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await ensureScribeSessionRow(h.db, { sessionId: "sess-c1-2-clean", studentId: STUDENT_ID, threadId: "thread-c1-2-clean" });

  // Stall applyApprovedDiff's first fact write past a short writer deadline; never confirm any
  // erasure. This is a plain slow write timing out — nothing to do with fencing.
  let releaseInsert!: () => void;
  const insertGate = new Promise<void>((resolve) => (releaseInsert = resolve));
  const realInsertOne = h.facts.insertOne.bind(h.facts);
  (h.facts as unknown as { insertOne: typeof h.facts.insertOne }).insertOne = (async (
    doc: Parameters<typeof realInsertOne>[0],
    options?: Parameters<typeof realInsertOne>[1],
  ) => {
    await insertGate;
    return realInsertOne(doc, options);
  }) as typeof h.facts.insertOne;

  const rawInput = {
    sessionId: "sess-c1-2-clean",
    studentId: STUDENT_ID,
    diff: { studentId: STUDENT_ID, summary: DEFAULT_SUMMARY, changes: [], citedFactIds: [] },
    decision: { approve: true, edits: [citedFact()] },
    summary: DEFAULT_SUMMARY,
  };

  const callPromise = writeApproved(rawInput, { db: h.db }, { writerDeadlineExpiresAt: Date.now() + 20 });
  callPromise.catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 60));
  releaseInsert();

  const err = await callPromise.catch((e: unknown) => e);
  assert.ok(err instanceof FencedWriterDeadlineError, `expected FencedWriterDeadlineError, got ${String(err)}`);

  const row = await sessions(h).findOne({ _id: "scribe-test:sess-c1-2-clean" });
  assert.equal(row?.summary, DEFAULT_SUMMARY, "an UNFENCED deadline error must leave the legitimately-written summary alone (D-012: the retry is idempotent)");
});

// ---------------------------------------------------------------------------
// ISS-120 (authority-guard-120-121): a writeApproved that captured the session row's incarnation
// before an erasure must not write facts or edges for the SAME-ID row recreated afterwards.
// D-016 bounds the real-clock window of such a late write (the 90 s fence hold); these tests use a
// SIMULATED now: the late write is gated in the driver, the fence hold is released with
// releaseExpiredErasureFences(now + hold) and no real clock is waited on. The guard is defense in
// depth behind D-016.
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
  const fence = h.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_fences).all()[0];
  assert.ok(fence, "the erasure left a fence to release");
  const released = await releaseExpiredErasureFences(h.db, new Date(Date.parse(fence.createdAt as string) + MINIMUM_FENCE_HOLD_MS + 1), 0);
  assert.ok(released >= 1, "the simulated clock released the fence");
  assert.equal(await isStudentFenced(h.db, STUDENT_ID), false);
}

test("ISS-120 A2: a held STALE writeApproved after erase + purge + release + regrant + same-ID recreate writes NO stale facts or edges, rejects, and leaves the winner's summary untouched (simulated now, D-016 bounds the real window)", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const sid = "sess-iss120-write";
  await ensureScribeSessionRow(h.db, { sessionId: sid, studentId: STUDENT_ID, threadId: "th-old" });
  const sessionsColl = sessions(h);
  const rowOf = () => sessionsColl.all().find((r) => r.sessionId === sid);
  // What the stale invocation captured when it started.
  const captured = rowOf()?.incarnation as string | undefined;

  const reached = gate();
  const hold = gate();
  const realUpdate = sessionsColl.updateOne.bind(sessionsColl);
  t.after(() => { hold.open(); sessionsColl.updateOne = realUpdate; });
  let held = false;
  (sessionsColl as unknown as { updateOne: typeof sessionsColl.updateOne }).updateOne = (async (
    filter: Parameters<typeof realUpdate>[0],
    update: Parameters<typeof realUpdate>[1],
    options: Parameters<typeof realUpdate>[2],
  ) => {
    if (!held && (update as { $set?: { summary?: unknown } }).$set?.summary === "STALE-SUMMARY") {
      held = true;
      reached.open();
      await hold.opened;
    }
    return realUpdate(filter, update, options);
  }) as typeof sessionsColl.updateOne;

  const raw = {
    sessionId: sid,
    studentId: STUDENT_ID,
    diff: { studentId: STUDENT_ID, summary: "STALE-SUMMARY", changes: [], citedFactIds: [] },
    decision: { approve: true, edits: [citedFact()] },
    summary: "STALE-SUMMARY",
  };
  const stale = writeApproved(raw, { db: h.db }, { sessionIncarnation: captured });
  const settled = stale.then(
    (v) => ({ ok: v }),
    (err: unknown) => ({ err }),
  );
  await reached.opened;

  await eraseAndRelease(h);
  assert.equal(rowOf(), undefined, "the erasure purged the session row");
  seedConsent(h.consents, { _id: `scribe-test:consent-${STUDENT_ID}`, tenantId: "scribe-test" } as never);
  await ensureScribeSessionRow(h.db, { sessionId: sid, studentId: STUDENT_ID, threadId: "th-new" });
  await recordApprovedSessionSummary(h.db, { sessionId: sid, studentId: STUDENT_ID, summary: "FRESH-WINNER-SUMMARY" });
  const winnerBefore = JSON.stringify(rowOf());

  hold.open();
  const result = await settled;
  assert.ok("err" in result, `the stale writer must not report success, got ${JSON.stringify(result).slice(0, 200)}`);
  assert.ok((result as { err: unknown }).err instanceof SessionRowMissingError, `rejected as a missing row, got ${String((result as { err: unknown }).err)}`);
  assert.equal(h.facts.size(), 0, "zero stale facts after the release");
  assert.equal(h.edges.size(), 0, "zero stale edges after the release");
  assert.equal(JSON.stringify(rowOf()), winnerBefore, "the winner's session row is byte-identical");
  assert.equal(rowOf()?.summary, "FRESH-WINNER-SUMMARY");
});

test("ISS-120 A2 graph: start -> approve holds the actual summary driver across verified purge/regrant; no stale leaves or winner damage", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "iss120-graph-driver";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const coll = sessions(h);
  const original = coll.updateOne.bind(coll);
  const reached = gate();
  const hold = gate();
  let held = false;
  coll.updateOne = (async (...args: Parameters<typeof original>) => {
    if (!held && (args[1] as { $set?: { summary?: unknown } }).$set?.summary === DEFAULT_SUMMARY) {
      held = true;
      reached.open();
      await hold.opened;
    }
    return original(...args);
  }) as typeof original;
  t.after(() => { hold.open(); coll.updateOne = original; });
  const running = resumeScribe(h.graph, { action: "approve" }, { threadId }).then(ok => ({ ok }), (err: unknown) => ({ err }));
  await Promise.race([reached.opened, running.then(() => { throw new Error("approval settled before the actual summary driver was held"); })]);
  await eraseAndRelease(h);
  seedConsent(h.consents, { _id: `scribe-test:consent-${STUDENT_ID}`, tenantId: "scribe-test" } as never);
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  await recordApprovedSessionSummary(h.db, { sessionId: SESSION_ID, studentId: STUDENT_ID, summary: "INDEPENDENT-GRAPH-WINNER" });
  const winner = JSON.stringify(coll.all());
  const checkpoint = await h.graph.getState({ configurable: { thread_id: threadId } });
  hold.open();
  const result = await running;
  assert.ok("err" in result || result.ok.kind === "fenced", "stale graph approval must refuse");
  if ("err" in result) assert.ok(result.err instanceof SessionRowMissingError || result.err instanceof ProviderAuthorizationRefusedError);
  assert.equal(h.facts.size(), 0, "no stale facts");
  assert.equal(h.edges.size(), 0, "no stale edges");
  assert.equal(claims(h).size(), 0, "no stale claim survives the purge");
  assert.equal(JSON.stringify(coll.all()), winner, "winner row is byte-identical");
  assert.deepEqual(await h.graph.getState({ configurable: { thread_id: threadId } }), checkpoint, "new thread checkpoint survives");
});

test("ISS-authority-guard-P2 graph: start -> approve holds the actual FACT driver (after the summary succeeded) across purge/release/regrant/same-ID recreate; the stale facts and edges are undone, the winner untouched", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "p2-graph-fact-driver";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const coll = sessions(h);
  const insert = h.facts.insertOne.bind(h.facts);
  const reached = gate();
  const hold = gate();
  let held = false;
  h.facts.insertOne = (async (...args: Parameters<typeof insert>) => {
    if (!held) {
      held = true;
      assert.equal(coll.all()[0]?.summary, DEFAULT_SUMMARY, "the summary write already succeeded: this is P2's window, not A2's");
      reached.open();
      await hold.opened;
    }
    return insert(...args);
  }) as typeof insert;
  t.after(() => { hold.open(); h.facts.insertOne = insert; });
  const running = resumeScribe(h.graph, { action: "approve" }, { threadId }).then(ok => ({ ok }), (err: unknown) => ({ err }));
  await Promise.race([reached.opened, running.then(() => { throw new Error("approval settled before the fact driver was held"); })]);
  await eraseAndRelease(h);
  seedConsent(h.consents, { _id: `scribe-test:consent-${STUDENT_ID}`, tenantId: "scribe-test" } as never);
  assert.equal((await startScribe(h.graph, baseInput(), { threadId: "p2-graph-winner" })).kind, "awaiting_approval");
  await recordApprovedSessionSummary(h.db, { sessionId: SESSION_ID, studentId: STUDENT_ID, summary: "INDEPENDENT-P2-WINNER" });
  const winner = JSON.stringify(coll.all());
  hold.open();
  const result = await running;
  // writeApproved re-checks the original authority after applyApprovedDiff's SessionIncarnationLostError and
  // throws that refusal first; with the incarnation expectation NOT passed this test fails on "no stale facts".
  assert.ok("err" in result && result.err instanceof ProviderAuthorizationRefusedError, "stale approval is refused, never written");
  assert.equal(h.facts.size(), 0, "no stale facts");
  assert.equal(h.edges.size(), 0, "no stale edges");
  assert.equal(JSON.stringify(coll.all()), winner, "winner row is byte-identical");
});

test("ISS-120 A4: normal start -> approve -> written stamps and keeps ONE incarnation; replay, recovery and a second approval do not trip the guard", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "thread-inc-normal";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const inc = sessions(h).all().find((r) => r.sessionId === SESSION_ID)?.incarnation;
  assert.equal(typeof inc, "string", "the scribe's start stamped an incarnation on the row it created");
  const done = await resumeScribe(h.graph, { action: "approve" }, { threadId });
  assert.equal(done.kind === "done" && done.result.status, "written");
  assert.equal(sessions(h).all().find((r) => r.sessionId === SESSION_ID)?.summary, DEFAULT_SUMMARY);
  assert.equal(h.openFacts().length, 2);
  // Idempotent replay and recovery on the same incarnation.
  const again = await resumeScribe(h.graph, { action: "approve" }, { threadId });
  assert.equal(again.kind, "already_resolved");
  const recovered = await resumeScribe(h.graph, null, { threadId });
  assert.equal(recovered.kind, "done");
  // A second scribe run on the same session (new thread) keeps the row's incarnation.
  assert.equal((await startScribe(h.graph, baseInput(), { threadId: "thread-inc-second" })).kind, "awaiting_approval");
  assert.equal(sessions(h).all().find((r) => r.sessionId === SESSION_ID)?.incarnation, inc);
});

test("ISS-120 A4 legacy: a session row written before the incarnation existed (no field) still flows start -> approve -> written (absent == absent)", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "thread-inc-legacy";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const unset = await sessions(h).updateOne({ sessionId: SESSION_ID }, { $unset: { incarnation: "" } });
  assert.equal(unset.matchedCount, 1);
  assert.equal(sessions(h).all().find((r) => r.sessionId === SESSION_ID)?.incarnation, undefined);
  const done = await resumeScribe(h.graph, { action: "approve" }, { threadId });
  assert.equal(done.kind === "done" && done.result.status, "written");
  assert.equal(sessions(h).all().find((r) => r.sessionId === SESSION_ID)?.summary, DEFAULT_SUMMARY);
});

// ---------------------------------------------------------------------------
// ISS-t-016-c0-1: the run lease's window (newLease, derived from the outer writerDeadlineMs) must
// bound the INNER write's own deadline too — a caller-shortened writerDeadlineMs must shorten the
// driver-level timeoutMS the write's own operations receive, not just the lease's window.
// ---------------------------------------------------------------------------

test("ISS-t-016-c0-1: recordApprovedSessionSummary's and applyApprovedDiff's own writes are bound to the SAME (short) outer writerDeadlineMs, not the package's full 60s default", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-bound" });

  const sessionsColl = sessions(h);
  const summaryTimeouts: number[] = [];
  const realSessionsUpdate = sessionsColl.updateOne.bind(sessionsColl);
  (sessionsColl as unknown as { updateOne: typeof sessionsColl.updateOne }).updateOne = (async (
    filter: Parameters<typeof realSessionsUpdate>[0],
    update: Parameters<typeof realSessionsUpdate>[1],
    options?: { timeoutMS?: number },
  ) => {
    const set = (update as { $set?: { summary?: unknown } } | undefined)?.$set;
    if (set && set.summary !== undefined && options?.timeoutMS !== undefined) summaryTimeouts.push(options.timeoutMS);
    return realSessionsUpdate(filter, update, options as Parameters<typeof realSessionsUpdate>[2]);
  }) as typeof sessionsColl.updateOne;

  const factTimeouts: number[] = [];
  const realFactsInsert = h.facts.insertOne.bind(h.facts);
  (h.facts as unknown as { insertOne: typeof h.facts.insertOne }).insertOne = (async (
    doc: Parameters<typeof realFactsInsert>[0],
    options?: { timeoutMS?: number },
  ) => {
    if (options?.timeoutMS !== undefined) factTimeouts.push(options.timeoutMS);
    return realFactsInsert(doc, options as Parameters<typeof realFactsInsert>[1]);
  }) as typeof h.facts.insertOne;

  const SHORT_MS = 200; // well below FENCED_WRITER_DEADLINE_MS (60_000) but a legal (0, 60_000] value
  const outcome = await resumeScribe(h.graph, { action: "approve" }, { threadId: "thread-bound", writerDeadlineMs: SHORT_MS });
  assert.equal(outcome.kind === "done" && outcome.result.status, "written");

  assert.ok(summaryTimeouts.length > 0, "the summary write carried an explicit timeoutMS at all");
  assert.ok(factTimeouts.length > 0, "the fact insert carried an explicit timeoutMS at all");
  for (const t of [...summaryTimeouts, ...factTimeouts]) {
    assert.ok(
      t <= SHORT_MS,
      `ISS-t-016-c0-1: every inner write's timeoutMS must be bound to the outer writerDeadlineMs (${SHORT_MS}ms), got ${t}ms — ` +
        `a value close to 60000 means the inner write is STILL using the package default, independent of the outer deadline`,
    );
  }
});

// ---------------------------------------------------------------------------
// T-024 / ISS-t-013r-c0-3 (D-020 "puri chat bhi save rehegi"): startScribe persists the full chat
// verbatim, the counsellor reads it back, and every citation the scribe proposes points at a span
// inside the PERSISTED transcript (not only inside the transient graph input).
// ---------------------------------------------------------------------------

test("ISS-t-013r-c0-3: startScribe persists every input turn verbatim, and every proposed fact's citation resolves to a span in the stored chat", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const input = baseInput();
  const outcome = await startScribe(h.graph, input, { threadId: "thread-transcript-1" });
  assert.equal(outcome.kind, "awaiting_approval");
  const stored = await readSessionTranscript(h.db, { studentId: STUDENT_ID, sessionId: SESSION_ID });
  assert.deepEqual(
    stored.map((t) => ({ turnId: t.turnId, speaker: t.speaker, lang: t.lang, text: t.text, translatedText: t.translatedText, ts: t.ts })),
    input.turns,
    "the full chat, verbatim and in order",
  );
  if (outcome.kind !== "awaiting_approval") return;
  assert.ok(outcome.request.facts.length >= 2, "the default fixture proposes facts");
  for (const fact of outcome.request.facts) {
    assert.equal(fact.source.type, "transcript");
    const span = resolveCitationSpan(stored, { turnId: fact.source.turnId!, quote: fact.source.quote });
    assert.ok(span, `citation of ${fact.key} must resolve inside the persisted transcript`);
    const doc = stored.find((t) => t.turnId === fact.source.turnId)!;
    assert.equal(doc[span!.field].slice(span!.start, span!.end).toLowerCase(), fact.source.quote.toLowerCase());
  }
});

test("ISS-t-013r-c0-3: a second scribe run over the same session adds only NEW turns and never rewrites the first record; the export carries them all", async () => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  await startScribe(h.graph, baseInput(), { threadId: "thread-transcript-2a" });
  const more = baseInput();
  more.turns = [
    ...more.turns.map((t) => (t.turnId === "t1" ? { ...t, text: "REWRITTEN" } : t)),
    { turnId: "t4", speaker: "student", lang: "en", text: "I also like Germany.", translatedText: "I also like Germany.", ts: 4 },
  ];
  await startScribe(h.graph, more, { threadId: "thread-transcript-2b" });
  const stored = await readSessionTranscript(h.db, { studentId: STUDENT_ID, sessionId: SESSION_ID });
  assert.deepEqual(stored.map((t) => t.turnId), ["t1", "t2", "t3", "t4"]);
  assert.equal(stored[0]!.text, baseInput().turns[0]!.text, "the first recorded text stands");
  const bundle = await exportStudent(h.db, STUDENT_ID);
  assert.deepEqual(bundle.transcripts.map((t) => [t.turnId, t.text]), stored.map((t) => [t.turnId, t.text]));
});


test("ISS-120 A2: graph consent loss after summary success and a refused fact driver undoes its own summary without an active fence", { timeout: 10000 }, async (t) => {
  const h = makeHarness({ tenantId: "scribe-test", saver: "mongo" });
  const threadId = "iss120-summary-compensation";
  assert.equal((await startScribe(h.graph, baseInput(), { threadId })).kind, "awaiting_approval");
  const coll = sessions(h);
  const original = coll.updateOne.bind(coll);
  let revoked = false;
  let refusedDriver = false;
  const insert = h.facts.insertOne.bind(h.facts);
  h.facts.insertOne = async () => { refusedDriver = true; throw new Error("controlled fact-driver refusal"); };
  t.after(() => { h.facts.insertOne = insert; });
  coll.updateOne = (async (...args: Parameters<typeof original>) => {
    const result = await original(...args);
    if (!revoked && (args[1] as { $set?: { summary?: unknown } }).$set?.summary === DEFAULT_SUMMARY) {
      revoked = true;
      await h.consents.deleteMany({ studentId: STUDENT_ID });
    }
    return result;
  }) as typeof original;
  t.after(() => { coll.updateOne = original; });
  await assert.rejects(resumeScribe(h.graph, { action: "approve" }, { threadId }), ProviderAuthorizationRefusedError);
  assert.equal(refusedDriver, true, "the controlled fact driver refused before any fact landed");
  assert.equal(revoked, true, "authority loss occurred after the real summary write");
  assert.equal(await isStudentFenced(h.db, STUDENT_ID), false);
  assert.equal(coll.all()[0]?.summary, undefined, "owned summary compensated despite absent fence");
  assert.equal(coll.all()[0]?.summaryApprovedAt, undefined);
  assert.equal(h.facts.size() + h.edges.size(), 0);
});
