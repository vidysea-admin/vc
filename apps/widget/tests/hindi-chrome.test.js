"use strict";
// 28 Dec 2026 (T-048): with the page or the student writing Hindi, the controls of the chat are Hindi; Hinglish and English keep the English controls. Fake DOM, invented data.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc; this.children = []; this.parentNode = null;
    this.attrs = {}; this.handlers = {}; this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } };
    this.className = ""; this.hidden = false; this.disabled = false; this.value = ""; this.checked = false; this._text = "";
    this.scrollTop = 0; this.scrollHeight = 0;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow", this.ownerDocument); return this.shadowRoot; }
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener() {}
  focus() { if (this.ownerDocument) this.ownerDocument.lastFocus = this; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return true; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.tagName === "#SHADOW" || n.tagName === "HTML"; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 375, height: 540, right: 375, bottom: 540 }; }
  fire(type, init) {
    const ev = Object.assign({ type, target: this, button: 0, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, init || {});
    for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of (n.handlers[type] || []).slice()) fn(ev);
    return ev;
  }
  find(pred) { if (pred(this)) return this; for (const c of this.children) { const r = c.find ? c.find(pred) : null; if (r) return r; } return null; }
  findAll(pred, out) { out = out || []; if (pred(this)) out.push(this); for (const c of this.children) if (c.findAll) c.findAll(pred, out); return out; }
}
function makeDoc() {
  const doc = { activeElement: null, readyState: "complete", createElement(tag) { return new FakeEl(tag, doc); }, createElementNS(ns, tag) { const e = new FakeEl(tag, doc); e.ns = ns; return e; }, createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [], parentNode: null }; } };
  doc.documentElement = new FakeEl("html", doc); doc.documentElement.lang = "en";
  doc.body = new FakeEl("body", doc); doc.documentElement.appendChild(doc.body);
  doc.querySelectorAll = () => [];
  return doc;
}
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const hasCls = (n, cls) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0;
const byClass = (root, cls) => root.find((n) => hasCls(n, cls));
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));

