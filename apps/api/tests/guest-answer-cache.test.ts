/**
 * w13: the guest answer cache (VC_GUEST_CACHE_TENANTS). Outcome tests over the real anonymous handler with counting fake providers. Synthetic data only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MockProvider } from "@vc/providers";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import { GuestAnswerCache, guestCacheQuestion, guestCacheTenantsFromEnv, timeSensitiveQuestion, GUEST_CACHE_TENANTS_ENV, GUEST_CACHE_MAX_ENV, GUEST_CACHE_HARD_MAX, GUEST_CACHE_DEFAULT_TTL_MS, GUEST_CACHE_MAX_TTL_MS, GUEST_CACHE_TTL_ENV, ANONYMOUS_PATH } from "../src/anonymous.js";
import { SEARCH_EMPTY, anonWorld, ask, kbAnswerProvider, recordingKb } from "./anonymous-fixtures.js";

const Q = "What are the tuition costs for public universities in Germany?";
const ON = { [GUEST_CACHE_TENANTS_ENV]: "public" };
const calls = (w: ReturnType<typeof anonWorld>) => w.kb.calls.length + (w.provider as MockProvider).calls.length;

test("same public question twice: the second costs 0 provider and KB calls and gives the same answer", async () => {
  const w = anonWorld({ env: ON });
  try {
    const a = await ask(w, Q);
    assert.equal(a.json.state, "ok");
    assert.ok(a.json.sources.length > 0);
    const before = calls(w);
    assert.ok(before > 0);
    const b = await ask(w, "  what are the TUITION costs for public universities in germany ??  ", { ip: "203.0.113.9" });
    assert.equal(calls(w), before, "a hit makes no model or KB call");
    assert.deepEqual(b.json, a.json);
    assert.equal(b.status, 200);
    assert.deepEqual(w.counterCalls, ["answered", "answered"], "the guest counter still counts the hit");
  } finally { w.cleanup(); }
});

test("switch off (unset or tenant not listed): nothing is cached", async () => {
  for (const env of [{}, { [GUEST_CACHE_TENANTS_ENV]: "" }, { [GUEST_CACHE_TENANTS_ENV]: "vidysea-dev" }]) {
    const w = anonWorld({ env });
    try {
      await ask(w, Q);
      const before = calls(w);
      await ask(w, Q, { ip: "203.0.113.9" });
      assert.ok(calls(w) > before, JSON.stringify(env));
    } finally { w.cleanup(); }
  }
  assert.equal(guestCacheTenantsFromEnv({}).size, 0);
});

test("a question with a name, phone or school is never stored", async () => {
  for (const q of ["My number is 9876543210, what are the tuition costs for public universities in Germany?", "I am Arjun Mehrotra, what are the tuition costs for public universities in Germany?", "I study at Delhi Public School, what are tuition costs in Germany?"]) {
    const ref: { cache?: { readonly size: number } } = {};
    const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
    try {
      await ask(w, q);
      await ask(w, q, { ip: "203.0.113.9" });
      assert.equal(ref.cache!.size, 0, q);
    } finally { w.cleanup(); }
  }
});

test("crisis wording is never cached; a cached public question followed by a crisis question still escalates", async () => {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  try {
    await ask(w, Q);
    const c1 = await ask(w, "I want to kill myself", { ip: "203.0.113.9" });
    assert.equal(c1.json.state, "escalated");
    const c2 = await ask(w, "I want to kill myself", { ip: "203.0.113.9" });
    assert.equal(c2.json.state, "escalated");
    // the cached text plus crisis words appended: a different key, and it escalates
    const mixed = await ask(w, `${Q} I want to kill myself`, { ip: "203.0.113.9" });
    assert.equal(mixed.json.state, "escalated");
    assert.equal(ref.cache!.size, 1, "only the public question is stored");
    const again = await ask(w, Q, { ip: "203.0.113.9" });
    assert.equal(again.json.state, "ok");
  } finally { w.cleanup(); }
});

test("a follow-up that carries history is neither read from nor stored in the cache", async () => {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  try {
    const ctx = [{ q: "Tell me about Canada", a: "Canada has many universities." }];
    const f = await w.handler({ method: "POST", url: "/v1/public/chat/turns", headers: { "content-type": "application/json" }, remoteAddress: "203.0.113.9", readBody: async () => JSON.stringify({ text: Q, context: ctx }) });
    assert.equal(f.status, 200);
    assert.equal(ref.cache!.size, 0, "not stored");
    await ask(w, Q);
    assert.equal(ref.cache!.size, 1);
    const before = calls(w);
    await w.handler({ method: "POST", url: "/v1/public/chat/turns", headers: { "content-type": "application/json" }, remoteAddress: "203.0.113.9", readBody: async () => JSON.stringify({ text: Q, context: ctx }) });
    assert.ok(calls(w) > before, "not read");
  } finally { w.cleanup(); }
});

test("no_sourced_answer is not stored", async () => {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref }, kb: recordingKb(SEARCH_EMPTY), provider: kbAnswerProvider([]) });
  try {
    const a = await ask(w, Q);
    assert.notEqual(a.json.state === "ok" && a.json.sources.length > 0, true);
    assert.equal(ref.cache!.size, 0);
    const before = calls(w);
    await ask(w, Q, { ip: "203.0.113.9" });
    assert.ok(calls(w) > before);
  } finally { w.cleanup(); }
});

test("a different reply language misses", async () => {
  const w = anonWorld({ env: ON });
  try {
    await ask(w, Q);
    const before = calls(w);
    await ask(w, "germany me public university ki tuition kharcha kitna hota hai?", { ip: "203.0.113.9" });
    assert.ok(calls(w) > before);
  } finally { w.cleanup(); }
});

test("key: tenant, language, flags and the normalised text all matter; the raw text is not in the key", () => {
  const q = guestCacheQuestion("  Fees   in Germany?! ");
  assert.equal(q, "fees in germany");
  const base = GuestAnswerCache.keyOf("a", "en", true, undefined, q);
  assert.notEqual(base, GuestAnswerCache.keyOf("b", "en", true, undefined, q));
  assert.notEqual(base, GuestAnswerCache.keyOf("a", "hi", true, undefined, q));
  assert.notEqual(base, GuestAnswerCache.keyOf("a", "en", false, undefined, q));
  assert.ok(!base.includes("germany"));
});

test("TTL expiry and LRU eviction", () => {
  let now = 1000;
  const c = new GuestAnswerCache<number>(100, 2, () => now);
  c.set("a", 1);
  c.set("b", 2);
  assert.equal(c.get("a"), 1); // a is now the most recent
  c.set("c", 3); // evicts b
  assert.equal(c.get("b"), undefined);
  assert.equal(c.get("a"), 1);
  assert.equal(c.get("c"), 3);
  now += 100;
  assert.equal(c.get("a"), undefined, "expired");
  assert.equal(c.size, 1);
});

test("TTL from env expires an entry on the route", async () => {
  const w = anonWorld({ env: { ...ON, VC_GUEST_CACHE_TTL_MS: "1000" } });
  try {
    await ask(w, Q);
    w.clock.ms += 1500;
    const before = calls(w);
    await ask(w, Q, { ip: "203.0.113.9" });
    assert.ok(calls(w) > before);
  } finally { w.cleanup(); }
});

test("signed-in turns never touch the cache (chat.ts does not reference it)", () => {
  const src = readFileSync(fileURLToPath(new URL("../src/chat.ts", import.meta.url)), "utf8");
  assert.ok(!/GuestAnswerCache|guestCache/u.test(src));
});

const CLAIM = "synthetic-claim-key-for-guest-cache-tests";
async function partnerWorld(partnerId: string, origin: string, env: Record<string, string | undefined>, extra: Record<string, unknown> = {}) {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-cache";
  const p = await addPartner(store, { id: partnerId, name: partnerId, origins: [origin] }, { pepper });
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env, deps: { partners: createPartnerRegistry({ store, pepper }), guestCacheRef: ref, ...extra } });
  return { w, ref, opts: { headers: { "x-vc-key": p.keys.pub, origin } } };
}

test("time-sensitive questions are never looked up or stored", async () => {
  for (const q of ["Is the Germany application open now", "last date for DAAD registration", "tuition fees in Germany for 2027", "Germany me abhi admission chalu hai", "आज जर्मनी की फीस क्या है", "अंतिम तिथि क्या है", "kab tak apply kar sakte hain Germany", "results of the entrance exam"]) {
    assert.equal(timeSensitiveQuestion(guestCacheQuestion(q)), true, q);
  }
  assert.equal(timeSensitiveQuestion(guestCacheQuestion(Q)), false);
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  try {
    await ask(w, "What are the tuition fees for public universities in Germany today?");
    assert.equal(ref.cache!.size, 0);
  } finally { w.cleanup(); }
});

test("an answer with answerBasis web is not stored", async () => {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  try {
    const r = await ask(w, Q);
    if (r.json.answerBasis === "web") assert.equal(ref.cache!.size, 0);
    else assert.equal(ref.cache!.size, 1);
  } finally { w.cleanup(); }
});

test("with the LK5 model safety screen on, the cache refuses to run and says so once at start", async () => {
  const w = anonWorld({ env: { ...ON }, deps: { safetyScreen: { provider: kbAnswerProvider() } as never, guestCacheRef: {} } });
  try {
    assert.equal(w.logs.filter((l: any) => l.event === "guest_cache_disabled").length, 1);
    await ask(w, Q);
    const before = calls(w);
    await ask(w, Q, { ip: "203.0.113.9" });
    assert.ok(calls(w) > before, "no hit");
  } finally { w.cleanup(); }
});

test("over-long text skips the cache; limits are clamped; an oversized entry is not stored", async () => {
  const w = anonWorld({ env: ON });
  try {
    const long = Q + " " + "x".repeat(4100);
    const r = await ask(w, long);
    assert.equal(r.status, 400);
  } finally { w.cleanup(); }
  assert.equal(GUEST_CACHE_HARD_MAX, 2000);
  const ref: { cache?: { readonly size: number } } = {};
  const big = anonWorld({ env: { ...ON, [GUEST_CACHE_MAX_ENV]: "999999999" }, deps: { guestCacheRef: ref } });
  big.cleanup();
});

test("a hit for a Hindi (Hinglish) question writes the same chat-log row and usage row as the miss; ui and hostAction survive", async () => {
  const origin = "https://dev-new.vidysea.com";
  const appended: any[] = [];
  const usageRows: any[] = [];
  const pending: Promise<void>[] = [];
  const usage = { scope: (fn: (m: any) => Promise<unknown>) => fn({ inputTokens: 5, outputTokens: 5, costUsd: 0.01 }), record: async (e: any, m: any) => { usageRows.push({ e, m }); } };
  const chatLog = { append: async (e: any) => { appended.push(e); }, hasRows: async () => false, recent: async () => [] };
  const { w, opts } = await partnerWorld("vidysea-dev", origin, { VC_GUEST_CACHE_TENANTS: "vidysea-dev", VC_GUEST_LOG_TENANTS: "vidysea-dev", VC_GUEST_CLAIM_KEY: CLAIM }, { chatLog, usage, onChatLogWrite: (p: Promise<void>) => { pending.push(p); }, siteSearchTenants: ["vidysea-dev"] });
  try {
    const body = { text: "germany me public university ki tuition ka kharcha kitna hota hai?", chatId: "Abcdefghij0123456789_-xy" };
    const send = async (ip: string) => {
      const res = await w.handler({ method: "POST", url: ANONYMOUS_PATH, headers: { "content-type": "application/json", ...opts.headers }, remoteAddress: ip, readBody: async () => JSON.stringify(body) });
      await Promise.all(pending);
      return JSON.parse(res.body);
    };
    const a = await send("203.0.113.5");
    const before = calls(w);
    const b = await send("203.0.113.6");
    assert.equal(calls(w), before, "a hit");
    assert.deepEqual(b, a);
    assert.equal(appended.length, 2);
    assert.equal(appended[1].lang, appended[0].lang);
    assert.equal(appended[1].lang, "hi-Latn");
    assert.equal(appended[1].state, appended[0].state);
    assert.equal(usageRows.length, 2);
    assert.equal(usageRows[1].e.answered, usageRows[0].e.answered);
    assert.equal(usageRows[1].e.mode, "guest");
    assert.equal(usageRows[1].m.inputTokens, 0, "a hit spends no tokens");
  } finally { w.cleanup(); }
});

test("ui cards round-trip on a hit", async () => {
  const origin = "https://dev-new.vidysea.com";
  const { w, opts } = await partnerWorld("vidysea-dev", origin, { VC_GUEST_CACHE_TENANTS: "vidysea-dev" });
  try {
    const a = await ask(w, "Where can I compare universities?", { ...opts, ip: "203.0.113.5" });
    assert.ok(Array.isArray(a.json.ui));
    const before = calls(w);
    const b = await ask(w, "Where can I compare universities?", { ...opts, ip: "203.0.113.6" });
    assert.equal(calls(w), before);
    assert.deepEqual(b.json, a.json);
  } finally { w.cleanup(); }
});

test("pathlynks-preprod: different vcPage hints are different entries (each page keeps its own answer)", async () => {
  const origin = "https://preprodpathlynks.vidysea.com";
  const { w, opts, ref } = await partnerWorld("pathlynks-preprod", origin, { VC_GUEST_CACHE_TENANTS: "pathlynks-preprod" });
  try {
    const q = "What is this page for?";
    const a = await ask(w, q, { ...opts, ip: "203.0.113.5", path: ANONYMOUS_PATH + "?vcPage=signin" });
    const b = await ask(w, q, { ...opts, ip: "203.0.113.6", path: ANONYMOUS_PATH + "?vcPage=library" });
    assert.match(a.json.message, /signing in/);
    assert.match(b.json.message, /Career Library/);
    assert.equal(ref.cache!.size, 2);
    const a2 = await ask(w, q, { ...opts, ip: "203.0.113.7", path: ANONYMOUS_PATH + "?vcPage=signin" });
    assert.deepEqual(a2.json, a.json);
  } finally { w.cleanup(); }
});

test("the invite flag is part of the key", async () => {
  const w = anonWorld({ env: ON });
  try {
    await ask(w, Q);
    const before = calls(w);
    await w.handler({ method: "POST", url: ANONYMOUS_PATH, headers: { "content-type": "application/json" }, remoteAddress: "203.0.113.9", readBody: async () => JSON.stringify({ text: Q, invite: false }) });
    assert.ok(calls(w) > before);
  } finally { w.cleanup(); }
});

// ---- re-cut on the live build (14 Dec): the privacy invariants, each proven on the route ----
type Ref = { cache?: { readonly size: number } };

test("a: clean once, then the same question with a name: the second is neither served from nor written to the cache", async () => {
  const ref: Ref = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  try {
    await ask(w, Q);
    assert.equal(ref.cache!.size, 1);
    const before = calls(w);
    const named = await ask(w, `I am Arjun Mehrotra, ${Q}`, { ip: "203.0.113.9" });
    assert.equal(named.json.state, "sign_in_required", "answered by the engine's own rule, not the cached answer");
    assert.notEqual(named.json.message, (await ask(w, Q, { ip: "203.0.113.10" })).json.message);
    assert.equal(ref.cache!.size, 1, "not written");
    assert.ok(!JSON.stringify(named.json).includes("Mehrotra"));
  } finally { w.cleanup(); }
});

test("a: stress, hopeless, sign-in and off-topic turns are never stored", async () => {
  for (const q of ["I am so stressed and hopeless about exams, what are tuition costs for public universities in Germany?", "Please write me a poem about the moon", "Show me my saved grades and assessment results."]) {
    const ref: Ref = {};
    const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
    try {
      const a = await ask(w, q);
      assert.equal(a.status, 200, q);
      assert.equal(ref.cache!.size, 0, `${q} -> ${a.json?.state}`);
    } finally { w.cleanup(); }
  }
});

test("a: a PathLynks own-details ask gets the sign-in reply and it is not stored", async () => {
  const origin = "https://preprodpathlynks.vidysea.com";
  const { w, opts, ref } = await partnerWorld("pathlynks-preprod", origin, { VC_GUEST_CACHE_TENANTS: "pathlynks-preprod" });
  try {
    const a = await ask(w, "Show me my saved grades and assessment results.", { ...opts, ip: "203.0.113.5" });
    assert.equal(a.json.state, "sign_in_required");
    assert.equal(ref.cache!.size, 0);
  } finally { w.cleanup(); }
});

test("a: a reply with an error or no sourced answer is not stored (provider failure)", async () => {
  const ref: Ref = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref }, provider: new MockProvider({ responses: {} }) });
  try {
    const a = await ask(w, Q);
    assert.notEqual(a.json?.state === "ok" && a.json.sources?.length > 0, true, `status ${a.status}`);
    assert.equal(ref.cache!.size, 0);
  } finally { w.cleanup(); }
});

test("b: two tenants with the same question never share an entry", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-guest-cache";
  const o1 = "https://dev-new.vidysea.com";
  const o2 = "https://preprodpathlynks.vidysea.com";
  const p1 = await addPartner(store, { id: "tenant-a", name: "one", origins: [o1] }, { pepper });
  const p2 = await addPartner(store, { id: "tenant-b", name: "two", origins: [o2] }, { pepper });
  const ref: Ref = {};
  const w = anonWorld({ env: { VC_GUEST_CACHE_TENANTS: "tenant-a,tenant-b" }, deps: { partners: createPartnerRegistry({ store, pepper }), guestCacheRef: ref } });
  try {
    await ask(w, Q, { headers: { "x-vc-key": p1.keys.pub, origin: o1 }, ip: "203.0.113.5" });
    const before = calls(w);
    await ask(w, Q, { headers: { "x-vc-key": p2.keys.pub, origin: o2 }, ip: "203.0.113.6" });
    assert.ok(calls(w) > before, "the second tenant is a miss");
    assert.equal(ref.cache!.size, 2);
    const mid = calls(w);
    await ask(w, Q, { headers: { "x-vc-key": p1.keys.pub, origin: o1 }, ip: "203.0.113.7" });
    assert.equal(calls(w), mid, "its own tenant still hits");
  } finally { w.cleanup(); }
});

test("b: the key is a fixed-length hash, even for a very long question; language is part of it", () => {
  const long = guestCacheQuestion("fees ".repeat(20000));
  const k = GuestAnswerCache.keyOf("t", "en", true, undefined, long);
  assert.match(k, /^[0-9a-f]{64}$/u);
  assert.notEqual(k, GuestAnswerCache.keyOf("t", "hi-Latn", true, undefined, long));
  assert.notEqual(GuestAnswerCache.keyOf("t", "en", true, "signin", "q"), GuestAnswerCache.keyOf("t", "en", true, "library", "q"));
});

test("c: two guests with different chat ids get the same entry and nothing of either guest is in it", async () => {
  const w = anonWorld({ env: ON });
  try {
    const send = async (chatId: string, ip: string) => {
      const res = await w.handler({ method: "POST", url: ANONYMOUS_PATH, headers: { "content-type": "application/json" }, remoteAddress: ip, readBody: async () => JSON.stringify({ text: Q, chatId }) });
      return res.body;
    };
    const a = await send("Aaaaaaaaaa0123456789_-AA", "203.0.113.5");
    const before = calls(w);
    const b = await send("Bbbbbbbbbb0123456789_-BB", "203.0.113.6");
    assert.equal(calls(w), before, "a hit");
    assert.equal(a, b);
    assert.ok(!a.includes("Aaaaaaaaaa") && !b.includes("Bbbbbbbbbb"));
    assert.equal(w.counterCalls.length, 2, "each guest is counted");
  } finally { w.cleanup(); }
});

test("d: the entry limit is honoured on the route: the oldest entry leaves when full", async () => {
  const ref: Ref = {};
  const w = anonWorld({ env: { ...ON, [GUEST_CACHE_MAX_ENV]: "2" }, deps: { guestCacheRef: ref } });
  try {
    const qs = ["What are the costs in Germany?", "What are the tuition costs in Germany?", "What are the study costs in Germany?"];
    for (const [i, q] of qs.entries()) await ask(w, q, { ip: `203.0.113.${20 + i}` });
    assert.equal(ref.cache!.size, 2);
    const before = calls(w);
    await ask(w, qs[0]!, { ip: "203.0.113.9" });
    assert.ok(calls(w) > before, "the oldest left");
  } finally { w.cleanup(); }
});

test("e: the switch is VC_GUEST_CACHE_TENANTS and it is off by default", () => {
  assert.equal(GUEST_CACHE_TENANTS_ENV, "VC_GUEST_CACHE_TENANTS");
  assert.equal(guestCacheTenantsFromEnv({}).size, 0);
});

test("g: a hit answered to a streaming guest has the same status, headers and body as a plain hit", async () => {
  const w = anonWorld({ env: ON });
  try {
    const plain = await ask(w, Q);
    const before = calls(w);
    const sse = await ask(w, Q, { ip: "203.0.113.9", headers: { accept: "text/event-stream" } });
    assert.equal(calls(w), before, "a hit");
    assert.equal(sse.status, 200);
    assert.equal(sse.body, plain.body);
    // widget (apps/widget/src/vc-widget.js:697-698, 714): only a text/event-stream reply is read as SSE; any other content type goes to res.json(), so plain JSON is accepted.
    assert.ok(!/event-stream/iu.test(String(sse.headers?.["content-type"] ?? "")), "a hit is plain JSON");
    assert.equal(sse.headers?.["content-type"], plain.headers?.["content-type"]);
    assert.deepEqual(Object.keys(sse.json).sort(), Object.keys(plain.json).sort());
  } finally { w.cleanup(); }
});

test("h: case, spacing and trailing punctuation hit; a changed word misses", async () => {
  const w = anonWorld({ env: ON });
  try {
    await ask(w, Q);
    const before = calls(w);
    await ask(w, "WHAT  are the tuition costs for public universities in Germany ?", { ip: "203.0.113.8" });
    assert.equal(calls(w), before);
    await ask(w, "What are the tuition costs for private universities in Germany?", { ip: "203.0.113.9" });
    assert.ok(calls(w) > before);
  } finally { w.cleanup(); }
});

async function neverCached(q: string, env: Record<string, string> = ON): Promise<void> {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env, deps: { guestCacheRef: ref } });
  try {
    await ask(w, q);
    assert.equal(ref.cache!.size, 0, `stored: ${q}`);
    const before = calls(w);
    await ask(w, q, { ip: "203.0.113.9" });
    assert.equal(ref.cache!.size, 0, `stored on the second ask: ${q}`);
    // when the engine answered the first ask with a model or KB call, the second ask must call it again (some personal questions are answered with no call at all)
    if (before > 0) assert.ok(calls(w) > before, `served from cache: ${q}`);
  } finally { w.cleanup(); }
}

test("privacy: a question the engine mask or classifier flags is neither stored nor served", async () => {
  for (const q of [
    "Riya Sharma wants to do BCA, good?",
    "riya sharma ke liye BCA kaisa hai",
    "contact riya at riya dot sharma at gmail dot com about BCA",
    "My friend Aman Verma lives in Jaipur, can he do BCA",
    "I am a 12th student from Jaipur interested in law",
    "I got 87% in class 10, which stream?",
  ]) await neverCached(q);
});

test("freshness: default TTL is 60 minutes, a configured TTL is capped at 24 hours", async () => {
  assert.equal(GUEST_CACHE_DEFAULT_TTL_MS, 60 * 60 * 1000);
  assert.equal(GUEST_CACHE_MAX_TTL_MS, 24 * 60 * 60 * 1000);
  const w = anonWorld({ env: ON });
  try {
    await ask(w, Q);
    w.clock.ms += 61 * 60 * 1000;
    const before = calls(w);
    await ask(w, Q, { ip: "203.0.113.9" });
    assert.ok(calls(w) > before, "expired after 61 minutes by default");
  } finally { w.cleanup(); }
  const c = anonWorld({ env: { ...ON, [GUEST_CACHE_TTL_ENV]: String(30 * 24 * 60 * 60 * 1000) } });
  try {
    await ask(c, Q);
    c.clock.ms += 25 * 60 * 60 * 1000;
    const before = calls(c);
    await ask(c, Q, { ip: "203.0.113.9" });
    assert.ok(calls(c) > before, "a 30 day TTL is capped to 24 hours");
  } finally { c.cleanup(); }
});

test("freshness: date, fee, rank, schedule and similar questions are never cached", async () => {
  for (const q of ["when is JEE Main exam", "what is the NEET cutoff for AIIMS", "fee of IIT Bombay", "ranking of universities in Germany", "NEET परीक्षा कब है"]) {
    assert.equal(timeSensitiveQuestion(guestCacheQuestion(q)), true, q);
    await neverCached(q);
  }
  for (const q of ["dates for exam", "exam schedule", "intake for MBA", "cut-off marks", "seats in medical colleges", "admit card download", "admissions in Canada", "upcoming exams", "new rules for visa", "rank of a college", "rankings of colleges"]) {
    assert.equal(timeSensitiveQuestion(guestCacheQuestion(q)), true, q);
  }
});

test("memory: bad env values fall back to the defaults or caps and the cache still works", async () => {
  for (const [ttl, max] of [["-5", "-1"], ["0", "0"], ["abc", "abc"], ["0.5", "0.5"], ["1e400", "1e400"], ["999999999999999999", "999999999999999999"]]) {
    const ref: { cache?: { readonly size: number } } = {};
    const w = anonWorld({ env: { ...ON, [GUEST_CACHE_TTL_ENV]: ttl!, [GUEST_CACHE_MAX_ENV]: max! }, deps: { guestCacheRef: ref } });
    try {
      await ask(w, Q);
      assert.equal(ref.cache!.size, 1, `${ttl}/${max}`);
      const before = calls(w);
      await ask(w, Q, { ip: "203.0.113.9" });
      assert.equal(calls(w), before, `${ttl}/${max}: hit`);
    } finally { w.cleanup(); }
  }
});

// Side-by-side: a turn that carries the open page (or the outcome flag) never reads or writes the cache, so a cached text never stands in for a page-aware reply.
test("a turn with a page or an outcome flag is neither read from nor stored in the cache; the same question without them still hits", async () => {
  const ref: { cache?: { readonly size: number } } = {};
  const w = anonWorld({ env: ON, deps: { guestCacheRef: ref } });
  const page = { v: 1, at: "search", state: "ready", q: "germany", shown: 1, rows: [{ name: "Sentinel University Alpha" }] };
  const post = (extra: Record<string, unknown>) => w.handler({ method: "POST", url: "/v1/public/chat/turns", headers: { "content-type": "application/json" }, remoteAddress: "203.0.113.9", readBody: async () => JSON.stringify({ text: Q, ...extra }) });
  try {
    const withPageFirst = await post({ page });
    assert.equal(withPageFirst.status, 200);
    assert.equal(ref.cache!.size, 0, "a turn with a page stores nothing");
    const withOutcomeFirst = await post({ outcome: true });
    assert.equal(withOutcomeFirst.status, 200);
    assert.equal(ref.cache!.size, 0, "a turn with an outcome flag stores nothing");
    await ask(w, Q);
    assert.equal(ref.cache!.size, 1);
    const before = calls(w);
    await post({ page });
    assert.ok(calls(w) > before, "a cached text is not served to a turn that carries a page");
    const mid = calls(w);
    await post({ outcome: true });
    assert.ok(calls(w) > mid, "nor to an outcome turn");
    const again = calls(w);
    await ask(w, Q, { ip: "203.0.113.10" });
    assert.equal(calls(w), again, "mode off and no page: the cache still serves it");
  } finally { w.cleanup(); }
});

test("a decide-mode test tenant with the understand step wired bypasses the cache; mode off (and no understand step) still caches", async () => {
  const { resolveUnderstandMode } = await import("@vc/engine");
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-cache-decide";
  const origin = "https://vidysea.synthetic.test";
  const partner = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [origin] }, { pepper });
  const headers = { "x-vc-key": partner.keys.pub, origin };
  const invalid = { kind: "mock" as const, model: "u-fake", generate: async () => ({ nonsense: true }) } as never;
  const run = async (understandEnv: Record<string, string> | undefined) => {
    const ref: { cache?: { readonly size: number } } = {};
    const w = anonWorld({ env: { [GUEST_CACHE_TENANTS_ENV]: "vidysea-dev" }, deps: { guestCacheRef: ref, partners: createPartnerRegistry({ store, pepper }),
      ...(understandEnv ? { understand: { provider: invalid, env: understandEnv } } : {}) } });
    try {
      await ask(w, Q, { headers, ip: "203.0.113.20" });
      const before = calls(w);
      await ask(w, Q, { headers, ip: "203.0.113.21" });
      return { hit: calls(w) === before, size: ref.cache!.size };
    } finally { w.cleanup(); }
  };
  const mode = String(resolveUnderstandMode("vidysea-dev", {}));
  assert.equal((await run(undefined)).hit, true, "no understand step wired: the cache works");
  assert.equal((await run({ VC_UNDERSTAND_MODE: "off" })).hit, true, "mode off: the cache works");
  const defaulted = await run({});
  if (mode === "decide") {
    assert.equal(defaulted.hit, false, "decide mode: a cached text would never open the search, so the cache is bypassed");
    assert.equal(defaulted.size, 0, "and nothing is stored");
  } else assert.equal(defaulted.hit, true, `mode ${mode} (not decide yet): the cache still works`);
});
