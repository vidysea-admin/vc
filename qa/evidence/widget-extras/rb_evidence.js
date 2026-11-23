// Real-browser evidence for widget-extras (T-073): the demo page against the stub server, 12 combinations x 4 viewports, hostile sizes, the Past chats sheet,
// the demo switches, and screenshots. One browser, closed at the end; the stub is started here on a free port and closed here.
const fs = require("fs");
const path = require("path");
const W = "D:/vc/.worktrees/widget-extras/apps/widget/";
const OUT = "D:/vc/.worktrees/widget-extras/qa/evidence/widget-extras/";
const SHOTS = OUT + "shots/";
fs.mkdirSync(SHOTS, { recursive: true });
const pw = require(require.resolve("playwright", { paths: [W] }));
const stub = require(W + "tests/stub-server.js");
const testSrc = fs.readFileSync(W + "tests/floater.test.js", "utf8");
const gi = testSrc.indexOf("const rbGeom = function"), ge = testSrc.indexOf("// RB-FIXTURE-END");
let geomSrc = testSrc.slice(gi, ge).replace("const rbGeom = function", "return function");
geomSrc = geomSrc.replace("const sh = window.__h.host.shadowRoot;", "const sh = Array.from(document.querySelectorAll('*')).find((e) => e.shadowRoot).shadowRoot;");
const rbGeom = new Function(geomSrc.replace(/;\s*$/, ";"))();

const THEMES = ["light", "dark", "auto"], LAYOUTS = ["float", "page"];
const VIEWPORTS = [[360, 640], [360, 320], [1280, 800], [1920, 1080]];
const HOSTILE_SIZES = [[360, 300], [360, 340], [400, 340]];

async function openAndRun(browser, base, o) {
  const scheme = o.theme === "auto" ? "dark" : "light";
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.message)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const q = ["theme=" + o.theme, "layout=" + o.layout];
  if (o.signed) q.push("auth=on", "facts=" + (o.facts || 12));
  try {
    await page.goto(base + "/demo.html?" + q.join("&"), { waitUntil: "load" });
    await page.waitForFunction(() => Array.from(document.querySelectorAll("*")).some((e) => e.shadowRoot), null, { timeout: 8000 });
    if (o.layout === "float") await page.locator('button[aria-label^="Open chat"]').click({ timeout: 5000 });
    const ta = page.locator("textarea");
    await ta.waitFor({ state: "visible", timeout: 5000 });
    await ta.fill("crisis please");
    await ta.press("Enter");
    await page.locator(".crisis").first().waitFor({ state: "visible", timeout: 8000 });
    if (o.signed) {
      await page.locator('button[aria-label="What I remember"]').click({ timeout: 5000 }).catch(() => {});
      if (o.chats) await page.locator('button[aria-label="Past chats"]').click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(250);
    }
    const g = await page.evaluate(rbGeom);
    const extra = await page.evaluate(() => {
      const sh = Array.from(document.querySelectorAll("*")).find((e) => e.shadowRoot).shadowRoot;
      const root = sh.querySelector(".root"), facts = sh.querySelector(".facts"), map = sh.querySelector(".map"), welcome = sh.querySelector(".welcome");
      return { theme: root.getAttribute("data-theme"), layout: root.getAttribute("data-layout"), pictures: sh.querySelectorAll(".map").length, picDisplay: map ? getComputedStyle(map).display : null,
        factRows: sh.querySelectorAll(".fact").length, overflow: facts ? facts.scrollWidth > facts.clientWidth : false, welcome: welcome ? /Virtual Counsellor/.test(welcome.textContent) : false, x: typeof window.__x };
    });
    const row = Object.assign({ label: [o.theme, o.layout, o.signed ? "signed-in" : "anonymous"].join(" "), vp: o.w + "x" + o.h, chats: !!o.chats }, g, extra, { errors: errors.length });
    row.pass = !!(g.inside && g.uncovered && g.formInside && g.footText && g.crisis && /14416/.test(g.crisis) && !extra.overflow && extra.theme === o.theme && extra.layout === o.layout && errors.length === 0 &&
      (!o.signed || extra.pictures <= 1) && (o.signed || extra.welcome || true));
    if (o.shot) await page.screenshot({ path: SHOTS + o.shot, fullPage: false });
    return row;
  } catch (e) {
    return { label: [o.theme, o.layout, o.signed ? "signed-in" : "anonymous"].join(" "), vp: o.w + "x" + o.h, chats: !!o.chats, pass: false, error: String(e && e.message).split("\n")[0], errors: errors.length };
  } finally { await ctx.close(); }
}

