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
import { COLLECTION_NAMES, GUEST_CHAT_LOG_FIELDS, VC_DB_NAME, createAdminStore, listChatTurns, tenantScopedDb } from "@vc/db";
import { createFakeDb, createFakeMongoClient } from "@vc/db/testing";
import { createUsageSink } from "../src/admin-routes.js";
import { MASTER_KEY } from "./admin-fixtures.js";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import {
  GUEST_CHAT_LOG_MAX_ROWS,
  GUEST_CHAT_LOG_MAX_TEXT,
  GUEST_LOG_TENANTS_ENV,
  createMongoGuestChatLog,
  createMongoGuestChatLogClaimer,
  guestLogTenantsFromEnv,
  type GuestChatLogClaimStore,
  type GuestChatLogStore,
} from "../src/anonymous.js";
import { ask, anonWorld, nonEmptyCollections, type AnonWorld } from "./anonymous-fixtures.js";
import { GERMANY_QUESTION, adult, call, chatWorld, newThread, studentToken, turnsPath } from "./chat-fixtures.js";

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

const ON = { [GUEST_LOG_TENANTS_ENV]: "vidysea-dev" };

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

test("D-177 fix 3: the writer refuses to append to a chat id that already has a claimed row", async () => {
  const g = await worldWithLog(ON);
  try {
    assert.equal((await turn(g.w, QUESTION, g.vOpts, { chatId: CHAT_ID })).status, 200);
    assert.equal(g.rows().length, 1);
    const coll = g.w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
    await coll.findOneAndUpdate({ _id: `${CHAT_ID}:0` }, { $set: { claimedBy: "k", claimedAt: new Date() }, $unset: { q: "", a: "", sources: "" } });
    const r = await turn(g.w, "A later guest question about Germany fees?", { ...g.vOpts, ip: "203.0.113.31" }, { chatId: CHAT_ID });
    assert.equal(r.status, 200, r.body);
    assert.equal(g.rows().length, 1, "no new row after a claim");
    assert.equal((await turn(g.w, QUESTION, { ...g.vOpts, ip: "203.0.113.32" }, { chatId: "Y".repeat(22) })).status, 200);
    assert.equal(g.rows().length, 2, "another chat id is unaffected");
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
      const r = await turn(g.w, `Question number ${i} about Germany fees?`, { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: CHAT_ID });
      assert.equal(r.status, 200, r.body);
    }
    assert.equal(g.rows().length, 2, "only the first two are written");
    const skipped = g.w.logs.filter((l: any) => l.event === "guest_chat_log_skipped");
    assert.equal(skipped.length, 2);
    assert.equal(JSON.stringify(skipped).includes("Germany"), false);
    assert.equal(JSON.stringify(skipped).includes(CHAT_ID), false);
    now += 600001;
    const r = await turn(g.w, "After the window about Germany fees?", { ...g.vOpts, ip: `203.0.113.${ip++}` }, { chatId: CHAT_ID });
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
        unclaimed: async (input: never) => {
          claimCalls.push(input);
          return claimer!.unclaimed(input);
        },
        markClaimed: async (input: never) => {
          marks.push(input);
          return claimer!.markClaimed(input);
        },
      },
      ...overrides,
    } as never,
  });
  const coll = w.fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  return { w, coll, claimCalls, marks };
}

test("D-177 carry-over: the first signed-in turn with a guestChatId copies the unclaimed rows of that chat in seq order into the student's thread, once", async () => {
  const { w, coll, claimCalls } = carryWorld();
  try {
    seedRow(coll, { seq: 1, q: "And what about visas?", a: "A student visa is needed.", at: new Date("2026-11-01T09:01:00.000Z") });
    seedRow(coll, { seq: 0 });
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "live-1", guestChatId: CHAT_ID } });
    assert.equal(first.status, 200, first.body);
    const turns = await listChatTurns(tenantScopedDb(w.fakeDb as never, "tenant-a") as never, { studentId: "stu-1", threadId });
    const guest = turns.filter((t) => t.source === "guest");
    assert.deepEqual(guest.map((t) => `${t.role}:${t.turnId}`), [`user:guest-${CHAT_ID}-0`, `assistant:guest-${CHAT_ID}-0`, `user:guest-${CHAT_ID}-1`, `assistant:guest-${CHAT_ID}-1`]);
    assert.deepEqual(turns.map((t) => t.turnId).slice(0, 4), guest.map((t) => t.turnId), "guest turns come before the live turn");
    assert.equal(guest[2]!.text, "And what about visas?");
    assert.equal(guest[1]!.text, "Public universities charge little.");
    assert.equal(JSON.stringify(guest).includes("Rahul Verma"), false, "a stated name is redacted exactly like any stored turn");
    assert.deepEqual((guest[1]!.response as any).sources, [{ id: "t-sem-1", kind: "internal-seminar", title: "Study in Germany seminar" }]);
    // fix 2: the rows are claimed by a KEYED one-way value (not a bare sha256 anyone could recompute), never the student id, and hold no raw text
    const rows = coll.all();
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.claimedBy === KEY_OF("tenant-a", "stu-1") && r.claimedAt instanceof Date));
    assert.ok(rows.every((r) => r.claimedBy !== PLAIN_SHA("tenant-a", "stu-1")), "claimedBy is not sha256(tenant, student)");
    assert.equal(JSON.stringify(rows).includes("stu-1"), false);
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
  const { w, coll } = carryWorld({ guestLog: { unclaimed: async () => { throw new Error("mongo down Rahul Verma"); }, markClaimed: async () => 0 } });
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

