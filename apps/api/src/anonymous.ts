/**
 * P1 U7 (plan row U7; contract B24.6, B24.7, B21 anonymous-route exception, B24.9; spec A15a-c, A20; D-085, D-088 Q7, D-092):
 * the public, unauthenticated, text-only anonymous chat route `POST /v1/public/chat/turns`.
 *
 * New file, on purpose: server.ts's createApiHandler is JWT-first and tenant-bound by construction (every route
 * gets a verifier, `dbForTenant` and `graphForTenant`), which is exactly what an anonymous route must NOT have. The
 * criterion "the handler is built with no Db, checkpointer, outbox or tracer except one text-free counter writer"
 * is only structural if the anonymous handler lives behind its own dependency type. It reuses server.ts's `respond`,
 * `ApiRoute`, `BodyTooLargeError` and the U6 student graph (`runStudentTurn`'s anonymous path) unchanged.
 *
 * What is guaranteed here, and what is not:
 *  - OFF by default. `createAnonymousApi` returns `undefined` unless the explicit flag is on (VC_ANONYMOUS_ENABLED=true);
 *    when on it calls the A20 go-live gate (`assertGoLive(..., "anonymous")`) and throws GoLiveRefusedError unless every
 *    record holds. A disabled route is not served at all: the path is an ordinary 404.
 *  - The ONLY dependencies are a search-only KB port, the model provider, the skills dir, the speakers file and ONE counter
 *    writer. There is no Db, checkpointer, outbox or tracer field in `AnonymousApiDeps`; the graph's gap-log, flag-log and
 *    escalation ports are throwing proxies (AnonymousForbiddenWriteError), and `hasPriorFlag` is a stateless reader that
 *    returns false: anonymous mode has no student, tenant or thread, so there is no earlier flag to read (the graph never
 *    consults it for an anonymous turn; a durable reader would need an identity this route must not have).
 *  - The ONLY write is `counter.increment(kind)`: a document per (UTC date, kind) with a count (packages/db
 *    anonymous_counters). No text, IP, tenant, student or thread identifier.
 *  - The limiter is in-memory, text-free, TTL-based, 10 requests per minute per client (DEFAULT_LIMITS). Its key is the
 *    socket peer address run through a salted SHA-256 held only in memory; the raw address is never stored or logged. It
 *    does NOT read X-Forwarded-For: behind a proxy the deployment passes `clientKey` explicitly (the header is
 *    attacker-controlled unless a trusted proxy owns it).
 *  - Nothing this module logs carries request text or an error message: only event names, a counter kind, the error NAME.
 *
 * Honest limits: provider and KB handling of the question text (`q` to /search; the text to the model for a generic
 * question) is outside VC storage and is disclosed in the B13 amendment, not claimed away. The body is read up to
 * MAX_ANONYMOUS_BODY_BYTES (64 KiB, ISS-135) so a crisis phrase deep in a long message is still scanned (U6h L5); a larger
 * body is a 413 that still carries the helpline, and is not scanned.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import { AnonymousTurnOptionsSchema, AnonymousTurnResponseSchema, ANONYMOUS_COUNTER_KINDS, GUEST_CHAT_ID_PATTERN, PageStateSchema, resolveLimits, type PageState } from "@vc/schemas";
import { GUEST_CLAIM_ERASED, MIN_AUDIT_HMAC_KEY_LENGTH, usageFieldsOf } from "@vc/db";
import type { AnonymousCounterDoc, GuestChatLogDoc } from "@vc/db";
import {
  PATHLYNKS_PUBLIC_PAGE_IDS,
  StudentInputInvalidError,
  TELE_MANAS_LINE,
  crisisGuard,
  stressSignal,
  MAX_STUDENT_TEXT,
  detectLanguageOffline,
  guestModelQuestion,
  maskGuestIdentifiers,
  classifyQuestion,
  resolveUnderstandMode,
  runStudentTurn,
  compileStudentGraph,
  TURN_STAGES,
  type AnonymousCounterKind,
  type SpeakersFile,
  type StudentGraphConfig,
  type StudentGraphDeps,
  type StudentKbPort,
  type StudentTurnProbe,
  type TurnStage,
} from "@vc/engine";
import type { GroundedAnswerer, GroundingBudget, LlmProvider } from "@vc/providers";
import type { TurnUsageSink } from "./chat.js";
import { GATE_APPROVER_ENV, assertGoLive } from "./go-live-gate.js";
import { PartnerRegistryUnavailableError, partnerKeyFromRequest, singleHeader, type PartnerRegistry } from "./partners.js";
import { BodyTooLargeError, respond, type ApiHandler, type ApiRequest, type ApiResponse, type ApiRoute } from "./server.js";

export const ANONYMOUS_PATH = "/v1/public/chat/turns";
/**
 * 3 Dec (Umesh: a guest who pressed Open on a card lost the chat when the site page loaded): the guest chat box reads its own chat back after a page change.
 * Body {chatId} only, page key required, only for a tenant whose guest log is on (VC_GUEST_LOG_TENANTS); it returns the newest unclaimed turns of that tab's
 * chat id (question and answer text only). The chat id is 24 random bytes held in that tab's sessionStorage, so it works as the tab's own key.
 */
export const ANONYMOUS_HISTORY_PATH = "/v1/public/chat/history";
/** At most this many turns are read back. */
export const GUEST_CHAT_HISTORY_MAX = 10;
/** Review B (3 Dec): the read-back has its own per-minute limit, so page changes never use up the turn limit (10/min) of visitors behind one address. */
export const GUEST_HISTORY_REQUESTS_PER_MINUTE = 30;
/** The closed list of routes served without a JWT (B21 anonymous-route exception). There is no anonymous voice route. */
export const ANONYMOUS_ROUTES: readonly ApiRoute[] = Object.freeze([
  { id: "postAnonymousTurn", method: "POST", path: ANONYMOUS_PATH, roles: "public" } as ApiRoute,
  { id: "postAnonymousHistory", method: "POST", path: ANONYMOUS_HISTORY_PATH, roles: "public" } as ApiRoute,
]);

/** The explicit A20 config flag. Default off. */
export const ANONYMOUS_FLAG_ENV = "VC_ANONYMOUS_ENABLED";
/**
 * P1 LK7: whether the LK5 model safety screen also runs on anonymous turns. Default OFF: contract A15b / B24.6 say no model sees an anonymous
 * text to classify it, and D-105 orders a screen on every student turn; which wins is an open decision for Umesh, so nothing changes until he says.
 */
export const ANONYMOUS_SAFETY_SCREEN_ENV = "VC_ANONYMOUS_SAFETY_SCREEN";
/** Repo qa/gates (apps/api/src -> repo root): where the A20 gate records live. */
export const DEFAULT_GATES_DIR = fileURLToPath(new URL("../../../qa/gates", import.meta.url));
/**
 * ISS-135 (D-101): 64 KiB, about 16 times the 4000-character turn limit, so a crisis phrase anywhere in an over-long message is still
 * scanned. The crisis scan runs before the limiter (B24.7) and so is unlimited per client; the cap bounds its CPU per request
 * (it was 256 KiB, 40-210 ms each). A larger body is a 413 with the helpline and is never scanned.
 */
export const MAX_ANONYMOUS_BODY_BYTES = 64 * 1024;
export const ANONYMOUS_WINDOW_MS = 60_000;
export const ANONYMOUS_MAX_LIMITER_KEYS = 50_000;
/** U7 repair 1: a counter write not finished by then counts as failed; the reply (a crisis message included) never waits longer. */
export const DEFAULT_COUNTER_DEADLINE_MS = 750;
/** U7 repair 4: the full-table sweep is O(n); it runs at most this often. */
export const MIN_SWEEP_INTERVAL_MS = 1_000;

export class AnonymousConfigError extends Error {
  constructor(message: string) {
    super(`AnonymousConfigError: ${message}`);
    this.name = "AnonymousConfigError";
  }
}

/** Thrown by the throwing proxies handed to the graph's gap-log, flag-log and escalation ports. */
export class AnonymousForbiddenWriteError extends Error {
  constructor(readonly port: string) {
    super(`AnonymousForbiddenWriteError: anonymous mode may not use the ${port} port`);
    this.name = "AnonymousForbiddenWriteError";
  }
}

/** Reads the flag: unset, empty and "false" are off; exactly "true" is on; anything else is a config error (never a silent on or off). */
export function anonymousEnabledFromEnv(env: Record<string, string | undefined>): boolean {
  const raw = env[ANONYMOUS_FLAG_ENV]?.trim();
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw new AnonymousConfigError(`${ANONYMOUS_FLAG_ENV} must be "true" or "false" (got a different value)`);
}

/** Reads the anonymous safety-screen flag like `anonymousEnabledFromEnv`: unset, empty and "false" are off, exactly "true" is on, anything else is a config error. */
export function anonymousSafetyScreenFromEnv(env: Record<string, string | undefined>): boolean {
  const raw = env[ANONYMOUS_SAFETY_SCREEN_ENV]?.trim();
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw new AnonymousConfigError(`${ANONYMOUS_SAFETY_SCREEN_ENV} must be "true" or "false" (got a different value)`);
}

// ---------------------------------------------------------------------------
// The counter writer (the one permitted write, B24.6)
// ---------------------------------------------------------------------------

export interface AnonymousCounterWriter {
  increment(kind: AnonymousCounterKind): Promise<void>;
}

/** The slice of a Mongo collection the counter needs (packages/db `anonymousCountersCollection(db)` satisfies it). */
export interface AnonymousCounterStore {
  updateOne(
    filter: { _id: string },
    update: { $inc: { count: number }; $setOnInsert: { date: string; kind: AnonymousCounterDoc["kind"] } },
    options: { upsert: true },
  ): Promise<unknown>;
}

/**
 * Atomic `$inc` upsert of the (UTC date, kind) document. The document holds exactly ANONYMOUS_COUNTER_FIELDS. A racing first
 * insert (11000) is retried once as a plain increment.
 */
