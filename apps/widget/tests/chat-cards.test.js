"use strict";
// 13 Dec 2026 (Unit C1): cards and buttons in the chat: ToolCard, Chips, StepList, ConfirmCard and the action table (shortlist.add). Fake DOM, fake fetch, invented data.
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
const API = "https://devapinew.vidysea.com";
const SHORT = API + "/api/v1/student/shortlist";
const VC_CAT = "https://vidysea.com/a2ui/vc-catalog/v1.json";
const BASIC_CAT = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";
const H24 = (c) => c.repeat(24);
const JWT = "aaaa.bbbb.cccc";
const INPUTS = { programme_id: H24("b"), university_id: H24("a"), programme_name: "BEng Course 1", university_name: "University 1" };
const surface = (comps, cat) => [
  { version: "v0.9", createSurface: { surfaceId: "vc_cards", catalogId: cat || VC_CAT } },
  { version: "v0.9", updateComponents: { surfaceId: "vc_cards", components: [{ id: "root", component: "Column", children: comps.map((c) => c.id) }].concat(comps) } },
];
const toolCard = { id: "t0", component: "ToolCard", label: "University Search", purpose: "Find programmes.", open: { href: SITE + "/search", label: "Open" } };
const chips = { id: "ch", component: "Chips", items: [{ label: "Costs", ask: "What will it cost?" }, { label: "Documents", ask: "What documents do I need?" }] };
const steps = { id: "st", component: "StepList", steps: ["Pick a country", "Shortlist three programmes"] };
const confirm = (action, extra) => Object.assign({ id: "cf", component: "ConfirmCard", title: "Shortlist this programme?", fields: [{ label: "Programme", value: "BEng Course 1" }], button: { label: "Shortlist", action } }, extra || {});
const actShort = (inputs) => ({ type: "act", id: "shortlist.add", inputs: inputs || INPUTS });
const uni = (i) => ({ id: H24("a"), slug: "uni-" + i, name: "University " + i, city: "Berlin", country: "Germany", courses: [{ course_id: H24("b"), course_slug: "course-" + i, course_name: "BEng Course " + i }] });
const DE_URL = SITE + "/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor";

function page(o) {
  o = Object.assign({ cookie: "theme=x; access_token=" + JWT, ui: null, hostAction: null, short: () => resp(200, { ok: true }), origin: SITE, signed: false, search: "", state: "ok", message: "Here is what I found." }, o || {});
  const doc = makeDoc(), all = [], events = [], saved = [];
  let cookie = o.cookie, reads = 0;
  Object.defineProperty(doc, "cookie", { configurable: true, get() { reads += 1; return cookie; }, set() { throw new Error("cookie write"); } });
  doc.dispatchEvent = (e) => { events.push(e); return true; };
  // 22 Dec: PathLynks hands its login to the chat through authenticated.getHeaders, as its own page code does
  const getHeaders = async () => { const v = "login" in o ? o.login : { Authorization: "Bearer " + JWT }; if (v instanceof Error) throw v; return v; };
  const win = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} },
    location: { origin: o.origin, pathname: o.path || "/", search: o.search, assign() {} }, CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; this.bubbles = init && init.bubbles; } };
  const fetchImpl = async (u, init) => {
    all.push({ u: String(u), init });
    if (String(u) === SHORT) { // the site's shortlist: a POST it takes stands in the list the next GET returns
      if (init.method === "GET") return o.list ? o.list(saved) : resp(200, saved);
      const r = await o.short(u, init);
      if (r.ok) saved.push(JSON.parse(init.body));
      return r;
    }
    if (o.signed === "proxy" && String(u).endsWith("/threads")) { if (init && init.method === "POST") { o.made = true; return resp(201, { threadId: "owned-1" }); } return o.busy ? resp(429, {}) : resp(200, { threads: o.made && !o.gone ? [{ threadId: "owned-1" }] : [] }); }
    if (String(u).endsWith("/university/select")) return o.add ? o.add(u, init) : resp(200, { status: true });
    if (String(u).indexOf("/api/v1/exploration/") >= 0) return resp(200, { data: { universities: [uni(1), uni(2)], total: 2 } });
    if (u === "/student/vc-token") return resp(200, { token: "site.tok.A", expiresAt: new Date(Date.now() + 600000).toISOString(), studentId: "stu-1" });
    if (String(u).endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (String(u).endsWith("/threads")) return init && init.method === "POST" ? resp(201, { threadId: "owned-1" }) : resp(200, { threads: [] });
    return resp(200, Object.assign({ state: o.state, message: o.message, claims: [], sources: o.sources || [], ui: o.ui }, o.hostAction ? { hostAction: o.hostAction } : {}));
  };
  const base = { ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float" };
  if (o.sideBySide === false) base.sideBySide = false;
  const cfg = o.signed
    ? o.signed === "proxy" ? Object.assign(base, { mode: "proxy", key: "", turnUrl: "/api/v1/student/ai-counsellor/vc/threads", authenticated: Object.assign({ basePath: "/api/v1/student/ai-counsellor/vc" }, o.login === null ? {} : { getHeaders }), site: "" })
    : Object.assign(base, { mode: "token", key: "", turnUrl: "", tokenUrl: "/student/vc-token", apiBase: "https://vc.example.org", voiceProxy: "", site: "" })
    : Object.assign(base, { mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", site: "acme" });
  const h = W.mount(cfg, doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] });
  const shadow = h.host.shadowRoot;
  const q = { h, doc, win, all, events, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA"), reads: () => reads, setCookie: (v) => { cookie = v; } };
  q.btn = (label) => q.log.find((n) => n.tagName === "BUTTON" && n.textContent === label);
  q.ask = async (text) => { q.h.open(); await tick(20); q.input.value = text || "hello"; q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false }); await tick(40); };
  q.press = async (label) => { const b = q.btn(label); assert.ok(b, "button " + label); b.fire("click"); await tick(25); };
  q.shortCalls = () => q.all.filter((c) => c.u === SHORT && c.init.method !== "GET");
  q.readCalls = () => q.all.filter((c) => c.u === SHORT && c.init.method === "GET");
  q.o = o; q.addCalls = () => q.all.filter((c) => /university\/select/.test(c.u));
  return q;
}

