"use strict";
// 6 Dec 2026: programme cards from the site's own search API under a fresh site-search (hostAction) reply. Fake DOM, no jsdom.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc; this.children = []; this.parentNode = null;
    this.attrs = {}; this.handlers = {}; this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } };
    this.className = ""; this.hidden = false; this.disabled = false; this.value = ""; this._text = "";
    this.scrollTop = 0; this.scrollHeight = 0;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow", this.ownerDocument); return this.shadowRoot; }
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener() {}
  focus() { if (this.ownerDocument) this.ownerDocument.lastFocus = this; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return true; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 380, height: 540, right: 380, bottom: 540 }; }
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
  Object.defineProperty(doc, "cookie", { configurable: true, get() { doc.cookieRead = true; return ""; }, set() { doc.cookieRead = true; } });
  doc.documentElement = new FakeEl("html", doc); doc.documentElement.lang = "en";
  doc.body = new FakeEl("body", doc); doc.documentElement.appendChild(doc.body);
  doc.querySelectorAll = () => [];
  return doc;
}
const resp = (status, body, raw) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => { if (raw) throw new Error("not json"); return body; } });
const byClass = (root, cls) => root.find((n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0);
const allCls = (root, cls) => root.findAll((n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0);
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));

const SITE = "https://dev-new.vidysea.com";
const API = "https://devapinew.vidysea.com/api/v1/exploration/college_results_v2";
const url = (qs) => SITE + "/search?" + qs;
const DE_URL = url("q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
const act = (u) => ({ type: "open", url: u, label: "Bachelor engineering programmes in Germany" });
const H24 = (c) => c.repeat(24);
const uni = (i, extra) => Object.assign({ id: H24("a"), slug: "uni-" + i, name: "University " + i, city: "Berlin", country: "Germany", courses: [{ course_id: H24("b"), course_slug: "course-" + i, course_name: "BEng Course " + i, program_fees_international: "9000 EUR", costs: { fees: "0 EUR" } }] }, extra || {});
const searchBody = (unis, total) => ({ success: true, message: "ok", data: { universities: unis, total: total === undefined ? 42 : total } });

// searchImpl: (url, init) => response for the API call; chat replies carry the hostAction.
function setup(opts) {
  opts = opts || {};
  const doc = makeDoc();
  const calls = [];
  const win = { innerWidth: 1280, innerHeight: 800, handlers: {}, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {} };
  const loc = { origin: opts.origin || SITE, pathname: opts.path || "/", assigned: [], assign(u) { this.assigned.push(u); } };
  win.location = loc;
  win.history = { pushed: [], pushState(s, t, u) { this.pushed.push(u); } };
  if (opts.sessionStorage) win.sessionStorage = opts.sessionStorage;
  const fetchImpl = async (u, init) => {
    if (u === API || String(u).indexOf("/api/v1/exploration/") >= 0) { calls.push({ url: u, init }); return opts.search ? opts.search(u, init) : resp(200, searchBody([uni(1), uni(2), uni(3), uni(4)])); }
    if (String(u).endsWith("/history")) return opts.history ? opts.history() : resp(200, { turns: [] });
    return resp(200, Object.assign({ state: "ok", message: opts.message || "Germany has many public universities.", claims: [], sources: [], hostAction: opts.act === undefined ? act(DE_URL) : opts.act }, opts.reply || {}));
  };
  const cfg = { ok: true, errors: [], mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", title: "Career Counsellor", color: "#1f5fbf", voice: false, site: "acme" };
  if (!opts.sideBySide) cfg.sideBySide = false; // 22 Dec: these cards are the chat's own search; it is made only with side by side off (the tests at the end turn it on)
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0] });
  const shadow = h.host.shadowRoot;
  const q = { h, doc, win, loc, calls, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA") };
  return q;
}
async function send(q, text) {
  q.input.value = text;
  q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await tick(30);
}
const cardsOf = (q) => allCls(q.log, "prog");
const noCards = (q) => assert.equal(byClass(q.log, "progs"), null);
const linksOf = (n) => n.findAll((x) => x.tagName === "A");

