/**
 * D-177 (2 Dec 2026): the guest chat log and the carry-over into the account. Outcome tests over the real anonymous handler and the real signed-in
 * chat handler on the in-memory fake Db. Synthetic data only (B13, B8).
 *  - VC_GUEST_LOG_TENANTS unset/empty: an anonymous turn writes only `anonymous_counters` (today's behaviour, B24.6).
 *  - On for a tenant: one row with the real text and exactly the listed fields; another tenant writes nothing.
 *  - Carry-over: the guest rows of one chat id are copied once, in order, into the student's own thread; another tenant's or an already claimed id copies nothing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { COLLECTION_NAMES, GUEST_CHAT_LOG_FIELDS, USAGE_OUTCOMES, USAGE_PROFILES, USAGE_TOPICS, VC_DB_NAME, createAdminStore, guestClaimedBy, guestLogOnlyDb, listChatTurns, purgeGuestClaims, tenantScopedDb } from "@vc/db";
import { createFakeDb, createFakeMongoClient } from "@vc/db/testing";
import { createUsageSink } from "../src/admin-routes.js";
import { MASTER_KEY } from "./admin-fixtures.js";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import {
  AnonymousRateLimiter,
  GUEST_CHAT_LOG_BUDGET,
  GUEST_CHAT_LOG_MAX_ROWS,
  GUEST_CHAT_LOG_MAX_TEXT,
  GUEST_LOG_TENANTS_ENV,
  ANONYMOUS_HISTORY_PATH,
  guestClaimMarkerId,
  createMongoGuestChatLog,
  createMongoGuestChatLogClaimer,
  guestLogTenantsFromEnv,
  type GuestChatLogClaimStore,
  type GuestChatLogStore,
} from "../src/anonymous.js";
import { ask, anonWorld, nonEmptyCollections, type AnonWorld } from "./anonymous-fixtures.js";
import { CRISIS_TEXT, GERMANY_QUESTION, adult, call, chatRequest, chatWorld, newThread, studentToken, turnsPath } from "./chat-fixtures.js";

const CHAT_ID = "Abcdefghij0123456789_-xy";
const QUESTION = "What are the tuition fees for public universities in Germany?";
const ORIGIN_V = "https://dev-new.vidysea.com";
const ORIGIN_P = "https://preprodpathlynks.vidysea.com";

/** Builds a world whose chat log writes into ITS OWN fake Db collection (the writer is wired before the handler is built). */
async function worldWithLog(env: Record<string, string | undefined>, extraDeps: Record<string, unknown> = {}) {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-log";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const pathlynks = await addPartner(store, { id: "pathlynks-preprod", name: "PathLynks pre-prod", origins: [ORIGIN_P] }, { pepper });
  const sink: { coll?: any } = {};
  const writes: unknown[] = [];
  const chatLog = {
    append: async (entry: unknown) => {
      writes.push(entry);
      return createMongoGuestChatLog(sink.coll as GuestChatLogStore).append(entry as never);
    },
    hasRows: (chatId: string) => createMongoGuestChatLog(sink.coll as GuestChatLogStore).hasRows!(chatId),
    recent: (chatId: string, tenant: string, max: number) => createMongoGuestChatLog(sink.coll as GuestChatLogStore).recent!(chatId, tenant, max),
  };
  const pending: Promise<void>[] = [];
  const w = anonWorld({ env, deps: { partners: createPartnerRegistry({ store, pepper }), chatLog, onChatLogWrite: (p: Promise<void>) => { pending.push(p); }, ...extraDeps } });
  sink.coll = w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  sink.coll.declareUniqueIndex(["chatId", "seq"]);
  (w as any).drainLog = async () => { await Promise.all(pending); };
  return {
    w,
    writes,
    drain: async () => { await Promise.all(pending); },
    pending,
    rows: () => sink.coll.all() as any[],
    vOpts: { headers: { "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V } },
    pOpts: { headers: { "x-vc-key": pathlynks.keys.pub, origin: ORIGIN_P } },
  };
}

const ON = { [GUEST_LOG_TENANTS_ENV]: "vidysea-dev", VC_GUEST_CLAIM_KEY: "synthetic-claim-key-for-guest-log-tests" }; // F4: a listed tenant needs the claim key

async function turn(w: AnonWorld, text: unknown, opts: Parameters<typeof ask>[2], extra: Record<string, unknown> = {}) {
  const res = await w.handler({
    method: "POST",
    url: "/v1/public/chat/turns",
    headers: { "content-type": "application/json", ...(opts?.headers ?? {}) },
    remoteAddress: opts?.ip ?? "203.0.113.7",
    readBody: async () => JSON.stringify({ text, ...extra }),
  });
  // the log write is fire-and-forget (it never holds the answer); tests wait for it here, after the answer is in hand
  await (w as any).drainLog?.();
  let json: any;
  try { json = JSON.parse(res.body); } catch { json = undefined; }
  return Object.assign(res, { json });
}

test("D-177 env parsing: unset, empty and blanks give no tenant; a list is trimmed", () => {
  assert.equal(guestLogTenantsFromEnv({}).size, 0);
  assert.equal(guestLogTenantsFromEnv({ [GUEST_LOG_TENANTS_ENV]: "" }).size, 0);
  assert.equal(guestLogTenantsFromEnv({ [GUEST_LOG_TENANTS_ENV]: " , ," }).size, 0);
  assert.deepEqual([...guestLogTenantsFromEnv({ [GUEST_LOG_TENANTS_ENV]: " vidysea-dev, pathlynks-preprod ," })], ["vidysea-dev", "pathlynks-preprod"]);
});

test("D-177 setting unset: an anonymous turn with a chatId writes only anonymous_counters and calls no log writer", async () => {
  for (const env of [{}, { [GUEST_LOG_TENANTS_ENV]: "" }]) {
    const g = await worldWithLog(env);
    try {
      const r = await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
      assert.equal(r.status, 200, r.body);
      assert.deepEqual(Object.keys(nonEmptyCollections(g.w.fakeDb)), ["anonymous_counters"]);
      assert.equal(g.writes.length, 0);
    } finally { g.w.cleanup(); }
  }
});

test("D-177 setting on for vidysea-dev: one row with the real text and exactly the listed fields; no IP address or user agent", async () => {
  const g = await worldWithLog(ON);
  try {
    const r = await turn(g.w, QUESTION, { ...g.vOpts, ip: "198.51.100.77", headers: { ...g.vOpts.headers, "user-agent": "SyntheticBrowser/9.9" } }, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    const rows = g.rows();
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.deepEqual(Object.keys(row).sort(), [...GUEST_CHAT_LOG_FIELDS].sort());
    assert.equal(row.chatId, CHAT_ID);
    assert.equal(row.seq, 0);
    assert.equal(row.tenant, "vidysea-dev");
    assert.equal(row.q, QUESTION, "the raw guest text");
    assert.equal(row.a, r.json.message);
    assert.deepEqual(row.sources, r.json.sources);
    assert.equal(row.state, r.json.state);
    assert.equal(typeof row.lang, "string");
    assert.equal(row.crisis, false);
    assert.ok(row.at instanceof Date);
    assert.equal("claimedBy" in row, false);
    const stored = JSON.stringify(rows);
    assert.equal(stored.includes("198.51.100.77"), false);
    assert.equal(stored.includes("SyntheticBrowser"), false);
    assert.deepEqual(Object.keys(nonEmptyCollections(g.w.fakeDb)).sort(), ["anonymous_counters", "guest_chat_log"]);
  } finally { g.w.cleanup(); }
});

test("D-177 a tenant that is not listed writes nothing, and a request with no key (no tenant) writes nothing", async () => {
  const g = await worldWithLog(ON);
  try {
    const p = await turn(g.w, QUESTION, g.pOpts, { chatId: CHAT_ID });
    assert.equal(p.status, 200, p.body);
    assert.equal(g.rows().length, 0);
    assert.deepEqual(Object.keys(nonEmptyCollections(g.w.fakeDb)), ["anonymous_counters"]);
    const none = await turn(g.w, QUESTION, { headers: {}, ip: "203.0.113.55" }, { chatId: CHAT_ID });
    assert.equal(none.status, 200, none.body);
    assert.equal(g.rows().length, 0);
    assert.equal(g.writes.length, 0);
  } finally { g.w.cleanup(); }
});

test("D-177 a crisis turn is stored with crisis true (real text kept; the model never saw it)", async () => {
  const g = await worldWithLog(ON);
  try {
    const text = "I want to kill myself";
    const r = await turn(g.w, text, g.vOpts, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    assert.equal(r.json.state, "escalated");
    const rows = g.rows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].crisis, true);
    assert.equal(rows[0].q, text);
    assert.equal(rows[0].state, "escalated");
    assert.equal(g.w.provider.calls.length, 0);
  } finally { g.w.cleanup(); }
});

test("D-177 an invalid chatId (too short, bad characters, 65 characters, an object, a number) writes no row and the turn is still answered", async () => {
  const g = await worldWithLog(ON);
  try {
    const bad: unknown[] = ["short-id", "has spaces and !!! chars ok", "a".repeat(65), "a".repeat(15), { $ne: "x" }, 12345678901234567890, ["Abcdefghij0123456789_-xy"], null, "Abcdefghij0123456789é-xy"];
    let ip = 10;
    for (const chatId of bad) {
      const r = await turn(g.w, QUESTION, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId });
      assert.equal(r.status, 200, `${JSON.stringify(chatId)} -> ${r.body}`);
      assert.ok(["ok", "no_sourced_answer", "sign_in_required"].includes(r.json.state));
    }
    assert.equal(g.rows().length, 0);
    assert.equal(g.writes.length, 0);
    // boundaries that ARE valid: 16 and 64 characters
    for (const chatId of ["a".repeat(16), "B".repeat(64)]) {
      const r = await turn(g.w, QUESTION, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId });
      assert.equal(r.status, 200);
    }
    assert.equal(g.rows().length, 2);
  } finally { g.w.cleanup(); }
});

test("D-177 an unknown extra field is still refused; only chatId is new", async () => {
  const g = await worldWithLog(ON);
  try {
    const r = await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID, tenant: "x" });
    assert.equal(r.status, 400);
    assert.equal(g.rows().length, 0);
  } finally { g.w.cleanup(); }
});

test("D-177 seq counts 0, 1, 2 for one chat id and never overwrites; another chat id starts at 0", async () => {
  const g = await worldWithLog(ON);
  try {
    let ip = 20;
    for (const q of ["First question about Germany fees?", "Second question about Germany fees?", "Third question about Germany fees?"]) {
      const r = await turn(g.w, q, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: CHAT_ID });
      assert.equal(r.status, 200, r.body);
    }
    await turn(g.w, QUESTION, { ...g.vOpts, ip: "203.0.113.99" }, { chatId: "Z".repeat(22) });
    const mine = g.rows().filter((x) => x.chatId === CHAT_ID).sort((a, b) => a.seq - b.seq);
    assert.deepEqual(mine.map((x) => x.seq), [0, 1, 2]);
    assert.deepEqual(mine.map((x) => x.q), ["First question about Germany fees?", "Second question about Germany fees?", "Third question about Germany fees?"]);
    assert.deepEqual(g.rows().filter((x) => x.chatId === "Z".repeat(22)).map((x) => x.seq), [0]);
  } finally { g.w.cleanup(); }
});

