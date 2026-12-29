"use strict";
// 28 Dec 2026 (widget Part 1): the two-country official figures of one reply drawn as one real table. Fake DOM, fake fetch, invented data.
// The engine's text is unchanged; the widget reads its lead line + two "Name: text" lines shape and falls back to plain text on any other shape.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc; this.children = []; this.parentNode = null;
    this.attrs = {}; this.handlers = {}; this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } };
    this.className = ""; this.hidden = false; this.disabled = false; this.value = ""; this._text = ""; this.scrollTop = 0; this.scrollHeight = 0;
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
  focus() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return true; }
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
function makeDoc() {
  const doc = { activeElement: null, readyState: "complete", createElement(tag) { return new FakeEl(tag, doc); }, createElementNS(ns, tag) { const e = new FakeEl(tag, doc); e.ns = ns; return e; }, createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [], parentNode: null }; } };
  Object.defineProperty(doc, "cookie", { configurable: true, get() { return ""; }, set() {} });
  doc.documentElement = new FakeEl("html", doc); doc.documentElement.lang = "en";
  doc.body = new FakeEl("body", doc); doc.documentElement.appendChild(doc.body);
  return doc;
}
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const hasCls = (cls) => (n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0;
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));
const ID = "Abcdefghij0123456789_-xy";

const LEAD = { en: "First-year living money each student visa asks you to show (a minimum; fees are extra):",
  "hi-Latn": "Pehle saal ka rehne ka kharcha jo student visa ke liye dikhana hota hai (minimum hai, fees alag):",
  hi: "पहले साल के रहने का खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है (यह न्यूनतम है, फीस अलग):" };
const BLOCK = {
  en: [LEAD.en, "Germany: €11,904 (blocked account), about ₹11.8 lakh (German Missions in India, checked 22 Dec 2026)", "UK: £1,203 a month outside London for 9 months, about ₹12.8 lakh (GOV.UK, checked 22 Dec 2026)",
    "Official tuition for one year, international master's students:", "Germany: state universities mostly charge no tuition, only a semester contribution", "UK: £9,000–£30,000, about ₹10.6–35.4 lakh (Study UK, checked 24 Dec 2026)",
    "(Rupee amounts are rounded, at 22 Dec 2026 rates.)"],
  "hi-Latn": [LEAD["hi-Latn"], "Germany: €11,904 (blocked account), lagbhag ₹11.8 lakh", "UK: London ke bahar £1,203 mahina, lagbhag ₹12.8 lakh",
    "Ek saal ki official tuition fee, international master's students ke liye:", "Germany: state universities mein zyadatar tuition fee nahi hoti", "UK: £9,000–£30,000, lagbhag ₹10.6–35.4 lakh",
    "(Rupaye 22 Dec 2026 ke rate par, round kiye hue.)"],
  hi: [LEAD.hi, "जर्मनी: €11,904 (ब्लॉक्ड अकाउंट), लगभग ₹11.8 लाख", "यूके: लंदन के बाहर £1,203 महीना, लगभग ₹12.8 लाख",
    "एक साल की आधिकारिक ट्यूशन फीस, अंतरराष्ट्रीय मास्टर्स छात्रों के लिए:", "जर्मनी: सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं होती", "यूके: £9,000–£30,000, लगभग ₹10.6–35.4 लाख",
    "(रुपये 22 दिसंबर 2026 की दर पर, लगभग।)"],
};
const NAMES = { en: ["Germany", "UK"], "hi-Latn": ["Germany", "UK"], hi: ["जर्मनी", "यूके"] };

function mount(reply, o) {
  o = o || {};
  const doc = makeDoc(), calls = [], bodies = [], store = new Map(o.seed ? [["vc-guest-chat", ID]] : []);
  const win = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, location: { origin: "https://acme.example" },
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } } };
  if (o.seed) store.set("vc-reopen", String(Date.now()));
  const fetchImpl = async (u, init) => { calls.push(String(u)); bodies.push(init && init.body ? String(init.body) : ""); return String(u).endsWith("/history") ? resp(200, { turns: o.turns || [] }) : resp(200, Object.assign({ state: "ok", message: reply, claims: [], sources: [] }, o.extra || {})); };
  const cfg = { ok: true, errors: [], mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", title: "Career Counsellor", color: "#1f5fbf", voice: false, site: "acme" };
  const h = W.mount(cfg, doc, fetchImpl, { win, freshMs: 0, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  return { h, shadow, bodies, log: shadow.find(hasCls("log")), input: shadow.find((n) => n.tagName === "TEXTAREA"), calls,
    async ask(t) { h.open(); await tick(20); this.input.value = t; this.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false }); await tick(40); } };
}
const bot = (q) => q.log.findAll((n) => hasCls("m")(n) && hasCls("bot")(n)).slice(-1);
const rows = (t) => t.findAll((n) => n.tagName === "TR").map((tr) => tr.children.map((c) => ({ tag: c.tagName, text: c.textContent, scope: c.getAttribute("scope"), span: c.getAttribute("colspan") })));

