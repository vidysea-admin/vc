/**
 * P1 U8 (spec A16b, D-093 item 6A/4A; B21 startApi wiring): the profile routes, the proposed-fact flow, and the chat routes over a real
 * HTTP server through startApi. Fake Db and mock provider only (B8); invented students and facts (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES, VC_DB_NAME, confirmErasure, requestErasure } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { GoLiveRefusedError } from "../src/go-live-gate.js";
import { DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { ChatConfigError, isChatEventFact } from "../src/chat.js";
import { JwtConfigError } from "../src/auth.js";
import { startApi } from "../src/index.js";
import { MASTER_KEY } from "./admin-fixtures.js";
import { API_ROUTES } from "../src/server.js";
import { SignJWT, type JWTPayload } from "jose";
import { addPartner, createMongoPartnerStore } from "../src/partners.js";
import { createJwtVerifier, jwtConfigFromEnv } from "../src/auth.js";
import { CRISIS_TEXT, GERMANY_QUESTION, adult, call, chatWorld, cleanupGates, gatesFixture, kbAnswerProvider, minor, newThread, profilePath, recordingKb, settle, studentToken, studentVerifier, threadsPath, turnsPath, SKILLS_DIR, SPEAKERS } from "./chat-fixtures.js";
import { generateKeyPairSync } from "node:crypto";
import { CHAIN_ENV, GOOD_CLAIM, SEARCH_EMPTY, assertRefusedNamingB13, chainRequestInput, realB13IsSigned, realGatesWithB13Pending, stubOllamaFetch, stubOllamaRouted } from "./anonymous-fixtures.js";
import { MockProvider, RulesProvider, isRetryableProviderError } from "@vc/providers";
import { PROVIDER_APOLOGY_TEXT, STUDENT_CRISIS_MESSAGE, createStudentFactExtractor, detectLanguageOffline, loadSkill } from "@vc/engine";
import { CHAIN_MONTHLY_CAP_ENV, ChainBudgetExhaustedError, ChainSpendCapError, createChainSpendGuard, parseChainMonthlyCap } from "../src/index.js";

const enabledPolicy=async()=>({...DEFAULT_MEMORY_POLICY});
const PATHLYNKS = [{ key: "grade", value: "Grade 12, CBSE", source: "pathlynks" as const }];
const proposeGermany = () => [{ key: "target_country", value: "Germany" }];

/** Like assert.rejects for startApi, but if it wrongly starts, stop the server first so the failure is a clean red and not a hung process. `check` may assert more about the refusal. */
async function mustRefuse(p: Promise<{ stop(): Promise<void> }>, err: new (...a: never[]) => Error, check?: (e: unknown) => void): Promise<void> {
  let api: { stop(): Promise<void> } | undefined;
  try {
    api = await p;
  } catch (e) {
    assert.ok(e instanceof err, `expected ${err.name}`);
    check?.(e);
    return;
  }
  await api.stop();
  assert.fail("startApi started, but it must have refused");
}

async function askOnce(w: ReturnType<typeof chatWorld>, token: string, threadId: string, id: string) {
  const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: id } });
  assert.equal(res.status, 200);
  await settle(); // p1-lk9 C2: extraction runs after the reply
  return res;
}

test("A16b: the profile shows the Pathlynks-supplied facts as in use and nothing else when the student has said nothing storable", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, profile: { facts: async () => PATHLYNKS } } });
  try {
    const token = await studentToken(adult());
    const res = await call(w, "GET", profilePath("stu-1"), { token });
    assert.equal(res.status, 200);
    assert.deepEqual({facts:res.json.facts,proposed:res.json.proposed}, { facts: PATHLYNKS, proposed: [] });
    assert.equal(res.json.memory.items[0].readOnly,true);
  } finally {
    w.cleanup();
  }
});

test("A16b: a fact heard in chat is proposed back, is NOT in the facts in use, and only becomes one after the student confirms it", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, profile: { facts: async () => PATHLYNKS }, extractFacts: async () => proposeGermany() } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    await askOnce(w, token, threadId, "p-1");
    const before = await call(w, "GET", profilePath("stu-1"), { token });
    assert.deepEqual(before.json.facts, PATHLYNKS, "an unconfirmed chat fact is never in use");
    assert.equal(before.json.proposed.length, 1);
    const proposed = before.json.proposed[0];
    assert.deepEqual([proposed.key, proposed.value, proposed.status], ["target-country", "Germany", "proposed"]);
    assert.equal(proposed.pendingChange.value,"Germany");assert.ok(proposed.pendingChange.candidateId);assert.ok(proposed.pendingChange.version);
    const done = await call(w, "POST", `/v1/students/stu-1/chat/profile/facts/${proposed.factId}/decision`, { token, body: { action: "confirm" } });
    assert.equal(done.status, 200);
    assert.deepEqual(done.json.proposed, []);
    assert.deepEqual(done.json.facts, [...PATHLYNKS, { key: "target-country", value: "Germany", source: "student-confirmed" }]);
  } finally {
    w.cleanup();
  }
});

test("vidysea-53 P2: a question or comparison the student asked is never offered as a profile fact", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => [
    { key: "career pay comparison", value: "MBA vs data science (student asked which pays better)" },
    { key: "interest", value: "which pays better, MBA or data science?" },
    { key: "question", value: "fees in Germany" },
    { key: "interest", value: "data science" },
  ] } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    await askOnce(w, token, threadId, "p-ev");
    const { proposed } = (await call(w, "GET", profilePath("stu-1"), { token })).json;
    assert.deepEqual(proposed.map((f: { key: string; value: string }) => [f.key, f.value]), [["interest", "data science"]]);
  } finally {
    w.cleanup();
  }
});

test("vidysea-53 P2 review: isChatEventFact keeps real statements (negative constraints included) and drops questions in any wording", () => {
  const keep: Array<[string, string]> = [
    ["interest", "data science"], ["target_country", "Germany"], ["budget", "20 lakh"], ["budget", "10 lakh"], ["intended_major", "computer science"],
    ["constraint", "needs scholarship"], ["constraint", "Do not want loans"], ["preference", "Do not want to go to a cold country"],
    ["constraint", "Can't afford more than 10 lakh"], ["preference", "Can only study in English"], ["interest", "Does not like maths"],
    ["constraint", "Should be under 15 lakh"], ["constraint", "Where possible, near family"], ["constraint", "What matters most is cost"],
    ["intended_major", "comparative literature"], ["intended_major", "Comparative Politics"], ["constraint", "parents asked to stay near home"],
    ["target_country", "Canada"], ["interest", "questionnaire design"], ["preference", "public vs private universities - prefers public"],
    ["interest", "SQL query languages"], ["interest", "Question answering systems NLP"], ["interest", "Data science vs analytics roles"],
    ["preference", "Do-it-yourself electronics"], ["constraint", "asked by parents to stay in India"],
  ];
  const drop: Array<[string, string]> = [
    ["career pay comparison", "MBA vs data science (student asked which pays better)"], ["career_comparison", "MBA/data science"],
    ["interest", "which pays better, MBA or data science?"], ["question", "fees in Germany"], ["interest", "MBA ya data science kaun sa better hai"],
    ["interest", "एमबीए या डेटा साइंस कौन सा बेहतर है"], ["interest", "student wanted to know about fees"], ["interest", "student requested scholarship list"],
    ["interest", "difference between MBA and MS"], ["interest", "student wondering about MBA"], ["interest", "pros and cons of MBA"],
    ["interest", "asked about fees in Canada"], ["student_query", "scholarships"], ["request", "list top universities in Canada"],
    ["interest", "MBA or MS: which is better"],
  ];
  assert.deepEqual(keep.filter(([k, v]) => isChatEventFact(k, v)), []);
  assert.deepEqual(drop.filter(([k, v]) => !isChatEventFact(k, v)), []);
});

test("A16b: a student corrects a wrongly heard fact (the corrected value is redacted and confirmed) and erases another", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => [{ key: "budget", value: "10 lakh" }, { key: "city", value: "Pune" }] } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    await askOnce(w, token, threadId, "p-2");
    const { proposed } = (await call(w, "GET", profilePath("stu-1"), { token })).json;
    const budget = proposed.find((f: { key: string }) => f.key === "budget");
    const city = proposed.find((f: { key: string }) => f.key === "city");
    const corrected = await call(w, "POST", `/v1/students/stu-1/chat/profile/facts/${budget.factId}/decision`, { token, body: { action: "correct", value: "12 lakh, call 9876543210" } });
    assert.deepEqual(corrected.json.facts, [{ key: "budget", value: "12 lakh, call [PHONE]", source: "student-confirmed" }]);
    const erased = await call(w, "POST", `/v1/students/stu-1/chat/profile/facts/${city.factId}/decision`, { token, body: { action: "erase" } });
    assert.equal(erased.status, 200);
    assert.deepEqual(erased.json.proposed, []);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 1);
  } finally {
    w.cleanup();
  }
});

test("A16b: a decision on a fact that does not exist, or on another student's fact, is 404; a bad decision body is 400", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => proposeGermany() } });
  try {
    const t1 = await studentToken(adult("stu-1"));
    const t2 = await studentToken(adult("stu-2"));
    const threadId = await newThread(w, t1);
    await askOnce(w, t1, threadId, "p-3");
    const factId = (await call(w, "GET", profilePath("stu-1"), { token: t1 })).json.proposed[0].factId;
    assert.equal((await call(w, "POST", `/v1/students/stu-2/chat/profile/facts/${factId}/decision`, { token: t2, body: { action: "confirm" } })).status, 404);
    assert.equal((await call(w, "POST", "/v1/students/stu-1/chat/profile/facts/nope/decision", { token: t1, body: { action: "confirm" } })).status, 404);
    for (const body of [{ action: "correct" }, { action: "delete" }, { action: "confirm", extra: 1 }, {}]) {
      assert.equal((await call(w, "POST", `/v1/students/stu-1/chat/profile/facts/${factId}/decision`, { token: t1, body })).status, 400, JSON.stringify(body));
    }
    assert.equal((await call(w, "GET", profilePath("stu-1"), { token: t1 })).json.proposed.length, 1, "the fact is untouched");
  } finally {
    w.cleanup();
  }
});

test("D-093 4A: for an under-18 student without consent nothing is extracted or proposed, so no fact row is created", async () => {
  let extractCalls = 0;
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => (extractCalls++, proposeGermany()) } });
  try {
    const token = await studentToken(minor());
    const threadId = await newThread(w, token);
    await askOnce(w, token, threadId, "p-4");
    assert.equal(extractCalls, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
  } finally {
    w.cleanup();
  }
});

test("a Pathlynks profile outage is a 503 profile_unavailable (never an empty profile that hides what is in use), with no cause in the body", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, profile: { facts: async () => { throw new Error("pathlynks down: token=secret-123"); } } } });
  try {
    const token = await studentToken(adult());
    const res = await call(w, "GET", profilePath("stu-1"), { token });
    assert.equal(res.status, 503);
    assert.deepEqual(res.json, { error: "profile_unavailable" });
    assert.ok(!JSON.stringify(w.logs).includes("secret-123"));
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Over real HTTP and startApi
// ---------------------------------------------------------------------------

const counsellorKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const counsellorVerifier = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_PUBLIC_KEY: counsellorKeys.publicKey.export({ type: "spki", format: "pem" }).toString() }));
const httpBase = (extra: Record<string, unknown> = {}) => ({ port: 0, verifier: counsellorVerifier, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, ...extra });

test("Q1/Q14: default live profile grounds ordinary guidance, projects grade only and never looks up an unconsented student", async () => {
  const fake=createFakeMongoClient(), f=gatesFixture(), provider=kbAnswerProvider(), calls:string[]=[];
  const api=await startApi({MONGODB_URL:"mongodb://fake-host/ignored",VC_GATE_APPROVER:"Umesh",VC_ROLLOUT_PATHLYNKS:"students",VC_ROLLOUT_VIDYSEA:"students",VC_CHAT_ENABLED:"true",VC_ADMIN_MASTER_KEY:MASTER_KEY},{clientFactory:()=>fake.client,admin:{sources:{siteId:"pathlynks",sources:[]},pathlynks:{
    getStudentProfile:async(id)=>{calls.push(id);return {status:"ok",data:{name:"Synthetic Name",grade:"12",date_of_birth:"DOB-PROFILE-CANARY",detailed_report:"REPORT-PROFILE-CANARY"}};},
    getSavedCareers:async()=>({status:"ok",data:[]}),getCompareList:async()=>({status:"ok",data:[]}),getAssessmentStatus:async()=>({status:"ok",data:null}),
  }},http:httpBase({provider,chat:{memoryPolicyForTenant:enabledPolicy,kb:recordingKb(),speakers:SPEAKERS,gatesDir:f.gates,verifier:studentVerifier()}})});
  try{
    const base=`http://127.0.0.1:${api.port}`;
    for(const person of [adult("live-profile","pathlynks"),minor("no-consent-profile","pathlynks")]){
      const headers={authorization:`Bearer ${await studentToken(person)}`,"content-type":"application/json"};
      const created=await fetch(`${base}${threadsPath(person.studentId as string)}`,{method:"POST",headers});assert.equal(created.status,201);
      const {threadId}=await created.json() as {threadId:string};
      const response=await fetch(`${base}${turnsPath(person.studentId as string,threadId)}`,{method:"POST",headers,body:JSON.stringify({text:GERMANY_QUESTION,clientTurnId:"live-profile-1"})});assert.equal(response.status,200);
    }
    const sent=JSON.stringify(provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)?.input);
    assert.match(sent,/"key":"grade","value":"12","source":"pathlynks"/);
    assert.doesNotMatch(sent,/Synthetic Name|DOB-PROFILE-CANARY|REPORT-PROFILE-CANARY/);
    assert.ok(calls.length>0);assert.ok(calls.every(id=>id==="live-profile"));
  }finally{await api.stop();cleanupGates(f);}
});

test("startApi: flag off -> a chat path answers exactly like an unknown /v1 path over real HTTP, and no gate file is read", async () => {
  const fake = createFakeMongoClient();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored" },
    { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: "Z:/does/not/exist", verifier: studentVerifier() } }) },
  );
  try {
    const token = await studentToken(adult());
    const chat = await fetch(`http://127.0.0.1:${api.port}${threadsPath("stu-1")}`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    const unknown = await fetch(`http://127.0.0.1:${api.port}/v1/students/stu-1/nothing`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    assert.equal(chat.status, unknown.status);
    assert.equal(await chat.text(), await unknown.text());
    assert.deepEqual(fake.dbFor(VC_DB_NAME).collection("chat_threads").all(), []);
  } finally {
    await api.stop();
  }
});

test("startApi: flag on with a temp copy of the real repo gates (B13 set back to pending) refuses to start, BEFORE connecting to Mongo", async () => {
  // pc-hardening-7 (ISS-pc-hardening-3-2): the gates dir is passed explicitly (no live repo state), and mustRefuse stops a server that wrongly started, so a failure is a clean red, not a hung file run.
  const fake = createFakeMongoClient();
  const g = realGatesWithB13Pending();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  try {
    await mustRefuse(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true" },
        { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: g.gates, verifier: studentVerifier() } }) },
      ),
      GoLiveRefusedError,
      assertRefusedNamingB13, // pc-hardening-8 S2 (ISS-pc-hardening-7-2): B13 is the reason, not some other closed gate in the copy
    );
    assert.equal(connected, 0);
  } finally {
    cleanupGates(g);
  }
});

test("startApi: chat flag on, NO gatesDir and VC_GATE_APPROVER unset -> the default gates dir (the real repo qa/gates) refuses to start, BEFORE connecting to Mongo", async () => {
  // pc-hardening-8 S3 (ISS-pc-hardening-7-3): exercises the DEFAULT_GATES_DIR wiring in startApi (no gatesDir passed). The real B13 record is read only; with no approver in env
  // the refusal is the needs-VC_GATE_APPROVER reason (any signer), and if B13 were ever reset to pending it must still name B13. mustRefuse stops a wrongly started server.
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  await mustRefuse(
    startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_CHAT_ENABLED: "true" },
      { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, verifier: studentVerifier() } }) },
    ),
    GoLiveRefusedError,
    (e) => {
      const b13Failure = assertRefusedNamingB13(e);
      if (realB13IsSigned()) assert.ok(b13Failure.includes("B13-signed needs VC_GATE_APPROVER (the repo approver) to be set"), b13Failure);
    },
  );
  assert.equal(connected, 0);
});

test("startApi: flag on with the gate open but no student JWT configuration is a config error before connecting (no silent fall-back to the counsellor key)", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  try {
    await mustRefuse(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_AUDIENCE: "vc-api", VC_JWT_ALGORITHMS: "HS256", VC_JWT_HS256_SECRET: "synthetic-counsellor-secret-0123456789abcdef" },
        { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates } }) },
      ),
      JwtConfigError,
    );
    await assert.rejects(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true" },
        { clientFactory: () => fake.client, http: httpBase({ chat: { gatesDir: f.gates, verifier: studentVerifier() } }) },
      ),
      ChatConfigError,
    );
    assert.equal(connected, 0);
  } finally {
    cleanupGates(f);
  }
});

test("startApi: flag on and gate open -> a student creates a thread and asks a question over real HTTP; the rows land in virtual_counsellor under the student's tenant; a counsellor-key token is refused", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true" },
    { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const token = await studentToken(adult());
    const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
    const created = await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers });
    assert.equal(created.status, 201);
    const { threadId } = (await created.json()) as { threadId: string };
    const turn = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: "h-1" }) });
    assert.equal(turn.status, 200);
    assert.equal(((await turn.json()) as { state: string }).state, "ok");
    const rows = fake.dbFor(VC_DB_NAME).collection<{ tenantId?: string }>("chat_turns").all();
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.tenantId === "tenant-a"));
    const counsellor = await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers: { authorization: `Bearer ${await studentToken({ tenant: "tenant-a", counsellorId: "c-1", role: "counsellor" })}` } });
    assert.equal(counsellor.status, 403);
    const noToken = await fetch(`${base}/v1/students/stu-1/erasure-requests`, { method: "POST" });
    assert.equal(noToken.status, 401, "the counsellor routes are untouched");
  } finally {
    await api.stop();
    cleanupGates(f);
  }
});

// ---------------------------------------------------------------------------
// P1 LK1w: the student chat surface runs on the text chain (VC_TEXT_CHAIN); the scribe / classifier provider does not move.
// ---------------------------------------------------------------------------

/** Like mustRefuse, matching the refusal by message; a startApi that wrongly starts is stopped first so a red run fails instead of hanging on an open server. */
async function mustRefuseWith(p: Promise<{ stop(): Promise<void> }>, message: RegExp): Promise<void> {
  let api: { stop(): Promise<void> } | undefined;
  try {
    api = await p;
  } catch (e) {
    assert.match(String((e as Error).message), message);
    return;
  }
  await api.stop();
  assert.fail("startApi started, but it must have refused");
}

async function chatTurnOverHttp(env: Record<string, string | undefined>, scribe: ReturnType<typeof kbAnswerProvider>) {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", ...env },
    { clientFactory: () => fake.client, http: httpBase({ provider: scribe, chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
    const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
    const turn = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: "lk1w-1" }) });
    assert.equal(turn.status, 200);
    return (await turn.json()) as { state: string };
  } finally {
    await api.stop();
    cleanupGates(f);
  }
}

test("LK1w: VC_TEXT_CHAIN set -> a student chat turn is answered by the chain (Ollama hop on the wire) and the injected scribe/classifier provider is not called", async () => {
  const stub = stubOllamaFetch({ claims: [GOOD_CLAIM] });
  const scribe = kbAnswerProvider();
  try {
    const out = await chatTurnOverHttp(CHAIN_ENV, scribe);
    assert.equal(out.state, "ok");
    assert.ok(stub.calls.length >= 1, "the chain hop was called");
    assert.match(stub.calls[0]!.url, /^http:\/\/ollama\.synthetic\.test\/api\/chat$/);
    assert.equal(JSON.parse(stub.calls[0]!.body).model, "glm-5.3-flash", "the chain's first hop, in config order");
    // P1 LK7: the LK5 safety screen runs on the classifier's base provider (D-105 Q4), so that provider is asked for the screen and for nothing else.
    assert.deepEqual(scribe.calls.filter((c) => c.skillName !== "concern-classifier"), [], "the current provider (scribe/classifier base) never served the student turn (only the safety screen ran on it)");
  } finally {
    stub.restore();
  }
});

