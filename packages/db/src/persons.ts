/**
 * unified-history (unit E, design r2): one student across both sites.
 *
 *   vc_persons       one row per VC person: { _id: random id, createdAt, status: "active" | "merged", mergedInto?, historyMergedAt? }.
 *                    Holds no student id, so there is nothing to erase for a student. Written through the fixed tenant PERSON_TENANT.
 *   vc_person_links  one row per site account: { _id: studentId, studentId, vcPersonId, linkedAt, linkMethod }. It is written through THAT
 *                    SITE's tenant-scoped Db, so a site's tenant stamp, its `_id` prefix and its B15 erasure (a flat `studentId`) all apply: erasing
 *                    a student on one site removes that site's link only.
 *
 * `resolvePerson(tenant, subject)` gives the person id. Two site accounts join ONLY on a pairing the caller read from the platform's own
 * pairing table (`paired`), never on an email or phone match. A guest never gets a person. The pairing read is the caller's job and its
 * failure means "no pairing" there, so a connector error leaves the turn working unlinked.
 *
 * Every function here takes `dbForTenant` (the tenant-scoped Db factory) and writes only to the two collections above, plus (in
 * mergePersonHistory) a `vcPersonId` tag on a site's own chat rows through chat-threads.ts.
 */
import { createHash, randomBytes } from "node:crypto";
import { ARRIVAL_CODE_RE, DRAFTS_MAX, DRAFT_VERSIONS_MAX, SITE_SEARCH_PATH_RE, type ApplicationDraft, type DraftDocument, type DraftLine } from "@vc/schemas";
import type { Collection, Db } from "mongodb";
import { fencedStudentWrite, isDuplicateKey, requireNonEmptyFields, requireScopedDb, stampChatHistoryWithPerson } from "./chat-threads.js";
import { COLLECTION_NAMES } from "./collections.js";
import { assertStudentNotFenced, isStudentFenced, StudentFencedError } from "./erasure.js";
import { TENANT_ID_PATTERN } from "./tenant.js";

/** The fixed tenant the person rows are written under (it is not a partner: nothing signs in as it). */
export const PERSON_TENANT = "vc-person";

export interface PersonDoc {
  _id: string;
  createdAt: string;
  status: "active" | "merged";
  mergedInto?: string;
  updatedAt: string;
  /** Set once both sites' chat rows were tagged with this person; cleared when another person merges into this one. */
  historyMergedAt?: string;
}

export interface PersonLinkDoc {
  _id: string;
  studentId: string;
  vcPersonId: string;
  linkedAt: string;
  linkMethod: "first_sign_in" | "sso_mapping";
}

export interface SiteSubject {
  tenantId: string;
  studentId: string;
}

export interface PersonDeps {
  dbForTenant(tenantId: string): Db;
  now?: () => Date;
  newId?: () => string;
}

export interface ResolvedPerson {
  personId: string;
  /** This account's own site and the other site's account when a pairing was given (and accepted). */
  sites: SiteSubject[];
  /** True when a pairing was supplied and both accounts now share the person. */
  linked: boolean;
}

const personsOf = (deps: PersonDeps): Collection<PersonDoc> => deps.dbForTenant(PERSON_TENANT).collection<PersonDoc>(COLLECTION_NAMES.vc_persons);
const linksOf = (deps: PersonDeps, tenantId: string): Collection<PersonLinkDoc> => deps.dbForTenant(tenantId).collection<PersonLinkDoc>(COLLECTION_NAMES.vc_person_links);
const nowIso = (deps: PersonDeps): string => (deps.now ? deps.now() : new Date()).toISOString();
const newPersonId = (deps: PersonDeps): string => (deps.newId ? deps.newId() : randomBytes(16).toString("base64url"));

