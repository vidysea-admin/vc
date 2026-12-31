/**
 * P1 U8 (plan row U8; contract B21 student routes, B24; spec A6, A16b, A20, A23; D-093 items 4A, 6A, 11): the authenticated student chat
 * routes, behind their own handler and their own student JWT.
 *
 *   POST /v1/students/{studentId}/chat/threads                                  start a thread (201 {threadId})
 *   GET  /v1/students/{studentId}/chat/threads/{threadId}                        the thread's history
 *   POST /v1/students/{studentId}/chat/threads/{threadId}/turns                  one text turn, idempotent on clientTurnId
 *   GET  /v1/students/{studentId}/chat/profile                                   facts in use + facts proposed for confirmation
 *   POST /v1/students/{studentId}/chat/profile/facts/{factId}/decision           confirm | correct | erase
 *
 * New file, on purpose: server.ts's createApiHandler is the COUNSELLOR surface (counsellor JWT, `graphForTenant` is the scribe graph).
 * A student route needs a different verifier (role "student", its own issuer/audience), a different graph (the U6 student graph) and its own
 * go-live flag, so it lives behind its own dependency type, like anonymous.ts. It reuses server.ts's `respond`, `ApiRoute`, `BodyTooLargeError`
 * and PATH_ID_PATTERN, the U6 student graph unchanged, and the @vc/db student store (this file never names a collection).
 *
 * What is guaranteed here, and what is not:
 *  - OFF by default. `createChatApi` returns `undefined` unless VC_CHAT_ENABLED=true; when on it calls the A20 go-live gate
 *    (`assertGoLive(..., "student-routes")`) and refuses to start with tracing on. A disabled route is not served: it falls through to the
 *    main handler like any unknown /v1 path.
 *  - Identity comes from the student token only (tenant, student, minor, guardian consent). A body never carries it (strict schemas), the path
 *    studentId must equal the token's, and the data layer is a tenant-scoped Db, so a tenant cannot reach another's rows (B12).
 *  - D-093 6A: stored text is REDACTED (email, phone, self-stated and Pathlynks-known names) before it is written; the live turn may still go
 *    to the model unredacted. Name redaction is a heuristic: over-redaction is accepted, an unannounced name can be missed.
 *  - D-093 4A: an under-18 student without a boolean-true guardian-consent claim (and any student whose age is not known: fail closed) gets
 *    NO model call (p1-lk9 C1): an ordinary text is answered with the fixed guardian-consent reply (`GUARDIAN_CONSENT_REPLY`), and a crisis or
 *    concern text with the vetted crisis message (the guard runs first, on the original text; the crisis node makes no model call). No turn text,
 *    answer, extracted fact or escalation record is written; the thread keeps only a text-free marker. Such a turn has no idempotent replay
 *    (a retry is answered again). Ids-and-time-only rows (safety flags, usage counters, gap counts) are kept.
 *  - A23: 30 requests per minute per student (per-tenant override); crisis text is never limited. The limiter is per process (in memory).
 *    The two reads the chat window repeats (chat list, saved details) are counted apart, with the same number.
 *  - p1-u8r M2: a crisis message is always answered with the helpline, but its WRITES are bounded: per student and thread, the first crisis
 *    turn in a 10-minute window is stored, flagged, escalated and counted; the rest of the window is answered and stores no text. A turn whose
 *    flag or escalation write failed gives its slot back. The window is per process (in memory), like the limiter.
 *  - Cycle 1 H1: the slot is ranked by level (concern < crisis). A turn of a HIGHER level than the holder's (concern, then crisis) always runs
 *    the full path (stored, flagged, escalated, counted) and takes the slot over; only a turn of equal or lower level is quiet.
 *  - Cycle 1 race: a quiet turn that finds the holder not yet confirmed (in flight, or failed) writes a flag-only row (ids, kind, time; no text),
 *    so no crisis turn is ever unrecorded. A retry of a completed crisis turn (same clientTurnId and text) is replayed, never re-run.
 *  - p1-u8r M1: when the Pathlynks profile cannot be read, a name from it cannot be redacted, so an ordinary turn is refused 503 before any
 *    write, and a crisis turn is answered and escalated but its text is not stored. Stored text never fails open. One known gap (cycle 1,
 *    accepted, open risk in the manifest): the escalation text of a crisis turn during an outage is redacted without the profile name, because that
 *    name is unknown, so a profile-only name in that text can reach the escalation path and the classifier rationale it stores.
 *  - p1-u8r item 5: the escalation path (and so the classifier rationale it stores) is handed REDACTED text; if redacting would hide the
 *    crisis wording from the guard, the least-redacted text that still shows it is used (an escalation is never lost for privacy).
 *  - w1-chat-privacy (ISS-157, ISS-152): crisis writes are also bounded PER STUDENT across threads (CRISIS_MAX_WRITES_PER_STUDENT per window, including
 *    textless turns); past the budget a turn is answered with the helpline and writes nothing, and the first crisis turn of a window is never blocked.
 *    The escalation text is never the raw text: its last resort keeps only the email and phone redaction.
 *  - p1-lk9 C2: fact extraction (a model call) runs AFTER the reply, detached: the reply does not wait for it, and its failure (including a fence
 *    refusal after an erasure began) is one text-free log line (`chat_fact_extraction_failed` / `chat_fact_extraction_fenced`), never a turn error.
 *    A proposed fact therefore shows on GET .../chat/profile a moment after the turn, not with it.
 *  - The Pathlynks profile arrives through a port; there is no real integration here, and no voice route (U10).
 *  - p1-u6w: when the graph picks `rank_options`, the reply is ranked by the U6b `rankOptions` over THIS tenant's and THIS student's facts (their
 *    confirmed chat facts and the Pathlynks profile), through `deps.ranking`. Absent `deps.ranking`, the reply is the plain graph answer. The db
 *    label of a confirmed chat fact ("chat") is mapped to the ranker's "student-confirmed" in ONE place (`rankFactFromStored`, ISS-163); a
 *    proposed fact or any other label stays unmapped and is ignored by the ranker. Every per-option number carries "NOT PROVEN" (D-097 item 3,
 *    ISS-167: the real source of cost, scholarship chance and visa ease is not proven). A ranking failure never fails the turn: the plain reply
 *    is returned and one text-free `chat_rank_failed` line names the error class. Anonymous mode (anonymous.ts) has no such port.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { tenantScopedDb } from "@vc/db";
import {
  FencedWriterDeadlineError,
  ChatThreadNotFoundError,
  ChatTurnConflictError,
  ChatTurnLeaseLostError,
  ProfileFactNotFoundError,
  StudentFencedError,
  assertStudentNotFenced,
  listChatThreads,
  listChatThreadTitles,
  listChatContext,
  readStudentMemoryRevision,
  readStudentMemorySnapshot,
  abandonChatTurn,
  appendGuestTurns,
  MIN_AUDIT_HMAC_KEY_LENGTH,
  isPersonSubject,
  mergePersonHistory,
  armArrival,
  dropArrival,
  keepArrival,
  keptArrival,
  leaveArrival,
  takeArrival,
  takeArrivalByCode,
  resolvePerson,
  type ChatThreadDoc,
  type ResolvedPerson,
  type SiteSubject,
  claimChatTurn,
  completeChatTurn,
  createChatThread,
  decideProfileFact,
  getChatThread,
  incrementGapCount,
  listChatTurns,
  listProfileFacts,
  recentProfileFacts,
  listStudentFlags,
  markChatThreadTextNotStored,
  proposeProfileFact,
  recordStudentFlag,
  recordStudentUsage,
  type ProfileFactDoc,
  deleteApplicationDraft,
  listApplicationDrafts,
  readApplicationDraft,
  restoreApplicationDraft,
  saveApplicationDraft,
  usageFieldsOf,
  type DraftSaved,
} from "@vc/db";
import {
  DRAFT_CORE_KEYS,
  DRAFT_DOCUMENTS,
  DRAFT_KEYS,
  DRAFT_LIST_KEYS,
  DRAFTS_MAX,
  DraftDeletedSchema,
  DraftLineSchema,
  DraftListResponseSchema,
  DraftRefusalSchema,
  DraftResponseSchema,
  DraftRestoreRequestSchema,
  DraftSaveRequestSchema,
  draftFilled,
  draftFromFacts,
  draftNamed,
  draftValueProblem,
  type ApplicationDraft,
  type DraftDocument,
  type DraftKey,
  type DraftLine,
  FactDecisionRequestSchema,
  GUEST_CHAT_ID_PATTERN,
  LiveTableSchema,
  SourceSchema,
  canonicalPreferenceKey,
  streamKeyOf,
  listedDetailGroup,
  factValueText,
  keptOutOfChat,
  quoteToKeep,
  plainFactLabel,
  type FactLang,
  type MemoryPrompt,
  MAX_TURN_TEXT_LENGTH,
  ProfileResponseSchema,
  SwitchCardSurfaceSchema,
  ThreadCreatedSchema,
  ThreadCreateRequestSchema,
  ThreadListSchema,
  ArrivalArmRequestSchema,
  ArrivalArmedSchema,
  ThreadSchema,
  OUTCOME_TURN_TEXT,
  TurnRequestSchema,
  TurnResponseSchema,
  isSyntheticStudentId,
  redactPii,
  resolveLimits,
  statedNames,
  type ProfileFact,
  type TurnResponse,
} from "@vc/schemas";
import { mapUtsForm, UTS_FORM } from "@vc/schemas"; // 28 Dec: the draft against the UTS form
import { sameSisterValue, sisterFieldGroup } from "@vc/schemas"; // 29 Dec: one detail under sister field names
import {
  degreeLevelOf,
  CAREER_RECEIPT,
  CRISIS_MESSAGES,
  providerApologyFor,
  StudentInputInvalidError,
  TELE_MANAS_LINE,
  TURN_STAGES,
  countriesInLocalized,
  settledCountry,
  asksOneLine,
  TARGET_COUNTRY_KEYS,
  crisisGuard,
  universityCountries,
  universityFieldCountries,
  crisisMessageFor,
  detectLanguageOffline,
  keepAsk,
  lineFor,
  opensWithCorrection,
  correctsNothing,
  readsPlainNote,
  DRAFT_ASK_ORDER,
  DRAFT_DOCUMENT_STATUS,
  DRAFT_LABELS,
  DRAFT_LINES,
  toldParts,
  mayQuoteBack,
  chipsOnlyUi,
  DRAFT_FORM_LINES,
  DRAFT_QUESTIONS,
  REMEMBER_LINES,
  resolveReplyLang,
  pageForDataTool,
  renderDataPage,
  rankOptions,
  readLinkedSiteFacts,
  stressSignal,
  runStudentTurn,
  withoutSaveOffer,
  type DraftAsk,
  type OptionDataPort,
  type RankFactInput,
  type SpeakersFile,
  type StudentGraphConfig,
  type StudentGraphDeps,
  type StudentTurnProbe,
  type StudentKbPort,
  type TurnStage,
} from "@vc/engine";
import { emitEngineeringAlert, type EngineeringAlert, type GroundingBudget, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { AnonymousRateLimiter, leadStream, splitPageField, turnDeadlineFrom, type GuestChatLogClaimer, type TurnLead } from "./anonymous.js";
import { AuthError, bearerToken, type StudentAuthContext, type StudentJwtVerifier } from "./auth.js";
import { GATE_APPROVER_ENV, assertGoLive } from "./go-live-gate.js";
import { NO_MEMORY_POLICY, parseMemoryPolicy, type MemoryPolicy, type ProfileReadNotice, PartnerRegistryUnavailableError, isPartnerKeyToken, partnerStudentFromHeaders, type PartnerRegistry } from "./partners.js";
import { BodyTooLargeError, PATH_ID_PATTERN, respond, type ApiHandler, type ApiRequest, type ApiResponse, type ApiRoute } from "./server.js";
import { linkedPreferences } from "./linked-preferences.js";

type Db = ReturnType<typeof tenantScopedDb>;

/** The explicit A20 config flag. Default off. */
export const CHAT_FLAG_ENV = "VC_CHAT_ENABLED";
/**
 * ISS-303 (D-103): 64 KiB, the same scan budget as the anonymous route (MAX_ANONYMOUS_BODY_BYTES, ISS-135/ISS-300): about 16 times the
 * 4000-character turn limit, so a crisis phrase anywhere in an over-long message is still scanned. The crisis scan runs before the limiter
 * (A23), so it is unlimited per student; the cap bounds its CPU per request (it was 256 KiB, 40-210 ms each). A larger body is a 413 on the
 * turn route that still carries the helpline, and is never scanned.
 */
export const MAX_CHAT_BODY_BYTES = 64 * 1024;
/** The arm route takes `{}` or nothing. */
const MAX_ARM_BODY_BYTES = 1024;
export const CHAT_WINDOW_MS = 60_000;
export const CHAT_MAX_LIMITER_KEYS = 100_000;
/** p1-u8r M2: per student and thread, one crisis turn in this window is stored, flagged, escalated and counted (a turn of a higher level than the holder's runs in full and takes over the slot: cycle 1 H1). */
export const CRISIS_WRITE_WINDOW_MS = 10 * 60_000;
export const CRISIS_MAX_TRACKED_THREADS = 100_000;
/**
 * w1-chat-privacy (ISS-157): a separate, per-student crisis write budget over the same window, across threads. The per-thread slot alone leaves crisis
 * writes unbounded (a student can open a thread per request, and a textless crisis turn never confirms a slot). A turn that would write (store, flag,
 * escalate, count) spends one unit of its own kind (fix cycle 1: crisis that can escalate, concern that can escalate, textless); past the budget the turn is
 * answered with the helpline and writes nothing. The first turn of each kind in a window is never blocked.
 */
export const CRISIS_MAX_WRITES_PER_STUDENT = 10;
/** p1-u8r cycle 2: a crisis turn behind an unconfirmed holder waits at most this long for it, then escalates itself. */
export const CRISIS_QUIET_WAIT_MS = 5_000;

const LEVEL_RANK = { none: 0, concern: 1, crisis: 2 } as const;
/** p1-lk9 C1: the fixed reply to an ordinary turn from a student without guardian consent (no model is called). Student-facing; carries the helpline. */
export const GUARDIAN_CONSENT_REPLY = `To chat with me, a parent or guardian needs to give consent first. Please ask them to allow it in your account, then come back. ${TELE_MANAS_LINE}`;
/** Chat-extracted facts kept per turn (a model cannot flood a student's profile). */
export const MAX_PROPOSED_FACTS_PER_TURN = 5;

/**
 * 29 Dec: the draft this chat is about, read from our own earlier replies. Every draft reply carries a line that names the draft (course, university);
 * the newest such line wins. Nothing is stored for this: the turns of the chat are the memory.
 */
const DRAFT_NAME_RES: RegExp[] = (["en", "hi", "hi-Latn"] as const).flatMap((lang) => [DRAFT_LINES.named, DRAFT_LINES.which, DRAFT_LINES.outlineOf, DRAFT_FORM_LINES.read].map((table) =>
  new RegExp(`^${lineFor(table, lang).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace("\\{title\\}", "(.+?)")}$`, "mu")));
/** 30 Dec (w16, X7): words that stand for "no value" (the answer to the class offer, "something else"); never saved as a qualification. */
const PLACEHOLDER_VALUE = /^(?:something else|something|other|others|else|no|nope|not sure|unsure|none|n\/a|na|kuch aur|kuch or|nahi|nahin|pata nahi|कुछ और|कुछ|नहीं|नही|पता नहीं|अन्य|और कुछ)$/u;
/** 30 Dec (w16, S-31): the class the signed profile holds (1 to 12) as a plain number, or undefined. Only a site's own record counts, never a chat detail. */
export function signedClassOf(facts: readonly { key: string; value: string; source: string }[]): string | undefined {
  for (const f of facts) {
    if (f.source !== "pathlynks" && f.source !== "vidysea") continue;
    if (sisterFieldGroup(f.key) !== "level") continue;
    const n = /^(?:(?:class|grade|std|standard)\s*)?(1[0-2]|[1-9])\s*(?:st|nd|rd|th)?(?:\s*(?:class|grade|std|standard))?$/iu.exec(f.value.normalize("NFKC").trim())?.[1];
    if (n !== undefined) return n;
  }
  return undefined;
}
/** 30 Dec (w16, X7): did any earlier reply of this chat hold the class offer for this class? Then it is not made again. */
export function classOfferShown(messages: readonly { role: string; text: string }[], grade: string | undefined): boolean {
  return grade !== undefined && messages.some((m) => m.role === "assistant" && FACT_LANGS.some((l) => m.text.includes(lineFor(DRAFT_LINES.askClass, l).replace("{grade}", grade))));
}
/** 29 Dec: the country the chat offered to change ("from X to Australia"), read back from the reply the student answers; undefined when the reply offered nothing. */
const FIX_COUNTRY_RES: RegExp[] = (["en", "hi", "hi-Latn"] as const).map((lang) =>
  new RegExp(lineFor(DRAFT_FORM_LINES.fixCountry, lang).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace("\\{from\\}", "(.+?)"), "u"));
export function offeredCountryFrom(before: string): string | undefined {
  for (const re of FIX_COUNTRY_RES) { const hit = re.exec(before)?.[1]; if (hit) return hit.trim(); }
  return undefined;
}
/** 30 Dec (w16, S-31): the draft a reply lists by its course and university lines ("- Course: X" and "- University: Y" give "X, Y"), or undefined when it lists not both. The "Draft: X, Y." line is left out of a reply that lists them. */
const LISTED_TITLE_RES: [RegExp, RegExp][] = (["en", "hi", "hi-Latn"] as const).map((lang) => {
  const line = (key: "course" | "university") => new RegExp(`^- ${lineFor(DRAFT_LABELS[key], lang).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}: (.+)$`, "mu");
  return [line("course"), line("university")];
});
const NEW_DRAFT_RES: RegExp[] = (["en", "hi", "hi-Latn"] as const).flatMap((lang) => [DRAFT_LINES.fresh, DRAFT_LINES.freshMore].map((table) =>
  new RegExp(lineFor(table, lang).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\\\{(?:title|other)\\\}/gu, ".+?"), "u")));
export function listedDraftTitle(text: string): string | undefined {
  for (const [course, uni] of LISTED_TITLE_RES) {
    const c = course.exec(text)?.[1], u = uni.exec(text)?.[1];
    if (c !== undefined && u !== undefined) { const one = `${c.trim()}, ${u.trim()}`.replace(/\s+/gu, " "); return one.length > 120 ? `${one.slice(0, 117)}...` : one; }
  }
  return undefined;
}
export function chatDraftTitle(messages: readonly { role: string; text: string }[]): string | undefined {
  for (const m of [...messages].reverse()) {
    if (m.role !== "assistant") continue;
    for (const re of DRAFT_NAME_RES) { const hit = re.exec(m.text)?.[1]; if (hit) return hit.trim(); }
    // 30 Dec (w16, S-31): a reply that lists the draft's course and university names it without a line of its own; one that says a new draft was started does not make it the open one (as before).
    const listed = NEW_DRAFT_RES.some((re) => re.test(m.text)) ? undefined : listedDraftTitle(m.text);
    if (listed !== undefined) return listed;
  }
  return undefined;
}

/** The closed list of chat routes; equals the draft's student paths minus voice (a test keeps them equal). */
export const CHAT_ROUTES: readonly ApiRoute[] = Object.freeze(
  (
    [
      ["listChatThreads", "GET", "/v1/students/{studentId}/chat/threads"],
      ["createChatThread", "POST", "/v1/students/{studentId}/chat/threads"],
      ["getChatThread", "GET", "/v1/students/{studentId}/chat/threads/{threadId}"],
      ["postChatTurn", "POST", "/v1/students/{studentId}/chat/threads/{threadId}/turns"],
      ["getChatProfile", "GET", "/v1/students/{studentId}/chat/profile"],
      ["decideProfileFact", "POST", "/v1/students/{studentId}/chat/profile/facts/{factId}/decision"],
      ["armChatArrival", "POST", "/v1/students/{studentId}/chat/arrival/arm"],
      ["listApplicationDrafts", "GET", "/v1/students/{studentId}/chat/drafts"],
      ["saveApplicationDraft", "POST", "/v1/students/{studentId}/chat/drafts"],
      ["getApplicationDraft", "GET", "/v1/students/{studentId}/chat/drafts/{draftId}"],
      ["restoreApplicationDraft", "POST", "/v1/students/{studentId}/chat/drafts/{draftId}/restore"],
      ["deleteApplicationDraft", "POST", "/v1/students/{studentId}/chat/drafts/{draftId}/delete"],
    ] as const
  ).map(([id, method, path]) => ({ id, method, path, roles: "student" }) as unknown as ApiRoute),
);

/** The Pathlynks profile port failed. A 503: an empty profile would hide what is in use. Carries no cause. */
export class ChatProfileUnavailableError extends Error {
  constructor() {
    super("ChatProfileUnavailableError: the Pathlynks profile could not be read");
    this.name = "ChatProfileUnavailableError";
  }
}

export class ChatConfigError extends Error {
  constructor(message: string) {
    super(`ChatConfigError: ${message}`);
    this.name = "ChatConfigError";
  }
}

/** Reads the flag: unset, empty and "false" are off; exactly "true" is on; anything else is a config error (never a silent on or off). */
export function chatEnabledFromEnv(env: Record<string, string | undefined>): boolean {
  const raw = env[CHAT_FLAG_ENV]; // exact, like voice: no trim, so " true" or "false " is a config error, never a silent on or off
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw new ChatConfigError(`${CHAT_FLAG_ENV} must be "true" or "false" (got a different value)`);
}

// ---------------------------------------------------------------------------
// Dependencies
// ---------------------------------------------------------------------------

/** The Pathlynks-supplied profile (read live; never stored by this service). A failing port is a 503, not an empty profile. */
export interface PathlynksProfilePort {
  facts(who: { tenantId: string; studentId: string }, notice?:ProfileReadNotice, turn?: object): Promise<readonly ProfileFact[]>;
}

/**
 * 29 Dec (S-24): a turn that weighs two countries, or a reply that recommends one of two, never proposes a change of the target country by itself.
 * The student's own words decide: two countries named in them settle nothing; one country named settles that country only; none named settles
 * nothing when the reply names two or more. Other details pass untouched.
 */
export function keepSettledCountry<T extends { key: string; value: string }>(facts: readonly T[], text: string, _reply?: string | undefined): T[] {
  // 30 Dec (repair): only the student's own words settle a country; a reply that names one never does. Home country, "X, not Y" and the like: see settledCountry.
  const settled = settledCountry(text, true);
  return facts.filter((f) => {
    if (canonicalPreferenceKey(f.key) !== "target_country" && !TARGET_COUNTRY_KEYS.has(f.key.toLowerCase())) return true;
    return settled !== undefined && countriesInLocalized(f.value).every((c) => c === settled);
  });
}

/** Proposes facts heard in a stored turn. Receives the live (unredacted) text; whatever it returns is redacted before it is stored. */
export type FactExtractor = (turn: {
  tenantId: string;
  studentId: string;
  threadId: string;
  turnId: string;
  text: string;
  /** Absent when the detail is read while the answer is still being written. */
  response?: TurnResponse;
  /** 22 Dec: what the student already saved, so "correction: it is the coding club" changes that detail and does not add a second one. */
  known?: { key: string; value: string }[];
}) => Promise<ReadonlyArray<{ key: string; value: string; quote?: string; sourceLang?: string; sensitive?: boolean; /** The saved interest, hobby, activity or skill this one corrects. */ replaces?: string }>>;
/** What one turn's extraction left behind: the rows it touched, and whether the student gave a detail that belongs to their account, or a private one, which chat never keeps. */
interface Heard { rows: ProfileFactDoc[]; account: boolean; private: boolean }
const FACT_LANGS: readonly FactLang[] = ["en", "hi-Latn", "hi"];
/**
 * 22 Dec: how long the answer to "remember that ..." waits for the detail to be read. Later than this it is noted after the answer.
 * 23 Dec: counted from the start of the turn (at least a quarter of it is left after a slow start), so the time the message took to be understood is not added to it: 5 s and
 * then 8 s made a correction take 13 s.
 */
export const REMEMBER_WAIT_MS = 10_000;
/** 23 Dec: how long a yes waits for its details to be written and read back. Later than this they are told as not saved yet. */
export const SAVE_WAIT_MS = 5_000;

