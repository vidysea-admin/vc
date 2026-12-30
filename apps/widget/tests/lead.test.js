"use strict";
// B2-1 step 1 (6 Dec 2026): the guest lead line over server-sent events. Same fake DOM as floater.test.js; runs against src/vc-widget.js.
// No jsdom: a small fake DOM (FakeEl) that supports exactly what the widget touches, plus a fake window (size, resize, open).
// Every test names the real scenario that reaches the code (a visitor drags the header, drags the corner, taps Voice, ...).
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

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
  if (opts.sessionStorage) win.sessionStorage = opts.sessionStorage; // D-177: set before the mount, as a real tab's is
  if (opts.origin) win.location = { origin: opts.origin }; // 1 Dec: the host page origin (page buttons, same-site pop-out)
  if (opts.location) win.location = opts.location; // 5 Dec: a full fake location (origin, pathname, assign) for the site search
  if (opts.history) win.history = opts.history;
  const fetchImpl = opts.fetch || (async () => okReply("Hello from VC."));
  const h = W.mount(KEY_CFG(cfgOver), doc, fetchImpl, { win: win, profilePollMs: opts.profilePollMs, nudgeMs: opts.nudgeMs || [0, 0] });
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

const enc = new TextEncoder();
const sseEvent = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const LEAD = { text: "Working on your answer. Meanwhile, this may help:", tools: [{ label: "Loan & Finance Estimator", url: "https://dev-new.vidysea.com/student/tools/loan_estimator" }, { label: "Cost Calculator", url: "https://dev-new.vidysea.com/student/tools/cost_calculator" }] };
const TURN = { state: "ok", message: "Final answer text.", claims: [], sources: [] };
const sseResponse = (stream) => ({ status: 200, ok: true, headers: { get: (k) => ({ "content-type": "text/event-stream; charset=utf-8" })[String(k).toLowerCase()] ?? null }, body: stream, text: async () => { throw new Error("body is read as a stream"); } });
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));
const links = (q) => q.log.findAll((n) => n.tagName === "A" && /uibtn/.test(n.className));

test("B2-1 widget: the request asks for text/event-stream and JSON", async () => {
  let seen;
  const q = setup({}, { fetch: async (url, init) => { seen = init; return okReply("Plain."); } });
  q.h.open();
  await sendText(q, "Hello");
  assert.equal(seen.headers["Accept"], "text/event-stream, application/json");
});

test("B2-1 widget: a lead shows while the typing card stays, then the turn replaces it", async () => {
  let ctl;
  const stream = new ReadableStream({ start(c) { ctl = c; } });
  const q = setup({}, { fetch: async () => sseResponse(stream) });
  q.h.open();
  await sendText(q, "What is the EMI on an education loan?");
  assert.doesNotMatch(q.log.textContent, /Working on your answer/);
  ctl.enqueue(enc.encode(sseEvent("lead", LEAD)));
  await tick();
  assert.match(q.log.textContent, /Working on your answer\. Meanwhile, this may help:/);
  assert.equal(links(q).length, 2);
  assert.equal(links(q)[0].href, "https://dev-new.vidysea.com/student/tools/loan_estimator");
  const typing = byClass(q.log, "typing");
  assert.equal(typing.hidden, false, "the typing card stays visible beside the lead");
  assert.ok(q.log.children.indexOf(byClass(q.log, "lead")) < q.log.children.indexOf(typing), "the lead sits before the typing card");
  assert.doesNotMatch(q.log.textContent, /Final answer text/);
  ctl.enqueue(enc.encode(sseEvent("turn", TURN)));
  ctl.close();
  await tick();
  assert.match(q.log.textContent, /Final answer text\./);
  assert.doesNotMatch(q.log.textContent, /Working on your answer/, "the lead is gone");
  assert.equal(byClass(q.log, "lead"), null);
  assert.equal(typing.hidden, true);
});

