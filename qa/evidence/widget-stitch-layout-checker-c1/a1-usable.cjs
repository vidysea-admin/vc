// Checker c1: A1 keyboard re-check and small-viewport usability. Usage: node a1-usable.cjs <widget-src.js> <out.json>
const fs = require("fs"), pw = require("playwright");
const SRC = fs.readFileSync(process.argv[2], "utf8");
const BASE = "/api/v1/student/ai-counsellor/vc";
const SETUP = async (spec) => {
  const BASE_ = spec.base;
  const rs = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
  const items = []; for (let i = 0; i < 12; i++) items.push({ factId: "f" + i, key: "interest_" + i, value: "A fairly long remembered value number " + i, status: "confirmed", source: "chat", readOnly: false });
  const threads = [{ threadId: "t1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }];
  window.__n = 0;
  const fx = async (url, init) => {
    if (url === BASE_ + "/profile") return rs(200, { memory: { items } });
    if (url === BASE_ + "/threads" && init.method === "GET") return rs(200, { threads });
    if (url.indexOf(BASE_ + "/threads/") === 0 && !/turns$/.test(url)) return rs(200, { threadId: "t1", turns: [] });
    window.__n++;
    return rs(200, { state: "ok", message: "Reply " + window.__n, claims: [{ text: "A claim", sourceIds: [] }], sources: [] });
  };
  const auth = spec.auth;
  const cfg = auth ? { ok: true, errors: [], mode: "proxy", key: "", turnUrl: BASE_ + "/threads", authenticated: { basePath: BASE_ }, title: "Career Counsellor", color: "#0a1e44", voice: false, site: "" }
    : { ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: "http://127.0.0.1:1/x", title: "Career Counsellor", color: "#0a1e44", voice: false, site: "demo" };
  const h = window.VCWidget.mount(cfg, document, fx); window.__h = h; h.host.id = "mine";
  if (auth) await h.ready; h.open(); await new Promise((r) => setTimeout(r, 250));
};
const st = () => window.__h.host.shadowRoot && (() => {
  const sh = window.__h.host.shadowRoot, vis = (e) => !!e && !e.hidden && getComputedStyle(e).display !== "none";
  const hb = Array.from(sh.querySelectorAll(".hbtn"));
  return { exp: hb.map((b) => b.getAttribute("aria-label") + "=" + b.getAttribute("aria-expanded")), sessions: vis(sh.querySelector(".sessions")), facts: vis(sh.querySelector(".facts")), factRows: sh.querySelectorAll(".facts .fact").length, correct: sh.querySelectorAll(".facts button").length,
    controls: hb.map((b) => { const id = b.getAttribute("aria-controls"); return id + ":" + !!sh.getElementById(id); }), active: (sh.activeElement && (sh.activeElement.getAttribute("aria-label") || sh.activeElement.tagName)) || null };
})();
async function mk(browser, w, h, auth) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage();
  await page.setContent("<!doctype html><html><body style='margin:0'></body></html>"); await page.addScriptTag({ content: SRC });
  await page.evaluate(SETUP, { base: BASE, auth }); return { ctx, page };
}
(async () => {
  let browser; try { browser = await pw.chromium.launch({ channel: "chrome", headless: true }); } catch (e) { browser = await pw.chromium.launch({ headless: true }); }
  const out = { keyboard: [], usable: [] };
  try {
    for (const [w, h] of [[360, 640], [360, 400]]) {
      const { ctx, page } = await mk(browser, w, h, true);
      const rec = [];
      const snap = async (label) => rec.push({ label, ...(await page.evaluate(st)) });
      await snap("initial");
      await page.locator('#mine [aria-label="Past chats"]').focus(); await snap("focus chats");
      await page.keyboard.press("Enter"); await snap("Enter on Past chats");
      await page.keyboard.press("Tab"); await snap("Tab -> next");
      await page.keyboard.press("Space"); await snap("Space on What I remember (switches sheet)");
      await page.keyboard.press("Space"); await snap("Space again closes");
      await page.locator('#mine [aria-label="Past chats"]').focus(); await page.keyboard.press("Space"); await snap("Space opens chats");
      await page.keyboard.press("Space"); await snap("Space closes chats");
      out.keyboard.push({ w, h, rec });
      await page.screenshot({ path: `a1-${w}x${h}-end.png` });
      await ctx.close();
    }
    // usability at small sizes
    for (const [w, h, auth, sheet] of [[360, 300, false, null], [360, 320, false, null], [360, 320, true, "What I remember"], [360, 320, true, "Past chats"], [360, 340, true, "What I remember"], [360, 300, true, "What I remember"]]) {
      const { ctx, page } = await mk(browser, w, h, auth);
      const r = { w, h, auth, sheet };
      if (sheet) await page.locator(`#mine [aria-label="${sheet}"]`).click();
      r.before = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; const q = (s) => { const e = sh.querySelector(s); return e && !e.hidden && getComputedStyle(e).display !== "none" ? +e.getBoundingClientRect().height.toFixed(1) : 0; }; return { log: q(".log"), sessions: q(".sessions"), memory: q(".memory"), facts: q(".facts") }; });
      await page.screenshot({ path: `use-${w}x${h}-${auth ? "auth" : "anon"}-${(sheet || "none").replace(/ /g, "")}.png` });
      try {
        if (sheet) { await page.locator(`#mine [aria-label="${sheet}"]`).click({ timeout: 3000 }); r.sheetClosed = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; return Array.from(sh.querySelectorAll(".hbtn")).map((b) => b.getAttribute("aria-expanded")).join(","); }); }
        await page.locator("#mine textarea").fill("hello counsellor"); await page.locator("#mine button.send").click({ timeout: 3000 }); await page.waitForTimeout(500);
        r.afterSend = await page.evaluate(() => { const sh = window.__h.host.shadowRoot, log = sh.querySelector(".log"); log.scrollTop = log.scrollHeight; const m = Array.from(sh.querySelectorAll(".m")), last = m[m.length - 1]; return { msgs: m.length, lastText: last && last.textContent.slice(0, 40), logH: +log.getBoundingClientRect().height.toFixed(1), lastBottomInLog: last ? last.getBoundingClientRect().bottom <= log.getBoundingClientRect().bottom + 0.5 : null }; });
        await page.locator("#mine .close").click({ timeout: 3000 }); r.closed = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; const p = sh.querySelector(".panel"); return p.hidden || getComputedStyle(p).display === "none"; });
      } catch (e) { r.err = String(e.message).split("\n")[0].slice(0, 120); }
      out.usable.push(r); await ctx.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
