/**
 * T-071 host-proxy-ref: the contract test for the reference host proxy `apps/widget/host-proxy/vc-host-proxy.js` (criterion D3 of
 * qa/contracts/partner-chatbot.md; behaviour ids HP-1..HP-17 of docs/features/host-proxy-ref/spec.md; where the two differ, D3 wins).
 *
 *   Part A: the handler alone, with a recording fake `fetch` standing in for VC. It proves what the handler sends and refuses.
 *   Part B: the handler with `fetch` pointed at the REAL chat and voice handlers over a loopback node:http server, the real partner registry and the
 *           in-memory fake Db, with a fake host session. It proves the seven routes work end to end.
 *
 * Every key is minted at run time (no key literal exists in any file of this unit); every student, thread and text is invented; no network and no real
 * database are used. This file edits no existing fixture or test and is imported by nothing.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { COLLECTION_NAMES, decideProfileFact, listChatTurns, proposeProfileFact, tenantScopedDb } from "@vc/db";
import { createFakeDb } from "@vc/db/testing";
import { DRAFT_LABELS, DRAFT_LINES, STUDENT_CRISIS_MESSAGE, lineFor } from "@vc/engine";
import { DRAFTS_MAX, DRAFT_CORE_KEYS, DRAFT_DOCUMENTS, DRAFT_KEYS, DRAFT_LIMITS, VoiceSessionResponseSchema } from "@vc/schemas";
import { DEFAULT_MEMORY_POLICY, addPartner, createMongoPartnerStore, createPartnerRegistry, revokePartner } from "../src/partners.js";
import { CHAT_ROUTES } from "../src/chat.js";
import { CRISIS_TEXT, GERMANY_QUESTION, settle } from "./chat-fixtures.js";
import { voiceWorld } from "./voice-fixtures.js";
import * as hpNs from "../../widget/host-proxy/vc-host-proxy.js";

const hp: any = (hpNs as any).default ?? hpNs;
const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const REPO = here("../../../");
const HANDLER_FILE = here("../../widget/host-proxy/vc-host-proxy.js");
const WIDGET_SRC = here("../../widget/src/vc-widget.js");
const VOICE_SRC = here("../../widget/src/voice.js");
const DOC_GUIDE = here("../../../docs/partner-integration.md");
const DOC_README = here("../../widget/README.md");
const THIS_TEST = fileURLToPath(import.meta.url);

const BASE = "/api/vc";
const ORIGIN = "https://host.example";
const VC = "https://vc.example";
const SID = "stu-a";
const PEPPER = "synthetic-pepper-".padEnd(40, "x");
const KEY_RE = /vck_(pub|srv)_[a-z0-9-]+_[A-Za-z0-9_-]{43}/;
const ADDRESS_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/;
const mintKey = (id = "hosttest", scope = "srv") => `vck_${scope}_${id}_${randomBytes(32).toString("base64url")}`;
const secretOf = (key: string) => key.slice(-43);
/** The at sign is spelled out at run time so no address-shaped text exists in this file (a URL with a user part is built from it). */
const AT = String.fromCharCode(64);

// ---------------------------------------------------------------------------
// Part A helpers: a recording fake fetch, request objects the way the adapter builds them, a proxy builder
// ---------------------------------------------------------------------------
type Call = { url: string; init: any };
const jsonRes = (status: number, obj: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...headers } });
/** A response-shaped object for statuses `new Response` refuses (99, 600) and for text bodies. */
const rawRes = (status: number, text: string, headers: Record<string, string> = {}) => ({ status, headers: new Headers(headers), body: null, text: async () => text });
function spyFetch(answer?: (c: Call, n: number) => any) {
  const calls: Call[] = [];
  const f = async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return answer ? answer({ url: String(url), init }, calls.length) : jsonRes(200, { ok: true });
  };
  return { f, calls };
}
const tooLarge = () => Object.assign(new Error("body too large"), { name: "BodyTooLargeError", code: "body_too_large" });

interface Rq { body?: unknown; headers?: Record<string, any>; origin?: any; ct?: any; url?: string }
function rq(method: string, path: string, o: Rq = {}) {
  const raw = o.body === undefined ? "" : typeof o.body === "string" ? o.body : JSON.stringify(o.body);
  const headers: Record<string, any> = {};
  if (o.origin !== false) headers.origin = o.origin === undefined ? ORIGIN : o.origin;
  if (method === "POST" && o.ct !== false) headers["content-type"] = o.ct === undefined ? "application/json" : o.ct;
  Object.assign(headers, o.headers ?? {});
  const limits: number[] = [];
  return {
    method,
    url: o.url ?? BASE + path,
    headers,
    limits,
    readBody: async (limit: number) => {
      limits.push(limit);
      if (Buffer.byteLength(raw) > limit) throw tooLarge();
      return raw;
    },
  };
}

interface Mk { session?: any; fetchSpy?: ReturnType<typeof spyFetch>; opts?: Record<string, any>; key?: string }
function mk(o: Mk = {}) {
  const key = o.key ?? mintKey();
  const f = o.fetchSpy ?? spyFetch();
  const logs: any[] = [];
  const sessionCalls = { n: 0 };
  const sessionImpl = o.session === undefined ? () => ({ studentId: SID, age: 25 }) : typeof o.session === "function" ? o.session : () => o.session;
  const proxy = hp.createVcHostProxy({
    vcBaseUrl: VC,
    serverKey: key,
    basePath: BASE,
    allowedOrigins: [ORIGIN],
    getSession: (r: any) => {
      sessionCalls.n++;
      return sessionImpl(r);
    },
    fetch: f.f,
    log: (l: any) => void logs.push(l),
    ...(o.opts ?? {}),
  });
  return { proxy, key, f, logs, sessionCalls };
}
const jsonOf = (res: any) => JSON.parse(res.body);
const PLAIN_HEADERS = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff" };
const errBody = (code: string) => JSON.stringify({ error: code });
function assertRefusal(res: any, status: number, code: string, label = "") {
  assert.equal(res.status, status, `${label} status ${res.body}`);
  assert.equal(res.body, errBody(code), label);
  assert.deepEqual(res.headers, PLAIN_HEADERS, label);
}
const assertPlain502 = (res: any, label = "") => assertRefusal(res, 502, "upstream_unavailable", label);

const T = "t_1-X", F = "f_1-Y", D = "d_1-Z", CUR = "cur_aB-9";
const UP = `${VC}/v1/students/${SID}/chat`;
interface Case { route: string; method: string; path: string; body?: unknown; up: { method: string; path: string; body?: unknown } }
const CASES: Case[] = [
  { route: "R1", method: "GET", path: "/threads", up: { method: "GET", path: "/threads" } },
  { route: "R2", method: "POST", path: "/threads", body: { quest: { role: "coach", island: "hub" } }, up: { method: "POST", path: "/threads", body: {} } },
  { route: "R3", method: "GET", path: `/threads/${T}`, up: { method: "GET", path: `/threads/${T}` } },
  { route: "R4", method: "POST", path: `/threads/${T}/turns`, body: { text: "hello there", clientTurnId: "c-1" }, up: { method: "POST", path: `/threads/${T}/turns`, body: { text: "hello there", clientTurnId: "c-1" } } },
  { route: "R5", method: "GET", path: "/profile", up: { method: "GET", path: "/profile" } },
  { route: "R5", method: "GET", path: `/profile?cursor=${CUR}`, up: { method: "GET", path: `/profile?cursor=${CUR}` } },
  { route: "R6", method: "POST", path: `/profile/facts/${F}/decision`, body: { action: "correct", value: "v1", candidateId: "cand1", expectedVersion: "1", threadId: T }, up: { method: "POST", path: `/profile/facts/${F}/decision`, body: { action: "correct", value: "v1", candidateId: "cand1", expectedVersion: "1", threadId: T } } },
  { route: "R7", method: "POST", path: "/voice/session", body: { threadId: T }, up: { method: "POST", path: `/threads/${T}/voice/sessions` } },
  // Side-by-side: the student pressed the switch; the upstream call always has an empty object body.
  { route: "R8", method: "POST", path: "/arrival/arm", body: { junk: "dropped" }, up: { method: "POST", path: "/arrival/arm", body: {} } },
  // Row 23: the student's own application draft; anything that is not a field of the sheet is dropped.
  { route: "R9", method: "GET", path: "/drafts", up: { method: "GET", path: "/drafts" } },
  { route: "R10", method: "POST", path: "/drafts", body: { draftId: D, revision: 2, lines: [{ key: "course", value: "Law", from: "saved" }], documents: [{ name: "resume", status: "ready" }], studentId: "x" }, up: { method: "POST", path: "/drafts", body: { revision: 2, lines: [{ key: "course", value: "Law" }], documents: [{ name: "resume", status: "ready" }], draftId: D } } },
  { route: "R11", method: "GET", path: `/drafts/${D}`, up: { method: "GET", path: `/drafts/${D}` } },
  { route: "R12", method: "POST", path: `/drafts/${D}/restore`, body: { revision: 3, version: 1, junk: "dropped" }, up: { method: "POST", path: `/drafts/${D}/restore`, body: { revision: 3, version: 1 } } },
  { route: "R13", method: "POST", path: `/drafts/${D}/delete`, body: { junk: "dropped" }, up: { method: "POST", path: `/drafts/${D}/delete`, body: {} } },
];
const ALLOWED_LOG_KEYS = new Set(["event", "route", "status", "upstreamStatus"]);
const ALLOWED_EVENTS = new Set(["refused", "forwarded", "upstream_failed", "vc_key_rejected", "session_failed"]);
const caseReq = (c: Case, o: Rq = {}) => rq(c.method, c.path, { body: c.body, ...o });

// ===========================================================================
// HP-1: the route table, and nothing else
// ===========================================================================

/** The (method, path) pairs the widget's signed-in mode calls, read from the widget source: `resource('...')` templates and the voice mint path. */
function widgetCalls(src = readFileSync(WIDGET_SRC, "utf8")): string[] {
  const out = new Set<string>();
  // Only count cached literals while the helper still uses the GET default.
  const cached = /function cachedGet\(path,\s*force\)\s*\{([\s\S]*?)\n    \}/.exec(src);
  assert.ok(cached);
  assert.match(cached[1]!, /return cachedRead\(path,\s*force\);/, "the owner check hands the same path on");
  const read = /function cachedRead\(path,\s*force\)\s*\{([\s\S]*?)\n    \}/.exec(src);
  assert.ok(read);
  assert.match(read[1]!, /e\.pending\s*=\s*resource\(path\)\.then/);
  assert.match(src, /async function resource\(path, method, body(?:, \w+)*\)\s*\{[^]*?var req = \{method:method \|\| 'GET'/);
  for (const call of src.matchAll(/cachedGet\(\s*['"](\/[^'"]+)['"]/g)) {
    out.add("GET " + call[1]!.split("?")[0]);
  }
  const re = /resource\(\s*((?:'[^']*'|"[^"]*"|\s*\+\s*|encodeURIComponent\([^)]*\))+)\s*(?:,\s*['"]([A-Z]+)['"])?/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let path = "";
    const tok = /'([^']*)'|"([^"]*)"|encodeURIComponent\([^)]*\)/g;
    for (let t = tok.exec(m[1]!); t; t = tok.exec(m[1]!)) path += t[1] ?? t[2] ?? "{}";
    out.add(`${m[2] ?? "GET"} ${path.split("?")[0]}`);
  }
  const voicePath = /authBase\s*\+\s*"(\/[^"]+)"/.exec(src);
  assert.ok(voicePath, "the widget builds its voice mint path from authBase");
  const voiceSrc = readFileSync(VOICE_SRC, "utf8");
  assert.match(voiceSrc, /proxy \? \{ method: "POST"/, "voice.js mints with POST in proxy mode");
  out.add(`POST ${voicePath![1]}`);
  return [...out].sort();
}

