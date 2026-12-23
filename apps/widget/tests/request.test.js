"use strict";
// W2/W3: request headers per mode, 401 / 429 handling, reply normalising, link sanitising.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../src/vc-widget.js");

const SRC = "https://vc.example.org/widget/vc-widget.js";
const keyCfg = () => W.parseConfig({ vcKey: "vck_p1_secret" }, SRC);
const proxyCfg = () => W.parseConfig({ vcProxy: "/api/vc" }, SRC);

function fakeFetch(res) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    if (res instanceof Error) throw res;
    return res;
  };
  f.calls = calls;
  return f;
}
function resp(status, body, headers) {
  const h = new Map(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k) => (h.has(k.toLowerCase()) ? h.get(k.toLowerCase()) : null) },
    json: async () => {
      if (body === undefined) throw new Error("no json");
      return body;
    },
  };
}
const okBody = { state: "ok", message: "hi", claims: [], sources: [] };

test("key mode: POST to <api>/v1/public/chat/turns with X-VC-Key and body exactly {text}", async () => {
  const f = fakeFetch(resp(200, okBody));
  await W.send(keyCfg(), "which course?", f);
  assert.equal(f.calls.length, 1);
  const { url, init } = f.calls[0];
  assert.equal(url, "https://vc.example.org/v1/public/chat/turns");
  assert.equal(init.method, "POST");
  assert.equal(init.headers["X-VC-Key"], "vck_p1_secret");
  assert.equal(init.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(init.body), { text: "which course?" });
  assert.equal(init.credentials, "omit", "key mode sends no cookies cross-origin");
});

test("PathLynks page-key mode sends only a public page identifier and replaces stale hints", async () => {
  const cfg = {
    ...keyCfg(),
    key: "vck_pub_pathlynks-preprod_" + "a".repeat(43),
    turnUrl: "https://vc.example.org/v1/public/chat/turns?keep=1&vcPage=signin&vcPage=home",
  };
  const f = fakeFetch(resp(200, okBody));
  for (const [path, hint] of [
    ["/career-library", "library"],
    ["/pathlynks/discover", "discovery"],
    ["/pathlynks", "home"],
    ["", undefined],
    ["/student/profile/private-id", undefined],
    ["/signin?email=synthetic@example.test", undefined],
    ["/pathlynks-other/signin", undefined],
  ]) {
    await W.send(cfg, "What is this page for?", f, undefined, path);
    const { url, init } = f.calls.at(-1);
    const target = new URL(url);
    assert.deepEqual(target.searchParams.getAll("vcPage"), hint ? [hint] : []);
    assert.equal(target.searchParams.get("keep"), "1");
    assert.deepEqual(JSON.parse(init.body), { text: "What is this page for?" });
    assert.doesNotMatch(url, /private-id|synthetic|pathlynks-other/);
  }
  const unrelated = W.buildRequest(keyCfg(), "What is this page for?", "/career-library");
  assert.equal(new URL(unrelated.url).searchParams.has("vcPage"), false);
});

test("proxy mode: POST to the proxy URL with the same body and NO X-VC-Key", async () => {
  const f = fakeFetch(resp(200, okBody));
  await W.send(proxyCfg(), "hello", f);
  const { url, init } = f.calls[0];
  assert.equal(url, "/api/vc");
  assert.deepEqual(JSON.parse(init.body), { text: "hello" });
  for (const k of Object.keys(init.headers)) assert.notEqual(k.toLowerCase(), "x-vc-key");
  assert.equal(init.credentials, "same-origin", "the host session cookie reaches its own backend");
});

test("a proxy config that also carries a key never sends the key", async () => {
  const f = fakeFetch(resp(200, okBody));
  await W.send(W.parseConfig({ vcProxy: "/api/vc", vcKey: "vck_leak" }, SRC), "x", f);
  assert.equal(JSON.stringify(f.calls[0]).includes("vck_leak"), false);
});

test("open mode sends no key header", async () => {
  const f = fakeFetch(resp(200, okBody));
  await W.send(W.parseConfig({}, SRC), "x", f);
  assert.equal(Object.keys(f.calls[0].init.headers).some((k) => k.toLowerCase() === "x-vc-key"), false);
});

test("401 -> unavailable (chat unavailable)", async () => {
  const r = await W.send(keyCfg(), "x", fakeFetch(resp(401, { error: "unauthorized" })));
  assert.equal(r.kind, "unavailable");
  assert.equal(W.UNAVAILABLE_TEXT.toLowerCase().startsWith("chat unavailable"), true);
});

test("429 -> rate with the Retry-After seconds", async () => {
  const r = await W.send(keyCfg(), "x", fakeFetch(resp(429, {}, { "Retry-After": "17" })));
  assert.deepEqual({ kind: r.kind, wait: r.wait }, { kind: "rate", wait: 17 });
});

test("Retry-After parsing: seconds, clamping, HTTP-date, junk and missing", () => {
  assert.equal(W.parseRetryAfter("5"), 5);
  assert.equal(W.parseRetryAfter("0"), 1);
  assert.equal(W.parseRetryAfter("99999"), 300);
  assert.equal(W.parseRetryAfter("-3"), 60);
  assert.equal(W.parseRetryAfter("abc"), 60);
  assert.equal(W.parseRetryAfter(null), 60);
  const now = Date.parse("2026-10-22T10:00:00Z");
  assert.equal(W.parseRetryAfter("Thu, 22 Oct 2026 10:00:30 GMT", now), 30);
  assert.equal(W.parseRetryAfter("Thu, 22 Oct 2026 09:00:00 GMT", now), 1);
});

