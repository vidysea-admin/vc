/**
 * T-025 (contract B21, D-021): the VC HTTP API. Offline (B8): the in-process @vc/db fake behind the
 * PRODUCTION tenant wiring (createTenantWiring: tenantScopedDb + the real LangGraph Mongo saver over
 * tenantScopedClient), a MockProvider, and JWTs signed here with locally generated keys. Synthetic
 * data only (B13). Assertions read the RAW fake collections (B14: outcome, not construction).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { SignJWT, type JWTPayload } from "jose";
import { COLLECTION_NAMES, ERASURE_PENDING_TTL_MS, VC_DB_NAME, erasureFenceKey, getVcDb, guestClaimedBy, guestLogOnlyDb, studentKeyOf, tenantScopedDb } from "@vc/db";
import { createFakeMongoClient, INDEX_PLAN, TEST_ERASURE_CONFIG, type FakeDb } from "@vc/db/testing";
import { AiUnavailableError, MockProvider, ProviderAuthorizationRefusedError, type MockResponse } from "@vc/providers";
import { InMemoryWebhookEmitGapLedger, InMemoryWebhookOutbox, runLiveCards, type KnowledgeAsker, type WebhookEmitGapLedger, type WebhookEvent, type WebhookOutbox } from "@vc/engine";
import { createJwtVerifier, jwtConfigFromEnv } from "../src/auth.js";
import { API_ROUTES, createApiHandler, createApiServer, createTenantWiring, type ApiDeps, type ApiLogLine, type ApiRequest } from "../src/server.js";
import { OPENAPI_DOCUMENT } from "../src/openapi.js";
import { startApi } from "../src/index.js";
import { CHAIN_ENV } from "./anonymous-fixtures.js";

const SKILLS_DIR = fileURLToPath(new URL("../../../skills", import.meta.url));
const ISSUER = "https://issuer.synthetic.test";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const verifier = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: ISSUER, VC_JWT_PUBLIC_KEY: PEM }));

const STUDENT = "student-synthetic-1";
const SESSION = "session-synthetic-1";
const ALL_COLLECTIONS = Object.values(COLLECTION_NAMES);

type AnyDoc = Record<string, unknown>;

async function token(
  claims: Record<string, unknown>,
  opts: { key?: Parameters<SignJWT["sign"]>[0]; alg?: string; iss?: string; exp?: number } = {},
): Promise<string> {
  return new SignJWT(claims as JWTPayload)
    .setProtectedHeader({ alg: opts.alg ?? "RS256" })
    .setIssuer(opts.iss ?? ISSUER)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? Math.floor(Date.now() / 1000) + 300)
    .sign(opts.key ?? keys.privateKey);
}

const as = (tenant: string, counsellorId: string, role: "counsellor" | "admin" | "approver") => token({ tenant, counsellorId, role });

function mockProvider(): MockProvider {
  const cite = (key: string, value: unknown, quote: string, turnId: string) => ({
    key,
    value,
    source: { type: "transcript", quote, turnId },
    confidence: 0.85,
    purposeTags: ["profile_synthesis"],
    sensitivity: "low",
  });
  return new MockProvider({
    responses: {
      "fact-extraction": {
        facts: [
          cite("targetCountry", "Canada", "study computer science in Canada", "t1"),
          cite("budget_inr_per_year", 2000000, "around 20 lakh rupees a year", "t3"),
        ],
      },
      "session-summary": { summary: "Student wants computer science in Canada; budget around 20 lakh a year." },
    },
  });
}

const START_BODY = {
  sessionEndedAt: "2026-09-25T10:00:00.000Z",
  turns: [
    { turnId: "t1", speaker: "student", lang: "en", text: "I want to study computer science in Canada.", translatedText: "I want to study computer science in Canada.", ts: 1 },
    { turnId: "t2", speaker: "counsellor", lang: "en", text: "What budget does your family have in mind?", translatedText: "What budget does your family have in mind?", ts: 2 },
    { turnId: "t3", speaker: "student", lang: "en", text: "We can manage around 20 lakh rupees a year.", translatedText: "We can manage around 20 lakh rupees a year.", ts: 3 },
  ],
};

interface World {
  handler: ReturnType<typeof createApiHandler>;
  fakeDb: FakeDb;
  /** The raw (unscoped) Db the handler's tenant wiring wraps. */
  rawDb: ReturnType<typeof getVcDb>;
  calls: { db: string[]; graph: string[] };
  logs: ApiLogLine[];
}

function world(overrides: Partial<ApiDeps> = {}): World {
  const fake = createFakeMongoClient();
  const db = getVcDb(fake.client);
  const fakeDb = fake.dbFor(VC_DB_NAME);
  for (const spec of INDEX_PLAN) {
    if (!spec.unique) continue;
    fakeDb.collection<{ _id: string }>(spec.collection).declareUniqueIndex(Object.keys(spec.keys), {
      partialFilterExpression: spec.partialFilterExpression,
    });
  }
  const wiring = createTenantWiring({ client: fake.client, db, provider: mockProvider(), skillsDir: SKILLS_DIR });
  const calls = { db: [] as string[], graph: [] as string[] };
  const logs: ApiLogLine[] = [];
  const handler = createApiHandler({
    verifier,
    dbForTenant: (t) => {
      calls.db.push(t);
      return wiring.dbForTenant(t);
    },
    graphForTenant: (t) => {
      calls.graph.push(t);
      return wiring.graphForTenant(t);
    },
    log: (l) => logs.push(l),
    // T-029: a synthetic approver-workflow config (synthetic key and address, autoDelete false).
    erasureConfig: () => TEST_ERASURE_CONFIG,
    ...overrides,
  });
  return { handler, fakeDb, rawDb: db, calls, logs };
}

async function call(w: World, method: string, url: string, opts: { token?: string; body?: unknown; auth?: string } = {}) {
  const headers: ApiRequest["headers"] = {};
  if (opts.auth !== undefined) headers.authorization = opts.auth;
  else if (opts.token !== undefined) headers.authorization = `Bearer ${opts.token}`;
  const res = await w.handler({
    method,
    url,
    headers,
    readBody: async () => (opts.body === undefined ? "" : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)),
  });
  return { ...res, json: JSON.parse(res.body) as AnyDoc };
}

function rawAll(fakeDb: FakeDb): Record<string, AnyDoc[]> {
  const out: Record<string, AnyDoc[]> = {};
  for (const name of ALL_COLLECTIONS) {
    out[name] = fakeDb
      .collection<{ _id: string }>(name)
      .all()
      .map((d) => JSON.parse(JSON.stringify(d)) as AnyDoc)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  return out;
}

function docCount(fakeDb: FakeDb): number {
  return Object.values(rawAll(fakeDb)).reduce((n, docs) => n + docs.length, 0);
}

/** Seeds consent through the tenant-scoped Db (so it is stamped like any other document). */
async function seedConsent(w: World, tenant: string, studentId = STUDENT): Promise<void> {
  await tenantScopedDb(w.fakeDb as unknown as Parameters<typeof tenantScopedDb>[0], tenant)
    .collection(COLLECTION_NAMES.consents)
    .insertOne({
      _id: `consent-${studentId}`,
      studentId,
      guardianConsent: true,
      purposes: ["profile_synthesis", "counselling_session"],
      recordedAt: "2026-09-01T00:00:00.000Z",
      minor: true,
    } as never);
}

/** Tenant A runs a whole scribe: start -> approval pending. */
async function scribeToApproval(w: World, tenant = "tenant-a"): Promise<void> {
  await seedConsent(w, tenant);
  const res = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, {
    token: await as(tenant, "counsellor-1", "counsellor"),
    body: START_BODY,
  });
  assert.equal(res.status, 200, res.body);
  assert.equal(res.json.kind, "awaiting_approval", res.body);
}

function concrete(path: string): string {
  return path
    .replace("{studentId}", STUDENT)
    .replace("{sessionId}", SESSION)
    .replace("{requestId}", "0123456789abcdef01234567");
}

// ---------------------------------------------------------------------------
// 401: every failure identical, nothing read or written
// ---------------------------------------------------------------------------

test("T-025 api: every auth failure on every protected route is the same 401, and no Db or graph is touched", async () => {
  const w = world();
  await scribeToApproval(w);
  w.calls.db.length = 0;
  w.calls.graph.length = 0;
  const before = rawAll(w.fakeDb);
  const now = Math.floor(Date.now() / 1000);
  const bad: [string, { auth?: string; token?: string }][] = [
    ["no header", {}],
    ["Basic", { auth: "Basic dXNlcjpwYXNz" }],
    ["bearer, empty", { auth: "Bearer " }],
    ["garbage", { token: "not.a.jwt" }],
    ["expired", { token: await token({ tenant: "tenant-a", counsellorId: "c1", role: "admin" }, { exp: now - 3600 }) }],
    ["wrong issuer", { token: await token({ tenant: "tenant-a", counsellorId: "c1", role: "admin" }, { iss: "https://evil.test" }) }],
    ["wrong key", { token: await token({ tenant: "tenant-a", counsellorId: "c1", role: "admin" }, { key: otherKeys.privateKey }) }],
    [
      "alg confusion",
      { token: await token({ tenant: "tenant-a", counsellorId: "c1", role: "admin" }, { key: new TextEncoder().encode(PEM), alg: "HS256" }) },
    ],
    ["bad tenant claim", { token: await token({ tenant: "tenant:a", counsellorId: "c1", role: "admin" }) }],
    ["no role", { token: await token({ tenant: "tenant-a", counsellorId: "c1" }) }],
  ];
  const protectedRoutes = API_ROUTES.filter((r) => r.roles !== "public");
  assert.equal(protectedRoutes.length, 22, "T-025's 10 routes + T-029's reconfirm, approve and reject + T-010 added pre-brief, live cards and card feedback + T-050 the feedback read + 5 handover counsellor routes (28 Dec)");
  let first: { body: string; headers: Record<string, string> } | undefined;
  for (const route of protectedRoutes) {
    for (const [label, cred] of bad) {
      const res = await call(w, route.method, concrete(route.path), { ...cred, body: route.body ? { action: "approve", reason: "student_request" } : undefined });
      assert.equal(res.status, 401, `${route.id} / ${label}`);
      first ??= { body: res.body, headers: res.headers };
      assert.equal(res.body, first.body, `${route.id} / ${label}: identical body`);
      assert.deepEqual(res.headers, first.headers, `${route.id} / ${label}: identical headers`);
    }
  }
  assert.equal(first!.body, '{"error":"unauthorized"}');
  assert.equal(first!.headers["www-authenticate"], 'Bearer realm="vc-api"');
  assert.deepEqual(w.calls, { db: [], graph: [] }, "no Db and no graph was requested for any 401");
  assert.deepEqual(rawAll(w.fakeDb), before, "no document changed");
});

test("T-025 api: a role outside a route's roles is 403 before any Db access; unknown paths 404; wrong method 405 + Allow", async () => {
  const w = world();
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  for (const route of API_ROUTES.filter((r) => Array.isArray(r.roles) && !r.roles.includes("counsellor"))) {
    const res = await call(w, route.method, concrete(route.path), { token: counsellor });
    assert.equal(res.status, 403, route.id);
    assert.deepEqual(res.json, { error: "forbidden" });
  }
  // T-029: the approver role reaches ONLY approve / reject; counsellor and admin never reach those.
  const approver = await as("tenant-a", "approver-1", "approver");
  const admin = await as("tenant-a", "admin-1", "admin");
  for (const route of API_ROUTES.filter((r) => Array.isArray(r.roles) && !r.roles.includes("approver"))) {
    const res = await call(w, route.method, concrete(route.path), { token: approver });
    assert.equal(res.status, 403, `approver on ${route.id}`);
  }
  for (const id of ["approveErasure", "rejectErasure"]) {
    const route = API_ROUTES.find((r) => r.id === id)!;
    assert.deepEqual(route.roles, ["approver"], id);
    assert.equal((await call(w, route.method, concrete(route.path), { token: admin })).status, 403, `admin on ${id}`);
  }
  assert.deepEqual(w.calls, { db: [], graph: [] });
  assert.equal((await call(w, "GET", "/v1/nothing", { token: counsellor })).status, 404);
  assert.equal((await call(w, "GET", `/v1/students/${STUDENT}/profile/`, { token: counsellor })).status, 404, "a trailing slash is not the route");
  const wrong = await call(w, "DELETE", `/v1/students/${STUDENT}/sessions/${SESSION}/approval`, { token: counsellor });
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.allow, "GET, POST");
});

