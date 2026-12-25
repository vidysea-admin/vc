/**
 * P1 U8 (D-093 4A/6A, contract B24, spec A6/A19/A23): the authenticated student chat store.
 *
 * New file, on purpose: no module owned a chat thread. recordSessionTranscript (facts.ts) is the COUNSELLING session transcript
 * (verbatim, per D-020, behind a consent row); this is the student's own self-serve chat (redacted, per D-093 6A), with its own
 * collections so the two retention rules never mix.
 *
 *   chat_threads  one marker per thread: ids, times and `textStored`. No text. An under-18 student without a guardian-consent
 *                 signal gets `textStored:false` and NO chat_turns rows at all (D-093 4A).
 *   chat_turns    the (already redacted) turns, user and assistant, text and voice in ONE history (A19). `_id` is
 *                 `${threadId}:${turnId}:u|a`. The user row doubles as the idempotency claim for the exchange.
 *   student_usage per student per month counters (text turns, voice ms); the quota source for A23.
 *
 * Rules every function here follows:
 *   - The Db MUST be tenant-scoped (tenantScopedDb): an unscoped Db throws TenantScopeError. Tenancy is not a parameter.
 *   - Redaction happens in the caller (@vc/schemas redactPii); this store never sees or stores a raw name, phone or email.
 *   - Every write is a fence-aware writer (D-015/D-016): pre-check, bounded deadline, post-check that undoes exactly what the
 *     call created if the student was fenced meanwhile. A student under erasure gets nothing written.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Collection, Db } from "mongodb";
import { COLLECTION_NAMES } from "./collections.js";
import {
  FencedWriterDeadlineError,
  StudentFencedError,
  WriterDeadline,
  assertStudentNotFenced,
  compensateIfFenced,
} from "./erasure.js";
import { TenantScopeError, tenantIdOf } from "./tenant.js";

export interface ChatThreadDoc {
  _id: string;
  threadId: string;
  studentId: string;
  createdAt: string;
  lastActivityAt: string;
  /** false once any turn of this thread was answered without storing its text (D-093 4A). */
  textStored: boolean;
  /** unified-history (unit E): the VC person this thread belongs to, set by stampChatHistoryWithPerson once the student's two site accounts are linked. */
  vcPersonId?: string;
  quest?: { role: "greeter" | "ikigai" | "cadence" | "coach" | "decide"; island: "hub" | "dashboard" | "help" | "know-yourself" | "career-selection" | "profile-building" | "university-selection" };
}

export type ChatChannel = "text" | "voice";

export interface ChatTurnDoc {
  _id: string;
  threadId: string;
  studentId: string;
  turnId: string;
  role: "user" | "assistant";
  channel: ChatChannel;
  /** Redacted text. */
  text: string;
  /** The exchange's timestamp: the assistant row carries its user row's `at`, so a pair sorts together. */
  at: string;
  order: 0 | 1;
  /** User row only: sha256 of the redacted request text; the idempotency check compares it. */
  requestHash?: string;
  /** User row only. */
  status?: "in_progress" | "done";
  /** User row only, while in_progress. */
  lease?: { token: string; expiresAt: string };
  /** Assistant row only: the full validated TurnResponse (message already redacted). */
  response?: Record<string, unknown>;
  /** New exchanges stay private until the owning attempt passes its final guard. */
  publication?: "pending" | "published" | "invalidated";
  publicationLease?: string;
  memorySnapshot?: { revision: string; policy: string };
  completedAt?: string;
  /**
   * P1 U10 (A9b): assistant row of a VOICE turn only. The post-hoc audit findings for that spoken answer, stored with the thread
   * so they are exported and erased with it. `detail` is a figure for an uncited number and absent otherwise (never a name).
   */
  voiceAudit?: Array<{ reason: string; detail?: string; at: string }>;
  /** D-177: set to "guest" on a row copied in from the student's earlier signed-out chat (appendGuestTurns). */
  source?: "guest";
  /** unified-history (unit E): the VC person this turn belongs to (see ChatThreadDoc.vcPersonId). */
  vcPersonId?: string;
}

export interface StudentUsageDoc {
  _id: string;
  studentId: string;
  month: string;
  textTurns: number;
  voiceMs: number;
}

export class ChatThreadNotFoundError extends Error {
  constructor() {
    super("ChatThreadNotFoundError: no such thread for this student");
    this.name = "ChatThreadNotFoundError";
  }
}
/** The same turn id was sent again with different text, or the id belongs to someone else. */
export class ChatTurnConflictError extends Error {
  constructor() {
    super("ChatTurnConflictError: this turn id was already used for a different request");
    this.name = "ChatTurnConflictError";
  }
}
/** The caller no longer holds the turn's lease (it expired and another attempt took over). */
export class ChatTurnLeaseLostError extends Error {
  constructor() {
    super("ChatTurnLeaseLostError: this attempt no longer holds the turn");
    this.name = "ChatTurnLeaseLostError";
  }
}

/** How long a claimed turn stays exclusively owned by one attempt. Covers one model round trip with room to spare. */
export const CHAT_TURN_LEASE_MS = 90_000;

export function chatTurnDocId(threadId: string, turnId: string, role: "user" | "assistant"): string {
  return `${threadId}:${turnId}:${role === "user" ? "u" : "a"}`;
}