test("T-077 guest cards show each exact description once and retain the tools", async () => {
  const other = { ...toolCard, id: "t1", label: "Subject Selection", purpose: "Select subjects. (after sign-in)" };
  const message = "Explore these options.\r\nUniversity Search: Find programmes.\r\nSubject Selection: Select subjects.";
  for (const [state, sources] of [
    ["ok", []], ["no_sourced_answer", []],
    ["no_sourced_answer", [{ id: "ref", kind: "web", title: "Reference", url: "https://www.bls.gov/reference" }]],
  ]) {
    const ui = surface([toolCard, other, chips]);
    const before = JSON.stringify(ui);
    const q = page({ state, sources, message, ui });
    await q.ask();
    assert.equal(q.log.textContent.split("Find programmes.").length, 2);
    assert.ok(q.log.textContent.includes(other.purpose));
    assert.deepEqual(q.log.findAll(n => n.tagName === "A" && n.textContent === "Open").map(n => n.href), [SITE + "/search", SITE + "/search"]);
    assert.equal(JSON.stringify(ui), before);
    assert.ok(q.btn("Costs"));
    q.h.destroy();
  }
});

test("T-077 guest cards use visible lines after page extraction, including Hindi", async () => {
  const hi = { ...toolCard, label: "कोर्स", purpose: "अपना कोर्स खोजें।" };
  const q = page({ message: "कोर्स: अपना कोर्स खोजें।", ui: surface([hi]) });
  await q.ask();
  assert.equal(q.log.textContent.split(hi.purpose).length, 2);
  q.h.destroy();
  const link = SITE + "/search";
  const withUrl = page({ message: "University Search: Find programmes. " + link, ui: surface([toolCard]),
    sources: [{ id: "page", kind: "web", title: toolCard.label, url: link }] });
  await withUrl.ask();
  assert.ok(!withUrl.log.textContent.includes(link));
  assert.equal(withUrl.log.textContent.split(toolCard.purpose).length, 2);
  withUrl.h.destroy();
});

test("T-077 guest cards preserve near matches and invalid UI fallback; a signed-in reply that says the card line itself drops the copy too", async () => {
  const line = "University Search: Find programmes.";
  for (const message of ["More " + line, line + " Extra", "Different: Find programmes.", "University Search:  Find programmes.", "University Search: Find programmes!", "university Search: Find programmes.", line]) {
    const q = page({ message, signed: message === line, ui: surface([toolCard]) });
    await q.ask();
    assert.equal(q.log.textContent.split(toolCard.purpose).length, message.includes(toolCard.purpose) && message !== line ? 3 : 2, message);
    q.h.destroy();
  }
  for (const ui of [null, surface([{ ...toolCard, open: {} }])]) {
    const q = page({ message: line, ui });
    await q.ask();
    assert.ok(q.log.textContent.includes(line));
    assert.equal(q.log.findAll(n => n.tagName === "A" && n.textContent === "Open").length, 0);
    q.h.destroy();
  }
});

test("C1 widget: ToolCard, Chips, StepList and ConfirmCard each render from the reply JSON, text only", async () => {
  const q = page({ ui: surface([toolCard, chips, steps, confirm({ type: "ask", text: "Compare them" }, { tickBox: "Yes, go ahead" })]) });
  await q.ask();
  const t = q.log.textContent;
  assert.match(t, /University Search/); assert.match(t, /Find programmes\./);
  const open = q.log.findAll((n) => n.tagName === "A" && n.textContent === "Open")[0];
  assert.equal(open.href, SITE + "/search");
  assert.deepEqual(q.log.findAll((n) => /\bchip\b/.test(n.className)).map((n) => n.textContent), ["Costs", "Documents"]);
  assert.equal(q.log.findAll((n) => n.tagName === "LI").length, 2);
  assert.match(t, /Shortlist this programme\?/); assert.match(t, /Programme: BEng Course 1/); assert.match(t, /Yes, go ahead/);
  q.h.destroy();
});

test("C1 widget: hostile text is shown as text, never as markup", async () => {
  const hostile = Object.assign({}, toolCard, { label: "<img src=x onerror=alert(1)>", purpose: "<script>alert(2)</script>" });
  const q = page({ ui: surface([hostile]) });
  await q.ask();
  assert.match(q.log.textContent, /<img src=x onerror=alert\(1\)>/);
  assert.equal(q.log.findAll((n) => n.tagName === "IMG" || n.tagName === "SCRIPT").length, 0);
  q.h.destroy();
});

test("C1 widget: an unknown component, a javascript link or a VC component under the basic catalog drops the whole surface", async () => {
  const bad = [
    surface([toolCard, { id: "z", component: "Carousel", items: [] }]),
    surface([Object.assign({}, toolCard, { open: { href: "javascript:alert(1)" } })]),
    surface([Object.assign({}, toolCard, { open: { href: "http://dev-new.vidysea.com/search" } })]),
    surface([Object.assign({}, toolCard, { onclick: "x" })]),
    surface([toolCard], BASIC_CAT),
    surface([Object.assign({}, chips, { items: [1, 2, 3, 4].map((n) => ({ label: "l" + n, ask: "q" + n })) })]),
  ];
  for (const ui of bad) {
    const q = page({ ui });
    await q.ask();
    assert.match(q.log.textContent, /Here is what I found\./);
    assert.equal(q.log.findAll((n) => /uicard|uichips|uisteps/.test(n.className)).length, 0);
    q.h.destroy();
  }
});

