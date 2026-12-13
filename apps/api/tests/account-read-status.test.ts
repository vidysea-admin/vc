import assert from "node:assert/strict";
import { test } from "node:test";
import { MockProvider } from "@vc/providers";
import { anonWorld, ask } from "./anonymous-fixtures.js";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, CRISIS_TEXT, everythingStored, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const text = "What can VC read from my account here?";
const vy = "vidysea-dev", pl = "pathlynks-preprod";
const id = "preprod.11111111-1111-4111-8111-111111111111";
const other = "preprod.22222222-2222-4222-8222-222222222222";
const details = /shared chat|basic profile|expanded profile|profile with progress|account data reached/i;

test("T-055.11 no configured reader is distinct from a connected empty profile, with no generated answer", async () => {
  for (const connected of [true, false]) {
    const w = chatWorld({deps: {
      memoryPolicyForTenant: async () => ({...DEFAULT_MEMORY_POLICY}),
      ...(connected ? {profile: {facts: async (_who, notice) => { notice?.("signed","basic",true); return []; }}} : {}),
    }});
    try {
      const token = await studentToken(adult(id, pl)), thread = await newThread(w, token, id);
      const res = await call(w, "POST", turnsPath(id,thread), {token, body: {text}});
      assert.equal(res.status, 200);
      assert.match(res.json.message, connected ? /basic profile/i : /no .*account data reached/i);
      assert.match(res.json.message, /shared chat .*not active/i);
      assert.doesNotMatch(res.body, /preprod\.|111111|paired|signed|proxy|reader|liveRecord|hostAction|Check"|accessStatus/);
      assert.equal(w.provider.calls.length, 0);
      assert.equal(w.kb.calls.length, 0);
    } finally { w.cleanup(); }
  }
});

test("T-055.11 only retained current-site records, no values, no extra profile reads, neutral replay and history", async () => {
  let reads = 0, extracted = 0;
  const persons = devPairingFromEnv({
    VC_TEST_PAIRING_CONFIRMED_SAME_PERSON:"1", VC_TEST_VIDYSEA_DEV_SUBJECT:id, VC_TEST_PATHLYNKS_PREPROD_SUBJECT:other,
  }, new Map([[pl,{tenantId:pl, facts:async()=>[{source:"pathlynks",key:"assessment_status",value:"3 assessments completed"}]}]]));
  const w = chatWorld({deps: {persons, memoryPolicyForTenant: async () => ({...DEFAULT_MEMORY_POLICY, maxFacts: 1}),
    profile: {facts: async (_who,notice) => {
      reads++;
      notice?.("signed","expanded",false);
      return [{key:"shortlist",source:"vidysea",value:"Private Programme"}, {key:"journey_plans",source:"vidysea",value:"Private Plan"}];
    }},
    extractFacts: async () => { extracted++; return []; },
  }});
  try {
    const token = await studentToken(adult(id,vy)), thread = await newThread(w,token,id);
    const ask = () => call(w, "POST", turnsPath(id,thread), {token,body:{text,clientTurnId:"account-check"}});
    const res = await ask();
    assert.equal(res.status, 200);
    assert.match(res.json.message, /expanded profile/i);
    assert.match(res.json.message, /shortlist/i);
    assert.match(res.json.message, /shared chat is active/i);
    assert.doesNotMatch(res.body, /journey|assessment|Private|111111|222222|liveRecord|linked|hostAction|accessStatus/);
    assert.equal(reads, 2, "ordinary redaction and memory reads only");
    await settle();
    assert.equal(extracted, 0);
    assert.equal(w.provider.calls.length, 0);
    assert.doesNotMatch(everythingStored(w.fakeDb), details);
    const replay = await ask();
    assert.equal(replay.status, 200);
    assert.match(replay.json.message, /ask again/i);
    assert.doesNotMatch(replay.body, details);
    assert.doesNotMatch((await call(w,"GET",threadsPath(id)+"/"+thread,{token})).body, details);
  } finally { w.cleanup(); }
});

test("T-055.11 hosted PathLynks can report local progress, never claiming a shared login", async () => {
  const w = chatWorld({deps:{
    partners: {authenticate:async()=>({partnerId:pl,name:"Synthetic",allowedOrigins:[]})},
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async(_who,notice)=>{
      notice?.("signed","progress",true);
      return ["assessment_status","career_matches","quest_next_step"].map(key=>({source:"pathlynks" as const,key,value:"Private Value"}));
    }},
  }});
  try {
    const headers={"x-vc-student-id":id,"x-vc-student-age":"20","x-vc-guardian-consent":"true"};
    const post=(path:string,body:object)=>call(w,"POST",path,{token:"vck_synthetic",headers,body});
    const thread=await post(threadsPath(id),{});
    const res=await post(turnsPath(id,thread.json.threadId),{text});
    assert.equal(res.status,200);
    assert.match(res.json.message, /profile with progress/i);
    for (const field of [/assessments?/i, /career matches/i, /next activity/i, /shared chat .*not active/i]) assert.match(res.json.message, field);
    assert.doesNotMatch(res.body, /Private|SSO|proxy|shortlist|journey|111111|linked|siteId/);
    assert.equal(w.provider.calls.length,0);
  } finally { w.cleanup(); }
});