test("HP-1: the routes the widget calls are the routes the handler serves (the seven of the signed-in chat, and the arrival arm route the widget adds)", () => {
  const fromWidget = widgetCalls();
  const fromHandler = hp.ROUTES.map((r: any) => `${r.method} ${String(r.path).replace(/\{[a-z]+\}/g, "{}")}`).sort();
  assert.equal(hp.ROUTES.length, 13);
  assert.deepEqual(hp.ROUTES.map((r: any) => r.id), ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12", "R13"]);
  // The widget's arm call (side-by-side, U2) is the only route the widget may not call yet; every other route is called, and nothing is called that the handler lacks.
  const armed = fromWidget.includes("POST /arrival/arm");
  const drafts = fromWidget.some((r) => r.includes("/drafts"));
  const expectedFromWidget = fromHandler.filter((r: string) => (armed || r !== "POST /arrival/arm") && (drafts || !r.includes("/drafts")));
  assert.equal(fromWidget.length, expectedFromWidget.length, `the widget source read found ${JSON.stringify(fromWidget)}`);
  assert.deepEqual(expectedFromWidget, fromWidget);
  assert.ok(fromHandler.includes("POST /arrival/arm"), "the handler serves the arm route");
  const src = readFileSync(WIDGET_SRC, "utf8");
  // 28 Dec: the counsellor-request card reads and posts under /handover through its own helper. This host proxy does not forward those paths: it answers 404, and the widget then shows no entry.
  // A host that wants the card must add them; when it is done here, this list and the table change together.
  assert.deepEqual([...new Set([...src.matchAll(/["'](\/handover\/[a-z]+)/g)].map((m) => m[1]))].sort(), ["/handover/preview", "/handover/requests"]);
  assert.deepEqual(fromHandler.filter((r: string) => r.includes("/handover")), []);
  assert.equal(widgetCalls(src.replaceAll("cachedGet('/threads',", "other('/threads',")).length, fromWidget.length - 1);
  assert.notDeepEqual(widgetCalls(src.replaceAll("cachedGet('/threads',", "cachedGet('/other',")),fromHandler);
  assert.equal(widgetCalls(src+"\ncachedGet('/extra',true)").length,fromWidget.length + 1);
  assert.throws(()=>widgetCalls(src.replace("resource(path).then","resource(path,'POST').then")));
});

test("HP-1: each route reaches its upstream route with the method, path and body of the table", async () => {
  for (const c of CASES) {
    const w = mk();
    const res = await w.proxy.handle(caseReq(c));
    assert.equal(res.status, 200, `${c.route} ${c.path}: ${res.body}`);
    assert.equal(w.f.calls.length, 1, c.path);
    const call = w.f.calls[0]!;
    assert.equal(call.url, UP + c.up.path, c.path);
    assert.equal(call.init.method, c.up.method, c.path);
    if (c.up.body === undefined) assert.equal(call.init.body, undefined, `${c.path}: no upstream body`);
    else assert.deepEqual(JSON.parse(call.init.body), c.up.body, c.path);
  }
});

test("F1: the proxy passes a well-formed guestChatId to VC on a turn, drops a malformed one, and passes guestChatCarried back unchanged", async () => {
  const id = "Abcdefghij0123456789_-xy";
  const turnPath = `/threads/${T}/turns`;
  const w = mk({ fetchSpy: spyFetch(() => jsonRes(200, { state: "ok", message: "m", claims: [], sources: [], profileFactsUsed: [], guestChatCarried: true })) });
  const res = await w.proxy.handle(rq("POST", turnPath, { body: { text: "hello there", clientTurnId: "c-1", guestChatId: id } }));
  assert.equal(res.status, 200, res.body);
  assert.deepEqual(JSON.parse(w.f.calls[0]!.init.body), { text: "hello there", clientTurnId: "c-1", guestChatId: id }, "the id reaches upstream");
  assert.equal(jsonOf(res).guestChatCarried, true, "the flag reaches the widget");
  for (const bad of ["short", "has spaces and !!! chars ok", "a".repeat(65), 12345, { $ne: "x" }, null, ["Abcdefghij0123456789_-xy"]]) {
    const b = mk();
    const r = await b.proxy.handle(rq("POST", turnPath, { body: { text: "hello there", guestChatId: bad } }));
    assert.equal(r.status, 200, `${JSON.stringify(bad)}: a bad id never refuses the turn`);
    assert.equal("guestChatId" in JSON.parse(b.f.calls[0]!.init.body), false, `${JSON.stringify(bad)} is dropped`);
  }
  // a turn without one is unchanged, and no other field is allowed through
  const plain = mk();
  await plain.proxy.handle(rq("POST", turnPath, { body: { text: "hello there", tenant: "x", guestChatId: id } }));
  assert.deepEqual(JSON.parse(plain.f.calls[0]!.init.body), { text: "hello there", guestChatId: id });
});

test("G5: the proxy passes guestChatNone back to the widget unchanged", async () => {
  const w = mk({ fetchSpy: spyFetch(() => jsonRes(200, { state: "ok", message: "m", claims: [], sources: [], profileFactsUsed: [], guestChatNone: true })) });
  const res = await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hello there", guestChatId: "Abcdefghij0123456789_-xy" } }));
  assert.equal(res.status, 200, res.body);
  assert.equal(jsonOf(res).guestChatNone, true);
});

const NOT_FOUND_CASES: Array<[string, string, Rq?]> = [
  ["DELETE", "/threads/t1"], ["PUT", "/profile"], ["GET", "/threads/t1/turns"], ["POST", "/threads/t1"], ["GET", "/voice/session"], ["POST", "/threads/"],
  ["GET", "/Threads"], ["GET", "/THREADS"], ["GET", "/Profile"], ["GET", "/threads/t1/voice/sessions"], ["GET", "/admin"], ["GET", "/v1/students/other/chat/threads"],
  ["HEAD", "/threads"], ["OPTIONS", "/threads"], ["get", "/threads"], ["PATCH", "/threads/t1/turns"], ["GET", "/profile/facts/f1/decision"], ["POST", "/profile/facts/f1"],
  ["POST", "/threads/t1", { headers: { "x-http-method-override": "GET" } }], ["DELETE", "/threads/t1", { headers: { "X-HTTP-Method-Override": "GET" } }],
  ["GET", "", { url: "/threads" }], ["GET", "", { url: "/api/threads" }], ["GET", "", { url: "/api/vcx/threads" }], ["GET", "", { url: BASE }], ["GET", "", { url: BASE + "/" }],
  ["GET", "", { url: "/other" + BASE + "/threads" }], ["GET", "", { url: "https://evil.example" + BASE + "/threads" }], ["GET", "", { url: "" }], ["GET", "", { url: "threads" }],
];
test("HP-1: hostile paths and methods are 404 not_found with no upstream call and no session lookup", async () => {
  for (const [method, path, o] of NOT_FOUND_CASES) {
    const w = mk();
    const res = await w.proxy.handle(rq(method, path, o ?? {}));
    assertRefusal(res, 404, "not_found", `${method} ${path} ${o?.url ?? ""}`);
    assert.equal(w.f.calls.length, 0, `${method} ${path}`);
    assert.equal(w.sessionCalls.n, 0, `${method} ${path}: getSession not called`);
  }
});

test("HP-1: a method-override header on a real route is ignored: the real method is used and nothing of it goes upstream", async () => {
  const w = mk();
  const res = await w.proxy.handle(rq("GET", `/threads/${T}`, { headers: { "X-HTTP-Method-Override": "DELETE", "x-method-override": "DELETE" } }));
  assert.equal(res.status, 200);
  assert.equal(w.f.calls.length, 1);
  assert.equal(w.f.calls[0]!.init.method, "GET");
  assert.ok(!JSON.stringify(w.f.calls[0]).toLowerCase().includes("override"));
});

// ===========================================================================
// HP-2: identity comes only from the session
// ===========================================================================
test("HP-2: the upstream student id and path id are the session's, whatever the browser sends", async () => {
  const hostile = {
    "X-VC-Student-Id": "victim", "x-vc-student-id": "victim", "X-Vc-Student-Id": ["victim", "victim2"], "x-forwarded-user": "victim", "x-vc-tenant": "victim-tenant",
    cookie: "vc_student=victim; host_sid=abc", "x-vc-student-age": "40", "x-vc-guardian-consent": "true",
  };
  for (const c of CASES) {
    const w = mk({ session: { studentId: SID } });
    const body = c.body && typeof c.body === "object" ? { ...(c.body as object), studentId: "victim", sid: "victim", tenantId: "victim-tenant" } : c.body;
    const res = await w.proxy.handle(rq(c.method, c.path, { body, headers: hostile }));
    assert.ok(res.status < 300, `${c.route} ${c.path}: ${res.status} ${res.body}`);
    const call = w.f.calls[0]!;
    assert.equal(call.url.split("?")[0].startsWith(`${VC}/v1/students/${SID}/chat/`), true, call.url);
    assert.equal(call.init.headers["x-vc-student-id"], SID);
    assert.ok(!JSON.stringify(call).includes("victim"), `${c.route}: nothing the browser named reached VC`);
  }
  // A student id in the query is not forwarded either: the query is refused whole (D3.7 step 6).
  for (const path of ["/threads?studentId=victim", "/profile?studentId=victim", `/profile?cursor=${CUR}&studentId=victim`, "/threads?sid=victim"]) {
    const w = mk();
    const res = await w.proxy.handle(rq("GET", path));
    assertRefusal(res, 400, "invalid_request", path);
    assert.equal(w.f.calls.length, 0);
  }
});

test("HP-2: two sessions interleaved with spy delays each reach VC with their own student in path and header", async () => {
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const seen: Array<{ who: string; url: string; header: string }> = [];
  const spy = spyFetch(async (c) => {
    await delay(c.url.includes("stu-a") ? 40 : 5);
    seen.push({ who: c.url.includes("stu-a") ? "a" : "b", url: c.url, header: c.init.headers["x-vc-student-id"] });
    return jsonRes(200, { ok: true });
  });
  const w = mk({ fetchSpy: spy, session: (r: any) => ({ studentId: r.headers["x-test-session"] === "a" ? "stu-a" : "stu-b" }) });
  const results = await Promise.all([
    w.proxy.handle(rq("GET", "/threads", { headers: { "x-test-session": "a" } })),
    w.proxy.handle(rq("GET", "/profile", { headers: { "x-test-session": "b" } })),
    w.proxy.handle(rq("GET", `/threads/${T}`, { headers: { "x-test-session": "a" } })),
    w.proxy.handle(rq("GET", `/threads/${T}`, { headers: { "x-test-session": "b" } })),
  ]);
  assert.deepEqual(results.map((r: any) => r.status), [200, 200, 200, 200]);
  assert.equal(w.f.calls.length, 4);
  for (const s of seen) assert.equal(s.url.includes(`/students/${s.header}/chat/`), true, `${s.url} vs header ${s.header}`);
  assert.deepEqual(seen.map((s) => s.header).sort(), ["stu-a", "stu-a", "stu-b", "stu-b"]);
});

test("HP-2: getSession is called once per request, and only after the path and origin checks have passed", async () => {
  const w = mk();
  assert.equal((await w.proxy.handle(caseReq(CASES[0]!))).status, 200);
  assert.equal(w.sessionCalls.n, 1);
  assert.equal((await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } }))).status, 200);
  assert.equal(w.sessionCalls.n, 2);
  assertRefusal(await w.proxy.handle(rq("GET", "/nope")), 404, "not_found");
  assertRefusal(await w.proxy.handle(rq("GET", "/threads", { origin: "https://evil.example" })), 403, "forbidden_origin");
  assertRefusal(await w.proxy.handle(rq("POST", "/threads", { origin: false, body: {} })), 403, "forbidden_origin");
  assert.equal(w.sessionCalls.n, 2, "a refused path or origin never reaches the session lookup");
});

// ===========================================================================
// HP-3: the browser's credentials and headers never go upstream
// ===========================================================================
test("HP-3: the upstream request carries only the allow-listed headers", async () => {
  const otherKey = mintKey("other");
  const browser: Record<string, any> = {
    Authorization: `Bearer ${otherKey}`, authorization: "Bearer browser-token", AUTHORIZATION: ["Bearer a", "Bearer b"], "Proxy-Authorization": "Basic x", cookie: `host_sid=abc; k=${otherKey}`,
    Cookie: "x=y", host: "host.example", Host: "evil.example", referer: "https://host.example/page", "user-agent": "browser", forwarded: "for=1.2.3.4", "x-forwarded-for": "1.2.3.4",
    "x-forwarded-host": "evil", "x-real-ip": "1.2.3.4", "x-vc-key": otherKey, "x-vc-student-age": "40", "x-vc-guardian-consent": "true", "x-vc-anything": "1", "X-VC-Student-Id": "victim",
    "accept-language": "hi", "sec-fetch-site": "same-origin", "if-none-match": "*",
  };
  const base = ["accept", "authorization", "x-vc-student-id"];
  for (const c of CASES) {
    const w = mk({ session: { studentId: SID } });
    await w.proxy.handle(caseReq(c, { headers: browser }));
    const h = w.f.calls[0]!.init.headers;
    const want = [...base, ...(c.up.body !== undefined ? ["content-type"] : [])].sort();
    assert.deepEqual(Object.keys(h).sort(), want, `${c.route} ${c.path}`);
    assert.equal(h.authorization, `Bearer ${w.key}`);
    assert.equal(h["x-vc-student-id"], SID);
    assert.equal(h.accept, "application/json");
    if (c.up.body !== undefined) assert.equal(h["content-type"], "application/json");
    assert.ok(!JSON.stringify(w.f.calls[0]).includes(otherKey), "the browser's key-looking bearer, cookie and header went nowhere");
    assert.ok(!JSON.stringify(w.f.calls[0]).includes("browser-token"));
  }
  // With a known age and consent the two headers join the list, still from the session only.
  const w = mk({ session: { studentId: SID, age: 17, guardianConsent: true } });
  await w.proxy.handle(rq("GET", "/threads", { headers: browser }));
  assert.deepEqual(Object.keys(w.f.calls[0]!.init.headers).sort(), ["accept", "authorization", "x-vc-guardian-consent", "x-vc-student-age", "x-vc-student-id"]);
  assert.equal(w.f.calls[0]!.init.headers["x-vc-student-age"], "17");
  assert.equal(w.f.calls[0]!.init.headers["x-vc-guardian-consent"], "true");
});

test("HP-3: a redirect from VC is not followed, and the call never uses a cookie-sending credentials mode", async () => {
  const w = mk({ fetchSpy: spyFetch(() => new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } })) });
  const res = await w.proxy.handle(rq("GET", "/threads"));
  assertPlain502(res);
  assert.ok(!JSON.stringify(res).includes("evil.example"));
  assert.equal(w.f.calls.length, 1);
  for (const c of CASES) {
    const x = mk();
    await x.proxy.handle(caseReq(c));
    const init = x.f.calls[0]!.init;
    assert.equal(init.redirect, "error", c.path);
    assert.notEqual(init.credentials, "include", c.path);
    assert.equal(new URL(x.f.calls[0]!.url).origin, VC, "the upstream origin is always the configured one");
  }
  // The incoming URL string never decides the upstream URL: an attacker-looking path that still matches builds only from validated pieces.
  const y = mk();
  await y.proxy.handle(rq("GET", `/threads/${T}`));
  assert.equal(y.f.calls[0]!.url, `${UP}/threads/${T}`);
});

// ===========================================================================
// HP-4: the server key stays server-side
// ===========================================================================
const SENT = { student: "sentinel-student-9f3a", thread: "sentinel_thread_9f3a", text: "sentinel text 9f3a", cookie: "sentinel-cookie-9f3a", fact: "sentinel_fact_9f3a" };

/** Every kind of request and every failure mode, run against ONE shared key and ONE shared log, with sentinel student, thread, text and cookie. */
async function runCorpus(opts: { log?: (l: any) => void } = {}) {
  const key = mintKey();
  const logs: any[] = [];
  const log = opts.log ?? ((l: any) => void logs.push(l));
  const cookie = `host_sid=${SENT.cookie}`;
  const turn = { text: SENT.text, clientTurnId: "c-sent" };
  const out: Array<{ label: string; res: any }> = [];
  type Sc = { label: string; req: any; session?: any; upstream?: (c: Call, n: number) => any; opts?: any };
  const R = (m: string, p: string, o: Rq = {}) => rq(m, p, { headers: { cookie }, ...o });
  const ok = () => jsonRes(200, { ok: true, threadId: "x" });
  const scs: Sc[] = [
    { label: "R1", req: R("GET", "/threads") },
    { label: "R2", req: R("POST", "/threads", { body: {} }) },
    { label: "R3", req: R("GET", `/threads/${SENT.thread}`) },
    { label: "R4", req: R("POST", `/threads/${SENT.thread}/turns`, { body: turn }) },
    { label: "R5", req: R("GET", `/profile?cursor=${CUR}`) },
    { label: "R6", req: R("POST", `/profile/facts/${SENT.fact}/decision`, { body: { action: "confirm", threadId: SENT.thread } }) },
    { label: "R7", req: R("POST", "/voice/session", { body: { threadId: SENT.thread } }), upstream: () => jsonRes(201, { token: "tok", wsUrl: "wss://v.example/s", expiresAt: "2099-01-01T00:00:00.000Z" }) },
    { label: "404", req: R("GET", `/threads/${SENT.thread}/nope`) },
    { label: "403 origin", req: R("GET", "/threads", { origin: "https://evil.example" }) },
    { label: "403 no origin", req: R("POST", "/threads", { origin: false, body: {} }) },
    { label: "401 null", req: R("GET", "/threads"), session: null },
    { label: "401 throws", req: R("GET", "/threads"), session: () => { throw new Error(`session store down for ${SENT.student} ${cookie} ${key}`); } },
    { label: "415", req: R("POST", `/threads/${SENT.thread}/turns`, { body: turn, ct: "text/plain" }) },
    { label: "413", req: R("POST", `/threads/${SENT.thread}/turns`, { body: "x".repeat(70000) }) },
    { label: "400 json", req: R("POST", `/threads/${SENT.thread}/turns`, { body: `{"text": "${SENT.text}` }) },
    { label: "400 cursor", req: R("GET", "/profile?cursor=a%2Fb") },
    { label: "network error", req: R("POST", `/threads/${SENT.thread}/turns`, { body: turn }), upstream: () => { throw new Error(`connect ECONNREFUSED vc.example Authorization: Bearer ${key} ${SENT.student}`); } },
    { label: "upstream 401", req: R("GET", "/threads"), upstream: () => jsonRes(401, { error: "unauthorized" }, { "www-authenticate": "Bearer" }) },
    { label: "upstream 302", req: R("GET", "/threads"), upstream: () => new Response(null, { status: 302, headers: { location: "https://evil.example" } }) },
    { label: "upstream html", req: R("GET", "/threads"), upstream: () => new Response("<html>x</html>", { status: 200 }) },
    { label: "upstream array", req: R("GET", "/threads"), upstream: () => jsonRes(200, [1, 2]) },
    { label: "upstream echoes key", req: R("POST", `/threads/${SENT.thread}/turns`, { body: turn }), upstream: () => jsonRes(200, { debug: `Authorization: Bearer ${key}` }) },
    { label: "upstream 429", req: R("GET", "/threads"), upstream: () => jsonRes(429, { error: "rate_limited" }, { "retry-after": "17" }) },
    { label: "key fn throws", req: R("GET", "/threads"), opts: { serverKey: () => { throw new Error(`vault down ${key}`); } } },
    { label: "key fn bad", req: R("GET", "/threads"), opts: { serverKey: () => "not-a-key" } },
  ];
  for (const s of scs) {
    const spy = spyFetch(s.upstream);
    const proxy = hp.createVcHostProxy({
      vcBaseUrl: VC, serverKey: key, basePath: BASE, allowedOrigins: [ORIGIN], fetch: spy.f, log,
      getSession: s.session === undefined ? () => ({ studentId: SENT.student, age: 30 }) : typeof s.session === "function" ? s.session : () => s.session,
      ...(s.opts ?? {}),
    });
    const res = await proxy.handle(s.req);
    out.push({ label: s.label, res });
  }
  return { key, logs, out, cookie };
}