/**
 * Partner memory-policy change: mark every leased, still-pending user turn of the tenant as invalidated so a
 * prepared answer built under the old policy can never publish. CAS on the lease, so it only ever hides a turn;
 * an erased (purged) turn matches nothing. Explicit tenant selector: the caller owns the unscoped VC database.
 */
export async function invalidatePendingPublications(db: Db, tenantId: string): Promise<void> {
  const turns = db.collection(COLLECTION_NAMES.chat_turns);
  for await (const turn of turns.find({ tenantId, role: "user", publication: "pending", publicationLease: { $exists: true } })) {
    await turns.updateOne({ _id: turn._id, tenantId, publication: "pending", publicationLease: turn.publicationLease } as never, { $set: { publication: "invalidated" } });
  }
}

/** The UTC month key `YYYY-MM` the usage counters use. */
export function usageMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export function requireScopedDb(db: Db, caller: string): void {
  if (tenantIdOf(db) === undefined) throw new TenantScopeError(`${caller} needs a tenant-scoped Db`);
}

export function requireNonEmptyFields(fields: Record<string, unknown>, caller: string): void {
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v !== "string" || v.trim() === "") throw new Error(`${caller}: ${k} must be a non-empty string`);
  }
}

const threadsOf = (db: Db): Collection<ChatThreadDoc> => db.collection<ChatThreadDoc>(COLLECTION_NAMES.chat_threads);
const turnsOf = (db: Db): Collection<ChatTurnDoc> => db.collection<ChatTurnDoc>(COLLECTION_NAMES.chat_turns);
const usageOf = (db: Db): Collection<StudentUsageDoc> => db.collection<StudentUsageDoc>(COLLECTION_NAMES.student_usage);

export const isDuplicateKey = (err: unknown): boolean => typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;

/**
 * Runs one fence-aware write (D-015/D-016), mirroring applyApprovedDiff / recordApprovedSessionSummary: the deadline starts before
 * the fence pre-check; the post-check ALWAYS runs and, if the student got fenced, `undo` removes exactly what this call created.
 */
export async function fencedStudentWrite<T>(
  db: Db,
  studentId: string,
  work: (op: { timeoutMS: number }) => Promise<T>,
  undo: () => Promise<unknown>,
): Promise<T> {
  const deadline = new WriterDeadline();
  try {
    await deadline.run(assertStudentNotFenced(db, studentId, deadline.op()));
  } catch (err) {
    deadline.dispose();
    if (deadline.expired() && !(err instanceof StudentFencedError)) throw new FencedWriterDeadlineError(Promise.resolve(), { cause: err });
    throw err;
  }
  const running = work(deadline.op());
  let failure: { err: unknown } | null = null;
  let result: T | undefined;
  try {
    result = await deadline.run(running);
  } catch (err) {
    failure = { err };
  } finally {
    deadline.dispose();
  }
  const timedOut = failure !== null && deadline.expired();
  const settled: Promise<void> = timedOut
    ? running.then(() => undo(), () => undo()).then(() => undefined, () => undefined)
    : Promise.resolve();
  await compensateIfFenced(db, studentId, undo, { ...(failure ? { cause: failure.err } : {}), alwaysUndo: timedOut });
  if (timedOut) throw new FencedWriterDeadlineError(settled, { cause: failure!.err });
  if (failure) throw failure.err;
  return result as T;
}

export interface CreateChatThreadInput {
  studentId: string;
  /** false for an under-18 student without a guardian-consent signal: the thread is a text-free marker. */
  textStored: boolean;
  /** Optional caller-chosen id (tests); normally generated. */
  threadId?: string;
  quest?: ChatThreadDoc["quest"];
}

export async function createChatThread(db: Db, input: CreateChatThreadInput, options: { now?: Date } = {}): Promise<ChatThreadDoc> {
  requireScopedDb(db, "createChatThread");
  requireNonEmptyFields({ studentId: input.studentId }, "createChatThread");
  const threadId = input.threadId ?? randomUUID();
  requireNonEmptyFields({ threadId }, "createChatThread");
  const at = (options.now ?? new Date()).toISOString();
  const doc: ChatThreadDoc = { _id: threadId, threadId, studentId: input.studentId, createdAt: at, lastActivityAt: at, textStored: input.textStored, ...(input.quest ? { quest: input.quest } : {}) };
  await fencedStudentWrite(
    db,
    input.studentId,
    (op) => threadsOf(db).insertOne(doc as never, op),
    () => threadsOf(db).deleteMany({ _id: threadId, studentId: input.studentId } as never),
  );
  return doc;
}

export async function getChatThread(db: Db, input: { studentId: string; threadId: string }): Promise<ChatThreadDoc | null> {
  requireScopedDb(db, "getChatThread");
  requireNonEmptyFields(input, "getChatThread");
  return threadsOf(db).findOne({ _id: input.threadId, studentId: input.studentId } as never);
}

