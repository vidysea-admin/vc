"use strict";
// C8 probe 2: items 2, 3, 6, 7 (token session / direct client / config), real source, own fakes.
const W = require("D:/vc/.worktrees/signed-in-token-hook/apps/widget/src/vc-widget.js");
const out = (k, v) => process.stdout.write("RESULT " + k + ": " + (typeof v === "string" ? v : JSON.stringify(v)) + "\n");
const resp = (status, body, headers) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => (headers || {})[String(k).toLowerCase()] ?? null }, json: async () => (body instanceof Error ? Promise.reject(body) : body) });
const API = "https://vc.example", TOKEN_URL = "/student/vc-token", T0 = Date.parse("2026-11-25T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();

function mk(over) {
  const o = over || {};
  const w = { now: T0, site: [], vc: [], issued: 0, timers: [], aborts: 0 };
  w.siteFn = o.site || ((n) => resp(200, { token: "TOK" + n + ".x", expiresAt: iso(w.now + (o.life === undefined ? 600000 : o.life)), studentId: "stu-1" }));
  w.vcFn = o.vc || (() => resp(200, {}));
  w.transport = async (url, init) => {
    if (url === TOKEN_URL) { w.site.push(init); if (init.signal) init.signal.addEventListener("abort", () => { w.aborts++; }); return w.siteFn(++w.issued, init); }
    w.vc.push({ url, init }); return w.vcFn(w.vc.length, url, init);
  };
  w.setTimer = (fn, ms) => { const t = { fn, ms, cleared: false }; w.timers.push(t); return t; };
  w.clearTimer = (t) => { t.cleared = true; };
  w.session = () => W.createTokenSession({ tokenUrl: TOKEN_URL, transport: w.transport, now: () => w.now, setTimer: w.setTimer, clearTimer: w.clearTimer, credentials: "same-origin" });
  w.client = (s) => W.createDirectClient({ apiBase: API, tokens: s || w.session(), transport: w.transport });
  return w;
}
const flush = () => new Promise((r) => setImmediate(r));

(async () => {
  // ===== item 2: refresh edge =====
  const edge = [];
  for (const left of [59999, 59000, 60000, 60001, 61000, 1, 0]) {
    const w = mk({ life: left > 0 ? left : 600000 });
    const s = w.session();
    if (left > 0) { await s.get(); } else { await s.get(); }
    // token issued with `left` ms of life (for left>0); second get at the same clock
    const before = w.site.length; const t2 = await s.get();
    edge.push({ lifeLeftMs: left, siteCallsBeforeSecondGet: before, siteCallsAfter: w.site.length, refreshed: w.site.length > before });
  }
  out("S2_edge (token life left at the moment of the next call)", edge);
  // via the client: call uses the new token
  {
    const w = mk({ life: 600000 }); const c = w.client(); await c.call("/threads", { method: "GET" });
    w.now += 600000 - 60000; await c.call("/threads", { method: "GET" });
    const at60 = w.vc.map((x) => x.init.headers.authorization);
    w.now += 1; await c.call("/threads", { method: "GET" });
    out("S2_client: exactly 60000 left -> auth used; then 59999 left ->", { at60: at60, at59999: w.vc[2].init.headers.authorization, siteCalls: w.site.length });
  }

  // ===== item 3: 401 =====
  const res3 = [];
  for (const spec of [
    { name: "401 then 200", seq: [401, 200] }, { name: "401,401,200", seq: [401, 401, 200] }, { name: "403", seq: [403, 200] }, { name: "500", seq: [500, 200] }, { name: "200", seq: [200] }, { name: "429", seq: [429, 200] }
  ]) {
    const w = mk({ vc: (n) => resp(spec.seq[Math.min(n - 1, spec.seq.length - 1)], {}) }); const c = w.client();
    const r = await c.call("/threads/x/turns", { method: "POST", body: JSON.stringify({ text: "hi" }) });
    res3.push({ name: spec.name, vcCalls: w.vc.length, siteCalls: w.site.length, finalStatus: r.status, sameBodyOnRetry: w.vc.length < 2 || w.vc[0].init.body === w.vc[1].init.body, auths: w.vc.map((x) => x.init.headers.authorization) });
  }
  out("S3_401_handling", res3);
  // 401, then site route 401 (signed out) on refresh
  {
    const w = mk({ vc: () => resp(401, {}), site: (n) => (n === 1 ? resp(200, { token: "TOK1.x", expiresAt: iso(T0 + 600000), studentId: "stu-1" }) : resp(401, {})) });
    let e; try { await w.client().call("/threads", { method: "GET" }); } catch (x) { e = x; }
    out("S3_401_then_site_signed_out", { vcCalls: w.vc.length, threw: e && e.message, signedOut: e && e.signedOut });
  }
  // 401 then site route 500 -> must not resend the refused token
  {
    const w = mk({ vc: () => resp(401, {}), site: (n) => (n === 1 ? resp(200, { token: "TOK1.x", expiresAt: iso(T0 + 600000), studentId: "stu-1" }) : resp(500, {})) });
    let e; try { await w.client().call("/threads", { method: "GET" }); } catch (x) { e = x; }
    out("S3_401_then_site_500", { vcCalls: w.vc.length, threw: e && e.message });
  }
  // 401 then site returns the SAME token string again
  {
    const w = mk({ vc: () => resp(401, {}), site: () => resp(200, { token: "SAME.x", expiresAt: iso(T0 + 600000), studentId: "stu-1" }) });
    const r = await w.client().call("/threads", { method: "GET" });
    out("S3_401_same_token_reissued", { vcCalls: w.vc.length, siteCalls: w.site.length, finalStatus: r.status });
  }
  // network error on first send: no retry
  {
    const w = mk({ vc: () => { throw new TypeError("net"); } }); let e; try { await w.client().call("/threads", { method: "GET" }); } catch (x) { e = x; }
    out("S3_network_error_no_retry", { vcCalls: w.vc.length, threw: e && e.message });
  }
  // after a 401->200 retry a *later* call: sends the new token
  {
    let first = true; const w = mk({ vc: () => { if (first) { first = false; return resp(401, {}); } return resp(200, {}); } }); const c = w.client();
    await c.call("/a", { method: "GET" }); await c.call("/b", { method: "GET" });
    out("S3_later_call_uses_new_token", w.vc.map((x) => x.init.headers.authorization));
  }

  // ===== item 6: hostile site route =====
  const h = [];
  async function trySession(name, siteFn, mutate) {
    const w = mk({ site: siteFn }); const s = w.session(); if (mutate) mutate(w);
    let r, e; const t0 = process.hrtime.bigint();
    try { r = await s.get(); } catch (x) { e = x; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    h.push({ name, accepted: !!r, err: e && e.message, signedOut: !!(e && e.signedOut), msTook: Math.round(ms), errMentionsToken: !!(e && /TOKMARK|BIGTOK/.test(e.message + e.stack)) });
    return { w, s, r, e };
  }
  await trySession("expiry in the past", () => resp(200, { token: "T.x", expiresAt: iso(T0 - 1000), studentId: "stu-1" }));
  await trySession("expiry exactly now", () => resp(200, { token: "T.x", expiresAt: iso(T0), studentId: "stu-1" }));
  await trySession("expiry 10 s ahead", () => resp(200, { token: "T.x", expiresAt: iso(T0 + 10000), studentId: "stu-1" }));
  await trySession("expiry year 9999", () => resp(200, { token: "T.x", expiresAt: "9999-12-31T00:00:00Z", studentId: "stu-1" }));
  await trySession("expiry numeric", () => resp(200, { token: "T.x", expiresAt: T0 + 600000, studentId: "stu-1" }));
  await trySession("expiry '2099'", () => resp(200, { token: "T.x", expiresAt: "2099", studentId: "stu-1" }));
  await trySession("token 1 MB", () => resp(200, { token: "BIGTOK" + "a".repeat(1e6), expiresAt: iso(T0 + 600000), studentId: "stu-1" }));
  await trySession("token 100 KB", () => resp(200, { token: "BIGTOK" + "a".repeat(1e5), expiresAt: iso(T0 + 600000), studentId: "stu-1" }));
  await trySession("token 4096", () => resp(200, { token: "a".repeat(4096), expiresAt: iso(T0 + 600000), studentId: "stu-1" }));
  await trySession("token 4097", () => resp(200, { token: "a".repeat(4097), expiresAt: iso(T0 + 600000), studentId: "stu-1" }));
  await trySession("token with newline/CRLF header injection", () => resp(200, { token: "a\r\nX-Evil: 1", expiresAt: iso(T0 + 600000), studentId: "stu-1" }));
  await trySession("extra fields ignored (body is array)", () => resp(200, [1]));
  await trySession("500", () => resp(500, {}));
  await trySession("200 non-JSON", () => resp(200, new Error("bad json")));
  await trySession("204", () => resp(204, {}));
  await trySession("302 response object", () => resp(302, {}));
  await trySession("401", () => resp(401, {}));
  await trySession("403", () => resp(403, {}));
  await trySession("returns undefined", () => undefined);
  out("S6_hostile_answers", h);
  // redirect: site transport rejects (fetch redirect:'error') + the init has redirect:error
  {
    const w = mk({ site: () => { throw new TypeError("redirect mode is set to error"); } }); let e; try { await w.session().get(); } catch (x) { e = x; }
    out("S6_redirect_from_site_route", { initRedirect: w.site[0].redirect, initCache: w.site[0].cache, initCredentials: w.site[0].credentials, threw: e && e.message, signedOut: !!(e && e.signedOut) });
  }
  // never answers, with injected timers
  {
    const w = mk({ site: () => new Promise(() => {}) }); const s = w.session();
    const p = s.get(); let e; p.catch((x) => { e = x; });
    await flush(); await flush();
    const t = w.timers[0];
    out("S6_hang_timer", { timers: w.timers.length, ms: t.ms });
    t.fn(); await flush(); await flush();
    out("S6_hang_after_timer_fires", { rejected: !!e, msg: e && e.message, signedOut: !!(e && e.signedOut), abortedSignal: w.aborts, timerCleared: t.cleared });
    // next get asks again
    w.siteFn = (n) => resp(200, { token: "TOK2.x", expiresAt: iso(w.now + 600000), studentId: "stu-1" });
    const r = await s.get(); out("S6_hang_then_next_get_asks_again", { token: r.token, siteCalls: w.site.length });
    // hang never reaches VC
    const w2 = mk({ site: () => new Promise(() => {}) }); const c = w2.client(); let e2; const p2 = c.call("/threads", { method: "GET" }).catch((x) => { e2 = x; });
    await flush(); await flush(); w2.timers[0].fn(); await p2;
    out("S6_hang_never_reaches_vc", { vcCalls: w2.vc.length, err: e2 && e2.message });
    // hang while holding a valid token (get at 30 s of life) -> held token used
    const w3 = mk({ life: 30000 }); const s3 = w3.session(); const first = await s3.get(); w3.siteFn = () => new Promise(() => {});
    const p3 = s3.get(); await flush(); await flush(); w3.timers[w3.timers.length - 1].fn(); const r3 = await p3;
    out("S6_hang_with_valid_held_token", { usedHeld: r3.token === first.token });
  }
  // 500 with valid / expired held token
  for (const [name, adv, expectOk] of [["held valid (30 s left)", 0, true], ["held expired", 40000, false]]) {
    const w = mk({ life: 30000 }); const s = w.session(); const t1 = await s.get(); w.siteFn = () => resp(500, {}); w.now += adv;
    let r, e; try { r = await s.get(); } catch (x) { e = x; }
    out("S6_500_" + name, { gotHeld: !!r && r.token === t1.token, threw: e && e.message });
  }
  for (const code of [401, 403]) {
    const w = mk({ life: 30000 }); const s = w.session(); await s.get(); w.siteFn = () => resp(code, {});
    let r, e; try { r = await s.get(); } catch (x) { e = x; }
    out("S6_" + code + "_with_valid_held_token (signed out must NOT use held)", { gotHeld: !!r, signedOut: !!(e && e.signedOut) });
  }
  // after clear(): nothing
  { const w = mk(); const s = w.session(); await s.get(); s.clear(); let e; try { await s.get(); } catch (x) { e = x; } out("S6_get_after_clear", e && e.message); }

  // ===== item 7: https rule =====
  const hostile = ["http://localhost.evil.test/t", "http://127.0.0.1.evil.test/t", "http://localhost@evil.test/t", "http://[::1]@evil.test/t", "http://LOCALHOST/t", "http://user:pw@localhost/t", "https://user@vc.example/t", "https://\\evil.test/x", "https:\\\\evil.test/x", "//evil.test/x", "/\\evil.test", "/%2F/evil", "http://localhost:3000/t", "http://127.0.0.1/t", "http://[::1]/t", "http://[::1]:8080/t", "http://127.1/t", "http://2130706433/t", "http://localhost./t", "http://0/t", "http://[::ffff:127.0.0.1]/t", "http://127.0.0.1%2eevil.test/t", "http://localhost%2eevil.test/t", "http://evil.test#@localhost/t", "http://evil.test?@localhost/t", "http://evil.test\\@localhost/t", "http://localhost\\@evil.test/t", "http://localhost:80@evil.test/t", "HTTP://localhost/t", "http://\u2100.test/t", "javascript:alert(1)", "data:text/plain,x", "ftp://localhost/t", " http://localhost/t", "http://localhost/t ", "https://evil.test/t", "https://ev\tl.test/t", "/ok/path", "/ok/../path", "/", "http:/localhost/t", "http:localhost/t", "https:evil.test/t"];
  const cfgRes = [];
  for (const u of hostile) {
    // token route hostile, api fine
    const a = W.parseConfig({ vcTokenUrl: u, vcApi: "https://vc.example" }, "https://vc.example/vc-widget.js");
    // api hostile, token route fine
    const b = W.parseConfig({ vcTokenUrl: "/t", vcApi: u }, "https://vc.example/vc-widget.js");
    // api absent, script address hostile
    const c = W.parseConfig({ vcTokenUrl: "/t" }, u);
    cfgRes.push({ u: u.replace(/\t/g, "<TAB>"), tokenRouteOK: a.ok, apiOK: b.ok, apiBase: b.ok ? b.apiBase : null, scriptSrcOK: c.ok, scriptApiBase: c.ok ? c.apiBase : null });
  }
  out("S7_parseConfig", cfgRes);
  // wrongly allowed over http = ok:true with an http: base/route whose true host is not loopback
  const wrong = [];
  for (const r of cfgRes) {
    const check = (label, ok, base) => { if (!ok) return; if (!/^http:/i.test(base || "")) return; let h; try { h = new URL(base).hostname; } catch (e) { h = "?"; } if (!["localhost", "127.0.0.1", "[::1]"].includes(h)) wrong.push([label, r.u, base, h]); };
    check("api", r.apiOK, r.apiBase); check("script", r.scriptSrcOK, r.scriptApiBase);
  }
  for (const u of hostile) { const a = W.parseConfig({ vcTokenUrl: u, vcApi: "https://vc.example" }, ""); if (a.ok && /^http:/i.test(u.trim())) { let h; try { h = new URL(u).hostname; } catch (e) { h = "?"; } if (!["localhost", "127.0.0.1", "[::1]"].includes(h)) wrong.push(["tokenUrl", u, h]); } }
  out("S7_WRONGLY_ALLOWED_OVER_HTTP (expect [])", wrong);
  // mount-level re-check for hand-built configs
  const V = null;
  const mountRes = [];
  const { makeDoc, makeWin } = require("D:/vc/.worktrees/signed-in-token-hook/qa/evidence/signed-in-token-hook-check-b/c8/lib.cjs");
  for (const [k, v] of [["tokenUrl", "http://localhost.evil.test/t"], ["tokenUrl", "http://localhost@evil.test/t"], ["tokenUrl", "http://[::1]@evil.test/t"], ["tokenUrl", "//evil.test/x"], ["apiBase", "http://localhost.evil.test"], ["apiBase", "http://localhost@evil.test"], ["apiBase", "http://127.0.0.1.evil.test"], ["apiBase", "http://LOCALHOST"], ["tokenUrl", "http://LOCALHOST/t"]]) {
    const calls = []; const f = async (u, i) => { calls.push(u); return resp(401, {}); };
    const cfg = Object.assign({ ok: true, errors: [], mode: "token", key: "", turnUrl: "", tokenUrl: "/t", apiBase: "https://vc.example", title: "x", color: "#1f5fbf", voice: false, voiceProxy: "", site: "", theme: "light", layout: "float", warnings: [] }, { [k]: v });
    const hd = W.mount(cfg, makeDoc(), f, { win: makeWin(1000, 800), profilePollMs: [] }); await hd.ready; hd.destroy();
    mountRes.push([k + "=" + v, "requests: " + JSON.stringify(calls)]);
  }
  out("S7_mount_recheck", mountRes);
  // https site route to another origin: allowed? credentials include
  out("S7_note_absolute_https_token_route_other_origin", W.parseConfig({ vcTokenUrl: "https://other-site.test/tok", vcApi: "https://vc.example" }, "").ok);
})().catch((e) => { process.stderr.write("PROBE CRASH " + (e && e.stack || e) + "\n"); process.exit(1); });
