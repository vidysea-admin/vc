/**
 * P1 U8 (spec A16b, D-093 6A): chat-proposed profile facts. The engine (or the turn handler) proposes a fact it heard in chat;
 * it is NEVER used until the student confirms it, and the student may correct or erase it. The Pathlynks-supplied profile is
 * not stored here (it comes through a port in apps/api/src/chat.ts and is read live).
 *
 * New file, on purpose: facts.ts holds the counsellor-approved Fact graph (provenance, edges, supersession). This is the
 * student's own lightweight confirm/correct list; the two do not share rows.
 *
 * Values are redacted (names, phones, emails) before they are stored, like every other student text (D-093 6A). One row per
 * (student, key): `_id` is a hash of both, so proposing the same key again never makes a duplicate and never downgrades a
 * confirmed fact. Tenant-scoped Db only; every write is fence-aware.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Collection, Db } from "mongodb";
import { AUTHORITATIVE_PROFILE_KEY, canonicalPreferenceKey, redactPii, type PendingProfileChange } from "@vc/schemas";
import { assertStudentNotFenced, StudentFencedError } from "./erasure.js";
import { COLLECTION_NAMES } from "./collections.js";
import { fencedStudentWrite, getChatThread, requireNonEmptyFields, requireScopedDb } from "./chat-threads.js";

export type ProfileFactStatus = "proposed" | "confirmed";

export interface ProfileFactDoc {
  _id: string;
  factId: string;
  studentId: string;
  key: string;
  /** Redacted. English by definition (D-104): the student knowledge graph is English. */
  value: string;
  /** p1-lk6 (additive, optional): the student's own words the value came from, in their ORIGINAL language and script. Redacted like `value`. */
  quote?: string;
  /** p1-lk6 (additive, optional): the language label of `quote` (a BCP 47 style tag such as "hi"). Absent when unknown. */
  sourceLang?: string;
  status: ProfileFactStatus;
  source: "chat";
  threadId?: string;
  turnId?: string;
  proposedAt: string;
  decidedAt?: string;
  /** Only an explicit confirmation or correction advances this value version. */
  valueVersion?: number;
  /** Internal, bounded, redacted history. Never include it in model inputs. */
  previousValues?: {version: number; value: string; from: string; until: string}[];
  /** Internal publication metadata, never student-confirmed authority. */
  proposalToken?: string;
  proposalPending?: boolean;
  pendingChange?: PendingProfileChange;
}

export class ProfileFactNotFoundError extends Error {
  constructor() {
    super("ProfileFactNotFoundError: no such fact for this student");
    this.name = "ProfileFactNotFoundError";
  }
}

const factsOf = (db: Db): Collection<ProfileFactDoc> => db.collection<ProfileFactDoc>(COLLECTION_NAMES.profile_facts);
/** A valid ISO cutoff that precedes every turn: "no history is cut". */
const NO_HISTORY_CUT = "1970-01-01T00:00:00.000Z";

// Singular favourite only. A list of hobbies is a separate fact.
const HOBBY_ALIAS = /^(?:(?:favou?rite|current|preferred)[ ._-]*)?hobby$/i;
const CHANGING_PREFERENCE = /^(?:(?:favou?rite|current|preferred|personal)[ ._-]*)?(?:hobb(?:y|ies)|interests?|learning[ ._-]*style|[a-z ._-]*hours[ ._-]*per[ ._-]*week)$/i;
const PREFERENCE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

function preferenceIdentity(key: string) {
  return HOBBY_ALIAS.test(key.trim()) ? "hobby" : canonicalPreferenceKey(key);
}

// 14 Dec: "Doctor" and "doctor" are one value. A text that differs from the saved one only in letter case or spacing
// is not a change, so no "Should I change ... from "Doctor" to "doctor"?" question is raised.
function sameFactValue(saved: string, next: string): boolean {
  const norm = (v: string) => v.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return norm(saved) === norm(next);
}

function currentEnough(f: ProfileFactDoc, now: number): boolean {
  // Legacy rows can still carry aliases such as careerInterest. Apply the same
  // clock to the stored spelling as to the key used for retrieval.
  const key = preferenceIdentity(f.key);
  if (key === null) return false;
  if (!CHANGING_PREFERENCE.test(key)) return true;
  const age = now - Date.parse(f.decidedAt ?? f.proposedAt);
  return age >= 0 && age < PREFERENCE_MAX_AGE_MS;
}

