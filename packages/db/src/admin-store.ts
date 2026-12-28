/**
 * vc-admin-control S2 (VA1, VA2, VA9a, VA16, VA17): the Admin Console's store, in the `virtual_counsellor`
 * database (unscoped Db, like the partner registry).
 *
 *   admin_users       {_id = lower-cased email, email, passwordHash, role, disabled, createdAt}
 *   sources           {_id = source id, siteId, kind, config (non-secret), secretEnc? {iv,tag,ct}, lastSync?}
 *   source_artifacts  {_id, sourceId, kind: schema_map | nav_catalogue, data, builtAt}
 *   audit_log         {_id, at, actorId, action, target, ok}   append-only: the surface has no update or delete
 *   turn_usage        {_id, at, siteId, studentKey (HMAC), mode, tokens, costUsd, latencyMs, guardrail?, answered, stages? (step name: ms)}
 *                     NO message text, reply text, claims, snippets, profile facts or raw student id
 *
 * Invariants this file enforces (each has a test in tests/admin-store.test.ts):
 *   - A secret is written only by `sources.setSecret`, only as the AES-256-GCM triple (secrets.ts); no read
 *     path returns it: `get`/`list` carry `hasSecret: boolean`, and `readSecret` (server-side callers such as
 *     the connection test and the sync) is the only place a plaintext leaves the store.
 *   - A source `config` carrying a secret-like field or a credential URL is refused.
 *   - `usage.record` is an allow-list: any extra field throws and nothing is written.
 *   - Errors name the rule and the field, never a value.
 *
 * Collections are reached through LITERAL names only (never a computed name), as the fence scanner in
 * tests/db-scope.test.ts requires; tests/admin-store.test.ts asserts the literals equal COLLECTION_NAMES.
 */
import { createHmac, randomUUID } from "node:crypto";
import type { Collection, Db } from "mongodb";
import { findSecretLikeFields } from "@vc/schemas";
import {
  MASTER_KEY_ENV,
  SecretsError,
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
  parseMasterKey,
  type EncryptedSecret,
} from "./secrets.js";

export { decryptSecret, encryptSecret, parseMasterKey, SecretsError, type EncryptedSecret };

export type AdminStoreErrorCode = "invalid" | "exists" | "not_found" | "range";
export class AdminStoreError extends Error {
  constructor(
    readonly code: AdminStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AdminStoreError";
  }
}
const invalid = (message: string): never => {
  throw new AdminStoreError("invalid", message);
};

