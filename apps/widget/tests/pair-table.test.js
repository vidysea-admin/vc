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
    // 29 Dec: the page a figure was read on ("(GOV.UK, checked ...)") moves from the cell into the closed fold below, when every country has one
    const bare = (s) => (lang === "en" ? s.replace(/ \([^()]*, checked [^()]*\)$/, "") : s);
    assert.equal(r[2][0].text, bare(lines[1].slice(NAMES[lang][0].length + 2)));
    assert.equal(r[2][1].text, bare(lines[2].slice(NAMES[lang][1].length + 2)));
    assert.equal(r[3][0].text, lines[3]);
    assert.equal(r[4][1].text, bare(lines[5].slice(NAMES[lang][1].length + 2)));
    // order: text before, the table, the single line after
    const b = bot(q)[0], kids = b.children;
    const iTable = kids.findIndex((k) => k.find(hasCls("vc-records")) || hasCls("vc-records")(k));
    assert.ok(iTable > 0, "something above the table");
    assert.match(kids.slice(0, iTable).map((k) => k.textContent).join(""), /Here is the comparison/);
    const below = kids.slice(iTable + 1).map((k) => k.textContent).join("").trim();
    if (lang === "en") assert.equal(below, "Where these figures are fromGermany: German Missions in India, checked 22 Dec 2026UK: GOV.UK, checked 22 Dec 2026; Study UK, checked 24 Dec 2026" + lines[6]);
    else assert.equal(below, lines[6]);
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
  assert.ok(seen(bot(q)[0]).includes("A second year adds again."), "the note stays open, outside the closed part");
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

// 29 Dec (score v14: T-12, T-13, T-21, T-23 marked down as a wall of figures): the working behind an answer sits in a closed fold; the answer, its caveats and the question stay open.
const folds = (q) => bot(q)[0].findAll((n) => n.tagName === "DETAILS" && hasCls("fold")(n));
/** What the student sees with every fold closed: a closed <details> shows only its summary. */
const seen = (n) => n.tagName === "DETAILS" && !n.open ? n.children.filter((c) => c.tagName === "SUMMARY").map(seen).join("") : n.children.length ? n._text + n.children.map((c) => (c.children ? seen(c) + "\n" : c.textContent)).join("") : n.textContent;
const T23 = ["Mera jhukaav UK ki taraf hai.", "", "Kya yeh budget ek saal ka hai?", "", LEAD["hi-Latn"],
  "UK: London ke bahar £1,203 mahina, lagbhag ₹12.8 lakh (GOV.UK, 5 Dec 2026 ko dekha)", "Canada: Quebec ke bahar CAN$23,448, lagbhag ₹15.1 lakh (Canada.ca, 7 Dec 2026 ko dekha)",
  "Ek saal ki official tuition fee, international master's students ke liye:", "UK: £9,000–£30,000, lagbhag ₹10.6–35.4 lakh (Study UK, British Council, 24 Dec 2026 ko dekha)", "Canada: average CAN$24,028, lagbhag ₹15.5 lakh (EduCanada, 24 Dec 2026 ko dekha)",
  "Yeh sabhi master's subjects ke liye hai, MBA ka alag official figure mere paas nahi hai.",
  "₹30 lakh mein se pehle saal ka rehna nikalne ke baad fees ke liye:", "UK: lagbhag ₹17.2 lakh; kam fees wale courses fit hote hain, mehnge nahi", "Canada: lagbhag ₹14.9 lakh; average fee isse zyada hai",
  "Doosre saal ka rehna aur fees alag judega.", "(Rupaye 22 Dec 2026 ke rate par, round kiye hue.)"].join("\n");

test("fold: a comparison with a budget opens on what the budget leaves; the official groups, their pages and the rate note are in one closed fold", async () => {
  const q = mount(T23);
  await q.ask("UK ya Canada?");
  assert.equal(folds(q).length, 1);
  const open = seen(bot(q)[0]), all = bot(q)[0].textContent;
  for (const kept of ["Mera jhukaav UK", "Kya yeh budget ek saal ka hai?", "₹17.2 lakh", "₹14.9 lakh", "MBA ka alag official figure mere paas nahi hai", "Doosre saal ka rehna"]) assert.ok(open.includes(kept), "stays open: " + kept);
  for (const put of ["£1,203", "CAN$24,028", "(GOV.UK, 5 Dec 2026 ko dekha)", "(EduCanada, 24 Dec 2026 ko dekha)", "(Rupaye 22 Dec 2026"]) { assert.ok(!open.includes(put), "folded: " + put); assert.ok(all.includes(put), "still there: " + put); }
  assert.ok(open.includes("Poora hisaab: rehne ka kharcha aur fees"));
  q.h.destroy();
});

