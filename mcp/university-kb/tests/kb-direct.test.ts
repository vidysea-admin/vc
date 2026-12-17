/**
 * kb-direct-read part B: the direct, read-only KnowledgeBase search client (plan criteria 2, 3, 4, 5, 6, 7, 10, 11).
 *
 * Every test runs against a fake read handle that records every call. No live database. The fake is hostile on
 * request (it can ignore the filter, return other tenants' rows, fail, or hang the clock). Test inputs are
 * synthetic: never real transcript text and never anything from a live database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  KB_RULES_PORTED_FROM,
  buildTurnPrefilter,
  createDirectKbClient,
  escapeRegex,
  lexicalQueryTokens,
  lexicalSearchTurns,
  prefilterMatches,
  type KbDirectDb,
  type KbDirectLogEvent,
  type KbDirectRow,
} from "../src/kb-direct.js";
import { KbSearchHitSchema, type KbUnavailableReason } from "../src/kb-client.js";
import { createStudentKbPort } from "../src/source-kind.js";
import * as direct from "../src/kb-direct.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_PATH = join(HERE, "..", "src", "kb-direct.ts");
const T = "toc";
const OTHER = "other-tenant";

// ---------------------------------------------------------------------------
// Fake read handle
// ---------------------------------------------------------------------------
type CollName = "turns" | "sessions" | "sources" | "transcript_reviews";
interface Call {
  collection: string;
  filter: Record<string, unknown>;
  options: Record<string, unknown>;
}
type Data = Partial<Record<CollName, KbDirectRow[] | "error" | "not-found-error">>;
interface FakeOptions {
  data: Data;
  /** A hostile database that ignores the filter and returns every row it holds. */
  ignoreFilter?: boolean;
  /** Called on every find; may advance a fake clock or return replacement rows. */
  onFind?: (call: Call) => KbDirectRow[] | undefined;
}

function matches(row: KbDirectRow, filter: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(filter)) {
    if (key === "$or") {
      if (!(value as Record<string, unknown>[]).some((clause) => matches(row, clause))) return false;
    } else if (value !== null && typeof value === "object" && "$regex" in (value as object)) {
      const v = value as { $regex: string; $options?: string };
      if (!new RegExp(v.$regex, v.$options).test(String(row[key]))) return false;
    } else if (value !== null && typeof value === "object" && "$in" in (value as object)) {
      if (!(value as { $in: unknown[] }).$in.includes(row[key])) return false;
    } else if (row[key] !== value) return false;
  }
  return true;
}

function makeFake(options: FakeOptions): { db: KbDirectDb; calls: Call[] } {
  const calls: Call[] = [];
  const collections = new Set(["turns", "sessions", "sources", "transcript_reviews"]);
  const db = new Proxy(
    {
      collection(name: string) {
        if (!collections.has(name)) throw new Error(`fake: collection outside the four: ${name}`);
        return new Proxy(
          {
            find(filter: Record<string, unknown>, findOptions: Record<string, unknown> = {}) {
              const call: Call = { collection: name, filter, options: findOptions };
              calls.push(call);
              const replaced = options.onFind?.(call);
              const stored = options.data[name as CollName];
              return {
                async toArray(): Promise<KbDirectRow[]> {
                  if (replaced) return replaced;
                  if (stored === "error") throw new Error("boom: secret-host.example connection reset");
                  if (stored === "not-found-error") throw Object.assign(new Error("ns not found"), { code: 26, codeName: "NamespaceNotFound" });
                  const rows = stored ?? [];
                  const picked = options.ignoreFilter ? rows : rows.filter((r) => matches(r, filter));
                  const limit = typeof findOptions.limit === "number" ? findOptions.limit : picked.length;
                  return structuredClone(picked.slice(0, limit));
                },
              };
            },
          },
          {
            get(target, prop) {
              if (prop === "find") return target.find;
              throw new Error(`fake: forbidden collection method ${String(prop)}`);
            },
          },
        );
      },
    },
    {
      get(target, prop) {
        if (prop === "collection") return target.collection;
        if (prop === "then") return undefined; // the handle may be awaited
        throw new Error(`fake: forbidden handle member ${String(prop)}`);
      },
    },
  ) as unknown as KbDirectDb;
  return { db, calls };
}

// Fully valid fixtures: every guard passes for these, so they stay green as guards are added.
const session = (id: string, sourceId: string, tenantId = T, extra: KbDirectRow = {}): KbDirectRow => ({
  tenantId,
  _id: id,
  sourceId,
  title: `Title ${id}`,
  date: "2026-10-14",
  status: { transcribe: "done", index: "done" },
  indexAttempt: { state: "complete", sessionId: id, sourceId },
  ...extra,
});
const source = (id: string, kind = "recording", tenantId = T, extra: KbDirectRow = {}): KbDirectRow => ({
  tenantId,
  _id: id,
  kind,
  consent: { given: true },
  ...extra,
});
const turn = (id: string, sessionId: string, text: string, tenantId = T, extra: KbDirectRow = {}): KbDirectRow => ({
  tenantId,
  _id: id,
  sessionId,
  text,
  speakerRef: "spk:0",
  tStart: 1,
  tEnd: 5,
  ...extra,
});

/** The clean control: one published recording session with one matching turn. */
function controlData(): Data {
  return {
    turns: [turn("t1", "s1", "visa requirements for students abroad")],
    sessions: [session("s1", "src1")],
    sources: [source("src1")],
    transcript_reviews: [],
  };
}

function client(
  data: Data,
  extra: Partial<Parameters<typeof createDirectKbClient>[0]> & { ignoreFilter?: boolean; onFind?: FakeOptions["onFind"] } = {},
) {
  const { ignoreFilter, onFind, ...rest } = extra;
  const fake = makeFake({ data, ignoreFilter, onFind });
  const logs: KbDirectLogEvent[] = [];
  const kb = createDirectKbClient({ openDb: () => fake.db, tenantId: T, deadlineMs: 4000, log: (e) => logs.push(e), ...rest });
  return { kb, calls: fake.calls, logs };
}

const EXISTING_REASONS: readonly KbUnavailableReason[] = [
  "timeout",
  "network_error",
  "http_error",
  "unauthorized",
  "malformed_response",
  "invalid_schema",
  "uncited",
  "not_found",
  "circuit_open",
];

async function okHits(kb: ReturnType<typeof client>["kb"], q: string, k?: number) {
  const r = await kb.search(q, k);
  assert.equal(r.status, "ok", `expected ok, got ${JSON.stringify(r)}`);
  if (r.status !== "ok") throw new Error("unreachable");
  return r;
}