/** Does an answer end by asking for something of its own? A question mark anywhere in its last paragraph, or a request for a yes: a yes typed next belongs to that. */
const asksOfItsOwn = (message: string): boolean => {
  const tail = (message.trim().split(/\n\s*\n/u).pop() ?? "").replace(/^(?:yes|haan|हाँ|हां)\s*[,.!।:–—-]\s*/iu, "");
  return /[?？](?=["'”’)\]*_]*(?:\s|$))/u.test(tail) || /(?<![\p{L}\p{M}])(?:yes|haan|हाँ|हां)(?![\p{L}\p{M}])/iu.test(tail);
};

/** A detail chat neither shows nor asks about, however it got into the memory. Marks read back on a voice call and accepted there stay usable. */
const keptAway = (f: { key: string; value: string; quote?: string | undefined }): boolean => ["account", "private"].includes(keptOutOfChat(f.key, f.value, f.quote) ?? "");

/** These fields are never learned or sent back as personalization, including legacy confirmed rows. */
// These facts belong to the authenticated portal. Chat and voice proposals
// cannot supply them when a portal is unavailable or a student opts out.
const PL_PROGRESS_KEYS = new Set(["assessment_status", "assessment_learning_style", "quest_next_step", "quest_extracurriculars", "career_matches"]);
export function isEligibleMemoryFact(key: string): boolean {
  if (PL_PROGRESS_KEYS.has(key)) return false;
  const label = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return !/name|email|phone|address|dateofbirth|birthday|birthdate|^dob$|password|passcode|credential|apikey|accesstoken|refreshtoken|bearer|secret|report|transcript/.test(label);
}

/**
 * vidysea-53 P2 (1 Dec): a question, comparison or request the student made in chat is an event, not a fact about them, so it is never
 * offered for saving ("career pay comparison: MBA vs data science (student asked which pays better)").
 */
export function isChatEventFact(key: string, value: string): boolean {
  // Words are matched with letter/number edges (not ), and "_" counts as a space, so a snake_case key such as "career_comparison" is caught.
  // Event words in the KEY ("question", "query", "request", "comparison") mark an event; in the VALUE they can be part of a real interest
  // ("SQL query languages", "public vs private universities - prefers public"), so the value is checked only for question or request wording.
  // Statements that start with "Do not", "Can't" or "Should be" are real constraints and are kept.
  const k = key.replace(/_/g, " ");
  const v = value.replace(/_/g, " ");
  const word = (alt: string): RegExp => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${alt})(?![\p{L}\p{N}])`, "iu");
  return word(String.raw`compare|comparing|comparison|comparisons|questions?|quer(?:y|ies)|requests?|enquir(?:y|ies)|inquir(?:y|ies)`).test(k)
    || /\?|？/u.test(v)
    || word(String.raw`comparing|comparison|difference between|pros and cons|which (?:is |one is )?(?:better|best|cheaper|pays)|kaun|kaunsa|konsa|kon sa|kaun sa`).test(v)
    || word(String.raw`(?:student|user|they|he|she)\s+(?:asked|asks|asking|requested|requests|wondered|wondering|wanted to know|wants to know|curious)`).test(v)
    || word(String.raw`(?:asked|asking|wants? to know|wanted to know)\s+(?:which|what|whether|if|how|about|for)`).test(v)
    || /कौन|क्या|किसमें|तुलना/u.test(v);
}

/** Keep the existing public preference label while storage aliases share one identity. */
function publicFactKey(key: string, value?: string): string {
  const canonical = canonicalPreferenceKey(value === undefined ? key : streamKeyOf(key, value)); // 30 Dec (w16, S-28): an older "study plan: science" row reads as the stream
  return canonical === "target_country" ? "target-country" : canonical ?? key;
}

/** The label every number the ranking puts in front of a student carries until its data source is proven (D-097 item 3, ISS-167). */
export const NOT_PROVEN_LABEL = "NOT PROVEN";
const NL2 = "\n\n";
const NOT_PROVEN_NOTICE = `${NOT_PROVEN_LABEL}: the cost, scholarship chance and visa ease figures shown for each option do not come from a verified data source yet. Check them yourself before relying on them; the decision is yours.`;

/**
 * ISS-163, the ONE mapping from the db's label to the ranker's. `proposeProfileFact` stores every chat fact with source "chat"; once the student
 * confirms it (status "confirmed") it is the student's own fact, which the ranker knows as "student-confirmed". Nothing else is relabelled: a
 * proposed fact stays "chat" and any other label is passed through, so the ranker ignores them and counts them.
 */
export function rankFactFromStored(f: Pick<ProfileFactDoc, "key" | "value" | "status" | "source">): RankFactInput {
  const confirmedInChat = f.source === "chat" && f.status === "confirmed";
  return { key: publicFactKey(f.key, f.value), value: f.value, source: confirmedInChat ? "student-confirmed" : f.source, status: f.status };
}

/** P1 U6w: what the chat path needs to rank options. The option list is the caller's (Q-U6b-2 is undecided); the option data is fixture-backed until a real source is proven. */
export interface ChatRankingDeps {
  port: OptionDataPort;
  /** The option ids to compare for this student. Empty = nothing to rank (the plain reply is returned). */
  optionIds(who: { tenantId: string; studentId: string }): readonly string[] | Promise<readonly string[]>;
  /** Unvalidated per-tenant weight vector; absent = the default student-success weights. */
  weightsForTenant?(tenantId: string): unknown;
}

type ChatErrorLine = { level: "error"; event: string; ts: string; status?: number; error?: string; write?: string; deadlineMs?: number };
type DeliveryContext = "ready" | "disabled" | "changed" | "unavailable" | "error";
type DeliveryLine = {
  level:"info"; event:"chat_profile_delivery"; ts:string;
  site:"vidysea-dev"|"pathlynks-preprod"; identity:"student"|"proxy"; pairing:"off"|"unsupported"|"linked"|"unlinked";
  reader:Parameters<ProfileReadNotice>[0]|"custom"; shape?:Parameters<ProfileReadNotice>[1]; cached?:boolean;
  context:DeliveryContext; tool?:string;
  arrived?:ReturnType<typeof recordPresence>; kept?:ReturnType<typeof recordPresence>;
};
export type ChatLogLine = ChatErrorLine | DeliveryLine;

// Only fixed presence bits for the portal facts under test. No free-form key,
// value, reason, subject, thread, prompt or generated text leaves this boundary.
function recordPresence(facts:readonly ProfileFact[]) {
  const has=(source:"vidysea"|"pathlynks",key:string)=>facts.some(f=>f.source===source && f.key===key);
  return {
    shortlist:has("vidysea","shortlist"), journey:has("vidysea","journey_plans"),
    assessment:has("pathlynks","assessment_status"), next:has("pathlynks","quest_next_step"),
    matches:has("pathlynks","career_matches"), linkedShortlist:has("vidysea","Vidysea shortlisted programmes"),
    linkedAssessment:has("pathlynks","PathLynks assessment status"),
  };
}
/** T-055.11. Use only current-site presence bits that survived the policy cap.
 * Never disclose the name-redaction preflight, linked records or raw diagnostics. */
function accountReadSummary(line: DeliveryLine): string {
  if (line.context !== "ready" || !line.kept || !line.arrived)
    return "Account details are not available for this reply. Please ask again.";
  const site = line.site === "vidysea-dev" ? "Vidysea" : "PathLynks";
  const profile = line.shape === "progress" ? "profile with progress" :
    line.shape === "expanded" ? "expanded profile" : line.shape === "basic" ? "basic profile" : "profile";
  const records = line.site === "vidysea-dev"
    ? [line.arrived.shortlist && line.kept.shortlist && "shortlist", line.arrived.journey && line.kept.journey && "journey plans"]
    : [line.arrived.assessment && line.kept.assessment && "assessment status", line.arrived.matches && line.kept.matches && "career matches",
       line.arrived.next && line.kept.next && "next activity"];
  const available = records.filter(Boolean).join(", ");
  const summary = line.reader === "missing" ? `No ${site} account data reached this reply.`
    : !line.shape && !available ? `I couldn't verify any ${site} records for this reply.`
    : `I received your ${profile} from ${site}.` + (available ? ` I can see your ${available}.` : " I couldn't verify additional records for this reply.");
  return summary + (line.pairing === "linked" ? " Shared chat is active in this session." : " Shared chat is not active in this session.");
}

const DELIVERY_TOOLS=new Set(["search_kb","navigate_steps","rank_options","profile_view",
  "vidysea_shortlisted_programmes","vidysea_journey_maps","pathlynks_assessment","pathlynks_report",
  "pathlynks_career_fit","pathlynks_year_plan"]);

/** vc-admin-control VA17: the tokens and cost one turn spent, summed by the provider's usage callback while the turn runs inside `TurnUsageSink.scope`. */
export interface UsageMeter {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/**
 * vc-admin-control VA17: where a finished turn's text-free usage row goes (production: `createAdminStore(db).usage.record`, wrapped in index.ts).
 * `scope` runs the model-calling part of a turn with a fresh meter in scope; `record` writes one row. No text, no raw student id crosses this seam:
 * the implementation turns `studentId` into the HMAC `studentKey` and an anonymous turn passes none. A failure here never fails or changes a turn.
 */
export interface TurnUsageSink {
  scope<T>(fn: (meter: UsageMeter) => Promise<T>): Promise<T>;
  record(entry: { siteId: string; studentId?: string; mode: "chat" | "voice" | "guest"; latencyMs: number; answered: boolean; guardrail?: string; stages?: Record<string, number>; fields?: ReturnType<typeof usageFieldsOf>; conversationId?: string }, meter: UsageMeter): Promise<void>;
}

/** A server-verified pairing for two specific tenants. */
export interface ChatPersonDeps {
  acceptsSubject?(site: SiteSubject): boolean;
  readLinkedProfile?(site: SiteSubject): ReturnType<typeof readLinkedSiteFacts>;
  vidyseaTenantId: string;
  pathlynksTenantId: string;
  pairing: {
    getPathlynksPairing(vidyseaUserId: string): Promise<{ ok: boolean; rows?: readonly Record<string, unknown>[] }>;
    getVidyseaPairing(pathlynksStudentId: string): Promise<{ ok: boolean; rows?: readonly Record<string, unknown>[] }>;
  };
  /** @deprecated Pairing lookups now share only concurrent requests. */
  keepMs?: number;
  /** Deadline for one pairing read. Default 3000 ms. */
  timeoutMs?: number;
  /**
   * G6: tenants whose partner-key (proxy) turns may be linked. The partner's server vouches for the student; the pairing itself still comes only
   * from `pairing`. Absent: proxy turns never get a person.
   */
  proxyTenants?: readonly string[];
}

export interface ChatApiDeps {
  verifier: StudentJwtVerifier;
  /**
   * pc-partner-keys K3 (D-111): the partner registry. A bearer that starts with `vck_` is a partner key (never a JWT): the partner's backend vouches for the student
   * with X-VC-Student-Id / X-VC-Student-Age / X-VC-Guardian-Consent, and the tenant is the partner's id, so one partner can never reach another's students. Absent: a
   * `vck_` bearer is a 401. The JWT path is unchanged.
   */
  partners?: Pick<PartnerRegistry, "authenticate">;
  /** The tenant-scoped `virtual_counsellor` Db. Called only after the student token verified. */
  dbForTenant(tenantId: string): Db;
  kb: StudentKbPort;
  provider: LlmProvider;
  skillsDir: string;
  speakers: SpeakersFile;
  profile?: PathlynksProfilePort;
  memoryPolicyForTenant?(tenantId:string):Promise<MemoryPolicy|undefined>;
  extractFacts?: FactExtractor;
  /** p1-u6w: when set, a `rank_options` turn is answered with the ranked options. */
  ranking?: ChatRankingDeps;
  /** The tenant's escalation path (production: `(i) => escalateTurns(db, i, escalationDeps)`). Never used for an unconsented minor. */
  escalateForTenant?(tenantId: string, db: Db): StudentGraphDeps["escalate"];
  /** A6: this tenant accepts only `syn-` student ids. */
  sandboxTenantId?: string;
  /** Per-tenant override of the D-088 limits (only `requestsPerMinute` is read). */
  limitsForTenant?(tenantId: string): Parameters<typeof resolveLimits>[0];
  config?: Partial<StudentGraphConfig>;
  /**
   * vc-admin-control S5/S6: the live read-only Pathlynks port, its timeout and the stored navigation catalogue. They are handed ONLY to the tenant named by
   * `pathlynksTenantId` (the Pathlynks site): another tenant's student id is never looked up in the Pathlynks database, whatever the id is.
   */
  pathlynks?: StudentGraphDeps["pathlynks"];
  pathlynksTimeoutMs?: number;
  navCatalogue?: StudentGraphDeps["navCatalogue"];
  pathlynksTenantId?: string;
  /** Exact authenticated-tenant runtime selection; never accepts a request-supplied platform. */
  platformForTenant?(tenantId: string): Pick<StudentGraphDeps, "pathlynks" | "vidysea" | "navCatalogue" | "pathlynksTimeoutMs"> | undefined;
  /**
   * unified-history (unit E): one student, one chat across Vidysea and PathLynks. With it, a signed-in turn resolves a VC person; when a verified
   * pairing names the student's account on the other site, both accounts share the person, the history lists show both sites' threads, and the other
   * site's existing read-only status joins the turn's fixed facts. Absent = every account is its own (the earlier behaviour). Never reached by a guest.
   */
  persons?: ChatPersonDeps;
  /** vc-admin-control VA17: per-turn usage rows (tokens, cost, latency). Absent = nothing is recorded. */
  usage?: TurnUsageSink;
  /**
   * D-177: carries a guest's signed-out chat into the account. With it, a verified turn that carries a valid `guestChatId` claims the unclaimed guest rows of
   * that chat id for THIS student's tenant (once) and copies them into the thread as `source: "guest"`. A failure is logged (no text) and never fails the turn.
   * Absent = `guestChatId` is ignored.
   */
  guestLog?: GuestChatLogClaimer;
  /**
   * D-177: the secret that keys the claim marker (HMAC-SHA256 over tenant and student), so a claimed row's `claimedBy` cannot be recomputed from ids.
   * Absent (env VC_GUEST_CLAIM_KEY unset) = the carry-over is off, logged once.
   */
  guestClaimKey?: string;
  /** D-177: the carry-over is cut at this deadline (default GUEST_CARRY_DEADLINE_MS); a timeout is logged without text and the live reply goes out. */
  guestCarryDeadlineMs?: number;
  /**
   * P1 LK7 (D-105): the language and safety parts of the student graph's deps, passed through unchanged to every variant of the graph
   * (the model language detector, the reply-language allow-list, the LK5 safety screen). Absent = the offline script test and no screen.
   */
  graph?: Pick<StudentGraphDeps, "detectLanguage" | "replyLangs" | "safetyScreen" | "grounding" | "siteSearchTenants" | "siteSearch" | "understand" | "handoverOn">;
  /** H6: per-thread and per-day cap on grounded calls (and the spend guard); over a cap the turn falls back to the model-only guidance. Absent = uncapped. */
  groundingBudget?: GroundingBudget;
  now?: () => Date;
  nowMs?: () => number;
  /** T-057: one overall deadline (ms) for a non-crisis graph run; past it the turn is the retryable apology, never a 500 (default `VC_TURN_DEADLINE_MS` or TURN_DEADLINE_MS). Crisis turns have none. */
  turnDeadlineMs?: number;
  /** Tests only: the wait of `REMEMBER_WAIT_MS` and of `SAVE_WAIT_MS`. */
  rememberWaitMs?: number;
  /** p1-u8r cycle 2: how long a crisis turn waits for an unconfirmed slot holder before it escalates itself (default CRISIS_QUIET_WAIT_MS). */
  quietWaitMs?: number;
  /** w1-chat-privacy (ISS-157): crisis turns per student per window that may write (default CRISIS_MAX_WRITES_PER_STUDENT). */
  crisisWritesPerStudent?: number;
  /** Text-free failures and test portal delivery diagnostics. Default: one JSON line on stderr. */
  log?: (line: ChatLogLine) => void;
  /** P1 alerts A1 (D-108 item 7): the engineering-alert sink. Default: the T-021 mechanism (`emitEngineeringAlert`: stderr line plus a Langfuse error span). */
  alert?: (alert: EngineeringAlert) => void;
}

/** A1: at most one safety-screen outage alert per this many ms per process, so a long outage is one page, not one per student turn. */
export const SAFETY_SCREEN_ALERT_INTERVAL_MS = 5 * 60_000;

export interface ChatRouteConfig {
  /** From `chatEnabledFromEnv`. False -> `createChatApi` builds nothing. */
  enabled: boolean;
  gatesDir: string;
  now?: Date;
  approver?: string;
  /** Environment checked for LangChain/LangSmith tracing switches. Default: process.env. */
  env?: Record<string, string | undefined>;
}

const TRACING_VARS = ["LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2"] as const;

/** The pre-connect checks of `createChatApi` (startApi runs them before it opens a Mongo connection): the A20 gate and tracing off. */
export function assertChatGoLive(route: Pick<ChatRouteConfig, "gatesDir" | "now" | "approver" | "env">): void {
  // pc-hardening-4 P1 (ISS-pc-hardening-3-1, the chat twin of pc-hardening-3 K3): the approver comes from the env the caller passed (the one startApi reads everything else from);
  // process.env is the fallback only when no env was passed. The "" (never undefined) stops assertGoLive's own process.env default from being re-read here.
  const env = route.env ?? process.env;
  assertGoLive(route.gatesDir, "student-routes", route.now, route.approver ?? env[GATE_APPROVER_ENV] ?? "");
  for (const name of TRACING_VARS) {
    if (/^(true|1|yes|on)$/i.test(env[name]?.trim() ?? "")) {
      throw new ChatConfigError(`${name} switches request tracing on; chat stores redacted text only, and a trace would hold the unredacted text, so the routes will not start`);
    }
  }
}

function defaultLog(line: ChatLogLine): void {
  // eslint-disable-next-line no-console
  console.error(JSON.stringify(line));
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

const SEG = "([A-Za-z0-9][A-Za-z0-9._-]{0,127})";
type RouteId = "listChatThreads" | "createChatThread" | "getChatThread" | "postChatTurn" | "getChatProfile" | "decideProfileFact" | "armChatArrival"
  | "listApplicationDrafts" | "saveApplicationDraft" | "getApplicationDraft" | "restoreApplicationDraft" | "deleteApplicationDraft";
const MATCHERS: ReadonlyArray<{ id: RouteId; method: "GET" | "POST"; re: RegExp; names: readonly string[] }> = [
  { id: "listChatThreads", method: "GET", re: new RegExp(`^/v1/students/${SEG}/chat/threads$`), names: ["studentId"] },
  { id: "createChatThread", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/threads$`), names: ["studentId"] },
  { id: "getChatThread", method: "GET", re: new RegExp(`^/v1/students/${SEG}/chat/threads/${SEG}$`), names: ["studentId", "threadId"] },
  { id: "postChatTurn", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/threads/${SEG}/turns$`), names: ["studentId", "threadId"] },
  { id: "getChatProfile", method: "GET", re: new RegExp(`^/v1/students/${SEG}/chat/profile$`), names: ["studentId"] },
  { id: "decideProfileFact", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/profile/facts/${SEG}/decision$`), names: ["studentId", "factId"] },
  { id: "armChatArrival", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/arrival/arm$`), names: ["studentId"] },
  { id: "listApplicationDrafts", method: "GET", re: new RegExp(`^/v1/students/${SEG}/chat/drafts$`), names: ["studentId"] },
  { id: "saveApplicationDraft", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/drafts$`), names: ["studentId"] },
  { id: "getApplicationDraft", method: "GET", re: new RegExp(`^/v1/students/${SEG}/chat/drafts/${SEG}$`), names: ["studentId", "draftId"] },
  { id: "restoreApplicationDraft", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/drafts/${SEG}/restore$`), names: ["studentId", "draftId"] },
  { id: "deleteApplicationDraft", method: "POST", re: new RegExp(`^/v1/students/${SEG}/chat/drafts/${SEG}/delete$`), names: ["studentId", "draftId"] },
];
const CHAT_PREFIX = /^\/v1\/students\/[^/]+\/chat(\/|$)/;

function pathOf(req: ApiRequest): string | undefined {
  try {
    return new URL(req.url, "http://vc-api.invalid").pathname;
  } catch {
    return undefined;
  }
}

/** Routes the chat paths to `chat` (when built) and everything else to the main handler untouched. */
export function withChatRoutes(main: ApiHandler, chat: ApiHandler | undefined): ApiHandler {
  if (!chat) return main;
  return (req) => {
    const pathname = pathOf(req);
    return pathname !== undefined && CHAT_PREFIX.test(pathname) ? chat(req) : main(req);
  };
}

interface Matched {
  id: RouteId;
  params: Record<string, string>;
}
function matchRoute(pathname: string, method: string): Matched | "method" | undefined {
  let sawPath = false;
  for (const m of MATCHERS) {
    const hit = m.re.exec(pathname);
    if (!hit) continue;
    sawPath = true;
    if (m.method !== method) continue;
    const params: Record<string, string> = {};
    m.names.forEach((n, i) => (params[n] = hit[i + 1]!));
    return { id: m.id, params };
  }
  return sawPath ? "method" : undefined;
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

const NOT_FOUND = () => respond(404, { error: "not_found" });
const fail = (status: number, error: string, headers?: Record<string, string>): ApiResponse => respond(status, { error }, headers);

/** Known failures to fixed responses; null for an unexpected error (a logged 500). */
function mapError(err: unknown): ApiResponse | null {
  if(err instanceof TypeError && err.message==="ChatTurnMemoryChanged")return respond(409,{error:"memory_changed",retryWithNewTurn:true});
  if(err instanceof TypeError && (err.message==="ProfileFactChanged" || err.message==="ChatThreadTextNotStored"))return fail(409,"memory_changed");
  if(err instanceof TypeError && err.message==="Invalid memory cursor or limit")return fail(400,"invalid_request");
  if (err instanceof StudentFencedError) return fail(409, "student_fenced");
  if (err instanceof FencedWriterDeadlineError) return fail(503, "writer_deadline");
  if (err instanceof ChatThreadNotFoundError || err instanceof ProfileFactNotFoundError) return NOT_FOUND();
  if (err instanceof ChatProfileUnavailableError) return fail(503, "profile_unavailable");
  if (err instanceof Error && err.message.startsWith("ApplicationDraftNotSaved")) return fail(503, "not_saved");
  if (err instanceof ChatTurnConflictError) return fail(409, "turn_id_conflict");
  if (err instanceof ChatTurnLeaseLostError) return fail(409, "turn_in_progress", { "retry-after": "2" });
  if ((err as { code?: unknown } | null)?.code === 11000) return fail(409, "conflict");
  return null;
}

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");
// Same exact subject format as the PathLynks pre-prod signed profile reader.
const PREPROD_ASSESSMENT_SUBJECT = /^preprod\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A page link by itself is not a reason to read the screen. Require the exact
// catalog fallback, including its localized message, tenant and single source.
function missingDevShortlist(response:TurnResponse):boolean {
  const page=pageForDataTool("vidysea_shortlisted_programmes","vidysea-dev");
  const [source]=response.sources;
  if(!page || response.sources.length!==1 || source?.id!=="catalog-shortlist" || source.kind!=="web" ||
     source.title!==page.label || source.url!=="https://dev-new.vidysea.com/student/journey-details?section=shortlisted" ||
     response.claims.length || response.profileFactsUsed?.length) return false;
  return (["en","hi-Latn","hi"] as const).some(lang=>response.message===renderDataPage(page,lang).message);
}

// The engine supplies rows separately from the answer. Only mirror a complete,
// unchanged list below its heading. A matching prefix or a second list is ambiguous.
function matchingRecordRows(raw: unknown, kind: "categories" | "shortlist", message: string | undefined) {
  const table = LiveTableSchema.safeParse(raw);
  if (!table.success || table.data.kind !== kind || !message) return;
  const [heading, ...lines] = message.split("\n");
  const rows = table.data.rows;
  if (kind === "categories") {
    const partial = /^I can verify ([1-9]) of the (10|[1-9]) requested career categories on PathLynks\.$/.exec(heading);
    if (partial ? Number(partial[1]) !== rows.length || Number(partial[2]) <= rows.length
                : heading !== "Your career categories in PathLynks order") return;
  } else if (!["Your shortlisted programmes on Vidysea:", "Vidysea par aapki shortlist:", "Vidysea पर आपकी शॉर्टलिस्ट:"].includes(heading)) return;
  if (!rows.every(([name, detail], i) => lines[i] === (
    kind === "categories" ? (i + 1) + ". " + name + " (" + detail + ")" : "- " + name + " at " + detail
  ))) return;
  if (lines.slice(rows.length).some(line => /^\s*(?:\d+[.)]|[-*•])/.test(line))) return;
  return table.data;
}

/** A live portal prompt cannot be reissued by a stored response, even a legacy or malformed one. */
function storedTurnResponse(raw: unknown) {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    // Apply the same boundary as publication, including old malformed action payloads.
    const { assessmentCheck: _assessment, matchCheck: _match, activityCheck: _activity, shortlistCheck: _shortlist, liveRecord: _record,
      liveTable: _table, ui: _ui, hostAction: _host, ...rest } = raw as Record<string, unknown>;
    return TurnResponseSchema.safeParse(rest);
  }
  return TurnResponseSchema.safeParse(raw);
}

interface Who {
  signedStudent: boolean;
  ctx: StudentAuthContext;
  db: Db;
  now: Date;
  /** unified-history: the student's account on the other site, when the pairing table names one (set by `personFor`). */
  other?: SiteSubject;
}

/**
 * Builds the chat handler, or `undefined` when `route.enabled` is false (nothing is built and the paths fall through to the main handler).
 * When enabled it first requires the A20 go-live gate (GoLiveRefusedError) and an environment with tracing off.
 */
/** D-177: the sign-in carry-over never holds the signed-in reply longer than this. */
export const GUEST_CARRY_DEADLINE_MS = 1500;

interface CarryState {
  done: boolean;
  /** G5: this chat id has no rows for the student's tenant (nothing to carry); the reply says guestChatNone. */
  none?: boolean;
  deferred?: () => Promise<unknown>;
}