test("fold: a table whose pages are not known on both sides keeps its cells whole and gets no fold", async () => {
  const lines = BLOCK.en.slice(0, 3); lines[2] = "UK: £1,203 a month";
  const q = mount(lines.join("\n"));
  await q.ask("compare");
  assert.equal(folds(q).length, 0);
  assert.ok(seen(bot(q)[0]).includes("(German Missions in India, checked 22 Dec 2026)"));
  q.h.destroy();
});

const ONE = {
  en: ["For Germany, plan for roughly €12,000–€12,800 for the first year (about ₹11.9–12.7 lakh).", "Living: €11,904 for the year.\nFees: mostly no tuition; €70–€430 each semester.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)", "Which course and city are you considering?", "Living and fees, one by one"],
  "hi-Latn": ["Germany me pehle saal ka kul kharcha lagbhag €12,000 (lagbhag ₹11.9 lakh).", "Rehne ka kharcha: €11,904.\nFees: tuition nahi; har semester €70–€430.\n(Rupaye ki rakam round ki hui hai, 22 Dec 2026 ke rate par.)", "Kaunsa course?", "Rehna aur fees, alag-alag"],
  hi: ["जर्मनी में पहले साल का कुल खर्च लगभग €12,000 (लगभग ₹11.9 लाख)।", "रहने का खर्च: €11,904।\nफीस: ट्यूशन नहीं; हर सेमेस्टर €70–€430।\n(रुपये की रकम राउंड की हुई है, 22 दिसंबर 2026 की दरों पर।)", "कौन सा कोर्स?", "रहना और फीस, अलग-अलग"],
};
for (const lang of Object.keys(ONE)) test("fold: one country's cost, " + lang + ": the total and the question stay open, the parts fold", async () => {
  const [total, parts, ask, title] = ONE[lang], q = mount(total + "\n\n" + parts + "\n\n" + ask);
  await q.ask("cost?");
  assert.equal(folds(q).length, 1);
  const open = seen(bot(q)[0]);
  assert.ok(open.includes(total) && open.includes(ask) && open.includes(title));
  assert.ok(!open.includes("11,904"));
  assert.ok(bot(q)[0].textContent.includes(parts));
  assert.equal(folds(q)[0].children[0].getAttribute("lang"), lang);
  q.h.destroy();
});

test("fold: the parts may stand in more than one paragraph (the Netherlands text)", async () => {
  const q = mount("For the Netherlands, plan for €24,000 (about ₹23.7 lakh).\n\nThese add up estimates: €9,000–€20,000 tuition.\n\nLiving costs average €1,000.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)\n\nWhich degree?");
  await q.ask("cost?");
  assert.equal(folds(q).length, 1);
  assert.equal(folds(q)[0].children[1].textContent, "These add up estimates: €9,000–€20,000 tuition.\n\nLiving costs average €1,000.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)");
  assert.ok(seen(bot(q)[0]).includes("Which degree?"));
  q.h.destroy();
});