// ---------------------------------------------------------------------------
// Criterion 2: read-only
// ---------------------------------------------------------------------------
test("C2 read-only: kb-direct.ts holds no write verb, no raw driver and no collection outside the four", () => {
  const src = readFileSync(SOURCE_PATH, "utf8");
  const forbidden: [string, RegExp][] = [
    ["insert", /\binsert\w*/],
    ["update", /\bupdate\w*/],
    ["delete", /\bdelete\w*/],
    ["replace", /\breplace\w*/],
    ["drop", /\bdrop(?:Database|Collection|Indexes)?\b/],
    ["bulkWrite", /bulkWrite/],
    ["createIndex", /createIndex/],
    ["findOneAnd", /findOneAnd/],
    ["aggregate", /aggregate/],
    ["$out", /\$out\b/],
    ["$merge", /\$merge\b/],
    [".db(", /\.db\(/],
    ["MongoClient", /MongoClient/],
    ["whatsapp_", /whatsapp_/],
    ["api_keys", /api_keys/],
  ];
  for (const [name, re] of forbidden) assert.equal(re.test(src), false, `kb-direct.ts mentions forbidden "${name}"`);
  assert.equal(/from ["']mongodb["']/.test(src), false, "kb-direct.ts must not import the driver");
});

test("C2 read-only: exactly one find call exists in the file (the scoped helper)", () => {
  const src = readFileSync(SOURCE_PATH, "utf8");
  assert.equal((src.match(/\.find\(/g) ?? []).length, 1);
});

test("C2 read-only: the client has only search and sources, and a search touches only find on the four collections", async () => {
  const { kb, calls } = client(controlData());
  assert.deepEqual(Object.keys(kb).sort(), ["search", "sources"]);
  await okHits(kb, "visa requirements");
  await kb.sources();
  assert.ok(calls.length > 0);
  for (const c of calls) assert.ok(["turns", "sessions", "sources", "transcript_reviews"].includes(c.collection));
  // The fake throws on any member other than find / collection, so reaching here proves no other verb was used.
});

// ---------------------------------------------------------------------------
// Criterion 3: tenant
// ---------------------------------------------------------------------------
test("C3 tenant: two tenants hold identical text; only the configured tenant comes back, every filter carries it as a plain string", async () => {
  const data: Data = {
    turns: [turn("t1", "s1", "visa requirements for students"), turn("x1", "xs1", "visa requirements for students", OTHER)],
    sessions: [session("s1", "src1"), session("xs1", "xsrc1", OTHER)],
    sources: [source("src1"), source("xsrc1", "recording", OTHER)],
    transcript_reviews: [],
  };
  const { kb, calls } = client(data);
  const r = await okHits(kb, "visa requirements");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["t1"]);
  await kb.sources();
  assert.ok(calls.length >= 2);
  for (const c of calls) {
    assert.equal(c.filter.tenantId, T);
    assert.equal(typeof c.filter.tenantId, "string");
    assert.equal(Object.keys(c.filter).at(-1), "tenantId", "the tenant is placed last so no caller filter can override it");
  }
});

test("C3 tenant: a hostile database that ignores the filter and returns another tenant's rows makes search unavailable, with no text out", async () => {
  const data: Data = {
    turns: [turn("t1", "s1", "visa requirements for students"), turn("x1", "xs1", "visa requirements for students", OTHER)],
    sessions: [session("s1", "src1"), session("xs1", "xsrc1", OTHER)],
    sources: [source("src1"), source("xsrc1", "recording", OTHER)],
  };
  const { kb } = client(data, { ignoreFilter: true });
  const r = await kb.search("visa requirements");
  assert.equal(r.status, "unavailable");
  assert.ok(!JSON.stringify(r).includes("students"));
  const s = await kb.sources();
  assert.equal(s.status, "unavailable");
});

test("C3 tenant: a row of another tenant in ANY collection read (sessions, sources) fails the whole search", async () => {
  for (const poisoned of ["sessions", "sources", "transcript_reviews"] as const) {
    const data = controlData();
    const extra = poisoned === "sessions" ? session("s9", "src9", OTHER) : poisoned === "sources" ? source("src9", "recording", OTHER) : { tenantId: OTHER, _id: "h9", sessionId: "s1" };
    data[poisoned] = [...(data[poisoned] as KbDirectRow[]), extra];
    const { kb } = client(data, { ignoreFilter: true });
    assert.equal((await kb.search("visa requirements")).status, "unavailable", poisoned);
  }
});

test("C3 tenant: hostile tenant values refuse construction", () => {
  const open = () => makeFake({ data: {} }).db;
  const bad: unknown[] = ["", " toc", "toc ", "to\u0000c", "to\nc", "a".repeat(65), { $ne: null }, ["toc"], 5, null, undefined, "t\u2028c"];
  for (const tenantId of bad) {
    assert.throws(() => createDirectKbClient({ openDb: open, tenantId: tenantId as string, deadlineMs: 1000 }), /tenantId/, JSON.stringify(tenantId));
  }
  assert.doesNotThrow(() => createDirectKbClient({ openDb: open, tenantId: "a".repeat(64), deadlineMs: 1000 }));
});

// ---------------------------------------------------------------------------
// Criterion 4: scoring parity (cases from the KnowledgeBase's own tests, synthetic inputs)
// ---------------------------------------------------------------------------
const TURNS = [
  { _id: "t1", sessionId: "s1", text: "New Zealand student visa approval rates and processing times." },
  { _id: "t2", sessionId: "s2", text: "Education loan interest rates and forex remittance markups." },
  { _id: "t3", sessionId: "s1", text: "Completely unrelated small talk about the weather today." },
];
const CORPUS = [
  ...TURNS,
  { _id: "t4", sessionId: "s3", text: "AI is reshaping counselling workflows in 2026." },
  { _id: "t5", sessionId: "s3", text: "Is it ok to go without a bank statement?" },
  { _id: "t6", sessionId: "s4", text: "Costs run to 2.5% at banks -- C++ tooling is irrelevant here." },
];

test("C4 parity: tokenizer keeps Hindi vowel signs, underscore, case folding and one-letter tokens", () => {
  assert.deepEqual(lexicalQueryTokens("करियर सलाह"), ["करियर", "सलाह"]);
  assert.deepEqual(lexicalQueryTokens("Visa, approval RATES!").sort(), ["approval", "rates", "visa"]);
  assert.deepEqual(lexicalQueryTokens("snake_case Word_9"), ["snake_case", "word_9"]);
  assert.deepEqual(lexicalQueryTokens("a I x"), ["a", "i", "x"]);
  assert.deepEqual(lexicalQueryTokens("AI in counselling").sort(), ["ai", "counselling", "in"]);
  assert.equal(lexicalQueryTokens("is it ok to go").length, 5);
  assert.deepEqual(lexicalQueryTokens("visa visa VISA"), ["visa"], "distinct tokens only");
  assert.deepEqual(lexicalQueryTokens(""), []);
  assert.deepEqual(lexicalQueryTokens("   "), []);
  assert.deepEqual(lexicalQueryTokens("!!! ??? ..."), []);
});

test("C4 parity: Hindi and Hinglish match; scorer keeps score above 0 only", () => {
  const turns = [
    { _id: "hi", sessionId: "s", text: "करियर सलाह aur admission counselling" },
    { _id: "other", sessionId: "s", text: "असंबंधित मौसम" },
  ];
  assert.deepEqual(lexicalSearchTurns("करियर counselling", turns, 5).map((h) => h.turnId), ["hi"]);
  const hits = lexicalSearchTurns("visa approval rates", TURNS, 10);
  assert.equal(hits[0]?.turnId, "t1");
  assert.ok(!hits.some((h) => h.turnId === "t3"), "a turn with no overlap is absent, not scored 0");
  for (const h of hits) assert.ok(h.score > 0 && h.score <= 1);
});

test("C4 parity: score is matched query tokens over distinct query tokens", () => {
  const [a] = lexicalSearchTurns("visa approval rates tuition", TURNS, 5);
  assert.equal(a?.turnId, "t1");
  assert.equal(a?.score, 3 / 4);
  const [b] = lexicalSearchTurns("visa visa visa", TURNS, 5);
  assert.equal(b?.score, 1, "repeated query words count once");
});

test("C4 parity: ties keep input order (stable), k limits, results descend", () => {
  const tied = [
    { _id: "a", sessionId: "s", text: "rates here" },
    { _id: "b", sessionId: "s", text: "rates there" },
    { _id: "c", sessionId: "s", text: "rates rates everywhere" },
  ];
  assert.deepEqual(lexicalSearchTurns("rates", tied, 10).map((h) => h.turnId), ["a", "b", "c"]);
  assert.equal(lexicalSearchTurns("rates", TURNS, 1).length, 1);
  const hits = lexicalSearchTurns("rates visa", TURNS, 10);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1]!.score >= hits[i]!.score);
});

test("C4 parity: an empty query gives no hits, never a match-all", () => {
  assert.deepEqual(lexicalSearchTurns("", TURNS, 10), []);
  assert.deepEqual(lexicalSearchTurns("   ", TURNS, 10), []);
  assert.equal(buildTurnPrefilter(""), null);
  assert.equal(buildTurnPrefilter("!!! ??? ..."), null);
});

test("C4 parity: the prefilter is a superset of the scorer over the whole corpus, short tokens kept", () => {
  for (const q of ["visa student university funding", "AI in counselling", "is it ok to go", "UK visa", "c++", "rates"]) {
    const filter = buildTurnPrefilter(q);
    const scored = lexicalSearchTurns(q, CORPUS, CORPUS.length);
    if (scored.length > 0) assert.ok(filter !== null, q);
    for (const hit of scored) {
      assert.ok(prefilterMatches(filter!, CORPUS.find((t) => t._id === hit.turnId)!.text), `${q}: ${hit.turnId}`);
    }
  }
  assert.deepEqual(buildTurnPrefilter("AI in counselling")!.$or.map((c) => c.text.$regex).sort(), ["ai", "counselling", "in"]);
  assert.equal(buildTurnPrefilter("is it ok to go")!.$or.length, 5);
  assert.ok(prefilterMatches(buildTurnPrefilter("VISA")!, "New Zealand student visa approval"), "case-insensitive");
});

test("C4 parity: metacharacters are escaped to a literal", () => {
  assert.equal(escapeRegex("c++"), "c\\+\\+");
  assert.equal(escapeRegex("a.b*c"), "a\\.b\\*c");
  assert.equal(escapeRegex("(x)[y]{z}"), "\\(x\\)\\[y\\]\\{z\\}");
  assert.equal(escapeRegex("^a$"), "\\^a\\$");
  assert.equal(escapeRegex("a|b\\c"), "a\\|b\\\\c");
  assert.ok(new RegExp(escapeRegex(".*")).test("literal .* here"));
  assert.ok(!new RegExp(escapeRegex(".*")).test("no dot star"));
  for (const q of ["c++", "a.c", "^start$", "(paren)", "back\\slash", "50%"]) {
    for (const clause of buildTurnPrefilter(q)?.$or ?? []) assert.match(clause.text.$regex, /^[A-Za-z0-9_]+$/);
  }
});

test("C4 parity: ranking over growing slices returns exactly what score-then-filter returns, ties in input order", async () => {
  // 30 equal-score turns, the first 12 in a session whose source is not allowed later; here all are visible: order must be input order.
  const turns = Array.from({ length: 30 }, (_, i) => turn(`t${String(i).padStart(2, "0")}`, "s1", "scholarship deadline"));
  const { kb } = client({ turns, sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] });
  const r = await okHits(kb, "scholarship deadline", 7);
  assert.deepEqual(r.hits.map((h) => h.turnId), ["t00", "t01", "t02", "t03", "t04", "t05", "t06"]);
});

// ---------------------------------------------------------------------------
// Criterion 7: bounds
// ---------------------------------------------------------------------------
test("C7 bounds: only the first 48 distinct tokens are used, by the prefilter and the scorer alike; the rest are ignored, not an error", async () => {
  assert.equal(direct.KB_DIRECT_MAX_USED_TOKENS, 48);
  const words = Array.from({ length: 300 }, (_, i) => `word${i}`);
  const q = words.join(" ");
  assert.deepEqual(lexicalQueryTokens(q), words.slice(0, 48));
  assert.equal(buildTurnPrefilter(q)!.$or.length, 48);
  const turns = [
    { _id: "a", sessionId: "s", text: "word0" },
    { _id: "b", sessionId: "s", text: "word48 word49" },
    { _id: "c", sessionId: "s", text: words.slice(0, 48).join(" ") },
  ];
  const hits = lexicalSearchTurns(q, turns, 10);
  assert.deepEqual(hits.map((h) => h.turnId), ["c", "a"], "a turn matching only ignored tokens is not a hit");
  assert.equal(hits[1]!.score, 1 / 48);
  // a query of exactly 48 distinct tokens keeps full parity (score = matched / 48)
  assert.equal(lexicalSearchTurns(words.slice(0, 48).join(" "), turns, 10)[0]!.score, 1);
  const { kb, calls } = client(controlData());
  assert.equal((await kb.search(q)).status, "ok", "300 tokens is allowed");
  const main = calls.find((c) => c.collection === "turns" && c.options.limit !== 1)!;
  assert.equal((main.filter.$or as unknown[]).length, 48);
});

test("C7 bounds: a query over 8000 characters is refused before any tokenizing and reads nothing", async () => {
  assert.equal(direct.KB_DIRECT_MAX_QUERY_CHARS, 8000);
  const { kb, calls, logs } = client(controlData());
  for (const q of ["a ".repeat(4001), "visa ".repeat(200_000), "x".repeat(1_000_000)]) {
    const r = await kb.search(q);
    assert.equal(r.status, "unavailable");
    assert.equal(r.status === "unavailable" ? r.reason : "", "http_error");
  }
  assert.equal(calls.length, 0);
  assert.ok(logs.some((l) => l.event === "kb_direct_unavailable" && l.code === "query too long"));
  assert.equal((await kb.search("x ".repeat(4000))).status, "ok", "exactly 8000 characters is allowed");
});

test("C7 bounds: a single 513-character token is refused with no read; 512 is allowed; the check runs before any filter is built", async () => {
  assert.throws(() => buildTurnPrefilter("x".repeat(513)), /token/i);
  assert.doesNotThrow(() => buildTurnPrefilter("x".repeat(512)));
  const { kb, calls, logs } = client(controlData());
  const r = await kb.search("visa " + "x".repeat(513));
  assert.equal(r.status, "unavailable");
  assert.equal(calls.length, 0);
  assert.ok(logs.some((l) => l.event === "kb_direct_unavailable" && l.code === "token too long"));
  assert.equal((await kb.search("visa " + "x".repeat(512))).status, "ok");
  const tail = Array.from({ length: 48 }, (_, i) => `w${i}`).join(" ") + " " + "y".repeat(513);
  assert.equal((await kb.search(tail)).status, "ok", "a token past the 48 used is ignored, not an error");
});

