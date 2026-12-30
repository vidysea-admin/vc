"use strict";
// 8 Dec live check (dev-new, case c8): on the site's own origin a same-site source address leaves the text and becomes a button, which left
// "are described at." and "packages are on." with nothing after them. When the address is the object of a word like "at", "on" or "visit",
// the page's name stays in the text; a tool line ("Name: purpose. <address>") still loses the address with no name added. Same fake DOM as lead.test.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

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

function setup(cfgOver, opts) {
  opts = opts || {};
  const doc = makeDoc();
  const win = makeWin(opts.vw || 1280, opts.vh || 800);
  if (opts.sessionStorage) win.sessionStorage = opts.sessionStorage; // D-177: set before the mount, as a real tab's is
  if (opts.origin) win.location = { origin: opts.origin }; // 1 Dec: the host page origin (page buttons, same-site pop-out)
  if (opts.location) win.location = opts.location; // 5 Dec: a full fake location (origin, pathname, assign) for the site search
  if (opts.history) win.history = opts.history;
  const fetchImpl = opts.fetch || (async () => okReply("Hello from VC."));
  const h = W.mount(KEY_CFG(cfgOver), doc, fetchImpl, { win: win, profilePollMs: opts.profilePollMs, nudgeMs: opts.nudgeMs || [0, 0] });
  const shadow = h.host.shadowRoot;
  const q = {
    h, doc, win, shadow,
    panel: byClass(shadow, "panel"),
    head: byClass(shadow, "head"),
    log: byClass(shadow, "log"),
    input: shadow.find((n) => n.tagName === "TEXTAREA"),
    bubble: byClass(shadow, "bubble"),
  };
  q.close = byLabel(shadow, "Close chat");
  return q;
}

async function sendText(q, text) {
  q.input.value = text;
  q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 5));
}