/** A guest, an anonymous visitor or a malformed identity never resolves to a person. */
export function isPersonSubject(site: Partial<SiteSubject> | null | undefined): site is SiteSubject {
  if (!site || typeof site.tenantId !== "string" || typeof site.studentId !== "string") return false;
  if (!TENANT_ID_PATTERN.test(site.tenantId) || site.tenantId === PERSON_TENANT) return false;
  const id = site.studentId.trim();
  return id !== "" && id.length <= 128 && !/^(guest|anonymous|anon)([-_:.]|$)/i.test(id);
}

async function ensureLink(deps: PersonDeps, site: SiteSubject, personId: string, method: PersonLinkDoc["linkMethod"]): Promise<PersonLinkDoc> {
  const col = linksOf(deps, site.tenantId);
  const existing = await col.findOne({ _id: site.studentId, studentId: site.studentId });
  if (existing) return existing;
  const doc: PersonLinkDoc = { _id: site.studentId, studentId: site.studentId, vcPersonId: personId, linkedAt: nowIso(deps), linkMethod: method };
  try {
    await col.insertOne(doc as never);
    return doc;
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const won = await col.findOne({ _id: site.studentId, studentId: site.studentId });
    if (!won) throw err;
    return won;
  }
}

async function createPerson(deps: PersonDeps): Promise<string> {
  const at = nowIso(deps);
  const id = newPersonId(deps);
  await personsOf(deps).insertOne({ _id: id, createdAt: at, updatedAt: at, status: "active" } as never);
  return id;
}

/** The person for a first sign-in. A concurrent first sign-in that lost the link race removes the person row it just made (no orphan). */
async function createPersonWithLink(deps: PersonDeps, site: SiteSubject): Promise<PersonLinkDoc> {
  const id = await createPerson(deps);
  const link = await ensureLink(deps, site, id, "first_sign_in");
  if (link.vcPersonId !== id) await personsOf(deps).deleteMany({ _id: id } as never);
  return link;
}

/** True when the account is under an erasure fence: nothing is linked or stamped for it. */
const fencedSite = (deps: PersonDeps, site: SiteSubject): Promise<boolean> => isStudentFenced(deps.dbForTenant(site.tenantId), site.studentId);

/** Two persons became one: the older survives, the other is marked merged. Links are re-pointed by the caller. */
async function survivorOf(deps: PersonDeps, a: string, b: string): Promise<{ survivor: string; loser: string }> {
  const col = personsOf(deps);
  const [pa, pb] = await Promise.all([col.findOne({ _id: a }), col.findOne({ _id: b })]);
  const keyA = `${pa?.createdAt ?? ""}\u0000${a}`;
  const keyB = `${pb?.createdAt ?? ""}\u0000${b}`;
  return keyA <= keyB ? { survivor: a, loser: b } : { survivor: b, loser: a };
}

/**
 * The person for a signed-in site account, created on first sight. With `paired` (the account the platform's own pairing table names for
 * this one) both accounts share one person: the other site's account joins this one, or, when both already have a person, the older person
 * survives and the other is merged into it. Without `paired` nothing is read or merged. Returns null for a guest or a malformed identity.
 */
