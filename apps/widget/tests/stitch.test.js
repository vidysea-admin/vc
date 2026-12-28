"use strict";
// 28 Dec 2026 (unit stitch, freeze row 19): the Stitch layout on the real widget. Home starters, side history on wide screens, 44 px touch targets,
// Escape closes a sheet. Fake DOM, fake fetch, made-up data. Nodes are never compared with assert.equal: use === inside assert.ok.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc; this.children = []; this.parentNode = null; this.attrs = {}; this.handlers = {};
    this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } }; this.className = ""; this.hidden = false; this.disabled = false; this.value = ""; this._text = "";
    this.scrollTop = 0; this.scrollHeight = 0; this.focused = 0;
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
  focus() { this.focused += 1; this.ownerDocument.activeElement = this; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return true; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  set innerHTML(v) { throw new Error("innerHTML must never be used"); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 380, height: 540, right: 380, bottom: 540 }; }
  fire(type, init) {
    const ev = Object.assign({ type, target: this, button: 0, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, init || {});
    for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of (n.handlers[type] || []).slice()) fn(ev);
    return ev;
  }
  find(pred) { if (pred(this)) return this; for (const c of this.children) { const r = c.find ? c.find(pred) : null; if (r) return r; } return null; }
  findAll(pred, out) { out = out || []; if (pred(this)) out.push(this); for (const c of this.children) if (c.findAll) c.findAll(pred, out); return out; }
}
function makeDoc(lang) {
  const doc = { activeElement: null, readyState: "complete", createElement(tag) { return new FakeEl(tag, doc); }, createElementNS(ns, tag) { const e = new FakeEl(tag, doc); e.ns = ns; return e; }, createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [], parentNode: null }; } };
  Object.defineProperty(doc, "cookie", { configurable: true, get() { return ""; }, set() {} });
  doc.documentElement = new FakeEl("html", doc); doc.documentElement.lang = lang || "en";
  doc.body = new FakeEl("body", doc); doc.documentElement.appendChild(doc.body);
  return doc;
}
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const hasCls = (cls) => (n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0;
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));
const PL = "https://preprodpathlynks.vidysea.com", VY = "https://dev-new.vidysea.com", BASE = "/api/v1/student/ai-counsellor/vc";