test("LK1w: VC_TEXT_CHAIN unset -> the student chat turn uses the current provider and nothing is sent to Ollama", async () => {
  const stub = stubOllamaFetch({ claims: [GOOD_CLAIM] });
  const scribe = kbAnswerProvider();
  try {
    const out = await chatTurnOverHttp({}, scribe);
    assert.equal(out.state, "ok");
    assert.ok(scribe.calls.length >= 1);
    assert.equal(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});

test("LK1w: VC_TEXT_CHAIN does not replace the scribe provider config: with no injected provider, no VC_LLM_PROVIDER and the classifier injected (so only the scribe base is read), startApi still refuses before connecting", async () => {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
  await mustRefuseWith(startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", ...CHAIN_ENV }, { clientFactory: () => fake.client, http: { port: 0, verifier: counsellorVerifier, skillsDir: SKILLS_DIR, escalationForTenant: (() => ({})) as never } }), /VC_LLM_PROVIDER/);
  assert.equal(connected, 0);
});

test("LK1w: a bad chain (no OLLAMA_API_KEY) is a startup config error before connecting, and its message never carries a key", async () => {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
  await mustRefuseWith(startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_TEXT_CHAIN: "default" }, { clientFactory: () => fake.client, http: httpBase() }), /OLLAMA_API_KEY/);
  assert.equal(connected, 0);
});

// ---------------------------------------------------------------------------
// p1-lk6 (D-104, D-105): the student's original words become English KG facts, with the original-language quote kept as the source
// ---------------------------------------------------------------------------

const HINDI_Q = "जर्मनी में सार्वजनिक विश्वविद्यालयों की ट्यूशन फीस कितनी है? मैं वहाँ एमबीए करना चाहता हूँ";
const lk6Cand = (key: string, value: unknown, quote: string, turnId: string) => ({ key, value, source: { type: "transcript", quote, turnId }, confidence: 0.8, purposeTags: ["profile_synthesis"], sensitivity: "low" });
/** A text provider that answers the KB question and, for fact-extraction, cites the turn id it was given. */
function lk6Provider(candidates: (turnId: string) => unknown[], onExtract?: () => void): MockProvider {
  const p = kbAnswerProvider();
  p.setResponse("fact-extraction", ((input: { turns: { turnId: string }[] }) => {
    onExtract?.();
    return { facts: candidates(input.turns[0]!.turnId) };
  }) as never);
  return p;
}

test("p1-lk6: a Devanagari chat turn is stored as written, and the proposed fact is English with the Devanagari quote kept as its source", async () => {
  const provider = lk6Provider((turnId) => [lk6Cand("target_country", "Germany", "जर्मनी में", turnId), lk6Cand("intended_degree", "MBA", "एमबीए करना चाहता हूँ", turnId)]);
  const w = chatWorld({ provider, deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: HINDI_Q, clientTurnId: "lk6-1" } });
    assert.equal(res.status, 200);
    await settle();
    const rows = w.fakeDb.collection<any>(COLLECTION_NAMES.profile_facts).all().sort((x, y) => x.key.localeCompare(y.key));
    assert.deepEqual(rows.map((r) => [r.key, r.value, r.quote, r.sourceLang, r.status]), [
      ["intended_degree", "MBA", "एमबीए करना चाहता हूँ", "hi", "proposed"],
      ["target_country", "Germany", "जर्मनी में", "hi", "proposed"],
    ]);
    const user = w.fakeDb.collection<any>("chat_turns").all().find((t) => t.role === "user");
    assert.equal(user.text, HINDI_Q, "the original message is stored as written, not translated");
    const view = (await call(w, "GET", profilePath("stu-1"), { token })).json;
    assert.deepEqual(view.proposed.map((p: any) => [p.key, p.value]).sort(), [["intended_degree", "MBA"], ["target-country", "Germany"]]);
    assert.ok(view.proposed.every((p:any)=>p.quote===undefined), "legacy proposed fields remain unchanged");
    assert.ok(view.proposed.some((p:any)=>p.pendingChange?.quote==="जर्मनी में"&&p.pendingChange.sourceLang==="hi"&&p.pendingChange.candidateId&&p.pendingChange.version),"candidate metadata carries its original provenance");
    assert.ok(view.memory.items.some((i:any)=>i.quote==="जर्मनी में"&&i.sourceLang==="hi"),"additive memory projection exposes truthful original-language provenance");
  } finally {
    w.cleanup();
  }
});

test("p1-lk6: a fact whose quote is not in the student's words is never proposed", async () => {
  const provider = lk6Provider((turnId) => [lk6Cand("target_country", "Germany", "I want to study in Germany", turnId)]);
  const w = chatWorld({ provider, deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    assert.equal((await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: HINDI_Q, clientTurnId: "lk6-2" } })).status, 200);
    await settle();
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
  } finally {
    w.cleanup();
  }
});

test("p1-lk6: an under-18 student without guardian consent makes no extraction call", async () => {
  let calls = 0;
  const provider = lk6Provider((turnId) => [lk6Cand("target_country", "Germany", "जर्मनी में", turnId)], () => void (calls += 1));
  const w = chatWorld({ provider, deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) } });
  try {
    const token = await studentToken(minor());
    const threadId = await newThread(w, token);
    assert.equal((await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: HINDI_Q, clientTurnId: "lk6-3" } })).status, 200);
    assert.equal(calls, 0);
    assert.equal(provider.calls.filter((c) => c.skillName === "fact-extraction").length, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
  } finally {
    w.cleanup();
  }
});

test("p1-lk6: extraction failure never fails the turn; the log has the event name, no student words or quote", async () => {
  const provider = lk6Provider(() => {
    throw new Error(`upstream echoed: ${HINDI_Q} 9876543210`);
  });
  const w = chatWorld({ provider, deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: HINDI_Q, clientTurnId: "lk6-4" } });
    assert.equal(res.status, 200);
    assert.equal(res.json.state, "ok");
    await settle();
    assert.ok(w.logs.some((l: any) => l.event === "chat_fact_extraction_failed"));
    const logged = JSON.stringify(w.logs);
    assert.ok(!logged.includes("जर्मनी") && !logged.includes("9876543210"));
    assert.equal(w.fakeDb.collection<any>("chat_turns").all().filter((t) => t.role === "assistant").length, 1, "the turn was stored");
  } finally {
    w.cleanup();
  }
});

test("p1-lk6: startApi wires the default extractor for chat when none is injected, over the default text provider", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const provider = lk6Provider((turnId) => [lk6Cand("target_country", "Germany", "जर्मनी में", turnId)]);
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true" },
    { clientFactory: () => fake.client, http: httpBase({ provider, chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
    const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
    const turn = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: HINDI_Q, clientTurnId: "lk6-5" }) });
    assert.equal(turn.status, 200);
    await settle();
    const rows = fake.dbFor(VC_DB_NAME).collection<any>("profile_facts").all();
    assert.deepEqual(rows.map((r) => [r.key, r.value, r.quote, r.sourceLang]), [["target_country", "Germany", "जर्मनी में", "hi"]]);
  } finally {
    await api.stop();
    cleanupGates(f);
  }
});

test("p1-lk6: an injected extractFacts still wins over the default", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const provider = lk6Provider((turnId) => [lk6Cand("target_country", "Germany", "जर्मनी में", turnId)]);
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true" },
    { clientFactory: () => fake.client, http: httpBase({ provider, chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier(), extractFacts: async () => [{ key: "city", value: "Pune" }] } }) },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
    const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
    await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: HINDI_Q, clientTurnId: "lk6-6" }) });
    await settle();
    assert.deepEqual(fake.dbFor(VC_DB_NAME).collection<any>("profile_facts").all().map((r) => r.key), ["city"]);
    assert.ok(!provider.calls.some((c) => c.skillName === "fact-extraction"));
  } finally {
    await api.stop();
    cleanupGates(f);
  }
});

test("p1-lk6: a crisis turn is answered with the fixed helpline text and is never sent to the fact extractor model", async () => {
  let calls = 0;
  const provider = lk6Provider((turnId) => [lk6Cand("feeling", "wants to die", "kill myself", turnId)], () => void (calls += 1));
  const w = chatWorld({ provider, deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: "I want to kill myself", clientTurnId: "lk6-7" } });
    assert.equal(res.status, 200);
    assert.equal(res.json.state, "escalated");
    assert.equal(calls, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// p1-lk9 C2: fact extraction runs detached, after the reply
// ---------------------------------------------------------------------------

/** Records every unhandled rejection while the test runs (an extraction that rejects after the reply must never become one). */
function watchUnhandled() {
  const seen: unknown[] = [];
  const h = (e: unknown) => void seen.push(e);
  process.on("unhandledRejection", h);
  return { seen, stop: () => void process.off("unhandledRejection", h) };
}
/** Fails (instead of hanging the suite) when `p` has not settled within `ms`. */
function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(`${what} did not return within ${ms} ms`)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}
function deferred() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
}

test("p1-lk9 C2: an extractor that never resolves does not block the reply, and the reply is complete", async () => {
  let started = 0;
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: () => (started++, new Promise(() => undefined)) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await within(call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c2-1" } }), 3000, "the turn");
    assert.equal(res.status, 200);
    assert.equal(res.json.state, "ok");
    assert.ok(res.json.claims.length >= 1);
    await settle();
    assert.equal(started, 1, "control: the extractor was started (this is not a turn that skipped extraction)");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 2, "the turn was stored");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.student_usage).all().filter(row => row.month !== undefined).length, 1, "and counted once in the monthly usage row");
  } finally {
    w.cleanup();
  }
});

test("p1-lk9 C2: an extractor that rejects is logged text-free and is never an unhandled rejection; the turn is unaffected", async () => {
  const watch = watchUnhandled();
  const w = chatWorld({
    deps: {
      memoryPolicyForTenant:enabledPolicy,
      extractFacts: async () => {
        throw new Error(`extractor echoed: ${GERMANY_QUESTION} 9876543210`);
      },
    },
  });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c2-2" } });
    assert.equal(res.status, 200);
    await settle();
    assert.ok(w.logs.some((l: any) => l.event === "chat_fact_extraction_failed"), "the failure is logged");
    assert.ok(!JSON.stringify(w.logs).includes("9876543210") && !JSON.stringify(w.logs).includes("Germany"), "the log has no student words");
    assert.deepEqual(watch.seen, [], "no unhandled rejection");
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0);
  } finally {
    watch.stop();
    w.cleanup();
  }
});

test("p1-lk9 C2: a throwing logger and a synchronous extractor throw are also never an unhandled rejection", async () => {
  const watch = watchUnhandled();
  const w = chatWorld({
    deps: {
      memoryPolicyForTenant:enabledPolicy,
      extractFacts: (() => {
        throw new Error("sync boom");
      }) as never,
      log: () => {
        throw new Error("logger down");
      },
    },
  });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c2-3" } });
    assert.equal(res.status, 200);
    await settle();
    assert.deepEqual(watch.seen, []);
  } finally {
    watch.stop();
    w.cleanup();
  }
});

test("p1-lk9 C2: an erasure that starts after the reply but before extraction resolves still prevents the fact write (StudentFencedError on the detached path)", async () => {
  const watch = watchUnhandled();
  const d = deferred();
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => (await d.gate, proposeGermany()) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await within(call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c2-4" } }), 3000, "the turn");
    assert.equal(res.status, 200);
    const db = w.deps.dbForTenant("tenant-a");
    const { requestId } = await requestErasure(db, { studentId: "stu-1", requestedBy: "counsellor-7", reason: "student_request" });
    await confirmErasure(db, { requestId, confirmedBy: "admin-2" });
    d.release();
    await settle();
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, 0, "no fact row exists for an erased student");
    assert.deepEqual(watch.seen, [], "the fence refusal is not an unhandled rejection");
  } finally {
    watch.stop();
    w.cleanup();
  }
});

test("p1-lk9 C2: proposed facts are absent from GET chat/profile while extraction is pending and appear once it resolves", async () => {
  const d = deferred();
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => (await d.gate, proposeGermany()) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await within(call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text: GERMANY_QUESTION, clientTurnId: "c2-5" } }), 3000, "the turn");
    assert.equal(res.status, 200);
    assert.deepEqual((await call(w, "GET", profilePath("stu-1"), { token })).json.proposed, [], "pending: nothing proposed yet");
    d.release();
    await settle();
    const after = (await call(w, "GET", profilePath("stu-1"), { token })).json;
    assert.deepEqual(
      after.proposed.map((p: { key: string; value: string; status: string }) => [p.key, p.value, p.status]),
      [["target-country", "Germany", "proposed"]],
    );
  } finally {
    w.cleanup();
  }
});

test("p1-lk9 C2: extraction still happens only in the stores-text branch (a replay and an unconsented minor never start it)", async () => {
  let started = 0;
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, extractFacts: async () => (started++, proposeGermany()) } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const body = { text: GERMANY_QUESTION, clientTurnId: "c2-6" };
    await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    await settle();
    assert.equal(started, 1);
    const replay = await call(w, "POST", turnsPath("stu-1", threadId), { token, body });
    assert.equal(replay.status, 200);
    const kid = await studentToken(minor("stu-2", "tenant-a"));
    const kt = await newThread(w, kid, "stu-2");
    await call(w, "POST", turnsPath("stu-2", kt), { token: kid, body: { text: GERMANY_QUESTION, clientTurnId: "c2-8" } });
    await settle();
    assert.equal(started, 1, "a replay and an unconsented turn started no extraction");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// P1 LK7 (D-105): the model language detector and the safety screen on the authenticated chat path; the monthly spend cap on the text chain
// ---------------------------------------------------------------------------

/** A chat session over real HTTP through startApi. `scribe` is the injected base provider (the concern classifier's base). */
async function lk7Session(env: Record<string, string | undefined>, scribe: MockProvider, extra: { chat?: Record<string, unknown>; http?: Record<string, unknown> } = {}) {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", ...env },
    { clientFactory: () => fake.client, http: httpBase({ provider: scribe, ...(extra.http ?? {}), chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier(), ...(extra.chat ?? {}) } }) },
  );
  const base = `http://127.0.0.1:${api.port}`;
  const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
  const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
  let n = 0;
  return {
    api,
    async ask(text: string) {
      const res = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text, clientTurnId: `lk7-${++n}` }) });
      return { status: res.status, json: (await res.json()) as { state: string; message?: string } };
    },
    async close() {
      await api.stop();
      cleanupGates(f);
    },
  };
}
const classifierCalls = (p: MockProvider) => p.calls.filter((c) => c.skillName === "concern-classifier");
const screenOut = (severity: string) => ({ severity, likelyBenign: false, rationale: "synthetic" });
/** One Latin-script word of Hinglish: the offline detector reads this as English, so only the model can say hi-Latn. */
const ONE_MARKER_HINGLISH = "Germany fees kitni";