/** Flags a thread as having an unstored turn (the guardian-consent signal was missing for it). Idempotent. */
export async function markChatThreadTextNotStored(db: Db, input: { studentId: string; threadId: string }): Promise<void> {
  requireScopedDb(db, "markChatThreadTextNotStored");
  requireNonEmptyFields(input, "markChatThreadTextNotStored");
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await threadsOf(db).updateOne({ _id: input.threadId, studentId: input.studentId } as never, { $set: { textStored: false } }, op);
      if (res.matchedCount === 0) throw new ChatThreadNotFoundError();
      for await (const turn of turnsOf(db).find({ studentId: input.studentId, threadId: input.threadId, role: "user", publication: "pending", publicationLease: { $exists: true } } as never)) {
        await turnsOf(db).updateOne({ _id: turn._id, studentId: input.studentId, publication: "pending", publicationLease: turn.publicationLease } as never,
          { $set: { publication: "invalidated" } } as never, op);
      }
    },
    async () => undefined, // an idempotent flag on a row erasure purges; there is nothing created to undo
  );
}

/** A thread's stored turns in history order: exchange time, then turn id, user before assistant. Read-only. */
export async function listChatTurns(db: Db, input: { studentId: string; threadId: string; turnId?: string }): Promise<ChatTurnDoc[]> {
  requireScopedDb(db, "listChatTurns");
  requireNonEmptyFields(input, "listChatTurns");
  const {studentId, threadId, turnId} = input;
  // A retry needs one exchange, with the same publication rules as history.
  const docs = await turnsOf(db).find({
    studentId, threadId,
    ...(turnId === undefined ? {} : {
      turnId, _id: {$in: [chatTurnDocId(threadId,turnId,"user"), chatTurnDocId(threadId,turnId,"assistant")]},
    }),
  } as never).toArray();
  const published = new Map(docs.filter(r => r.role === "user" && r.status === "done" && (r.publication === undefined || r.publication === "published")).map(r => [r.turnId,r]));
  return docs.filter(r => r.role === "user" ? r.publication !== "invalidated"
    : r.publication === undefined ? r.channel === "voice" || published.has(r.turnId)
    : published.get(r.turnId)?.publicationLease === r.publicationLease && r.publicationLease !== undefined)
    .sort((x, y) => x.at.localeCompare(y.at) || x.turnId.localeCompare(y.turnId) || x.order - y.order);
}

export interface ClaimChatTurnInput {
  studentId: string;
  threadId: string;
  turnId: string;
  /** Redacted. */
  text: string;
  /** sha256 of the redacted text; a retry must carry the same one. */
  requestHash: string;
  channel: ChatChannel;
}

export type ClaimChatTurnResult =
  | { kind: "claimed"; leaseToken: string }
  | { kind: "replay"; response: Record<string, unknown>; memorySnapshot?: ChatTurnDoc["memorySnapshot"] }
  | { kind: "in_progress" };

/**
 * Claims one exchange for the caller (the idempotency step). First call: inserts the user row `in_progress` with a lease and
 * returns `claimed`. The same turn id again: `replay` once the exchange is done, `in_progress` while another attempt holds the
 * lease, and a takeover (new lease, `claimed`) once the lease has expired. Different text under the same turn id throws
 * ChatTurnConflictError. A thread that is not the student's throws ChatThreadNotFoundError.
 */
export async function claimChatTurn(
  db: Db,
  input: ClaimChatTurnInput,
  options: { now?: Date; leaseMs?: number } = {},
): Promise<ClaimChatTurnResult> {
  requireScopedDb(db, "claimChatTurn");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId, turnId: input.turnId, requestHash: input.requestHash }, "claimChatTurn");
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const leaseMs = options.leaseMs ?? CHAT_TURN_LEASE_MS;
  const lease = { token: randomUUID(), expiresAt: new Date(now.getTime() + leaseMs).toISOString() };
  const userId = chatTurnDocId(input.threadId, input.turnId, "user");
  const assistId = chatTurnDocId(input.threadId, input.turnId, "assistant");

  const thread = await getChatThread(db, { studentId: input.studentId, threadId: input.threadId });
  if (thread === null) throw new ChatThreadNotFoundError();
  if (!thread.textStored) throw new TypeError("ChatThreadTextNotStored");

  const created: string[] = [];
  const outcome = await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      let res: { upsertedCount?: number } | null = null;
      try {
        res = await turnsOf(db).updateOne(
          { _id: userId, studentId: input.studentId } as never,
          {
            $setOnInsert: {
              threadId: input.threadId,
              turnId: input.turnId,
              role: "user",
              channel: input.channel,
              text: input.text,
              at: nowIso,
              order: 0,
              requestHash: input.requestHash,
              status: "in_progress",
              publication: "pending",
              lease,
            },
          } as never,
          { upsert: true, ...op },
        );
      } catch (err) {
        if (!isDuplicateKey(err)) throw err; // 11000: the id exists for ANOTHER student, or a concurrent insert won; resolved below
      }
      if (res?.upsertedCount === 1) {
        created.push(userId);
        await threadsOf(db).updateOne({ _id: input.threadId, studentId: input.studentId } as never, { $set: { lastActivityAt: nowIso } }, op);
        return { kind: "claimed", leaseToken: lease.token } as ClaimChatTurnResult;
      }
      const existing = await turnsOf(db).findOne({ _id: userId, studentId: input.studentId } as never, op);
      if (existing === null || existing.requestHash !== input.requestHash) throw new ChatTurnConflictError();
      const stored = await turnsOf(db).findOne({ _id: assistId, studentId: input.studentId } as never, op);
      if (existing.status === "done" && (existing.publication === undefined || existing.publication === "published") && stored?.response && (stored.publication === undefined || stored.publicationLease === existing.publicationLease)) {
        return { kind: "replay", response: stored.response, ...(stored.memorySnapshot ? { memorySnapshot: stored.memorySnapshot } : {}) } as ClaimChatTurnResult;
      }
      if (existing.publication === "invalidated" ) throw new TypeError("ChatTurnMemoryChanged");
      if (existing.lease !== undefined && existing.lease.expiresAt >= nowIso) return { kind: "in_progress" } as ClaimChatTurnResult;
      if (existing.status === "done") throw new TypeError("ChatTurnMemoryChanged");
      const took = await turnsOf(db).updateOne(
        { _id: userId, studentId: input.studentId, status: "in_progress", "lease.expiresAt": { $lt: nowIso }, "lease.token": existing.lease?.token } as never,
        { $set: { lease, publication: "pending" } } as never,
        op,
      );
      if (took.matchedCount === 1 && stored && stored.publication !== "published") {
        await turnsOf(db).deleteMany({ _id: assistId, studentId: input.studentId,
          publication: stored.publication ?? { $exists: false },
          publicationLease: stored.publicationLease ?? { $exists: false } } as never, op);
      }
      return (took.matchedCount === 1 ? { kind: "claimed", leaseToken: lease.token } : { kind: "in_progress" }) as ClaimChatTurnResult;
    },
    () => (created.length === 0 ? Promise.resolve() : turnsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
  return outcome;
}

