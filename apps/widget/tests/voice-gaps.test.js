"use strict";
// 28 Dec (w3 voice): the gaps between talking and typing that live in the voice add-on: a dropped connection, a hidden tab, a spent monthly allowance,
// barge-in, and the thinking/speaking states. Fakes only: no network, no microphone, no browser.
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../src/voice.js");

const KEY = "vck_pub_acme_" + "A".repeat(43);
const cfg = () => ({ ok: true, mode: "key", key: KEY, turnUrl: "https://vc.example.org/v1/public/chat/turns", voice: true });
const WS_URL = "wss://vc.example.org/v1/public/voice/stream";
const session = () => ({ token: "tok.en.sig", wsUrl: WS_URL, expiresAt: "2026-10-22T10:00:00.000Z", sessionMaxMinutes: 20 });

function resp(status, body, headers) {
  const h = new Map(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, ok: status >= 200 && status < 300, headers: { get: (k) => (h.has(k.toLowerCase()) ? h.get(k.toLowerCase()) : null) }, json: async () => { if (body === undefined) throw new Error("no json"); return body; } };
}
class FakeWS {
  constructor(url, protocols) { this.url = url; this.protocols = protocols; this.readyState = 0; this.sent = []; FakeWS.all.push(this); }
  send(d) { if (this.readyState !== 1) throw new Error("not open"); this.sent.push(d); }
  close(code) { if (this.readyState === 3) return; this.readyState = 3; if (this.onclose) this.onclose({ code }); }
  open() { this.readyState = 1; if (this.onopen) this.onopen({}); }
  say(obj) { this.onmessage({ data: JSON.stringify(obj) }); }
  audio(n) { this.onmessage({ data: new Uint8Array(n || 4).buffer }); }
  serverClose(code) { this.readyState = 3; if (this.onclose) this.onclose({ code }); }
  json() { return this.sent.filter((s) => typeof s === "string").map((s) => JSON.parse(s)); }
}
FakeWS.all = [];
function mic() { const m = { stopped: 0, getUserMedia: async () => ({ getTracks: () => [{ stop: () => { m.stopped++; } }] }) }; return m; }
function fakeAudio() {
  const a = { played: [], flushed: 0, closed: 0 };
  a.capture = () => () => {};
  a.play = (b) => a.played.push(b);
  a.flush = () => { a.flushed++; };
  a.close = () => { a.closed++; };
  return a;
}
function fakeDoc(lang) {
  const d = { hidden: false, documentElement: { lang: lang || "" }, ls: {} };
  d.addEventListener = (n, f) => { (d.ls[n] = d.ls[n] || []).push(f); };
  d.removeEventListener = (n, f) => { d.ls[n] = (d.ls[n] || []).filter((x) => x !== f); };
  d.setHidden = (v) => { d.hidden = v; (d.ls.visibilitychange || []).slice().forEach((f) => f()); };
  return d;
}
function fakeTimers() {
  const t = { items: [], next: 1 };
  t.setTimeout = (fn, ms) => { const id = t.next++; t.items.push({ id, fn, ms }); return id; };
  t.clearTimeout = (id) => { t.items = t.items.filter((i) => i.id !== id); };
  t.fire = () => { const it = t.items.shift(); if (it) it.fn(); };
  return t;
}
async function started(over) {
  FakeWS.all = [];
  const o = Object.assign({ cfg: cfg(), fetch: async () => resp(201, session()), WebSocket: FakeWS, mediaDevices: mic(), audio: fakeAudio() }, over || {});
  const ev = [];
  o.on = {};
  ["state", "transcript", "crisis", "error", "fallback", "ended", "sources", "activity"].forEach((n) => { o.on[n] = (a) => ev.push([n, a]); });
  const vc = V.create(o);
  await vc.start();
  const ws = FakeWS.all[FakeWS.all.length - 1];
  if (ws) ws.open();
  return { vc, o, ev, ws, of: (n) => ev.filter((e) => e[0] === n).map((e) => e[1]) };
}

