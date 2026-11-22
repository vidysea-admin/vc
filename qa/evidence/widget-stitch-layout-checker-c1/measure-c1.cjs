// Checker cycle 1 (own instrument). Usage: node measure-c1.cjs <widget-src.js> <out.json> <grid|states|invariants>
// Mounts the widget source in a blank page in a real Chrome (playwright resolved from D:\node_modules), fixture fetch only, no network.
// Fixture, not the real API.
const fs = require("fs");
const pw = require("playwright");
const [, , srcPath, outPath, what] = process.argv;
const SRC = fs.readFileSync(srcPath, "utf8");

const BASE = "/api/v1/student/ai-counsellor/vc";
const SETUP = async (spec) => {
  const rs = (status, body, hdr) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => (hdr && hdr[k]) || null }, json: async () => body });
  window.__rs = rs;
  const items = [];
  for (let i = 0; i < 12; i++) items.push({ factId: "f" + i, key: "interest_" + i, value: "A fairly long remembered value number " + i, status: "confirmed", source: "chat", readOnly: false });
  const threads = [{ threadId: "t1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }, { threadId: "t2", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" }];
  window.__hold = null; window.__next = null; window.__n = 0;
  const fx = async (url, init) => {
    if (url === BASE_ + "/profile") return rs(200, { memory: { items } });
    if (url === BASE_ + "/threads" && init.method === "GET") return rs(200, { threads });
    if (url.indexOf(BASE_ + "/threads/") === 0 && !/turns$/.test(url)) return rs(200, { threadId: "t1", turns: [] });
    if (window.__hold) await window.__hold;
    if (window.__next) return window.__next(url, init);
    return rs(200, { state: "ok", message: "Hello", claims: [], sources: [] });
  };
  const BASE_ = spec.base;
  const auth = spec.kind === "auth-chats" || spec.kind === "auth-mem";
  const cfg = auth
    ? { ok: true, errors: [], mode: "proxy", key: "", turnUrl: BASE_ + "/threads", authenticated: { basePath: BASE_ }, title: "Career Counsellor", color: "#0a1e44", voice: false, site: "" }
    : { ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: "http://127.0.0.1:1/v1/public/chat/turns", title: spec.kind === "longtitle" ? "A very long counsellor title that goes on and on and on" : "Career Counsellor", color: "#0a1e44", voice: spec.kind === "voice" || spec.kind === "voicechat", site: "demo" };
  const h = window.VCWidget.mount(cfg, document, fx);
  window.__h = h; h.host.id = "mine";
  if (auth) await h.ready;
  h.open();
  const sh = h.host.shadowRoot;
  if (spec.kind === "voice" || spec.kind === "voicechat") { h.attachVoice({ create() { return { state: () => "idle", start() {}, stop() {} }; } }); if (spec.kind === "voice") h.setMode("voice"); }
  await new Promise((r) => setTimeout(r, 250));
  return !!sh;
};

const METRICS = () => {
  const sh = window.__h.host.shadowRoot;
  const panel = sh.querySelector(".panel"), foot = sh.querySelector(".foot"), help = sh.querySelector(".foot .help") || foot, form = sh.querySelector("form"), log = sh.querySelector(".log");
  const pr = panel.getBoundingClientRect();
  const top = pr.top + panel.clientTop, bottom = top + panel.clientHeight, left = pr.left + panel.clientLeft, right = left + panel.clientWidth;
  const rg = document.createRange(); rg.selectNodeContents(help);
  const lines = Array.from(rg.getClientRects()).filter((l) => l.width > 0 && l.height > 0);
  const hr = { top: Math.min(...lines.map((l) => l.top)), bottom: Math.max(...lines.map((l) => l.bottom)), left: Math.min(...lines.map((l) => l.left)), right: Math.max(...lines.map((l) => l.right)) };
  // covered?
  const pts = [];
  for (const l of lines) pts.push([l.left + 1, l.top + 1], [l.right - 1, l.top + 1], [l.left + 1, l.bottom - 1], [l.right - 1, l.bottom - 1], [(l.left + l.right) / 2, (l.top + l.bottom) / 2]);
  const coveredBy = [];
  for (const [x, y] of pts) { const e = sh.elementFromPoint(x, y); if (!(e && (e === help || help.contains(e) || (help === foot && foot.contains(e))))) coveredBy.push((e && (e.className || e.tagName)) + "@" + Math.round(x) + "," + Math.round(y)); }
  // clipped by an overflow ancestor?
  let clipped = false; const clipNote = [];
  let n = help;
  while (n) {
    if (n.nodeType === 1) {
      const cs = getComputedStyle(n);
      if (n !== help && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) {
        const r = n.getBoundingClientRect();
        const t = r.top + n.clientTop, b = t + n.clientHeight, l = r.left + n.clientLeft, rr = l + n.clientWidth;
        for (const ln of lines) if (ln.top < t - 0.5 || ln.bottom > b + 0.5 || ln.left < l - 0.5 || ln.right > rr + 0.5) { clipped = true; clipNote.push((n.className || n.tagName) + " " + cs.overflowY); break; }
      }
    }
    n = n.parentNode && n.parentNode.host ? n.parentNode.host : n.parentNode;
  }
  const cs = getComputedStyle(help);
  const hidden = (el) => !el || el.hidden || getComputedStyle(el).display === "none";
  const sessions = sh.querySelector(".sessions"), memory = sh.querySelector(".memory"), facts = sh.querySelector(".facts");
  const rect = (el) => { if (!el || hidden(el)) return 0; return +el.getBoundingClientRect().height.toFixed(1); };
  const fr = form.getBoundingClientRect();
  const outPx = +(hr.bottom - bottom).toFixed(1);
  return {
    panelH: +panel.clientHeight.toFixed(1), panelTop: +top.toFixed(1),
    out: outPx,
    inside: hr.top >= top - 0.5 && hr.bottom <= bottom + 0.5 && hr.left >= left - 0.5 && hr.right <= right + 0.5 && hr.bottom <= window.innerHeight + 0.5,
    covered: coveredBy.length, coveredBy: coveredBy.slice(0, 3), clipped, clipNote,
    textOk: /14416/.test(help.textContent) && /112/.test(help.textContent),
    helpFont: cs.fontSize, helpColor: cs.color, helpOpacity: cs.opacity, helpVis: cs.visibility, helpLH: cs.lineHeight, lines: lines.length,
    footH: +foot.getBoundingClientRect().height.toFixed(1), logH: +log.getBoundingClientRect().height.toFixed(1),
    sessionsH: rect(sessions), memoryH: rect(memory), factsH: rect(facts),
    formInside: fr.top >= top - 0.5 && fr.bottom <= bottom + 0.5, formH: +fr.height.toFixed(1),
    iw: window.innerWidth, ih: window.innerHeight,
  };
};

