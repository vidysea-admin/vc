/**
 * Direct, read-only KnowledgeBase search for the Virtual Counsellor (plan: docs/features/kb-direct-read/plan.md).
 *
 * VC reads the KnowledgeBase's own database itself instead of calling its service. The client has exactly two
 * methods, `search` and `sources`, typed as the anonymous KB client so `createStudentKbPort` takes it unchanged.
 *
 * Ground truth for every rule: the KnowledgeBase's read contract for VC (VC-DB-READ-CONTRACT.md in that repo),
 * sections 0, 3, 4, 6 and 8, plus the code it names. Ported from KnowledgeBase commit `KB_RULES_PORTED_FROM`:
 *   - tokenizer, query tokens, scorer: packages/index/src/search/lexical.ts:23-26, 45-47, 57-69
 *   - prefilter: apps/api/src/search-prefilter.ts:45-47 (escape), 56-60 (build), 64-66 (match)
 *   - bounded reads: apps/api/src/transcript-review/search-reader.ts:8-11, 15-53
 *   - ranking over growing slices: apps/api/src/search-store.ts:127-149
 *   - tenant rule: packages/db/src/lib/tenantScope.ts:19-31
 *   - deadline: apps/api/src/routes/search.ts:40 (5 s ceiling)
 *
 * Hard rules this file keeps (each has a test in tests/kb-direct.test.ts):
 *   - Read-only. The handle type has `find` and nothing else; this file contains no write verb.
 *   - Every read goes through ONE helper (`scopedRead`): the tenant is ANDed in as a plain string that a caller
 *     filter cannot override, `maxTimeMS` and a limit are always set, every returned row's tenant is checked, and
 *     the read counts against the query, row and time ceilings.
 *   - Hitting any ceiling, a read error, a row of another tenant or a bad shape is "unavailable", never a partial
 *     list and never "empty".
 *   - Logs hold event names and counts only: never a query, a token, a text, a title or an id.
 */
import {
  KB_SEARCH_TIMEOUT_CAP_MS,
  KbSearchHitSchema,
  type KbSearchHit,
  type KbSearchResult,
  type KbSourceKindRow,
  type KbSourcesResult,
  type KbUnavailableReason,
  type KnowledgeBaseAnonymousClient,
} from "./kb-client.js";

/** The KnowledgeBase commit the ported rules were read at (short hash). The pinned-hash test names a changed file. */
export const KB_RULES_PORTED_FROM = "c32c8bbc";

// ---------------------------------------------------------------------------
// The read handle: `find` only, over four collections.
// ---------------------------------------------------------------------------
export type KbDirectCollectionName = "turns" | "sessions" | "sources" | "transcript_reviews";
export type KbDirectRow = Record<string, unknown>;
export interface KbDirectCursor {
  toArray(): Promise<KbDirectRow[]>;
}
export interface KbDirectCollection {
  find(filter: Record<string, unknown>, options?: Record<string, unknown>): KbDirectCursor;
}
export interface KbDirectDb {
  collection(name: KbDirectCollectionName): KbDirectCollection;
}

/** A log line: an event name and counts or fixed codes only. */
export interface KbDirectLogEvent {
  event: string;
  count?: number;
  collection?: string;
  reason?: string;
  /** The internal failure code (a fixed string), so a hostile query reads differently from a corpus that outgrew a ceiling. */
  code?: string;
}

export interface DirectKbClientOptions {
  /** Returns the read handle (called once per search; the launcher memoizes the connection). */
  openDb: () => KbDirectDb | Promise<KbDirectDb>;
  /** The one tenant this client serves: configuration, never a request, token, student or partner value. */
  tenantId: string;
  /** The search deadline in ms; the smaller of this and 5000 applies. */
  deadlineMs: number;
  log?: (event: KbDirectLogEvent) => void;
  /** Clock for the deadline; tests inject a fake. */
  now?: () => number;
}

