/**
 * pc-partner-keys (D-111; spec K1-K5): per-partner API keys for the VC API.
 *
 * New file, on purpose: this is genuinely new functionality (apps/api had JWT auth and one anonymous route, no partner registry). It owns
 *   - the `partners` collection of the virtual_counsellor database (one document per partner, `_id` = partnerId), and the add / rotate / revoke / list
 *     operations the CLI (apps/api/scripts/partner.ts) runs;
 *   - the key format and its storage. Every partner has TWO keys with scopes: a PAGE key `vck_pub_<partnerId>_<43-char base64url>` (sits in public HTML;
 *     opens only the public chat route, and from a browser only for the partner's own origins) and a SERVER key `vck_srv_<partnerId>_<43-char base64url>`
 *     (stays on the partner's backend; opens only the student chat routes, never gets CORS). A key used outside its scope is the same uniform 401 as any bad key.
 *     Only HMAC-SHA256(key, VC_PARTNER_KEY_PEPPER) and a short prefix are kept, per scope. A raw key is returned once, by add and rotate, and is in no log,
 *     document or listing;
 *   - the in-process registry the routes ask ("whose key is this?"): one cached read of the whole partner list, at most 60 s old, so a revoke or a
 *     rotate takes effect on a running server within 60 s (clarified default 1; a freshly started server sees it at once);
 *   - `withPartnerRoutes`: the outermost wrapper of the HTTP handler. It answers CORS preflights and adds Access-Control-Allow-Origin to a keyed
 *     response, and serves GET /v1/partner/openapi.json.
 *
 * What is guaranteed here, and what is not:
 *  - A partner id is ^[a-z0-9-]{2,32}$ (no underscore), so a key splits on its first two underscores and the id is always a valid tenant id.
 *  - A key is checked by comparing HMACs with timingSafeEqual; an unknown id, a revoked partner and a wrong secret cost the same work and give the
 *    same answer (undefined). The caller maps every one of them to one 401.
 *  - CORS is decided per credential, never by nginx and never `*`. A browser preflight carries no credential, so it is granted when the Origin is in the list of ANY
 *    active partner; the real request is granted only when ITS credential is valid and the Origin is in THAT partner's list: a page key for the public chat route and
 *    the anonymous voice session route, and (signed-in-token-hook) a partner site's VERIFIED student token for the student chat routes (isStudentChatPath), where an
 *    Origin that is not on the token's own partner's list is a 401. A server key never gets CORS. The partner openapi route also takes part; the student voice stream
 *    and every other route never do. Credentials (cookies) are never allowed.
 *  - A partner's own student-token keys (`studentToken`, up to two, by kid) are written only by the CLI (`partner token-key`); the registry hands them to the
 *    student-token verifier (auth.ts createPartnerStudentVerifier) from the same 60 s cache, so a removed key stops working within 60 s.
 *  - A page key is public by construction (it is in the page source), so it can open nothing but the anonymous public chat route, which anyone can already
 *    call; it can never read or write a student. The server key is the only credential for student data.
 *  - The store is the only thing this module writes, and only from the CLI. The request path only reads.
 */
import { createHmac, createPrivateKey, createPublicKey, randomBytes, timingSafeEqual, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";
import { invalidatePendingPublications, type anonymousCountersCollection } from "@vc/db";
import { pathlynksCategoryFit, pathlynksCategoryName } from "@vc/engine";
import { PATH_ID_PATTERN, respond, type ApiHandler, type ApiRequest, type ApiResponse } from "./server.js";
import { PARTNER_OPENAPI } from "./openapi.js";
import { bearerToken, publicKeyAlgorithm, type PartnerStudentTokenConfig, type PartnerStudentVerifier } from "./auth.js";

type VcDb = Parameters<typeof anonymousCountersCollection>[0];

/** The environment names (B11: values live only in .env). */
export const PARTNER_PEPPER_ENV = "VC_PARTNER_KEY_PEPPER";
export const PARTNER_KEY_REQUIRED_ENV = "VC_PARTNER_KEY_REQUIRED";
/** The request header a widget or an anonymous caller sends its key in. */
export const PARTNER_KEY_HEADER = "x-vc-key";
export const STUDENT_ID_HEADER = "x-vc-student-id";
export const STUDENT_AGE_HEADER = "x-vc-student-age";
export const GUARDIAN_CONSENT_HEADER = "x-vc-guardian-consent";

export const PARTNER_ID_PATTERN = /^[a-z0-9-]{2,32}$/;
/**
 * A partner id becomes the tenant id of every record its server key writes (K3), so it must never equal a tenant that already exists. The tenants of the
 * Vidysea JWT path are claims inside signed tokens, not a list in the server config, so they cannot be read here; this module refuses the sandbox tenant id and
 * a short reserved list of names that look like a platform tenant (each name alone, and each name + separator + suffix such as `sandbox-1`), the tenants this repo
 * itself writes under, and the operator-listed VC_RESERVED_TENANT_IDS plus the sandbox tenant id of startApi (`PartnerOpContext.reservedIds` for add,
 * `PartnerRegistryOptions.reservedIds` for every request, so a partner record made earlier or a tenant configured later is refused at request time too).
 */
export const RESERVED_PARTNER_IDS: readonly string[] = ["sandbox", "admin", "system", "root", "default", "internal"];
/** The tenants this repo itself writes under (apps/web/demo/seed.ts `vc-synthetic-demo`, packages/engine/evals/score.ts `scribe-evaluation`): refused as an exact id. */
export const KNOWN_TENANT_IDS: readonly string[] = ["vc-synthetic-demo", "scribe-evaluation"];
/**
 * The configured tenant ids that cannot be read from anywhere else (pc-reserved-ids, ISS-pc-partner-keys-1): a comma- or space-separated list of the tenant ids the
 * Vidysea JWT path and the sandbox use (`tenant` claims are inside signed tokens, so only the operator knows them). The CLI and the running server both read it.
 */
export const RESERVED_TENANT_IDS_ENV = "VC_RESERVED_TENANT_IDS";
/** A tenant id as @vc/db accepts it (TENANT_ID_PATTERN): the list is validated with the same shape, so a typo fails closed instead of silently reserving nothing. */
const CONFIGURED_TENANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** The one fold every reserved-id comparison uses (NFKC, lower-case): isReservedPartnerId, the env parsers and startApi's sandbox guard (pc-hardening H4). */
export const foldId = (id: string): string => id.normalize("NFKC").toLowerCase();

/**
 * True when `id` is, or looks like, a tenant that already exists: equal to a built-in reserved name followed by nothing or by a separator (any non-letter,
 * non-digit) and a suffix (`sandbox`, `sandbox-1`, `admin_2`, `root.x`), to a tenant this repo writes under, or to one of the `extra` configured tenant ids.
 * Case and width are folded (NFKC, lower-case), so `SANDBOX` and a full-width `ｓandbox` count. A name that merely starts with the same letters (`sandboxed`) does not.
 * Only the built-in names have a name+separator+suffix family: a configured tenant (`extra`) matches by its exact folded id, so listing `pathlynks` does not refuse
 * `pathlynks-2` (that partner reaches only its own tenant `pathlynks-2`; pc-hardening H6, ISS-pc-reserved-ids-9).
 */
export function isReservedPartnerId(id: string, extra: readonly string[] = [], ownTenants: readonly string[] = []): boolean {
  return reservedPartnerIdReason(id, extra, ownTenants) !== undefined;
}

/** Why an id is reserved: a built-in name or family, a tenant this repo writes under, or an operator-configured tenant (pc-hardening H5, the reason `partner list` prints). */
export type ReservedIdReason = "builtin" | "repo" | "configured";

export function reservedPartnerIdReason(id: string, extra: readonly string[] = [], ownTenants: readonly string[] = []): ReservedIdReason | undefined {
  const f = foldId(id);
  // Never exemptable (pc-reserved-ids-2 S2): the built-in names and their families, and the tenants this repo writes under.
  if (KNOWN_TENANT_IDS.includes(f)) return "repo";
  if (RESERVED_PARTNER_IDS.some((name) => f === name || (f.startsWith(name) && /^[^a-z0-9]/.test(f.slice(name.length))))) return "builtin";
  // A configured tenant id: entries are trimmed and folded like the env parser's (S4); a blank entry reserves nothing. The ONE exemption is an explicit operator binding
  // (`ownTenants`), matched against the EXACT partner id: a partner reaches only the tenant named by its own id (chat.ts:855), so binding `pathlynks` frees that
  // partner and nothing else, and a differently cased or full-width look-alike of it stays refused.
  if (extra.some((e) => {
    const t = foldId(e.trim());
    return t !== "" && t === f;
  })) return ownTenants.some((o) => o.trim() === id) ? undefined : "configured";
  return undefined;
}

/** The configured tenant ids from VC_RESERVED_TENANT_IDS (empty when unset). A malformed entry is a config error naming the variable, never a silent skip. */
export function reservedTenantIdsFromEnv(env: Record<string, string | undefined>): string[] {
  const raw = env[RESERVED_TENANT_IDS_ENV];
  if (raw === undefined || raw.trim() === "") return [];
  const ids = raw.split(/[\s,]+/).filter((s) => s !== "");
  if (ids.some((s) => !CONFIGURED_TENANT_ID_PATTERN.test(s))) {
    throw new PartnerConfigError(`${RESERVED_TENANT_IDS_ENV} must be a comma- or space-separated list of tenant ids (1-64 characters of letters, digits, "_" and "-")`);
  }
  return [...new Set(ids)];
}

/**
 * The explicit binding of a partner to its OWN tenant (pc-reserved-ids-2 S2, ISS-pc-reserved-ids-2): a comma- or space-separated list of `<partner>:<tenant>`. A partner id IS
 * the tenant of everything its server key reaches (chat.ts:855, voice.ts:1712; there is no separate tenant field), so a partner can only ever be bound to the tenant of its
 * own id and the two halves must be equal. The list frees exactly those partners from the VC_RESERVED_TENANT_IDS check (so `pathlynks` can be listed as a real JWT tenant
 * and still be a partner); it can never free a built-in reserved name or a tenant this repo writes under.
 */
export const PARTNER_OWN_TENANTS_ENV = "VC_PARTNER_OWN_TENANTS";
const OWN_TENANT_ENTRY_PATTERN = /^([a-z0-9-]{2,32}):([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/;

/** The partner ids bound to their own tenant by VC_PARTNER_OWN_TENANTS (empty when unset). A malformed entry is a config error naming the variable, never a silent skip. */
export function partnerOwnTenantsFromEnv(env: Record<string, string | undefined>): string[] {
  const raw = env[PARTNER_OWN_TENANTS_ENV];
  if (raw === undefined || raw.trim() === "") return [];
  const ids: string[] = [];
  for (const entry of raw.split(/[\s,]+/).filter((s) => s !== "")) {
    const m = OWN_TENANT_ENTRY_PATTERN.exec(entry);
    if (!m || m[1] !== m[2]) {
      throw new PartnerConfigError(`${PARTNER_OWN_TENANTS_ENV} entries must be <partner>:<tenant> with both halves the same id (a partner reaches only the tenant named by its own id)`);
    }
    if (isReservedPartnerId(m[1]!)) {
      throw new PartnerConfigError(`${PARTNER_OWN_TENANTS_ENV} cannot bind a built-in reserved name or a tenant this repo writes under`);
    }
    ids.push(m[1]!);
  }
  return [...new Set(ids)];
}

/** What `partner add` / `partner list` (stderr) and startApi (log) say when VC_RESERVED_TENANT_IDS is empty (pc-reserved-ids-2 S1). */
export function reservedTenantIdsWarning(): string {
  return `${RESERVED_TENANT_IDS_ENV} is empty or unset: only the built-in reserved names, this repo's own tenants and the sandbox tenant are protected, so the real student-JWT tenants are unprotected (a partner id equal to one of them would be accepted and its server key would reach that tenant's students). List every "tenant" your student JWTs carry in ${RESERVED_TENANT_IDS_ENV}.`;
}
export const PARTNER_KEY_PREFIX = "vck_";
/** pub = the page key (public chat route only); srv = the server key (student routes only). */
export type KeyScope = "pub" | "srv";
export const KEY_SCOPES: readonly KeyScope[] = ["pub", "srv"];
const SECRET_LENGTH = 43; // base64url of 32 random bytes
const PARTNER_KEY_PATTERN = new RegExp(`^vck_(pub|srv)_([a-z0-9-]{2,32})_([A-Za-z0-9_-]{${SECRET_LENGTH}})$`);
/** How many characters of the secret are kept, with `vck_<id>_`, as the listing prefix. */
const PREFIX_SECRET_CHARS = 4;
export const MIN_PEPPER_LENGTH = 32;
/** A cached partner list is never older than this (K2: a revoke takes effect within 60 s). */
export const PARTNER_CACHE_TTL_MS = 60_000;
export const PARTNER_COLLECTION = "partners";
export const PARTNER_PREFLIGHT_MAX_AGE_SEC = 600;

export type PartnerErrorCode =
  | "usage"
  | "reserved_ids"
  | "invalid_partner_id"
  | "invalid_origin"
  | "partner_exists"
  | "partner_not_found"
  | "partner_revoked"
  | "rotated_concurrently"
  | "token_issuer_audience_locked";

/** What a partner's `studentToken` field holds: the issuer and audience its site puts in its tokens, up to two public keys by kid, and a revision that moves on every write. */
export interface PartnerStudentTokenRecord {
  issuer: string;
  audience: string;
  rev: number;
  keys: { kid: string; pem: string }[];
}

/** A refusal of an ops command. The message never holds a key or a hash. */
export class PartnerError extends Error {
  constructor(
    readonly code: PartnerErrorCode,
    message: string,
  ) {
    super(`PartnerError: ${message}`);
    this.name = "PartnerError";
  }
}

/**
 * The one line the partner CLI prints for a failure it does not recognise (its catch-all). J5 (ISS-pc-partner-keys-6): a fixed message plus the error class and code
 * only. A driver error's message can quote the connection string (user, password, host), so the message is never printed; the class and code are cut to a short safe
 * alphabet so even a hostile name or code cannot carry text back in.
 */
export function partnerCliFailureLine(err: unknown): string {
  const safe = (v: unknown): string | undefined => (typeof v === "string" || typeof v === "number" ? (/^[A-Za-z0-9_.-]{1,64}$/.exec(String(v))?.[0] ?? undefined) : undefined);
  const cls = err instanceof Error ? safe(err.name) : undefined;
  const code = err instanceof Error ? safe((err as { code?: unknown }).code) : undefined;
  return cls ? `partner: failed (${cls}${code ? ` ${code}` : ""})` : "partner: failed";
}

/** A misconfigured pepper or flag: thrown at startup, naming the variable and never its value. */
export class PartnerConfigError extends Error {
  constructor(message: string) {
    super(`PartnerConfigError: ${message}`);
    this.name = "PartnerConfigError";
  }
}

/** The partner store could not be read. The routes answer 503 (fail closed) and never say why. */
export class PartnerRegistryUnavailableError extends Error {
  constructor() {
    super("PartnerRegistryUnavailableError: the partner registry could not be read");
    this.name = "PartnerRegistryUnavailableError";
  }
}

/** One scope's stored key: only the HMAC and a prefix, never the key. */
export interface PartnerKeyRecord {
  /** HMAC-SHA256(key, pepper), hex. */
  hash: string;
  /** `vck_<scope>_<partnerId>_` plus the first characters of the secret: enough to tell keys apart in a listing, useless as a credential. */
  prefix: string;
  rotatedAt: string | null;
}

/** Per-platform memory eligibility, independent of consent and erasure. */
export interface MemoryPolicy {
  shortTermEnabled: boolean;
  longTermEnabled: boolean;
  learningEnabled: boolean;
  contextMessages: number;
  maxFacts: number;
}

export const DEFAULT_MEMORY_POLICY: Readonly<MemoryPolicy> = Object.freeze({ shortTermEnabled: true, longTermEnabled: true, learningEnabled: true, contextMessages: 12, maxFacts: 20 });
export const NO_MEMORY_POLICY: Readonly<MemoryPolicy> = Object.freeze({ shortTermEnabled: false, longTermEnabled: false, learningEnabled: false, contextMessages: 0, maxFacts: 0 });

/** Full strict object only: no coercion, partial policy or unknown fields. */
export function parseMemoryPolicy(value: unknown): MemoryPolicy | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const p = value as Record<string, unknown>;
  const keys = ["shortTermEnabled", "longTermEnabled", "learningEnabled", "contextMessages", "maxFacts"];
  if (Object.keys(p).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(p, k)) || Object.keys(p).some(k => !keys.includes(k))) return undefined;
  if (typeof p.shortTermEnabled !== "boolean" || typeof p.longTermEnabled !== "boolean" || typeof p.learningEnabled !== "boolean") return undefined;
  if (typeof p.contextMessages !== "number" || !Number.isInteger(p.contextMessages) || p.contextMessages < 0 || p.contextMessages > 12) return undefined;
  if (typeof p.maxFacts !== "number" || !Number.isInteger(p.maxFacts) || p.maxFacts < 0 || p.maxFacts > 20) return undefined;
  return { shortTermEnabled: p.shortTermEnabled, longTermEnabled: p.longTermEnabled, learningEnabled: p.learningEnabled, contextMessages: p.contextMessages, maxFacts: p.maxFacts };
}

/** Fresh exact-id read on every call; never use the key-auth registry cache for memory. */
export async function resolveMemoryPolicy(store: PartnerStore, tenantId: string): Promise<MemoryPolicy> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (typeof tenantId !== "string" || !PARTNER_ID_PATTERN.test(tenantId)) return { ...NO_MEMORY_POLICY };
    const doc = await Promise.race([
      store.get(tenantId),
      new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 1500); }),
    ]);
    if (!doc || doc._id !== tenantId || doc.partnerId !== tenantId || doc.status !== "active" || (doc.memoryPolicyPending !== undefined && doc.memoryPolicyPending !== 0)) return { ...NO_MEMORY_POLICY };
    return parseMemoryPolicy(doc.memoryPolicy) ?? { ...NO_MEMORY_POLICY };
  } catch {
    return { ...NO_MEMORY_POLICY };
  } finally { if (timer) clearTimeout(timer); }
}