export function createChatApi(deps: ChatApiDeps, route: ChatRouteConfig): ApiHandler | undefined {
  if (!route.enabled) return undefined;
  assertChatGoLive(route);
  const log = (line: ChatLogLine) => {
    try {
      (deps.log ?? defaultLog)(line);
    } catch {
      // a failing logger must not fail the request
    }
  };
  const nowDate = () => (deps.now ? deps.now() : new Date());
  const logEvent = (event: string, extra: Partial<ChatErrorLine> = {}) => log({ level: "error", event, ts: nowDate().toISOString(), ...extra });
  let guestCarryOffLogged = false; // D-177: the "carry-over off, no claim key" line is written once per handler
  // A1: the authenticated safety screen is down (every such student turn gets the fixed crisis message). The engineering alert carries no student
  // text and is rate limited per process; a throwing sink must not fail the turn, and the window opens even then so a broken sink is not retried per turn.
  let lastScreenAlertAt: number | undefined;
  const alertScreenOutage = () => {
    const at = nowDate().getTime();
    if (lastScreenAlertAt !== undefined && at - lastScreenAlertAt < SAFETY_SCREEN_ALERT_INTERVAL_MS) return;
    lastScreenAlertAt = at;
    try {
      (deps.alert ?? emitEngineeringAlert)({ event: "alert_safety_screen_outage", attributes: { write: "safety_screen" } });
    } catch {
      // alerting must never fail a student turn
    }
  };

  // One limiter per distinct limit value (a tenant override makes a new one); the key is tenant + student, salted and hashed in the limiter.
  const limiters = new Map<number, AnonymousRateLimiter>();
  const limiterFor = (limit: number): AnonymousRateLimiter => {
    let l = limiters.get(limit);
    if (!l) {
      l = new AnonymousRateLimiter({ limit, windowMs: CHAT_WINDOW_MS, maxKeys: CHAT_MAX_LIMITER_KEYS, nowMs: deps.nowMs ?? Date.now });
      limiters.set(limit, l);
    }
    return l;
  };

  // p1-u8r M2: crisis writes are bounded per student and thread (in memory, oldest evicted). Map order is insertion order, so delete + set keeps it oldest-first.
  // Cycle 1 H1: the slot remembers the level of the turn that holds it. A turn of a HIGHER level (concern, then crisis) is never quiet: it runs the
  // full path and upgrades the slot, and if it then fails the previous holder's slot is put back. Only a turn of equal or lower level is quiet.
  // Cycle 2: `confirmed` is set only when the holder's flag went through AND its escalate port was really called and succeeded. A holder that cannot
  // escalate (textless: over-long, or an unconsented minor) takes rank 0, so any later concern or crisis takes over. A failed holder's slot is marked
  // `released` and is never put back. `done` settles true on confirmation and false on release; a turn behind an unconfirmed holder awaits it (bounded).
  interface CrisisSlot {
    until: number;
    rank: number;
    confirmed: boolean;
    released: boolean;
    done: Promise<boolean>;
    settle: (escalated: boolean) => void;
  }
  const crisisSlots = new Map<string, CrisisSlot>();
  const nowMs = () => (deps.nowMs ?? Date.now)();
  const quietWaitMs = deps.quietWaitMs ?? CRISIS_QUIET_WAIT_MS;
  const turnDeadlineMs = deps.turnDeadlineMs ?? turnDeadlineFrom(route.env ?? process.env);
  const takeCrisisSlot = (key: string, rank: number): { holds: boolean; slot: CrisisSlot; prev?: CrisisSlot } => {
    const t = nowMs();
    const found = crisisSlots.get(key);
    const active = found !== undefined && found.until > t && !found.released ? found : undefined;
    if (active !== undefined && rank <= active.rank) return { holds: false, slot: active };
    crisisSlots.delete(key);
    while (crisisSlots.size >= CRISIS_MAX_TRACKED_THREADS) crisisSlots.delete(crisisSlots.keys().next().value as string);
    let settle!: (escalated: boolean) => void;
    const done = new Promise<boolean>((r) => (settle = r));
    const slot: CrisisSlot = { until: t + CRISIS_WRITE_WINDOW_MS, rank, confirmed: false, released: false, done, settle };
    crisisSlots.set(key, slot);
    return { holds: true, slot, ...(active !== undefined ? { prev: active } : {}) };
  };
  /** Gives the slot back after a failed holder; a slot another turn has taken over since is left alone, and the slot it replaced returns unless it failed too. */
  const releaseCrisisSlot = (key: string, slot: CrisisSlot, prev: CrisisSlot | undefined) => {
    slot.released = true;
    slot.settle(false);
    if (crisisSlots.get(key) !== slot) return;
    crisisSlots.delete(key);
    if (prev !== undefined && !prev.released && prev.until > nowMs()) crisisSlots.set(key, prev);
  };
  // w1-chat-privacy (ISS-157): the per-student, per-kind-of-turn write budget (the key carries the kind, see handleTurn). Fixed window, oldest evicted (an eviction can only hand a student a fresh budget, never block one).
  const crisisBudgets = new Map<string, { used: number; until: number; refunds?: number }>();
  const crisisWritesMax = Math.max(1, Math.floor(deps.crisisWritesPerStudent ?? CRISIS_MAX_WRITES_PER_STUDENT));
  /** Spends one write unit for this student; false when the window's budget is used up. */
  const takeCrisisBudget = (key: string): boolean => {
    const t = nowMs();
    const found = crisisBudgets.get(key);
    if (found !== undefined && found.until > t) {
      if (found.used >= crisisWritesMax) return false;
      found.used++;
      return true;
    }
    crisisBudgets.delete(key);
    while (crisisBudgets.size >= CRISIS_MAX_TRACKED_THREADS) crisisBudgets.delete(crisisBudgets.keys().next().value as string);
    crisisBudgets.set(key, { used: 1, until: t + CRISIS_WRITE_WINDOW_MS });
    return true;
  };
  /** 28 Dec: gives one unit back to the window it was spent in (never below 0). A window that has since ended is left alone. */
  const refundCrisisBudget = (key: string, until: number) => {
    const found = crisisBudgets.get(key);
    // Refunds are capped at the budget itself per window, so a port that stays down cannot lift the bound (28 Dec repair).
    if (found !== undefined && found.until === until && found.used > 0 && (found.refunds ?? 0) < crisisWritesMax) { found.used--; found.refunds = (found.refunds ?? 0) + 1; }
  };
  /** True when the holder escalated within the bounded wait; false when it failed or is still in flight after it. */
  const awaitHolder = async (slot: CrisisSlot): Promise<boolean> => {
    if (slot.confirmed) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((r) => {
      timer = setTimeout(() => r(false), quietWaitMs);
      timer.unref?.();
    });
    try {
      return await Promise.race([slot.done, timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  // p1-u8r item 5: the redaction of the turn in flight, read by the cached `escalate` wrapper (the graph deps are shared across students).
  // Cycle 2: the same per-turn scope records whether this turn's escalate port was really called and succeeded.
  type Redactors = { full: (s: string) => string; minimal: (s: string) => string; escalated?: boolean; /** 28 Dec: the escalate port itself threw (a known failure, unlike a timeout still in flight). */ escalateFailed?: boolean; /** S13 fix A3: the graph reported a content gap; it is counted once, after the answer is released. */ gapPending?: boolean };
  const redactionScope = new AsyncLocalStorage<Redactors>();
  const memoryUseScope=new AsyncLocalStorage<(use?:"match")=>Promise<boolean>>();
  /** 22 Dec: the deciding step carries the student's remembered facts as `known` and the earlier turns as `turns`; the same check stands in front of it. */
  const filled=(v:unknown):boolean=>Array.isArray(v)&&v.length>0;
  const memoryGuarded=(provider:LlmProvider):LlmProvider=>({kind:provider.kind,model:provider.model,async generate<T>(request:GenerateRequest<T>):Promise<T>{
    const input=request.input as Record<string,unknown>|null;
    const hasMemory=typeof input==="object"&&input!==null&&("memory" in input||"memoryDerived" in input||(memoryUseScope.getStore()!==undefined&&(filled(input.known)||filled(input.turns))));
    const valid=memoryUseScope.getStore();
    if(hasMemory&&(!valid||!await valid()))throw new Error("StudentMemoryChanged");
    const result=await provider.generate(request);
    if(hasMemory&&(!valid||!await valid()))throw new Error("StudentMemoryChanged");
    return result;
  }});
  const memoryProvider=memoryGuarded(deps.provider);
  const groundingThread = new AsyncLocalStorage<string>();
  /** The most redacted text that the crisis guard still reads as at least as serious as the original; the original only as a last resort. */
  const escalationText = (raw: string): string => {
    const r = redactionScope.getStore() ?? { full: (s: string) => redactPii(s).text, minimal: (s: string) => redactPii(s, { introductions: false }).text };
    const need = LEVEL_RANK[crisisGuard(raw).level];
    for (const candidate of [r.full(raw), r.minimal(raw)]) if (LEVEL_RANK[crisisGuard(candidate).level] >= need) return candidate;
    // w1-chat-privacy (ISS-152): never the raw text. A known-name token can itself be the crisis wording ("Kill"), which hides it from the guard in both
    // views above; the last resort keeps only the email and phone redaction (which cannot hide wording), so those never reach the classifier or its rationale.
    return redactPii(raw, { introductions: false }).text;
  };

  // The U6 graph deps, cached per tenant and per variant (the compiled graph is cached per deps object). `escalate` is absent in the
  // `textless` variant: an escalation record may keep text-derived rationale, which an unconsented minor's turn must not write.
  // The `quiet` variant (a crisis turn past its window's budget) writes no flag, escalation or gap: it only answers.
  type GraphVariant = "full" | "textless" | "quiet";
  const graphDepsCache = new Map<string, StudentGraphDeps>();
  const graphDepsFor = (tenantId: string, db: Db, variant: GraphVariant): StudentGraphDeps => {
    const key = `${tenantId}|${variant}`;
    let g = graphDepsCache.get(key);
    if (!g) {
      const inner = variant === "full" ? deps.escalateForTenant?.(tenantId, db) : undefined;
      const escalate: StudentGraphDeps["escalate"] | undefined = inner
        ? async (input) => {
            const scope = redactionScope.getStore();
            let out: Awaited<ReturnType<typeof inner>>;
            try {
              out = await inner({ ...input, turns: input.turns.map((t) => ({ ...t, text: escalationText(t.text), translatedText: escalationText(t.translatedText) })) });
            } catch (err) {
              if (scope !== undefined) scope.escalateFailed = true;
              throw err;
            }
            if (scope !== undefined) scope.escalated = true;
            return out;
          }
        : undefined;
      g = {
        kb: deps.kb,
        provider: memoryProvider,
        skillsDir: deps.skillsDir,
        speakers: deps.speakers,
        ...(deps.config ? { config: deps.config } : {}),
        ...(deps.graph?.detectLanguage ? { detectLanguage: deps.graph.detectLanguage } : {}),
        ...(deps.graph?.replyLangs ? { replyLangs: deps.graph.replyLangs } : {}),
        ...(deps.graph?.safetyScreen ? { safetyScreen: deps.graph.safetyScreen } : {}),
        ...(deps.graph?.siteSearchTenants ? { siteSearchTenants: deps.graph.siteSearchTenants } : {}),
        ...(deps.graph?.handoverOn ? { handoverOn: deps.graph.handoverOn } : {}),
        ...(deps.graph?.siteSearch ? { siteSearch: deps.graph.siteSearch } : {}),
        ...(deps.graph?.understand ? { understand: { ...deps.graph.understand, provider: memoryGuarded(deps.graph.understand.provider) } } : {}),
        ...(deps.graph?.grounding
          ? { grounding: deps.groundingBudget ? deps.groundingBudget.bind(deps.graph.grounding, () => groundingThread.getStore() ?? "unknown") : deps.graph.grounding }
          : {}),
        ...(deps.now ? { now: deps.now } : {}),
        // 3 Dec (T-SI-4): with no ranking connected the graph answers a compare ask from the library instead of the placeholder line.
        rankable: deps.ranking !== undefined,
        ...(deps.pathlynksTenantId !== undefined && tenantId === deps.pathlynksTenantId
          ? {
              ...(deps.pathlynks ? { pathlynks: deps.pathlynks } : {}),
              ...(deps.pathlynksTimeoutMs !== undefined ? { pathlynksTimeoutMs: deps.pathlynksTimeoutMs } : {}),
              ...(deps.navCatalogue ? { navCatalogue: deps.navCatalogue } : {}),
            }
          : {}),
        ...(deps.platformForTenant?.(tenantId) ?? {}),
        // Compiled graphs are shared. Resolve the current request only at tool use.
        ...(tenantId==="pathlynks-preprod" ? {
          blockPortalMatches:async()=>!(await memoryUseScope.getStore()?.("match")),
        } : {}),
        // S13 fix A3: a gap is counted once per delivered turn. Inside a turn the graph only marks it; runTurn counts it after the release CAS, so a refused
        // (409) or retried turn never counts twice. Outside a turn scope (none today) it is counted at once.
        ...(variant === "quiet" ? {} : { recordGap: () => {
          const scope = redactionScope.getStore();
          if (scope !== undefined) { scope.gapPending = true; return Promise.resolve(); }
          return incrementGapCount(db, { kind: "no_sourced_answer" }, { now: nowDate() });
        } }),
        ...(variant === "quiet"
          ? {}
          : { logFlag: (r: Parameters<NonNullable<StudentGraphDeps["logFlag"]>>[0]) => recordStudentFlag(db, { studentId: r.studentId, threadId: r.threadId, turnId: r.turnId, kind: "crisis" }, { now: new Date(r.at) }) }),
        ...(escalate ? { escalate } : {}),
        hasPriorFlag: async (t) => (await listStudentFlags(db, { studentId: t.studentId, threadId: t.threadId })).length > 0,
        onWriteError: (write) => {
          logEvent("chat_write_failed", { write });
          if (write === "safety_screen") alertScreenOutage();
        },
      };
      graphDepsCache.set(key, g);
    }
    return g;
  };

  // unified-history (unit E). The pairing is verified by the server: never from an email or phone, never from
  // the request. A connector error or timeout means "not paired" for this turn: the turn works unlinked and nothing is merged.
  const OTHER_ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;
  const subjectKey = (site: SiteSubject) => `${site.tenantId}\u0000${site.studentId}`;
  const otherSiteOf = new WeakMap<StudentAuthContext, SiteSubject>();
  const pairingInflight = new Map<string, Promise<SiteSubject | null>>();
  /** One pairing read per tenant and student at a time: concurrent turns of the same student share it. */
  function pairedSite(ctx: StudentAuthContext): Promise<SiteSubject | null> {
    const key = subjectKey(ctx);
    const running = pairingInflight.get(key);
    if (running) return running;
    const started = readPairing(ctx).then(paired => {
      // An outage, unlink or account change invalidates both warm and in-flight facts.
      if (!paired || linkedFactsCache.get(key)?.partner !== subjectKey(paired)) linkedFactsCache.delete(key);
      return paired;
    }).finally(() => pairingInflight.delete(key));
    pairingInflight.set(key, started);
    return started;
  }
  /** 30 Dec (S-27): work on an arrival note beside a turn: its result, or `fallback` when it fails (a text-free log line) or takes longer than 1 s. */
  async function noteWithin<T>(work: Promise<T>, fallback: T): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), 1000); });
    try { return await Promise.race([work.catch(() => { logEvent("chat_arrival_failed"); return fallback; }), late]); } finally { clearTimeout(timer); }
  }
  /** 30 Dec (S-27): the topic of a talk that was just handed over stays with the receiving student for an hour, so "what was I asking about?" has an answer here. */
  async function keepTopic(ctx: StudentAuthContext, arrival: { label: string; path: string; talk?: true }, now: Date): Promise<void> {
    if (arrival.talk) await noteWithin(keepArrival(deps.dbForTenant(ctx.tenantId), { studentId: ctx.studentId, label: arrival.label, path: arrival.path, talk: true, now }), false);
  }
  async function readPairing(ctx: StudentAuthContext): Promise<SiteSubject | null> {
    const p = deps.persons;
    if (!p) return null;
    const fromVidysea = ctx.tenantId === p.vidyseaTenantId;
    if (!fromVidysea && ctx.tenantId !== p.pathlynksTenantId) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const read = fromVidysea ? p.pairing.getPathlynksPairing(ctx.studentId) : p.pairing.getVidyseaPairing(ctx.studentId);
      const res = await Promise.race([read, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("pairing timeout")), p.timeoutMs ?? 3000); })]);
      if (!res.ok || !Array.isArray(res.rows) || res.rows.length !== 1) return null;
      const raw = res.rows[0]?.[fromVidysea ? "pathlynksStudentId" : "vidyseaUserId"];
      const id = typeof raw === "number" && Number.isSafeInteger(raw) ? String(raw) : raw;
      if (typeof id !== "string" || !OTHER_ID.test(id)) return null;
      // A previously successful link is not authority for another request.
      return { tenantId: fromVidysea ? p.pathlynksTenantId : p.vidyseaTenantId, studentId: id };
    } catch {
      logEvent("chat_pairing_unavailable");
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  /** The signed-in student's VC person; on the first linked turn the two sites' history is merged under it (once). Null = unlinked: every failure lands here. */
  async function personFor(who: Who): Promise<ResolvedPerson | null> {
    if (who.ctx.minor && !who.ctx.guardianConsent) return null;
    if (!deps.persons || (!who.signedStudent && !deps.persons.proxyTenants?.includes(who.ctx.tenantId))) return null;
    const { ctx } = who;
    if (deps.persons.acceptsSubject && !deps.persons.acceptsSubject(ctx)) return null;
    if (!isPersonSubject({ tenantId: ctx.tenantId, studentId: ctx.studentId })) return null; // a guest-like id never gets a person, and no pairing read is made for it
    try {
      await assertStudentNotFenced(who.db, ctx.studentId); // a student under erasure gets no new link row
      const paired = await pairedSite(ctx);
      const person = await resolvePerson({ dbForTenant: deps.dbForTenant, now: nowDate }, { tenantId: ctx.tenantId, studentId: ctx.studentId, paired });
      if (!person?.linked) return person;
      const other = person.sites.find((s) => s.tenantId !== ctx.tenantId || s.studentId !== ctx.studentId);
      if (other) {
        who.other = other;
        otherSiteOf.set(ctx, other);
      }
      await mergePersonHistory({ dbForTenant: deps.dbForTenant, now: nowDate }, person).catch(() => logEvent("chat_person_merge_failed"));
      return person;
    } catch {
      logEvent("chat_person_unavailable");
      return null;
    }
  }

  /**
   * A combined cursor is base64url JSON `{"c": {"<tenant>": "<that site's own cursor>" | "end"}}`; a site-native cursor never has a `c` key. Returns null for anything
   * that is not a well-formed combined cursor (the native path then validates it as before).
   */
  function combinedCursor(cursor: string): Record<string, string> | null {
    try {
      if (cursor.length > 2048 || Buffer.from(cursor, "base64url").toString("base64url") !== cursor) return null;
      const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString());
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !("c" in parsed)) return null;
      const c = (parsed as { c: unknown }).c;
      if (!c || typeof c !== "object" || Array.isArray(c)) throw new TypeError("Invalid memory cursor or limit");
      for (const v of Object.values(c)) if (typeof v !== "string" || v.length > 1024) throw new TypeError("Invalid memory cursor or limit");
      return c as Record<string, string>;
    } catch (err) {
      if (err instanceof TypeError) throw err;
      return null;
    }
  }
  /** A listed thread, with its list title when one could be read. */
  type ListedThread = ChatThreadDoc & { title?: string };
  /** A question that must not name a chat in the list: distress in its own words (the stored answer may not show it), or the automatic page-read turn. */
  const notATitle = (q: string): boolean => q === OUTCOME_TURN_TEXT || crisisGuard(q).level !== "none" || !!stressSignal(q);
  /** Adds the first-question titles of one site's page, read with that site's own db and student id. A failed read leaves the page as it is (event name only). */
  async function withTitles(db: Db, studentId: string, items: ChatThreadDoc[]): Promise<ListedThread[]> {
    if (items.length === 0) return items;
    try {
      const titles = await listChatThreadTitles(db, { studentId, threads: items, skip: notATitle });
      return items.map((t) => (titles.has(t.threadId) ? { ...t, title: titles.get(t.threadId)! } : t));
    } catch {
      logEvent("chat_thread_titles_unavailable");
      return items;
    }
  }
  /** The own-site page when the person is NOT linked (or the pairing could not be read). A combined cursor from an earlier linked page falls back to this site's own position inside it. */
  async function listOwnThreads(db: Db, tenantId: string, studentId: string, limit: number | undefined, cursor: string | undefined): Promise<{ items: ListedThread[]; nextCursor?: string }> {
    let own = cursor;
    if (cursor !== undefined) {
      const combined = combinedCursor(cursor);
      if (combined) {
        own = combined[tenantId];
        if (own === "end") return { items: [] };
      }
    }
    const page = await listChatThreads(db, { studentId, ...(limit !== undefined ? { limit } : {}), ...(own !== undefined ? { cursor: own } : {}) });
    return { ...page, items: await withTitles(db, studentId, page.items) };
  }

  /** One page of the person's threads across the linked sites, newest first. The cursor holds one position per site (each is that site's own owner-bound cursor). */
  async function listPersonThreads(sites: readonly { db: Db; tenantId: string; studentId: string }[], limit: number, cursor: string | undefined): Promise<{ items: ListedThread[]; nextCursor?: string }> {
    let state: Record<string, string> = {};
    if (cursor !== undefined) {
      const combined = combinedCursor(cursor);
      if (combined) {
        for (const k of Object.keys(combined)) if (!sites.some((s) => s.tenantId === k)) throw new TypeError("Invalid memory cursor or limit");
        state = combined;
      } else {
        // A site-native cursor while linked: it is that site's own position (the first site here is this turn's own site); the other site starts fresh.
        state = { [sites[0]!.tenantId]: cursor };
      }
    }
    const live = sites.filter((s) => state[s.tenantId] !== "end");
    const pages = await Promise.all(live.map(async (s): Promise<{ s: (typeof sites)[number]; page: { items: ListedThread[]; nextCursor?: string } }> => {
      try {
        const cur = state[s.tenantId];
        const page = await listChatThreads(s.db, { studentId: s.studentId, limit, ...(cur ? { cursor: cur } : {}) });
        return { s, page: { ...page, items: await withTitles(s.db, s.studentId, page.items) } };
      } catch (err) {
        if (s === sites[0]) throw err; // this turn's own site must work; the other site's failure only hides its threads
        logEvent("chat_other_site_history_unavailable");
        return { s, page: { items: [] } as { items: ListedThread[]; nextCursor?: string } };
      }
    }));
    const seen = new Set<string>();
    const merged = pages.flatMap(({ s, page }) => page.items.map((item) => ({ s, item })))
      .sort((a, b) => (a.item.createdAt === b.item.createdAt ? (a.item.threadId < b.item.threadId ? 1 : -1) : a.item.createdAt < b.item.createdAt ? 1 : -1))
      .filter(({ item }) => (seen.has(item.threadId) ? false : (seen.add(item.threadId), true)));
    const taken = merged.slice(0, limit);
    const next: Record<string, string> = {};
    let more = merged.length > limit;
    for (const s of sites) {
      if (state[s.tenantId] === "end") { next[s.tenantId] = "end"; continue; }
      const got = pages.find((p) => p.s === s)!;
      const used = taken.filter((t) => t.s === s).length;
      let pos: string | undefined;
      if (used === got.page.items.length) pos = got.page.nextCursor ?? "end";
      else if (used === 0) pos = state[s.tenantId];
      else pos = (await listChatThreads(s.db, { studentId: s.studentId, limit: used, ...(state[s.tenantId] ? { cursor: state[s.tenantId]! } : {}) })).nextCursor ?? "end";
      if (pos !== undefined) next[s.tenantId] = pos;
      if (pos !== "end") more = true;
    }
    return { items: taken.map((t) => t.item), ...(more ? { nextCursor: Buffer.from(JSON.stringify({ c: next })).toString("base64url") } : {}) };
  }

  // Cache connector results, never permissions. The redaction pass and the memory pass
  // each need a fresh permit, even in the same turn. Cache and in-flight reads share
  // one slot, so a revoked read cannot repopulate the cache after reinstatement.
  type LinkedFacts = Awaited<ReturnType<typeof readLinkedSiteFacts>>;
  type LinkedEntry = { partner: string; policy: string; expires: number; result: Promise<LinkedFacts> };
  const linkedPermit = new WeakMap<StudentAuthContext,string>();
  const linkTag = (other:SiteSubject, policy:string) =>
    "linked-v1:" + sha256(JSON.stringify([other.tenantId,other.studentId,policy]));
  async function currentLinkPermit(ctx:StudentAuthContext, mine:MemoryPolicy, reverse=false) {
    const other=otherSiteOf.get(ctx);
    if (!other || !mine.longTermEnabled || !mine.maxFacts) return undefined;
    const fresh = await pairedSite(ctx);
    if (fresh?.tenantId !== other.tenantId || fresh.studentId !== other.studentId) return undefined;
    const theirs = await memoryPolicy(other.tenantId);
    if (!theirs.longTermEnabled || !theirs.maxFacts) return undefined;
    await assertStudentNotFenced(deps.dbForTenant(other.tenantId),other.studentId);
    const tag = reverse ? linkTag(ctx,JSON.stringify([theirs,mine])) : linkTag(other,JSON.stringify([mine,theirs]));
    return {tag, cap:Math.min(mine.maxFacts,theirs.maxFacts)};
  }
  async function currentLinkTag(ctx:StudentAuthContext, mine:MemoryPolicy, reverse=false) {
    return (await currentLinkPermit(ctx,mine,reverse))?.tag;
  }
  async function linkedCurrent(ctx:StudentAuthContext, mine:MemoryPolicy, tag:string) {
    return tag === await currentLinkTag(ctx,mine);
  }
  const linkedFactsCache = new Map<string, LinkedEntry>();

  async function linkedFactsFor(ctx: StudentAuthContext, other: SiteSubject, read: () => Promise<LinkedFacts>): Promise<LinkedFacts> {
    const key = subjectKey(ctx);
    const partner = subjectKey(other);
    const permit = async () => {
      const [mine, theirs] = await Promise.all([memoryPolicy(ctx.tenantId), memoryPolicy(other.tenantId)]);
      const cap = Math.min(mine.maxFacts, theirs.maxFacts);
      if (!mine.longTermEnabled || !theirs.longTermEnabled || cap <= 0) return undefined;
      return { policy: JSON.stringify([mine, theirs]), cap };
    };
    const allowed = await permit();
    if (!allowed) {
      linkedFactsCache.delete(key);
      return [];
    }
    let entry = linkedFactsCache.get(key);
    if (!entry || entry.partner !== partner || entry.policy !== allowed.policy || nowMs() >= entry.expires) {
      linkedFactsCache.delete(key);
      if (linkedFactsCache.size >= 10_000) linkedFactsCache.delete(linkedFactsCache.keys().next().value as string);
      const pending: LinkedEntry = {
        partner,
        policy: allowed.policy,
        expires: Infinity,
        result: read()
          .then(facts => facts.slice(0, allowed.cap))
          .catch(() => []),
      };
      linkedFactsCache.set(key, pending);
      entry = pending;
    }
    const facts = await entry.result;
    // Check both policies again after the asynchronous read, including joined callers.
    const current = await permit();
    if (linkedFactsCache.get(key) !== entry) return [];
    if (!current || current.policy !== entry.policy) {
      linkedFactsCache.delete(key);
      return [];
    }
    if (entry.expires === Infinity) entry.expires = nowMs() + (facts.length ? 60_000 : 30_000);
    if (facts.length) linkedPermit.set(ctx, linkTag(other, current.policy));
    return facts;
  }

  async function pathwaysFacts(ctx: StudentAuthContext, notice?:ProfileReadNotice, turn?: object): Promise<ProfileFact[]> {
    if (!deps.profile) return [];
    // 29 Dec (w6-slow): the other site's read does not depend on the own site's, so it starts beside it (it was read only after it). Same permit rules as below.
    const otherAhead = otherSiteOf.get(ctx);
    const signedAhead = deps.persons?.readLinkedProfile;
    const runtimeAhead = otherAhead && !signedAhead ? deps.platformForTenant?.(otherAhead.tenantId) : undefined;
    const readAhead = otherAhead && signedAhead ? () => signedAhead(otherAhead) : otherAhead && runtimeAhead ? () => readLinkedSiteFacts(runtimeAhead, otherAhead.studentId) : undefined;
    let extraAhead: Promise<LinkedFacts> | undefined;
    if (otherAhead && readAhead) {
      linkedPermit.delete(ctx);
      extraAhead = linkedFactsFor(ctx, otherAhead, readAhead);
      extraAhead.catch(() => undefined); // an own-site failure below must not leave this one unhandled
    }
    let facts: readonly ProfileFact[];
    try {
      facts = await deps.profile.facts({ tenantId: ctx.tenantId, studentId: ctx.studentId }, notice, turn);
    } catch {
      logEvent("chat_profile_unavailable");
      // 29 Dec (w6-slow): the other site's read ran ahead of this failed turn; what it left (cached facts, permit) is dropped as soon as it settles, as if it had never started.
      if (extraAhead) {
        const clean = () => { linkedFactsCache.delete(subjectKey(ctx)); linkedPermit.delete(ctx); };
        extraAhead.then(clean, clean);
      }
      throw new ChatProfileUnavailableError();
    }
    // A local reader cannot supply another portal's labelled records. Only
    // linkedFactsFor below can introduce those after verifying the pair.
    const own = facts.filter(f=>ctx.tenantId==="vidysea-dev" ? f.source!=="pathlynks"
      :ctx.tenantId==="pathlynks-preprod" ? f.source!=="vidysea" : true)
      .map((f) => ({ key: f.key, value: f.value, source: f.source }));
    // unified-history: when the accounts are linked, the other site's existing read-only status joins the fixed facts, every turn. Its failure
    // never fails the turn (readLinkedSiteFacts never throws and drops only the fact that failed).
    if (!extraAhead) return own;
    const extra = await extraAhead;
    return [...own, ...extra.filter((e) => !own.some((o) => o.key === e.key))];
  }

  async function readJson(req: ApiRequest, opts: { helpline?: boolean } = {}): Promise<{ ok: true; value: unknown } | { ok: false; res: ApiResponse }> {
    // ISS-303: on the turn route a refused (too large) body is not scanned, so the 413 itself carries the static helpline, as on the anonymous route.
    const tooLarge = (): { ok: false; res: ApiResponse } => ({ ok: false, res: opts.helpline ? respond(413, { error: "body_too_large", helpline: TELE_MANAS_LINE }) : fail(413, "body_too_large") });
    let raw: string;
    try {
      raw = await req.readBody(MAX_CHAT_BODY_BYTES);
    } catch (err) {
      if (err instanceof BodyTooLargeError) return tooLarge();
      throw err;
    }
    if (Buffer.byteLength(raw, "utf8") > MAX_CHAT_BODY_BYTES) return tooLarge();
    try {
      return { ok: true, value: JSON.parse(raw) };
    } catch {
      return { ok: false, res: fail(400, "invalid_request") };
    }
  }

  async function memoryPolicy(tenantId:string):Promise<MemoryPolicy>{try{return parseMemoryPolicy(await deps.memoryPolicyForTenant?.(tenantId))??{...NO_MEMORY_POLICY};}catch{return {...NO_MEMORY_POLICY};}}

  // Row 23: the student's own application draft. It is kept only while saved memory is on, exactly as the saved details are.
  const draftsKept = async (who: Who): Promise<boolean> => { const p = await memoryPolicy(who.ctx.tenantId); return p.longTermEnabled && p.maxFacts > 0; };
  /** What a new sheet begins with: only details this student confirmed. */
  const draftStart = async (who: Who): Promise<DraftLine[]> => draftFromFacts((await activePreferences(who.db, who.ctx.studentId, 20, who.now.getTime())).filter((f) => f.status === "confirmed")).filter(calmLine);
  /** In the order of the sheet, each with where it came from: a value that was there already keeps its origin, anything new is `from`. */
  const draftLines = (lines: readonly { key: DraftLine["key"]; value: string }[], had: readonly DraftLine[], from: DraftLine["from"]): DraftLine[] =>
    DRAFT_KEYS.flatMap((key) => lines.filter((l) => l.key === key).map(({ value }) => ({ key, value, from: had.find((h) => h.key === key && h.value === value)?.from ?? from })));
  const draftAnswer = (done: DraftSaved): ApiResponse => {
    if (done.kind === "gone") return NOT_FOUND();
    if (done.kind === "full") return respond(409, DraftRefusalSchema.parse({ error: "draft_limit" }));
    if (done.kind === "changed" || done.kind === "same_target") return respond(409, DraftRefusalSchema.parse({ error: done.kind === "changed" ? "changed_elsewhere" : "same_target", draft: done.draft }));
    return respond(200, DraftResponseSchema.parse({ draft: done.draft }));
  };

  type DraftSheet = { lines: DraftLine[]; documents: DraftDocument[] };
  type DraftValue = DraftAsk["values"][number];
  /** Whose drafts these are, as a mark for the sheet on a page two students may use one after the other. */
  const draftOwner = (ctx: StudentAuthContext): string => sha256(`application-draft-owner|${ctx.tenantId}|${ctx.studentId}`).slice(0, 32);
  /** Words of distress are answered, never kept or read out as a line of a sheet. */
  const calmLine = (l: { value: string }): boolean => crisisGuard(l.value).level === "none";
  /** 29 Dec: the name a draft goes by in the chat (course, university); every draft reply carries it and the next turn matches on it. */
  const draftTitle = (lines: readonly DraftLine[]): string => {
    const one = ["course", "university"].flatMap((k) => lines.filter((l) => l.key === k && calmLine(l)).map((l) => l.value)).join(", ").replace(/\s+/gu, " ");
    return one.length > 120 ? `${one.slice(0, 117)}...` : one;
  };
  const small = (s: string): string => s.replace(/\s+/gu, " ").trim().toLowerCase();
  const DRAFT_PLAIN_WORDS = new Set("a an the my at in on of and with to from is was it that this project projects line entry mera meri mere ka ki ke wala wali मेरा मेरी मेरे का की के वाला वाली प्रोजेक्ट".split(" "));
  const draftWords = (s: string): string[] => s.normalize("NFKC").toLowerCase().match(/\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{M}]+/gu) ?? [];
  /** The words that tell one thing on a line from another: "my drone project" is about "drone". */
  const tellingWords = (s: string): string[] => draftWords(s).filter((w) => !DRAFT_PLAIN_WORDS.has(w));
  const oneWord = (a: string, b: string): boolean => a === b || (!/\p{N}/u.test(a + b) && Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
  /** Which one entry of a line with several things is meant, or undefined when none or more than one fits. For a replacement it is the one this message speaks of, else the one that shares a word with the new value. */
  function entryOf(entries: readonly string[], value: string, how: "replace" | "remove", text: string): number | undefined {
    if (entries.length === 1 && how === "replace") return 0;
    const want = tellingWords(value), only = (fits: (words: string[]) => boolean): number | undefined => { const at = entries.flatMap((e, i) => (fits(tellingWords(e)) ? [i] : [])); return at.length === 1 ? at[0] : undefined; };
    if (how === "remove") return want.length === 0 ? (entries.length === 1 ? 0 : undefined) : entries.length > 1 && entries.some((e) => small(e) === small(value)) ? entries.findIndex((e) => small(e) === small(value)) : only((have) => want.every((w) => have.some((h) => oneWord(h, w))));
    const heard = draftWords(text), spoken = (have: string[]): boolean => have.some((h) => !want.some((w) => oneWord(h, w)) && heard.some((t) => oneWord(h, t)));
    return entries.some((e) => spoken(tellingWords(e))) ? only(spoken) : only((have) => have.some((h) => want.some((w) => oneWord(h, w))));
  }
  /**
   * The student's words put on the sheet. `changed` = the lines that are different now, with what was put in; `left` = what the student gave that did not take the place of what stands
   * there; `unmatched` = lines where the entry to change was not clear. An open line is filled. A filled one gives way to an asked-for change, or to a value of this very message (`text`)
   * beside "save it"; on a line with several things the new one goes beside them. `picks`: the course or university only said which draft is meant.
   */
  function draftWith(sheet: DraftSheet, ask: DraftAsk, text: string, picks: boolean, renames: boolean): { sheet: DraftSheet; changed: DraftValue[]; left: DraftValue[]; unmatched: DraftKey[]; tooLong: boolean } {
    const lines = new Map(sheet.lines.map((l) => [l.key, l])), documents = new Map(sheet.documents.map((d) => [d.name, d]));
    const changed: DraftValue[] = [], left: DraftValue[] = [], unmatched: DraftKey[] = [], heard = draftWords(text);
    let tooLong = false;
    for (const v of ask.values) {
      const { key, value, how } = v;
      const saidNow = draftWords(value).every((w) => w.length < 3 && !/\p{N}/u.test(w) || heard.some((t) => oneWord(t, w)));
      const name = DRAFT_DOCUMENTS.find((d) => d === key);
      if (name !== undefined) {
        const had = documents.get(name), status = value === "ready" ? "ready" as const : "missing" as const;
        if (how === "remove") { if (documents.delete(name)) changed.push({ key, value: "" }); continue; }
        if (had?.status === status) continue;
        if (had && ask.op === "open" && how === undefined) { left.push(v); continue; }
        documents.set(name, { name, status });
        changed.push({ key, value });
        continue;
      }
      const line = key as DraftKey, had = lines.get(line)?.value, several = (DRAFT_LIST_KEYS as readonly string[]).includes(line), sep = line === "my_points" ? "\n" : ", ";
      const put = (next: string): void => {
        const row = DraftLineSchema.safeParse({ key: line, value: next, from: "chat" });
        if (!row.success) { tooLong = true; return; }
        lines.set(line, row.data);
        changed.push({ key, value });
      };
      const entries = had === undefined ? [] : several ? had.split(line === "my_points" ? /\r?\n/u : /,\s*/u).filter((e) => e.trim() !== "") : [had];
      if (how === "remove") {
        const at = value === "" ? undefined : several ? entryOf(entries, value, how, text) : had !== undefined && (tellingWords(value).length === 0 || tellingWords(value).some((w) => tellingWords(had).some((h) => oneWord(h, w)))) ? 0 : undefined;
        if (had === undefined || (value !== "" && at === undefined)) { unmatched.push(line); continue; }
        const rest = value === "" ? [] : entries.filter((_e, i) => i !== at);
        if (rest.length === 0) lines.delete(line); else lines.set(line, { key: line, value: rest.join(sep), from: "chat" });
        changed.push({ key, value: rest.join(sep) });
        continue;
      }
      if (had === undefined) { put(value); continue; }
      if (small(had) === small(value) || (several && how === undefined && small(had).includes(small(value)))) continue;
      const names = line === "course" || line === "university";
      if (names && how === undefined && picks) continue;
      const free = how === "replace" || (names ? renames : ask.op === "change" || (saidNow && (ask.op === "save" || several)));
      if (!free) { if (ask.op !== "open" || saidNow) left.push(v); continue; }
      if (!several) { put(value); continue; }
      if (how !== "replace") { put(`${had}${sep}${value}`); continue; }
      const at = entryOf(entries, value, how, text);
      if (at === undefined) { unmatched.push(line); continue; }
      const next = entries.map((e, i) => (i === at ? value : e));
      put(next.filter((e, i) => next.findIndex((o) => small(o) === small(e)) === i).join(sep));
    }
    return { sheet: { lines: DRAFT_KEYS.flatMap((k) => lines.get(k) ?? []), documents: DRAFT_DOCUMENTS.flatMap((d) => documents.get(d) ?? []) }, changed, left, unmatched, tooLong };
  }
  /** Row 23: the reply to a turn about the student's own application draft. An asked-for change is saved here, and "saved" is said only for a version that was read back.
   *  `keeps` false = this chat keeps no text or saving is off: nothing is read or written. `text` = this message, `before` = the reply the student is answering. */
  async function draftReply(who: Who, asked: DraftAsk, keeps: boolean, text: string, before: string, pin?: string, chatTitle?: string, profileClass?: string, classShown?: boolean, startShown?: boolean): Promise<{ message: string; draftId?: string; form?: true; choices?: { label: string; ask: string }[] }> {
    // 23 Dec (S-31): the one country of a text by its short name; undefined for a place the list does not know ("US") or several places.
    const countries = (s: string): string[] => countriesInLocalized(s).map((c) => (/^(?:england|scotland|wales)$/u.test(c) ? "uk" : c));
    const oneCountry = (s: string): string | undefined => { const all = countries(s); return all.length === 1 ? all[0] : undefined; };
    const places = universityFieldCountries(asked.values.filter((v) => v.key === "university" && v.how !== "remove").map((v) => v.value).join(", ")), place = places.length === 1 ? places[0] : undefined;
    /** This country is in this very message, or the message speaks of the country line itself, so it is the student's own word and stays beside any university. */
    const heardNow = (country: string): boolean => countries(text).includes(country) || /\b(?:country|desh)\b|देश/iu.test(text);
    /** Another country than the named university's, not said now: a detail remembered from earlier. */
    const stale = (value: string): boolean => { const c = oneCountry(value); return place !== undefined && c !== undefined && c !== place && !heardNow(c); };
    // The decision can copy a remembered country ("Canada") into its values beside "TU Munich"; that one is not the student's word.
    const unknownUni = asked.values.some((v) => v.key === "university" && v.how !== "remove") && places.length === 0;
    // 29 Dec: beside a university the list does not know, a country the student did not say now is a remembered one and is dropped too.
    const unsaid = (value: string): boolean => unknownUni && !text.toLowerCase().includes(value.toLowerCase()) && !(oneCountry(value) !== undefined && heardNow(oneCountry(value)!));
    const ask: DraftAsk = { ...asked, values: asked.values.filter((v) => !(v.key === "country" && v.how !== "remove" && (stale(v.value) || unsaid(v.value))) && !(v.key === "qualification" && v.how !== "remove" && PLACEHOLDER_VALUE.test(v.value.normalize("NFKC").toLowerCase().replace(/[.!\s]+$/gu, "").trim()))) };
    // 28 Dec: a form ask that also carries values saves them first (the change path); the form is read after, so nothing the student gave is dropped silently.
    if (asked.op === "form" && asked.values.length > 0 && keeps && pin === undefined) {
      // 29 Dec: nothing is picked here. The change step chooses the draft by the same rules as any change (the one this chat showed, the only one, else it asks)
      // and the form is read on the draft it saved into; when it saved nothing (asked which, gone, changed since) that reply stands alone.
      const saved = await draftReply(who, { ...asked, op: "change" }, keeps, text, before, undefined, chatTitle, undefined, undefined, startShown);
      if (saved.draftId === undefined) return saved;
      const read = await draftReply(who, { ...asked, values: [], refused: undefined }, keeps, text, before, saved.draftId, chatTitle, undefined, undefined, startShown);
      return { ...read, message: `${saved.message}\n\n${read.message}` };
    }
    const own = { studentId: who.ctx.studentId };
    const say = (table: Parameters<typeof lineFor>[0], parts: Record<string, string | number> = {}): string => lineFor(table, ask.lang).replace(/\{(\w+)\}/gu, (all, k: string) => String(parts[k] ?? all));
    const inText = (key: keyof typeof DRAFT_LABELS): string => { const l = say(DRAFT_LABELS[key]); return ask.lang === "en" && key !== "english_test" ? l.slice(0, 1).toLowerCase() + l.slice(1) : l; };
    // 31 Dec (w22): a cut never falls inside a word: it goes back to the last space (a single long word is cut as before).
    const cut = (s: string, max: number): string => {
      const one = s.replace(/\s+/gu, " ");
      if (one.length <= max) return one;
      const head = one.slice(0, max - 3), back = one[max - 3] === " " ? head : head.slice(0, Math.max(head.lastIndexOf(" "), 0));
      return `${(back.length > 0 ? back : head).replace(/[\s,;:]+$/u, "")}...`;
    };
    // 31 Dec (w22, S-31; w28): a part that starts like a whole sentence ("I built ...", "Interned ...").
    const sentenceLike = (t: string): boolean => /^(?:i|i'm|we|he|she|main|maine|mera|meri|mere|hum|humne)\b|^\p{L}+ed\b|^(?:built|made|won|led|ran|taught|wrote|did|was|am|working|doing|making|building)\b(?!\s+(?:club|team|project))/iu.test(t) || /^(?:मैं|मैंने|मेरा|मेरी|मेरे|हम|हमने)(?![\p{L}\p{M}])/u.test(t);
    // 31 Dec (w28, S-31): a project, activity or work line told as a short name and then a whole sentence of the student's own is shown as the name, then their words in quotes. Display only: the saved value is as told.
    // One entry, or a short list of entries ("drone project, line follower robot"), stays as told; so does a line that starts like a sentence, or one that is private or hard.
    const OWN_WORDS_KEYS: readonly string[] = ["projects", "activities", "work_experience"];
    const ownWords = (key: string, value: string): string | undefined => {
      if (!OWN_WORDS_KEYS.includes(key)) return undefined;
      const p = toldParts(value.replace(/^\s*(?:(?:my|our|the|an?|your)\s+)+/iu, ""));
      if (!p.detail || p.rest === undefined || sentenceLike(p.name) || !mayQuoteBack(p.rest) || p.name.length > 60) return undefined;
      if (!sentenceLike(p.rest) && !p.rest.split(/[,;।]\s+/u).some((x) => x.trim().split(" ").length >= 5)) return undefined;
      const rest = cut(p.rest.replace(/"/gu, "'"), 100), name = cut(p.name, 50);
      return say(DRAFT_LINES.listOwn, { name, rest });
    };
    const row = ({ key, value }: DraftValue): string => {
      const shown = value === "" ? say(DRAFT_LINES.emptied) : (DRAFT_DOCUMENTS as readonly string[]).includes(key) ? say(DRAFT_DOCUMENT_STATUS[value === "ready" ? "ready" : "missing"]) : value;
      const own = value === "" ? undefined : ownWords(key, value);
      return `${say(DRAFT_LABELS[key])}: ${own ?? cut(shown, 120)}`;
    };
    // 30 Dec (w17, S-31): the lines past the sixth are named (up to three labels), so "and 1 more on the sheet" no longer leaves the student guessing.
    const moreList = (rows: DraftAsk["values"]): string => { const names = rows.map((r) => say(DRAFT_LABELS[r.key])); return names.length <= 3 ? names.join(", ") : say(DRAFT_LINES.moreRest, { list: names.slice(0, 3).join(", "), n: names.length - 3 }); };
    // 30 Dec (w19, S-31): the lines past the sixth are said in one plain sentence after the bullets ("Your draft also has a Budget part. I can help with that next."), no cryptic label list.
    const listed = (rows: DraftAsk["values"]): string => bullets(rows.slice(0, 6).map(row)) + (rows.length > 6 ? `\n${say(rows.length === 7 ? DRAFT_LINES.more : DRAFT_LINES.moreMany, { list: moreList(rows.slice(6)) })}` : "");
    const rowsOf = (s: DraftSheet): DraftValue[] => [...s.lines.filter(calmLine), ...s.documents.map((d) => ({ key: d.name, value: d.status }))];
    const labels = (keys: readonly DraftValue["key"][]): string => [...DRAFT_KEYS, ...DRAFT_DOCUMENTS].filter((k) => keys.includes(k)).map((k) => say(DRAFT_LABELS[k])).join(", ");
    const titleOf = draftTitle;
    const refused = ask.refused?.length ? [say(DRAFT_LINES.refused, { list: labels(ask.refused) })] : [];
    // One question that brings the next line. One the student was just asked and did not answer is not asked again.
    // 30 Dec (w16, X7): `skipProject` = the outline above holds a prompt for the project line, so the closing question does not ask it again.
    const nextOf = (lines: readonly { key: string }[], skipProject = false) => {
      const all = DRAFT_ASK_ORDER[ask.essay ? "essay" : "sheet"].filter((k) => !lines.some((l) => l.key === k));
      const open = skipProject && all.some((k) => k !== "projects") ? all.filter((k) => k !== "projects") : all;
      return open.find((k) => !Object.values(DRAFT_QUESTIONS[k]).some((q) => before.includes(q))) ?? open[0];
    };
    // 30 Dec (w16, S-31): the signed profile holds the class, so it is offered as the likely last qualification, with yes and no buttons; nothing is filled without the yes.
    let classOffered = false, listedDrafts: readonly ApplicationDraft[] = [];
    const classAsked = (): boolean => profileClass !== undefined && FACT_LANGS.some((l) => before.includes(lineFor(DRAFT_LINES.askClass, l).replace("{grade}", profileClass)));
    // 30 Dec (w16, X7): only class 10 or 12 is a qualification; the offer is made once per chat (`classShown` = an earlier reply of this chat held it, `classAsked` = the reply just before did).
    const offerGrade = profileClass === "10" || profileClass === "12" ? profileClass : undefined;
    const onward = (lines: readonly DraftLine[]): string[] => {
      const next = nextOf(lines, ask.essay === true && !["projects", "activities", "work_experience"].some((k) => [...lines, ...savedLines].some((l) => l.key === k && calmLine(l))));
      const offer = next === "qualification" && offerGrade !== undefined && classShown !== true && !classAsked();
      if (offer) classOffered = true;
      return next === undefined ? [say(DRAFT_LINES.complete)] : [say(DRAFT_LINES.count, { ...draftFilled(lines), next: inText(next) }), offer ? say(DRAFT_LINES.askClass, { grade: offerGrade! }) : say(DRAFT_QUESTIONS[next])];
    };
    const essay = ask.essay ? [say(who.ctx.tenantId.startsWith("vidysea") ? DRAFT_LINES.essay : DRAFT_LINES.essayThere)] : [];
    // S-31: beside "the essay stays in your words", the order it can take with the student's own points in place.
    const OUTLINE_SAVED: ReadonlySet<string> = new Set<DraftLine["key"]>(["projects", "activities", "work_experience"]);
    const OUTLINE_KEYS: ReadonlySet<string> = new Set<DraftLine["key"]>(["projects", "activities", "work_experience", "why_course", "why_university", "career_goal"]);
    // 29 Dec (S-31): interests, clubs and activities the student confirmed AFTER the sheet was made are not on it; the outline takes them from the saved details (same owner scope as the sheet start).
    let savedLines: DraftLine[] = []; // read below, only after the `keeps` check
    const outline = (sheet: readonly DraftLine[], title: string): { parts: string[]; start?: string } => {
      // 30 Dec (w16, X7): a value echoed in the outline loses "?" and braces and is cut short, so the reply keeps one question and no outline line passes 160 characters (the widget folds longer ones).
      const tidy = (s: string, max: number): string => cut(s.replace(/[?\uFF1F{}]/gu, "").replace(/\s+/gu, " ").trim(), max);
      // 31 Dec (w22, S-31): a told project with details after its name reads "your <name>. You told me: "<details>"" (the student's own words in quotes); a sentence-like or one-part line stays as told.
      const toldLine = (value: string, max: number): string => {
        const p = toldParts(value.replace(/^\s*(?:(?:my|our|the|an?|your)\s+)+/iu, ""));
        if (!p.detail || p.rest === undefined || sentenceLike(p.name)) return tidy(value, max);
        const name = tidy(p.name, Math.min(40, max));
        if (!mayQuoteBack(p.rest)) return name; // 31 Dec (review): a private or hard line stays on the sheet, it is not read out again
        return say(DRAFT_LINES.toldOwn, { name, rest: tidy(p.rest.replace(/"/gu, "'"), Math.min(70, max)) });
      };
      const build = (echo: number, own: number): string => {
      const of = (max: number, ...keys: DraftLine["key"][]): string => keys.flatMap((k) => { const mine = sheet.filter((l) => l.key === k && calmLine(l)); return (mine.length > 0 || !OUTLINE_SAVED.has(k) ? mine : savedLines.filter((l) => l.key === k && calmLine(l))).map((l) => (OUTLINE_SAVED.has(k) ? toldLine(l.value, max) : tidy(l.value, max))); }).join("; ");
      // 30 Dec (w16, S-31): an open point carries one short prompt made from what is known (course, university, project); a told point keeps the student's own words.
      const course = of(echo, "course") || say(DRAFT_LINES.thisCourse), place = of(echo, "university") || say(DRAFT_LINES.thisPlace), told = of(own, "projects", "activities", "work_experience");
      return say(DRAFT_LINES.outline, { course, done: told || say(DRAFT_LINES.askDone),
        why_course: of(own, "why_course") || say(DRAFT_LINES.askWhyCourse, { course }),
        place, why_university: of(own, "why_university") || say(DRAFT_LINES.askWhyPlace, { place: of(echo, "university") || say(DRAFT_LINES.thisPlaceAsk) }), career_goal: of(own, "career_goal") || say(DRAFT_LINES.askGoal) });
      };
      let out = build(50, 100);
      for (const [echo, own] of [[35, 80], [25, 60], [15, 40]] as const) if (out.split("\n").some((l) => l.length > 160)) out = build(echo, own);
      // 30 Dec (w17, S-31): where to begin with the project the student told; w18: one unfinished opener per point (every fact a blank, never a sentence of the essay).
      const told = [...sheet, ...savedLines].filter((l) => OUTLINE_SAVED.has(l.key) && calmLine(l) && /[\p{L}\p{N}]/u.test(l.value)).map((l) => { const p = toldParts(l.value.replace(/^\s*(?:(?:my|our|the|an?|your)\s+)+/iu, "")); return { key: l.key, told: tidy(p.name, 40), change: p.change && mayQuoteBack(p.rest ?? "") }; })[0]; // 31 Dec (w22): the short name is the first part
      // 30 Dec (review): a told sentence ("I built a robot", "Interned at X") does not fit after "in your": the plain word for its kind stands there.
      if (told && (sentenceLike(told.told) || told.told === "")) told.told = say(told.key === "projects" ? DRAFT_LINES.toldProject : told.key === "work_experience" ? DRAFT_LINES.toldWork : DRAFT_LINES.toldActivity);
      const named = (key: DraftLine["key"]): string => tidy(sheet.find((l) => l.key === key && calmLine(l))?.value ?? "", 40);
      const openers = say(DRAFT_LINES.openers, { course: named("course") || say(DRAFT_LINES.thisCourse), place: named("university") || say(DRAFT_LINES.thisPlaceAsk) });
      const head = title === "" ? out : `${say(DRAFT_LINES.outlineOf, { title })}${out.slice(out.indexOf("\n"))}`;
      return { parts: [head, openers], ...(told ? { start: say(told.change ? DRAFT_LINES.startLearnt : told.key === "projects" ? DRAFT_LINES.startWith : DRAFT_LINES.startWithDid, { told: told.told }) } : {}) };
    };
    // 30 Dec (w21, S-31): what a reply about a sheet ends on. An essay reply closes on ONE ask: "Start with point 2" when the student told a project (and no reply
    // in this chat asked it yet: `startShown`), else the sheet's own next question; before, both stood there with the count line between them.
    const closing = (sheet: readonly DraftLine[], draft?: ApplicationDraft): string[] => {
      if (!ask.essay) return onward(sheet);
      const { parts, start } = outline(sheet, draft ? titleOf(draft.lines) : "");
      return start !== undefined
        ? [say(who.ctx.tenantId.startsWith("vidysea") ? DRAFT_LINES.essayKept : DRAFT_LINES.essayKeptThere), ...parts, ...(startShown === true ? onward(sheet) : [`${start} ${say(DRAFT_LINES.startNext)}`])]
        : [...essay, ...parts, ...onward(sheet)];
    };
    // 29 Dec: a reply about a draft names it (course, university) unless it already does; the next turn of this chat reads that line to know which draft the talk is about.
    const reply = (parts: string[], draft?: ApplicationDraft) => {
      const title = draft ? titleOf(draft.lines) : "";
      // 30 Dec (w16, S-31): not where this reply, or the one it answers, already lists this draft's course and university, and only while it is the student's one draft:
      // with two or more the line is what tells the next turn which sheet the talk is about.
      const listedAlready = title !== "" && draft !== undefined && listedDrafts.every((d) => d.draftId === draft.draftId) && (listedDraftTitle(parts.join(NL2)) === title || listedDraftTitle(before) === title);
      const body = title !== "" && !listedAlready && !parts.some((x) => x.includes(title)) ? [...parts.slice(0, 1), say(DRAFT_LINES.named, { title }), ...parts.slice(1)] : parts;
      return { message: body.join(NL2), ...(draft ? { draftId: draft.draftId } : {}),
        ...(classOffered && profileClass !== undefined ? { choices: [{ label: say(DRAFT_LINES.askClassYes, { grade: profileClass }), ask: say(DRAFT_LINES.askClassYesSay, { grade: profileClass }) }, { label: say(DRAFT_LINES.askClassNo), ask: say(DRAFT_LINES.askClassNoSay) }] } : {}) };
    };
    if (!keeps) {
      const next = nextOf(ask.values);
      return reply(ask.op === "submit" ? [say(DRAFT_LINES.submit)] : [say(DRAFT_LINES.off), ...essay, ...(next ? [say(DRAFT_QUESTIONS[next])] : [])]);
    }
    if (ask.essay) savedLines = await draftStart(who).catch((): DraftLine[] => []);
    let writing = false;
    try {
      const drafts = await listApplicationDrafts(who.db, own);
      listedDrafts = drafts;
      // "Prepare one for University X" beside a draft for another university starts a new sheet; everything else is about the last one.
      // A course or a university beside another ask ("add my drone project to my CS draft") says which one; alone in a change it is the change.
      const named = ask.values.filter((v) => (v.key === "course" || v.key === "university") && v.how === undefined);
      const renames = ask.op === "change" && named.length === ask.values.length;
      const fits = named.length === 0 || renames ? [] : drafts.map((d) => ({ d, fit: draftNamed(d.lines, named) }));
      const found = (["same", "part", ...(ask.op === "open" ? ["open" as const] : [])] as const).flatMap((fit) => fits.filter((f) => f.fit === fit))[0];
      // 28 Dec: for the form ask the draft that maps is read (newest first), else the newest one.
      const pinned = pin === undefined ? undefined : drafts.find((d) => d.draftId === pin);
      // 29 Dec: the draft this chat opened or showed last stays the one that changes and answers, until another is named or opened.
      const titled = pinned === undefined && chatTitle !== undefined ? drafts.filter((d) => titleOf(d.lines) === chatTitle) : [];
      const active = titled.length === 1 ? titled[0] : undefined;
      const writes = ask.op === "change" || ask.op === "save";
      const plain = (named.length === 0 || renames) && !(ask.op === "open" && named.length > 0);
      // Two drafts of one name, or the named draft gone: a save is not guessed onto another one.
      if (pinned === undefined && found === undefined && plain && chatTitle !== undefined && drafts.length > 0 && ((titled.length >= 2 && (writes || ask.op === "form")) || (titled.length === 0 && drafts.length >= 1 && writes)))
        return { message: [say(titled.length >= 2 ? DRAFT_LINES.twin : DRAFT_LINES.gone, { title: chatTitle }), ...essay].join(NL2) };
      // Two drafts, none named, none opened in this chat: nothing is guessed (a save would land in the newest, which may be the wrong one).
      const unsure = pinned === undefined && drafts.length >= 2 && found === undefined && active === undefined && ask.op !== "form" && plain;
      if (unsure) {
        const all = drafts.map((d) => ({ d, title: titleOf(d.lines) })).filter((x) => x.title !== "");
        if (all.length >= 2) return { message: [say(DRAFT_LINES.pick, { list: all.slice(0, 5).map((x) => x.title).join("; ") }), ...essay].join(NL2), choices: all.slice(0, 3).map((x) => ({ label: cut(x.title, 40), ask: say(DRAFT_LINES.openAsk, { title: x.title }) })) };
      }
      const draft = pinned ?? (ask.op === "form" ? found?.d ?? (active && (() => { const v = mapUtsForm(active); return v.mapped || v.reason === "other_country"; })() ? active : undefined) ?? drafts.find((d) => mapUtsForm(d).mapped) ?? drafts[0] : ask.op === "open" && named.length > 0 ? found?.d : found?.d ?? active ?? drafts[0]);
      // The country button was made for one version of one draft: when that draft now says something else, nothing is saved.
      const offered = offeredCountryFrom(before), nowCountry = draft?.lines.find((l) => l.key === "country")?.value;
      if (draft && writes && offered !== undefined && ask.values.some((v) => v.key === "country") && nowCountry !== undefined && small(nowCountry) !== small(offered))
        return { message: [say(DRAFT_LINES.movedOn, { title: titleOf(draft.lines), now: cut(nowCountry, 40) }), ...essay].join(NL2) };
      // On a new sheet the student's words of this chat go before a detail confirmed earlier: "for a law course" beside a confirmed "computer science" starts a law sheet.
      const told = (l: DraftLine): boolean => ask.values.some((v) => v.key === l.key && v.how !== "remove") && !(DRAFT_LIST_KEYS as readonly string[]).includes(l.key);
      const base: DraftSheet = draft ?? { lines: (await draftStart(who)).filter((l) => calmLine(l) && !told(l)), documents: [] };
      // A country kept from earlier ("Canada") does not stand beside a university of this message that is in Germany. One the student typed on the sheet or says in this message stays.
      const stale0 = (value: string): boolean => text.toLowerCase().includes(value.toLowerCase()) || (oneCountry(value) !== undefined && heardNow(oneCountry(value)!));
      const uniName = asked.values.find((v) => v.key === "university" && v.how !== "remove")?.value;
      const toldCountry = ask.values.some((v) => v.key === "country");
      const put = (sheet: DraftSheet): ReturnType<typeof draftWith> => {
        const w = draftWith(sheet, ask, text, found !== undefined, renames), of = (key: DraftKey): DraftLine | undefined => w.sheet.lines.find((l) => l.key === key), was = of("country");
        // 29 Dec: a university the list does not know takes no country from a wish the student saved elsewhere; the country stays open and is asked once.
        if (draft === undefined && uniName !== undefined && place === undefined && places.length === 0 && !toldCountry && was !== undefined && was.from === "saved" && !stale0(was.value))
          return draftWith(sheet, { ...ask, values: [...ask.values, { key: "country", value: was.value, how: "remove" }] }, text, found !== undefined, renames);
        if (place === undefined || toldCountry || (was !== undefined && (was.from === "typed" || !stale(was.value)))) return w;
        const value = place.length <= 3 ? place.toUpperCase() : place.replace(/(?<!\p{L})\p{L}/gu, (c) => c.toUpperCase());
        return draftWith(sheet, { ...ask, values: [...ask.values, { key: "country", value, how: "replace" }] }, text, found !== undefined, renames);
      };
      const askCountry = (lines: readonly DraftLine[]): string[] => uniName !== undefined && places.length === 0 && !toldCountry && countries(text).length === 0 && !lines.some((l) => l.key === "country") && !before.includes(say(DRAFT_LINES.askCountry, { uni: cut(uniName, 60) }))
        ? [say(DRAFT_LINES.askCountry, { uni: cut(uniName, 60) })] : [];
      // Which sheet this is, when that is not plain from what the student named.
      const about = (lines: readonly DraftLine[]): string[] => {
        const title = titleOf(lines), other = drafts.length === 1 ? titleOf(drafts[0]!.lines) : "";
        if (title === "" || named.length === 0 || renames || drafts.length === 0) return [];
        if (!draft) return [other !== "" ? say(DRAFT_LINES.fresh, { title, other }) : say(DRAFT_LINES.freshMore, { title })];
        return found?.fit === "same" && (ask.op === "open" || draft === drafts[0]) ? [] : [say(DRAFT_LINES.which, { title })];
      };
      if (ask.op === "form") {
        // 28 Dec: the draft against the UTS form. Counts and the link only; the fields are on the sheet. Nothing is saved, sent or submitted. The draft that was read is named, and another one is offered.
        if (!draft) return reply([say(DRAFT_FORM_LINES.none)]);
        const view = mapUtsForm(draft), title = titleOf(draft.lines), left = drafts.filter((d) => d.draftId !== draft.draftId).map((d) => titleOf(d.lines)).filter((x) => x !== "");
        const lead = title === "" ? [] : [say(DRAFT_FORM_LINES.read, { title })], rest = left.length > 0 ? [say(DRAFT_FORM_LINES.other, { title: left[0]! })] : [];
        if (!view.mapped && view.reason === "other_country") {
          // 29 Dec: UTS is in Australia; the draft says another country. One button (or a yes) changes the line, then the form view follows.
          const from = draft.lines.find((l) => l.key === "country")?.value ?? "";
          return { ...reply([...lead, say(DRAFT_FORM_LINES.fixCountry, { from: cut(from, 40) }), ...rest], draft), choices: [{ label: say(DRAFT_FORM_LINES.fixLabel), ask: say(DRAFT_FORM_LINES.fixAsk) }] };
        }
        if (!view.mapped) return reply([...lead, view.message[ask.lang === "hi" || ask.lang === "hi-Latn" ? ask.lang : "en"], ...rest], draft);
        const c = view.counts;
        return { ...reply([...lead, say(DRAFT_FORM_LINES.mapped, { intake: UTS_FORM.intake, filled: c.filled, total: c.total, check: c.check, missing: c.missing, yours: c.yours, url: UTS_FORM.formUrl }), ...rest], draft), form: true as const };
      }
      if (ask.op === "submit") {
        const missing = [...DRAFT_CORE_KEYS.filter((k) => !base.lines.some((l) => l.key === k)), ...base.documents.filter((d) => d.status === "missing").map((d) => d.name)];
        return reply([say(DRAFT_LINES.submit), missing.length > 0 ? say(DRAFT_LINES.missing, { list: missing.map(inText).join(", ") }) : say(DRAFT_LINES.complete)], draft);
      }
      const first = put(base);
      // Whatever the student gave and the sheet does not hold is said in the same reply.
      const notes = (w: ReturnType<typeof draftWith>): string[] => [...(w.tooLong ? [say(DRAFT_LINES.tooLong)] : []), ...(w.left.length > 0 ? [say(DRAFT_LINES.left, { list: listed(w.left) })] : []),
        ...(w.unmatched.length > 0 ? [say(DRAFT_LINES.unmatched, { list: labels(w.unmatched) })] : []), ...refused, ...askCountry(w.sheet.lines)];
      if (first.changed.length === 0 && !(draft === undefined && base.lines.length > 0 && !first.tooLong && (ask.op === "save" || (ask.op === "change" && ask.values.length > 0)))) {
        // 30 Dec (w16, X7): after "No, something else" to the class offer the reply opens with the plain question; nothing is saved and nothing is called missing.
        if ((ask.op === "change" || ask.op === "save") && ask.values.length === 0 && classAsked() && !base.lines.some((l) => l.key === "qualification") && notes(first).length === 0) return reply([say(DRAFT_QUESTIONS.qualification)], draft);
        const over = draft ? rowsOf(draft).filter((r) => (!OUTLINE_KEYS.has(r.key) || r.value.length > 100) && !(ask.essay && r.key === "budget")) : []; // 28 Dec: a budget is no part of an SOP
        const line = ask.op === "change" ? (notes(first).length > 0 ? [] : [draft && ask.values.length > 0 ? say(DRAFT_LINES.already, { n: draft.revision }) : say(DRAFT_LINES.unclear)])
          : ask.op === "save" ? [draft ? say(DRAFT_LINES.kept, { n: draft.revision }) : say(DRAFT_LINES.nothing)]
          // 25 Dec (S-31): asked about the essay, the sheet above the outline shows only what the outline does not hold (the country, documents, a long line it cuts).
          // 28 Dec: nor is it printed again when the reply the student is answering already showed those lines.
          : ask.essay && draft ? (over.some((r) => !before.split("\n").includes(`- ${row(r)}`)) ? [say(DRAFT_LINES.shown, { n: draft.revision, list: listed(over) })] : []) : [draft ? say(DRAFT_LINES.shown, { n: draft.revision, list: listed(rowsOf(draft)) }) : base.lines.length > 0 ? say(DRAFT_LINES.begins, { list: listed(base.lines) }) : say(DRAFT_LINES.empty)];
        return reply([...line, ...(draft ? about(draft.lines) : []), ...notes(first), ...closing(base.lines, draft)], draft);
      }
      writing = true;
      const save = (on: ApplicationDraft | undefined, sheet: DraftSheet) => saveApplicationDraft(who.db, { ...own, ...(on ? { draftId: on.draftId } : {}), revision: on?.revision ?? 0, ...sheet, now: who.now });
      let wrote = first, done = await save(draft, first.sheet);
      if ((done.kind === "changed" || done.kind === "same_target") && done.draft) {
        // Another window saved first: the student's words go on that newer sheet, which is never overwritten.
        wrote = put(done.draft);
        done = wrote.changed.length === 0 ? { kind: "unchanged", draft: done.draft } : await save(done.draft, wrote.sheet);
      }
      if (done.kind === "full") return reply([say(DRAFT_LINES.full, { max: DRAFTS_MAX }), ...essay]);
      if ((done.kind !== "saved" && done.kind !== "unchanged") || !done.draft) throw new Error("ApplicationDraftNotSaved: another save came first");
      // What changed comes first; a look at the sheet, and a new sheet, show the rest of it too.
      const now = done.draft, short = wrote.changed.length > 0 && (ask.op === "change" || (ask.op === "save" && draft !== undefined));
      const rows = short ? wrote.changed : draft ? [...wrote.changed, ...rowsOf(now).filter((r) => !wrote.changed.some((c) => c.key === r.key))] : rowsOf(now);
      const whole = now.lines.filter((l) => (DRAFT_LIST_KEYS as readonly string[]).includes(l.key) && calmLine(l) && wrote.changed.some((c) => c.key === l.key) && !rows.some((r) => r.key === l.key && small(r.value) === small(l.value)));
      return reply([done.kind === "unchanged" ? say(DRAFT_LINES.already, { n: now.revision }) : say(DRAFT_LINES.saved, { n: now.revision, list: listed(rows) }),
        ...(whole.length > 0 ? [whole.map((l) => say(DRAFT_LINES.lineNow, { label: say(DRAFT_LABELS[l.key]), value: cut(l.value, 300) })).join("\n")] : []), ...about(now.lines), ...notes(wrote), ...closing(now.lines, now)], now);
    } catch (err) {
      if (err instanceof StudentFencedError || err instanceof FencedWriterDeadlineError) throw err;
      logEvent("chat_write_failed", { write: writing ? "draft" : "draft_read" });
      return reply([say(writing ? DRAFT_LINES.notSaved : DRAFT_LINES.later), ...essay]);
    }
  }

  async function replayCurrent(who: Who, snapshot: { revision: string; policy: string } | undefined): Promise<boolean> {
    if (!snapshot) return false; // Legacy personal replies have no verifiable current snapshot.
    try {
      await assertStudentNotFenced(who.db, who.ctx.studentId);
      const mine = await memoryPolicy(who.ctx.tenantId);
      if (snapshot.revision !== await readStudentMemoryRevision(who.db, who.ctx.studentId, nowDate())) return false;
      if (!snapshot.policy.startsWith("linked-v1:")) return snapshot.policy === JSON.stringify(mine);
      if (!await linkedCurrent(who.ctx,mine,snapshot.policy)) return false;
      // Local permissions can change while the partner verifies the link.
      return who.ctx.tenantId!=="pathlynks-preprod" || (JSON.stringify(mine) === JSON.stringify(await memoryPolicy(who.ctx.tenantId))
        && snapshot.revision === await readStudentMemoryRevision(who.db,who.ctx.studentId,nowDate()));
    } catch (err) {
      if (err instanceof StudentFencedError || err instanceof FencedWriterDeadlineError) throw err;
      return false;
    }
  }

  /** `turnId`: the answer being written; a change heard in this very turn is the one its card names, else the one its text asks about (`factId`). `heardIn`: the turn the change came from. */
  async function currentMemoryPrompt(who: Who, threadId: string, turnId?: string, factId?: string): Promise<{ prompt: MemoryPrompt; heardIn: string | undefined } | undefined> {
    const policy = await memoryPolicy(who.ctx.tenantId);
    if (!policy.longTermEnabled || policy.maxFacts === 0) return undefined;
    const prompts = (await listProfileFacts(who.db, { studentId: who.ctx.studentId, limit: 20, pendingIn: threadId, now: nowDate() }))
      .flatMap((f) => { const prompt = memoryPromptOf(who, threadId, f); return prompt && f.pendingChange ? [{ prompt, heardIn: f.pendingChange.turnId }] : []; });
    return (turnId === undefined ? undefined : prompts.find((p) => p.heardIn === turnId)) ?? prompts.find((p) => p.prompt.factId === factId) ?? prompts[0];
  }
  function memoryPromptOf(who: Who, threadId: string, fact: ProfileFactDoc): MemoryPrompt | undefined {
    const pending = fact.pendingChange;
    if (!pending || pending.threadId !== threadId || (keptOutOfChat(fact.key, pending.value, pending.quote) ?? "marks") !== "marks") return undefined;
    return { factId: fact.factId, key: publicFactKey(fact.key, pending.value), value: pending.value,
      candidateId: pending.candidateId, expectedVersion: pending.version, threadId,
      promptId: sha256(`${who.ctx.tenantId}|${who.ctx.studentId}|${threadId}|${fact.factId}|${pending.candidateId}|${pending.version}`),
      ...(fact.status === "confirmed" ? { currentValue: fact.value } : {}) };
  }

  const factText = (key: string, value: string): string => factValueText(key, value).replace(/\s+/gu, " ").trim();
  const fill = (template: string, parts: Record<string, string>): string => template.replace(/\{(list|label|value|old)\}/gu, (_all, name: string) => parts[name] ?? "");
  /** One listed detail: "Target country: Canada", or "Target country: Canada → Japan" for a change. The list the student sees and the check of a typed yes use the same words. */
  const memoryLine = (p: { key: string; value: string; currentValue?: string | undefined }, lang: FactLang): string =>
    `${plainFactLabel(p.key, lang)}: ${p.currentValue === undefined ? "" : `${factText(p.key, p.currentValue)} → `}${factText(p.key, p.value)}`;
  const bullets = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join("\n");
  const memoryQuestion = (p: MemoryPrompt, lang: FactLang, table = p.currentValue === undefined ? REMEMBER_LINES.askNew : REMEMBER_LINES.askChange): string => {
    const plain = plainFactLabel(p.key, lang);
    const small = plain.slice(0, 1).toLowerCase() + plain.slice(1);
    return fill(lineFor(table, lang), {
      label: lang !== "en" ? plain : /\byou\b/u.test(small) ? `the ${small}` : `your ${small}`,
      value: factText(p.key, p.value), old: factText(p.key, p.currentValue ?? "") });
  };
  /** The language of what the student typed, for a reply that runs no graph. */
  const typedLang = (text: string): FactLang => resolveReplyLang(detectLanguageOffline(text), deps.graph?.replyLangs ?? FACT_LANGS, text);
  const confirmationAnswer = (text: string): "confirm" | "reject" | undefined => {
    const answer = text.trim().toLowerCase().replace(/[.!?।]+$/u, "").replace(/[,\s]+/gu, " ").trim();
    if (/^(?:yes(?: please)?|yeah|yep|confirm|(?:yes )?(?:please )?save (?:it|this|them|both|all)(?: please)?|(?:ji )?(?:haan|han|ha)(?: ji)?(?: (?:save )?kar (?:do|dijiye|dena))?|save kar (?:do|dijiye)|(?:जी )?(?:हाँ|हां)(?: जी)?(?: (?:सेव )?कर (?:दो|दीजिए))?|सेव कर (?:दो|दीजिए))$/u.test(answer)) return "confirm";
    if (/^(?:no(?: thanks| thank you)?|nope|reject|(?:no )?(?:do not|don't|dont) save(?: (?:it|this|them))?|(?:ji )?(?:nahi|nahin)(?: ji)?|(?:nahi |nahin )?(?:save )?mat karo|(?:जी )?(?:नहीं|नही)(?: जी)?|ना|(?:नहीं )?(?:सेव )?मत करो)$/u.test(answer)) return "reject";
    return undefined;
  };

  /** 30 Dec (w14): the answer without its last "(Already saved: ...)" line, so the save question above it is still the end that a typed yes answers. */
  const withoutAlreadyTail = (message: string): string => {
    for (const lang of FACT_LANGS) {
      const [head = "", tail = ""] = lineFor(REMEMBER_LINES.alreadyToo, lang).split("{list}");
      const at = message.lastIndexOf(`${NL2}${head}`);
      if (at >= 0 && message.endsWith(tail) && !message.slice(at + NL2.length).includes("\n")) return message.slice(0, at).trimEnd();
    }
    return message;
  };
  /** `list`: the answer ended with the save question under a list of details. `asksSomethingElse`: it ended with a question of its own. */
  type ShownChoice = { lang: FactLang; list: boolean; asksSomethingElse: boolean; items: MemoryPrompt[]; off?: true };
  /** 22 Dec: what the answer just above the student's message asked, and which of the details it showed still wait with the same values. */
  async function shownChoice(who: Who, threadId: string): Promise<ShownChoice | undefined> {
    const said = (await listChatTurns(who.db, { studentId: who.ctx.studentId, threadId })).filter((t) => t.role === "assistant")
      .map((t) => (t.response as { message?: unknown } | undefined)?.message);
    const message = said.at(-1);
    if (typeof message !== "string") return undefined;
    const end = withoutAlreadyTail(message.trimEnd());
    const pending = (await listProfileFacts(who.db, { studentId: who.ctx.studentId, limit: 20, pendingIn: threadId, now: nowDate() })).flatMap((f) => {
      const prompt = memoryPromptOf(who, threadId, f);
      return prompt ? [prompt] : [];
    });
    const listLang = FACT_LANGS.find((lang) => end.endsWith(lineFor(REMEMBER_LINES.ask, lang)));
    // Saving was switched off after the question was shown: a yes saves nothing.
    const policy = await memoryPolicy(who.ctx.tenantId);
    if (!policy.longTermEnabled || policy.maxFacts === 0) {
      const asked = listLang !== undefined || FACT_LANGS.some((lang) => pending.some((p) => end.endsWith(memoryQuestion(p, lang))));
      return { lang: listLang ?? "en", list: false, asksSomethingElse: true, items: [], ...(asked ? { off: true } : {}) };
    }
    if (listLang) {
      const shown = new Set(end.split("\n").map((line) => line.trim()));
      return { lang: listLang, list: true, asksSomethingElse: false, items: pending.filter((p) => shown.has(`- ${memoryLine(p, listLang)}`)) };
    }
    for (const lang of FACT_LANGS) {
      const items = pending.filter((p) => end.endsWith(memoryQuestion(p, lang)) || (p.currentValue !== undefined && end.endsWith(memoryQuestion(p, lang, REMEMBER_LINES.useCard))));
      if (items.length > 0) return { lang, list: false, asksSomethingElse: false, items };
    }
    // Once the student has said no to a change, a later bare yes or no does not raise it again: its card stays for a second thought.
    const refused = pending.some((p) => p.currentValue !== undefined && FACT_LANGS.some((lang) => said.some((m) => typeof m === "string" && m.trimEnd().endsWith(decidedText(p, "reject", lang)))));
    return { lang: "en", list: false, asksSomethingElse: refused || asksOfItsOwn(end) || FACT_LANGS.some((lang) => end.endsWith(lineFor(REMEMBER_LINES.card, lang))), items: [] };
  }

  /**
   * 23 Dec: writes one yes and reads the row back. The answer may say "saved" only for the returned detail, whose value is the stored one. Undefined when it cannot be shown
   * as saved: the write failed, its read-back holds something else, or it is slower than `until` (it still finishes, and is then seen in the profile). A detail that changed
   * meanwhile and an erased student stay errors, as before.
   */
  async function saveAndReadBack(who: Who, now: Date, prompt: MemoryPrompt, until: number): Promise<MemoryPrompt | undefined> {
    const left = until - Date.now();
    if (left <= 0) return undefined;
    const plain = (v: string) => v.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
    const work = (async () => {
      await decideProfileFact(who.db, { studentId: who.ctx.studentId, factId: prompt.factId, action: "confirm", value: prompt.value, candidateId: prompt.candidateId, expectedVersion: prompt.expectedVersion }, { now });
      const [row] = await listProfileFacts(who.db, { studentId: who.ctx.studentId, factId: prompt.factId, limit: 1, now: nowDate() });
      return row?.status === "confirmed" && plain(row.value) === plain(prompt.value) ? { ...prompt, value: row.value } : undefined;
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), left); });
    try {
      const kept = await Promise.race([work, late]);
      if (kept !== "late") {
        if (!kept) logEvent("memory_save_not_read_back");
        return kept;
      }
      logEvent("memory_save_late");
      void work.catch((err) => logEvent("memory_save_failed", { error: err instanceof Error ? err.name : "error" })).catch(() => undefined);
      return undefined;
    } catch (err) {
      if (err instanceof StudentFencedError || err instanceof ProfileFactNotFoundError || (err instanceof TypeError && err.message === "ProfileFactChanged")) throw err;
      logEvent("memory_save_failed", { error: err instanceof Error ? err.name : "error" });
      return undefined;
    } finally { clearTimeout(timer); }
  }
  const saveUntil = (): number => Date.now() + (deps.rememberWaitMs ?? SAVE_WAIT_MS);
  /** What is not saved yet, and the save question again: a yes right under it tries once more. */
  const notYetText = (items: readonly MemoryPrompt[], lang: FactLang): string =>
    [fill(lineFor(REMEMBER_LINES.notYet, lang), { list: bullets(items.map((p) => memoryLine(p, lang))) }), lineFor(REMEMBER_LINES.ask, lang)].join(NL2);

  /**
   * A typed yes or no without a card reference, right under the save question. It decides the NEW details that answer showed, each bound to its own candidate and version.
   * A change of an already saved detail is never decided this way (contract Q19: a replacement needs its reference). After a yes to a list its exact old and new
   * values are asked; after that question a yes is pointed to its card, and a no keeps the old value.
   * An item that changed meanwhile is left alone; undefined when nothing could be decided or asked.
   */
  async function decideShown(who: Who, now: Date, choice: ShownChoice, action: "confirm" | "reject"): Promise<{ message: string; asked?: MemoryPrompt } | undefined> {
    const done: MemoryPrompt[] = [], notYet: MemoryPrompt[] = [], until = saveUntil();
    const change = choice.items.find((p) => p.currentValue !== undefined);
    for (const prompt of choice.items.filter((p) => p.currentValue === undefined)) {
      try {
        if (action === "confirm") {
          const kept = await saveAndReadBack(who, now, prompt, until);
          if (kept) done.push(kept); else notYet.push(prompt);
        } else {
          await decideProfileFact(who.db, { studentId: who.ctx.studentId, factId: prompt.factId, action, value: prompt.value, candidateId: prompt.candidateId, expectedVersion: prompt.expectedVersion }, { now });
          done.push(prompt);
        }
      } catch (err) {
        if (!(err instanceof ProfileFactNotFoundError) && !(err instanceof TypeError && err.message === "ProfileFactChanged")) throw err;
      }
    }
    if (done.length === 0 && notYet.length === 0 && !change) return undefined;
    // A no to a list with a change in it: nothing was saved and the old value stays; the change's own card can still be dismissed.
    if (action === "reject" && choice.list) return { message: lineFor(REMEMBER_LINES.notSaved, choice.lang) };
    if (change && !choice.list) return action === "reject" ? { message: decidedText(change, action, choice.lang) } : { message: memoryQuestion(change, choice.lang, REMEMBER_LINES.useCard), asked: change };
    const saved = done.length === 0 ? [] : done.length === 1 ? [decidedText(done[0]!, action, choice.lang)]
      : [fill(lineFor(REMEMBER_LINES.savedList, choice.lang), { list: bullets(done.map((p) => memoryLine(p, choice.lang))) })];
    // What did not get saved comes first; the change is asked after the next yes.
    if (notYet.length > 0) return { message: [...saved, notYetText(notYet, choice.lang)].join(NL2) };
    return { message: [...saved, ...(change ? [memoryQuestion(change, choice.lang)] : [])].join(NL2), ...(change ? { asked: change } : {}) };
  }
  const decidedText = (p: MemoryPrompt, action: "confirm" | "reject", lang: FactLang): string => {
    // 28 Dec (signed, S-29): a corrected detail is read back as the new value with its label; when the value did not change, nothing is claimed.
    const same = p.currentValue !== undefined && factText(p.key, p.value) === factText(p.key, p.currentValue);
    const table = action === "confirm" ? (p.currentValue === undefined ? REMEMBER_LINES.saved : same ? REMEMBER_LINES.keptOld : REMEMBER_LINES.savedChange) : p.currentValue === undefined ? REMEMBER_LINES.notSaved : REMEMBER_LINES.keptOld;
    const label = plainFactLabel(p.key, lang);
    return fill(lineFor(table, lang), { label: table === REMEMBER_LINES.savedChange && lang === "en" ? label.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase()) : label, value: factText(p.key, p.value), old: factText(p.key, p.currentValue ?? "") });
  };

  async function profileView({ ctx, db }: Who,cursor?:string): Promise<ReturnType<typeof ProfileResponseSchema.parse>> {
    const owner=sha256(ctx.tenantId+"\0"+ctx.studentId);let after:string|undefined;
    if(cursor){try{const c=JSON.parse(Buffer.from(cursor,"base64url").toString());if(cursor.length>1024||Buffer.from(cursor,"base64url").toString("base64url")!==cursor||c.owner!==owner||typeof c.after!=="string"||!/^[a-f0-9]{32}$/.test(c.after))throw 0;after=c.after;}catch{throw new TypeError("Invalid memory cursor or limit");}}
    const live=after?[]:(await pathwaysFacts(ctx)).slice(0,20);const room=20-live.length;
    const page=await listProfileFacts(db,{studentId:ctx.studentId,limit:Math.max(1,room+1),now:nowDate(),...(after?{after}:{})});
    const stored=page.slice(0,room).filter(f=>canonicalPreferenceKey(f.key)!==null);
    const items=[...stored.map(f=>({factId:f.factId,key:publicFactKey(f.key,f.value),value:f.value,status:f.status,source:"chat" as const,readOnly:false,...(f.pendingChange?{pendingChange:f.pendingChange}:{}),...(f.threadId?{threadId:f.threadId}:{}),...(f.turnId?{turnId:f.turnId}:{}),...(f.quote?{quote:f.quote}:{}),...(f.sourceLang?{sourceLang:f.sourceLang}:{})})),...live.filter(f=>!stored.some(s=>s.status==="confirmed"&&publicFactKey(s.key,s.value)===publicFactKey(f.key,f.value))).map(f=>({key:publicFactKey(f.key,f.value),value:f.value,status:"confirmed" as const,source:f.source,readOnly:true}))];
    const next=page.length>room?Buffer.from(JSON.stringify({owner,after:stored.at(-1)?.factId??"00000000000000000000000000000000"})).toString("base64url"):undefined;
    const confirmed = stored.filter((f) => f.status === "confirmed");
    const confirmedKeys = new Set(confirmed.map((f) => publicFactKey(f.key)));
    const supplied = live.filter((f) => !confirmedKeys.has(publicFactKey(f.key))).map(f=>({...f,key:publicFactKey(f.key)}));
    await assertStudentNotFenced(db,ctx.studentId);
    return ProfileResponseSchema.parse({
      facts: [...supplied, ...confirmed.map((f) => ({ key: publicFactKey(f.key), value: f.value, source: rankFactFromStored(f).source as "student-confirmed" }))],
      memory:{items,nodes:[{id:"student",type:"student"},...items.map((f,i)=>({id:"fact:"+i,type:"fact",key:f.key,value:f.value,status:f.status}))],edges:items.map((_,i)=>({from:"student",to:"fact:"+i,type:"has_fact"})),...(next?{nextCursor:next}:{})},
      proposed: stored.filter((f) => f.status === "proposed" || f.pendingChange !== undefined).map((f) => ({ factId: f.factId, key: publicFactKey(f.key, f.value), value: f.value, status: f.status, ...(f.pendingChange ? { pendingChange: f.pendingChange } : {}) })),
    });
  }

  /** p1-u6w: the U6b ranking merged into a `rank_options` reply. Any failure returns the plain reply and logs the error class only (no profile text). */
  async function withRanking({ ctx, db }: Who, base: TurnResponse, turn?: object): Promise<TurnResponse> {
    const ranking = deps.ranking;
    if (!ranking) return base;
    try {
      const policy=await memoryPolicy(ctx.tenantId);if(!policy.longTermEnabled||policy.maxFacts===0)return base;
      const revision = await readStudentMemoryRevision(db, ctx.studentId, nowDate());
      const snapshotCurrent = async () => {
        await assertStudentNotFenced(db, ctx.studentId);
        const mine = await memoryPolicy(ctx.tenantId);
        const tag = linkedPermit.get(ctx);
        return JSON.stringify(mine) === JSON.stringify(policy)
          && await readStudentMemoryRevision(db, ctx.studentId, nowDate()) === revision
          && (!tag || await linkedCurrent(ctx,mine,tag));
      };
      const stored = await activePreferences(db, ctx.studentId, policy.maxFacts, nowDate().getTime());
      const confirmed = stored; // activePreferences already left out what chat must not use
      const facts = [...confirmed.map(rankFactFromStored),...(await pathwaysFacts(ctx, undefined, turn)).filter(f=>!confirmed.some(s=>publicFactKey(s.key,s.value)===publicFactKey(f.key,f.value))).map(f=>({...f,key:publicFactKey(f.key,f.value)}))].slice(0,policy.maxFacts);
      const optionIds = await ranking.optionIds({ tenantId: ctx.tenantId, studentId: ctx.studentId });
      if (!await snapshotCurrent()) return base;
      const weights = ranking.weightsForTenant?.(ctx.tenantId);
      const r = rankOptions({ studentId: ctx.studentId, optionIds, facts, ...(weights !== undefined ? { weights } : {}) }, ranking.port);
      if (r.status === "refused") {
        if (r.reason !== "no_options") logEvent("chat_rank_refused", { error: r.reason });
        return base;
      }
      // A number with no proven source must not carry an attributed status (D-097 item 3): every ranked number is `unverified` and keeps the label.
      const claims = r.claims.map((c) => (c.kind === "number" ? { ...c, text: `${NOT_PROVEN_LABEL}: ${c.text}`, status: "unverified" as const } : c));
      const hasNumbers = claims.some((c) => c.kind === "number");
      const known = new Set(base.sources.map((s) => s.id));
      if (!await snapshotCurrent()) return base;
      return TurnResponseSchema.parse({
        ...base,
        message: hasNumbers ? [base.message, NOT_PROVEN_NOTICE].filter(Boolean).join(NL2) : base.message,
        claims: [...base.claims, ...claims],
        sources: [...base.sources, ...r.sources.filter((s) => !known.has(s.id))],
        profileFactsUsed: r.profileFactsUsed,
        rankingProfile: r.rankingProfile,
      });
    } catch (err) {
      logEvent("chat_rank_failed", { error: err instanceof Error ? err.name : "error" });
      return base;
    }
  }

  /**
   * p1-lk9 C2: fact extraction for a completed, stored turn, detached from the reply. It can never fail, delay or reject the turn: every error
   * (the extractor, a fact write, a fence refusal after an erasure started, even the logger) ends in one text-free log line and nothing else.
   * The fence still protects the student: `proposeProfileFact` is a fenced writer, so an erasure that begins after the reply refuses the write.
   * `now` is the turn's own clock reading. The returned promise is never awaited (`void`) and always settles without a rejection.
   */
  async function proposeFacts(db: Db, now: Date, listen: () => ReturnType<FactExtractor>, turn: Omit<Parameters<FactExtractor>[0], "text" | "response" | "known">, expectedRevision: string, redact: (text: string) => string, correcting: boolean, signed: readonly { key: string; value: string }[] = []): Promise<Heard> {
    const heard: Heard = { rows: [], account: false, private: false };
    const mayKeep = async () => (await getChatThread(db, { studentId: turn.studentId, threadId: turn.threadId }))?.textStored === true
      && (await memoryPolicy(turn.tenantId)).learningEnabled && expectedRevision === await readStudentMemoryRevision(db, turn.studentId, nowDate());
    if (!await mayKeep()) return heard;
    const facts = await listen();
    // 23 Dec: an interest, hobby, activity or skill is one of several, so another one goes beside the saved ones. It takes the place of the saved one the student corrected, or,
    // when "correction: ..." names no old value, of the one saved last. The db ignores `additional` for a detail that has one value.
    const listed = facts.filter((f) => listedDetailGroup(f.key) !== undefined).length;
    let saved: Awaited<ReturnType<typeof listProfileFacts>> | undefined;
    for (const f of facts.slice(0, MAX_PROPOSED_FACTS_PER_TURN)) {
      const place = f.replaces !== undefined ? { replaces: f.replaces } : correcting && listed === 1 ? {} : { additional: true };
      // "budget_usd: 20000" is the student's budget in another currency; the amount keeps its currency when the key becomes plain "budget".
      const currency = /^(?:annual_|yearly_|study_)?budget_([a-z]{3})$/iu.exec(f.key)?.[1]?.toUpperCase();
      const foreign = currency !== undefined && currency !== "INR" && /^[\d,.\s]+$/u.test(f.value);
      const key = foreign ? "budget" : f.key;
      // The model's own "this is private" can only refuse a detail, never let one through. A country and a budget are what the student came to plan.
      const keptOut = keptOutOfChat(key, f.value, f.quote) ?? (f.sensitive && !["target_country", "budget"].includes(canonicalPreferenceKey(key) ?? "") ? "private" : undefined);
      if (keptOut) { if (keptOut === "private") heard.private = true; else if (keptOut !== "other") heard.account = true; continue; }
      if (!isEligibleMemoryFact(key) || isChatEventFact(key, f.value)) continue;
      const value = redact(foreign ? `${f.value.trim()} ${currency}` : factValueText(key, f.value, f.quote ?? ""));
      // Nothing but a mask is left of a phone number or an email: there is no detail to keep.
      if (/^(?:\s*\[[A-Z][A-Z_:\- ]*\][\s.,;]*)+$/iu.test(value)) continue;
      // 29 Dec (S-28): what the signed profile already says, under this name or a sister name ("current education level: 10th grade" beside class 10), is not asked again.
      const meaning = sisterFieldGroup(key);
      if (signed.some((s) => (canonicalPreferenceKey(s.key) === canonicalPreferenceKey(key) || (meaning !== undefined && sisterFieldGroup(s.key) === meaning)) && sameSisterValue(meaning ?? "", s.value, value))) {
        // 29 Dec: unless a saved or waiting point of this detail holds ANOTHER value: "no, I am in class 10" after class 11 was saved is a correction back, and it is offered.
        const canon = canonicalPreferenceKey(key);
        saved ??= await listProfileFacts(db, { studentId: turn.studentId, limit: 21, now: nowDate() });
        const differs = saved.some((r) => (canon !== null && canonicalPreferenceKey(r.key) === canon || (meaning !== undefined && sisterFieldGroup(r.key) === meaning))
          && [r.value, ...(r.pendingChange ? [r.pendingChange.value] : [])].some((v) => !sameSisterValue(meaning ?? "", v, value)));
        if (!differs) continue;
      }
      if (!await mayKeep()) return heard;
      // p1-lk6: the English value is kept with the student's original-language quote (redacted by the db); neither is logged.
      const quote = f.quote === undefined ? undefined : quoteToKeep(f.quote);
      const row = await proposeProfileFact(
        db,
        { studentId: turn.studentId, expectedRevision, key: redact(key), value, ...place, ...(quote !== undefined ? { quote: redact(quote) } : {}), ...(f.sourceLang !== undefined ? { sourceLang: f.sourceLang } : {}), threadId: turn.threadId, turnId: turn.turnId },
        { now },
      );
      if (row) heard.rows = [...heard.rows.filter((r) => r.factId !== row.factId), row];
    }
    return heard;
  }
  const logProposeFailure = (err: unknown): void => logEvent(err instanceof StudentFencedError || err instanceof FencedWriterDeadlineError ? "chat_fact_extraction_fenced" : "chat_fact_extraction_failed");
  function proposeFactsDetached(...args: Parameters<typeof proposeFacts>): void {
    void proposeFacts(...args).catch(logProposeFailure).catch(() => undefined);
  }

  /** 22 Dec: what the answer says about the details the student asked to keep. `answer` is the text it is added to, empty when keeping was all they asked. */
  function rememberText(who: Who, threadId: string, turnId: string, heard: Heard | "late" | "failed" | "off", lang: FactLang, answer: { message: string; asks: boolean } | undefined): string {
    const say = (name: keyof typeof REMEMBER_LINES, list: readonly string[] = []) => fill(lineFor(REMEMBER_LINES[name], lang), { list: bullets(list) });
    if (typeof heard === "string") return say(heard);
    const fresh = heard.rows.flatMap((f) => (f.pendingChange?.turnId === turnId ? [memoryPromptOf(who, threadId, f)] : [])).flatMap((p) => (p ? [memoryLine(p, lang)] : []));
    const kept = heard.rows.filter((f) => f.status === "confirmed" && f.pendingChange === undefined).map((f) => memoryLine({ key: publicFactKey(f.key, f.value), value: f.value }, lang));
    // 30 Dec (w14): with something new in the same message, the new detail and its question come first and the saved part is one short last line; alone it keeps its own wording.
    const parts = [
      ...(kept.length > 0 && fresh.length === 0 ? [say("already", kept)] : []),
      ...(heard.account ? [say("account")] : []),
      ...(heard.private ? [say("private")] : []),
      ...(fresh.length > 0 ? [say(answer ? "notedToo" : "noted", fresh), say(answer?.asks ? "card" : "ask")] : []),
      ...(kept.length > 0 && fresh.length > 0 ? [fill(lineFor(REMEMBER_LINES.alreadyToo, lang), { list: kept.join("; ") })] : []),
    ];
    return parts.length > 0 ? parts.join(NL2) : answer ? say("nothing") : "";
  }

  /**
   * D-177: runs the turn and, when the carry-over finished for this turn (copy, strip and marker all done, or deliberately not possible), adds `guestChatCarried: true` to a 200 reply.
   * A crisis turn's carry-over is deferred: it starts only once the reply exists.
   */
  async function handleTurn(req: ApiRequest, who: Who, params: Record<string, string>, onLead?: (lead: TurnLead) => void): Promise<ApiResponse> {
    const carry: CarryState = { done: false };
    const res = await handleTurnInner(req, who, params, carry, onLead);
    if (carry.deferred) {
      const run = carry.deferred;
      void run().catch(() => logEvent("guest_chat_carry_over_failed"));
    }
    if ((carry.done || carry.none) && res.status === 200) {
      try {
        const body = JSON.parse(res.body) as Record<string, unknown>;
        return { ...res, body: JSON.stringify({ ...body, ...(carry.done ? { guestChatCarried: true } : { guestChatNone: true }) }) };
      } catch {
        return res;
      }
    }
    return res;
  }

  async function handleTurnInner(req: ApiRequest, who: Who, params: Record<string, string>, carry: CarryState, onLead?: (lead: TurnLead) => void): Promise<ApiResponse> {
    const { ctx, db, now } = who;
    const threadId = params.threadId!;
    const body = await readJson(req, { helpline: true });
    if (!body.ok) return body.res;
    const obj = body.value;
    if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return fail(400, "invalid_request");
    const text = (obj as { text?: unknown }).text;
    if (typeof text !== "string") return fail(400, "invalid_request");
    // An over-long message is refused, EXCEPT that a crisis phrase anywhere in it still gets the fixed crisis answer (U6h L5). That turn is never stored.
    // ISS-303: one scan of the full text serves both the over-long exception and the rate-limit exemption below (it was two scans of up to the cap).
    const level = crisisGuard(text).level;
    const overlong = text.length > MAX_TURN_TEXT_LENGTH;
    if (overlong && level === "none") return fail(400, "invalid_request");
    const bounded = overlong ? text.slice(0, MAX_TURN_TEXT_LENGTH) : text;
    // D-177: the guest chat id is read here and kept out of the schema parse, so a malformed one is ignored and never turns a turn into a 400.
    // Side-by-side: `page` (what the widget read from the open site page) is read apart too: a bad one is dropped and never fails the turn; a good one is
    // display data for this reply only: the page itself is never stored, cached or logged (a reply that names what it shows is kept like any other message).
    const { guestChatId: suppliedGuestChatId, ...objWithPage } = obj as { guestChatId?: unknown } & Record<string, unknown>;
    const { rest: objRest, page: turnPage } = splitPageField(objWithPage);
    const guestChatId = typeof suppliedGuestChatId === "string" && GUEST_CHAT_ID_PATTERN.test(suppliedGuestChatId) ? suppliedGuestChatId : undefined;
    const parsed = TurnRequestSchema.safeParse({ ...objRest, text: bounded });
    let clientTurnId: string | undefined;
    if (parsed.success && (parsed.data.clientTurnId === undefined || PATH_ID_PATTERN.test(parsed.data.clientTurnId))) {
      clientTurnId = parsed.data.clientTurnId;
    } else {
      // ISS-350 (D-104): the crisis exemption comes before the shape checks. A malformed body (unknown key, invalid clientTurnId) whose text is a
      // crisis or concern phrase is still answered and escalated from `text` alone (reusing the one scan above); the malformed fields are dropped,
      // never stored. A valid clientTurnId is kept. A benign text stays a plain 400.
      if (level === "none") return fail(400, "invalid_request");
      const supplied = (obj as { clientTurnId?: unknown }).clientTurnId;
      const salvaged = TurnRequestSchema.safeParse({ text: bounded, ...(typeof supplied === "string" && PATH_ID_PATTERN.test(supplied) ? { clientTurnId: supplied } : {}) });
      if (!salvaged.success) return fail(400, "invalid_request");
      clientTurnId = salvaged.data.clientTurnId;
    }

    // Side-by-side: the one automatic turn after a page settled (the fixed text plus `outcome: true`) is stored like any message but is not a student
    // statement, so nothing is learned from its text.
    const outcomeTurn = parsed.success && parsed.data.outcome === true && text === OUTCOME_TURN_TEXT;

    // A23: a crisis message is never rate limited; the scan runs on the full text before the limiter is consulted.
    const crisis = level !== "none";
    // 23 Dec review: a note left by an earlier card (a topic or a search) does not travel on past a crisis or a stress turn.
    const dropNote = async (): Promise<void> => {
      if (deps.persons && ctx.tenantId === deps.persons.pathlynksTenantId) await dropArrival(deps.dbForTenant(ctx.tenantId), { studentId: ctx.studentId }).catch(() => logEvent("chat_arrival_failed"));
    };
    if (crisis || stressSignal(text)) await dropNote();
    if (!crisis) {
      const limited = limitCheck(ctx, "postChatTurn");
      if (limited) return limited;
    }

    await assertStudentNotFenced(db,ctx.studentId);
    if (!crisis) await personFor(who);
    const thread = await getChatThread(db, { studentId: ctx.studentId, threadId });
    if (!thread) {
      // The widget keeps the unsent draft here. A different thread would lose the conversation.
      if (who.other) {
        const elsewhere = await getChatThread(deps.dbForTenant(who.other.tenantId), { studentId: who.other.studentId, threadId }).catch(() => null);
        if (elsewhere) return fail(409, "thread_on_other_site");
      }
      return NOT_FOUND();
    }

    // D-093 6A: the Pathlynks name is redacted from stored text. If the profile cannot be read, that name is unknown, so redaction must not
    // fail open (p1-u8r M1): an ordinary turn is refused before anything is written, and a crisis turn is answered but stores no text.
    // Request-local observations from reads the turn already performs. Never
    // fetch for diagnostics, and never log the preflight name-redaction data.
    const site=ctx.tenantId;
    const eligibleProfileTurn = (site==="vidysea-dev" || site==="pathlynks-preprod") &&
      (who.signedStudent || PREPROD_ASSESSMENT_SUBJECT.test(ctx.studentId)) &&
      !crisis && (!ctx.minor || ctx.guardianConsent) && thread.textStored && !stressSignal(text);
    // An exact retry can return a constant acknowledgement without re-reading
    // personal matches. Only IDs reach the DB. Any ambiguity keeps the normal
    // profile-based name redaction and claim path, including changed inputs.
    if (site==="pathlynks-preprod" && eligibleProfileTurn && clientTurnId !== undefined &&
        !overlong && parsed.success && suppliedGuestChatId===undefined &&
        parsed.data.quest===undefined && parsed.data.memoryConfirmation===undefined) {
      const scope = {studentId:ctx.studentId, threadId};
      const rows = await listChatTurns(db,{...scope, turnId:clientTurnId});
      const user = rows.find(row=>row.role==="user");
      const assistant = rows.find(row=>row.role==="assistant");
      const snapshot = assistant?.memorySnapshot;
      const receipt = {turnId:clientTurnId,state:"ok",message:CAREER_RECEIPT,claims:[],sources:[],profileFactsUsed:[]};
      if (user?.channel==="text" && user.status==="done" && user.publication==="published" &&
          typeof user.publicationLease==="string" && user.publicationLease.length>0 &&
          user.text===text && user.requestHash===sha256(text) &&
          assistant?.channel==="text" && assistant.publication==="pending" &&
          assistant.publicationLease===user.publicationLease && assistant.text===CAREER_RECEIPT &&
          isDeepStrictEqual(assistant.response,receipt) &&
          typeof snapshot?.revision==="string" && typeof snapshot.policy==="string" && snapshot.policy.length>0) {
        if (!await replayCurrent(who,snapshot) || !(await getChatThread(db,scope))?.textStored) {
          return respond(409,{error:"memory_changed",retryWithNewTurn:true});
        }
        await assertStudentNotFenced(db,ctx.studentId);
        return respond(200,receipt);
      }
    }
    const delivery:DeliveryLine|undefined = eligibleProfileTurn
      ? {level:"info",event:"chat_profile_delivery",ts:now.toISOString(),site,
         identity:who.signedStudent?"student":"proxy",reader:deps.profile?"custom":"missing",
         pairing:!deps.persons?"off":!who.signedStudent&&!deps.persons.proxyTenants?.includes(site)?"unsupported":who.other?"linked":"unlinked",context:"disabled"}
      : undefined;
    // A new server-local identity for each eligible POST. No client-supplied key,
    // personal values or linked records. Re-run policy checks on every use.
    const profileTurn = eligibleProfileTurn ? {} : undefined;
    let emptyVidyseaLists:readonly string[]|undefined;
    const notice:ProfileReadNotice|undefined=delivery ? (reader,shape,cached,emptyLists)=>{
      emptyVidyseaLists = site==="vidysea-dev" && reader==="signed" && shape==="expanded"
        && Array.isArray(emptyLists) ? emptyLists : undefined;
      if(reader==="signed"||reader==="native"||reader==="missing") delivery.reader=reader;
      delivery.shape=shape==="basic"||shape==="expanded"||shape==="progress"?shape:undefined;
      delivery.cached=typeof cached==="boolean"?cached:undefined;
    } : undefined;
    let knownNames: string[] = [];
    let profileDown = false;
    if (deps.profile && (!ctx.minor || ctx.guardianConsent)) {
      try {
        knownNames = (await pathwaysFacts(ctx, notice, profileTurn)).filter((f) => /name/i.test(f.key)).map((f) => f.value);
      } catch (err) {
        if (!(err instanceof ChatProfileUnavailableError)) throw err;
        profileDown = true;
      }
    }
    if (profileDown && !crisis) {
      if(delivery) log({...delivery,context:"unavailable"});
      return fail(503, "profile_unavailable");
    }

    // D-177: carry the guest's signed-out chat into this thread. Copy first, mark after: the rows are read, appended (idempotent turn ids), and only then claimed in one
    // updateMany (which also removes their raw text) plus a chat-level marker. A failed copy or mark claims nothing, so the next signed-in turn retries; the reply says
    // `guestChatCarried` only when every step succeeded, or when carrying is deliberately not possible for this student (the rows then lose their text, or are left to
    // their 30-day expiry). The copy is redacted exactly like any stored turn. The whole thing is cut at a deadline, and on a crisis turn it starts after the reply exists.
    if (guestChatId !== undefined) {
      const keyOk = typeof deps.guestClaimKey === "string" && deps.guestClaimKey.length >= MIN_AUDIT_HMAC_KEY_LENGTH;
      const claimedBy = keyOk ? createHmac("sha256", deps.guestClaimKey!).update(`${ctx.tenantId}\u0000${ctx.studentId}`).digest("hex") : "";
      const textKept = thread.textStored && (!ctx.minor || ctx.guardianConsent);
      if (!deps.guestLog) {
        carry.done = true; // nothing is stored anywhere for this id; the widget can forget it
      } else if (!keyOk) {
        // F4: without a usable claim key no guest rows are ever written (the route disables the log), so there is nothing to carry and nothing to claim.
        if (!guestCarryOffLogged) {
          guestCarryOffLogged = true;
          logEvent("guest_chat_carry_over_off");
        }
      } else if (!profileDown) {
        const guestLog = deps.guestLog;
        const run = async (): Promise<"done" | "none" | "idle"> => {
          // F2: begin writes the claim marker first (insert-only) and tokens the unclaimed rows; "none" (no rows for this tenant) and "taken" (another account owns
          // the chat) mean nothing is carried and nothing is flagged.
          const at = nowDate();
          const begun = await guestLog.begin({ chatId: guestChatId, tenant: ctx.tenantId, claimedBy, at });
          // G5/H2: nothing to carry for this student (no rows for this tenant, or another account owns the chat): the reply says so and the widget drops the id.
          if (begun.status !== "owned") return "none";
          try {
          // A student with no stored text (an unconsented minor, a thread without text) copies nothing; the rows still lose their text.
          const rows = textKept ? begun.rows.filter((r) => typeof r.q === "string" && typeof r.a === "string") : [];
          if (rows.length > 0) {
            const redact = (x: string) => redactPii(x, { knownNames }).text;
            await appendGuestTurns(db, {
              studentId: ctx.studentId,
              threadId,
              turns: rows.map((r) => {
                const message = redact(r.a ?? "").slice(0, 8000);
                const sources = SourceSchema.array().safeParse(r.sources ?? []);
                const state = TurnResponseSchema.shape.state.safeParse(r.state);
                return {
                  turnId: `guest-${r.chatId}-${r.seq}`,
                  q: redact(r.q ?? ""),
                  a: message,
                  at: new Date(r.at).toISOString(),
                  response: { state: state.success ? state.data : "ok", message, claims: [], sources: sources.success ? sources.data : [], profileFactsUsed: [] },
                };
              }),
            });
          }
          // G1: finish strips every unclaimed row of the chat, whichever run read it; "carried" only when no row of the chat holds text any more.
          const fin = await guestLog.finish({ chatId: guestChatId, tenant: ctx.tenantId, token: begun.token, claimedBy, at: nowDate() });
          if (fin.remaining > 0) throw new Error("GuestChatTextRemains");
          return "done";
          } catch (err) {
            // G2: a failure after begin (the copy threw, or the fenced write refused because the student is being erased) undoes the claim, so the next turn can retry.
            try {
              await guestLog.abort?.({ chatId: guestChatId, tenant: ctx.tenantId, claimedBy });
            } catch {
              // the marker stays with this student's own value, so a retry resumes
            }
            throw err;
          }
        };
        if (crisis) {
          carry.deferred = run;
        } else {
          const ms = deps.guestCarryDeadlineMs ?? GUEST_CARRY_DEADLINE_MS;
          let timer: NodeJS.Timeout | undefined;
          const timeout = new Promise<"timeout">((resolve) => {
            timer = setTimeout(() => resolve("timeout"), ms);
          });
          const attempt = run().then((ok) => ok, () => "failed" as const);
          const outcome = await Promise.race([attempt, timeout]);
          if (timer) clearTimeout(timer);
          if (outcome === "done") carry.done = true;
          else if (outcome === "none") carry.none = true;
          else if (outcome !== "idle") logEvent(outcome === "timeout" ? "guest_chat_carry_over_timeout" : "guest_chat_carry_over_failed");
        }
      }
    }

    // p1-u8r M2: one stored, flagged, escalated crisis turn per student and thread per window; the rest are answered and write nothing.
    const slotKey = crisis ? sha256(`${ctx.tenantId}\u0000${ctx.studentId}\u0000${threadId}`) : undefined;
    // Cycle 2 item 1: a turn that has no escalate port (textless: unconsented minor or over-long) holds the slot at rank 0, so it never silences
    // a concern or crisis turn that can escalate.
    const consentOk = !ctx.minor || ctx.guardianConsent;
    const slotRank = consentOk && !overlong ? LEVEL_RANK[level] : 0;
    let taken = slotKey !== undefined ? takeCrisisSlot(slotKey, slotRank) : undefined;
    // Cycle 2 item 3: behind an unconfirmed holder a turn waits (bounded) for it. If the holder failed it takes the slot; if the slot is still not
    // confirmed it runs the full path itself without the slot ("loose"). A turn is quiet only behind a holder that really escalated.
    let loose = false;
    if (slotKey !== undefined && taken !== undefined && !taken.holds && !(await awaitHolder(taken.slot))) {
      taken = takeCrisisSlot(slotKey, slotRank);
      if (!taken.holds && !taken.slot.confirmed) loose = true;
    }
    const holdsSlot = taken?.holds === true;
    // w1-chat-privacy (ISS-157): a turn that would write spends the student's window budget (tenant + student, across threads). Past it the turn is
    // quiet: answered with the helpline, nothing written, and a slot it took is given back below.
    // Fix cycles 1-2: the budget is kept per KIND of turn: its write path (full, or textless for an over-long turn or an unconsented minor, where the flag row
    // is the only crisis record) AND its crisis level, so a concern-level turn can never spend what a crisis-level turn needs on any path; the writes per
    // kind, and so in all, stay capped.
    const budgetKey = sha256(`budget\u0000${ctx.tenantId}\u0000${ctx.studentId}\u0000${slotRank === 0 ? "textless" : "full"}\u0000${level}`);
    const overBudget = slotKey !== undefined && (holdsSlot || loose) && !takeCrisisBudget(budgetKey);
    // 28 Dec: the unit this turn spent and the window it belongs to, so a write that failed outright can give it back (see the finally below).
    const budgetUntil = slotKey !== undefined && (holdsSlot || loose) && !overBudget ? crisisBudgets.get(budgetKey)?.until : undefined;
    let turnScope: Redactors | undefined;
    const quiet = (taken !== undefined && !taken.holds && !loose) || overBudget;
    let slotConfirmed = false;
    const runTurn = async (): Promise<ApiResponse> => {
      const persistText = thread.textStored && consentOk && !overlong && !profileDown && !quiet;
      const turnId = clientTurnId ?? randomUUID();

      // Names the student states in this turn are redacted from the model's reply too (p1-u8r A2): a reply that greets "Anita" is stored without her.
      const stated = redactPii(text, { knownNames }).names;
      const allNames = [...knownNames, ...stated];
      const redact = (s: string): string => redactPii(s, { knownNames: allNames }).text;
      const redactors: Redactors = { full: redact, minimal: (s) => redactPii(s, { knownNames: allNames, introductions: false }).text };
      turnScope = redactors;

      // Cycle 1: a retry of a crisis turn that was already completed (same clientTurnId, same redacted text) is replayed even when this retry is
      // quiet, so the graph is not run again and nothing new is written. The stored answer is what the first call returned.
      if (quiet && thread.textStored && clientTurnId !== undefined && consentOk && !overlong && !profileDown) {
        const requestHash = sha256(redact(text));
        const rows = await listChatTurns(db, { studentId: ctx.studentId, threadId });
        const user = rows.find((r) => r.turnId === turnId && r.role === "user");
        const stored = rows.find((r) => r.turnId === turnId && r.role === "assistant");
        if (user?.status === "done" && user.requestHash === requestHash && stored?.response !== undefined) {
          const replay = storedTurnResponse(stored.response);
          if (replay.success) return respond(200, replay.data);
        }
      }

      let leaseToken: string | undefined;
      if (persistText) {
        const redacted = redact(text);
        const claim = await claimChatTurn(
          db,
          { studentId: ctx.studentId, threadId, turnId, text: redacted, requestHash: sha256(redacted + (parsed.success && parsed.data.memoryConfirmation ? "\0" + JSON.stringify(parsed.data.memoryConfirmation) : "")), channel: "text" },
          { now },
        );
        if (claim.kind === "replay") {
          const replay = storedTurnResponse(claim.response);
          if (!replay.success) throw new TypeError("ChatStoredResponseInvalid");
          if (!crisis && !await replayCurrent(who, claim.memorySnapshot)) return respond(409, { error: "memory_changed", retryWithNewTurn: true });
          return respond(200, replay.data);
        }
        if (claim.kind === "in_progress") return fail(409, "turn_in_progress", { "retry-after": "2" });
        leaseToken = claim.leaseToken;
      } else if (!consentOk && !overlong && thread.textStored !== false) {
        await markChatThreadTextNotStored(db, { studentId: ctx.studentId, threadId });
      }

      // p1-lk9 C1 (fail closed): a turn with no guardian consent (a minor without a boolean-true claim, or no age claim) reaches NO provider. The crisis
      // guard already ran on the original text (`level`): a crisis or concern text goes on to the graph, whose crisis node answers with the vetted message
      // and makes no model call (LK4). Every other text gets the fixed consent reply; the graph, the knowledge base and the safety-screen model are not used.
      if (!consentOk && level === "none") return respond(200, TurnResponseSchema.parse({ turnId, state: "ok", message: GUARDIAN_CONSENT_REPLY, claims: [], sources: [], profileFactsUsed: [] }));

      const abandon = async () => {
        if (leaseToken !== undefined) await abandonChatTurn(db, { studentId: ctx.studentId, threadId, turnId, leaseToken }).catch(() => undefined);
      };

      let memoryReply: string | undefined;
      let memoryAsked: MemoryPrompt | undefined;
      if (!crisis && persistText && thread.textStored) {
        const ref = parsed.success ? parsed.data.memoryConfirmation : undefined;
        let prompt: MemoryPrompt | undefined;
        try { prompt = (await currentMemoryPrompt(who, threadId, undefined, ref?.factId))?.prompt; }
        catch (err) {
          if (err instanceof StudentFencedError || err instanceof FencedWriterDeadlineError) { await abandon(); throw err; }
          if (ref) { await abandon(); return fail(503, "memory_unavailable"); }
        }
        if (ref) {
          if (!prompt || ref.factId !== prompt.factId || ref.candidateId !== prompt.candidateId
            || ref.expectedVersion !== prompt.expectedVersion || ref.value !== prompt.value || ref.promptId !== prompt.promptId) {
            await abandon(); return fail(409, "memory_changed");
          }
          const action = confirmationAnswer(text);
          const shown = await shownChoice(who, threadId).catch(() => undefined);
          const lang = shown && shown.items.length > 0 ? shown.lang : typedLang(text);
          // Review 3 Dec (T-SF-6): stress text sent with the card reference is answered by the graph (check-in and helpline), never by a bare re-ask.
          if (!action) { if (!stressSignal(text)) memoryReply = memoryQuestion(prompt, lang); }
          else {
            try {
              if (action === "confirm") {
                const kept = await saveAndReadBack(who, now, prompt, saveUntil());
                memoryReply = kept ? decidedText(kept, action, lang) : notYetText([prompt], lang);
              } else {
                await decideProfileFact(db, { studentId: ctx.studentId, factId: prompt.factId, action,
                  value: prompt.value, candidateId: prompt.candidateId, expectedVersion: prompt.expectedVersion }, { now });
                memoryReply = decidedText(prompt, action, lang);
              }
            } catch (err) { await abandon(); throw err; }
          }
        } else {
          // 22 Dec: a typed yes or no right after the save question decides exactly what it listed. Elsewhere a bare yes gets the waiting question,
          // unless the answer above asked something of its own: then the yes belongs to that.
          const action = confirmationAnswer(text);
          const shown = action ? await shownChoice(who, threadId).catch(() => undefined) : undefined;
          if (action && shown && shown.items.length > 0) {
            let decided: Awaited<ReturnType<typeof decideShown>>;
            try { decided = await decideShown(who, now, shown, action); }
            catch (err) { await abandon(); throw err; }
            if (!decided) { await abandon(); return fail(409, "memory_changed"); }
            memoryReply = decided.message; memoryAsked = decided.asked;
          } else if (action && shown?.off) memoryReply = lineFor(REMEMBER_LINES.off, typedLang(text));
          else if (action && shown?.list) memoryReply = lineFor(REMEMBER_LINES.nothingLeft, shown.lang);
          // A bare no brings no question back: only a yes asks for one.
          else if (action === "confirm" && prompt && !shown?.asksSomethingElse) memoryReply = memoryQuestion(prompt, typedLang(text));
        }
      }

      // Memory availability never controls the deterministic crisis path. A failed
      // context read also leaves ordinary turns memory-free, with learning off.
      let policy:MemoryPolicy={...NO_MEMORY_POLICY};
      let snapshotChanged=false;
      let revision="";
      let memory:Awaited<ReturnType<typeof loadStudentMemoryContext>>|undefined;
      let waitingFacts:{key:string;value:string}[]|undefined;
      let draftLevel:"bachelor"|"master"|undefined;
      // 30 Dec (S-27): the topic this student brought over from PathLynks (closed words, this student's own row), read beside the memory; late or failing = nothing brought.
      const topicRead = !crisis && consentOk && who.signedStudent && deps.persons !== undefined && ctx.tenantId === deps.persons.vidyseaTenantId
        ? noteWithin(keptArrival(db, { studentId: ctx.studentId, now: who.now }), undefined) : undefined;
      if(!crisis){
        try{
          policy=await memoryPolicy(ctx.tenantId);
          revision=await readStudentMemoryRevision(db,ctx.studentId,nowDate());
          if(persistText&&thread.textStored) {
            // Discard redaction preflight metadata. Only the current turn's own read counts.
            emptyVidyseaLists=undefined;
            const liveFacts=policy.longTermEnabled?await pathwaysFacts(ctx, notice, profileTurn):[];
            // 30 Dec (repair): the details waiting for a yes (S-28; S-24 uses a waiting level as the likely level) are read beside the memory load, and given up after 1 s: never a delay or a failure for the turn.
            // 31 Dec (S-24): the level named in the student's newest application sheet, read the same way (1 s, never a failure); only the closed word goes on.
            const draftRead=policy.longTermEnabled?draftLevelWithin(db,ctx.studentId):Promise.resolve(undefined);
            const waitingRead=policy.longTermEnabled?waitingFactsWithin(db,ctx.studentId,nowDate()):Promise.resolve([] as {key:string;value:string}[]);
            try{
              memory=await loadStudentMemoryContext(db,{studentId:ctx.studentId,threadId,turnId,before:now.toISOString(),policy,liveFacts,linkedTag:linkedPermit.get(ctx)});
            }finally{ void waitingRead.catch(()=>undefined); }
            if(policy.longTermEnabled) waitingFacts=await waitingRead;
            if(policy.longTermEnabled) draftLevel=await draftRead;
            if(delivery && policy.longTermEnabled && policy.maxFacts>0){
              delivery.context="ready";
              delivery.arrived=recordPresence(liveFacts);
              delivery.kept=recordPresence(memory.facts);
            }
          }
          const currentPolicy=await memoryPolicy(ctx.tenantId);
          if(JSON.stringify(currentPolicy)!==JSON.stringify(policy)||revision!==await readStudentMemoryRevision(db,ctx.studentId,nowDate())){
            snapshotChanged=true;
            policy={...NO_MEMORY_POLICY};memory=undefined;
            if(delivery) delivery.context="changed";
          }
        }catch(err){
          if(err instanceof StudentFencedError||err instanceof FencedWriterDeadlineError){await abandon();throw err;}
          policy={...NO_MEMORY_POLICY};revision="";memory=undefined;
          if(delivery) delivery.context=err instanceof ChatProfileUnavailableError?"unavailable":"error";
        }
      }
      const snapshot = !crisis && memory !== undefined ? { revision, policy: linkedPermit.get(ctx) ?? JSON.stringify(policy) } : undefined;
      let preferenceRead: Awaited<ReturnType<typeof linkedPreferences>> | undefined;
      const publicationCurrent = async () => crisis || snapshot === undefined ||
        (await replayCurrent(who, snapshot) && (!preferenceRead || await preferenceRead.current(nowDate().getTime()).catch(() => false)));
      const variant: GraphVariant = quiet ? "quiet" : !consentOk || overlong ? "textless" : "full";
      const journeySite = ctx.tenantId === "pathlynks-preprod" || ctx.tenantId === "vidysea-dev";
      const journeyOwner = journeySite && variant === "full" &&
        (who.signedStudent || PREPROD_ASSESSMENT_SUBJECT.test(ctx.studentId)) &&
        consentOk && !crisis && !stressSignal(text);
      const portalOwner = ctx.tenantId === "pathlynks-preprod" && journeyOwner;
      let matchAttempted=false, matchWithdrawn=false;
      let result;
      const carriedTopic = await topicRead;
      const turnStartedMs = nowMs();
      // T-057 r2: the graph run's channel to this deadline. `remainingMs` is real elapsed time (the deadline is a real timer, whatever `nowMs` says).
      const deadlineStartedAt = Date.now();
      // 7 Dec (speed): how long each step took (closed step names, whole ms), kept in the text-free usage row only.
      const stages: Partial<Record<TurnStage, number>> = {};
      const probe: StudentTurnProbe = {
        remainingMs: () => turnDeadlineMs - (Date.now() - deadlineStartedAt),
        stage: (name, ms) => {
          if ((TURN_STAGES as readonly string[]).includes(name) && Number.isFinite(ms)) stages[name] = (stages[name] ?? 0) + Math.max(0, Math.round(ms));
        },
        // 26 Dec: the early line (fixed words, never stored) for a caller that reads a stream; only on a full turn, never beside a crisis or a consent reply.
        ...(onLead && variant === "full" && !crisis ? { onLead } : {}),
      };
      // 22 Dec: a "remember that ..." turn. The detail is read while the answer is written; it is stored only after the answer is back and allowed.
      const factTurn = { tenantId: ctx.tenantId, studentId: ctx.studentId, threadId, turnId };
      const mayLearn = !crisis && deps.extractFacts !== undefined && persistText && leaseToken !== undefined && thread.textStored === true && policy.learningEnabled && memoryReply === undefined && !outcomeTurn;
      const savedDetails = (memory?.facts ?? []).filter((f) => f.source === "student-confirmed" && isEligibleMemoryFact(f.key)).map((f) => ({ key: streamKeyOf(canonicalPreferenceKey(f.key) ?? f.key, f.value), value: f.value }));
      const signedDetails = (memory?.facts ?? []).filter((f) => f.source === "pathlynks" || f.source === "vidysea").map((f) => ({ key: f.key, value: f.value }));
      // 23 Dec: an activity or interest shown in this chat that still waits for its yes can be corrected too.
      const waitingDetails = async () => (await listProfileFacts(db, { studentId: ctx.studentId, limit: 20, pendingIn: threadId, now: nowDate() })).flatMap((f) => {
        const p = listedDetailGroup(f.key) === undefined ? undefined : memoryPromptOf(who, threadId, f);
        return p ? [{ key: canonicalPreferenceKey(p.key) ?? p.key, value: p.value }] : [];
      });
      let knowing: Promise<{ key: string; value: string }[]> | undefined;
      const knownDetails = () => knowing ??= (async () => [...await waitingDetails().catch(() => []), ...savedDetails].slice(0, 20))();
      let hearing: ReturnType<FactExtractor> | undefined;
      const listen = (response?: TurnResponse): ReturnType<FactExtractor> => hearing ??= (async () => {
        const known = await knownDetails();
        const read = () => deps.extractFacts!({ ...factTurn, text, ...(response ? { response } : {}), ...(known.length > 0 ? { known } : {}) });
        const facts = keepSettledCountry(await read(), text, response?.message);
        // 24 Dec (S-29 on a phone): the reader now and then finds nothing in a plain "please remember: I joined the robotics club", so an ask to remember something is read once more (a correction often has nothing to read).
        return facts.length === 0 && keep === "remember" ? keepSettledCountry(await read(), text, response?.message) : facts;
      })();
      const keep = mayLearn && !stressSignal(text) ? keepAsk(text) ?? (readsPlainNote(text, []) ? "remember" as const : undefined) : undefined;
      // 23 Dec: "wrong" can be about anything ("galat stream mein hoon"), so only a message that opens as a correction may change the last saved detail without naming it.
      const correcting = keep === "correct" && opensWithCorrection(text);
      if (mayLearn && !stressSignal(text)) probe.onRemember = () => { listen().catch(() => undefined); };
      // 23 Dec: "remember that ..." and "correction: ..." in plain words are read at once, beside the understanding of the message and not after it.
      if (keep) probe.onRemember!();
      // 31 Dec (S-29): nothing is left for the AI to understand in a plain "please remember ..." or "it is X, not Y"; a slow one held the Save question back until the wait was over.
      const plainNote = keep !== undefined && readsPlainNote(text, await knownDetails());
      const meter: UsageMeter = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
      try {
        // Never change the shared tenant graph to encode a single request's authorisation.
        const sharedGraph = graphDepsFor(ctx.tenantId, db, variant);
        const turnGraph = journeySite && !journeyOwner
          ? { ...sharedGraph, blockPortalJourney: true }
          : sharedGraph;
        const runGraph = () =>
          memoryUseScope.run(async use=>{
            if (use!=="match") return snapshot!==undefined && await replayCurrent(who,snapshot);
            matchAttempted=true;
            if (!portalOwner || !persistText || leaseToken===undefined) return false;
            if (snapshotChanged) matchWithdrawn=true;
            if (!snapshot || matchWithdrawn) return false;
            if (!await replayCurrent(who,snapshot) || !(await getChatThread(db,{studentId:ctx.studentId,threadId}))?.textStored) {
              matchWithdrawn=true;
              return false;
            }
            await assertStudentNotFenced(db,ctx.studentId);
            return true;
          },()=>redactionScope.run(redactors, () =>
            groundingThread.run(`${ctx.tenantId}|${ctx.studentId}|${threadId}`, () =>
              runStudentTurn(turnGraph, {
                mode: "authenticated",
                auth: { role: "student", studentId: ctx.studentId, tenantId: ctx.tenantId },
                threadId,
                turnId,
                text,
                ...(memory?{memory}:{}),
                ...(waitingFacts&&waitingFacts.length>0?{waitingFacts}:{}),
                ...(draftLevel!==undefined?{draftLevel}:{}),
                ...(carriedTopic !== undefined ? { carriedTopic } : {}),
                ...(plainNote ? { plainNote: true as const } : {}),
                // Side by side runs on the two test sites only, as on the guest route.
                ...(journeySite && turnPage ? { page: turnPage } : {}),
                ...(journeySite && parsed.success && parsed.data.outcome === true ? { outcome: true as const } : {}),
                ...(journeyOwner && snapshot && delivery?.context==="ready" && emptyVidyseaLists
                  ? {emptyVidyseaLists} : {}),
                ...(parsed.success && parsed.data.quest ? { quest: parsed.data.quest } : thread.quest ? {quest:thread.quest} : {}),
              }, probe),
            ),
          ));
        // T-057: one overall deadline around the graph (never the crisis path, which is deterministic and makes no model call).
        const runGraphDeadline = async (): Promise<Awaited<ReturnType<typeof runGraph>>> => {
          if (crisis) return runGraph();
          let timer: ReturnType<typeof setTimeout> | undefined;
          const inner = runGraph();
          inner.catch(() => undefined);
          try {
            return await Promise.race([
              inner,
              new Promise<Awaited<ReturnType<typeof runGraph>>>((resolve) => {
                timer = setTimeout(() => {
                  // Text-free: only the budget, never the student's words.
                  logEvent("turn_deadline_hit", { deadlineMs: turnDeadlineMs });
                  const apology = {
                    response: TurnResponseSchema.parse({ turnId, state: "ok", message: providerApologyFor(text), claims: [], sources: [], profileFactsUsed: [] }),
                    selectedTool: "search_kb" as const,
                    retryable: true,
                    claimSourceKinds: [],
                  };
                  // T-057 r2: the model safety screen is honoured at the deadline. A "possible" verdict (or an unanswered screen) is the same crisis
                  // reply `finish` would have given, never "try again". It runs in this turn's redaction scope so the escalation is redacted and counted.
                  void (async () => {
                    try {
                      const crisis = probe.deadlineReply ? await redactionScope.run(redactors, () => probe.deadlineReply!()) : undefined;
                      resolve(crisis ?? apology);
                    } catch {
                      resolve(apology);
                    }
                  })();
                }, turnDeadlineMs);
              }),
            ]);
          } finally {
            if (timer) clearTimeout(timer);
          }
        };
        result = memoryReply !== undefined
          ? { response: TurnResponseSchema.parse({ turnId, state: "ok", message: memoryReply, claims: [], sources: [], profileFactsUsed: [] }), retryable: false }
          : deps.usage ? await deps.usage.scope((m) => runGraphDeadline().finally(() => Object.assign(meter, m))) : await runGraphDeadline();
      } catch (err) {
        await abandon();
        if (err instanceof StudentInputInvalidError) return fail(400, "invalid_request");
        throw err;
      }

      // The parallel safety screen can supersede a match even after the
      // initial guard. Its escalation already ran. Preserve only vetted text.
      const matchHelpline:TurnResponse|undefined = matchAttempted && result.response.state==="escalated"
        ? {turnId,state:"escalated",claims:[],sources:[],profileFactsUsed:[],
           message:Object.values(CRISIS_MESSAGES).find(entry=>entry.student===result.response.message)?.student ?? CRISIS_MESSAGES.en.student}
        : undefined;
      if (matchWithdrawn) {
        await abandon();
        return matchHelpline ? respond(200,matchHelpline) : fail(409,"memory_changed");
      }
      // The signed output schema allows tables. A response (even a malformed
      // legacy payload) cannot supply one, including on early returns.
      const { liveTable: _untrustedTable, ...incoming } = result.response;
      const live = TurnResponseSchema.safeParse(matchHelpline ?? { ...incoming, turnId });
      if (!live.success) {
        await abandon();
        throw new TypeError("ChatResponseInvalid");
      }
      // Keep transient UI hints outside storage, fact extraction and all early returns.
      const { assessmentCheck, matchCheck, activityCheck, shortlistCheck: _untrusted, liveRecord: _record, ui, ...answer } = live.data;
      // Detached extraction, storage and early returns must never see a switch.
      const switchCard = ui?.[0].createSurface.surfaceId === "vc_switch" ? SwitchCardSurfaceSchema.parse(ui) : undefined;
      let response: TurnResponse = ui && !switchCard ? { ...answer, ui } : answer;
      // Only the trusted engine result can designate a fresh personal reply.
      // A response field, model text, or a matching link cannot grant access.
      const portalResult = journeySite && "livePortalResult" in result ? result.livePortalResult : undefined;
      let liveRecord: TurnResponse['liveRecord'] = response.state === "ok" ? portalResult : undefined;
      const liveRanking = "liveCareerRanking" in result && result.liveCareerRanking === true;
      // Ordinary career matches have no table. Never fall through to saved
      // text or extraction if the engine lost the live/public distinction.
      if (ctx.tenantId === "pathlynks-preprod" && result.selectedTool === "pathlynks_career_fit" &&
          (!("liveCareerRanking" in result) || typeof result.liveCareerRanking !== "boolean")) {
        await abandon();
        return NOT_FOUND();
      }
      const recordRows = "recordRows" in result ? result.recordRows : undefined;
      const listKind = portalOwner && liveRanking && !portalResult && result.selectedTool === "pathlynks_career_fit" ? "categories"
        : ctx.tenantId === "vidysea-dev" && !liveRanking && portalResult === "shortlist" &&
          result.selectedTool === "vidysea_shortlisted_programmes" ? "shortlist" : undefined;
      // Reject a lost or conflicting privacy marker before retry, storage or
      // extraction. The message itself carries the same private values as the rows.
      if (liveRanking || portalResult === "shortlist" || recordRows !== undefined) {
        if (!listKind || !journeyOwner || !persistText || leaseToken === undefined || !snapshot ||
            response.state !== "ok" || result.retryable || response.hostAction || response.signInSuggested ||
            switchCard || assessmentCheck || matchCheck || activityCheck || _untrusted ||
            (recordRows !== undefined && recordRows?.kind !== listKind)) {
          await abandon();
          return NOT_FOUND();
        }
      } else if (liveRecord) {
        const destination=switchCard?.[1].updateComponents.components[3].action.event.context.destination;
        const authorized = journeyOwner && persistText && leaseToken!==undefined && snapshot!==undefined &&
          !response.hostAction && !activityCheck && (!assessmentCheck || liveRecord==="assessment") && !matchCheck && !result.retryable &&
          ((liveRecord==="vidysea_list" && site==="vidysea-dev" && !switchCard &&
             ["vidysea_applications","vidysea_visa","vidysea_favourites","vidysea_saved_scholarships","vidysea_journey_maps","vidysea_progress",
              "navigate_steps"].includes(result.selectedTool ?? "")) || // 29 Dec: navigate_steps = the own test scores with their page button
           (liveRecord==="assessment" && portalOwner && !switchCard &&
             // 29 Dec: navigate_steps = "which assessments are left", from the signed count with the button to the page.
             (result.selectedTool==="pathlynks_assessment" || result.selectedTool==="pathlynks_report" || result.selectedTool==="navigate_steps")) ||
           (liveRecord==="activity" && portalOwner && !switchCard && result.selectedTool==="pathlynks_year_plan" &&
             memory?.facts.some(f=>f.source==="pathlynks" && f.key==="quest_next_step")) ||
           // 28 Dec (unit next): the month plan of a PathLynks student (counts, saved careers, the ready activity) is kept as a receipt too.
           (liveRecord==="activity" && portalOwner && !switchCard && result.selectedTool==="navigate_steps") ||
           (liveRecord==="linked" && who.signedStudent && who.other && snapshot.policy.startsWith("linked-v1:") &&
             result.selectedTool==="navigate_steps" && (portalOwner
               ? who.other.tenantId==="vidysea-dev" && (destination==="vy_shortlist" || destination==="vy_journey")
               : who.other.tenantId==="pathlynks-preprod" && destination==="pl_assessments")));
        if (!authorized) { await abandon(); return NOT_FOUND(); }
      }
      // A fixed, screened graph request only. A response from a model, a guest,
      // or a thread that cannot persist a neutral receipt never grants this.
      const accountStatus = "accountReadStatus" in result && result.accountReadStatus === true &&
        result.selectedTool === "profile_view" && journeyOwner && persistText && leaseToken !== undefined &&
        response.state === "ok" && !result.retryable && !liveRecord && !ui && !response.hostAction &&
        !assessmentCheck && !matchCheck && !activityCheck ? delivery : undefined;
      // A signed, freshly re-checked pairing is required even when a server key
      // can drive the local portal. Read after graph safety, never into the prompt.
      if ("preferenceKeys" in result && result.preferenceKeys && result.selectedTool==="profile_view" &&
          response.state==="ok" && !result.retryable && !liveRecord && !ui && !response.hostAction &&
          journeyOwner && persistText && leaseToken!==undefined && snapshot && who.signedStudent && who.other &&
          who.other.tenantId === (portalOwner ? "vidysea-dev" : "pathlynks-preprod")) {
        try {
          const permit = await currentLinkPermit(ctx,policy);
          if (permit && (!snapshot.policy.startsWith("linked-v1:") || snapshot.policy===permit.tag)) {
            preferenceRead = await linkedPreferences(result.preferenceKeys, {studentId:ctx.studentId,tenantId:ctx.tenantId,db},
              {...who.other,db:deps.dbForTenant(who.other.tenantId)}, permit.cap, nowDate().getTime(), isEligibleMemoryFact, knownNames);
            snapshot.policy = permit.tag;
            response = TurnResponseSchema.parse({...response,message:preferenceRead.message});
            liveRecord = "linked";
          }
        } catch (error) {
          await abandon();
          if (error instanceof StudentFencedError || error instanceof FencedWriterDeadlineError) throw error;
          return fail(409,"memory_changed");
        }
      }
      // Confirmed local facts can change too. A fresh answer is visible to the
      // owner only. Neither retries nor saved replies can replay these values.
      if (!liveRecord && "preferenceKeys" in result && result.preferenceKeys && result.selectedTool==="profile_view" &&
          journeySite && response.state==="ok" && !result.retryable && !ui && !response.hostAction) {
        if (!journeyOwner || !persistText || leaseToken===undefined || !snapshot) {
          await abandon();
          return NOT_FOUND();
        }
        liveRecord="preference";
      }
      // A12: the provider chain failed. The apology is shown, nothing is kept and nothing is counted, so the retry runs again.
      if (result.retryable) {
        await abandon();
        // 28 Dec: the failed turn is counted too (text-free, outcome "failed"); a write failure never reaches the reply.
        if (deps.usage) {
          await deps.usage
            .record({ siteId: ctx.tenantId, studentId: ctx.studentId, mode: "chat", latencyMs: Math.max(0, nowMs() - turnStartedMs), answered: false, conversationId: threadId, fields: usageFieldsOf({ ...(result.selectedTool === undefined ? {} : { selectedTool: result.selectedTool }), state: response.state, retryable: true, signedIn: true }) }, meter)
            .catch(() => logEvent("chat_usage_write_failed"));
        }
        if (snapshot?.policy.startsWith("linked-v1:") && !await publicationCurrent())
          return respond(409,{error:"memory_changed",retryWithNewTurn:true});
        return respond(200, response);
      }
      // M2: a crisis turn past its window's budget is answered with the helpline and stores no text. One whose flag or escalation write failed gives its slot back.
      // Cycle 2: a turn is quiet only behind a confirmed holder (one that really escalated), whose flag already covers the window.
      if (quiet) return respond(200, response);
      // Cycle 2 item 1: only a turn whose escalate port was really called and succeeded (and whose flag was written) confirms the slot.
      if (holdsSlot && variant === "full" && redactors.escalated === true && !result.flagWriteFailed) {
        slotConfirmed = true;
        taken!.slot.confirmed = true;
        taken!.slot.settle(true);
      }

      // p1-u6w: the graph only names the tool; the API layer ranks (graph.ts `executedBy: "api"`). Authenticated routes only, so this is never anonymous.
      // A turn that stores no text (an unconsented minor, an over-long message) never reaches the option port; a turn with no student text cannot pick rank_options.
      if (result.selectedTool === "rank_options" && persistText && thread.textStored && memory !== undefined) response = await withRanking(who, response, profileTurn);

      // 22 Dec (freeze list row 1): the student asked to keep a detail, so this same answer says what was noted and asks before saving it.
      const mayNote = !matchHelpline && !accountStatus && !crisis && !stressSignal(text) && (response.state === "ok" || response.state === "no_sourced_answer");
      let rememberAsk = mayNote ? result.rememberAsk : undefined;
      // Beside a live record the note waits until the record's own checks are done: they compare the answer, its receipt and its table word for word.
      const besideLive = liveRanking || liveRecord !== undefined;
      // 23 Dec: a plain correction of a saved detail shows its old and new value in this answer even when the decide step did not call it one.
      // Only a message that names that detail or opens as a correction is worth the wait; "samajh nahi, aap batao" is read after its answer like any other.
      const correction = mayNote && !rememberAsk && !besideLive && (keep === "correct" || keep === "not_that") && savedDetails.length > 0 && (opensWithCorrection(text) || namesSaved(text, savedDetails));
      let liveNote: string | undefined;
      if (rememberAsk || correction) {
        let heard: Heard | "late" | "failed" | "off" = "off";
        if (mayLearn && policy.longTermEnabled && policy.maxFacts > 0) {
          const work = proposeFacts(db, now, () => listen(), factTurn, revision, redact, correcting, signedDetails);
          let timer: ReturnType<typeof setTimeout> | undefined;
          const limit = deps.rememberWaitMs ?? REMEMBER_WAIT_MS;
          const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), Math.max(0, Math.min(Math.max(limit - (Date.now() - deadlineStartedAt), limit / 4), probe.remainingMs!()))); });
          heard = await Promise.race([work, late]).catch((err) => { logProposeFailure(err); return "failed" as const; }).finally(() => clearTimeout(timer));
          if (heard === "late") void work.catch(logProposeFailure).catch(() => undefined);
        }
        if (!rememberAsk && typeof heard !== "string" && heard.rows.some((f) => f.status === "confirmed" && f.pendingChange?.turnId === turnId)) rememberAsk = "also";
        // 24 Dec (S-29): "it is the coding club, not the robotics club" with the coding club saved: the whole answer is that it is saved, not a model's talk about clubs.
        if (typeof heard !== "string" && heard.rows.length > 0 && heard.rows.every((f) => f.status === "confirmed" && f.pendingChange === undefined) && correctsNothing(text, [...await waitingDetails().catch(() => []), ...savedDetails])) {
          rememberAsk = "reply";
          response = TurnResponseSchema.parse({ ...response, ui: undefined, sources: [] });
        }
        // The answer's own "I haven't saved anything yet" gives way to the note, which says what is waiting and what is saved.
        const answer = withoutSaveOffer(response.message ?? "");
        const asks = besideLive || asksOfItsOwn(answer) || JSON.stringify(response.ui ?? []).includes('"component":"Chips"');
        const note = !rememberAsk ? "" : rememberText(who, threadId, turnId, heard, result.replyLang ?? typedLang(text), (rememberAsk === "also" && answer !== "") || besideLive ? { message: answer, asks } : undefined);
        const message = note === "" ? response.message : rememberAsk === "reply" ? note : [answer, note].filter(Boolean).join(NL2);
        if (besideLive) liveNote = note.replace(/^- /gmu, "• "); // the widget's table takes no second "- " list below its rows
        else if (message !== undefined && message.length <= 8000) response = TurnResponseSchema.parse({ ...response, message });
      }

      // Row 23: a turn about the student's own application draft. The engine only said what was asked; the sheet is opened or saved here. A line with the student's own name (from the
      // profile, or stated in this message) is left out and the reply says which line. No memory question is added below: the reply holds its own one question.
      const draftAsk = !matchHelpline && !accountStatus && !crisis && !liveRecord && !stressSignal(text) && response.state === "ok" && "draftAsk" in result ? result.draftAsk : undefined;
      if (draftAsk) {
        const keeps = persistText && thread.textStored === true && leaseToken !== undefined && policy.longTermEnabled && policy.maxFacts > 0;
        const before = [...(memory?.messages ?? [])].reverse().find((m) => m.role === "assistant")?.text ?? "";
        try {
          const own = [...knownNames, ...statedNames(text)];
          const barred = (v: DraftAsk["values"][number]): boolean => v.how !== "remove" && DRAFT_KEYS.some((k) => k === v.key && draftValueProblem(k, v.value, own) !== undefined);
          const refused = [...(draftAsk.refused ?? []), ...draftAsk.values.filter(barred).map((v) => v.key)];
          const { message, draftId, form, choices } = await draftReply(who, { ...draftAsk, values: draftAsk.values.filter((v) => !barred(v)), refused }, keeps, text, before, undefined, chatDraftTitle(memory?.messages ?? []), signedClassOf(memory?.facts ?? []), classOfferShown(memory?.messages ?? [], signedClassOf(memory?.facts ?? [])),
            (memory?.messages ?? []).some((m) => m.role === "assistant" && FACT_LANGS.some((l) => m.text.includes(lineFor(DRAFT_LINES.startNext, l)))));
          const choiceUi = choices ? chipsOnlyUi(choices) : undefined;
          response = TurnResponseSchema.parse({ ...response, ...(choiceUi ? { ui: choiceUi } : {}), message, ...(keeps ? { applicationDraft: draftId === undefined ? {} : { draftId, ...(form ? { form: "uts" as const } : {}) } } : {}) });
        } catch (err) { await abandon(); throw err; }
      }

      // 3 Dec retest (T-SF-6): a stress turn carries no memory question or confirmation card; the pending change waits for the next ordinary answer.
      // 22 Dec: the same for a turn the safety screen (not the word list) read as distress: a helpline is never followed by "should I remember".
      const distressReply = response.state === "escalated" || response.state === "concern";
      if (distressReply && !crisis) await dropNote();
      if (!matchHelpline && !accountStatus && !draftAsk && (!liveRecord || rememberAsk) && !crisis && !distressReply && !stressSignal(text) && persistText && thread.textStored && memory !== undefined) {
        const waiting = await currentMemoryPrompt(who, threadId, turnId, memoryAsked?.factId);
        if (waiting) {
          const { prompt, heardIn } = waiting;
          const question = memoryQuestion(prompt, result.replyLang ?? typedLang(text));
          // In any of the three languages, and as a line of a longer save question.
          const askedIn = (text: string): boolean => FACT_LANGS.some((lang) => text.includes(memoryQuestion(prompt, lang)) || text.split("\n").includes(`- ${memoryLine(prompt, lang)}`));
          // vidysea-cb (1 Dec): the question was appended to every answer. It is written into the answer once per pending change per thread
          // (promptId names the student, thread, fact, candidate and version); later answers carry only the structured memoryConfirmation for the card.
          // A failed history read asks again (the old behaviour), never hides a new prompt.
          // Review B: "asked" means an earlier answer really carried the question text (an over-long answer dropped it), not just the prompt id.
          const asked = memoryReply === undefined && response.message !== undefined && (await listChatTurns(db, { studentId: ctx.studentId, threadId }).catch(() => []))
            .some((t) => {
              const r = t.response as { message?: unknown; memoryConfirmation?: { promptId?: unknown } } | undefined;
              return t.role === "assistant" && typeof r?.message === "string" && askedIn(r.message) && (r.memoryConfirmation?.promptId === prompt.promptId || t.turnId === heardIn);
            });
          // 15 Dec (reply shape): an answer that already ends by asking the student something ("... Tell me yes and I will start." too, 23 Dec), or carries
          // option chips, gets no second question written in; the card (memoryConfirmation) still shows. Not written means not "asked", so a later plain answer carries it once.
          // 29 Dec (S-24): "in one line" gets one sentence and no second question; the card still shows.
          const hasQuestion = asksOfItsOwn(response.message ?? "") || asksOneLine(text);
          const hasChips = response.message !== undefined && JSON.stringify(response.ui ?? []).includes('"component":"Chips"');
          // 24 Dec (S-28): "what was my budget?" is answered with what is saved; another waiting detail is left to its card.
          const recalled = result.selectedTool === "profile_view" && response.message !== undefined;
          const message = memoryReply !== undefined || rememberAsk ? response.message ?? question
            : asked || hasQuestion || hasChips || recalled ? response.message! : [response.message, question].filter(Boolean).join(NL2);
          response = TurnResponseSchema.parse({ ...response, ...(message.length <= 8000 ? { message } : {}), memoryConfirmation: prompt });
        }
      }

      if (!await publicationCurrent()) { await abandon(); return matchHelpline ? respond(200,matchHelpline) : fail(409, "memory_changed"); }

      let startAfterReply: (() => void) | undefined;
      let storedResponse: TurnResponse | undefined;
      if (leaseToken !== undefined) {
        // Unit C1 review: the cards (ui) are not stored. They are rebuilt from the catalog on a live turn, and a stored copy would make a later
        // tightening of the card schema fail the replay of old turns. 5 Dec: the page action is not stored either; it runs on the live reply only.
        // Preserve the redacted student question for routing. A replay and
        // subsequent context receive only this neutral instruction, never rows.
        if (liveRanking || liveRecord || accountStatus) {
          storedResponse = TurnResponseSchema.parse({
            turnId, state:"ok", message:liveRanking ? CAREER_RECEIPT
              : "Your portal records are checked live. Ask again to see the current result.",
            claims:[], sources:[], profileFactsUsed:[],
          });
        } else {
          const { ui: _ui, hostAction: _hostAction, applicationDraft: _applicationDraft, ...storable } = response;
          storedResponse = TurnResponseSchema.parse({
            ...storable,
            ...(response.message !== undefined ? { message: redact(response.message) } : {}),
            claims: response.claims.map((c) => ({ ...c, text: redact(c.text) })),
            ...(response.profileFactsUsed !== undefined ? { profileFactsUsed: response.profileFactsUsed.map((f) => ({ ...f, value: redact(f.value) })) } : {}),
          });
        }
        if (!matchHelpline && !accountStatus && !liveRanking && !liveRecord && !switchCard && !activityCheck && !distressReply && mayLearn && !rememberAsk && !correction) {
          const answered = response;
          startAfterReply = () => proposeFactsDetached(db, now, () => listen(answered), factTurn, revision, redact, correcting, signedDetails);
        }
      }

      // The concern flag is a safety record keyed by (thread, turn): idempotent on a retry, so it is written before publication, never after.
      if (response.state === "concern") await recordStudentFlag(db, { studentId: ctx.studentId, threadId, turnId, kind: "concern" }, { now });
      if (!await publicationCurrent()) { await abandon(); return matchHelpline ? respond(200,matchHelpline) : fail(409, "memory_changed"); }
      if (persistText && leaseToken !== undefined) {
        const stored = storedResponse!;
        try {
          await completeChatTurn(db, { studentId: ctx.studentId, threadId, turnId, leaseToken, channel: "text", assistantText: stored.message ?? "", response: stored as Record<string, unknown>, ...(snapshot ? { memorySnapshot: snapshot } : {}) }, { now, validatePublication: publicationCurrent });
        } catch (err) {
          // S13 fix A1: a crisis turn ALWAYS returns its helpline. A partner policy change (or a taken-over lease) between stage and release makes the
          // store refuse to publish the pair, but the escalation has already fired and the student must not be left without the helpline. The pair is
          // withdrawn (completeChatTurn abandoned it; abandon() is idempotent) and the vetted reply goes out. Text-free log: the reason only.
          // Guardian consent withdrawn mid-turn (the thread became no-text, ChatThreadTextNotStored) is the same case: the pair is withdrawn so NO text is
          // stored (completeChatTurn deleted the staged rows), the escalation is kept, and the helpline still goes out.
          const reason = err instanceof ChatTurnLeaseLostError ? "lease_lost"
            : err instanceof TypeError && err.message === "ChatTurnMemoryChanged" ? "memory_changed"
            : err instanceof TypeError && err.message === "ChatThreadTextNotStored" ? "text_not_stored"
            : undefined;
          if ((!crisis && !matchHelpline) || reason === undefined) throw err;
          logEvent("chat_crisis_publish_withdrawn", { error: reason });
          await abandon();
          if (matchHelpline) return respond(200,matchHelpline);
        }
      }
      // Stored answers are released by completeChatTurn's final durable CAS.
      // No later freshness read may turn a committed answer into a refused one.
      if (!(persistText && leaseToken !== undefined) && !await publicationCurrent()) return fail(409, "memory_changed");

      // 30 Dec (S-27): the site's own "Explore Further Studies on Vidysea" button takes the topic of the talk along too. The same note as the switch card's
      // (closed words only), left beside the writes below for at most 1 s; a failed or late write only means no code. The card leaves its own note further down.
      let topicLeft: Promise<string | undefined> | undefined;
      if ("talkAlong" in result && result.talkAlong !== undefined && portalOwner && !switchCard && deps.persons && (who.signedStudent || deps.persons.proxyTenants?.includes(ctx.tenantId))) {
        const noteDb = deps.dbForTenant(ctx.tenantId), along = result.talkAlong, code = randomBytes(24).toString("base64url");
        topicLeft = noteWithin(along === null ? dropArrival(noteDb, { studentId: ctx.studentId, pressOnly: true }).then(() => undefined)
          : leaveArrival(noteDb, { studentId: ctx.studentId, ...along, pressOnly: true, code, now: who.now }).then((left) => left ? code : undefined), undefined);
      }

      // S13 fix A3: counting happens only for a turn that is being delivered, after the release CAS. A 409 memory_changed or a lost lease counted nothing, so
      // the retry counts once; a replay never reaches this point and counts zero. A write failure here is logged text-free and never refuses a committed
      // answer (an erasure fence still propagates: the student's data is gone).
      try {
        await recordStudentUsage(db, { studentId: ctx.studentId, textTurns: 1 }, { now });
        // vc-admin-control VA17: one text-free usage row per completed turn. The sink gets the verified student id (it HMACs it) and nothing the student wrote.
        if (deps.usage) {
          const guardrail = response.state === "escalated" ? "crisis" : response.state === "concern" ? "concern" : undefined;
          await deps.usage
            .record({ siteId: ctx.tenantId, studentId: ctx.studentId, mode: "chat", latencyMs: Math.max(0, nowMs() - turnStartedMs), answered: response.state === "ok", conversationId: threadId, fields: usageFieldsOf({ ...(result.selectedTool === undefined ? {} : { selectedTool: result.selectedTool }), ...(response.hostAction ? { hostActionUrl: response.hostAction.url } : {}), state: response.state, signedIn: true, recordArrived: result.recordRead === true }), ...(guardrail ? { guardrail } : {}), ...(Object.keys(stages).length > 0 ? { stages: { ...stages } } : {}) }, meter)
            .catch(() => logEvent("chat_usage_write_failed"));
        }
        if (redactors.gapPending === true) await incrementGapCount(db, { kind: "no_sourced_answer" }, { now: nowDate() }).catch(() => logEvent("chat_write_failed", { write: "gap" }));
        if (response.claims.some((c) => c.status === "unverified")) await incrementGapCount(db, { kind: "unverified_claim" }, { now });
      } catch (err) {
        if (err instanceof StudentFencedError || err instanceof FencedWriterDeadlineError) throw err;
        logEvent("chat_usage_write_failed");
      }
      // Hosted PathLynks authenticates a server key and supplies its verified session subject.
      // This exception is only for the live UI prompt. Person linking still requires a student JWT.
      const controls = [assessmentCheck, matchCheck, activityCheck, switchCard].filter(Boolean);
      if (journeyOwner && ctx.tenantId==="vidysea-dev" && result.selectedTool==="vidysea_shortlisted_programmes" &&
          response.state==="ok" && !response.hostAction && !controls.length && !_untrusted &&
          !memory?.facts.some(f=>f.source==="vidysea" && f.key==="shortlist") && missingDevShortlist(response)) {
        response = { ...response, shortlistCheck:"visible" };
      }
      // The address the page opens (and the note's path) holds the student's own search words; a name this chat knows (profile or stated) is never in
      // them. The reply that repeats those words gets the closed-list label in their place.
      {
        const opened = response.hostAction ? { url: response.hostAction.url, label: response.hostAction.label } : "arrivalSearch" in result && result.arrivalSearch ? { url: result.arrivalSearch.path, label: result.arrivalSearch.label } : undefined;
        const nameWords = opened ? nameInSearch(opened.url, redact, allNames) : undefined;
        if (opened && nameWords !== undefined) {
          // The label of the opened page is the student's own words too, and the address may hold a country behind them that the reply does not repeat.
          const said = "searchSaid" in result ? result.searchSaid : undefined;
          const plain = said?.plain ?? opened.label;
          const swaps = [...new Set([nameWords, said?.shown ?? nameWords, said ? opened.label : nameWords])].filter((x) => x !== "" && x !== plain).sort((a, b) => b.length - a.length);
          try { response = JSON.parse(swaps.reduce((json, x) => json.split(JSON.stringify(x).slice(1, -1)).join(plain), JSON.stringify(response))) as typeof response; } catch { /* the address below is still cleaned */ }
          if (response.hostAction) response = { ...response, hostAction: { ...response.hostAction, url: searchQueryAs(response.hostAction.url, plain), label: plain } };
        }
      }
      if (journeyOwner && response.state === "ok" && !response.hostAction && controls.length === 1) {
        if (switchCard && result.selectedTool === "navigate_steps") {
          // The closed schema excludes all URLs and arbitrary commands. The
          // current host may only offer a handoff to the opposite portal.
          const destination = switchCard[1].updateComponents.components[3].action.event.context.destination;
          if (destination.startsWith(portalOwner ? "vy_" : "pl_")) {
            response = { ...response, ui: switchCard };
            // G6 part 2B: only the trusted engine field. A plain "take me to Vidysea" carries the topic of the talk (`talk`): offered there, never opened by itself.
            const search = "arrivalSearch" in result && (destination === "vy_search" || result.arrivalSearch?.talk) ? result.arrivalSearch : undefined;
            // The note sits in the SENDER's own tenant database under the sender's id (no link is needed to leave it: the account linked when it is
            // read gets it). A signed student, or a hosted PathLynks session of a proxy tenant (the server key names the student), may leave one.
            if (destination.startsWith("vy_") && portalOwner && deps.persons && (who.signedStudent || deps.persons.proxyTenants?.includes(ctx.tenantId))) {
              const noteDb = deps.dbForTenant(ctx.tenantId);
              // The code goes out with this one reply only: the page keeps it when the student presses, and the browser hands it in on Vidysea.
              const code = randomBytes(24).toString("base64url");
              let left = false;
              if (search) {
                // The words of the note are the student's own only when the thread keeps text; a name this chat knows is never in them.
                const path = persistText ? searchPathWithoutName(search.path, search.label, redact, allNames) : searchQueryAs(search.path, search.label);
                left = await leaveArrival(noteDb, { studentId: ctx.studentId, label: search.label, path, ...(search.talk ? { talk: true as const } : {}), code, now: who.now }).catch(() => { logEvent("chat_arrival_failed"); return false; });
              }
              if (left) response = { ...response, switchCode: code };
              // A card with nothing of its own (or whose note was refused) must not leave an older search to be armed by this press.
              else await dropArrival(noteDb, { studentId: ctx.studentId }).catch(() => logEvent("chat_arrival_failed"));
            }
          }
        } else if (portalOwner) {
          if (activityCheck && result.selectedTool === "pathlynks_year_plan") response = { ...response, activityCheck };
          else if (matchCheck && result.selectedTool === "pathlynks_career_fit") response = { ...response, matchCheck };
          else if (assessmentCheck && (result.selectedTool === "pathlynks_assessment" || result.selectedTool === "pathlynks_report"))
            response = { ...response, assessmentCheck };
        }
      }
      // Only a neutral receipt was committed. Recheck before disclosing the
      // live value as partner withdrawal can race with usage accounting.
      if (preferenceRead) {
        if (!await publicationCurrent()) return fail(409,"memory_changed");
        // Partner validation awaits remote policy and source reads. A revocation
        // while they run must invalidate the initial local snapshot as well.
        const mine = await memoryPolicy(ctx.tenantId);
        const paired = await readPairing(ctx);
        if (JSON.stringify(mine) !== JSON.stringify(policy) || !paired || !who.other ||
            subjectKey(paired) !== subjectKey(who.other) ||
            !(await getChatThread(db,{studentId:ctx.studentId,threadId}))?.textStored ||
            revision !== await readStudentMemoryRevision(db,ctx.studentId,nowDate())) return fail(409,"memory_changed");
        await assertStudentNotFenced(db,ctx.studentId);
      }
      if (accountStatus) response={...response,message:accountReadSummary(accountStatus)};
      if (liveRecord) response={...response,liveRecord};
      if (listKind || liveRecord==="vidysea_list") {
        // The neutral receipt contains no names. Recheck the owner and consent
        // after usage accounting, even for a text-only or incomplete result.
        if (!await publicationCurrent() || !(await getChatThread(db, { studentId: ctx.studentId, threadId }))?.textStored)
          return fail(409, "memory_changed");
        if (listKind==="categories") await assertStudentNotFenced(db,ctx.studentId);
        if (listKind && recordRows && !response.shortlistCheck) {
          const liveTable = matchingRecordRows(recordRows, listKind, response.message);
          if (liveTable) response = { ...response, liveTable };
        }
      }
      if (liveNote && response.message !== undefined && response.message.length + liveNote.length < 7990) response = { ...response, message: response.message + NL2 + liveNote };
      const topicCode = await topicLeft;
      if (topicCode !== undefined) response = { ...response, switchCode: topicCode };
      if(delivery && journeyOwner && (response.state==="ok" || response.state==="no_sourced_answer")) {
        if(delivery.context!=="ready") { delete delivery.arrived; delete delivery.kept; }
        delivery.tool=result.selectedTool && DELIVERY_TOOLS.has(result.selectedTool)?result.selectedTool:"other";
        log(delivery);
      }
      const reply = respond(200, response);
      startAfterReply?.();
      return reply;
    };
    try {
      return await runTurn();
    } finally {
      // 28 Dec: the escalate port threw and no escalation went through: the write budget unit is given back. A success, or a write still in flight, stays spent.
      if (budgetUntil !== undefined && turnScope?.escalateFailed === true && turnScope.escalated !== true) refundCrisisBudget(budgetKey, budgetUntil);
      if (holdsSlot && !slotConfirmed) releaseCrisisSlot(slotKey!, taken!.slot, taken!.prev);
    }
  }

  // 23 Dec: the chat window reads the chat list and the saved details beside each message. These two reads have the same number of their own, so they never spend the
  // messages' limit; everything else (messages, a new chat, opening a chat, a memory decision) is counted together as before.
  const OWN_LIMIT_READS: ReadonlySet<RouteId> = new Set<RouteId>(["listChatThreads", "getChatProfile"]);
  function limitCheck(ctx: StudentAuthContext, route: RouteId): ApiResponse | undefined {
    const limit = resolveLimits(deps.limitsForTenant?.(ctx.tenantId)).requestsPerMinute;
    const verdict = limiterFor(limit).check(`${ctx.tenantId}\u0000${ctx.studentId}${OWN_LIMIT_READS.has(route) ? "\u0000reads" : ""}`);
    return verdict.allowed ? undefined : fail(429, "rate_limited", { "retry-after": String(verdict.retryAfterSec) });
  }

  async function handle(req: ApiRequest): Promise<ApiResponse> {
    const pathname = pathOf(req);
    if (pathname === undefined) return fail(400, "invalid_request");
    const method = req.method.toUpperCase();
    const matched = matchRoute(pathname, method);
    if (matched === undefined) return NOT_FOUND();
    if (matched === "method") {
      const allowed = [...new Set(MATCHERS.filter((m) => m.re.test(pathname)).map((m) => m.method))].join(", ");
      return fail(405, "method_not_allowed", { allow: allowed });
    }

    // Authenticate: one 401 for every bad token; a validly signed token of another role is a 403.
    const header = req.headers.authorization;
    const token = bearerToken(typeof header === "string" ? header : undefined);
    if (token === undefined) return respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });
    let ctx: StudentAuthContext;
    if (isPartnerKeyToken(token)) {
      // K3: a partner SERVER key (a page key is the same uniform 401). One 401 for every bad key (malformed, unknown, revoked, wrong secret, wrong scope, or no registry); the key is checked BEFORE the student headers are read.
      let partner: Awaited<ReturnType<PartnerRegistry["authenticate"]>>;
      try {
        partner = deps.partners ? await deps.partners.authenticate(token, "srv") : undefined;
      } catch (err) {
        if (err instanceof PartnerRegistryUnavailableError) return fail(503, "partner_registry_unavailable");
        throw err;
      }
      if (!partner) return respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });
      const student = partnerStudentFromHeaders(req.headers);
      if (!student.ok) return fail(400, "invalid_request");
      // The tenant is the partner id (a valid tenant id by construction). Age missing or invalid = minor, and consent counts only when exactly "true" (fail closed).
      ctx = { tenantId: partner.partnerId, studentId: student.studentId, role: "student", minor: student.minor, guardianConsent: student.guardianConsent || (!student.consentStated && partner.consentHandledByHost === true) };
    } else {
      try {
        ctx = await deps.verifier.verify(token);
      } catch (err) {
        if (!(err instanceof AuthError)) throw err;
        return err.reason === "role" ? fail(403, "forbidden") : respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });
      }
    }

    // A6: the sandbox tenant takes synthetic students only.
    if (deps.sandboxTenantId !== undefined && ctx.tenantId === deps.sandboxTenantId && !isSyntheticStudentId(ctx.studentId)) return fail(403, "sandbox_synthetic_only");
    // The token's student is the only student this token may act for; anything else looks like a missing resource.
    if (matched.params.studentId !== ctx.studentId) return NOT_FOUND();

    const db = deps.dbForTenant(ctx.tenantId);
    const who: Who = { ctx, db, now: nowDate(), signedStudent: !isPartnerKeyToken(token) };
    if (matched.id === "postChatTurn") return leadStream(req, (onLead) => handleTurn(req, who, matched.params, onLead), failedRequest);

    const limited = limitCheck(ctx, matched.id);
    if (limited) return limited;

    if(matched.id!=="createChatThread"&&matched.id!=="getChatThread"){if(ctx.minor&&!ctx.guardianConsent)return fail(403,"consent_required");await assertStudentNotFenced(db,ctx.studentId);}
    // Only resolve history after the request passes rate limits and consent checks.
    const person = matched.id === "listChatThreads" || matched.id === "getChatThread" ? await personFor(who) : null;
    const query=new URL(req.url,"http://vc-api.invalid").searchParams;
    switch (matched.id) {
      case "listChatThreads": {
        if([...query.keys()].some(k=>k!=="cursor"&&k!=="limit")||query.getAll("cursor").length>1||query.get("cursor")===""||query.getAll("limit").length>1)return fail(400,"invalid_request");
        const raw=query.get("limit");if(raw!==null&&!/^(?:[1-9]|[1-4][0-9]|50)$/.test(raw))return fail(400,"invalid_request");
        const cursor = query.get("cursor") ?? undefined;
        const ownPage = () => listOwnThreads(db, ctx.tenantId, ctx.studentId, raw ? Number(raw) : undefined, cursor);
        const other = person?.linked ? who.other : undefined;
        let page = other ? await listPersonThreads([
          {db,tenantId:ctx.tenantId,studentId:ctx.studentId},
          {db:deps.dbForTenant(other.tenantId),tenantId:other.tenantId,studentId:other.studentId},
        ], raw ? Number(raw) : 20, cursor) : await ownPage();
        let linkedNow = false;
        if (other) {
          const fresh = await pairedSite(ctx);
          if (!fresh || fresh.tenantId !== other.tenantId || fresh.studentId !== other.studentId) page = await ownPage();
          else linkedNow = true;
        }
        // G6 part 2B: a signed Vidysea student who is linked right now spends their own one-time note, on the first page only (never a
        // cursor page, a proxy session or PathLynks), and only a note left by the account linked right now.
        const arrival = linkedNow && other && !cursor && who.signedStudent && deps.persons && ctx.tenantId === deps.persons.vidyseaTenantId
          ? await takeArrival(deps.dbForTenant(other.tenantId), { studentId: other.studentId, now: who.now }).catch(() => { logEvent("chat_arrival_failed"); return null; }) : null;
        if (arrival) await keepTopic(ctx, arrival, who.now);
        return respond(200,ThreadListSchema.parse({threads:page.items.map(({threadId,createdAt,lastActivityAt,textStored,quest,title})=>({threadId,createdAt,lastActivityAt,textStored,...(quest?{quest}:{}),...(title?{title}:{})})),...(page.nextCursor?{nextCursor:page.nextCursor}:{}),...(arrival?{arrival}:{})}));
      }
      case "createChatThread": {
        let raw:string;try{raw=await req.readBody(MAX_CHAT_BODY_BYTES);}catch(err){if(err instanceof BodyTooLargeError)return fail(413,"body_too_large");throw err;}
        if(Buffer.byteLength(raw,"utf8")>MAX_CHAT_BODY_BYTES)return fail(413,"body_too_large");
        let body:unknown={};try{if(raw.trim())body=JSON.parse(raw);}catch{return fail(400,"invalid_request");}
        const parsed=ThreadCreateRequestSchema.safeParse(body);if(!parsed.success)return fail(400,"invalid_request");
        const thread = await createChatThread(db, { studentId: ctx.studentId, textStored: !ctx.minor || ctx.guardianConsent,...(parsed.data.quest?{quest:parsed.data.quest}:{}) }, { now: who.now });
        return respond(201, ThreadCreatedSchema.parse({ threadId: thread.threadId }));
      }
      case "getChatThread": {
        const threadId = matched.params.threadId!;
        // unified-history: a linked student reads a thread of either site; the rows are always read with that site's own db and student id.
        let home: { db: Db; studentId: string; readOnlySite?: "Vidysea" | "PathLynks" } = { db, studentId: ctx.studentId };
        let thread = await getChatThread(db, { studentId: ctx.studentId, threadId });
        if (!thread && person?.linked && who.other) {
          const odb = deps.dbForTenant(who.other.tenantId);
          const found = await getChatThread(odb, { studentId: who.other.studentId, threadId }).catch(() => null);
          if (found) {
            thread = found;
            home = { db: odb, studentId: who.other.studentId,
              readOnlySite: who.other.tenantId === deps.persons?.vidyseaTenantId ? "Vidysea" : "PathLynks" };
          }
        }
        if (!thread) return NOT_FOUND();
        // An erased thread remains absent; an existing fenced thread reveals no turns.
        await assertStudentNotFenced(home.db,home.studentId);
        // Preserve the original text-free own-thread response when current consent is absent.
        // Previously stored turns never become readable because an older token had consent.
        if (ctx.minor && !ctx.guardianConsent) return home.readOnlySite ? NOT_FOUND() : respond(200, ThreadSchema.parse({ threadId, turns: [], textStored: false, ...(thread.quest ? { quest: thread.quest } : {}) }));
        const rows = (await listChatTurns(home.db, { studentId: home.studentId, threadId })).filter((r) => r.status !== "in_progress");
        const linked = rows.some(r=>r.memorySnapshot?.policy.startsWith("linked-v1:"));
        const tag = linked ? await currentLinkTag(ctx,await memoryPolicy(ctx.tenantId),!!home.readOnlySite) : undefined;
        const turns = permittedTurns(rows,tag).map((r) => {
          const stored = r.role === "assistant" ? storedTurnResponse(r.response) : undefined;
          return {
            turnId: r.turnId,
            role: r.role,
            channel: r.channel,
            text: r.text,
            at: r.at,
            ...(r.source === "guest" ? { source: "guest" as const } : {}),
            ...(stored?.success ? { claims: stored.data.claims, sources: stored.data.sources, ...(stored.data.answerBasis !== undefined ? { answerBasis: stored.data.answerBasis } : {}) } : {}),
          };
        });
        await assertStudentNotFenced(home.db,home.studentId);
        if (home.readOnlySite) {
          const fresh = await pairedSite(ctx);
          if (!fresh || fresh.tenantId !== who.other?.tenantId || fresh.studentId !== home.studentId) return NOT_FOUND();
        }
        return respond(200, ThreadSchema.parse({ threadId, turns, ...(home.readOnlySite ? { readOnlySite: home.readOnlySite } : {}), ...(thread.quest?{quest:thread.quest}:{}), ...(thread.textStored === false ? { textStored: false } : {}) }));
      }
      case "armChatArrival": {
        // The student pressed the switch on PathLynks: the unexpired note of THIS student (own tenant, own id) opens by itself on the other site.
        // On Vidysea the same route takes the note for the one-time code (switchCode) the browser brought along, from the card or the site's own button: no link between the two accounts is needed or made.
        let raw: string;
        try { raw = await req.readBody(MAX_ARM_BODY_BYTES); } catch (err) { if (err instanceof BodyTooLargeError) return fail(413, "body_too_large"); throw err; }
        if (Buffer.byteLength(raw, "utf8") > MAX_ARM_BODY_BYTES) return fail(413, "body_too_large");
        let code: string | undefined;
        if (raw.trim()) {
          let parsedBody: unknown;
          try { parsedBody = JSON.parse(raw); } catch { return fail(400, "invalid_request"); }
          const parsed = ArrivalArmRequestSchema.safeParse(parsedBody);
          if (!parsed.success) return fail(400, "invalid_request");
          code = parsed.data.code;
        }
        if (!deps.persons) return respond(200, { armed: false });
        try {
          if (ctx.tenantId === deps.persons.vidyseaTenantId && who.signedStudent && code !== undefined) {
            // 23 Dec review: the code is carried by a browser, not by an account. The student's own typed words go only to the account linked to the sender;
            // any other account on this browser gets the closed-list label as the search words.
            const paired = await pairedSite(ctx);
            let sender: string | undefined;
            const arrival = await takeArrivalByCode(deps.dbForTenant(deps.persons.pathlynksTenantId), { code, now: who.now, onSource: (id) => { sender = id; } });
            if (arrival && !(paired?.tenantId === deps.persons.pathlynksTenantId && paired.studentId === sender)) {
              // 30 Dec (S-27): the path of a talk holds closed words only already, and its label may say more than a search does ("documents for ...").
              if (!arrival.talk) arrival.path = searchQueryAs(arrival.path, arrival.label);
            }
            if (arrival) await keepTopic(ctx, arrival, who.now);
            return respond(200, ArrivalArmedSchema.parse({ armed: false, ...(arrival ? { arrival } : {}) }));
          }
          if (ctx.tenantId !== deps.persons.pathlynksTenantId || (!who.signedStudent && !deps.persons.proxyTenants?.includes(ctx.tenantId)))
            return respond(200, { armed: false });
          return respond(200, { armed: await armArrival(deps.dbForTenant(ctx.tenantId), { studentId: ctx.studentId, now: who.now }) });
        } catch (err) {
          if (err instanceof StudentFencedError) throw err;
          logEvent("chat_arrival_failed");
          return fail(503, "unavailable");
        }
      }
      case "getChatProfile":
        return respond(200, await profileView(who,query.get("cursor")??undefined));
      case "decideProfileFact": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const decision = FactDecisionRequestSchema.safeParse(body.value);
        if (!decision.success) return fail(400, "invalid_request");
        if (decision.data.threadId !== undefined && !await getChatThread(db, { studentId: ctx.studentId, threadId: decision.data.threadId })) return fail(409, "memory_changed");
        const row = await decideProfileFact(db, { studentId: ctx.studentId, factId: matched.params.factId!, action: decision.data.action, requireCandidateThread: true, ...(decision.data.threadId !== undefined ? { threadId: decision.data.threadId } : {}), ...(decision.data.value !== undefined ? { value: decision.data.value } : {}), ...(decision.data.candidateId !== undefined ? { candidateId: decision.data.candidateId } : {}), ...(decision.data.expectedVersion !== undefined ? { expectedVersion: decision.data.expectedVersion } : {}) }, { now: who.now });
        // 23 Dec: "Memory updated." stands on the row as it reads back, not on the write's own word.
        if ((decision.data.action === "confirm" || decision.data.action === "correct") && (row?.status !== "confirmed" || row.pendingChange !== undefined)) { logEvent("memory_save_not_read_back"); return fail(409, "memory_changed"); }
        return respond(200, await profileView(who));
      }
      case "listApplicationDrafts": {
        const enabled = await draftsKept(who);
        return respond(200, DraftListResponseSchema.parse({ enabled, drafts: await listApplicationDrafts(db, { studentId: ctx.studentId }), start: { lines: enabled ? await draftStart(who) : [], documents: [] }, owner: draftOwner(ctx) }));
      }
      case "getApplicationDraft": {
        const draft = await readApplicationDraft(db, { studentId: ctx.studentId, draftId: matched.params.draftId! });
        // 28 Dec: the same read also carries the draft against the UTS form (read only; the owner check is the one above, another student's id is a 404).
        return draft ? respond(200, DraftResponseSchema.parse({ draft, utsForm: mapUtsForm(draft) })) : NOT_FOUND();
      }
      case "saveApplicationDraft": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const asked = DraftSaveRequestSchema.safeParse(body.value);
        if (!asked.success) return fail(400, "invalid_request");
        // Words of distress come before everything else, as in a chat turn: nothing is stored and the student gets the fixed help message in the language of those words.
        const alone = asked.data.lines.filter((l) => !calmLine(l));
        // "I want to end" on one line and "my life" on the next are one sentence.
        const across = asked.data.lines.filter((l, i, all) => [all[i - 1], all[i + 1]].some((next, j) => next !== undefined && !calmLine({ value: j === 0 ? `${next.value} ${l.value}` : `${l.value} ${next.value}` })));
        const distress = alone.length > 0 ? alone : across.length > 0 || calmLine({ value: asked.data.lines.map((l) => l.value).join(" ") }) ? across : asked.data.lines;
        if (distress.length > 0) {
          logEvent("chat_draft_helpline");
          return respond(400, DraftRefusalSchema.parse({ error: "helpline", keys: distress.map((l) => l.key), message: crisisMessageFor(typedLang(distress.map((l) => l.value).join(" ")), "student") }));
        }
        // The sheet was filled by the student who was signed in before on the same page.
        if (asked.data.owner !== undefined && asked.data.owner !== draftOwner(ctx)) return respond(409, DraftRefusalSchema.parse({ error: "another_student" }));
        if (!await draftsKept(who)) return respond(409, DraftRefusalSchema.parse({ error: "memory_off" }));
        const { draftId, revision, documents } = asked.data;
        // The student's name in the profile is not kept here. When the profile cannot be read nothing is stored, as for a chat turn.
        let ownNames: string[];
        try {
          ownNames = (await pathwaysFacts(ctx)).filter((f) => /name/i.test(f.key)).map((f) => f.value);
        } catch (err) {
          if (!(err instanceof ChatProfileUnavailableError)) throw err;
          return fail(503, "profile_unavailable");
        }
        const keys = asked.data.lines.filter((l) => draftValueProblem(l.key, l.value, ownNames)).map((l) => l.key);
        if (keys.length > 0) return respond(400, DraftRefusalSchema.parse({ error: "not_kept_here", keys }));
        const had = draftId === undefined ? await draftStart(who) : (await readApplicationDraft(db, { studentId: ctx.studentId, draftId }))?.lines ?? [];
        return draftAnswer(await saveApplicationDraft(db, { studentId: ctx.studentId, ...(draftId === undefined ? {} : { draftId }), revision, lines: draftLines(asked.data.lines, had, "typed"), documents, now: who.now }));
      }
      case "restoreApplicationDraft": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const asked = DraftRestoreRequestSchema.safeParse(body.value);
        if (!asked.success) return fail(400, "invalid_request");
        if (!await draftsKept(who)) return respond(409, DraftRefusalSchema.parse({ error: "memory_off" }));
        return draftAnswer(await restoreApplicationDraft(db, { studentId: ctx.studentId, draftId: matched.params.draftId!, ...asked.data, now: who.now }));
      }
      case "deleteApplicationDraft":
        // Works with saved memory switched off too: what was kept before can always be taken away. The body is not read.
        return await deleteApplicationDraft(db, { studentId: ctx.studentId, draftId: matched.params.draftId! }) ? respond(200, DraftDeletedSchema.parse({ deleted: true })) : NOT_FOUND();
    }
  }

  function failedRequest(err: unknown): ApiResponse {
    const mapped = mapError(err);
    if (mapped) return mapped;
    logEvent("chat_request_failed", { status: 500, error: err instanceof Error ? err.name : "error" });
    return fail(500, "internal");
  }

  return async (req) => {
    try {
      return await handle(req);
    } catch (err) {
      return failedRequest(err);
    }
  };
}