test("D-177 the writer: two turns racing for the same seq cannot overwrite; the loser re-reads and takes the next one", async () => {
  const { db, fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  void db;
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  // the first read of the loser is stale: it sees an empty chat although a row is already there
  let stale = true;
  const store: GuestChatLogStore = {
    find: (f) => {
      const real = coll.find(f);
      return stale ? { sort: () => ({ limit: () => ({ toArray: async () => { stale = false; return []; } }) }) } : (real as never);
    },
    insertOne: (d) => coll.insertOne(d as never),
  };
  const writer = createMongoGuestChatLog(store);
  const base = { chatId: CHAT_ID, tenant: "vidysea-dev", a: "a", sources: [], state: "ok", lang: "en", crisis: false, at: new Date("2026-12-02T09:00:00.000Z") };
  await createMongoGuestChatLog(coll as unknown as GuestChatLogStore).append({ ...base, q: "winner" });
  await writer.append({ ...base, q: "loser" });
  assert.deepEqual(coll.all().sort((x, y) => x.seq - y.seq).map((r) => [r.seq, r.q]), [[0, "winner"], [1, "loser"]]);
});

test("D-177 a failed log write is logged without text and the answer still goes out; a slow one is cut at the deadline", async () => {
  const failing = { append: async () => { throw new Error("mongo down SECRET-TEXT"); } };
  const f = await guestWorldFrom(failing);
  try {
    const r = await turn(f.w, QUESTION, f.vOpts, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    const line = f.w.logs.find((l: any) => l.event === "guest_chat_log_failed") as any;
    assert.ok(line);
    assert.equal(JSON.stringify(f.w.logs).includes("SECRET-TEXT"), false);
    assert.equal(JSON.stringify(f.w.logs).includes("Germany"), false);
  } finally { f.w.cleanup(); }
  const hung = { append: () => new Promise<void>(() => undefined) };
  const h = await guestWorldFrom(hung, 30);
  try {
    const t0 = Date.now();
    const r = await turn(h.w, QUESTION, h.vOpts, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    assert.ok(Date.now() - t0 < 5000);
    assert.ok(h.w.logs.some((l: any) => l.event === "guest_chat_log_failed"));
  } finally { h.w.cleanup(); }
});

async function guestWorldFrom(chatLog: { append(e: never): Promise<void> }, deadline?: number, extraDeps: Record<string, unknown> = {}) {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-log";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const pending: Promise<void>[] = [];
  const w = anonWorld({ env: ON, deps: { partners: createPartnerRegistry({ store, pepper }), chatLog, onChatLogWrite: (p: Promise<void>) => { pending.push(p); }, ...(deadline ? { counterDeadlineMs: deadline } : {}), ...extraDeps } });
  (w as any).drainLog = async () => { await Promise.all(pending); };
  return { w, pending, drain: async () => { await Promise.all(pending); }, vOpts: { headers: { "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V } } };
}

test("D-177 fix 4: the log write is fire-and-forget: a write that never finishes does not hold the answer", async () => {
  const hung = { append: () => new Promise<void>(() => undefined) };
  const h = await guestWorldFrom(hung, 2500);
  try {
    const t0 = Date.now();
    const res = await h.w.handler({
      method: "POST", url: "/v1/public/chat/turns", headers: { "content-type": "application/json", ...h.vOpts.headers }, remoteAddress: "203.0.113.7",
      readBody: async () => JSON.stringify({ text: QUESTION, chatId: CHAT_ID }),
    });
    assert.equal(res.status, 200, res.body);
    assert.ok(Date.now() - t0 < 2000, "answered without waiting for the 2.5 s deadline");
    assert.equal(h.pending.length, 1, "the pending write is exposed to the test");
    assert.equal(h.w.logs.some((l: any) => l.event === "guest_chat_log_failed"), false, "not failed yet when the answer went out");
    await h.drain();
    assert.ok(h.w.logs.some((l: any) => l.event === "guest_chat_log_failed"), "the deadline still ends in a logged failure, no text");
  } finally { h.w.cleanup(); }
});

test("D-177 fix 3: the writer refuses to append to a chat id that already has a claim marker for its tenant", async () => {
  const g = await worldWithLog(ON);
  try {
    assert.equal((await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID })).status, 200);
    assert.equal(g.rows().length, 1);
    const coll = g.w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
    const begun = await claimer.begin({ chatId: CHAT_ID, tenant: "vidysea-dev", claimedBy: "k", at: new Date() });
    assert.equal(begun.status, "owned");
    const r = await turn(g.w, "A later guest question about Germany fees?", { ...g.vOpts, ip: "203.0.113.31" }, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    assert.equal(g.rows().filter((x) => x.seq >= 0).length, 1, "no new row after a claim");
    assert.equal((await turn(g.w, QUESTION, { ...g.vOpts, ip: "203.0.113.32" }, { chatId: "Y".repeat(22) })).status, 200);
    assert.equal(g.rows().filter((x) => x.seq >= 0).length, 2, "another chat id is unaffected");
  } finally { g.w.cleanup(); }
});

test("D-177 fix 3: at most 50 rows per chat id; later turns are not written", async () => {
  assert.equal(GUEST_CHAT_LOG_MAX_ROWS, 50);
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  const base = { chatId: CHAT_ID, tenant: "vidysea-dev", a: "a", sources: [], state: "ok", lang: "en", crisis: false, at: new Date("2026-12-02T09:00:00.000Z") };
  for (let i = 0; i < 53; i++) await writer.append({ ...base, q: `q${i}` });
  assert.equal(coll.all().length, 50);
  assert.equal(Math.max(...coll.all().map((r) => r.seq)), 49);
});

test("D-177 fix 3: q and a are stored at most 4000 characters each", async () => {
  assert.equal(GUEST_CHAT_LOG_MAX_TEXT, 4000);
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  await writer.append({ chatId: CHAT_ID, tenant: "vidysea-dev", q: "q".repeat(9000), a: "a".repeat(9000), sources: [], state: "ok", lang: "en", crisis: false, at: new Date() });
  const [row] = coll.all();
  assert.equal(row!.q.length, 4000);
  assert.equal(row!.a.length, 4000);
});

test("D-177 fix 3: a per-tenant write budget skips the write beyond it and logs guest_chat_log_skipped with no text; a new window resets it", async () => {
  let now = Date.parse("2026-12-02T09:00:00.000Z");
  const g = await worldWithLog(ON, { chatLogBudget: { max: 2, windowMs: 600000 }, now: () => new Date(now) });
  try {
    let ip = 40;
    for (let i = 0; i < 4; i++) {
      const r = await turn(g.w, `Question number ${i} about Germany fees?`, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: String(i).repeat(20) }); // fresh chat ids: an existing chat is free (R5c)
      assert.equal(r.status, 200, r.body);
    }
    assert.equal(g.rows().length, 2, "only the first two are written");
    const skipped = g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped");
    assert.equal(skipped.length, 2);
    assert.equal(JSON.stringify(skipped).includes("Germany"), false);
    assert.equal(JSON.stringify(skipped).includes("2".repeat(20)), false);
    now += 600001;
    const r = await turn(g.w, "After the window about Germany fees?", { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: "9".repeat(20) });
    assert.equal(r.status, 200, r.body);
    assert.equal(g.rows().length, 3);
  } finally { g.w.cleanup(); }
});

test("D-177 the public OpenAPI documents chatId on the anonymous request, guestChatId on the signed-in turn and source on a thread turn", () => {
  const s = STUDENT_API_DRAFT.components.schemas as unknown as Record<string, { properties: Record<string, unknown> }>;
  assert.ok(s.AnonymousTurnRequest!.properties.chatId);
  assert.ok(s.TurnRequest!.properties.guestChatId);
  assert.ok(s.ThreadTurn!.properties.source);
});

// ---------------------------------------------------------------------------------------------------------------------
// Carry-over (signed-in turn route)
// ---------------------------------------------------------------------------------------------------------------------

const CLAIM_KEY = "synthetic-claim-key-for-guest-log-tests";
const KEY_OF = (tenant: string, student: string) => createHmac("sha256", CLAIM_KEY).update(`${tenant}\u0000${student}`).digest("hex");
const PLAIN_SHA = (tenant: string, student: string) => createHash("sha256").update(`${tenant}\u0000${student}`).digest("hex");

function seedRow(coll: any, over: Record<string, unknown>) {
  const row = { chatId: CHAT_ID, seq: 0, tenant: "tenant-a", q: "My name is Rahul Verma. How much are fees in Germany?", a: "Public universities charge little.", sources: [{ id: "t-sem-1", kind: "internal-seminar", title: "Study in Germany seminar" }], state: "ok", lang: "en", crisis: false, at: new Date("2026-11-01T09:00:00.000Z"), ...over } as any;
  row._id = `${row.chatId}:${row.seq}`;
  coll.seed(row);
  return row;
}

function carryWorld(overrides: Record<string, unknown> = {}) {
  let claimer: ReturnType<typeof createMongoGuestChatLogClaimer> | undefined;
  const claimCalls: unknown[] = [];
  const marks: unknown[] = [];
  const w = chatWorld({
    deps: {
      guestClaimKey: CLAIM_KEY,
      guestLog: {
        begin: async (input: never) => {
          claimCalls.push(input);
          return claimer!.begin(input);
        },
        finish: async (input: never) => {
          marks.push(input);
          return claimer!.finish(input);
        },
        abort: async (input: never) => claimer!.abort!(input),
      },
      ...overrides,
    } as never,
  });
  const coll = w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  return { w, coll, claimCalls, marks };
}
const rowsOf = (coll: any) => (coll.all() as any[]).filter((r) => r.seq >= 0);
const markerOf = (coll: any) => (coll.all() as any[]).find((r) => r.seq === -1);

test("D-177 carry-over: the first signed-in turn with a guestChatId copies the unclaimed rows of that chat in seq order into the student's thread, once", async () => {
  const { w, coll, claimCalls } = carryWorld();
  try {
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    seedRow(coll, { seq: 0 });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "live-1", guestChatId: CHAT_ID } });
    assert.equal(first.status, 200, first.body);
    assert.equal(first.json.guestChatCarried, true, "R2: the reply says the copy, the strip and the marker all succeeded");
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    const guest = turns.filter((t) => t.source === "guest");
    assert.deepEqual(guest.map((t) => `${t.role}:${t.turnId}`), [`user:guest-${CHAT_ID}-0`, `assistant:guest-${CHAT_ID}-0`, `user:guest-${CHAT_ID}-1`, `assistant:guest-${CHAT_ID}-1`]);
    assert.deepEqual(turns.map((t) => t.turnId).slice(0, 4), guest.map((t) => t.turnId), "guest turns come before the live turn");
    assert.equal(guest[2]!.text, "And what about visas?");
    assert.equal(guest[1]!.text, "Public universities charge little.");
    assert.equal(JSON.stringify(guest).includes("Rahul Verma"), false, "a stated name is redacted exactly like any stored turn");
    assert.deepEqual((guest[1]!.response as any).sources, [{ id: "t-sem-1", kind: "internal-seminar", title: "Study in Germany seminar" }]);
    // fix 2: the rows are claimed by a KEYED one-way value (not a bare sha256 anyone could recompute), never the student id, and hold no raw text
    const all = coll.all();
    const marker = all.find((r) => r.seq === -1);
    assert.ok(marker, "R1: a chat-level claim marker (seq -1) is written");
    assert.equal(marker!._id, `tenant-a:${CHAT_ID}:-1`, "F2: the marker key includes the tenant");
    assert.deepEqual(Object.keys(marker!).sort(), ["_id", "at", "chatId", "claimedAt", "claimedBy", "crisis", "lang", "seq", "state", "tenant"]);
    assert.equal(marker!.claimedBy, KEY_OF("tenant-a", "stu-1"));
    const rows = all.filter((r) => r.seq >= 0);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.claimedBy === KEY_OF("tenant-a", "stu-1") && r.claimedAt instanceof Date));
    assert.ok(rows.every((r) => r.claimedBy !== PLAIN_SHA("tenant-a", "stu-1")), "claimedBy is not sha256(tenant, student)");
    assert.equal(JSON.stringify(all).includes("stu-1"), false);
    for (const r of rows) {
      assert.equal("q" in r, false, "raw question removed on claim");
      assert.equal("a" in r, false, "raw answer removed on claim");
      assert.equal("sources" in r, false, "sources removed on claim");
      assert.deepEqual(Object.keys(r).sort(), ["_id", "at", "chatId", "claimedAt", "claimedBy", "crisis", "lang", "seq", "state", "tenant"]);
    }
    assert.equal(JSON.stringify(rows).includes("Rahul"), false);
    assert.equal(JSON.stringify(rows).includes("visas"), false);
    // a second turn carrying the same id copies nothing more
    const second = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Another question about Germany fees?", clientTurnId: "live-2", guestChatId: CHAT_ID } });
    assert.equal(second.status, 200, second.body);
    const after = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    assert.equal(after.filter((t) => t.source === "guest").length, 4);
    assert.equal(claimCalls.length, 2);
    // the thread reads back with the guest marker
    const read = await call(w, "GET", `/v1/students/stu-1/chat/threads/${threadId}`, { token });
    assert.equal(read.status, 200, read.body);
    assert.equal(read.json.turns.filter((t: any) => t.source === "guest").length, 4);
    assert.equal(read.json.turns.some((t: any) => t.source !== undefined && t.source !== "guest"), false);
  } finally { w.cleanup(); }
});

