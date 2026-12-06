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
  focus() {}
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
  Object.defineProperty(doc, "cookie", { get() { doc.cookieRead = true; return ""; }, set() { doc.cookieRead = true; } });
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
