"use strict";
// 28 Dec 2026: the student's side of "ask a human counsellor". Fake DOM, fake fetch, invented data. Nothing here is a real person's text.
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

const SITE = "https://dev-new.vidysea.com";
const BASE = "/api/v1/student/ai-counsellor/vc";
const ENTRY = "Ask a human counsellor";
const T = {
  title: "Ask a counsellor to read this", whatIsShared: "A counsellor from this site will read only what is listed below.", notShared: "We do not add your phone number, email or scores.",
  editHint: "Edit a line or remove it. Nothing is sent until you confirm.", removeLabel: "Remove", confirmLabel: "Send to a counsellor", cancelLabel: "Not now",
  partLabels: { question: "Your question", goal: "Your goal", countries: "Countries", course: "Course or field", point_1: "Point 1", point_2: "Point 2", point_3: "Point 3" },
  status: { sent: "Sent. A person will read it.", seen: "A counsellor has opened your request.", replied: "A counsellor has replied.", closed: "This request is closed.", withdrawn: "You took this request back." },
  replyHeading: "The counsellor's reply", helpedAsk: "Did this help?", helpedYes: "Yes, it helped", helpedNo: "No, not really", helpedThanks: "Thank you for telling us.",
  withdrawLabel: "Take my request back", notAvailable: "Not available here.", tooManyOpen: "You already have a request waiting. Here it is.", urgentLabel: "Urgent",
};
const OWNER_A = "a1a1a1a1a1a1a1a1", OWNER_B = "b2b2b2b2b2b2b2b2";
const PARTS = [{ key: "question", value: "Which course suits me?", maxLength: 400 }, { key: "goal", value: "Work in design", maxLength: 200 }];
const THI = Object.assign({}, T, { title: "HI TITLE", confirmLabel: "HI SEND" });
const view = (status, extra) => Object.assign({ requestId: "req-1", status, statusText: T.status[status], parts: PARTS.map((p) => ({ key: p.key, value: p.value })), canWithdraw: status === "sent" || status === "seen", canMarkHelped: false }, extra || {});

// o.signed: "proxy" (the site's own route) or "token" (VC's own address). o.guest: a visitor with no sign-in.
function page(o) {
  o = Object.assign({ signed: "proxy", preview: null, list: null, create: null, withdraw: null, helped: null, studentAfter: null }, o || {});
  const doc = makeDoc(), all = [], stored = [], logs = [];
  if (o.pageLang) doc.documentElement.lang = o.pageLang;
  let tokens = 0, made = false;
  const ownerNow = () => o.owner || OWNER_A;
  const store = { getItem: () => null, setItem: (k, v) => { stored.push([k, v]); }, removeItem() {} };
  const win = { innerWidth: 375, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} }, sessionStorage: store, localStorage: store,
    location: { origin: SITE, pathname: "/", search: "", assign() {} }, CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; } };
  const calls = (re, method) => all.filter((c) => re.test(c.u) && (!method || (c.init && c.init.method) === method));
  const fetchImpl = async (u, init) => {
    u = String(u); all.push({ u, init: init || {} });
    const m = (init && init.method) || "GET";
    if (u === "/student/vc-token") { tokens += 1; return resp(200, { token: "site.tok.A", expiresAt: new Date(Date.now() + 600000).toISOString(), studentId: o.studentAfter && o.switched ? o.studentAfter : "stu-1" }); }
    if (/\/handover\/preview/.test(u)) { const lang = (/lang=([\w-]+)/.exec(u) || [])[1] || "en"; return o.preview ? o.preview(u, init) : resp(200, { enabled: true, owner: ownerNow(), lang, parts: o.parts || PARTS, texts: lang === "hi" ? THI : T }); }
    if (/\/handover\/requests\/[^/]+\/withdraw/.test(u)) return o.withdraw ? o.withdraw(u, init) : resp(200, { request: view("withdrawn") });
    if (/\/handover\/requests\/[^/]+\/helped/.test(u)) return o.helped ? o.helped(u, init) : resp(200, { request: view("replied", { helped: true }), thanks: T.helpedThanks });
    if (/\/handover\/requests/.test(u)) {
      if (m === "POST") { if (JSON.parse(init.body).owner !== ownerNow()) return resp(409, { error: "owner_changed" }); return o.create ? o.create(u, init) : resp(201, { outcome: "created", request: view("sent") }); }
      return o.list ? o.list(u, init) : resp(200, { owner: ownerNow(), requests: [], texts: T });
    }
    if (u.endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (u.endsWith("/threads")) { if (m === "POST") { made = true; return resp(201, { threadId: "owned-1" }); } return resp(200, { threads: made ? [{ threadId: "owned-1" }] : [] }); }
    return resp(200, { state: "ok", message: "Here is what I found.", claims: [], sources: [] });
  };
  const base = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float" };
  const cfg = o.guest ? Object.assign(base, { mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", site: "acme" })
    : o.signed === "proxy" ? Object.assign(base, { mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE, getHeaders: async () => ({ Authorization: "Bearer aaaa.bbbb.cccc" }) }, site: "" })
    : Object.assign(base, { mode: "token", key: "", turnUrl: "", tokenUrl: "/student/vc-token", apiBase: "https://vc.example.org", voiceProxy: "", site: "" });
  const saveLog = console.log; if (o.watchConsole) { console.log = (...a) => logs.push(a.join(" ")); }
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] });
  if (o.watchConsole) console.log = saveLog;
  const shadow = h.host.shadowRoot;
  const q = { o, h, doc, all, shadow, stored, logs, log: byClass(shadow, "log"), calls, status: byClass(shadow, "status") };
  q.entry = () => shadow.find((n) => n.tagName === "BUTTON" && n.textContent === ENTRY && !n.hidden && !(n.parentNode && n.parentNode.hidden));
  q.card = () => byClass(shadow, "hocard");
  q.button = (label) => { const c = q.card(); return c && c.find((n) => n.tagName === "BUTTON" && n.textContent === label); };
  q.open = async () => { h.open(); await tick(40); };
  q.boxes = () => (q.card() ? q.card().findAll((n) => n.tagName === "TEXTAREA") : []);
  q.openCard = async () => { q.entry().fire("click"); await tick(40); };
  return q;
}