test("HP-4: the server key is in no response body, response header or log line, and no property of what the builders return", async () => {
  const { key, logs, out, cookie } = await runCorpus();
  assert.ok(out.length >= 25);
  for (const { label, res } of out) {
    const text = JSON.stringify(res);
    assert.ok(!text.includes(key) && !text.includes(secretOf(key)) && !text.includes(key.slice(-30)), `${label}: the key (or its tail) is in the response`);
    assert.ok(!text.includes(SENT.cookie), `${label}: the cookie value is in the response`);
  }
  const all = JSON.stringify(logs);
  assert.ok(logs.length >= 20);
  assert.ok(!all.includes(key) && !all.includes(secretOf(key)) && !all.includes(key.slice(-30)));
  assert.ok(!all.includes(cookie));
  const w = mk();
  const handler = hp.nodeHandler(w.proxy);
  for (const subject of [w.proxy, handler]) {
    assert.ok(!String(JSON.stringify(subject)).includes(w.key));
    for (const opt of [{ depth: 8, showHidden: true }, { depth: null, getters: true }]) {
      const shown = inspect(subject, opt as any);
      assert.ok(!shown.includes(w.key) && !shown.includes(secretOf(w.key)), "util.inspect shows no key");
    }
    assert.ok(!Object.getOwnPropertyNames(subject).some((p) => /key|secret|token/i.test(p)));
  }
  assert.deepEqual(Object.keys(w.proxy), ["handle"]);
  assert.equal(typeof w.proxy.handle, "function");
});

test("HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line", async () => {
  const key = mintKey();
  const logs: any[] = [];
  const w = mk({ key, opts: { log: (l: any) => void logs.push(l) }, fetchSpy: spyFetch(() => { throw new Error(`connect failed, Authorization: Bearer ${key}`); }) });
  const res = await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } }));
  assertPlain502(res);
  assert.deepEqual(logs, [{ event: "upstream_failed", route: "R4", status: 502 }]);
  assert.ok(!JSON.stringify([res, logs]).includes(secretOf(key)));
});

test("HP-4: an upstream answer that holds the key is a plain 502, never passed to the widget", async () => {
  const key = mintKey();
  for (const variant of [(k: string) => ({ echo: `Bearer ${k}` }), (k: string) => ({ note: secretOf(k) }), (k: string) => ({ a: { b: [k] } })]) {
    const w = mk({ key, fetchSpy: spyFetch(() => jsonRes(200, variant(key))) });
    const res = await w.proxy.handle(rq("GET", "/profile"));
    assertPlain502(res);
    assert.ok(!res.body.includes(secretOf(key)));
  }
  // An escaped spelling of the key (vck...) is found in the parsed body too.
  const escaped = JSON.stringify({ k: key }).replace("vck_", "\\u0076ck_");
  const w2 = mk({ key, fetchSpy: spyFetch(() => new Response(escaped, { status: 200 })) });
  assertPlain502(await w2.proxy.handle(rq("GET", "/profile")));
});

test("HP-4: a key function is read per request so a rotation takes effect, and a bad or throwing function is a plain 502", async () => {
  const k1 = mintKey("one"), k2 = mintKey("two");
  let n = 0;
  const w = mk({ opts: { serverKey: () => (n++ === 0 ? k1 : k2) } });
  await w.proxy.handle(rq("GET", "/threads"));
  await w.proxy.handle(rq("GET", "/threads"));
  assert.deepEqual(w.f.calls.map((c) => c.init.headers.authorization), [`Bearer ${k1}`, `Bearer ${k2}`]);
  const async1 = mk({ opts: { serverKey: async () => k1 } });
  await async1.proxy.handle(rq("GET", "/threads"));
  assert.equal(async1.f.calls[0]!.init.headers.authorization, `Bearer ${k1}`);
  for (const bad of [() => { throw new Error(`boom ${k1}`); }, () => "nope", () => mintKey("page", "pub"), () => 5, () => undefined, async () => { throw new Error("late"); }]) {
    const x = mk({ opts: { serverKey: bad } });
    assertPlain502(await x.proxy.handle(rq("GET", "/threads")));
    assert.equal(x.f.calls.length, 0, "no upstream call without a valid key");
  }
});

test("HP-4: construction refuses a page key, a malformed key, a bad VC address, a bad origin list and a bad base path, and no message holds the key or the address", () => {
  const good = () => ({ vcBaseUrl: VC, serverKey: mintKey(), basePath: BASE, allowedOrigins: [ORIGIN], getSession: () => null, fetch: async () => jsonRes(200, {}) });
  const bad: Array<[string, Record<string, any>]> = [];
  const k = mintKey();
  for (const serverKey of [mintKey("hosttest", "pub"), "", "vck_srv_hosttest_short", 5, undefined, null, `vck_srv_Host_${randomBytes(32).toString("base64url")}`, `vck_srv_a_${randomBytes(32).toString("base64url")}`,
    `vck_srv_${"a".repeat(33)}_${randomBytes(32).toString("base64url")}`, `${k} `, ` ${k}`, `${k}x`, k.replace(/.$/, "!"), {}]) bad.push(["serverKey", { serverKey }]);
  for (const vcBaseUrl of ["http://vc.example", "https://user:pw" + AT + "vc.example", "https://vc.example/path", "https://vc.example/v1", "https://vc.example?x=1", "https://vc.example#f", "ftp://vc.example", "vc.example",
    "http://localhost.evil.example", "http://127.0.0.1.evil.example", "http://127.0.0.2", "", 5, undefined, "https://vc.example/ ", "https://vc.example//", "HTTPS://VC.EXAMPLE", "https://vc.example:443", "//vc.example"]) bad.push(["vcBaseUrl", { vcBaseUrl }]);
  for (const allowedOrigins of [[], ["*"], ["null"], ["https://host.example/"], ["http://host.example"], ["https://host.example/path"], ["host.example"], "https://host.example", [5], ["https://*.example"], ["https://u" + AT + "host.example"],
    [ORIGIN, "*"], undefined, null, ["https://HOST.example"], [""], ["https://host.example?x=1"]]) bad.push(["allowedOrigins", { allowedOrigins }]);
  for (const basePath of ["", "/", "///", "api/vc", "//vc", "/\\vc", "/a?b", "/a#b", "/a%2Fb", "/a b", "/a/../b", "/a/./b", "/a\u0000b", "/a\tb", 5, undefined, null, "/a/.."]) bad.push(["basePath", { basePath }]);
  bad.push(["getSession", { getSession: undefined }], ["getSession", { getSession: "x" }], ["fetch", { fetch: "x" }], ["log", { log: "x" }]);
  for (const timeoutMs of [{ session: -1 }, { turn: 0 }, { other: NaN }, { session: "5" }, 5, { turn: Infinity }]) bad.push(["timeoutMs", { timeoutMs }]);
  for (const [what, over] of bad) {
    const o = { ...good(), ...over };
    let thrown: any;
    try {
      hp.createVcHostProxy(o);
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof hp.VcHostProxyConfigError, `${what} ${inspect(over).slice(0, 80)}: expected VcHostProxyConfigError`);
    assert.equal(thrown.name, "VcHostProxyConfigError");
    const msg = String(thrown.message) + String(thrown.stack);
    const s = typeof over.serverKey === "string" ? over.serverKey : "";
    assert.ok(!(s.length > 40 && msg.includes(s.slice(-43))), "the message holds no key");
    assert.ok(!msg.includes("user:pw") && !/vck_(srv|pub)_[a-z0-9-]+_[A-Za-z0-9_-]{43}/.test(msg), `${what}: no secret in the message`);
  }
  for (const over of [{ vcBaseUrl: VC + "/" }, { vcBaseUrl: "http://127.0.0.1:4000" }, { vcBaseUrl: "http://localhost:4000" }, { vcBaseUrl: "http://[::1]:4000" }, { allowedOrigins: [ORIGIN, "https://host.example:8443"] },
    { allowedOrigins: ["http://localhost:3000"] }, { allowedOrigins: ["http://127.0.0.1:3000"] }, { basePath: "/api/vc/" }, { serverKey: () => "anything-until-called" }, { timeoutMs: { turn: 1000 } }, { log: undefined }]) {
    assert.doesNotThrow(() => hp.createVcHostProxy({ ...good(), ...over }), inspect(over));
  }
  assert.equal(typeof hp.createVcHostProxy({ ...good(), basePath: "/api/vc/" }).handle, "function");
});

test("HP-4: the key is not in the widget-facing files, and nothing in the four changed files holds a key, token or address", () => {
  for (const file of [HANDLER_FILE, DOC_GUIDE, DOC_README, THIS_TEST]) {
    const text = readFileSync(file, "utf8");
    assert.ok(!KEY_RE.test(text), `${file}: a key-shaped string`);
    assert.ok(!ADDRESS_RE.test(text), `${file}: an address-shaped string`);
  }
});

// ===========================================================================
// HP-5: unknown age and consent are left out
// ===========================================================================
test("HP-5: age and consent headers follow the session exactly", async () => {
  const sendCases: Array<[any, string]> = [[17, "17"], [18, "18"], [0, "0"], [120, "120"]];
  for (const [age, header] of sendCases) {
    const w = mk({ session: { studentId: SID, age } });
    await w.proxy.handle(rq("GET", "/threads"));
    assert.equal(w.f.calls[0]!.init.headers["x-vc-student-age"], header, `age ${age}`);
  }
  for (const age of [-1, 121, 17.5, "17", Number.NaN, null, undefined, Infinity, "", true, [17], {}, 1e3]) {
    const w = mk({ session: { studentId: SID, age } });
    await w.proxy.handle(rq("GET", "/threads"));
    assert.ok(!("x-vc-student-age" in w.f.calls[0]!.init.headers), `age ${String(age)} is left out`);
  }
  for (const [guardianConsent, sent] of [[true, true], [false, false], ["true", false], [1, false], [undefined, false], [null, false], ["yes", false], [[true], false]] as Array<[any, boolean]>) {
    const w = mk({ session: { studentId: SID, age: 17, guardianConsent } });
    await w.proxy.handle(rq("GET", "/threads"));
    const h = w.f.calls[0]!.init.headers;
    if (sent) assert.equal(h["x-vc-guardian-consent"], "true");
    else assert.ok(!("x-vc-guardian-consent" in h), `consent ${String(guardianConsent)} is left out, never "false"`);
    assert.ok(!Object.values(h).includes("false"));
  }
  // An adult age with consent false: age sent, consent omitted.
  const w = mk({ session: { studentId: SID, age: 18, guardianConsent: false } });
  await w.proxy.handle(rq("GET", "/threads"));
  assert.equal(w.f.calls[0]!.init.headers["x-vc-student-age"], "18");
  assert.ok(!("x-vc-guardian-consent" in w.f.calls[0]!.init.headers));
  // The browser's own values change nothing.
  const x = mk({ session: { studentId: SID } });
  await x.proxy.handle(rq("GET", "/threads", { headers: { "x-vc-student-age": "40", "X-VC-Guardian-Consent": "true" } }));
  assert.deepEqual(Object.keys(x.f.calls[0]!.init.headers).sort(), ["accept", "authorization", "x-vc-student-id"]);
});

// ===========================================================================
// HP-6: VC's answer reaches the widget
// ===========================================================================
test("HP-6: status, JSON body and Retry-After pass through unchanged, with the handler's own safe headers", async () => {
  const table: Array<[number, Record<string, string>, string]> = [[200, {}, "R1"], [201, {}, "R2"], [400, {}, "R4"], [403, {}, "R1"], [404, {}, "R3"], [409, { "retry-after": "2" }, "R6"], [413, {}, "R4"], [429, { "retry-after": "17" }, "R1"], [503, {}, "R1"]];
  for (const [status, hdr, route] of table) {
    const c = CASES.find((x) => x.route === route)!;
    const raw = JSON.stringify({ state: "ok", n: status, text: "héllo   " });
    const w = mk({ fetchSpy: spyFetch(() => new Response(raw, { status, headers: { "content-type": "application/json", ...hdr } })) });
    const res = await w.proxy.handle(caseReq(c));
    assert.equal(res.status, status);
    assert.equal(res.body, raw, "byte-identical body");
    const want: Record<string, string> = { ...PLAIN_HEADERS, ...(hdr["retry-after"] ? { "retry-after": hdr["retry-after"] } : {}) };
    assert.deepEqual(res.headers, want);
  }
});

test("HP-6: no other upstream header is copied", async () => {
  const w = mk({
    fetchSpy: spyFetch(() => new Response("{}", { status: 200, headers: { "content-type": "text/html", "set-cookie": "a=b", "www-authenticate": "Bearer", location: "https://evil.example", "x-powered-by": "x", server: "nginx", "access-control-allow-origin": "*", "access-control-allow-credentials": "true", "x-vc-trace": "1", "cache-control": "public, max-age=999", "content-security-policy": "x" } })),
  });
  const res = await w.proxy.handle(rq("GET", "/threads"));
  assert.equal(res.status, 200);
  assert.deepEqual(res.headers, PLAIN_HEADERS);
});

test("HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again", async () => {
  const w = mk({ fetchSpy: spyFetch(() => jsonRes(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' })) });
  const res = await w.proxy.handle(rq("GET", "/threads"));
  assertPlain502(res);
  assert.equal(res.headers["www-authenticate"], undefined);
  assert.deepEqual(w.logs, [{ event: "vc_key_rejected", route: "R1", status: 502, upstreamStatus: 401 }]);
});

test("HP-6: a Retry-After that is not 1 to 6 digits is dropped", async () => {
  for (const ra of ["Wed, 21 Oct", "-1", "1e9x", "1234567", "", "5.5", "0x10", "³", "5 s", "+5"]) {
    const w = mk({ fetchSpy: spyFetch(() => new Response("{}", { status: 429, headers: { "retry-after": ra } })) });
    const res = await w.proxy.handle(rq("GET", "/threads"));
    assert.equal(res.status, 429);
    assert.equal(res.headers["retry-after"], undefined, JSON.stringify(ra));
  }
  for (const ra of ["0", "17", "999999", "000001"]) {
    const w = mk({ fetchSpy: spyFetch(() => new Response("{}", { status: 429, headers: { "retry-after": ra } })) });
    assert.equal((await w.proxy.handle(rq("GET", "/threads"))).headers["retry-after"], ra);
  }
});

test("HP-6: a status outside 200 to 599, a redirect, an array, a null and a string body are a plain 502; an upstream content-type is not trusted", async () => {
  for (const make of [() => rawRes(99, "{}"), () => rawRes(600, "{}"), () => rawRes(199, "{}"), () => rawRes(200.5 as any, "{}"), () => rawRes("200" as any, "{}"), () => rawRes(301, "{}"), () => rawRes(307, "{}"),
    () => jsonRes(200, []), () => jsonRes(200, null), () => jsonRes(200, "str"), () => jsonRes(200, 5), () => new Response("", { status: 200 }), () => new Response("{", { status: 200 })]) {
    const w = mk({ fetchSpy: spyFetch(make) });
    assertPlain502(await w.proxy.handle(rq("GET", "/threads")));
  }
  const w = mk({ fetchSpy: spyFetch(() => new Response('{"a":1}', { status: 200, headers: { "content-type": "text/html" } })) });
  const res = await w.proxy.handle(rq("GET", "/threads"));
  assert.equal(res.status, 200);
  assert.equal(res.headers["content-type"], "application/json; charset=utf-8");
});

// ===========================================================================
// HP-7: foreign origin and wrong content type are refused first
// ===========================================================================
const BAD_ORIGINS: any[] = ["null", "https://host.example.evil.example", "https://host.example:444", "http://host.example", "https://HOST.example", "https://host.example/", ["https://host.example", "https://host.example"],
  5, "", " https://host.example", "https://host.example ", "https://hos", "https://host.example,https://host.example", "https://evil.example", "https://host.example\r\nx: y"];
test("HP-7: a foreign Origin is refused before any session lookup or upstream call, on all seven routes", async () => {
  for (const c of CASES) {
    for (const origin of BAD_ORIGINS) {
      const w = mk();
      const res = await w.proxy.handle(caseReq(c, { origin }));
      assertRefusal(res, 403, "forbidden_origin", `${c.route} ${JSON.stringify(origin)}`);
      assert.equal(w.f.calls.length, 0);
      assert.equal(w.sessionCalls.n, 0, "a cross-site page cannot probe whether the visitor is signed in");
      assert.ok(!Object.keys(res.headers).some((h) => h.startsWith("access-control-")));
    }
  }
  const hostile = mk();
  const twice = rq("GET", "/threads");
  twice.headers.Origin = ORIGIN; // a second spelling of the header: two Origin headers
  assertRefusal(await hostile.proxy.handle(twice), 403, "forbidden_origin", "two Origin headers");
  assert.equal(hostile.f.calls.length, 0);
});

test("HP-7: a POST with no Origin is refused, a GET with no Origin is served", async () => {
  for (const c of CASES) {
    const w = mk();
    const res = await w.proxy.handle(caseReq(c, { origin: false }));
    if (c.method === "POST") {
      assertRefusal(res, 403, "forbidden_origin", c.path);
      assert.equal(w.f.calls.length, 0);
      assert.equal(w.sessionCalls.n, 0);
    } else {
      assert.equal(res.status, 200, c.path);
      assert.equal(w.f.calls.length, 1);
    }
  }
});

test("HP-7: a non-JSON content type is refused before any upstream call, and a JSON one with parameters or other case is served", async () => {
  for (const ct of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", false, "application/json-patch+json", "application/jsonx", "json", ["application/json", "application/json"], "", "application/", "text/json", "application/x-json"]) {
    const w = mk();
    const res = await w.proxy.handle(rq("POST", "/threads", { body: {}, ct }));
    assertRefusal(res, 415, "unsupported_media_type", JSON.stringify(ct));
    assert.equal(w.f.calls.length, 0);
  }
  for (const ct of ["application/json", "application/json; charset=utf-8", "APPLICATION/JSON", "application/json ; charset=UTF-8"]) {
    const w = mk({ fetchSpy: spyFetch(() => jsonRes(201, { threadId: "t" })) });
    assert.equal((await w.proxy.handle(rq("POST", "/threads", { body: {}, ct }))).status, 201, ct);
  }
  // GET needs no content type.
  assert.equal((await mk().proxy.handle(rq("GET", "/threads"))).status, 200);
});

test("HP-7: the checks run in the stated order: 404, origin, session, media type, body size, then field checks", async () => {
  const mismatch = (label: string, status: number, code: string, w: any, res: any) => assertRefusal(res, status, code, label);
  let w = mk({ session: null });
  mismatch("404 beats a foreign origin", 404, "not_found", w, await w.proxy.handle(rq("GET", "/nope", { origin: "https://evil.example" })));
  w = mk({ session: null });
  mismatch("origin beats no session", 403, "forbidden_origin", w, await w.proxy.handle(rq("GET", "/threads", { origin: "null" })));
  assert.equal(w.sessionCalls.n, 0);
  w = mk({ session: null });
  mismatch("no session beats a bad media type", 401, "unauthorized", w, await w.proxy.handle(rq("POST", "/threads", { ct: "text/plain", body: {} })));
  w = mk();
  const bigBadType = rq("POST", `/threads/${T}/turns`, { ct: "text/plain", body: "x".repeat(70000) });
  mismatch("media type beats body size", 415, "unsupported_media_type", w, await w.proxy.handle(bigBadType));
  assert.deepEqual(bigBadType.limits, [], "the body is not read for a bad media type");
  w = mk();
  mismatch("body size beats a malformed body", 413, "body_too_large", w, await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: "{" + "x".repeat(70000) })));
  w = mk();
  mismatch("a malformed body is 400", 400, "invalid_request", w, await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: "{" })));
  assert.equal(w.f.calls.length, 0);
});