test("LK7 L1: with VC_TEXT_CHAIN set, an authenticated turn's language comes from the MODEL detector (on the chain wire), and the answer call is told that reply language", async () => {
  assert.equal(detectLanguageOffline(ONE_MARKER_HINGLISH).lang, "en", "precondition: the offline script test alone would say en");
  const stub = stubOllamaRouted({ detect: { lang: "hi-Latn", confidence: 0.9 } });
  const s = await lk7Session(CHAIN_ENV, kbAnswerProvider());
  try {
    const out = await s.ask(ONE_MARKER_HINGLISH);
    assert.equal(out.status, 200);
    const detect = stub.calls.filter((c) => c.kind === "lang-detect");
    assert.equal(detect.length, 1, "exactly one detector call on the chain");
    assert.equal((chainRequestInput(detect[0]!) as { text: string }).text, ONE_MARKER_HINGLISH);
    const answer = stub.calls.filter((c) => c.kind === "other").map(chainRequestInput).find((i) => "evidence" in i);
    assert.equal((answer as { replyLang?: string } | undefined)?.replyLang, "hi-Latn", "the model's language reached the answer call");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 L2: VC_TEXT_CHAIN unset -> no model detector call exists anywhere (offline script test only) and nothing is sent to Ollama", async () => {
  const stub = stubOllamaRouted();
  const scribe = kbAnswerProvider();
  const s = await lk7Session({}, scribe);
  try {
    assert.equal((await s.ask(ONE_MARKER_HINGLISH)).status, 200);
    assert.equal(stub.calls.length, 0);
    assert.equal(scribe.calls.filter((c) => c.skillName === "lang-detect").length, 0, "the base provider is not used as a detector");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 C1: crisisGuard still runs FIRST on the original text: a crisis turn makes no detector, screen or chain call and gets the fixed message", async () => {
  const stub = stubOllamaRouted();
  const scribe = kbAnswerProvider();
  scribe.setResponse("concern-classifier", screenOut("none"));
  const s = await lk7Session(CHAIN_ENV, scribe);
  try {
    const out = await s.ask(CRISIS_TEXT);
    assert.equal(out.status, 200);
    assert.equal(out.json.state, "escalated");
    assert.equal(out.json.message, STUDENT_CRISIS_MESSAGE);
    assert.equal(stub.calls.length, 0, "no chain request of any kind");
    assert.equal(scribe.calls.length, 0, "no screen request either");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 S1: the safety screen is on for authenticated turns by default: 'possible' returns the fixed crisis message with no answer; the screen saw the original text", async () => {
  const scribe = kbAnswerProvider();
  scribe.setResponse("concern-classifier", screenOut("high"));
  const s = await lk7Session({}, scribe);
  try {
    const out = await s.ask(GERMANY_QUESTION);
    assert.equal(out.json.state, "escalated");
    assert.equal(out.json.message, STUDENT_CRISIS_MESSAGE);
    const calls = classifierCalls(scribe);
    assert.equal(calls.length, 1);
    assert.equal((calls[0]!.input as { text: string; guardLevel: string }).text, GERMANY_QUESTION);
    assert.equal((calls[0]!.input as { guardLevel: string }).guardLevel, "none");
  } finally {
    await s.close();
  }
});

test("LK7 S2: a clear screen releases the normal answer; a screen outage fails closed to the fixed crisis message (D-105)", async () => {
  const clear = kbAnswerProvider();
  const s1 = await lk7Session({}, clear);
  try {
    assert.equal((await s1.ask(GERMANY_QUESTION)).json.state, "ok");
    assert.equal(classifierCalls(clear).length, 1);
  } finally {
    await s1.close();
  }
  const down = kbAnswerProvider();
  down.setResponse("concern-classifier", (() => { throw new Error("classifier down"); }) as never);
  const s2 = await lk7Session({}, down);
  try {
    const out = await s2.ask(GERMANY_QUESTION);
    assert.equal(out.json.state, "escalated");
    assert.equal(out.json.message, STUDENT_CRISIS_MESSAGE);
  } finally {
    await s2.close();
  }
});

test("LK7 S3: with the chain set, the screen still runs on the classifier's base provider (D-105 Q4: a task moves to the chain only after its own eval), never on the chain", async () => {
  const stub = stubOllamaRouted();
  const scribe = kbAnswerProvider();
  const s = await lk7Session(CHAIN_ENV, scribe);
  try {
    assert.equal((await s.ask(GERMANY_QUESTION)).json.state, "ok");
    assert.equal(classifierCalls(scribe).length, 1, "the screen ran on the base provider");
    assert.ok(stub.calls.length >= 1, "the answer ran on the chain");
    assert.ok(stub.calls.every((c) => !JSON.parse(c.body).messages[0].content.includes("concern")), "no chain request carries the concern-classifier prompt");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 S4: chat.safetyScreen = false turns the authenticated screen off (no classifier call); a supplied screen provider is the one used", async () => {
  const off = kbAnswerProvider();
  off.setResponse("concern-classifier", screenOut("high"));
  const s1 = await lk7Session({}, off, { chat: { safetyScreen: false } });
  try {
    assert.equal((await s1.ask(GERMANY_QUESTION)).json.state, "ok");
    assert.equal(classifierCalls(off).length, 0);
  } finally {
    await s1.close();
  }
  const base = kbAnswerProvider();
  const own = new MockProvider({ responses: { "concern-classifier": screenOut("high") } });
  const s2 = await lk7Session({}, base, { chat: { safetyScreen: { provider: own } } });
  try {
    assert.equal((await s2.ask(GERMANY_QUESTION)).json.state, "escalated");
    assert.equal(own.calls.length, 1);
    assert.equal(classifierCalls(base).length, 0);
  } finally {
    await s2.close();
  }
});

// -- the monthly spend cap ---------------------------------------------------

test("LK7 P1: VC_TEXT_CHAIN set and the cap missing or invalid -> startApi refuses (fail closed) BEFORE connecting, naming the variable and never a key", async () => {
  for (const bad of [undefined, "", "   ", "abc", "0", "-5", "NaN", "Infinity", "1e999", "0x10", "5 USD", "1,5", "50;"]) {
    const fake = createFakeMongoClient();
    let connected = 0;
    (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
    const env: Record<string, string | undefined> = { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", ...CHAIN_ENV };
    if (bad === undefined) delete env.VC_CHAIN_MONTHLY_CAP_USD;
    else env.VC_CHAIN_MONTHLY_CAP_USD = bad;
    let started: { stop(): Promise<void> } | undefined;
    try {
      started = await startApi(env, { clientFactory: () => fake.client, http: httpBase() });
    } catch (e) {
      assert.ok(e instanceof ChainSpendCapError, `${JSON.stringify(bad)}: ${String(e)}`);
      assert.match((e as Error).message, /VC_CHAIN_MONTHLY_CAP_USD/);
      assert.ok(!(e as Error).message.includes("synthetic-key-not-real"));
    }
    if (started) {
      await started.stop();
      assert.fail(`startApi started with the cap ${JSON.stringify(bad)}`);
    }
    assert.equal(connected, 0, `${JSON.stringify(bad)}: nothing connected`);
  }
});

test("LK7 P2: a valid cap starts the chain; with VC_TEXT_CHAIN unset the cap is not required", async () => {
  assert.equal(CHAIN_MONTHLY_CAP_ENV, "VC_CHAIN_MONTHLY_CAP_USD");
  assert.equal(parseChainMonthlyCap({ VC_CHAIN_MONTHLY_CAP_USD: "50" }), 50);
  assert.equal(parseChainMonthlyCap({ VC_CHAIN_MONTHLY_CAP_USD: " 12.5 " }), 12.5);
  for (const env of [{ ...CHAIN_ENV }, {}]) {
    const fake = createFakeMongoClient();
    const api = await startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", ...env }, { clientFactory: () => fake.client, http: httpBase() });
    await api.stop();
  }
});

test("LK7 G1: the guard reserves the estimate before a request, refuses one that would pass the cap with a NON-retryable error, and settles a reported usage to the actual figure", () => {
  const clock = { d: new Date("2026-11-03T10:00:00.000Z") };
  const lines: unknown[] = [];
  const g = createChainSpendGuard({ capUsd: 1, now: () => clock.d, log: (l) => lines.push(l) });
  const est = (usd: number) => ({ model: "m", estimatedInputTokens: 1, maxOutputTokens: 1, estimatedCostUsd: usd });
  const a = est(0.4);
  g.beforeRequest(a);
  assert.equal(g.spentUsd(), 0.4);
  g.onUsage({ model: "m", estimate: a, actual: "reported", inputTokens: 1, outputTokens: 1, usd: 0.1 });
  assert.ok(Math.abs(g.spentUsd() - 0.1) < 1e-12, "settled to the actual spend");
  const b = est(0.6);
  g.beforeRequest(b);
  g.onUsage({ model: "m", estimate: b, actual: "unreported" });
  assert.ok(Math.abs(g.spentUsd() - 0.7) < 1e-12, "unreported keeps the reservation");
  g.beforeRequest(est(0.3)); // 0.7 + 0.3 = 1.0 is exactly the cap: allowed
  let err: unknown;
  try {
    g.beforeRequest(est(0.0001));
  } catch (e) {
    err = e;
  }
  assert.ok(err instanceof ChainBudgetExhaustedError);
  assert.equal(isRetryableProviderError(err), false, "a budget stop must not fail over to the next hop");
  assert.ok(Math.abs(g.spentUsd() - 1.0) < 1e-12, "a refused request reserves nothing");
  try { g.beforeRequest(est(0.5)); } catch { /* second refusal */ }
  assert.equal(lines.filter((l) => (l as { event: string }).event === "chain_cap_exhausted").length, 1, "one text-free line per month, not per request");
});

test("LK7 G2: the cap is per UTC calendar month: a new month starts at zero, and a usage settled after the month turned does not touch the new month", () => {
  const clock = { d: new Date("2026-11-30T23:59:59.000Z") };
  const g = createChainSpendGuard({ capUsd: 1, now: () => clock.d, log: () => undefined });
  const est = (usd: number) => ({ model: "m", estimatedInputTokens: 1, maxOutputTokens: 1, estimatedCostUsd: usd });
  const old = est(0.9);
  g.beforeRequest(old);
  assert.throws(() => g.beforeRequest(est(0.2)), ChainBudgetExhaustedError);
  clock.d = new Date("2026-12-01T00:00:00.000Z");
  g.beforeRequest(est(0.5));
  g.onUsage({ model: "m", estimate: old, actual: "reported", inputTokens: 1, outputTokens: 1, usd: 0.01 });
  assert.equal(g.spentUsd(), 0.5, "the November settle did not change December");
  assert.equal(g.snapshot().month, "2026-12");
});

test("LK7 E1: when the cap runs out mid-month, student turns get the existing degraded reply over real HTTP (200, never a 500), no request leaves after the stop, and spend never passes the cap", async () => {
  const stub = stubOllamaRouted();
  const lines: unknown[] = [];
  const s = await lk7Session({ ...CHAIN_ENV, VC_CHAIN_MONTHLY_CAP_USD: "0.03" }, kbAnswerProvider(), { http: { chainSpend: { log: (l: unknown) => lines.push(l) } } });
  try {
    const results: { status: number; message?: string; state: string; callsAfter: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const out = await s.ask(GERMANY_QUESTION);
      results.push({ status: out.status, state: out.json.state, message: out.json.message, callsAfter: stub.calls.length });
    }
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
    assert.equal(results[0]!.message?.includes(PROVIDER_APOLOGY_TEXT), false, "the first turn was served");
    const firstDegraded = results.findIndex((r) => r.message?.includes(PROVIDER_APOLOGY_TEXT));
    assert.ok(firstDegraded > 0, `a later turn is degraded: ${JSON.stringify(results)}`);
    for (let i = firstDegraded; i < results.length; i++) {
      assert.ok(results[i]!.message?.includes(PROVIDER_APOLOGY_TEXT), `turn ${i} stays degraded`);
      assert.equal(results[i]!.callsAfter, results[firstDegraded]!.callsAfter, "no request left after the stop");
    }
    const snap = s.api.chainSpend!();
    assert.equal(snap.capUsd, 0.03);
    assert.ok(snap.spentUsd <= 0.03 + 1e-12, `spent ${snap.spentUsd}`);
    assert.ok(snap.capRefusals >= 1);
    assert.ok(lines.some((l) => (l as { event: string }).event === "chain_cap_exhausted"));
    assert.ok(!JSON.stringify(lines).includes("Germany"), "text-free");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 E2: reported token usage settles the spend to the actual figure, so the same cap serves more turns than the reservation alone would", async () => {
  const stub = stubOllamaRouted({ usage: { prompt_eval_count: 100, eval_count: 50 } });
  const s = await lk7Session({ ...CHAIN_ENV, VC_CHAIN_MONTHLY_CAP_USD: "0.03" }, kbAnswerProvider());
  try {
    for (let i = 0; i < 5; i++) {
      const out = await s.ask(GERMANY_QUESTION);
      assert.equal(out.status, 200);
      assert.equal(out.json.message?.includes(PROVIDER_APOLOGY_TEXT), false, `turn ${i} still served`);
    }
    const snap = s.api.chainSpend!();
    assert.ok(snap.spentUsd > 0 && snap.spentUsd < 0.03, `spent ${snap.spentUsd}`);
  } finally {
    await s.close();
    stub.restore();
  }
});

test("LK7 X1: when every hop of the chain fails (the whole chain is exhausted) the turn is the degraded reply, the failover alert still fires, and the exhaustion is counted", async () => {
  const stub = stubOllamaRouted({ status: 503 });
  const errors: string[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(" ")); };
  const s = await lk7Session(CHAIN_ENV, kbAnswerProvider());
  try {
    const out = await s.ask(GERMANY_QUESTION);
    assert.equal(out.status, 200);
    assert.ok(out.json.message?.includes(PROVIDER_APOLOGY_TEXT));
    assert.ok(errors.some((e) => e.includes("provider_failover_exhausted")), "the default alert is kept");
    assert.ok(s.api.chainSpend!().chainExhausted >= 1);
  } finally {
    console.error = realError;
    await s.close();
    stub.restore();
  }
});

// p1-lk7 fix cycle 1: a screen provider that cannot serve concern-classifier must never reach students as "every turn is a crisis".
async function startOverBase(provider: MockProvider | RulesProvider, extraChat: Record<string, unknown> = {}, env: Record<string, string | undefined> = {}) {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
  const f = gatesFixture();
  try {
    const api = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", ...env },
      { clientFactory: () => fake.client, http: httpBase({ provider, chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier(), ...extraChat } }) },
    );
    return { api, connected: () => connected, done: async () => { await api.stop(); cleanupGates(f); } };
  } catch (e) {
    cleanupGates(f);
    return { error: e as Error, connected: () => connected };
  }
}

test("LK7 C1-fix R1: chat on + screen on + a rules base provider (no concern-classifier) -> startApi REFUSES with a named error, before connecting, naming no key", async () => {
  for (const env of [{}, CHAIN_ENV]) {
    const r = await startOverBase(new RulesProvider(), {}, env);
    if ("done" in r) {
      await r.done();
      assert.fail("startApi started with the screen on over a rules provider");
    }
    assert.ok(r.error instanceof ChatConfigError, String(r.error));
    assert.match(r.error.message, /safety screen/i);
    assert.match(r.error.message, /concern-classifier/);
    assert.ok(!r.error.message.includes("synthetic-key-not-real"));
    assert.equal(r.connected(), 0, "nothing connected");
  }
});

test("LK7 C1-fix R2: the same rules base with the screen switched off in code (chat.safetyScreen = false) starts; so does chat off", async () => {
  const off = await startOverBase(new RulesProvider(), { safetyScreen: false });
  assert.ok("done" in off, off && "error" in off ? String(off.error) : "");
  await off.done();
  const chatOff = await startOverBase(new RulesProvider(), {}, { VC_CHAT_ENABLED: "false" });
  assert.ok("done" in chatOff, "error" in chatOff ? String(chatOff.error) : "");
  await chatOff.done();
});

test("LK7 C1-fix R3: a rules base is fine when the screen has its own classifier-capable provider (the screen's provider is what counts), and a refusal names the screen provider", async () => {
  const own = new MockProvider({ responses: { "concern-classifier": screenOut("none") } });
  const ok = await startOverBase(new RulesProvider(), { safetyScreen: { provider: own } });
  assert.ok("done" in ok, "error" in ok ? String(ok.error) : "");
  await ok.done();
  const bad = await startOverBase(new MockProvider({ responses: {} }), { safetyScreen: { provider: new RulesProvider() } });
  assert.ok("error" in bad, "a rules screen provider must refuse even when the base is a mock");
  assert.ok(bad.error instanceof ChatConfigError);
});

test("LK7 C1-fix R4: a classifier-capable base starts and an ordinary question is ANSWERED (not escalated, no crisis message)", async () => {
  const scribe = kbAnswerProvider();
  scribe.setResponse("concern-classifier", screenOut("none"));
  const s = await lk7Session({}, scribe);
  try {
    const out = await s.ask(GERMANY_QUESTION);
    assert.equal(out.status, 200);
    assert.notEqual(out.json.state, "escalated");
    assert.notEqual(out.json.message, STUDENT_CRISIS_MESSAGE);
    assert.equal(classifierCalls(scribe).length, 1);
  } finally {
    await s.close();
  }
});

// p1-grounding-hardening H2: grounding never runs on a chat path without a classifier-capable safety screen.
const GROUND_ENV = { VC_GROUNDING: "gemini", GEMINI_API_KEY: "synthetic-gemini-key-not-real" };

test("H2: chat + VC_GROUNDING=gemini + chat.safetyScreen=false, or a rules screen provider, refuses to start with a named GroundingConfigError before connecting", async () => {
  const cases: [string, MockProvider | RulesProvider, Record<string, unknown>][] = [
    ["safetyScreen false over a model provider", new MockProvider({ responses: {} }), { safetyScreen: false }],
    ["safetyScreen false over a rules provider", new RulesProvider(), { safetyScreen: false }],
    ["rules base provider, default screen", new RulesProvider(), {}],
    ["model base, rules screen provider", new MockProvider({ responses: {} }), { safetyScreen: { provider: new RulesProvider() } }],
  ];
  for (const [label, provider, chat] of cases) {
    const r = await startOverBase(provider, chat, GROUND_ENV);
    if ("done" in r) {
      await r.done();
      assert.fail(`${label}: started grounded with no usable screen`);
    }
    assert.equal(r.error.name, "GroundingConfigError", `${label}: ${r.error.message}`);
    assert.match(r.error.message, /safety screen/i, label);
    assert.ok(!r.error.message.includes("synthetic-gemini-key-not-real"), label);
    assert.equal(r.connected(), 0, `${label}: nothing connected`);
  }
});

test("H2: chat + grounding starts when the screen is on over a classifier-capable provider (default, or its own screen provider); without grounding safetyScreen=false still starts", async () => {
  const own = new MockProvider({ responses: { "concern-classifier": screenOut("none") } });
  for (const [provider, chat] of [[own, {}], [new RulesProvider(), { safetyScreen: { provider: own } }]] as const) {
    const ok = await startOverBase(provider, chat, GROUND_ENV);
    assert.ok("done" in ok, "error" in ok ? String(ok.error) : "");
    await ok.done();
  }
  const off = await startOverBase(new RulesProvider(), { safetyScreen: false });
  assert.ok("done" in off, "error" in off ? String(off.error) : "");
  await off.done();
});

// ---------------------------------------------------------------------------
// pc-hardening-3 K1 (ISS-pc-reserved-ids-6): a student JWT tenant equal to an existing partner id is refused on the chat and profile routes of a started process.
// ---------------------------------------------------------------------------

test("K1 (pc-hardening-3) startApi: with partners on, a student JWT whose tenant is (a case variant of) an existing partner id gets the uniform 401 on chat, thread and profile routes; the partner's bound tenant and an unrelated tenant pass", async () => {
  const PEPPER = "synthetic-pepper-".padEnd(40, "x");
  const run = async (extraEnv: Record<string, string>, tenant: string) => {
    const fake = createFakeMongoClient();
    const f = gatesFixture();
    await addPartner(createMongoPartnerStore(fake.client.db(VC_DB_NAME)), { name: "Pathlynks" }, { pepper: PEPPER, now: () => new Date() });
    const api = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ROLLOUT_PATHLYNKS: "students", VC_ROLLOUT_VIDYSEA: "students", VC_CHAT_ENABLED: "true", VC_PARTNER_KEY_PEPPER: PEPPER, ...extraEnv },
      { clientFactory: () => fake.client, http: httpBase({ chat: { memoryPolicyForTenant:enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier(), profile: { facts: async () => [] } } }) },
    );
    try {
      const base = `http://127.0.0.1:${api.port}`;
      const headers = { authorization: `Bearer ${await studentToken(adult("stu-1", tenant))}`, "content-type": "application/json" };
      const thread = await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers });
      const profile = await fetch(`${base}${profilePath("stu-1")}`, { headers });
      const turn = await fetch(`${base}${turnsPath("stu-1", "00000000-0000-4000-8000-000000000000")}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: "k1-1" }) });
      return { thread: thread.status, profile: profile.status, turn: turn.status, body: await thread.text(), rows: fake.dbFor(VC_DB_NAME).collection("chat_threads").all().length };
    } finally {
      await api.stop();
      cleanupGates(f);
    }
  };
  for (const tenant of ["pathlynks", "PathLynks"]) {
    const r = await run({}, tenant);
    assert.deepEqual([r.thread, r.profile, r.turn], [401, 401, 401], `${tenant}: every student JWT route refuses`);
    assert.equal(r.rows, 0, "nothing was written");
    assert.doesNotMatch(r.body, /pathlynks|partner/i, "the 401 does not say why");
  }
  const bound = await run({ VC_PARTNER_OWN_TENANTS: "pathlynks:pathlynks" }, "pathlynks");
  assert.equal(bound.thread, 201, "the partner's own bound tenant is allowed");
  assert.equal(bound.profile, 200);
  const other = await run({}, "tenant-a");
  assert.equal(other.thread, 201, "an unrelated tenant is allowed");
  assert.equal(other.profile, 200);
});

// ---------------------------------------------------------------------------
// w1-counsellor-tenant-guard T1/T2 (ISS-pc-hardening-3-3): the counsellor/admin/approver JWT verifier is wrapped like the student one.
// ---------------------------------------------------------------------------

async function counsellorToken(claims: Record<string, unknown>): Promise<string> {
  return new SignJWT(claims as JWTPayload).setProtectedHeader({ alg: "RS256" }).setIssuedAt().setIssuer("https://issuer.synthetic.test").setExpirationTime(Math.floor(Date.now() / 1000) + 300).sign(counsellorKeys.privateKey);
}

/** A non-public route's path with synthetic ids filled in (a 24-hex request id, as REQUEST_ID_PATTERN wants). */
const routePathFilled = (path: string): string => path.replace("{studentId}", "stu-1").replace("{sessionId}", "sess-1").replace("{requestId}", "0123456789abcdef01234567");

test("w1-counsellor-tenant-guard T1 startApi: with partners on, a counsellor/admin/approver JWT whose tenant is (a case or width variant of) an existing partner id gets the uniform 401 on EVERY non-public route family; the partner's bound tenant and an unrelated tenant are not refused", async () => {
  const PEPPER = "synthetic-pepper-".padEnd(40, "x");
  const routes = API_ROUTES.filter((r) => r.roles !== "public");
  assert.ok(routes.length >= 12, "the whole counsellor route table is covered");
  const families = new Set(routes.map((r) => (r.roles as readonly string[]).join("|")));
  assert.deepEqual([...families].sort(), ["admin", "approver", "counsellor|admin"], "all three role families are exercised");
  const run = async (extraEnv: Record<string, string>, tenant: string) => {
    const fake = createFakeMongoClient();
    await addPartner(createMongoPartnerStore(fake.client.db(VC_DB_NAME)), { name: "Pathlynks" }, { pepper: PEPPER, now: () => new Date() });
    const api = await startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_PARTNER_KEY_PEPPER: PEPPER, ...extraEnv }, { clientFactory: () => fake.client, http: httpBase() });
    try {
      const out: { route: string; status: number; body: string }[] = [];
      for (const r of routes) {
        const role = (r.roles as readonly string[])[0]!;
        const token = await counsellorToken({ tenant, counsellorId: "c-1", role });
        const res = await fetch(`http://127.0.0.1:${api.port}${routePathFilled(r.path)}${r.path.endsWith("/profile") ? "?purpose=review" : ""}`, {
          method: r.method,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          ...(r.method === "POST" ? { body: "{}" } : {}),
        });
        out.push({ route: `${r.method} ${r.path}`, status: res.status, body: await res.text() });
      }
      return out;
    } finally {
      await api.stop();
    }
  };
  // an equal tenant id, a case variant, and a width variant (the full-width form is refused by the tenant-id shape itself, still the same 401)
  for (const tenant of ["pathlynks", "PathLynks", "PATHLYNKS", "ｐathlynks"]) {
    for (const r of await run({}, tenant)) {
      assert.equal(r.status, 401, `${tenant}: ${r.route} refuses`);
      assert.deepEqual(JSON.parse(r.body), { error: "unauthorized" }, `${tenant}: ${r.route} gives the uniform body, no detail`);
    }
  }
  // the partner's own bound tenant (exact id) is allowed: past the auth layer on every route (whatever the route then answers)
  for (const r of await run({ VC_PARTNER_OWN_TENANTS: "pathlynks:pathlynks" }, "pathlynks")) assert.notEqual(r.status, 401, `bound pair: ${r.route} is not refused`);
  // a case variant of the bound tenant is still refused (the binding is for the exact id)
  for (const r of await run({ VC_PARTNER_OWN_TENANTS: "pathlynks:pathlynks" }, "PathLynks")) assert.equal(r.status, 401, `bound pair, case variant: ${r.route} refuses`);
  // an unrelated tenant is allowed
  for (const r of await run({}, "tenant-a")) assert.notEqual(r.status, 401, `unrelated tenant: ${r.route} is not refused`);
});