export function createMongoAnonymousCounter(store: AnonymousCounterStore, now: () => Date = () => new Date()): AnonymousCounterWriter {
  return {
    async increment(kind) {
      if (!(ANONYMOUS_COUNTER_KINDS as readonly string[]).includes(kind)) throw new TypeError("anonymous counter: unknown kind");
      const date = now().toISOString().slice(0, 10);
      const run = () => store.updateOne({ _id: `${date}:${kind}` }, { $inc: { count: 1 }, $setOnInsert: { date, kind } }, { upsert: true });
      try {
        await run();
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code !== 11000) throw err;
        await run();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// The guest chat log (D-177): the second permitted write, only for tenants listed in VC_GUEST_LOG_TENANTS
// ---------------------------------------------------------------------------

export const GUEST_LOG_TENANTS_ENV = "VC_GUEST_LOG_TENANTS";

/** The comma-separated tenant list. Unset, empty or only blanks = no tenant = the log is off (zero persistence, as before D-177). */
export function guestLogTenantsFromEnv(env: Record<string, string | undefined>): ReadonlySet<string> {
  return new Set((env[GUEST_LOG_TENANTS_ENV] ?? "").split(",").map((t) => t.trim()).filter((t) => t !== ""));
}

// ---------------------------------------------------------------------------
// w13: the short-lived guest answer cache (in memory, per instance; no database)
// ---------------------------------------------------------------------------

/** T-057: default overall deadline for one student graph run, signed in or guest (the sum of the node caps used to reach ~53 s; the product limit is 30 s). */
export const TURN_DEADLINE_MS = 25_000;
export function turnDeadlineFrom(env: Record<string, string | undefined>): number {
  const raw = Number(env.VC_TURN_DEADLINE_MS);
  return Number.isInteger(raw) && raw >= 1_000 && raw <= 120_000 ? raw : TURN_DEADLINE_MS;
}
export const GUEST_CACHE_TENANTS_ENV = "VC_GUEST_CACHE_TENANTS";
export const GUEST_CACHE_TTL_ENV = "VC_GUEST_CACHE_TTL_MS";
export const GUEST_CACHE_MAX_ENV = "VC_GUEST_CACHE_MAX";
export const GUEST_CACHE_DEFAULT_TTL_MS = 60 * 60 * 1000;
/** A configured TTL above this is capped to it. */
export const GUEST_CACHE_MAX_TTL_MS = 24 * 60 * 60 * 1000;
export const GUEST_CACHE_DEFAULT_MAX = 500;
export const GUEST_CACHE_HARD_MAX = 2000;
/** An entry whose serialised size is above this is not stored. */
export const GUEST_CACHE_MAX_ENTRY_BYTES = 32 * 1024;

/**
 * Questions whose right answer changes with the clock (dates, deadlines, results, "now"): never looked up, never stored. English, Hinglish and Devanagari.
 * A false positive only costs a miss.
 */
const TIME_SENSITIVE_LATIN_RE = /\b(?:now|today|tonight|tomorrow|yesterday|currently|current|latest|recent|recently|open|opens|opening|closed|closes|closing|last date|deadline|deadlines|registration|registrations|result|results|this year|next year|this month|next month|this week|20\d\d|date|dates|when|schedule|intake|cutoff|cut-off|seats|fee|fees|rank|ranking|rankings|admit card|admission|admissions|upcoming|new rules|abhi|aaj|kal|kab tak|kab|antim tithi|last tareekh)\b/iu;
const TIME_SENSITIVE_DEVANAGARI_RE = /(?:अभी|आज|कल|कब|अंतिम\s*तिथि|आखिरी\s*तारीख|आखिरी\s*तिथि|कब तक|परिणाम|रिज़ल्ट|रिजल्ट|पंजीकरण|रजिस्ट्रेशन|इस साल|अगले साल|इस वर्ष)/u;
export function timeSensitiveQuestion(q: string): boolean {
  return TIME_SENSITIVE_LATIN_RE.test(q) || TIME_SENSITIVE_DEVANAGARI_RE.test(q);
}

/** What a hit restores: the public response plus the turn facts the log and usage rows read. */
export interface GuestCacheEntry {
  response: ReturnType<typeof AnonymousTurnResponseSchema.parse>;
  replyLang: string | undefined;
  detectedLang: string | undefined;
  claimSourceKinds: unknown[];
}

/** Same pattern as VC_GUEST_LOG_TENANTS: unset, empty or only blanks = the cache is off. */
export function guestCacheTenantsFromEnv(env: Record<string, string | undefined>): ReadonlySet<string> {
  return new Set((env[GUEST_CACHE_TENANTS_ENV] ?? "").split(",").map((t) => t.trim()).filter((t) => t !== ""));
}

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  const f = Math.floor(n);
  return Number.isFinite(f) && f >= 1 ? f : fallback;
};

/** The normalised, already-redacted question: lower-case, collapsed spaces, trailing punctuation stripped. */
/**
 * Side-by-side: `page` is what the widget read from the open site page. It is untrusted display data: it never fails a turn, is masked before any model
 * sees it, and is never stored, cached or logged. This takes it out of the body BEFORE the options schema runs, so a malformed one (unknown key, wrong
 * version, too many rows, a bidi character, over 4000 characters) is simply dropped and the turn goes on without it.
 */
export function splitPageField<T extends Record<string, unknown>>(body: T): { rest: Omit<T, "page">; page: PageState | undefined } {
  const { page, ...rest } = body;
  if (page === undefined) return { rest, page: undefined };
  const checked = PageStateSchema.safeParse(page);
  return { rest, page: checked.success ? checked.data : undefined };
}

/**
 * Side-by-side: the guest answer cache is neither read nor written when the turn carries a page or an outcome (the answer depends on the page), or
 * when the turn's tenant is in "decide" mode with the understand step wired (the reply may open a search, so an old text would never open it).
 * `mode` is compared as a string so this compiles whether or not the engine's mode type already holds "decide".
 */
export function guestCacheSkipped(input: { page: unknown; outcome: unknown; mode: string; understand: boolean }): boolean {
  return input.page !== undefined || input.outcome !== undefined || (input.understand && input.mode === "decide");
}

export function guestCacheQuestion(redacted: string): string {
  return redacted.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim().replace(/[\s.!?,;:\u0964\u061F]+$/u, "");
}

/** LRU map with a TTL. Holds only the finished public response (never the question: the key is a hash of tenant, language, flags and the redacted question). */
export class GuestAnswerCache<V> {
  private readonly map = new Map<string, { at: number; value: V }>();
  constructor(private readonly ttlMs: number, private readonly max: number, private readonly nowMs: () => number) {}
  static keyOf(tenant: string, lang: string, invite: boolean, page: string | undefined, question: string): string {
    return createHash("sha256").update(JSON.stringify([tenant, lang, invite, page ?? "", question])).digest("hex");
  }
  get(key: string): V | undefined {
    const e = this.map.get(key);
    if (e === undefined) return undefined;
    const age = this.nowMs() - e.at;
    if (age >= this.ttlMs || age < 0) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, e);
    return structuredClone(e.value);
  }
  set(key: string, value: V): void {
    this.map.delete(key);
    this.map.set(key, { at: this.nowMs(), value: structuredClone(value) });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next();
      if (oldest.done) break;
      this.map.delete(oldest.value);
    }
  }
  get size(): number {
    return this.map.size;
  }
}

/** 5 Dec (Umesh: the site search opens from the chat): the partners whose programme-search asks also open the site's own search. */
export const SITE_SEARCH_TENANTS_ENV = "VC_SITE_SEARCH_TENANTS";
/** Unset = the Vidysea dev site only (Umesh's decision of 5 Dec); set = exactly that comma-separated list, so an empty value turns it off everywhere. */
export function siteSearchTenantsFromEnv(env: Record<string, string | undefined>): readonly string[] {
  const raw = env[SITE_SEARCH_TENANTS_ENV];
  if (raw === undefined) return ["vidysea-dev"];
  return raw.split(",").map((t) => t.trim()).filter((t) => t !== "");
}

/** What the route hands the writer; the row gets its `seq` (and `_id`) from the writer, never from the client. */
export interface GuestChatLogEntry {
  chatId: string;
  tenant: string;
  q: string;
  a: string;
  sources: unknown[];
  state: string;
  lang: string;
  crisis: boolean;
  at: Date;
}
export interface GuestChatLogWriter {
  append(entry: GuestChatLogEntry): Promise<void>;
  /** True when this tenant's chat id already has rows (seq >= 0; the claim marker does not count). Not used for budgeting any more (G4: every row is charged). */
  hasRows?(chatId: string, tenant: string): Promise<boolean>;
  /** 3 Dec: the newest unclaimed turns of this tenant's chat id, oldest first (see GuestChatHistoryTurn). Absent = nothing is read back. */
  recent?(chatId: string, tenant: string, max: number): Promise<GuestChatHistoryTurn[]>;
}
/**
 * One turn read back: the question, the answer text, and (vidyax retest, 3 Dec) the answer's state and its source links, so the chat box draws a
 * restored answer as it drew the live one (a page button instead of a raw "(/discover)", a note as a note). Nothing else.
 */
export interface GuestChatHistoryTurn {
  q: string;
  a: string;
  state?: GuestChatHistoryState;
  sources?: GuestChatHistorySource[];
}
/** The states a turn is read back with; any other stored state is left out (a crisis turn is never read back at all). */
export const GUEST_CHAT_HISTORY_STATES = ["ok", "no_sourced_answer", "sign_in_required"] as const;
export type GuestChatHistoryState = (typeof GUEST_CHAT_HISTORY_STATES)[number];
/** A source link read back: an https address and its title only. */
export interface GuestChatHistorySource {
  title: string;
  url: string;
}
const historyState = (v: unknown): GuestChatHistoryState | undefined =>
  typeof v === "string" && (GUEST_CHAT_HISTORY_STATES as readonly string[]).includes(v) ? (v as GuestChatHistoryState) : undefined;
const historySources = (v: unknown): GuestChatHistorySource[] => {
  if (!Array.isArray(v)) return [];
  const out: GuestChatHistorySource[] = [];
  for (const s of v.slice(0, GUEST_CHAT_LOG_MAX_SOURCES)) {
    if (typeof s !== "object" || s === null) continue;
    const { title, url, id } = s as { title?: unknown; url?: unknown; id?: unknown };
    // r36 (13 Dec): the engine's link-only page source (a bare path in the text) is not a source of the answer; the read-back carries no
    // id, so it is left out here, and a restored no-source note stays a note.
    if (typeof id === "string" && id.startsWith("pathlynks-page-")) continue;
    if (typeof title !== "string" || !title.trim() || typeof url !== "string" || !/^https:\/\/[^\s]+$/.test(url)) continue;
    out.push({ title: title.slice(0, GUEST_CHAT_LOG_MAX_SOURCE_TEXT), url: url.slice(0, GUEST_CHAT_LOG_MAX_SOURCE_TEXT) });
  }
  return out;
};
/** The wire shape of one read-back turn: q and a always; state and sources only when present. */
export const historyTurnOut = (t: GuestChatHistoryTurn): GuestChatHistoryTurn => {
  const state = historyState(t.state);
  const sources = historySources(t.sources);
  return { q: t.q, a: t.a, ...(state ? { state } : {}), ...(sources.length ? { sources } : {}) };
};