export const ADMIN_ROLES = ["super-admin", "admin", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export const SOURCE_KINDS = ["github", "postgres"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const ARTIFACT_KINDS = ["schema_map", "nav_catalogue"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];
export const SYNC_STATUSES = ["ok", "error", "held"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];
export const USAGE_MODES = ["chat", "voice", "guest"] as const;
export type UsageMode = (typeof USAGE_MODES)[number];

/** 28 Dec: the fixed topic list (a coarse key from the tool the turn used; never student text). */
export const USAGE_TOPICS = ["careers", "assessment", "shortlist", "applications", "visa_and_money", "profile", "planning", "navigation", "explore", "data_requests", "general_questions"] as const;
export type UsageTopic = (typeof USAGE_TOPICS)[number];
export const USAGE_ACTIONS = ["finder", "counsellor", "other_link"] as const;
export type UsageAction = (typeof USAGE_ACTIONS)[number];
export const USAGE_HANDOVERS = ["finder", "counsellor"] as const;
export type UsageHandover = (typeof USAGE_HANDOVERS)[number];
export const USAGE_PROFILES = ["arrived", "missing", "not_needed"] as const;
export type UsageProfile = (typeof USAGE_PROFILES)[number];
/** A topic with fewer turns than this is shown as "fewer than 5" (small-count hiding). */
export const TOPIC_MIN_COUNT = 5;

const TOOL_TOPIC: Record<string, UsageTopic> = {
  pathlynks_career_fit: "careers",
  pathlynks_assessment: "assessment", pathlynks_report: "assessment", vidysea_profile_assessment: "assessment",
  vidysea_shortlisted_programmes: "shortlist", vidysea_favourites: "shortlist", pathlynks_saved_careers: "shortlist", pathlynks_compare: "shortlist",
  vidysea_applications: "applications", vidysea_journey_maps: "applications", vidysea_progress: "applications",
  vidysea_visa: "visa_and_money", vidysea_saved_scholarships: "visa_and_money",
  vidysea_profile: "profile", vidysea_pathlynks_snapshot: "profile", pathlynks_profile: "profile", profile_view: "profile", profile_correct: "profile", profile_confirm: "profile",
  pathlynks_quest_progress: "planning", pathlynks_goals: "planning", pathlynks_year_plan: "planning",
  navigate_steps: "navigation", channel_switch: "navigation",
  explore: "explore", rank_options: "explore", coach_draft_feedback: "explore",
  data_erasure: "data_requests", data_export: "data_requests",
};
/** Tools that read the student's own portal record: for these a reply is "record arrived" only when the engine says the live record was shown. */
const RECORD_TOOLS = new Set(["vidysea_profile", "vidysea_shortlisted_programmes", "vidysea_profile_assessment", "vidysea_pathlynks_snapshot", "vidysea_journey_maps", "vidysea_applications", "vidysea_visa", "vidysea_favourites", "vidysea_saved_scholarships", "vidysea_progress", "pathlynks_quest_progress", "pathlynks_goals", "pathlynks_year_plan", "pathlynks_profile", "pathlynks_saved_careers", "pathlynks_compare", "pathlynks_assessment", "pathlynks_career_fit", "pathlynks_report"]);

/** Exact pages of Vidysea's site (packages/engine/src/tools/navigate.ts, catalog.ts): University Finder is /search and the AI University Finder page; the "talk to a counsellor" route is /packages (VY-G-053). PathLynks has no such page. */
const FINDER_PATHS: ReadonlySet<string> = new Set(["/search", "/ai-university-finder-study-abroad"]);
const COUNSELLOR_PATHS: ReadonlySet<string> = new Set(["/packages"]);

/**
 * 28 Dec: how a turn ended, in four plain kinds. THE one place that maps the reply states (TURN_STATES / ANONYMOUS_STATES in packages/schemas/src/student-api.ts:
 * ok, concern, escalated, no_sourced_answer, sign_in_required) to a figure. Safety replies (concern, escalated) are their own figure, never counted as failures.
 * "sign_in_required" (the guest is asked to sign in) is its own figure "sign_in", never counted as answered. A provider failure (retryable apology) is "failed".
 */
export const USAGE_OUTCOMES = ["answered", "no_source", "failed", "safety", "sign_in"] as const;
export type UsageOutcome = (typeof USAGE_OUTCOMES)[number];
export function usageOutcomeOf(i: { state: string; retryable?: boolean }): UsageOutcome {
  if (i.state === "escalated" || i.state === "concern") return "safety";
  if (i.retryable === true) return "failed";
  if (i.state === "no_sourced_answer") return "no_source";
  if (i.state === "sign_in_required") return "sign_in";
  return "answered";
}

/**
 * 28 Dec: the new usage fields from data the turn already has (the chosen tool name, the opened link, the reply state, whether the record tool showed the live record).
 * No text goes in, none comes out. A link to the site's University Finder is a handover to it; a link to a counselling page is a handover to a human counsellor.
 */
export function usageFieldsOf(i: { selectedTool?: string; hostActionUrl?: string; state: string; retryable?: boolean; signedIn: boolean; recordArrived?: boolean }): { topic: UsageTopic; action?: UsageAction; handover?: UsageHandover; profile: UsageProfile; outcome: UsageOutcome } {
  const topic = (i.selectedTool !== undefined && Object.hasOwn(TOOL_TOPIC, i.selectedTool) ? TOOL_TOPIC[i.selectedTool] : undefined) ?? "general_questions";
  let action: UsageAction | undefined;
  let handover: UsageHandover | undefined;
  if (i.hostActionUrl !== undefined) {
    let path = "";
    try { path = new URL(i.hostActionUrl).pathname.toLowerCase(); } catch { /* an unreadable link counts as another link */ }
    if (FINDER_PATHS.has(path)) { action = "finder"; handover = "finder"; }
    else if (COUNSELLOR_PATHS.has(path)) { action = "counsellor"; handover = "counsellor"; }
    else action = "other_link";
  }
  const needsRecord = i.signedIn && i.selectedTool !== undefined && RECORD_TOOLS.has(i.selectedTool);
  const profile: UsageProfile = !needsRecord ? "not_needed" : i.recordArrived === true ? "arrived" : "missing";
  return { topic, ...(action ? { action } : {}), ...(handover ? { handover } : {}), profile, outcome: usageOutcomeOf(i) };
}

/** The USD to INR rate used when the caller passes none (the API passes the configured VC_USD_INR_RATE). */
export const DEFAULT_USD_INR_RATE = 85;

const MAX_SECRET_CHARS = 4096;
const MAX_ARTIFACT_BYTES = 2 * 1024 * 1024;

export interface AdminUserDoc {
  _id: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  disabled: boolean;
  createdAt: string;
  /** 28 Dec: when set, this admin sees only this site in the insight routes. */
  siteId?: string;
}
/** An admin user as listed: never the hash. */
export interface AdminUserSummary {
  email: string;
  role: AdminRole;
  disabled: boolean;
  createdAt: string;
  siteId?: string;
}
export interface SourceSyncRecord {
  at: string;
  status: SyncStatus;
  counts: Record<string, number>;
}
export interface SourceDoc {
  _id: string;
  siteId: string;
  kind: SourceKind;
  config: Record<string, unknown>;
  secretEnc?: EncryptedSecret;
  lastSync?: SourceSyncRecord;
}
/** A source as returned: `hasSecret` is the only secret signal. */
export interface SourceSummary {
  id: string;
  siteId: string;
  kind: SourceKind;
  config: Record<string, unknown>;
  hasSecret: boolean;
  lastSync?: SourceSyncRecord;
}
export interface SourceArtifactDoc {
  _id: string;
  sourceId: string;
  kind: ArtifactKind;
  data: Record<string, unknown>;
  builtAt: string;
}
export interface AuditLogDoc {
  _id: string;
  at: string;
  actorId: string;
  action: string;
  target: string;
  ok: boolean;
}
export interface TurnUsageDoc {
  _id: string;
  at: string;
  siteId: string;
  studentKey?: string;
  mode: UsageMode;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  guardrail?: string;
  answered: boolean;
  /** 7 Dec (speed): how long each named step of the turn took, whole ms. Step names and numbers only. */
  stages?: Record<string, number>;
  /** 28 Dec (feature 26): optional text-free fields from data the turn already had. Old rows lack them and stay valid. */
  topic?: UsageTopic;
  action?: UsageAction;
  handover?: UsageHandover;
  profile?: UsageProfile;
  /** How the turn ended (see usageOutcomeOf). */
  outcome?: UsageOutcome;
  /** HMAC of (site, conversation id): lets a report count conversations without holding the id. */
  conversationKey?: string;
  /** H4: set by the store on a guest row only (90 days after `at`); the planned partial expiry index removes the row then. */
  expiresAt?: Date;
}
/** 28 Dec: one mark of a test student on one site: the same keyed hash turn_usage stores, never a plain id. */
export interface TestAccountDoc {
  _id: string;
  siteId: string;
  studentKey: string;
  markedBy: string;
  markedAt: string;
}
/** What a caller hands `usage.record`. No text of any kind. `studentKey` is omitted for an anonymous turn. */
export type TurnUsageInput = Omit<TurnUsageDoc, "_id" | "at" | "expiresAt"> & { at?: string };
/** H4: how long a guest turn_usage row is kept. */
export const GUEST_USAGE_RETENTION_DAYS = 90;

export interface MetricsQuery {
  from: string | Date;
  to: string | Date;
  siteId?: string;
  /** USD to INR for `costPerStudentInr`; a config value (default DEFAULT_USD_INR_RATE). */
  usdInrRate?: number;
}
export interface MetricsResult {
  perSiteDay: Array<{ siteId: string; day: string; conversations: number }>;
  activeStudents: number;
  chatVsVoice: { chat: number; voice: number };
  tokens: number;
  costUsd: number;
  costPerStudentInr: number;
  latencyP50: number;
  latencyP95: number;
  guardrailHits: number;
  unanswered: number;
}

// ------------------------------------------------------------------ validation helpers
const SITE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SOURCE_ID = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const STUDENT_KEY = /^[0-9a-f]{64}$/;
const STAGE_NAME = /^[a-z][a-z_]{0,23}$/;
const GUARDRAIL_NAME = /^[A-Za-z0-9_.:-]{1,64}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function plainObject(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return invalid(`${what} must be an object`);
  return value as Record<string, unknown>;
}
function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], what: string): void {
  const extra = Object.keys(value).filter((k) => !allowed.includes(k));
  if (extra.length > 0) invalid(`${what}: unexpected field(s) ${extra.join(", ")}`);
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) return invalid(`${what} is not one of ${allowed.join("|")}`);
  return value as T;
}
function shortText(value: unknown, what: string, max = 256): string {
  if (typeof value !== "string" || value.length === 0 || value.length > max || CONTROL_CHARS.test(value)) {
    return invalid(`${what} must be 1-${max} printable characters`);
  }
  return value;
}
function pattern(value: unknown, re: RegExp, what: string): string {
  if (typeof value !== "string" || !re.test(value)) return invalid(`${what} is malformed`);
  return value;
}
function nonNegInt(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return invalid(`${what} must be a non-negative integer`);
  return value;
}
function nonNegNumber(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return invalid(`${what} must be a non-negative number`);
  return value;
}
function stageTimes(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const entries = Object.entries(plainObject(value, "stages"));
  if (entries.length > 32) invalid("stages has too many steps");
  for (const [k, v] of entries) out[pattern(k, STAGE_NAME, "stages step name")] = nonNegInt(v, "stages time");
  return out;
}
function isoTime(value: unknown, what: string): string {
  if (typeof value !== "string" && !(value instanceof Date)) return invalid(`${what} must be a date`);
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return invalid(`${what} is not a valid date`);
  return new Date(t).toISOString();
}
function normEmail(value: unknown): string {
  if (typeof value !== "string") return invalid("email must be a string");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return invalid("email is malformed");
  return email;
}
function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}
/** Snap float noise from summing decimals (a tenth of a nanodollar), so a sum of 0.1 + 0.2 reads 0.3. */
const snap = (n: number): number => Number(n.toFixed(9));