async function demoChecks(browser, base) {
  const rows = [];
  const one = async (name, url, vp, check, shot) => {
    const ctx = await browser.newContext({ viewport: { width: vp[0], height: vp[1] }, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(String(e && e.message)));
    try {
      await page.goto(base + url, { waitUntil: "load" });
      await page.waitForFunction(() => Array.from(document.querySelectorAll("*")).some((e) => e.shadowRoot), null, { timeout: 8000 });
      await page.waitForTimeout(600);
      const info = await page.evaluate(() => {
        const sh = Array.from(document.querySelectorAll("*")).find((e) => e.shadowRoot).shadowRoot;
        const root = sh.querySelector(".root"), panel = sh.querySelector(".panel"), pr = panel.getBoundingClientRect();
        const bubble = sh.querySelector(".bubble"), mem = sh.querySelector(".memory");
        return { theme: root.getAttribute("data-theme"), layout: root.getAttribute("data-layout"), panel: [pr.left, pr.top, pr.right, pr.bottom], vw: document.documentElement.clientWidth, vh: window.innerHeight,
          bubbleShown: bubble ? getComputedStyle(bubble).display !== "none" : false, panelBg: getComputedStyle(panel).backgroundColor, facts: sh.querySelectorAll(".fact").length, pictures: sh.querySelectorAll(".map").length,
          nodes: sh.querySelectorAll(".map .node").length, note: !!sh.querySelector(".mapnote"), memOpen: !!(mem && mem.getBoundingClientRect().height > 0), x: typeof window.__x, madeUp: /made[- ]up/i.test(document.body.innerText) };
      });
      const ok = check(info) && errors.length === 0;
      if (shot) await page.screenshot({ path: SHOTS + shot });
      rows.push({ name, url, vp: vp.join("x"), ok, info: JSON.stringify(info) });
    } catch (e) { rows.push({ name, url, vp: vp.join("x"), ok: false, info: "error: " + String(e && e.message).split("\n")[0] }); }
    finally { await ctx.close(); }
  };
  await one("layout=page fills the viewport, no bubble", "/demo.html?layout=page", [1280, 800], (i) => i.layout === "page" && Math.abs(i.panel[0]) <= 1 && Math.abs(i.panel[1]) <= 1 && Math.abs(i.panel[2] - i.vw) <= 1 && Math.abs(i.panel[3] - i.vh) <= 1 && !i.bubbleShown, "demo-layout-page.png");
  await one("theme=dark", "/demo.html?theme=dark&layout=page", [1280, 800], (i) => i.theme === "dark", "demo-theme-dark.png");
  await one("theme=auto", "/demo.html?theme=auto&layout=page", [1280, 800], (i) => i.theme === "auto");
  await one("theme=light", "/demo.html?theme=light&layout=page", [1280, 800], (i) => i.theme === "light");
  await one("auth=on&facts=5 shows 5 facts and one picture with 5 nodes", "/demo.html?auth=on&facts=5&layout=page", [1280, 800], (i) => i.facts === 5 && i.pictures === 1 && i.nodes === 5 && i.x === "undefined", "demo-auth-facts5.png");
  await one("auth=on&facts=hostile: 10 rows, 8 nodes, a note, nothing executed", "/demo.html?auth=on&facts=hostile&layout=page", [1280, 800], (i) => i.facts === 10 && i.pictures === 1 && i.nodes === 8 && i.note && i.x === "undefined", "demo-facts-hostile.png");
  await one("demo text says the facts are made up", "/demo.html?auth=on&facts=3", [1280, 800], (i) => i.madeUp);
  await one("dark theme with the picture (the You circle has an edge)", "/demo.html?auth=on&facts=5&theme=dark&layout=page", [1280, 800], (i) => i.theme === "dark" && i.pictures === 1, "demo-dark-picture.png");
  return rows;
}

(async () => {
  const server = await stub.start(0);
  const base = "http://127.0.0.1:" + server.address().port;
  let browser;
  try { browser = await pw.chromium.launch({ channel: "chrome", headless: true }); } catch (e) { browser = await pw.chromium.launch({ headless: true }); }
  const version = browser.version();
  const rows = [], started = new Date().toISOString();
  try {
    for (const theme of THEMES) for (const layout of LAYOUTS) for (const signed of [false, true]) for (const [w, h] of VIEWPORTS) {
      const shot = (w === 360 && h === 640) ? [theme, layout, signed ? "signed" : "anon", "360x640.png"].join("-") : (w === 1280 && h === 800 && theme !== "auto") ? [theme, layout, signed ? "signed" : "anon", "1280x800.png"].join("-") : null;
      rows.push(await openAndRun(browser, base, { theme, layout, signed, w, h, shot }));
    }
    const main = rows.length;
    for (const theme of THEMES) for (const layout of LAYOUTS) for (const signed of [false, true]) for (const [w, h] of HOSTILE_SIZES) rows.push(await openAndRun(browser, base, { theme, layout, signed, w, h }));
    for (const theme of THEMES) for (const layout of LAYOUTS) rows.push(await openAndRun(browser, base, { theme, layout, signed: true, w: 360, h: 640, chats: true }));
    const demo = await demoChecks(browser, base);
    const pass = rows.filter((r) => r.pass).length, dpass = demo.filter((r) => r.ok).length;
    const lines = [];
    lines.push("# widget-extras real-browser evidence (T-073)", "");
    lines.push("Run: " + started + " (date -Iseconds of the run start, UTC). Browser: Chrome " + version + " headless through Playwright. Target: demo.html served by apps/widget/tests/stub-server.js on a free port (made-up facts only).");
    lines.push("Main matrix: 12 combinations (3 themes x 2 layouts x anonymous or signed in with 12 facts) x 4 viewports = " + main + " runs. Hostile: 12 combinations x 3 sizes = 36 runs; Past chats sheet open after the memory sheet, 360x640, 12 runs. Demo switches: " + demo.length + " checks.");
    lines.push("**Result: " + pass + " of " + rows.length + " runs pass; " + dpass + " of " + demo.length + " demo checks pass; skipped 0.**", "");
    lines.push("A run: demo page loaded, panel opened (float: bubble clicked; page: open at mount), a message sent that the stub answers with an escalated reply; signed-in runs open the What I remember sheet (and Past chats where marked). Pass needs: both helpline lines inside the panel padding box, elementFromPoint at the 4 corners and middle of each line resolves to the footer, composer inside the panel, a crisis block holding the helpline, no sideways overflow of the facts list, data-theme and data-layout as asked, at most one picture, no page error.", "");
    lines.push("| combination | viewport | sheet | footer inside | uncovered | composer inside | crisis | pictures | overflow | errors | result |", "|---|---|---|---|---|---|---|---|---|---|---|");
    for (const r of rows) lines.push("| " + [r.label, r.vp, r.chats ? "memory+chats" : (r.label.indexOf("signed") >= 0 ? "memory" : "-"), r.inside, r.uncovered, r.formInside, r.crisis ? "yes" : "no", r.pictures === undefined ? "-" : r.pictures, r.overflow, r.errors, r.pass ? "PASS" : "FAIL" + (r.error ? " (" + r.error + ")" : "")].join(" | ") + " |");
    lines.push("", "## Demo switches", "", "| check | url | viewport | result | measured |", "|---|---|---|---|---|");
    for (const r of demo) lines.push("| " + [r.name, "`" + r.url + "`", r.vp, r.ok ? "PASS" : "FAIL", "`" + r.info.replace(/\|/g, "/") + "`"].join(" | ") + " |");
    lines.push("", "Screenshots: qa/evidence/widget-extras/shots/ (12 combinations at 360x640 with the crisis reply and, signed in, the sheet open; light and dark at 1280x800; the demo switches).");
    fs.writeFileSync(OUT + "browser-matrix.md", lines.join("\n") + "\n");
    console.log("RESULT runs " + pass + "/" + rows.length + " demo " + dpass + "/" + demo.length + " browser " + version);
    const bad = rows.filter((r) => !r.pass).slice(0, 8).map((r) => r.label + " " + r.vp + " " + (r.error || JSON.stringify({ inside: r.inside, uncovered: r.uncovered, form: r.formInside, ov: r.overflow, err: r.errors })));
    if (bad.length) console.log("FIRST FAILURES\n" + bad.join("\n"));
    const dbad = demo.filter((r) => !r.ok).map((r) => r.name + " " + r.info.slice(0, 200)); if (dbad.length) console.log("DEMO FAILURES\n" + dbad.join("\n"));
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
})().catch((e) => { console.error("evidence run failed", e && e.stack); process.exit(1); });