/** Hard cap on one student's fact rows read for dedupe; a student has few, this only bounds a runaway. */
const STUDENT_FACT_CAP = 500;

/** A pending change a reader can act on: not mid-publication, and not a case-only restatement of the saved value. */
function surfacedPending(r: ProfileFactDoc): boolean {
  return r.proposalPending === undefined && r.pendingChange !== undefined && !(r.status === "confirmed" && sameFactValue(r.value, r.pendingChange.value));
}

/**
 * Which of two rows for the same public key is shown. Order: a surfaced pending change (never silently dropped), confirmed,
 * most recently decided (an unparseable date counts as 0), the row stored under the canonical key, then the lower factId.
 * Negative = a wins.
 */
function compareFactRows(a: ProfileFactDoc, b: ProfileFactDoc): number {
  const score = (r: ProfileFactDoc) => [surfacedPending(r) ? 1 : 0, r.status === "confirmed" ? 1 : 0, Date.parse(r.decidedAt ?? r.proposedAt) || 0, r.key === preferenceIdentity(r.key) ? 1 : 0];
  const x = score(a), y = score(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i]! - x[i]!;
  return a.factId < b.factId ? -1 : a.factId > b.factId ? 1 : 0;
}

/** Every row of this student whose key folds to the same public key as `key` (the canonical row and legacy aliases). */
async function sameKeyRows(db: Db, studentId: string, key: string): Promise<ProfileFactDoc[]> {
  const identity = preferenceIdentity(key);
  if (identity === null) return [];
  const rows = await factsOf(db).find({ studentId, key: { $type: "string" } } as never).limit(STUDENT_FACT_CAP).toArray();
  return rows.filter(r => r.studentId === studentId && preferenceIdentity(r.key) === identity);
}

export function profileFactId(studentId: string, key: string): string {
  const canonical = preferenceIdentity(key);
  if (canonical === null) throw new TypeError("profileFactId: authoritative account field");
  return createHash("sha256").update(`${studentId}\u0000${canonical}`).digest("hex").slice(0, 32);
}

function checkValue(raw: string, caller: string): string {
  if (typeof raw !== "string") throw new Error(`${caller}: value must be a string`);
  const value = redactPii(raw.trim()).text;
  if (value === "" || value.length > 1000) throw new Error(`${caller}: value must be 1-1000 characters`);
  return value;
}

/** Longest quote kept after redaction; a longer one is not a snippet and is left out. */
export const MAX_PROFILE_FACT_QUOTE = 1000;
const SOURCE_LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** The optional quote and language label as stored fields: redacted, and left out (never an error) when unusable, so a bad quote cannot cost the fact. */
function checkSource(input: { quote?: string; sourceLang?: string }): { quote?: string; sourceLang?: string } {
  const quote = typeof input.quote === "string" ? redactPii(input.quote.trim()).text : "";
  if (quote === "" || quote.length > MAX_PROFILE_FACT_QUOTE) return {};
  return {
    quote,
    ...(typeof input.sourceLang === "string" && input.sourceLang.length <= 35 && SOURCE_LANG_RE.test(input.sourceLang) ? { sourceLang: input.sourceLang } : {}),
  };
}

export interface ProposeProfileFactInput {
  expectedRevision?:string;
  studentId: string;
  key: string;
  value: string;
  /** p1-lk6: the student's original-language words behind `value`. Optional; redacted before it is stored. */
  quote?: string;
  /** p1-lk6: the language label of `quote`. Optional; stored only together with a usable quote. */
  sourceLang?: string;
  threadId?: string;
  turnId?: string;
}