test("C1 widget: an unknown action id, an extra input or a bad value drops the confirm surface", async () => {
  const bad = [
    actShort(INPUTS) && { type: "act", id: "shortlist.remove", inputs: INPUTS },
    actShort(Object.assign({}, INPUTS, { token: "x" })),
    actShort(Object.assign({}, INPUTS, { programme_id: "../../x" })),
    actShort({ programme_id: INPUTS.programme_id, university_id: INPUTS.university_id, programme_name: "n" }),
    { type: "act", id: "shortlist.add", inputs: INPUTS, url: "https://x.example/" },
    { type: "post", href: "https://x.example/" },
  ];
  for (const a of bad) {
    const q = page({ signed: true, search: "?vc_save=1", ui: surface([confirm(a, { tickBox: "ok" })]) });
    await q.ask();
    assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 0, JSON.stringify(a));
    assert.equal(q.btn("Shortlist"), null);
    q.h.destroy();
  }
});

test("C1 widget: a Chips press sends that question as the visitor's own message", async () => {
  const q = page({ ui: surface([chips]) });
  await q.ask();
  const before = q.all.length;
  await q.press("Costs");
  const sent = q.all.slice(before).find((c) => c.u.indexOf("/chat/turns") >= 0);
  assert.ok(sent, "a turn was sent");
  assert.equal(JSON.parse(sent.init.body).text, "What will it cost?");
  q.h.destroy();
});

test("C1 widget: ConfirmCard act: nothing runs before the press, a tick box gates it, one exact request, login only to the site", async () => {
  const q = page({ signed: true, search: "?vc_save=1", ui: surface([confirm(actShort(), { tickBox: "I want this" })]) });
  await q.ask();
  assert.equal(q.shortCalls().length, 0, "nothing runs by itself");
  assert.equal(q.reads(), 1, "one look at the start for the switch code only (23 Dec); the login is not read before the press");
  await q.press("Shortlist");
  assert.equal(q.shortCalls().length, 0, "the tick box is still empty");
  q.log.find((n) => n.tagName === "INPUT").checked = true;
  await q.press("Shortlist");
  const calls = q.shortCalls();
  assert.equal(calls.length, 1);
  const init = calls[0].init;
  assert.equal(init.method, "POST");
  assert.deepEqual(JSON.parse(init.body), INPUTS);
  assert.equal(init.headers.Authorization, "Bearer " + JWT);
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  for (const c of q.all) if (c.u !== SHORT) assert.equal(JSON.stringify(c).indexOf(JWT), -1, "the login never reaches another call: " + c.u);
  assert.equal(q.shadow.textContent.indexOf(JWT), -1);
  assert.ok(q.btn("Shortlisted"), "the button shows Shortlisted");
  assert.equal(q.events.length, 1);
  assert.equal(q.events[0].type, "vc:host-action");
  assert.deepEqual(q.events[0].detail, { id: "shortlist.add", ok: true, status: 200 });
  q.h.destroy();
});

const ticks = (q) => q.log.findAll((n) => n.tagName === "INPUT");
async function programmePress(o) {
  // 22 Dec: the chat draws its own programme cards only with side by side off; there the site's page shows the results.
  const q = page(Object.assign({ signed: true, sideBySide: false, search: "?vc_save=1", hostAction: { type: "open", url: DE_URL, label: "Bachelor engineering programmes in Germany" } }, o || {}));
  await q.ask("i want btech from germany");
  return q;
}