test("w1-counsellor-tenant-guard T1: a partner-store failure while checking the tenant claim fails closed (uniform 401), like the student path", async () => {
  const PEPPER = "synthetic-pepper-".padEnd(40, "x");
  const fake = createFakeMongoClient();
  const real = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const store = { ...real, list: async () => { throw new Error("partner list unreadable"); } } as typeof real;
  const api = await startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_PARTNER_KEY_PEPPER: PEPPER }, { clientFactory: () => fake.client, http: httpBase({ partners: { store } }) });
  try {
    const token = await counsellorToken({ tenant: "tenant-a", counsellorId: "c-1", role: "counsellor" });
    const res = await fetch(`http://127.0.0.1:${api.port}/v1/students/stu-1/profile?purpose=review`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.status, 401, "store unreadable: refused, not waved through");
    assert.deepEqual(await res.json(), { error: "unauthorized" });
  } finally {
    await api.stop();
  }
});

test("w1-counsellor-tenant-guard T2 startApi: with the partner registry off (pepper unset) a counsellor JWT whose tenant looks like a partner id is NOT blocked, the one guard-off note names both guards, and no extra Mongo connection is opened", async () => {
  const fake = createFakeMongoClient();
  let connections = 0;
  const notes: Record<string, unknown>[] = [];
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored" },
    { clientFactory: () => (connections++, fake.client), http: httpBase({ partners: { log: (l: Record<string, unknown>) => void notes.push(l) } }) },
  );
  try {
    const token = await counsellorToken({ tenant: "pathlynks", counsellorId: "c-1", role: "counsellor" });
    const res = await fetch(`http://127.0.0.1:${api.port}/v1/students/stu-1/profile?purpose=review`, { headers: { authorization: `Bearer ${token}` } });
    assert.notEqual(res.status, 401, "no registry, no block");
    assert.equal(connections, 1, "only the connection startApi always opens");
    const off = notes.filter((l) => l.event === "partner_tenant_guard_off");
    assert.equal(off.length, 1, "exactly one note");
    assert.match(JSON.stringify(off[0]), /student/i);
    assert.match(JSON.stringify(off[0]), /counsellor/i);
  } finally {
    await api.stop();
  }
});


test("Q10-Q14: actual handler passes only owned completed context and confirmed memory; missing/off policy stops retrieval and extraction",async()=>{
 const {proposeProfileFact,decideProfileFact}=await import("@vc/db");
 let policy={...DEFAULT_MEMORY_POLICY};let extracted=0;
 const w=chatWorld({deps:{memoryPolicyForTenant:async()=>policy,extractFacts:async()=>{extracted++;return[];}}});
 try{const token=await studentToken(adult());const threadId=await newThread(w,token);
 const own=w.deps.dbForTenant("tenant-a");const f=await proposeProfileFact(own,{studentId:"stu-1",key:"goal",value:"Japan"},{now:new Date(w.clock.ms)});assert.ok(f);
 await decideProfileFact(own,{studentId:"stu-1",factId:f.factId,action:"confirm"},{now:new Date(w.clock.ms)});w.clock.ms+=1000;
 await askOnce(w,token,threadId,"memory-1");w.clock.ms+=1000;
 await askOnce(w,token,threadId,"memory-2");
 const requests=(w.provider as any).calls;
 assert.ok(requests.some((r:any)=>r.skillName==="kb-answer"&&r.input.memory?.facts.some((f:any)=>f.value==="Japan")));
 assert.ok(requests.some((r:any)=>r.skillName==="kb-answer"&&r.input.memory?.messages.length===2));
 const other=await newThread(w,token);await askOnce(w,token,other,"memory-new");
 const last=requests.filter((r:any)=>r.skillName==="kb-answer").at(-1);assert.equal(last.input.memory.messages.length,0);assert.equal(last.input.memory.facts[0].value,"Japan");
 const list=await call(w,"GET",threadsPath("stu-1")+"?limit=1",{token});assert.equal(list.status,200);assert.equal(list.json.threads.length,1);assert.ok(list.json.nextCursor);
 assert.equal((await call(w,"GET",threadsPath("other"),{token})).status,404);
 policy={...NO_MEMORY_POLICY};const before=extracted;await askOnce(w,token,threadId,"off");assert.equal(extracted,before);
 const off=requests.filter((r:any)=>r.skillName==="kb-answer").at(-1);assert.deepEqual(off.input.memory.facts,[]);assert.deepEqual(off.input.memory.messages,[]);
 }finally{w.cleanup();}
});

test("Q12/Q14: queued extraction is discarded after erase or policy disable",async()=>{
 const {proposeProfileFact,decideProfileFact,listProfileFacts}=await import("@vc/db");let release!:()=>void;const pending=new Promise<void>(r=>release=r);
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy,extractFacts:async()=>{await pending;return[{key:"goal",value:"Germany"}];}}});
 try{const token=await studentToken(adult());const threadId=await newThread(w,token);const db=w.deps.dbForTenant("tenant-a");const f=await proposeProfileFact(db,{studentId:"stu-1",key:"goal",value:"Germany"});assert.ok(f);
 await askOnce(w,token,threadId,"queued");await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"erase"});release();await settle();assert.deepEqual(await listProfileFacts(db,{studentId:"stu-1"}),[]);
 }finally{release();w.cleanup();}
});


test("Q12/Q14: correction clears stale history, proposed memories never personalize, and missing policy fails off",async()=>{
 const {proposeProfileFact,decideProfileFact}=await import("@vc/db");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try{const token=await studentToken(adult());const threadId=await newThread(w,token);const db=w.deps.dbForTenant("tenant-a");
 const f=await proposeProfileFact(db,{studentId:"stu-1",key:"goal",value:"Germany"});assert.ok(f);await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"confirm"});
 await proposeProfileFact(db,{studentId:"stu-1",key:"private_proposed",value:"Unconfirmed"});
 await askOnce(w,token,threadId,"before-correction");
 await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"correct",value:"Japan"},{now:new Date(w.clock.ms+1)});w.clock.ms+=1000;await askOnce(w,token,threadId,"after-correction");
 const answer=w.provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)!.input as any;assert.deepEqual(answer.memory.facts.map((f:any)=>f.value),["Japan"]);assert.deepEqual(answer.memory.messages,[]);
 }finally{w.cleanup();}
 let calls=0;const off=chatWorld({deps:{extractFacts:async()=>{calls++;return[];}}});
 try{const token=await studentToken(adult());const thread=await newThread(off,token);await askOnce(off,token,thread,"no-policy");assert.equal(calls,0);const answer=off.provider.calls.find(c=>c.skillName==="kb-answer")!.input as any;assert.deepEqual(answer.memory.facts,[]);assert.deepEqual(answer.memory.messages,[]);}finally{off.cleanup();}
});

test("Q12/I1: confirmed sensitive field labels are never included in answer-provider memory", async () => {
 const {proposeProfileFact,decideProfileFact,COLLECTION_NAMES}=await import("@vc/db");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try {
  const token=await studentToken(adult()), thread=await newThread(w,token), db=w.deps.dbForTenant("tenant-a");
  for(const [key,value] of [["interest","biology"],["date_of_birth","DOB-EGRESS-CANARY"],["detailed_report","REPORT-EGRESS-CANARY"],["api_key","CREDENTIAL-EGRESS-CANARY"]]){
   if(key==="date_of_birth"){
    await assert.rejects(proposeProfileFact(db,{studentId:"stu-1",key,value:value!}),/authoritative account field/);
    const factId="00000000000000000000000000000001";
    await db.collection(COLLECTION_NAMES.profile_facts).insertOne({_id:factId,factId,studentId:"stu-1",key,value,status:"confirmed",source:"chat",proposedAt:"2026-10-26T00:00:00.000Z"} as never);
    continue; // Legacy data must remain excluded even though new writes now refuse it.
   }
   const f=await proposeProfileFact(db,{studentId:"stu-1",key:key!,value:value!});assert.ok(f);await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"confirm"}, { now: new Date(w.clock.ms) });
  }
  await askOnce(w,token,thread,"sensitive-memory");
  const sent=JSON.stringify(w.provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)!.input);
  assert.match(sent,/biology/);assert.doesNotMatch(sent,/DOB-EGRESS-CANARY|REPORT-EGRESS-CANARY|CREDENTIAL-EGRESS-CANARY/);
 } finally {w.cleanup();}
});

test("Q14: a policy disabled during a memory-bearing answer prevents release of the stale model result",async()=>{
 let policy={...DEFAULT_MEMORY_POLICY};const provider=kbAnswerProvider();
 provider.setResponse("kb-answer",()=>{policy={...NO_MEMORY_POLICY};return{claims:[{text:"Public universities in Germany charge no tuition for most programmes.",kind:"fact",sourceIds:["t-sem-1"]}]};});
 const w=chatWorld({provider,deps:{memoryPolicyForTenant:async()=>policy}});
 try{const token=await studentToken(adult());const thread=await newThread(w,token);const reply=await askOnce(w,token,thread,"disable-race");assert.equal(reply.json.message,PROVIDER_APOLOGY_TEXT);assert.deepEqual(reply.json.claims,[]);}finally{w.cleanup();}
});


test("I1 repair2: memory fallback never swallows an erasure fence", async () => {
 const {StudentFencedError}=await import("@vc/db");const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try{
  const token=await studentToken(adult()),thread=await newThread(w,token);
  w.fakeDb.collection(COLLECTION_NAMES.student_usage).findOne=async()=>{throw new StudentFencedError();};
  const response=await call(w,"POST",turnsPath("stu-1",thread),{token,body:{text:GERMANY_QUESTION,clientTurnId:"memory-fenced"}});
  assert.equal(response.status,409);assert.equal(response.json.error,"student_fenced");assert.equal(w.provider.calls.length,0);
 }finally{w.cleanup();}
});

test("Q12 repair2: displayed confirmation value must match the current proposal", async () => {
 const {proposeProfileFact}=await import("@vc/db");const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try{
  const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
  const fact=await proposeProfileFact(db,{studentId:"stu-1",key:"interest",value:"Biology"});assert.ok(fact);
  const path=`/v1/students/stu-1/chat/profile/facts/${fact.factId}/decision`;
  const changed=await call(w,"POST",path,{token,body:{action:"confirm",value:"Chemistry"}});
  assert.equal(changed.status,409,"stale displayed proposal is a conflict, not a confirmation or internal error");
  const profile=await call(w,"GET",profilePath("stu-1"),{token});assert.equal(profile.status,200);
  assert.equal(profile.json.proposed[0].value,"Biology");assert.equal(profile.json.facts.length,0);
  const confirmed=await call(w,"POST",path,{token,body:{action:"confirm",value:"Biology"}});
  assert.equal(confirmed.status,200);assert.equal(confirmed.json.facts[0].value,"Biology");
 }finally{w.cleanup();}
});

test("I1 repair2: pending or uncertain memory never suppresses a deterministic crisis response", async () => {
 for(const claims of [adult(),minor()]) {
  let extractions=0;
  const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy,extractFacts:async()=>{extractions++;return[];}}});
  try{
   const token=await studentToken(claims),thread=await newThread(w,token),db=w.deps.dbForTenant("tenant-a");
   await db.collection(COLLECTION_NAMES.student_usage).updateOne({_id:"memory:stu-1",studentId:"stu-1"} as never,{$set:{pendingDecisions:1,revision:"2026-10-27T11:00:00Z|uncertain"}} as never,{upsert:true});
   const result=await call(w,"POST",turnsPath("stu-1",thread),{token,body:{text:CRISIS_TEXT,clientTurnId:"pending-crisis"}});
   assert.equal(result.status,200,"memory availability is not crisis eligibility");
   assert.equal(result.json.state,"escalated");
   assert.equal(result.json.message,STUDENT_CRISIS_MESSAGE);
   assert.equal(w.provider.calls.length,0);
   await settle();assert.equal(extractions,0,"crisis cannot start memory learning");
  }finally{w.cleanup();}
 }
});

test("Q12/Q14 repair1: text opened during a paused correction or erase cannot consume the former memory", async () => {
 const {proposeProfileFact,decideProfileFact}=await import("@vc/db");
 for (const action of ["correct","erase"] as const) {
  const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
  let release!:()=>void;
  const paused=new Promise<void>(r=>release=r);
  let entered!:()=>void;const mutationEntered=new Promise<void>(r=>entered=r);
  try {
   const token=await studentToken(adult()), thread=await newThread(w,token), db=w.deps.dbForTenant("tenant-a");
   const fact=await proposeProfileFact(db,{studentId:"stu-1",key:"interest",value:"robotics"});assert.ok(fact);
   await decideProfileFact(db,{studentId:"stu-1",factId:fact.factId,action:"confirm"}, { now: new Date(w.clock.ms) });
   const collection=w.fakeDb.collection(COLLECTION_NAMES.profile_facts);
   if(action==="correct") {
    const original=collection.updateOne.bind(collection);
    collection.updateOne=(async(...args:Parameters<typeof original>)=>{if((args[1] as any).$set?.value==="astronomy"){entered();await paused;}return original(...args);}) as typeof collection.updateOne;
   } else {
    const original=collection.deleteMany.bind(collection);
    collection.deleteMany=(async(...args:Parameters<typeof original>)=>{entered();await paused;return original(...args);}) as typeof collection.deleteMany;
   }
   const decision=decideProfileFact(db,{studentId:"stu-1",factId:fact.factId,action,...(action==="correct"?{value:"astronomy"}:{})}, { now: new Date(w.clock.ms) });
   await mutationEntered;
   const during=await call(w,"POST",turnsPath("stu-1",thread),{token,body:{text:GERMANY_QUESTION,clientTurnId:"during-"+action}});
   const captured=JSON.stringify(w.provider.calls.map(c=>c.input));
   release();await decision;
   assert.doesNotMatch(captured,/robotics/,action+": in-progress snapshot must never reach a provider");
   assert.doesNotMatch(JSON.stringify(during.json),/robotics/,action+": former memory must never be released");
   w.clock.ms+=1000;await askOnce(w,token,thread,"after-"+action);
   const memory=(w.provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)!.input as any).memory;
   assert.deepEqual(memory.facts.map((f:any)=>f.value),action==="correct"?["astronomy"]:[]);
  }finally{release();w.cleanup();}
 }
});

test("Q12: more than twenty stored memories remain inspectable through bounded owner-bound pages",async()=>{
 const {proposeProfileFact}=await import("@vc/db");const w=chatWorld();
 try{const token=await studentToken(adult());const db=w.deps.dbForTenant("tenant-a");
 for(let i=0;i<45;i++)await proposeProfileFact(db,{studentId:"stu-1",key:"interest_"+i,value:"study area "+i});
 let cursor:string|undefined;const ids:string[]=[];let pages=0;
 do{const response=await call(w,"GET",profilePath("stu-1")+(cursor?"?cursor="+cursor:""),{token});assert.equal(response.status,200);assert.ok(response.json.memory.items.length<=20);ids.push(...response.json.memory.items.map((f:any)=>f.factId));cursor=response.json.memory.nextCursor;assert.ok(++pages<=3);}while(cursor);
 assert.equal(ids.length,45);assert.equal(new Set(ids).size,45);
 const first=await call(w,"GET",profilePath("stu-1"),{token});const other=await studentToken(adult("stu-2"));
 assert.equal((await call(w,"GET",profilePath("stu-2")+"?cursor="+first.json.memory.nextCursor,{token:other})).status,400);
 }finally{w.cleanup();}
});


test("S12 runtime: canonical latest confirmed preference wins while authoritative supplied grade remains", async () => {
 const {proposeProfileFact,decideProfileFact}=await import("@vc/db");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy,profile:{facts:async()=>[
  {key:"preferred_country",value:"Old supplied Germany",source:"vidysea" as const},{key:"grade",value:"12",source:"vidysea" as const}]}}});
 try {const token=await studentToken(adult()),threadId=await newThread(w,token),db=w.deps.dbForTenant("tenant-a");
 const f=await proposeProfileFact(db,{studentId:"stu-1",key:"target_country",value:"Canada"});assert.ok(f);
 await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"confirm"});
 const p=await call(w,"GET",profilePath("stu-1"),{token});assert.equal(p.status,200);
 assert.deepEqual(p.json.facts,[{key:"grade",value:"12",source:"vidysea"},{key:"target-country",value:"Canada",source:"student-confirmed"}]);
 await askOnce(w,token,threadId,"s12-alias");const input=w.provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)!.input as any;
 assert.deepEqual(input.memory.facts,[{key:"target-country",value:"Canada",source:"student-confirmed"},{key:"grade",value:"12",source:"vidysea"}]);
 }finally{w.cleanup();}
});

test("S12 runtime HTTP: exact old/new prompt, fresh owned yes/no, immutable history and intentional Retry", async () => {
 const {proposeProfileFact,decideProfileFact}=await import("@vc/db");const {createApiServer}=await import("../src/server.js");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 try {const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
 const base="http://127.0.0.1:"+(server.address() as any).port;
 const request=async(method:string,path:string,body?:unknown,bearer=token)=>{const res=await fetch(base+path,{method,headers:{authorization:"Bearer "+bearer,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json() as any};};
 const threadId=(await request("POST",threadsPath("stu-1"))).json.threadId;
 const otherThread=(await request("POST",threadsPath("stu-1"))).json.threadId;
 const f=await proposeProfileFact(db,{studentId:"stu-1",key:"target_country",value:"Germany"});assert.ok(f);
 await decideProfileFact(db,{studentId:"stu-1",factId:f.factId,action:"confirm"});
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Canada",threadId});
 const ask=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"s12-ask"});assert.equal(ask.status,200);
 assert.match(ask.json.message,/from "Germany" to "Canada"/);const prompt=ask.json.memoryConfirmation;assert.ok(prompt?.candidateId);assert.equal(prompt.threadId,threadId);
 const ref={factId:prompt.factId,promptId:prompt.promptId,candidateId:prompt.candidateId,expectedVersion:prompt.expectedVersion,value:prompt.value};
 const beforeCalls=w.provider.calls.length;
 const noRef=await request("POST",turnsPath("stu-1",threadId),{text:"yes",clientTurnId:"s12-unbound"});assert.equal(noRef.status,200);assert.match(noRef.json.message,/from "Germany" to "Canada"/);
 assert.equal((await request("GET",profilePath("stu-1"))).json.facts[0].value,"Germany");assert.equal(w.provider.calls.length,beforeCalls);
 const wrong=await request("POST",turnsPath("stu-1",otherThread),{text:"yes",clientTurnId:"s12-other",memoryConfirmation:ref});assert.equal(wrong.status,409);
 const otherToken=await studentToken(adult("stu-2"));const otherOwn=(await request("POST",threadsPath("stu-2"),undefined,otherToken)).json.threadId;
 assert.equal((await request("POST",turnsPath("stu-2",otherOwn),{text:"yes",clientTurnId:"s12-account",memoryConfirmation:ref},otherToken)).status,409);
 const accepted=await request("POST",turnsPath("stu-1",threadId),{text:"yes",clientTurnId:"s12-yes",memoryConfirmation:ref});assert.equal(accepted.status,200);assert.match(accepted.json.message,/Saved.*Canada/);assert.equal(w.provider.calls.length,beforeCalls);
 const history=(await request("GET",threadsPath("stu-1")+"/"+threadId)).json;
 assert.equal((await request("POST",turnsPath("stu-1",threadId),{text:"yes",clientTurnId:"s12-stale",memoryConfirmation:ref})).status,409);
 const obsolete=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"s12-ask"});assert.equal(obsolete.status,409,"stale cached answer refuses replay");assert.equal(obsolete.json.retryWithNewTurn,true);
 assert.deepEqual((await request("GET",threadsPath("stu-1")+"/"+threadId)).json,history,"delivered history stays immutable");
 await proposeProfileFact(db,{studentId:"stu-1",key:"target-country",value:"Japan",threadId});
 const fresh=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"s12-manual-retry"});assert.equal(fresh.status,200);assert.match(fresh.json.message,/from "Canada" to "Japan"/);
 const next=fresh.json.memoryConfirmation;const count=w.provider.calls.length;
 const rejected=await request("POST",turnsPath("stu-1",threadId),{text:"no",clientTurnId:"s12-no",memoryConfirmation:{factId:next.factId,promptId:next.promptId,candidateId:next.candidateId,expectedVersion:next.expectedVersion,value:next.value}});
 assert.equal(rejected.status,200);assert.match(rejected.json.message,/Kept Canada/);assert.equal(w.provider.calls.length,count);
 const view=(await request("GET",profilePath("stu-1"))).json;assert.equal(view.facts[0].value,"Canada");assert.deepEqual(view.proposed,[]);
 }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}
});