test("a network failure and a non-JSON 200 are distinct, safe results", async () => {
  assert.equal((await W.send(keyCfg(), "x", fakeFetch(new TypeError("fetch failed")))).kind, "network");
  assert.equal((await W.send(keyCfg(), "x", fakeFetch(resp(200, undefined)))).kind, "error");
});

test("other errors carry the status and the helpline from the body", async () => {
  const r = await W.send(keyCfg(), "x", fakeFetch(resp(500, { error: "boom", helpline: "Tele-MANAS 14416" })));
  assert.equal(r.kind, "error");
  assert.equal(r.status, 500);
  assert.equal(r.helpline, "Tele-MANAS 14416");
  assert.equal((await W.send(keyCfg(), "x", fakeFetch(resp(413, {})))).status, 413);
});

test("a reply is normalised: message, claims, sources; unknown shapes are dropped", async () => {
  const body = {
    state: "ok",
    message: "Pick CS.",
    turnId: "t1",
    claims: [{ text: "Fees are 2 lakh", kind: "number", sourceIds: ["a"], status: "verified" }, { text: "x", status: "unverified" }, 7, null, { nope: 1 }],
    sources: [
      { id: "a", kind: "toc", title: "TOC page" },
      { id: "w", kind: "web", title: "Gov", url: "https://gov.test/p" },
      { id: "j", kind: "web", title: "Bad", url: "javascript:alert(1)" },
      5,
    ],
  };
  const r = await W.send(keyCfg(), "x", fakeFetch(resp(200, body)));
  assert.equal(r.kind, "reply");
  assert.equal(r.state, "ok");
  assert.equal(r.message, "Pick CS.");
  assert.deepEqual(r.claims, [{ text: "Fees are 2 lakh", unverified: false, refs: [0] }, { text: "x", unverified: true, refs: [] }]);
  assert.deepEqual(r.sources, [{ title: "TOC page", href: null }, { title: "Gov", href: "https://gov.test/p" }, { title: "Bad", href: null }]);
  assert.deepEqual(r.profile, [], "an anonymous reply names no profile facts");
});

test("T-068: a reply keeps which sources back each claim, and the profile facts it used", () => {
  const r = W.normalizeReply({
    state: "ok", message: "m",
    claims: [
      { text: "c1", sourceIds: ["w", "a", "w", "nope", 5], status: "verified" },
      { text: "c2", sourceIds: "a" },
      { text: "c3", sourceIds: ["__proto__", "constructor", "dropped"] },
    ],
    sources: [{ id: "dropped", kind: "toc" }, { id: "a", kind: "toc", title: "TOC" }, { id: "w", kind: "web", title: "Gov", url: "https://gov.test/p" }, { id: "a", kind: "toc", title: "Dup id" }],
    profileFactsUsed: [{ key: "grade", value: "12", source: "pathlynks" }, { key: "city", value: "Pune", source: "made-up" }, { key: "board", value: "CBSE", source: "vidysea" }, { key: "k", value: 5 }, { key: "", value: "x" }, null, "x"],
  });
  assert.deepEqual(r.sources.map((s) => s.title), ["TOC", "Gov", "Dup id"], "a source with no title and no address is dropped");
  assert.deepEqual(r.claims.map((c) => c.refs), [[1, 0], [], []], "indexes into the kept sources, in the claim's order, once each; unknown ids and non-lists give none");
  assert.deepEqual(r.profile, [{ key: "grade", value: "12", from: "Pathlynks" }, { key: "city", value: "Pune", from: "" }, { key: "board", value: "CBSE", from: "Vidysea" }], "only key/value strings; an unknown origin is left blank, never echoed");
  assert.deepEqual(W.normalizeReply({ state: "ok", message: "m" }).profile, []);
  assert.equal(W.normalizeReply({ profileFactsUsed: Array.from({ length: 30 }, (_, i) => ({ key: "k" + i, value: "v" })) }).profile.length, 10, "capped");
  const long = W.normalizeReply({ profileFactsUsed: [{ key: "k".repeat(500), value: "v".repeat(5000) }] }).profile[0];
  assert.equal(long.key.length, 128); assert.equal(long.value.length, 200);
});

test("T-068 answer card: a profile value that had to be cut ends with an ellipsis, so it does not read as the whole value", () => {
  const value = (v) => W.normalizeReply({ profileFactsUsed: [{ key: "k", value: v }] }).profile[0].value;
  assert.equal(value("v".repeat(201)), "v".repeat(199) + "…", "cut, marked, and still 200 characters");
  assert.equal(value("v".repeat(200)), "v".repeat(200), "a value that fits is shown whole, with no ellipsis");
  assert.equal(value("v".repeat(198) + "😀tail"), "v".repeat(198) + "…", "a cut never leaves half of a two-unit character");
});

test("an unknown state is treated as ok and a missing message becomes empty text", () => {
  const r = W.normalizeReply({ state: "weird", claims: [], sources: [] });
  assert.equal(r.state, "ok");
  assert.equal(r.message, "");
});

