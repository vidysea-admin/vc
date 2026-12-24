"use strict";
// W1/W3: config parsing. Written first (TDD); runs against src/vc-widget.js via its CommonJS export.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");

const SRC = "https://vc.example.org/widget/vc-widget.js";

test("key mode: data-vc-key, api defaults to the script origin", () => {
  const c = W.parseConfig({ vcKey: "vck_p1_abc" }, SRC);
  assert.equal(c.ok, true);
  assert.equal(c.mode, "key");
  assert.equal(c.key, "vck_p1_abc");
  assert.equal(c.turnUrl, "https://vc.example.org/v1/public/chat/turns");
});

test("data-vc-api overrides the origin and a trailing slash is trimmed", () => {
  const c = W.parseConfig({ vcKey: "k", vcApi: "https://api.partner.test/" }, SRC);
  assert.equal(c.turnUrl, "https://api.partner.test/v1/public/chat/turns");
});

test("proxy mode: data-vc-proxy is the post target as-is and wins over a key", () => {
  const c = W.parseConfig({ vcProxy: "/api/vc", vcKey: "k" }, SRC);
  assert.equal(c.mode, "proxy");
  assert.equal(c.turnUrl, "/api/vc");
  assert.equal(c.key, "", "a key must not be kept in proxy mode");
});

test("no key and no proxy is open mode (the anonymous route without a key)", () => {
  const c = W.parseConfig({}, SRC);
  assert.equal(c.ok, true);
  assert.equal(c.mode, "open");
});

test("rejects a non-http(s) api and a protocol-relative or javascript proxy", () => {
  assert.equal(W.parseConfig({ vcApi: "javascript:alert(1)" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcApi: "ftp://x.test" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcProxy: "//evil.test/x" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcProxy: "javascript:alert(1)" }, SRC).ok, false);
  assert.equal(W.parseConfig({ vcProxy: "data:text/html,x" }, SRC).ok, false);
});

test("accepts an absolute https proxy", () => {
  const c = W.parseConfig({ vcProxy: "https://pathlynks.test/api/vc" }, SRC);
  assert.equal(c.ok, true);
  assert.equal(c.turnUrl, "https://pathlynks.test/api/vc");
});

test("title and colour have defaults, are trimmed and capped, and a bad colour falls back", () => {
  const d = W.parseConfig({}, SRC);
  assert.equal(d.title, "Virtual Counsellor");
  assert.equal(d.color, "#0a1e44");
  const c = W.parseConfig({ vcTitle: "  Vidysea Help  ", vcColor: "#0a7" }, SRC);
  assert.equal(c.title, "Vidysea Help");
  assert.equal(c.color, "#0a7");
  assert.equal(W.parseConfig({ vcColor: "red; background:url(x)" }, SRC).color, "#0a1e44");
  assert.equal(W.parseConfig({ vcColor: "#12345" }, SRC).color, "#0a1e44");
  assert.equal(W.parseConfig({ vcTitle: "x".repeat(200) }, SRC).title.length, 60);
});

test("data-vc-voice=on is parsed (the mic itself is covered by voice.test.js); anything else is off", () => {
  assert.equal(W.parseConfig({ vcVoice: "on" }, SRC).voice, true);
  assert.equal(W.parseConfig({}, SRC).voice, false);
  assert.equal(W.parseConfig({ vcVoice: "yes" }, SRC).voice, false);
  assert.equal(W.VOICE_RENDERED, true, "pc-voice ships the mic");
});

test("contrastText picks readable text for the bubble colour", () => {
  assert.equal(W.contrastText("#ffffff"), "#1b1f23");
  assert.equal(W.contrastText("#000"), "#ffffff");
  assert.equal(W.contrastText("#1f5fbf"), "#ffffff");
});