export async function resolvePerson(deps: PersonDeps, input: SiteSubject & { paired?: SiteSubject | null }): Promise<ResolvedPerson | null> {
  const own: SiteSubject = { tenantId: input.tenantId, studentId: input.studentId };
  if (!isPersonSubject(own)) return null;
  if (await fencedSite(deps, own)) return null;
  let ownLink = await linksOf(deps, own.tenantId).findOne({ _id: own.studentId, studentId: own.studentId });
  if (!ownLink) ownLink = await createPersonWithLink(deps, own);
  const paired = input.paired;
  // A fenced or erased paired account is never linked or stamped: the caller continues unlinked.
  if (!paired || !isPersonSubject(paired) || paired.tenantId === own.tenantId || (await fencedSite(deps, paired))) {
    return { personId: ownLink.vcPersonId, sites: [own], linked: false };
  }
  let otherLink = await linksOf(deps, paired.tenantId).findOne({ _id: paired.studentId, studentId: paired.studentId });
  let personId = ownLink.vcPersonId;
  if (!otherLink) {
    // A new pairing can bring pre-existing chats even without a prior person row.
    // Invalidate before inserting the link, so a failed insert can be retried safely.
    await personsOf(deps).updateOne({ _id: personId, historyMergedAt: { $exists: true } }, { $set: { updatedAt: nowIso(deps) }, $unset: { historyMergedAt: "" } });
    otherLink = await ensureLink(deps, paired, personId, "sso_mapping");
  }
  // A simultaneous first sign-in may have won the paired link with its own id.
  if (otherLink.vcPersonId !== ownLink.vcPersonId) {
    const { survivor, loser } = await survivorOf(deps, ownLink.vcPersonId, otherLink.vcPersonId);
    // Re-point the loser's account(s) we know of, then mark the loser; a resumed call finds the links already moved.
    for (const [site, link] of [[own, ownLink], [paired, otherLink]] as const) {
      if (link.vcPersonId === loser) await linksOf(deps, site.tenantId).updateOne({ _id: site.studentId, studentId: site.studentId }, { $set: { vcPersonId: survivor, linkMethod: "sso_mapping" } });
    }
    const at = nowIso(deps);
    await personsOf(deps).updateOne({ _id: loser }, { $set: { status: "merged", mergedInto: survivor, updatedAt: at } });
    await personsOf(deps).updateOne({ _id: survivor }, { $set: { updatedAt: at }, $unset: { historyMergedAt: "" } });
    personId = survivor;
  }
  return { personId, sites: [own, paired], linked: true };
}

/**
 * G6: return the other site's complete set of known candidates (default limit 4).
 * An absent link gives []. Reject an incomplete read so the caller cannot mistake
 * a partial set for a unique match. Each candidate still needs platform confirmation.
 */
export async function linkedAccountsOf(deps: PersonDeps, site: SiteSubject, otherTenantId: string, max = 4): Promise<string[]> {
  if (!isPersonSubject(site) || !TENANT_ID_PATTERN.test(otherTenantId) || otherTenantId === site.tenantId || otherTenantId === PERSON_TENANT) return [];
  if (!Number.isSafeInteger(max) || max < 1 || max >= 0x7fffffff) throw new RangeError("Invalid candidate limit");
  const own = await linksOf(deps, site.tenantId).findOne({ _id: site.studentId });
  if (!own) return [];
  const incomplete = new Error("Incomplete account list");
  if (own._id !== site.studentId || own.studentId !== site.studentId ||
      typeof own.vcPersonId !== "string" || !own.vcPersonId.trim()) throw incomplete;
  const persons = personsOf(deps);
  const root = await persons.findOne({ _id: own.vcPersonId });
  if (!root || root._id !== own.vcPersonId || root.status !== "active" || root.mergedInto !== undefined) throw incomplete;

  // A merge can leave accounts on older people. Probe one past each bound,
  // including the last level, so a full but complete tree remains usable.
  const people = [own.vcPersonId];
  for (let depth = 0, frontier = people.slice(); frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      const room = depth === 3 ? 0 : Math.min(4, 16 - people.length);
      const children = await persons.find({ mergedInto: id }).limit(room + 1).toArray();
      if (children.length > room) throw incomplete;
      for (const p of children) {
        if (p.status !== "merged" || p.mergedInto !== id || typeof p._id !== "string" ||
            !p._id.trim() || people.includes(p._id)) throw incomplete;
        people.push(p._id);
        next.push(p._id);
      }
    }
    frontier = next;
  }
  const out = new Set<string>();
  const links = linksOf(deps, otherTenantId);
  for (const id of people) {
    const remaining = max - out.size;
    const rows = await links.find({ vcPersonId: id }).limit(remaining + 1).toArray();
    if (rows.length > remaining) throw incomplete;
    for (const r of rows) {
      if (r.vcPersonId !== id || r._id !== r.studentId || out.has(r.studentId) ||
          !isPersonSubject({ tenantId: otherTenantId, studentId: r.studentId })) throw incomplete;
      out.add(r.studentId);
    }
  }
  return [...out];
}