test("a guest never sees the entry and no handover call is made", async () => {
  const q = page({ guest: true }); await q.open();
  assert.ok(q.entry() === null);
  assert.equal(q.calls(/handover/).length, 0);
  q.h.destroy();
});

test("a signed-in student on a site with the feature on sees the entry; the preview is asked once per opened panel", async () => {
  const q = page(); await q.open();
  assert.ok(q.entry(), "entry shown");
  assert.equal(q.calls(/handover\/preview/).length, 1);
  assert.ok(/lang=en/.test(q.calls(/handover\/preview/)[0].u));
  assert.ok(q.calls(/handover\/preview/)[0].u.startsWith(BASE + "/handover/preview"));
  q.h.open(); await tick(); q.h.open(); await tick(); // a second open of an open panel is not a new opening
  assert.equal(q.calls(/handover\/preview/).length, 1);
  q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "Close chat").fire("click"); await tick();
  await q.open();
  assert.equal(q.calls(/handover\/preview/).length, 2);
  q.h.destroy();
});

test("in VC's own token mode the call goes to the student's handover address with the bearer token", async () => {
  const q = page({ signed: "token" }); await q.open();
  const c = q.calls(/handover\/preview/)[0];
  assert.ok(c, "preview asked");
  assert.ok(c.u.startsWith("https://vc.example.org/v1/students/stu-1/handover/preview"), c.u);
  assert.ok(!/\/chat\//.test(c.u));
  assert.ok(/^Bearer /.test(c.init.headers.authorization));
  assert.ok(q.entry());
  q.h.destroy();
});

test("the entry stays hidden for 404, for a failed preview and for a malformed answer", async () => {
  const cases = [
    () => resp(404, { error: "not_available", message: "Not available." }),
    () => resp(503, { error: "x" }),
    () => resp(429, { error: "rate_limited" }),
    () => { throw new Error("offline"); },
    () => resp(200, { enabled: true, parts: "no", texts: T }),
    () => resp(200, { enabled: false, parts: [], texts: T }),
    () => resp(200, { enabled: true, parts: PARTS }),
    () => resp(200, { enabled: true, parts: PARTS, texts: T }), // 28 Dec: no owner tag counts as "not here"
    () => resp(200, { enabled: true, owner: "NOT-HEX", parts: PARTS, texts: T }),
  ];
  for (const preview of cases) {
    const q = page({ preview }); await q.open();
    assert.ok(q.entry() === null);
    q.h.destroy();
  }
});

test("the preview never delays the chat", async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const q = page({ preview: async () => { await gate; return resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T }); } });
  q.h.open(); await tick(30);
  assert.ok(q.entry() === null, "nothing shown while waiting");
  const input = q.shadow.find((n) => n.tagName === "TEXTAREA");
  assert.equal(input.disabled, false);
  release(); await tick(30);
  assert.ok(q.entry());
  q.h.destroy();
});

test("choosing the entry shows the card: parts editable, texts from the server, focus on the card, nothing sent", async () => {
  const q = page(); await q.open(); await q.openCard();
  const card = q.card(); assert.ok(card);
  assert.ok(card.textContent.includes(T.whatIsShared));
  assert.ok(card.textContent.includes(T.editHint));
  assert.ok(card.textContent.includes(PARTS[0].value) || q.boxes().some((b) => b.value === PARTS[0].value));
  const boxes = q.boxes();
  assert.deepEqual(boxes.map((b) => b.value), PARTS.map((p) => p.value));
  assert.deepEqual(boxes.map((b) => b.getAttribute("maxlength")), ["400", "200"]);
  assert.ok(boxes.every((b) => b.getAttribute("aria-label") || b.getAttribute("id")), "labelled");
  assert.ok(q.button(T.confirmLabel) && q.button(T.cancelLabel));
  assert.ok(q.doc.lastFocus === card);
  assert.equal(q.calls(/handover\/requests/, "POST").length, 0);
  q.h.destroy();
});

test("cancel removes the card, sends nothing and puts focus back on the entry", async () => {
  const q = page(); await q.open(); const entry = q.entry(); await q.openCard();
  q.button(T.cancelLabel).fire("click"); await tick();
  assert.ok(q.card() === null);
  assert.ok(q.doc.lastFocus === entry);
  assert.equal(q.calls(/handover\/requests/, "POST").length, 0);
  q.h.destroy();
});

test("two fast presses on Send make one request with one valid key and the edited, kept parts", async () => {
  let n = 0; const q = page({ create: async () => { n += 1; await tick(30); return resp(201, { outcome: "created", request: view("sent") }); } });
  await q.open(); await q.openCard();
  q.boxes()[0].value = "Edited question"; q.boxes()[0].fire("input");
  const out = q.card().findAll((x) => x.tagName === "INPUT" && x.getAttribute("type") === "checkbox");
  out[1].checked = true; out[1].fire("change"); // leave the goal out
  const send = q.button(T.confirmLabel); send.fire("click"); send.fire("click"); await tick(100);
  const posts = q.calls(/handover\/requests(\?|$)/, "POST");
  assert.equal(posts.length, 1); assert.equal(n, 1);
  const body = JSON.parse(posts[0].init.body);
  assert.match(body.requestKey, /^[A-Za-z0-9_-]{16,64}$/);
  assert.deepEqual(body.parts, [{ key: "question", value: "Edited question" }]);
  assert.ok(q.card().textContent.includes(T.status.sent), "confirmed state with the status");
  q.h.destroy();
});