test("Q5: explicit same-origin voice proxy enables authenticated voice without retaining browser identity or keys", () => {
  const c = W.parseConfig({ vcProxy: "/api/vc", vcVoice: "on", vcVoiceProxy: "/api/pathlynks-quest/ai/voice/session", vcKey: "ignored", vcStudentId: "spoof", vcThreadId: "spoof" }, SRC);
  assert.equal(c.ok, true);
  assert.equal(c.voiceProxy, "/api/pathlynks-quest/ai/voice/session");
  assert.equal(c.key, "");
  assert.equal(c.studentId, undefined);
  assert.equal(c.threadId, undefined);
  assert.equal(W.voiceAvailable(c), true);
  for (const voiceProxy of ["//evil.test/mint", "/\\evil.test/mint", "/api\\mint", "https://evil.test/mint", "javascript:bad", "/mint?token=bad", "/mint#bad", "/mint\npath"]) {
    const bad = W.parseConfig({ vcProxy: "/api/vc", vcVoice: "on", vcVoiceProxy: voiceProxy }, SRC);
    assert.equal(bad.ok, false, JSON.stringify(voiceProxy));
    assert.equal(W.voiceAvailable(bad), false);
  }
  assert.equal(W.voiceAvailable(W.parseConfig({ vcVoice: "on", vcVoiceProxy: "/mint" }, SRC)), false, "a proxy endpoint alone does not enable authenticated mode");
});

test("the file version matches package.json; the hosted name carries the major (vc-widget.v1.js)", () => {
  const pkg = require("../package.json");
  assert.equal(W.VERSION, pkg.version);
  assert.equal("vc-widget.v" + W.VERSION.split(".")[0] + ".js", "vc-widget.v1.js");
});

test('S12 manual SDK loading exports library without an automatic anonymous mount', () => {
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const document={currentScript:{getAttribute:name=>name==='data-vc-manual'?'true':null}};const window={document};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/vc-widget.js'),'utf8'),{window,URL});
  assert.equal(typeof window.VCWidget.mount,'function');assert.equal(window.__vcWidgetMounted,undefined);
  const config=window.VCWidget.parseConfig({vcProxy:'/api/v1/student/ai-counsellor/vc',vcVoice:'on'});
  assert.equal(config.mode,'proxy');assert.equal(config.voice,true);
});

// ---- T-073 (widget-extras): the two options. Spec WX-1, WX-2; contract [W5]. -----------------------------------

const BAD_OPTION_VALUES = ["darker", "dark; x", "dark}body{background:red}", "url(x)", "page; position:absolute", "fullscreen", "popup", "a".repeat(5000), 5, 0, true, null, {}, [], ["dark"]];

test("T-073 config: data-vc-theme is light, dark or auto; anything else is light with a warning", () => {
  const th = (v) => W.parseConfig({ vcTheme: v }, SRC);
  for (const [v, want] of [["light", "light"], ["dark", "dark"], ["auto", "auto"], ["Dark ", "dark"], ["AUTO", "auto"], [" Light", "light"]]) {
    const c = th(v);
    assert.equal(c.theme, want, JSON.stringify(v));
    assert.equal(c.ok, true);
    assert.deepEqual(c.warnings, [], "a good value makes no warning: " + JSON.stringify(v));
  }
  for (const v of ["", "   ", undefined]) {
    const c = th(v);
    assert.equal(c.theme, "light", "no value is light: " + JSON.stringify(v));
    assert.deepEqual(c.warnings, [], "no value and the empty string make no warning");
  }
  assert.equal(W.parseConfig({}, SRC).theme, "light");
  assert.deepEqual(W.parseConfig({}, SRC).warnings, []);
  for (const v of BAD_OPTION_VALUES) {
    const c = th(v);
    assert.equal(c.theme, "light", "a bad value is light: " + JSON.stringify(v));
    assert.equal(c.ok, true, "ok stays true: " + JSON.stringify(v));
    assert.equal(c.warnings.length, 1, "exactly one warning: " + JSON.stringify(v));
    assert.match(c.warnings[0], /data-vc-theme/);
    assert.doesNotMatch(c.warnings[0], /data-vc-layout/);
    assert.doesNotMatch(c.warnings[0], /background:red|position:absolute/, "the raw value is not echoed");
  }
  const both = W.parseConfig({ vcTheme: "nope", vcLayout: "nope" }, SRC);
  assert.equal(both.warnings.length, 2, "one warning per bad attribute");
  assert.ok(/data-vc-theme/.test(both.warnings.join("|")) && /data-vc-layout/.test(both.warnings.join("|")));
  assert.equal(W.parseConfig({ vcTheme: "nope", vcKey: "k" }, SRC).mode, "key", "a bad theme changes nothing else");
});