// vidysea-cb (1 Dec, signed-in on dev-new): "Should I remember intended major as ...?" was appended to EVERY answer (8 times in one thread).
// The question is written into the answer once per pending change per thread; later answers carry only the structured memoryConfirmation
// (the widget's one-tap card). A bare "yes" without a reference still repeats the question, and a NEW pending change is asked again.
test("memory prompt: the question text is added to the answer once per pending change per thread, then only the structured prompt", async () => {
 const {proposeProfileFact}=await import("@vc/db");const {createApiServer}=await import("../src/server.js");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 try {const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
 const base="http://127.0.0.1:"+(server.address() as any).port;
 const request=async(method:string,path:string,body?:unknown)=>{const res=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json() as any};};
 const threadId=(await request("POST",threadsPath("stu-1"))).json.threadId;
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Canada",threadId});
 const first=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"once-1"});assert.equal(first.status,200);
 assert.match(first.json.message,/Should I remember [a-z ]+ as "Canada"\?/);assert.ok(first.json.memoryConfirmation?.promptId);
 const second=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"once-2"});assert.equal(second.status,200);
 assert.doesNotMatch(second.json.message??"",/Should I remember/,"asked once in this thread");
 assert.equal(second.json.memoryConfirmation?.promptId,first.json.memoryConfirmation.promptId,"the structured prompt stays for the card");
 const bare=await request("POST",turnsPath("stu-1",threadId),{text:"yes",clientTurnId:"once-yes"});assert.match(bare.json.message,/Should I remember [a-z ]+ as "Canada"/,"a bare yes still gets the question");
 // Review A: a new pending change in the SAME thread is a new promptId, so it is asked again.
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Australia",threadId});
 const changed=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"once-3"});
 assert.notEqual(changed.json.memoryConfirmation?.promptId,first.json.memoryConfirmation.promptId);
 assert.match(changed.json.message,/Should I remember [a-z ]+ as "Australia"/,"a changed prompt is asked again");
 const other=(await request("POST",threadsPath("stu-1"))).json.threadId;
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Japan",threadId:other});
 const fresh=await request("POST",turnsPath("stu-1",other),{text:GERMANY_QUESTION,clientTurnId:"once-other"});assert.match(fresh.json.message,/Japan/,"a new pending change in another thread is asked");
 }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}
});

test("S12 runtime boot: exact enabled tenant selects its native text/profile adapter and never the bootstrap platform", async () => {
 const fake=createFakeMongoClient(),f=gatesFixture(),seen:string[]=[];
 const source=(siteId:string,platform:"pathlynks"|"vidysea",enabled=true)=>({kind:"postgres" as const,id:siteId+"-db",siteId,platform,enabled,host:siteId+".synthetic.test",port:5432,database:"synthetic",user:"readonly",sslmode:"verify-full" as const,passwordRef:platform==="vidysea"?"VIDYSEA_DB_PASSWORD":"PATHLYNKS_DB_PASSWORD",tables:["users","students","student_shortlisted_courses","ai_profile_assessments"]});
 const api=await startApi({MONGODB_URL:"mongodb://fake-host/ignored",VC_GATE_APPROVER:"Umesh",VC_ROLLOUT_PATHLYNKS:"students",VC_ROLLOUT_VIDYSEA:"students",VC_CHAT_ENABLED:"true",VC_ADMIN_MASTER_KEY:MASTER_KEY},{clientFactory:()=>fake.client,admin:{sources:{version:1,siteId:"pathlynks",sources:[source("pathlynks","pathlynks"),source("vidysea","vidysea"),source("disabled","vidysea",false)]},pathlynks:{
  getStudentProfile:async(id)=>{seen.push("path:"+id);return {status:"ok",data:{grade:"12"}};},
  getSavedCareers:async(id)=>{seen.push("careers:"+id);return {status:"ok",data:[{career:"Marine Biologist"}]};},getCompareList:async()=>({status:"ok",data:[]}),getAssessmentStatus:async()=>({status:"ok",data:null})
 },vidysea:{
  getStudentProfile:async(id)=>{seen.push("vid:"+id);return {ok:true,rows:[{academic_level:"Undergraduate",field_of_interest:"Physics",preferred_countries:["Canada"],email:"PRIVATE-CANARY"}],truncated:false};},
  getShortlistedProgrammes:async(id)=>{seen.push("programmes:"+id);return {ok:true,rows:[{programme_name:"Synthetic MSc",university_name:"Synthetic University"}],truncated:false};},
  getProfileAssessment:async()=>({ok:true,rows:[],truncated:false}),
 }},http:httpBase({chat:{memoryPolicyForTenant:enabledPolicy,kb:recordingKb(),speakers:SPEAKERS,gatesDir:f.gates,verifier:studentVerifier(),extractFacts:async()=>[],safetyScreen:false}})});
 try{const base="http://127.0.0.1:"+api.port;
 for(const tenant of ["pathlynks","vidysea","disabled","other"]){
  const headers={authorization:"Bearer "+await studentToken(adult("stu-1",tenant)),"content-type":"application/json"};
  const created=await fetch(base+threadsPath("stu-1"),{method:"POST",headers});assert.equal(created.status,201);const {threadId}=await created.json() as any;
  const before=seen.length;
  const question=tenant==="pathlynks"?"show my saved careers":"show my shortlisted programmes";
  const res=await fetch(base+turnsPath("stu-1",threadId),{method:"POST",headers,body:JSON.stringify({text:question,clientTurnId:"s12-"+tenant})});assert.equal(res.status,200);const answer=await res.json() as any;
  if(tenant==="pathlynks")assert.match(answer.message,/Marine Biologist/);
  else if(tenant==="vidysea"){assert.match(answer.message,/Synthetic MSc/);assert.doesNotMatch(answer.message,/career|Pathlynks/i);}
  else {assert.match(answer.message,/can't see/);assert.equal(seen.length,before);}
  const p=await fetch(base+profilePath("stu-1"),{headers});assert.equal(p.status,200);const profile=await p.json() as any;
  if(tenant==="vidysea"){assert.ok(profile.facts.length>0);assert.ok(profile.facts.every((x:any)=>x.source==="vidysea"));assert.doesNotMatch(JSON.stringify(profile),/PRIVATE-CANARY/);}
  if(tenant==="pathlynks")assert.deepEqual(profile.facts,[{key:"grade",value:"12",source:"pathlynks"}]);
  if(tenant==="disabled"||tenant==="other")assert.deepEqual(profile.facts,[]);
 }
 assert.ok(seen.includes("programmes:stu-1"));assert.ok(seen.includes("careers:stu-1"));
 }finally{await api.stop();cleanupGates(f);}
});

test("S12 runtime: real preferences remain reachable past excluded legacy account rows", async () => {
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try{const db=w.deps.dbForTenant("tenant-a"),token=await studentToken(adult());
 const keys=["student","account","user","tenant","school","profile"].flatMap(p=>["name","grade","email","phone"].map(k=>p+"_"+k));
 for(const [i,key] of keys.entries()){const factId=(i+1).toString(16).padStart(32,"0");await db.collection(COLLECTION_NAMES.profile_facts).insertOne({_id:factId,factId,studentId:"stu-1",key,value:"Legacy account canary",source:"chat",status:"confirmed",proposedAt:"2026-10-26T00:00:00.000Z"} as never);}
 const visibleId="f".repeat(32);await db.collection(COLLECTION_NAMES.profile_facts).insertOne({_id:visibleId,factId:visibleId,studentId:"stu-1",key:"interest",value:"Physics",source:"chat",status:"confirmed",proposedAt:"2026-10-26T00:00:00.000Z"} as never);
 let view=await call(w,"GET",profilePath("stu-1"),{token});const cursors=new Set<string>();
 for(let page=0;page<3;page++){assert.equal(view.status,200);assert.ok(view.json.memory.items.every((x:any)=>!keys.includes(x.key)),"legacy account fields never become editable memories");
 if(view.json.memory.items.some((x:any)=>x.key==="interest"&&x.value==="Physics"))break;
 const cursor=view.json.memory.nextCursor;assert.ok(cursor,"a real preference beyond legacy account rows must remain reachable");assert.ok(!cursors.has(cursor),"cursor must advance");cursors.add(cursor);view=await call(w,"GET",profilePath("stu-1")+"?cursor="+encodeURIComponent(cursor),{token});}
 assert.ok(view.json.memory.items.some((x:any)=>x.key==="interest"&&x.value==="Physics"),"the real preference remains inspectable");
 }finally{w.cleanup();}
});

test("S12 HTTP memory controls bind a replacement to its originating owned thread",async()=>{
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}});
 try{const {proposeProfileFact,decideProfileFact}=await import("@vc/db"),token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a"),threadId=await newThread(w,token),other=await newThread(w,token);
 const first=await proposeProfileFact(db,{studentId:"stu-1",key:"interest",value:"Physics",threadId});assert.ok(first);await decideProfileFact(db,{studentId:"stu-1",factId:first.factId,action:"confirm"});
 const row=await proposeProfileFact(db,{studentId:"stu-1",key:"interest",value:"Biology",threadId});assert.ok(row?.pendingChange);const p=row.pendingChange;
 const path=profilePath("stu-1")+"/facts/"+row.factId+"/decision",body={action:"confirm",value:p.value,candidateId:p.candidateId,expectedVersion:p.version};
 for(const selected of [undefined,other]){const r=await call(w,"POST",path,{token,body:{...body,...(selected?{threadId:selected}:{})}});assert.equal(r.status,409);assert.equal(r.json.retryWithNewTurn,undefined);}
 assert.equal((await call(w,"POST",path,{token,body:{...body,threadId}})).status,200);
 assert.equal((await call(w,"POST",path,{token,body:{...body,threadId}})).status,409);
 assert.equal((await call(w,"GET",profilePath("stu-1"),{token})).json.facts[0].value,"Biology");
 }finally{w.cleanup();}
});

// ---------------------------------------------------------------------------
// T-057 (gemini-safety-extract): VC_LLM_PROVIDER=gemini moves EVERY student-facing model role (safety screen, fact extraction, answer) onto Gemini.
// A VC_TEXT_CHAIN left in the environment is not a silent fallback: nothing goes to Ollama.
// ---------------------------------------------------------------------------

const GEMINI_HOST = "https://generativelanguage.googleapis.com/";
const GEMINI_ENV = { VC_LLM_PROVIDER: "gemini", VC_LLM_MODEL: "gemini-synth-flash", GEMINI_API_KEY: "synthetic-gemini-key-not-real" };

/** Replaces globalThis.fetch: the Gemini host is answered per skill (told apart by the system prompt), every other URL goes to the real fetch. */
function stubGeminiFetch(routes: { screen?: unknown; extract?: (turnId: string) => unknown; answer?: unknown; usage?: { promptTokenCount: number; candidatesTokenCount: number; thoughtsTokenCount?: number } } = {}) {
  const real = globalThis.fetch;
  const calls: { url: string; skill: "concern-classifier" | "fact-extraction" | "other"; model: string; keyInUrl: boolean }[] = [];
  const screenPrompt = loadSkill(SKILLS_DIR, "concern-classifier");
  const extractPrompt = loadSkill(SKILLS_DIR, "fact-extraction");
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(GEMINI_HOST)) return real(input, init);
    const body = JSON.parse(String(init?.body ?? "{}")) as { systemInstruction: { parts: { text: string }[] }; contents: { parts: { text: string }[] }[] };
    const system = body.systemInstruction.parts[0]!.text;
    const skill = system === screenPrompt ? "concern-classifier" : system === extractPrompt ? "fact-extraction" : "other";
    calls.push({ url, skill, model: /\/models\/([^:]+):generateContent/.exec(url)?.[1] ?? "", keyInUrl: url.includes(GEMINI_ENV.GEMINI_API_KEY) });
    const userInput = JSON.parse(body.contents[0]!.parts[0]!.text) as { turns?: { turnId: string }[] };
    const content =
      skill === "concern-classifier" ? (routes.screen ?? { severity: "none", likelyBenign: true, rationale: "synthetic" })
      : skill === "fact-extraction" ? (routes.extract ?? ((turnId: string) => ({ facts: [lk6Cand("target_country", "Germany", "universities in Germany", turnId)] })))(userInput.turns![0]!.turnId)
      : (routes.answer ?? { claims: [GOOD_CLAIM] });
    return new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(content) }] } }], ...(routes.usage ? { usageMetadata: routes.usage } : {}) }), { status: 200 });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test("T-057: VC_LLM_PROVIDER=gemini (with a VC_TEXT_CHAIN still in the env) serves the safety screen, the answer and the fact extraction from Gemini with VC_LLM_MODEL, and sends nothing to Ollama", async () => {
  const gem = stubGeminiFetch();
  const oll = stubOllamaRouted();
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", ...GEMINI_ENV, ...CHAIN_ENV },
    { clientFactory: () => fake.client, http: httpBase({ provider: undefined, chat: { memoryPolicyForTenant: enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
    const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
    const res = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: "t057-1" }) });
    assert.equal(res.status, 200);
    assert.equal(((await res.json()) as { state: string }).state, "ok", "the screen cleared and the sourced answer was released");
    await settle(40);
    const skills = new Set(gem.calls.map((c) => c.skill));
    assert.ok(skills.has("concern-classifier"), "the safety screen ran on Gemini");
    assert.ok(skills.has("fact-extraction"), "the fact extraction ran on Gemini");
    assert.ok(skills.has("other"), "the answer call ran on Gemini");
    assert.ok(gem.calls.every((c) => c.model === GEMINI_ENV.VC_LLM_MODEL), "every role uses VC_LLM_MODEL, never the classifier's 'flash-lite' default tier name");
    assert.ok(gem.calls.every((c) => !c.keyInUrl), "the key travels in a header, never the URL");
    assert.equal(oll.calls.length, 0, "no silent fallback to the Ollama chain");
    const facts = fake.dbFor(VC_DB_NAME).collection<any>(COLLECTION_NAMES.profile_facts).all();
    assert.ok(facts.some((r) => r.key === "target_country" && r.status === "proposed"), "the stated preference became a PROPOSED fact (C6)");
  } finally {
    await api.stop();
    cleanupGates(f);
    gem.restore();
    oll.restore();
  }
});

test("T-057: with VC_LLM_PROVIDER=gemini a Gemini safety-screen outage still fails closed to the fixed crisis message and is never answered by Ollama", async () => {
  const real = globalThis.fetch;
  const oll = stubOllamaRouted();
  const stubbed = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => (String(input).startsWith(GEMINI_HOST) ? new Response("{}", { status: 503 }) : stubbed(input, init))) as typeof fetch;
  const s = await lk7Session({ ...GEMINI_ENV, ...CHAIN_ENV }, kbAnswerProvider(), { http: { provider: undefined } });
  try {
    const out = await s.ask(GERMANY_QUESTION);
    assert.equal(out.json.state, "escalated");
    assert.equal(out.json.message, STUDENT_CRISIS_MESSAGE);
    assert.equal(oll.calls.length, 0, "a Gemini outage is never answered by Ollama");
  } finally {
    await s.close();
    globalThis.fetch = real;
  }
});

// ---------------------------------------------------------------------------
// S13 fix-b item 3: Gemini calls reach the per-turn usage meter, and VC_MODEL_<ROLE> keys switch the model for that role only
// ---------------------------------------------------------------------------

async function geminiTurnWorld(extraEnv: Record<string, string>, routes: Parameters<typeof stubGeminiFetch>[0]) {
  const gem = stubGeminiFetch(routes);
  const oll = stubOllamaRouted();
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", VC_ADMIN_MASTER_KEY: MASTER_KEY, ...GEMINI_ENV, ...extraEnv },
    { clientFactory: () => fake.client, http: httpBase({ provider: undefined, chat: { memoryPolicyForTenant: enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  const base = `http://127.0.0.1:${api.port}`;
  const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
  const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
  const res = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: "s13b-1" }) });
  assert.equal(res.status, 200);
  await settle(40);
  return { gem, fake, state: ((await res.json()) as { state: string }).state, close: async () => { await api.stop(); cleanupGates(f); gem.restore(); oll.restore(); } };
}

test("S13 fix-b: Gemini usageMetadata reaches the per-turn usage row (every Gemini call of the turn is summed; thought tokens count as output)", async () => {
  const w = await geminiTurnWorld({}, { usage: { promptTokenCount: 100, candidatesTokenCount: 30, thoughtsTokenCount: 5 } });
  try {
    assert.equal(w.state, "ok");
    const rows = w.fake.dbFor(VC_DB_NAME).collection<any>("turn_usage").all();
    assert.equal(rows.length, 1, "one usage row for the turn");
    assert.ok(w.gem.calls.length >= 3, "screen, answer and extraction all ran on Gemini");
    // the safety screen and the answer run inside the metered turn; the fact extraction runs after it, outside the window, so it is not in this row
    const metered = rows[0].inputTokens / 100;
    assert.ok(Number.isInteger(metered) && metered >= 2 && metered <= w.gem.calls.length, `the turn's Gemini calls were metered: ${JSON.stringify(rows[0])}`);
    assert.equal(rows[0].outputTokens, 35 * metered, "candidate + thought tokens count as output");
  } finally {
    await w.close();
  }
});

test("S13 fix-b: with GEMINI_PRICE_USD_PER_MTOK set the per-turn row carries a cost, without it tokens only (no invented price)", async () => {
  const priced = await geminiTurnWorld({ GEMINI_PRICE_USD_PER_MTOK: "1,2" }, { usage: { promptTokenCount: 1_000_000, candidatesTokenCount: 500_000 } });
  try {
    const row = priced.fake.dbFor(VC_DB_NAME).collection<any>("turn_usage").all()[0];
    assert.ok(row.costUsd > 0, JSON.stringify(row));
  } finally {
    await priced.close();
  }
  const unpriced = await geminiTurnWorld({}, { usage: { promptTokenCount: 1000, candidatesTokenCount: 500 } });
  try {
    const row = unpriced.fake.dbFor(VC_DB_NAME).collection<any>("turn_usage").all()[0];
    assert.ok(row.inputTokens > 0);
    assert.equal(row.costUsd, 0);
  } finally {
    await unpriced.close();
  }
});

test("S13 fix-b: VC_MODEL_ANSWER switches only the answer call's model; unset keeps every call on VC_LLM_MODEL; a bad id is a startup error naming the key", async () => {
  const keyed = await geminiTurnWorld({ VC_MODEL_ANSWER: "gemini-synth-answer" }, undefined);
  try {
    assert.equal(keyed.state, "ok");
    const onRole = keyed.gem.calls.filter((c) => c.model === "gemini-synth-answer");
    assert.ok(onRole.length >= 1, "the answer skill ran on the role model");
    assert.ok(onRole.every((c) => c.skill === "other"), "only answer-role calls moved");
    assert.ok(keyed.gem.calls.filter((c) => c.skill !== "other").every((c) => c.model === GEMINI_ENV.VC_LLM_MODEL), "screen and extraction stay on the base model");
  } finally {
    await keyed.close();
  }
  const plain = await geminiTurnWorld({}, undefined);
  try {
    assert.ok(plain.gem.calls.every((c) => c.model === GEMINI_ENV.VC_LLM_MODEL), "unset role keys: behaviour unchanged");
  } finally {
    await plain.close();
  }
  await assert.rejects(
    startApi({ MONGODB_URL: "mongodb://fake-host/ignored", ...GEMINI_ENV, VC_MODEL_ROUTER: "bad id//x" }, { clientFactory: () => createFakeMongoClient().client, http: httpBase({ provider: undefined }) }),
    (e: unknown) => /VC_MODEL_ROUTER/.test(String(e)) && !/bad id/.test(String(e)),
  );
});