export {readStudentMemoryRevision};
// A linked answer and its question form a pair. Do not reintroduce old linked
// content via prompt history, voice, or a later refresh with different permissions.
function permittedTurns<T extends {turnId:string;memorySnapshot?:{policy:string}}>(rows:readonly T[], tag?:string) {
  const hidden = new Set(rows.filter(r=>r.memorySnapshot?.policy.startsWith("linked-v1:") &&
    r.memorySnapshot.policy!==tag).map(r=>r.turnId));
  return rows.filter(r=>!hidden.has(r.turnId));
}
// Apply the same freshness policy before both model guidance and recommendation ranking.
async function activePreferences(db: Db, studentId: string, limit: number, now: number) {
  const rows = await recentProfileFacts(db,studentId,now);
  return rows.filter(f=>isEligibleMemoryFact(f.key) && !keptAway(f)).slice(0,limit);
}

/** 23 Dec: words that say what kind of thing a saved detail is, or only join its words, not which one it is. */
const NOT_A_NAME = new Set(("club clubs team teams group groups society school college university class course year years month activity activities interest interests hobby hobbies skill skills "
  + "lakh lakhs crore crores rupees inr usd learning playing building doing making reading writing going "
  + "the an and or of in to for at on by with from my me not no ki ka ke ko se mein main aur").split(" "));