test("a failure keeps the typed text and a retry sends the same key", async () => {
  const outcomes = [() => resp(503, { error: "x" }), () => { throw new Error("offline"); }, () => resp(429, { error: "rate_limited" }), () => resp(409, { error: "conflict" }), () => resp(201, { outcome: "created", request: view("sent") })];
  let i = 0; const q = page({ create: () => outcomes[i++]() });
  await q.open(); await q.openCard();
  q.boxes()[1].value = "My own words"; q.boxes()[1].fire("input");
  for (let k = 0; k < 4; k++) {
    q.button(T.confirmLabel).fire("click"); await tick(60);
    assert.ok(q.card(), "card kept");
    assert.equal(q.boxes()[1].value, "My own words");
    const note = byClass(q.card(), "honote");
    assert.ok(note && note.textContent.length > 3 && note.textContent.length < 200, "one plain line");
    assert.ok(q.button(T.confirmLabel) && !q.button(T.confirmLabel).disabled, "can press again");
  }
  q.button(T.confirmLabel).fire("click"); await tick(60);
  const keys = q.calls(/handover\/requests(\?|$)/, "POST").map((c) => JSON.parse(c.init.body).requestKey);
  assert.equal(keys.length, 5); assert.equal(new Set(keys).size, 1);
  assert.ok(q.card().textContent.includes(T.status.sent));
  q.h.destroy();
});

test("a 404 on send hides the entry and the card", async () => {
  const q = page({ create: () => resp(404, { error: "not_available" }) });
  await q.open(); await q.openCard(); q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.ok(q.card() === null); assert.ok(q.entry() === null);
  q.h.destroy();
});

test("the crisis text comes first, exactly as written and as plain text; masked parts are said in one line", async () => {
  const crisis = "If you are in danger call 14416 now.\nYou are not alone <b>please</b>";
  const q = page({ create: () => resp(201, { outcome: "created", request: view("sent", { urgent: true }), crisisMessage: crisis, maskedKeys: ["question"] }) });
  await q.open(); await q.openCard(); q.button(T.confirmLabel).fire("click"); await tick(60);
  const card = q.card();
  const first = card.children[0];
  assert.equal(first.textContent, crisis);
  assert.ok(hasCls(first, "hocrisis"));
  assert.equal(card.findAll((n) => n.tagName === "B").length, 0);
  const mask = byClass(card, "homask");
  assert.ok(mask && mask.textContent.includes(T.partLabels.question));
  assert.equal(card.findAll((n) => n.getAttribute("role") === "alert").length, 0, "no second announcement");
  assert.ok(!q.status.textContent.includes("14416"), "said once, by the log the card sits in");
  assert.equal(q.log.textContent.split("14416").length - 1, 1);
  q.h.destroy();
});

test("already_open shows the open request, not an error", async () => {
  const q = page({ create: () => resp(200, { outcome: "already_open", request: view("seen"), message: T.tooManyOpen }) });
  await q.open(); await q.openCard(); q.button(T.confirmLabel).fire("click"); await tick(60);
  const text = q.card().textContent;
  assert.ok(text.includes(T.tooManyOpen)); assert.ok(text.includes(T.status.seen));
  assert.equal(byClass(q.card(), "honote") && byClass(q.card(), "honote").getAttribute("data-error"), null);
  assert.ok(q.button(T.withdrawLabel), "can withdraw");
  q.h.destroy();
});

test("an open request is read when the entry is opened: reply as text, withdraw and helped work", async () => {
  const reply = "Please check <img src=x onerror=alert(1)> https://example.org/a plan";
  const listed = view("replied", { reply: { text: reply, at: "2026-12-28T10:00:00Z" }, canMarkHelped: true });
  let helped = null;
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: [listed, view("closed", { requestId: "old" })], texts: T }), helped: (u, init) => { helped = JSON.parse(init.body); return resp(200, { request: view("replied", { helped: true, reply: listed.reply }), thanks: T.helpedThanks }); } });
  await q.open(); assert.equal(q.calls(/handover\/requests(\?|$)/, "GET").length, 0, "not read at open");
  await q.openCard();
  assert.equal(q.calls(/handover\/requests(\?|$)/, "GET").length, 1);
  const card = q.card();
  assert.ok(card.textContent.includes(reply), "literal text");
  assert.equal(card.findAll((n) => n.tagName === "IMG" || n.tagName === "A").length, 0);
  assert.ok(card.textContent.includes(T.helpedAsk));
  q.button(T.helpedYes).fire("click"); await tick(60);
  assert.deepEqual(helped, { helped: true });
  assert.ok(q.card().textContent.includes(T.helpedThanks));
  assert.equal(q.button(T.helpedYes), null);
  q.h.destroy();
});

test("withdraw sends one call and shows the new status", async () => {
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }) });
  await q.open(); await q.openCard();
  const w = q.button(T.withdrawLabel); w.fire("click"); w.fire("click"); await tick(60);
  assert.equal(q.calls(/\/handover\/requests\/req-1\/withdraw/, "POST").length, 1);
  assert.ok(q.card().textContent.includes(T.status.withdrawn));
  assert.equal(q.button(T.withdrawLabel), null);
  q.h.destroy();
});