test("T-055.11 policy-disabled profile, blocked subjects and ordinary or safety-sensitive prompts cannot obtain delivery flags", async () => {
  const w = chatWorld({deps:{
    memoryPolicyForTenant: async () => ({...NO_MEMORY_POLICY}),
    profile:{facts:async(_who,notice)=>{ notice?.("signed","expanded",true); return [{key:"shortlist",source:"vidysea",value:"Private Value"}]; }},
  }});
  try {
    for (const [claims,question] of [[adult(id,"vidysea"),text],[adult(id,"pathlynks"),text],[minor(id,vy),text],
      [adult(id,vy),"What can VC read from his account here?"],[adult(id,vy),CRISIS_TEXT+" "+text],[adult(id,vy),text+" and my friend's?"]] as const) {
      const token=await studentToken(claims), thread=await newThread(w,token,id);
      const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
      assert.doesNotMatch(res.body, details);
    }
    const token=await studentToken(adult(id,vy)), thread=await newThread(w,token,id);
    const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text}});
    assert.equal(res.status,200);
    assert.doesNotMatch(res.body,/expanded profile|Private|shortlist|111111/i);
    assert.match(res.json.message,/not available|unavailable|couldn.t verify/i);
  } finally { w.cleanup(); }
});

test("T-055.11 a guest has no account diagnostic even on the test portal", async () => {
  const origin = "https://dev-new.vidysea.com";
  const w = anonWorld({deps: {partners: {
    authenticate: async () => ({partnerId: vy, name: "Synthetic", allowedOrigins: [origin]}),
    noteTurn: () => {},
  }}});
  try {
    const response = await ask(w,text,{headers: {"x-vc-key":"vck_pub_synthetic",origin}});
    assert.equal(response.status,200);
    assert.doesNotMatch(response.body,details);
  } finally { w.cleanup(); }
});

test("T-055.11 the configured safety screen can replace the reply before release", async () => {
  const screen = new MockProvider({responses: {"concern-classifier": {severity:"high",likelyBenign:false,rationale:"synthetic"}}});
  const w = chatWorld({deps: {
    graph: {safetyScreen: {provider: screen}},
    memoryPolicyForTenant: async () => ({...DEFAULT_MEMORY_POLICY}),
  }});
  try {
    const token=await studentToken(adult(id,vy)), thread=await newThread(w,token,id);
    const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text}});
    assert.equal(res.json.state,"escalated");
    assert.doesNotMatch(res.body,details);
    assert.equal(screen.calls.length,1);
    assert.equal(w.provider.calls.length,0);
  } finally { w.cleanup(); }
});

test("T-055.11 local confirmed preferences are live only, including on an unlinked portal",async t=>{
  const {proposeProfileFact,decideProfileFact}=await import("@vc/db");
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY})}});
  t.after(w.cleanup);
  const token=await studentToken(adult(id,vy)), threadId=await newThread(w,token,id);
  const db=w.deps.dbForTenant(vy), now=new Date(w.clock.ms-1000);
  for (const [key,value,question] of [
    ["career_goal","Architect","What is my current career goal?"],
    ["hobby","Cycling","What is my favourite hobby?"],
    ["target_country","Japan","What is my saved target country?"],
  ] as const) {
    const fact=await proposeProfileFact(db,{studentId:id,key,value,threadId,quote:"Synthetic",sourceLang:"en"},{now});
    assert.ok(fact);
    await decideProfileFact(db,{studentId:id,factId:fact.factId,action:"confirm",candidateId:fact.pendingChange!.candidateId,
      expectedVersion:fact.pendingChange!.version,value},{now});
    const read=()=>call(w,"POST",turnsPath(id,threadId),{token,body:{text:question,clientTurnId:key}});
    const live=await read();
    assert.equal(live.status,200);
    assert.match(live.json.message,new RegExp(value));
    assert.equal(live.json.liveRecord,"preference");
    assert.doesNotMatch((await read()).body,new RegExp(value));
    assert.doesNotMatch((await call(w,"GET",threadsPath(id)+"/"+threadId,{token})).body,new RegExp(value));
  }
});