test("W3-V1: a connection that drops by itself tells the student in one plain sentence (English, Hindi or Hinglish as they spoke), and a clean end or a server error does not", async () => {
  const s = await started();
  s.ws.serverClose(1006);
  assert.equal(s.of("error").length, 1);
  assert.equal(s.of("error")[0].code, "connection_lost");
  assert.match(s.of("error")[0].message, /keep typing/);
  assert.equal(s.of("error")[0].help, V.HELP);
  assert.deepEqual(s.of("ended"), [{ reason: "closed" }]);

  const hi = await started();
  hi.ws.say({ type: "transcript.final", role: "user", text: "मुझे इंजीनियरिंग के बारे में बताइए" });
  hi.ws.serverClose(1006);
  assert.match(hi.of("error")[0].message, /टाइप/);

  const hl = await started();
  hl.ws.say({ type: "transcript.final", role: "user", text: "mujhe engineering ke baare mein batao kya hai" });
  hl.ws.serverClose(1006);
  assert.match(hl.of("error")[0].message, /type karein/);
  assert.ok(!/[\u0900-\u097f]/.test(hl.of("error")[0].message));

  const clean = await started();
  clean.ws.serverClose(1000);
  assert.equal(clean.of("error").length, 0);

  const told = await started();
  told.ws.say({ type: "error", code: "live_closed", message: "The voice connection ended." });
  told.ws.serverClose(1011);
  assert.equal(told.of("error").length, 1, "the server's own sentence was already shown; nothing is added");
});

test("W3-V1: the page language picks the sentence before the student has said anything", async () => {
  const s = await started({ document: fakeDoc("hi-IN") });
  s.ws.serverClose(1006);
  assert.match(s.of("error")[0].message, /टाइप/);
});

test("W3-V2: a spent monthly allowance is its own fallback (quota), not 'too many requests, wait 300 seconds'; the mic is released", async () => {
  FakeWS.all = [];
  const m = mic();
  const fb = [];
  const vc = V.create({ cfg: cfg(), fetch: async () => resp(429, { error: "voice_quota_exceeded" }, { "retry-after": "2000000" }), WebSocket: FakeWS, mediaDevices: m, audio: fakeAudio(), on: { fallback: (d) => fb.push(d) } });
  await vc.start();
  assert.deepEqual(fb, [{ reason: "quota" }]);
  assert.equal(m.stopped, 1);
  assert.equal(FakeWS.all.length, 0);
});

test("W3-V3: a tab hidden for two minutes ends the call and frees the mic; coming back in time keeps it; the student is told in plain words", async () => {
  const doc = fakeDoc("");
  const timers = fakeTimers();
  const m = mic();
  const s = await started({ document: doc, timers, mediaDevices: m });
  doc.setHidden(true);
  assert.equal(timers.items.length, 1);
  assert.equal(timers.items[0].ms, 120000);
  doc.setHidden(false);
  assert.equal(timers.items.length, 0, "back in time: the timer is cancelled");
  assert.equal(s.vc.state(), "listening");
  doc.setHidden(true);
  timers.fire();
  await new Promise((r) => setImmediate(r));
  assert.equal(s.vc.state(), "idle");
  assert.equal(m.stopped, 1);
  assert.deepEqual(s.ws.json().map((j) => j.type), ["start", "end"]);
  assert.equal(s.of("error")[0].code, "tab_hidden");
  assert.match(s.of("error")[0].message, /hidden/);
  assert.equal((doc.ls.visibilitychange || []).length, 0, "the listener is removed with the session");
});

test("W3-V4: interrupt() tells the server and drops audio already queued; a server 'interrupted' drops it too", async () => {
  const s = await started();
  s.ws.audio(48000);
  assert.equal(s.vc.interrupt(), true);
  assert.deepEqual(s.ws.json().map((j) => j.type), ["start", "interrupt"]);
  assert.equal(s.o.audio.flushed, 1);
  s.ws.say({ type: "interrupted" });
  assert.equal(s.o.audio.flushed, 2);
  await s.vc.stop();
  assert.equal(s.vc.interrupt(), false, "nothing to interrupt once the call is over");
});

test("W3-V5: the activity line follows the call: listening, thinking after the student's words, speaking while the counsellor talks, listening again at the turn end", async () => {
  const s = await started();
  assert.deepEqual(s.of("activity"), ["listening"]);
  s.ws.say({ type: "transcript.final", role: "user", text: "tell me about law courses please" });
  s.ws.audio();
  s.ws.audio();
  s.ws.say({ type: "state", state: "ok" });
  assert.deepEqual(s.of("activity"), ["listening", "thinking", "speaking", "listening"]);
  assert.deepEqual(s.of("state"), ["connecting", "listening"], "the state events themselves are unchanged");
});

test("W3-V6: a Hindi page names its language in the start message (English sends nothing extra); an event type this add-on does not know is ignored without an error", async () => {
  const hi = await started({ document: fakeDoc("hi-IN") });
  assert.deepEqual(hi.ws.json()[0], { type: "start", threadId: "anonymous", lang: "hi" });
  const en = await started();
  assert.deepEqual(en.ws.json()[0], { type: "start", threadId: "anonymous" });
  en.ws.say({ type: "some_future_event", eventId: "x.1" });
  assert.equal(en.of("error").length, 0);
  assert.equal(en.vc.state(), "listening");
});