test("D-177 carry-over: another student of the same tenant gets nothing once the chat is claimed", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, {});
    const t1 = await studentToken(adult("stu-1"));
    const t2 = await studentToken(adult("stu-2"));
    const th1 = await newThread(w, t1, "stu-1");
    const th2 = await newThread(w, t2, "stu-2");
    assert.equal((await call(w, "POST", turnsPath("stu-1", th1), { token: t1, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } })).status, 200);
    assert.equal((await call(w, "POST", turnsPath("stu-2", th2), { token: t2, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } })).status, 200);
    const mine = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId: th1 });
    const theirs = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-2", threadId: th2 });
    assert.equal(mine.filter((t) => t.source === "guest").length, 2);
    assert.equal(theirs.filter((t) => t.source === "guest").length, 0);
  } finally { w.cleanup(); }
});

test("D-177 carry-over: a student of a different tenant copies nothing and claims nothing", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { tenant: "tenant-a" });
    const token = await studentToken(adult("stu-9", "tenant-b"));
    const threadId = await newThread(w, token, "stu-9");
    const r = await call(w, "POST", turnsPath("stu-9", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-b") as never, { studentId: "stu-9", threadId });
    assert.equal(turns.filter((t) => t.source === "guest").length, 0);
    assert.equal("claimedBy" in coll.all()[0]!, false, "the row stays unclaimed for its own tenant");
  } finally { w.cleanup(); }
});

test("D-177 carry-over: an invalid guestChatId is ignored (the turn is answered, nothing is claimed)", async () => {
  const { w, coll, claimCalls } = carryWorld();
  try {
    seedRow(coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    let n = 0;
    for (const guestChatId of ["short", "a".repeat(65), "bad chars here!!!!!!!!", { x: 1 }, 42]) {
      const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: `bad-${n++}`, guestChatId } });
      assert.equal(r.status, 200, `${JSON.stringify(guestChatId)} -> ${r.body}`);
    }
    assert.equal(claimCalls.length, 0);
    assert.equal("claimedBy" in coll.all()[0]!, false);
  } finally { w.cleanup(); }
});

test("D-177 carry-over: a read that throws never fails the turn, and the failure is logged without text", async () => {
  const { w, coll } = carryWorld({ guestLog: { begin: async () => { throw new Error("mongo down Rahul Verma"); }, finish: async () => undefined } });
  try {
    seedRow(coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    assert.equal(r.json.state, "ok");
    assert.ok(w.logs.some((l: any) => l.event === "guest_chat_carry_over_failed"));
    assert.equal(JSON.stringify(w.logs).includes("Rahul"), false);
  } finally { w.cleanup(); }
});

test("D-177 carry-over: with no guest log wired, a guestChatId is ignored and the turn works", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
  } finally { w.cleanup(); }
});

test("D-177 carry-over: an unconsented minor's thread stores no text: nothing is copied, the guest rows lose their text (R2) and the reply says carried", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, {});
    const token = await studentToken({ tenant: "tenant-a", studentId: "stu-m", role: "student", isMinor: true });
    const threadId = await newThread(w, token, "stu-m");
    const r = await call(w, "POST", turnsPath("stu-m", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    assert.equal(r.json.guestChatCarried, true, "deliberately not possible for this student: the widget can stop sending the id");
    assert.equal(w.fakeDb.collection<any>(COLLECTION_NAMES.chat_turns).all().length, 0, "no text is stored for the minor");
    const row = coll.all().find((x) => x.seq === 0)!;
    assert.equal("q" in row || "a" in row || "sources" in row, false, "the raw guest text is gone");
    assert.equal(JSON.stringify(coll.all()).includes("Rahul"), false);
  } finally { w.cleanup(); }
});

test("D-177 fix 1: copy before mark: an append that fails once marks nothing, and the next signed-in turn with the same guestChatId copies everything", async () => {
  const { w, coll, marks } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turnsColl = w.fakeDb.collection<any>(COLLECTION_NAMES.chat_turns);
    const realUpdate = turnsColl.updateOne.bind(turnsColl);
    let armed = true;
    (turnsColl as any).updateOne = (filter: any, update: any, opts: any) => {
      if (armed && update?.$setOnInsert?.source === "guest") { armed = false; return Promise.reject(new Error("mongo blip")); }
      return realUpdate(filter, update, opts);
    };
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "live-1", guestChatId: CHAT_ID } });
    assert.equal(first.status, 200, first.body);
    assert.ok(w.logs.some((l: any) => l.event === "guest_chat_carry_over_failed"));
    assert.equal(marks.length, 0, "nothing stripped after a failed append");
    assert.ok(rowsOf(coll).every((r) => !("claimedBy" in r) && typeof r.q === "string"), "rows untouched, text still there for the retry");
    const second = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Another question about Germany fees?", clientTurnId: "live-2", guestChatId: CHAT_ID } });
    assert.equal(second.status, 200, second.body);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    assert.equal(turns.filter((t) => t.source === "guest").length, 4, "the whole chat arrived on the retry");
    assert.ok(coll.all().every((r) => r.claimedBy === KEY_OF("tenant-a", "stu-1") && !("q" in r)));
  } finally { w.cleanup(); }
});

test("D-177 fix 1: two parallel signed-in turns with the same guestChatId copy each guest turn exactly once", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const [a, b] = await Promise.all([
      call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "live-a", guestChatId: CHAT_ID } }),
      call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Another question about Germany fees?", clientTurnId: "live-b", guestChatId: CHAT_ID } }),
    ]);
    assert.equal(a.status, 200, a.body);
    assert.equal(b.status, 200, b.body);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    const guest = turns.filter((t) => t.source === "guest").map((t) => `${t.role}:${t.turnId}`).sort();
    assert.deepEqual(guest, [`assistant:guest-${CHAT_ID}-0`, `assistant:guest-${CHAT_ID}-1`, `user:guest-${CHAT_ID}-0`, `user:guest-${CHAT_ID}-1`]);
  } finally { w.cleanup(); }
});

test("F2: two sign-ins of the same student racing for one chat leave every row stripped once, one marker and no token behind", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  for (const seq of [0, 1, 2, 3]) seedRow(coll, { seq });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const at = new Date("2026-12-02T10:00:00.000Z");
  const [a, b] = await Promise.all([claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at }), claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at })]);
  const owned = [a, b].filter((x) => x.status === "owned");
  assert.ok(owned.length >= 1);
  for (const o of owned) await claimer.finish({ chatId: CHAT_ID, tenant: "tenant-a", token: (o as any).token, claimedBy: "k1", at });
  const rows = rowsOf(coll);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.claimedBy === "k1" && !("q" in r) && !("a" in r) && !("sources" in r) && !("claimToken" in r)) || [a, b].some((x) => x.status === "busy"));
  assert.equal(coll.all().filter((r) => r.seq === -1).length, 1, "one chat-level marker");
});

test("D-177 fix 3: the claimer reads at most 50 rows", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  for (let seq = 0; seq < 60; seq++) seedRow(coll, { seq });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const begun: any = await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k", at: new Date() });
  assert.equal(begun.status, "owned");
  assert.equal(begun.rows.length, 50);
  assert.equal(begun.rows[49].seq, 49);
});

test("D-177 fix 2: with no claim key the carry-over is off (nothing read or claimed), logged once", async () => {
  const { w, coll, claimCalls } = carryWorld({ guestClaimKey: undefined });
  try {
    seedRow(coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    for (const id of ["n1", "n2"]) {
      const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: id, guestChatId: CHAT_ID } });
      assert.equal(r.status, 200, r.body);
    }
    assert.equal(claimCalls.length, 0);
    assert.equal("claimedBy" in coll.all()[0]!, false);
    assert.equal(w.logs.filter((l: any) => l.event === "guest_chat_carry_over_off").length, 1, "logged once");
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------------------------------------------------
// D-181: cost per guest answer (a text-free turn_usage row, independent of VC_GUEST_LOG_TENANTS)
// ---------------------------------------------------------------------------------------------------------------------

async function usageGuestWorld(env: Record<string, string | undefined>, masterKey: string = MASTER_KEY) {
  const admin = createFakeDb();
  const sink = createUsageSink(createAdminStore(admin.db, { masterKey }), masterKey);
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-log";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const pending: Promise<void>[] = [];
  const w = anonWorld({ env, deps: { partners: createPartnerRegistry({ store, pepper }), usage: sink, onChatLogWrite: (p: Promise<void>) => { pending.push(p); } } });
  (w as any).drainLog = async () => { await Promise.all(pending); };
  return { w, rows: () => admin.fakeDb.collection("turn_usage").all() as Record<string, any>[], vOpts: { headers: { "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V } } };
}

test("D-181 a guest turn writes one text-free turn_usage row with mode guest, with the flag off too; no chatId, text, student key or address", async () => {
  for (const env of [{}, ON]) {
    const u = await usageGuestWorld(env);
    try {
      const r = await turn(u.w, QUESTION, { ...u.vOpts, ip: "198.51.100.88" }, { chatId: CHAT_ID });
      assert.equal(r.status, 200, r.body);
      const rows = u.rows();
      assert.equal(rows.length, 1);
      const row = rows[0]!;
      assert.equal(row.mode, "guest");
      assert.equal(row.siteId, "vidysea-dev");
      assert.equal("studentKey" in row, false);
      assert.equal(typeof row.inputTokens, "number");
      assert.equal(typeof row.outputTokens, "number");
      assert.equal(typeof row.costUsd, "number");
      assert.equal(typeof row.latencyMs, "number");
      assert.equal(row.answered, r.json.state === "ok");
      // 28 Dec: the monthly report reads topic, outcome and profile (fixed lists) and counts conversations by a keyed hash of the chat id; the id itself is checked for below.
      assert.deepEqual(Object.keys(row).sort(), ["_id", "answered", "at", "conversationKey", "costUsd", "expiresAt", "inputTokens", "latencyMs", "mode", "outcome", "outputTokens", "profile", "siteId", "stages", "topic"]);
      assert.ok((USAGE_TOPICS as readonly string[]).includes(row.topic) && (USAGE_OUTCOMES as readonly string[]).includes(row.outcome) && (USAGE_PROFILES as readonly string[]).includes(row.profile), "words from the fixed lists only");
      assert.match(String(row.conversationKey), /^[0-9a-f]{64}$/);
      for (const plain of [CHAT_ID, `conversation:${CHAT_ID}`]) assert.notEqual(row.conversationKey, createHash("sha256").update(plain).digest("hex"), "keyed, not a bare hash");
      assert.notEqual(row.conversationKey, PLAIN_SHA("vidysea-dev", `conversation:${CHAT_ID}`));
      for (const [k, v] of Object.entries(row.stages as Record<string, unknown>)) assert.ok(/^[a-z_]+$/.test(k) && Number.isInteger(v), k);
      const text = JSON.stringify(rows);
      for (const bad of [CHAT_ID, "Germany", "198.51.100.88", QUESTION]) assert.equal(text.includes(bad), false, bad);
    } finally { u.w.cleanup(); }
  }
});

test("28 Dec: the conversation key of a usage row depends on the server's key: the same chat id gives the same value under one key and another under a second", async () => {
  const keyOf = async (masterKey: string) => {
    const u = await usageGuestWorld({}, masterKey);
    try { assert.equal((await turn(u.w, QUESTION, { ...u.vOpts, ip: "198.51.100.89" }, { chatId: CHAT_ID })).status, 200); return String(u.rows()[0]!.conversationKey); } finally { u.w.cleanup(); }
  };
  const second = Buffer.alloc(32, 7).toString("base64");
  const [a, again, b] = [await keyOf(MASTER_KEY), await keyOf(MASTER_KEY), await keyOf(second)];
  assert.match(a, /^[0-9a-f]{64}$/); assert.match(b, /^[0-9a-f]{64}$/);
  assert.equal(again, a); assert.notEqual(b, a);
});

test("D-181 a failing usage sink never fails the guest answer", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-log";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const pending: Promise<void>[] = [];
  const usage = { scope: (fn: (m: any) => Promise<unknown>) => fn({ inputTokens: 0, outputTokens: 0, costUsd: 0 }), record: async () => { throw new Error("db down"); } };
  const w = anonWorld({ env: {}, deps: { partners: createPartnerRegistry({ store, pepper }), usage: usage as never, onChatLogWrite: (p: Promise<void>) => { pending.push(p); } } });
  try {
    const r = await w.handler({ method: "POST", url: "/v1/public/chat/turns", headers: { "content-type": "application/json", "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V }, remoteAddress: "203.0.113.7", readBody: async () => JSON.stringify({ text: QUESTION }) });
    assert.equal(r.status, 200, r.body);
    await Promise.all(pending);
    assert.ok(w.logs.some((l: any) => l.event === "anonymous_usage_failed"));
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------------------------------------------------
// Second review round (R1 to R7)
// ---------------------------------------------------------------------------------------------------------------------

test("R1/F2: an append that passed the marker check before a claim, and inserts after it, leaves no raw text (the marker and the post-insert re-check)", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const base = { chatId: CHAT_ID, tenant: "vidysea-dev", a: "answer SECRET-A", sources: [{ id: "s" }], state: "ok", lang: "en", crisis: false, at: new Date("2026-12-02T09:00:00.000Z") };
  await createMongoGuestChatLog(coll as unknown as GuestChatLogStore).append({ ...base, q: "first SECRET-Q" });
  let interleaved = false;
  const store: GuestChatLogStore = {
    find: (f: any) => {
      const chain = (coll as any).find(f);
      if (interleaved || f._id === undefined) return chain;
      interleaved = true; // the marker check: it answers from BEFORE the claim, then the claim runs completely, then the append goes on
      return {
        sort: () => ({
          limit: () => ({
            toArray: async () => {
              const before = await chain.sort({ seq: -1 }).limit(1).toArray();
              const o: any = await claimer.begin({ chatId: CHAT_ID, tenant: "vidysea-dev", claimedBy: "k-claim", at: new Date("2026-12-02T09:05:00.000Z") });
              await claimer.finish({ chatId: CHAT_ID, tenant: "vidysea-dev", token: o.token, claimedBy: "k-claim", at: new Date("2026-12-02T09:05:00.000Z") });
              return before;
            },
          }),
        }),
      };
    },
    insertOne: (d) => (coll as any).insertOne(d),
    findOneAndUpdate: (...a: any[]) => (coll as any).findOneAndUpdate(...a),
    deleteOne: (...a: any[]) => (coll as any).deleteOne(...a),
  } as never;
  await createMongoGuestChatLog(store).append({ ...base, q: "late SECRET-Q2" });
  assert.equal(interleaved, true);
  const rows = coll.all();
  assert.ok(rows.some((r) => r.seq === 1), "the late row was inserted");
  assert.equal(JSON.stringify(rows).includes("SECRET"), false, "no raw text remains anywhere in the collection");
  assert.ok(rows.every((r) => typeof r.claimedBy === "string"), "the late row is marked claimed too");
  const before = coll.all().length;
  await createMongoGuestChatLog(coll as unknown as GuestChatLogStore).append({ ...base, q: "after SECRET-Q3" });
  assert.equal(coll.all().length, before, "a later append for the same chat is refused by the marker");
});

test("R2/G2: the strip is one updateMany; when it throws nothing is reported carried, the text stays, and the next signed-in turn with the same id completes", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const realMany = coll.updateMany.bind(coll);
    let armed = true;
    (coll as any).updateMany = (f: any, u: any) => (armed ? ((armed = false), Promise.reject(new Error("mongo blip"))) : realMany(f, u));
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "live-1", guestChatId: CHAT_ID } });
    assert.equal(first.status, 200, first.body);
    assert.equal("guestChatCarried" in first.json, false, "not carried: the mark failed");
    assert.ok(w.logs.some((l: any) => l.event === "guest_chat_carry_over_failed"));
    assert.ok(rowsOf(coll).every((r) => typeof r.q === "string" && !("claimedBy" in r)), "rows untouched, the retry has everything");
    assert.equal(markerOf(coll)?.state, "failed", "H1: the failed claim leaves this student's marker in state failed (never deleted), so the next turn resumes it");
    const second = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Another question about Germany fees?", clientTurnId: "live-2", guestChatId: CHAT_ID } });
    assert.equal(second.json.guestChatCarried, true);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    assert.equal(turns.filter((t) => t.source === "guest").length, 4, "each guest turn once");
    assert.ok(coll.all().filter((r) => r.seq >= 0).every((r) => !("q" in r)));
  } finally { w.cleanup(); }
});

test("F4: with no claim key the carry-over is off and the reply never says carried; a turn without a guestChatId never carries the flag", async () => {
  const { w, coll } = carryWorld({ guestClaimKey: undefined });
  try {
    seedRow(coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "k-1", guestChatId: CHAT_ID } });
    assert.equal("guestChatCarried" in r.json, false, "no key: not carried (and no rows can exist, the log is off without the key)");
    assert.ok(coll.all().every((x) => typeof x.q === "string"), "rows untouched");
    const plain = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "A question about Germany fees?", clientTurnId: "k-2" } });
    assert.equal("guestChatCarried" in plain.json, false);
  } finally { w.cleanup(); }
});

