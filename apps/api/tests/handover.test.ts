/** 28 Dec, feature 21: the student side of "ask a human counsellor". Fake database, synthetic tokens, no network (B8). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES, createChatThread, proposeProfileFact, decideProfileFact, tenantScopedDb, moveHandover } from "@vc/db";
import { INDEX_PLAN, createFakeDb } from "@vc/db/testing";
import { HANDOVER_TEXTS } from "@vc/schemas";
import { createHandoverApi, handoverOwnerTag, handoverTenantsFromEnv, withHandoverRoutes, HANDOVER_STUDENT_ROUTES } from "../src/handover.js";
import { adult, call, studentToken, studentVerifier } from "./chat-fixtures.js";

const base = (id: string) => `/v1/students/${id}/handover`;
const KEY = (n: number) => `handover-key-${String(n).padStart(8, "0")}`;
const own = (id = "stu-1", tenant = "tenant-a") => handoverOwnerTag(tenant, id); // 28 Dec: the owner tag a create must carry
const PARTS = [{ key: "question", value: "Which course fits me?" }];

function world(over: { enabled?: (t: string) => boolean; limit?: number; startMs?: number } = {}) {
  const { db, fakeDb } = createFakeDb();
  for (const spec of INDEX_PLAN.filter((i) => i.collection === COLLECTION_NAMES.handover_requests && i.unique)) {
    fakeDb.collection(COLLECTION_NAMES.handover_requests).declareUniqueIndex(Object.keys(spec.keys), spec.partialFilterExpression ? { partialFilterExpression: spec.partialFilterExpression } : {});
  }
  const clock = { ms: over.startMs ?? Date.parse("2026-12-28T10:00:00.000Z") };
  const dbFor = (t: string) => tenantScopedDb(db, t);
  const handler = createHandoverApi({
    verifier: studentVerifier(), dbForTenant: dbFor, enabledForTenant: over.enabled ?? (() => true),
    now: () => new Date((clock.ms += 1000)), nowMs: () => clock.ms, ...(over.limit ? { limitPerMinute: over.limit } : {}),
  });
  return { handler, fakeDb, dbFor, clock };
}
const tok = (id = "stu-1", tenant = "tenant-a") => studentToken(adult(id, tenant));
const rows = (w: ReturnType<typeof world>) => w.fakeDb.collection(COLLECTION_NAMES.handover_requests).all() as unknown as Array<Record<string, any>>;

test("off by default: with no site listed every path answers not_available, in the asked language, and nothing is read or stored", async () => {
  const w = world({ enabled: handoverTenantsFromEnv({}) });
  const token = await tok();
  for (const [m, p, b] of [["GET", `${base("stu-1")}/preview`], ["GET", `${base("stu-1")}/requests`], ["POST", `${base("stu-1")}/requests`, { requestKey: KEY(1), owner: own(), parts: PARTS }],
    ["POST", `${base("stu-1")}/requests/r1/withdraw`, {}], ["POST", `${base("stu-1")}/requests/r1/helped`, { helped: true }]] as const) {
    const res = await call(w, m, `${p}${m === "GET" ? "?lang=hi" : ""}`, { token, ...(b ? { body: b } : {}) });
    assert.equal(res.status, 404, p);
    assert.equal(res.json.error, "not_available");
    if (m === "GET") assert.equal(res.json.message, HANDOVER_TEXTS.hi.notAvailable);
  }
  assert.equal(rows(w).length, 0);
});

test("the site list comes from VC_HANDOVER_TENANTS; only listed sites are on", () => {
  const on = handoverTenantsFromEnv({ VC_HANDOVER_TENANTS: "vidysea-dev, pathlynks-preprod" });
  assert.deepEqual([on("vidysea-dev"), on("pathlynks-preprod"), on("tenant-a"), on("")], [true, true, false, false]);
  assert.equal(handoverTenantsFromEnv({ VC_HANDOVER_TENANTS: "" })("x"), false);
});

test("a site that is on, but only that site: another site's student gets not_available", async () => {
  const w = world({ enabled: (t) => t === "tenant-a" });
  assert.equal((await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok("stu-1", "tenant-b") })).status, 404);
  assert.equal((await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok() })).status, 200);
});

test("authentication: no token, a bad token, another student's path and a counsellor-style path all fail the same way before anything is read", async () => {
  const w = world();
  assert.equal((await call(w, "GET", `${base("stu-1")}/preview`)).status, 401);
  assert.equal((await call(w, "GET", `${base("stu-1")}/preview`, { token: "garbage" })).status, 401);
  assert.equal((await call(w, "GET", `${base("stu-2")}/preview`, { token: await tok("stu-1") })).status, 404);
  assert.equal((await call(w, "PUT", `${base("stu-1")}/requests`, { token: await tok() })).status, 405);
  assert.equal((await call(w, "GET", `${base("stu-1")}/nothing`, { token: await tok() })).status, 404);
});

async function seedChat(w: ReturnType<typeof world>, studentId = "stu-1", tenant = "tenant-a") {
  const db = w.dbFor(tenant);
  const thread = await createChatThread(db, { studentId, textStored: true, threadId: "th-1" }, { now: new Date("2026-12-27T10:00:00Z") });
  await db.collection(COLLECTION_NAMES.chat_turns).insertOne({ _id: "th-1:t-1:user", threadId: "th-1", studentId, turnId: "t-1", role: "user", channel: "text", text: "Which course fits me after class 12? Call me on 98765 43210", at: "2026-12-27T10:00:01.000Z", order: 0, status: "done" } as never);
  const facts: Array<[string, string]> = [["career_goal", "Become a doctor"], ["target_country", "Germany"], ["course_interest", "Medicine"], ["hobby", "Chess club"], ["family_background", "Parents work abroad, mother is a nurse"], ["assessment_learning_style", "Visual"], ["career_matches", "Doctor 92 score"]];
  for (const [key, value] of facts) {
    const f = await proposeProfileFact(db, { studentId, key, value, threadId: "th-1", turnId: "t-1" } as never, { now: new Date("2026-12-27T10:00:02Z") });
    if (f) await decideProfileFact(db, { studentId, factId: f.factId, action: "confirm" } as never, { now: new Date("2026-12-27T10:00:03Z") });
  }
}

test("preview: a draft from what VC holds, every part keyed and limited, nothing stored, and no phone, email, parent or score text", async () => {
  const w = world();
  await seedChat(w);
  const before = JSON.stringify(rows(w));
  const res = await call(w, "GET", `${base("stu-1")}/preview?lang=hi-Latn`, { token: await tok() });
  assert.equal(res.status, 200);
  assert.equal(res.json.lang, "hi-Latn");
  assert.deepEqual(res.json.texts, HANDOVER_TEXTS["hi-Latn"]);
  const parts = res.json.parts as Array<{ key: string; value: string; maxLength: number }>;
  const keys = parts.map((p) => p.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of ["goal", "countries", "course"]) assert.ok(keys.includes(k), k);
  assert.ok(parts.every((p) => p.value.length > 0 && p.value.length <= p.maxLength));
  assert.ok(parts.filter((p) => p.key.startsWith("point_")).length <= 3);
  const all = JSON.stringify(parts);
  assert.ok(!/98765|43210|parent|mother|Visual|92/i.test(all), all);
  assert.equal(parts.find((p) => p.key === "goal")?.value, "Become a doctor");
  assert.equal(parts.find((p) => p.key === "countries")?.value, "Germany");
  assert.ok(parts.find((p) => p.key === "question")!.value.includes("[PHONE]"), "the question's phone number is masked");
  assert.equal(rows(w).length, 0, "nothing is stored at preview");
  assert.equal(JSON.stringify(rows(w)), before);
  assert.equal(res.json.openRequest, undefined);
});

test("preview for a student with nothing saved is an empty list the student can still fill, and an open request is shown instead of a new draft", async () => {
  const w = world();
  const empty = await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok() });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.json.parts, []);
  assert.equal(empty.json.lang, "en");
  await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const again = await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok() });
  assert.equal(again.json.openRequest.status, "sent");
});

test("create: the identity is the token's, never the body's; the body may not carry a student or a site", async () => {
  const w = world();
  const bad = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS, studentId: "stu-9", tenantId: "tenant-z" } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error, "invalid_request");
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok("stu-1", "tenant-a"), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  assert.equal(res.status, 201);
  assert.equal(res.json.outcome, "created");
  const row = rows(w)[0]!;
  assert.equal(row.studentId, "stu-1");
  assert.equal(row.tenantId, "tenant-a");
  assert.equal(res.json.request.status, "sent");
  assert.equal(res.json.request.statusText, HANDOVER_TEXTS.en.status.sent);
  assert.equal(res.json.request.canWithdraw, true);
  assert.equal(JSON.stringify(res.json).includes("requestKey"), false);
});

test("create: a repeat of the key returns the same request, a second request returns the open one, with the right outcome and status", async () => {
  const w = world();
  const t = await tok();
  const a = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const b = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(1), owner: own(), parts: [{ key: "goal", value: "different" }] } });
  assert.equal(b.status, 200);
  assert.equal(b.json.outcome, "same_request");
  assert.equal(b.json.request.requestId, a.json.request.requestId);
  assert.deepEqual(b.json.request.parts, a.json.request.parts, "a repeat never changes what was stored");
  const c = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(2), owner: own(), lang: "hi", parts: PARTS } });
  assert.equal(c.status, 200);
  assert.equal(c.json.outcome, "already_open");
  assert.equal(c.json.request.requestId, a.json.request.requestId);
  assert.equal(c.json.message, HANDOVER_TEXTS.hi.tooManyOpen);
  assert.equal(rows(w).length, 1);
});

test("create: every refusal is a 400 and stores nothing (empty parts, unknown key, long part, bad request key, bad JSON, over-size body)", async () => {
  const w = world();
  const t = await tok();
  const cases: unknown[] = [
    { requestKey: KEY(1), owner: own(), parts: [] }, { requestKey: KEY(1), owner: own(), parts: [{ key: "phone", value: "9876543210" }] },
    { requestKey: KEY(1), owner: own(), parts: [{ key: "goal", value: "x".repeat(500) }] }, { requestKey: "short", parts: PARTS },
    { requestKey: KEY(1), owner: own(), parts: [{ key: "goal", value: "a" }, { key: "goal", value: "b" }] }, "not json{", { parts: PARTS },
  ];
  for (const body of cases) assert.equal((await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body })).status, 400, JSON.stringify(body));
  const big = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: JSON.stringify({ requestKey: KEY(1), owner: own(), parts: PARTS, pad: "x".repeat(20_000) }) });
  assert.equal(big.status, 413);
  assert.equal(rows(w).length, 0);
});

test("create: free text the student typed is masked like chat text (phone, email) before it is stored", async () => {
  const w = world();
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: [
    { key: "question", value: "Call me on +91 98765 43210 or mail anu.test@example.org about MBA" }, { key: "goal", value: "Doctor" }] } });
  assert.equal(res.status, 201);
  const stored = JSON.stringify(rows(w));
  assert.ok(!/98765|43210|anu\.test|example\.org/.test(stored), stored);
  assert.ok(stored.includes("[PHONE]") && stored.includes("[EMAIL]"));
  assert.deepEqual(res.json.maskedKeys, ["question"]);
});

test("list: only the student's own requests with status text and reply; another student's or another site's are never shown", async () => {
  const w = world();
  const a = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok("stu-1"), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  await call(w, "POST", `${base("stu-2")}/requests`, { token: await tok("stu-2"), body: { requestKey: KEY(2), owner: own("stu-2", "tenant-a"), parts: PARTS } });
  await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok("stu-1", "tenant-b"), body: { requestKey: KEY(3), owner: own("stu-1", "tenant-b"), parts: PARTS } });
  await moveHandover(w.dbFor("tenant-a"), { requestId: a.json.request.requestId, to: "replied", role: "counsellor", actorId: "counsellor-zz9", reply: { text: "<b>Try</b> biology" } });
  const list = await call(w, "GET", `${base("stu-1")}/requests?lang=hi`, { token: await tok("stu-1") });
  assert.equal(list.status, 200);
  assert.equal(list.json.requests.length, 1);
  const r = list.json.requests[0];
  assert.equal(r.status, "replied");
  assert.equal(r.statusText, HANDOVER_TEXTS.hi.status.replied);
  assert.equal(r.reply.text, "<b>Try</b> biology", "plain text as stored; the page shows it as text");
  assert.equal(r.canWithdraw, false);
  assert.equal(r.canMarkHelped, true);
  assert.equal(r.reply.counsellorId, undefined, "the counsellor's id is not shown to the student");
  assert.equal(JSON.stringify(list.json).includes("counsellor-zz9"), false);
});

test("withdraw: allowed while waiting, refused after a reply; another student's request looks missing", async () => {
  const w = world();
  const a = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = a.json.request.requestId;
  assert.equal((await call(w, "POST", `${base("stu-2")}/requests/${id}/withdraw`, { token: await tok("stu-2"), body: {} })).status, 404);
  const done = await call(w, "POST", `${base("stu-1")}/requests/${id}/withdraw`, { token: await tok(), body: {} });
  assert.equal(done.status, 200);
  assert.equal(done.json.request.status, "withdrawn");
  const twice = await call(w, "POST", `${base("stu-1")}/requests/${id}/withdraw`, { token: await tok(), body: {} });
  assert.equal(twice.status, 409);
  assert.equal(twice.json.error, "not_allowed_now");
  const b = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(2), owner: own(), parts: PARTS } });
  await moveHandover(w.dbFor("tenant-a"), { requestId: b.json.request.requestId, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "ok" } });
  const late = await call(w, "POST", `${base("stu-1")}/requests/${b.json.request.requestId}/withdraw`, { token: await tok(), body: {} });
  assert.equal(late.status, 409);
  assert.equal((await call(w, "POST", `${base("stu-1")}/requests/nope/withdraw`, { token: await tok(), body: {} })).status, 404);
});

test("helped: after a reply, once, yes or no; before a reply and a second time are refused; the body must be exactly {helped: boolean}", async () => {
  const w = world();
  const a = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = a.json.request.requestId;
  const path = `${base("stu-1")}/requests/${id}/helped`;
  assert.equal((await call(w, "POST", path, { token: await tok(), body: { helped: true } })).status, 409);
  await moveHandover(w.dbFor("tenant-a"), { requestId: id, to: "replied", role: "counsellor", actorId: "c1", reply: { text: "ok" } });
  assert.equal((await call(w, "POST", path, { token: await tok(), body: { helped: "yes" } })).status, 400);
  assert.equal((await call(w, "POST", path, { token: await tok(), body: { helped: true, extra: 1 } })).status, 400);
  const yes = await call(w, "POST", path, { token: await tok(), body: { helped: false } });
  assert.equal(yes.status, 200);
  assert.equal(yes.json.request.helped, false);
  assert.equal(yes.json.request.canMarkHelped, false);
  assert.equal((await call(w, "POST", path, { token: await tok(), body: { helped: true } })).status, 409);
});

test("a student under erasure fence gets 409 student_fenced and nothing is written", async () => {
  const w = world();
  const { requestErasure, confirmErasure } = await import("@vc/db");
  const { requestId } = await requestErasure(w.dbFor("tenant-a"), { studentId: "stu-1", requestedBy: "c-1", reason: "student_request" });
  await confirmErasure(w.dbFor("tenant-a"), { requestId, confirmedBy: "c-1" });
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  assert.equal(res.status, 409);
  assert.equal(res.json.error, "student_fenced");
  assert.equal(rows(w).length, 0);
});

test("the limiter answers 429 with retry-after after the per-minute budget", async () => {
  const w = world({ limit: 3 });
  const t = await tok();
  for (let i = 0; i < 3; i++) assert.equal((await call(w, "GET", `${base("stu-1")}/requests`, { token: t })).status, 200);
  const res = await call(w, "GET", `${base("stu-1")}/requests`, { token: t });
  assert.equal(res.status, 429);
  assert.ok(res.headers["retry-after"]);
});

test("withHandoverRoutes sends only the handover paths to this handler; the route list is closed and all student routes", async () => {
  const calls: string[] = [];
  const main = async () => { calls.push("main"); return { status: 200, headers: {}, body: "{}" }; };
  const h = withHandoverRoutes(main, async () => { calls.push("handover"); return { status: 200, headers: {}, body: "{}" }; });
  const req = (url: string) => ({ method: "GET", url, headers: {}, readBody: async () => "" });
  await h(req("/v1/students/s/handover/preview"));
  await h(req("/v1/students/s/chat/threads"));
  await h(req("/v1/students/s/handoverx"));
  assert.deepEqual(calls, ["handover", "main", "main"]);
  assert.equal(withHandoverRoutes(main, undefined), main);
  assert.ok(HANDOVER_STUDENT_ROUTES.every((r) => r.roles === "student" && r.path.startsWith("/v1/students/{studentId}/handover/")));
  assert.equal(HANDOVER_STUDENT_ROUTES.length, 5);
});

// ---------------------------------------------------------------------------
// The counsellor side (server.ts), through the same handler the counsellor API uses.
// ---------------------------------------------------------------------------
import { generateKeyPairSync } from "node:crypto";
import { SignJWT } from "jose";
import { createApiHandler, createJwtVerifier, jwtConfigFromEnv, type ApiRequest } from "../src/index.js";

const ckeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
async function ctoken(claims: { tenant: string; counsellorId?: string; role?: string }): Promise<string> {
  return new SignJWT({ tenant: claims.tenant, counsellorId: claims.counsellorId ?? "counsellor-zz9", role: claims.role ?? "counsellor" })
    .setProtectedHeader({ alg: "RS256" }).setIssuedAt().setIssuer("https://counsellor.synthetic.test").setAudience("vc-counsellor").setExpirationTime(Math.floor(Date.now() / 1000) + 300).sign(ckeys.privateKey);
}
function counsellorWorld(enabled: (t: string) => boolean = () => true) {
  // The counsellor routes read the real clock for the waiting time, so the requests are written 30 minutes in the past.
  const w = world({ startMs: Date.now() - 30 * 60_000 });
  const verifier = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://counsellor.synthetic.test", VC_JWT_AUDIENCE: "vc-counsellor", VC_JWT_PUBLIC_KEY: ckeys.publicKey.export({ type: "spki", format: "pem" }).toString() }));
  const handler = createApiHandler({ verifier, dbForTenant: w.dbFor, graphForTenant: () => { throw new Error("no graph"); }, handoverEnabled: enabled, log: () => {} });
  const ask = async (method: string, path: string, token: string | undefined, body?: unknown) => {
    const req: ApiRequest = { method, url: path, headers: token ? { authorization: `Bearer ${token}` } : {}, readBody: async () => (body === undefined ? "" : JSON.stringify(body)) };
    const res = await handler(req);
    return Object.assign(res, { json: JSON.parse(res.body) });
  };
  return { ...w, ask };
}
test("counsellor: list, open, reply, close for this site only; other sites' requests look missing; off by default", async () => {
  const w = counsellorWorld();
  const mk = async (id: string, tenant: string, n: number) => (await call(w, "POST", `${base(id)}/requests`, { token: await tok(id, tenant), body: { requestKey: KEY(n), owner: own(id, tenant), parts: [{ key: "question", value: `Question ${n}` }] } })).json.request.requestId as string;
  const a1 = await mk("stu-1", "tenant-a", 1);
  const a2 = await mk("stu-2", "tenant-a", 2);
  const b1 = await mk("stu-1", "tenant-b", 3);
  const ca = await ctoken({ tenant: "tenant-a" });
  assert.equal((await w.ask("GET", "/v1/handover/requests", undefined)).status, 401);
  const stu = await tok();
  assert.equal((await w.ask("GET", "/v1/handover/requests", stu)).status, 401, "a student token is not a counsellor token");
  const list = await w.ask("GET", "/v1/handover/requests", ca);
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.requests.map((r: any) => r.requestId), [a2, a1]);
  assert.ok(list.json.requests.every((r: any) => r.status === "sent" && typeof r.excerpt === "string"));
  const seenCall = await w.ask("POST", `/v1/handover/requests/${a1}/seen`, ca);
  assert.equal(seenCall.json.request.status, "seen");
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/seen`, ca)).json.request.status, "seen");
  assert.equal((await w.ask("GET", `/v1/handover/requests/${b1}`, ca)).status, 404);
  assert.equal((await w.ask("POST", `/v1/handover/requests/${b1}/reply`, ca, { text: "hi" })).status, 404);
  assert.equal((await w.ask("POST", `/v1/handover/requests/${b1}/close`, ca)).status, 404);
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/reply`, ca, { text: "" })).status, 400);
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/reply`, ca, { text: "x", extra: 1 })).status, 400);
  const rep = await w.ask("POST", `/v1/handover/requests/${a1}/reply`, ca, { text: "<script>alert(1)</script> Try biology" });
  assert.equal(rep.status, 200);
  assert.equal(rep.json.request.reply.text, "<script>alert(1)</script> Try biology");
  assert.equal(rep.json.request.reply.counsellorId, "counsellor-zz9");
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/reply`, ca, { text: "again" })).status, 409);
  const detail = await w.ask("GET", `/v1/handover/requests/${a1}`, ca);
  assert.deepEqual(detail.json.request.history.map((h: any) => h.status), ["sent", "seen", "replied"]);
  assert.equal(detail.json.request.waitingMinutes, undefined);
  const waiting = await w.ask("GET", `/v1/handover/requests/${a2}`, ca);
  assert.ok(waiting.json.request.waitingMinutes >= 25, "a clear waiting time for a request still waiting");
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/close`, ca)).json.request.status, "closed");
  assert.equal((await w.ask("POST", `/v1/handover/requests/${a1}/close`, ca)).status, 409);
  // the unanswered request comes first, the closed one last; a status filter and a bad query
  const again = await w.ask("GET", "/v1/handover/requests?limit=1", ca);
  assert.equal(again.json.requests[0].requestId, a2);
  assert.ok(again.json.nextCursor);
  const next = await w.ask("GET", `/v1/handover/requests?limit=1&cursor=${again.json.nextCursor}`, ca);
  assert.equal(next.json.requests[0].requestId, a1);
  assert.equal((await w.ask("GET", "/v1/handover/requests?status=closed", ca)).json.requests.length, 1);
  for (const q of ["status=bogus", "limit=0", "limit=99", "cursor=not!a!cursor", "other=1"]) assert.equal((await w.ask("GET", `/v1/handover/requests?${q}`, ca)).status, 400, q);
  // the student sees the reply and the status through their own path
  const mine = await call(w, "GET", `${base("stu-1")}/requests`, { token: await tok("stu-1", "tenant-a") });
  assert.equal(mine.json.requests[0].status, "closed");
  assert.equal(mine.json.requests[0].reply.text, "<script>alert(1)</script> Try biology");
});

test("counsellor routes answer not_available when the site has the feature off (the default)", async () => {
  const w = counsellorWorld(() => false);
  const ca = await ctoken({ tenant: "tenant-a" });
  for (const [m, p, b] of [["GET", "/v1/handover/requests"], ["GET", "/v1/handover/requests/x1"], ["POST", "/v1/handover/requests/x1/seen"], ["POST", "/v1/handover/requests/x1/reply", { text: "a" }], ["POST", "/v1/handover/requests/x1/close"]] as const) {
    const res = await w.ask(m, p, ca, b);
    assert.equal(res.status, 404, p);
    assert.equal(res.json.error, "not_available");
  }
});

test("an admin-role counsellor token works too; an approver token does not", async () => {
  const w = counsellorWorld();
  assert.equal((await w.ask("GET", "/v1/handover/requests", await ctoken({ tenant: "tenant-a", role: "admin" }))).status, 200);
  assert.equal((await w.ask("GET", "/v1/handover/requests", await ctoken({ tenant: "tenant-a", role: "approver" }))).status, 403);
});

// ---------------------------------------------------------------------------
// 28 Dec fix round
// ---------------------------------------------------------------------------
import { crisisMessageFor } from "@vc/engine";

function worldWith(extra: Record<string, unknown>) {
  const { db, fakeDb } = createFakeDb();
  for (const spec of INDEX_PLAN.filter((i) => i.collection === COLLECTION_NAMES.handover_requests && i.unique)) {
    fakeDb.collection(COLLECTION_NAMES.handover_requests).declareUniqueIndex(Object.keys(spec.keys), spec.partialFilterExpression ? { partialFilterExpression: spec.partialFilterExpression } : {});
  }
  const clock = { ms: Date.now() - 30 * 60_000 };
  const dbFor = (t: string) => tenantScopedDb(db, t);
  const handler = createHandoverApi({ verifier: studentVerifier(), dbForTenant: dbFor, enabledForTenant: () => true, now: () => new Date((clock.ms += 1000)), nowMs: () => clock.ms, ...extra } as never);
  return { handler, fakeDb, dbFor, clock };
}

test("crisis words in the confirmed text: the request is stored, marked urgent, and the answer carries chat's crisis message in the student's language", async () => {
  const w = world();
  const en = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: [{ key: "question", value: "I want to kill myself, which course now?" }] } });
  assert.equal(en.status, 201);
  assert.equal(en.json.request.urgent, true);
  assert.equal(en.json.crisisMessage, crisisMessageFor("en", "student"));
  assert.equal(rows(w)[0]!.urgent, true);
  const hi = await call(w, "POST", `${base("stu-2")}/requests`, { token: await tok("stu-2"), body: { requestKey: KEY(2), owner: own("stu-2", "tenant-a"), parts: [{ key: "question", value: "mujhe jeena nahi hai" }] } });
  assert.equal(hi.status, 201);
  assert.equal(hi.json.request.urgent, true);
  assert.equal(hi.json.crisisMessage, crisisMessageFor("hi-Latn", "student"));
  const calm = await call(w, "POST", `${base("stu-3")}/requests`, { token: await tok("stu-3"), body: { requestKey: KEY(3), owner: own("stu-3", "tenant-a"), parts: PARTS } });
  assert.equal(calm.json.crisisMessage, undefined);
  assert.equal(calm.json.request.urgent, undefined);
});

test("an urgent request is first in the counsellor list and shown as urgent, even though it is newer or older", async () => {
  const w = counsellorWorld();
  const mk = async (id: string, n: number, value: string) => (await call(w, "POST", `${base(id)}/requests`, { token: await tok(id, "tenant-a"), body: { requestKey: KEY(n), owner: own(id), parts: [{ key: "question", value }] } })).json.request.requestId as string;
  const early = await mk("stu-1", 1, "Which course fits me?");
  const urgent = await mk("stu-2", 2, "I want to kill myself");
  const late = await mk("stu-3", 3, "Fees in Germany?");
  const ca = await ctoken({ tenant: "tenant-a" });
  const list = await w.ask("GET", "/v1/handover/requests", ca);
  assert.deepEqual(list.json.requests.map((r: any) => r.requestId), [urgent, late, early]);
  assert.equal(list.json.requests[0].urgent, true);
  assert.equal(list.json.requests[1].urgent, undefined);
  const seen = await w.ask("POST", `/v1/handover/requests/${urgent}/seen`, ca);
  assert.equal(seen.json.request.urgent, true);
  assert.equal((await w.ask("GET", "/v1/handover/requests", ca)).json.requests[0].requestId, urgent, "still first after it is seen");
});

test("a crisis check that fails does not lose the request", async () => {
  const { crisisInParts } = await import("../src/handover.js");
  assert.deepEqual(crisisInParts([{ value: undefined as unknown as string }]), { urgent: false });
});

test("the draft is built from an allow-list: goal, country, course, level, intake, budget, city come in; marks, grade, cgpa, health, caste, religion, income, parent never do", async () => {
  const w = world();
  const db = w.dbFor("tenant-a");
  await createChatThread(db, { studentId: "stu-1", textStored: true, threadId: "th-1" }, { now: new Date("2026-12-27T10:00:00Z") });
  const facts: Array<[string, string]> = [
    ["career_goal", "Become a nurse"], ["target_country", "Canada"], ["course_interest", "Nursing"], ["study_level", "Bachelor"], ["preferred_intake", "September 2027"], ["budget", "20 to 25 lakh"], ["city_preference", "Toronto"],
    ["marks_class_12", "88"], ["percentage", "91"], ["grade", "A"], ["cgpa", "8.9"], ["health_condition", "asthma"], ["caste", "x"], ["religion", "y"], ["family_income", "7 crore"], ["parent_occupation", "teacher"], ["hobby", "Chess"],
  ];
  for (const [key, value] of facts) {
    const f = await proposeProfileFact(db, { studentId: "stu-1", key, value, threadId: "th-1", turnId: "t-1" } as never, { now: new Date("2026-12-27T10:00:02Z") }).catch(() => undefined); // "grade" is refused as an account field
    if (f) await decideProfileFact(db, { studentId: "stu-1", factId: f.factId, action: "confirm" } as never, { now: new Date("2026-12-27T10:00:03Z") });
  }
  const res = await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok() });
  const all = JSON.stringify(res.json.parts);
  for (const bad of ["88", "91", "8.9", "asthma", "teacher", "Chess", "7 crore", "cgpa", "percentage", "religion", "caste"]) assert.ok(!all.includes(bad), bad);
  for (const good of ["Become a nurse", "Canada", "Nursing", "Bachelor", "September 2027", "20 to 25 lakh"]) assert.ok(all.includes(good), good);
  assert.ok(!all.includes("Toronto"), "only three point slots: level, intake and budget come before city");
  assert.ok(res.json.parts.filter((p: any) => p.key.startsWith("point_")).length <= 3);
});

test("the not-shared sentence is exact in every language: we do not add these, remove any you typed", () => {
  assert.match(HANDOVER_TEXTS.en.notShared, /do not add/);
  assert.match(HANDOVER_TEXTS.en.notShared, /remove/);
  assert.match(HANDOVER_TEXTS["hi-Latn"].notShared, /nahi jodte/);
  assert.match(HANDOVER_TEXTS.hi.notShared, /नहीं जोड़ते/);
});

test("invisible characters inside a typed number do not hide a phone number", async () => {
  const w = world();
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: [{ key: "question", value: "call 98765\u200b43210 or 98\u200d765 43\u200c210" }] } });
  assert.equal(res.status, 201);
  const stored = JSON.stringify(rows(w));
  assert.ok(!/98765|43210|98\\u|\u200b/.test(stored), stored);
  assert.ok(stored.includes("[PHONE]"));
});

test("a partner's server-key student, and a tenant the partner check names or cannot check, get not_available (fail closed)", async () => {
  const wp = worldWith({ isPartnerTenant: async () => true });
  const r1 = await call(wp, "GET", `${base("stu-1")}/preview`, { token: await tok() });
  assert.equal(r1.status, 404);
  assert.equal(r1.json.error, "not_available");
  const wt = worldWith({ isPartnerTenant: async () => { throw new Error("registry down"); } });
  assert.equal((await call(wt, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } })).status, 404);
  assert.equal(wt.fakeDb.collection(COLLECTION_NAMES.handover_requests).all().length, 0);
  const wf = worldWith({ isPartnerTenant: async () => false });
  assert.equal((await call(wf, "GET", `${base("stu-1")}/preview`, { token: await tok() })).status, 200);
  const wk = worldWith({ partners: { authenticate: async () => ({ partnerId: "tenant-a", name: "p", allowedOrigins: [] }) } });
  const pk = await call(wk, "GET", `${base("stu-1")}/preview`, { headers: { authorization: "Bearer vcp_srv_x", "x-vc-student-id": "stu-1" } });
  assert.notEqual(pk.status, 200, "a partner key never reaches the draft");
});

test("the sandbox site takes synthetic students only", async () => {
  const w = worldWith({ sandboxTenantId: "tenant-a" });
  const res = await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok("stu-1", "tenant-a") });
  assert.equal(res.status, 403);
  assert.equal(res.json.error, "sandbox_synthetic_only");
  assert.equal((await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok("stu-1", "tenant-b") })).status, 200);
});

test("a site that is off answers not_available even when the body is bad, and reads nothing", async () => {
  const w = world({ enabled: () => false });
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: "not json{" });
  assert.equal(res.status, 404);
  assert.equal(res.json.error, "not_available");
  const big = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: JSON.stringify({ pad: "x".repeat(20_000) }) });
  assert.equal(big.status, 404);
});

test("two creates at once with different keys: one is created, the other gets the open one back, one row", async () => {
  const w = world();
  const t = await tok();
  const [a, b] = await Promise.all([1, 2].map((n) => call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(n), owner: own(), parts: PARTS } })));
  assert.deepEqual([a!.json.outcome, b!.json.outcome].sort(), ["already_open", "created"]);
  assert.equal(a!.json.request.requestId, b!.json.request.requestId);
  assert.equal(rows(w).length, 1);
});

test("a counsellor reply racing the student's withdraw: exactly one wins, the other is told it changed, and the final state is that of the winner", async () => {
  const w = counsellorWorld();
  const made = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = made.json.request.requestId as string;
  const ca = await ctoken({ tenant: "tenant-a" });
  const [reply, withdraw] = await Promise.all([
    w.ask("POST", `/v1/handover/requests/${id}/reply`, ca, { text: "Try biology" }),
    call(w, "POST", `${base("stu-1")}/requests/${id}/withdraw`, { token: await tok(), body: {} }),
  ]);
  assert.deepEqual([reply.status, withdraw.status].sort(), [200, 409]);
  const final = rows(w)[0]!;
  assert.equal(final.status, reply.status === 200 ? "replied" : "withdrawn");
});

test("opening a request that is already seen, answered, or opened by two at once, is a 200 with the current request", async () => {
  const w = counsellorWorld();
  const made = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = made.json.request.requestId as string;
  const ca = await ctoken({ tenant: "tenant-a" });
  const both = await Promise.all([w.ask("POST", `/v1/handover/requests/${id}/seen`, ca), w.ask("POST", `/v1/handover/requests/${id}/seen`, ca)]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.ok(both.every((r) => r.json.request.status === "seen"));
  assert.equal(rows(w)[0]!.history.filter((h: any) => h.status === "seen").length, 1);
  await w.ask("POST", `/v1/handover/requests/${id}/reply`, ca, { text: "ok" });
  const late = await w.ask("POST", `/v1/handover/requests/${id}/seen`, ca);
  assert.equal(late.status, 200);
  assert.equal(late.json.request.status, "replied");
});

test("an admin's reply records the role and the id; never the word counsellor as an id", async () => {
  const w = counsellorWorld();
  const made = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = made.json.request.requestId as string;
  const rep = await w.ask("POST", `/v1/handover/requests/${id}/reply`, await ctoken({ tenant: "tenant-a", role: "admin", counsellorId: "admin-q7" }), { text: "ok" });
  assert.equal(rep.json.request.reply.byRole, "admin");
  assert.equal(rep.json.request.reply.counsellorId, "admin-q7");
  const direct = await moveHandover(w.dbFor("tenant-a"), { requestId: (await call(w, "POST", `${base("stu-2")}/requests`, { token: await tok("stu-2"), body: { requestKey: KEY(2), owner: own("stu-2", "tenant-a"), parts: PARTS } })).json.request.requestId, to: "replied", role: "counsellor", reply: { text: "x" } });
  assert.equal(direct.reply?.counsellorId, undefined);
});

test("28 Dec: the widget on the two sites can call the five student handover shapes (CORS path), and near misses are refused", async () => {
  const { isStudentChatPath, isCorsEligiblePath } = await import("../src/partners.js");
  for (const p of ["/v1/students/stu-1/handover/preview", "/v1/students/stu-1/handover/requests", "/v1/students/stu-1/handover/requests/r-1/withdraw", "/v1/students/stu-1/handover/requests/r-1/helped"]) {
    assert.equal(isStudentChatPath(p), true, p);
    assert.equal(isCorsEligiblePath(p), true, p);
  }
  for (const p of ["/v1/students/stu-1/handover", "/v1/students/stu-1/handover/", "/v1/students/stu-1/handover/preview/x", "/v1/students/stu-1/handover/requests/r-1", "/v1/students/stu-1/handover/requests/r-1/seen",
    "/v1/students/stu-1/handover/requests/r-1/withdraw/x", "/v1/students/stu-1/handoverx/preview", "/v1/students/stu-1/handover/requests//withdraw", "/v1/students/../handover/preview", "/v1/handover/requests", "/v1/handover/requests/r-1/reply",
    "/v1/students/stu-1/handover/Preview", "/v1/students/stu-1/handover/requests/r-1/helped/"]) {
    assert.equal(isStudentChatPath(p), false, p);
    assert.equal(isCorsEligiblePath(p), false, p);
  }
});

test("a counsellor action with a refused sign-in is a 401 and changes nothing", async () => {
  const w = counsellorWorld();
  const made = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const id = made.json.request.requestId as string;
  for (const [p, b] of [[`/v1/handover/requests/${id}/seen`, undefined], [`/v1/handover/requests/${id}/reply`, { text: "x" }], [`/v1/handover/requests/${id}/close`, undefined]] as const) {
    assert.equal((await w.ask("POST", p, "bad.token.value", b)).status, 401, p);
  }
  assert.equal(rows(w)[0]!.status, "sent");
});

// 28 Dec fix round 2
test("a crisis draft while a plain request is open: the open row is raised, the answer carries the crisis message, the counsellor sees the new text", async () => {
  const w = counsellorWorld();
  const t = await tok();
  const first = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  const ca = await ctoken({ tenant: "tenant-a" });
  await w.ask("POST", `/v1/handover/requests/${first.json.request.requestId}/seen`, ca);
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(2), owner: own(), parts: [{ key: "question", value: "I want to kill myself, call 98765 43210" }] } });
  assert.equal(res.status, 200);
  assert.equal(res.json.outcome, "already_open");
  assert.equal(res.json.request.requestId, first.json.request.requestId);
  assert.equal(res.json.request.urgent, true);
  assert.equal(res.json.crisisMessage, crisisMessageFor("en", "student"));
  const detail = await w.ask("GET", `/v1/handover/requests/${first.json.request.requestId}`, ca);
  assert.equal(detail.json.request.status, "sent");
  assert.equal(detail.json.request.urgent, true);
  const added = JSON.stringify(detail.json.request.additions);
  assert.ok(added.includes("kill myself") && added.includes("[PHONE]") && !added.includes("98765"), added);
  assert.equal((await w.ask("GET", "/v1/handover/requests", ca)).json.requests[0].urgent, true);
  // a calm second draft is still the old answer
  const calm = await call(w, "POST", `${base("stu-1")}/requests`, { token: t, body: { requestKey: KEY(3), owner: own(), parts: PARTS } });
  assert.equal(calm.json.outcome, "already_open");
  assert.equal(calm.json.crisisMessage, undefined);
});

test("crisis message language: Hinglish crisis words and the Hindi screen get their own language; English text on an English screen stays English", async () => {
  const { crisisInParts } = await import("../src/handover.js");
  for (const t of ["khudkushi karunga", "life khatam kar dunga", "mar jana chahta hu"]) assert.equal(crisisInParts([{ value: t }], "en").message, crisisMessageFor("hi-Latn", "student"), t);
  assert.equal(crisisInParts([{ value: "I want to kill myself" }], "hi").message, crisisMessageFor("hi", "student"));
  assert.equal(crisisInParts([{ value: "I want to kill myself" }], "hi-Latn").message, crisisMessageFor("hi-Latn", "student"));
  assert.equal(crisisInParts([{ value: "I want to kill myself" }], "en").message, crisisMessageFor("en", "student"));
  assert.equal(crisisInParts([{ value: "मैं मरना चाहता हूँ" }], "en").message, crisisMessageFor("hi", "student"));
});

test("a message lookup or language check that throws after the guard said crisis still marks the request urgent, with the fixed English line", async () => {
  const { crisisInParts } = await import("../src/handover.js");
  const { STUDENT_CRISIS_MESSAGE } = await import("@vc/engine");
  const boom = () => { throw new Error("lookup down"); };
  assert.deepEqual(crisisInParts([{ value: "I want to kill myself" }], "en", { messageFor: boom }), { urgent: true, message: STUDENT_CRISIS_MESSAGE });
  assert.deepEqual(crisisInParts([{ value: "I want to kill myself" }], "en", { detect: boom }), { urgent: true, message: STUDENT_CRISIS_MESSAGE });
  assert.match(STUDENT_CRISIS_MESSAGE, /\d{4}|helpline|Tele/i);
});

test("fullwidth digits do not hide a phone number; text with nothing to mask is kept as typed", async () => {
  const w = world();
  const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: [{ key: "question", value: "call ９８７６５４３２１０ please" }, { key: "goal", value: "Ｄoctor" }] } });
  assert.equal(res.status, 201);
  const stored = JSON.stringify(rows(w));
  assert.ok(!stored.includes("９８７６５") && !stored.includes("98765"), stored);
  assert.ok(stored.includes("[PHONE]"));
  assert.ok(stored.includes("Ｄoctor"), "visible text unchanged when nothing was masked");
});

// 28 Dec (review): words read for one student must never be stored for another when the host session changes under the page.
test("preview and list carry the caller's owner tag, the same for the same student and different for another student or site", async () => {
  const w = world();
  const a = await call(w, "GET", `${base("stu-1")}/preview`, { token: await tok() });
  const b = await call(w, "GET", `${base("stu-1")}/requests`, { token: await tok() });
  assert.match(a.json.owner, /^[0-9a-f]{16}$/);
  assert.equal(a.json.owner, own());
  assert.equal(b.json.owner, a.json.owner);
  assert.notEqual(own("stu-2"), own());
  assert.notEqual(own("stu-1", "tenant-b"), own());
});

test("a create for another owner is refused 409 owner_changed before anything is masked, counted or stored, even with crisis words", async () => {
  const w = world();
  for (const owner of [own("stu-2"), own("stu-1", "tenant-b"), "0000000000000000"]) {
    const res = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner, parts: [{ key: "question", value: "mujhe jeena nahi hai, call 9876543210" }] } });
    assert.equal(res.status, 409);
    assert.deepEqual(res.json, { error: "owner_changed" });
  }
  assert.equal(rows(w).length, 0);
  const noOwner = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), parts: PARTS } });
  assert.equal(noOwner.status, 400);
  assert.equal(rows(w).length, 0);
  const ok = await call(w, "POST", `${base("stu-1")}/requests`, { token: await tok(), body: { requestKey: KEY(1), owner: own(), parts: PARTS } });
  assert.equal(ok.status, 201);
  assert.equal(rows(w).length, 1);
});
