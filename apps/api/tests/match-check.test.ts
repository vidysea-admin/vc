import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES, markChatThreadTextNotStored, proposeProfileFact } from "@vc/db";
import { STUDENT_CRISIS_MESSAGE } from "@vc/engine";
import { MockProvider } from "@vc/providers";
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

for (const change of ["policy","revision","storage"] as const) for (const timing of ["before","screen-before","screen-during","screen-allowed"] as const) {
  if(timing==="screen-allowed" && change!=="storage") continue;
  test("SH16 match access "+change+" "+timing,async t=>{
    const owner="preprod.12345678-abcd-4123-89ab-123456789abc";
    const screen=timing!=="before";
    const reads:string[]=[];
    let profiles=0, usage=0, extracted=0, revoked=false;
    const unavailable=async()=>({status:"unavailable" as const});
    let withdraw:()=>Promise<void>;
    const w=chatWorld({deps:{
      ...(screen?{graph:{safetyScreen:{provider:new MockProvider({responses:{
        "concern-classifier":{severity:"high",likelyBenign:false,rationale:"synthetic"},
      }})}}}:{}),
      memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY,...(revoked?{longTermEnabled:false,maxFacts:0}:{})}),
      profile:{facts:async()=>{
        if(++profiles===2 && timing.endsWith("before")) await withdraw();
        return [];
      }},
      pathlynksTenantId:tenant,
      pathlynks:{
        getStudentProfile:unavailable,getSavedCareers:unavailable,getCompareList:unavailable,getAssessmentStatus:unavailable,
        getCategoryFits:async student=>{
          reads.push(student);
          if(timing==="screen-during") await withdraw();
          return {status:"ok",data:[{category:"SyntheticAlpha",fitScore:99}]};
        },
        getCareerFits:async student=>{reads.push(student);return {status:"ok",data:[]};},
        getTraitScores:async student=>{reads.push(student);return {status:"ok",data:[]};},
      },
      extractFacts:async()=>{extracted++;return [];},
      usage:{record:async()=>{usage++;},scope:run=>run({inputTokens:0,outputTokens:0,costUsd:0})},
    }});
    t.after(w.cleanup);
    const token=await studentToken(adult(owner,tenant)),threadId=await newThread(w,token,owner);
    const db=w.deps.dbForTenant(tenant),subject={studentId:owner,threadId};
    if(screen) assert.ok(await proposeProfileFact(db,{...subject,key:"career_goal",value:"Architect"},{now:new Date(w.clock.ms)}));
    withdraw=async()=>{
      if(change==="policy") revoked=true;
      if(change==="storage") await markChatThreadTextNotStored(db,subject);
      if(change==="revision") await db.collection(COLLECTION_NAMES.student_usage)
        .updateOne({_id:"memory:"+owner,studentId:owner} as never,{$set:{revision:"changed"}},{upsert:true});
    };
    const reply=await call(w,"POST",turnsPath(owner,threadId),{token,body:{text:"Show my career matches.",clientTurnId:"check"}});
    await settle();
    assert.equal(profiles,2);
    assert.deepEqual(reads,timing.endsWith("before")?[]:[owner,owner,owner]);
    if(screen){
      assert.equal(reply.status,200);
      assert.deepEqual(reply.json,{turnId:"check",state:"escalated",message:STUDENT_CRISIS_MESSAGE,claims:[],sources:[],profileFactsUsed:[]});
      assert.equal(w.escalations.length,1);
    } else {
      assert.equal(reply.status,409);
      assert.deepEqual(reply.json,{error:"memory_changed"});
      assert.equal(usage,0);
    }
    assert.equal(extracted,0);
    const rows=w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all();
    assert.equal(rows.length,timing==="screen-allowed"?2:0);
    assert.doesNotMatch(JSON.stringify(rows),/Architect|SyntheticAlpha/);
  });
}

