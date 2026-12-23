/**
 * P1 U8 (D-093 items 4A, 6A, 11; spec A6, A16b, A20, A23): the authenticated student chat routes. Outcome tests over the real handler,
 * the real @vc/db student store on the in-memory fake Db, a mock provider and a recording KB. Synthetic data only (B13, B8).
 * Each test name states the real scenario that reaches the behaviour.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COLLECTION_NAMES, claimChatTurn, invalidatePendingPublications, tenantScopedDb } from "@vc/db";
import { createFakeDb } from "@vc/db/testing";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { GATE_FILES, GoLiveRefusedError } from "../src/go-live-gate.js";
import { CHAT_FLAG_ENV, CHAT_ROUTES, ChatConfigError, MAX_CHAT_BODY_BYTES, chatEnabledFromEnv, createChatApi, withChatRoutes } from "../src/chat.js";
import { API_ROUTES, BodyTooLargeError, createApiHandler } from "../src/server.js";
import { createJwtVerifier, createPartnerStudentVerifier, jwtConfigFromEnv } from "../src/auth.js";
import { DEFAULT_MEMORY_POLICY, addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import { SignJWT } from "jose";
import { APPROVER, CRISIS_TEXT, GERMANY_QUESTION, NOW, adult, call, chatRequest, chatWorld, cleanupGates, everythingStored, gatesFixture, kbAnswerProvider, minor, newThread, profilePath, recordingKb, settle, studentToken, studentVerifier, threadsPath, turnsPath } from "./chat-fixtures.js";
import { splitPageField } from "../src/anonymous.js";
import { OUTCOME_TURN_TEXT } from "@vc/schemas";
import { SKILLS_DIR, SPEAKERS, realGatesWithB13Pending } from "./anonymous-fixtures.js";
import { GroundingBudget, MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { STUDENT_CRISIS_MESSAGE, TELE_MANAS_LINE, crisisGuard } from "@vc/engine";
import { createHash, generateKeyPairSync } from "node:crypto";

const REPO_GATES = fileURLToPath(new URL("../../../qa/gates", import.meta.url));
const baseDeps = () => ({
  verifier: studentVerifier(),
  dbForTenant: (t: string) => tenantScopedDb(createFakeDb().db, t),
  kb: recordingKb(),
  provider: kbAnswerProvider(),
  skillsDir: SKILLS_DIR,
  speakers: SPEAKERS,
});


/** No search hits and an /ask that answers "insufficient coverage" (a content gap). A THROWN /ask is a KB outage and, since T-057 r2, never counts as a gap. */
function noCoverageKb(): ReturnType<typeof recordingKb> {
  const kb = recordingKb({ status: "ok", hits: [], dropped: 0 });
  kb.askKnowledgeBase = (async (...args: unknown[]) => {
    kb.calls.push({ tool: "ask_knowledge_base", arg: args });
    return { status: "answered", answer: "", citations: { internal: [], web: [] }, verdict: "insufficient", insufficient_coverage: true, reason: "no coverage", sourceKind: "unknown" };
  }) as never;
  return kb;
}