/** Stage one bounded candidate without replacing the active confirmed value or its provenance. */
export async function proposeProfileFact(db: Db, input: ProposeProfileFactInput, options: { now?: Date } = {}): Promise<ProfileFactDoc | null> {
  requireScopedDb(db, "proposeProfileFact");
  requireNonEmptyFields({ studentId: input.studentId, key: input.key }, "proposeProfileFact");
  if (input.threadId && (await getChatThread(db,{studentId:input.studentId,threadId:input.threadId}))?.textStored === false) return null;
  if (input.key.length > 128) throw new Error("proposeProfileFact: key must be at most 128 characters");
  const value = checkValue(input.value, "proposeProfileFact");
  // The key is model-chosen text too (p1-u8r low): a phone number or email in it is redacted like the value. Keys a model keeps stable are unchanged.
  const key = preferenceIdentity(redactPii(input.key).text);
  if (key === null) throw new TypeError("proposeProfileFact: authoritative account field");
  // A legacy row stored under an alias has its own id. The change goes on THAT row, never a second one the reader would hide.
  const siblings = (await sameKeyRows(db, input.studentId, key)).sort(compareFactRows);
  // A saved row comes before one that only waits: a new value beside a saved one is a change of it, never a new detail.
  const factId = (siblings.find(r => r.status === "confirmed") ?? siblings[0])?.factId ?? profileFactId(input.studentId, key);
  const at = (options.now ?? new Date()).toISOString();
  const origin = {
    ...(input.threadId === undefined ? {} : { threadId: input.threadId }),
    ...(input.turnId === undefined ? {} : { turnId: input.turnId }),
  };
  const source = checkSource(input);
  const expectedRevision = input.expectedRevision ?? await readStudentMemoryRevision(db,input.studentId);
  if(expectedRevision !== await readStudentMemoryRevision(db,input.studentId))return null;
  const existing = await factsOf(db).findOne({ _id: factId, studentId: input.studentId } as never);
  const proposalToken=randomUUID();
  const pendingChange: PendingProfileChange = { candidateId: randomUUID(), version: randomUUID(), value, proposedAt: at, ...source, ...origin };
  const created: string[] = [];
  let wroteProposal = false;
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      const res = await factsOf(db).updateOne(
        { _id: factId, studentId: input.studentId } as never,
        { $setOnInsert: { factId, key, value, ...source, status: "proposed", source: "chat", proposedAt: at, pendingChange, proposalToken, proposalPending: true, ...origin } } as never,
        { upsert: true, ...op },
      );
      if (res.upsertedCount === 1) {
        created.push(factId);
        wroteProposal = true;
        return;
      }
      if (!existing) return;
      if (existing.status === "confirmed" && sameFactValue(existing.value, value) && currentEnough(existing, Date.parse(at))) {
        // The student restated the saved value: a different change still waiting is dropped, as a "no" would drop it.
        if (existing.pendingChange) await factsOf(db).updateOne(
          { _id: factId, studentId: input.studentId, status: "confirmed", proposalToken: existing.proposalToken ?? { $exists: false },
            "pendingChange.candidateId": existing.pendingChange.candidateId } as never,
          { $set: { proposalToken }, $unset: { pendingChange: "", proposalPending: "" } } as never, op);
        return;
      }
      const updated = await factsOf(db).updateOne(
        { _id: factId, studentId: input.studentId, status: existing.status,
          proposalToken: existing.proposalToken ?? { $exists: false }, decidedAt: existing.decidedAt ?? { $exists: false } } as never,
        // The quote belongs to the value it supports: the newer value brings its own, or none (a stale quote must not stay beside it).
        { $set: { pendingChange, proposalToken, proposalPending: true, ...(existing.status === "proposed" ? { value, ...source, proposedAt: at, ...origin } : {}) },
          ...(existing.status === "proposed" ? { $unset: { ...(source.quote === undefined ? { quote: "", sourceLang: "" } : {}), ...(input.threadId === undefined ? { threadId: "" } : {}), ...(input.turnId === undefined ? { turnId: "" } : {}) } } : {}) } as never,
        op,
      );
      wroteProposal = updated.matchedCount === 1;
    },
    () => (created.length === 0 ? Promise.resolve() : factsOf(db).deleteMany({ _id: { $in: created }, studentId: input.studentId, proposalToken } as never)),
  );
  const discardProposal = async () => {
    // Reserve durable uncertainty BEFORE compensation. A failed/ambiguous delete
    // cannot reopen memory; independent cleanups cannot clear each other's count.
    const markers = db.collection(COLLECTION_NAMES.student_usage);
    const markerFilter = { _id: "memory:" + input.studentId, studentId: input.studentId };
    const undoMarker = async () => {
      try { await assertStudentNotFenced(db, input.studentId); }
      catch (err) {
        if (!(err instanceof StudentFencedError)) throw err;
        await markers.deleteMany(markerFilter as never);
      }
    };
    await fencedStudentWrite(db, input.studentId, op => markers.updateOne(markerFilter as never,
      // S13 fix A5: a discard is not an explicit forget, so it must not cut history. But it leaves a non-empty revision, and readStudentMemorySnapshot
      // treats a non-empty revision WITHOUT a valid cutoff as unusable history (fail closed), which would drop a new student's short-term context for good.
      // $max with the epoch sets the cutoff only when it is missing (a new marker, or a publication-only one) and never lowers a real decision cutoff.
      { $inc: { pendingCompensations: 1 }, $set: { revision: randomUUID() }, $max: { historyAfter: NO_HISTORY_CUT } } as never,
      { upsert: true, ...op }), undoMarker);
    await fencedStudentWrite(db, input.studentId, async op => {
      await factsOf(db).deleteMany({ _id: factId, studentId: input.studentId, status: "proposed", proposalToken } as never, op);
      await factsOf(db).updateOne({ _id: factId, studentId: input.studentId, status: "confirmed", proposalToken } as never,
        { $unset: { pendingChange: "", proposalPending: "" } } as never, op);
    }, async () => undefined);
    const completed = await fencedStudentWrite(db, input.studentId, op => markers.updateOne(
      { ...markerFilter, pendingCompensations: { $gte: 1 } } as never,
      { $inc: { pendingCompensations: -1 }, $set: { revision: randomUUID() } } as never, op), undoMarker);
    if (completed.matchedCount !== 1) throw new Error("StudentMemoryRevisionPending: proposal cleanup unavailable");
  };
  // A decision can start after the pre-check but before this write. A pending/error
  // revision is a refusal too: remove only this writer's proposed row before failing.
  let currentRevision: string;
  try {
    currentRevision = await readStudentMemoryRevision(db, input.studentId);
  } catch (err) {
    await discardProposal();
    throw err;
  }
  if (expectedRevision !== currentRevision || (input.threadId && (await getChatThread(db,{studentId:input.studentId,threadId:input.threadId}))?.textStored === false)) {
    await discardProposal();
    return null;
  }
  if (wroteProposal) {
    // Unverified writes stay hidden even if reserving cleanup uncertainty fails.
    // This CAS cannot republish a row deleted/corrected/replaced during validation.
    const published = await fencedStudentWrite(db, input.studentId, op => factsOf(db).updateOne(
      { _id: factId, studentId: input.studentId, proposalToken, proposalPending: true } as never,
      { $unset: { proposalPending: "" } } as never, op),
      async () => {
        await factsOf(db).deleteMany({ _id: factId, studentId: input.studentId, status: "proposed", proposalToken } as never);
        await factsOf(db).updateOne({ _id: factId, studentId: input.studentId, status: "confirmed", proposalToken } as never, { $unset: { pendingChange: "", proposalPending: "" } } as never);
      });
    if (published.matchedCount !== 1) return null;
  }
  const row = await factsOf(db).findOne({ _id: factId, studentId: input.studentId, proposalPending: { $exists: false } } as never);
  return row as ProfileFactDoc;
}

