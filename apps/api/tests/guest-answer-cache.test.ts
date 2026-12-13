/**
 * w13: the guest answer cache (VC_GUEST_CACHE_TENANTS). Outcome tests over the real anonymous handler with counting fake providers. Synthetic data only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MockProvider } from "@vc/providers";
import { GuestAnswerCache, guestCacheQuestion, guestCacheTenantsFromEnv, GUEST_CACHE_TENANTS_ENV } from "../src/anonymous.js";
import { SEARCH_EMPTY, anonWorld, ask, kbAnswerProvider, recordingKb } from "./anonymous-fixtures.js";

const Q = "What are the tuition fees for public universities in Germany?";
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
    const b = await ask(w, "  what are the TUITION fees for public universities in germany ??  ", { ip: "203.0.113.9" });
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
  for (const q of ["My number is 9876543210, what are the tuition fees for public universities in Germany?", "I am Arjun Mehrotra, what are the tuition fees for public universities in Germany?", "I study at Delhi Public School, what are tuition fees in Germany?"]) {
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
    await ask(w, "germany me public university ki tuition fees kitni hoti hai?", { ip: "203.0.113.9" });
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