test("T-073 config: data-vc-layout is float or page; anything else is float with a warning", () => {
  const ly = (v) => W.parseConfig({ vcLayout: v }, SRC);
  for (const [v, want] of [["float", "float"], ["page", "page"], ["Page", "page"], [" PAGE ", "page"]]) {
    const c = ly(v);
    assert.equal(c.layout, want, JSON.stringify(v));
    assert.equal(c.ok, true);
    assert.deepEqual(c.warnings, []);
  }
  for (const v of ["", undefined]) { assert.equal(ly(v).layout, "float"); assert.deepEqual(ly(v).warnings, []); }
  assert.equal(W.parseConfig({}, SRC).layout, "float");
  for (const v of BAD_OPTION_VALUES.concat(["Fullscreen", "pages", "page "+"x"])) {
    const c = ly(v);
    assert.equal(c.layout, "float", "a bad value is float: " + JSON.stringify(v));
    assert.equal(c.ok, true);
    assert.equal(c.warnings.length, 1, "exactly one warning: " + JSON.stringify(v));
    assert.match(c.warnings[0], /data-vc-layout/);
    assert.doesNotMatch(c.warnings[0], /data-vc-theme/);
  }
});

// ---- signed-in direct mode: data-vc-token-url (signed-in-token-hook, C8) ------------------------------------------------
// The page's own route hands the chat window a short-lived token; the window calls VC with it. The attribute turns the mode on.

test("token mode: data-vc-token-url on the script tag switches signed-in direct mode on, VC address defaults to the script origin", () => {
  const c = W.parseConfig({ vcTokenUrl: "/student/vc-token" }, SRC);
  assert.equal(c.ok, true, c.errors.join("; "));
  assert.equal(c.mode, "token");
  assert.equal(c.tokenUrl, "/student/vc-token");
  assert.equal(c.apiBase, "https://vc.example.org");
  assert.equal(c.key, "", "no partner key is kept in token mode");
  assert.equal(c.turnUrl, "", "token mode has no anonymous text route to fall back to");
});

test("token mode: data-vc-api sets the VC address (trailing slash trimmed); an absolute http(s) token route is allowed", () => {
  const c = W.parseConfig({ vcTokenUrl: "https://www.example.edu/api/vc-token", vcApi: "https://vc.example.com/" }, SRC);
  assert.equal(c.ok, true);
  assert.equal(c.tokenUrl, "https://www.example.edu/api/vc-token");
  assert.equal(c.apiBase, "https://vc.example.com");
});

test("token mode: a bad token route is a config error and never becomes open or key mode", () => {
  const bad = ["javascript:alert(1)", "//evil.example/x", "/a\b", "ftp://x.example/t", "data:text/html,x", "/a\nb", "/x\u0000y", "mailto:a@b.example", "https://"];
  for (const tokenUrl of bad) {
    const c = W.parseConfig({ vcTokenUrl: tokenUrl, vcKey: "vck_p1_abc" }, SRC);
    assert.equal(c.ok, false, JSON.stringify(tokenUrl));
    assert.equal(c.mode, "token", JSON.stringify(tokenUrl) + ": a failed token config never falls back to another mode");
    assert.equal(c.key, "", "and never keeps a key");
    assert.ok(c.errors.length >= 1);
  }
  assert.equal(W.parseConfig({ vcTokenUrl: "/ok", vcApi: "ftp://x.example" }, SRC).ok, false, "a bad VC address is refused too");
  assert.equal(W.parseConfig({ vcTokenUrl: "/ok" }, "").ok, false, "with no VC address and no script address there is nowhere to call");
});

