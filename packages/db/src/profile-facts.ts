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
 * confirmed fact. 23 Dec 2026: interests, hobbies, activities and skills are lists; another one is a row of its own (`additional`).
 * Tenant-scoped Db only; every write is fence-aware.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Collection, Db } from "mongodb";
import { AUTHORITATIVE_PROFILE_KEY, canonicalPreferenceKey, listedDetailGroup, redactPii, sameListedDetail, oneValueSister, sameSisterValue, sisterFieldGroup, type PendingProfileChange } from "@vc/schemas";
import { assertStudentNotFenced, FENCED_WRITER_DEADLINE_MS, StudentFencedError } from "./erasure.js";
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
  /** One more value of a list detail (a second interest), beside the row the key alone names. Never set on a detail with one value. */
  additional?: true;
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

/** What a row is about for the readers: rows of one key are one detail (legacy aliases), but each added interest or skill is a detail of its own. */
function rowIdentity(row: ProfileFactDoc): string | null {
  const identity = preferenceIdentity(row.key);
  return identity === null || row.additional !== true ? identity : `${identity}\u0000${row.factId}`;
}

// 14 Dec: "Doctor" and "doctor" are one value. A text that differs from the saved one only in letter case or spacing
// is not a change, so no "Should I change ... from "Doctor" to "doctor"?" question is raised.
// 28 Dec: the same value told with equal or LESS detail is no change either: the period left out ("25 lakh" for "25 lakh a year"), the rupee mark,
// or a bracket left out ("Germany" for "Germany (Munich)"). Another amount, another period ("in total", "a month") or MORE detail still is a change.
// A named foreign currency is part of the value: a missing currency equals only a saved rupee (or none), and one foreign currency never equals another.
const NO_LETTER_BEFORE = "(?<![\\p{L}\\p{M}\\p{N}])", NO_LETTER_AFTER = "(?![\\p{L}\\p{M}\\p{N}])";
const word = (alt: string) => new RegExp(`${NO_LETTER_BEFORE}(?:${alt})${NO_LETTER_AFTER}`, "u");
const CURRENCIES: readonly [string, RegExp][] = [
  ["cad", new RegExp(`c\\$|can\\$|${word("cad|canadian\\s+dollars?").source}`, "u")], ["aud", new RegExp(`a\\$|${word("aud|australian\\s+dollars?").source}`, "u")],
  ["usd", new RegExp(`\\$|${word("usd|us\\s+dollars?|dollars?").source}`, "u")], ["eur", new RegExp(`€|${word("eur|euros?").source}`, "u")], ["gbp", new RegExp(`£|${word("gbp|pounds?").source}`, "u")],
  ["", new RegExp(`₹|${word("rs\\.?|inr|rupees?|rupaye").source}`, "u")], // rupees are the default: no mark and a rupee mark say the same
];
const PERIODS: readonly [string, RegExp][] = [
  ["y", word("(?:a|per|each|every)\\s*(?:year|yr|annum)|(?:har\\s+)?saal(?:\\s+ka)?|saalana|salana|yearly|annually|annual|p\\.?a\\.?|हर\\s+साल|साल(?:\\s+का)?|सालाना")],
  ["m", word("(?:a|per|each|every)\\s*(?:month|mo)|(?:har\\s+)?(?:mahine|mahina)(?:\\s+ka)?|monthly|हर\\s+महीने|महीने(?:\\s+का)?|महीना")],
  ["s", word("(?:a|per|each|every)\\s*semester|हर\\s+सेमेस्टर")],
];
const SLASH_PERIOD = /\/\s*(year|yr|month|mo)(?![\p{L}])/u;
function sameFactValue(saved: string, next: string): boolean {
  const norm = (v: string) => v.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  if (norm(saved) === norm(next)) return true;
  const parts = (v: string) => {
    let t = norm(v).replace(/(?<![\d,])\d{1,3}(?:,\d{2,3})*,\d{3}(?![\d,])/g, n => n.replaceAll(",", "")); // "25,000" and "25,00,000"; not a list such as "11,12"
    let currency = "";
    for (const [name, re] of CURRENCIES) { const m = re.exec(t); if (m) { if (currency === "") currency = name; t = t.replace(m[0], " "); if (name !== "") break; } }
    const inBrackets = [...t.matchAll(/[(\[]([^)\]]*)[)\]]/g)].map(m => m[1]!.trim()).join(" ");
    t = t.replace(/[(\[][^)\]]*[)\]]/g, " ");
    let unit = "";
    const slash = SLASH_PERIOD.exec(t);
    if (slash) { unit = /^(?:y)/.test(slash[1]!) ? "y" : "m"; t = t.replace(slash[0], " "); }
    else for (const [name, re] of PERIODS) { const m = re.exec(t); if (m) { unit = name; t = t.replace(m[0], " "); break; } }
    const core = t.replace(/[^\p{L}\p{M}\p{N}.+#]+/gu, " ").replace(/\.(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
    return { core, currency, inBrackets: inBrackets.replace(/\s+/g, " "), unit };
  };
  const a = parts(saved), b = parts(next);
  // A saved foreign amount told with no currency is not the same; a foreign one over a rupee or empty saved value is not either.
  return a.core !== "" && a.core === b.core && b.currency === a.currency && (b.unit === "" || b.unit === a.unit) && (b.inBrackets === "" || b.inBrackets === a.inBrackets);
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

async function studentRows(db: Db, studentId: string): Promise<ProfileFactDoc[]> {
  const rows = await factsOf(db).find({ studentId, key: { $type: "string" } } as never).limit(STUDENT_FACT_CAP).toArray();
  return rows.filter(r => r.studentId === studentId);
}

/** Every row of this student whose key folds to the same public key as `key` (the canonical row, legacy aliases and the added ones). */
async function sameKeyRows(db: Db, studentId: string, key: string): Promise<ProfileFactDoc[]> {
  const identity = preferenceIdentity(key);
  if (identity === null) return [];
  return (await studentRows(db, studentId)).filter(r => preferenceIdentity(r.key) === identity);
}

/** 29 Dec: do two details say the same thing? Same list and same listed detail, or sister field names of one meaning with the same value. */
function sameMeaning(a: { key: string; value: string }, b: { key: string; value: string }): boolean {
  const g = listedDetailGroup(a.key);
  if (g !== undefined && listedDetailGroup(b.key) === g && sameListedDetail(a.value, b.value)) return true;
  const m = sisterFieldGroup(a.key);
  return m !== undefined && sisterFieldGroup(b.key) === m && sameSisterValue(m, a.value, b.value);
}

/**
 * 29 Dec: the hidden twins of a row, the ones the list folds into it. `values` are the values the student is deciding about. A row that SAYS one of them
 * (saved or waiting as a new row) is a twin to remove; a row that only has a waiting change saying it keeps its own value and just loses that offer.
 * A row with a different value is never touched. The list fold and every decision use this one function.
 */
function twinsOf(rows: ProfileFactDoc[], row: { factId: string; key: string }, values: string[], waitingOnly = false): { drop: ProfileFactDoc[]; clear: ProfileFactDoc[] } {
  const drop: ProfileFactDoc[] = [], clear: ProfileFactDoc[] = [];
  for (const r of rows) {
    if (r.factId === row.factId) continue;
    if (values.some(v => sameMeaning({ key: row.key, value: v }, r))) { if (!waitingOnly || r.status === "proposed") drop.push(r); }
    else if (r.pendingChange !== undefined && values.some(v => sameMeaning({ key: row.key, value: v }, { key: r.key, value: r.pendingChange!.value }))) clear.push(r);
  }
  return { drop, clear };
}

/** Does this row hold that value of a list detail, saved or still waiting? */
const holdsListed = (r: ProfileFactDoc, value: string): boolean => listedDetailGroup(r.key) !== undefined && sameListedDetail(r.value, value);

/**
 * 23 Dec 2026: the row a chat detail lands on. `replaces` names the saved value being corrected: the row that holds it changes, under any list key. `additional`
 * is one more interest, hobby, activity or skill: a value already there is that row, and a new one gets a row of its own beside the others. Without either
 * (and for a detail that has one value) the row of the key changes, as before. `same` is a saved row that already says it: nothing is offered.
 * 31 Dec (S-29): when the value being corrected is not saved anywhere and the right one is, the right one stays as it is and `wrong` names what stops waiting.
 */
function rowFor(rows: ProfileFactDoc[], studentId: string, key: string, value: string, input: { key: string; additional?: boolean; replaces?: string }): { factId: string; additional?: true; same?: ProfileFactDoc; wrong?: { drop: ProfileFactDoc[]; clear: ProfileFactDoc[] } } {
  const group = listedDetailGroup(input.key); // the key as it came: "favourite_hobby" is stored as "hobby" and still has one value
  const siblings = rows.filter(r => preferenceIdentity(r.key) === key && (group !== undefined || r.additional !== true)).sort(compareFactRows);
  const near = (r: ProfileFactDoc) => preferenceIdentity(r.key) === key ? 0 : listedDetailGroup(r.key) === group ? 1 : 2;
  const saved = (r: ProfileFactDoc) => r.status === "confirmed" ? 0 : 1;
  if (group !== undefined && input.replaces !== undefined) {
    const alike = rows.filter(r => listedDetailGroup(r.key) === group); // a skill never stands in for an interest, nor the other way round
    const right = alike.filter(r => r.status === "confirmed" && holdsListed(r, value)).sort((a, b) => near(a) - near(b) || compareFactRows(a, b))[0];
    if (right && !rows.some(r => r.status === "confirmed" && holdsListed(r, input.replaces!))) return { factId: right.factId, same: right, wrong: {
      drop: alike.filter(r => r.status === "proposed" && holdsListed(r, input.replaces!)),
      clear: alike.filter(r => r.status === "confirmed" && r.pendingChange !== undefined && sameListedDetail(r.pendingChange.value, input.replaces!)),
    } };
    const old = rows.filter(r => holdsListed(r, input.replaces!)).sort((a, b) => saved(a) - saved(b) || near(a) - near(b) || compareFactRows(a, b))[0]
      ?? rows.find(r => listedDetailGroup(r.key) !== undefined && r.pendingChange !== undefined && sameListedDetail(r.pendingChange.value, input.replaces!));
    if (old) return { factId: old.factId };
  }
  if (group !== undefined && input.additional === true) {
    const alike = rows.filter(r => listedDetailGroup(r.key) === group);
    const there = alike.filter(r => holdsListed(r, value)).sort((a, b) => saved(a) - saved(b) || near(a) - near(b) || compareFactRows(a, b))[0];
    if (there) return there.status === "confirmed" ? { factId: there.factId, same: there } : { factId: there.factId };
    const waiting = alike.find(r => r.pendingChange !== undefined && sameListedDetail(r.pendingChange.value, value));
    if (waiting) return { factId: waiting.factId };
    if (siblings.some(r => r.additional !== true)) {
      // The id follows the value, so two tabs saying the same thing meet in one row; a row whose value was corrected since keeps its id, so the next free one is taken.
      const word = value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
      for (let n = 0; ; n++) {
        const factId = createHash("sha256").update([studentId, key, word, ...(n === 0 ? [] : [n])].join("\u0000")).digest("hex").slice(0, 32);
        if (!rows.some(r => r.factId === factId)) return { factId, additional: true };
      }
    }
    return { factId: profileFactId(studentId, key) };
  }
  // A saved row comes before one that only waits: a new value beside a saved one is a change of it, never a new detail.
  return { factId: (siblings.find(r => r.status === "confirmed") ?? siblings[0])?.factId ?? profileFactId(studentId, key) };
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
  /** One more interest, hobby, activity or skill, beside the saved ones. No effect on a detail that has one value. */
  additional?: boolean;
  /** The saved interest, hobby, activity or skill the student corrected; the row that holds it changes. Unknown values are ignored. */
  replaces?: string;
}

/** Only a real erasure fence may remove the memory marker, including a late write after a fenced writer's deadline. */
async function dropMarkerIfFenced(db: Db, studentId: string): Promise<void> {
  try { await assertStudentNotFenced(db, studentId); }
  catch (err) {
    if (!(err instanceof StudentFencedError)) throw err;
    await db.collection(COLLECTION_NAMES.student_usage).deleteMany({ _id: "memory:" + studentId, studentId } as never);
  }
}

/** Far past any fenced writer's deadline: a pending count this old belongs to a write that threw, not to one still running. */
const STALE_MARKER_MS = 5 * FENCED_WRITER_DEADLINE_MS;

/**
 * The student's memory marker. 23 Dec (review): a write that threw never takes its pending count back, and the count closed the memory for good. A caller that gives its clock
 * opens it again once the count is old (or carries no time: rows from before 23 Dec): the count goes to 0 by compare-and-set with a new revision, so an answer prepared before is
 * refused, and an uncertain decision cuts the talk before it like any decision. A fresh count, or one that changed meanwhile, stays closed.
 */
async function memoryMarker(db: Db, studentId: string, now?: Date) {
  const markers = db.collection(COLLECTION_NAMES.student_usage);
  const filter = { _id: "memory:" + studentId, studentId };
  const row = await markers.findOne(filter as never);
  const counts = [row?.pendingDecisions ?? 0, row?.pendingCompensations ?? 0];
  if (now === undefined || !row || counts.every((n) => n === 0) || !counts.every((n) => Number.isSafeInteger(n) && n >= 0)) return row;
  const since = typeof row.pendingSince === "string" ? Date.parse(row.pendingSince) : NaN;
  if (now.getTime() - since < STALE_MARKER_MS) return row;
  if (counts[1] !== 0) {
    // The clean-up that threw left an offer that was never shown. It goes first; if that fails again the memory stays closed.
    const old = (await studentRows(db, studentId)).filter((r) => r.proposalPending !== undefined && !(now.getTime() - Date.parse(r.pendingChange?.proposedAt ?? r.proposedAt) < STALE_MARKER_MS));
    for (const r of old) await fencedStudentWrite(db, studentId, async (op) => {
      const same = { _id: r._id, studentId, status: r.status, proposalPending: true, proposalToken: r.proposalToken ?? { $exists: false } };
      if (r.status === "proposed") await factsOf(db).deleteMany(same as never, op);
      else await factsOf(db).updateOne(same as never, { $unset: { pendingChange: "", proposalPending: "" } } as never, op);
    }, async () => undefined);
  }
  await fencedStudentWrite(db, studentId, (op) => markers.updateOne(
    { ...filter, revision: row.revision ?? { $exists: false }, pendingDecisions: row.pendingDecisions ?? { $exists: false }, pendingCompensations: row.pendingCompensations ?? { $exists: false } } as never,
    { $set: { pendingDecisions: 0, pendingCompensations: 0, revision: randomUUID() }, $max: { historyAfter: counts[0] === 0 ? NO_HISTORY_CUT : now.toISOString() } } as never,
    op), () => dropMarkerIfFenced(db, studentId));
  return markers.findOne(filter as never);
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
  const allRows = await studentRows(db, input.studentId);
  let target = rowFor(allRows, input.studentId, key, value, input);
  // 29 Dec (S-28): the same value under a sister field name ("interest_area" for "interest") is the same detail. When this key has no row yet and a sister row
  // already holds that value (saved, or waiting), the sister row is the one that is said again: nothing new is saved or offered twice.
  const sisters = sisterFieldGroup(key);
  if (sisters !== undefined && !allRows.some(r => r.factId === target.factId)) {
    const sister = allRows.find(r => r.proposalPending === undefined && sisterFieldGroup(r.key) === sisters && (sameSisterValue(sisters, r.value, value) || (r.pendingChange !== undefined && sameSisterValue(sisters, r.pendingChange.value, value))));
    if (sister) target = sister.status === "confirmed" && sameSisterValue(sisters, sister.value, value) ? { factId: sister.factId, same: sister } : { factId: sister.factId };
    else if (oneValueSister(key) !== undefined) {
      // 29 Dec: a stream, a level or a major has ONE value: "commerce" under "study_plan" beside a saved "science" under "stream" is a change of that row, not a second row.
      const one = allRows.filter(r => r.proposalPending === undefined && oneValueSister(r.key) === sisters && canonicalPreferenceKey(r.key) !== null).sort((a, b) => Number(b.status === "confirmed") - Number(a.status === "confirmed") || compareFactRows(a, b))[0];
      if (one) target = { factId: one.factId };
    }
  }
  const factId = target.factId;
  const at = (options.now ?? new Date()).toISOString();
  const origin = {
    ...(input.threadId === undefined ? {} : { threadId: input.threadId }),
    ...(input.turnId === undefined ? {} : { turnId: input.turnId }),
  };
  const source = checkSource(input);
  const expectedRevision = input.expectedRevision ?? await readStudentMemoryRevision(db,input.studentId,options.now);
  if(expectedRevision !== await readStudentMemoryRevision(db,input.studentId,options.now))return null;
  const existing = await factsOf(db).findOne({ _id: factId, studentId: input.studentId } as never);
  const proposalToken=randomUUID();
  // "the Robotics club" beside a saved "school robotics club" says nothing new; one too old to be current is offered again, as a restated value always was.
  const restated = target.same !== undefined && existing !== null && existing.status === "confirmed" && existing.value === target.same.value;
  const pendingChange: PendingProfileChange = { candidateId: randomUUID(), version: randomUUID(), value, proposedAt: at, ...source, ...origin };
  const created: string[] = [];
  let wroteProposal = false;
  await fencedStudentWrite(
    db,
    input.studentId,
    async (op) => {
      // A dropped offer leaves the memory revision alone, as the restated value below does: nothing saved changed, and the answer being written stays valid.
      // The saved row itself is never touched: it is not offered again when it is old, and another change waiting on it stays.
      // 31 Dec (w28): when the saved row changed between the two reads (`restated` is false then), nothing is proposed either: the right value is already saved, and offering it again would be a second, wrong change.
      if (target.wrong) { if (restated) await removeTwins(db, input.studentId, target.wrong.drop, target.wrong.clear, op); return; }
      const res = await factsOf(db).updateOne(
        { _id: factId, studentId: input.studentId } as never,
        { $setOnInsert: { factId, key, value, ...source, status: "proposed", source: "chat", ...(target.additional ? { additional: true } : {}), proposedAt: at, pendingChange, proposalToken, proposalPending: true, ...origin } } as never,
        { upsert: true, ...op },
      );
      if (res.upsertedCount === 1) {
        created.push(factId);
        wroteProposal = true;
        return;
      }
      if (!existing) return;
      if (existing.status === "confirmed" && (restated || sameFactValue(existing.value, value)) && currentEnough(existing, Date.parse(at))) {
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
    const undoMarker = () => dropMarkerIfFenced(db, input.studentId);
    await fencedStudentWrite(db, input.studentId, op => markers.updateOne(markerFilter as never,
      // S13 fix A5: a discard is not an explicit forget, so it must not cut history. But it leaves a non-empty revision, and readStudentMemorySnapshot
      // treats a non-empty revision WITHOUT a valid cutoff as unusable history (fail closed), which would drop a new student's short-term context for good.
      // $max with the epoch sets the cutoff only when it is missing (a new marker, or a publication-only one) and never lowers a real decision cutoff.
      { $inc: { pendingCompensations: 1 }, $set: { revision: randomUUID(), pendingSince: at }, $max: { historyAfter: NO_HISTORY_CUT } } as never,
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

/** `now` (the caller's clock) lets the read open a memory that an old broken write left closed; see `memoryMarker`. */
export async function listProfileFacts(db: Db, input: { studentId: string; limit?: number; after?: string; status?: ProfileFactStatus; forContext?: boolean; pendingIn?: string; factId?: string; now?: Date }): Promise<ProfileFactDoc[]> {
  requireScopedDb(db, "listProfileFacts");
  requireNonEmptyFields({studentId:input.studentId}, "listProfileFacts");
  await assertStudentNotFenced(db,input.studentId);
  const limit=input.limit??20;if(!Number.isInteger(limit)||limit<1||limit>21)throw new TypeError("Invalid fact limit");
  const markers = db.collection(COLLECTION_NAMES.student_usage);
  const markerFilter = { _id: "memory:" + input.studentId, studentId: input.studentId };
  const before = await memoryMarker(db, input.studentId, input.now);
  if (before?.pendingCompensations !== undefined && before.pendingCompensations !== 0) throw new Error("StudentMemoryRevisionPending: proposal cleanup pending or unavailable");
  // Filter before the bounded page: legacy account rows must neither consume a
  // preference slot nor hide the continuation cursor from profile/context readers.
  // The profile UI pages by factId. Only the bounded context reader uses decision order.
  if (input.forContext && (input.status !== "confirmed" || input.after !== undefined))
    throw new TypeError("Invalid context page");
  // `factId` reads one stored row back after a write: that row itself, not the one the dedupe below would show for its detail.
  const baseFilter = { studentId: input.studentId, ...(input.factId === undefined ? {} : { factId: input.factId }), key: { $type: "string", $not: AUTHORITATIVE_PROFILE_KEY }, $or: [{status:"confirmed"},{proposalPending: { $exists: false }}] };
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
      const id = rowIdentity(row) as string;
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
      const saved = shownSaved.get(rowIdentity(row) as string);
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
      const id = rowIdentity(row) as string;
      const cur = best.get(id);
      if (!cur || compareFactRows(row, cur) < 0) best.set(id, row);
    }
    visible = visible.filter(row => best.get(rowIdentity(row) as string) === row);
    // 29 Dec: rows of one list (interests, hobbies, activities) that hold the same thing ("robotics club", "school robotics club", or one under a sister key) are one detail.
    // Nothing is deleted: the stronger row is shown, the other stays stored and is never offered or counted.
    const kept: ProfileFactDoc[] = [];
    for (const row of [...visible].sort((a, b) => Number(b.status === "confirmed") - Number(a.status === "confirmed") || compareFactRows(a, b))) { // 29 Dec: a saved row is shown before a waiting twin of it
      const group = listedDetailGroup(row.key);
      // 29 Dec (S-28): old waiting points saved under sister names of one meaning ("stream" and "study_plan": science) are shown once; Save acts on the row shown.
      const meaning = sisterFieldGroup(row.key);
      const twin = kept.some(k => (group !== undefined && listedDetailGroup(k.key) === group && sameListedDetail(k.value, row.value))
        || (meaning !== undefined && sisterFieldGroup(k.key) === meaning && sameSisterValue(meaning, k.value, row.value)));
      if (!twin) kept.push(row);
    }
    visible = visible.filter(row => kept.includes(row))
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
  const rows = await listProfileFacts(db, {studentId, status:"confirmed", limit:21, forContext:true, now:new Date(now)});
  const latest = new Map<string, number>();
  const seen = new Set<string>();
  const active: ProfileFactDoc[] = [];
  for (const row of rows) {
    const key = preferenceIdentity(row.key), id = rowIdentity(row);
    if (key === null || id === null || seen.has(id)) continue;
    // 29 Dec: the same activity under a sister key or wording is one detail for the model too.
    const group = listedDetailGroup(row.key);
    if (group !== undefined && active.some(a => listedDetailGroup(a.key) === group && sameListedDetail(a.value, row.value))) continue;
    seen.add(id);
    if (!latest.has(key)) latest.set(key, Date.parse(row.decidedAt ?? ""));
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

/** Remove the hidden twins (inside the caller's fenced write, same student only); a row that only waits with the same change just loses that offer.
 *  Each row goes only while it still says what was read: one changed in between is left alone. */
async function removeTwins(db: Db, studentId: string, drop: ProfileFactDoc[], clear: ProfileFactDoc[], op: object): Promise<void> {
  for (const r of drop) await factsOf(db).deleteMany({ _id: r._id, studentId, value: r.value, status: r.status } as never, op as never);
  for (const r of clear) await factsOf(db).updateOne({ _id: r._id, studentId, "pendingChange.candidateId": r.pendingChange!.candidateId } as never, { $set: { proposalToken: randomUUID() }, $unset: { pendingChange: "", proposalPending: "" } } as never, op as never);
}

/** The student's decision on one fact. Returns the updated row, or null after an erase. */
export async function decideProfileFact(db: Db, input: DecideProfileFactInput, options: { now?: Date } = {}): Promise<ProfileFactDoc | null> {
  requireScopedDb(db, "decideProfileFact");
  requireNonEmptyFields({ studentId: input.studentId, factId: input.factId }, "decideProfileFact");
  const markers = db.collection(COLLECTION_NAMES.student_usage);
  const markerFilter = { _id: "memory:" + input.studentId, studentId: input.studentId };
  const marker = await memoryMarker(db, input.studentId, options.now);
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
  const undoMarker = () => dropMarkerIfFenced(db, input.studentId);
  await fencedStudentWrite(db, input.studentId, (op) => markers.updateOne(
    markerFilter as never,
    { $inc: { pendingDecisions: 1 }, $set: { revision: randomUUID(), pendingSince: at } } as never,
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
    // An added interest or hobby is a detail of its own: it goes alone, and it stays when another one is forgotten.
    const alone = existing.additional === true;
    const eraseFilter = HOBBY_ALIAS.test(existing.key) && !alone
      ? { studentId: input.studentId, key: { $regex: HOBBY_ALIAS }, additional: { $exists: false } } : filter;
    // The same public key can hide older rows under alias spellings (career_goal / intended_career). Erase removes them all, and a
    // rejected proposal removes the older proposed aliases, so nothing old resurfaces behind the row the student just dismissed.
    const aliasIds = alone || HOBBY_ALIAS.test(existing.key) ? [] : (await sameKeyRows(db, input.studentId, existing.key))
      .filter(r => r.factId !== existing.factId && r.additional !== true && (input.action === "erase" || r.status === "proposed")).map(r => r._id);
    // 29 Dec: the hidden twins of the row (same meaning, or the same value under a sister key) go with it, so a forgotten detail cannot come back from them.
    const twins = twinsOf(await studentRows(db, input.studentId), existing, [existing.value], input.action === "reject");
    const twinDrop = twins.drop;
    const removed = await fencedStudentWrite(db, input.studentId, async op => {
      const res = await factsOf(db).deleteMany((input.action === "erase" ? eraseFilter : snapshotFilter) as never, op);
      if (aliasIds.length > 0 && (input.action === "erase" || res.deletedCount === 1))
        await factsOf(db).deleteMany({ studentId: input.studentId, _id: { $in: aliasIds } } as never, op);
      if (input.action === "erase" || res.deletedCount === 1) await removeTwins(db, input.studentId, twinDrop, twins.clear, op);
      return res;
    }, async () => undefined);
    conflict = input.action === "reject" && removed.deletedCount !== 1;
  } else {
    // "It was the robotics club, not the coding club" with the robotics club already saved: the corrected row says it now, so the other row that says the same goes.
    const next = typeof set.value === "string" ? set.value : undefined, group = listedDetailGroup(existing.key);
    const doubles = input.action === "reject" || next === undefined || group === undefined ? [] : (await studentRows(db, input.studentId))
      .filter(r => r.factId !== existing.factId && r.status === "confirmed" && (r.additional === true || existing.additional === true)
        && listedDetailGroup(r.key) === group && sameListedDetail(r.value, next)).map(r => r._id);
    // The value this row stops saying, and the one it says now, each have hidden twins; a rejected change has the twins of the offer.
    const gone = input.action === "reject" ? (candidate ? [candidate.value] : []) : next !== undefined && next !== existing.value ? [existing.value, next] : next !== undefined ? [next] : [];
    const twins = gone.length === 0 ? { drop: [], clear: [] } : twinsOf(await studentRows(db, input.studentId), existing, gone, input.action === "reject");
    const updated = await fencedStudentWrite(db, input.studentId, async op => {
      const res = await factsOf(db).updateOne(
        snapshotFilter as never,
        input.action === "reject"
          ? { $set: { proposalToken: randomUUID() }, $unset: { pendingChange: "", proposalPending: "" } } as never
          : { $set: set, $unset: unset } as never, op);
      if (doubles.length > 0 && res.matchedCount === 1) await factsOf(db).deleteMany({ studentId: input.studentId, _id: { $in: doubles } } as never, op);
      if (res.matchedCount === 1) await removeTwins(db, input.studentId, twins.drop, twins.clear, op);
      return res;
    }, async () => undefined);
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


/** Durable invalidation identity is separate from the monotonic explicit-decision history barrier. `now` as in `listProfileFacts`. */
export async function readStudentMemorySnapshot(db: Db, studentId: string, now?: Date): Promise<{revision: string; historyAfter: string | null; historyUsable: boolean}> {
  requireScopedDb(db, "readStudentMemorySnapshot");
  requireNonEmptyFields({ studentId }, "readStudentMemorySnapshot");
  await assertStudentNotFenced(db, studentId);
  const row = await memoryMarker(db, studentId, now);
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
export async function readStudentMemoryRevision(db: Db, studentId: string, now?: Date): Promise<string> {
  return (await readStudentMemorySnapshot(db, studentId, now)).revision;
}