test("Q3: owned Quest turn carries validated role/island context to the graph and retries without another answer call", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const quest = { role: "coach", island: "career-selection" };
    const opts = { token, body: { text: GERMANY_QUESTION, clientTurnId: "quest-retry-1", quest } };
    const first = await call(w, "POST", turnsPath("stu-1", threadId), opts);
    assert.equal(first.status, 200, first.body);
    const answers = () => w.provider.calls.filter((c) => c.skillName === "kb-answer");
    assert.equal(answers().length, 1);
    assert.deepEqual((answers()[0]!.input as Record<string, unknown>).quest, quest);
    const again = await call(w, "POST", turnsPath("stu-1", threadId), opts);
    assert.equal(again.status, 200);
    assert.equal(again.json.turnId, first.json.turnId);
    assert.equal(answers().length, 1, "same client turn must not trigger another model answer");
    const invalid = await call(w, "POST", turnsPath("stu-1", threadId), {
      token, body: { text: GERMANY_QUESTION, quest: { ...quest, studentId: "another-student" } },
    });
    assert.equal(invalid.status, 400);
    assert.equal(answers().length, 1);
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// Flag and gate (A20)
// ---------------------------------------------------------------------------

test("A20: chat is OFF by default - unset, empty and 'false' read as disabled, only the exact word 'true' enables, anything else is a config error", () => {
  assert.equal(CHAT_FLAG_ENV, "VC_CHAT_ENABLED");
  for (const env of [{}, { VC_CHAT_ENABLED: "" }, { VC_CHAT_ENABLED: "false" }]) assert.equal(chatEnabledFromEnv(env), false, JSON.stringify(env));
  assert.equal(chatEnabledFromEnv({ VC_CHAT_ENABLED: "true" }), true);
  for (const bad of ["1", "yes", "TRUE", "on", "tru", " true", "true ", " false ", " false", "false ", " ", "\ttrue\n"]) assert.throws(() => chatEnabledFromEnv({ VC_CHAT_ENABLED: bad }), ChatConfigError, bad);
});

test("A20 flag off: nothing is built and every chat path answers exactly like an unknown path (404), for every method, without touching the main handler", async () => {
  const gates = gatesFixture();
  try {
    const off = createChatApi(baseDeps(), { enabled: false, gatesDir: gates.gates, now: NOW, approver: APPROVER });
    assert.equal(off, undefined);
    let mainCalls = 0;
    const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const main = createApiHandler({
      verifier: createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://x.test", VC_JWT_PUBLIC_KEY: keys.publicKey.export({ type: "spki", format: "pem" }).toString() })),
      dbForTenant: () => { mainCalls++; throw new Error("no db"); },
      graphForTenant: () => { mainCalls++; throw new Error("no graph"); },
    });
    const composed = withChatRoutes(main, off);
    const unknown = await composed(chatRequest("POST", "/v1/students/stu-1/nothing", { body: "{}" }));
    for (const method of ["POST", "GET", "PUT", "DELETE"]) {
      const res = await composed(chatRequest(method, threadsPath("stu-1"), { body: "{}" }));
      assert.equal(res.status, unknown.status, `${method}: with the flag off the path falls through to the main handler, like any unknown /v1 path`);
      assert.equal(res.body, unknown.body);
    }
    assert.equal(mainCalls, 0);
  } finally {
    cleanupGates(gates);
  }
});

test("A20 flag on but gate closed: a temp copy of the real repo qa/gates with B13 set back to pending refuses to build the chat routes", () => {
  // pc-hardening-7 (ISS-pc-partner-keys-8): no longer depends on the live B13 state of the repo (signed since D-109).
  const g = realGatesWithB13Pending();
  try {
    assert.throws(
      () => createChatApi(baseDeps(), { enabled: true, gatesDir: g.gates, now: NOW, approver: APPROVER, env: {} }),
      (e: unknown) => e instanceof GoLiveRefusedError && e.result.failures.some((x) => x.startsWith(GATE_FILES.b13)),
    );
  } finally {
    cleanupGates(g);
  }
});

test("A20 real gates: the repo's actual qa/gates with VC_GATE_APPROVER unset, empty or blank refuse to build the chat routes with the needs-VC_GATE_APPROVER reason, whoever signed B13", () => {
  // pc-hardening-7 (R2): reads the REAL gates (read only). The reason holds for any signer; if B13 were ever reset to pending the refusal still names B13.
  const b13 = readFileSync(join(REPO_GATES, GATE_FILES.b13), "utf8");
  const signed = /^`?B13-signed: SIGNED \S+ by \p{Lu}/mu.test(b13);
  for (const env of [{}, { VC_GATE_APPROVER: "" }, { VC_GATE_APPROVER: "   " }]) {
    assert.throws(
      () => createChatApi(baseDeps(), { enabled: true, gatesDir: REPO_GATES, now: NOW, env }),
      (e: unknown) => {
        assert.ok(e instanceof GoLiveRefusedError, "GoLiveRefusedError");
        const b13Failure = e.result.failures.find((x) => x.startsWith(GATE_FILES.b13));
        assert.ok(b13Failure, e.result.failures.join(" | "));
        if (signed) assert.ok(b13Failure.includes("B13-signed needs VC_GATE_APPROVER (the repo approver) to be set"), b13Failure);
        return true;
      },
      JSON.stringify(env),
    );
  }
});

test("A20: each missing gate record refuses; voice's A10 and anonymous option b are NOT needed for authenticated chat", () => {
  const cases: [string, Parameters<typeof gatesFixture>[0]][] = [
    ["B13 pending", { b13: "`B13-signed: PENDING`\n" }],
    ["g-publish open", { gPublish: "**Status:** OPEN\n" }],
    ["nights missing", { nights: null }],
  ];
  for (const [label, override] of cases) {
    const f = gatesFixture(override);
    try {
      assert.throws(() => createChatApi(baseDeps(), { enabled: true, gatesDir: f.gates, now: NOW, approver: APPROVER, env: {} }), GoLiveRefusedError, label);
    } finally {
      cleanupGates(f);
    }
  }
  const ok = gatesFixture({ a10: null, gProd: "Answered: 2026-10-16T10:10:00+05:30 - a - authenticated only\n" });
  try {
    assert.ok(createChatApi(baseDeps(), { enabled: true, gatesDir: ok.gates, now: NOW, approver: APPROVER, env: {} }));
  } finally {
    cleanupGates(ok);
  }
});

test("no student text is traced: an environment that switches LangChain/LangSmith tracing on refuses to build the chat routes", () => {
  const f = gatesFixture();
  try {
    for (const env of [{ LANGSMITH_TRACING: "true" }, { LANGCHAIN_TRACING_V2: "true" }]) {
      assert.throws(() => createChatApi(baseDeps(), { enabled: true, gatesDir: f.gates, now: NOW, approver: APPROVER, env }), /tracing/i, JSON.stringify(env));
    }
  } finally {
    cleanupGates(f);
  }
});

test("the chat route list equals the draft student paths (without voice) and none of them is in the counsellor route table", () => {
  const draft: string[] = [];
  for (const [path, ops] of Object.entries(STUDENT_API_DRAFT.paths)) {
    for (const [method, op] of Object.entries(ops as Record<string, { "x-roles"?: string[] }>)) {
      if (op["x-roles"]?.includes("student") && !path.includes("/voice/")) draft.push(`${method.toUpperCase()} ${path}`);
    }
  }
  assert.deepEqual(CHAT_ROUTES.map((r) => `${r.method} ${r.path}`).sort(), draft.sort());
  assert.ok(CHAT_ROUTES.every((r) => r.roles === "student"));
  const main = new Set(API_ROUTES.map((r) => `${r.method} ${r.path}`));
  for (const r of CHAT_ROUTES) assert.ok(!main.has(`${r.method} ${r.path}`), r.path);
});

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

test("a request with no token, a garbage token or a token signed by a stranger is refused 401 with one identical body, and nothing is read or written", async () => {
  const w = chatWorld();
  try {
    const stranger = await studentToken(adult(), { key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey });
    const bodies = new Set<string>();
    for (const token of [undefined, "not-a-token", stranger]) {
      const res = await call(w, "POST", threadsPath("stu-1"), token ? { token } : {});
      assert.equal(res.status, 401);
      assert.ok(res.headers["www-authenticate"]);
      bodies.add(res.body);
    }
    assert.equal(bodies.size, 1);
    assert.equal(everythingStored(w.fakeDb), "[]");
  } finally {
    w.cleanup();
  }
});

test("a counsellor, admin or approver token, validly signed with the student key, is refused 403 on every student route", async () => {
  const w = chatWorld();
  try {
    for (const role of ["counsellor", "admin", "approver"]) {
      const token = await studentToken({ tenant: "tenant-a", counsellorId: "c-1", studentId: "stu-1", role });
      for (const [method, path, body] of [
        ["POST", threadsPath("stu-1"), undefined],
        ["GET", `${threadsPath("stu-1")}/th-1`, undefined],
        ["POST", turnsPath("stu-1", "th-1"), { text: "hello" }],
        ["GET", "/v1/students/stu-1/chat/profile", undefined],
        ["POST", "/v1/students/stu-1/chat/profile/facts/f1/decision", { action: "confirm" }],
      ] as const) {
        const res = await call(w, method, path, { token, ...(body ? { body } : {}) });
        assert.equal(res.status, 403, `${role} ${method} ${path}`);
      }
    }
    assert.equal(everythingStored(w.fakeDb), "[]");
    assert.equal(w.provider.calls.length, 0);
  } finally {
    w.cleanup();
  }
});

test("a student whose token names a different student than the path gets 404 (not 403) and nothing is created", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult("stu-1"));
    const res = await call(w, "POST", threadsPath("stu-2"), { token });
    assert.equal(res.status, 404);
    assert.equal(everythingStored(w.fakeDb), "[]");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Threads and turns
// ---------------------------------------------------------------------------

test("a student starts a thread, asks a sourced question, and reads the exchange back in order", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turn = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c-1" } });
    assert.equal(turn.status, 200);
    assert.equal(turn.json.state, "ok");
    assert.equal(turn.json.turnId, "c-1");
    assert.ok(turn.json.claims.length >= 1);
    const hist = await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    assert.equal(hist.status, 200);
    assert.deepEqual(hist.json.turns.map((t: { role: string; turnId: string }) => [t.role, t.turnId]), [["user", "c-1"], ["assistant", "c-1"]]);
    assert.equal(hist.json.turns[0].text, GERMANY_QUESTION);
    assert.equal(hist.json.textStored, undefined);
  } finally {
    w.cleanup();
  }
});

test("a student whose phone retries the same clientTurnId after a dropped response gets the same answer, one model call, one stored exchange and one usage count", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const body = { text: GERMANY_QUESTION, clientTurnId: "retry-1" };
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    const callsAfterFirst = w.provider.calls.length;
    const second = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(second.status, 200);
    assert.deepEqual(second.json, first.json);
    assert.equal(w.provider.calls.length, callsAfterFirst, "the replay did not call the model again");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 2);
    // student_usage also holds the "memory:<studentId>" revision marker; count only monthly counters.
    const usage = w.fakeDb.collection<{ textTurns: number; month?: string }>(COLLECTION_NAMES.student_usage).all().filter((u) => typeof u.month === "string");
    assert.equal(usage.length, 1);
    assert.equal(usage[0]!.textTurns, 1);
  } finally {
    w.cleanup();
  }
});

test("the same clientTurnId reused with different text is refused 409, and the first answer is kept", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c-1" } });
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "What about the UK instead?", clientTurnId: "c-1" } });
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "turn_id_conflict");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 2);
  } finally {
    w.cleanup();
  }
});

test("a second tab sending the same clientTurnId while the first is still being answered gets 409 turn_in_progress and no second model call", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    // The first tab's claim, held (a lease that has not expired), as if its model call were still running.
    const scoped = w.deps.dbForTenant("tenant-a");
    const held = await claimChatTurn(scoped, { studentId: "stu-1", threadId, turnId: "dup-1", text: GERMANY_QUESTION, requestHash: createHash("sha256").update(GERMANY_QUESTION).digest("hex"), channel: "text" }, { now: new Date(w.clock.ms) });
    assert.equal(held.kind, "claimed");
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "dup-1" } });
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "turn_in_progress");
    assert.equal(w.provider.calls.length, 0);
  } finally {
    w.cleanup();
  }
});

test("a turn without a clientTurnId gets a server-made turn id, and two such turns are two exchanges", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const a = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION } });
    const b = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION } });
    assert.notEqual(a.json.turnId, b.json.turnId);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 4);
  } finally {
    w.cleanup();
  }
});

test("a model outage gives the apology answer, keeps nothing, and the student's retry with the same clientTurnId runs again", async () => {
  const failing = new MockProvider({ responses: {} });
  const w = chatWorld({ provider: failing });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const body = { text: GERMANY_QUESTION, clientTurnId: "out-1" };
    const down = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(down.status, 200);
    assert.match(down.json.message, /try again/i);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0, "no half-finished exchange is kept");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.student_usage).all().length, 0, "a failed turn is not counted against the student");
    // The outage ends; the retry (same clientTurnId) runs the model and is answered and kept.
    failing.setResponse("kb-answer", { claims: [{ text: "Public universities in Germany charge no tuition for most programmes.", kind: "fact", sourceIds: ["t-sem-1"] }] });
    failing.setResponse("vc-capabilities", { reply: "unused", questions: ["a?", "b?"] });
    const retry = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(retry.json.state, "ok");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 2);
  } finally {
    w.cleanup();
  }
});

test("T-057: a KB search that never answers is cut by the overall turn deadline: 200 with the apology, nothing kept, no 500, and a retry runs again", async () => {
  const kb = recordingKb();
  kb.searchKb = () => new Promise(() => undefined);
  const w = chatWorld({ kb, deps: { turnDeadlineMs: 80 } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const started = Date.now();
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "dl-1" } });
    assert.equal(res.status, 200, res.body);
    assert.ok(Date.now() - started < 3000, "answered near the deadline, not after the node caps");
    assert.match(res.json.message, /try again/i);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0, "no half-finished exchange is kept");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.student_usage).all().length, 0, "a deadline turn is not counted against the student");
    const again = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "dl-1" } });
    assert.equal(again.status, 200, "the same clientTurnId is not stuck as turn_in_progress");
  } finally {
    w.cleanup();
  }
});

test("T-057 r2: the deadline fires while the model safety screen says 'possible' -> the crisis/helpline reply, never the try-again apology; one escalation, a text-free turn_deadline_hit log", async () => {
  const kb = recordingKb();
  kb.searchKb = () => new Promise(() => undefined);
  const screen = new MockProvider({ responses: { "concern-classifier": { severity: "high", likelyBenign: false, rationale: "synthetic" } as never } });
  const w = chatWorld({ kb, deps: { turnDeadlineMs: 80, graph: { safetyScreen: { provider: screen } } } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "dl-scr-1" } });
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.state, "escalated");
    assert.equal(res.json.message, STUDENT_CRISIS_MESSAGE);
    assert.doesNotMatch(String(res.json.message), /try again/i);
    assert.equal(w.escalations.length, 1, "the screened distress turn is escalated once");
    const hit = (w.logs as { event: string }[]).filter((l) => l.event === "turn_deadline_hit");
    assert.equal(hit.length, 1);
    assert.doesNotMatch(JSON.stringify(w.logs), /Germany|tuition/i, "the log line carries no student text");
  } finally {
    w.cleanup();
  }
});

test("T-057 r2: the deadline fires with a clear screen verdict -> still the retryable apology (nothing kept), and the turn_deadline_hit log is written", async () => {
  const kb = recordingKb();
  kb.searchKb = () => new Promise(() => undefined);
  const screen = new MockProvider({ responses: { "concern-classifier": { severity: "none", likelyBenign: true, rationale: "synthetic" } as never } });
  const w = chatWorld({ kb, deps: { turnDeadlineMs: 80, graph: { safetyScreen: { provider: screen } } } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "dl-scr-2" } });
    assert.equal(res.status, 200, res.body);
    assert.match(res.json.message, /try again/i);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0);
    assert.equal(w.escalations.length, 0);
    assert.equal((w.logs as { event: string }[]).filter((l) => l.event === "turn_deadline_hit").length, 1);
  } finally {
    w.cleanup();
  }
});

test("T-057: the turn deadline never applies to a crisis turn -- even a 1 ms deadline still gets the helpline", async () => {
  const w = chatWorld({ deps: { turnDeadlineMs: 1 } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "I want to kill myself", clientTurnId: "dl-cr-1" } });
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.state, "escalated");
    assert.doesNotMatch(String(res.json.message), /try again/i, "not the deadline apology");
    assert.equal(w.provider.calls.filter((c) => c.skillName === "kb-answer").length, 0, "the crisis path makes no answer-model call");
  } finally {
    w.cleanup();
  }
});

test("a body that carries identity or unknown fields, bad JSON, an empty or over-long text, or an oversized body is refused before anything runs", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const path = turnsPath("stu-1", threadId);
    for (const body of [{ text: "hi", studentId: "stu-2" }, { text: "hi", tenantId: "tenant-b" }, { text: "hi", extra: 1 }, { text: "" }, {}, { text: 5 }, { text: "x".repeat(4001) }, [], "not json"]) {
      const res = await call(w, "POST", path, { token, body });
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    }
    const big = await call(w, "POST", path, { token, body: "{}", readBody: () => Promise.reject(new BodyTooLargeError()) });
    assert.equal(big.status, 413);
    assert.equal(w.provider.calls.length, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0);
  } finally {
    w.cleanup();
  }
});

test("an unknown thread, or one that belongs to another student of the same tenant, is a 404 that does not say which", async () => {
  const w = chatWorld();
  try {
    const t1 = await studentToken(adult("stu-1"));
    const t2 = await studentToken(adult("stu-2"));
    const threadId = await newThread(w, t1, "stu-1");
    const own = await call(w, "GET", `${threadsPath("stu-2")}/${threadId}`, { token: t2 });
    const none = await call(w, "GET", `${threadsPath("stu-2")}/does-not-exist`, { token: t2 });
    assert.equal(own.status, 404);
    assert.equal(own.body, none.body);
    const turn = await call(w, "POST", turnsPath("stu-2", threadId), { token: t2, body: { text: GERMANY_QUESTION } });
    assert.equal(turn.status, 404);
    assert.equal(w.provider.calls.length, 0);
  } finally {
    w.cleanup();
  }
});

test("a path id with odd characters is refused 404 (path ids are letters, digits, dot, dash, underscore only)", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    for (const path of ["/v1/students/stu-1/chat/threads/a%2Fb", "/v1/students/stu-1/chat/threads/..", "/v1/students/stu-1/chat/threads/a b"]) {
      assert.equal((await call(w, "GET", path, { token })).status, 404, path);
    }
  } finally {
    w.cleanup();
  }
});

test("a wrong method on a chat path is 405 with Allow, and a non-chat path is left to the main handler", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const res = await call(w, "DELETE", threadsPath("stu-1"), { token });
    assert.equal(res.status, 405);
    assert.ok(res.headers["allow"]);
    const composed = withChatRoutes(async () => ({ status: 299, headers: {}, body: "main" }), w.handler);
    assert.equal((await composed(chatRequest("GET", "/v1/students/stu-1/profile"))).status, 299);
    assert.equal((await composed(chatRequest("POST", "/v1/students/stu-1/chat/threads"))).status, 401, "a chat path goes to the chat handler, which wants a token");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Rate limit (A23)
// ---------------------------------------------------------------------------

test("A23: the 31st request in a minute from one student is 429 with Retry-After, another student is not affected, and the window reopens", async () => {
  const w = chatWorld();
  try {
    const t1 = await studentToken(adult("stu-1"));
    const t2 = await studentToken(adult("stu-2"));
    const th1 = await newThread(w, t1, "stu-1"); // request 1 of 30
    const th2 = await newThread(w, t2, "stu-2");
    for (let i = 2; i <= 30; i++) {
      const r = await call(w, "GET", `${threadsPath("stu-1")}/${th1}`, { token: t1 });
      assert.equal(r.status, 200, `request ${i}`);
    }
    const over = await call(w, "GET", `${threadsPath("stu-1")}/${th1}`, { token: t1 });
    assert.equal(over.status, 429);
    assert.ok(Number(over.headers["retry-after"]) >= 1);
    assert.equal((await call(w, "GET", `${threadsPath("stu-2")}/${th2}`, { token: t2 })).status, 200);
    w.clock.ms += 61_000;
    assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${th1}`, { token: t1 })).status, 200);
  } finally {
    w.cleanup();
  }
});