export async function listProfileFacts(db: Db, input: { studentId: string; limit?: number; after?: string; status?: ProfileFactStatus; forContext?: boolean; pendingIn?: string }): Promise<ProfileFactDoc[]> {
  requireScopedDb(db, "listProfileFacts");
  requireNonEmptyFields({studentId:input.studentId}, "listProfileFacts");
  await assertStudentNotFenced(db,input.studentId);
  const limit=input.limit??20;if(!Number.isInteger(limit)||limit<1||limit>21)throw new TypeError("Invalid fact limit");
  const markers = db.collection(COLLECTION_NAMES.student_usage);
  const markerFilter = { _id: "memory:" + input.studentId, studentId: input.studentId };
  const before = await markers.findOne(markerFilter as never);
  if (before?.pendingCompensations !== undefined && before.pendingCompensations !== 0) throw new Error("StudentMemoryRevisionPending: proposal cleanup pending or unavailable");
  // Filter before the bounded page: legacy account rows must neither consume a
  // preference slot nor hide the continuation cursor from profile/context readers.
  // The profile UI pages by factId. Only the bounded context reader uses decision order.
  if (input.forContext && (input.status !== "confirmed" || input.after !== undefined))
    throw new TypeError("Invalid context page");
  const baseFilter = { studentId: input.studentId, key: { $type: "string", $not: AUTHORITATIVE_PROFILE_KEY }, $or: [{status:"confirmed"},{proposalPending: { $exists: false }}] };
  // Context reader: unchanged, a decision-time sort then the cap. Profile reader: dedupe over the student's whole set first, then
  // the factId cursor and limit, so a duplicate can neither shrink the page nor appear on two pages.
  const raw = await factsOf(db).find((input.forContext
    ? { ...baseFilter, ...(input.status?{status:input.status}:{}), ...(input.after?{factId:{$gt:input.after}}:{}) }
    : baseFilter) as never).sort(input.forContext ? {decidedAt:-1, factId:1} : {factId:1}).limit(input.forContext ? limit : STUDENT_FACT_CAP).toArray();
  const after = await markers.findOne(markerFilter as never);
  if (after?.pendingCompensations !== undefined && after.pendingCompensations !== 0) throw new Error("StudentMemoryRevisionPending: proposal cleanup pending or unavailable");
  await assertStudentNotFenced(db,input.studentId);
  let visible = raw.filter(row => canonicalPreferenceKey(row.key) !== null);
  if (!input.forContext) {
    // 14 Dec: legacy rows stored under an alias ("intended_career") and the canonical row ("career_goal") are one public fact.
    const groups = new Map<string, ProfileFactDoc[]>();
    for (const row of visible) {
      const id = preferenceIdentity(row.key) as string;
      groups.set(id, [...(groups.get(id) ?? []), row]);
    }
    // 14 Dec (live 00185): a row that only restates, in another case, the value the reader shows as saved is not a change.
    // "Saved" is the shown confirmed row only (the newest decision, same tie-break as below), never an older sibling.
    // A proposed row of that kind is dropped, and so is a proposed row made before that decision (overtaken, so it cannot
    // resurface later as an offer the student never saw); a confirmed row loses a restating or overtaken pending change.
    const shownSaved = new Map<string, ProfileFactDoc>();
    for (const [id, group] of groups) {
      const saved = group.filter(r => r.status === "confirmed").map(r => { const { pendingChange: _p, proposalPending: _q, ...bare } = r; return bare as ProfileFactDoc; })
        .sort(compareFactRows)[0];
      if (saved) shownSaved.set(id, saved);
    }
    // An unreadable time is unknown (NaN), so it never marks a proposal as overtaken; the saved row's decision time falls
    // back to its proposal time, as compareFactRows does. An overtaken pending change on an older confirmed sibling is
    // dropped too, so the older row cannot outrank the shown saved value with a stale offer.
    const time = (v: string | undefined) => Date.parse(v ?? "");
    visible = visible.flatMap(row => {
      const saved = shownSaved.get(preferenceIdentity(row.key) as string);
      const next = row.pendingChange?.value ?? (row.status === "confirmed" ? undefined : row.value);
      if (next === undefined || saved === undefined) return [row];
      const overtaken = saved.factId !== row.factId
        && time(row.pendingChange?.proposedAt ?? row.proposedAt) < time(saved.decidedAt ?? saved.proposedAt);
      if (!overtaken && !sameFactValue(saved.value, next)) return [row];
      if (row.status !== "confirmed") return [];
      const { pendingChange: _restated, proposalPending: _pending, ...kept } = row;
      return [kept as ProfileFactDoc];
    });
    const best = new Map<string, ProfileFactDoc>();
    for (const row of visible) {
      const id = preferenceIdentity(row.key) as string;
      const cur = best.get(id);
      if (!cur || compareFactRows(row, cur) < 0) best.set(id, row);
    }
    visible = visible.filter(row => best.get(preferenceIdentity(row.key) as string) === row)
      .filter(row => (input.status === undefined || row.status === input.status) && (input.after === undefined || row.factId > input.after))
      // 22 Dec: only the rows with a change waiting in this chat, so more than a page of saved details never hides one.
      .filter(row => input.pendingIn === undefined || row.pendingChange?.threadId === input.pendingIn)
      .slice(0, limit);
  }
  return visible.map(row => {
    // 14 Dec: a change stored before the case fix ("Doctor" -> "doctor") is the saved value, so no reader offers it.
    if (row.proposalPending === undefined && row.status === "confirmed" && row.pendingChange && sameFactValue(row.value, row.pendingChange.value)) {
      const { pendingChange: _same, ...kept } = row;
      return kept;
    }
    if (row.proposalPending === undefined) return row;
    const { pendingChange: _candidate, proposalPending: _pending, ...active } = row;
    return active;
  });
}

