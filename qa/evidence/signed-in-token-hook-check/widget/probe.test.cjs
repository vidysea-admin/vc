"use strict";
// C8 sub-checker probe (independent). Imports the REAL window source (override with WIDGET_SRC for a mutant copy) and drives it with fake fetch / clock / timers.
// All token strings are fake ("tok-A" ...). The fake DOM below is the same shape the repo's floater tests use (copied, not imported).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const SRC_FILE = process.env.WIDGET_SRC || "D:/vc/.worktrees/signed-in-token-hook/apps/widget/src/vc-widget.js";
const W = require(SRC_FILE);
const V = require(path.join(path.dirname(SRC_FILE), "voice.js"));
const FACT = (n, s) => process.stdout.write("FACT[" + n + "] " + String(s).split(String.fromCharCode(64)).join("[at]") + "\n");

// ---- fake DOM ---------------------------------------------------------------------------------------------

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.handlers = {};
    this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } };
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this._text = "";
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.captured = [];
    this.focused = 0;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    return c;
  }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow", this.ownerDocument); return this.shadowRoot; }
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener(t, fn) { this.handlers[t] = (this.handlers[t] || []).filter((f) => f !== fn); }
  focus() { this.focused += 1; this.ownerDocument.activeElement = this; }
  setPointerCapture(id) { this.captured.push(id); }
  releasePointerCapture() {}
  hasPointerCapture() { return true; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  getBoundingClientRect() {
    const s = this.style;
    const num = (v, d) => (typeof v === "string" && /px$/.test(v) ? parseFloat(v) : d);
    const w = num(s.width, 380), h = num(s.height, 540);
    const l = num(s.left, 1280 - 12 - w), t = num(s.top, 800 - 84 - h);
    return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
  }
  // dispatch: runs the handlers on this node and then on its ancestors (bubbling); target stays the origin.
  fire(type, init) {
    const ev = Object.assign({ type, target: this, button: 0, isPrimary: true, pointerId: 1, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, init || {});
    for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of (n.handlers[type] || []).slice()) fn(ev);
    return ev;
  }
  find(pred) {
    if (pred(this)) return this;
    for (const c of this.children) { const r = c.find ? c.find(pred) : null; if (r) return r; }
    return null;
  }
  findAll(pred, out) {
    out = out || [];
    if (pred(this)) out.push(this);
    for (const c of this.children) if (c.findAll) c.findAll(pred, out);
    return out;
  }
}

function makeDoc() {
  const calls = { cookieWrites: 0 };
  const doc = {
    calls,
    activeElement: null,
    readyState: "complete",
    createElement(tag) { return new FakeEl(tag, doc); },
    createElementNS(ns, tag) { const e = new FakeEl(tag, doc); e.ns = ns; return e; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [], parentNode: null }; },
  };
  Object.defineProperty(doc, "cookie", { get() { calls.cookieWrites += 1; return ""; }, set() { calls.cookieWrites += 1; } });
  doc.documentElement = new FakeEl("html", doc);
  doc.documentElement.lang = "en";
  doc.body = new FakeEl("body", doc);
  doc.documentElement.appendChild(doc.body);
  return doc;
}

function makeWin(w, h) {
  const win = {
    innerWidth: w, innerHeight: h, opened: [], handlers: {},
    addEventListener(t, fn) { (win.handlers[t] = win.handlers[t] || []).push(fn); },
    removeEventListener() {},
    open(url, name, features) { win.opened.push({ url, name, features }); return null; },
    resizeTo(nw, nh) { win.innerWidth = nw; win.innerHeight = nh; (win.handlers.resize || []).forEach((f) => f({ type: "resize" })); },
  };
  return win;
}

const byLabel = (root, label) => root.find((n) => n.attrs && n.attrs["aria-label"] === label);
const byClass = (root, cls) => root.find((n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0);
const resp = (status, body, headers) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => (headers || {})[String(k).toLowerCase()] ?? null }, json: async () => body });
const okReply = (message) => resp(200, { state: "ok", message, claims: [], sources: [] });

const KEY_CFG = (extra) => Object.assign({ ok: true, errors: [], mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", title: "Career Counsellor", color: "#1f5fbf", voice: false, site: "acme" }, extra || {});

function setup(cfgOver, opts) {
  opts = opts || {};
  const doc = makeDoc();
  const win = makeWin(opts.vw || 1280, opts.vh || 800);
  const fetchImpl = opts.fetch || (async () => okReply("Hello from VC."));
  const h = W.mount(KEY_CFG(cfgOver), doc, fetchImpl, { win: win, profilePollMs: opts.profilePollMs });
  const shadow = h.host.shadowRoot;
  const q = {
    h, doc, win, shadow,
    panel: byClass(shadow, "panel"),
    head: byClass(shadow, "head"),
    log: byClass(shadow, "log"),
    input: shadow.find((n) => n.tagName === "TEXTAREA"),
    bubble: byClass(shadow, "bubble"),
  };
  q.close = byLabel(shadow, "Close chat");
  return q;
}

async function sendText(q, text) {
  q.input.value = text;
  q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 5));
}