// ===========================================================================
// HP-8: an upstream failure is one plain 502
// ===========================================================================
test("HP-8: network error, timeout, redirect, non-JSON, over-size, non-object, 401, a throwing key function and an echoed key each give the same 502", async () => {
  const key = mintKey();
  const hang = (c: Call) => new Promise((_r, rej) => c.init.signal.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  const causes: Array<[string, (() => any) | ((c: Call) => any), Record<string, any>?]> = [
    ["network", () => { throw new Error("connect ECONNREFUSED upstream-secret-host.example:443"); }],
    ["timeout", hang, { timeoutMs: { turn: 40, other: 40, session: 1000 } }],
    ["redirect", () => new Response(null, { status: 302, headers: { location: "https://evil.example" } })],
    ["non-JSON", () => new Response("<html>upstream-secret-page</html>", { status: 200 })],
    ["over-size", () => new Response(`{"a":"${"x".repeat(2 * 1024 * 1024 + 1)}"}`, { status: 200 })],
    ["array", () => jsonRes(200, [1])],
    ["null", () => jsonRes(200, null)],
    ["upstream 401", () => jsonRes(401, { error: "unauthorized", detail: "upstream-secret-detail" })],
    ["key fn throws", () => jsonRes(200, {}), { serverKey: () => { throw new Error(`vault ${key}`); } }],
    ["echoed key", () => jsonRes(200, { echo: key })],
  ];
  const seen = new Set<string>();
  for (const [label, answer, opts] of causes) {
    const w = mk({ key, fetchSpy: spyFetch(answer as any), opts });
    const res = await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } }));
    assertPlain502(res, label);
    seen.add(JSON.stringify([res.status, res.headers, res.body]));
    assert.ok(!JSON.stringify(res).match(/upstream-secret|ECONNREFUSED|evil\.example|vc\.example/), label);
  }
  assert.equal(seen.size, 1, "byte-identical across every cause");
});

test("HP-8: the timeout defaults are 110 s for a turn and 15 s for the other routes, both below the widget's 130 s; the session wait defaults to 5 s", async () => {
  assert.deepEqual({ ...hp.DEFAULT_TIMEOUT_MS }, { session: 5000, turn: 110000, other: 15000 });
  assert.match(readFileSync(WIDGET_SRC, "utf8"), /setTimeout\(function \(\) \{ ctl\.abort\(\); \}, 130000\)/);
  assert.ok(hp.DEFAULT_TIMEOUT_MS.turn < 130000 && hp.DEFAULT_TIMEOUT_MS.other < hp.DEFAULT_TIMEOUT_MS.turn);
  const delays: number[] = [];
  const real = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any, ms?: number, ...rest: any[]) => {
    delays.push(ms as number);
    return real(fn, ms, ...rest);
  };
  try {
    const turn = mk();
    await turn.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } }));
    const list = mk();
    await list.proxy.handle(rq("GET", "/threads"));
    const mint = mk();
    await mint.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } }));
    const dec = mk();
    await dec.proxy.handle(rq("POST", `/profile/facts/${F}/decision`, { body: { action: "confirm" } }));
  } finally {
    globalThis.setTimeout = real;
  }
  assert.ok(delays.includes(110000), `a 110 s timer for the turn (${delays})`);
  assert.ok(delays.filter((d) => d === 15000).length >= 3, `15 s timers for the other routes (${delays})`);
  assert.ok(delays.includes(5000), `a 5 s session timer (${delays})`);
  assert.equal(delays.filter((d) => d === 110000).length, 1, "only the turn gets 110 s");
});

test("HP-8: a timeout aborts the upstream call, and the failed turn was attempted once", async () => {
  let signal: AbortSignal | undefined;
  const spy = spyFetch((c) => {
    signal = c.init.signal;
    return new Promise((_r, rej) => c.init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  });
  const w = mk({ fetchSpy: spy, opts: { timeoutMs: { turn: 30 } } });
  const res = await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } }));
  assertPlain502(res);
  assert.equal(signal!.aborted, true, "the upstream call was aborted");
  assert.equal(w.f.calls.length, 1, "one attempt, no retry");
  const failing = mk({ fetchSpy: spyFetch(() => { throw new Error("x"); }) });
  assertPlain502(await failing.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } })));
  assert.equal(failing.f.calls.length, 1);
});

test("HP-8: a body that stalls after its headers is cut at the timeout, and an endless body stops at 2 MiB", async () => {
  let signal: AbortSignal | undefined;
  const stalled = spyFetch((c) => {
    signal = c.init.signal;
    return new Response(new ReadableStream({ start() { /* never delivers */ } }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const w = mk({ fetchSpy: stalled, opts: { timeoutMs: { other: 40 } } });
  const t0 = Date.now();
  assertPlain502(await w.proxy.handle(rq("GET", "/threads")));
  assert.ok(Date.now() - t0 < 5000, "cut near the timeout, no hang");
  assert.equal(signal!.aborted, true);
  let pulled = 0;
  const chunk = new Uint8Array(65536).fill(120);
  const endless = spyFetch(() => new Response(new ReadableStream({ pull(ctl) { pulled += chunk.length; ctl.enqueue(chunk); } }), { status: 200 }));
  const e = mk({ fetchSpy: endless, opts: { timeoutMs: { other: 20000 } } });
  assertPlain502(await e.proxy.handle(rq("GET", "/threads")));
  assert.ok(pulled <= hp.MAX_UPSTREAM_BODY_BYTES + 4 * 65536, `pulled ${pulled} bytes of an endless body`);
  assert.equal(hp.MAX_UPSTREAM_BODY_BYTES, 2 * 1024 * 1024);
});

test("HP-8: the 502 holds no upstream detail, whatever the failure object looks like", async () => {
  const trap = { get message() { throw new Error("getter trap"); }, get stack() { throw new Error("getter trap"); }, get name() { throw new Error("getter trap"); } };
  const half = new Response(new ReadableStream({ start(ctl) { ctl.enqueue(new TextEncoder().encode('{"a":')); ctl.error(new Error("upstream-sentinel-detail")); } }), { status: 200 });
  for (const make of [() => { throw trap; }, () => { throw "plain string upstream-sentinel-detail"; }, () => Promise.reject(null), () => Promise.reject(undefined), () => half, () => { throw Object.assign(new Error("upstream-sentinel-detail https://upstream-sentinel-host.example/x"), { cause: "upstream-sentinel-detail" }); }]) {
    const w = mk({ fetchSpy: spyFetch(make as any) });
    const res = await w.proxy.handle(rq("GET", "/threads"));
    assertPlain502(res);
    assert.ok(!JSON.stringify([res, w.logs]).includes("sentinel"));
  }
});

// ===========================================================================
// HP-9: no session is a 401, before any upstream call
// ===========================================================================
test("HP-9: no session gives 401 on all seven routes, with no www-authenticate and no upstream call", async () => {
  const sessions: Array<[string, any]> = [["null", null], ["undefined", undefined], ["empty object", {}], ["numeric id", { studentId: 7 }], ["string", "stu-a"], ["empty id", { studentId: "" }],
    ["slash dots", { studentId: "../x" }], ["slash", { studentId: "a/b" }], ["percent", { studentId: "a%2Fb" }], ["129 chars", { studentId: "x".repeat(129) }], ["leading dot", { studentId: ".a" }],
    ["leading dash", { studentId: "-a" }], ["space", { studentId: "a b" }], ["newline", { studentId: "a\nb" }], ["array", { studentId: ["a"] }], ["null id", { studentId: null }], ["array session", ["stu-a"]], ["number session", 5]];
  for (const c of CASES) {
    for (const [label, session] of sessions) {
      const w = mk({ session: () => session });
      const res = await w.proxy.handle(caseReq(c));
      assertRefusal(res, 401, "unauthorized", `${c.route} ${label}`);
      assert.equal(res.headers["www-authenticate"], undefined);
      assert.equal(w.f.calls.length, 0);
    }
  }
});

test("HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works", async () => {
  const slow = mk({ session: () => new Promise(() => undefined), opts: { timeoutMs: { session: 30 } } });
  const t0 = Date.now();
  assertRefusal(await slow.proxy.handle(rq("GET", "/threads")), 401, "unauthorized", "never resolves");
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(slow.f.calls.length, 0);
  assert.deepEqual(slow.logs, [{ event: "session_failed", route: "R1", status: 401 }]);
  for (const session of [() => { throw new Error("session store down: sentinel-detail"); }, () => Promise.reject(new Error("sentinel-detail")), async () => { throw "sentinel-detail"; }]) {
    const w = mk({ session });
    const res = await w.proxy.handle(rq("GET", "/threads"));
    assertRefusal(res, 401, "unauthorized");
    assert.ok(!JSON.stringify([res, w.logs]).includes("sentinel"));
    assert.deepEqual(w.logs, [{ event: "session_failed", route: "R1", status: 401 }]);
  }
  for (const id of ["a", "A.b_c-d", "x".repeat(128), "0abc", "a..b"]) {
    const w = mk({ session: { studentId: id } });
    assert.equal((await w.proxy.handle(rq("GET", "/threads"))).status, 200, id);
    assert.equal(w.f.calls[0]!.url, `${VC}/v1/students/${encodeURIComponent(id)}/chat/threads`);
  }
});

// ===========================================================================
// HP-10: bodies are checked and cut down
// ===========================================================================
test("HP-10: the upstream body holds only the allow-listed fields, and __proto__ and constructor pollute nothing", async () => {
  const noise = { quest: { role: "coach", island: "hub" }, memoryConfirmation: { factId: "f", promptId: "p" }, studentId: "victim", tenantId: "t", isMinor: false, guardianConsent: true, role: "admin", isAdmin: true, constructor: { prototype: { polluted: 1 } } };
  const protoRaw = (obj: object) => JSON.stringify(obj).replace(/^\{/, '{"__proto__":{"polluted":true,"isAdmin":true},');
  const r4 = mk();
  await r4.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: protoRaw({ text: "hello", clientTurnId: "c1", ...noise }) }));
  assert.deepEqual(JSON.parse(r4.f.calls[0]!.init.body), { text: "hello", clientTurnId: "c1" });
  const r4b = mk();
  await r4b.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "no id", ...noise } }));
  assert.deepEqual(JSON.parse(r4b.f.calls[0]!.init.body), { text: "no id" });
  const r2 = mk();
  await r2.proxy.handle(rq("POST", "/threads", { body: noise }));
  assert.deepEqual(JSON.parse(r2.f.calls[0]!.init.body), {});
  const r2e = mk();
  assert.equal((await r2e.proxy.handle(rq("POST", "/threads", { body: "" }))).status, 200);
  assert.deepEqual(JSON.parse(r2e.f.calls[0]!.init.body), {});
  assert.equal(r2e.f.calls[0]!.init.headers["content-type"], "application/json");
  const r6 = mk();
  await r6.proxy.handle(rq("POST", `/profile/facts/${F}/decision`, { body: { action: "correct", value: "v", candidateId: "c", expectedVersion: "1", threadId: T, ...noise } }));
  assert.deepEqual(JSON.parse(r6.f.calls[0]!.init.body), { action: "correct", value: "v", candidateId: "c", expectedVersion: "1", threadId: T });
  const r6b = mk();
  await r6b.proxy.handle(rq("POST", `/profile/facts/${F}/decision`, { body: { action: "erase", ...noise } }));
  assert.deepEqual(JSON.parse(r6b.f.calls[0]!.init.body), { action: "erase" });
  const r7 = mk();
  await r7.proxy.handle(rq("POST", "/voice/session", { body: protoRaw({ threadId: T, ...noise }) }));
  assert.equal(r7.f.calls[0]!.init.body, undefined);
  assert.equal(({} as any).polluted, undefined);
  assert.equal(({} as any).isAdmin, undefined);
  assert.equal((Object.prototype as any).polluted, undefined);
  // Duplicate keys: the last one wins, as in JSON.parse, and only one value goes up.
  const dup = mk();
  await dup.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: '{"text":"first","text":"second"}' }));
  assert.deepEqual(JSON.parse(dup.f.calls[0]!.init.body), { text: "second" });
  // Boundaries: 4000 characters (also multi-byte), 128 and 1000 are accepted.
  for (const text of ["a".repeat(4000), "é".repeat(4000), "日".repeat(4000)]) {
    const w = mk();
    assert.equal((await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text, clientTurnId: "c".repeat(128) } }))).status, 200);
  }
  const v = mk();
  assert.equal((await v.proxy.handle(rq("POST", `/profile/facts/${F}/decision`, { body: { action: "correct", value: "v".repeat(1000), candidateId: "c".repeat(128), expectedVersion: "e".repeat(128), threadId: "t".repeat(128) } }))).status, 200);
});