test("token mode: a backslash in the token route (a real one, not a backspace) is a config error", () => {
  for (const tokenUrl of ["/a\\b", "/\\evil.example/x", "/ok\\"]) {
    const c = W.parseConfig({ vcTokenUrl: tokenUrl }, SRC);
    assert.equal(c.ok, false, JSON.stringify(tokenUrl));
    assert.equal(c.mode, "token", JSON.stringify(tokenUrl) + ": never falls back to another mode");
    assert.ok(c.errors.length >= 1);
  }
});

// W1: a bearer token and the site's cookies must not travel in clear text, so signed-in mode wants https (http only for this machine).
test("token mode: the VC address and an absolute token route must be https; http is allowed only for localhost, 127.0.0.1 and [::1]", () => {
  const SRC_HTTP = "http://vc.example.org/widget/vc-widget.js";
  const refused = [
    ["http VC address from data-vc-api", { vcTokenUrl: "/t", vcApi: "http://vc.example.com" }, SRC],
    ["http script address with no data-vc-api", { vcTokenUrl: "/t" }, SRC_HTTP],
    ["http absolute token route", { vcTokenUrl: "http://www.example.edu/t", vcApi: "https://vc.example.com" }, SRC],
    ["a host that only starts like localhost", { vcTokenUrl: "/t", vcApi: "http://localhost.example.com" }, SRC],
    ["localhost only in the path", { vcTokenUrl: "/t", vcApi: "http://vc.example.com/localhost" }, SRC],
    ["a 127.0.0.1 look-alike host", { vcTokenUrl: "/t", vcApi: "http://127.0.0.1.example.com" }, SRC],
    ["a key beside an http address does not rescue it", { vcTokenUrl: "/t", vcApi: "http://vc.example.com", vcKey: "vck_pub_acme_abc" }, SRC],
  ];
  for (const [name, ds, src] of refused) {
    const c = W.parseConfig(ds, src);
    assert.equal(c.ok, false, name);
    assert.equal(c.mode, "token", name + ": a refused token config never becomes open or key mode");
    assert.equal(c.key, "", name);
    assert.equal(c.turnUrl, "", name);
    assert.ok(c.errors.length >= 1, name);
    assert.equal(JSON.stringify(c.errors).includes("vc.example.com"), false, name + ": the message does not repeat the address");
  }
  const allowed = [
    ["https everywhere", { vcTokenUrl: "https://www.example.edu/t", vcApi: "https://vc.example.com" }, SRC],
    ["https script address", { vcTokenUrl: "/t" }, SRC],
    ["localhost", { vcTokenUrl: "http://localhost:3000/t", vcApi: "http://localhost:8080" }, SRC],
    ["127.0.0.1", { vcTokenUrl: "http://127.0.0.1:3000/t", vcApi: "http://127.0.0.1:8080" }, SRC],
    ["[::1]", { vcTokenUrl: "http://[::1]:3000/t", vcApi: "http://[::1]:8080" }, SRC],
    ["a local script address", { vcTokenUrl: "/t" }, "http://localhost:8080/widget/vc-widget.js"],
  ];
  for (const [name, ds, src] of allowed) {
    const c = W.parseConfig(ds, src);
    assert.equal(c.ok, true, name + ": " + c.errors.join("; "));
    assert.equal(c.mode, "token", name);
  }
});