test("sanitizeUrl allows only http and https absolute URLs", () => {
  assert.equal(W.sanitizeUrl("https://a.test/x?q=1"), "https://a.test/x?q=1");
  assert.equal(W.sanitizeUrl("http://a.test/"), "http://a.test/");
  const bad = ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,<script>", "vbscript:x", "file:///etc/passwd", "//evil.test/x", "/relative", "mailto:a@b.c", "blob:https://a.test/1", "", null, undefined, 5, "https://", "java\nscript:alert(1)"];
  for (const b of bad) assert.equal(W.sanitizeUrl(b), null, String(b));
  assert.equal(W.sanitizeUrl("https://a.test/" + "x".repeat(3000)), null, "overlong URLs are dropped");
});

test("the source never uses storage, cookies, eval or HTML injection", () => {
  const raw = fs.readFileSync(path.join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  // Code only: comments may name the banned APIs (to say they are not used).
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
  // D-177: sessionStorage is allowed exactly once (the random guest chat id helper); localStorage and IndexedDB stay banned.
  assert.equal((src.match(/sessionStorage/g) || []).length, 1);
  // D-178: one cookie read for the site login (a Save the student confirms). 23 Dec (Umesh's yes): the switch code, read once and written once, nothing else.
  assert.equal((src.match(/String\(doc\.cookie \|\| ""\)/g) || []).length, 2);
  assert.deepEqual(src.match(/doc\.cookie = [^;]*;/g), ['doc.cookie = "vc_switch=" + value + ";'], "the only cookie ever written");
  assert.match(src, /doc\.cookie = "vc_switch=" \+ value \+ "; domain=\.vidysea\.com; path=\/; max-age=" \+ age \+ "; secure; samesite=lax";/);
  assert.deepEqual(src.match(/switchCookie\([^)]*\)/g), ["switchCookie(value, age)", 'switchCookie("", 0)', "switchCookie(card.code, 300)"], "five minutes, or gone");
  assert.equal((src.match(/doc\.cookie/g) || []).length, 3);
  const banned = [/localStorage/, /indexedDB/, /document\.cookie/, /innerHTML/, /outerHTML/, /insertAdjacentHTML/, /\beval\s*\(/, /new\s+Function/, /document\.write/, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/];
  for (const re of banned) assert.equal(re.test(src), false, String(re));
});

// ---- signed-in direct mode (signed-in-token-hook, C8) ---------------------------------------------------------------
// The site's own route hands out a short-lived token; the window sends it to VC as a bearer header. These tests drive the token session and
// the direct client with fakes: no network, no DOM. The mount-level wiring is in floater.test.js.

const TOKEN_URL = "/student/vc-token";
const API = "https://vc.example.com";
const T0 = Date.parse("2026-11-25T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const secretToken = (n) => "site.token.SECRET" + n;
const tokenBody = (n, life, sid) => ({ token: secretToken(n), expiresAt: iso(T0 + (life === undefined ? 600000 : life)), studentId: sid || "stu-1" });

// A transport that plays the site's token route (calls to TOKEN_URL) and VC (every other call).
function world(opts) {
  const o = Object.assign({ now: T0, life: 600000 }, opts || {});
  const w = { now: o.now, siteCalls: [], vcCalls: [], issued: 0 };
  w.clock = () => w.now;
  w.site = o.site || (() => resp(200, { token: secretToken(++w.issued), expiresAt: iso(w.now + o.life), studentId: o.studentId || "stu-1" }));
  w.vc = o.vc || (() => resp(200, { ok: true }));
  w.transport = async (url, init) => {
    if (url === TOKEN_URL) { w.siteCalls.push({ url, init }); return w.site(w.siteCalls.length, init); }
    w.vcCalls.push({ url, init });
    return w.vc(w.vcCalls.length, url, init);
  };
  w.sess = () => W.createTokenSession({ tokenUrl: TOKEN_URL, transport: w.transport, now: w.clock, credentials: "same-origin" });
  w.client = (tokens) => W.createDirectClient({ apiBase: API, tokens: tokens || w.sess(), transport: w.transport });
  return w;
}
const rejects = async (p) => {
  try { await p; } catch (e) { return e; }
  return assert.fail("expected a rejection");
};

test("token: the site route is asked with POST, the site's cookies (same-origin), no redirect following, and nothing else", async () => {
  const w = world();
  const t = await w.sess().get();
  assert.equal(w.siteCalls.length, 1);
  const { url, init } = w.siteCalls[0];
  assert.equal(url, TOKEN_URL);
  assert.equal(init.method, "POST");
  assert.equal(init.credentials, "same-origin");
  assert.equal(init.redirect, "manual", "a redirect is seen (it means signed out), never followed");
  assert.equal(init.body, undefined);
  assert.equal(Object.keys(init.headers).some((k) => k.toLowerCase() === "authorization"), false, "no bearer goes to the site's route");
  assert.deepEqual({ token: t.token, studentId: t.studentId }, { token: secretToken(1), studentId: "stu-1" });
});

test("token: a token with 60 s or more of life is reused; at 59 s the next call fetches a fresh one first", async () => {
  const w = world();
  const s = w.sess();
  await s.get();
  w.now = T0 + 600000 - 60000; // exactly 60 s left: still fine
  assert.equal((await s.get()).token, secretToken(1));
  assert.equal(w.siteCalls.length, 1);
  w.now = T0 + 600000 - 59000; // 59 s left: refresh before use
  assert.equal((await s.get()).token, secretToken(2));
  assert.equal(w.siteCalls.length, 2);
});

test("token: a VC call made 59 s before expiry refreshes first and carries the NEW token", async () => {
  const w = world();
  const c = w.client();
  await c.call("/threads", { method: "GET" });
  w.now = T0 + 600000 - 59000;
  await c.call("/threads", { method: "GET" });
  assert.equal(w.siteCalls.length, 2);
  assert.deepEqual(w.vcCalls.map((x) => x.init.headers.authorization), ["Bearer " + secretToken(1), "Bearer " + secretToken(2)]);
});

test("token: two calls at once share ONE token request", async () => {
  let release;
  const w = world({ site: () => new Promise((r) => { release = () => r(resp(200, tokenBody(1))); }) });
  const s = w.sess();
  const a = s.get(), b = s.get(), c = s.get();
  await new Promise((r) => setImmediate(r));
  release();
  const got = await Promise.all([a, b, c]);
  assert.equal(w.siteCalls.length, 1);
  assert.deepEqual(got.map((t) => t.token), [secretToken(1), secretToken(1), secretToken(1)]);
});

test("token: a wrong-shaped or non-200 answer from the site's route is refused, nothing is cached, and the next call asks again", async () => {
  const good = tokenBody(1);
  const cases = [
    ["500", () => resp(500, { error: "boom" })],
    ["201", () => resp(201, good)],
    ["not json", () => resp(200, undefined)],
    ["array", () => resp(200, [good])],
    ["null", () => resp(200, null)],
    ["no token", () => resp(200, { expiresAt: good.expiresAt, studentId: "stu-1" })],
    ["empty token", () => resp(200, { ...good, token: "" })],
    ["token not a string", () => resp(200, { ...good, token: 12345 })],
    ["token with a space", () => resp(200, { ...good, token: "a b" })],
    ["token too long", () => resp(200, { ...good, token: "a".repeat(5000) })],
    ["no studentId", () => resp(200, { token: good.token, expiresAt: good.expiresAt })],
    ["studentId with a slash", () => resp(200, { ...good, studentId: "stu/../../x" })],
    ["studentId starting with a dot", () => resp(200, { ...good, studentId: "..x" })],
    ["studentId with a space or a question mark", () => resp(200, { ...good, studentId: "a b?c" })],
    ["studentId too long", () => resp(200, { ...good, studentId: "s".repeat(200) })],
    ["no expiresAt", () => resp(200, { token: good.token, studentId: "stu-1" })],
    ["expiresAt not a date", () => resp(200, { ...good, expiresAt: "soon" })],
    ["expiresAt a number", () => resp(200, { ...good, expiresAt: T0 + 600000 })],
    ["already expired", () => resp(200, { ...good, expiresAt: iso(T0 - 1000) })],
  ];
  for (const [name, answer] of cases) {
    let n = 0;
    const w = world({ site: () => (++n === 1 ? answer() : resp(200, tokenBody(2))) });
    const s = w.sess();
    const err = await rejects(s.get());
    assert.ok(err instanceof Error, name);
    assert.equal(err.signedOut, name === "500" ? undefined : true, name + ": only no answer (5xx) is a plain failure; any other answer that is not a good token means signed out");
    assert.equal((err.message + String(err.stack)).includes("SECRET"), false, name + ": the error never carries the token");
    assert.equal((await s.get()).token, secretToken(2), name + ": the failure was not cached");
    assert.equal(w.siteCalls.length, 2, name);
  }
});

test("token: 401 and 403 from the site's route mean signed out; a network failure or a refused redirect means unavailable", async () => {
  for (const status of [401, 403]) {
    const err = await rejects(world({ site: () => resp(status, { error: "no" }) }).sess().get());
    assert.equal(err.signedOut, true, String(status));
  }
  for (const boom of [new TypeError("fetch failed"), new TypeError("redirect")]) {
    const err = await rejects(world({ site: () => { throw boom; } }).sess().get());
    assert.equal(err.signedOut, undefined);
  }
});

test("token: 404, 410, 419 and a redirect mean signed out; 408, 429, 502 and a status 0 without a redirect are no answer", async () => {
  for (const make of [() => resp(404, {}), () => resp(410, {}), () => resp(419, {}), () => resp(302, {}), () => ({ status: 0, ok: false, type: "opaqueredirect", headers: { get: () => null }, json: async () => ({}) })]) {
    assert.equal((await rejects(world({ site: make }).sess().get())).signedOut, true);
  }
  for (const make of [() => resp(408, {}), () => resp(429, {}), () => resp(502, {}), () => ({ status: 0, ok: false, headers: { get: () => null }, json: async () => ({}) })]) {
    assert.equal((await rejects(world({ site: make }).sess().get())).signedOut, undefined);
  }
});

test("token: the student cannot change inside one window (a refresh that names a different student is refused as signed out)", async () => {
  let n = 0;
  const w = world({ site: () => resp(200, { token: secretToken(++n), expiresAt: iso(w.now + 600000), studentId: n === 1 ? "stu-1" : "stu-2" }) });
  const s = w.sess();
  await s.get();
  w.now = T0 + 600000;
  const err = await rejects(s.get());
  assert.equal(err.signedOut, true);
});

// W2: a hung route must not leave the shared request set for ever.
function timedSession(w, extra) {
  const timers = [], cleared = [];
  const s = W.createTokenSession(Object.assign({
    tokenUrl: TOKEN_URL, transport: w.transport, now: w.clock, credentials: "same-origin",
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: (h) => { cleared.push(h); },
  }, extra || {}));
  return { s, timers, cleared };
}
const tick = () => new Promise((r) => setImmediate(r));

test("token: a site route that never answers is cut after 15 s: unavailable (not signed out), the shared request is cleared, the next call asks again", async () => {
  let n = 0;
  const w = world({ site: () => (++n === 1 ? new Promise(() => {}) : resp(200, tokenBody(2))) });
  const { s, timers } = timedSession(w);
  const a = s.get(), b = s.get(); // both share the one hung request
  await tick();
  assert.equal(w.siteCalls.length, 1);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 15000);
  timers[0].fn(); // 15 s pass
  const [ea, eb] = [await rejects(a), await rejects(b)];
  assert.equal(ea.signedOut, undefined, "a hung route is 'unavailable', never 'signed out'");
  assert.equal(eb.signedOut, undefined);
  assert.equal(w.siteCalls[0].init.signal && w.siteCalls[0].init.signal.aborted, true, "the stuck request itself is aborted");
  assert.equal((await s.get()).token, secretToken(2), "the next call asks the route again");
  assert.equal(w.siteCalls.length, 2);
});

test("token: the 15 s timer is stopped when the route answers, and a hung route never reaches VC", async () => {
  const w = world();
  const { s, timers, cleared } = timedSession(w);
  await s.get();
  assert.equal(timers.length, 1);
  assert.deepEqual(cleared, [1], "the timer is cleared after an answer");
  const hung = world({ site: () => new Promise(() => {}) });
  const t2 = timedSession(hung);
  const c = W.createDirectClient({ apiBase: API, tokens: t2.s, transport: hung.transport });
  const p = c.call("/threads", { method: "GET" });
  await tick();
  t2.timers[0].fn();
  const err = await rejects(p);
  assert.equal(err.signedOut, undefined);
  assert.equal(hung.vcCalls.length, 0, "no VC call is made without a token");
});

// W3: a failed refresh does not drop a token that still works.
test("token: when a refresh fails (500, network, hung) and the held token has not expired, that token is used; signed out or expired still fail", async () => {
  const failures = [
    ["500", () => resp(500, {})],
    ["network", () => { throw new TypeError("fetch failed"); }],
  ];
  for (const [name, fail] of failures) {
    let broken = false;
    const w = world({ site: () => (broken ? fail() : resp(200, tokenBody(1))) });
    const s = w.sess();
    await s.get();
    broken = true;
    w.now = T0 + 600000 - 30000; // 30 s left: the window wants a refresh
    assert.equal((await s.get()).token, secretToken(1), name + ": the held token is used");
    assert.equal(w.siteCalls.length, 2, name + ": the route was asked");
    w.now = T0 + 600000; // no life left
    const err = await rejects(s.get());
    assert.equal(err.signedOut, undefined, name);
  }
  // signed out is never papered over
  let out = false;
  const w = world({ site: () => (out ? resp(401, {}) : resp(200, tokenBody(1))) });
  const s = w.sess();
  await s.get();
  out = true;
  w.now = T0 + 600000 - 30000;
  assert.equal((await rejects(s.get())).signedOut, true);
  out = false;
  assert.equal((await s.get()).token, secretToken(1), "the route answering again after a sign-out gives a token again");
});

test("token: a token VC just refused (401) is never handed back as the answer to a failed refresh, and a closed session gives nothing", async () => {
  let broken = false;
  const w = world({ site: () => (broken ? resp(500, {}) : resp(200, tokenBody(1))) });
  const s = w.sess();
  const held = await s.get();
  broken = true;
  w.now = T0 + 600000 - 30000;
  await rejects(s.get(held.token));
  const w2 = world({ site: () => (broken ? resp(500, {}) : resp(200, tokenBody(1))) });
  broken = false;
  const s2 = w2.sess();
  await s2.get();
  broken = true;
  w2.now = T0 + 600000 - 30000;
  const p = s2.get();
  s2.clear();
  await rejects(p);
  await rejects(s2.get());
});

test("direct: a call at 30 s of life while the site route is down still goes to VC with the held token", async () => {
  let broken = false;
  const w = world({ site: () => (broken ? resp(503, {}) : resp(200, tokenBody(1))) });
  const c = w.client();
  await c.call("/threads", { method: "GET" });
  broken = true;
  w.now = T0 + 600000 - 30000;
  const r = await c.call("/threads", { method: "GET" });
  assert.equal(r.status, 200);
  assert.deepEqual(w.vcCalls.map((x) => x.init.headers.authorization), ["Bearer " + secretToken(1), "Bearer " + secretToken(1)]);
});

test("direct: all seven chat calls and the voice session go to VC's own paths with the bearer header and no cookies", async () => {
  const w = world();
  const c = w.client();
  const calls = [
    ["GET", "/threads", "/v1/students/stu-1/chat/threads"],
    ["GET", "/profile", "/v1/students/stu-1/chat/profile"],
    ["GET", "/profile?cursor=" + encodeURIComponent("a b/c"), "/v1/students/stu-1/chat/profile?cursor=a%20b%2Fc"],
    ["POST", "/profile/facts/" + encodeURIComponent("f-1") + "/decision", "/v1/students/stu-1/chat/profile/facts/f-1/decision"],
    ["GET", "/threads/" + encodeURIComponent("t-1"), "/v1/students/stu-1/chat/threads/t-1"],
    ["POST", "/threads", "/v1/students/stu-1/chat/threads"],
    ["POST", "/threads/" + encodeURIComponent("t-1") + "/turns", "/v1/students/stu-1/chat/threads/t-1/turns"],
    ["POST", c.voicePath("t-1"), "/v1/students/stu-1/chat/threads/t-1/voice/sessions"],
  ];
  for (const [method, p] of calls) await c.call(p, { method, body: method === "POST" ? "{}" : undefined });
  assert.equal(w.vcCalls.length, 8);
  calls.forEach(([method, , want], i) => {
    const { url, init } = w.vcCalls[i];
    assert.equal(url, API + want);
    assert.equal(init.method, method);
    assert.equal(init.headers.authorization, "Bearer " + secretToken(1));
    assert.equal(init.credentials, "omit", "VC never gets the site's cookies");
    assert.equal(init.redirect, "error");
    assert.equal(url.includes("SECRET"), false, "the token is never in an address");
    assert.equal(String(init.body || "").includes("SECRET"), false, "nor in a body");
  });
  assert.equal(w.siteCalls.length, 1, "one token served all of them");
});

test("direct: the student id in the path comes from the token route's answer (VC's own id rule: letters, digits, dot, underscore, hyphen)", async () => {
  const w = world({ studentId: "Stu_9-x.1" });
  await w.client().call("/threads", { method: "GET" });
  assert.equal(w.vcCalls[0].url, API + "/v1/students/Stu_9-x.1/chat/threads");
});

test("direct: a 401 from VC fetches a fresh token and retries that call exactly once", async () => {
  const w = world({ vc: (n) => (n === 1 ? resp(401, { error: "unauthorized" }) : resp(200, { ok: true })) });
  const res = await w.client().call("/threads", { method: "POST", body: "{}" });
  assert.equal(res.status, 200);
  assert.equal(w.siteCalls.length, 2, "the first token and one fresh one");
  assert.equal(w.vcCalls.length, 2);
  assert.equal(w.vcCalls[0].init.headers.authorization, "Bearer " + secretToken(1));
  assert.equal(w.vcCalls[1].init.headers.authorization, "Bearer " + secretToken(2));
  assert.equal(w.vcCalls[1].init.body, "{}", "the retry repeats the same call");
});

test("direct: a second 401 is handed back as the answer: no third call and no third token", async () => {
  const w = world({ vc: () => resp(401, { error: "unauthorized" }) });
  const res = await w.client().call("/threads", { method: "GET" });
  assert.equal(res.status, 401);
  assert.equal(w.vcCalls.length, 2);
  assert.equal(w.siteCalls.length, 2);
});

test("direct: only 401 is retried (400, 403, 404, 409, 429, 500 and 503 are returned at once)", async () => {
  for (const status of [400, 403, 404, 409, 429, 500, 503]) {
    const w = world({ vc: () => resp(status, {}) });
    const res = await w.client().call("/threads", { method: "GET" });
    assert.equal(res.status, status);
    assert.equal(w.vcCalls.length, 1, String(status));
    assert.equal(w.siteCalls.length, 1, String(status));
  }
});

test("direct: two calls that both get a 401 on the same old token share one refresh", async () => {
  const w = world({ vc: (n, url, init) => (init.headers.authorization === "Bearer " + secretToken(1) ? resp(401, {}) : resp(200, {})) });
  const c = w.client();
  const res = await Promise.all([c.call("/threads", { method: "GET" }), c.call("/profile", { method: "GET" })]);
  assert.deepEqual(res.map((r) => r.status), [200, 200]);
  assert.equal(w.siteCalls.length, 2, "one first token, one shared refresh");
  assert.equal(w.vcCalls.length, 4);
});

test("direct: if the site's route fails or says signed out during the retry, the call fails and VC is not called again", async () => {
  for (const [answer, signedOut] of [[() => resp(401, {}), true], [() => resp(500, {}), undefined]]) {
    const w = world({ site: (n) => (n === 1 ? resp(200, tokenBody(1)) : answer()), vc: () => resp(401, {}) });
    const err = await rejects(w.client().call("/threads", { method: "GET" }));
    assert.equal(err.signedOut, signedOut);
    assert.equal(w.vcCalls.length, 1);
  }
});

test("direct: if the token route fails at the start, VC is never called (nothing is sent anonymously)", async () => {
  const w = world({ site: () => resp(500, {}) });
  await rejects(w.client().call("/threads", { method: "GET" }));
  assert.equal(w.vcCalls.length, 0);
});

test("direct: a call cancelled while its token was being fetched is not sent", async () => {
  const ctl = new AbortController();
  const w = world({ site: () => { ctl.abort(); return resp(200, tokenBody(1)); } });
  await rejects(w.client().call("/threads", { method: "GET", signal: ctl.signal }));
  assert.equal(w.vcCalls.length, 0);
});

test("direct: the token never reaches storage, a cookie, the DOM or a log line", async () => {
  const hits = [];
  const store = { getItem() { hits.push("get"); return null; }, setItem() { hits.push("set"); }, removeItem() {} };
  const saved = {};
  const traps = {
    localStorage: { configurable: true, get() { hits.push("localStorage"); return store; } },
    sessionStorage: { configurable: true, get() { hits.push("sessionStorage"); return store; } },
    indexedDB: { configurable: true, get() { hits.push("indexedDB"); return {}; } },
    document: { configurable: true, value: { get cookie() { hits.push("cookie-read"); return ""; }, set cookie(v) { hits.push("cookie-write"); }, createElement() { hits.push("dom"); } } },
  };
  for (const n of Object.keys(traps)) { saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); Object.defineProperty(globalThis, n, traps[n]); }
  const logged = [];
  const savedConsole = {};
  for (const m of ["log", "info", "warn", "error", "debug"]) { savedConsole[m] = console[m]; console[m] = (...a) => logged.push(a.map(String).join(" ")); }
  try {
    const w = world({ vc: (n) => (n === 1 ? resp(401, {}) : resp(200, {})) });
    await w.client().call("/threads", { method: "POST", body: "{}" });
    await rejects(world({ site: () => resp(500, { token: "SECRETLEAK" }) }).client().call("/threads", { method: "GET" }));
  } finally {
    for (const n of Object.keys(saved)) { if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n]; }
    for (const m of Object.keys(savedConsole)) console[m] = savedConsole[m];
  }
  assert.deepEqual(hits, []);
  assert.equal(logged.join("\n").includes("SECRET"), false);
});

