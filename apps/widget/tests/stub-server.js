"use strict";
// Local stub for the demo and the browser smoke. NOT the real API: canned replies keyed on words in the message.
//   node apps/widget/tests/stub-server.js [port]     (default 5174; never use 8080, 8787 or 3399)
// Serves demo.html, /widget/vc-widget.js and /widget/vc-widget.v1.js (the same file), the key-mode route
// POST /v1/public/chat/turns (needs X-VC-Key: vck_demo_key) and the proxy-mode route POST /api/vc (no key).
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const KEY = "vck_demo_key";

function reply(text) {
  const t = text.toLowerCase();
  if (t.includes("revoke")) return { status: 401, body: { error: "unauthorized" } };
  if (t.includes("ratelimit")) return { status: 429, headers: { "retry-after": "3" }, body: { error: "rate_limited", helpline: "Tele-MANAS 14416" } };
  if (t.includes("boom")) return { status: 500, body: { error: "internal", helpline: "Tele-MANAS 14416 (24x7) · Emergency 112" } };
  if (t.includes("crisis")) return { status: 200, body: { state: "escalated", message: "I am really sorry you are feeling this way. You are not alone.", claims: [], sources: [] } };
  if (t.includes("nosource")) {
    return { status: 200, body: { state: "no_sourced_answer", message: "I could not find a sourced answer to that.", claims: [], sources: [{ id: "w1", kind: "web", title: "Example govt page", url: "https://example.org/page" }, { id: "w2", kind: "web", title: "Bad link", url: "javascript:alert(document.domain)" }] } };
  }
  if (t.includes("xss")) return { status: 200, body: { state: "ok", message: "<img src=x onerror=\"window.__xss=1\"><b>bold</b>", claims: [{ text: "<script>window.__xss=2</script>", kind: "fact", sourceIds: [], status: "unverified" }], sources: [{ id: "s", kind: "toc", title: "<i>title</i>", url: undefined }] } };
  return {
    status: 200,
    delay: t.includes("slow") ? 1500 : 150,
    body: { state: "ok", message: "Computer Science is a strong option if you like problem solving. Typical first-year fees vary by college.", claims: [{ text: "Fees vary by college", kind: "fact", sourceIds: ["a"], status: "verified" }, { text: "Placement rates differ by year", kind: "fact", sourceIds: [], status: "unverified" }], sources: [{ id: "a", kind: "toc", title: "Course guide" }, { id: "w", kind: "web", title: "AICTE", url: "https://www.aicte-india.org/" }] },
  };
}

// Signed-in routes (the proxy base path the host gives the widget). Made-up facts only: the count comes from the x-demo-facts header (a number, or "hostile").
const API = "/api/v1/student/ai-counsellor/vc";
const MADE_UP = [["favourite_subject", "Mathematics"], ["preferred_city", "Pune"], ["career_interest", "Data science"], ["exam_taken", "12th board"], ["study_mode", "Full time"], ["budget_range", "Up to 3 lakh a year"],
  ["hobby", "Chess"], ["language", "English and Hindi"], ["stream", "Science"], ["goal", "A good engineering college"], ["strength", "Problem solving"], ["weak_spot", "Public speaking"]];
const HOSTILE = [["<img src=x onerror=\"window.__x=1\">", "<script>window.__x=2</script>"], ["note_two", "</text><circle r=999 />"], ["note_three", "\"><svg onload=1>"], ["link_a", "javascript:alert(1)"],
  ["link_b", "https://evil.test/"], ["amp", "&amp;"], ["k".repeat(200), "12th"], ["emoji", "\u{1F600}".repeat(40)], ["WWWWWWWWWWWWWW", "WWWWWWWWWWWWWW"], ["note_ten", "plain"]];
function factItems(spec) {
  const hostile = String(spec) === "hostile";
  const n = hostile ? HOSTILE.length : (/^\d{1,3}$/.test(String(spec)) ? Number(spec) : 3);
  const out = [];
  for (let i = 0; i < n; i++) {
    const kv = hostile ? HOSTILE[i] : [MADE_UP[i % MADE_UP.length][0] + (i >= MADE_UP.length ? "_" + (Math.floor(i / MADE_UP.length) + 1) : ""), MADE_UP[i % MADE_UP.length][1]];
    out.push({ factId: "demo-f" + i, key: kv[0], value: kv[1], status: i % 4 === 3 ? "proposed" : "confirmed", source: "chat", readOnly: false });
  }
  return out;
}