test("C7 bounds: 5001 candidates is unavailable, never the first 5000", async () => {
  const turns = Array.from({ length: 5001 }, (_, i) => turn(`t${i}`, "s1", "visa rules"));
  const { kb } = client({ turns, sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] });
  const r = await kb.search("visa");
  assert.equal(r.status, "unavailable");
  assert.ok(!("hits" in r));
  const okTurns = turns.slice(0, 5000);
  const { kb: kb2 } = client({ turns: okTurns, sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] });
  assert.equal((await kb2.search("visa")).status, "ok", "exactly 5000 is allowed");
});

test("C7 bounds: the deadline is the smaller of the configured time and 5000 ms (fake clock)", async () => {
  let clock = 1_000_000;
  const { kb, calls } = client(controlData(), { deadlineMs: 60_000, now: () => clock, onFind: () => undefined });
  await okHits(kb, "visa requirements");
  assert.ok(calls.every((c) => (c.options.maxTimeMS as number) <= 1500));

  // the clock runs past 5000 ms inside the first read: unavailable, even though 60000 was configured
  clock = 1_000_000;
  const slow = client(controlData(), {
    deadlineMs: 60_000,
    now: () => clock,
    onFind: () => {
      clock += 5001;
      return undefined;
    },
  });
  const r = await slow.kb.search("visa requirements");
  assert.equal(r.status, "unavailable");
  assert.equal(r.status === "unavailable" ? r.reason : "", "timeout");
});

test("C7 bounds: a configured deadline below 5000 ms wins, and maxTimeMS never exceeds the time left", async () => {
  let clock = 0;
  const { kb, calls } = client(controlData(), {
    deadlineMs: 900,
    now: () => clock,
    onFind: () => {
      clock += 100;
      return undefined;
    },
  });
  await okHits(kb, "visa requirements");
  assert.ok(calls.length >= 2);
  assert.equal(calls[0]!.options.maxTimeMS, 900);
  assert.ok(calls[1]!.options.maxTimeMS === 800);
  for (const c of calls) assert.ok((c.options.maxTimeMS as number) <= 900);

  clock = 0;
  const late = client(controlData(), { deadlineMs: 250, now: () => clock, onFind: () => { clock += 200; return undefined; } });
  assert.equal((await late.kb.search("visa requirements")).status, "unavailable", "the time ran out before the last read");
});

test("C7 bounds: every recorded find has maxTimeMS and a limit", async () => {
  const { kb, calls } = client(controlData());
  await okHits(kb, "visa requirements");
  await kb.sources();
  assert.ok(calls.length >= 3);
  for (const c of calls) {
    assert.equal(typeof c.options.maxTimeMS, "number", c.collection);
    assert.ok((c.options.maxTimeMS as number) > 0 && (c.options.maxTimeMS as number) <= 1500);
    assert.equal(typeof c.options.limit, "number", c.collection);
    assert.ok((c.options.limit as number) > 0 && (c.options.limit as number) <= 5001);
  }
});

test("C7 bounds: a fifth concurrent search fails fast as unavailable, the first four finish", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((res) => (release = res));
  const fake = makeFake({ data: controlData() });
  const slowDb: KbDirectDb = {
    collection: (name) => {
      const inner = fake.db.collection(name);
      return { find: (f, o) => ({ toArray: async () => { await gate; return inner.find(f, o).toArray(); } }) };
    },
  };
  const kb = createDirectKbClient({ openDb: () => slowDb, tenantId: T, deadlineMs: 4000, log: () => undefined });
  const four = [1, 2, 3, 4].map(() => kb.search("visa requirements"));
  const fifth = await kb.search("visa requirements");
  assert.equal(fifth.status, "unavailable");
  assert.equal(fifth.status === "unavailable" ? fifth.reason : "", "circuit_open");
  release();
  for (const r of await Promise.all(four)) assert.equal(r.status, "ok");
  assert.equal((await kb.search("visa requirements")).status, "ok", "the slot is free again afterwards");
});

test("C7 bounds: k is clamped to 50", async () => {
  const turns = Array.from({ length: 70 }, (_, i) => turn(`t${String(i).padStart(2, "0")}`, "s1", "visa rules"));
  const { kb } = client({ turns, sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] });
  assert.equal((await okHits(kb, "visa", 500)).hits.length, 50);
  assert.equal((await okHits(kb, "visa", 3)).hits.length, 3);
  assert.equal((await okHits(kb, "visa", 0)).hits.length, 10, "a bad k falls back to the default");
});

// ---------------------------------------------------------------------------
// Criterion 10: port and output shape
// ---------------------------------------------------------------------------
test("C10 shape: hits pass the existing hit schema and carry title, date and source id", async () => {
  const { kb } = client(controlData());
  const r = await okHits(kb, "visa requirements");
  assert.equal(r.hits.length, 1);
  for (const h of r.hits) {
    assert.equal(KbSearchHitSchema.safeParse(h).success, true);
    assert.equal(h.session.title, "Title s1");
    assert.equal(h.session.date, "2026-10-14");
    assert.equal(h.session.sourceId, "src1");
    assert.equal(h.turn.text, "visa requirements for students abroad");
    assert.equal(h.score, 1);
  }
});

test("C10 shape: sources() returns only { id, kind } rows", async () => {
  const data = controlData();
  data.sources = [source("src1", "recording", T, { path: "/private/x.mp4", hash: "abc", url: "https://example.invalid/a" }), source("src2", "document")];
  const { kb } = client(data);
  const s = await kb.sources();
  assert.equal(s.status, "ok");
  if (s.status !== "ok") throw new Error("unreachable");
  assert.deepEqual(s.sources, [{ id: "src1", kind: "recording" }, { id: "src2", kind: "document" }]);
  for (const row of s.sources) assert.deepEqual(Object.keys(row).sort(), ["id", "kind"]);
});

test("C10 shape: the student port built on the direct client is search-only and returns tagged hits", async () => {
  const { kb } = client(controlData());
  const port = createStudentKbPort({ client: kb, routeEnabled: false });
  assert.equal(port.askKnowledgeBase, undefined);
  assert.equal(port.getSession, undefined);
  const r = await port.searchKb("what are the visa requirements");
  assert.equal(r.status, "ok");
  if (r.status !== "ok") throw new Error("unreachable");
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0]!.sourceId, "src1");
});

test("T-077: polite direct searches preserve score, partial matches and consent withdrawal", async () => {
  const data = controlData();
  const { kb } = client(data);
  const port = createStudentKbPort({ client: kb, routeEnabled: false });
  const plain = await port.searchKb("What are the visa requirements?");
  assert.equal(plain.status, "ok");
  if (plain.status !== "ok") throw new Error("unreachable");
  assert.equal(plain.hits[0]?.score, 1);
  const question = "Could you please tell me what the visa requirements are?";
  assert.deepEqual(await port.searchKb(question), plain);
  assert.deepEqual(await port.searchKb("Please, aren't these the visa requirements?"),
    await port.searchKb("Aren't these the visa requirements?"));
  assert.deepEqual(await port.searchKb("Please, isn't it about visa requirements?"), plain);
  assert.deepEqual(await port.searchKb("Shall I get the visa requirements, please?"), plain);
  const request = await port.searchKb("Please don't ever share my visa requirements?");
  assert.equal(request.status, "ok");
  if (request.status === "ok") assert.equal(request.hits[0]?.score, 2 / 5);
  assert.deepEqual(await port.searchKb("Don’t students have visa requirements, please?"),
    await port.searchKb("Don't students have visa requirements?"));
  const partial = await port.searchKb("Please, what are the visa requirements for France?");
  assert.equal(partial.status, "ok");
  if (partial.status !== "ok") throw new Error("unreachable");
  assert.equal(partial.hits[0]?.score, 2 / 3);
  data.sources = [source("src1", "recording", T, { consent: { given: false } })];
  assert.deepEqual(await port.searchKb(question), { status: "ok", hits: [], dropped: 0 });
});

test("C10 shape: failures use only the existing reason values, and no detail carries a query, a text or a driver message", async () => {
  const seen: string[] = [];
  const cases: [string, ReturnType<typeof client>][] = [
    ["read error", client({ ...controlData(), turns: "error" })],
    ["tenant mismatch", client(controlData(), { ignoreFilter: true, onFind: () => [turn("x", "s1", "secret text", OTHER)] })],
    ["tokens", client(controlData())],
  ];
  for (const [name, c] of cases) {
    const r = await c.kb.search(name === "tokens" ? "w1 ".repeat(3000) : "visa requirements");
    assert.equal(r.status, "unavailable", name);
    if (r.status !== "unavailable") throw new Error("unreachable");
    assert.ok(EXISTING_REASONS.includes(r.reason), `${name}: ${r.reason}`);
    seen.push(r.reason);
    const blob = JSON.stringify(r) + JSON.stringify(c.logs);
    for (const leak of ["visa", "secret text", "secret-host", "boom", "w1 w1"]) assert.ok(!blob.includes(leak), `${name} leaked ${leak}`);
  }
  assert.ok(new Set(seen).size >= 2);
});

test("C10 shape: logs hold event names and counts only", async () => {
  const { kb, logs } = client({ ...controlData(), turns: "error" });
  await kb.search("scholarship deadline");
  assert.ok(logs.length >= 1);
  for (const l of logs) {
    assert.deepEqual(Object.keys(l).filter((k) => !["event", "count", "collection", "reason", "code"].includes(k)), []);
    assert.ok(!JSON.stringify(l).includes("scholarship"));
  }
});

test("C10 shape: no tokens gives an ok empty list; a missing collection reads as empty, a read error as unavailable", async () => {
  const { kb } = client(controlData());
  assert.deepEqual((await okHits(kb, "!!! ???")).hits, []);
  const missing = client({ ...controlData(), transcript_reviews: "not-found-error" });
  assert.equal((await missing.kb.search("visa requirements")).status, "ok");
  const broken = client({ ...controlData(), sessions: "error" });
  const r = await broken.kb.search("visa requirements");
  assert.equal(r.status, "unavailable", "a read error is never empty");
});