/**
 * Merges the two sites' chat history under the person, at most once: every thread and turn of each linked account is tagged with the person
 * id (no row is copied, so there are no duplicates; a tagged row is not written again). The person's `historyMergedAt` marks it done, so a
 * later call is one read. A person that absorbs another is re-marked, so its newly joined account is merged too.
 */
export async function mergePersonHistory(deps: PersonDeps, person: ResolvedPerson): Promise<{ merged: boolean; threads: number; turns: number }> {
  if (!person.linked || person.sites.length < 2) return { merged: false, threads: 0, turns: 0 };
  const row = await personsOf(deps).findOne({ _id: person.personId });
  if (!row || row.historyMergedAt) return { merged: false, threads: 0, turns: 0 };
  let threads = 0;
  let turns = 0;
  let skipped = false;
  for (const site of person.sites) {
    if (await fencedSite(deps, site)) { skipped = true; continue; }
    try {
      const r = await stampChatHistoryWithPerson(deps.dbForTenant(site.tenantId), { studentId: site.studentId, vcPersonId: person.personId });
      threads += r.threads;
      turns += r.turns;
    } catch (err) {
      if (!(err instanceof StudentFencedError)) throw err;
      skipped = true;
    }
  }
  // A site skipped for its fence leaves the person un-marked, so a later call (after the fence) still merges it.
  if (skipped) return { merged: false, threads, turns };
  await personsOf(deps).updateOne({ _id: person.personId, historyMergedAt: { $exists: false } }, { $set: { historyMergedAt: nowIso(deps) } });
  return { merged: true, threads, turns };
}

/**
 * A one-time arrival note for ONE site account. The chat on one site offered a switch to the other site's university search; the note keeps
 * only the closed-list label and a same-site "/search?..." path (the student's own checked search words may be in it), so the receiving chat
 * can open that search after the switch.
 * The note is written through the SENDER's own tenant-scoped Db under the sender's flat studentId (`_id` = studentId, one note per sender, a
 * newer note replaces an older one), so the sender's erasure removes it. It holds no other account: whoever is linked to the sender when the
 * note is read gets it, once. Unarmed it lasts ARRIVAL_TTL_MS; the student pressing the switch "arms" it (ARRIVAL_ARMED_TTL_MS) and an armed
 * search opens by itself.
 */