// o: origin, lang, layout, theme, signed, wide (a media query answer), width
function mount(o) {
  o = o || {};
  const doc = makeDoc(o.lang), bodies = [], mq = [];
  const win = { innerWidth: o.width || 1280, innerHeight: 800, handlers: {}, addEventListener(t, fn) { (win.handlers[t] = win.handlers[t] || []).push(fn); }, fire(t) { (win.handlers[t] || []).forEach((f) => f({ type: t })); }, removeEventListener() {}, open() { return null; }, resizeTo() {},
    location: { origin: o.origin || "https://acme.example", pathname: "/", search: "", assign() {} } };
  const fetchImpl = async (u, init) => {
    u = String(u); const m = (init && init.method) || "GET";
    if (init && init.body) bodies.push(String(init.body));
    if (u.endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (u.endsWith("/threads")) return m === "POST" ? resp(201, { threadId: "owned-1" }) : resp(200, { threads: [] });
    return resp(200, { state: "ok", message: "Here is what I found.", claims: [], sources: [] });
  };
  const base = { ok: true, errors: [], title: "Virtual Counsellor", color: "#0a1e44", voice: false, warnings: [], theme: o.theme || "light", layout: o.layout || "float" };
  const cfg = o.signed ? Object.assign(base, { mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE, getHeaders: async () => ({ Authorization: "Bearer aaaa.bbbb.cccc" }) }, site: "" })
    : Object.assign(base, { mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", site: "acme" });
  const h = W.mount(cfg, doc, fetchImpl, { win, freshMs: 0, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  const q = { h, doc, win, shadow, bodies, mq, log: shadow.find(hasCls("log")), input: shadow.find((n) => n.tagName === "TEXTAREA"),
    css: shadow.find((n) => n.tagName === "STYLE").textContent,
    starters: () => shadow.findAll((n) => n.tagName === "BUTTON" && hasCls("starter")(n)),
    byLabel: (l) => shadow.find((n) => n.attrs && n.attrs["aria-label"] === l) };
  return q;
}
const lum = (hex) => { if (hex.length === 4) hex = "#" + hex.slice(1).replace(/./g, (d) => d + d); const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test("Home: a guest sees 3 or 4 starter questions that fit the site, in a labelled group", async () => {
  const seen = {};
  for (const [name, origin] of [["pl", PL], ["vy", VY], ["other", "https://acme.example"]]) {
    const q = mount({ origin }); q.h.open(); await tick();
    const s = q.starters();
    assert.ok(s.length >= 3 && s.length <= 4, name + " has " + s.length);
    assert.ok(s.every((b) => b.getAttribute("type") === null || b.type === "button"), "plain buttons");
    assert.ok(s.every((b) => /\?$/.test(b.textContent)), name + ": each starter is a question the student can ask");
    const group = s[0].parentNode;
    assert.ok(group.getAttribute("role") === "group" && group.getAttribute("aria-label"), "the row is a named group");
    seen[name] = s.map((b) => b.textContent).join("|");
    q.h.destroy();
  }
  assert.ok(seen.pl !== seen.vy && seen.vy !== seen.other && seen.pl !== seen.other, "each site gets its own starters");
  assert.ok(!/AI Counsellor|Pathlynks Mentor/i.test(Object.values(seen).join(" ")));
});

test("Home: pressing a starter asks exactly that question once and the row goes away", async () => {
  const q = mount({ origin: VY }); q.h.open(); await tick();
  const first = q.starters()[0], text = first.textContent;
  first.fire("click"); await tick(40);
  assert.equal(q.bodies.length, 1, "one turn sent");
  assert.ok(JSON.parse(q.bodies[0]).text === text, "the turn carries the starter text unchanged");
  assert.equal(q.starters().length, 0, "starters are gone after a question");
  assert.equal(q.input.value, "");
  assert.ok(q.log.textContent.indexOf(text) >= 0, "the question shows in the chat as the student's own");
  q.h.destroy();
});

test("Home: a typed first question also clears the starters, and nothing is sent by merely opening", async () => {
  const q = mount({ origin: PL }); q.h.open(); await tick();
  assert.equal(q.bodies.length, 0, "opening sends nothing");
  q.input.value = "Tell me about careers"; q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false }); await tick(40);
  assert.equal(q.starters().length, 0);
  q.h.destroy();
});

test("Home: on a Hindi page the starters are in Hindi", async () => {
  const q = mount({ origin: PL, lang: "hi" }); q.h.open(); await tick();
  const s = q.starters();
  assert.ok(s.length >= 3 && s.every((b) => /[\u0900-\u097f]/.test(b.textContent)), "Devanagari");
  q.h.destroy();
});

test("Home: a starter is 44 px high, uses theme variables only, and reads at 4.5:1 in light and dark", () => {
  const q = mount({});
  const rule = (/\.starter\{[^}]*\}/.exec(q.css) || [""])[0];
  assert.match(rule, /min-height:44px/);
  assert.doesNotMatch(rule, /#[0-9a-f]{3,6}/i, "no fixed colour: the theme tables decide");
  for (const t of ["light", "dark"]) {
    assert.ok(ratio(W.THEME[t]["--navy"], W.THEME[t]["--card"]) >= 4.5, t + " text");
    assert.ok(ratio(W.THEME[t]["--muted"], W.THEME[t]["--card"]) >= 3, t + " border");
  }
});

test("375 px: header buttons, sheet buttons and the history list are 44 px targets on a phone", () => {
  const { css } = mount({});
  const phone = /@media \(max-width:480px\)\{[^@]*\}\}/.exec(css.split("\n").filter((l) => /44px/.test(l) && /hbtn/.test(l) && /max-width:480px/.test(l)).join("\n"));
  assert.ok(phone, "a phone rule sets the header buttons");
  assert.match(phone[0], /\.head\.full \.hbtn\{width:44px/);
  assert.match(phone[0], /\.hbtn\{[^}]*height:44px/);
  assert.match(phone[0], /\.sessions button[^{]*\{[^}]*min-height:44px/);
  assert.match(phone[0], /\.sessions select[^{]*\{[^}]*min-height:44px/);
  assert.match(phone[0], /\.savebtns \.uibtn[^{]*\{[^}]*min-height:44px/);
  assert.match(phone[0], /\.ask \.ask-head[^{]*\{[^}]*min-height:44px/);
});

test("wide page: history stands at the side and the answer is a centred, readable column", () => {
  const { css } = mount({ layout: "page", signed: true });
  const wide = css.split("\n").filter((l) => /@media \(min-width:900px\)/.test(l)).join("\n");
  assert.match(wide, /data-layout=page\]:not\(\[data-guest\]\)\{?[^}]*\.panel\{[^}]*display:grid/, "the page panel becomes two columns for a signed-in student");
  assert.match(wide, /\.sessions\[hidden\]\{[^}]*display:flex/, "the history list shows even while its sheet is closed");
  assert.match(wide, /aria-controls=vc-sessions\]\{display:none/, "the Past chats toggle goes away when the list is always there");
  assert.match(css, /@media \(min-width:768px\)\{[^\n]*\.log[,{][^}]*padding-(inline|left)[^}]*760px/, "the answer column is capped near 760 px");
  assert.ok(!/min-width:900px[^\n]*data-guest\]\s*\.sessions/.test(css), "guests have no history column");
});

test("wide page: the history list is a real list (size set) only while the window is wide, and follows a resize", () => {
  const q = mount({ layout: "page", signed: true, width: 1366 });
  const sel = q.shadow.find((n) => n.tagName === "SELECT");
  assert.ok(Number(sel.getAttribute("size")) >= 4, "listbox on a wide page");
  q.win.innerWidth = 700; q.win.fire("resize");
  assert.ok(sel.getAttribute("size") === null, "a dropdown again when narrow");
  q.win.innerWidth = 1000; q.win.fire("resize");
  assert.ok(Number(sel.getAttribute("size")) >= 4, "and a list again when wide");
  const f = mount({ layout: "float", signed: true, width: 1366 });
  assert.ok(f.shadow.find((n) => n.tagName === "SELECT").getAttribute("size") === null, "the floating chat never gets the list");
});

test("Escape closes an open sheet first and puts focus back on its button", async () => {
  const q = mount({ signed: true }); q.h.open(); await tick(40);
  const btn = q.byLabel("Past chats"), sessions = q.shadow.find(hasCls("sessions"));
  btn.fire("click");
  assert.ok(sessions.hidden === false && btn.getAttribute("aria-expanded") === "true", "sheet open");
  const ev = q.shadow.fire("keydown", { key: "Escape" });
  assert.ok(sessions.hidden === true && btn.getAttribute("aria-expanded") === "false", "sheet closed");
  assert.ok(q.doc.activeElement === btn, "focus is back on Past chats");
  assert.ok(ev.stopped, "the chat itself stays open");
  assert.ok(q.shadow.find(hasCls("panel")).hidden === false, "panel still open");
  q.shadow.fire("keydown", { key: "Escape" });
  assert.ok(q.shadow.find(hasCls("panel")).hidden === true, "a second Escape closes the chat as before");
  q.h.destroy();
});

test("Escape while an input method is composing does nothing, with a sheet open and with none", async () => {
  const q = mount({ signed: true }); q.h.open(); await tick(40);
  const panel = q.shadow.find(hasCls("panel")), sessions = q.shadow.find(hasCls("sessions"));
  q.byLabel("Past chats").fire("click");
  for (const init of [{ key: "Escape", isComposing: true }, { key: "Escape", keyCode: 229 }]) {
    q.shadow.fire("keydown", init);
    assert.ok(sessions.hidden === false && panel.hidden === false, "sheet and chat stay " + JSON.stringify(init));
  }
  q.shadow.fire("keydown", { key: "Escape" });
  for (const init of [{ key: "Escape", isComposing: true }, { key: "Escape", keyCode: 229 }]) {
    q.shadow.fire("keydown", init);
    assert.ok(panel.hidden === false, "chat stays open while composing");
  }
  q.h.destroy();
});

test("the wide-page resize handler is removed on destroy: mount, destroy, mount leaves one", () => {
  const doc = makeDoc(), handlers = [];
  const win = { innerWidth: 1366, innerHeight: 800, addEventListener(t, f) { if (t === "resize") handlers.push(f); }, removeEventListener(t, f) { const i = handlers.indexOf(f); if (i >= 0) handlers.splice(i, 1); }, open() { return null; }, resizeTo() {}, location: { origin: "https://acme.example", pathname: "/", search: "", assign() {} } };
  const cfg = { ok: true, errors: [], title: "VC", color: "#0a1e44", voice: false, warnings: [], theme: "light", layout: "page", mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE, getHeaders: async () => ({}) }, site: "" };
  const f = async () => resp(200, { threads: [], memory: { items: [] } });
  const a = W.mount(cfg, doc, f, { win, freshMs: 0, nudgeMs: [0, 0], profilePollMs: [] });
  const n = handlers.length; a.destroy();
  assert.ok(handlers.length < n || n === 0 || handlers.length === 0, "the first widget's handlers are gone");
  const before = handlers.length;
  const b = W.mount(cfg, makeDoc(), f, { win, freshMs: 0, nudgeMs: [0, 0], profilePollMs: [] });
  assert.ok(handlers.length === before + 1, "one resize handler for the second widget");
  b.destroy();
  assert.equal(handlers.length, before);
});

test("wide page: Escape from a sheet whose opener is hidden puts focus in the message box", async () => {
  const q = mount({ layout: "page", signed: true, width: 1366 }); q.h.open(); await tick(40);
  const sheet = q.byLabel("Past chats");
  sheet.fire("click");
  q.shadow.fire("keydown", { key: "Escape" });
  assert.ok(q.doc.activeElement === q.input, "focus is in the message box");
  q.h.destroy();
});

test("a starter pressed from the keyboard leaves focus in the message box", async () => {
  const q = mount({ origin: VY }); q.h.open(); await tick();
  q.starters()[1].fire("click"); await tick(40);
  assert.ok(q.doc.activeElement === q.input);
  q.h.destroy();
});

test("wide page: the profile card and sheets share the centred 760 px column with the answers", () => {
  const { css } = mount({ layout: "page", signed: true });
  const line = css.split("\n").find((l) => /@media \(min-width:768px\)/.test(l));
  assert.match(line, /\.asks[^{]*\{[^}]*760px/);
  assert.match(line, /\.facts/);
});