// ---------------------------------------------------------------------------
// Criterion 7 (continued): the row and query ceilings, reached through the visibility reads
// ---------------------------------------------------------------------------
test("C7 bounds: more than 20000 rows read is unavailable, never a partial list", async () => {
  // 1000 candidates in 1000 sessions, every turn invalid (no speaker), so the walk reads on; a review read returns 5000 junk rows each time.
  // The first row is the shape-check sample: a valid turn that does not match the query.
  const turns = [
    turn("sample", "s0", "unrelated words"),
    ...Array.from({ length: 1000 }, (_, i) => ({ ...turn(`t${i}`, `s${i}`, "visa rules"), speakerRef: undefined })),
  ];
  const sessions = Array.from({ length: 1000 }, (_, i) => session(`s${i}`, `src${i}`));
  const sources = Array.from({ length: 1000 }, (_, i) => source(`src${i}`));
  const junk = Array.from({ length: 5000 }, (_, i) => ({ tenantId: T, _id: `r${i}`, sessionId: `zz${i}` }));
  const { kb } = client(
    { turns, sessions, sources, transcript_reviews: [] },
    { onFind: (c) => (c.collection === "transcript_reviews" ? structuredClone(junk) : undefined) },
  );
  const r = await kb.search("visa");
  assert.equal(r.status, "unavailable");
  assert.match(JSON.stringify(r), /row limit/);
});

test("C7 bounds: more than 256 reads is unavailable, never a partial list", async () => {
  // 5000 candidates, each in its own session with an invalid turn, so every slice reads more sessions, sources and reviews.
  const n = 5000;
  const turns = [
    turn("sample", "s0", "unrelated words"),
    ...Array.from({ length: n }, (_, i) => ({ ...turn(`t${i}`, `s${i}`, "visa rules"), speakerRef: undefined })),
  ];
  const sessions = Array.from({ length: n }, (_, i) => session(`s${i}`, `src${i}`));
  const sources = Array.from({ length: n }, (_, i) => source(`src${i}`));
  const { kb, calls } = client({ turns, sessions, sources, transcript_reviews: [] });
  const r = await kb.search("visa");
  assert.equal(r.status, "unavailable");
  assert.match(JSON.stringify(r), /query limit/);
  assert.equal(calls.length, 256, "the 257th read is refused before it is sent");
});


// ---------------------------------------------------------------------------
// Criterion 5: fail-closed rules, with hostile rows
// ---------------------------------------------------------------------------
/** The control (s1 / t1) plus one hostile session s2 / t2 whose text also matches the query. */
function withHostile(patch: (d: Data) => void): Data {
  const d = controlData();
  d.turns = [...(d.turns as KbDirectRow[]), turn("t2", "s2", "visa requirements for students abroad")];
  d.sessions = [...(d.sessions as KbDirectRow[]), session("s2", "src2")];
  d.sources = [...(d.sources as KbDirectRow[]), source("src2")];
  patch(d);
  return d;
}
const setSession = (d: Data, patch: KbDirectRow) => {
  d.sessions = (d.sessions as KbDirectRow[]).map((s) => (s._id === "s2" ? { ...s, ...patch } : s));
};
const setSource = (d: Data, patch: KbDirectRow) => {
  d.sources = (d.sources as KbDirectRow[]).map((s) => (s._id === "src2" ? { ...s, ...patch } : s));
};

const HOSTILE: [string, (d: Data) => void][] = [
  ["a whatsapp-batch source", (d) => setSource(d, { kind: "whatsapp-batch" })],
  ["a source of unknown kind", (d) => setSource(d, { kind: "voice-note" })],
  ["a source of kind with different case", (d) => setSource(d, { kind: "Recording" })],
  ["consent given false", (d) => setSource(d, { consent: { given: false } })],
  ["a source with no consent record", (d) => setSource(d, { consent: undefined })],
  ["a session whose source is missing", (d) => (d.sources = (d.sources as KbDirectRow[]).filter((s) => s._id !== "src2"))],
  ["a session pointing at another session's source id that has the wrong kind", (d) => setSession(d, { sourceId: "src9" })],
  ["status.index failed", (d) => setSession(d, { status: { transcribe: "done", index: "failed" } })],
  ["status.index processing", (d) => setSession(d, { status: { transcribe: "done", index: "processing" } })],
  ["status.index pending", (d) => setSession(d, { status: { transcribe: "done", index: "pending" } })],
  ["no status at all", (d) => setSession(d, { status: undefined })],
  ["no index attempt record at all", (d) => setSession(d, { indexAttempt: undefined })],
  ["an index attempt that is running", (d) => setSession(d, { indexAttempt: { state: "running", sessionId: "s2", sourceId: "src2" } })],
  ["an index attempt that failed", (d) => setSession(d, { indexAttempt: { state: "failed", sessionId: "s2", sourceId: "src2" } })],
  ["an index attempt that is uncertain", (d) => setSession(d, { indexAttempt: { state: "uncertain", sessionId: "s2", sourceId: "src2" } })],
  ["an attempt whose session id does not match", (d) => setSession(d, { indexAttempt: { state: "complete", sessionId: "s1", sourceId: "src2" } })],
  ["an attempt whose source id does not match", (d) => setSession(d, { indexAttempt: { state: "complete", sessionId: "s2", sourceId: "src1" } })],
  ["an index attempt that is not an object", (d) => setSession(d, { indexAttempt: "complete" })],
  ["a session with a transcript review record", (d) => (d.transcript_reviews = [{ tenantId: T, _id: "h2", sessionId: "s2", revision: 3 }])],
  ["a session with several review records", (d) => (d.transcript_reviews = [{ tenantId: T, _id: "h2", sessionId: "s2" }, { tenantId: T, _id: "h3", sessionId: "s2" }])],
  ["a session with no date", (d) => setSession(d, { date: undefined })],
];

test("C5 fail-closed: every hostile row returns nothing, and the clean recording control still returns its hit", async () => {
  for (const [name, patch] of HOSTILE) {
    const { kb } = client(withHostile(patch));
    const r = await okHits(kb, "visa requirements");
    assert.deepEqual(r.hits.map((h) => h.turnId), ["t1"], name);
  }
  const clean = await okHits(client(withHostile(() => undefined)).kb, "visa requirements");
  assert.deepEqual(clean.hits.map((h) => h.turnId).sort(), ["t1", "t2"], "with no defect both sessions are returned");
});

test("C5 fail-closed: each kind in the allowed set is shown (recording, document, spreadsheet, url)", async () => {
  for (const kind of ["recording", "document", "spreadsheet", "url"]) {
    const { kb } = client(withHostile((d) => setSource(d, { kind })));
    assert.deepEqual((await okHits(kb, "visa requirements")).hits.map((h) => h.turnId).sort(), ["t1", "t2"], kind);
  }
});

test("C5 fail-closed: a hostile session shows no text even when it is the only one", async () => {
  for (const [name, patch] of HOSTILE) {
    const d = withHostile(patch);
    d.turns = (d.turns as KbDirectRow[]).filter((t) => t._id === "t2");
    const r = await okHits(client(d).kb, "visa requirements");
    assert.deepEqual(r.hits, [], name);
  }
});

test("C5 fail-closed: a missing collection reads as empty and the control still returns", async () => {
  const withMissingReviews = client({ ...controlData(), transcript_reviews: "not-found-error" });
  assert.deepEqual((await okHits(withMissingReviews.kb, "visa requirements")).hits.map((h) => h.turnId), ["t1"]);
  const noReviewsKey = controlData();
  delete noReviewsKey.transcript_reviews;
  assert.deepEqual((await okHits(client(noReviewsKey).kb, "visa requirements")).hits.map((h) => h.turnId), ["t1"]);
  // a missing sources collection means no session has an allowed source: empty, not an error and not unfiltered text
  const noSources = client({ ...controlData(), sources: "not-found-error" });
  assert.deepEqual((await okHits(noSources.kb, "visa requirements")).hits, []);
});

test("C5 fail-closed: a collection that errors makes search unavailable, never empty, for each of the four", async () => {
  for (const name of ["turns", "sessions", "sources", "transcript_reviews"] as const) {
    const { kb } = client({ ...controlData(), [name]: "error" });
    const r = await kb.search("visa requirements");
    assert.equal(r.status, "unavailable", name);
    assert.ok(!JSON.stringify(r).includes("secret-host"), name);
  }
});

test("C5 fail-closed: the review skip logs one line holding only a count", async () => {
  const d = withHostile((x) => (x.transcript_reviews = [{ tenantId: T, _id: "h2", sessionId: "s2" }]));
  const { kb, logs } = client(d);
  await okHits(kb, "visa requirements");
  const skips = logs.filter((l) => l.event === "kb_direct_review_skip");
  assert.equal(skips.length, 1);
  assert.deepEqual(skips[0], { event: "kb_direct_review_skip", count: 1 });
  assert.ok(!JSON.stringify(logs).includes("s2") && !JSON.stringify(logs).includes("visa"));
  const clean = client(controlData());
  await okHits(clean.kb, "visa requirements");
  assert.equal(clean.logs.filter((l) => l.event === "kb_direct_review_skip").length, 0, "no line when nothing was skipped");
});

test("C5 fail-closed: poisoned rows of another tenant in the sources and review reads also fail the search", async () => {
  const withSources = controlData();
  withSources.sources = [...(withSources.sources as KbDirectRow[]), source("src9", "recording", OTHER)];
  assert.equal((await client(withSources, { ignoreFilter: true }).kb.search("visa requirements")).status, "unavailable");
  const withReviews = controlData();
  withReviews.transcript_reviews = [{ tenantId: OTHER, _id: "h9", sessionId: "s1" }];
  assert.equal((await client(withReviews, { ignoreFilter: true }).kb.search("visa requirements")).status, "unavailable");
});

test("C5 fail-closed: a hostile database returning unrequested sessions and sources cannot unlock a hidden session", async () => {
  // the sessions read returns the control session for the hostile session's id, and sources always say the control source
  const d = withHostile((x) => setSource(x, { kind: "whatsapp-batch" }));
  const { kb } = client(d, { ignoreFilter: true });
  const r = await okHits(kb, "visa requirements");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["t1"]);
});