/** Nearest-rank percentile: the value at 1-based rank ceil(p / 100 x n) of the ascending sort; 0 for n = 0. */
export function nearestRank(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p * sorted.length) / 100)));
  return sorted[rank - 1]!;
}

/** The HMAC-SHA256 hex key that stands for one student in turn_usage: never the id, name or email. */
export function studentKeyOf(hmacKey: string | Uint8Array, siteId: string, studentId: string): string {
  if (hmacKey.length < 32) return invalid("studentKey HMAC key must be at least 32 characters");
  pattern(siteId, SITE_ID, "siteId");
  if (typeof studentId !== "string" || studentId.length === 0) return invalid("studentId must be a non-empty string");
  return createHmac("sha256", hmacKey).update(`turn_usage:v1\0${siteId}\0${studentId}`).digest("hex");
}

// ------------------------------------------------------------------ store
export interface AdminStoreOptions {
  /** base64 of exactly 32 bytes; defaults to process.env.VC_ADMIN_MASTER_KEY. Validated at construction when present. */
  masterKey?: string;
}

export interface AdminStore {
  users: {
    create(input: { email: string; passwordHash: string; role: AdminRole; siteId?: string }): Promise<AdminUserSummary>;
    /** Includes the hash: for the login check only; never hand the result to a route response. */
    findByEmail(email: string): Promise<AdminUserDoc | null>;
    list(): Promise<AdminUserSummary[]>;
    setRole(email: string, role: AdminRole): Promise<boolean>;
    disable(email: string): Promise<boolean>;
  };
  sources: {
    upsert(input: { id: string; siteId: string; kind: SourceKind; config: Record<string, unknown> }): Promise<SourceSummary>;
    get(id: string): Promise<SourceSummary | null>;
    list(siteId?: string): Promise<SourceSummary[]>;
    /** The ONLY write path for a secret: encrypts, stores the triple. Plaintext is never persisted. */
    setSecret(id: string, plain: string): Promise<void>;
    /** Server-side only (connection test, sync). Decrypts; never pass the result to a response, log or trace. */
    readSecret(id: string): Promise<string | undefined>;
    recordSync(id: string, sync: { at?: string; status: SyncStatus; counts: Record<string, number> }): Promise<boolean>;
  };
  artifacts: {
    put(input: { sourceId: string; kind: ArtifactKind; data: Record<string, unknown>; builtAt?: string }): Promise<SourceArtifactDoc>;
    getLatest(sourceId: string, kind: ArtifactKind): Promise<SourceArtifactDoc | null>;
  };
  audit: {
    append(input: { actorId: string; action: string; target: string; ok: boolean; at?: string }): Promise<AuditLogDoc>;
    list(query?: { limit?: number; before?: string }): Promise<AuditLogDoc[]>;
  };
  usage: {
    record(input: TurnUsageInput): Promise<void>;
  };
  /** 28 Dec: per-site marks of test students, by the same keyed hash turn_usage stores (never a plain id). */
  testAccounts: {
    list(siteId: string): Promise<string[]>;
    mark(siteId: string, studentKey: string, markedBy: string): Promise<void>;
    unmark(siteId: string, studentKey: string): Promise<boolean>;
  };
}

/** 28 Dec: the optional fixed-list fields of a usage row. One bad value drops ALL of them and keeps the row (its cost, time and mode still count); it never loses the row. */
function newFields(input: Pick<TurnUsageInput, "topic" | "action" | "handover" | "profile" | "outcome" | "conversationKey">): Partial<Pick<TurnUsageDoc, "topic" | "action" | "handover" | "profile" | "outcome" | "conversationKey">> {
  try {
    return {
      ...(input.topic === undefined ? {} : { topic: oneOf(input.topic, USAGE_TOPICS, "topic") }),
      ...(input.action === undefined ? {} : { action: oneOf(input.action, USAGE_ACTIONS, "action") }),
      ...(input.handover === undefined ? {} : { handover: oneOf(input.handover, USAGE_HANDOVERS, "handover") }),
      ...(input.profile === undefined ? {} : { profile: oneOf(input.profile, USAGE_PROFILES, "profile") }),
      ...(input.outcome === undefined ? {} : { outcome: oneOf(input.outcome, USAGE_OUTCOMES, "outcome") }),
      ...(input.conversationKey === undefined ? {} : { conversationKey: pattern(input.conversationKey, STUDENT_KEY, "conversationKey (must be a 64-hex HMAC)") }),
    };
  } catch {
    return {};
  }
}