/** 23 Dec: the message names one of these saved details by a word of its value ("it was the robotics one, not coding"). */
function namesSaved(text: string, saved: readonly { value: string }[]): boolean {
  const words = (s: string): string[] => s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const said = new Set(words(text));
  return saved.some((f) => words(f.value).some((w) => said.has(w) && !NOT_A_NAME.has(w) && (w.length > 1 || /\p{N}/u.test(w))));
}

/** Server-only shared text/voice memory read. Caller must establish consent and resolve fresh policy. */
const SITE_LIST_FACT_KEYS:ReadonlySet<string>=new Set(["shortlist","applications","journey_plans","visa_applications","favourites","saved_scholarships"]);
/** 29 Dec (S-28): a loose test for "what do you remember about me" in the three scripts; only then are the waiting details read. */
const MEMORY_ASK_RE=/remember|yaad|याद|know about me|knew about me|मेरे बारे में/iu;
/** 29 Dec (S-28): this student's details that wait for a yes (a new detail, or a change to a saved one), whichever chat proposed them. Read only; the student id is the scope. */
/** 31 Dec (S-24): the study level the student's newest application sheet names (its level line, else its course), as a closed word. Never takes longer than `limitMs` and never rejects. */
export async function draftLevelWithin(db:Db,studentId:string,limitMs=1000,read:typeof listApplicationDrafts=listApplicationDrafts):Promise<"bachelor"|"master"|undefined>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 const own=async()=>{
  for(const d of await read(db,{studentId})){
   const line=(k:string)=>d.lines.filter(l=>l.key===k).map(l=>l.value);
   const level=degreeLevelOf([],line("level").map(value=>({key:"degree_level",value})))??degreeLevelOf([],line("course").map(value=>({key:"target_course",value})));
   if(level!==undefined)return level;
  }
  return undefined;
 };
 try{
  const late=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),limitMs);});
  return await Promise.race([own().catch(()=>undefined),late]);
 }catch{return undefined;}
 finally{clearTimeout(timer);}
}
/** 30 Dec (repair): `waitingFactsOf` that never takes longer than `limitMs` (1 s) and never rejects: a slow or failing read is an empty list. */
export async function waitingFactsWithin(db:Db,studentId:string,now:Date,limitMs=1000,read:typeof waitingFactsOf=waitingFactsOf):Promise<{key:string;value:string}[]>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const late=new Promise<{key:string;value:string}[]>(resolve=>{timer=setTimeout(()=>resolve([]),limitMs);});
  return await Promise.race([read(db,studentId,now).catch(()=>[] as {key:string;value:string}[]),late]);
 }catch{return [];}
 finally{clearTimeout(timer);}
}
export async function waitingFactsOf(db:Db,studentId:string,now:Date):Promise<{key:string;value:string}[]>{
 try{
  const rows=await listProfileFacts(db,{studentId,limit:20,now});
  return rows.flatMap(f=>{
   const value=f.pendingChange?.value??(f.status==="proposed"?f.value:undefined);
   const key=canonicalPreferenceKey(f.key);
   // the same rule as memoryPromptOf: a detail kept out of the chat is not named
   if(value!==undefined&&(keptOutOfChat(f.key,value,f.pendingChange?.quote??f.quote)??"marks")!=="marks")return [];
   return value===undefined||key===null?[]:[{key:publicFactKey(key),value:redactPii(value).text.slice(0,200)}];
  }).slice(0,10);
 }catch{return [];}
}
export async function loadStudentMemoryContext(db:Db,input:{studentId:string;threadId:string;turnId?:string;before?:string;policy:MemoryPolicy;liveFacts?:readonly ProfileFact[];linkedTag?:string}){
 await assertStudentNotFenced(db,input.studentId);
 const policy=parseMemoryPolicy(input.policy)??NO_MEMORY_POLICY;
 const thread=await getChatThread(db,{studentId:input.studentId,threadId:input.threadId});
 const at=input.before?new Date(input.before):new Date();
 const snapshot=await readStudentMemorySnapshot(db,input.studentId,at),revision=snapshot.revision;
 if(!thread?.textStored)return {messages:[],facts:[],revision};
 const rows=policy.shortTermEnabled&&policy.contextMessages>0&&snapshot.historyUsable?await listChatContext(db,{studentId:input.studentId,threadId:input.threadId,...(input.turnId?{turnId:input.turnId}:{}),...(input.before?{before:input.before}:{}),...(snapshot.historyAfter?{after:snapshot.historyAfter}:{}),maxMessages:policy.contextMessages}):[];
 const stored=policy.longTermEnabled&&policy.maxFacts>0?await activePreferences(db,input.studentId,policy.maxFacts,input.before ? Date.parse(input.before) : Date.now()):[];
 const knownNames=(input.liveFacts??[]).filter(f=>/name/i.test(f.key)).map(f=>f.value);
 const live=(input.liveFacts??[]).filter(f=>f.source==="pathlynks"||f.source==="vidysea");
 // 3 Dec (review): a chat-learned fact named like a site list ("applications") never hides the site's own live list.
 const shadowed=(k:string)=>SITE_LIST_FACT_KEYS.has(publicFactKey(k))&&live.some(l=>l.source==="vidysea"&&publicFactKey(l.key)===publicFactKey(k));
 const merged:ProfileFact[]=policy.longTermEnabled?[...stored.filter(f=>!shadowed(f.key)).map(f=>({key:f.key,value:f.value,source:"student-confirmed" as const})),...live.filter(l=>!stored.some(f=>!shadowed(f.key)&&publicFactKey(f.key,f.value)===publicFactKey(l.key,l.value)))].filter(f=>isEligibleMemoryFact(f.key)||(f.source==="pathlynks"&&PL_PROGRESS_KEYS.has(f.key))):[];
 // Review 3 Dec (T-SI-4): the site's own shortlist is always kept inside maxFacts (it answers "compare my shortlist"), and its programme and
 // university names are not name-masked ("Jain University" for a student named Jain); emails and phone numbers are still masked.
 // 3 Dec (T-SI-9): the same for the site's other lists (applications, journey maps, visa, favourites, saved scholarships), which answer "my applications".
 const siteLists=merged.filter(f=>f.source==="vidysea"&&SITE_LIST_FACT_KEYS.has(f.key)).slice(0,Math.max(0,policy.maxFacts));
 // The profile sends matches first. Under a tight cap keep assessments and
 // current activity ahead of the ranking, then use the remaining slots for preferences.
 const progress=merged.filter(f=>f.source==="pathlynks"&&PL_PROGRESS_KEYS.has(f.key))
   .sort((a,b)=>Number(a.key==="career_matches")-Number(b.key==="career_matches"));
 const others=[...progress,...merged.filter(f=>!siteLists.includes(f)&&!progress.includes(f))].slice(0,Math.max(0,policy.maxFacts-siteLists.length));
 const kept=merged.filter(f=>siteLists.includes(f)||others.includes(f));
 const facts:ProfileFact[]=kept.map(f=>({...f,key:redactPii(publicFactKey(f.key,f.value),{knownNames}).text,value:redactPii(f.value,siteLists.includes(f)?{}:{knownNames}).text}));
 if(revision!==await readStudentMemoryRevision(db,input.studentId,at))return {messages:[],facts:[],revision:await readStudentMemoryRevision(db,input.studentId,at)};
 await assertStudentNotFenced(db,input.studentId);
 return {messages:permittedTurns(rows,input.linkedTag).map(r=>({role:r.role,text:r.text})),facts,revision};
}