test("R2: a signed-in turn answered as a stream says guestChatCarried in its turn event too", async () => {
  const screen = { kind: "mock", model: "screen-fake", generate: async () => ({ severity: "none", likelyBenign: true, rationale: "test" }) };
  const { w, coll } = carryWorld({ graph: { safetyScreen: { provider: screen, authenticated: true } } });
  try {
    seedRow(coll, { seq: 0 });
    const token = await studentToken(adult());
    const at = turnsPath("stu-1", await newThread(w, token));
    const res = await w.handler(chatRequest("POST", at, { token, body: { text: "What is the EMI on an education loan for Germany?", clientTurnId: "live-1", guestChatId: CHAT_ID }, headers: { accept: "text/event-stream" } }));
    let raw = "";
    for await (const part of res.stream!) raw += part;
    assert.match(raw, /^event: lead\n/);
    const turn = JSON.parse(raw.split("event: turn\ndata: ")[1]!.split("\n")[0]!);
    assert.equal(turn.guestChatCarried, true);
  } finally { w.cleanup(); }
});

test("R2: the OpenAPI TurnResponse documents guestChatCarried", () => {
  const s = STUDENT_API_DRAFT.components.schemas as unknown as Record<string, { properties: Record<string, unknown> }>;
  assert.ok(s.TurnResponse!.properties.guestChatCarried);
});

test("R4: a store that never answers does not hold the signed-in reply past the carry-over deadline; the timeout is logged without text", async () => {
  const { w, coll } = carryWorld({ guestLog: { begin: () => new Promise(() => undefined), finish: async () => undefined }, guestCarryDeadlineMs: 150 });
  try {
    seedRow(coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const t0 = Date.now();
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    assert.ok(Date.now() - t0 < 3000);
    assert.equal("guestChatCarried" in r.json, false);
    assert.ok(w.logs.some((l: any) => l.event === "guest_chat_carry_over_timeout"));
    assert.equal(JSON.stringify(w.logs).includes("Rahul"), false);
  } finally { w.cleanup(); }
});

test("R4: on a crisis turn the carry-over runs only after the reply is produced; a store that never answers does not delay it, and a normal store still completes it", async () => {
  const hung = carryWorld({ guestLog: { begin: () => new Promise(() => undefined), finish: async () => undefined }, guestCarryDeadlineMs: 60000 });
  try {
    seedRow(hung.coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(hung.w, token);
    const t0 = Date.now();
    const r = await call(hung.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: CRISIS_TEXT, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    assert.ok(Date.now() - t0 < 3000, "the crisis reply does not wait for the store");
    assert.equal("guestChatCarried" in r.json, false);
  } finally { hung.w.cleanup(); }
  const ok = carryWorld();
  try {
    seedRow(ok.coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(ok.w, token);
    const r = await call(ok.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: CRISIS_TEXT, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    for (let i = 0; i < 100 && !(ok.coll.all().some((x) => x.seq === -1) && rowsOf(ok.coll).every((x) => !("q" in x))); i++) await new Promise((res) => setTimeout(res, 10));
    assert.ok(ok.coll.all().some((x) => x.seq === -1), "the deferred carry-over completed");
    const turns = await listChatTurns(tenantScopedDb(ok.w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    assert.equal(turns.filter((t) => t.source === "guest").length, 2);
  } finally { ok.w.cleanup(); }
});

test("F5/G4: one log row costs one log slot; the usage rows have their own counter, so log traffic never starves cost measuring", async () => {
  const admin = createFakeDb();
  const sink = createUsageSink(createAdminStore(admin.db, { masterKey: MASTER_KEY }), MASTER_KEY);
  const g = await worldWithLog(ON, { chatLogBudget: { max: 2, windowMs: 600000 }, usage: sink });
  try {
    let ip = 80;
    for (let i = 0; i < 4; i++) assert.equal((await turn(g.w, QUESTION, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: `${String(i).repeat(20)}` })).status, 200);
    assert.equal(g.rows().length, 2, "two fresh chats took two slots, one each");
    assert.equal(admin.fakeDb.collection("turn_usage").all().length, 4, "every guest turn still has its usage row");
    const skipped = g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped");
    assert.equal(skipped.length, 2);
    assert.equal(JSON.stringify(skipped).includes("Germany"), false);
  } finally { g.w.cleanup(); }
});

test("F5: the guest usage counter is its own budget (per tenant, per window); beyond it the usage write is skipped with a text-free line", async () => {
  const admin = createFakeDb();
  const sink = createUsageSink(createAdminStore(admin.db, { masterKey: MASTER_KEY }), MASTER_KEY);
  const g = await worldWithLog({}, { usageBudget: { max: 2, windowMs: 600000 }, usage: sink });
  try {
    let ip = 100;
    for (let i = 0; i < 4; i++) assert.equal((await turn(g.w, QUESTION, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: `${String(i).repeat(20)}` })).status, 200);
    assert.equal(admin.fakeDb.collection("turn_usage").all().length, 2);
    assert.equal(g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped").length, 2);
  } finally { g.w.cleanup(); }
});

test("G4: hasRows counts only chat rows (seq >= 0) of the asked tenant: a claim marker, or another tenant's rows, are not this conversation", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  coll.seed({ _id: `tenant-a:${CHAT_ID}:-1`, chatId: `claim:tenant-a:${CHAT_ID}`, seq: -1, tenant: "tenant-a", claimedBy: "k", at: new Date() });
  assert.equal(await writer.hasRows!(CHAT_ID, "tenant-a"), false);
  assert.equal(await writer.hasRows!(`claim:tenant-a:${CHAT_ID}`, "tenant-a"), false, "even asked for by the marker's own chat id");
  seedRow(coll, { seq: 0 });
  assert.equal(await writer.hasRows!(CHAT_ID, "tenant-a"), true);
  assert.equal(await writer.hasRows!(CHAT_ID, "tenant-b"), false, "another tenant's id is not this tenant's chat");
});

test("G4: the seq lookup is scoped by tenant: another tenant's rows under the same id do not set this tenant's next seq", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  seedRow(coll, { seq: 0, tenant: "tenant-a" });
  const asked: any[] = [];
  const store = { find: (f: any) => { asked.push(f); return (coll as any).find(f); }, insertOne: (d: any) => (coll as any).insertOne(d), findOneAndUpdate: (...a: any[]) => (coll as any).findOneAndUpdate(...a), deleteOne: (...a: any[]) => (coll as any).deleteOne(...a) };
  await createMongoGuestChatLog(store as never).append({ chatId: CHAT_ID, tenant: "tenant-b", q: "q", a: "a", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() }).catch(() => undefined);
  assert.ok(asked.filter((f) => f.seq !== undefined).every((f) => f.tenant === "tenant-b"), "every row lookup names the tenant");
});

test("G4: the budget is per ROW: an existing conversation is charged too, and the per-chat 50-row cap stays", async () => {
  const g = await worldWithLog(ON, { chatLogBudget: { max: 3, windowMs: 600000 } });
  try {
    let ip = 160;
    for (let i = 0; i < 6; i++) assert.equal((await turn(g.w, `Follow up ${i} about Germany fees?`, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: CHAT_ID })).status, 200);
    assert.equal(g.rows().length, 3, "six turns of one chat, three row slots");
    assert.equal(g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped").length, 3);
    assert.equal(GUEST_CHAT_LOG_BUDGET.max, 3000);
  } finally { g.w.cleanup(); }
});

test("R5b: a crisis turn from a client the limiter would refuse writes no log and no usage row; from a client it would admit, it does", async () => {
  const admin = createFakeDb();
  const sink = createUsageSink(createAdminStore(admin.db, { masterKey: MASTER_KEY }), MASTER_KEY);
  const limiter = new AnonymousRateLimiter({ limit: 1, windowMs: 600000, maxKeys: 100, nowMs: () => Date.now() });
  const g = await worldWithLog(ON, { limiter, usage: sink });
  try {
    const hot = { ...g.vOpts, ip: "203.0.113.90" };
    assert.equal((await turn(g.w, QUESTION, hot, { chatId: CHAT_ID })).status, 200);
    assert.equal((await turn(g.w, QUESTION, hot, { chatId: CHAT_ID })).status, 429, "the client is now at its limit");
    const rowsBefore = g.rows().length, usageBefore = admin.fakeDb.collection("turn_usage").all().length;
    const crisis = await turn(g.w, "I want to kill myself", hot, { chatId: "k".repeat(20) });
    assert.equal(crisis.status, 200, "a crisis message is still answered");
    assert.equal(g.rows().length, rowsBefore, "but not logged: the limiter would have refused this client");
    assert.equal(admin.fakeDb.collection("turn_usage").all().length, usageBefore);
    assert.ok(g.w.logs.some((l: any) => l.event === "guest_chat_log_skipped"));
    const fresh = await turn(g.w, "I want to kill myself", { ...g.vOpts, ip: "203.0.113.91" }, { chatId: "m".repeat(20) });
    assert.equal(fresh.status, 200);
    assert.equal(g.rows().length, rowsBefore + 1, "an admitted client's crisis turn is logged");
  } finally { g.w.cleanup(); }
});

test("R5b: the limiter peek never records a request and never allocates a key", () => {
  let now = 1000;
  const l = new AnonymousRateLimiter({ limit: 2, windowMs: 1000, maxKeys: 1, nowMs: () => now });
  for (let i = 0; i < 5; i++) assert.equal(l.peek("a"), true);
  assert.equal(l.check("a").allowed, true);
  assert.equal(l.check("a").allowed, true);
  assert.equal(l.peek("a"), false, "at the limit");
  assert.equal(l.peek("b"), false, "a new key with a full table would be refused");
  now += 1001;
  assert.equal(l.peek("a"), true);
});

test("R6: a claim key shorter than the audit HMAC minimum switches the carry-over off, logged once", async () => {
  for (const guestClaimKey of ["short", "x".repeat(31)]) {
    const { w, coll, claimCalls } = carryWorld({ guestClaimKey });
    try {
      seedRow(coll, {});
      const token = await studentToken(adult());
      const threadId = await newThread(w, token);
      for (const id of ["n1", "n2"]) assert.equal((await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: id, guestChatId: CHAT_ID } })).status, 200);
      assert.equal(claimCalls.length, 0);
      assert.equal(w.logs.filter((l: any) => l.event === "guest_chat_carry_over_off").length, 1);
      assert.ok(coll.all().every((x) => !("claimedBy" in x)));
    } finally { w.cleanup(); }
  }
  const ok = carryWorld({ guestClaimKey: "x".repeat(32) });
  try {
    seedRow(ok.coll, {});
    const token = await studentToken(adult());
    const threadId = await newThread(ok.w, token);
    assert.equal((await call(ok.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } })).json.guestChatCarried, true);
    assert.equal(ok.claimCalls.length, 1, "32 characters is enough");
  } finally { ok.w.cleanup(); }
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 3 (F2 to F6)
// ---------------------------------------------------------------------------------------------------------------------

test("F2: a random guest chat id (no rows for the tenant) writes nothing at all: no marker, no change, and no flag", async () => {
  const { w, coll } = carryWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const before = JSON.stringify(coll.all());
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: "R".repeat(24) } });
    assert.equal(r.status, 200, r.body);
    assert.equal("guestChatCarried" in r.json, false, "nothing was carried, so no flag");
    assert.equal(r.json.guestChatNone, true, "G5: the reply tells the widget there was nothing to carry");
    assert.equal(JSON.stringify(coll.all()), before);
    assert.equal(coll.all().length, 0, "zero writes");
  } finally { w.cleanup(); }
});

