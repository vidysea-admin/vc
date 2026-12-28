/**
 * P1 U8 (spec A7, D-093 4A): the text-free student safety log and the gap counts.
 *
 *   student_flags     one row per flagged turn: student, thread, turn, kind and time. IDs and time only, never any text. It is the
 *                     durable "this thread had a crisis/concern turn" signal the turn handler reads and the counsellor-side review
 *                     can count. Kept for an under-18 student without guardian consent too: a safety log of ids and time holds
 *                     nothing the student said (reported as an open risk in the manifest).
 *   chat_gap_counts   per day, per kind counts of turns the engine could not answer from a source. No student, thread, text or
 *                     topic: a count only, so it holds nothing to erase (ERASURE_EXEMPT_COLLECTIONS).
 *
 *   card_feedback     T-050 (28 Dec): a counsellor's thumb on a live card, one row per (student, session, card, counsellor). Ids, the card
 *                     kind, up/down, an optional reason from a fixed list and times. No student words and no card text.
 *
 * Tenant-scoped Db only. The flag row is a fence-aware student write; the gap count is not (it names no student).
 */
import type { Collection, Db } from "mongodb";
import { CARD_FEEDBACK_REASONS, CardTypeSchema, type CardFeedbackReason } from "@vc/schemas";
import { COLLECTION_NAMES } from "./collections.js";
import { fencedStudentWrite, isDuplicateKey, requireNonEmptyFields, requireScopedDb } from "./chat-threads.js";

export const STUDENT_FLAG_KINDS = ["crisis", "concern"] as const;
export type StudentFlagKind = (typeof STUDENT_FLAG_KINDS)[number];
export const GAP_KINDS = ["no_sourced_answer", "unverified_claim"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export interface StudentFlagDoc {
  _id: string;
  studentId: string;
  threadId: string;
  turnId: string;
  kind: StudentFlagKind;
  at: string;
}
export interface GapCountDoc {
  _id: string;
  date: string;
  kind: GapKind;
  count: number;
}

const flagsOf = (db: Db): Collection<StudentFlagDoc> => db.collection<StudentFlagDoc>(COLLECTION_NAMES.student_flags);
const gapsOf = (db: Db): Collection<GapCountDoc> => db.collection<GapCountDoc>(COLLECTION_NAMES.chat_gap_counts);

export async function recordStudentFlag(
  db: Db,
  input: { studentId: string; threadId: string; turnId: string; kind: StudentFlagKind },
  options: { now?: Date } = {},
): Promise<void> {
  requireScopedDb(db, "recordStudentFlag");
  requireNonEmptyFields({ studentId: input.studentId, threadId: input.threadId, turnId: input.turnId }, "recordStudentFlag");
  if (!(STUDENT_FLAG_KINDS as readonly string[]).includes(input.kind)) throw new Error("recordStudentFlag: unknown kind");
  const _id = `${input.threadId}:${input.turnId}:${input.kind}`;
  const created: string[] = [];
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await flagsOf(db).updateOne(
        { _id, studentId: input.studentId } as never,
        { $setOnInsert: { threadId: input.threadId, turnId: input.turnId, kind: input.kind, at: (options.now ?? new Date()).toISOString() } } as never,
        { upsert: true, ...op },
      );
      if (res.upsertedCount === 1) created.push(_id);
    },
    () => (created.length === 0 ? Promise.resolve() : flagsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
}

export async function listStudentFlags(db: Db, input: { studentId: string; threadId?: string }): Promise<StudentFlagDoc[]> {
  requireScopedDb(db, "listStudentFlags");
  requireNonEmptyFields({ studentId: input.studentId }, "listStudentFlags");
  const rows = await flagsOf(db)
    .find({ studentId: input.studentId, ...(input.threadId === undefined ? {} : { threadId: input.threadId }) } as never)
    .toArray();
  return rows.sort((x, y) => x.at.localeCompare(y.at) || x._id.localeCompare(y._id));
}

export async function incrementGapCount(db: Db, input: { kind: GapKind }, options: { now?: Date } = {}): Promise<void> {
  requireScopedDb(db, "incrementGapCount");
  if (!(GAP_KINDS as readonly string[]).includes(input.kind)) throw new Error("incrementGapCount: unknown kind");
  const date = (options.now ?? new Date()).toISOString().slice(0, 10);
  await gapsOf(db).updateOne(
    { _id: `${date}:${input.kind}` } as never,
    { $setOnInsert: { date, kind: input.kind }, $inc: { count: 1 } } as never,
    { upsert: true },
  );
}

export async function listGapCounts(db: Db, input: { date: string }): Promise<Array<{ date: string; kind: GapKind; count: number }>> {
  requireScopedDb(db, "listGapCounts");
  requireNonEmptyFields(input, "listGapCounts");
  const rows = await gapsOf(db).find({ date: input.date } as never).toArray();
  return rows.map((r) => ({ date: r.date, kind: r.kind, count: r.count })).sort((x, y) => x.kind.localeCompare(y.kind));
}

// ---------------------------------------------------------------------------
// T-050: card feedback
// ---------------------------------------------------------------------------

export type CardFeedbackValue = "up" | "down";
export interface CardFeedbackDoc {
  _id: string;
  studentId: string;
  sessionId: string;
  cardId: string;
  counsellorId: string;
  cardKind: string;
  value: CardFeedbackValue;
  reason?: CardFeedbackReason;
  createdAt: string;
  updatedAt: string;
}
export interface CardFeedbackKey {
  studentId: string;
  sessionId: string;
  cardId: string;
  counsellorId: string;
}
const feedbackOf = (db: Db): Collection<CardFeedbackDoc> => db.collection<CardFeedbackDoc>(COLLECTION_NAMES.card_feedback);
/** The row id is the whole key, so a retry or a repeat press lands on the same row (the tenant prefix is added by tenantScopedDb). */
const feedbackId = (k: CardFeedbackKey): string => [k.studentId, k.sessionId, k.cardId, k.counsellorId].map(encodeURIComponent).join(":");

export async function recordCardFeedback(
  db: Db,
  input: CardFeedbackKey & { cardKind: string; value: CardFeedbackValue; reason?: CardFeedbackReason },
  options: { now?: Date } = {},
): Promise<void> {
  requireScopedDb(db, "recordCardFeedback");
  requireNonEmptyFields({ studentId: input.studentId, sessionId: input.sessionId, cardId: input.cardId, counsellorId: input.counsellorId }, "recordCardFeedback");
  if (input.value !== "up" && input.value !== "down") throw new Error("recordCardFeedback: value must be up or down");
  if (!CardTypeSchema.safeParse(input.cardKind).success) throw new Error("recordCardFeedback: unknown cardKind");
  if (input.reason !== undefined && !(CARD_FEEDBACK_REASONS as readonly string[]).includes(input.reason)) throw new Error("recordCardFeedback: unknown reason");
  const _id = feedbackId(input);
  const at = (options.now ?? new Date()).toISOString();
  const created: string[] = [];
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const upsert = () =>
        feedbackOf(db).updateOne(
          { _id, studentId: input.studentId } as never,
          {
            $set: { cardKind: input.cardKind, value: input.value, updatedAt: at, ...(input.reason === undefined ? {} : { reason: input.reason }) },
            ...(input.reason === undefined ? { $unset: { reason: "" } } : {}),
            $setOnInsert: { sessionId: input.sessionId, cardId: input.cardId, counsellorId: input.counsellorId, createdAt: at },
          } as never,
          { upsert: true, ...op },
        );
      // Two first presses at once: the loser's upsert can hit E11000; the row now exists, so run it once more (as claimChatTurn does).
      let res;
      try {
        res = await upsert();
      } catch (err) {
        if (!isDuplicateKey(err)) throw err;
        res = await upsert();
      }
      if (res.upsertedCount === 1) created.push(_id);
    },
    () => (created.length === 0 ? Promise.resolve() : feedbackOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId } as never)),
  );
}