export interface ArrivalDoc {
  _id: string;
  studentId: string;
  label: string;
  path: string;
  createdAt: string;
  /** Set when the student pressed the switch; unset by a newer note. */
  armedAt?: string;
  /** SHA-256 of the one-time code that went out with the switch card (never the code itself): the browser that carries the code to the other site may take the note there. */
  codeHash?: string;
  /** The topic of the talk, not a search the student asked to open: the other site only offers it. */
  talk?: true;
  /** 30 Dec (S-27): left with an ordinary reply, no card. Only a press (the code, or an armed note) hands it on. */
  pressOnly?: true;
  /** A Date so the TTL index (db-init vc_arrivals_expiry) removes a note nobody reads. */
  expiresAt: Date;
}
export const ARRIVAL_TTL_MS = 10 * 60_000;
export const ARRIVAL_ARMED_TTL_MS = 60 * 60_000;
/** The only shape a note may hold: a same-site search path (SITE_SEARCH_PATH_RE, shared with the widget and the schemas) and a closed-list label. */
export const ARRIVAL_LABEL = /^[A-Za-z][A-Za-z0-9 .&'()-]{0,159}$/;
export const isArrival = (v: { label?: unknown; path?: unknown } | null | undefined): v is { label: string; path: string } =>
  !!v && typeof v.label === "string" && typeof v.path === "string" && ARRIVAL_LABEL.test(v.label) && SITE_SEARCH_PATH_RE.test(v.path);

/** Leaves the note for `studentId` (the account that ASKED; this Db is that account's tenant). Refused (StudentFencedError) while that account is being erased.
 * `code`: the one-time code sent with the card, kept as a hash; a newer note always ends the older code.
 * `pressOnly`: a topic left with an ordinary reply never takes the place of a card's own live note (the student may still press that card). Then nothing is left: false. */
export async function leaveArrival(db: Db, input: { studentId: string; label: string; path: string; talk?: true; pressOnly?: true; code?: string; now: Date }): Promise<boolean> {
  if (!isArrival(input) || !input.studentId) return false;
  await assertStudentNotFenced(db, input.studentId);
  const col = db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals);
  // One write decides it: a card's live note does not match, so the insert meets the same `_id` and nothing is changed (a look before the write could miss a card saved in between).
  const mayReplace = input.pressOnly ? { $or: [{ pressOnly: true }, { expiresAt: { $lte: input.now } }] } : {};
  const createdAt = input.now.toISOString(), expiresAt = new Date(input.now.getTime() + ARRIVAL_TTL_MS);
  const codeHash = input.code !== undefined && ARRIVAL_CODE_RE.test(input.code) ? arrivalCodeHash(input.code) : undefined;
  try {
    await col.updateOne({ _id: input.studentId, studentId: input.studentId, ...mayReplace } as never,
      { $set: { label: input.label, path: input.path, createdAt, expiresAt, ...(input.talk ? { talk: true } : {}), ...(input.pressOnly ? { pressOnly: true } : {}), ...(codeHash ? { codeHash } : {}) },
        $unset: { armedAt: "", ...(input.talk ? {} : { talk: "" }), ...(input.pressOnly ? {} : { pressOnly: "" }), ...(codeHash ? {} : { codeHash: "" }) } } as never,
      { upsert: true });
  } catch (err) {
    if (input.pressOnly && isDuplicateKey(err)) return false;
    throw err;
  }
  return true;
}

/** Removes the account's own note, armed or not (the chat sent a search card that carries no search of its own, so an older note must not open). Returns whether one was there.
 *  `pressOnly`: removes only a topic left with an ordinary reply (the talk ended), never a card's own note. */
export async function dropArrival(db: Db, input: { studentId: string; pressOnly?: true }): Promise<boolean> {
  if (!input.studentId) return false;
  const gone = await db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals).deleteMany({ _id: input.studentId, studentId: input.studentId, ...(input.pressOnly ? { pressOnly: true } : {}) } as never) as { deletedCount?: number };
  return (gone.deletedCount ?? 0) > 0;
}

/** Arms an unexpired note of `studentId`: records the press and lengthens the life to ARRIVAL_ARMED_TTL_MS from now. Repeating it changes nothing more.
 *  Returns whether an unexpired note was there. Creates nothing. */
export async function armArrival(db: Db, input: { studentId: string; now: Date }): Promise<boolean> {
  if (!input.studentId) return false;
  const col = db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals);
  const row = await col.findOne({ _id: input.studentId, studentId: input.studentId } as never);
  if (!row || !(new Date(row.expiresAt as unknown as string | Date).getTime() > input.now.getTime())) return false;
  if (row.armedAt) return true;
  await col.updateOne({ _id: input.studentId, studentId: input.studentId, createdAt: row.createdAt } as never,
    { $set: { armedAt: input.now.toISOString(), expiresAt: new Date(input.now.getTime() + ARRIVAL_ARMED_TTL_MS) } } as never);
  return true;
}

const arrivalCodeHash = (code: string): string => createHash("sha256").update(code).digest("hex");
export type TakenArrival = { label: string; path: string; armed?: true; talk?: true };
/** Reads and deletes the account's note in one step. A note that is expired or malformed is deleted and gives nothing. */
export async function takeArrival(db: Db, input: { studentId: string; now: Date }): Promise<TakenArrival | null> {
  if (!input.studentId) return null;
  return await takeRow(db, { _id: input.studentId, studentId: input.studentId }, input.now);
}
/** The same for the browser that carries the one-time code, whichever account it is signed in with on the other site. The page keeps the code only when the
 *  student presses the switch, so having it counts as that press. The answer names no account: a closed-list label and a same-site path. */