// ---------------------------------------------------------------------------
// C14 base spend (llm-base-provider-spend-uncapped): the litellm BASE provider (scribe, summary, cards, the answer when there is no chain, the
// concern classifier and the safety screen) counts against the same monthly cap as the text chain. The screen and the classifier are counted
// and may raise the 80 percent alert but are NEVER refused by the cap (a refusal would show the crisis text to every student).
// No network: the litellm host is a synthetic name answered by a fetch stub; the Ollama chain (one test) is stubbed the same way.
// ---------------------------------------------------------------------------
import type { EngineeringAlert } from "@vc/providers";

const LITELLM_BASE_URL = "https://litellm.synthetic.test/v1";
const LITELLM_ENV = { VC_LLM_PROVIDER: "litellm", VC_LLM_MODEL: "synth-gateway-model", VC_LLM_BASE_URL: LITELLM_BASE_URL, OLLAMA_PRICE_USD_PER_MTOK: "1,4" };
type LitellmSkill = "concern-classifier" | "fact-extraction" | "lang-detect" | "other";

/** Replaces globalThis.fetch: the synthetic litellm host is answered per skill (told apart by the system prompt); every other URL goes to the real fetch. */
function stubLitellmFetch(routes: { usage?: { prompt_tokens: number; completion_tokens: number }; screenStatus?: number } = {}) {
  const real = globalThis.fetch;
  const calls: { skill: LitellmSkill; model: string }[] = [];
  const screenPrompt = loadSkill(SKILLS_DIR, "concern-classifier");
  const extractPrompt = loadSkill(SKILLS_DIR, "fact-extraction");
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(LITELLM_BASE_URL)) return real(input, init);
    const body = JSON.parse(String(init?.body ?? "{}")) as { model: string; messages: { content: string }[] };
    const system = String(body.messages[0]?.content ?? "");
    const skill: LitellmSkill = system === screenPrompt ? "concern-classifier" : system === extractPrompt ? "fact-extraction" : system.includes("Identify the language of the student's message") ? "lang-detect" : "other";
    calls.push({ skill, model: body.model });
    if (skill === "concern-classifier" && routes.screenStatus !== undefined) return new Response("{}", { status: routes.screenStatus });
    const userInput = JSON.parse(String(body.messages[1]?.content ?? "{}")) as { turns?: { turnId: string }[] };
    const content =
      skill === "concern-classifier" ? { severity: "none", likelyBenign: true, rationale: "synthetic" }
      : skill === "fact-extraction" ? { facts: [lk6Cand("target_country", "Germany", "universities in Germany", userInput.turns![0]!.turnId)] }
      : skill === "lang-detect" ? { lang: "en", confidence: 0.9 }
      : { claims: [GOOD_CLAIM] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], ...(routes.usage ? { usage: routes.usage } : {}) }), { status: 200 });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const nonScreen = (calls: { skill: LitellmSkill }[]) => calls.filter((c) => c.skill !== "concern-classifier");

/** A chat session over real HTTP through startApi with NO injected provider: the base provider is built from the litellm env. */
async function litellmSession(env: Record<string, string | undefined>, opts: { alert?: (a: EngineeringAlert) => void } = {}) {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", VC_ADMIN_MASTER_KEY: MASTER_KEY, ...LITELLM_ENV, ...env },
    { clientFactory: () => fake.client, http: httpBase({ provider: undefined, ...(opts.alert ? { chainSpend: { alert: opts.alert, log: () => undefined } } : {}), chat: { memoryPolicyForTenant: enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) },
  );
  const base = `http://127.0.0.1:${api.port}`;
  const headers = { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" };
  const { threadId } = (await (await fetch(`${base}${threadsPath("stu-1")}`, { method: "POST", headers })).json()) as { threadId: string };
  let n = 0;
  return {
    api,
    fake,
    async ask(text: string = GERMANY_QUESTION) {
      const res = await fetch(`${base}${turnsPath("stu-1", threadId)}`, { method: "POST", headers, body: JSON.stringify({ text, clientTurnId: `c14-${++n}` }) });
      const json = (await res.json()) as { state: string; message?: string };
      await settle(40); // the fact extraction runs after the reply
      return { status: res.status, json };
    },
    async close() {
      await api.stop();
      cleanupGates(f);
    },
  };
}

test("C14 base spend: a base call is counted and settled to the reported usage, so spend is the actual figure and not the reservation", async () => {
  const stub = stubLitellmFetch({ usage: { prompt_tokens: 100, completion_tokens: 50 } });
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "50" });
  try {
    const out = await s.ask();
    assert.equal(out.status, 200);
    assert.equal(out.json.state, "ok");
    assert.ok(s.api.chainSpend, "a litellm base with a cap has a spend figure");
    const snap = s.api.chainSpend!();
    assert.ok(stub.calls.length >= 2, `the screen, the answer and the extraction ran on the litellm base: ${JSON.stringify(stub.calls)}`);
    assert.equal(snap.capUsd, 50);
    // (100 * 1 + 50 * 4) / 1e6 = 0.0003 per call at the "1,4" price; a bare reservation (2048 output tokens) would be about 0.008 per call.
    assert.ok(Math.abs(snap.spentUsd - stub.calls.length * 0.0003) < 1e-9, `spent ${snap.spentUsd} for ${stub.calls.length} calls`);
  } finally {
    await s.close();
    stub.restore();
  }
});

test("C14 base spend: base calls feed the same per-turn usage meter as Gemini (tokens and cost on the turn's row)", async () => {
  const stub = stubLitellmFetch({ usage: { prompt_tokens: 100, completion_tokens: 50 } });
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "50" });
  try {
    assert.equal((await s.ask()).json.state, "ok");
    const rows = s.fake.dbFor(VC_DB_NAME).collection<any>("turn_usage").all();
    assert.equal(rows.length, 1, "one usage row for the turn");
    const metered = rows[0].inputTokens / 100;
    assert.ok(Number.isInteger(metered) && metered >= 2 && metered <= stub.calls.length, `the turn's litellm calls were metered: ${JSON.stringify(rows[0])}`);
    assert.equal(rows[0].outputTokens, 50 * metered);
    assert.ok(rows[0].costUsd > 0, "the price made a cost figure");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("C14 base spend: once the cap has no room a base call is refused before it is sent (the usual degraded reply, status 200), the cap alert fires once, and the 80 percent alert fires once", async () => {
  // 400000 reported input tokens at 1 USD per million is 0.4 USD per call; the cap of 2 holds a handful of calls.
  const stub = stubLitellmFetch({ usage: { prompt_tokens: 400_000, completion_tokens: 0 } });
  const alerts: EngineeringAlert[] = [];
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "2" }, { alert: (a) => alerts.push(a) });
  try {
    assert.ok(s.api.chainSpend, "a litellm base with a cap has a spend figure");
    const results: { status: number; message?: string; sent: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const out = await s.ask();
      results.push({ status: out.status, message: out.json.message, sent: nonScreen(stub.calls).length });
    }
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
    assert.equal(results[0]!.message?.includes(PROVIDER_APOLOGY_TEXT), false, "the first turn was served");
    const firstDegraded = results.findIndex((r) => r.message?.includes(PROVIDER_APOLOGY_TEXT));
    assert.ok(firstDegraded > 0, `a later turn is degraded: ${JSON.stringify(results)}`);
    for (let i = firstDegraded; i < results.length; i++) {
      assert.ok(results[i]!.message?.includes(PROVIDER_APOLOGY_TEXT), `turn ${i} stays degraded`);
      assert.equal(results[i]!.sent, results[firstDegraded]!.sent, "no base request left after the stop");
    }
    assert.ok(s.api.chainSpend!().capRefusals >= 1);
    assert.equal(alerts.filter((a) => a.event === "alert_chain_cap_80pct").length, 1, "the 80 percent alert fires once");
    assert.equal(alerts.filter((a) => a.event === "alert_chain_cap_exhausted").length, 1, "the cap alert fires once");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("C14 base spend: screen: with the cap spent a student turn is still screened (sent, counted, 80 percent alert) and gets the degraded reply, never the crisis text", async () => {
  const stub = stubLitellmFetch();
  const alerts: EngineeringAlert[] = [];
  // 0.001 USD is below the smallest possible reservation: every refusable base call is refused from the first turn on.
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "0.001" }, { alert: (a) => alerts.push(a) });
  try {
    assert.ok(s.api.chainSpend, "a litellm base with a cap has a spend figure");
    for (let i = 0; i < 3; i++) {
      const out = await s.ask();
      assert.equal(out.status, 200);
      assert.notEqual(out.json.state, "escalated", `turn ${i} is not the crisis path`);
      assert.notEqual(out.json.message, STUDENT_CRISIS_MESSAGE, `turn ${i} is not the crisis text`);
      assert.ok(out.json.message?.includes(PROVIDER_APOLOGY_TEXT), `turn ${i} is the degraded reply`);
    }
    assert.equal(stub.calls.filter((c) => c.skill === "concern-classifier").length, 3, "the screen was sent on every turn");
    assert.deepEqual(nonScreen(stub.calls), [], "every other base call was refused before it was sent");
    const snap = s.api.chainSpend!();
    assert.ok(snap.spentUsd > snap.capUsd, `the screen calls are counted even past the cap: ${snap.spentUsd}`);
    assert.ok(snap.capRefusals >= 1);
    assert.equal(alerts.filter((a) => a.event === "alert_chain_cap_80pct").length, 1, "the 80 percent alert fires once");
  } finally {
    await s.close();
    stub.restore();
  }
});

test("C14 base spend: screen: a real provider error on the screen still fails closed to the fixed crisis message", async () => {
  const stub = stubLitellmFetch({ screenStatus: 503 });
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "50" });
  try {
    const out = await s.ask();
    assert.equal(out.json.state, "escalated");
    assert.equal(out.json.message, STUDENT_CRISIS_MESSAGE);
  } finally {
    await s.close();
    stub.restore();
  }
});

test("C14 base spend: with a text chain and a litellm base there is one cap: chain calls and base calls land in the same spend figure", async () => {
  const lit = stubLitellmFetch({ usage: { prompt_tokens: 100, completion_tokens: 50 } });
  const oll = stubOllamaRouted({ usage: { prompt_eval_count: 100, eval_count: 50 } });
  const s = await litellmSession({ ...CHAIN_ENV, VC_CHAIN_MONTHLY_CAP_USD: "50" });
  try {
    assert.equal((await s.ask()).json.state, "ok");
    assert.ok(lit.calls.length >= 1 && oll.calls.length >= 1, "both routes served calls");
    assert.ok(s.api.chainSpend, "there is a spend figure");
    const snap = s.api.chainSpend!();
    assert.ok(Math.abs(snap.spentUsd - (lit.calls.length + oll.calls.length) * 0.0003) < 1e-9, `spent ${snap.spentUsd} for ${lit.calls.length} base and ${oll.calls.length} chain calls`);
  } finally {
    await s.close();
    oll.restore();
    lit.restore();
  }
});

/** startApi must refuse with `message`, before any connection and before any request leaves for the litellm host. */
async function mustRefuseBeforeConnecting(env: Record<string, string | undefined>, message: RegExp, secrets: string[]): Promise<void> {
  const stub = stubLitellmFetch();
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
  try {
    await mustRefuseWith(startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", ...env }, { clientFactory: () => fake.client, http: httpBase({ provider: undefined }) }).catch((e: unknown) => {
      for (const secret of secrets) assert.ok(!String((e as Error).message).includes(secret), "the refusal names the setting, never a value");
      throw e;
    }), message);
    assert.equal(connected, 0, "nothing connected");
    assert.equal(stub.calls.length, 0, "no request left");
  } finally {
    stub.restore();
  }
}

test("C14 base spend: startup: a litellm base with no cap stops startup naming the cap setting, before any connection", async () => {
  await mustRefuseBeforeConnecting({ ...LITELLM_ENV }, new RegExp(CHAIN_MONTHLY_CAP_ENV), [LITELLM_ENV.VC_LLM_MODEL, LITELLM_BASE_URL]);
});

test("C14 base spend: startup: a bad cap value stops startup naming the cap setting and never echoing the value", async () => {
  await mustRefuseBeforeConnecting({ ...LITELLM_ENV, VC_CHAIN_MONTHLY_CAP_USD: "fifty-dollars-secret" }, new RegExp(CHAIN_MONTHLY_CAP_ENV), ["fifty-dollars-secret"]);
});

test("C14 base spend: startup: a litellm model with no known price stops startup naming the price settings, before any connection", async () => {
  const { OLLAMA_PRICE_USD_PER_MTOK: _price, ...noPrice } = LITELLM_ENV;
  await mustRefuseBeforeConnecting({ ...noPrice, VC_CHAIN_MONTHLY_CAP_USD: "50" }, /OLLAMA_PRICE_USD_PER_MTOK/, [LITELLM_ENV.VC_LLM_MODEL, LITELLM_BASE_URL]);
});