/** At most this many rows are kept per chat id (the writer stops beyond it; the carry-over reads at most this many). */
export const GUEST_CHAT_LOG_MAX_ROWS = 50;
/** The stored question and answer are each cut at this many characters. */
export const GUEST_CHAT_LOG_MAX_TEXT = 4000;
/** The per-tenant, per-instance write budget (crisis turns bypass the rate limiter, so the log needs its own ceiling). */
export const GUEST_CHAT_LOG_BUDGET = { max: 3000, windowMs: 10 * 60 * 1000 } as const;
/** G3: crisis turns skip the IP limiter, so each client gets this many crisis-turn log writes per window (recorded, not peeked). */
export const GUEST_CRISIS_LOG_BUCKET = { max: 5, windowMs: 10 * 60 * 1000, maxKeys: 10000 } as const;
/** F5: the guest usage rows (cost measuring) have their own, much larger per-tenant counter, so log traffic never starves them. */
export const GUEST_USAGE_BUDGET = { max: 5000, windowMs: 10 * 60 * 1000 } as const;

/** The slice of a Mongo collection the writer needs (packages/db `guestChatLogCollection(db)` satisfies it). */
export interface GuestChatLogStore {
  find(filter: Record<string, unknown>): { sort(spec: { seq: -1 }): { limit(n: number): { toArray(): Promise<Array<{ seq: number; claimedBy?: string; state?: string; q?: string; a?: string; crisis?: boolean; sources?: unknown }>> } } };
  insertOne(doc: GuestChatLogDoc): Promise<unknown>;
  findOneAndUpdate(filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $unset: Record<string, ""> }): Promise<unknown>;
  /** F3: the fail-closed step when a row cannot be stripped. */
  deleteOne(filter: Record<string, unknown>): Promise<unknown>;
}

/** E1: a marker in either phase of the erasure sweep. begin, the writer and finish treat both alike: the chat is closed for good. */
const markerErasing = (m: { state?: string } | undefined): boolean => m?.state === "erasing" || m?.state === "erased";

const GUEST_LOG_SEQ_RETRIES = 5;
/** F6: at most this many sources are stored per row, each url and title cut at GUEST_CHAT_LOG_MAX_SOURCE_TEXT characters. */
export const GUEST_CHAT_LOG_MAX_SOURCES = 8;
export const GUEST_CHAT_LOG_MAX_SOURCE_TEXT = 500;

/** The chat-level claim marker's key: tenant-inclusive, so one tenant's claim never touches another's rows and the same id in two tenants cannot collide. */
export const guestClaimMarkerId = (tenant: string, chatId: string): string => `${tenant}:${chatId}:-1`;
/** The marker lives under its own chat id so it never meets a real chat's { chatId, seq } unique index. */
const guestClaimMarkerChatId = (tenant: string, chatId: string): string => `claim:${tenant}:${chatId}`;

const capSources = (sources: unknown[]): unknown[] =>
  sources.slice(0, GUEST_CHAT_LOG_MAX_SOURCES).map((s) => {
    if (typeof s !== "object" || s === null) return s;
    const out: Record<string, unknown> = { ...(s as Record<string, unknown>) };
    for (const k of ["url", "title"]) if (typeof out[k] === "string") out[k] = (out[k] as string).slice(0, GUEST_CHAT_LOG_MAX_SOURCE_TEXT);
    return out;
  });

/**
 * Appends one row with the next `seq` of its chat id (last seq + 1, from 0). The `_id` is `${chatId}:${seq}` and { chatId, seq } is a unique
 * index, so two turns racing for the same seq cannot overwrite each other: the loser gets 11000 and re-reads (bounded retries). The stored field
 * set is exactly GUEST_CHAT_LOG_FIELDS; nothing else from the request (address, user agent, headers) is ever passed in.
 * A chat id that has a claim marker for its tenant takes no more rows, and one chat id holds at most GUEST_CHAT_LOG_MAX_ROWS rows; q and a are cut at
 * GUEST_CHAT_LOG_MAX_TEXT characters, and sources are capped (F6).
 * R1/F2: an append that passed the marker check just before a claim re-checks AFTER its insert; if the marker exists by then, it strips its own row
 * (q, a, sources) and marks it with the claim's value, so no raw text can outlive a claim.
 * F3: if that strip fails it is tried once more, and if it fails again the row is deleted (fail closed): raw text never stays behind a claim.
 */
export function createMongoGuestChatLog(store: GuestChatLogStore): GuestChatLogWriter {
  const markerOf = async (tenant: string, chatId: string) => (await store.find({ _id: guestClaimMarkerId(tenant, chatId) }).sort({ seq: -1 }).limit(1).toArray())[0];
  return {
    async hasRows(chatId, tenant) {
      return (await store.find({ chatId, tenant, seq: { $gte: 0 } }).sort({ seq: -1 }).limit(1).toArray()).length > 0;
    },
    // 3 Dec: a claimed (or erased) chat reads back nothing: its marker exists and its rows have lost their text. Rows up to and including the newest crisis
    // turn are not read back (the chat box starts its context afresh after a crisis reply, so the restored chat does too).
    async recent(chatId, tenant, max) {
      if ((await markerOf(tenant, chatId)) !== undefined) return [];
      const n = Math.max(0, Math.min(Math.floor(max), GUEST_CHAT_LOG_MAX_ROWS));
      if (n === 0) return [];
      const rows = (await store.find({ chatId, tenant, seq: { $gte: 0 }, claimedBy: { $exists: false } }).sort({ seq: -1 }).limit(n).toArray()).reverse();
      const lastCrisis = rows.map((r) => r.crisis === true).lastIndexOf(true);
      return rows.slice(lastCrisis + 1).filter((r) => typeof r.q === "string" && typeof r.a === "string" && r.claimedBy === undefined).map((r) => historyTurnOut({ q: r.q as string, a: r.a as string, state: r.state as GuestChatHistoryState, sources: r.sources as GuestChatHistorySource[] }));
    },
    async append(entry) {
      if ((await markerOf(entry.tenant, entry.chatId)) !== undefined) return;
      for (let attempt = 0; attempt < GUEST_LOG_SEQ_RETRIES; attempt++) {
        const [last] = await store.find({ chatId: entry.chatId, tenant: entry.tenant, seq: { $gte: 0 } }).sort({ seq: -1 }).limit(1).toArray();
        const seq = last === undefined ? 0 : last.seq + 1;
        if (seq >= GUEST_CHAT_LOG_MAX_ROWS) return;
        const _id = `${entry.chatId}:${seq}`;
        try {
          await store.insertOne({
            _id,
            chatId: entry.chatId,
            seq,
            tenant: entry.tenant,
            q: entry.q.slice(0, GUEST_CHAT_LOG_MAX_TEXT),
            a: entry.a.slice(0, GUEST_CHAT_LOG_MAX_TEXT),
            sources: capSources(entry.sources),
            state: entry.state,
            lang: entry.lang,
            crisis: entry.crisis,
            at: entry.at,
          });
        } catch (err) {
          if ((err as { code?: unknown } | null)?.code !== 11000) throw err;
          continue;
        }
        const marker = await markerOf(entry.tenant, entry.chatId);
        if (marker?.claimedBy !== undefined) {
          // E1: while the erasure sweep owns the marker ("erasing" keeps the student's value) the row is stamped "erased", never with the student's value.
          const claimedBy = markerErasing(marker) ? GUEST_CLAIM_ERASED : marker.claimedBy;
          // R1: only a row that is still unclaimed is stamped; one the erasure sweep (or a claim) already settled is left alone
          const strip = () => store.findOneAndUpdate({ _id, claimedBy: { $exists: false } }, { $set: { claimedBy, claimedAt: new Date() }, $unset: { q: "", a: "", sources: "", claimToken: "" } });
          try {
            await strip();
          } catch {
            try {
              await strip();
            } catch {
              await store.deleteOne({ _id });
            }
          }
          // E2: the sweep may have started between that read of the marker and the strip above; look again, and if it has, the row is "erased" and stripped whatever it was stamped with.
          if (!markerErasing(marker) && markerErasing(await markerOf(entry.tenant, entry.chatId))) {
            await store.findOneAndUpdate({ _id }, { $set: { claimedBy: GUEST_CLAIM_ERASED }, $unset: { q: "", a: "", sources: "", claimToken: "", claimedAt: "" } });
          }
        }
        return;
      }
      throw new Error("GuestChatLogSeqConflict");
    },
  };
}

/** What the signed-in turn route needs to carry a guest chat into the account (D-177). */
export type GuestChatBegin =
  | { status: "none" } // no guest rows for this tenant under this id: nothing is written, nothing is carried
  | { status: "taken" } // another account already owns the chat
  | { status: "owned"; token: string; rows: GuestChatLogDoc[] };
export interface GuestChatLogClaimer {
  /**
   * F2 step one. If this tenant has no rows under `chatId`: "none", with no write at all. Otherwise the claim marker is inserted FIRST (insert-only, tenant-inclusive
   * key; a duplicate owned by another account, or an "erased" tombstone left by the erasure sweep (S1), = "taken", nothing copied; a duplicate with this account's own value = a retry that resumes), then EVERY unclaimed row of
   * the chat for `tenant` (at most GUEST_CHAT_LOG_MAX_ROWS, in `seq` order) is returned. G1: there is no per-run row tagging, so two runs of the same account both see
   * the whole chat; copying is idempotent by turn id. A row appended after the marker is stripped by the writer's own re-check.
   * Throws when a store step fails (the caller treats the chat as not carried; every step is safe to repeat).
   */
  begin(input: { chatId: string; tenant: string; claimedBy: string; at: Date }): Promise<GuestChatBegin>;
  /**
   * F2 last step, after the copy. G1: strips q, a and sources from EVERY row of the chat for `tenant` that still has no `claimedBy`, whichever run read it, and marks it
   * claimed; then reports how many rows of the chat still hold text. The caller reports "carried" only when that is 0.
   */
  finish(input: { chatId: string; tenant: string; token?: string; claimedBy: string; at: Date }): Promise<{ remaining: number }>;
  /**
   * G2/H1: a begin whose copy failed. The marker is NOT deleted (that would let another account claim the chat while a sibling run of this account is mid-copy); it is set to
   * state "failed", which this account's next begin resumes and any other account still finds "taken". If a row of the chat is already claimed by this account the chat stays closed.
   */
  abort?(input: { chatId: string; tenant: string; claimedBy: string }): Promise<void>;
}