export async function takeArrivalByCode(db: Db, input: { code: string; now: Date; onSource?: (studentId: string) => void }): Promise<TakenArrival | null> {
  return ARRIVAL_CODE_RE.test(input.code) ? await takeRow(db, { codeHash: arrivalCodeHash(input.code) }, input.now, true, input.onSource) : null;
}
async function takeRow(db: Db, by: Record<string, string>, now: Date, pressed = false, onSource?: (studentId: string) => void): Promise<TakenArrival | null> {
  const col = db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals);
  const row = await col.findOne(by as never);
  if (!row || (row.pressOnly && !row.armedAt && !pressed)) return null;
  // 23 Dec review: a sender whose erasure is under way hands nothing on (the erasure removes the note itself).
  if (await isStudentFenced(db, row.studentId, now)) return null;
  // Only the reader whose delete removed this exact note may use it, so two parallel reads never both get it.
  const gone = await col.deleteMany({ ...by, _id: row.studentId, studentId: row.studentId, createdAt: row.createdAt } as never) as { deletedCount?: number };
  if (gone.deletedCount !== 1) return null;
  if (!(new Date(row.expiresAt as unknown as string | Date).getTime() > now.getTime()) || !isArrival(row)) return null;
  onSource?.(row.studentId);
  return { label: row.label, path: row.path, ...(row.talk ? { talk: true as const } : {}), ...(row.armedAt || pressed ? { armed: true as const } : {}) };
}

/** 30 Dec (S-27): the topic a student brought over, kept ARRIVAL_ARMED_TTL_MS in the RECEIVER's own tenant database under their own id, so "what was I asking
 *  about?" can be answered here. Its `_id` is no student id, so it is never armed or handed on as a note; erasure finds it by `studentId`. */
const keptId = (studentId: string): string => `here.${studentId}`;
export async function keepArrival(db: Db, input: { studentId: string; label: string; path: string; talk?: true; now: Date }): Promise<boolean> {
  if (!isArrival(input) || !input.studentId) return false;
  await assertStudentNotFenced(db, input.studentId);
  await db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals).updateOne({ _id: keptId(input.studentId), studentId: input.studentId } as never,
    { $set: { label: input.label, path: input.path, createdAt: input.now.toISOString(), expiresAt: new Date(input.now.getTime() + ARRIVAL_ARMED_TTL_MS), ...(input.talk ? { talk: true } : {}) },
      ...(input.talk ? {} : { $unset: { talk: "" } }) } as never,
    { upsert: true });
  return true;
}
/** The kept label (closed words) of this account, or undefined when there is none, it is too old or it is malformed. */
export async function keptArrival(db: Db, input: { studentId: string; now: Date }): Promise<string | undefined> {
  if (!input.studentId) return undefined;
  const row = await db.collection<ArrivalDoc>(COLLECTION_NAMES.vc_arrivals).findOne({ _id: keptId(input.studentId), studentId: input.studentId } as never);
  return row && new Date(row.expiresAt as unknown as string | Date).getTime() > input.now.getTime() && isArrival(row) ? row.label : undefined;
}

/**
 * Row 23 (23 Dec 2026): the student's own application drafts, one document per site account. A save writes the whole document against the `rev` it
 * read, so two saves at the same moment never overwrite each other, and what is given back is what a second read found in the store.
 */
export interface ApplicationDraftsDoc {
  _id: string;
  studentId: string;
  rev: number;
  drafts: { draftId: string; revision: number; versions: { version: number; savedAt: string; lines: DraftLine[]; documents: DraftDocument[] }[] }[];
}
type DraftRow = ApplicationDraftsDoc["drafts"][number];
/** saved / unchanged: `draft` is in the store. changed: it was saved elsewhere since, `draft` is the newer one. same_target: a new draft for a course and university that has one, `draft` is that one. gone: no such draft or version. full: 5 drafts are kept already. */
export interface DraftSaved { kind: "saved" | "unchanged" | "changed" | "same_target" | "gone" | "full"; draft?: ApplicationDraft }

