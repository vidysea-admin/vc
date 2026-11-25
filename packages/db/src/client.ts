/**
 * The ONE shared DB helper (contract B12). Every write path in this package —
 * and every future package that needs `virtual_counsellor` — goes through
 * `getVcDb` / `connectFromEnv`. Nothing else in the repo may call the driver's
 * `client.db(` directly; packages/db/tests/db-scope.test.ts greps
 * packages/**, apps/** and mcp/** source (never tests) to prove it.
 *
 * B8: nothing in this file connects to a real server on import or on test —
 * `connectFromEnv` only calls `client.db(name)` (a synchronous, local call on
 * the driver's `MongoClient` object; it never talks to the network by itself).
 * Establishing a live socket ( `.connect()` ) is left to the caller — the live
 * init script (scripts/db-init.ts, NOT run by this unit) or the app itself.
 */
import { types as utilTypes } from "node:util";
import { MongoClient, type Db, type MongoClientOptions } from "mongodb";
import { FENCE_MARGIN_MS } from "./erasure.js";
import { assertTenantId, failClosed, tenantScopedDb } from "./tenant.js";

/** D-008/D-009: the engine's one database on the production Mongo server. */
export const VC_DB_NAME = "virtual_counsellor";

/**
 * T-014 / ISS-t-011-c3-rev-2: the client-LEVEL backstop timeout (mongodb@6 CSOT `timeoutMS`) for
 * any operation on this client that does NOT carry its own per-operation `timeoutMS` — most
 * notably the writes LangGraph's MongoDBSaver checkpointer makes on the scribe's behalf, which
 * erasure.ts's "Honest caveats" section says are "bounded by the graph's AbortSignal plus the
 * MongoClient's own timeoutMS where one is configured". Before this, `new MongoClient(url)` was
 * built with no options at all, so that backstop did not exist and the comment was aspirational,
 * not true. Capped at FENCE_MARGIN_MS (D-016): the fence is never released before
 * `createdAt + MINIMUM_FENCE_HOLD_MS` (= FENCED_WRITER_DEADLINE_MS + FENCE_MARGIN_MS), so a
 * client-level operation that respects this backstop always finishes — or is aborted server-side —
 * within the margin window past a fence-aware writer's own deadline.
 * Per-operation `timeoutMS` (e.g. WriterDeadline.op() in facts.ts/erasure.ts, and T-015's
 * ERASURE_PURGE_OP_TIMEOUT_MS in erasure.ts) always overrides this when one is passed explicitly;
 * this is only the floor for operations that pass none. T-015 / ISS-t-014-c0-2: an operator
 * override (MONGO_CLIENT_TIMEOUT_MS) is capped at this same FENCE_MARGIN_MS ceiling — see
 * resolveClientTimeoutMs below.
 */
export const DEFAULT_MONGO_CLIENT_TIMEOUT_MS = FENCE_MARGIN_MS;

/**
 * Reads the client-level timeout override from `env`. `MONGO_CLIENT_TIMEOUT_MS` is an ops/config
 * knob (how long an unguarded driver operation may run), never a secret — it is read the same way
 * MONGODB_URL is, straight from the process environment, no vault involved. Unset or blank falls
 * back to DEFAULT_MONGO_CLIENT_TIMEOUT_MS (unchanged by this rule).
 *
 * T-015 / ISS-t-014-c0-2: an override is REJECTED, not clamped, above FENCE_MARGIN_MS. Before this,
 * only the default respected the "at most FENCE_MARGIN_MS" cap (D-016) — an operator override had
 * no upper bound at all, and could silently defeat the exact liveness guarantee this client-level
 * backstop exists for (an unguarded operation, e.g. the scribe's LangGraph checkpointer, must
 * finish within the fence's own margin window; see erasure.ts's "Honest caveats"). Rejecting (over
 * clamping) is the chosen behaviour: a silent clamp would let an operator believe they had
 * configured e.g. 5 minutes of headroom while the real client still behaved as 30s — a worse trap
 * than a loud failure at startup, which is when connectFromEnv is called.
 */
/**
 * ISS-t-015-c0-4: a plain decimal integer only. `Number(raw)` alone silently accepts hex
 * ("0x1000" -> 4096), exponential notation ("1e5" -> 100000), a leading "+", and — because `Number`
 * trims — surrounding whitespace, none of which is the legible ms count an operator setting this
 * env var meant to type. The FENCE_MARGIN_MS cap below is never bypassed by any of these notations
 * (they all funnel through the same comparison), so this is config hygiene, not a safety gap on its
 * own — rejected anyway so a typo like "1e5" fails loudly at startup instead of quietly meaning
 * something other than what was typed.
 */