test("a student whose last request is closed gets a new form", async () => {
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: [view("closed")], texts: T }) });
  await q.open(); await q.openCard();
  assert.ok(q.button(T.confirmLabel));
  q.h.destroy();
});

test("a sign-out answer clears the card, the typed text and the key at once; the next card has a new key", async () => {
  let n = 0; const q = page({ create: () => { n += 1; return n === 1 ? resp(401, { error: "unauthorized" }) : resp(201, { outcome: "created", request: view("sent") }); } });
  await q.open(); await q.openCard(); q.boxes()[0].value = "TYPED-SECRET-WORDS"; q.boxes()[0].fire("input");
  q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.ok(q.card() === null);
  assert.ok(!q.log.textContent.includes("TYPED-SECRET-WORDS"));
  assert.ok(q.entry() === null);
  q.h.destroy();
});

test("another student in the same tab: the token names a different student, so everything of the first is gone and nothing is sent", async () => {
  const q = page({ signed: "token", studentAfter: "stu-2" });
  await q.open(); await q.openCard(); q.boxes()[0].value = "FIRST-STUDENT-WORDS"; q.boxes()[0].fire("input"); q.o.switched = true;
  q.button(T.confirmLabel).fire("click"); await tick(80);
  assert.equal(q.calls(/handover\/requests(\?|$)/, "POST").length, 0);
  assert.ok(q.card() === null);
  assert.ok(!q.shadow.textContent.includes("FIRST-STUDENT-WORDS"));
  q.h.destroy();
});

test("destroy clears the card and its text", async () => {
  const q = page(); await q.open(); await q.openCard(); const card = q.card();
  q.h.destroy();
  assert.ok(card.parentNode === null);
});

test("nothing about the request reaches storage or the console", async () => {
  const q = page({ watchConsole: true, create: () => resp(201, { outcome: "created", request: view("sent") }) });
  await q.open(); await q.openCard(); q.boxes()[0].value = "STORE-ME-NOT"; q.boxes()[0].fire("input");
  q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.ok(!JSON.stringify(q.stored).includes("STORE-ME-NOT"));
  assert.ok(!JSON.stringify(q.stored).includes("handover"));
  assert.equal(q.logs.length, 0);
  q.h.destroy();
});

test("HTML in a part value shows as text", async () => {
  const evil = [{ key: "question", value: "<img src=x onerror=alert(1)><b>x</b>", maxLength: 400 }];
  const q = page({ preview: () => resp(200, { enabled: true, owner: OWNER_A, parts: evil, texts: T }) });
  await q.open(); await q.openCard();
  assert.equal(q.boxes()[0].value, evil[0].value);
  assert.equal(q.card().findAll((n) => n.tagName === "IMG" || n.tagName === "B").length, 0);
  q.h.destroy();
});

test("a Hindi page gets the preview in Hindi and the entry in Hindi words", async () => {
  const q = page({ pageLang: "hi" });
  q.h.open(); await tick(40);
  assert.ok(/lang=hi(&|$)/.test(q.calls(/handover\/preview/)[0].u));
  const e = byClass(q.shadow, "holink");
  assert.ok(/[\u0900-\u097f]/.test(e.textContent) && !q.entry(), "own words, not the English entry");
  assert.equal(e.parentNode.hidden, false);
  q.h.destroy();
});

// ---- 28 Dec review repairs ------------------------------------------------------------------------------------------------------------------------
const A_WORDS = [{ key: "question", value: "A-STUDENT-WORDS", maxLength: 400 }];
const B_WORDS = [{ key: "question", value: "B-STUDENT-OWN", maxLength: 400 }];
// Never assert.equal on a DOM node: a failure makes node print a diff of the whole cyclic tree and runs the machine out of memory.
const posts = (q) => q.calls(/handover\/requests(\?|$)/, "POST").map((c) => JSON.parse(c.init.body));
const closeBtn = (q) => q.shadow.find((n) => n.tagName === "BUTTON" && n.textContent === "Close" && n.parentNode && hasCls(n.parentNode, "savebtns"));

test("P0: the host session becomes another student with no chat thread: the form shows only the new student's words and the POST carries the new owner", async () => {
  const q = page({ parts: A_WORDS }); await q.open();
  assert.ok(q.entry());
  q.o.owner = OWNER_B; q.o.parts = B_WORDS; // the site's session is now student B
  await q.openCard();
  assert.deepEqual(q.boxes().map((b) => b.value), ["B-STUDENT-OWN"]);
  assert.ok(!q.shadow.textContent.includes("A-STUDENT-WORDS"));
  q.button(T.confirmLabel).fire("click"); await tick(60);
  const sent = posts(q);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].owner, OWNER_B);
  assert.deepEqual(sent[0].parts, [{ key: "question", value: "B-STUDENT-OWN" }]);
  assert.ok(!JSON.stringify(q.calls(/handover/).map((c) => c.init.body)).includes("A-STUDENT-WORDS"));
  q.h.destroy();
});

test("P0: a form A typed and left open is gone when B presses the entry; B's POST holds none of A's text", async () => {
  const q = page({ parts: A_WORDS }); await q.open(); await q.openCard();
  q.boxes()[0].value = "A-TYPED-SECRET"; q.boxes()[0].fire("input");
  q.o.owner = OWNER_B; q.o.parts = B_WORDS;
  await q.openCard(); // the entry is pressed again, now in B's session
  assert.deepEqual(q.boxes().map((b) => b.value), ["B-STUDENT-OWN"]);
  assert.ok(!q.shadow.textContent.includes("A-TYPED-SECRET"));
  q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.ok(!JSON.stringify(posts(q)).includes("A-"));
  q.h.destroy();
});