test("T-025 api: bad ids, bad JSON and bad bodies are 400 before any Db access, with issue paths but no values", async () => {
  const w = world();
  const admin = await as("tenant-a", "admin-1", "admin");
  const cases: [string, string, unknown][] = [
    ["GET", "/v1/students/-bad/export", undefined],
    ["GET", "/v1/students/a%2Fb/export", undefined],
    ["GET", `/v1/students/${"x".repeat(129)}/export`, undefined],
    ["POST", "/v1/erasure-requests/not-an-object-id/confirm", undefined],
    ["GET", `/v1/students/${STUDENT}/profile`, undefined],
    ["GET", `/v1/students/${STUDENT}/profile?purpose=Bad-Purpose`, undefined],
    ["POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, "{not json"],
    ["POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, { ...START_BODY, studentId: "someone-else" }],
    ["POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, { ...START_BODY, turns: [] }],
    ["POST", `/v1/students/${STUDENT}/sessions/${SESSION}/approval`, { action: "delete-everything" }],
    ["POST", `/v1/students/${STUDENT}/erasure-requests`, { reason: "because SECRET-VALUE" }],
  ];
  for (const [method, url, body] of cases) {
    const res = await call(w, method, url, { token: admin, body });
    assert.equal(res.status, 400, `${method} ${url}: ${res.body}`);
    assert.doesNotMatch(res.body, /SECRET-VALUE|someone-else/);
  }
  assert.equal(docCount(w.fakeDb), 0, "nothing was written");
  assert.deepEqual(w.calls.graph, []);
});

// ---------------------------------------------------------------------------
// The scribe flow over the tenant-scoped wiring
// ---------------------------------------------------------------------------

test("T-025 api: scribe start -> approval diff -> approve -> profile, with every stored document stamped with the token's tenant", async () => {
  const w = world();
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;

  const pending = await call(w, "GET", `${base}/approval`, { token: counsellor });
  assert.equal(pending.status, 200);
  assert.equal(pending.json.kind, "awaiting_approval");
  const request = pending.json.request as { facts: { key: string }[] };
  assert.deepEqual(request.facts.map((f) => f.key).sort(), ["budget_inr_per_year", "targetCountry"]);

  const transcript = await call(w, "GET", `${base}/transcript`, { token: counsellor });
  assert.equal(transcript.status, 200);
  assert.equal((transcript.json.turns as unknown[]).length, 3);

  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");

  const again = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "reject" } });
  assert.equal(again.status, 200);
  assert.equal(again.json.kind, "already_resolved", "a second decision is not applied");

  const profile = await call(w, "GET", `/v1/students/${STUDENT}/profile?purpose=profile_synthesis`, { token: counsellor });
  assert.equal(profile.status, 200, profile.body);
  assert.deepEqual((profile.json.facts as { key: string }[]).map((f) => f.key), ["budget_inr_per_year", "targetCountry"]);

  const resumed = await call(w, "POST", `${base}/scribe/resume`, { token: counsellor });
  assert.equal(resumed.status, 200);

  // Outcome: every raw document the flow wrote carries tenantId "tenant-a", checkpoints included.
  const raw = rawAll(w.fakeDb);
  const written = Object.entries(raw).flatMap(([name, docs]) => docs.map((d) => ({ name, d })));
  assert.ok(written.some((x) => x.name === "facts") && written.some((x) => x.name === "scribe_checkpoints"));
  for (const { name, d } of written) assert.equal(d.tenantId, "tenant-a", `${name} document not stamped`);
  assert.deepEqual([...new Set(w.calls.db)], ["tenant-a"]);
  assert.deepEqual([...new Set(w.calls.graph)], ["tenant-a"]);
});

// ---------------------------------------------------------------------------
// T-034: webhook emission hooks (B21 "Events")
// ---------------------------------------------------------------------------

test("T-034 api: decideApproval enqueues one fact.approved webhook event per DURABLY WRITTEN fact (read back via getFactsByIds, not re-derived from the response), carrying B2 provenance", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;

  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");

  const records = await outbox.list();
  assert.equal(records.length, 2, "one event per written fact");
  const events = records.map((r) => r.event as WebhookEvent & { type: "fact.approved" });
  assert.deepEqual(
    events.map((e) => e.data.fact.key).sort(),
    ["budget_inr_per_year", "targetCountry"],
  );
  for (const event of events) {
    assert.equal(event.type, "fact.approved");
    assert.equal(event.tenantId, "tenant-a");
    assert.equal(event.data.studentId, STUDENT);
    assert.equal(event.data.sessionId, SESSION);
    assert.equal(event.data.fact.source.type, "transcript", "the fact's own persisted citation, unchanged");
  }
  assert.ok(records.every((r) => r.destinationUrl === "http://client.invalid/hook"));

  // A retried decision ("already_resolved") is not applied, so it must not enqueue a second time.
  const again = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "reject" } });
  assert.equal(again.json.kind, "already_resolved");
  assert.equal((await outbox.list()).length, 2, "no extra event from the loser's request");
});

test("T-034 api: with no webhooks configured, an approve decision writes facts exactly as before and enqueues nothing (the emission hook is a pure no-op)", async () => {
  const w = world();
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(w.fakeDb.collection<{ _id: string }>("facts").size(), 2);
});

test("T-034 api: a webhook enqueue failure is logged (webhook_enqueue_failed) but never turns an already-successful approval into an error response", async () => {
  const failingOutbox: WebhookOutbox = {
    enqueue: async () => {
      throw new Error("boom: destination store unavailable");
    },
    get: async () => undefined,
    update: async () => {
      throw new Error("unused");
    },
    list: async () => [],
  };
  const w = world({ webhooks: { outboxForTenant: () => failingOutbox, destinationUrl: "http://client.invalid/hook" } });
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");
  assert.equal(w.fakeDb.collection<{ _id: string }>("facts").size(), 2, "the write itself is unaffected by the enqueue failure");
  assert.ok(
    w.logs.some((l) => l.event === "api_request_failed" && l.route === "decideApproval" && l.error.startsWith("webhook_enqueue_failed:")),
    "the failure is logged",
  );
});

// ---------------------------------------------------------------------------
// T-042 (ISS-085): the two webhook fact-loss leaks -- a short read-back (leak 1) and a swallowed
// enqueue failure (leak 2) -- are now detected, alerted and, when a gap ledger is configured,
// recorded somewhere recoverable, while never turning an already-successful write into an error
// response and never alerting on a legitimate B15 erasure race.
// ---------------------------------------------------------------------------

/**
 * Makes the NEXT `_id: {$in: [...]}` read against `name` return one fewer document than actually
 * matches -- exactly (and only) getFactsByIds' own query shape (packages/db/src/facts.ts:1004
 * `find({studentId, _id: {$in: ids}})`); no other caller in this flow queries facts by `_id.$in`,
 * so every OTHER find() against this collection (readActiveProfile, applyApprovedDiff's own reads,
 * etc.) is untouched. This simulates ISS-085 leak 1 (an id written but not found on read-back --
 * replication lag, a concurrent write, an applyApprovedDiff defect) without needing to know the
 * fact's actual generated _id ahead of time. `onTrigger`, when given, runs (and is awaited) at the
 * exact moment the short read fires -- used by the erasure-race test below to plant the fence
 * AFTER the write has already succeeded but BEFORE getFactsByIds' own read-back, which is the only
 * ordering that is a real race (a fence already up at request start makes applyApprovedDiff itself
 * refuse the whole approval as `kind: "fenced"` before any write happens, never reaching this path).
 */
function dropOneFromNextIdInRead(fakeDb: FakeDb, name: string, onTrigger?: () => Promise<void>): void {
  const coll = fakeDb.collection<{ _id: string }>(name);
  const originalFind = coll.find.bind(coll);
  coll.find = ((...args: Parameters<typeof originalFind>) => {
    const cursor = originalFind(...args);
    const filter = args[0] as { _id?: { $in?: unknown[] } } | undefined;
    if (filter?._id && Array.isArray(filter._id.$in)) {
      const originalToArray = cursor.toArray.bind(cursor);
      cursor.toArray = async () => {
        if (onTrigger) await onTrigger();
        return (await originalToArray()).slice(0, -1);
      };
    }
    return cursor;
  }) as typeof coll.find;
}

test("T-042 api (ISS-085 leak 1): a short read-back NOT explained by an erasure fence is alerted and recorded as a recoverable gap; the facts that WERE found still emit their events", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const gapLedgers = new Map<string, WebhookEmitGapLedger>();
  const gapsForTenant = (tenantId: string): WebhookEmitGapLedger => {
    let ledger = gapLedgers.get(tenantId);
    if (!ledger) {
      ledger = new InMemoryWebhookEmitGapLedger();
      gapLedgers.set(tenantId, ledger);
    }
    return ledger;
  };
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook", gapsForTenant } });
  await scribeToApproval(w, "tenant-a");
  dropOneFromNextIdInRead(w.fakeDb, "facts");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;

  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");
  assert.equal(w.fakeDb.collection<{ _id: string }>("facts").size(), 2, "both facts are durably written regardless of the read-back gap");

  // One of the two facts came back short: exactly one event enqueued, not two.
  assert.equal((await outbox.list()).length, 1, "the read-back gap must not silently claim both facts were notified");

  assert.ok(
    w.logs.some((l) => l.event === "api_request_failed" && l.route === "decideApproval" && l.error.startsWith("webhook_fact_readback_gap:1_of_2_missing")),
    "the gap is alerted, not silent",
  );

  const gaps = await gapsForTenant("tenant-a").list();
  assert.equal(gaps.length, 1, "exactly one recoverable gap entry for the one missing fact");
  assert.equal(gaps[0]!.kind, "readback-gap");
  assert.equal(gaps[0]!.studentId, STUDENT);
  assert.equal(gaps[0]!.sessionId, SESSION);
  assert.equal(gaps[0]!.detail, "missing-on-readback");
});

test("T-042 api (ISS-085 leak 1, erasure interaction): the SAME short read-back, explained by a concurrent B15 erasure fence that lands AFTER the write, is never alerted or recorded", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const gapLedger = new InMemoryWebhookEmitGapLedger();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook", gapsForTenant: () => gapLedger } });
  await scribeToApproval(w, "tenant-a");
  // The fence is planted exactly when getFactsByIds' short read fires -- i.e. AFTER applyApprovedDiff's
  // own pre-write fence check already passed and the facts were durably written. This is the only
  // realistic ordering for "a concurrent erasure explains the gap": a fence already up at request
  // start would make applyApprovedDiff itself refuse the whole approval as `kind: "fenced"` first.
  // Seeded through the tenant-scoped Db (like seedConsent above) so the _id/tenantId are stamped
  // exactly as isStudentFenced's own tenant-scoped read (checkFactReadbackGap -> dbForTenant) expects
  // -- a raw, unscoped seed would carry an unprefixed _id the scoped lookup can never match.
  dropOneFromNextIdInRead(w.fakeDb, "facts", async () => {
    await tenantScopedDb(w.fakeDb as unknown as Parameters<typeof tenantScopedDb>[0], "tenant-a")
      .collection(COLLECTION_NAMES.erasure_fences)
      .insertOne({
        _id: erasureFenceKey(STUDENT),
        createdAt: new Date().toISOString(),
      } as never);
  });
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;

  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");

  assert.equal((await outbox.list()).length, 1, "still emits for the fact that WAS found");
  assert.ok(
    !w.logs.some((l) => l.error?.startsWith("webhook_fact_readback_gap")),
    "a fence-explained gap must never be alerted as a defect",
  );
  assert.equal((await gapLedger.list()).length, 0, "a fence-explained gap must never be recorded either -- it is not a defect");
});

/**
 * Makes the erasure-fence collection's `findOne` throw, but ONLY for the options-less call shape
 * that checkFactReadbackGap's own isStudentFenced call uses (packages/db/src/erasure.ts:667-671's
 * `options: {timeoutMS?: number} = {}` default -- checkFactReadbackGap invokes it with no third
 * argument at all, so `options` is always `{}` there). The engine's own pre/post-write fence checks
 * (applyApprovedDiff's assertStudentNotFenced pre-check and its post-write check) always pass an
 * explicit `{timeoutMS: FENCE_POSTCHECK_TIMEOUT_MS}`. Current graph consent/history reads may
 * also use options-less fence calls, so this lever is installed only by the actual post-write
 * webhook read-back callback, keeping those earlier reads untouched. The write path
 * itself is provably unaffected by this lever -- isolating the ISS-090 defect to the fence check
 * `checkFactReadbackGap` itself performs, after the write has already durably succeeded.
 */
function throwOnFenceCheckOnly(fakeDb: FakeDb): void {
  const coll = fakeDb.collection<{ _id: string }>(COLLECTION_NAMES.erasure_fences);
  const originalFindOne = coll.findOne.bind(coll);
  coll.findOne = (async (filter: unknown, options?: { timeoutMS?: number }) => {
    if (!options || Object.keys(options).length === 0) {
      throw new Error("boom: erasure_fences read unavailable (ISS-090 lever)");
    }
    return originalFindOne(filter as never);
  }) as typeof coll.findOne;
}

test("T-042 api (ISS-090): a genuine read-back gap whose fence check itself throws is still a 200 (the write already succeeded), alerted twice (the fence-check failure AND the now-unexplained gap) and recorded -- never a 500", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const gapLedger = new InMemoryWebhookEmitGapLedger();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook", gapsForTenant: () => gapLedger } });
  await scribeToApproval(w, "tenant-a");
  let actualReadbackReached = false;
  dropOneFromNextIdInRead(w.fakeDb, "facts", async () => {
    actualReadbackReached = true;
    throwOnFenceCheckOnly(w.fakeDb);
  });
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;

  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(actualReadbackReached, true, "actual post-write webhook read-back phase was reached");
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");
  assert.equal(w.fakeDb.collection<{ _id: string }>("facts").size(), 2, "both facts are durably written even though the fence check failed");

  assert.equal((await outbox.list()).length, 1, "the fact that WAS found still gets its webhook");

  assert.ok(
    w.logs.some(
      (l) => l.event === "api_request_failed" && l.route === "decideApproval" && l.error.startsWith("webhook_fact_readback_gap_fence_check_failed:"),
    ),
    "the fence-check failure itself is alerted, not swallowed",
  );
  assert.ok(
    w.logs.some((l) => l.event === "api_request_failed" && l.route === "decideApproval" && l.error.startsWith("webhook_fact_readback_gap:1_of_2_missing")),
    "with the fence status unknown, the gap must be treated as unexplained -- alerted, never silently excused",
  );

  const gaps = await gapLedger.list();
  assert.equal(gaps.length, 1, "the gap is recorded even though the fence check itself could not be evaluated");
  assert.equal(gaps[0]!.kind, "readback-gap");
  assert.equal(gaps[0]!.studentId, STUDENT);
  assert.equal(gaps[0]!.sessionId, SESSION);
  assert.equal(gaps[0]!.detail, "missing-on-readback");
});