// ---------------------------------------------------------------------------
// Bounds (plan section 4)
// ---------------------------------------------------------------------------
export const KB_DIRECT_MAX_K = 50;
export const KB_DIRECT_DEFAULT_K = 10;
/** Distinct query tokens used by the prefilter and the scorer alike; further tokens are ignored, not an error (the plan said 256: tightened in the repair round). */
export const KB_DIRECT_MAX_USED_TOKENS = 48;
/** A query longer than this many characters is refused before any tokenizing. */
export const KB_DIRECT_MAX_QUERY_CHARS = 8000;
/** The most characters of candidate text one search may hold (rows are capped; this caps bytes). */
export const KB_DIRECT_MAX_TEXT_CHARS = 16_000_000;
export const KB_DIRECT_MAX_CANDIDATES = 5000;
export const KB_DIRECT_MAX_ROWS = 20000;
export const KB_DIRECT_MAX_QUERIES = 256;
export const KB_DIRECT_MAX_DEADLINE_MS = 5000;
export const KB_DIRECT_MAX_IN_FLIGHT = 4;
/** One event is logged when a search's candidate count passes this share of the candidate ceiling. */
const CANDIDATE_HIGH_WATER = Math.floor(KB_DIRECT_MAX_CANDIDATES * 0.8);
/** The corpus-size alarm: at most one read per this many ms of the client clock. */
const CORPUS_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const CORPUS_ID_PROJECTION: Record<string, 0 | 1> = { _id: 1, tenantId: 1 };
const PER_READ_MAX_TIME_MS = 1500;
const MAX_TOKEN_REGEX_LENGTH = 512;
const ID_CHUNK = 50;
/** Source kinds a student may see (contract section 4 rule 3). A WhatsApp-kind or any unknown kind is left out. */
const ALLOWED_SOURCE_KINDS: ReadonlySet<string> = new Set(["recording", "document", "spreadsheet", "url"]);
const FIRST_SLICE_FACTOR = 4;
const MIN_FIRST_SLICE = 24;

// ---------------------------------------------------------------------------
// Ported scoring (verbatim behaviour; see the header for the source lines)
// ---------------------------------------------------------------------------
function tokenize(text: string): Set<string> {
  // Marks belong to their letters (Hindi vowel signs must not become separators).
  return new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}_]+/gu) ?? []);
}

/** The query's tokens, from the SAME tokenizer the scorer uses (the prefilter must stay a superset of it). */
export function lexicalQueryTokens(query: string): string[] {
  return [...tokenize(query)].slice(0, KB_DIRECT_MAX_USED_TOKENS);
}

export interface SearchableTurn {
  _id: string;
  sessionId: string;
  text: string;
}
export interface LexicalHit {
  turnId: string;
  sessionId: string;
  score: number;
}