test("C1 widget: each programme card has a Shortlist button; a press sends one POST with the closed fields; 200 shows Shortlisted", async () => {
  const q = await programmePress();
  assert.equal(q.log.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Shortlist").length, 2);
  assert.equal(q.shortCalls().length, 0, "no press, no call");
  assert.equal(q.reads(), 0, "no press, no cookie read");
  await q.press("Shortlist");
  assert.equal(q.shortCalls().length, 0, "an untouched tick box sends nothing");
  ticks(q)[0].checked = true;
  await q.press("Shortlist");
  const c = q.shortCalls();
  assert.equal(c.length, 1, "tick then press sends once");
  assert.deepEqual(JSON.parse(c[0].init.body), { programme_id: H24("b"), university_id: H24("a"), programme_name: "BEng Course 1", university_name: "University 1" });
  assert.equal(c[0].init.headers.Authorization, "Bearer " + JWT);
  assert.ok(q.btn("Shortlisted"));
  assert.equal(q.log.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Shortlist").length, 1, "the other card is untouched");
  q.h.destroy();
});

test("C1 widget: 409 says already in the shortlist; any other answer says could not do this here and links the page", async () => {
  const dup = await programmePress({ short: () => resp(409, {}) });
  ticks(dup)[0].checked = true;
  await dup.press("Shortlist");
  assert.match(dup.log.textContent, /already in your shortlist/i);
  assert.equal(dup.events[0].detail.status, 409);
  dup.h.destroy();
  for (const answer of [() => resp(500, {}), () => resp(403, {}), () => { throw new Error("net " + JWT); }, () => resp(404, {})]) {
    const q = await programmePress({ short: answer });
    ticks(q)[0].checked = true;
    await q.press("Shortlist");
    assert.match(q.log.textContent, /could not do this here/i);
    const link = q.log.findAll((n) => n.tagName === "A" && n.textContent === "Open the page")[0];
    assert.equal(link.href, SITE + "/student/shortlisted-programmes");
    assert.equal(q.log.textContent.indexOf(JWT), -1);
    q.h.destroy();
  }
});

test("C1 widget: no login (a guest), two logins or a malformed one: the sign-in line replaces the button and nothing is sent", async () => {
  for (const cookie of ["theme=x", "access_token=a.b.c; access_token=d.e.f", "access_token=notatoken"]) {
    const q = await programmePress({ cookie });
    ticks(q)[0].checked = true;
    await q.press("Shortlist");
    assert.equal(q.shortCalls().length, 0, cookie);
    assert.match(q.log.textContent, /Sign in on the site to do this\./, cookie);
    q.h.destroy();
  }
});

test("C1 widget: on a site that is not Vidysea there is no act button and nothing is sent", async () => {
  const q = page({ origin: "https://example.org", signed: true, search: "?vc_save=1", ui: surface([confirm(actShort(), { tickBox: "ok" })]) });
  await q.ask();
  assert.equal(q.btn("Shortlist"), null);
  assert.equal(q.all.filter((c) => c.u.indexOf("shortlist") >= 0).length, 0);
  assert.equal(q.reads(), 0);
  q.h.destroy();
});

test("C1 widget: pressing twice while the call is open sends one request", async () => {
  let release;
  const q = page({ signed: true, search: "?vc_save=1", ui: surface([confirm(actShort(), { tickBox: "ok" })]), short: () => new Promise((r) => { release = () => r(resp(200, {})); }) });
  await q.ask();
  q.log.find((n) => n.tagName === "INPUT").checked = true;
  const b = q.btn("Shortlist");
  b.fire("click"); b.fire("click"); await tick(20);
  release(); await tick(20);
  assert.equal(q.shortCalls().length, 1);
  q.h.destroy();
});

// 23 Dec (row 11): "add <programme> to my shortlist" draws this card. "Shortlisted" is said only when the student's own list shows the programme.
const pressShort = async (o, presses) => {
  const q = page(Object.assign({ signed: true, search: "?vc_save=1", ui: surface([confirm(actShort(), Object.assign({ tickBox: "ok" }, o.hi ? { title: "इस कोर्स को अपनी Vidysea शॉर्टलिस्ट में जोड़ें", button: { label: "शॉर्टलिस्ट करें", action: actShort() } } : {}))]) }, o));
  await q.ask();
  q.log.find((n) => n.tagName === "INPUT").checked = true;
  for (let i = 0; i < (presses || 1); i++) q.btn(o.hi ? "शॉर्टलिस्ट करें" : "Shortlist").fire("click");
  await tick(40);
  return q;
};
const pageLinks = (q, label) => q.log.findAll((n) => n.tagName === "A" && n.textContent === (label || "Open the page"));

test("row 11 widget: a press saves once and reads the student's list back once before it says Shortlisted", async () => {
  for (const presses of [1, 3]) {
    const q = await pressShort({}, presses);
    assert.equal(q.shortCalls().length, 1, "one save for " + presses + " presses");
    assert.equal(q.readCalls().length, 1);
    const read = q.readCalls()[0].init;
    assert.equal(read.body, undefined);
    assert.equal(read.headers.Authorization, "Bearer " + JWT);
    assert.equal(read.credentials, "omit");
    assert.ok(q.btn("Shortlisted"));
    assert.equal(q.shadow.textContent.indexOf(JWT), -1);
    q.btn("Shortlisted").fire("click"); await tick(20);
    assert.equal(q.shortCalls().length, 1, "a press on Shortlisted sends nothing");
    q.h.destroy();
  }
  const wrapped = await pressShort({ list: (rows) => resp(200, { data: rows }) });
  assert.ok(wrapped.btn("Shortlisted"));
  wrapped.h.destroy();
});

test("row 11 widget: a save the list does not show, or a list that cannot be read, is never called Shortlisted; the page is offered and nothing is sent again", async () => {
  for (const list of [() => resp(200, []), () => resp(200, [{ programme_id: H24("f") }, null, "x"]), () => resp(500, {}), () => resp(401, {}), () => resp(200, null, true), () => { throw new Error("net " + JWT); }]) {
    const q = await pressShort({ list });
    assert.equal(q.btn("Shortlisted"), null);
    assert.match(q.log.textContent, /not showing on your list yet/);
    assert.equal(pageLinks(q)[0].href, SITE + "/student/shortlisted-programmes");
    q.btn("Shortlist").fire("click"); await tick(20);
    assert.equal(q.shortCalls().length, 1);
    assert.equal(q.shadow.textContent.indexOf(JWT), -1);
    q.h.destroy();
  }
  const hi = await pressShort({ hi: true, list: () => resp(200, []) });
  assert.match(hi.log.textContent, /अभी आपकी सूची में नहीं दिख रहा/);
  assert.equal(pageLinks(hi, "पेज खोलें").length, 1);
  hi.h.destroy();
});

test("row 11 widget: a refused save says it was not added, no answer says to check the list; neither reads the list, and already listed is said so", async () => {
  for (const [short, said] of [[() => resp(400, {}), /was not added/], [() => resp(403, {}), /was not added/], [() => resp(502, {}), /to see if it was added/], [() => { throw new Error("net"); }, /to see if it was added/]]) {
    const q = await pressShort({ short });
    assert.match(q.log.textContent, said);
    assert.equal(q.btn("Shortlisted"), null);
    assert.equal(pageLinks(q).length, 1);
    assert.equal(q.readCalls().length, 0);
    q.h.destroy();
  }
  const dup = await pressShort({ short: () => resp(409, {}) });
  assert.match(dup.log.textContent, /Already in your shortlist/);
  assert.equal(dup.readCalls().length, 0);
  dup.h.destroy();
  const hi = await pressShort({ hi: true, short: () => resp(400, {}) });
  assert.match(hi.log.textContent, /इसे जोड़ा नहीं गया/);
  hi.h.destroy();
});

test("C1 widget: an act button needs a tick box; without one the whole surface is dropped", async () => {
  const q = page({ signed: true, search: "?vc_save=1", ui: surface([confirm(actShort())]) });
  await q.ask();
  assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 0);
  assert.equal(q.btn("Shortlist"), null);
  q.h.destroy();
});

test("C1 widget: the Shortlist actions need a signed-in window on the dev site: off for guests and key mode, even with vc_save=1", async () => {
  for (const o of [{}, { search: "?vc_save=1" }, { signed: true, origin: "https://other.example.test" }, { signed: true, origin: "https://other.example.test", search: "?vc_save=1" }]) {
    const q = page(Object.assign({ hostAction: { type: "open", url: DE_URL, label: "x" }, ui: surface([confirm(actShort(), { tickBox: "ok" })]) }, o));
    await q.ask("i want btech from germany");
    assert.equal(q.log.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Shortlist").length, 0, JSON.stringify(o));
    assert.equal(q.shortCalls().length, 0);
    assert.equal(q.reads(), 0);
    q.h.destroy();
  }
});

// 15 Dec 2026 (G1): the first real press was checked on the dev site (200, the programme appeared on the shortlist page), so the Shortlist button
// no longer needs ?vc_save=1. Save (favourites) keeps that gate until its own press is checked.
test("G1 widget: a signed-in window on the dev site shows Shortlist without vc_save=1; Save stays behind vc_save=1", async () => {
  const q = page({ signed: true, hostAction: { type: "open", url: DE_URL, label: "x" }, ui: surface([confirm(actShort(), { tickBox: "ok" })]) });
  await q.ask("i want btech from germany");
  assert.ok(q.log.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Shortlist").length >= 1);
  assert.equal(q.log.findAll((n) => n.tagName === "BUTTON" && n.textContent === "Save").length, 0);
  q.h.destroy();
});

test("C1 widget: the button and the result lines follow the reply script (en, hi)", async () => {
  const cases = [
    ["Here is what I found.", "Shortlist", "Shortlisted"],
    ["यह रहा जो मुझे मिला।", "शॉर्टलिस्ट करें", "शॉर्टलिस्ट हो गया"],
  ];
  for (const [message, label, done] of cases) {
    const q = await programmePress({ message });
    assert.ok(q.btn(label), label);
    ticks(q)[0].checked = true;
    await q.press(label);
    assert.ok(q.btn(done), done);
    q.h.destroy();
  }
  const fail = await programmePress({ message: "यह रहा जो मुझे मिला।", short: () => resp(500, {}) });
  ticks(fail)[0].checked = true;
  await fail.press("शॉर्टलिस्ट करें");
  assert.match(fail.log.textContent, /यहाँ यह नहीं हो सका/);
  assert.ok(fail.log.findAll((n) => n.tagName === "A" && n.textContent === "पेज खोलें").length === 1);
  fail.h.destroy();
});

test("C1 widget: vc:host-action carries the status for a 200, 409, 500 and a lost connection", async () => {
  for (const [answer, status, ok] of [[() => resp(200, {}), 200, true], [() => resp(409, {}), 409, false], [() => resp(500, {}), 500, false], [() => { throw new Error("net"); }, 0, false]]) {
    const q = await programmePress({ short: answer });
    ticks(q)[0].checked = true;
    await q.press("Shortlist");
    assert.equal(q.events.length, 1, String(status));
    assert.deepEqual(q.events[0].detail, { id: "shortlist.add", ok, status });
    q.h.destroy();
  }
});

test("C1 widget: links go only to the platform's own hosts; user-info, look-alike hosts, other ports and control characters drop the surface", async () => {
  const hrefs = ["https://dev-new.vidysea.com@evil.example/search", "https://dev-new.vidysea.com.evil.example/", "https://evil.example/", "https://dev-new.vidysea.com:8443/search", "https://user:pw@dev-new.vidysea.com/search"];
  const bads = hrefs.map((href) => surface([Object.assign({}, toolCard, { open: { href } })]));
  bads.push(surface([Object.assign({}, toolCard, { label: "bad\u0007label" })]), surface([Object.assign({}, chips, { items: [{ label: "x", ask: "a\nb" }] })]), surface([Object.assign({}, toolCard, { purpose: "   " })]));
  bads.push(surface([confirm({ type: "open", href: "https://evil.example/" })]));
  for (const ui of bads) {
    const q = page({ ui });
    await q.ask();
    assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 0, JSON.stringify(ui[1].updateComponents.components[1]).slice(0, 80));
    q.h.destroy();
  }
  for (const host of ["www.vidysea.com", "preprodpathlynks.vidysea.com", "pathlynks.vidysea.com"]) {
    const q = page({ ui: surface([Object.assign({}, toolCard, { open: { href: "https://" + host + "/x" } })]) });
    await q.ask();
    assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 1, host);
    q.h.destroy();
  }
});

test("C1 widget: a chip works once; after the press it is disabled", async () => {
  const q = page({ ui: surface([chips]) });
  await q.ask();
  const before = q.all.length;
  const b = q.btn("Costs");
  b.fire("click"); await tick(40);
  assert.equal(b.disabled, true);
  b.fire("click"); await tick(40);
  assert.equal(q.all.slice(before).filter((c) => c.u.indexOf("/chat/turns") >= 0).length, 1);
  q.h.destroy();
});

test("C1 widget: a chip press the send refuses leaves the chip enabled", async () => {
  const q = page({ ui: surface([chips]) });
  await q.ask();
  const first = q.btn("Costs"), second = q.btn("Documents");
  first.fire("click"); second.fire("click"); // the second press comes while the first send is open
  await tick(40);
  assert.equal(first.disabled, true, "the started send disables its chip");
  assert.equal(second.disabled, false, "the refused press leaves its chip enabled");
  q.h.destroy();
  const gone = page({ ui: surface([chips]) });
  await gone.ask();
  const c = gone.btn("Costs");
  gone.h.destroy();
  c.fire("click"); await tick(20);
  assert.equal(c.disabled, false, "a closed chat refuses and the chip stays enabled");
});

test("C1 widget: a crisis or sign-in reply that carries ui draws nothing", async () => {
  for (const state of ["escalated", "sign_in_required"]) {
    const q = page({ state, ui: surface([toolCard, chips]), message: "Please talk to someone." });
    await q.ask();
    const drawn = q.log.findAll((n) => /uicard|uichips/.test(n.className)).length;
    assert.equal(drawn, 0, state);
    q.h.destroy();
  }
});

test("28 Dec (T-04): a sign-in reply draws its question chips, and only when nothing else came with them", async () => {
  const q = page({ state: "sign_in_required", ui: surface([chips]), message: "They show after you sign in." });
  await q.ask();
  assert.equal(q.log.findAll((n) => /uichips/.test(n.className)).length, 1);
  assert.ok(q.btn("Costs"));
  q.h.destroy();
  for (const [state, ui] of [["escalated", surface([chips])], ["sign_in_required", surface([toolCard])], ["sign_in_required", surface([chips, toolCard])]]) {
    const p = page({ state, ui, message: "They show after you sign in." });
    await p.ask();
    assert.equal(p.log.findAll((n) => /uicard|uichips/.test(n.className)).length, 0, state + JSON.stringify(ui).length);
    p.h.destroy();
  }
});

test("C1 widget: a card button opens the page's own site in this tab, another platform host in a new tab, any other host not at all (rule 6)", async () => {
  const other = Object.assign({}, toolCard, { open: { href: "https://www.vidysea.com/x" } }); // a platform host, but not this page's host
  const q = page({ ui: surface([other, chips]) });
  await q.ask();
  const links = q.log.findAll((n) => n.tagName === "A" && /uibtn/.test(n.className));
  assert.equal(links.length, 1, "a link to the other platform host is drawn");
  assert.equal(links[0].target, "_blank");
  assert.equal(links[0].rel, "noopener noreferrer");
  assert.equal(links[0].href, "https://www.vidysea.com/x");
  q.h.destroy();
  const own = page({ ui: surface([Object.assign({}, toolCard, { open: { href: SITE + "/x" } })]) });
  await own.ask();
  const ol = own.log.findAll((n) => n.tagName === "A" && /uibtn/.test(n.className));
  assert.equal(ol.length, 1, "own site link is drawn");
  assert.ok(!ol[0].target, "same tab");
  own.h.destroy();
});

test("C1 widget: ConfirmCard act shows only the programme and university that will be sent, not the server fields", async () => {
  const q = page({ signed: true, search: "?vc_save=1", ui: surface([confirm(actShort(), { tickBox: "I want this", fields: [{ label: "Programme", value: "MSc Data Science" }, { label: "Extra", value: "Something else" }] })]) });
  await q.ask();
  const text = q.log.textContent;
  assert.ok(text.indexOf("BEng Course 1") >= 0 && text.indexOf("University 1") >= 0, "the sent names are shown");
  assert.equal(text.indexOf("MSc Data Science"), -1, "the server field is not shown");
  assert.equal(text.indexOf("Something else"), -1);
  q.h.destroy();
});

test("C1 widget: invisible and direction-control text drops the surface (right-to-left override, zero-width only)", async () => {
  const bads = [
    surface([Object.assign({}, toolCard, { label: "Search \u202Eevil" })]),
    surface([Object.assign({}, toolCard, { purpose: "\u200b\u200b" })]),
    surface([Object.assign({}, chips, { items: [{ label: "x\u0085y", ask: "ok" }] })]),
    surface([confirm(actShort(Object.assign({}, INPUTS, { programme_name: "Prog\u2066x" })), { tickBox: "ok" })]),
  ];
  for (const ui of bads) {
    const q = page({ signed: true, search: "?vc_save=1", ui });
    await q.ask();
    assert.equal(q.log.findAll((n) => /uicard|uichips/.test(n.className)).length, 0);
    q.h.destroy();
  }
});

test("C1 review 2: Hindi with a zero-width joiner or non-joiner keeps its card; soft hyphen and word joiner still drop it", async () => {
  const good = surface([Object.assign({}, toolCard, { label: "\u0915\u094d\u200d\u0937 search", purpose: "\u0936\u094d\u0930\u0940\u200c\u0932\u0902\u0915\u093e" })]);
  const g = page({ signed: true, search: "?vc_save=1", ui: good });
  await g.ask();
  assert.equal(g.log.findAll((n) => /uicard/.test(n.className)).length, 1, "ZWJ/ZWNJ Hindi is valid text");
  g.h.destroy();
  for (const bad of [{ label: "\u200d\u200c" }, { label: "Search\u00adx" }, { purpose: "a\u2060b" }, { purpose: "a\u061cb" }]) {
    const q = page({ signed: true, search: "?vc_save=1", ui: surface([Object.assign({}, toolCard, bad)]) });
    await q.ask();
    assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 0, JSON.stringify(bad));
    q.h.destroy();
  }
});