export function createAdminStore(db: Db, options: AdminStoreOptions = {}): AdminStore {
  const usersC = (): Collection<AdminUserDoc> => db.collection<AdminUserDoc>("admin_users");
  const sourcesC = (): Collection<SourceDoc> => db.collection<SourceDoc>("sources");
  const artifactsC = (): Collection<SourceArtifactDoc> => db.collection<SourceArtifactDoc>("source_artifacts");
  const auditC = (): Collection<AuditLogDoc> => db.collection<AuditLogDoc>("audit_log");
  const usageC = (): Collection<TurnUsageDoc> => db.collection<TurnUsageDoc>("turn_usage");
  const testC = (): Collection<TestAccountDoc> => db.collection<TestAccountDoc>("test_accounts");

  // Refuse a malformed master key now (startup / construction), not at the first secret write.
  const configured = options.masterKey ?? process.env[MASTER_KEY_ENV];
  const masterKey: Buffer | undefined = configured !== undefined && configured !== "" ? parseMasterKey(configured) : undefined;
  const requireMasterKey = (): Buffer => {
    if (masterKey === undefined) throw new SecretsError(`${MASTER_KEY_ENV} is not configured`);
    return masterKey;
  };

  const summaryOfUser = (u: AdminUserDoc): AdminUserSummary => ({ email: u.email, role: u.role, disabled: u.disabled, createdAt: u.createdAt, ...(u.siteId === undefined ? {} : { siteId: u.siteId }) });
  const summaryOfSource = (s: SourceDoc): SourceSummary => ({
    id: s._id,
    siteId: s.siteId,
    kind: s.kind,
    config: s.config,
    hasSecret: s.secretEnc !== undefined,
    ...(s.lastSync === undefined ? {} : { lastSync: s.lastSync }),
  });

  return {
    users: {
      async create(input) {
        const email = normEmail(input.email);
        const role = oneOf(input.role, ADMIN_ROLES, "role");
        if (typeof input.passwordHash !== "string" || input.passwordHash.length === 0 || input.passwordHash.length > 1024) {
          invalid("passwordHash must be a non-empty hash string");
        }
        const doc: AdminUserDoc = { _id: email, email, passwordHash: input.passwordHash, role, disabled: false, createdAt: new Date().toISOString(), ...(input.siteId === undefined ? {} : { siteId: pattern(input.siteId, SITE_ID, "siteId") }) };
        try {
          await usersC().insertOne(doc as never);
        } catch (err) {
          if (isDuplicateKey(err)) throw new AdminStoreError("exists", "an admin with that email already exists");
          throw err;
        }
        return summaryOfUser(doc);
      },
      async findByEmail(email) {
        return (await usersC().findOne({ _id: normEmail(email) } as never)) ?? null;
      },
      async list() {
        const rows = await usersC().find({} as never).toArray();
        return rows.map(summaryOfUser).sort((a, b) => a.email.localeCompare(b.email));
      },
      async setRole(email, role) {
        const r = oneOf(role, ADMIN_ROLES, "role");
        const res = await usersC().updateOne({ _id: normEmail(email) } as never, { $set: { role: r } } as never);
        return res.matchedCount === 1;
      },
      async disable(email) {
        const res = await usersC().updateOne({ _id: normEmail(email) } as never, { $set: { disabled: true } } as never);
        return res.matchedCount === 1;
      },
    },

    sources: {
      async upsert(input) {
        const id = pattern(input.id, SOURCE_ID, "source id");
        const siteId = pattern(input.siteId, SITE_ID, "siteId");
        const kind = oneOf(input.kind, SOURCE_KINDS, "kind");
        const config = plainObject(input.config, "config");
        const secretPaths = findSecretLikeFields(config);
        if (secretPaths.length > 0) invalid(`config holds secret-like value(s) at: ${secretPaths.join(", ")}`);
        // Bind secrets to the destination they were provisioned for. No retarget/clear API exists:
        // a new destination must use a new source and explicitly provision its own secret.
        const current = await sourcesC().findOne({ _id: id } as never);
        const keys = ['platform', 'siteId', 'host', 'port', 'database', 'user', 'sslmode', 'passwordRef', 'caFileRef', 'owner', 'repo', 'branch', 'tokenRef'];
        if (current?.secretEnc && (current.siteId !== siteId || current.kind !== kind || keys.some(k => (current.config[k] ?? (k === 'platform' ? 'pathlynks' : undefined)) !== (config[k] ?? (k === 'platform' ? 'pathlynks' : undefined))))) invalid('credential destination cannot be changed');
        if (!current) {
          await sourcesC().insertOne({ _id: id, siteId, kind, config } as never);
        } else {
          // CAS also closes the race with setSecret and a concurrent config writer.
          const filter: Record<string, unknown> = { _id: id, siteId: current.siteId, kind: current.kind };
          for (const k of keys) filter['config.' + k] = current.config[k] === undefined ? { $exists: false } : current.config[k];
          if (current.secretEnc) {
            filter['secretEnc.iv'] = current.secretEnc.iv;
            filter['secretEnc.ct'] = current.secretEnc.ct;
            filter['secretEnc.tag'] = current.secretEnc.tag;
          } else filter.secretEnc = { $exists: false };
          const changed = await sourcesC().updateOne(filter as never, { $set: { siteId, kind, config } } as never);
          if (changed.matchedCount !== 1) invalid('source changed concurrently');
        }
        const stored = await sourcesC().findOne({ _id: id } as never);
        return summaryOfSource(stored!);
      },
      async get(id) {
        const s = await sourcesC().findOne({ _id: pattern(id, SOURCE_ID, "source id") } as never);
        return s === null ? null : summaryOfSource(s);
      },
      async list(siteId) {
        const filter = siteId === undefined ? {} : { siteId: pattern(siteId, SITE_ID, "siteId") };
        const rows = await sourcesC().find(filter as never).toArray();
        return rows.map(summaryOfSource).sort((a, b) => a.id.localeCompare(b.id));
      },
      async setSecret(id, plain) {
        const sourceId = pattern(id, SOURCE_ID, "source id");
        if (typeof plain !== "string" || plain.length === 0 || plain.length > MAX_SECRET_CHARS) invalid(`secret must be 1-${MAX_SECRET_CHARS} characters`);
        const secretEnc = encryptSecret(plain, requireMasterKey());
        const current = await sourcesC().findOne({ _id: sourceId } as never);
        if (!current) throw new AdminStoreError('not_found', 'no such source');
        const filter: Record<string, unknown> = { _id: sourceId, siteId: current.siteId, kind: current.kind };
        for (const k of ['platform', 'siteId', 'host', 'port', 'database', 'user', 'sslmode', 'passwordRef', 'caFileRef', 'owner', 'repo', 'branch', 'tokenRef']) filter['config.' + k] = current.config[k] === undefined ? { $exists: false } : current.config[k];
        const res = await sourcesC().updateOne(filter as never, { $set: { secretEnc } } as never);
        if (res.matchedCount !== 1) throw new AdminStoreError("not_found", "no such source");
      },
      async readSecret(id) {
        const s = await sourcesC().findOne({ _id: pattern(id, SOURCE_ID, "source id") } as never);
        if (s === null || s.secretEnc === undefined) return undefined;
        if (!isEncryptedSecret(s.secretEnc)) throw new SecretsError("decryption failed");
        return decryptSecret(s.secretEnc, requireMasterKey());
      },
      async recordSync(id, sync) {
        const sourceId = pattern(id, SOURCE_ID, "source id");
        onlyKeys(plainObject(sync, "sync"), ["at", "status", "counts"], "sync");
        const status = oneOf(sync.status, SYNC_STATUSES, "status");
        const countsIn = plainObject(sync.counts, "counts");
        const keys = Object.keys(countsIn);
        if (keys.length > 32) invalid("counts has too many entries");
        const counts: Record<string, number> = {};
        for (const k of keys) {
          pattern(k, /^[A-Za-z0-9_.-]{1,48}$/, "counts key");
          counts[k] = nonNegInt(countsIn[k], `counts.${k}`);
        }
        const lastSync: SourceSyncRecord = { at: sync.at === undefined ? new Date().toISOString() : isoTime(sync.at, "at"), status, counts };
        const res = await sourcesC().updateOne({ _id: sourceId } as never, { $set: { lastSync } } as never);
        return res.matchedCount === 1;
      },
    },

    artifacts: {
      async put(input) {
        const sourceId = pattern(input.sourceId, SOURCE_ID, "sourceId");
        const kind = oneOf(input.kind, ARTIFACT_KINDS, "kind");
        const data = plainObject(input.data, "data");
        // Schema and navigation only: the shape of a schema map / route catalogue, never row data.
        if (kind === "schema_map") plainObject(data.tables, "data.tables");
        else if (!Array.isArray(data.routes)) invalid("data.routes must be an array");
        if (JSON.stringify(data).length > MAX_ARTIFACT_BYTES) invalid("data is too large");
        const builtAt = input.builtAt === undefined ? new Date().toISOString() : isoTime(input.builtAt, "builtAt");
        const doc: SourceArtifactDoc = { _id: `${sourceId}:${kind}:${builtAt}`, sourceId, kind, data, builtAt };
        await artifactsC().updateOne({ _id: doc._id } as never, { $set: { sourceId, kind, data, builtAt } } as never, { upsert: true });
        return doc;
      },
      async getLatest(sourceId, kind) {
        const rows = await artifactsC()
          .find({ sourceId: pattern(sourceId, SOURCE_ID, "sourceId"), kind: oneOf(kind, ARTIFACT_KINDS, "kind") } as never)
          .sort({ builtAt: -1 })
          .limit(1)
          .toArray();
        return rows[0] ?? null;
      },
    },

    audit: {
      async append(input) {
        onlyKeys(plainObject(input, "audit entry"), ["actorId", "action", "target", "ok", "at"], "audit entry");
        if (typeof input.ok !== "boolean") invalid("ok must be a boolean");
        const doc: AuditLogDoc = {
          _id: randomUUID(),
          at: input.at === undefined ? new Date().toISOString() : isoTime(input.at, "at"),
          actorId: shortText(input.actorId, "actorId"),
          action: shortText(input.action, "action", 128),
          target: shortText(input.target, "target"),
          ok: input.ok,
        };
        await auditC().insertOne(doc as never);
        return doc;
      },
      async list(query = {}) {
        const limit = query.limit === undefined ? 100 : Math.min(500, Math.max(1, nonNegInt(query.limit, "limit")));
        const filter = query.before === undefined ? {} : { at: { $lt: isoTime(query.before, "before") } };
        return auditC().find(filter as never).sort({ at: -1 }).limit(limit).toArray();
      },
    },

    usage: {
      async record(input) {
        onlyKeys(plainObject(input, "turn usage"), ["at", "siteId", "studentKey", "mode", "inputTokens", "outputTokens", "costUsd", "latencyMs", "guardrail", "answered", "stages", "topic", "action", "handover", "profile", "outcome", "conversationKey"], "turn usage");
        if (typeof input.answered !== "boolean") invalid("answered must be a boolean");
        const doc: TurnUsageDoc = {
          _id: randomUUID(),
          at: input.at === undefined ? new Date().toISOString() : isoTime(input.at, "at"),
          siteId: pattern(input.siteId, SITE_ID, "siteId"),
          ...(input.studentKey === undefined ? {} : { studentKey: pattern(input.studentKey, STUDENT_KEY, "studentKey (must be the 64-hex HMAC, never an id)") }),
          mode: oneOf(input.mode, USAGE_MODES, "mode"),
          inputTokens: nonNegInt(input.inputTokens, "inputTokens"),
          outputTokens: nonNegInt(input.outputTokens, "outputTokens"),
          costUsd: nonNegNumber(input.costUsd, "costUsd"),
          latencyMs: nonNegNumber(input.latencyMs, "latencyMs"),
          ...(input.guardrail === undefined ? {} : { guardrail: pattern(input.guardrail, GUARDRAIL_NAME, "guardrail (a rule name, not text)") }),
          answered: input.answered,
          ...(input.stages === undefined ? {} : { stages: stageTimes(input.stages) }),
          ...newFields(input),
        };
        if (doc.mode === "guest") doc.expiresAt = new Date(Date.parse(doc.at) + GUEST_USAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
        await usageC().insertOne(doc as never);
      },
    },

    testAccounts: {
      async list(siteId) {
        const rows = await testC().find({ siteId: pattern(siteId, SITE_ID, "siteId") } as never).toArray();
        return rows.map((r) => r.studentKey).sort();
      },
      async mark(siteId, studentKey, markedBy) {
        const site = pattern(siteId, SITE_ID, "siteId");
        const key = pattern(studentKey, STUDENT_KEY, "studentKey (must be the 64-hex HMAC, never an id)");
        await testC().updateOne({ _id: `${site}:${key}` } as never, { $setOnInsert: { siteId: site, studentKey: key, markedBy: shortText(markedBy, "markedBy"), markedAt: new Date().toISOString() } } as never, { upsert: true });
      },
      async unmark(siteId, studentKey) {
        const site = pattern(siteId, SITE_ID, "siteId");
        const key = pattern(studentKey, STUDENT_KEY, "studentKey (must be the 64-hex HMAC, never an id)");
        const res = await testC().deleteOne({ _id: `${site}:${key}` } as never);
        return res.deletedCount === 1;
      },
    },
  };
}

// ------------------------------------------------------------------ VA17: metrics
const USAGE_PROJECTION = { at: 1, siteId: 1, studentKey: 1, mode: 1, inputTokens: 1, outputTokens: 1, costUsd: 1, latencyMs: 1, guardrail: 1, answered: 1 } as const;

/**
 * Aggregates turn_usage over [from, to) (from inclusive, to exclusive, UTC), optionally for one site.
 * `perSiteDay.conversations` counts turn rows (one row per chat or voice turn); `tokens` = input + output;
 * latency percentiles are nearest-rank over the rows in range; `costPerStudentInr` = costUsd x rate /
 * activeStudents (0 when there are no identified students). Sums are snapped to 9 decimals.
 */
export async function aggregateMetrics(db: Db, query: MetricsQuery): Promise<MetricsResult> {
  let from: string;
  let to: string;
  try {
    from = isoTime(query.from, "from");
    to = isoTime(query.to, "to");
  } catch {
    throw new AdminStoreError("range", "from and to must be valid dates");
  }
  if (!(from < to)) throw new AdminStoreError("range", "from must be before to");
  const rate = query.usdInrRate === undefined ? DEFAULT_USD_INR_RATE : query.usdInrRate;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) invalid("usdInrRate must be a positive number");
  const filter: Record<string, unknown> = { at: { $gte: from, $lt: to } };
  if (query.siteId !== undefined) filter.siteId = pattern(query.siteId, SITE_ID, "siteId");
  const rows = await db
    .collection<TurnUsageDoc>("turn_usage")
    .find(filter as never, { projection: USAGE_PROJECTION as never })
    .toArray();

  const perCell = new Map<string, { siteId: string; day: string; conversations: number }>();
  const students = new Set<string>();
  const latencies: number[] = [];
  let chat = 0;
  let voice = 0;
  let tokens = 0;
  let cost = 0;
  let guestCost = 0; // D-181: guest rows are cost with no student behind them; they stay out of the per-student figure
  let guardrailHits = 0;
  let unanswered = 0;
  for (const r of rows) {
    const day = r.at.slice(0, 10);
    const cellKey = `${day}\0${r.siteId}`;
    // H4: a guest row is a cost and a token count, not a conversation of a known student: perSiteDay.conversations stays what it was before guest rows existed.
    if (r.mode !== "guest") {
      const cell = perCell.get(cellKey) ?? { siteId: r.siteId, day, conversations: 0 };
      cell.conversations += 1;
      perCell.set(cellKey, cell);
    }
    if (r.studentKey !== undefined) students.add(r.studentKey);
    if (r.mode === "voice") voice += 1;
    else if (r.mode === "chat") chat += 1; // D-181: a guest row is a conversation and a cost, but neither a chat nor a voice figure
    tokens += r.inputTokens + r.outputTokens;
    cost += r.costUsd;
    if (r.mode === "guest") guestCost += r.costUsd;
    latencies.push(r.latencyMs);
    if (r.guardrail !== undefined) guardrailHits += 1;
    if (r.answered === false) unanswered += 1;
  }
  const costUsd = snap(cost);
  return {
    perSiteDay: [...perCell.values()].sort((a, b) => a.day.localeCompare(b.day) || a.siteId.localeCompare(b.siteId)),
    activeStudents: students.size,
    chatVsVoice: { chat, voice },
    tokens,
    costUsd,
    costPerStudentInr: students.size === 0 ? 0 : snap(((cost - guestCost) * rate) / students.size),
    latencyP50: nearestRank(latencies, 50),
    latencyP95: nearestRank(latencies, 95),
    guardrailHits,
    unanswered,
  };
}