function start(port) {
  const log = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "GET" && (url.pathname === "/demo.html" || url.pathname === "/")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(ROOT, "demo.html")));
    }
    if (req.method === "GET" && /^\/widget\/vc-widget(\.v1)?\.js$/.test(url.pathname)) {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(ROOT, "src", "vc-widget.js")));
    }
    if (req.method === "GET" && /^\/widget\/vc-widget-voice(\.v1)?\.js$/.test(url.pathname)) {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(ROOT, "src", "voice.js")));
    }
    if (req.method === "GET" && url.pathname === "/__log") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(log));
    }
    if (url.pathname.indexOf(API + "/") === 0) {
      const sub = url.pathname.slice(API.length);
      const send = (status, body, delay) => setTimeout(() => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); }, delay || 0);
      if (req.method === "GET" && sub === "/profile") return send(200, { memory: { items: factItems(req.headers["x-demo-facts"]) } });
      if (req.method === "GET" && sub === "/threads") return send(200, { threads: [{ threadId: "demo-1", createdAt: "2026-11-01T10:00:00Z", lastActivityAt: "2026-11-01T10:00:00Z" }] });
      if (req.method === "GET" && /^\/threads\/[A-Za-z0-9_-]+$/.test(sub)) return send(200, { threadId: sub.split("/")[2], turns: [] });
      if (req.method === "POST") {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
          log.push({ path: url.pathname, key: null, cookie: req.headers.cookie ? "present" : null, body: raw });
          if (sub === "/threads") return send(201, { threadId: "demo-2" });
          if (/^\/threads\/[A-Za-z0-9_-]+\/turns$/.test(sub)) { let text = ""; try { text = String(JSON.parse(raw).text || ""); } catch (e) { /* bad body */ } const r = reply(text); return send(r.status, r.body, r.delay); }
          if (/\/decision$/.test(sub)) return send(200, {});
          return send(404, {});
        });
        return;
      }
    }
    if (req.method === "POST" && (url.pathname === "/v1/public/chat/turns" || url.pathname === "/api/vc")) {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        let text = "";
        try { text = String(JSON.parse(raw).text || ""); } catch (e) { /* bad body */ }
        const key = req.headers["x-vc-key"];
        log.push({ path: url.pathname, key: key === undefined ? null : key, cookie: req.headers.cookie ? "present" : null, body: raw });
        const proxy = url.pathname === "/api/vc";
        const r = !proxy && key !== KEY ? { status: 401, body: { error: "unauthorized" } } : reply(text);
        setTimeout(() => {
          res.writeHead(r.status, Object.assign({ "content-type": "application/json" }, r.headers || {}));
          res.end(JSON.stringify(r.body));
        }, r.delay || 0);
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

// 22 Dec 2026 (side by side): a small page DOM for the tests that read the site's own pages. No jsdom. The markup copies what was seen on the
// live search page: the results column is MISSING while the page loads, a card has a name, a place and a rank and NO fee or link, and pulsing
// placeholders are there on a finished page too.
class PageNode {
  constructor(tag, attrs, kids) {
    this.tagName = String(tag).toUpperCase(); this.attrs = Object.assign({}, attrs); this.kids = []; this.parentNode = null; this.handlers = {}; this.clicks = 0;
    for (const k of [].concat(kids === undefined ? [] : kids)) this.append(k);
  }
  append(k) { if (typeof k !== "string") k.parentNode = this; this.kids.push(k); return this; }
  get children() { return this.kids.filter((k) => typeof k !== "string"); }
  get parentElement() { return this.parentNode; }
  get nextElementSibling() { const s = this.parentNode ? this.parentNode.children : []; return s[s.indexOf(this) + 1] || null; }
  get id() { return this.attrs.id || ""; }
  get type() { return this.attrs.type || ""; }
  get value() { return this.attrs.value; }
  get hidden() { return "hidden" in this.attrs; }
  get isConnected() { return true; }
  get textContent() { return this.kids.map((k) => (typeof k === "string" ? k : k.textContent)).join(""); }
  getAttribute(k) { return k in this.attrs ? String(this.attrs[k]) : null; }
  hasAttribute(k) { return k in this.attrs; }
  // "gone": display none; "unseen": visibility hidden (it keeps its box)
  is(flag) { for (let n = this; n; n = n.parentNode) if (n[flag]) return true; return false; }
  getClientRects() { return this.is("gone") || this.closest("[hidden]") ? [] : [this.box || { width: 10, height: 10 }]; }
  getBoundingClientRect() { const b = this.getClientRects()[0] || {}; return Object.assign({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, b); }
  checkVisibility(o) { return !this.is("gone") && !this.closest("[hidden]") && !(o && o.checkVisibilityCSS && this.is("unseen")); }
  matches(sel) { return sel.split(",").some((s) => pageMatch(this, pageSteps(s.trim()))); }
  closest(sel) { for (let n = this; n; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  querySelectorAll(sel) { const out = []; const go = (n) => n.children.forEach((c) => { if (c.matches(sel)) out.push(c); go(c); }); go(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener(t, fn) { this.handlers[t] = (this.handlers[t] || []).filter((f) => f !== fn); }
  click() { this.clicks += 1; (this.handlers.click || []).slice().forEach((f) => f({ type: "click", target: this, isTrusted: false })); }
}
// One selector as steps [{part, child}], last first. Knows tag, #id, .class, [attr] and [attr="v"], a space and >.
function pageSteps(sel) {
  const parts = sel.match(/(?:\[[^\]]*\]|[^\s>[])+|>/g) || [], out = [];
  let child = false;
  for (const p of parts) { if (p === ">") { child = true; continue; } out.push({ part: p, child }); child = false; }
  return out.reverse();
}
function pagePart(n, part) {
  const bits = part.match(/\[[^\]]*\]|[#.]?[A-Za-z0-9_-]+|\*/g) || [];
  return bits.length > 0 && bits.every((b) => {
    if (b === "*") return true;
    if (b[0] === "#") return n.id === b.slice(1);
    if (b[0] === ".") return (" " + (n.attrs.class || "") + " ").includes(" " + b.slice(1) + " ");
    if (b[0] === "[") { const m = /^\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(b); return !!m && n.hasAttribute(m[1]) && (m[2] === undefined || n.getAttribute(m[1]) === m[2]); }
    return n.tagName === b.toUpperCase();
  });
}
function pageMatch(n, steps) {
  if (!steps.length || !pagePart(n, steps[0].part)) return false;
  if (steps.length === 1) return true;
  for (let p = n.parentNode; p; p = p.parentNode) { if (pageMatch(p, steps.slice(1))) return true; if (steps[0].child) return false; }
  return false;
}
const h = (tag, attrs, ...kids) => new PageNode(tag, attrs, kids);
const PAGE_LOADING = "Vidysea Engine - crunching live data";
function searchCard(c) {
  const kids = [
    h("h3", c.title === undefined ? { title: c.name } : c.title === null ? {} : { title: c.title }, c.shownName || c.name),
    h("p", {}, h("svg", { class: "lucide lucide-map-pin" }), h("span", { class: "truncate" }, c.city || "Regensburg, Germany")),
    h("div", {}, h("p", { title: "QS World Ranking", class: "uppercase" }, c.rankLabel || "QS World Ranking"), h("span", {}, c.rank || "Not ranked")),
  ];
  if (c.fee) kids.push(h("div", {}, h("p", {}, c.feeLabel || "Annual fee"), h("span", {}, c.fee)));
  kids.push(h("button", { type: "button" }, "View"), h("button", { type: "button" }, "+ Compare"));
  const card = h("div", { "data-search-university-card": "true" }, ...kids);
  if (c.gone) card.gone = true;
  if (c.unseen) card.unseen = true;
  return card;
}
/** The live search page in one of its states: { loading, cards, column, more, spin, error, noResults, gate, neet }. Returns the body node. error: true, or
 *  the label of its Retry button; neet: the names on the finished India NEET page (it has no results column and no search card). */
function searchPage(o) {
  const kids = [h("header", {}, h("input", { type: "search", value: o.box || "" }))];
  if (o.loading) kids.push(h("h2", {}, PAGE_LOADING), h("div", { class: "animate-pulse" }));
  if (o.error) kids.push(h("h2", {}, "Something went wrong"), h("button", { type: "button", "data-retry": "" }, h("svg", { class: "lucide lucide-refresh-cw h-4 w-4" }), o.error === true ? "Retry" : o.error));
  if (o.noResults) kids.push(h("p", {}, "No results for \u201c" + o.noResults + "\u201d"));
  if (o.engine) kids.push(h("h2", {}, "We're building a powerful Recommendation Engine to help you find your best-fit school"));
  if (o.gate) kids.push(h("h2", {}, "Create your free account"));
  if (o.neet) kids.push(h("h2", {}, "Your MBBS college prediction"), ...o.neet.map((name) => h("div", {}, h("h3", {}, name), h("p", {}, "Patna, Bihar"))));
  if (o.cards || o.column) {
    const col = [h("div", { "aria-busy": "true", "aria-label": "Loading summary" }, h("div", { class: "animate-pulse" })), h("h3", {}, "Tuition Fees"), h("h3", {}, "Top Similar Results for you"), ...(o.cards || []).map(searchCard)];
    if (o.spin) col.push(h("p", {}, h("svg", { class: "animate-spin" }), "Finding universities and programmes for you\u2026 cards appear as they load."));
    if (o.more) col.push(h("button", { type: "button" }, "Load more universities"));
    kids.push(h("div", { id: "open-search-results-col", role: "region", "aria-label": "Search results" }, ...col));
  }
  return h("main", {}, ...kids);
}
/** Puts a page (one node, or a function that returns it) behind a fake document's own lookups. */
function attachPage(doc, page) {
  const now = () => (typeof page === "function" ? page() : page);
  doc.querySelectorAll = (sel) => { const n = now(); return n ? h("body", {}, n).querySelectorAll(sel) : []; };
  doc.querySelector = (sel) => doc.querySelectorAll(sel)[0] || null;
  doc.getElementById = (id) => doc.querySelectorAll("#" + id)[0] || null;
  return doc;
}

module.exports = { start, KEY, pageNode: h, searchPage, attachPage };

if (require.main === module) {
  const port = Number(process.argv[2] || 5174);
  start(port).then(() => console.log("vc-widget stub listening on http://127.0.0.1:" + port + "/demo.html (pid " + process.pid + ")"));
}