const hasClass = (cls) => (n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0;
const VD = "https://dev-new.vidysea.com";
const SRC = [
  { id: "c", title: "Counselling for study abroad", url: VD + "/services/counselling-for-study-abroad" },
  { id: "k", title: "Contact Vidysea", url: VD + "/contact" },
  { id: "p", title: "Packages & Pricing", url: VD + "/packages" },
];
async function turn(message, sources, origin) {
  const q = setup({}, { origin: origin === undefined ? VD : origin, fetch: async () => resp(200, { state: "ok", message, claims: [], sources }) });
  q.h.open();
  await sendText(q, "How do I talk to a counsellor?");
  const b = q.log.findAll(hasClass("bot")).pop();
  const out = { btns: q.log.findAll(hasClass("pagebtn")), bot: { textContent: b._text } }; // the reply text only, not the buttons and sources under it
  q.h.destroy();
  return out;
}

test("8 Dec c8: an own-site address after 'at' / 'on' keeps the page's name in the text; the buttons stay", async () => {
  const msg = "Vidysea's study-abroad counsellors are described at " + VD + "/services/counselling-for-study-abroad.\nTo talk to one, reach the team through the contact page (" + VD + "/contact); packages with counselling are on " + VD + "/packages.";
  const { btns, bot } = await turn(msg, SRC);
  const t = bot.textContent;
  assert.ok(t.indexOf("described at Counselling for study abroad.") >= 0, JSON.stringify(t));
  assert.ok(t.indexOf("are on Packages & Pricing.") >= 0, JSON.stringify(t));
  assert.ok(t.indexOf("through the contact page;") >= 0, "a bracketed address still just leaves the text: " + JSON.stringify(t));
  assert.ok(!/\b(at|on)\.\s*$/m.test(t) && t.indexOf(" at.") < 0 && t.indexOf(" on.") < 0, JSON.stringify(t));
  assert.ok(t.indexOf("https://") < 0, JSON.stringify(t));
  assert.equal(btns.length, 3);
});

test("8 Dec c8: 'visit', 'see', 'via', 'from' and 'to' also keep the name; any case", async () => {
  for (const w of ["visit", "See", "via", "from", "to", "At"]) {
    const { bot } = await turn("For help " + w + " " + VD + "/contact.", SRC);
    assert.ok(bot.textContent.indexOf("For help " + w + " Contact Vidysea.") >= 0, w + ": " + JSON.stringify(bot.textContent));
  }
});

test("8 Dec c8, unchanged: a tool line 'Name: purpose. <address>' loses the address with no name added", async () => {
  const { btns, bot } = await turn("University Finder: Search universities by country. " + VD + "/search?q=universities", [{ id: "a", title: "University Finder", url: VD + "/search?q=universities" }]);
  assert.equal(bot.textContent.indexOf("University Finder: Search universities by country.") >= 0, true, JSON.stringify(bot.textContent));
  assert.equal(bot.textContent.split("University Finder").length - 1, 1, JSON.stringify(bot.textContent));
  assert.equal(btns.length, 1);
});

test("8 Dec c8, hostile: a word like 'at' before another site's address or a non-source changes nothing", async () => {
  const msg = "Read at https://evil.test/x and at " + VD + "/admin now.";
  const { btns, bot } = await turn(msg, SRC.concat([{ id: "e", title: "Evil <b>", url: "https://evil.test/x" }]));
  assert.equal(btns.length, 0);
  assert.ok(bot.textContent.indexOf(msg) === 0, JSON.stringify(bot.textContent));
});

test("8 Dec c8: with no page origin the address stays as it was", async () => {
  const msg = "Packages are on " + VD + "/packages.";
  const { btns, bot } = await turn(msg, SRC, "");
  assert.equal(btns.length, 0);
  assert.ok(bot.textContent.indexOf(msg) === 0, JSON.stringify(bot.textContent));
});

test("8 Dec c8, review: 'x2at', '_on', 'cat', 'upon' are not words; an empty title adds nothing; a carded page keeps its name", async () => {
  for (const w of ["x2at", "_on", "cat", "upon", "photo"]) {
    const { bot } = await turn("Try " + w + " " + VD + "/contact.", SRC);
    assert.ok(bot.textContent.indexOf("Contact Vidysea") < 0 && bot.textContent.indexOf("https://") < 0, w + ": " + JSON.stringify(bot.textContent));
  }
  const empty = await turn("Details at " + VD + "/contact.", [{ id: "k", title: "  ", url: VD + "/contact" }]);
  assert.ok(empty.bot.textContent.indexOf("Details at.") >= 0, JSON.stringify(empty.bot.textContent));
  const q = setup({}, { origin: VD, fetch: async () => resp(200, { state: "ok", message: "Packages are on " + VD + "/packages.", claims: [], sources: SRC, ui: { type: "card", open: VD + "/packages", kids: [] } }) });
  q.h.open(); await sendText(q, "q");
  const b = q.log.findAll(hasClass("bot")).pop();
  assert.ok(b._text.indexOf("Packages are on Packages & Pricing.") >= 0, JSON.stringify(b._text));
  q.h.destroy();
});

// r36 (13 Dec, PathLynks r35): the guest invite printed the bare site path ("Career Library is free to use: /career-library").
const PL = "https://preprodpathlynks.vidysea.com";
const PAGE = [{ id: "pathlynks-page-career_library", title: "Career Library", url: PL + "/career-library" }];
const QUIZ = { id: "catalog-discover", title: "Career Discovery Quiz", url: PL + "/discover" };
async function plTurn(message, sources, state) {
  const q = setup({}, { origin: PL, fetch: async () => resp(200, { state: state || "ok", message, claims: [], sources }) });
  q.h.open();
  await sendText(q, "How do I become a pilot?");
  const b = q.log.findAll(hasClass(state === "no_sourced_answer" ? "note" : "bot")).pop();
  const out = { btns: q.log.findAll(hasClass("pagebtn")), text: b ? b._text : null, bots: q.log.findAll(hasClass("bot")).filter((n) => n.textContent.indexOf("Career Library") >= 0).length };
  q.h.destroy();
  return out;
}

test("r36: a bare own-site path of a source becomes a button; after a colon the sentence ends with a full stop (en, Hinglish, Hindi)", async () => {
  for (const [line, want] of [
    ["Career Library is free to use: /career-library", "Career Library is free to use."],
    ["Career Library free hai: /career-library", "Career Library free hai."],
    ["करियर लाइब्रेरी मुफ़्त है: /career-library", "करियर लाइब्रेरी मुफ़्त है।"],
  ]) {
    const { btns, text } = await plTurn("Fly with a CPL.\n\n" + line + "\nFor guidance that fits you personally, sign in.", PAGE);
    assert.ok(text.indexOf(want + "\n") >= 0, JSON.stringify(text));
    assert.ok(text.indexOf("/career-library") < 0, JSON.stringify(text));
    assert.equal(btns.length, 1);
    assert.equal(btns[0].href, "/career-library");
    assert.equal(btns[0].textContent, "Career Library");
  }
});

test("r36: the quiz line and a bare path after 'see' or with its own full stop; one button per page", async () => {
  const msg = "To explore what fits you, try the free Career Discovery quiz: /discover\nOr see /career-library.\nCareer Library is free to use: /career-library.";
  const { btns, text } = await plTurn(msg, PAGE.concat([QUIZ]));
  assert.ok(text.indexOf("try the free Career Discovery quiz.\n") >= 0, JSON.stringify(text));
  assert.ok(text.indexOf("Or see Career Library.\n") >= 0, JSON.stringify(text));
  assert.ok(text.indexOf("Career Library is free to use.") >= 0 && text.indexOf("use..") < 0, JSON.stringify(text));
  assert.deepEqual(btns.map((b) => b.href), ["/discover", "/career-library"]);
});

test("r36, hostile: a bare path that is no source, a longer path, another host's source or no page origin stays as text", async () => {
  const msg = "Career Library is free to use: /career-library-old\nAdmin: /admin\nRates 24/7 and and/or stay.";
  const a = await plTurn(msg, PAGE.concat([{ id: "x", title: "Admin", url: "https://evil.test/admin" }]));
  assert.equal(a.btns.length, 0);
  assert.ok(a.text.indexOf(msg) === 0, JSON.stringify(a.text));
  const q = setup({}, { origin: "", fetch: async () => resp(200, { state: "ok", message: "Career Library is free to use: /career-library", claims: [], sources: PAGE }) });
  q.h.open(); await sendText(q, "q");
  assert.ok(q.log.findAll(hasClass("bot")).pop()._text.indexOf("free to use: /career-library") >= 0);
  q.h.destroy();
});

test("r36: the engine's page source alone does not turn a no-source note into a web answer; its path still becomes a button", async () => {
  const { btns, text, bots } = await plTurn("I could not find a sourced answer.\n\nCareer Library is free to use: /career-library", PAGE, "no_sourced_answer");
  assert.ok(text !== null, "still the note bubble");
  assert.equal(bots, 0, "no bot bubble carries the reply");
  assert.ok(text.indexOf("Career Library is free to use.") >= 0, JSON.stringify(text));
  assert.equal(btns.length, 1);
});

test("r36 review: the page-only source is never listed under Sources; the own-knowledge note stays; a mid-sentence path keeps its words", async () => {
  const run = async (body) => {
    const q = setup({}, { origin: PL, fetch: async () => resp(200, Object.assign({ claims: [] }, body)) });
    q.h.open(); await sendText(q, "q");
    const srcText = q.log.findAll(hasClass("src")).map((n) => n.textContent).join(" | ");
    const b = q.log.findAll(hasClass(body.state === "ok" ? "bot" : "note")).pop();
    const out = { srcText, text: b._text, btns: q.log.findAll(hasClass("pagebtn")) };
    q.h.destroy();
    return out;
  };
  const ok = await run({ state: "ok", message: "Clear CA.\n\nCareer Library is free to use: /career-library", sources: PAGE, answerBasis: "model_knowledge" });
  assert.ok(ok.srcText.indexOf("Career Library") < 0, ok.srcText);
  assert.ok(ok.srcText.indexOf("From my own knowledge") >= 0, ok.srcText);
  assert.equal(ok.btns.length, 1);
  const note = await run({ state: "no_sourced_answer", message: "I could not find a sourced answer.\n\nCareer Library is free to use: /career-library", sources: PAGE });
  assert.ok(note.srcText.indexOf("Career Library") < 0, note.srcText);
  const mid = await run({ state: "ok", message: "Try the quiz: /discover and more.\nA /career-library, b.", sources: PAGE.concat([QUIZ]) });
  assert.ok(mid.text.indexOf("Try the quiz: /discover and more.") >= 0, JSON.stringify(mid.text));
  assert.ok(mid.text.indexOf("A Career Library, b.") >= 0, JSON.stringify(mid.text));
});

// 30 Dec (w21 S-25): the address of a page card left its own line and two empty lines stayed in the reply.
test("w21 S-25: an own-site address on a line of its own leaves no run of empty lines (middle and end of the reply); a real table and one empty line stay", async () => {
  const KY = [{ id: "pathlynks-page-assessments", title: "Know Yourself", url: PL + "/career-quest/know-yourself" }];
  const mid = await plTurn("What I can go on is pilot.\n\n" + PL + "/career-quest/know-yourself\n\nShall I suggest careers?", KY);
  assert.equal(mid.btns.length, 1);
  assert.equal(mid.text, "What I can go on is pilot.\n\nShall I suggest careers?", JSON.stringify(mid.text));
  const end = await plTurn("Start with Career Interest.\n\n" + PL + "/career-quest/know-yourself", KY);
  assert.equal(end.text, "Start with Career Interest.", JSON.stringify(end.text));
  const keep = "Compare:\n\n| Country | Fee |\n| --- | --- |\n| Germany | low |\n\nDone.";
  const t = await plTurn(keep + "\n\n" + PL + "/career-quest/know-yourself", KY);
  assert.equal(t.text, keep, JSON.stringify(t.text));
  const none = await plTurn("One.\n\n\n\nTwo.", KY);
  assert.equal(none.text, "One.\n\n\n\nTwo.", "a reply that lost no address is left as it came (the engine closes such gaps)");
});
