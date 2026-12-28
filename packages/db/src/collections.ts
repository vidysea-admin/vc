/**
 * Typed accessors for the `virtual_counsellor` collections (ARCHITECTURE.md
 * H3). Every accessor takes the `Db` returned by getVcDb/connectFromEnv, so
 * there is no way to reach a collection without first passing the B12 guard.
 *
 * `universities` and `courses` are declared here as name constants only —
 * their document shapes and accessors belong to the university-kb unit
 * (ARCHITECTURE.md Q1). Nothing in this package reads or writes them.
 */
import type { Collection, Db } from "mongodb";
import {
  FactSchema,
  ConsentSchema,
  DecisionSchema,
  type CounsellorDecision,
  type Fact,
  type Consent,
  type Decision,
} from "@vc/schemas";
import type { EdgeDoc } from "./edges.js";

export type { EdgeDoc };

export const COLLECTION_NAMES = {
  escalation_notifications: "escalation_notifications",
  crisis_flag_reviews: "crisis_flag_reviews",
  students: "students",
  sessions: "sessions",
  facts: "facts",
  decisions: "decisions",
  consents: "consents",
  edges: "edges",
  // ISS-t-007-rev-8: one approval claim per scribe thread (unique threadId, see INDEX_PLAN).
  scribe_resolutions: "scribe_resolutions",
  // ISS-t-007-rev-6 / T-011: LangGraph MongoDBSaver's collections for the scribe graph
  // (packages/engine/src/scribe/checkpointer.ts SCRIBE_CHECKPOINT_COLLECTIONS; the erasure test's
  // drift guard reads that file). Owned by the saver; named here so db-init creates them with
  // their indexes and B15 erasure covers them (they hold transcripts). Keyed by `thread_id`.
  scribe_checkpoints: "scribe_checkpoints",
  scribe_checkpoint_writes: "scribe_checkpoint_writes",
  // T-024 / ISS-t-013r-c0-3 (D-020 "puri chat bhi save rehegi"): the session transcript as a
  // first-class, readable record, one document per turn (facts.ts recordSessionTranscript). The
  // counsellor reads it (readSessionTranscript), exportStudent dumps it verbatim, B15 erasure
  // hard-deletes it by studentId. Never TTL-indexed (tests/db-init.test.ts guards that): the chat is
  // the ground truth every fact's citation points into.
  session_transcripts: "session_transcripts",
  // T-011 / B15: the erasure audit log (src/erasure.ts). Survives erasure; no personal data
  // once a request completes.
  erasure_requests: "erasure_requests",
  // T-011 cycle 2 / D-015: the erasure write fence, one doc per fenced student (src/erasure.ts).
  // Keyed by a hash of the studentId, never the clear id; set at confirm, removed after completion
  // once its D-016 minimum hold (createdAt + MINIMUM_FENCE_HOLD_MS) has passed.
  erasure_fences: "erasure_fences",
  // T-029 / B15 approver workflow: the email OUTBOX. A record only: nothing in this repo sends it
  // (no SMTP, no network). Holds the approval request addressed to the configured approver, with the
  // request id, reason code and staff actor ids, never the studentId (src/erasure.ts).
  email_outbox: "email_outbox",
  // T-034 / B21 Events: the signed-webhook delivery queue (packages/engine/src/webhooks/outbox.ts
  // MongoWebhookOutbox). One document per event (`_id` == the event's own idempotency key, tenant-
  // qualified by tenantScopedDb); `event.data.studentId` carries the student the event is about, so
  // B15 erasure covers it as a direct row (ERASURE_PLAN, packages/db/src/erasure.ts) even though the
  // studentId itself sits one level down, not at the document's top level.
  webhook_outbox: "webhook_outbox",
  // T-042 / ISS-085: a recoverable ledger for a webhook emission gap (packages/engine/src/webhooks
  // /gaps.ts MongoWebhookEmitGapLedger) -- either a fact.approved read-back discrepancy not
  // explained by an erasure fence, or an outbox.enqueue() failure that never reached webhook_outbox
  // at all. Unlike webhook_outbox, `studentId` is a flat, top-level field here (not nested under
  // event.data), so B15 erasure covers it with the plain `byStudent` filter (ERASURE_PLAN,
  // packages/db/src/erasure.ts), the same shape consents/decisions use.
  webhook_emit_gaps: "webhook_emit_gaps",
  // P1 U7 / contract B24.6: the anonymous-mode aggregate counter. One document per (UTC date, kind) holding only
  // the date, the kind (answered | no_answer | sign_in_required | crisis) and a count: no text, IP, tenant, student
  // or thread identifier. NOT tenant-scoped (an anonymous request has no tenant) and holds no student data, so it is
  // in ERASURE_EXEMPT_COLLECTIONS with that reason.
  anonymous_counters: "anonymous_counters",
  // D-177 (2 Dec 2026): the guest chat log. One row per anonymous turn of a tenant listed in VC_GUEST_LOG_TENANTS, with the guest's real text,
  // the answer, its sources, state, language and a crisis flag; no IP, user agent, name or device id. NOT tenant-scoped (a guest has no student
  // token; the row carries its own `tenant`). 30-day expiry on `at`. After a sign-in the unclaimed rows of the guest's chat id are copied into the
  // student's own thread and marked `claimedBy` (a one-way hash of tenant + student, never the student id itself).
  guest_chat_log: "guest_chat_log",
  // P1 U8 (D-093 4A/6A, contract B24): the authenticated student chat. All of these are written through a tenant-scoped Db.
  // chat_threads: one marker per thread (opaque ids and a textStored flag; no text). chat_turns: the (redacted) turns of a thread,
  // text and voice in one history (A19). profile_facts: chat-proposed facts the student confirms or corrects (A16b).
  // student_usage: per-student per-month usage counters (text turns, voice ms). student_flags: the text-free crisis/concern log.
  // chat_gap_counts: per-day per-kind counts of turns the engine could not answer from a source (no student identifier).
  chat_threads: "chat_threads",
  chat_turns: "chat_turns",
  profile_facts: "profile_facts",
  student_usage: "student_usage",
  student_flags: "student_flags",
  chat_gap_counts: "chat_gap_counts",
  // vc-admin-control S2 (src/admin-store.ts). The Admin Console's own data, none of it student data, none of it TTL'd.
  // admin_users: console logins (hash, role). sources: knowledge-source config + the encrypted secret triple. source_artifacts: the
  // synced schema map / navigation catalogue (never rows). audit_log: append-only record of console writes. turn_usage: one text-free
  // row per chat or voice turn (HMAC student key, tokens, cost, latency). All are ERASURE_EXEMPT_COLLECTIONS with a reason.
  admin_users: "admin_users",
  sources: "sources",
  source_artifacts: "source_artifacts",
  audit_log: "audit_log",
  turn_usage: "turn_usage",
  // 28 Dec (feature 26): per-site marks of test students by keyed hash ({ _id: site:key, siteId, studentKey, markedBy, markedAt }); no plain id.
  test_accounts: "test_accounts",
  // unified-history (unit E): one student across both sites. vc_persons: one row per VC person (random id, status, merge marker; no
  // student id, so nothing to erase). vc_person_links: one row per site account (tenantId, studentId, vcPersonId), written through that
  // site's tenant-scoped Db so a site's erasure removes its own link. Both live only in the virtual_counsellor database.
  vc_persons: "vc_persons",
  vc_person_links: "vc_person_links",
  // G6 part 2B: at most one short arrival note per site account ({ _id: studentId, studentId, label, path, createdAt, expiresAt }), written
  // through that site's tenant-scoped Db when the other site offered a switch to this site's university search. Read once, then deleted.
  vc_arrivals: "vc_arrivals",
  // Row 23 (23 Dec): the student's own application drafts, one document per site account ({ _id: studentId, studentId, rev, drafts }), written
  // through that site's tenant-scoped Db. At most 5 drafts of 10 versions; erased and exported with the student.
  vc_application_drafts: "vc_application_drafts",
  // T-050 (28 Dec): one counsellor's thumb on one live card, keyed by (student, session, card, counsellor). Ids, card kind, value and a
  // fixed-list reason only: no student words, no card text. Erased and exported with the student (src/student-logs.ts).
  card_feedback: "card_feedback",
  // 28 Dec, feature 21 (src/handover.ts): "ask a human counsellor", one document per request with a flat studentId; erased and exported with the student; finished ones expire (TTL on expiresAt).
  handover_requests: "handover_requests",
  // Name constants only — owned by the university-kb unit (ARCHITECTURE Q1).
  universities: "universities",
  courses: "courses",
} as const;