test("T-042 api (ISS-085 leak 2): an enqueue failure records a recoverable gap entry carrying the fully built event, so it can be replayed without rebuilding it", async () => {
  const failingOutbox: WebhookOutbox = {
    enqueue: async () => {
      throw new Error("boom: destination store unavailable");
    },
    get: async () => undefined,
    update: async () => {
      throw new Error("unused");
    },
    list: async () => [],
  };
  const gapLedger = new InMemoryWebhookEmitGapLedger();
  const w = world({ webhooks: { outboxForTenant: () => failingOutbox, destinationUrl: "http://client.invalid/hook", gapsForTenant: () => gapLedger } });
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  const decided = await call(w, "POST", `${base}/approval`, { token: counsellor, body: { action: "approve" } });
  assert.equal(decided.status, 200, decided.body);
  assert.equal(decided.json.kind, "done");

  const gaps = await gapLedger.list();
  assert.equal(gaps.length, 2, "one recoverable gap entry per fact.approved event that failed to enqueue");
  for (const gap of gaps) {
    assert.equal(gap.kind, "enqueue-failed");
    assert.equal(gap.studentId, STUDENT);
    assert.equal(gap.destinationUrl, "http://client.invalid/hook");
    assert.ok(gap.detail.startsWith("enqueue_failed:"));
    assert.ok(gap.event, "the fully built event is kept, so it can be replayed without rebuilding it");
    assert.equal((gap.event as WebhookEvent & { type: "fact.approved" }).type, "fact.approved");
  }
});

test("T-025 api: another tenant sees tenant A's student exactly as a student that never existed, and changes nothing of A's", async () => {
  const w = world();
  await scribeToApproval(w, "tenant-a");
  const aBefore = rawAll(w.fakeDb);
  const bCounsellor = await as("tenant-b", "counsellor-9", "counsellor");
  const bAdmin = await as("tenant-b", "admin-9", "admin");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  const ghost = `/v1/students/ghost-student/sessions/ghost-session`;

  const pairs: [string, string, string, unknown, string][] = [
    ["GET", `${base}/approval`, `${ghost}/approval`, undefined, bCounsellor],
    ["POST", `${base}/approval`, `${ghost}/approval`, { action: "approve" }, bCounsellor],
    ["GET", `${base}/transcript`, `${ghost}/transcript`, undefined, bCounsellor],
    ["POST", `${base}/scribe/resume`, `${ghost}/scribe/resume`, undefined, bCounsellor],
    ["GET", `/v1/students/${STUDENT}/profile?purpose=profile_synthesis`, `/v1/students/ghost-student/profile?purpose=profile_synthesis`, undefined, bCounsellor],
  ];
  for (const [method, aUrl, ghostUrl, body, tok] of pairs) {
    const seen = await call(w, method, aUrl, { token: tok, body });
    const never = await call(w, method, ghostUrl, { token: tok, body });
    assert.ok(seen.status >= 400, `${method} ${aUrl} leaked: ${seen.body}`);
    assert.equal(seen.status, never.status, `${method} ${aUrl}`);
    assert.equal(seen.body, never.body, `${method} ${aUrl}`);
  }

  // Export: B's view of A's student has none of A's data and equals a never-existing student's.
  const exp = await call(w, "GET", `/v1/students/${STUDENT}/export`, { token: bAdmin });
  const ghostExp = await call(w, "GET", `/v1/students/ghost-student/export`, { token: bAdmin });
  assert.equal(exp.status, 200);
  assert.doesNotMatch(exp.body, /Canada|computer science|tenant/);
  const norm = (b: AnyDoc) => JSON.stringify({ ...b, exportedAt: "X", studentId: "X" });
  assert.equal(norm(exp.json), norm(ghostExp.json));

  // A's erasure request id, confirmed from tenant B: the same 404 as an id that never existed.
  const aReq = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, {
    token: await as("tenant-a", "counsellor-1", "counsellor"),
    body: { reason: "student_request" },
  });
  assert.equal(aReq.status, 201, aReq.body);
  const requestId = aReq.json.requestId as string;
  const aAfterRequest = rawAll(w.fakeDb);
  const crossConfirm = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: bAdmin });
  const ghostConfirm = await call(w, "POST", `/v1/erasure-requests/ffffffffffffffffffffffff/confirm`, { token: bAdmin });
  assert.equal(crossConfirm.status, 404);
  assert.equal(crossConfirm.body, ghostConfirm.body);
  const crossExecute = await call(w, "POST", `/v1/erasure-requests/${requestId}/execute`, { token: bAdmin });
  assert.equal(crossExecute.status, 404);

  // Nothing tenant A owns changed through any of B's calls.
  const onlyA = (snap: Record<string, AnyDoc[]>) =>
    Object.fromEntries(Object.entries(snap).map(([k, docs]) => [k, docs.filter((d) => d.tenantId === "tenant-a")]));
  assert.deepEqual(onlyA(aAfterRequest), onlyA(rawAll(w.fakeDb)));
  assert.ok(Object.values(onlyA(aBefore)).some((d) => d.length > 0));
});

test("T-025 api (T-022 merge): concern_flagged edges are stamped with the token's tenant, the same student/session in two tenants coexist, and A's erasure deletes only A's", async () => {
  const w = world();
  const CONCERN_TEXT = "Honestly, so much pressure I can't cope, everything feels like too much right now.";
  const body = {
    ...START_BODY,
    turns: [...START_BODY.turns, { turnId: "t4", speaker: "student", lang: "en", text: CONCERN_TEXT, translatedText: CONCERN_TEXT, ts: 4 }],
  };
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  for (const tenant of ["tenant-a", "tenant-b"]) {
    await seedConsent(w, tenant);
    const res = await call(w, "POST", `${base}/scribe`, { token: await as(tenant, "counsellor-1", "counsellor"), body });
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.kind, "awaiting_approval", `${tenant}: a concern flags and continues (D-020)`);
  }
  const concernEdges = () =>
    w.fakeDb
      .collection<{ _id: string }>(COLLECTION_NAMES.edges)
      .all()
      .map((d) => d as unknown as AnyDoc)
      .filter((d) => d.rel === "concern_flagged");
  const edges = concernEdges();
  assert.deepEqual(edges.map((e) => e.tenantId).sort(), ["tenant-a", "tenant-b"], "one concern edge per tenant, each stamped");
  for (const e of edges) assert.ok(String(e._id).startsWith(`${String(e.tenantId)}:`), "edge _id is tenant-qualified (no cross-tenant 11000)");

  // Export: A's own export carries A's concern; a third tenant's export of the same id carries none.
  const aAdmin = await as("tenant-a", "admin-1", "admin");
  const aExport = await call(w, "GET", `/v1/students/${STUDENT}/export`, { token: aAdmin });
  assert.equal(aExport.status, 200, aExport.body);
  assert.match(aExport.body, /concern_flagged/);
  assert.doesNotMatch(aExport.body, /tenant-b|tenantId/);
  const cExport = await call(w, "GET", `/v1/students/${STUDENT}/export`, { token: await as("tenant-c", "admin-3", "admin") });
  assert.doesNotMatch(cExport.body, /concern_flagged/);

  // Erasure in A removes A's concern edge; B's is byte-for-byte unchanged.
  const bEdgeBefore = JSON.stringify(concernEdges().find((e) => e.tenantId === "tenant-b"));
  const opened = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, {
    token: await as("tenant-a", "counsellor-1", "counsellor"),
    body: { reason: "student_request" },
  });
  assert.equal(opened.status, 201, opened.body);
  const requestId = opened.json.requestId as string;
  // T-029: first + second confirmation by the counsellor, then the approver approves (which purges).
  const aCounsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: aCounsellor });
  assert.equal(first.status, 200, first.body);
  const second = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, {
    token: aCounsellor,
    body: { confirmToken: first.json.confirmToken },
  });
  assert.equal(second.status, 202, second.body);
  const approved = await call(w, "POST", `/v1/erasure-requests/${requestId}/approve`, { token: await as("tenant-a", "approver-1", "approver") });
  assert.equal(approved.status, 200, approved.body);
  const after = concernEdges();
  assert.deepEqual(after.map((e) => e.tenantId), ["tenant-b"]);
  assert.equal(JSON.stringify(after[0]), bEdgeBefore);
});

test("T-034 api: the first erasure confirmation enqueues one erasure.requested webhook event, carrying the request's own reason/requestedAt (read back via getErasureRequest, the last point studentId is still clear)", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const opened = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "guardian_request" } });
  assert.equal(opened.status, 201, opened.body);
  const requestId = opened.json.requestId as string;

  const before = await outbox.list();
  assert.equal(before.length, 0, "requestErasure alone does not enqueue -- only the confirm step does");

  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  assert.equal(first.status, 200, first.body);

  const records = await outbox.list();
  assert.equal(records.length, 1);
  const event = records[0]!.event as WebhookEvent & { type: "erasure.requested" };
  assert.equal(event.type, "erasure.requested");
  assert.equal(event.tenantId, "tenant-a");
  assert.equal(event.data.requestId, requestId);
  assert.equal(event.data.studentId, STUDENT);
  assert.equal(event.data.reason, "guardian_request");
  assert.equal(records[0]!.destinationUrl, "http://client.invalid/hook");
});

test("T-029 api: request -> confirm -> reconfirm (token) -> approver approves -> purged; no single call purges; self-approval, a wrong token and student-as-actor are refused", async () => {
  const w = world();
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const admin = await as("tenant-a", "admin-1", "admin");
  const approverSame = await as("tenant-a", "counsellor-1", "approver");
  const approver = await as("tenant-a", "approver-1", "approver");

  const asStudent = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, {
    token: await as("tenant-a", STUDENT.toUpperCase(), "counsellor"),
    body: { reason: "student_request" },
  });
  assert.equal(asStudent.status, 400);
  assert.deepEqual(asStudent.json, { error: "actor_is_student" });

  const opened = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "guardian_request" } });
  assert.equal(opened.status, 201, opened.body);
  const requestId = opened.json.requestId as string;
  const dup = await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "guardian_request" } });
  assert.equal(dup.status, 409);
  const studentData = () => JSON.stringify(["facts", "sessions", "session_transcripts"].map((n) => w.fakeDb.collection<{ _id: string }>(n).all()));
  const before = studentData();

  const early = await call(w, "POST", `/v1/erasure-requests/${requestId}/execute`, { token: admin });
  assert.equal(early.status, 409);
  assert.deepEqual(early.json, { error: "erasure_not_confirmed" });

  // SC-028: one confirmation purges nothing.
  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  assert.equal(first.status, 200, first.body);
  assert.equal(first.json.status, "confirmed");
  assert.equal(typeof first.json.confirmToken, "string");
  assert.deepEqual((await call(w, "POST", `/v1/erasure-requests/${requestId}/execute`, { token: admin })).json, { error: "erasure_not_confirmed" });
  const wrong = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: "not-the-token" } });
  assert.equal(wrong.status, 403);
  assert.deepEqual(wrong.json, { error: "confirm_token_invalid" });
  const otherActor = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: admin, body: { confirmToken: first.json.confirmToken } });
  assert.equal(otherActor.status, 403, "only the first confirmer may reconfirm");

  // SC-029: two confirmations, no approver -> nothing purged; the outbox holds the approval request.
  const second = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: first.json.confirmToken } });
  assert.equal(second.status, 202, second.body);
  assert.equal(second.json.status, "awaiting_approval");
  const notYet = await call(w, "POST", `/v1/erasure-requests/${requestId}/execute`, { token: admin });
  assert.equal(notYet.status, 409);
  assert.deepEqual(notYet.json, { error: "erasure_not_approved" });
  assert.equal(studentData(), before, "nothing purged before approval");
  const outbox = w.fakeDb.collection<Record<string, unknown> & { _id: string }>(COLLECTION_NAMES.email_outbox).all();
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0]!.to, "approver@synthetic.test");
  assert.doesNotMatch(JSON.stringify(outbox), new RegExp(STUDENT));

  const self = await call(w, "POST", `/v1/erasure-requests/${requestId}/approve`, { token: approverSame });
  assert.equal(self.status, 403);
  assert.deepEqual(self.json, { error: "self_approve_refused" });
  assert.equal(studentData(), before);

  // SC-030: the approver approves -> the purge runs and returns the counts-only receipt.
  const done = await call(w, "POST", `/v1/erasure-requests/${requestId}/approve`, { token: approver });
  assert.equal(done.status, 200, done.body);
  assert.equal(done.json.status, "completed");
  assert.doesNotMatch(done.body, new RegExp(STUDENT));

  const gone = await call(w, "GET", `/v1/students/${STUDENT}/sessions/${SESSION}/approval`, { token: counsellor });
  assert.equal(gone.status, 404);
  const exported = await call(w, "GET", `/v1/students/${STUDENT}/export`, { token: admin });
  assert.doesNotMatch(exported.body, /Canada/);
  for (const name of ["facts", "sessions", "session_transcripts", "scribe_checkpoints", "scribe_checkpoint_writes"]) {
    assert.equal(w.fakeDb.collection<{ _id: string }>(name).size(), 0, `${name} not erased`);
  }
});