export interface CompleteChatTurnInput {
  studentId: string;
  threadId: string;
  turnId: string;
  leaseToken: string;
  channel: ChatChannel;
  /** Redacted assistant message. */
  assistantText: string;
  /** The validated TurnResponse (its message already redacted); replayed verbatim on a retry. */
  response: Record<string, unknown>;
  memorySnapshot?: ChatTurnDoc["memorySnapshot"];
}

/** Stores the answer and closes the exchange. Throws ChatTurnLeaseLostError if the caller's lease was taken over. */
export async function completeChatTurn(db: Db, input: CompleteChatTurnInput, options: { now?: Date; validatePublication?: () => Promise<boolean> } = {}): Promise<void> {
  requireScopedDb(db, "completeChatTurn");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId, turnId: input.turnId, leaseToken: input.leaseToken }, "completeChatTurn");
  const userId = chatTurnDocId(input.threadId, input.turnId, "user");
  const assistId = chatTurnDocId(input.threadId, input.turnId, "assistant");
  const user = await turnsOf(db).findOne({ _id: userId, studentId: input.studentId } as never);
  if (!user || user.status !== "in_progress" || user.lease?.token !== input.leaseToken) throw new ChatTurnLeaseLostError();
  const completedAt = (options.now ?? new Date()).toISOString();
  const created: string[] = [];
  const validate = async () => {
    const thread = await getChatThread(db, { studentId: input.studentId, threadId: input.threadId });
    if (!thread?.textStored) throw new TypeError("ChatThreadTextNotStored");
    if (options.validatePublication && !await options.validatePublication()) throw new TypeError("ChatTurnMemoryChanged");
  };
  try {
  await validate();
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await turnsOf(db).updateOne(
        { _id: assistId, studentId: input.studentId } as never,
        {
          $setOnInsert: {
            threadId: input.threadId,
            turnId: input.turnId,
            role: "assistant",
            channel: input.channel,
            text: input.assistantText,
            at: user.at,
            order: 1,
            response: input.response,
            completedAt,
            publication: "pending",
            publicationLease: input.leaseToken,
            ...(input.memorySnapshot ? { memorySnapshot: input.memorySnapshot } : {}),
          },
        } as never,
        { upsert: true, ...op },
      );
      if (res.upsertedCount === 1) created.push(assistId);
      else if (!await turnsOf(db).findOne({ _id: assistId, studentId: input.studentId, publication: "pending", publicationLease: input.leaseToken } as never, op)) {
        throw new ChatTurnLeaseLostError();
      }
      await validate();
      const flip = await turnsOf(db).updateOne(
        { _id: userId, studentId: input.studentId, status: "in_progress", publication: "pending", "lease.token": input.leaseToken } as never,
        { $set: { status: "done", publication: "pending", publicationLease: input.leaseToken } } as never,
        op,
      );
      if (flip.matchedCount === 0) throw new ChatTurnLeaseLostError();
    },
    () => (created.length === 0 ? Promise.resolve() : turnsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
  // Staging, erasure post-check and every asynchronous freshness check precede
  // release. Decisions and policy writers invalidate these exact pending leases
  // before completing; only this final user-row CAS certifies a delivered pair.
  await validate();
  if (input.memorySnapshot) {
    const revision = input.memorySnapshot.revision;
    // S13 fix A2: the marker upsert is a student write like any other, so it runs fenced. Erasure landing after the last freshness check but before this
    // upsert must not leave a `memory:<studentId>` row for an erased student: on a fence the marker is removed and the writer is refused (StudentFencedError).
    const markers = db.collection(COLLECTION_NAMES.student_usage);
    const markerId = "memory:" + input.studentId;
    const undoMarker = async () => {
      try { await assertStudentNotFenced(db, input.studentId); }
      catch (err) {
        if (!(err instanceof StudentFencedError)) throw err;
        await markers.deleteMany({ _id: markerId, studentId: input.studentId } as never);
      }
    };
    const marker = await fencedStudentWrite(db, input.studentId, (op) => markers.updateOne({
      _id: markerId, studentId: input.studentId,
      revision: revision || { $exists: false },
      $and: [
        { $or: [{ pendingDecisions: 0 }, { pendingDecisions: { $exists: false } }] },
        { $or: [{ pendingCompensations: 0 }, { pendingCompensations: { $exists: false } }] },
      ],
    } as never, { $inc: { publicationSequence: 1 }, $setOnInsert: { publicationOnly: true } } as never,
    { ...(revision === "" ? { upsert: true } : {}), ...op }).catch(err => { if (isDuplicateKey(err)) throw new TypeError("ChatTurnMemoryChanged"); throw err; }), undoMarker);
    if (marker.matchedCount !== 1 && marker.upsertedCount !== 1) throw new TypeError("ChatTurnMemoryChanged");
  }
  await validate();
  const released = await turnsOf(db).updateOne(
    { _id: userId, studentId: input.studentId, status: "done", publication: "pending", publicationLease: input.leaseToken, "lease.token": input.leaseToken } as never,
    { $set: { publication: "published" }, $unset: { lease: "" } } as never,
  );
  if (released.matchedCount !== 1) throw new TypeError("ChatTurnMemoryChanged");
  } catch (err) {
    // Only the staged assistant created by this attempt is disposable. An older
    // delivered exchange is never rewritten by a newer memory decision.
    await turnsOf(db).updateOne({ _id: userId, studentId: input.studentId, publication: "pending", publicationLease: input.leaseToken } as never,
      { $set: { publication: "invalidated" } } as never).catch(() => undefined);
    // An acknowledged error can still mean the final CAS committed. Invalidate
    // pending first, then read the exact certificate: either operation wins the
    // same user row. Never delete a committed exchange after an ambiguous write.
    const settled = await turnsOf(db).findOne({ _id: userId, studentId: input.studentId, publicationLease: input.leaseToken } as never).catch(() => null);
    if (settled?.publication === "published") return;
    if (settled?.publication === "invalidated") {
      await turnsOf(db).deleteMany({ _id: assistId, studentId: input.studentId, publicationLease: input.leaseToken } as never).catch(() => undefined);
      await turnsOf(db).deleteMany({ _id: userId, studentId: input.studentId, publication: "invalidated", publicationLease: input.leaseToken } as never).catch(() => undefined);
    }
    await abandonChatTurn(db, { studentId: input.studentId, threadId: input.threadId, turnId: input.turnId, leaseToken: input.leaseToken }).catch(() => undefined);
    throw err;
  }
}