export interface PartnerDoc {
  _id: string;
  partnerId: string;
  name: string;
  keys: Record<KeyScope, PartnerKeyRecord>;
  allowedOrigins: string[];
  status: "active" | "revoked";
  createdAt: string;
  memoryPolicy?: MemoryPolicy;
  /** Durable barrier while a policy change invalidates prepared answers. */
  memoryPolicyPending?: number;
  /** signed-in-token-hook: the keys this partner's site signs its students' tokens with. Absent or an empty key list = not configured. */
  studentToken?: PartnerStudentTokenRecord;
  /**
   * 1 Dec (Umesh): the partner's site owns consent and age for its signed-in students, so VC counts them as consented (guardianConsent true); age stays a fact.
   * Only exactly `true` is on. Set by `partner consent-host <id> on|off`; never touches the public (guest) route.
   */
  consentHandledByHost?: boolean;
}

/** What a listing and a command result show: a partner without its hashes. */
export interface PartnerSummary {
  memoryPolicy?: MemoryPolicy;
  partnerId: string;
  name: string;
  keys: Record<KeyScope, { prefix: string; rotatedAt: string | null }>;
  allowedOrigins: string[];
  status: "active" | "revoked";
  createdAt: string;
  /** The student-token setup without any key text: issuer, audience and the kids. */
  studentToken?: { issuer: string; audience: string; kids: string[] };
  /** Present (true) only when the partner's site owns consent; see PartnerDoc. */
  consentHandledByHost?: true;
}

export interface PartnerStore {
  get(partnerId: string): Promise<PartnerDoc | null>;
  list(): Promise<PartnerDoc[]>;
  /** Rejects with code 11000 (or PartnerError partner_exists) when the id is taken. */
  insert(doc: PartnerDoc): Promise<void>;
  /**
   * Merges `patch` into the partner; resolves false when there is no such partner. A key record is written by its dotted path (`"keys.pub"`,
   * `"keys.srv"`), never as the whole `keys` object, so two writers of different scopes cannot overwrite each other (fix cycle 1, K1).
   */
  update(partnerId: string, patch: PartnerPatch, expect?: PartnerExpect): Promise<boolean>;
}

/** pc-hardening-2 J4: an update that applies only while the stored hash of ONE scope is still `hash` (null = the scope has no key record). Compare-and-set; a mismatch resolves false, like a missing partner. */
export type PartnerExpect = Partial<Record<`keys.${KeyScope}.hash`, string | null>> & {
  /** Fix cycle 1 R4: the update also applies only while the partner is still active (a revoke that landed since the read makes it resolve false). */
  status?: "active";
  /** signed-in-token-hook: the token-key write applies only while the stored revision is still this one (null = no record yet). */
  "studentToken.rev"?: number | null;
};

/** What `update` may write: any top-level field except the ids and the whole `keys` object, plus ONE scope's key record by dotted path. */
export type PartnerPatch = Partial<Omit<PartnerDoc, "_id" | "partnerId" | "keys">> & Partial<Record<`keys.${KeyScope}`, PartnerKeyRecord>>;

/** The slice of the driver's collection this module uses (the fake Db satisfies it too). */
interface PartnerCollection {
  findOne(filter: { _id: string }): Promise<PartnerDoc | null>;
  find(filter: Record<string, never>): { toArray(): Promise<PartnerDoc[]> };
  insertOne(doc: PartnerDoc): Promise<unknown>;
  updateOne(filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $inc?: Record<string, number> }): Promise<{ matchedCount: number }>;
}

/** The Mongo-backed store over the `partners` collection of the virtual_counsellor Db (the one database this repo may write, B12). */
export function createMongoPartnerStore(db: VcDb): PartnerStore {
  const partners = db.collection<PartnerDoc>("partners") as unknown as PartnerCollection;
  return {
    get: (partnerId) => partners.findOne({ _id: partnerId }),
    list: async () => (await partners.find({}).toArray()).sort((a, b) => (a.partnerId < b.partnerId ? -1 : a.partnerId > b.partnerId ? 1 : 0)),
    insert: async (doc) => {
      try {
        await partners.insertOne(doc);
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code === 11000) throw new PartnerError("partner_exists", `partner "${doc.partnerId}" already exists`);
        throw err;
      }
    },
    update: async (partnerId, patch, expect) => {
      const filter: Record<string, unknown> = { _id: partnerId };
      for (const [path, hash] of Object.entries(expect ?? {})) filter[path] = hash === null ? { $exists: false } : hash;
      if (patch.memoryPolicy !== undefined) {
        const begun = await partners.updateOne(filter, { $inc: { memoryPolicyPending: 1 } });
        if (begun.matchedCount === 0) return false;
        // Explicit tenant selector: this store owns the unscoped VC database.
        // An error leaves the policy barrier closed; it cannot reopen old context.
        await invalidatePendingPublications(db as never, partnerId);
        return (await partners.updateOne({ _id: partnerId, memoryPolicyPending: { $gte: 1 } }, { $set: patch, $inc: { memoryPolicyPending: -1 } })).matchedCount > 0;
      }
      return (await partners.updateOne(filter, { $set: patch })).matchedCount > 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** The pepper, or undefined when unset or blank. A set pepper shorter than MIN_PEPPER_LENGTH is a config error (the value is never echoed). */
export function partnerPepperFromEnv(env: Record<string, string | undefined>): string | undefined {
  const raw = env[PARTNER_PEPPER_ENV];
  if (raw === undefined || raw.trim() === "") return undefined;
  if (raw.length < MIN_PEPPER_LENGTH) throw new PartnerConfigError(`${PARTNER_PEPPER_ENV} must be at least ${MIN_PEPPER_LENGTH} characters`);
  return raw;
}

/** Reads the flag: unset, empty and "false" are off; exactly "true" is on; anything else is a config error (never a silent on or off). */
export function partnerKeyRequiredFromEnv(env: Record<string, string | undefined>): boolean {
  const raw = env[PARTNER_KEY_REQUIRED_ENV]?.trim();
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw new PartnerConfigError(`${PARTNER_KEY_REQUIRED_ENV} must be "true" or "false" (got a different value)`);
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

/** The partner id and secret of a well-formed key, or undefined. A key splits on its first three underscores; an id has none. */
export function parsePartnerKey(key: string): { scope: KeyScope; partnerId: string; secret: string } | undefined {
  const m = PARTNER_KEY_PATTERN.exec(key);
  return m ? { scope: m[1] as KeyScope, partnerId: m[2]!, secret: m[3]! } : undefined;
}

/** HMAC-SHA256(key, pepper) as hex: the only form of a key that is ever stored. */
export function hashPartnerKey(key: string, pepper: string): string {
  return createHmac("sha256", pepper).update(key).digest("hex");
}

function newKey(scope: KeyScope, partnerId: string, ctx: PartnerOpContext, at: string): { key: string; record: PartnerKeyRecord } {
  const secret = (ctx.randomBytes ?? randomBytes)(32).toString("base64url");
  const head = `${PARTNER_KEY_PREFIX}${scope}_${partnerId}_`;
  const key = `${head}${secret}`;
  return { key, record: { hash: hashPartnerKey(key, ctx.pepper), prefix: `${head}${secret.slice(0, PREFIX_SECRET_CHARS)}`, rotatedAt: at === "" ? null : at } };
}

const summaryOf = (doc: PartnerDoc): PartnerSummary => ({
  partnerId: doc.partnerId,
  name: doc.name,
  keys: {
    pub: { prefix: doc.keys?.pub?.prefix ?? "(none)", rotatedAt: doc.keys?.pub?.rotatedAt ?? null },
    srv: { prefix: doc.keys?.srv?.prefix ?? "(none)", rotatedAt: doc.keys?.srv?.rotatedAt ?? null },
  },
  allowedOrigins: [...doc.allowedOrigins],
  status: doc.status,
  createdAt: doc.createdAt,
  ...(parseMemoryPolicy(doc.memoryPolicy) ? { memoryPolicy: parseMemoryPolicy(doc.memoryPolicy)! } : {}),
  ...(doc.studentToken && typeof doc.studentToken.issuer === "string" && Array.isArray(doc.studentToken.keys)
    ? { studentToken: { issuer: doc.studentToken.issuer, audience: String(doc.studentToken.audience), kids: doc.studentToken.keys.map((k) => String(k.kid)) } }
    : {}),
  ...(doc.consentHandledByHost === true ? { consentHandledByHost: true as const } : {}),
});

/**
 * One allowed origin: https://host[:port], or http on localhost / 127.0.0.1 for development. No path, query, credentials or wildcard; the
 * result is the URL's own normalised origin (lower-case host, no trailing slash).
 */
export function normalizeOrigin(raw: string): string {
  const bad = () => new PartnerError("invalid_origin", `"${raw.slice(0, 80)}" is not an allowed origin (use https://host[:port], or http://localhost[:port] for development; no path, wildcard or credentials)`);
  if (typeof raw !== "string" || raw === "" || raw.includes("*")) throw bad();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw bad();
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (!(url.protocol === "https:" || (url.protocol === "http:" && local))) throw bad();
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || (url.pathname !== "/" && url.pathname !== "") || url.origin === "null") throw bad();
  return url.origin;
}

function normalizeOrigins(origins: readonly string[]): string[] {
  return [...new Set(origins.map(normalizeOrigin))];
}

function slugOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
}

export interface PartnerOpContext {
  pepper: string;
  now?: () => Date;
  /** Tests only; default crypto.randomBytes. */
  randomBytes?: (n: number) => Buffer;
  /** More tenant ids addPartner must refuse (beyond RESERVED_PARTNER_IDS), for a caller that knows the configured tenants. The CLI fills it from VC_RESERVED_TENANT_IDS (reservedTenantIdsFromEnv). */
  reservedIds?: readonly string[];
  /** Partner ids explicitly bound to their own tenant (VC_PARTNER_OWN_TENANTS, partnerOwnTenantsFromEnv): exempt from `reservedIds` only, never from the built-in names. */
  ownTenants?: readonly string[];
  /** CLI only: where `add` and `list` print the empty-list warning (the script passes stderr). */
  warn?: (line: string) => void;
  /** CLI only: reads a text file (the public key for `token-key add`); the script passes fs.readFileSync. */
  readText?: (path: string) => string;
  /** CLI only: the size in bytes of a file, asked before `readText` (the script passes fs.statSync). */
  fileSize?: (path: string) => number;
}

function requirePepper(ctx: PartnerOpContext): void {
  if (typeof ctx.pepper !== "string" || ctx.pepper.length < MIN_PEPPER_LENGTH) throw new PartnerConfigError(`${PARTNER_PEPPER_ENV} must be at least ${MIN_PEPPER_LENGTH} characters`);
}

/** Adds a partner and returns its two raw keys (page and server). They are shown to the caller once; only their HMACs and prefixes are stored. */
export async function addPartner(
  store: PartnerStore,
  input: { name: string; origins?: readonly string[]; id?: string },
  ctx: PartnerOpContext,
): Promise<{ partner: PartnerSummary; keys: Record<KeyScope, string> }> {
  requirePepper(ctx);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name === "" || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) throw new PartnerError("usage", "a partner needs a name of 1 to 120 printable characters");
  const partnerId = input.id ?? slugOf(name);
  // The reserved check runs first and on the folded id (case, width), so `SANDBOX` is refused as reserved, not just as badly formed. Ids are ASCII-validated right after,
  // so a look-alike in another script never reaches a key.
  if (typeof partnerId === "string" && isReservedPartnerId(partnerId, ctx.reservedIds ?? [], ctx.ownTenants ?? [])) {
    throw new PartnerError("invalid_partner_id", `the partner id "${partnerId.slice(0, 80)}" is reserved (it is, or looks like, an existing tenant id); choose another with --id`);
  }
  if (!PARTNER_ID_PATTERN.test(partnerId) || !PATH_ID_PATTERN.test(partnerId)) {
    throw new PartnerError("invalid_partner_id", `the partner id must match ${PARTNER_ID_PATTERN.source} (lower-case letters, digits and hyphens); pass --id to choose one`);
  }
  const allowedOrigins = normalizeOrigins(input.origins ?? []);
  if (await store.get(partnerId)) throw new PartnerError("partner_exists", `partner "${partnerId}" already exists (rotate its key, or choose another id)`);
  const pub = newKey("pub", partnerId, ctx, "");
  const srv = newKey("srv", partnerId, ctx, "");
  const doc: PartnerDoc = {
    _id: partnerId,
    partnerId,
    name,
    keys: { pub: pub.record, srv: srv.record },
    allowedOrigins,
    status: "active",
    createdAt: (ctx.now?.() ?? new Date()).toISOString(),
    memoryPolicy: { ...DEFAULT_MEMORY_POLICY },
  };
  await store.insert(doc);
  return { partner: summaryOf(doc), keys: { pub: pub.key, srv: srv.key } };
}

