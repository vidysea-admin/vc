/**
 * 28 Dec, feature 21: "ask a human counsellor". One document per request in `handover_requests`, written through a tenant-scoped Db.
 *
 * New file, on purpose: no existing module owns a request that a student sends and a counsellor answers.
 *
 *  - One open request per student (a request is open while `sent` or `seen`): a partial unique index on { tenantId, studentId } where open is true.
 *  - One request per one-time key: a unique index on { tenantId, studentId, requestKey }. A repeat returns the stored request, even a finished one.
 *  - Moves are a closed table (HANDOVER_MOVES in @vc/schemas) applied with a compare-and-set on the current status, so two racing writers cannot both win.
 *  - Every move is recorded in `history` with its time and role. The counsellor's id is kept on the reply and in history, never the student's contact data.
 *  - Retention: a finished request (replied, closed, withdrawn) carries `expiresAt` = last change + HANDOVER_RETENTION_DAYS and the TTL index removes it.
 *    28 Dec: a request still waiting also expires, HANDOVER_RETENTION_DAYS after it was sent (a counsellor who never answers does not keep it forever). Erasure and the export cover the collection by studentId (erasure.ts).
 *  - Nothing here sends anything: no email, SMS, WhatsApp or call to a site.
 */
import { randomUUID } from "node:crypto";
import { HANDOVER_MOVES, HANDOVER_OPEN, type HandoverLang, type HandoverPart, type HandoverRole, type HandoverStatus } from "@vc/schemas";
import type { Collection, Db } from "mongodb";
import { fencedStudentWrite, isDuplicateKey, requireNonEmptyFields, requireScopedDb } from "./chat-threads.js";
import { COLLECTION_NAMES } from "./collections.js";

/** A finished request is kept this long after its last change (the chat history is kept until erasure; this is a shorter-lived side record). */
export const HANDOVER_RETENTION_DAYS = 180;
const DAY_MS = 86_400_000;

export interface HandoverHistoryEntry {
  status: HandoverStatus;
  at: string;
  role: HandoverRole;
  actorId?: string;
  /** 28 Dec: which kind of counsellor-side user moved it (an admin is not a counsellor). */
  actorRole?: HandoverActorRole;
}
export interface HandoverAddition {
  at: string;
  parts: HandoverPart[];
}
/** How many later urgent additions one open request keeps (the newest). */
export const HANDOVER_ADDITIONS_KEPT = 3;
export type HandoverActorRole = "counsellor" | "admin";
export interface HandoverRequestDoc {
  _id: string;
  requestId: string;
  studentId: string;
  requestKey: string;
  lang: HandoverLang;
  parts: HandoverPart[];
  status: HandoverStatus;
  /** true only while sent or seen (the partial unique index). Removed on every other state. */
  open?: true;
  /** 28 Dec: crisis words were found in what the student confirmed. The request is kept and listed first. */
  urgent?: true;
  /** 28 Dec: urgent text the student confirmed later, while this request was still open. The newest HANDOVER_ADDITIONS_KEPT are kept. */
  additions?: HandoverAddition[];
  /** Orders the queue with one sort: unanswered first, then newest first. Rewritten on every move. */
  sortKey: string;
  createdAt: string;
  updatedAt: string;
  history: HandoverHistoryEntry[];
  reply?: { text: string; at: string; counsellorId?: string; byRole?: HandoverActorRole };
  helped?: boolean;
  helpedAt?: string;
  expiresAt?: Date;
}
export type HandoverRequest = Omit<HandoverRequestDoc, "_id" | "open" | "sortKey" | "expiresAt" | "requestKey">;

export class HandoverNotFoundError extends Error {
  constructor() {
    super("HandoverNotFound");
    this.name = "HandoverNotFoundError";
  }
}
export class HandoverMoveError extends Error {
  constructor(readonly reason: "not_allowed_now" | "reply_needed" | "role", readonly current?: HandoverStatus) {
    super(`HandoverMove: ${reason}`);
    this.name = "HandoverMoveError";
  }
}

const rowsOf = (db: Db): Collection<HandoverRequestDoc> => db.collection<HandoverRequestDoc>(COLLECTION_NAMES.handover_requests);
const isOpen = (s: HandoverStatus): boolean => (HANDOVER_OPEN as readonly string[]).includes(s);
const publicOf = ({ _id: _i, open: _o, sortKey: _s, expiresAt: _e, requestKey: _k, ...rest }: HandoverRequestDoc): HandoverRequest => rest;
const HANDOVER_DAY_MS = DAY_MS;