// ---------------------------------------------------------------------------
// Criterion 6: row validity and titles
// ---------------------------------------------------------------------------
test("C6 validity: a turn with no text, no speaker reference or start after end is dropped; the control keeps its title and date", async () => {
  const bad: [string, KbDirectRow][] = [
    ["empty text", turn("b1", "s1", "")],
    ["blank text", turn("b2", "s1", "   ")],
    ["no speaker reference", { ...turn("b3", "s1", "visa requirements here"), speakerRef: undefined }],
    ["blank speaker reference", turn("b4", "s1", "visa requirements here", T, { speakerRef: "  " })],
    ["start after end", turn("b5", "s1", "visa requirements here", T, { tStart: 9, tEnd: 2 })],
    ["negative start", turn("b6", "s1", "visa requirements here", T, { tStart: -1, tEnd: 2 })],
    ["start not a number", turn("b7", "s1", "visa requirements here", T, { tStart: "1" })],
    ["end missing", { ...turn("b8", "s1", "visa requirements here"), tEnd: undefined }],
    ["end not finite", turn("b9", "s1", "visa requirements here", T, { tEnd: Number.POSITIVE_INFINITY })],
    ["text not a string", turn("b10", "s1", "x", T, { text: 42 })],
    ["no session id", { ...turn("b11", "s1", "visa requirements here"), sessionId: undefined }],
  ];
  const d = controlData();
  d.turns = [...(d.turns as KbDirectRow[]), ...bad.map(([, row]) => row)];
  const r = await okHits(client(d).kb, "visa requirements");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["t1"]);
  assert.equal(r.hits[0]!.session.title, "Title s1");
  assert.equal(r.hits[0]!.session.date, "2026-10-14");
  assert.ok(r.dropped >= 7, `dropped ${r.dropped}`);
  // a start equal to the end is valid
  const equal = controlData();
  equal.turns = [turn("e1", "s1", "visa requirements here", T, { tStart: 4, tEnd: 4 })];
  assert.deepEqual((await okHits(client(equal).kb, "visa requirements")).hits.map((h) => h.turnId), ["e1"]);
});

test("C6 validity: invalid rows do not take a place in the top k", async () => {
  const d = controlData();
  d.turns = [
    turn("sample", "s1", "unrelated words"), // the first row is the shape-check sample
    ...Array.from({ length: 30 }, (_, i) => ({ ...turn(`bad${i}`, "s1", "visa requirements for students abroad"), speakerRef: undefined })),
    turn("good", "s1", "visa requirements"),
  ];
  const r = await okHits(client(d).kb, "visa requirements", 1);
  assert.deepEqual(r.hits.map((h) => h.turnId), ["good"]);
});

// ---------------------------------------------------------------------------
// Criterion 11: drift (shape check, stamp, pinned hashes)
// ---------------------------------------------------------------------------
test("C11 drift: a turns sample lacking a field the row check needs is a shape mismatch, and logs the collection name only", async () => {
  const cases: [string, KbDirectRow][] = [
    ["no text", { tenantId: T, _id: "t1", sessionId: "s1", body: "visa requirements secret", speakerRef: "spk:0", tStart: 1, tEnd: 2 }],
    ["no speaker reference", { ...turn("t1", "s1", "visa requirements secret"), speakerRef: undefined }],
    ["no start", { ...turn("t1", "s1", "visa requirements secret"), tStart: undefined }],
    ["no end", { ...turn("t1", "s1", "visa requirements secret"), tEnd: undefined }],
    ["start as a string", turn("t1", "s1", "visa requirements secret", T, { tStart: "1" })],
    ["no session id", { ...turn("t1", "s1", "visa requirements secret"), sessionId: undefined }],
  ];
  for (const [name, row] of cases) {
    const d = controlData();
    d.turns = [row];
    const { kb, logs } = client(d);
    const r = await kb.search("visa requirements");
    assert.equal(r.status, "unavailable", name);
    assert.equal(r.status === "unavailable" ? r.reason : "", "invalid_schema", name);
    assert.deepEqual(logs.filter((l) => l.event === "kb_direct_shape_mismatch"), [{ event: "kb_direct_shape_mismatch", collection: "turns" }], name);
    assert.ok(!JSON.stringify([r, logs]).includes("secret"));
  }
});

test("C11 drift: an older or unpublished session row, even the first one, is hidden and counted; it does not make search unavailable", async () => {
  const d = withHostile((x) => {
    setSession(x, { status: undefined, indexAttempt: undefined, date: undefined, sourceId: undefined });
    x.sessions = [...(x.sessions as KbDirectRow[])].reverse(); // the odd row first
  });
  const { kb, logs } = client(d);
  const r = await okHits(kb, "visa requirements");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["t1"]);
  assert.deepEqual(logs.filter((l) => l.event === "kb_direct_hidden_unpublished"), [{ event: "kb_direct_hidden_unpublished", count: 1 }]);
  // the same for a source row with no kind and no consent record, first in its collection
  const d2 = withHostile((x) => {
    setSource(x, { kind: undefined, consent: undefined });
    x.sources = [...(x.sources as KbDirectRow[])].reverse();
  });
  const second = client(d2);
  assert.deepEqual((await okHits(second.kb, "visa requirements")).hits.map((h) => h.turnId), ["t1"]);
  assert.deepEqual(second.logs.filter((l) => l.event === "kb_direct_hidden_source_rule"), [{ event: "kb_direct_hidden_source_rule", count: 1 }]);
  // and later searches keep working
  assert.equal((await okHits(kb, "visa requirements")).hits.length, 1);
});

test("C11 drift: an empty sample is not remembered as a pass; the next search samples again; an empty turns sample logs one count-only event per search", async () => {
  const data: Data = { turns: [], sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] };
  const { kb, calls, logs } = client(data);
  const samples = () => calls.filter((c) => c.options.limit === 1);
  assert.equal((await okHits(kb, "visa requirements")).hits.length, 0);
  assert.equal((await okHits(kb, "visa requirements")).hits.length, 0);
  assert.equal(samples().length, 2, "sampled again on the second search");
  const empties = logs.filter((l) => l.event === "kb_direct_no_turns");
  assert.deepEqual(empties, [{ event: "kb_direct_no_turns", count: 0 }, { event: "kb_direct_no_turns", count: 0 }]);
  (data.turns as KbDirectRow[]).push(turn("t1", "s1", "visa requirements for students"));
  assert.equal((await okHits(kb, "visa requirements")).hits.length, 1);
  assert.equal(samples().length, 3, "sampled once more, and now it passes");
  await okHits(kb, "visa requirements");
  assert.equal(samples().length, 3, "a real pass is remembered");
  assert.equal(logs.filter((l) => l.event === "kb_direct_no_turns").length, 2, "no event once the tenant has turns");
});

test("C11 drift: the shape check is one bounded read of the turns collection, runs once per process on success, and repeats while failing", async () => {
  const { kb, calls } = client(controlData());
  await okHits(kb, "visa requirements");
  const sample = (c: Call) => c.options.limit === 1;
  assert.deepEqual(calls.filter(sample).map((c) => c.collection), ["turns"]);
  for (const c of calls.filter(sample)) {
    assert.equal(c.filter.tenantId, T);
    assert.equal(typeof c.options.maxTimeMS, "number");
  }
  const before = calls.length;
  await okHits(kb, "visa requirements");
  assert.equal(calls.slice(before).filter(sample).length, 0, "the second search does not repeat the check");

  const bad = controlData();
  bad.turns = [{ tenantId: T, _id: "t1", sessionId: "s1", text: "visa requirements" }];
  const failing = client(bad);
  await failing.kb.search("visa requirements");
  await failing.kb.search("visa requirements");
  assert.equal(failing.calls.filter(sample).length, 2, "a failing check is repeated");
});

test("C11 drift: an empty or missing collection is not an error, and a legacy session with no attempt record is hidden", async () => {
  const empty = client({ turns: [], sessions: [], sources: [], transcript_reviews: [] });
  assert.equal((await empty.kb.search("visa requirements")).status, "ok");
  const missing = client({ turns: "not-found-error", sessions: "not-found-error", sources: "not-found-error" });
  assert.equal((await missing.kb.search("visa requirements")).status, "ok");
  const legacy = controlData();
  legacy.sessions = [session("s1", "src1", T, { indexAttempt: undefined })];
  assert.deepEqual((await okHits(client(legacy).kb, "visa requirements")).hits, []);
});

test("C11 drift: the stamp holds the KnowledgeBase commit the rules were ported from", () => {
  assert.match(KB_RULES_PORTED_FROM, /^[0-9a-f]{7,12}$/);
});

const KB_ROOT = "D:/KnowledgeBase";
/** sha256 of each ported-from file (line endings normalized), taken at KnowledgeBase commit c32c8bbc. */
const PINNED: [string, string][] = [
  ["packages/index/src/search/lexical.ts", "49286088ee6f273ab585d062812b632371d10c200915baca5659615f1f8d5e59"],
  ["apps/api/src/search-prefilter.ts", "d2e7af0dbf7420013e28e7c9b6e50ba711d94a3c286670414e0c3b5980755d55"],
  ["apps/api/src/transcript-review/search-reader.ts", "d230430f55cbb9e8c4838953eb134b9e3f3df554950320e49c0841f70e203ded"],
  ["apps/api/src/search-store.ts", "6c3f3dd3496ddfaf1d41d9bfce866112968c0d7809a06f681468f2e687f776ea"],
  ["packages/db/src/lib/tenantScope.ts", "23e96697181c59620c0c9bbdc74b4645bf0f0f610dcf5f9c919c092e9cf7e09a"],
  ["apps/api/src/visibility/knowledge.ts", "4057feb9531b6754500ca89c3d53df99e695d47acd213e1f2238bf922c80f06b"],
  ["apps/api/src/visibility/request-deadline.ts", "f3050d35cb8b3a399868ab35bce99978d21041ce5b204aba19c5ec43200e71ab"],
  ["apps/api/src/indexing/generation.ts", "f03c53bf95eeb6bb440a483815a622b5e355313628385ede1a4c6ffddc42dd8b"],
  ["apps/api/src/routes/search.ts", "c15b921c262bc6826e0289b6521d0490726088d289a07c89121b63759ab73a5b"],
  // Added in the repair round: the schemas, the index declarations (baseline plus the two migrations that touch these
  // collections), the review reader and store, and the read contract.
  ["schema/sessions.schema.json", "0591af585e542564c774b1f5154d7d34605752a09638e8fb529424d37a956a72"],
  ["schema/sources.schema.json", "736d7acdebf2ad4ca8cad96c8bcf6dfd21389b836d8515ccf66a026eedc5e24c"],
  ["schema/turns.schema.json", "400e147bdc54a8f8fff2635438fe7d8fc869a3915f4dd15971d76d3f67c71842"],
  ["migrations/20260903100000-baseline.cjs", "deddaa95aac269a979cab225401dec9b32d95b3c8dd8bda70e0e98511146e556"],
  ["migrations/20261012150000-tenant-scoped-source-ids.cjs", "3dde739a8958bbe01e1fe9dc35608d78f43e25f9edc4ccec7900bba98f4bb82e"],
  ["migrations/20261014100000-transcript-reviews.cjs", "c5232b0163edfc0cf0e71fff8d6964a53aab77da92f8e8ab374a47bd63d1f0ae"],
  ["apps/api/src/transcript-review/effective-reader.ts", "4335cb7d6266ddf95f409d1606ba661e8b19a954ce0596098fc7591b684cd500"],
  ["apps/api/src/transcript-review/store.ts", "faf670dac24d1f11ea4625f2b9b505bf5c7919e859db7bd6ba76df563fa6ddae"],
  ["docs/VC-DB-READ-CONTRACT.md", "db26f12bea32abd8a58a8b241cba2a3347d07b4eb15c58361dcf5373e8da9670"],
];

