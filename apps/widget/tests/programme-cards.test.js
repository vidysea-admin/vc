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
  const base = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float" };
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
