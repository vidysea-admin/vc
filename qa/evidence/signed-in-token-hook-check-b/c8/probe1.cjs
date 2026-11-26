"use strict";
// C8 probe 1: items 1, 4, 5, 8 at the mounted-window level (own fakes; real source).
const path = require("node:path");
const EV = __dirname;
const W = require("D:/vc/.worktrees/signed-in-token-hook/apps/widget/src/vc-widget.js");
const V = require("D:/vc/.worktrees/signed-in-token-hook/apps/widget/src/voice.js");
const L = require(path.join(EV, "lib.cjs"));
const { makeDoc, makeWin, byLabel, byClass, resp, okReply, threadList } = L;

const API = "https://vc.example", TOKEN_URL = "/student/vc-token", CHAT = API + "/v1/students/stu-1/chat";
const T0 = Date.parse("2026-11-25T10:00:00Z");
const out = (k, v) => process.stdout.write("RESULT " + k + ": " + (typeof v === "string" ? v : JSON.stringify(v)) + "\n");

// ---- spies: storage, console, cookie ----
const accessLog = [];
function spyObj(name) { return new Proxy(function () {}, { get(_, p) { accessLog.push(name + ".get." + String(p)); return () => null; }, set(_, p) { accessLog.push(name + ".set." + String(p)); return true; }, apply() { accessLog.push(name + "()"); } }); }
for (const n of ["localStorage", "sessionStorage", "indexedDB"]) Object.defineProperty(globalThis, n, { value: spyObj(n), configurable: true, writable: true });
const consoleLog = [];
for (const m of ["log", "warn", "error", "info", "debug", "trace"]) { const orig = console[m]; console[m] = function (...a) { consoleLog.push(m + ":" + a.map(String).join(" ")); }; console["_" + m] = orig; }