test("B2-1 widget: an event split across chunks is still read, and a whole-text body works too", async () => {
  const raw = sseEvent("lead", LEAD) + sseEvent("turn", TURN);
  let ctl;
  const stream = new ReadableStream({ start(c) { ctl = c; } });
  const q = setup({}, { fetch: async () => sseResponse(stream) });
  q.h.open();
  await sendText(q, "loan emi");
  ctl.enqueue(enc.encode(raw.slice(0, 40)));
  await tick();
  assert.doesNotMatch(q.log.textContent, /Working on your answer/);
  ctl.enqueue(enc.encode(raw.slice(40)));
  ctl.close();
  await tick();
  assert.match(q.log.textContent, /Final answer text\./);
  const q2 = setup({}, { fetch: async () => ({ status: 200, ok: true, headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? "text/event-stream" : null) }, text: async () => raw }) });
  q2.h.open();
  await sendText(q2, "loan emi");
  assert.match(q2.log.textContent, /Final answer text\./);
  assert.doesNotMatch(q2.log.textContent, /Working on your answer/);
});

test("B2-1 widget: an error event removes the lead and behaves as the plain path does for that status", async () => {
  const mk = (status) => new ReadableStream({ start(c) { c.enqueue(enc.encode(sseEvent("lead", LEAD) + sseEvent("error", { status, body: { error: "internal" } }))); c.close(); } });
  const q = setup({}, { fetch: async () => sseResponse(mk(500)) });
  q.h.open();
  await sendText(q, "loan emi");
  assert.doesNotMatch(q.log.textContent, /Working on your answer/);
  assert.match(q.log.textContent, /Something went wrong\. Please try again\./);
  const q2 = setup({}, { fetch: async () => sseResponse(mk(429)) });
  q2.h.open();
  await sendText(q2, "loan emi");
  assert.doesNotMatch(q2.log.textContent, /Working on your answer/);
  assert.match(byClass(q2.shadow, "status").textContent, /Many messages in a short time\. Your message is saved here and goes by itself in \d+ s\./);
  q2.h.destroy();
});

test("B2-1 widget: a plain JSON reply behaves exactly as before and never shows a lead", async () => {
  const q = setup({}, { fetch: async () => okReply("Plain answer.") });
  q.h.open();
  await sendText(q, "Hello");
  assert.match(q.log.textContent, /Plain answer\./);
  assert.equal(byClass(q.log, "lead"), null);
});

test("B2-1 widget: a non-https tool url in a lead is not rendered as a link", async () => {
  const bad = { text: LEAD.text, tools: [{ label: "Plain http", url: "http://dev-new.vidysea.com/x" }, { label: "Script", url: "javascript:alert(1)" }, { label: "Good", url: "https://dev-new.vidysea.com/ok" }] };
  let ctl;
  const stream = new ReadableStream({ start(c) { ctl = c; } });
  const q = setup({}, { fetch: async () => sseResponse(stream) });
  q.h.open();
  await sendText(q, "loan emi");
  ctl.enqueue(enc.encode(sseEvent("lead", bad)));
  await tick();
  const hrefs = links(q).map((n) => n.href);
  assert.deepEqual(hrefs, ["https://dev-new.vidysea.com/ok"]);
  assert.doesNotMatch(q.log.textContent, /Plain http|Script/);
  ctl.enqueue(enc.encode(sseEvent("turn", TURN)));
  ctl.close();
  await tick();
});

test("B2-1 widget: a turn that hangs after its lead still ends when the caller aborts (close, timeout); the read is cancelled", async () => {
  let cancelled = false;
  const stream = new ReadableStream({ start(c) { c.enqueue(enc.encode(sseEvent("lead", LEAD))); }, cancel() { cancelled = true; } });
  const abort = new AbortController();
  const leads = [];
  const p = W.send({ mode: "key", key: "pk_test", turnUrl: "https://vc.example.test/v1/public/chat/turns" }, "loan emi", async () => sseResponse(stream), abort.signal, "/", undefined, undefined, (l) => leads.push(l));
  await tick();
  assert.equal(leads.length, 1, "the lead arrived");
  abort.abort();
  const out = await Promise.race([p, tick(500).then(() => "hung")]);
  assert.notEqual(out, "hung", "the turn ends after the abort");
  assert.equal(out.kind, "network");
  assert.equal(cancelled, true, "the stream read was cancelled");
});