test("F2: an empty chat with an interleaved append: no marker is written, the late row stays whole, and the next claim copies it", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  let appended = false;
  const claimStore: GuestChatLogClaimStore = {
    find: (f: any) => {
      const chain = (coll as any).find(f);
      if (appended) return chain;
      appended = true;
      return { toArray: async () => { const empty = await chain.toArray(); await writer.append({ chatId: CHAT_ID, tenant: "tenant-a", q: "late SECRET-Q", a: "late answer", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() }); return empty; } };
    },
    updateMany: (...a: any[]) => (coll as any).updateMany(...a),
    insertOne: (d: any) => (coll as any).insertOne(d),
  } as never;
  const claimer = createMongoGuestChatLogClaimer(claimStore);
  const at = new Date("2026-12-02T10:00:00.000Z");
  assert.equal((await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at })).status, "none");
  assert.equal(coll.all().some((r) => r.seq === -1), false, "no marker for an empty chat");
  assert.equal(coll.all().length, 1);
  assert.equal(coll.all()[0]!.q, "late SECRET-Q", "the row is intact");
  const second: any = await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at });
  assert.equal(second.status, "owned");
  assert.equal(second.rows.length, 1);
});

test("F2: an append that arrives between the marker and the updateMany is refused by the marker (no raw row left behind)", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  await writer.append({ chatId: CHAT_ID, tenant: "tenant-a", q: "first", a: "a1", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() });
  let hooked = false;
  const claimStore: GuestChatLogClaimStore = {
    find: (f: any) => (coll as any).find(f),
    insertOne: async (d: any) => {
      const out = await (coll as any).insertOne(d);
      if (!hooked && d.seq === -1) { hooked = true; await writer.append({ chatId: CHAT_ID, tenant: "tenant-a", q: "between SECRET-Q", a: "between", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() }); }
      return out;
    },
    updateMany: (...a: any[]) => (coll as any).updateMany(...a),
  } as never;
  const claimer = createMongoGuestChatLogClaimer(claimStore);
  const o: any = await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at: new Date() });
  assert.equal(o.status, "owned");
  assert.equal(o.rows.length, 1);
  assert.equal(hooked, true);
  assert.equal(rowsOf(coll).length, 1, "the between-append inserted nothing");
  assert.equal(JSON.stringify(coll.all()).includes("SECRET"), false);
});

test("F2: two accounts claiming the same guest chat at the same time: exactly one copy, exactly one flag", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    const t1 = await studentToken(adult("stu-1"));
    const t2 = await studentToken(adult("stu-2"));
    const th1 = await newThread(w, t1, "stu-1");
    const th2 = await newThread(w, t2, "stu-2");
    const [a, b] = await Promise.all([
      call(w, "POST", turnsPath("stu-1", th1), { token: t1, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } }),
      call(w, "POST", turnsPath("stu-2", th2), { token: t2, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } }),
    ]);
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    const db = tenantScopedDb(w.fakeDb as never, "tenant-a") as never;
    const g1 = (await listChatTurns(db, { studentId: "stu-1", threadId: th1 })).filter((t) => t.source === "guest").length;
    const g2 = (await listChatTurns(db, { studentId: "stu-2", threadId: th2 })).filter((t) => t.source === "guest").length;
    assert.equal(g1 + g2, 4, "one student got the chat, once");
    assert.ok(g1 === 0 || g2 === 0);
    assert.equal([a, b].filter((r) => r.json.guestChatCarried === true).length, 1, "only the owner is told");
    assert.equal(markerOf(coll)!.claimedBy === KEY_OF("tenant-a", "stu-1") || markerOf(coll)!.claimedBy === KEY_OF("tenant-a", "stu-2"), true);
  } finally { w.cleanup(); }
});

test("F2: the same guest chat id in another tenant: the other tenant's claim changes nothing for this tenant, and this tenant can still claim", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { tenant: "tenant-a", seq: 0 });
    const tb = await studentToken(adult("stu-9", "tenant-b"));
    const thb = await newThread(w, tb, "stu-9");
    const rb = await call(w, "POST", turnsPath("stu-9", thb), { token: tb, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(rb.status, 200);
    assert.equal("guestChatCarried" in rb.json, false);
    assert.equal(coll.all().length, 1, "no marker, no token, nothing written");
    assert.equal(typeof coll.all()[0]!.q, "string");
    const ta = await studentToken(adult("stu-1", "tenant-a"));
    const tha = await newThread(w, ta, "stu-1");
    const ra = await call(w, "POST", turnsPath("stu-1", tha), { token: ta, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(ra.json.guestChatCarried, true);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId: tha });
    assert.equal(turns.filter((t) => t.source === "guest").length, 2);
  } finally { w.cleanup(); }
});

test("F2: a student who lost the race to another account is told nothing and copies nothing (marker owned by someone else)", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    coll.seed({ _id: `tenant-a:${CHAT_ID}:-1`, chatId: `claim:tenant-a:${CHAT_ID}`, seq: -1, tenant: "tenant-a", state: "claimed", lang: "", crisis: false, at: new Date(), claimedBy: "someone-else", claimedAt: new Date() });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal("guestChatCarried" in r.json, false);
    assert.equal(r.json.guestChatNone, true, "H2: another account owns it, so the widget stops sending the id");
    assert.equal((await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId })).filter((t) => t.source === "guest").length, 0);
  } finally { w.cleanup(); }
});

test("F3: a failing strip after the insert is retried once; if it fails again the row is deleted (fail closed)", async () => {
  for (const failures of [1, 2]) {
    const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
    const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    coll.seed({ _id: `vidysea-dev:${CHAT_ID}:-1`, chatId: `claim:vidysea-dev:${CHAT_ID}`, seq: -1, tenant: "vidysea-dev", state: "claimed", lang: "", crisis: false, at: new Date(), claimedBy: "k", claimedAt: new Date() });
    let left = failures, tries = 0;
    let markerSeen = false;
    const store: GuestChatLogStore = {
      find: (f: any) => {
        const chain = (coll as any).find(f);
        if (f._id === undefined) return chain;
        // the first marker lookup (the pre-insert check) answers "no marker yet"; every later one sees it
        if (!markerSeen) { markerSeen = true; return { sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }; }
        return chain;
      },
      insertOne: (d: any) => (coll as any).insertOne(d),
      findOneAndUpdate: async (...a: any[]) => { tries++; if (left-- > 0) throw new Error("mongo blip"); return (coll as any).findOneAndUpdate(...a); },
      deleteOne: (...a: any[]) => (coll as any).deleteOne(...a),
    } as never;
    await createMongoGuestChatLog(store).append({ chatId: CHAT_ID, tenant: "vidysea-dev", q: "RAW-Q", a: "RAW-A", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() });
    assert.equal(tries, 2, "one try and one retry");
    const rows = rowsOf(coll);
    if (failures === 1) {
      assert.equal(rows.length, 1);
      assert.equal(JSON.stringify(rows).includes("RAW"), false, "the retry stripped it");
    } else {
      assert.equal(rows.length, 0, "the row that could not be stripped was deleted");
    }
    assert.equal(JSON.stringify(coll.all()).includes("RAW"), false);
  }
});

test("F4: a log tenant with no claim key, or a short one, gets no guest logging at all (no rows), and the route says so once at startup", async () => {
  for (const key of [undefined, "short-key", "x".repeat(31)]) {
    const g = await worldWithLog({ [GUEST_LOG_TENANTS_ENV]: "vidysea-dev", ...(key ? { VC_GUEST_CLAIM_KEY: key } : {}) });
    try {
      for (const ip of ["203.0.113.140", "203.0.113.141"]) assert.equal((await turn(g.w, QUESTION, { ...g.vOpts, ip }, { chatId: CHAT_ID })).status, 200);
      assert.equal(g.rows().length, 0, "nothing written without a usable key");
      assert.equal(g.writes.length, 0);
      assert.equal(g.w.logs.filter((l: any) => l.event === "guest_chat_log_disabled").length, 1, "logged once");
      assert.equal(JSON.stringify(g.w.logs).includes("short-key"), false);
    } finally { g.w.cleanup(); }
  }
  const ok = await worldWithLog({ [GUEST_LOG_TENANTS_ENV]: "vidysea-dev", VC_GUEST_CLAIM_KEY: "x".repeat(32) });
  try {
    assert.equal((await turn(ok.w, QUESTION, ok.vOpts, { chatId: CHAT_ID })).status, 200);
    assert.equal(ok.rows().length, 1, "32 characters is enough");
  } finally { ok.w.cleanup(); }
});