test("C1 review 2: tick, untick, press sends nothing", async () => {
  const q = await programmePress();
  ticks(q)[0].checked = true;
  ticks(q)[0].checked = false;
  await q.press("Shortlist");
  assert.equal(q.shortCalls().length, 0);
  q.h.destroy();
});

test("C1 widget: the tick box has one drawing, shared by the switch card and the ConfirmCard (rule 2)", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  assert.equal((src.match(/\.type\s*=\s*"checkbox"/g) || []).length, 1);
});

// R37-12 reviews A+B (16 Dec): a signed-in draft carried over a host remount goes back only to the same student (the token's student id).
test("R37-12 remount: a signed-in draft returns for the same student and never for a different one", async () => {
  const win = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {}, open() { return null; }, resizeTo() {}, history: { pushState() {} },
    location: { origin: SITE, pathname: "/student/shortlisted-programmes", search: "", assign() {} } };
  let who = "stu-1";
  const fetchImpl = async (u, init) => {
    if (u === "/student/vc-token") return resp(200, { token: "site.tok." + who, expiresAt: new Date(Date.now() + 600000).toISOString(), studentId: who });
    if (String(u).endsWith("/profile")) return resp(200, { memory: { items: [] } });
    if (String(u).endsWith("/threads")) return init && init.method === "POST" ? resp(201, { threadId: "owned-1" }) : resp(200, { threads: [] });
    return resp(200, { state: "ok", message: "x", claims: [], sources: [] });
  };
  const cfg = () => ({ ok: true, errors: [], title: "Career Counsellor", color: "#1f5fbf", voice: false, warnings: [], theme: "light", layout: "float",
    mode: "token", key: "", turnUrl: "", tokenUrl: "/student/vc-token", apiBase: "https://vc.example.org", voiceProxy: "", site: "" });
  const mk = async () => { const doc = makeDoc(); Object.defineProperty(doc, "cookie", { configurable: true, get() { return "access_token=" + JWT; }, set() {} });
    const h = W.mount(cfg(), doc, fetchImpl, { win, nudgeMs: [0, 0], profilePollMs: [] }); await h.ready; await tick(20);
    return { h, input: h.host.shadowRoot.find((n) => n.tagName === "TEXTAREA"), panel: byClass(h.host.shadowRoot, "panel") }; };
  const a = await mk(); a.h.open(); a.input.value = "Which universities have I shortlisted?"; a.h.destroy();
  const b = await mk();
  assert.equal(b.panel.hidden, false, "same student: the chat is open again");
  assert.equal(b.input.value, "Which universities have I shortlisted?", "same student: the draft is back");
  b.input.value = "student one private draft"; b.h.destroy(); who = "stu-2";
  const c = await mk();
  assert.equal(c.input.value, "", "a different student never sees the draft");
  assert.equal(c.panel.hidden, true, "a different student: the chat does not reopen either");
  c.h.destroy(); assert.equal(win.__vcWidgetCarry && win.__vcWidgetCarry.draft, "", "c left an empty draft");
  win.location.pathname = "/student/reports";
  const d = await mk(); assert.equal(d.panel.hidden, true, "another page: the panel stays closed"); d.h.destroy();
});