const draftsOf = (db: Db): Collection<ApplicationDraftsDoc> => db.collection<ApplicationDraftsDoc>(COLLECTION_NAMES.vc_application_drafts);
const ownDrafts = (studentId: string) => ({ _id: studentId, studentId });
const draftView = (d: DraftRow): ApplicationDraft => {
  const last = d.versions.at(-1)!;
  return { draftId: d.draftId, revision: d.revision, updatedAt: last.savedAt, lines: last.lines, documents: last.documents, versions: d.versions.map(({ version, savedAt }) => ({ version, savedAt })) };
};
const sheetText = (v: { lines: readonly DraftLine[]; documents: readonly DraftDocument[] }): string =>
  JSON.stringify([v.lines.map((l) => [l.key, l.value]).sort(), v.documents.map((d) => [d.name, d.status]).sort()]);
const draftTarget = (lines: readonly DraftLine[]): string =>
  ["course", "university"].map((k) => (lines.find((l) => l.key === k)?.value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim()).join("\n");

export async function listApplicationDrafts(db: Db, input: { studentId: string }): Promise<ApplicationDraft[]> {
  requireScopedDb(db, "listApplicationDrafts");
  requireNonEmptyFields({ studentId: input.studentId }, "listApplicationDrafts");
  const row = await draftsOf(db).findOne(ownDrafts(input.studentId) as never);
  return (row?.drafts ?? []).map(draftView).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function readApplicationDraft(db: Db, input: { studentId: string; draftId: string }): Promise<ApplicationDraft | null> {
  return (await listApplicationDrafts(db, input)).find((d) => d.draftId === input.draftId) ?? null;
}

/** One change of the student's document: `next` gets the drafts as they are now and answers with the new ones, or with why nothing changes. */
async function changeDrafts(db: Db, studentId: string, next: (drafts: DraftRow[]) => { drafts: DraftRow[]; saved?: DraftRow } | DraftSaved): Promise<DraftSaved> {
  const col = draftsOf(db), own = ownDrafts(studentId);
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await col.findOne(own as never);
    const out = next(row?.drafts ?? []);
    if ("kind" in out) return out;
    const rev = (row?.rev ?? 0) + 1;
    // What this call wrote is taken back when the student is being erased or the write ran out of time: the earlier drafts return as they were.
    // It never brings a document back (a delete stays a delete, a purged document stays purged).
    const undo = async (): Promise<unknown> => row ? col.updateOne({ ...own, rev } as never, { $set: { rev: row.rev, drafts: row.drafts } } as never) : col.deleteMany({ ...own, rev } as never);
    try {
      const done = await fencedStudentWrite(db, studentId, async (op) => {
        if (!row) { await col.insertOne({ ...own, rev, drafts: out.drafts } as never, op); return true; }
        if (out.drafts.length === 0) return (await col.deleteMany({ ...own, rev: row.rev } as never, op) as { deletedCount?: number }).deletedCount === 1;
        return (await col.updateOne({ ...own, rev: row.rev } as never, { $set: { rev, drafts: out.drafts } } as never, op)).matchedCount === 1;
      }, undo);
      if (!done) continue; // another save came first: look again
    } catch (err) {
      if (isDuplicateKey(err)) continue;
      throw err;
    }
    if (!out.saved) return { kind: "saved" };
    // "Saved" is said only for what a second read finds in the store.
    const wrote = out.saved.versions.at(-1)!;
    const back = (await col.findOne(own as never))?.drafts.find((d) => d.draftId === out.saved!.draftId);
    const kept = back?.versions.find((v) => v.version === wrote.version);
    if (!back || !kept || sheetText(kept) !== sheetText(wrote)) throw new Error("ApplicationDraftNotSaved: the write was not found when read back");
    return { kind: "saved", draft: draftView(back) };
  }
  throw new Error("ApplicationDraftNotSaved: too many saves at the same moment");
}
const withVersion = (drafts: DraftRow[], d: DraftRow, sheet: { lines: DraftLine[]; documents: DraftDocument[] }, now: Date): { drafts: DraftRow[]; saved: DraftRow } => {
  const revision = d.revision + 1;
  const saved = { ...d, revision, versions: [...d.versions, { version: revision, savedAt: now.toISOString(), lines: sheet.lines, documents: sheet.documents }].slice(-DRAFT_VERSIONS_MAX) };
  return { drafts: [...drafts.filter((x) => x.draftId !== d.draftId), saved], saved };
};

/** Saves a sheet as a new version. No draftId = a new draft; one draft is kept per course and university, and a sheet that names neither yet is a draft of its own. */
export async function saveApplicationDraft(db: Db, input: { studentId: string; draftId?: string; revision: number; lines: DraftLine[]; documents: DraftDocument[]; now: Date }): Promise<DraftSaved> {
  requireScopedDb(db, "saveApplicationDraft");
  requireNonEmptyFields({ studentId: input.studentId }, "saveApplicationDraft");
  const sheet = { lines: input.lines, documents: input.documents };
  const newId = randomBytes(12).toString("hex");
  return changeDrafts(db, input.studentId, (drafts) => {
    const target = draftTarget(input.lines);
    const equal = (x: DraftRow): boolean => sheetText(x.versions.at(-1)!) === sheetText(sheet);
    const d = input.draftId !== undefined ? drafts.find((x) => x.draftId === input.draftId)
      : drafts.find(equal) ?? (target.trim() === "" ? undefined : drafts.find((x) => draftTarget(x.versions.at(-1)!.lines) === target));
    if (d) {
      if (equal(d)) return { kind: "unchanged", draft: draftView(d) };
      if (input.draftId === undefined) return { kind: "same_target", draft: draftView(d) };
      return d.revision === input.revision ? withVersion(drafts, d, sheet, input.now) : { kind: "changed", draft: draftView(d) };
    }
    if (input.draftId !== undefined) return { kind: "gone" };
    if (drafts.length >= DRAFTS_MAX) return { kind: "full" };
    return withVersion(drafts, { draftId: newId, revision: 0, versions: [] }, sheet, input.now);
  });
}
/** Brings an older version back as a new one, so the version it replaces stays in the list too. */
export async function restoreApplicationDraft(db: Db, input: { studentId: string; draftId: string; revision: number; version: number; now: Date }): Promise<DraftSaved> {
  requireScopedDb(db, "restoreApplicationDraft");
  requireNonEmptyFields({ studentId: input.studentId, draftId: input.draftId }, "restoreApplicationDraft");
  return changeDrafts(db, input.studentId, (drafts) => {
    const d = drafts.find((x) => x.draftId === input.draftId);
    if (!d) return { kind: "gone" };
    if (d.revision !== input.revision) return { kind: "changed", draft: draftView(d) };
    const old = d.versions.find((v) => v.version === input.version);
    return old ? withVersion(drafts, d, old, input.now) : { kind: "gone" };
  });
}
/** Deletes one draft with all its versions; the student's document goes with the last one. Returns whether it was there. */
export async function deleteApplicationDraft(db: Db, input: { studentId: string; draftId: string }): Promise<boolean> {
  requireScopedDb(db, "deleteApplicationDraft");
  requireNonEmptyFields({ studentId: input.studentId, draftId: input.draftId }, "deleteApplicationDraft");
  return (await changeDrafts(db, input.studentId, (drafts) =>
    drafts.some((d) => d.draftId === input.draftId) ? { drafts: drafts.filter((d) => d.draftId !== input.draftId) } : { kind: "gone" })).kind === "saved";
}
