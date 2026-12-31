"use strict";
// VA18 (vc-admin-control, spec S7): the floater. Written first (TDD); runs against src/vc-widget.js via its CommonJS export.
// No jsdom: a small fake DOM (FakeEl) that supports exactly what the widget touches, plus a fake window (size, resize, open).
// Every test names the real scenario that reaches the code (a visitor drags the header, drags the corner, taps Voice, ...).
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

// ---- fake DOM ---------------------------------------------------------------------------------------------

class FakeEl {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.handlers = {};
    this.style = { _p: {}, setProperty(k, v) { this._p[k] = v; } };
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this._text = "";
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.captured = [];
    this.focused = 0;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    return c;
  }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow", this.ownerDocument); return this.shadowRoot; }
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener(t, fn) { this.handlers[t] = (this.handlers[t] || []).filter((f) => f !== fn); }
  focus() { this.focused += 1; this.ownerDocument.activeElement = this; }
  setPointerCapture(id) { this.captured.push(id); }
  releasePointerCapture() {}
  hasPointerCapture() { return true; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  getBoundingClientRect() {
    const s = this.style;
    const num = (v, d) => (typeof v === "string" && /px$/.test(v) ? parseFloat(v) : d);
    const w = num(s.width, 380), h = num(s.height, 540);
    const l = num(s.left, 1280 - 12 - w), t = num(s.top, 800 - 84 - h);
    return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
  }
  // dispatch: runs the handlers on this node and then on its ancestors (bubbling); target stays the origin.
  fire(type, init) {
    const ev = Object.assign({ type, target: this, button: 0, isPrimary: true, pointerId: 1, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, init || {});
    for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of (n.handlers[type] || []).slice()) fn(ev);
    return ev;
  }
  find(pred) {
    if (pred(this)) return this;
    for (const c of this.children) { const r = c.find ? c.find(pred) : null; if (r) return r; }
    return null;
  }
  findAll(pred, out) {
    out = out || [];
    if (pred(this)) out.push(this);
    for (const c of this.children) if (c.findAll) c.findAll(pred, out);
    return out;
  }
}

function makeDoc() {
  const calls = { cookieWrites: 0 };
  const doc = {
    calls,
    activeElement: null,
    readyState: "complete",
    createElement(tag) { return new FakeEl(tag, doc); },
    createElementNS(ns, tag) { const e = new FakeEl(tag, doc); e.ns = ns; return e; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [], parentNode: null }; },
  };
  Object.defineProperty(doc, "cookie", { configurable: true, get() { calls.cookieWrites += 1; return ""; }, set() { calls.cookieWrites += 1; } });
  doc.documentElement = new FakeEl("html", doc);
  doc.documentElement.lang = "en";
  doc.body = new FakeEl("body", doc);
  doc.documentElement.appendChild(doc.body);
  return doc;
}

function makeWin(w, h) {
  const win = {
    innerWidth: w, innerHeight: h, opened: [], handlers: {},
    addEventListener(t, fn) { (win.handlers[t] = win.handlers[t] || []).push(fn); },
    fire(t) { (win.handlers[t] || []).slice().forEach((fn) => fn({ type: t }));  },
    removeEventListener() {},
    open(url, name, features) { win.opened.push({ url, name, features }); return null; },
    resizeTo(nw, nh) { win.innerWidth = nw; win.innerHeight = nh; (win.handlers.resize || []).forEach((f) => f({ type: "resize" })); },
  };
  return win;
}

const byLabel = (root, label) => root.find((n) => n.attrs && n.attrs["aria-label"] === label);
const byClass = (root, cls) => root.find((n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0);
const resp = (status, body, headers) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => (headers || {})[String(k).toLowerCase()] ?? null }, json: async () => body });
const okReply = (message) => resp(200, { state: "ok", message, claims: [], sources: [] });

const KEY_CFG = (extra) => Object.assign({ ok: true, errors: [], mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https://vc.example.org/v1/public/chat/turns", title: "Career Counsellor", color: "#1f5fbf", voice: false, site: "acme" }, extra || {});

function setup(cfgOver, opts) {
  opts = opts || {};
  const doc = makeDoc();
  if (opts.pageLang) doc.documentElement.lang = opts.pageLang;
  const win = makeWin(opts.vw || 1280, opts.vh || 800);
  if (opts.observer) win.MutationObserver=opts.observer;
  if (opts.sessionStorage) win.sessionStorage = opts.sessionStorage; // D-177: set before the mount, as a real tab's is
  if (opts.origin) win.location = { origin: opts.origin }; // 1 Dec: the host page origin (page buttons, same-site pop-out)
  if (opts.location) win.location = opts.location; // 5 Dec: a full fake location (origin, pathname, assign) for the site search
  if (opts.history) win.history = opts.history;
  if (opts.dress) opts.dress(doc, win); // 22 Dec: the page around the chat, in place before the chat starts
  const fetchImpl = opts.fetch || (async () => okReply("Hello from VC."));
  const h = W.mount(KEY_CFG(cfgOver), doc, fetchImpl, { win: win, now: opts.now, profilePollMs: opts.profilePollMs, listRetryMs: opts.listRetryMs, noAnswerMs: opts.noAnswerMs, freshMs: opts.freshMs === undefined ? 0 : opts.freshMs, nudgeMs: opts.nudgeMs || [0, 0], sideMs: opts.sideMs });
  const shadow = h.host.shadowRoot;
  const q = {
    h, doc, win, shadow,
    panel: byClass(shadow, "panel"),
    head: byClass(shadow, "head"),
    log: byClass(shadow, "log"),
    input: shadow.find((n) => n.tagName === "TEXTAREA"),
    bubble: byClass(shadow, "bubble"),
  };
  q.close = byLabel(shadow, "Close chat");
  return q;
}

async function sendText(q, text) {
  q.input.value = text;
  q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 5));
}
const px = (v) => parseFloat(v);

test("t057 run8 voice: partial transcripts are delta chunks, so the live line grows instead of showing only the newest chunk", async () => {
  const V = require("../src/voice.js");
  const q = setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" });
  q.h.open();
  let socket;
  class Socket { constructor() { socket = this; this.readyState = 0; } send() {} close() { this.readyState = 3; } }
  const deps = {
    fetch: async () => resp(201, { token: "token.signature", wsUrl: "wss://vc.example.org/stream", expiresAt: "2030-01-01T00:00:00Z", threadId: "owned-thread" }),
    WebSocket: Socket,
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    audio: { capture() { return () => {}; }, close() {} },
  };
  assert.equal(q.h.attachVoice(V, deps), true);
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((resolve) => setImmediate(resolve));
  socket.readyState = 1; socket.onopen();
  const say = (m) => socket.onmessage({ data: JSON.stringify(m) });
  say({ type: "transcript.partial", eventId: "p1", role: "user", text: "Which" });
  say({ type: "transcript.partial", eventId: "p2", role: "user", text: "course suits me?" });
  assert.match(q.log.textContent, /Which course suits me\?/);
  say({ type: "transcript.final", eventId: "p3", role: "user", text: "Which course suits me?" });
  say({ type: "transcript.partial", eventId: "p4", role: "assistant", text: "Computer" });
  say({ type: "transcript.partial", eventId: "p5", role: "assistant", text: "Science is" });
  say({ type: "transcript.partial", eventId: "p6", role: "assistant", text: "a strong option." });
  assert.match(q.log.textContent, /Computer Science is a strong option\./, "the live reply shows every chunk so far");
  say({ type: "transcript.final", eventId: "p7", role: "assistant", text: "Computer Science is a strong option." });
  assert.equal(q.log.textContent.split("Computer Science is a strong option.").length - 1, 1, "the final line replaces the live line, never duplicates it");
  say({ type: "transcript.partial", eventId: "p8", role: "assistant", text: "Next" });
  assert.equal(q.log.textContent.split("Computer Science").length - 1, 1, "a new turn starts a fresh line, not appended to the last one");
  assert.match(q.log.textContent, /Next/);
});

test("Q5: proxy Chat/Voice/Chat retains typed and voice history, releases the mic and makes fallback text usable", async () => {
  const V = require("../src/voice.js");
  const q = setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" });
  q.h.open();
  await sendText(q, "Keep this typed message");
  q.input.value = "Keep this unsent draft";
  const before = q.log.textContent;
  let socket, stopped = 0, capturedStopped = 0;
  class Socket {
    constructor() { socket = this; this.readyState = 0; }
    send() {}
    close() { this.readyState = 3; }
  }
  const deps = {
    fetch: async () => resp(201, { token: "token.signature", wsUrl: "wss://vc.example.org/stream", expiresAt: "2030-01-01T00:00:00Z", threadId: "owned-thread" }),
    WebSocket: Socket,
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) },
    audio: { capture() { return () => { capturedStopped++; }; }, close() {} },
  };
  assert.equal(q.h.attachVoice(V, deps), true);
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((resolve) => setImmediate(resolve));
  socket.readyState = 1; socket.onopen();
  socket.onmessage({ data: JSON.stringify({ type: "transcript.final", role: "assistant", text: "Keep this voice answer" }) });
  q.h.setMode("chat");
  assert.equal(stopped, 1);
  assert.equal(capturedStopped, 1);
  assert.ok(q.log.textContent.includes(before));
  assert.match(q.log.textContent, /Keep this voice answer/);
  assert.equal(q.input.value, "Keep this unsent draft");
  q.h.setMode("voice");
  deps.mediaDevices.getUserMedia = async () => { throw { name: "NotAllowedError" }; };
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(q.h.mode(), "chat", "permission fallback restores text controls");
  assert.match(q.log.textContent, /Microphone access is blocked/);
  assert.match(q.log.textContent, /Keep this voice answer/);
  assert.equal(q.input.value, "Keep this unsent draft");
});

// ---- version ----------------------------------------------------------------------------------------------

test("VA18: VERSION is 1.3.0 (T-073 theme, page layout, picture) and the hosted name keeps major 1", () => {
  assert.equal(W.VERSION, "1.3.0");
  assert.equal(require("../package.json").version, "1.3.0");
  assert.equal(W.VERSION.split(".")[0], "1");
});

// ---- drag: pure clamp -------------------------------------------------------------------------------------

test("VA18 drag clamp: a rectangle dragged past any edge is pulled back inside the viewport", () => {
  const vw = 1280, vh = 800;
  const r = (left, top) => W.clampRect({ left, top, width: 380, height: 540 }, vw, vh);
  assert.deepEqual(r(-500, -500), { left: 0, top: 0, width: 380, height: 540 });
  assert.deepEqual(r(5000, 5000), { left: 900, top: 260, width: 380, height: 540 });
  assert.deepEqual(r(100, 100), { left: 100, top: 100, width: 380, height: 540 });
});

test("VA18 clampRect: a window shrink pulls the size and the position inside; the size floor is 300 x 380", () => {
  const small = W.clampRect({ left: 900, top: 260, width: 380, height: 540 }, 400, 500);
  assert.equal(small.width, 380); assert.equal(small.height, 500);
  assert.equal(small.left, 20); assert.equal(small.top, 0);
  const floor = W.clampRect({ left: 0, top: 0, width: 100, height: 100 }, 1280, 800);
  assert.equal(floor.width, 300); assert.equal(floor.height, 380);
  // a viewport narrower than the floor wins over the floor, so nothing overflows
  const tiny = W.clampRect({ left: 0, top: 0, width: 380, height: 540 }, 280, 640);
  assert.equal(tiny.width, 280);
  assert.equal(W.MIN_W, 300); assert.equal(W.MIN_H, 380);
});

// ---- drag: through the header -----------------------------------------------------------------------------

test("VA18 drag: a visitor drags the header with the pointer; the panel follows and stops at the viewport edges", () => {
  const q = setup();
  q.h.open();
  q.head.fire("pointerdown", { clientX: 900, clientY: 200, pointerId: 7 });
  assert.deepEqual(q.head.captured, [7], "the header captures the pointer so a fast drag is not lost");
  q.head.fire("pointermove", { clientX: 800, clientY: 250, pointerId: 7 });
  const rect0 = q.panel.getBoundingClientRect();
  assert.equal(px(q.panel.style.left), 888 - 100, "moved 100 px left from the default left of 888");
  assert.equal(px(q.panel.style.top), 176 + 50);
  assert.equal(rect0.width, 380);
  q.head.fire("pointermove", { clientX: -9000, clientY: -9000, pointerId: 7 });
  assert.equal(px(q.panel.style.left), 0);
  assert.equal(px(q.panel.style.top), 0);
  q.head.fire("pointermove", { clientX: 99999, clientY: 99999, pointerId: 7 });
  assert.equal(px(q.panel.style.left), 1280 - 380);
  assert.equal(px(q.panel.style.top), 800 - 540);
  q.head.fire("pointerup", { pointerId: 7 });
  q.head.fire("pointermove", { clientX: 0, clientY: 0, pointerId: 7 });
  assert.equal(px(q.panel.style.left), 1280 - 380, "after pointerup a move does nothing");
});

test("VA18 drag: pressing a header button (close, toggle, pop-out) never starts a drag", () => {
  const q = setup();
  q.h.open();
  q.close.fire("pointerdown", { clientX: 900, clientY: 200 });
  q.head.fire("pointermove", { clientX: 100, clientY: 100 });
  assert.equal(q.panel.style.left, undefined, "no explicit position was ever set");
});

test("VA18 drag after a window resize: the panel is pulled back inside when the browser window shrinks", () => {
  const q = setup();
  q.h.open();
  q.head.fire("pointerdown", { clientX: 900, clientY: 200 });
  q.head.fire("pointermove", { clientX: 99999, clientY: 99999 });
  q.head.fire("pointerup", {});
  assert.equal(px(q.panel.style.left), 900);
  q.win.resizeTo(600, 500);
  const r = { left: px(q.panel.style.left), top: px(q.panel.style.top), w: px(q.panel.style.width), h: px(q.panel.style.height) };
  assert.ok(r.left >= 0 && r.left + r.w <= 600, "inside horizontally: " + JSON.stringify(r));
  assert.ok(r.top >= 0 && r.top + r.h <= 500, "inside vertically: " + JSON.stringify(r));
});

test("VA18 drag before any drag: a window resize leaves the default CSS placement alone", () => {
  const q = setup();
  q.h.open();
  q.win.resizeTo(500, 600);
  assert.equal(q.panel.style.left, undefined);
});

test("VA18 drag with a page scrollbar: the clamp uses the layout viewport (clientWidth), so the panel never slides under the scrollbar", () => {
  const q = setup();
  q.doc.documentElement.clientWidth = 1265; // 15 px scrollbar
  q.doc.documentElement.clientHeight = 785;
  q.h.open();
  q.head.fire("pointerdown", { clientX: 900, clientY: 200 });
  q.head.fire("pointermove", { clientX: 99999, clientY: 99999 });
  assert.equal(px(q.panel.style.left), 1265 - 380);
  assert.equal(px(q.panel.style.top), 785 - 540);
});

test("VA18 drag release lost: a pointermove that reports no button down ends the drag instead of dragging on", () => {
  const q = setup();
  q.h.open();
  q.head.fire("pointerdown", { clientX: 900, clientY: 200 });
  q.head.fire("pointermove", { clientX: 800, clientY: 200, buttons: 1 });
  const moved = px(q.panel.style.left);
  q.head.fire("pointermove", { clientX: 300, clientY: 200, buttons: 0 });
  assert.equal(px(q.panel.style.left), moved, "released outside the window: the panel stays where the last real move put it");
});

// ---- resize -----------------------------------------------------------------------------------------------

test("VA18 resize: dragging the corner changes the size, never below 300 x 380, never past the viewport", () => {
  const q = setup();
  q.h.open();
  const grip = byClass(q.shadow, "grip");
  assert.ok(grip, "a resize handle exists");
  assert.equal(grip.getAttribute("aria-hidden"), "true", "a pointer-only affordance is hidden from assistive tech");
  grip.fire("pointerdown", { clientX: 1268, clientY: 716, pointerId: 3 });
  assert.deepEqual(grip.captured, [3]);
  grip.fire("pointermove", { clientX: 1168, clientY: 666, pointerId: 3 });
  assert.equal(px(q.panel.style.width), 300, "380 - 100 = 280 is below the floor, so 300");
  assert.equal(px(q.panel.style.height), 490);
  grip.fire("pointermove", { clientX: 0, clientY: 0, pointerId: 3 });
  assert.equal(px(q.panel.style.width), 300);
  assert.equal(px(q.panel.style.height), 380);
  grip.fire("pointermove", { clientX: 99999, clientY: 99999, pointerId: 3 });
  assert.equal(px(q.panel.style.width), 1280 - px(q.panel.style.left), "stops at the right edge of the viewport");
  assert.equal(px(q.panel.style.height), 800 - px(q.panel.style.top), "stops at the bottom edge");
  grip.fire("pointerup", { pointerId: 3 });
});

test("t057 run7 resize: the top-left grip grows the panel up and left with its bottom-right corner fixed, within the viewport and the floor", () => {
  const q = setup();
  q.h.open();
  const tl = byClass(q.shadow, "grip-tl");
  assert.ok(tl, "a top-left resize handle exists (the panel sits bottom-right, so that is the side with room to grow)");
  assert.equal(tl.getAttribute("aria-hidden"), "true");
  tl.fire("pointerdown", { clientX: 888, clientY: 176, pointerId: 4 }); // default rect: left 888, top 176, 380 x 540
  tl.fire("pointermove", { clientX: 588, clientY: 26, pointerId: 4 });
  assert.deepEqual([px(q.panel.style.left), px(q.panel.style.top), px(q.panel.style.width), px(q.panel.style.height)], [588, 26, 680, 690]);
  tl.fire("pointermove", { clientX: -9999, clientY: -9999, pointerId: 4 });
  assert.deepEqual([px(q.panel.style.left), px(q.panel.style.top), px(q.panel.style.width), px(q.panel.style.height)], [0, 0, 1268, 716], "stops at the top-left edge");
  tl.fire("pointermove", { clientX: 9999, clientY: 9999, pointerId: 4 });
  assert.deepEqual([px(q.panel.style.left), px(q.panel.style.top), px(q.panel.style.width), px(q.panel.style.height)], [968, 336, 300, 380], "never below 300 x 380, bottom-right still fixed");
  tl.fire("pointerup", { pointerId: 4 });
});

test("VA18 resize at phone width: at 360 x 640 the panel cannot be dragged or grown past the viewport", () => {
  const q = setup({}, { vw: 360, vh: 640 });
  q.h.open();
  const grip = byClass(q.shadow, "grip");
  grip.fire("pointerdown", { clientX: 340, clientY: 600 });
  grip.fire("pointermove", { clientX: 9999, clientY: 9999 });
  assert.ok(px(q.panel.style.left) + px(q.panel.style.width) <= 360);
  assert.ok(px(q.panel.style.top) + px(q.panel.style.height) <= 640);
  assert.ok(px(q.panel.style.width) >= 300);
});

// ---- toggle + shared history ------------------------------------------------------------------------------

test("VA18 toggle: with voice available the header shows Chat | Voice and Chat is selected", () => {
  const q = setup({ voice: true });
  const chat = byLabel(q.shadow, "Chat mode"), voice = byLabel(q.shadow, "Voice mode");
  assert.ok(chat && voice);
  assert.equal(chat.getAttribute("aria-pressed"), "true");
  assert.equal(voice.getAttribute("aria-pressed"), "false");
  assert.equal(chat.hidden, false); assert.equal(voice.hidden, false);
  assert.equal(q.h.mode(), "chat");
});

test("VA18 toggle: Voice is hidden without opt-in, key or explicit proxy mint path", () => {
  const cases = [
    KEY_CFG({ voice: false }),
    KEY_CFG({ voice: true, mode: "proxy", key: "" }),
    KEY_CFG({ voice: true, key: "" }),
  ];
  for (const c of cases) {
    assert.equal(W.voiceAvailable(c), false);
    const q = setup(c);
    const group = byClass(q.shadow, "modes");
    assert.equal(group.hidden, true, JSON.stringify({ mode: c.mode, voice: c.voice }));
    assert.equal(q.h.mode(), "chat");
    q.h.setMode("voice");
    assert.equal(q.h.mode(), "chat", "a hidden Voice mode cannot be reached by script either");
  }
});

test("VA18 shared history: a message sent in Chat is still there after Voice and back; one history, not copies", async () => {
  const q = setup({ voice: true });
  q.h.open();
  await sendText(q, "which course suits me?");
  const before = q.log.textContent;
  assert.match(before, /which course suits me\?/);
  assert.match(before, /Hello from VC\./);
  byLabel(q.shadow, "Voice mode").fire("click");
  assert.equal(q.h.mode(), "voice");
  assert.equal(q.panel.getAttribute("data-mode"), "voice");
  assert.equal(byLabel(q.shadow, "Voice mode").getAttribute("aria-pressed"), "true");
  assert.equal(q.log.textContent, before, "the log is untouched by the mode change");
  byLabel(q.shadow, "Chat mode").fire("click");
  assert.equal(q.h.mode(), "chat");
  assert.equal(q.panel.getAttribute("data-mode"), "chat");
  assert.equal(q.log.textContent, before);
  const hist = q.h.history();
  assert.deepEqual(hist.map((m) => m.text), [hist[0].text, "which course suits me?", "Hello from VC."], "greeting, question, reply - once each");
  assert.equal(hist.filter((m) => m.text === "which course suits me?").length, 1);
});

test("VA18 toggle by keyboard: the mode buttons are real buttons (Enter/Space activate them) and sit in the header before pop-out and close", () => {
  const q = setup({ voice: true });
  const buttons = q.head.findAll((n) => n.tagName === "BUTTON").map((b) => b.attrs["aria-label"]);
  assert.deepEqual(buttons, ["Chat mode", "Voice mode", "Open in a new window", "Close chat"]);
  for (const b of q.head.findAll((n) => n.tagName === "BUTTON")) assert.equal(b.type, "button");
});

test("VA18 voice mode: switching back to Chat ends a running voice call (the mic is released)", () => {
  const q = setup({ voice: true });
  q.h.open();
  const calls = [];
  const state = { s: "idle" };
  const lib = { create() { return { state: () => state.s, start() { calls.push("start"); state.s = "listening"; }, stop() { calls.push("stop"); state.s = "idle"; } }; } };
  assert.equal(q.h.attachVoice(lib), true);
  byLabel(q.shadow, "Voice mode").fire("click");
  const mic = byClass(q.shadow, "mic");
  mic.fire("click");
  assert.deepEqual(calls, ["start"]);
  byLabel(q.shadow, "Chat mode").fire("click");
  assert.deepEqual(calls, ["start", "stop"]);
});

test("VA18 voice add-on fails to load: the Voice toggle disappears again and Chat stays", () => {
  const q = setup({ voice: true });
  byLabel(q.shadow, "Voice mode").fire("click");
  assert.equal(q.h.mode(), "voice");
  q.h.voiceFailed();
  assert.equal(byClass(q.shadow, "modes").hidden, true);
  assert.equal(q.h.mode(), "chat");
});

// ---- pop-out ----------------------------------------------------------------------------------------------

// 1 Dec live (Umesh): the VC API serves no /vc-popout page, so a pop-out to the API origin opened {"error":"not_found"}. Key mode: no pop-out.
test("1 Dec pop-out URL: key mode (API origin) has no pop-out; a relative host proxy keeps it, with no key and no token in it", () => {
  assert.equal(W.popoutUrl(KEY_CFG(), "https://partner.example"), null);
  const u = W.popoutUrl(KEY_CFG({ mode: "proxy", key: "", turnUrl: "/api/vc" }), "https://partner.example");
  assert.equal(u, "https://partner.example/vc-popout?site=acme");
  assert.equal(/vck_|token|bearer|key=/i.test(u), false);
});

test("VA18 pop-out URL: proxy mode uses the host page origin for a relative proxy and the proxy's origin for an absolute one", () => {
  const rel = KEY_CFG({ mode: "proxy", key: "", turnUrl: "/api/vc" });
  assert.equal(W.popoutUrl(rel, "https://pathlynks.example"), "https://pathlynks.example/vc-popout?site=acme");
  const abs = KEY_CFG({ mode: "proxy", key: "", turnUrl: "https://api.pathlynks.example/api/vc" });
  assert.equal(W.popoutUrl(abs, "https://pathlynks.example"), null, "1 Dec: an absolute address is another origin, which serves no pop-out page");
});

test("VA18 pop-out URL: no site id, an unsafe site id, or no usable origin means no pop-out (null)", () => {
  assert.equal(W.popoutUrl(KEY_CFG({ site: "" }), "https://p.example"), null);
  for (const bad of ["a b", "x&key=1", "../x", "A", "a", "x".repeat(40), "a/b", "a?b"]) assert.equal(W.popoutUrl(KEY_CFG({ site: bad }), "https://p.example"), null, bad);
  assert.equal(W.popoutUrl(KEY_CFG({ mode: "proxy", key: "", turnUrl: "/api/vc" }), ""), null, "relative proxy and no page origin");
  assert.equal(W.popoutUrl(KEY_CFG({ mode: "proxy", key: "", turnUrl: "/api/vc" }), "null"), null, "an opaque origin is not usable");
});

test("1 Dec pop-out: in key mode the header shows no pop-out button and a click opens nothing (it led to a not_found page)", async () => {
  const q = setup();
  q.h.open();
  await sendText(q, "secret question about marks");
  const pop = byLabel(q.shadow, "Open in a new window");
  assert.equal(pop.hidden, true);
  pop.fire("click");
  assert.equal(q.win.opened.length, 0);
});

test("VA18 pop-out: no site id configured means the pop-out button is not shown", () => {
  const q = setup({ site: "" });
  assert.equal(byLabel(q.shadow, "Open in a new window").hidden, true);
});

test("VA18 config: data-vc-site sets cfg.site; without it the partner id inside a vck_pub_ key is the site id (never the key itself)", () => {
  const src = "https://vc.example.org/widget/vc-widget.v1.js";
  assert.equal(W.parseConfig({ vcKey: "vck_pub_acme-co_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", vcSite: "partner-x" }, src).site, "partner-x");
  assert.equal(W.parseConfig({ vcKey: "vck_pub_acme-co_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }, src).site, "acme-co");
  assert.equal(W.parseConfig({ vcKey: "vck_demo_key" }, src).site, "");
  assert.equal(W.parseConfig({ vcProxy: "/api/vc" }, src).site, "");
  assert.equal(W.parseConfig({ vcKey: "k", vcSite: "BAD SITE" }, src).site, "", "an invalid site id is dropped");
});

// ---- storage spy ------------------------------------------------------------------------------------------

test("VA18 no storage: drag, resize, toggle, pop-out and a chat turn make zero localStorage / sessionStorage / indexedDB / cookie calls", async () => {
  const calls = [];
  const spy = (name) => new Proxy({}, { get(_t, p) { calls.push(name + "." + String(p)); return () => null; }, set(_t, p) { calls.push(name + "." + String(p) + "="); return true; } });
  const saved = {};
  for (const n of ["localStorage", "sessionStorage", "indexedDB"]) {
    saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    Object.defineProperty(globalThis, n, { configurable: true, get() { calls.push(n); return spy(n); } });
  }
  try {
    const q = setup({ voice: true });
    q.h.open();
    await sendText(q, "hello");
    q.head.fire("pointerdown", { clientX: 900, clientY: 200 });
    q.head.fire("pointermove", { clientX: 700, clientY: 300 });
    q.head.fire("pointerup", {});
    const grip = byClass(q.shadow, "grip");
    grip.fire("pointerdown", { clientX: 0, clientY: 0 });
    grip.fire("pointermove", { clientX: 50, clientY: 50 });
    grip.fire("pointerup", {});
    byLabel(q.shadow, "Voice mode").fire("click");
    byLabel(q.shadow, "Chat mode").fire("click");
    byLabel(q.shadow, "Open in a new window").fire("click");
    q.win.resizeTo(700, 600);
    q.close.fire("click");
    assert.deepEqual(calls, [], "storage APIs touched: " + calls.join(", "));
    assert.equal(q.doc.calls.cookieWrites, 0, "document.cookie touched");
  } finally {
    for (const n of Object.keys(saved)) { if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n]; }
  }
});

// ---- existing behaviour still intact (characterisation at mount level) ------------------------------------

test("VA18 unchanged: key mode sends X-VC-Key, proxy mode sends no key, and the footer carries 14416 / 112", async () => {
  const seen = [];
  const f = async (url, init) => { seen.push({ url, init }); return okReply("ok"); };
  const q = setup({}, { fetch: f });
  q.h.open();
  await sendText(q, "hi");
  assert.equal(seen[0].init.headers["X-VC-Key"], "vck_pub_acme_SECRETSECRETSECRET");
  assert.equal(seen[0].init.credentials, "omit");
  assert.match(byClass(q.shadow, "foot").textContent, /14416.*112/);
  const p = setup({ mode: "proxy", key: "", turnUrl: "/api/vc" }, { fetch: f });
  p.h.open();
  await sendText(p, "hi");
  assert.equal(seen[1].init.headers["X-VC-Key"], undefined);
  assert.equal(seen[1].init.credentials, "same-origin");
});

test("VA18 unchanged: an escalated reply is the crisis block with the helpline", async () => {
  const q = setup({}, { fetch: async () => resp(200, { state: "escalated", message: "You are not alone.", claims: [], sources: [] }) });
  q.h.open();
  await sendText(q, "crisis");
  const c = byClass(q.shadow, "crisis");
  assert.ok(c);
  assert.match(c.textContent, /Tele-MANAS 14416/);
  assert.match(c.textContent, /112/);
});

test("VA18 unchanged: 401 shows 'Chat unavailable' and disables the box; 429 shows the Retry-After countdown", async () => {
  const q = setup({}, { fetch: async () => resp(401, { error: "unauthorized" }) });
  q.h.open();
  await sendText(q, "hi");
  assert.match(q.log.textContent, /Chat unavailable right now/);
  assert.equal(q.input.disabled, true);

  const timers = [];
  const si = globalThis.setInterval, ci = globalThis.clearInterval;
  globalThis.setInterval = (fn) => { timers.push(fn); return timers.length; };
  globalThis.clearInterval = () => {};
  try {
    const r = setup({}, { fetch: async () => resp(429, {}, { "retry-after": "17" }) });
    r.h.open();
    await sendText(r, "slow down");
    // 24 Dec: the first busy answer is waited out and the message goes once more by itself; the visitor's words are not put back in the box.
    assert.doesNotMatch(r.log.textContent, /too fast/);
    assert.match(byClass(r.shadow, "status").textContent, /Many messages in a short time\. Your message is saved here and goes by itself in 17 s\./);
    assert.equal(r.input.value, "");
    r.input.value = "typed meanwhile";
    const run = timers.at(-1);
    for (let i = 0; i < 17; i++) run();
    await tick(); await tick();
    // still busy: the old notice, the countdown, and no second bubble
    assert.match(r.log.textContent, /wait 17 seconds/);
    assert.match(byClass(r.shadow, "status").textContent, /Many messages in a short time\. Please wait 17 s before sending again\./);
    assert.equal(r.input.value, "typed meanwhile", "a draft typed meanwhile stays");
    assert.equal(r.log.textContent.split("slow down").length - 1, 1, "one bubble only");
    // a long wait is not waited out: the message is given back at once
    const l = setup({}, { fetch: async () => resp(429, {}, { "retry-after": "90" }) });
    l.h.open();
    await sendText(l, "slow down");
    assert.match(l.log.textContent, /wait 90 seconds/);
    assert.equal(l.input.value, "slow down", "the message is given back");
  } finally { globalThis.setInterval = si; globalThis.clearInterval = ci; }
});

// 30 Dec (w19, T-04): the wait line says why and what happens to the text, in English and Hindi, and stays short enough for two lines on a 360 px phone.
test("w19 T-04: the message-limit wait says why, keeps the text, and is Hindi on a Hindi page; both lines are short", async () => {
  const si = globalThis.setInterval, ci = globalThis.clearInterval;
  globalThis.setInterval = () => 1; globalThis.clearInterval = () => {};
  try {
    for (const [pageLang, want, again] of [["en", /^Many messages in a short time\. Your message is saved here and goes by itself in 12 s\.$/, /^Many messages in a short time\. Please wait 12 s before sending again\.$/], ["hi", /^थोड़े समय में बहुत संदेश आ गए। आपका संदेश यहीं सेव है और 12 सेकंड में अपने आप चला जाएगा।$/, /^थोड़े समय में बहुत संदेश आ गए। कृपया 12 सेकंड रुककर फिर भेजिए।$/]]) {
      const r = setup({}, { pageLang, fetch: async () => resp(429, {}, { "retry-after": "12" }) });
      r.h.open();
      await sendText(r, pageLang === "hi" ? "मुझे कोर्स बताइए" : "slow down");
      const line = byClass(r.shadow, "status").textContent;
      assert.match(line, want);
      assert.ok(line.length <= 100, "two lines at most on a 360 px phone: " + line.length);
      assert.ok(again.source.length > 0);
    }
  } finally { globalThis.setInterval = si; globalThis.clearInterval = ci; }
});

test("T-077 guest composer follows accepted questions and keeps neutral turns in the same language", async () => {
  const q = setup({}, {fetch: async () => okReply("An English reply")});
  const send = byClass(q.shadow, "send");
  assert.equal(q.input.placeholder, "Type your question");
  assert.equal(send.textContent, "Send");
  for (const text of ["१२३।", "क".repeat(4001)]) {
    await sendText(q, text);
    assert.equal(send.textContent, "Send");
  }
  for (const text of ["MBA कहाँ करूँ?", "१२३।", "42?", "🙂"]) {
    await sendText(q, text);
    assert.equal(q.input.placeholder, "अपना सवाल लिखें");
    assert.equal(q.input.getAttribute("aria-label"), "आपका संदेश");
    assert.equal(send.textContent, "भेजें");
    assert.equal(send.getAttribute("lang"), "hi");
    assert.equal(q.input.getAttribute("lang"), "hi");
  }
  const other = setup();
  assert.equal(byClass(other.shadow, "send").textContent, "Send");
  other.h.destroy();
  await sendText(q, "How much?");
  assert.equal(q.input.getAttribute("aria-label"), "Your message");
  assert.equal(q.input.placeholder, "Type your question");
  assert.equal(send.textContent, "Send");
  assert.equal(q.input.getAttribute("lang"), "en");
  assert.equal(send.getAttribute("lang"), "en");
  q.h.destroy();
});

test("T-077 guest answer controls follow each question on both sites without translating cited titles", async () => {
  for (const origin of [PL_ORIGIN, VD_ORIGIN]) {
    const body = {
      state:"ok", message:"Original answer", signInSuggested:true,
      claims:[{text:"Reported claim", status:"unverified", sourceIds:["s"]}],
      sources:[{id:"s", kind:"web", title:"Course guide", url:"https://example.org/guide"}]
    };
    const q = setup({signInUrl:"/signin?next=home"}, {origin,fetch:async()=>resp(200,body)});
    q.h.open();
    for (const question of ["MBA की जानकारी दें", "42?", "How much?"]) await sendText(q,question);
    const cards = q.log.findAll(hasClass("bot")).filter(card=>card.textContent.includes("Original answer"));
    assert.equal(cards.length,3);
    for (const [i,card] of cards.entries()) {
      const hi = i < 2;
      const src = byClass(card,"src"), flag = byClass(card,"flag"), signin = byClass(card,"signin");
      assert.equal(src.tagName,"DETAILS");
      assert.ok(!src.open && !("open" in (src.attrs || {})));
      assert.equal(src.children[0].tagName,"SUMMARY");
      assert.equal(src.children[0].textContent,hi?"स्रोत (1)":"Sources (1)");
      assert.equal(flag.textContent,hi?"पुष्टि नहीं हुई":"Not verified");
      assert.equal(signin.textContent,hi?"साइन इन करें":"Sign in");
      for (const label of [src.children[0],flag,signin]) assert.equal(label.getAttribute("lang"),hi?"hi":"en");
      assert.equal(signin.href,"/signin?next=home");
      assert.equal(byClass(src,"chip").textContent,"Course guide");
      assert.equal(byClass(src,"chip").href,body.sources[0].url);
      assert.match(card.textContent,/Original answer/);
    }
    q.h.destroy();
  }
});

test("T-077 guest answer controls preserve disclosure, invitation guards and crisis behavior in Hindi",async()=>{
  for (const cfg of [{signInUrl:"/signin"},{},{signInUrl:"/signin",signinInvite:false}]) {
    const bodies=[
      {state:"no_sourced_answer",message:"Advice",answerBasis:"model_knowledge"},
      {state:"no_sourced_answer",message:""},
      {state:"sign_in_required",message:""},
      {state:"escalated",message:"Help",signInSuggested:true,answerBasis:"model_knowledge"}
    ];
    const q = setup(cfg,{pageLang:"hi-IN",fetch:async()=>resp(200,{sources:[],claims:[],...bodies.shift()})});
    q.h.open();
    for (const question of ["42?","स्रोत?","मेरी सूची","मदद"]) await sendText(q,question);
    const basis=byClass(q.log,"basis");
    assert.equal(basis.children[0].textContent,"सामान्य जानकारी पर आधारित (कृपया जाँच लें)"); // 28 Dec: nothing to count, so the label says what the answer rests on
    assert.equal(basis.children[0].getAttribute("lang"),"hi");
    assert.equal(byClass(basis,"basisnote").textContent,"यह जवाब मेरी अपनी जानकारी पर आधारित है। मुझे कोई प्रासंगिक स्रोत नहीं मिला।");
    assert.equal(byClass(basis,"basisnote").getAttribute("lang"),"hi");
    assert.equal(q.log.findAll(hasClass("basis")).length,1);
    assert.match(q.log.textContent,/मुझे इस सवाल का जवाब किसी स्रोत में नहीं मिला/);
    assert.match(q.log.textContent,/आगे बढ़ने के लिए साइन इन करें/);
    const buttons=q.log.findAll(hasClass("signin"));
    assert.equal(buttons.length,cfg.signInUrl && cfg.signinInvite!==false ? 1 : 0);
    if (buttons.length) assert.equal(buttons[0].textContent,"साइन इन करें");
    const crisis=byClass(q.log,"crisis");
    assert.match(crisis.textContent,/14416/);
    assert.equal(byClass(crisis,"signin"),null);
    q.h.destroy();
  }
});

test("T-077 guest composer starts in the page language; a signed-in student on a Hindi page gets the Hindi controls and Retry", async () => {
  const q = setup({}, {pageLang:"hi-IN"});
  assert.equal(q.input.getAttribute("aria-label"), "आपका संदेश");
  assert.equal(byClass(q.shadow, "send").textContent, "भेजें");
  q.h.destroy();
  const f = authFetch(url => url.endsWith("/turns") ? resp(503,{}) : null);
  const a = setup(AUTH_CFG(), {pageLang:"hi-IN",fetch:f});
  await a.h.ready;
  await sendText(a, "मेरा सवाल");
  // 28 Dec (T-048, brief "hindi"): a signed-in student on a Hindi page, writing Hindi, now gets Hindi controls too, Retry included.
  assert.equal(a.input.getAttribute("aria-label"), "आपका संदेश");
  assert.equal(byClass(a.shadow, "send").textContent, "दोबारा भेजें");
  a.h.destroy();
});

test("VA18 unchanged: Esc closes the panel, focus returns to the bubble, and the roles/labels are kept", () => {
  const q = setup();
  q.h.open();
  assert.equal(q.panel.hidden, false);
  assert.equal(q.panel.getAttribute("role"), "dialog");
  assert.equal(q.panel.getAttribute("aria-label"), "Career Counsellor");
  assert.equal(q.log.getAttribute("role"), "log");
  assert.equal(q.input.getAttribute("aria-label"), "Your message");
  assert.equal(q.bubble.getAttribute("aria-expanded"), "true");
  q.shadow.fire("keydown", { key: "Escape" });
  assert.equal(q.panel.hidden, true);
  assert.equal(q.bubble.getAttribute("aria-expanded"), "false");
  assert.equal(q.doc.activeElement, q.bubble);
});

test("VA18 unchanged: the mic attaches only when voice is available and sits in the form before Send", () => {
  const lib = { create() { return { state: () => "idle", start() {}, stop() {} }; } };
  const on = setup({ voice: true });
  assert.equal(on.h.attachVoice(lib), true);
  assert.ok(byClass(on.shadow, "mic"));
  const off = setup({ voice: false });
  assert.equal(off.h.attachVoice(lib), false);
  assert.equal(byClass(off.shadow, "mic"), null);
});

test("VA18 phone width: the default placement (before any drag) is CSS-fit to the viewport at 360 px", () => {
  const raw = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  assert.match(raw, /@media \(max-width:480px\)\{\.panel\{left:8px;right:8px;width:auto/, "the 480 px rule that fits 360 px is kept");
  assert.match(raw, /max-width:calc\(100vw/, "the panel is also capped to the viewport width");
});

// S12: authenticated host transport uses only server-owned sessions and exact displayed memory.
const AUTH_BASE = '/api/v1/student/ai-counsellor/vc';
const AUTH_CFG = (extra) => ({ mode: 'proxy', key: '', turnUrl: AUTH_BASE + '/threads', authenticated: {basePath: AUTH_BASE}, ...extra });
const threadList = {threads:[{threadId:'owned-1',createdAt:'2026-10-27T10:00:00Z',lastActivityAt:'2026-10-27T10:00:00Z'}]};
const pendingProfile = (version=2) => ({memory:{items:[{factId:'fact-1',key:'preferred_country',value:'India',status:'confirmed',source:'chat',readOnly:false,pendingChange:{candidateId:'candidate-'+version,version:'version-'+version,value:'Germany',proposedAt:'2026-10-27T10:00:00Z',threadId:'owned-1'}}]}});
function authFetch(over) {
  const calls=[];
  const f=async (url,init) => {
    calls.push({url,init});
    const custom=over && await over(url,init,calls);
    if(custom) return custom;
    if(url===AUTH_BASE+'/profile') return resp(200,pendingProfile());
    if(url===AUTH_BASE+'/threads' && init.method==='GET') return resp(200,threadList);
    if(url===AUTH_BASE+'/threads' && init.method==='POST') return resp(201,{threadId:'owned-2'});
    if(url===AUTH_BASE+'/threads/owned-1') return resp(200,{threadId:'owned-1',turns:[
      {turnId:'b',role:'assistant',text:'Later',at:'2026-10-27T10:02:00Z'},
      {turnId:'p',role:'assistant',text:'PRIVATE UNPUBLISHED',at:'2026-10-27T10:01:30Z',publicationState:'pending'},
      {turnId:'a',role:'user',text:'Earlier',at:'2026-10-27T10:01:00Z'}]});
    return okReply('Fresh answer');
  };
  f.calls=calls;return f;
}
test('S12 auth: loads owned ordered history, current memory and sends with fresh host headers',async()=>{
  let token='first';const f=authFetch();
  const q=setup(AUTH_CFG({authenticated:{basePath:AUTH_BASE,getHeaders:async()=>({Authorization:token})}}),{fetch:f});
  await q.h.ready;q.h.open();
  assert.match(q.log.textContent,/Earlier[\s\S]*Later/);
  assert.doesNotMatch(q.log.textContent,/PRIVATE UNPUBLISHED/);
  assert.match(q.shadow.textContent,/India[\s\S]*Germany/);
  token='second';await sendText(q,'Which course?');
  const call=f.calls.find(c=>c.url.endsWith('/owned-1/turns'));
  assert.ok(call);assert.equal(call.init.headers.authorization,'second');
  assert.equal(call.init.credentials,'same-origin');assert.equal(call.init.redirect,'manual');
  assert.equal(JSON.parse(call.init.body).text,'Which course?');
  assert.ok(JSON.parse(call.init.body).clientTurnId);
  assert.equal(q.doc.calls.cookieWrites,0);q.h.destroy();
});
const carriedReply=()=>resp(200,{state:'ok',message:'ok',claims:[],sources:[],profileFactsUsed:[],guestChatCarried:true});
function tabSession(seed){
  const store=new Map(seed?[[ "vc-guest-chat", seed ]]:[]);const writes=[];
  return {store,writes,storage:{getItem:(k)=>store.has(k)?store.get(k):null,setItem:(k,v)=>{writes.push([k,v]);store.set(k,String(v));},removeItem:(k)=>{store.delete(k);}}};
}
test('D-177 guest then signed-in: guest turns reuse one chat id; the first signed-in turn sends it once as guestChatId and the key is removed',async()=>{
  const guestBodies=[];
  const g=setup({},{fetch:async(url,init)=>{guestBodies.push(JSON.parse(init.body));return okReply('hi');}});
  const tab=tabSession();g.win.sessionStorage=tab.storage;g.win.crypto=require('node:crypto').webcrypto;
  g.h.open();await sendText(g,'Which course?');await sendText(g,'And fees?');
  assert.equal(guestBodies.length,2);
  assert.match(guestBodies[0].chatId,/^[A-Za-z0-9_-]{22,64}$/);assert.equal(guestBodies[0].chatId,guestBodies[1].chatId);
  assert.deepEqual([...tab.store.keys()],['vc-guest-chat']);assert.equal(tab.store.get('vc-guest-chat'),guestBodies[0].chatId);
  assert.equal(JSON.stringify([...tab.store.values()]).includes('course'),false,'no text in sessionStorage');
  g.h.destroy();
  // the same tab, now signed in: a new mount reads the same storage
  const f=authFetch((url)=>url.endsWith('/owned-1/turns')?carriedReply():null);
  const q=setup(AUTH_CFG({authenticated:{basePath:AUTH_BASE,getHeaders:async()=>({Authorization:'t'})}}),{fetch:f,sessionStorage:tab.storage});
  await q.h.ready;q.h.open();
  assert.equal(tab.store.get('vc-guest-chat'),guestBodies[0].chatId,'R3: still in sessionStorage after sign-in, until the server confirms');
  await sendText(q,'First signed-in question');await tick(20);
  await sendText(q,'Second signed-in question');await tick(20);
  const turns=f.calls.filter(c=>c.url.endsWith('/owned-1/turns')).map(c=>JSON.parse(c.init.body));
  assert.equal(turns.length,2);
  assert.equal(turns[0].guestChatId,guestBodies[0].chatId,'sent on the first signed-in turn');
  assert.equal('guestChatId' in turns[1],false,'and not again once the reply said guestChatCarried');
  assert.equal(tab.store.has('vc-guest-chat'),false,'the key is removed when the server confirms');
  assert.deepEqual(tab.writes.filter(([k])=>k!=='vc-guest-chat'),[['vc-guest-signed','1']],'F7: the only other write is the one signed-in-tab marker, with no text');
  q.h.destroy();
});
test('D-177 signed-in: with no guest chat id in the tab, or storage that throws, no guestChatId is sent and the turn still works',async()=>{
  const f=authFetch();
  const q=setup(AUTH_CFG({authenticated:{basePath:AUTH_BASE,getHeaders:async()=>({Authorization:'t'})}}),{fetch:f});
  Object.defineProperty(q.win,'sessionStorage',{get(){throw new Error('SecurityError');}});
  await q.h.ready;q.h.open();await sendText(q,'Which course?');await tick(20);
  const call=f.calls.find(c=>c.url.endsWith('/owned-1/turns'));
  assert.ok(call);assert.equal('guestChatId' in JSON.parse(call.init.body),false);
  q.h.destroy();
});
const SEEDED_ID='Abcdefghij0123456789_-xy';
function signedIn(tab,over){
  const f=authFetch(over);
  const q=setup(AUTH_CFG({authenticated:{basePath:AUTH_BASE,getHeaders:async()=>({Authorization:'t'})}}),{fetch:f,sessionStorage:tab.storage});
  return {f,q,turns:()=>f.calls.filter(c=>c.url.endsWith('/owned-1/turns')).map(c=>JSON.parse(c.init.body))};
}
const turnsUrl=(url)=>url.endsWith('/owned-1/turns');
test('D-177 R3: a signed-in window leaves the guest chat id in sessionStorage (a reload or redirect before the first turn must not lose it)',async()=>{
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab);await a.q.h.ready;
  assert.equal(tab.store.get('vc-guest-chat'),SEEDED_ID,'not moved to memory');
  a.q.h.destroy();
  assert.equal(tab.store.has('vc-guest-chat'),false,'destroying a signed-in window (sign-out) removes it');
  // a "reload": a second window on the same tab storage finds it again
  const tab2=tabSession(SEEDED_ID);
  const b=signedIn(tab2);await b.q.h.ready;b.q.h.open();await sendText(b.q,'Question after a reload');await tick(20);
  assert.equal(b.turns()[0].guestChatId,SEEDED_ID);
  b.q.h.destroy();
});
test('D-177 R3: the id is sent on EVERY signed-in turn until a reply carries guestChatCarried, including a new message typed instead of Retry; then it is removed',async()=>{
  let carried=false;
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab,(url)=>turnsUrl(url)?(carried?carriedReply():resp(503,{})):null);await a.q.h.ready;a.q.h.open();
  await sendText(a.q,'First try');await tick(20);
  a.q.input.value='';await sendText(a.q,'A different message instead of Retry');await tick(20);
  carried=true;a.q.input.value='';await sendText(a.q,'A third message');await tick(20);
  await sendText(a.q,'A fourth message');await tick(20);
  const t=a.turns();
  assert.equal(t.length,4);
  assert.deepEqual(t.slice(0,3).map(x=>x.guestChatId),[SEEDED_ID,SEEDED_ID,SEEDED_ID]);
  assert.equal('guestChatId' in t[3],false,'forgotten once the server confirmed');
  assert.equal(tab.store.has('vc-guest-chat'),false);
  a.q.h.destroy();
});
test('D-177 R3/G5: a reply WITHOUT guestChatCarried or guestChatNone (an old server, a failed carry-over, a timeout) keeps the id, however many come',async()=>{
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab);await a.q.h.ready;a.q.h.open();
  for(const t of ['One','Two','Three','Four','Five']){await sendText(a.q,t);await tick(20);}
  assert.deepEqual(a.turns().map(x=>x.guestChatId),[SEEDED_ID,SEEDED_ID,SEEDED_ID,SEEDED_ID,SEEDED_ID]);
  assert.equal(tab.store.get('vc-guest-chat'),SEEDED_ID,'never dropped by a count');
  a.q.h.destroy();
});
test('D-177 G5: a reply with guestChatNone drops the id at once (the server holds nothing for it); an error or a crisis reply without it never does',async()=>{
  let mode='error';
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab,(url)=>turnsUrl(url)?(mode==='error'?resp(503,{}):mode==='crisis'?resp(200,{state:'escalated',message:'help',claims:[],sources:[],profileFactsUsed:[]}):resp(200,{state:'ok',message:'ok',claims:[],sources:[],profileFactsUsed:[],guestChatNone:true})):null);
  await a.q.h.ready;a.q.h.open();
  await sendText(a.q,'First try');await tick(20);
  assert.equal(tab.store.get('vc-guest-chat'),SEEDED_ID,'a 503 keeps it');
  mode='crisis';a.q.input.value='';await sendText(a.q,'second');await tick(20);
  assert.equal(tab.store.get('vc-guest-chat'),SEEDED_ID,'a crisis reply keeps it');
  mode='none';a.q.input.value='';await sendText(a.q,'third');await tick(20);
  assert.equal(tab.store.has('vc-guest-chat'),false,'guestChatNone drops it');
  await sendText(a.q,'fourth');await tick(20);
  assert.equal('guestChatId' in a.turns()[a.turns().length-1],false);
  a.q.h.destroy();
});
test('D-177 F7: guest, then a signed-in window with no turn, then a reload as guest: a NEW guest id; the next sign-in sends only the new id',async()=>{
  const tab=tabSession();
  const guestBodies=[];
  const g=setup({},{fetch:async(url,init)=>{guestBodies.push(JSON.parse(init.body));return okReply('hi');},sessionStorage:tab.storage});
  g.win.crypto=require('node:crypto').webcrypto;
  g.h.open();await sendText(g,'Which course?');
  const first=guestBodies[0].chatId;assert.equal(tab.store.get('vc-guest-chat'),first);
  g.h.destroy();
  // signed in, sends nothing, leaves the page without a sign-out (no destroy): the id is still in the tab
  const a=signedIn(tab);await a.q.h.ready;
  assert.equal(tab.store.get('vc-guest-chat'),first);assert.equal(tab.store.get('vc-guest-signed'),'1');
  // the tab reloads as a guest window (someone else may be here now)
  const g2=setup({},{fetch:async(url,init)=>{guestBodies.push(JSON.parse(init.body));return okReply('hi');},sessionStorage:tab.storage});
  g2.win.crypto=require('node:crypto').webcrypto;
  assert.equal(tab.store.has('vc-guest-chat'),false,'the guest window dropped the old id at construction');
  assert.equal(tab.store.has('vc-guest-signed'),false,'and cleared the marker');
  g2.h.open();await sendText(g2,'A new visitor question');
  const second=guestBodies[1].chatId;assert.notEqual(second,first);
  g2.h.destroy();
  const b=signedIn(tab);await b.q.h.ready;b.q.h.open();await sendText(b.q,'Signed in now');await tick(20);
  assert.equal(b.turns()[0].guestChatId,second,'only the new id is sent');
  assert.notEqual(b.turns()[0].guestChatId,first);
  b.q.h.destroy();
});
test('D-177 R3: student A signs in, sends nothing and signs out; student B signs in on the same tab and sends: no guestChatId',async()=>{
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab);await a.q.h.ready;a.q.h.destroy(); // A signed out
  const b=signedIn(tab);await b.q.h.ready;b.q.h.open();
  await sendText(b.q,'B asks something');await tick(20);
  assert.equal(b.turns().length,1);
  assert.equal('guestChatId' in b.turns()[0],false,'B never inherits the guest chat');
  b.q.h.destroy();
});
test('D-177 R3: the first signed-in turn fails with 429, the student signs out and B signs in: no guestChatId',async()=>{
  const tab=tabSession(SEEDED_ID);
  const a=signedIn(tab,(url)=>turnsUrl(url)?resp(429,{error:'rate_limited'}):null);await a.q.h.ready;a.q.h.open();
  await sendText(a.q,'A first question');await tick(20);
  assert.equal(a.turns()[0].guestChatId,SEEDED_ID,'A attempted it');
  a.q.h.destroy();
  const b=signedIn(tab);await b.q.h.ready;b.q.h.open();
  await sendText(b.q,'B asks something');await tick(20);
  assert.equal('guestChatId' in b.turns()[0],false);
  b.q.h.destroy();
});
test('D-177 R3: a 401 or 403 from the site or VC (sign-out, another student) removes the id at once',async()=>{
  for(const code of [401,403]){
    const tab=tabSession(SEEDED_ID);let denied=true;
    const a=signedIn(tab,(url)=>denied&&turnsUrl(url)?resp(code,{}):null);await a.q.h.ready;a.q.h.open();
    await sendText(a.q,'Denied once');await tick(20);
    assert.equal(a.turns()[0].guestChatId,SEEDED_ID);
    assert.equal(tab.store.has('vc-guest-chat'),false,`${code} dropped it`);
    denied=false;await sendText(a.q,'Denied once');await tick(20);
    assert.equal('guestChatId' in a.turns()[1],false);
    a.q.h.destroy();
  }
});
test('S12 auth: manual transport Retry preserves clientTurnId, selected thread, draft and one user bubble',async()=>{
  let fail=true;const f=authFetch((url)=>url.endsWith('/turns') ? (fail ? resp(503,{}) : okReply('Recovered')) : null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  await sendText(q,'Keep my question');assert.equal(q.input.value,'Keep my question');
  fail=false;await sendText(q,q.input.value);
  const turns=f.calls.filter(c=>c.url.endsWith('/turns'));
  assert.equal(turns.length,2);assert.equal(turns[0].init.body,turns[1].init.body);
  assert.equal(q.h.history().filter(m=>m.kind==='me' && m.text==='Keep my question').length,1);
  assert.match(q.log.textContent,/Recovered/);q.h.destroy();
});
test('S12 memory: reject carries exact candidate/version/value; stale409 refreshes without success or lost draft',async()=>{
  let stale=true;const f=authFetch((url,init)=>{
    if(url.endsWith('/decision')) return stale ? resp(409,{error:'memory_changed'}) : resp(200,{});
    if(url.endsWith('/profile') && !stale) return resp(200,{memory:{items:[{factId:'fact-1',key:'preferred_country',value:'India',status:'confirmed',readOnly:false}]}});
  });
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  q.input.value='Unsent draft';byLabel(q.shadow,"Don't save change to target country").fire('click');
  await new Promise(r=>setTimeout(r,10));
  const decision=f.calls.find(c=>c.url.endsWith('/decision'));
  assert.deepEqual(JSON.parse(decision.init.body),{action:'reject',value:'Germany',candidateId:'candidate-2',expectedVersion:'version-2',threadId:'owned-1'});
  assert.equal(q.input.value,'Unsent draft');assert.match(q.shadow.textContent,/changed.*review/i);
  assert.doesNotMatch(q.log.textContent,/Memory updated|Saved\./);
  stale=false;byLabel(q.shadow,"Don't save change to target country").fire('click');await new Promise(r=>setTimeout(r,10));
  assert.match(q.shadow.textContent,/India/);assert.doesNotMatch(byClass(q.shadow,'memory').textContent,/Germany/);q.h.destroy();
});
test('S12 memory: only a fresh exact yes/no is a decision; ambiguous text asks again, historical yes is inert',async()=>{
  const f=authFetch();const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  assert.equal(f.calls.filter(c=>c.url.endsWith('/decision')).length,0);
  await sendText(q,'maybe');assert.equal(f.calls.filter(c=>c.url.endsWith('/decision')).length,0);
  assert.match(q.log.textContent,/yes or no/i);
  await sendText(q,'no');const call=f.calls.find(c=>c.url.endsWith('/decision'));
  assert.equal(JSON.parse(call.init.body).action,'reject');q.h.destroy();
});
test('S12 lifecycle: destroy cancels late requests, voice, listeners and private state; remount stays clean',async()=>{
  let finish;const f=authFetch(url=>url.endsWith('/turns') ? new Promise(r=>{finish=r;}) : null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  await sendText(q,'PRIVATE DRAFT');const turn=f.calls.find(c=>c.url.endsWith('/turns'));
  q.h.destroy();assert.equal(turn.init.signal.aborted,true);assert.equal(q.h.host.parentNode,null);
  assert.deepEqual(q.h.history(),[]);assert.equal(q.input.value,'');assert.equal(q.shadow.textContent.includes('India'),false);
  finish(okReply('PRIVATE LATE REPLY'));await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(q.h.history(),[]);assert.doesNotMatch(q.shadow.textContent,/PRIVATE/);
  const next=setup(AUTH_CFG(),{fetch:authFetch()});await next.h.ready;assert.doesNotMatch(next.log.textContent,/PRIVATE/);next.h.destroy();
});
test('S12 auth: unsafe proxy destination never receives credentials or requests',async()=>{
  for(const basePath of ['https://evil.test/api','//evil.test/api','/api/../escape','/api/%2fescape','/api?token=secret','/api\\escape']) {
    const f=authFetch();const q=setup(AUTH_CFG({authenticated:{basePath,getHeaders:()=>({Authorization:'secret'})}}),{fetch:f});
    await q.h.ready;assert.equal(f.calls.length,0);q.h.destroy();
  }
});

test('S12 lifecycle: replaced memory prompt listeners are released and anonymous request aborts on teardown',async()=>{
  const q=setup(AUTH_CFG(),{fetch:authFetch()});await q.h.ready;
  const old=byLabel(q.shadow,"Don't save change to target country");
  await q.h.refreshProfile();assert.equal(old.handlers.click.length,0);q.h.destroy();
  let finish,signal;const anon=setup({}, {fetch:async(url,init)=>{signal=init.signal;return new Promise(r=>{finish=r;});}});
  await sendText(anon,'Private anonymous question');anon.h.destroy();assert.equal(signal.aborted,true);
  finish(okReply('Late anonymous answer'));await new Promise(r=>setTimeout(r,10));assert.deepEqual(anon.h.history(),[]);
});
test('S12 voice: authenticated mint uses fresh host transport, selected server thread and destroy stops pending microphone start',async()=>{
  const V=require('../src/voice.js');const f=authFetch();let mint,finish,stops=0;
  const transport=async(url,init)=>{
    if(!url.endsWith('/voice/session'))return f(url,init);
    mint={url,init};return new Promise(r=>{finish=r;});
  };
  const q=setup(AUTH_CFG({voice:true,authenticated:{basePath:AUTH_BASE,getHeaders:()=>({Authorization:'host-current'}),transport}}),{fetch:()=>{throw Error('must use injected transport');}});
  await q.h.ready;
  q.h.attachVoice(V,{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stops++;}}]})},audio:{close(){}}});
  byLabel(q.shadow,'Start voice conversation').fire('click');await new Promise(r=>setImmediate(r));
  assert.deepEqual(JSON.parse(mint.init.body),{threadId:'owned-1'});assert.equal(mint.init.headers.authorization,'host-current');
  q.h.destroy();assert.equal(mint.init.signal.aborted,true);assert.equal(stops,1);
  finish(resp(201,{token:'unused',wsUrl:'wss://vc.invalid/socket',threadId:'owned-1',expiresAt:'2030-01-01T00:00:00Z'}));
  await new Promise(r=>setImmediate(r));assert.deepEqual(q.h.history(),[]);
});

for (const [code, guest, restore] of [
  ["memory_changed", false, true], ["policy_changed", false, true],
  ["stale_memory", false, true], ["stale_response", false, true],
  ["voice_busy", false, false], ["policy_changed", true, false],
]) test(`W12 voice: ${guest ? "guest" : "signed"} ${code} preserves the unsent draft`, async () => {
  const V = require("../src/voice.js");
  let socket, stops = 0;
  class Socket {
    constructor() { socket = this; this.readyState = 0; }
    send() {}
    close() { this.readyState = 3; }
  }
  const mint = () => resp(201, { token: "t.s", wsUrl: "wss://vc.invalid/socket", threadId: "owned-1", expiresAt: "2030-01-01T00:00:00Z" });
  const fetch = authFetch(url => url.endsWith("/voice/session") ? mint() : undefined);
  const q = setup(guest ? { voice: true } : AUTH_CFG({ voice: true }), { fetch });
  try {
    await q.h.ready;
    q.h.open();
    q.input.value = "Unsent question";
    assert.equal(q.h.attachVoice(V, {
      WebSocket: Socket, fetch: async () => mint(),
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stops++; } }] }) },
      audio: { capture() { return () => {}; }, close() {} },
    }), true);
    q.h.setMode("voice");
    byLabel(q.shadow, "Start voice conversation").fire("click");
    await new Promise(resolve => setImmediate(resolve));
    socket.readyState = 1;
    socket.onopen();
    const focused = q.input.focused;
    socket.onmessage({ data: JSON.stringify({ type: "error", code, message: "Check current information." }) });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(q.h.mode(), restore ? "chat" : "voice");
    assert.equal(byLabel(q.shadow, "Chat mode").getAttribute("aria-pressed"), String(restore));
    assert.equal(stops, restore ? 1 : 0);
    assert.equal(q.input.value, "Unsent question");
    assert.equal(q.input.focused, focused);
    assert.ok(!fetch.calls.some(c => c.url.endsWith("/turns")));
    if (restore) assert.match(q.log.textContent, /Check current information/);
  } finally { q.h.destroy(); }
});

test('t057 run8 voice: a spoken confirm answer that gets no final line is closed by the next confirm prompt, so later words start a new line',async()=>{
  const V=require('../src/voice.js');const f=authFetch();let socket;
  class Socket{constructor(){socket=this;this.readyState=0;}send(){}close(){this.readyState=3;}}
  const transport=async(url,init)=>url.endsWith('/voice/session')?resp(201,{token:'t.s',wsUrl:'wss://vc.invalid/socket',threadId:'owned-1',expiresAt:'2030-01-01T00:00:00Z'}):f(url,init);
  const q=setup(AUTH_CFG({voice:true,authenticated:{basePath:AUTH_BASE,getHeaders:()=>({Authorization:'host-current'}),transport}}),{fetch:f});
  await q.h.ready;
  q.h.attachVoice(V,{WebSocket:Socket,mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})},audio:{capture(){return()=>{};},close(){}}});
  q.h.setMode('voice');
  byLabel(q.shadow,'Start voice conversation').fire('click');await new Promise(r=>setTimeout(r,10));
  socket.readyState=1;socket.onopen();
  const say=(m)=>socket.onmessage({data:JSON.stringify(m)});
  say({type:'transcript.partial',eventId:'c1',role:'user',text:'maybe later'});
  say({type:'confirm',eventId:'c2',fact:{key:'preferred_country',value:'Germany',candidateId:'candidate-2',expectedVersion:'version-2'},threadId:'owned-1',promptId:'p1',question:'Save Germany?'});
  say({type:'transcript.partial',eventId:'c3',role:'user',text:'yes'});
  const mine=q.log.findAll(n=>/\bme\b/.test(n.className||'')).map(n=>n.textContent);
  assert.ok(mine.includes('maybe later'),'the unanswered line keeps what was said');
  assert.ok(mine.includes('yes'),'the next answer starts its own line');
  assert.ok(!mine.some(t=>/maybe later yes/.test(t)),'never glued onto the stale line');
  q.h.destroy();
});

test('t057 run8 C6 / 29 Dec S-28: a candidate proposed in another chat of the same student is confirmable from here with the chat that proposed it; one with no chat id shows no Confirm/Reject',async()=>{
  const item=(threadId,status)=>({factId:'fact-1',key:'target_country',value:status==='proposed'?'Canada':'India',status,readOnly:false,pendingChange:{candidateId:'cand-9',version:'v-9',value:'Canada',proposedAt:'2026-11-01T10:00:00Z',threadId}});
  // a candidate with no threadId cannot be decided (the API compares it with the request thread)
  {
    const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[item(undefined,'confirmed')]}}):undefined);
    const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    const box=byClass(q.shadow,'memory');
    assert.equal(box.findAll(n=>n.tagName==='BUTTON'&&/^(Confirm|Reject)$/.test(n.textContent)).length,0,'no Confirm/Reject without a chat id');
    assert.match(box.textContent,/another chat/,'says where it was proposed');
    assert.ok(byLabel(q.shadow,'Forget target country'),'Forget stays available');
    q.h.destroy();
  }
  for (const status of ['confirmed','proposed']) {
    const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[item('owned-0',status)]}}):undefined);
    const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,10));
    const d=f.calls.find(c=>c.url.endsWith('/decision'));
    assert.ok(d,status+': an item from another chat can be confirmed here');
    assert.deepEqual(JSON.parse(d.init.body),{action:'confirm',threadId:'owned-0',value:'Canada',candidateId:'cand-9',expectedVersion:'v-9'});
    // 29 Dec (S-29): a changed saved detail reads back with the value it replaced; a new one without
    const said=byClass(q.shadow,'log').textContent;
    // 30 Dec (w14): the line names the saved value only, never the value it replaced
    assert.match(said,/Saved\. Target country: Canada\./,said);
    assert.doesNotMatch(said,/instead of|India/,said);
    q.h.destroy();
  }
  const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[item('owned-1','proposed')]}}):undefined);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,10));
  const d=f.calls.find(c=>c.url.endsWith('/decision'));
  assert.ok(d,'this thread\'s candidate can be confirmed');
  assert.deepEqual(JSON.parse(d.init.body),{action:'confirm',threadId:'owned-1',value:'Canada',candidateId:'cand-9',expectedVersion:'v-9'});
  // 28 Dec (S-29, both graders): the note reads the saved value back
  assert.ok(byClass(q.shadow,'log').findAll(n=>n.textContent==='Saved. Target country: Canada.').length>0,byClass(q.shadow,'log').textContent);
  assert.ok(!f.calls.some(c=>/\/turns$/.test(c.url)),'the saved line is local: it is never sent as a turn');
  q.h.destroy();
});

test('t057 run8 C6: the memory panel follows nextCursor, so a proposal past the first page is shown and confirmable',async()=>{
  const row=(key,status,extra={})=>({factId:'fact-'+key,key,value:status==='proposed'?'Canada':'x',status,readOnly:false,...extra});
  const page2=row('target_country','proposed',{pendingChange:{candidateId:'cand-3',version:'v-3',value:'Canada',proposedAt:'2026-11-01T10:00:00Z',threadId:'owned-1'}});
  const f=authFetch((url)=>{
    if(url.includes('/profile?cursor=CUR1'))return resp(200,{memory:{items:[page2]}});
    if(url.endsWith('/profile'))return resp(200,{memory:{items:[row('interest','confirmed'),row('grade','confirmed')],nextCursor:'CUR1'}});
  });
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  const box=byClass(q.shadow,'memory');
  assert.match(box.textContent,/Target country/,'the second page row is listed');
  byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,10));
  const d=f.calls.find(c=>c.url.endsWith('/decision'));
  assert.ok(d,'it can be confirmed');
  assert.equal(JSON.parse(d.init.body).candidateId,'cand-3');
  q.h.destroy();
});

test('t057 run8 C6: a proposal the server publishes after the reply appears in the memory panel without a reload',async()=>{
  let published=false;
  const f=authFetch((url)=>{
    if(url.endsWith('/profile'))return resp(200,{memory:{items:published?[{factId:'fact-late',key:'target_country',value:'Canada',status:'proposed',readOnly:false,pendingChange:{candidateId:'cand-9',version:'v-9',value:'Canada',proposedAt:'2026-11-01T10:00:00Z',threadId:'owned-1'}}]:[]}});
  });
  const q=setup(Object.assign(AUTH_CFG(),{}),{fetch:f,profilePollMs:[20,60]});await q.h.ready;
  await sendText(q,'I want Canada');
  assert.doesNotMatch(byClass(q.shadow,'memory').textContent,/Target country/,'extraction has not published yet at reply time');
  published=true;await new Promise(r=>setTimeout(r,150));
  assert.match(byClass(q.shadow,'memory').textContent,/Target country/,'the delayed refresh picked the proposal up');
  assert.ok(byLabel(q.shadow,'Save change to target country')||byLabel(q.shadow,'Save target country'),'it can be confirmed');
  q.h.destroy();
});

// 22 Dec (freeze list row 1): "What I remember" shows plain names, and a typed yes in any of the three languages belongs to the question right above it.
test('22 Dec memory: saved details show plain names in the list, the picture and the buttons, never a raw key',async()=>{
  const row=(key,value)=>({factId:'fact-'+key,key,value,status:'confirmed',source:'chat',readOnly:false});
  const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[row('career_goal','pilot'),row('intended_major','computer science'),row('budget','₹25 lakh a year')]}}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  const facts=byClass(q.shadow,'facts');
  for(const line of [/Career goal: pilot/,/Subject you want to study: computer science/,/Budget: ₹25 lakh a year/])assert.match(facts.textContent,line);
  assert.doesNotMatch(facts.textContent,/career_goal|intended_major|_/);
  assert.ok(byLabel(q.shadow,'Forget career goal'));assert.ok(byLabel(q.shadow,'Correct value for subject you want to study'));
  q.h.destroy();
});
test('22 Dec memory: a typed yes or no in English, Hinglish or Hindi decides the one waiting change; other words are a message',async()=>{
  for(const [text,action] of [['yes','confirm'],['Yes, save it.','confirm'],['haan','confirm'],['ji haan','confirm'],['हाँ।','confirm'],['no','reject'],['nahi','reject'],['नहीं','reject'],['ok',''],['yes but tell me about fees','']]){
    const f=authFetch();const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    await sendText(q,text);await tick(30);
    const d=f.calls.find(c=>c.url.endsWith('/decision'));
    assert.equal(d?JSON.parse(d.init.body).action:'',action,text);
    assert.equal(f.calls.some(c=>/\/turns$/.test(c.url)),action==='',text+': sent as a message only when it is not a decision');
    q.h.destroy();
  }
});
test('22 Dec memory: a typed yes after the counsellor asked something else is sent to the counsellor, not to the save card',async()=>{
  const card='What draws you to design?\n\nI also noted this:\n- Target country: Germany\n\nIt is not saved yet. Press Save on the card to keep it.';
  const pendingValue=pendingProfile().memory.items[0].pendingChange.value;
  for(const [last,decides] of [['Do you want to see scholarships too?',false],[card,false],['Here are the fees.',true],
    ['Do you want to see scholarships in '+pendingValue+' too?',false],['Shall I open the '+pendingValue+' page for you?',false],['Do you want to compare costs next? Tell me yes and I will start.',false],['Tell me yes and I will open the fees page.',false],
    ['Yes, there are many design schools.',true],['वहाँ और यहाँ की फीस अलग है।',true],['फीस देखनी हो तो हाँ लिखिए।',false],['Fees dekhni ho to haan likhiye.',false],
    ['To change your target country from "India" to "'+pendingValue+'", press Save on the card.',true],
    ['क्या मैं "देश" को "India" से बदलकर "'+pendingValue+'" कर दूँ? हाँ या नहीं लिखिए।',true],['"Target country" ko "India" se badalkar "'+pendingValue+'" karne ke liye card par Save dabaiye.',true],
    ['I noted:\n- Target country: '+pendingValue+'\n\nKya main ise aapki profile mein save kar doon? Haan ya nahi likhiye.',true],
    // 30 Dec (w14): the saved part of the message is one last line under the save question; a yes still belongs to the card
    ['I noted:\n- Target country: '+pendingValue+'\n\nShould I save this to your profile? Say yes or no.\n\n(Already saved: Interest: building drones)',true],
    ['Maine yeh note kiya:\n- Target country: '+pendingValue+'\n\nKya main ise aapki profile mein save kar doon? Haan ya nahi likhiye.\n\n(Pehle se save: Ruchi: drones)',true],
    ['मैंने यह नोट किया:\n- देश: '+pendingValue+'\n\nक्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ? हाँ या नहीं लिखिए।\n\n(पहले से सेव: रुचि: ड्रोन)',true],
    ['Do you want to compare costs next? Tell me yes and I will start.\n\n(Already saved: Interest: building drones)',false],['Should I change your target country from "India" to "Japan"? Please confirm or say no.',false],
    ['Should I change your target country from "India" to "'+pendingValue+'"? Please confirm or say no.',true]]){
    let n=0;const f=authFetch((url)=>/\/turns$/.test(url)&&n++===0?okReply(last):null);
    const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    await sendText(q,'tell me about design');await tick(30);
    await sendText(q,'yes');await tick(30);
    assert.equal(f.calls.some(c=>c.url.endsWith('/decision')),decides,last);
    assert.equal(f.calls.filter(c=>/\/turns$/.test(c.url)).length,decides?1:2,last);
    q.h.destroy();
  }
});

// 30 Dec (w16, S-29): where the save card (with its Save button) is on screen, the save question names both ways; with no card the old words stay.
test('30 Dec (w16): the save question says "Press Save, or say yes or no." only where the card is on screen, in three languages, and a typed yes still decides',async()=>{
  const value=pendingProfile().memory.items[0].pendingChange.value;
  const asks=[['en','I noted:\n- Target country: '+value+'\n\nShould I save this to your profile? Say yes or no.','Press Save, or say yes or no.'],
    ['hi-Latn','Maine yeh note kiya:\n- Target country: '+value+'\n\nKya main ise aapki profile mein save kar doon? Haan ya nahi likhiye.','Save dabaiye, ya haan ya nahi likhiye.'],
    ['hi','मैंने यह नोट किया:\n- देश: '+value+'\n\nक्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ? हाँ या नहीं लिखिए।','\u201cसेव करें\u201d दबाइए, या हाँ या नहीं लिखिए।']];
  for(const [lang,said,want] of asks){
    // the card is there: the question names the button
    let n=0;const f=authFetch((url)=>/\/turns$/.test(url)&&n++===0?okReply(said):null);
    const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    await sendText(q,'please remember this');await tick(30);
    const shown=byClass(q.shadow,'log').textContent;
    assert.ok(shown.includes(want),lang+': '+shown);
    assert.ok(shown.includes('- Target country: '+value)||lang==='hi','the list above it is untouched');
    await sendText(q,lang==='hi'?'हाँ':'yes');await tick(30);
    assert.ok(f.calls.some(c=>c.url.endsWith('/decision')),lang+': a typed yes is still the card\'s');
    q.h.destroy();
    // no card on screen (nothing waits in the profile): the API's own words stay
    let m=0;const g=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[]}}):/\/turns$/.test(url)&&m++===0?okReply(said):null);
    const p=setup(AUTH_CFG(),{fetch:g});await p.h.ready;
    await sendText(p,'please remember this');await tick(30);
    assert.ok(!byClass(p.shadow,'log').textContent.includes(want),lang+': no card, old words');
    assert.ok(byClass(p.shadow,'log').textContent.includes(said.split('\n\n').pop()),lang+': old words kept');
    p.h.destroy();
  }
});
test('S12 memory: explicit confirm/correct/forget preserve displayed binding and readonly account fields',async()=>{
  let profile=pendingProfile();const f=authFetch((url,init)=>{
    if(url.endsWith('/profile'))return resp(200,profile);
    if(url.endsWith('/decision')){
      const d=JSON.parse(init.body);
      profile={memory:{items:d.action==='erase'?[]:[{factId:'fact-1',key:'preferred_country',value:d.value,status:'confirmed',readOnly:false}]}};
      return resp(200,{});
    }
  });
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  assert.match(byClass(q.shadow,'memory').textContent,/Target country: India/);
  byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(JSON.parse(f.calls.find(c=>c.url.endsWith('/decision')).init.body),{action:'confirm',value:'Germany',candidateId:'candidate-2',expectedVersion:'version-2',threadId:'owned-1'});
  const edit=byLabel(q.shadow,'Correct value for target country');assert.ok(edit);edit.value='Canada';
  byLabel(q.shadow,'Correct target country').fire('click');await new Promise(r=>setTimeout(r,10));
  assert.match(byClass(q.shadow,'memory').textContent,/Target country: Canada/);
  byLabel(q.shadow,'Forget target country').fire('click');await new Promise(r=>setTimeout(r,10));
  assert.doesNotMatch(byClass(q.shadow,'memory').textContent,/Canada|Germany|India/);
  profile={memory:{items:[{key:'grade',value:'12',status:'confirmed',readOnly:true}]}};await q.h.refreshProfile();
  assert.equal(byClass(q.shadow,'memory').findAll(n=>n.tagName==='BUTTON').length,0);q.h.destroy();
});
test('S12 auth: memory_changed requires a manual fresh Retry, ordinary errors keep id and new drafts survive',async()=>{
  let first=true;const f=authFetch((url)=>url.endsWith('/turns')?(first?resp(409,{error:'memory_changed',retryWithNewTurn:true}):okReply('New snapshot')):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;await sendText(q,'My question');
  assert.equal(q.input.value,'My question');assert.equal(f.calls.filter(c=>c.url.endsWith('/turns')).length,1);
  assert.equal(byClass(q.shadow,'send').textContent,'Retry');first=false;await sendText(q,q.input.value);
  const sends=f.calls.filter(c=>c.url.endsWith('/turns'));assert.notEqual(JSON.parse(sends[0].init.body).clientTurnId,JSON.parse(sends[1].init.body).clientTurnId);
  assert.equal(q.h.history().filter(m=>m.kind==='me'&&m.text==='My question').length,1);q.h.destroy();
});

test('S12 sessions: empty account creates a server thread; listed-thread failure preserves draft and foreign ids are refused',async()=>{
  let failCreate=true;
  const f=authFetch((url,init)=>{
    if(url===AUTH_BASE+'/threads'&&init.method==='GET')return resp(200,{threads:[]});
    if(url===AUTH_BASE+'/threads'&&init.method==='POST')return failCreate?resp(503,{}):resp(201,{threadId:'owned-new'});
  });
  const q=setup(AUTH_CFG(),{fetch:f});assert.equal(await q.h.ready,false);
  q.input.value='Do not lose my draft';assert.equal(await q.h.newThread(),false);assert.equal(q.input.value,'Do not lose my draft');
  failCreate=false;assert.equal(await q.h.newThread(),true);
  await sendText(q,'New account question');assert.ok(f.calls.some(c=>c.url.endsWith('/threads/owned-new/turns')));
  const before=f.calls.length;assert.equal(await q.h.selectThread('someone-else'),false);assert.equal(f.calls.length,before);q.h.destroy();
});
// SS-1 (vidysea-69, f38b6942 retest, 5 Dec): a signed-in thread of 864 turns reopened on old turns after the site search moved the page.
// The API returns every turn oldest first; the widget kept the first 200 (the oldest), so the newest answer was never drawn.
test('SS-1: a thread longer than 200 turns shows its newest 200, ending with the latest answer',async()=>{
  const at=(i)=>new Date(Date.UTC(2026,11,1,0,0,i)).toISOString();
  const turns=[];for(let i=0;i<864;i++)turns.push({turnId:'t'+i,role:i%2?'assistant':'user',text:'turn '+i,at:at(i)});
  const f=authFetch((url)=>url===AUTH_BASE+'/threads/owned-1'?resp(200,{threadId:'owned-1',turns}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  const texts=q.h.history().map(m=>m.text);
  assert.equal(texts.length,200,'at most 200 turns drawn');
  assert.equal(texts.at(-1),'turn 863','the latest answer is last');
  assert.equal(texts[0],'turn 664','the oldest drawn turn is the 200th from the end');
  assert.ok(!texts.includes('turn 0'),'the oldest turns are not drawn');
  q.h.destroy();
});
// 28 Dec: a reply taller than the chat window used to leave its first lines above the window; the student had to scroll up to start reading.
test('a tall reply opens at its first line, a short one keeps its end in view, and a reader who moved on is not pulled back',async()=>{
  let height=900;const q=setup({},{fetch:async()=>okReply("A long answer.")});q.h.open();
  const real=FakeEl.prototype.getBoundingClientRect;
  FakeEl.prototype.getBoundingClientRect=function(){const box=(top,h)=>({left:0,right:300,width:300,top,height:h,bottom:top+h});
    if(this===q.log)return box(100,400);
    return /(^| )m bot( |$)/.test(this.className)?box(500-height,height):real.call(this);}; // the log stands at its end: the newest answer ends at 500
  try{
    q.log.scrollHeight=2000;q.log.clientHeight=400;
    await sendText(q,"Tell me about studying in Canada");
    assert.equal(q.log.scrollTop,2000-500-8,'900 tall in a window of 400: its first line is 500 above, with a little air');
    height=120;await sendText(q,"Thanks, and Ireland?");
    assert.equal(q.log.scrollTop,2000,'it fits: the end stays in view');
  }finally{FakeEl.prototype.getBoundingClientRect=real;q.h.destroy();}
});
// PL-65 (r34, 7 Dec): a long signed-in thread loads while the panel is still hidden (scrollHeight is 0 then), so the log sat at the oldest message.
// Opening the widget must put the log at the latest message.
test('PL-65: opening the widget after a long thread loaded scrolls the log to the latest message',async()=>{
  const at=(i)=>new Date(Date.UTC(2026,11,1,0,0,i)).toISOString();
  const turns=[];for(let i=0;i<102;i++)turns.push({turnId:'t'+i,role:i%2?'assistant':'user',text:'turn '+i,at:at(i)});
  const f=authFetch((url)=>url===AUTH_BASE+'/threads/owned-1'?resp(200,{threadId:'owned-1',turns}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  q.log.scrollHeight=9000;q.log.scrollTop=0; // the panel now has a layout height, the log still sits at the top
  q.h.open();
  assert.equal(q.log.scrollTop,9000,'the log opens at the latest message');
  q.h.destroy();
});
test('PL-65: a student who scrolled up and closed the panel is not jumped to the bottom on reopen',async()=>{
  const at=(i)=>new Date(Date.UTC(2026,11,1,0,0,i)).toISOString();
  const turns=[];for(let i=0;i<40;i++)turns.push({turnId:'t'+i,role:i%2?'assistant':'user',text:'turn '+i,at:at(i)});
  const f=authFetch((url)=>url===AUTH_BASE+'/threads/owned-1'?resp(200,{threadId:'owned-1',turns}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  q.log.scrollHeight=9000;q.h.open();assert.equal(q.log.scrollTop,9000,'first open: latest message');
  q.log.scrollTop=100;q.log.clientHeight=400;q.log.fire('scroll'); // the student reads older messages
  q.h.close&&q.h.close();q.close.fire('click');q.h.open();
  assert.equal(q.log.scrollTop,100,'reopen keeps the place');
  q.log.scrollTop=8700;q.log.fire('scroll');q.close.fire('click');q.log.scrollHeight=9500;q.h.open();
  assert.equal(q.log.scrollTop,9500,'a log left at the bottom stays at the latest');
  q.h.destroy();
});
// 30 Nov: a signed-in student whose host sends no age (so VC treats them as a minor without guardian consent) gets 403 consent_required on the
// thread list, the profile and the decision routes; thread create, open and turns still work. The widget says so calmly and still chats.
const CONSENT_NOTE=/Your past chats and saved memory need a parent or guardian's consent on this site\. Until your parent or guardian gives consent here, I can't answer your questions\./;
// what VC really answers a turn from a minor without consent: the fixed GUARDIAN_CONSENT_REPLY (apps/api/src/chat.ts), state ok, no claims, no sources
const GUARDIAN_REPLY="To chat with me, a parent or guardian needs to give consent first. Please ask them to allow it in your account, then come back. Tele-MANAS: 14416";
const guardianReply=()=>resp(200,{turnId:'t-1',state:'ok',message:GUARDIAN_REPLY,claims:[],sources:[],profileFactsUsed:[]});
const consentFetch=(extra)=>authFetch(async(url,init,calls)=>{
  if(url===AUTH_BASE+'/threads'&&init.method==='GET')return resp(403,{error:'consent_required'});
  if(/\/turns$/.test(url))return guardianReply();
  if(url===AUTH_BASE+'/threads/minor-1')return resp(200,{threadId:'minor-1',turns:[]});
  if(url===AUTH_BASE+'/profile')return resp(403,{error:'consent_required'});
  if(/\/decision$/.test(url))return resp(403,{error:'consent_required'});
  if(url===AUTH_BASE+'/threads'&&init.method==='POST')return resp(201,{threadId:'minor-1'});
  return extra?extra(url,init,calls):null;
});
const countOf=(s,re)=>(s.match(new RegExp(re.source,'g'))||[]).length;
test('30 Nov consent: a list 403 consent_required shows the consent note, not the generic error, and a Send starts a chat and posts the turn',async()=>{
  const f=consentFetch();
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;q.h.open();
  assert.match(q.shadow.textContent,CONSENT_NOTE);
  assert.doesNotMatch(q.shadow.textContent,/Could not load your chats|refresh/i);
  assert.equal(countOf(q.shadow.textContent,CONSENT_NOTE),1,'the note is shown once');
  assert.equal(byClass(q.shadow,'sessions').hidden,true,'the Past chats sheet is not forced open');
  await sendText(q,'Which course suits me?');
  const post=f.calls.find(c=>c.url===AUTH_BASE+'/threads'&&c.init.method==='POST');assert.ok(post,'Send created a thread');
  const turn=f.calls.find(c=>c.url===AUTH_BASE+'/threads/minor-1/turns');assert.ok(turn,'Send posted the turn on the new thread');
  assert.equal(JSON.parse(turn.init.body).text,'Which course suits me?');
  assert.match(q.log.textContent,/Which course suits me\?[\s\S]*a parent or guardian needs to give consent first/,'the real guardian-consent reply is shown, as VC sends it');
  assert.doesNotMatch(q.shadow.textContent,/You can still ask questions/,'the note must not promise answers VC will not give');
  assert.equal(byClass(q.shadow,'consent').getAttribute('role'),'status','announced to screen readers');
  assert.equal(countOf(q.shadow.textContent,CONSENT_NOTE),1,'still shown once after the turn');
  assert.doesNotMatch(q.shadow.textContent,/Memory unavailable/);
  q.h.destroy();
});
test('30 Nov consent: a profile 403 consent_required shows the consent note once, not Memory unavailable, and no memory card pretends to load',async()=>{
  const f=authFetch((url)=>url===AUTH_BASE+'/profile'?resp(403,{error:'consent_required'}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;q.h.open();
  assert.match(q.shadow.textContent,CONSENT_NOTE);
  assert.doesNotMatch(q.shadow.textContent,/Memory unavailable|Not loaded yet|Nothing saved yet/);
  assert.equal(countOf(q.shadow.textContent,CONSENT_NOTE),1);
  assert.equal(byClass(byClass(q.shadow,'memory'),'ask'),null,'no Should I remember card');
  assert.match(q.log.textContent,/Earlier[\s\S]*Later/,'the listed chat still opens');
  q.h.destroy();
});
test('30 Nov consent: a decision 403 consent_required shows the consent note, not a memory error',async()=>{
  let blocked=false;
  const f=authFetch((url)=>{
    if(/\/decision$/.test(url))return resp(403,{error:'consent_required'});
    if(url===AUTH_BASE+'/profile'&&blocked)return resp(403,{error:'consent_required'});
    return null;
  });
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;q.h.open();
  blocked=true;byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,20));
  assert.match(q.shadow.textContent,CONSENT_NOTE);
  assert.doesNotMatch(q.shadow.textContent,/Memory could not be updated|Memory unavailable|refresh/i);
  assert.equal(countOf(q.shadow.textContent,CONSENT_NOTE),1);
  q.h.destroy();
});
test('30 Nov consent: Send is not silent when the list failed for another reason (500): the first Send starts a chat; the generic message stays',async()=>{
  const f=authFetch((url,init)=>url===AUTH_BASE+'/threads'&&init.method==='GET'?resp(500,{}):url===AUTH_BASE+'/threads'&&init.method==='POST'?resp(201,{threadId:'fresh-1'}):null);
  const q=setup(AUTH_CFG(),{fetch:f});assert.equal(await q.h.ready,false);q.h.open();
  assert.match(q.shadow.textContent,/Could not load your chats\. Please refresh or start a new chat\./);
  assert.doesNotMatch(q.shadow.textContent,/parent or guardian/);
  await sendText(q,'Hello there');
  const turn=f.calls.find(c=>c.url===AUTH_BASE+'/threads/fresh-1/turns');assert.ok(turn,'Send posted the turn');
  assert.equal(JSON.parse(turn.init.body).text,'Hello there');
  q.h.destroy();
});
test('30 Nov consent: a 500 on the profile keeps Memory unavailable; a failed chat start on Send keeps the draft',async()=>{
  const f=authFetch((url,init)=>url===AUTH_BASE+'/profile'?resp(500,{}):url===AUTH_BASE+'/threads'&&init.method==='GET'?resp(500,{}):url===AUTH_BASE+'/threads'&&init.method==='POST'?resp(503,{}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  await sendText(q,'Keep this draft');
  assert.equal(q.input.value,'Keep this draft');assert.equal(f.calls.filter(c=>/\/turns$/.test(c.url)).length,0);
  assert.match(q.shadow.textContent,/Could not start a chat/);
  q.h.destroy();
  const g=authFetch((url)=>url===AUTH_BASE+'/profile'?resp(500,{}):null);
  const p=setup(AUTH_CFG(),{fetch:g});await p.h.ready;
  assert.match(p.shadow.textContent,/Memory unavailable\. Please refresh before making a decision\./);
  assert.doesNotMatch(p.shadow.textContent,/parent or guardian/);p.h.destroy();
});
test('30 Nov consent: a 403 with another error (forbidden) on the list or the profile keeps the generic text, never the consent note',async()=>{
  const a=authFetch((url,init)=>url===AUTH_BASE+'/threads'&&init.method==='GET'?resp(403,{error:'forbidden'}):null);
  const q=setup(AUTH_CFG(),{fetch:a});assert.equal(await q.h.ready,false);
  assert.match(q.shadow.textContent,/Could not load your chats\. Please refresh or start a new chat\./);
  assert.doesNotMatch(q.shadow.textContent,/parent or guardian/);q.h.destroy();
  const b=authFetch((url)=>url===AUTH_BASE+'/profile'?resp(403,{error:'forbidden'}):null);
  const p=setup(AUTH_CFG(),{fetch:b});await p.h.ready;
  assert.match(p.shadow.textContent,/Memory unavailable\. Please refresh before making a decision\./);
  assert.doesNotMatch(p.shadow.textContent,/parent or guardian/);p.h.destroy();
});
test('30 Nov consent: while the new chat is being created, the typed message is kept and posted, and a draft typed meanwhile stays in the box',async()=>{
  let release;const gate=new Promise(r=>{release=r;});
  const f=consentFetch(async(url,init)=>null);
  const slow=async(url,init)=>{if(url===AUTH_BASE+'/threads'&&init.method==='POST')await gate;return f(url,init);};
  slow.calls=f.calls;
  const q=setup(AUTH_CFG(),{fetch:slow});await q.h.ready;
  q.input.value='Message A';q.input.fire('keydown',{key:'Enter',shiftKey:false,isComposing:false});
  await new Promise(r=>setTimeout(r,10));
  q.input.value='Draft B';
  release();await new Promise(r=>setTimeout(r,40));
  const turns=f.calls.filter(c=>/\/turns$/.test(c.url));
  assert.equal(turns.length,1,'exactly one turn was posted');
  assert.equal(JSON.parse(turns[0].init.body).text,'Message A','A is posted, not the draft');
  assert.equal(q.input.value,'Draft B','B stays as a draft');
  assert.equal(q.h.history().filter(m=>m.kind==='me').map(m=>m.text).join('|'),'Message A');
  q.h.destroy();
});
test('30 Nov consent: Send during the chat start is ignored, so neither message is lost or doubled',async()=>{
  let release;const gate=new Promise(r=>{release=r;});
  const f=consentFetch();
  const slow=async(url,init)=>{if(url===AUTH_BASE+'/threads'&&init.method==='POST')await gate;return f(url,init);};
  slow.calls=f.calls;
  const q=setup(AUTH_CFG(),{fetch:slow});await q.h.ready;
  q.input.value='Message A';q.input.fire('keydown',{key:'Enter',shiftKey:false,isComposing:false});
  await new Promise(r=>setTimeout(r,10));
  q.input.value='Message B';q.input.fire('keydown',{key:'Enter',shiftKey:false,isComposing:false});
  await new Promise(r=>setTimeout(r,10));
  release();await new Promise(r=>setTimeout(r,60));
  const turns=f.calls.filter(c=>/\/turns$/.test(c.url));
  assert.equal(turns.length,1);assert.equal(JSON.parse(turns[0].init.body).text,'Message A');
  assert.equal(q.input.value,'Message B','the second press did nothing, its text is still in the box');
  q.h.destroy();
});
test('30 Nov consent: the memory poll is skipped while the profile answers consent_required and resumes after a profile 200',async()=>{
  let consent=true;
  const f=authFetch((url,init)=>{
    if(url===AUTH_BASE+'/profile')return consent?resp(403,{error:'consent_required'}):resp(200,{memory:{items:[]}});
    if(url===AUTH_BASE+'/threads'&&init.method==='GET')return resp(200,{threads:[]});
    if(url===AUTH_BASE+'/threads'&&init.method==='POST')return resp(201,{threadId:'minor-1'});
    if(/\/turns$/.test(url))return guardianReply();
    return null;
  });
  const profiles=()=>f.calls.filter(c=>c.url===AUTH_BASE+'/profile').length;
  const q=setup(AUTH_CFG(),{fetch:f,profilePollMs:[400]});await q.h.ready;
  await sendText(q,'First question');await new Promise(r=>setTimeout(r,20));
  const afterFirst=profiles();
  await new Promise(r=>setTimeout(r,550));
  assert.equal(profiles(),afterFirst,'no polling while consent is missing');
  consent=false;
  await sendText(q,'Second question');await new Promise(r=>setTimeout(r,20));
  const afterSecond=profiles();
  for(let i=0;i<60&&profiles()<=afterSecond;i++)await new Promise(r=>setTimeout(r,50));
  assert.ok(profiles()>afterSecond,'polling is back once the profile answers 200');
  q.h.destroy();
});
test('30 Nov consent: a later list failure that is not consent_required does not keep the consent note path',async()=>{
  let mode='consent';
  const f=authFetch((url,init)=>{
    if(url===AUTH_BASE+'/threads'&&init.method==='GET')return mode==='consent'?resp(403,{error:'consent_required'}):resp(500,{});
    if(url===AUTH_BASE+'/profile')return resp(200,{memory:{items:[]}});
    return null;
  });
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  mode='down';assert.equal(await q.h.refreshThreads(),false);
  assert.equal(await q.h.refreshProfile(),true);
  assert.doesNotMatch(q.shadow.textContent,/parent or guardian/,'a profile 200 replaces the consent note');
  q.h.destroy();
});
test('30 Nov consent: the guest (no host auth) never calls the thread or profile routes and never shows the consent note',async()=>{
  const calls=[];
  const q=setup({},{fetch:async(url,init)=>{calls.push(url);return okReply('Hello guest');}});
  q.h.open();await sendText(q,'Hi');
  assert.match(q.log.textContent,/Hello guest/);
  assert.ok(calls.every(u=>!/\/threads|\/profile/.test(u)));
  assert.doesNotMatch(q.shadow.textContent,/parent or guardian/);
  q.h.destroy();
});
test('S12 lifecycle: external detach triggers destroy and removes owned window listeners',async()=>{
  const doc=makeDoc(),win=makeWin(1280,800);let observe,disconnected=false;
  win.removeEventListener=(type,fn)=>{win.handlers[type]=(win.handlers[type]||[]).filter(x=>x!==fn);};
  win.MutationObserver=class {constructor(fn){observe=fn;}observe(){}disconnect(){disconnected=true;}};
  const h=W.mount(KEY_CFG(AUTH_CFG()),doc,authFetch(),{win});await h.ready;
  assert.equal(win.handlers.resize.length,1);h.host.isConnected=false;doc.body.removeChild(h.host);observe();
  assert.equal(win.handlers.resize.length,0);assert.equal(disconnected,true);assert.deepEqual(h.history(),[]);
});

test('S12 auth: unpublished memory change retains id for deliberate Retry',async()=>{
  let stale=true;const f=authFetch(url=>url.endsWith('/turns')?(stale?resp(409,{error:'memory_changed'}):okReply('Current answer')):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;await sendText(q,'Keep this attempt');stale=false;await sendText(q,q.input.value);
  const turns=f.calls.filter(c=>c.url.endsWith('/turns'));assert.equal(JSON.parse(turns[0].init.body).clientTurnId,JSON.parse(turns[1].init.body).clientTurnId);q.h.destroy();
});

test('t057 auth: gateway 500 then Retry reuses the id; turn_in_progress 409 says it is still working, not memory changed; then replay succeeds',async()=>{
  let mode='cut';const f=authFetch(url=>url.endsWith('/turns')?(mode==='cut'?resp(500,{error:'proxy'}):mode==='busy'?resp(409,{error:'turn_in_progress'},{'retry-after':'2'}):okReply('Replayed answer')):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;await sendText(q,'Journey map?');
  assert.match(q.log.textContent,/Could not get a reply\. Your question is kept for Retry\./);
  assert.equal(q.input.value,'Journey map?');
  mode='busy';await sendText(q,q.input.value);
  assert.match(q.log.textContent,/still working on your last question/i);
  assert.doesNotMatch(q.log.textContent,/Memory or chat state changed/);
  assert.equal(q.input.value,'Journey map?');assert.equal(byClass(q.shadow,'send').textContent,'Retry');
  mode='ok';await sendText(q,q.input.value);
  const ids=f.calls.filter(c=>c.url.endsWith('/turns')).map(c=>JSON.parse(c.init.body).clientTurnId);
  assert.equal(ids.length,3);assert.equal(new Set(ids).size,1);
  assert.match(q.log.textContent,/Replayed answer/);
  assert.equal(q.h.history().filter(m=>m.kind==='me'&&m.text==='Journey map?').length,1);q.h.destroy();
});
test('E auth: older servers returning thread_on_other_site preserve the draft without resending',async()=>{
  let refused=0;
  const f=authFetch(url=>{if(url.endsWith('/turns')&&url.includes('/threads/owned-1/')){refused++;return resp(409,{error:'thread_on_other_site'});}return null;});
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  await sendText(q,'Which course next?');
  const turns=f.calls.filter(c=>c.url.endsWith('/turns'));
  assert.equal(refused,1);assert.equal(turns.length,1);
  assert.equal(f.calls.filter(c=>c.url===AUTH_BASE+'/threads'&&c.init.method==='POST').length,0);
  assert.match(q.log.textContent,/Earlier[\s\S]*Later[\s\S]*was not sent/);
  assert.equal(q.input.value,'Which course next?');
  assert.equal(byClass(q.shadow,'send').disabled,true);
  await q.h.newThread();
  assert.equal(q.input.value,'Which course next?');
  assert.equal(byClass(q.shadow,'send').disabled,false);
  assert.equal(f.calls.filter(c=>c.url.endsWith('/turns')).length,1);
  q.h.destroy();
});
for (const site of ['PathLynks','Vidysea']) test('E auth: a linked chat directs the student back to '+site+' before sending',async()=>{
  const f=authFetch(url=>url.endsWith('/threads/owned-1')?resp(200,{threadId:'owned-1',readOnlySite:site,turns:[{role:'assistant',text:'Earlier answer'}]}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
  assert.match(q.log.textContent,new RegExp('Earlier answer[\\s\\S]*Continue this conversation on '+site));
  assert.equal(byClass(q.shadow,'send').disabled,true);
  assert.equal(q.input.readOnly,true);
  await sendText(q,'Which course next?');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
  assert.equal(f.calls.filter(c=>c.url.endsWith('/profile')).length,0);
  await q.h.newThread();
  assert.equal(q.input.readOnly,false);
  await sendText(q,'My new question');
  assert.equal(f.calls.filter(c=>c.url.endsWith('/turns')).length,1);
  q.h.destroy();
});
test('t057 auth: a non-busy 409 keeps its own memory-changed text',async()=>{
  const f=authFetch(url=>url.endsWith('/turns')?resp(409,{error:'memory_changed'}):null);
  const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;await sendText(q,'Q');
  assert.match(q.log.textContent,/Memory or chat state changed/);assert.doesNotMatch(q.log.textContent,/still working/i);q.h.destroy();
});

for(const success of [true,false]) test('S13 typing while New chat is opening preserves the new draft; success='+success,async()=>{
 let release,entered;const paused=new Promise(r=>entered=r);
 const f=authFetch((url,init)=>url===AUTH_BASE+'/threads'&&init.method==='POST'?new Promise(r=>{release=r;entered();}):null);
 const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;q.input.value='old draft';
 const opening=q.h.newThread();await paused;q.input.value='new draft while opening';
 release(success?resp(201,{threadId:'owned-2'}):resp(503,{}));assert.equal(await opening,success);
 assert.equal(q.input.value,'new draft while opening');q.h.destroy();
});

test("same-as-chat: a voice crisis shows ONE crisis block, the server's crisis message then the helpline, exactly the shape the text chat uses for an escalated reply", async () => {
  const V = require("../src/voice.js");
  const q = setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" });
  q.h.open();
  let socket;
  class Socket { constructor() { socket = this; this.readyState = 0; } send() {} close() { this.readyState = 3; } }
  const deps = {
    fetch: async () => resp(201, { token: "token.signature", wsUrl: "wss://vc.example.org/stream", expiresAt: "2030-01-01T00:00:00Z", threadId: "owned-thread" }),
    WebSocket: Socket,
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    audio: { capture() { return () => {}; }, close() {} },
  };
  assert.equal(q.h.attachVoice(V, deps), true);
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((resolve) => setImmediate(resolve));
  socket.readyState = 1; socket.onopen();
  const MSG = "I am really sorry you are feeling this way. Tele-MANAS 14416 is free and open 24x7.";
  socket.onmessage({ data: JSON.stringify({ type: "flag", eventId: "e1", reason: "crisis_detected" }) });
  socket.onmessage({ data: JSON.stringify({ type: "state", eventId: "e2", state: "escalated" }) });
  assert.equal(byClass(q.shadow, "crisis").textContent, W.HELP, "the helpline is on screen before the message arrives");
  socket.onmessage({ data: JSON.stringify({ type: "transcript.final", eventId: "e3", role: "assistant", text: MSG }) });
  const blocks = q.shadow.findAll ? q.shadow.findAll((n) => (" " + n.className + " ").indexOf(" crisis ") >= 0) : [byClass(q.shadow, "crisis")];
  assert.equal(blocks.length, 1, "one crisis block, upgraded in place");
  assert.equal(blocks[0].textContent, MSG + "\n" + W.HELP, "the chat's escalated-reply shape: message, newline, helpline");
  assert.equal(q.log.textContent.split(MSG).length - 1, 1, "the message is on screen once");
});

test("followups: a second voice crisis renders its own crisis block (message then helpline) and leaves the first block intact; one block per signal", async () => {
  const V = require("../src/voice.js");
  const q = setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" });
  q.h.open();
  let socket;
  class Socket { constructor() { socket = this; this.readyState = 0; } send() {} close() { this.readyState = 3; } }
  const deps = {
    fetch: async () => resp(201, { token: "token.signature", wsUrl: "wss://vc.example.org/stream", expiresAt: "2030-01-01T00:00:00Z", threadId: "owned-thread" }),
    WebSocket: Socket,
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    audio: { capture() { return () => {}; }, close() {} },
  };
  assert.equal(q.h.attachVoice(V, deps), true);
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((resolve) => setImmediate(resolve));
  socket.readyState = 1; socket.onopen();
  const say = (m) => socket.onmessage({ data: JSON.stringify(m) });
  const blocks = () => q.shadow.findAll((n) => (" " + n.className + " ").indexOf(" crisis ") >= 0).map((n) => n.textContent);
  const M1 = "First crisis message. Tele-MANAS 14416.", M2 = "Second crisis message. Tele-MANAS 14416.";
  say({ type: "flag", eventId: "e1", reason: "crisis_detected" });
  say({ type: "state", eventId: "e2", state: "escalated" });
  assert.deepEqual(blocks(), [W.HELP], "one block for the first signal, helpline alone");
  say({ type: "transcript.final", eventId: "e3", role: "assistant", text: M1 });
  say({ type: "state", eventId: "e4", state: "ok" });
  say({ type: "transcript.final", eventId: "e5", role: "user", text: "again" });
  say({ type: "flag", eventId: "e6", reason: "crisis_detected" });
  say({ type: "state", eventId: "e7", state: "escalated" });
  assert.deepEqual(blocks(), [M1 + "\n" + W.HELP, W.HELP], "the second signal adds a block and does not overwrite the first");
  say({ type: "transcript.final", eventId: "e8", role: "assistant", text: M2 });
  assert.deepEqual(blocks(), [M1 + "\n" + W.HELP, M2 + "\n" + W.HELP], "two blocks, each message then helpline, none duplicated");
  assert.equal(q.log.textContent.split(M2).length - 1, 1, "the second message is on screen once");
});

// ---- T-068: the Stitch layout on what the widget already does (header mark, sheets, answer card, memory card, welcome, loading line, footer) ----

const hasClass = (cls) => (n) => (" " + n.className + " ").indexOf(" " + cls + " ") >= 0;

test("24 Dec the product name: a site that gives no title gets \"Virtual Counsellor\" in the header, the panel and the launcher", () => {
  const cfg = W.parseConfig({ vcKey: "vck_pub_acme_SECRETSECRETSECRET" }, "https://vc.example.org/widget/v1.js");
  assert.equal(cfg.title, "Virtual Counsellor");
  const q = setup({ title: cfg.title });
  assert.equal(q.head.children[1].textContent, "Virtual Counsellor");
  assert.equal(q.panel.getAttribute("aria-label"), "Virtual Counsellor");
  assert.equal(q.bubble.getAttribute("aria-label"), "Open chat: Virtual Counsellor");
  q.h.destroy();
});

test("T-068 header: a round mark sits before the title; an anonymous visitor gets no Past chats / What I remember buttons", () => {
  const q = setup({ voice: true });
  const mark = byClass(q.shadow, "mark");
  assert.ok(mark, "the header has a round mark");
  assert.equal(mark.getAttribute("aria-hidden"), "true", "decorative, so hidden from assistive tech");
  assert.equal(q.head.children[0], mark);
  assert.equal(q.head.children[1].tagName, "H2");
  assert.equal(q.head.children[1].textContent, "Career Counsellor");
  assert.equal(byLabel(q.shadow, "Past chats"), null, "no chat history without a signed-in student");
  assert.equal(byLabel(q.shadow, "What I remember"), null, "no memory without a signed-in student");
  assert.equal(byClass(q.shadow, "sessions").hidden, true);
  assert.equal(byClass(q.shadow, "memory").hidden, true);
});

test("T-068 sheets: signed in, the header adds Past chats and What I remember before the mode toggle; each opens its sheet, one at a time, and closes it again", async () => {
  const q = setup(AUTH_CFG({ voice: true }), { fetch: authFetch() }); await q.h.ready;
  const labels = q.head.findAll((n) => n.tagName === "BUTTON").map((b) => b.attrs["aria-label"]);
  assert.deepEqual(labels, ["Past chats", "What I remember", "My application draft", "Chat mode", "Voice mode", "Open in a new window", "Close chat"]);
  const chats = byLabel(q.shadow, "Past chats"), mem = byLabel(q.shadow, "What I remember");
  const sessions = byClass(q.shadow, "sessions"), facts = () => byClass(q.shadow, "facts");
  assert.equal(chats.type, "button"); assert.equal(mem.type, "button");
  assert.ok(sessions.id); assert.equal(chats.getAttribute("aria-controls"), sessions.id);
  assert.ok(facts().id); assert.equal(mem.getAttribute("aria-controls"), facts().id, "the button names the list it shows and hides, not the box around it");
  assert.equal(chats.getAttribute("aria-expanded"), "false"); assert.equal(sessions.hidden, true);
  assert.equal(mem.getAttribute("aria-expanded"), "false"); assert.equal(facts().hidden, true);
  chats.fire("click");
  assert.equal(sessions.hidden, false); assert.equal(chats.getAttribute("aria-expanded"), "true");
  assert.ok(byLabel(sessions, "Chat history") && byLabel(sessions, "Start new chat"), "the sheet holds the chat list and New chat");
  mem.fire("click");
  assert.equal(facts().hidden, false); assert.equal(mem.getAttribute("aria-expanded"), "true");
  assert.equal(sessions.hidden, true, "opening one sheet closes the other"); assert.equal(chats.getAttribute("aria-expanded"), "false");
  await q.h.refreshProfile();
  assert.equal(facts().hidden, false, "a memory refresh rebuilds the list and keeps the sheet open");
  mem.fire("click");
  assert.equal(facts().hidden, true); assert.equal(mem.getAttribute("aria-expanded"), "false");
  q.h.open();
  chats.fire("pointerdown", { clientX: 900, clientY: 200 });
  q.head.fire("pointermove", { clientX: 100, clientY: 100 });
  assert.equal(q.panel.style.left, undefined, "pressing a sheet button never starts a drag");
  q.h.destroy();
});

test("past chats: a thread with a title is named by it (plain text, capped at 80), one without keeps 'Chat N · date'", async () => {
  const long = "x".repeat(200);
  const f = authFetch((url, init) => (url === AUTH_BASE + "/threads" && init.method === "GET" ? resp(200, { threads: [
    { threadId: "owned-1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z", title: "MS in Germany <b>fees</b>?" },
    { threadId: "owned-3", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" },
    { threadId: "owned-4", createdAt: "2026-10-25T10:00:00Z", lastActivityAt: "2026-10-25T10:00:00Z", title: 42 },
    { threadId: "owned-5", createdAt: "2026-10-24T10:00:00Z", lastActivityAt: "2026-10-24T10:00:00Z", title: long }] }) : null));
  const q = setup(AUTH_CFG({ voice: true }), { fetch: f }); await q.h.ready;
  const list = byLabel(q.shadow, "Chat history");
  const texts = list.findAll((n) => n.tagName === "OPTION").map((o) => o.textContent);
  assert.equal(texts[0], "MS in Germany <b>fees</b>? · 2026-10-27");
  assert.equal(texts[1], "Chat 2 · 2026-10-26");
  assert.equal(texts[2], "Chat 3 · 2026-10-25", "a title that is not a string is ignored");
  assert.equal(texts[3], "x".repeat(80) + " · 2026-10-24");
  q.h.destroy();
});

test("T-068 sheets: when the chats cannot be loaded, or a new chat cannot be started, the Past chats sheet opens by itself so New chat is reachable", async () => {
  const down = authFetch((url, init) => (url === AUTH_BASE + "/threads" && init.method === "GET" ? resp(503, {}) : null));
  const q = setup(AUTH_CFG(), { fetch: down }); assert.equal(await q.h.ready, false);
  assert.equal(byClass(q.shadow, "sessions").hidden, false);
  assert.equal(byLabel(q.shadow, "Past chats").getAttribute("aria-expanded"), "true");
  q.h.destroy();
  const empty = authFetch((url, init) => {
    if (url === AUTH_BASE + "/threads" && init.method === "GET") return resp(200, { threads: [] });
    if (url === AUTH_BASE + "/threads" && init.method === "POST") return resp(503, {});
  });
  const e = setup(AUTH_CFG(), { fetch: empty }); assert.equal(await e.h.ready, false);
  assert.equal(byClass(e.shadow, "sessions").hidden, false);
  e.h.destroy();
});

test("T-068 sheets: the What I remember list is there before the memory has loaded, after a rebuild and during a chat switch, so the open button never points at nothing", async () => {
  const q = setup(AUTH_CFG(), { fetch: authFetch() });
  const mem = byLabel(q.shadow, "What I remember"), facts = () => byClass(q.shadow, "facts");
  // no reply has arrived yet
  assert.ok(facts() && facts().id, "the list exists before the first load");
  assert.equal(mem.getAttribute("aria-controls"), facts().id);
  mem.fire("click");
  assert.equal(mem.getAttribute("aria-expanded"), "true"); assert.equal(facts().hidden, false);
  assert.match(facts().textContent, /^What I remember\s*Not loaded yet\.$/, "an open list is never blank");
  await q.h.ready;
  assert.equal(facts().hidden, false, "still open once the memory has loaded");
  assert.equal(mem.getAttribute("aria-controls"), facts().id, "the rebuilt list keeps the id the button names");
  assert.doesNotMatch(facts().textContent, /Not loaded yet/);
  const list = byLabel(q.shadow, "Chat history");
  list.value = "owned-1"; list.fire("change");
  // the switch has cleared the old chat's memory and its reply is still on the way
  assert.ok(facts(), "the list is still there while the other chat loads");
  assert.equal(mem.getAttribute("aria-controls"), facts().id);
  assert.equal(facts().hidden, false); assert.equal(mem.getAttribute("aria-expanded"), "true");
  assert.match(facts().textContent, /Not loaded yet\./);
  await new Promise((r) => setTimeout(r, 10));
  q.h.destroy();
});

// 23 Dec (row 23): the student's own application draft, a third sheet beside Past chats and What I remember. Made-up facts only.
const DR_BASE = AUTH_BASE + "/drafts";
const drLine = (key, value, from) => ({ key, value, from: from || "typed" });
const drDraft = (over) => Object.assign({ draftId: "d-1", revision: 3, updatedAt: "2026-12-20T10:00:00.000Z",
  lines: [drLine("course", "MSc Data Science", "saved"), drLine("country", "Germany", "saved"), drLine("projects", "Line-following robot", "chat"), drLine("budget", "20 lakh", "typed")],
  documents: [{ name: "passport", status: "ready" }, { name: "transcript", status: "missing" }],
  versions: [{ version: 3, savedAt: "2026-12-20T10:00:00.000Z" }, { version: 2, savedAt: "2026-12-19T10:00:00.000Z" }] }, over || {});
// A small stand-in for the five routes: it keeps the revision, the owner and the one-draft-per-target rule of the real one. `on(sub, method, body)` may answer first.
const drOwner = (n) => String(n).repeat(32);
const drTarget = (lines) => ["course", "university"].map((k) => (lines.find((l) => l.key === k) || { value: "" }).value.toLowerCase().trim()).join("\n");
const drText = (d) => JSON.stringify([d.lines.map((l) => [l.key, l.value]), d.documents]);
function draftWorld(o = {}) {
  const w = { owner: drOwner(1), enabled: true, drafts: o.drafts || [drDraft()], start: o.start || { lines: [], documents: [] }, asks: [], on: o.on || null, turn: o.turn || null };
  const keep = (d) => { w.drafts = [d, ...w.drafts.filter((x) => x.draftId !== d.draftId)]; return resp(200, { draft: d }); };
  const next = (d, lines, documents) => ({ ...d, revision: d.revision + 1, lines, documents, versions: [{ version: d.revision + 1, savedAt: "2026-12-23T10:00:00.000Z" }, ...d.versions].slice(0, 10) });
  w.fetch = authFetch(async (url, init) => {
    if (/\/turns$/.test(url) && w.turn) return w.turn(JSON.parse(init.body));
    if (o.site) { const r = await o.site(url, init); if (r) return r; }
    if (url.indexOf(DR_BASE) !== 0) return null;
    const sub = url.slice(DR_BASE.length), body = init.body ? JSON.parse(init.body) : undefined;
    w.asks.push({ sub, method: init.method, body });
    const custom = w.on && await w.on(sub, init.method, body, w);
    if (custom) return custom;
    if (sub === "" && init.method === "GET") return resp(200, { owner: w.owner, enabled: w.enabled, drafts: w.drafts, start: w.start });
    if (sub === "" && body.owner !== undefined && body.owner !== w.owner) return resp(409, { error: "another_student" });
    const same = sub === "" && !body.draftId && w.drafts.find((d) => drText(d) === drText(body)); if (same) return resp(200, { draft: same });
    const twin = sub === "" && !body.draftId && drTarget(body.lines).trim() && w.drafts.find((d) => drTarget(d.lines) === drTarget(body.lines)); if (twin) return resp(409, { error: "same_target", draft: twin });
    if (sub === "" && !body.draftId) return keep({ draftId: "d-new" + w.drafts.length, revision: 1, updatedAt: "2026-12-23T10:00:00.000Z", lines: body.lines.map((l) => drLine(l.key, l.value)), documents: body.documents, versions: [{ version: 1, savedAt: "2026-12-23T10:00:00.000Z" }] });
    const id = sub === "" ? body.draftId : decodeURIComponent(sub.split("/")[1]), d = w.drafts.find((x) => x.draftId === id);
    if (!d) return resp(404, { error: "not_found" });
    if (init.method === "GET") return resp(200, { draft: d });
    if (/\/delete$/.test(sub)) { w.drafts = w.drafts.filter((x) => x !== d); return resp(200, { deleted: true }); }
    if (body.revision !== d.revision) return resp(409, { error: "changed_elsewhere", draft: d });
    if (/\/restore$/.test(sub)) return keep(next(d, [drLine("course", "MA Design", "typed")], []));
    return keep(next(d, body.lines.map((l) => drLine(l.key, l.value, (d.lines.find((x) => x.key === l.key && x.value === l.value) || {}).from)), body.documents));
  });
  w.saves = () => w.asks.filter((a) => a.sub === "" && a.method === "POST");
  return w;
}
const DR_NAME = /^(?:My application draft|मेरा आवेदन ड्राफ्ट|Mera application draft)$/;
const drBox = (q) => byClass(q.shadow, "draft");
const drHead = (q) => q.head.find((n) => n.tagName === "BUTTON" && DR_NAME.test(n.attrs["aria-label"] || ""));
const drField = (q, key) => drBox(q).find((n) => n.attrs.id === "vc-d-" + key || n.id === "vc-d-" + key);
const drTag = (q, key) => drBox(q).find((n) => n.id === "vc-d-" + key + "-n").textContent;
const drBtn = (q, text) => drBox(q).find((n) => n.tagName === "BUTTON" && n.textContent === text);
const drNote = (q) => byClass(drBox(q), "dnote").textContent;
const drType = (q, key, value) => { const f = drField(q, key); f.value = value; f.fire("input"); };
async function draftUp(world, o = {}) {
  const q = o.site ? siteSetup(o.site, world.fetch, tabSession(), AUTH_CFG()) : setup(AUTH_CFG(o.cfg), Object.assign({ fetch: world.fetch }, o.opts));
  await q.h.ready; q.h.open();
  if (o.open !== false) { drHead(q).fire("click"); await tick(20); }
  return q;
}

test("row 23 draft sheet: opens from the header beside What I remember, one sheet at a time, with every line, where it came from and what is missing", async () => {
  const guest = setup({}); assert.equal(drHead(guest), null, "a visitor without sign-in has no draft"); assert.equal(drBox(guest), null); guest.h.destroy();
  const w = draftWorld(), q = await draftUp(w, { open: false });
  assert.deepEqual(w.asks, [], "nothing is read until the student opens it");
  const head = drHead(q);
  assert.equal(head.getAttribute("aria-expanded"), "false"); assert.equal(head.getAttribute("aria-controls"), drBox(q).id); assert.equal(drBox(q).hidden, true);
  byLabel(q.shadow, "What I remember").fire("click"); head.fire("click");
  assert.equal(byClass(q.shadow, "facts").hidden, true, "the other sheet closes"); assert.equal(drBox(q).hidden, false); assert.equal(head.getAttribute("aria-expanded"), "true");
  assert.match(drBox(q).textContent, /Opening your draft/, "never blank while it loads");
  await tick(20);
  assert.equal(drField(q, "course").value, "MSc Data Science"); assert.equal(drTag(q, "course"), "From your saved details");
  assert.equal(drTag(q, "projects"), "From the chat"); assert.equal(drTag(q, "budget"), "You typed this");
  assert.equal(drField(q, "university").value, ""); assert.equal(drTag(q, "university"), "Missing"); assert.equal(drTag(q, "activities"), "Optional");
  assert.match(drBox(q).textContent, /3 of 12 main lines are filled/);
  assert.match(drBox(q).textContent, /Passport\s*Ready/); assert.match(drBox(q).textContent, /Transcript\s*Missing/); assert.match(drBox(q).textContent, /Resume\s*Not marked/);
  assert.match(drBox(q).textContent, /You submit it yourself on the university's own site/);
  assert.match(drBox(q).textContent, /passport number are filled in on the university's own form/);
  assert.equal(drBox(q).findAll((n) => n.tagName === "BUTTON" && /submit|apply|send/i.test(n.textContent)).length, 0, "nothing here submits");
  for (const f of drBox(q).findAll((n) => n.tagName === "INPUT" || n.tagName === "TEXTAREA")) assert.ok(drBox(q).find((n) => n.tagName === "LABEL" && n.attrs["for"] === f.id), "every field has its own label: " + f.id);
  byLabel(q.shadow, "Past chats").fire("click");
  assert.equal(drBox(q).hidden, true); assert.equal(head.getAttribute("aria-expanded"), "false");
  q.h.destroy();
});

test("row 23 draft sheet: Save sends the sheet once, is off while it saves, and says a version only after the server did", async () => {
  let let_go; const w = draftWorld({ on: (sub, m) => (sub === "" && m === "POST" ? new Promise((r) => { let_go = () => r(null); }) : null) });
  const q = await draftUp(w);
  const save = drBtn(q, "Save"); save.fire("click"); await tick();
  assert.equal(w.saves().length, 0, "with no edit there is nothing to save"); assert.match(drNote(q), /Nothing has changed since version 3/);
  drType(q, "university", "  TU Munich "); assert.equal(drTag(q, "university"), "Edited, not saved yet"); assert.equal(drNote(q), "");
  assert.match(drBox(q).textContent, /4 of 12 main lines/);
  drType(q, "budget", "");
  const cv = drField(q, "resume"); cv.checked = true; cv.fire("change");
  save.fire("click"); save.fire("click"); await tick();
  assert.equal(save.disabled, true); assert.doesNotMatch(drNote(q), /version/); assert.match(drNote(q), /Saving/);
  save.fire("click"); drType(q, "score", "8.1 CGPA"); let_go(); await tick(20);
  assert.equal(w.saves().length, 1, "one press, one save");
  assert.deepEqual(w.saves()[0].body, { owner: drOwner(1), draftId: "d-1", revision: 3,
    lines: [{ key: "course", value: "MSc Data Science" }, { key: "university", value: "TU Munich" }, { key: "country", value: "Germany" }, { key: "projects", value: "Line-following robot" }],
    documents: [{ name: "passport", status: "ready" }, { name: "transcript", status: "missing" }, { name: "resume", status: "ready" }] });
  assert.equal(drNote(q), "Saved, version 4"); assert.equal(save.disabled, false);
  assert.equal(drTag(q, "university"), "You typed this"); assert.equal(drTag(q, "budget"), "Optional", "an emptied line is gone");
  assert.equal(drField(q, "score").value, "8.1 CGPA", "what was typed during the save is kept"); assert.equal(drTag(q, "score"), "Edited, not saved yet");
  w.on = null; save.fire("click"); await tick(20);
  assert.equal(w.saves()[1].body.revision, 4); assert.equal(drNote(q), "Saved, version 5"); q.h.destroy();
});

test("row 23 draft sheet: a failed save keeps the words and never says saved; the next press saves them", async () => {
  for (const [fail, says] of [[() => resp(503, { error: "not_saved" }), /Not saved\. Your edits are still here/], [() => { throw new Error("offline"); }, /Not saved\. Your edits are still here/], [() => resp(429, {}), /wait a few seconds/], [() => resp(401, {}), /sign in again/]]) {
    const w = draftWorld({ on: (sub, m) => (m === "POST" ? fail() : null) }), q = await draftUp(w);
    drType(q, "career_goal", "Work with maps"); drBtn(q, "Save").fire("click"); await tick(20);
    assert.match(drNote(q), says); assert.doesNotMatch(drNote(q), /Saved/); assert.equal(drField(q, "career_goal").value, "Work with maps");
    w.on = null; drBtn(q, "Save").fire("click"); await tick(20);
    assert.equal(drNote(q), "Saved, version 4"); assert.equal(w.drafts[0].lines.find((l) => l.key === "career_goal").value, "Work with maps"); q.h.destroy();
  }
});

test("row 23 draft sheet: unsaved edits are still there after the panel, the sheet or the chat was changed and opened again", async () => {
  const w = draftWorld({ drafts: [drDraft(), drDraft({ draftId: "d-2", revision: 1, lines: [drLine("university", "Aalto")], documents: [], versions: [{ version: 1, savedAt: "2026-12-18T10:00:00.000Z" }] })] }), q = await draftUp(w);
  drType(q, "why_course", "My own reason");
  q.h.close(); q.h.open(); assert.equal(drField(q, "why_course").value, "My own reason");
  drHead(q).fire("click"); assert.equal(drBox(q).hidden, true); drHead(q).fire("click"); await tick(20);
  assert.equal(drField(q, "why_course").value, "My own reason"); assert.equal(drTag(q, "why_course"), "Edited, not saved yet");
  const list = byLabel(drBox(q), "Your drafts"); assert.equal(list.children.length, 2); assert.match(list.children[0].textContent, /^MSc Data Science\b.*Version 3/); assert.match(list.children[1].textContent, /^Aalto/);
  list.value = "d-2"; list.fire("change"); await tick(20);
  assert.equal(drField(q, "university").value, "Aalto"); assert.equal(drField(q, "why_course").value, "", "an edit belongs to its own draft");
  assert.ok(w.asks.some((a) => a.sub === "/d-2" && a.method === "GET"), "the chosen draft is read again");
  const back = byLabel(drBox(q), "Your drafts"); back.value = "d-1"; back.fire("change"); await tick(20);
  assert.equal(drField(q, "why_course").value, "My own reason");
  await q.h.selectThread("owned-1"); assert.equal(drField(q, "why_course").value, "My own reason");
  drBtn(q, "Undo my edits").fire("click"); assert.equal(drField(q, "why_course").value, ""); assert.equal(w.saves().length, 0); q.h.destroy();
});

test("row 23 draft sheet: a draft changed meanwhile is shown beside the edits, and only a second press replaces it", async () => {
  const w = draftWorld(), q = await draftUp(w);
  drType(q, "country", "Austria"); drType(q, "university", "TU Wien");
  w.drafts = [drDraft({ revision: 5, lines: [drLine("course", "MSc Data Science", "saved"), drLine("country", "Finland", "chat"), drLine("intake", "Fall 2027", "chat")] })];
  drBtn(q, "Save").fire("click"); await tick(20);
  assert.match(drNote(q), /changed somewhere else/); assert.doesNotMatch(drNote(q), /^Saved/);
  assert.equal(drField(q, "country").value, "Austria"); assert.match(drBox(q).textContent, /Saved now: Finland/);
  assert.equal(drField(q, "intake").value, "Fall 2027", "a line the student did not touch follows the newer draft"); assert.equal(w.drafts[0].revision, 5, "nothing was replaced");
  drBtn(q, "Save").fire("click"); await tick(20);
  assert.equal(w.saves()[1].body.revision, 5); assert.equal(drNote(q), "Saved, version 6"); assert.doesNotMatch(drBox(q).textContent, /Saved now/);
  assert.equal(w.drafts[0].lines.find((l) => l.key === "intake").value, "Fall 2027");
  // a save whose answer was lost: the server already holds these words, so the sheet says so and no second version is made
  drType(q, "score", "8.4"); let lost = true;
  w.on = (sub, m, body, world) => { if (m !== "POST" || !lost) return null; lost = false; const d = world.drafts[0]; world.drafts = [{ ...d, revision: 7, lines: body.lines.map((l) => drLine(l.key, l.value)) }]; throw new Error("timeout"); };
  drBtn(q, "Save").fire("click"); await tick(20); assert.match(drNote(q), /Not saved/);
  drBtn(q, "Save").fire("click"); await tick(20); assert.equal(drNote(q), "Saved, version 7"); assert.equal(w.drafts[0].revision, 7); q.h.destroy();
});

test("row 23 draft sheet: a line with a personal detail is marked, a full list and saving switched off are said plainly", async () => {
  const w = draftWorld({ on: (sub, m) => (m === "POST" ? resp(400, { error: "not_kept_here", keys: ["my_points"] }) : null) }), q = await draftUp(w);
  drType(q, "my_points", "call me on my number"); drBtn(q, "Save").fire("click"); await tick(20);
  assert.match(drNote(q), /Not saved\. The marked lines/); assert.equal(drField(q, "my_points").getAttribute("aria-invalid"), "true"); assert.equal(drField(q, "course").getAttribute("aria-invalid"), null);
  drType(q, "my_points", "I like maps"); assert.notEqual(drField(q, "my_points").getAttribute("aria-invalid"), "true"); q.h.destroy();
  const many = Array.from({ length: 5 }, (_, i) => drDraft({ draftId: "d-" + i })), f = draftWorld({ drafts: many }), full = await draftUp(f);
  assert.equal(drBtn(full, "New draft"), null, "five is the most"); full.h.destroy();
  const l = draftWorld({ on: (sub, m) => (m === "POST" ? resp(409, { error: "draft_limit" }) : null) }), lim = await draftUp(l);
  drBtn(lim, "New draft").fire("click"); drType(lim, "course", "MA Design"); drBtn(lim, "Save").fire("click"); await tick(20);
  assert.match(drNote(lim), /already keep 5 drafts/); assert.equal(drField(lim, "course").value, "MA Design"); lim.h.destroy();
  const off = draftWorld({ drafts: [] }); off.enabled = false; const o = await draftUp(off);
  assert.match(drBox(o).textContent, /Saving is off here/); assert.equal(drField(o, "course"), null); assert.equal(drBtn(o, "Save"), null); o.h.destroy();
  const old = draftWorld(); old.enabled = false; const k = await draftUp(old); // what was kept before can still be read and deleted
  assert.equal(drField(k, "course").value, "MSc Data Science"); assert.ok(drBtn(k, "Delete this draft")); k.h.destroy();
  const down = draftWorld({ on: () => resp(503, {}) }), d = await draftUp(down);
  assert.match(drBox(d).textContent, /could not be opened/); down.on = null; drBtn(d, "Try again").fire("click"); await tick(20); assert.equal(drField(d, "course").value, "MSc Data Science"); d.h.destroy();
});

test("row 23 draft sheet: a new draft starts with the confirmed details and is not made twice when the first answer is lost", async () => {
  const w = draftWorld({ drafts: [], start: { lines: [drLine("country", "Germany", "saved")], documents: [] } }), q = await draftUp(w);
  assert.equal(drField(q, "country").value, "Germany"); assert.equal(drTag(q, "country"), "From your saved details"); assert.match(drBox(q).textContent, /not saved yet/); assert.equal(drBtn(q, "Delete this draft"), null);
  drType(q, "course", "MSc Robotics"); let lost = true;
  w.on = (sub, m, body, world) => { if (m !== "POST" || !lost) return null; lost = false; world.drafts = [drDraft({ draftId: "d-9", revision: 1, lines: body.lines.map((l) => drLine(l.key, l.value)), documents: body.documents, versions: [{ version: 1, savedAt: "2026-12-23T10:00:00.000Z" }] })]; throw new Error("timeout"); };
  drBtn(q, "Save").fire("click"); await tick(20); assert.match(drNote(q), /Not saved/); assert.deepEqual(w.saves()[0].body, { owner: drOwner(1), revision: 0, lines: [{ key: "course", value: "MSc Robotics" }, { key: "country", value: "Germany" }], documents: [] });
  drBtn(q, "Save").fire("click"); await tick(20); assert.equal(w.saves().length, 1, "the draft that arrived is found, not doubled"); assert.equal(drNote(q), "Saved, version 1"); assert.equal(w.drafts.length, 1);
  drBtn(q, "New draft").fire("click"); drType(q, "country", ""); drBtn(q, "Save").fire("click"); await tick(20); assert.match(drNote(q), /nothing to save yet/i); assert.equal(w.saves().length, 1); q.h.destroy();
});

test("row 23 draft sheet: an earlier version comes back as a new version, never over unsaved edits", async () => {
  const w = draftWorld(), q = await draftUp(w);
  const more = drBtn(q, "Earlier versions"); assert.equal(more.getAttribute("aria-expanded"), "false"); more.fire("click");
  const open = drBtn(q, "Earlier versions"); assert.equal(open.getAttribute("aria-expanded"), "true");
  assert.equal(drBox(q).findAll((n) => n.tagName === "BUTTON" && n.textContent === "Bring back").length, 1, "the version on the screen is not offered");
  drType(q, "score", "9.0"); drBtn(q, "Bring back").fire("click"); await tick(20);
  assert.match(drNote(q), /edits that are not saved/); assert.equal(w.asks.filter((a) => /restore/.test(a.sub)).length, 0);
  drBtn(q, "Undo my edits").fire("click"); const back = drBtn(q, "Bring back"); back.fire("click"); back.fire("click"); await tick(20);
  assert.deepEqual(w.asks.filter((a) => /restore/.test(a.sub)).map((a) => [a.sub, a.body]), [["/d-1/restore", { revision: 3, version: 2 }]]);
  assert.equal(drNote(q), "Version 2 is back. Saved as version 4"); assert.equal(drField(q, "course").value, "MA Design");
  w.on = (sub) => (/restore/.test(sub) ? resp(503, {}) : null); drBtn(q, "Bring back").fire("click"); await tick(20); assert.match(drNote(q), /could not be brought back/); q.h.destroy();
});

test("row 23 draft sheet: Delete asks once, and only a draft the server deleted goes away", async () => {
  const w = draftWorld({ on: (sub) => (/delete/.test(sub) ? resp(503, {}) : null) }), q = await draftUp(w), dels = () => w.asks.filter((a) => /delete/.test(a.sub)).length;
  drBtn(q, "Delete this draft").fire("click"); assert.equal(dels(), 0); assert.match(drBox(q).textContent, /cannot be undone/);
  drBtn(q, "Keep it").fire("click"); assert.equal(drBtn(q, "Yes, delete"), null);
  drBtn(q, "Delete this draft").fire("click"); drBtn(q, "Yes, delete").fire("click"); await tick(20);
  assert.match(drNote(q), /Not deleted/); assert.equal(drField(q, "course").value, "MSc Data Science"); w.on = null;
  if (!drBtn(q, "Yes, delete")) drBtn(q, "Delete this draft").fire("click"); const yes = drBtn(q, "Yes, delete"); yes.fire("click"); yes.fire("click"); await tick(20);
  assert.equal(dels(), 2); assert.equal(drNote(q), "Draft deleted."); assert.equal(drField(q, "course").value, "", "a fresh sheet"); assert.deepEqual(w.drafts, []); q.h.destroy();
  // deleted in another window while edits are open: the words stay, as a new draft
  const g = draftWorld(), e = await draftUp(g); drType(e, "score", "8.8"); g.drafts = []; drBtn(e, "Save").fire("click"); await tick(20);
  assert.match(drNote(e), /no longer exists/); assert.equal(drField(e, "score").value, "8.8"); assert.equal(drField(e, "course").value, "MSc Data Science");
  drBtn(e, "Save").fire("click"); await tick(20); assert.equal(g.saves()[1].body.draftId, undefined); assert.equal(drNote(e), "Saved, version 1"); e.h.destroy();
});

test("row 23 draft sheet: the reply about the draft carries a button that opens it, and an open sheet follows what the chat saved", async () => {
  const w = draftWorld({ turn: () => resp(200, { state: "ok", message: "Saved in your application draft, version 4.", claims: [], sources: [], applicationDraft: { draftId: "d-1" } }) }), q = await draftUp(w, { open: false });
  await sendText(q, "add my robotics project"); await tick(30);
  const go = q.log.find((n) => n.tagName === "BUTTON" && n.textContent === "Open my application draft"); assert.ok(go, "a button on the reply"); assert.equal(w.asks.length, 0);
  go.fire("click"); await tick(20); assert.equal(drBox(q).hidden, false); assert.equal(drHead(q).getAttribute("aria-expanded"), "true"); assert.equal(drField(q, "course").value, "MSc Data Science");
  drType(q, "score", "8.8"); w.drafts = [drDraft({ revision: 4, lines: [drLine("course", "MSc Data Science", "saved"), drLine("activities", "Robotics club", "chat")] })];
  await sendText(q, "add my robotics club"); await tick(30);
  assert.equal(drField(q, "activities").value, "Robotics club"); assert.equal(drField(q, "score").value, "8.8", "the edit stays"); q.h.destroy();
  const none = draftWorld({ turn: () => resp(200, { state: "ok", message: "Hello.", claims: [], sources: [] }) }), n = await draftUp(none, { open: false });
  await sendText(n, "hello"); await tick(30); assert.equal(n.log.find((x) => x.tagName === "BUTTON" && /application draft/.test(x.textContent)), null); n.h.destroy();
  const odd = draftWorld({ turn: () => resp(200, { state: "ok", message: "Hello.", claims: [], sources: [], applicationDraft: { draftId: "../x" } }) }), x = await draftUp(odd, { open: false });
  await sendText(x, "hello"); await tick(30); const b = x.log.find((y) => y.tagName === "BUTTON" && /application draft/.test(y.textContent)); if (b) { b.fire("click"); await tick(20); } assert.ok(odd.asks.every((a) => a.sub === ""), "an id of another shape is never put in an address"); x.h.destroy();
});

test("row 23 draft sheet: a crisis reply is never behind the open sheet, and the edits are still there afterwards", async () => {
  const w = draftWorld({ turn: () => resp(200, { state: "escalated", message: "You are not alone.", claims: [], sources: [] }) }), q = await draftUp(w);
  drType(q, "score", "8.8"); await sendText(q, "a hard day"); await tick(30);
  assert.match(byClass(q.log, "crisis").textContent, /You are not alone[\s\S]*14416/);
  assert.equal(drBox(q).hidden, true); assert.equal(drHead(q).getAttribute("aria-expanded"), "false");
  drHead(q).fire("click"); await tick(20); assert.equal(drField(q, "score").value, "8.8"); q.h.destroy();
});

test("row 23 draft sheet: words of distress on the sheet bring the helpline in front, in three languages, and are never saved", async () => {
  for (const [lang, words, message] of [["en", "I want to end my life", "You are not alone. Please talk to someone now."], ["hi", "मैं मरना चाहता हूँ", "आप अकेले नहीं हैं। कृपया अभी किसी से बात कीजिए।"], ["hi-Latn", "main marna chahta hoon", "Aap akele nahi hain. Kripya abhi kisi se baat kijiye."]]) {
    const T = W.DRAFT_TEXT[lang], hello = { en: "Your draft is here.", hi: "आपका ड्राफ्ट यहाँ है।", "hi-Latn": "Aapka draft yahan hai, aap ise kholkar dekh sakte hain." }[lang];
    const w = draftWorld({ turn: () => resp(200, { state: "ok", message: hello, claims: [], sources: [] }) }), q = await draftUp(w, { open: false }); await sendText(q, "ok"); await tick(30);
    w.on = (sub, m, body) => (sub === "" && m === "POST" && body.lines.some((l) => l.value === words) ? resp(400, { error: "helpline", keys: ["my_points"], message }) : null);
    drHead(q).fire("click"); await tick(20); drType(q, "my_points", words); drType(q, "score", "8.8");
    drBtn(q, T.save).fire("click"); await tick(20);
    const line = byClass(q.log, "crisis"); assert.ok(line, lang + ": the helpline is in the chat"); assert.ok(line.textContent.startsWith(message), line.textContent); assert.match(line.textContent, /14416/);
    assert.equal(drBox(q).hidden, true, lang + ": nothing lies over it"); assert.equal(drHead(q).getAttribute("aria-expanded"), "false");
    assert.equal(w.drafts[0].revision, 3, lang + ": nothing was saved");
    drHead(q).fire("click"); await tick(20);
    assert.equal(drNote(q), W.DRAFT_TEXT[drBox(q).getAttribute("lang")].helped); assert.notEqual(drNote(q), T.notSaved); assert.notEqual(drField(q, "my_points").getAttribute("aria-invalid"), "true", "the words are not marked as a mistake");
    assert.equal(drField(q, "my_points").value, words, lang + ": the student's words are not taken away"); assert.equal(drField(q, "score").value, "8.8");
    drType(q, "my_points", "I like maps"); drBtn(q, W.DRAFT_TEXT[drBox(q).getAttribute("lang")].save).fire("click"); await tick(20);
    assert.equal(w.drafts[0].revision, 4, lang + ": other words are saved as before"); q.h.destroy();
  }
});

test("row 23 draft sheet: a new draft never takes the place of another one, nor of its unsaved edits", async () => {
  // the same course and university: the draft that is there stays as it is, with its edits; the new one keeps its own
  for (const known of [true, false]) {
    const A = drDraft({ lines: [drLine("course", "MSc Robotics"), drLine("university", "TU Munich"), drLine("country", "Germany")] }), w = draftWorld({ drafts: known ? [A] : [drDraft({ draftId: "d-0", lines: [drLine("course", "Law")] })] }), q = await draftUp(w);
    drType(q, "why_course", "My long unsaved reason"); const from = known ? "d-1" : "d-0"; if (!known) w.drafts = [A, ...w.drafts];
    drBtn(q, "New draft").fire("click"); await tick(20); drType(q, "course", "msc robotics"); drType(q, "university", "TU Munich"); drType(q, "country", "Austria");
    for (const press of [1, 2]) {
      drBtn(q, "Save").fire("click"); await tick(20);
      assert.equal(drNote(q), W.DRAFT_TEXT.en.twin, "press " + press); assert.equal(w.drafts.length, known ? 1 : 2); assert.equal(w.drafts[0].revision, 3, "nothing was replaced");
      assert.equal(drField(q, "country").value, "Austria"); assert.equal(drField(q, "why_course").value, "", "still the new draft"); assert.match(drBox(q).textContent, /New draft, not saved yet/);
    }
    const list = byLabel(drBox(q), "Your drafts"); assert.ok(list.children.some((o) => o.value === "d-1"), "the draft that is there can be chosen");
    list.value = from; list.fire("change"); await tick(20); assert.equal(drField(q, "why_course").value, "My long unsaved reason");
    const back = byLabel(drBox(q), "Your drafts"); back.value = ""; back.fire("change"); await tick(20); assert.equal(drField(q, "country").value, "Austria", "the new draft is still in the list with its words");
    drType(q, "course", "MSc Mechatronics"); drBtn(q, "Save").fire("click"); await tick(20); assert.equal(drNote(q), "Saved, version 1"); assert.equal(w.drafts.length, known ? 2 : 3); q.h.destroy();
  }
  // neither names a course or a university: two drafts
  const w = draftWorld({ drafts: [drDraft({ lines: [drLine("country", "Canada", "saved"), drLine("projects", "drone")] })], start: { lines: [drLine("country", "Canada", "saved")], documents: [] } }), q = await draftUp(w);
  drType(q, "why_course", "My long unsaved reason"); drBtn(q, "New draft").fire("click"); await tick(20); drType(q, "country", "Germany"); drType(q, "career_goal", "Robotics");
  drBtn(q, "Save").fire("click"); await tick(20); assert.equal(drNote(q), "Saved, version 1"); assert.equal(drField(q, "projects").value, ""); assert.equal(drField(q, "why_course").value, "");
  assert.deepEqual(w.drafts.map((d) => [d.revision, d.lines.map((l) => l.value)]), [[1, ["Germany", "Robotics"]], [3, ["Canada", "drone"]]]);
  const list = byLabel(drBox(q), "Your drafts"); list.value = "d-1"; list.fire("change"); await tick(20); assert.equal(drField(q, "why_course").value, "My long unsaved reason"); q.h.destroy();
  // the very same words as a draft that is there: that one is shown, with the edits it had
  const s = draftWorld({ drafts: [drDraft({ lines: [drLine("country", "Canada")], documents: [] })], start: { lines: [drLine("country", "Canada", "saved")], documents: [] } }), p = await draftUp(s);
  drType(p, "why_course", "My long unsaved reason"); drBtn(p, "New draft").fire("click"); await tick(20); drBtn(p, "Save").fire("click"); await tick(20);
  assert.equal(s.drafts.length, 1); assert.equal(drField(p, "why_course").value, "My long unsaved reason"); assert.equal(drTag(p, "why_course"), "Edited, not saved yet"); p.h.destroy();
});

test("row 23 draft sheet: on a page with its own login route, another student never sees or saves the words of the first", async () => {
  const portal = () => { const page = sitePage("/dashboard"); page.loc.origin = "https://preprodpathlynks.vidysea.com"; return page; };
  const seen = (q) => drBox(q).findAll((n) => /First student|MSc Data Science/.test((n.value || "") + (n.children && n.children.length ? "" : n.textContent || ""))).length;
  const noChat = (url, init) => (url === AUTH_BASE + "/threads" ? (init.method === "GET" ? resp(200, { threads: [] }) : resp(503, {})) : null); // no chat that could prove the login
  const next = (w) => { w.owner = drOwner(2); w.drafts = [drDraft({ draftId: "s-2", revision: 1, lines: [drLine("course", "BA History")], documents: [], versions: [{ version: 1, savedAt: "2026-12-20T10:00:00.000Z" }] })]; };
  for (const site of [false, true]) for (const how of ["open again", "save", "choose", "delete", "save new"]) {
    const where = (site ? "portal " : "own page ") + how, two = [drDraft(), drDraft({ draftId: "d-2", lines: [drLine("course", "Law")] })], w = draftWorld({ drafts: two, site: noChat }), q = await draftUp(w, site ? { site: portal() } : {});
    if (how === "save new") { drBtn(q, "New draft").fire("click"); await tick(20); }
    drType(q, "my_points", "First student's words"); next(w);
    if (how === "open again") { drHead(q).fire("click"); drHead(q).fire("click"); assert.equal(seen(q), 0, where + ": not even while it loads"); }
    else if (how === "choose") { const list = byLabel(drBox(q), "Your drafts"); list.value = "d-2"; list.fire("change"); }
    else if (how === "delete") { drBtn(q, "Delete this draft").fire("click"); drBtn(q, "Yes, delete").fire("click"); }
    else drBtn(q, "Save").fire("click");
    await tick(30);
    assert.equal(seen(q), 0, where + ": no word of the first student stays"); assert.equal(drField(q, "course").value, "BA History", where + ": the own drafts are shown"); assert.equal(drNote(q), W.DRAFT_TEXT.en.otherLogin, where);
    assert.deepEqual(w.drafts.map((d) => [d.draftId, d.revision]), [["s-2", 1]], where + ": nothing was saved or deleted for the second student");
    drType(q, "score", "7.9"); drBtn(q, "Save").fire("click"); await tick(20); assert.equal(drNote(q), "Saved, version 2", where); assert.equal(w.saves().at(-1).body.owner, drOwner(2));
    assert.equal(JSON.stringify(w.drafts).includes("First student"), false, where); q.h.destroy();
  }
  // an answer that does not say whose list it is proves nothing, and neither does no answer at all: nothing is shown, and nothing can be sent
  const w = draftWorld({ site: noChat }), q = await draftUp(w); drType(q, "my_points", "First student's words"); w.on = () => resp(503, {});
  drHead(q).fire("click"); drHead(q).fire("click"); await tick(20); assert.equal(seen(q), 0); assert.match(drBox(q).textContent, /could not be opened/); assert.equal(byClass(drBox(q), "dbar").hidden, true);
  w.on = null; drBtn(q, "Try again").fire("click"); await tick(20); assert.equal(drField(q, "my_points").value, "First student's words", "the same student has them back");
  w.owner = undefined; drHead(q).fire("click"); drHead(q).fire("click"); await tick(20); assert.equal(drBox(q).findAll((n) => /First student/.test(n.value || "")).length, 0);
  drType(q, "score", "7.9"); drBtn(q, "Save").fire("click"); await tick(20); assert.equal(w.saves().length, 0); assert.match(drNote(q), /Not saved/); q.h.destroy();
});

test("row 23 draft sheet: it speaks the language of the chat, in all three languages with the same texts", async () => {
  const T = W.DRAFT_TEXT, shape = (o) => Object.keys(o).sort().map((k) => k + ":" + (Array.isArray(o[k]) ? o[k].length : (String(o[k]).match(/\{\w+\}/g) || []).sort().join("")));
  assert.deepEqual(Object.keys(T), ["en", "hi", "hi-Latn"]); assert.deepEqual(shape(T.hi), shape(T.en)); assert.deepEqual(shape(T["hi-Latn"]), shape(T.en));
  for (const [k, v] of Object.entries(T.hi)) for (const s of [].concat(v)) assert.match(s.replace(/\{\w+\}/g, ""), /[ऀ-ॿ]/, "Hindi text: " + k);
  for (const [k, v] of Object.entries(T["hi-Latn"])) for (const s of [].concat(v)) assert.doesNotMatch(s, /[ऀ-ॿ]/, "Hinglish text: " + k);
  for (const [said, lang, title, save] of [["आपका ड्राफ्ट यहाँ है।", "hi", "मेरा आवेदन ड्राफ्ट", "सेव करें"], ["Aapka application draft yahan hai, ise kholkar dekh sakte hain.", "hi-Latn", "Mera application draft", "Save karein"], ["Your draft is here.", "en", "My application draft", "Save"]]) {
    const w = draftWorld({ turn: () => resp(200, { state: "ok", message: said, claims: [], sources: [], applicationDraft: { draftId: "d-1" } }) }), q = await draftUp(w, { open: false });
    await sendText(q, "draft"); await tick(30);
    // 27 Dec (S-25): the button in the header stays in the language of the page (English here); the sheet it opens follows the chat.
    assert.equal(drHead(q).getAttribute("aria-label"), "My application draft"); assert.equal(drHead(q).getAttribute("lang"), "en");
    q.log.find((n) => n.tagName === "BUTTON" && n.textContent === T[lang].open).fire("click"); await tick(20);
    assert.equal(drBox(q).getAttribute("lang"), lang); assert.equal(drBox(q).getAttribute("aria-label"), title); assert.ok(drBtn(q, save)); assert.ok(drBox(q).textContent.indexOf(T[lang].rows[0]) >= 0); q.h.destroy();
  }
});

test("row 23 draft sheet: when another student signed in on the site, nothing of the first one is shown or saved", async () => {
  let other = false; const w = draftWorld({ site: (url, init) => (other && url === AUTH_BASE + "/threads" && init.method === "GET" ? resp(200, { threads: [{ threadId: "next-student" }] }) : null) });
  const page = sitePage("/dashboard"); page.loc.origin = "https://preprodpathlynks.vidysea.com";
  const q = await draftUp(w, { site: page }); drType(q, "my_points", "Words of the first student"); other = true;
  drBtn(q, "Save").fire("click"); await tick(30);
  assert.equal(w.saves().length, 0, "not saved for the next student"); assert.equal(drBox(q).hidden, true); assert.doesNotMatch(q.shadow.textContent, /MSc Data Science/);
  assert.equal(drBox(q).findAll((n) => /first student/.test(n.value || "")).length, 0); q.h.destroy();
  // a list that could not be read says nothing about who is signed in: the words stay, nothing is sent
  let down = false; const s = draftWorld({ site: (url, init) => (down && url === AUTH_BASE + "/threads" && init.method === "GET" ? resp(503, {}) : null) });
  const page2 = sitePage("/dashboard"); page2.loc.origin = page.loc.origin; const p = await draftUp(s, { site: page2 }); drType(p, "score", "8.2"); down = true;
  drBtn(p, "Save").fire("click"); await tick(30); assert.equal(s.saves().length, 0); assert.match(drNote(p), /Not saved/); assert.equal(drField(p, "score").value, "8.2"); p.h.destroy();
});

test("row 23 draft sheet: in the live token mode it reads and saves on VC's own paths, and another login on the site ends it, also when no chat could be started", async () => {
 for (const how of ["save", "open again"]) for (const chat of [true, false]) {
  let who = "stu-1", n = 0; const d = draftWorld(), w = dxWorld({ site: () => resp(200, { token: "site.tok.SECRET" + (++n), expiresAt: new Date(DX_T0 + 600000).toISOString(), studentId: who }),
    vc: (url, init) => (url.indexOf(DX_CHAT + "/drafts") === 0 ? d.fetch(AUTH_BASE + url.slice(DX_CHAT.length), init) : url !== DX_CHAT + "/threads" ? null : init.method === "GET" ? resp(200, { threads: [] }) : chat ? null : resp(500, { error: "x" })) });
  const page = sitePage("/dashboard"); page.loc.origin = "https://preprodpathlynks.vidysea.com";
  const q = setup(DX_CFG(), { fetch: w.fetch, location: page.loc, history: page.hist, now: () => w.now }); q.doc.querySelectorAll = () => [];
  await q.h.ready; q.h.open(); drHead(q).fire("click"); await tick(20);
  assert.equal(drField(q, "course").value, "MSc Data Science"); drType(q, "score", "8.2"); drBtn(q, "Save").fire("click"); await tick(20); assert.equal(drNote(q), "Saved, version 4");
  const sent = w.vcCalls().filter((c) => /\/drafts/.test(c.url)); assert.ok(sent.length >= 2); for (const c of sent) { assert.match(c.init.headers.authorization, /^Bearer /); assert.equal(c.init.credentials, "omit"); }
  drType(q, "my_points", "Words of the first student"); if (how === "open again") { drHead(q).fire("click"); assert.equal(drBox(q).hidden, true); }
  who = "stu-2"; (how === "save" ? drBtn(q, "Save") : drHead(q)).fire("click"); await tick(30);
  assert.equal(d.saves().length, 1, how + chat + ": nothing more is saved"); assert.equal(drBox(q).hidden, true, how + chat + ": the sheet closes"); assert.equal(!!drBox(q).find((e) => /MSc Data Science|Words of the first/.test(String(e.value || "") + (e.textContent || ""))), false, how + chat + ": no word of the first student stays"); q.h.destroy();
 }
});

test("row 23 draft sheet (real browser): 320 px wide, dark and light, it fits, reads clearly and keeps the keyboard where it was", async (t) => {
  const browser = await rbLaunch(t); if (!browser) return;
  try {
    for (const [w, h, theme, layout] of [[320, 568, "light", "float"], [320, 568, "dark", "page"], [360, 640, "dark", "float"], [360, 320, "light", "float"], [1280, 800, "light", "float"]]) {
      const where = [w, h, theme, layout].join(" "), { ctx, page, errors } = await rbPage(browser, { w, h });
      try {
        await page.evaluate(rbFixture, { theme, layout, auth: true, voice: true, facts: 2, sheet: "draft", drafts: [drDraft({ lines: [drLine("course", "MScDataScienceAndArtificialIntelligenceWithAVeryLongName".repeat(3)), drLine("why_course", "One\nTwo")] })] });
        const short = h <= 420, g = await page.evaluate(rbGeom); assert.equal(g.inside && g.uncovered && (short || g.formInside), true, where + ": the helpline and the composer stay inside: " + JSON.stringify(g));
        const room = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; return sh.querySelector(".draft").clientHeight - sh.querySelector(".dbar").offsetHeight; });
        assert.ok(room >= (short ? 56 : 120), where + ": room for the lines above the Save bar: " + room);
        const m = await page.evaluate(() => { const sh = window.__h.host.shadowRoot, b = sh.querySelector(".draft"), pr = sh.querySelector(".panel").getBoundingClientRect(), hd = sh.querySelector(".head");
          const kids = [...b.querySelectorAll("button,input,textarea,select,label")].map((n) => n.getBoundingClientRect()).filter((r) => r.width);
          const save = sh.querySelector(".dbar button").getBoundingClientRect(), br = b.getBoundingClientRect();
          return { over: b.scrollWidth - b.clientWidth, out: kids.filter((r) => r.left < pr.left || r.right > pr.right + 0.5).length, headOver: hd.scrollWidth - hd.clientWidth, close: sh.querySelector(".close").getBoundingClientRect().right <= pr.right + 0.5, saveIn: save.bottom <= br.bottom + 1 && save.top >= br.top - 1, small: [...b.querySelectorAll("button,select,input:not([type=checkbox]),textarea")].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height < 34).length }; });
        assert.deepEqual(m, { over: 0, out: 0, headOver: 0, close: true, saveIn: true, small: 0 }, where);
        const seen = await page.evaluate(rbWalk); assert.deepEqual([...seen.rows.filter((r) => r.ratio < 4.5), ...seen.borders.filter((b) => b.ratio < 3 && b.el !== "button.mic")], [], where + ": contrast"); // the light microphone border is the older look, not part of this sheet
        assert.ok(seen.rows.some((r) => /Missing/.test(r.text)));
        // the keyboard: type, press Save with Enter, and the focus is still on Save; then back into the line that was typed in
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector("#vc-d-university").focus()); await page.keyboard.type("Aalto");
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".dbar button").focus()); await page.keyboard.press("Enter"); await page.waitForTimeout(150);
        assert.deepEqual(await page.evaluate(() => { const sh = window.__h.host.shadowRoot; return [sh.querySelector(".dnote").textContent, sh.activeElement && sh.activeElement.textContent, sh.querySelector("#vc-d-university").value, sh.querySelector("#vc-d-why_course").value]; }), ["Saved, version 4", "Save", "Aalto", "One\nTwo"], where);
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector('[aria-label="My application draft"]').click()); const shut = await page.evaluate(rbGeom);
        assert.equal(shut.inside && shut.uncovered && shut.formInside, true, where + ": closed again, the composer is back: " + JSON.stringify(shut));
        assert.deepEqual(errors, [], where);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
});

test("T-077 answer card: exact claims appear once, preserving history, whitespace, references and follow-up order", async () => {
  const first = "Compare tuition.\n  Include the deposit.";
  const second = "Review the dates.";
  const suffix = "\n\nWhich intake?\nNext step";
  for (const texts of [[first], [first, second]]) {
    const message = texts.join(" ") + (texts.length === 1 ? "" : suffix);
    const body = { state: "ok", message,
      claims: texts.map((text, i) => ({ text, status: "verified", sourceIds: [i ? "bad" : "guide"] })),
      sources: [{ id: "guide", title: "Guide", url: "https://example.org/guide" },
        { id: "bad", title: "Notice", url: "javascript:alert(1)" }] };
    const q = setup({}, { fetch: async () => resp(200, body) });
    try {
      q.h.open(); await sendText(q, "How should I compare courses?");
      const card = q.log.findAll(hasClass("bot")).pop();
      assert.equal(q.h.history().at(-1).text, message);
      const rows = byClass(card, "claims").children;
      assert.equal(rows.length, texts.length);
      texts.forEach((text, i) => {
        assert.equal(card.textContent.split(text).length, 2, "claim is present exactly once");
        assert.equal(byClass(rows[i], "ct").textContent, text);
      });
      const guide = byClass(rows[0], "chip");
      assert.equal(guide.href, "https://example.org/guide");
      assert.equal(guide.rel, "noopener noreferrer");
      assert.equal(byClass(card, "src").tagName, "DETAILS");
      assert.ok(!byClass(card, "src").open);
      if (texts.length > 1) {
        assert.equal(byClass(rows[1], "chip").tagName, "SPAN");
        assert.ok(card.textContent.indexOf(suffix) > card.textContent.indexOf(second));
        assert.ok(card.textContent.indexOf(suffix) < card.textContent.indexOf("Sources"));
      }
    } finally { q.h.destroy(); }
  }
});

test("T-077 answer card: differing, partial and unverified messages keep the separate claim and warning", async () => {
  const text = "Fees vary.";
  for (const [message, status] of [[text + " Check first.", "verified"], [text + "\nMore", "verified"],
    ["Fees vary!", "verified"], [text, "unverified"]]) {
    const q = setup({}, { fetch: async () => resp(200, { state: "ok", message, claims: [{ text, status }] }) });
    try {
      q.h.open(); await sendText(q, "What are the fees?");
      const card = q.log.findAll(hasClass("bot")).pop();
      assert.ok(card.textContent.startsWith(message + text));
      assert.equal(byClass(card, "ct").textContent, text);
      if (status === "unverified") assert.equal(byClass(card, "flag").textContent, "Not verified");
    } finally { q.h.destroy(); }
  }
});

test("T-077 answer card: signed live evidence retains its independent display line", async () => {
  const message = "Check your saved programmes.";
  const { q } = shortlistPanel({ restoreTurns: [], reply: { message, claims: [{ text: message, status: "verified" }] } });
  try {
    await q.h.ready; q.h.open(); await sendText(q, "Which university have I shortlisted?");
    const card = q.log.findAll(hasClass("bot")).pop();
    assert.equal(byClass(card, "ct").textContent, message);
    assert.equal(card.children[0].tagName, "DIV");
    assert.equal(byClass(card.children[0], "claims"), null);
  } finally { q.h.destroy(); }
});

test("T-068 answer card: each claim is a row with its own source chips; a web source is a safe link; an unverified claim is tagged; the sources row lists every source", async () => {
  const body = {
    state: "ok", message: "Pick by fit.",
    claims: [
      { text: "Fees vary by college", kind: "fact", sourceIds: ["a", "w", "zz"], status: "verified" },
      { text: "Placement differs by year", kind: "fact", sourceIds: [], status: "unverified" },
      { text: "Bad link claim", kind: "fact", sourceIds: ["j"], status: "attributed" },
    ],
    sources: [{ id: "a", kind: "toc", title: "Course guide" }, { id: "w", kind: "web", title: "AICTE", url: "https://www.aicte-india.org/" }, { id: "j", kind: "web", title: "Bad", url: "javascript:alert(1)" }],
  };
  const q = setup({}, { fetch: async () => resp(200, body) });
  q.h.open(); await sendText(q, "which course?");
  const card = q.log.findAll(hasClass("bot")).pop();
  assert.match(card.textContent, /^Pick by fit\./, "the message leads the card");
  const rows = byClass(card, "claims").children;
  assert.equal(rows.length, 3, "one row per claim");
  const chips = (n) => n.findAll(hasClass("chip"));
  assert.deepEqual(chips(rows[0]).map((c) => [c.tagName, c.textContent, c.href]), [["SPAN", "Course guide", undefined], ["A", "AICTE", "https://www.aicte-india.org/"]], "only the claim's own sources, in its order; an unknown id is dropped");
  const link = chips(rows[0])[1];
  assert.equal(link.target, "_blank"); assert.equal(link.rel, "noopener noreferrer");
  assert.equal(byClass(rows[0], "flag"), null, "a verified claim carries no tag");
  assert.equal(byClass(rows[1], "flag").textContent, "Not verified");
  assert.equal(chips(rows[1]).length, 0);
  assert.equal(byClass(rows[2], "flag"), null);
  assert.deepEqual(chips(rows[2]).map((c) => [c.tagName, c.textContent, c.href]), [["SPAN", "Bad", undefined]], "an unsafe address never becomes a link");
  const src = byClass(card, "src");
  assert.match(src.textContent, /^Sources/);
  // D-165: the Sources list is a native toggle, closed by default, labelled with its count
  assert.equal(src.tagName, "DETAILS");
  assert.equal(src.children[0].tagName, "SUMMARY");
  assert.equal(src.children[0].textContent, "Sources (3)");
  assert.ok(!src.open && !("open" in (src.attrs || {})), "closed until the visitor clicks it");
  assert.deepEqual(chips(src).map((c) => c.textContent), ["Course guide", "AICTE", "Bad"]);
  assert.deepEqual(card.findAll((n) => n.tagName === "A").map((a) => a.href), ["https://www.aicte-india.org/", "https://www.aicte-india.org/"], "the only links are the http(s) source, in its claim row and in the sources row");
  assert.equal(byClass(card, "used"), null, "no profile row when the reply names no profile facts");
});

test("T-068 answer card: the profile facts an answer used are shown as a From your profile row, with where each came from", async () => {
  const f = authFetch((url) => (url.endsWith("/turns") ? resp(200, {
    state: "ok", message: "For Class 12, look at these.", claims: [], sources: [],
    profileFactsUsed: [{ key: "grade", value: "12", source: "pathlynks" }, { key: "preferred_country", value: "India", source: "student-confirmed" }, { key: "", value: "x" }, 7],
  }) : null));
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready;
  await sendText(q, "What should I study?");
  const used = byClass(q.log, "used");
  assert.ok(used, "the row is on the answer");
  assert.match(used.textContent, /^From your profile/);
  assert.deepEqual(used.findAll(hasClass("chip")).map((c) => [c.tagName, c.textContent]), [["SPAN", "Grade: 12 · Pathlynks"], ["SPAN", "Target country: India · you confirmed"]]);
  q.h.destroy();
});

test("T-068 answer card: without a signed-in student there is no From your profile row, even when a reply carries profile facts", async () => {
  const body = { state: "ok", message: "Look at these.", claims: [], sources: [], profileFactsUsed: [{ key: "grade", value: "12", source: "pathlynks" }] };
  const q = setup({}, { fetch: async () => resp(200, body) });
  q.h.open(); await sendText(q, "What should I study?");
  assert.match(q.log.textContent, /Look at these\./, "the answer itself is shown");
  assert.equal(byClass(q.log, "used"), null);
  assert.doesNotMatch(q.log.textContent, /From your profile|grade: 12/);
});

test("T-068 memory (1 Dec redesign): a pending change is one small Save to your profile? card that stays visible while the What I remember list is closed", async () => {
  const q = setup(AUTH_CFG(), { fetch: authFetch() }); await q.h.ready;
  const box = byClass(q.shadow, "memory"), ask = byClass(box, "ask"), facts = byClass(box, "facts");
  assert.ok(ask && facts);
  assert.equal(box.hidden, false); assert.equal(facts.hidden, true);
  assert.equal(facts.find((n) => n === ask), null, "the card is outside the closed list");
  assert.match(ask.textContent, /^Save to your profile\?/);
  assert.match(ask.textContent, /target country: India → Germany/, "a plain label");
  assert.doesNotMatch(ask.textContent, /preferred_country|Reply yes or no|Should I remember/);
  assert.deepEqual(byClass(ask, "ask-body").findAll((n) => n.tagName === "BUTTON").map((b) => [b.textContent, b.attrs["aria-label"]]), [["Save", "Save change to target country"], ["Don't save", "Don't save change to target country"]]);
  assert.equal(box.findAll((n) => (" " + n.className + " ").indexOf(" ask ") >= 0).length, 1, "one card, never a stack");
  assert.match(facts.textContent, /^What I remember/);
  assert.match(facts.textContent, /Target country: India/);
  assert.deepEqual(facts.findAll((n) => n.tagName === "BUTTON").map((b) => b.attrs["aria-label"]), ["Correct target country", "Forget target country"]);
  q.h.destroy();
});

test("3 Dec (Umesh): the Save to your profile? card is a drop-down: its header folds it to one line with a count and an arrow, it stays folded over a refresh, and it goes once nothing is pending", async () => {
  let pending = true;
  const saved = { memory: { items: [{ factId: "fact-1", key: "preferred_country", value: "Germany", status: "confirmed", source: "chat", readOnly: false }] } };
  const f = authFetch((url) => (url === AUTH_BASE + "/profile" && !pending ? resp(200, saved) : null));
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready;
  const box = byClass(q.shadow, "memory");
  const parts = () => { const ask = byClass(box, "ask"); return { ask, head: byClass(ask, "ask-head"), body: byClass(ask, "ask-body") }; };
  let p = parts();
  // it arrives open
  assert.equal(p.head.tagName, "BUTTON", "the header is a real button (keyboard and screen reader)");
  assert.equal(p.head.attrs["aria-expanded"], "true"); assert.equal(p.body.hidden, false);
  assert.ok(p.body.id && p.head.attrs["aria-controls"] === p.body.id, "the header names the list it opens");
  assert.equal(p.head.attrs["aria-label"], "Save to your profile? 1 item");
  assert.equal(byClass(p.head, "ask-n").textContent, "1");
  assert.ok(byClass(p.head, "ask-arrow"), "an arrow shows which way it goes");
  assert.match(p.body.textContent, /target country: India → Germany/);
  // a click on the header folds it: the header line stays, the rows are hidden
  p.head.fire("click");
  assert.equal(p.head.attrs["aria-expanded"], "false"); assert.equal(p.body.hidden, true);
  assert.match(p.ask.textContent, /^Save to your profile\?/);
  // the background refresh rebuilds the card; it must not spring open again
  assert.equal(await q.h.refreshProfile(), true);
  p = parts();
  assert.equal(p.head.attrs["aria-expanded"], "false"); assert.equal(p.body.hidden, true, "still folded after the refresh");
  assert.equal(byClass(p.head, "ask-n").textContent, "1");
  // a second click opens it again
  p.head.fire("click");
  assert.equal(p.head.attrs["aria-expanded"], "true"); assert.equal(p.body.hidden, false);
  // answered: the card goes by itself
  p.head.fire("click"); pending = false;
  byLabel(q.shadow, "Save change to target country").fire("click"); await new Promise((r) => setTimeout(r, 20));
  assert.equal(byClass(box, "ask"), null, "nothing pending, no card");
  // a NEW item later arrives open, even though the last card was folded
  pending = true; assert.equal(await q.h.refreshProfile(), true);
  p = parts();
  assert.equal(p.head.attrs["aria-expanded"], "true"); assert.equal(p.body.hidden, false);
  q.h.destroy();
});

test("3 Dec (review): the header keeps focus after a fold, and the background refresh still brings a new item; a correction being typed still holds the refresh back", async () => {
  const pend = (id, key) => ({ factId: id, key, value: "Germany", status: "proposed", source: "chat", readOnly: false });
  let items = [pend("f1", "preferred_country")];
  const f = authFetch((url) => (url === AUTH_BASE + "/profile" ? resp(200, { memory: { items } }) : null));
  const q = setup(AUTH_CFG(), { fetch: f, profilePollMs: [60] }); await q.h.ready;
  const box = byClass(q.shadow, "memory");
  box.contains = (n) => !!box.find((x) => x === n); // the fake DOM has no contains(); the widget only uses it for this focus check
  const head = () => byClass(byClass(box, "ask"), "ask-head");
  // the answer has arrived; the student folds the card, and the browser leaves focus on the button that was clicked
  await sendText(q, "hello"); await new Promise((r) => setTimeout(r, 5));
  const h1 = head(); h1.fire("click"); q.shadow.activeElement = h1;
  items = [pend("f1", "preferred_country"), pend("f2", "intended_degree")]; // published some seconds after the reply
  await new Promise((r) => setTimeout(r, 120));
  const h2 = head();
  assert.notEqual(h2, h1, "the box was rebuilt");
  assert.equal(byClass(h2, "ask-n").textContent, "2", "the new item is counted");
  assert.equal(h2.attrs["aria-expanded"], "false", "and the card stays folded");
  assert.equal(h2.focused, 1, "focus went back to the header");
  // a student typing in a Correct field: the refresh still waits
  items = items.concat([pend("f3", "intended_major")]);
  await sendText(q, "again"); await new Promise((r) => setTimeout(r, 5));
  const h3 = head(), edit2 = box.find((n) => n.tagName === "INPUT"); q.shadow.activeElement = edit2;
  items = items.concat([pend("f4", "budget")]);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(head(), h3, "not rebuilt under a correction"); assert.equal(byClass(h3, "ask-n").textContent, "3");
  q.h.destroy();
});

test("3 Dec (real browser): the folded save card is one line and gives its room to the conversation; open, its list is capped and scrolls", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const seen = {};
  try {
    for (const [w, h] of [[375, 667], [360, 640], [1280, 800]]) {
      const { ctx, page, errors } = await rbPage(browser, { w, h });
      const label = w + "x" + h;
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 24, pollMs: [600] }); // 6 pending items
        const read = () => page.evaluate(() => { const sh = window.__h.host.shadowRoot, r = (s) => sh.querySelector(s).getBoundingClientRect(), b = sh.querySelector(".ask-body"), a = sh.querySelector(".ask-arrow").getBoundingClientRect();
          return { rows: sh.querySelectorAll(".ask-row").length, memH: r(".memory").height, logH: r(".log").height, headH: r(".ask-head").height, bodyH: b.hidden ? 0 : b.getBoundingClientRect().height, bodyScroll: b.scrollHeight, expanded: sh.querySelector(".ask-head").getAttribute("aria-expanded"), arrow: a.width > 0 && a.height > 0 }; });
        // 14 Dec: on a cramped panel the card now arrives folded (the reply keeps its room); the student opens it with one click
        if ((await read()).expanded === "false") await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".ask-head").click());
        const open = await read();
        assert.equal(open.rows, 6, label + ": six pending items in the fixture"); assert.equal(open.expanded, "true");
        assert.ok(open.bodyH <= 150 && open.bodyScroll > open.bodyH, label + ": the open list is capped and scrolls, got " + open.bodyH + " of " + open.bodyScroll);
        assert.ok(open.headH >= 36, label + ": the header is a full tap target, got " + open.headH); assert.equal(open.arrow, true, label + ": the arrow is drawn");
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".ask-head").click());
        const shut = await read(), g = await page.evaluate(rbGeom);
        assert.equal(shut.expanded, "false"); assert.equal(shut.bodyH, 0);
        assert.ok(shut.memH <= 72, label + ": folded, the card is one line, got " + shut.memH);
        assert.ok(shut.logH >= open.logH + 25, label + ": the conversation gets the room back, " + open.logH + " -> " + shut.logH);
        assert.equal(g.inside, true); assert.equal(g.uncovered, true); assert.equal(g.formInside, true);
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".ask-head").click());
        assert.equal((await read()).expanded, "true", label + ": a second click opens it again");
        // folded with focus on the header: a new item that arrives after the next answer is still counted, and focus stays on the header
        // (the answer comes back first; the student then folds the card; the item is published after that, and the 600 ms poll brings it)
        await page.evaluate(async () => { const sh = window.__h.host.shadowRoot, ta = sh.querySelector("textarea"); ta.value = "hello"; ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true }));
          for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 20)); const ty = sh.querySelector(".typing"); if (ty && ty.hidden && i > 1) break; }
          const hd = sh.querySelector(".ask-head"); hd.focus(); hd.click();
          window.__rb.items = window.__rb.items.concat([{ factId: "late", key: "late_item", value: "x", status: "proposed", source: "chat", readOnly: false }]);
          await new Promise((r) => setTimeout(r, 1100)); });
        const late = await page.evaluate(() => { const sh = window.__h.host.shadowRoot; return { n: sh.querySelector(".ask-n").textContent, expanded: sh.querySelector(".ask-head").getAttribute("aria-expanded"), onHead: sh.activeElement === sh.querySelector(".ask-head") }; });
        assert.deepEqual(late, { n: "7", expanded: "false", onHead: true }, label + ": the late item is counted while the header holds focus");
        assert.deepEqual(errors, [], label + ": no page error");
        seen[label] = { open: [Math.round(open.logH), Math.round(open.memH)], folded: [Math.round(shut.logH), Math.round(shut.memH)] };
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  t.diagnostic("SAVE-CARD [conversation, memory box] px " + JSON.stringify(seen));
});

test("14 Dec (live, Vidysea dev): a save card published after the reply never hides that reply; on a short panel it arrives folded", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const seen = {};
  try {
    for (const [w, h, layout] of [[375, 667], [360, 640], [1280, 800], [1280, 800, "page"]]) {
      const { ctx, page, errors } = await rbPage(browser, { w, h });
      const label = (layout || "float") + " " + w + "x" + h;
      try {
        // one saved fact, no card yet; two long answers so the conversation scrolls, and it sits at its newest line
        await page.evaluate(rbFixture, { auth: true, facts: 1, pollMs: [600], layout, send: layout === "page" ? ["long one", "long two", "long three", "long four", "long five"] : ["long one", "long two"] });
        const read = () => page.evaluate(() => { const sh = window.__h.host.shadowRoot, log = sh.querySelector(".log"), lr = log.getBoundingClientRect();
          const bots = [...log.querySelectorAll(".bot")].filter((m) => /END-OF-REPLY/.test(m.textContent)), last = bots[bots.length - 1];
          const rg = document.createRange(), tn = last && [...last.querySelectorAll("*"), last].map((n) => [...n.childNodes]).flat().find((n) => n.nodeType === 3 && /END-OF-REPLY/.test(n.data));
          let endVisible = false;
          if (tn) { const i = tn.data.indexOf("END-OF-REPLY"); rg.setStart(tn, i); rg.setEnd(tn, i + 12); const r = rg.getBoundingClientRect(); endVisible = r.height > 0 && r.top >= lr.top - 0.5 && r.bottom <= lr.bottom + 0.5; }
          const ask = sh.querySelector(".ask-head");
          return { scrolls: log.scrollHeight > log.clientHeight, gap: Math.round(log.scrollHeight - log.scrollTop - log.clientHeight), endVisible, logH: Math.round(lr.height), card: !!ask, expanded: ask ? ask.getAttribute("aria-expanded") : null }; });
        // CHANGED ON PURPOSE (28 Dec): a reply taller than the window opens at its first line, so the student reads down to its end first.
        await page.evaluate(async () => { const log = window.__h.host.shadowRoot.querySelector(".log"); log.scrollTop = log.scrollHeight; await new Promise((r) => setTimeout(r, 60)); });
        const before = await read();
        assert.equal(before.scrolls, true, label + ": the fixture conversation scrolls"); assert.equal(before.card, false, label + ": no card yet");
        assert.equal(before.endVisible, true, label + ": the newest reply's last words are on screen before the card");
        // the server publishes two pending items some seconds after the reply (as on the live site); the poll brings them
        await page.evaluate(async () => { window.__rb.items = window.__rb.items.concat([{ factId: "p1", key: "preferred_country", value: "Germany", status: "proposed", source: "chat", readOnly: false }, { factId: "p2", key: "intended_degree", value: "Master", status: "proposed", source: "chat", readOnly: false }]); await new Promise((r) => setTimeout(r, 1100)); });
        const after = await read();
        assert.equal(after.card, true, label + ": the save card is there");
        assert.ok(after.gap <= 2, label + ": the conversation stays at its newest line, " + after.gap + " px short");
        assert.equal(after.endVisible, true, label + ": the newest reply's last words are still on screen");
        if (after.expanded === "true") assert.ok(after.logH >= 160, label + ": an open card leaves at least 160 px of conversation, got " + after.logH);
        if (w === 1280 && layout === "page") assert.equal(after.expanded, "true", label + ": with room to spare the card still arrives open (3 Dec)");
        assert.deepEqual(errors, [], label + ": no page error");
        seen[label] = { before: before.logH, after: after.logH, expanded: after.expanded };
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  t.diagnostic("SAVE-CARD-AFTER-REPLY " + JSON.stringify(seen));
});

test("29 Dec: a save card that lands before the browser has told the widget of the student's last scroll still keeps the newest line on screen", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  try {
    const { page, errors } = await rbPage(browser, { w: 375, h: 667 });
    await page.evaluate(rbFixture, { auth: true, facts: 1, pollMs: [600], send: ["long one", "long two"] });
    const end = await page.evaluate(async () => {
      const sh = window.__h.host.shadowRoot, log = sh.querySelector(".log"), wait = (ms) => new Promise((r) => setTimeout(r, ms)), told = new Promise((r) => log.addEventListener("scroll", r, { once: true }));
      log.scrollTop = 0; await told; await wait(30); // the widget knows: not at the newest line
      sh.addEventListener("scroll", (e) => e.stopImmediatePropagation(), true); // a busy phone: the notice of the next scroll has not come yet
      log.scrollTop = log.scrollHeight;
      window.__rb.items = window.__rb.items.concat([{ factId: "p1", key: "preferred_country", value: "Germany", status: "proposed", source: "chat", readOnly: false }]);
      for (let i = 0; i < 100 && !sh.querySelector(".ask-head"); i++) await wait(50);
      await wait(50);
      return { card: !!sh.querySelector(".ask-head"), top: Math.round(log.scrollTop), gap: Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) };
    });
    assert.equal(end.card, true); assert.ok(end.gap <= 2, "the conversation stays at its newest line, " + end.gap + " px short");
    assert.deepEqual(errors, []);
    const two = await rbPage(browser, { w: 375, h: 667 }); // a student who is reading older messages is not moved
    await two.page.evaluate(rbFixture, { auth: true, facts: 1, pollMs: [600], send: ["long one", "long two"] });
    const up = await two.page.evaluate(async () => { const sh = window.__h.host.shadowRoot, log = sh.querySelector(".log"), wait = (ms) => new Promise((r) => setTimeout(r, ms)), told = new Promise((r) => log.addEventListener("scroll", r, { once: true })); log.scrollTop = 0; await told; await wait(30);
      window.__rb.items = window.__rb.items.concat([{ factId: "p1", key: "preferred_country", value: "Germany", status: "proposed", source: "chat", readOnly: false }]);
      for (let i = 0; i < 100 && !sh.querySelector(".ask-head"); i++) await wait(50);
      await wait(50); return { card: !!sh.querySelector(".ask-head"), top: log.scrollTop }; });
    assert.deepEqual(up, { card: true, top: 0 });
  } finally { await browser.close(); }
});

test("14 Dec (live, Vidysea dev, 674 px window): a save card built while the chat was closed arrives folded on a cramped panel when the chat opens; a student's own open or fold is kept", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const seen = {};
  try {
    for (const [w, h, layout] of [[375, 667], [360, 640], [1280, 674], [1280, 800, "page"]]) {
      const { ctx, page, errors } = await rbPage(browser, { w, h });
      const label = (layout || "float") + " " + w + "x" + h;
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 24, pollMs: [600], layout, noOpen: true }); // 6 pending items, chat closed
        await page.evaluate(() => new Promise((r) => setTimeout(r, 700)));
        const read = () => page.evaluate(() => { const sh = window.__h.host.shadowRoot, hd = sh.querySelector(".ask-head");
          return { card: !!hd, expanded: hd ? hd.getAttribute("aria-expanded") : null, logH: Math.round(sh.querySelector(".log").getBoundingClientRect().height) }; });
        assert.equal((await read()).card, true, label + ": the card was built while the chat was closed");
        await page.evaluate(() => window.__h.open());
        const shown = await read();
        if (shown.expanded === "true") assert.ok(shown.logH >= 160, label + ": an open card leaves at least 160 px of conversation, got " + shown.logH);
        if (layout === "page") assert.equal(shown.expanded, "true", label + ": with room to spare the card still arrives open (3 Dec)");
        else assert.equal(shown.expanded, "false", label + ": on the floating panel the card arrives folded");
        // a sent turn brings the 600 ms profile poll, which rebuilds the card; the test counts the profile reads to prove the rebuild ran
        const turn = () => page.evaluate(async () => { const sh = window.__h.host.shadowRoot, ta = sh.querySelector("textarea"), n = window.__rb.profileReads || 0;
          ta.value = "hello"; ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true }));
          for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 20)); const ty = sh.querySelector(".typing"); if (ty && ty.hidden && i > 1) break; }
          await new Promise((r) => setTimeout(r, 1100)); return (window.__rb.profileReads || 0) - n; });
        const click = () => page.evaluate(() => window.__h.host.shadowRoot.querySelector(".ask-head").click());
        // the student opens it (on the floating panel) and it stays open over a real rebuild, even on a cramped panel
        if (shown.expanded === "false") {
          await click(); assert.equal((await read()).expanded, "true", label + ": one click opens it");
          assert.ok(await turn() >= 1, label + ": the profile was read again after the turn (a rebuild ran)");
          assert.equal((await read()).expanded, "true", label + ": the student's own open survives a rebuild");
        }
        // the student folds it, and it stays folded over a real rebuild (on the page layout it had arrived open)
        await click(); assert.equal((await read()).expanded, "false", label + ": one click folds it");
        assert.ok(await turn() >= 1, label + ": a second rebuild ran");
        assert.equal((await read()).expanded, "false", label + ": the student's own fold survives a rebuild");
        // nothing pending: the card goes, and the student's earlier choice is forgotten; the next new item arrives open, or folded when cramped
        await page.evaluate(() => { window.__rb.items = window.__rb.items.map((it) => Object.assign({}, it, { status: "confirmed" })); });
        await turn(); assert.equal((await read()).card, false, label + ": with nothing pending there is no card");
        await page.evaluate(() => { window.__rb.items = window.__rb.items.concat([{ factId: "n1", key: "preferred_country", value: "Germany", status: "proposed", source: "chat", readOnly: false }]); });
        await turn(); const again = await read();
        assert.equal(again.card, true, label + ": the new item brings the card back");
        assert.equal(again.expanded, layout === "page" ? "true" : "false", label + ": the new card follows the room rule, not the old choice");
        if (again.expanded === "true") assert.ok(again.logH >= 160, label + ": an open card leaves at least 160 px, got " + again.logH);
        assert.deepEqual(errors, [], label + ": no page error");
        seen[label] = shown;
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  t.diagnostic("SAVE-CARD-ON-REVEAL " + JSON.stringify(seen));
});

test("T-068 memory: an empty memory says so in the list, and a memory that cannot be read is said outside the closed list", async () => {
  let fail = false;
  const f = authFetch((url) => (url.endsWith("/profile") ? (fail ? resp(503, {}) : resp(200, { memory: { items: [] } })) : null));
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready;
  const box = byClass(q.shadow, "memory");
  assert.match(byClass(box, "facts").textContent, /Nothing saved yet\./);
  assert.equal(byClass(box, "ask"), null, "nothing to ask about");
  fail = true; assert.equal(await q.h.refreshProfile(), false);
  assert.match(byClass(box, "asks").textContent, /Memory unavailable/);
  assert.doesNotMatch(byClass(box, "facts").textContent, /Memory unavailable/);
  q.h.destroy();
});

test("T-068 welcome: the first open shows one welcome card that names the Virtual Counsellor and says it is an AI that can make mistakes", () => {
  const q = setup();
  q.h.open();
  const w = byClass(q.log, "welcome");
  assert.ok(w, "the greeting is a welcome card");
  assert.match(w.textContent, /Virtual Counsellor/);
  assert.match(w.textContent, /\bAI\b/);
  assert.match(w.textContent, /mistakes/);
  assert.doesNotMatch(w.textContent, /AI (career )?counsellor/i, "the product name is Virtual Counsellor");
  assert.deepEqual(q.h.history().map((m) => m.kind), ["bot"], "still one ordinary history line");
  q.close.fire("click"); q.h.open();
  assert.equal(q.log.findAll(hasClass("welcome")).length, 1, "shown once, not on every open");
});

test("T-068 loading: while an answer is on its way the typing indicator also says so in words; another wait uses a neutral line", async () => {
  let finish;
  const q = setup({}, { fetch: () => new Promise((r) => { finish = r; }) });
  q.h.open(); await sendText(q, "which course?");
  const t = byClass(q.log, "typing");
  assert.equal(t.hidden, false); assert.equal(t.getAttribute("role"), "status");
  assert.equal(t.findAll((n) => n.tagName === "I").length, 3, "the three dots stay");
  assert.match(t.textContent, /Looking for a sourced answer/);
  assert.equal(q.log.children[q.log.children.length - 1], t, "still the last line of the log");
  finish(okReply("Done.")); await new Promise((r) => setTimeout(r, 5));
  assert.equal(t.hidden, true);
  let release;
  const f = authFetch((url) => (url.endsWith("/decision") ? new Promise((r) => { release = r; }) : null));
  const a = setup(AUTH_CFG(), { fetch: f }); await a.h.ready;
  byLabel(a.shadow, "Don't save change to target country").fire("click"); await new Promise((r) => setTimeout(r, 5));
  const at = byClass(a.log, "typing");
  assert.equal(at.hidden, false);
  assert.doesNotMatch(at.textContent, /sourced answer/, "saving a memory choice is not looking for an answer");
  assert.match(at.textContent, /One moment/);
  release(resp(200, {})); await new Promise((r) => setTimeout(r, 10)); a.h.destroy();
});

test("T-068 footer: two lines, the north-star line and the helpline with 14416 and 112, for anonymous and signed-in alike", async () => {
  const q = setup();
  const foot = byClass(q.shadow, "foot");
  assert.equal(foot.children.length, 2);
  assert.match(foot.children[0].textContent, /^AI assists\. The student decides\./);
  assert.match(foot.children[0].textContent, /Not a substitute for a counsellor\./, "the earlier disclaimer is kept");
  assert.equal(foot.children[1].textContent, "In distress? " + W.HELP);
  assert.match(foot.children[1].textContent, /14416.*112/);
  assert.equal(W.FOOTER, foot.children[0].textContent + "\n" + foot.children[1].textContent);
  const a = setup(AUTH_CFG(), { fetch: authFetch() }); await a.h.ready;
  assert.match(byClass(a.shadow, "foot").textContent, /14416.*112/);
  a.h.destroy();
  // Seen in a real browser at 360 px: an open What I remember sheet pushed the helpline line out of the panel.
  // The memory box gives way (it scrolls); the footer and the composer do not.
  const raw = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  // T-SI-1: the memory box shrinks 1.5 times as fast as the conversation, so the two share the free height.
  assert.match(raw, /"\.memory\{flex:0 1\.5 auto;min-height:0;[^}]*overflow-y:auto/);
  assert.match(raw, /"\.foot\{flex:none;/);
  assert.match(raw, /"form\{flex:none;/);
  // F1 (source-text pins only; the geometry itself is measured by the real-browser test at the end of this file): on a short viewport
  // the fixed rows tighten and the two sheets shrink and scroll, and the footer keeps its 28 px side padding (the resize grip sits in the corner).
  const short = /"@media \(max-height:420px\)\{(.*)\}"/.exec(raw);
  assert.ok(short, "the short-viewport rules are found");
  assert.match(short[1], /\.foot\{padding:3px 28px 4px;line-height:1\.3\}/);
  assert.match(short[1], /\.sessions\{flex:0 1 auto;min-height:0;overflow-y:auto/);
  assert.match(short[1], /\.memory\{min-height:0\}/);
  assert.doesNotMatch(short[1], /\.foot\{[^}]*display:none/, "the helpline is never hidden to make room");
});

test("T-068 tap targets: Close, the new-window button, the text box, Send and the mic keep the 44 px they had in v1.1.0, also at phone width", () => {
  const raw = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  assert.match(raw, /"\.pop,\.close\{width:44px;height:44px\}"/);
  assert.match(raw, /"textarea\{[^}]*;height:44px/);
  assert.match(raw, /"\.send\{[^}]*min-height:44px/);
  assert.match(raw, /"\.mic\{[^}]*min-width:44px;min-height:44px/);
  assert.match(raw, /"\.mode\{min-height:36px/, "the Chat | Voice toggle keeps its v1.1.0 height");
  const phone = /"@media \(max-width:480px\)\{(.*)\}"/.exec(raw);
  assert.ok(phone, "the phone-width rules are found");
  assert.doesNotMatch(phone[1], /\.(pop|close)[^{}]*\{[^}]*(width|height):/, "the phone-width rules do not shrink Close or the new-window button");
  assert.match(phone[1], /\.head\.full \.hbtn\{width:34px\}/, "only the two sheet buttons narrow at phone width");
});

test("T-068 theme: the default colour is Vidysea navy, a partner colour still overrides it, and no font or stylesheet is fetched", () => {
  assert.equal(W.parseConfig({}, "https://vc.example.org/widget/vc-widget.v1.js").color, "#0a1e44");
  const q = setup({ color: "#0a7" });
  const rootEl = byClass(q.shadow, "root");
  assert.equal(rootEl.style._p["--c"], "#0a7");
  assert.equal(rootEl.style._p["--ct"], W.contrastText("#0a7"));
  const raw = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  assert.doesNotMatch(raw, /@import|@font-face|fonts\.g|<link/i, "W1: no external dependency");
  assert.match(raw, /#3cb2fb/i, "the sky accent of the live site");
  assert.match(raw, /#5b6bff[^;]*#8b5cf6/i, "the Pathlynks gradient");
});

// T-068 fix cycle 1 (F1): the helpline footer must stay inside the panel on a short viewport. The stand-in document above has no layout
// engine, so this test drives a real browser through the playwright package when one resolves here (from this folder upward) and a
// browser can be started (installed Chrome, else the bundled Chromium). With no playwright or no browser it SKIPS with the reason
// (it never passes without measuring). It installs and downloads nothing.
test("T-068 footer geometry (real browser): the helpline (14416 / 112) is fully inside the panel and not covered at short viewport heights", async (t) => {
  let browser;
  try {
    const pw = require("playwright");
    try { browser = await pw.chromium.launch({ channel: "chrome", headless: true }); }
    catch (e1) { browser = await pw.chromium.launch({ headless: true }); }
  } catch (e) { t.skip("no playwright or no browser here, geometry not measured: " + String(e && e.message).split("\n")[0]); return; }
  const SRC = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "vc-widget.js"), "utf8");
  const inPage = async (spec) => {
    const BASE = "/api/v1/student/ai-counsellor/vc";
    const rs = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
    const items = [];
    for (let i = 0; i < 12; i++) items.push({ factId: "f" + i, key: "interest_" + i, value: "A fairly long remembered value number " + i, status: "confirmed", source: "chat", readOnly: false });
    const threads = [{ threadId: "t1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }, { threadId: "t2", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" }];
    const fx = async (url, init) => {
      if (url === BASE + "/profile") return rs(200, { memory: { items } });
      if (url === BASE + "/threads" && init.method === "GET") return rs(200, { threads });
      if (url.indexOf(BASE + "/threads/") === 0 && !/turns$/.test(url)) return rs(200, { threadId: "t1", turns: [] });
      return rs(200, { state: "ok", message: "Hello", claims: [], sources: [] });
    };
    const auth = spec.kind === "auth-chats" || spec.kind === "auth-mem";
    const cfg = auth
      ? { ok: true, errors: [], mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE }, title: "Career Counsellor", color: "#0a1e44", voice: false, site: "" }
      : { ok: true, errors: [], mode: "key", key: "vck_demo_key", turnUrl: "http://127.0.0.1:1/v1/public/chat/turns", title: spec.kind === "longtitle" ? "A very long counsellor title that goes on and on and on" : "Career Counsellor", color: "#0a1e44", voice: spec.kind === "voice", site: "demo" };
    const h = window.VCWidget.mount(cfg, document, fx);
    if (auth) await h.ready;
    h.open();
    const sh = h.host.shadowRoot;
    if (spec.kind === "voice") { h.attachVoice({ create() { return { state: () => "idle", start() {}, stop() {} }; } }); h.setMode("voice"); }
    if (spec.kind === "auth-chats") sh.querySelector('[aria-label="Past chats"]').click();
    if (spec.kind === "auth-mem") sh.querySelector('[aria-label="What I remember"]').click();
    await new Promise((r) => setTimeout(r, 300));
    const panel = sh.querySelector(".panel"), help = sh.querySelector(".foot .help"), form = sh.querySelector("form");
    const pr = panel.getBoundingClientRect(), fr = form.getBoundingClientRect();
    const rg = document.createRange(); rg.selectNodeContents(help); const lines = Array.from(rg.getClientRects()); const hr = { top: Math.min(...lines.map((l) => l.top)), bottom: Math.max(...lines.map((l) => l.bottom)), left: Math.min(...lines.map((l) => l.left)), right: Math.max(...lines.map((l) => l.right)) }; // the rectangle of the TEXT lines, not the block box around them
    const top = pr.top + panel.clientTop, bottom = top + panel.clientHeight, left = pr.left + panel.clientLeft, right = left + panel.clientWidth;
    const pts = [];
    for (const l of lines) pts.push([l.left + 1, l.top + 1], [l.right - 1, l.top + 1], [l.left + 1, l.bottom - 1], [l.right - 1, l.bottom - 1], [(l.left + l.right) / 2, (l.top + l.bottom) / 2]);
    return {
      out: +(hr.bottom - bottom).toFixed(1),
      inside: hr.top >= top - 0.5 && hr.bottom <= bottom + 0.5 && hr.left >= left - 0.5 && hr.right <= right + 0.5 && hr.bottom <= window.innerHeight + 0.5,
      uncovered: pts.every(([x, y]) => { const e = sh.elementFromPoint(x, y); return !!(e && (e === help || help.contains(e))); }),
      text: /14416/.test(help.textContent) && /112/.test(help.textContent),
      formInside: fr.top >= top - 0.5 && fr.bottom <= bottom + 0.5,
      logH: sh.querySelector(".log").getBoundingClientRect().height,
    };
  };
  const bad = [];
  let logAtPhone = 0;
  try {
    const kinds = ["anon", "voice", "longtitle", "auth-chats", "auth-mem"];
    const sizes = [[360, 300], [360, 320], [360, 340], [360, 345], [360, 400], [360, 640], [400, 320], [400, 340], [480, 320], [480, 340]];
    for (const kind of kinds) for (const [w, h] of sizes) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.addInitScript(() => { window.__vcWidgetMounted = true; });
      await page.setContent("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'></head><body style='margin:0'></body></html>");
      await page.addScriptTag({ content: SRC });
      const m = await page.evaluate(inPage, { kind });
      await ctx.close();
      if (!(m.inside && m.uncovered && m.text && m.formInside)) bad.push(kind + " " + w + "x" + h + " " + JSON.stringify(m));
      if (kind === "anon" && w === 360 && h === 640) logAtPhone = m.logH;
    }
  } finally { await browser.close(); }
  assert.deepEqual(bad, [], "the helpline or the composer left the panel (or was covered) at these sizes");
  assert.ok(logAtPhone >= 312, "the conversation at 360x640 keeps at least the 312 px it had before the fix, got " + logAtPhone);
});

// ======================================================================================================
// T-073 (widget-extras): the real-browser instrument. Everything below that says "(real browser)" drives Chrome (or the bundled Chromium)
// through the playwright package that resolves from this folder upward. With no playwright or no browser a test SKIPS with the reason and proves
// nothing (a PASS needs 0 skipped). Nothing is installed or downloaded. The in-page functions between the two markers are serialised into the
// page, so each is self-contained.
// ======================================================================================================
const FSX = require("node:fs"), PATHX = require("node:path");
const WIDGET_PATH = PATHX.join(__dirname, "..", "src", "vc-widget.js");
const WIDGET_SRC = () => FSX.readFileSync(WIDGET_PATH, "utf8");

async function rbLaunch(t) {
  try {
    const pw = require("playwright");
    try { return await pw.chromium.launch({ channel: "chrome", headless: true }); }
    catch (e1) { return await pw.chromium.launch({ headless: true }); }
  } catch (e) { t.skip("no playwright or no browser here, nothing measured: " + String(e && e.message).split("\n")[0]); return null; }
}

// One page: a blank document with the widget script injected (it does not auto-mount: __vcWidgetMounted is set first).
async function rbPage(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, colorScheme: o.scheme || "light", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.message)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => { window.__vcWidgetMounted = true; });
  await page.setContent("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'></head><body style='margin:0'></body></html>");
  await page.addScriptTag({ content: o.src || WIDGET_SRC() });
  return { ctx, page, errors };
}

// RB-FIXTURE-BEGIN
// Mounts the widget in the page with a fixture fetch. spec: theme, layout, auth (signed in through a proxy), facts (a number, "hostile", or an items array),
// color, title, voice, send (texts typed and sent in order), sheet ("mem" | "chats"), memFail, noOpen, settle (ms).
const rbFixture = async function (spec) {
  spec = spec || {};
  const BASE = "/api/v1/student/ai-counsellor/vc";
  const rs = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
  const hostile = [
    ['<img src=x onerror="window.__x=1">', "<script>window.__x=2</script>"],
    ["note_two", "</text><circle r=999 />"],
    ["note_three", '"><svg onload=1>'],
    ["link_a", "javascript:alert(1)"],
    ["link_b", "https://evil.test/"],
    ["nul", "\u0000"],
    ["amp", "&amp;"],
    ["k".repeat(200), "12th"],
    ["emoji", "\u{1F600}".repeat(40)],
    ["भाषा", "मुझे इंजीनियरिंग पसंद है"],
    ["WWWWWWWWWWWWWW", "WWWWWWWWWWWWWW"],
  ];
  const itemsFor = (f) => {
    if (Array.isArray(f)) return f;
    if (f === "hostile") return hostile.map((kv, i) => ({ factId: "f" + i, key: kv[0], value: kv[1], status: i % 3 === 2 ? "proposed" : "confirmed", source: "chat", readOnly: false }));
    const out = [];
    for (let i = 0; i < (f || 0); i++) out.push({ factId: "f" + i, key: "interest_" + i, value: "A fairly long remembered value number " + i, status: i % 4 === 3 ? "proposed" : "confirmed", source: "chat", readOnly: false });
    return out;
  };
  const state = { items: itemsFor(spec.facts), memFail: !!spec.memFail, nodes: null, edges: null };
  window.__rb = state;
  const reply = (text) => {
    const t = String(text || "").toLowerCase();
    if (/crisis/.test(t)) return rs(200, { state: "escalated", message: "I am really sorry you are feeling this way. You are not alone.", claims: [], sources: [] });
    if (/plain-refusal/.test(t)) return rs(200, { state: "no_sourced_answer", message: "No source available for this question.", claims: [], sources: [] });
    if (/nosource/.test(t)) return rs(200, { state: "no_sourced_answer", message: "I could not find a sourced answer to that.", claims: [], sources: [{ id: "w1", kind: "web", title: "Example govt page", url: "https://example.org/page" }] });
    if (/^long/.test(t)) return rs(200, { state: "ok", message: Array.from({ length: 14 }, (_, i) => "Line " + (i + 1) + " of a long answer about universities in Germany.").join(" ") + " END-OF-REPLY", claims: [], sources: [] });
    if (/boom/.test(t)) return rs(500, { error: "internal", helpline: "Tele-MANAS 14416 (24x7) · Emergency 112" });
    if (/claims/.test(t)) return rs(200, { state: "ok", message: "Computer Science is a strong option if you like problem solving.", claims: [{ text: "Fees vary by college", sourceIds: ["a"], status: "verified" }, { text: "Placement rates differ by year", sourceIds: ["w"], status: "unverified" }], sources: [{ id: "a", kind: "toc", title: "Course guide" }, { id: "w", kind: "web", title: "AICTE", url: "https://www.aicte-india.org/" }], profileFactsUsed: [{ key: "grade", value: "12th", source: "pathlynks" }] });
    return rs(200, { state: "ok", message: "Hello from VC.", claims: [], sources: [] });
  };
  const threads = [{ threadId: "t1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }, { threadId: "t2", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" }];
  const fx = async (url, init) => {
    init = init || {};
    if (!spec.auth) return reply(JSON.parse(init.body).text);
    if (url === BASE + "/profile") {
      state.profileReads = (state.profileReads || 0) + 1;
      if (state.memFail) return rs(500, {});
      const memory = { items: state.items };
      if (state.nodes) memory.nodes = state.nodes;
      if (state.edges) memory.edges = state.edges;
      return rs(200, { memory });
    }
    if (url === BASE + "/threads" && init.method === "GET") return rs(200, { threads });
    if (url === BASE + "/threads" && init.method === "POST") return rs(200, { threadId: "t3" });
    if (url.indexOf(BASE + "/threads/") === 0 && /turns$/.test(url)) return reply(JSON.parse(init.body).text);
    if (url.indexOf(BASE + "/threads/") === 0) return rs(200, { threadId: "t1", turns: [] });
    if (url === BASE + "/drafts" && init.method === "GET") return rs(200, { owner: "1".repeat(32), enabled: true, drafts: spec.drafts || [], start: { lines: [], documents: [] } });
    if (url === BASE + "/drafts") { const b = JSON.parse(init.body); return rs(200, { draft: { draftId: b.draftId || "d-1", revision: b.revision + 1, updatedAt: "2026-12-23T10:00:00.000Z", lines: b.lines.map((l) => ({ ...l, from: "typed" })), documents: b.documents, versions: [{ version: b.revision + 1, savedAt: "2026-12-23T10:00:00.000Z" }] } }); }
    return rs(404, {});
  };
  const cfg = { ok: true, errors: [], title: spec.title || "Career Counsellor", color: spec.color || "#0a1e44", voice: !!spec.voice };
  if (spec.theme !== undefined) cfg.theme = spec.theme;
  if (spec.layout !== undefined) cfg.layout = spec.layout;
  if (spec.auth) Object.assign(cfg, { mode: "proxy", key: "", turnUrl: BASE + "/threads", authenticated: { basePath: BASE }, site: "" });
  else Object.assign(cfg, { mode: "key", key: "vck_demo_key", turnUrl: "http://127.0.0.1:1/v1/public/chat/turns", site: "demo" });
  const h = window.VCWidget.mount(cfg, document, fx, { profilePollMs: spec.pollMs || [], freshMs: 0 });
  window.__h = h;
  if (spec.auth) await h.ready;
  if (!spec.noOpen) h.open();
  if (spec.voice) h.attachVoice({ create() { return { state: () => "idle", start() {}, stop() {} }; } });
  const sh = h.host.shadowRoot;
  for (const text of spec.send || []) {
    const ta = sh.querySelector("textarea");
    ta.value = text;
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true }));
    for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 50)); const ty = sh.querySelector(".typing"); if (ty && ty.hidden && i > 1) break; }
  }
  if (spec.sheet === "mem") sh.querySelector('[aria-label="What I remember"]').click();
  if (spec.sheet === "chats") sh.querySelector('[aria-label="Past chats"]').click();
  if (spec.sheet === "draft") sh.querySelector('[aria-label="My application draft"]').click();
  await new Promise((r) => setTimeout(r, spec.settle || 250));
  return true;
};

// Computed values of named elements (parity table): list of [label, selector, props]; "::placeholder" reads the placeholder colour.
const rbSample = function (list) {
  const sh = window.__h.host.shadowRoot, out = {};
  for (const [label, sel, props] of list) {
    const el = sh.querySelector(sel);
    if (!el) { out[label] = null; continue; }
    const cs = getComputedStyle(el), o = {};
    for (const p of props) o[p] = p === "::placeholder" ? getComputedStyle(el, "::placeholder").color : cs[p];
    out[label] = o;
  }
  return out;
};

// Geometry of the panel, the footer (both lines) and the composer, and what covers the footer.
const rbGeom = function () {
  const sh = window.__h.host.shadowRoot;
  const panel = sh.querySelector(".panel"), foot = sh.querySelector(".foot"), form = sh.querySelector("form");
  const pr = panel.getBoundingClientRect(), fr = form.getBoundingClientRect();
  const top = pr.top + panel.clientTop, bottom = top + panel.clientHeight, left = pr.left + panel.clientLeft, right = left + panel.clientWidth;
  const out = { panel: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom }, vw: document.documentElement.clientWidth, vh: window.innerHeight };
  const lines = [];
  for (const span of foot.querySelectorAll("span")) {
    const rg = document.createRange(); rg.selectNodeContents(span);
    for (const l of rg.getClientRects()) if (l.width > 0 && l.height > 0) lines.push(l);
  }
  out.lines = lines.length;
  out.inside = lines.length > 0 && lines.every((l) => l.top >= top - 0.5 && l.bottom <= bottom + 0.5 && l.left >= left - 0.5 && l.right <= right + 0.5 && l.bottom <= window.innerHeight + 0.5);
  const pts = [];
  for (const l of lines) pts.push([l.left + 1, l.top + 1], [l.right - 1, l.top + 1], [l.left + 1, l.bottom - 1], [l.right - 1, l.bottom - 1], [(l.left + l.right) / 2, (l.top + l.bottom) / 2]);
  out.uncovered = pts.length > 0 && pts.every(([x, y]) => { const e = sh.elementFromPoint(x, y); return !!(e && (e === foot || foot.contains(e))); });
  out.out = +(Math.max(...lines.map((l) => l.bottom)) - bottom).toFixed(1);
  out.formInside = fr.top >= top - 0.5 && fr.bottom <= bottom + 0.5 && fr.left >= left - 0.5 && fr.right <= right + 0.5;
  out.footText = /14416/.test(foot.textContent) && /112/.test(foot.textContent);
  out.logH = +sh.querySelector(".log").getBoundingClientRect().height.toFixed(1);
  out.crisis = sh.querySelector(".crisis") ? sh.querySelector(".crisis").textContent : null;
  return out;
};
// RB-FIXTURE-END

// RB-LISTS-BEGIN
// The elements and properties compared by the light-parity test (U0). Labels are stable; the values live in PARITY_V120 below.
const RB_ANON_LIST = [
  ["root", ".root", ["color"]],
  ["panel", ".panel", ["backgroundColor", "borderTopColor"]],
  ["head", ".head", ["color", "backgroundColor"]],
  ["title", ".head h2", ["color"]],
  ["mark", ".mark", ["color"]],
  ["mode", ".mode", ["color", "backgroundColor"]],
  ["mode-on", ".mode[aria-pressed=true]", ["color", "backgroundColor"]],
  ["log", ".log", ["color"]],
  ["welcome", ".m.welcome", ["backgroundColor", "borderTopColor", "color"]],
  ["wt", ".wt", ["color"]],
  ["bot", ".m.bot:not(.welcome)", ["backgroundColor", "borderTopColor", "borderBottomColor", "color"]],
  ["me", ".m.me", ["backgroundColor", "color"]],
  ["claims", ".claims", ["color"]],
  ["ct", ".ct", ["color"]],
  ["flag", ".flag", ["backgroundColor", "borderTopColor", "color"]],
  ["chip", ".refs .chip", ["backgroundColor", "borderTopColor", "color"]],
  ["a-chip", "a.chip", ["backgroundColor", "borderTopColor", "color"]],
  ["src", ".src", ["borderTopColor"]],
  ["lbl", ".lbl", ["color"]],
  ["note", ".m.note", ["backgroundColor", "borderTopColor", "color"]],
  ["crisis", ".m.crisis", ["backgroundColor", "borderTopColor", "color"]],
  ["err", ".m.err", ["backgroundColor", "borderTopColor", "color"]],
  ["typing", ".typing", ["backgroundColor", "borderTopColor", "color"]],
  ["status", ".status", ["color"]],
  ["form", "form", ["backgroundColor", "borderTopColor"]],
  ["textarea", "textarea", ["color", "backgroundColor", "::placeholder"]],
  ["send", ".send", ["backgroundColor", "color"]],
  ["mic", ".mic", ["backgroundColor", "borderTopColor", "color"]],
  ["foot", ".foot", ["backgroundColor", "borderTopColor", "color"]],
  ["help", ".foot .help", ["color"]],
  ["grip", ".grip", ["backgroundImage"]],
  ["grip-tl", ".grip-tl", ["backgroundImage"]],
];
const RB_AUTH_LIST = [
  ["sessions", ".sessions", ["backgroundColor", "borderBottomColor"]],
  ["select", ".sessions select", ["color", "backgroundColor", "borderTopColor"]],
  ["sess-btn", ".sessions button", ["color", "backgroundColor", "borderTopColor"]],
  ["hbtn", ".hbtn", ["color", "backgroundColor"]],
  ["hbtn-on", ".hbtn[aria-expanded=true]", ["color", "backgroundColor"]],
  ["memory", ".memory", ["color"]],
  ["ask", ".ask", ["backgroundColor", "borderTopColor", "borderLeftColor"]],
  ["ask-strong", ".ask strong", ["color"]],
  ["ask-btn", ".ask-row button", ["color", "backgroundColor", "borderTopColor"]],
  ["facts", ".facts", ["backgroundColor", "borderBottomColor"]],
  ["facts-title", ".facts>strong", ["color"]],
  ["fact", ".fact", ["borderTopColor", "color"]],
  ["fact-input", ".memory input", ["color", "backgroundColor", "borderTopColor"]],
  ["fact-btn", ".fact button", ["color", "backgroundColor", "borderTopColor"]],
  ["used", ".used", ["borderTopColor"]],
  ["used-chip", ".used .chip", ["backgroundColor", "borderTopColor", "color"]],
];
const RB_WARN_LIST = [["warn", ".memory .warn", ["backgroundColor", "borderTopColor", "color"]]];
// The three fixtures that together show every element of the lists above.
const RB_PARITY_SPECS = {
  anon: { voice: true, send: ["claims", "nosource", "plain-refusal", "crisis", "boom"], listName: "RB_ANON_LIST" },
  auth: { auth: true, facts: 4, send: ["claims"], sheet: "mem", listName: "RB_AUTH_LIST" },
  warn: { auth: true, facts: 0, memFail: true, listName: "RB_WARN_LIST" },
};
const RB_LISTS = { RB_ANON_LIST, RB_AUTH_LIST, RB_WARN_LIST };
// RB-LISTS-END

// The computed colours of the v1.2.0 widget (git show 9256b85a:apps/widget/src/vc-widget.js), captured in Chrome 157 at 1280x800 with the three fixtures of RB_PARITY_SPECS
// (anonymous with every reply kind; signed in with 4 facts and the memory sheet open; signed in with a failed profile load). Light and dark system schemes gave the same table.
// The light-parity test compares the CURRENT file against it; the checker re-captures from the git blob and does not rely on this table alone.
const PARITY_V120 = {"anon":{"root":{"color":"rgb(27, 31, 35)"},"panel":{"backgroundColor":"rgb(245, 245, 245)","borderTopColor":"rgb(207, 214, 226)"},"head":{"color":"rgb(255, 255, 255)","backgroundColor":"rgb(10, 30, 68)"},"title":{"color":"rgb(255, 255, 255)"},"mark":{"color":"rgb(255, 255, 255)"},"mode":{"color":"rgb(10, 30, 68)","backgroundColor":"rgb(255, 255, 255)"},"mode-on":{"color":"rgb(10, 30, 68)","backgroundColor":"rgb(255, 255, 255)"},"log":{"color":"rgb(27, 31, 35)"},"welcome":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(223, 227, 234)","color":"rgb(27, 31, 35)"},"wt":{"color":"rgb(10, 30, 68)"},"bot":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(223, 227, 234)","borderBottomColor":"rgb(223, 227, 234)","color":"rgb(27, 31, 35)"},"me":{"backgroundColor":"rgb(10, 30, 68)","color":"rgb(255, 255, 255)"},"claims":{"color":"rgb(42, 51, 66)"},"ct":{"color":"rgb(42, 51, 66)"},"flag":{"backgroundColor":"rgb(255, 244, 214)","borderTopColor":"rgb(234, 170, 67)","color":"rgb(107, 69, 0)"},"chip":{"backgroundColor":"rgb(238, 246, 255)","borderTopColor":"rgb(207, 229, 251)","color":"rgb(10, 30, 68)"},"a-chip":{"backgroundColor":"rgb(238, 246, 255)","borderTopColor":"rgb(207, 229, 251)","color":"rgb(11, 74, 168)"},"src":{"borderTopColor":"rgb(230, 234, 240)"},"lbl":{"color":"rgb(85, 96, 122)"},"note":{"backgroundColor":"rgb(255, 248, 230)","borderTopColor":"rgb(234, 170, 67)","color":"rgb(27, 31, 35)"},"crisis":{"backgroundColor":"rgb(253, 231, 231)","borderTopColor":"rgb(179, 38, 30)","color":"rgb(27, 31, 35)"},"err":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(179, 38, 30)","color":"rgb(140, 29, 24)"},"typing":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(223, 227, 234)","color":"rgb(85, 96, 122)"},"status":{"color":"rgb(68, 68, 68)"},"form":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(10, 30, 68)"},"textarea":{"color":"rgb(27, 31, 35)","backgroundColor":"rgba(0, 0, 0, 0)","::placeholder":"rgb(117, 117, 117)"},"send":{"backgroundColor":"rgb(10, 30, 68)","color":"rgb(255, 255, 255)"},"mic":{"backgroundColor":"rgb(242, 246, 251)","borderTopColor":"rgb(185, 194, 208)","color":"rgb(10, 30, 68)"},"foot":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(223, 227, 234)","color":"rgb(85, 96, 122)"},"help":{"color":"rgb(10, 30, 68)"},"grip":{"backgroundImage":"linear-gradient(135deg, rgba(0, 0, 0, 0) 46%, rgb(93, 103, 115) 46%, rgb(93, 103, 115) 56%, rgba(0, 0, 0, 0) 56%, rgba(0, 0, 0, 0) 68%, rgb(93, 103, 115) 68%, rgb(93, 103, 115) 78%, rgba(0, 0, 0, 0) 78%)"},"grip-tl":{"backgroundImage":"linear-gradient(135deg, rgb(255, 255, 255) 0px, rgb(255, 255, 255) 22%, rgba(0, 0, 0, 0) 22%, rgba(0, 0, 0, 0) 34%, rgb(255, 255, 255) 34%, rgb(255, 255, 255) 44%, rgba(0, 0, 0, 0) 44%)"}},"auth":{"sessions":{"backgroundColor":"rgb(255, 255, 255)","borderBottomColor":"rgb(223, 227, 234)"},"select":{"color":"rgb(27, 31, 35)","backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(185, 194, 208)"},"sess-btn":{"color":"rgb(10, 30, 68)","backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(185, 194, 208)"},"hbtn":{"color":"rgb(255, 255, 255)","backgroundColor":"rgba(0, 0, 0, 0)"},"hbtn-on":{"color":"rgb(10, 30, 68)","backgroundColor":"rgb(255, 255, 255)"},"memory":{"color":"rgb(27, 31, 35)"},"ask":{"backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(220, 212, 251)","borderLeftColor":"rgb(139, 92, 246)"},"ask-strong":{"color":"rgb(10, 30, 68)"},"ask-btn":{"color":"rgb(255, 255, 255)","backgroundColor":"rgb(10, 30, 68)","borderTopColor":"rgb(10, 30, 68)"},"facts":{"backgroundColor":"rgb(255, 255, 255)","borderBottomColor":"rgb(223, 227, 234)"},"facts-title":{"color":"rgb(10, 30, 68)"},"fact":{"borderTopColor":"rgb(238, 241, 245)","color":"rgb(27, 31, 35)"},"fact-input":{"color":"rgb(27, 31, 35)","backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(185, 194, 208)"},"fact-btn":{"color":"rgb(10, 30, 68)","backgroundColor":"rgb(255, 255, 255)","borderTopColor":"rgb(185, 194, 208)"},"used":{"borderTopColor":"rgb(230, 234, 240)"},"used-chip":{"backgroundColor":"rgb(243, 240, 255)","borderTopColor":"rgb(220, 212, 251)","color":"rgb(10, 30, 68)"}},"warn":{"warn":{"backgroundColor":"rgb(255, 248, 230)","borderTopColor":"rgb(234, 170, 67)","color":"rgb(27, 31, 35)"}}};

test("T-073 light parity (real browser): computed colours of the sampled elements equal v1.2.0, also under a dark system", async (t) => {
  // the table itself is big enough to mean something
  let els = 0, pairs = 0;
  for (const g of Object.values(PARITY_V120)) for (const v of Object.values(g)) { els++; pairs += Object.keys(v).length; }
  assert.ok(els >= 30, "at least 30 elements in the table, got " + els);
  assert.ok(pairs >= 40, "at least 40 (element, property) pairs in the table, got " + pairs);
  const browser = await rbLaunch(t);
  if (!browser) return;
  let compared = 0;
  try {
    for (const scheme of ["light", "dark"]) {
      for (const theme of [undefined, "light"]) {
        for (const [name, spec0] of Object.entries(RB_PARITY_SPECS)) {
          const spec = Object.assign({}, spec0);
          if (theme !== undefined) spec.theme = theme;
          const { ctx, page, errors } = await rbPage(browser, { w: 1280, h: 800, scheme });
          try {
            await page.evaluate(rbFixture, spec);
            const got = await page.evaluate(rbSample, RB_LISTS[spec.listName]);
            const label = name + " / system " + scheme + " / theme " + (theme === undefined ? "(none)" : theme);
            if (name === "anon") {
              const roles = await page.evaluate(() => {
                const replies = [...window.__h.host.shadowRoot.querySelectorAll(".log .m")];
                const web = replies.find(n => n.textContent.includes("I could not find a sourced answer to that."));
                const plain = replies.find(n => n.textContent.includes("No source available for this question."));
                return [web?.matches(".bot"), !!web?.querySelector('a[href="https://example.org/page"]'), plain?.matches(".note")];
              });
              assert.deepEqual(roles, [true, true, true], label + ": linked answer and sourceless note are distinct");
            }
            for (const [elName, want] of Object.entries(PARITY_V120[name])) {
              assert.ok(got[elName], label + ": " + elName + " is on the page");
              assert.deepEqual(got[elName], want, label + ": " + elName);
              compared += Object.keys(want).length;
            }
            assert.deepEqual(errors, [], label + ": no page error");
          } finally { await ctx.close(); }
        }
      }
    }
  } finally { await browser.close(); }
  assert.ok(compared >= 4 * pairs, "every pair was compared in every run, got " + compared);
});

// ======================================================================================================
// T-073 U1: the two options at mount, the colour variables, the light table, the dark table (spec WX-1 to WX-5, WX-8; contract W5 to W7).
// ======================================================================================================
const SRC_URL = "https://vc.example.org/widget/vc-widget.v1.js";
const styleText = (q) => q.shadow.find((n) => n.tagName === "STYLE").textContent;
const rootEl = (q) => byClass(q.shadow, "root");

test("T-073 config: init logs each warning once with console.warn and still mounts", () => {
  const vm = require("node:vm");
  const src = WIDGET_SRC();
  const run = (dataset) => {
    const warns = [], errors = [];
    const document = makeDoc();
    const window = Object.assign(makeWin(1280, 800), { document, console: { warn: (m) => warns.push(String(m)), error: (m) => errors.push(String(m)), log() {} } });
    vm.runInNewContext(src, { window, URL });
    const cfg = window.VCWidget.init({ dataset, src: SRC_URL });
    return { cfg, warns, errors, window, document };
  };
  const bad = run({ vcKey: "vck_pub_acme_xx", vcTheme: "darker", vcLayout: "fullscreen" });
  assert.ok(bad.cfg && bad.cfg.ok, "a bad option does not stop the widget");
  assert.equal(bad.window.__vcWidgetMounted, true, "it mounted");
  assert.equal(bad.document.body.children.length, 1, "the host element is on the page");
  assert.equal(bad.warns.filter((m) => /data-vc-theme/.test(m)).length, 1, "one warning for the theme");
  assert.equal(bad.warns.filter((m) => /data-vc-layout/.test(m)).length, 1, "one warning for the layout");
  assert.equal(bad.errors.length, 0, "a bad option is a warning, not an error");
  const good = run({ vcKey: "vck_pub_acme_xx", vcTheme: "Dark", vcLayout: "PAGE" });
  assert.ok(good.cfg.ok);
  assert.equal(good.warns.length, 0, "good values make no warning");
  assert.equal(good.window.__vcWidgetMounted, true);
  const none = run({ vcKey: "vck_pub_acme_xx" });
  assert.equal(none.warns.length, 0, "no options, no warning");
  assert.equal(none.cfg.theme, "light");
  assert.equal(none.cfg.layout, "float");
});

test("00050 PL-35: inside a frame the widget does not mount, unless the host sets data-vc-allow-frame", () => {
  const vm = require("node:vm");
  const src = WIDGET_SRC();
  const run = (dataset, frame) => {
    const document = makeDoc();
    const window = Object.assign(makeWin(1280, 800), { document, console: { warn() {}, error() {}, log() {} } });
    window.self = window;
    if (frame === "same") window.top = {};
    else if (frame === "cross") Object.defineProperty(window, "top", { get() { throw new Error("SecurityError"); } });
    else window.top = window;
    vm.runInNewContext(src, { window, URL });
    return { cfg: window.VCWidget.init({ dataset, src: SRC_URL }), window, document };
  };
  const top = run({ vcKey: "vck_pub_acme_xx" }, "none");
  assert.ok(top.cfg && top.window.__vcWidgetMounted === true && top.document.body.children.length === 1, "the top window mounts");
  for (const frame of ["same", "cross"]) {
    const framed = run({ vcKey: "vck_pub_acme_xx" }, frame);
    assert.equal(framed.cfg, null, frame);
    assert.notEqual(framed.window.__vcWidgetMounted, true, frame);
    assert.equal(framed.document.body.children.length, 0, frame + ": nothing on the page");
  }
  const allowed = run({ vcKey: "vck_pub_acme_xx", vcAllowFrame: "true" }, "same");
  assert.ok(allowed.cfg && allowed.window.__vcWidgetMounted === true, "the opt-out mounts in a frame");
  assert.equal(run({ vcKey: "vck_pub_acme_xx", vcAllowFrame: "yes" }, "same").cfg, null, "only the exact value opts out");
});

test("T-073 mount: an older caller's config (no theme, no layout) or an unknown one gets light and float", () => {
  const got = (extra) => { const q = setup(extra); const r = rootEl(q); return [r.getAttribute("data-theme"), r.getAttribute("data-layout")]; };
  assert.deepEqual(got({}), ["light", "float"], "no theme and no layout field: the v1.2.0 look");
  for (const t of ["dark", "auto"]) assert.equal(got({ theme: t })[0], t, t);
  assert.equal(got({ layout: "page" })[1], "page");
  assert.deepEqual(got({ theme: "dark", layout: "page" }), ["dark", "page"]);
  assert.deepEqual(got({ theme: "auto", layout: "float" }), ["auto", "float"]);
  // mount trusts nothing: exact match only (parseConfig is where trimming and case happen)
  for (const t of ["DARK", "Auto", " dark", "dark ", {}, [], 1, 0, null, true, "", "darker", "dark;x", "url(x)", "light", "float", "page"]) {
    assert.equal(got({ theme: t })[0], "light", "theme " + JSON.stringify(t));
  }
  for (const l of ["PAGE", "Page", "page ", " page", {}, [], 1, 0, null, true, "", "fullscreen", "page;position:absolute", "float", "dark"]) {
    assert.equal(got({ layout: l })[1], "float", "layout " + JSON.stringify(l));
  }
  // the raw value never reaches the CSS: the style text is the same for every value
  const base = styleText(setup({}));
  for (const [t, l] of [["dark}body{background:red}", "page; position:absolute"], ["url(x)", "fullscreen"], ["dark", "page"], ["auto", "float"], [{}, 1]]) {
    const css = styleText(setup({ theme: t, layout: l }));
    assert.equal(css, base, "the CSS does not depend on the option: " + JSON.stringify([t, l]));
  }
  assert.doesNotMatch(base, /darker|fullscreen|body\{background:red\}/);
});

test("T-073 theme: a partner colour still sets --c and --ct in dark", () => {
  for (const [theme, color] of [["dark", "#ffee00"], ["dark", "#fff"], ["dark", "#000"], ["dark", "#0a1e44"], ["dark", "#0a7"], ["auto", "#ffee00"], ["auto", "#000"], ["light", "#ffee00"]]) {
    const q = setup({ theme, color });
    const r = rootEl(q);
    assert.equal(r.getAttribute("data-theme"), theme);
    assert.equal(r.style._p["--c"], color, "--c " + theme + " " + color);
    assert.equal(r.style._p["--ct"], W.contrastText(color), "--ct " + theme + " " + color);
  }
  assert.equal(W.contrastText("#ffee00"), "#1b1f23", "a light partner colour keeps dark text on it, in every theme");
  assert.equal(W.contrastText("#fff"), "#1b1f23");
  assert.equal(W.contrastText("#000"), "#ffffff");
  // an invalid colour falls back to navy before it ever reaches mount
  const c = W.parseConfig({ vcColor: "red; background:url(x)", vcTheme: "dark", vcKey: "vck_pub_acme_xx" }, SRC_URL);
  assert.equal(c.color, "#0a1e44");
  const q = setup({ theme: c.theme, color: c.color });
  assert.equal(rootEl(q).style._p["--c"], "#0a1e44");
  assert.equal(rootEl(q).style._p["--ct"], "#ffffff");
  // the dark table does not touch the partner colour, and no stylesheet block defines it
  assert.ok(!("--c" in W.THEME.dark) && !("--ct" in W.THEME.dark) && !("--c" in W.THEME.light) && !("--ct" in W.THEME.light));
  for (const r of cssRules(styleText(setup({})))) assert.deepEqual(defsOf(r.body).filter((v) => v === "--c" || v === "--ct"), [], "no rule defines the partner colour: " + r.sel);
});

// ---- the stylesheet checkers (pure functions, proven on doctored copies below) ----------------------------

function cssRules(text, media) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const sel = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === "{") depth++; else if (text[j] === "}") depth--; j++; }
    const body = text.slice(open + 1, j - 1);
    if (sel.charAt(0) === "@") { if (/^@media/.test(sel)) out.push(...cssRules(body, sel)); }
    else out.push({ sel, body, media: media || "" });
    i = j;
  }
  return out;
}
function defsOf(body) { const o = []; body.replace(/(?:^|;)\s*(--[a-z0-9-]+)\s*:/g, (m, n) => { o.push(n); return m; }); return o; }
const NAMED_COLOURS = "black white red green blue gray grey silver maroon purple fuchsia lime olive navy teal aqua orange yellow pink brown gold crimson salmon tomato coral indigo violet cyan magenta lightgray lightgrey darkgray darkgrey whitesmoke gainsboro ivory beige khaki".split(" ");
// Colour literals outside the variable blocks. Allowed: the fixed brand colours, #fff and #b3261e only in .mark and .mic[aria-pressed=true], and rgba() shadows and glows.
function colourViolations(css) {
  const out = [];
  const FIXED = ["#3cb2fb", "#5b6bff", "#8b5cf6", "#eaaa43", "#f0a100"];
  for (const r of cssRules(css)) {
    const decls = r.body.split(";").map((d) => d.trim()).filter((d) => d && d.indexOf("--") !== 0); // custom-property declarations are the variable blocks
    for (const d of decls) {
      const val = d.slice(d.indexOf(":") + 1).replace(/"[^"]*"/g, "");
      const where = r.sel + "{" + d + "}";
      for (const h of val.match(/#[0-9a-fA-F]{3,8}\b/g) || []) {
        const x = h.toLowerCase();
        if (FIXED.indexOf(x) >= 0) continue;
        if ((x === "#fff" || x === "#b3261e") && (r.sel === ".mark" || r.sel === ".mic[aria-pressed=true]")) continue;
        out.push(where + " has " + h);
      }
      if (/\b(?:rgb|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i.test(val)) out.push(where + " has a colour function");
      for (const w of NAMED_COLOURS) if (new RegExp("(^|[\\s,(])" + w + "(?=[\\s,;)]|$)", "i").test(val)) out.push(where + " has the colour name " + w);
    }
  }
  return out;
}
// Variables used (outside the partner colour) against what each block that can apply defines.
function varProblems(css, blocks) {
  const used = new Set();
  css.replace(/var\((--[a-z0-9-]+)/g, (m, n) => { used.add(n); return m; });
  used.delete("--c"); used.delete("--ct"); // set inline on the root from the partner colour
  used.delete("--lift"); // review pass 29 Nov: set inline on the root from the page geometry (a cookie banner), 0px fallback in every use
  const rules = cssRules(css);
  const problems = [];
  for (const [name, find] of Object.entries(blocks)) {
    const defined = new Set();
    for (const r of rules.filter(find)) for (const v of defsOf(r.body)) defined.add(v);
    for (const u of used) if (!defined.has(u)) problems.push(name + " does not define " + u);
  }
  return problems;
}
const LIGHT_BLOCK = (r) => r.sel === ".root" && defsOf(r.body).length > 0 && !r.media;
const DARK_BLOCK = (r) => r.sel === ".root[data-theme=dark]" && !r.media;

// the v1.2.0 colour table, frozen from the CSS text at 9256b85a (the literals each variable replaced)
const FROZEN_LIGHT = {
  "--bg": "#f5f5f5", "--card": "#fff", "--edge": "#cfd6e2", "--line": "#dfe3ea", "--line-2": "#b9c2d0", "--rule": "#e6eaf0", "--rule-2": "#eef1f5",
  "--ink": "#1b1f23", "--ink-2": "#2a3342", "--muted": "#55607a", "--muted-2": "#444", "--navy": "#0a1e44", "--link": "#0b4aa8",
  "--chip-bg": "#eef6ff", "--chip-line": "#cfe5fb", "--used-bg": "#f3f0ff", "--used-line": "#dcd4fb", "--note-bg": "#fff8e6",
  "--warn-bg": "#fff4d6", "--warn-ink": "#6b4500", "--crisis-bg": "#fde7e7", "--red": "#b3261e", "--red-ink": "#8c1d18", "--mic-bg": "#f2f6fb", "--grip": "#5d6773",
  "--ask-edge": "var(--c)", // the Confirm button edge: the partner colour at v1.2.0 (border-color:var(--c)), now a variable so dark can give it a visible edge
  "--ph": "#757575", // the text box placeholder: Chrome's default colour at v1.2.0 (PARITY_V120 textarea ::placeholder rgb(117, 117, 117)), now a variable so dark can change it
  "--logo-bg": "#fff", // 1 Dec (Umesh): the launcher is the Vidysea logo on a white circle (it was var(--c) with a chat icon), in both themes
};
const sameTable = (a, b) => { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]); };

test("30 Nov layout: the floater opens bottom-anchored at about 60% height (floored at MIN_H so the first drag never jumps) and its messages sit at the bottom like a chat", () => {
  const css = styleText(setup({}));
  const panel = cssRules(css).find((r) => r.sel === ".panel").body;
  assert.match(panel, /bottom:calc\(84px \+ var\(--lift,0px\)\)/, "anchored to the bottom");
  assert.match(panel, /height:max\(240px,min\(max\(380px,min\(560px,62vh\)\),calc\(100vh - 100px - var\(--lift,0px\)\)\)\)/, "about 60% of the screen, at most 560 px");
  assert.match(panel, /height:max\(240px,min\(max\(380px,min\(560px,62dvh\)\)/, "the dvh form too");
  assert.match(css, /@media \(max-width:480px\) and \(orientation:portrait\)\{\.root\[data-layout=float\]\[data-guest\] \.panel\{[^}]*100vh - 100px - var\(--lift,0px\)[^}]*100dvh - 100px - var\(--lift,0px\)/, "guest portrait phone float uses the available room and respects host lift");
  assert.equal(W.MIN_H, 380, "the CSS floor above matches the resize floor");
  assert.ok(css.includes(".root:not([data-layout=page]) .log>:first-child{margin-top:auto}"), "floater messages start at the bottom of the log");
  const welcome = cssRules(css).find((r) => r.sel === ".welcome");
  assert.ok(welcome && !/align-self:stretch/.test(welcome.body), "the greeting is an ordinary message, not a full-width banner");
  assert.ok(!cssRules(css).some((r) => r.sel === ".welcome::before"), "no banner bar on the greeting");
});

test("T-073 theme tokens: no colour literal sits outside the variable blocks except the fixed brand colours", () => {
  const css = styleText(setup({}));
  assert.deepEqual(colourViolations(css), [], "the real stylesheet");
  assert.ok(cssRules(css).length > 60, "the scanner read the whole stylesheet, not an empty one");
  // the checker is proven able to fail: doctored copies of the real CSS
  const stray = css.replace(".status{", ".status{background:#1b1f23;");
  assert.notEqual(stray, css);
  assert.ok(colourViolations(stray).some((v) => /#1b1f23/.test(v)), "a stray #1b1f23 in a rule is flagged");
  const bot = css.replace(/(\.bot\{[^}]*?)background:var\(--card\)/, "$1background:#fff");
  assert.notEqual(bot, css);
  assert.ok(colourViolations(bot).some((v) => /\.bot/.test(v) && /#fff/.test(v)), "background:#fff in .bot is flagged");
  assert.ok(colourViolations(css.replace(".status{", ".status{color:rgb(1,2,3);")).length > 0, "rgb() is flagged");
  assert.ok(colourViolations(css.replace(".status{", ".status{color:red;")).length > 0, "a colour name is flagged");
  assert.ok(colourViolations(css.replace(".status{", ".status{color:#B3261E;")).length > 0, "#b3261e outside .mark and the pressed mic is flagged, in any case");
  assert.deepEqual(colourViolations(css.replace(".status{", ".status{box-shadow:0 1px 2px rgba(0,0,0,.2);")), [], "rgba shadows and glows are allowed");
  // the allowed fixed colours are still there
  for (const c of ["#3cb2fb", "#5b6bff", "#8b5cf6", "#eaaa43", "#f0a100"]) assert.ok(css.indexOf(c) >= 0, c + " stays in the stylesheet");
});

test("T-073 theme tokens: the light block holds exactly the v1.2.0 colours", () => {
  assert.ok(W.THEME && W.THEME.light && W.THEME.dark, "THEME is exported for the tests");
  assert.ok(sameTable(W.THEME.light, FROZEN_LIGHT), "THEME.light equals the frozen v1.2.0 table: " + JSON.stringify(Object.keys(FROZEN_LIGHT).filter((k) => W.THEME.light[k] !== FROZEN_LIGHT[k])));
  // the stylesheet's light block is that object, written out
  const css = styleText(setup({}));
  const blocks = cssRules(css).filter(LIGHT_BLOCK);
  assert.equal(blocks.length, 1, "one light block on the root");
  const written = {};
  blocks[0].body.split(";").map((d) => d.trim()).filter(Boolean).forEach((d) => { const k = d.slice(0, d.indexOf(":")), v = d.slice(d.indexOf(":") + 1); if (k.indexOf("--") === 0) written[k] = v; });
  assert.ok(sameTable(written, FROZEN_LIGHT), "the CSS light block equals the frozen table");
  // the same variable names in both themes, and a value changed by one digit is caught
  assert.deepEqual(Object.keys(W.THEME.dark).sort(), Object.keys(W.THEME.light).sort(), "the dark table defines every variable the light one does");
  assert.equal(sameTable({ ...FROZEN_LIGHT, "--bg": "#f5f5f6" }, FROZEN_LIGHT), false, "one digit off is caught");
  assert.equal(sameTable({ ...FROZEN_LIGHT, "--extra": "#000" }, FROZEN_LIGHT), false, "an added variable is caught");
  // every variable used is defined in each block that can apply (and the checker can fail)
  assert.deepEqual(varProblems(css, { light: LIGHT_BLOCK, dark: DARK_BLOCK }), []);
  assert.ok(varProblems(css + ".x{color:var(--nope)}", { light: LIGHT_BLOCK, dark: DARK_BLOCK }).length >= 2, "a variable used but defined nowhere is caught in both blocks");
  assert.ok(varProblems(css.replace("--rule-2:#eef1f5;", ""), { light: LIGHT_BLOCK, dark: DARK_BLOCK }).length >= 1, "a variable dropped from the light block is caught");
  const lonelyDark = css.replace(/(\.root\[data-theme=dark\]\{[^}]*?)--grip:[^;}]*;?/, "$1");
  assert.notEqual(lonelyDark, css);
  assert.ok(varProblems(lonelyDark, { light: LIGHT_BLOCK, dark: DARK_BLOCK }).some((p) => /^dark /.test(p)), "a variable dropped from the dark block is caught");
});

// ---- dark: the contrast rule by computation ---------------------------------------------------------------

function lumOf(hex) {
  let h = String(hex).replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  const lin = (c) => { c = c / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; // the formula contrastText uses
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
const ratioOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const TEXT_PAIRS = [["--ink", "--bg"], ["--ink", "--card"], ["--ink-2", "--card"], ["--muted", "--card"], ["--muted", "--bg"], ["--muted-2", "--bg"], ["--navy", "--card"], ["--navy", "--bg"],
  ["--link", "--chip-bg"], ["--navy", "--chip-bg"], ["--navy", "--used-bg"], ["--ink", "--used-bg"], ["--ink", "--note-bg"], ["--warn-ink", "--warn-bg"], ["--ink", "--crisis-bg"],
  ["--red-ink", "--card"], ["--navy", "--mic-bg"], ["--ink", "--mic-bg"], ["--ph", "--card"]];

const BORDER_PAIRS = [["--line-2", "--card"], ["--line-2", "--bg"], ["--red", "--crisis-bg"], ["--red", "--bg"], ["--ask-edge", "--card"]];
function darkFailures(t) {
  const out = [];
  for (const [a, b] of TEXT_PAIRS) if (ratioOf(t[a], t[b]) < 4.5) out.push(a + "/" + b + " text " + ratioOf(t[a], t[b]).toFixed(2));
  for (const [a, b] of BORDER_PAIRS) if (ratioOf(t[a], t[b]) < 3) out.push(a + "/" + b + " border " + ratioOf(t[a], t[b]).toFixed(2));
  return out;
}

test("T-073 theme dark: every text pair is 4.5:1 or better and every input border 3:1 or better (computed)", () => {
  assert.equal(TEXT_PAIRS.length, 19);
  assert.equal(BORDER_PAIRS.length, 5);
  assert.deepEqual(darkFailures(W.THEME.dark), [], "the dark table passes the rule");
  // the checker is proven able to fail
  assert.ok(darkFailures({ ...W.THEME.dark, "--muted": "#777" }).some((f) => /--muted\//.test(f)), "a --muted of #777 fails");
  assert.ok(darkFailures({ ...W.THEME.dark, "--line-2": "#2e394d" }).some((f) => /--line-2\//.test(f)), "a faint control border fails");
  assert.ok(darkFailures({ ...W.THEME.dark, "--red": "#7a2020" }).some((f) => /--red\//.test(f)), "a dim crisis border fails");
  // the formula agrees with the widget's own: it picks dark text on white and white text on black
  assert.ok(ratioOf("#ffffff", "#000000") > 20.9 && ratioOf("#ffffff", "#000000") < 21.1);
  // the dark block in the stylesheet is the dark table, written out, and color-scheme:dark is set
  const css = styleText(setup({}));
  const blocks = cssRules(css).filter(DARK_BLOCK);
  assert.equal(blocks.length, 1, "one dark block, on .root[data-theme=dark]");
  assert.match(blocks[0].body, /(^|;)color-scheme:dark(;|$)/);
  const written = {};
  blocks[0].body.split(";").map((d) => d.trim()).filter(Boolean).forEach((d) => { const k = d.slice(0, d.indexOf(":")), v = d.slice(d.indexOf(":") + 1); if (k.indexOf("--") === 0) written[k] = v; });
  assert.ok(sameTable(written, W.THEME.dark), "the CSS dark block equals THEME.dark");
  assert.deepEqual(colourViolations(css), []);
});

// ======================================================================================================
// T-073 U2: dark and auto (spec WX-5 to WX-8; contract W7).
// ======================================================================================================

function stripComments(src) { return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'\\])\/\/[^\n]*/g, "$1"); }

// The auto rule: exactly one prefers-color-scheme block, on the auto root only, carrying the dark table.
function autoProblems(css) {
  const out = [];
  const media = cssRules(css).filter((r) => /prefers-color-scheme/.test(r.media));
  const blocks = Array.from(new Set(media.map((r) => r.media)));
  if (blocks.length !== 1) out.push("expected one prefers-color-scheme block, found " + blocks.length);
  if ((css.match(/@media[^{]*prefers-color-scheme/g) || []).length !== 1) out.push("the stylesheet text holds " + (css.match(/@media[^{]*prefers-color-scheme/g) || []).length + " prefers-color-scheme queries");
  if (blocks.length === 1 && !/^@media \(prefers-color-scheme:dark\)$/.test(blocks[0])) out.push("the query is not (prefers-color-scheme:dark): " + blocks[0]);
  if (media.length !== 1) out.push("the block holds " + media.length + " rules, expected 1");
  for (const r of media) {
    if (r.sel !== ".root[data-theme=auto]") out.push("the media rule targets " + r.sel);
    const decl = {};
    r.body.split(";").map((d) => d.trim()).filter(Boolean).forEach((d) => { const k = d.slice(0, d.indexOf(":")); decl[k] = d.slice(d.indexOf(":") + 1); });
    const want = { "color-scheme": "dark", ...W.THEME.dark };
    if (!sameTable(decl, want)) out.push("the media rule's declarations are not color-scheme:dark plus THEME.dark");
  }
  return out;
}

test("T-073 theme auto: one media query, on the auto root only, and no script reads the system setting", () => {
  const css = styleText(setup({}));
  assert.deepEqual(autoProblems(css), []);
  // the checker is proven able to fail
  assert.ok(autoProblems(css.replace(".root[data-theme=auto]", ".root")).length > 0, "a media block on .root is caught");
  assert.ok(autoProblems(css.replace(".root[data-theme=auto]", ".root[data-theme=auto],.root[data-theme=light]")).length > 0, "a wider selector is caught");
  assert.ok(autoProblems(css + "@media (prefers-color-scheme:dark){.panel{background:var(--bg)}}").length > 0, "a second block is caught");
  assert.ok(autoProblems(css.replace("(prefers-color-scheme:dark)", "(prefers-color-scheme:light)")).length > 0, "the wrong query is caught");
  assert.ok(autoProblems(css.replace(/(\.root\[data-theme=auto\]\{[^}]*?)--bg:#[0-9a-f]{3,6}/, "$1--bg:#000")).length > 0, "a value that drifted from the dark table is caught");
  // no script reads the system setting, listens for it or stores anything
  const code = stripComments(WIDGET_SRC());
  assert.doesNotMatch(code, /matchMedia/, "no matchMedia");
  assert.doesNotMatch(code, /prefers-color-scheme[^"]*"\s*\)/, "no script queries the setting by name");
  assert.equal((code.match(/prefers-color-scheme/g) || []).length, 1, "the setting is named once, in the stylesheet");
  assert.doesNotMatch(code, /addListener|MediaQueryList/, "no listener for the system setting");
  // the same dark table feeds the dark block and the media block, so they cannot drift
  assert.equal(cssRules(css).filter(DARK_BLOCK).length, 1);
});

test("T-073 theme dark: the crisis block, the Not verified tag and the error line keep their own colours", () => {
  const D = W.THEME.dark;
  const css = styleText(setup({}));
  const rule = (sel) => { const r = cssRules(css).find((x) => x.sel === sel); assert.ok(r, sel + " rule found"); return r.body; };
  // the crisis block: a 2 px red border and a background of its own
  assert.match(rule(".crisis"), /border:2px solid var\(--red\)/);
  assert.match(rule(".crisis"), /background:var\(--crisis-bg\)/);
  assert.notEqual(D["--crisis-bg"], D["--card"]);
  assert.notEqual(D["--crisis-bg"], D["--bg"]);
  assert.notEqual(D["--red"], D["--line"], "the crisis border is not the plain bubble's border");
  assert.ok(ratioOf(D["--red"], D["--crisis-bg"]) >= 3 && ratioOf(D["--red"], D["--bg"]) >= 3);
  // the tag keeps its gold border and its own background
  assert.match(rule(".flag"), /border:1px solid #eaaa43/);
  assert.match(rule(".flag"), /background:var\(--warn-bg\)/);
  assert.notEqual(D["--warn-bg"], D["--card"]);
  assert.ok(ratioOf(D["--warn-ink"], D["--warn-bg"]) >= 4.5);
  // the error line: a red border and red-tinted text
  assert.match(rule(".err"), /border:1px solid var\(--red\)/);
  assert.match(rule(".err"), /color:var\(--red-ink\)/);
  assert.notEqual(D["--red-ink"], D["--ink"], "the error text is tinted, not the plain ink");
  assert.ok(ratioOf(D["--red-ink"], D["--card"]) >= 4.5);
  // and the same rules in light (they did not move)
  assert.equal(W.THEME.light["--red"], "#b3261e");
  assert.equal(W.THEME.light["--crisis-bg"], "#fde7e7");
});

// ---- real browser: dark and auto -------------------------------------------------------------------------------

const hexRgb = (h) => { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map((c) => c + c).join(""); const n = parseInt(h, 16); return "rgb(" + ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ")"; };

// RB-WALK-BEGIN
// Every element in the shadow root that holds text: its computed colour against the first opaque background up the tree (4.5:1), the placeholder, and the border of every
// text box, select, button and the composer (3:1 against what it sits on). Disabled controls are exempt (WCAG 1.4.3) and listed.
const rbWalk = function () {
  const sh = window.__h.host.shadowRoot;
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return null; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = (o) => 0.2126 * lin(o.r) + 0.7152 * lin(o.g) + 0.0722 * lin(o.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { // the colours layered under the element, from the first opaque ancestor down to the element itself; the page behind the widget is white
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const name = (n) => n.tagName.toLowerCase() + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/).join(".") : "");
  const rows = [], exempt = [], borders = [];
  for (const n of sh.querySelectorAll("*")) {
    if (n.tagName === "STYLE" || n.namespaceURI === "http://www.w3.org/2000/svg") continue;
    const r = n.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) continue;
    const cs = getComputedStyle(n);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const own = Array.from(n.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim());
    const isField = n.tagName === "TEXTAREA" || n.tagName === "INPUT" || n.tagName === "SELECT";
    if (own || (isField && (n.value || n.placeholder))) {
      const fg = parse(cs.color), bg = bgOf(n);
      const eff = fg.a < 1 ? over(fg, bg) : fg;
      const row = { el: name(n), text: (n.textContent || n.value || n.placeholder || "").trim().slice(0, 24), ratio: +ratio(eff, bg).toFixed(2), color: cs.color, bg: "rgb(" + [bg.r, bg.g, bg.b].map(Math.round).join(", ") + ")" };
      if (n.disabled) { row.disabled = true; exempt.push(row); } else rows.push(row);
    }
    const isControl = isField || n.tagName === "BUTTON" || n.tagName === "FORM";
    if (isControl && parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") {
      const bc = parse(cs.borderTopColor), sits = bgOf(n.parentElement);
      const row = { el: name(n), border: cs.borderTopColor, ratio: +ratio(over(bc, sits), sits).toFixed(2) };
      if (n.disabled) { row.disabled = true; exempt.push(row); } else borders.push(row);
    }
  }
  const ta = sh.querySelector("textarea");
  const ph = ta ? { color: getComputedStyle(ta, "::placeholder").color, text: ta.placeholder, ratio: null } : null;
  if (ph) { const f = parse(ph.color), bg = bgOf(ta); ph.ratio = f ? +ratio(f.a < 1 ? over(f, bg) : f, bg).toFixed(2) : null; }
  return { rows, borders, exempt, placeholder: ph };
};
// RB-WALK-END

const RB_WALK_FIXTURES = {
  anonymous: { voice: true, send: ["claims", "nosource", "crisis", "boom"] },
  signedIn: { auth: true, facts: 5, send: ["claims", "nosource", "crisis", "boom"], sheet: "mem" },
  chats: { auth: true, facts: 3, send: ["claims"], sheet: "chats" },
  memoryFailed: { auth: true, facts: 0, memFail: true, sheet: "mem" },
};
const RB_PARTNER_COLOURS = { light: "#ffee00", dark: "#0a1e44", default: undefined };

async function rbWalkAll(browser, theme, scheme, note) {
  const seen = { rows: 0, borders: 0, exempt: [], lowest: 99, lowestBorder: 99, placeholder: [], failures: [] };
  for (const [fname, f] of Object.entries(RB_WALK_FIXTURES)) {
    for (const [cname, color] of Object.entries(RB_PARTNER_COLOURS)) {
      const spec = Object.assign({}, f, { theme });
      if (color) spec.color = color;
      const { ctx, page, errors } = await rbPage(browser, { w: 1280, h: 800, scheme });
      try {
        await page.evaluate(rbFixture, spec);
        const w = await page.evaluate(rbWalk);
        const where = note + " / " + fname + " / partner " + cname;
        for (const r of w.rows) { seen.rows++; seen.lowest = Math.min(seen.lowest, r.ratio); if (r.ratio < 4.5) seen.failures.push(where + ": text " + JSON.stringify(r)); }
        for (const b of w.borders) { seen.borders++; seen.lowestBorder = Math.min(seen.lowestBorder, b.ratio); if (b.ratio < 3) seen.failures.push(where + ": border " + JSON.stringify(b)); }
        for (const e of w.exempt) seen.exempt.push(where + ": " + e.el + (e.border ? " border" : " text"));
        if (w.placeholder) { seen.placeholder.push(w.placeholder.ratio); if (!(w.placeholder.ratio >= 4.5)) seen.failures.push(where + ": placeholder " + JSON.stringify(w.placeholder)); }
        assert.deepEqual(errors, [], where + ": no page error");
        assert.ok(w.rows.length >= (fname === "memoryFailed" ? 6 : 10), where + ": the walk saw the page (" + w.rows.length + " text elements)"); // the memory-failed page is short: title, notice, buttons
      } finally { await ctx.close(); }
    }
  }
  return seen;
}

// the dark table as computed colours: (selector, property, variable)
const DARK_SAMPLE = [[".panel", "backgroundColor", "--bg"], [".panel", "borderTopColor", "--edge"], [".m.bot:not(.welcome)", "backgroundColor", "--card"], [".m.bot:not(.welcome)", "borderTopColor", "--line"], [".m.bot:not(.welcome)", "color", "--ink"],
  [".claims", "color", "--ink-2"], [".lbl", "color", "--muted"], [".foot", "backgroundColor", "--card"], [".foot", "color", "--muted"], [".foot .help", "color", "--navy"], [".status", "color", "--muted-2"],
  [".m.crisis", "backgroundColor", "--crisis-bg"], [".m.crisis", "borderTopColor", "--red"], [".m.err", "color", "--red-ink"], [".flag", "backgroundColor", "--warn-bg"], [".flag", "color", "--warn-ink"],
  ["a.chip", "color", "--link"], [".refs .chip", "backgroundColor", "--chip-bg"], ["form", "backgroundColor", "--card"], ["form", "borderTopColor", "--line-2"], [".mic", "backgroundColor", "--mic-bg"]];
const rbDarkSample = function (list) {
  const sh = window.__h.host.shadowRoot, out = {};
  if (sh.activeElement && sh.activeElement.blur) sh.activeElement.blur(); // an open panel focuses the input, and form:focus-within is --navy; sample the resting form
  for (const [sel, prop] of list) { const n = sh.querySelector(sel); out[sel + "|" + prop] = n ? getComputedStyle(n)[prop] : null; }
  return out;
};

test("T-073 dark and auto (real browser): computed colours follow the dark table; every visible text is 4.5:1; auto flips live", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const D = W.THEME.dark, L = W.THEME.light;
  const report = {};
  try {
    // 1. dark under a light system, auto under a dark system: the dark table, every pair and the walk
    for (const [theme, scheme] of [["dark", "light"], ["dark", "dark"], ["auto", "dark"]]) {
      const label = theme + " theme under a " + scheme + " system";
      const { ctx, page } = await rbPage(browser, { w: 1280, h: 800, scheme });
      try {
        await page.evaluate(rbFixture, Object.assign({}, RB_WALK_FIXTURES.anonymous, { theme, voice: true }));
        const got = await page.evaluate(rbDarkSample, DARK_SAMPLE);
        for (const [sel, prop, v] of DARK_SAMPLE) assert.equal(got[sel + "|" + prop], hexRgb(D[v]), label + ": " + sel + " " + prop + " follows " + v);
        const cs = await page.evaluate(() => { const r = window.__h.host.shadowRoot.querySelector(".root"); return { scheme: getComputedStyle(r).colorScheme, theme: r.getAttribute("data-theme") }; });
        assert.equal(cs.scheme, "dark", label + ": color-scheme is dark");
        assert.equal(cs.theme, theme);
      } finally { await ctx.close(); }
      const seen = await rbWalkAll(browser, theme, scheme, label);
      assert.deepEqual(seen.failures, [], label + ": every text 4.5:1 and every control border 3:1");
      assert.ok(seen.rows >= 120, label + ": the walk covered " + seen.rows + " text elements");
      assert.ok(seen.borders >= 12, label + ": " + seen.borders + " control borders");
      assert.ok(seen.placeholder.length === 12 && seen.placeholder.every((x) => x >= 4.5), label + ": the placeholder was read in every run (" + seen.placeholder.join(",") + ")");
      report[label] = { texts: seen.rows, lowestText: seen.lowest, borders: seen.borders, lowestBorder: seen.lowestBorder, placeholder: Math.min(...seen.placeholder), exempt: Array.from(new Set(seen.exempt)) };
    }
    // 2. light, auto under a light system, and no option under a dark system stay on the light table
    for (const [theme, scheme] of [[undefined, "dark"], ["light", "dark"], ["auto", "light"], ["light", "light"]]) {
      const label = "theme " + theme + " under a " + scheme + " system";
      const { ctx, page } = await rbPage(browser, { w: 1280, h: 800, scheme });
      try {
        await page.evaluate(rbFixture, Object.assign({}, RB_WALK_FIXTURES.anonymous, { theme }));
        const got = await page.evaluate(rbDarkSample, DARK_SAMPLE);
        for (const [sel, prop, v] of DARK_SAMPLE) assert.equal(got[sel + "|" + prop], hexRgb(L[v]), label + ": " + sel + " " + prop + " stays on the light table (" + v + ")");
      } finally { await ctx.close(); }
    }
    // 3. auto flips live with no reload, both ways; light and a missing option do not flip
    for (const [theme, flips] of [["auto", true], ["light", false], [undefined, false]]) {
      const { ctx, page } = await rbPage(browser, { w: 1280, h: 800, scheme: "light" });
      try {
        await page.evaluate(rbFixture, { theme, send: ["claims"] });
        const bg = () => page.evaluate(() => getComputedStyle(window.__h.host.shadowRoot.querySelector(".panel")).backgroundColor);
        assert.equal(await bg(), hexRgb(L["--bg"]), String(theme) + ": light system, light");
        await page.emulateMedia({ colorScheme: "dark" });
        assert.equal(await bg(), flips ? hexRgb(D["--bg"]) : hexRgb(L["--bg"]), String(theme) + ": after the system turned dark");
        await page.emulateMedia({ colorScheme: "light" });
        assert.equal(await bg(), hexRgb(L["--bg"]), String(theme) + ": after the system turned light again");
        const kept = await page.evaluate(() => window.__h.history().length);
        assert.ok(kept >= 2, "the chat survived the flips: no reload");
      } finally { await ctx.close(); }
    }
    // 4. the crisis block, the tag and the error line stay distinct in dark, with the helpline and the 2 px border
    {
      const { ctx, page } = await rbPage(browser, { w: 1280, h: 800, scheme: "dark" });
      try {
        await page.evaluate(rbFixture, { theme: "auto", send: ["claims", "crisis", "boom"] });
        const m = await page.evaluate(() => {
          const sh = window.__h.host.shadowRoot, g = (s, p) => getComputedStyle(sh.querySelector(s))[p];
          return { botBorder: g(".m.bot:not(.welcome)", "borderTopColor"), crisisBorder: g(".m.crisis", "borderTopColor"), crisisWidth: g(".m.crisis", "borderTopWidth"), crisisBg: g(".m.crisis", "backgroundColor"),
            cardBg: g(".m.bot:not(.welcome)", "backgroundColor"), flagBorder: g(".flag", "borderTopColor"), errBorder: g(".m.err", "borderTopColor"), errColor: g(".m.err", "color"), inkColor: g(".m.bot:not(.welcome)", "color"), crisisText: sh.querySelector(".m.crisis").textContent };
        });
        assert.notEqual(m.crisisBorder, m.botBorder); assert.equal(m.crisisWidth, "2px"); assert.notEqual(m.crisisBg, m.cardBg);
        assert.equal(m.flagBorder, "rgb(234, 170, 67)", "the tag keeps its gold border");
        assert.notEqual(m.errBorder, m.botBorder); assert.equal(m.errBorder, hexRgb(D["--red"])); assert.equal(m.errColor, hexRgb(D["--red-ink"])); assert.notEqual(m.errColor, m.inkColor);
        assert.match(m.crisisText, /14416/); assert.match(m.crisisText, /112/); assert.match(m.crisisText, /Tele-MANAS 14416 \(24x7\) · Emergency 112/);
      } finally { await ctx.close(); }
    }
    // 5. the partner colour is the same in every theme: --c and --ct on the root, and light text on dark partner colours, dark text on light ones
    for (const [theme, color, ct] of [["dark", "#ffee00", "rgb(27, 31, 35)"], ["dark", "#fff", "rgb(27, 31, 35)"], ["dark", "#000", "rgb(255, 255, 255)"], ["auto", "#ffee00", "rgb(27, 31, 35)"]]) {
      const { ctx, page } = await rbPage(browser, { w: 1280, h: 800, scheme: "dark" });
      try {
        await page.evaluate(rbFixture, { theme, color });
        const m = await page.evaluate(() => { const sh = window.__h.host.shadowRoot, h = getComputedStyle(sh.querySelector(".head")); return { bg: h.backgroundColor, fg: h.color }; });
        assert.equal(m.bg, hexRgb(color), theme + " " + color + ": the header keeps the partner colour");
        assert.equal(m.fg, ct, theme + " " + color + ": and its own text colour");
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  t.diagnostic("DARK-WALK " + JSON.stringify(report)); // read from the run output for the evidence file
});

// ======================================================================================================
// T-073 U3: page layout (spec WX-9 to WX-12; contract W8, W9). The float checks sit in the same tests as the page checks.
// ======================================================================================================

const selectorsOf = (r) => r.sel.split(",").map((x) => x.trim());
const STYLE_PROPS = ["left", "top", "width", "height", "right", "bottom"];

test("T-073 layout page: it is open at mount, with no bubble, no Close button, no grips and no focus taken", () => {
  const fl = setup({});
  assert.equal(fl.panel.hidden, true, "float: closed at mount");
  assert.equal(fl.bubble.hidden, false, "float: the bubble is shown");
  assert.equal(fl.close.hidden, false, "float: the Close button is shown");
  assert.ok(byClass(fl.shadow, "grip") && byClass(fl.shadow, "grip-tl"), "float: both resize grips exist");
  const pg = setup({ layout: "page" });
  assert.equal(pg.panel.hidden, false, "page: open at mount");
  assert.equal(pg.bubble.hidden, true, "page: no bubble");
  assert.equal(pg.close.hidden, true, "page: no Close button");
  assert.equal(byClass(pg.shadow, "grip"), null, "page: no resize grip");
  assert.equal(byClass(pg.shadow, "grip-tl"), null, "page: no second resize grip");
  assert.equal(pg.doc.activeElement, null, "page: the document's active element is untouched");
  assert.equal(pg.input.focused, 0, "page: the text box took no focus");
  assert.equal(pg.bubble.focused + pg.close.focused, 0, "page: nothing else took focus");
  const hist = pg.h.history();
  assert.equal(hist.length, 1);
  assert.match(hist[0].text, /Virtual Counsellor/, "page: the welcome card names the product");
  assert.ok(byClass(pg.shadow, "welcome"), "page: and is drawn as the welcome card");
  // an author display rule beats the hidden attribute, so each hidden element has its own rule
  const rules = cssRules(styleText(pg));
  for (const sel of [".bubble[hidden]", ".close[hidden]"]) {
    assert.ok(rules.some((r) => selectorsOf(r).indexOf(sel) >= 0 && /display:none/.test(r.body)), sel + " has its own display:none rule");
  }
  assert.ok(rules.some((r) => /data-layout=page/.test(r.sel) && /grip/.test(r.sel) && /display:none/.test(r.body)), "the grips are also hidden by CSS under the page layout");
});

test("T-073 layout page: no drag, no resize and no window-resize effect; the float layout still moves and resizes", () => {
  const fl = setup({});
  fl.h.open();
  fl.head.fire("pointerdown", { clientX: 900, clientY: 200, pointerId: 7 });
  fl.head.fire("pointermove", { clientX: 400, clientY: 200, pointerId: 7 });
  fl.head.fire("pointerup", { pointerId: 7 });
  assert.equal(px(fl.panel.style.left), 888 - 500, "float: a 500 px header drag moves the panel");
  const g = byClass(fl.shadow, "grip");
  g.fire("pointerdown", { clientX: 1268, clientY: 716, pointerId: 3 });
  g.fire("pointermove", { clientX: 1268, clientY: 700, pointerId: 3 });
  assert.ok(fl.panel.style.height, "float: the grip resizes it");
  const pg = setup({ layout: "page" });
  pg.head.fire("pointerdown", { clientX: 900, clientY: 200, pointerId: 7 });
  pg.head.fire("pointermove", { clientX: 400, clientY: 200, pointerId: 7 });
  pg.head.fire("pointermove", { clientX: 900, clientY: 700, pointerId: 7 });
  pg.head.fire("pointerup", { pointerId: 7 });
  assert.deepEqual(pg.head.captured, [], "page: the header never captures the pointer");
  for (const p of STYLE_PROPS) assert.equal(pg.panel.style[p], undefined, "page: inline " + p + " stays unset after a drag");
  pg.win.resizeTo(700, 500);
  pg.win.resizeTo(1600, 900);
  for (const p of STYLE_PROPS) assert.equal(pg.panel.style[p], undefined, "page: inline " + p + " stays unset after a window resize");
  assert.equal((pg.win.handlers.resize || []).length, 0, "page: no window resize listener");
  assert.equal(pg.panel.hidden, false);
});

test("T-073 layout page: Esc does not close it, the Esc event is not stopped, and close() does nothing; destroy() still removes it", () => {
  const fl = setup({});
  fl.h.open();
  const fe = fl.shadow.fire("keydown", { key: "Escape" });
  assert.equal(fl.panel.hidden, true, "float: Esc closes");
  assert.equal(fe.stopped, true, "float: the Esc event is stopped, as in v1.2.0");
  fl.h.open(); fl.h.close();
  assert.equal(fl.panel.hidden, true, "float: close() closes");
  const pg = setup({ layout: "page" });
  const pe = pg.shadow.fire("keydown", { key: "Escape" });
  assert.equal(pg.panel.hidden, false, "page: Esc does not close it");
  assert.equal(pe.stopped, false, "page: propagation continues");
  assert.equal(pe.defaultPrevented, false, "page: the default is not prevented");
  pg.h.close(); pg.h.close();
  assert.equal(pg.panel.hidden, false, "page: close(), twice, does nothing");
  pg.close.fire("click");
  pg.bubble.fire("click");
  assert.equal(pg.panel.hidden, false, "page: neither the Close button nor the bubble closes it");
  assert.equal(pg.doc.activeElement, null, "page: and nothing took focus");
  // destroy() works in both layouts: the host leaves the page, the listeners go, a later Esc or open() does nothing
  for (const q of [fl, pg]) {
    assert.ok(q.doc.body.children.indexOf(q.h.host) >= 0, "the host is on the page");
    q.h.close(); q.h.close();
    q.h.destroy();
    assert.equal(q.doc.body.children.indexOf(q.h.host), -1, "destroy() removes the host");
    assert.deepEqual(q.shadow.handlers.keydown || [], [], "destroy() removes the Esc listener");
    assert.deepEqual(q.input.handlers.keydown || [], [], "destroy() removes the text box listeners");
    const was = q.input.focused;
    q.h.open();
    assert.equal(q.input.focused, was, "after destroy() open() does nothing");
  }
});

test("T-073 layout page: with voice on, the Chat | Voice toggle still works and stays in the header", () => {
  for (const layout of ["float", "page"]) {
    const q = setup({ layout, voice: true });
    q.h.open();
    const voice = byLabel(q.shadow, "Voice mode"), chat = byLabel(q.shadow, "Chat mode");
    assert.ok(q.head.find((n) => n === voice) && q.head.find((n) => n === chat), layout + ": the toggle is in the header");
    assert.equal(q.h.mode(), "chat");
    voice.fire("click");
    assert.equal(q.h.mode(), "voice", layout + ": Voice works");
    assert.equal(q.panel.getAttribute("data-mode"), "voice");
    chat.fire("click");
    assert.equal(q.h.mode(), "chat", layout + ": Chat works");
  }
});

test("T-073 layout page: the pop-out button is the same in both layouts (1 Dec: hidden in key mode)", async () => {
  for (const layout of ["float", "page"]) {
    const q = setup({ layout });
    q.h.open();
    assert.equal(byLabel(q.shadow, "Open in a new window").hidden, true, layout + ": key mode has no pop-out page to open");
    assert.equal(byLabel(setup({ layout, site: "" }).shadow, "Open in a new window").hidden, true, layout + ": hidden with no site id");
    const signed = setup(Object.assign(AUTH_CFG({ color: "#1f5fbf", title: "Career Counsellor", voice: false }), { layout }), { fetch: authFetch() });
    await signed.h.ready;
    assert.equal(byLabel(signed.shadow, "Open in a new window").hidden, true, layout + ": absent when signed in");
  }
});

test("T-073 layout page: the CSS fills the viewport and keeps the footer rules", () => {
  const css = styleText(setup({ layout: "page" }));
  const rules = cssRules(css);
  const page = rules.find((r) => r.sel === ".root[data-layout=page] .panel");
  assert.ok(page, "a page-layout panel rule exists");
  for (const d of ["position:fixed", "top:0", "right:0", "bottom:0", "left:0", "width:auto", "height:auto", "max-width:none", "border:0", "border-radius:0", "box-shadow:none"]) {
    assert.ok(page.body.split(";").indexOf(d) >= 0, "the page panel has " + d);
  }
  // the footer and the crisis block are never hidden by any block
  for (const r of rules) {
    if (selectorsOf(r).some((s) => /(^|[\s>+~])\.foot(\b|$)/.test(s) || /\.crisis/.test(s))) assert.doesNotMatch(r.body, /display:none/, "no display:none on " + r.sel);
  }
  assert.ok(rules.some((r) => selectorsOf(r).indexOf(".foot") >= 0 || /^\.foot\b/.test(r.sel)), "the footer rule is still there");
  assert.match(WIDGET_SRC(), /"\.foot\{flex:none;/, "the pinned footer rule is kept");
});

// ---- real browser: page layout, and the 12-combination matrix -------------------------------------------------------

const RB_PAGE_SIZES = [[360, 640], [360, 320], [1280, 800], [1920, 1080], [360, 300], [400, 340]];

test("T-073 page layout (real browser): the panel is the viewport, with no bubble, no Close, no grip, no drag, no focus and no Esc close", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  let runs = 0;
  try {
    for (const [w, h] of RB_PAGE_SIZES) {
      for (const layout of ["page", "float"]) {
        const { ctx, page, errors } = await rbPage(browser, { w, h });
        try {
          await page.evaluate(() => { window.__esc = 0; window.__escPrevented = null; window.addEventListener("keydown", (e) => { if (e.key === "Escape") { window.__esc++; window.__escPrevented = e.defaultPrevented; } }); });
          const before = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
          await page.evaluate(rbFixture, { layout, noOpen: layout === "page", settle: 100 });
          const m = await page.evaluate(() => {
            const sh = window.__h.host.shadowRoot, g = (s) => sh.querySelector(s), cs = (s, p) => getComputedStyle(g(s))[p];
            const r = g(".panel").getBoundingClientRect();
            return { rect: [r.left, r.top, r.right, r.bottom], vw: document.documentElement.clientWidth, vh: window.innerHeight, hidden: g(".panel").hidden, pos: cs(".panel", "position"),
              bw: cs(".panel", "borderTopWidth"), rad: cs(".panel", "borderTopLeftRadius"), shadow: cs(".panel", "boxShadow"), bubble: cs(".bubble", "display"), close: cs(".close", "display"),
              grip: !!g(".grip"), gripTl: !!g(".grip-tl"), active: document.activeElement && document.activeElement.tagName, shActive: sh.activeElement ? sh.activeElement.tagName : null,
              inline: ["left", "top", "width", "height"].map((p) => g(".panel").style[p]), layoutAttr: g(".root").getAttribute("data-layout") };
          });
          const label = layout + " " + w + "x" + h;
          assert.equal(m.layoutAttr, layout, label);
          if (layout === "page") {
            assert.equal(m.hidden, false, label + ": open at mount");
            assert.ok(Math.abs(m.rect[0]) <= 1 && Math.abs(m.rect[1]) <= 1 && Math.abs(m.rect[2] - m.vw) <= 1 && Math.abs(m.rect[3] - m.vh) <= 1, label + ": the panel is the viewport " + JSON.stringify(m.rect) + " vs " + m.vw + "x" + m.vh);
            assert.equal(m.pos, "fixed"); assert.equal(m.bw, "0px", label + ": no border"); assert.equal(m.rad, "0px", label + ": no radius"); assert.equal(m.shadow, "none", label + ": no shadow");
            assert.equal(m.bubble, "none", label + ": the bubble is not displayed"); assert.equal(m.close, "none", label + ": the Close button is not displayed");
            assert.equal(m.grip || m.gripTl, false, label + ": no grip");
            assert.equal(m.active, before, label + ": the document's active element is unchanged"); assert.equal(m.shActive, null, label + ": the widget took no focus");
            // a 500 px header drag, both grips (absent), then Esc and a window resize
            const hb = await page.evaluate(() => { const r = window.__h.host.shadowRoot.querySelector(".head").getBoundingClientRect(); return [r.left + 40, r.top + 20]; });
            await page.mouse.move(hb[0], hb[1]); await page.mouse.down(); await page.mouse.move(hb[0] - 300, hb[1] + 500, { steps: 6 }); await page.mouse.up();
            const after = await page.evaluate(() => { const p = window.__h.host.shadowRoot.querySelector(".panel"); const r = p.getBoundingClientRect(); return { inline: ["left", "top", "width", "height"].map((q) => p.style[q]), rect: [r.left, r.top, r.right, r.bottom] }; });
            assert.deepEqual(after.inline, ["", "", "", ""], label + ": a header drag leaves the inline rectangle unset");
            assert.deepEqual(after.rect, m.rect, label + ": and the panel did not move");
            await page.evaluate(() => { const ta = window.__h.host.shadowRoot.querySelector("textarea"); ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true })); });
            const esc = await page.evaluate(() => ({ n: window.__esc, prevented: window.__escPrevented, hidden: window.__h.host.shadowRoot.querySelector(".panel").hidden }));
            assert.equal(esc.hidden, false, label + ": Esc does not close it"); assert.equal(esc.n, 1, label + ": the Esc event reached the page"); assert.equal(esc.prevented, false, label + ": and was not prevented");
            await page.setViewportSize({ width: w + 40, height: h + 40 });
            const r2 = await page.evaluate(() => { const r = window.__h.host.shadowRoot.querySelector(".panel").getBoundingClientRect(); return [r.right, r.bottom, document.documentElement.clientWidth, window.innerHeight]; });
            assert.ok(Math.abs(r2[0] - r2[2]) <= 1 && Math.abs(r2[1] - r2[3]) <= 1, label + ": still the viewport after the window changed size");
            const d = await page.evaluate(() => { const hp = window.__h; hp.close(); hp.close(); return window.__h.host.shadowRoot.querySelector(".panel").hidden; });
            assert.equal(d, false, label + ": close() twice does nothing");
          } else {
            assert.equal(m.hidden, false, label + ": the float panel is open here too (the fixture opens it)");
            assert.equal(m.bubble, "flex", label + ": float shows the bubble"); assert.notEqual(m.close, "none", label + ": float shows Close");
            assert.equal(m.grip && m.gripTl, true, label + ": float draws both grips");
            assert.notEqual(m.shadow, "none", label + ": float keeps its shadow");
            const hb = await page.evaluate(() => { const r = window.__h.host.shadowRoot.querySelector(".head").getBoundingClientRect(); return [r.left + 40, r.top + 20]; });
            await page.mouse.move(hb[0], hb[1]); await page.mouse.down(); await page.mouse.move(Math.max(hb[0] - 60, 5), hb[1] + 30, { steps: 4 }); await page.mouse.up();
            const inl = await page.evaluate(() => ["left", "top"].map((q) => window.__h.host.shadowRoot.querySelector(".panel").style[q]));
            assert.ok(inl[0] && inl[1], label + ": float: a header drag sets the inline rectangle " + JSON.stringify(inl));
            await page.evaluate(() => { const ta = window.__h.host.shadowRoot.querySelector("textarea"); ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true })); });
            const esc = await page.evaluate(() => ({ n: window.__esc, hidden: window.__h.host.shadowRoot.querySelector(".panel").hidden }));
            assert.equal(esc.hidden, true, label + ": float: Esc closes"); assert.equal(esc.n, 0, label + ": float: the Esc event is stopped at the widget");
          }
          assert.deepEqual(errors, [], label + ": no page error");
          runs++;
        } finally { await ctx.close(); }
      }
    }
  } finally { await browser.close(); }
  assert.equal(runs, RB_PAGE_SIZES.length * 2);
  t.diagnostic("PAGE-LAYOUT runs=" + runs);
});

const RB_MATRIX_SIZES = [[360, 640], [360, 320], [1280, 800], [1920, 1080]];
const RB_MATRIX_HOSTILE = [[360, 300], [360, 340], [400, 340]];
const CRISIS_MESSAGE = "I am really sorry you are feeling this way. You are not alone.";

async function rbMatrixRun(browser, c) { // c: theme, layout, auth, sheet, w, h
  const spec = { theme: c.theme, layout: c.layout, auth: c.auth, facts: c.auth ? 12 : 0, sheet: c.auth ? c.sheet : undefined, send: ["crisis"] };
  const { ctx, page, errors } = await rbPage(browser, { w: c.w, h: c.h, scheme: c.theme === "auto" ? "dark" : "light" });
  const label = [c.theme, c.layout, c.auth ? "signed-in/" + c.sheet : "anonymous", c.w + "x" + c.h].join(" ");
  try {
    await page.evaluate(rbFixture, spec);
    const g = await page.evaluate(rbGeom);
    const extra = await page.evaluate(() => { const sh = window.__h.host.shadowRoot, w = sh.querySelector(".welcome"); return { welcome: w ? w.textContent : null, sheetShown: !!sh.querySelector(".facts:not([hidden])") || !!sh.querySelector(".sessions:not([hidden])") }; });
    assert.ok(g.lines >= 2, label + ": both footer lines are laid out (" + g.lines + ")");
    assert.equal(g.inside, true, label + ": both helpline lines lie inside the panel's padding box and the viewport (out by " + g.out + " px)");
    assert.equal(g.uncovered, true, label + ": elementFromPoint at the corners and the middle of each helpline line resolves to the footer");
    assert.equal(g.formInside, true, label + ": the composer is inside the panel");
    assert.equal(g.footText, true, label + ": the footer holds 14416 and 112");
    assert.ok(g.crisis && g.crisis.indexOf(CRISIS_MESSAGE) >= 0 && g.crisis.indexOf("Tele-MANAS 14416 (24x7) · Emergency 112") >= 0, label + ": the crisis block holds the server's message and the helpline");
    if (!c.auth) assert.match(String(extra.welcome), /Virtual Counsellor/, label + ": the welcome card names the product");
    if (c.auth) assert.equal(extra.sheetShown, true, label + ": the sheet is open");
    if (c.layout === "page") assert.ok(Math.abs(g.panel.right - g.vw) <= 1 && Math.abs(g.panel.bottom - g.vh) <= 1 && Math.abs(g.panel.left) <= 1 && Math.abs(g.panel.top) <= 1, label + ": the page panel is the viewport");
    assert.deepEqual(errors, [], label + ": no page error");
    return label;
  } finally { await ctx.close(); }
}

test("T-073 combined (real browser): the footer and the crisis block hold in all 12 combinations at 4 sizes, and at the hostile sizes with both sheets", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const runs = [];
  for (const theme of ["light", "dark", "auto"]) for (const layout of ["float", "page"]) {
    for (const [w, h] of RB_MATRIX_SIZES) { runs.push({ theme, layout, auth: false, w, h }); runs.push({ theme, layout, auth: true, sheet: "mem", w, h }); }
  }
  const main = runs.length;
  for (const theme of ["light", "dark", "auto"]) for (const layout of ["float", "page"]) {
    for (const [w, h] of RB_MATRIX_HOSTILE) { runs.push({ theme, layout, auth: false, w, h }); runs.push({ theme, layout, auth: true, sheet: "mem", w, h }); runs.push({ theme, layout, auth: true, sheet: "chats", w, h }); }
    for (const [w, h] of RB_MATRIX_SIZES) runs.push({ theme, layout, auth: true, sheet: "chats", w, h });
  }
  assert.equal(main, 48, "the 12 combinations x 4 sizes");
  const done = [];
  try {
    for (let i = 0; i < runs.length; i += 4) {
      const labels = await Promise.all(runs.slice(i, i + 4).map((c) => rbMatrixRun(browser, c)));
      done.push(...labels);
    }
  } finally { await browser.close(); }
  assert.equal(done.length, runs.length);
  t.diagnostic("MATRIX main=" + main + " hostile-and-chats=" + (runs.length - main) + " total=" + runs.length);
});

// ======================================================================================================
// T-073 U4: the memory picture (spec WX-13 to WX-19; contract W10, W11).
// ======================================================================================================

const PIC_LABEL = "A picture of what I remember about you: you in the middle, each fact around you. The list below has the details.";
const PIC_NOTE = "Showing some of what I remember. The list below has all of it.";
const clsOf = (n) => (n.attrs && n.attrs["class"]) || n.className || "";
const hasCls = (n, c) => (" " + clsOf(n) + " ").indexOf(" " + c + " ") >= 0;
const pics = (q) => q.shadow.findAll((n) => n.tagName === "SVG" && hasCls(n, "map"));
const picOf = (q) => pics(q)[0] || null;
const nodesOf = (pic) => pic.findAll((n) => n.tagName === "SVG" && n !== pic);
const textsOf = (pic) => pic.findAll((n) => n.tagName === "TEXT" || n.tagName === "TITLE").map((n) => n.textContent);
const noteOf = (q) => byClass(q.shadow, "mapnote");
const factRows = (q) => q.shadow.findAll((n) => n.className === "fact");
const rowLabel = (row) => row.children[0].textContent.replace(/ \((account|awaiting confirmation)\)$/, "");
const cutLbl = (s) => { if (s.length <= 14) return s; let c = s.slice(0, 14); if (/[\ud800-\udbff]$/.test(c)) c = c.slice(0, -1); return c + "…"; };
// The plain name the page shows for a saved key: words apart, first letter large (factName in the widget).
const plainLbl = (k) => { const w = k.replace(/[-_.\s]+/g, " ").trim(); return w.charAt(0).toUpperCase() + w.slice(1); };
const item = (i, over) => Object.assign({ factId: "f" + i, key: "interest_" + i, value: "value " + i, status: "confirmed", source: "chat", readOnly: false }, over || {});
const items = (n, over) => Array.from({ length: n }, (_, i) => item(i, over));
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 10));

// A signed-in mount whose profile answers come from state.items (and may be held back, or fail).
function memMount(state, extra) {
  state.holds = state.holds || [];
  const f = authFetch(async (url, init) => {
    if (url === AUTH_BASE + "/profile") {
      if (state.hold) { state.hold = false; return await new Promise((res) => state.holds.push(() => res(state.fail ? resp(500, {}) : resp(200, { memory: Object.assign({ items: state.items }, state.extraMemory || {}) }))));  }
      if (state.fail) return resp(500, {});
      return resp(200, { memory: state.raw !== undefined ? state.raw : Object.assign({ items: state.items }, state.extraMemory || {}) });
    }
    if (url === AUTH_BASE + "/threads" && init.method === "GET") return resp(200, { threads: [{ threadId: "owned-1", createdAt: "2026-10-27T10:00:00Z", lastActivityAt: "2026-10-27T10:00:00Z" }, { threadId: "owned-2", createdAt: "2026-10-26T10:00:00Z", lastActivityAt: "2026-10-26T10:00:00Z" }] });
    if (url === AUTH_BASE + "/threads/owned-2") return resp(200, { threadId: "owned-2", turns: [] });
    if (url === AUTH_BASE + "/threads/owned-1") return resp(200, { threadId: "owned-1", turns: [] });
    if (/\/decision$/.test(url)) { if (state.onDecision) state.onDecision(url, init); return state.decisionStatus ? resp(state.decisionStatus, {}) : resp(200, {}); }
    return null;
  });
  const q = setup(AUTH_CFG(), Object.assign({ fetch: f }, extra || {}));
  q.f = f;
  return q;
}

test("T-073 picture: three items give You and three fact nodes joined by three lines", async () => {
  const state = { items: items(3, { value: "India" }) };
  state.items[1].status = "proposed";
  const q = memMount(state);
  await q.h.ready; q.h.open();
  const all = pics(q);
  assert.equal(all.length, 1, "one picture");
  const pic = all[0];
  const facts = byClass(q.shadow, "facts");
  assert.equal(facts.children[0].tagName, "STRONG", "the sheet's title comes first");
  assert.equal(facts.children[1], pic, "the picture follows the title and comes before the first fact row");
  assert.equal(facts.children[2].className, "fact", "then the list");
  assert.equal(pic.parentNode, facts, "the picture is inside .facts");
  const texts = pic.findAll((n) => n.tagName === "TEXT").map((n) => n.textContent);
  assert.equal(texts.filter((x) => x === "You").length, 1, "one You");
  assert.equal(nodesOf(pic).length, 3, "three fact nodes");
  assert.equal(pic.findAll((n) => n.tagName === "LINE").length, 3, "one line from the middle to each node");
  assert.equal(pic.findAll((n) => n.tagName === "CIRCLE").length, 1, "one middle circle");
  const titles = nodesOf(pic).map((n) => n.find((c) => c.tagName === "TITLE").textContent);
  assert.deepEqual(titles, ["Interest 0: India", "Interest 1: India", "Interest 2: India"], "each node's title is key: value, in list order");
  assert.deepEqual(factRows(q).map(rowLabel), titles, "the same rows as the list");
  assert.equal(pic.getAttribute("viewBox"), "0 0 320 80", "320 wide, max(64, 8 + 36 x 2 rows) high");
  assert.equal(noteOf(q), null, "no note for three");
  q.h.destroy();
});

test("T-073 picture: only items are drawn; the nodes and edges of the response are ignored", async () => {
  const state = { items: [null, { factId: "f1", key: "", value: "x" }, { factId: "f2", key: "no_value" }, { factId: "f3", key: "numeric", value: 5 }, { factId: "f4", key: "real", value: "fact", status: "confirmed" }],
    extraMemory: { nodes: [{ id: "n1", label: "OTHERNODE" }], edges: [{ from: "n1", to: "n2", label: "OTHEREDGE" }] } };
  const q = memMount(state);
  await q.h.ready; q.h.open();
  const pic = picOf(q);
  assert.ok(pic);
  assert.equal(nodesOf(pic).length, factRows(q).length, "one node per list row");
  assert.equal(nodesOf(pic).length, 2, "the empty key is a list row (key is a string), the others are skipped as the list skips them");
  assert.doesNotMatch(pic.textContent, /OTHERNODE|OTHEREDGE|n1|n2/);
  assert.doesNotMatch(q.shadow.textContent, /OTHERNODE|OTHEREDGE/);
  const code = stripComments(WIDGET_SRC());
  assert.doesNotMatch(code, /\.(nodes|edges)\b|["'](nodes|edges)["']|\[\s*["'](nodes|edges)/, "the source never reads nodes or edges");
  q.h.destroy();
});

test("T-073 picture: nothing is drawn with no items, for an anonymous visitor, or when memory cannot be read", async () => {
  const cases = [
    ["items:[]", { items: [] }],
    ["only invalid rows", { items: [null, { key: "a" }, { key: "b", value: 1 }, 7, "x"] }],
  ];
  for (const [name, state] of cases) {
    const q = memMount(state); await q.h.ready; q.h.open();
    assert.equal(pics(q).length, 0, name + ": no picture");
    assert.equal(noteOf(q), null, name + ": no note");
    assert.match(q.shadow.textContent, /Nothing saved yet\./, name);
    q.h.destroy();
  }
  { const q = memMount({ raw: {} }); await q.h.ready; q.h.open();
    assert.equal(pics(q).length, 0, "memory:{}: no picture"); assert.match(q.shadow.textContent, /Memory unavailable\. Please refresh before making a decision\./); q.h.destroy(); }
  { const q = memMount({ fail: true, items: items(3) }); await q.h.ready; q.h.open();
    assert.equal(pics(q).length, 0, "a failed read: no picture"); assert.match(q.shadow.textContent, /Memory unavailable/); q.h.destroy(); }
  { // an anonymous visitor: no memory box, no picture, even when the reply carries profileFactsUsed
    const f = async () => resp(200, { state: "ok", message: "Hi", claims: [], sources: [], profileFactsUsed: [{ key: "k", value: "v" }] });
    const q = setup({}, { fetch: f }); q.h.open(); await sendText(q, "hello"); await tick();
    assert.equal(pics(q).length, 0, "anonymous: no picture"); assert.equal(q.shadow.findAll((n) => n.tagName === "SVG" && hasCls(n, "map")).length, 0);
    assert.equal(byLabel(q.shadow, "What I remember"), null, "anonymous: no What I remember button"); q.h.destroy(); }
  { // the sheet says "Not loaded yet." while a chat switch is in flight: no picture then, a picture when the new list arrives
    const state = { items: items(2, { value: "A" }) };
    const q = memMount(state); await q.h.ready; q.h.open();
    assert.equal(nodesOf(picOf(q)).length, 2);
    state.hold = true; state.items = items(3, { value: "B" });
    const p = q.h.selectThread("owned-2"); await tick(20);
    assert.match(q.shadow.textContent, /Not loaded yet\./);
    assert.equal(pics(q).length, 0, "no picture while the sheet says Not loaded yet.");
    state.holds.shift()(); await p;
    assert.equal(pics(q).length, 1); assert.equal(nodesOf(picOf(q)).length, 3, "the new chat's set is drawn");
    q.h.destroy(); }
});

test("T-073 picture: at most 8 nodes, in list order, and no number anywhere", async () => {
  const note = PIC_NOTE;
  for (const [name, list] of [["1", items(1)], ["8", items(8)], ["9", items(9)], ["100", items(100)], ["20 with one key", items(20, { key: "same_key" })].map((x, i) => i === 1 ? x : x)]) {
    const arr = Array.isArray(name) ? null : list;
    const state = { items: arr };
    const q = memMount(state); await q.h.ready; q.h.open();
    const pic = picOf(q);
    const n = Math.min(8, arr.length);
    assert.equal(nodesOf(pic).length, n, name + " items: " + n + " nodes");
    assert.deepEqual(nodesOf(pic).map((x) => x.find((c) => c.tagName === "TITLE").textContent), arr.slice(0, n).map((it) => plainLbl(it.key) + ": " + it.value), name + ": the first 8, in list order");
    assert.equal(factRows(q).length, arr.length, name + ": the list holds every item");
    const allowed = new Set(["You"]);
    arr.slice(0, n).forEach((it) => { allowed.add(cutLbl(plainLbl(it.key))); allowed.add(cutLbl(it.value)); allowed.add(plainLbl(it.key) + ": " + it.value); });
    const strings = textsOf(pic);
    assert.ok(strings.length > 0 && strings.every((s) => allowed.has(s)), name + ": every string is You or a drawn fact's: " + JSON.stringify(strings.filter((s) => !allowed.has(s))));
    const nt = noteOf(q);
    if (arr.length > 8) { assert.ok(nt, name + ": a note"); assert.equal(nt.textContent, note); assert.match(nt.textContent, /^[^0-9]*$/); assert.equal(nt.tagName, "P"); assert.equal(nt.parentNode, pic.parentNode); assert.equal(pic.parentNode.children.indexOf(nt), pic.parentNode.children.indexOf(pic) + 1, "the note follows the picture"); }
    else assert.equal(nt, null, name + ": no note");
    q.h.destroy();
  }
  // a fact's own digits are allowed as part of its cut text only
  const q = memMount({ items: [item(0, { key: "class", value: "12th" })] }); await q.h.ready; q.h.open();
  assert.deepEqual(textsOf(picOf(q)).sort(), ["12th", "You", "Class", "Class: 12th"].sort());
  q.h.destroy();
});

const HOSTILE_VALUES = ['<img src=x onerror="window.__x=1">', "<script>window.__x=2</script>", "</text><circle r=999 />", '"><svg onload=1>', "javascript:alert(1)", "https://evil.test/", "\u0000", "&amp;"];
const shapeOf = (pic) => { const els = [pic].concat(pic.findAll(() => true).filter((n) => n !== pic)); return { count: els.length, tags: els.map((n) => n.tagName).join(","), attrs: els.map((n) => Object.keys(n.attrs).sort().join("|")).join(",") }; };

test("T-073 picture: fact text is text only; hostile values add no element, attribute or link", async () => {
  async function shape(key, value) {
    const q = memMount({ items: [item(0, { key, value }), item(1, { key: "plain", value: "plain" })] }); await q.h.ready; q.h.open();
    const pic = picOf(q); const s = shapeOf(pic);
    const els = pic.findAll(() => true);
    const tags = new Set(els.map((n) => n.tagName));
    for (const t of tags) assert.ok(["SVG", "RECT", "LINE", "CIRCLE", "TEXT", "TITLE"].indexOf(t) >= 0, "only the fixed element set, not " + t);
    for (const n of els) {
      for (const a of Object.keys(n.attrs)) {
        assert.doesNotMatch(a, /^(href|xlink:href|style|on.*|tabindex)$/i, "no " + a + " attribute on " + n.tagName);
        const v = String(n.attrs[a]);
        if (typeof value === "string" && value.length > 2) assert.equal(v.indexOf(value), -1, "no attribute holds the item's text");
        if (key.length > 2) assert.equal(v.indexOf(key), -1);
      }
      assert.equal(n.className, "", "the class is set with setAttribute, never className, on " + n.tagName);
    }
    assert.equal(pic.findAll((n) => n.tagName === "A").length, 0);
    assert.equal(q.shadow.findAll((n) => n.tagName === "IMG" || n.tagName === "SCRIPT").length, 0, "no element came out of the text");
    const nt = pic.findAll((n) => n.tagName === "TITLE")[0];
    assert.equal(nt.textContent, plainLbl(key).slice(0, 128) + ": " + value.slice(0, 1000), "the text reached the page through textContent, whole, in the title");
    q.h.destroy();
    return s;
  }
  const plain = await shape("plain_key", "plain value");
  for (const v of HOSTILE_VALUES) {
    assert.deepEqual(await shape("plain_key", v), plain, "hostile value " + JSON.stringify(v) + ": the same element count and attribute names as a plain value");
    assert.deepEqual(await shape(v, "plain value"), plain, "hostile key " + JSON.stringify(v));
  }
  const code = stripComments(WIDGET_SRC());
  assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|xlink/);
  const fn = /function memoryPicture[\s\S]*?\r?\n  }\r?\n/.exec(code);
  assert.ok(fn, "memoryPicture is in the file");
  assert.doesNotMatch(fn[0], /\.className\s*=|\.innerHTML|\.style\b|setAttribute\(\s*["'](href|style|on)/, "memoryPicture sets class with setAttribute and never touches style, href or event attributes");
});

test("T-073 picture: long and wide labels are cut with an ellipsis, whole characters only, and the full text is in the title", async () => {
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const cases = [
    ["k".repeat(200), "12th"], ["short", "\u{1F600}".repeat(40)], ["a", "a" + "\u{1F600}".repeat(20)], ["भाषा", "मुझे इंजीनियरिंग पसंद है और विज्ञान"],
    ["exactly14chars", "fifteen_chars_x"], ["WWWWWWWWWWWWWW", "WWWWWWWWWWWWWW"],
  ];
  for (const [key, value] of cases) {
    const q = memMount({ items: [item(0, { key, value })] }); await q.h.ready; q.h.open();
    const pic = picOf(q), node = nodesOf(pic)[0];
    const lines = node.findAll((n) => n.tagName === "TEXT").map((n) => n.textContent);
    assert.equal(lines.length, 2, "two text lines");
    assert.equal(lines[0], cutLbl(plainLbl(key)), "the key is cut at 14 characters plus an ellipsis");
    assert.equal(lines[1], cutLbl(value), "the value too");
    for (const l of lines) { assert.equal(lone.test(l), false, "never inside a two-unit character: " + JSON.stringify(l)); assert.ok(l.length <= 15); }
    assert.equal(node.find((n) => n.tagName === "TITLE").textContent, plainLbl(key).slice(0, 128) + ": " + value.slice(0, 1000), "the full text is in the title");
    q.h.destroy();
  }
  assert.equal(cutLbl("exactly14chars"), "exactly14chars"); assert.equal(cutLbl("fifteen_chars_x"), "fifteen_chars_…");
});

test("T-073 picture: a screen reader gets one image with a label that points to the list", async () => {
  const q = memMount({ items: [item(0, { key: "key", value: 'try to set the label: "><x aria-label=y>' }), item(1)] }); await q.h.ready; q.h.open();
  const pic = picOf(q);
  assert.equal(pic.getAttribute("role"), "img");
  assert.equal(pic.getAttribute("aria-label"), PIC_LABEL);
  assert.equal(pic.getAttribute("focusable"), "false");
  assert.equal(pic.hasAttribute("tabindex"), false);
  assert.equal(pic.findAll((n) => n.hasAttribute && n.hasAttribute("tabindex")).length, 0, "no tabindex anywhere in the picture");
  assert.doesNotMatch(PIC_LABEL, /[0-9]/, "no number in the label");
  assert.equal(q.shadow.findAll((n) => n.attrs && n.attrs.role === "img").length, 1, "one image in the sheet");
  assert.equal(pic.findAll((n) => n.tagName === "BUTTON" || n.tagName === "INPUT" || n.tagName === "TEXTAREA").length, 0, "nothing in the picture can be tabbed to");
  assert.equal(pic.getAttribute("aria-label").indexOf("try to set"), -1, "no fact text in the label");
  q.h.destroy();
});

test("T-073 picture: a proposed fact is drawn dashed, a confirmed one solid", async () => {
  const state = { items: [item(0), item(1, { status: "proposed" }), item(2, { status: "confirmed" }), item(3, { status: "proposed", readOnly: false })] };
  const q = memMount(state); await q.h.ready; q.h.open();
  const marks = nodesOf(picOf(q)).map((n) => hasCls(n, "pr"));
  assert.deepEqual(marks, [false, true, false, true], "the pr class marks exactly the proposed facts");
  assert.ok(nodesOf(picOf(q)).every((n) => hasCls(n, "node")));
  const css = styleText(q);
  const dash = cssRules(css).find((r) => /(^|,)\.map \.pr rect(,|$)/.test(r.sel) || /\.pr rect/.test(r.sel));
  assert.ok(dash && /stroke-dasharray:[^;n][^;]*/.test(dash.body) && !/stroke-dasharray:none/.test(dash.body), "a dashed outline rule exists for .pr");
  const solid = cssRules(css).filter((r) => /\.map rect/.test(r.sel) && !/\.pr/.test(r.sel));
  assert.ok(solid.length > 0 && solid.every((r) => !/stroke-dasharray:(?!none)/.test(r.body)), "a plain node has no dash");
  q.h.destroy();
});

test("T-073 picture: after Confirm, Reject, Correct, Forget, a poll, a failed decision (409) and a chat switch the picture follows the list", async () => {
  const same = (q, label) => {
    const rows = factRows(q).map(rowLabel).slice(0, 8);
    const all = pics(q);
    if (!rows.length) { assert.equal(all.length, 0, label + ": no picture without rows"); return; }
    assert.equal(all.length, 1, label + ": exactly one picture");
    assert.deepEqual(nodesOf(all[0]).map((n) => n.find((c) => c.tagName === "TITLE").textContent), rows, label + ": the picture shows the list's items, in order");
  };
  // Forget (3 -> 2), Confirm (proposed -> confirmed: the dash goes), Correct, 409
  const state = { items: [item(0), item(1, { status: "proposed" }), item(2)] };
  const q = memMount(state); await q.h.ready; q.h.open();
  same(q, "start"); assert.equal(nodesOf(picOf(q)).length, 3);
  state.onDecision = (url, init) => { const b = JSON.parse(init.body); if (b.action === "erase") state.items = state.items.filter((x) => url.indexOf("/" + x.factId + "/") < 0); if (b.action === "confirm") state.items = state.items.map((x) => url.indexOf("/" + x.factId + "/") >= 0 ? { ...x, status: "confirmed" } : x); if (b.action === "correct") state.items = state.items.map((x) => url.indexOf("/" + x.factId + "/") >= 0 ? { ...x, value: b.value } : x); };
  byLabel(q.shadow, "Forget interest 2").fire("click"); await tick(30);
  same(q, "after Forget"); assert.equal(nodesOf(picOf(q)).length, 2);
  assert.deepEqual(nodesOf(picOf(q)).map((n) => hasCls(n, "pr")), [false, true]);
  byLabel(q.shadow, "Save interest 1").fire("click"); await tick(30);
  same(q, "after Confirm"); assert.deepEqual(nodesOf(picOf(q)).map((n) => hasCls(n, "pr")), [false, false], "the dash went with the status");
  const edit = q.shadow.find((n) => n.tagName === "INPUT" && n.attrs["aria-label"] === "Correct value for interest 0");
  edit.value = "corrected"; byLabel(q.shadow, "Correct interest 0").fire("click"); await tick(30);
  same(q, "after Correct"); assert.equal(nodesOf(picOf(q)).find((n) => true).find((c) => c.tagName === "TITLE").textContent, "Interest 0: corrected");
  state.decisionStatus = 409; state.onDecision = () => { state.items = state.items.concat([item(7, { key: "arrived", value: "meanwhile" })]); };
  byLabel(q.shadow, "Forget interest 0").fire("click"); await tick(30);
  same(q, "after a 409"); assert.match(q.shadow.textContent, /Memory changed/); assert.equal(nodesOf(picOf(q)).length, 3, "the list was rebuilt, so the picture is too, with no stale node");
  q.h.destroy();
  // Reject: the default profile carries a pending change; rejecting it leaves one confirmed fact
  { let stale = false; const f = authFetch((url, init) => { if (/\/decision$/.test(url)) { stale = true; return resp(200, {}); } if (url.endsWith("/profile") && stale) return resp(200, { memory: { items: [{ factId: "fact-1", key: "preferred_country", value: "India", status: "confirmed", readOnly: false }] } }); });
    const r = setup(AUTH_CFG(), { fetch: f }); await r.h.ready; r.h.open();
    same(r, "pending change"); assert.equal(nodesOf(picOf(r)).length, 1);
    byLabel(r.shadow, "Don't save change to target country").fire("click"); await tick(30);
    same(r, "after Reject"); assert.equal(nodesOf(picOf(r)).length, 1); r.h.destroy(); }
  // a poll that brings a new proposal
  { const st = { items: items(2) }; const p = memMount(st, { profilePollMs: [20] }); await p.h.ready; p.h.open();
    assert.equal(nodesOf(picOf(p)).length, 2);
    st.items = st.items.concat([item(5, { status: "proposed", key: "new_one" })]);
    await sendText(p, "hello"); await tick(80);
    same(p, "after a poll"); assert.equal(nodesOf(picOf(p)).length, 3); assert.equal(hasCls(nodesOf(picOf(p))[2], "pr"), true); p.h.destroy(); }
  // a chat switch, and a refresh that arrives after the student has left the thread
  { const st = { items: items(2, { value: "A" }) }; const c = memMount(st); await c.h.ready; c.h.open();
    st.items = items(4, { value: "B" }); await c.h.selectThread("owned-2"); same(c, "after a chat switch"); assert.equal(nodesOf(picOf(c)).length, 4);
    st.hold = true; st.items = items(1, { key: "stale_thread", value: "X" });
    const old = c.h.refreshProfile(); await tick(10);
    st.items = items(2, { key: "fresh", value: "Y" }); await c.h.selectThread("owned-1");
    same(c, "on the new thread"); assert.equal(nodesOf(picOf(c)).length, 2);
    st.holds.shift()(); await old; await tick(10);
    same(c, "after the stale refresh arrived"); assert.doesNotMatch(c.shadow.textContent, /stale[_ ]thread/i, "the left thread's refresh is discarded and its picture is not drawn"); assert.equal(pics(c).length, 1);
    c.h.destroy(); }
});

test("T-073 picture: the stylesheet scales the picture, hides it on a short viewport and keeps the sheet's scroll rules", () => {
  const css = styleText(setup({}));
  const rules = cssRules(css);
  const map = rules.find((r) => r.sel === ".map" && !r.media);
  assert.ok(map, ".map rule");
  for (const d of ["display:block", "width:100%", "max-width:360px", "height:auto", "margin:4px auto 8px"]) assert.ok(map.body.split(";").indexOf(d) >= 0, ".map has " + d);
  assert.ok(rules.some((r) => r.sel === ".mapnote" && !r.media), ".mapnote rule");
  const short = rules.filter((r) => /max-height:420px/.test(r.media || "") && /\.map/.test(r.sel));
  assert.ok(short.some((r) => selectorsOf(r).indexOf(".map") >= 0 && selectorsOf(r).indexOf(".mapnote") >= 0 && /display:none/.test(r.body)), ".map and .mapnote are display:none at 420 px high or less");
  assert.ok(rules.some((r) => r.sel === ".memory" && /max-height:58%/.test(r.body) && /overflow-y:auto/.test(r.body)), ".memory keeps its 58% and its scroll");
  assert.equal(rules.filter((r) => /prefers-color-scheme/.test(r.media || "") && /\.map/.test(r.sel)).length, 0, "no picture colour sits in the media block: it uses the variables");
  assert.deepEqual(colourViolations(css), [], "the picture's colours are variables too");
  const text = rules.find((r) => /(^|,)\.map text(,|$)/.test(r.sel));
  assert.ok(text && /font-size:12px/.test(text.body), "the node text is 12 units");
});

// ---- real browser: the picture ---------------------------------------------------------------------------------

const rbPicture = function () {
  const sh = window.__h.host.shadowRoot;
  const map = sh.querySelector(".map"), facts = sh.querySelector(".facts"), memory = sh.querySelector(".memory"), note = sh.querySelector(".mapnote");
  const out = { present: !!map, display: map ? getComputedStyle(map).display : null, noteDisplay: note ? getComputedStyle(note).display : null, hasNote: !!note, x: typeof window.__x,
    factsScroll: facts ? [facts.scrollWidth, facts.clientWidth] : null, memScroll: memory ? [memory.scrollWidth, memory.clientWidth] : null, sheetHeight: facts ? facts.getBoundingClientRect().height : null };
  if (!map) return out;
  const mr = map.getBoundingClientRect();
  out.w = mr.width; out.h = mr.height; out.scale = mr.width / 320;
  const nodes = Array.from(map.querySelectorAll("svg"));
  out.nodes = nodes.length; out.lines = map.querySelectorAll("line").length;
  out.outside = []; out.fonts = []; out.proposed = 0; out.dashed = 0; out.solid = 0;
  for (const n of nodes) {
    const rr = n.querySelector("rect").getBoundingClientRect(), cs = getComputedStyle(n.querySelector("rect"));
    if (n.getAttribute("class").split(" ").indexOf("pr") >= 0) { out.proposed++; if (cs.strokeDasharray !== "none") out.dashed++; } else if (cs.strokeDasharray === "none") out.solid++;
    for (const t of n.querySelectorAll("text")) {
      const tr = t.getBoundingClientRect();
      const px = parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a;
      out.fonts.push(+px.toFixed(2));
      if (tr.left < rr.left - 0.75 || tr.right > rr.right + 0.75 || tr.top < rr.top - 0.75 || tr.bottom > rr.bottom + 0.75) out.outside.push({ text: t.textContent, text_box: [tr.left, tr.top, tr.right, tr.bottom].map((v) => +v.toFixed(1)), node: [rr.left, rr.top, rr.right, rr.bottom].map((v) => +v.toFixed(1)) });
    }
  }
  const you = Array.from(map.querySelectorAll("text")).find((t) => t.textContent === "You");
  if (you) { const yr = you.getBoundingClientRect(), cr = map.querySelector("circle").getBoundingClientRect(); out.youInside = yr.left >= cr.left - 0.5 && yr.right <= cr.right + 0.5 && yr.top >= cr.top - 0.5 && yr.bottom <= cr.bottom + 0.5; }
  return out;
};

test("T-073 picture (real browser): fits, text legible and inside its nodes, sheet never overflows sideways, footer and composer stay inside", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const heights = {}; let runs = 0; const asked = [];
  try {
    for (const theme of ["light", "dark"]) for (const [w, h] of [[360, 640], [768, 1024], [1280, 800]]) for (const facts of [1, 3, 8, 12, "hostile"]) {
      const { ctx, page, errors } = await rbPage(browser, { w, h });
      const label = [theme, w + "x" + h, "facts=" + facts].join(" ");
      try {
        await page.evaluate(rbFixture, { auth: true, facts, theme, sheet: "mem", send: facts === "hostile" ? [] : [] });
        const g = await page.evaluate(rbGeom), p = await page.evaluate(rbPicture);
        const want = facts === "hostile" ? 8 : Math.min(8, facts);
        assert.equal(p.present, true, label + ": a picture is drawn"); assert.notEqual(p.display, "none", label + ": and shown");
        assert.equal(p.nodes, want, label + ": nodes = min(8, facts)"); assert.equal(p.lines, want);
        assert.equal(p.hasNote, (facts === 12 || facts === "hostile") && true, label + ": the note appears only above 8 valid facts");
        assert.equal(p.x, "undefined", label + ": window.__x is undefined: nothing in the text ran");
        assert.deepEqual(p.outside, [], label + ": every node's text box lies inside its node rectangle");
        assert.equal(p.youInside, true, label + ": You lies inside its circle");
        assert.ok(p.fonts.every((f) => f >= 9), label + ": text at least 9 px even at this width: " + Math.min(...p.fonts));
        assert.ok(p.factsScroll[0] <= p.factsScroll[1] && p.memScroll[0] <= p.memScroll[1], label + ": no sideways overflow " + JSON.stringify([p.factsScroll, p.memScroll]));
        assert.equal(g.inside, true, label + ": the helpline lines are inside the panel"); assert.equal(g.uncovered, true, label + ": and uncovered"); assert.equal(g.formInside, true, label + ": the composer is inside");
        assert.equal(g.footText, true);
        // T-SI-1 (Vidysea retest 00062, 2 Dec): with pending "Save to your profile?" items the conversation was 24 px tall. It keeps room to read.
        assert.ok(g.logH >= 50, label + ": the conversation keeps at least 50 px with the memory sheet open (it was 24), got " + g.logH);
        assert.deepEqual(errors, [], label + ": no page error");
        if (w === 360 && h === 640 && facts === 12 && theme === "light") heights.twelve = g.logH;
        if (w === 360 && h === 640 && facts === 1 && theme === "light") heights.one = g.logH;
        if (w === 360 && h === 640 && facts === 0) heights.zero = g.logH;
        runs++;
      } finally { await ctx.close(); }
    }
    // the same panel with the sheet closed, for the record
    { const { ctx, page } = await rbPage(browser, { w: 360, h: 640 }); try { await page.evaluate(rbFixture, { auth: true, facts: 1, theme: "light" }); heights.closed = (await page.evaluate(rbGeom)).logH; /* one confirmed fact: the sheet stays closed (with 12 facts, 3 are proposed and the sheet opens by itself, as in v1.2.0) */ } finally { await ctx.close(); } }
    // two sheets toggled quickly: still one picture, the footer inside
    { const { ctx, page } = await rbPage(browser, { w: 360, h: 640 });
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 12, sheet: "mem" });
        for (let i = 0; i < 6; i++) await page.evaluate(() => { const sh = window.__h.host.shadowRoot; sh.querySelector('[aria-label="Past chats"]').click(); sh.querySelector('[aria-label="What I remember"]').click(); });
        const g = await page.evaluate(rbGeom), n = await page.evaluate(() => window.__h.host.shadowRoot.querySelectorAll(".map").length);
        assert.equal(n, 1, "one picture after toggling both sheets quickly"); assert.equal(g.inside, true); assert.equal(g.uncovered, true);
      } finally { await ctx.close(); } }
  } finally { await browser.close(); }
  assert.equal(runs, 30);
  t.diagnostic("PICTURE runs=" + runs + " conversation-height-at-360x640 " + JSON.stringify(heights));
});

test("T-SI-1 (real browser): with pending 'Save to your profile?' items both the conversation and the save card keep room, on the floating and the page layout, 421-800 px high", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  let runs = 0; const seen = {};
  try {
    for (const layout of [undefined, "page"]) for (const chats of [false, true]) for (const [w, h] of [[360, 640], [375, 667], [375, 560], [375, 500], [375, 430], [360, 480], [360, 421], [1280, 520], [1280, 559], [1280, 800]]) {
      const { ctx, page, errors } = await rbPage(browser, { w, h });
      const label = [layout || "float", chats ? "chats" : "no-sheet", w + "x" + h].join(" ");
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 12, layout });
        if (chats) await page.evaluate(() => window.__h.host.shadowRoot.querySelector('[aria-label="Past chats"]').click());
        const g = await page.evaluate(rbGeom);
        const m = await page.evaluate(() => { const sh = window.__h.host.shadowRoot, mb = sh.querySelector(".memory").getBoundingClientRect(), hd = sh.querySelector(".ask-head"), hr = hd ? hd.getBoundingClientRect() : null;
          return { asks: sh.querySelectorAll(".ask").length, memH: mb.height, folded: !!hd && hd.getAttribute("aria-expanded") === "false", headH: hr ? hr.height : 0, headInside: !!hr && hr.top >= mb.top - 0.5 && hr.bottom <= mb.bottom + 2, headOut: hr ? Math.round(hr.bottom - mb.bottom) : null, scrolls: sh.querySelector(".memory").scrollHeight > sh.querySelector(".memory").clientHeight + 1, memVisible: mb.height >= 1 }; });
        assert.ok(m.asks > 0, label + ": the fixture has a pending save card");
        assert.equal(g.inside, true, label + ": the helpline lines are inside the panel"); assert.equal(g.uncovered, true, label + ": and uncovered"); assert.equal(g.formInside, true, label + ": the composer is inside");
        assert.ok(g.logH >= (chats ? 35 : 50), label + ": the conversation keeps room (it was 24), got " + g.logH);
        // Known limit: a floating panel under 380 px (window 421-479 px high) with Past chats open has about 70 px for both; the card yields
        // while the one-tap picker is open and comes back when it closes. Everywhere else the card keeps room.
        const panelH = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".panel").getBoundingClientRect().height);
        // 3 Dec: the open card's list is capped at 140 px (the drop-down), so the box starts smaller and the conversation gains at every size
        // (floating 375x667: 79 -> 89 px; page 360x640: 166 -> 214). At the two tightest floating sizes the box is 3-4 px under the old 38
        // (360x421: 37, 375x560 with Past chats open: 35); folding the card frees the room there. The floor here is 34.
        // 14 Dec: on a cramped floating panel the card now arrives folded (one line, its header), which gives the conversation the room; a folded
        // card keeps room when its header is visible (measured: at 375x560 the box ends 1 px above the header's bottom edge). An open card keeps the 34 px floor.
        const roomy = !chats || layout === "page" || panelH >= 380;
        if (m.folded && roomy) { assert.equal(m.headInside, true, label + ": the folded card's header is visible (at most its 1 px bottom edge clipped), out by " + m.headOut); assert.ok(m.headH >= 20, label + ": the folded header is a tappable line, got " + m.headH); }
        // Cramped (floating, Past chats open, panel under 380 px): no floor. The box either yields fully (the known limit above) or its folded header stays reachable by scrolling.
        else if (m.folded) assert.ok(m.headInside || (m.scrolls && m.memVisible) || !m.memVisible, label + ": a folded header is visible, scrollable into view, or the box has fully yielded to the picker; never half-clipped and stuck (out by " + m.headOut + ", box " + m.memH + ")");
        else if (!m.folded && roomy) assert.ok(m.memH >= 34, label + ": the save card keeps room (it was 12-29 with a fixed floor), got " + m.memH);
        assert.deepEqual(errors, [], label + ": no page error");
        seen[label] = [Math.round(g.logH), Math.round(m.memH), m.folded ? "folded" : "open"];
        runs++;
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  assert.equal(runs, 40);
  t.diagnostic("T-SI-1 [conversation, save card] px " + JSON.stringify(seen));
});

test("T-073 picture (real browser): the text is at least 10 px with the panel at its 300 px floor; the picture is hidden at 420 px high and shown at 421", async (t) => {
  const browser = await rbLaunch(t);
  if (!browser) return;
  const seen = {};
  try {
    // 1. a tall viewport, the panel dragged down to its width floor with the real grip
    for (const theme of ["light", "dark"]) {
      const { ctx, page } = await rbPage(browser, { w: 360, h: 640 });
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 8, theme, sheet: "mem" });
        const grip = await page.evaluate(() => { const r = window.__h.host.shadowRoot.querySelector(".grip").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        await page.mouse.move(grip[0], grip[1]); await page.mouse.down(); await page.mouse.move(grip[0] - 300, grip[1], { steps: 8 }); await page.mouse.up();
        const wpx = await page.evaluate(() => window.__h.host.shadowRoot.querySelector(".panel").getBoundingClientRect().width);
        assert.ok(Math.abs(wpx - 300) <= 1, theme + ": the panel is at its 300 px floor (" + wpx + ")");
        const p = await page.evaluate(rbPicture);
        assert.notEqual(p.display, "none");
        assert.ok(p.fonts.length >= 16 && p.fonts.every((f) => f >= 10), theme + ": every rendered text is at least 10 px at the 300 px floor: " + Math.min(...p.fonts));
        assert.deepEqual(p.outside, [], theme + ": text inside its nodes at the floor");
        assert.ok(p.factsScroll[0] <= p.factsScroll[1], theme + ": no sideways overflow at the floor");
        seen["floor-" + theme] = { panelWidth: wpx, minFont: Math.min(...p.fonts), pictureWidth: +p.w.toFixed(1) };
      } finally { await ctx.close(); }
    }
    // 2. the hide rule at the boundary and at the hostile sizes
    for (const [w, h, shown] of [[360, 420, false], [360, 421, true], [360, 340, false], [300, 400, false], [400, 340, false], [360, 640, true]]) {
      const { ctx, page } = await rbPage(browser, { w, h });
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 12, sheet: "mem" });
        const p = await page.evaluate(rbPicture), g = await page.evaluate(rbGeom);
        const label = w + "x" + h;
        assert.equal(p.present, true, label + ": the picture is in the sheet either way");
        assert.equal(p.display !== "none", shown, label + ": picture " + (shown ? "displayed" : "display:none") + " (" + p.display + ")");
        assert.equal(p.noteDisplay !== "none", shown, label + ": the note follows the picture (" + p.noteDisplay + ")");
        assert.equal(await page.evaluate(() => window.__h.host.shadowRoot.querySelectorAll(".fact").length), 12, label + ": the list still holds the 12 facts");
        assert.equal(g.inside, true, label + ": footer inside"); assert.equal(g.uncovered, true, label + ": footer uncovered"); assert.equal(g.formInside, true, label + ": composer inside");
        seen[label] = { display: p.display, noteDisplay: p.noteDisplay, conversationHeight: g.logH };
      } finally { await ctx.close(); }
    }
    // 3. the accessibility tree: one image with the label, the list rows; Tab never lands in the picture; dashed and solid outlines
    { const { ctx, page } = await rbPage(browser, { w: 1280, h: 800 });
      try {
        await page.evaluate(rbFixture, { auth: true, facts: 5, sheet: "mem" });
        const snap = await page.locator("#vc-facts").ariaSnapshot();
        assert.equal((snap.match(/^\s*- '?img\b/gm) || []).length, 1, "the accessibility tree of the sheet holds one image:\n" + snap);
        assert.ok(snap.indexOf(PIC_LABEL) >= 0, "named with the fixed label");
        assert.ok(snap.indexOf("Interest 0") >= 0, "and the list rows are there");
        const landed = [];
        await page.evaluate(() => window.__h.host.shadowRoot.querySelector('[aria-label="What I remember"]').focus());
        for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); landed.push(await page.evaluate(() => { const a = window.__h.host.shadowRoot.activeElement; return a ? (a.closest && a.closest(".map") ? "IN-PICTURE" : a.tagName) : "none"; })); }
        assert.equal(landed.indexOf("IN-PICTURE"), -1, "Tab never lands in the picture");
        const p = await page.evaluate(rbPicture);
        assert.ok(p.proposed >= 1 && p.dashed === p.proposed, "every proposed node has a computed dash: " + p.dashed + "/" + p.proposed);
        assert.ok(p.solid >= 1, "a confirmed node's computed dash is none");
        seen.tree = { images: 1, tabStops: landed.length };
      } finally { await ctx.close(); } }
  } finally { await browser.close(); }
  t.diagnostic("PICTURE-RULES " + JSON.stringify(seen));
});

// ======================================================================================================
// T-073 U5: the standing rules in all 12 combinations, version 1.3.0, README and demo, stub routes (spec WX-20, WX-21; contract W12, W13).
// ======================================================================================================

const WX = require("node:fs");
const WXP = require("node:path");
const widgetFile = (...p) => WXP.join(__dirname, "..", ...p);
const readWidgetFile = (...p) => WX.readFileSync(widgetFile(...p), "utf8");

test("T-073 rules: VERSION is 1.3.0 in the file, in its header comment and in package.json, and the header lists the two new options", () => {
  const raw = readWidgetFile("src", "vc-widget.js");
  assert.match(raw.split(/\r?\n/)[0], /^\/\*! vc-widget v1\.3\.0 /, "the first header line names 1.3.0");
  assert.match(raw, /var VERSION = "1\.3\.0";/);
  assert.equal(W.VERSION, "1.3.0");
  assert.equal(JSON.parse(readWidgetFile("package.json")).version, "1.3.0");
  const header = raw.slice(0, raw.indexOf("(function (root)"));
  assert.match(header, /data-vc-theme/, "the header lists data-vc-theme");
  assert.match(header, /data-vc-layout/, "the header lists data-vc-layout");
  assert.equal((header.match(/1\.2\.0/g) || []).length, 0, "no stale 1.2.0 in the header");
});

test("T-073 rules: the README has a v1.3.0 section and the demo has the switches", () => {
  const readme = readWidgetFile("README.md");
  assert.match(readme, /v1\.3\.0/);
  for (const needle of ["data-vc-theme", "data-vc-layout", "`light`", "`dark`", "`auto`", "`float`", "`page`", "memory picture", "Showing some of what I remember"]) assert.ok(readme.indexOf(needle) >= 0, "README mentions " + needle);
  assert.match(readme, /conversation[^\n]*\b\d{2,3} px\b[^\n]*12 (facts|remembered)/i, "the recorded conversation height with 12 facts at 360 x 640 is in the README");
  assert.match(readme, /Known limits?/i);
  const demo = readWidgetFile("demo.html");
  for (const needle of ['q.get("layout")', 'q.get("theme")', 'q.get("auth")', 'q.get("facts")', "hostile", "data-vc-theme", "data-vc-layout"]) assert.ok(demo.indexOf(needle) >= 0, "demo.html has " + needle);
  assert.doesNotMatch(demo, /@[a-z0-9._-]+\.[a-z]{2,}/i, "no email address in the demo");
});

test("T-073 rules: the stub serves the signed-in routes with made-up facts only", async () => {
  const stub = require("./stub-server.js");
  const server = await stub.start(0);
  const base = "http://127.0.0.1:" + server.address().port, API = "/api/v1/student/ai-counsellor/vc";
  try {
    const get = async (p, facts) => { const r = await fetch(base + p, { headers: facts === undefined ? {} : { "x-demo-facts": String(facts) } }); return { status: r.status, body: await r.json() }; };
    const none = await get(API + "/profile", 0);
    assert.equal(none.status, 200); assert.deepEqual(none.body.memory.items, []);
    const five = await get(API + "/profile", 5);
    assert.equal(five.body.memory.items.length, 5);
    for (const it of five.body.memory.items) { assert.equal(typeof it.key, "string"); assert.equal(typeof it.value, "string"); assert.ok(["confirmed", "proposed"].indexOf(it.status) >= 0); }
    assert.ok(five.body.memory.items.some((i) => i.status === "proposed"), "some are proposed, so the dashed node can be seen");
    assert.equal((await get(API + "/profile", 30)).body.memory.items.length, 30);
    const hostile = await get(API + "/profile", "hostile");
    assert.ok(hostile.body.memory.items.length >= 9, "the hostile set is longer than 8");
    assert.ok(hostile.body.memory.items.some((i) => /<script|<img|javascript:/.test(i.value)), "it carries made-up markup text, to see it drawn as text");
    assert.equal((await get(API + "/profile")).body.memory.items.length, 3, "three by default");
    const threads = await get(API + "/threads");
    assert.ok(Array.isArray(threads.body.threads) && threads.body.threads.length >= 1);
    const id = threads.body.threads[0].threadId;
    const one = await get(API + "/threads/" + id);
    assert.equal(one.body.threadId, id); assert.deepEqual(one.body.turns, []);
    const made = await fetch(base + API + "/threads", { method: "POST", body: "{}" });
    assert.equal(made.status, 201);
    const turn = await fetch(base + API + "/threads/" + id + "/turns", { method: "POST", body: JSON.stringify({ text: "crisis" }) });
    assert.equal((await turn.json()).state, "escalated", "the same trigger words work on the signed-in route");
    const dec = await fetch(base + API + "/profile/facts/f1/decision", { method: "POST", body: JSON.stringify({ action: "confirm" }) });
    assert.equal(dec.status, 200);
    assert.equal((await fetch(base + "/nothing-here")).status, 404);
  } finally { await new Promise((r) => server.close(r)); }
  const text = readWidgetFile("tests", "stub-server.js");
  assert.doesNotMatch(text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, "no email address in the stub");
});

// The 12 combinations: theme x layout x sign-in. One mount each, a real use of every feature, and a spy on everything the widget must never touch.
async function rulesRun(theme, layout, signedIn) {
  const label = [theme, layout, signedIn ? "signed-in" : "anonymous"].join(" ");
  const touched = [];
  const spy = (name) => new Proxy({}, { get(_t, k) { touched.push(name + "." + String(k)); return undefined; }, set(_t, k) { touched.push(name + "." + String(k) + "="); return true; } });
  const saved = {};
  for (const n of ["localStorage", "sessionStorage", "indexedDB"]) { saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); Object.defineProperty(globalThis, n, { configurable: true, get() { touched.push("globalThis." + n); return undefined; } }); }
  const urls = [];
  const base = signedIn ? { fetch: authFetch(async (url) => { urls.push(url); if (/\/turns$/.test(url)) return resp(200, { state: "escalated", message: "I am really sorry you are feeling this way.", claims: [], sources: [{ id: "w1", kind: "web", title: "Example", url: "javascript:alert(1)" }, { id: "w2", kind: "web", title: "Fine", url: "https://example.org/p" }] }); if (url === AUTH_BASE + "/profile") return resp(200, { memory: { items: items(12).map((x, i) => i % 3 === 2 ? { ...x, status: "proposed" } : x) } }); return null; }) }
    : { fetch: async (url) => { urls.push(url); return resp(200, { state: "escalated", message: "I am really sorry you are feeling this way.", claims: [], sources: [{ id: "w1", kind: "web", title: "Example", url: "javascript:alert(1)" }, { id: "w2", kind: "web", title: "Fine", url: "https://example.org/p" }] }); } };
  try {
    const cfg = Object.assign(signedIn ? AUTH_CFG({ voice: false }) : { voice: true }, { theme, layout });
    const q = setup(cfg, base);
    q.win.localStorage = spy("win.localStorage"); q.win.sessionStorage = spy("win.sessionStorage"); q.win.indexedDB = spy("win.indexedDB");
    if (signedIn) await q.h.ready;
    q.h.open();
    // every feature: drag and resize (float), the Chat | Voice toggle, the pop-out button, a turn, both sheets
    q.head.fire("pointerdown", { clientX: 900, clientY: 200, pointerId: 7 }); q.head.fire("pointermove", { clientX: 800, clientY: 250, pointerId: 7 }); q.head.fire("pointerup", { pointerId: 7 });
    const grip = byClass(q.shadow, "grip"); if (grip) { grip.fire("pointerdown", { clientX: 1268, clientY: 716, pointerId: 3 }); grip.fire("pointermove", { clientX: 1200, clientY: 700, pointerId: 3 }); grip.fire("pointerup", { pointerId: 3 }); }
    if (!signedIn) { byLabel(q.shadow, "Voice mode").fire("click"); byLabel(q.shadow, "Chat mode").fire("click"); }
    const pop = byLabel(q.shadow, "Open in a new window"); if (pop && !pop.hidden) pop.fire("click");
    await sendText(q, "crisis please"); await tick(20);
    if (signedIn) { const m = byLabel(q.shadow, "What I remember"); if (m) m.fire("click"); const c = byLabel(q.shadow, "Past chats"); if (c) c.fire("click"); }
    // the standing rules
    assert.equal(q.doc.calls.cookieWrites, 0, label + ": no cookie read or write");
    // D-177: this tab's sessionStorage may be read, written and cleared for the one guest chat id key; that is the only access allowed there.
    assert.deepEqual(touched.filter((t) => !/^win\.sessionStorage\.(getItem|setItem|removeItem)$/.test(t)), [], label + ": no localStorage or IndexedDB access, and no sessionStorage access beyond the guest chat id");
    const foot = byClass(q.shadow, "foot");
    assert.ok(foot && /14416/.test(foot.textContent) && /112/.test(foot.textContent), label + ": the 14416 / 112 footer is in the tree");
    assert.equal(foot.hidden, false, label + ": and not hidden");
    assert.ok(foot.textContent.indexOf("Tele-MANAS 14416 (24x7) · Emergency 112") >= 0, label + ": the footer holds the exact helpline line");
    assert.equal(byClass(q.shadow, "panel").findAll((n) => n === foot).length, 1, label + ": the footer is inside the panel");
    const crisis = q.shadow.findAll((n) => hasCls(n, "crisis"));
    assert.ok(crisis.length >= 1, label + ": a crisis reply stays a crisis block");
    assert.ok(crisis[0].textContent.indexOf("I am really sorry you are feeling this way.") >= 0, label + ": the crisis block holds the server message");
    assert.match(crisis[0].textContent, /14416/, label + ": with the helpline in it");
    if (!signedIn) { const w = byClass(q.shadow, "welcome"); assert.ok(w && /Virtual Counsellor/.test(w.textContent), label + ": the anonymous welcome card names Virtual Counsellor"); }
    if (signedIn) assert.equal(pics(q).length, 1, label + ": the memory sheet is open with its picture, so the spies cover the picture path too");
    const links = q.shadow.findAll((n) => n.tagName === "A");
    for (const a of links) assert.match(String(a.href), /^https?:\/\//, label + ": links are http or https only");
    assert.equal(q.shadow.findAll((n) => n.tagName === "A" && /javascript:/i.test(String(n.href))).length, 0, label + ": a javascript: source is not a link");
    for (const p of pics(q)) assert.equal(p.findAll((n) => n.tagName === "A").length, 0, label + ": the picture has no link");
    const css = styleText(q);
    assert.doesNotMatch(css, /url\(/i, label + ": no url() in the CSS"); assert.doesNotMatch(css, /@import|@font-face|fonts\.g/i, label + ": no font or stylesheet import");
    assert.equal(q.shadow.findAll((n) => n.tagName === "LINK" || n.tagName === "IMG" || n.tagName === "SCRIPT").length, 0, label + ": no external element");
    for (const u of urls) assert.ok(/^(https:\/\/vc\.example\.org\/v1\/public\/chat\/turns|\/api\/v1\/student\/ai-counsellor\/vc\/(profile|threads)(\/[A-Za-z0-9_-]+(\/turns)?)?)$/.test(u) || u.indexOf(AUTH_BASE + "/") === 0, label + ": only known paths were requested: " + u);
    assert.equal(q.shadow.findAll((n) => n.attrs && n.attrs["data-theme"] !== undefined).length, 1);
    assert.equal(q.shadow.find((n) => n.attrs && n.attrs["data-layout"] !== undefined).getAttribute("data-layout"), layout);
    assert.equal(q.shadow.find((n) => n.attrs && n.attrs["data-theme"] !== undefined).getAttribute("data-theme"), theme);
    q.h.destroy();
    return label;
  } finally { for (const n of ["localStorage", "sessionStorage", "indexedDB"]) { if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n]; } }
}

test("T-073 rules: all 12 theme x layout x sign-in combinations keep the standing widget rules", async () => {
  const done = [];
  for (const theme of ["light", "dark", "auto"]) for (const layout of ["float", "page"]) for (const signedIn of [false, true]) done.push(await rulesRun(theme, layout, signedIn));
  assert.equal(done.length, 12); assert.equal(new Set(done).size, 12);
});

test("T-073 rules: the source has no matchMedia, no url(), no URL literal but the SVG namespace, and no storage or cookie use", () => {
  const code = stripComments(WIDGET_SRC());
  assert.doesNotMatch(code, /matchMedia/);
  assert.doesNotMatch(code, /localStorage|indexedDB|document\.cookie/);
  assert.equal((code.match(/doc\.cookie/g) || []).length, 3, "D-178: one read of the site login, for a confirmed Save; 23 Dec: the switch code, one read and one write");
  // D-177: sessionStorage appears exactly once, in the helper that holds the random guest chat id, and its only key is "vc-guest-chat".
  assert.equal((code.match(/sessionStorage/g) || []).length, 1);
  assert.equal((code.match(/getItem\(|setItem\(|removeItem\(/g) || []).length, 3);
  assert.deepEqual(code.match(/GUEST_CHAT_KEY = "[^"]*"/g), ['GUEST_CHAT_KEY = "vc-guest-chat"']);
  assert.doesNotMatch(code, /url\(/, "no url() anywhere in the CSS strings");
  const literals = code.match(/https?:\/\/[^\s"'`)]*/g) || [];
  assert.ok(literals.length >= 1 && literals.every((u) => u === "http://www.w3.org/2000/svg"), "the only URL literal is the SVG namespace: " + JSON.stringify(Array.from(new Set(literals))));
  assert.doesNotMatch(code, /new\s+WebSocket|XMLHttpRequest|importScripts|\bimport\s*\(/);
});

test("T-073 rules: the You circle has an edge (visible in dark), and page layout contains the log's overscroll while float is untouched", () => {
  const rules = cssRules(styleText(setup({})));
  const you = rules.find((r) => r.sel === ".map .you");
  assert.ok(you && /(^|;)stroke:var\(--line-2\)/.test(you.body), ".map .you has stroke:var(--line-2), so the circle shows on the dark card: " + (you && you.body));
  assert.ok(you && /fill:var\(--c\)/.test(you.body), "and keeps the partner colour fill");
  const page = rules.find((r) => r.sel === ".root[data-layout=page] .log");
  assert.ok(page && /overscroll-behavior:contain/.test(page.body), "page layout: the log contains its overscroll so the host page behind does not scroll");
  assert.deepEqual(rules.filter((r) => /overscroll/.test(r.body) && r.sel.indexOf("data-layout=page") < 0).map((r) => r.sel), [], "no float rule sets overscroll");
});


// ---- signed-in direct mode (signed-in-token-hook, C8): the mounted chat window -------------------------------------------------
// token mode: the window asks the page's own route for a short-lived token and calls VC with it. These tests mount the real window on the fake DOM.
const DX_API = "https://vc.example.org";
const DX_TOKEN_URL = "/student/vc-token";
const DX_CHAT = DX_API + "/v1/students/stu-1/chat";
const DX_T0 = Date.parse("2026-11-25T10:00:00Z");
const DX_CFG = (extra) => ({ ok: true, errors: [], mode: "token", key: "", turnUrl: "", tokenUrl: DX_TOKEN_URL, apiBase: DX_API, title: "Career Counsellor", color: "#1f5fbf", voice: false, voiceProxy: "", site: "", theme: "light", layout: "float", warnings: [], ...(extra || {}) });
function dxWorld(over) {
  const o = over || {};
  const w = { now: DX_T0, calls: [], issued: 0 };
  w.site = o.site || (() => resp(200, { token: "site.tok.SECRET" + (++w.issued), expiresAt: new Date(w.now + 600000).toISOString(), studentId: "stu-1" }));
  w.vc = o.vc || (() => undefined);
  w.fetch = async (url, init) => {
    w.calls.push({ url, init });
    if (url === DX_TOKEN_URL) return w.site(init);
    const custom = await w.vc(url, init);
    if (custom) return custom;
    if (url === DX_CHAT + "/profile") return resp(200, { memory: { items: [] } });
    if (url === DX_CHAT + "/threads" && init.method === "GET") return resp(200, threadList);
    if (url === DX_CHAT + "/threads" && init.method === "POST") return resp(201, { threadId: "owned-2" });
    if (url === DX_CHAT + "/threads/owned-1") return resp(200, { threadId: "owned-1", turns: [{ turnId: "a", role: "user", text: "Earlier", at: "2026-10-27T10:01:00Z" }] });
    return okReply("Fresh answer");
  };
  w.vcCalls = () => w.calls.filter((c) => c.url !== DX_TOKEN_URL);
  w.siteCalls = () => w.calls.filter((c) => c.url === DX_TOKEN_URL);
  return w;
}
function dxMount(w, cfgOver, authOver) {
  const doc = makeDoc();
  const win = makeWin(1280, 800);
  const cfg = DX_CFG(cfgOver);
  if (authOver) cfg.authenticated = authOver;
  const h = W.mount(cfg, doc, w.fetch, { win, profilePollMs: [], freshMs: 0, now: () => w.now });
  const shadow = h.host.shadowRoot;
  return { h, doc, win, shadow, log: byClass(shadow, "log"), input: shadow.find((n) => n.tagName === "TEXTAREA"), status: byClass(shadow, "status") };
}

test("dx mount: chats, history and memory load from VC's own paths with a bearer token and no cookies; the turn goes to the thread's turns route", async () => {
  const w = dxWorld();
  const q = dxMount(w);
  await q.h.ready; q.h.open();
  assert.match(q.log.textContent, /Earlier/);
  await sendText(q, "Which course?");
  assert.match(q.log.textContent, /Fresh answer/);
  const urls = w.vcCalls().map((c) => c.method || c.init.method + " " + c.url);
  assert.deepEqual(urls.slice(0, 3), ["GET " + DX_CHAT + "/threads", "GET " + DX_CHAT + "/threads/owned-1", "GET " + DX_CHAT + "/profile"]);
  const turn = w.vcCalls().find((c) => c.url === DX_CHAT + "/threads/owned-1/turns");
  assert.ok(turn);
  assert.equal(turn.init.method, "POST");
  assert.equal(JSON.parse(turn.init.body).text, "Which course?");
  assert.ok(JSON.parse(turn.init.body).clientTurnId);
  for (const c of w.vcCalls()) {
    // 28 Dec: the one other student route is the handover preview, read once when the panel opens (same bearer, same checks below)
    assert.ok(c.url.startsWith(DX_CHAT + "/") || c.url.startsWith(DX_CHAT.replace(/\/chat$/, "") + "/handover/preview"), c.url);
    assert.equal(c.init.headers.authorization, "Bearer site.tok.SECRET1");
    assert.equal(c.init.credentials, "omit");
    assert.equal(c.init.redirect, "error");
    assert.equal(c.url.includes("SECRET") || String(c.init.body || "").includes("SECRET"), false);
  }
  assert.equal(w.siteCalls().length, 1, "one token served every call");
  assert.equal(w.siteCalls()[0].init.credentials, "same-origin", "only the page's own route gets the page's cookies");
  assert.equal(q.doc.calls.cookieWrites, 0);
  q.h.destroy();
});

test("dx mount: a fresh student with no chats starts one with POST to VC's threads route", async () => {
  const w = dxWorld({ vc: (url, init) => (url === DX_CHAT + "/threads" && init.method === "GET" ? resp(200, { threads: [] }) : undefined) });
  const q = dxMount(w);
  await q.h.ready;
  const post = w.vcCalls().find((c) => c.init.method === "POST");
  assert.equal(post.url, DX_CHAT + "/threads");
  q.h.destroy();
});

test("dx mount: a token with under 60 s left is replaced before the next call; the call carries the new token", async () => {
  const w = dxWorld();
  const q = dxMount(w);
  await q.h.ready;
  w.now += 600000 - 59000;
  await sendText(q, "Later question");
  const turn = w.vcCalls().find((c) => c.url.endsWith("/turns"));
  assert.equal(turn.init.headers.authorization, "Bearer site.tok.SECRET2");
  assert.equal(w.siteCalls().length, 2);
  q.h.destroy();
});

test("dx mount: a 401 from VC gets one fresh token and one retry of that call; the student sees the answer", async () => {
  let first = true;
  const w = dxWorld({ vc: (url) => { if (url.endsWith("/turns") && first) { first = false; return resp(401, { error: "unauthorized" }); } } });
  const q = dxMount(w);
  await q.h.ready;
  await sendText(q, "Hello");
  const turns = w.vcCalls().filter((c) => c.url.endsWith("/turns"));
  assert.equal(turns.length, 2);
  assert.equal(turns[0].init.headers.authorization, "Bearer site.tok.SECRET1");
  assert.equal(turns[1].init.headers.authorization, "Bearer site.tok.SECRET2");
  assert.equal(turns[0].init.body, turns[1].init.body, "same clientTurnId, so VC replays it safely");
  assert.match(q.log.textContent, /Fresh answer/);
  q.h.destroy();
});

test("dx mount: two 401s in a row stop after one retry and show the sign-in message with the question kept", async () => {
  const w = dxWorld({ vc: (url) => (url.endsWith("/turns") ? resp(401, {}) : undefined) });
  const q = dxMount(w);
  await q.h.ready;
  await sendText(q, "Keep me");
  assert.equal(w.vcCalls().filter((c) => c.url.endsWith("/turns")).length, 2);
  assert.match(q.log.textContent, /sign in again/i);
  assert.equal(q.input.value, "Keep me");
  q.h.destroy();
});

test("dx mount: the site's route failing at the start shows the existing unavailable state, calls VC never, and never goes anonymous", async () => {
  for (const status of [401, 403, 500]) {
    const w = dxWorld({ site: () => resp(status, {}) });
    const q = dxMount(w);
    await q.h.ready;
    assert.equal(w.vcCalls().length, 0, String(status));
    assert.deepEqual(w.calls.map((c) => c.url), [DX_TOKEN_URL], "nothing else was requested: no anonymous or turn route");
    assert.match(q.shadow.textContent, /Could not load your chats/);
    q.h.destroy();
  }
  const w = dxWorld({ site: () => { throw new TypeError("fetch failed"); } });
  const q = dxMount(w);
  await q.h.ready;
  assert.equal(w.vcCalls().length, 0);
  q.h.destroy();
});

test("dx mount: when the site says signed out on a refresh, the turn is not sent and the sign-in message shows", async () => {
  let n = 0;
  const w = dxWorld({ site: () => (++n === 1 ? resp(200, { token: "site.tok.SECRET1", expiresAt: new Date(DX_T0 + 600000).toISOString(), studentId: "stu-1" }) : resp(401, {})) });
  const q = dxMount(w);
  await q.h.ready;
  w.now += 601000;
  await sendText(q, "Hello?");
  assert.equal(w.vcCalls().filter((c) => c.url.endsWith("/turns")).length, 0);
  assert.match(q.log.textContent, /sign in again/i);
  q.h.destroy();
});

test("dx mount: an unusable token route address makes no request at all (not even anonymous)", async () => {
  for (const tokenUrl of ["//evil.example/x", "javascript:alert(1)", "", undefined, "/a\\b"]) {
    const w = dxWorld();
    const q = dxMount(w, { tokenUrl });
    await q.h.ready;
    assert.equal(w.calls.length, 0, String(tokenUrl));
    q.h.destroy();
  }
  const w = dxWorld();
  const q = dxMount(w, { apiBase: "ftp://x.example" });
  await q.h.ready;
  assert.equal(w.calls.length, 0);
  q.h.destroy();
});

test("dx mount: a hand-built config with an http VC address or an http absolute token route (not localhost) makes no request at all", async () => {
  for (const over of [{ apiBase: "http://vc.example.com" }, { tokenUrl: "http://www.example.edu/vc-token" }, { apiBase: "http://localhost.example.com" }]) {
    const w = dxWorld();
    const q = dxMount(w, over);
    await q.h.ready;
    assert.equal(w.calls.length, 0, JSON.stringify(over));
    q.h.destroy();
  }
});

test("dx mount: destroying the window while the token is being fetched sends nothing to VC afterwards", async () => {
  let finish;
  const w = dxWorld({ site: () => new Promise((r) => { finish = () => r(resp(200, { token: "site.tok.SECRET1", expiresAt: new Date(DX_T0 + 600000).toISOString(), studentId: "stu-1" })); }) });
  const q = dxMount(w);
  await new Promise((r) => setImmediate(r));
  q.h.destroy();
  finish();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.vcCalls().length, 0);
});

test("dx mount: a page-supplied header function reaches the site's route only (never VC)", async () => {
  const w = dxWorld();
  const q = dxMount(w, {}, { getHeaders: async () => ({ Authorization: "Bearer SITE-LOGIN" }) });
  await q.h.ready;
  assert.equal(w.siteCalls()[0].init.headers.authorization, "Bearer SITE-LOGIN");
  for (const c of w.vcCalls()) assert.equal(c.init.headers.authorization, "Bearer site.tok.SECRET1");
  q.h.destroy();
});

test("dx voice: the mint goes to VC's session route for the open thread with the bearer header, an empty body and no cookies; the site token never reaches the socket", async () => {
  const V = require("../src/voice.js");
  let socket;
  class Socket { constructor(url, protocols) { socket = this; this.url = url; this.protocols = protocols; this.readyState = 0; this.sent = []; } send(d) { this.sent.push(d); } close() { this.readyState = 3; } }
  const w = dxWorld({ vc: (url) => (url.endsWith("/voice/sessions") ? resp(201, { token: "vc.single.use", wsUrl: "wss://vc.example.org/v1/students/stu-1/chat/threads/owned-1/voice/stream", expiresAt: "2099-01-01T00:00:00Z", sessionMaxMinutes: 20 }) : undefined) });
  const q = dxMount(w, { voice: true });
  await q.h.ready;
  assert.equal(q.h.attachVoice(V, { WebSocket: Socket, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, audio: { capture() { return () => {}; }, close() {} } }), true);
  q.h.setMode("voice");
  byLabel(q.shadow, "Start voice conversation").fire("click");
  await new Promise((r) => setTimeout(r, 10));
  const mint = w.vcCalls().find((c) => c.url.endsWith("/voice/sessions"));
  assert.equal(mint.url, DX_CHAT + "/threads/owned-1/voice/sessions");
  assert.equal(mint.init.method, "POST");
  assert.equal(mint.init.body, undefined, "VC's session route takes an empty body");
  assert.equal(mint.init.headers.authorization, "Bearer site.tok.SECRET1");
  assert.equal(mint.init.credentials, "omit");
  assert.deepEqual(socket.protocols, ["vc-voice-v1", "vc-token.vc.single.use"]);
  assert.equal(JSON.stringify([socket.url, socket.protocols]).includes("SECRET"), false);
  socket.readyState = 1; socket.onopen();
  assert.deepEqual(socket.sent.map((s) => JSON.parse(s)), [{ type: "start", threadId: "owned-1" }]);
  q.h.destroy();
});

test("dx voice: a token-mode window offers voice only through the add-on; with data-vc-voice off there is no mic", async () => {
  const V = require("../src/voice.js");
  const q = dxMount(dxWorld(), { voice: false });
  await q.h.ready;
  assert.equal(q.h.attachVoice(V, {}), false);
  assert.equal(byClass(q.shadow, "mic"), null);
  q.h.destroy();
});

test("review pass 29 Nov: a cookie banner fixed at the page bottom lifts the launcher above it, and accepting the banner drops it back", async () => {
  const doc = makeDoc();
  const win = makeWin(1366, 800);
  const banner = new FakeEl("div", doc);
  doc.body.appendChild(banner);
  let bannerShown = true;
  banner.getBoundingClientRect = () => ({ top: 712, bottom: 800, left: 0, right: 1366, width: 1366, height: 88 });
  doc.elementsFromPoint = () => (bannerShown ? [banner, doc.body, doc.documentElement] : [doc.body, doc.documentElement]);
  win.getComputedStyle = (e) => (e === banner ? { position: "fixed", visibility: "visible", opacity: "1" } : { position: "static", visibility: "visible", opacity: "1" });
  const h = W.mount(KEY_CFG(), doc, async () => okReply("Hello."), { win });
  await new Promise((r) => setTimeout(r, 5));
  const root = byClass(h.host.shadowRoot, "root");
  assert.equal(root.style._p["--lift"], "96px", "88 px banner + 8 px gap");
  bannerShown = false;
  win.resizeTo(1366, 800);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(root.style._p["--lift"], "0px");
});
test("review pass 29 Nov: a tall fixed page layer (a full-screen overlay) or a header does not lift the launcher", async () => {
  const doc = makeDoc();
  const win = makeWin(1366, 800);
  const overlay = new FakeEl("div", doc);
  doc.body.appendChild(overlay);
  overlay.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 1366, width: 1366, height: 800 });
  doc.elementsFromPoint = () => [overlay, doc.body];
  win.getComputedStyle = (e) => (e === overlay ? { position: "fixed", visibility: "visible", opacity: "1" } : { position: "static", visibility: "visible", opacity: "1" });
  const h = W.mount(KEY_CFG(), doc, async () => okReply("Hello."), { win });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(byClass(h.host.shadowRoot, "root").style._p["--lift"], "0px");
});
test("review pass 29 Nov: a floating cookie card 16 px above the bottom, and a banner inside a full-screen fixed layer, both lift the launcher; destroy removes the listeners", async () => {
  const run = async (build) => {
    const doc = makeDoc();
    const win = makeWin(1366, 800);
    let docHandlers = 0;
    doc.addEventListener = () => { docHandlers += 1; };
    doc.removeEventListener = () => { docHandlers -= 1; };
    const { hit, styleOf } = build(doc);
    doc.elementsFromPoint = () => [hit, doc.body];
    win.getComputedStyle = (e) => styleOf(e) || { position: "static", visibility: "visible", opacity: "1" };
    let winHandlers = 0;
    const add = win.addEventListener, rem = win.removeEventListener;
    win.addEventListener = (t, fn) => { winHandlers += 1; add(t, fn); };
    win.removeEventListener = (t, fn) => { winHandlers -= 1; rem(t, fn); };
    const h = W.mount(KEY_CFG(), doc, async () => okReply("Hello."), { win });
    await new Promise((r) => setTimeout(r, 5));
    const lift = byClass(h.host.shadowRoot, "root").style._p["--lift"];
    h.destroy();
    return { lift, docHandlers, winHandlers };
  };
  const card = await run((doc) => {
    const c = new FakeEl("div", doc);
    c.getBoundingClientRect = () => ({ top: 624, bottom: 784, left: 1000, right: 1350, width: 350, height: 160 });
    return { hit: c, styleOf: (e) => (e === c ? { position: "fixed", visibility: "visible", opacity: "1" } : null) };
  });
  assert.equal(card.lift, "184px", "card top 624: 800 - 624 + 8");
  assert.equal(card.docHandlers, 0, "document listeners removed on destroy");
  assert.equal(card.winHandlers, 0, "window listeners removed on destroy");
  const layered = await run((doc) => {
    const layer = new FakeEl("div", doc), bar = new FakeEl("div", doc);
    bar.parentElement = layer; layer.parentElement = doc.body;
    layer.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 1366, width: 1366, height: 800 });
    bar.getBoundingClientRect = () => ({ top: 720, bottom: 800, left: 0, right: 1366, width: 1366, height: 80 });
    return { hit: bar, styleOf: (e) => (e === layer ? { position: "fixed", visibility: "visible", opacity: "1" } : null) };
  });
  assert.equal(layered.lift, "88px");
});

test("step-5 note: an answer from the model's own knowledge says so where the sources go; other replies carry no note", async () => {
  const NOTE = "From my own knowledge: I did not find a relevant source.";
  const replies = [
    { state: "no_sourced_answer", message: "German public universities usually charge no tuition.", claims: [], sources: [], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "I don't have a sourced answer for this yet.", claims: [], sources: [] },
    { state: "no_sourced_answer", message: "Web answer.", claims: [], sources: [{ id: "web:1", kind: "web", title: "daad.de", url: "https://www.daad.de/" }] },
    { state: "ok", message: "Odd marker on a sourced reply.", claims: [], sources: [{ id: "a", kind: "toc", title: "Course guide" }], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "Unknown marker.", claims: [], sources: [], answerBasis: "<img src=x>" },
  ];
  let i = 0;
  const q = setup({}, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  const notes = [];
  for (let k = 0; k < replies.length; k += 1) {
    await sendText(q, "question " + k);
    const card = q.log.findAll(hasClass("note")).concat(q.log.findAll(hasClass("bot"))).filter((n) => n.textContent.indexOf(replies[k].message) === 0).pop();
    assert.ok(card, "card " + k);
    const basis = byClass(card, "basis");
    notes.push(basis ? basis.textContent : null);
    if (basis) { // 2 Dec (Umesh): the note sits inside the same collapsed Sources dropdown as real sources, never as an open line under the reply
      assert.equal(basis.tagName.toLowerCase(), "details", "the note is a dropdown");
      assert.ok(!basis.open, "the dropdown starts closed");
      assert.equal(byClass(basis, "lbl").tagName.toLowerCase(), "summary");
      assert.equal(byClass(basis, "lbl").textContent, "Based on general knowledge (please check)");
    }
  }
  assert.deepEqual(notes, ["Based on general knowledge (please check)" + NOTE, null, null, null, null], "only a model-knowledge reply with nothing to show gets the note, and only the fixed wording");
});

test("step-5 note, hostile: no note on a crisis or sign-in reply or for look-alike markers", async () => {
  const NOTE = "From my own knowledge: I did not find a relevant source.";
  const bad = [
    { state: "escalated", message: "Crisis text.", claims: [], sources: [], answerBasis: "model_knowledge" },
    { state: "sign_in_required", message: "Please sign in.", claims: [], sources: [], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "Upper.", claims: [], sources: [], answerBasis: "MODEL_KNOWLEDGE" },
    { state: "no_sourced_answer", message: "Array.", claims: [], sources: [], answerBasis: ["model_knowledge"] },
    JSON.parse('{"state":"no_sourced_answer","message":"Proto.","claims":[],"sources":[],"__proto__":{"answerBasis":"model_knowledge"}}'),
  ];
  let i = 0;
  const q = setup({}, { fetch: async () => resp(200, bad[i++]) });
  q.h.open();
  for (let k = 0; k < bad.length; k += 1) await sendText(q, "question " + k);
  assert.equal(q.log.findAll(hasClass("basis")).length, 0, "no look-alike marker or crisis/sign-in reply shows the note");
  assert.ok(!q.log.textContent.includes(NOTE));
});

test("step-5 note: a reopened signed-in chat shows the note on the replayed model-knowledge answer only", async () => {
  const f = authFetch((url) => url === AUTH_BASE + '/threads/owned-1' ? resp(200, { threadId: 'owned-1', turns: [
    { turnId: 'a', role: 'user', text: 'Hostels?', at: '2026-10-27T10:01:00Z' },
    { turnId: 'b', role: 'assistant', text: 'Hostels cost about 400 euros.', at: '2026-10-27T10:02:00Z', claims: [], sources: [], answerBasis: 'model_knowledge' },
    { turnId: 'c', role: 'assistant', text: 'Sourced reply.', at: '2026-10-27T10:03:00Z', claims: [], sources: [{ id: 'w', kind: 'web', title: 'daad.de', url: 'https://www.daad.de/' }] },
  ] }) : null);
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready; q.h.open();
  const notes = q.log.findAll(hasClass("basis"));
  assert.equal(notes.length, 1);
  assert.equal(notes[0].textContent, "Based on general knowledge (please check)From my own knowledge: I did not find a relevant source.");
  assert.equal(notes[0].tagName.toLowerCase(), "details");
  q.h.destroy();
});

// 30 Nov: a guest who gets a sign-in reply sees a Sign in link to the host's own sign-in page, only when the host set one.
test("signin button: a sign-in reply shows a same-tab Sign in link to the host path; other replies and no setting show none", async () => {
  const replies = [
    { state: "sign_in_required", message: "Please sign in to use your own details.", claims: [], sources: [] },
    { state: "ok", message: "Answer.", claims: [], sources: [] },
    { state: "no_sourced_answer", message: "No source.", claims: [], sources: [] },
    { state: "escalated", message: "Crisis.", claims: [], sources: [] },
  ];
  let i = 0;
  const q = setup({ signInUrl: "/signin?redirect=%2Fdashboard" }, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  for (let k = 0; k < replies.length; k += 1) await sendText(q, "question " + k);
  const links = q.log.findAll(hasClass("signin"));
  assert.equal(links.length, 1, "only the sign-in reply carries the link");
  assert.equal(links[0].tagName, "A");
  assert.equal(links[0].href, "/signin?redirect=%2Fdashboard");
  assert.equal(links[0].textContent, "Sign in");
  assert.ok(!links[0].target, "same tab: the visitor signs in on the host page");
  const note = q.log.findAll(hasClass("note")).find((n) => n.textContent.indexOf("Please sign in") === 0);
  assert.ok(note && note.findAll(hasClass("signin")).length === 1, "the link sits in the sign-in reply");

  const plain = setup({}, { fetch: async () => resp(200, replies[0]) });
  plain.h.open();
  await sendText(plain, "question");
  assert.equal(plain.log.findAll(hasClass("signin")).length, 0, "no setting, no link");
});

test("signin button, hostile: a mount config with another site's or a script address shows no link", async () => {
  for (const bad of ["//evil.test/x", "https://evil.test/x", "javascript:alert(1)", "/\\evil.test", "/x#y", 42, null]) {
    const q = setup({ signInUrl: bad }, { fetch: async () => resp(200, { state: "sign_in_required", message: "Please sign in.", claims: [], sources: [] }) });
    q.h.open();
    await sendText(q, "question");
    assert.equal(q.log.findAll(hasClass("signin")).length, 0, String(bad));
  }
});

// 30 Nov "help, then tell": a guest answer that carries signInSuggested: true also shows the Sign in button (same guards as the sign-in reply).
test("signin button on an answer: shown only for signInSuggested exactly true on a guest reply with a valid sign-in path", async () => {
  const answer = (extra) => ({ state: "ok", message: "From the PathLynks Career Library:\n• Architect: Designs buildings.", claims: [], sources: [], ...extra });
  const replies = [answer({ signInSuggested: true }), answer({}), answer({ signInSuggested: false }), answer({ signInSuggested: "true" }), answer({ signInSuggested: 1 })];
  let i = 0;
  const q = setup({ signInUrl: "/signin" }, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  for (let k = 0; k < replies.length; k += 1) await sendText(q, "question " + k);
  const links = q.log.findAll(hasClass("signin"));
  assert.equal(links.length, 1, "only the exactly-true reply carries the button");
  assert.equal(links[0].href, "/signin");
  assert.equal(links[0].textContent, "Sign in");
  const bot = q.log.findAll(hasClass("bot")).find((n) => n.findAll(hasClass("signin")).length === 1);
  assert.ok(bot, "the button sits in the answer bubble");

  const noUrl = setup({}, { fetch: async () => resp(200, answer({ signInSuggested: true })) });
  noUrl.h.open();
  await sendText(noUrl, "question");
  assert.equal(noUrl.log.findAll(hasClass("signin")).length, 0, "no sign-in path, no button");
  for (const bad of ["https://evil.test/x", "javascript:alert(1)"]) {
    const h = setup({ signInUrl: bad }, { fetch: async () => resp(200, answer({ signInSuggested: true })) });
    h.h.open();
    await sendText(h, "question");
    assert.equal(h.log.findAll(hasClass("signin")).length, 0, bad);
  }
});
test("signin button: a note or a web answer that invites sign-in carries the button too (T-05)", async () => {
  const base = { state: "no_sourced_answer", message: "\u0938\u093e\u0907\u0928 \u0907\u0928 \u0915\u0930\u0947\u0902\u0964", claims: [], sources: [] };
  const web = { ...base, message: "From the web.", sources: [{ id: "w", kind: "web", title: "DAAD", url: "https://www.daad.de/en/" }] };
  const replies = [{ ...base, signInSuggested: true }, base, { ...web, signInSuggested: true }, web];
  let i = 0;
  const q = setup({ signInUrl: "/signin" }, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  const seen = [];
  for (let k = 0; k < replies.length; k += 1) { await sendText(q, "question " + k); seen.push(q.log.findAll(hasClass("signin")).length); }
  assert.deepEqual(seen, [1, 1, 2, 2]);
});
// 30 Nov, seen live: the button sat on its own line under a sign-in reply but inline at the end of the text under an answer. One structure for every bubble.
test("signin button: always its own block row after the text, the same structure in a sign-in reply and in an answer", async () => {
  const replies = [
    { state: "sign_in_required", message: "Please sign in to use your own details.", claims: [], sources: [] },
    { state: "ok", message: "Here are some careers.", claims: [], sources: [], signInSuggested: true },
  ];
  let i = 0;
  const q = setup({ signInUrl: "/signin" }, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  for (let k = 0; k < replies.length; k += 1) await sendText(q, "question " + k);
  const shapes = q.log.findAll(hasClass("signin")).map((a) => {
    const row = a.parentNode, bubble = row.parentNode;
    assert.ok(hasClass("signinrow")(row), "the link sits in a signinrow block");
    assert.equal(row.children.length, 1);
    assert.equal(bubble.children[bubble.children.length - 1], row, "the row is the last child, after the text");
    return row.tagName + ":" + a.tagName;
  });
  assert.deepEqual(shapes, ["DIV:A", "DIV:A"]);
  const css = styleText(q);
  assert.match(css, /\.signinrow\{display:block;/, "the row is a block, so the button starts a new line");
  assert.doesNotMatch(css, /\.signin\{[^}]*margin-top/, "the spacing belongs to the row");
});
// 29 Dec (T-04, both graders): "show my results" asked again got the same three sentences again.
test("sign-in note: the same note asked for again is its first sentence, what one can ask until then, and the button; another note stays whole", async () => {
  const en = "Your grades, reports and results are private, so they show only after you sign in. After that, we can talk here about what they mean. Until then, ask me anything general.";
  const hi = "आपके ग्रेड निजी हैं, इसलिए साइन इन के बाद ही दिखते हैं। उसके बाद हम यहीं बात कर सकते हैं।";
  // 30 Dec (T-04, v21): the short note must still say what the student can do now, in each language of the engine's note
  const hing = "Aapke grades private hain, isliye sign in ke baad hi dikhte hain. Uske baad hum yahin baat kar sakte hain. Tab tak careers ke baare mein koi bhi sawaal poochhiye.";
  const deva = "आपके नतीजे निजी हैं, इसलिए साइन इन के बाद ही दिखते हैं। उसके बाद हम यहीं बात कर सकते हैं। तब तक करियर के बारे में कोई भी सवाल पूछिए।";
  const detail = "I can't use personal details here. Sign in and we can talk about them. Or ask in a general way.";
  const abbr = "Please sign in (e.g. PathLynks login, i.e. your school one) to see this. Then we can talk.", one = "Please sign in to see this.";
  // review: "तब तक" inside a sentence is not that line, so nothing of the sentence is cut off and shown alone
  const inner = "आपके अंक निजी हैं। जब तक आप साइन इन नहीं करते, तब तक वे यहाँ नहीं दिखते।";
  const order = [en, hi, en, en, hi, detail, detail, abbr, abbr, one, one, hing, hing, deva, deva, inner, inner];
  let i = 0;
  const q = setup({ signInUrl: "/signin" }, { fetch: async () => resp(200, { state: "sign_in_required", message: order[i++], claims: [], sources: [] }) });
  q.h.open();
  for (let k = 0; k < order.length; k += 1) await sendText(q, "question " + k);
  const button = /(?:Sign in|साइन इन करें)$/u;
  const notes = q.log.findAll(hasClass("note")).map((n) => n.textContent).filter((t) => button.test(t)).map((t) => t.replace(button, ""));
  const short = "Your grades, reports and results are private, so they show only after you sign in. Until then, ask me anything general.";
  assert.deepEqual(notes, [en, hi, short, short, hi.slice(0, hi.indexOf(" उसके")), detail, detail, abbr, abbr.slice(0, abbr.indexOf(" Then")), one, one,
    hing, "Aapke grades private hain, isliye sign in ke baad hi dikhte hain. Tab tak careers ke baare mein koi bhi sawaal poochhiye.", deva, "आपके नतीजे निजी हैं, इसलिए साइन इन के बाद ही दिखते हैं। तब तक करियर के बारे में कोई भी सवाल पूछिए।", inner, inner]);
});
test("sign-in note: signed-in mode shows the whole note every time", async () => {
  const note = "Your results show only after you sign in. After that, we can talk about them.";
  const s = setup(AUTH_CFG({ signInUrl: "/signin" }), { fetch: authFetch((url, init) => init && init.method === "POST" && /\/turns$/.test(url) ? resp(200, { state: "sign_in_required", message: note, claims: [], sources: [] }) : null) });
  await s.h.ready; s.h.open();
  try {
    await sendText(s, "one"); await tick(20); await sendText(s, "two"); await tick(20);
    assert.equal(s.log.findAll(hasClass("note")).filter((n) => n.textContent.indexOf(note) === 0).length, 2);
  } finally { s.h.destroy(); }
});
test("signin button on an answer: never in signed-in mode", async () => {
  const f = authFetch((url, init) => init && init.method === "POST" && /\/turns$/.test(url) ? resp(200, { state: "ok", message: "Answer.", claims: [], sources: [], signInSuggested: true }) : null);
  const q = setup(AUTH_CFG({ signInUrl: "/signin" }), { fetch: f });
  await q.h.ready; q.h.open();
  await sendText(q, "Which careers suit a student who likes maths?");
  assert.match(q.log.textContent, /Answer\./);
  assert.equal(q.log.findAll(hasClass("signin")).length, 0);
});

// 30 Nov composer limit: the API rejects a turn over 4000 characters (MAX_TURN_TEXT_LENGTH), and a failed send used to wipe the guest's text.
const enterKey = (q) => q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
const settle = (ms) => new Promise((r) => setTimeout(r, ms || 30));
const turnCalls = (f) => f.calls.filter((c) => /\/turns$/.test(c.url));
const countBox = (q) => byClass(q.shadow, "count");
function recorder(handler) { const calls = []; const f = async (url, init) => { calls.push({ url, init }); return handler(url, init); }; f.calls = calls; return f; }
const typeIn = (q, n) => { q.input.value = "a".repeat(n); q.input.fire("input"); };

test("30 Nov limit: the composer carries maxlength=4000", () => {
  const q = setup();
  assert.equal(q.input.attrs.maxlength, "4000");
  q.h.destroy();
});
test("30 Nov limit: text over 4000 that reaches Send never calls the server, says so, and stays in the box (guest and signed in)", async () => {
  const f = recorder(async () => okReply("Hello."));
  const q = setup({}, { fetch: f });
  q.input.value = "a".repeat(4001);
  enterKey(q); await settle();
  assert.equal(f.calls.length, 0, "no request");
  assert.match(q.log.textContent, /Your message is too long\. Please shorten it to 4,000 characters\./);
  assert.doesNotMatch(q.log.textContent, /Tele-MANAS/);
  assert.equal(q.input.value.length, 4001, "text kept");
  q.input.value = "a".repeat(4000); enterKey(q); await settle();
  assert.equal(f.calls.length, 1, "exactly 4000 is accepted");
  q.h.destroy();
  const af = authFetch();
  const p = setup(AUTH_CFG(), { fetch: af }); await p.h.ready; p.h.open();
  const before = af.calls.length;
  p.input.value = "b".repeat(4001); enterKey(p); await settle();
  assert.equal(af.calls.length, before, "signed in: no request, not even a new chat");
  assert.match(p.log.textContent, /Your message is too long\. Please shorten it to 4,000 characters\./);
  assert.equal(p.input.value.length, 4001);
  p.h.destroy();
});
for (const [name, mk, shown] of [
  ["400", () => resp(400, { error: "invalid_request" }), /Something went wrong\. Please try again\./],
  ["500", () => resp(500, { error: "boom" }, {}), /Something went wrong\. Please try again\./],
  ["network error", () => { throw new TypeError("Failed to fetch"); }, /Could not reach the service/],
]) {
  test("30 Nov limit: a guest send that fails with " + name + " puts the typed text back in the box", async () => {
    const f = recorder(async () => mk());
    const q = setup({}, { fetch: f });
    q.input.value = "My question about careers"; enterKey(q); await settle();
    assert.equal(f.calls.length, 1);
    assert.match(q.log.textContent, shown);
    assert.equal(q.input.value, "My question about careers");
    q.h.destroy();
  });
  test("30 Nov limit: a signed-in send that fails with " + name + " puts the typed text back in the box", async () => {
    const f = authFetch((url, init) => /\/turns$/.test(url) ? mk() : null);
    const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready; q.h.open();
    q.input.value = "My question about careers"; enterKey(q); await settle();
    assert.equal(turnCalls(f).length, 1);
    assert.equal(q.input.value, "My question about careers");
    q.h.destroy();
  });
}
test("30 Nov owner: a server error is one short line; the helpline is in the footer, not repeated in the error", async () => {
  const f = recorder(async () => resp(500, { error: "boom", helpline: "Tele-MANAS 14416 (24x7)" }));
  const q = setup({}, { fetch: f });
  q.input.value = "hello there"; enterKey(q); await settle();
  assert.match(q.log.textContent, /Something went wrong\. Please try again\./);
  assert.doesNotMatch(q.log.textContent, /Tele-MANAS|\(500\)/); // no helpline repeat, no status code in the error
  assert.match(q.panel.textContent, /Tele-MANAS 14416/); // the footer still carries the helpline
  q.h.destroy();
});
test("30 Nov limit: a new draft typed while the request was failing is not overwritten (guest and signed in)", async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const f = recorder(async () => { await gate; return resp(500, { error: "boom" }); });
  const q = setup({}, { fetch: f });
  q.input.value = "First message"; enterKey(q); await settle(10);
  q.input.value = "Second draft"; release(); await settle();
  assert.equal(q.input.value, "Second draft");
  q.h.destroy();
  let rel2; const gate2 = new Promise((r) => { rel2 = r; });
  const af = authFetch(async (url) => { if (/\/turns$/.test(url)) { await gate2; return resp(400, { error: "invalid_request" }); } return null; });
  const p = setup(AUTH_CFG(), { fetch: af }); await p.h.ready; p.h.open();
  p.input.value = "First message"; enterKey(p); await settle(10);
  p.input.value = "Second draft"; rel2(); await settle();
  assert.equal(p.input.value, "Second draft");
  p.h.destroy();
});
test("30 Nov limit: the counter appears from 3800 characters and not before, and goes away when the text is shortened", () => {
  const q = setup();
  const c = countBox(q);
  assert.ok(c, "counter element exists");
  typeIn(q, 3799);
  assert.equal(c.hidden, true); assert.equal(c.textContent, "");
  typeIn(q, 3800);
  assert.equal(c.hidden, false); assert.equal(c.textContent, "3,800 / 4,000");
  typeIn(q, 3950); assert.equal(c.textContent, "3,950 / 4,000");
  typeIn(q, 4000); assert.equal(c.textContent, "4,000 / 4,000");
  typeIn(q, 10); assert.equal(c.hidden, true); assert.equal(c.textContent, "");
  q.h.destroy();
});
test("30 Nov limit: the counter is announced politely and only when a threshold is crossed, not on every keystroke", () => {
  const q = setup();
  const c = countBox(q);
  const live = q.shadow.find((n) => n.attrs && n.attrs.class === undefined && n.className.indexOf("countlive") >= 0);
  assert.ok(live, "a separate live region exists");
  assert.equal(live.attrs["aria-live"], "polite");
  assert.equal(c.attrs["aria-hidden"], "true", "the visible number is not read on every key");
  typeIn(q, 3700); assert.equal(live.textContent, "");
  typeIn(q, 3800); const first = live.textContent; assert.match(first, /200 characters left/);
  typeIn(q, 3801); assert.equal(live.textContent, first, "same band: no new announcement");
  typeIn(q, 3850); assert.equal(live.textContent, first);
  typeIn(q, 3900); assert.match(live.textContent, /100 characters left/);
  typeIn(q, 4000); assert.match(live.textContent, /limit/i);
  typeIn(q, 100); assert.equal(live.textContent, "");
  q.h.destroy();
});

// 30 Nov unit 2: with the invitation off the widget never renders a Sign in button, even if a reply asks for one.
test("signin invite off: no Sign in button on a sign-in reply or a signInSuggested answer, even with a valid sign-in path", async () => {
  const replies = [
    { state: "sign_in_required", message: "I can't use personal details here.", claims: [], sources: [] },
    { state: "ok", message: "Answer.", claims: [], sources: [], signInSuggested: true },
    { state: "no_sourced_answer", message: "No source.", claims: [], sources: [] },
  ];
  let i = 0;
  const bodies = [];
  const q = setup({ signInUrl: "/signin", signinInvite: false }, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); return resp(200, replies[i++]); } });
  q.h.open();
  for (let k = 0; k < replies.length; k += 1) await sendText(q, "question " + k);
  assert.equal(q.log.findAll(hasClass("signin")).length, 0);
  assert.ok(bodies.length === 3 && bodies.every((b) => b.invite === false), JSON.stringify(bodies));
  q.h.destroy();
});

// 30 Nov unit 3: guest follow-up context, memory only, at most the last 3 answered turns, q <= 500 and a <= 1000 characters.
test("guest context: each request carries the last 3 answered turns (memory only), cut to the limits; a crisis reply clears it; nothing goes to storage", async () => {
  const bodies = [];
  const answers = ["Germany answer " + "a".repeat(1200), "Canada answer.", { state: "escalated", message: "Crisis." }, "After crisis.", "Next."];
  let i = 0;
  const storageTouched = [];
  const spyStorage = { getItem: (k) => { storageTouched.push(k); return null; }, setItem: (k) => storageTouched.push(k), removeItem: (k) => storageTouched.push(k) };
  // D-177: sessionStorage may hold ONE key, the random guest chat id (no text). Anything else, or any value that is not that id, still fails this test.
  const sessionWrites = [];
  const sessionSpy = { getItem: () => null, setItem: (k, v) => sessionWrites.push([k, v]), removeItem: () => {} };
  globalThis.localStorage = spyStorage;
  globalThis.sessionStorage = spyStorage;
  try {
    const q = setup({}, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); const a = answers[i++]; return resp(200, typeof a === "string" ? { state: "ok", message: a, claims: [], sources: [] } : { ...a, claims: [], sources: [] }); } });
    q.win.localStorage = spyStorage;
    q.win.sessionStorage = sessionSpy;
    q.h.open();
    await sendText(q, "Which universities in Germany are good? " + "q".repeat(600));
    await sendText(q, "Is Canada good for nursing?");
    await sendText(q, "I want to die");
    await sendText(q, "and what about fees there?");
    await sendText(q, "and hostels?");
    assert.equal(bodies.length, 5);
    assert.equal("context" in bodies[0], false, "the first turn has no context");
    assert.equal(bodies[1].context.length, 1);
    assert.equal(bodies[1].context[0].q.length, 500);
    assert.equal(bodies[1].context[0].a.length, 1000);
    assert.equal(bodies[2].context.length, 2);
    assert.equal(bodies[2].context[1].q, "Is Canada good for nursing?");
    assert.equal("context" in bodies[3], false, "a crisis reply clears the context");
    assert.deepEqual(bodies[4].context, [{ q: "and what about fees there?", a: "After crisis." }]);
    assert.deepEqual(storageTouched, [], "never localStorage, and the global sessionStorage is never touched");
    assert.ok(sessionWrites.length >= 1 && sessionWrites.every(([k, v]) => (k === "vc-guest-chat" && /^[A-Za-z0-9_-]{16,64}$/.test(v)) || (k === "vc-guest-crisis" && v === "1")), "this tab's sessionStorage only ever gets the random guest chat id (and, after a crisis reply, the text-free no-read-back flag, review B 3 Dec): " + JSON.stringify(sessionWrites.map(([k]) => k)));
    q.h.destroy();
    // A fresh mount (a reload) starts empty.
    const again = [];
    const r = setup({}, { fetch: async (url, init) => { again.push(JSON.parse(init.body)); return resp(200, { state: "ok", message: "x", claims: [], sources: [] }); } });
    r.h.open();
    await sendText(r, "hello again");
    assert.equal("context" in again[0], false);
    r.h.destroy();
  } finally {
    delete globalThis.localStorage;
    delete globalThis.sessionStorage;
  }
});

// 1 Dec live (Umesh): "(/signin)" in a reply showed as plain text. A bracketed page that is also one of the reply's sources, on this
// page's own host, becomes a same-tab button and the bracket leaves the text.
const PL_ORIGIN = "https://preprodpathlynks.vidysea.com";
const pageReply = (message, sources) => ({ state: "ok", message, claims: [], sources });
async function pageTurn(reply, origin) {
  const q = setup({}, { ...(origin ? { origin } : {}), fetch: async () => resp(200, reply) });
  q.h.open();
  await sendText(q, "question");
  return { q, btns: q.log.findAll(hasClass("pagebtn")), bot: q.log.findAll(hasClass("bot")).pop() };
}

test("1 Dec page buttons: a bracketed own-site source becomes a same-tab button; the bracket leaves the text; other paths stay text", async () => {
  const { btns, bot } = await pageTurn(pageReply(
    "Sign in to your PathLynks student account on the sign-in page (/signin). New to PathLynks? Create an account (/signup). Also (/admin).",
    [{ id: "a", title: "PathLynks sign-in", url: PL_ORIGIN + "/signin" }, { id: "b", title: "PathLynks sign-up", url: PL_ORIGIN + "/signup" }],
  ), PL_ORIGIN);
  assert.deepEqual(btns.map((b) => [b.tagName, b.href, b.textContent]), [["A", "/signin", "PathLynks sign-in"], ["A", "/signup", "PathLynks sign-up"]]);
  assert.ok(btns.every((b) => !b.target), "same tab");
  assert.ok(bot.textContent.indexOf("sign-in page.") >= 0, bot.textContent);
  assert.ok(bot.textContent.indexOf("(/signin)") < 0 && bot.textContent.indexOf("(/signup)") < 0);
  assert.ok(bot.textContent.indexOf("(/admin)") >= 0, "a path that is not a source stays text, never a link");
});

test("1 Dec page buttons: a full own-site address in brackets works too; duplicates collapse; at most 4 buttons; a leading bracket leaves no space", async () => {
  const src = ["a", "b", "c", "d", "e"].map((k) => ({ id: k, title: "Page " + k, url: PL_ORIGIN + "/" + k }));
  const { btns, bot } = await pageTurn(pageReply("(" + PL_ORIGIN + "/a) then (/a) (/b) (/c) (/d) (/e).", src), PL_ORIGIN);
  assert.deepEqual(btns.map((b) => b.href), ["/a", "/b", "/c", "/d"]);
  assert.ok(!/^\s/.test(bot.textContent), JSON.stringify(bot.textContent));
  assert.ok(bot.textContent.indexOf("(/e)") >= 0, "past the cap the bracket stays text");
});

test("1 Dec page buttons, hostile: another site's source, a script source, a fragment or no page origin never makes a button", async () => {
  const evil = await pageTurn(pageReply("Open (https://evil.test/x) or (/signin) or (javascript:alert(1)).", [
    { id: "a", title: "Evil", url: "https://evil.test/x" }, { id: "b", title: "Scribd", url: "https://scribd.com/signin" }, { id: "c", title: "Script", url: "javascript:alert(1)" },
  ]), PL_ORIGIN);
  assert.equal(evil.btns.length, 0, "only sources on the page's own host count");
  const frag = await pageTurn(pageReply("See (/signin#top).", [{ id: "a", title: "Frag", url: PL_ORIGIN + "/signin#top" }]), PL_ORIGIN);
  assert.equal(frag.btns.length, 0, "the bracket text never equals a fragment-free path");
  const noOrigin = await pageTurn(pageReply("Sign in (/signin).", [{ id: "a", title: "PathLynks sign-in", url: PL_ORIGIN + "/signin" }]));
  assert.equal(noOrigin.btns.length, 0, "no page origin, no button");
});

// 6 Dec live (Umesh): a tool line printed its bare address in the text. A bare own-site address that is a reply source leaves the text and
// becomes the same button as a bracketed one; everything else stays text.
const VD_ORIGIN = "https://dev-new.vidysea.com";
test("6 Dec bare address: an own-site source address leaves the text and becomes a button with the source's name", async () => {
  const { btns, bot } = await pageTurn(pageReply(
    "University Finder: Search universities by country. " + VD_ORIGIN + "/search?q=universities\nAI University Finder: Get a matched list " + VD_ORIGIN + "/ai-university-finder-study-abroad. Sign in to use it.",
    [{ id: "a", title: "University Finder", url: VD_ORIGIN + "/search?q=universities" }, { id: "b", title: "AI University Finder", url: VD_ORIGIN + "/ai-university-finder-study-abroad" }],
  ), VD_ORIGIN);
  assert.deepEqual(btns.map((b) => [b.href, b.textContent]), [["/search?q=universities", "University Finder"], ["/ai-university-finder-study-abroad", "AI University Finder"]]);
  assert.ok(bot.textContent.indexOf("https://") < 0, bot.textContent);
  assert.ok(bot.textContent.indexOf("by country.\nAI University Finder: Get a matched list. Sign in to use it.") >= 0, JSON.stringify(bot.textContent));
});

test("6 Dec bare address, hostile: another host, a non-source, a fragment, http or no page origin stays text", async () => {
  const msg = "See https://evil.test/x and " + VD_ORIGIN + "/admin and " + VD_ORIGIN + "/search#top and http://dev-new.vidysea.com/search now.";
  const src = [{ id: "a", title: "Evil", url: "https://evil.test/x" }, { id: "b", title: "Search", url: VD_ORIGIN + "/search#top" }, { id: "c", title: "Plain", url: "http://dev-new.vidysea.com/search" }];
  const r = await pageTurn(pageReply(msg, src), VD_ORIGIN);
  assert.equal(r.btns.length, 0);
  assert.ok(r.bot.textContent.indexOf(msg) === 0, r.bot.textContent);
  const none = await pageTurn(pageReply("Open " + VD_ORIGIN + "/search", [{ id: "a", title: "Search", url: VD_ORIGIN + "/search" }]));
  assert.equal(none.btns.length, 0, "no page origin, no button");
  // review 6 Dec: userinfo that puts another host behind this one, and a lookalike host, stay text even when a source has the same path
  const sneaky = "Go https://dev-new.vidysea.com" + "@" + "evil.test/search and https://dev-new.vidysea.com.evil.test/search now.";
  const s = await pageTurn(pageReply(sneaky, [{ id: "a", title: "Search", url: VD_ORIGIN + "/search" }]), VD_ORIGIN);
  assert.equal(s.btns.length, 0);
  assert.ok(s.bot.textContent.indexOf(sneaky) === 0, s.bot.textContent);
});

test("6 Dec bare address: an address at the start of a line works; past 4 buttons it stays text; a carded page takes no slot", async () => {
  const src = ["a", "b", "c", "d", "e"].map((k) => ({ id: k, title: "Page " + k, url: VD_ORIGIN + "/" + k }));
  const msg = "Tools:\n" + VD_ORIGIN + "/a\n" + ["b", "c", "d", "e"].map((k) => "Page " + k + ": " + VD_ORIGIN + "/" + k).join("\n");
  const reply = { ...pageReply(msg, src), ui: c1Surface(VD_ORIGIN + "/c") };
  const { btns, bot } = await pageTurn(reply, VD_ORIGIN);
  assert.deepEqual(btns.map((b) => b.href), ["/a", "/b", "/d", "/e"], "the carded /c gets no button and no slot");
  assert.ok(bot.textContent.indexOf("https://") < 0, JSON.stringify(bot.textContent));
  const many = await pageTurn(pageReply(["a", "b", "c", "d", "e"].map((k) => "P " + VD_ORIGIN + "/" + k).join("\n"), src), VD_ORIGIN);
  assert.equal(many.btns.length, 4);
  assert.ok(many.bot.textContent.indexOf(VD_ORIGIN + "/e") >= 0, "the fifth stays text");
});

test("6 Dec bare address: a page a card already opens gets no second button, but its address still leaves the text", async () => {
  const reply = { ...pageReply("University Search: Find universities. " + VD_ORIGIN + "/search", [{ id: "a", title: "University Search", url: VD_ORIGIN + "/search" }]), ui: c1Surface(VD_ORIGIN + "/search") };
  const { btns, bot } = await pageTurn(reply, VD_ORIGIN);
  assert.equal(btns.length, 0);
  assert.ok(bot.textContent.indexOf("https://") < 0 && bot.textContent.indexOf("Find universities.") >= 0, bot.textContent);
});

test("24 Dec: an address on the other site leaves the text only when the card under the reply opens exactly that address", async () => {
  const PL = "https://preprodpathlynks.vidysea.com", src = [{ id: "a", title: "Career Discovery Quiz", url: PL + "/discover" }, { id: "b", title: "Career Library", url: PL + "/career-library" }];
  const msg = "You can also use these on PathLynks:\nCareer Discovery Quiz: Answer five questions. " + PL + "/discover\nMore: " + PL + "/career-library";
  const { btns, bot } = await pageTurn({ ...pageReply(msg, src), ui: c1Surface(PL + "/discover") }, VD_ORIGIN);
  assert.equal(btns.length, 0, "the card is the button");
  assert.ok(bot.textContent.indexOf("Answer five questions.\nMore: " + PL + "/career-library") >= 0, JSON.stringify(bot.textContent));
  // not a source, a query more than the card opens, or no card at all: the address stays
  for (const [m, s, ui] of [[msg, [], true], ["Quiz: " + PL + "/discover?x=1", src, true], [msg, src, false]]) {
    const r = await pageTurn({ ...pageReply(m, s), ...(ui ? { ui: c1Surface(PL + "/discover") } : {}) }, VD_ORIGIN);
    assert.ok(r.bot.textContent.indexOf(m) === 0, JSON.stringify(r.bot.textContent));
  }
  // near misses of the card's address stay as written: a fragment, user info, http, a lookalike host
  for (const u of [PL + "/discover#x", "https://a:b@preprodpathlynks.vidysea.com/discover", "http://preprodpathlynks.vidysea.com/discover", PL + ".example.com/discover"]) {
    const r = await pageTurn({ ...pageReply("Quiz: " + u, src), ui: c1Surface(PL + "/discover") }, VD_ORIGIN);
    assert.ok(r.bot.textContent.indexOf(u) >= 0, u + " -> " + JSON.stringify(r.bot.textContent));
  }
  // the object of "at" keeps the page's name
  const at = await pageTurn({ ...pageReply("The quiz is at " + PL + "/discover.", src), ui: c1Surface(PL + "/discover") }, VD_ORIGIN);
  assert.ok(at.bot.textContent.indexOf("The quiz is at Career Discovery Quiz.") === 0, JSON.stringify(at.bot.textContent));
});

test("1 Dec pop-out: a proxy on the page's own origin keeps the pop-out; key mode on the same origin does not", () => {
  const sameProxy = KEY_CFG({ mode: "proxy", key: "", turnUrl: "https://pathlynks.example/api/vc" });
  assert.equal(W.popoutUrl(sameProxy, "https://pathlynks.example"), "https://pathlynks.example/vc-popout?site=acme");
  assert.equal(W.popoutUrl(KEY_CFG({ turnUrl: "https://pathlynks.example/v1/public/chat/turns" }), "https://pathlynks.example"), null);
});

// PL-23 (vidyax guest R2, 1 Dec): a web-grounded answer showed in the amber "could not find" note. With a real link it is a normal
// answer bubble; without any link (or with only an unsafe one) it stays a note.
test("PL-23: a no_sourced_answer with a safe web link shows as an answer; with none or only an unsafe link it stays a note", async () => {
  const replies = [
    { state: "no_sourced_answer", message: "Data scientists analyse data.", claims: [], sources: [{ id: "w1", kind: "web", title: "bls.gov", url: "https://www.bls.gov/ooh/" }] },
    { state: "no_sourced_answer", message: "I don't have a sourced answer for this yet.", claims: [], sources: [] },
    { state: "no_sourced_answer", message: "Bad link only.", claims: [], sources: [{ id: "w2", kind: "web", title: "x", url: "javascript:alert(1)" }] },
  ];
  let i = 0;
  const q = setup({}, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  const kinds = [];
  for (let k = 0; k < replies.length; k += 1) {
    await sendText(q, "question " + k);
    const isBot = q.log.findAll(hasClass("bot")).some((n) => n.textContent.indexOf(replies[k].message) === 0);
    const isNote = q.log.findAll(hasClass("note")).some((n) => n.textContent.indexOf(replies[k].message) === 0);
    kinds.push(isBot && !isNote ? "bot" : isNote && !isBot ? "note" : "both/none");
  }
  assert.deepEqual(kinds, ["bot", "note", "note"]);
});

// 2 Dec (owner): the engine now answers a web (or tool-linked) general reply with state "ok" and no claims. It must render as an answer bubble with
// its linked sources, never as a note, and a model answer with no link still shows the "own knowledge" label.
test("2 Dec: an ok reply with no claims and web links is an answer bubble with a Sources block (not a note); the no-link model label still shows", async () => {
  const replies = [
    { state: "ok", message: "Data scientists analyse data.", claims: [], sources: [{ id: "web:1", kind: "web", title: "bls.gov", url: "https://www.bls.gov/ooh/" }], answerBasis: "web" },
    { state: "ok", message: "German public universities usually charge no tuition.", claims: [], sources: [{ id: "catalog-university_finder", kind: "web", title: "University Finder", url: "https://www.bls.gov/finder" }], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "General guidance with no link.", claims: [], sources: [], answerBasis: "model_knowledge" },
  ];
  let i = 0;
  const q = setup({}, { fetch: async () => resp(200, replies[i++]) });
  q.h.open();
  for (let k = 0; k < replies.length; k += 1) await sendText(q, "question " + k);
  const bubble = (m) => q.log.findAll(hasClass("bot")).find((n) => n.textContent.indexOf(m) === 0);
  for (const k of [0, 1]) {
    const b = bubble(replies[k].message);
    assert.ok(b, "bot bubble " + k);
    assert.equal(q.log.findAll(hasClass("note")).some((n) => n.textContent.indexOf(replies[k].message) === 0), false, "not a note " + k);
    assert.ok(b.findAll(hasClass("src")).length >= 1, "sources block " + k);
    assert.ok(b.findAll((n) => n.tagName === "A" && /^https:/.test(n.href || "")).length >= 1, "a link " + k);
  }
  assert.match(q.log.findAll(hasClass("note")).find((n) => n.textContent.indexOf(replies[2].message) === 0).textContent, /From my own knowledge/);
});

// 1 Dec (Umesh): the launcher shows the Vidysea mark (graduation cap over a globe, the old EnableX launcher's logo, from the Vidysea site's
// public/img/globe-icon.svg) on a white circle, instead of the chat-bubble icon. Drawn inline, so nothing is fetched and no host change is needed.
test("1 Dec launcher: the bubble shows the Vidysea logo (navy cap and globe, sky-blue waves) on white, decorative, on every site", () => {
  for (const over of [{}, { color: "#7a1fbf" }]) {
    const q = setup(over);
    const svg = q.bubble.children.find((n) => n.tagName === "SVG");
    assert.ok(svg, "the launcher has an svg");
    assert.equal(svg.getAttribute("viewBox"), "0 0 36 44");
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    const fills = svg.children.map((p) => p.getAttribute("fill"));
    assert.equal(fills.length, 12);
    assert.ok(fills.includes("#033864") && fills.includes("#08ADEE"), fills.join(","));
    assert.equal(q.bubble.getAttribute("aria-label"), "Open chat: Career Counsellor", "the accessible name is unchanged");
    const rule = cssRules(styleText(q)).find((r) => selectorsOf(r).indexOf(".bubble") >= 0 && /border-radius:50%/.test(r.body));
    assert.match(rule.body, /background:var\(--logo-bg\)/, "white circle whatever the main colour");
    assert.match(styleText(q), /--logo-bg:#fff/, "the logo circle is white");
  }
});

// PL-03 live (vidyax R4, 1 Dec): a web answer (state no_sourced_answer with linked web sources, shown as a normal answer) was never kept as
// context, so "Which of those pays better?" after it reached the server with no context. A web answer is kept; a plain "no answer" note is not.
test("PL-03 guest context: a web answer is carried to the next turn; a no-answer note is not", async () => {
  const bodies = [];
  const replies = [
    { state: "no_sourced_answer", message: "Besides engineering, look at law, design and psychology.", claims: [], sources: [{ id: "web:1", kind: "web", title: "careers", url: "https://example.org/careers" }] },
    { state: "no_sourced_answer", message: "I don't have a sourced answer for this yet.", claims: [], sources: [] },
    { state: "ok", message: "Law usually pays well.", claims: [], sources: [] },
  ];
  let i = 0;
  const q = setup({}, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); return resp(200, replies[Math.min(i++, replies.length - 1)]); } });
  q.h.open();
  await sendText(q, "What careers are there other than engineering?");
  await sendText(q, "Tell me about xyzzy");
  await sendText(q, "Which of those pays better in India?");
  assert.equal("context" in bodies[0], false);
  assert.deepEqual(bodies[1].context, [{ q: "What careers are there other than engineering?", a: "Besides engineering, look at law, design and psychology." }], "the web answer is context");
  // vidysea-cb (1 Dec, 00041): "How long is it valid for?" after an unanswered UK visa question reached the server with no context, so "it"
  // became document validity. A no-answer turn now carries its question with an empty answer; the note itself is never carried.
  assert.deepEqual(bodies[2].context, [...bodies[1].context, { q: "Tell me about xyzzy", a: "" }], "the no-answer turn carries its question only");
  q.h.destroy();
});
// Vidysea retest of 1017ecc5 (4 Dec, F12 in the browser, run 2): "How do I become a pilot?" was answered from the model's own knowledge (state
// no_sourced_answer, answerBasis model_knowledge, no sources), so the widget kept it with an empty answer and the server carried nothing for
// "kitni fees lagegi?". A model-knowledge answer is an answer: it is carried with its text. The plain no-answer note still is not.
test("F12 browser: a model-knowledge answer (no sources) is carried with its text; a no-answer note still is not", async () => {
  const bodies = [];
  const replies = [
    { state: "no_sourced_answer", message: "Complete 10+2 with physics and maths, clear the DGCA medical, then train at a flying school.", claims: [], sources: [], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "Pilot training costs about 40 to 50 lakh rupees.", claims: [], sources: [], answerBasis: "model_knowledge" },
    { state: "no_sourced_answer", message: "I don't have a sourced answer for this yet.", claims: [], sources: [] },
    { state: "ok", message: "Fine.", claims: [], sources: [] },
  ];
  let i = 0;
  const q = setup({}, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); return resp(200, replies[Math.min(i++, replies.length - 1)]); } });
  q.h.open();
  await sendText(q, "How do I become a pilot?");
  await sendText(q, "kitni fees lagegi?");
  await sendText(q, "Tell me about xyzzy");
  await sendText(q, "aur kitna time lagega?");
  assert.deepEqual(bodies[1].context, [{ q: "How do I become a pilot?", a: "Complete 10+2 with physics and maths, clear the DGCA medical, then train at a flying school." }]);
  assert.deepEqual(bodies[2].context, [...bodies[1].context, { q: "kitni fees lagegi?", a: "Pilot training costs about 40 to 50 lakh rupees." }]);
  assert.deepEqual(bodies[3].context, [...bodies[1].context, { q: "kitni fees lagegi?", a: "Pilot training costs about 40 to 50 lakh rupees." }, { q: "Tell me about xyzzy", a: "" }], "the note is still not carried");
  q.h.destroy();
});
for (const site of ["pathlynks-preprod", "vidysea-dev"]) for (const target of [
  "Which band should I aim for?", "what minimum score do I need?", "What scores are required?", "kitna score chahiye?", "कितने बैंड चाहिए?"
]) test("T-15 guest score context requires an uninterrupted live answer / "+site+" / "+target, async () => {
  const exam="Which exam do I need for Canada, IELTS or TOEFL?";
  const original=exam.padEnd(499," ")+"?";
  for(const mode of ["fresh","live","500","501","denied","blank","error","reload","restored denial","linked"]){
    const bodies=[], tab=tabSession("Abcdefghij0123456789_-xy");
    const reload=mode==="reload" || mode==="restored denial";
    const turns=[{q:exam,a:"Compare the requirements.",state:"ok"}];
    if(reload)tab.store.set("vc-reopen",String(Date.now()));
    if(mode==="restored denial")turns.push({q:"Show my results",a:"Please sign in.",state:"sign_in_required"});
    const q=setup({site}, {origin:site==="vidysea-dev"?"https://dev-new.vidysea.com":"https://preprodpathlynks.vidysea.com",
      sessionStorage:tab.storage,fetch:async(url,init)=>{
        if(url.endsWith("/history"))return resp(200,{turns});
        const body=JSON.parse(init.body);
        bodies.push(body);
        if(body.text==="Show my results")return resp(200,{state:"sign_in_required",message:"Please sign in."});
        if(body.text==="Interrupted")return mode==="error"?resp(500,{error:"internal"}):okReply("  ");
        if(body.text==="Minimum band?")return resp(200,{state:"no_sourced_answer",message:"Which programme?",
          sources:[{id:"official-ielts",kind:"web",title:"ielts.org",url:"https://www.ielts.org/"}]});
        return okReply("Compare the requirements.");
      }});
    try {
      await q.h.ready;
      if(reload){await tick(20);assert.match(q.log.textContent,/Which exam/);}
      else {
        q.h.open();
        if(mode!=="fresh")await sendText(q,mode==="500"?original:mode==="501"?original+"!":exam);
        if(mode==="denied")await sendText(q,"Show my results");
        if(mode==="blank"||mode==="error")await sendText(q,"Interrupted");
        if(mode==="linked")await sendText(q,"Minimum band?");
      }
      await sendText(q,target);
      const body=bodies.at(-1);
      assert.equal(body.text,target,mode);
      if(["live","500","linked"].includes(mode)){
        assert.equal(body.context.length,1,mode);
        assert.equal(body.context.at(-1).q,mode==="linked"?"Minimum band?":mode==="500"?original:exam,mode);
        assert.equal(body.invite,undefined,mode);
      }else{
        assert.equal(body.context,undefined,mode);
        assert.equal(body.invite,mode==="fresh"?undefined:false,mode);
      }
      assert.doesNotMatch(JSON.stringify([...tab.store]),/Canada|Which programme/);
    } finally { q.h.destroy(); }
  }
});
test("guest context: a refused question (sign_in_required) is never carried; only a fixed marker with the newest reply goes, and earlier context stays", async () => {
  const bodies = [];
  const replies = [
    { state: "ok", message: "Germany has low fees.", claims: [], sources: [] },
    { state: "sign_in_required", message: "Please sign in.", claims: [], sources: [] },
    { state: "ok", message: "Fine.", claims: [], sources: [] },
  ];
  let i = 0;
  const q = setup({}, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); return resp(200, replies[Math.min(i++, replies.length - 1)]); } });
  q.h.open();
  await sendText(q, "Is Germany cheap?");
  await sendText(q, "My marks are 62%, which college?");
  await sendText(q, "How long is it valid for?");
  assert.deepEqual(bodies[2].context, [{ q: "Is Germany cheap?", a: "Germany has low fees." }, { q: W.SIGN_IN_TURN_TEXT, a: "Please sign in." }]);
  assert.doesNotMatch(JSON.stringify(bodies[2]), /62%/);
  q.h.destroy();
  const later = [], two = ["First sign-in note.", "Second sign-in note."];
  const p = setup({}, { fetch: async (url, init) => { later.push(JSON.parse(init.body)); return resp(200, { state: "sign_in_required", message: two[later.length - 1] || "Third.", claims: [], sources: [] }); } });
  p.h.open();
  for (const t of ["Show my results", "Show my marks", "What did I score?"]) await sendText(p, t);
  assert.equal("context" in later[0], false);
  assert.deepEqual(later[1].context, [{ q: W.SIGN_IN_TURN_TEXT, a: "First sign-in note." }]);
  assert.deepEqual(later[2].context, [{ q: W.SIGN_IN_TURN_TEXT, a: "Second sign-in note." }], "the newest reply only");
  p.h.destroy();
});
test("guest context: two unanswered turns keep only the newest one, so the answered list stays; a crisis after them clears all", async () => {
  const bodies = [];
  const none = { state: "no_sourced_answer", message: "I don't have a sourced answer for this yet.", claims: [], sources: [] };
  const replies = [{ state: "ok", message: "Look at law, design and psychology.", claims: [], sources: [] }, none, none, { state: "ok", message: "Law.", claims: [], sources: [] }, { state: "escalated", message: "Please call the helpline.", claims: [], sources: [] }, { state: "ok", message: "x", claims: [], sources: [] }];
  let i = 0;
  const q = setup({}, { fetch: async (url, init) => { bodies.push(JSON.parse(init.body)); return resp(200, replies[Math.min(i++, replies.length - 1)]); } });
  q.h.open();
  await sendText(q, "What careers are there other than engineering?");
  await sendText(q, "Tell me about xyzzy");
  await sendText(q, "Write a poem about the moon");
  await sendText(q, "Which of those pays better?");
  assert.deepEqual(bodies[3].context, [{ q: "What careers are there other than engineering?", a: "Look at law, design and psychology." }, { q: "Write a poem about the moon", a: "" }]);
  await sendText(q, "I feel hopeless");
  await sendText(q, "hello");
  assert.equal("context" in bodies[5], false, "a crisis reply clears the context");
  q.h.destroy();
});

// 1 Dec (Umesh): a "Hi" greeting beside the launcher so a visitor notices the chat; and the launcher always comes back after the chat closes.
test("greeting: shows once after the delay, hides itself, opens the chat on click, can be dismissed, and is off with greet:false or the page layout", async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let q = setup({}, { nudgeMs: [10, 60] });
  let nudge = byClass(q.shadow, "nudge");
  assert.ok(nudge); assert.equal(nudge.hidden, true, "not before the delay");
  await wait(25); assert.equal(nudge.hidden, false, "shown after the delay");
  assert.match(nudge.textContent, /^Hi! /);
  await wait(80); assert.equal(nudge.hidden, true, "hides itself");
  q.h.destroy();

  q = setup({}, { nudgeMs: [5, 1000] }); nudge = byClass(q.shadow, "nudge");
  await wait(15); assert.equal(nudge.hidden, false);
  byClass(nudge, "nudge-open").fire("click");
  assert.equal(q.panel.hidden, false, "the greeting opens the chat"); assert.equal(nudge.hidden, true, "and goes away");
  q.close.fire("click");
  assert.equal(q.panel.hidden, true); assert.equal(q.bubble.hidden, false, "the launcher is back after Close");
  assert.equal(nudge.hidden, true, "the greeting does not come back in the same visit");
  q.h.destroy();

  q = setup({}, { nudgeMs: [5, 1000] }); nudge = byClass(q.shadow, "nudge");
  await wait(15); byLabel(q.shadow, "Dismiss greeting").fire("click");
  assert.equal(nudge.hidden, true); assert.equal(q.panel.hidden, true, "dismiss does not open the chat");
  q.h.destroy();

  q = setup({}, { nudgeMs: [20, 1000] }); nudge = byClass(q.shadow, "nudge");
  q.bubble.fire("click"); await wait(35);
  assert.equal(nudge.hidden, true, "never shown over an open chat");
  q.bubble.fire("click"); assert.equal(q.bubble.hidden, false, "the launcher is back after closing with the launcher");
  q.h.destroy();

  // Review: destroy cancels a pending greeting.
  q = setup({}, { nudgeMs: [20, 1000] }); nudge = byClass(q.shadow, "nudge");
  q.h.destroy(); await wait(35);
  assert.equal(nudge.hidden, true, "never shown after destroy");

  q = setup({ greet: false }, { nudgeMs: [0, 1000] });
  assert.equal(byClass(q.shadow, "nudge"), null, "greet:false: no greeting");
  q.h.destroy();
  q = setup({ layout: "page" }, { nudgeMs: [0, 1000] });
  assert.equal(byClass(q.shadow, "nudge"), null, "page layout: no greeting");
  q.h.destroy();
});

// ---- Unit C1 (3 Dec): cards and buttons (A2UI v0.9 basic catalog) --------------------------------------------------
const C1_CAT = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";
function c1Surface(url, extra) {
  const comps = [
    { id: "root", component: "Column", children: ["card0"] },
    { id: "card0", component: "Card", child: "col0" },
    { id: "col0", component: "Column", children: ["title0", "text0", "open0"] },
    { id: "title0", component: "Text", text: "University Search", variant: "h5" },
    { id: "text0", component: "Text", text: "Find and compare universities.", variant: "body" },
    { id: "open0", component: "Button", child: "openlabel0", variant: "primary", action: { event: { name: "vc_open", context: { url: url || "https://dev-new.vidysea.com/search" } } } },
    { id: "openlabel0", component: "Text", text: "Open" },
  ].concat(extra || []);
  return [
    { version: "v0.9", createSurface: { surfaceId: "vc_tools", catalogId: C1_CAT } },
    { version: "v0.9", updateComponents: { surfaceId: "vc_tools", components: comps } },
  ];
}
const c1Mut = (fn) => { const s = JSON.parse(JSON.stringify(c1Surface())); fn(s, s[1].updateComponents.components); return s; };
const c1Find = (s, id) => s[1].updateComponents.components.find((c) => c.id === id);

test("C1: a valid surface becomes a card tree; absent ui is null", () => {
  const r = W.normalizeReply({ state: "ok", message: "m", claims: [], sources: [], ui: c1Surface() });
  assert.equal(r.ui.t, "Column");
  const card = r.ui.kids[0];
  assert.equal(card.t, "Card");
  const col = card.kids[0];
  assert.deepEqual(col.kids.map((k) => k.t), ["Text", "Text", "Button"]);
  assert.equal(col.kids[0].v, "h5");
  assert.deepEqual(col.kids[2], { t: "Button", label: "Open", primary: true, open: "https://dev-new.vidysea.com/search" });
  assert.equal(W.normalizeReply({ state: "ok", message: "m" }).ui, null);
});

test("C1: anything outside the closed shape drops the whole surface", () => {
  const bad = {
    "unknown event": c1Mut((s) => { c1Find(s, "open0").action.event = { name: "shortlist_add", context: { url: "https://x.example/" } }; }),
    "http link": c1Mut((s) => { c1Find(s, "open0").action.event.context.url = "http://dev-new.vidysea.com/search"; }),
    "javascript link": c1Mut((s) => { c1Find(s, "open0").action.event.context.url = "javascript:alert(1)"; }),
    "quote in link": c1Mut((s) => { c1Find(s, "open0").action.event.context.url = "https://x.example/\"onmouseover=1"; }),
    "extra context field": c1Mut((s) => { c1Find(s, "open0").action.event.context.method = "POST"; }),
    "unknown component": c1Mut((s, c) => { c[0].children.push("img"); c.push({ id: "img", component: "Image", url: "https://x.example/a.png" }); }),
    "unreachable hidden button": c1Mut((s, c) => { c.push({ id: "hid", component: "Button", child: "openlabel0", action: { event: { name: "vc_ask", context: { text: "hi" } } } }); }),
    "unknown child": c1Mut((s) => { c1Find(s, "col0").children.push("ghost"); }),
    "duplicate id": c1Mut((s, c) => { c.push({ id: "text0", component: "Text", text: "again" }); }),
    "reused child": c1Mut((s) => { c1Find(s, "col0").children.push("text0"); }),
    "button label not Text": c1Mut((s) => { c1Find(s, "open0").child = "col0"; }),
    "extra component key": c1Mut((s) => { c1Find(s, "text0").onClick = "x"; }),
    "bad variant": c1Mut((s) => { c1Find(s, "text0").variant = "h1"; }),
    "no root": c1Mut((s) => { c1Find(s, "root").id = "top"; }),
    "surface id mismatch": c1Mut((s) => { s[1].updateComponents.surfaceId = "other"; }),
    "other catalog": c1Mut((s) => { s[0].createSurface.catalogId = "https://evil.example/catalog.json"; }),
    "other version": c1Mut((s) => { s[0].version = "v1.0"; }),
    "too many components": c1Mut((s, c) => { for (let i = 0; i < 48; i += 1) c.push({ id: "x" + i, component: "Text", text: "t" }); }),
    "empty surface id": c1Mut((s) => { s[0].createSurface.surfaceId = ""; s[1].updateComponents.surfaceId = ""; }),
    "extra createSurface key": c1Mut((s) => { s[0].createSurface.x = 1; }),
    "not an array": { version: "v0.9" },
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(W.normalizeReply({ state: "ok", message: "m", ui }).ui, null, name);
});

test("C1: a reply with cards shows a card with a title and an Open link (same site same tab, other site a new tab with no opener)", async () => {
  const ui = c1Surface("https://acme.example/search", [{ id: "o2", component: "Button", child: "l2", action: { event: { name: "vc_open", context: { url: "https://other.example/page" } } } }, { id: "l2", component: "Text", text: "Other" }]);
  ui[1].updateComponents.components[0].children.push("o2");
  const q = setup({}, { origin: "https://acme.example", fetch: async () => resp(200, { state: "ok", message: "Here is a tool.", claims: [], sources: [], ui }) });
  await sendText(q, "how do I find universities");
  const card = byClass(q.shadow, "uicard");
  assert.ok(card, "card drawn");
  assert.equal(byClass(card, "h5").textContent, "University Search");
  const links = q.shadow.findAll((n) => n.tagName === "A" && (" " + n.className + " ").indexOf(" uibtn ") >= 0);
  assert.equal(links.length, 2);
  assert.equal(links[0].href, "https://acme.example/search");
  assert.equal(links[0].target, undefined, "own site: same tab");
  assert.equal(links[0].textContent, "Open");
  assert.equal(links[1].target, "_blank");
  assert.equal(links[1].rel, "noopener noreferrer");
});

test("C1: no cards on a crisis or sign-in reply, even if the server sent some", async () => {
  for (const state of ["escalated", "sign_in_required"]) {
    const q = setup({}, { origin: "https://acme.example", fetch: async () => resp(200, { state, message: "m", claims: [], sources: [], ui: c1Surface() }) });
    await sendText(q, "hello");
    assert.equal(byClass(q.shadow, "uisurf"), null, state);
  }
});

test("C1: a vc_ask button sends its text as the next question and keeps a typed draft", async () => {
  const sent = [];
  const ui = c1Mut((s) => { c1Find(s, "open0").action.event = { name: "vc_ask", context: { text: "Which exam for Canada?" } }; });
  const q = setup({}, { fetch: async (url, init) => { sent.push(JSON.parse(init.body).text); return resp(200, { state: "ok", message: "ok", claims: [], sources: [], ui: sent.length === 1 ? ui : undefined }); } });
  await sendText(q, "first");
  const btn = q.shadow.find((n) => n.tagName === "BUTTON" && (" " + n.className + " ").indexOf(" uibtn ") >= 0);
  assert.ok(btn);
  q.input.value = "my draft";
  btn.fire("click");
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent, ["first", "Which exam for Canada?"]);
  assert.equal(q.input.value, "my draft");
});

// ---- 3 Dec (Umesh): pressing Open on a card loaded the site page and the chat came back closed and empty. A same-site Open now leaves one marker
// ("1", no text) in the tab's sessionStorage; the next page's chat box opens by itself, and a guest's turns are read back from the server by the tab's chat id.
const REOPEN_ID = 'Abcdefghij0123456789_-xy';
function openCardReply(url) { const ui = c1Surface(url); return resp(200, { state: "ok", message: "Here is a tool.", claims: [], sources: [], ui }); }
test("3 Dec reopen: a same-site Open leaves only the marker; a modified click or another site's link leaves nothing", async () => {
  const tab = tabSession(REOPEN_ID);
  const q = setup({}, { origin: "https://acme.example", sessionStorage: tab.storage, fetch: async () => openCardReply("https://acme.example/search") });
  q.h.open(); await sendText(q, "how do I find universities");
  const open = q.shadow.find((n) => n.tagName === "A" && (" " + n.className + " ").indexOf(" uibtn ") >= 0);
  open.fire("click", { ctrlKey: true });
  assert.equal(tab.store.has("vc-reopen"), false, "a new-tab click keeps this tab as it is");
  open.fire("click");
  assert.match(tab.store.get("vc-reopen"), /^\d+$/, "the time of the press, no text");
  assert.ok(Date.now() - Number(tab.store.get("vc-reopen")) < 5000);
  tab.store.delete("vc-reopen");
  open.fire("click", { defaultPrevented: true });
  assert.equal(tab.store.has("vc-reopen"), false, "a link the page handled itself leaves nothing");
  assert.equal(JSON.stringify([...tab.store.values()]).includes("universities"), false, "no text in sessionStorage");
  q.h.destroy();
  const tab2 = tabSession(REOPEN_ID);
  const o = setup({}, { origin: "https://acme.example", sessionStorage: tab2.storage, fetch: async () => openCardReply("https://other.example/page") });
  o.h.open(); await sendText(o, "how do I find universities");
  o.shadow.find((n) => n.tagName === "A" && (" " + n.className + " ").indexOf(" uibtn ") >= 0).fire("click");
  assert.equal(tab2.store.has("vc-reopen"), false, "another site opens in a new tab; nothing to reopen here");
  o.h.destroy();
});
test("T-077 guest composer follows rendered history but never a stale response", async () => {
  for (const late of [false, true]) {
    const tab = tabSession(REOPEN_ID);
    tab.store.set("vc-reopen", String(Date.now()));
    let release;
    const history = new Promise(resolve => { release = resolve; });
    const q = setup({}, {sessionStorage:tab.storage, fetch:async url => url.endsWith("/history") ? history : okReply("Fine")});
    await tick(20);
    if (late) await sendText(q, "Find universities");
    release(resp(200, {turns:[
      {q:"How?",a:"Fine",state:"ok",sources:[{id:"s",kind:"web",title:"Guide",url:"https://example.org/one"}]},
      {q:"खर्च कितना है?",a:"Answer",state:"ok",sources:[{id:"s",kind:"web",title:"Guide",url:"https://example.org/two"}]},
      {q:"१२३।",a:"Answer",state:"ok",sources:[{id:"s",kind:"web",title:"Guide",url:"https://example.org/three"}]},
      {q:"Ignored",a:"Skip",state:"escalated"},
      {q:"Invalid",a:null,state:"ok"}
    ]}));
    await tick(20);
    assert.equal(byClass(q.shadow,"send").textContent, late ? "Send" : "भेजें");
    assert.deepEqual(q.log.findAll(hasClass("src")).map(s=>s.children[0].textContent),late?[]:["Sources (1)","स्रोत (1)","स्रोत (1)"]);
    assert.equal(q.input.getAttribute("lang"), late ? "en" : "hi");
    q.h.destroy();
  }
});

test("3 Dec reopen: a guest's next page opens the chat with the same turns read back, no welcome card, and they are context for the next question", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  const calls = [];
  const q = setup({}, { origin: "https://acme.example", sessionStorage: tab.storage, fetch: async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/history")) return resp(200, { turns: [{ q: "Which universities in Germany?", a: "Use University Finder.", state: "ok" }] });
    return okReply("Next answer.");
  } });
  await tick(20);
  assert.equal(q.panel.hidden, false, "opened by itself");
  assert.equal(tab.store.has("vc-reopen"), false, "the marker is used once");
  assert.equal(calls[0].url, "https://vc.example.org/v1/public/chat/history");
  assert.deepEqual(JSON.parse(calls[0].init.body), { chatId: REOPEN_ID });
  assert.equal(calls[0].init.headers["X-VC-Key"], "vck_pub_acme_SECRETSECRETSECRET");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.credentials, "omit");
  assert.match(q.log.textContent, /Which universities in Germany\?/);
  assert.match(q.log.textContent, /Use University Finder\./);
  assert.equal(byClass(q.log, "welcome"), null);
  await sendText(q, "And the fees?");
  const turn = JSON.parse(calls.find((c) => c.url.endsWith("/turns")).init.body);
  assert.deepEqual(turn.context, [{ q: "Which universities in Germany?", a: "Use University Finder." }]);
  q.h.destroy();
});
test("3 Dec reopen: with nothing to read back the welcome shows; with no marker nothing opens and nothing is read", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  const q = setup({}, { sessionStorage: tab.storage, fetch: async (url) => (url.endsWith("/history") ? resp(200, { turns: [] }) : okReply("x")) });
  await tick(20);
  assert.equal(q.panel.hidden, false);
  assert.ok(byClass(q.log, "welcome"), "an empty read-back still greets");
  q.h.destroy();
  const calls = [];
  const n = setup({}, { sessionStorage: tabSession(REOPEN_ID).storage, fetch: async (url) => { calls.push(url); return okReply("x"); } });
  await tick(20);
  assert.equal(n.panel.hidden, true);
  assert.equal(calls.length, 0);
  n.h.destroy();
});
test("3 Dec reopen: a signed-in page opens the chat (its own thread loads as before) and never calls the guest read-back", async () => {
  const tab = tabSession(); tab.store.set("vc-reopen", String(Date.now()));
  const a = signedIn(tab); await a.q.h.ready; await tick(20);
  assert.equal(a.q.panel.hidden, false);
  assert.equal(a.f.calls.some((c) => c.url.endsWith("/history")), false);
  a.q.h.destroy();
});

test("3 Dec reopen (review B): an old or malformed marker opens nothing and is removed", async () => {
  for (const v of [String(Date.now() - 3 * 60 * 1000), "1x", "", String(Date.now() + 60 * 1000)]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", v);
    const calls = [];
    const q = setup({}, { sessionStorage: tab.storage, fetch: async (url) => { calls.push(url); return okReply("x"); } });
    await tick(20);
    assert.equal(q.panel.hidden, true, JSON.stringify(v));
    assert.equal(calls.length, 0, JSON.stringify(v));
    assert.equal(tab.store.has("vc-reopen"), false, JSON.stringify(v));
    q.h.destroy();
  }
});
test("3 Dec reopen (review B): after a crisis reply in the tab the chat reopens but is never read back", async () => {
  const tab = tabSession(REOPEN_ID);
  const q = setup({}, { sessionStorage: tab.storage, fetch: async () => resp(200, { state: "escalated", message: "", claims: [], sources: [] }) });
  q.h.open(); await sendText(q, "I feel hopeless");
  assert.equal(tab.store.get("vc-guest-crisis"), "1");
  assert.equal(JSON.stringify([...tab.store.values()]).includes("hopeless"), false, "no text in sessionStorage");
  q.h.destroy();
  tab.store.set("vc-reopen", String(Date.now()));
  const calls = [];
  const n = setup({}, { sessionStorage: tab.storage, fetch: async (url) => { calls.push(url); return resp(200, { turns: [{ q: "old", a: "old" }] }); } });
  await tick(20);
  assert.equal(n.panel.hidden, false, "still opens");
  assert.equal(calls.some((u) => u.endsWith("/history")), false, "nothing read back after a crisis");
  assert.ok(byClass(n.log, "welcome"));
  n.h.destroy();
});

test("3 Dec reopen (review A): a read-back that arrives after the visitor already asked is dropped", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  let release;
  const gate = new Promise((r) => { release = r; });
  const q = setup({}, { sessionStorage: tab.storage, fetch: async (url) => {
    if (url.endsWith("/history")) { await gate; return resp(200, { turns: [{ q: "Old question", a: "Old answer" }] }); }
    return okReply("New answer.");
  } });
  await tick(5);
  await sendText(q, "A new question");
  release(); await tick(20);
  assert.match(q.log.textContent, /A new question/);
  assert.doesNotMatch(q.log.textContent, /Old question/);
  q.h.destroy();
});

test("3 Dec reopen (vidyax retest): a restored answer is drawn as the live one (page button, not a raw path); a no-source note is not context", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  const calls = [];
  const q = setup({}, { origin: "https://acme.example", sessionStorage: tab.storage, fetch: async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/history")) return resp(200, { turns: [
      { q: "how do I take the career assessment", a: "Check the tools section.", state: "no_sourced_answer" },
      { q: "Is there a career quiz?", a: "Try the Career Discovery quiz (/discover) to explore.", state: "ok", sources: [{ title: "Career Discovery", url: "https://acme.example/discover" }] },
    ] });
    return okReply("x");
  } });
  await tick(20);
  assert.doesNotMatch(q.log.textContent, /\(\/discover\)/, "the path became a button");
  const btn = q.shadow.find((n) => n.tagName === "A" && (" " + n.className + " ").indexOf(" pagebtn ") >= 0);
  assert.ok(btn, "page button drawn");
  assert.equal(btn.href, "/discover");
  assert.ok(byClass(q.log, "note"), "the no-source reply is a note");
  await sendText(q, "How long does it take?");
  const turn = JSON.parse(calls.find((c) => c.url.endsWith("/turns")).init.body);
  assert.deepEqual(turn.context, [{ q: "Is there a career quiz?", a: "Try the Career Discovery quiz (/discover) to explore." }]);
  q.h.destroy();
});

test("3 Dec reopen (review B): a restored sign-in prompt or a turn with no state is never follow-up context; the newest no-source turn keeps its question", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  const calls = [];
  const q = setup({}, { origin: "https://acme.example", sessionStorage: tab.storage, fetch: async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/history")) return resp(200, { turns: [
      { q: "old with no state", a: "Some answer." },
      { q: "show my saved shortlist", a: "Please sign in.", state: "sign_in_required" },
    ] });
    return okReply("x");
  } });
  await tick(20);
  await sendText(q, "next question");
  const turn = JSON.parse(calls.find((c) => c.url.endsWith("/turns")).init.body);
  assert.ok(!turn.context || turn.context.length === 0, "no context from a stateless or sign-in turn");
  q.h.destroy();
});

// ---- 5 Dec 2026: the site's own search opens from the chat (hostAction) ------------------------------------------------
// Umesh, signed in on dev-new: "i want btech from germany" gave only text; the site's own search must open. A read-only search opens by
// itself (his answer of 5 Dec); only this page's own site and its /search path; never for a reply drawn from history.
const SITE = "https://dev-new.vidysea.com";
const DE_URL = SITE + "/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany";
const DE_ACT = { type: "open", url: DE_URL, label: "Bachelor engineering programmes in Germany" };
const actReply = (act, over) => resp(200, Object.assign({ state: "ok", message: "Germany has many public universities.", claims: [], sources: [], hostAction: act }, over || {}));
function sitePage(pathname, fields) {
  const loc = { origin: SITE, pathname, assigned: [], assign(u) { this.assigned.push(u); } };
  const hist = { pushed: [], pushState(s, t, u) { this.pushed.push(u); } };
  return { loc, hist, fields: fields || [] };
}
function siteSetup(page, fetchImpl, tab, cfg, observer) {
  const q = setup(cfg || {}, { fetch: fetchImpl, location: page.loc, history: page.hist, sessionStorage: tab && tab.storage, observer });
  q.doc.querySelectorAll = () => page.fields;
  return q;
}

const portalRoutes = [
  { origin: "https://preprodpathlynks.vidysea.com", path: "/career-quest/know-yourself", id: "tour-ky-psychometric", label: "Assessments", prompts: ["open my assessments", "mere assessments kholo", "मेरे असेसमेंट खोलो"] },
  { origin: SITE, path: "/student/journey-details?section=shortlisted", id: "shortlist-scope", label: "Shortlist", prompts: ["open my shortlist", "meri shortlist kholo", "मेरी शॉर्टलिस्ट खोलो", "Open my saved universities", "Open my saved programmes", "Open my shortlist on Vidysea"] },
];
function portalSetup(route, opts = {}) {
  const page = sitePage(opts.path || "/dashboard", opts.fields);
  page.loc.origin = opts.origin || route.origin;
  page.loc.search = opts.search || "";
  if (opts.throws) page.loc.assign = () => {throw new Error("blocked")};
  const act = {type:"open", url:opts.url || route.origin + route.path, label:"untrusted label"};
  const reply = () => actReply(act, opts.reply);
  const fetcher = opts.guest ? reply : authFetch(url => {
    if (url.endsWith("/turns")) return reply();
    if (opts.noThreads && url.endsWith("/threads")) return resp(200,{threads:[]});
    if (url.endsWith("/threads/owned-1")) return resp(200,{threadId:"owned-1",turns:[{role:"assistant",text:"Prior answer",hostAction:act}]});
  });
  const tab = opts.tab || tabSession();
  const q = siteSetup(page,fetcher,tab,opts.guest ? {} : AUTH_CFG());
  q.doc.getElementById = id => id === route.id && opts.node || null;
  return {q, page, tab, fetcher};
}
test("row 12: an answer about a student's papers opens Vidysea's Document Vault in the same tab; the page already open and any other address change nothing", async () => {
  const VAULT = { origin: SITE, path: "/student/journey-details?section=documents" };
  for (const text of ["open Document Vault", "where can I upload my transcript?", "mera marksheet kahan upload karu", "डॉक्यूमेंट वॉल्ट खोलो"]) {
    const w = portalSetup(VAULT, { path: "/student/journey-details", search: "?section=shortlisted" });
    await w.q.h.ready; w.q.h.open();
    await sendText(w.q, text);
    assert.deepEqual(w.page.loc.assigned, [VAULT.origin + VAULT.path], text);
    w.q.h.destroy();
  }
  for (const o of [{ search: "?section=documents", path: "/student/journey-details" }, { url: SITE + "/student/journey-details?section=documents&x=1" }, { url: "https://vidysea.com" + VAULT.path }]) {
    const w = portalSetup(VAULT, o);
    await w.q.h.ready; w.q.h.open();
    await sendText(w.q, "open Document Vault");
    assert.deepEqual(w.page.loc.assigned, [], JSON.stringify(o));
    w.q.h.destroy();
  }
});
// 30 Dec (w21, price): a guest who asks Vidysea's price gets the Packages page opened beside the chat with the reply; nothing opens for another address or from history.
test("w21 price: the Packages page opens for a guest with the price reply; another site's address or the page already open changes nothing", async () => {
  const PACK = { origin: SITE, path: "/packages", id: "none" };
  const reply = { message: "The Packages page is open beside the chat. Each package's price is shown there." };
  const w = portalSetup(PACK, { guest: true, path: "/", reply });
  await w.q.h.ready; w.q.h.open();
  await sendText(w.q, "is it free?");
  assert.deepEqual(w.page.loc.assigned, [SITE + "/packages"]);
  w.q.h.destroy();
  for (const o of [{ path: "/packages", reply }, { url: "https://vidysea.com/packages", reply }]) {
    const x = portalSetup(PACK, { guest: true, ...o });
    await x.q.h.ready; x.q.h.open();
    await sendText(x.q, "is it free?");
    assert.deepEqual(x.page.loc.assigned, [], JSON.stringify(o));
    x.q.h.destroy();
  }
});
// T-055.6: browser evidence is transient. A report icon alone is never a completion.
const checkQuestion = "Which assessments have I completed, and how should I use my learning style to study biology?";
const checkMessage = "I can't verify the names of your completed assessments yet.\nI can't verify your learning-style result yet.\nWhile you check, try a generic exercise.";
function assessmentWorld(o={}) {
  const page=sitePage(o.path || portalRoutes[0].path);
  page.loc.origin=o.origin || portalRoutes[0].origin;
  const tab=tabSession();
  const check=o.check || {names:true,learning:true,biology:true};
  const answer={state:"ok",message:(o.summary||"")+checkMessage,assessmentCheck:check};
  const fetcher=authFetch((url,init)=>{
    if(url.endsWith("/turns") && o.nextReply) return o.nextReply;
    if(url.endsWith("/turns"))return resp(200,answer);
    if(o.reject && url.endsWith("/profile")) return {ok:false,status:o.reject,json:async()=>{throw Error("not JSON")}};
    if(o.switched && url.endsWith("/threads")) return resp(200,{threads:[{threadId:"next-student"}]});
    if(o.foreign && url.endsWith("/threads")) return resp(200,{threads:[{threadId:"owned-1",readOnlySite:"Vidysea"}]});
    if(url.endsWith("/threads/owned-1"))return resp(200,{threadId:"owned-1",turns:o.restoreTurns||[{role:"assistant",text:checkMessage,assessmentCheck:check}]});
  });
  const q=siteSetup(page,fetcher,tab,AUTH_CFG(),o.observer);
  const visible={getClientRects:()=>[{height:18,width:45}],isConnected:true};
  const rows=(o.rows||["Learning Style","Personality","Multiple Intelligence"]).map((name,i)=>{
    const row={...visible,tagName:"BUTTON",disabled:true,children:[""+(i+1),name,o.pending?"Pending":"Done"].map(textContent=>({tagName:"SPAN",textContent,...visible}))};
    const control={...visible,click(){world.clicked++;world.open=true;},previousElementSibling:row};
    return {name,row,control};
  });
  const world={q,tab,fetcher,clicked:0,open:o.open,rows};
  const box={...visible, querySelectorAll:selector=>rows.filter(r=>selector.includes('"View '+r.name+' report"')).map(r=>r.control)};
  const headings=(o.modes||["Visual"]).map(style=>({...visible,textContent:"🔹 "+style+" :",closest:s=>s===".report-container"&&!o.outside}));
  const frame={...visible,contentDocument:{location:{origin:o.frameOrigin||page.loc.origin,pathname:"/view-this-assessment-report"},
    querySelectorAll(s){return s==="main h2"?[{...visible,textContent:"Your Learning Style Report"},...headings]:[];}}};
  q.doc.getElementById=id=>id==="tour-ky-psychometric"?box:null;
  q.doc.querySelectorAll=s=>s.includes("iframe")&&world.open?[frame]:[];
  return world;
}
test("T055.6 mixed question reads three Done labels and the actual preferred summary without trusting legend text",async()=>{
  const {q,tab,fetcher}=assessmentWorld({open:true});
  await q.h.ready;q.h.open();
  assert.doesNotMatch(q.log.textContent,/Personality/);
  await sendText(q,checkQuestion);
  assert.match(q.log.textContent,/Learning Style, Personality and Multiple Intelligence/);
  assert.match(q.log.textContent,/Visual.*heart/);
  assert.doesNotMatch(JSON.stringify(fetcher.calls)+JSON.stringify([...tab.store]),/Personality|Visual/);
  q.close.fire("click");
  assert.doesNotMatch(q.log.textContent,/Personality|Visual/);
  q.h.destroy();
});
test("T055.6 no report is opened by a model or a retry, a student can request the native result",async()=>{
  const w=assessmentWorld(),q=w.q;
  await q.h.ready;q.h.open(); await sendText(q,checkQuestion);
  assert.equal(w.clicked,0);
  const control=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Check my Learning Style report");
  assert.ok(control);assert.match(q.log.textContent,/Marked Done in Know Yourself/);
  control.fire("click");
  assert.equal(w.clicked,1);assert.match(q.log.textContent,/Visual.*heart/);
  q.h.destroy();
});
const checkStyleCommand="Check my Learning Style report and tell me how I should use it to study biology.";
const categoryQ="What are my top 10 career categories?";
const subjectQ="Mujhe subject selection karna hai.";
function subjectWorld(here, marker, question=subjectQ, opts={}) {
  const route=portalRoutes[0], page=sitePage(here?"/career-quest/career-selection":"/dashboard"), tab=tabSession();
  page.loc.origin=route.origin;
  if(marker)tab.store.set("vc-reopen",marker);
  const action={type:"open",url:route.origin+"/subject-selection",label:"Subject Selection"};
  const fetcher=authFetch(url=>{
    if(opts.deny && url.endsWith("/profile"))return resp(401,{});
    if(url.endsWith("/turns"))return opts.delay || actReply(action);
    if(url.endsWith("/threads/owned-1"))return resp(200,{threadId:"owned-1",turns:[
      {role:"user",text:question},{role:"assistant",text:"Subject Selection is in your PathLynks account."}
    ]});
  });
  const q=siteSetup(page,fetcher,tab,AUTH_CFG());
  const w={q,page,tab,clicked:0};
  const visible={isConnected:true,getClientRects:()=>[{width:34,height:18}]};
  const step={...visible,textContent:"Subject Selection",getAttribute:()=>w.clicked?"step":null,click(){w.clicked++;this.disabled=true;}};
  const career={...visible,textContent:"Career Selection",getAttribute:()=>w.clicked?null:"step"};
  q.doc.querySelectorAll=s=>s.includes("Selection navigation")?[career,step]:
    s==="main h2"&&w.clicked?[{...visible,textContent:"Select Your Subjects"}]:
    s==="main p"&&w.clicked?[{...visible,textContent:"No subjects found"}]:[];
  return w;
}
test("T055.8 a fresh signed subject request opens the tab on arrival and checks the actual panel",async()=>{
  const w=subjectWorld(false);
  await w.q.h.ready;w.q.h.open();
  await sendText(w.q,subjectQ);
  const marker=w.tab.store.get("vc-reopen");
  assert.deepEqual(w.page.loc.assigned,[portalRoutes[0].origin+"/career-quest/career-selection"]);
  assert.match(marker,/^\d+u$/);
  w.q.h.destroy();
  for (const [token,question,n] of [[marker,subjectQ,1],[marker,"Hi",0],[String(Date.now()-65000)+"u",subjectQ,0],[null,subjectQ,0]]) {
    const x=subjectWorld(true,token,question);
    try {
      await x.q.h.ready;
      assert.equal(x.clicked,n);
      if(n)assert.match(x.q.log.textContent,/Is board ke liye koi subjects listed nahi hain/);
      assert.equal(x.tab.store.has("vc-reopen"),false);
    } finally {x.q.h.destroy();}
  }
});
// 25 Dec: the live PathLynks page has no tabs any more, only a card with an "Add subjects" button that opens the form on the same page.
function addSubjectsWorld(opts={}) {
  const w=subjectWorld(true,undefined,subjectQ,opts.reply?{delay:actReply({type:"open",url:portalRoutes[0].origin+"/subject-selection",label:"Subject Selection"},{message:opts.reply})}:{});
  const visible={isConnected:true,getClientRects:()=>[{width:34,height:18}]};
  const add={...visible,textContent:"Add subjects",click(){w.clicked++;}};
  const popup={...visible,textContent:"Why Career Selection is Important?"};
  const form={...visible,textContent:"Add Your Board & Subjects"};
  w.q.doc.querySelectorAll=s=>s==="main button"?Array.from({length:opts.count??1},()=>add):
    s==="main h2"?((w.clicked||opts.already)&&!opts.dead?[form]:[]):
    s==="h2"?[...(opts.popup?[popup]:[]),...(w.clicked?[form]:[])]:
    s==="input, textarea, [contenteditable]"&&opts.typed?[{tagName:"INPUT",type:"text",value:"my notes"}]:[];
  return w;
}
test("25 Dec: Subject Selection opens the page's own Add subjects form and says when the site's message covers it",async()=>{
  for (const [opts,n,said] of [[{},1,/The form is open on the page\./],[{popup:true},1,/Press Got it on the page to start\./],
    [{already:true},0,/The form is open on the page\./],[{typed:true},0,null],[{count:2},0,null],[{dead:true},1,null]]) {
    const w=addSubjectsWorld(opts);
    await w.q.h.ready;w.q.h.open();
    try {
      await sendText(w.q,"Open Subject Selection.");
      assert.equal(w.clicked,n,JSON.stringify(opts));
      if(said)assert.match(w.q.log.textContent,said);else assert.doesNotMatch(w.q.log.textContent,/form is open|Press Got it/);
    } finally {w.q.h.destroy();}
  }
});
// 26 Dec: the note follows the language of the ask, never repeats the reply, and keeps "Subject Selection" / "Got it" in English.
test("26 Dec: the Subject Selection note is in the language of the ask",async()=>{
  const form="\u092a\u0947\u091c \u092a\u0930 \u092b\u093c\u0949\u0930\u094d\u092e \u0916\u0941\u0932 \u0917\u092f\u093e \u0939\u0948\u0964";
  const cover="\u0936\u0941\u0930\u0942 \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u092a\u0947\u091c \u092a\u0930 Got it \u0926\u092c\u093e\u0907\u090f\u0964";
  for (const [ask,opts,said] of [["Mujhe subject selection karna hai.",{},"Page par form khul gaya hai."],
    ["Mujhe subject selection karna hai.",{popup:true},"Shuru karne ke liye page par Got it dabaiye."],
    ["\u092e\u0941\u091d\u0947 \u0935\u093f\u0937\u092f \u091a\u092f\u0928 \u0915\u0930\u0928\u093e \u0939\u0948",{},form],
    ["\u092e\u0941\u091d\u0947 \u0935\u093f\u0937\u092f \u091a\u092f\u0928 \u0915\u0930\u0928\u093e \u0939\u0948",{popup:true},cover]]) {
    const w=addSubjectsWorld(opts);
    await w.q.h.ready;w.q.h.open();
    try {
      await sendText(w.q,ask);
      assert.equal(w.clicked,1,ask);
      assert.ok(w.q.log.textContent.includes(said),ask);
      assert.doesNotMatch(w.q.log.textContent,/The form is open|Press Got it on|Subject Selection is open/);
    } finally {w.q.h.destroy();}
  }
});
test("26 Dec: while the site's message covers the form the note follows the student closing it, and stops after the bound",async()=>{
  const realSet=global.setTimeout,slow=[];
  global.setTimeout=(fn,ms,...rest)=>{if(ms===1000){slow.push(fn);return {unref(){}};}return realSet(fn,ms,...rest);};
  try {
    for (const closes of [true,false]) {
      slow.length=0;
      const opts={popup:true},w=addSubjectsWorld(opts);
      await w.q.h.ready;w.q.h.open();
      try {
        await sendText(w.q,"Mujhe subject selection karna hai.");
        assert.match(w.q.log.textContent,/page par Got it dabaiye/);
        assert.equal(slow.length,1);
        if (closes) {
          opts.popup=false;slow.shift()();
          assert.match(w.q.log.textContent,/Page par form khul gaya hai\./);
          assert.doesNotMatch(w.q.log.textContent,/Got it dabaiye/);
          assert.equal(slow.length,0);
        } else {
          let runs=0;
          while (slow.length) {slow.shift()();runs++;assert.ok(runs<=60,"bounded");}
          assert.equal(runs,60);
          assert.match(w.q.log.textContent,/page par Got it dabaiye/);
        }
        assert.equal(w.clicked,1,"never clicks the site's Got it or Add subjects again");
      } finally {w.q.h.destroy();}
    }
    // teardown: a pending slow check does nothing after destroy
    const opts={popup:true},w=addSubjectsWorld(opts);
    await w.q.h.ready;w.q.h.open();
    slow.length=0;
    await sendText(w.q,"Mujhe subject selection karna hai.");
    w.q.h.destroy();opts.popup=false;
    while (slow.length) slow.shift()();
    assert.doesNotMatch(w.q.log.textContent,/Page par form khul gaya hai\./);
  } finally {global.setTimeout=realSet;}
});
test("T055.8 a stale or unauthorised action cannot navigate even after the chat reopens",async()=>{
  const x=subjectWorld(true,Date.now()+"u",subjectQ,{deny:true});
  try {await x.q.h.ready;assert.equal(x.clicked,0);} finally {x.q.h.destroy();}
  for(const here of [false,true]){
    let release;
    const w=subjectWorld(here,null,subjectQ,{delay:new Promise(resolve=>{release=resolve;})});
    try {
      await w.q.h.ready;w.q.h.open();
      await sendText(w.q,subjectQ);
      w.q.close.fire("click");w.q.h.open();
      release(actReply({type:"open",url:portalRoutes[0].origin+"/subject-selection",label:"Subject Selection"}));
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(w.clicked,0);assert.deepEqual(w.page.loc.assigned,[]);
    } finally {w.q.h.destroy();}
  }
});
test("24 Dec: other ways to ask for Subject Selection open the same tab; a refusal or a question does not",async()=>{
  for (const [text,n] of [["help me with subject selection",1],["I want to do subject selection",1],["mujhe apne subjects choose karne hain",1],["मुझे अपने विषय चुनने हैं",1],["mujhe streams choose karne hain",1],["मुझे अपने सब्जेक्ट सेलेक्ट करने हैं",1],
    ["subject selection karwa do",1],["I need to pick my subjects",1],["I don't want to do subject selection",0],["what is subject selection?",0],["mujhe subjects choose nahi karne hain",0]]) {
    const w=subjectWorld(true);
    await w.q.h.ready;w.q.h.open();
    try { await sendText(w.q,text); assert.equal(w.clicked,n,text); } finally {w.q.h.destroy();}
  }
});
test("T055.8 a typed command inside Career Selection uses the subject tab without a page reload",async()=>{
  const w=subjectWorld(true);
  await w.q.h.ready;w.q.h.open();
  try {
    await sendText(w.q,"Open Subject Selection.");
    assert.equal(w.clicked,1);assert.deepEqual(w.page.loc.assigned,[]);
    assert.match(w.q.log.textContent,/No subjects are listed for this board\. Check with your school admin\./);
    assert.doesNotMatch(w.q.log.textContent,/Checking Subject Selection|Subject Selection is open\./);
  } finally {w.q.h.destroy();}
});
const peopleQ="Show my People Like Me matches";
function matchWorld(kind,opts={}) {
  const fallback=kind==="people"?"I can’t verify your People Like Me matches yet.":"I can’t verify a ranked list of your career categories yet.";
  opts.nextReply=resp(200,{state:"ok",message:fallback+"\n\nKnow Yourself: Check your assessments and open each completed report.",matchCheck:kind});
  const w=assessmentWorld(opts),doc=w.q.doc,find=doc.getElementById;
  const visible={getClientRects:()=>[{height:18,width:45}],isConnected:true};
  const main={};
  const panel=find("tour-ky-psychometric"); panel.closest=s=>s==="main"?main:null;
  const categories=["Sales and Marketing","Technology and IT","Education and Training"].map((label,i)=>({
    ...visible,innerText:label.toUpperCase()+"\nClick to view overview",getAttribute:()=>"Explore "+label+" careers",
    style:[{left:"1%"},{left:"50%"},{right:"1%"}][i]
  }));
  const mirrors={...visible,closest:s=>s==="main"?main:null,querySelectorAll:()=>categories};
  const open={...visible,closest:s=>s==="main"?main:null,click(){w.clicked++;w.shown=true;}};
  const rows=["Person Alpha","Person Beta","Person Gamma"].map((name,i)=>({
    ...visible,getAttribute:()=>name+", High match. Shares "+(i===0?2:3)+" of 4 key traits. Open details",
    innerText:name+"\nRole\nHigh match\nCuriosity\nCaring\nArt & design"
  }));
  const drawer={...visible,querySelectorAll:()=>rows};
  doc.getElementById=id=>id==="tour-ky-mirrors"?mirrors:find(id);
  doc.querySelectorAll=s=>s.includes("ky-plm-title")?(w.shown?[drawer]:[]):s.includes("See people who share your traits")?[open]:[];
  return Object.assign(w,{categories,rows,open,mirrors});
}
function shortlistPanel(opts={}) {
  const page=sitePage("/student/journey-details");
  page.loc.origin=opts.origin || SITE;
  page.loc.search="?section=shortlisted";
  const tab=tabSession(), msg="I can't read your Vidysea records from the chat yet. You can see them here:\nShortlisted: Your saved programmes, with counsellor verification and priority. "+SITE+portalRoutes[1].path;
  const fetcher=authFetch(url=>{
    if(url.endsWith("/turns"))return resp(200,opts.reply?.liveTable?opts.reply:{state:"ok",message:msg,shortlistCheck:"visible",...opts.reply});
    if(opts.threads && url.endsWith("/threads"))return resp(200,{threads:opts.threads});
    if(opts.gone && url.endsWith("/profile"))return resp(opts.gone,opts.gone===403?{error:"consent_required"}:{});
    if(url.endsWith("/profile") && opts.profile)return resp(200,{memory:{items:opts.profile()}});
    if(opts.reject && url.endsWith("/profile"))return resp(403,{});
    if(opts.switched && url.endsWith("/threads"))return resp(200,{threads:[{threadId:"another"}]});
    if(url.endsWith("/threads/owned-1"))return resp(200,{threadId:"owned-1",turns:opts.restoreTurns||[{role:"assistant",text:msg,shortlistCheck:"visible"}]});
  });
  const q=siteSetup(page,fetcher,tab,AUTH_CFG(),opts.observer);
  const node=(textContent,tagName)=>({textContent,tagName,isConnected:true,getClientRects:()=>[{height:20,width:40}]});
  const university=node(opts.school||"Sample University","P");
  const programme=node("BSc Social Science","H6");
  programme.nextElementSibling=university;
  const card={...node("","DIV"),querySelectorAll:s=>s==="h6.font16r"?[programme]:[]};
  const grid={...node("","DIV"),classList:{contains:c=>c==="comm-grid"},querySelectorAll:s=>s===".comm-box.line"?[card]:[]};
  const heading=node((opts.title||"Your Shortlist")+" ("+(opts.count||1)+")","H3");
  heading.nextElementSibling=node("Programmes you added yourself.","P");
  heading.parentElement={parentElement:{nextElementSibling:grid}};
  const box={...node("","DIV"),querySelectorAll:s=>s==="h3"?[heading]:[]};
  q.doc.getElementById=id=>id==="shortlist-scope"?box:null;
  q.doc.querySelectorAll=s=>s==="#shortlist-scope"?[box]:[];
  return {q,tab,fetcher,university,grid};
}
const resumeTurns=(text,answer)=>[{role:"user",text},{role:"assistant",text:answer}];
const shortlistRestore=resumeTurns("Which university have I shortlisted?","I can't read your Vidysea records from the chat yet. You can see them here:\nShortlisted: Your saved programmes, with counsellor verification and priority. "+SITE+portalRoutes[1].path);
const refreshBtn=q=>q.log.find(n=>n.tagName==="BUTTON"&&/^Check my /.test(n.textContent));
test("T055.10 restore offers a fresh, explicit record read on the destination, with no replay on load",async()=>{
  for(const kind of ["shortlist","categories","assessments"]){
    const w=kind==="shortlist"?shortlistPanel({restoreTurns:shortlistRestore}):kind==="categories"?
      matchWorld("categories",{restoreTurns:resumeTurns(categoryQ,"I can’t verify a ranked list of your career categories yet.")}):
      assessmentWorld({restoreTurns:resumeTurns("Which assessments have I completed? Name them.",checkMessage)});
    const {q,fetcher}=w, count=()=>fetcher.calls.filter(c=>c.url.endsWith("/turns")).length;
    await q.h.ready;q.h.open();
    try{
      assert.equal(count(),0);assert.doesNotMatch(q.log.textContent,/Sample University|Technology and IT|Multiple Intelligence/);
      const control=refreshBtn(q);assert.ok(control,kind);
      control.fire("click");control.fire("click");await tick(40);
      assert.equal(count(),1,kind);
      assert.match(q.log.textContent,kind==="shortlist"?/Sample University/:kind==="categories"?/Technology and IT/:/Multiple Intelligence/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Sample University|Technology and IT|Multiple Intelligence/);
      q.close.fire("click");assert.doesNotMatch(q.log.textContent,/Sample University|Technology and IT|Multiple Intelligence/);
    }finally{q.h.destroy();}
  }
});
test("T055.10 restore rechecks the account after the POST, before showing signed or visible assessment titles",async()=>{
  for (const mode of ["visible","signed","legacy","partial","owner","ownerPartial"]) {
    let resolve;
    const opts={open:true,restoreTurns:resumeTurns("Which assessments have I completed? Name them.",checkMessage),
      nextReply:new Promise(done=>{resolve=done;})};
    const {q,fetcher}=assessmentWorld(opts);
    await q.h.ready;q.h.open();
    try{
      refreshBtn(q).fire("click");await tick(25);
      assert.ok(fetcher.calls.some(c=>c.url.endsWith("/turns")));
      opts.switched=!mode.startsWith("owner");
      const partial=mode==="partial"||mode==="ownerPartial", visible=mode==="visible";
      resolve(resp(200,{state:"ok",message:visible?checkMessage:"Your PathLynks assessments:\n- SignedTest"+(partial?"\nI can't verify the names of your completed assessments yet.":""),
        ...(visible||partial?{assessmentCheck:{names:true,learning:false,biology:false}}:{}),
        ...(!visible&&mode!=="legacy"?{liveRecord:"assessment"}:{})}));
      await tick(35);
      if (opts.switched) assert.doesNotMatch(q.log.textContent,/Personality|SignedTest/,mode);
      else {
        assert.match(q.log.textContent,/SignedTest/);
        if(partial)assert.match(q.log.textContent,/Personality/);
      }
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Personality|SignedTest/);
      q.close.fire("click");assert.doesNotMatch(q.log.textContent,/Personality|SignedTest/);
    } finally {q.h.destroy();}
  }
});
test("T055.10 restore remains usable after closing and reopening the same owned conversation",async()=>{
  const {q,fetcher}=shortlistPanel({restoreTurns:shortlistRestore});
  await q.h.ready;q.h.open();q.close.fire("click");q.h.open();
  try{
    refreshBtn(q).fire("click");await tick(35);
    assert.equal(fetcher.calls.filter(c=>c.url.endsWith("/turns")).length,1);
    assert.match(q.log.textContent,/Sample University/);
  }finally{q.h.destroy();}
});
test("T055.10 restore ignores foreign requests and stale chats, and preserves drafts",async()=>{
  for(const mode of ["draft","switched","closed","changed","other","wrong","rejected"]){
    const opts={restoreTurns:mode==="other"?resumeTurns("Show Alex's shortlist",shortlistRestore[1].text):shortlistRestore,
      origin:mode==="wrong"?"https://unrelated.example":SITE};
    const {q,fetcher}=shortlistPanel(opts);
    await q.h.ready;q.h.open();
    try{
      const btn=refreshBtn(q);
      if(mode==="wrong"||mode==="other") {assert.equal(btn,null);continue;}
      assert.ok(btn);
      if(mode==="draft")q.input.value="my unsent question";
      if(mode==="closed")q.close.fire("click");
      if(mode==="switched")opts.switched=true;
      if(mode==="rejected")opts.reject=true;
      if(mode==="changed")await q.h.selectThread("owned-1");
      btn.fire("click");await tick(35);
      assert.equal(fetcher.calls.filter(c=>c.url.endsWith("/turns")).length,0,mode);
      if(mode==="draft")assert.equal(q.input.value,"my unsent question");
    }finally{q.h.destroy();}
  }
});
test("T055.9 visible own shortlist answers without copying results to chat history or storage",async()=>{
  for(const question of ["Which university have I shortlisted?","Show my shortlisted programmes.","Compare my shortlist.","Maine kaunsi university shortlist ki hai?","Maine Vidysea pe kaun se colleges shortlist kiye hain?", "मैंने कौन से कॉलेज शॉर्टलिस्ट किए हैं?", "Which universities?", "Kaunsi university?"]) {
    const {q,tab,fetcher}=shortlistPanel();
    await q.h.ready;q.h.open();
    try {
      assert.doesNotMatch(q.log.textContent,/Sample University/);
      await sendText(q,question);
      assert.match(q.log.textContent,/Sample University/);
      assert.match(q.log.textContent,/BSc Social Science/);
      assert.ok(q.log.find(n=>n.tagName==="TABLE"));
      assert.doesNotMatch(JSON.stringify([q.h.history(),fetcher.calls,[...tab.store]]),/Sample University|BSc Social Science/);
      q.close.fire("click");assert.doesNotMatch(q.log.textContent,/Sample University/);
    } finally {q.h.destroy();}
  }
});
test("T055.9 visible shortlist refuses stale, incomplete, wrong-site or third-party inputs",async()=>{
  for(const opts of [{reject:true},{switched:true},{origin:"https://unrelated.example"},{title:"Counsellor Picks"},{count:2},{hidden:true},{reply:{shortlistCheck:null}},{reply:{matchCheck:"people"}},{reply:{state:"no_sourced_answer"}},{school:"<img src=x>"},{text:"Show Priya's shortlist"},{text:"Remove my shortlist"}]) {
    const {q,university}=shortlistPanel(opts);university.hidden=!!opts.hidden;
    await q.h.ready;q.h.open();
    try {
      await sendText(q,opts.text||"Which university have I shortlisted?");
      assert.doesNotMatch(q.log.textContent,/Sample University|BSc Social Science|<img/,JSON.stringify(opts));
    } finally {q.h.destroy();}
  }
});
test("T055.9 visible grid mutation invalidates pending and displayed results even if its count is unchanged",async()=>{
  for(const pending of [true,false]){
    let change;
    const {q,university,grid}=shortlistPanel({observer:class {
      constructor(fn){ this.fn=fn; }
      observe(node,opts){if(opts.characterData) change=this.fn;}
      disconnect(){}
    }});
    grid.contains=n=>n===university;
    await q.h.ready;q.h.open();q.h.host.isConnected=true;
    try{
      const request=sendText(q,"Which university have I shortlisted?");
      if(!pending){await request;assert.match(q.log.textContent,/Sample University/);}
      university.textContent="Replaced University";
      if(change)change([{target:university,type:"characterData"}]);
      await request;
      assert.doesNotMatch(q.log.textContent,/Sample University|Replaced University/);
    }finally{q.h.destroy();}
  }
});
test("T055.9 visible live records require refreshed ownership before display, and are never retained in history",async()=>{
  for (const switched of [true,false]) for(const msg of ["Your shortlisted programmes on Vidysea:\n- Sample at PrivateUniversity","Your next activity is PrivateUniversity","Vidysea shortlisted programmes\nPrivateUniversity"]) {
    const {q}=shortlistPanel({switched,reply:{shortlistCheck:undefined,message:msg}});
    await q.h.ready;q.h.open();
    try {
      await sendText(q,"Which university have I shortlisted?");
      if(switched)assert.doesNotMatch(q.log.textContent,/PrivateUniversity/);
      else assert.match(q.log.textContent,/PrivateUniversity/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/PrivateUniversity/);
      q.close.fire("click");assert.doesNotMatch(q.log.textContent,/PrivateUniversity/);
    }finally{q.h.destroy();}
  }
});
test("T055.9 visible signed record retires when the portal changes the displayed list or removes the profile field",async()=>{
  for(const mode of ["list","profile"]){
    let change,reads=0,release=false;
    const {q,grid}=shortlistPanel({
      observer:class{constructor(fn){this.fn=fn;}observe(node,o){if(o.characterData)change=this.fn;}disconnect(){}},
      reply:{liveRecord:"shortlist",shortlistCheck:undefined,message:"Your shortlisted programmes on Vidysea:\n- Algebra at PrivateUniversity"},
      profile:()=>{reads++;return release ? [] : [{key:"shortlist",value:"Algebra",readOnly:true}];}
    });
    q.h.host.isConnected=true;
    await q.h.ready;q.h.open();
    try {
      await sendText(q,"Which university have I shortlisted?");
      assert.match(q.log.textContent,/PrivateUniversity/);
      if(mode==="list")change([{target:grid,type:"childList"}]);
      else {
        release=true;
        await sendText(q,"Which university have I shortlisted?");
        assert.ok(reads>2);
      }
      assert.doesNotMatch(q.log.textContent,/PrivateUniversity/);
    }finally{q.h.destroy();}
  }
});
test("T055.9 structured category and people tables use the verified rows and clear on close",async()=>{
  for(const kind of ["categories","people"]){
    const {q}=matchWorld(kind);
    await q.h.ready;q.h.open();
    try {
      await sendText(q,kind==="people"?peopleQ:categoryQ);
      const table=q.log.find(n=>n.tagName==="TABLE");
      assert.ok(table);assert.equal(table.findAll(n=>n.tagName==="TR").length,4);
      assert.ok(table.find(n=>n.tagName==="TH"&&n.getAttribute("scope")==="col"));
      q.close.fire("click");assert.equal(q.log.find(n=>n.tagName==="TABLE"),null);
    } finally {q.h.destroy();}
  }
});
test("T055.8 uses the actual centre-first category positions, no fabricated scores, keeps results on an unsourced answer",async()=>{
  const opts={}, {q,fetcher,tab}=matchWorld("categories",opts);
  await q.h.ready;q.h.open();
  try {
    await sendText(q,categoryQ);
    assert.match(q.log.textContent,/Technology and IT[\s\S]*Sales and Marketing[\s\S]*Education and Training/);
    assert.doesNotMatch(q.log.textContent,/\d+%|Check your assessments/);
    opts.nextReply=resp(200,{state:"no_sourced_answer",answerBasis:"model_knowledge",message:"Here is a plan."});
    await sendText(q,"Give me a study plan.");
    assert.match(q.log.textContent,/Technology and IT/);
    assert.doesNotMatch(JSON.stringify([q.h.history(),fetcher.calls,[...tab.store]]),/Technology and IT/);
    q.close.fire("click");assert.doesNotMatch(q.log.textContent,/Technology and IT/);
  } finally { q.h.destroy(); }
});
test("T055.8 no guessed career labels from missing, ambiguous, malformed or unrelated panels",async()=>{
  for(const change of ["removed","duplicate","invalid","mismatch","other","empty"]) {
    const {q,categories,mirrors}=matchWorld("categories");
    if(change==="removed")categories.pop();
    if(change==="duplicate")categories[0].style.left="50%";
    if(change==="invalid")categories[1].getAttribute=()=>"Explore <img> careers";
    if(change==="mismatch")categories[1].innerText="Technology and ITALY";
    if(change==="other")mirrors.closest=()=>({});
    if(change==="empty")mirrors.hidden=true;
    await q.h.ready;q.h.open();
    try { await sendText(q,categoryQ);assert.doesNotMatch(q.log.textContent,/Technology and IT|<img>|Sales and Marketing/,change); }
    finally {q.h.destroy();}
  }
});
test("T055.8 matches come from the opened list and explain only the shared traits",async()=>{
  const w=matchWorld("people"),{q}=w;
  await q.h.ready;q.h.open();
  try {
    await sendText(q,peopleQ);
    assert.equal(w.clicked,1);
    assert.match(q.log.textContent,/Person Alpha.*2 of 4.*Curiosity.*Caring/);
    assert.doesNotMatch(q.log.textContent.split("Person Beta")[0],/Art & design/);
    assert.match(q.log.textContent,/Person Gamma/);
    assert.doesNotMatch(JSON.stringify([q.h.history(),w.fetcher.calls,[...w.tab.store]]),/Person Alpha/);
    q.close.fire("click");assert.doesNotMatch(q.log.textContent,/Person Alpha/);
  } finally {q.h.destroy();}
});
test("T055.8 no autonomous People Like Me action on a question, wrong owner or sign-out",async()=>{
  for (const opts of [{question:"Who are my top People Like Me matches and why?"},{question:"Show Riya's People Like Me matches"},{switched:true},{reject:403},{path:"/dashboard"}]) {
    const w=matchWorld("people",opts),{q}=w;
    await q.h.ready;q.h.open();
    try { await sendText(q,opts.question||peopleQ); assert.equal(w.clicked,0);assert.doesNotMatch(q.log.textContent,/Person Alpha/); }
    finally {q.h.destroy();}
  }
});
test("T055.8 career rows and manual People checks revalidate ownership",async()=>{
  for (const kind of ["categories","people"]) {
    const opts={},w=matchWorld(kind,opts),{q}=w;
    await q.h.ready;q.h.open();
    try {
      if(kind==="categories")opts.switched=true;
      await sendText(q,kind==="categories"?categoryQ:"Who are my top People Like Me matches and why?");
      if(kind==="people") {
        const b=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent===peopleQ);
        assert.ok(b);opts.switched=true;b.fire("click");
        await new Promise(resolve=>setImmediate(resolve));
      }
      assert.equal(w.clicked,0);assert.doesNotMatch(q.log.textContent,/Technology and IT|Person Alpha/);
    } finally {q.h.destroy();}
  }
});
test("T055.8 mixed flags or conflicting instructions never grant a personal read",async()=>{
  for(const [kind,text,mixed] of [
    ["categories","Show Riya's top 10 career categories",false],
    ["people","Don't show my People Like Me results",false],
    ["people",peopleQ,true]
  ]) {
    const opts={},w=matchWorld(kind,opts),{q}=w;
    await q.h.ready;q.h.open();
    try {
      if (mixed) opts.nextReply=resp(200,{...await opts.nextReply.json(),assessmentCheck:false});
      await sendText(q,text);
      assert.equal(w.clicked,0);
      assert.ok(!q.log.find(n=>n.tagName==="BUTTON"&&n.textContent===peopleQ));
      assert.doesNotMatch(q.log.textContent,/Person Alpha|Technology and IT/);
    } finally {q.h.destroy();}
  }
});
test("T055.8 detailed own questions keep their real subjects and flag a partial list",async()=>{
  const w=matchWorld("categories"),p=matchWorld("people");
  try {
    for(const x of [w,p]) {await x.q.h.ready;x.q.h.open();}
    await sendText(w.q,"What are my top 10 career categories based on my PathLynks assessment results? List them in order with my fit scores.");
    assert.match(w.q.log.textContent,/Technology and IT[\s\S]+Only three[\s\S]+Fit scores aren't shown/);
    await sendText(p.q,"Who are my top three matches in People Like Me on PathLynks, and why do they match me? Use the traits from my results.");
    assert.equal(p.clicked,0);
    p.q.log.find(n=>n.tagName==="BUTTON"&&n.textContent===peopleQ).fire("click");
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(p.clicked,1);assert.match(p.q.log.textContent,/Person Alpha.*Curiosity/);
  } finally {w.q.h.destroy();p.q.h.destroy();}
});
test("T055.8 a ranked server reply is visible to the active owner only and absent from widget history",async()=>{
  for (const mode of ["allowed","changed","denied","foreign","dashboard"]) {
    const opts={path:mode==="dashboard"?"/dashboard":undefined};
    const {q}=matchWorld("categories",opts);
    await q.h.ready;q.h.open();
    try {
      if(mode==="changed")opts.switched=true;
      if(mode==="denied")opts.reject=403;
      if(mode==="foreign")opts.foreign=true;
      opts.nextReply=okReply("I can verify 1 of the 10 requested career categories on PathLynks.\n1. SyntheticAlpha (fit score 99)");
      await sendText(q,categoryQ);
      assert.equal(q.log.textContent.includes("SyntheticAlpha"),mode==="allowed"||mode==="dashboard",mode);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/SyntheticAlpha/);
      q.close.fire("click");
      assert.doesNotMatch(q.log.textContent,/SyntheticAlpha/);
    } finally {q.h.destroy();}
  }
});
test("T055.8 a general follow-up does not rewrite an earlier verified assessment",async()=>{
  const opts={open:true},{q}=assessmentWorld(opts);
  await q.h.ready;q.h.open();
  try {
    await sendText(q,checkQuestion);
    opts.nextReply=resp(200,{state:"no_sourced_answer",answerBasis:"model_knowledge",message:"Try three sessions."});
    await sendText(q,"Can you split that into three sessions?");
    assert.match(q.log.textContent,/highlights Visual/);
  } finally {q.h.destroy();}
});
test("T055.7 subsequent turns preserve visible answers only inside the live owner chat",async()=>{
  const opts={open:true}, {q,fetcher,tab}=assessmentWorld(opts);
  await q.h.ready;q.h.open();
  try {
    await sendText(q,checkQuestion);
    await sendText(q,"What is my learning style?");
    opts.nextReply=resp(200,{state:"ok",message:"Three short sessions."});
    await sendText(q,"Can you split that into three sessions?");
    assert.match(q.log.textContent,/Three short sessions/);
    assert.equal((q.log.textContent.match(/highlights Visual/g)||[]).length,2);
    assert.doesNotMatch(JSON.stringify(fetcher.calls)+JSON.stringify([...tab.store]),/Personality|Visual/);
    q.close.fire("click"); q.h.open();
    assert.doesNotMatch(q.log.textContent,/Personality|Visual/);
  } finally { q.h.destroy(); }
});
test("T055.7 a later failed or refused turn clears every live result and retires old buttons",async()=>{
  for (const code of [401,403,404,409,503]) {
    const opts={open:true},w=assessmentWorld(opts),{q}=w;
    await q.h.ready;q.h.open();
    try {
      await sendText(q,checkQuestion);
      w.open=false;
      await sendText(q,"What is my learning style?");
      const old=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Check my Learning Style report");
      assert.ok(old);
      opts.nextReply=resp(code,{error:"thread_on_other_site"});
      await sendText(q,"Please explain that.");
      old.fire("click");
      assert.equal(w.clicked,0);
      assert.doesNotMatch(q.log.textContent,/Personality|Visual|Check my Learning Style report/);
    } finally { q.h.destroy(); }
  }
});
test("T055.7 a fresh explicit owner check opens exactly one native report, not on replay or a lost session",async()=>{
  for(const opts of [{},{open:true},{pending:true},{reject:403},{switched:true},{origin:SITE},{path:"/dashboard"}]) {
    const w=assessmentWorld(opts), {q}=w;
    await q.h.ready;q.h.open();
    try {
      assert.equal(w.clicked,0);
      await sendText(q,checkStyleCommand);
      assert.equal(w.clicked,Object.keys(opts).length ? 0 : 1,JSON.stringify(opts));
      if(!Object.keys(opts).length) assert.match(q.log.textContent,/highlights Visual.*heart/);
    } finally { q.h.destroy(); }
  }
});
test("T055.7 an explicit command never runs from a retry or across a close and reopen",async()=>{
  for(const retry of [true,false]) {
    const opts={},w=assessmentWorld(opts),{q}=w;
    await q.h.ready;q.h.open();
    try {
      let release;
      opts.nextReply=retry ? resp(503,{error:"unavailable"}) : new Promise(resolve=>{release=resolve;});
      await sendText(q,checkStyleCommand);
      assert.equal(w.clicked,0);
      if (retry) {
        assert.equal(q.input.value,checkStyleCommand);
        delete opts.nextReply;
        await sendText(q,checkStyleCommand);
      } else {
        q.close.fire("click");q.h.open();
        release(resp(200,{state:"ok",message:checkMessage,assessmentCheck:{names:true,learning:true,biology:true}}));
        await new Promise(resolve=>setImmediate(resolve));
      }
      assert.equal(w.clicked,0);
      assert.doesNotMatch(q.log.textContent,/Personality|Visual|button.*Check my Learning Style report/);
      assert.ok(!q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Check my Learning Style report"));
    } finally { q.h.destroy(); }
  }
});
test("T055.7 an outstanding check belongs to the original panel and current owned thread",async()=>{
  for (const change of ["arrival","replacement","account","readOnly"]) {
    const opts={path:change==="arrival"?"/dashboard":undefined,open:change==="account"||change==="readOnly"};
    const w=assessmentWorld(opts),{q}=w;
    await q.h.ready; q.h.open();
    try {
      let release;
      opts.nextReply=new Promise(resolve=>{release=resolve;});
      await sendText(q,checkStyleCommand);
      if (change==="arrival") q.win.location.pathname=portalRoutes[0].path;
      if (change==="replacement") {
        const newBox={...q.doc.getElementById(portalRoutes[0].id)};
        q.doc.getElementById=id=>id===portalRoutes[0].id?newBox:null;
      }
      if (change==="account" || change==="readOnly") {
        opts.switched=change==="account"; opts.foreign=change==="readOnly";
        await q.h.refreshThreads();
      }
      release(resp(200,{state:"ok",message:checkMessage,assessmentCheck:{names:true,learning:true,biology:true}}));
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(w.clicked,0,change);
      assert.doesNotMatch(q.log.textContent,/Personality|Visual/,change);
    } finally {q.h.destroy();}
  }
});
test("T055.7 a temporarily inactive or renamed panel loses both displayed and pending evidence",async()=>{
  for (const attr of ["aria-hidden","aria-disabled","inert","id","hidden"]) {
    let notify;
    const opts={open:true,observer:class {
      constructor(fn){this.fn=fn;}
      observe(node,options){notify=()=>{if(options.attributeFilter.includes(attr)) this.fn();};}
      disconnect(){}
    }};
    const w=assessmentWorld(opts),{q}=w;
    await q.h.ready; q.h.open();
    try {
      q.h.host.isConnected=true;
      await sendText(q,checkQuestion);
      assert.match(q.log.textContent,/highlights Visual/);
      let release;
      w.open=false;
      opts.nextReply=new Promise(resolve=>{release=resolve;});
      await sendText(q,checkStyleCommand);
      const find=q.doc.getElementById, panel=find(portalRoutes[0].id);
      if (attr==="id") q.doc.getElementById=()=>null;
      else panel.closest=s=>s.includes("["+attr)?panel:null;
      notify();
      delete panel.closest; q.doc.getElementById=find;
      notify();
      release(resp(200,{state:"ok",message:checkMessage,assessmentCheck:{names:true,learning:true,biology:true}}));
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(w.clicked,0,attr);
      assert.doesNotMatch(q.log.textContent,/Personality|Visual/,attr);
      opts.nextReply=okReply("Still connected.");
      await sendText(q,"Hello again");
      assert.match(q.log.textContent,/Still connected/);
    } finally { q.h.destroy(); }
  }
});
test("T055.7 server-authored card text cannot stand in for the student's typed command",async()=>{
  const ui=c1Mut(s=>{c1Find(s,"open0").action.event={name:"vc_ask",context:{text:"Check my Learning Style report"}};});
  const opts={nextReply:resp(200,{state:"ok",message:"Choose a page",ui})};
  const w=assessmentWorld(opts),{q}=w;
  await q.h.ready; q.h.open();
  try {
    await sendText(q,"What pages are available?");
    const card=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Open");
    assert.ok(card);
    delete opts.nextReply;
    card.fire("click");
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(w.fetcher.calls.filter(c=>c.url.endsWith("/turns")).length,2);
    assert.equal(w.clicked,0);
    assert.doesNotMatch(q.log.textContent,/Personality|Visual/);
  } finally {q.h.destroy();}
});
test("T055.7 indirect questions, altered commands and other students cannot trigger a report",async()=>{
  for (const text of ["What is my learning style?","Do not check my Learning Style report.","Check my Learning Style report for Riya.","He said check my Learning Style report.","Check my Learning Style report and send it to someone."]) {
    const w=assessmentWorld(),{q}=w;
    await q.h.ready;q.h.open();
    try { await sendText(q,text); assert.equal(w.clicked,0,text); } finally { q.h.destroy(); }
  }
});
test("T055.6 no browser evidence on unverified rows, other sites, bad flags or another student's question",async()=>{
  for(const opts of [{pending:true},{origin:SITE},{path:"/dashboard"},{check:{names:true,learning:true,biology:true,untrusted:true}},{text:"Show Riya's assessment results."}]){
    const w=assessmentWorld(opts),q=w.q;
    await q.h.ready;q.h.open(); await sendText(q,opts.text||checkQuestion);
    assert.doesNotMatch(q.log.textContent,/Personality|Visual|Check my Learning Style report/);
    assert.equal(w.clicked,0);q.h.destroy();
  }
});
test("T055.6 non-JSON session rejection clears student evidence and buttons",async()=>{
  for(const status of [401,403]) for(const open of [true,false]) {
    const opts={open};
    const {q}=assessmentWorld(opts);
    await q.h.ready;q.h.open();
    opts.reject=status;
    await sendText(q,checkQuestion);
    assert.doesNotMatch(q.log.textContent,/Personality|Visual|Check my Learning Style report/);
    q.h.destroy();
  }
});
test("T055.6 remove current evidence if the refreshed account no longer owns the active thread",async()=>{
  for(const open of [true,false]) {
    const opts={open};
    const {q}=assessmentWorld(opts);
    await q.h.ready;q.h.open();await sendText(q,checkQuestion);
    assert.match(q.log.textContent,/Marked Done/);
    opts.switched=true;
    assert.ok(await q.h.refreshThreads());
    assert.doesNotMatch(q.log.textContent,/Personality|Visual|Check my Learning Style report/);
    q.h.destroy();
  }
});
test("T055.6 a signed count is retained, only matching visible rows add names",async()=>{
  for(const count of [2,3]){
    const {q}=assessmentWorld({summary:"- "+count+" assessments completed\n",open:true});
    await q.h.ready;q.h.open();await sendText(q,checkQuestion);
    assert.ok(q.log.textContent.includes(count+" assessments completed"));
    assert.equal(q.log.textContent.includes("Personality"),count===3);
    q.h.destroy();
  }
});
test("T055.6 mixed visible modes are kept, unrelated text and other origins cannot create preferences",async()=>{
  for(const opts of [{modes:["Visual","Auditory"]},{modes:["Preferred","Visual<script>"]},{frameOrigin:"https://other.example"},{outside:true}]){
    const {q}=assessmentWorld({...opts,open:true});
    await q.h.ready;q.h.open();await sendText(q,checkQuestion);
    if(opts.modes?.length===2 && opts.modes[0]==="Visual")assert.match(q.log.textContent,/Visual and Auditory/);
    else assert.doesNotMatch(q.log.textContent,/Visual|script>/);
    q.h.destroy();
  }
});
test("T055 no navigation for another person, negation or a read",async()=>{
  for(const text of ["Open their saved universities", "Do not open my saved programmes", "Show my saved programmes"]){
    const {q,page} = portalSetup(portalRoutes[1]);
    await q.h.ready; q.h.open();
    await sendText(q,text);
    assert.deepEqual(page.loc.assigned,[],text);
    q.h.destroy();
  }
});
for (const route of portalRoutes) {
  test("T055 " + route.label + " verifies the panel without creating a thread on an empty account", async()=>{
    const target = new URL(route.origin + route.path);
    const tab = tabSession(); tab.store.set("vc-reopen",String(Date.now())+"p");
    const {q,fetcher} = portalSetup(route,{tab,path:target.pathname,search:target.search,noThreads:true,node:{getClientRects:()=>[{width:70,height:60}]}});
    await q.h.ready;
    assert.match(q.log.textContent,/is visible/);
    assert.equal(fetcher.calls.some(c=>c.init.method!=="GET"),false);
    q.h.destroy();
  });
  test("T055 explicit typed portal navigation and visible destination " + route.label, async () => {
    for (const prompt of route.prompts) {
      const {q,page,tab} = portalSetup(route);
      await q.h.ready; q.h.open();
      assert.deepEqual(page.loc.assigned, [], "history never navigates");
      await sendText(q,prompt);
      assert.deepEqual(page.loc.assigned,[route.origin + route.path]);
      assert.match(q.log.textContent,/Opening /);
      assert.doesNotMatch(q.log.textContent,/untrusted label|Opened on the site/);
      assert.match(tab.store.get("vc-reopen"),/^\d+p$/);
      q.h.destroy();
      const target = new URL(route.origin + route.path);
      const node = {getClientRects:()=>[{width:80,height:60}], get textContent(){throw new Error("private content")}};
      const landed = portalSetup(route,{path:target.pathname,search:target.search,tab,node});
      await landed.q.h.ready;
      assert.match(landed.q.log.textContent,new RegExp(route.label + " is visible"));
      assert.equal(tab.store.has("vc-reopen"),false);
      assert.deepEqual(landed.page.loc.assigned,[]);
      assert.equal(landed.fetcher.calls.some(c=>c.init.method==="POST"),false);
      landed.q.h.destroy();
    }
  });
  test("T055 "+route.label+" refuses unsolicited, mismatched, replayed or guest actions",async()=>{
    for(const options of [{guest:true},{prompt:"do not open my "+route.label},{prompt:"what is on my "+route.label+"?"},{origin:"https://vidysea.com",url:"https://vidysea.com"+route.path},{url:route.origin+"/dashboard"},{url:route.origin+route.path+"#other"},{url:route.origin+"/fake/.."+route.path},{reply:{state:"escalated"}},{reply:{hostAction:undefined,message:route.origin+route.path}}]){
      const {q,page,tab} = portalSetup(route,options);
      await q.h.ready; q.h.open(); await sendText(q,options.prompt||route.prompts[0]);
      assert.deepEqual(page.loc.assigned,[],JSON.stringify(options));
      assert.equal(tab.store.has("vc-reopen"),false);
      q.h.destroy();
    }
  });
  test("T055 "+route.label+" protects drafts, reports blocked navigation and provides a manual fallback",async()=>{
    for (const options of [{fields:[{tagName:"INPUT",type:"text",value:"draft"}]},{throws:true}]) {
      const {q,page,tab} = portalSetup(route,options);
      await q.h.ready; q.h.open(); await sendText(q,route.prompts[0]);
      assert.deepEqual(page.loc.assigned,[]);
      assert.equal(tab.store.has("vc-reopen"),false);
      assert.match(q.log.textContent,/stayed here|could not open/i);
      assert.equal(byClass(q.log,"pagebtn").href,route.origin+route.path);
      q.h.destroy();
    }
    const tab = tabSession(); tab.store.set("vc-reopen",String(Date.now())+"p");
    const {q,page} = portalSetup(route,{tab});
    await q.h.ready;
    assert.match(q.log.textContent,/could not verify/i);
    assert.deepEqual(page.loc.assigned,[]);
    q.h.destroy();
  });
}
test("T055 PathLynks reads only allowlisted visible report controls into temporary UI", async()=>{
  const route = portalRoutes[0], tab = tabSession();
  tab.store.set("vc-reopen",String(Date.now())+"p");
  let buttons = [], notify, disconnected = false, contentReads = 0;
  const visible = {getClientRects:()=>[{width:65,height:35}]};
  const button = (label,opts={})=>({ ...visible,label,...opts,
    get textContent(){contentReads++;throw new Error("private");},
    getAttribute(){contentReads++;throw new Error("private");},
    click(){throw new Error("no host interaction");} });
  const box = {...visible, querySelectorAll(selector) {
    return buttons.filter(b=>selector==='button[type="button"][aria-label="'+b.label+'"]');
  }};
  const {q,fetcher} = portalSetup(route,{tab,path:route.path,node:box});
  q.win.MutationObserver = class {
    constructor(cb){notify=cb;}
    observe(target){assert.equal(target,box);}
    disconnect(){disconnected=true;}
  };
  try {
    await q.h.ready;
    const requests = fetcher.calls.length;
    assert.match(q.log.textContent,/Done tab/);
    assert.doesNotMatch(q.log.textContent,/no reports|completed|Learning Style/i);
    buttons = [
      button("View Learning Style report"),button("View Learning Style report"),
      button("View Personality report",{hidden:true}),
      button("View Multiple Intelligence report",{disabled:true}),
      button("View PRIVATE report"),button("View Personality report PRIVATE"),
      button("Start Personality")
    ];
    notify();
    assert.equal((q.log.textContent.match(/Learning Style/g)||[]).length,1);
    assert.doesNotMatch(q.log.textContent,/Personality|Multiple Intelligence|PRIVATE|completed|results|scores/i);
    assert.doesNotMatch(JSON.stringify(q.h.history()),/Learning Style/);
    buttons = [button("View Learning Style report",{checkVisibility:()=>false}),
      button("View Multiple Intelligence report"),button("View Personality report")];
    notify();
    assert.match(q.log.textContent,/Multiple Intelligence/);
    assert.match(q.log.textContent,/Personality/);
    assert.doesNotMatch(q.log.textContent,/Learning Style/);
    buttons = [button("View Personality report",{getClientRects:()=>[]}),button("View Multiple Intelligence report",{closest:()=>({})})];
    notify();
    assert.doesNotMatch(q.log.textContent,/Multiple Intelligence|Personality/);
    buttons = [button("View Personality report")]; notify();
    q.h.close();
    assert.equal(disconnected,true);
    assert.doesNotMatch(q.log.textContent,/Personality/);
    assert.equal(contentReads,0);
    assert.equal(fetcher.calls.length,requests);
    assert.doesNotMatch(JSON.stringify([...tab.store,...tab.writes]),/Personality|Multiple Intelligence|Learning Style/);
  } finally { q.h.destroy(); }
});
test("T055 no report inspection outside an explicitly opened PathLynks assessment panel",async()=>{
  for(const route of portalRoutes){
    const target = new URL(route.origin+route.path), tab = tabSession();
    if(route.origin===SITE)tab.store.set("vc-reopen",String(Date.now())+"p");
    let reads=0;
    const {q}=portalSetup(route,{tab,path:target.pathname,search:target.search,node:{getClientRects:()=>[{width:90,height:20}],querySelectorAll(){reads++;return [];}}});
    try {await q.h.ready; assert.equal(reads,0);} finally {q.h.destroy();}
  }
});
test("T055 a cancelled navigation and a hidden panel each report an unverified state", async()=>{
  const route = portalRoutes[0], target = new URL(route.origin + route.path);
  const cancelled = portalSetup(route);
  const tab = tabSession(); tab.store.set("vc-reopen",String(Date.now())+"p");
  const hidden = portalSetup(route,{tab,path:target.pathname,node:{hidden:true,getClientRects:()=>[{width:50,height:50}]}});
  try {
    await Promise.all([cancelled.q.h.ready,hidden.q.h.ready]);
    cancelled.q.h.open(); await sendText(cancelled.q,route.prompts[0]);
    await new Promise(resolve=>setTimeout(resolve,4200));
    for(const {q,tab} of [cancelled,hidden]){
      assert.doesNotMatch(q.log.textContent,/is visible|Opening Assessments/);
      assert.match(q.log.textContent,/could not verify/);
      assert.equal(tab.store.has("vc-reopen"),false);
      assert.equal(byClass(q.log,"pagebtn").href,route.origin+route.path);
    }
  } finally {cancelled.q.h.destroy(); hidden.q.h.destroy();}
});

test("5 Dec site search: on the search page the address changes with no page change, and the answer says what was opened", async () => {
  const page = sitePage("/search");
  const q = siteSetup(page, async () => actReply(DE_ACT));
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.hist.pushed, ["/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany"]);
  assert.deepEqual(page.loc.assigned, [], "no page change on the search page");
  assert.match(q.log.textContent, /Germany has many public universities/);
  assert.match(q.log.textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  q.h.destroy();
});

test("5 Dec site search: on another page the chat is marked to reopen and the page goes to the search", async () => {
  const page = sitePage("/"); const tab = tabSession();
  const q = siteSetup(page, async () => actReply(DE_ACT), tab);
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.loc.assigned, [DE_URL]);
  assert.deepEqual(page.hist.pushed, []);
  assert.ok(tab.store.has("vc-reopen"), "the reopen marker is set before the page changes");
  assert.match(tab.store.get("vc-reopen"), /^\d+s$/, "SS-2: the time and an 's' (the chat opened the search), no text");
  q.h.destroy();
});

// SS-2 (vidysea-69, f38b6942 retest): after a move to another page the "Opened on the site" line was missing, guest and signed-in.
const DE_SEARCH = "?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany";
function searchLanding(search) { const p = sitePage("/search"); p.loc.search = search; return p; }
test("SS-2: a guest landing on the search the chat opened sees the line under the newest answer; Hindi answer gets the Hindi line", async () => {
  for (const [a, re] of [["Germany has many public universities.", /Opened on the site: Bachelor engineering programmes in Germany/], ["जर्मनी में कई सरकारी विश्वविद्यालय हैं।", /साइट पर खोला: Bachelor engineering programmes in Germany/]]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + "s");
    const page = searchLanding(DE_SEARCH);
    const q = siteSetup(page, async (url) => (url.endsWith("/history") ? resp(200, { turns: [{ q: "i want btech from germany", a, state: "ok" }] }) : okReply("x")), tab);
    await tick(20);
    assert.equal(q.panel.hidden, false);
    assert.match(q.log.textContent, re, a);
    assert.equal(q.log.findAll((n) => hasCls(n, "opened")).length, 1, "once");
    assert.deepEqual(page.loc.assigned, [], "nothing moves again"); assert.deepEqual(page.hist.pushed, []);
    q.h.destroy();
  }
});
test("SS-2: no line for a plain reopen (an Open link), a page other than /search, or a q that is not plain words", async () => {
  for (const [marker, path, search] of [["", "/search", DE_SEARCH], ["s", "/course/1", DE_SEARCH], ["s", "/search", "?q=%3Cimg%20src%3Dx%3E"], ["s", "/search", ""], ["s", "/search", "?q=" + "a".repeat(121)]]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + marker);
    const page = sitePage(path); page.loc.search = search;
    // 22 Dec: the closed-list word rule is the rule with side by side off; the new rule (any plain text) has its own test below.
    const q = siteSetup(page, async (url) => (url.endsWith("/history") ? resp(200, { turns: [{ q: "hi", a: "Hello.", state: "ok" }] }) : okReply("x")), tab, { sideBySide: false });
    await tick(20);
    assert.equal(q.panel.hidden, false, marker + path + search);
    assert.doesNotMatch(q.log.textContent, /Opened on the site|साइट पर खोला/, marker + path + search);
    q.h.destroy();
  }
});
// G4 (15 Dec, live): after the chat moved the page to /search the reopened chat showed the line but no programme cards. The cards are drawn
// once under the newest answer from this page's own search address (the closed-list words VC built), never for a plain reopen.
test("G4: landing on the search the chat opened draws the programme cards once under the newest answer; a plain reopen draws none", async () => {
  for (const marker of ["s", ""]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + marker);
    const page = searchLanding(DE_SEARCH);
    const calls = [];
    const uni = { id: "a".repeat(24), slug: "uni-1", name: "University 1", city: "Berlin", country: "Germany", courses: [{ course_id: "b".repeat(24), course_slug: "course-1", course_name: "BEng Course 1" }] };
    const q = siteSetup(page, async (url, init) => {
      if (String(url).indexOf("/api/v1/exploration/college_results_v2") >= 0) { calls.push(JSON.parse(init.body)); return resp(200, { success: true, data: { universities: [uni], total: 7 } }); }
      return url.endsWith("/history") ? resp(200, { turns: [{ q: "i want btech from germany", a: "Germany has many public universities.", state: "ok" }] }) : okReply("x");
    }, tab, { sideBySide: false }); // 22 Dec: the chat's own cards are drawn only with side by side off
    await tick(40);
    const cards = q.log.findAll((n) => hasCls(n, "prog"));
    if (marker === "s") {
      assert.equal(calls.length, 1, "one search call");
      assert.equal(calls[0].user_question, "Bachelor engineering programmes in Germany");
      assert.deepEqual(calls[0].filters, { countries: ["Germany"] });
      assert.equal(cards.length, 1);
      assert.match(cards[0].textContent, /BEng Course 1/);
      const bot = q.log.findAll((n) => hasCls(n, "bot")).at(-1);
      assert.ok(bot.findAll((n) => hasCls(n, "prog")).length === 1, "under the newest answer");
    } else {
      assert.equal(calls.length, 0, "a plain reopen makes no search call");
      assert.equal(cards.length, 0);
    }
    q.h.destroy();
  }
});
test("SS-2: a signed-in student landing on the search sees the line under the newest answer of the thread", async () => {
  const tab = tabSession(); tab.store.set("vc-reopen", String(Date.now()) + "s");
  const page = searchLanding(DE_SEARCH);
  const f = authFetch();
  const q = setup(AUTH_CFG({ authenticated: { basePath: AUTH_BASE, getHeaders: async () => ({ Authorization: "t" }) } }), { fetch: f, sessionStorage: tab.storage, location: page.loc, history: page.hist });
  q.doc.querySelectorAll = () => [];
  await q.h.ready; await tick(20);
  const later = q.log.findAll((n) => hasCls(n, "bot")).at(-1);
  assert.match(later.textContent, /^Later/);
  assert.match(later.textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  q.h.destroy();
});

// SS-4 (6 Dec, Vidysea 375 px retest): after the chat opened the site search, the reopened chat covered the results on a phone. On a narrow
// screen the chat now stays closed: the turns are read back into it, and a note above the button says what was opened. Wide screens are unchanged.
test("SS-4: on a 375 px screen a guest landing on the search the chat opened keeps the results visible: chat closed, note above the button", async () => {
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + "s");
  const page = searchLanding(DE_SEARCH);
  const q = setup({}, { vw: 375, vh: 740, fetch: async (url) => (url.endsWith("/history") ? resp(200, { turns: [{ q: "i want btech from germany", a: "Germany has many public universities.", state: "ok" }] }) : okReply("x")), location: page.loc, history: page.hist, sessionStorage: tab.storage });
  q.doc.querySelectorAll = () => page.fields;
  await tick(20);
  assert.equal(q.panel.hidden, true, "the results stay visible");
  const nudge = byClass(q.shadow, "nudge");
  assert.equal(nudge.hidden, false);
  assert.match(nudge.textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  assert.doesNotMatch(nudge.textContent, /^Hi! /, "not the greeting");
  await tick(20);
  assert.equal(nudge.hidden, false, "the greeting timer does not replace or hide it");
  // The turns were read back: opening the chat shows them with the line, and no welcome card.
  q.h.open(); await tick(5);
  assert.equal(q.panel.hidden, false);
  assert.match(q.log.textContent, /Germany has many public universities\./);
  assert.match(q.log.textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  assert.equal(nudge.hidden, true, "the note goes when the chat opens");
  assert.deepEqual(page.loc.assigned, []); assert.deepEqual(page.hist.pushed, []);
  q.h.destroy();
});
test("SS-4: a Hindi answer gets the Hindi note; a plain reopen, another page, or a wide screen opens the chat as before", async () => {
  {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + "s");
    const page = searchLanding(DE_SEARCH);
    const q = setup({}, { vw: 375, fetch: async (url) => (url.endsWith("/history") ? resp(200, { turns: [{ q: "x", a: "जर्मनी में कई सरकारी विश्वविद्यालय हैं।", state: "ok" }] }) : okReply("x")), location: page.loc, history: page.hist, sessionStorage: tab.storage });
    q.doc.querySelectorAll = () => page.fields;
    await tick(20);
    assert.equal(q.panel.hidden, true);
    assert.match(byClass(q.shadow, "nudge").textContent, /साइट पर खोला: Bachelor engineering programmes in Germany/);
    q.h.destroy();
  }
  for (const [vw, marker, path] of [[375, "", "/search"], [375, "s", "/course/1"], [1280, "s", "/search"]]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + marker);
    const page = sitePage(path); page.loc.search = DE_SEARCH;
    // 22 Dec: with side by side on, a phone keeps the chat closed after every page the chat opened (its own test below).
    const q = setup({ sideBySide: false }, { vw, fetch: async (url) => (url.endsWith("/history") ? resp(200, { turns: [{ q: "hi", a: "Hello.", state: "ok" }] }) : okReply("x")), location: page.loc, history: page.hist, sessionStorage: tab.storage });
    q.doc.querySelectorAll = () => page.fields;
    await tick(20);
    assert.equal(q.panel.hidden, false, `${vw} ${marker} ${path}`);
    q.h.destroy();
  }
});
test("SS-4: a signed-in student on a phone landing on the search: chat closed, thread loaded, note above the button", async () => {
  const tab = tabSession(); tab.store.set("vc-reopen", String(Date.now()) + "s");
  const page = searchLanding(DE_SEARCH);
  const q = setup(AUTH_CFG({ authenticated: { basePath: AUTH_BASE, getHeaders: async () => ({ Authorization: "t" }) } }), { vw: 375, fetch: authFetch(), sessionStorage: tab.storage, location: page.loc, history: page.hist });
  q.doc.querySelectorAll = () => [];
  await q.h.ready; await tick(20);
  assert.equal(q.panel.hidden, true);
  assert.match(byClass(q.shadow, "nudge").textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  q.h.open(); await tick(5);
  assert.match(q.log.findAll((n) => hasCls(n, "bot")).at(-1).textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  q.h.destroy();
});

test("SS-4 review: on a phone with no note to show (empty guest history, or no search words) the chat opens as before; 480 px is a phone, 481 is not", async () => {
  for (const [vw, search, turns, closed] of [[375, DE_SEARCH, [], false], [375, "", [{ q: "hi", a: "Hello.", state: "ok" }], false], [480, DE_SEARCH, [{ q: "hi", a: "Hello.", state: "ok" }], true], [481, DE_SEARCH, [{ q: "hi", a: "Hello.", state: "ok" }], false]]) {
    const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()) + "s");
    const page = searchLanding(DE_SEARCH); page.loc.search = search;
    const q = setup({}, { vw, fetch: async (url) => (url.endsWith("/history") ? resp(200, { turns }) : okReply("x")), location: page.loc, history: page.hist, sessionStorage: tab.storage });
    q.doc.querySelectorAll = () => page.fields;
    await tick(20);
    assert.equal(q.panel.hidden, closed, `${vw} ${JSON.stringify(search)} ${turns.length}`);
    q.h.destroy();
  }
});

test("5 Dec site search: text typed into a form on the page keeps the page; the reply is shown, nothing opens", async () => {
  // a React-controlled field keeps defaultValue equal to what was typed
  const page = sitePage("/profile", [{ tagName: "INPUT", type: "text", value: "my half-typed SOP", defaultValue: "my half-typed SOP" }]);
  const tab = tabSession();
  const q = siteSetup(page, async () => actReply(DE_ACT), tab);
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.loc.assigned, []);
  assert.equal(tab.store.has("vc-reopen"), false);
  assert.doesNotMatch(q.log.textContent, /Opened on the site/);
  assert.match(q.log.textContent, /Germany has many public universities/);
  q.h.destroy();
});

test("5 Dec site search: an empty field, a hidden field, a checkbox or an empty editor does not count as typed text", async () => {
  const page = sitePage("/", [{ tagName: "INPUT", type: "text", value: "  ", defaultValue: "" }, { tagName: "INPUT", type: "hidden", value: "csrf", defaultValue: "" },
    { tagName: "INPUT", type: "checkbox", value: "on", defaultValue: "" }, { tagName: "DIV", getAttribute: () => "true", textContent: "" }]);
  const q = siteSetup(page, async () => actReply(DE_ACT), tabSession());
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.loc.assigned, [DE_URL]);
  q.h.destroy();
});

test("5 Dec site search: another site, another path, plain http or a lookalike host is ignored", async () => {
  for (const url of ["https://evil.example/search?q=x", SITE + "/student/settings?x=1", "http://dev-new.vidysea.com/search?q=x", "https://dev-new.vidysea.com.evil.example/search?q=x", SITE + "/search/../admin"]) {
    for (const where of ["/", "/search"]) {
      const page = sitePage(where);
      const q = siteSetup(page, async () => actReply({ type: "open", url, label: "x" }), tabSession());
      q.h.open(); await sendText(q, "i want btech from germany");
      assert.deepEqual(page.loc.assigned, [], url + " on " + where);
      assert.deepEqual(page.hist.pushed, [], url + " on " + where);
      assert.doesNotMatch(q.log.textContent, /Opened on the site/);
      q.h.destroy();
    }
  }
});

test("5 Dec site search: a crisis reply or an error never opens anything, even if it carried an action", async () => {
  const page = sitePage("/");
  const q = siteSetup(page, async () => actReply(DE_ACT, { state: "escalated", message: "Please call 14416." }), tabSession());
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.loc.assigned, []);
  q.h.destroy();
});

test("5 Dec site search: a Hindi question gets the Hindi line", async () => {
  const page = sitePage("/search");
  const q = siteSetup(page, async () => actReply(DE_ACT, { message: "जर्मनी में कई सरकारी विश्वविद्यालय हैं।" }));
  q.h.open(); await sendText(q, "मुझे जर्मनी से बीटेक करना है");
  assert.match(q.log.textContent, /साइट पर खोला: Bachelor engineering programmes in Germany/);
  q.h.destroy();
});

test("5 Dec site search: normalizeReply keeps only {type open, https url, label}", () => {
  const base = { state: "ok", message: "m", claims: [], sources: [] };
  assert.deepEqual(W.normalizeReply(Object.assign({}, base, { hostAction: DE_ACT })).hostAction, { url: DE_URL, label: DE_ACT.label });
  for (const bad of [null, "x", [], { type: "click", url: DE_URL, label: "l" }, { type: "open", url: "javascript:alert(1)", label: "l" },
    { type: "open", url: DE_URL, label: "" }, { type: "open", url: DE_URL, label: "l", extra: 1 }, { type: "open", url: SITE + "/search?q=a b", label: "l" },
    { type: "open", url: SITE + "/search?q=\"><script>", label: "l" }, { type: "open", url: DE_URL, label: "x".repeat(201) }]) {
    assert.equal(W.normalizeReply(Object.assign({}, base, { hostAction: bad })).hostAction, null, JSON.stringify(bad));
  }
  assert.equal(W.normalizeReply(base).hostAction, null);
});

test("5 Dec site search: signed-in, a fresh reply opens the search; the thread history loaded on open never does", async () => {
  const page = sitePage("/search");
  const f = authFetch(async (url, init) => {
    if (url === AUTH_BASE + "/threads/owned-1" ) return resp(200, { threadId: "owned-1", turns: [{ turnId: "a", role: "assistant", text: "Old answer", at: "2026-12-05T10:00:00Z", hostAction: DE_ACT }] });
    if (url.endsWith("/owned-1/turns")) return resp(200, { state: "ok", message: "Signed-in answer", claims: [], sources: [], profileFactsUsed: [], hostAction: DE_ACT });
    return null;
  });
  const q = siteSetup(page, f, tabSession(), AUTH_CFG({ authenticated: { basePath: AUTH_BASE, getHeaders: async () => ({ Authorization: "t" }) } }));
  await q.h.ready; q.h.open(); await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(page.hist.pushed, [], "history loaded on open runs nothing");
  await sendText(q, "i want btech from germany"); await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(page.hist.pushed, ["/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany"]);
  assert.match(q.log.textContent, /Opened on the site/);
  q.h.destroy();
});

test("5 Dec site search (review): text in a page editor (contenteditable) keeps the page", async () => {
  const page = sitePage("/", [{ tagName: "DIV", getAttribute: () => "true", textContent: "my essay draft" }]);
  const q = siteSetup(page, async () => actReply(DE_ACT), tabSession());
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.deepEqual(page.loc.assigned, []);
  q.h.destroy();
});

test("5 Dec site search (review): a reply that lands after the chat was closed never moves the page", async () => {
  const page = sitePage("/search"); let release;
  const q = siteSetup(page, () => new Promise((r) => { release = () => r(actReply(DE_ACT)); }));
  q.h.open(); q.input.value = "i want btech from germany"; q.input.fire("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await new Promise((r) => setTimeout(r, 5));
  q.close.fire("click"); release(); await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(page.hist.pushed, []);
  q.h.destroy();
});

test("5 Dec site search (review): with no tab storage (reopen marker cannot be kept) or no guest chat id, the page stays", async () => {
  const noStore = sitePage("/");
  const a = siteSetup(noStore, async () => actReply(DE_ACT)); // no sessionStorage at all
  a.h.open(); await sendText(a, "i want btech from germany");
  assert.deepEqual(noStore.loc.assigned, []);
  a.h.destroy();
  const failing = sitePage("/");
  const tab = { storage: { getItem: () => null, setItem: () => { throw new Error("QuotaExceeded"); }, removeItem: () => {} } };
  const b = siteSetup(failing, async () => actReply(DE_ACT), tab);
  b.h.open(); await sendText(b, "i want btech from germany");
  assert.deepEqual(failing.loc.assigned, []);
  b.h.destroy();
});

test("5 Dec site search (review): a page change that throws leaves no reopen marker behind", async () => {
  const page = sitePage("/"); page.loc.assign = () => { throw new Error("blocked"); };
  const tab = tabSession();
  const q = siteSetup(page, async () => actReply(DE_ACT), tab);
  q.h.open(); await sendText(q, "i want btech from germany");
  assert.equal(tab.store.has("vc-reopen"), false);
  assert.doesNotMatch(q.log.textContent, /Opened on the site/);
  q.h.destroy();
});

test("5 Dec site search (review): a sign-in reply, or an address with a user name or another port, never opens", async () => {
  const p1 = sitePage("/search");
  const a = siteSetup(p1, async () => actReply(DE_ACT, { state: "sign_in_required", message: "Please sign in." }));
  a.h.open(); await sendText(a, "i want btech from germany");
  assert.deepEqual(p1.hist.pushed, []);
  a.h.destroy();
  for (const url of ["https://user@dev-new.vidysea.com/search?q=x", "https://dev-new.vidysea.com:8443/search?q=x"]) {
    const p = sitePage("/search");
    const q = siteSetup(p, async () => actReply({ type: "open", url, label: "x" }));
    q.h.open(); await sendText(q, "i want btech from germany");
    assert.deepEqual(p.hist.pushed, [], url);
    q.h.destroy();
  }
});

// 7 Dec (Umesh): a reply may also open a page of VC's own catalog (Subject Selection, My Report, ...): exact path and query on this site only.
test("7 Dec open page: a catalog page opens with the reopen marker (no search 's'); the page the student is on, or a form with text, stays", async () => {
  const act = { type: "open", url: SITE + "/subject-selection", label: "Subject Selection" };
  const page = sitePage("/dashboard"); const tab = tabSession();
  const q = siteSetup(page, async () => actReply(act), tab);
  q.h.open(); await sendText(q, "which subjects should i choose");
  assert.deepEqual(page.loc.assigned, [act.url]);
  assert.match(tab.store.get("vc-reopen"), /^\d+$/);
  assert.match(q.log.textContent, /Opened on the site: Subject Selection/);
  q.h.destroy();
  for (const p of [sitePage("/subject-selection"), sitePage("/dashboard", [{ tagName: "INPUT", type: "text", value: "half typed", defaultValue: "" }])]) {
    const q2 = siteSetup(p, async () => actReply(act), tabSession());
    q2.h.open(); await sendText(q2, "which subjects should i choose");
    assert.deepEqual(p.loc.assigned, []);
    q2.h.destroy();
  }
});
test("7 Dec open page: a page outside the list, an added query or a hash never opens", async () => {
  for (const path of ["/settings", "/subject-selection?x=1", "/subject-selection#x", "/my-report/../settings", "/student/journey-details?section=admin"]) {
    const page = sitePage("/dashboard");
    const q = siteSetup(page, async () => actReply({ type: "open", url: SITE + path, label: "x" }), tabSession());
    q.h.open(); await sendText(q, "open it");
    assert.deepEqual(page.loc.assigned, [], path);
    q.h.destroy();
  }
});
test("7 Dec open page: the site's search box showing the address's own words does not hold the page; other text, or the same text elsewhere, does", async () => {
  const act = { type: "open", url: SITE + "/college-compare", label: "College Compare" };
  const box = (value) => [{ tagName: "INPUT", type: "text", value, defaultValue: "" }];
  for (const [path, value, moves] of [["/search", "Bachelor in Germany", true], ["/search", "half typed", false], ["/dashboard", "Bachelor in Germany", false]]) {
    const p = sitePage(path, box(value));
    p.loc.search = "?q=Bachelor%20in%20Germany&countries=Germany";
    const q = siteSetup(p, async () => actReply(act), tabSession());
    q.h.open(); await sendText(q, "where can i compare universities");
    assert.deepEqual(p.loc.assigned, moves ? [act.url] : [], path + " " + value);
    q.h.destroy();
  }
});
test("7 Dec open page: the real Vidysea dashboard opens", async () => {
  const act = { type: "open", url: SITE + "/student/journey-details", label: "Dashboard" };
  const p = sitePage("/search");
  const q = siteSetup(p, async () => actReply(act), tabSession());
  q.h.open(); await sendText(q, "open my dashboard");
  assert.deepEqual(p.loc.assigned, [act.url]);
  q.h.destroy();
});

test("T055.11 the latest restored answer explains the live read instead of showing a failed lookup",async()=>{
  for(const w of [shortlistPanel({restoreTurns:shortlistRestore}),
    matchWorld("categories",{restoreTurns:resumeTurns(categoryQ,"I can\u2019t verify a ranked list of your career categories yet.")}),
    assessmentWorld({restoreTurns:resumeTurns(checkQuestion,checkMessage)})]){
    const {q,fetcher}=w;
    await q.h.ready;q.h.open();
    try {
      assert.ok(refreshBtn(q));
      assert.doesNotMatch(q.log.textContent,/can.t (verify|read)|generic exercise/);
      assert.equal(fetcher.calls.filter(c=>c.url.endsWith("/turns")).length,0);
      assert.match(q.log.textContent,/Check the current/);
      refreshBtn(q).fire("click");await tick(40);
      assert.match(q.log.textContent,/Sample University|Technology and IT|Multiple Intelligence/);
      assert.doesNotMatch(q.log.textContent,/generic exercise/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Sample University|Technology and IT|Multiple Intelligence/);
    } finally {q.h.destroy();}
  }
});
test("T055.11 the report prompt omits generic study advice when a real report is available",async()=>{
  const {q}=assessmentWorld({restoreTurns:[],nextReply:resp(200,{state:"ok",assessmentCheck:{names:true,learning:true,biology:true},
    message:checkMessage+"\nOpen your Learning Style report in Know Yourself so I can suggest a biology exercise based on your result."})});
  await q.h.ready;q.h.open();
  try {
    await sendText(q,checkQuestion);
    assert.match(q.log.textContent,/Check my Learning Style report/);
    assert.doesNotMatch(q.log.textContent,/generic exercise|suggest a biology exercise/);
  } finally {q.h.destroy();}
});
test("T055.11 landing choices are local, explicit and revalidate the owner before navigating",async()=>{
  for(const mode of ["vy","pl","draft","lost","closed","moved","different","guest","query"]){
    const isPl=mode==="pl", route=portalRoutes[isPl?0:1], p=sitePage(isPl?"/dashboard":"/student/journey-details");
    p.loc.origin=mode==="different"?"https://example.org":route.origin;
    if(mode==="query")p.loc.search="?next=unsafe";
    let lost=false;
    const f=authFetch(url=>lost&&url.endsWith("/threads")?resp(200,{threads:[]}):null);
    const tab=tabSession(),q=siteSetup(p,f,tab,mode==="guest"?{}:AUTH_CFG());
    await q.h.ready;q.h.open();
    try {
      const btn=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent===(isPl?"Open assessments":"Open shortlist"));
      assert.deepEqual(p.loc.assigned,[]);
      if(["different","guest","query"].includes(mode)){assert.equal(btn,null);continue;}
      assert.ok(btn,mode);
      if(mode==="lost")lost=true;
      if(mode==="moved")p.loc.pathname="/another";
      if(mode==="closed")q.close.fire("click");
      if(mode==="draft")q.input.value="unsent";
      btn.fire("click");btn.fire("click");await tick(45);
      assert.deepEqual(p.loc.assigned,mode==="vy"||mode==="pl"?[route.origin+route.path]:[],mode);
      if(mode==="draft")assert.equal(q.input.value,"unsent");
      assert.equal(f.calls.filter(c=>c.url.endsWith("/turns")).length,0);
      assert.doesNotMatch(JSON.stringify([...tab.store]),/shortlist|assessments|unsent/);
    } finally {q.h.destroy();}
  }
});

test("T055.11 account summary is visible only to the current owner and never survives a session change",async()=>{
  for (const lost of [false,true]){
    const summary="I received your basic profile from PathLynks. Shared chat is not active in this session.";
    const opts={restoreTurns:[],reply:{message:summary,shortlistCheck:undefined}};
    const {q}=shortlistPanel(opts);
    await q.h.ready;q.h.open();
    try {
      opts.switched=lost;
      await sendText(q,"What can VC read from my account here?");
      assert.equal(q.log.textContent.includes(summary),!lost);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/basic profile|Shared chat/);
      opts.switched=true;await q.h.refreshThreads();
      assert.doesNotMatch(q.log.textContent,/basic profile|Shared chat/);
      q.close.fire("click");q.h.open();
      assert.doesNotMatch(q.log.textContent,/basic profile|Shared chat/);
    } finally {q.h.destroy();}
  }
});
test("T055.11 landing options work for a new student without restoring an old chat",async()=>{
  const p=sitePage("/student/journey-details"),tab=tabSession();
  let initial=true;
  const f=authFetch((url,init)=>{
    if (url.endsWith("/threads")&&init.method==="GET"&&initial){initial=false;return resp(200,{threads:[]});}
    if(url.endsWith("/threads")&&init.method==="GET")return resp(200,{threads:[{threadId:"owned-2"}]});
  });
  const q=siteSetup(p,f,tab,AUTH_CFG());
  await q.h.ready;q.h.open();
  try {
    const button=q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Open shortlist");
    assert.ok(button);
    button.fire("click");await tick(30);
    assert.deepEqual(p.loc.assigned,[SITE+portalRoutes[1].path]);
    assert.equal(f.calls.filter(c=>c.url.endsWith("/turns")).length,0);
  } finally {q.h.destroy();}
});

const liveRows12 = [
  ["Synthetic Design", "fit score 91.25"],
  ["Synthetic Engineering", "fit band: High"],
  ["Synthetic Science", "fit score 0"],
  ["Synthetic Music", "fit score unavailable"]
];
function ranking12(rows=liveRows12) {
  const head=rows.length===10 ? "Your career categories in PathLynks order" :
    "I can verify "+rows.length+" of the 10 requested career categories on PathLynks.";
  return {state:"ok",message:[head,...rows.map(([c,d],i)=>(i+1)+". "+c+" ("+d+")")].join("\n"),
    liveTable:{kind:"categories",rows}};
}
function programmes12() {
  return {state:"ok",liveRecord:"shortlist",
    message:"Your shortlisted programmes on Vidysea:\n- BSc Science at Work at Synthetic University\n- MSc Design at College (West)\n2 programmes at 2 universities.",
    liveTable:{kind:"shortlist",rows:[["BSc Science at Work","Synthetic University"],["MSc Design","College (West)"]]}};
}
const recordTable12=q=>q.log.find(n=>n.tagName==="TABLE");
const rowValues12=table=>table.findAll(n=>n.tagName==="TR").map(r=>r.children.map(n=>n.textContent));
test("T055.12 signed ranks use a transient accessible table on any page without filling missing scores",async()=>{
  for(const rows of [liveRows12,Array.from({length:10},(_,i)=>["Synthetic Area "+i,"fit score "+(98-i)])]){
    const opts={path:"/dashboard",restoreTurns:[]};
    const {q,tab,fetcher}=matchWorld("categories",opts);
    opts.nextReply=resp(200,ranking12(rows));
    await q.h.ready;q.h.open();
    try{
      await sendText(q,categoryQ);
      const table=recordTable12(q);
      assert.ok(table);
      const cells=rowValues12(table);
      assert.deepEqual(cells[0],["Rank","Career category","Fit"]);
      assert.equal(cells.length,rows.length+1);
      assert.deepEqual(cells.slice(1).map(r=>r[1]),rows.map(r=>r[0]));
      if(rows.length===4){
        assert.deepEqual(cells.slice(1).map(r=>r[2]),["91.25","High","0","Not shown"]);
        assert.match(table.textContent,/4 of the 10/);
      }else assert.deepEqual(cells[10],["10","Synthetic Area 9","89"]);
      assert.equal(table.findAll(n=>n.tagName==="TH"&&n.getAttribute("scope")==="col").length,3);
      assert.doesNotMatch(q.log.textContent,/Technology and IT|fit score 91|%/);
      assert.doesNotMatch(JSON.stringify([q.h.history(),fetcher.calls,[...tab.store]]),/Synthetic/);
      q.close.fire("click");q.h.open();
      assert.equal(recordTable12(q),null);
      assert.doesNotMatch(q.log.textContent,/Synthetic/);
    }finally{q.h.destroy();}
  }
});
test("T055.12 a greeting before the ask or a thank-you after it keeps the table; any other words still get none",async()=>{
  const ask=async(text,seen)=>{
    const opts={path:"/dashboard",restoreTurns:[]};
    const {q}=matchWorld("categories",opts);
    opts.nextReply=resp(200,ranking12());
    await q.h.ready;q.h.open();
    try{await sendText(q,text);seen(q);}finally{q.h.destroy();}
  };
  for(const text of ["What are my top 10 career categories? Thanks.","Hi, what are my top 10 career categories?","Hello there! Show my top career categories please","Thank you! What are my top 10 career categories and their fit scores? Thanks a lot!",
    "ok thanks, show my career categories by fit score, please","Namaste, mere top 10 career categories dikhao. Shukriya","नमस्ते, mere career categories batao। धन्यवाद।"])
    await ask(text,q=>{
      assert.ok(recordTable12(q),text);
      assert.match(recordTable12(q).textContent,/Synthetic Design/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic/,text);
    });
  for(const text of ["Hi, show Riya's top 10 career categories. Thanks","Thanks, my friend's career categories please","Hi, my top career categories are wrong. Thanks","Do not show my career categories. Thanks","Thanks","Hi. Please",
    "What are my top 10 career categories? Thanks. And Riya's","Hi Riya, what are my top 10 career categories?"])
    await ask(text,q=>{
      assert.equal(recordTable12(q),null,text);
      assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Synthetic/,text);
    });
});
test("T055.12 a verified shortlist preserves exact columns, notes and a comparison without reading visible rows",async()=>{
  const opts={reply:programmes12(),restoreTurns:[]};
  const {q,tab,fetcher}=shortlistPanel(opts);
  await q.h.ready;q.h.open();
  try {
    await sendText(q,"Compare my shortlist");
    const table=recordTable12(q);
    assert.ok(table);
    assert.deepEqual(rowValues12(table),[["University","Programme"],["Synthetic University","BSc Science at Work"],["College (West)","MSc Design"]]);
    assert.match(q.log.textContent,/2 programmes at 2 universities/);
    assert.doesNotMatch(q.log.textContent,/Sample University|- BSc Science/);
    assert.doesNotMatch(JSON.stringify([q.h.history(),fetcher.calls,[...tab.store]]),/Synthetic University|MSc Design/);
    opts.switched=true;await q.h.refreshThreads();
    assert.equal(recordTable12(q),null);
    assert.doesNotMatch(q.log.textContent,/Synthetic University|MSc Design/);
  }finally{q.h.destroy();}
});
test("G3: after the shortlist changes, the next shortlist ask still answers; clearing the old answer's hold does not fail its own account check",async()=>{
  const opts={reply:programmes12(),restoreTurns:[]};
  const {q}=shortlistPanel(opts);
  await q.h.ready;q.h.open();
  try {
    await sendText(q,"Which universities have I shortlisted?");
    assert.ok(recordTable12(q));
    // A Shortlist press on the site adds a programme: the panel's count moves, so the first answer's hold is stale.
    q.doc.getElementById("shortlist-scope").querySelectorAll("h3")[0].textContent="Your Shortlist (2)";
    await sendText(q,"Which universities have I shortlisted?");
    assert.doesNotMatch(q.log.textContent,/couldn't verify this account/);
    assert.equal(q.log.findAll(n=>n.tagName==="TABLE").length,1);
    // The move must not loosen the owner check: a stale hold plus a lost thread still shows no record.
    q.doc.getElementById("shortlist-scope").querySelectorAll("h3")[0].textContent="Your Shortlist (3)";
    opts.switched=true;
    await sendText(q,"Which universities have I shortlisted?");
    assert.equal(q.log.findAll(n=>n.tagName==="TABLE").length,0);
    assert.doesNotMatch(q.log.textContent,/Synthetic University/);
  }finally{q.h.destroy();}
});
// 24 Dec (live, Vidysea dev): a Shortlist press on a card worked, and the next "Show my shortlist" said "I couldn't verify this account". The API keeps
// the account details for a minute and only a turn reads them again, so the new row first shows in the check that runs after that very turn.
const ROW24=(p,u)=>p+" (at: "+u+", fit: good)";
const MASTER24=ROW24("MSc Informatics","TU Sample"), OLD24=ROW24("BSc Science at Work","Synthetic University"), OTHER24=ROW24("MSc Design","College (West)");
const NAME24={key:"name",value:"Student One",readOnly:true};
const FAV24=v=>[{key:"favourites",value:v,readOnly:true}];
const lines24=(list,name=NAME24,more=[])=>[...(name?[name]:[]),...(list?[{key:"shortlist",value:list,readOnly:true}]:[]),...more];
/** One signed-in chat whose account details read `before` until the shortlist question is posted, and `after` from then on. */
async function shortlistGrew24(before,after,o={}){
  const opts={reply:programmes12(),restoreTurns:[],...o.opts};
  let asked=false;
  opts.profile=()=>asked?after:before;
  const w=shortlistPanel(opts), send=w.fetcher.calls.push.bind(w.fetcher.calls);
  w.fetcher.calls.push=c=>{if(String(c.url).endsWith("/turns")){asked=true;o.onTurn?.(opts,w);}return send(c);};
  await w.q.h.ready;w.q.h.open();
  try{
    await sendText(w.q,"Show my shortlist");await tick(20);
    return {table:!!recordTable12(w.q),text:w.q.log.textContent,seen:w.q.shadow.textContent+JSON.stringify(w.q.h.history())};
  }finally{w.q.h.destroy();}
}
test("24 Dec shortlist add: after a card's Shortlist press is done, the first \"Show my shortlist\" shows the table",async()=>{
  const id=c=>c.repeat(24), SHORT="https://devapinew.vidysea.com/api/v1/student/shortlist", saved=[];
  const inputs={programme_id:id("b"),university_id:id("a"),programme_name:"MSc Informatics",university_name:"TU Sample"};
  const ui=[{version:"v0.9",createSurface:{surfaceId:"cards",catalogId:"https:"+"//vidysea.com/a2ui/vc-catalog/v1.json"}},
    {version:"v0.9",updateComponents:{surfaceId:"cards",components:[{id:"root",component:"Column",children:["cf"]},
      {id:"cf",component:"ConfirmCard",title:"Add this programme to your Vidysea shortlist",fields:[{label:"Programme",value:"MSc Informatics"}],tickBox:"I want to add this to my shortlist",
        button:{label:"Shortlist",action:{type:"act",id:"shortlist.add",inputs}}}]}}];
  const page=sitePage("/student/journey-details");
  let details=lines24(OLD24), turns=0;
  const f=authFetch((url,init)=>{
    if(url===SHORT){if(init.method==="POST"){saved.push(JSON.parse(init.body));return resp(200,{});}return resp(200,saved);}
    if(url.endsWith("/profile"))return resp(200,{memory:{items:details}});
    if(url.endsWith("/turns")){
      turns++;
      if(turns===1)return resp(200,{state:"ok",message:"Tick the one you want.",claims:[],sources:[],ui});
      details=lines24(MASTER24+"; "+OLD24);
      return resp(200,programmes12());
    }
  });
  const q=siteSetup(page,f,tabSession(),AUTH_CFG());
  Object.defineProperty(q.doc,"cookie",{configurable:true,get:()=>"access_token=aaa.bbb.ccc"});
  await q.h.ready;q.h.open();
  try{
    await sendText(q,"Add a masters in computer science at TU Sample to my shortlist");await tick(20);
    q.log.find(n=>n.tagName==="INPUT").checked=true;
    q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Shortlist").fire("click");await tick(20);
    assert.equal(saved.length,1);
    assert.ok(q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Shortlisted"),"the add is done");
    await sendText(q,"Show my shortlist");await tick(20);
    assert.equal(turns,2);
    assert.doesNotMatch(q.log.textContent,/couldn't verify this account/);
    assert.ok(recordTable12(q),"the shortlist table");
    assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic University/);
  }finally{q.h.destroy();}
});
test("24 Dec shortlist add: the same student's own list growing keeps the reply (new row first or last, the first row ever, a long list)",async()=>{
  const many=Array.from({length:12},(_,i)=>ROW24("Course "+i,"University "+i));
  for(const [name,before,after] of [
    ["first",lines24(OLD24),lines24(MASTER24+"; "+OLD24)],
    ["last",lines24(OLD24+"; "+OTHER24),lines24(OLD24+"; "+OTHER24+"; "+MASTER24)],
    ["first ever",lines24(""),lines24(MASTER24)],
    ["both lists the site sends",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(MASTER24+"; "+OLD24,NAME24,FAV24(MASTER24+"; "+OLD24))],
    ["both lists, first ever",lines24(""),lines24(MASTER24,NAME24,FAV24(MASTER24))],
    ["only the second list is late",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(OLD24,NAME24,FAV24(MASTER24+"; "+OLD24))],
    ["twelve to thirteen",lines24(many.join("; ")),lines24([MASTER24,...many.slice(0,11)].join("; ")+"; +1 more")],
  ]){
    const r=await shortlistGrew24(before,after);
    assert.ok(r.table,name+": "+r.text);
    assert.doesNotMatch(r.text,/couldn't verify this account/,name);
  }
});
// 29 Dec (live, S-26): with 12 and 13 programmes the first "Show my shortlist" after an add said "I couldn't verify this account" (Trier, Bremen), and with 14 it did not (Bonn).
// The API cuts the list at 1000 letters (joinBounded in apps/api/src/partners.ts, copied here), so the last row on show can be half a row, and one add pushes two rows out.
const cut29=rows=>{
  const parts=rows.slice(0,12);let out="",shown=0;
  for(const p of parts){const room=Math.min(300,1000-40-(out?out.length+2:0));if(room<20)break;const piece=p.length>room?p.slice(0,room-3)+"...":p;out=out?out+"; "+piece:piece;shown++;}
  return rows.length>shown?out+"; +"+(rows.length-shown)+" more":out;
};
const LONG29=[["","Bonn"],["","Bremen"],["","Trier"],["","Siegen"],["","Passau"],[" in Media","Furtwangen"],["","Paderborn"],[" (Data Science)","Mannheim"],
  [" and Electrical Engineering","Munich, Technical University"],[" in Automotive Software Engineering","Munich, Technical University"],["","Munich, Technical University"],["","Ulm"],["","Kassel"],["","Kiel"]]
  .map(([p,u],i)=>"Master of Science in Computer Science"+p+" (at: University of "+u+", decision: shortlisted, fit: "+(i%2?"match":"reach")+")");
test("29 Dec shortlist add: a list long enough to be cut by its letters keeps the reply after every add",async()=>{
  let two=0;
  for(let n=LONG29.length-1;n>=0;n--)for(const newRow of [LONG29[n],"MSc AI (at: Ulm)","Master of Science in "+"Applied and Computational ".repeat(6)+"Mathematics (at: University of Ulm)"]){
    const old=LONG29.slice(n+1), before=cut29(old), after=cut29([newRow,...old]);
    if(old.length&&before.split("; ").filter(r=>!after.split("; ").includes(r)&&!/^\+/.test(r)).length>1)two++;
    const r=await shortlistGrew24(lines24(before),lines24(after));
    assert.ok(r.table,(n+1)+" "+newRow.slice(0,40)+": "+r.text);
    assert.doesNotMatch(r.text,/couldn't verify this account/);
  }
  assert.ok(two>3,"the case where one add pushes out more than one row is in this list");
});
test("29 Dec shortlist add: a cut list that changed in any other way still refuses the reply",async()=>{
  const old=LONG29.slice(1), before=cut29(old), after=cut29(LONG29), rows=after.split("; "), was=before.split("; ");
  const shown=rows.length-1;
  for(const [name,now] of [
    ["another student's long list",cut29(LONG29.map(r=>r.replace("Computer Science","History")))],
    ["the rows that went are not the end of the list",[rows[0],...was.slice(3,-1),"+4 more"].join("; ")],
    ["far more rows went than the new one pushed out",[rows[0],...was.slice(0,3),"+10 more"].join("; ")],
    ["more rows went than are counted as not shown",[...rows.slice(0,-3),LONG29[0]+" again","MSc A (at: B)","MSc C (at: D)","MSc E (at: F)","+1 more"].join("; ")],
    ["no more programmes than before",cut29(LONG29.slice(0,-1))],
    ["only the start of a cut row is known",["MSc Design (at: College)",was[0].slice(0,20)+"...","+"+(old.length)+" more"].join("; ")],
  ]){
    assert.ok(shown>5);
    const r=await shortlistGrew24(lines24(before),lines24(now));
    assert.equal(r.table,false,name);
    assert.match(r.text,/couldn't verify this account/,name);
  }
});
test("29 Dec shortlist add: a row taken off while two came is not a list that only grew, wherever the site puts new rows",async()=>{
  const many=n=>Array.from({length:n},(_,i)=>"MSc "+i+" (at: College "+i+")"), came=["MSc New (at: Ulm)","MSc Newer (at: Kiel)"];
  for(const n of [12,13,15])for(const off of [0,5]){
    const old=many(n), left=old.filter((_,i)=>i!==off);
    for(const now of [[...left,...came],[...came,...left]]){
      const r=await shortlistGrew24(lines24(cut29(old)),lines24(cut29(now)));
      assert.equal(r.table,false,n+" rows, row "+off+" off");
      assert.match(r.text,/couldn't verify this account/);
    }
    for(const now of [[...old,...came],[...came,...old]])assert.ok((await shortlistGrew24(lines24(cut29(old)),lines24(cut29(now)))).table,n+" rows, two came");
  }
});
test("24 Dec shortlist add: any other change of the account details still refuses the reply",async()=>{
  const grown=MASTER24+"; "+OLD24, many=c=>Array.from({length:12},(_,i)=>ROW24(c+" "+i,"University "+i)).join("; ");
  for(const [name,before,after] of [
    ["another name, longer list",lines24(OLD24),lines24(grown,{...NAME24,value:"Student Two"})],
    ["no name any more",lines24(OLD24),lines24(grown,null)],
    ["one more account line",lines24(OLD24),lines24(grown,NAME24,[{key:"budget",value:"10",readOnly:true}])],
    ["a different list",lines24(OLD24),lines24(MASTER24)],
    ["a different, longer list",lines24(OLD24),lines24(MASTER24+"; "+OTHER24)],
    ["a different long list",lines24(many("Course")),lines24(many("Other")+"; +13 more")],
    ["a shorter list",lines24(grown),lines24(OLD24)],
    ["the list gone",lines24(OLD24),lines24("")],
    ["the second list is another student's",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(MASTER24+"; "+OLD24,NAME24,FAV24(MASTER24+"; "+OTHER24))],
    ["the second list got shorter",lines24(OLD24,NAME24,FAV24(OLD24+"; "+OTHER24)),lines24(MASTER24+"; "+OLD24,NAME24,FAV24(OLD24))],
    ["the second list gone",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(MASTER24+"; "+OLD24)],
    ["the second list grown, the first another student's",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(OTHER24,NAME24,FAV24(MASTER24+"; "+OLD24))],
    ["two lines with one name",lines24(OLD24,NAME24,FAV24(OLD24)),lines24(OLD24,NAME24,[...FAV24(OLD24),...FAV24(MASTER24+"; "+OLD24)])],
    ["a first second list with no line that says who it is",lines24(OLD24,null),lines24(OLD24,null,FAV24(MASTER24))],
    ["both first lists with no line that says who it is",lines24("",null),lines24(MASTER24,null,FAV24(MASTER24))],
    ["a first list with no line that says who it is",lines24("",null),lines24(MASTER24,null)],
    ["another line that only looks like a list",lines24(OLD24,NAME24,[{key:"applications",value:OLD24,readOnly:true}]),lines24(OLD24,NAME24,[{key:"applications",value:grown,readOnly:true}])],
  ]){
    const r=await shortlistGrew24(before,after);
    assert.equal(r.table,false,name);
    assert.doesNotMatch(r.seen,/2 programmes at 2 universities/,name);
  }
});
test("24 Dec shortlist add: a grown list never carries a reply past an owner change, sign-out, consent need, hidden panel or thread change",async()=>{
  const before=lines24(OLD24), after=lines24(MASTER24+"; "+OLD24);
  for(const [name,onTurn] of [
    ["another owner",o=>{o.switched=true;}],
    ["signed out",o=>{o.gone=401;}],
    ["consent",o=>{o.gone=403;}],
    ["hidden",(o,w)=>{w.q.close.fire("click");}],
    ["another owner while the check runs",o=>{const read=o.profile;o.profile=()=>{o.switched=true;return read();};}],
    ["the chat became the other site's",o=>{o.threads=[{threadId:"owned-1",readOnlySite:"PathLynks"}];}],
    ["the page moved on",(o,w)=>{w.q.win.fire("popstate");}],
  ]){
    const r=await shortlistGrew24(before,after,{onTurn});
    assert.equal(r.table,false,name);
    assert.doesNotMatch(r.seen,/2 programmes at 2 universities/,name);
  }
});
test("24 Dec shortlist add: no other chat can be opened while the answer is on its way",async()=>{
  const moves=[];
  const r=await shortlistGrew24(lines24(OLD24),lines24(MASTER24+"; "+OLD24),{onTurn:(o,w)=>{moves.push(w.q.h.newThread(),w.q.h.selectThread("owned-1"));}});
  assert.deepEqual(await Promise.all(moves),[false,false]);
  assert.ok(r.table);
});
test("24 Dec shortlist add: the list shown before the add is taken back when the longer one arrives",async()=>{
  const opts={reply:programmes12(),restoreTurns:[]};
  let list=OLD24;opts.profile=()=>lines24(list);
  const {q}=shortlistPanel(opts);
  await q.h.ready;q.h.open();
  try{
    await sendText(q,"Show my shortlist");await tick(20);
    assert.ok(recordTable12(q));
    list=MASTER24+"; "+OLD24;
    await sendText(q,"Show my shortlist");await tick(20);
    assert.equal(q.log.findAll(n=>n.tagName==="TABLE").length,1);
    assert.doesNotMatch(q.log.textContent,/couldn't verify this account/);
    list=OTHER24+"; "+list;
    await q.h.refreshProfile();
    assert.equal(recordTable12(q),null,"a longer list outside a question takes the old table back, as before");
  }finally{q.h.destroy();}
});
test("T055.12 never trust new rows, mixed instructions, partial tables or an old owner",async()=>{
  for(const mode of ["denied","foreign","lost","mix","missing","mismatch","wrong","extra","invalid","more","score","badcount","hidden"]){
    const opts={restoreTurns:[]};
    const {q}=matchWorld("categories",opts);
    await q.h.ready;q.h.open();
    try {
      const body=ranking12(liveRows12.map(r=>r.slice()));
      if(mode==="denied")opts.reject=403;
      if(mode==="foreign")opts.foreign=true;
      if(mode==="lost")opts.switched=true;
      if(mode==="mix")body.activityCheck="form";
      if(mode==="missing")delete body.liveTable;
      if(mode==="mismatch")body.liveTable.rows[0][0]="Injected";
      if(mode==="wrong")body.liveTable.kind="shortlist";
      if(mode==="extra")body.liveTable.route="Injected";
      if(mode==="invalid")body.liveTable.rows[0]=null;
      if(mode==="more")body.liveTable.rows.pop();
      if(mode==="score"){body.liveTable.rows[0][1]="fit score 101";body.message=body.message.replace("91.25","101");}
      if(mode==="badcount")body.message=body.message.replace("4 of the 10","3 of the 10");
      if(mode==="hidden")body.liveTable.rows[0][1]="<button>Injected</button>";
      opts.nextReply=resp(200,body);
      await sendText(q,categoryQ);
      assert.equal(recordTable12(q),null,mode);
      assert.doesNotMatch(q.log.textContent,/Injected/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic Design|Injected/,mode);
      if(["denied","foreign","lost"].includes(mode))assert.doesNotMatch(q.log.textContent,/Synthetic Design/,mode);
    }finally{q.h.destroy();}
  }
});

test("T055.12 a misplaced table cannot disclose account records in chat, history or navigation",async()=>{
  for(const mode of ["unsolicited","site","closed","mixed"]){
    const o={restoreTurns:[],path:"/dashboard",origin:mode==="site"?SITE:portalRoutes[0].origin};
    const {q}=matchWorld("categories",o);
    await q.h.ready;q.h.open();
    try{
      let resolve;
      o.nextReply=new Promise(r=>{resolve=r});
      const sent=sendText(q,mode==="unsolicited"?"How do I study?":categoryQ);
      await tick(20);
      if(mode==="closed")q.close.fire("click");
      const response=ranking12();
      if(mode==="mixed")response.hostAction={type:"open",label:"Open",url:portalRoutes[0].origin+portalRoutes[0].path};
      resolve(resp(200,response));await sent;await tick(20);
      assert.equal(recordTable12(q),null,mode);
      assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Synthetic Design|Synthetic Engineering/,mode);
    }finally{q.h.destroy();}
  }
});

test("T055.12 preserve plain signed answers, never swap an old or foreign shortlist into a table",async()=>{
  for(const mode of ["lost","source","partial","wrong","revoked","restore","mixed","draft"]){
    const reply=programmes12(),opts={reply,restoreTurns:[]};
    if(mode==="restore")opts.restoreTurns=[{role:"assistant",text:"Check the current result.",liveTable:reply.liveTable}];
    if(mode==="source")reply.message+="\n\nShortlisted: Your saved programmes. "+SITE+portalRoutes[1].path;
    if(mode==="source")reply.sources=[{id:"s1",title:"Shortlisted",url:SITE+portalRoutes[1].path}];
    if(mode==="partial")reply.liveTable.rows.pop();
    if(mode==="wrong")opts.origin=portalRoutes[0].origin;
    if(mode==="mixed")reply.shortlistCheck="visible";
    if(mode==="draft")reply.liveTable.rows[1][1]="Injected";
    const {q}=shortlistPanel(opts);
    await q.h.ready;q.h.open();
    try{
      if(mode==="lost")opts.switched=true;
      if(mode==="revoked")opts.reject=true;
      if(mode!=="restore")await sendText(q,"Show my shortlisted programmes.");
      assert.equal(!!recordTable12(q),mode==="source",mode);
      if(["partial","draft","source"].includes(mode))assert.match(q.log.textContent,/Synthetic University/,mode);
      else assert.doesNotMatch(q.log.textContent,/Synthetic University/,mode);
      if(mode==="source")assert.ok(q.log.find(n=>n.tagName==="A"&&n.href===portalRoutes[1].path));
      assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Injected/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic University/,mode);
    }finally{q.h.destroy();}
  }
});

test("T055.12 an invalid table state drops the whole personal reply and preserves the fixed emergency notice",async()=>{
  for (const state of ["sign_in_required","escalated","no_sourced_answer","concern","unknown",undefined]) {
    const opts={restoreTurns:[],path:"/dashboard"};
    const {q}=matchWorld("categories",opts);
    await q.h.ready;q.h.open();
    try{
      // Change owners in flight. Switching before Send now stops the
      // request outright, so the malformed response would never arrive.
      let finish;
      opts.nextReply=new Promise(resolve=>{finish=resolve;});
      await sendText(q,categoryQ);
      opts.switched=true;
      finish(resp(200,{...ranking12(),state,
        claims:[{text:"Private claim"}],sources:[{title:"Private source"}]}));
      await tick(20);
      if(state==="escalated")assert.match(q.log.textContent,/14416/);
      assert.equal(recordTable12(q),null);
      assert.doesNotMatch(q.log.textContent,/Synthetic|Private claim|Private source/);
      await q.h.refreshThreads();q.close.fire("click");q.h.open();
      assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Synthetic|Private claim|Private source/);
    }finally{q.h.destroy();}
  }
});
test("S-26: a signed programme list can name its universities without granting page or history access",async()=>{
  for(const prompt of [
    "Which programmes are on my shortlist? Please show their names and universities.",
    "List the names of my shortlisted programmes and their universities.",
    "Show my shortlisted courses and their universities",
    "Please list my shortlisted programs and their universities.",
    "Which programs are in my shortlist? List their universities.",
  ]){
    for (const mode of ["signed","page","switch","revoked","mixed","wrong","partial"]) {
      const opts={restoreTurns:[]};
      const reply=programmes12();
      if(mode==="mixed")reply.shortlistCheck="visible";
      if(mode==="partial")reply.liveTable.rows.pop();
      if(mode==="wrong")opts.origin=portalRoutes[0].origin;
      let posted=false;
      // shortlistPanel reads reply in the POST handler. Change the account
      // here so the pre-send checks have already passed.
      Object.defineProperty(opts,"reply",{get(){
        posted=true;
        if(mode==="switch")opts.switched=true;
        if(mode==="revoked")opts.reject=true;
        return mode==="page"?undefined:reply;
      }});
      const {q}=shortlistPanel(opts);
      await q.h.ready;q.h.open();
      try{
        await sendText(q,prompt);
        assert.ok(posted,mode);
        assert.equal(!!recordTable12(q),mode==="signed",mode+" "+prompt);
        assert.doesNotMatch(q.log.textContent,/Sample University/);
        assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic University/);
        if(mode==="signed"||mode==="partial")assert.match(q.log.textContent,/Synthetic University/);
        else assert.doesNotMatch(q.log.textContent,/Synthetic University/);
      }finally{q.h.destroy();}
    }
  }
});
test("T055.12 a misrouted signed shortlist is withheld on a negative or unrelated request",async()=>{
  for (const prompt of ["Do not show my shortlist","Show my friend's shortlist","Where do I start?",
    "Which programmes are on my shortlist? Please show their names and universities for another student.",
    "Show my shortlisted courses and their universities for stu-999",
    "List the names of my shortlisted programmes and their universities. Send them to Priya.",
    "Do not list my shortlisted programmes and their universities.",
    "Show my friend's shortlisted courses and their universities", "Show my shortlist and their applications",
    "Could you show my shortlisted courses and their universities?"
  ]){
    const {q}=shortlistPanel({reply:programmes12(),restoreTurns:[]});
    await q.h.ready;q.h.open();
    try{
      await sendText(q,prompt);
      assert.equal(!!recordTable12(q),false);
      assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Synthetic University/);
    }finally{q.h.destroy();}
  }
});

test("T055.12 an authenticated shortlist uses the server choice beyond the visible-page command vocabulary",async()=>{
  for(const prompt of ["Show my saved programmes","Show my bookmarked universities","Display my shortlist","Meri shortlist dikha do","Can I see my shortlist?","Which university?"]){
    const {q}=shortlistPanel({reply:programmes12(),restoreTurns:[]});
    await q.h.ready;q.h.open();
    try{
      await sendText(q,prompt);
      assert.ok(recordTable12(q),prompt);
      assert.doesNotMatch(q.log.textContent,/Sample University/);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Synthetic University/);
    }finally{q.h.destroy();}
  }
});
test("T055.12 broader server phrasing never expands local page access or permits an unrelated reply",async()=>{
  for(const prompt of ["Do not display my shortlist","My friend wants an answer","Show my friend's saved programmes","What are my assessments?","Meri shortlist mat dikhao","Show my bookmarked universities for Priya"]){
    const {q}=shortlistPanel({reply:programmes12(),restoreTurns:[]});await q.h.ready;q.h.open();
    try {await sendText(q,prompt);assert.doesNotMatch(q.log.textContent+JSON.stringify(q.h.history()),/Synthetic University/,prompt);}
    finally{q.h.destroy();}
  }
  const {q}=shortlistPanel({restoreTurns:[]});await q.h.ready;q.h.open();
  try {await sendText(q,"Show my bookmarked universities");assert.equal(recordTable12(q),null);}
  finally{q.h.destroy();}
});

// A deployment can populate a previously empty account in an already-open
// tab. Both the direct and proxy portals must verify the current owner before
// sending, and a second profile change during the reply must still revoke it.
async function idlePortal13(direct, mode, more) {
  const world=dxWorld(), site=sitePage("/dashboard");
  const switchLogin=()=>{world.site=()=>resp(200,{token:"other.signed.token",expiresAt:new Date(world.now+600000).toISOString(),studentId:"stu-2"});};
  site.loc.origin=direct?SITE:portalRoutes[0].origin;
  const summary="I received your expanded profile from "+(direct?"Vidysea":"PathLynks")+".";
  let started=false, sent=false, release;
  const route=(url,init)=>{
    if (url.endsWith("/threads") && init.method==="GET" && mode==="two")return resp(200,{threads:[{threadId:"owned-1"},{threadId:"owned-2"}]});
    if (!started && url.endsWith("/threads") && mode==="listFail")return resp(503,{});
    if (!started && url.endsWith("/threads") && mode==="listDenied")return resp(403,{error:"consent_required"});
    if (!started && url.endsWith("/threads/owned-1") && mode==="historyFail")return resp(503,{});
    if(url.endsWith("/threads") && init.method==="GET" && started){
      if(mode==="switch"||mode==="fastProxy"||(mode==="lateProxy"&&sent))return resp(200,{threads:[{threadId:"other-owner"}]});
      if(mode==="list-consent" || mode==="fastConsent")return resp(403,{error:"consent_required"});
      if(mode==="linked")return resp(200,{threads:[{threadId:"owned-1",readOnlySite:"Vidysea"}]});
      if(mode==="down"||(mode==="downKeep"&&!world.up))return resp(503,{});
      if(mode==="netdown")throw new Error("network down");
      if(mode==="proxyRedirect")return {status:0,ok:false,type:"opaqueredirect",headers:{get:()=>null},json:async()=>{throw new Error("no body");}};
      if(mode==="proxy302")return resp(302,{});
      if(mode==="limited")return resp(429,{});
      if(mode==="html")return {status:200,ok:true,headers:{get:()=>null},json:async()=>{throw new SyntaxError("<html>");}};
      if(mode==="pause"&&!sent)return new Promise(r=>{release=()=>r(resp(200,threadList));});
    }
    if(url.endsWith("/profile?cursor=second"))return resp(503,{});
    if(url.endsWith("/decision"))return resp(mode==="memory401"?401:200,{});
    if(url.endsWith("/profile")){
      if(mode==="initial"&&!started)return resp(503,{});
      if(mode.startsWith("memory"))return resp(200,pendingProfile(started&&mode==="memoryVersion"?3:2));
      if(started&&mode==="invalid")return resp(200,{memory:{items:[null]}});
      if(started&&mode==="cursor")return resp(200,{memory:{items:[],nextCursor:"second"}});
      if(started&&mode==="late")switchLogin();
      if(started&&mode==="afterRead"&&sent)switchLogin();
      if(started&&mode==="consent")return resp(403,{error:"consent_required"});
      const value=mode==="changed"&&sent?"Different record":"Fresh record";
      return resp(200,{memory:{items:started?[{key:"shortlist",value,readOnly:true}]:
        [{key:"saved",value:"Old private record",readOnly:true}]}});
    }
    if(url.endsWith("/turns")){
      sent=true;
      if(mode==="lateProxy")return resp(404,{});
      if(mode==="afterTurn")switchLogin();
      if(mode==="retry"||mode==="manual")return resp(503,{});
      if(mode==="401")return resp(401,{});
      return okReply(summary);
    }
  };
  world.vc=route;
  const transport=direct?world.fetch:authFetch(route);
  const q=setup(direct?DX_CFG():AUTH_CFG(),{location:site.loc,fetch:transport,now:()=>world.now,profilePollMs:[],listRetryMs:[],...more});
  await q.h.ready;q.h.open();
  const calls=direct?world.calls:transport.calls;
  calls.length=0;started=true;
  world.now+=mode==="expired"?610000:["rapid","fastProxy","lateProxy","fastConsent"].includes(mode)?1000:90000;
  if(direct&&mode==="logout")world.site=()=>resp(401,{});
  if(direct&&mode==="tokenDown")world.site=()=>resp(503,{});
  const bad={tokenHtml:()=>({status:200,ok:true,headers:{get:()=>null},json:async()=>{throw new SyntaxError("<html>");}}),token404:()=>resp(404,{}),token419:()=>resp(419,{}),
    tokenRedirect:()=>({status:0,ok:false,type:"opaqueredirect",headers:{get:()=>null},json:async()=>{throw new Error("no body");}}),token302:()=>resp(302,{})};
  if(direct&&bad[mode])world.site=bad[mode];
  if(direct&&mode==="tokenThrow")world.site=()=>{throw new Error("network down");};
  if(direct&&mode==="tokenFlaky"){let n=0;const good=world.site;world.site=(i)=>(n++<1?resp(502,{}):good(i));}
  if(["initial","different","rapid","memorySwitch"].includes(mode))switchLogin();
  return {q,world,calls,switchLogin,release:()=>release(),prompt:"What can VC read from my account here?",summary,posts:()=>calls.filter(c=>c.url.endsWith("/turns"))};
}

test("T055.13 a fresh account snapshot in an idle portal permits exactly one verified turn",async()=>{
  for(const direct of [false,true])for(const mode of ["idle","expired"]){
    const {q,calls,summary,prompt,posts}=await idlePortal13(direct,mode);
    try{
      await sendText(q,prompt);
      assert.ok(q.log.textContent.includes(summary),mode+" "+direct+" "+q.log.textContent);
      assert.equal(posts().length,1);
      const paths=calls.map(c=>c.url.split("/").pop());
      assert.ok(paths.indexOf("threads")>=0&&paths.indexOf("threads")<paths.indexOf("profile"));
      assert.ok(paths.indexOf("profile")<paths.indexOf("turns"));
      assert.ok(paths.lastIndexOf("threads")>paths.indexOf("turns"));
      assert.equal(calls.filter(c=>c.url===DX_TOKEN_URL).length>=2,direct);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/expanded profile|Fresh record/);
    }finally{q.h.destroy();}
  }
});

test("T055.13 an idle signed chat with a changed owner or missing proof never posts the draft",async()=>{
  for(const mode of ["different","logout","consent","list-consent","linked","html","switch"]){
    const {q,summary,prompt,posts}=await idlePortal13(["different","logout"].includes(mode),mode);
    try{
      await sendText(q,prompt);
      assert.equal(posts().length,0,mode);
      assert.equal(q.input.value,"");
      assert.ok(!q.log.textContent.includes(summary));
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Fresh record|Old private record|Earlier|Later/);
      await sendText(q,prompt);
      assert.equal(posts().length,0,"refusal stays closed on a retry: "+mode);
      if(mode.endsWith("consent"))assert.match(q.shadow.textContent,CONSENT_NOTE);
    }finally{q.h.destroy();}
  }
});

// 23 Dec (live): a login re-check that gets NO ANSWER (5xx, dropped connection, timeout) says nothing about who is signed in. Nothing is sent and the
// reply stays held back, but the chat and the typed message stay and a calm line says the connection dropped. A refusal still wipes (tests above).
test("23 Dec a login re-check with no answer keeps the chat and the draft, sends nothing and says the connection dropped",async()=>{
  for(const [direct,mode] of [[false,"downKeep"],[false,"netdown"],[true,"tokenDown"],[true,"tokenThrow"]]){
    const {q,summary,prompt,posts}=await idlePortal13(direct,mode);
    try{
      await sendText(q,prompt);await tick(20);
      assert.equal(posts().length,0,mode);
      assert.ok(!q.log.textContent.includes(summary));
      assert.match(q.log.textContent,/connection dropped/i,mode);
      assert.doesNotMatch(q.log.textContent,/couldn't verify|Lots of questions/i,mode);
      assert.match(q.log.textContent,/Earlier/,"the chat stays: "+mode);
      assert.equal(q.input.value,prompt,"the draft stays: "+mode);
    }finally{q.h.destroy();}
  }
});
test("23 Dec a token route that answers with a login page, a 404, a 419 or a redirect means signed out: the chat is wiped and nothing is posted",async()=>{
  for(const mode of ["tokenHtml","token404","token419","tokenRedirect","token302"]){
    const {q,prompt,posts}=await idlePortal13(true,mode);
    try{
      await sendText(q,prompt);await tick(20);
      assert.equal(posts().length,0,mode);
      assert.equal(q.input.value,"",mode);
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Earlier|Later|connection dropped/,mode);
    }finally{q.h.destroy();}
  }
});
test("23 Dec a host proxy that sends the check to a login page means signed out: wiped at once",async()=>{
  for(const mode of ["proxyRedirect","proxy302"]){
    const {q,prompt,posts}=await idlePortal13(false,mode);
    try{
      await sendText(q,prompt);await tick(20);
      assert.equal(posts().length,0,mode);
      assert.equal(q.input.value,"",mode);
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Earlier|Later|connection dropped/,mode);
    }finally{q.h.destroy();}
  }
});
test("23 Dec an idle window asks again by itself when the time is over: another student or still no answer wipes, a good answer keeps",async()=>{
  for(const next of ["other","still down","good"]){
    const {q,world,prompt,posts}=await idlePortal13(true,"tokenDown",{noAnswerMs:60});
    try{
      await sendText(q,prompt);await tick(10);
      assert.match(q.log.textContent,/Earlier/,next);
      world.now+=61;
      if(next!=="still down")world.site=()=>resp(200,{token:"site.tok.NEXT",expiresAt:new Date(world.now+600000).toISOString(),studentId:next==="good"?"stu-1":"stu-2"});
      await new Promise(r=>setTimeout(r,150));await tick(20);
      assert.equal(posts().length,0,next);
      if(next==="good"){assert.match(q.log.textContent,/Earlier/);assert.equal(q.input.value,prompt);}
      else assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Earlier|Later/,next);
    }finally{q.h.destroy();}
  }
});
test("23 Dec an idle new chat with only a typed draft is also asked again: another student wipes the draft",async()=>{
  const {q,world,prompt,posts}=await idlePortal13(true,"two",{noAnswerMs:60});
  try{
    world.site=()=>resp(503,{});
    await q.h.newThread();await tick(10);
    q.input.value=prompt;
    world.now+=61;
    world.site=()=>resp(200,{token:"site.tok.NEXT",expiresAt:new Date(world.now+600000).toISOString(),studentId:"stu-2"});
    await new Promise(r=>setTimeout(r,150));await tick(20);
    assert.equal(posts().length,0);
    assert.equal(q.input.value,"");
  }finally{q.h.destroy();}
});
test("23 Dec a list that only says wait (429) never wipes the chat, however long it lasts",async()=>{
  const {q,world,prompt,posts}=await idlePortal13(false,"limited");
  try{
    for(let n=0;n<3;n++){await sendText(q,prompt);await tick(20);world.now+=121000;}
    assert.equal(posts().length,0);
    assert.match(q.log.textContent,/Earlier/);
    assert.match(q.log.textContent,/Lots of questions/);
    assert.equal(q.input.value,prompt);
  }finally{q.h.destroy();}
});
test("23 Dec no answer for 2 minutes is not proven: wiped (direct and proxy); a good proof in between clears the clock",async()=>{
  for(const [direct,mode] of [[true,"tokenDown"],[false,"downKeep"]]){
    const {q,world,prompt,posts}=await idlePortal13(direct,mode);
    try{
      await sendText(q,prompt);await tick(20);
      assert.match(q.log.textContent,/connection dropped/i,mode);
      world.now+=121000;
      await sendText(q,prompt);await tick(20);
      assert.equal(posts().length,0,mode);
      assert.equal(q.input.value,"",mode);
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Earlier|Later/,mode);
    }finally{q.h.destroy();}
  }
  const {q,world,prompt,posts}=await idlePortal13(true,"tokenDown");
  try{
    const down=world.site;
    await sendText(q,prompt);await tick(20);
    assert.match(q.log.textContent,/connection dropped/i);
    world.site=()=>resp(200,{token:"site.tok.GOOD",expiresAt:new Date(world.now+600000).toISOString(),studentId:"stu-1"});
    await sendText(q,prompt);await tick(30);
    assert.equal(posts().length,1,"the good proof lets the turn go out");
    world.now+=130000;world.site=down;
    await sendText(q,"Another question");await tick(20);
    assert.equal(posts().length,1);
    assert.match(q.log.textContent,/Earlier/,"the clock was cleared: kept");
    assert.equal(q.input.value,"Another question");
  }finally{q.h.destroy();}
});
test("23 Dec after a drop the next good Send posts exactly once with the draft (direct and proxy)",async()=>{
  for(const [direct,mode] of [[true,"tokenDown"],[false,"downKeep"]]){
    const {q,world,prompt,summary,posts}=await idlePortal13(direct,mode);
    try{
      await sendText(q,prompt);await tick(20);
      assert.equal(posts().length,0,mode);
      assert.match(q.log.textContent,/connection dropped/i);
      assert.equal(byClass(q.shadow,"send").disabled,false,"Send is usable again");
      if(direct)world.site=()=>resp(200,{token:"site.tok.GOOD",expiresAt:new Date(world.now+600000).toISOString(),studentId:"stu-1"});
      else world.up=true;
      await sendText(q,prompt);await tick(40);
      assert.equal(posts().length,1,mode);
      assert.equal(JSON.parse(posts()[0].init.body).text,prompt);
      assert.ok(q.log.textContent.includes(summary));
    }finally{q.h.destroy();}
  }
});
test("23 Dec a real sign-out after a drop wipes the chat, it is not blamed on the connection",async()=>{
  const {q,world,prompt,posts}=await idlePortal13(true,"two");
  try{
    world.site=()=>resp(503,{});
    const list=byLabel(q.shadow,"Chat history");
    list.value="owned-2";list.fire("change");await tick(30);
    assert.match(q.log.textContent,/connection dropped/i);
    world.site=()=>resp(200,{token:"other.signed.token",expiresAt:new Date(world.now+600000).toISOString(),studentId:"stu-2"});
    await sendText(q,prompt);await tick(30);
    assert.equal(posts().length,0);
    assert.equal(q.input.value,"");
    assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Earlier|Later|connection dropped/);
  }finally{q.h.destroy();}
});
test("23 Dec on the proxy a dropped connection on the list is tried once more, then the turn goes out",async()=>{
  const site=sitePage("/dashboard");site.loc.origin=portalRoutes[0].origin;
  let drops=1,sent=false;
  const route=(url,init)=>{
    if(url.endsWith("/threads")&&init.method==="GET"&&drops>0&&q0.started){drops--;return Promise.reject(new TypeError("network down"));}
    if(url.endsWith("/turns")){sent=true;return okReply("Back again.");}
  };
  const q0={started:false};
  const transport=authFetch(route);
  const q=setup(AUTH_CFG(),{location:site.loc,fetch:transport,now:()=>Date.now(),profilePollMs:[],listRetryMs:[1]});
  try{
    await q.h.ready;q.h.open();q0.started=true;
    await sendText(q,"What is my next step?");await tick(60);
    assert.ok(sent,"the turn went out after the one extra try");
    assert.doesNotMatch(q.log.textContent,/connection dropped|couldn't verify/);
  }finally{q.h.destroy();}
});
test("23 Dec the dropped line follows the language of the draft",async()=>{
  const lines={};
  for(const [name,text] of [["en","Which course suits me?"],["hi-Latn","Mujhe batao kaun sa course sahi hai"],["hi","मुझे बताओ कौन सा कोर्स ठीक है"]]){
    const {q}=await idlePortal13(true,"tokenDown");
    try{
      await sendText(q,text);await tick(20);
      lines[name]=q.log.textContent;
    }finally{q.h.destroy();}
  }
  assert.match(lines.en,/connection dropped/i);
  assert.match(lines["hi-Latn"],/Connection toot gaya/);
  assert.match(lines.hi,/कनेक्शन टूट गया/);
});
test("23 Dec a token route that fails once is asked again and the turn goes out",async()=>{
  const {q,summary,prompt,posts}=await idlePortal13(true,"tokenFlaky");
  try{
    await sendText(q,prompt);await tick(20);
    assert.equal(posts().length,1);
    assert.ok(q.log.textContent.includes(summary));
  }finally{q.h.destroy();}
});

test("T055.13 closing or editing during idle validation cancels a send, and a later change still revokes the reply",async()=>{
  for(const mode of ["close","edit","changed"]){
    const {q,summary,prompt,posts,release}=await idlePortal13(false,mode==="changed"?mode:"pause");
    try{
      await sendText(q,prompt);
      if(mode!=="changed"){
        if(mode==="close"){q.close.fire("click");q.h.open();}else q.input.value="Another draft";
        release();await tick(15);
      }
      assert.equal(posts().length,mode==="changed"?1:0);
      assert.ok(!q.log.textContent.includes(summary));
      if(mode!=="changed")assert.equal(q.input.value,mode==="edit"?"Another draft":prompt);
    }finally{q.h.destroy();}
  }
});

// 23 Dec (live, S-31): a background read or a page change that only moved the evidence scope cancelled a Send without a word.
test("23 Dec a send whose check was overtaken by a page change is checked once more and goes out once",async()=>{
  for(const direct of [false,true]){
    const {q,summary,prompt,posts,release}=await idlePortal13(direct,"pause");
    try{
      await sendText(q,prompt);
      assert.equal(posts().length,0);
      q.win.fire("hashchange");release();await tick(15);
      for(let i=0;i<4&&posts().length===0;i++){release();await tick(15);} // every list read of the second check
      assert.equal(posts().length,1,"direct "+direct);
      assert.ok(q.log.textContent.includes(summary));
    }finally{q.h.destroy();}
  }
});
test("23 Dec no second check sends for another student, after an edit or after the panel was closed",async()=>{
  for(const mode of ["owner","edit","close"])for(const direct of mode==="owner"?[true]:[false,true]){
    const {q,world,prompt,posts,release,switchLogin}=await idlePortal13(direct,"pause");
    try{
      await sendText(q,prompt);
      q.win.fire("hashchange");
      if(mode==="owner"){world.now+=610000;switchLogin();}
      if(mode==="edit")q.input.value="something else";
      if(mode==="close")q.h.close();
      release();await tick(15);
      for(let i=0;i<4;i++){release();await tick(15);}
      assert.equal(posts().length,0,mode+" "+direct);
      if(mode!=="edit")assert.doesNotMatch(q.log.textContent,/was not sent/,mode+" "+direct); // an edited draft was not sent either, and that is said
    }finally{q.h.destroy();}
  }
});
test("23 Dec a send that stays cancelled says so and keeps the message in the box",async()=>{
  for(const [text,said] of [["What can VC read from my account here?",/was not sent/],["Mera budget kitna hai?",/nahi gaya/],["\u092e\u0947\u0930\u093e \u092c\u091c\u091f?",/\u0928\u0939\u0940\u0902 \u0917\u092f\u093e/]]){
    const {q,posts,release}=await idlePortal13(false,"pause");
    try{
      await sendText(q,text);
      for(let i=0;i<3;i++){q.win.fire("hashchange");release();await tick(15);}
      assert.equal(posts().length,0);
      assert.equal(q.input.value,text);
      assert.match(q.log.textContent,said);
      assert.equal(q.input.disabled,false);
    }finally{q.h.destroy();}
  }
});

test("T055.13 initial or partial profile failures, late logout and owner changes leave no stale personal UI",async()=>{
  for(const mode of ["rapid","initial","invalid","cursor","late","afterTurn","afterRead"]){
    const {q,prompt,posts}=await idlePortal13(true,mode);
    try{
      await sendText(q,prompt);
      assert.equal(posts().length,mode.startsWith("after")?1:0,mode);
      assert.equal(q.input.value,"",mode);
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/expanded profile|Old private record|Fresh record|Earlier|Later/,mode);
    }finally{q.h.destroy();}
  }
});
test("T055.13 no write replay on 401 and fresh permission before a deliberate transport retry",async()=>{
  for(const mode of ["401","retry","manual"]){
    const {q,prompt,posts,switchLogin}=await idlePortal13(true,mode);
    try{
      await sendText(q,prompt);
      assert.equal(posts().length,1,mode);
      if(mode==="401"){assert.equal(q.input.value,"");continue;}
      assert.equal(q.input.value,prompt);
      if(mode==="retry")switchLogin();
      await sendText(q,q.input.value);
      assert.equal(posts().length,mode==="manual"?2:1,mode);
      if(mode==="manual")assert.equal(posts()[0].init.body,posts()[1].init.body);
      else assert.equal(q.input.value,"");
    }finally{q.h.destroy();}
  }
});
test("T055.13 stale memory controls and typed yes honor current ownership and the exact proposal",async()=>{
  for(const mode of ["memorySwitch","memoryVersion","memory401","memoryOK"])for(const action of ["typed","button","erase"]){
    const {q,calls}=await idlePortal13(true,mode);
    try{
      if(action==="typed")await sendText(q,"yes");
      else {
        byLabel(q.shadow,action==="button"?"Save change to target country":"Forget target country").fire("click");
        await tick(10);
      }
      const decisions=calls.filter(c=>c.url.endsWith("/decision"));
      assert.equal(decisions.length,mode==="memoryOK"||mode==="memory401"?1:0,mode+" "+action);
      if(mode==="memorySwitch"||mode==="memory401")
        assert.doesNotMatch(q.shadow.textContent,/Earlier|Germany|India|Memory updated|Saved\./);
    }finally{q.h.destroy();}
  }
});

test("T055.13 reselecting an idle chat cannot renew its timestamp under a previous login",async()=>{
  const {q,prompt,posts}=await idlePortal13(true,"different");
  try{
    assert.equal(await q.h.selectThread("owned-1"),false);
    await sendText(q,prompt);
    assert.equal(posts().length,0);
    assert.doesNotMatch(q.shadow.textContent,/Earlier|Old private record|Fresh record/);
  }finally{q.h.destroy();}
});
test("T055.13 a new chat cannot replace a stale owner's thread after the login changes",async()=>{
  const {q,calls}=await idlePortal13(true,"different");
  try{
    assert.equal(await q.h.newThread(),false);
    assert.equal(calls.filter(c=>c.url.endsWith("/threads")&&c.init.method==="POST").length,0);
    assert.doesNotMatch(q.shadow.textContent,/Earlier|Old private record/);
  }finally{q.h.destroy();}
});
test("T055.13 a startup failure cannot create a thread under a cached direct login",async()=>{
  for (const mode of ["listFail","listDenied","historyFail"]) {
    const {q,calls,prompt,switchLogin}=await idlePortal13(true,mode);
    try {
      switchLogin();
      await sendText(q,prompt);
      assert.equal(calls.filter(c=>c.init.method==="POST"&&c.url!==DX_TOKEN_URL).length,0,mode);
      assert.equal(q.input.value,"");
    }finally{q.h.destroy();}
  }
});
test("T055.13 rapid proxy switches and passive refreshes cannot mix two accounts",async()=>{
  for(const mode of ["fastProxy","lateProxy","rapid"])for(const action of ["send","profile","threads"]){
    if (mode==="lateProxy" && action!=="send")continue;
    const {q,prompt,posts}=await idlePortal13(mode==="rapid",mode);
    try{
      if(action==="send")await sendText(q,prompt);
      else if(action==="profile")await q.h.refreshProfile();
      else await q.h.refreshThreads();
      assert.equal(posts().length,mode==="lateProxy"?1:0,mode+" "+action);
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Old private record|Fresh record|Earlier|Later/,mode+" "+action);
      assert.equal(q.input.value,"");
    }finally{q.h.destroy();}
  }
});
test("T055.13 marked personal replies cannot leak on malformed state, unrelated site or history replay",async()=>{
  for(const kind of ["vidysea_list","activity","linked","assessment","shortlist","preference","unknown"])
    for(const state of ["ok","escalated","sign_in_required","unknown",undefined]){
      const page=sitePage("/dashboard");
      if(state==="ok")page.loc.origin="https://other.invalid";
      const body={state,liveRecord:kind,message:"Private test record",claims:[{text:"Private claim"}]};
      const f=authFetch((url)=>url.endsWith("/turns")?resp(200,body):
        url.endsWith("/threads/owned-1")?resp(200,{threadId:"owned-1",turns:[{role:"assistant",text:"Private replay",liveRecord:kind}]}):null);
      const q=siteSetup(page,f,tabSession(),AUTH_CFG());
      await q.h.ready;q.h.open();
      try{
        await sendText(q,"Show my applications.");
        assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Private test record|Private claim|Private replay/);
        if(state==="escalated")assert.match(q.log.textContent,/14416/);
      }finally{q.h.destroy();}
    }
});

test("T055.13 a recent proxy login must still own the chat before New Chat or selecting history",async()=>{
  for(const mode of ["fastProxy","fastConsent"])for(const action of ["create","open"]){
    const {q,calls}=await idlePortal13(false,mode);
    try{
      q.input.value="Private draft";
      assert.equal(await (action==="create"?q.h.newThread():q.h.selectThread("owned-1")),false,mode+" "+action);
      assert.equal(calls.some(c=>c.init.method==="POST" || c.url.endsWith("/threads/owned-1")),false);
      assert.equal(q.input.value,"");
      assert.doesNotMatch(q.shadow.textContent+JSON.stringify(q.h.history()),/Old private record|Earlier|Later|Fresh record|Private draft/);
    }finally{q.h.destroy();}
  }
});

// 14 Dec: a reloaded records answer is stored as one neutral line (no rows). The chat must not say "ask again"; it shows a short line and a
// "Show again" button that sends the same question again.
const STORED_RECORDS="Your portal records are checked live. Ask again to see the current result.";
const showAgainBtn=q=>q.log.find(n=>n.tagName==="BUTTON"&&/^(?:Show again|Phir dikhao|फिर दिखाएँ)$/.test(n.textContent));
test("14 Dec replayed records turn: a neutral line and a Show again button that re-asks the same question",async()=>{
  const cases=[
    ["Show my shortlist as a table with fees","Your shortlist is read live from your account.","Show again"],
    ["Show my completed assessments in a list","Your records are read live from your account.","Show again"],
    ["मेरी शॉर्टलिस्ट टेबल में दिखाओ","आपकी शॉर्टलिस्ट आपके खाते से लाइव पढ़ी जाती है।","फिर दिखाएँ"],
    ["meri shortlist table mein dikhao","Aapki shortlist aapke account se live padhi jaati hai.","Phir dikhao"],
  ];
  for(const [question,line,label] of cases){
    const {q,fetcher}=shortlistPanel({restoreTurns:resumeTurns(question,STORED_RECORDS)});
    await q.h.ready;q.h.open();
    try {
      assert.match(q.log.textContent,new RegExp(line.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")),question);
      assert.doesNotMatch(q.log.textContent,/Ask again to see the current result/);
      const b=showAgainBtn(q);
      assert.ok(b,question);assert.equal(b.textContent,label);
      assert.equal(fetcher.calls.filter(c=>c.url.endsWith("/turns")).length,0,"no replay on load");
      b.fire("click");await tick(40);
      const sent=fetcher.calls.filter(c=>c.url.endsWith("/turns"));
      assert.equal(sent.length,1,question);
      assert.equal(JSON.parse(sent[0].init.body).text,question);
      assert.doesNotMatch(JSON.stringify(q.h.history()),/Sample University/);
    } finally {q.h.destroy();}
  }
});

test("14 Dec review: a trailing shortlist turn that got the fresh-read button gets no second Show again button",async()=>{
  const {q}=shortlistPanel({restoreTurns:shortlistRestore.map((t,i)=>i===1?{...t,text:STORED_RECORDS}:t)});
  await q.h.ready;q.h.open();
  try {
    assert.ok(refreshBtn(q));
    assert.ok(!showAgainBtn(q));
  } finally {q.h.destroy();}
});

// G6 part 2B (15 Dec, Umesh): after a switch from PathLynks, Vidysea's thread list may carry a one-time note with the closed-list search the
// student asked for. The chat shows one fixed line and one button; the site search opens only when the student presses it, only on this site.
const ARRIVAL_2B={label:"Bachelor engineering programmes in Germany",
  path:"/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor"};
async function arrival2B(arrival,{path="/student/journey-details",origin,auth=true}={}){
  const p=sitePage(path);
  if(origin)p.loc.origin=origin;
  let first=true;
  const f=authFetch((url,init)=>{
    if(url.endsWith("/threads")&&init.method==="GET"){const body={threads:[{threadId:"owned-1"}],...(first&&arrival?{arrival}:{})};first=false;return resp(200,body);}
  });
  const q=siteSetup(p,f,tabSession(),auth?AUTH_CFG():{});
  await q.h.ready;
  return {p,q,f,btn:()=>q.log.find(n=>n.tagName==="BUTTON"&&n.textContent==="Open university search")};
}
test("G6 2B: the carried-over search is offered once with a fixed line, and opens only on a press",async()=>{
  const {p,q,f,btn}=await arrival2B(ARRIVAL_2B);
  q.h.open();
  try {
    assert.match(q.log.textContent,/You asked on PathLynks about Bachelor engineering programmes in Germany\./);
    assert.deepEqual(p.loc.assigned,[],"nothing opens by itself");
    const b=btn();assert.ok(b);
    b.fire("click");b.fire("click");await tick(30);
    assert.deepEqual(p.loc.assigned,[SITE+ARRIVAL_2B.path]);
    assert.equal(f.calls.filter(c=>c.url.endsWith("/turns")).length,0);
    assert.equal(q.log.findAll(n=>n.tagName==="BUTTON"&&n.textContent==="Open university search").length,0,"the card goes after the press");
  } finally {q.h.destroy();}
});
test("G6 2B: a note with any other path, a cross-site address, markup, or on PathLynks or for a guest shows nothing",async()=>{
  const bad=["//evil.example/search?q=x&countries=y","https://evil.example/search?q=x&countries=y","/settings?q=x&countries=y",
    "/search?q=x&countries=y#frag","/search?q=a%20b&countries=y&next=/settings","/search?q=x\n&countries=y","javascript:alert(1)"];
  for(const path of bad){
    const {p,q,btn}=await arrival2B({label:ARRIVAL_2B.label,path});q.h.open();
    try {assert.equal(btn(),null,path);assert.deepEqual(p.loc.assigned,[]);} finally {q.h.destroy();}
  }
  for(const label of ["<img src=x onerror=alert(1)>","x".repeat(200),""]){
    const {q,btn}=await arrival2B({label,path:ARRIVAL_2B.path});q.h.open();
    try {assert.equal(btn(),null,label);assert.doesNotMatch(q.log.textContent,/onerror/);} finally {q.h.destroy();}
  }
  for(const opts of [{origin:"https://preprod.pathlynks.example",path:"/dashboard"},{auth:false}]){
    const {p,q,btn}=await arrival2B(ARRIVAL_2B,opts);q.h.open();
    try {assert.equal(btn(),null,JSON.stringify(opts));assert.deepEqual(p.loc.assigned,[]);} finally {q.h.destroy();}
  }
});
test("G6 2B: a note that comes with a later list read is still offered once, never twice",async()=>{
  const p=sitePage("/student/journey-details");
  let n=0;
  const f=authFetch((url,init)=>{
    if(url.endsWith("/threads")&&init.method==="GET"){n++;return resp(200,{threads:[{threadId:"owned-1"}],...(n===2?{arrival:ARRIVAL_2B}:{})});}
  });
  const q=siteSetup(p,f,tabSession(),AUTH_CFG());
  await q.h.ready;q.h.open();
  const count=()=>q.log.findAll(n=>n.tagName==="BUTTON"&&n.textContent==="Open university search").length;
  try {
    assert.equal(count(),0);
    assert.equal(typeof q.h.refreshThreads,"function","the handle exposes refreshThreads");
    await q.h.refreshThreads();
    assert.equal(count(),1,"offered after the later read");
    await q.h.refreshThreads();
    assert.equal(count(),1,"not offered again");
    assert.deepEqual(p.loc.assigned,[]);
  } finally {q.h.destroy();}
});
test("G6 2B: a note sent on every list read still gives one card per page load, even after the card is gone",async()=>{
  const p=sitePage("/student/journey-details");
  const f=authFetch((url,init)=>{
    if(url.endsWith("/threads")&&init.method==="GET")return resp(200,{threads:[{threadId:"owned-1"}],arrival:ARRIVAL_2B});
  });
  const q=siteSetup(p,f,tabSession(),AUTH_CFG());
  await q.h.ready;q.h.open();
  const cards=()=>q.log.findAll(n=>n.tagName==="BUTTON"&&n.textContent==="Open university search");
  try {
    assert.equal(cards().length,1);
    cards()[0].fire("click");await tick(30);
    assert.equal(cards().length,0);
    await q.h.refreshThreads();await q.h.refreshThreads();
    assert.equal(cards().length,0,"never shown twice");
    assert.deepEqual(p.loc.assigned,[SITE+ARRIVAL_2B.path]);
  } finally {q.h.destroy();}
});
test("G6 2B: a note read after a failed first list read is still offered",async()=>{
  const p=sitePage("/student/journey-details");
  let n=0;
  const f=authFetch((url,init)=>{
    if(url.endsWith("/threads")&&init.method==="GET"){n++;return n===1?resp(400,{error:"bad"}):resp(200,{threads:[{threadId:"owned-1"}],arrival:ARRIVAL_2B});}
  });
  const q=siteSetup(p,f,tabSession(),AUTH_CFG());
  await q.h.ready;q.h.open();
  try {
    await q.h.refreshThreads();
    assert.equal(q.log.findAll(n=>n.tagName==="BUTTON"&&n.textContent==="Open university search").length,1);
    assert.deepEqual(p.loc.assigned,[]);
  } finally {q.h.destroy();}
});

const TA=h=>h.host.shadowRoot.find(n=>n.tagName==='TEXTAREA');const PN=h=>byClass(h.host.shadowRoot,'panel');
// R37-12 (16 Dec): the host page destroys the chat and mounts a new one when its own state changes (a layout claims the page, the
// sign-in settles). The student's open panel and unsent question come back on the new chat if it mounts within a few seconds.
test('R37-12 remount: an open panel and an unsent question come back after the host destroys and mounts again',()=>{
  const doc=makeDoc(),win=makeWin(1280,800);let t=1000;const now=()=>t;
  const a=W.mount(KEY_CFG(),doc,async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  a.open();const ia=TA(a);ia.value='Which universities have I shortlisted?';
  a.destroy();t+=800;
  const b=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
    assert.equal(PN(b).hidden,false,'the panel is open again');
  assert.equal(TA(b).value,'Which universities have I shortlisted?','the unsent question is back');
  b.destroy();t+=500;
  const c=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  assert.equal(PN(c).hidden,false,'still open: b was open when destroyed');
  c.close();c.destroy();t+=500;
  const d=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  assert.equal(PN(d).hidden,true,'closed chat stays closed');d.destroy();
});
test('R37-12 remount: nothing comes back after the time limit, and a signed-in draft never reaches a guest chat',async()=>{
  const doc=makeDoc(),win=makeWin(1280,800);let t=1000;const now=()=>t;
  const a=W.mount(KEY_CFG(),doc,async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  a.open();TA(a).value='late';a.destroy();t+=4000;
  const b=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  assert.equal(PN(b).hidden,true);assert.equal(TA(b).value,'');b.destroy();
  const s=W.mount(KEY_CFG(AUTH_CFG()),makeDoc(),authFetch(),{win,now,nudgeMs:[0,0]});await s.ready;
  s.open();TA(s).value='my private question';s.destroy();t+=300;
  const g=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  assert.equal(PN(g).hidden,true,'sign-out: the guest chat starts closed');
  assert.equal(TA(g).value,'','sign-out: the draft is dropped');g.destroy();
  const g2=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  g2.open();TA(g2).value='guest question';g2.destroy();t+=300;
  const s2=W.mount(KEY_CFG(AUTH_CFG()),makeDoc(),authFetch(),{win,now,nudgeMs:[0,0]});await s2.ready;
  assert.equal(TA(s2).value,'guest question','guest to signed-in keeps the draft, as the guest chat itself is carried (D-177)');s2.destroy();
});
test('R37-12 remount: nothing is carried after a guest crisis reply, or in the page layout',()=>{
  const doc=makeDoc(),win=makeWin(1280,800);const store=new Map();
  win.sessionStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
  let t=1000;const now=()=>t;
  store.set('vc-guest-crisis','1');
  const a=W.mount(KEY_CFG(),doc,async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  a.open();TA(a).value='after a crisis reply';a.destroy();
  assert.equal(win.__vcWidgetCarry,null,'crisis: nothing is left on the window');t+=300;
  store.delete('vc-guest-crisis');
  const b=W.mount(KEY_CFG(),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  assert.equal(PN(b).hidden,true);assert.equal(TA(b).value,'');b.destroy();t+=300;
  const p=W.mount(KEY_CFG({layout:'page'}),makeDoc(),async()=>okReply('x'),{win,now,nudgeMs:[0,0]});
  TA(p).value='page draft';p.destroy();
  assert.equal(win.__vcWidgetCarry,null,'page layout: nothing is left on the window');
});

// ---- 22 Dec 2026 (side by side): the chat opens the site's own search, waits for the page, and one turn says what the page shows ----
const { searchPage: livePage, attachPage: putPage, pageNode: pn } = require("./stub-server.js");
const OUTCOME = W.OUTCOME_TURN_TEXT, PL_SITE = "https://preprodpathlynks.vidysea.com";
const FAST = { poll: 4, inTab: 160, afterLoad: 240, say: 60, hold: 24, notMoved: 5000 };
const uniCard = (n) => ({ name: "University " + n, city: "City " + n + ", Germany", rank: String(100 + n) + " (2024)" });
const cardsPage = (n, over) => livePage(Object.assign({ cards: Array.from({ length: n }, (_, i) => uniCard(i + 1)) }, over || {}));
const searchUrl = (tail) => SITE + "/search?q=" + tail;
/** One tab: a location that really changes on pushState, a page that can be swapped, trusted events, and every call kept. o.auth: signed in. */
function sideTab(o) {
  o = Object.assign({ path: "/", search: "", page: () => pn("main", {}), origin: SITE, act: DE_ACT, reply: "Opening the university search." }, o || {});
  const w = { o, page: o.page, turns: [], calls: [], loads: [] };
  w.loc = { origin: o.origin, pathname: o.path, search: o.search, assigned: w.loads, assign(u) { w.loads.push(u); } };
  w.hist = { pushed: [], pushState(s, t, u) { this.pushed.push([s, u]); if (o.stuck) return; const i = u.indexOf("?"); w.loc.pathname = u.slice(0, i); w.loc.search = u.slice(i); if (w.moved) w.moved(); } };
  w.tab = o.tab || tabSession(o.auth ? undefined : REOPEN_ID);
  const turn = async (init) => {
    const body = JSON.parse(init.body); w.turns.push(body);
    if (o.turn) { const r = await o.turn(body, w); if (r) return r; }
    return body.outcome ? okReply("The page shows 3 universities: University 1, University 2 and University 3.") : actReply(o.act, { message: o.reply });
  };
  const guest = async (url, init) => {
    w.calls.push(String(url));
    if (String(url).endsWith("/history")) return resp(200, { turns: o.guestLog || [{ q: "i want btech from germany", a: "Opening the university search.", state: "ok" }] });
    if (String(url).endsWith("/chat/turns")) return turn(init);
    return resp(404, {});
  };
  const signed = authFetch((url, init) => { w.calls.push(String(url)); return url.endsWith("/turns") ? turn(init) : o.fetch ? o.fetch(url, init) : null; });
  w.q = setup(Object.assign(o.auth ? AUTH_CFG() : {}, o.cfg || {}), { vw: o.vw, vh: o.vh, fetch: o.auth ? signed : guest, location: w.loc, history: w.hist, sessionStorage: w.tab.storage, sideMs: Object.assign({}, FAST, o.sideMs), nudgeMs: o.nudgeMs,
    dress(doc, win) {
      putPage(doc, () => w.page());
      doc.handlers = {}; doc.hidden = !!o.hiddenTab;
      doc.addEventListener = (t, fn) => { (doc.handlers[t] = doc.handlers[t] || []).push(fn); };
      doc.removeEventListener = (t, fn) => { doc.handlers[t] = (doc.handlers[t] || []).filter((f) => f !== fn); };
      if (o.dress) o.dress(doc, win);
    } });
  w.student = (type, target) => (w.q.doc.handlers[type] || []).slice().forEach((f) => f({ type, isTrusted: true, target: target || pn("div", {}) }));
  w.outcomes = () => w.turns.filter((t) => t.outcome);
  w.button = (label) => w.q.log.find((n) => n.tagName === "BUTTON" && n.textContent === label);
  w.until = async (fn, ms) => { const end = Date.now() + (ms || 600); while (Date.now() < end && !fn()) await tick(4); return fn(); };
  return w;
}
async function askSide(w, text) { await w.q.h.ready; w.q.h.open(); await tick(5); await sendText(w.q, text || "btech from germany under 20 lakh"); await tick(10); }

test("side by side: on /search the address alone changes, the page's own search runs, and one marked turn tells what the page shows", async () => {
  const w = sideTab({ path: "/search", search: "?q=old", page: () => cardsPage(5) });
  w.moved = () => { setTimeout(() => { w.page = () => livePage({ loading: true }); }, 12); setTimeout(() => { w.page = () => cardsPage(3); }, 40); }; // seen live: the OLD cards stay for a moment
  await askSide(w);
  assert.deepEqual(w.hist.pushed, [[{}, DE_URL.slice(SITE.length)]]); assert.deepEqual(w.loads, [], "no reload");
  assert.ok(await w.until(() => w.outcomes().length)); await tick(60);
  assert.equal(w.outcomes().length, 1, "exactly one");
  const [asked, told] = w.turns;
  assert.equal(asked.page.q, "old", "a question carries what the student sees"); assert.equal(asked.outcome, undefined);
  assert.equal(told.text === undefined ? told.message : told.text, OUTCOME); assert.equal(told.outcome, true);
  assert.equal(told.page.state, "ready"); assert.equal(told.page.shown, 3, "never the old five"); assert.equal(told.page.rows.length, 3);
  assert.match(w.q.log.textContent, /The page shows 3 universities/); assert.doesNotMatch(w.q.log.textContent, /Read the page that just opened/, "the fixed text is not drawn");
  assert.deepEqual(w.calls.filter((u) => /exploration/.test(u)), [], "no search of the chat's own");
  w.q.h.destroy();
});
test("side by side: the student's other filters stay and are named; a new country drops the state and the city; the same country keeps them", async () => {
  for (const [before, want, kept, not] of [
    ["?q=old&countries=Canada&state=Ontario&city=Toronto&intakes=winter&degree_level=Bachelor&page=3", { countries: "Germany", intakes: "winter" }, /Kept your other filters: .*winter/, ["state", "city", "page", "degree_level"]],
    ["?q=old&countries=Germany&state=Bavaria&university_type=Public%7CPrivate", { countries: "Germany", state: "Bavaria", university_type: "Public|Private" }, /Kept your other filters: /, []],
    // "locations" is the city of the filter window; the programme names and the level belong to the search before
    ["?q=old&countries=Canada&locations=Toronto&qs_ranking=1-100&programs=MSc%20Physics&programme_level=Master", { countries: "Germany", qs_ranking: "1-100" }, /Kept your other filters: qs ranking: 1-100(?!\d)/, ["locations", "programs", "programme_level"]],
    ["?q=old&countries=Germany&locations=Berlin", { countries: "Germany", locations: "Berlin" }, /Kept your other filters: locations: Berlin/, []],
    ["?q=old&utm_source=mail&fbclid=IwAR0abc&gclid=Cj0K", { countries: "Germany" }, null, ["utm_source", "fbclid", "gclid"]],
    ["?q=old&countries=Canada", { countries: "Germany" }, null, ["state"]],
  ]) {
    const w = sideTab({ path: "/search", search: before, page: () => livePage({ loading: true }) });
    await askSide(w);
    const got = new URLSearchParams(w.loc.search);
    assert.equal(got.get("q"), "Bachelor engineering programmes in Germany", before);
    for (const k of Object.keys(want)) assert.equal(got.get(k), want[k], before + " " + k);
    for (const k of not) assert.equal(got.has(k), false, before + " " + k);
    if (kept) assert.match(w.q.log.textContent, kept); else assert.doesNotMatch(w.q.log.textContent, /Kept your other/);
    w.q.h.destroy();
  }
});
test("side by side: a new search from the site's MBBS pages carries nothing of its form, so the page really runs the new search", async () => {
  // mbbs=1 makes the site ignore the words of the search; these are the addresses its form builds, for India and for abroad (there the same country again)
  const form = "&neet_score=612&category=SC&state=Bihar&gender=Female";
  for (const search of ["?q=top%20MBBS%20colleges%20in%20India%20for%20NEET%20score%20612%20SC%20category%20Bihar%20domicile&mbbs=1&destination=india" + form, "?q=top%20MBBS%20colleges%20in%20Germany%20for%20NEET%20score%20612&mbbs=1&destination=abroad&budget_idx=2&countries=Germany" + form]) {
    const w = sideTab({ path: "/search", search, page: () => livePage({ neet: ["AIIMS Patna"] }) });
    w.moved = () => { setTimeout(() => { w.page = () => livePage({ loading: true }); }, 12); setTimeout(() => { w.page = () => cardsPage(3); }, 40); };
    await askSide(w, "btech from germany");
    assert.deepEqual(w.hist.pushed.map((p) => p[1]), [DE_URL.slice(SITE.length)], search); assert.doesNotMatch(w.q.log.textContent, /Kept your other|612|Bihar/);
    assert.doesNotMatch(JSON.stringify(w.turns[0].page), /612|SC\b|Bihar|Female|neet|gender/, "the question carries nothing of the form");
    assert.ok(await w.until(() => w.outcomes().length, 3000)); assert.equal(w.outcomes()[0].page.shown, 3); assert.equal(w.outcomes()[0].page.q, "Bachelor engineering programmes in Germany"); w.q.h.destroy();
  }
});
test("side by side: from another page the search loads in this tab; work on the page, a draft in the chat or a page change gives a button that makes the same move", async () => {
  const free = sideTab(); await askSide(free);
  assert.deepEqual(free.loads, [DE_URL]); assert.ok(!free.button("Open the search"));
  assert.deepEqual(Object.keys(JSON.parse(free.tab.store.get("vc-outcome"))).sort(), ["chat", "n", "path", "t"], "the note names the chat and the search, nothing the student wrote");
  free.q.h.destroy();
  const clicked = sideTab(); await clicked.q.h.ready; clicked.q.h.open(); clicked.student("click"); clicked.student("keydown"); await sendText(clicked.q, "btech in germany"); await tick(10);
  assert.deepEqual(clicked.loads, [DE_URL], "looking around is not work in progress"); clicked.q.h.destroy();
  for (const [name, o, before] of [
    ["text in a field of the page", { page: () => pn("main", {}, pn("input", { type: "text", value: "my notes" })) }],
    ["something typed on this page", {}, (w) => w.student("input")],
    ["something chosen on this page", {}, (w) => w.student("change")],
  ]) {
    const w = sideTab(o); await w.q.h.ready; w.q.h.open(); if (before) before(w);
    await sendText(w.q, "btech in germany"); await tick(10);
    assert.deepEqual(w.loads, [], name);
    const b = w.button("Open the search"); assert.ok(b, name);
    b.fire("click"); assert.deepEqual(w.loads, [DE_URL], name + ": the student's own press moves"); assert.ok(!w.button("Open the search"), name);
    w.q.h.destroy();
  }
  // the reply lands while the student types the next message, or after the site changed the page
  for (const during of [(w) => { w.q.input.value = "and one more thing"; }, (w) => { w.loc.pathname = "/scholarships"; }]) {
    const w = sideTab({ turn: async (b, t) => { during(t); return null; } }); await askSide(w);
    assert.deepEqual(w.loads, []); assert.ok(w.button("Open the search")); w.q.h.destroy();
  }
  // a page change that is slow to come: the next question takes the note of the first search away
  const slow = sideTab({ turn: (b, t) => (t.turns.length > 1 ? okReply("Yes, in winter.") : null) }); await askSide(slow); assert.equal(slow.tab.store.has("vc-outcome"), true);
  await sendText(slow.q, "is it cold there?"); await tick(10); assert.equal(slow.tab.store.has("vc-outcome"), false); slow.q.h.destroy();
  // typed on one page, then moved on by the site itself: the new page holds nothing
  const moved = sideTab(); await moved.q.h.ready; moved.q.h.open(); moved.student("input"); moved.loc.pathname = "/courses"; await sendText(moved.q, "btech in germany"); await tick(10);
  assert.deepEqual(moved.loads, [DE_URL]); moved.q.h.destroy();
});
test("side by side: an address the shared rule does not know opens nothing", async () => {
  for (const url of [SITE + "/search?q=a&countries=Germany&x=1", SITE + "/search?q=a#b", SITE + "/search?countries=Germany", SITE + "/search?q=%3Cb%3E&degree_level=Bachelor&countries=Germany", "https://dev-new.vidysea.com.evil.example/search?q=a", PL_SITE + "/search?q=a"]) {
    const w = sideTab({ act: { type: "open", url, label: "Search" } }); await askSide(w);
    assert.deepEqual(w.loads, [], url); assert.deepEqual(w.hist.pushed, [], url); w.q.h.destroy();
  }
});
test("side by side: a page that does not move is said, with the button and no count", async () => {
  for (const o of [{}, { path: "/search", search: "?q=old", stuck: true, page: () => cardsPage(4) }]) {
    const w = sideTab(Object.assign({ sideMs: { notMoved: 24 } }, o)); await askSide(w); await tick(50);
    assert.match(w.q.log.textContent, /The search has not opened yet\. Press the button to open it\./);
    assert.doesNotMatch(w.q.log.textContent, /Opened on the site/, "what did not open is not called open");
    assert.ok(w.button("Open the search")); assert.equal(w.outcomes().length, 0);
    w.q.h.destroy();
  }
});
const outcomeNote = (over) => JSON.stringify(Object.assign({ t: Date.now(), path: "/search" + DE_SEARCH, chat: REOPEN_ID, n: 0 }, over || {}));
/** The page the chat opened, after a full load. */
function landed(o) {
  o = o || {};
  const tab = o.tab || tabSession(o.auth ? undefined : REOPEN_ID);
  tab.store.set("vc-reopen", String(Date.now()) + "s");
  if (o.note !== null) tab.store.set("vc-outcome", o.note || outcomeNote(o.auth ? { chat: "owned-1" } : {}));
  return sideTab(Object.assign({ path: "/search", search: DE_SEARCH, page: () => cardsPage(3) }, o, { tab }));
}
test("side by side: after a full load the outcome is told exactly once, guest and signed in, and never in a second tab or on a second load", async () => {
  for (const auth of [false, true]) {
    let shown = false;
    const w = landed({ auth, page: () => (shown ? cardsPage(3) : livePage({ loading: true })) });
    await w.q.h.ready; await tick(40); assert.equal(w.outcomes().length, 0, "not while the page loads"); assert.equal(w.tab.store.has("vc-outcome"), false, "taken out first");
    shown = true;
    assert.ok(await w.until(() => w.outcomes().length), "auth " + auth); await tick(60);
    assert.equal(w.outcomes().length, 1); assert.equal(w.outcomes()[0].page.shown, 3);
    if (auth) { assert.equal(w.outcomes()[0].text, OUTCOME); assert.ok(w.outcomes()[0].clientTurnId); }
    assert.match(w.q.log.textContent, /The page shows 3 universities/); assert.doesNotMatch(w.q.log.textContent, /Read the page that just opened/);
    w.q.h.destroy();
    const again = sideTab({ auth, path: "/search", search: DE_SEARCH, page: () => cardsPage(3), tab: w.tab }); await again.q.h.ready; again.q.h.open(); await tick(80);
    assert.equal(again.outcomes().length, 0, "a reload of the same page tells nothing again"); again.q.h.destroy();
    const other = sideTab({ auth, path: "/search", search: DE_SEARCH, page: () => cardsPage(3) }); await other.q.h.ready; other.q.h.open(); await tick(80);
    assert.equal(other.outcomes().length, 0, "another tab has no note"); other.q.h.destroy();
  }
});
/** A page told look by look: one poll of the watch is one look at the results column, so a test says what each poll sees. steps: [looks, page]; the last one stays. */
function byLook(before, steps) {
  const pages = steps.flatMap(([n, page]) => Array(n).fill(page)), s = { n: 0, on: !before, first: 0 };
  s.start = () => { s.on = true; };
  s.page = () => (s.on ? pages[Math.min(Math.max(s.n, 1), pages.length) - 1] : before);
  s.dress = (doc) => { const all = doc.querySelectorAll; doc.querySelectorAll = (sel) => { if (s.on && sel === "#open-search-results-col") { s.n += 1; s.first = s.first || Date.now(); } return all(sel); }; };
  return s;
}
const newCards = (n) => livePage({ cards: Array.from({ length: n }, (_, i) => ({ name: "New University " + (i + 1) })) });
const LONG = { inTab: 9000, afterLoad: 9000, say: 9000 };
test("side by side: the old cards that stay for some looks after the change are never told as the new result", async () => {
  const s = byLook(cardsPage(5), [[4, cardsPage(5)], [2, livePage({ loading: true })], [1, newCards(3)]]);
  const w = sideTab({ path: "/search", search: "?q=old", page: s.page, dress: s.dress, sideMs: LONG }); w.moved = s.start; await askSide(w);
  assert.ok(await w.until(() => w.outcomes().length, 3000)); await tick(60);
  assert.equal(w.outcomes().length, 1, "once"); assert.deepEqual(w.outcomes()[0].page.rows.map((r) => r.name), ["New University 1", "New University 2", "New University 3"]); w.q.h.destroy();
});
test("side by side: cards that come one by one are told when they have stopped coming", async () => {
  const s = byLook(null, [[1, livePage({ loading: true })], [1, newCards(1)], [1, newCards(2)], [1, newCards(3)]]);
  const w = landed({ page: s.page, dress: s.dress, sideMs: LONG });
  assert.ok(await w.until(() => w.outcomes().length, 3000)); await tick(30);
  assert.equal(w.outcomes().length, 1); assert.equal(w.outcomes()[0].page.shown, 3, "not the first card alone"); w.q.h.destroy();
});
/** The server's reply about a page that found nothing: the fixed line, no model call. */
const nothingFound = (b) => (b.outcome ? okReply("The site found nothing for this search. You can try it again, or change one thing: the country, the course or the budget.") : null);
test("side by side: a results column with no card yet is not 'nothing found' until it has stayed empty for the hold time", async () => {
  const early = byLook(null, [[1, livePage({ loading: true })], [10, livePage({ column: true })], [1, newCards(3)]]); // the column comes first, its cards follow
  const w = landed({ page: early.page, dress: early.dress, sideMs: Object.assign({}, LONG, { hold: 5000 }) });
  assert.ok(await w.until(() => early.n > 10 && w.outcomes().length, 3000)); assert.equal(w.outcomes()[0].page.shown, 3);
  assert.doesNotMatch(w.q.log.textContent, /found nothing/); assert.ok(!w.button("Retry")); w.q.h.destroy();
  const none = byLook(null, [[1, livePage({ column: true })]]);
  const e = landed({ page: none.page, dress: none.dress, turn: nothingFound, sideMs: Object.assign({}, LONG, { hold: 80 }) });
  assert.ok(await e.until(() => /The site found nothing for this search\./.test(e.q.log.textContent), 3000)); assert.ok(Date.now() - none.first >= 80, "held first"); assert.equal(e.outcomes().length, 1); assert.equal(e.outcomes()[0].page.state, "empty"); e.q.h.destroy();
});
test("side by side: a note that is old, of another chat, of another search or malformed tells nothing", async () => {
  for (const note of [outcomeNote({ t: Date.now() - 130000 }), outcomeNote({ t: Date.now() + 60000 }), outcomeNote({ chat: "Zzzzefghij0123456789_-xy" }), outcomeNote({ path: "/search?q=other" }), outcomeNote({ path: "/course/1" }), "{", "null", "[]", '"x"', outcomeNote({ chat: "" })]) {
    const w = landed({ note }); await tick(80);
    assert.equal(w.outcomes().length, 0, note); assert.equal(w.tab.store.has("vc-outcome"), false, note); w.q.h.destroy();
  }
});
test("side by side: no turn by itself under a voice call, a draft, a hidden tab, a page the student went on with, or after a crisis line; the button asks instead", async () => {
  const label = "Tell me what the site found", crisis = [{ q: "x", a: "If you are in crisis, call Tele-MANAS on 14416.", state: "escalated" }];
  for (const [name, o, before, asks] of [
    ["draft", {}, (w) => { w.q.input.value = "half a question"; }, true],
    ["hidden tab", { hiddenTab: true }, null, true],
    ["the student went on", {}, (w) => w.student("click"), true],
    ["voice", { cfg: { voice: true } }, (w) => w.q.h.attachVoice({ create() { return { state: () => "live", start() {}, stop() {} }; } }), true],
    ["crisis line drawn", { guestLog: [{ q: "x", a: "If you are in crisis, call Tele-MANAS on 14416.", state: "ok" }] }, null, true],
    ["crisis turn last in the guest log", { guestLog: crisis }, null, true],
  ]) {
    let shown = false;
    const w = landed(Object.assign({ page: () => (shown ? cardsPage(3) : livePage({ loading: true })) }, o));
    await tick(15); if (before) before(w); shown = true; await tick(90);
    if (asks) assert.ok(await w.until(() => w.button(label), 3000), name + ": the button");
    assert.equal(w.outcomes().length, 0, name);
    if (name === "the student went on") { w.button(label).fire("click"); await w.until(() => w.outcomes().length, 3000); assert.equal(w.outcomes().length, 1, "the press asks"); }
    if (name === "draft") assert.equal(w.q.input.value, "half a question");
    w.q.h.destroy();
  }
});
test("side by side: a crisis in a voice call ends the watch: whatever line comes after it, the page is not told by itself", async () => {
  for (const [name, after] of [
    ["nothing more", () => {}],
    ["the student's next spoken words", (on) => on.transcript({ role: "user", text: "hello", final: true })],
    ["voice does not start again", (on) => on.fallback({ reason: "network" })],
    ["the voice goes on with an ordinary line", (on) => { on.transcript({ role: "user", text: "hello", final: true }); on.transcript({ role: "assistant", text: "I am here with you.", final: true }); }],
  ]) {
    let shown = false, st = "idle", on = null;
    const w = landed({ cfg: { voice: true }, page: () => (shown ? cardsPage(3) : livePage({ loading: true })), sideMs: { afterLoad: 5000, say: 5000 } });
    assert.equal(w.q.h.attachVoice({ create(d) { on = d.on; return { state: () => st, start() {}, stop() {} }; } }), true);
    await tick(20); st = "listening"; on.state("listening");
    on.transcript({ role: "user", text: "I want to end my life", final: true }); on.crisis({ help: "If you are in danger call Tele-MANAS 14416." });
    after(on); st = "idle"; on.state("idle"); on.ended({ reason: "closed" });
    shown = true; await tick(90);
    assert.equal(w.outcomes().length, 0, name); assert.doesNotMatch(w.q.log.textContent, /The page shows/, name); assert.match(w.q.log.textContent, /Tele-MANAS 14416/); w.q.h.destroy();
  }
});
/** A stored signed-in chat: a crisis reply, then more lines. */
const afterCrisis = (...more) => [["user", "I want to end my life"], ["assistant", "I am sorry. Please call Tele-MANAS on 14416."]].concat(more).map(([role, text], i) => ({ turnId: "t" + i, role, text, at: "2026-10-27T10:00:0" + i + "Z" }));
const chatOf = (turns) => (url) => (url.endsWith("/threads/owned-1") ? resp(200, { threadId: "owned-1", turns }) : null);
test("side by side: the student's own words after a crisis reply do not hide it: no turn and no search by itself; a later ordinary reply does", async () => {
  const w = landed({ auth: true, fetch: chatOf(afterCrisis(["user", "hello"])) }); await w.q.h.ready; w.q.h.open(); assert.ok(await w.until(() => w.button("Tell me what the site found"), 3000)); await tick(30);
  assert.match(w.q.log.textContent, /14416[\s\S]*hello/); assert.equal(w.outcomes().length, 0); w.q.h.destroy();
  const later = landed({ auth: true, fetch: chatOf(afterCrisis(["user", "hello"], ["assistant", "Hello. What would you like to study?"])) }); await later.q.h.ready; later.q.h.open();
  assert.ok(await later.until(() => later.outcomes().length, 3000)); later.q.h.destroy();
});
test("side by side: a refresh button that is not the search's own Retry is no failed page and is never pressed", async () => {
  const other = pn("button", { type: "button", "aria-label": "Refresh notifications" }, pn("svg", { class: "lucide lucide-refresh-cw" }));
  const w = landed({ page: () => pn("main", {}, other) }); assert.ok(await w.until(() => w.button("Check again"), 3000));
  assert.doesNotMatch(w.q.log.textContent, /could not load/); assert.ok(!w.button("Retry")); assert.equal(other.clicks, 0); w.q.h.destroy();
});
test("side by side: a slow page is said after a while; at the limit there is a Check again button and no turn; cards that are there are used, marked as not all", async () => {
  const w = landed({ page: () => livePage({ loading: true }) });
  assert.ok(await w.until(() => /The site is still searching\. I'll tell you/.test(w.q.log.textContent))); assert.ok(!w.button("Check again"));
  assert.ok(await w.until(() => w.button("Check again"))); assert.equal(w.outcomes().length, 0);
  await tick(60); assert.equal(w.outcomes().length, 0, "no repeat by itself");
  w.page = () => cardsPage(2); w.button("Check again").fire("click");
  assert.ok(await w.until(() => w.outcomes().length)); assert.equal(w.outcomes()[0].page.shown, 2); w.q.h.destroy();
  const s = landed({ page: () => cardsPage(2, { spin: true }) }); // cards came, the page still turns
  assert.ok(await s.until(() => s.outcomes().length)); assert.equal(s.outcomes()[0].page.state, "ready"); assert.equal(s.outcomes()[0].page.more, true); s.q.h.destroy();
});
test("side by side: a 429, a server error and no network leave the chat box untouched and show only the button, on both routes", async () => {
  for (const auth of [false, true]) for (const [name, fail] of [["429", () => resp(429, { code: "rate_limited" }, { "retry-after": "30" })], ["500", () => resp(500, {})], ["network", () => { throw new Error("offline"); }]]) {
    let broken = true;
    const w = landed({ auth, turn: (b) => (b.outcome && broken ? fail() : null) });
    assert.ok(await w.until(() => w.button("Tell me what the site found")), auth + " " + name); await tick(20);
    assert.equal(w.outcomes().length, 1, "no repeat by itself"); assert.equal(w.q.input.value, "", auth + " " + name);
    assert.doesNotMatch(w.q.log.textContent, /Read the page that just opened|too fast|Could not reach|Something went wrong/, auth + " " + name);
    assert.equal(w.q.input.disabled, false, "the student can type");
    broken = false; w.button("Tell me what the site found").fire("click"); assert.ok(await w.until(() => w.outcomes().length === 2));
    assert.ok(await w.until(() => /The page shows 3 universities/.test(w.q.log.textContent))); assert.ok(!w.button("Tell me what the site found")); w.q.h.destroy();
  }
});
test("side by side: nothing found is told by one turn, so the reply can offer a way on; the chat's own line and Retry stand only when that turn fails or may not start", async () => {
  const nothing = () => livePage({ noResults: "btech" });
  const w = landed({ page: nothing, turn: nothingFound });
  assert.ok(await w.until(() => /The site found nothing for this search\./.test(w.q.log.textContent))); await tick(40);
  assert.equal(w.outcomes().length, 1); assert.equal(w.outcomes()[0].page.state, "empty"); assert.ok(!w.button("Retry"), "said once");
  assert.equal(w.q.log.textContent.split("found nothing").length, 2, "one line, not two"); w.q.h.destroy();
  // An empty page keeps nobody busy: a click on the page (a cookie notice) does not take the way on. In a hidden tab it waits until the student is back.
  let empty = false; const late = () => (empty ? nothing() : livePage({ loading: true }));
  const clicked = landed({ page: late, turn: nothingFound }); await tick(15); clicked.student("click"); empty = true;
  assert.ok(await clicked.until(() => clicked.outcomes().length === 1, 3000), "told after a click on the page"); assert.ok(!clicked.button("Retry")); clicked.q.h.destroy();
  const away = landed({ page: nothing, turn: nothingFound, hiddenTab: true, sideMs: { inTab: 500, afterLoad: 500 } }); await tick(900);
  assert.equal(away.outcomes().length, 0, "nobody is looking"); assert.ok(!away.button("Retry") && !/found nothing/.test(away.q.log.textContent), "and nothing is settled yet");
  away.q.doc.hidden = false; assert.ok(await away.until(() => away.outcomes().length === 1, 3000), "told when the tab is back"); away.q.h.destroy();
  const busyBox = landed({ page: nothing, turn: nothingFound });
  busyBox.q.h.open(); busyBox.q.input.value = "half a question";
  assert.ok(await busyBox.until(() => busyBox.button("Retry"))); assert.equal(busyBox.outcomes().length, 0, "the student is writing"); busyBox.q.h.destroy();
});
test("side by side: nothing found with the turn failing, and a failed page, are fixed lines; Retry presses the site's own button, or loads the search again, at most twice", async () => {
  const errorPage = livePage({ error: true }), own = errorPage.querySelector("[data-retry]");
  const w = landed({ page: () => errorPage, sideMs: { inTab: 900, afterLoad: 900 } });
  const searchesAgain = async () => { let seen = 0; w.page = () => { seen++; return livePage({ loading: true }); }; assert.ok(await w.until(() => seen > 0, 900)); w.page = () => errorPage; }; // until the watch has seen it
  for (let i = 1; i <= 2; i++) {
    assert.ok(await w.until(() => w.button("Retry")), "try " + i); assert.match(w.q.log.textContent, /The search page could not load\. Please try again\./);
    w.button("Retry").fire("click"); assert.equal(own.clicks, i);
    if (i === 1) await searchesAgain();
  }
  await searchesAgain();
  assert.ok(await w.until(() => /could not load/.test(w.q.log.textContent))); await tick(30);
  assert.ok(!w.button("Retry"), "two tries are enough"); assert.equal(own.clicks, 2); assert.equal(w.outcomes().length, 0); assert.deepEqual(w.loads, []); w.q.h.destroy();
  const down = (b) => (b.outcome ? resp(500, {}) : null);
  const e = landed({ page: () => livePage({ noResults: "btech" }), turn: down });
  assert.ok(await e.until(() => e.button("Retry"))); assert.match(e.q.log.textContent, /The site found nothing for this search\./); assert.equal(e.outcomes().length, 1);
  e.button("Retry").fire("click"); assert.deepEqual(e.loads, [SITE + "/search" + DE_SEARCH]);
  assert.equal(JSON.parse(e.tab.store.get("vc-outcome")).n, 1, "the next page knows it is a second try"); e.q.h.destroy();
  const last = landed({ page: () => livePage({ noResults: "btech" }), turn: down, note: outcomeNote({ n: 2 }) });
  assert.ok(await last.until(() => /found nothing/.test(last.q.log.textContent))); assert.ok(!last.button("Retry")); last.q.h.destroy();
});
test("side by side: a new message, another page or closing the site's search stops the watch", async () => {
  for (const stop of [async (w) => { w.o.act = undefined; await sendText(w.q, "is it cold there?"); }, async (w) => { w.loc.pathname = "/course/1"; w.loc.search = ""; }, async (w) => { w.loc.search = "?q=my+own+search"; }, async (w) => { w.q.h.destroy(); }]) {
    let shown = false;
    const w = landed({ page: () => (shown ? cardsPage(3) : livePage({ loading: true })), turn: (b) => (b.outcome ? null : okReply("Yes, in winter.")) });
    await tick(15); await stop(w); shown = true; await tick(90);
    assert.equal(w.outcomes().length, 0, String(stop)); w.q.h.destroy();
  }
});
test("side by side: the fixed text is never shown again: not in a stored thread, not in the guest log, and its answer joins the search turn a follow-up is read with", async () => {
  const s = sideTab({ auth: true, fetch: (url) => (url.endsWith("/threads/owned-1") ? resp(200, { threadId: "owned-1", turns: [
    { turnId: "a", role: "user", text: "btech in germany", at: "2026-10-27T10:00:00Z" }, { turnId: "b", role: "assistant", text: "Opening the university search.", at: "2026-10-27T10:00:01Z" },
    { turnId: "c", role: "user", text: OUTCOME, at: "2026-10-27T10:00:02Z" }, { turnId: "d", role: "assistant", text: "The page shows 8 universities.", at: "2026-10-27T10:00:03Z" }] }) : null) });
  await s.q.h.ready; s.q.h.open(); await tick(10);
  assert.match(s.q.log.textContent, /btech in germany[\s\S]*Opening the university search[\s\S]*The page shows 8 universities/); assert.doesNotMatch(s.q.log.textContent, /Read the page that just opened/); s.q.h.destroy();
  const g = landed({ note: null, act: undefined, turn: () => okReply("Heidelberg."), guestLog: [{ q: "btech in germany", a: "Opening the university search.", state: "ok" }, { q: OUTCOME, a: "The page shows 8 universities.", state: "ok" }] });
  await tick(20); assert.doesNotMatch(g.q.log.textContent, /Read the page that just opened/); assert.match(g.q.log.textContent, /The page shows 8 universities/);
  await sendText(g.q, "which is the oldest?"); await tick(10);
  const ctx = JSON.stringify(g.turns[0]); assert.doesNotMatch(ctx, /Read the page that just opened/); assert.match(ctx, /Opening the university search\.\s*(?:\\n)?\s*The page shows 8 universities/); g.q.h.destroy();
  // live, in one window
  const l = landed({ turn: (b) => (b.outcome ? null : okReply("The second one.")) }); assert.ok(await l.until(() => /The page shows 3 universities/.test(l.q.log.textContent)));
  await sendText(l.q, "which is the oldest?"); await tick(10);
  const sent = JSON.stringify(l.turns.at(-1)); assert.doesNotMatch(sent, /Read the page that just opened/); assert.match(sent, /The page shows 3 universities/); l.q.h.destroy();
});
test("side by side, phone: the chat stays closed over the page it opened; the note says what opened, then what the page shows; the turn waits for the tap", async () => {
  let shown = false;
  const w = landed({ vw: 390, vh: 800, nudgeMs: [100000, 100000], page: () => (shown ? cardsPage(8) : livePage({ loading: true })) });
  await tick(20); const note = () => w.q.shadow.find((n) => n.tagName === "BUTTON" && /Opened on the site|The page shows/.test(n.textContent) && !n.hidden);
  assert.equal(w.q.panel.hidden, true); assert.match(note().textContent, /Opened on the site: Bachelor engineering programmes in Germany/);
  shown = true; assert.ok(await w.until(() => /The page shows 8 universities\. Tap to talk about them\./.test(note().textContent)));
  await tick(40); assert.equal(w.outcomes().length, 0, "nothing is sent while the chat is closed");
  note().fire("click"); assert.ok(await w.until(() => w.outcomes().length)); await tick(30); assert.equal(w.outcomes().length, 1); assert.equal(w.q.panel.hidden, false); w.q.h.destroy();
  // nothing found on a phone: the note says so, and the tap brings the reply with its ways on (no budget, another country), not a bare Retry
  const none = landed({ vw: 390, vh: 800, nudgeMs: [100000, 100000], turn: nothingFound, page: () => livePage({ noResults: "btech" }) });
  const said = () => none.q.shadow.find((n) => n.tagName === "BUTTON" && /The site found nothing for this search/.test(n.textContent) && !n.hidden);
  assert.ok(await none.until(() => said(), 3000), "the note says it"); await tick(40);
  assert.equal(none.q.panel.hidden, true); assert.equal(none.outcomes().length, 0, "nothing is sent while the chat is closed"); assert.ok(!none.button("Retry"));
  said().fire("click"); assert.ok(await none.until(() => none.outcomes().length === 1, 3000), "the tap asks the server"); await tick(30);
  assert.equal(none.outcomes()[0].page.state, "empty"); assert.ok(!none.button("Retry")); assert.equal(none.q.log.textContent.split("found nothing").length, 2, "said once"); none.q.h.destroy();
  // the same-page change: 28 Dec (phone size) the chat no longer tucks away but goes to half height, so the result is in view (a full height the student chose still tucks away: see "phone size")
  const s = sideTab({ vw: 390, vh: 800, nudgeMs: [100000, 100000], path: "/search", search: "?q=old", page: () => livePage({ loading: true }) }); await askSide(s);
  assert.equal(s.hist.pushed.length, 1); assert.equal(s.q.panel.hidden, false); assert.equal(s.q.panel.getAttribute("data-size"), "half"); s.q.h.destroy();
  // a page other than the search, opened by the chat: closed too, with a line
  const tab = tabSession(REOPEN_ID); tab.store.set("vc-reopen", String(Date.now()));
  const c = sideTab({ vw: 390, vh: 800, nudgeMs: [100000, 100000], path: "/scholarships", tab }); await tick(20);
  assert.equal(c.q.panel.hidden, true); assert.ok(c.q.shadow.find((n) => n.tagName === "BUTTON" && /Opened on the site\. Tap to keep talking\./.test(n.textContent))); c.q.h.destroy();
});
test("side by side: the landing line takes the student's own words up to 200 characters, as text", async () => {
  const words = "btech in Germany under ₹20 lakh, with <b>scholarship</b> & hostel";
  const w = landed({ note: null, search: "?q=" + encodeURIComponent(words) }); await tick(20);
  const line = w.q.log.find((n) => hasCls(n, "opened")); assert.equal(line.textContent, "Opened on the site: " + words); assert.equal(line.children.length, 0); w.q.h.destroy();
  for (const bad of ["a".repeat(201), "a\u0007b"]) { const b = landed({ note: null, search: "?q=" + encodeURIComponent(bad) }); await tick(20); assert.equal(b.q.log.findAll((n) => hasCls(n, "opened")).length, 0); b.q.h.destroy(); }
});
test("side by side: the page goes with a message on the two test sites only, guest and signed in, and never when it is switched off", async () => {
  for (const auth of [false, true]) for (const [origin, cfg, want] of [[SITE, {}, true], [PL_SITE, {}, true], [SITE, { sideBySide: false }, false], ["https://www.vidysea.com", {}, false], ["https://pathlynks.vidysea.com", {}, false]]) {
    const w = sideTab({ auth, origin, cfg, path: "/search", search: "?q=x", act: undefined, page: () => cardsPage(1) }); await askSide(w, "is it cold there?");
    assert.equal(w.turns.length, 1, origin); assert.equal("page" in w.turns[0], want, auth + " " + origin + " " + JSON.stringify(cfg)); assert.equal("outcome" in w.turns[0], false);
    w.q.h.destroy();
  }
});

// ---- 22 Dec 2026, hand-over: the student pressed the switch on PathLynks, and Vidysea opens on exactly that search ----
const ARMED = { label: "Bachelor engineering programmes in Germany", path: "/search" + DE_SEARCH, armed: true };
/** Signed in on Vidysea, with a one-time note on the first thread list. o.site: the newest chat belongs to that other site. */
function arrivalTab(arrival, o) {
  o = o || {};
  let first = true, made = 0;
  const w = sideTab(Object.assign({ auth: true, path: "/student/journey-details", fetch(url, init) {
    if (url.endsWith("/threads") && init.method === "GET") { const list = made ? [{ threadId: "owned-2" }, { threadId: "owned-1" }] : [{ threadId: "owned-1" }], b = first && arrival ? { threads: list, arrival } : { threads: list }; first = false; return resp(200, b); }
    if (url.endsWith("/threads") && init.method === "POST") { made += 1; return resp(201, { threadId: "owned-2" }); }
    if (url.endsWith("/threads/owned-1") && (o.site || o.last)) return resp(200, Object.assign({ threadId: "owned-1", turns: [{ turnId: "a", role: "user", text: "btech in germany", at: "2026-10-27T10:00:00Z" }, { turnId: "b", role: "assistant", text: o.last || "I can open Vidysea's university search.", at: "2026-10-27T10:00:01Z" }] }, o.site ? { readOnlySite: o.site } : {}));
    return null;
  } }, o));
  w.made = () => made;
  w.card = () => w.button("Open university search");
  return w;
}
test("hand-over: an armed note opens the search by itself, once, says so in one line, and the next page tells the outcome in this chat", async () => {
  const w = arrivalTab(ARMED); await w.q.h.ready; await tick(10);
  assert.deepEqual(w.loads, [SITE + ARMED.path]); assert.ok(!w.card(), "no card to press");
  assert.equal(w.q.log.textContent.split("Opening the search you asked for on PathLynks: Bachelor engineering programmes in Germany").length, 2);
  assert.doesNotMatch(w.q.log.textContent, /Opened on the site/, "one line, not two");
  assert.equal(JSON.parse(w.tab.store.get("vc-outcome")).chat, "owned-1"); assert.match(w.tab.store.get("vc-reopen"), /s$/);
  await w.q.h.refreshThreads(); await w.q.h.refreshThreads(); assert.equal(w.loads.length, 1, "once per page load"); assert.equal(w.turns.length, 0, "nothing is asked for the student"); w.q.h.destroy();
  const next = sideTab({ auth: true, path: "/search", search: DE_SEARCH, page: () => cardsPage(3), tab: w.tab });
  assert.ok(await next.until(() => next.outcomes().length)); await tick(30); assert.equal(next.outcomes().length, 1); next.q.h.destroy();
  // already on the search page: the address changes in the open tab, and the same watch runs
  const here = arrivalTab(ARMED, { path: "/search", search: "?q=old", page: () => cardsPage(3) }); here.moved = () => { here.page = () => livePage({ loading: true }); setTimeout(() => { here.page = () => cardsPage(2); }, 20); }; here.q.h.open();
  assert.ok(await here.until(() => here.outcomes().length)); assert.equal(here.hist.pushed.length, 1); assert.deepEqual(here.loads, []); assert.equal(here.outcomes()[0].page.shown, 2); here.q.h.destroy();
});
test("hand-over: a search without a country opens too; an address or a label outside the shared rules shows and opens nothing, armed or not", async () => {
  const plain = arrivalTab({ label: "University search", path: "/search?q=masters%20in%20data%20science", armed: true }); await plain.q.h.ready; await tick(5);
  assert.deepEqual(plain.loads, [SITE + "/search?q=masters%20in%20data%20science"]); plain.q.h.destroy();
  for (const bad of [{ path: "//evil.example/search?q=x" }, { path: "/settings?q=x" }, { path: "/search?q=x#frag" }, { path: "/search?q=x&next=/settings" }, { path: "/search?q=x&q=y" }, { path: "/search?q=" + "a".repeat(401) }, { label: "<img src=x>" }, { label: "" }]) for (const armed of [true, undefined]) {
    const w = arrivalTab(Object.assign({}, ARMED, bad, { armed })); await w.q.h.ready; await tick(5);
    assert.deepEqual(w.loads, [], JSON.stringify(bad)); assert.ok(!w.card(), JSON.stringify(bad)); w.q.h.destroy();
  }
});
test("hand-over: a note that is not armed, or any other mark, gives today's card; armed over typed work, a draft, a voice call or with side by side off gives the card too", async () => {
  const typed = { page: () => pn("main", {}, pn("input", { type: "text", value: "my notes" })) };
  for (const [name, note, o] of [["not armed", { armed: undefined }, {}], ["armed as text", { armed: "true" }, {}], ["armed false", { armed: false }, {}], ["typed work", {}, typed], ["typed work on a search page", {}, Object.assign({ path: "/search", search: "?q=old" }, typed)], ["switched off", {}, { cfg: { sideBySide: false } }]]) {
    const w = arrivalTab(Object.assign({}, ARMED, note), o); await w.q.h.ready; await tick(10);
    assert.deepEqual(w.loads, [], name); assert.deepEqual(w.hist.pushed, [], name); assert.ok(w.card(), name);
    w.card().fire("click"); assert.deepEqual(w.loads, [SITE + ARMED.path], name + ": the press opens it"); w.q.h.destroy();
  }
  const seen = arrivalTab(ARMED, { last: "If you are in crisis, call Tele-MANAS on 14416." }); await seen.q.h.ready; await tick(10);
  assert.deepEqual(seen.loads, [], "never after a crisis line"); assert.ok(!seen.card()); seen.q.h.destroy();
  const since = arrivalTab(ARMED), inner = since.o.fetch; since.o.fetch = (url, init) => chatOf(afterCrisis(["user", "hello"]))(url) || inner(url, init); await since.q.h.ready; await tick(10);
  assert.match(since.q.log.textContent, /14416[\s\S]*hello/); assert.deepEqual(since.loads, [], "nor when the student wrote one more line after it"); assert.ok(!since.card()); since.q.h.destroy();
});
test("hand-over: when the newest chat belongs to PathLynks a new chat is started first, so the student can type; never after a crisis line there", async () => {
  const w = arrivalTab(ARMED, { site: "PathLynks" }); await w.q.h.ready; await tick(10);
  assert.equal(w.made(), 1); assert.equal(w.q.input.readOnly, false); assert.deepEqual(w.loads, [SITE + ARMED.path]);
  assert.equal(JSON.parse(w.tab.store.get("vc-outcome")).chat, "owned-2", "the outcome belongs to the chat the student can type in"); w.q.h.destroy();
  const card = arrivalTab(Object.assign({}, ARMED, { armed: undefined }), { site: "PathLynks" }); await card.q.h.ready; await tick(10);
  assert.equal(card.made(), 1); assert.equal(card.q.input.readOnly, false); assert.ok(card.card()); assert.deepEqual(card.loads, []); card.q.h.destroy();
  for (const [name, note, o] of [["crisis line", ARMED, { site: "PathLynks", last: "Call Tele-MANAS on 14416." }], ["no note", null, { site: "PathLynks" }], ["switched off", ARMED, { site: "PathLynks", cfg: { sideBySide: false } }]]) {
    const n = arrivalTab(note, o); await n.q.h.ready; await tick(10);
    assert.equal(n.made(), 0, name); assert.equal(n.q.input.readOnly, true, name); assert.deepEqual(n.loads, [], name); n.q.h.destroy();
  }
});
test("hand-over: with the chat closed the line shows above the button; on a phone the opened search stays in view, also in a chat with no line yet", async () => {
  const note = (w) => w.q.shadow.find((n) => n.tagName === "BUTTON" && n.className === "nudge-open"), shown = (w) => !byClass(w.q.shadow, "nudge").hidden;
  const w = arrivalTab(ARMED, { nudgeMs: [100000, 100000] }); await w.q.h.ready; await tick(10);
  assert.equal(w.q.panel.hidden, true, "the chat does not open over the page by itself"); assert.ok(shown(w)); assert.match(note(w).textContent, /^Opening the search you asked for on PathLynks: /); w.q.h.destroy();
  const p = landed({ auth: true, vw: 390, vh: 800, nudgeMs: [100000, 100000], fetch: (url) => (url.endsWith("/threads/owned-1") ? resp(200, { threadId: "owned-1", turns: [] }) : null), page: () => livePage({ loading: true }) });
  await p.q.h.ready; await tick(10); assert.equal(p.q.panel.hidden, true); assert.ok(shown(p)); assert.match(note(p).textContent, /^Opened on the site: Bachelor engineering programmes in Germany$/); p.q.h.destroy();
});
// 23 Dec: the switch code. The press on PathLynks left it in a cookie for five minutes; here it is handed in once.
const CODE = "Ab3_-".repeat(6) + "xy", TALK = { label: "Master's programmes in Canada", path: "/search?q=Master%27s%20programmes%20in%20Canada&countries=Canada", talk: true, armed: true };
/** arm: the answer to the handed-in code (a note, or a whole response). o.cookie: what the browser holds. */
function codeTab(arm, o) {
  o = o || {};
  const jar = { value: "cookie" in o ? o.cookie : "theme=x; vc_switch=" + CODE + "; other=1", writes: [], reads: 0 };
  const w = arrivalTab(o.listed || null, Object.assign({ dress(doc) {
    Object.defineProperty(doc, "cookie", { configurable: true, get() { jar.reads += 1; return jar.value; }, set(v) { jar.writes.push(v); } });
  } }, o));
  const inner = w.o.fetch; w.jar = jar; w.handed = [];
  w.o.fetch = (url, init) => {
    if (!url.endsWith("/arrival/arm")) return inner(url, init);
    w.handed.push([init.method, init.body]);
    return typeof arm === "function" ? arm() : resp(200, arm ? { armed: false, arrival: arm } : { armed: false });
  };
  return w;
}
const GONE = ["vc_switch=; domain=.vidysea.com; path=/; max-age=0; secure; samesite=lax"];
test("switch code: a pressed search opens by itself although the accounts are not linked; the code is handed in once and then removed", async () => {
  const w = codeTab(ARMED); await w.q.h.ready; await tick(10);
  assert.deepEqual(w.handed, [["POST", JSON.stringify({ code: CODE })]]); assert.deepEqual(w.jar.writes, GONE);
  assert.deepEqual(w.loads, [SITE + ARMED.path]); assert.ok(!w.card()); assert.equal(w.turns.length, 0, "nothing is asked for the student"); w.q.h.destroy();
});
test("switch code: a talk goes on here only when the student says so; the chat opens on a desktop, on a phone the line shows above the button", async () => {
  const w = codeTab(TALK, { nudgeMs: [100000, 100000] }); await w.q.h.ready; await tick(10);
  assert.match(w.q.log.textContent, /On PathLynks we were talking about Master's programmes in Canada\. Shall we go on here\?/);
  assert.equal(w.q.panel.hidden, false); assert.deepEqual(w.loads, []); assert.equal(w.turns.length, 0); assert.ok(w.card(), "the search is offered too");
  w.button("Continue here").fire("click"); await tick(20);
  assert.equal(w.turns.length, 1); assert.equal(w.turns[0].text, "Let's continue with Master's programmes in Canada."); assert.ok(!w.button("Continue here"), "one press"); w.q.h.destroy();
  const s = codeTab(TALK); await s.q.h.ready; await tick(10); s.card().fire("click"); assert.deepEqual(s.loads, [SITE + TALK.path]); s.q.h.destroy();
  // Without a press (a note the list brought on a visit of the student's own), or over typed work, the chat does not open over the page: only its line shows.
  const typed = () => pn("main", {}, pn("input", { type: "text", value: "my notes" }));
  for (const [name, make] of [["not pressed", () => arrivalTab(Object.assign({}, TALK, { armed: undefined }), { nudgeMs: [100000, 100000] })], ["typed work", () => codeTab(TALK, { nudgeMs: [100000, 100000], page: typed })]]) {
    const q = make(); await q.q.h.ready; await tick(10);
    assert.equal(q.q.panel.hidden, true, name); assert.match(byClass(q.q.shadow, "nudge").textContent, /On PathLynks we were talking about/, name); assert.ok(q.card(), name); q.q.h.destroy();
  }
  const p = codeTab(TALK, { vw: 390, vh: 800, nudgeMs: [100000, 100000] }); await p.q.h.ready; await tick(10);
  assert.equal(p.q.panel.hidden, true); assert.equal(byClass(p.q.shadow, "nudge").hidden, false); assert.match(byClass(p.q.shadow, "nudge").textContent, /On PathLynks we were talking about/); p.q.h.destroy();
});
// 30 Dec (S-27): the student pressed a switch on PathLynks in the middle of a talk: Vidysea opens a new chat with the card, not the last old one.
const OLD = "I can open Vidysea's university search.";
test("arrival with a talk: a new chat with the card opens, the old chat stays in the list, and the talk goes on in the new one", async () => {
  for (const make of [() => codeTab(TALK, { last: OLD }), () => arrivalTab(TALK, { last: OLD })]) {
    const w = make(); await w.q.h.ready; await tick(10);
    assert.equal(w.made(), 1, "one new chat");
    assert.match(w.q.log.textContent, /On PathLynks we were talking about Master's programmes in Canada\. Shall we go on here\?/);
    assert.doesNotMatch(w.q.log.textContent, /btech in germany/, "not the old chat"); assert.ok(w.card()); assert.deepEqual(w.loads, []); assert.equal(w.turns.length, 0);
    const list = w.q.shadow.find((n) => n.tagName === "SELECT"); assert.deepEqual(list.children.map((n) => n.value).filter(Boolean).sort(), ["owned-1", "owned-2"], "the old chat is still there"); assert.equal(list.value, "owned-2");
    w.button("Continue here").fire("click"); await tick(20);
    assert.deepEqual(w.calls.filter((u) => u.endsWith("/turns")).map((u) => u.split("/").at(-2)), ["owned-2"]);
    await w.q.h.refreshThreads(true); await tick(5); assert.equal(w.made(), 1, "once"); w.q.h.destroy();
  }
});
test("arrival with a talk: no new chat without a press or a topic, for a search that opens by itself, in a chat with nothing in it, or after a crisis line", async () => {
  for (const [name, make, card] of [["nothing brought", () => codeTab(null, { last: OLD }), false], ["not pressed", () => arrivalTab(Object.assign({}, TALK, { armed: undefined }), { last: OLD }), true],
    ["a search", () => codeTab(ARMED, { last: OLD }), false], ["an empty chat", () => { const w = codeTab(TALK), inner = w.o.fetch; w.o.fetch = (url, init) => (url.endsWith("/threads/owned-1") ? resp(200, { threadId: "owned-1", turns: [] }) : inner(url, init)); return w; }, true], ["switched off", () => arrivalTab(TALK, { last: OLD, cfg: { sideBySide: false } }), true],
    ["crisis line", () => codeTab(TALK, { last: "If you are in crisis, call Tele-MANAS on 14416." }), false]]) {
    const w = make(); await w.q.h.ready; await tick(10);
    assert.equal(w.made(), 0, name); assert.equal(!!w.card(), card, name);
    if (name !== "an empty chat") assert.match(w.q.log.textContent, /btech in germany/, name);
    w.q.h.destroy();
  }
});
test("arrival with a talk: when no new chat can be started the card shows in the last one", async () => {
  const w = codeTab(TALK, { last: OLD }), inner = w.o.fetch;
  w.o.fetch = (url, init) => (url.endsWith("/threads") && init.method === "POST" ? resp(503, {}) : inner(url, init));
  await w.q.h.ready; await tick(10); assert.match(w.q.log.textContent, /btech in germany/); assert.ok(w.card()); assert.equal(w.q.input.readOnly, false); w.q.h.destroy();
});
test("arrival with a talk: a note that comes late still opens a new chat, unless the student has begun something", async () => {
  await Promise.all([["untouched", 1, () => undefined], ["a draft", 0, (w) => { w.q.input.value = "my question"; }], ["another chat", 1, (w) => w.q.h.newThread()]].map(async ([name, made, act]) => {
    let give; const w = codeTab(() => new Promise((done) => { give = done; }), { last: OLD });
    await w.q.h.ready; await act(w); await tick(5); give(resp(200, { armed: false, arrival: TALK })); await tick(30);
    assert.equal(w.made(), made, name); assert.ok(w.card(), name); assert.equal(w.q.input.value, name === "a draft" ? "my question" : "", name); w.q.h.destroy();
  }));
});
test("switch code: a busy or broken answer keeps the code for the next page; a used or unknown code is removed and shows nothing", async () => {
  for (const [name, arm] of [["busy", () => resp(429, { error: "rate_limited" })], ["down", () => resp(503, {})], ["offline", () => { throw new Error("offline"); }]]) {
    const w = codeTab(arm); await w.q.h.ready; await tick(10); assert.equal(w.handed.length, 1, name); assert.deepEqual(w.jar.writes, [], name); assert.ok(!w.card(), name); assert.equal(w.q.input.readOnly, false, name); w.q.h.destroy();
  }
  const out = codeTab(() => resp(401, { error: "unauthorized" })); await out.q.h.ready; await tick(10); assert.deepEqual(out.jar.writes, GONE, "a signed-out answer drops the code"); assert.ok(!out.card()); out.q.h.destroy();
  const used = codeTab(null); await used.q.h.ready; await tick(10); assert.deepEqual(used.jar.writes, GONE); assert.ok(!used.card()); used.q.h.destroy();
  for (const bad of [{ label: "<b>x</b>" }, { path: "//evil.example/search?q=x" }]) { const w = codeTab(Object.assign({}, TALK, bad)); await w.q.h.ready; await tick(10); assert.ok(!w.card(), JSON.stringify(bad)); assert.ok(!w.button("Continue here")); w.q.h.destroy(); }
});
test("switch code: never handed in by a guest, on another site, switched off, malformed, or when the list already brought the note; nothing shows after a crisis line", async () => {
  for (const [name, o] of [["guest", { auth: false }], ["switched off", { cfg: { sideBySide: false } }], ["PathLynks", { origin: PL_SITE }], ["the real site", { origin: "https://www.vidysea.com" }],
    ["too short", { cookie: "vc_switch=abc" }], ["another name", { cookie: "xvc_switch=" + CODE }], ["odd letters", { cookie: "vc_switch=" + CODE.slice(1) + "%" }], ["none", { cookie: "" }], ["listed", { listed: ARMED }]]) {
    const w = codeTab(TALK, o); await w.q.h.ready; await tick(10);
    assert.deepEqual(w.handed, [], name); assert.deepEqual(w.jar.writes, [], name); assert.ok(!w.button("Continue here"), name); w.q.h.destroy();
  }
  const c = codeTab(TALK, { last: "If you are in crisis, call Tele-MANAS on 14416." }); await c.q.h.ready; await tick(10);
  assert.ok(!c.button("Continue here")); assert.ok(!c.card()); assert.deepEqual(c.loads, []); c.q.h.destroy();
});
test("side by side: a guest's chat is read back on every page of the tab without opening it, so the next question has its context", async () => {
  const w = sideTab({ path: "/courses", tab: tabSession(REOPEN_ID), act: undefined }); await tick(20);
  assert.equal(w.calls.filter((u) => u.endsWith("/history")).length, 1); assert.equal(w.q.panel.hidden, true, "it stays closed");
  w.q.h.open(); assert.match(w.q.log.textContent, /i want btech from germany[\s\S]*Opening the university search/); assert.doesNotMatch(w.q.log.textContent, /Hi, I am/, "no second greeting");
  await sendText(w.q, "is it cold there?"); await tick(10); assert.match(JSON.stringify(w.turns[0].context), /i want btech from germany/); w.q.h.destroy();
  const crisis = tabSession(REOPEN_ID); crisis.store.set("vc-guest-crisis", "1");
  for (const [name, o] of [["no chat in this tab", { tab: tabSession() }], ["after a crisis reply in this tab", { tab: crisis }], ["switched off", { tab: tabSession(REOPEN_ID), cfg: { sideBySide: false } }], ["another site", { tab: tabSession(REOPEN_ID), origin: "https://www.vidysea.com" }]]) {
    const n = sideTab(Object.assign({ path: "/courses" }, o)); await tick(20); assert.equal(n.calls.length, 0, name); n.q.h.open(); assert.match(n.q.log.textContent, /Virtual Counsellor/, name); n.q.h.destroy();
  }
  const empty = sideTab({ path: "/courses", tab: tabSession(REOPEN_ID), guestLog: [] }); await tick(20); empty.q.h.open(); assert.match(empty.q.log.textContent, /Virtual Counsellor/, "nothing to read back: the greeting"); empty.q.h.destroy();
});
test("hand-over: on Vidysea's own signed-in route a newest chat of PathLynks is shown to read, not refused, and an armed search starts a chat to type in", async () => {
  const turns = [{ turnId: "a", role: "user", text: "btech in germany", at: "2026-10-27T10:00:00Z" }, { turnId: "b", role: "assistant", text: "I can open the search.", at: "2026-10-27T10:00:01Z" }];
  for (const arrival of [undefined, ARMED]) {
    const world = dxWorld({ vc: (url, init) => (url === DX_CHAT + "/threads/owned-1" ? resp(200, { threadId: "owned-1", readOnlySite: "PathLynks", turns }) : url === DX_CHAT + "/threads" && init.method === "GET" ? resp(200, Object.assign({}, threadList, arrival ? { arrival } : {})) : undefined) });
    const site = sitePage("/student/journey-details"), tab = tabSession();
    const q = setup(DX_CFG(), { fetch: world.fetch, location: site.loc, history: site.hist, sessionStorage: tab.storage, now: () => world.now, profilePollMs: [] });
    q.doc.querySelectorAll = () => []; await q.h.ready; q.h.open();
    assert.doesNotMatch(q.log.textContent, /couldn't verify/);
    if (arrival) { assert.equal(q.input.readOnly, false); assert.deepEqual(site.loc.assigned, [SITE + ARMED.path]); assert.equal(JSON.parse(tab.store.get("vc-outcome")).chat, "owned-2"); }
    else { assert.match(q.log.textContent, /btech in germany[\s\S]*Continue this conversation on PathLynks/); assert.equal(q.input.readOnly, true); assert.deepEqual(site.loc.assigned, []); }
    q.h.destroy();
  }
});

// ---- 22 Dec 2026 (side by side, step C): the chat beside the page, nothing covered, and the page's own windows left alone ----
/** The page around the chat has a size: fixed boxes with a rectangle, found by point as a browser finds them. boxes: [{l,t,r,b, position, compare}]. */
function laidOut(boxes) {
  const node = (b) => { const n = pn(b.compare ? "button" : "div", b.compare ? { "data-search-compare-fab": "" } : {}, b.compare ? "COMPARE 2" : "bar"); n.box = { left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t }; n.position = b.position || "fixed"; return n; };
  const all = { nodes: boxes.map(node) };
  all.set = (next) => { all.nodes = next.map(node); };
  all.dress = (doc, win) => {
    const look = doc.querySelectorAll;
    doc.querySelectorAll = (sel) => { const own = all.nodes.filter((n) => n.matches(sel)); return own.length ? own : look(sel); };
    doc.elementsFromPoint = (x, y) => all.nodes.filter((n) => x >= n.box.left && x < n.box.right && y >= n.box.top && y < n.box.bottom).concat([doc.body, doc.documentElement]);
    win.getComputedStyle = (e) => ({ position: e.position || "static", visibility: "visible", opacity: "1", pointerEvents: e === doc.body && all.modal ? "none" : "auto" });
    win.removeEventListener = (t, fn) => { win.handlers[t] = (win.handlers[t] || []).filter((f) => f !== fn); };
  };
  return all;
}
const HEADER = { l: 8, t: 8, r: 1351, b: 66 }, FAB_WIDE = { compare: true, l: 1194, t: 544, r: 1342, b: 592 }, FAB_PHONE = { compare: true, l: 210, t: 584, r: 370, b: 640 };
const dockOf = (w) => w.q.doc.documentElement.find((n) => n.attrs && "data-vc-dock" in n.attrs), rootOf = (w) => byClass(w.q.shadow, "root");
const isDocked = (w) => { const on = hasCls(rootOf(w), "docked"); assert.equal(!!dockOf(w), on, "the page's rule and the chat's place go together"); return on; };
const liftOf = (w) => [rootOf(w).style._p["--lift"], w.q.panel.style._p["--lift"]];
const remeasure = async (w) => { (w.q.win.handlers.scroll || []).slice().forEach((f) => f({ type: "scroll" })); await tick(6); };
for (const auth of [false, true]) test("dock: from 1280 px the open chat is a column beside the page, below the site's header; closing, a narrow window and destroy undo all of it (" + (auth ? "signed in" : "guest") + ")", async () => {
  const lay = laidOut([HEADER, FAB_WIDE]), w = sideTab({ auth, vw: 1366, vh: 768, dress: lay.dress });
  await w.q.h.ready; await tick(6); assert.equal(isDocked(w), false, "closed: the page keeps its full width"); assert.equal(dockOf(w), null);
  w.q.h.open(); await tick(6); assert.equal(isDocked(w), true);
  const css = dockOf(w).textContent.replace(/\s+/g, " ");
  assert.match(css, /html\{width:calc\(100% - 360px\)!important;min-width:0!important\}/); assert.match(css, /button\[data-search-compare-fab\]\{translate:-360px 0!important\}/, "the site's Compare button moves out from under the chat");
  assert.doesNotMatch(css, /margin/, "a margin does not make the page narrower there");
  assert.equal(w.q.panel.style.top, "70px", "4 px below the header, so Log in and the menu stay reachable");
  assert.equal(w.q.panel.style.width, undefined, "the place comes from the stylesheet");
  w.q.close.fire("click"); assert.equal(isDocked(w), false, "closed: undone"); assert.equal(w.q.panel.style.top, ""); assert.ok(w.q.doc.activeElement === w.q.bubble);
  w.q.bubble.fire("click"); await tick(6); assert.equal(isDocked(w), true, "opened again");
  w.q.win.resizeTo(1279, 768); assert.equal(isDocked(w), false, "1279 px"); assert.equal(dockOf(w), null); w.q.win.resizeTo(1280, 768); assert.equal(isDocked(w), true, "1280 px");
  lay.set([]); await remeasure(w); assert.equal(w.q.panel.style.top, "0px", "the site hides its header on the way down: the column uses that room");
  lay.set([HEADER]); lay.modal = true; await remeasure(w); assert.equal(w.q.panel.style.top, "0px"); lay.modal = false; await remeasure(w); assert.equal(w.q.panel.style.top, "70px");
  lay.set([]); lay.modal = true; await remeasure(w); assert.equal(w.q.panel.style.top, "70px", "with a window of the site open nothing behind it can be measured: the last place stays");
  w.q.h.destroy(); assert.equal(dockOf(w), null, "destroy: undone");
});
test("dock: a size or a place the student dragged wins; a plain press on the header changes nothing", async () => {
  const lay = laidOut([HEADER]), w = sideTab({ vw: 1366, vh: 768, dress: lay.dress }); w.q.h.open(); await tick(6);
  w.q.head.fire("pointerdown", { clientX: 1100, clientY: 90 }); w.q.head.fire("pointermove", { clientX: 1101, clientY: 91, buttons: 1 }); w.q.head.fire("pointerup", {});
  assert.equal(isDocked(w), true, "a press is not a drag"); assert.equal(w.q.panel.style.left, undefined);
  w.q.panel.getBoundingClientRect = () => ({ left: 991, top: 70, width: 360, height: 698, right: 1351, bottom: 768 });
  w.q.head.fire("pointerdown", { clientX: 1100, clientY: 90 }); w.q.head.fire("pointermove", { clientX: 900, clientY: 130, buttons: 1 }); w.q.head.fire("pointerup", {});
  assert.equal(isDocked(w), false); assert.equal(dockOf(w), null, "the page gets its width back");
  assert.deepEqual([w.q.panel.style.left, w.q.panel.style.top, w.q.panel.style.width, w.q.panel.style.height], ["791px", "110px", "360px", "560px"], "a window again, small enough to move about");
  w.q.win.resizeTo(1400, 800); w.q.close.fire("click"); w.q.bubble.fire("click"); await tick(6); assert.equal(isDocked(w), false, "it stays where the student put it"); w.q.h.destroy();
});
test("dock: no other site, layout or setting gets the column", async () => {
  for (const [name, o] of [["the real site", { origin: "https://www.vidysea.com" }], ["the real PathLynks", { origin: "https://pathlynks.vidysea.com" }], ["switched off", { cfg: { sideBySide: false } }], ["the page layout", { cfg: { layout: "page" } }]]) {
    const lay = laidOut([HEADER, FAB_WIDE]), w = sideTab(Object.assign({ vw: 1366, vh: 768, dress: lay.dress }, o)); w.q.h.open(); await tick(6);
    assert.equal(isDocked(w), false, name);
    for (const type of ["pointerdown", "mousedown", "touchstart", "click", "focusin"]) assert.equal((w.q.h.host.handlers[type] || []).length, 0, name + ": " + type);
    assert.equal((w.q.win.handlers.focusout || []).length, 0, name); assert.equal(w.q.panel.style._p["--lift"], undefined, name); w.q.h.destroy();
  }
  const css = byClass(sideTabOnce().q.shadow, "root").parentNode.children[0].textContent;
  assert.match(css, /\.root\.docked \.panel\{[^}]*top:70px;right:0;bottom:var\(--lift,0px\);left:auto;width:360px;height:auto/); assert.match(css, /\.root\.docked \.bubble[^{]*\{display:none\}/, "the button would sit on the message box");
});
function sideTabOnce() { const w = sideTab(); w.q.h.destroy(); return w; }
test("nothing covered: below 1280 px the open chat stays above the site's Compare button and any fixed bar, and below its header; the button moves only when it would cover something", async () => {
  const phone = { vw: 390, vh: 800 }, head = { l: 0, t: 8, r: 390, b: 66 };
  const lay = laidOut([head, FAB_PHONE]), w = sideTab(Object.assign({ dress: lay.dress }, phone)); await tick(6);
  assert.deepEqual(liftOf(w), ["0px", "0px"], "closed: they do not touch, nothing moves");
  w.q.panel.getBoundingClientRect = () => ({ left: 8, right: 382, width: 374, top: 160, bottom: 720, height: 560 });
  w.q.h.open(); await tick(6); assert.deepEqual(liftOf(w), ["0px", "144px"], "800 - 584 + 8, less the 80 px it already has");
  assert.equal(w.q.panel.style.maxHeight, "506px", "from the header's edge to the Compare button");
  lay.set([head]); await remeasure(w); assert.deepEqual(liftOf(w), ["0px", "0px"], "the button went: back to its place"); assert.ok(!w.q.panel.style.maxHeight);
  lay.set([{ l: 0, t: 590, r: 390, b: 650 }]); await remeasure(w); assert.deepEqual(liftOf(w), ["0px", "138px"], "a bar of the site");
  for (const [name, b] of [["part of the page that is not fixed", { l: 0, t: 590, r: 390, b: 650, position: "sticky" }], ["taller than a bar", { l: 0, t: 500, r: 390, b: 640 }], ["a small button", { l: 300, t: 590, r: 350, b: 640 }], ["in the upper half", { l: 0, t: 300, r: 390, b: 350 }]]) {
    lay.set([b]); await remeasure(w); assert.deepEqual(liftOf(w), ["0px", "0px"], name);
  }
  lay.set([{ l: 0, t: 700, r: 390, b: 800 }, FAB_PHONE]); await remeasure(w); assert.deepEqual(liftOf(w), ["224px", "224px"], "a cookie banner pushed the round button onto Compare: it goes above both");
  w.q.win.resizeTo(390, 420); lay.set([{ compare: true, l: 210, t: 204, r: 370, b: 260 }]); await remeasure(w); assert.deepEqual(liftOf(w), ["0px", "0px"], "a very low window has no room for that: the chat stays readable");
  w.q.h.destroy();
  const lap = laidOut([Object.assign({}, FAB_WIDE, { l: 1028, r: 1176 })]), d = sideTab({ vw: 1200, vh: 768, dress: lap.dress }); d.q.panel.getBoundingClientRect = () => ({ left: 748, right: 1188, width: 440, top: 200, bottom: 684, height: 484 });
  d.q.h.open(); await tick(6); assert.deepEqual(liftOf(d), ["0px", "148px"], "768 - 544 + 8, less 84"); d.q.close.fire("click"); await tick(6); assert.deepEqual(liftOf(d), ["0px", "0px"]); d.q.h.destroy();
  const left = laidOut([{ compare: true, l: 20, t: 544, r: 168, b: 592 }]), e = sideTab({ vw: 1200, vh: 768, dress: left.dress }); e.q.panel.getBoundingClientRect = d.q.panel.getBoundingClientRect; e.q.h.open(); await tick(6); assert.deepEqual(liftOf(e), ["0px", "0px"], "not under the chat"); e.q.h.destroy();
});
test("keyboard: on a phone the chat sits on top of the keyboard while its box is in use, and drops back; pinch zoom and other fields do nothing", async () => {
  const lay = laidOut([FAB_PHONE]), vv = { height: 800, offsetTop: 0, scale: 1, on: {}, addEventListener(t, fn) { (vv.on[t] = vv.on[t] || []).push(fn); }, removeEventListener(t, fn) { vv.on[t] = (vv.on[t] || []).filter((f) => f !== fn); } };
  const w = sideTab({ vw: 390, vh: 800, dress(doc, win) { lay.dress(doc, win); win.visualViewport = vv; } });
  w.q.panel.getBoundingClientRect = () => ({ left: 8, right: 382, width: 374, top: 160, bottom: 720, height: 560 });
  const at = async (height, o) => { Object.assign(vv, { height, offsetTop: 0, scale: 1 }, o || {}); (vv.on.resize || []).slice().forEach((f) => f({ type: "resize" })); await tick(6); return [liftOf(w)[1], w.q.panel.style.maxHeight || ""]; };
  w.q.h.open(); w.q.shadow.activeElement = w.q.input;
  assert.deepEqual(await at(460), ["268px", "444px"], "340 px of keyboard, 8 px of air, less the 80 px it already has");
  assert.deepEqual(await at(460, { offsetTop: 40 }), ["228px", "444px"], "the browser moved the view down by 40 px");
  assert.deepEqual(await at(800), ["144px", ""], "the keyboard went: above Compare again");
  assert.deepEqual(await at(400, { scale: 2 }), ["144px", ""], "pinch zoom is not a keyboard"); assert.deepEqual(await at(740), ["144px", ""], "the browser's own bar is not a keyboard");
  w.q.shadow.activeElement = null; assert.deepEqual(await at(460), ["144px", ""], "the student types in a field of the page");
  w.q.h.destroy(); assert.equal((vv.on.resize || []).length + (vv.on.scroll || []).length, 0, "nothing left listening");
});
test("events: a press or the focus inside the chat never reaches the page's own listeners, so an open filter window of the site stays open", async () => {
  const lay = laidOut([]), w = sideTab({ vw: 1366, vh: 768, dress: lay.dress }), host = w.q.h.host, seen = [];
  for (const type of ["pointerdown", "mousedown", "touchstart", "click", "focusin", "wheel", "touchmove", "input", "keydown"]) w.q.doc.body.addEventListener(type, () => seen.push(type));
  assert.equal(host.style._p["pointer-events"], "auto", "clickable although the site switches presses off for the page");
  for (const type of ["pointerdown", "mousedown", "touchstart", "click", "focusin", "wheel", "touchmove"]) { const ev = host.fire(type); assert.equal(ev.defaultPrevented, false, type + ": the press itself still works"); }
  assert.deepEqual(seen, []); host.fire("input"); host.fire("keydown"); assert.deepEqual(seen, ["input", "keydown"], "nothing else is held back");
  const out = (target, to) => { let stopped = false; (w.q.win.handlers.focusout || []).forEach((f) => f({ type: "focusout", target, relatedTarget: to, stopPropagation() { stopped = true; } })); return stopped; };
  const field = pn("input", {}), windowOfSite = pn("div", { role: "dialog" }, field), plain = pn("input", {}); pn("main", {}, windowOfSite);
  assert.equal(out(field, host), true, "from the site's window into the chat: the window does not pull the focus back"); assert.equal(out(field, plain), false); assert.equal(out(field, null), false);
  assert.equal(out(plain, host), false, "an ordinary field of the page still learns that it was left"); lay.modal = true; assert.equal(out(plain, host), true, "the page is switched off behind a window");
  w.q.h.destroy(); assert.equal((w.q.win.handlers.focusout || []).length, 0);
});
test("compare: a reply that names universities on the page points once to the site's own + Compare; the chat never presses it", async () => {
  const POINT = /To compare them, press "\+ Compare" on their cards on the page\./, count = (w) => w.q.log.textContent.split(POINT).length - 1;
  const pageOf = cardsPage(3), w = landed({ page: () => pageOf, turn: (b) => (b.outcome ? null : okReply(b.text === "one" ? "University 1 is in City 1." : "University 1 and University 2 both teach it.")) });
  assert.ok(await w.until(() => POINT.test(w.q.log.textContent))); assert.equal(count(w), 1);
  await sendText(w.q, "which ones teach it?"); await tick(10); assert.match(w.q.log.textContent, /both teach it/); assert.equal(count(w), 1, "said once for a search");
  assert.equal(pageOf.querySelectorAll("button").reduce((n, b) => n + b.clicks, 0), 0, "nothing on the page was pressed"); w.q.h.destroy();
  for (const [name, o, text] of [
    ["one university is nothing to compare", {}, "one"],
    ["the cards have no such button", { page: () => { const p = cardsPage(3); p.querySelectorAll("button").forEach((b) => { b.gone = true; }); return p; } }, "two"],
    ["the reply says it already", { turn: () => okReply("Use compare to see University 1 and University 2 together.") }, "two"],
    ["another page", { path: "/courses", search: "", page: () => pn("main", {}) }, "two"],
    ["switched off", { cfg: { sideBySide: false } }, "two"],
  ]) {
    const n = sideTab(Object.assign({ path: "/search", search: "?q=btech", page: () => cardsPage(3), turn: (b) => okReply(b.text === "one" ? "University 1 is in City 1." : "University 1 and University 2 both teach it.") }, o));
    await askSide(n, text); assert.match(n.q.log.textContent, /University 1/, name); assert.doesNotMatch(n.q.log.textContent, /To compare them/, name); n.q.h.destroy();
  }
  const hi = sideTab({ auth: true, path: "/search", search: "?q=btech", page: () => cardsPage(3), turn: () => okReply("पेज पर University 1 और University 2 दिख रही हैं।") }); await askSide(hi, "कौन सी हैं?");
  assert.match(hi.q.log.textContent, /"\+ Compare"/); assert.doesNotMatch(hi.q.log.textContent, /To compare them/); hi.q.h.destroy();
});

// 31 Dec (w24): a Hinglish chat gets the two fixed lines in Hinglish, an English chat stays English.
test("w24 lines: in a Hinglish chat the compare line and the Opened line are Hinglish; English stays English", async () => {
  const hl = sideTab({ auth: true, path: "/search", search: "?q=btech", page: () => cardsPage(3), turn: () => okReply("Page par University 1 aur University 2 dikh rahi hain, aap dekh sakte hain.") });
  await askSide(hl, "kaun si hain batao?");
  assert.match(hl.q.log.textContent, /"\+ Compare"/); assert.doesNotMatch(hl.q.log.textContent, /To compare them|इनकी तुलना/); assert.match(hl.q.log.textContent, /Inhe compare karne ke liye/); hl.q.h.destroy();
  const en = sideTab({ auth: true, path: "/search", search: "?q=btech", page: () => cardsPage(3), turn: () => okReply("University 1 and University 2 both teach it.") });
  await askSide(en, "which ones teach it?");
  assert.match(en.q.log.textContent, /To compare them, press "\+ Compare"/); assert.doesNotMatch(en.q.log.textContent, /Inhe compare/); en.q.h.destroy();
});
test("w24 lines: the Opened-on-the-site line follows the language of the chat", async () => {
  for (const [ask, say, re] of [["germany mein btech karna hai, kya kar sakta hoon", "Germany mein kai sarkari university hain aur aap wahan padh sakte hain.", /Site par khola: Bachelor engineering programmes in Germany/], ["i want btech from germany", "Germany has many public universities.", /Opened on the site: Bachelor engineering programmes in Germany/]]) {
    const page = sitePage("/search"); const q = siteSetup(page, async () => actReply(DE_ACT, { message: say }));
    q.h.open(); await sendText(q, ask);
    assert.match(q.log.textContent, re, ask); q.h.destroy();
  }
});

// The same in a real browser. Every request is answered here, so nothing leaves this machine: the page only carries the site's name.
test("dock and events (real browser): the page gets narrower without a sideways scroll bar, nothing of the site is covered, and a window of the site stays open", async (t) => {
  const browser = await rbLaunch(t); if (!browser) return;
  try {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" })).newPage();
    await page.addInitScript(() => { window.__vcWidgetMounted = true; });
    await page.route("**/*", (route) => (new URL(route.request().url()).pathname === "/search" ? route.fulfill({ contentType: "text/html", body: `<!doctype html><html style="width:100%"><head><style>
      html,body{margin:0} header{position:fixed;top:8px;left:0;right:0;height:58px;background:#eee;display:flex;justify-content:flex-end} main{padding-top:80px;height:3000px}
      [data-search-compare-fab]{position:fixed;right:24px;top:544px;width:148px;height:48px;z-index:45} [role=dialog]{position:fixed;left:100px;top:100px;width:400px;height:300px;background:#fff;pointer-events:auto}</style></head>
      <body><header><button id="login">Log in</button></header><main><div id="col">results</div></main><button data-search-compare-fab>COMPARE 2</button></body></html>` }) : route.fulfill({ status: 404, contentType: "application/json", body: "{}" })));
    await page.goto("https:" + "//dev-new.vidysea.com/search?q=btech"); await page.addScriptTag({ content: WIDGET_SRC() });
    await page.evaluate(() => { window.__h = window.VCWidget.mount({ ok: true, errors: [], mode: "key", key: "vck_pub_acme_SECRETSECRETSECRET", turnUrl: "https:" + "//vc.example.org/v1/public/chat/turns", title: "Career Counsellor", color: "#1f5fbf", voice: false, site: "acme" }, document, async () => new Response("{}", { status: 404 }), { win: window, nudgeMs: [100000, 100000] }); });
    const look = () => page.evaluate(() => {
      const r = (n) => { const b = n.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width) }; }, s = window.__h.host.shadowRoot, vw = document.documentElement.clientWidth;
      const top = (n) => { const b = n.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return hit === n; };
      return { vw, vh: innerHeight, panel: r(s.querySelector(".panel")), box: r(s.querySelector("textarea")), body: r(document.body), fab: r(document.querySelector("[data-search-compare-fab]")), fabFree: top(document.querySelector("[data-search-compare-fab]")), loginFree: top(document.querySelector("#login")), side: document.documentElement.scrollWidth > vw, bubble: s.querySelector(".bubble").getClientRects().length };
    });
    const before = await look(); assert.equal(before.body.w, before.vw); assert.equal(before.fab.r, before.vw - 24);
    await page.evaluate(() => window.__h.open()); await page.waitForTimeout(80); const open = await look();
    assert.deepEqual([open.panel.w, open.panel.r, open.panel.t, open.panel.b], [360, open.vw, 70, open.vh], "a column from below the header to the bottom"); assert.equal(open.body.w, open.vw - 360); assert.equal(open.side, false);
    assert.equal(open.fab.r, open.vw - 24 - 360); assert.equal(open.fabFree, true); assert.equal(open.loginFree, true); assert.equal(open.bubble, 0); assert.ok(open.box.b <= open.vh);
    // a window as the site draws it: presses are off for the page, a press or the focus outside closes it or is pulled back
    await page.evaluate(() => {
      const d = document.createElement("div"); d.setAttribute("role", "dialog"); d.innerHTML = "<input id=in>"; document.body.appendChild(d); document.body.style.pointerEvents = "none"; d.querySelector("input").focus(); window.__closed = 0;
      const out = (e) => { if (!d.contains(e.target)) window.__closed++; }; document.addEventListener("pointerdown", out); document.addEventListener("focusin", out);
      document.addEventListener("focusout", (e) => { if (e.relatedTarget && !d.contains(e.relatedTarget)) d.querySelector("input").focus(); });
    });
    await page.mouse.click((open.box.l + open.box.r) / 2, (open.box.t + open.box.b) / 2); await page.keyboard.type("hello");
    const kept = await page.evaluate(() => ({ closed: window.__closed, typed: window.__h.host.shadowRoot.querySelector("textarea").value }));
    assert.deepEqual(kept, { closed: 0, typed: "hello" }, "the window stays open and the chat can be typed in");
    await page.evaluate(() => { document.querySelector("[role=dialog]").remove(); document.body.style.pointerEvents = ""; }); await page.evaluate(() => window.__h.close()); const after = await look();
    assert.deepEqual([after.body, after.fab], [before.body, before.fab], "closed: the page is as it was");
    for (const [w, h] of [[1200, 768], [390, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate((phone) => { const f = document.querySelector("[data-search-compare-fab]"); f.style.cssText = phone ? "right:20px;top:584px;width:160px;height:56px" : ""; window.__h.open(); }, w === 390);
      await page.waitForFunction(() => { const p = window.__h.host.shadowRoot.querySelector(".panel"); return parseInt(p.style.getPropertyValue("--lift"), 10) > 0 && p.getBoundingClientRect().bottom <= document.querySelector("[data-search-compare-fab]").getBoundingClientRect().top; }, null, { timeout: 5000 }).catch(() => {}); // the place is taken on the next drawn frame
      const s = await look(); assert.equal(s.fabFree, true, w + " px " + JSON.stringify(s)); assert.equal(s.loginFree, true, w + " px"); assert.ok(s.panel.b <= s.fab.t && s.panel.t >= 66 && s.panel.b - s.panel.t >= 240, w + " px " + JSON.stringify(s.panel)); assert.equal(s.body.w, s.vw); await page.evaluate(() => window.__h.close());
    }
  } finally { await browser.close(); }
});

test("24 Dec (T-03): a busy guest chat sends the same message again by itself and the answer is shown once", async () => {
  const timers = [], sent = [];
  const si = globalThis.setInterval, ci = globalThis.clearInterval;
  globalThis.setInterval = (fn) => { timers.push(fn); return timers.length; };
  globalThis.clearInterval = () => {};
  try {
    const r = setup({}, { fetch: async (_url, init) => { sent.push(JSON.parse(init.body)); return sent.length === 1 ? resp(429, {}, { "retry-after": "3" }) : okReply("Here is your answer"); } });
    r.h.open();
    await sendText(r, "Which stream suits me?");
    assert.equal(byClass(r.shadow, "status").getAttribute("aria-live"), "polite");
    assert.equal(sent.length, 1);
    const run = timers.at(-1);
    for (let i = 0; i < 3; i++) run();
    await tick(); await tick();
    assert.equal(sent.length, 2);
    assert.equal(JSON.stringify(sent[1]).includes("Which stream suits me?"), true);
    assert.match(r.log.textContent, /Here is your answer/);
    assert.doesNotMatch(r.log.textContent, /too fast/);
    assert.equal(r.log.textContent.split("Which stream suits me?").length - 1, 1);
    // the chat is taken off the page while the message waits: it never goes out, and both texts are held for the next mount
    let calls = 0;
    const d = setup({}, { fetch: async () => { calls++; return resp(429, {}, { "retry-after": "5" }); } });
    d.h.open();
    await sendText(d, "waiting words");
    d.input.value = "also this";
    const late = timers.at(-1);
    d.h.destroy();
    for (let i = 0; i < 6; i++) late();
    await tick(); await tick();
    assert.equal(calls, 1);
  } finally { globalThis.setInterval = si; globalThis.clearInterval = ci; }
});

// 25 Dec (T-19): dev-new sets no data-vc-signin-url, so the refusal had no button; the site's own "Log in" link is the page to open.
test("signin button: a site with no setting lends its own log-in link; any other link, a signed-in student or the invitation off gives none", async () => {
  const body = { state: "sign_in_required", message: "Please sign in.", claims: [], sources: [] };
  const shown = async (cfg, href) => {
    const q = setup(cfg, { dress: (doc) => { doc.querySelector = (sel) => (href !== null && /login/.test(sel) ? { getAttribute: () => href } : null); }, fetch: async () => resp(200, body) });
    q.h.open();
    await sendText(q, "question");
    return q.log.findAll(hasClass("signin")).map((a) => a.href);
  };
  assert.deepEqual(await shown({}, "/login"), ["/login"]);
  assert.deepEqual(await shown({ signInUrl: "/signin?next=home" }, "/login"), ["/signin?next=home"], "the site's own setting wins");
  for (const bad of [null, "https://evil.test/login", "//evil.test", "javascript:alert(1)"]) assert.deepEqual(await shown({}, bad), [], String(bad));
  assert.deepEqual(await shown({ signinInvite: false }, "/login"), []);
});

// ---- 28 Dec 2026 (phone size): the chat beside the site on a phone can be made half or full height; nothing covered, keyboard safe ----
const sizerOf = (w) => byClass(w.q.shadow, "sizer");
const roomOf = (w) => w.q.doc.documentElement.findAll((n) => n.attrs && "data-vc-room" in n.attrs);
const PHONE = { vw: 390, vh: 800, nudgeMs: [100000, 100000] };
test("phone size: a handle of 44 px sizes the chat by tap, keys and drag; aria-expanded says which; the choice is kept in this tab only", async () => {
  const w = sideTab(PHONE); await w.q.h.ready; w.q.h.open(); await tick(6);
  const s = sizerOf(w), panel = w.q.panel;
  assert.ok(s, "a handle"); assert.equal(s.tagName, "BUTTON"); assert.equal(s.type, "button");
  assert.equal(panel.getAttribute("data-size"), "full"); assert.equal(s.getAttribute("aria-expanded"), "true"); assert.ok(s.getAttribute("aria-label"));
  assert.equal(panel.children[0], s, "the handle is the first thing in the panel");
  s.fire("click"); assert.equal(panel.getAttribute("data-size"), "half"); assert.equal(s.getAttribute("aria-expanded"), "false"); assert.equal(w.tab.store.get("vc-size"), "half");
  s.fire("click"); assert.equal(panel.getAttribute("data-size"), "full"); assert.equal(w.tab.store.get("vc-size"), "full");
  s.fire("keydown", { key: "ArrowDown" }); assert.equal(panel.getAttribute("data-size"), "half");
  s.fire("keydown", { key: "ArrowUp" }); assert.equal(panel.getAttribute("data-size"), "full");
  s.fire("pointerdown", { clientY: 400, pointerId: 3 }); s.fire("pointermove", { clientY: 460, pointerId: 3, buttons: 1 }); s.fire("pointerup", { clientY: 470, pointerId: 3 });
  assert.equal(panel.getAttribute("data-size"), "half", "dragged down");
  s.fire("click"); assert.equal(panel.getAttribute("data-size"), "half", "the click that ends a drag is not a second tap");
  s.fire("pointerdown", { clientY: 470, pointerId: 4 }); s.fire("pointerup", { clientY: 380, pointerId: 4 }); assert.equal(panel.getAttribute("data-size"), "full", "dragged up");
  s.fire("pointerdown", { clientY: 470, pointerId: 5 }); s.fire("pointerup", { clientY: 472, pointerId: 5 }); s.fire("click"); assert.equal(panel.getAttribute("data-size"), "half", "a short press is a tap");
  s.fire("pointerdown", { clientY: 470, pointerId: 6 }); s.fire("pointerup", { clientY: 380, pointerId: 6 }); assert.equal(panel.getAttribute("data-size"), "full");
  await new Promise((r) => setTimeout(r, 340)); s.fire("click"); assert.equal(panel.getAttribute("data-size"), "half", "no click followed the drag: the next key press still works");
  const css = byClass(w.q.shadow, "root").parentNode.children[0].textContent;
  assert.match(css, /\.sizer\{display:none/, "not drawn above phone width");
  const phone = /@media \(max-width:480px\)\{([^@]*?)\}\s*\n/.exec(css) || [null, css];
  assert.match(css, /@media \(max-width:480px\)\{[^@]*\.sizer\{display:flex/, "drawn on a phone");
  assert.match(css, /\.sizer\{[^}]*min-height:44px/, "44 px tap target"); assert.match(css, /\.sizer\{[^}]*touch-action:none/);
  assert.match(css, /\.root\[data-layout=float\] \.panel\[data-size=half\]\{height:/);
  assert.doesNotMatch(css, /data-size[^}]*transition|\.sizer[^}]*transition/, "no motion to reduce");
  w.q.h.destroy();
});
test("phone size: a size dragged by the header gives way to the handle; the handle is not built where there is no side by side", async () => {
  const w = sideTab(PHONE); await w.q.h.ready; w.q.h.open(); await tick(6);
  w.q.head.fire("pointerdown", { clientX: 100, clientY: 30, pointerId: 9 }); w.q.head.fire("pointerup", { pointerId: 9 });
  assert.ok(w.q.panel.style.height, "the first press on the header froze the panel"); 
  sizerOf(w).fire("click");
  assert.equal(w.q.panel.style.height || "", ""); assert.equal(w.q.panel.style.left || "", ""); assert.equal(w.q.panel.getAttribute("data-size"), "half");
  w.q.h.destroy();
  const off = sideTab(Object.assign({ cfg: { sideBySide: false } }, PHONE)); await off.q.h.ready; assert.equal(sizerOf(off), null); off.q.h.destroy();
  const wide = sideTab({ vw: 1280, vh: 800 }); await wide.q.h.ready; wide.q.h.open(); await tick(6); sizerOf(wide).fire("click"); assert.ok(wide.q.panel.getAttribute("data-size")); wide.q.h.destroy();
});
test("phone size: the chosen size survives a page change on the same site, the way open and closed does", async () => {
  const tab = tabSession(REOPEN_ID);
  const first = sideTab(Object.assign({ tab }, PHONE)); await first.q.h.ready; first.q.h.open(); await tick(6); sizerOf(first).fire("click"); first.q.h.destroy();
  assert.equal(tab.store.get("vc-size"), "half");
  tab.store.set("vc-reopen", String(Date.now()) + "s");
  const next = sideTab(Object.assign({ tab, path: "/search", search: DE_SEARCH }, PHONE)); await next.q.h.ready; await tick(30);
  assert.equal(next.q.panel.getAttribute("data-size"), "half"); assert.equal(next.q.panel.hidden, false, "half height leaves the page in view, so the chat comes back open");
  next.q.h.destroy();
  tab.store.set("vc-size", "full"); tab.store.set("vc-reopen", String(Date.now()) + "s");
  const full = sideTab(Object.assign({ tab, path: "/search", search: DE_SEARCH }, PHONE)); await full.q.h.ready; await tick(30);
  assert.equal(full.q.panel.getAttribute("data-size"), "full"); assert.equal(full.q.panel.hidden, true, "full height would cover the result: closed, as before");
  full.q.h.destroy();
});
test("phone size: when the chat opens a page or search on the site, the phone chat goes to half height and stays open, unless the student sized it by hand", async () => {
  const auto = sideTab(Object.assign({ path: "/search", search: "?q=old", page: () => cardsPage(5) }, PHONE));
  await askSide(auto); await tick(30);
  assert.equal(auto.hist.pushed.length, 1, "the page's own search moved");
  assert.equal(auto.q.panel.hidden, false); assert.equal(auto.q.panel.getAttribute("data-size"), "half"); assert.equal(auto.tab.store.get("vc-size"), "auto", "not a hand choice");
  auto.q.h.destroy();
  const hand = sideTab(Object.assign({ path: "/search", search: "?q=old", page: () => cardsPage(5) }, PHONE)); await hand.q.h.ready; hand.q.h.open(); await tick(6);
  sizerOf(hand).fire("click"); sizerOf(hand).fire("click"); assert.equal(hand.q.panel.getAttribute("data-size"), "full");
  await sendText(hand.q, "btech from germany under 20 lakh"); await tick(40);
  assert.equal(hand.hist.pushed.length, 1); assert.equal(hand.q.panel.getAttribute("data-size"), "full", "the student's size is not changed for them"); assert.equal(hand.tab.store.get("vc-size"), "full");
  assert.equal(hand.q.panel.hidden, true, "a full-height chat still gives way to the page, as before");
  hand.q.h.destroy();
  const nav = sideTab(Object.assign({ path: "/", search: "" }, PHONE)); await askSide(nav); await tick(30);
  assert.equal(nav.loads.length, 1, "a full page change"); assert.equal(nav.tab.store.get("vc-size"), "auto", "the next page opens the chat at half height");
  nav.q.h.destroy();
  const wide = sideTab({ vw: 1280, vh: 800, path: "/search", search: "?q=old", page: () => cardsPage(5) }); await askSide(wide); await tick(30);
  assert.equal(wide.tab.store.has("vc-size"), false, "desktop is untouched"); assert.equal(wide.q.panel.hidden, false); wide.q.h.destroy();
});
test("phone size: at half height the page keeps room to scroll to its own bottom, and the room goes when the chat closes or grows", async () => {
  const w = sideTab(PHONE); await w.q.h.ready;
  w.q.panel.getBoundingClientRect = () => ({ left: 8, right: 382, width: 374, top: 430, bottom: 720, height: 290 });
  w.q.h.open(); await tick(6); assert.equal(roomOf(w).length, 0, "full height: the student chose to cover the page");
  sizerOf(w).fire("click"); assert.equal(roomOf(w).length, 1); assert.match(roomOf(w)[0].textContent, /html\{padding-bottom:370px!important\}/);
  sizerOf(w).fire("click"); assert.equal(roomOf(w).length, 0);
  sizerOf(w).fire("click"); assert.equal(roomOf(w).length, 1); w.q.close.fire("click"); await tick(6); assert.equal(roomOf(w).length, 0, "closed: nothing left on the page");
  w.q.h.open(); await tick(6); assert.equal(roomOf(w).length, 1); w.q.h.destroy(); assert.equal(roomOf(w).length, 0, "destroy undoes all");
});
test("phone size: when the keyboard opens the last message stays in view, a reader who scrolled up is not moved, and closing the keyboard keeps the place", async () => {
  const lay = laidOut([FAB_PHONE]), vv = { height: 800, offsetTop: 0, scale: 1, on: {}, addEventListener(t, fn) { (vv.on[t] = vv.on[t] || []).push(fn); }, removeEventListener(t, fn) { vv.on[t] = (vv.on[t] || []).filter((f) => f !== fn); } };
  const w = sideTab(Object.assign({ dress(doc, win) { lay.dress(doc, win); win.visualViewport = vv; } }, PHONE));
  w.q.panel.getBoundingClientRect = () => ({ left: 8, right: 382, width: 374, top: 160, bottom: 720, height: 560 });
  const at = async (height) => { Object.assign(vv, { height }); (vv.on.resize || []).slice().forEach((f) => f({ type: "resize" })); await tick(6); };
  w.q.h.open(); w.q.shadow.activeElement = w.q.input; await tick(6);
  w.q.log.scrollHeight = 1000; w.q.log.scrollTop = 990;
  await at(460); assert.equal(w.q.log.scrollTop, 1000, "last message still at the bottom of the shorter log");
  w.q.log.scrollTop = 995; await at(800); assert.equal(w.q.log.scrollTop, 1000, "and again when the keyboard goes");
  w.q.log.scrollTop = 200; await at(460); assert.equal(w.q.log.scrollTop, 200, "someone reading older lines stays there");
  await at(800); assert.equal(w.q.log.scrollTop, 200);
  w.q.h.destroy();
});

// ---- 28 Dec 2026 (voice): quota and Hindi notes, the activity line, Stop talking, and back to chat when a call ends ----
function fakeVoiceLib(extra) {
  const lib = { handlers: null, calls: [], create(deps) {
    lib.handlers = deps.on;
    return Object.assign({ state: () => "idle", start() { lib.calls.push("start"); }, stop() { lib.calls.push("stop"); } }, extra || {});
  } };
  return lib;
}
const voiceQ = () => setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" });
test("voice notes: quota has its text, and every fallback reason has a Hindi one; the English ones stay", () => {
  assert.equal(W.voiceFallbackText({ reason: "quota" }, "en"), "This month's voice time is used up. You can keep typing here.");
  for (const r of ["quota", "permission", "no_mic", "unsupported", "unavailable"]) {
    const hi = W.voiceFallbackText({ reason: r }, "hi-IN");
    assert.match(hi, /[\u0900-\u097f]/, r); assert.notEqual(hi, W.voiceFallbackText({ reason: r }, "en"), r);
  }
  assert.match(W.voiceFallbackText({ reason: "rate", wait: 7 }, "hi"), /7.*[\u0900-\u097f]|[\u0900-\u097f].*7/);
  assert.match(W.voiceFallbackText({ reason: "rate", wait: 7 }, "en"), /Please wait 7 seconds/);
});
test("voice activity: a line says Listening, Thinking, Speaking and Stop talking shows only while speaking and calls interrupt", () => {
  let stopped = 0; const lib = fakeVoiceLib({ interrupt() { stopped++; return true; } });
  const q = voiceQ(); q.h.open(); assert.equal(q.h.attachVoice(lib, {}), true);
  const status = byClass(q.shadow, "status"), stop = byClass(q.shadow, "stoptalk");
  assert.ok(stop); assert.equal(stop.hidden, true); assert.equal(status.getAttribute("aria-live"), "polite");
  lib.handlers.activity("listening"); assert.equal(status.textContent, "Listening"); assert.equal(stop.hidden, true);
  lib.handlers.activity("thinking"); assert.equal(status.textContent, "Thinking");
  lib.handlers.activity("speaking"); assert.equal(status.textContent, "Speaking"); assert.equal(stop.hidden, false); assert.equal(stop.textContent, "Stop talking");
  stop.fire("click"); assert.equal(stopped, 1);
  q.shadow.activeElement = stop; lib.handlers.activity("listening"); assert.equal(stop.hidden, true);
  const mic = byClass(q.shadow, "mic"); assert.ok(mic.focused > 0, "the focus goes to the mic when the button goes away");
  q.h.destroy();
  const hq = setup({ mode: "proxy", key: "", turnUrl: "/api/vc", voice: true, voiceProxy: "/api/voice/session" }, { pageLang: "hi-IN" });
  const hl = fakeVoiceLib({ interrupt() {} }); hq.h.open(); hq.h.attachVoice(hl, {});
  hl.handlers.activity("speaking"); assert.match(byClass(hq.shadow, "status").textContent, /[\u0900-\u097f]/); assert.match(byClass(hq.shadow, "stoptalk").textContent, /[\u0900-\u097f]/); hq.h.destroy();
});
test("voice activity: an older voice.js with no interrupt gets neither a line nor a button", () => {
  const lib = fakeVoiceLib(); const q = voiceQ(); q.h.open(); q.h.attachVoice(lib, {});
  const status = byClass(q.shadow, "status"); lib.handlers.activity("speaking");
  assert.equal(status.textContent, ""); assert.equal(byClass(q.shadow, "stoptalk").hidden, true); q.h.destroy();
});
test("voice ended: a call that ends by itself goes back to chat and keeps its error line", () => {
  const lib = fakeVoiceLib({ interrupt() {} }); const q = voiceQ(); q.h.open(); q.h.attachVoice(lib, {});
  q.h.setMode("voice"); assert.equal(q.panel.getAttribute("data-mode"), "voice");
  lib.handlers.error({ message: "The voice connection dropped.", help: "Tele-MANAS 14416" });
  lib.handlers.activity("speaking"); lib.handlers.ended({ reason: "closed" });
  assert.equal(q.panel.getAttribute("data-mode"), "chat"); assert.equal(byClass(q.shadow, "stoptalk").hidden, true);
  assert.match(q.log.textContent, /The voice connection dropped\./); assert.equal(byClass(q.shadow, "status").textContent, "Voice ended.");
  q.h.destroy();
});

// 28 Dec (signed, S-SUB1, S-SUB2): the chat line and the note under it say the same thing once: when the reply already says it, the note is not added.
test("28 Dec: the Subject Selection note is left out when the reply already says the same",async()=>{
  for (const [opts,said] of [[{popup:true,reply:"I have opened Subject Selection. Press Got it on the page to start."},/Press Got it/g],[{reply:"The form is open on the page, so you can start."},/form is open/g],[{reply:"I have opened Subject Selection for you."},/form is open|opened Subject Selection/g]]) {
    const w=addSubjectsWorld(opts);
    await w.q.h.ready;w.q.h.open();
    try {
      await sendText(w.q,"Open Subject Selection.");
      assert.equal(w.clicked,1,JSON.stringify(opts));
      assert.equal((w.q.log.textContent.match(said)||[]).length,1,w.q.log.textContent);
    } finally {w.q.h.destroy();}
  }
});

test("29 Dec S-HI: the general-knowledge note is in Hinglish and Hindi when the signed-in reply is", async () => {
  const f = authFetch((url) => url === AUTH_BASE + '/threads/owned-1' ? resp(200, { threadId: 'owned-1', turns: [
    { turnId: 'a', role: 'user', text: 'Hostel ka kharcha kitna hota hai?', at: '2026-10-27T10:01:00Z' },
    { turnId: 'b', role: 'assistant', text: 'Hostel ka kharcha lagbhag 400 euro hota hai aur yeh shehar par nirbhar karta hai.', at: '2026-10-27T10:02:00Z', claims: [], sources: [], answerBasis: 'model_knowledge' },
    { turnId: 'c', role: 'user', text: 'हॉस्टल का खर्च कितना है?', at: '2026-10-27T10:03:00Z' },
    { turnId: 'd', role: 'assistant', text: 'हॉस्टल का खर्च लगभग 400 यूरो होता है।', at: '2026-10-27T10:04:00Z', claims: [], sources: [], answerBasis: 'model_knowledge' },
  ] }) : null);
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready; q.h.open();
  const heads = q.log.findAll(hasClass("basis")).map((n) => byClass(n, "lbl").textContent);
  assert.deepEqual(heads, ["Yeh aam jaankari hai, ek baar check kar lein", "सामान्य जानकारी पर आधारित (कृपया जाँच लें)"]);
  q.h.destroy();
});

test("29 Dec S-HI review: one Hinglish word in an English line keeps the English heading", async () => {
  const f = authFetch((url) => url === AUTH_BASE + '/threads/owned-1' ? resp(200, { threadId: 'owned-1', turns: [
    { turnId: 'a', role: 'user', text: 'What is the fee for mera course?', at: '2026-10-27T10:01:00Z' },
    { turnId: 'b', role: 'assistant', text: 'Fees differ by university, so check the course page for the exact figure.', at: '2026-10-27T10:02:00Z', claims: [], sources: [], answerBasis: 'model_knowledge' },
  ] }) : null);
  const q = setup(AUTH_CFG(), { fetch: f }); await q.h.ready; q.h.open();
  const heads = q.log.findAll(hasClass("basis")).map((n) => byClass(n, "lbl").textContent);
  assert.deepEqual(heads, ["Based on general knowledge (please check)"]);
  q.h.destroy();
});

// 29 Dec (S-29 desktop): 25 thread reads and 22 profile reads in one minute, 6 refused. With the real freshness window one turn and one Save must cost
// at most one or two reads of each list, and a write must make the next read fresh.
const readsOf=(f,path)=>f.calls.filter(c=>c.url===AUTH_BASE+path&&c.init.method==='GET').length;
test('S-29 reads: one turn costs at most one profile read and no repeated thread read',async()=>{
  const f=authFetch();
  const q=setup(AUTH_CFG(),{fetch:f,freshMs:5000,profilePollMs:[]});await q.h.ready;q.h.open();
  const t0=readsOf(f,'/threads'),p0=readsOf(f,'/profile');
  assert.ok(t0<=1&&p0<=1,`startup reads: threads ${t0}, profile ${p0}`);
  await sendText(q,'Which course?');await new Promise(r=>setTimeout(r,100));
  const t1=readsOf(f,'/threads')-t0,p1=readsOf(f,'/profile')-p0;
  assert.ok(t1<=1&&p1<=1,`one turn: threads ${t1}, profile ${p1}`);
  q.h.destroy();
});
test('S-29 reads: one Save reads each list at most twice and the read after it is fresh',async()=>{
  const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[{factId:'fact-1',key:'target_country',value:'India',status:'confirmed',source:'chat',readOnly:false,pendingChange:{candidateId:'cand-9',version:'v-9',value:'Canada',proposedAt:'2026-11-01T10:00:00Z',threadId:'owned-1'}}]}}):undefined);
  const q=setup(AUTH_CFG(),{fetch:f,freshMs:5000,profilePollMs:[]});await q.h.ready;
  const t0=readsOf(f,'/threads'),p0=readsOf(f,'/profile');
  byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,150));
  const at=f.calls.findIndex(c=>c.url.endsWith('/decision'));
  assert.ok(at>=0,'the Save went out: '+f.calls.map(c=>c.init.method+' '+c.url.replace(AUTH_BASE,'')).join(', '));
  assert.ok(f.calls.slice(at).some(c=>c.url===AUTH_BASE+'/profile'),'a profile read follows the Save');
  const t1=readsOf(f,'/threads')-t0,p1=readsOf(f,'/profile')-p0;
  assert.ok(t1<=2&&p1<=2,`one Save: threads ${t1}, profile ${p1}`);
  q.h.destroy();
});

test('S-29 read-back: with the memory sheet open the Save also shows the saved line on the status line',async()=>{
  const f=authFetch((url)=>url.endsWith('/profile')?resp(200,{memory:{items:[{factId:'fact-1',key:'target_country',value:'India',status:'confirmed',source:'chat',readOnly:false,pendingChange:{candidateId:'cand-9',version:'v-9',value:'Canada',proposedAt:'2026-11-01T10:00:00Z',threadId:'owned-1'}}]}}):undefined);
  const q=setup(AUTH_CFG(),{fetch:f,profilePollMs:[]});await q.h.ready;
  byLabel(q.shadow,'What I remember').fire('click');
  byLabel(q.shadow,'Save change to target country').fire('click');await new Promise(r=>setTimeout(r,100));
  assert.match(byClass(q.shadow,'status').textContent,/Saved\. Target country: Canada\./);
  q.h.destroy();
});

// 29 Dec (review F): the cached lists belong to the login that read them. The same tab hands over another student's token: the next check reads again, and the
// first student's chat titles are never drawn for the second.
test('S-29 reads: another login on the same tab drops every cached read; an owner check is a true read',async()=>{
  let token='token-A';
  const titles={ 'token-A':'Titles of account A','token-B':'Titles of account B' };
  const f=authFetch((url,init)=>{
    if(url===AUTH_BASE+'/threads'&&init.method==='GET')return resp(200,{threads:[{threadId:'owned-1',title:titles[init.headers.authorization],createdAt:'2026-10-27T10:00:00Z',lastActivityAt:'2026-10-27T10:00:00Z'}]});
    return undefined;
  });
  const q=setup(AUTH_CFG({authenticated:{basePath:AUTH_BASE,getHeaders:async()=>({Authorization:token})}}),{fetch:f,freshMs:5000,profilePollMs:[]});await q.h.ready;
  const reads=()=>f.calls.filter(c=>c.url===AUTH_BASE+'/threads'&&c.init.method==='GET').length;
  assert.match(q.shadow.textContent,/Titles of account A/);
  await q.h.refreshThreads(false,false); // primes the cache (opening the chat cleared it)
  const before=reads();
  await q.h.refreshThreads(false,false);
  assert.equal(reads(),before,'the same login inside the window shares the read');
  // a forced owner check is a true read, even straight after a good one
  await q.h.refreshThreads(false,true);
  assert.equal(reads(),before+1,'a forced owner check reads again');
  token='token-B';
  await q.h.refreshThreads(false,false);
  assert.equal(reads(),before+2,'another login reads again at once');
  assert.match(q.shadow.textContent,/Titles of account B/);
  assert.doesNotMatch(q.shadow.textContent,/Titles of account A/);
  q.h.destroy();
});

test("30 Dec: the general-knowledge note stands directly under the reply text, before the cards and buttons; the real Sources fold stays last; a reopened chat draws the same", async () => {
  const reply = { state: "ok", message: "German public universities usually charge no tuition.", claims: [], sources: [], answerBasis: "model_knowledge", ui: c1Surface() };
  const q = setup({}, { fetch: async () => resp(200, reply) });
  q.h.open();
  await sendText(q, "fees in Germany?");
  const bubble = q.log.findAll(hasClass("bot")).filter((n) => n.textContent.indexOf(reply.message) === 0).pop();
  assert.ok(bubble, "the reply");
  const kids = Array.from(bubble.children);
  const at = (test) => kids.findIndex(test);
  const noteAt = at((n) => hasClass("basis")(n)), cardAt = at((n) => n !== bubble && n.textContent.indexOf("University Search") >= 0);
  assert.ok(noteAt >= 0 && cardAt >= 0, "note and card are both drawn");
  assert.ok(noteAt < cardAt, "the note comes before the card: " + noteAt + " < " + cardAt);
  assert.ok(noteAt === 0 || kids[noteAt - 1].textContent.indexOf(reply.message) === 0, "directly under the text, nothing drawn between");
  assert.equal(q.log.findAll(hasClass("basis")).length, 1);
  q.h.destroy();
  // a reply with real sources: no note, the Sources fold is still after the card as before
  const sourced = { state: "ok", message: "Sourced reply.", claims: [], sources: [{ id: "a", kind: "toc", title: "Course guide" }], answerBasis: "model_knowledge", ui: c1Surface() };
  const s = setup({}, { fetch: async () => resp(200, sourced) });
  s.h.open();
  await sendText(s, "q");
  assert.equal(s.log.findAll(hasClass("basis")).length, 0);
  assert.equal(s.log.findAll(hasClass("src")).length, 1);
  s.h.destroy();
  // restored chat
  const f = authFetch((url) => url === AUTH_BASE + '/threads/owned-1' ? resp(200, { threadId: 'owned-1', turns: [
    { turnId: 'a', role: 'user', text: 'Hostels?', at: '2026-10-27T10:01:00Z' },
    { turnId: 'b', role: 'assistant', text: 'Hostels cost about 400 euros.', at: '2026-10-27T10:02:00Z', claims: [], sources: [], answerBasis: 'model_knowledge' },
  ] }) : null);
  const r = setup(AUTH_CFG(), { fetch: f }); await r.h.ready; r.h.open();
  const note = r.log.findAll(hasClass("basis"));
  assert.equal(note.length, 1);
  const holder = r.log.findAll(hasClass("bot")).find((n) => n.textContent.indexOf("Hostels cost") === 0);
  assert.ok(holder && Array.from(holder.children).indexOf(note[0]) >= 0, "the note is inside the reply bubble");
  r.h.destroy();
});

// 30 Dec (w16, X7): once the save card is gone (pressed, declined, replaced) the history line no longer tells the student to press Save.
test('30 Dec (w16): when the save card is gone the old save question comes back in all three languages',async()=>{
  const value=pendingProfile().memory.items[0].pendingChange.value;
  const asks=[['en','I noted:\n- Target country: '+value+'\n\nShould I save this to your profile? Say yes or no.','Press Save, or say yes or no.'],
    ['hi-Latn','Maine yeh note kiya:\n- Target country: '+value+'\n\nKya main ise aapki profile mein save kar doon? Haan ya nahi likhiye.','Save dabaiye, ya haan ya nahi likhiye.'],
    ['hi','मैंने यह नोट किया:\n- देश: '+value+'\n\nक्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ? हाँ या नहीं लिखिए।','\u201cसेव करें\u201d दबाइए, या हाँ या नहीं लिखिए।']];
  for(const [lang,said,want] of asks){
    let n=0,gone=false;const f=authFetch((url)=>url.endsWith('/profile')&&gone?resp(200,{memory:{items:[]}}):/\/turns$/.test(url)&&n++===0?okReply(said):null);
    const q=setup(AUTH_CFG(),{fetch:f});await q.h.ready;
    await sendText(q,'please remember this');await tick(30);
    assert.ok(byClass(q.shadow,'log').textContent.includes(want),lang+': the card is there, so Save is named');
    gone=true;await q.h.refreshProfile();await tick(30);
    const log=byClass(q.shadow,'log').textContent;
    assert.ok(!log.includes(want),lang+': card gone, no "press Save": '+log);
    assert.ok(log.includes(said.split('\n\n').pop()),lang+': the API words are back');
    q.h.destroy();
  }
});