// ---- 22 Dec 2026 (side by side): adding a university to "Your selected universities" on PathLynks ----
const PL = "https://preprodpathlynks.vidysea.com", PL_ADD = PL + "/api/pathlynks-quest/university/select", PL_LIST = PL + "/career-quest/university-selection";
const UNI = "Heidelberg University", PL_PROXY = "/api/v1/student/ai-counsellor/vc/";
const addCard = (inputs, over) => Object.assign(confirm({ type: "act", id: "pl.university.add", inputs: inputs || { university_name: UNI } }, { title: "Add this university to your PathLynks list?", fields: [{ label: "University", value: "something else" }], tickBox: "Adding this means your roadmap has to be built again." }), { button: { label: "Add", action: { type: "act", id: "pl.university.add", inputs: inputs || { university_name: UNI } } } }, over || {});
async function addPage(o) { const q = page(Object.assign({ signed: "proxy", origin: PL, path: "/career-quest/roadmap", ui: surface([addCard()]) }, o || {})); await q.ask("add Heidelberg University to my list"); return q; }
const tickIt = (q) => { q.log.find((n) => n.tagName === "INPUT").checked = true; };
const linkTo = (q, label) => q.log.findAll((n) => n.tagName === "A" && n.textContent === label).map((n) => n.href);