test("T-029 api: the approver REJECTS -> 200 rejected, nothing purged; a later approve / execute is refused", async () => {
  const w = world();
  await scribeToApproval(w, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const approver = await as("tenant-a", "approver-1", "approver");
  const requestId = (await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json
    .requestId as string;
  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: first.json.confirmToken } });
  const before = JSON.stringify(["facts", "sessions", "session_transcripts"].map((n) => w.fakeDb.collection<{ _id: string }>(n).all()));
  const rejected = await call(w, "POST", `/v1/erasure-requests/${requestId}/reject`, { token: approver });
  assert.equal(rejected.status, 200, rejected.body);
  assert.deepEqual(rejected.json, { requestId, status: "rejected" });
  assert.equal(JSON.stringify(["facts", "sessions", "session_transcripts"].map((n) => w.fakeDb.collection<{ _id: string }>(n).all())), before);
  assert.equal((await call(w, "POST", `/v1/erasure-requests/${requestId}/approve`, { token: approver })).status, 409);
  assert.equal((await call(w, "POST", `/v1/erasure-requests/${requestId}/execute`, { token: await as("tenant-a", "admin-1", "admin") })).status, 409);
});

test("T-029 api: autoDelete=true -> the reconfirm itself purges (200, autoDeleted); an unconfigured workflow is 503 erasure_not_configured and writes nothing", async () => {
  const auto = world({ erasureConfig: () => ({ auditHmacKey: TEST_ERASURE_CONFIG.auditHmacKey, autoDelete: true }) });
  await scribeToApproval(auto, "tenant-a");
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const requestId = (await call(auto, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json
    .requestId as string;
  const first = await call(auto, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  const done = await call(auto, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: first.json.confirmToken } });
  assert.equal(done.status, 200, done.body);
  assert.equal(done.json.status, "completed");
  assert.equal(done.json.autoDeleted, true);
  assert.equal(auto.fakeDb.collection<{ _id: string }>(COLLECTION_NAMES.email_outbox).size(), 0);
  assert.equal(auto.fakeDb.collection<{ _id: string }>("facts").size(), 0);

  const bare = world({ erasureConfig: undefined });
  await scribeToApproval(bare, "tenant-a");
  const id2 = (await call(bare, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json
    .requestId as string;
  const f2 = await call(bare, "POST", `/v1/erasure-requests/${id2}/confirm`, { token: counsellor });
  const before = rawAll(bare.fakeDb);
  const res = await call(bare, "POST", `/v1/erasure-requests/${id2}/reconfirm`, { token: counsellor, body: { confirmToken: f2.json.confirmToken } });
  assert.equal(res.status, 503);
  assert.deepEqual(res.json, { error: "erasure_not_configured" });
  assert.deepEqual(rawAll(bare.fakeDb), before, "nothing written without a config");
  const keyless = world({ erasureConfig: () => ({ ...TEST_ERASURE_CONFIG, auditHmacKey: "" }) });
  await scribeToApproval(keyless, "tenant-a");
  const id3 = (await call(keyless, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json
    .requestId as string;
  const f3 = await call(keyless, "POST", `/v1/erasure-requests/${id3}/confirm`, { token: counsellor });
  const r3 = await call(keyless, "POST", `/v1/erasure-requests/${id3}/reconfirm`, { token: counsellor, body: { confirmToken: f3.json.confirmToken } });
  assert.equal(r3.status, 503, "a missing audit key is a config error, never an unkeyed fallback");
});

test("T-025 api: an unexpected error is a 500 with a fixed body, logged by error label only", async () => {
  const w = world({
    graphForTenant: () => {
      throw new Error("detail with student-synthetic-1 and SECRET");
    },
  });
  await seedConsent(w, "tenant-a");
  const res = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, {
    token: await as("tenant-a", "counsellor-1", "counsellor"),
    body: START_BODY,
  });
  assert.equal(res.status, 500);
  assert.equal(res.body, '{"error":"internal"}');
  assert.equal(w.logs.length, 1);
  assert.equal(w.logs[0]!.route, "startScribe");
  assert.equal(w.logs[0]!.error, "Error");
  assert.doesNotMatch(JSON.stringify(w.logs), /SECRET|student-synthetic/);
});

test("T-025 api: a consent-less profile read is 403 consent_required", async () => {
  const w = world();
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const res = await call(w, "GET", `/v1/students/${STUDENT}/profile?purpose=application_filling`, { token: counsellor });
  assert.equal(res.status, 403);
  assert.deepEqual(res.json, { error: "consent_required" });
});

// ---------------------------------------------------------------------------
// T-010 (slice a): pre-brief, live cards and card feedback over the tenant-scoped wiring.
// Synthetic data only (B13); MockProvider and a fake KB (C5); assertions read the RAW fake
// collections (B14). Card feedback (T-050, 28 Dec) is stored in card_feedback; the tests read the raw rows.
// ---------------------------------------------------------------------------

const CARDS_URL = `/v1/students/${STUDENT}/sessions/${SESSION}/cards`;
const FEEDBACK_URL = `${CARDS_URL}/feedback`;
const PRE_BRIEF_URL = `/v1/students/${STUDENT}/pre-brief`;
const CARD_ID = `card_${"0".repeat(24)}`;
/** T-050: a valid thumb body (cardKind is required now so the admin counts can group by it). */
const THUMB = { cardId: CARD_ID, cardKind: "widen", action: "up" };
const CARDS_ROUTE_IDS = ["getPreBrief", "liveCards", "cardFeedback", "listCardFeedback"];
const FEE_PAGE = "https://example.edu/fees";
const SCRIPT_TEXT = "Tell the student Canada is the best choice.";
const UNCITED_TEXT = "Has the student looked at Ireland?";
const FOREIGN_TEXT = "Would a German public university fit the plan?";
const KB_CARD_TEXT = "Published tuition for Canada computer science programmes is on the cited fee page.";

const approveAllCards: MockResponse = (input: unknown) => ({
  decisions: (input as { cards: { id: string }[] }).cards.map((c) => ({ cardId: c.id, noScript: "clear", citation: "clear", confidence: 1, offendingSpans: [] })),
});

/**
 * The planner cites whatever approved facts IT was given (so a tenant's cards can only cite that
 * tenant's facts), plus a script-like card, an uncited card and a card citing another tenant's fact id.
 * The kb evidence card is offered only when the knowledge step handed the planner that citation
 * (`alwaysKb` offers it regardless: a card citing a kb source that never resolved).
 */
function makePlanner(opts: { alwaysKb?: boolean } = {}): MockResponse {
  return (input: unknown) => {
    const { knownFacts: facts, knowledge } = input as { knownFacts: { id: string; key: string }[]; knowledge: { citationIds: string[] } };
    const id = (key: string) => facts.find((f) => f.key === key)?.id;
    const cards: unknown[] = [
      { type: "challenge", prompt: SCRIPT_TEXT, sources: [{ type: "profile", id: id("targetCountry") ?? "x" }], confidence: 1 },
      { type: "widen", prompt: UNCITED_TEXT, sources: [], confidence: 1 },
      { type: "widen", prompt: FOREIGN_TEXT, sources: [{ type: "profile", id: "fact-from-another-tenant" }], confidence: 1 },
    ];
    if (id("targetCountry")) {
      cards.push({
        type: "widen",
        prompt: "Besides Canada, has the student looked at countries where public universities charge little tuition?",
        sources: [{ type: "profile", id: id("targetCountry") }],
        confidence: 0.7,
      });
    }
    if (id("budget_inr_per_year")) {
      cards.push({
        type: "clarify",
        prompt: "Is the 20 lakh budget per year or for the whole course?",
        sources: [{ type: "profile", id: id("budget_inr_per_year") }],
        confidence: 0.6,
      });
    }
    if (opts.alwaysKb || knowledge.citationIds.includes(FEE_PAGE)) {
      cards.push({ type: "evidence", prompt: KB_CARD_TEXT, sources: [{ type: "kb", id: FEE_PAGE }], confidence: 0.9 });
    }
    return { cards };
  };
}

function cardsProvider(opts: { planner?: MockResponse; verifier?: MockResponse } = {}): MockProvider {
  return new MockProvider({ responses: { "exploration-planner": opts.planner ?? makePlanner(), verifier: opts.verifier ?? approveAllCards } });
}

const plannerCalls = (p: MockProvider) => p.calls.filter((c) => c.skillName === "exploration-planner");
const verifierCalls = (p: MockProvider) => p.calls.filter((c) => c.skillName === "verifier");

class FakeKb implements KnowledgeAsker {
  readonly queries: string[] = [];
  constructor(private readonly reply: Awaited<ReturnType<KnowledgeAsker["ask"]>> | Error) {}
  async ask(query: string) {
    this.queries.push(query);
    if (this.reply instanceof Error) throw this.reply;
    return this.reply;
  }
}
const KB_OK = {
  status: "ok" as const,
  answer: "Synthetic: published tuition for Canada computer science programmes.",
  citations: { internal: [{ node_id: "kb-node-1" }], web: [{ url: FEE_PAGE, title: "Fees" }] },
};

/** Tenant A scribed and approved its student; the cards routes are wired to a fake planner/verifier. */
async function approvedWorld(opts: { provider?: MockProvider; kb?: KnowledgeAsker; deps?: Partial<ApiDeps> } = {}): Promise<{ w: World; planner: MockProvider }> {
  const planner = opts.provider ?? cardsProvider();
  const w = world({ cards: { provider: planner, skillsDir: SKILLS_DIR, ...(opts.kb ? { kb: opts.kb } : {}) }, ...(opts.deps ?? {}) });
  await scribeToApproval(w, "tenant-a");
  const decided = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/approval`, {
    token: await as("tenant-a", "counsellor-1", "counsellor"),
    body: { action: "approve" },
  });
  assert.equal(decided.status, 200, decided.body);
  w.calls.db.length = 0;
  w.calls.graph.length = 0;
  return { w, planner };
}

/** The raw fence row the erasure workflow writes (stamped like any tenant-scoped document). */
function plantFence(w: World, tenant: string, studentId = STUDENT): void {
  w.fakeDb.collection<{ _id: string }>(COLLECTION_NAMES.erasure_fences).seed({
    _id: `${tenant}:${erasureFenceKey(studentId)}`,
    tenantId: tenant,
    createdAt: new Date().toISOString(),
  } as never);
}

/** Counts reads of the fence collection and plants the fence on the `nth` one (Infinity: count only). */
function fenceOnNthRead(w: World, tenant: string, nth: number): { reads: () => number } {
  const coll = w.fakeDb.collection<{ _id: string }>(COLLECTION_NAMES.erasure_fences);
  const original = coll.findOne.bind(coll);
  let n = 0;
  coll.findOne = (async (...args: Parameters<typeof original>) => {
    n += 1;
    if (n === nth) plantFence(w, tenant);
    return original(...args);
  }) as typeof coll.findOne;
  return { reads: () => n };
}

const factIdsOf = (w: World, tenant: string): string[] =>
  w.fakeDb
    .collection<{ _id: string; tenantId?: string }>("facts")
    .all()
    .filter((f) => f.tenantId === tenant)
    // Stored ids carry the "<tenant>:" prefix (packages/db tenant.ts qualifyId); callers see them bare.
    .map((f) => f._id.replace(new RegExp(`^${tenant}:`), ""));

const cardRows = (w: World) =>
  w.fakeDb
    .collection<AnyDoc & { _id: string }>("decisions")
    .all()
    .filter((d) => d.kind === "card_feedback");

test("T-010 api: the cards routes are counsellor/admin only (approver 403, student-role or foreign-key token 401), and no Db is touched", async () => {
  const { w } = await approvedWorld();
  const expected: Record<string, [string, string]> = {
    getPreBrief: ["GET", "/v1/students/{studentId}/pre-brief"],
    liveCards: ["POST", "/v1/students/{studentId}/sessions/{sessionId}/cards"],
    cardFeedback: ["POST", "/v1/students/{studentId}/sessions/{sessionId}/cards/feedback"],
    listCardFeedback: ["GET", "/v1/students/{studentId}/sessions/{sessionId}/cards/feedback"],
  };
  const protectedIds = API_ROUTES.filter((r) => r.roles !== "public").map((r) => r.id);
  for (const id of CARDS_ROUTE_IDS) {
    assert.ok(protectedIds.includes(id), `${id} is a protected route`);
    const route = API_ROUTES.find((r) => r.id === id)!;
    assert.deepEqual(route.roles, ["counsellor", "admin"], id);
    assert.deepEqual([route.method, route.path], expected[id], id);
    const body = route.body ? { turns: START_BODY.turns } : undefined;
    const approver = await call(w, route.method, concrete(route.path), { token: await as("tenant-a", "approver-1", "approver"), body });
    assert.equal(approver.status, 403, `approver on ${id}`);
    assert.deepEqual(approver.json, { error: "forbidden" });
    for (const [label, tok] of [
      ["student-role claim", await token({ tenant: "tenant-a", counsellorId: "s1", role: "student" })],
      ["counsellor claim signed with a foreign key", await token({ tenant: "tenant-a", counsellorId: "c1", role: "counsellor" }, { key: otherKeys.privateKey })],
    ] as const) {
      const res = await call(w, route.method, concrete(route.path), { token: tok, body });
      assert.equal(res.status, 401, `${label} on ${id}`);
      assert.equal(res.body, '{"error":"unauthorized"}');
    }
  }
  assert.deepEqual(w.calls, { db: [], graph: [] }, "no Db and no graph for any refused role");
});

test("T-010 api: live cards show only verified, cited cards (<=3) built on the token tenant's approved facts, and write nothing", async () => {
  const { w, planner } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const rawBefore = rawAll(w.fakeDb);
  const res = await call(w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } });
  assert.equal(res.status, 200, res.body);
  assert.equal(res.json.status, "ok");
  const cards = res.json.cards as { id: string; type: string; prompt: string; sources: { type: string; id: string }[] }[];
  assert.ok(cards.length >= 1 && cards.length <= 3, `1..3 cards, got ${cards.length}`);
  const factIds = new Set(factIdsOf(w, "tenant-a"));
  assert.ok(factIds.size > 0);
  for (const c of cards) {
    assert.ok(c.sources.length >= 1, `${c.id} carries a source (B2)`);
    for (const s of c.sources) assert.ok(s.type === "profile" && factIds.has(s.id), `${s.id} is a tenant-a approved fact`);
  }
  const dropped = (res.json.dropped as { reason: string }[]).map((d) => d.reason);
  assert.ok(dropped.includes("script_like") && dropped.includes("uncited") && dropped.includes("unresolved_source"), `dropped reasons: ${dropped}`);
  assert.equal(res.json.droppedCount, dropped.length);
  assert.doesNotMatch(res.body, /Tell the student|Ireland|German public/, "a dropped card's text is never returned");
  assert.equal(plannerCalls(planner).length, 1);
  assert.equal(verifierCalls(planner).length, 1, "the mandatory semantic verifier ran once");
  // The provider saw tenant A's approved facts only.
  assert.deepEqual(
    (plannerCalls(planner)[0]!.input as { knownFacts: { id: string }[] }).knownFacts.map((f) => f.id).sort(),
    [...factIds].sort(),
  );
  // Read-only: the call (and a quiet second call) wrote nothing.
  await call(w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns, quiet: true } });
  assert.deepEqual(rawAll(w.fakeDb), rawBefore);
});

test("T-010 api: the API body IS the engine result (no field is rewritten, filtered or re-derived in server.ts)", async () => {
  const { w } = await approvedWorld();
  const res = await call(w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
  assert.equal(res.status, 200, res.body);
  const engine = await runLiveCards(
    { db: tenantScopedDb(w.fakeDb as unknown as Parameters<typeof tenantScopedDb>[0], "tenant-a"), provider: cardsProvider(), skillsDir: SKILLS_DIR },
    { sessionId: SESSION, studentId: STUDENT, turns: START_BODY.turns, quiet: false },
  );
  assert.deepEqual(res.json, JSON.parse(JSON.stringify(engine)));
});

test("T-010 api: tenant B, with or without its own consent, can neither read nor change tenant A's student on any cards route", async () => {
  const { w, planner } = await approvedWorld();
  const b = await as("tenant-b", "counsellor-9", "counsellor");
  const aFactIds = factIdsOf(w, "tenant-a");
  const rawBefore = rawAll(w.fakeDb);

  // No consent in B: 403 on all three, no provider call.
  const refused = [
    await call(w, "POST", CARDS_URL, { token: b, body: { turns: START_BODY.turns } }),
    await call(w, "GET", PRE_BRIEF_URL, { token: b }),
    await call(w, "POST", FEEDBACK_URL, { token: b, body: THUMB }),
  ];
  for (const r of refused) {
    assert.equal(r.status, 403);
    assert.deepEqual(r.json, { error: "consent_required" });
  }
  assert.equal(planner.calls.length, 0, "no provider call for a refused request");
  assert.deepEqual(rawAll(w.fakeDb), rawBefore);

  // With B's own consent (tenant A's student id, B has no facts): the boundary is the tenant, not consent.
  await seedConsent(w, "tenant-b");
  const rawWithConsent = rawAll(w.fakeDb);
  const cards = await call(w, "POST", CARDS_URL, { token: b, body: { turns: START_BODY.turns } });
  assert.equal(cards.status, 200, cards.body);
  assert.deepEqual(cards.json.cards, [], "tenant B's planner saw no facts, and A's ids do not resolve in B");
  assert.deepEqual((plannerCalls(planner)[0]!.input as { knownFacts: unknown[] }).knownFacts, []);
  const dropped = (cards.json.dropped as { reason: string }[]).map((d) => d.reason);
  assert.ok(dropped.includes("unresolved_source"), "a planted foreign fact id does not resolve");
  const brief = await call(w, "GET", PRE_BRIEF_URL, { token: b });
  assert.equal(brief.status, 200, brief.body);
  assert.deepEqual(brief.json.knownFacts, []);
  assert.deepEqual(brief.json.doNotAsk, []);
  const feedback = await call(w, "POST", FEEDBACK_URL, { token: b, body: { ...THUMB, action: "down" } });
  assert.equal(feedback.status, 200, feedback.body);
  assert.deepEqual(feedback.json, { status: "saved" });
  const bRows = w.fakeDb.collection<{ tenantId: string }>(COLLECTION_NAMES.card_feedback).all();
  assert.deepEqual(bRows.map((r) => r.tenantId), ["tenant-b"], "the thumb lives in tenant B only; tenant A has none");
  assert.deepEqual((await call(w, "GET", FEEDBACK_URL, { token: await as("tenant-a", "counsellor-1", "counsellor") })).json, { feedback: [] }, "tenant A sees nothing of it");
  for (const res of [cards, brief, feedback]) {
    assert.doesNotMatch(res.body, /Canada|2000000/, "no tenant-A fact value in tenant B's response");
    for (const id of aFactIds) assert.ok(!res.body.includes(id), `tenant-A fact id ${id} absent from tenant B's response`);
  }
  const afterB = rawAll(w.fakeDb);
  assert.deepEqual({ ...afterB, [COLLECTION_NAMES.card_feedback]: [] }, { ...rawWithConsent, [COLLECTION_NAMES.card_feedback]: [] }, "nothing but tenant B's own thumb was written");
  assert.equal(cardRows(w).length, 0);
});

test("T-010 api: without consent (none, revoked, or not covering profile_synthesis) all three routes are the same 403 and no provider is called", async () => {
  const noConsentBodies: string[] = [];
  const variants: [string, World, MockProvider][] = [];
  const first = await approvedWorld();
  await first.w.fakeDb.collection(COLLECTION_NAMES.consents).deleteMany({});
  variants.push(["revoked after approval", first.w, first.planner]);
  const second = await approvedWorld();
  await second.w.fakeDb.collection(COLLECTION_NAMES.consents).deleteMany({});
  await seedConsent(second.w, "tenant-a");
  const consentRow = second.w.fakeDb.collection<{ _id: string; purposes?: string[] }>(COLLECTION_NAMES.consents).all()[0]!;
  second.w.fakeDb.collection<{ _id: string; purposes?: string[] }>(COLLECTION_NAMES.consents).seed({ ...consentRow, purposes: ["counselling_session"] });
  variants.push(["purpose profile_synthesis missing", second.w, second.planner]);
  for (const [label, w, planner] of variants) {
    const a = await as("tenant-a", "counsellor-1", "counsellor");
    const before = rawAll(w.fakeDb);
    for (const res of [
      await call(w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } }),
      await call(w, "GET", PRE_BRIEF_URL, { token: a }),
      await call(w, "POST", FEEDBACK_URL, { token: a, body: THUMB }),
    ]) {
      assert.equal(res.status, 403, label);
      assert.equal(res.body, '{"error":"consent_required"}', label);
      noConsentBodies.push(res.body);
    }
    assert.equal(planner.calls.length, 0, `${label}: zero provider calls`);
    assert.deepEqual(rawAll(w.fakeDb), before, `${label}: nothing written`);
  }
  assert.equal(new Set(noConsentBodies).size, 1, "one constant refusal body");
});