async function openCase(browser, spec, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url().slice(0, 60)));
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 100)));
  await page.setContent("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'></head><body style='margin:0'></body></html>");
  await page.addScriptTag({ content: SRC });
  spec.base = BASE;
  await page.evaluate(`window.BASE_ = ${JSON.stringify(BASE)}`);
  await page.evaluate(SETUP, spec).catch((e) => { throw e; });
  if (spec.kind === "auth-chats") { const b = page.locator("#mine [aria-label=\"Past chats\"]"); if (await b.count()) await b.click(); }
  if (spec.kind === "auth-mem") { const b = page.locator('#mine [aria-label="What I remember"]'); if (await b.count()) await b.click(); }
  await page.waitForTimeout(250);
  return { ctx, page, reqs, errs };
}

(async () => {
  let browser;
  try { browser = await pw.chromium.launch({ channel: "chrome", headless: true }); } catch (e) { browser = await pw.chromium.launch({ headless: true }); }
  const pid = browser.process && browser.process() ? browser.process().pid : null;
  console.error("browser pid", pid);
  const out = { src: srcPath, pid, rows: [] };
  try {
    if (what === "shot") {
      const [kind, w, h, png] = process.argv.slice(5);
      const { ctx, page } = await openCase(browser, { kind }, +w, +h);
      await page.screenshot({ path: png });
      const dbg = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; const q = (s) => { const e = sh.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), getComputedStyle(e).display]; }; return { panel: q(".panel"), head: q(".head"), ses: q(".sessions"), mem: q(".memory"), log: q(".log"), form: q("form"), foot: q(".foot") }; });
      console.error(JSON.stringify(dbg));
      await ctx.close();
    } else if (what === "grid") {
      const kinds = ["anon", "voice", "longtitle", "auth-chats", "auth-mem"];
      const ws = [320, 360, 375, 400, 414, 480, 740, 1280];
      const hs = [280, 300, 320, 340, 345, 360, 400, 640];
      for (const kind of kinds) for (const w of ws) for (const h of hs) {
        const { ctx, page, reqs, errs } = await openCase(browser, { kind }, w, h);
        const m = await page.evaluate(METRICS);
        out.rows.push({ kind, w, h, ...m, reqs: reqs.filter((u) => !u.startsWith("about:") && !u.startsWith("data:")).length, errs: errs.length });
        await ctx.close();
      }
    } else if (what === "states") {
      const sizes = [[360, 320], [360, 340]];
      for (const [w, h] of sizes) for (const st of ["crisis", "typing", "error", "longconv", "ratelimit"]) {
        const { ctx, page, errs } = await openCase(browser, { kind: "anon" }, w, h);
        let actionNote = "";
        const send = async (text) => {
          const ta = page.locator("#mine textarea"); await ta.fill(text);
          try { await page.locator("#mine button.send").click({ timeout: 3000 }); } catch (e) { actionNote += " sendclick-failed:" + String(e.message).split("\n")[0].slice(0, 80); await page.evaluate(() => window.__h.host.shadowRoot.querySelector("form").requestSubmit()); }
        };
        if (st === "crisis") { await page.evaluate(() => { window.__next = async () => window.__rs(200, { state: "escalated", message: "I am really sorry you are feeling this way. You are not alone.", claims: [], sources: [] }); }); await send("I feel hopeless"); await page.waitForTimeout(400); }
        if (st === "typing") { await page.evaluate(() => { window.__hold = new Promise((r) => { window.__release = r; }); }); await send("Which course is good?"); await page.waitForTimeout(400); }
        if (st === "error") { await page.evaluate(() => { window.__next = async () => window.__rs(500, { error: "x" }); }); await send("hello there"); await page.waitForTimeout(500); }
        if (st === "ratelimit") { await page.evaluate(() => { window.__next = async () => window.__rs(429, {}, { "retry-after": "30" }); }); await send("hello there"); await page.waitForTimeout(500); }
        if (st === "longconv") {
          await page.evaluate(() => { window.__next = async () => { window.__n++; return window.__rs(200, { state: "ok", message: "Answer number " + window.__n + " with some text to take space on a small panel.", claims: [{ text: "Claim one about courses and fees number " + window.__n, sourceIds: ["s1"] }, { text: "Claim two, not verified yet", status: "unverified", sourceIds: [] }], sources: [{ id: "s1", title: "Official prospectus", url: "https://example.org/p" }] }); }; });
          for (let i = 0; i < 6; i++) { await send("question " + i); await page.waitForTimeout(350); }
        }
        const m = await page.evaluate(METRICS);
        const extra = await page.evaluate(() => {
          const sh = window.__h.host.shadowRoot, log = sh.querySelector(".log");
          const msgs = Array.from(sh.querySelectorAll(".m"));
          const last = msgs[msgs.length - 1];
          log.scrollTop = log.scrollHeight;
          const lr = log.getBoundingClientRect(), mr = last ? last.getBoundingClientRect() : null;
          const crisis = sh.querySelector(".m.crisis");
          const typing = sh.querySelector(".typing");
          const send = sh.querySelector("button.send"), ta = sh.querySelector("textarea");
          const panel = sh.querySelector(".panel").getBoundingClientRect();
          const inP = (r) => r.top >= panel.top - 0.5 && r.bottom <= panel.bottom + 0.5;
          return {
            nMsgs: msgs.length, lastText: last ? last.textContent.slice(0, 70) : "", lastClass: last ? last.className : "",
            logScrollable: log.scrollHeight > log.clientHeight + 1, logH: +lr.height.toFixed(1),
            lastVisibleAfterScroll: mr ? (mr.bottom <= lr.bottom + 0.5) : null, lastTopVisible: mr ? mr.top >= lr.top - 0.5 : null, lastH: mr ? +mr.height.toFixed(1) : 0,
            crisisBlock: !!crisis, crisisHasHelp: crisis ? /14416/.test(crisis.textContent) && /112/.test(crisis.textContent) : false,
            typingVisible: typing ? !typing.hidden : false, statusText: sh.querySelector(".status").textContent,
            sendInside: inP(send.getBoundingClientRect()), taInside: inP(ta.getBoundingClientRect()),
          };
        });
        if (st === "typing") await page.evaluate(() => window.__release());
        out.rows.push({ state: st, w, h, ...m, ...extra, actionNote, errs: errs.length });
        await ctx.close();
      }
    } else if (what === "invariants") {
      for (const [w, h] of [[360, 640], [1280, 800]]) for (const kind of ["anon", "voice", "voicechat", "auth-chats", "auth-mem"]) {
        const { ctx, page, errs } = await openCase(browser, { kind }, w, h);
        const m = await page.evaluate(METRICS);
        const inv = await page.evaluate(() => {
          const sh = window.__h.host.shadowRoot;
          const sz = (s) => { const e = sh.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [+r.width.toFixed(1), +r.height.toFixed(1)]; };
          const head = sh.querySelector(".head"), panel = sh.querySelector(".panel").getBoundingClientRect(), form = sh.querySelector("form").getBoundingClientRect();
          const kids = Array.from(head.children).filter((c) => getComputedStyle(c).display !== "none");
          const hr = head.getBoundingClientRect();
          return { close: sz(".close"), pop: sz(".pop"), textarea: sz("textarea"), send: sz("button.send"), mic: sz(".mic"), modes: sz(".modes"), hbtn: Array.from(sh.querySelectorAll(".hbtn")).map((b) => { const r = b.getBoundingClientRect(); return [+r.width.toFixed(1), +r.height.toFixed(1)]; }),
            headOverflow: Math.max(0, head.scrollWidth - head.clientWidth), headKidsInside: kids.every((k) => { const r = k.getBoundingClientRect(); return r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5; }),
            formInsidePanel: form.top >= panel.top && form.bottom <= panel.bottom,
            sheetExpanded: Array.from(sh.querySelectorAll(".hbtn")).map((b) => b.getAttribute("aria-label") + ":" + b.getAttribute("aria-expanded")) };
        });
        out.rows.push({ kind, w, h, ...m, ...inv, errs: errs.length });
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
  console.error("done", out.rows.length, "rows");
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