test("B2-1 widget: a stream that ends after its lead with no turn and no error is a failed turn (502), not a reply", async () => {
  const stream = new ReadableStream({ start(c) { c.enqueue(enc.encode(sseEvent("lead", LEAD))); c.close(); } });
  const out = await W.send({ mode: "key", key: "pk_test", turnUrl: "https://vc.example.test/v1/public/chat/turns" }, "loan emi", async () => sseResponse(stream), undefined, "/");
  assert.equal(out.kind, "error");
  assert.equal(out.status, 502);
});

test("B2-1 widget: CRLF line ends and a data field split over two lines are read", async () => {
  const raw = "event: lead\r\ndata: {\"text\":\"Working on your answer.\",\r\ndata: \"tools\":[]}\r\n\r\n" + sseEvent("turn", TURN).replace(/\n/g, "\r\n");
  const leads = [];
  const out = await W.send({ mode: "key", key: "pk_test", turnUrl: "https://vc.example.test/v1/public/chat/turns" }, "loan emi", async () => ({ status: 200, ok: true, headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? "text/event-stream" : null) }, text: async () => raw }), undefined, "/", undefined, undefined, (l) => leads.push(l));
  assert.equal(leads.length, 1);
  assert.equal(leads[0].text, "Working on your answer.");
  assert.equal(out.kind, "reply");
});

