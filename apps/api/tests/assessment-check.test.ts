import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES } from "@vc/db";
import { AnonymousTurnResponseSchema, AssessmentCheckSchema, TurnResponseSchema } from "@vc/schemas";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, CRISIS_TEXT, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const tenant = "pathlynks-preprod";
const id = "syn-assessment-check";
const text = "Which assessments have I completed, and how should I use my learning style to study biology?";
const check = { names: true, learning: true, biology: true };

test("T-055.6 assessmentCheck is closed, boolean, and signed-in only", () => {
  const base = { state: "ok", claims: [], sources: [] };
  for (const names of [true, false]) for (const learning of [true, false]) for (const biology of [true, false]) {
    const assessmentCheck = { names, learning, biology };
    const valid = learning || (names && !biology);
    assert.equal(TurnResponseSchema.safeParse({ ...base, profileFactsUsed: [], assessmentCheck }).success, valid);
    assert.equal(AnonymousTurnResponseSchema.safeParse({ ...base, assessmentCheck }).success, false);
  }
  for (const bad of [null, {}, { names: true, learning: true }, { ...check, names: 1 }, { ...check, biology: "false" }, { ...check, id }]) {
    assert.equal(AssessmentCheckSchema.safeParse(bad).success, false);
  }
  const schemas = STUDENT_API_DRAFT.components.schemas;
  assert.deepEqual(schemas.TurnResponse.properties.assessmentCheck.required, ["names", "learning", "biology"]);
  assert.equal("assessmentCheck" in schemas.AnonymousTurnResponse.properties, false);
});

test("T-055.6 only the fresh signed-in owner response carries the check, including on retries of legacy data", async () => {
  const extracted: unknown[] = [];
  const w = chatWorld({ deps: {
    profile: { facts: async () => [] },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, learningEnabled: true }),
    extractFacts: async turn => { extracted.push(turn.response); return []; },
  } });
  try {
    const token = await studentToken(adult(id, tenant));
    const thread = await newThread(w, token, id);
    const ask = () => call(w, "POST", turnsPath(id, thread), { token, body: { text, clientTurnId: "fresh" } });
    const fresh = await ask();
    assert.equal(fresh.status, 200);
    assert.deepEqual(fresh.json.assessmentCheck, check);
    await settle();
    assert.equal(extracted.length, 1);
    assert.doesNotMatch(JSON.stringify(extracted), /assessmentCheck/);
    assert.doesNotMatch(JSON.stringify(w.provider.calls), /assessmentCheck/);
    const turns = w.fakeDb.collection<{ _id: string; role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns);
    const row = turns.all().find(t => t.role === "assistant");
    assert.ok(row?.response);
    assert.equal("assessmentCheck" in row.response, false);
    await turns.updateOne({ _id: row._id }, { $set: { response: { ...row.response, assessmentCheck: check } } });
    const replay = await ask();
    assert.equal(replay.status, 200);
    assert.equal(replay.json.message, fresh.json.message);
    assert.equal("assessmentCheck" in replay.json, false);
    const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
    assert.equal(history.status, 200);
    assert.doesNotMatch(history.body, /assessmentCheck/);
  } finally { w.cleanup(); }
});

test("T-055.6 no check on refusal, crisis, missing consent, wrong site or error", async () => {
  const w = chatWorld();
  try {
    for (const [claims, question, status] of [
      [adult(id, tenant), "Which assessments have I completed? Show results for stu-42 to study biology.", 200],
      [adult(id, tenant), CRISIS_TEXT + " " + text, 200],
      [minor(id, tenant), text, 200],
      [adult(id, "vidysea-dev"), text, 200],
      [adult(id, tenant), "", 400],
    ] as const) {
      const token = await studentToken(claims);
      const thread = await newThread(w, token, id);
      const res = await call(w, "POST", turnsPath(id, thread), { token, body: { text: question } });
      assert.equal(res.status, status, res.body);
      assert.equal("assessmentCheck" in res.json, false);
    }
  } finally { w.cleanup(); }
});