/** The decision-time sort precedes the cap. Profile cursor pagination remains independent.
 * Retain only the most recent spelling of each preference, even if it has expired.
 */
export async function recentProfileFacts(db: Db, studentId: string, now: number): Promise<ProfileFactDoc[]> {
  return (await recentProfileFactWindow(db, studentId, now)).active;
}

/** Preserve ordering evidence before eligibility and policy caps. An excluded newer
 * decision must not make another site's earlier answer look current. */
export async function recentProfileFactWindow(db: Db, studentId: string, now: number) {
  const rows = await listProfileFacts(db, {studentId, status:"confirmed", limit:21, forContext:true});
  const latest = new Map<string, number>();
  const active: ProfileFactDoc[] = [];
  for (const row of rows) {
    const key = preferenceIdentity(row.key);
    if (key === null || latest.has(key)) continue;
    latest.set(key, Date.parse(row.decidedAt ?? ""));
    if (currentEnough(row, now)) active.push({...row,key});
  }
  return {active, latest, full: rows.length === 21};
}

export interface DecideProfileFactInput {
  studentId: string;
  factId: string;
  action: "confirm" | "correct" | "erase" | "reject";
  candidateId?: string;
  expectedVersion?: string;
  threadId?: string;
  /** HTTP controls require the current candidate's originating owned thread. */
  requireCandidateThread?: boolean;
  /** Required for `correct`; for `confirm`, binds the value displayed to the student. */
  value?: string;
}