/** The slice of a Mongo collection the claimer needs (packages/db `guestChatLogCollection(db)` satisfies it). */
export interface GuestChatLogClaimStore {
  find(filter: Record<string, unknown>): { toArray(): Promise<GuestChatLogDoc[]> };
  updateMany(filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $unset?: Record<string, ""> }): Promise<unknown>;
  insertOne(doc: GuestChatLogDoc): Promise<unknown>;
}

const markerDoc = (tenant: string, chatId: string, claimedBy: string, at: Date): GuestChatLogDoc =>
  ({ _id: guestClaimMarkerId(tenant, chatId), chatId: guestClaimMarkerChatId(tenant, chatId), seq: -1, tenant, state: "claimed", lang: "", crisis: false, at, claimedBy, claimedAt: at }) as GuestChatLogDoc;

export function createMongoGuestChatLogClaimer(store: GuestChatLogClaimStore): GuestChatLogClaimer {
  return {
    async begin({ chatId, tenant, claimedBy, at }) {
      const existing = await store.find({ chatId, tenant, seq: { $gte: 0 } }).toArray();
      if (existing.length === 0) return { status: "none" };
      const markerId = guestClaimMarkerId(tenant, chatId);
      try {
        await store.insertOne(markerDoc(tenant, chatId, claimedBy, at));
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code !== 11000) throw err;
        const [marker] = await store.find({ _id: markerId }).toArray();
        // S1/E1: an "erasing" or "erased" marker (the erasure sweep, either phase) is taken for every account, even the one whose value it still carries.
        if (markerErasing(marker) || marker?.claimedBy !== claimedBy) return { status: "taken" };
        // this account's own marker, open or "failed": a retry resumes it
        // E3: only a "failed" marker is resumed, so a sweep phase 1 that lands after the read above is never undone; re-read and stay taken if it did.
        if (marker.state === "failed") {
          await store.updateMany({ _id: markerId, claimedBy, state: "failed" }, { $set: { state: "claimed" } });
          const [now] = await store.find({ _id: markerId }).toArray();
          if (markerErasing(now)) return { status: "taken" };
        }
      }
      const rows = await store.find({ chatId, tenant, seq: { $gte: 0 }, claimedBy: { $exists: false } }).toArray();
      return { status: "owned", token: randomUUID(), rows: rows.sort((x, y) => x.seq - y.seq).slice(0, GUEST_CHAT_LOG_MAX_ROWS) };
    },
    async finish({ chatId, tenant, claimedBy, at }) {
      // The marker should exist (abort keeps it as "failed"); if it is somehow missing put it back (insert-only) so later appends are refused.
      try {
        await store.insertOne(markerDoc(tenant, chatId, claimedBy, at));
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code !== 11000) throw err;
        // S1: the chat was erased while this run was copying: claim nothing (the caller treats a throw as not carried).
        const [marker] = await store.find({ _id: guestClaimMarkerId(tenant, chatId) }).toArray();
        if (markerErasing(marker)) throw new Error("GuestChatErased");
      }
      await store.updateMany({ chatId, tenant, seq: { $gte: 0 }, claimedBy: { $exists: false } }, { $set: { claimedBy, claimedAt: at }, $unset: { q: "", a: "", sources: "", claimToken: "" } });
      // E3: the marker write never touches an "erasing"/"erased" marker, so a sweep phase 1 that lands at any point is kept.
      await store.updateMany({ _id: guestClaimMarkerId(tenant, chatId), claimedBy, state: { $in: ["open", "claimed", "failed"] } }, { $set: { state: "claimed" } });
      // R1(d)/E3: the erasure sweep may have started between the check above and these writes. Re-read the marker after both; if so, the rows just stamped with this student's
      // value go back to "erased" (the sweep's own second pass does the same for rows it sees) and nothing is reported carried.
      const [after] = await store.find({ _id: guestClaimMarkerId(tenant, chatId) }).toArray();
      if (markerErasing(after)) {
        await store.updateMany({ chatId, tenant, seq: { $gte: 0 }, claimedBy }, { $set: { claimedBy: GUEST_CLAIM_ERASED }, $unset: { q: "", a: "", sources: "", claimToken: "", claimedAt: "" } });
        throw new Error("GuestChatErased");
      }
      const left = await store.find({ chatId, tenant, seq: { $gte: 0 }, q: { $exists: true } }).toArray();
      return { remaining: left.length };
    },
    async abort({ chatId, tenant, claimedBy }) {
      const done = await store.find({ chatId, tenant, seq: { $gte: 0 }, claimedBy }).toArray();
      if (done.length > 0) return;
      // E3: abort never turns an "erasing" (or "erased") marker back into a resumable "failed" one.
      await store.updateMany({ _id: guestClaimMarkerId(tenant, chatId), claimedBy, state: { $in: ["open", "claimed", "failed"] } }, { $set: { state: "failed" } });
    },
  };
}

// ---------------------------------------------------------------------------
// The limiter
// ---------------------------------------------------------------------------

export interface AnonymousLimiterOptions {
  limit: number;
  windowMs: number;
  maxKeys: number;
  nowMs: () => number;
}
export type LimiterVerdict = { allowed: true } | { allowed: false; retryAfterSec: number };

/**
 * In-memory sliding-window limiter. Keys are salted SHA-256 digests (the salt is per process and never leaves it), values
 * are request timestamps only: no text, no raw address. A rejected request is not recorded. Expired keys are purged lazily
 * (every 256 checks, when the table is full, and on `sweep()`); there is no timer. A table full of LIVE keys refuses a
 * NEW key (fail closed) and never evicts a live one, so a flood cannot reset another client's budget.
 */
export class AnonymousRateLimiter {
  private readonly salt = randomBytes(16);
  private readonly buckets = new Map<string, number[]>();
  private checks = 0;
  private lastSweepMs = Number.NEGATIVE_INFINITY;

  constructor(private readonly opts: AnonymousLimiterOptions) {
    if (![opts.limit, opts.windowMs, opts.maxKeys].every((n) => Number.isInteger(n) && n >= 1)) throw new RangeError("AnonymousRateLimiter: limit, windowMs and maxKeys must be positive integers");
  }

  /** The salted digest this limiter keys on; the grounded-call budget uses it too, so the raw address is never stored anywhere. */
  keyOf(raw: string | undefined): string {
    return this.digest(raw);
  }

  private digest(raw: string | undefined): string {
    return createHash("sha256").update(this.salt).update(raw ?? "\u0000unknown").digest("base64url");
  }

  check(rawKey: string | undefined): LimiterVerdict {
    const now = this.opts.nowMs();
    if (++this.checks % 256 === 0) this.maybeSweep();
    const key = this.digest(rawKey);
    let stamps = this.buckets.get(key);
    if (stamps) {
      const cutoff = now - this.opts.windowMs;
      while (stamps.length > 0 && stamps[0]! <= cutoff) stamps.shift();
      if (stamps.length === 0) {
        this.buckets.delete(key);
        stamps = undefined;
      }
    }
    if (!stamps) {
      if (this.buckets.size >= this.opts.maxKeys) {
        this.maybeSweep();
        if (this.buckets.size >= this.opts.maxKeys) return { allowed: false, retryAfterSec: Math.ceil(this.opts.windowMs / 1000) };
      }
      stamps = [];
      this.buckets.set(key, stamps);
    }
    if (stamps.length >= this.opts.limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((stamps[0]! + this.opts.windowMs - now) / 1000)) };
    }
    stamps.push(now);
    return { allowed: true };
  }

  /**
   * R5b: would `check` admit this client right now? Reads only: nothing is recorded and no key is allocated. A crisis turn is never limited, so the guest log uses this
   * to write a crisis turn only for a client that a normal turn would have admitted.
   */
  peek(rawKey: string | undefined): boolean {
    const now = this.opts.nowMs();
    const stamps = this.buckets.get(this.digest(rawKey));
    const live = stamps ? stamps.filter((t) => t > now - this.opts.windowMs).length : 0;
    if (live === 0) return stamps !== undefined || this.buckets.size < this.opts.maxKeys;
    return live < this.opts.limit;
  }

  /** Rate-limited sweep (U7 repair 4): a flood of new keys against a full table cannot make every request O(n). */
  private maybeSweep(): void {
    const now = this.opts.nowMs();
    if (now - this.lastSweepMs < MIN_SWEEP_INTERVAL_MS) return;
    this.lastSweepMs = now;
    this.sweep();
  }

  /** Drops every key whose newest request is outside the window (TTL). */
  sweep(): void {
    const cutoff = this.opts.nowMs() - this.opts.windowMs;
    for (const [key, stamps] of this.buckets) if (stamps.length === 0 || stamps[stamps.length - 1]! <= cutoff) this.buckets.delete(key);
  }

  size(): number {
    return this.buckets.size;
  }
}

// ---------------------------------------------------------------------------
// Dependencies and construction
// ---------------------------------------------------------------------------

export type AnonymousLogLine =
  | { level: "error"; event: "api_request_failed"; status: number; error: string; ts: string; partnerId?: string }
  | { level: "info"; event: "anonymous_partner_turn"; partnerId: string; state: string; ts: string; ms?: number; basis?: string; stages?: Partial<Record<TurnStage, number>> }
  | { level: "error"; event: "anonymous_counter_failed"; kind: string; ts: string }
  | { level: "error"; event: "guest_chat_log_failed"; ts: string }
  | { level: "warn"; event: "guest_chat_log_skipped"; ts: string }
  | { level: "warn"; event: "guest_chat_log_disabled"; ts: string }
  | { level: "warn"; event: "guest_cache_disabled"; reason: "safety_screen_on"; ts: string }
  | { level: "error"; event: "guest_chat_history_failed"; ts: string }
  | { level: "error"; event: "anonymous_usage_failed"; ts: string }
  | { level: "error"; event: "anonymous_forbidden_write"; write: string; ts: string }
  | { level: "warn"; event: "anonymous_client_key_missing"; ts: string };

