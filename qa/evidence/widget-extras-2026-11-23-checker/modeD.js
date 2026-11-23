"use strict";
// Checker's own Mode D driver for widget-extras (T-073). Read-only toward the bound tree; the report goes to the evidence dir.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = "D:/vc/.worktrees/widget-extras";
const OUT = process.argv[2];
const pw = require("D:/node_modules/playwright");
const stub = require(ROOT + "/apps/widget/tests/stub-server.js");
const V120 = cp.execFileSync("git", ["-C", ROOT, "show", "9256b85a:apps/widget/src/vc-widget.js"], { encoding: "utf8", maxBuffer: 1 << 26 });
const R = { checker: "widget-extras checker cycle 0", head: cp.execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), checks: [], pages: {}, failures: [] };
const errTexts = []; let consoleErrors = 0, pageErrors = 0, warns = [];
function rec(id, ok, detail) { R.checks.push({ id, ok: !!ok, detail }); if (!ok) R.failures.push(id + ": " + JSON.stringify(detail).slice(0, 400)); }
const BLANK = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>t</title></head><body style="margin:0"><p>host page</p><script data-vc-manual="true" src="/widget/vc-widget.v1.js"></script></body></html>';

(async () => {
  const server = await stub.start(0); const port = server.address().port; const ORIG = "http://127.0.0.1:" + port;
  R.port = port; R.pid = process.pid;
  let browser; try { browser = await pw.chromium.launch({ channel: "chrome", headless: true }); } catch (e) { browser = await pw.chromium.launch({ headless: true }); }
  R.browser = browser.version();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    window.__spy = [];
    try { ["getItem", "setItem", "removeItem", "clear", "key"].forEach((m) => { const o = Storage.prototype[m]; Storage.prototype[m] = function () { window.__spy.push("storage." + m); return o.apply(this, arguments); }; }); } catch (e) {}
    try { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function () { window.__spy.push("idb.open"); return o.apply(this, arguments); }; } catch (e) {}
    try { const d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie"); Object.defineProperty(document, "cookie", { configurable: true, get() { window.__spy.push("cookie.get"); return d.get.call(document); }, set(v) { window.__spy.push("cookie.set"); d.set.call(document, v); } }); } catch (e) {}
    window.__keyev = [];
  });
  const external = [];
  ctx.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== ORIG && u.protocol.startsWith("http")) external.push(r.url()); });
  await ctx.route(ORIG + "/blank.html", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BLANK }));
  await ctx.route(ORIG + "/old/blank.html", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BLANK.replace("/widget/vc-widget.v1.js", "/old/vc-widget.js") }));
  await ctx.route(ORIG + "/old/vc-widget.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: V120 }));
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") { consoleErrors++; errTexts.push(m.text().slice(0, 120)); } if (m.type() === "warning") warns.push(m.text().slice(0, 200)); });
  page.on("pageerror", () => { pageErrors++; });

  const BASE = "/api/v1/student/ai-counsellor/vc";
  // mount helper: spec {theme, layout, auth, facts, color, old}
  async function mount(spec) {
    await page.goto(ORIG + (spec.old ? "/old/blank.html" : "/blank.html"));
    await page.evaluate(async (s) => {
      const base = "/api/v1/student/ai-counsellor/vc";
      const cfg = s.auth ? { ok: true, errors: [], mode: "proxy", key: "", turnUrl: base + "/threads", authenticated: { basePath: base }, title: "Career Counsellor", color: s.color || "#0a1e44", voice: false, site: "" }
        : { ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: location.origin + "/v1/public/chat/turns", title: "Career Counsellor", color: s.color || "#0a1e44", voice: false, site: "demo" };
      if (s.theme !== undefined) cfg.theme = s.theme; if (s.layout !== undefined) cfg.layout = s.layout;
      const f = (url, init) => { init = Object.assign({}, init); init.headers = Object.assign({}, init.headers, { "x-demo-facts": String(s.facts == null ? 3 : s.facts) }); return window.fetch(url, init); };
      window.__h = window.VCWidget.mount(cfg, document, s.fetchOverride ? eval(s.fetchOverride) : f);
      if (s.auth) await window.__h.ready;
    }, spec);
    await page.waitForTimeout(60);
  }
  const sh = (fn, arg) => page.evaluate(fn, arg);
  const openFloat = async () => { await page.evaluate(() => { const r = window.__h.host.shadowRoot; const b = r.querySelector(".bubble"); const p = r.querySelector(".panel"); if (b && getComputedStyle(b).display !== "none" && p.hidden) b.click(); }); await page.waitForTimeout(40); };
  const openMem = async () => { await openFloat(); await page.evaluate(() => { const r = window.__h.host.shadowRoot; [...r.querySelectorAll("button")].find((b) => /What I remember/.test(b.textContent + b.getAttribute("aria-label"))).click(); }); await page.waitForTimeout(80); };
  const openChats = async () => { await page.evaluate(() => { const r = window.__h.host.shadowRoot; [...r.querySelectorAll("button")].find((b) => /Past chats/.test(b.textContent + b.getAttribute("aria-label"))).click(); }); await page.waitForTimeout(60); };
  const say = async (txt) => { await page.evaluate((t) => { const r = window.__h.host.shadowRoot; const ta = r.querySelector("textarea"); ta.value = t; ta.dispatchEvent(new Event("input", { bubbles: true })); r.querySelector("form").requestSubmit ? r.querySelector("form").requestSubmit() : r.querySelector(".send").click(); }, txt); await page.waitForTimeout(450); };

  // ---------- colour helpers (in page)
  const COLORLIB = `
    window.__lum = (c) => { const a = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
    window.__ratio = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    window.__alpha = (c) => { const a = c.match(/[\\d.]+/g); return a.length > 3 ? Number(a[3]) : 1; };
    window.__bgOf = (el) => { let n = el; while (n) { if (n.nodeType === 1) { const c = getComputedStyle(n).backgroundColor; if (c && __alpha(c) > 0.99) return c; } n = n.parentNode && n.parentNode.host && n.parentNode.nodeType === 11 ? n.parentNode.host : n.parentNode; } return "rgb(255,255,255)"; };
  `;
  async function injectLib() { await page.evaluate(COLORLIB); }

  // ================= W6 light parity against v1.2.0 captured by this checker from git =================
  async function snapshot(spec, seq) {
    await mount(spec); await injectLib();
    if (!spec.layoutPage) await openFloat();
    if (spec.auth) { await openMem(); }
    for (const m of seq) await say(m);
    return page.evaluate(() => {
      const root = window.__h.host.shadowRoot; const out = [];
      root.querySelectorAll("*").forEach((el) => {
        if (el.closest("svg.map") || el.classList.contains("mapnote")) return;
        const cs = getComputedStyle(el);
        out.push({ tag: el.tagName.toLowerCase() + "." + (el.getAttribute("class") || ""), color: cs.color, bg: cs.backgroundColor, bt: cs.borderTopColor, br: cs.borderRightColor, bb: cs.borderBottomColor, bl: cs.borderLeftColor, sh: cs.boxShadow, bgi: cs.backgroundImage, ol: cs.outlineColor });
      });
      return out;
    });
  }
  const props = ["color", "bg", "bt", "br", "bb", "bl", "sh", "bgi", "ol"];
  let parityPairs = 0, parityEls = 0, parityDiff = [];
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const mk of [{ auth: false, seq: ["hello", "crisis", "xss", "boom", "nosource"] }, { auth: true, seq: ["hello", "crisis"] }]) {
      const a = await snapshot({ auth: mk.auth, old: true, facts: 5 }, mk.seq);
      const b = await snapshot({ auth: mk.auth, facts: 5 }, mk.seq);
      // v1.3.0 adds nothing to the tree other than the picture/mapnote, filtered out above
      if (a.length !== b.length) { rec("W6.shape." + scheme + "." + mk.auth, false, { old: a.length, now: b.length }); continue; }
      parityEls += a.length;
      a.forEach((x, i) => { props.forEach((p) => { parityPairs++; if (x[p] !== b[i][p]) parityDiff.push({ i, tag: x.tag, p, was: x[p], now: b[i][p], scheme }); }); });
    }
  }
  rec("W6.light-parity-vs-git-9256b85a", parityDiff.length === 0 && parityEls >= 30 && parityPairs >= 40, { elements: parityEls, pairs: parityPairs, diffs: parityDiff.slice(0, 5), ndiff: parityDiff.length });
  await page.emulateMedia({ colorScheme: "light" });

  // ================= W7 dark/auto computed contrast =================
  async function walk(spec, scheme) {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(spec); await injectLib(); await openFloat();
    if (spec.auth) { await openMem(); }
    for (const m of ["hello", "crisis", "boom", "nosource"]) await say(m);
    if (spec.auth) { await openChats(); await openMem(); }
    return page.evaluate(() => {
      const root = window.__h.host.shadowRoot, bad = [], exempt = [], low = []; let n = 0;
      root.querySelectorAll("*").forEach((el) => {
        if (el.closest("svg.map") && !el.closest("svg.map").contains(el)) return;
        const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
        if (own) {
          const dis = el.disabled || el.closest(":disabled"); if (dis) { exempt.push(el.tagName + "." + el.className); return; }
          const fg = el instanceof SVGElement ? getComputedStyle(el).fill : cs.color, bg = __bgOf(el); n++;
          const ratio = __ratio(fg, bg); if (ratio < 4.5) bad.push({ el: el.tagName + "." + (el.getAttribute("class") || ""), fg, bg, ratio: +ratio.toFixed(2) });
        }
      });
      // placeholder
      const ta = root.querySelector("textarea"); const ph = getComputedStyle(ta, "::placeholder").color; const phr = __ratio(ph, __bgOf(ta));
      // control borders 3:1 against what they sit on
      const ctl = [];
      root.querySelectorAll("form,select,.memory input,.sessions button,.memory button,.mic").forEach((el) => {
        const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (cs.display === "none" || !r.width) return; if (el.disabled) { exempt.push(el.tagName + "(disabled border)"); return; }
        const bw = parseFloat(cs.borderTopWidth); if (!bw) return; const par = el.parentElement ? __bgOf(el.parentElement) : __bgOf(el);
        const rt = __ratio(cs.borderTopColor, par); ctl.push({ el: el.tagName + "." + (el.getAttribute("class") || ""), ratio: +rt.toFixed(2) });
      });
      const crisis = root.querySelector(".crisis"), bot = root.querySelector(".bot:not(.crisis)"), err = root.querySelector(".err"), flag = root.querySelector(".flag");
      const g = (e, p) => e ? getComputedStyle(e)[p] : null;
      const panelBg = getComputedStyle(root.querySelector(".panel")).backgroundColor, cardBg = getComputedStyle(root.querySelector(".foot")).backgroundColor;
      return { n, bad, exempt: [...new Set(exempt)], placeholder: { color: ph, ratio: +phr.toFixed(2) }, controls: ctl, minCtl: ctl.length ? Math.min.apply(null, ctl.map((c) => c.ratio)) : null,
        crisis: { border: g(crisis, "borderTopColor"), w: g(crisis, "borderTopWidth"), bg: g(crisis, "backgroundColor"), text: crisis && crisis.textContent, panelBg, cardBg },
        botBorder: g(bot, "borderTopColor"), errBorder: g(err, "borderTopColor"), errColor: g(err, "color"), flagBorder: g(flag, "borderTopColor"), theme: root.querySelector(".root").getAttribute("data-theme"), panelBgNow: panelBg,
        foot: root.querySelector(".foot").textContent };
    });
  }
  const walks = {};
  for (const [name, spec, scheme] of [["dark-anon", { theme: "dark" }, "light"], ["dark-auth", { theme: "dark", auth: true, facts: 12 }, "light"], ["auto-dark-auth", { theme: "auto", auth: true, facts: 12 }, "dark"], ["dark-anon-yellowpartner", { theme: "dark", color: "#ffee00" }, "light"], ["dark-anon-blackpartner", { theme: "dark", color: "#000000" }, "light"]]) {
    const w = await walk(spec, scheme); walks[name] = w;
    rec("W7.contrast." + name, w.bad.length === 0 && w.placeholder.ratio >= 4.5 && w.minCtl >= 3 && w.n >= 15, { textElements: w.n, bad: w.bad.slice(0, 5), placeholder: w.placeholder, minControlBorder: w.minCtl, exempt: w.exempt });
    const c = w.crisis;
    rec("W7.distinct." + name, c.border !== w.botBorder && c.w === "2px" && c.bg !== c.panelBg && c.bg !== c.cardBg && /14416/.test(c.text || "") && /112/.test(c.text || "") && /234, 170, 67/.test(w.flagBorder) && w.errBorder !== w.botBorder && /rgb\(2[0-9]{2}/.test(w.errColor || "rgb(255"),
      { crisisBorder: c.border, bot: w.botBorder, w: c.w, crisisBg: c.bg, panel: c.panelBg, card: c.cardBg, flag: w.flagBorder, errBorder: w.errBorder, errColor: w.errColor, footer: w.foot.slice(-60) });
  }
  R.walks = Object.fromEntries(Object.entries(walks).map(([k, v]) => [k, { n: v.n, badCount: v.bad.length, placeholder: v.placeholder, minControlBorder: v.minCtl, exempt: v.exempt }]));
  // auto flips with the system, no reload; light stays light under dark
  await page.emulateMedia({ colorScheme: "light" }); await mount({ theme: "auto" });
  const bgOf = () => page.evaluate(() => getComputedStyle(window.__h.host.shadowRoot.querySelector(".panel")).backgroundColor);
  await openFloat(); const l1 = await bgOf(); await page.emulateMedia({ colorScheme: "dark" }); await page.waitForTimeout(80); const d1 = await bgOf(); await page.emulateMedia({ colorScheme: "light" }); await page.waitForTimeout(80); const l2 = await bgOf();
  rec("W7.auto-flips-no-reload", l1 === "rgb(245, 245, 245)" && d1 === "rgb(20, 26, 38)" && l2 === l1, { light: l1, dark: d1, back: l2 });
  await page.emulateMedia({ colorScheme: "dark" });
  for (const t of [undefined, "light"]) { await mount({ theme: t }); await openFloat(); const b = await bgOf(); rec("W7.light-stays-light-under-dark-system." + t, b === "rgb(245, 245, 245)", { b }); }
  await mount({ theme: "dark" }); await openFloat(); rec("W7.dark-under-light-sets-color-scheme", (await page.evaluate(() => getComputedStyle(window.__h.host.shadowRoot.querySelector(".root")).colorScheme)) === "dark", {});
  await page.emulateMedia({ colorScheme: "light" });

  // ================= W5 through the real script tag (demo.html) =================
  async function demo(q) { const errs0 = consoleErrors; warns.length = 0; await page.goto(ORIG + "/demo.html" + q); await page.waitForTimeout(250); return { warns: warns.slice(), errs: consoleErrors - errs0 }; }
  const hostile = ["dark}body{background:red}", "url(x)", "dark; x", "page; position:absolute", "fullscreen", "darker"];
  for (const v of hostile) {
    const d = await demo("?theme=" + encodeURIComponent(v) + "&layout=" + encodeURIComponent(v));
    const st = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot); const r = h && h.shadowRoot; const root = r && r.querySelector(".root"); return { theme: root && root.getAttribute("data-theme"), layout: root && root.getAttribute("data-layout"), bodyBg: getComputedStyle(document.body).backgroundColor, styleHasValue: r ? [...r.querySelectorAll("style")].some((s) => s.textContent.includes("background:red") || s.textContent.includes("url(x)")) : null }; });
    const echo = d.warns.some((w) => /dark\}|url\(x\)|fullscreen|darker/.test(w));
    rec("W5.hostile." + v, st.theme === "light" && st.layout === "float" && !st.styleHasValue && st.bodyBg !== "rgb(255, 0, 0)" && d.warns.filter((w) => /data-vc-theme/.test(w)).length === 1 && d.warns.filter((w) => /data-vc-layout/.test(w)).length === 1 && !echo, { st, warns: d.warns });
  }
  for (const [q, th, ly] of [["?theme=Dark%20&layout=Page", "dark", "page"], ["?theme=AUTO", "auto", "float"], ["?theme=&layout=", "light", "float"]]) {
    const d = await demo(q); const st = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot); const root = h.shadowRoot.querySelector(".root"); return [root.getAttribute("data-theme"), root.getAttribute("data-layout")]; });
    rec("W5.accept." + q, st[0] === th && st[1] === ly && d.warns.filter((w) => /vc-widget/.test(w)).length === 0, { st, warns: d.warns });
  }

  // ================= W8 page layout =================
  const VP = [[360, 640], [360, 320], [1280, 800], [1920, 1080], [360, 300], [400, 340]];
  for (const [w, h] of VP) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(ORIG + "/blank.html"); await page.evaluate(() => { document.body.insertAdjacentHTML("afterbegin", '<input id="hostfocus">'); document.getElementById("hostfocus").focus(); });
    await page.evaluate(() => { window.__h = window.VCWidget.mount({ ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: location.origin + "/v1/public/chat/turns", title: "Career Counsellor", color: "#0a1e44", voice: false, site: "demo", theme: "light", layout: "page" }, document); });
    await page.waitForTimeout(80);
    const r = await page.evaluate(() => {
      const root = window.__h.host.shadowRoot, p = root.querySelector(".panel"), b = p.getBoundingClientRect(), cs = getComputedStyle(p);
      const bub = root.querySelector(".bubble"), cl = root.querySelector(".close");
      return { rect: [b.left, b.top, b.width, b.height], vp: [innerWidth, innerHeight], hidden: p.hidden, bubble: getComputedStyle(bub).display, close: getComputedStyle(cl).display, grips: root.querySelectorAll(".grip,.grip-tl").length, radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, shadow: cs.boxShadow,
        activeDoc: document.activeElement && document.activeElement.id, activeShadow: root.activeElement && root.activeElement.tagName, scrollW: document.documentElement.scrollWidth, innerW: innerWidth };
    });
    const ok = Math.abs(r.rect[0]) <= 1 && Math.abs(r.rect[1]) <= 1 && Math.abs(r.rect[2] - r.vp[0]) <= 1 && Math.abs(r.rect[3] - r.vp[1]) <= 1 && r.hidden === false && r.bubble === "none" && r.close === "none" && r.grips === 0 && r.radius === "0px" && r.border === "0px" && r.shadow === "none" && r.activeDoc === "hostfocus" && !r.activeShadow && r.scrollW <= r.innerW;
    // drag header 500px, Esc, close twice
    await page.mouse.move(w / 2, 20); await page.mouse.down(); await page.mouse.move(w / 2 - 300, 120, { steps: 4 }); await page.mouse.up();
    await page.evaluate(() => { window.__esc = { reached: 0, prevented: null }; document.addEventListener("keydown", (e) => { if (e.key === "Escape") { window.__esc.reached++; window.__esc.prevented = e.defaultPrevented; } }); });
    await page.evaluate(() => { const ta = window.__h.host.shadowRoot.querySelector("textarea"); ta.focus(); }); await page.keyboard.press("Escape");
    const r2 = await page.evaluate(() => { const root = window.__h.host.shadowRoot, p = root.querySelector(".panel"); window.__h.close(); window.__h.close(); return { inline: [p.style.left, p.style.top, p.style.width, p.style.height], hidden: p.hidden, esc: window.__esc, still: !!window.__h.host.isConnected }; });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    const r3 = await page.evaluate(() => { const p = window.__h.host.shadowRoot.querySelector(".panel"), b = p.getBoundingClientRect(); const o = [b.width, b.height]; window.__h.destroy(); return { size: o, removed: !window.__h.host.isConnected }; });
    rec("W8.page-at-" + w + "x" + h, ok && r2.inline.every((x) => x === "") && r2.hidden === false && r2.esc.reached === 1 && r2.esc.prevented === false && r3.removed && Math.abs(r3.size[0] - w) <= 1, { r, r2, r3 });
  }
  // float unchanged
  await page.setViewportSize({ width: 1280, height: 800 });
  await mount({ layout: "float" });
  const f0 = await page.evaluate(() => { const r = window.__h.host.shadowRoot; return { panelHidden: r.querySelector(".panel").hidden, bubble: getComputedStyle(r.querySelector(".bubble")).display, grips: r.querySelectorAll(".grip,.grip-tl").length }; });
  await openFloat();
  const f1 = await page.evaluate(() => { const r = window.__h.host.shadowRoot; r.querySelector(".panel").dispatchEvent(new Event("x")); return { open: !r.querySelector(".panel").hidden }; });
  await page.keyboard.press("Escape"); const f2 = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".panel").hidden);
  await openFloat(); await page.evaluate(() => window.__h.close()); const f3 = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".panel").hidden);
  // drag in float
  await openFloat(); const pb = await page.evaluate(() => { const b = window.__h.host.shadowRoot.querySelector(".head").getBoundingClientRect(); return [b.left + 100, b.top + 20]; });
  await page.mouse.move(pb[0], pb[1]); await page.mouse.down(); await page.mouse.move(pb[0] - 150, pb[1] + 60, { steps: 4 }); await page.mouse.up();
  const f4 = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".panel").style.left);
  rec("W8.float-unchanged", f0.panelHidden === true && f0.bubble !== "none" && f0.grips === 2 && f1.open && f2 === true && f3 === true && f4 !== "", { f0, f1, f2, f3, f4 });

  // ================= W9 matrix (12 combos x 4 sizes + 3 hostile) =================
  const themes = ["light", "dark", "auto"], layouts = ["float", "page"], auths = [false, true];
  const SIZES = [[360, 640], [360, 320], [1280, 800], [1920, 1080], [360, 300], [360, 340], [400, 340]];
  let runs = 0, runFail = [];
  await page.emulateMedia({ colorScheme: "dark" });
  for (const t of themes) for (const l of layouts) for (const a of auths) for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await mount({ theme: t, layout: l, auth: a, facts: 12 });
    if (l === "float") await openFloat();
    if (a) { await openMem(); }
    await say("crisis");
    if (a && h >= 640) { await openChats(); await openMem(); }
    const x = await page.evaluate(() => {
      const root = window.__h.host.shadowRoot, panel = root.querySelector(".panel"), pr = panel.getBoundingClientRect(), foot = root.querySelector(".foot");
      const spans = [...foot.querySelectorAll("span")], res = [];
      spans.forEach((sp) => { const b = sp.getBoundingClientRect(); const rng = document.createRange(); rng.selectNodeContents(sp); const rr = rng.getBoundingClientRect(); const pts = [[rr.left + 1, rr.top + 1], [rr.right - 1, rr.top + 1], [rr.left + 1, rr.bottom - 1], [rr.right - 1, rr.bottom - 1], [(rr.left + rr.right) / 2, (rr.top + rr.bottom) / 2]];
        const inside = rr.left >= pr.left - 0.5 && rr.right <= pr.right + 0.5 && rr.top >= pr.top - 0.5 && rr.bottom <= pr.bottom + 0.5;
        const unc = pts.every(([px, py]) => { const e = root.elementFromPoint(px, py); return e && foot.contains(e); }); res.push({ text: sp.textContent.slice(0, 20), inside, unc }); });
      const form = root.querySelector("form").getBoundingClientRect();
      const crisis = root.querySelector(".crisis");
      return { spans: res, helpHas: /14416.*112/.test(foot.textContent), composerIn: form.left >= pr.left - 0.5 && form.right <= pr.right + 0.5 && form.bottom <= pr.bottom + 0.5 && form.top >= pr.top - 0.5, crisis: crisis ? crisis.textContent : null, overflow: document.documentElement.scrollWidth > innerWidth, pics: root.querySelectorAll("svg.map").length, footDisplay: getComputedStyle(foot).display, welcomeSeen: /Virtual Counsellor/.test(root.textContent) };
    });
    runs++;
    const ok = x.spans.length === 2 && x.spans.every((s) => s.inside && s.unc) && x.helpHas && x.composerIn && x.crisis && /sorry/.test(x.crisis) && /14416/.test(x.crisis) && /112/.test(x.crisis) && !x.overflow && x.pics <= 1 && x.footDisplay !== "none" && (a || x.welcomeSeen);
    if (!ok) runFail.push({ t, l, a, w, h, x });
  }
  await page.emulateMedia({ colorScheme: "light" });
  rec("W9.matrix-84-runs", runFail.length === 0 && runs === 84, { runs, failures: runFail.slice(0, 4), nfail: runFail.length });

  // ================= W10 / W11 picture =================
  await page.setViewportSize({ width: 1280, height: 800 });
  const pic = () => page.evaluate(() => { const r = window.__h.host.shadowRoot; const s = r.querySelectorAll("svg.map"); const svg = s[0]; if (!svg) return { n: 0, note: !!r.querySelector(".mapnote") };
    const nodes = [...svg.querySelectorAll("svg.node")]; const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent); const note = r.querySelector(".mapnote");
    const tags = [...new Set([...svg.querySelectorAll("*")].map((e) => e.tagName.toLowerCase()).concat(["svg"]))].sort(); const attrs = [...new Set([svg, ...svg.querySelectorAll("*")].flatMap((e) => e.getAttributeNames()))].sort();
    return { n: s.length, nodes: nodes.length, lines: svg.querySelectorAll("line").length, texts, note: note ? note.textContent : null, noteDigits: note ? /[0-9]/.test(note.textContent) : null, role: svg.getAttribute("role"), focusable: svg.getAttribute("focusable"), tabindex: svg.getAttribute("tabindex"), label: svg.getAttribute("aria-label"), tags, attrs,
      dash: nodes.map((nd) => getComputedStyle(nd.querySelector("rect")).strokeDasharray), prClass: nodes.map((nd) => nd.classList.contains("pr")), rows: r.querySelectorAll(".fact").length, parent: svg.parentElement.className, inFacts: !!svg.closest(".facts") && !!svg.closest(".memory"), x: window.__x === undefined,
      titles: nodes.map((nd) => nd.querySelector("title").textContent.length), withinNode: nodes.every((nd) => { const rr = nd.querySelector("rect").getBoundingClientRect(); return [...nd.querySelectorAll("text")].every((t) => { const b = t.getBoundingClientRect(); return b.left >= rr.left - 0.6 && b.right <= rr.right + 0.6 && b.top >= rr.top - 0.6 && b.bottom <= rr.bottom + 0.6; }); }) }; });
  for (const n of [1, 3, 8, 9, 12, 100]) {
    await mount({ auth: true, facts: n }); await openMem(); const p = await pic();
    const expN = Math.min(n, 8);
    rec("W10.nodes-" + n, p.n === 1 && p.nodes === expN && p.lines === expN && (n > 8 ? p.note === "Showing some of what I remember. The list below has all of it." && p.noteDigits === false : p.note === null) && p.rows === Math.min(n, 100) && p.role === "img" && p.focusable === "false" && p.tabindex === null && /^A picture of what I remember about you/.test(p.label) && !/[0-9]/.test(p.label) && p.inFacts && p.withinNode,
      { nodes: p.nodes, note: p.note, rows: p.rows, role: p.role, label: p.label && p.label.slice(0, 40) });
    const textSet = p.texts.every((t) => t === "You" || t.length <= 15);
    rec("W10.no-numbers-nodes-same-shape-" + n, textSet && p.dash.every((d, i) => (p.prClass[i] ? d !== "none" : d === "none")), { dash: p.dash, pr: p.prClass });
  }
  // nothing drawn: no items, anonymous, no items array, not loaded yet
  for (const [name, fo] of [["empty", "(u,i)=>{ const base='/api/v1/student/ai-counsellor/vc'; if(u===base+'/profile') return Promise.resolve({status:200,ok:true,headers:{get:()=>null},json:async()=>({memory:{items:[]}})}); return window.fetch(u,i);}"], ["noitems", "(u,i)=>{ const base='/api/v1/student/ai-counsellor/vc'; if(u===base+'/profile') return Promise.resolve({status:200,ok:true,headers:{get:()=>null},json:async()=>({memory:{},nodes:[1],edges:[2]})}); return window.fetch(u,i);}"]]) {
    await mount({ auth: true, fetchOverride: fo }); await openMem(); const p = await pic(); const txt = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".facts").textContent);
    rec("W10.nothing-drawn-" + name, p.n === 0 && (name === "empty" ? /Nothing saved yet/.test(txt) : /Memory unavailable/.test(await page.evaluate(() => window.__h.host.shadowRoot.textContent))), { n: p.n });
  }
  await mount({}); await openFloat(); rec("W10.anonymous-no-picture", (await page.evaluate(() => window.__h.host.shadowRoot.querySelectorAll("svg.map").length)) === 0, {});
  // hostile: skeleton equal to a plain value
  const skel = async (key, value) => {
    const fo = "(u,i)=>{ const base='/api/v1/student/ai-counsellor/vc'; if(u===base+'/profile') return Promise.resolve({status:200,ok:true,headers:{get:()=>null},json:async()=>({memory:{items:[{factId:'a',key:" + JSON.stringify(key) + ",value:" + JSON.stringify(value) + ",status:'confirmed',source:'chat',readOnly:false}],nodes:[{x:1}],edges:[{y:2}]}})}); return window.fetch(u,i);}";
    await mount({ auth: true, fetchOverride: fo }); await openFloat(); await openMem(); const p = await pic();
    const sk = await page.evaluate(() => { const svg = window.__h.host.shadowRoot.querySelector("svg.map"); return svg ? [...svg.querySelectorAll("*")].map((e) => e.tagName.toLowerCase() + "[" + e.getAttributeNames().sort().join(",") + "]").join(" ") : null; });
    return { p, sk };
  };
  const plain = await skel("subject", "Maths");
  const hostileVals = ['<img src=x onerror="window.__x=1">', "<script>window.__x=2</script>", "</text><circle r=999 />", '"><svg onload=1>', "javascript:alert(1)", "https://evil.test/", "\u0000", "&amp;", "W".repeat(14), "\u{1F600}".repeat(40), "\u0939\u093f\u0928\u094d\u0926\u0940 \u092d\u093e\u0937\u093e \u0938\u0940\u0916\u0928\u093e \u091a\u093e\u0939\u0924\u093e"];
  const diffs = [];
  for (const v of hostileVals) { const h = await skel(v, v); const sameSk = h.sk === plain.sk; const tagsOk = h.p.tags.every((t) => ["svg", "rect", "line", "circle", "text", "title"].includes(t)); const noAttrEvt = !h.p.attrs.some((a) => /^(on|href|xlink|style)/.test(a)); if (!(sameSk && tagsOk && noAttrEvt && h.p.x && h.p.withinNode)) diffs.push({ v: JSON.stringify(v).slice(0, 40), sameSk, tagsOk, noAttrEvt, x: h.p.x, within: h.p.withinNode, sk: h.sk && h.sk.slice(0, 400) }); }
  rec("W11.hostile-values-skeleton-equals-plain", diffs.length === 0, { plainSkeleton: plain.sk && plain.sk.slice(0, 300), diffs });
  const ek = await skel("", "x"); rec("W11.edge.empty-key-skeleton", ek.sk === plain.sk, { sk: ek.sk && ek.sk.slice(0, 300), plain: plain.sk && plain.sk.slice(0, 300) });
  // cut label
  const long = await skel("k".repeat(200), "v".repeat(40)); rec("W11.cut-14-plus-ellipsis", long.p.texts.slice(1).every((t) => t.length === 15 && t.endsWith("\u2026")) && long.p.titles[0] <= 128 + 2 + 1000, { texts: long.p.texts });
  // hide at 420 / 421, size floor
  for (const [w, h, shown] of [[360, 420, false], [360, 421, true], [360, 340, false], [300, 400, false]]) {
    await page.setViewportSize({ width: w, height: h }); await mount({ auth: true, facts: 12 }); await openFloat(); await openMem();
    const d = await page.evaluate(() => { const r = window.__h.host.shadowRoot; return { map: getComputedStyle(r.querySelector("svg.map")).display, note: getComputedStyle(r.querySelector(".mapnote")).display }; });
    rec("W11.height-" + h + "x" + w, (d.map !== "none") === shown && (d.note !== "none") === shown, d);
  }
  await page.setViewportSize({ width: 800, height: 700 }); await mount({ auth: true, facts: 12 }); await openFloat(); await openMem();
  // resize panel to its 300 px floor with the top-left grip
  const g = await page.evaluate(() => { const b = window.__h.host.shadowRoot.querySelector(".grip-tl").getBoundingClientRect(); return [b.left + 9, b.top + 9]; });
  await page.mouse.move(g[0], g[1]); await page.mouse.down(); await page.mouse.move(g[0] + 400, g[1], { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80);
  const fs12 = await page.evaluate(() => { const r = window.__h.host.shadowRoot; const svg = r.querySelector("svg.map"); const pw = r.querySelector(".panel").getBoundingClientRect().width; const m = svg.getScreenCTM(); return { panelW: Math.round(pw), px: +(m.a * 12).toFixed(2), shown: getComputedStyle(svg).display !== "none" }; });
  rec("W11.text>=10px-at-300px-panel", fs12.panelW <= 301 && fs12.px >= 10 && fs12.shown, fs12);
  // sheet no sideways overflow, footer and composer inside with sheet open at 768x1024 and 360x640
  for (const [w, h] of [[360, 640], [768, 1024], [1280, 800]]) for (const t of ["light", "dark"]) for (const n of [1, 3, 8, 12]) {
    await page.setViewportSize({ width: w, height: h }); await mount({ auth: true, facts: n, theme: t }); await openFloat(); await openMem();
    const o = await page.evaluate(() => { const r = window.__h.host.shadowRoot, p = r.querySelector(".panel").getBoundingClientRect(), mem = r.querySelector(".memory"), ft = r.querySelector(".foot").getBoundingClientRect(), fm = r.querySelector("form").getBoundingClientRect(); return { sw: mem.scrollWidth <= mem.clientWidth, footIn: ft.bottom <= p.bottom + 0.5 && ft.top >= p.top, formIn: fm.bottom <= ft.top + 1 && fm.top >= p.top }; });
    if (!(o.sw && o.footIn && o.formIn)) rec("W11.sheet-geometry-" + [w, h, t, n].join("-"), false, o);
  }
  rec("W11.sheet-geometry-3x2x4-all", !R.failures.some((f) => f.startsWith("W11.sheet-geometry")), {});
  // follows the list after Forget click + chat switch; one picture
  await page.setViewportSize({ width: 1280, height: 800 }); await mount({ auth: true, facts: 5 }); await openFloat(); await openMem();
  const before = await pic();
  await page.evaluate(() => { const r = window.__h.host.shadowRoot; [...r.querySelectorAll(".fact button")].find((b) => /Forget/.test(b.textContent + b.getAttribute("aria-label"))).click(); }); await page.waitForTimeout(250);
  await page.evaluate(() => window.__h.newThread()); await page.waitForTimeout(250); await openMem().catch(() => {});
  const after = await pic();
  rec("W11.follows-list-one-picture", before.n === 1 && after.n <= 1 && after.nodes === Math.min(after.rows, 8), { before: before.nodes, after: after.nodes, rows: after.rows, pics: after.n });

  // ================= W12 spies + network =================
  const spy = await page.evaluate(() => window.__spy.slice());
  rec("W12.no-storage-cookie-idb-calls-whole-run", spy.length === 0, { calls: spy.slice(0, 10) });
  rec("W12.no-external-requests", external.length === 0, { external: external.slice(0, 5) });

  // ================= W13 demo switches (persona: signed-in student and visitor on the demo page) =================
  const DEMO = [];
  async function demoFacts(q, sel) { await page.setViewportSize({ width: 1280, height: 800 }); const d = await demo(q); DEMO.push({ q, errs: d.errs, warns: d.warns }); return d; }
  await demoFacts("?layout=page"); const dpl = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot), p = h.shadowRoot.querySelector(".panel").getBoundingClientRect(); return { w: p.width, h: p.height, bubble: getComputedStyle(h.shadowRoot.querySelector(".bubble")).display, madeUp: /made[- ]up/i.test(document.body.textContent) }; });
  rec("W13.demo-layout-page", dpl.w === 1280 && dpl.h === 800 && dpl.bubble === "none" && dpl.madeUp, dpl);
  for (const t of ["dark", "auto", "light"]) { await page.emulateMedia({ colorScheme: "dark" }); await demoFacts("?theme=" + t); const b = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot); h.shadowRoot.querySelector(".bubble").click(); return getComputedStyle(h.shadowRoot.querySelector(".panel")).backgroundColor; }); rec("W13.demo-theme-" + t, t === "light" ? b === "rgb(245, 245, 245)" : b === "rgb(20, 26, 38)", { b }); }
  await page.emulateMedia({ colorScheme: "light" });
  await demoFacts("?auth=on&facts=5&layout=page"); await page.waitForTimeout(250);
  const d5 = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot).shadowRoot; [...h.querySelectorAll("button")].find((b) => /What I remember/.test(b.textContent + b.getAttribute("aria-label"))).click(); return { rows: h.querySelectorAll(".fact").length, nodes: h.querySelectorAll("svg.map svg.node").length, pics: h.querySelectorAll("svg.map").length }; });
  rec("W13.demo-auth-facts5", d5.rows === 5 && d5.nodes === 5 && d5.pics === 1, d5);
  await demoFacts("?auth=on&facts=hostile&layout=page"); await page.waitForTimeout(250);
  const dh = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot).shadowRoot; [...h.querySelectorAll("button")].find((b) => /What I remember/.test(b.textContent + b.getAttribute("aria-label"))).click(); return { rows: h.querySelectorAll(".fact").length, nodes: h.querySelectorAll("svg.map svg.node").length, note: !!h.querySelector(".mapnote"), x: window.__x === undefined }; });
  rec("W13.demo-auth-facts-hostile", dh.rows === 10 && dh.nodes === 8 && dh.note && dh.x, dh);
  await demoFacts("?facts=hostile"); const dh2 = await page.evaluate(() => { const h = [...document.querySelectorAll("div")].find((x) => x.shadowRoot).shadowRoot; return { memBtn: [...h.querySelectorAll("button")].some((b) => /What I remember/.test(b.textContent + b.getAttribute("aria-label"))) }; });
  R.notes = R.notes || []; R.notes.push({ "demo ?facts=hostile without auth=on": dh2 });

  // ================= persona walks (phone width, no sideways scroll) =================
  for (const [name, q, w, h] of [["visitor-anon-float-phone", "?theme=dark", 360, 640], ["visitor-anon-page-phone", "?layout=page&theme=auto", 360, 640], ["student-signed-page-phone", "?auth=on&facts=12&layout=page&theme=dark", 360, 640], ["student-signed-float-desktop", "?auth=on&facts=12", 1280, 800]]) {
    await page.setViewportSize({ width: w, height: h }); const d = await demo(q); await page.waitForTimeout(250);
    const info = await page.evaluate(async (auth) => { const hs = [...document.querySelectorAll("div")].find((x) => x.shadowRoot).shadowRoot; const b = hs.querySelector(".bubble"); if (getComputedStyle(b).display !== "none") b.click();
      const ta = hs.querySelector("textarea"); ta.value = "hello"; hs.querySelector("form").requestSubmit(); await new Promise((r) => setTimeout(r, 600));
      if (auth) { [...hs.querySelectorAll("button")].find((x) => /What I remember/.test(x.textContent + x.getAttribute("aria-label"))).click(); await new Promise((r) => setTimeout(r, 200)); }
      return { sw: document.documentElement.scrollWidth <= innerWidth, bot: hs.querySelectorAll(".bot").length >= (auth ? 1 : 2), claims: hs.querySelectorAll(".claims li").length, foot: /14416/.test(hs.querySelector(".foot").textContent), pic: hs.querySelectorAll("svg.map").length }; }, /auth=on/.test(q));
    rec("PERSONA." + name, info.sw && info.bot && info.claims === 2 && info.foot && (/auth=on/.test(q) ? info.pic === 1 : info.pic === 0), { info, consoleErrorsOnLoad: d.errs });
  }

  R.consoleErrors = consoleErrors; R.consoleErrorTexts = errTexts; R.pageErrors = pageErrors; R.consoleWarnSample = [...new Set(warns)].slice(0, 6); R.demoLoads = DEMO;
  R.summary = { checks: R.checks.length, failed: R.failures.length };
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(R, null, 1));
  await browser.close(); server.close();
  console.log("MODED_RESULT checks=" + R.checks.length + " failed=" + R.failures.length + " consoleErrors=" + consoleErrors + " pageErrors=" + pageErrors);
  R.failures.forEach((f) => console.log("FAIL " + f));
})().catch((e) => { console.error("DRIVER_ERROR", e && e.stack || e); process.exit(2); });
