/*! vc-widget voice add-on v1.0.0 (pc-voice V3, D-111). Loaded by vc-widget.js only when the page sets data-vc-voice="on".
 * A mic button starts/stops voice: a page key or explicit authenticated host proxy mints a single-use token, the browser opens the
 * WebSocket (token as a subprotocol, never in the URL), streams 16 kHz PCM16 mic audio and plays the counsellor's 24 kHz PCM16 reply.
 * This file holds the session logic and the browser audio glue. It draws nothing: vc-widget.js owns the DOM and passes handlers in.
 * Safety: nothing is stored (no localStorage, sessionStorage, cookies or IndexedDB); the mic is asked for BEFORE a session is minted and is
 * released on every way out; a denied or missing mic, or any refusal, hands control back to the text chat ("fallback").
 */
(function (root) {
  "use strict";

  var VERSION = "1.0.0";
  var SESSION_PATH = "/v1/public/voice/sessions";
  var TURN_PATH_RE = /\/v1\/public\/chat\/turns$/;
  var THREAD_ID = "anonymous"; // the only thread an anonymous visitor has; the server refuses anything else
  var WS_SUBPROTOCOL = "vc-voice-v1";
  var TOKEN_PROTOCOL = "vc-token.";
  var INPUT_RATE = 16000;
  var OUTPUT_RATE = 24000;
  var HELP = "Tele-MANAS 14416 (24x7) · Emergency 112"; // same text as vc-widget.js HELP (a test keeps them equal)
  // On a crisis the screen shows the helpline line at once, then the server's crisis message above it, the way the text chat shows an escalated reply
  // (voice-crisis-same-as-chat): the message is the chat's own text, sent by the server as the first assistant final after the crisis signal. There is no
  // pre-recorded crisis audio. This file owns no crisis sentence of its own.

  // ---- pure helpers -----------------------------------------------------------------------------------------

  // Explicit same-origin proxy mint, or anonymous key mint derived from the chat URL. No identity comes from browser config.
  function sessionUrl(cfg) {
    if (cfg && (cfg.mode === "proxy" || cfg.mode === "token")) { // token mode: the window's marker path; the window's own fetch maps it to VC's route
      var p = cfg.voiceProxy;
      return typeof p === "string" && p.length <= 2048 && /^\/(?![\/\\])[^\\?#\s]*$/.test(p) && !/[\u0000-\u001f\u007f]/.test(p) ? p : "";
    }
    if (!cfg || cfg.mode !== "key" || !cfg.key || typeof cfg.turnUrl !== "string") return "";
    if (!TURN_PATH_RE.test(cfg.turnUrl)) return "";
    return cfg.turnUrl.replace(TURN_PATH_RE, "") + SESSION_PATH;
  }

  // Float32 mic samples at `ratio` times 16 kHz -> PCM16 little-endian at 16 kHz (block average, clamped; NaN becomes silence).
  function downsampleToPcm16(f32, ratio) {
    var r = ratio >= 1 ? ratio : 1;
    var n = Math.floor(f32.length / r);
    var out = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var from = Math.floor(i * r), to = Math.min(f32.length, Math.floor((i + 1) * r)), sum = 0, c = 0;
      for (var j = from; j < to; j++) { sum += f32[j]; c++; }
      var v = c ? sum / c : 0;
      if (!(v === v)) v = 0;
      v = Math.max(-1, Math.min(1, v));
      out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
    }
    return out.buffer;
  }

  // PCM16 little-endian bytes -> Float32 in -1..1 (an odd trailing byte is dropped).
  function pcm16ToFloat32(buf) {
    var len = buf.byteLength - (buf.byteLength % 2);
    var dv = new DataView(buf, 0, len);
    var out = new Float32Array(len / 2);
    for (var i = 0; i < out.length; i++) out[i] = dv.getInt16(i * 2, true) / 32768;
    return out;
  }

  function httpUrlOrNull(u) {
    try {
      var p = new URL(u);
      return p.protocol === "http:" || p.protocol === "https:" ? p : null;
    } catch (e) {
      return null;
    }
  }
  function safeHref(u) {
    if (typeof u !== "string" || u.length > 2048 || /[\u0000-\u001f\u007f]/.test(u)) return null;
    var p = httpUrlOrNull(u.trim());
    return p && p.hostname ? p.href : null;
  }
  function normalizeSources(list) {
    var out = [];
    (Array.isArray(list) ? list : []).slice(0, 20).forEach(function (s) {
      if (!s || typeof s !== "object") return;
      if (typeof s.id === "string" && s.id.indexOf("pathlynks-page-") === 0) return; // r36: a bare path made a link in text replies, not an answer source
      var href = safeHref(s.url);
      var title = typeof s.title === "string" && s.title ? s.title.slice(0, 500) : href || "";
      if (title) out.push({ title: title, href: href });
    });
    return out;
  }

  // 28 Dec (w3 voice): plain sentences this file shows itself, in English, Hindi and Hinglish. The language is the one the student spoke last, else the page's.
  var TEXT = {
    connection_lost: {
      en: "The voice connection was lost. You can keep typing here, or tap the mic to try again.",
      hi: "वॉइस कनेक्शन टूट गया। आप यहीं टाइप कर सकते हैं, या माइक दबाकर फिर कोशिश करें।",
      "hi-Latn": "Voice connection toot gaya. Aap yahin type karein, ya mic dabakar phir koshish karein."
    },
    tab_hidden: {
      en: "Voice was paused because this tab was hidden. Tap the mic to start again, or type here.",
      hi: "यह टैब छिपा हुआ था, इसलिए वॉइस रोक दिया गया। फिर शुरू करने के लिए माइक दबाएँ, या यहीं टाइप करें।",
      "hi-Latn": "Yeh tab chhipa hua tha, isliye voice rok diya gaya. Phir shuru karne ke liye mic dabayein, ya yahin type karein."
    }
  };
  var HINGLISH_RE = /(?:^|[^a-z])(?:aap|aapko|hai|hain|mujhe|mera|meri|kya|nahi|nahin|mein|batao|bataiye|chahiye|kaise|kaisa|ke|ka|ki|ko|se|kar|karo|karna|baare)(?![a-z])/gi;
  function langOfText(text, prev) {
    var t = String(text || "");
    if (/[\u0900-\u097f]/.test(t)) return "hi";
    var m = t.match(HINGLISH_RE);
    if (m && m.length >= 2) return "hi-Latn";
    if (t.trim().split(/\s+/).length >= 4) return "en"; // a short English-looking line ("ok") never flips a Hindi talk
    return prev;
  }
  function pageLang(d) {
    var l = "";
    try { l = String((d && d.documentElement && d.documentElement.lang) || ""); } catch (e) { /* no document */ }
    if (/^hi-latn/i.test(l)) return "hi-Latn";
    return /^hi(-|_|$)/i.test(l) ? "hi" : "en";
  }

  // ---- browser audio (not exercised by the node tests; see the manifest's live-browser step) -------------------------

  function browserAudio(r) {
    var Ctx = r && (r.AudioContext || r.webkitAudioContext);
    if (!Ctx) return null;
    var ctx = null, head = 0, live = [];
    function ensure() {
      if (!ctx) ctx = new Ctx();
      if (ctx.state === "suspended" && ctx.resume) ctx.resume();
      return ctx;
    }
    return {
      capture: function (stream, onChunk) {
        var c = ensure();
        var src = c.createMediaStreamSource(stream);
        var proc = c.createScriptProcessor(4096, 1, 1);
        var ratio = c.sampleRate / INPUT_RATE;
        proc.onaudioprocess = function (ev) { onChunk(downsampleToPcm16(ev.inputBuffer.getChannelData(0), ratio)); };
        src.connect(proc);
        proc.connect(c.destination); // the node must be connected to run; it writes no output, so nothing is heard
        return function () {
          proc.onaudioprocess = null;
          try { src.disconnect(); proc.disconnect(); } catch (e) { /* already gone */ }
        };
      },
      play: function (buf) {
        var c = ensure();
        var f = pcm16ToFloat32(buf);
        if (!f.length) return;
        var ab = c.createBuffer(1, f.length, OUTPUT_RATE);
        ab.copyToChannel(f, 0);
        var node = c.createBufferSource();
        node.buffer = ab;
        node.connect(c.destination);
        var t = Math.max(c.currentTime, head);
        node.start(t);
        head = t + ab.duration;
        live.push(node);
        node.onended = function () { live = live.filter(function (n) { return n !== node; }); };
      },
      // 28 Dec: the student spoke over the answer; what is already queued must stop at once, not play on for seconds.
      flush: function () {
        var q = live; live = []; head = 0;
        q.forEach(function (n) { try { n.onended = null; n.stop(); } catch (e) { /* already ended */ } });
      },
      close: function () {
        head = 0; live = [];
        if (ctx) { try { ctx.close(); } catch (e) { /* ignore */ } ctx = null; }
      }
    };
  }

  // ---- the session ------------------------------------------------------------------------------------------

  var FATAL_NONE = { not_started: 1 }; // frames sent in the moment before the provider session is ready; harmless

  // opts: { cfg, on: {state, transcript, crisis, error, fallback, ended, sources}, fetch?, WebSocket?, mediaDevices?, audio? }
  function create(opts) {
    var o = opts || {};
    var h = o.on || {};
    var cfg = o.cfg;
    var f = o.fetch || (root.fetch && root.fetch.bind(root));
    var WS = o.WebSocket || root.WebSocket;
    var md = o.mediaDevices !== undefined ? o.mediaDevices : root.navigator && root.navigator.mediaDevices;
    var audio = o.audio || browserAudio(root);
    var doc = o.document !== undefined ? o.document : root.document;
    var timers = o.timers || { setTimeout: function (fn, ms) { return setTimeout(fn, ms); }, clearTimeout: function (h) { clearTimeout(h); } };
    var hiddenStopMs = typeof o.hiddenStopMs === "number" && o.hiddenStopMs > 0 ? o.hiddenStopMs : 120000;

    var pendingConfirm = null, activeThread = null;
    var state = "idle"; // idle | connecting | listening
    var gen = 0; // bumps on every stop, so a start that was cancelled while waiting finds out
    var ws = null, stream = null, stopCapture = null, crisisShown = false, crisisAwait = false, ended = false, opened = false;
    var lang = pageLang(doc), errorShown = false, activity = "", hiddenTimer = null, visListening = false;

    function setActivity(a) {
      if (activity === a) return;
      activity = a;
      emit("activity", a);
    }
    function say(code) {
      var t = TEXT[code];
      return t[lang] || t.en;
    }
    // A tab left hidden keeps the microphone open. After a while the call ends and says so (a quick look at another tab is fine).
    function onVisibility() {
      if (!doc) return;
      if (doc.hidden) {
        if (hiddenTimer === null && state !== "idle") {
          hiddenTimer = timers.setTimeout(function () {
            hiddenTimer = null;
            if (state === "idle") return;
            errorShown = true;
            emit("error", { code: "tab_hidden", message: say("tab_hidden"), help: HELP });
            stop();
          }, hiddenStopMs);
        }
      } else if (hiddenTimer !== null) {
        timers.clearTimeout(hiddenTimer);
        hiddenTimer = null;
      }
    }
    function watchVisibility(on) {
      if (!doc || typeof doc.addEventListener !== "function") return;
      if (on && !visListening) { doc.addEventListener("visibilitychange", onVisibility); visListening = true; }
      else if (!on && visListening) { doc.removeEventListener("visibilitychange", onVisibility); visListening = false; }
      if (!on && hiddenTimer !== null) { timers.clearTimeout(hiddenTimer); hiddenTimer = null; }
    }

    function emit(name, arg) {
      try { if (h[name]) h[name](arg); } catch (e) { /* a handler must not break the session */ }
    }
    function setState(s) {
      if (state === s) return;
      state = s;
      emit("state", s);
    }
    // Stops one microphone stream's tracks, once. A start only ever stops the stream IT obtained (a stale start must not touch a newer start's stream).
    var stoppedStreams = typeof WeakSet === "function" ? new WeakSet() : null;
    function stopTracks(st) {
      if (!st) return;
      if (stoppedStreams) {
        if (stoppedStreams.has(st)) return;
        try { stoppedStreams.add(st); } catch (e) { /* not an object */ }
      }
      try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
    }
    function releaseMic() {
      pendingConfirm = null; activeThread = null;
      watchVisibility(false);
      activity = "";
      if (stopCapture) { try { stopCapture(); } catch (e) { /* ignore */ } stopCapture = null; }
      if (stream) {
        stopTracks(stream);
        stream = null;
      }
      if (audio && audio.close) { try { audio.close(); } catch (e) { /* ignore */ } }
    }
    function closeSocket(code) {
      var w = ws;
      ws = null;
      if (w) {
        w.onopen = w.onmessage = w.onerror = w.onclose = null;
        try { w.close(code || 1000); } catch (e) { /* already closed */ }
      }
    }
    function fail(detail) {
      releaseMic();
      closeSocket(1000);
      setState("idle");
      emit("fallback", detail);
      return false;
    }

    function micFailure(err) {
      var n = err && err.name;
      if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "permission";
      if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") return "no_mic";
      return "no_mic";
    }

    async function start() {
      if (state !== "idle") return false;
      var url = sessionUrl(cfg);
      if (!url || !f || !WS || !audio || !md || typeof md.getUserMedia !== "function" || (cfg.mode === "token" && !o.fetch)) { // token mode needs the window's own fetch, never the page's
        emit("fallback", { reason: "unsupported" });
        return false;
      }
      var mine = ++gen;
      setState("connecting");
      ended = false;
      errorShown = false;
      crisisShown = false;
      crisisAwait = false;
      opened = false;
      // 1. The microphone first: a visitor who says no never costs a session.
      var mic; // this start's own stream; the shared `stream` is assigned only while this start is still the current one
      try {
        mic = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      } catch (err) {
        if (mine !== gen) return false;
        setState("idle");
        emit("fallback", { reason: micFailure(err) });
        return false;
      }
      // A prompt that resolves after the visitor cancelled (or cancelled and restarted) stops its own tracks and nothing else.
      if (mine !== gen) { stopTracks(mic); return false; }
      stream = mic;
      // 2. Mint after mic permission. Proxy authentication belongs to same-origin cookies or an injected host interceptor.
      var direct = cfg.mode === "token", proxy = cfg.mode === "proxy" || direct; // both are minted by the host window; the socket token is VC's own either way
      var res;
      try {
        res = await f(url, direct ? { method: "POST", headers: {}, credentials: "omit", redirect: "error" } : proxy ? { method: "POST", headers: {}, credentials: "same-origin", redirect: "error" } :
          { method: "POST", headers: { "X-VC-Key": cfg.key }, credentials: "omit" });
      } catch (e) {
        if (mine !== gen) { stopTracks(mic); return false; }
        return fail({ reason: "network" });
      }
      if (mine !== gen) { stopTracks(mic); return false; }
      if (res.status === 403) {
        // pc-hardening-2 J2: 403 {"error":"voice_unavailable"} is the server saying voice is switched off here (a cap of 0): permanent, so "off", not the plain unavailable fallback.
        var off = null;
        try { off = await res.json(); } catch (e) { /* not JSON */ }
        if (mine !== gen) { stopTracks(mic); return false; }
        if (off && typeof off === "object" && off.error === "voice_unavailable") return fail({ reason: "off" });
        return fail({ reason: "unavailable" });
      }
      if (res.status === 401) return fail({ reason: "unavailable" });
      if (res.status === 429) {
        var ra = res.headers && res.headers.get && res.headers.get("retry-after");
        var hasWait = /^\d+$/.test(String(ra === null || ra === undefined ? "" : ra).trim());
        var told = hasWait ? Math.min(300, Math.max(1, parseInt(ra, 10))) : 0;
        // pc-hardening H3: the server answers the mint itself with {"error":"voice_busy"} when the visitor's or the partner's active-session cap is reached (a refused
        // WebSocket upgrade is not readable from onclose). That is "busy, try again shortly", not the generic rate limit; any other 429 body stays the rate fallback.
        var busy = null;
        try { busy = await res.json(); } catch (e) { /* not JSON: a plain rate limit */ }
        if (mine !== gen) { stopTracks(mic); return false; }
        if (busy && typeof busy === "object" && busy.error === "voice_busy") return fail({ reason: "busy", wait: told || 30 });
        // 28 Dec: a spent monthly allowance is not a rate limit (its Retry-After is the start of next month): no "wait 300 seconds", just typing.
        if (busy && typeof busy === "object" && busy.error === "voice_quota_exceeded") return fail({ reason: "quota" });
        return fail({ reason: "rate", wait: told || 60 });
      }
      var body = null;
      try { body = await res.json(); } catch (e) { /* not JSON */ }
      if (mine !== gen) { stopTracks(mic); return false; }
      if (!res.ok || (res.status !== 201 && !(proxy && res.status === 200))) {
        var d = { reason: "error", status: res.status };
        if (body && typeof body.helpline === "string") d.helpline = body.helpline.slice(0, 300);
        return fail(d);
      }
      if (!body || typeof body !== "object" || typeof body.token !== "string" || !body.token || typeof body.wsUrl !== "string" || !/^wss?:\/\/[^\s/]+/.test(body.wsUrl)) {
        return fail({ reason: "error", status: res.status });
      }
      var threadId = THREAD_ID;
      if (proxy) {
        // Bind start only to the trusted mint response, never cfg.threadId/studentId. Credentials stay in the socket protocol.
        var socketUrl;
        try { socketUrl = new URL(body.wsUrl); } catch (e) { return fail({ reason: "error", status: res.status }); }
        if (!socketUrl.hostname || socketUrl.username || socketUrl.password || socketUrl.search || socketUrl.hash ||
          !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(body.token) ||
          typeof body.threadId !== "string" || !body.threadId || body.threadId === THREAD_ID || body.threadId.length > 200 || /[\s\u0000-\u001f\u007f]/.test(body.threadId) ||
          typeof body.expiresAt !== "string" || !(Date.parse(body.expiresAt) > Date.now())) {
          return fail({ reason: "error", status: res.status });
        }
        threadId = body.threadId;
      }
      // 3. Open the socket. Audio starts only once it is open.
      var sock;
      try {
        sock = new WS(body.wsUrl, [WS_SUBPROTOCOL, TOKEN_PROTOCOL + body.token]);
      } catch (e) {
        return fail({ reason: "network" });
      }
      ws = sock;
      activeThread = threadId;
      try { sock.binaryType = "arraybuffer"; } catch (e) { /* fake sockets */ }
      sock.onopen = function () {
        if (ws !== sock) return;
        opened = true;
        var startMsg = { type: "start", threadId: threadId };
        if (lang !== "en") startMsg.lang = lang; // 28 Dec: the page language, so a failure before the first spoken word is in it too (English sends nothing, as before)
        try { sock.send(JSON.stringify(startMsg)); } catch (e) { /* closing */ }
        stopCapture = audio.capture(stream, function (chunk) {
          if (ws === sock && sock.readyState === 1) {
            try { sock.send(chunk); } catch (e) { /* closing */ }
          }
        });
        setState("listening");
        setActivity("listening");
        watchVisibility(true);
        onVisibility();
      };
      sock.onmessage = function (ev) {
        if (ws !== sock) return;
        onMessage(ev && ev.data);
      };
      sock.onerror = function () { /* the close event follows and carries the outcome */ };
      sock.onclose = function (ev) {
        if (ws !== sock) return;
        ws = null;
        releaseMic();
        setState("idle");
        if (opened) {
          // 28 Dec: a connection that dropped by itself (no server sentence before it) must not end in silence.
          var code = ev && ev.code;
          if (!errorShown && !ended && (code === 1006 || code === 1001 || code === 1011 || code === 1012 || code === 1013 || code === 1014 || code === 1015)) {
            errorShown = true;
            emit("error", { code: "connection_lost", message: say("connection_lost"), help: HELP });
          }
          if (!ended) { ended = true; emit("ended", { reason: "closed" }); }
        } else {
          emit("fallback", { reason: "network" });
        }
      };
      return true;
    }

    function crisis() {
      if (crisisShown) return;
      crisisShown = true;
      crisisAwait = true; // the server's crisis message follows right after the signal
      emit("crisis", { help: HELP });
    }

    function onMessage(data) {
      if (typeof data !== "string") {
        // A binary frame is the counsellor's audio (PCM16, 24 kHz): play it as it comes.
        if (data && typeof data.byteLength === "number" && audio && audio.play) {
          setActivity("speaking");
          try { audio.play(data); } catch (e) { /* a playback hiccup must not end the session */ }
        }
        return;
      }
      var m;
      try { m = JSON.parse(data); } catch (e) { return; }
      if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.type !== "string") return;
      switch (m.type) {
        case "transcript.partial":
        case "transcript.final":
          if (m.type === "transcript.final" && crisisAwait && m.role === "assistant" && typeof m.text === "string") {
            // The first assistant final after the crisis signal IS the crisis message: it joins the crisis notice instead of becoming a counsellor line.
            crisisAwait = false;
            crisisShown = false; // this signal is complete; a later signal in the same session is a new crisis and gets its own notice
            emit("crisis", { help: HELP, message: m.text.slice(0, 8000) });
            return;
          }
          if (m.role === "user" && typeof m.text === "string") {
            lang = langOfText(m.text, lang);
            if (m.type === "transcript.final") setActivity("thinking");
          } else if (m.role === "assistant") setActivity("speaking");
          if ((m.role === "user" || m.role === "assistant") && typeof m.text === "string") {
            emit("transcript", { role: m.role, text: m.text.slice(0, 8000), final: m.type === "transcript.final" });
          }
          return;
        case "answer.sources":
          emit("sources", normalizeSources(m.sources));
          return;
        case "state":
          if (m.state === "escalated") crisis();
          else if (m.state === "ok") { crisisAwait = false; crisisShown = false; setActivity("listening"); } // a normal turn end: no crisis message is coming, and the signal is over
          return;
        case "flag":
          if (m.reason === "crisis_detected") crisis();
          return;
        case "interrupted": // the server saw the student talk over the answer: what is queued must not play on
          if (audio && audio.flush) { try { audio.flush(); } catch (e) { /* ignore */ } }
          setActivity("listening");
          return;
        case "error":
          if (typeof m.code === "string" && !FATAL_NONE[m.code]) {
            errorShown = true;
            emit("error", { code: m.code.slice(0, 64), message: typeof m.message === "string" ? m.message.slice(0, 500) : "", help: HELP });
          }
          return;
        case "confirm":
          // This is a server prompt hint, never approval. The authenticated widget re-reads its owned profile.
          if (cfg && (cfg.mode === "proxy" || cfg.mode === "token") && cfg.authenticated && m.fact && typeof m.fact.key === "string" && typeof m.fact.value === "string") {
            pendingConfirm = null;
            if (typeof m.fact.candidateId === "string" && typeof m.fact.expectedVersion === "string" && m.threadId === activeThread && typeof m.promptId === "string") {
              pendingConfirm = { key: m.fact.key, value: m.fact.value, candidateId: m.fact.candidateId, expectedVersion: m.fact.expectedVersion, threadId: m.threadId, promptId: m.promptId };
            }
            emit("confirm", m);
          }
          return;
        default:
          return; // visitors have no profile; unknown events never authorize a decision
      }
    }

    async function stop() {
      gen++;
      if (state === "idle" && !ws && !stream) return;
      var w = ws;
      var wasOpen = opened && !!w;
      if (w && w.readyState === 1) {
        try { w.send(JSON.stringify({ type: "end" })); } catch (e) { /* closing */ }
      }
      closeSocket(1000);
      releaseMic();
      setState("idle");
      if (wasOpen && !ended) { ended = true; emit("ended", { reason: "stopped" }); }
    }

    // The student's own "stop talking": tells the server and drops what is queued here. False when there is no call.
    function interrupt() {
      if (!ws || ws.readyState !== 1 || !opened) return false;
      try { ws.send(JSON.stringify({ type: "interrupt" })); } catch (e) { return false; }
      if (audio && audio.flush) { try { audio.flush(); } catch (e) { /* ignore */ } }
      setActivity("listening");
      return true;
    }

    return { start: start, stop: stop, interrupt: interrupt, activity: function () { return activity; }, state: function () { return state; }, confirm: function (choice, accepted) {
      if (!pendingConfirm || !ws || ws.readyState !== 1 || typeof accepted !== "boolean" || !choice) return false;
      var p = pendingConfirm;
      if (["key", "value", "candidateId", "expectedVersion", "threadId", "promptId"].some(function (k) { return choice[k] !== p[k]; })) return false;
      try { ws.send(JSON.stringify({ type: "confirm", key: p.key, value: p.value, candidateId: p.candidateId, expectedVersion: p.expectedVersion, threadId: p.threadId, promptId: p.promptId, accepted: accepted })); }
      catch (e) { return false; }
      pendingConfirm = null;
      return true;
    } };
  }

  var api = {
    VERSION: VERSION, HELP: HELP, THREAD_ID: THREAD_ID,
    sessionUrl: sessionUrl, downsampleToPcm16: downsampleToPcm16, pcm16ToFloat32: pcm16ToFloat32, create: create
  };

  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (root && root.document) root.VCWidgetVoice = api;
})(typeof window !== "undefined" ? window : globalThis);