test("key, open and proxy modes keep accepting http addresses exactly as before", () => {
  const SRC_HTTP = "http://vc.example.org/widget/vc-widget.js";
  const k = W.parseConfig({ vcKey: "vck_pub_acme_abc", vcApi: "http://vc.example.com" }, SRC);
  assert.deepEqual([k.ok, k.mode, k.turnUrl], [true, "key", "http://vc.example.com/v1/public/chat/turns"]);
  const o = W.parseConfig({}, SRC_HTTP);
  assert.deepEqual([o.ok, o.mode, o.turnUrl], [true, "open", "http://vc.example.org/v1/public/chat/turns"]);
  const p = W.parseConfig({ vcProxy: "http://www.example.edu/api/vc" }, SRC);
  assert.deepEqual([p.ok, p.mode, p.turnUrl], [true, "proxy", "http://www.example.edu/api/vc"]);
});

test("token mode: an empty attribute is not token mode; a key beside it is never sent; a proxy beside it keeps proxy mode exactly as before", () => {
  assert.equal(W.parseConfig({ vcTokenUrl: "   " }, SRC).mode, "open");
  assert.equal(W.parseConfig({ vcTokenUrl: "", vcKey: "k" }, SRC).mode, "key");
  const withKey = W.parseConfig({ vcTokenUrl: "/t", vcKey: "vck_p1_leak" }, SRC);
  assert.equal(withKey.mode, "token");
  assert.equal(JSON.stringify(withKey).includes("vck_p1_leak"), false);
  const both = W.parseConfig({ vcTokenUrl: "/t", vcProxy: "/api/vc" }, SRC);
  assert.equal(both.mode, "proxy");
  assert.equal(both.turnUrl, "/api/vc");
  assert.equal("tokenUrl" in both, false, "the proxy config carries no token route");
  assert.equal(both.warnings.length, 1);
  assert.equal(both.warnings[0].includes("/t"), false, "the warning never repeats the value");
});

test("token mode: voice is offered with data-vc-voice=on, and data-vc-voice-proxy is ignored", () => {
  assert.equal(W.voiceAvailable(W.parseConfig({ vcTokenUrl: "/t", vcVoice: "on" }, SRC)), true);
  assert.equal(W.voiceAvailable(W.parseConfig({ vcTokenUrl: "/t" }, SRC)), false);
  const c = W.parseConfig({ vcTokenUrl: "/t", vcVoice: "on", vcVoiceProxy: "/mint" }, SRC);
  assert.equal(c.voiceProxy, "", "the window builds the voice route itself");
  assert.equal(c.ok, true);
});

test("proxy, key and open configs keep exactly the fields they had before token mode existed", () => {
  const fields = ["ok", "errors", "mode", "key", "turnUrl", "title", "color", "voice", "voiceProxy", "site", "theme", "layout", "warnings"];
  for (const d of [{ vcProxy: "/api/vc" }, { vcKey: "vck_p1_abc" }, {}]) assert.deepEqual(Object.keys(W.parseConfig(d, SRC)), fields);
});

// 30 Nov: data-vc-signin-url gives a guest a Sign in button on a sign-in reply. Same site only: a root-relative path, query allowed, no fragment.
test("signin url: a path on the host site is kept; absent means no field at all", () => {
  for (const p of ["/signin", "/signin?redirect=%2Fdashboard", "/student/login"]) {
    const c = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninUrl: "  " + p + " " }, SRC);
    assert.equal(c.ok, true, p);
    assert.equal(c.signInUrl, p, p);
    assert.deepEqual(c.warnings, [], p);
  }
  assert.equal("signInUrl" in W.parseConfig({ vcKey: "vck_pub_acme_x" }, SRC), false);
  assert.equal("signInUrl" in W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninUrl: "" }, SRC), false);
});