test("token mode never sends the anonymous text route (a config in token mode gets no request from send)", async () => {
  const f = fakeFetch(resp(200, okBody));
  const r = await W.send(W.parseConfig({ vcTokenUrl: TOKEN_URL }, SRC), "hello", f);
  assert.equal(f.calls.length, 0);
  assert.equal(r.kind, "unavailable");
});

test("proxy, key and open request shapes are exactly what they were before token mode existed", () => {
  const shape = (cfg) => JSON.stringify(W.buildRequest(cfg, "hi"));
  assert.equal(shape(proxyCfg()), '{"url":"/api/vc","init":{"method":"POST","headers":{"content-type":"application/json"},"body":"{\\"text\\":\\"hi\\"}","credentials":"same-origin"}}');
  assert.equal(shape(keyCfg()), '{"url":"https://vc.example.org/v1/public/chat/turns","init":{"method":"POST","headers":{"content-type":"application/json","X-VC-Key":"vck_p1_secret"},"body":"{\\"text\\":\\"hi\\"}","credentials":"omit"}}');
  assert.equal(shape(W.parseConfig({}, SRC)), '{"url":"https://vc.example.org/v1/public/chat/turns","init":{"method":"POST","headers":{"content-type":"application/json"},"body":"{\\"text\\":\\"hi\\"}","credentials":"omit"}}');
});