const STRICT_DECIMAL_INTEGER = /^[0-9]+$/;

function resolveClientTimeoutMs(env: Record<string, string | undefined>): number {
  const raw = env.MONGO_CLIENT_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_MONGO_CLIENT_TIMEOUT_MS;
  if (!STRICT_DECIMAL_INTEGER.test(raw)) {
    throw new Error(
      `connectFromEnv: MONGO_CLIENT_TIMEOUT_MS must be a plain decimal integer number of ms ` +
        `(no hex, exponents, fractions, signs or whitespace), got "${raw}"`,
    );
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`connectFromEnv: MONGO_CLIENT_TIMEOUT_MS must be a positive number of ms, got "${raw}"`);
  }
  if (parsed > FENCE_MARGIN_MS) {
    throw new Error(
      `connectFromEnv: MONGO_CLIENT_TIMEOUT_MS must be at most FENCE_MARGIN_MS (${FENCE_MARGIN_MS}ms, D-016) — ` +
        `got ${parsed}ms. A larger client-level backstop would let an unguarded operation outlive the erasure ` +
        `fence's own margin window (ISS-t-014-c0-2).`,
    );
  }
  return parsed;
}

/**
 * Returns the `virtual_counsellor` database from `client`, or throws for any
 * other name. `name` defaults to VC_DB_NAME so a caller cannot accidentally
 * open a different database just by omitting the argument; a caller that
 * explicitly passes a different name still gets refused.
 */
export function getVcDb(client: MongoClient, name: string = VC_DB_NAME): Db {
  if (name !== VC_DB_NAME) {
    throw new Error(
      `getVcDb: refusing database "${name}" — this engine is only allowed to use "${VC_DB_NAME}" ` +
        `on this Mongo server (contract B12, qa/gates/mongo-host.md). Every other database, ` +
        `including "pathlynks" and "global_university_db", is off-limits for both reads and writes.`,
    );
  }
  return client.db(name);
}

/**
 * wire-fix-1 (D-134, contract B12, qa/gates/mongo-host.md): the ONE read-only opener for a database that is NOT `virtual_counsellor`.
 * The allow-list holds exactly one name, the Career Quest database. Everything else on the server (`pathlynks`, `global_university_db`, `admin`, ...) is
 * refused before the driver's `.db(` is reached, and `virtual_counsellor` is deliberately NOT on it (that database has its own full-CRUD path, `getVcDb`).
 */
export const READ_ONLY_DB_ALLOW_LIST: readonly string[] = Object.freeze(["pathlynks_journey"]);
/** Every read through the read-only handle goes to a secondary when one is available, so production primaries carry no student-facing read load. */
export const READ_ONLY_READ_PREFERENCE = "secondaryPreferred";

export interface ReadOnlyCursor {
  toArray(): Promise<Record<string, unknown>[]>;
}
/** Exactly three methods; no write, index, drop, rename, watch or single-document method exists on this type or on the object. */
export interface ReadOnlyCollection {
  find(filter: Record<string, unknown>, options?: Record<string, unknown>): ReadOnlyCursor;
  aggregate(pipeline: Record<string, unknown>[], options?: Record<string, unknown>): ReadOnlyCursor;
  countDocuments(filter: Record<string, unknown>, options?: Record<string, unknown>): Promise<number>;
}
export interface ReadOnlyDb {
  collection(name: string): ReadOnlyCollection;
}

const PLAIN_COLLECTION_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const WRITE_STAGE = /^\$(out|merge)$/;
/** The only caller options each read-only facade method forwards (tf-fix-2). */
const FIND_OPTIONS: readonly string[] = ["maxTimeMS", "projection", "sort", "limit", "skip", "hint"];
const AGGREGATE_OPTIONS: readonly string[] = ["maxTimeMS", "allowDiskUse"];
const COUNT_OPTIONS: readonly string[] = ["maxTimeMS", "limit", "skip"];