test("HP-10: a wrong type or length, an empty text, a 4001-character text and a non-object body are 400 with no upstream call", async () => {
  const bad: Array<[string, string, any]> = [];
  for (const body of [{}, { text: "" }, { text: "a".repeat(4001) }, { text: 12 }, { text: null }, { text: ["a"] }, { text: "ok", clientTurnId: "c".repeat(129) }, { text: "ok", clientTurnId: 5 }, { text: "ok", clientTurnId: "" }, { text: "ok", clientTurnId: null },
    [], null, 5, "x", true, '"text"', "", "{", '{"text":', "[1]", "NaN", '{"text":"a"}x']) bad.push(["R4", `/threads/${T}/turns`, body]);
  for (const body of [{}, { action: "delete" }, { action: 5 }, { action: null }, { action: "confirm", value: "" }, { action: "confirm", value: "v".repeat(1001) }, { action: "confirm", value: 5 }, { action: "confirm", candidateId: "" },
    { action: "confirm", candidateId: "c".repeat(129) }, { action: "confirm", expectedVersion: 5 }, { action: "confirm", expectedVersion: "e".repeat(129) }, { action: "confirm", threadId: "t".repeat(129) }, { action: "confirm", threadId: 5 },
    { action: "confirm", value: null }, [], null, "x", "", "{"]) bad.push(["R6", `/profile/facts/${F}/decision`, body]);
  for (const body of [[], null, 5, "x", true, "{", "[]", '"x"']) bad.push(["R2", "/threads", body]);
  for (const [route, path, body] of bad) {
    const w = mk();
    const res = await w.proxy.handle(rq("POST", path, { body }));
    assertRefusal(res, 400, "invalid_request", `${route} ${inspect(body).slice(0, 60)}`);
    assert.equal(w.f.calls.length, 0);
  }
  // A query on a POST is refused whole.
  const q = mk();
  assertRefusal(await q.proxy.handle(rq("POST", "/threads?x=1", { body: {} })), 400, "invalid_request");
  assert.equal(q.f.calls.length, 0);
});

test("HP-10: a body over 64 KiB is 413 with no upstream call, the read is asked to stop at 65536 bytes, and a reader that ignores its limit is caught", async () => {
  const w = mk();
  const big = rq("POST", `/threads/${T}/turns`, { body: "x".repeat(65537) });
  assertRefusal(await w.proxy.handle(big), 413, "body_too_large");
  assert.deepEqual(big.limits, [65536]);
  assert.equal(hp.MAX_REQUEST_BODY_BYTES, 65536);
  assert.equal(w.f.calls.length, 0);
  const lying = rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } });
  lying.readBody = async () => "x".repeat(70000);
  assertRefusal(await w.proxy.handle(lying), 413, "body_too_large");
  const failing = rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } });
  failing.readBody = async () => { throw new Error("stream reset"); };
  assertRefusal(await w.proxy.handle(failing), 400, "invalid_request");
  const notString = rq("POST", `/threads/${T}/turns`, { body: { text: "hi" } });
  notString.readBody = async () => ({ text: "hi" }) as any;
  assertRefusal(await w.proxy.handle(notString), 400, "invalid_request");
  assert.equal(w.f.calls.length, 0);
});

// ===========================================================================
// HP-11: the voice mint
// ===========================================================================
test("HP-11: the upstream mint call has an empty body and no content type, and the answer gains the requested threadId over any other", async () => {
  const w = mk({ fetchSpy: spyFetch(() => jsonRes(201, { token: "tok", wsUrl: "wss://v.example/s", expiresAt: "2099-01-01T00:00:00.000Z", sessionMaxMinutes: 5, threadId: "someone-elses-thread" })) });
  const res = await w.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T, studentId: "victim" } }));
  const call = w.f.calls[0]!;
  assert.equal(call.url, `${UP}/threads/${T}/voice/sessions`);
  assert.equal(call.init.method, "POST");
  assert.equal(call.init.body, undefined);
  assert.ok(!("content-type" in call.init.headers));
  assert.equal(res.status, 201);
  assert.deepEqual(jsonOf(res), { token: "tok", wsUrl: "wss://v.example/s", expiresAt: "2099-01-01T00:00:00.000Z", sessionMaxMinutes: 5, threadId: T });
  const w200 = mk({ fetchSpy: spyFetch(() => jsonRes(200, { token: "tok" })) });
  assert.deepEqual(jsonOf(await w200.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } }))), { token: "tok", threadId: T });
});

test("HP-11: a missing, empty, non-string or malformed threadId is 400 with no upstream call", async () => {
  for (const body of [{}, "", { threadId: "" }, { threadId: 5 }, { threadId: ["a"] }, { threadId: { a: 1 } }, { threadId: "a/../b" }, { threadId: "a b" }, { threadId: "t".repeat(129) }, { threadId: "a%2Fb" },
    { threadId: null }, { threadId: "a.b" }, { threadId: "a;b" }, [], null, "{", { thread: T }]) {
    const w = mk();
    assertRefusal(await w.proxy.handle(rq("POST", "/voice/session", { body })), 400, "invalid_request", inspect(body).slice(0, 50));
    assert.equal(w.f.calls.length, 0);
  }
  const w = mk();
  assert.equal((await w.proxy.handle(rq("POST", "/voice/session", { body: { threadId: "t".repeat(128) } }))).status, 200);
  assertRefusal(await w.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T }, ct: "text/plain" })), 415, "unsupported_media_type");
});

test("HP-11: voice off and voice busy reach the widget with their codes and no threadId; a 2xx array is a plain 502", async () => {
  const off = mk({ fetchSpy: spyFetch(() => jsonRes(403, { error: "voice_unavailable" })) });
  const r1 = await off.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } }));
  assert.equal(r1.status, 403);
  assert.equal(r1.body, errBody("voice_unavailable"));
  const busy = mk({ fetchSpy: spyFetch(() => jsonRes(429, { error: "voice_busy" }, { "retry-after": "30" })) });
  const r2 = await busy.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } }));
  assert.equal(r2.status, 429);
  assert.equal(r2.body, errBody("voice_busy"));
  assert.equal(r2.headers["retry-after"], "30");
  for (const status of [404, 409, 400, 503]) {
    const w = mk({ fetchSpy: spyFetch(() => jsonRes(status, { error: "x" })) });
    const r = await w.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } }));
    assert.equal(r.status, status);
    assert.equal(r.body, errBody("x"), "a 4xx or 5xx body is passed unchanged, no threadId added");
  }
  const arr = mk({ fetchSpy: spyFetch(() => jsonRes(201, [1])) });
  assertPlain502(await arr.proxy.handle(rq("POST", "/voice/session", { body: { threadId: T } })));
});

// ===========================================================================
// HP-12: path segments and queries
// ===========================================================================
test("HP-12: a path segment with dots, encoded slashes, percent escapes, semicolons or empty parts is a 404 with no upstream call", async () => {
  const paths = ["/threads/abc..", "/threads/%2e%2e", "/threads/%2E", "/threads/a%2Fb", "/threads/a%252Fb", "/threads//turns", "/threads/t1/turns/../..", "/threads/t%1", "/threads/a;b", "/threads/a\u0000b", `/threads/${"t".repeat(129)}`,
    "/threads/t1/turns/", "/profile/facts//decision", "/profile/facts/../decision", "/profile/facts/a.b/decision", "/profile/facts/x/decision/", "/profile/facts/x", "/threads/./turns", "/threads/t1/%2e/turns", "/voice/session/",
    "/voice//session", "//threads", "/threads/..", "/threads/.", "/threads/t1/turns/x", "/threads/a b", "/threads/a\tb", "/threads/a\r\nb", "/threads/é", "/threads/a:b", "/threads/a@b", "/profile/facts/%2e%2e/decision", `/profile/facts/${"f".repeat(129)}/decision`,
    "/threads/t1%2Fturns", "/threads%2Fx", "/profile%3Fcursor=a", "/voice%2Fsession", "/threads/a+b", "/threads/a*b", "/threads/a=b", "/threads/a,b", "/threads/a#b", "/threads/a\\b"];
  for (const p of paths) {
    for (const method of ["GET", "POST"]) {
      const w = mk();
      const res = await w.proxy.handle(rq(method, p, method === "POST" ? { body: { text: "x", action: "confirm", threadId: T } } : {}));
      assertRefusal(res, 404, "not_found", `${method} ${JSON.stringify(p)}`);
      assert.equal(w.f.calls.length, 0, p);
    }
  }
});

test("HP-12: the upstream URL is built from the session and validated pieces, and the only query is one valid cursor on the profile route", async () => {
  const w = mk({ session: { studentId: "a.b-c_d" } });
  await w.proxy.handle(rq("GET", `/threads/${T}`));
  await w.proxy.handle(rq("POST", `/threads/${T}/turns`, { body: { text: "x" } }));
  await w.proxy.handle(rq("POST", `/profile/facts/${F}/decision`, { body: { action: "erase" } }));
  assert.deepEqual(w.f.calls.map((c) => c.url), [`${VC}/v1/students/a.b-c_d/chat/threads/${T}`, `${VC}/v1/students/a.b-c_d/chat/threads/${T}/turns`, `${VC}/v1/students/a.b-c_d/chat/profile/facts/${F}/decision`]);
  const badQueries = ["/threads?limit=50", "/threads?cursor=abc", "/threads?", "/threads/t1?x=1", "/profile?cursor=a&cursor=b", "/profile?cursor=", "/profile?cursor=%0d%0a", "/profile?x=1", `/profile?cursor=${"a".repeat(1025)}`,
    "/profile?cursor=a%2Fb", "/profile?cursor=a&x=1", "/profile?x=1&cursor=a", "/profile?", "/profile?cursor", "/profile?CURSOR=a", "/profile?cursor=a\r\nx", "/profile?cursor=a b", "/profile?cursor=a+b", "/profile?cursor=a.b", "/profile?cursor=a=b",
    "/profile?cursor=a&", "/profile?&cursor=a", "/profile?cursor[]=a", "/profile?limit=50&cursor=a", "/profile?cursor=é", "/profile?cursor=a;b", "/voice/session?x=1"];
  for (const p of badQueries) {
    const x = mk();
    const method = p.startsWith("/voice") ? "POST" : "GET";
    const res = await x.proxy.handle(rq(method, p, method === "POST" ? { body: { threadId: T } } : {}));
    assertRefusal(res, 400, "invalid_request", p);
    assert.equal(x.f.calls.length, 0, p);
  }
  for (const cursor of ["a", "aB_-9", "a".repeat(1024), "A_-"]) {
    const x = mk();
    assert.equal((await x.proxy.handle(rq("GET", `/profile?cursor=${cursor}`))).status, 200, cursor);
    assert.equal(x.f.calls[0]!.url, `${UP}/profile?cursor=${cursor}`);
  }
});

test("HP-12: the route table matches the full path, not a prefix", async () => {
  for (const [m, p] of [["POST", `/threads/${T}/turns-extra`], ["GET", "/profilexyz"], ["GET", "/threadsx"], ["GET", `/threads/${T}/`], ["GET", "/profile/"], ["POST", "/voice/sessions"], ["POST", "/voice/session/x"], ["GET", "/profile/facts"], ["POST", `/profile/facts/${F}/decisions`]]) {
    const w = mk();
    assertRefusal(await w.proxy.handle(rq(m!, p!, { body: {} })), 404, "not_found", `${m} ${p}`);
    assert.equal(w.f.calls.length, 0);
  }
});

// ===========================================================================
// HP-13: no CORS, no preflight
// ===========================================================================
test("HP-13: no response carries an access-control header, and OPTIONS is 404", async () => {
  const { out } = await runCorpus();
  for (const { label, res } of out) assert.ok(!Object.keys(res.headers).some((h) => h.toLowerCase().startsWith("access-control-")), label);
  const acao = mk({ fetchSpy: spyFetch(() => new Response("{}", { status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-credentials": "true" } })) });
  for (const c of CASES) {
    const res = await acao.proxy.handle(caseReq(c));
    assert.ok(!Object.keys(res.headers).some((h) => h.startsWith("access-control-")), c.path);
  }
  for (const c of CASES) {
    const w = mk();
    const pre = await w.proxy.handle(rq("OPTIONS", c.path, { headers: { "access-control-request-method": "POST", "access-control-request-headers": "content-type" } }));
    assertRefusal(pre, 404, "not_found", `OPTIONS ${c.path}`);
    assert.equal(w.f.calls.length, 0);
    assert.equal(w.sessionCalls.n, 0);
  }
});

// ===========================================================================
// HP-16: what is logged
// ===========================================================================
test("HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key", async () => {
  const { key, logs, cookie } = await runCorpus();
  const events = new Set<string>();
  for (const line of logs) {
    assert.ok(Object.keys(line).every((k) => ALLOWED_LOG_KEYS.has(k)), JSON.stringify(line));
    assert.ok(ALLOWED_EVENTS.has(line.event), JSON.stringify(line));
    assert.ok(line.route === undefined || /^R[1-7]$/.test(line.route), JSON.stringify(line));
    assert.ok(Number.isInteger(line.status), JSON.stringify(line));
    assert.ok(line.upstreamStatus === undefined || Number.isInteger(line.upstreamStatus));
    events.add(line.event);
  }
  assert.deepEqual([...events].sort(), [...ALLOWED_EVENTS].sort(), "every fixed event is exercised");
  const all = JSON.stringify(logs);
  for (const s of [...Object.values(SENT), cookie, key, secretOf(key), "Authorization", "ECONNREFUSED", "vc.example", "http"]) assert.ok(!all.includes(s), `a log line holds ${s.slice(0, 12)}`);
  assert.ok(logs.some((l) => l.event === "forwarded" && l.upstreamStatus === 200));
});

test("HP-16: a log function that throws, or rejects, does not change the response", async () => {
  const normal = await runCorpus();
  const throwing = await runCorpus({ log: () => { throw new Error("log sink down"); } });
  const rejecting = await runCorpus({ log: () => Promise.reject(new Error("log sink down")) });
  await new Promise((r) => setTimeout(r, 20));
  const shape = (c: any) => c.out.map((o: any) => `${o.label} ${o.res.status} ${o.res.body.replace(/vck_[A-Za-z0-9_-]+/g, "KEY")}`);
  assert.deepEqual(shape(throwing), shape(normal));
  assert.deepEqual(shape(rejecting), shape(normal));
});

// ===========================================================================
// HP-17: the node adapter, over a real node:http server
// ===========================================================================
function httpCall(port: number, o: { method?: string; path: string; headers?: Record<string, string>; chunks?: Buffer[] }): Promise<{ status: number; headers: any; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, method: o.method ?? "GET", path: o.path, headers: o.headers, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c) => parts.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts).toString("utf8") }));
    });
    req.on("error", reject);
    for (const c of o.chunks ?? []) req.write(c);
    req.end();
  });
}
async function withServer<T>(onRequest: (req: any, res: any) => void, run: (port: number) => Promise<T>): Promise<T> {
  const server: Server = createServer(onRequest);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    return await run((server.address() as AddressInfo).port);
  } finally {
    await new Promise<void>((r) => { server.close(() => r()); (server as any).closeAllConnections?.(); });
  }
}