// 30 Nov unit 2: the anonymous turn carries invite:false only when the host turned the invitation off.
test("signin invite: the request body has invite:false only when set; otherwise it is exactly {text}", () => {
  const body = (cfg) => JSON.parse(W.buildRequest(cfg, "hi").init.body);
  assert.deepEqual(body(W.parseConfig({ vcKey: "vck_p1_secret", vcSigninInvite: "false" }, SRC)), { text: "hi", invite: false });
  assert.deepEqual(body(W.parseConfig({ vcProxy: "/api/vc", vcSigninInvite: false }, SRC)), { text: "hi", invite: false });
  for (const v of [undefined, "true", "", "x"]) assert.deepEqual(body(W.parseConfig({ vcKey: "vck_p1_secret", vcSigninInvite: v }, SRC)), { text: "hi" }, String(v));
});

test("guest context: buildRequest sends context only when given, at most 3 turns, cut to 500 / 1000 characters", () => {
  const body = (ctx) => JSON.parse(W.buildRequest(keyCfg(), "and fees there?", undefined, ctx).init.body);
  assert.deepEqual(body(undefined), { text: "and fees there?" });
  assert.deepEqual(body([]), { text: "and fees there?" });
  const t = (n) => ({ q: "q" + n, a: "a" + n });
  assert.deepEqual(body([t(1), t(2), t(3), t(4)]).context, [t(2), t(3), t(4)]);
  const big = body([{ q: "x".repeat(900), a: "y".repeat(2000) }]).context[0];
  assert.equal(big.q.length, 500);
  assert.equal(big.a.length, 1000);
  assert.deepEqual(body([{ q: "", a: "x" }, { q: 3, a: "x" }, null]), { text: "and fees there?" });
});