// ---- 26 Dec: the same early line in a signed-in window that calls VC itself (token mode) -----------------------------------------
const SIGNED_API = "https://vc.example.org";
const SIGNED_CHAT = SIGNED_API + "/v1/students/stu-1/chat";
const THREADS = { threads: [{ threadId: "own-1", updatedAt: "2026-12-26T10:00:00Z" }, { threadId: "own-2", updatedAt: "2026-12-25T10:00:00Z" }] };
async function signedSetup(turn, cfgOver) {
  const doc = makeDoc(), win = makeWin(1280, 800), calls = [];
  const route = async (url, init) => {
    calls.push({ url, init });
    if (url === "/student/vc-token") return resp(200, { token: "site.tok." + calls.length, expiresAt: new Date(Date.now() + 600000).toISOString(), studentId: "stu-1" });
    if (/\/turns$/.test(url)) return turn(url, init, calls.filter((c) => /\/turns$/.test(c.url)).length);
    if (/\/profile$/.test(url)) return resp(200, { memory: { items: [] } });
    if (/\/threads$/.test(url)) return resp(200, THREADS);
    return resp(200, { threadId: /own-2$/.test(url) ? "own-2" : "own-1", turns: [{ turnId: "a", role: "user", text: /own-2$/.test(url) ? "Second chat" : "First chat", at: "2026-12-26T10:00:00Z" }] });
  };
  const cfg = Object.assign({ ok: true, errors: [], mode: "token", key: "", turnUrl: "", tokenUrl: "/student/vc-token", apiBase: SIGNED_API, title: "Career Counsellor", color: "#1f5fbf",
    voice: false, voiceProxy: "", site: "", theme: "light", layout: "float" }, cfgOver);
  const h = W.mount(cfg, doc, route, { win, profilePollMs: [], freshMs: 0, nudgeMs: [0, 0] });
  await h.ready; h.open();
  const shadow = h.host.shadowRoot;
  return { h, doc, win, shadow, calls, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA"), turns: () => calls.filter((c) => /\/turns$/.test(c.url)) };
}
const openStream = () => { let ctl; const s = new ReadableStream({ start(c) { ctl = c; } }); return { s, put: (n, d) => ctl.enqueue(enc.encode(sseEvent(n, d))), close: () => ctl.close(), fail: () => ctl.error(new Error("cut")) }; };

test("signed-in: only the turn asks for a stream; the line shows with its links, then the answer replaces it", async () => {
  const st = openStream();
  const q = await signedSetup(() => sseResponse(st.s));
  await sendText(q, "What is the EMI on an education loan?");
  for (const c of q.calls.filter((x) => x.url.startsWith(SIGNED_CHAT))) {
    assert.equal(c.init.headers.accept, /\/turns$/.test(c.url) ? "text/event-stream, application/json" : "application/json", c.url);
    assert.equal(c.init.stream, undefined, "the window's own flag never reaches fetch");
  }
  st.put("lead", LEAD); await tick();
  assert.match(byClass(q.log, "lead").textContent, /Working on your answer/);
  assert.equal(links(q).length, 2);
  st.put("turn", TURN); st.close(); await tick();
  assert.match(q.log.textContent, /Final answer text\./);
  assert.equal(byClass(q.log, "lead"), null);
  q.h.destroy();
});

test("signed-in: a plain JSON answer works as before", async () => {
  const q = await signedSetup(() => okReply("Plain answer."));
  await sendText(q, "Hello");
  assert.match(q.log.textContent, /Plain answer\./);
  q.h.destroy();
});

test("signed-in: an error event, a stream with no answer and a cut stream each remove the line, keep the question and send the same turn again", async () => {
  for (const [name, end] of [
    ["error", (st) => { st.put("error", { status: 503, body: { error: "busy" } }); st.close(); }],
    ["no answer", (st) => st.close()],
    ["cut", (st) => st.fail()],
  ]) {
    const st = openStream();
    const q = await signedSetup((u, i, n) => (n === 1 ? sseResponse(st.s) : okReply("Second try answer.")));
    await sendText(q, "Education loan?");
    st.put("lead", LEAD); await tick();
    assert.ok(byClass(q.log, "lead"), name);
    end(st); await tick(40);
    assert.equal(byClass(q.log, "lead"), null, name);
    assert.doesNotMatch(q.log.textContent, /Working on your answer/, name);
    if (q.turns().length === 1) { // no automatic retry: the question is kept for the student
      assert.equal(q.input.value, "Education loan?", name);
      await sendText(q, "Education loan?"); await tick();
    }
    const [one, two] = q.turns().map((c) => JSON.parse(c.init.body).clientTurnId);
    assert.equal(two, one, name + ": VC can replay the turn");
    assert.match(q.log.textContent, /Second try answer\./, name);
    q.h.destroy();
  }
});

test("signed-in: no other chat opens while an answer streams, so the line and the answer stay in their own chat", async () => {
  const st = openStream();
  const q = await signedSetup(() => sseResponse(st.s));
  await sendText(q, "What is the EMI on a loan?");
  st.put("lead", LEAD); await tick();
  assert.equal(await q.h.selectThread("own-2"), false);
  assert.ok(byClass(q.log, "lead"));
  st.put("turn", TURN); st.close(); await tick(40);
  assert.match(q.log.textContent, /First chat[\s\S]*Final answer text/);
  await q.h.selectThread("own-2"); await tick();
  assert.match(q.log.textContent, /Second chat/);
  assert.doesNotMatch(q.log.textContent, /Final answer text|Working on your answer/);
  q.h.destroy();
});

test("signed-in: a window behind the site's own proxy never asks for a stream", async () => {
  const base = "/api/v1/student/ai-counsellor/vc";
  const q = await signedSetup(() => okReply("Proxy answer."), { mode: "proxy", tokenUrl: undefined, apiBase: undefined, turnUrl: base + "/threads", authenticated: { basePath: base, getHeaders: () => ({}) } });
  await sendText(q, "What is the EMI on a loan?"); await tick();
  assert.match(q.log.textContent, /Proxy answer\./);
  assert.ok(q.turns().length === 1 && q.turns()[0].url.startsWith(base), JSON.stringify(q.calls.map((c) => c.url)));
  for (const c of q.calls) { assert.equal(c.init.stream, undefined, c.url); assert.doesNotMatch(JSON.stringify(c.init.headers || {}), /event-stream/, c.url); }
  q.h.destroy();
});

test("signed-in: a sign-out told in the stream is handled as a sign-out, and closing the window mid-stream leaves nothing behind", async () => {
  const st = openStream();
  const q = await signedSetup(() => sseResponse(st.s));
  await sendText(q, "Keep me");
  st.put("lead", LEAD); st.put("error", { status: 401, body: { error: "unauthorized" } }); st.close(); await tick(40);
  assert.equal(byClass(q.log, "lead"), null);
  assert.match(q.log.textContent, /sign in again/i);
  q.h.destroy();
  const open = openStream();
  const g = await signedSetup(() => sseResponse(open.s));
  await sendText(g, "Bye");
  g.h.destroy(); await tick();
  assert.equal(byClass(g.log, "lead"), null);
});

// ---- 28 Dec (stream): the host drops the stream, so the widget says honestly that the answer is still coming ----------------------
test("signed-in (28 Dec): with no stream, the waiting words change once after 1.5 s and the answer still arrives once", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const base = "/api/v1/student/ai-counsellor/vc";
  const q = await signedSetup(async () => { await gate; return okReply("Slow proxy answer."); }, { mode: "proxy", tokenUrl: undefined, apiBase: undefined, turnUrl: base + "/threads", authenticated: { basePath: base, getHeaders: () => ({}) } });
  await sendText(q, "What is the EMI on a loan?");
  const typing = byClass(q.shadow, "tt");
  assert.match(typing.textContent, /Looking for a sourced answer/);
  await tick(1300);
  assert.match(typing.textContent, /Looking for a sourced answer/, "not yet at 1.3 s");
  await tick(400);
  assert.match(typing.textContent, /Still working on your answer/);
  release(); await tick(40);
  assert.match(q.log.textContent, /Slow proxy answer\./);
  assert.equal(q.log.textContent.split("Slow proxy answer.").length - 1, 1);
  assert.equal(typing.textContent, "");
  assert.equal(q.turns().length, 1);
  q.h.destroy();
});