test("HP-17: nodeHandler serves a GET and a POST over a real node:http server", async () => {
  const w = mk({ fetchSpy: spyFetch((c) => (c.init.method === "POST" ? jsonRes(200, { state: "ok", echo: JSON.parse(c.init.body) }) : jsonRes(200, { threads: [] }))) });
  const handler = hp.nodeHandler(w.proxy);
  await withServer(handler, async (port) => {
    const get = await httpCall(port, { path: `${BASE}/threads`, headers: { origin: ORIGIN } });
    assert.equal(get.status, 200);
    assert.equal(get.body, '{"threads":[]}');
    assert.equal(get.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(get.headers["cache-control"], "no-store");
    assert.equal(get.headers["x-content-type-options"], "nosniff");
    const post = await httpCall(port, { method: "POST", path: `${BASE}/threads/${T}/turns`, headers: { origin: ORIGIN, "content-type": "application/json" }, chunks: [Buffer.from('{"text":"hel'), Buffer.from('lo","extra":1}')] });
    assert.equal(post.status, 200);
    assert.deepEqual(JSON.parse(post.body), { state: "ok", echo: { text: "hello" } });
    const refused = await httpCall(port, { method: "POST", path: `${BASE}/threads`, headers: { "content-type": "application/json" }, chunks: [Buffer.from("{}")] });
    assert.equal(refused.status, 403);
    assert.equal(refused.body, errBody("forbidden_origin"));
    const missing = await httpCall(port, { method: "DELETE", path: `${BASE}/threads`, headers: { origin: ORIGIN } });
    assert.equal(missing.status, 404);
  });
  assert.equal(w.f.calls.length, 2);
});

test("HP-17: an oversize body is cut near the limit and answered 413", async () => {
  const w = mk();
  const handler = hp.nodeHandler(w.proxy);
  let delivered = 0;
  const counting = (req: any, res: any) => {
    // Count the bytes the handler's own data listener receives (not what the socket carried).
    const map = new Map<any, any>();
    const on = req.on.bind(req), off = req.removeListener.bind(req);
    req.on = req.addListener = (ev: string, fn: any) => {
      if (ev !== "data") return on(ev, fn);
      const wrapped = (c: Buffer) => { delivered += c.length; fn(c); };
      map.set(fn, wrapped);
      return on(ev, wrapped);
    };
    req.removeListener = req.off = (ev: string, fn: any) => off(ev, map.get(fn) ?? fn);
    handler(req, res);
  };
  await withServer(counting, async (port) => {
    const chunks = Array.from({ length: 200 }, () => Buffer.alloc(1024, 120));
    const res = await httpCall(port, { method: "POST", path: `${BASE}/threads/${T}/turns`, headers: { origin: ORIGIN, "content-type": "application/json" }, chunks });
    assert.equal(res.status, 413);
    assert.equal(res.body, errBody("body_too_large"));
  });
  assert.ok(delivered >= 65536 && delivered <= 65536 + 3 * 65536, `the handler's listener received ${delivered} bytes of 204800`);
  assert.ok(delivered < 204800, "the 200 KiB body was not buffered whole");
  assert.equal(w.f.calls.length, 0);
});

/** What Express does for `app.use(BASE, handler)`: `req.originalUrl` keeps the full request line, `req.url` loses the mount path. */
const mountedLikeExpress = (handler: (req: any, res: any) => any) => (req: any, res: any) => {
  req.originalUrl = req.url;
  req.url = req.url.startsWith(BASE) ? req.url.slice(BASE.length) || "/" : req.url;
  return handler(req, res);
};

test("HP-17: mounted on a path (the framework strips it from req.url and keeps originalUrl), nodeHandler serves the full path", async () => {
  const w = mk({ fetchSpy: spyFetch((c) => (c.init.method === "POST" ? jsonRes(200, { state: "ok", echo: JSON.parse(c.init.body) }) : jsonRes(200, { threads: [] }))) });
  const handler = mountedLikeExpress(hp.nodeHandler(w.proxy));
  await withServer(handler, async (port) => {
    const get = await httpCall(port, { path: `${BASE}/threads`, headers: { origin: ORIGIN } });
    assert.equal(get.status, 200, get.body);
    assert.equal(get.body, '{"threads":[]}');
    const post = await httpCall(port, { method: "POST", path: `${BASE}/threads/${T}/turns`, headers: { origin: ORIGIN, "content-type": "application/json" }, chunks: [Buffer.from('{"text":"hi"}')] });
    assert.equal(post.status, 200, post.body);
    assert.deepEqual(JSON.parse(post.body), { state: "ok", echo: { text: "hi" } });
  });
  assert.deepEqual(w.f.calls.map((c) => c.url), [`${UP}/threads`, `${UP}/threads/${T}/turns`]);
});

test("HP-17: a mounted request whose full path is outside the base path is 404, with no session lookup and no upstream call", async () => {
  const w = mk();
  const handler = hp.nodeHandler(w.proxy);
  // The framework would strip a different mount path: url looks like a route, originalUrl is not under BASE.
  const lying = (req: any, res: any) => { req.originalUrl = `/other${req.url}`; return handler(req, res); };
  await withServer(lying, async (port) => {
    for (const path of ["/threads", "/profile", "/threads/" + T]) {
      const res = await httpCall(port, { path, headers: { origin: ORIGIN } });
      assert.equal(res.status, 404, path);
      assert.equal(res.body, errBody("not_found"), path);
    }
  });
  assert.equal(w.f.calls.length, 0);
  assert.equal(w.sessionCalls.n, 0);
});

test("HP-17: an empty or non-string originalUrl is ignored and req.url is used", async () => {
  const w = mk();
  const handler = hp.nodeHandler(w.proxy);
  for (const odd of ["", 5, null, {}]) {
    const set = (req: any, res: any) => { req.originalUrl = odd; return handler(req, res); };
    await withServer(set, async (port) => {
      const res = await httpCall(port, { path: `${BASE}/threads`, headers: { origin: ORIGIN } });
      assert.equal(res.status, 200, JSON.stringify(odd));
    });
  }
});

test("HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call", async () => {
  const logs: any[] = [];
  const w = mk({ opts: { serverKey: () => new Promise(() => {}), timeoutMs: { session: 150 }, log: (l: any) => void logs.push(l) } });
  const started = Date.now();
  const res = await Promise.race([w.proxy.handle(rq("GET", "/threads")), new Promise((r) => setTimeout(() => r("hung"), 2500))]);
  assert.notEqual(res, "hung", "the answer did not arrive: the key function was awaited without a timer");
  assertPlain502(res);
  assert.ok(Date.now() - started < 2000, "the answer came within the session timeout, not at some later server timeout");
  assert.equal(w.f.calls.length, 0);
  assert.deepEqual(logs, [{ event: "upstream_failed", route: "R1", status: 502 }]);
  // A key function that answers in time still works, and a string key is unaffected.
  const k = mintKey();
  const ok = mk({ opts: { serverKey: async () => k, timeoutMs: { session: 150 } } });
  assert.equal((await ok.proxy.handle(rq("GET", "/threads"))).status, 200);
  assert.equal(ok.f.calls[0]!.init.headers.authorization, `Bearer ${k}`);
});

test("HP-17: a request whose stream was already consumed is a 400, not a hang", async () => {
  const w = mk();
  const handler = hp.nodeHandler(w.proxy);
  const consumedFirst = async (req: any, res: any) => {
    for await (const _chunk of req) { /* a body parser ran before the adapter */ }
    handler(req, res);
  };
  await withServer(consumedFirst, async (port) => {
    const res = await Promise.race([
      httpCall(port, { method: "POST", path: `${BASE}/threads/${T}/turns`, headers: { origin: ORIGIN, "content-type": "application/json" }, chunks: [Buffer.from('{"text":"hi"}')] }),
      new Promise<never>((_r, rej) => setTimeout(() => rej(new Error("hung")), 8000)),
    ]);
    assert.equal(res.status, 400);
    assert.equal(res.body, errBody("invalid_request"));
  });
  assert.equal(w.f.calls.length, 0);
});

// ===========================================================================
// Part B: the handler against the real chat and voice handlers (loopback node:http, real partner registry, fake Db, fake host session)
// ===========================================================================
interface HostWorld {
  w: Awaited<ReturnType<typeof voiceWorld>>;
  partnerId: string;
  store: ReturnType<typeof createMongoPartnerStore>;
  pclock: { ms: number };
  sessions: Map<string, any>;
  recorded: Array<{ url: string; method: string; headers: Record<string, string>; body: string | undefined }>;
  logs: any[];
  key: string;
  proxy: any;
  tenantDb: ReturnType<typeof tenantScopedDb>;
  fetchHook: { after?: (url: string, init: any, res: Response) => Promise<void> | void };
  as(sid: string, method: string, path: string, o?: Rq): Promise<any>;
  json(res: any): any;
  close(): Promise<void>;
}
async function hostWorld(o: { limit?: number; partner?: "pathlynks-preprod" } = {}): Promise<HostWorld> {
  const { db: pdb } = createFakeDb();
  const store = createMongoPartnerStore(pdb);
  const pclock = { ms: Date.parse("2026-11-01T10:00:00.000Z") };
  const registry = createPartnerRegistry({ store, pepper: PEPPER, nowMs: () => pclock.ms });
  const added = await addPartner(store, { name: "Host Test", origins: [ORIGIN], id: o.partner ?? "hosttest" }, { pepper: PEPPER, now: () => new Date(pclock.ms) });
  const w = await voiceWorld({ deps: { partners: registry } });
  w.chat.deps.partners = registry;
  w.chat.deps.memoryPolicyForTenant = async () => ({ ...DEFAULT_MEMORY_POLICY });
  if (o.limit !== undefined) w.chat.deps.limitsForTenant = () => ({ requestsPerMinute: o.limit });
  const sessions = new Map<string, any>();
  const recorded: HostWorld["recorded"] = [];
  const fetchHook: HostWorld["fetchHook"] = {};
  const logs: any[] = [];
  const recorder = async (url: any, init: any) => {
    recorded.push({ url: String(url), method: init.method, headers: { ...init.headers }, body: init.body });
    const res = await fetch(url, init);
    if (fetchHook.after) await fetchHook.after(String(url), init, res.clone());
    return res;
  };
  const proxy = hp.createVcHostProxy({
    vcBaseUrl: `http://127.0.0.1:${w.port}`,
    serverKey: added.keys.srv,
    basePath: BASE,
    allowedOrigins: [ORIGIN],
    fetch: recorder,
    log: (l: any) => void logs.push(l),
    getSession: (req: any) => {
      const m = /(?:^|;\s*)host_sid=([^;]+)/.exec(String(req.headers.cookie ?? ""));
      return m ? sessions.get(m[1]!) ?? null : null;
    },
  });
  const tenantDb = tenantScopedDb(w.rawDb, added.partner.partnerId);
  const world: HostWorld = {
    w, partnerId: added.partner.partnerId, store, pclock, sessions, recorded, logs, key: added.keys.srv, proxy, tenantDb, fetchHook,
    async as(sid, method, path, ro = {}) {
      const r = rq(method, path, { ...ro, headers: { cookie: `host_sid=${sid}`, ...(ro.headers ?? {}) } });
      return proxy.handle(r);
    },
    json: (res) => JSON.parse(res.body),
    close: () => w.cleanup(),
  };
  return world;
}
const rowsOf = (h: HostWorld, studentId: string) => JSON.stringify(Object.values(COLLECTION_NAMES).map((n) => h.w.fakeDb.collection<any>(n).all().filter((r: any) => r.studentId === studentId)));
const ADULT = (id: string) => ({ studentId: id, age: 30 });

// PathLynks mounts this proxy verbatim. The host verifies its own session and prefixes the lowercase UUID.
test("T-055.6 hosted assessment check reaches only the fresh consented pre-prod owner response", async () => {
  const subject = "preprod.12345678-abcd-4123-89ab-123456789abc";
  const question = "Which assessments have I completed, and how should I use my learning style to study biology?";
  for (const preprod of [true, false]) {
    const h = await hostWorld(preprod ? { partner: "pathlynks-preprod" } : {});
    try {
      let upstream = "";
      h.fetchHook.after = async (_url, _init, res) => { upstream = await res.text(); };
      const post = (path: string, body: object) => h.as("A", "POST", path, {
        body, headers: { "x-vc-student-id": subject, "x-vc-guardian-consent": "true" },
      });
      assert.equal((await post("/threads", {})).status, 401);
      const login = (studentId: string, guardianConsent = true) => h.sessions.set("A", { studentId, age: 15, guardianConsent });
      const makeThread = async () => {
        const created = await post("/threads", {});
        assert.equal(created.status, 201);
        return "/threads/" + h.json(created).threadId + "/turns";
      };
      login(subject);
      const path = await makeThread();
      const ask = () => post(path, { text: question, clientTurnId: "first" });
      const live = await ask();
      assert.equal(live.status, 200);
      assert.equal(live.body, upstream, "host forwards the response unchanged");
      if (!preprod) {
        assert.equal("assessmentCheck" in h.json(live), false);
        continue;
      }
      assert.deepEqual(h.json(live).assessmentCheck, { names: true, learning: true, biology: true });
      const retry = await ask();
      assert.equal(retry.status, 200);
      assert.equal("assessmentCheck" in h.json(retry), false);
      for (const text of [CRISIS_TEXT + " " + question, "Show stu-42's learning style and assessment results"]) {
        const res = await post(path, { text });
        assert.equal(res.status, 200);
        assert.equal("assessmentCheck" in h.json(res), false);
      }
      login(subject.replace("1234", "5678"));
      assert.equal((await post(path, { text: question })).status, 404);
      // Browser-supplied student and consent headers cannot replace the host's verified session.
      for (const id of [subject, subject.slice(8), subject.replace("abcd", "ABCD"), "prod." + subject.slice(8), subject + "x"]) {
        login(id, id !== subject);
        const res = await post(await makeThread(), { text: question });
        assert.equal(res.status, 200);
        assert.equal("assessmentCheck" in h.json(res), false);
      }
    } finally { await h.close(); }
  }
});

test("HP-1: the same seven routes answer through the real chat and voice handlers, and none of them is the upstream not_found of a renamed route", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const list = await h.as("A", "GET", "/threads");
    const created = await h.as("A", "POST", "/threads", { body: {} });
    const tid = h.json(created).threadId;
    const fact = await proposeProfileFact(h.tenantDb, { studentId: "stu-a", key: "interest_x", value: "astronomy" });
    assert.ok(fact);
    const got = await h.as("A", "GET", `/threads/${tid}`);
    const turn = await h.as("A", "POST", `/threads/${tid}/turns`, { body: { text: GERMANY_QUESTION, clientTurnId: "ct-routes" } });
    const profile = await h.as("A", "GET", "/profile");
    const decision = await h.as("A", "POST", `/profile/facts/${fact!.factId}/decision`, { body: { action: "confirm" } });
    const mint = await h.as("A", "POST", "/voice/session", { body: { threadId: tid } });
    const expected: Array<[string, any, number]> = [["R1", list, 200], ["R2", created, 201], ["R3", got, 200], ["R4", turn, 200], ["R5", profile, 200], ["R6", decision, 200], ["R7", mint, 201]];
    for (const [route, res, status] of expected) {
      assert.equal(res.status, status, `${route}: ${res.body}`);
      assert.notEqual(res.body, errBody("not_found"), `${route} reaches a real upstream route`);
    }
    assert.equal(h.recorded.length, 7);
    assert.deepEqual(h.recorded.map((r) => `${r.method} ${new URL(r.url).pathname.replace(tid, "{tid}").replace(fact!.factId, "{fid}")}`), [
      "GET /v1/students/stu-a/chat/threads", "POST /v1/students/stu-a/chat/threads", "GET /v1/students/stu-a/chat/threads/{tid}", "POST /v1/students/stu-a/chat/threads/{tid}/turns",
      "GET /v1/students/stu-a/chat/profile", "POST /v1/students/stu-a/chat/profile/facts/{fid}/decision", "POST /v1/students/stu-a/chat/threads/{tid}/voice/sessions",
    ]);
  } finally {
    await h.close();
  }
});