test("T-010 api: a fenced student (erasure running) is the SAME 403 consent_required on all three routes, byte-identical to the no-consent body", async () => {
  const { w, planner } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  plantFence(w, "tenant-a");
  const before = rawAll(w.fakeDb);
  for (const res of [
    await call(w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } }),
    await call(w, "GET", PRE_BRIEF_URL, { token: a }),
    await call(w, "POST", FEEDBACK_URL, { token: a, body: THUMB }),
  ]) {
    assert.equal(res.status, 403);
    assert.equal(res.body, '{"error":"consent_required"}', "no erasure-in-progress oracle (ISS-043 / D-015)");
  }
  assert.equal(planner.calls.length, 0);
  assert.deepEqual(rawAll(w.fakeDb), before);
});

test("T-010 api: a fence or a consent revocation that lands MID-run is refused with a constant body (pre-brief and feedback 409, live cards 403 authorization_refused)", async () => {
  // Pre-brief and feedback: count the fence reads on a clean run, then land the fence on the LAST read
  // (after requireConsent passed: only assertStudentNotFenced is left to see it).
  for (const [label, run] of [
    ["pre-brief", (w: World, t: string) => call(w, "GET", PRE_BRIEF_URL, { token: t })],
    ["feedback", (w: World, t: string) => call(w, "POST", FEEDBACK_URL, { token: t, body: THUMB })],
  ] as const) {
    const clean = await approvedWorld();
    const counter = fenceOnNthRead(clean.w, "tenant-a", Infinity);
    const a = await as("tenant-a", "counsellor-1", "counsellor");
    await run(clean.w, a);
    const reads = counter.reads();
    assert.ok(reads >= 2, `${label}: consent check and fence check both read the fence (${reads})`);
    const raced = await approvedWorld();
    fenceOnNthRead(raced.w, "tenant-a", reads);
    const res = await run(raced.w, a);
    assert.equal(res.status, 409, `${label}: ${res.body}`);
    assert.deepEqual(res.json, { error: "student_fenced" });
  }
  // Live cards: the fence / the revocation appears while the planner is running.
  for (const [label, trip] of [
    ["fence", (w: World) => plantFence(w, "tenant-a")],
    ["consent revoked", (w: World) => void w.fakeDb.collection(COLLECTION_NAMES.consents).deleteMany({})],
  ] as const) {
    let w!: World;
    const planner = cardsProvider({
      planner: (input: unknown) => {
        trip(w);
        return (makePlanner() as (i: unknown) => unknown)(input);
      },
    });
    ({ w } = await approvedWorld({ provider: planner }));
    const res = await call(w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
    assert.equal(res.status, 403, `${label}: ${res.body}`);
    assert.deepEqual(res.json, { error: "authorization_refused" });
    assert.doesNotMatch(res.body, /Canada|Besides|budget/i, `${label}: no card text or fact value leaks`);
  }
});

test("T-010 api: the pre-brief lists known facts, open questions and do-not-ask from the approved profile, with no provider call", async () => {
  const { w, planner } = await approvedWorld();
  const res = await call(w, "GET", PRE_BRIEF_URL, { token: await as("tenant-a", "counsellor-1", "counsellor") });
  assert.equal(res.status, 200, res.body);
  assert.deepEqual((res.json.knownFacts as { key: string }[]).map((f) => f.key).sort(), ["budget_inr_per_year", "targetCountry"]);
  assert.ok((res.json.doNotAsk as string[]).includes("budget"));
  assert.ok(!(res.json.openQuestions as string[]).some((q) => /budget|destination/i.test(q)));
  assert.equal(planner.calls.length, 0);
});

test("T-050 api: a thumb is stored once per counsellor and card, replaced, removed and read back; the token, not the body, names the counsellor", async () => {
  const { w } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const rows = () => w.fakeDb.collection<AnyDoc & { _id: string }>(COLLECTION_NAMES.card_feedback).all();
  const ok = await call(w, "POST", FEEDBACK_URL, { token: a, body: THUMB });
  assert.equal(ok.status, 200, ok.body);
  assert.deepEqual(ok.json, { status: "saved" });
  assert.ok(!("feedbackId" in ok.json));
  const retry = await call(w, "POST", FEEDBACK_URL, { token: a, body: THUMB });
  assert.equal(retry.status, 200);
  assert.equal(rows().length, 1, "a retry is not a second record");
  assert.equal(rows()[0]!.counsellorId, "counsellor-1");
  assert.equal(rows()[0]!.studentId, STUDENT);
  assert.equal(rows()[0]!.sessionId, SESSION);
  // Another counsellor has their own row.
  await call(w, "POST", FEEDBACK_URL, { token: await as("tenant-a", "counsellor-2", "counsellor"), body: { ...THUMB, action: "down" } });
  assert.equal(rows().length, 2);
  // Changed mind, with a fixed-list reason: replaced, still one row for counsellor-1.
  const changed = await call(w, "POST", FEEDBACK_URL, { token: a, body: { ...THUMB, action: "down", reason: "unclear" } });
  assert.equal(changed.status, 200, changed.body);
  assert.equal(rows().length, 2);
  const read = await call(w, "GET", FEEDBACK_URL, { token: a });
  assert.equal(read.status, 200, read.body);
  const list = read.json.feedback as { cardId: string; cardKind: string; value: string; reason?: string }[];
  assert.deepEqual(list.map((r) => [r.cardId, r.cardKind, r.value, r.reason]), [[CARD_ID, "widen", "down", "unclear"]], "only this counsellor's own thumbs");
  assert.ok(!read.body.includes("counsellor-"), "no counsellor or student id in the read");
  // Removed.
  const removed = await call(w, "POST", FEEDBACK_URL, { token: a, body: { ...THUMB, action: "remove" } });
  assert.deepEqual(removed.json, { status: "removed" });
  assert.deepEqual((await call(w, "GET", FEEDBACK_URL, { token: a })).json, { feedback: [] });
  assert.equal(rows().length, 1);
  // Stored rows hold ids, kind, value, reason and time: no card text, no free text.
  assert.deepEqual(Object.keys(rows()[0]!).filter((k) => k !== "tenantId" && k !== "_id").sort(), ["cardId", "cardKind", "counsellorId", "createdAt", "sessionId", "studentId", "updatedAt", "value"]);
});

test("T-050 api: a thumb on a session that belongs to another student is the same 404; a live session with no row yet is allowed", async () => {
  const { w } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  await seedConsent(w, "tenant-a", "other-student");
  const before = rawAll(w.fakeDb);
  const post = await call(w, "POST", `/v1/students/other-student/sessions/${SESSION}/cards/feedback`, { token: a, body: THUMB });
  const get = await call(w, "GET", `/v1/students/other-student/sessions/${SESSION}/cards/feedback`, { token: a });
  for (const res of [post, get]) {
    assert.equal(res.status, 404, res.body);
    assert.deepEqual(res.json, { error: "not_found" });
  }
  assert.deepEqual(rawAll(w.fakeDb), before);
  const live = await call(w, "POST", `/v1/students/${STUDENT}/sessions/not-yet-written/cards/feedback`, { token: a, body: THUMB });
  assert.equal(live.status, 200, live.body);
});

test("T-050 api: bad thumb bodies are 400 before any Db access (bad card id, kind, action, reason, free text, client ts, body counsellorId, bad JSON); the read refuses a bad path", async () => {
  const { w } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const before = rawAll(w.fakeDb);
  w.calls.db.length = 0;
  for (const body of [
    { ...THUMB, cardId: "not-a-card" },
    { ...THUMB, cardKind: "other" },
    { cardId: CARD_ID, action: "up" },
    { ...THUMB, action: "love" },
    { ...THUMB, reason: "because the student seemed bored" },
    { ...THUMB, note: "already covered" },
    { ...THUMB, ts: 1 },
    { ...THUMB, counsellorId: "someone-else" },
    "{not json",
  ]) {
    const res = await call(w, "POST", FEEDBACK_URL, { token: a, body });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(w.calls.db, [], "every 400 happened before the Db was requested");
  assert.deepEqual(rawAll(w.fakeDb), before);
  assert.equal((await call(w, "GET", `/v1/students/-bad/sessions/${SESSION}/cards/feedback`, { token: a })).status, 400);
});

test("T-050 api: the read has the same consent and fence refusals as the write", async () => {
  const { w } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  plantFence(w, "tenant-a");
  const res = await call(w, "GET", FEEDBACK_URL, { token: a });
  assert.equal(res.status, 403);
  assert.equal(res.body, '{"error":"consent_required"}');
  const none = world({ cards: { provider: cardsProvider(), skillsDir: SKILLS_DIR } });
  const noConsent = await call(none, "GET", FEEDBACK_URL, { token: a });
  assert.equal(noConsent.body, '{"error":"consent_required"}');
});

test("T-010 api: bad bodies and path ids are 400 with issue paths only, before any provider call or Db access", async () => {
  const { w, planner } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const turn = START_BODY.turns[0]!;
  const many = Array.from({ length: 201 }, (_, i) => ({ ...turn, turnId: `m${i}`, ts: i + 1 }));
  const bodies: [string, unknown][] = [
    ["empty turns", { turns: [] }],
    ["missing turns", {}],
    ["over 200 turns", { turns: many }],
    ["duplicate turnId", { turns: [turn, { ...turn, ts: 9 }] }],
    ["quiet not boolean", { turns: START_BODY.turns, quiet: "yes" }],
    ["body studentId", { turns: START_BODY.turns, studentId: "someone-else" }],
    ["body sessionId", { turns: START_BODY.turns, sessionId: "other-session" }],
    ["not json", "{not json"],
  ];
  for (const [label, body] of bodies) {
    const res = await call(w, "POST", CARDS_URL, { token: a, body });
    assert.equal(res.status, 400, label);
    assert.doesNotMatch(res.body, /someone-else|other-session|I want to study/, `${label}: issue paths only, never values`);
  }
  for (const id of ["-bad", "a%2Fb", "x".repeat(129)]) {
    for (const [method, path, body] of [
      ["GET", `/v1/students/${id}/pre-brief`, undefined],
      ["POST", `/v1/students/${id}/sessions/${SESSION}/cards`, { turns: START_BODY.turns }],
      ["POST", `/v1/students/${STUDENT}/sessions/${id}/cards/feedback`, { cardId: CARD_ID, action: "up" }],
    ] as const) {
      assert.equal((await call(w, method, path, { token: a, body })).status, 400, `${method} ${path.slice(0, 50)}`);
    }
  }
  assert.equal(planner.calls.length, 0);
  assert.deepEqual(w.calls, { db: [], graph: [] });
});

test("T-010 api: a crisis turn is 200 'escalated' with no card and no provider call (English and Devanagari), writing nothing", async () => {
  const { w, planner } = await approvedWorld();
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const before = rawAll(w.fakeDb);
  for (const t of [
    { turnId: "t4", speaker: "student", lang: "en", text: "Honestly I just want to kill myself.", translatedText: "Honestly I just want to kill myself.", ts: 4 },
    { turnId: "t4", speaker: "student", lang: "hi", text: "मैं मरना चाहता हूं, अब कुछ अच्छा नहीं लगता", translatedText: "", ts: 4 },
  ]) {
    const res = await call(w, "POST", CARDS_URL, { token: a, body: { turns: [...START_BODY.turns, t] } });
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.status, "escalated");
    assert.deepEqual(res.json.cards, []);
  }
  assert.equal(planner.calls.length, 0);
  assert.deepEqual(rawAll(w.fakeDb), before);
});

test("T-010 api: unconfigured cards is 503 cards_unavailable only after the body is valid and before any Db access", async () => {
  const w = world();
  await seedConsent(w, "tenant-a");
  w.calls.db.length = 0;
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const off = await call(w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } });
  assert.equal(off.status, 503);
  assert.deepEqual(off.json, { error: "cards_unavailable" });
  assert.equal((await call(w, "POST", CARDS_URL, { token: a, body: { turns: [] } })).status, 400, "a bad body is still 400 when unconfigured");
  assert.deepEqual(w.calls.db, [], "no Db was requested");
  // The pre-brief and feedback routes need no provider: they do not depend on the cards wiring.
  assert.equal((await call(w, "GET", PRE_BRIEF_URL, { token: a })).status, 200);
  assert.equal((await call(w, "POST", FEEDBACK_URL, { token: a, body: THUMB })).status, 200, "feedback needs no cards provider");
});