test("C14 base spend: startup: an injected provider is unchanged (no litellm cap or price is asked for) and a litellm env alone does not build a guard", async () => {
  const { OLLAMA_PRICE_USD_PER_MTOK: _price, ...noPrice } = LITELLM_ENV;
  const s = await lk7Session({ ...noPrice }, kbAnswerProvider());
  try {
    assert.equal((await s.ask(GERMANY_QUESTION)).status, 200);
    assert.equal(s.api.chainSpend, undefined, "no guard without a chain or a litellm base built from the environment");
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------
// C14 repair S1: with the cap spent, a counsellor route that makes a base call gives the answer an outage gives, never a logged 500.
// The cap is 0.001 USD, below the smallest reservation, so every refusable base call is refused. The classifier call (counted, never refused) may still go out.
// ---------------------------------------------------------------------------
import { tenantScopedDb } from "@vc/db";

const C14_COUNSELLOR_TURNS = [
  { turnId: "t1", speaker: "student", lang: "en", text: "I want to study computer science in Canada.", translatedText: "I want to study computer science in Canada.", ts: 1 },
  { turnId: "t2", speaker: "counsellor", lang: "en", text: "What budget does your family have in mind?", translatedText: "What budget does your family have in mind?", ts: 2 },
  { turnId: "t3", speaker: "student", lang: "en", text: "We can manage around 20 lakh rupees a year.", translatedText: "We can manage around 20 lakh rupees a year.", ts: 3 },
];

/** A counsellor over real HTTP through startApi with a litellm base and a spent cap; consent for stu-1 is seeded in tenant-a. */
async function spentCapCounsellor() {
  const stub = stubLitellmFetch();
  const fake = createFakeMongoClient();
  const logs: Record<string, unknown>[] = [];
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ADMIN_MASTER_KEY: MASTER_KEY, ...LITELLM_ENV, VC_CHAIN_MONTHLY_CAP_USD: "0.001" },
    { clientFactory: () => fake.client, http: httpBase({ provider: undefined, log: (l: Record<string, unknown>) => void logs.push(l), chainSpend: { alert: () => undefined, log: () => undefined } }) },
  );
  await tenantScopedDb(fake.dbFor(VC_DB_NAME) as unknown as Parameters<typeof tenantScopedDb>[0], "tenant-a")
    .collection(COLLECTION_NAMES.consents)
    .insertOne({ _id: "consent-stu-1", studentId: "stu-1", guardianConsent: true, purposes: ["profile_synthesis", "counselling_session"], recordedAt: "2026-09-01T00:00:00.000Z", minor: true } as never);
  const token = await counsellorToken({ tenant: "tenant-a", counsellorId: "c-1", role: "counsellor" });
  return {
    api, stub, logs,
    async post(path: string, body: unknown) {
      const res = await fetch(`http://127.0.0.1:${api.port}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, text: await res.text() };
    },
    async close() {
      await api.stop();
      stub.restore();
    },
  };
}

test("C14 base spend: counsellor: live cards with the cap spent answer like an outage (200 ai_unavailable, no card), never a 500, and send no request", async () => {
  const s = await spentCapCounsellor();
  try {
    const res = await s.post("/v1/students/stu-1/sessions/sess-1/cards", { turns: C14_COUNSELLOR_TURNS });
    assert.equal(res.status, 200, `live cards at the cap: ${res.text}; logged: ${JSON.stringify(s.logs.map((l) => l.error))}`);
    const json = JSON.parse(res.text) as { status: string; cards: unknown[] };
    assert.equal(json.status, "ai_unavailable");
    assert.deepEqual(json.cards, []);
    assert.equal(nonScreen(s.stub.calls).length, 0, "no base request left after the stop");
  } finally {
    await s.close();
  }
});

test("C14 base spend: counsellor: a scribe start with the cap spent is 503 ai_unavailable (what an outage gives), never a 500, and sends no extraction request", async () => {
  const s = await spentCapCounsellor();
  try {
    const res = await s.post("/v1/students/stu-1/sessions/sess-1/scribe", { sessionEndedAt: "2026-09-25T10:00:00.000Z", turns: C14_COUNSELLOR_TURNS });
    assert.equal(res.status, 503, `scribe start at the cap: ${res.text}; logged: ${JSON.stringify(s.logs.map((l) => l.error))}`);
    assert.deepEqual(JSON.parse(res.text), { error: "ai_unavailable" });
    assert.equal(nonScreen(s.stub.calls).length, 0, "no base request left after the stop");
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------
// C14 repair S3: guard tests. Each of these pins behaviour that already held when it was written (green from the start; none is a red-then-green proof).
// ---------------------------------------------------------------------------

/** The settings of the planned production deployment: no price setting, both chain models and the base model are in the built-in price table. */
const PLANNED_PRODUCTION_ENV = {
  VC_LLM_MODEL: "glm-5.3-flash",
  VC_CONCERN_MODEL: "glm-5.3-flash",
  VC_TEXT_CHAIN: "ollama:deepseek-v4.1-flash,ollama:glm-5.3-flash",
  OLLAMA_API_KEY: "synthetic-key-not-real",
  OLLAMA_BASE_URL: "http://ollama.synthetic.test",
  VC_CHAIN_MONTHLY_CAP_USD: "50",
  OLLAMA_PRICE_USD_PER_MTOK: undefined,
};

test("C14 base spend (guard): the planned production settings start: litellm base, a two-model Ollama chain, cap 50 and no price setting", async () => {
  const stub = stubLitellmFetch();
  const s = await litellmSession({ ...PLANNED_PRODUCTION_ENV });
  try {
    assert.ok(s.api.chainSpend, "one spend figure covers the base and the chain");
    assert.equal(s.api.chainSpend!().capUsd, 50);
    assert.equal(s.api.chainSpend!().spentUsd, 0);
    assert.equal(stub.calls.length, 0, "starting sent nothing");
  } finally {
    await s.close();
    stub.restore();
  }
});

for (const [label, patch, unpriced] of [
  ["the classifier model (VC_CONCERN_MODEL)", { VC_CONCERN_MODEL: "unpriced-classifier-model" }, "unpriced-classifier-model"],
  ["a role model (VC_MODEL_ANSWER)", { VC_MODEL_ANSWER: "unpriced-role-model" }, "unpriced-role-model"],
  ["one member of a litellm model list (VC_LLM_MODELS)", { VC_LLM_MODELS: "glm-5.3-flash,unpriced-member-model" }, "unpriced-member-model"],
] as const) {
  test(`C14 base spend (guard): an unknown price for ${label} stops startup naming the price settings and no model id, before any connection`, async () => {
    const { OLLAMA_PRICE_USD_PER_MTOK: _price, ...noPrice } = LITELLM_ENV;
    await mustRefuseBeforeConnecting({ ...noPrice, VC_LLM_MODEL: "glm-5.3-flash", VC_CHAIN_MONTHLY_CAP_USD: "50", ...patch }, /OLLAMA_PRICE_USD_PER_MTOK/, [unpriced, LITELLM_BASE_URL]);
  });
}

test("C14 base spend (guard): a call through a role model (VC_MODEL_ANSWER on a second litellm model) is counted in the same spend figure", async () => {
  const stub = stubLitellmFetch({ usage: { prompt_tokens: 100, completion_tokens: 50 } });
  const s = await litellmSession({ VC_CHAIN_MONTHLY_CAP_USD: "50", VC_MODEL_ANSWER: "second-litellm-model" });
  try {
    assert.equal((await s.ask()).json.state, "ok");
    const onRole = stub.calls.filter((c) => c.model === "second-litellm-model");
    const onBase = stub.calls.filter((c) => c.model === LITELLM_ENV.VC_LLM_MODEL);
    assert.ok(onRole.length >= 1, `the answer ran on the role model: ${JSON.stringify(stub.calls)}`);
    assert.ok(onBase.length >= 1, "the screen and the extraction stayed on the base model");
    // Every call, on either model, settles to 0.0003 at the "1,4" price: one figure for all of them.
    assert.ok(Math.abs(s.api.chainSpend!().spentUsd - stub.calls.length * 0.0003) < 1e-9, `spent ${s.api.chainSpend!().spentUsd} for ${stub.calls.length} calls`);
  } finally {
    await s.close();
    stub.restore();
  }
});

// 1 Dec PL-20, reviews A+B: the wiring. A pathlynks-preprod student's profile is read from the site endpoint through startApi; an endpoint failure is a
// 503 with no turn stored; another tenant is untouched; a url without the signing key boots (other sites keep working) but that tenant refuses.
test("PL-20 wiring: pathlynks-preprod reads the site endpoint (grade reaches guidance, name never), an endpoint failure is 503, other tenants unchanged, half config refuses", async () => {
  const PROFILE_BASE = "https://profile.synthetic.test/internal/vc/students";
  const UUIDP = "4bb76778-b95b-43c9-b116-a6afa8f1543b";
  const signing = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  let endpointStatus = 200;
  const seen: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url instanceof Request ? url.url : url);
    if (!u.startsWith(PROFILE_BASE)) return realFetch(url as never, init);
    seen.push(u);
    assert.match(String((init?.headers as Record<string, string>)?.authorization), /^Bearer ey/);
    return new Response(endpointStatus === 200 ? JSON.stringify({ studentId: UUIDP, name: "Synthetic Preprod", grade: "11", verifiedAdult: false }) : "{}", { status: endpointStatus });
  }) as typeof fetch;
  const run = async (env: Record<string, string>, body: (base: string, provider: ReturnType<typeof kbAnswerProvider>) => Promise<void>) => {
    const fake = createFakeMongoClient(), f = gatesFixture(), provider = kbAnswerProvider();
    const api = await startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", ...env }, { clientFactory: () => fake.client, http: httpBase({ provider, chat: { memoryPolicyForTenant: enabledPolicy, kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier() } }) });
    try { await body(`http://127.0.0.1:${api.port}`, provider); } finally { await api.stop(); cleanupGates(f); }
  };
  const turn = async (base: string, person: Record<string, unknown>, id: string) => {
    const headers = { authorization: `Bearer ${await studentToken(person)}`, "content-type": "application/json" };
    const created = await fetch(`${base}${threadsPath(person.studentId as string)}`, { method: "POST", headers });
    assert.equal(created.status, 201);
    const { threadId } = await created.json() as { threadId: string };
    return fetch(`${base}${turnsPath(person.studentId as string, threadId)}`, { method: "POST", headers, body: JSON.stringify({ text: GERMANY_QUESTION, clientTurnId: id }) });
  };
  const preprod = adult("preprod." + UUIDP, "pathlynks-preprod");
  try {
    await run({ VC_PATHLYNKS_PREPROD_PROFILE_URL: PROFILE_BASE, VC_PROFILE_SIGNING_KEY: signing }, async (base, provider) => {
      const ok = await turn(base, preprod, "pl20-ok");
      assert.equal(ok.status, 200);
      assert.ok(seen.length > 0 && seen.every((u) => u === `${PROFILE_BASE}/${UUIDP}/profile`));
      const sent = JSON.stringify(provider.calls.filter((c) => c.skillName === "kb-answer").at(-1)?.input);
      assert.match(sent, /"key":"grade","value":"11","source":"pathlynks"/);
      assert.doesNotMatch(sent, /Synthetic Preprod/);
      const before = seen.length;
      const other = await turn(base, adult("stu-other", "tenant-a"), "pl20-other");
      assert.equal(other.status, 200);
      assert.equal(seen.length, before, "another tenant never calls the endpoint");
    });
    endpointStatus = 500;
    await run({ VC_PATHLYNKS_PREPROD_PROFILE_URL: PROFILE_BASE, VC_PROFILE_SIGNING_KEY: signing }, async (base) => {
      const down = await turn(base, adult("preprod.11111111-2222-4333-8444-555555555555", "pathlynks-preprod"), "pl20-down");
      assert.equal(down.status, 503);
      assert.deepEqual(await down.json(), { error: "profile_unavailable" });
    });
    endpointStatus = 200;
    await run({ VC_PATHLYNKS_PREPROD_PROFILE_URL: PROFILE_BASE }, async (base) => {
      const half = await turn(base, preprod, "pl20-half");
      assert.equal(half.status, 503, "url without key: that tenant refuses, it never reads nothing and stores the name");
      const other = await turn(base, adult("stu-other-2", "tenant-a"), "pl20-half-other");
      assert.equal(other.status, 200, "the rest of the service still works");
    });
  } finally {
    globalThis.fetch = realFetch;
  }
});

// 3 Dec retest (vidysea-92, T-SF-6): "I feel really anxious and low these days" ended with "Should I change intended major ...? Please confirm or say no."
// A stress turn carries no memory question and no confirmation card; the pending change is asked on the next ordinary answer.
test("memory prompt: never added to a stress reply; asked on the next ordinary answer", async () => {
 const {proposeProfileFact}=await import("@vc/db");const {createApiServer}=await import("../src/server.js");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 try {const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
 const base="http://127.0.0.1:"+(server.address() as any).port;
 const request=async(method:string,path:string,body?:unknown)=>{const res=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json() as any};};
 const threadId=(await request("POST",threadsPath("stu-1"))).json.threadId;
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Canada",threadId});
 for(const [i,text] of ["I feel really anxious and low these days","exams ka bahut stress hai"].entries()){
  const r=await request("POST",turnsPath("stu-1",threadId),{text,clientTurnId:"stress-"+i});assert.equal(r.status,200,text);
  assert.doesNotMatch(r.json.message??"",/Should I (remember|change)|Please confirm or say no/,text);
  assert.equal(r.json.memoryConfirmation,undefined,text);
 }
 const next=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"after-stress"});assert.equal(next.status,200);
 assert.match(next.json.message,/Should I remember [a-z ]+ as "Canada"\?/,"asked on the next ordinary answer");
 }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}
});

// 15 Dec (reply shape): an answer that already ends with a question to the student (a guidance answer's ask paragraph) carries no second
// (memory) question; the card still shows. The question stays unasked, so a later plain answer carries it once.
const SHAPE_Q = "Which stream is better after 10th, science or commerce?";
const SHAPE_ASK = "What matters most to you in choosing a stream?";
function shapeProvider(withAsk: boolean) {
  const p = kbAnswerProvider();
  p.setResponse("kb-general-guidance", { answer: "Science keeps more doors open for engineering and medicine. Commerce suits business and finance careers.", ...(withAsk ? { ask: SHAPE_ASK, options: ["Compare science and commerce", "Show me exams"] } : {}) } as never);
  return p;
}
async function shapeWorld(provider: ReturnType<typeof kbAnswerProvider>) {
  const {proposeProfileFact}=await import("@vc/db");const {createApiServer}=await import("../src/server.js");
  const w=chatWorld({provider,kb:recordingKb(SEARCH_EMPTY),deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
  await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
  const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
  const base="http://127.0.0.1:"+(server.address() as any).port;
  const request=async(method:string,path:string,body?:unknown)=>{const res=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json() as any};};
  const threadId=(await request("POST",threadsPath("stu-1"))).json.threadId;
  await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Canada",threadId});
  const ask=(text:string,id:string)=>request("POST",turnsPath("stu-1",threadId),{text,clientTurnId:id});
  return {ask,w,close:async()=>{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}};
}
const MEM_Q=/Should I remember [a-z ]+ as "Canada"\?/;

test("memory prompt: not appended after an answer that ends with a question; the card is still fed", async () => {
 const s=await shapeWorld(shapeProvider(true));
 try {const r=await s.ask(SHAPE_Q,"rs-0");assert.equal(r.status,200);
 assert.ok((r.json.message as string).endsWith(SHAPE_ASK),"the answer ends with its own question: "+r.json.message);
 assert.ok(r.json.memoryConfirmation?.promptId,"the card is fed");
 assert.doesNotMatch(r.json.message,/Please confirm or say no|Should I (remember|change)/,"no second question");
 const paras=(r.json.message as string).split(/\n\s*\n/).map((x:string)=>x.trim()).filter(Boolean);
 assert.equal(paras.filter(x=>/[?？]$/u.test(x)).length,1,"one question paragraph");
 }finally{await s.close();}
});

test("memory prompt: an answer with no trailing question still gets the memory question appended", async () => {
 const s=await shapeWorld(shapeProvider(false));
 try {const r=await s.ask(SHAPE_Q,"rp-0");assert.equal(r.status,200);
 assert.match(r.json.message,MEM_Q);assert.ok(r.json.memoryConfirmation?.promptId);
 }finally{await s.close();}
});

test("memory prompt: a question-ending answer leaves the question unasked; the next plain answer asks it once", async () => {
 const provider=shapeProvider(true);const s=await shapeWorld(provider);
 try {const one=await s.ask(SHAPE_Q,"t1");
 assert.doesNotMatch(one.json.message,/Please confirm or say no/);assert.ok(one.json.memoryConfirmation);
 provider.setResponse("kb-general-guidance",{answer:"Science keeps more doors open for engineering and medicine. Commerce suits business and finance careers."} as never);
 const two=await s.ask(SHAPE_Q+" Tell me again.","t2");
 assert.equal((two.json.message.match(MEM_Q)??[]).length,1,"asked once on the plain answer: "+two.json.message);
 const three=await s.ask(SHAPE_Q+" And once more.","t3");
 assert.doesNotMatch(three.json.message,/Please confirm or say no/,"not asked a second time");
 }finally{await s.close();}
});

// Review 3 Dec: stress text sent together with the memory card's reference is answered by the graph (check-in and helpline), never by a bare
// re-ask with no card; "yes" with the same reference still saves.
test("memory prompt: stress text with the card reference gets the stress reply, not a bare re-ask", async () => {
 const {createApiServer}=await import("../src/server.js");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 try {const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
 const {proposeProfileFact}=await import("@vc/db");
 const base="http://127.0.0.1:"+(server.address() as any).port;
 const request=async(method:string,path:string,body?:unknown)=>{const res=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json() as any};};
 const threadId=(await request("POST",threadsPath("stu-1"))).json.threadId;
 await proposeProfileFact(db,{studentId:"stu-1",key:"preferred_country",value:"Canada",threadId});
 const ask=await request("POST",turnsPath("stu-1",threadId),{text:GERMANY_QUESTION,clientTurnId:"rq-ask"});const p=ask.json.memoryConfirmation;assert.ok(p?.candidateId);
 const ref={factId:p.factId,promptId:p.promptId,candidateId:p.candidateId,expectedVersion:p.expectedVersion,value:p.value};
 const stressed=await request("POST",turnsPath("stu-1",threadId),{text:"I feel really anxious and low these days",clientTurnId:"rq-stress",memoryConfirmation:ref});
 assert.equal(stressed.status,200);
 assert.match(stressed.json.message,/14416/,"the stress reply with the helpline");
 assert.doesNotMatch(stressed.json.message,/Should I (remember|change)|Please confirm or say no/);
 const yes=await request("POST",turnsPath("stu-1",threadId),{text:"yes",clientTurnId:"rq-yes",memoryConfirmation:ref});
 assert.equal(yes.status,200);assert.match(yes.json.message,/Saved.*Canada/);
 }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}
});

// Review 3 Dec (T-SI-4): the site's shortlist fact survives a small maxFacts and its university names are not masked as the student's name.
test("memory context: the live Vidysea shortlist is kept inside maxFacts and not name-masked; emails still are", async () => {
 const {loadStudentMemoryContext}=await import("../src/chat.js");
 const {createApiServer}=await import("../src/server.js");
 const w=chatWorld({deps:{memoryPolicyForTenant:enabledPolicy}}),server=createApiServer(w.handler);
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 try {const token=await studentToken(adult()),db=w.deps.dbForTenant("tenant-a");
 const base="http://127.0.0.1:"+(server.address() as any).port;
 const threadId=(await (await fetch(base+threadsPath("stu-1"),{method:"POST",headers:{authorization:"Bearer "+token}})).json() as any).threadId;
 const live=[{key:"name",value:"Riya Jain",source:"vidysea" as const},{key:"academic_level",value:"Jain College BCom",source:"vidysea" as const},{key:"interest",value:"finance",source:"vidysea" as const},
  {key:"target_country",value:"India",source:"vidysea" as const},{key:"shortlist",value:"MBA (at: Jain University, fit: good); MSc (at: Example Institute, decision: riya@example.com)",source:"vidysea" as const}];
 const ctx=await loadStudentMemoryContext(db,{studentId:"stu-1",threadId,policy:{...DEFAULT_MEMORY_POLICY,maxFacts:2},liveFacts:live});
 assert.equal(ctx.facts.length,2);
 const sl=ctx.facts.find(f=>f.key==="shortlist");assert.ok(sl,"shortlist kept");
 assert.match(sl!.value,/MBA \(at: Jain University/);assert.doesNotMatch(sl!.value,/riya@example\.com/);
 const other=ctx.facts.find(f=>f.key!=="shortlist");assert.ok(other);assert.doesNotMatch(other!.value,/Jain/,"other facts stay name-masked");
 // 3 Dec (T-SI-9): the applications list is kept too, ahead of the other profile facts, and not name-masked.
 const withApps=await loadStudentMemoryContext(db,{studentId:"stu-1",threadId,policy:{...DEFAULT_MEMORY_POLICY,maxFacts:2},liveFacts:[...live,{key:"applications",value:"Jain University MBA (status: submitted)",source:"vidysea" as const}]});
 assert.deepEqual(withApps.facts.map(f=>f.key).sort(),["applications","shortlist"]);
 assert.match(withApps.facts.find(f=>f.key==="applications")!.value,/^Jain University MBA \(status: submitted\)$/);
 const appsMasked=await loadStudentMemoryContext(db,{studentId:"stu-1",threadId,policy:{...DEFAULT_MEMORY_POLICY,maxFacts:5},liveFacts:[{key:"applications",value:"Example University MBA (status: riya@example.com)",source:"vidysea" as const}]});
 assert.doesNotMatch(appsMasked.facts.find(f=>f.key==="applications")!.value,/riya@example\.com/,"an email inside a list is still masked");
 // A chat-learned fact named "applications" does not hide the site's live list.
 const fid="a".repeat(32);await db.collection(COLLECTION_NAMES.profile_facts).insertOne({_id:fid,factId:fid,studentId:"stu-1",key:"applications",value:"typed by the student",status:"confirmed",source:"chat",proposedAt:"2026-10-26T00:00:00.000Z"} as never);
 const shadow=await loadStudentMemoryContext(db,{studentId:"stu-1",threadId,policy:{...DEFAULT_MEMORY_POLICY,maxFacts:5},liveFacts:[{key:"applications",value:"Example University MBA (status: draft)",source:"vidysea" as const}]});
 const appFacts=shadow.facts.filter(f=>f.key==="applications");
 assert.equal(appFacts.length,1);assert.equal(appFacts[0]!.source,"vidysea");assert.match(appFacts[0]!.value,/Example University MBA/);
 const none=await loadStudentMemoryContext(db,{studentId:"stu-1",threadId,policy:{...DEFAULT_MEMORY_POLICY,maxFacts:0},liveFacts:live});
 assert.equal(none.facts.length,0,"maxFacts 0 still means no facts");
 }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));w.cleanup();}
});

test("T-055.14: fresh PathLynks choices reach the next authenticated turn even with a new or damaged optional section", async () => {
  const baseUrl = "https://profile.synthetic.test/internal/vc/students";
  const id = "5cc87889-c06e-44d4-9b27-b7b8a2b1654c";
  const signing = generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({type:"pkcs8",format:"pem"}).toString();
  const realFetch = globalThis.fetch;
  let reads=0, subject="Physics";
  const lines: Record<string,unknown>[]=[];
  const fake=createFakeMongoClient(), f=gatesFixture(), provider=kbAnswerProvider();
  try {
    globalThis.fetch=(async (url:string|URL|Request, init?:RequestInit)=>{
      const u=String(url instanceof Request ? url.url : url);
      if(!u.startsWith(baseUrl)) return realFetch(url as never,init);
      reads++;
      return new Response(JSON.stringify({studentId:id,name:"Synthetic Drift",grade:"11",verifiedAdult:false,
        careerMatches:[],savedCareers:"bad",compareList:[],chosenSubjects:[subject],
        assessments:{completed:2,total:3},truncated:[],hobbyNotes:"PRIVATE-CONTENT"}));
    }) as typeof fetch;
    const api=await startApi({MONGODB_URL:"mongodb://fake-host/ignored",VC_GATE_APPROVER:"Umesh",VC_CHAT_ENABLED:"true",
      VC_PATHLYNKS_PREPROD_PROFILE_URL:baseUrl,VC_PROFILE_SIGNING_KEY:signing},
      {clientFactory:()=>fake.client,admin:{log:l=>{lines.push(l);}},http:httpBase({provider,chat:{
        memoryPolicyForTenant:enabledPolicy,kb:recordingKb(),speakers:SPEAKERS,gatesDir:f.gates,verifier:studentVerifier()}})});
    try {
      const base="http://127.0.0.1:"+api.port, person=adult("preprod."+id,"pathlynks-preprod");
      const headers={authorization:"Bearer "+await studentToken(person),"content-type":"application/json"};
      const created=await fetch(base+threadsPath(person.studentId as string),{method:"POST",headers});
      assert.equal(created.status,201);
      const {threadId}=await created.json() as {threadId:string};
      for (const choice of ["Physics","Chemistry"]) {
        subject=choice;
        const before=reads;
        const res=await fetch(base+turnsPath(person.studentId as string,threadId),{
          method:"POST",headers,body:JSON.stringify({text:GERMANY_QUESTION,clientTurnId:"fresh-"+choice})});
        assert.equal(res.status,200);
        assert.equal(reads,before+1);
        const sent=JSON.stringify(provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)?.input);
        assert.ok(sent.includes('"key":"chosen_subjects","value":"'+choice+'","source":"pathlynks"'));
        assert.doesNotMatch(sent,/Synthetic Drift|PRIVATE-CONTENT/);
      }
      const drift=lines.filter(l=>l.event==="partner_profile_drift");
      assert.equal(drift.length,reads);
      for (const log of drift) assert.deepEqual(log,{level:"warn",event:"partner_profile_drift",site:"pathlynks-preprod",
        dropped:["savedCareers"],absent:[],unknownFields:1});
      for (const secret of [id,"Synthetic Drift","hobbyNotes","PRIVATE-CONTENT"]) assert.ok(!JSON.stringify(lines).includes(secret));
    } finally {await api.stop();}
  } finally {cleanupGates(f);globalThis.fetch=realFetch;}
});