/** What a read-only facade variant may differ in; everything else (forced read preference, option allow-list, narrowed cursor, frozen objects) is shared. */
interface ReadOnlyFacadeSpec {
  /** Prefix of every refusal message. */
  label: string;
  /** Decides whether a collection name may be opened (called with the raw, unchecked argument). */
  collectionAllowed(coll: unknown): boolean;
  /** Whether the collection object exposes `aggregate` (the KB opener never does: a `$lookup` / `$unionWith` stage could read outside its collection list). */
  aggregate: boolean;
  /** Whether a filter, and the projection / sort / hint options, must be plain data free of server-side JavaScript operators (`$where`, `$function`, `$accumulator`); also requires finite numbers for maxTimeMS / limit / skip. */
  screenFilter: boolean;
}

/**
 * Keys refused at any depth of a KB filter, projection, sort or hint: the operators that run JavaScript on the server, and `_bsontype`
 * (the BSON serializer turns a plain object with an own string `_bsontype` into that BSON type, e.g. `{ _bsontype: "Code" }` into a JavaScript code value).
 */
const SERVER_SIDE_JS_KEY = /^(\$(where|function|accumulator)|_bsontype)$/;

/** KB handle screen bounds: nesting depth, and TOTAL values visited (a DAG of shared references would otherwise be walked as a tree, 2^depth nodes). */
const SCREEN_MAX_DEPTH = 32;
const SCREEN_MAX_NODES = 10000;
/** The KB handle's only option values that must be plain data (everything else it forwards is a finite number). */
const KB_PLAIN_DATA_OPTIONS: readonly string[] = ["projection", "sort", "hint"];
/** The KB handle also accepts a per-operation `timeoutMS` (see `openKbReadOnlyDb`). */
const KB_FIND_OPTIONS: readonly string[] = [...FIND_OPTIONS, "timeoutMS"];
const KB_COUNT_OPTIONS: readonly string[] = [...COUNT_OPTIONS, "timeoutMS"];
/** Smallest legal value of each numeric KB option; every one must also be a safe integer (so no 0 = unbounded, no fraction, no 1e300). */
const KB_INT_OPTION_MIN: Readonly<Record<string, number>> = { maxTimeMS: 1, limit: 1, skip: 0, timeoutMS: 1 };

/**
 * True only when `root` is plain data: objects whose prototype is Object.prototype or null, arrays (exact Array, dense, no extra properties), strings, finite numbers, booleans
 * and null, every own property an enumerable string-keyed DATA property (no accessor, no symbol key, no Proxy), no key naming `$where` / `$function` / `$accumulator`, depth at most
 * SCREEN_MAX_DEPTH and at most SCREEN_MAX_NODES values visited in total. Anything the BSON serializer would treat specially (toBSON, Map, Date, RegExp, class instances, typed arrays,
 * functions) is therefore refused, and no getter is ever invoked. Own keys only are read; a key inherited from a prototype cannot exist because the prototype must be the plain one.
 */
function isCleanPlainData(root: unknown): boolean {
  let nodes = 0;
  const walk = (v: unknown, depth: number): boolean => {
    if (++nodes > SCREEN_MAX_NODES) return false;
    if (v === null) return true;
    switch (typeof v) {
      case "string":
      case "boolean":
        return true;
      case "number":
        return Number.isFinite(v);
      case "object":
        break;
      default:
        return false;
    }
    if (depth > SCREEN_MAX_DEPTH || utilTypes.isProxy(v)) return false;
    const proto = Object.getPrototypeOf(v) as unknown;
    if (Array.isArray(v)) {
      if (proto !== Array.prototype || v.length > SCREEN_MAX_NODES - nodes) return false;
      if (Reflect.ownKeys(v).length !== v.length + 1) return false; // every index plus "length", nothing else
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        if (d === undefined || !("value" in d) || !d.enumerable || !walk(d.value, depth + 1)) return false;
      }
      return true;
    }
    if (proto !== Object.prototype && proto !== null) return false;
    const keys = Reflect.ownKeys(v as object);
    if (keys.length > SCREEN_MAX_NODES - nodes) return false;
    for (const key of keys) {
      if (typeof key !== "string" || SERVER_SIDE_JS_KEY.test(key)) return false;
      const d = Object.getOwnPropertyDescriptor(v, key);
      if (d === undefined || !("value" in d) || !d.enumerable || !walk(d.value, depth + 1)) return false;
    }
    return true;
  };
  return walk(root, 0);
}