/**
 * Everything the anonymous handler may be built with. There is deliberately no Db, checkpointer, outbox or tracer here.
 */
export interface AnonymousApiDeps {
  /** Only `searchKb` is ever called (the handler hands the graph a port with that one method). */
  kb: Pick<StudentKbPort, "searchKb">;
  provider: LlmProvider;
  skillsDir: string;
  speakers: SpeakersFile;
  /** The single permitted writer: a text-free aggregate counter. */
  counter: AnonymousCounterWriter;
  /**
   * D-177: the guest chat log writer. Used only for a keyed partner turn whose partner id is listed in VC_GUEST_LOG_TENANTS (read from the route's env when
   * the handler is built) and whose request carries a valid chatId. Absent, or the variable unset/empty = nothing is written beyond the counter.
   * A failed or slow write is logged (no text) and never fails or holds the answer.
   */
  chatLog?: GuestChatLogWriter;
  /** Test hook: receives each fire-and-forget log write so a test can await it. Production leaves it unset. */
  onChatLogWrite?: (pending: Promise<void>) => void;
  /** Overrides GUEST_CHAT_LOG_BUDGET (tests). */
  chatLogBudget?: { max: number; windowMs: number };
  /** Overrides the key capacity of the crisis-turn log bucket (tests). */
  crisisLogBucketMaxKeys?: number;
  /** Overrides GUEST_USAGE_BUDGET (tests). */
  usageBudget?: { max: number; windowMs: number };
  /**
   * D-181: where a guest answer's text-free usage row goes (mode "guest", no student key, no chat id, no text). Independent of VC_GUEST_LOG_TENANTS: cost is
   * measured for every guest turn. Absent = nothing is recorded. Fire-and-forget; a failure is logged without text and never touches the answer.
   */
  usage?: TurnUsageSink;
  /** w13 test hook: filled with the guest answer cache when it is on (read only use, e.g. to count entries). */
  guestCacheRef?: { cache?: { readonly size: number } };
  /**
   * P1 LK7: the LK5 model safety screen. Absent = no screen (the default, see ANONYMOUS_SAFETY_SCREEN_ENV). Supplying it turns the screen ON for
   * anonymous turns. There is deliberately no language-detector option: the anonymous route never sends a text to a model to classify its language.
   */
  safetyScreen?: Omit<NonNullable<StudentGraphDeps["safetyScreen"]>, "anonymous" | "authenticated"> & {
    /**
     * p1-nosource-grounded G5: "all" (default) screens every cleared anonymous turn; "no_source" screens only a turn that reaches the no-source reply,
     * before anything is sent to a model or the web (the production default when VC_ANONYMOUS_SAFETY_SCREEN is not "true").
     */
    scope?: "all" | "no_source";
  };
  /**
   * 30 Nov "help, then tell": the public PathLynks Career Library search (VC_PATHLYNKS_LIBRARY_URL). Used only for a `pathlynks-preprod` partner turn whose
   * question passes the engine's career-library gate; it receives the cleaned career words only (an interests ask reads the category list, with no terms). Absent = those turns stay sign_in_required.
   */
  careerLibrary?: StudentGraphDeps["careerLibrary"];
  /** Second owner decision, 30 Nov 2026: the guest-privacy judge for pathlynks-preprod and vidysea-dev guests (see StudentGraphDeps.guestPrivacyJudge). */
  guestPrivacyJudge?: StudentGraphDeps["guestPrivacyJudge"];
  /** W14: the "understand" step (shadow by default for the two test tenants, see StudentGraphDeps.understand). Absent = off. */
  understand?: StudentGraphDeps["understand"];
  /** p1-nosource-grounded G1: Gemini with Google Search grounding for a no-source question (VC_GROUNDING=gemini). It receives the redacted question only. Absent = off. */
  grounding?: GroundedAnswerer;
  /** H6: per-client and per-day cap on grounded calls (and the spend guard). Over a cap the turn falls back to the model-only guidance. Absent = uncapped. */
  groundingBudget?: GroundingBudget;
  /** 5 Dec: partners whose programme-search asks also open the site's own search (StudentGraphDeps.siteSearchTenants, from VC_SITE_SEARCH_TENANTS). */
  siteSearchTenants?: readonly string[];
  /** 7 Dec: the site's own search, read before a programme-search answer (StudentGraphDeps.siteSearch). Absent = off. */
  siteSearch?: StudentGraphDeps["siteSearch"];
  config?: Partial<StudentGraphConfig>;
  /** Per-deployment override of the D-088 limits (only `anonymousRequestsPerMinute` is read). */
  limits?: Parameters<typeof resolveLimits>[0];
  /** A counter write not finished by this deadline counts as failed (default DEFAULT_COUNTER_DEADLINE_MS). */
  counterDeadlineMs?: number;
  /** Tests inject a limiter; default: 10 requests per minute per client. */
  limiter?: AnonymousRateLimiter;
  /** The guest read-back's own limiter; default GUEST_HISTORY_REQUESTS_PER_MINUTE per partner and client. */
  historyLimiter?: AnonymousRateLimiter;
  now?: () => Date;
  nowMs?: () => number;
  /** The time one guest turn may use (ms); default VC_TURN_DEADLINE_MS or 25 s, like a signed-in turn. */
  turnDeadlineMs?: number;
  /** The limiter key source. Default: the socket peer address through `normalizeClientAddress`. Behind a proxy the deployment supplies its own. */
  clientKey?: (req: ApiRequest) => string | undefined;
  /** Text-free server-side failure log. Default: one JSON line on stderr. */
  log?: (line: AnonymousLogLine) => void;
  /**
   * pc-partner-keys K2 (D-111): the partner registry. With it, an `X-VC-Key` header is checked (a malformed, unknown or revoked key is one uniform 401, before the body
   * is read), the limit becomes per partner AND client, and the partner id reaches the usage count and the log (never the text). Absent: a key header is refused
   * (fail closed) and the route behaves exactly as before. Nothing partner-related is ever stored with a turn.
   */
  partners?: Pick<PartnerRegistry, "authenticate" | "noteTurn">;
  /** K2: VC_PARTNER_KEY_REQUIRED. True: a request with no key is a 401. Default false (a keyless visitor is unchanged). */
  partnerKeyRequired?: boolean;
}

export interface AnonymousRouteConfig {
  /** From `anonymousEnabledFromEnv`. False -> `createAnonymousApi` builds nothing. */
  enabled: boolean;
  gatesDir: string;
  /** Gate evaluation clock and approver (tests); defaults as assertGoLive. */
  now?: Date;
  approver?: string;
  /** Environment checked for LangChain/LangSmith tracing switches. Default: process.env. */
  env?: Record<string, string | undefined>;
}

const TRACING_VARS = ["LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2"] as const;

function assertNoTracing(env: Record<string, string | undefined>): void {
  for (const name of TRACING_VARS) {
    if (/^(true|1|yes|on)$/i.test(env[name]?.trim() ?? "")) {
      throw new AnonymousConfigError(`${name} switches request tracing on; anonymous mode stores and traces no student text, so the route will not start`);
    }
  }
}

/** Rejects when `p` has not settled within `ms`. The late result (or rejection) of `p` is ignored, never unhandled. */
function withDeadline(p: Promise<void>, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("AnonymousCounterTimeout")), ms);
    p.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * U7 repair 3: the limiter key source. IPv4-mapped IPv6 (::ffff:a.b.c.d, and its hex form) is the IPv4 address; any other IPv6
 * address is reduced to its /64 prefix (a client controls the low 64 bits, so rotating them must not buy a fresh budget or fill
 * the table); a zone id is dropped. An unparseable value is kept verbatim (one shared bucket; never throws).
 */
export function normalizeClientAddress(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  let a = raw.trim();
  const zone = a.indexOf("%");
  if (zone >= 0) a = a.slice(0, zone);
  if (isIP(a) === 4) return a;
  if (isIP(a) !== 6) return raw;
  const groups = expandIpv6(a);
  if (!groups) return raw;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return `${groups[6]! >> 8}.${groups[6]! & 255}.${groups[7]! >> 8}.${groups[7]! & 255}`;
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(":")}::/64`;
}

function expandIpv6(a: string): number[] | undefined {
  let text = a;
  if (text.includes(".")) {
    const colon = text.lastIndexOf(":");
    const v4 = text.slice(colon + 1).split(".").map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return undefined;
    text = `${text.slice(0, colon + 1)}${((v4[0]! << 8) | v4[1]!).toString(16)}:${((v4[2]! << 8) | v4[3]!).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const part = (s: string) => (s === "" ? [] : s.split(":"));
  const head = part(halves[0]!);
  const tail = halves.length === 2 ? part(halves[1]!) : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? fill !== 0 : fill < 0) return undefined;
  const all = [...head, ...Array<string>(fill).fill("0"), ...tail].map((h) => parseInt(h, 16));
  return all.length === 8 && all.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? all : undefined;
}

function defaultLog(line: AnonymousLogLine): void {
  // eslint-disable-next-line no-console
  console.error(JSON.stringify(line));
}

/** H6: the client the current anonymous turn belongs to, read by the shared grounded-call budget (the graph deps are built once, not per request). */
const groundingClient = new AsyncLocalStorage<string>();