test("SH16 simultaneous requests on one graph revalidate the correct owner",async t=>{
  const ids=["preprod.12345678-abcd-4123-89ab-123456789abc","preprod.12345678-abcd-4123-89ab-123456789def"];
  const counts=new Map<string,number>();
  let release!:()=>void, thread="";
  const barrier=new Promise<void>(r=>{release=r;});
  const w=chatWorld({deps:{
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async({studentId})=>{
      const n=(counts.get(studentId)??0)+1;
      counts.set(studentId,n);
      if(n===2){
        if(studentId===ids[0]) await markChatThreadTextNotStored(w.deps.dbForTenant(tenant),{studentId,threadId:thread});
        if(ids.every(s=>counts.get(s)===2)) release();
        await barrier;
      }
      return [{key:"career_matches",source:"pathlynks",value:(studentId===ids[0]?"Engineering":"Medicine")+" (fit: 92)"}];
    }},
  }});
  t.after(w.cleanup);
  const replies=await Promise.all(ids.map(async studentId=>{
    const token=await studentToken(adult(studentId,tenant)),threadId=await newThread(w,token,studentId);
    if(studentId===ids[0]) thread=threadId;
    return call(w,"POST",turnsPath(studentId,threadId),{token,body:{text:"Show my career matches.",clientTurnId:"same"}});
  }));
  assert.equal(replies[0]!.status,409);
  assert.equal(replies[1]!.status,200);
  assert.match(replies[1]!.body,/Medicine/);
  assert.doesNotMatch(replies[0]!.body+replies[1]!.body,/Engineering/);
});

for (const mode of ["proxy","unverified","no-consent","no-text","no-snapshot","unavailable","empty"]) {
  test("SH16 match reader preconditions / "+mode, async t=>{
    const subject = "preprod.12345678-abcd-4123-89ab-123456789abc";
    const owner = mode==="unverified" ? subject.slice(8) : subject;
    const reads:string[]=[];
    let reportReads=0, profileReads=0;
    const unavailable=async()=>({status:"unavailable" as const});
    const w=chatWorld({deps:{
      partners:{authenticate:async()=>({partnerId:tenant,name:"Synthetic",allowedOrigins:[]})},
      memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
      profile:{facts:async()=>{
        // The first call supplies redaction. Simulate a later context failure.
        if (++profileReads===2 && mode==="no-snapshot") throw new Error("synthetic context failure");
        return [];
      }},
      pathlynksTenantId:tenant,
      pathlynks:{
        getStudentProfile:unavailable,getSavedCareers:unavailable,getCompareList:unavailable,getAssessmentStatus:unavailable,
        getCombinedReportSummary:async()=>{reportReads++;return unavailable();},
        getCategoryFits:async student=>{
          reads.push(student);
          if (mode==="unavailable") return unavailable();
          return {status:"ok",data:mode==="empty"?[]:[{category:"SyntheticAlpha",fitScore:99}]};
        },
        getCareerFits:async student=>{reads.push(student);return {status:"ok",data:[]};},
        getTraitScores:async student=>{reads.push(student);return {status:"ok",data:[]};},
      },
    }});
    t.after(w.cleanup);
    const headers = {"x-vc-student-id":owner,"x-vc-student-age":"15","x-vc-guardian-consent":String(mode!=="no-consent")};
    const request = {token:"vck_synthetic",headers};
    const thread=await call(w,"POST",threadsPath(owner),{
      ...request,headers:{...headers,"x-vc-guardian-consent":String(mode!=="no-text")},body:{},
    });
    assert.equal(thread.status,201);
    const reply=await call(w,"POST",turnsPath(owner,thread.json.threadId),{
      ...request,body:{text:"Show my career matches.",clientTurnId:"plain"},
    });
    assert.equal(reply.status,200);
    const readable = mode==="proxy" || mode==="empty" || mode==="unavailable";
    assert.deepEqual(reads,readable?[owner,owner,owner]:[]);
    if(mode==="no-snapshot") assert.equal(profileReads,2);
    assert.equal(reportReads,0);
    if(mode==="proxy") assert.match(reply.json.message,/SyntheticAlpha.*99/);
    else assert.doesNotMatch(reply.body,/SyntheticAlpha|matchCheck|liveTable/);
    if(mode==="empty") assert.match(reply.json.message,/don't see career fit results/i);
    if(mode==="unavailable") assert.match(reply.json.message,/can't see your Pathlynks data/i);
    if(mode==="no-consent") assert.match(reply.json.message,/guardian.*consent/i);
    assert.doesNotMatch(everythingStored(w.fakeDb),/SyntheticAlpha/);
  });
}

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