test("valid hostAction on dev-new: one fetch with the exact URL and body, 3 cards with the right text and links", async () => {
  const q = setup();
  q.h.open(); await send(q, "i want btech from germany");
  assert.equal(q.calls.length, 1);
  const c = q.calls[0];
  assert.equal(c.url, API);
  assert.deepEqual(JSON.parse(c.init.body), { user_question: "Bachelor engineering programmes in Germany", cache_enabled: true, filters: { countries: ["Germany"], degree_level: ["Bachelor"] }, page: 1, scope: "worldwide" });
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.credentials, "omit");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.equal(c.init.redirect, "error", "a redirect to another host is refused");
  assert.equal(c.init.cache, "no-store");
  assert.ok(!Object.keys(c.init.headers).some((k) => /authorization/i.test(k)));
  assert.ok(!JSON.stringify(c.init).includes("i want btech"), "the student's own text is never sent");
  assert.equal(q.doc.cookieRead, undefined);
  const cards = cardsOf(q);
  assert.equal(cards.length, 3);
  assert.match(q.log.textContent, /From Vidysea search/);
  assert.match(cards[0].textContent, /BEng Course 1/);
  assert.match(cards[0].textContent, /University 1 · Berlin, Germany/);
  assert.ok(!/EUR|9000/.test(cards[0].textContent), "no fee on a card");
  assert.doesNotMatch(q.log.textContent, /University 4/);
  const a = linksOf(cards[0])[0];
  assert.equal(a.textContent, "View");
  assert.equal(a.href, SITE + "/course/" + H24("b") + "/course-1");
  assert.equal(a.target, undefined, "same tab");
  const all = linksOf(q.log).find((x) => /See all 42 on the site/.test(x.textContent));
  assert.ok(all);
  assert.equal(all.href, DE_URL);
  q.h.destroy();
});

test("no degree_level in the hostAction: the key is omitted; Hindi reply gets the Hindi heading; on /search no See-all link", async () => {
  const q = setup({ path: "/search", act: act(url("q=Engineering%20programmes%20in%20Germany&countries=Germany")), message: "जर्मनी में कई विश्वविद्यालय हैं।" });
  q.h.open(); await send(q, "hi");
  assert.deepEqual(JSON.parse(q.calls[0].init.body).filters, { countries: ["Germany"] });
  assert.match(q.log.textContent, /Vidysea खोज से/);
  assert.match(q.log.textContent, /Shown on this page/);
  assert.equal(linksOf(q.log).filter((x) => /See all/.test(x.textContent)).length, 0);
  assert.equal(cardsOf(q).length, 3);
  q.h.destroy();
});

test("another page origin: no search fetch and nothing shown", async () => {
  const other = "https://example.org";
  const q = setup({ origin: other, act: act(other + "/search?q=Engineering&countries=Germany") });
  q.h.open(); await send(q, "hi");
  assert.equal(q.calls.length, 0);
  noCards(q);
  q.h.destroy();
});

test("invalid q / countries / degree_level in the hostAction URL: no fetch", async () => {
  const bad = [
    "q=%3Cimg%3E&countries=Germany", "q=" + "a".repeat(121) + "&countries=Germany", "q=&countries=Germany", "countries=Germany",
    "q=Eng&countries=Germ4ny", "q=Eng&countries=G", "q=Eng", "q=Eng&countries=Germany&countries=France",
    "q=Eng&countries=Germany&degree_level=bachelor", "q=Eng&countries=Germany&degree_level=PhD", "q=Eng&countries=Germany&degree_level=Bachelor&degree_level=Master",
    "q=Eng&q=Two&countries=Germany",
  ];
  for (const qs of bad) {
    const q = setup({ act: act(url(qs)) });
    q.h.open(); await send(q, "hi");
    assert.equal(q.calls.length, 0, qs);
    noCards(q);
    q.h.destroy();
  }
});

test("hostile response values: plain text, no link, fee omitted", async () => {
  const hostile = uni(1, {
    id: H24("a"), slug: "javascript:alert(1)", name: "<img src=x onerror=alert(1)>",
    courses: [{ course_id: "zzzz", course_slug: "javascript:alert(1)", course_name: "<img onerror=alert(2)>" + "x".repeat(300), program_fees_international: "F".repeat(500), costs: { fees: "NA" } }],
  });
  const q = setup({ search: () => resp(200, searchBody([hostile], "many")) });
  q.h.open(); await send(q, "hi");
  const cards = cardsOf(q);
  assert.equal(cards.length, 1);
  const t = cards[0].textContent;
  assert.match(t, /<img onerror=alert\(2\)>/, "kept as text");
  assert.ok(!/F{41}/.test(t), "long fee omitted");
  assert.ok(t.length < 400, "names truncated");
  assert.equal(linksOf(cards[0]).length, 0, "no link");
  assert.equal(q.log.findAll((n) => n.tagName === "IMG").length, 0);
  assert.equal(linksOf(q.log).filter((x) => /See all/.test(x.textContent)).length, 0, "total is not a number");
  q.h.destroy();
});