export interface StudentDoc {
  _id: string;
  studentId: string;
  createdAt: string;
}

/**
 * One counselling session. `_id` is the sessionId.
 *
 * T-016 / ISS-t-011-rev-5: the scribe writes this row (facts.ts ensureScribeSessionRow) BEFORE its
 * first checkpoint, so every scribe thread is discoverable by B15 erasure/export through
 * `scribeThreadIds`, even a run that ends without an interrupt and even a thread id that is not
 * scribeThreadId(sessionId). A scribe-created row has no `consentId`/`startedAt` yet (the consent
 * gate runs inside the graph, after the row exists), so both are optional; the session-writer that
 * owns the live session (T-008) fills them.
 *
 * T-016 / ISS-t-007-rev-7: `summary` is the COUNSELLOR-APPROVED session summary, written only on an
 * approve/edit decision (facts.ts recordApprovedSessionSummary; B3). `summaryWithheldReason` is set
 * when the model's summary was withheld (B1), in which case `summary` is "" and the withheld text is
 * never stored.
 */
export interface SessionDoc {
  _id: string;
  /** Random identity of this row; absent only on legacy rows. */
  incarnation?: string;
  sessionId: string;
  studentId: string;
  consentId?: string;
  startedAt?: string;
  endedAt?: string;
  /** Every scribe thread run for this session (each added once). */
  scribeThreadIds?: string[];
  summary?: string;
  summaryWithheldReason?: string;
  summaryApprovedAt?: string;
}