/** Walks every nested own key (bounded in depth; too deep counts as a hit) looking for a key that matches `pattern`. */
function containsKey(v: unknown, pattern: RegExp, depth = 0): boolean {
  if (v === null || typeof v !== "object") return false;
  if (depth > 32) return true;
  if (Array.isArray(v)) return v.some((x) => containsKey(x, pattern, depth + 1));
  return Object.keys(v).some((k) => pattern.test(k) || containsKey((v as Record<string, unknown>)[k], pattern, depth + 1));
}

/**
 * The ONE internal read-only facade builder shared by `openReadOnlyDb` and `openKbReadOnlyDb`. The caller has already checked the database name;
 * this calls the driver's `.db(name)` (the only `.db(` for these openers), then `collection(name)` returns a frozen object whose methods are forced to
 * `readPreference: secondaryPreferred` with only the allow-listed caller options passed through.
 */
function buildReadOnlyDb(client: MongoClient, name: string, spec: ReadOnlyFacadeSpec, collections?: readonly string[]): ReadOnlyDb {
  const db = client.db(name);
  // tf-fix-2: caller options are ALLOW-LISTED per method (own keys of a plain object only); anything else (out, merge, writeConcern, bypassDocumentValidation, session, ...) is dropped
  // before the driver, because e.g. AggregateOptions.out makes the driver append a $out stage. readPreference is always forced.
  const force = (allowed: readonly string[], options?: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    if (options !== null && typeof options === "object" && !Array.isArray(options)) {
      for (const key of allowed) {
        if (!Object.prototype.hasOwnProperty.call(options, key)) continue;
        if (!spec.screenFilter) {
          if (options[key] !== undefined) out[key] = options[key];
          continue;
        }
        // KB handle: read the value ONCE (a getter cannot show the screen one thing and the driver another), then require plain data (projection / sort / hint) or a safe integer in range (maxTimeMS / limit / skip / timeoutMS).
        const value = options[key];
        if (value === undefined) continue;
        const ok = KB_PLAIN_DATA_OPTIONS.includes(key)
          ? isCleanPlainData(value)
          : typeof value === "number" && Number.isSafeInteger(value) && value >= (KB_INT_OPTION_MIN[key] ?? 1);
        if (!ok) {
          throw new Error(`${spec.label}: refusing an option that is not plain data, holds a server-side JavaScript operator ($where / $function / $accumulator) or a _bsontype key, or is not a safe integer in range`);
        }
        out[key] = value;
      }
    }
    if (spec.screenFilter) {
      // A read with no time bound must not leave this handle; the driver's per-operation timeout carries the caller's maxTimeMS (the client-level timeoutMS would otherwise overwrite it).
      if (out.timeoutMS === undefined && out.maxTimeMS !== undefined) out.timeoutMS = out.maxTimeMS;
      if (out.timeoutMS === undefined) throw new Error(`${spec.label}: refusing a read with no time bound (maxTimeMS or timeoutMS is required)`);
    }
    out.readPreference = READ_ONLY_READ_PREFERENCE;
    return out;
  };
  // A write stage can hide in a sub-pipeline ($facet, $lookup, $unionWith), so the screen walks every nested own key, bounded in depth.
  const hasWriteStage = (v: unknown): boolean => containsKey(v, WRITE_STAGE);
  const checkFilter = (filter: unknown): void => {
    if (!spec.screenFilter) return;
    if (filter === null || typeof filter !== "object" || Array.isArray(filter) || !isCleanPlainData(filter)) {
      throw new Error(`${spec.label}: refusing a filter that is not a plain object or that holds a server-side JavaScript operator ($where / $function / $accumulator) or a _bsontype key`);
    }
  };
  const narrow = (cursor: { toArray(): Promise<Record<string, unknown>[]> }): ReadOnlyCursor => Object.freeze({ toArray: () => cursor.toArray() });
  const handle: ReadOnlyDb = {
    collection(coll: string): ReadOnlyCollection {
      if (typeof coll !== "string" || !spec.collectionAllowed(coll) || (collections !== undefined && !collections.includes(coll))) {
        throw new Error(`${spec.label}: refusing collection ${JSON.stringify(typeof coll === "string" ? coll.slice(0, 64) : typeof coll)} in "${name}"`);
      }
      const c = db.collection(coll);
      const facade: Partial<ReadOnlyCollection> = {
        find: (filter, options) => {
          checkFilter(filter);
          return narrow(c.find(filter as never, force(spec.screenFilter ? KB_FIND_OPTIONS : FIND_OPTIONS, options) as never) as never);
        },
        countDocuments: (filter, options) => {
          checkFilter(filter);
          return c.countDocuments(filter as never, force(spec.screenFilter ? KB_COUNT_OPTIONS : COUNT_OPTIONS, options) as never);
        },
      };
      if (spec.aggregate) {
        facade.aggregate = (pipeline, options) => {
          if (!Array.isArray(pipeline)) throw new Error(`${spec.label}: aggregate needs a pipeline array`);
          for (const stage of pipeline) {
            if (stage === null || typeof stage !== "object" || hasWriteStage(stage)) throw new Error(`${spec.label}: refusing a write stage ($out / $merge) in a read-only aggregate`);
          }
          return narrow(c.aggregate(pipeline as never, force(AGGREGATE_OPTIONS, options) as never) as never);
        };
      }
      return Object.freeze(facade) as ReadOnlyCollection;
    },
  };
  return Object.freeze(handle);
}