test("real values from the live search (6 Dec): slugs with capitals link, no fee is shown, an empty course slug links the university", async () => {
  const a = uni(1, { slug: "German-Sport-University-Cologne-Cologne", courses: [{ course_id: H24("b"), course_slug: "", course_name: "C1", program_fees_international: "0", costs: { fees: "0 EUR" } }] });
  const b = uni(2, { courses: [{ course_id: H24("c"), course_slug: "Nrnberg-Bachelor-of-Engineering", course_name: "C2", program_fees_international: "500", costs: { fees: "586.4 EUR" } }] });
  const c = uni(3, { courses: [{ course_id: H24("d"), course_slug: "", course_name: "C3", program_fees_international: "NA", costs: { fees: "NA NA" } }] });
  const q = setup({ search: () => resp(200, searchBody([a, b, c])) });
  q.h.open(); await send(q, "i want btech from germany");
  const cards = cardsOf(q);
  assert.deepEqual(cards.map((x) => linksOf(x)[0].href), [
    SITE + "/university/" + H24("a") + "/German-Sport-University-Cologne-Cologne",
    SITE + "/course/" + H24("c") + "/Nrnberg-Bachelor-of-Engineering",
    SITE + "/university/" + H24("a") + "/uni-3",
  ]);
  for (const x of cards) assert.ok(!/EUR|NA|500|586/.test(x.textContent), x.textContent);
});

test("fetch rejects / 500 / non-JSON / empty universities / junk: no cards and the chat still works", async () => {
  const cases = [
    () => { throw new Error("network"); },
    () => resp(500, {}),
    () => resp(200, null, true),
    () => resp(200, searchBody([])),
    () => resp(200, { data: "x" }),
    () => resp(200, searchBody([null, 5, "x", [], { name: 1 }])),
  ];
  for (const search of cases) {
    const q = setup({ search });
    q.h.open(); await send(q, "hi");
    assert.equal(q.calls.length, 1);
    noCards(q);
    assert.match(q.log.textContent, /Germany has many public universities/);
    await send(q, "again");
    assert.match(q.log.textContent, /again/);
    q.h.destroy();
  }
});

test("a reply replayed from history is drawn with no search fetch", async () => {
  const q = setup({ history: () => resp(200, { turns: [{ q: "btech germany", a: "Old answer", state: "ok", hostAction: act(DE_URL) }] }) });
  q.h.open(); await tick(30);
  assert.equal(q.calls.length, 0);
  noCards(q);
  q.h.destroy();
});

test("when the page is leaving (location.assign), no search fetch; a page that stays gets the cards once", async () => {
  const store = new Map([["vc-guest-chat", "abcdefghijklmnopqrstuvwx"]]);
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  const q = setup({ sessionStorage: storage, path: "/" });
  q.h.open(); await send(q, "hi");
  assert.deepEqual(q.loc.assigned, [DE_URL]);
  assert.equal(q.calls.length, 0);
  q.h.destroy();
  const s = setup({ path: "/" }); // no guest chat id: the page stays
  s.h.open(); await send(s, "hi");
  assert.deepEqual(s.loc.assigned, []);
  assert.equal(s.calls.length, 1);
  assert.equal(cardsOf(s).length, 3);
  s.h.destroy();
});

test("review 6 Dec: a search answer that lands after the chat was closed adds no cards", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const q = setup({ search: async () => { await gate; return resp(200, searchBody([uni(1)])); } });
  q.h.open(); await send(q, "i want btech from germany");
  assert.equal(q.calls.length, 1);
  byClass(q.shadow, "panel").hidden = true;
  release(); await tick(30);
  noCards(q);
});