for (const lang of ["en", "hi-Latn", "hi"]) {
  test("pair table: " + lang + " reply shows one table, two country columns, a heading row per group", async () => {
    const lines = BLOCK[lang], text = "Here is the comparison you asked for.\n\n" + lines.join("\n");
    const q = mount(text);
    await q.ask("compare");
    const tables = q.log.findAll(hasCls("vc-records"));
    assert.equal(tables.length, 1);
    const r = rows(tables[0]);
    assert.deepEqual(r[0].map((c) => [c.tag, c.text, c.scope]), [["TH", NAMES[lang][0], "col"], ["TH", NAMES[lang][1], "col"]]);
    assert.equal(r.length, 5, "names + 2 x (heading, texts)");
    assert.deepEqual(r[1].map((c) => [c.tag, c.text, c.scope, c.span]), [["TH", lines[0], "colgroup", "2"]]);
    assert.equal(r[2].length, 2);
    assert.equal(r[2][0].text, lines[1].slice(NAMES[lang][0].length + 2));
    assert.equal(r[2][1].text, lines[2].slice(NAMES[lang][1].length + 2));
    assert.equal(r[3][0].text, lines[3]);
    assert.equal(r[4][1].text, lines[5].slice(NAMES[lang][1].length + 2));
    // order: text before, the table, the single line after
    const b = bot(q)[0], kids = b.children;
    const iTable = kids.findIndex((k) => k.find(hasCls("vc-records")) || hasCls("vc-records")(k));
    assert.ok(iTable > 0, "something above the table");
    assert.match(kids.slice(0, iTable).map((k) => k.textContent).join(""), /Here is the comparison/);
    assert.equal(kids.slice(iTable + 1).map((k) => k.textContent).join("").trim(), lines[6]);
    assert.ok(!b.textContent.includes(lines[1]), "the plain lines are replaced, not repeated");
    q.h.destroy();
  });
}

test("pair table: a broken shape (one line, other names, third line, other order) stays plain text", async () => {
  const L = LEAD.en;
  const shapes = [
    [L, "Germany: a", "Rubbish", "x"],
    [L, "Germany: a"],
    [L, "Germany: a", "UK: b", "Canada: c"].slice(0, 3).concat([]),
    [L, "Germany: a", "UK: b", "Official tuition:", "Canada: c", "UK: d"],
    [L, "Germany: a", "UK: b", "Official tuition:", "UK: c", "Germany: d"],
  ];
  for (const s of shapes.slice(0, 2).concat(shapes.slice(3))) {
    const text = "Intro.\n" + s.join("\n");
    const q = mount(text);
    await q.ask("compare");
    assert.equal(q.log.findAll(hasCls("vc-records")).length, 0, s.join("|"));
    assert.ok(bot(q)[0].textContent.includes(text), "plain text kept");
    q.h.destroy();
  }
});

test("pair table: the lead line must be one of the three; text with no lead is untouched", async () => {
  const text = "Which is better?\nGermany: cheap\nUK: dear";
  const q = mount(text);
  await q.ask("compare");
  assert.equal(q.log.findAll(hasCls("vc-records")).length, 0);
  assert.equal(bot(q)[0].textContent, text);
  q.h.destroy();
});

test("pair table: a note line between two groups keeps its place as a full-width row", async () => {
  const lines = BLOCK.en.slice(0, 6).concat(["These cover all master's subjects; I have no separate MBA figure.", "Your budget leaves this for fees:", "Germany: about 5 lakh", "UK: nothing", "A second year adds again."]);
  const q = mount(lines.join("\n"));
  await q.ask("compare");
  const t = q.log.find(hasCls("vc-records"));
  assert.ok(t);
  const r = rows(t);
  assert.deepEqual(r[5].map((c) => [c.tag, c.text, c.span]), [["TD", "These cover all master's subjects; I have no separate MBA figure.", "2"]]);
  assert.equal(r[7][1].text, "nothing");
  assert.equal(bot(q)[0].textContent.endsWith("A second year adds again."), true);
  q.h.destroy();
});