test("C11 drift: the KnowledgeBase files the rules were ported from are unchanged (runs only when the checkout is present)", { skip: !existsSync(KB_ROOT) }, () => {
  const changed: string[] = [];
  for (const [file, hash] of PINNED) {
    const path = join(KB_ROOT, file);
    if (!existsSync(path)) {
      changed.push(`${file} (missing)`);
      continue;
    }
    const actual = createHash("sha256").update(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).digest("hex");
    if (actual !== hash) changed.push(file);
  }
  assert.deepEqual(changed, [], `these KnowledgeBase files changed since commit ${KB_RULES_PORTED_FROM}; re-read the contract and the code, then re-port and re-pin: ${changed.join(", ")}`);
});

// ---------------------------------------------------------------------------
// Repair round: deadline over the open, hostile cost, consent type, silent empty, counts, bytes, sources(), pins
// ---------------------------------------------------------------------------
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

test("C7 repair: a never-settling openDb gives timeout within the deadline and the slot is free afterwards", { timeout: 8000 }, async () => {
  const hang = createDirectKbClient({ openDb: () => never<KbDirectDb>(), tenantId: T, deadlineMs: 150, log: () => undefined });
  for (let i = 0; i < 6; i++) {
    const t0 = Date.now();
    const r = await hang.search("visa requirements");
    assert.equal(r.status, "unavailable", `search ${i}`);
    assert.equal(r.status === "unavailable" ? r.reason : "", "timeout", `search ${i}`);
    assert.ok(Date.now() - t0 < 2000, "within the deadline, not at the test timeout");
  }
  const four = await Promise.all([1, 2, 3, 4].map(() => hang.search("visa requirements")));
  for (const r of four) assert.equal(r.status === "unavailable" ? r.reason : "", "timeout");
  const fifth = await hang.search("visa requirements");
  assert.equal(fifth.status === "unavailable" ? fifth.reason : "", "timeout", "not circuit_open: every slot was released");
  assert.equal((await hang.sources()).status, "unavailable");
});

test("C7 repair: a read whose toArray never settles gives timeout within the deadline and the slot is free afterwards", { timeout: 8000 }, async () => {
  const fake = makeFake({ data: controlData() });
  const stuck: KbDirectDb = { collection: () => ({ find: () => ({ toArray: () => never() }) }) };
  const kb = createDirectKbClient({ openDb: () => stuck, tenantId: T, deadlineMs: 150, log: () => undefined });
  for (let i = 0; i < 6; i++) {
    const r = await kb.search("visa requirements");
    assert.equal(r.status === "unavailable" ? r.reason : "", "timeout", `search ${i}`);
  }
  void fake;
});

test("C7 repair: a search that throws is unavailable, and the slot is free afterwards", async () => {
  let opens = 0;
  const fake = makeFake({ data: controlData() });
  const kb = createDirectKbClient({
    openDb: () => {
      if (++opens <= 6) throw new Error("boom secret-host.example");
      return fake.db;
    },
    tenantId: T,
    deadlineMs: 4000,
    log: () => undefined,
  });
  for (let i = 0; i < 6; i++) {
    const r = await kb.search("visa requirements");
    assert.equal(r.status === "unavailable" ? r.reason : "", "network_error");
    assert.ok(!JSON.stringify(r).includes("secret-host"));
  }
  assert.equal((await kb.search("visa requirements")).status, "ok");
});

test("C3 repair: a row of another tenant gives its own count-only security event, not a shape event", async () => {
  const data: Data = {
    turns: [turn("t1", "s1", "visa requirements for students"), turn("x1", "xs1", "visa requirements for students", OTHER)],
    sessions: [session("s1", "src1")],
    sources: [source("src1")],
  };
  const { kb, logs } = client(data, { ignoreFilter: true });
  assert.equal((await kb.search("visa requirements")).status, "unavailable");
  assert.deepEqual(logs.filter((l) => l.event === "kb_direct_tenant_mismatch"), [{ event: "kb_direct_tenant_mismatch", count: 1 }]);
  assert.equal(logs.filter((l) => l.event === "kb_direct_shape_mismatch").length, 0);
  const unavailable = logs.find((l) => l.event === "kb_direct_unavailable");
  assert.equal(unavailable?.code, "row outside the tenant");
});

test("C5 repair: consent must be a boolean that is not false; any other value hides the source and is counted", async () => {
  const bad: [string, KbDirectRow["consent"]][] = [
    ["a string", { given: "yes" }],
    ["null", { given: null }],
    ["a number", { given: 1 }],
    ["missing", {}],
    ["undefined", { given: undefined }],
    ["an array", [true]],
    ["a bare true", true],
  ];
  for (const [name, consent] of bad) {
    const { kb, logs } = client(withHostile((d) => setSource(d, { consent })));
    assert.deepEqual((await okHits(kb, "visa requirements")).hits.map((h) => h.turnId), ["t1"], name);
    assert.deepEqual(logs.filter((l) => l.event === "kb_direct_hidden_source_rule"), [{ event: "kb_direct_hidden_source_rule", count: 1 }], name);
  }
  const ok = client(withHostile((d) => setSource(d, { consent: { given: true } })));
  assert.deepEqual((await okHits(ok.kb, "visa requirements")).hits.map((h) => h.turnId).sort(), ["t1", "t2"]);
});

test("C6 repair: when every candidate was dropped as invalid the result is unavailable with invalid_schema, never ok and empty", async () => {
  const d = controlData();
  d.turns = [
    turn("first", "s1", "unrelated words here"), // a valid first row, so the sample passes
    turn("b1", "s1", "visa requirements here", T, { tStart: 9, tEnd: 2 }),
    { ...turn("b2", "s1", "visa requirements again"), tEnd: undefined },
  ];
  const { kb, logs } = client(d);
  const r = await kb.search("visa requirements");
  assert.equal(r.status, "unavailable");
  assert.equal(r.status === "unavailable" ? r.reason : "", "invalid_schema");
  assert.ok(logs.some((l) => l.event === "kb_direct_unavailable" && l.reason === "invalid_schema"));
  // rows the prefilter lets through but that share no token are not "dropped": ok and empty
  const harmless = controlData();
  harmless.turns = [turn("t1", "s1", "revisable terms")];
  assert.deepEqual((await okHits(client(harmless).kb, "visa")).hits, []);
  // one valid row among the invalid ones is still ok
  const mixed = controlData();
  mixed.turns = [...(d.turns as KbDirectRow[]), turn("good", "s1", "visa requirements")];
  assert.deepEqual((await okHits(client(mixed).kb, "visa requirements")).hits.map((h) => h.turnId), ["good"]);
});

test("C5 repair: hidden and dropped counts are logged once per search, only when above zero, with fixed names and a count", async () => {
  const d = withHostile((x) => setSession(x, { status: { transcribe: "done", index: "failed" } }));
  d.turns = [...(d.turns as KbDirectRow[]), turn("bad", "s1", "visa requirements", T, { tStart: 9, tEnd: 2 }), turn("t3", "s3", "visa requirements"), turn("dup", "s1", "visa requirements"), turn("dup", "s1", "visa requirements")];
  d.sessions = [...(d.sessions as KbDirectRow[]), session("s3", "src3")];
  d.sources = [...(d.sources as KbDirectRow[]), source("src3", "whatsapp-batch")];
  const { kb, logs } = client(d);
  const r = await okHits(kb, "visa requirements");
  const count = (name: string) => logs.filter((l) => l.event === name);
  assert.deepEqual(count("kb_direct_hidden_unpublished"), [{ event: "kb_direct_hidden_unpublished", count: 1 }]);
  assert.deepEqual(count("kb_direct_hidden_source_rule"), [{ event: "kb_direct_hidden_source_rule", count: 1 }]);
  assert.equal(count("kb_direct_rows_dropped").length, 1);
  assert.equal((count("kb_direct_rows_dropped")[0] as { count: number }).count, r.dropped);
  assert.ok(r.dropped >= 2, `dropped ${r.dropped}`);
  for (const l of logs) assert.ok(Object.keys(l).every((k) => ["event", "count", "collection", "reason", "code"].includes(k)));
  assert.ok(!JSON.stringify(logs).includes("visa") && !JSON.stringify(logs).includes("src3"));
  const clean = client(controlData());
  await okHits(clean.kb, "visa requirements");
  assert.deepEqual(clean.logs, [], "nothing to report, nothing logged");
});

test("C10 repair: the unavailable event carries the internal code as a fixed string, so a hostile query differs from a corpus that outgrew the ceiling", async () => {
  const codes = async (c: ReturnType<typeof client>, q: string) => {
    await c.kb.search(q);
    return c.logs.filter((l) => l.event === "kb_direct_unavailable").map((l) => `${l.reason}/${l.code}`);
  };
  assert.deepEqual(await codes(client(controlData()), "x".repeat(9000)), ["http_error/query too long"]);
  assert.deepEqual(await codes(client(controlData()), "y".repeat(600)), ["http_error/token too long"]);
  const big = Array.from({ length: 5001 }, (_, i) => turn(`t${i}`, "s1", "visa rules"));
  assert.deepEqual(await codes(client({ ...controlData(), turns: big }), "visa"), ["http_error/candidate limit exceeded"]);
  assert.deepEqual(await codes(client({ ...controlData(), sessions: "error" }), "visa requirements"), ["network_error/read_failed"]);
});

test("C7 repair: one event when the candidate count passes 80 percent of the ceiling", async () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => turn(`t${i}`, "s1", "visa rules"));
  const high = client({ ...controlData(), turns: mk(4001) });
  assert.equal((await high.kb.search("visa")).status, "ok");
  assert.deepEqual(high.logs.filter((l) => l.event === "kb_direct_candidates_high"), [{ event: "kb_direct_candidates_high", count: 4001 }]);
  const at = client({ ...controlData(), turns: mk(4000) });
  assert.equal((await at.kb.search("visa")).status, "ok");
  assert.equal(at.logs.filter((l) => l.event === "kb_direct_candidates_high").length, 0);
});