/**
 * T-024 / ISS-t-013r-c0-3: one persisted transcript turn (the ScribeTurn the scribe was given,
 * verbatim). `_id` is `${sessionId}:${turnId}` (transcriptTurnDocId), so a fact's citation
 * `{turnId, quote}` plus the session it is sourced_from names exactly one document, and the quote is
 * a span inside its `text` (or `translatedText`) — resolveCitationSpan (facts.ts). Written once,
 * never overwritten ($setOnInsert): the first recorded text is the ground truth.
 */
export interface TranscriptTurnDoc {
  _id: string;
  sessionId: string;
  studentId: string;
  turnId: string;
  speaker: "student" | "counsellor";
  lang: string;
  text: string;
  translatedText: string;
  ts: number;
  recordedAt: string;
}

export function transcriptTurnDocId(sessionId: string, turnId: string): string {
  return `${sessionId}:${turnId}`;
}

/**
 * A stored Fact: the Zod-validated shape plus its Mongo identity fields.
 * D-012: `_id` is a fresh ObjectId hex string per write (identity), and
 * `contentHash` (facts.ts deriveContentHash) is the content used for
 * idempotent-replay detection. `contentHash` is optional only so a legacy doc
 * written before D-012 still types; such a doc never matches a replay and is
 * simply superseded by the next approved write.
 * D-013: `active` is `true` on the open fact for a (studentId, key) and
 * ABSENT on every retired one (never `false`), because the unique partial
 * index filters on `{active: true}`. Optional so legacy docs still type.
 */
export type FactDoc = Fact & { _id: string; studentId: string; contentHash?: string; active?: true };

/** A stored Consent row: the Zod-validated shape plus its Mongo identity field. */
export type ConsentDoc = Consent & { _id: string };

/** A stored Decision (plan.md §4 step 1): the Zod-validated shape plus identity + timestamp. */
export type DecisionDoc = Decision & { _id: string; decidedAt: string };

/**
 * ISS-t-007-rev-8: the atomic, cross-process claim on a scribe thread's approval interrupt.
 * resumeScribe inserts one of these BEFORE resuming the graph; the unique index on `threadId`
 * (INDEX_PLAN) makes a second, concurrent claim fail with 11000, so exactly one counsellor
 * decision can ever be applied per thread. `_id` is the threadId as well.
 * - `decision`: the CounsellorDecision the winner's response resolves to (what a loser is told).
 * - `response`: the winner's validated approval response, kept so crash recovery
 *   (resumeScribe(null)) can apply the claimed decision if the process died after the claim but
 *   before the graph recorded it.
 * - `responseHash`: sha256 of the canonical JSON of `response`; equal hash = the same request.
 * - `studentId`: for B15/T-011 erasure (the doc holds the decision's fact values).
 */
export interface ScribeResolutionDoc {
  _id: string;
  threadId: string;
  studentId: string;
  decision: CounsellorDecision;
  response: Record<string, unknown>;
  responseHash: string;
  claimedAt: string;
  /** Winning server-created edit provenance; data, never an authorization grant. */
  approvalMetadata?: { counsellorId: string; editedAt: string };
  /**
   * T-016 / ISS-t-007-rev-10: the run lease on this thread. Present while a process is invoking the
   * graph for this claim (the winning resume from the moment it inserts the claim, or a
   * resumeScribe(null) recovery that took it with a CAS). A recovery takes it only when it is absent
   * or `expiresAt` has passed, so two recoveries, or a recovery and the in-flight winner, never
   * invoke the same thread concurrently. `expiresAt` = the holder's writer deadline + FENCE_MARGIN_MS
   * (D-016), so a holder that crashed releases it by expiry. ISO-8601 UTC, compared as a string.
   */
  lease?: { token: string; expiresAt: string };
}

