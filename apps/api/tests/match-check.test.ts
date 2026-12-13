import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES } from "@vc/db";
import { AnonymousTurnResponseSchema, TurnResponseSchema } from "@vc/schemas";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, CRISIS_TEXT, everythingStored, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const tenant = "pathlynks-preprod";
const id = "syn-personal-match";
const categories = "What are my top 10 career categories?";
const people = "Who are my top three matches in People Like Me on PathLynks, and why do they match me? Use the traits from my results.";

test("T-055.8 ranked labels require a permitted subject before the reader call, and disappear on replay", async () => {
  const subject = "preprod.12345678-abcd-4123-89ab-123456789abc";
  const reads: string[] = [], extracted: unknown[] = [];
  const unavailable = async () => ({ status: "unavailable" as const });
  const w = chatWorld({ deps: {
    partners: { authenticate: async () => ({ partnerId: tenant, name: "Synthetic", allowedOrigins: [] }) },
    profile: { facts: async () => [{key:"career_matches",source:"pathlynks",value:"SyntheticBeta (fit: 97)"}] },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, learningEnabled: true }),
    extractFacts: async turn => { extracted.push(turn.response); return []; },
    pathlynksTenantId: tenant,
    pathlynks: {
      getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable, getAssessmentStatus: unavailable,
      getCategoryFits: async owner => {
        reads.push(owner);
        return { status:"ok", data:[{ category:"SyntheticAlpha",fitScore:99 }] };
      },
    },
  } });
  try {
    for (const [owner, consent] of [[subject.slice(8),true],[subject,false],[subject,true],[subject.slice(8),true]] as const) {
      const permitted = owner === subject && consent;
      const headers = { "x-vc-student-id":owner, "x-vc-student-age":"15", "x-vc-guardian-consent":String(consent) };
      const request = { token:"vck_synthetic", headers };
      const thread = await call(w, "POST", threadsPath(owner), { ...request, body:{} });
      assert.equal(thread.status,201);
      const ask = () => call(w,"POST",turnsPath(owner,thread.json.threadId), {
        ...request, body:{text:categories,clientTurnId:"rank-"+thread.json.threadId},
      });
      reads.length = 0;
      const live = await ask();
      assert.equal(live.status,200);
      assert.deepEqual(reads,permitted?[owner]:[]);
      if (permitted) assert.match(live.json.message,/SyntheticAlpha.*99/);
      else assert.doesNotMatch(live.body,/SyntheticAlpha|SyntheticBeta|matchCheck/);
      await settle();
      assert.doesNotMatch(JSON.stringify(extracted),/SyntheticAlpha|SyntheticBeta/);
      assert.doesNotMatch(everythingStored(w.fakeDb),/SyntheticAlpha|SyntheticBeta/);
      if (permitted) {
        const retry = await ask();
        assert.equal(retry.status,200);
        assert.doesNotMatch(retry.body,/SyntheticAlpha|SyntheticBeta|matchCheck/);
        assert.deepEqual(reads,[owner]);
        const history = await call(w,"GET",threadsPath(owner)+"/"+thread.json.threadId,request);
        assert.equal(history.status,200);
        assert.doesNotMatch(history.body,/SyntheticAlpha|SyntheticBeta|matchCheck/);
      }
    }
  } finally { w.cleanup(); }
});

test("T-055.8 the signed response accepts only a closed match selector, never actual matches", () => {
  const base = { state: "ok", claims: [], sources: [] };
  for (const matchCheck of ["categories", "people", "People", "report", "", true, null, ["people"], { studentId: id }]) {
    assert.equal(TurnResponseSchema.safeParse({ ...base, profileFactsUsed: [], matchCheck }).success,
      matchCheck === "categories" || matchCheck === "people");
    assert.equal(AnonymousTurnResponseSchema.safeParse({ ...base, matchCheck }).success, false);
  }
  const schemas = STUDENT_API_DRAFT.components.schemas;
  assert.deepEqual(schemas.TurnResponse.properties.matchCheck.enum, ["categories", "people"]);
  assert.equal("matchCheck" in schemas.AnonymousTurnResponse.properties, false);
});