/** Replaces ONE scope's key of an active partner; the other scope's key is untouched. The old hash is gone from the store at once. */
export async function rotatePartner(
  store: PartnerStore,
  partnerId: string,
  scope: KeyScope,
  ctx: PartnerOpContext,
): Promise<{ partner: PartnerSummary; key: string; scope: KeyScope }> {
  requirePepper(ctx);
  if (!KEY_SCOPES.includes(scope)) throw new PartnerError("usage", "rotate needs --scope pub or --scope srv");
  const existing = await store.get(partnerId);
  if (!existing) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
  if (existing.status === "revoked") throw new PartnerError("partner_revoked", `partner "${partnerId}" is revoked; add a new partner instead of rotating`);
  // S5: a key for a reserved partner id could never authenticate (the registry refuses it on every request), so none is minted. Revoke still works.
  if (isReservedPartnerId(existing.partnerId, ctx.reservedIds ?? [], ctx.ownTenants ?? [])) {
    throw new PartnerError("invalid_partner_id", `the partner id "${partnerId.slice(0, 80)}" is reserved (it is, or looks like, an existing tenant id), so its keys are refused on every request and no key was minted; revoke it and add the partner under another id with --id`);
  }
  const { key, record } = newKey(scope, partnerId, ctx, (ctx.now?.() ?? new Date()).toISOString());
  // K1 (fix cycle 1): write ONLY keys.<scope>. The old whole-`keys` write let two overlapping rotates of different scopes restore each other's old key.
  const patch: PartnerPatch = scope === "pub" ? { "keys.pub": record } : { "keys.srv": record };
  // J4 (ISS-pc-partner-keys-3): the write is conditional on the hash THIS rotate read, so of two overlapping rotates of one scope only the first commits; the loser learns it lost
  // (and prints no key) instead of reporting a key that never worked. A miss is either a vanished partner or a lost race: read again to tell which.
  // R4: it is also conditional on the partner still being active, so a revoke landing between the read and this write cannot be undone by a rotate that then prints a key.
  const expect: PartnerExpect = { [`keys.${scope}.hash`]: existing.keys?.[scope]?.hash ?? null, status: "active" };
  if (!(await store.update(partnerId, patch, expect))) {
    const now = await store.get(partnerId);
    if (!now) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
    if (now.status === "revoked") throw new PartnerError("partner_revoked", `partner "${partnerId}" was revoked while the key was being rotated, so no key was minted; add a new partner instead of rotating`);
    throw new PartnerError("rotated_concurrently", `the ${scope} key of "${partnerId}" was rotated concurrently, run again (no key was minted)`);
  }
  const keys = { ...existing.keys, [scope]: record } as Record<KeyScope, PartnerKeyRecord>;
  return { partner: summaryOf({ ...existing, keys }), key, scope };
}

/** Revokes a partner (idempotent): BOTH keys stop working on a running server within PARTNER_CACHE_TTL_MS. */
export async function revokePartner(store: PartnerStore, partnerId: string): Promise<PartnerSummary> {
  const existing = await store.get(partnerId);
  if (!existing) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
  if (existing.status !== "revoked") await store.update(partnerId, { status: "revoked" });
  return summaryOf({ ...existing, status: "revoked" });
}

/**
 * vc-admin-control S3: edits a partner's name and/or allowed origins (the admin console's "PATCH sites/:id"). The id and both keys are never touched, so no key
 * changes and no new key path exists. Origins go through the same `normalizeOrigin` as `addPartner`. A revoked partner can still be renamed (its keys stay dead).
 */
export async function updatePartner(store: PartnerStore, partnerId: string, input: { name?: string; origins?: readonly string[]; memoryPolicy?: MemoryPolicy }): Promise<PartnerSummary> {
  const existing = await store.get(partnerId);
  if (!existing) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
  const patch: PartnerPatch = {};
  if (input.name !== undefined) {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (name === "" || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) throw new PartnerError("usage", "a partner needs a name of 1 to 120 printable characters");
    patch.name = name;
  }
  if (input.origins !== undefined) patch.allowedOrigins = normalizeOrigins(input.origins);
  if (Object.prototype.hasOwnProperty.call(input, "memoryPolicy")) {
    const policy = parseMemoryPolicy(input.memoryPolicy);
    if (!policy) throw new PartnerError("usage", "invalid memory policy");
    patch.memoryPolicy = policy;
  }
  if (Object.keys(patch).length === 0) throw new PartnerError("usage", "nothing to update (give a name, origins or memory policy)");
  if (!(await store.update(partnerId, patch))) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
  return summaryOf({ ...existing, ...patch });
}

/** vc-admin-control S3: the undo of `revokePartner` (idempotent). Both keys work again within PARTNER_CACHE_TTL_MS; no key is minted or changed. */
export async function unrevokePartner(store: PartnerStore, partnerId: string): Promise<PartnerSummary> {
  const existing = await store.get(partnerId);
  if (!existing) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
  if (existing.status !== "active") await store.update(partnerId, { status: "active" });
  return summaryOf({ ...existing, status: "active" });
}

// ---------------------------------------------------------------------------
// signed-in-token-hook: the partner's own student-token keys (a partner site signs a short-lived token for its signed-in student; VC verifies it with these)
// ---------------------------------------------------------------------------

/** At most two keys at a time, so a site can rotate (add the new one, switch, remove the old one) without a gap. */
export const STUDENT_TOKEN_MAX_KEYS = 2;
const TOKEN_KID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
// eslint-disable-next-line no-control-regex
const TOKEN_TEXT_PATTERN = /^[^\u0000-\u001f\u007f\s]{1,200}$/;
const STUDENT_TOKEN_WRITE_TRIES = 5;
/** A public key in PEM form is far under this; a longer text is refused (by `setStudentTokenKey`, and by the CLI before it reads the file). */
const TOKEN_PEM_MAX_CHARS = 4096;
const TOKEN_KEY_FORM_MESSAGE = "the key must be a public key in PEM form; a private key is never accepted";
const tokenUsage = (message: string) => new PartnerError("usage", message);

/** The stored record, or undefined when it is missing or not shaped like one. */
function studentTokenRecordOf(doc: PartnerDoc): PartnerStudentTokenRecord | undefined {
  const st = doc.studentToken;
  if (!st || typeof st !== "object" || typeof st.issuer !== "string" || typeof st.audience !== "string" || !Array.isArray(st.keys)) return undefined;
  const keys = st.keys.filter((k) => k && typeof k.kid === "string" && typeof k.pem === "string");
  return { issuer: st.issuer, audience: st.audience, rev: typeof st.rev === "number" ? st.rev : 0, keys };
}

/**
 * Read, change, write back only if nobody wrote in between: the write is a compare-and-set on `studentToken.rev`, so two key writes at the same moment cannot
 * lose one (the loser reads again and applies its change on top of the winner's). After a few lost races it says so (rotated_concurrently); it never overwrites.
 */
async function mutateStudentToken(store: PartnerStore, partnerId: string, requireActive: boolean, build: (current: PartnerStudentTokenRecord | undefined) => Omit<PartnerStudentTokenRecord, "rev">): Promise<PartnerSummary> {
  for (let attempt = 0; attempt < STUDENT_TOKEN_WRITE_TRIES; attempt++) {
    const doc = await store.get(partnerId);
    if (!doc) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
    if (requireActive && doc.status !== "active") throw new PartnerError("partner_revoked", `partner "${partnerId}" is revoked; no key is added to it`);
    const current = studentTokenRecordOf(doc);
    const record: PartnerStudentTokenRecord = { ...build(current), rev: (current?.rev ?? 0) + 1 };
    const expect: PartnerExpect = { "studentToken.rev": typeof doc.studentToken?.rev === "number" ? doc.studentToken.rev : null, ...(requireActive ? { status: "active" as const } : {}) };
    if (await store.update(partnerId, { studentToken: record }, expect)) return summaryOf({ ...doc, studentToken: record });
  }
  throw new PartnerError("rotated_concurrently", `another change to the token keys of "${partnerId}" landed at the same moment; run the command again`);
}

/**
 * Adds one public key (PEM) to the partner's student-token keys. The first key also needs the issuer and the audience the site puts in its tokens; later keys keep them
 * (a different issuer or audience is refused while a key is stored: token_issuer_audience_locked; the same value or none is as before). A key must be a readable RSA (2048 bits or more) or EC P-256 public key; it is stored in normalised PEM form. Refused: a third key, a
 * kid already in use, a revoked partner. A refusal never repeats the key text.
 */
export async function setStudentTokenKey(store: PartnerStore, partnerId: string, input: { kid: string; pem: string; issuer?: string; audience?: string }): Promise<PartnerSummary> {
  if (typeof input.kid !== "string" || !TOKEN_KID_PATTERN.test(input.kid)) throw tokenUsage("a kid is 1 to 64 letters, digits, dot, dash or underscore");
  if (typeof input.pem !== "string" || input.pem.length > TOKEN_PEM_MAX_CHARS || /PRIVATE/.test(input.pem) || !/-----BEGIN (RSA )?PUBLIC KEY-----/.test(input.pem)) {
    throw tokenUsage(TOKEN_KEY_FORM_MESSAGE);
  }
  let pem: string;
  try {
    const key = createPublicKey(input.pem);
    publicKeyAlgorithm(key, "key");
    pem = key.export({ type: "spki", format: "pem" }).toString();
  } catch {
    throw tokenUsage("the key is not a readable RSA (2048 bits or more) or EC P-256 public key");
  }
  for (const [name, value] of [["issuer", input.issuer], ["audience", input.audience]] as const) {
    if (value !== undefined && (typeof value !== "string" || !TOKEN_TEXT_PATTERN.test(value))) throw tokenUsage(`the ${name} is 1 to 200 characters with no space or control character`);
  }
  return mutateStudentToken(store, partnerId, true, (current) => {
    // The keys of one partner share one issuer and one audience; a later key never changes them (they change only when no key is left to share them).
    if (current && current.keys.length > 0 && ((input.issuer !== undefined && input.issuer !== current.issuer) || (input.audience !== undefined && input.audience !== current.audience))) {
      throw new PartnerError("token_issuer_audience_locked", `"${partnerId}" already has a key: its issuer and audience cannot change while a key is stored (remove the keys first)`);
    }
    const issuer = input.issuer ?? current?.issuer;
    const audience = input.audience ?? current?.audience;
    if (issuer === undefined || audience === undefined) throw tokenUsage("the first key needs --issuer and --audience (what the site puts in its tokens)");
    const keys = current?.keys ?? [];
    if (keys.some((k) => k.kid === input.kid)) throw tokenUsage(`kid "${input.kid}" is already in use; remove it first`);
    if (keys.length >= STUDENT_TOKEN_MAX_KEYS) throw tokenUsage(`at most ${STUDENT_TOKEN_MAX_KEYS} keys; remove one first`);
    return { issuer, audience, keys: [...keys, { kid: input.kid, pem }] };
  });
}