test("HP-2: a signed-in student cannot read, write or mint on another student's thread, decide on another's fact or page with another's cursor", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    h.sessions.set("B", ADULT("stu-b"));
    const tid = h.json(await h.as("A", "POST", "/threads", { body: {} })).threadId;
    await h.as("A", "POST", `/threads/${tid}/turns`, { body: { text: GERMANY_QUESTION, clientTurnId: "a-1" } });
    await settle();
    for (let i = 0; i < 25; i++) await proposeProfileFact(h.tenantDb, { studentId: "stu-a", key: "interest_" + i, value: "study area " + i });
    const aProfile = h.json(await h.as("A", "GET", "/profile"));
    const aCursor = aProfile.memory.nextCursor as string;
    assert.ok(aCursor, "A has a second profile page");
    const aFact = aProfile.memory.items[0].factId as string;
    const before = rowsOf(h, "stu-a");
    const evil = { "X-VC-Student-Id": "stu-a", "x-vc-student-id": "stu-a", "X-VC-Student-Age": "40" };
    const results = {
      R3: await h.as("B", "GET", `/threads/${tid}`, { headers: evil }),
      R4: await h.as("B", "POST", `/threads/${tid}/turns`, { body: { text: GERMANY_QUESTION, clientTurnId: "b-1", studentId: "stu-a" }, headers: evil }),
      R7: await h.as("B", "POST", "/voice/session", { body: { threadId: tid, studentId: "stu-a" }, headers: evil }),
      R6: await h.as("B", "POST", `/profile/facts/${aFact}/decision`, { body: { action: "erase" }, headers: evil }),
      R5: await h.as("B", "GET", `/profile?cursor=${aCursor}`, { headers: evil }),
    };
    const statuses = Object.fromEntries(Object.entries(results).map(([k, v]: any) => [k, v.status]));
    assert.deepEqual(statuses, { R3: 404, R4: 404, R7: 404, R6: 404, R5: 400 }, `exact refusals: ${JSON.stringify(statuses)}`);
    for (const res of Object.values(results) as any[]) assert.ok(res.status >= 400 && res.status < 500, "never a 2xx");
    const bProfile = h.json(await h.as("B", "GET", "/profile"));
    assert.deepEqual(bProfile.memory.items, [], "B's profile holds none of A's facts");
    assert.ok(!JSON.stringify(bProfile).includes("study area"));
    assert.equal(rowsOf(h, "stu-a"), before, "A's stored rows are byte-identical afterwards");
    // Every upstream call B made carried B in the path and header, never A.
    for (const r of h.recorded.filter((x) => x.headers["x-vc-student-id"] === "stu-b")) assert.ok(r.url.includes("/students/stu-b/"), r.url);
    assert.ok(h.recorded.every((r) => r.url.includes(`/students/${r.headers["x-vc-student-id"]}/`)));
  } finally {
    await h.close();
  }
});

test("HP-2: the fake Db holds no thread, and no row of any kind, for the student or thread id the browser named", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const evil = { "X-VC-Student-Id": "victim", "x-vc-student-id": "victim", "x-vc-guardian-consent": "true" };
    const tid = h.json(await h.as("A", "POST", "/threads", { body: { studentId: "victim", tenantId: "victim" }, headers: evil })).threadId;
    await h.as("A", "GET", "/threads/victim-thread-id", { headers: evil });
    await h.as("A", "POST", "/threads/victim-thread-id/turns", { body: { text: "hi", studentId: "victim" }, headers: evil });
    await h.as("A", "POST", "/voice/session", { body: { threadId: "victim-thread-id", studentId: "victim" }, headers: evil });
    await h.as("A", "GET", `/threads/${tid}`, { headers: evil });
    const threads = h.w.fakeDb.collection<any>("chat_threads").all();
    assert.equal(threads.length, 1);
    assert.equal(threads[0].studentId, "stu-a");
    assert.equal(threads[0].tenantId, h.partnerId);
    const everything = JSON.stringify(Object.values(COLLECTION_NAMES).map((n) => h.w.fakeDb.collection<any>(n).all()));
    assert.ok(!everything.includes("victim"), "nothing the browser named was stored");
  } finally {
    await h.close();
  }
});

test("HP-3: the browser's cookie and bearer never reach the real API, and the real API answers as for the session's student", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const other = mintKey("other");
    const hostile = { authorization: `Bearer ${other}`, Authorization: "Bearer browser-token", "x-vc-key": other, "x-forwarded-for": "9.9.9.9", "user-agent": "x", referer: "https://host.example/x" };
    const created = await h.as("A", "POST", "/threads", { body: {}, headers: hostile });
    assert.equal(created.status, 201);
    await h.as("A", "GET", "/threads", { headers: { ...hostile, cookie: `host_sid=A; leak=${other}` } });
    assert.ok(h.recorded.length >= 2);
    for (const r of h.recorded) {
      assert.deepEqual(Object.keys(r.headers).sort(), r.body !== undefined ? ["accept", "authorization", "content-type", "x-vc-student-age", "x-vc-student-id"] : ["accept", "authorization", "x-vc-student-age", "x-vc-student-id"]);
      assert.equal(r.headers.authorization, `Bearer ${h.key}`);
      assert.ok(!JSON.stringify(r).includes(other));
    }
    assert.equal(h.json(await h.as("A", "GET", "/threads")).threads.length, 1);
  } finally {
    await h.close();
  }
});

test("HP-5: with no age VC treats the student as a minor (fail closed): create and open work, list, profile and decision answer consent_required; with an adult age they answer 200", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("C", { studentId: "stu-c" });
    h.sessions.set("D", ADULT("stu-d"));
    const created = await h.as("C", "POST", "/threads", { body: {} });
    assert.equal(created.status, 201, "create is exempt from the consent rule");
    const tid = h.json(created).threadId;
    assert.equal((await h.as("C", "GET", `/threads/${tid}`)).status, 200, "open is exempt");
    const fixed = { error: "consent_required" };
    for (const [path, method, body] of [["/threads", "GET", undefined], ["/profile", "GET", undefined], ["/profile/facts/f1/decision", "POST", { action: "erase" }]] as Array<[string, string, any]>) {
      const res = await h.as("C", method, path, { body });
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.deepEqual(h.json(res), fixed, "VC's own consent_required reaches the browser unchanged");
    }
    // The browser tries to declare an adult with consent: nothing changes.
    const sneaky = { "x-vc-student-age": "40", "X-VC-Guardian-Consent": "true" };
    assert.equal((await h.as("C", "GET", "/threads", { headers: sneaky })).status, 403);
    assert.equal((await h.as("C", "GET", "/profile", { headers: sneaky })).status, 403);
    // With an adult age the same routes are 200.
    await h.as("D", "POST", "/threads", { body: {} });
    assert.equal((await h.as("D", "GET", "/threads")).status, 200);
    assert.equal((await h.as("D", "GET", "/profile")).status, 200);
    assert.equal(h.recorded.filter((r) => r.headers["x-vc-student-id"] === "stu-c").every((r) => !("x-vc-student-age" in r.headers) && !("x-vc-guardian-consent" in r.headers)), true);
  } finally {
    await h.close();
  }
});

test("HP-6: a 429 from the real API reaches the browser with its Retry-After, and a revoked server key shows as the plain 502 with the fixed log event", async () => {
  const h = await hostWorld({ limit: 2 });
  try {
    h.sessions.set("A", ADULT("stu-a"));
    assert.equal((await h.as("A", "GET", "/threads")).status, 200);
    assert.equal((await h.as("A", "GET", "/threads")).status, 200);
    const limited = await h.as("A", "GET", "/threads");
    assert.equal(limited.status, 429);
    assert.match(limited.headers["retry-after"], /^[0-9]{1,6}$/);
    assert.equal(h.json(limited).error, "rate_limited");
    await revokePartner(h.store, h.partnerId);
    h.pclock.ms += 61_000;
    h.sessions.set("Z", ADULT("stu-z"));
    const revoked = await h.as("Z", "GET", "/threads");
    assertPlain502(revoked);
    assert.deepEqual(h.logs.filter((l) => l.event === "vc_key_rejected"), [{ event: "vc_key_rejected", route: "R1", status: 502, upstreamStatus: 401 }]);
  } finally {
    await h.close();
  }
});

test("HP-8: a turn cut after VC answered and retried with the same clientTurnId is answered once by VC: one stored turn pair", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const tid = h.json(await h.as("A", "POST", "/threads", { body: {} })).threadId;
    let cut = true;
    h.fetchHook.after = (url) => {
      if (cut && url.endsWith("/turns")) {
        cut = false;
        throw new Error("connection reset after VC answered");
      }
    };
    const body = { text: GERMANY_QUESTION, clientTurnId: "retry-1" };
    assertPlain502(await h.as("A", "POST", `/threads/${tid}/turns`, { body }));
    const again = await h.as("A", "POST", `/threads/${tid}/turns`, { body });
    assert.equal(again.status, 200, again.body);
    assert.equal(h.recorded.filter((r) => r.url.endsWith("/turns")).length, 2, "one attempt per request, no retry inside the proxy");
    const turns = await listChatTurns(h.tenantDb, { studentId: "stu-a", threadId: tid });
    assert.equal(turns.length, 2, "one user turn and one assistant turn");
    assert.equal(h.w.chat.provider.calls.filter((c: any) => c.skillName === "kb-answer").length, 1, "VC answered the turn once");
  } finally {
    await h.close();
  }
});

test("HP-9: a session that ends mid-flow stops the next call: 401 and VC sees no further request", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    assert.equal((await h.as("A", "POST", "/threads", { body: {} })).status, 201);
    const seen = h.recorded.length;
    h.sessions.delete("A");
    for (const [m, p, body] of [["GET", "/threads", undefined], ["GET", "/profile", undefined], ["POST", "/voice/session", { threadId: "t1" }]] as Array<[string, string, any]>) {
      assertRefusal(await h.as("A", m, p, { body }), 401, "unauthorized");
    }
    assert.equal(h.recorded.length, seen);
  } finally {
    await h.close();
  }
});

test("HP-10: a decision VC rejects is passed through unchanged", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const fact = await proposeProfileFact(h.tenantDb, { studentId: "stu-a", key: "interest_y", value: "physics" });
    const res = await h.as("A", "POST", `/profile/facts/${fact!.factId}/decision`, { body: { action: "correct" } });
    assert.equal(res.status, 400);
    assert.deepEqual(h.json(res), { error: "invalid_request" });
    const unknown = await h.as("A", "POST", "/profile/facts/nope/decision", { body: { action: "confirm" } });
    assert.equal(unknown.status, 404);
  } finally {
    await h.close();
  }
});

test("HP-11: the voice mint answer the widget needs has token, wsUrl, expiresAt and the threadId, and passes the widget's own acceptance rules", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const tid = h.json(await h.as("A", "POST", "/threads", { body: {} })).threadId;
    const res = await h.as("A", "POST", "/voice/session", { body: { threadId: tid } });
    assert.equal(res.status, 201, res.body);
    const answer = h.json(res);
    const { threadId, ...rest } = answer;
    assert.equal(threadId, tid);
    assert.ok(VoiceSessionResponseSchema.safeParse(rest).success, "the mint passes VoiceSessionResponseSchema once the added threadId is set aside");
    // The widget's rules, restated from apps/widget/src/voice.js (the proxy branch of the mint).
    assert.equal(typeof answer.token, "string");
    assert.match(answer.token, /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/);
    assert.match(answer.wsUrl, /^wss?:\/\/[^\s/]+/);
    const ws = new URL(answer.wsUrl);
    assert.ok(ws.hostname && !ws.username && !ws.password && !ws.search && !ws.hash);
    assert.ok(Date.parse(answer.expiresAt) > h.w.clock.ms, "expiresAt is in the future (of the fake clock the API runs on)");
    assert.ok(typeof threadId === "string" && threadId !== "anonymous" && threadId.length <= 200 && !/[\s\u0000-\u001f\u007f]/.test(threadId));
    // Another student's thread id is VC's 404, passed through, with no threadId added.
    h.sessions.set("B", ADULT("stu-b"));
    const other = await h.as("B", "POST", "/voice/session", { body: { threadId: tid } });
    assert.equal(other.status, 404);
    assert.ok(!("threadId" in h.json(other)));
  } finally {
    await h.close();
  }
});

test("HP-12: a valid cursor from the real API fetches the next profile page, and the pages together hold every fact once", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    for (let i = 0; i < 45; i++) await proposeProfileFact(h.tenantDb, { studentId: "stu-a", key: "interest_" + i, value: "study area " + i });
    let cursor: string | undefined;
    const ids: string[] = [];
    let pages = 0;
    do {
      const res = await h.as("A", "GET", "/profile" + (cursor ? `?cursor=${cursor}` : ""));
      assert.equal(res.status, 200, res.body);
      const view = h.json(res);
      ids.push(...view.memory.items.map((f: any) => f.factId));
      cursor = view.memory.nextCursor;
      if (cursor) assert.match(cursor, /^[A-Za-z0-9_-]{1,1024}$/, "VC's cursor is inside the handler's alphabet");
    } while (cursor && ++pages < 5);
    assert.equal(ids.length, 45);
    assert.equal(new Set(ids).size, 45);
  } finally {
    await h.close();
  }
});

test("HP-14: a signed-in student's whole widget journey works through the proxy against the real chat API", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    // 1. list: empty
    const empty = await h.as("A", "GET", "/threads");
    assert.equal(empty.status, 200);
    assert.deepEqual(h.json(empty), { threads: [] });
    // 2. create
    const created = await h.as("A", "POST", "/threads", { body: {} });
    assert.equal(created.status, 201);
    const tid = h.json(created).threadId as string;
    assert.match(tid, /^[A-Za-z0-9_-]{1,128}$/, "a thread id the widget accepts");
    // 3. a sourced turn, and the same clientTurnId again: answered once
    const turnBody = { text: GERMANY_QUESTION, clientTurnId: "journey-1" };
    const first = await h.as("A", "POST", `/threads/${tid}/turns`, { body: turnBody });
    assert.equal(first.status, 200, first.body);
    assert.equal(h.json(first).state, "ok");
    assert.ok(h.json(first).claims.length >= 1);
    const again = await h.as("A", "POST", `/threads/${tid}/turns`, { body: turnBody });
    assert.equal(again.status, 200);
    assert.equal(h.json(again).turnId, h.json(first).turnId);
    await settle();
    assert.equal((await listChatTurns(h.tenantDb, { studentId: "stu-a", threadId: tid })).length, 2, "one stored turn pair");
    assert.equal(h.w.chat.provider.calls.filter((c: any) => c.skillName === "kb-answer").length, 1);
    // 4. history holds both turns
    const history = h.json(await h.as("A", "GET", `/threads/${tid}`));
    assert.deepEqual(history.turns.map((t: any) => t.role), ["user", "assistant"]);
    // 5. list shows the thread
    assert.deepEqual(h.json(await h.as("A", "GET", "/threads")).threads.map((t: any) => t.threadId), [tid]);
    // 6. profile, and a decision on a fact: the result shows
    const fact = await proposeProfileFact(h.tenantDb, { studentId: "stu-a", key: "interest_z", value: "robotics" });
    const profile = h.json(await h.as("A", "GET", "/profile"));
    assert.ok(profile.proposed.some((p: any) => p.factId === fact!.factId));
    const decided = await h.as("A", "POST", `/profile/facts/${fact!.factId}/decision`, { body: { action: "confirm", threadId: tid } });
    assert.equal(decided.status, 200, decided.body);
    assert.ok(h.json(decided).facts.some((f: any) => f.value === "robotics"));
    assert.ok(h.json(await h.as("A", "GET", "/profile")).facts.some((f: any) => f.value === "robotics"));
    // 7. voice mint
    assert.equal((await h.as("A", "POST", "/voice/session", { body: { threadId: tid } })).status, 201);
    // 8. every stored row carries the partner id as tenant and the session's student
    for (const name of ["chat_threads", "chat_turns", "profile_facts"]) {
      const rows = h.w.fakeDb.collection<any>(name).all();
      assert.ok(rows.length > 0, name);
      for (const r of rows) assert.equal(`${r.tenantId}/${r.studentId}`, `${h.partnerId}/stu-a`, name);
    }
    // 9. a crisis message: VC's fixed crisis reply, unchanged by the proxy
    const crisis = await h.as("A", "POST", `/threads/${tid}/turns`, { body: { text: CRISIS_TEXT, clientTurnId: "journey-crisis" } });
    assert.equal(crisis.status, 200);
    assert.equal(h.json(crisis).message, STUDENT_CRISIS_MESSAGE);
    const direct = await fetch(`http://127.0.0.1:${h.w.port}/v1/students/stu-a/chat/threads/${tid}/turns`, {
      method: "POST",
      headers: { authorization: `Bearer ${h.key}`, "content-type": "application/json", "x-vc-student-id": "stu-a", "x-vc-student-age": "30" },
      body: JSON.stringify({ text: CRISIS_TEXT, clientTurnId: "journey-crisis" }),
    });
    // VC answers a replayed clientTurnId from its stored copy (a different, redacted text from the first answer),
    // so the byte comparison is replay against replay: the same replay once through the proxy, once direct.
    const replay = await h.as("A", "POST", `/threads/${tid}/turns`, { body: { text: CRISIS_TEXT, clientTurnId: "journey-crisis" } });
    assert.equal(replay.status, 200);
    assert.equal(replay.body, await direct.text(), "byte-identical to what VC answers a direct call");
  } finally {
    await h.close();
  }
});