// ------------------------------------------------------------------ feature 26: per-site report
/** One figure of the report. `value` null means "not recorded" and `reason` says why in plain words; `partial` means some turns of the range lacked the field or the data is incomplete (see `reason`). */
export interface ReportMetric {
  value: number | null;
  reason?: string;
  partial?: true;
}
export interface TopicItem {
  topic: UsageTopic;
  count: number;
}
export interface SiteReport {
  siteId: string;
  from: string;
  to: string;
  /** Conversations per kind; there is no mixed sum. A voice session counts as one conversation. */
  conversations: { guest: ReportMetric; signedIn: ReportMetric; voice: ReportMetric };
  /** Messages (turns) per kind; there is no mixed sum. A voice row is one session. */
  modes: { guest: ReportMetric; signedIn: ReportMetric; voice: ReportMetric };
  /** How chat turns ended (guest + signed-in text). Safety replies are their own figure, not failures. */
  answers: { answered: ReportMetric; noSource: ReportMetric; failed: ReportMetric; safety: ReportMetric; signInAsked: ReportMetric };
  answerTimeMs: { p50: ReportMetric; p90: ReportMetric };
  costUsd: ReportMetric;
  handovers: { finder: ReportMetric; counsellor: ReportMetric };
  profileRecords: { needed: ReportMetric; arrived: ReportMetric; missing: ReportMetric };
  testTurns: ReportMetric;
  /** Topics under 5 turns are never shown with a number. Hidden topics are given as ONE group ("other"), and a single hidden topic is folded into it with the smallest shown one, so nothing can be subtracted. */
  topics: { items: TopicItem[] | null; other?: { count: number | null; fewerThan?: number }; reason?: string; partial?: true };
}
export const REPORT_MAX_DAYS = 62;
export const GUEST_PARTIAL_REASON = "guest rows are kept 90 days";
/** Under this many different signed-in students in the range, the report shows signed-in turns only. */
export const SIGNED_IN_MIN_STUDENTS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