for (const [matchCheck, text] of [["categories", categories], ["people", people]] as const) {
  test("T-055.8 only a fresh signed owner read can request " + matchCheck, async () => {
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
      assert.equal(fresh.status, 200, fresh.body);
      assert.equal(fresh.json.matchCheck, matchCheck);
      assert.equal("assessmentCheck" in fresh.json, false);
      await settle();
      assert.doesNotMatch(JSON.stringify([extracted, w.provider.calls, w.logs]), /matchCheck/);
      assert.doesNotMatch(everythingStored(w.fakeDb), /matchCheck/);
      const turns = w.fakeDb.collection<{ _id: string; role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns);
      const row = turns.all().find(t => t.role === "assistant");
      assert.ok(row?.response);
      await turns.updateOne({ _id: row._id }, { $set: { response: { ...row.response, matchCheck } } });
      const replay = await ask();
      assert.equal(replay.status, 200);
      assert.equal(replay.json.message, fresh.json.message);
      assert.equal("matchCheck" in replay.json, false);
      const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
      assert.equal(history.status, 200);
      assert.doesNotMatch(history.body, /matchCheck/);
    } finally { w.cleanup(); }
  });
}

test("T-055.8 host proxy requires both the exact preprod subject and consent", async () => {
  const subject = "preprod.12345678-abcd-4123-89ab-123456789abc";
  const w = chatWorld({ deps: { partners: { authenticate: async () => ({ partnerId: tenant, name: "Synthetic", allowedOrigins: [] }) } } });
  try {
    for (const [owner, consent] of [[subject, true], [subject, false], [subject.slice(8), true], ["prod." + subject.slice(8), true]] as const) {
      const headers = { "x-vc-student-id": owner, "x-vc-student-age": "15", "x-vc-guardian-consent": String(consent) };
      const post = (path: string, body: object) => call(w, "POST", path, { token: "vck_synthetic", headers, body });
      const thread = await post(threadsPath(owner), {});
      assert.equal(thread.status, 201);
      const res = await post(turnsPath(owner, thread.json.threadId), { text: people });
      assert.equal(res.status, 200, res.body);
      assert.equal(res.json.matchCheck, owner === subject && consent ? "people" : undefined);
    }
  } finally { w.cleanup(); }
});

test("T-055.8 a linked read-only thread cannot carry or run a matching action", async () => {
  const vid = "preprod.11111111-1111-4111-8111-111111111111";
  const pl = "preprod.22222222-2222-4222-8222-222222222222";
  const persons = devPairingFromEnv({
    VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "1", VC_TEST_VIDYSEA_DEV_SUBJECT: vid, VC_TEST_PATHLYNKS_PREPROD_SUBJECT: pl,
  }, new Map());
  assert.ok(persons);
  const w = chatWorld({ deps: { persons } });
  try {
    const token = await studentToken(adult(pl, tenant));
    const other = await studentToken(adult(vid, "vidysea-dev"));
    const thread = await newThread(w, token, pl);
    const vidThread = await newThread(w, other, vid);
    const current = await call(w, "POST", turnsPath(pl, thread), { token, body: { text: people } });
    assert.equal(current.json.matchCheck, "people");
    const history = await call(w, "GET", threadsPath(vid) + "/" + thread, { token: other });
    assert.equal(history.json.readOnlySite, "PathLynks");
    assert.doesNotMatch(history.body, /matchCheck/);
    const foreign = await call(w, "POST", turnsPath(pl, vidThread), { token, body: { text: categories } });
    assert.equal(foreign.status, 409);
    assert.equal(foreign.json.error, "thread_on_other_site");
    assert.doesNotMatch(foreign.body, /matchCheck/);
  } finally { w.cleanup(); }
});

test("T-055.8 no match selector on refusal, stress, crisis, other tools, missing consent, other tenants or errors", async () => {
  const w = chatWorld();
  try {
    for (const [claims, text, status] of [
      [adult(id, tenant), "What are my top 10 career categories for stu-42?", 200],
      [adult(id, tenant), "I am stressed. " + people, 200],
      [adult(id, tenant), CRISIS_TEXT + " " + categories, 200],
      [adult(id, tenant), "What is my learning style?", 200],
      [minor(id, tenant), categories, 200],
      [adult(id, "vidysea-dev"), people, 200],
      [adult(id, "pathlynks"), categories, 200],
      [adult(id, tenant), "", 400],
    ] as const) {
      const token = await studentToken(claims);
      const thread = await newThread(w, token, id);
      const res = await call(w, "POST", turnsPath(id, thread), { token, body: { text } });
      assert.equal(res.status, status, res.body);
      assert.equal("matchCheck" in res.json, false);
    }
  } finally { w.cleanup(); }
});