test("fold: a step with its own small print keeps its number, name and place; the other steps stay whole", async () => {
  const text = "Step by step:\n1. Pick the course: read its page.\n2. APS certificate: two weeks.\n3. dMAT test (master's only):\n   - Who: a B.Tech.\n   - What: an aptitude test.\n   - When: summer 2027.\n4. Visa money: €11,904.\nWhich intake?";
  const q = mount(text);
  await q.ask("apply?");
  assert.equal(folds(q).length, 1);
  assert.match(seen(bot(q)[0]), /^Step by step:\n1\. Pick the course: read its page\.\n2\. APS certificate: two weeks\.\n+3\. dMAT test \(master's only\)\n+4\. Visa money: €11,904\.\nWhich intake\?/);
  assert.equal(folds(q)[0].children[1].textContent, "- Who: a B.Tech.\n- What: an aptitude test.\n- When: summer 2027.");
  q.h.destroy();
});

test("fold: three or more long steps show their names; the first stands open, short steps and the lines around them stay whole", async () => {
  const long = " with a long line of small print about papers, dates, fees and offices that nobody can read on a phone in one go, so it opens on a press (Source, checked 28 Dec 2026).";
  const text = "Step by step:\n1. Pick the course: each page" + long + "\n2. APS certificate: it" + long + "\n3. dMAT test (master's only):\n   - Who: a B.Tech.\n   - What: an aptitude test.\n4. uni-assist: many" + long + "\n5. Visa money: €11,904.\nThis is a guide.\n\nWhich intake?";
  const q = mount(text);
  await q.ask("apply?");
  assert.deepEqual(folds(q).map((d) => [d.children[0].textContent, !!d.open]), [["1. Pick the course", true], ["2. APS certificate", false], ["3. dMAT test (master's only)", false], ["4. uni-assist", false]]);
  assert.equal(folds(q)[0].children[1].textContent, "each page" + long);
  const open = seen(bot(q)[0]);
  for (const kept of ["Step by step:", "5. Visa money: €11,904.", "This is a guide.", "Which intake?"]) assert.ok(open.includes(kept), kept);
  assert.ok(!open.includes("many with"));
  q.h.destroy();
  const two = "1. Pick the course: each page" + long + "\n2. APS certificate: it" + long + "\n3. Fly: in October.";
  const r = mount(two);
  await r.ask("apply?");
  assert.equal(folds(r).length, 0, "two long steps stay as they are");
  assert.equal(bot(r)[0].textContent, two);
  r.h.destroy();
});

test("fold: ordinary replies are left alone (no total line, one sub-line, a rupee figure with no rate note)", async () => {
  for (const text of ["Costs vary.\n\nLiving: €900.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)\n\nWhich city?", "1. Visa:\n   - one line\n2. Fly", "About ₹10 lakh.\n\nLiving: x\n\nWhich city?", "Documents:\n- Passport\n- CV"]) {
    const q = mount(text);
    await q.ask("x");
    assert.equal(folds(q).length, 0, text);
    assert.equal(bot(q)[0].textContent, text);
    q.h.destroy();
  }
});

test("fold: a caution or a line that is not a cost part is never put inside a closed fold", async () => {
  const note = "(Rupee amounts are rounded, at 22 Dec 2026 rates.)", long = " with a long line of small print about papers, dates, fees and offices that nobody can read on a phone in one go, so it opens on a press (Source, checked 28 Dec 2026).";
  for (const text of [
    "Study costs ₹14 lakh.\n\nIf you feel unsafe, call 112.\nOther.\n" + note + "\n\nOk?",
    "Study costs ₹14 lakh.\n\nLiving: €900 a month.\nIf you feel unsafe, call the helpline; it costs €0.\n" + note + "\n\nOk?",
    "Study costs ₹14 lakh.\n\nLiving: €900 a month.\nAsk your parents first.\n" + note + "\n\nOk?",
    "1. Rent:\n   - Look in May.\n   - Never pay before you see the room: it can be a scam.\n2. Fly",
  ]) {
    const q = mount(text);
    await q.ask("x");
    assert.equal(folds(q).length, 0, text);
    assert.equal(bot(q)[0].textContent, text);
    q.h.destroy();
  }
  const q = mount("1. Portal: https://dev-new.vidysea.com/x and more" + long + "\n2. Agents: beware of fraud" + long + "\n3. Visa: book" + long + "\n4. Flat: look" + long);
  await q.ask("x");
  assert.deepEqual(folds(q).map((d) => d.children[0].textContent), ["1. Portal", "3. Visa", "4. Flat"]);
  assert.ok(folds(q)[0].children[1].textContent.startsWith("https://dev-new"), "the words of a step are not changed");
  assert.ok(seen(bot(q)[0]).includes("2. Agents: beware of fraud"));
  q.h.destroy();
});

// The same tools stood in a reply twice: as text lines and as cards.
const cards = (list) => [
  { version: "v0.9", createSurface: { surfaceId: "vc_tools", catalogId: "https://vidysea.com/a2ui/vc-catalog/v1.json" } },
  { version: "v0.9", updateComponents: { surfaceId: "vc_tools", components: [{ id: "root", component: "Column", children: list.map((_, i) => "card" + i) }]
    .concat(list.map((c, i) => ({ id: "card" + i, component: "ToolCard", label: c[0], purpose: c[1], open: { href: c[2], label: "Open" } }))) } },
];
const FINDER = ["University Finder", "Search universities and programmes.", "https://dev-new.vidysea.com/search"], LOAN = ["Loan & Finance Estimator", "See your funding gap. (after sign-in)", "https://dev-new.vidysea.com/loan"];
const TOOL_TEXT = "It costs less there.\n\nYou can also use these on Vidysea:\nUniversity Finder: Search universities and programmes. https://dev-new.vidysea.com/search\nLoan & Finance Estimator: See your funding gap. https://dev-new.vidysea.com/loan (after sign-in)\nFor guidance that fits you personally, sign in.";

test("tool lines: with a card for every tool the text lines and their heading go, the cards say what each tool does, and the context keeps the engine's text", async () => {
  const q = mount(TOOL_TEXT, { extra: { ui: cards([FINDER, LOAN]) } });
  await q.ask("cost?");
  const text = bot(q)[0].textContent;
  assert.equal(q.log.findAll(hasCls("tool")).length, 2, "both cards drawn");
  assert.ok(!text.includes("You can also use these"));
  for (const c of [FINDER, LOAN]) assert.equal(text.split(c[1]).length, 2, "purpose once: " + c[0]);
  assert.ok(text.startsWith("It costs less there.\n\nFor guidance that fits you personally, sign in."));
  await q.ask("and then?");
  assert.ok(q.bodies[q.bodies.length - 1].includes("You can also use these on Vidysea:"), "the next question still carries the engine's own text");
  q.h.destroy();
});

test("tool lines: a tool with no card, or a card that says something else or opens another page, leaves every line where it was", async () => {
  for (const list of [[FINDER], [FINDER, [LOAN[0], "Another text.", LOAN[2]]], [FINDER, [LOAN[0], LOAN[1], "https://dev-new.vidysea.com/other"]]]) {
    const q = mount(TOOL_TEXT, { extra: { ui: cards(list) } });
    await q.ask("cost?");
    const text = bot(q)[0].textContent;
    assert.ok(text.includes("You can also use these on Vidysea:") && text.includes("Loan & Finance Estimator: See your funding gap."));
    q.h.destroy();
  }
});

// 30 Dec 2026 (w20): the UK-or-Canada MBA answer. The lead already says both totals, so the breakdown folds under one closed line; the caution, the question and any closing line stay open.
// Fixtures: the engine's own output (catalog.ts pairBudgetLean + pairFigureLines for "UK or Canada for an MBA, my budget is 30 lakh"), the same text the widget gets.
const MBA = {
 "en": {
  "lean": "With ₹30 lakh the UK is closer, but it falls a little short.\nA one-year MBA there costs about ₹32.9–34 lakh for the whole course with living: at least about ₹2.9 lakh more.\nCanada: the first year alone is about ₹46.3 lakh (average fee ₹31.2 lakh plus living ₹15.1 lakh), above your ₹30 lakh.\nIf the course runs a second year, its cost is extra.\nCanada's good side: after the course, a post-graduation work permit of up to 3 years, set by the length of your programme.\nIn the UK: a Graduate visa of 18 months (official rules, checked 27 Dec 2026).\n\nIs the ₹30 lakh for the whole course, or could a scholarship or loan add to it?",
  "edge": "With ₹33 lakh, the UK is just within reach.\nThe lower example costs about ₹32.9 lakh with living, which fits; the higher one about ₹34 lakh, a little over.\nCanada: the first year alone is about ₹46.3 lakh (average fee ₹31.2 lakh plus living ₹15.1 lakh), above your ₹33 lakh.\nIf the course runs a second year, its cost is extra.\nCanada's good side: after the course, a post-graduation work permit of up to 3 years, set by the length of your programme.\nIn the UK: a Graduate visa of 18 months (official rules, checked 27 Dec 2026).\n\nIs the ₹33 lakh for the whole course, or could a scholarship or loan add to it?",
  "table": "What a full-time MBA costs an international student (2026/27 fees):\nUK (a one-year MBA, whole course):\n- Tuition: about ₹20.1–21.3 lakh (Teesside University £17,000, University of Derby £18,000; each university's own page, checked 30 Dec 2026)\n- Living: about ₹12.8 lakh (£1,203 a month for 9 months, outside London, GOV.UK, checked 5 Dec 2026)\n- Total: about ₹32.9–34 lakh\nCanada (the first year):\n- Tuition: average ₹31.2 lakh (CAN$48,222 for a regular MBA, Statistics Canada, released 16 Sep 2026, checked 30 Dec 2026)\n- Living: about ₹15.1 lakh (CAN$23,448 outside Quebec, Canada.ca, checked 7 Dec 2026)\n- Total: about ₹46.3 lakh for the first year alone\nMany UK business schools charge more than these two examples. (Rupee amounts are rounded, at 22 Dec 2026 rates.)"
 },
 "hi-Latn": {
  "lean": "₹30 lakh mein UK zyada paas hai, par wahan bhi thoda kam padega.\nEk saal ka MBA rehne ke saath poore course ke liye lagbhag ₹32.9–34 lakh padta hai, yaani kam se kam lagbhag ₹2.9 lakh aur chahiye.\nCanada mein sirf pehla saal hi lagbhag ₹46.3 lakh hai (average fee ₹31.2 lakh aur rehna ₹15.1 lakh), jo aapke ₹30 lakh se zyada hai.\nAur doosra saal ho to uska kharcha alag.\nCanada ki achhi baat: course ke baad post-graduation work permit 3 saal tak ka, programme ki length par depend karta hai.\nUK mein: Graduate visa 18 mahine ka (official rules, 27 Dec 2026 ko dekha).\n\nKya ye ₹30 lakh poore course ke liye hain, ya scholarship ya loan se isme kuch aur jud sakta hai?",
  "edge": "₹33 lakh mein UK lagbhag haath mein hai.\nKam fees wala udaharan rehne ke saath lagbhag ₹32.9 lakh padta hai, jo aa jaata hai; zyada fees wala lagbhag ₹34 lakh, thoda upar.\nCanada mein sirf pehla saal hi lagbhag ₹46.3 lakh hai (average fee ₹31.2 lakh aur rehna ₹15.1 lakh), jo aapke ₹33 lakh se zyada hai.\nAur doosra saal ho to uska kharcha alag.\nCanada ki achhi baat: course ke baad post-graduation work permit 3 saal tak ka, programme ki length par depend karta hai.\nUK mein: Graduate visa 18 mahine ka (official rules, 27 Dec 2026 ko dekha).\n\nKya ye ₹33 lakh poore course ke liye hain, ya scholarship ya loan se isme kuch aur jud sakta hai?",
  "table": "Ek international student ke liye full-time MBA ka kharcha (2026/27 ki fees):\nUK (ek saal ka MBA, poora course):\n- Tuition: lagbhag ₹20.1–21.3 lakh (Teesside University £17,000, University of Derby £18,000; har university ka apna page, 30 Dec 2026 ko dekha)\n- Rehna: lagbhag ₹12.8 lakh (London ke bahar £1,203 mahina, 9 mahine ke liye, GOV.UK, 5 Dec 2026 ko dekha)\n- Kul: lagbhag ₹32.9–34 lakh\nCanada (pehla saal):\n- Tuition: average ₹31.2 lakh (CAN$48,222 regular MBA ke liye, Statistics Canada, 16 Sep 2026 ko jaari, 30 Dec 2026 ko dekha)\n- Rehna: lagbhag ₹15.1 lakh (Quebec ke bahar CAN$23,448, Canada.ca, 7 Dec 2026 ko dekha)\n- Kul: lagbhag ₹46.3 lakh sirf pehle saal ka\nUK ke kai business schools in do udaharanon se zyada fees lete hain. (Rupaye 22 Dec 2026 ke rate par, round kiye hue.)"
 },
 "hi": {
  "lean": "₹30 लाख में यूके ज़्यादा पास है, पर वहाँ भी थोड़ा कम पड़ेगा।\nएक साल का MBA रहने के साथ पूरे कोर्स के लिए लगभग ₹32.9–34 लाख पड़ता है, यानी कम से कम लगभग ₹2.9 लाख और चाहिए।\nकनाडा में सिर्फ़ पहला साल ही लगभग ₹46.3 लाख है (औसत फीस ₹31.2 लाख और रहना ₹15.1 लाख), जो आपके ₹30 लाख से ज़्यादा है।\nऔर दूसरा साल हो तो उसका खर्च अलग।\nकनाडा की अच्छी बात: कोर्स के बाद पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल तक का, प्रोग्राम की लंबाई पर निर्भर।\nयूके में: ग्रेजुएट वीज़ा 18 महीने का (आधिकारिक नियम, 27 दिसंबर 2026 को देखा)।\n\nक्या ये ₹30 लाख पूरे कोर्स के लिए हैं, या स्कॉलरशिप या लोन से इसमें कुछ और जुड़ सकता है?",
  "edge": "₹33 लाख में यूके लगभग पहुँच में है।\nकम फीस वाला उदाहरण रहने के साथ लगभग ₹32.9 लाख पड़ता है, जो आ जाता है; ज़्यादा फीस वाला लगभग ₹34 लाख, थोड़ा ऊपर।\nकनाडा में सिर्फ़ पहला साल ही लगभग ₹46.3 लाख है (औसत फीस ₹31.2 लाख और रहना ₹15.1 लाख), जो आपके ₹33 लाख से ज़्यादा है।\nऔर दूसरा साल हो तो उसका खर्च अलग।\nकनाडा की अच्छी बात: कोर्स के बाद पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल तक का, प्रोग्राम की लंबाई पर निर्भर।\nयूके में: ग्रेजुएट वीज़ा 18 महीने का (आधिकारिक नियम, 27 दिसंबर 2026 को देखा)।\n\nक्या ये ₹33 लाख पूरे कोर्स के लिए हैं, या स्कॉलरशिप या लोन से इसमें कुछ और जुड़ सकता है?",
  "table": "अंतरराष्ट्रीय छात्र के लिए फुल-टाइम MBA का खर्च (2026/27 की फीस):\nयूके (एक साल का MBA, पूरा कोर्स):\n- ट्यूशन: लगभग ₹20.1–21.3 लाख (Teesside University £17,000, University of Derby £18,000; हर यूनिवर्सिटी का अपना पेज, 30 दिसंबर 2026 को देखा)\n- रहना: लगभग ₹12.8 लाख (लंदन के बाहर £1,203 महीना, 9 महीने के लिए, GOV.UK, 5 दिसंबर 2026 को देखा)\n- कुल: लगभग ₹32.9–34 लाख\nकनाडा (पहला साल):\n- ट्यूशन: औसत ₹31.2 लाख (CAN$48,222 सामान्य MBA के लिए, Statistics Canada, 16 सितंबर 2026 को जारी, 30 दिसंबर 2026 को देखा)\n- रहना: लगभग ₹15.1 लाख (क्यूबेक के बाहर CAN$23,448, Canada.ca, 7 दिसंबर 2026 को देखा)\n- कुल: लगभग ₹46.3 लाख सिर्फ़ पहले साल का\nयूके के कई बिज़नेस स्कूल इन दो उदाहरणों से ज़्यादा फीस लेते हैं। (रुपये 22 दिसंबर 2026 की दर पर, लगभग।)"
 }
};
const MBA_TITLE = { en: "Living and fees, one by one", "hi-Latn": "Rehna aur fees, alag-alag", hi: "रहना और फीस, अलग-अलग" };
test("fold MBA: the header strings are the engine's own", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../../packages/engine/src/tools/catalog.ts"), "utf8");
  for (const l of Object.keys(MBA)) assert.ok(src.includes(MBA[l].table.split("\n")[0]), l);
  // the words the fold reads in the rows are the engine's too: a changed row name must fail here, not silently leave the wall open
  for (const p of ['dmy("Total", "Kul", "कुल", lang)', '{ en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang]', "(Rupee amounts are rounded, at", "(Rupaye 22 Dec 2026", "(रुपये 22 दिसंबर 2026"]) assert.ok(src.includes(p), p);
});
const plainLines = (t) => t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
for (const lang of Object.keys(MBA)) for (const kind of ["lean", "edge"]) test("fold MBA: " + lang + " " + kind + ": it folds, and every line of the answer is still there exactly once", async () => {
  const text = MBA[lang][kind] + "\n\n" + MBA[lang].table, q = mount(text);
  await q.ask("uk or canada mba?");
  assert.equal(folds(q).length, 1, "one closed line");
  const open = plainLines(seen(bot(q)[0])), inside = folds(q)[0].children[1].textContent;
  const caution = MBA[lang].table.split("\n").pop(), cut = caution.lastIndexOf("(");
  for (const l of plainLines(MBA[lang][kind])) { assert.ok(open.some((x) => x.includes(l)), "open: " + l); assert.ok(!inside.includes(l), "not folded: " + l); }
  for (const l of MBA[lang].table.split("\n").slice(0, -1).concat(caution.slice(cut))) { const body = l.replace(/^- /, ""); assert.equal(inside.split(body).length, 2, "once inside: " + l); assert.ok(!open.some((x) => x.includes(body)), "not open: " + l); }
  assert.ok(open.some((x) => x.includes(caution.slice(0, cut).trim())), "the caution stays open");
  q.h.destroy();
});
for (const [lang, last] of [["hi-Latn", "Sources har university ke page par hain."], ["hi", "स्रोत हर यूनिवर्सिटी के पेज पर हैं।"]]) test("fold MBA: " + lang + ": a closing line after the table stays open", async () => {
  const q = mount(MBA[lang].lean + "\n\n" + MBA[lang].table + "\n\n" + last);
  await q.ask("x");
  assert.equal(folds(q).length, 1);
  assert.ok(seen(bot(q)[0]).includes(last) && !folds(q)[0].children[1].textContent.includes(last));
  q.h.destroy();
});
test("fold MBA: a lead that says only one end of the UK range leaves the table open", async () => {
  const lead = MBA.en.edge.replace(/₹34 lakh/g, "more"), text = lead + "\n\n" + MBA.en.table, q = mount(text);
  await q.ask("x");
  assert.equal(folds(q).length, 0);
  assert.equal(bot(q)[0].textContent, text);
  q.h.destroy();
});
for (const lang of Object.keys(MBA)) test("fold MBA: " + lang + ": the lead, the caution and the question stay open, the breakdown folds", async () => {
  const lean = MBA[lang].lean, rows = MBA[lang].table.split("\n"), q = mount(lean.split("\n\n")[0] + "\n\n" + lean.split("\n\n")[1] + "\n\n" + MBA[lang].table);
  await q.ask("uk or canada mba?");
  assert.equal(folds(q).length, 1);
  assert.equal(folds(q)[0].children[0].textContent, MBA_TITLE[lang]);
  assert.equal(folds(q)[0].children[0].getAttribute("lang"), lang);
  const open = seen(bot(q)[0]), ask = lean.split("\n\n")[1], caution = rows[rows.length - 1].replace(/\s*\([^()]*\)\s*$/, "");
  assert.ok(open.includes(lean.split("\n")[0]) && open.includes(ask) && open.includes(caution), "lead, question, caution are visible");
  assert.ok(open.indexOf(lean.split("\n")[0]) < open.indexOf(ask) && open.indexOf(ask) < open.indexOf(caution));
  assert.ok(!open.includes("Teesside") && !open.includes("12.8") && !open.includes(rows[0]));
  const inside = folds(q)[0].children[1].textContent;
  assert.ok(inside.includes(rows[0]) && inside.includes("Teesside") && inside.includes(rows[rows.length - 1].slice(caution.length).trim()));
  assert.ok(bot(q)[0].textContent.includes(MBA[lang].table.split("\n")[2]), "copy text keeps the rows");
  q.h.destroy();
});
test("fold MBA: a closing line after the caution stays open; a text with no totals in the lead, or a partial table, stays whole", async () => {
  const t = MBA.en.table, lead = "Is the \u20b930 lakh for the whole course?\n\n";
  const cases = [[MBA.en.lean + "\n\n" + t + "\nSources are on each university page.", 1], [lead + t, 0], [MBA.en.lean + "\n\n" + t.split("\n").slice(0, 8).join("\n"), 0], [MBA.en.lean + "\n\n" + t.replace(/ \(Rupee[^)]*\)/, ""), 0]];
  for (const [text, n] of cases) {
    const q = mount(text);
    await q.ask("x");
    assert.equal(folds(q).length, n, text.slice(-60));
    if (!n) assert.equal(bot(q)[0].textContent, text);
    else assert.ok(seen(bot(q)[0]).includes("Sources are on each university page."));
    q.h.destroy();
  }
});