test("P0: a form built for A and sent after the session became B is refused by the owner check; nothing of A stays on the page, one plain line says why", async () => {
  const q = page({ parts: A_WORDS }); await q.open(); await q.openCard();
  q.boxes()[0].value = "A-TYPED-SECRET"; q.boxes()[0].fire("input");
  q.o.owner = OWNER_B; // no press of the entry in between
  q.button(T.confirmLabel).fire("click"); await tick(80);
  assert.equal(posts(q)[0].owner, OWNER_A, "posts the owner the form was built with");
  assert.ok(q.card() === null);
  assert.ok(!q.shadow.textContent.includes("A-TYPED-SECRET") && !q.shadow.textContent.includes("A-STUDENT-WORDS"));
  assert.ok(/changed/.test(q.status.textContent), "one plain line");
  assert.ok(q.entry(), "the entry is read again for the new student");
  q.h.destroy();
});

test("P0: a list that names another owner than the preview builds nothing", async () => {
  const q = page({ list: () => resp(200, { owner: OWNER_B, requests: [view("sent")], texts: T }) });
  await q.open(); await q.openCard();
  assert.ok(q.card() === null);
  assert.ok(!q.shadow.textContent.includes(T.status.sent));
  q.h.destroy();
});

test("P1: token mode, the host switched student: pressing the entry renews the token first and reads nothing for the old student", async () => {
  const reply = view("replied", { reply: { text: "A-PRIVATE-REPLY", at: "x" }, canMarkHelped: true });
  const q = page({ signed: "token", studentAfter: "stu-2", list: () => resp(200, { owner: OWNER_A, requests: [reply], texts: T }) });
  await q.open();
  const before = q.calls(/handover/).length;
  q.o.switched = true;
  await q.openCard();
  assert.equal(q.calls(/handover/).length, before, "no handover read after the switch");
  assert.ok(!q.shadow.textContent.includes("A-PRIVATE-REPLY"));
  assert.ok(q.card() === null);
  q.h.destroy();
});

test("P1: the preview at opening never shows an open request line", async () => {
  const q = page({ preview: () => resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T, openRequest: view("sent") }) });
  await q.open();
  assert.equal(byClass(q.shadow, "holine").textContent, "");
  q.h.destroy();
});

test("P1: the request card has a Close button; and after withdrawn, closed or helped the next press gives the new form", async () => {
  // withdrawn
  let state = [view("sent")];
  let q = page({ list: () => resp(200, { owner: OWNER_A, requests: state, texts: T }), withdraw: () => { state = [view("withdrawn")]; return resp(200, { request: view("withdrawn") }); } });
  await q.open(); await q.openCard();
  assert.ok(closeBtn(q), "a Close button");
  q.button(T.withdrawLabel).fire("click"); await tick(60);
  assert.ok(q.card().textContent.includes(T.status.withdrawn));
  await q.openCard();
  assert.ok(q.button(T.confirmLabel), "new form after withdrawn, card still on screen when pressed");
  q.h.destroy();
  // closed by the counsellor while the card is on screen
  state = [view("sent")];
  q = page({ list: () => resp(200, { owner: OWNER_A, requests: state, texts: T }) });
  await q.open(); await q.openCard();
  state = [view("closed")];
  await q.openCard();
  assert.ok(q.button(T.confirmLabel), "new form after closed");
  q.h.destroy();
  // helped
  state = [view("replied", { reply: { text: "ok", at: "x" }, canMarkHelped: true })];
  q = page({ list: () => resp(200, { owner: OWNER_A, requests: state, texts: T }), helped: () => { state = [view("replied", { helped: true, reply: { text: "ok", at: "x" } })]; return resp(200, { request: state[0], thanks: T.helpedThanks }); } });
  await q.open(); await q.openCard();
  q.button(T.helpedYes).fire("click"); await tick(60);
  assert.ok(q.card().textContent.includes(T.helpedThanks));
  await q.openCard();
  assert.ok(q.button(T.confirmLabel), "new form after helped");
  q.h.destroy();
});

test("P1: Close removes the request card and puts focus on the entry", async () => {
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }) });
  await q.open(); const entry = q.entry(); await q.openCard();
  closeBtn(q).fire("click"); await tick();
  assert.ok(q.card() === null); assert.ok(q.doc.lastFocus === entry);
  q.h.destroy();
});

test("P1: a form with typed text is kept and focused when the owner is the same", async () => {
  const q = page(); await q.open(); await q.openCard();
  q.boxes()[0].value = "KEEP-ME"; q.boxes()[0].fire("input");
  const card = q.card(); q.doc.lastFocus = null;
  await q.openCard();
  assert.ok(q.card() === card); assert.equal(q.boxes()[0].value, "KEEP-ME"); assert.ok(q.doc.lastFocus === card);
  q.h.destroy();
});

test("P1: a refused withdraw (409) re-reads the list once and shows the fresh request, with the reply, and one line", async () => {
  let listed = [view("sent")];
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: listed, texts: T }), withdraw: () => { listed = [view("replied", { reply: { text: "FRESH-REPLY", at: "x" }, canMarkHelped: true })]; return resp(409, { error: "not_allowed_now", status: "replied" }); } });
  await q.open(); await q.openCard();
  const reads = q.calls(/handover\/requests(\?|$)/, "GET").length;
  q.button(T.withdrawLabel).fire("click"); await tick(80);
  assert.equal(q.calls(/handover\/requests(\?|$)/, "GET").length, reads + 1);
  assert.ok(q.card().textContent.includes("FRESH-REPLY"));
  assert.ok(q.card().textContent.includes("open your request again") || q.card().textContent.includes("cannot be changed"));
  assert.equal(q.button(T.withdrawLabel), null);
  q.h.destroy();
});

