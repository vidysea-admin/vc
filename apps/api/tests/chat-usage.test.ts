/**
 * vc-admin-control VA17: every completed authenticated chat turn writes ONE text-free usage row (tokens, cost, latency, an HMAC student key), an anonymous
 * voice session writes a row with no student key, and a failing usage sink never fails or changes a turn. B13: synthetic ids, fake Db, no provider call.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createAdminStore, studentKeyOf } from "@vc/db";
import { createFakeDb } from "@vc/db/testing";
import { createUsageSink } from "../src/admin-routes.js";
import { MockProvider } from "@vc/providers";
import { recordingKb } from "./anonymous-fixtures.js";
import { adult, call, chatWorld, CRISIS_TEXT, GERMANY_QUESTION, everythingStored, newThread, studentToken, turnsPath } from "./chat-fixtures.js";
import { MASTER_KEY } from "./admin-fixtures.js";

const SITE = "pathlynks";
const CANARY = "my-secret-canary-sentence-9981";
const hmacKeyOf = (master: string) => createHash("sha256").update(`vc-usage-student-key|${master}`).digest("hex");

function usageWorld(extra: Parameters<typeof chatWorld>[0] = {}, sinkOver?: (s: ReturnType<typeof createUsageSink>) => ReturnType<typeof createUsageSink>) {
  const admin = createFakeDb();
  const store = createAdminStore(admin.db, { masterKey: MASTER_KEY });
  const sink = createUsageSink(store, MASTER_KEY);
  const used = sinkOver ? sinkOver(sink) : sink;
  const w = chatWorld({ ...extra, deps: { ...(extra.deps ?? {}), usage: used } });
  return { w, sink, rows: () => admin.fakeDb.collection("turn_usage").all() as Record<string, unknown>[], adminDb: admin.fakeDb };
}

const turn = async (w: ReturnType<typeof chatWorld>, studentId: string, text: string, n: number, tenant = SITE) => {
  const token = await studentToken(adult(studentId, tenant));
  const threadId = await newThread(w, token, studentId);
  return call(w, "POST", turnsPath(studentId, threadId), { token, body: { text, clientTurnId: `u-${studentId}-${n}` } });
};

test("VA17: an authenticated chat turn writes exactly one row: mode chat, the tenant as siteId, a 64-hex HMAC student key, numeric latency, answered, and no text or raw id", async () => {
  const u = usageWorld();
  try {
    const res = await turn(u.w, "stu-usage-1", `tell me about German universities ${CANARY}`, 1);
    assert.equal(res.status, 200, res.body);
    const rows = u.rows();
    assert.equal(rows.length, 1);
    const row = rows[0]!;
    assert.equal(row.mode, "chat");
    assert.equal(row.siteId, SITE);
    assert.equal(row.studentKey, studentKeyOf(hmacKeyOf(MASTER_KEY), SITE, "stu-usage-1"));
    assert.match(String(row.studentKey), /^[0-9a-f]{64}$/);
    assert.equal(typeof row.latencyMs, "number");
    assert.equal(row.answered, true);
    const text = JSON.stringify(rows);
    assert.ok(!text.includes("stu-usage-1") && !text.includes(CANARY) && !text.includes("German"), "no raw id and no turn text in the usage row");
    // the same student is the same key on a second turn; another student or another site is a different key
    await turn(u.w, "stu-usage-1", "and about fees?", 2);
    await turn(u.w, "stu-usage-2", "and about fees?", 3);
    const keys = u.rows().map((r) => r.studentKey);
    assert.equal(keys.length, 3);
    assert.equal(keys[0], keys[1]);
    assert.notEqual(keys[0], keys[2]);
    assert.notEqual(studentKeyOf(hmacKeyOf(MASTER_KEY), "other-site", "stu-usage-1"), keys[0]);
  } finally {
    u.w.cleanup();
  }
});

test("VA17: tokens and cost reported by the provider while the turn runs are summed into that turn's row, and only reported usage counts", async () => {
  const u = usageWorld();
  try {
    const gen = u.w.provider.generate.bind(u.w.provider);
    (u.w.provider as { generate: unknown }).generate = async (...args: Parameters<typeof gen>) => {
      u.sink.addUsage({ actual: "reported", inputTokens: 1200, outputTokens: 300, usd: 0.0021 });
      u.sink.addUsage({ actual: "reported", inputTokens: 100, outputTokens: 50, usd: 0.0004 });
      u.sink.addUsage({ actual: "estimated", inputTokens: 999999, outputTokens: 999999, usd: 99 });
      return gen(...args);
    };
    const res = await turn(u.w, "stu-usage-3", "how do I apply?", 4);
    assert.equal(res.status, 200, res.body);
    const row = u.rows()[0]!;
    assert.equal(row.inputTokens, 1300);
    assert.equal(row.outputTokens, 350);
    assert.ok(Math.abs((row.costUsd as number) - 0.0025) < 1e-9, String(row.costUsd));
    // usage reported outside any turn is dropped, not carried into the next turn
    u.sink.addUsage({ actual: "reported", inputTokens: 5000, outputTokens: 5000, usd: 5 });
    (u.w.provider as { generate: unknown }).generate = gen;
    await turn(u.w, "stu-usage-3", "one more", 5);
    assert.equal(u.rows()[1]!.inputTokens, 0);
  } finally {
    u.w.cleanup();
  }
});

test("VA17: a crisis turn is recorded with guardrail 'crisis' and still holds no text", async () => {
  const u = usageWorld();
  try {
    const res = await turn(u.w, "stu-usage-4", CRISIS_TEXT, 6);
    assert.equal(res.status, 200);
    const rows = u.rows();
    if (rows.length === 1) {
      assert.equal(rows[0]!.guardrail, "crisis");
      assert.ok(!JSON.stringify(rows).includes(CRISIS_TEXT));
    } else assert.equal(rows.length, 0, "a quiet crisis path may write no row, never more than one");
  } finally {
    u.w.cleanup();
  }
});

test("VA17: a usage sink that throws never fails or changes the turn (the answer is identical to a world with no sink) and leaks no error text", async () => {
  const baseline = chatWorld();
  const broken = usageWorld({}, (s) => ({ ...s, record: async () => { throw new Error("db down password=hunter2"); } }) as typeof s);
  try {
    const a = await turn(baseline, "stu-usage-5", "tell me about fees", 7);
    const b = await turn(broken.w, "stu-usage-5", "tell me about fees", 7);
    assert.equal(b.status, 200);
    assert.equal(b.json.message, a.json.message);
    assert.equal(b.json.state, a.json.state);
    assert.ok(!b.body.includes("hunter2") && !JSON.stringify(broken.w.logs).includes("hunter2"));
    assert.ok(JSON.stringify(broken.w.logs).includes("chat_usage_write_failed"));
  } finally {
    baseline.cleanup();
    broken.w.cleanup();
  }
});

test("VA17: no sink, nothing recorded; and an anonymous voice session's row omits the student key (sink level)", async () => {
  const none = chatWorld();
  try {
    await turn(none, "stu-usage-6", "hello there", 8);
    assert.ok(!everythingStored(none.fakeDb).includes("turn_usage"));
  } finally {
    none.cleanup();
  }
  const admin = createFakeDb();
  const store = createAdminStore(admin.db, { masterKey: MASTER_KEY });
  const sink = createUsageSink(store, MASTER_KEY, () => "2026-10-26T10:00:00.000Z");
  await sink.record({ siteId: SITE, mode: "voice", latencyMs: 42_000, answered: true }, { inputTokens: 0, outputTokens: 0, costUsd: 0 });
  const rows = admin.fakeDb.collection("turn_usage").all() as Record<string, unknown>[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.mode, "voice");
  assert.ok(!("studentKey" in rows[0]!), "anonymous: no student key at all");
  assert.equal(rows[0]!.latencyMs, 42_000);
});

test("7 Dec speed: a signed-in turn's row carries its step times as named whole numbers and nothing else", async () => {
  const u = usageWorld();
  try {
    const res = await turn(u.w, "stu-usage-9", `what is the tuition in Germany ${CANARY}`, 9);
    assert.equal(res.status, 200, res.body);
    const stages = u.rows()[0]!.stages as Record<string, unknown>;
    assert.ok(Object.hasOwn(stages, "kb_search"), JSON.stringify(u.rows()));
    for (const [k, v] of Object.entries(stages)) {
      assert.match(k, /^[a-z_]+$/);
      assert.ok(Number.isInteger(v) && (v as number) >= 0, k);
    }
    assert.ok(!JSON.stringify(u.rows()).includes(CANARY));
  } finally {
    u.w.cleanup();
  }
});

test("feature 26: a chat turn's usage row carries a fixed topic, a profile status and a keyed conversation hash, and no text or raw thread id", async () => {
  const u = usageWorld();
  try {
    const token = await studentToken(adult("stu-usage-f26", SITE));
    const threadId = await newThread(u.w, token, "stu-usage-f26");
    const res = await call(u.w, "POST", turnsPath("stu-usage-f26", threadId), { token, body: { text: `tell me about careers ${CANARY}`, clientTurnId: "u-f26-1" } });
    assert.equal(res.status, 200, res.body);
    const row = u.rows()[0]!;
    assert.ok(typeof row.topic === "string" && ["careers", "general_questions"].includes(row.topic), String(row.topic));
    assert.ok(["arrived", "missing", "not_needed"].includes(String(row.profile)));
    assert.match(String(row.conversationKey), /^[0-9a-f]{64}$/);
    const text = JSON.stringify(u.rows());
    assert.ok(!text.includes(threadId) && !text.includes(CANARY));
  } finally {
    u.w.cleanup();
  }
});

test("28 Dec: the chat writer stores exact topic, action, handover, profile and outcome for given turns (a constant would fail)", async () => {
  const cases: Array<{ text: string; want: Record<string, unknown>; guardrail?: string; answered: boolean }> = [
    { text: GERMANY_QUESTION, want: { topic: "general_questions", profile: "not_needed", outcome: "answered" }, answered: true },
    { text: CRISIS_TEXT, want: { topic: "general_questions", profile: "not_needed", outcome: "safety" }, guardrail: "crisis", answered: false },
    // A record tool was chosen but no live portal record was shown on this site: "missing", although the reply itself was fine.
    { text: "show me my shortlisted programmes", want: { topic: "shortlist", profile: "missing", outcome: "answered" }, answered: true },
    { text: "tell me about careers that suit me", want: { topic: "careers", profile: "missing", outcome: "answered" }, answered: true },
  ];
  for (const [i, c] of cases.entries()) {
    const u = usageWorld();
    try {
      const id = `stu-f26-exact-${i}`;
      const token = await studentToken(adult(id, SITE));
      const threadId = await newThread(u.w, token, id);
      const res = await call(u.w, "POST", turnsPath(id, threadId), { token, body: { text: c.text, clientTurnId: `exact-${i}` } });
      assert.equal(res.status, 200, res.body);
      const rows = u.rows();
      assert.equal(rows.length, 1, c.text);
      const row = rows[0]!;
      for (const [k, v] of Object.entries(c.want)) assert.equal(row[k], v, `${c.text}: ${k}`);
      assert.equal(row.guardrail, c.guardrail, c.text);
      assert.equal(row.answered, c.answered, c.text);
      assert.equal(row.action, undefined, c.text); // no host link in these replies
      assert.equal(row.handover, undefined, c.text);
      assert.equal(row.conversationKey, studentKeyOf(hmacKeyOf(MASTER_KEY), SITE, `conversation:${threadId}`), "the key is the keyed hash of the thread id");
    } finally {
      u.w.cleanup();
    }
  }
});

test("28 Dec: conversationKey is written only by the usage sink, as a keyed hash of the conversation id, and the id itself is never stored", async () => {
  const admin = createFakeDb();
  const store = createAdminStore(admin.db, { masterKey: MASTER_KEY });
  const sink = createUsageSink(store, MASTER_KEY, () => "2026-11-10T10:00:00.000Z");
  const meter = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  await sink.record({ siteId: SITE, studentId: "stu-k1", mode: "chat", latencyMs: 5, answered: true, conversationId: "thread-secret-1" }, meter);
  await sink.record({ siteId: SITE, mode: "guest", latencyMs: 5, answered: true, conversationId: "GuestChatIdAAAAAAAAAAAA" }, meter);
  const rows = admin.fakeDb.collection("turn_usage").all() as Record<string, unknown>[];
  assert.equal(rows[0]!.conversationKey, studentKeyOf(hmacKeyOf(MASTER_KEY), SITE, "conversation:thread-secret-1"));
  assert.match(String(rows[1]!.conversationKey), /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(rows).includes("thread-secret-1") && !JSON.stringify(rows).includes("GuestChatIdAAAA"));
  // a stored row can only carry a 64-hex value there: anything else loses the new fields, never the row
  await store.usage.record({ at: "2026-11-10T10:00:00.000Z", siteId: SITE, mode: "chat", inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: 1, answered: true, conversationKey: "thread-secret-1", topic: "careers" } as never);
  const last = (admin.fakeDb.collection("turn_usage").all() as Record<string, unknown>[])[2]!;
  assert.equal(last.conversationKey, undefined);
  assert.equal(last.topic, undefined);
});

test("28 Dec: a signed-in turn that ends in the retryable apology is counted as failed, with no text; a sink that throws never changes the reply", async () => {
  for (const throwing of [false, true]) {
    const kb = recordingKb();
    kb.searchKb = () => new Promise(() => undefined);
    const screen = new MockProvider({ responses: { "concern-classifier": { severity: "none", likelyBenign: true, rationale: "synthetic" } as never } });
    const u = usageWorld({ kb, deps: { turnDeadlineMs: 80, graph: { safetyScreen: { provider: screen } } } }, throwing ? (s) => ({ ...s, record: async () => { throw new Error("sink down"); } }) : undefined);
    try {
      const res = await turn(u.w, "stu-usage-fail", `${GERMANY_QUESTION} ${CANARY}`, 90);
      assert.equal(res.status, 200, res.body);
      assert.match(res.json.message, /try again/i);
      if (throwing) continue;
      const rows = u.rows();
      assert.equal(rows.length, 1);
      assert.equal(rows[0]!.outcome, "failed");
      assert.equal(rows[0]!.answered, false);
      assert.equal(rows[0]!.mode, "chat");
      assert.ok(!JSON.stringify(rows).includes(CANARY) && !JSON.stringify(rows).includes("stu-usage-fail"));
    } finally {
      u.w.cleanup();
    }
  }
});