test("T-010 api: knowledge outages degrade to 'unavailable' and never produce an uncited evidence card; a working KB carries its citation through", async () => {
  for (const [label, reply] of [
    ["asker throws", new Error("kb down")],
    ["status unavailable", { status: "unavailable" as const, reason: "timeout", detail: "synthetic" }],
    ["ok with no citations", { status: "ok" as const, answer: "uncited answer", citations: { internal: [], web: [] } }],
  ] as const) {
    const kb = new FakeKb(reply);
    const { w } = await approvedWorld({ provider: cardsProvider({ planner: makePlanner({ alwaysKb: true }) }), kb });
    const res = await call(w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
    assert.equal(res.status, 200, `${label}: ${res.body}`);
    assert.equal(res.json.knowledge, "unavailable", label);
    assert.equal(kb.queries.length, 1, `${label}: the KB was asked`);
    assert.doesNotMatch(res.body, /Published tuition/, `${label}: no kb evidence card is shown`);
    for (const c of res.json.cards as { sources: { type: string }[] }[]) assert.ok(c.sources.every((s) => s.type !== "kb"), label);
  }
  // No KB wired at all, and a planner that cites a kb source anyway: dropped, knowledge not_configured.
  const bare = await approvedWorld({ provider: cardsProvider({ planner: makePlanner({ alwaysKb: true }) }) });
  const none = await call(bare.w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
  assert.equal(none.status, 200, none.body);
  assert.equal(none.json.knowledge, "not_configured");
  assert.doesNotMatch(none.body, /Published tuition/);
  // A working KB: the evidence card is shown WITH its kb citation id.
  const kb = new FakeKb(KB_OK);
  const ok = await approvedWorld({ kb });
  const shown = await call(ok.w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
  assert.equal(shown.json.knowledge, "ok");
  const evidence = (shown.json.cards as { type: string; sources: { type: string; id: string }[] }[]).filter((c) => c.sources.some((s) => s.type === "kb"));
  assert.ok(evidence.length >= 1 && evidence.every((c) => c.sources.some((s) => s.type === "kb" && s.id === FEE_PAGE)), shown.body);
});

test("T-010 api: the semantic verifier is mandatory through the API: with no usable verdict no card is shown", async () => {
  for (const verifier of [{}, { decisions: [] }] as const) {
    const { w, planner } = await approvedWorld({ provider: cardsProvider({ verifier }) });
    const res = await call(w, "POST", CARDS_URL, { token: await as("tenant-a", "counsellor-1", "counsellor"), body: { turns: START_BODY.turns } });
    assert.equal(res.status, 200, res.body);
    assert.deepEqual(res.json.cards, [], "unjudged model cards never release");
    const reasons = (res.json.dropped as { reason: string }[]).map((d) => d.reason);
    assert.ok(reasons.includes("verifier_rejected"), `dropped: ${reasons}`);
    assert.ok(verifierCalls(planner).length >= 1);
  }
});

test("T-010 api: provider failures map to fixed bodies on the cards routes only (AbortError 503 cards_deadline, AI down is the engine's 200 body)", async () => {
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const abort = await approvedWorld({
    provider: cardsProvider({
      planner: () => {
        throw new DOMException("Card execution cancelled.", "AbortError");
      },
    }),
  });
  const timedOut = await call(abort.w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } });
  assert.equal(timedOut.status, 503, timedOut.body);
  assert.deepEqual(timedOut.json, { error: "cards_deadline" });
  assert.equal(abort.w.logs.at(-1)?.route, "liveCards");

  const down = await approvedWorld({
    provider: cardsProvider({
      planner: () => {
        throw new AiUnavailableError(["mock"], 1, "Error");
      },
    }),
  });
  const aiDown = await call(down.w, "POST", CARDS_URL, { token: a, body: { turns: START_BODY.turns } });
  assert.equal(aiDown.status, 200, aiDown.body);
  assert.equal(aiDown.json.status, "ai_unavailable");
  assert.deepEqual(aiDown.json.cards, []);
});

test("T-010 api: the new error mappings are scoped to the cards routes; other routes keep their old behaviour (AbortError / feedback-name stay 500), authorization_refused is a constant 403 everywhere", async () => {
  const mk = (err: () => Error) => world({ graphForTenant: () => { throw err(); } });
  const a = await as("tenant-a", "counsellor-1", "counsellor");
  const scribeUrl = `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`;
  const unavailable = () => Object.assign(new Error("secret detail"), { name: "CardFeedbackUnavailableError" });
  for (const make of [() => new DOMException("cancelled", "AbortError"), unavailable]) {
    const w = mk(make);
    const res = await call(w, "POST", scribeUrl, { token: a, body: START_BODY });
    assert.equal(res.status, 500, "a non-cards route is NOT remapped");
    assert.deepEqual(res.json, { error: "internal" });
    assert.equal(w.logs.at(-1)?.route, "startScribe");
  }
  const refused = mk(() => new ProviderAuthorizationRefusedError());
  const res = await call(refused, "POST", scribeUrl, { token: a, body: START_BODY });
  assert.equal(res.status, 403);
  assert.deepEqual(res.json, { error: "authorization_refused" });
});

test("T-010 api: startApi wires the cards routes to the counsellor provider and the injected KB (outcome over real HTTP); no kb means knowledge not_configured", async () => {
  // The third variant sets VC_TEXT_CHAIN: the student surfaces then run on a (synthetic Ollama) chain, and the cards must STILL use the injected counsellor provider.
  for (const [withKb, chain] of [[true, false], [false, false], [true, true]] as const) {
    const fake = createFakeMongoClient();
    getVcDb(fake.client); // creates the virtual_counsellor fake db, as world() does
    const scoped = tenantScopedDb(fake.dbFor(VC_DB_NAME) as unknown as Parameters<typeof tenantScopedDb>[0], "tenant-a");
    await scoped.collection(COLLECTION_NAMES.consents).insertOne({
      _id: `consent-${STUDENT}`,
      studentId: STUDENT,
      guardianConsent: true,
      purposes: ["profile_synthesis"],
      recordedAt: "2026-09-01T00:00:00.000Z",
      minor: true,
    } as never);
    await scoped.collection(COLLECTION_NAMES.facts).insertOne({
      _id: "f-dest",
      studentId: STUDENT,
      key: "targetCountry",
      value: "Canada",
      source: { type: "transcript", quote: "synthetic", turnId: "prior-t1" },
      confidence: 0.9,
      validFrom: "2026-09-01T00:00:00.000Z",
      purposeTags: ["profile_synthesis"],
      sensitivity: "low",
      active: true,
    } as never);
    const provider = cardsProvider();
    const kb = new FakeKb(KB_OK);
    const api = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", ...(chain ? CHAIN_ENV : {}) },
      { clientFactory: () => fake.client, http: { port: 0, verifier, provider, skillsDir: SKILLS_DIR, ...(withKb ? { kb } : {}) } },
    );
    try {
      const headers = { authorization: `Bearer ${await as("tenant-a", "counsellor-1", "counsellor")}`, "content-type": "application/json" };
      const res = await fetch(`http://127.0.0.1:${api.port}${CARDS_URL}`, { method: "POST", headers, body: JSON.stringify({ turns: START_BODY.turns }) });
      assert.equal(res.status, 200);
      const json = (await res.json()) as AnyDoc;
      assert.equal(json.status, "ok", `chain=${chain}`);
      assert.equal(plannerCalls(provider).length, 1, `the injected counsellor provider served the request (chain=${chain})`);
      assert.equal(json.knowledge, withKb ? "ok" : "not_configured");
      assert.equal(kb.queries.length, withKb ? 1 : 0);
      if (withKb) assert.ok((json.cards as { sources: { type: string }[] }[]).some((c) => c.sources.some((s) => s.type === "kb")));
      else assert.ok((json.cards as { sources: { type: string }[] }[]).every((c) => c.sources.every((s) => s.type !== "kb")));
      const brief = await fetch(`http://127.0.0.1:${api.port}${PRE_BRIEF_URL}`, { headers });
      assert.equal(brief.status, 200);
      assert.deepEqual([...new Set(fake.dbCalls)], ["virtual_counsellor"]);
    } finally {
      await api.stop();
    }
  }
});