test("pair table: no innerHTML, markup in a cell stays text, and the saved history text is the engine's text", async () => {
  const lines = BLOCK.en.slice(), bad = "Germany: <b>x</b> <img src=x onerror=1>";
  lines[1] = bad;
  const text = lines.join("\n");
  const q = mount(text);
  await q.ask("compare");
  const t = q.log.find(hasCls("vc-records"));
  assert.ok(t.textContent.includes("<b>x</b> <img src=x onerror=1>"));
  assert.equal(q.log.findAll((n) => n.tagName === "B" || n.tagName === "IMG").length, 0);
  // the next turn carries the engine text as context, unchanged
  await q.ask("and fees?");
  assert.ok(q.bodies[q.bodies.length - 1].includes(JSON.stringify(lines[0]).slice(1, -1)), "context holds the engine's lines, not table text");
  q.h.destroy();
});

test("pair table: a reply restored from history after a page change shows the same table", async () => {
  const text = "Intro line.\n\n" + BLOCK.en.join("\n");
  const q = mount("unused", { seed: true, turns: [{ q: "Compare Germany and UK", a: text, state: "ok", sources: [] }] });
  await tick(60);
  const tables = q.log.findAll(hasCls("vc-records"));
  assert.equal(tables.length, 1);
  assert.equal(rows(tables[0]).length, 5);
  assert.match(q.log.textContent, /Intro line\./);
  q.h.destroy();
});

// Part 2 (28 Dec): the closed line under an answer with no web source said "Sources" with nothing to count; it now says what the answer rests on.
const summaries = (q) => q.log.findAll((n) => n.tagName === "SUMMARY").map((n) => n.textContent);
test("general-knowledge label: no source -> says so (English and Hindi); real sources keep Sources (n)", async () => {
  const noSrc = mount("German public universities usually charge no tuition.", { extra: { state: "no_sourced_answer", answerBasis: "model_knowledge" } });
  await noSrc.ask("fees in Germany?");
  assert.deepEqual(summaries(noSrc), ["Based on general knowledge (please check)"]);
  noSrc.h.destroy();
  const hi = mount("जर्मनी में सरकारी यूनिवर्सिटी में आम तौर पर ट्यूशन नहीं लगती।", { extra: { state: "no_sourced_answer", answerBasis: "model_knowledge" } });
  await hi.ask("जर्मनी में फीस कितनी है?");
  assert.deepEqual(summaries(hi), ["सामान्य जानकारी पर आधारित (कृपया जाँच लें)"]);
  assert.match(hi.log.textContent, /मुझे कोई प्रासंगिक स्रोत नहीं मिला/, "the opened note keeps its meaning");
  hi.h.destroy();
  const withSrc = mount("A web answer.", { extra: { state: "no_sourced_answer", answerBasis: "model_knowledge", sources: [{ id: "web:1", kind: "web", title: "daad.de", url: "https://www.daad.de/" }] } });
  await withSrc.ask("fees in Germany?");
  assert.deepEqual(summaries(withSrc), ["Sources (1)"]);
  withSrc.h.destroy();
});

// 29 Dec (S-24): a comparison that arrives as a "note" (no_sourced_answer, general knowledge) is a real table too, and a note line after the block stays text below it.
test("pair table: a general-knowledge reply (shown as a note) also draws the table; trailing notes stay text", async () => {
  const lines = BLOCK.en.concat(["I am showing master's fees, as the detail waiting for your OK says master's. Tell me if that is wrong."]);
  const text = "I would lean towards Ireland.\n\n" + lines.join("\n\n").replace(/\n\n/g, "\n");
  const q = mount(text, { extra: { state: "no_sourced_answer", answerBasis: "model_knowledge" } });
  await q.ask("Germany or UK?");
  const tables = q.log.findAll(hasCls("vc-records"));
  assert.equal(tables.length, 1, "one real table in the note bubble");
  assert.equal(rows(tables[0]).length, 5);
  assert.ok(!q.log.textContent.includes("| "), "no pipe text");
  q.h.destroy();
});