/** Drops a claim whose turn failed (model error), so the student's retry runs again. Only the lease holder can. */
export async function abandonChatTurn(db: Db, input: { studentId: string; threadId: string; turnId: string; leaseToken: string }): Promise<void> {
  requireScopedDb(db, "abandonChatTurn");
  requireNonEmptyFields(input, "abandonChatTurn");
  const filter = {
    _id: chatTurnDocId(input.threadId, input.turnId, "user"),
    studentId: input.studentId,
    status: "in_progress",
    "lease.token": input.leaseToken,
  };
  const holder = await turnsOf(db).findOne(filter as never);
  if (!holder) return;
  await turnsOf(db).updateOne(filter as never, { $set: { publication: "invalidated" } } as never);
  await turnsOf(db).deleteMany({ _id: chatTurnDocId(input.threadId, input.turnId, "assistant"), studentId: input.studentId,
    publicationLease: input.leaseToken } as never);
  await turnsOf(db).deleteMany(filter as never);
}

export interface AppendVoiceTurnInput {
  studentId: string;
  threadId: string;
  /** Shared by the user row and the assistant row of one spoken exchange. */
  turnId: string;
  role: "user" | "assistant";
  /** Final transcript, ALREADY redacted by the caller (D-093 6A). Never called for an unconsented minor (D-093 4A). */
  text: string;
  /** ISO time of the exchange; the assistant row passes its user row's `at`, so a pair sorts together. */
  at: string;
}

/**
 * P1 U10 (A19): stores ONE side of a spoken (voice) exchange in the same thread as the text turns (`channel: "voice"`). Idempotent on
 * (thread, turn, role): a second call for the same side changes nothing. Fence-aware like every student write. Throws
 * ChatThreadNotFoundError when the thread is not the student's. The caller writes the user side when the final user transcript arrives
 * and the assistant side when the final assistant transcript arrives (a spoken answer may be cut off, so the sides are independent).
 */
export async function appendVoiceTurn(db: Db, input: AppendVoiceTurnInput): Promise<void> {
  requireScopedDb(db, "appendVoiceTurn");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId, turnId: input.turnId, at: input.at }, "appendVoiceTurn");
  if (input.role !== "user" && input.role !== "assistant") throw new Error("appendVoiceTurn: role must be user or assistant");
  if (typeof input.text !== "string") throw new Error("appendVoiceTurn: text must be a string");
  if (Number.isNaN(Date.parse(input.at))) throw new Error("appendVoiceTurn: at must be an ISO time");
  const thread = await getChatThread(db, { studentId: input.studentId, threadId: input.threadId });
  if (thread === null) throw new ChatThreadNotFoundError();
  if (!thread.textStored) throw new TypeError("ChatThreadTextNotStored");
  const _id = chatTurnDocId(input.threadId, input.turnId, input.role);
  const created: string[] = [];
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await turnsOf(db).updateOne(
        { _id, studentId: input.studentId } as never,
        {
          $setOnInsert: {
            threadId: input.threadId,
            turnId: input.turnId,
            role: input.role,
            channel: "voice",
            text: input.text,
            at: input.at,
            order: input.role === "user" ? 0 : 1,
            status: "done",
            completedAt: input.at,
          },
        } as never,
        { upsert: true, ...op },
      );
      if (res.upsertedCount === 1) {
        created.push(_id);
        await threadsOf(db).updateOne({ _id: input.threadId, studentId: input.studentId } as never, { $set: { lastActivityAt: input.at } }, op);
      }
    },
    () => (created.length === 0 ? Promise.resolve() : turnsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
}

