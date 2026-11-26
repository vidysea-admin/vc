"use strict";
// VA18 (vc-admin-control, spec S7): the floater. Written first (TDD); runs against src/vc-widget.js via its CommonJS export.
// No jsdom: a small fake DOM (FakeEl) that supports exactly what the widget touches, plus a fake window (size, resize, open).
// Every test names the real scenario that reaches the code (a visitor drags the header, drags the corner, taps Voice, ...).
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require(process.env.VCW);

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

function dump(label, h, doc, fetches) {
  const shadow = h.host.shadowRoot;
  const log = byClass(shadow, "log");
  const input = shadow.find((n) => n.tagName === "TEXTAREA");
  const buttons = shadow.findAll((n) => n.tagName === "BUTTON");
  const send = buttons.find((b) => /^(Send|Retry)$/.test(b.textContent));
  const status = byClass(shadow, "status");
  console.log(label, JSON.stringify({
    log: log.children.map((c) => (c.className + ": " + c.textContent).slice(0, 80)),
    inputDisabled: input.disabled, sendDisabled: send && send.disabled, status: status && status.textContent, fetches: fetches.length,
  }));
}
test("probe: manual mount ignoring cfg.ok, token mode, invalid http token route", async () => {
  const doc = makeDoc(), win = makeWin(1280, 800), fetches = [];
  const cfg = W.parseConfig({ vcTokenUrl: "http://www.example.edu/t", vcApi: "https://vc.example.com" }, "https://vc.example.com/widget/vc-widget.v1.js");
  console.log("cfg.ok", cfg.ok, cfg.mode, cfg.errors);
  cfg.authenticated = { getHeaders: async () => ({ Authorization: "Bearer x" }) };
  const h = W.mount(cfg, doc, async (u, i) => { fetches.push(u); return resp(500, {}); }, { win });
  await new Promise((r) => setTimeout(r, 20));
  const bubble = byClass(h.host.shadowRoot, "bubble"); bubble.fire("click");
  await new Promise((r) => setTimeout(r, 20));
  dump("INVALID-closed->opened", h, doc, fetches);
  const input = h.host.shadowRoot.find((n) => n.tagName === "TEXTAREA");
  input.value = "hello"; input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 20));
  dump("INVALID-after-enter", h, doc, fetches);
});
test("probe: manual mount cfg.ok false, no authenticated at all", async () => {
  const doc = makeDoc(), win = makeWin(1280, 800), fetches = [];
  const cfg = W.parseConfig({ vcTokenUrl: "http://www.example.edu/t", vcApi: "https://vc.example.com" }, "https://vc.example.com/widget/vc-widget.v1.js");
  const h = W.mount(cfg, doc, async (u) => { fetches.push(u); return resp(500, {}); }, { win });
  byClass(h.host.shadowRoot, "bubble").fire("click");
  await new Promise((r) => setTimeout(r, 20));
  dump("INVALID-no-auth", h, doc, fetches);
});
test("probe: valid token mode window; open", async () => {
  const doc = makeDoc(), win = makeWin(1280, 800), fetches = [];
  const cfg = W.parseConfig({ vcTokenUrl: "/student/vc-token", vcApi: "https://vc.example.com" }, "https://vc.example.com/widget/vc-widget.v1.js");
  const exp = new Date(Date.now() + 600000).toISOString();
  const h = W.mount(cfg, doc, async (u, i) => {
    fetches.push([u, i && i.method]);
    if (u === "/student/vc-token") return resp(200, { token: "a.b.c", expiresAt: exp, studentId: "stu-1" });
    if (/\/chat\/threads$/.test(u) && i.method === "GET") return resp(200, { threads: [] });
    if (/\/chat\/threads$/.test(u) && i.method === "POST") return resp(201, { threadId: "t1" });
    return resp(200, { memory: { items: [] } });
  }, { win });
  byClass(h.host.shadowRoot, "bubble").fire("click");
  await h.ready;
  await new Promise((r) => setTimeout(r, 20));
  dump("VALID-open", h, doc, fetches);
});
async function turn(status) {
  const doc = makeDoc(), win = makeWin(1280, 800), fetches = [];
  const cfg = W.parseConfig({ vcTokenUrl: "/student/vc-token", vcApi: "https://vc.example.com" }, "https://vc.example.com/widget/vc-widget.v1.js");
  const exp = new Date(Date.now() + 600000).toISOString();
  const h = W.mount(cfg, doc, async (u, i) => {
    if (u === "/student/vc-token") return resp(200, { token: "a.b.c", expiresAt: exp, studentId: "stu-1" });
    if (/\/chat\/threads$/.test(u) && i.method === "GET") return resp(200, { threads: [] });
    if (/\/chat\/threads$/.test(u) && i.method === "POST") return resp(201, { threadId: "t1" });
    if (/turns$/.test(u)) { if (status === "net") throw new TypeError("Failed to fetch"); return resp(status, { error: "x" }); }
    return resp(200, { memory: { items: [] } });
  }, { win });
  byClass(h.host.shadowRoot, "bubble").fire("click");
  await h.ready; await new Promise((r) => setTimeout(r, 20));
  const input = h.host.shadowRoot.find((n) => n.tagName === "TEXTAREA");
  input.value = "hi"; input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 60));
  const log = byClass(h.host.shadowRoot, "log");
  console.log("TURN", status, JSON.stringify(log.children.map((c) => c.textContent.slice(0, 70))));
}
test("probe: turn outcomes", async () => { await turn(403); await turn("net"); await turn(401); });