/** The student's decision on one fact. Returns the updated row, or null after an erase. */
export async function decideProfileFact(db: Db, input: DecideProfileFactInput, options: { now?: Date } = {}): Promise<ProfileFactDoc | null> {
  requireScopedDb(db, "decideProfileFact");
  requireNonEmptyFields({ studentId: input.studentId, factId: input.factId }, "decideProfileFact");
  const markers = db.collection(COLLECTION_NAMES.student_usage);
  const markerFilter = { _id: "memory:" + input.studentId, studentId: input.studentId };
  const marker = await markers.findOne(markerFilter as never);
  if (marker?.pendingCompensations !== undefined && marker.pendingCompensations !== 0) throw new Error("StudentMemoryRevisionPending: proposal cleanup pending or unavailable");
  const filter = { _id: input.factId, studentId: input.studentId };
  const existing = await factsOf(db).findOne(filter);
  if (!existing) throw new ProfileFactNotFoundError();
  if (input.action !== "erase" && canonicalPreferenceKey(existing.key) === null) throw new TypeError("decideProfileFact: authoritative account field");
  if (!["confirm", "correct", "erase", "reject"].includes(input.action)) throw new TypeError("Invalid profile decision");
  const candidate = existing.pendingChange;
  const boundDecision = input.action === "confirm" || input.action === "reject";
  const hasRef = input.candidateId !== undefined || input.expectedVersion !== undefined;
  const needsRef = input.action === "reject" || (input.action === "confirm" && existing.status === "confirmed" && candidate !== undefined);
  if (boundDecision && (needsRef || hasRef) && input.requireCandidateThread
    && (!input.threadId || !candidate || candidate.threadId !== input.threadId)) throw new TypeError("ProfileFactChanged");
  if (boundDecision && (existing.proposalPending !== undefined
    || ((needsRef || hasRef) && (!candidate || input.candidateId !== candidate.candidateId || input.expectedVersion !== candidate.version || input.value !== candidate.value))
    || (!needsRef && !hasRef && input.value !== undefined && input.value !== existing.value))) throw new TypeError("ProfileFactChanged");
  const at = (options.now ?? new Date()).toISOString();
  const corrected = input.action === "correct";
  const acceptingCandidate = input.action === "confirm" && candidate !== undefined;
  const set: Record<string, unknown> = { status: "confirmed", decidedAt: at, proposalToken: randomUUID() };
  const unset: Record<string, string> = { pendingChange: "", proposalPending: "" };
  if (corrected || acceptingCandidate) {
    const raw = corrected ? input.value : candidate!.value;
    if (raw === undefined) throw new Error("decideProfileFact: correct needs a value");
    set.value = checkValue(raw, "decideProfileFact");
    for (const field of ["quote", "sourceLang", "threadId", "turnId"] as const) {
      if (acceptingCandidate && candidate![field] !== undefined) set[field] = candidate![field];
      else unset[field] = "";
    }
  }
  if (input.action === "confirm" || corrected) {
    const currentVersion = existing.valueVersion ?? (existing.status === "confirmed" ? 1 : 0);
    const changed = existing.status !== "confirmed" || (set.value ?? existing.value) !== existing.value;
    set.valueVersion = currentVersion + Number(changed);
    if (corrected) {
      // Correction invalidates the old information. It is not a preference change.
      unset.previousValues = "";
    } else if (changed && existing.status === "confirmed") {
      // Keep history on the same scoped row so export, forget and erasure cover it.
      set.previousValues = [...(existing.previousValues ?? []), {
        version: currentVersion, value: existing.value, from: existing.decidedAt ?? existing.proposedAt, until: at,
      }].slice(-5);
    }
  }
  const snapshotFilter = {
    ...filter, value: existing.value, status: existing.status, proposedAt: existing.proposedAt,
    proposalToken: existing.proposalToken ?? { $exists: false },
    decidedAt: existing.decidedAt ?? { $exists: false },
    ...(boundDecision ? { proposalPending: { $exists: false },
      "pendingChange.candidateId": candidate?.candidateId ?? { $exists: false },
      "pendingChange.version": candidate?.version ?? { $exists: false } } : {}),
  };
  // Metadata only: no prior value/quote. Atomic increments retain pending state for
  // overlapping decisions across processes; a boolean would reopen after the first.
  // On ambiguous/error writes keep the marker pending. Only a real erasure fence
  // may remove it, including a late write after a fenced writer's deadline.
  const undoMarker = async () => {
    try { await assertStudentNotFenced(db, input.studentId); }
    catch (err) {
      if (!(err instanceof StudentFencedError)) throw err;
      await markers.deleteMany(markerFilter as never);
    }
  };
  await fencedStudentWrite(db, input.studentId, (op) => markers.updateOne(
    markerFilter as never,
    { $inc: { pendingDecisions: 1 }, $set: { revision: randomUUID() } } as never,
    { upsert: true, ...op },
  ), undoMarker);
  // Do not complete in finally: an uncertain mutation must never reopen old data.
  // A prepared answer can be released only by its owning user-row CAS. Revoke
  // that permission before this decision completes; failed cleanup remains dark.
  const turns = db.collection(COLLECTION_NAMES.chat_turns);
  for await (const turn of turns.find({ studentId: input.studentId, role: "user", publication: "pending", publicationLease: { $exists: true } } as never)) {
    await turns.updateOne({ _id: turn._id, studentId: input.studentId, publication: "pending", publicationLease: turn.publicationLease } as never,
      { $set: { publication: "invalidated" } } as never);
  }
  let conflict = false;
  if (input.action === "erase" || (input.action === "reject" && existing.status === "proposed")) {
    // Legacy accounts can have distinct ids for the same singular hobby.
    // Forget must also cover the older spellings, scoped to this student.
    const eraseFilter = HOBBY_ALIAS.test(existing.key)
      ? { studentId: input.studentId, key: { $regex: HOBBY_ALIAS } } : filter;
    // The same public key can hide older rows under alias spellings (career_goal / intended_career). Erase removes them all, and a
    // rejected proposal removes the older proposed aliases, so nothing old resurfaces behind the row the student just dismissed.
    const aliasIds = HOBBY_ALIAS.test(existing.key) ? [] : (await sameKeyRows(db, input.studentId, existing.key))
      .filter(r => r.factId !== existing.factId && (input.action === "erase" || r.status === "proposed")).map(r => r._id);
    const removed = await fencedStudentWrite(db, input.studentId, async op => {
      const res = await factsOf(db).deleteMany((input.action === "erase" ? eraseFilter : snapshotFilter) as never, op);
      if (aliasIds.length > 0 && (input.action === "erase" || res.deletedCount === 1))
        await factsOf(db).deleteMany({ studentId: input.studentId, _id: { $in: aliasIds } } as never, op);
      return res;
    }, async () => undefined);
    conflict = input.action === "reject" && removed.deletedCount !== 1;
  } else {
    const updated = await fencedStudentWrite(db, input.studentId, op => factsOf(db).updateOne(
      snapshotFilter as never,
      input.action === "reject"
        ? { $set: { proposalToken: randomUUID() }, $unset: { pendingChange: "", proposalPending: "" } } as never
        : { $set: set, $unset: unset } as never, op), async () => undefined);
    conflict = updated.matchedCount !== 1;
  }
  const completed = await fencedStudentWrite(db, input.studentId, (op) => markers.updateOne(
    { ...markerFilter, pendingDecisions: { $gte: 1 } } as never,
    { $inc: { pendingDecisions: -1 }, $set: { revision: randomUUID() },
      ...(conflict ? {} : { $max: { historyAfter: (options.now ?? new Date()).toISOString() } }) } as never,
    op,
  ), undoMarker);
  if (completed.matchedCount !== 1) throw new Error("StudentMemoryRevisionPending: decision marker unavailable");
  // A definite CAS miss performed no mutation: release only this reservation.
  // An exception/timeout above deliberately never reaches this completion.
  if (conflict) throw new TypeError("ProfileFactChanged");
  return input.action === "erase" ? null : factsOf(db).findOne(filter);
}