test("D-177 carry-over: an unconsented minor's thread stores no text, so nothing is claimed or copied", async () => {
  const { w, coll, claimCalls } = carryWorld();
  try {
    seedRow(coll, {});
    const token = await studentToken({ tenant: "tenant-a", studentId: "stu-m", role: "student", isMinor: true });
    const threadId = await newThread(w, token, "stu-m");
    const r = await call(w, "POST", turnsPath("stu-m", threadId), { token, body: { text: GERMANY_QUESTION, guestChatId: CHAT_ID } });
    assert.equal(r.status, 200, r.body);
    assert.equal(claimCalls.length, 0);
    assert.equal("claimedBy" in coll.all()[0]!, false);
    assert.equal(w.fakeDb.collection<any>(COLLECTION_NAMES.chat_turns).all().length, 0);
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
    assert.equal(marks.length, 0, "nothing marked after a failed append");
    assert.ok(coll.all().every((r) => !("claimedBy" in r) && typeof r.q === "string"), "rows untouched, text still there for the retry");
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

test("D-177 fix 1: the claimer marks each row exactly once even when two marks race (the guarded update)", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  for (const seq of [0, 1, 2, 3]) seedRow(coll, { seq });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const at = new Date("2026-12-02T10:00:00.000Z");
  const rowsA = await claimer.unclaimed({ chatId: CHAT_ID, tenant: "tenant-a" });
  const rowsB = await claimer.unclaimed({ chatId: CHAT_ID, tenant: "tenant-a" });
  assert.deepEqual(rowsA.map((r) => r.seq), [0, 1, 2, 3], "seq order");
  const [a, b] = await Promise.all([claimer.markClaimed({ rows: rowsA, claimedBy: "k1", at }), claimer.markClaimed({ rows: rowsB, claimedBy: "k2", at })]);
  assert.equal(a + b, 4, "every row marked by exactly one claimant");
  assert.ok(coll.all().every((r) => (r.claimedBy === "k1" || r.claimedBy === "k2") && !("q" in r) && !("a" in r) && !("sources" in r)));
  assert.deepEqual(await claimer.unclaimed({ chatId: CHAT_ID, tenant: "tenant-a" }), []);
  assert.deepEqual(await claimer.unclaimed({ chatId: CHAT_ID, tenant: "tenant-b" }), []);
  assert.deepEqual(await claimer.unclaimed({ chatId: "Q".repeat(20), tenant: "tenant-a" }), []);
});

test("D-177 fix 3: the claimer reads at most 50 rows", async () => {
  const { fakeDb } = (await import("@vc/db/testing")).createFakeDb();
  const coll = fakeDb.collection<any>(COLLECTION_NAMES.guest_chat_log);
  for (let seq = 0; seq < 60; seq++) seedRow(coll, { seq });
  const claimer = createMongoGuestChatLogClaimer(coll as unknown as GuestChatLogClaimStore);
  const rows = await claimer.unclaimed({ chatId: CHAT_ID, tenant: "tenant-a" });
  assert.equal(rows.length, 50);
  assert.equal(rows[49]!.seq, 49);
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

async function usageGuestWorld(env: Record<string, string | undefined>) {
  const admin = createFakeDb();
  const sink = createUsageSink(createAdminStore(admin.db, { masterKey: MASTER_KEY }), MASTER_KEY);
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
      assert.deepEqual(Object.keys(row).sort(), ["_id", "answered", "at", "costUsd", "inputTokens", "latencyMs", "mode", "outputTokens", "siteId"]);
      const text = JSON.stringify(rows);
      for (const bad of [CHAT_ID, "Germany", "198.51.100.88", QUESTION]) assert.equal(text.includes(bad), false, bad);
    } finally { u.w.cleanup(); }
  }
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