test("signin url, hostile: another site, a script address, slashes, controls or a fragment give no button and one warning that never repeats the value", () => {
  for (const p of ["//evil.test/signin", "/\\evil.test/signin", "https://evil.test/signin", "http://localhost/signin", "javascript:alert(1)", "signin", "/sign in", "/signin#x", "/signin\n/x", "/" + "a".repeat(2049), "data:text/html,x"]) {
    const c = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninUrl: p }, SRC);
    assert.equal(c.ok, true, "a bad sign-in address never stops the chat: " + JSON.stringify(p));
    assert.equal("signInUrl" in c, false, JSON.stringify(p));
    assert.equal(c.warnings.length, 1, JSON.stringify(p));
    assert.ok(!c.warnings[0].includes("evil") && !c.warnings[0].includes("alert"), "the warning never repeats the value");
  }
});

// 30 Nov unit 2: data-vc-signin-invite="false" (or vcSigninInvite:false in a JS config) turns every guest sign-in invitation off.
test("signin invite: only \"false\" (attribute) or false (JS config) turns it off; absent keeps the config fields exactly", () => {
  for (const v of ["false", "FALSE", " false ", false]) {
    const c = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninInvite: v }, SRC);
    assert.equal(c.signinInvite, false, JSON.stringify(v));
    assert.equal(c.warnings.length, 0, JSON.stringify(v));
  }
  for (const v of [undefined, "", "true", true]) assert.equal("signinInvite" in W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninInvite: v }, SRC), false, JSON.stringify(v));
  const odd = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSigninInvite: "nah<script>" }, SRC);
  assert.equal("signinInvite" in odd, false, "an unknown value keeps the default");
  assert.equal(odd.warnings.length, 1);
  assert.ok(!odd.warnings[0].includes("nah"), "the warning never repeats the value");
});

// 1 Dec (Umesh): data-vc-greet="false" turns the launcher greeting off.
test("config: data-vc-greet false turns the greeting off; absent, empty or true keeps it; anything else warns", () => {
  for (const v of ["false", "FALSE", false]) assert.equal(W.parseConfig({ vcKey: "vck_pub_acme_x", vcGreet: v }, SRC).greet, false, JSON.stringify(v));
  for (const v of [undefined, "", "true", true]) assert.equal("greet" in W.parseConfig({ vcKey: "vck_pub_acme_x", vcGreet: v }, SRC), false, JSON.stringify(v));
  const odd = W.parseConfig({ vcKey: "vck_pub_acme_x", vcGreet: "maybe" }, SRC);
  assert.equal("greet" in odd, false); assert.ok(odd.warnings.some((w) => /data-vc-greet/.test(w)));
});

// 22 Dec 2026 (side by side): data-vc-side-by-side="off" gives the site back today's chat; absent or "on" adds no field, so other configs stay exact.
test("config: data-vc-side-by-side off is the opt-out; absent, empty or on keeps the config fields exactly; anything else warns", () => {
  for (const v of ["off", " OFF ", "false", "False", "0", "no", false]) { // an opt-out in any common spelling is an opt-out
    const c = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSideBySide: v }, SRC);
    assert.equal(c.sideBySide, false, JSON.stringify(v)); assert.equal(c.warnings.length, 0);
  }
  for (const v of [undefined, "", "on", "ON"]) assert.equal("sideBySide" in W.parseConfig({ vcKey: "vck_pub_acme_x", vcSideBySide: v }, SRC), false, JSON.stringify(v));
  for (const v of ["true", "1", "yes", true]) { const c = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSideBySide: v }, SRC); assert.equal("sideBySide" in c, false, JSON.stringify(v)); assert.equal(c.warnings.length, 0, JSON.stringify(v)); }
  const odd = W.parseConfig({ vcKey: "vck_pub_acme_x", vcSideBySide: "sometimes" }, SRC);
  assert.equal("sideBySide" in odd, false); assert.equal(odd.warnings.length, 1);
  assert.match(odd.warnings[0], /data-vc-side-by-side/); assert.ok(!odd.warnings[0].includes("sometimes"), "the warning never repeats the value");
});