test("P2: an action's 404 not_found re-reads the list and keeps the entry; 404 not_available hides it", async () => {
  let listed = [view("sent")];
  let q = page({ list: () => resp(200, { owner: OWNER_A, requests: listed, texts: T }), helped: () => resp(404, { error: "not_found" }), withdraw: () => { listed = [view("closed")]; return resp(404, { error: "not_found" }); } });
  await q.open(); await q.openCard();
  q.button(T.withdrawLabel).fire("click"); await tick(80);
  assert.ok(q.entry(), "entry kept");
  assert.ok(q.card().textContent.includes(T.status.closed));
  q.h.destroy();
  q = page({ list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }), withdraw: () => resp(404, { error: "not_available" }) });
  await q.open(); await q.openCard();
  q.button(T.withdrawLabel).fire("click"); await tick(60);
  assert.ok(q.entry() === null); assert.ok(q.card() === null);
  q.h.destroy();
});

test("P2: the feature turned off while a form is open: the next opening removes the form; a network failure only hides the entry", async () => {
  const mode = { v: "ok" };
  const q = page({ preview: () => { if (mode.v === "off") return resp(404, { error: "not_available" }); if (mode.v === "net") throw new Error("offline"); return resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T }); } });
  const shut = () => q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "Close chat").fire("click");
  await q.open(); await q.openCard(); q.boxes()[0].value = "TYPED-STAYS"; q.boxes()[0].fire("input");
  shut(); await tick(); mode.v = "net"; await q.open();
  assert.ok(q.entry() === null, "entry hidden for this opening");
  assert.ok(q.card() && q.boxes()[0].value === "TYPED-STAYS", "form and text stay");
  shut(); await tick(); mode.v = "off"; await q.open();
  assert.ok(q.card() === null); assert.ok(q.entry() === null);
  assert.ok(!q.shadow.textContent.includes("TYPED-STAYS"));
  q.h.destroy();
});

test("28 Dec: at a later opening the open card and the status line are out of sight until the answer names the same student; a failed answer never shows them", async () => {
  const mode = { v: "ok" }; let free = null;
  const okAnswer = () => resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T });
  const q = page({ preview: () => { if (mode.v === "busy") return resp(429, { error: "busy" }); if (mode.v === "slow") return new Promise((r) => { free = () => r(okAnswer()); }); return okAnswer(); }, list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }) });
  const shut = () => q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "Close chat").fire("click");
  const line = () => byClass(q.shadow, "holine").textContent;
  await q.open(); await q.openCard();
  assert.ok(!q.card().hidden); assert.equal(line(), T.status.sent);
  shut(); await tick(); mode.v = "busy"; await q.open();
  assert.ok(q.card() && q.card().hidden === true, "kept, not shown"); assert.equal(line(), ""); assert.ok(q.entry() === null);
  shut(); await tick(); mode.v = "slow"; await q.open();
  assert.ok(q.card().hidden === true, "not shown while the answer is awaited"); assert.equal(line(), "");
  free(); await tick(30);
  assert.ok(!q.card().hidden, "the same student sees it again"); assert.equal(line(), T.status.sent); assert.ok(q.entry());
  q.h.destroy();
});

test("28 Dec: the hidden card is hidden by the style too, and a press by the same student brings a hidden form back", async () => {
  assert.match(require("node:fs").readFileSync(require.resolve("../src/vc-widget.js"), "utf8"), /\.hocard\[hidden\]\{display:none\}/);
  const mode = { v: "ok" };
  const okAnswer = () => resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T });
  const q = page({ preview: () => { if (mode.v === "never") { mode.v = "ok"; return new Promise((r) => { mode.end = () => r(okAnswer()); }); } return okAnswer(); } });
  await q.open(); await q.openCard(); q.boxes()[0].value = "KEEP-ME"; q.boxes()[0].fire("input");
  q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "Close chat").fire("click"); await tick(); mode.v = "never"; await q.open();
  assert.ok(q.card().hidden === true);
  await q.openCard();
  assert.ok(!q.card().hidden); assert.equal(q.boxes()[0].value, "KEEP-ME");
  q.h.destroy(); mode.end(); // answered at last, or the widget's 130 s limit keeps this run open
});

// What a person can read in the panel: hidden parts are skipped, a box counts with what is typed in it.
const seen = (root) => { const out = []; (function walk(n, hid) { hid = hid || n.hidden; if (!hid && n._text) out.push(n._text); if (!hid && n.tagName === "TEXTAREA") out.push(n.value); for (const c of n.children) walk(c, hid); })(root, false); return out.join(" | "); };
const shutPanel = (q) => q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "Close chat").fire("click");
// The preview answers by mode.v: "ok" (the same student), "other", "out" (401), "busy" (429), or "slow" (waits for mode.free(kind)).
function modePage(mode, extra) {
  const answer = (v) => v === "out" ? resp(401, { error: "unauthorized" }) : v === "busy" ? resp(429, { error: "busy" }) : resp(200, { enabled: true, owner: v === "other" ? OWNER_B : OWNER_A, parts: v === "other" ? [] : PARTS, texts: T });
  return page(Object.assign({ preview: () => mode.v === "slow" ? new Promise((r) => { mode.free = (v) => r(answer(v)); }) : answer(mode.v) }, extra || {}));
}