test("C5: the PathLynks add needs the tick and the press, sends one exact call to the page's own site, and says Added only then", async () => {
    const q = await addPage();
    assert.match(q.log.textContent, /University: Heidelberg University/, "the card shows exactly what will be sent"); assert.doesNotMatch(q.log.textContent, /something else|Programme:/);
    await q.press("Add"); assert.equal(q.addCalls().length, 0, "the tick box is still empty");
    tickIt(q); await q.press("Add");
    const calls = q.addCalls(); assert.deepEqual(calls.map((c) => c.u), [PL_ADD]);
    assert.equal(calls[0].init.method, "POST"); assert.equal(calls[0].init.redirect, "error"); assert.equal(calls[0].init.credentials, "omit");
    assert.deepEqual(JSON.parse(calls[0].init.body), { action: "add", name: UNI, location: "", type: "Other", source: "own" });
    assert.equal(calls[0].init.headers.Authorization, "Bearer " + JWT);
    for (const c of q.all) if (c.u !== PL_ADD) { assert.ok(c.u.startsWith(PL_PROXY), "every other call is the site's own chat route: " + c.u); assert.equal(String(c.init && c.init.body).indexOf(JWT), -1, "and carries no login in its body"); }
    assert.equal(q.shadow.textContent.indexOf(JWT), -1); assert.equal(q.reads(), 0, "no cookie is read");
    assert.match(q.log.textContent, /Added\. Your roadmap has to be built again\./); assert.deepEqual(linkTo(q, "Reload the page"), [PL + "/career-quest/roadmap"]);
    assert.ok(q.btn("Added").disabled); q.btn("Added").fire("click"); await tick(25); assert.equal(q.addCalls().length, 1, "never twice");
    assert.deepEqual(q.events.map((e) => e.detail), [{ id: "pl.university.add", ok: true, status: 200 }]);
    q.h.destroy();
});
test("C5: any other answer never says Added; a full list, no sign-in and no answer each have their own words", async () => {
  const no = (code) => () => resp(code, { status: false });
  for (const [name, o, want, link, again] of [
    ["400", { add: no(400) }, /The site did not add it\. You can have up to 8\./, true, true],
    ["409", { add: no(409) }, /The site did not add it\. You can have up to 8\./, true, true],
    ["401", { add: no(401) }, /Sign in on the site to do this\./, false, false],
    ["403: the site's own code for an expired sign-in", { add: no(403) }, /Sign in on the site to do this\./, false, false],
    ["404", { add: no(404) }, /Could not do this here\./, true, true],
    ["500", { add: no(500) }, /The site did not answer\. Open your list to see if it was added\./, true, true],
    ["lost connection", { add: () => { throw new Error("net"); } }, /The site did not answer\. Open your list to see if it was added\./, true, true],
    ["the site says the session is over", { late: new Error("Session unavailable") }, /^I couldn't verify this chat\. Please check your login and try again\.$/, false, false],
    ["no login handed over", { late: {} }, /Sign in on the site to do this\./, false, false],
    ["a login of another shape", { late: { Authorization: "Bearer not-a-login" } }, /Sign in on the site to do this\./, false, false],
    ["another kind of login", { late: { Authorization: "Basic " + JWT } }, /Sign in on the site to do this\./, false, false],
  ]) {
    const q = await addPage(o); tickIt(q); if (o.late) q.o.login = o.late; await q.press("Add");
    assert.match(q.log.textContent, want, name); assert.doesNotMatch(q.log.textContent, /Added|roadmap has to be built again\.Reload/, name);
    assert.equal(q.addCalls().length, o.late ? 0 : 1, name);
    assert.deepEqual(linkTo(q, "Open your list"), link ? [PL_LIST] : [], name); assert.equal(!!q.btn("Add"), again, name + ": can be pressed again");
    assert.deepEqual(linkTo(q, "Reload the page"), [], name);
    if (again) { await q.press("Add"); assert.deepEqual(linkTo(q, "Open your list"), [PL_LIST], name + ": one link"); }
    q.h.destroy();
  }
});
test("C5: when this chat is no longer the signed-in student's (another account in another tab), nothing is sent", async () => {
  const q = await addPage(); tickIt(q); q.o.gone = true; await q.press("Add");
  assert.equal(q.addCalls().length, 0); assert.match(q.log.textContent, /^I couldn't verify this chat\. Please check your login and try again\.$/, "the other student's chat and its card are gone"); q.h.destroy();
  const busy = await addPage(); tickIt(busy); busy.o.busy = true; await busy.press("Add"); await tick(400);
  assert.equal(busy.addCalls().length, 0, "ownership not proven: nothing is sent"); assert.doesNotMatch(busy.log.textContent, /Added/); busy.h.destroy();
});
test("C5: the card is drawn only for a signed-in student on the PathLynks test site; the shortlist button stays on Vidysea's", async () => {
  for (const [name, o] of [["a guest", { signed: false }], ["the Vidysea test site", { origin: SITE }], ["the real PathLynks", { origin: "https://pathlynks.vidysea.com" }], ["switched off", { sideBySide: false }], ["a page that hands over no login", { login: null }], ["the token route", { signed: true }]]) {
    const q = await addPage(o); assert.equal(q.btn("Add"), null, name); assert.equal(q.log.find((n) => n.tagName === "INPUT"), null, name + ": no tick box that leads nowhere");
    assert.equal(q.addCalls().length, 0, name); assert.match(q.log.textContent, /Here is what I found/, name); q.h.destroy();
  }
  const s = await addPage({ ui: surface([confirm(actShort(), { tickBox: "ok" })]) }); assert.equal(s.btn("Shortlist"), null, "no Shortlist call from PathLynks"); assert.equal(s.shortCalls().length, 0); s.h.destroy();
});
test("C5: only one university name goes in; anything else drops the card", async () => {
  for (const inputs of [{ university_name: "" }, { university_name: "   " }, { university_name: "A\u202eB" }, { university_name: "x".repeat(121) }, { university_name: 5 }, { name: UNI }, { university_name: UNI, action: "remove" }, { university_name: UNI, url: PL_ADD }, {}]) {
    const q = await addPage({ ui: surface([addCard(inputs)]) }); assert.equal(q.log.findAll((n) => /uicard/.test(n.className)).length, 0, JSON.stringify(inputs)); assert.equal(q.btn("Add"), null); q.h.destroy();
  }
  const q = await addPage({ ui: surface([addCard(undefined, { tickBox: undefined })]) }); assert.equal(q.btn("Add"), null, "no tick box, no card"); q.h.destroy();
});
test("C5: the card and its answers in Hindi", async () => {
  const ui = surface([addCard(undefined, { title: "क्या इस विश्वविद्यालय को आपकी PathLynks सूची में जोड़ें?" })]);
  const q = await addPage({ ui }); assert.match(q.log.textContent, /विश्वविद्यालय: Heidelberg University/); tickIt(q); await q.press("Add"); assert.ok(q.btn("जुड़ गया")); assert.match(q.log.textContent, /जुड़ गया। आपका रोडमैप फिर से बनाना होगा।/); assert.deepEqual(linkTo(q, "पेज दोबारा लोड करें"), [PL + "/career-quest/roadmap"]); q.h.destroy();
  const full = await addPage({ ui, add: () => resp(400, {}) }); tickIt(full); await full.press("Add"); assert.match(full.log.textContent, /साइट ने इसे नहीं जोड़ा। आप ज़्यादा से ज़्यादा 8 रख सकते हैं।/); full.h.destroy();
});

// 28 Dec repair: a tool card whose page is already open has no open button; on another page it has one.
test("ToolCard: no open button when the page is already open", async () => {
  const here = page({ ui: surface([toolCard]), path: "/search" });
  await here.ask();
  assert.equal(here.log.findAll((n) => n.tagName === "A" && n.textContent === "Open").length, 0);
  assert.match(here.log.textContent, /University Search/);
  here.h.destroy();
  const other = page({ ui: surface([toolCard]), path: "/student/dashboard" });
  await other.ask();
  assert.equal(other.log.findAll((n) => n.tagName === "A" && n.textContent === "Open").length, 1);
  other.h.destroy();
});