/** "0" = still waiting and urgent, "1" = still waiting, "2" = answered or finished; then a newest-first number, then the id so keys never tie. */
function sortKeyOf(status: HandoverStatus, createdAt: string, requestId: string, urgent = false): string {
  return `${isOpen(status) ? (urgent ? "0" : "1") : "2"}:${String(9_999_999_999_999 - Date.parse(createdAt)).padStart(13, "0")}:${requestId}`;
}

interface Clock {
  now?: () => Date;
  newId?: () => string;
}
const nowOf = (o: Clock): Date => (o.now ?? (() => new Date()))();

export type CreateOutcome = "created" | "same_request" | "already_open";

/**
 * 28 Dec: the student already has an open request and confirms a new draft with crisis words. The open row is raised in one compare-and-set update on its
 * updatedAt: urgent, back to "sent" (unread, even if a counsellor had seen it), a new sort key, and the new masked text as a dated addition (newest 3 kept).
 * Returns undefined when the row changed under us (the caller re-reads once); the finished-in-between case is the caller's retry of the create.
 */
async function raiseOpenRequest(db: Db, row: HandoverRequestDoc, parts: readonly HandoverPart[], at: string): Promise<HandoverRequest | undefined> {
  const additions = [...(row.additions ?? []), { at, parts: parts.map((p) => ({ ...p })) as HandoverPart[] }].slice(-HANDOVER_ADDITIONS_KEPT);
  const entry: HandoverHistoryEntry = { status: "sent", at, role: "student" };
  const res = await fencedStudentWrite(
    db,
    row.studentId,
    (op) => rowsOf(db).updateOne(
      { _id: row.requestId, open: true, updatedAt: row.updatedAt } as never,
      { $set: { urgent: true, status: "sent", updatedAt: at, sortKey: sortKeyOf("sent", row.createdAt, row.requestId, true), additions }, $addToSet: { history: entry } } as never,
      op,
    ),
    () => Promise.resolve(),
  );
  if (res.matchedCount !== 1) return undefined;
  return publicOf((await rowsOf(db).findOne({ _id: row.requestId } as never))!);
}