interface UsageBucket {
  _id: { mode: UsageMode; outcome: UsageOutcome | null; topic: UsageTopic | null; handover: UsageHandover | null; profile: UsageProfile | null };
  n: number;
  cost: number;
}

/**
 * Aggregates turn_usage for ONE site over [from, to) (at most 62 days; the caller picks IST month edges). Done in the database ($group / $count / one-row sorted reads), never by loading rows.
 * Rows of marked test accounts are left out of every figure and counted in `testTurns`. A figure that depends on the 28 Dec fields counts only rows that carry them:
 * none recorded gives null + reason, some recorded gives the count with `partial`. A range that starts before the guest-row retention (90 days before `now`) marks guest and mixed figures partial.
 */
export async function aggregateSiteReport(db: Db, query: { siteId: string; from: string | Date; to: string | Date; now?: Date }): Promise<SiteReport> {
  const siteId = pattern(query.siteId, SITE_ID, "siteId");
  let from: string;
  let to: string;
  try {
    from = isoTime(query.from, "from");
    to = isoTime(query.to, "to");
  } catch {
    throw new AdminStoreError("range", "from and to must be valid dates");
  }
  if (!(from < to)) throw new AdminStoreError("range", "from must be before to");
  if (Date.parse(to) - Date.parse(from) > REPORT_MAX_DAYS * DAY_MS) throw new AdminStoreError("range", `the range may be at most ${REPORT_MAX_DAYS} days`);
  const nowMs = (query.now ?? new Date()).getTime();
  const guestPartial = Date.parse(from) < nowMs - GUEST_USAGE_RETENTION_DAYS * DAY_MS;

  const usage = db.collection<TurnUsageDoc>("turn_usage");
  const testKeys = (await db.collection<TestAccountDoc>("test_accounts").find({ siteId } as never).toArray()).map((t) => t.studentKey);
  const base = { siteId, at: { $gte: from, $lt: to } };
  const real = testKeys.length === 0 ? base : { ...base, studentKey: { $nin: testKeys } };
  const countOf = (filter: Record<string, unknown>): Promise<number> => usage.countDocuments(filter as never);
  const distinct = async (filter: Record<string, unknown>, field: string): Promise<number> => {
    const out = await usage.aggregate<{ n: number }>([{ $match: filter }, { $group: { _id: `$${field}` } }, { $count: "n" }]).toArray();
    return out[0]?.n ?? 0;
  };

  // One bounded result: a bucket per (mode, outcome, topic, handover, profile) that occurs, at most a few hundred.
  const raw = await usage
    .aggregate<UsageBucket>([
      { $match: real },
      { $group: { _id: { mode: "$mode", outcome: "$outcome", topic: "$topic", handover: "$handover", profile: "$profile" }, n: { $sum: 1 }, cost: { $sum: "$costUsd" } } },
    ])
    .toArray();
  // The server leaves a missing field out of the group key object; read it as null.
  const buckets: UsageBucket[] = raw.map((b) => ({ ...b, _id: { mode: b._id.mode, outcome: b._id.outcome ?? null, topic: b._id.topic ?? null, handover: b._id.handover ?? null, profile: b._id.profile ?? null } }));
  const sumOf = (rows: UsageBucket[], pick: (b: UsageBucket) => boolean, field: "n" | "cost" = "n"): number => rows.filter(pick).reduce((a, b) => a + b[field], 0);
  const guestN = sumOf(buckets, (b) => b._id.mode === "guest");
  const chatN = sumOf(buckets, (b) => b._id.mode === "chat");
  const voiceN = sumOf(buckets, (b) => b._id.mode === "voice");
  // Small site: with fewer than 5 different signed-in students, every figure that mixes in the signed-in side is read from guest rows only,
  // so no total, topic, answer, cost, time or mode figure carries a signed-in part that could be found by subtraction.
  const signedInStudents = chatN + voiceN === 0 ? 0 : await distinct({ ...real, mode: { $in: ["chat", "voice"] }, studentKey: { $exists: true } }, "studentKey");
  const smallSite = signedInStudents > 0 && signedInStudents < SIGNED_IN_MIN_STUDENTS;
  const view = smallSite ? buckets.filter((b) => b._id.mode === "guest") : buckets;
  const sum = (pick: (b: UsageBucket) => boolean, field: "n" | "cost" = "n"): number => sumOf(view, pick, field);
  const isTurn = (b: UsageBucket): boolean => b._id.mode !== "voice";
  const turnsN = sum(isTurn);
  const totalN = sum(() => true);

  const NOT_YET = "not recorded: turns in this period were saved before this figure was tracked";
  const NO_TURNS = "not recorded: there were no chat turns in this period";
  const num = (value: number): ReportMetric => ({ value });
  const withReason = (m: ReportMetric, reason: string): ReportMetric => ({ ...m, partial: true, reason: m.reason === undefined ? reason : `${m.reason}; ${reason}` });
  /** A guest or mixed figure over a range that reaches past guest retention is incomplete. A figure that is null (nothing to show) stays as it is. */
  const guesty = (m: ReportMetric): ReportMetric => (guestPartial && m.value !== null ? withReason(m, GUEST_PARTIAL_REASON) : m);
  /** 28 Dec: on a small site a mixed figure is read from guest turns only, so it must say so (it must never look like the figure for everybody). */
  const GUEST_ONLY = `guest chats only: fewer than ${SIGNED_IN_MIN_STUDENTS} different signed-in students this period`;
  const mixed = (m: ReportMetric): ReportMetric => (smallSite && m.value !== null ? withReason(guesty(m), GUEST_ONLY) : guesty(m));
  const noTurns = smallSite ? `not recorded: ${GUEST_ONLY}, and there were no guest chat turns` : NO_TURNS;
  /** A count over the rows that carry one field: `recordedN` of `ofN` rows carry it. */
  const recordedMetric = (count: number, recordedN: number, ofN: number): ReportMetric => {
    if (ofN === 0) return { value: null, reason: noTurns };
    if (recordedN === 0) return { value: null, reason: NOT_YET };
    return recordedN < ofN ? { value: count, partial: true, reason: "counted only from turns that recorded it" } : num(count);
  };

  // conversations: distinct keyed ids per kind; a turn without a key (an old row) makes the figure partial.
  const conversationsOf = async (mode: "guest" | "chat", turnsOfKind: number): Promise<ReportMetric> => {
    if (turnsOfKind === 0) return { value: 0 };
    const keyedRows = await countOf({ ...real, mode, conversationKey: { $exists: true } });
    if (keyedRows === 0) return { value: null, reason: NOT_YET };
    const value = await distinct({ ...real, mode, conversationKey: { $exists: true } }, "conversationKey");
    return keyedRows < turnsOfKind ? { value, partial: true, reason: "counted only from turns that recorded it" } : num(value);
  };

  const SMALL = `fewer than ${SIGNED_IN_MIN_STUDENTS} different signed-in students this period, so only the number of turns is shown`;
  const smallMetric: ReportMetric = { value: null, reason: SMALL };

  const conversations = {
    guest: guesty(await conversationsOf("guest", guestN)),
    signedIn: smallSite ? smallMetric : await conversationsOf("chat", chatN),
    voice: num(voiceN),
  };

  // answers: only turns that carry an outcome count; a count with some turns lacking one is partial.
  const withOutcome = sum((b) => isTurn(b) && b._id.outcome !== null);
  const outcomeMetric = (kind: UsageOutcome): ReportMetric => mixed(recordedMetric(sum((b) => isTurn(b) && b._id.outcome === kind), withOutcome, turnsN));
  // Failed signed-in turns are written only from this release: signed-in rows saved before it carry no outcome, so a failed count over them is not a plain figure.
  const FAILED_NOTE = "failed signed-in turns are recorded only from this release";
  const chatNoOutcome = sum((b) => b._id.mode === "chat" && b._id.outcome === null);
  const failedMetric = (): ReportMetric => {
    const m = outcomeMetric("failed");
    return chatNoOutcome > 0 ? mixed({ value: m.value, partial: true, reason: FAILED_NOTE }) : m;
  };
  const answers = { answered: outcomeMetric("answered"), noSource: outcomeMetric("no_source"), failed: failedMetric(), safety: outcomeMetric("safety"), signInAsked: outcomeMetric("sign_in") };

  // answer time: the value at nearest rank, read as ONE row of the sorted field (sort + skip + limit), never the whole list.
  const turnFilter = smallSite ? { ...real, mode: "guest" } : { ...real, mode: { $ne: "voice" } };
  const timeAt = async (p: number): Promise<ReportMetric> => {
    if (turnsN === 0) return { value: null, reason: noTurns };
    const rank = Math.min(turnsN, Math.max(1, Math.ceil((p * turnsN) / 100)));
    const [row] = await usage.find(turnFilter as never, { projection: { latencyMs: 1 }, sort: { latencyMs: 1 }, skip: rank - 1, limit: 1, allowDiskUse: true } as never).toArray();
    return row === undefined ? { value: null, reason: noTurns } : mixed(num(row.latencyMs));
  };

  const cost = sum(() => true, "cost");
  const costMetric: ReportMetric = totalN === 0 ? { value: null, reason: smallSite ? noTurns : "not recorded: there were no turns in this period" } : cost === 0 ? { value: null, reason: "not recorded: no model cost was reported for these turns" } : mixed(num(snap(cost)));

  const topicRows = sum((b) => isTurn(b) && b._id.topic !== null);
  const handoverMetric = (kind: UsageHandover): ReportMetric => mixed(recordedMetric(sum((b) => isTurn(b) && b._id.handover === kind), topicRows, turnsN));

  // profile records are a signed-in figure (only a signed-in turn can need one).
  const chatWithProfile = sum((b) => b._id.mode === "chat" && b._id.profile !== null);
  const needed = sum((b) => b._id.mode === "chat" && (b._id.profile === "arrived" || b._id.profile === "missing"));
  const profileMetric = (n: number): ReportMetric => (smallSite ? smallMetric : recordedMetric(n, chatWithProfile, chatN));

  const counts = new Map<UsageTopic, number>();
  for (const b of view) if (isTurn(b) && b._id.topic !== null && (USAGE_TOPICS as readonly string[]).includes(b._id.topic)) counts.set(b._id.topic, (counts.get(b._id.topic) ?? 0) + b.n);
  const ordered = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  let shown = ordered.filter(([, n]) => n >= TOPIC_MIN_COUNT);
  const hidden = ordered.filter(([, n]) => n < TOPIC_MIN_COUNT);
  let other: { count: number | null; fewerThan?: number } | undefined;
  if (hidden.length > 0) {
    const group = [...hidden];
    // The hidden group must reach 5 or it could be found by subtraction from a total: fold the smallest shown topics into it until it does.
    let total = group.reduce((a, [, n]) => a + n, 0);
    while (total < TOPIC_MIN_COUNT && shown.length > 0) { const [t, n] = shown.pop()!; group.push([t, n]); total += n; }
    other = total >= TOPIC_MIN_COUNT ? { count: total } : { count: null, fewerThan: TOPIC_MIN_COUNT };
  }
  const topics: SiteReport["topics"] =
    topicRows === 0
      ? { items: null, reason: turnsN === 0 ? noTurns : NOT_YET }
      : { items: shown.map(([topic, count]) => ({ topic, count })), ...(other ? { other } : {}), ...(topicRows < turnsN ? { partial: true as const, reason: "counted only from turns that recorded it" } : {}) };
  for (const why of [...(guestPartial ? [GUEST_PARTIAL_REASON] : []), ...(smallSite ? [GUEST_ONLY] : [])]) {
    if (topicRows === 0) break;
    topics.partial = true;
    topics.reason = topics.reason === undefined ? why : `${topics.reason}; ${why}`;
  }

  const testTurns: ReportMetric = testKeys.length === 0 ? { value: null, reason: "not recorded: no test accounts are marked for this site" } : num(await countOf({ ...base, studentKey: { $in: testKeys } }));

  // A hidden topic group with no shown row to fold into means every turn is in it: the turn totals would give the hidden figure, so they are hidden too.
  const totalsHidden = topics.other !== undefined && topics.other.count === null;
  const TOTALS: ReportMetric = { value: null, reason: "fewer than 5 turns in this period, so the totals are not shown" };
  const hiddenAnswers = { answered: TOTALS, noSource: TOTALS, failed: TOTALS, safety: TOTALS, signInAsked: TOTALS };
  return {
    siteId,
    from,
    to,
    conversations,
    modes: totalsHidden ? { guest: TOTALS, signedIn: TOTALS, voice: num(voiceN) } : { guest: guesty(num(guestN)), signedIn: num(chatN), voice: num(voiceN) },
    answers: totalsHidden ? hiddenAnswers : answers,
    answerTimeMs: { p50: await timeAt(50), p90: await timeAt(90) },
    costUsd: costMetric,
    handovers: { finder: handoverMetric("finder"), counsellor: handoverMetric("counsellor") },
    profileRecords: { needed: profileMetric(needed), arrived: profileMetric(sum((b) => b._id.mode === "chat" && b._id.profile === "arrived")), missing: profileMetric(sum((b) => b._id.mode === "chat" && b._id.profile === "missing")) },
    testTurns,
    topics,
  };
}