test("28 Dec: an answer that comes back after the window was closed and opened again shows nothing until the same student is confirmed", async () => {
  for (const kind of ["send", "withdraw", "withdraw refused"]) for (const next of ["ok", "other", "out", "busy"]) {
    const name = `${kind}, then ${next}`, mode = { v: "ok" }; let late = null;
    const slow = (answer) => () => new Promise((r) => { late = () => r(answer()); });
    const q = modePage(mode, kind === "send" ? { create: slow(() => resp(201, { outcome: "created", request: view("sent") })) }
      : { list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }), withdraw: slow(() => kind === "withdraw" ? resp(200, { request: view("withdrawn") }) : resp(503, { error: "later" })) });
    await q.open(); await q.openCard();
    if (kind === "send") { q.boxes()[0].value = "KEEP-ME"; q.boxes()[0].fire("input"); }
    q.button(kind === "send" ? T.confirmLabel : T.withdrawLabel).fire("click"); await tick(40);
    assert.equal(typeof late, "function", name);
    shutPanel(q); await tick(); mode.v = next === "busy" ? "busy" : "slow"; await q.open();
    const nothing = (when) => {
      const text = seen(q.shadow);
      for (const w of [T.status.sent, T.status.withdrawn, "KEEP-ME", PARTS[0].value, T.withdrawLabel]) assert.ok(!text.includes(w), `${name}, ${when}: ${w}`);
      assert.equal(byClass(q.shadow, "holine").textContent, "", `${name}, ${when}: the line`);
      assert.equal(q.status.textContent, "", `${name}, ${when}: the status`);
    };
    nothing("reopened"); late(); await tick(40); nothing("the late answer is in");
    if (next !== "busy") { mode.free(next); await tick(40); }
    if (next === "ok") {
      assert.ok(q.card() && !q.card().hidden, name + ": the same student sees it");
      assert.ok(q.card().textContent.includes(kind === "withdraw" ? T.status.withdrawn : T.status.sent), name);
      assert.equal(byClass(q.shadow, "holine").textContent, kind === "withdraw" ? "" : T.status.sent, name);
    } else nothing("the answer of the opening is in");
    if (next === "other" || next === "out") assert.ok(q.card() === null, name + ": taken out, not only hidden");
    q.h.destroy();
  }
});

test("28 Dec: another student, or a sign-out, found at the opening takes the card, its line and its status text away", async () => {
  for (const next of ["other", "out"]) {
    const mode = { v: "ok" }, q = modePage(mode); await q.open(); await q.openCard();
    q.boxes()[0].value = "KEEP-ME"; q.boxes()[0].fire("input");
    shutPanel(q); await tick(); mode.v = next; await q.open();
    assert.ok(q.card() === null, next); assert.ok(!seen(q.shadow).includes("KEEP-ME") && !q.shadow.textContent.includes(PARTS[1].value), next);
    assert.equal(byClass(q.shadow, "holine").textContent, ""); assert.equal(q.status.textContent, "");
    assert.equal(!!q.entry(), next === "other", next);
    q.h.destroy();
  }
});

test("28 Dec: an old error line does not come back at a later opening; the request's own line does", async () => {
  const mode = { v: "ok" }, q = modePage(mode, { list: () => resp(200, { owner: OWNER_A, requests: [view("sent")], texts: T }) });
  const line = () => byClass(q.shadow, "holine").textContent;
  await q.open(); await q.openCard(); q.card().findAll((n) => n.tagName === "BUTTON").pop().fire("click"); await tick();
  assert.ok(q.card() === null); assert.equal(line(), T.status.sent);
  mode.v = "busy"; await q.openCard(); const error = line();
  assert.ok(error && error !== T.status.sent, "an error is said"); assert.equal(q.status.textContent, error);
  shutPanel(q); await tick(); mode.v = "ok"; await q.open();
  assert.equal(line(), T.status.sent); assert.equal(q.status.textContent, "");
  q.h.destroy();
});

test("28 Dec: a card out of sight sends nothing; a press belongs to the opening it was made in", async () => {
  const mode = { v: "ok" }, q = modePage(mode); await q.open(); await q.openCard();
  shutPanel(q); await tick(); mode.v = "busy"; await q.open();
  assert.ok(q.card().hidden); q.button(T.confirmLabel).fire("click"); await tick(40);
  assert.equal(q.calls(/handover\/requests/, "POST").length, 0);
  q.h.destroy();
  // the buttons of a request already sent, too: withdraw, and both answers to "did it help?"
  const m3 = { v: "ok" }, w = modePage(m3, { list: () => resp(200, { owner: OWNER_A, requests: [view("replied", { reply: { text: "ok", at: "x" }, canWithdraw: true, canMarkHelped: true })], texts: T }) });
  await w.open(); await w.openCard(); shutPanel(w); await tick(); m3.v = "busy"; await w.open(); assert.ok(w.card().hidden);
  for (const label of [T.withdrawLabel, T.helpedYes, T.helpedNo]) { assert.ok(w.button(label), label); w.button(label).fire("click"); await tick(40); }
  assert.equal(w.calls(/handover\/requests/, "POST").length, 0);
  w.h.destroy();
  const m2 = { v: "ok" }, p = modePage(m2); await p.open(); m2.v = "slow"; await p.openCard(); const free = m2.free;
  shutPanel(p); await tick(); m2.v = "ok"; await p.open(); free("ok"); await tick(40);
  assert.ok(p.card() === null, "a press of the closed window builds nothing"); assert.equal(p.status.textContent, "", "nor leaves its word");
  await p.openCard(); assert.ok(p.card() && !p.card().hidden);
  p.h.destroy();
});