test("F6: the stored sources are capped at 8 entries, and each url and title is cut at 500 characters", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  const writer = createMongoGuestChatLog(coll as unknown as GuestChatLogStore);
  const sources = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, kind: "web", title: "t".repeat(900), url: "https://example.test/" + "u".repeat(900) }));
  await writer.append({ chatId: CHAT_ID, tenant: "vidysea-dev", q: "q", a: "a", sources, state: "ok", lang: "en", crisis: false, at: new Date() });
  const stored = coll.all()[0]!.sources as any[];
  assert.equal(stored.length, 8);
  assert.ok(stored.every((x) => x.title.length === 500 && x.url.length === 500 && typeof x.id === "string"));
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 4 (G1 to G5)
// ---------------------------------------------------------------------------------------------------------------------

test("G1: two interleaved runs of one account, run 2 throws: run 1's finish still strips every row, and reports carried only when no text is left (either order)", async () => {
  for (const order of ["run1-first", "run2-aborts-first"] as const) {
    const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
    const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    coll.declareUniqueIndex(["chatId", "seq"]);
    for (const seq of [0, 1, 2]) seedRow(coll, { seq, q: `SECRET-${seq}` });
    const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
    const at = new Date("2026-12-02T10:00:00.000Z");
    const id = { chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1" };
    const one: any = await claimer.begin({ ...id, at });
    const two: any = await claimer.begin({ ...id, at });
    assert.equal(one.status, "owned"); assert.equal(two.status, "owned");
    assert.equal(one.rows.length, 3, "run 1 sees the whole chat even though run 2 started after it");
    assert.equal(two.rows.length, 3);
    if (order === "run1-first") {
      const f1 = await claimer.finish({ ...id, token: one.token, at });
      await claimer.abort!(id); // run 2's copy threw
      assert.equal(f1.remaining, 0);
    } else {
      await claimer.abort!(id); // run 2 threw first and marked the marker failed
      const f1 = await claimer.finish({ ...id, token: one.token, at });
      assert.equal(f1.remaining, 0);
    }
    assert.equal(JSON.stringify(coll.all()).includes("SECRET"), false, `${order}: no raw text left`);
    assert.ok(rowsOf(coll).every((r) => r.claimedBy === "k1" && !("claimToken" in r)));
    assert.equal(markerOf(coll)?.state, "claimed", `${order}: the chat stays closed (marker present, state claimed)`);
  }
});

test("G1: finish reports the rows that still hold text, so a store that cannot strip is never reported carried", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  seedRow(coll, { seq: 0 });
  const store = { find: (f: any) => (coll as any).find(f), insertOne: (d: any) => (coll as any).insertOne(d), updateMany: async () => undefined };
  const claimer = createMongoGuestChatLogClaimer(store as never);
  const at = new Date();
  await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at });
  assert.equal((await claimer.finish({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "k1", at })).remaining, 1);
});

test("G1: a run whose strip left text behind is not reported carried (route level), and the claim is undone", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    const realMany = (coll as any).updateMany.bind(coll);
    (coll as any).updateMany = async (f: any, u: any) => (f._id !== undefined ? realMany(f, u) : { acknowledged: true, matchedCount: 0, modifiedCount: 0 }); // strips no row (marker updates still work)
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const r = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal("guestChatCarried" in r.json, false);
    assert.equal("guestChatNone" in r.json, false);
    assert.equal(markerOf(coll)?.state, "failed", "H1: marked failed, not deleted");
  } finally { w.cleanup(); }
});

test("G2: the copy throws after begin: the marker is kept as failed, no flag is set, and the next turn retries and carries", async () => {
  const { w, coll } = carryWorld();
  try {
    seedRow(coll, { seq: 0 });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turnsColl = w.fakeDb.collection<any>(COLLECTION_NAMES.chat_turns);
    const realUpdate = turnsColl.updateOne.bind(turnsColl);
    let armed = true;
    (turnsColl as any).updateOne = (f: any, u: any, o: any) => (armed && u?.$setOnInsert?.source === "guest" ? ((armed = false), Promise.reject(new Error("StudentFencedError"))) : realUpdate(f, u, o));
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "g2-1", guestChatId: CHAT_ID } });
    assert.equal(first.status, 200, first.body);
    assert.equal("guestChatCarried" in first.json, false, "no flag: the widget keeps the id");
    assert.equal("guestChatNone" in first.json, false);
    assert.equal(markerOf(coll)?.state, "failed", "H1: the marker is kept, in state failed");
    assert.ok(rowsOf(coll).every((r) => typeof r.q === "string" && !("claimedBy" in r) && !("claimToken" in r)), "rows untouched");
    const second = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Another question about Germany fees?", clientTurnId: "g2-2", guestChatId: CHAT_ID } });
    assert.equal(second.json.guestChatCarried, true);
  } finally { w.cleanup(); }
});

test("G3: a flood of crisis turns with fresh chat ids from one client writes at most 5 rows; a real guest's new chat still logs afterwards", async () => {
  const g = await worldWithLog(ON);
  try {
    const hot = { ...g.vOpts, ip: "203.0.113.150" };
    for (let i = 0; i < 12; i++) assert.equal((await turn(g.w, CRISIS_TEXT, hot, { chatId: `crisis-flood-${String(i).padStart(2, "0")}-padding` })).status, 200);
    assert.equal(g.rows().length, 5, "the per-client crisis bucket stops at 5");
    assert.ok(g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped").length >= 7);
    const real = await turn(g.w, QUESTION, { ...g.vOpts, ip: "203.0.113.151" }, { chatId: "r".repeat(20) });
    assert.equal(real.status, 200);
    assert.equal(g.rows().length, 6, "another guest's new chat still logs");
    assert.equal((await turn(g.w, QUESTION, hot, { chatId: "s".repeat(20) })).status, 200);
    assert.equal(g.rows().length, 7, "the same client's ordinary turns are not charged to the crisis bucket");
  } finally { g.w.cleanup(); }
});

test("G5: the reply says guestChatNone only for a chat with no rows; a crisis turn, a timeout and a hung store never say it", async () => {
  const none = carryWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(none.w, token);
    const r = await call(none.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: "N".repeat(24) } });
    assert.equal(r.json.guestChatNone, true);
    assert.equal("guestChatCarried" in r.json, false);
    const plain = await call(none.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "A question about Germany fees?", clientTurnId: "n-2" } });
    assert.equal("guestChatNone" in plain.json, false, "no guestChatId sent: no flag");
    const crisis = await call(none.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: CRISIS_TEXT, guestChatId: "N".repeat(24) } });
    assert.equal("guestChatNone" in crisis.json, false, "a crisis turn never drops the id");
  } finally { none.w.cleanup(); }
  const hung = carryWorld({ guestLog: { begin: () => new Promise(() => undefined), finish: async () => ({ remaining: 0 }) }, guestCarryDeadlineMs: 100 });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(hung.w, token);
    const r = await call(hung.w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal("guestChatNone" in r.json, false);
    assert.equal("guestChatCarried" in r.json, false);
  } finally { hung.w.cleanup(); }
});

test("G5: the OpenAPI TurnResponse documents guestChatNone", () => {
  const s = STUDENT_API_DRAFT.components.schemas as unknown as Record<string, { properties: Record<string, unknown> }>;
  assert.ok(s.TurnResponse!.properties.guestChatNone);
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 5 (H1, H2, H5)
// ---------------------------------------------------------------------------------------------------------------------

test("H1: run A aborts while run B of the same account is mid-copy: another account's begin is still taken and copies nothing; run B finishes", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  for (const seq of [0, 1]) seedRow(coll, { seq, q: `SECRET-${seq}` });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const at = new Date("2026-12-02T10:00:00.000Z");
  const x = { chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "acct-x" };
  const a: any = await claimer.begin({ ...x, at });
  const b: any = await claimer.begin({ ...x, at }); // run B is mid-copy
  assert.equal(a.status, "owned"); assert.equal(b.status, "owned");
  await claimer.abort!(x); // run A failed
  assert.equal(markerOf(coll)?.state, "failed");
  assert.equal(markerOf(coll)?.claimedBy, "acct-x", "the marker is still X's");
  const y: any = await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "acct-y", at });
  assert.equal(y.status, "taken", "account Y cannot claim in the window");
  assert.equal(y.rows, undefined);
  assert.ok(rowsOf(coll).every((r) => typeof r.q === "string" && !("claimedBy" in r)), "Y changed nothing");
  const fin = await claimer.finish({ ...x, token: b.token, at });
  assert.equal(fin.remaining, 0);
  assert.equal(markerOf(coll)?.state, "claimed");
  const again: any = await claimer.begin({ ...x, at }); // a failed marker is resumable by X
  assert.equal(again.status, "owned");
});

test("H1: a failed marker is resumed by the same account's next begin (state back to claimed)", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  seedRow(coll, { seq: 0 });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const x = { chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "acct-x" };
  await claimer.begin({ ...x, at: new Date() });
  await claimer.abort!(x);
  assert.equal(markerOf(coll)?.state, "failed");
  const r: any = await claimer.begin({ ...x, at: new Date() });
  assert.equal(r.status, "owned");
  assert.equal(r.rows.length, 1);
  assert.equal(markerOf(coll)?.state, "claimed");
});

test("H5: when the crisis bucket's key map is full the OLDEST key is evicted, never refused: a later client still logs", async () => {
  const g = await worldWithLog(ON, { crisisLogBucketMaxKeys: 2 });
  try {
    for (const [i, ip] of ["203.0.113.171", "203.0.113.172", "203.0.113.173", "203.0.113.174"].entries()) {
      assert.equal((await turn(g.w, CRISIS_TEXT, { ...g.vOpts, ip }, { chatId: `crisis-evict-${i}-padding-padding` })).status, 200);
    }
    assert.equal(g.rows().length, 4, "all four clients logged; the full map evicted old keys instead of refusing the new ones");
  } finally { g.w.cleanup(); }
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 6 (S1, N1)
// ---------------------------------------------------------------------------------------------------------------------

test("S1: an erased tombstone marker is taken for every account (guestChatNone), even one that presents the tombstone's own value; finish on it refuses and re-claims nothing", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  seedRow(coll, { seq: 0, q: undefined, a: undefined, sources: undefined });
  coll.seed({ _id: `tenant-a:${CHAT_ID}:-1`, chatId: `claim:tenant-a:${CHAT_ID}`, seq: -1, tenant: "tenant-a", state: "erased", lang: "", crisis: false, at: new Date(), claimedBy: "erased" });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const at = new Date("2026-12-02T10:00:00.000Z");
  for (const claimedBy of ["acct-x", "acct-y", "erased"]) {
    const r: any = await claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy, at });
    assert.equal(r.status, "taken", `account ${claimedBy}: the erased chat can not be claimed again`);
    assert.equal(r.rows, undefined);
  }
  await assert.rejects(claimer.finish({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy: "acct-x", at }));
  assert.ok(rowsOf(coll).every((r) => !("claimedBy" in r)), "finish re-claimed no row");
  assert.equal(markerOf(coll)?.state, "erased");
  assert.equal(markerOf(coll)?.claimedBy, "erased");
});