test("signed-in (28 Dec): a fast answer never shows the slow line", async () => {
  const q = await signedSetup(() => okReply("Quick."));
  await sendText(q, "Hello"); await tick(1700);
  assert.doesNotMatch(q.shadow.textContent, /Still working on your answer/);
  q.h.destroy();
});

test("signed-in (28 Dec): a line that arrives after the slow words replaces them, so one status shows; the typing card is silent", async () => {
  const st = openStream();
  const q = await signedSetup(() => sseResponse(st.s));
  await sendText(q, "What is the EMI on an education loan?");
  const typing = byClass(q.shadow, "tt");
  const card = byClass(q.shadow, "typing");
  assert.equal(card.getAttribute("aria-live"), "off");
  await tick(1700);
  // a stream that has sent nothing yet still counts as no line: the slow words show
  assert.match(typing.textContent, /Still working on your answer/);
  st.put("lead", LEAD); await tick();
  assert.equal(typing.textContent, "");
  assert.doesNotMatch(q.log.textContent, /Still working/);
  assert.match(byClass(q.log, "lead").textContent, /Working on your answer/);
  st.put("turn", TURN); st.close(); await tick(40);
  assert.match(q.log.textContent, /Final answer text\./);
  q.h.destroy();
});

test("signed-in (28 Dec): the slow words follow the language of the last typed message", async () => {
  for (const [typed, re] of [["मुझे लोन के बारे में बताओ", /इंतज़ार/], ["mujhe loan ke baare mein batao", /Intezaar/], ["What is a loan?", /Thank you for waiting/]]) {
    let release;
    const gate = new Promise((r) => { release = r; });
    const q = await signedSetup(async () => { await gate; return okReply("Done."); });
    await sendText(q, typed);
    await tick(1700);
    assert.match(byClass(q.shadow, "tt").textContent, re, typed);
    release(); await tick(40);
    q.h.destroy();
  }
});