test("28 Dec: a changed student found while the window is closed is said, and read again, at the next opening", async () => {
  let owner = OWNER_A, late = null;
  const q = page({ list: () => resp(200, { owner, requests: owner === OWNER_A ? [view("sent")] : [], texts: T }), withdraw: () => new Promise((r) => { late = () => r(resp(409, { error: "not_allowed_now" })); }) });
  await q.open(); await q.openCard(); q.button(T.withdrawLabel).fire("click"); await tick(40);
  shutPanel(q); await tick(); q.o.owner = owner = OWNER_B; late(); await tick(60);
  const before = q.calls(/handover\/preview/).length; assert.ok(q.card() === null);
  await q.open();
  assert.equal(q.calls(/handover\/preview/).length, before + 1, "asked at the opening, not while closed");
  assert.match(byClass(q.shadow, "holine").textContent, /changed/); assert.ok(q.entry());
  q.h.destroy();
});

test("28 Dec: a form taller than the chat opens at its title, a short card at the end; the status is written once, on the card, and goes to the line under the entry when the card is closed", async () => {
  const real = FakeEl.prototype.getBoundingClientRect; let tall = 700;
  FakeEl.prototype.getBoundingClientRect = function () { return /hocard/.test(this.className) ? { left: 0, top: -300, width: 333, height: tall, right: 333, bottom: tall - 300 } : /(^| )log( |$)/.test(this.className) ? { left: 0, top: 100, width: 359, height: 150, right: 359, bottom: 250 } : real.call(this); };
  try {
    const q = page({ list: null }); await q.open(); q.log.scrollHeight = 1000;
    await q.openCard();
    assert.equal(q.log.scrollTop, 600, "1000 at the end, then up by the 400 the title is above the window");
    tall = 110; q.button(T.confirmLabel).fire("click"); await tick(40);
    assert.equal(q.log.scrollTop, 1000);
    assert.equal(q.status.textContent, "");
    const row = byClass(q.shadow, "holine").parentNode;
    assert.ok(hasCls(row, "hoopen"));
    q.button("Close").fire("click"); await tick();
    assert.ok(!hasCls(row, "hoopen")); assert.equal(byClass(q.shadow, "holine").textContent, T.status.sent);
    assert.match(require("node:fs").readFileSync(require.resolve("../src/vc-widget.js"), "utf8"), /\.hoopen \.holine\{display:none\}/);
    q.h.destroy();
  } finally { FakeEl.prototype.getBoundingClientRect = real; }
});

test("P2: the language on the card and the posted lang are the language of the texts that were read when the entry was pressed", async () => {
  const q = page(); await q.open();
  assert.ok(/lang=en/.test(q.calls(/handover\/preview/)[0].u));
  q.doc.documentElement.lang = "hi"; // the page language changed after the panel was opened
  await q.openCard();
  assert.ok(q.calls(/handover\/preview/).some((c) => /lang=hi/.test(c.u)));
  assert.equal(q.card().getAttribute("lang"), "hi");
  assert.ok(q.card().textContent.includes("HI TITLE"));
  q.button("HI SEND").fire("click"); await tick(60);
  assert.equal(posts(q)[0].lang, "hi");
  q.h.destroy();
});

test("P2: the line beside the entry follows send, withdraw and a re-read", async () => {
  let listed = [];
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: listed, texts: T }), create: () => { listed = [view("sent")]; return resp(201, { outcome: "created", request: view("sent") }); }, withdraw: () => { listed = [view("withdrawn")]; return resp(200, { request: view("withdrawn") }); } });
  const line = () => byClass(q.shadow, "holine").textContent;
  await q.open(); await q.openCard();
  assert.equal(line(), "");
  q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.equal(line(), T.status.sent);
  q.button(T.withdrawLabel).fire("click"); await tick(60);
  assert.equal(line(), "");
  listed = [view("seen")]; await q.openCard();
  assert.equal(line(), T.status.seen, "a re-read");
  q.h.destroy();
});

test("P2: a late preview answer from an earlier opening does not undo a later one", async () => {
  let release; const gate = new Promise((r) => { release = r; }); let n = 0;
  const q = page({ preview: async () => { n += 1; if (n === 1) { await gate; return resp(404, { error: "not_available" }); } return resp(200, { enabled: true, owner: OWNER_A, parts: PARTS, texts: T }); } });
  q.h.open(); await tick(20);
  q.shadow.find((x) => x.tagName === "BUTTON" && x.getAttribute("aria-label") === "Close chat").fire("click"); await tick();
  q.h.open(); await tick(40);
  assert.ok(q.entry());
  release(); await tick(40);
  assert.ok(q.entry(), "the late 404 of the first opening is ignored");
  q.h.destroy();
});

test("the crisis text is on the card once, first, with no alert role", async () => {
  const q = page({ create: () => resp(201, { outcome: "created", request: view("sent", { urgent: true }), crisisMessage: "CALL-14416-NOW" }) });
  await q.open(); await q.openCard(); q.button(T.confirmLabel).fire("click"); await tick(60);
  assert.equal(q.card().children[0].textContent, "CALL-14416-NOW");
  assert.equal(q.shadow.findAll((n) => n.getAttribute("role") === "alert").length, 0);
  assert.ok(!q.status.textContent.includes("CALL-14416-NOW"));
  q.h.destroy();
});

test("one press of the entry makes at most two handover reads, and a refused move at most one re-read", async () => {
  let listed = [view("sent")];
  const q = page({ list: () => resp(200, { owner: OWNER_A, requests: listed, texts: T }), withdraw: () => resp(409, { error: "not_allowed_now" }) });
  await q.open();
  const start = q.calls(/handover/).length;
  await q.openCard(); await tick(100);
  assert.equal(q.calls(/handover/).length - start, 2, "preview then list, nothing more");
  const before = q.calls(/handover/).length;
  q.button(T.withdrawLabel).fire("click"); await tick(150);
  assert.equal(q.calls(/handover/).length - before, 2, "the withdraw and one list read");
  q.h.destroy();
});