/** The U6 graph deps for anonymous mode: search-only KB, one counter writer, throwing proxies for every other port. */
export function buildAnonymousGraphDeps(deps: AnonymousApiDeps, onForbidden?: (port: string) => void): StudentGraphDeps {
  const log = deps.log ?? defaultLog;
  const forbidden = (port: string) => async (): Promise<never> => {
    onForbidden?.(port);
    throw new AnonymousForbiddenWriteError(port);
  };
  return {
    // A fresh object with ONE method: even a caller that passes a full KB client cannot reach /ask or get_session.
    kb: { searchKb: (query: string) => deps.kb.searchKb(query) },
    provider: deps.provider,
    skillsDir: deps.skillsDir,
    speakers: deps.speakers,
    ...(deps.config ? { config: deps.config } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.safetyScreen
      ? (() => {
          const { scope, ...screen } = deps.safetyScreen;
          return { safetyScreen: { ...screen, anonymous: scope === "no_source" ? ("no_source" as const) : true, authenticated: false } };
        })()
      : {}),
    ...(deps.grounding ? { grounding: deps.groundingBudget ? deps.groundingBudget.bind(deps.grounding, () => groundingClient.getStore() ?? "unknown") : deps.grounding } : {}),
    ...(deps.careerLibrary ? { careerLibrary: { search: (terms: string) => deps.careerLibrary!.search(terms), categories: () => deps.careerLibrary!.categories() } } : {}),
    ...(deps.guestPrivacyJudge ? { guestPrivacyJudge: deps.guestPrivacyJudge } : {}),
    ...(deps.understand ? { understand: deps.understand } : {}),
    ...(deps.siteSearchTenants ? { siteSearchTenants: deps.siteSearchTenants } : {}),
    ...(deps.siteSearch ? { siteSearch: deps.siteSearch } : {}),
    recordGap: forbidden("recordGap"),
    logFlag: forbidden("logFlag"),
    escalate: forbidden("escalate"),
    // U7 repair 1/B: EVERY counter await (crisis, sign-in, answered, no-answer) is bounded; a timeout is a failed write (safeWrite in the graph).
    countAnonymous: (kind) => withDeadline(Promise.resolve().then(() => deps.counter.increment(kind)), deps.counterDeadlineMs ?? DEFAULT_COUNTER_DEADLINE_MS),
    hasPriorFlag: async () => false,
    onWriteError: (write) => {
      const ts = new Date().toISOString();
      try {
        if (write.startsWith("counter:")) log({ level: "error", event: "anonymous_counter_failed", kind: write.slice("counter:".length), ts });
        else log({ level: "error", event: "anonymous_forbidden_write", write, ts });
      } catch {
        // a failing logger must not fail the turn
      }
    },
  };
}

/**
 * Builds the anonymous handler, or `undefined` when `route.enabled` is false (then nothing is built and the path is an
 * ordinary 404). When enabled it first requires the A20 go-live gate (throws GoLiveRefusedError) and an environment with
 * request tracing off, then compiles the graph so a configuration error surfaces at start, not on the first request.
 */