// ---- Save from a programme card (D-178): the student's own browser, the student's own site login, a confirm and a press. Off unless the page was
// opened with ?vc_save=1 on the dev site, until the first real press is checked.
const FAV = "https://devapinew.vidysea.com/api/v1/student/favourites/";
const JWT = "aaaa.bbbb.cccc";
function savePage(o) {
  o = Object.assign({ search: "?vc_save=1", cookie: "theme=x; access_token=" + JWT, signed: true, origin: SITE, fav: () => resp(201, { id: "x" }), unis: [uni(1)] }, o || {});
  const doc = makeDoc(), all = [], favCalls = [];
  let cookie = o.cookie, reads = 0;
  Object.defineProperty(doc, "cookie", { configurable: true, get() { reads += 1; return cookie; }, set() { throw new Error("cookie write"); } });
  const win = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} },
    location: { origin: o.origin, pathname: "/search", search: o.search, assign() {} } };
  const fetchImpl = async (u, init) => {
    all.push({ u: String(u), init });
    if (String(u).indexOf("/student/favourites") >= 0) { favCalls.push({ url: u, init }); return o.fav(u, init); }
    if (String(u).indexOf("/api/v1/exploration/") >= 0) return resp(200, searchBody(o.unis));
    if (u === "/student/vc-token") return resp(200, { token: "site.tok.A", expiresAt: new Date(Date.now() + 600000).toISOString(), studentId: "stu-1" });
    if (String(u).endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (String(u).endsWith("/threads")) return init && init.method === "POST" ? resp(201, { threadId: "owned-1" }) : resp(200, { threads: [] });
    return resp(200, { state: "ok", message: o.message || "Germany has many public universities.", claims: [], sources: [], hostAction: act(DE_URL) });
  };
  const base = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float", sideBySide: false }; // Save sits on the chat's own cards
  const cfg = o.signed
    ? Object.assign(base, { mode: "token", key: "", turnUrl: "", tokenUrl: "/student/vc-token", apiBase: "https://vc.example.org", voiceProxy: "", site: "" })
    : Object.assign(base, { mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", site: "acme" });
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  const q = { h, doc, win, all, favCalls, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA"), reads: () => reads, setCookie: (v) => { cookie = v; } };
  q.btn = (label) => q.log.find((n) => n.tagName === "BUTTON" && n.textContent === label && !n.hidden);
  q.press = async (label) => { const b = q.btn(label); assert.ok(b, "button " + label); b.fire("click"); await tick(20); };
  q.ask = async () => { h.open(); await tick(30); await send(q, "i want btech from germany"); await tick(30); };
  return q;
}
test("save: Save asks first, and only the confirm press sends one call with exactly the closed fields and the site login", async () => {
  const q = savePage(); await q.ask();
  assert.ok(q.btn("Save")); assert.equal(q.reads(), 0, "the login is not read to draw a card");
  await q.press("Save");
  assert.equal(q.favCalls.length, 0); assert.equal(q.reads(), 0);
  assert.match(q.log.textContent, /Save "BEng Course 1" to your favourites on Vidysea\?/);
  await q.press("Yes, save");
  assert.equal(q.favCalls.length, 1);
  const { url: u, init } = q.favCalls[0];
  assert.equal(u, FAV); assert.equal(init.method, "POST"); assert.equal(init.headers.Authorization, "Bearer " + JWT);
  assert.equal(init.credentials, "omit"); assert.equal(init.redirect, "error"); assert.equal(init.cache, "no-store");
  assert.deepEqual(JSON.parse(init.body), { item_type: "course", item_id: H24("b"), item_name: "BEng Course 1", university_id: H24("a"), university_name: "University 1" });
  assert.match(q.log.textContent, /Saved to your favourites/);
  assert.equal(q.btn("Save"), null); assert.equal(q.btn("Yes, save"), null);
});
test("save: Cancel sends nothing and brings Save back", async () => {
  const q = savePage(); await q.ask(); await q.press("Save"); await q.press("Cancel");
  assert.equal(q.favCalls.length, 0); assert.equal(q.reads(), 0); assert.ok(q.btn("Save"));
});
test("save: two fast presses on the confirm send one call", async () => {
  const q = savePage(); await q.ask(); await q.press("Save");
  const b = q.btn("Yes, save"); b.fire("click"); b.fire("click"); await tick(20);
  assert.equal(q.favCalls.length, 1);
});
test("save: no Save button for a guest, without the switch, or on another site; the login is never read", async () => {
  for (const o of [{ signed: false }, { search: "" }, { search: "?vc_save=0" }, { origin: "https://evil.example" }]) {
    const q = savePage(o); await q.ask();
    assert.equal(q.btn("Save"), null, JSON.stringify(o)); assert.equal(q.reads(), 0);
  }
});
test("save: no login, two different logins or a malformed one sends nothing and asks to sign in", async () => {
  for (const cookie of ["", "access_token=", "access_token=" + JWT + "; access_token=dddd.eeee.ffff", "access_token=not a token", "access_token=a.b.c\nX", "xaccess_token=" + JWT]) {
    const q = savePage({ cookie }); await q.ask(); await q.press("Save"); await q.press("Yes, save");
    assert.equal(q.favCalls.length, 0, JSON.stringify(cookie)); assert.match(q.log.textContent, /Sign in on the site/);
  }
});
test("save: each answer of the site gets its own plain line; a failure never says saved", async () => {
  const cases = [[200, /Saved to your favourites/], [409, /Already in your favourites/], [401, /Sign in on the site/], [403, /Could not save here/], [500, /did not answer/], [422, /Could not save here/]];
  for (const [status, re] of cases) {
    const q = savePage({ fav: () => resp(status, {}) }); await q.ask(); await q.press("Save"); await q.press("Yes, save");
    assert.match(q.log.textContent, re, String(status));
    if (status >= 400) assert.doesNotMatch(q.log.textContent, /Saved to/);
  }
  const q = savePage({ fav: () => { throw new Error("offline"); } }); await q.ask(); await q.press("Save"); await q.press("Yes, save");
  assert.match(q.log.textContent, /did not answer.*Check your favourites/);
  assert.doesNotMatch(q.log.textContent, /Saved to/);
});
test("save: the keyboard focus follows the buttons and one status line keeps its place", async () => {
  const q = savePage(); await q.ask();
  const status = () => allCls(q.log, "saverow").map((r) => r.find((n) => n.getAttribute("role") === "status"));
  const before = status(); assert.equal(before.length, 1);
  await q.press("Save"); assert.equal(q.doc.lastFocus, q.btn("Yes, save"));
  await q.press("Cancel"); assert.equal(q.doc.lastFocus, q.btn("Save"));
  await q.press("Save"); await q.press("Yes, save");
  assert.deepEqual(status(), before, "the same node"); assert.equal(before[0].textContent, "Saved to your favourites.");
});
test("save: a site that never answers is given up after 10 s and says so; a window closed meanwhile shows nothing", async () => {
  const real = global.setTimeout;
  global.setTimeout = (fn, ms, ...a) => real(fn, ms === 10000 ? 5 : ms, ...a);
  try {
    let signal; const hang = (u, init) => { signal = init.signal; return new Promise(() => {}); };
    const q = savePage({ fav: hang }); await q.ask(); await q.press("Save"); await q.press("Yes, save"); await tick(30);
    assert.equal(signal.aborted, true); assert.match(q.log.textContent, /did not answer/);
    const d = savePage({ fav: hang }); await d.ask(); await d.press("Save");
    const log = d.log; d.btn("Yes, save").fire("click"); d.h.destroy(); await tick(30);
    assert.doesNotMatch(log.textContent, /did not answer/);
  } finally { global.setTimeout = real; }
});
test("save: a card titled with a course that has no valid id offers no Save for the university", async () => {
  const q = savePage({ unis: [uni(1, { courses: [{ course_id: "x", course_slug: "s", course_name: "MBA" }] })] }); await q.ask();
  assert.equal(q.btn("Save"), null);
});
test("save: the site login reaches no VC call, no console line and no text in the chat", async () => {
  const said = []; const old = console.warn; console.warn = (...a) => said.push(a.join(" "));
  try {
    const q = savePage({ fav: () => { throw new Error("bad " + JWT); } }); await q.ask(); await q.press("Save"); await q.press("Yes, save"); await send(q, "thanks");
    for (const c of q.all) if (c.u !== FAV) assert.equal(JSON.stringify(c).indexOf(JWT), -1, c.u);
    assert.equal(q.shadow.textContent.indexOf(JWT), -1); assert.equal(said.join("|").indexOf(JWT), -1);
  } finally { console.warn = old; }
});
test("save: a card with no valid id has no Save; a university-only card saves the university", async () => {
  const q = savePage({ unis: [uni(1, { id: "x", courses: [{ course_id: "../x", course_slug: "s", course_name: "Bad" }] })] }); await q.ask();
  assert.equal(q.btn("Save"), null);
  const p = savePage({ unis: [uni(2, { courses: [] })] }); await p.ask(); await p.press("Save"); await p.press("Yes, save");
  assert.deepEqual(JSON.parse(p.favCalls[0].init.body), { item_type: "university", item_id: H24("a"), item_name: "University 2" });
});
test("save: the lines are in Hindi under a Hindi reply", async () => {
  const q = savePage({ message: "जर्मनी में कई विश्वविद्यालय हैं।" }); await q.ask(); await q.press("सेव करें"); await q.press("हाँ, सेव करें");
  assert.match(q.log.textContent, /पसंदीदा में सेव हो गया/);
});

// ---- 22 Dec 2026 (side by side): what the open page shows, read from the page itself ----
const { pageNode: h, searchPage, attachPage } = require("./stub-server.js");
// The shared PageState shape written out again (the schema file is TypeScript and this package has no build): exact keys, exact limits.
const okText = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max && v === v.trim() && !/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\ufff9-\ufffb]/.test(v);
const only = (o, keys) => Object.keys(o).every((k) => keys.includes(k));
const validPage = (p) => only(p, ["v", "at", "state", "q", "filters", "shown", "more", "rows", "compare"]) && p.v === 1 && ["search", "compare", "shortlist", "other"].includes(p.at) &&
  ["loading", "ready", "empty", "error", "unreadable"].includes(p.state) && (!("q" in p) || okText(p.q, 200)) && (!("more" in p) || typeof p.more === "boolean") &&
  (!("filters" in p) || (p.filters.length <= 12 && p.filters.every((f) => only(f, ["k", "v"]) && /^[a-z_]{1,40}$/.test(f.k) && okText(f.v, 120)))) &&
  (!("shown" in p) || (Number.isInteger(p.shown) && p.shown >= 0 && p.shown <= 200)) &&
  (!("rows" in p) || (p.rows.length <= 8 && p.rows.every((r) => only(r, ["name", "city", "rank", "fee"]) && okText(r.name, 120) && (!("city" in r) || okText(r.city, 80)) && (!("rank" in r) || okText(r.rank, 40)) && (!("fee" in r) || okText(r.fee, 60))))) &&
  (!("compare" in p) || (p.compare.length <= 8 && p.compare.every((c) => only(c, ["name", "uni"]) && okText(c.name, 120) && (!("uni" in c) || okText(c.uni, 120)))));
const at = (path, search) => ({ location: { origin: SITE, pathname: path, search: search || "" } });
const read = (page, search, path) => {
  const p = W.readPageSnapshot(attachPage({}, page), at(path || "/search", search === undefined ? "?q=btech%20in%20germany" : search));
  if (p) { assert.ok(validPage(p), "the shared shape accepts it: " + JSON.stringify(p)); assert.ok(JSON.stringify(p).length <= W.PAGE_STATE_MAX_CHARS); }
  return p;
};
const uniCards = (n, extra) => Array.from({ length: n }, (_, i) => Object.assign({ name: "University " + (i + 1) }, extra));

test("side by side: a finished results page is read as names, places and ranks, with no fee, id, link or total", () => {
  const p = read(searchPage({ cards: [{ name: "Technical University of Test", shownName: "Technical Univ...", city: "Regensburg, Germany", rank: "154 (2024)" }, { name: "Second University", city: "Berlin, Germany" }] }));
  assert.deepEqual(p, { v: 1, at: "search", state: "ready", q: "btech in germany", shown: 2, rows: [
    { name: "Technical University of Test", city: "Regensburg, Germany", rank: "154 (2024)" }, { name: "Second University", city: "Berlin, Germany", rank: "Not ranked" }] });
});

test("side by side: 24 cards are counted, 8 are named, and more is said only when the page offers more", () => {
  const p = read(searchPage({ cards: uniCards(24), more: true }));
  assert.equal(p.shown, 24); assert.equal(p.rows.length, 8); assert.equal(p.more, true); assert.ok(!("total" in p));
  assert.equal("more" in read(searchPage({ cards: uniCards(3) })), false);
});

test("side by side: the filters are the address keys without q, paging, ids and the site's own menu keys; | stays in the value", () => {
  const p = read(searchPage({ cards: uniCards(1) }), "?q=btech&through_scanner=1&countries=Germany%7CCanada&degree_level=Bachelor&page=2&tab=x&section=y&course_ids=aa&university_id=" + H24("a") + "&Odd-Key=1&city=");
  assert.deepEqual(p.filters, [{ k: "countries", v: "Germany|Canada" }, { k: "degree_level", v: "Bachelor" }]);
});

// The address the site's MBBS form builds (LeadForm.tsx): what the student typed into the form, and a sentence made of it.
const MBBS_INDIA = "?q=" + encodeURIComponent("top MBBS colleges in India for NEET score 612 SC category Bihar domicile") + "&mbbs=1&destination=india&neet_score=612&category=SC&state=Bihar&gender=Female";
const MBBS_ABROAD = "?q=" + encodeURIComponent("top MBBS colleges in Georgia for NEET rank 41000 OBC category Bihar domicile budget 5 lakh per year") + "&mbbs=1&destination=abroad&neet_rank=41000&category=OBC&state=Bihar&gender=Male&budget_idx=2&countries=Georgia";
test("side by side: what the student typed into the site's MBBS form is never part of the page state, neither its keys nor the sentence it writes", () => {
  const typed = /612|41000|SC\b|OBC|Bihar|Male|Female|neet|gender|category|domicile|budget/i;
  const india = read(searchPage({ neet: ["AIIMS"] }), MBBS_INDIA);
  assert.doesNotMatch(JSON.stringify(india), typed); assert.equal("q" in india || "filters" in india, false);
  const abroad = read(searchPage({ cards: uniCards(2) }), MBBS_ABROAD);
  assert.doesNotMatch(JSON.stringify(abroad), typed); assert.deepEqual(abroad.filters, [{ k: "countries", v: "Georgia" }]); assert.equal(abroad.shown, 2, "the page itself is still read");
  // the site's own "reset filters" takes the keys away and leaves the sentence; its chips take one key away and leave the rest
  const reset = read(searchPage({ cards: uniCards(2) }), MBBS_ABROAD.slice(0, MBBS_ABROAD.indexOf("&"))); assert.equal("q" in reset, false); assert.doesNotMatch(JSON.stringify(reset), typed);
  const chip = read(searchPage({ cards: uniCards(2) }), MBBS_ABROAD.replace("&mbbs=1", "")); assert.doesNotMatch(JSON.stringify(chip), typed);
  assert.equal(read(searchPage({ cards: uniCards(1) }), "?q=top%20MBBS%20colleges%20in%20Georgia").q, "top MBBS colleges in Georgia", "the student's own words stay");
});

test("side by side: only the filters of the site's own filter window are read; click tracking and unknown keys are not", () => {
  const p = read(searchPage({ cards: uniCards(1) }), "?q=old&utm_source=mail&fbclid=IwAR0abc&gclid=Cj0K&email=a&name=Riya&budget=9&countries=Germany&university_type=Public%7CPrivate&qs_ranking=1-100&intakes=winter&locations=Berlin");
  assert.deepEqual(p.filters, [{ k: "countries", v: "Germany" }, { k: "university_type", v: "Public|Private" }, { k: "qs_ranking", v: "1-100" }, { k: "intakes", v: "winter" }, { k: "locations", v: "Berlin" }]);
});

test("side by side: the finished India NEET page is open but not readable; it is not a page that still loads", () => {
  assert.equal(read(searchPage({ neet: ["AIIMS Patna"] }), MBBS_INDIA).state, "unreadable");
  assert.equal(read(searchPage({ neet: ["AIIMS Patna"] })).state, "unreadable", "by its heading too");
  assert.equal(read(searchPage({}), MBBS_INDIA).state, "unreadable", "that address never gets a results column");
  assert.equal(read(searchPage({ loading: true }), MBBS_ABROAD).state, "loading", "the abroad list is an ordinary results page");
});

test("side by side: only the search's own Retry says the page failed; another button with the same icon does not", () => {
  const icon = () => h("svg", { class: "lucide lucide-refresh-cw" });
  for (const other of [h("button", { type: "button", "aria-label": "Refresh notifications" }, icon()), h("button", { type: "button" }, icon(), "Refresh"), h("button", { type: "button", "aria-label": "Retry the translation" }, icon())])
    assert.equal(read(h("main", {}, other)).state, "loading");
  for (const label of [true, "दोबारा कोशिश करें", "Erneut versuchen", "Opnieuw proberen"]) assert.equal(read(searchPage({ error: label })).state, "error", String(label)); // the site's four languages
});

test("side by side: loading is the missing column or the page's own loading heading, never ready and never empty", () => {
  for (const page of [searchPage({ loading: true }), searchPage({ loading: true, column: true }), searchPage({}), searchPage({ column: true, spin: true })])
    assert.equal(read(page).state, "loading");
  const arriving = read(searchPage({ cards: uniCards(3), spin: true }));
  assert.equal(arriving.state, "loading"); assert.equal(arriving.shown, 3); assert.equal(arriving.more, true);
});

test("side by side: pulsing placeholders and the summary skeleton do not hold back a ready page", () => {
  assert.equal(read(searchPage({ cards: uniCards(1) })).state, "ready");
});

test("side by side: error, empty (three forms), and the sign-up wall", () => {
  assert.equal(read(searchPage({ error: true })).state, "error");
  assert.equal(read(searchPage({ column: true })).state, "empty");
  assert.equal(read(searchPage({ noResults: "asdf qwer" })).state, "empty");
  assert.equal(read(searchPage({ engine: true })).state, "empty");
  assert.equal(read(searchPage({ gate: true })).state, "unreadable");
  assert.equal(read(searchPage({ gate: true, column: true })).state, "unreadable", "behind the wall is not the same as nothing found");
  for (const p of [read(searchPage({ error: true })), read(searchPage({ column: true }))]) assert.equal("shown" in p || "rows" in p, false);
});

test("side by side: hidden cards are not read; cards under an open filter window (aria-hidden page) are", () => {
  const p = read(searchPage({ cards: [{ name: "Shown University" }, { name: "Gone University", gone: true }, { name: "Unseen University", unseen: true }] }));
  assert.equal(p.shown, 1); assert.deepEqual(p.rows.map((r) => r.name), ["Shown University"]);
  const under = h("div", { "aria-hidden": "true" }, searchPage({ cards: uniCards(2) }));
  assert.equal(read(under).shown, 2);
});

test("side by side: a labelled fee on a card is read as it stands; another ranking list is not called the QS rank", () => {
  const p = read(searchPage({ cards: [{ name: "A", fee: "EUR 3,000 a year" }, { name: "B", rank: "5 (2025)", rankLabel: "Times Ranking" }] }));
  assert.equal(p.rows[0].fee, "EUR 3,000 a year"); assert.equal("fee" in p.rows[1], false); assert.equal("rank" in p.rows[1], false);
});

test("side by side: page text is cut and cleaned, Hindi joiners stay, and the state stays under its size limit", () => {
  const hindi = "\u0932\u0915\u094d\u200d\u0937\u094d\u092e\u0940 \u092f\u0942\u0928\u093f\u0935\u0930\u094d\u0938\u093f\u091f\u0940";
  const p = read(searchPage({ cards: [{ name: "Uni\u202eversity\u0000 of\n  Test" }, { name: hindi }, { name: "N".repeat(500), city: "C".repeat(500) }, { name: "\u200b\u00ad" }] }), "?q=" + encodeURIComponent("w ".repeat(300)));
  assert.equal(p.rows[0].name, "University of Test"); assert.equal(p.rows[1].name, hindi);
  assert.equal(p.rows[2].name.length, 120); assert.equal(p.rows[2].city.length, 80); assert.equal(p.rows.length, 3); assert.equal(p.shown, 4);
  assert.ok(p.q.length <= 200);
  const many = "?q=" + "a".repeat(200) + ["countries", "states", "cities", "locations", "degree_level", "programme_level", "programs", "durations", "university_type", "qs_ranking", "acceptance_rate", "intakes"].map((k) => "&" + k + "=" + "v".repeat(120)).join("");
  const big = read(searchPage({ cards: uniCards(8, { name: "N".repeat(120), city: "C".repeat(80), rank: "R".repeat(40), fee: "9".repeat(60) }) }), many);
  assert.ok(big.rows.length < 8 && big.rows.length > 0, "rows give way first"); assert.equal(big.shown, 8); assert.equal(big.filters.length, 12);
});

test("side by side: cards whose names cannot be read make the page unreadable, not empty", () => {
  const p = read(searchPage({ cards: [{ name: "", title: null }] }));
  assert.equal(p.state, "unreadable"); assert.equal(p.shown, 1);
});

const compareRow = (uni, course) => h("tr", {}, h("td", {}, h("input", { type: "checkbox" })), h("td", {}, h("div", {}, h("p", { translate: "no" }, uni), h("p", { translate: "no" }, course))), h("td", {}, "EUR 100"));
test("side by side: the compare pages give programme and university names, or say they cannot be read", () => {
  const table = (...rows) => h("main", {}, h("table", {}, h("tbody", { class: "dos-table-body" }, ...rows)));
  for (const path of ["/course-compare", "/college-compare", "/course-compare/"]) {
    assert.deepEqual(read(table(compareRow("Test University", "MSc Data"), compareRow("Other University", "MSc AI")), "?course_ids=" + H24("a"), path),
      { v: 1, at: "compare", state: "ready", compare: [{ name: "MSc Data", uni: "Test University" }, { name: "MSc AI", uni: "Other University" }] });
  }
  assert.equal(read(table(h("tr", { "aria-hidden": "true" }, h("td", {}, ""))), "", "/course-compare").state, "loading");
  assert.equal(read(table(h("tr", {}, h("td", {}, "No results."))), "", "/course-compare").state, "unreadable");
  assert.equal(read(h("main", {}, h("p", {}, "Log in to compare programmes & colleges")), "", "/college-compare").state, "unreadable");
});

const shortlistPage = (n) => {
  const row = (i) => h("tr", {}, h("td", {}, h("p", { class: "font14r" }, "MSc Course " + i)), h("td", {}, h("p", { class: "font14r" }, "University " + i)));
  const grid = h("div", { class: "comm-box" }, h("table", { class: "table-box" }, h("tbody", { class: "table-body" }, ...Array.from({ length: n }, (_, i) => row(i + 1)))));
  grid.classList = { contains: (c) => (" " + grid.attrs.class + " ").includes(" " + c + " ") };
  return h("main", {}, h("section", { id: "shortlist-scope" }, h("div", {}, h("div", {}, h("h3", {}, "Your Shortlist (" + n + ")"), h("p", {}, "Programmes you added yourself."))), grid));
};
test("side by side: visible shortlist rows are read on both shortlist pages; without them the page is just another page", () => {
  for (const path of ["/student/shortlisted-programmes", "/student/journey-details"]) {
    assert.deepEqual(read(shortlistPage(2), "?section=shortlisted", path), { v: 1, at: "shortlist", state: "ready", shown: 2, rows: [{ name: "MSc Course 1, University 1" }, { name: "MSc Course 2, University 2" }] });
    assert.deepEqual(read(h("main", {}), "", path), { v: 1, at: "other", state: "unreadable" });
  }
});

test("side by side: any other page gives its kind only (no address, no words, no field), and a page that cannot be read gives nothing", () => {
  const p = read(h("main", {}, h("h1", {}, "My report"), h("input", { type: "text", value: "SECRET-FIELD" })), "?token=SECRET&q=SECRET", "/my-report");
  assert.deepEqual(p, { v: 1, at: "other", state: "unreadable" });
  assert.ok(!JSON.stringify(read(searchPage({ cards: uniCards(1), box: "SECRET-FIELD" }))).includes("SECRET"));
  assert.equal(W.readPageSnapshot(null, null), null);
  assert.equal(W.readPageSnapshot({ querySelectorAll() { throw new Error("no"); } }, at("/search")).state, "loading");
});