/** Durable invalidation identity is separate from the monotonic explicit-decision history barrier. */
export async function readStudentMemorySnapshot(db: Db, studentId: string): Promise<{revision: string; historyAfter: string | null; historyUsable: boolean}> {
  requireScopedDb(db, "readStudentMemorySnapshot");
  requireNonEmptyFields({ studentId }, "readStudentMemorySnapshot");
  await assertStudentNotFenced(db, studentId);
  const row = await db.collection(COLLECTION_NAMES.student_usage).findOne({ _id: "memory:" + studentId, studentId } as never);
  await assertStudentNotFenced(db, studentId);
  if (!row) return { revision: "", historyAfter: null, historyUsable: true };
  const pending = row.pendingDecisions === undefined ? 0 : row.pendingDecisions;
  const cleanup = row.pendingCompensations === undefined ? 0 : row.pendingCompensations;
  if (row.publicationOnly === true && row.revision === undefined && pending === 0 && cleanup === 0) {
    return { revision: "", historyAfter: null, historyUsable: true };
  }
  if (!Number.isSafeInteger(pending) || pending !== 0 || !Number.isSafeInteger(cleanup) || cleanup !== 0 || typeof row.revision !== "string" || row.revision === "") {
    throw new Error("StudentMemoryRevisionPending: memory decision pending or unavailable");
  }
  const validCutoff = typeof row.historyAfter === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.historyAfter)
    && Number.isFinite(Date.parse(row.historyAfter)) && new Date(row.historyAfter).toISOString() === row.historyAfter;
  return { revision: row.revision, historyAfter: validCutoff ? row.historyAfter as string : null, historyUsable: validCutoff };
}

/** Compatibility wrapper: callers needing dialogue context must use the validated snapshot barrier. */
export async function readStudentMemoryRevision(db: Db, studentId: string): Promise<string> {
  return (await readStudentMemorySnapshot(db, studentId)).revision;
}