/**
 * Opens an allow-listed database as a read-only facade: `collection(name)` returns a frozen object with only find / aggregate / countDocuments, each forced to
 * `readPreference: secondaryPreferred` (only the allow-listed caller options pass through: find maxTimeMS/projection/sort/limit/skip/hint, aggregate maxTimeMS/allowDiskUse, countDocuments maxTimeMS/limit/skip; its readPreference is overridden). A cursor is
 * narrowed to `toArray`. `$out` and `$merge` stages are refused before the driver. `collections` (optional) narrows further to the source's allow-list.
 * No connection is made here (`client.db(name)` is a local call, contract B8).
 */
export function openReadOnlyDb(client: MongoClient, name: string, collections?: readonly string[]): ReadOnlyDb {
  if (typeof name !== "string" || !READ_ONLY_DB_ALLOW_LIST.includes(name)) {
    throw new Error(
      `openReadOnlyDb: refusing database ${JSON.stringify(typeof name === "string" ? name.slice(0, 64) : typeof name)} — the read-only opener serves only ` +
        `${READ_ONLY_DB_ALLOW_LIST.join(", ")} (contract B12, qa/gates/mongo-host.md). Every other database is off-limits.`,
    );
  }
  return buildReadOnlyDb(client, name, { label: "openReadOnlyDb", collectionAllowed: (coll) => PLAIN_COLLECTION_NAME.test(coll as string), aggregate: true, screenFilter: false }, collections);
}

/**
 * kb-direct-read (D-153 item 2, D-155): the knowledge base's own database, read-only. It is deliberately NOT on READ_ONLY_DB_ALLOW_LIST (apps/api trusts that list for Pathlynks sources).
 * Per the knowledge base's read contract for VC (section 8), only these four collections may be read; every other one (`api_keys`, `claims`, `usage_events`, every `whatsapp_*`, ...) is unreachable.
 */
export const KB_DB_NAME = "lkb_prod";
export const KB_READ_ONLY_COLLECTIONS: readonly string[] = Object.freeze(["turns", "sessions", "sources", "transcript_reviews"]);

/** The KB collection object: `find` and `countDocuments` ONLY (no `aggregate`: a `$lookup` / `$unionWith` stage could read a collection outside the four). */
export interface KbReadOnlyCollection {
  find(filter: Record<string, unknown>, options?: Record<string, unknown>): ReadOnlyCursor;
  countDocuments(filter: Record<string, unknown>, options?: Record<string, unknown>): Promise<number>;
}
export interface KbReadOnlyDb {
  collection(name: string): KbReadOnlyCollection;
}

/**
 * Opens `lkb_prod` as a read-only facade. Any other database name is refused before the driver's `.db(` is reached (the refusal names no caller-supplied value). Same protections as
 * `openReadOnlyDb` (forced secondaryPreferred, allow-listed caller options, toArray-only cursor), plus: exactly the four KB collections, no `aggregate`, and a filter holding `$where`,
 * `$function` or `$accumulator` at any depth is refused before the driver, and so is anything that is not plain data (toBSON objects, Map, Date, RegExp, class instances, inherited or accessor or symbol keys, functions, Proxies)
 * in the filter, projection, sort or hint, and a `_bsontype` key at any depth there; the screen visits at most 10000 values. maxTimeMS (>= 1), limit (>= 1), skip (>= 0) and timeoutMS (>= 1) must be safe integers.
 * The driver overwrites a command's maxTimeMS with the time left on the client-level timeoutMS when one is set (`connectFromEnv` sets one), so a caller's maxTimeMS alone is not a real bound: this handle therefore also sends a
 * per-operation `timeoutMS` (an explicit one unchanged, otherwise equal to the caller's maxTimeMS) and refuses a read that carries neither. Unknown caller options are dropped silently, as in `openReadOnlyDb`.
 */