test("C7 repair: candidate text over 16 million characters in one search is unavailable; exactly 16 million is allowed", async () => {
  assert.equal(direct.KB_DIRECT_MAX_TEXT_CHARS, 16_000_000);
  const mk = (n: number, size: number) => Array.from({ length: n }, (_, i) => turn(`b${i}`, "s1", "visa " + "x".repeat(size - 5)));
  const exact = client({ ...controlData(), turns: mk(4, 4_000_000) });
  assert.equal((await exact.kb.search("visa")).status, "ok");
  const over = client({ ...controlData(), turns: [...mk(3, 4_000_000), turn("b9", "s1", "visa " + "x".repeat(3_999_996))] });
  const r = await over.kb.search("visa");
  assert.equal(r.status, "unavailable");
  assert.ok(over.logs.some((l) => l.event === "kb_direct_unavailable" && l.code === "byte limit exceeded"));
});

test("C10 repair: sources() applies the same allow rule as search and goes through the same bounded read", async () => {
  const data = controlData();
  data.sources = [
    source("src1"),
    source("doc1", "document"),
    source("wa", "whatsapp-batch"),
    source("odd", "voice-note"),
    source("nocons", "recording", T, { consent: undefined }),
    source("withdrawn", "recording", T, { consent: { given: false } }),
    source("strcons", "recording", T, { consent: { given: "yes" } }),
    source("sheet", "spreadsheet"),
    source("link", "url"),
  ];
  const { kb, calls, logs } = client(data);
  const s = await kb.sources();
  assert.equal(s.status, "ok");
  if (s.status !== "ok") throw new Error("unreachable");
  assert.deepEqual(s.sources.map((x) => x.id), ["src1", "doc1", "sheet", "link"]);
  assert.deepEqual(logs.filter((l) => l.event === "kb_direct_hidden_source_rule"), [{ event: "kb_direct_hidden_source_rule", count: 5 }]);
  const read = calls.filter((c) => c.collection === "sources");
  assert.equal(read.length, 1);
  assert.equal(read[0]!.filter.tenantId, T);
  assert.equal(typeof read[0]!.options.maxTimeMS, "number");
  assert.equal(typeof read[0]!.options.limit, "number");
  const projection = read[0]!.options.projection as Record<string, number>;
  assert.equal(projection["consent.given"], 1);
});

test("C4 repair: the growing-slice walk skips a hidden session holding more than 24 top-ranked turns and still returns the visible hits below it", async () => {
  const hidden = Array.from({ length: 30 }, (_, i) => turn(`h${String(i).padStart(2, "0")}`, "s2", "visa requirements"));
  const visible = Array.from({ length: 5 }, (_, i) => turn(`v${i}`, "s1", "visa"));
  const d: Data = {
    turns: [...hidden, ...visible],
    sessions: [session("s1", "src1"), session("s2", "src2", T, { status: { transcribe: "done", index: "failed" } })],
    sources: [source("src1"), source("src2")],
  };
  const { kb, calls } = client(d);
  const r = await okHits(kb, "visa requirements", 3);
  assert.deepEqual(r.hits.map((h) => h.turnId), ["v0", "v1", "v2"]);
  assert.ok(calls.filter((c) => c.collection === "sessions").length >= 2, "a second slice asked about the visible session");
});

const MANY = 60;
const reviewRow = (id: string): KbDirectRow => ({ tenantId: T, _id: `h${id}`, sessionId: `s${id}` });
for (const [label, patch] of [
  ["unpublished session", (d: Data) => (d.sessions = (d.sessions as KbDirectRow[]).map((x) => (x._id === "s055" ? { ...x, status: { transcribe: "done", index: "failed" } } : x)))],
  ["source of a hidden kind", (d: Data) => (d.sources = (d.sources as KbDirectRow[]).map((x) => (x._id === "src055" ? { ...x, kind: "whatsapp-batch" } : x)))],
  ["session with a review record", (d: Data) => (d.transcript_reviews = [...(d.transcript_reviews as KbDirectRow[]), reviewRow("055")])],
] as const) {
  test(`C5 repair: more than 50 sessions, a hidden one in the second chunk of the reads (${label})`, async () => {
    const ids = Array.from({ length: MANY }, (_, i) => String(i).padStart(3, "0"));
    const d: Data = {
      turns: ids.map((id) => turn(`t${id}`, `s${id}`, "visa")),
      sessions: ids.map((id) => session(`s${id}`, `src${id}`)),
      sources: ids.map((id) => source(`src${id}`)),
      // ten sessions in the first chunk hidden by a review record, so the top 50 hits still reach into the second chunk
      transcript_reviews: ids.slice(10, 20).map(reviewRow),
    };
    patch(d);
    const { kb, calls } = client(d);
    const r = await okHits(kb, "visa", 50);
    const got = r.hits.map((h) => h.turnId);
    assert.equal(got.length, MANY - 11, "every visible session is returned, including those after the hidden one");
    assert.ok(!got.includes("t055"), "the hidden session in the second chunk is absent");
    assert.ok(got.includes("t054") && got.includes("t056") && got.includes("t059"));
    for (const name of ["sessions", "sources", "transcript_reviews"]) {
      assert.ok(calls.filter((c) => c.collection === name && c.options.limit !== 1).length >= 2, `${name} read in more than one chunk`);
    }
  });
}

test("C6 repair: duplicate turn ids give one hit and one dropped row", async () => {
  const d = controlData();
  d.turns = [turn("d1", "s1", "visa requirements"), turn("d1", "s1", "visa requirements again"), turn("d2", "s1", "visa")];
  const r = await okHits(client(d).kb, "visa requirements");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["d1", "d2"]);
  assert.equal(r.dropped, 1);
});

test("C4 repair: non-ASCII text stays a prefilter superset, except the known case-folding gap which is pinned as it is", () => {
  const same: [string, string][] = [
    ["Zürich visa", "ZÜRICH requirements"],
    ["résumé", "Résumé tips"],
    ["करियर", "करियर सलाह"],
    ["naïve", "NAÏVE approach"],
  ];
  for (const [q, text] of same) {
    const scored = lexicalSearchTurns(q, [{ _id: "x", sessionId: "s", text }], 1);
    if (scored.length === 0) continue;
    const filter = buildTurnPrefilter(q)!;
    assert.ok(prefilterMatches(filter, text), `${q} vs ${text}`);
  }
  // Known gap: the scorer lowercases with full Unicode rules, the database regex folds case simply, so a capital dotted I
  // is found by the scorer but not by the prefilter. Pinned, not changed: matching must not move from the knowledge base's.
  const q = "İstanbul";
  const text = "İSTANBUL guide";
  assert.equal(lexicalSearchTurns(q, [{ _id: "x", sessionId: "s", text }], 1).length, 1, "the scorer matches");
  assert.equal(prefilterMatches(buildTurnPrefilter(q)!, text), false, "the prefilter does not: recall gap");
});

test("C11 repair: the pinned list also covers the schema files, the index declarations, the reader, the store and the read contract", () => {
  const paths = PINNED.map(([p]) => p);
  for (const need of [
    "schema/sessions.schema.json",
    "schema/sources.schema.json",
    "schema/turns.schema.json",
    "migrations/20260903100000-baseline.cjs",
    "apps/api/src/transcript-review/effective-reader.ts",
    "apps/api/src/transcript-review/store.ts",
    "docs/VC-DB-READ-CONTRACT.md",
  ]) {
    assert.ok(paths.includes(need), `${need} is pinned`);
  }
  assert.equal(new Set(paths).size, paths.length);
});

test("C7 addendum: a driver client-side timeout (by name) and a server time-limit error (by code) both give timeout, with no driver message, and the slot is free afterwards", async () => {
  const good = makeFake({ data: controlData() });
  let reads = 0;
  const failures: Error[] = [
    Object.assign(new Error("client operation failed at secret-host.example:27017"), { name: "MongoOperationTimeoutError" }),
    Object.assign(new Error("operation exceeded secret-host.example"), { code: 50 }),
  ];
  const failing: KbDirectDb = {
    collection: () => ({
      find: () => ({ toArray: () => Promise.reject(failures[reads++ % failures.length]) }),
    }),
  };
  let useFailing = true;
  const logs: KbDirectLogEvent[] = [];
  const kb = createDirectKbClient({ openDb: () => (useFailing ? failing : good.db), tenantId: T, deadlineMs: 4000, log: (e) => logs.push(e) });
  for (let i = 0; i < 6; i++) {
    const r = await kb.search("visa requirements");
    assert.equal(r.status === "unavailable" ? r.reason : "", "timeout", `search ${i}`);
    assert.ok(!JSON.stringify([r, logs]).includes("secret-host"));
  }
  assert.ok(logs.some((l) => l.event === "kb_direct_unavailable" && l.reason === "timeout" && l.code === "read_timed_out"));
  useFailing = false;
  assert.equal((await kb.search("visa requirements")).status, "ok", "the slot is free");
});

// ---------------------------------------------------------------------------
// C12 scale: the corpus-size alarm (kb-direct-scale-path, criterion C1). It depends only on how many turns the tenant
// holds, never on the question; it never changes what a search returns.
// ---------------------------------------------------------------------------
const ALARM_EVENTS = ["kb_direct_corpus_size", "kb_direct_corpus_near_ceiling", "kb_direct_corpus_over_ceiling", "kb_direct_corpus_check_failed"];
/** The alarm read: turns of the tenant, no word filter, ids only, one row past the ceiling. */
const isAlarmRead = (c: Call): boolean => c.collection === "turns" && !("$or" in c.filter) && c.options.limit === 5001;
const alarmLogs = (logs: KbDirectLogEvent[]): KbDirectLogEvent[] => logs.filter((l) => ALARM_EVENTS.includes(l.event));
/** Lets every pending microtask and the alarm's own chain finish (no timer of the fake clock is involved). */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};
/** n filler turns plus one turn that holds the search word, all in one published session. */
function corpusOf(n: number): Data {
  const turns = Array.from({ length: n - 1 }, (_, i) => turn(`f${i}`, "s1", "filler words only"));
  turns.push(turn("z1", "s1", "zebra crossing rules"));
  return { turns, sessions: [session("s1", "src1")], sources: [source("src1")], transcript_reviews: [] };
}