export interface AppendGuestTurnsInput {
  studentId: string;
  threadId: string;
  /** In order. `turnId` is shared by the question row and the answer row; `q` and `a` are ALREADY redacted by the caller (D-093 6A). */
  turns: Array<{ turnId: string; q: string; a: string; at: string; response: Record<string, unknown> }>;
}

/**
 * D-177: copies a guest's earlier signed-out exchanges into the student's thread as ordinary completed text turns marked `source: "guest"`
 * (the question row is `done`, the answer row carries the stored response). Idempotent on (thread, turn, role), fence-aware, and refuses a thread
 * that is not the student's or that stores no text, like appendVoiceTurn. The thread's `lastActivityAt` is left to the live turn.
 */
export async function appendGuestTurns(db: Db, input: AppendGuestTurnsInput): Promise<void> {
  requireScopedDb(db, "appendGuestTurns");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId }, "appendGuestTurns");
  for (const t of input.turns) {
    requireNonEmptyFields({ turnId: t.turnId, at: t.at }, "appendGuestTurns");
    if (typeof t.q !== "string" || typeof t.a !== "string") throw new Error("appendGuestTurns: q and a must be strings");
    if (Number.isNaN(Date.parse(t.at))) throw new Error("appendGuestTurns: at must be an ISO time");
  }
  const thread = await getChatThread(db, { studentId: input.studentId, threadId: input.threadId });
  if (thread === null) throw new ChatThreadNotFoundError();
  if (!thread.textStored) throw new TypeError("ChatThreadTextNotStored");
  const created: string[] = [];
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      for (const t of input.turns) {
        for (const role of ["user", "assistant"] as const) {
          const _id = chatTurnDocId(input.threadId, t.turnId, role);
          const res = await turnsOf(db).updateOne(
            { _id, studentId: input.studentId } as never,
            {
              $setOnInsert: {
                threadId: input.threadId,
                turnId: t.turnId,
                role,
                channel: "text",
                text: role === "user" ? t.q : t.a,
                at: t.at,
                order: role === "user" ? 0 : 1,
                status: "done",
                completedAt: t.at,
                source: "guest",
                ...(role === "assistant" ? { response: t.response } : {}),
              },
            } as never,
            { upsert: true, ...op },
          );
          if (res.upsertedCount === 1) created.push(_id);
        }
      }
    },
    () => (created.length === 0 ? Promise.resolve() : turnsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
}

export interface AppendVoiceAuditInput {
  studentId: string;
  threadId: string;
  /** The turn whose ASSISTANT row the finding belongs to. */
  turnId: string;
  reason: string;
  /** A figure for an uncited number; omit for a listed speaker (the name is never stored). */
  detail?: string;
  at: string;
}

/** P1 U10 (A9b): attaches one post-hoc audit finding to the assistant row of a voice turn. Idempotent (an identical finding is not added twice). */
export async function appendVoiceAudit(db: Db, input: AppendVoiceAuditInput): Promise<void> {
  requireScopedDb(db, "appendVoiceAudit");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId, turnId: input.turnId, reason: input.reason, at: input.at }, "appendVoiceAudit");
  const _id = chatTurnDocId(input.threadId, input.turnId, "assistant");
  const finding = { reason: input.reason, ...(input.detail !== undefined ? { detail: input.detail } : {}), at: input.at };
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await turnsOf(db).updateOne({ _id, studentId: input.studentId, channel: "voice" } as never, { $addToSet: { voiceAudit: finding } } as never, op);
      if (res.matchedCount === 0) throw new ChatThreadNotFoundError();
    },
    async () => undefined, // adds a field to a row erasure purges; there is nothing created to undo
  );
}

export interface RecordStudentUsageInput {
  studentId: string;
  textTurns?: number;
  voiceMs?: number;
}

/** Adds to the student's counters for the current UTC month (A23 quota source). Fence-aware like every student write. */
export async function recordStudentUsage(db: Db, input: RecordStudentUsageInput, options: { now?: Date } = {}): Promise<void> {
  requireScopedDb(db, "recordStudentUsage");
  requireNonEmptyFields({ studentId: input.studentId }, "recordStudentUsage");
  const textTurns = input.textTurns ?? 0;
  const voiceMs = input.voiceMs ?? 0;
  if (!Number.isInteger(textTurns) || !Number.isInteger(voiceMs) || textTurns < 0 || voiceMs < 0) {
    throw new Error("recordStudentUsage: counters must be non-negative integers");
  }
  const month = usageMonth(options.now);
  const _id = `${month}:${input.studentId}`;
  await fencedStudentWrite(
    db,
    input.studentId,
    (op) =>
      usageOf(db).updateOne(
        { _id, studentId: input.studentId } as never,
        { $setOnInsert: { month }, $inc: { textTurns, voiceMs } } as never,
        { upsert: true, ...op },
      ),
    () => usageOf(db).deleteMany({ _id, studentId: input.studentId } as never),
  );
}