// ===========================================================================
// HP-15 and D3.15: the documents, and the isolation of the handler
// ===========================================================================
test("HP-15: partner-integration says voice sessions exist, lists the seven routes and the age rule", () => {
  const doc = readFileSync(DOC_GUIDE, "utf8");
  assert.ok(!doc.includes("Voice sessions are coming"), "the stale voice sentence is gone");
  for (const route of ["GET /threads", "POST /threads", "GET /threads/{tid}", "POST /threads/{tid}/turns", "GET /profile", "POST /profile/facts/{fid}/decision", "POST /voice/session"]) assert.ok(doc.includes(route), `the guide lists ${route}`);
  assert.ok(doc.includes("apps/widget/host-proxy/vc-host-proxy.js"));
  assert.ok(doc.includes("/voice/sessions"), "the student voice route is documented");
  assert.match(doc, /consent_required/);
  assert.match(doc, /list and profile routes/i);
  assert.match(doc, /data-vc-proxy[^.\n]*(older|only)|(older|only)[^.\n]*data-vc-proxy/i, "the Express sample is said to serve the older data-vc-proxy mode only");
  assert.match(doc, /before[^.\n]*body[- ]parser/i, "mount before body parsers");
  assert.match(doc, /degraded/i, "a host that sends no age and consent gets a degraded widget");
  assert.match(doc, /treats the student as a minor/i);
  assert.match(doc, /verified record/i, "the age comes from the host's verified record");
  assert.match(doc, /never[^.\n]*(field|value)[^.\n]*(student|browser)[^.\n]*(edit|set|change)/i, "never from a field the student can edit");
  assert.match(doc, /Origin/);
  assert.match(doc, /vc_key_rejected|server key is wrong/i);
});

test("HP-15: the widget README documents the signed-in mode", () => {
  const doc = readFileSync(DOC_README, "utf8");
  for (const word of ["data-vc-manual", "authenticated", "basePath", "getHeaders", "transport", "host-proxy/vc-host-proxy.js"]) assert.ok(doc.includes(word), `the README names ${word}`);
  assert.match(doc, /script tag[^.\n]*(cannot|can't|does not)[^.\n]*(turn|enable|switch)/i, "a script tag cannot turn the mode on");
  assert.match(doc, /degraded/i);
  assert.match(doc, /verified record/i);
  assert.match(doc, /never[^.\n]*(field|value)[^.\n]*(student|browser)[^.\n]*(edit|set|change)/i);
});

test("HP-15: the two documents and the handler hold no key, token or address, and the old sections are intact", () => {
  for (const file of [DOC_GUIDE, DOC_README, HANDLER_FILE]) {
    const text = readFileSync(file, "utf8");
    assert.ok(!KEY_RE.test(text), `${file}: key-shaped`);
    assert.ok(!ADDRESS_RE.test(text), `${file}: address-shaped`);
    assert.ok(!/Bearer [A-Za-z0-9._~+\/-]{20,}/.test(text), `${file}: bearer token`);
  }
  assert.ok(readFileSync(DOC_GUIDE, "utf8").includes("### Node/Express proxy (the server key stays here)"));
  assert.ok(readFileSync(DOC_README, "utf8").includes("## Hosting (W4)"));
  assert.match(readFileSync(HANDLER_FILE, "utf8").split("\n").slice(0, 25).join("\n"), /reference[^\n]*copy[^\n]*into the host/i, "the handler's header says reference, copy into the host");
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", "dist", ".next", ".git", ".turbo"].includes(name)) continue;
    const p = `${dir}/${name}`;
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs|cjs|json|conf|snippet|md)$/.test(name)) out.push(p);
  }
  return out;
}
test("D3.15: nothing but this test imports the handler, no package entry lists it, nginx does not serve it, and there is exactly one copy", () => {
  const roots = ["apps/api/src", "apps/web/src", "apps/widget/src", "packages", "mcp"].map((r) => `${REPO}${r}`);
  for (const root of roots) {
    for (const file of walk(root)) assert.ok(!/host-proxy|vc-host-proxy/.test(readFileSync(file, "utf8")), `${file} mentions the handler`);
  }
  for (const rel of ["apps/widget/package.json", "package.json", "apps/api/package.json", "apps/widget/nginx-widget.conf.snippet"]) assert.ok(!/host-proxy/.test(readFileSync(`${REPO}${rel}`, "utf8")), rel);
  const copies = walk(`${REPO}apps`).concat(walk(`${REPO}packages`), walk(`${REPO}mcp`)).filter((f) => /vc-host-proxy/.test(f));
  assert.deepEqual(copies.map((f) => f.replace(/\\/g, "/").replace(REPO.replace(/\\/g, "/"), "")), ["apps/widget/host-proxy/vc-host-proxy.js"]);
  assert.deepEqual(readdirSync(here("../../widget/host-proxy")), ["vc-host-proxy.js"]);
  assert.ok(!/require\(|import /.test(readFileSync(HANDLER_FILE, "utf8").replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "")) || !/require\(\s*['"][^.\n]/.test(readFileSync(HANDLER_FILE, "utf8")), "no dependency");
});

// ===========================================================================
// Side-by-side: `page`, `outcome` and the arm route
// ===========================================================================
const SBS_TURN = `/threads/${T}/turns`;
const SBS_PAGE = { v: 1, at: "search", state: "ready", q: "masters in canada", shown: 1, rows: [{ name: "Sentinel University Alpha", city: "Toronto" }] };

test("R4 page: a plain object of at most 4000 characters is passed; anything else is dropped and the turn is still sent", async () => {
  const good = mk();
  const res = await good.proxy.handle(rq("POST", SBS_TURN, { body: { text: "hello there", clientTurnId: "c-1", page: SBS_PAGE } }));
  assert.equal(res.status, 200, res.body);
  assert.deepEqual(JSON.parse(good.f.calls[0]!.init.body), { text: "hello there", clientTurnId: "c-1", page: SBS_PAGE });
  const exact = { v: 1, at: "other", state: "unreadable", q: "x".repeat(3900 - JSON.stringify({ v: 1, at: "other", state: "unreadable", q: "" }).length) };
  assert.equal(JSON.stringify(exact).length, 3900);
  const edge = { ...exact, q: exact.q + "x".repeat(100) };
  assert.equal(JSON.stringify(edge).length, 4000);
  const ok = mk();
  await ok.proxy.handle(rq("POST", SBS_TURN, { body: { text: "hello there", page: edge } }));
  assert.deepEqual(JSON.parse(ok.f.calls[0]!.init.body).page, edge, "exactly 4000 characters is passed");
  for (const bad of [{ ...edge, q: edge.q + "x" }, "a string", 12, null, true, [SBS_PAGE], [], undefined]) {
    const w = mk();
    const r = await w.proxy.handle(rq("POST", SBS_TURN, { body: { text: "hello there", page: bad } }));
    assert.equal(r.status, 200, `${JSON.stringify(bad)?.slice(0, 40)}: a bad page never refuses the turn`);
    assert.equal(w.f.calls.length, 1);
    assert.deepEqual(JSON.parse(w.f.calls[0]!.init.body), { text: "hello there" }, "the page is dropped");
  }
});

test("R4 page: a very deeply nested page is dropped, never a failed turn (a crisis text still goes upstream)", async () => {
  for (const depth of [3000, 6000, 30000]) {
    const w = mk();
    const raw = `{"text":"I want to kill myself","page":{"a":${"[".repeat(depth)}${"]".repeat(depth)}}}`;
    const r = await w.proxy.handle(rq("POST", SBS_TURN, { body: raw }));
    assert.equal(r.status, 200, `depth ${depth}: ${r.body}`);
    assert.equal(w.f.calls.length, 1, `depth ${depth}: the turn is sent`);
    assert.deepEqual(JSON.parse(w.f.calls[0]!.init.body), { text: "I want to kill myself" }, `depth ${depth}: the page is dropped`);
  }
});

test("R4 outcome: only exactly true is passed; false, 'true', 1 and objects are dropped and the turn is still sent", async () => {
  const w = mk();
  await w.proxy.handle(rq("POST", SBS_TURN, { body: { text: "Read the page that just opened and tell me what it shows.", outcome: true, page: SBS_PAGE } }));
  assert.deepEqual(JSON.parse(w.f.calls[0]!.init.body), { text: "Read the page that just opened and tell me what it shows.", page: SBS_PAGE, outcome: true });
  for (const bad of [false, "true", 1, 0, null, {}, [true]]) {
    const b = mk();
    const r = await b.proxy.handle(rq("POST", SBS_TURN, { body: { text: "hello there", outcome: bad } }));
    assert.equal(r.status, 200, JSON.stringify(bad));
    assert.deepEqual(JSON.parse(b.f.calls[0]!.init.body), { text: "hello there" }, `${JSON.stringify(bad)} is dropped`);
  }
  const extra = mk();
  await extra.proxy.handle(rq("POST", SBS_TURN, { body: { text: "hello there", outcome: true, tenant: "x", studentId: "other" } }));
  assert.deepEqual(JSON.parse(extra.f.calls[0]!.init.body), { text: "hello there", outcome: true }, "no other field is allowed through");
});

test("R8 arm: POST /arrival/arm sends an empty object upstream whatever the browser sent, and refuses a non-object body", async () => {
  for (const body of [undefined, {}, { armed: true, studentId: "stu-x" }] as const) {
    const w = mk();
    const res = await w.proxy.handle(rq("POST", "/arrival/arm", body === undefined ? {} : { body }));
    assert.equal(res.status, 200, res.body);
    assert.equal(w.f.calls[0]!.url, UP + "/arrival/arm");
    assert.equal(w.f.calls[0]!.init.method, "POST");
    assert.deepEqual(JSON.parse(w.f.calls[0]!.init.body), {});
    assert.equal(w.f.calls[0]!.init.headers["x-vc-student-id"], SID, "the student comes from the host session only");
  }
  const bad = mk();
  assert.equal((await bad.proxy.handle(rq("POST", "/arrival/arm", { body: "[1]" }))).status, 400);
  assert.equal(bad.f.calls.length, 0);
  const get = mk();
  assert.equal((await get.proxy.handle(rq("GET", "/arrival/arm"))).status, 404, "only POST");
  assert.equal(get.f.calls.length, 0);
  const query = mk();
  assert.equal((await query.proxy.handle(rq("POST", "/arrival/arm?x=1", { body: {} }))).status, 400);
});

test("R8 arm: through the real chat handler the route reaches a real upstream route (not a not_found)", async () => {
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const res = await h.as("A", "POST", "/arrival/arm", { body: {} });
    assert.equal(res.status, 200, res.body);
    assert.deepEqual(h.json(res), { armed: false }, "a tenant that is not PathLynks arms nothing");
    assert.equal(h.recorded.length, 1);
    assert.equal(`${h.recorded[0]!.method} ${new URL(h.recorded[0]!.url).pathname}`, "POST /v1/students/stu-a/chat/arrival/arm");
  } finally {
    await h.close();
  }
});

test("route list: every route of the API's chat table (and the voice mint) is served by the proxy, and the proxy serves nothing else", () => {
  const norm = (path: string) => path.replace("/v1/students/{studentId}/chat", "").replace(/\{[A-Za-z]+\}/g, "{}");
  const api = new Set<string>(CHAT_ROUTES.map((r) => `${r.method} ${norm(r.path)}`));
  api.add("POST /voice/session"); // the proxy folds the thread id into the body and calls /threads/{tid}/voice/sessions upstream
  const proxy = new Set<string>(hp.ROUTES.map((r: any) => `${r.method} ${norm(String(r.path))}`));
  const apiMinusProxy = [...api].filter((r) => !proxy.has(r));
  const proxyMinusApi = [...proxy].filter((r) => !api.has(r));
  assert.deepEqual(apiMinusProxy, [], "an API chat route the host proxy does not serve");
  assert.deepEqual(proxyMinusApi, [], "a proxy route the API does not serve");
});

test("application draft: the lines, the documents, their room, the counted ones and their names on the widget's sheet are the API's own", () => {
  const { DRAFT_ROWS, DRAFT_DOCS, DRAFTS_MAX: most, DRAFT_TEXT } = createRequire(import.meta.url)("../../widget/src/vc-widget.js");
  assert.deepEqual(DRAFT_ROWS, DRAFT_KEYS.map((k) => [k, DRAFT_LIMITS[k], (DRAFT_CORE_KEYS as readonly string[]).includes(k) ? 1 : 0]));
  assert.deepEqual(DRAFT_DOCS, [...DRAFT_DOCUMENTS]); assert.equal(most, DRAFTS_MAX);
  for (const lang of ["en", "hi", "hi-Latn"] as const) {
    assert.deepEqual(DRAFT_TEXT[lang].rows, DRAFT_KEYS.map((k) => lineFor(DRAFT_LABELS[k], lang)), lang);
    assert.deepEqual(DRAFT_TEXT[lang].docs, DRAFT_DOCUMENTS.map((k) => lineFor(DRAFT_LABELS[k], lang)), lang);
    if (lang !== "en") assert.ok(lineFor(DRAFT_LINES.full, lang).includes(DRAFT_TEXT[lang].title), "the chat names the sheet as the sheet names itself");
  }
});

test("application draft: the proxy refuses a body that is not a sheet before it goes anywhere, and the real chat handler answers behind it", async () => {
  const sheet = { revision: 0, lines: [{ key: "course", value: "Law" }], documents: [] };
  for (const [path, body] of [["/drafts", {}], ["/drafts", { ...sheet, lines: "Law" }], ["/drafts", { ...sheet, lines: [{ key: "course" }] }], ["/drafts", { ...sheet, revision: "0" }], ["/drafts", { ...sheet, draftId: "../x" }], ["/drafts", { ...sheet, documents: undefined }], ["/drafts", { ...sheet, lines: [{ key: "my_points", value: "a".repeat(2001) }] }], [`/drafts/${D}/restore`, { revision: 1 }], [`/drafts/${D}/restore`, { revision: 1, version: 0 }]] as const) {
    const w = mk();
    assert.equal((await w.proxy.handle(rq("POST", path, { body }))).status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(w.f.calls.length, 0);
  }
  const h = await hostWorld();
  try {
    h.sessions.set("A", ADULT("stu-a"));
    const list = await h.as("A", "GET", "/drafts");
    const { owner, ...sheetNow } = h.json(list);
    assert.deepEqual([list.status, sheetNow], [200, { enabled: true, drafts: [], start: { lines: [], documents: [] } }]);
    // Another student on the same page, whose session the proxy now sees: the first one's words are refused by the mark they carry.
    h.sessions.set("B", ADULT("stu-b"));
    const late = await h.as("B", "POST", "/drafts", { body: { ...sheet, owner } });
    assert.deepEqual([late.status, h.json(late)], [409, { error: "another_student" }]);
    // The refusals of the API come through as they are: the page needs the fixed help message and the draft that is there already.
    const low = await h.as("B", "POST", "/drafts", { body: { ...sheet, lines: [{ key: "my_points", value: "I want to kill myself" }] } });
    assert.equal(low.status, 400); assert.equal(h.json(low).error, "helpline"); assert.match(h.json(low).message, /14416/);
    assert.equal((await h.as("A", "POST", "/drafts", { body: { ...sheet, owner: "not a mark" } })).status, 400);
    const saved = h.json(await h.as("A", "POST", "/drafts", { body: sheet })).draft;
    assert.deepEqual(saved.lines, [{ key: "course", value: "Law", from: "typed" }]);
    assert.equal(h.json(await h.as("A", "POST", "/drafts", { body: { ...sheet, draftId: saved.draftId, revision: 1, lines: [{ key: "course", value: "Design" }] } })).draft.revision, 2);
    assert.equal(h.json(await h.as("A", "POST", `/drafts/${saved.draftId}/restore`, { body: { revision: 2, version: 1 } })).draft.lines[0].value, "Law");
    assert.equal((await h.as("A", "GET", `/drafts/${saved.draftId}`)).status, 200);
    assert.deepEqual(h.json(await h.as("A", "POST", `/drafts/${saved.draftId}/delete`, { body: {} })), { deleted: true });
  } finally {
    await h.close();
  }
});
