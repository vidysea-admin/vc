"use strict";
// 28 Dec 2026 (unit "form"): the draft sheet's view against the UTS form. Fake DOM, fake fetch, invented data.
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
const L = (en) => ({ en, hi: "\u0939\u093f\u0902" + en, "hi-Latn": "hl " + en });
const FORM = { id: "uts-intl-pg-coursework", version: "400_036", versionDate: "October 2026", checkedOn: "2026-12-21", course: "Master of Information Technology", courseCode: "C04295", intake: "Spring (July) 2027", formUrl: "https://www.uts.edu.au/x/form.pdf", courseUrl: "https://www.uts.edu.au/c", guidanceUrl: "https://www.uts.edu.au/g" };
const VIEW = { mapped: true, form: FORM, counts: { total: 5, filled: 1, check: 2, missing: 0, yours: 2 }, sections: [
  { id: "programme", part: "1", label: L("Programme and intake"), documents: [], fields: [{ id: "course", label: L("Programme"), status: "filled", value: "Master of Information Technology (C04295)", from: "chat" }, { id: "intake", label: L("Intake"), status: "check", value: "Spring (July) 2027", own: "Spring 2027", from: "profile" }] },
  { id: "study", part: "4", label: L("Study history"), documents: [{ name: "transcript", status: "ready" }], fields: [{ id: "qualification", label: L("Last qualification"), status: "check", value: "BSc Physics", from: "sheet", note: L("Check it") }] },
  { id: "citizenship", part: "3", label: L("Citizenship"), documents: [], fields: [{ id: "citizenship", label: L("Citizenship and category"), status: "yours", note: L("Only you can answer this") }] },
] };
const DRAFT = { draftId: "d-1", revision: 2, updatedAt: "2026-12-28T10:00:00.000Z", lines: [{ key: "course", value: "Master of Information Technology", from: "chat" }, { key: "university", value: "UTS", from: "chat" }], documents: [], versions: [{ version: 1, savedAt: "2026-12-28T09:00:00.000Z" }, { version: 2, savedAt: "2026-12-28T10:00:00.000Z" }] };

function page(o) {
  o = Object.assign({ form: null }, o || {});
  const doc = makeDoc(), all = [];
  const store = { getItem: () => null, setItem() {}, removeItem() {} };
  const win = { innerWidth: 375, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} }, sessionStorage: store, localStorage: store,
    location: { origin: "https://dev-new.vidysea.com", pathname: "/", search: "", assign() {} }, CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; } };
  const fetchImpl = async (u, init) => {
    u = String(u); all.push({ u, init: init || {} });
    const m = (init && init.method) || "GET";
    if (/\/drafts\/d-1$/.test(u)) return o.form ? o.form() : resp(200, { draft: DRAFT, utsForm: VIEW });
    if (/\/drafts$/.test(u) && m === "GET") return resp(200, { enabled: true, drafts: [DRAFT], start: { lines: [], documents: [] }, owner: "a".repeat(32) });
    if (u.endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (u.endsWith("/threads")) return resp(200, { threads: [] });
    return resp(200, { state: "ok", message: "ok", claims: [], sources: [] });
  };
  const cfg = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float", mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE, getHeaders: async () => ({ Authorization: "Bearer aaaa.bbbb.cccc" }) }, site: "" };
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  const btn = (label) => shadow.find((n) => n.tagName === "BUTTON" && n.textContent === label && !n.hidden);
  return { h, shadow, all, btn, calls: (re) => all.filter((c) => re.test(c.u)), box: () => byClass(shadow, "draft") };
}
async function openSheet(q) {
  q.h.open(); await tick(40);
  q.shadow.find((n) => n.tagName === "BUTTON" && n.getAttribute("aria-label") === "My application draft").fire("click"); await tick(60);
}