export function createAnonymousApi(deps: AnonymousApiDeps, route: AnonymousRouteConfig): ApiHandler | undefined {
  if (!route.enabled) return undefined;
  // pc-hardening-5 G2 (the anonymous twin of pc-hardening-3 K3 / pc-hardening-4 P1): with B13 now failing closed without an approver, the approver comes from the env the caller passed (the one startApi
  // reads everything else from); process.env is the fallback only when no env was passed. The "" (never undefined) stops assertGoLive from re-reading process.env itself.
  const env = route.env ?? process.env;
  assertGoLive(route.gatesDir, "anonymous", route.now, route.approver ?? env[GATE_APPROVER_ENV] ?? "");
  assertNoTracing(env);
  const graphDeps = buildAnonymousGraphDeps(deps);
  compileStudentGraph(graphDeps);
  const log = deps.log ?? defaultLog;
  const turnDeadlineMs = deps.turnDeadlineMs ?? turnDeadlineFrom(env);
  // D-177: read once, at build time, from the same env the tracing check uses. Empty = the guest chat log is off.
  // F4: a log tenant needs a usable claim key (VC_GUEST_CLAIM_KEY, at least MIN_AUDIT_HMAC_KEY_LENGTH characters): without it a chat could never be claimed, so nothing is
  // logged at all (no rows), and the route says so once, here, at build time.
  const claimKey = env.VC_GUEST_CLAIM_KEY;
  const claimKeyOk = typeof claimKey === "string" && claimKey.length >= MIN_AUDIT_HMAC_KEY_LENGTH;
  const guestLogTenants = claimKeyOk ? guestLogTenantsFromEnv(env) : new Set<string>();
  if (!claimKeyOk && guestLogTenantsFromEnv(env).size > 0) {
    try {
      log({ level: "warn", event: "guest_chat_log_disabled", ts: new Date().toISOString() });
    } catch {
      // never fail the start because the logger failed
    }
  }
  const guestCacheTenants = guestCacheTenantsFromEnv(env);
  // w13 review: the LK5 model safety screen runs inside the engine; a hit would skip it, so with it on the cache refuses to run.
  const screenOn = deps.safetyScreen !== undefined || anonymousSafetyScreenFromEnv(env);
  if (screenOn && guestCacheTenants.size > 0) {
    try {
      log({ level: "warn", event: "guest_cache_disabled", reason: "safety_screen_on", ts: new Date().toISOString() });
    } catch {
      // never fail the start because the logger failed
    }
  }
  const guestCache = guestCacheTenants.size > 0 && !screenOn ? new GuestAnswerCache<GuestCacheEntry>(Math.min(GUEST_CACHE_MAX_TTL_MS, positiveInt(env[GUEST_CACHE_TTL_ENV], GUEST_CACHE_DEFAULT_TTL_MS)), Math.min(GUEST_CACHE_HARD_MAX, positiveInt(env[GUEST_CACHE_MAX_ENV], GUEST_CACHE_DEFAULT_MAX)), deps.nowMs ?? Date.now) : undefined;
  if (deps.guestCacheRef !== undefined && guestCache !== undefined) deps.guestCacheRef.cache = guestCache;
  const logBudget = new Map<string, { start: number; count: number }>();
  const usageBudgetState = new Map<string, { start: number; count: number }>();
  const crisisLogBucket = new Map<string, { start: number; count: number }>();
  const crisisMaxKeys = deps.crisisLogBucketMaxKeys ?? GUEST_CRISIS_LOG_BUCKET.maxKeys;
  const limiter =
    deps.limiter ??
    new AnonymousRateLimiter({
      limit: resolveLimits(deps.limits).anonymousRequestsPerMinute,
      windowMs: ANONYMOUS_WINDOW_MS,
      maxKeys: ANONYMOUS_MAX_LIMITER_KEYS,
      nowMs: deps.nowMs ?? Date.now,
    });
  const historyLimiter =
    deps.historyLimiter ??
    new AnonymousRateLimiter({
      limit: GUEST_HISTORY_REQUESTS_PER_MINUTE,
      windowMs: ANONYMOUS_WINDOW_MS,
      maxKeys: ANONYMOUS_MAX_LIMITER_KEYS,
      nowMs: deps.nowMs ?? Date.now,
    });
  const clientKey = deps.clientKey ?? ((req: ApiRequest) => normalizeClientAddress(req.remoteAddress));
  let missingKeyLogged = false;
  // Every non-200 body carries the static helpline (AI review A): a student in distress who meets any refusal still sees it.
  const fail = (status: number, error: string, headers?: Record<string, string>) => respond(status, { error, helpline: TELE_MANAS_LINE }, headers);

  // 3 Dec: the guest chat box reads its own chat back after a page change (ANONYMOUS_HISTORY_PATH). A page key is required; the body is {chatId} and nothing else.
  // A tenant without the guest log, a missing reader, or a failed read is {turns: []} (the chat box then simply reopens empty), never an error the visitor sees.
  const readHistory = async (req: ApiRequest, partnerId: string | undefined, bucketKey: (raw: string | undefined) => string | undefined) => {
    if (partnerId === undefined) return respond(401, { error: "unauthorized", helpline: TELE_MANAS_LINE }, { "www-authenticate": 'Bearer realm="vc-api"' });
    let raw: string;
    try {
      raw = await req.readBody(1024);
    } catch (err) {
      if (err instanceof BodyTooLargeError) return fail(413, "body_too_large");
      throw err;
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return fail(400, "invalid_request");
    }
    if (typeof json !== "object" || json === null || Array.isArray(json)) return fail(400, "invalid_request");
    const keys = Object.keys(json);
    const chatId = (json as { chatId?: unknown }).chatId;
    if (keys.length !== 1 || keys[0] !== "chatId" || typeof chatId !== "string" || !GUEST_CHAT_ID_PATTERN.test(chatId)) return fail(400, "invalid_request");
    const verdict = historyLimiter.check(bucketKey(clientKey(req)));
    if (!verdict.allowed) return fail(429, "rate_limited", { "retry-after": String(verdict.retryAfterSec) });
    const noStore = { "cache-control": "no-store" };
    if (!guestLogTenants.has(partnerId) || deps.chatLog?.recent === undefined) return respond(200, { turns: [] }, noStore);
    let turns: GuestChatHistoryTurn[];
    try {
      turns = await deps.chatLog.recent(chatId, partnerId, GUEST_CHAT_HISTORY_MAX);
    } catch {
      try {
        log({ level: "error", event: "guest_chat_history_failed", ts: new Date().toISOString() });
      } catch {
        // a failing logger must not fail the read
      }
      turns = [];
    }
    return respond(200, { turns: turns.slice(-GUEST_CHAT_HISTORY_MAX).map(historyTurnOut) }, noStore);
  };

  const handle = async (req: ApiRequest, onLead?: (lead: { text: string; tools: { label: string; url: string }[] }) => void): Promise<ApiResponse> => {
    let partnerId: string | undefined;
    try {
      let target: URL;
      try {
        target = new URL(req.url, "http://vc-api.invalid");
      } catch {
        return fail(400, "invalid_request");
      }
      const historyRead = target.pathname === ANONYMOUS_HISTORY_PATH;
      if (target.pathname !== ANONYMOUS_PATH && !historyRead) return respond(404, { error: "not_found" });
      if (req.method.toUpperCase() !== "POST") return fail(405, "method_not_allowed", { allow: "POST" });

      // K2: the partner key, before the body is read. One 401 for every bad key (malformed, blank, repeated, unknown, revoked, wrong secret, or no registry).
      const presented = partnerKeyFromRequest(req);
      if (presented.kind !== "none" || deps.partnerKeyRequired === true) {
        let who: Awaited<ReturnType<PartnerRegistry["authenticate"]>>;
        try {
          who = presented.kind === "key" && deps.partners ? await deps.partners.authenticate(presented.key, "pub") : undefined;
        } catch (err) {
          if (err instanceof PartnerRegistryUnavailableError) return fail(503, "partner_registry_unavailable");
          throw err;
        }
        // A page key is public, so from a browser it is good only for the partner's own site: an Origin header that is absent from the partner's list (or repeated) is the same 401.
        // No Origin header = not a browser (a script already holds the key and could send any Origin it likes, so this is a browser-side control, not a secret).
        const origin = singleHeader(req.headers, "origin");
        if (!who || (origin !== undefined && (typeof origin !== "string" || !who.allowedOrigins.includes(origin)))) return respond(401, { error: "unauthorized", helpline: TELE_MANAS_LINE }, { "www-authenticate": 'Bearer realm="vc-api"' });
        partnerId = who.partnerId;
      }
      // K2: with a key the limit (and the grounded-call budget) is per partner AND client; without one the key is the client alone, exactly as before.
      const bucketKey = (raw: string | undefined): string | undefined => (partnerId === undefined ? raw : `${partnerId}\u0000${raw ?? ""}`);
      if (historyRead) return await readHistory(req, partnerId, bucketKey);

      let raw: string;
      try {
        raw = await req.readBody(MAX_ANONYMOUS_BODY_BYTES);
      } catch (err) {
        if (err instanceof BodyTooLargeError) return fail(413, "body_too_large");
        throw err;
      }
      if (Buffer.byteLength(raw, "utf8") > MAX_ANONYMOUS_BODY_BYTES) return fail(413, "body_too_large");

      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        return fail(400, "invalid_request");
      }
      // The body is {"text": <string>} plus the schema's optional fields (AnonymousTurnOptionsSchema: invite). Length is the graph's call (an over-long
      // crisis message must still be scanned before it is refused, U6h L5), so it is not checked here. Any other field, including a tenant or student id, is refused.
      if (typeof json !== "object" || json === null || Array.isArray(json)) return fail(400, "invalid_request");
      const { text, chatId: suppliedChatId, ...restWithPage } = json as { text?: unknown; chatId?: unknown } & Record<string, unknown>;
      // Side-by-side: the page is read apart from the options, so a bad one is dropped and never turns a turn into a 400.
      const { rest, page } = splitPageField(restWithPage);
      if (typeof text !== "string") return fail(400, "invalid_request");
      // D-177: a chat id is never a reason to refuse a turn. Only a 16-64 character [A-Za-z0-9_-] string counts; anything else is "no chat id".
      const chatId = typeof suppliedChatId === "string" && GUEST_CHAT_ID_PATTERN.test(suppliedChatId) ? suppliedChatId : undefined;
      // ISS-350 (D-104): the crisis exemption comes before the shape check. A body with extra keys whose text is a crisis or concern phrase is still
      // answered (from `text` alone; the extra keys are never read or kept). One scan serves this check and the limiter exemption below.
      const level = crisisGuard(text).level;
      const options = AnonymousTurnOptionsSchema.safeParse(rest);
      if (!options.success && level === "none") return fail(400, "invalid_request");
      // 30 Nov unit 2: invite:false = no sign-in invitation in the reply. A crisis text with malformed options is answered with the defaults.
      const invite = options.success ? options.data.invite : true;

      // AI review A: a crisis message is never rate limited. The scan runs on the FULL text before the limiter is consulted; the graph
      // then answers it with the fixed message (no model, no KB, one text-free counter write), so it costs nothing worth limiting.
      if (level === "none") {
        const verdict = limiter.check(bucketKey(clientKey(req)));
        if (!verdict.allowed) return fail(429, "rate_limited", { "retry-after": String(verdict.retryAfterSec) });
      }

      // Scorecard 1 Dec late (latency): the turn time goes into the text-free log line (a number and the answer basis only).
      const turnStart = Date.now();
      // Speed batch (3 Dec): how long each step of this turn took (closed step names, whole ms; a repeated step is summed). Log only, text-free.
      const stages: Partial<Record<TurnStage, number>> = {};
      const probe: StudentTurnProbe = {
        // 24 Dec (T-24 took 64 s): without it each web and model step kept its own full limit and the limits added up.
        remainingMs: () => turnDeadlineMs - (Date.now() - turnStart),
        stage: (name, ms) => {
          if ((TURN_STAGES as readonly string[]).includes(name) && Number.isFinite(ms)) stages[name] = (stages[name] ?? 0) + Math.max(0, Math.round(ms));
        },
        // B2-1 step 1: only a streaming guest turn asks for the lead line; it is never stored or logged here.
        ...(onLead !== undefined && !historyRead ? { onLead } : {}),
      };
      let result!: Awaited<ReturnType<typeof runStudentTurn>>;
      let cacheKey: string | undefined;
      let cacheHit = false;
      let usageMeter: { inputTokens: number; outputTokens: number; costUsd: number } | undefined;
      try {
        // F3: the grounded-call budget is keyed on the limiter's salted digest, not the raw address. A request with no usable key falls back to ONE
        // shared (fail-safe, still capped) bucket and says so once in the text-free log, so the missing key does not go unnoticed.
        const rawKey = clientKey(req);
        if (!rawKey && !missingKeyLogged) {
          missingKeyLogged = true;
          try {
            log({ level: "warn", event: "anonymous_client_key_missing", ts: new Date().toISOString() });
          } catch {
            // never fail the response because the logger failed
          }
        }
        // 30 Nov (coordinator, after review I): the production partner id "pathlynks" stays unmapped (no publicPartner = the strict
        // no-partner classifier), so production visitors never get preprod page links or the preprod Career Library. Follow-up: a
        // production PathLynks link set, then map "pathlynks" to it with the same guest gate.
        const publicPartner = partnerId === "pathlynks-preprod" || partnerId === "vidysea-dev" ? partnerId : undefined;
        const hints = publicPartner === "pathlynks-preprod" ? target.searchParams.getAll("vcPage") : [];
        const publicPage = hints.length === 1 ? PATHLYNKS_PUBLIC_PAGE_IDS.find((id) => id === hints[0]) : undefined;
        const runGraph = () => groundingClient.run(limiter.keyOf(bucketKey(rawKey || undefined)), () =>
          runStudentTurn(graphDeps, {
            mode: "anonymous",
            text,
            ...(publicPartner === undefined ? {} : { publicPartner }),
            ...(publicPage === undefined ? {} : { publicPage }),
            ...(invite === false ? { invite: false } : {}),
            // Side-by-side: the page and the outcome flag reach the graph only for the two guest partners, and are never logged or stored here.
            ...(publicPartner !== undefined && page !== undefined ? { page } : {}),
            ...(publicPartner !== undefined && options.success && options.data.outcome ? { outcome: true as const } : {}),
            // Unit 3 (e): context reaches the graph only for the two guest partners; no partner and "pathlynks" ignore it. Never logged here.
            ...(publicPartner !== undefined && options.success && options.data.context?.length ? { context: options.data.context } : {}),
          }, probe));
        // w13: the guest answer cache. The lookup sits AFTER the safety screen that is run here: `level` (crisisGuard on the full text, above) must be "none" and
        // stressSignal must be false, else the turn goes to the engine, which answers it. Only a first-turn, context-free, unmasked question of a listed tenant is looked up.
        const cacheTenant = partnerId ?? "public";
        if (guestCache !== undefined && guestCacheTenants.has(cacheTenant) && !guestCacheSkipped({ page, outcome: options.success ? options.data.outcome : undefined, mode: String(resolveUnderstandMode(publicPartner, deps.understand?.env ?? {})), understand: deps.understand !== undefined }) && level === "none" && text.length <= MAX_STUDENT_TEXT && !stressSignal(text) && !(options.success && options.data.context?.length)) {
          const redacted = guestModelQuestion(text, deps.speakers);
          if (redacted === text && maskGuestIdentifiers(text).spans.length === 0 && classifyQuestion(text).class === "generic") {
            const q = guestCacheQuestion(redacted);
            if (q !== "" && !timeSensitiveQuestion(q)) {
              const lang = detectLanguageOffline(text).lang;
              cacheKey = GuestAnswerCache.keyOf(cacheTenant, lang, invite !== false, publicPage, q);
              const hit = guestCache.get(cacheKey);
              if (hit !== undefined) {
                // A hit costs no model or KB call; it is still counted as an answered guest turn.
                try {
                  await withDeadline(Promise.resolve().then(() => deps.counter.increment("answered")), deps.counterDeadlineMs ?? DEFAULT_COUNTER_DEADLINE_MS);
                } catch {
                  try { log({ level: "error", event: "anonymous_counter_failed", kind: "answered", ts: new Date().toISOString() }); } catch { /* never fail the turn */ }
                }
                cacheHit = true;
                usageMeter = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
                const h = hit.response;
                result = { response: { state: h.state, ...(h.message !== undefined ? { message: h.message } : {}), claims: h.claims, sources: h.sources, ...(h.answerBasis !== undefined ? { answerBasis: h.answerBasis } : {}), ...(h.signInSuggested === true ? { signInSuggested: true as const } : {}), ...(h.ui !== undefined ? { ui: h.ui } : {}), ...(h.hostAction !== undefined ? { hostAction: h.hostAction } : {}) }, claimSourceKinds: hit.claimSourceKinds, ...(hit.replyLang !== undefined ? { replyLang: hit.replyLang } : {}), ...(hit.detectedLang !== undefined ? { detectedLang: hit.detectedLang } : {}) } as never;
              }
            }
          }
        }
        if (!cacheHit) result = deps.usage ? await deps.usage.scope((m) => { usageMeter = m; return runGraph(); }) : await runGraph();
      } catch (err) {
        if (err instanceof StudentInputInvalidError) return fail(400, "invalid_request");
        throw err;
      }
      const r = result.response;
      const parsed = AnonymousTurnResponseSchema.safeParse({ state: r.state, ...(r.message !== undefined ? { message: r.message } : {}), claims: r.claims, sources: r.sources, ...(r.answerBasis !== undefined ? { answerBasis: r.answerBasis } : {}), ...(r.signInSuggested === true ? { signInSuggested: true as const } : {}), ...(r.ui !== undefined ? { ui: r.ui } : {}), ...(r.hostAction !== undefined ? { hostAction: r.hostAction } : {}) });
      if (!parsed.success) throw new TypeError("AnonymousResponseInvalid");
      // w13: store only a clean, sourced, unescalated answer of a screened, unmasked, context-free question (cacheKey is set only for those).
      if (guestCache !== undefined && cacheKey !== undefined && !cacheHit && parsed.data.state === "ok" && parsed.data.answerBasis !== "web" && parsed.data.sources.length > 0 && result.retryable !== true && (result.guardLevel === undefined || result.guardLevel === "none") && !/14416|Tele-MANAS/iu.test(parsed.data.message ?? "")) {
        const entry: GuestCacheEntry = { response: parsed.data, replyLang: result.replyLang, detectedLang: result.detectedLang, claimSourceKinds: result.claimSourceKinds };
        if (JSON.stringify(entry).length <= GUEST_CACHE_MAX_ENTRY_BYTES) guestCache.set(cacheKey, entry);
      }
      const safeLog = (line: AnonymousLogLine) => {
        try {
          log(line);
        } catch {
          // a failing logger must not fail the turn
        }
      };
      // D-177 / D-181: the guest log row and the guest usage row. Both are fire-and-forget (the answer never waits) and text-free on failure. Every log ROW costs one slot of the
      // tenant's log budget (G4; the 50-row per-chat cap stays), and every usage row one slot of its own, larger budget (F5). A crisis turn skips the IP limiter, so its log row is
      // written only when that limiter would have admitted the client AND the client's small crisis bucket (G3) has room.
      const wantLog = deps.chatLog !== undefined && chatId !== undefined && partnerId !== undefined && guestLogTenants.has(partnerId);
      const wantUsage = deps.usage !== undefined && usageMeter !== undefined;
      if (wantLog || wantUsage) {
        const tenantKey = partnerId ?? "public";
        const deadlineMs = deps.counterDeadlineMs ?? DEFAULT_COUNTER_DEADLINE_MS;
        const track = (write: Promise<void>) => {
          try {
            deps.onChatLogWrite?.(write);
          } catch {
            // a test hook only
          }
        };
        // G3: a crisis turn skips the IP limiter, so it also draws on a small per-client bucket (recorded here, not peeked): one client cannot burn the tenant's budget.
        const crisisBucketOk = (): boolean => {
          if (level === "none") return true;
          const nowMs = (deps.now ?? (() => new Date()))().getTime();
          const k = limiter.keyOf(bucketKey(clientKey(req)));
          let slot = crisisLogBucket.get(k);
          if (slot === undefined || nowMs - slot.start >= GUEST_CRISIS_LOG_BUCKET.windowMs || nowMs < slot.start) {
            // H5/N1: when the map is full the LEAST RECENTLY USED key is evicted (Map order = recency, see the re-insert below), never a refusal: a flood of fresh keys cannot lock real guests out.
            if (slot === undefined && crisisLogBucket.size >= crisisMaxKeys) {
              for (const [key, v] of crisisLogBucket) if (nowMs - v.start >= GUEST_CRISIS_LOG_BUCKET.windowMs) crisisLogBucket.delete(key);
              while (crisisLogBucket.size >= crisisMaxKeys) {
                const oldest = crisisLogBucket.keys().next();
                if (oldest.done) break;
                crisisLogBucket.delete(oldest.value);
              }
            }
            slot = { start: nowMs, count: 0 };
            crisisLogBucket.set(k, slot);
          }
          // N1: every hit (allowed or refused) moves the key to the back of the Map, so the front is always the least recently used.
          crisisLogBucket.delete(k);
          crisisLogBucket.set(k, slot);
          if (slot.count >= GUEST_CRISIS_LOG_BUCKET.max) return false;
          slot.count += 1;
          return true;
        };
        if (level !== "none" && !limiter.peek(bucketKey(clientKey(req)))) {
          safeLog({ level: "warn", event: "guest_chat_log_skipped", ts: new Date().toISOString() });
        } else {
          const logAllowed = wantLog && (crisisBucketOk() || (safeLog({ level: "warn", event: "guest_chat_log_skipped", ts: new Date().toISOString() }), false));
          // G4: every logged ROW costs one slot of the tenant's budget (the 50-row per-chat cap stays); the usage rows are charged to their own counter.
          const charge = (state: Map<string, { start: number; count: number }>, budget: { max: number; windowMs: number }): boolean => {
            const nowMs = (deps.now ?? (() => new Date()))().getTime();
            let slot = state.get(tenantKey);
            if (slot === undefined || nowMs - slot.start >= budget.windowMs || nowMs < slot.start) {
              slot = { start: nowMs, count: 0 };
              state.set(tenantKey, slot);
            }
            if (slot.count >= budget.max) {
              safeLog({ level: "warn", event: "guest_chat_log_skipped", ts: new Date().toISOString() });
              return false;
            }
            slot.count += 1;
            return true;
          };
          if (logAllowed) {
            track(
              withDeadline(
                (async () => {
                  if (!charge(logBudget, deps.chatLogBudget ?? GUEST_CHAT_LOG_BUDGET)) return;
                  await deps.chatLog!.append({
                    chatId: chatId!,
                    tenant: partnerId!,
                    q: text,
                    a: parsed.data.message ?? "",
                    sources: parsed.data.sources,
                    state: parsed.data.state,
                    lang: result.replyLang ?? result.detectedLang ?? "en",
                    crisis: level !== "none" || parsed.data.state === "escalated",
                    at: (deps.now ?? (() => new Date()))(),
                  });
                })(),
                deadlineMs,
              ).catch(() => safeLog({ level: "error", event: "guest_chat_log_failed", ts: new Date().toISOString() })),
            );
          }
          if (wantUsage) {
            const meter = usageMeter!;
            const usage = deps.usage!;
            track(
              withDeadline(
                (async () => {
                  if (!charge(usageBudgetState, deps.usageBudget ?? GUEST_USAGE_BUDGET)) return;
                  await usage.record({ siteId: tenantKey, mode: "guest", latencyMs: Math.max(0, Date.now() - turnStart), answered: parsed.data.state === "ok", ...(chatId === undefined ? {} : { conversationId: chatId }), fields: usageFieldsOf({ ...(result.selectedTool === undefined ? {} : { selectedTool: result.selectedTool }), ...(parsed.data.hostAction ? { hostActionUrl: parsed.data.hostAction.url } : {}), state: parsed.data.state, ...(result.retryable === true ? { retryable: true } : {}), signedIn: false }), ...(parsed.data.state === "escalated" ? { guardrail: "crisis" } : {}), ...(Object.keys(stages).length > 0 ? { stages: { ...stages } } : {}) }, meter);
                })(),
                deadlineMs,
              ).catch(() => safeLog({ level: "error", event: "anonymous_usage_failed", ts: new Date().toISOString() })),
            );
          }
        }
      }
      if (partnerId !== undefined) {
        // K2: usage and log carry the partner id, never the text or the key.
        deps.partners?.noteTurn(partnerId);
        try {
          log({ level: "info", event: "anonymous_partner_turn", partnerId, state: parsed.data.state, ts: new Date().toISOString(), ms: Date.now() - turnStart, ...(parsed.data.answerBasis !== undefined ? { basis: parsed.data.answerBasis } : {}), ...(Object.keys(stages).length > 0 ? { stages: { ...stages } } : {}) });
        } catch {
          // never fail the response because the logger failed
        }
      }
      return respond(200, parsed.data);
    } catch (err) {
      try {
        log({ level: "error", event: "api_request_failed", status: 500, error: err instanceof Error ? err.name : "error", ts: new Date().toISOString(), ...(partnerId !== undefined ? { partnerId } : {}) });
      } catch {
        // never fail the response because the logger failed
      }
      return fail(500, "internal");
    }
  };

  return (req) => leadStream(req, (onLead) => handle(req, onLead), () => respond(500, { error: "internal", helpline: TELE_MANAS_LINE }));
}