/** Takes a thumb back. True when a row was removed. Needs no fence check: it only deletes this student's own row. */
export async function removeCardFeedback(db: Db, key: CardFeedbackKey): Promise<boolean> {
  requireScopedDb(db, "removeCardFeedback");
  requireNonEmptyFields({ ...key }, "removeCardFeedback");
  const res = (await feedbackOf(db).deleteMany({ _id: feedbackId(key), studentId: key.studentId } as never)) as { deletedCount?: number };
  return res.deletedCount === 1;
}

/** One counsellor's thumbs for one session of one student (what the panel shows after a reload), sorted by card id. */
export async function listCardFeedback(db: Db, input: Omit<CardFeedbackKey, "cardId">): Promise<CardFeedbackDoc[]> {
  requireScopedDb(db, "listCardFeedback");
  requireNonEmptyFields({ ...input }, "listCardFeedback");
  const rows = await feedbackOf(db).find({ studentId: input.studentId, sessionId: input.sessionId, counsellorId: input.counsellorId } as never).toArray();
  return rows.sort((x, y) => x.cardId.localeCompare(y.cardId));
}

export interface CardFeedbackWeekCount {
  weekStart: string;
  cardKind: string;
  up: number;
  down: number;
}

/** UTC Monday of the week a time falls in, as YYYY-MM-DD. */
function weekStartOf(iso: string): string {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Counts only, for the admin view: thumbs up and down per card kind per week the thumb was FIRST given (createdAt, so a re-send never
 * moves a thumb to another week; `updatedAt` is the last press), for this tenant. No student, session,
 * counsellor or card id leaves it. `from` (YYYY-MM-DD) drops earlier weeks. It reads the tenant's rows (projected) and groups here.
 */
export async function countCardFeedbackByKind(db: Db, options: { from?: string } = {}): Promise<CardFeedbackWeekCount[]> {
  requireScopedDb(db, "countCardFeedbackByKind");
  const rows = (await feedbackOf(db).find({} as never, { projection: { cardKind: 1, value: 1, createdAt: 1 } as never }).toArray()) as CardFeedbackDoc[];
  const groups = new Map<string, CardFeedbackWeekCount>();
  for (const r of rows) {
    const weekStart = weekStartOf(r.createdAt);
    if (options.from !== undefined && weekStart < options.from) continue;
    const key = `${weekStart}|${r.cardKind}`;
    const g = groups.get(key) ?? { weekStart, cardKind: r.cardKind, up: 0, down: 0 };
    g[r.value] += 1;
    groups.set(key, g);
  }
  return [...groups.values()].sort((x, y) => x.weekStart.localeCompare(y.weekStart) || x.cardKind.localeCompare(y.cardKind));
}