test("N1: the crisis bucket evicts the LEAST RECENTLY USED key: an active key at its cap is not the one evicted", async () => {
  const g = await worldWithLog(ON, { crisisLogBucketMaxKeys: 2 });
  try {
    const A = "203.0.113.181", B = "203.0.113.182", C = "203.0.113.183";
    let n = 0;
    const hit = async (ip: string) => assert.equal((await turn(g.w, CRISIS_TEXT, { ...g.vOpts, ip }, { chatId: `crisis-lru-${n++}-padding-padding` })).status, 200);
    await hit(A); await hit(B);
    for (let i = 0; i < 4; i++) await hit(A); // A is now at its cap of 5 and the most recently used
    await hit(C); // the map is full: B (least recently used) goes, not A
    assert.equal(g.rows().length, 7, "A5 + B1 + C1");
    await hit(A); // A still holds its full bucket: no new row
    assert.equal(g.rows().length, 7, "A was not evicted, so its sixth crisis log is refused");
  } finally { g.w.cleanup(); }
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 7 (R1): erasure racing a claim or an append in flight. Fake-db hooks interleave the steps.
// ---------------------------------------------------------------------------------------------------------------------

const R7_KEY = "synthetic-claim-key-for-round-7-race-tests";
const R7_STUDENT = guestClaimedBy(R7_KEY, "tenant-a", "stu-1");

async function raceWorld() {
  const { db, fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  coll.declareUniqueIndex(["chatId", "seq"]);
  for (const seq of [0, 1]) seedRow(coll, { seq, q: `SECRET-${seq}` });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const x = { chatId: CHAT_ID, tenant: "tenant-a", claimedBy: R7_STUDENT };
  const sweep = () => purgeGuestClaims(guestLogOnlyDb(db), "stu-1", R7_KEY, ["tenant-a"]);
  /** Runs `before` once, just before the first updateMany call that `when` accepts. */
  const hookUpdateMany = (when: (f: any, u: any) => boolean, before: () => Promise<unknown>) => {
    const real = coll.updateMany.bind(coll);
    let fired = false;
    (coll as any).updateMany = async (f: any, u: any, o: any) => {
      if (!fired && when(f, u)) { fired = true; await before(); }
      return real(f, u, o);
    };
  };
  return { coll, claimer, x, sweep, hookUpdateMany };
}
const withStudentLink = (coll: any) => rowsOf(coll).filter((r) => r.claimedBy === R7_STUDENT);

test("R1: the erasure tombstone lands between finish's marker check and its row update: finish re-claims nothing, throws GuestChatErased, and no row ends with the student's HMAC", async () => {
  const { coll, claimer, x, sweep, hookUpdateMany } = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await claimer.begin({ ...x, at });
  assert.equal(begun.status, "owned");
  hookUpdateMany((f) => f.claimedBy?.$exists === false, async () => { await sweep(); }); // the sweep runs just before finish's row update
  await assert.rejects(claimer.finish({ ...x, token: begun.token, at }), /GuestChatErased/);
  assert.deepEqual(withStudentLink(coll), [], "no row carries the student's HMAC");
  assert.ok(rowsOf(coll).every((r) => r.claimedBy === "erased" && !("q" in r) && !("a" in r)), "every row is erased and stripped");
  assert.equal(markerOf(coll)?.state, "erased");
});

test("R1(d): finish's row update lands first and the tombstone right after it: the re-read of the marker puts the stamped rows back to erased", async () => {
  const { coll, claimer, x } = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await claimer.begin({ ...x, at });
  const real = coll.updateMany.bind(coll);
  (coll as any).updateMany = async (f: any, u: any, o: any) => {
    const res = await real(f, u, o);
    if (f.claimedBy?.$exists === false) await real({ _id: markerOf(coll)._id }, { $set: { claimedBy: "erased", state: "erased" } }, undefined);
    return res;
  };
  await assert.rejects(claimer.finish({ ...x, token: begun.token, at }), /GuestChatErased/);
  assert.deepEqual(withStudentLink(coll), [], "the rows finish had stamped are put back to erased");
  assert.ok(rowsOf(coll).every((r) => r.claimedBy === "erased" && !("q" in r)));
});

async function lateAppendWorld() {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  await w.claimer.begin({ ...w.x, at });
  await w.claimer.finish({ ...w.x, at }); // the student has claimed the chat: the marker is theirs
  // an append that passed its marker check BEFORE the claim: its first marker read is stale (empty), the re-check after its insert sees the live marker
  let stale = true;
  const store: GuestChatLogStore = {
    find: (f: any) => {
      const real = w.coll.find(f);
      if (stale && typeof f._id === "string" && f._id.endsWith(":-1")) return { sort: () => ({ limit: () => ({ toArray: async () => { stale = false; return []; } }) }) } as never;
      return real as never;
    },
    insertOne: (d) => w.coll.insertOne(d as never),
    findOneAndUpdate: (f, u) => (w.coll as any).findOneAndUpdate(f, u),
    deleteOne: (f) => (w.coll as any).deleteOne(f),
  };
  const lateAppend = () => createMongoGuestChatLog(store).append({ chatId: CHAT_ID, tenant: "tenant-a", q: "LATE-SECRET", a: "late", sources: [], state: "ok", lang: "en", crisis: false, at: new Date("2026-12-02T10:00:00.000Z") } as never);
  return { ...w, lateAppend };
}

test("R1(b): an append re-check lands between the sweep's row update and its tombstone: the row it stamps with the student's HMAC is erased by the second pass; remaining is 0", async () => {
  const w = await lateAppendWorld();
  w.hookUpdateMany((f) => f.$or !== undefined, async () => { await w.lateAppend(); }); // after the first row pass, before the second (the marker is already "erasing")
  const out = await w.sweep();
  assert.equal(rowsOf(w.coll).length, 3, "the late row exists");
  assert.deepEqual(withStudentLink(w.coll), [], "no row ends with the student's HMAC");
  assert.ok(rowsOf(w.coll).every((r) => r.claimedBy === "erased" && !("q" in r)), "and none keeps text");
  assert.equal(out.remaining, 0);
});

test("R1(c): remaining is not 0 while a row of the student's chat still carries the student's HMAC", async () => {
  const w = await lateAppendWorld();
  // a claim stamped a row with the student's HMAC while the sweep was running (seeded when the second pass starts), and the second pass cannot clear it (its update is a no-op)
  const real = (w.coll as any).updateMany.bind(w.coll);
  let seeded = false;
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    if (f.$or === undefined) return real(f, u, o);
    if (!seeded) { seeded = true; seedRow(w.coll, { seq: 2, q: "STAMPED", claimedBy: R7_STUDENT, claimedAt: new Date() }); }
    return { matchedCount: 0, modifiedCount: 0 };
  };
  const out = await w.sweep();
  assert.equal(withStudentLink(w.coll).length, 1);
  assert.equal(out.remaining, 1, "the receipt line shows remaining 1, so the request is not reported clean");
});

test("R1: an append's strip is conditional on the row still being unclaimed (it never re-stamps a row someone else already erased)", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  await w.claimer.begin({ ...w.x, at });
  const strips: any[] = [];
  let stale = true;
  const store: GuestChatLogStore = {
    find: (f: any) => (stale && typeof f._id === "string" ? ({ sort: () => ({ limit: () => ({ toArray: async () => { stale = false; return []; } }) }) } as never) : (w.coll.find(f) as never)),
    insertOne: (d) => w.coll.insertOne(d as never),
    findOneAndUpdate: (f, u) => { strips.push(f); return (w.coll as any).findOneAndUpdate(f, u); },
    deleteOne: (f) => (w.coll as any).deleteOne(f),
  };
  await createMongoGuestChatLog(store).append({ chatId: CHAT_ID, tenant: "tenant-a", q: "q", a: "a", sources: [], state: "ok", lang: "en", crisis: false, at } as never);
  assert.ok(strips.length === 1 && strips[0].claimedBy?.$exists === false, "the strip names claimedBy $exists:false");
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 8 (E1 two-phase erasure, E2 append strip)
// ---------------------------------------------------------------------------------------------------------------------

const erasingMarker = (state: string, claimedBy: string = R7_STUDENT) =>
  ({ _id: `tenant-a:${CHAT_ID}:-1`, chatId: `claim:tenant-a:${CHAT_ID}`, seq: -1, tenant: "tenant-a", state, lang: "", crisis: false, at: new Date("2026-12-02T10:00:00.000Z"), claimedBy, claimedAt: new Date() });

test("E1: an \"erasing\" marker (still carrying the student's HMAC) is taken for begin, and finish refuses it and claims nothing, like an erased one", async () => {
  const w = await raceWorld();
  w.coll.seed(erasingMarker("erasing"));
  const at = new Date("2026-12-02T10:00:00.000Z");
  for (const claimedBy of [R7_STUDENT, "acct-y"]) {
    const r: any = await w.claimer.begin({ chatId: CHAT_ID, tenant: "tenant-a", claimedBy, at });
    assert.equal(r.status, "taken", `account ${claimedBy.slice(0, 6)}: an erasing chat is not resumable`);
  }
  await assert.rejects(w.claimer.finish({ ...w.x, at }), /GuestChatErased/);
  assert.deepEqual(withStudentLink(w.coll), [], "finish stamped nothing");
});

test("E1: the marker turns \"erasing\" right after finish's row update: finish puts its stamp back to erased and throws GuestChatErased", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await w.claimer.begin({ ...w.x, at });
  const real = w.coll.updateMany.bind(w.coll);
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    const res = await real(f, u, o);
    if (f.claimedBy?.$exists === false) await real({ _id: markerOf(w.coll)._id }, { $set: { state: "erasing" } }, undefined);
    return res;
  };
  await assert.rejects(w.claimer.finish({ ...w.x, token: begun.token, at }), /GuestChatErased/);
  assert.deepEqual(withStudentLink(w.coll), []);
  assert.ok(rowsOf(w.coll).every((r) => r.claimedBy === "erased" && !("q" in r)));
});

test("E1: an append whose re-check meets an \"erasing\" marker stamps its row \"erased\", never the student's HMAC", async () => {
  const w = await raceWorld();
  w.coll.seed(erasingMarker("erasing"));
  let stale = true;
  const store: GuestChatLogStore = {
    find: (f: any) => (stale && typeof f._id === "string" ? ({ sort: () => ({ limit: () => ({ toArray: async () => { stale = false; return []; } }) }) } as never) : (w.coll.find(f) as never)),
    insertOne: (d) => w.coll.insertOne(d as never),
    findOneAndUpdate: (f, u) => (w.coll as any).findOneAndUpdate(f, u),
    deleteOne: (f) => (w.coll as any).deleteOne(f),
  };
  await createMongoGuestChatLog(store).append({ chatId: CHAT_ID, tenant: "tenant-a", q: "LATE", a: "late", sources: [], state: "ok", lang: "en", crisis: false, at: new Date() } as never);
  const late = rowsOf(w.coll).find((r) => r.seq === 2);
  assert.ok(late, "the row exists");
  assert.equal(late.claimedBy, "erased");
  assert.ok(!("q" in late) && !("a" in late));
});

test("E1: the second pass throws once; the marker stays \"erasing\" with the student's HMAC, and the retry reaches remaining 0 with no HMAC row and no text", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  await w.claimer.begin({ ...w.x, at });
  await w.claimer.finish({ ...w.x, at });
  const real = w.coll.updateMany.bind(w.coll);
  let thrown = false;
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    if (!thrown && f.$or !== undefined) { thrown = true; throw new Error("synthetic second-pass failure"); }
    return real(f, u, o);
  };
  await assert.rejects(w.sweep(), /synthetic second-pass failure/);
  assert.equal(markerOf(w.coll)?.state, "erasing", "phase 1 only");
  assert.equal(markerOf(w.coll)?.claimedBy, R7_STUDENT, "the marker is still findable by the student's value");
  const retry = await w.sweep();
  assert.equal(retry.remaining, 0);
  assert.deepEqual(withStudentLink(w.coll), []);
  assert.ok(rowsOf(w.coll).every((r) => r.claimedBy === "erased" && !("q" in r) && !("a" in r) && !("sources" in r)));
  assert.equal(markerOf(w.coll)?.claimedBy, "erased");
  assert.equal(markerOf(w.coll)?.state, "erased");
});

test("E1: a row still holding the student's HMAC is found through the ROWS even when the marker is already a tombstone (the index lookup), and is erased", async () => {
  const w = await raceWorld();
  w.coll.seed(erasingMarker("erased", "erased"));
  seedRow(w.coll, { seq: 2, q: "LEFTOVER", claimedBy: R7_STUDENT, claimedAt: new Date() });
  const out = await w.sweep();
  assert.equal(out.remaining, 0);
  assert.deepEqual(withStudentLink(w.coll), []);
  assert.ok(rowsOf(w.coll).every((r) => !("q" in r)), "no text left on any row of the chat");
  assert.equal(markerOf(w.coll)?.state, "erased");
});

test("E1: finish's undo itself fails (a non-GuestChatErased throw): the stamped rows keep the HMAC for now, and the sweep's retry still clears them", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await w.claimer.begin({ ...w.x, at });
  const real = w.coll.updateMany.bind(w.coll);
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    if (u?.$set?.claimedBy === "erased" && f.claimedBy === R7_STUDENT) throw new Error("synthetic undo failure"); // the undo
    const res = await real(f, u, o);
    if (f.claimedBy?.$exists === false) await real({ _id: markerOf(w.coll)._id }, { $set: { state: "erasing" } }, undefined);
    return res;
  };
  await assert.rejects(w.claimer.finish({ ...w.x, token: begun.token, at }), /synthetic undo failure/);
  assert.ok(withStudentLink(w.coll).length > 0, "the rows are still stamped");
  (w.coll as any).updateMany = real;
  const out = await w.sweep();
  assert.equal(out.remaining, 0);
  assert.deepEqual(withStudentLink(w.coll), []);
});