/** The same address with its `q` words replaced by `q` (percent-encoded the way the engine writes them); an address with no `q` is returned as it is. */
function searchQueryAs(address: string, q: string): string {
  const at = address.indexOf("?");
  if (at < 0) return address;
  return address.slice(0, at + 1) + address.slice(at + 1).split("&").map((part) => (part.startsWith("q=") ? `q=${encodeURIComponent(q)}` : part)).join("&");
}
/** Letters that no accent rule takes apart ("Søren", "Łukasz"). */
const PLAIN_LETTERS: Readonly<Record<string, string>> = { "ø": "o", "ł": "l", "đ": "d", "ð": "d", "ß": "ss", "æ": "ae", "œ": "oe", "þ": "th", "ı": "i" };
const SHORT_SEARCH_WORDS = new Set("ai am an as at ba be bs by ca cs do ee eu go hi if in is it ka ke ki ko la ma md me ml ms my no of on or pg se so to ug uk up us we ya".split(" "));
/** The decoded `q` words of a search address when they hold a name the chat knows the student by (or anything the redactor would change), else undefined. */
export function nameInSearch(address: string, redact: (s: string) => string, names: readonly string[]): string | undefined {
  const at = address.indexOf("?");
  const raw = at < 0 ? undefined : address.slice(at + 1).split("&").find((part) => part.startsWith("q="))?.slice(2);
  if (raw === undefined) return undefined;
  let q: string;
  try { q = decodeURIComponent(raw); } catch { return raw; }
  const words = (s: string): string[] => s.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "").toLowerCase().replace(/[øłđðßæœþı]/gu, (c) => PLAIN_LETTERS[c]!).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  const said = new Set(words(q));
  const joined = (n: string): boolean => { const w = words(n); return w.length > 1 && w.join("").length > 3 && (said.has(w.join("")) || said.has([...w].reverse().join(""))); };
  // Any two parts run together, in either order and also from two facts ("anitarao" of "Anita Kumari Rao", "riyasharma" of "Riya" and "Sharma").
  const parts = new Set(names.flatMap(words));
  const paired = [...parts].some((a) => a.length > 1 && [...said].some((w) => w.length > 5 && w.length > a.length + 1 && w.startsWith(a) && parts.has(w.slice(a.length))));
  // A two-letter part of a name counts too ("Om", "Bo"), unless it is an ordinary word of a search ("ai", "in", "uk").
  return redact(q) !== q || paired || names.some((n) => joined(n) || words(n).some((t) => (t.length > 2 || (t.length === 2 && !SHORT_SEARCH_WORDS.has(t))) && said.has(t))) ? q : undefined;
}
/** A search address whose `q` words hold a known name goes out with the closed-list `label` as its words instead. */
export function searchPathWithoutName(address: string, label: string, redact: (s: string) => string, names: readonly string[]): string {
  return nameInSearch(address, redact, names) === undefined ? address : searchQueryAs(address, label);
}