function world(over) {
  const o = over || {};
  const w = { now: T0, calls: [], issued: 0, markers: [] };
  w.site = o.site || (() => { const t = "TOKMARK" + (++w.issued) + ".abc"; w.markers.push(t); return resp(200, { token: t, expiresAt: new Date(w.now + 600000).toISOString(), studentId: o.studentId || "stu-1" }); });
  w.vc = o.vc || (() => undefined);
  w.fetch = async (url, init) => {
    w.calls.push({ url, init });
    if (url === TOKEN_URL) return w.site(init);
    const c = await w.vc(url, init);
    if (c) return c;
    return okReply("Fresh answer");
  };
  return w;
}
async function sendText(q, text) { q.input.value = text; q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false }); await new Promise((r) => setTimeout(r, 15)); }
function mount(w, cfgOver) {
  const doc = makeDoc(); const win = makeWin(1280, 800);
  // location/history spies on the fake window
  win.location = new Proxy({ origin: "https://site.example" }, { set(t, p, v) { accessLog.push("location.set." + String(p)); return true; } });
  win.history = spyObj("history");
  const cfg = Object.assign({ ok: true, errors: [], mode: "token", key: "", turnUrl: "", tokenUrl: TOKEN_URL, apiBase: API, title: "Career Counsellor", color: "#1f5fbf", voice: false, voiceProxy: "", site: "", theme: "light", layout: "float", warnings: [] }, cfgOver || {});
  const h = W.mount(cfg, doc, w.fetch, { win, profilePollMs: [], now: () => w.now });
  const shadow = h.host.shadowRoot;
  return { h, doc, win, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA") };
}
function scanTree(node, needle, hits) {
  if (!node) return;
  if (node._text && node._text.includes(needle)) hits.push("text:" + node._text.slice(0, 40));
  for (const [k, v] of Object.entries(node.attrs || {})) if (String(v).includes(needle) || k.includes(needle)) hits.push("attr:" + k);
  if (String(node.className || "").includes(needle)) hits.push("class");
  for (const k of Object.keys(node.style && node.style._p || {})) if (String(node.style._p[k]).includes(needle)) hits.push("style");
  for (const c of node.children || []) scanTree(c, needle, hits);
}

(async () => {
  // ===== full session =====
  let first = true, profileN = 0, socket;
  class Socket { constructor(url, protocols) { socket = this; this.url = url; this.protocols = protocols; this.readyState = 0; this.sent = []; } send(d) { this.sent.push(d); } close() { this.readyState = 3; } }
  const w = world({ vc: (url, init) => {
    const p = url.slice(API.length);
    if (p.endsWith("/turns") && first) { first = false; return resp(401, { error: "unauthorized" }); }
    if (p === "/v1/students/stu-1/chat/threads" && init.method === "GET") return resp(200, threadList);
    if (p === "/v1/students/stu-1/chat/threads" && init.method === "POST") return resp(201, { threadId: "owned-2" });
    if (p === "/v1/students/stu-1/chat/threads/owned-1" || p === "/v1/students/stu-1/chat/threads/owned-2") return resp(200, { threadId: p.split("/").pop(), turns: [] });
    if (p.startsWith("/v1/students/stu-1/chat/profile?cursor=")) return resp(200, { memory: { items: [] } });
    if (p === "/v1/students/stu-1/chat/profile") { profileN++; return resp(200, { memory: { items: [{ factId: "fact-1", key: "country", value: "India", status: "proposed", source: "chat", readOnly: false }], nextCursor: profileN === 1 ? "c/1?x=y#z" : undefined } }); }
    if (p.includes("/profile/facts/")) return resp(200, { ok: true });
    if (p.endsWith("/voice/sessions")) return resp(201, { token: "vc.single.use", wsUrl: "wss://vc.example/v1/students/stu-1/chat/threads/owned-1/voice/stream", expiresAt: "2099-01-01T00:00:00Z" });
  } });
  const q = mount(w, { voice: true });
  await q.h.ready; q.h.open();
  await sendText(q, "Which course?");
  const conf = byLabel(q.shadow, "Confirm country");
  out("confirm_button_found", !!conf);
  if (conf) { conf.fire("click"); await new Promise((r) => setTimeout(r, 20)); }
  await q.h.newThread(); await q.h.selectThread("owned-1");
  q.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((r) => setTimeout(r, 20));
  out("socket", { url: socket && socket.url, protocols: socket && socket.protocols });
  const vcCalls = w.calls.filter((c) => c.url !== TOKEN_URL), siteCalls = w.calls.filter((c) => c.url === TOKEN_URL);
  const routes = new Map();
  for (const c of vcCalls) routes.set(c.init.method + " " + c.url.replace(API, "").replace(/[?].*/, "?...").replace(/fact-1/, "{factId}"), c.url);
  out("S5_routes_seen (method path -> actual url)", Array.from(routes.entries()).map(([k, v]) => k + " -> " + v));
  out("S4_every_vc_call_init", vcCalls.map((c) => ({ m: c.init.method, cred: c.init.credentials, redir: c.init.redirect, cache: c.init.cache, hdrKeys: Object.keys(c.init.headers), hasCookieHdr: "cookie" in c.init.headers, authIsBearerTOKMARK: /^Bearer TOKMARK\d\.abc$/.test(c.init.headers.authorization), origin: c.url.startsWith(API + "/v1/students/stu-1/chat/") })));
  out("S4_site_route_init", siteCalls.map((c) => ({ m: c.init.method, cred: c.init.credentials, redir: c.init.redirect, hdrKeys: Object.keys(c.init.headers) })));
  out("site_token_calls", siteCalls.length);
  out("401_retry_turn_count", vcCalls.filter((c) => c.url.endsWith("/turns")).length);
  q.h.destroy();
  // scan everything for any marker
  let leaks = [];
  for (const m of w.markers) {
    const hits = [];
    scanTree(q.shadow, m, hits); scanTree(q.doc.body, m, hits);
    if (JSON.stringify(accessLog).includes(m)) hits.push("storageLog");
    if (consoleLog.join("\n").includes(m)) hits.push("console");
    if (JSON.stringify([socket.url, socket.protocols, q.win.opened]).includes(m)) hits.push("socket/openedwin");
    for (const c of vcCalls) { if (c.url.includes(m)) hits.push("url"); if (String(c.init.body || "").includes(m)) hits.push("body"); }
    if (JSON.stringify(siteCalls.map((c) => [c.url, c.init.body, c.init.headers])).includes(m)) hits.push("sent-to-site-route");
    if (hits.length) leaks.push([m, hits]);
  }
  out("S1_markers_issued", w.markers.length);
  out("S1_marker_leaks (expect [])", leaks);
  out("S1_storage_or_history_or_location_accesses (expect [])", accessLog);
  out("S1_cookie_touches", q.doc.calls.cookieWrites);
  out("S1_console_lines", consoleLog);
  out("S1_wsUrl_contains_site_token", /TOKMARK/.test(socket.url));

  // ===== item 5: student id handling =====
  const ids = ["stu-1", "a..", "a.b", "..", "a/b", "a%2f", "a%2fb", "a?x", "a#x", "a\\b", "a b", "", "a".repeat(128), "a".repeat(129), "_x", "-x", ".x", "x/../y", "A\u0301", "a\nb", "a:b", "a@b", "Ｏ", "stu-1 "];
  const idRes = [];
  for (const id of ids) {
    const ww = world({ site: () => resp(200, { token: "T.ok", expiresAt: new Date(T0 + 600000).toISOString(), studentId: id }), vc: () => resp(200, {}) });
    const c = W.createDirectClient({ apiBase: API, tokenUrl: TOKEN_URL, transport: ww.fetch, now: () => T0 });
    let url = null, err = null;
    try { await c.call("/threads", { method: "GET" }); url = ww.calls.filter((x) => x.url !== TOKEN_URL).map((x) => x.url)[0] || null; } catch (e) { err = e.message; }
    idRes.push([JSON.stringify(id.length > 20 ? id.slice(0, 5) + "...(" + id.length + ")" : id), url ? url.replace(API, "").slice(0, 70) : "REFUSED(" + err + ")"]);
  }
  out("S5_student_id_to_url", idRes);
  // different id mid-session
  {
    let n = 0; const ww = world({ site: () => resp(200, { token: "T." + (++n), expiresAt: new Date(ww.now + (n === 1 ? 61000 : 600000)).toISOString(), studentId: n === 1 ? "stu-1" : "stu-2" }), vc: () => resp(200, {}) });
    const c = W.createDirectClient({ apiBase: API, tokenUrl: TOKEN_URL, transport: ww.fetch, now: () => ww.now });
    await c.call("/threads", { method: "GET" });
    ww.now += 2000; // token now has 59 s
    let r; try { r = await c.call("/threads", { method: "GET" }); } catch (e) { r = { threw: e.message, signedOut: !!e.signedOut }; }
    out("S5_mid_session_other_student", { result: r.threw ? r : "returned", vcUrlsSent: ww.calls.filter((x) => x.url !== TOKEN_URL).map((x) => x.url.replace(API, "")) });
    // and a third call afterwards
    let r3; try { await c.call("/threads", { method: "GET" }); r3 = "returned"; } catch (e) { r3 = { threw: e.message, signedOut: !!e.signedOut }; }
    out("S5_third_call_after", r3);
  }
  // apiBase variants
  for (const base of ["https://vc.example/", "https://vc.example//", "https://vc.example/pre/fix/"]) {
    const ww = world({ vc: () => resp(200, {}) });
    const c = W.createDirectClient({ apiBase: base, tokenUrl: TOKEN_URL, transport: ww.fetch, now: () => T0 });
    await c.call("/threads", { method: "GET" });
    out("S5_apiBase " + base, ww.calls.filter((x) => x.url !== TOKEN_URL)[0].url);
  }
  out("S5_voicePath hostile thread ids", ["owned-1", "a/b", "../x", "a?b#c", "a%2f"].map((t) => W.createDirectClient({ apiBase: API, tokens: {} }).voicePath(t)));

  // ===== item 4: redirect handling =====
  {
    // (a) transport rejects like fetch(redirect:"error") does -> what does the window show?
    const ww = world({ vc: (url) => { if (url.endsWith("/threads")) throw new TypeError("redirect mode is set to error"); } });
    const qq = mount(ww); await qq.h.ready;
    out("S4_redirect_vc_rejects: calls to VC", ww.calls.filter((c) => c.url !== TOKEN_URL).length + " ; window text has 'Could not load'=" + /Could not load your chats/.test(qq.shadow.textContent));
    qq.h.destroy();
    // (b) a 302 response object (a non-fetch transport) -> treated as failure, not followed
    const w2 = world({ vc: (url) => (url.endsWith("/threads") ? resp(302, {}, { location: "https://evil.test/x" }) : undefined) });
    const q2 = mount(w2); await q2.h.ready;
    out("S4_302_from_vc: calls", w2.calls.map((c) => c.url.replace(API, "")).join(" , ") + " ; window shows chats-failed=" + /Could not load your chats/.test(q2.shadow.textContent));
    q2.h.destroy();
    // (c) site route redirects: init.redirect, and a transport that rejects
    const w3 = world({ site: () => { throw new TypeError("redirect mode is set to error"); } });
    const q3 = mount(w3); await q3.h.ready;
    out("S4_site_route_redirect_rejects: vc calls", w3.calls.filter((c) => c.url !== TOKEN_URL).length + " site init.redirect=" + w3.calls[0].init.redirect);
    q3.h.destroy();
    // absolute token route credentials
    const w4 = world();
    const orig = w4.fetch; w4.fetch = async (u, i) => (u === "https://site.example/tok" ? (w4.calls.push({ url: TOKEN_URL, init: i, abs: u }), resp(200, { token: "T.x", expiresAt: new Date(T0 + 600000).toISOString(), studentId: "stu-1" })) : orig(u, i));
    const q4 = mount(w4, { tokenUrl: "https://site.example/tok" }); await q4.h.ready;
    out("S4_absolute_token_route_credentials", w4.calls.filter((c) => c.abs).map((c) => c.init.credentials) + " ; vc creds=" + [...new Set(w4.calls.filter((c) => c.url !== TOKEN_URL).map((c) => c.init.credentials))]);
    q4.h.destroy();
  }

  // ===== item 8: never anonymous =====
  {
    const results = [];
    const scenarios = {
      "site 500": { site: () => resp(500, {}) }, "site 401": { site: () => resp(401, {}) }, "site garbage": { site: () => resp(200, { token: "a b" }) },
      "site throws": { site: () => { throw new TypeError("x"); } }
    };
    for (const [name, o] of Object.entries(scenarios)) {
      const ww = world(o); const qq = mount(ww); await qq.h.ready; qq.h.open(); await sendText(qq, "hello there");
      results.push([name, ww.calls.map((c) => c.url)]); qq.h.destroy();
    }
    out("S8_urls_requested_when_site_route_fails", results);
    const calls = []; const r = await W.send({ mode: "token", turnUrl: "https://vc.example/v1/public/chat/turns", tokenUrl: TOKEN_URL }, "hi", async (u, i) => { calls.push(u); return resp(200, {}); });
    out("S8_send_in_token_mode", { r, fetchCalls: calls.length });
    // unusable token-mode config + voice attached: any request?
    const ww = world(); const qq = mount(ww, { tokenUrl: "//evil.test/x", voice: true });
    qq.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
    try { byLabel(qq.shadow, "Start voice conversation") && byLabel(qq.shadow, "Start voice conversation").fire("click"); } catch (e) {}
    await new Promise((r) => setTimeout(r, 20));
    out("S8_bad_config_with_voice_requests", ww.calls.length);
    qq.h.destroy();
    // site route fails, voice start: any request other than the site route?
    const w5 = world({ site: () => resp(500, {}) }); const q5 = mount(w5, { voice: true });
    await q5.h.ready;
    q5.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
    const vb = byLabel(q5.shadow, "Start voice conversation"); if (vb) vb.fire("click");
    await new Promise((r) => setTimeout(r, 20));
    out("S8_site_down_voice_requests", w5.calls.map((c) => c.url));
    q5.h.destroy();
  }

  // ===== voice: hostile wsUrl from VC =====
  for (const wsUrl of ["wss://evil.test/x", "ws://vc.example/v1/x", "wss://vc.example:444/x", "wss://vc.example/x?token=1", "wss://user:pw@vc.example/x"]) {
    socket = null;
    const ww = world({ vc: (url, init) => { const p = url.slice(API.length); if (p === "/v1/students/stu-1/chat/threads" && init.method === "GET") return resp(200, threadList); if (p.endsWith("/threads/owned-1")) return resp(200, { threadId: "owned-1", turns: [] }); if (p.endsWith("/profile")) return resp(200, { memory: { items: [] } }); if (p.endsWith("/voice/sessions")) return resp(201, { token: "vc.single.use", wsUrl, expiresAt: "2099-01-01T00:00:00Z" }); } });
    const qq = mount(ww, { voice: true }); await qq.h.ready;
    qq.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
    qq.h.setMode("voice"); byLabel(qq.shadow, "Start voice conversation").fire("click"); await new Promise((r) => setTimeout(r, 20));
    out("VOICE_wsUrl " + wsUrl, socket ? "SOCKET OPENED to " + socket.url + " with protocols " + JSON.stringify(socket.protocols) : "refused");
    qq.h.destroy();
  }
  // voice mint 401 twice / 403
  for (const st of [401, 403, 500]) {
    socket = null; let n = 0;
    const ww = world({ vc: (url, init) => { const p = url.slice(API.length); if (p === "/v1/students/stu-1/chat/threads" && init.method === "GET") return resp(200, threadList); if (p.endsWith("/threads/owned-1")) return resp(200, { threadId: "owned-1", turns: [] }); if (p.endsWith("/profile")) return resp(200, { memory: { items: [] } }); if (p.endsWith("/voice/sessions")) { n++; return resp(st, { error: "x" }); } } });
    const qq = mount(ww, { voice: true }); await qq.h.ready;
    qq.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } });
    qq.h.setMode("voice"); byLabel(qq.shadow, "Start voice conversation").fire("click"); await new Promise((r) => setTimeout(r, 20));
    out("VOICE_mint_" + st, "mint calls=" + n + " token fetches=" + ww.calls.filter((c) => c.url === TOKEN_URL).length + " socket=" + !!socket);
    qq.h.destroy();
  }
})().catch((e) => { process.stderr.write("PROBE CRASH " + (e && e.stack || e) + "\n"); process.exit(1); });