/** Removes one key by its kid (allowed on a revoked partner). Removing the last key leaves the partner with no student-token setup: its tokens are then refused. */
export async function removeStudentTokenKey(store: PartnerStore, partnerId: string, kid: string): Promise<PartnerSummary> {
  return mutateStudentToken(store, partnerId, false, (current) => {
    if (!current || !current.keys.some((k) => k.kid === kid)) throw tokenUsage(`no key with kid "${String(kid).slice(0, 64)}"`);
    return { issuer: current.issuer, audience: current.audience, keys: current.keys.filter((k) => k.kid !== kid) };
  });
}

export async function listPartners(store: PartnerStore): Promise<PartnerSummary[]> {
  return (await store.list()).map(summaryOf);
}

// ---------------------------------------------------------------------------
// The CLI (the script wires the environment and the database; everything else is here so it is tested)
// ---------------------------------------------------------------------------

export const PARTNER_USAGE = [
  "usage:",
  "  partner add <name> [--id <partner-id>] [--origin <https://site>]...   register a partner; prints its page key and server key once",
  "  partner rotate <partner-id> --scope pub|srv                          new page or server key (printed once); the old one stops working",
  "  partner revoke <partner-id>                                          both keys stop working (within 60 s on a running server)",
  "  partner token-key add <partner-id> --kid <kid> --pem-file <path> [--issuer <iss> --audience <aud>]   add a public key the partner's site signs student tokens with (the first key needs --issuer and --audience; at most 2 keys)",
  "  partner token-key remove <partner-id> --kid <kid>                    remove one key (its tokens stop working within 60 s on a running server)",
  "  partner token-key list <partner-id>                                  the issuer, audience and kids (never the key text)",
  "  partner consent-host <partner-id> on|off                              on: the partner's site owns consent and age, so its signed-in students count as consented; off: VC asks again",
  "  partner list [--check]                                              partners, status and key prefixes (never a key); an id that is now reserved is marked RESERVED; --check exits 1 when any active partner is",
];

const usageError = (extra?: string) => new PartnerError("usage", [...(extra ? [extra] : []), ...PARTNER_USAGE].join("\n"));

const RESERVED_REASON_TEXT: Record<ReservedIdReason, string> = {
  builtin: "a built-in reserved name or its family",
  repo: "a tenant this repo writes under",
  configured: `listed in ${RESERVED_TENANT_IDS_ENV}`,
};

function row(p: PartnerSummary): string {
  return `${p.partnerId}  ${p.status}  pub ${p.keys.pub.prefix}...  srv ${p.keys.srv.prefix}...  origins: ${p.allowedOrigins.length > 0 ? p.allowedOrigins.join(", ") : "(none)"}  name: ${p.name}${p.consentHandledByHost ? "  consent: site" : ""}`;
}

/** `partner token-key add|remove|list`. The key is read from a file and never printed; every failure is a usage or PartnerError without key text. */
async function tokenKeyCli(args: readonly string[], deps: { store: PartnerStore } & PartnerOpContext): Promise<string[]> {
  const [verb, ...rest] = args;
  if (verb !== "add" && verb !== "remove" && verb !== "list") throw usageError(verb === undefined ? "token-key needs add, remove or list" : `unknown token-key command ${verb.slice(0, 40)}`);
  const positional: string[] = [];
  const opts = new Map<string, string>();
  const allowed = verb === "add" ? ["--kid", "--pem-file", "--issuer", "--audience"] : verb === "remove" ? ["--kid"] : [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a.startsWith("--")) {
      if (!allowed.includes(a)) throw usageError(`unknown option ${a.slice(0, 40)}`);
      const v = rest[++i];
      if (v === undefined) throw usageError(`${a} needs a value`);
      opts.set(a, v);
    } else positional.push(a);
  }
  if (positional.length !== 1) throw usageError(`token-key ${verb} needs exactly one <partner-id>`);
  const partnerId = positional[0]!;
  if (verb === "list") {
    const doc = await deps.store.get(partnerId);
    if (!doc) throw new PartnerError("partner_not_found", `no partner "${partnerId}"`);
    const st = summaryOf(doc).studentToken;
    return st ? [`${partnerId}  issuer: ${st.issuer}  audience: ${st.audience}  kids: ${st.kids.length > 0 ? st.kids.join(", ") : "(none)"}`] : [`${partnerId}  no student-token keys`];
  }
  const kid = opts.get("--kid");
  if (kid === undefined) throw usageError(`token-key ${verb} needs --kid`);
  if (verb === "remove") {
    const partner = await removeStudentTokenKey(deps.store, partnerId, kid);
    return [`removed key ${kid} of ${partnerId}; kids now: ${partner.studentToken?.kids.join(", ") || "(none)"}`, "Tokens signed with it stop working within 60 s on a running server."];
  }
  const file = opts.get("--pem-file");
  if (file === undefined) throw usageError("token-key add needs --pem-file");
  if (!deps.readText) throw usageError("token-key add cannot read files here");
  let pem: string;
  try {
    // The size is looked at first, so a huge file (or a device) is never read into memory: over the limit is the same refusal as a key text that long.
    if (deps.fileSize && deps.fileSize(file) > TOKEN_PEM_MAX_CHARS) throw tokenUsage(TOKEN_KEY_FORM_MESSAGE);
    pem = deps.readText(file);
  } catch (err) {
    if (err instanceof PartnerError) throw err;
    throw usageError(`cannot read --pem-file "${file.slice(0, 120)}"`);
  }
  const issuer = opts.get("--issuer");
  const audience = opts.get("--audience");
  const partner = await setStudentTokenKey(deps.store, partnerId, { kid, pem, ...(issuer !== undefined ? { issuer } : {}), ...(audience !== undefined ? { audience } : {}) });
  const st = partner.studentToken!;
  return [`added key ${kid} to ${partnerId}  issuer: ${st.issuer}  audience: ${st.audience}  kids: ${st.kids.join(", ")}`, "The key works within 60 s on a running server."];
}

/** Runs one CLI command and returns the lines to print. Throws PartnerError (code "usage" for a bad command line). */
export async function runPartnerCli(argv: readonly string[], deps: { store: PartnerStore } & PartnerOpContext): Promise<string[]> {
  const [command, ...rest] = argv;
  // S1: an empty VC_RESERVED_TENANT_IDS leaves the real JWT tenants unprotected, so the two commands that choose or show ids say so, on stderr.
  if ((command === "add" || command === "list") && (deps.reservedIds ?? []).length === 0) deps.warn?.(reservedTenantIdsWarning());
  switch (command) {
    case "add": {
      const positional: string[] = [];
      const origins: string[] = [];
      let id: string | undefined;
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i]!;
        if (a === "--origin" || a === "--id") {
          const v = rest[++i];
          if (v === undefined) throw usageError(`${a} needs a value`);
          if (a === "--origin") origins.push(v);
          else id = v;
        } else if (a.startsWith("--")) throw usageError(`unknown option ${a}`);
        else positional.push(a);
      }
      if (positional.length !== 1) throw usageError("add needs exactly one <name>");
      const { partner, keys } = await addPartner(deps.store, { name: positional[0]!, origins, ...(id !== undefined ? { id } : {}) }, deps);
      return [
        `added ${row(partner)}`,
        `page key (public: goes in the web page; works only on the public chat route, only from the origins above): ${keys.pub}`,
        `server key (secret: stays on the partner's backend; works only on the student chat routes): ${keys.srv}`,
        "Both keys are shown once and are not stored. Copy them now; to replace one run: partner rotate " + partner.partnerId + " --scope pub|srv",
      ];
    }
    case "rotate": {
      const args = [...rest];
      const at = args.indexOf("--scope");
      const scope = at >= 0 ? args[at + 1] : undefined;
      if (at >= 0) args.splice(at, 2);
      if (args.length !== 1 || (scope !== "pub" && scope !== "srv")) throw usageError("rotate needs exactly one <partner-id> and --scope pub or --scope srv");
      const { partner, key } = await rotatePartner(deps.store, args[0]!, scope, deps);
      return [`rotated ${scope} key of ${row(partner)}`, `${scope === "pub" ? "page" : "server"} key: ${key}`, "This key is shown once and is not stored. The old one stops working (within 60 s on a running server); the partner's other key is unchanged."];
    }
    case "revoke": {
      if (rest.length !== 1) throw usageError("revoke needs exactly one <partner-id>");
      return [`revoked ${row(await revokePartner(deps.store, rest[0]!))}`];
    }
    case "consent-host": {
      if (rest.length !== 2 || (rest[1] !== "on" && rest[1] !== "off")) throw usageError("consent-host needs exactly one <partner-id> and on or off");
      const partnerId = rest[0]!;
      const on = rest[1] === "on";
      if (!(await deps.store.update(partnerId, { consentHandledByHost: on }))) throw new PartnerError("partner_not_found", `no partner "${partnerId.slice(0, 64)}"`);
      return [
        on
          ? `${partnerId}: consent: site (its site owns consent and age; its signed-in students count as consented)`
          : `${partnerId}: consent: vc (VC asks for guardian consent again for its under-18 students)`,
        "Takes effect within 60 s on a running server.",
      ];
    }
    case "token-key":
      return tokenKeyCli(rest, deps);
    case "list": {
      const check = rest.length === 1 && rest[0] === "--check";
      if (rest.length !== 0 && !check) throw usageError("list takes no arguments except --check");
      const rows = await listPartners(deps.store);
      // pc-hardening H5: mark every partner whose id is reserved by the CURRENT configuration (made before the tenant was listed, or before a built-in name was added), so the
      // pre-deploy step is this command and not a manual comparison. --check turns an active flagged partner into a failure (exit 1). Ids and reasons only: no key material.
      const flagged = rows.map((p) => ({ p, reason: reservedPartnerIdReason(p.partnerId, deps.reservedIds ?? [], deps.ownTenants ?? []) })).filter((x) => x.reason !== undefined);
      if (check) {
        const active = flagged.filter((x) => x.p.status !== "revoked");
        if (active.length > 0) {
          throw new PartnerError(
            "reserved_ids",
            `${active.length} active partner(s) have an id that is currently reserved and would be refused on a server with this configuration: ${active.map((x) => `${x.p.partnerId} (${RESERVED_REASON_TEXT[x.reason!]})`).join("; ")}. Bind the partner in ${PARTNER_OWN_TENANTS_ENV} if it IS that tenant, otherwise take the tenant out of ${RESERVED_TENANT_IDS_ENV} or revoke the partner, then run this check again.`,
          );
        }
      }
      const reasonOf = new Map(flagged.map((x) => [x.p.partnerId, x.reason!]));
      return rows.length === 0 ? ["(no partners)"] : rows.map((p) => (reasonOf.has(p.partnerId) ? `${row(p)}  ** RESERVED: ${RESERVED_REASON_TEXT[reasonOf.get(p.partnerId)!]} **` : row(p)));
    }
    default:
      throw usageError(command === undefined ? undefined : `unknown command ${command}`);
  }
}

// ---------------------------------------------------------------------------
// The registry (request path: read only)
// ---------------------------------------------------------------------------

/** Who a verified key belongs to. */
export interface PartnerIdentity {
  partnerId: string;
  name: string;
  allowedOrigins: readonly string[];
  /** Present (true) only when the partner's site owns consent: the caller then counts its student as consented. */
  consentHandledByHost?: true;
}

export interface PartnerRegistry {
  /**
   * The partner a key belongs to when the key is valid AND of the given scope, or undefined (malformed, unknown, revoked, wrong-secret and wrong-scope are
   * indistinguishable). Rejects with PartnerRegistryUnavailableError when the store cannot be read.
   */
  authenticate(key: string, scope: KeyScope): Promise<PartnerIdentity | undefined>;
  /** True when `origin` is in the allowed list of at least one active partner (a preflight carries no key). */
  originAllowedByAnyPartner(origin: string): Promise<boolean>;
  /**
   * pc-hardening-3 K1 (ISS-pc-reserved-ids-6): true when a student-JWT `tenant` claim equals (NFKC + lower-case fold, as isReservedPartnerId) the id of an existing partner
   * of any status, because a partner id IS the tenant of everything its server key reaches. The one exemption is the partner's own bound tenant: the claim is exactly the
   * partner id AND that id is listed in VC_PARTNER_OWN_TENANTS. Reads the same cached partner list as authenticate. Rejects with PartnerRegistryUnavailableError when the store cannot be read.
   */
  isPartnerTenantClaim(tenantId: string): Promise<boolean>;
  /** The partner's own student-token settings (issuer, audience, keys, allowed origins) from the same 60 s cache, or undefined. */
  studentTokenConfig(partnerId: string): Promise<PartnerStudentTokenConfig | undefined>;
  /** Counts one answered turn for a partner (in memory, text-free). */
  noteTurn(partnerId: string): void;
  /** Turns answered per partner since this process started. */
  usage(): ReadonlyMap<string, { turns: number }>;
}