test("C12 scale: corpus-size alarm logs the size at 3999, adds near-ceiling at 4000 and 5000, and its own event at 5001; a search still answers", async () => {
  const expected: [number, KbDirectLogEvent[]][] = [
    [3999, [{ event: "kb_direct_corpus_size", count: 3999 }]],
    [4000, [{ event: "kb_direct_corpus_size", count: 4000 }, { event: "kb_direct_corpus_near_ceiling", count: 4000 }]],
    [5000, [{ event: "kb_direct_corpus_size", count: 5000 }, { event: "kb_direct_corpus_near_ceiling", count: 5000 }]],
    [5001, [{ event: "kb_direct_corpus_over_ceiling", count: 5001 }]],
  ];
  for (const [size, events] of expected) {
    const { kb, calls, logs } = client(corpusOf(size));
    const r = await okHits(kb, "zebra");
    assert.deepEqual(r.hits.map((h) => h.turnId), ["z1"], `a small match set still answers on a corpus of ${size}`);
    await settle();
    assert.deepEqual(alarmLogs(logs), events, `corpus of ${size}`);
    const reads = calls.filter(isAlarmRead);
    assert.equal(reads.length, 1, "one alarm read");
    assert.deepEqual(reads[0]!.filter, { tenantId: T });
    assert.deepEqual(reads[0]!.options.projection, { _id: 1, tenantId: 1 }, "ids only");
    assert.equal(typeof reads[0]!.options.maxTimeMS, "number");
    for (const l of alarmLogs(logs)) {
      assert.deepEqual(Object.keys(l).filter((k) => !["event", "count"].includes(k)), [], "event name and a count only");
      assert.ok(!JSON.stringify(l).includes("zebra") && !JSON.stringify(l).includes(T) && !JSON.stringify(l).includes("z1"));
    }
    assert.equal((await kb.search("zebra")).status, "ok", "the next search is not made unavailable either");
  }
});

test("C12 scale: corpus-size alarm does not depend on the question and never reads before the first search", async () => {
  const { kb, calls, logs } = client(corpusOf(10));
  await settle();
  assert.equal(calls.length, 0, "nothing is read at construction");
  await okHits(kb, "filler words only");
  await settle();
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_size", count: 10 }]);
  const other = client(corpusOf(10));
  await okHits(other.kb, "zebra");
  await settle();
  assert.deepEqual(alarmLogs(other.logs), alarmLogs(logs), "a different question gives the same alarm line");
});

test("C12 scale: corpus-size alarm read that throws leaves the search result exactly as it is, with a count-only failure line", async () => {
  const base = client(corpusOf(50));
  const want = await base.kb.search("zebra");
  const boom = client(corpusOf(50), {
    onFind: (c) => {
      if (isAlarmRead(c)) throw Object.assign(new Error("boom: secret-host.example reset"), { code: 1 });
      return undefined;
    },
  });
  const got = await boom.kb.search("zebra");
  await settle();
  assert.deepEqual(got, want, "same result as a run where the alarm read works");
  assert.deepEqual(alarmLogs(boom.logs), [{ event: "kb_direct_corpus_check_failed", code: "read_failed" }]);
  assert.ok(!JSON.stringify(boom.logs).includes("secret-host") && !JSON.stringify(boom.logs).includes("boom"));
  assert.equal(boom.logs.filter((l) => l.event === "kb_direct_unavailable").length, 0, "the search itself did not fail");
  // the handle cannot be opened for the alarm only
  let opens = 0;
  const fake = makeFake({ data: corpusOf(50) });
  const logs: KbDirectLogEvent[] = [];
  const kb = createDirectKbClient({
    openDb: () => {
      opens += 1;
      if (opens > 1) throw new Error("no handle");
      return fake.db;
    },
    tenantId: T,
    deadlineMs: 4000,
    log: (e) => logs.push(e),
  });
  assert.equal((await kb.search("zebra")).status, "ok");
  await settle();
  assert.equal(opens, 2);
  assert.equal(alarmLogs(logs).length, 1);
  assert.equal(alarmLogs(logs)[0]!.event, "kb_direct_corpus_check_failed");
});

test("C12 scale: corpus-size alarm read that is slow does not delay the search", async () => {
  let release: (rows: KbDirectRow[]) => void = () => undefined;
  const pending = new Promise<KbDirectRow[]>((resolve) => {
    release = resolve;
  });
  const { kb, logs, calls } = client(corpusOf(20), { onFind: (c) => (isAlarmRead(c) ? (pending as unknown as KbDirectRow[]) : undefined) });
  const r = await okHits(kb, "zebra");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["z1"]);
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "the alarm read has started");
  assert.deepEqual(alarmLogs(logs), [], "and has not finished, yet the search already returned");
  // the alarm read holds no search slot: four searches can still run next to it
  const four = await Promise.all([1, 2, 3, 4].map(() => kb.search("zebra")));
  assert.deepEqual(four.map((x) => x.status), ["ok", "ok", "ok", "ok"]);
  release(Array.from({ length: 20 }, (_, i) => ({ _id: `f${i}`, tenantId: T })));
  await settle();
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_size", count: 20 }]);
});

test("C12 scale: corpus-size alarm makes one read for two searches at once, and one more only after an hour of the injected clock", async () => {
  const hour = 60 * 60 * 1000;
  let clock = 0;
  const { kb, calls, logs } = client(corpusOf(30), { now: () => clock });
  const both = await Promise.all([kb.search("zebra"), kb.search("filler")]);
  assert.deepEqual(both.map((x) => x.status), ["ok", "ok"]);
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "two searches at once: one alarm read");
  assert.equal(alarmLogs(logs).length, 1);

  clock = 59 * 60 * 1000;
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "59 minutes later: no new read");

  clock = hour + 60 * 1000;
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 2, "61 minutes later: one new read");
  assert.equal(alarmLogs(logs).length, 2);

  clock = hour + 60 * 1000 + 59 * 60 * 1000;
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 2, "the hour counts from the latest read");
});

test("C12 scale: corpus-size alarm read that returns a row of another tenant is an error line, never the row's content", async () => {
  const { kb, logs } = client(corpusOf(30), {
    onFind: (c) => (isAlarmRead(c) ? [{ _id: "leak-turn-77", tenantId: OTHER }] : undefined),
  });
  const r = await okHits(kb, "zebra");
  assert.deepEqual(r.hits.map((h) => h.turnId), ["z1"]);
  await settle();
  assert.deepEqual(logs.filter((l) => l.event === "kb_direct_tenant_mismatch"), [{ event: "kb_direct_tenant_mismatch", count: 1 }]);
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_check_failed", code: "row outside the tenant" }]);
  const blob = JSON.stringify(logs);
  assert.ok(!blob.includes("leak-turn-77") && !blob.includes(OTHER));
});

// ---------------------------------------------------------------------------
// C12 scale repair round: the alarm after searches that end unavailable, a clock that moves back, a deterministic
// deferral, and alarm reads that fail late or never settle.
// ---------------------------------------------------------------------------
test("C12 scale: corpus-size alarm read does not start until the event loop turns, however many microtasks pass", async () => {
  const { kb, calls, logs } = client(corpusOf(10));
  await okHits(kb, "zebra");
  for (let i = 0; i < 50; i++) await Promise.resolve();
  assert.equal(calls.filter(isAlarmRead).length, 0, "no alarm read in the same turn as the search, so a test that checks right after a search never sees it");
  assert.deepEqual(alarmLogs(logs), []);
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1);
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_size", count: 10 }]);
});

test("C12 scale: corpus-size alarm runs again when the injected clock has moved backwards since the last check", async () => {
  const hour = 60 * 60 * 1000;
  let clock = 10 * hour;
  const { kb, calls } = client(corpusOf(10), { now: () => clock });
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1);
  clock = 5 * hour; // the clock moved back
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 2, "a backwards clock does not hold the alarm off until it catches up");
  clock = 5 * hour + 30 * 60 * 1000; // forward again, still inside the hour of the latest check
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 2);
});

// Guards: the next five tests pin behaviour the code already has (a search that opened a handle and ended unavailable
// still gets its alarm; one that never opened a handle gets none; late and endless alarm reads cannot hurt a search).
test("C12 scale: corpus-size alarm follows a search that ends unavailable on more than 5000 matches, once", async () => {
  const turns = Array.from({ length: 5001 }, (_, i) => turn(`t${i}`, "s1", "visa rules"));
  const { kb, calls, logs } = client({ ...controlData(), turns });
  const r = await kb.search("visa");
  assert.equal(r.status, "unavailable");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1);
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_over_ceiling", count: 5001 }], "exactly one corpus line");
});

test("C12 scale: corpus-size alarm follows a search that hit its deadline after the handle opened", async () => {
  let clock = 1_000_000;
  const { kb, calls, logs } = client(corpusOf(10), {
    deadlineMs: 4000,
    now: () => clock,
    onFind: (c) => {
      if (!isAlarmRead(c)) clock += 5001;
      return undefined;
    },
  });
  const r = await kb.search("zebra");
  assert.equal(r.status === "unavailable" ? r.reason : "", "timeout");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1);
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_size", count: 10 }]);
});

test("C12 scale: corpus-size alarm does not follow a search whose handle could not be opened", async () => {
  let opens = 0;
  const logs: KbDirectLogEvent[] = [];
  const kb = createDirectKbClient({
    openDb: () => {
      opens += 1;
      throw new Error("no handle");
    },
    tenantId: T,
    deadlineMs: 4000,
    log: (e) => logs.push(e),
  });
  assert.equal((await kb.search("zebra")).status, "unavailable");
  await settle();
  assert.equal(opens, 1, "no second open for an alarm: no read was made at all");
  assert.deepEqual(alarmLogs(logs), []);
});

test("C12 scale: corpus-size alarm read that rejects after the search returned gives no unhandled rejection and one fixed-code line", async () => {
  const seen: unknown[] = [];
  const onUnhandled = (reason: unknown): void => {
    seen.push(reason);
  };
  process.on("unhandledRejection", onUnhandled);
  try {
    const want = await client(corpusOf(20)).kb.search("zebra");
    const { kb, logs } = client(corpusOf(20), {
      onFind: (c) => (isAlarmRead(c) ? (Promise.reject(new Error("late boom secret-host.example")) as unknown as KbDirectRow[]) : undefined),
    });
    const got = await kb.search("zebra");
    assert.deepEqual(got, want, "the search result is untouched");
    await settle();
    await settle();
    assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_check_failed", code: "read_failed" }]);
    assert.ok(!JSON.stringify(logs).includes("secret-host") && !JSON.stringify(logs).includes("boom"));
    assert.deepEqual(seen, [], "no unhandled rejection");
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("C12 scale: corpus-size alarm read that never settles ends at the read deadline, blocks no search and starts no second read inside the hour", async () => {
  const never = new Promise<KbDirectRow[]>(() => undefined);
  const { kb, calls, logs } = client(corpusOf(20), {
    deadlineMs: 100,
    onFind: (c) => (isAlarmRead(c) ? (never as unknown as KbDirectRow[]) : undefined),
  });
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "the alarm read is waiting");
  await okHits(kb, "zebra"); // not blocked by the waiting read
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "no second alarm read while the first one is open");
  // The bound is the read's own deadline (the client deadline, at most 5000 ms): the helper abandons the read then.
  await new Promise<void>((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_check_failed", code: "deadline exceeded" }]);
  await okHits(kb, "zebra");
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1, "the failed read still used up the hour");
});