export async function getStudentUsage(
  db: Db,
  input: { studentId: string; month: string },
): Promise<{ month: string; textTurns: number; voiceMs: number }> {
  requireScopedDb(db, "getStudentUsage");
  requireNonEmptyFields(input, "getStudentUsage");
  const doc = await usageOf(db).findOne({ _id: `${input.month}:${input.studentId}`, studentId: input.studentId } as never);
  return { month: input.month, textTurns: doc?.textTurns ?? 0, voiceMs: doc?.voiceMs ?? 0 };
}


/** Immutable owner-bound createdAt/threadId pagination; a cursor is never a filter supplied by a caller. */
export async function listChatThreads(db: Db,input:{studentId:string;limit?:number;cursor?:string}):Promise<{items:ChatThreadDoc[];nextCursor?:string}>{
 requireScopedDb(db,"listChatThreads");requireNonEmptyFields({studentId:input.studentId},"listChatThreads");
 await assertStudentNotFenced(db,input.studentId);
 const limit=input.limit??20;if(!Number.isInteger(limit)||limit<1||limit>50)throw new TypeError("Invalid memory cursor or limit");
 const owner=createHash("sha256").update(tenantIdOf(db)+"\0"+input.studentId).digest("hex");
 let after:{at:string;id:string}|undefined;
 if(input.cursor){try{const c=JSON.parse(Buffer.from(input.cursor,"base64url").toString());if(input.cursor.length>1024||Buffer.from(input.cursor,"base64url").toString("base64url")!==input.cursor||c.owner!==owner||typeof c.at!=="string"||new Date(c.at).toISOString()!==c.at||typeof c.id!=="string"||c.id.length>128)throw 0;after={at:c.at,id:c.id};}catch{throw new TypeError("Invalid memory cursor or limit");}}
 const filter={studentId:input.studentId,...(after?{$or:[{createdAt:{$lt:after.at}},{createdAt:after.at,threadId:{$lt:after.id}}]}:{})};
 const rows=await threadsOf(db).find(filter as never).sort({createdAt:-1,threadId:-1}).limit(limit+1).toArray();
 await assertStudentNotFenced(db,input.studentId);const items=rows.slice(0,limit),last=items.at(-1);
 return {items,...(rows.length>limit&&last?{nextCursor:Buffer.from(JSON.stringify({owner,at:last.createdAt,id:last.threadId})).toString("base64url")}:{})};
}

export const CHAT_TITLE_MAX = 80;
/** How many of a thread's first questions are tried for its title. */
const TITLE_TRIES = 5;
/** One line, whitespace collapsed, cut at a word with an ellipsis so the result is at most CHAT_TITLE_MAX characters. */
export function chatTitleFrom(text: string): string | undefined {
 const line=text.replace(/\s+/gu," ").trim();if(!line)return undefined;
 if(line.length<=CHAT_TITLE_MAX)return line;
 const cut=line.slice(0,CHAT_TITLE_MAX-1).replace(/[\ud800-\udbff]$/u,"");const space=cut.lastIndexOf(" ");
 const head=(space>=CHAT_TITLE_MAX/2?cut.slice(0,space):cut).replace(/[\s.,;:!?-]+$/u,"");
 return head+"…";
}
/** A stored answer that was a crisis / stress reply: state escalated or concern, or the Tele-MANAS line. Such a question is never a title. */
function isCrisisReply(a: ChatTurnDoc): boolean {
 const state=(a.response as {state?: unknown} | undefined)?.state;
 return state==="escalated"||state==="concern"||/14416|Tele-?MANAS/iu.test(`${a.text??""} ${String((a.response as {message?: unknown} | undefined)?.message??"")}`);
}

/**
 * The student's first finished, published, non-crisis text question of each given thread, as a list title. Computed on read, nothing stored.
 * TWO bounded queries: first the ids and times of the threads' questions (no text), so one long old chat cannot use up the bound for the
 * others; then the first TITLE_TRIES questions of each thread with their answers, by _id. Threads without stored text get none, and neither
 * does a thread whose first TITLE_TRIES questions are all unusable. Same publication and lease rules as listChatContext.
 * `skip` lets the caller refuse a question by its own words (distress, an automatic turn): a stored answer alone may not show it.
 */