// ---- D-177: the guest chat id (random, no text) in this tab's sessionStorage ------------------------------------------
function tabWin(opts) {
  const store = new Map();
  const writes = [];
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { writes.push([k, v]); store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  return { store, writes, win: Object.assign({ sessionStorage: storage, crypto: require("node:crypto").webcrypto }, opts || {}) };
}

test("D-177 guest chat id: created once with 22+ URL-safe characters under one key, then reused", () => {
  const t = tabWin();
  assert.equal(W.peekGuestChatId(t.win), undefined, "peeking never creates one");
  const id = W.guestChatId(t.win);
  assert.match(id, /^[A-Za-z0-9_-]{22,64}$/);
  assert.equal(W.guestChatId(t.win), id, "the same id on the next call");
  assert.equal(W.peekGuestChatId(t.win), id);
  assert.deepEqual([...t.store.keys()], [W.GUEST_CHAT_KEY]);
  assert.equal(t.writes.length, 1, "written once");
  assert.notEqual(W.guestChatId(tabWin().win), id, "another tab gets another id");
});

test("D-177 guest chat id: every guest request carries it as chatId and nothing else about the visitor", async () => {
  const t = tabWin();
  const f = fakeFetch(resp(200, okBody));
  await W.send(keyCfg(), "which course?", f, undefined, undefined, undefined, W.guestChatId(t.win));
  await W.send(keyCfg(), "and fees?", f, undefined, undefined, undefined, W.guestChatId(t.win));
  const [a, b] = f.calls.map((c) => JSON.parse(c.init.body));
  assert.deepEqual(Object.keys(a).sort(), ["chatId", "text"]);
  assert.equal(a.chatId, b.chatId);
  // no id (storage off) = the body is exactly as before
  await W.send(keyCfg(), "x", f);
  assert.deepEqual(JSON.parse(f.calls[2].init.body), { text: "x" });
  // a value that is not a well-formed id is never sent
  assert.equal("chatId" in JSON.parse(W.buildRequest(keyCfg(), "x", undefined, undefined, "short").init.body), false);
  assert.equal("chatId" in JSON.parse(W.buildRequest(keyCfg(), "x", undefined, undefined, "bad chars here!!!!!!!!").init.body), false);
});

test("D-177 guest chat id: no text ever reaches storage, and the stored value is only the id", async () => {
  const t = tabWin();
  const f = fakeFetch(resp(200, okBody));
  const secretText = "my name is Synthetic Person and my number is 0000000000";
  await W.send(keyCfg(), secretText, f, undefined, undefined, [{ q: secretText, a: "ok" }], W.guestChatId(t.win));
  assert.equal(JSON.stringify([...t.store.entries()]).includes("Synthetic"), false);
  assert.deepEqual(t.writes.map(([k]) => k), [W.GUEST_CHAT_KEY]);
  assert.match(t.writes[0][1], /^[A-Za-z0-9_-]{22,64}$/);
});

test("D-177 guest chat id: storage or crypto that is missing or throws means nothing is stored and nothing is sent", () => {
  assert.equal(W.guestChatId({}), undefined);
  assert.equal(W.guestChatId(undefined), undefined);
  const thrower = { get sessionStorage() { throw new Error("SecurityError"); } };
  assert.equal(W.guestChatId(thrower), undefined);
  assert.equal(W.peekGuestChatId(thrower), undefined);
  assert.doesNotThrow(() => W.dropGuestChatId(thrower));
  const t = tabWin();
  t.win.sessionStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(W.guestChatId(t.win), undefined);
  assert.equal(W.guestChatId(tabWin({ crypto: {} }).win), undefined, "no getRandomValues: no id, never Math.random");
  const t2 = tabWin();
  t2.store.set(W.GUEST_CHAT_KEY, "tampered value with spaces");
  assert.equal(W.peekGuestChatId(t2.win), undefined, "a stored value that is not a well-formed id is ignored");
  assert.match(W.guestChatId(t2.win), /^[A-Za-z0-9_-]{22,64}$/, "and replaced by a fresh one");
});

// 22 Dec 2026 (side by side): what the open page shows goes with a guest question on the two test sites; every other request stays exactly as it was.
test("side by side: buildRequest adds page and outcome only when given, and never a page that is null or too large", () => {
  const page = { v: 1, at: "search", state: "ready", q: "btech in germany", shown: 1, rows: [{ name: "Test University", city: "Berlin, Germany" }] };
  const body = (cfg, extra) => JSON.parse(W.buildRequest(cfg, "hi", undefined, undefined, undefined, extra).init.body);
  for (const cfg of [keyCfg(), proxyCfg()]) {
    assert.deepEqual(body(cfg, { page }), { text: "hi", page });
    assert.deepEqual(body(cfg, { page, outcome: true }), { text: "hi", page, outcome: true });
    for (const none of [undefined, {}, { page: null }, { page: Object.assign({}, page, { q: "x".repeat(4000) }) }]) assert.deepEqual(body(cfg, none), { text: "hi" });
    assert.equal(W.buildRequest(cfg, "hi").init.body, '{"text":"hi"}');
  }
});

test("side by side: send passes the page on, and the page travels in the body only", async () => {
  const f = fakeFetch(resp(200, okBody));
  const page = { v: 1, at: "other", state: "unreadable" };
  await W.send(keyCfg(), "which course?", f, null, undefined, undefined, undefined, undefined, { page });
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { text: "which course?", page });
  assert.ok(!f.calls[0].url.includes("page=") && !JSON.stringify(f.calls[0].init.headers).includes("unreadable"));
});