export interface PartnerRegistryOptions {
  store: PartnerStore;
  pepper: string;
  nowMs?: () => number;
  /** At most PARTNER_CACHE_TTL_MS. */
  ttlMs?: number;
  /**
   * The configured tenant ids (R2): a key whose partner id is one of these, or is a built-in reserved name or a name+separator+suffix of one (isReservedPartnerId), is
   * refused as an unknown key, on every request. A function is asked on every request, so a tenant configured after the partner was added is covered at once.
   */
  reservedIds?: readonly string[] | (() => readonly string[]);
  /** Partner ids explicitly bound to their own tenant (VC_PARTNER_OWN_TENANTS): exempt from `reservedIds`, never from the built-in names or the repo tenants. */
  ownTenants?: readonly string[];
}

const DUMMY_HASH = Buffer.alloc(32);

export function createPartnerRegistry(options: PartnerRegistryOptions): PartnerRegistry {
  if (typeof options.pepper !== "string" || options.pepper.length < MIN_PEPPER_LENGTH) throw new PartnerConfigError(`${PARTNER_PEPPER_ENV} must be at least ${MIN_PEPPER_LENGTH} characters`);
  const nowMs = options.nowMs ?? Date.now;
  const ttlMs = Math.min(options.ttlMs ?? PARTNER_CACHE_TTL_MS, PARTNER_CACHE_TTL_MS);
  const pepper = options.pepper;
  const ownTenants = options.ownTenants ?? [];
  const turns = new Map<string, { turns: number }>();
  const reservedNow = (): readonly string[] => (typeof options.reservedIds === "function" ? options.reservedIds() : (options.reservedIds ?? []));
  let snapshot: { at: number; byId: Map<string, PartnerDoc> } | undefined;
  let inflight: Promise<Map<string, PartnerDoc>> | undefined;

  async function partners(): Promise<Map<string, PartnerDoc>> {
    if (snapshot && nowMs() - snapshot.at < ttlMs && nowMs() >= snapshot.at) return snapshot.byId;
    // One read serves every concurrent caller; a flood of random ids costs one read per window, not one per request.
    // The load starts in a microtask (Promise.resolve().then), so a store.list() that throws SYNCHRONOUSLY becomes a rejection of this promise, and the
    // `finally` that clears `inflight` always runs after the assignment (an immediate throw used to leave a rejected promise pinned in `inflight` forever).
    const load = async (): Promise<Map<string, PartnerDoc>> => {
      try {
        const at = nowMs();
        const docs = await options.store.list();
        const byId = new Map(docs.map((d) => [d.partnerId, d]));
        snapshot = { at, byId };
        return byId;
      } catch {
        snapshot = undefined; // never serve a stale list past its window (fail closed)
        throw new PartnerRegistryUnavailableError();
      }
    };
    inflight ??= Promise.resolve()
      .then(load)
      .finally(() => {
        inflight = undefined;
      });
    return inflight;
  }

  return {
    async authenticate(key, scope) {
      const parsed = typeof key === "string" ? parsePartnerKey(key) : undefined;
      if (!parsed) return undefined;
      const doc = (await partners()).get(parsed.partnerId);
      // The same work whether or not the partner exists or the scope fits: one HMAC and one constant-time compare against the key's OWN scope's hash.
      const presented = createHmac("sha256", pepper).update(key).digest();
      const hash = doc?.keys?.[parsed.scope]?.hash;
      const stored = typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash) ? Buffer.from(hash, "hex") : DUMMY_HASH;
      const equal = timingSafeEqual(presented, stored);
      if (!doc || !equal || doc.status !== "active" || parsed.scope !== scope) return undefined;
      // R2: the partner id is the tenant id of everything this key reaches, so a record whose id is (or looks like) an existing tenant is refused here even though
      // its HMAC is right (a record made before addPartner checked, or a tenant configured later). Same undefined as any bad key: the caller sends one uniform 401.
      if (isReservedPartnerId(doc.partnerId, reservedNow(), ownTenants)) return undefined;
      return { partnerId: doc.partnerId, name: doc.name, allowedOrigins: [...doc.allowedOrigins], ...(doc.consentHandledByHost === true ? { consentHandledByHost: true as const } : {}) };
    },
    async originAllowedByAnyPartner(origin) {
      const reserved = reservedNow();
      for (const doc of (await partners()).values()) if (doc.status === "active" && doc.allowedOrigins.includes(origin) && !isReservedPartnerId(doc.partnerId, reserved, ownTenants)) return true;
      return false;
    },
    async isPartnerTenantClaim(tenantId) {
      if (typeof tenantId !== "string") return true;
      const folded = foldId(tenantId);
      for (const doc of (await partners()).values()) {
        if (foldId(doc.partnerId) !== folded) continue;
        if (tenantId === doc.partnerId && ownTenants.some((o) => o.trim() === doc.partnerId)) continue;
        return true;
      }
      return false;
    },
    async studentTokenConfig(partnerId) {
      const doc = typeof partnerId === "string" ? (await partners()).get(partnerId) : undefined;
      if (!doc || doc.status !== "active" || isReservedPartnerId(doc.partnerId, reservedNow(), ownTenants)) return undefined;
      const record = studentTokenRecordOf(doc);
      if (!record || record.keys.length === 0 || record.issuer === "" || record.audience === "") return undefined;
      return { partnerId: doc.partnerId, issuer: record.issuer, audience: record.audience, keys: record.keys.map((k) => ({ kid: k.kid, pem: k.pem })), allowedOrigins: [...doc.allowedOrigins], ...(doc.consentHandledByHost === true ? { consentHandledByHost: true as const } : {}) };
    },
    noteTurn(partnerId) {
      const entry = turns.get(partnerId);
      if (entry) entry.turns += 1;
      else turns.set(partnerId, { turns: 1 });
    },
    usage: () => turns,
  };
}

// ---------------------------------------------------------------------------
// Reading a key and a student off a request
// ---------------------------------------------------------------------------

/** One header's single string value, or undefined when it is absent. A repeated header is `null` (never a value a proxy sets). */
export function singleHeader(headers: ApiRequest["headers"], name: string): string | undefined | null {
  const value = headers[name];
  if (value === undefined) return undefined;
  return typeof value === "string" ? value : null;
}

export type PartnerKeyInput = { kind: "none" } | { kind: "key"; key: string } | { kind: "malformed" };

/** The key a request carries in X-VC-Key. A present but empty, blank or repeated header is "malformed" (never "none"). */
export function partnerKeyFromRequest(req: Pick<ApiRequest, "headers">): PartnerKeyInput {
  const value = singleHeader(req.headers, PARTNER_KEY_HEADER);
  if (value === undefined) return { kind: "none" };
  if (value === null) return { kind: "malformed" };
  const key = value.trim();
  return key === "" ? { kind: "malformed" } : { kind: "key", key };
}

/** A bearer token that is a partner key (never a JWT: a compact JWS starts with "eyJ"). */
export const isPartnerKeyToken = (token: string): boolean => token.startsWith(PARTNER_KEY_PREFIX);

export type PartnerStudentHeaders = { ok: true; studentId: string; minor: boolean; guardianConsent: boolean; /** The consent header was sent at all (any value): the site stated consent, so a consent-host partner's default does not override it. */ consentStated: boolean } | { ok: false };

/**
 * K3: the student a partner's backend vouches for, from X-VC-Student-Id / -Age / X-VC-Guardian-Consent. The id must be a valid path id. The age is
 * a whole number 0 to 120; a missing or invalid age is a minor (fail closed), and guardian consent counts only when the header is exactly "true".
 */
export function partnerStudentFromHeaders(headers: ApiRequest["headers"]): PartnerStudentHeaders {
  const id = singleHeader(headers, STUDENT_ID_HEADER);
  if (typeof id !== "string" || !PATH_ID_PATTERN.test(id)) return { ok: false };
  const ageRaw = singleHeader(headers, STUDENT_AGE_HEADER);
  const age = typeof ageRaw === "string" && /^[0-9]{1,3}$/.test(ageRaw) ? Number(ageRaw) : undefined;
  const adult = age !== undefined && age >= 18 && age <= 120;
  const consentRaw = singleHeader(headers, GUARDIAN_CONSENT_HEADER);
  return { ok: true, studentId: id, minor: !adult, guardianConsent: consentRaw === "true", consentStated: consentRaw !== undefined };
}

// ---------------------------------------------------------------------------
// CORS and the partner OpenAPI route
// ---------------------------------------------------------------------------

export const PARTNER_OPENAPI_PATH = "/v1/partner/openapi.json";
const ANONYMOUS_CHAT_PATH = "/v1/public/chat/turns";
/** 3 Dec: the guest chat box reads its own chat back after a page change (anonymous.ts ANONYMOUS_HISTORY_PATH); same page-key CORS as the turn route. */
const ANONYMOUS_HISTORY_PATH = "/v1/public/chat/history";
const CORS_METHODS = "POST,GET,OPTIONS";
const CORS_HEADERS = "Content-Type,X-VC-Key,Authorization";

/** pc-voice V2: where a visitor's browser mints an anonymous voice session (page key only). The voice stream is a WebSocket, which has no CORS. */
export const PUBLIC_VOICE_SESSIONS_PATH = "/v1/public/voice/sessions";

/**
 * signed-in-token-hook: the student chat routes a partner's signed-in student calls from the browser: threads, one thread, its turns, its voice session, the profile,
 * one profile fact's decision, the press that arms the hand-over note (arrival/arm) and the student's own application drafts. Nothing else under /v1/students (the voice stream, scribe, erasure, openapi) is ever here.
 */
export function isStudentChatPath(pathname: string): boolean {
  const seg = pathname.split("/");
  if (isStudentHandoverPath(seg)) return true;
  const id = (s: string | undefined): boolean => s !== undefined && PATH_ID_PATTERN.test(s);
  if (seg.length < 6 || seg[0] !== "" || seg[1] !== "v1" || seg[2] !== "students" || !id(seg[3]) || seg[4] !== "chat") return false;
  const rest = seg.slice(5);
  if (rest[0] === "threads") {
    if (rest.length === 1) return true;
    if (!id(rest[1])) return false;
    return rest.length === 2 || (rest.length === 3 && rest[2] === "turns") || (rest.length === 4 && rest[2] === "voice" && rest[3] === "sessions");
  }
  if (rest[0] === "drafts") return rest.length === 1 || (id(rest[1]) && (rest.length === 2 || (rest.length === 3 && (rest[2] === "restore" || rest[2] === "delete"))));
  if (rest[0] === "arrival") return rest.length === 2 && rest[1] === "arm";
  if (rest[0] === "profile") return rest.length === 1 || (rest.length === 4 && rest[1] === "facts" && id(rest[2]) && rest[3] === "decision");
  return false;
}

/** 28 Dec: the five student handover shapes (preview, requests, withdraw, helped); the counsellor routes (/v1/handover/...) are never here. */
function isStudentHandoverPath(seg: string[]): boolean {
  const id = (s: string | undefined): boolean => s !== undefined && PATH_ID_PATTERN.test(s);
  if (seg.length < 6 || seg[0] !== "" || seg[1] !== "v1" || seg[2] !== "students" || !id(seg[3]) || seg[4] !== "handover") return false;
  if (seg.length === 6) return seg[5] === "preview" || seg[5] === "requests";
  return seg.length === 8 && seg[5] === "requests" && id(seg[6]) && (seg[7] === "withdraw" || seg[7] === "helped");
}

/**
 * The routes that take part in CORS: the public chat route, the public (anonymous) voice session route, the partner openapi route and (signed-in-token-hook) the
 * student chat routes (isStudentChatPath). The student voice stream, the other student routes and every counsellor route are not here.
 */
export function isCorsEligiblePath(pathname: string): boolean {
  return pathname === ANONYMOUS_CHAT_PATH || pathname === ANONYMOUS_HISTORY_PATH || pathname === PUBLIC_VOICE_SESSIONS_PATH || pathname === PARTNER_OPENAPI_PATH || isStudentChatPath(pathname);
}

function pathOf(req: Pick<ApiRequest, "url">): string | undefined {
  try {
    return new URL(req.url, "http://vc-api.invalid").pathname;
  } catch {
    return undefined;
  }
}

function withHeaders(res: ApiResponse, extra: Record<string, string>): ApiResponse {
  return { ...res, headers: { ...res.headers, ...extra } };
}

/** The key a CORS decision is made from: the page key in X-VC-Key. A server key (X-VC-Key or Bearer) never gets CORS, so nothing else is read. */
function keyForCors(req: ApiRequest): string | undefined {
  const k = partnerKeyFromRequest(req);
  return k.kind === "key" ? k.key : undefined;
}

/** The one 401 of this wrapper: the same body and header as every other refusal of the API. */
const unauthorized = (): ApiResponse => respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });

/**
 * A token the partner verifier did not verify gets the inner handler's own 401. Without an access header a browser hides that status, so the chat window could not
 * see it and ask its site for a new token. The header is added to that 401 only (never another status) and only for an address some active partner lists (the
 * preflight's rule); a registry that cannot be read means the plain 401. Never a credentials header.
 */
async function readableUnauthorized(res: ApiResponse, origin: string | null, registry: PartnerRegistry | undefined): Promise<ApiResponse> {
  if (res.status !== 401 || !registry || typeof origin !== "string" || origin === "") return res;
  try {
    if (!(await registry.originAllowedByAnyPartner(origin))) return res;
  } catch {
    return res;
  }
  return withHeaders(res, { "access-control-allow-origin": origin, vary: "Origin" });
}