export async function listChatThreadTitles(db:Db,input:{studentId:string;threads:ReadonlyArray<{threadId:string;textStored:boolean}>;skip?:(question:string)=>boolean}):Promise<Map<string,string>>{
 requireScopedDb(db,"listChatThreadTitles");requireNonEmptyFields({studentId:input.studentId},"listChatThreadTitles");
 const titles=new Map<string,string>();const ids=input.threads.filter(t=>t.textStored).map(t=>t.threadId).slice(0,50);
 if(ids.length===0)return titles;
 await assertStudentNotFenced(db,input.studentId);
 const asked=await turnsOf(db).find({studentId:input.studentId,threadId:{$in:ids},role:"user",status:"done",channel:"text"} as never,
  {projection:{threadId:1,turnId:1,at:1}} as never).sort({at:1,turnId:1}).limit(2000).toArray();
 const firsts=new Map<string,string[]>();
 for(const u of asked){const list=firsts.get(u.threadId)??[];if(list.length<TITLE_TRIES){list.push(u.turnId);firsts.set(u.threadId,list);}}
 const pairs=[...firsts].flatMap(([threadId,turnIds])=>turnIds.map(turnId=>({threadId,q:chatTurnDocId(threadId,turnId,"user"),a:chatTurnDocId(threadId,turnId,"assistant")})));
 if(pairs.length>0){
  const rows=await turnsOf(db).find({_id:{$in:pairs.flatMap(p=>[p.q,p.a])},studentId:input.studentId} as never,
   {projection:{text:1,response:1,completedAt:1,publication:1,publicationLease:1}} as never).limit(pairs.length*2).toArray();
  const byId=new Map(rows.map(row=>[row._id,row]));
  for(const p of pairs){
   if(titles.has(p.threadId))continue;
   const u=byId.get(p.q),a=byId.get(p.a);
   if(!u||typeof u.text!=="string"||(u.publication!==undefined&&u.publication!=="published"))continue;
   if(!a||!a.completedAt||!a.response)continue;
   if(a.publication!==undefined&&(!a.publicationLease||a.publicationLease!==u.publicationLease))continue;
   if(isCrisisReply(a)||input.skip?.(u.text))continue;
   const title=chatTitleFrom(u.text);if(title)titles.set(p.threadId,title);
  }
 }
 await assertStudentNotFenced(db,input.studentId);
 return titles;
}

/** Separate bounded prompt read; legacy history/export remains complete. Pending/orphan/current exchanges never qualify. */
export async function listChatContext(db:Db,input:{studentId:string;threadId:string;turnId?:string;before?:string;after?:string;maxMessages?:number}):Promise<ChatTurnDoc[]>{
 requireScopedDb(db,"listChatContext");await assertStudentNotFenced(db,input.studentId);
 const thread=await getChatThread(db,{studentId:input.studentId,threadId:input.threadId});
 const cap=input.maxMessages??12;if(!Number.isInteger(cap)||cap<0||cap>12)throw new TypeError("Invalid context cap");if(!thread?.textStored||cap<2)return [];
 const filter={studentId:input.studentId,threadId:input.threadId,role:"user",status:"done",...(input.before?{at:{$lt:input.before}}:{})};
 const users=await turnsOf(db).find(filter as never).sort({at:-1,turnId:-1}).limit(6).toArray();
 const pairs:ChatTurnDoc[][]=[];let chars=0;
 for(const user of users){if(user.turnId===input.turnId||!user.text)continue;
 const assistant=await turnsOf(db).findOne({_id:chatTurnDocId(input.threadId,user.turnId,"assistant"),studentId:input.studentId,threadId:input.threadId,turnId:user.turnId,role:"assistant"} as never);
 if((user.publication!==undefined&&user.publication!=="published")||(assistant?.publication!==undefined&&(!assistant.publicationLease||assistant.publicationLease!==user.publicationLease))||!assistant?.completedAt||!assistant.text||assistant.channel!==user.channel||assistant.at!==user.at||(input.before&&assistant.completedAt>=input.before)||(input.after&&assistant.completedAt<=input.after)||(user.channel==="voice"&&assistant.status!=="done")||(user.channel==="text"&&!assistant.response))continue;
 if(pairs.length*2+2>cap)break;const size=user.text.length+assistant.text.length;if(chars+size>12000)break;chars+=size;pairs.push([user,assistant]);
 }
 await assertStudentNotFenced(db,input.studentId);return pairs.reverse().flat();
}

/**
 * unified-history (unit E): tags every thread and turn of ONE student on ONE site with the VC person they belong to. Idempotent: a row already
 * tagged with this person is not written again, so a second call writes nothing. Only `vcPersonId` is set; no text or id is changed, so there is
 * nothing to undo if the student gets fenced meanwhile (erasure removes the rows themselves). Fence-aware like every writer in this file.
 */
export async function stampChatHistoryWithPerson(db: Db, input: { studentId: string; vcPersonId: string }): Promise<{ threads: number; turns: number }> {
  requireScopedDb(db, "stampChatHistoryWithPerson");
  requireNonEmptyFields(input, "stampChatHistoryWithPerson");
  const pending = async (col: Collection<{ _id: string; vcPersonId?: string }>, op: { timeoutMS: number }): Promise<string[]> =>
    (await col.find({ studentId: input.studentId } as never, { projection: { _id: 1, vcPersonId: 1 }, timeoutMS: op.timeoutMS } as never).toArray()).filter((d) => d.vcPersonId !== input.vcPersonId).map((d) => d._id);
  const write = async (col: Collection<{ _id: string; vcPersonId?: string }>, ids: string[], op: { timeoutMS: number }): Promise<void> => {
    for (let i = 0; i < ids.length; i += 500) {
      await col.bulkWrite(
        ids.slice(i, i + 500).map((_id) => ({ updateOne: { filter: { _id, studentId: input.studentId } as never, update: { $set: { vcPersonId: input.vcPersonId } } } })),
        op,
      );
    }
  };
  return fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const threads = await pending(threadsOf(db) as never, op);
      const turns = await pending(turnsOf(db) as never, op);
      await write(threadsOf(db) as never, threads, op);
      await write(turnsOf(db) as never, turns, op);
      return { threads: threads.length, turns: turns.length };
    },
    async () => undefined,
  );
}