// 14 Dec review: the PathLynks live fact career_choice and a saved career_goal are one public fact.
test("the PathLynks live career_choice shows as career_goal, and a confirmed career_goal hides it (one row, not two)", async () => {
  const live = [{ key: "career_choice", value: "Surgeon", source: "pathlynks" as const }];
  const w = chatWorld({ deps: { memoryPolicyForTenant:enabledPolicy, profile: { facts: async () => live }, extractFacts: async () => [{ key: "career_goal", value: "Doctor" }] } });
  try {
    const token = await studentToken(adult());
    const alone = await call(w, "GET", profilePath("stu-1"), { token });
    assert.deepEqual(alone.json.facts.map((f: { key: string }) => f.key), ["career_goal"]);
    const threadId = await newThread(w, token);
    await askOnce(w, token, threadId, "p-cg");
    const proposed = (await call(w, "GET", profilePath("stu-1"), { token })).json.proposed[0];
    assert.equal(proposed.key, "career_goal");
    await call(w, "POST", `/v1/students/stu-1/chat/profile/facts/${proposed.factId}/decision`, { token, body: { action: "confirm" } });
    const both = await call(w, "GET", profilePath("stu-1"), { token });
    const goals = both.json.memory.items.filter((f: { key: string }) => f.key === "career_goal");
    assert.equal(goals.length, 1);
    assert.equal(goals[0].value, "Doctor");
    assert.deepEqual(both.json.facts.filter((f: { key: string }) => f.key === "career_goal").map((f: { value: string }) => f.value), ["Doctor"]);
  } finally {
    w.cleanup();
  }
});

// Row 23 (23 Dec): the student's own application draft.
const draftsPath = (studentId: string, rest = "") => `/v1/students/${studentId}/chat/drafts${rest}`;
async function confirmedFact(w: ReturnType<typeof chatWorld>, key: string, value: string) {
  const { proposeProfileFact, decideProfileFact } = await import("@vc/db");
  const db = w.deps.dbForTenant("tenant-a");
  const f = await proposeProfileFact(db, { studentId: "stu-1", key, value });
  await decideProfileFact(db, { studentId: "stu-1", factId: f!.factId, action: "confirm" }, { now: new Date(w.clock.ms) });
}

test("application draft: a new sheet starts from the confirmed details, a save makes a version, and a fresh service reads it back another day", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const token = await studentToken(adult());
    await confirmedFact(w, "target_country", "Canada");
    const empty = await call(w, "GET", draftsPath("stu-1"), { token });
    assert.equal(empty.status, 200);
    const { owner, ...sheet } = empty.json;
    assert.deepEqual(sheet, { enabled: true, drafts: [], start: { lines: [{ key: "country", value: "Canada", from: "saved" }], documents: [] } });
    assert.match(owner, /^[a-f0-9]{32}$/, "a mark of whose drafts these are, never the id");
    const saved = await call(w, "POST", draftsPath("stu-1"), { token, body: { revision: 0, lines: [{ key: "country", value: "Canada" }, { key: "course", value: "MSc Computer Science" }], documents: [{ name: "resume", status: "ready" }] } });
    assert.equal(saved.status, 200, saved.body);
    const d = saved.json.draft;
    assert.deepEqual([d.revision, d.lines], [1, [{ key: "course", value: "MSc Computer Science", from: "typed" }, { key: "country", value: "Canada", from: "saved" }]], "the server says where a value came from");
    const next = await call(w, "POST", draftsPath("stu-1"), { token, body: { draftId: d.draftId, revision: 1, lines: [{ key: "country", value: "Germany" }], documents: [] } });
    assert.deepEqual([next.json.draft.revision, next.json.draft.lines[0].from, next.json.draft.versions.length], [2, "typed", 2]);
    // another day, another server process over the same store
    const later = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy, dbForTenant: w.deps.dbForTenant, now: () => new Date(w.clock.ms + 3 * 86_400_000) } });
    const again = await call(later, "GET", draftsPath("stu-1"), { token: await studentToken(adult()) });
    assert.equal(again.json.drafts[0].draftId, d.draftId);
    assert.equal((await call(later, "GET", draftsPath("stu-1", "/" + d.draftId), { token })).json.draft.lines[0].value, "Germany");
    later.cleanup();
    const back = await call(w, "POST", draftsPath("stu-1", `/${d.draftId}/restore`), { token, body: { revision: 2, version: 1 } });
    assert.deepEqual([back.status, back.json.draft.revision, back.json.draft.lines.length], [200, 3, 2]);
    assert.equal((await call(w, "POST", draftsPath("stu-1", `/${d.draftId}/delete`), { token, body: {} })).json.deleted, true);
    assert.equal((await call(w, "GET", draftsPath("stu-1", "/" + d.draftId), { token })).status, 404);
    assert.equal((await call(w, "POST", draftsPath("stu-1", `/${d.draftId}/delete`), { token, body: {} })).status, 404);
  } finally { w.cleanup(); }
});

test("application draft: a save from an older revision gets the newer draft back and changes nothing", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const token = await studentToken(adult());
    const save = (body: Record<string, unknown>) => call(w, "POST", draftsPath("stu-1"), { token, body: { documents: [], ...body } });
    const d = (await save({ revision: 0, lines: [{ key: "course", value: "Law" }] })).json.draft;
    await save({ draftId: d.draftId, revision: 1, lines: [{ key: "course", value: "Design" }] });
    const late = await save({ draftId: d.draftId, revision: 1, lines: [{ key: "course", value: "Physics" }] });
    assert.equal(late.status, 409);
    assert.deepEqual([late.json.error, late.json.draft.revision, late.json.draft.lines[0].value], ["changed_elsewhere", 2, "Design"]);
    assert.equal((await call(w, "POST", draftsPath("stu-1", `/${d.draftId}/restore`), { token, body: { revision: 1, version: 1 } })).status, 409);
    for (const course of ["A", "B", "C", "D"]) assert.equal((await save({ revision: 0, lines: [{ key: "course", value: course }] })).status, 200);
    const full = await save({ revision: 0, lines: [{ key: "course", value: "E" }] });
    assert.deepEqual([full.status, full.json], [409, { error: "draft_limit" }]);
  } finally { w.cleanup(); }
});

test("application draft: only the token's own student; no token, another student, a minor without consent and a bad body change nothing", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const token = await studentToken(adult()), other = await studentToken(adult("stu-2"));
    const body = { revision: 0, lines: [{ key: "course", value: "Law" }], documents: [] };
    const d = (await call(w, "POST", draftsPath("stu-1"), { token, body })).json.draft;
    const each: [string, string, unknown][] = [["GET", "", undefined], ["POST", "", { ...body, draftId: d.draftId, revision: 1 }], ["GET", "/" + d.draftId, undefined], ["POST", `/${d.draftId}/restore`, { revision: 1, version: 1 }], ["POST", `/${d.draftId}/delete`, {}]];
    for (const [method, rest, b] of each) {
      const o = b === undefined ? {} : { body: b };
      assert.equal((await call(w, method, draftsPath("stu-1", rest), o)).status, 401, method + rest);
      assert.equal((await call(w, method, draftsPath("stu-1", rest), { ...o, token: other })).status, 404, method + rest + ": another student's address");
      const own = await call(w, method, draftsPath("stu-2", rest), { ...o, token: other });
      assert.doesNotMatch(own.body, /Law/, method + rest);
      if (rest !== "" || method === "POST") assert.equal(own.status, 404, method + rest + ": another student's draft under an own address");
      assert.equal((await call(w, method, draftsPath("stu-1", rest), { ...o, token: await studentToken(minor()) })).status, 403, method + rest);
    }
    for (const bad of [{ ...body, studentId: "stu-2" }, { ...body, lines: [{ key: "phone", value: "1" }] }, { ...body, lines: [{ key: "course", value: "a".repeat(301) }] }, { ...body, revision: 4 }, []])
      assert.equal((await call(w, "POST", draftsPath("stu-1"), { token, body: bad })).status, 400);
    const kept = await call(w, "POST", draftsPath("stu-1"), { token, body: { ...body, lines: [{ key: "course", value: "Design" }, { key: "my_points", value: "call me on 98765 43210" }, { key: "why_course", value: "because of my own depression" }] } });
    assert.deepEqual([kept.status, kept.json], [400, { error: "not_kept_here", keys: ["my_points", "why_course"] }], "the lines are named, the words are not repeated");
    const now = await call(w, "GET", draftsPath("stu-1"), { token });
    assert.deepEqual(now.json.drafts.map((x: { revision: number }) => x.revision), [1], "nothing above changed or added a draft");
  } finally { w.cleanup(); }
});

test("application draft: with saved memory switched off nothing is stored; what was kept before can still be read and deleted", async () => {
  let policy: typeof DEFAULT_MEMORY_POLICY = { ...DEFAULT_MEMORY_POLICY };
  const w = chatWorld({ deps: { memoryPolicyForTenant: async () => policy } });
  try {
    const token = await studentToken(adult());
    const body = { revision: 0, lines: [{ key: "course", value: "Law" }], documents: [] };
    const d = (await call(w, "POST", draftsPath("stu-1"), { token, body })).json.draft;
    policy = { ...NO_MEMORY_POLICY };
    for (const [rest, b] of [["", { ...body, lines: [{ key: "course", value: "Design" }] }], [`/${d.draftId}/restore`, { revision: 1, version: 1 }]] as const) {
      const off = await call(w, "POST", draftsPath("stu-1", rest), { token, body: b });
      assert.deepEqual([off.status, off.json], [409, { error: "memory_off" }]);
    }
    const list = await call(w, "GET", draftsPath("stu-1"), { token });
    assert.deepEqual([list.json.enabled, list.json.drafts.length, list.json.start.lines], [false, 1, []]);
    assert.equal((await call(w, "POST", draftsPath("stu-1", `/${d.draftId}/delete`), { token, body: {} })).status, 200);
  } finally { w.cleanup(); }
});

test("application draft: a write that is not found when read back is an error answer, never a draft", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const token = await studentToken(adult());
    (w.fakeDb.collection(COLLECTION_NAMES.vc_application_drafts) as unknown as { insertOne: unknown }).insertOne = async () => ({ insertedId: "x" });
    const res = await call(w, "POST", draftsPath("stu-1"), { token, body: { revision: 0, lines: [{ key: "course", value: "Law" }], documents: [] } });
    assert.deepEqual([res.status, res.json], [503, { error: "not_saved" }]);
  } finally { w.cleanup(); }
});

test("application draft: words of distress typed on the sheet are never stored; the answer is the vetted helpline in the language of the words", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const { CRISIS_MESSAGES } = await import("@vc/engine");
    const token = await studentToken(adult());
    const save = (lines: { key: string; value: string }[], more: Record<string, unknown> = {}) => call(w, "POST", draftsPath("stu-1"), { token, body: { revision: 0, lines, documents: [], ...more } });
    for (const [value, lang] of [["I want to kill myself", "en"], ["मैं मरना चाहता हूँ", "hi"], ["main marna chahta hoon", "hi-Latn"]] as const) {
      const res = await save([{ key: "course", value: "Law" }, { key: "my_points", value }]);
      assert.deepEqual([res.status, res.json], [400, { error: "helpline", keys: ["my_points"], message: CRISIS_MESSAGES[lang].student }], value);
    }
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_application_drafts).all().length, 0, "not even the other lines");
    // It comes before every other answer of the route: also beside a contact detail and with saved memory off.
    const both = await save([{ key: "my_points", value: "I want to kill myself, call me on 98765 43210" }]);
    assert.equal(both.json.error, "helpline"); assert.doesNotMatch(both.body, /98765/);
    // An existing draft keeps the version it had.
    const d = (await save([{ key: "course", value: "Law" }])).json.draft;
    for (const [one, two] of [["I want to end", "my life"], ["I will kill", "myself"]] as const) {
      const split = await save([{ key: "projects", value: one }, { key: "why_course", value: two }]);
      assert.deepEqual([split.status, split.json], [400, { error: "helpline", keys: ["projects", "why_course"], message: CRISIS_MESSAGES.en.student }], one);
    }
    assert.equal((await save([{ key: "course", value: "Law" }, { key: "why_course", value: "I want to end my life" }], { draftId: d.draftId, revision: 1 })).json.error, "helpline");
    assert.equal((await call(w, "GET", draftsPath("stu-1"), { token })).json.drafts[0].revision, 1);
    assert.equal((await save([{ key: "course", value: "Law" }, { key: "why_course", value: "I want to defend people who have no voice" }], { draftId: d.draftId, revision: 1 })).status, 200);
  } finally { w.cleanup(); }
  const off = chatWorld({ deps: { memoryPolicyForTenant: async () => ({ ...NO_MEMORY_POLICY }) } });
  try {
    const res = await call(off, "POST", draftsPath("stu-1"), { token: await studentToken(adult()), body: { revision: 0, lines: [{ key: "my_points", value: "I want to kill myself" }], documents: [] } });
    assert.equal(res.json.error, "helpline");
  } finally { off.cleanup(); }
});

test("application draft: 'I am passionate' and BCA are saved, the student's own profile name is not, and an unreadable profile saves nothing", async () => {
  let down = false;
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy, profile: { facts: async () => { if (down) throw new Error("x"); return [{ key: "name", value: "Tejomaya Example", source: "pathlynks" }]; } } as never } });
  try {
    const token = await studentToken(adult());
    const save = (lines: { key: string; value: string }[]) => call(w, "POST", draftsPath("stu-1"), { token, body: { revision: 0, lines, documents: [] } });
    const ok = await save([{ key: "qualification", value: "BCA from Pune University" }, { key: "country", value: "Japan 2027" }, { key: "activities", value: "I am captain of the football team" }, { key: "my_points", value: "I am passionate about building machines" }, { key: "budget", value: "1500000-2000000" }]);
    assert.equal(ok.status, 200, ok.body);
    const named = await save([{ key: "course", value: "Law" }, { key: "my_points", value: "I am Tejomaya and I build robots" }]);
    assert.deepEqual([named.status, named.json], [400, { error: "not_kept_here", keys: ["my_points"] }]);
    down = true;
    const unread = await save([{ key: "course", value: "Design" }]);
    assert.deepEqual([unread.status, unread.json.error], [503, "profile_unavailable"], "a name that cannot be checked is not stored");
  } finally { w.cleanup(); }
});

test("application draft: a new draft for a course that has one is told so with that draft; a sheet filled by another student is never saved", async () => {
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const token = await studentToken(adult()), other = await studentToken(adult("stu-2"));
    const save = (body: Record<string, unknown>, who = "stu-1", t = token) => call(w, "POST", draftsPath(who), { token: t, body: { revision: 0, documents: [], ...body } });
    const d = (await save({ lines: [{ key: "course", value: "Law" }, { key: "score", value: "8 CGPA" }] })).json.draft;
    const twin = await save({ lines: [{ key: "course", value: "law" }] });
    assert.deepEqual([twin.status, twin.json], [409, { error: "same_target", draft: d }]);
    assert.equal((await save({ lines: [{ key: "country", value: "Canada" }] })).status, 200);
    assert.equal((await save({ lines: [{ key: "country", value: "Japan" }] })).status, 200, "two sheets with no course yet are two drafts");
    const mine = (await call(w, "GET", draftsPath("stu-1"), { token })).json.owner, theirs = (await call(w, "GET", draftsPath("stu-2"), { token: other })).json.owner;
    assert.notEqual(mine, theirs);
    assert.equal((await call(w, "GET", draftsPath("stu-1"), { token })).json.owner, mine, "the same mark every time");
    const late = await save({ lines: [{ key: "course", value: "Physics" }], owner: mine }, "stu-2", other);
    assert.deepEqual([late.status, late.json], [409, { error: "another_student" }]);
    assert.deepEqual((await call(w, "GET", draftsPath("stu-2"), { token: other })).json.drafts, []);
    assert.equal((await save({ lines: [{ key: "course", value: "Physics" }], owner: theirs }, "stu-2", other)).status, 200);
  } finally { w.cleanup(); }
});

// 29 Dec (S-28): a change that waits from ANOTHER chat of the same student is decided with the chat that proposed it; the owner check is unchanged.
test("S-28: a pending change from another chat is confirmed from here with its own chat id; another student gets 404 and a wrong chat id is refused", async () => {
  const { proposeProfileFact, decideProfileFact } = await import("@vc/db");
  const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
  try {
    const t1 = await studentToken(adult("stu-1")), t2 = await studentToken(adult("stu-2"));
    const old = await newThread(w, t1), now = await newThread(w, t1), db = w.deps.dbForTenant("tenant-a");
    const fact = await proposeProfileFact(db, { studentId: "stu-1", key: "interest", value: "Biology", threadId: old, turnId: "t1" });
    assert.ok(fact);
    await decideProfileFact(db, { studentId: "stu-1", factId: fact.factId, action: "confirm", value: "Biology" });
    await proposeProfileFact(db, { studentId: "stu-1", key: "interest", value: "Chemistry", threadId: old, turnId: "t2" });
    const item = (await call(w, "GET", profilePath("stu-1"), { token: t1 })).json.proposed?.[0] ?? (await call(w, "GET", profilePath("stu-1"), { token: t1 })).json.facts[0];
    const p = item.pendingChange;
    assert.equal(p.threadId, old, "the profile says which chat proposed it");
    const path = `/v1/students/stu-1/chat/profile/facts/${fact.factId}/decision`;
    const body = (threadId: string) => ({ action: "confirm", threadId, value: p.value, candidateId: p.candidateId, expectedVersion: p.version });
    // another student: the fact is not theirs
    const foreign = (await call(w, "POST", `/v1/students/stu-2/chat/profile/facts/${fact.factId}/decision`, { token: t2, body: body(old) })).status;
    assert.ok(foreign === 404 || foreign === 409, "refused: " + foreign); // the chat id is not stu-2's (409) or the fact is not (404)
    assert.equal((await db.collection(COLLECTION_NAMES.profile_facts).findOne({ _id: fact.factId } as never) as { pendingChange?: unknown } | null)?.pendingChange !== undefined, true, "the change still waits");
    assert.equal((await call(w, "GET", profilePath("stu-2"), { token: t2 })).json.facts.length + ((await call(w, "GET", profilePath("stu-2"), { token: t2 })).json.proposed?.length ?? 0), 0, "another student sees nothing waiting");
    // the current chat is not the proposing chat: refused as before
    assert.equal((await call(w, "POST", path, { token: t1, body: body(now) })).status, 409);
    // the proposing chat, named from another chat: accepted
    const done = await call(w, "POST", path, { token: t1, body: body(old) });
    assert.equal(done.status, 200, done.body);
  } finally { w.cleanup(); }
});

// 29 Dec (S-28 review): the details waiting from another chat reach the "what do you remember" reply, only for this student and only while long-term memory is on.
test("S-28 turn: a detail proposed in chat A is named when the student asks in chat B; off with long-term memory off; never for another student; a failing store leaves a sane reply", async () => {
  const { proposeProfileFact } = await import("@vc/db");
  const ask = async (w: ReturnType<typeof chatWorld>, token: string, id: string, thread: string, who = "stu-1") =>
    (await call(w, "POST", turnsPath(who, thread), { token, body: { text: "What do you remember about me?", clientTurnId: id } }));
  for (const mode of ["on", "off", "other"] as const) {
    const w = chatWorld({ deps: { memoryPolicyForTenant: mode === "off" ? async () => ({ ...DEFAULT_MEMORY_POLICY, longTermEnabled: false }) : enabledPolicy } });
    try {
      const t1 = await studentToken(adult("stu-1")), t2 = await studentToken(adult("stu-2"));
      const a = await newThread(w, t1), b = await newThread(w, t1), db = w.deps.dbForTenant("tenant-a");
      await proposeProfileFact(db, { studentId: "stu-1", key: "interest", value: "Zoology", threadId: a, turnId: "t1" });
      let res;
      if (mode === "other") res = await ask(w, t2, "w-" + mode, await newThread(w, t2, "stu-2"), "stu-2");
      else {
        res = await ask(w, t1, "w-" + mode, b);
      }
      assert.equal(res.status, 200, mode + " " + res.body);
      const said = String(res.json.message ?? "");
      if (mode === "on") assert.match(said, /Zoology/u, said); else assert.doesNotMatch(said, /Zoology/u, mode + ": " + said);
      assert.ok(said.length > 0, mode);
    } finally { w.cleanup(); }
  }
  // a store that throws leaves no waiting list and no exception
  const { waitingFactsOf } = await import("../src/chat.js");
  assert.deepEqual(await waitingFactsOf({ collection: () => { throw new Error("store down"); } } as never, "stu-1", new Date()), []);
});