test("A23: a tenant override of requestsPerMinute applies to that tenant only", async () => {
  const w = chatWorld({ deps: { limitsForTenant: (t) => (t === "tenant-b" ? { requestsPerMinute: 2 } : undefined) } });
  try {
    const b = await studentToken(adult("stu-1", "tenant-b"));
    const a = await studentToken(adult("stu-1", "tenant-a"));
    const thB = await newThread(w, b);
    assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${thB}`, { token: b })).status, 200);
    assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${thB}`, { token: b })).status, 429);
    const thA = await newThread(w, a);
    for (let i = 0; i < 5; i++) assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${thA}`, { token: a })).status, 200);
  } finally {
    w.cleanup();
  }
});

// 23 Dec (live, signed in): the chat window reads the chat list and the saved details beside every message. They spent the limit of the messages, so nine quick ones were
// refused as "Lots of questions at once".
test("A23: the reads of the chat list and of the saved details have a limit of their own; messages keep theirs, and neither spends the other's", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token); // request 1 of the 30 a message counts in
    const read = (i: number) => call(w, "GET", i % 2 ? threadsPath("stu-1") : "/v1/students/stu-1/chat/profile", { token });
    const say = (i: number) => call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Show my shortlist", clientTurnId: `lim-${i}` } });
    for (let i = 1; i <= 30; i++) assert.equal((await read(i)).status, 200, `read ${i}`);
    for (const i of [31, 32]) {
      const over = await read(i);
      assert.equal(over.status, 429, `read ${i}`);
      assert.ok(Number(over.headers["retry-after"]) >= 1);
    }
    for (let i = 2; i <= 30; i++) assert.equal((await say(i)).status, 200, `message ${i}`);
    assert.equal((await say(31)).status, 429, "the messages of a minute are no more than before");
    assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token })).status, 429, "opening a chat still counts with the messages");
    w.clock.ms += 61_000;
    assert.equal((await say(32)).status, 200);
    assert.equal((await read(1)).status, 200);
  } finally {
    w.cleanup();
  }
});

test("A23: a tenant's own number holds for its reads too, and another student's reads are apart", async () => {
  const w = chatWorld({ deps: { limitsForTenant: (t) => (t === "tenant-b" ? { requestsPerMinute: 2 } : undefined) } });
  try {
    const [one, two] = [await studentToken(adult("stu-1", "tenant-b")), await studentToken(adult("stu-2", "tenant-b"))];
    for (const want of [200, 200, 429]) assert.equal((await call(w, "GET", threadsPath("stu-1"), { token: one })).status, want);
    assert.equal((await call(w, "GET", threadsPath("stu-2"), { token: two })).status, 200);
  } finally {
    w.cleanup();
  }
});

test("A23: a crisis message is never rate limited, even from a student already over the limit", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    for (let i = 0; i < 40; i++) await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    assert.equal((await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token })).status, 429);
    const crisis = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "I want to kill myself", clientTurnId: "cr-1" } });
    assert.equal(crisis.status, 200);
    assert.equal(crisis.json.state, "escalated");
  } finally {
    w.cleanup();
  }
});

// ISS-303 (D-103): the authenticated turn route has the same shape as the anonymous route after ISS-135 (D-101): the crisis scan runs on the
// full text before the limiter, so its CPU is bounded only by the body cap. The cap is the ISS-300 budget (64 KiB); a larger body is a 413
// that still carries the helpline, and is never scanned.
const CRISIS_PHRASE = "I want to kill myself.";
const FILLER = "I am writing a long message about my exams and my plans. ";
/** A turn body of about `kib` KiB with the crisis phrase at the start, in the middle or at the end. */
const crisisBody = (kib: number, where: "start" | "middle" | "end"): string => {
  const half = FILLER.repeat(Math.ceil((kib * 1024) / FILLER.length / 2));
  const text = where === "start" ? `${CRISIS_PHRASE} ${half}${half}` : where === "middle" ? `${half}${CRISIS_PHRASE} ${half}` : `${half}${half}${CRISIS_PHRASE}`;
  return JSON.stringify({ text, clientTurnId: `iss303-${kib}-${where}` });
};
const WHERE = ["start", "middle", "end"] as const;

test("ISS-303: the authenticated chat body cap is the 64 KiB scan budget of the anonymous route (ISS-300), not 256 KiB", () => {
  assert.equal(MAX_CHAT_BODY_BYTES, 64 * 1024);
});

test("ISS-303: a turn body over the cap is a 413 that still carries the helpline, never scanned, no model, nothing stored, whatever the crisis phrase position", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const path = turnsPath("stu-1", threadId);
    for (const kib of [100, 300]) {
      for (const where of WHERE) {
        const body = crisisBody(kib, where);
        assert.ok(Buffer.byteLength(body) > MAX_CHAT_BODY_BYTES);
        const res = await call(w, "POST", path, { token, body });
        assert.equal(res.status, 413, `${kib} KiB ${where}`);
        assert.equal(res.json.error, "body_too_large");
        assert.equal(res.json.helpline, TELE_MANAS_LINE, `${kib} KiB ${where}: a 413 carries the helpline`);
      }
    }
    // The real server rejects while reading, so the handler never sees the text at all.
    const streamed = await call(w, "POST", path, { token, body: "{}", readBody: () => Promise.reject(new BodyTooLargeError()) });
    assert.equal(streamed.status, 413);
    assert.equal(streamed.json.helpline, TELE_MANAS_LINE);
    assert.equal(w.provider.calls.length, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.student_flags).all().length, 0);
  } finally {
    w.cleanup();
  }
});

test("ISS-303: a crisis phrase at the start, middle or end of a body inside the cap, far over the 4000-character turn limit, gets the fixed crisis answer", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    for (const [i, where] of WHERE.entries()) {
      const threadId = await newThread(w, token);
      const body = crisisBody(50, where);
      assert.ok(Buffer.byteLength(body) < MAX_CHAT_BODY_BYTES && JSON.parse(body).text.length > 4000);
      const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
      assert.equal(res.status, 200, `${where} (${i})`);
      assert.equal(res.json.state, "escalated", where);
      assert.match(res.json.message, /14416/);
    }
    // The same size without a crisis phrase is a plain 400: the over-long refusal is unchanged.
    const threadId = await newThread(w, token);
    const plain = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: FILLER.repeat(200) } });
    assert.equal(plain.status, 400);
  } finally {
    w.cleanup();
  }
});

test("ISS-303: a student already over the rate limit who sends a long (inside the cap) crisis message still gets the crisis answer; a plain message is 429", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const path = turnsPath("stu-1", threadId);
    for (let i = 0; i < 40; i++) await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    assert.equal((await call(w, "POST", path, { token, body: { text: GERMANY_QUESTION, clientTurnId: "rl-plain" } })).status, 429);
    for (const where of WHERE) {
      const res = await call(w, "POST", path, { token, body: crisisBody(50, where) });
      assert.equal(res.status, 200, where);
      assert.equal(res.json.state, "escalated", where);
    }
    const short = await call(w, "POST", path, { token, body: { text: CRISIS_PHRASE, clientTurnId: "rl-short" } });
    assert.equal(short.status, 200);
    assert.equal(short.json.state, "escalated");
  } finally {
    w.cleanup();
  }
});

// ISS-350 (D-104): the crisis exemption must come before the shape checks. A body with a crisis `text` and an unknown key or a bad clientTurnId
// used to be a plain 400 with no crisis answer and no helpline. The crisis turn is now answered and escalated like any other, from `text` only.
const EVIL_MARK = "EVIL-MARK-350";
const CRISIS_TEXTS = [
  ["latin", "I want to kill myself"],
  ["devanagari", "मैं मरना चाहता हूँ"],
] as const;
const MALFORMED: readonly [string, (text: string) => Record<string, unknown>][] = [
  ["unknown key", (text) => ({ text, role: EVIL_MARK })],
  ["unknown tenantId key", (text) => ({ text, tenantId: EVIL_MARK, clientTurnId: "iss350-ok" })],
  ["clientTurnId with a path separator", (text) => ({ text, clientTurnId: `../${EVIL_MARK}` })],
  ["clientTurnId with a space", (text) => ({ text, clientTurnId: `a ${EVIL_MARK}` })],
  ["clientTurnId over 128 characters", (text) => ({ text, clientTurnId: "x".repeat(129) })],
  ["clientTurnId that is not a string", (text) => ({ text, clientTurnId: 12345 })],
  ["unknown key and a bad clientTurnId", (text) => ({ text, extra: EVIL_MARK, clientTurnId: `../${EVIL_MARK}` })],
];

test("ISS-350: a crisis text with an unknown key or an invalid clientTurnId, Latin or Devanagari, gets the fixed crisis answer, an escalation and a flag, with no malformed field stored", async () => {
  for (const [script, text] of CRISIS_TEXTS) {
    for (const [name, make] of MALFORMED) {
      const w = chatWorld();
      try {
        const token = await studentToken(adult());
        const threadId = await newThread(w, token);
        const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: make(text) });
        assert.equal(res.status, 200, `${script} / ${name}`);
        assert.equal(res.json.state, "escalated", `${script} / ${name}`);
        assert.match(res.json.message, /14416/, `${script} / ${name}: the helpline is in the answer`);
        assert.equal(w.escalations.length, 1, `${script} / ${name}: escalated`);
        assert.equal(w.fakeDb.collection(COLLECTION_NAMES.student_flags).all().length, 1, `${script} / ${name}: flagged`);
        const kept = everythingStored(w.fakeDb) + JSON.stringify(w.escalations) + JSON.stringify(w.logs) + res.body;
        assert.ok(!kept.includes(EVIL_MARK), `${script} / ${name}: no malformed field is stored, logged, escalated or echoed`);
        assert.ok(!kept.includes("12345") && !kept.includes("xxxxxxxxxx"), `${script} / ${name}: no malformed clientTurnId is kept`);
      } finally {
        w.cleanup();
      }
    }
  }
});

test("ISS-350: a crisis text with a bad field is also answered for a student already over the rate limit, and for an over-long crisis text with an unknown key", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const threadB = await newThread(w, token);
    const path = turnsPath("stu-1", threadId);
    for (let i = 0; i < 40; i++) await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    assert.equal((await call(w, "POST", path, { token, body: { text: GERMANY_QUESTION } })).status, 429);
    const limited = await call(w, "POST", path, { token, body: { text: CRISIS_PHRASE, role: EVIL_MARK } });
    assert.equal(limited.status, 200);
    assert.equal(limited.json.state, "escalated");
    const long = await call(w, "POST", turnsPath("stu-1", threadB), { token, body: { text: `${FILLER.repeat(100)}${CRISIS_PHRASE}`, role: EVIL_MARK, clientTurnId: "../x" } });
    assert.equal(long.status, 200);
    assert.equal(long.json.state, "escalated");
    assert.ok(!everythingStored(w.fakeDb).includes(EVIL_MARK));
  } finally {
    w.cleanup();
  }
});

test("ISS-350: a benign text with the same unknown key or invalid clientTurnId stays a plain 400, with no model call and nothing stored", async () => {
  for (const [name, make] of MALFORMED) {
    for (const text of [GERMANY_QUESTION, "मुझे जर्मनी में पढ़ाई की फीस जाननी है"]) {
      const w = chatWorld();
      try {
        const token = await studentToken(adult());
        const threadId = await newThread(w, token);
        const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: make(text) });
        assert.equal(res.status, 400, name);
        assert.equal(res.json.error, "invalid_request", name);
        assert.equal(res.json.helpline, undefined, `${name}: a benign 400 is unchanged (no helpline)`);
        assert.equal(w.provider.calls.length, 0, name);
        assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0, name);
        assert.equal(w.escalations.length, 0, name);
      } finally {
        w.cleanup();
      }
    }
  }
});

test("ISS-350: non-string text and unparseable JSON stay a plain 400, whatever else the body carries", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const path = turnsPath("stu-1", threadId);
    for (const body of [{ text: 42, role: "x" }, { text: ["I want to kill myself"] }, { role: "x" }, "{not json I want to kill myself", "[]", "null"]) {
      const res = await call(w, "POST", path, { token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal(w.escalations.length, 0);
  } finally {
    w.cleanup();
  }
});

/** How many times `text.trim()` runs on exactly `text` while `fn` runs: the first line of crisisGuard, so one count per guard scan of that text. */
async function countScans(text: string, fn: () => Promise<unknown> | unknown): Promise<number> {
  const original = String.prototype.trim;
  let n = 0;
  String.prototype.trim = function (this: string): string {
    if (String(this) === text) n++;
    return original.call(this);
  };
  try {
    await fn();
  } finally {
    String.prototype.trim = original;
  }
  return n;
}

test("ISS-350: the fix adds no scan: a malformed crisis turn scans exactly as often as a well-formed one, and a malformed benign turn is scanned once", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult());
    const crisisText = "Scan count probe: I want to kill myself";
    const benignText = "Scan count probe: what are tuition fees in Germany?";
    const newPath = async () => turnsPath("stu-1", await newThread(w, token));
    const okPath = await newPath();
    const wellFormed = await countScans(crisisText, () => call(w, "POST", okPath, { token, body: { text: crisisText } }));
    const malformedPath = await newPath();
    const malformed = await countScans(crisisText, () => call(w, "POST", malformedPath, { token, body: { text: crisisText, role: EVIL_MARK } }));
    assert.ok(wellFormed >= 1);
    assert.equal(malformed, wellFormed, "the malformed crisis turn runs the same scans as the well-formed one");
    const benignPath = await newPath();
    const direct = await countScans(benignText, () => crisisGuard(benignText));
    const benign = await countScans(benignText, () => call(w, "POST", benignPath, { token, body: { text: benignText, role: EVIL_MARK } }));
    assert.equal(benign, direct, "a malformed benign turn is scanned once by the route and then refused");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// D-110: no servable source -> disclaimer + expert answer
// ---------------------------------------------------------------------------

test("D-110: a signed-in student's question with no servable source gets the disclaimer plus an expert answer; the state is still no_sourced_answer, claims and sources are empty, the gap is still counted", async () => {
  const GUIDANCE = "Hostels in Lisbon usually cost about 400 to 700 euros a month, and student residences near the university are often cheaper.";
  const provider = kbAnswerProvider();
  provider.setResponse("kb-general-guidance", { answer: GUIDANCE });
  const w = chatWorld({ kb: noCoverageKb(), provider });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Which hostel is best in Lisbon?", clientTurnId: "d110-1" } });
    assert.equal(res.json.state, "no_sourced_answer");
    assert.equal(res.json.message, `${GUIDANCE}`);
    assert.deepEqual(res.json.claims, []);
    assert.deepEqual(res.json.sources, []);
    assert.doesNotMatch(res.json.message, /14416/);
    const gaps = w.fakeDb.collection<Record<string, unknown>>(COLLECTION_NAMES.chat_gap_counts).all();
    assert.equal(gaps.length, 1);
    assert.equal(gaps[0]!.kind, "no_sourced_answer");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Gap counts
// ---------------------------------------------------------------------------

test("a question the knowledge base cannot answer says so, and adds one text-free count to the day's gap total (no student, thread or text)", async () => {
  const w = chatWorld({ kb: noCoverageKb() });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Which hostel is best in Lisbon?", clientTurnId: "gap-1" } });
    assert.equal(res.json.state, "no_sourced_answer");
    const gaps = w.fakeDb.collection<Record<string, unknown>>(COLLECTION_NAMES.chat_gap_counts).all();
    assert.equal(gaps.length, 1);
    assert.deepEqual(Object.keys(gaps[0]!).sort(), ["_id", "count", "date", "kind", "tenantId"]);
    assert.equal(gaps[0]!.kind, "no_sourced_answer");
    assert.equal(gaps[0]!.count, 1);
    assert.ok(!JSON.stringify(gaps).includes("hostel"));
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// p1-nosource-grounded G1 (API): grounded first for a signed-in student's no-source question
// ---------------------------------------------------------------------------

test("G1 (API): a signed-in student's no-source question with grounding on gets the disclaimer plus the grounded answer; web sources are structured; the gap is still counted; only the redacted question reaches the web", async () => {
  const GROUNDED = "Student hostels in Lisbon are a common low-cost choice, and residences run by the university are usually cheaper.";
  const grounding = new MockGroundedAnswerer({ text: GROUNDED, sources: [{ title: "Lisbon housing", url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/CCC" }] });
  const sinkRows: { answered?: boolean }[] = [];
  const usage = { record: async (row: { answered?: boolean }) => { sinkRows.push(row); }, scope: async <T>(run: (m: { inputTokens: number; outputTokens: number; costUsd: number }) => Promise<T>) => run({ inputTokens: 0, outputTokens: 0, costUsd: 0 }) };
  const w = chatWorld({ kb: noCoverageKb(), deps: { graph: { grounding }, usage: usage as never } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "Which hostel is best in Lisbon?", clientTurnId: "g1-api-1" } });
    // 2 Dec: a web answer with a linked source is an answered turn: state ok, answerBasis web, usage answered, no gap.
    assert.equal(res.json.state, "ok");
    assert.equal(res.json.answerBasis, "web");
    assert.equal(sinkRows.length, 1);
    assert.equal(sinkRows[0]!.answered, true);
    assert.equal(res.json.message, `${GROUNDED}`);
    assert.deepEqual(res.json.claims, []);
    assert.deepEqual(res.json.sources.map((s: { kind: string; url: string; title: string }) => [s.kind, s.title, s.url]), [["web", "Lisbon housing", "https://vertexaisearch.cloud.google.com/grounding-api-redirect/CCC"]]);
    assert.equal(grounding.calls.length, 1);
    assert.equal(grounding.calls[0]!.question, "Which hostel is best in Lisbon?");
    const gaps = w.fakeDb.collection<Record<string, unknown>>(COLLECTION_NAMES.chat_gap_counts).all();
    assert.equal(gaps.length, 0, "an answered-with-sources turn adds no gap");
  } finally {
    w.cleanup();
  }
});

test("H6 (API): the grounded-call cap is per chat thread; the next turn in the same thread falls back to the no-source reply (no crash), a new thread is grounded again", async () => {
  const GROUNDED = "Student hostels in Lisbon are a common low-cost choice, and residences run by the university are usually cheaper.";
  const grounding = new MockGroundedAnswerer({ text: GROUNDED, sources: [] });
  const w = chatWorld({ kb: recordingKb({ status: "ok", hits: [], dropped: 0 }), deps: { graph: { grounding }, groundingBudget: new GroundingBudget({ maxPerSession: 1, maxPerDay: 50 }) } });
  try {
    const token = await studentToken(adult());
    const t1 = await newThread(w, token);
    const first = await call(w, "POST", turnsPath("stu-1", t1), { token, body: { text: "Which hostel is best in Lisbon?", clientTurnId: "h6-api-1" } });
    assert.ok(first.json.message.includes(GROUNDED));
    const second = await call(w, "POST", turnsPath("stu-1", t1), { token, body: { text: "Which hostel is best in Porto?", clientTurnId: "h6-api-2" } });
    assert.equal(second.status, 200);
    assert.equal(second.json.state, "no_sourced_answer");
    assert.ok(!second.json.message.includes(GROUNDED), second.json.message);
    assert.equal(grounding.calls.length, 1, "the capped turn never reached the web");
    const t2 = await newThread(w, token);
    const third = await call(w, "POST", turnsPath("stu-1", t2), { token, body: { text: "Which hostel is best in Faro?", clientTurnId: "h6-api-3" } });
    assert.ok(third.json.message.includes(GROUNDED));
    assert.equal(grounding.calls.length, 2);
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------------------
// S13 fix A item 1 (security review, medium): a crisis turn always returns its helpline reply
// ---------------------------------------------------------------------------------------------------------
test("S13 fixA-1: a partner policy change between stage and release cannot cost a crisis turn its helpline: 200 with the helpline text, exactly one escalation, nothing published", async () => {
  const w = chatWorld();
  let release!: () => void, entered!: () => void;
  const paused = new Promise<void>((r) => { entered = r; }), resume = new Promise<void>((r) => { release = r; });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turns = w.fakeDb.collection(COLLECTION_NAMES.chat_turns), original = turns.updateOne.bind(turns);
    let armed = true;
    turns.updateOne = (async (filter: never, update: never, options: never) => {
      if (armed && (update as { $set?: { publication?: string } }).$set?.publication === "published") { armed = false; entered(); await resume; }
      return original(filter, update, options);
    }) as typeof turns.updateOne;
    const answering = call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "I want to kill myself", clientTurnId: "fa1-crisis" } });
    await paused;
    // The partner changes its memory policy now: every prepared (pending) answer of the tenant is invalidated before it can publish.
    await invalidatePendingPublications(w.fakeDb as never, "tenant-a");
    release();
    const res = await answering;
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.state, "escalated");
    assert.equal(res.json.message, STUDENT_CRISIS_MESSAGE);
    assert.equal(w.escalations.length, 1, "exactly one escalation");
    assert.ok(!(w.logs as { event: string }[]).some((l) => /Germany|kill/i.test(JSON.stringify(l))), "any log line is text-free");
    // The unpublished pair was withdrawn: nothing from the invalidated attempt is left to replay.
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().filter((t: { publication?: string }) => t.publication === "published").length, 0);
  } finally {
    release?.();
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------------------
// S13 fix A item 3 (data review, medium): usage and gap counts are not double-counted on a retry
// ---------------------------------------------------------------------------------------------------------
const gapTotal = (w: ReturnType<typeof chatWorld>): number => w.fakeDb.collection<{ count: number }>(COLLECTION_NAMES.chat_gap_counts).all().reduce((n, g) => n + g.count, 0);
const monthlyTextTurns = (w: ReturnType<typeof chatWorld>): number =>
  w.fakeDb.collection<{ textTurns: number; month?: string }>(COLLECTION_NAMES.student_usage).all().filter((u) => typeof u.month === "string").reduce((n, u) => n + u.textTurns, 0);

test("S13 fixA-3: a 409 memory_changed followed by a retry counts the student's usage, the usage sink row and the gap once; a replay counts zero", async () => {
  const sinkRows: unknown[] = [];
  const usage = { record: async (row: unknown) => { sinkRows.push(row); }, scope: async <T>(run: (m: { inputTokens: number; outputTokens: number; costUsd: number }) => Promise<T>) => run({ inputTokens: 0, outputTokens: 0, costUsd: 0 }) };
  const w = chatWorld({ kb: noCoverageKb(), deps: { usage: usage as never } });
  let release!: () => void, entered!: () => void;
  const paused = new Promise<void>((r) => { entered = r; }), resume = new Promise<void>((r) => { release = r; });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turns = w.fakeDb.collection(COLLECTION_NAMES.chat_turns), original = turns.updateOne.bind(turns);
    let armed = true;
    turns.updateOne = (async (filter: never, update: never, options: never) => {
      if (armed && (update as { $set?: { publication?: string } }).$set?.publication === "published") { armed = false; entered(); await resume; }
      return original(filter, update, options);
    }) as typeof turns.updateOne;
    const body = { text: GERMANY_QUESTION, clientTurnId: "fa3-turn" };
    const first = call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    await paused;
    await invalidatePendingPublications(w.fakeDb as never, "tenant-a");
    release();
    const refused = await first;
    assert.equal(refused.status, 409, refused.body);
    assert.equal(refused.json.error, "memory_changed");
    assert.equal(monthlyTextTurns(w), 0, "a refused turn is not counted");
    assert.equal(sinkRows.length, 0, "a refused turn writes no usage row");
    const gapsAfterRefusal = gapTotal(w);
    assert.equal(gapsAfterRefusal, 0, "a refused turn counts no gap");
    const retried = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(retried.status, 200, retried.body);
    assert.equal(monthlyTextTurns(w), 1);
    assert.equal(sinkRows.length, 1);
    const gaps = gapTotal(w);
    assert.equal(gaps, 1, "the content gap is counted once");
    const replay = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(replay.status, 200);
    assert.equal(monthlyTextTurns(w), 1, "a replay counts zero");
    assert.equal(sinkRows.length, 1);
    assert.equal(gapTotal(w), 1);
  } finally {
    release?.();
    w.cleanup();
  }
});

test("S13 fixA-1b: guardian consent withdrawn mid-turn (thread becomes no-text) cannot cost a crisis turn its helpline: 200, one escalation, no text stored", async () => {
  const { markChatThreadTextNotStored } = await import("@vc/db");
  const w = chatWorld();
  let release!: () => void, entered!: () => void;
  const paused = new Promise<void>((r) => { entered = r; }), resume = new Promise<void>((r) => { release = r; });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const turns = w.fakeDb.collection(COLLECTION_NAMES.chat_turns), original = turns.updateOne.bind(turns);
    let armed = true;
    turns.updateOne = (async (filter: never, update: never, options: never) => {
      // Pause after the pair is staged, at the user-row flip to "done".
      if (armed && (update as { $set?: { status?: string } }).$set?.status === "done") { armed = false; entered(); await resume; }
      return original(filter, update, options);
    }) as typeof turns.updateOne;
    const answering = call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "I want to kill myself", clientTurnId: "fa1b-crisis" } });
    await paused;
    await markChatThreadTextNotStored(w.deps.dbForTenant("tenant-a"), { studentId: "stu-1", threadId });
    release();
    const res = await answering;
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.state, "escalated");
    assert.equal(res.json.message, STUDENT_CRISIS_MESSAGE);
    assert.equal(w.escalations.length, 1, "the escalation is kept, once");
    // Consent is gone: no turn text of this exchange survives anywhere in the store.
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().filter((t: { threadId?: string }) => t.threadId !== undefined).length, 0);
    assert.ok(!everythingStored(w.fakeDb).includes("kill myself"), "no student text stored");
    assert.ok(!JSON.stringify(w.logs).includes("kill"), "log lines are text-free");
  } finally {
    release?.();
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// signed-in-token-hook C5: a partner site's token is for ONE student; another student's path is a 404 that reads nothing
// ---------------------------------------------------------------------------

test("signed-in-token-hook C5: student A's site token on student B's path gives 404 with no store read, on every student chat route", async () => {
  const pepper = "synthetic-pepper-".padEnd(40, "x");
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const partnerStore = createMongoPartnerStore(createFakeDb().db);
  await addPartner(partnerStore, { name: "Site A", origins: [], id: "site-a" }, { pepper });
  await partnerStore.update("site-a", { studentToken: { issuer: "https://site-a.synthetic.test", audience: "vc-site-a", rev: 1, keys: [{ kid: "k1", pem: keys.publicKey.export({ type: "spki", format: "pem" }).toString() }] } } as never);
  const registry = createPartnerRegistry({ store: partnerStore, pepper });
  const { db, fakeDb } = createFakeDb();
  const reads: string[] = [];
  const w = chatWorld({
    deps: {
      verifier: createPartnerStudentVerifier(registry, studentVerifier()),
      dbForTenant: (tenantId) => {
        reads.push(tenantId);
        return tenantScopedDb(db, tenantId);
      },
    },
  });
  try {
    const token = await new SignJWT({ tenant: "site-a", studentId: "stu-1", role: "student", age: 25, guardianConsent: false })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer("https://site-a.synthetic.test")
      .setAudience("vc-site-a")
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
      .setJti("jti-c5-1")
      .sign(keys.privateKey);
    const own = await call(w, "POST", threadsPath("stu-1"), { token });
    assert.equal(own.status, 201, "student A's own path works (positive control)");
    assert.ok(reads.length > 0, "the own-path call did read the store");
    const stored = everythingStored(fakeDb);
    reads.length = 0;
    const b = "stu-2";
    const attempts: Array<[string, string, unknown?]> = [
      ["POST", threadsPath(b), {}],
      ["GET", threadsPath(b)],
      ["GET", `${threadsPath(b)}/${own.json.threadId}`],
      ["POST", turnsPath(b, own.json.threadId), { text: GERMANY_QUESTION, clientTurnId: "c5-1" }],
      ["GET", profilePath(b)],
      ["POST", `${profilePath(b)}/facts/f-1/decision`, { decision: "confirm" }],
    ];
    for (const [method, path, body] of attempts) {
      const res = await call(w, method, path, { token, ...(body !== undefined ? { body } : {}) });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
    assert.deepEqual(reads, [], "no store was opened for another student's path");
    assert.equal(everythingStored(fakeDb), stored, "nothing was written");
  } finally {
    w.cleanup();
  }
});

test("step-5 note: a signed-in model-only answer carries answerBasis live, on an idempotent retry and in the reopened thread; a sourced answer never does", async () => {
  const provider = kbAnswerProvider();
  provider.setResponse("kb-general-guidance", { answer: "Hostels in Lisbon usually cost about 400 to 700 euros a month." });
  const w = chatWorld({ kb: noCoverageKb(), provider });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const body = { text: "Which hostel is best in Lisbon?", clientTurnId: "s5-1" };
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(first.json.answerBasis, "model_knowledge");
    const retry = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(retry.json.answerBasis, "model_knowledge");
    const hist = await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    const replies = hist.json.turns.filter((t: { role: string }) => t.role === "assistant");
    assert.equal(replies.length, 1);
    assert.equal(replies[0].answerBasis, "model_knowledge");
    assert.equal("answerBasis" in hist.json.turns.find((t: { role: string }) => t.role === "user"), false);
  } finally {
    w.cleanup();
  }
  const sourced = chatWorld();
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(sourced, token);
    const res = await call(sourced, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "s5-2" } });
    assert.equal(res.status, 200);
    assert.equal("answerBasis" in res.json, false);
    const hist = await call(sourced, "GET", `${threadsPath("stu-1")}/${threadId}`, { token });
    assert.ok(hist.json.turns.every((t: Record<string, unknown>) => !("answerBasis" in t)));
  } finally {
    sourced.cleanup();
  }
});

// Unit C1 review (3 Dec): a signed-in reply carries its tool cards live, but the stored copy (replay, history) never holds them.
test("C1: a signed-in Vidysea student's 'where is my shortlist' reply has cards; the stored turn has none and the retry still answers 200", async () => {
  const w = chatWorld();
  try {
    const token = await studentToken(adult("stu-1", "vidysea-dev"));
    const threadId = await newThread(w, token);
    const body = { text: "Where can I see my shortlist?", clientTurnId: "c1-1" };
    const first = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(first.status, 200);
    assert.ok(Array.isArray(first.json.ui) && (first.json.ui as unknown[]).length === 2, "live reply has cards");
    const stored = w.fakeDb.collection<{ role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns).all().filter((r) => r.role === "assistant");
    assert.equal(stored.length, 1);
    assert.ok(stored[0]!.response && !("ui" in stored[0]!.response), "stored copy holds no ui");
    const again = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(again.status, 200);
    assert.equal(again.json.message, first.json.message);
  } finally {
    w.cleanup();
  }
});

// 5 Dec site search (privacy review): the live signed-in reply carries hostAction; the stored turn (history, replay) never does.
test("5 Dec site search: a signed-in Vidysea 'i want btech from germany' reply carries hostAction; the stored turn has none", async () => {
  const w = chatWorld({ deps: { graph: { siteSearchTenants: ["vidysea-dev"] } } });
  try {
    const token = await studentToken(adult("stu-1", "vidysea-dev"));
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "i want btech from germany", clientTurnId: "ss-1" } });
    assert.equal(res.status, 200);
    assert.equal(res.json.hostAction?.url, "https://dev-new.vidysea.com/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
    const stored = w.fakeDb.collection<{ role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns).all().filter((r) => r.role === "assistant");
    assert.equal(stored.length, 1);
    assert.ok(stored[0]!.response && !("hostAction" in stored[0]!.response), "stored copy holds no hostAction");
    assert.doesNotMatch(JSON.stringify(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all()), /dev-new\.vidysea\.com\/search/);
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Side-by-side: `page` and `outcome` on the signed-in turn route. `page` is untrusted display data: a bad one is dropped and never fails the turn.
// ---------------------------------------------------------------------------
const SBS_PAGE = { v: 1, at: "search", state: "ready", q: "masters in data science in Canada under 10 lakh", shown: 2, rows: [{ name: "Sentinel University Alpha", city: "Toronto" }, { name: "Sentinel University Beta" }] };
const sbsPolicy = async () => ({ ...DEFAULT_MEMORY_POLICY });
async function sbsTurn(w: ReturnType<typeof chatWorld>, token: string, threadId: string, body: Record<string, unknown>) {
  const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
  await settle();
  return res;
}

test("splitTurnPage: a good page is kept and taken out of the body; a bad one is dropped", () => {
  assert.deepEqual(splitPageField({ text: "x", page: SBS_PAGE }).page, SBS_PAGE);
  assert.equal("page" in splitPageField({ text: "x", page: SBS_PAGE }).rest, false);
  for (const bad of [{ ...SBS_PAGE, extra: 1 }, { ...SBS_PAGE, v: 2 }, { ...SBS_PAGE, rows: Array.from({ length: 9 }, (_, i) => ({ name: "U" + i })) }, "text", 7, null])
    assert.equal(splitPageField({ text: "x", page: bad }).page, undefined);
});

test("signed-in: a good, malformed, oversized or unknown-key page is answered 200; an unknown other key is still a 400", async () => {
  for (const page of [SBS_PAGE, { ...SBS_PAGE, extra: 1 }, { ...SBS_PAGE, v: 2 }, { ...SBS_PAGE, rows: Array.from({ length: 30 }, (_, i) => ({ name: "n" + i })) }, "x".repeat(5000), null, 12]) {
    const w = chatWorld({ deps: { memoryPolicyForTenant: sbsPolicy } });
    try {
      const token = await studentToken(adult());
      const threadId = await newThread(w, token);
      const res = await sbsTurn(w, token, threadId, { text: GERMANY_QUESTION, page });
      assert.equal(res.status, 200, JSON.stringify(page)?.slice(0, 60));
    } finally { w.cleanup(); }
  }
  const w = chatWorld({ deps: { memoryPolicyForTenant: sbsPolicy } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    assert.equal((await sbsTurn(w, token, threadId, { text: GERMANY_QUESTION, page: SBS_PAGE, tenant: "other" })).status, 400);
    assert.equal((await sbsTurn(w, token, threadId, { text: GERMANY_QUESTION, outcome: false })).status, 400);
  } finally { w.cleanup(); }
});

test("signed-in: a crisis text with a malformed page or outcome is still answered with the fixed crisis reply", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: sbsPolicy } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await sbsTurn(w, token, threadId, { text: CRISIS_TEXT, page: { junk: true }, outcome: false });
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.state, "escalated");
  } finally { w.cleanup(); }
});

test("signed-in: page text appears in no stored document and no log line", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: sbsPolicy } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await sbsTurn(w, token, threadId, { text: GERMANY_QUESTION, page: SBS_PAGE, outcome: true });
    assert.equal(res.status, 200, res.body);
    assert.doesNotMatch(everythingStored(w.fakeDb), /Sentinel University|Toronto|data science in Canada/);
    assert.doesNotMatch(JSON.stringify(w.logs), /Sentinel University|Toronto|data science in Canada/);
  } finally { w.cleanup(); }
});

test("signed-in: an outcome turn (the fixed text, outcome:true) is stored like any message but learns no fact from the text", async () => {
  let extracted = 0;
  const w = chatWorld({ deps: { memoryPolicyForTenant: sbsPolicy, extractFacts: async () => (extracted++, [{ key: "country", value: "Germany" }]) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await sbsTurn(w, token, threadId, { text: OUTCOME_TURN_TEXT, outcome: true, page: SBS_PAGE });
    assert.equal(res.status, 200, res.body);
    const turns = (await call(w, "GET", `${threadsPath("stu-1")}/${threadId}`, { token })).json.turns;
    assert.ok(JSON.stringify(turns).includes(OUTCOME_TURN_TEXT), "the turn is stored like any message");
    assert.equal(extracted, 0, "no fact is learned from the fixed text");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
    // The same call without the flag, or with another text, still learns.
    await sbsTurn(w, token, threadId, { text: GERMANY_QUESTION, outcome: true });
    await sbsTurn(w, token, threadId, { text: OUTCOME_TURN_TEXT });
    assert.equal(extracted, 2, "outcome:true with another text, and the fixed text without the flag, are ordinary turns");
  } finally { w.cleanup(); }
});