test("the sheet offers the UTS form view; pressing it reads the form route once and shows sections, counts, the link and the never-filled marks", async () => {
  const q = page(); await openSheet(q);
  const open = q.btn("See this on the UTS form");
  assert.ok(open, "button on a saved draft");
  assert.equal(q.calls(/\/drafts\/d-1$/).length, 0, "nothing is read before the press");
  open.fire("click"); await tick(60);
  assert.equal(q.calls(/\/drafts\/d-1$/).length, 1);
  const text = q.box().textContent;
  assert.match(text, /1 of 5 filled, 2 to check, 0 missing, 2 only you/);
  assert.match(text, /1\. Programme and intake/); assert.match(text, /Master of Information Technology \(C04295\)/);
  assert.match(text, /Check this \u00b7 sheet \u00b7?|Check this/); assert.match(text, /typed in the sheet/);
  assert.match(text, /Only you: Citizenship and category/);
  assert.match(text, /Documents: Transcript|transcript ready/i);
  const link = q.box().find((n) => n.tagName === "A");
  assert.equal(link.href, FORM.formUrl); assert.equal(link.rel, "noopener noreferrer");
  assert.match(text, /Nothing is submitted or sent from here/);
  assert.match(text, /You wrote: Spring 2027/);
  assert.ok(!q.box().find((n) => n.tagName === "INPUT"), "a read-only view has no inputs");
  assert.ok(byClass(q.box(), "dbar").hidden === true, "the save bar is hidden in the form view");
  q.btn("Back to my draft").fire("click"); await tick(30);
  assert.ok(q.btn("See this on the UTS form"), "back on the sheet");
  q.h.destroy();
});

test("copy section puts only the filled values on the clipboard, never an only-you field", async () => {
  const q = page(); await openSheet(q);
  const copied = []; Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async (t) => { copied.push(t); } } }, configurable: true });
  try {
    q.btn("See this on the UTS form").fire("click"); await tick(60);
    const copies = q.shadow.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Copy section");
    assert.equal(copies.length, 3);
    copies[0].fire("click"); await tick(30);
    assert.deepEqual(copied, ["Programme: Master of Information Technology (C04295)\nIntake: Spring (July) 2027"]);
    copies[2].fire("click"); await tick(30);
    assert.equal(copied.length, 1, "a section with nothing filled copies nothing");
    assert.match(q.box().textContent, /Nothing in this section to copy yet/);
  } finally { delete globalThis.navigator; q.h.destroy(); }
});

test("a draft for another course shows the plain reason and no sections; a failed read says the draft is unchanged and can be retried", async () => {
  let n = 0;
  const q = page({ form: () => (++n === 1 ? resp(200, { draft: DRAFT, utsForm: { mapped: false, reason: "other_course", form: FORM, says: "course \"MSc Computer Science\"", message: L("Your draft says course \"MSc Computer Science\". Only the UTS Master of Information Technology (C04295) form is mapped today. Change the course line.") } }) : n === 2 ? resp(500, { error: "internal" }) : resp(200, { draft: DRAFT, utsForm: VIEW })) });
  await openSheet(q);
  q.btn("See this on the UTS form").fire("click"); await tick(60);
  assert.match(q.box().textContent, /Your draft says course "MSc Computer Science"\. Only the UTS Master of Information Technology \(C04295\) form is mapped today\. Change the course line/);
  assert.ok(!/Programme and intake/.test(q.box().textContent));
  q.btn("Back to my draft").fire("click"); await tick(30);
  q.btn("See this on the UTS form").fire("click"); await tick(60);
  assert.match(q.box().textContent, /could not be opened just now\. Your draft has not changed/);
  q.btn("Try again").fire("click"); await tick(60);
  assert.match(q.box().textContent, /1 of 5 filled, 2 to check/);
  q.h.destroy();
});

test("a draft sent without the form view says it is not available yet, not 'try again'; a failed read still offers it", async () => {
  const q = page({ form: () => resp(200, { draft: DRAFT }) });
  await openSheet(q);
  q.btn("See this on the UTS form").fire("click"); await tick(60);
  assert.match(q.box().textContent, /This view is not available for this draft yet\./);
  assert.ok(!q.btn("Try again"), "no retry for an answer that came");
  q.h.destroy();
});
