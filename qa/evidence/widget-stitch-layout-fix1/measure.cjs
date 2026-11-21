"use strict";
// Real-browser geometry of the VC widget (T-068 fix cycle 1, finding F1: the helpline footer must stay inside the panel).
//   node qa/evidence/widget-stitch-layout-fix1/measure.cjs <out.json> [shots-dir]
// Uses the playwright package that resolves from the worktree (D:\node_modules) and the Chrome that is installed. Nothing is installed or downloaded.
// No server and no network: a blank page, the widget file injected as a script, a fixture fetch for signed-in mode.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "..", "apps", "widget", "src", "vc-widget.js"), "utf8");
const OUT = process.argv[2] || path.join(__dirname, "measure-out.json");
const SHOTS = process.argv[3] || "";

const LONG_TITLE = "A very long counsellor title that goes on and on and on";

// runs inside the page; returns the numbers
async function inPage(spec) {
  const BASE = "/api/v1/student/ai-counsellor/vc";
  const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
  const items = [];
  for (let i = 0; i < 12; i++) items.push({ factId: "f" + i, key: "interest_" + i, value: "A fairly long remembered value number " + i, status: "confirmed", source: "chat", readOnly: false });
  const threads = [{ threadId: "t1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }, { threadId: "t2", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" }];
  const fetchImpl = async (url, init) => {
    if (url === BASE + "/profile") return resp(200, { memory: { items } });
    if (url === BASE + "/threads" && init.method === "GET") return resp(200, { threads });
    if (url.indexOf(BASE + "/threads/") === 0 && !/turns$/.test(url)) return resp(200, { threadId: "t1", turns: [] });
    return resp(200, { state: "ok", message: "Hello", claims: [], sources: [] });
  };
  const auth = spec.kind === "auth-chats" || spec.kind === "auth-mem";
  const cfg = auth
    ? { ok: true, errors: [], mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE }, title: "Career Counsellor", color: "#0a1e44", voice: false, site: "" }
    : { ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: "http://127.0.0.1:1/v1/public/chat/turns", title: spec.kind === "longtitle" ? spec.title : "Career Counsellor", color: "#0a1e44", voice: spec.kind === "voice" || spec.kind === "normal", site: "demo" };
  const h = window.VCWidget.mount(cfg, document, auth ? fetchImpl : async () => resp(200, { state: "ok", message: "Hello", claims: [], sources: [] }));
  if (auth) await h.ready;
  h.open();
  const sh = h.host.shadowRoot;
  if (spec.kind === "voice" || spec.kind === "normal") {
    h.attachVoice({ create() { return { state: () => "idle", start() {}, stop() {} }; } });
    if (spec.kind === "voice") h.setMode("voice");
  }
  if (spec.kind === "auth-chats") sh.querySelector('[aria-label="Past chats"]').click();
  if (spec.kind === "auth-mem") sh.querySelector('[aria-label="What I remember"]').click();
  await new Promise((r) => setTimeout(r, 400));
  const R = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; };
  const panel = sh.querySelector(".panel"), foot = sh.querySelector(".foot"), help = sh.querySelector(".foot .help"), log = sh.querySelector(".log"), form = sh.querySelector("form"), head = sh.querySelector(".head");
  const pr = panel.getBoundingClientRect();
  const padTop = pr.top + panel.clientTop, padBottom = pr.top + panel.clientTop + panel.clientHeight;
  const padLeft = pr.left + panel.clientLeft, padRight = pr.left + panel.clientLeft + panel.clientWidth;
  const rg = document.createRange(); rg.selectNodeContents(help); const lines = Array.from(rg.getClientRects()); const hr = { top: Math.min(...lines.map((l) => l.top)), bottom: Math.max(...lines.map((l) => l.bottom)), left: Math.min(...lines.map((l) => l.left)), right: Math.max(...lines.map((l) => l.right)) }; // the rectangle of the TEXT lines, not the block box around them
  const hits = [];
  for (const l of lines) hits.push([l.left + 1, l.top + 1], [l.right - 1, l.top + 1], [l.left + 1, l.bottom - 1], [l.right - 1, l.bottom - 1], [(l.left + l.right) / 2, (l.top + l.bottom) / 2]);
  // visible = fully inside the panel's padding box and the window, and the element under each probe point is the helpline itself (not covered, not clipped)
  const inside = hr.top >= padTop - 0.5 && hr.bottom <= padBottom + 0.5 && hr.left >= padLeft - 0.5 && hr.right <= padRight + 0.5 && hr.bottom <= window.innerHeight + 0.5 && hr.top >= -0.5;
  const topEls = hits.map(([x, y]) => { const e = sh.elementFromPoint(x, y); return !!(e && (e === help || help.contains(e))); });
  const out = {
    helpBottomMinusPanelBottom: +(hr.bottom - pr.bottom).toFixed(1),
    helpBottomMinusPanelPadBottom: +(hr.bottom - padBottom).toFixed(1),
    footH: +foot.getBoundingClientRect().height.toFixed(1),
    logH: +log.getBoundingClientRect().height.toFixed(1),
    panelH: +pr.height.toFixed(1),
    helpInside: inside, helpHit: topEls.every(Boolean),
    helpText14416_112: /14416/.test(help.textContent) && /112/.test(help.textContent),
    formInsidePanel: form.getBoundingClientRect().bottom <= padBottom + 0.5 && form.getBoundingClientRect().top >= padTop - 0.5,
    headOverflow: head.scrollWidth - head.clientWidth,
    close: R(sh.querySelector('[aria-label="Close chat"]')), pop: R(sh.querySelector(".pop")), text: R(sh.querySelector("textarea")), send: R(sh.querySelector(".send")), mic: R(sh.querySelector(".mic")),
  };
  window.__vcHandle = h;
  return out;
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const rows = [];
  const kinds = ["anon", "voice", "longtitle", "auth-chats", "auth-mem"];
  const sizes = process.env.VC_SIZES ? JSON.parse(process.env.VC_SIZES) : [[360, 300], [360, 320], [360, 340], [360, 345], [360, 400], [360, 640], [400, 320], [400, 340], [480, 320], [480, 340]];
  const run = async (kind, w, h, shot) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__vcWidgetMounted = true; });
    await page.setContent("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'></head><body style='margin:0'></body></html>");
    await page.addScriptTag({ content: SRC });
    const m = await page.evaluate(inPage, { kind, title: LONG_TITLE });
    if (shot && SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, shot) }); }
    await ctx.close();
    return Object.assign({ kind, w, h }, m);
  };
  for (const kind of kinds) for (const [w, h] of sizes) {
    const shot = kind === "anon" && w === 360 && (h === 320 || h === 340) ? "anon-" + w + "x" + h + ".png" : "";
    rows.push(await run(kind, w, h, shot));
  }
  // normal sizes: five controls, header overflow, composer, conversation height with nothing open (anon chat with the mic attached)
  const normal = [];
  for (const [w, h] of [[360, 640], [1280, 800]]) normal.push(await run("normal", w, h, ""));
  await browser.close();
  fs.writeFileSync(OUT, JSON.stringify({ widgetBytes: SRC.length, rows, normal }, null, 1));
  const f = (n) => n.toString().padStart(6);
  console.log("kind        w   h  helpOut  footH  logH  inside hit");
  for (const r of rows) console.log(r.kind.padEnd(10), String(r.w).padStart(4), String(r.h).padStart(4), f(r.helpBottomMinusPanelBottom), f(r.footH), f(r.logH), r.helpInside, r.helpHit);
  for (const r of normal) console.log("NORMAL", r.w + "x" + r.h, "close", r.close.w + "x" + r.close.h, "pop", r.pop.w + "x" + r.pop.h, "text h", r.text.h, "send h", r.send.h, "mic", r.mic && r.mic.w + "x" + r.mic.h, "headOverflow", r.headOverflow, "formInside", r.formInsidePanel, "logH", r.logH, "footH", r.footH);
})().catch((e) => { console.error(e); process.exit(1); });