export async function createHandoverRequest(
  db: Db,
  input: { studentId: string; requestKey: string; lang: HandoverLang; parts: readonly HandoverPart[]; urgent?: boolean },
  options: Clock = {},
  retried = false,
): Promise<{ outcome: CreateOutcome; request: HandoverRequest; escalated?: true }> {
  requireScopedDb(db, "createHandoverRequest");
  requireNonEmptyFields({ studentId: input.studentId, requestKey: input.requestKey }, "createHandoverRequest");
  const { studentId, requestKey } = input;
  const byKey = async () => rowsOf(db).findOne({ studentId, requestKey } as never);
  // Urgent text meeting an open request: raise it (twice at most, then hand back what is there). A row that finished meanwhile means a fresh create.
  const raise = async (outcome: CreateOutcome, first: HandoverRequestDoc): Promise<{ outcome: CreateOutcome; request: HandoverRequest; escalated?: true } | "retry"> => {
    let row: HandoverRequestDoc | null = first;
    for (let i = 0; i < 2 && row; i++) {
      if (!row.open) return "retry";
      if (row.urgent && row.status === "sent" && i === 0 && outcome === "same_request") return { outcome, request: publicOf(row) };
      const raised = await raiseOpenRequest(db, row, input.parts, nowOf(options).toISOString());
      if (raised) return { outcome, request: raised, escalated: true };
      row = await rowsOf(db).findOne({ _id: first.requestId } as never);
    }
    return row?.open ? { outcome, request: publicOf(row) } : "retry";
  };
  const existing = await byKey();
  if (existing) {
    if (input.urgent && existing.open && !retried) {
      const out = await raise("same_request", existing);
      if (out !== "retry") return out;
      return { outcome: "same_request", request: publicOf((await byKey()) ?? existing) }; // finished meanwhile: the same key is the same request
    }
    return { outcome: "same_request", request: publicOf(existing) };
  }
  const requestId = (options.newId ?? randomUUID)();
  const at = nowOf(options).toISOString();
  const doc: HandoverRequestDoc = {
    _id: requestId, requestId, studentId, requestKey, lang: input.lang, parts: input.parts.map((p) => ({ ...p })) as HandoverPart[],
    status: "sent", open: true, ...(input.urgent ? { urgent: true as const } : {}), sortKey: sortKeyOf("sent", at, requestId, input.urgent === true), createdAt: at, updatedAt: at,
    history: [{ status: "sent", at, role: "student" }],
    expiresAt: new Date(Date.parse(at) + HANDOVER_RETENTION_DAYS * HANDOVER_DAY_MS),
  };
  try {
    await fencedStudentWrite(
      db,
      studentId,
      (op) => rowsOf(db).insertOne(doc as never, op),
      () => rowsOf(db).deleteMany({ _id: requestId, studentId } as never),
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    // Lost a race: either the same key was stored a moment ago, or another request is already open.
    const same = await byKey();
    if (same) return { outcome: "same_request", request: publicOf(same) };
    const open = await rowsOf(db).findOne({ studentId, open: true } as never);
    if (open && input.urgent) {
      const out = await raise("already_open", open);
      if (out !== "retry") return out;
      if (!retried) return createHandoverRequest(db, input, options, true);
    }
    if (open) return { outcome: "already_open", request: publicOf(open) };
    if (!retried) return createHandoverRequest(db, input, options, true);
    throw err;
  }
  return { outcome: "created", request: publicOf(doc) };
}

export async function getHandoverRequest(db: Db, input: { requestId: string; studentId?: string }): Promise<HandoverRequest | null> {
  requireScopedDb(db, "getHandoverRequest");
  requireNonEmptyFields({ requestId: input.requestId }, "getHandoverRequest");
  const row = await rowsOf(db).findOne({ _id: input.requestId, ...(input.studentId === undefined ? {} : { studentId: input.studentId }) } as never);
  return row ? publicOf(row) : null;
}

/** The student's own requests, newest first (at most 50 are ever kept in practice: one open at a time). */
export async function listStudentHandovers(db: Db, input: { studentId: string; limit?: number }): Promise<HandoverRequest[]> {
  requireScopedDb(db, "listStudentHandovers");
  requireNonEmptyFields({ studentId: input.studentId }, "listStudentHandovers");
  const rows = await rowsOf(db).find({ studentId: input.studentId } as never).sort({ createdAt: -1 }).limit(input.limit ?? 20).toArray();
  return rows.map(publicOf);
}

const CURSOR_RE = /^[012]:\d{13}:[A-Za-z0-9_-]{1,128}$/;
const encodeCursor = (k: string): string => Buffer.from(k).toString("base64url");
function decodeCursor(c: string): string {
  const k = c.length <= 256 ? Buffer.from(c, "base64url").toString() : "";
  if (!CURSOR_RE.test(k) || encodeCursor(k) !== c) throw new TypeError("Invalid handover cursor");
  return k;
}

/** The counsellor queue of THIS site (the scoped Db): unanswered first, newest first, paged by an opaque cursor. */
export async function listHandoverQueue(
  db: Db,
  input: { status?: HandoverStatus; limit?: number; cursor?: string },
): Promise<{ items: HandoverRequest[]; nextCursor?: string }> {
  requireScopedDb(db, "listHandoverQueue");
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new TypeError("Invalid handover limit");
  const after = input.cursor === undefined ? undefined : decodeCursor(input.cursor);
  const rows = await rowsOf(db)
    .find({ ...(input.status ? { status: input.status } : {}), ...(after ? { sortKey: { $gt: after } } : {}) } as never)
    .sort({ sortKey: 1 })
    .limit(limit + 1)
    .toArray();
  const page = rows.slice(0, limit);
  return { items: page.map(publicOf), ...(rows.length > limit ? { nextCursor: encodeCursor(page[page.length - 1]!.sortKey) } : {}) };
}

export interface MoveInput {
  requestId: string;
  to: keyof typeof HANDOVER_MOVES;
  role: HandoverRole;
  /** A counsellor's id from the verified token. */
  actorId?: string;
  /** "admin" or "counsellor", from the verified token's role. */
  actorRole?: HandoverActorRole;
  /** A student's own id from the verified token: the request must belong to it. */
  studentId?: string;
  reply?: { text: string; counsellorId?: string };
}

/** One legal move. Throws HandoverNotFoundError (also for another student's or site's request) or HandoverMoveError. */
export async function moveHandover(db: Db, input: MoveInput, options: Clock = {}): Promise<HandoverRequest> {
  requireScopedDb(db, "moveHandover");
  requireNonEmptyFields({ requestId: input.requestId }, "moveHandover");
  const rule = HANDOVER_MOVES[input.to];
  const scope = { _id: input.requestId, ...(input.role === "student" ? { studentId: input.studentId ?? "\u0000none" } : {}) };
  const row = await rowsOf(db).findOne(scope as never);
  if (!row) throw new HandoverNotFoundError();
  if (rule.by !== input.role) throw new HandoverMoveError("role", row.status);
  if (!(rule.from as readonly string[]).includes(row.status)) throw new HandoverMoveError("not_allowed_now", row.status);
  const text = input.reply?.text.trim();
  if (input.to === "replied" && !text) throw new HandoverMoveError("reply_needed", row.status);
  const at = nowOf(options);
  const iso = at.toISOString();
  const actorId = input.role === "counsellor" ? input.actorId : undefined;
  const finished = input.to !== "seen"; // replied, closed and withdrawn start the retention clock
  const set: Record<string, unknown> = { status: input.to, updatedAt: iso, sortKey: sortKeyOf(input.to, row.createdAt, row.requestId, row.urgent === true) };
  if (finished) set.expiresAt = new Date(at.getTime() + HANDOVER_RETENTION_DAYS * DAY_MS);
  // 28 Dec: who answered is the verified id when there is one (never a made-up word) plus the kind of user; an unknown id is simply left out.
  const actorRole = input.role === "counsellor" ? input.actorRole : undefined;
  const replyBy = input.reply?.counsellorId ?? actorId;
  if (input.to === "replied") set.reply = { text, at: iso, ...(replyBy ? { counsellorId: replyBy } : {}), ...(actorRole ? { byRole: actorRole } : {}) };
  const entry: HandoverHistoryEntry = { status: input.to, at: iso, role: input.role, ...(actorId ? { actorId } : {}), ...(actorRole ? { actorRole } : {}) };
  // Compare and set on the status read above: if another writer moved it first, this changes nothing and the caller is told.
  // An update cannot bring back an erased row, so the fence check runs and the undo has nothing to put back.
  const res = await fencedStudentWrite(
    db,
    row.studentId,
    (op) => rowsOf(db).updateOne({ _id: row.requestId, status: row.status } as never, { $set: set, ...(isOpen(input.to) ? {} : { $unset: { open: "" } }), $addToSet: { history: entry } } as never, op),
    () => Promise.resolve(),
  );
  if (res.matchedCount !== 1) {
    const now = await rowsOf(db).findOne({ _id: row.requestId } as never);
    if (!now) throw new HandoverNotFoundError();
    throw new HandoverMoveError("not_allowed_now", now.status);
  }
  return publicOf((await rowsOf(db).findOne({ _id: row.requestId } as never))!);
}

/** The student's one yes/no after a reply. Once only. */
export async function markHandoverHelped(db: Db, input: { requestId: string; studentId: string; helped: boolean }, options: Clock = {}): Promise<HandoverRequest> {
  requireScopedDb(db, "markHandoverHelped");
  requireNonEmptyFields({ requestId: input.requestId, studentId: input.studentId }, "markHandoverHelped");
  const row = await rowsOf(db).findOne({ _id: input.requestId, studentId: input.studentId } as never);
  if (!row) throw new HandoverNotFoundError();
  if (row.reply === undefined || row.helped !== undefined) throw new HandoverMoveError("not_allowed_now", row.status);
  const res = await fencedStudentWrite(
    db,
    input.studentId,
    (op) => rowsOf(db).updateOne({ _id: row.requestId, studentId: input.studentId, helped: { $exists: false }, "reply.at": row.reply!.at } as never, { $set: { helped: input.helped, helpedAt: nowOf(options).toISOString() } } as never, op),
    () => Promise.resolve(),
  );
  if (res.matchedCount !== 1) throw new HandoverMoveError("not_allowed_now", row.status);
  return publicOf((await rowsOf(db).findOne({ _id: row.requestId } as never))!);
}

/** Whole minutes a still-waiting request has waited (sent or seen); undefined once it is answered or finished. A plain fact, never an estimate of when a reply comes. */
export function handoverWaitingMinutes(r: Pick<HandoverRequest, "status" | "createdAt">, now: Date): number | undefined {
  return isOpen(r.status) ? Math.max(0, Math.floor((now.getTime() - Date.parse(r.createdAt)) / 60_000)) : undefined;
}

/** What a counsellor's list row shows: who (the site's own student id), what state, how long it has waited, and the start of the question. */
export function handoverSummary(r: HandoverRequest, now: Date) {
  const first = r.parts.find((p) => p.key === "question") ?? r.parts[0];
  const waitingMinutes = handoverWaitingMinutes(r, now);
  return {
    requestId: r.requestId, studentId: r.studentId, status: r.status, createdAt: r.createdAt, updatedAt: r.updatedAt,
    ...(r.urgent ? { urgent: true as const } : {}),
    ...(waitingMinutes === undefined ? {} : { waitingMinutes }),
    excerpt: first ? first.value.slice(0, 120) : "", hasReply: r.reply !== undefined,
  };
}

/** The counsellor's detail: everything the student chose to share, the reply, the moves with time and role, and whether it helped. */
export function handoverDetail(r: HandoverRequest, now: Date) {
  const waitingMinutes = handoverWaitingMinutes(r, now);
  return { ...r, ...(waitingMinutes === undefined ? {} : { waitingMinutes }) };
}