export type TurnLead = { text: string; tools: { label: string; url: string }[] };

/**
 * B2-1 step 1 (6 Dec), shared by the guest and the signed-in turn: a request with `Accept: text/event-stream` may get the provisional lead line first.
 * If no lead fires before the turn ends, the answer is the plain response, byte for byte as without the header. If one fires, the reply is a stream:
 * `event: lead`, then `event: turn` with exactly the JSON body the plain response would have had (or `event: error` for a non-200 result). The lead is
 * never stored. `onThrow` maps a turn that throws after its lead; one that throws before it rejects here, as without the header.
 */
export async function leadStream(req: ApiRequest, run: (onLead?: (lead: TurnLead) => void) => Promise<ApiResponse>, onThrow: (err: unknown) => ApiResponse): Promise<ApiResponse> {
  if (!acceptsEventStream(req)) return run();
  let leadSeen: TurnLead | undefined;
  let wake!: () => void;
  const leadFired = new Promise<void>((resolve) => { wake = resolve; });
  const done = run((lead) => { if (leadSeen === undefined) { leadSeen = lead; wake(); } });
  const first = await Promise.race([done.then(() => "done" as const), leadFired.then(() => "lead" as const)]);
  if (first === "done" || leadSeen === undefined) return done;
  const lead = leadSeen;
  const ended = done.catch(onThrow); // attached now, so a turn that throws before the stream is read is never an unhandled rejection
  return {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-accel-buffering": "no" },
    body: "",
    stream: (async function* () {
      yield sseEvent("lead", JSON.stringify(lead));
      const res = await ended;
      if (res.status === 200) {
        yield sseEvent("turn", res.body);
      } else {
        let body: unknown = res.body;
        try { body = JSON.parse(res.body); } catch { /* keep the raw text */ }
        yield sseEvent("error", JSON.stringify({ status: res.status, body }));
      }
    })(),
  };
}

/** One server-sent event; `data` is one line of JSON (JSON.stringify never emits a raw newline). */
function sseEvent(event: string, data: string): string {
  return `event: ${event}\ndata: ${data}\n\n`;
}

/** B2-1: true when the request's Accept header lists text/event-stream. */
function acceptsEventStream(req: ApiRequest): boolean {
  const a = singleHeader(req.headers, "accept");
  return typeof a === "string" && /(?:^|,)\s*text\/event-stream\s*(?:;|,|$)/iu.test(a);
}

/** Routes the one anonymous path to `anonymous` (when built) and everything else to the authenticated handler untouched. */
export function withAnonymousRoutes(main: ApiHandler, anonymous: ApiHandler | undefined): ApiHandler {
  if (!anonymous) return main;
  return (req) => {
    let pathname: string | undefined;
    try {
      pathname = new URL(req.url, "http://vc-api.invalid").pathname;
    } catch {
      pathname = undefined;
    }
    return pathname === ANONYMOUS_PATH || pathname === ANONYMOUS_HISTORY_PATH ? anonymous(req) : main(req);
  };
}