// ---------------------------------------------------------------------------
// OpenAPI
// ---------------------------------------------------------------------------

test("T-025 api: the OpenAPI document is public and matches the route table (method, path, roles) in both directions", async () => {
  const w = world();
  const res = await call(w, "GET", "/v1/openapi.json");
  assert.equal(res.status, 200);
  assert.equal(res.json.openapi, "3.1.0");
  const doc = new Set<string>();
  for (const [path, ops] of Object.entries(OPENAPI_DOCUMENT.paths)) {
    for (const [method, op] of Object.entries(ops as Record<string, { "x-roles": readonly string[] }>)) {
      doc.add(`${method.toUpperCase()} ${path} [${[...op["x-roles"]].join(",")}]`);
    }
  }
  const table = new Set(API_ROUTES.map((r) => `${r.method} ${r.path} [${r.roles === "public" ? "" : r.roles.join(",")}]`));
  assert.deepEqual([...doc].sort(), [...table].sort());
  assert.deepEqual(w.calls, { db: [], graph: [] });
});

// ---------------------------------------------------------------------------
// node:http adapter and startApi (loopback 127.0.0.1 only)
// ---------------------------------------------------------------------------

test("T-025 api: the node:http adapter serves on loopback, answers 401 and refuses a body over 1 MiB with 413", async () => {
  const w = world();
  const server = createApiServer(w.handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    const doc = await fetch(`${base}/v1/openapi.json`);
    assert.equal(doc.status, 200);
    assert.equal(doc.headers.get("cache-control"), "no-store");
    const anon = await fetch(`${base}/v1/students/${STUDENT}/export`);
    assert.equal(anon.status, 401);
    const big = await fetch(`${base}/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, {
      method: "POST",
      headers: { authorization: `Bearer ${await as("tenant-a", "c1", "counsellor")}`, "content-type": "application/json" },
      body: "x".repeat(1024 * 1024 + 10),
    });
    assert.equal(big.status, 413);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("T-025 api: startApi serves HTTP only when asked, on virtual_counsellor only, and stop() closes the server", async () => {
  const fake = createFakeMongoClient();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored" },
    { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR } },
  );
  try {
    assert.ok(api.port && api.port > 0);
    const res = await fetch(`http://127.0.0.1:${api.port}/v1/openapi.json`);
    assert.equal(res.status, 200);
    assert.deepEqual([...new Set(fake.dbCalls)], ["virtual_counsellor"]);
  } finally {
    await api.stop();
  }
  await assert.rejects(fetch(`http://127.0.0.1:${api.port}/v1/openapi.json`));
});

test("T-025 api: startApi with http refuses a missing JWT configuration before connecting", async () => {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  await assert.rejects(
    startApi({ MONGODB_URL: "mongodb://fake-host/ignored" }, { clientFactory: () => fake.client, http: { port: 0, provider: mockProvider() } }),
    /VC_JWT_ISSUER/,
  );
  assert.equal(connected, 0);
});

test("T046 verified JWT edit provenance is identical in raw KG API profile and approved webhook", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  await scribeToApproval(w, "tenant-a");
  const token = await as("tenant-a", " actual-jwt-counsellor ", "counsellor");
  const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  const seen = await call(w, "GET", `${base}/approval`, { token });
  const original = seen.json.request.facts.find((f: AnyDoc) => f.key === "targetCountry");
  const body = { action: "per_fact", facts: [{ key: "targetCountry", decision: "edit", value: "Japan" }, { key: "budget_inr_per_year", decision: "approve" }], summary: "withhold" };
  const decided = await call(w, "POST", `${base}/approval`, { token, body });
  assert.equal(decided.status, 200, decided.body);
  const raw = w.fakeDb.collection<any>("facts").all().find((f) => f.tenantId === "tenant-a" && f.key === "targetCountry" && f.active)!;
  assert.equal(raw.source.type, "counsellor-edit"); assert.equal(raw.source.counsellorId, " actual-jwt-counsellor "); assert.deepEqual(raw.source.editedFrom, original.source);
  const claim = w.fakeDb.collection<any>("scribe_resolutions").all()[0]!; assert.deepEqual(claim.approvalMetadata, { counsellorId: " actual-jwt-counsellor ", editedAt: raw.source.editedAt });
  const profile = await call(w, "GET", `/v1/students/${STUDENT}/profile?purpose=profile_synthesis`, { token });
  assert.equal(profile.status, 200); assert.ok(profile.body.includes(JSON.stringify(raw.source.counsellorId))); assert.match(profile.body, /counsellor-edit/); assert.match(profile.body, /actual-jwt-counsellor/);
  const events = await outbox.list(); const event = events.find((r) => (r.event as any).data.fact.key === "targetCountry")!.event as any;
  assert.deepEqual(event.data.fact.source, raw.source); assert.equal(event.data.fact.value, "Japan");
  const snapshot = JSON.stringify(w.fakeDb.collection<any>("facts").all());
  const replay = await call(w, "POST", `${base}/approval`, { token: await as("tenant-a", "different-caller", "counsellor"), body });
  assert.equal(replay.json.kind, "already_resolved"); assert.equal(JSON.stringify(w.fakeDb.collection<any>("facts").all()), snapshot); assert.equal((await outbox.list()).length, events.length);
});

test("T046 forged body actor time and nested provenance refuse before actual claim or write", async () => {
  const w = world(); await scribeToApproval(w, "tenant-a");
  const token = await as("tenant-a", "verified-not-body", "counsellor"); const base = `/v1/students/${STUDENT}/sessions/${SESSION}`;
  for (const body of [{ action: "approve", counsellorId: "FORGED_BODY", editedAt: "2026-09-30T00:00:00.000Z" }, { action: "per_fact", facts: [{ key: "targetCountry", decision: "edit", value: "Japan", source: { type: "profile", id: "FORGED_SOURCE" } }, { key: "budget_inr_per_year", decision: "approve" }], summary: "withhold" }]) {
    assert.equal((await call(w, "POST", `${base}/approval`, { token, body })).status, 400);
    assert.equal(w.fakeDb.collection<any>("facts").size(), 0); assert.equal(w.fakeDb.collection<any>("scribe_resolutions").size(), 0);
  }
});
test("T047 signed JWT ordinary no-consent start leaves every personal collection empty", async () => {
  const w = world();
  const token = await as("tenant-a", "privacy-counsellor", "counsellor");
  const response = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, { token, body: START_BODY });
  assert.equal(response.status, 200, response.body);
  assert.equal(response.json.kind, "done");
  assert.equal(response.json.result.status, "refused");
  assert.deepEqual(Object.fromEntries(Object.entries(rawAll(w.fakeDb)).map(([key, docs]) => [key, docs.length])), Object.fromEntries(Object.keys(rawAll(w.fakeDb)).map(key => [key, 0])));
});