/**
 * P1 U7 (contract B24.6): the ONLY thing anonymous mode may persist. `_id` is `${date}:${kind}`; the field set is
 * exactly ANONYMOUS_COUNTER_FIELDS (a test asserts no other field is ever written).
 */
export interface AnonymousCounterDoc {
  _id: string;
  /** UTC calendar day, YYYY-MM-DD. */
  date: string;
  kind: "answered" | "no_answer" | "sign_in_required" | "crisis";
  count: number;
}
export const ANONYMOUS_COUNTER_FIELDS = ["_id", "date", "kind", "count"] as const;

export function anonymousCountersCollection(db: Db): Collection<AnonymousCounterDoc> {
  return db.collection<AnonymousCounterDoc>(COLLECTION_NAMES.anonymous_counters);
}

/**
 * D-177: one guest turn. `_id` is `${chatId}:${seq}`; the stored field set is exactly GUEST_CHAT_LOG_FIELDS (a test asserts no other field is
 * ever written: no IP address, user agent, name or device id).
 */
export interface GuestChatLogDoc {
  _id: string;
  chatId: string;
  /** Turn order within the chat, from 0, assigned by the server. */
  seq: number;
  tenant: string;
  /** The guest's question, raw text. Removed when the chat is claimed (and absent on a chat-level claim marker, seq -1). */
  q?: string;
  /** VC's answer text. Removed on claim. */
  a?: string;
  /** The answer's sources exactly as the response carried them. Removed on claim. */
  sources?: unknown[];
  state: string;
  lang: string;
  crisis: boolean;
  at: Date;
  /** Set on carry-over: a one-way hash of tenant + student. */
  claimedBy?: string;
  claimedAt?: Date;
  /** Set while a claim is in progress (between the claim's tagging step and its strip); removed by the strip. Never present on a finished row. */
  claimToken?: string;
}
export const GUEST_CHAT_LOG_FIELDS = ["_id", "chatId", "seq", "tenant", "q", "a", "sources", "state", "lang", "crisis", "at"] as const;
export const GUEST_CHAT_LOG_RETENTION_DAYS = 30;

export function guestChatLogCollection(db: Db): Collection<GuestChatLogDoc> {
  return db.collection<GuestChatLogDoc>(COLLECTION_NAMES.guest_chat_log);
}

export function studentsCollection(db: Db): Collection<StudentDoc> {
  return db.collection<StudentDoc>(COLLECTION_NAMES.students);
}

export function sessionsCollection(db: Db): Collection<SessionDoc> {
  return db.collection<SessionDoc>(COLLECTION_NAMES.sessions);
}

export function factsCollection(db: Db): Collection<FactDoc> {
  return db.collection<FactDoc>(COLLECTION_NAMES.facts);
}

export function decisionsCollection(db: Db): Collection<DecisionDoc> {
  return db.collection<DecisionDoc>(COLLECTION_NAMES.decisions);
}

export function consentsCollection(db: Db): Collection<ConsentDoc> {
  return db.collection<ConsentDoc>(COLLECTION_NAMES.consents);
}

export function edgesCollection(db: Db): Collection<EdgeDoc> {
  return db.collection<EdgeDoc>(COLLECTION_NAMES.edges);
}

export function scribeResolutionsCollection(db: Db): Collection<ScribeResolutionDoc> {
  return db.collection<ScribeResolutionDoc>(COLLECTION_NAMES.scribe_resolutions);
}

export function sessionTranscriptsCollection(db: Db): Collection<TranscriptTurnDoc> {
  return db.collection<TranscriptTurnDoc>(COLLECTION_NAMES.session_transcripts);
}

/** Validates a candidate Fact against the shared Zod schema before any write. */
export function validateFactForWrite(fact: unknown): Fact {
  return FactSchema.parse(fact);
}

/** Validates a candidate Consent row against the shared Zod schema before any write. */
export function validateConsentForWrite(consent: unknown): Consent {
  return ConsentSchema.parse(consent);
}

/** Validates a candidate Decision against the shared Zod schema before any write. */
export function validateDecisionForWrite(decision: unknown): Decision {
  return DecisionSchema.parse(decision);
}