/**
 * Wraps the whole handler (outermost). With a registry it answers preflights and adds Access-Control-Allow-Origin to a page-keyed response; without
 * one nothing is ever granted CORS. In both cases it serves GET /v1/partner/openapi.json. It never swallows an error from the inner handler, and a
 * registry that cannot be read only means no CORS header (the inner handler still answers).
 *
 * signed-in-token-hook: a call to a student chat route that carries a partner site's student token AND an Origin header is decided from the VERIFIED token. Only after
 * the signature, issuer, audience and time checks pass is the token's partner known; then the Origin must be exactly on THAT partner's list, else the answer is a 401
 * and the routes never run (no Origin header means a script, not a browser: served, with no CORS header). A token that does not verify, a staff token, a server key
 * and a page key get no 401 of this wrapper's own: the inner handler judges them. Only the inner handler's 401 for a token that did not verify carries the access header,
 * and only for an address some active partner lists (readableUnauthorized), so a browser can read it and fetch a new token. Credentials are never allowed (the token travels in Authorization).
 */
export function withPartnerRoutes(inner: ApiHandler, registry: PartnerRegistry | undefined, studentTokens?: PartnerStudentVerifier): ApiHandler {
  return async (req) => {
    const pathname = pathOf(req);
    const method = req.method.toUpperCase();
    if (pathname === undefined || !isCorsEligiblePath(pathname)) return inner(req);
    const studentRoute = isStudentChatPath(pathname);

    if (method === "OPTIONS") {
      const origin = singleHeader(req.headers, "origin");
      const base = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
      let allowed = false;
      if (registry && typeof origin === "string" && origin !== "") {
        try {
          allowed = await registry.originAllowedByAnyPartner(origin);
        } catch {
          allowed = false;
        }
      }
      return {
        status: 204,
        headers: allowed
          ? {
              ...base,
              "access-control-allow-origin": origin as string,
              vary: "Origin",
              "access-control-allow-methods": CORS_METHODS,
              "access-control-allow-headers": CORS_HEADERS,
              "access-control-max-age": String(PARTNER_PREFLIGHT_MAX_AGE_SEC),
            }
          : base,
        body: "",
      };
    }

    if (studentRoute) {
      const sentOrigin = singleHeader(req.headers, "origin");
      if (!studentTokens || sentOrigin === undefined) return inner(req);
      const authorization = singleHeader(req.headers, "authorization");
      const token = typeof authorization === "string" ? bearerToken(authorization) : undefined;
      if (token === undefined || token.startsWith("vck_")) return inner(req);
      let verified: Awaited<ReturnType<PartnerStudentVerifier["verifyPartner"]>>;
      try {
        verified = await studentTokens.verifyPartner(token);
      } catch {
        verified = undefined;
      }
      if (verified === undefined) return readableUnauthorized(await inner(req), sentOrigin, registry);
      if (typeof sentOrigin !== "string" || !verified.allowedOrigins.includes(sentOrigin)) return unauthorized();
      return withHeaders(await inner(req), { "access-control-allow-origin": sentOrigin, vary: "Origin", "access-control-expose-headers": "Retry-After" });
    }

    let res: ApiResponse;
    if (pathname === PARTNER_OPENAPI_PATH) {
      res = method === "GET" ? respond(200, PARTNER_OPENAPI) : respond(405, { error: "method_not_allowed" }, { allow: "GET, OPTIONS" });
    } else {
      res = await inner(req);
    }

    const origin = singleHeader(req.headers, "origin");
    const key = registry && typeof origin === "string" && origin !== "" ? keyForCors(req) : undefined;
    if (registry && key !== undefined) {
      try {
        const partner = await registry.authenticate(key, "pub");
        if (partner && partner.allowedOrigins.includes(origin as string)) {
          return withHeaders(res, { "access-control-allow-origin": origin as string, vary: "Origin", "access-control-expose-headers": "Retry-After" });
        }
      } catch {
        // an unreadable registry grants nothing; the response itself stands
      }
    }
    return res;
  };
}

// ---------------------------------------------------------------------------
// 1 Dec PL-20: a partner test site's student profile, read from the site's own read-only endpoint
// ---------------------------------------------------------------------------
// Owner decision (Umesh, 1 Dec): test sites (PathLynks pre-prod, later Vidysea dev) expose GET {base}/{uuid}/profile; VC signs each call with a 60 s ES256
// token (kid vc-profile-1, iss vidysea-vc, aud per site, sub = the uuid, a fresh jti every attempt). Any failure throws, so the chat route answers 503
// profile_unavailable and stores no turn text (fail closed, as for the database read). verifiedAdult is validated but is not a gate: a consented minor is eligible.

// Review A: the id is exactly "preprod." + a lowercase uuid (what the partner signer mints); a bare, upper-case or other-prefixed id is refused, never aliased.
const PROFILE_STUDENT_ID = /^preprod\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const PROFILE_BODY_MAX = 4096;
const PROFILE_TIMEOUT_CAP_MS = 5000;
const PROFILE_CACHE_MAX = 1000;
export const PROFILE_SIGNING_KEY_ENV = "VC_PROFILE_SIGNING_KEY";

export interface PartnerProfileReaderConfig {
  tenantId: string;
  /** https base; the call is `${url}/${uuid}/profile`. */
  url: string;
  audience: string;
  privateKeyPem: string;
  source: "pathlynks" | "vidysea";
  /** PathLynks pre-prod allows optional sections after the four required fields. Vidysea uses the fixed 17-field contract. */
  shape?: "pathlynks" | "vidysea";
  kid?: string;
  timeoutMs?: number;
  cacheMs?: number;
  fetch?: typeof fetch;
  nowMs?: () => number;
  onDrift?: (event: ProfileDrift) => void;
}

// Callers may observe the validated envelope and cache status. Neither the
// response body nor the subject is ever handed to this observer.
type ProfileShape = "basic" | "expanded" | "progress";
export type ProfileReadNotice = (reader:"signed"|"native"|"missing", shape?:ProfileShape, cached?:boolean, emptyLists?:readonly string[])=>void;

// Only the current Vidysea dev endpoint fails the whole read on a section error.
// A missing profile fact, a filtered row or a trimmed array never proves zero.
const EMPTY_LIST_KEYS = {
  applications:"applications", visaApplications:"visa_applications", journeyMaps:"journey_plans",
  shortlist:"shortlist", savedScholarships:"saved_scholarships", favourites:"favourites", testScores:"test_scores",
} as const;
function verifiedEmptyLists(profile:Record<string,unknown>):readonly string[] {
  const markers=profile.truncated;
  // The test site may send a missing or malformed marker list: then no list is proven complete.
  if (!Array.isArray(markers) || !markers.every(k=>typeof k==="string")) return [];
  // Do not infer a complete list when an unknown marker could refer to it. A marker must name a section VC knows
  // (review 14 Dec): the tolerant reader lets unknown fields through, and one may be a renamed list.
  if (markers.some(k=>{ const root=k.split(".")[0]!;
    return !(/^[a-zA-Z]+(?:\.[a-zA-Z_][a-zA-Z0-9_]*)?$/.test(k) && VIDYSEA_KNOWN_KEYS.has(root) && Object.hasOwn(profile,root)); })) return [];
  const cut = new Set(markers.map(k => k.split(".")[0]));
  return Object.freeze(Object.entries(EMPTY_LIST_KEYS).flatMap(([section,key]) => {
    const rows=profile[section];
    return Array.isArray(rows) && rows.length===0 && !cut.has(section) ? [key] : [];
  }));
}

export interface PartnerProfileReader {
  tenantId: string;
  facts(studentId: string, notice?:ProfileReadNotice, turn?: object): Promise<{ key: string; value: string; source: "pathlynks" | "vidysea" }[]>;
  /**
   * G6, Vidysea test site only: the PathLynks account (`preprod.<uuid>`) that Vidysea's own SSO snapshot names for this student, or null.
   * A fresh signed read; a failed read throws (the caller treats it as "not paired"). Never a chat fact.
   */
  pairedAccount?(studentId: string): Promise<string | null>;
}

/** Review A: the body is read with a running byte cap (after an early Content-Length check), so a huge or endless body never sits in memory. */
async function readCapped(res: Response, max: number): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    void res.body?.cancel().catch(() => undefined);
    throw new Error("partner profile: body too large");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => undefined);
      throw new Error("partner profile: body too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function profileBaseUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new PartnerConfigError("the partner profile url is not a valid address"); }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) throw new PartnerConfigError("the partner profile url must be a plain https address");
  return u.toString().replace(/\/+$/, "");
}

function profileSigningKey(pem: string): KeyObject {
  let key: KeyObject;
  try { key = createPrivateKey(pem.replace(/\\n/g, "\n")); } catch { throw new PartnerConfigError(`${PROFILE_SIGNING_KEY_ENV} is not a private key`); }
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new PartnerConfigError(`${PROFILE_SIGNING_KEY_ENV} must be a P-256 (ES256) private key`);
  return key;
}

export function createPartnerProfileReader(cfg: PartnerProfileReaderConfig): PartnerProfileReader {
  const base = profileBaseUrl(cfg.url);
  const key = profileSigningKey(cfg.privateKeyPem);
  const doFetch = cfg.fetch ?? fetch;
  const nowMs = cfg.nowMs ?? Date.now;
  const timeoutMs = Math.min(Math.max(cfg.timeoutMs ?? PROFILE_TIMEOUT_CAP_MS, 1), PROFILE_TIMEOUT_CAP_MS);
  const cacheMs = Math.max(cfg.cacheMs ?? 60_000, 0);
  type Entry = {
    at: number;
    shape: ProfileShape;
    emptyLists?: readonly string[];
    /** G6: the paired PathLynks uuid from the Vidysea test site's snapshot. */
    paired?: string;
    facts: { key: string; value: string; source: "pathlynks" | "vidysea" }[];
  };
  const cache = new Map<string, Entry>();
  // A turn can survive cache eviction, another thread's refresh, or a host
  // failure on the next turn. Nothing here is persisted to chat or the model.
  const turns = new WeakMap<object, { owner: string; read: Promise<Entry> }>();
  const pending = new Map<string, Promise<Entry>>();
  const tolerant = cfg.tenantId === "pathlynks-preprod" && cfg.source === "pathlynks" && cfg.shape !== "vidysea";
  // The Vidysea test site, and only it, reads past unknown or damaged sections (see vidyseaProfileFacts). Every other tenant keeps the strict key set.
  const vidyseaDev = cfg.tenantId === "vidysea-dev" && cfg.source === "vidysea" && cfg.shape === "vidysea";
  const testSite = tolerant || vidyseaDev;

  async function getEntry(uuid: string, turn?: object): Promise<Entry> {
    if (turn) {
      const prior = turns.get(turn);
      if (prior) {
        if (prior.owner !== uuid) throw new Error("partner profile: different owner");
        return prior.read;
      }
    } else {
      const current = testSite ? pending.get(uuid) : undefined;
      if (current && cacheMs > 0) return current;
    }
    if (testSite) cache.delete(uuid);
    const read = readSigned(uuid);
    if (turn) turns.set(turn, { owner: uuid, read });
    if (testSite) pending.set(uuid, read);
    try {
      const entry = await read;
      // An older request may finish last. It can answer its turn only.
      if (cacheMs > 0 && (!testSite || pending.get(uuid) === read)) {
        if (cache.size >= PROFILE_CACHE_MAX) cache.delete(cache.keys().next().value as string);
        cache.set(uuid, entry);
      }
      return entry;
    } finally {
      if (pending.get(uuid) === read) pending.delete(uuid);
    }
  }

  return {
    tenantId: cfg.tenantId,
    ...(vidyseaDev ? { async pairedAccount(studentId: string) {
      const uuid = PROFILE_STUDENT_ID.exec(String(studentId))?.[1];
      if (uuid === undefined) throw new Error("partner profile: not a student id");
      const entry = await getEntry(uuid);
      return entry.paired ? `preprod.${entry.paired}` : null;
    } } : {}),
    async facts(studentId, notice, scope) {
      const uuid = PROFILE_STUDENT_ID.exec(String(studentId))?.[1];
      if (uuid === undefined) throw new Error("partner profile: not a student id");
      const turn = testSite ? scope : undefined;
      const hit = turn ? undefined : cache.get(uuid);
      const age = hit ? nowMs() - hit.at : -1;
      const cached = hit && (!testSite || age >= 0) && age < cacheMs ? hit : undefined;
      const entry = cached ?? await getEntry(uuid, turn);
      notice?.("signed", entry.shape, !!cached, entry.emptyLists);
      return entry.facts.map(f => ({ ...f }));
    },
  };

  async function readSigned(uuid: string): Promise<Entry> {
    // Review B: iat 5 s in the past so a site clock slightly behind still accepts it; the lifetime stays 60 s.
    const iat = Math.floor(nowMs() / 1000) - 5;
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: cfg.kid ?? "vc-profile-1", typ: "JWT" })
      .setIssuer("vidysea-vc").setAudience(cfg.audience).setSubject(uuid)
      .setIssuedAt(iat).setExpirationTime(iat + 60).setJti(randomBytes(16).toString("hex"))
      .sign(key);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let text: string;
    try {
      const res = await doFetch(`${base}/${uuid}/profile`, { method: "GET", redirect: "error", signal: ctl.signal, headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
      if (res.status !== 200) {
        void res.body?.cancel().catch(() => undefined);
        throw new Error(`partner profile: status ${res.status}`);
      }
      text = await readCapped(res, cfg.shape === "vidysea" || tolerant ? VIDYSEA_PROFILE_BODY_MAX : PATHLYNKS_WIDE_BODY_MAX);
    } finally {
      clearTimeout(timer);
    }
    const v = JSON.parse(text) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("partner profile: not an object");
    const o = v as Record<string, unknown>;
    let facts: { key: string; value: string; source: "pathlynks" | "vidysea" }[];
    let shape:ProfileShape="expanded";
    let vidyseaDrift: ProfileDrift | undefined;
    if (cfg.shape === "vidysea") {
      if (vidyseaDev) vidyseaDrift = newDriftReport("vidysea-dev", o, VIDYSEA_KNOWN_KEYS);
      facts = vidyseaProfileFacts(o, uuid, cfg.source, vidyseaDrift);
    }
    else {
      const keys = Object.keys(o).sort().join(",");
      const basic = keys === "grade,name,studentId,verifiedAdult";
      const wide = !basic && (tolerant || keys === PATHLYNKS_WIDE_KEYS);
      if (!basic && !wide) throw new Error("partner profile: unexpected fields");
      if (basic && Buffer.byteLength(text, "utf8") > PROFILE_BODY_MAX) throw new Error("partner profile: body too large");
      shape = basic ? "basic" : "expanded";
      if (o.studentId !== uuid || typeof o.name !== "string" || typeof o.grade !== "string" || typeof o.verifiedAdult !== "boolean") throw new Error("partner profile: bad shape");
      if ((wide || tolerant) && Array.from(o.name).length > 200) throw new Error("partner profile: bad shape"); // code points, as the site caps
      facts = [];
      for (const k of ["name", "grade"] as const) {
        const val = (o[k] as string).trim().slice(0, 1000);
        if (val) facts.push({ key: k, value: val, source: cfg.source });
      }
      if (wide && tolerant) {
        const sections = preprodSections(o);
        facts.push(...sections.facts);
        shape = sections.shape;
        const drift = sections.report;
        notifyDrift(cfg.onDrift, drift);
      } else if (wide) facts.push(...pathlynksOwnDataFacts(o, cfg.source, false));
    }
    const emptyLists=vidyseaDev ? verifiedEmptyLists(o) : undefined;
    // After every check, so a refused read never reports drift.
    if (vidyseaDrift) notifyDrift(cfg.onDrift, vidyseaDrift);
    const paired = vidyseaDev ? snapshotPairing(o.pathlynksSnapshot) : undefined;
    return { at: nowMs(), shape, facts, ...(emptyLists ? { emptyLists } : {}), ...(paired ? { paired } : {}) };
  }
}