export function openKbReadOnlyDb(client: MongoClient, name: string = KB_DB_NAME): KbReadOnlyDb {
  if (name !== KB_DB_NAME) {
    throw new Error(
      `openKbReadOnlyDb: refusing database — the knowledge-base opener serves only "${KB_DB_NAME}" (D-153, contract B12, qa/gates/mongo-host.md). Every other database is off-limits.`,
    );
  }
  return buildReadOnlyDb(client, name, { label: "openKbReadOnlyDb", collectionAllowed: (coll) => KB_READ_ONLY_COLLECTIONS.includes(coll as string), aggregate: false, screenFilter: true }) as unknown as KbReadOnlyDb;
}

/** The Career Quest database (`pathlynks_journey`), read-only; pass the source's collection list to narrow it further. */
export function openPathlynksJourney(client: MongoClient, collections?: readonly string[]): ReadOnlyDb {
  return openReadOnlyDb(client, "pathlynks_journey", collections);
}

export type MongoClientFactory = (url: string, options?: MongoClientOptions) => MongoClient;

const defaultClientFactory: MongoClientFactory = (url, options) => new MongoClient(url, options);

/**
 * Reads MONGODB_URL from `env` (throws if missing — B11: keys only come from
 * `.env`/the process environment, never hardcoded) and returns a client + the
 * `virtual_counsellor` database, via getVcDb. The URI's own default database
 * (e.g. the `/otherdb` in `mongodb://h:1/otherdb`) is never consulted — the
 * database name always comes from VC_DB_NAME, passed explicitly to getVcDb.
 *
 * `clientFactory` defaults to `new MongoClient(url, options)`, which itself
 * performs no I/O (the mongodb driver only connects on `.connect()` or a first
 * command). Tests inject a fake factory so this function is exercised with
 * zero network activity (contract B8). `options` always carries `timeoutMS`
 * (ISS-t-011-c3-rev-2, resolveClientTimeoutMs): every real client this
 * function builds has the driver-level backstop, whether or not the caller
 * ever passes a factory.
 */
export function connectFromEnv(
  env: Record<string, string | undefined>,
  clientFactory: MongoClientFactory = defaultClientFactory,
): { client: MongoClient; db: Db } {
  const url = env.MONGODB_URL;
  if (!url) {
    throw new Error("connectFromEnv: MONGODB_URL is not set (see .env.example, contract B11)");
  }
  const timeoutMS = resolveClientTimeoutMs(env);
  const client = clientFactory(url, { timeoutMS });
  const db = getVcDb(client, VC_DB_NAME);
  return { client, db };
}

/**
 * B12 gate: `dropDatabase` on `virtual_counsellor` is the one destructive
 * operation this engine still needs a human gate for (D-009). This package
 * deliberately exposes NO function that calls `db.dropDatabase()` anywhere —
 * the gate is "the capability does not exist in this package", not a runtime
 * check to bypass. Everything else inside `virtual_counsellor` (insert, find,
 * update, delete, bulk ops, creating/dropping the engine's own collections
 * and indexes) is ordinary CRUD via the typed accessors in collections.ts.
 */
export const DROP_DATABASE_GATE_NOTE =
  "dropDatabase on virtual_counsellor is gated by omission: no function in @vc/db calls it (D-009).";

/**
 * T-025: the MongoClient-shaped facade for a tenant (LangGraph's checkpoint saver opens its
 * database from the client itself): its database accessor returns the tenant-scoped
 * `virtual_counsellor` Db (via getVcDb, so any other database name is refused, B12), and
 * appendMetadata is forwarded (no I/O). Every other client member throws: this facade can not
 * connect, close, open sessions or run admin commands.
 */
export function tenantScopedClient(client: MongoClient, tenantId: string): MongoClient {
  const t = assertTenantId(tenantId);
  const facade = {
    db(name?: string) {
      return tenantScopedDb(getVcDb(client, name ?? VC_DB_NAME), t);
    },
    appendMetadata(metadata: unknown) {
      // Called ON the client (the real driver method reads its own `this`).
      (client as unknown as { appendMetadata(m: unknown): void }).appendMetadata(metadata);
    },
  };
  return failClosed(facade, "client") as unknown as MongoClient;
}