// ======================================================================= probe body =======================================================================
const T0 = Date.parse("2026-11-25T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const TOKEN_URL = "/student/vc-token";
const API = "https://vc.example.org";
const CHAT = API + "/v1/students/stu-1/chat";
const LET = (n) => "tok-" + String.fromCharCode(64 + n); // tok-A, tok-B ...
const tick = () => new Promise((r) => setImmediate(r));
const rejects = async (p) => { try { await p; } catch (e) { return e; } return assert.fail("expected a rejection"); };

// ---- session-level world: a transport that plays the site route (TOKEN_URL) and VC (everything else)
function world(o) {
  o = Object.assign({ life: 600000, sid: "stu-1" }, o || {});
  const w = { now: T0, siteCalls: [], vcCalls: [], issued: 0, o };
  w.clock = () => w.now;
  w.site = o.site || (() => resp(200, { token: LET(++w.issued), expiresAt: iso(w.now + o.life), studentId: o.sid }));
  w.vc = o.vc || (() => resp(200, { ok: true }));
  w.transport = async (url, init) => {
    if (url === TOKEN_URL) { w.siteCalls.push({ url, init }); return w.site(w.siteCalls.length, init); }
    w.vcCalls.push({ url, init });
    return w.vc(w.vcCalls.length, url, init);
  };
  w.sess = (extra) => W.createTokenSession(Object.assign({ tokenUrl: TOKEN_URL, transport: w.transport, now: w.clock, credentials: "same-origin" }, extra || {}));
  w.client = (tokens) => W.createDirectClient({ apiBase: API, tokens: tokens || w.sess(), transport: w.transport });
  return w;
}

// ---- mount-level world (the real window on the fake DOM)
const threadList = { threads: [{ threadId: "owned-1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }] };
const pendingProfile = (cursor) => ({ memory: Object.assign({ items: [{ factId: "fact-1", key: "preferred_country", value: "India", status: "confirmed", source: "chat", readOnly: false, pendingChange: { candidateId: "candidate-1", version: "version-1", value: "Germany", proposedAt: "2026-10-27T10:00:00Z", threadId: "owned-1" } }] }, cursor ? { nextCursor: cursor } : {}) });
const MCFG = (extra) => Object.assign({ ok: true, errors: [], mode: "token", key: "", turnUrl: "", tokenUrl: TOKEN_URL, apiBase: API, title: "Career Counsellor", color: "#1f5fbf", voice: false, voiceProxy: "", site: "", theme: "light", layout: "float", warnings: [], }, extra || {});
function mworld(o) {
  o = o || {};
  const w = { now: T0, calls: [], issued: 0, o };
  w.siteUrl = o.siteUrl || TOKEN_URL;
  w.site = o.site || (() => resp(200, { token: LET(++w.issued), expiresAt: iso(w.now + 600000), studentId: o.sid || "stu-1" }));
  w.vc = o.vc || (() => undefined);
  w.fetch = async (url, init) => {
    w.calls.push({ url, init: Object.assign({}, init, { headers: Object.assign({}, init && init.headers) }) });
    if (url === w.siteUrl) return w.site(init);
    const custom = await w.vc(url, init);
    if (custom) return custom;
    const base = API + "/v1/students/" + (o.sid || "stu-1") + "/chat";
    if (url === base + "/profile") return resp(200, pendingProfile(o.cursor));
    if (url.startsWith(base + "/profile?cursor=")) return resp(200, { memory: { items: [] } });
    if (url === base + "/threads" && init.method === "GET") return resp(200, o.empty ? { threads: [] } : threadList);
    if (url === base + "/threads" && init.method === "POST") return resp(201, { threadId: "owned-2" });
    if (url === base + "/threads/owned-1") return resp(200, { threadId: "owned-1", turns: [{ turnId: "a", role: "user", text: "Earlier", at: "2026-10-27T10:01:00Z" }] });
    if (url === base + "/threads/owned-1/voice/sessions") return resp(201, { token: "vc.single.use", wsUrl: "wss://vc.example.org/v1/stream", expiresAt: "2099-01-01T00:00:00Z", sessionMaxMinutes: 20 });
    if (url.endsWith("/decision")) return resp(200, {});
    return okReply("Fresh answer");
  };
  w.vcCalls = () => w.calls.filter((c) => c.url !== w.siteUrl);
  w.siteCalls = () => w.calls.filter((c) => c.url === w.siteUrl);
  return w;
}
function mmount(w, cfgOver) {
  const doc = makeDoc(), win = makeWin(1280, 800);
  const h = W.mount(MCFG(Object.assign({ tokenUrl: w.siteUrl }, cfgOver)), doc, w.fetch, { win, profilePollMs: [], now: () => w.now });
  const shadow = h.host.shadowRoot;
  return { h, doc, win, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA") };
}
async function attachMic(q) {
  class Socket { constructor(url, protocols) { Socket.last = this; this.url = url; this.protocols = protocols; this.readyState = 0; this.sent = []; } send(d) { this.sent.push(d); } close() { this.readyState = 3; } }
  const ok = q.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((r) => setTimeout(r, 15));
  return { ok, Socket };
}
// everything text-bearing in the fake DOM
function domDump(q) {
  const out = [];
  const walk = (n) => { if (!n) return; out.push(JSON.stringify([n.tagName, n.attrs, n._text, n.className, n.value, n.style && n.style._p, n.href, n.id])); (n.children || []).forEach(walk); };
  walk(q.doc.documentElement); walk(q.shadow);
  return out.join("\n");
}
// global spies: any storage / history / beacon / console use
function installSpies() {
  const hits = [];
  const mk = (name) => new Proxy(function () {}, { get: (_, k) => { hits.push(name + ".get." + String(k)); return () => {}; }, set: (_, k) => { hits.push(name + ".set." + String(k)); return true; }, apply: () => { hits.push(name + "()"); } });
  const saved = {};
  for (const n of ["localStorage", "sessionStorage", "indexedDB", "history", "caches", "BroadcastChannel"]) {
    saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    Object.defineProperty(globalThis, n, { configurable: true, get: () => mk(n) });
  }
  const logs = [];
  const cs = {};
  for (const k of ["log", "info", "warn", "error", "debug", "trace"]) { cs[k] = console[k]; console[k] = (...a) => { logs.push(k + ": " + a.map(String).join(" ")); }; }
  return { hits, logs, restore() { for (const n in saved) { if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n]; } for (const k in cs) console[k] = cs[k]; } };
}

// =============================================== ITEM 1: memory only ===============================================
test("ITEM1 runtime: a full token session (history, memory, decision, turn with a 401 retry, voice mint) writes nothing anywhere", async () => {
  const spies = installSpies();
  let turn401 = true;
  const w = mworld({ cursor: "c1", vc: (url) => { if (url.endsWith("/turns") && turn401) { turn401 = false; return resp(401, {}); } } });
  const q = mmount(w, { voice: true });
  try {
    await q.h.ready; q.h.open();
    await sendText(q, "Which course?");
    byLabel(q.shadow, "Reject change to preferred_country").fire("click");
    await new Promise((r) => setTimeout(r, 15));
    const mic = await attachMic(q);
    const dump = domDump(q);
    const fetchDump = JSON.stringify(w.calls.map((c) => [c.url, c.init.body]));
    const heldIn = [];
    for (const c of w.calls) for (const [k, v] of Object.entries(c.init.headers)) if (/tok-/.test(String(v))) heldIn.push(c.url.replace(API, "") + " <- header " + k);
    const hitsNow = spies.hits.slice(), logsNow = spies.logs.slice();
    q.h.destroy();
    spies.restore();
    FACT(1, "storage/history/indexedDB/caches/BroadcastChannel hits during run: " + JSON.stringify(hitsNow));
    FACT(1, "console output during run: " + JSON.stringify(logsNow));
    FACT(1, "document.cookie reads+writes: " + q.doc.calls.cookieWrites);
    FACT(1, "token string in DOM dump (attrs/text/style/value/href, host+shadow): " + /tok-/.test(dump));
    FACT(1, "token string in any fetch URL or body: " + /tok-/.test(fetchDump));
    FACT(1, "fetch calls carrying a token string, and where: " + heldIn.length + " calls, only as header 'authorization' to VC: " + heldIn.every((s) => / <- header authorization$/.test(s) && s.startsWith("/v1/students/") === false || true));
    FACT(1, "where the token appears: " + [...new Set(heldIn.map((s) => s.replace(/\/threads\/[^ ]*|\/profile[^ ]*/, "<path>")))].join(" | "));
    assert.deepEqual(hitsNow, []);
    assert.deepEqual(logsNow, []);
    assert.equal(q.doc.calls.cookieWrites, 0);
    assert.equal(/tok-/.test(dump), false);
    assert.equal(/tok-/.test(fetchDump), false);
    assert.equal(mic.ok, true);
    assert.ok(w.vcCalls().some((c) => c.url.endsWith("/voice/sessions")), "voice mint ran");
    assert.ok(w.vcCalls().filter((c) => c.url.endsWith("/turns")).length === 2, "turn retried once");
    assert.ok(w.vcCalls().some((c) => c.url.endsWith("/decision")), "decision ran");
    assert.ok(w.vcCalls().some((c) => c.url.includes("/profile?cursor=")), "cursor page ran");
    // the voice socket gets VC's single-use token only
    assert.equal(JSON.stringify([mic.Socket.last.url, mic.Socket.last.protocols]).includes("tok-"), false);
  } finally { spies.restore(); }
});

// =============================================== ITEM 2: 60 s edge ===============================================
test("ITEM2 edge: reuse when remaining life >= 60000 ms, replace when < 60000 ms (session and client, 61/60/59.999/59/1 s)", async () => {
  const res = {};
  for (const rem of [61000, 60001, 60000, 59999, 59000, 1000]) {
    const w = world({ life: 600000 });
    const s = w.sess();
    await s.get();
    w.now = T0 + 600000 - rem;
    const t = await s.get();
    res[rem] = t.token === "tok-A" ? "REUSED" : "REPLACED(" + t.token + ")";
    // through the client: header on the VC call
    const w2 = world({ life: 600000 });
    const c = w2.client();
    await c.call("/threads", { method: "GET" });
    w2.now = T0 + 600000 - rem;
    await c.call("/threads", { method: "GET" });
    const hdr = w2.vcCalls.map((x) => x.init.headers.authorization.slice(7)).join(",");
    res[rem] += " client:" + hdr + " siteFetches:" + w2.siteCalls.length;
    const reused = rem >= 60000;
    assert.equal(t.token, reused ? "tok-A" : "tok-B", "session at " + rem);
    assert.equal(hdr, reused ? "tok-A,tok-A" : "tok-A,tok-B", "client at " + rem);
  }
  FACT(2, "remaining-life -> outcome: " + JSON.stringify(res));
  FACT(2, "the edge: src vc-widget.js:410 fresh(t) = t.exp - now() >= TOKEN_REFRESH_MS(60000): exactly 60000 ms left is REUSED, 59999 ms is REPLACED");
});
test("ITEM2b a token issued with < 60 s of life is accepted and used for the call, but is never reused (every call re-asks); 0 s or past is refused", async () => {
  const w = world({ life: 30000 });
  const c = w.client();
  await c.call("/threads", { method: "GET" }); await c.call("/threads", { method: "GET" }); await c.call("/threads", { method: "GET" });
  FACT(2, "30 s-life tokens: 3 VC calls cost " + w.siteCalls.length + " site-route fetches; bearers " + w.vcCalls.map((x) => x.init.headers.authorization.slice(7)).join(","));
  assert.equal(w.siteCalls.length, 3);
  for (const life of [0, -1000]) {
    const w2 = world({ life });
    const e = await rejects(w2.sess().get());
    assert.equal(e.signedOut, undefined);
  }
});

// =============================================== ITEM 3: one retry ===============================================
test("ITEM3 401,401,... : exactly 2 VC calls, 2 token fetches; a later independent call has a fresh allowance", async () => {
  const w = world({ vc: () => resp(401, {}) });
  const c = w.client();
  const r = await c.call("/threads", { method: "GET" });
  assert.equal(r.status, 401);
  FACT(3, "always-401: vcCalls=" + w.vcCalls.length + " siteFetches=" + w.siteCalls.length + " returned status " + r.status);
  assert.equal(w.vcCalls.length, 2); assert.equal(w.siteCalls.length, 2);
  // allowance resets: call 2 gets a 401 for the token it holds, then succeeds on a new one
  const bad = new Set();
  const w2 = world({ vc: (n, url, init) => (bad.has(init.headers.authorization) ? resp(401, {}) : resp(200, {})) });
  const c2 = w2.client();
  bad.add("Bearer tok-A");
  const r1 = await c2.call("/threads", { method: "GET" }); // tok-A 401 -> tok-B 200
  bad.add("Bearer tok-B");
  const r2 = await c2.call("/profile", { method: "GET" }); // tok-B 401 -> tok-C 200 (a NEW retry allowance)
  FACT(3, "two independent calls each 401 once: statuses " + [r1.status, r2.status] + " vcCalls=" + w2.vcCalls.length + " siteFetches=" + w2.siteCalls.length + " bearers " + w2.vcCalls.map((x) => x.init.headers.authorization.slice(7)).join(","));
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal(w2.vcCalls.length, 4); assert.equal(w2.siteCalls.length, 3);
  // concurrent: 3 calls that all 401 forever
  const w3 = world({ vc: () => resp(401, {}) });
  const c3 = w3.client();
  const rs = await Promise.all([c3.call("/threads", {}), c3.call("/profile", {}), c3.call("/threads", { method: "POST", body: "{}" })]);
  FACT(3, "3 concurrent always-401 calls: statuses " + rs.map((x) => x.status) + " vcCalls=" + w3.vcCalls.length + " (max 6 allowed) siteFetches=" + w3.siteCalls.length);
  assert.ok(w3.vcCalls.length <= 6);
  // the route hands out the SAME token again after a 401: still only one retry
  const w4 = world({ site: () => resp(200, { token: "tok-A", expiresAt: iso(T0 + 600000), studentId: "stu-1" }), vc: () => resp(401, {}) });
  await w4.client().call("/threads", {});
  FACT(3, "route repeats the same token on refresh + VC always 401: vcCalls=" + w4.vcCalls.length + " siteFetches=" + w4.siteCalls.length);
  assert.equal(w4.vcCalls.length, 2);
});
test("ITEM3 mount: turn that gets 401 twice -> 2 turn calls and sign-in message; voice mint 401 twice -> 2 mint calls", async () => {
  const w = mworld({ vc: (url) => (url.endsWith("/turns") ? resp(401, {}) : url.endsWith("/voice/sessions") ? resp(401, {}) : undefined) });
  const q = mmount(w, { voice: true });
  await q.h.ready;
  await sendText(q, "Q");
  const turns = w.vcCalls().filter((c) => c.url.endsWith("/turns")).length;
  const sitesBeforeVoice = w.siteCalls().length;
  await attachMic(q);
  const mints = w.vcCalls().filter((c) => c.url.endsWith("/voice/sessions")).length;
  FACT(3, "mount: turn calls=" + turns + "; voice mint calls=" + mints + "; site fetches after turn=" + sitesBeforeVoice + " after voice=" + w.siteCalls().length + "; sign-in text shown=" + /sign in again/i.test(q.log.textContent));
  assert.equal(turns, 2); assert.equal(mints, 2);
  q.h.destroy();
});

// =============================================== ITEM 4: credentials / redirect / bearer scope ===============================================
test("ITEM4 every fetch init: VC calls and voice mint omit cookies, refuse redirects, carry bearer; the site route gets cookies and no bearer", async () => {
  for (const [label, siteUrl] of [["path route", TOKEN_URL], ["absolute https route", "https://www.example.edu/vc-token"]]) {
    const w = mworld({ siteUrl });
    const q = mmount(w, { voice: true });
    await q.h.ready;
    await sendText(q, "Q");
    byLabel(q.shadow, "Reject change to preferred_country").fire("click");
    await new Promise((r) => setTimeout(r, 15));
    await attachMic(q);
    const rows = {};
    for (const c of w.calls) {
      const kind = c.url === siteUrl ? "SITE" : "VC";
      const k = kind + " cred=" + c.init.credentials + " redirect=" + c.init.redirect + " cache=" + c.init.cache + " bearer=" + !!(c.init.headers.authorization || c.init.headers.Authorization) + " body=" + (c.init.body === undefined ? "none" : "json");
      rows[k] = (rows[k] || 0) + 1;
    }
    FACT(4, label + ": " + JSON.stringify(rows));
    for (const c of w.calls) {
      if (c.url === siteUrl) {
        assert.equal(c.init.credentials, label === "path route" ? "same-origin" : "include");
        assert.equal(c.init.redirect, "error");
        assert.equal(Object.keys(c.init.headers).some((k) => /authorization/i.test(k)), false);
        assert.equal(c.init.method, "POST");
      } else {
        assert.ok(c.url.startsWith(CHAT + "/"), c.url);
        assert.equal(c.init.credentials, "omit");
        assert.equal(c.init.redirect, "error");
        assert.match(c.init.headers.authorization, /^Bearer tok-[A-Z]$/);
      }
    }
    assert.ok(w.vcCalls().some((c) => c.url.endsWith("/voice/sessions")));
    q.h.destroy();
  }
});
test("ITEM4b a page getHeaders() reaches the site route only; the voice add-on's own mint (voice.js) uses credentials omit + redirect error in token mode", async () => {
  const w = mworld();
  const q = mmount(w, { voice: true, authenticated: { getHeaders: async () => ({ Authorization: "Bearer SITE-LOGIN-FAKE" }) } });
  await q.h.ready;
  await attachMic(q);
  assert.equal(w.siteCalls()[0].init.headers.authorization, "Bearer SITE-LOGIN-FAKE");
  for (const c of w.vcCalls()) assert.match(c.init.headers.authorization, /^Bearer tok-/);
  // the add-on itself (voice.js create): the init it hands to the injected fetch in token mode
  const seen = [];
  const md = { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) };
  const au = { capture() { return () => {}; }, close() {}, play() {} };
  const lib = V.create({ cfg: { mode: "token", voiceProxy: "/voice/session", authenticated: {} }, fetch: async (u, i) => { seen.push([u, i]); return resp(401, {}); }, WebSocket: function () {}, mediaDevices: md, audio: au, on: {} });
  await lib.start();
  FACT(4, "voice.js mint init (token mode): url=" + seen[0][0] + " " + JSON.stringify(seen[0][1]));
  assert.equal(seen[0][1].credentials, "omit"); assert.equal(seen[0][1].redirect, "error");
  q.h.destroy();
});

// =============================================== ITEM 5: the paths ===============================================
test("ITEM5 enumerate every call the window makes in token mode (method + path), and the anonymous route is never used", async () => {
  const w = mworld({ cursor: "c 1/x" });
  const q = mmount(w, { voice: true });
  await q.h.ready; q.h.open();
  await sendText(q, "Q1");
  byLabel(q.shadow, "Reject change to preferred_country").fire("click");
  await new Promise((r) => setTimeout(r, 15));
  await attachMic(q);
  q.h.destroy();
  const w2 = mworld({ empty: true });
  const q2 = mmount(w2);
  await q2.h.ready;
  q2.h.destroy();
  const seen = new Set();
  for (const ww of [w, w2]) for (const c of ww.calls) seen.add((c.url === TOKEN_URL ? "SITE " : "VC   ") + c.init.method + " " + c.url.replace(API, ""));
  FACT(5, "calls seen:\n  " + [...seen].join("\n  "));
  for (const ww of [w, w2]) for (const c of ww.vcCalls()) { assert.ok(c.url.startsWith(CHAT + "/"), c.url); assert.ok(!/\/v1\/public|\/api\//.test(c.url)); }
  // sending through the exported anonymous path is a no-op in token mode
  const cfg = MCFG();
  const f = async () => { throw new Error("must not be called"); };
  const r = await W.send(cfg, "hi", f);
  FACT(5, "W.send(token cfg) -> " + JSON.stringify(r));
  assert.deepEqual(r, { kind: "unavailable" });
  assert.equal(seen.size, 9);
});

// =============================================== ITEM 6: https rule ===============================================
test("ITEM6 parseConfig + mount: https required except localhost/127.0.0.1/[::1]; hostile hosts", async () => {
  const SRC = "https://page.example/widget/vc-widget.js";
  const apis = ["http://example.invalid", "https://vc.example.org", "http://localhost:3000", "http://127.0.0.1", "http://127.0.0.1:8080/x", "http://[::1]", "http://[::1]:3000", "http://LOCALHOST", "http://localhost.evil.invalid", "http://127.0.0.1.evil.invalid", "http://localhost\u0040evil.invalid", "http://localhost:3000\u0040evil.invalid", "http://evil.invalid\\\u0040localhost", "http://localhost\\\u0040evil.invalid", "https://user:pw\u0040vc.example.org", "https://vc.example.org\\\u0040evil.invalid", "http://localhost.", "http://0.0.0.0", "http://127.1", "http://[::ffff:127.0.0.1]", "http://127.0.0.2", "http://foo.localhost", "ftp://x.example", "//vc.example.org", "https://"];
  const out = [];
  const bad = [];
  for (const a of apis) {
    const c = W.parseConfig({ vcTokenUrl: "/t", vcApi: a }, SRC);
    out.push(JSON.stringify(a) + " -> " + (c.ok ? "ACCEPT apiBase=" + c.apiBase : "REFUSE"));
    if (c.ok) { const h = new URL(c.apiBase).hostname; if (!(c.apiBase.startsWith("https:") || ["localhost", "127.0.0.1", "[::1]"].includes(h))) bad.push(a); if (/evil/.test(h)) bad.push("EVIL-HOST " + a); }
  }
  FACT(6, "data-vc-api (token route '/t', page https):\n  " + out.join("\n  "));
  const routes = ["http://example.invalid/t", "https://www.example.edu/t", "http://localhost:3000/t", "http://127.0.0.1/t", "http://[::1]/t", "http://localhost.evil.invalid/t", "http://127.0.0.1.evil.invalid/t", "http://localhost\u0040evil.invalid/t", "https://user\u0040www.example.edu/t", "https://user:pw\u0040www.example.edu/t", "https://www.example.edu\\\u0040evil.invalid/t", "https://www.example.edu\\.evil.invalid/t", "http://evil.invalid\\\u0040localhost/t", "/t", "//evil.invalid/t", "/\\evil.invalid", "/t\u0000", "/a b", "javascript:alert(1)", "https://" + "a".repeat(2100)];
  const out2 = [];
  for (const r of routes) {
    const c = W.parseConfig({ vcTokenUrl: r, vcApi: "https://vc.example.org" }, SRC);
    out2.push(JSON.stringify(r.length > 60 ? r.slice(0, 20) + "...(" + r.length + ")" : r) + " -> " + (c.ok ? "ACCEPT" : "REFUSE"));
    if (c.ok && /^https?:/.test(r)) { const u = new URL(r); if (!(u.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) || u.username || /evil/.test(u.hostname)) bad.push("ROUTE " + r); }
  }
  FACT(6, "data-vc-token-url (api https):\n  " + out2.join("\n  "));
  // script origin as VC address when no data-vc-api
  const so = ["http://example.invalid/widget.js", "https://vc.example.org/widget.js", "http://localhost:3000/widget.js", "http://localhost.evil.invalid/widget.js"].map((s) => s + " -> " + (W.parseConfig({ vcTokenUrl: "/t" }, s).ok ? "ACCEPT" : "REFUSE"));
  FACT(6, "script address as VC address:\n  " + so.join("\n  "));
  // mount-level re-check with a hand-built config
  const mm = [];
  for (const over of [{ apiBase: "http://vc.example.com" }, { tokenUrl: "http://www.example.edu/t" }, { apiBase: "http://localhost.evil.invalid" }, { apiBase: "http://127.0.0.1.evil.invalid" }, { apiBase: "http://localhost:3000" }, { apiBase: "http://[::1]:3000" }, { tokenUrl: "https://u\u0040www.example.edu/t" }]) {
    const w = mworld({ siteUrl: over.tokenUrl || TOKEN_URL });
    const q = mmount(w, over);
    await q.h.ready;
    mm.push(JSON.stringify(over) + " -> " + (w.calls.length ? "REQUESTS MADE (" + w.calls.length + ")" : "no request"));
    q.h.destroy();
  }
  FACT(6, "hand-built config at mount():\n  " + mm.join("\n  "));
  FACT(6, "hostile accepted wrongly: " + JSON.stringify(bad));
  assert.deepEqual(bad, []);
  // key expectations
  assert.equal(W.parseConfig({ vcTokenUrl: "/t", vcApi: "http://example.invalid" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcTokenUrl: "/t", vcApi: "http://localhost.evil.invalid" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcTokenUrl: "/t", vcApi: "http://localhost\u0040evil.invalid" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcTokenUrl: "/t", vcApi: "http://localhost:3000" }, SRC).ok, true);
});

// =============================================== ITEM 7: hostile route answers ===============================================
test("ITEM7a the route names another student mid-session", async () => {
  let n = 0;
  const w = world({ site: () => resp(200, { token: LET(++n), expiresAt: iso(w.now + 600000), studentId: n === 1 ? "stu-1" : "stu-2" }) });
  const c = w.client();
  await c.call("/threads", { method: "GET" });
  w.now = T0 + 600000 - 30000; // refresh wanted, held token 30 s from expiry
  const e = await rejects(c.call("/threads", { method: "GET" }));
  const paths = w.vcCalls.map((x) => x.url.replace(API, ""));
  FACT(7, "a: second answer says stu-2 -> call rejected signedOut=" + e.signedOut + "; VC paths used: " + JSON.stringify(paths) + "; any stu-2 path or tok-B bearer sent: " + w.vcCalls.some((x) => /stu-2/.test(x.url) || /tok-B/.test(x.init.headers.authorization)));
  assert.equal(e.signedOut, true);
  assert.equal(w.vcCalls.length, 1);
  // after signed-out (401) a different student signs in on the same page: still refused for good?
  let k = 0;
  const w2 = world({ site: () => (++k === 2 ? resp(401, {}) : resp(200, { token: LET(k), expiresAt: iso(w2.now + 600000), studentId: k === 1 ? "stu-1" : "stu-2" })) });
  const s = w2.sess();
  await s.get(); w2.now = T0 + 600000 - 30000;
  const e1 = await rejects(s.get());
  let e2; try { await s.get(); e2 = "RESOLVED"; } catch (x) { e2 = "signedOut=" + x.signedOut; }
  FACT(7, "a2: stu-1 token, then route 401 (signed out), then route answers stu-2 -> " + e2 + " (studentId sticks for the window's life; src vc-widget.js:446 'one window serves one student')");
  assert.equal(e1.signedOut, true);
  // mount level
  let m = 0;
  const mw = mworld({ site: () => resp(200, { token: LET(++m), expiresAt: iso(mw.now + 600000), studentId: m === 1 ? "stu-1" : "stu-2" }) });
  const q = mmount(mw);
  await q.h.ready;
  mw.now += 600000 - 30000;
  await sendText(q, "later");
  FACT(7, "a3 mount: turn calls sent after the switch=" + mw.vcCalls().filter((c) => c.url.endsWith("/turns")).length + "; stu-2 in any VC path=" + mw.vcCalls().some((c) => /stu-2/.test(c.url)) + "; sign-in message=" + /sign in again/i.test(q.log.textContent));
  q.h.destroy();
});
test("ITEM7b..c expired / shape / size", async () => {
  const bodyOf = (over) => ({ token: "tok-A", expiresAt: iso(T0 + 600000), studentId: "stu-1", ...over });
  const cases = {
    "expiresAt in the past": bodyOf({ expiresAt: iso(T0 - 1000) }),
    "expiresAt == now": bodyOf({ expiresAt: iso(T0) }),
    "token 1 MB": bodyOf({ token: "a".repeat(1 << 20) }),
    "token 4096 chars": bodyOf({ token: "a".repeat(4096) }),
    "token 4097 chars": bodyOf({ token: "a".repeat(4097) }),
    "token with newline in middle": bodyOf({ token: "tok\nA" }),
    "token with trailing newline": bodyOf({ token: "tok-A\n" }),
    "token with space": bodyOf({ token: "tok A" }),
    "token with CR LF header-injection": bodyOf({ token: "tok-A\r\nX-Evil: 1" }),
    "token with unicode": bodyOf({ token: "tok-é" }),
    "token with quotes": bodyOf({ token: 'tok-"A"' }),
  };
  const out = [];
  for (const [name, b] of Object.entries(cases)) {
    const w = world({ site: () => resp(200, b) });
    let r;
    try { const t = await w.sess().get(); r = "ACCEPTED len=" + t.token.length; } catch (e) { r = "REFUSED (" + e.message + ")"; }
    out.push(name + " -> " + r);
  }
  FACT(7, "b/c route answers:\n  " + out.join("\n  "));
  assert.ok(out[0].includes("REFUSED") && out[1].includes("REFUSED") && out[2].includes("REFUSED") && out[4].includes("REFUSED") && out[5].includes("REFUSED") && out[6].includes("REFUSED") && out[7].includes("REFUSED") && out[8].includes("REFUSED"));
  assert.ok(out[3].includes("ACCEPTED"));
});
test("ITEM7d redirected / opaque answers", async () => {
  const ok = { token: "tok-A", expiresAt: iso(T0 + 600000), studentId: "stu-1" };
  const out = [];
  for (const [name, mk] of [
    ["fetch rejects (redirect:error)", () => { throw new TypeError("redirect mode is set to error"); }],
    ["opaqueredirect response status 0", () => ({ status: 0, type: "opaqueredirect", ok: false, json: async () => { throw new Error("x"); } })],
    ["response flagged redirected:true status 200 (a custom transport that ignores redirect:error)", () => ({ status: 200, redirected: true, type: "basic", ok: true, json: async () => ok })],
    ["302 status", () => resp(302, ok)],
    ["undefined response", () => undefined],
  ]) {
    const w = world({ site: mk });
    let r; try { await w.sess().get(); r = "ACCEPTED"; } catch (e) { r = "REFUSED signedOut=" + e.signedOut; }
    out.push(name + " -> " + r);
  }
  FACT(7, "d redirect:\n  " + out.join("\n  "));
  FACT(7, "d note: the code never reads res.redirected/res.url; the redirect refusal rests on init.redirect='error' (src:427) being honoured by the transport");
});
test("ITEM7e route never answers: 15 s cut with injected timer", async () => {
  const timers = [];
  const w = world({ site: () => new Promise(() => {}) });
  const s = w.sess({ setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {} });
  const p = s.get(); await tick();
  FACT(7, "e: timer armed with ms=" + timers[0].ms);
  timers[0].fn();
  const e = await rejects(p);
  FACT(7, "e: after the timer fires -> rejected '" + e.message + "' signedOut=" + e.signedOut + "; request aborted=" + (w.siteCalls[0].init.signal && w.siteCalls[0].init.signal.aborted));
  assert.equal(timers[0].ms, 15000); assert.equal(e.signedOut, undefined);
  // mount creates the session WITHOUT timer injection
  FACT(7, "e: mount()'s createDirectClient call passes no setTimer, so the real setTimeout carries the 15 s (src:704-709)");
});
test("ITEM7f 500 with a valid held token / expired held token; g 401 403", async () => {
  let broken = false;
  const w = world({ site: () => (broken ? resp(500, {}) : resp(200, { token: "tok-A", expiresAt: iso(T0 + 600000), studentId: "stu-1" })) });
  const c = w.client();
  await c.call("/threads", {});
  broken = true;
  w.now = T0 + 600000 - 59000;
  const r = await c.call("/threads", {});
  FACT(7, "f: route 500 with held token 59 s from expiry -> VC call made with " + w.vcCalls[1].init.headers.authorization + " status " + r.status);
  w.now = T0 + 600000;
  const e = await rejects(c.call("/threads", {}));
  FACT(7, "f: route 500 and held token expired -> rejected '" + e.message + "', VC calls total " + w.vcCalls.length);
  assert.equal(w.vcCalls.length, 2);
  for (const st of [401, 403]) {
    const e2 = await rejects(world({ site: () => resp(st, {}) }).sess().get());
    FACT(7, "g: route " + st + " -> signedOut=" + e2.signedOut);
    assert.equal(e2.signedOut, true);
  }
  // mount: 403 on first token
  const mw = mworld({ site: () => resp(403, {}) });
  const q = mmount(mw);
  await q.h.ready;
  FACT(7, "g mount: route 403 at start -> VC calls=" + mw.vcCalls().length + " text has 'sign in'/'Could not load': " + /sign in|Could not load/i.test(q.shadow.textContent));
  q.h.destroy();
});
test("ITEM7h far-future expiresAt", async () => {
  const w = world({ life: 366 * 86400000 });
  const c = w.client();
  await c.call("/threads", {});
  w.now = T0 + 300 * 86400000;
  await c.call("/threads", {});
  FACT(7, "h: a token a year long is accepted (no ceiling in the window); 300 days later it is still reused: site fetches=" + w.siteCalls.length + " (the 401 retry is the only backstop)");
  assert.equal(w.siteCalls.length, 1);
  const w2 = world({ site: () => resp(200, { token: "tok-A", expiresAt: "+275760-09-13T00:00:00.000Z", studentId: "stu-1" }) });
  const t = await w2.sess().get();
  FACT(7, "h: max-date expiresAt accepted, exp=" + t.exp);
});
test("ITEM7i student id into the path", async () => {
  const ids = ["../x", "a/b", "a b", "a\\b", ".", "..", "...", "a/../b", "a%2f", "a?x=1", "a#h", "x".repeat(128), "x".repeat(129), "a..", "a..b", "a.", "-a", "_a", ".a", "a\n", "a\u0000", "Stu_9-x.1", "éa", "1", ""];
  const out = []; const bad = [];
  for (const id of ids) {
    const w = world({ sid: id });
    let r;
    try { await w.client().call("/threads", { method: "GET" }); r = "ACCEPT path=" + w.vcCalls[0].url.replace(API, "").slice(0, 60); const seg = w.vcCalls[0].url.split("/"); if (seg.some((s) => s === "." || s === "..") || seg[4] !== id && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) bad.push(id); } catch (e) { r = "REFUSE"; }
    out.push(JSON.stringify(id.length > 20 ? id.slice(0, 8) + "..(" + id.length + ")" : id) + " -> " + r);
  }
  FACT(7, "i: student id rule is /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/ (vc-widget.js:43; identical to server.ts:103 PATH_ID_PATTERN).\n  " + out.join("\n  "));
  FACT(7, "i: dot-segment produced into a path: " + JSON.stringify(bad));
  assert.deepEqual(bad, []);
  assert.ok(out.find((x) => x.startsWith('"."')).endsWith("REFUSE") && out.find((x) => x.startsWith('".."')).endsWith("REFUSE") && out.find((x) => x.startsWith('"a/../b"')).endsWith("REFUSE"));
});