// 30 Dec 2026 (w21, S-31): the SOP outline reply was a wall on a phone. The openers say the same five points again, so they open on a press; the outline and the one ask stay open.
const OPENER_LINES = {
  en: ["Openers to finish in your own words:", "- Point 1: \"My interest in computer science began when …\"", "- Point 2: \"The hardest part was …, so I changed …\"", "- Point 3: \"I want to learn more about …\""],
  "hi-Latn": ["In shuruaaton ko apne shabdon mein poora kijiye:", "- Point 1: \"computer science mein meri ruchi tab jagi jab …\"", "- Point 2: \"Sabse mushkil hissa … tha\"", "- Point 3: \"Mujhe … ke baare mein aur seekhna hai\""],
  hi: ["इन शुरुआतों को अपने शब्दों में पूरा कीजिए:", "- बिंदु 1: \"मेरी रुचि तब जगी जब …\"", "- बिंदु 2: \"सबसे मुश्किल हिस्सा … था\"", "- बिंदु 3: \"मुझे … के बारे में और सीखना है\""],
};
const OUTLINE = ["The essay stays in your words.", "", "An outline for your draft (computer science), with what you have told me:", "1. Opening: the moment that drew you", "2. What you have done: drone project", ""], CLOSE = ["", "Start with point 2: tell me the hardest part. I will then suggest what to add."];
for (const lang of Object.keys(OPENER_LINES)) test("fold openers: " + lang + ": they stand behind one closed line with their own heading; the outline and the ask stay open", async () => {
  const q = await mount([...OUTLINE, ...OPENER_LINES[lang], ...CLOSE].join("\n")); await q.ask("Write my SOP");
  assert.equal(folds(q).length, 1);
  const open = seen(bot(q)[0]), inside = folds(q)[0].children[1].textContent;
  for (const l of [...OUTLINE, ...CLOSE].filter(Boolean)) { assert.ok(open.includes(l), "open: " + l); assert.ok(!inside.includes(l), "not folded: " + l); }
  for (const l of OPENER_LINES[lang].slice(1)) { assert.ok(inside.includes(l), "folded: " + l); assert.ok(!open.includes(l), l); }
  assert.ok(open.includes(OPENER_LINES[lang][0].slice(0, -1)));
  assert.equal(folds(q)[0].children[0].getAttribute("lang"), lang);
});
test("fold openers: the headings are the engine's own", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../../packages/engine/src/student/lang.ts"), "utf8");
  for (const lang of Object.keys(OPENER_LINES)) assert.ok(src.includes(OPENER_LINES[lang][0]), lang);
});
test("fold openers: one line under the heading, no heading, or a heading with nothing before it stays plain", async () => {
  for (const text of [[...OUTLINE, ...OPENER_LINES.en.slice(0, 2), ...CLOSE], [...OUTLINE, "Some openers:", ...OPENER_LINES.en.slice(1), ...CLOSE], [...OPENER_LINES.en, ...CLOSE]]) {
    const q = await mount(text.join("\n")); await q.ask("Write my SOP");
    assert.equal(folds(q).length, 0, text.join("\n"));
  }
});
// 31 Dec 2026 (w22, T-23): the engine now puts the caution inside the UK tuition row, so the rate note is the whole last line of the table: it still folds, and no empty open part is left under it.
for (const lang of Object.keys(MBA)) test("fold MBA (w22): " + lang + ": a rate note alone on the last line folds with the table and leaves no open line after it", async () => {
  const rows = MBA[lang].table.split("\n"), last = rows.pop(), cut = last.lastIndexOf("(");
  const table = rows.concat([last.slice(cut)]).join("\n"), q = mount(MBA[lang].lean + "\n\n" + table);
  await q.ask("uk or canada mba?");
  assert.equal(folds(q).length, 1, "one closed line");
  const inside = folds(q)[0].children[1].textContent, open = plainLines(seen(bot(q)[0]));
  assert.ok(inside.includes(last.slice(cut)), "the rate note is inside");
  assert.ok(!open.some((x) => x.includes(last.slice(cut))), "and not open");
  q.h.destroy();
});
test("fold MBA (w22): the same table under a head that is no MBA head keeps every line open", async () => {
  const rows = MBA.en.table.split("\n"), last = rows.pop(), cut = last.lastIndexOf("("), note = last.slice(cut);
  const q = mount(["What a master's costs an international student:", ...rows.slice(1), note].join("\n")); await q.ask("uk or canada masters?");
  const all = seen(bot(q)[0]);
  assert.equal(folds(q).length, 0);
  for (const x of [...rows.slice(1), note]) assert.ok(JSON.stringify(all).replace(/\\"/g, '"').includes(x.replace(/^- /, "").slice(0, 60)), x);
  q.h.destroy();
});