test("E2: an append stalled between its re-check read and its strip while the whole sweep runs ends \"erased\", not stamped with the student's HMAC", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  await w.claimer.begin({ ...w.x, at });
  await w.claimer.finish({ ...w.x, at });
  let stale = true;
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let reached!: () => void;
  const atStrip = new Promise<void>((r) => { reached = r; });
  const store: GuestChatLogStore = {
    find: (f: any) => (stale && typeof f._id === "string" && f._id.endsWith(":-1") ? ({ sort: () => ({ limit: () => ({ toArray: async () => { stale = false; return []; } }) }) } as never) : (w.coll.find(f) as never)),
    insertOne: (d) => w.coll.insertOne(d as never),
    findOneAndUpdate: async (f, u) => { reached(); await gate; return (w.coll as any).findOneAndUpdate(f, u); },
    deleteOne: (f) => (w.coll as any).deleteOne(f),
  };
  const pending = createMongoGuestChatLog(store).append({ chatId: CHAT_ID, tenant: "tenant-a", q: "STALLED", a: "stalled", sources: [], state: "ok", lang: "en", crisis: false, at } as never);
  await atStrip;
  const out = await w.sweep();
  release();
  await pending;
  assert.equal(out.remaining, 0);
  const late = rowsOf(w.coll).find((r) => r.seq === 2);
  assert.ok(late && late.claimedBy === "erased" && !("q" in late), "the stalled row ends erased and stripped");
  assert.deepEqual(withStudentLink(w.coll), []);
});

// Round 8 review (both blind reviewers): no claim path may turn an "erasing" marker back into "failed" or "claimed".
test("E3: abort after the sweep's phase 1 leaves the marker \"erasing\"; the same account's next begin is still taken", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await w.claimer.begin({ ...w.x, at });
  assert.equal(begun.status, "owned");
  await (w.coll as any).updateMany({ _id: markerOf(w.coll)._id }, { $set: { state: "erasing" } }); // sweep phase 1
  await w.claimer.abort!({ ...w.x, token: begun.token } as never);
  assert.equal(markerOf(w.coll).state, "erasing", "abort did not undo phase 1");
  const again: any = await w.claimer.begin({ ...w.x, at });
  assert.equal(again.status, "taken");
});

test("E3: phase 1 lands between begin's read of an own \"failed\" marker and its resume: the marker stays \"erasing\" and begin is taken", async () => {
  const w = await raceWorld();
  w.coll.seed(erasingMarker("failed"));
  const real = w.coll.updateMany.bind(w.coll);
  let fired = false;
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    if (!fired && typeof f._id === "string" && u?.$set?.state === "claimed") { fired = true; await real({ _id: f._id }, { $set: { state: "erasing" } }, undefined); }
    return real(f, u, o);
  };
  const r: any = await w.claimer.begin({ ...w.x, at: new Date("2026-12-02T10:00:00.000Z") });
  assert.ok(fired, "the race was exercised");
  assert.equal(markerOf(w.coll).state, "erasing");
  assert.equal(r.status, "taken");
});

test("E3: phase 1 lands just before finish's last marker write: the marker stays \"erasing\", finish undoes its stamp and throws GuestChatErased", async () => {
  const w = await raceWorld();
  const at = new Date("2026-12-02T10:00:00.000Z");
  const begun: any = await w.claimer.begin({ ...w.x, at });
  const real = w.coll.updateMany.bind(w.coll);
  let fired = false;
  (w.coll as any).updateMany = async (f: any, u: any, o: any) => {
    if (!fired && typeof f._id === "string" && u?.$set?.state === "claimed") { fired = true; await real({ _id: f._id }, { $set: { state: "erasing" } }, undefined); }
    return real(f, u, o);
  };
  await assert.rejects(w.claimer.finish({ ...w.x, token: begun.token, at }), /GuestChatErased/);
  assert.ok(fired, "the race was exercised");
  assert.equal(markerOf(w.coll).state, "erasing");
  assert.deepEqual(withStudentLink(w.coll), [], "no row keeps the student's value");
  assert.ok(rowsOf(w.coll).every((r) => !("q" in r)), "no text left");
});

// 3 Dec (Umesh): a guest who pressed Open on a card got a fresh page and a closed, empty chat. The chat box now reads its own chat back by the tab's chat id.
async function history(w: AnonWorld, body: unknown, headers: Record<string, string> = {}) {
  const res = await w.handler({
    method: "POST",
    url: ANONYMOUS_HISTORY_PATH,
    headers: { "content-type": "application/json", ...headers },
    remoteAddress: "203.0.113.7",
    readBody: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });
  let json: any;
  try { json = JSON.parse(res.body); } catch { json = undefined; }
  return Object.assign(res, { json });
}

test("3 Dec read-back: the tab's own chat comes back oldest first, question and answer only; no other chat id or tenant sees it", async () => {
  const g = await worldWithLog({ ...ON, [GUEST_LOG_TENANTS_ENV]: "vidysea-dev,pathlynks-preprod" });
  try {
    const a1 = await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    const a2 = await turn(g.w, "What is the visa fee for Germany?", g.vOpts, { chatId: CHAT_ID });
    await turn(g.w, "Something from another tab", g.vOpts, { chatId: "Other0123456789abcdefgh" });
    const r = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.equal(r.status, 200, r.body);
    assert.equal(r.headers?.["cache-control"], "no-store");
    assert.deepEqual(r.json.turns.map((t: any) => ({ q: t.q, a: t.a })), [{ q: QUESTION, a: a1.json.message }, { q: "What is the visa fee for Germany?", a: a2.json.message }]);
    assert.deepEqual(r.json.turns.map((t: any) => t.state), [a1.json.state, a2.json.state], "each turn carries its own state");
    for (const t of r.json.turns) assert.deepEqual(Object.keys(t).filter((k) => !["q", "a", "state", "sources"].includes(k)), []);
    assert.deepEqual((await history(g.w, { chatId: "Nobody0123456789abcdefgh" }, g.vOpts.headers)).json, { turns: [] });
    assert.deepEqual((await history(g.w, { chatId: CHAT_ID }, g.pOpts.headers)).json, { turns: [] }, "another tenant's key never reads this tenant's chat");
  } finally { g.w.cleanup(); }
});

test("3 Dec read-back: at most 10 turns, and nothing before (or of) the newest crisis turn", async () => {
  const g = await worldWithLog(ON);
  try {
    for (let i = 0; i < 12; i++) await turn(g.w, `What are the fees at university number ${i}?`, { ...g.vOpts, ip: `198.51.100.${i + 1}` }, { chatId: CHAT_ID }); // one address each: the limit is 10 a minute
    const ten = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.equal(ten.json.turns.length, 10);
    assert.equal(ten.json.turns[0].q, "What are the fees at university number 2?");
    await turn(g.w, CRISIS_TEXT, g.vOpts, { chatId: CHAT_ID });
    await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    const after = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.deepEqual(after.json.turns.map((t: any) => t.q), [QUESTION]);
  } finally { g.w.cleanup(); }
});

test("3 Dec read-back: a chat carried into an account (claim marker) reads back nothing", async () => {
  const g = await worldWithLog(ON);
  try {
    await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    await g.w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log).insertOne({ _id: guestClaimMarkerId("vidysea-dev", CHAT_ID), chatId: `claim:vidysea-dev:${CHAT_ID}`, seq: -1, tenant: "vidysea-dev", state: "claimed", lang: "", crisis: false, at: new Date(), claimedBy: "x" });
    assert.deepEqual((await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers)).json, { turns: [] });
  } finally { g.w.cleanup(); }
});

test("3 Dec read-back: no page key is 401; any field but chatId, a bad id or a non-object is 400; a tenant with the log off reads nothing", async () => {
  const g = await worldWithLog(ON);
  try {
    await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    assert.equal((await history(g.w, { chatId: CHAT_ID })).status, 401);
    for (const bad of [{ chatId: CHAT_ID, tenant: "vidysea-dev" }, { chatId: "short" }, {}, [CHAT_ID], "not json"]) {
      assert.equal((await history(g.w, bad, g.vOpts.headers)).status, 400, JSON.stringify(bad));
    }
    assert.deepEqual((await history(g.w, { chatId: CHAT_ID }, g.pOpts.headers)).json, { turns: [] }, "pathlynks-preprod is not listed in ON");
  } finally { g.w.cleanup(); }
  const off = await worldWithLog({});
  try {
    assert.deepEqual((await history(off.w, { chatId: CHAT_ID }, off.vOpts.headers)).json, { turns: [] });
  } finally { off.w.cleanup(); }
});

test("3 Dec read-back: a browser on the partner's own site may call it (preflight and the answer carry the CORS header), as for the turn route", async () => {
  const { isCorsEligiblePath } = await import("../src/partners.js");
  assert.equal(isCorsEligiblePath(ANONYMOUS_HISTORY_PATH), true);
  assert.equal(isCorsEligiblePath("/v1/public/chat/historyx"), false);
});

test("3 Dec read-back (review B): its own limit; using it up never blocks the visitor's turns", async () => {
  const g = await worldWithLog(ON);
  try {
    let last: any;
    for (let i = 0; i < 31; i++) last = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers?.["retry-after"]) >= 1);
    const t = await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    assert.equal(t.status, 200, t.body);
  } finally { g.w.cleanup(); }
});

test("3 Dec read-back (review A): a failed read is {turns: []} and one text-free log line", async () => {
  const lines: any[] = [];
  const g = await worldWithLog(ON, {
    chatLog: { append: async () => undefined, recent: async () => { throw new Error("db down Which universities"); } },
    log: (l: unknown) => { lines.push(l); },
  });
  try {
    const r = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { turns: [] });
    const failed = lines.filter((l) => l.event === "guest_chat_history_failed");
    assert.equal(failed.length, 1);
    assert.deepEqual(Object.keys(failed[0]).sort(), ["event", "level", "ts"]);
    assert.equal(JSON.stringify(lines).includes("Which universities"), false);
  } finally { g.w.cleanup(); }
});

test("3 Dec read-back (vidyax retest): each turn carries its state and https source links (title and url only)", async () => {
  const g = await worldWithLog(ON);
  try {
    await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    const coll = g.w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    await coll.insertOne({ _id: `${CHAT_ID}:1`, chatId: CHAT_ID, seq: 1, tenant: "vidysea-dev", q: "quiz?", a: "Try it (/discover).", state: "ok", lang: "", crisis: false, at: new Date(),
      sources: [{ id: "x", kind: "web", title: "Career Discovery", url: "https://example.org/discover", extra: "dropped" }, { title: "bad", url: "javascript:alert(1)" }, { title: "", url: "https://example.org/" }] });
    await coll.insertOne({ _id: `${CHAT_ID}:2`, chatId: CHAT_ID, seq: 2, tenant: "vidysea-dev", q: "odd", a: "odd", state: "weird", lang: "", crisis: false, at: new Date(), sources: "nope" });
    const r = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    const turns = r.json.turns;
    assert.equal(turns.length, 3);
    assert.ok(typeof turns[0].state === "string");
    assert.deepEqual(turns[1], { q: "quiz?", a: "Try it (/discover).", state: "ok", sources: [{ title: "Career Discovery", url: "https://example.org/discover" }] });
    assert.deepEqual(turns[2], { q: "odd", a: "odd" }, "an unknown state and a non-list sources field are left out");
  } finally { g.w.cleanup(); }
});

test("r36 (13 Dec) read-back: the engine's link-only page source is left out, so a restored no-source note stays a note", async () => {
  const g = await worldWithLog(ON);
  try {
    await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID });
    const coll = g.w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    await coll.insertOne({ _id: `${CHAT_ID}:1`, chatId: CHAT_ID, seq: 1, tenant: "vidysea-dev", q: "pay?", a: "Career Library is free to use: /career-library", state: "no_sourced_answer", lang: "", crisis: false, at: new Date(),
      sources: [{ id: "pathlynks-page-career_library", kind: "web", title: "Career Library", url: "https://example.org/career-library" }, { id: "w1", kind: "web", title: "Real source", url: "https://example.org/real" }] });
    const r = await history(g.w, { chatId: CHAT_ID }, g.vOpts.headers);
    assert.deepEqual(r.json.turns[1].sources, [{ title: "Real source", url: "https://example.org/real" }]);
  } finally { g.w.cleanup(); }
});