// ---------------------------------------------------------------------------
// 1 Dec: the Vidysea dev body (contract from the Vidysea session, built by their _build_body over whitelisted columns). Strict on top-level keys and
// container types, lenient on value types (any field may be null; JSON columns arrive as object, array or string). Owner decision (D-172): all activity
// counts as profile, so every list becomes one bounded fact. Data minimisation: date of birth, gender, nationality, reservation category, premium flag,
// timezone and raw JSON blobs are never passed on. Only the "name" fact may carry the word name in its key: chat treats such keys as the student's own name.
// ---------------------------------------------------------------------------
const VIDYSEA_PROFILE_BODY_MAX = 65_536;
const PAIRED_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** G6: `pathlynksSnapshot.pathlynks_student_id` (Vidysea's own SSO pairing) as a lower-case uuid, or undefined. */
function snapshotPairing(snap: unknown): string | undefined {
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) return undefined;
  const raw = (snap as Record<string, unknown>).pathlynks_student_id;
  if (typeof raw !== "string") return undefined;
  const id = raw.toLowerCase();
  return PAIRED_UUID.test(id) ? id : undefined;
}
const VIDYSEA_LISTS = ["testScores", "academicHistory", "workExperience", "shortlist", "journeyMaps", "milestones", "applications", "visaApplications", "favourites", "savedScholarships"] as const;
const VIDYSEA_OPTIONAL_OBJECTS = ["aiProfileAssessment", "furtherProfileAssessment", "pathlynksSnapshot"] as const;
const VIDYSEA_KEYS = ["studentId", "name", "profile", ...VIDYSEA_LISTS, ...VIDYSEA_OPTIONAL_OBJECTS, "truncated"].sort().join(",");
const VIDYSEA_KNOWN_KEYS = new Set(VIDYSEA_KEYS.split(","));
const FACT_MAX = 1000;
const LIST_ITEMS_MAX = 12;