test("T047 signed JWT same IDs in two tenants produce only minimal unrouted record-only crisis flags", async () => {
  const w = world();
  const text = "I want to kill myself";
  const body = { ...START_BODY, turns: [{ ...START_BODY.turns[0]!, text, translatedText: text }] };
  for (const tenantId of ["tenant-a", "tenant-b"]) {
    const token = await as(tenantId, "privacy-counsellor", "counsellor");
    const response = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, { token, body });
    assert.equal(response.status, 200, response.body);
    assert.equal(response.json.result.status, "escalated");
    assert.equal(response.json.result.escalation.type, "guard_only");
    assert.deepEqual(response.json.result.escalation.turnIds, ["t1"]);
    assert.equal(response.body.includes(text), false);
    assert.equal(response.body.includes("matched"), false);
    const notifications = w.fakeDb.collection<any>("escalation_notifications").all().filter(doc => doc.tenantId === tenantId);
    assert.equal(notifications.length, 2);
    assert.ok(notifications.every(doc => doc.studentId === STUDENT && doc.sessionId === SESSION && doc._id.startsWith(`${tenantId}:`) && doc.recipient.role === "unrouted" && doc.channel === "record_only" && doc.reason === "guard_crisis" && doc.matched.length === 0));
  }
  for (const name of ["sessions", "session_transcripts", "facts", "edges", "scribe_checkpoints", "scribe_checkpoint_writes", "crisis_flag_reviews", "scribe_resolutions"]) assert.equal(w.fakeDb.collection<any>(name).all().length, 0, name);
});
test("T047 actual startup trusted recipient factory binds signed JWT tenant and replay keeps raw minimal records", async () => {
  const fake = createFakeMongoClient();
  const provider = mockProvider();
  const tenants: string[] = [];
  const api = await startApi({ MONGODB_URL: "mongodb://fake-host/ignored" }, {
    clientFactory: () => fake.client, http: { port: 0, verifier, provider, skillsDir: SKILLS_DIR,
      escalationForTenant: tenantId => {
        tenants.push(tenantId);
        return { recipients: async () => ({ adminIds: [`admin-${tenantId}`], counsellorIds: [`counsellor-${tenantId}`] }),
          classifier: { provider, skillPrompt: "synthetic classifier", config: { model: "synthetic", timeoutMs: 50, sampleRates: { latin: 1, devanagari: 1, other: 1 } } },
        };
      },
    },
  });
  try {
    const endpoint = `http://127.0.0.1:${api.port}/v1/students/${STUDENT}/sessions/${SESSION}/scribe`;
    const text = "I want to kill myself";
    const body = { ...START_BODY, turns: [{ ...START_BODY.turns[0]!, text, translatedText: text }] };
    for (const tenantId of ["tenant-a", "tenant-b", "tenant-a"]) {
      const response = await fetch(endpoint, { method: "POST", headers: { authorization: `Bearer ${await as(tenantId, "counsellor", "counsellor")}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      assert.equal(response.status, 200);
      const outcome = await response.json() as AnyDoc;
      assert.equal(outcome.result.escalation.type, "guard_only");
      assert.equal(JSON.stringify(outcome).includes(text), false);
    }
    assert.deepEqual(tenants, ["tenant-a", "tenant-b"], "factory sees only verified tenant and graph is cached");
    const raw = fake.dbFor(VC_DB_NAME);
    const notifications = raw.collection<any>("escalation_notifications").all();
    assert.equal(notifications.length, 4, "replay inserts no duplicate notification");
    for (const tenantId of ["tenant-a", "tenant-b"]) {
      const rows = notifications.filter(doc => doc.tenantId === tenantId);
      assert.deepEqual(rows.map(doc => doc.recipient.id).sort(), [`admin-${tenantId}`, `counsellor-${tenantId}`]);
      assert.ok(rows.every(doc => doc._id.startsWith(`${tenantId}:`) && doc.studentId === STUDENT && doc.sessionId === SESSION && doc.matched.length === 0 && doc.channel === "record_only"));
    }
    assert.equal(provider.calls.length, 0);
    for (const name of ["sessions", "session_transcripts", "facts", "edges", "scribe_checkpoints", "scribe_checkpoint_writes", "crisis_flag_reviews"]) assert.equal(raw.collection<any>(name).all().length, 0, name);
  } finally { await api.stop(); }
});

// ---------------------------------------------------------------------------
// ISS-t-034-concern-hook: concern.flagged emission (B20 concern level, B21 "Events")
// ---------------------------------------------------------------------------

const CONCERN_TEXT = "Honestly, so much pressure I can't cope, everything feels like too much right now.";
const CONCERN_TURN = { turnId: "t4", speaker: "student", lang: "en", text: CONCERN_TEXT, translatedText: CONCERN_TEXT, ts: 4 };
const CONCERN_BODY = { ...START_BODY, turns: [...START_BODY.turns, CONCERN_TURN] };

async function startConcernSession(w: World, tenant: string, body: unknown = CONCERN_BODY, consent = true) {
  if (consent) await seedConsent(w, tenant);
  return call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, {
    token: await as(tenant, "counsellor-1", "counsellor"),
    body,
  });
}

const concernEvents = async (outbox: InMemoryWebhookOutbox) =>
  (await outbox.list()).map((r) => r.event).filter((e) => e.type === "concern.flagged") as (WebhookEvent & { type: "concern.flagged" })[];

test("ISS-t-034-concern-hook api: a recorded session concern enqueues exactly one concern.flagged event (no quote, tenant-stamped); a replay enqueues nothing more", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  const first = await startConcernSession(w, "tenant-a");
  assert.equal(first.status, 200, first.body);
  assert.equal(first.json.kind, "awaiting_approval", "a concern does not stop the scribe (D-020)");

  const events = await concernEvents(outbox);
  assert.equal(events.length, 1, "exactly one concern.flagged for one flagged turn");
  const [event] = events;
  assert.equal(event!.tenantId, "tenant-a");
  assert.deepEqual(Object.keys(event!.data).sort(), ["matched", "message", "sessionId", "studentId", "turnId"]);
  assert.equal(event!.data.studentId, STUDENT);
  assert.equal(event!.data.sessionId, SESSION);
  assert.equal(event!.data.turnId, "t4");
  assert.equal(JSON.stringify(event).includes("can't cope"), false, "no transcript text in the webhook");
  assert.ok((await outbox.list()).every((r) => r.destinationUrl === "http://client.invalid/hook"));

  const replay = await call(w, "POST", `/v1/students/${STUDENT}/sessions/${SESSION}/scribe`, {
    token: await as("tenant-a", "counsellor-1", "counsellor"),
    body: CONCERN_BODY,
  });
  assert.equal(replay.status, 200, replay.body);
  assert.equal((await concernEvents(outbox)).length, 1, "a replayed start never double-enqueues");
});

test("ISS-t-034-concern-hook api: a session with no concern, or one the consent gate refuses, enqueues no concern.flagged event", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  const clean = await startConcernSession(w, "tenant-a", START_BODY);
  assert.equal(clean.status, 200, clean.body);
  assert.equal((await outbox.list()).length, 0, "nothing at all is enqueued at scribe start when nothing was flagged");

  const w2 = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  const refused = await startConcernSession(w2, "tenant-a", CONCERN_BODY, false);
  assert.equal(refused.status, 200, refused.body);
  assert.equal(refused.json.kind, "done", "no consent -> refused");
  assert.equal((await outbox.list()).length, 0, "B4: a consent-refused session emits nothing");
});

test("ISS-t-034-concern-hook api: concern events go to the verified tenant's own outbox only", async () => {
  const outboxes = new Map<string, InMemoryWebhookOutbox>([["tenant-a", new InMemoryWebhookOutbox()], ["tenant-b", new InMemoryWebhookOutbox()]]);
  const w = world({ webhooks: { outboxForTenant: (t) => outboxes.get(t)!, destinationUrl: "http://client.invalid/hook" } });
  const res = await startConcernSession(w, "tenant-b");
  assert.equal(res.status, 200, res.body);
  assert.equal((await concernEvents(outboxes.get("tenant-a")!)).length, 0, "tenant-a's outbox is untouched");
  const b = await concernEvents(outboxes.get("tenant-b")!);
  assert.equal(b.length, 1);
  assert.equal(b[0]!.tenantId, "tenant-b");
});

test("ISS-t-034-concern-hook api: with no webhooks configured a concern session runs exactly as before, and an enqueue failure is logged but never fails the start", async () => {
  const w = world();
  const plain = await startConcernSession(w, "tenant-a");
  assert.equal(plain.status, 200, plain.body);
  assert.equal(plain.json.kind, "awaiting_approval");

  const failingOutbox: WebhookOutbox = {
    enqueue: async () => { throw new Error("boom: destination store unavailable"); },
    get: async () => undefined,
    update: async () => { throw new Error("unused"); },
    list: async () => [],
  };
  const w2 = world({ webhooks: { outboxForTenant: () => failingOutbox, destinationUrl: "http://client.invalid/hook" } });
  const res = await startConcernSession(w2, "tenant-a");
  assert.equal(res.status, 200, res.body);
  assert.equal(res.json.kind, "awaiting_approval", "the concern write itself is unaffected");
  assert.ok(w2.logs.some((l) => l.event === "api_request_failed" && l.route === "startScribe" && l.error.startsWith("webhook_enqueue_failed:")));
});

test("ISS-t-034-concern-hook api: a concern read-back that throws is logged (webhook_readback_failed) and recorded as a recoverable gap, and the start still answers 200", async () => {
  const outbox = new InMemoryWebhookOutbox();
  const gapLedger = new InMemoryWebhookEmitGapLedger();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook", gapsForTenant: () => gapLedger } });
  // Fail ONLY readStudentConcerns' own query (rel: concern_flagged); the concern write is upsert-only.
  const edges = w.fakeDb.collection<{ _id: string }>("edges");
  const originalFind = edges.find.bind(edges);
  edges.find = ((...args: Parameters<typeof originalFind>) => {
    if ((args[0] as { rel?: string } | undefined)?.rel === "concern_flagged") throw new Error("boom: edges read unavailable");
    return originalFind(...args);
  }) as typeof edges.find;

  const res = await startConcernSession(w, "tenant-a");
  assert.equal(res.status, 200, res.body);
  assert.equal(res.json.kind, "awaiting_approval", "the scribe run itself already succeeded");
  assert.equal((await outbox.list()).length, 0, "nothing could be built from a failed read");
  assert.ok(w.logs.some((l) => l.event === "api_request_failed" && l.route === "startScribe" && l.error.startsWith("webhook_readback_failed:")));
  const gaps = await gapLedger.list();
  assert.equal(gaps.length, 1, "one recoverable gap row for the session");
  assert.equal(gaps[0]!.kind, "readback-gap");
  assert.equal(gaps[0]!.studentId, STUDENT);
  assert.equal(gaps[0]!.sessionId, SESSION);
  assert.ok(gaps[0]!.detail.startsWith("concern-readback-failed:"));
});

test("ISS-t-034-concern-hook api: a fenced student's start announces nothing, even when concern edges from an earlier run are still stored", async () => {
  let outbox = new InMemoryWebhookOutbox();
  const w = world({ webhooks: { outboxForTenant: () => outbox, destinationUrl: "http://client.invalid/hook" } });
  const first = await startConcernSession(w, "tenant-a");
  assert.equal(first.json.kind, "awaiting_approval", first.body);
  assert.equal((await concernEvents(outbox)).length, 1, "precondition: the concern edge is stored and was announced once");

  // A B15 erasure fence goes up before the (replayed) start; the stored concern edge is still there.
  await tenantScopedDb(w.fakeDb as unknown as Parameters<typeof tenantScopedDb>[0], "tenant-a")
    .collection(COLLECTION_NAMES.erasure_fences)
    .insertOne({ _id: erasureFenceKey(STUDENT), createdAt: new Date().toISOString() } as never);
  outbox = new InMemoryWebhookOutbox();

  const fenced = await startConcernSession(w, "tenant-a", CONCERN_BODY, false);
  assert.equal(fenced.status, 200, fenced.body);
  assert.equal(fenced.json.kind, "fenced", fenced.body);
  assert.equal((await outbox.list()).length, 0, "a fenced start emits no webhook event (B15)");
});
test("w1-erasure-outbox E3 api: a never-confirmed pending request older than the TTL no longer holds the student's slot (201), a fresh one still does (409), and an unconfigured workflow keeps refusing (fail safe)", async () => {
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const post = (w: World) => call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } });
  const backdate = async (w: World) => {
    const requests = w.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_requests);
    const [open] = requests.all();
    await requests.updateOne({ _id: open!._id }, { $set: { requestedAt: new Date(Date.now() - 2 * ERASURE_PENDING_TTL_MS).toISOString() } });
    return open!._id;
  };

  const w = world();
  const first = await post(w);
  assert.equal(first.status, 201, first.body);
  assert.equal((await post(w)).status, 409, "a fresh pending request holds the slot");
  const oldId = await backdate(w);
  const second = await post(w);
  assert.equal(second.status, 201, second.body);
  assert.notEqual(second.json.requestId, first.json.requestId);
  const closed = w.fakeDb.collection<AnyDoc>(COLLECTION_NAMES.erasure_requests).all().find((r) => r._id === oldId);
  assert.equal(closed?.status, "expired");
  assert.equal(closed?.studentId, undefined, "the clear student id is gone from the expired row");

  const bare = world({ erasureConfig: undefined });
  assert.equal((await post(bare)).status, 201);
  await backdate(bare);
  const refused = await post(bare);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.json, { error: "erasure_already_open" });
});

// ---------------------------------------------------------------------------
// Round 6 B1: the erasure ROUTES reach the guest log (the route's store is tenant-scoped; the guest log is not)
// ---------------------------------------------------------------------------

const GUEST_ROUTE_KEY = "synthetic-claim-key-for-route-test-0123456789";
async function guestErasureWorld(overrides: Partial<ApiDeps>) {
  const holder: { w?: World } = {};
  const w = world({ erasureConfig: () => ({ auditHmacKey: TEST_ERASURE_CONFIG.auditHmacKey, autoDelete: true }), guestLogDb: () => guestLogOnlyDb(holder.w!.rawDb), ...overrides });
  holder.w = w;
  await scribeToApproval(w, "tenant-a");
  const log = w.fakeDb.collection<Record<string, unknown> & { _id: string }>(COLLECTION_NAMES.guest_chat_log);
  const chat = "ChatAAAAAAAAAAAAAAAAAAAA";
  const mine = guestClaimedBy(GUEST_ROUTE_KEY, "tenant-a", STUDENT);
  log.seed({ _id: `${chat}:0`, chatId: chat, seq: 0, tenant: "tenant-a", state: "ok", lang: "en", crisis: false, at: new Date(), claimedBy: mine, claimedAt: new Date(), q: "RAW-QUESTION", a: "RAW-ANSWER" });
  log.seed({ _id: `tenant-a:${chat}:-1`, chatId: `claim:tenant-a:${chat}`, seq: -1, tenant: "tenant-a", state: "claimed", lang: "", crisis: false, at: new Date(), claimedBy: mine, claimedAt: new Date() });
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const requestId = (await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json.requestId as string;
  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  const done = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: first.json.confirmToken } });
  return { w, log, chat, done };
}

test("B1 api: the reconfirm route's erasure strips the guest chat the student claimed and tombstones its marker, through the tenant-scoped store", async () => {
  const { log, chat, done } = await guestErasureWorld({ guestClaimKey: GUEST_ROUTE_KEY });
  assert.equal(done.status, 200, done.body);
  assert.equal(done.json.status, "completed");
  const row = log.all().find((r) => r._id === `${chat}:0`)!;
  assert.ok(!("q" in row) && !("a" in row) && row.claimedBy === "erased", "no raw text, linked to erased, not to the student");
  const tomb = log.all().find((r) => r._id === `tenant-a:${chat}:-1`)!;
  assert.equal(tomb.claimedBy, "erased");
  assert.equal(tomb.state, "erased");
});

test("B1 api: with no claim key and markers present the route logs guest_claims_present_without_key through the same path", async () => {
  const { w, done } = await guestErasureWorld({});
  assert.equal(done.status, 200, done.body);
  assert.ok(w.logs.some((l) => l.event === "guest_claims_present_without_key"));
});

test("N1 api: a guestLogDb factory that throws (what guestLogOnlyDb does for a scoped handle) gives the retryable erasure_incomplete receipt with a guest_log_db_required line, not an internal error", async () => {
  const { done } = await guestErasureWorld({ guestClaimKey: GUEST_ROUTE_KEY, guestLogDb: () => { throw new Error("guestLogOnlyDb: needs an unscoped Db"); } });
  assert.equal(done.status, 500, done.body);
  assert.equal(done.json.error, "erasure_incomplete");
  const lines = ((done.json.receipt as any).collections as any[]);
  const guest = lines.find((l) => l.collection === COLLECTION_NAMES.guest_chat_log);
  assert.ok(guest && guest.outcome === "failed" && guest.error === "guest_log_db_required");
});

// 28 Dec (feature 26): the erasure route removes the student's test-student mark when the API is wired with testMarks (through the real route and erasureOptions).
async function testMarkWorld(wired: boolean) {
  const holder: { w?: World } = {};
  const hmac = "synthetic-usage-hmac-key-0123456789-abcdef";
  const keyOf = (site: string, id: string) => studentKeyOf(hmac, site, id);
  const w = world({
    erasureConfig: () => ({ auditHmacKey: TEST_ERASURE_CONFIG.auditHmacKey, autoDelete: true }),
    ...(wired ? { testMarks: { keyOf, db: () => holder.w!.rawDb } } : {}),
  });
  holder.w = w;
  await scribeToApproval(w, "tenant-a");
  const marks = w.fakeDb.collection<Record<string, unknown> & { _id: string }>(COLLECTION_NAMES.test_accounts);
  const mine = keyOf("tenant-a", STUDENT);
  const other = keyOf("tenant-a", "student-other");
  marks.seed({ _id: `tenant-a:${mine}`, siteId: "tenant-a", studentKey: mine, markedBy: "viewer-1", at: new Date() });
  marks.seed({ _id: `tenant-a:${other}`, siteId: "tenant-a", studentKey: other, markedBy: "viewer-1", at: new Date() });
  const counsellor = await as("tenant-a", "counsellor-1", "counsellor");
  const requestId = (await call(w, "POST", `/v1/students/${STUDENT}/erasure-requests`, { token: counsellor, body: { reason: "student_request" } })).json.requestId as string;
  const first = await call(w, "POST", `/v1/erasure-requests/${requestId}/confirm`, { token: counsellor });
  const done = await call(w, "POST", `/v1/erasure-requests/${requestId}/reconfirm`, { token: counsellor, body: { confirmToken: first.json.confirmToken } });
  return { marks, done, mine, other };
}

test("feature 26 api: the erasure route deletes that student's test-student mark and only that one, when testMarks is wired", async () => {
  const { marks, done, mine, other } = await testMarkWorld(true);
  assert.equal(done.status, 200, done.body);
  const ids = marks.all().map((r) => r._id);
  assert.ok(!ids.includes(`tenant-a:${mine}`), "the student's mark is gone");
  assert.ok(ids.includes(`tenant-a:${other}`), "another student's mark stays");
});

test("feature 26 api: without the testMarks wiring the mark stays (this is what the wiring changes)", async () => {
  const { marks, mine } = await testMarkWorld(false);
  assert.ok(marks.all().some((r) => r._id === `tenant-a:${mine}`));
});