const BASE = "/api/v1/student/ai-counsellor/vc";
function page(o) {
  o = o || {};
  const doc = makeDoc(); if (o.pageLang) doc.documentElement.lang = o.pageLang;
  const store = { getItem: () => null, setItem() {}, removeItem() {} };
  const win = { innerWidth: 375, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} }, sessionStorage: store, localStorage: store,
    location: { origin: "https://dev-new.vidysea.com", pathname: "/", search: "", assign() {} }, CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; } };
  let made = false;
  const fetchImpl = async (u, init) => {
    u = String(u); const m = (init && init.method) || "GET";
    if (u.endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (u.endsWith("/threads")) { if (m === "POST") { made = true; return resp(201, { threadId: "owned-1" }); } return resp(200, { threads: made || o.history ? [{ threadId: "owned-1" }] : [] }); }
    if (o.history && m === "GET" && u.endsWith("/threads/owned-1")) return resp(200, { threadId: "owned-1", turns: o.history.map((t, i) => ({ role: t[0], text: t[1], at: "2026-12-2" + i, status: "done" })) });
    return resp(200, { state: "ok", message: o.reply || "Here is what I found.", claims: [], sources: [] });
  };
  const base = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float" };
  const cfg = o.guest ? Object.assign(base, { mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", site: "acme" }) : Object.assign(base, { mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE, getHeaders: async () => ({ Authorization: "Bearer aaaa.bbbb.cccc" }) }, site: "" });
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  return { h, doc, shadow, input: shadow.find((n) => n.tagName === "TEXTAREA"), send: byClass(shadow, "send") };
}
const labels = (q) => {
  const sh = q.shadow, att = (n, a) => n && n.getAttribute(a);
  return { send: q.send.textContent, placeholder: q.input.placeholder, message: att(q.input, "aria-label"), close: att(byClass(sh, "close"), "aria-label"),
    log: att(byClass(sh, "log"), "aria-label"), typing: att(byClass(sh, "typing"), "aria-label"), chats: att(sh.find((n) => n.getAttribute && n.getAttribute("aria-controls") === "vc-sessions"), "aria-label"),
    memory: att(sh.find((n) => n.getAttribute && n.getAttribute("aria-controls") === "vc-facts"), "aria-label") };
};
const LATIN = /[A-Za-z]/;
async function say(q, text) { q.input.value = text; q.shadow.find((n) => n.tagName === "FORM").fire("submit"); await tick(60); }

test("signed in, page language Hindi: every control label is Hindi", async () => {
  const q = page({ pageLang: "hi" }); q.h.open(); await tick(40);
  const l = labels(q);
  for (const [k, v] of Object.entries(l)) { assert.ok(v, k + " is set"); if (k === "memory") continue; /* "What I remember" is the feature's name in every text */ assert.doesNotMatch(v, LATIN, k + ": " + v); assert.match(v, /[\u0900-\u097f]/, k); }
  q.h.destroy();
});

test("signed in, page language English: the controls stay English", async () => {
  const q = page({}); q.h.open(); await tick(40);
  const l = labels(q);
  assert.equal(l.send, "Send"); assert.equal(l.placeholder, "Type your question"); assert.equal(l.chats, "Past chats"); assert.equal(l.memory, "What I remember"); assert.equal(l.close, "Close chat");
  q.h.destroy();
});

test("the student's language moves the controls: Devanagari to Hindi, Hinglish stays English", async () => {
  const q = page({}); q.h.open(); await tick(40);
  await say(q, "मुझे MBA के बारे में बताइए"); await tick(40);
  assert.equal(labels(q).send, "भेजें");
  await say(q, "mujhe course ke baare mein batao"); await tick(40);
  assert.equal(labels(q).send, "Send", "Hinglish keeps the English controls");
  q.h.destroy();
});

test("the greeting card and the footer follow the page language", async () => {
  const hi = page({ pageLang: "hi" }), en = page({});
  const foot = (q) => byClass(q.shadow, "foot").textContent;
  assert.match(foot(hi), /विद्यार्थी का होता है/);
  assert.match(foot(en), /AI assists\. The student decides\. Not a substitute for a counsellor\./);
  hi.h.destroy(); en.h.destroy();
});

// 28 Dec repair: short Latin lines (ok, thanks, a code, an exam name) do not end Hindi; a real English line does. One rule for guest and signed in.
for (const guest of [false, true]) {
  test((guest ? "guest" : "signed in") + ": Hindi stays after ok, B.Tech, IELTS, thanks; English comes with a real English line, and the footer follows", async () => {
    const q = page({ guest }); q.h.open(); await tick(40);
    const foot = () => byClass(q.shadow, "foot").textContent;
    await say(q, "मुझे इंजीनियरिंग के बारे में बताइए"); await tick(40);
    assert.equal(labels(q).send, "भेजें");
    for (const short of ["ok", "B.Tech", "IELTS", "thanks", "Thank you", "MBA"]) {
      await say(q, short); await tick(40);
      assert.equal(labels(q).send, "भेजें", short);
      assert.match(foot(), /विद्यार्थी का होता है/, short);
    }
    await say(q, "tell me about the fees please"); await tick(40);
    assert.equal(labels(q).send, "Send");
    assert.match(foot(), /AI assists\. The student decides/);
    q.h.destroy();
  });
}

// 29 Dec (S-24): the labels follow the page or the chat that is open now; a new chat does not keep the labels of an older Hindi chat.
test("signed in: a new chat after a Hindi chat goes back to the page language, and an English line there keeps English", async () => {
  const q = page({}); q.h.open(); await tick(40);
  await say(q, "मुझे इंजीनियरिंग के बारे में बताइए"); await tick(40);
  assert.equal(labels(q).send, "भेजें");
  const newChat = q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") && /new chat|नई चैट/i.test(n.getAttribute("aria-label")));
  assert.ok(newChat, "the new chat button exists");
  newChat.fire("click"); await tick(120);
  assert.equal(labels(q).send, "Send", "new chat: page language");
  assert.equal(labels(q).chats, "Past chats");
  assert.equal(newChat.textContent, "New chat");
  await say(q, "tell me about the fees please"); await tick(40);
  assert.equal(labels(q).chats, "Past chats");
  q.h.destroy();
});

test("guest: the language of the last question does not outlive a reload (a new mount starts from the page language)", async () => {
  const a = page({ guest: true }); a.h.open(); await tick(40);
  await say(a, "मुझे इंजीनियरिंग के बारे में बताइए"); await tick(40);
  assert.equal(labels(a).send, "भेजें");
  a.h.destroy();
  const b = page({ guest: true }); b.h.open(); await tick(40);
  assert.equal(labels(b).send, "Send");
  b.h.destroy();
});

test("signed in: a stored Hindi chat opened on an English page, then an English line with a short reply after it, shows English labels", async () => {
  const q = page({ history: [["user", "मुझे इंजीनियरिंग के बारे में बताइए"], ["assistant", "ज़रूर।"]] }); q.h.open(); await tick(150);
  await say(q, "which universities in Germany suit me best"); await tick(40);
  assert.equal(labels(q).chats, "Past chats");
  await say(q, "ok"); await tick(40);
  assert.equal(labels(q).chats, "Past chats", "a short line after an English line keeps English");
  assert.equal(labels(q).send, "Send");
  q.h.destroy();
});

test("signed in: a stored Hindi chat opened on an English page, before anything is typed, keeps the page language for the header", async () => {
  const q = page({ history: [["user", "मुझे इंजीनियरिंग के बारे में बताइए"], ["assistant", "ज़रूर।"]] }); q.h.open(); await tick(150);
  assert.equal(labels(q).chats, "Past chats");
  q.h.destroy();
});