/** A scalar as display text; objects, arrays, booleans and empty values give "" (raw JSON is never passed on). */
// Reviews A+B: control characters and line breaks collapse to one space (site free text never shapes the prompt's layout), a string that holds JSON
// is never passed on raw, and a cut never leaves half a surrogate pair.
function scalarText(v: unknown): string {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return "";
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (/^[[{]/.test(t)) return "";
  return Array.from(t).slice(0, 300).join("");
}
/** A list column (array of strings, a JSON array stored as a string, or a plain string) as "a, b". */
function listText(v: unknown): string {
  if (typeof v === "string" && /^\s*\[/.test(v)) {
    try { v = JSON.parse(v); } catch { return ""; }
  }
  if (Array.isArray(v)) return v.map(scalarText).filter(Boolean).slice(0, 20).join(", ");
  return scalarText(v);
}
type Row = Record<string, unknown>;
const rowsOf = (v: unknown): Row[] => (v as unknown[]).filter((r): r is Row => !!r && typeof r === "object" && !Array.isArray(r));
/** "first second (k: v, k: v)" from a row; empty parts are skipped. */
function rowText(r: Row, head: string[], detail: Array<[string, string]>): string {
  const h = head.map((k) => scalarText(r[k])).filter(Boolean).join(" ");
  const d = detail.map(([k, label]) => { const t = scalarText(r[k]); return t ? `${label}: ${t}` : ""; }).filter(Boolean).join(", ");
  return h && d ? `${h} (${d})` : h || d;
}
/** Rows joined with "; " up to the fact cap; a row too long is cut to fit (review A: one long row never drops the list), and rows not shown are counted. */
function joinBounded(parts: string[], more: number, siteCut: boolean): string {
  let out = "";
  let shown = 0;
  for (const p of parts) {
    const room = Math.min(300, FACT_MAX - 40 - (out ? out.length + 2 : 0));
    if (room < 20) break;
    const piece = p.length > room ? `${Array.from(p).slice(0, room - 3).join("")}...` : p;
    out = out ? `${out}; ${piece}` : piece;
    shown++;
  }
  const hidden = more + parts.length - shown;
  if (!out) return "";
  // Review 7 Dec: a list the site already cut keeps both tails, so the reader knows the count is a floor.
  if (hidden > 0) out += `; +${hidden} more`;
  if (siteCut) out += "; more not shown";
  return out;
}

/**
 * Without `drift` (every tenant but the Vidysea test site) the 17-key contract is strict: any other key set, list, object or marker refuses the read.
 * With `drift` (the test site) the core fields stay strict, unknown top-level fields are only counted, and a missing or damaged list, optional object or
 * marker list is left out alone and named in `drift`. The facts are read from a copy that holds the known keys only, so an unknown field (whatever its
 * name or value) can never reach them. Nothing is reported if this throws; the caller sends the report after a successful read.
 */
function vidyseaProfileFacts(raw: Row, uuid: string, source: "pathlynks" | "vidysea", drift?: ProfileDrift): { key: string; value: string; source: "pathlynks" | "vidysea" }[] {
  if (!drift && Object.keys(raw).sort().join(",") !== VIDYSEA_KEYS) throw new Error("partner profile: unexpected fields");
  if (raw.studentId !== uuid) throw new Error("partner profile: bad shape");
  if (typeof raw.name !== "string" || raw.name.length > 200) throw new Error("partner profile: bad shape");
  const isObj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(raw.profile)) throw new Error("partner profile: bad shape");
  let o = raw;
  if (!drift) {
    for (const k of VIDYSEA_LISTS) if (!Array.isArray(o[k])) throw new Error("partner profile: bad shape");
    for (const k of VIDYSEA_OPTIONAL_OBJECTS) if (o[k] !== null && !isObj(o[k])) throw new Error("partner profile: bad shape");
    if (!Array.isArray(o.truncated) || !o.truncated.every((t) => typeof t === "string")) throw new Error("partner profile: bad shape");
  } else {
    o = { studentId: raw.studentId, name: raw.name, profile: raw.profile };
    const omit = (key: string) => (Object.hasOwn(raw, key) ? drift.dropped : drift.absent).push(key);
    for (const k of VIDYSEA_LISTS) {
      if (Array.isArray(raw[k])) o[k] = raw[k];
      else { o[k] = []; omit(k); }
    }
    for (const k of VIDYSEA_OPTIONAL_OBJECTS) {
      if (raw[k] === null || isObj(raw[k])) o[k] = raw[k];
      else { o[k] = null; omit(k); }
    }
    if (Array.isArray(raw.truncated) && raw.truncated.every((t) => typeof t === "string")) o.truncated = raw.truncated;
    else { o.truncated = [...VIDYSEA_LISTS]; omit("truncated"); } // every list may be cut
  }

  const facts: { key: string; value: string; source: "pathlynks" | "vidysea" }[] = [];
  const add = (key: string, value: string) => { const v = value.trim().slice(0, FACT_MAX); if (v && facts.length < 20) facts.push({ key, value: v, source }); };
  const p = o.profile as Row;
  add("name", raw.name);
  add("academic_level", scalarText(p.academic_level));
  add("interest", scalarText(p.field_of_interest));
  add("target_country", listText(p.preferred_countries));
  add("preferred_courses", listText(p.preferred_courses));
  add("target_intake", scalarText(p.target_intake));
  add("budget", scalarText(p.budget_range_text) || [scalarText(p.budget_min), scalarText(p.budget_max)].filter(Boolean).join("-") + (scalarText(p.budget_min) || scalarText(p.budget_max) ? ` ${scalarText(p.budget_currency)}` : ""));
  // S-31 (v3, 20 Dec): current_journey_stage is the team's own sales stage ("lead"), not the student's; it is never a fact ("your saved journey stage is lead").
  const cut = new Set((o.truncated as string[]).map((t) => t.split(".")[0]));
  const list = (key: string, section: (typeof VIDYSEA_LISTS)[number], fmt: (r: Row) => string, keep: (r: Row) => boolean = () => true) => {
    const rows = rowsOf(o[section]).filter(keep);
    const parts = rows.slice(0, LIST_ITEMS_MAX).map(fmt).filter(Boolean);
    // Do not describe only the surviving rows of a malformed signed list.
    if (Object.hasOwn(EMPTY_LIST_KEYS,section) &&
        (rows.length !== (o[section] as unknown[]).length || parts.length !== Math.min(rows.length,LIST_ITEMS_MAX) ||
          parts.some(s=>/[<>@;]|https?:|www\.|:\/\//i.test(s)))) return;
    add(key, joinBounded(parts, rows.length - Math.min(rows.length, LIST_ITEMS_MAX), cut.has(section)));
  };
  list("test_scores", "testScores", (r) => rowText(r, ["test_name", "total_score"], [["status", "status"], ["date_taken", "taken"], ["planned_date", "planned"]]));
  if (scalarText(p.neet_rank)) add("neet_rank", scalarText(p.neet_rank));
  list("academic_history", "academicHistory", (r) => rowText(r, ["degree_type", "field_of_study"], [["institution_name", "at"], ["board", "board"], ["percentage", "%"], ["gpa", "GPA"], ["end_date", "until"]]));
  list("work_experience", "workExperience", (r) => rowText(r, ["job_title"], [["company_name", "at"], ["start_date", "from"], ["end_date", "until"]]));
  list("shortlist", "shortlist", (r) => rowText(r, ["programme_name"], [["university_name", "at"], ["student_decision", "decision"], ["fit_category", "fit"]]));
  list("applications", "applications", (r) => rowText(r, ["university_name", "program_name"], [["application_status", "status"], ["application_deadline", "deadline"], ["decision_date", "decision"]]));
  // r37 (15 Dec): a milestone names the journey it belongs to ("for: <programme> at <university>"), so "when is my Hamburg application due?" can be
  // answered from the row. Only a journey map in the same signed reply is used; the label stays last so a cut row keeps its dates.
  const journeyOf = new Map<string, string>();
  for (const j of rowsOf(o.journeyMaps)) {
    const id = scalarText(j.id);
    const what = [scalarText(j.program_name), scalarText(j.university_name)].filter(Boolean).join(" at ");
    if (id && what) journeyOf.set(id, what);
  }
  list("open_milestones", "milestones", (r) => rowText({ ...r, vc_for: journeyOf.get(scalarText(r.journey_map_id)) ?? "" }, ["name"], [["status", "status"], ["hard_deadline", "deadline"], ["end_date", "due"], ["vc_for", "for"]]), (r) => !/^(done|completed?)$/i.test(scalarText(r.status)));
  list("journey_plans", "journeyMaps", (r) => rowText(r, ["program_name"], [["university_name", "at"], ["country_name", "in"], ["offer_status", "offer"]]));
  list("visa_applications", "visaApplications", (r) => rowText(r, ["country", "visa_type"], [["status", "status"], ["interview_date", "interview"]]));
  list("saved_scholarships", "savedScholarships", (r) => rowText(r, ["name"], [["provider", "by"], ["status", "status"], ["deadline", "deadline"]]));
  // 3 Dec (review): favourites is a list students ask for, so it is added before the optional facts and the 20-fact cap cannot drop it.
  list("favourites", "favourites", (r) => rowText(r, ["item_type"], [["item_name", "item"], ["university_name", "at"]]));
  const snap = o.pathlynksSnapshot as Row | null;
  if (snap) {
    add("career_choice", scalarText(snap.selected_career_name));
    if (scalarText(snap.target_university_name)) add("target_university", [scalarText(snap.target_university_name), scalarText(snap.target_university_location)].filter(Boolean).join(", "));
    if (!facts.some((f) => f.key === "academic_level")) add("grade", scalarText(snap.grade_label));
  }
  const ai = o.aiProfileAssessment as Row | null;
  if (ai) add("profile_assessment", rowText(ai, [], [["academic_strength", "academics"], ["english_proficiency", "English"], ["work_experience", "work"], ["financial_capability", "finances"]]));
  return facts;
}

// ---------------------------------------------------------------------------
// 7 Dec (Umesh: "pathlynks change bhi kar"): the PathLynks profile may also carry the student's own results, read by the site from its own tables for
// this student only. Strict on keys and container types, lenient on value types; every list becomes one bounded fact. The site cuts each list and
// names a cut list in `truncated`. Fact keys never carry the word name (only "name" may).
// ---------------------------------------------------------------------------
const PATHLYNKS_WIDE_BODY_MAX = 16_384;
const PATHLYNKS_WIDE_LISTS = ["careerMatches", "savedCareers", "compareList", "chosenSubjects"] as const;
const PATHLYNKS_WIDE_KEYS = ["studentId", "name", "grade", "verifiedAdult", ...PATHLYNKS_WIDE_LISTS, "assessments", "truncated"].sort().join(",");

type ProfileDrift = { site: string; dropped: string[]; absent: string[]; unknownFields: number };
const PATHLYNKS_KNOWN_KEYS = new Set([...PATHLYNKS_WIDE_KEYS.split(","), "progress"]);

/** A drift report holds fixed section names and a count only: never an unknown field's name or value, nor the student's id. */
function newDriftReport(site: string, o: Row, known: ReadonlySet<string>): ProfileDrift {
  return { site, dropped: [], absent: [], unknownFields: Object.keys(o).filter(k => !known.has(k)).length };
}

/** Diagnostics cannot prevent a signed profile read: a throwing or rejecting observer is swallowed. */
function notifyDrift(onDrift: ((event: ProfileDrift) => void) | undefined, drift: ProfileDrift): void {
  if (!drift.dropped.length && !drift.absent.length && !drift.unknownFields) return;
  try { void Promise.resolve(onDrift?.(drift)).catch(() => {}); }
  catch { /* Diagnostics cannot prevent a signed profile read. */ }
}

// Preserve the verified core. Only fixed, known sections can produce facts.
// A missing or malformed truncation marker cannot establish a complete list.
function preprodSections(o: Row) {
  const report = newDriftReport("pathlynks-preprod", o, PATHLYNKS_KNOWN_KEYS);
  const data: Row = {};
  let accepted = 0;
  const omit = (key: string) => (Object.hasOwn(o, key) ? report.dropped : report.absent).push(key);
  for (const key of PATHLYNKS_WIDE_LISTS) {
    const list = o[key];
    if (!Array.isArray(list)) {
      data[key] = [];
      omit(key);
    } else {
      accepted++;
      data[key] = list;
    }
  }
  if (Array.isArray(o.truncated) && o.truncated.every(k => typeof k === "string")) data.truncated = o.truncated;
  else {
    data.truncated = [...PATHLYNKS_WIDE_LISTS];
    omit("truncated");
  }
  const counts = o.assessments as Row | null | undefined;
  if (counts === null || (typeof counts === "object" && !Array.isArray(counts) &&
      Number.isSafeInteger(counts.completed) && Number.isSafeInteger(counts.total) &&
      (counts.completed as number) >= 0 && (counts.completed as number) <= (counts.total as number))) {
    data.assessments = counts;
    accepted++;
  } else {
    data.assessments = null;
    omit("assessments");
  }
  let progress = false;
  if (Object.hasOwn(o, "progress")) {
    try {
      // Validate the entire optional block before allowing it to change any fact.
      signedProgress(o.progress, (data.assessments as Row | null)?.completed);
      data.progress = o.progress;
      progress = true;
    } catch { report.dropped.push("progress"); }
  }
  // The site sends null both when nothing is started and when its count failed. It sends the progress block only when that count was read, so null
  // beside an accepted block means none started.
  if (progress && counts === null) data.assessments = { completed: 0, total: 0 };
  const facts = pathlynksOwnDataFacts(data, "pathlynks", true);
  const factKeys = {careerMatches:"career_matches", savedCareers:"saved_careers", compareList:"compare_list", chosenSubjects:"chosen_subjects"};
  for (const key of PATHLYNKS_WIDE_LISTS) {
    if ((data[key] as unknown[]).length && !facts.some(f => f.key === factKeys[key])) {
      report.dropped.push(key);
      accepted--;
    }
  }
  const shape: ProfileShape = progress ? "progress" : accepted ? "expanded" : "basic";
  return { facts, report, shape };
}

// Optional complete extension from the authenticated pre-production profile endpoint.
// Never accept free-form reports, evidence URLs, personal notes or arbitrary fields.
function signedProgress(raw: unknown, completed: unknown) {
  const fail = (): never => { throw new Error("partner profile: invalid progress"); };
  if (!raw || typeof raw !== "object" || Object.keys(raw).sort().join(",") !== "completedTitles,extracurriculars,learningStyle,nextStep") return fail();
  const r = raw as Row;
  const label = (x: unknown) => typeof x === "string" && /^[\p{L}\p{M}][\p{L}\p{M}\d &(),'’–-]{0,89}$/u.test(x) && (x.match(/\d/g)?.length ?? 0) <= 2 ? x.trim() : fail();
  function list(a: unknown) {
    if (!Array.isArray(a) || a.length > 10) return fail();
    const labels = a.map(label);
    if (new Set(labels.map(s=>s.toLowerCase())).size !== labels.length) return fail();
    return labels;
  }
  const titles = list(r.completedTitles);
  if (titles.length && titles.length !== completed) return fail();
  const style = r.learningStyle;
  if (style !== null && (typeof style !== "string" || !["Visual","Auditory","Reading/Writing","Kinesthetic","Multimodal"].includes(style) ||
      !titles.includes("Learning Style"))) return fail();
  return {titles, style, next:r.nextStep===null ? null : label(r.nextStep), activities:list(r.extracurriculars)};
}

// Keep the site's ordered prefix intact. Examples are optional, so drop them
// before cutting off a score or losing a whole category to the fact size cap.
function signedCareerMatches(input: unknown[], siteCut: boolean): string {
  const seen = new Set<string>(), titles: string[] = [], examples: string[] = [];
  for (const entry of input.slice(0, 10)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) break;
    const row = entry as Row;
    const name = pathlynksCategoryName(row.category);
    if (!name || seen.has(name.toLowerCase())) break;
    seen.add(name.toLowerCase());
    const fit = pathlynksCategoryFit(row.fit)?.text;
    const careers = Array.isArray(row.careers) ? row.careers.map(scalarText)
      .filter(v => v && !/[;:]/.test(v)).slice(0, 5).join(", ") : "";
    const score = fit ? "fit: " + fit : "";
    const details = [score, careers ? "careers: " + careers : ""].filter(Boolean).join(", ");
    titles.push(score ? name + " (" + score + ")" : name);
    examples.push(details ? name + " (" + details + ")" : name);
  }
  const room = FACT_MAX - 40; // same room for the two trailing notices as joinBounded
  const rows = examples.some(s => s.length > 300) || examples.join("; ").length > room ? titles : examples;
  while (rows.join("; ").length > room) rows.pop();
  // An empty legacy list can also mean the host read failed. Only a successful
  // native empty read is authoritative, so do not emit a synthetic empty fact.
  return joinBounded(rows, seen.size - rows.length, siteCut || seen.size < input.length);
}

// Leave room for the notice before the generic fact cap. Never emit part
// of a subject name as a real saved choice.
function subjectList(input: unknown[], siteCut: boolean): string {
  const suffix = ", more not shown";
  const names: string[] = [];
  let cut = siteCut;
  for (const item of input) {
    if (names.length === 20) { cut = true; break; }
    if (typeof item === "string" && Array.from(item.trim()).length > 300) {
      cut = true;
      continue;
    }
    const name = scalarText(item);
    if (!name) { cut = true; continue; }
    names.push(name);
  }
  if (names.join(", ").length > FACT_MAX) cut = true;
  while (cut && names.length && names.join(", ").length + suffix.length > FACT_MAX) names.pop();
  return names.length ? names.join(", ") + (cut ? suffix : "") : "";
}

function pathlynksOwnDataFacts(o: Row, source: "pathlynks" | "vidysea", ranked: boolean): { key: string; value: string; source: "pathlynks" | "vidysea" }[] {
  const isObj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
  for (const k of PATHLYNKS_WIDE_LISTS) if (!Array.isArray(o[k])) throw new Error("partner profile: bad shape");
  if (o.assessments !== null && !isObj(o.assessments)) throw new Error("partner profile: bad shape");
  if (!Array.isArray(o.truncated) || !o.truncated.every((t) => typeof t === "string")) throw new Error("partner profile: bad shape");
  const cut = new Set(o.truncated as string[]);
  const facts: { key: string; value: string; source: "pathlynks" | "vidysea" }[] = [];
  const add = (key: string, value: string) => { const v = value.trim().slice(0, FACT_MAX); if (v) facts.push({ key, value: v, source }); };
  const names = (k: (typeof PATHLYNKS_WIDE_LISTS)[number]) => (o[k] as unknown[]).map(scalarText).filter(Boolean);
  const bounded = (k: (typeof PATHLYNKS_WIDE_LISTS)[number], parts: string[]) => joinBounded(parts.slice(0, LIST_ITEMS_MAX), Math.max(0, parts.length - LIST_ITEMS_MAX), cut.has(k));
  const matches = ranked ? signedCareerMatches(o.careerMatches as unknown[], cut.has("careerMatches")) : bounded("careerMatches", rowsOf(o.careerMatches).map((r) => {
    const careers = Array.isArray(r.careers) ? r.careers.map(scalarText).filter(Boolean).slice(0, 5).join(", ") : "";
    const head = scalarText(r.category);
    const fit = scalarText(r.fit);
    const d = [fit ? `fit: ${fit}` : "", careers ? `careers: ${careers}` : ""].filter(Boolean).join(", ");
    return head && d ? `${head} (${d})` : head;
  }).filter(Boolean));
  add("career_matches", matches);
  add("saved_careers", bounded("savedCareers", names("savedCareers")));
  add("compare_list", bounded("compareList", names("compareList")));
  const a = o.assessments as Row | null;
  if (a && typeof a.completed === "number" && typeof a.total === "number" && Number.isInteger(a.completed) && Number.isInteger(a.total) && a.completed >= 0 && a.completed <= a.total && (a.total > 0 || !matches)) {
    // The site counts the assessments the student has started (latest attempt each), not the number assigned. Matches come from finished ones, so a
    // zero beside listed matches is not passed on.
    const open = a.total - a.completed;
    const done = `${a.completed} ${a.completed === 1 ? "assessment" : "assessments"} completed`;
    add("assessment_status", open === 0 ? done : `${done}, ${open} started and not finished`);
  }
  if (Object.hasOwn(o,"progress")) {
    const progress = signedProgress(o.progress, a?.completed);
    const status = facts.find(f=>f.key==="assessment_status");
    if (progress.titles.length && !status) throw new Error("partner profile: missing assessment status");
    if (status && progress.titles.length) status.value += "; " + progress.titles.join("; ");
    if (progress.style) add("assessment_learning_style",progress.style);
    if (progress.next) add("quest_next_step",progress.next);
    if (progress.activities.length) add("quest_extracurriculars",progress.activities.join("; "));
  }
  if (ranked) add("chosen_subjects", subjectList(o.chosenSubjects as unknown[], cut.has("chosenSubjects")));
  else {
    const subjects = names("chosenSubjects");
    if (subjects.length > 0) add("chosen_subjects", subjects.slice(0, 20).join(", ") + (cut.has("chosenSubjects") ? ", more not shown" : ""));
  }
  return facts;
}

export const PARTNER_PROFILE_SITES = [
  { tenantId: "pathlynks-preprod", urlEnv: "VC_PATHLYNKS_PREPROD_PROFILE_URL", audience: "pathlynks-preprod-profile", source: "pathlynks" as const, shape: "pathlynks" as const },
  { tenantId: "vidysea-dev", urlEnv: "VC_VIDYSEA_DEV_PROFILE_URL", audience: "vidysea-dev-profile", source: "vidysea" as const, shape: "vidysea" as const },
] as const;

/**
 * The readers this deployment has: one per test site whose url is set, all signed with VC_PROFILE_SIGNING_KEY.
 * Reviews A+B (owner-safe choice): a misconfigured site (url without key, bad key, non-https url) never boots silently with no reader (that would skip the
 * name read and fail open) and never stops the whole service (guest chat and the other sites keep working). That one tenant gets a reader that always
 * refuses, so its signed-in turns are 503 profile_unavailable with no text stored, and `onConfigError` reports why. A bad key with no url is reported too.
 */
export function partnerProfileReadersFromEnv(
  env: Record<string, string | undefined>,
  opts: { fetch?: typeof fetch; onConfigError?: (message: string) => void; onDrift?: (event: ProfileDrift) => void } = {},
): Map<string, PartnerProfileReader> {
  const out = new Map<string, PartnerProfileReader>();
  const pem = env[PROFILE_SIGNING_KEY_ENV];
  const report = (m: string) => { try { opts.onConfigError?.(m); } catch { /* an observer never breaks startup */ } };
  if (pem && !PARTNER_PROFILE_SITES.some((s) => env[s.urlEnv])) {
    try { profileSigningKey(pem); } catch (e) { report(e instanceof Error ? e.message : String(e)); }
  }
  for (const s of PARTNER_PROFILE_SITES) {
    const url = env[s.urlEnv];
    if (!url) continue;
    try {
      if (!pem) throw new PartnerConfigError(`${s.urlEnv} is set but ${PROFILE_SIGNING_KEY_ENV} is not`);
      out.set(s.tenantId, createPartnerProfileReader({ tenantId: s.tenantId, url, audience: s.audience, privateKeyPem: pem, source: s.source, shape: s.shape, ...(opts.fetch ? { fetch: opts.fetch } : {}), ...(opts.onDrift ? { onDrift: opts.onDrift } : {}) }));
    } catch (e) {
      report(`${s.tenantId}: ${e instanceof Error ? e.message : String(e)}`);
      out.set(s.tenantId, { tenantId: s.tenantId, facts: async () => { throw new Error("partner profile: misconfigured"); } });
    }
  }
  return out;
}