/** Scores every turn by matched query tokens / distinct query tokens, keeps score > 0, stable sort, top k. */
export function lexicalSearchTurns(query: string, turns: readonly SearchableTurn[], k: number): LexicalHit[] {
  const queryTokens = new Set(lexicalQueryTokens(query));
  if (queryTokens.size === 0) return [];
  const hits: LexicalHit[] = [];
  for (const turn of turns) {
    const turnTokens = tokenize(turn.text);
    let overlap = 0;
    for (const t of queryTokens) if (turnTokens.has(t)) overlap += 1;
    const score = overlap / queryTokens.size;
    if (score > 0) hits.push({ turnId: turn._id, sessionId: turn.sessionId, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, k);
}

export interface TurnPrefilter {
  $or: { text: { $regex: string; $options: string } }[];
}

const REGEX_META: ReadonlySet<string> = new Set([".", "*", "+", "?", "^", "$", "{", "}", "(", ")", "|", "[", "]", "\\"]);
/** Escapes regex metacharacters so a token builds a literal match (same character set as the KnowledgeBase's). */
export function escapeRegex(literal: string): string {
  let out = "";
  for (const ch of literal) out += REGEX_META.has(ch) ? `\\${ch}` : ch;
  return out;
}

/** The pre-filter for `query`, or `null` when no token can match. */
export function buildTurnPrefilter(query: string): TurnPrefilter | null {
  const tokens = lexicalQueryTokens(query);
  if (tokens.length === 0) return null;
  if (tokens.some((t) => t.length > MAX_TOKEN_REGEX_LENGTH)) throw new RangeError("kb-direct: token too long");
  return { $or: tokens.map((t) => ({ text: { $regex: escapeRegex(t), $options: "i" } })) };
}

/** Evaluates a built filter against a text the way the database would. */
export function prefilterMatches(filter: TurnPrefilter, text: string): boolean {
  return filter.$or.some((clause) => new RegExp(clause.text.$regex, clause.text.$options).test(text));
}

// ---------------------------------------------------------------------------
// Tenant validation (packages/db/src/lib/tenantScope.ts:19-23)
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = new RegExp("[\u0000-\u001f\u007f-\u009f\u2028\u2029]");
const MAX_TENANT_LENGTH = 64;

function assertValidTenantId(tenantId: unknown): asserts tenantId is string {
  if (
    typeof tenantId !== "string" ||
    tenantId.length === 0 ||
    tenantId.length > MAX_TENANT_LENGTH ||
    tenantId !== tenantId.trim() ||
    CONTROL_CHARS.test(tenantId)
  ) {
    throw new Error(
      `createDirectKbClient: tenantId must be a non-empty string of at most ${MAX_TENANT_LENGTH} characters, ` +
        "without surrounding whitespace or control characters",
    );
  }
}

// ---------------------------------------------------------------------------
// Typed failure
// ---------------------------------------------------------------------------
class KbDirectError extends Error {
  constructor(
    readonly reason: KbUnavailableReason,
    readonly code: string,
  ) {
    super(code);
    this.name = "KbDirectError";
  }
}

function unavailable(reason: KbUnavailableReason, detail: string): { status: "unavailable"; reason: KbUnavailableReason; detail: string } {
  return { status: "unavailable", reason, detail };
}

/** Maps any failure to a typed outcome. Driver messages are never copied (they can carry host names). */
function toUnavailable(error: unknown): { status: "unavailable"; reason: KbUnavailableReason; detail: string } {
  if (error instanceof KbDirectError) return unavailable(error.reason, `kb-direct: ${error.code}`);
  const code = (error as { code?: unknown } | null)?.code;
  const name = (error as { name?: unknown } | null)?.name;
  const message = typeof (error as { message?: unknown } | null)?.message === "string" ? (error as { message: string }).message : "";
  if (code === 50 || /time limit|timed out|timeout/i.test(message) || name === "MongoOperationTimeoutError") {
    return unavailable("timeout", "kb-direct: read timed out");
  }
  return unavailable("network_error", "kb-direct: read failed");
}

/** The internal code of a failure: a fixed string, never a driver message. */
function codeOf(error: unknown): string {
  if (error instanceof KbDirectError) return error.code;
  return toUnavailable(error).reason === "timeout" ? "read_timed_out" : "read_failed";
}

function isMissingCollection(error: unknown): boolean {
  const e = error as { code?: unknown; codeName?: unknown } | null;
  return e?.code === 26 || e?.codeName === "NamespaceNotFound";
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------
interface ReadContext {
  deadlineAt: number;
  queries: number;
  rows: number;
}

interface ScopedOptions {
  /** The most rows this read may legitimately return; one more is asked for so an overflow is seen. */
  max: number;
  /** A sample read asks for exactly `max` rows (the shape check reads one row per collection). */
  sample?: boolean;
  projection?: Record<string, 0 | 1>;
}

interface SessionInfo {
  sourceId: string;
  date: string;
  title?: string;
}

const TURN_PROJECTION: Record<string, 0 | 1> = { _id: 1, tenantId: 1, sessionId: 1, text: 1, speakerRef: 1, speakerLabel: 1, tStart: 1, tEnd: 1, occurredAt: 1 };
const SESSION_PROJECTION: Record<string, 0 | 1> = {
  _id: 1,
  tenantId: 1,
  sourceId: 1,
  title: 1,
  date: 1,
  "status.index": 1,
  "indexAttempt.state": 1,
  "indexAttempt.sessionId": 1,
  "indexAttempt.sourceId": 1,
};
const SOURCE_PROJECTION: Record<string, 0 | 1> = { _id: 1, tenantId: 1, kind: 1, "consent.given": 1 };

const isPlainString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isRecord = (v: unknown): v is KbDirectRow => v !== null && typeof v === "object" && !Array.isArray(v);

export function createDirectKbClient(options: DirectKbClientOptions): KnowledgeBaseAnonymousClient {
  const rawTenant: unknown = options?.tenantId;
  assertValidTenantId(rawTenant);
  const tenantId: string = rawTenant;
  if (typeof options.openDb !== "function") throw new Error("createDirectKbClient: openDb must be a function");
  const now = options.now ?? Date.now;
  const requested = options.deadlineMs;
  const deadlineMs =
    typeof requested === "number" && Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), KB_DIRECT_MAX_DEADLINE_MS)
      : Math.min(KB_SEARCH_TIMEOUT_CAP_MS, KB_DIRECT_MAX_DEADLINE_MS);
  const emit = (event: KbDirectLogEvent): void => {
    try {
      (options.log ?? ((e) => console.warn(JSON.stringify(e))))(event);
    } catch {
      // a failing log sink never changes a search outcome
    }
  };

  /** Runs one piece of work against the remaining time: its result, or a timeout. Work that never settles is abandoned. */
  async function within<T>(work: () => Promise<T> | T, remaining: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      let run: Promise<T>;
      try {
        run = Promise.resolve(work());
      } catch (error) {
        run = Promise.reject(error);
      }
      run.catch(() => undefined);
      const expired = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new KbDirectError("timeout", "deadline exceeded")), remaining);
      });
      expired.catch(() => undefined);
      return await Promise.race([run, expired]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * THE one read. The tenant goes last so a caller filter cannot override it; `maxTimeMS` and a limit are always
   * set; the read counts against the query, row and time ceilings; every returned row must carry this tenant.
   * A collection that does not exist reads as empty; any other error propagates (it is "unavailable", never empty).
   */
  async function scopedRead(
    db: KbDirectDb,
    ctx: ReadContext,
    name: KbDirectCollectionName,
    filter: Record<string, unknown>,
    opts: ScopedOptions,
  ): Promise<KbDirectRow[]> {
    const remaining = ctx.deadlineAt - now();
    if (!(remaining > 0)) throw new KbDirectError("timeout", "deadline exceeded");
    if (++ctx.queries > KB_DIRECT_MAX_QUERIES) throw new KbDirectError("http_error", "query limit exceeded");
    const maxTimeMS = Math.max(1, Math.floor(Math.min(PER_READ_MAX_TIME_MS, remaining)));
    const findOptions: Record<string, unknown> = { maxTimeMS, limit: opts.sample ? opts.max : opts.max + 1 };
    if (opts.projection) findOptions.projection = opts.projection;
    let found: KbDirectRow[];
    try {
      found = await within(() => db.collection(name).find({ ...filter, tenantId }, findOptions).toArray(), remaining);
    } catch (error) {
      if (isMissingCollection(error)) return [];
      throw error;
    }
    if (!Array.isArray(found)) throw new KbDirectError("malformed_response", "bad read result");
    ctx.rows += found.length;
    if (now() > ctx.deadlineAt) throw new KbDirectError("timeout", "deadline exceeded");
    if (ctx.rows > KB_DIRECT_MAX_ROWS) throw new KbDirectError("http_error", "row limit exceeded");
    if (found.length > opts.max) throw new KbDirectError("http_error", "candidate limit exceeded");
    let foreign = 0;
    let malformed = false;
    for (const row of found) {
      if (!isRecord(row)) malformed = true;
      else if (row.tenantId !== tenantId) foreign += 1;
    }
    if (foreign > 0) {
      // A security signal, not a bad shape: the database returned another tenant's row.
      emit({ event: "kb_direct_tenant_mismatch", count: foreign });
      throw new KbDirectError("malformed_response", "row outside the tenant");
    }
    if (malformed) throw new KbDirectError("malformed_response", "row outside the tenant");
    return found;
  }

  const newContext = (): ReadContext => ({ deadlineAt: now() + deadlineMs, queries: 0, rows: 0 });

  /** Opens the handle inside the same deadline as every read: a hanging connect cannot hold a search slot. */
  async function handle(ctx: ReadContext): Promise<KbDirectDb> {
    const remaining = ctx.deadlineAt - now();
    if (!(remaining > 0)) throw new KbDirectError("timeout", "deadline exceeded");
    const db = await within(() => options.openDb(), remaining);
    if (!db || typeof db.collection !== "function") throw new KbDirectError("network_error", "no read handle");
    return db;
  }

  const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

  /**
   * Published session (contract section 4 rule 1): `status.index` is "done", the index attempt state is "complete",
   * and the attempt's session id and source id match the session's. A session with NO index-attempt record is hidden.
   * Stricter than the KnowledgeBase's own /search at the ported commit: its visibility gate
   * (apps/api/src/visibility/knowledge.ts:46-54, context()) checks the source but not the index state, while the rule
   * itself lives at apps/api/src/indexing/generation.ts:215-216 (verifyIndexGeneration, used by /ask, which also
   * requires a manifest). VC follows the contract and fails closed.
   */
  function isPublished(row: KbDirectRow, id: string, sourceId: string): boolean {
    const status = row.status;
    if (!isRecord(status) || status.index !== "done") return false;
    const attempt = row.indexAttempt;
    return isRecord(attempt) && attempt.state === "complete" && attempt.sessionId === id && attempt.sourceId === sourceId;
  }

  /**
   * Source allowed (contract section 4 rules 3 and 4; knowledge.ts:51): kind in the allowed set and consent given.
   * `consent.given` must be a boolean and not false. Stricter than the KnowledgeBase's own `!== false`, which lets a
   * missing, null or string value through; here such a row is hidden (fail closed on drift).
   */
  function isAllowedSource(row: KbDirectRow, id: string): boolean {
    if (row._id !== id || typeof row.kind !== "string" || !ALLOWED_SOURCE_KINDS.has(row.kind)) return false;
    return isRecord(row.consent) && typeof row.consent.given === "boolean" && row.consent.given !== false;
  }

  /**
   * Decides, for each session id, whether its text may be shown: it exists, is published, its source exists, is of an
   * allowed kind with consent not withdrawn, and it has no review record (the corrected-text overlay is not ported, so
   * a reviewed session is left out rather than shown uncorrected). Returns the session info, or null when hidden.
   */
  async function resolveSessions(
    db: KbDirectDb,
    ctx: ReadContext,
    ids: readonly string[],
    tally: { reviewed: number; unpublished: number; sourceRule: number },
  ): Promise<Map<string, SessionInfo | null>> {
    const verdicts = new Map<string, SessionInfo | null>(ids.map((id) => [id, null]));
    const published = new Map<string, SessionInfo>();
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const chunk = ids.slice(i, i + ID_CHUNK);
      const rows = await scopedRead(db, ctx, "sessions", { _id: { $in: chunk } }, { max: chunk.length, projection: SESSION_PROJECTION });
      for (const row of rows) {
        const id = row._id;
        if (typeof id !== "string" || !verdicts.has(id)) continue;
        if (!isPlainString(row.sourceId) || typeof row.date !== "string" || !isPublished(row, id, row.sourceId)) continue;
        published.set(id, { sourceId: row.sourceId, date: row.date, ...(typeof row.title === "string" ? { title: row.title } : {}) });
      }
    }

    tally.unpublished += ids.length - published.size;
    const sourceIds = [...new Set([...published.values()].map((p) => p.sourceId))];
    const allowedSources = new Set<string>();
    for (let i = 0; i < sourceIds.length; i += ID_CHUNK) {
      const chunk = sourceIds.slice(i, i + ID_CHUNK);
      const rows = await scopedRead(db, ctx, "sources", { _id: { $in: chunk } }, { max: chunk.length, projection: SOURCE_PROJECTION });
      for (const row of rows) {
        const id = row._id;
        if (typeof id === "string" && chunk.includes(id) && isAllowedSource(row, id)) allowedSources.add(id);
      }
    }
    const candidates = [...published].filter(([, info]) => allowedSources.has(info.sourceId)).map(([id]) => id);

    const reviewed = new Set<string>();
    for (let i = 0; i < candidates.length; i += ID_CHUNK) {
      const chunk = candidates.slice(i, i + ID_CHUNK);
      const rows = await scopedRead(db, ctx, "transcript_reviews", { sessionId: { $in: chunk } }, {
        max: KB_DIRECT_MAX_CANDIDATES,
        projection: { _id: 1, tenantId: 1, sessionId: 1 },
      });
      for (const row of rows) if (typeof row.sessionId === "string" && chunk.includes(row.sessionId)) reviewed.add(row.sessionId);
    }
    tally.sourceRule += published.size - candidates.length;
    tally.reviewed += reviewed.size;
    for (const id of candidates) if (!reviewed.has(id)) verdicts.set(id, published.get(id)!);
    return verdicts;
  }

  /** Row validity (knowledge.ts:98-99, 151-152): text, a speaker reference, finite times with start not after end. */
  function validTurn(row: KbDirectRow): boolean {
    return (
      text(row.text) &&
      text(row.speakerRef) &&
      typeof row.tStart === "number" &&
      typeof row.tEnd === "number" &&
      Number.isFinite(row.tStart) &&
      Number.isFinite(row.tEnd) &&
      row.tStart >= 0 &&
      row.tEnd >= row.tStart
    );
  }

  /**
   * Shape check on the turns collection only, on the first search that finds it unchecked: one bounded read of one row
   * for the tenant, which must carry every field the row check needs. A mismatch logs the collection name only and makes
   * search unavailable. An EMPTY sample is not a pass: it logs one count-only event and is sampled again on the next
   * search (so a wrong tenant value shows in the log). Only a real pass is remembered for the process; a failure repeats.
   * Sessions and sources are NOT sampled: one odd or older row would hide the whole corpus. Their fields are checked on
   * the rows a search actually reads; a row that lacks them is hidden and counted (see resolveSessions).
   */
  let shapeChecked = false;
  const turnShapeOk = (r: KbDirectRow): boolean =>
    isPlainString(r._id) &&
    isPlainString(r.tenantId) &&
    isPlainString(r.sessionId) &&
    typeof r.text === "string" &&
    typeof r.speakerRef === "string" &&
    typeof r.tStart === "number" &&
    Number.isFinite(r.tStart) &&
    typeof r.tEnd === "number" &&
    Number.isFinite(r.tEnd);
  async function ensureShape(db: KbDirectDb, ctx: ReadContext): Promise<void> {
    if (shapeChecked) return;
    const rows = await scopedRead(db, ctx, "turns", {}, { max: 1, sample: true, projection: TURN_PROJECTION });
    if (rows.length === 0) {
      emit({ event: "kb_direct_no_turns", count: 0 });
      return;
    }
    if (!turnShapeOk(rows[0]!)) {
      emit({ event: "kb_direct_shape_mismatch", collection: "turns" });
      throw new KbDirectError("invalid_schema", "shape mismatch");
    }
    shapeChecked = true;
  }

  function buildHit(turn: KbDirectRow, session: SessionInfo, score: number): KbSearchHit | null {
    const candidate = {
      turnId: turn._id,
      sessionId: turn.sessionId,
      score,
      turn: {
        _id: turn._id,
        text: turn.text,
        ...(typeof turn.speakerRef === "string" ? { speakerRef: turn.speakerRef } : {}),
        ...(typeof turn.speakerLabel === "string" && turn.speakerLabel.length > 0 ? { speakerLabel: turn.speakerLabel } : {}),
        ...(typeof turn.tStart === "number" ? { tStart: turn.tStart } : {}),
        ...(typeof turn.tEnd === "number" ? { tEnd: turn.tEnd } : {}),
        ...(typeof turn.occurredAt === "string" ? { occurredAt: turn.occurredAt } : {}),
      },
      session: {
        _id: turn.sessionId,
        date: session.date,
        sourceId: session.sourceId,
        ...(session.title !== undefined ? { title: session.title } : {}),
      },
    };
    const parsed = KbSearchHitSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  }

  async function runSearch(query: unknown, k: unknown, reached: { opened: boolean }): Promise<KbSearchResult> {
    if (typeof query !== "string") throw new KbDirectError("malformed_response", "query must be a string");
    const want = typeof k === "number" && Number.isFinite(k) && k >= 1 ? Math.min(Math.floor(k), KB_DIRECT_MAX_K) : KB_DIRECT_DEFAULT_K;
    // Cheap refusals first: no tokenizing of a huge query, and no filter built for a token that is too long.
    if (query.length > KB_DIRECT_MAX_QUERY_CHARS) throw new KbDirectError("http_error", "query too long");
    const tokens = lexicalQueryTokens(query);
    if (tokens.length === 0) return { status: "ok", hits: [], dropped: 0 };
    if (tokens.some((t) => t.length > MAX_TOKEN_REGEX_LENGTH)) throw new KbDirectError("http_error", "token too long");
    const prefilter = buildTurnPrefilter(query)!;

    const ctx = newContext();
    const db = await handle(ctx);
    reached.opened = true;
    await ensureShape(db, ctx);

    const found = await scopedRead(db, ctx, "turns", { $or: prefilter.$or }, {
      max: KB_DIRECT_MAX_CANDIDATES,
      projection: TURN_PROJECTION,
    });
    if (found.length > CANDIDATE_HIGH_WATER) emit({ event: "kb_direct_candidates_high", count: found.length });
    let chars = 0;
    for (const row of found) if (typeof row.text === "string") chars += row.text.length;
    if (chars > KB_DIRECT_MAX_TEXT_CHARS) throw new KbDirectError("http_error", "byte limit exceeded");

    let dropped = 0;
    const turnById = new Map<string, KbDirectRow>();
    for (const row of found) {
      if (!isPlainString(row._id) || !isPlainString(row.sessionId) || typeof row.text !== "string" || turnById.has(row._id)) {
        dropped += 1;
        continue;
      }
      turnById.set(row._id, row);
    }
    const candidates = [...turnById.values()] as unknown as SearchableTurn[];
    const ranked = lexicalSearchTurns(query, candidates, candidates.length);

    // Rank everything first, then judge visibility on growing slices (search-store.ts:136-149): same answer as
    // filter-then-score, but only the best candidates are checked.
    const verdicts = new Map<string, SessionInfo | null>();
    const tally = { reviewed: 0, unpublished: 0, sourceRule: 0 };
    const hits: KbSearchHit[] = [];
    let cursor = 0;
    let slice = Math.max(want * FIRST_SLICE_FACTOR, MIN_FIRST_SLICE);
    while (hits.length < want && cursor < ranked.length) {
      const part = ranked.slice(cursor, cursor + slice);
      cursor += part.length;
      slice *= 2;
      const unknown = [...new Set(part.map((h) => h.sessionId))].filter((id) => !verdicts.has(id));
      if (unknown.length > 0) for (const [id, v] of await resolveSessions(db, ctx, unknown, tally)) verdicts.set(id, v);
      for (const hit of part) {
        if (hits.length >= want) break;
        const session = verdicts.get(hit.sessionId);
        if (!session) continue;
        const row = turnById.get(hit.turnId)!;
        if (!validTurn(row)) {
          dropped += 1;
          continue;
        }
        const built = buildHit(row, session, hit.score);
        if (built) hits.push(built);
        else dropped += 1;
      }
    }
    if (now() > ctx.deadlineAt) throw new KbDirectError("timeout", "deadline exceeded");
    if (tally.unpublished > 0) emit({ event: "kb_direct_hidden_unpublished", count: tally.unpublished });
    if (tally.sourceRule > 0) emit({ event: "kb_direct_hidden_source_rule", count: tally.sourceRule });
    if (tally.reviewed > 0) emit({ event: "kb_direct_review_skip", count: tally.reviewed });
    if (dropped > 0) emit({ event: "kb_direct_rows_dropped", count: dropped });
    // Candidates existed and every one was dropped as invalid: that is drift, not "no answer".
    if (hits.length === 0 && found.length > 0 && dropped >= found.length) throw new KbDirectError("invalid_schema", "every candidate row was invalid");
    return { status: "ok", hits, dropped };
  }

  /**
   * Corpus-size alarm: how many turns the tenant holds, whatever the question. One bounded read of ids through the same
   * `scopedRead`, in its own context (its own deadline, its own read counts), so it never shares a student's budget.
   * A corpus above the ceiling makes that helper refuse the read; that refusal is the answer here ("more than the
   * ceiling"), and it never touches a search. Every other failure is one count-only line. Nothing here throws.
   */
  async function checkCorpusSize(): Promise<void> {
    try {
      const ctx = newContext();
      const db = await handle(ctx);
      const rows = await scopedRead(db, ctx, "turns", {}, { max: KB_DIRECT_MAX_CANDIDATES, projection: CORPUS_ID_PROJECTION });
      emit({ event: "kb_direct_corpus_size", count: rows.length });
      if (rows.length >= CANDIDATE_HIGH_WATER) emit({ event: "kb_direct_corpus_near_ceiling", count: rows.length });
    } catch (error) {
      if (error instanceof KbDirectError && error.code === "candidate limit exceeded") {
        // 5001 means "more than 5000", not a count: the read stops one row past the ceiling.
        emit({ event: "kb_direct_corpus_over_ceiling", count: KB_DIRECT_MAX_CANDIDATES + 1 });
      } else {
        emit({ event: "kb_direct_corpus_check_failed", code: codeOf(error) });
      }
    }
  }

  let corpusCheckedAt: number | null = null;
  let corpusCheckRunning = false;
  /** Starts the alarm read apart from the search that asked: after its result is settled, never awaited by it. */
  function scheduleCorpusCheck(): void {
    try {
      if (corpusCheckRunning) return;
      const at = now();
      if (corpusCheckedAt !== null) {
        // A clock that moved backwards (elapsed below zero) does not hold the alarm off until it catches up.
        const elapsed = at - corpusCheckedAt;
        if (elapsed >= 0 && elapsed < CORPUS_CHECK_INTERVAL_MS) return;
      }
      corpusCheckRunning = true;
      corpusCheckedAt = at;
      // The next turn of the event loop, never a microtask: every await a caller makes on a search result, and every
      // microtask chain of a fake read handle, finishes before this read starts.
      setImmediate(() => {
        checkCorpusSize()
          .catch(() => undefined)
          .finally(() => {
            corpusCheckRunning = false;
          });
      });
    } catch {
      // a failing clock or scheduler never changes a search outcome
      corpusCheckRunning = false;
    }
  }

  let inFlight = 0;

  return {
    async search(query: string, k?: number): Promise<KbSearchResult> {
      if (inFlight >= KB_DIRECT_MAX_IN_FLIGHT) {
        emit({ event: "kb_direct_busy", count: inFlight });
        return unavailable("circuit_open", "kb-direct: too many searches in flight");
      }
      inFlight += 1;
      // The alarm follows only a search that got as far as an open read handle: a refused question reads nothing, and a
      // handle that cannot be opened would only be asked again.
      const reached = { opened: false };
      try {
        return await runSearch(query, k, reached);
      } catch (error) {
        const result = toUnavailable(error);
        emit({ event: "kb_direct_unavailable", reason: result.reason, code: codeOf(error) });
        return result;
      } finally {
        inFlight -= 1;
        if (reached.opened) scheduleCorpusCheck();
      }
    },

    /** `{id, kind}` rows only (path, hash and consent are never read into the result). */
    async sources(): Promise<KbSourcesResult> {
      try {
        const ctx = newContext();
        const db = await handle(ctx);
        const rows = await scopedRead(db, ctx, "sources", {}, {
          max: KB_DIRECT_MAX_CANDIDATES,
          projection: SOURCE_PROJECTION,
        });
        const out: KbSourceKindRow[] = [];
        let dropped = 0;
        let hidden = 0;
        for (const row of rows) {
          if (!isPlainString(row._id) || !isPlainString(row.kind)) dropped += 1;
          else if (!isAllowedSource(row, row._id)) hidden += 1;
          else out.push({ id: row._id, kind: row.kind });
        }
        if (hidden > 0) emit({ event: "kb_direct_hidden_source_rule", count: hidden });
        return { status: "ok", sources: out, dropped };
      } catch (error) {
        const result = toUnavailable(error);
        emit({ event: "kb_direct_unavailable", reason: result.reason, code: codeOf(error) });
        return result;
      }
    },
  };
}
