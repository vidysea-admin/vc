import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { COLLECTION_NAMES } from "@vc/db";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { createPartnerProfileReader, DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, CRISIS_TEXT, everythingStored, GERMANY_QUESTION, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const vy="vidysea-dev", pl="pathlynks-preprod", id="syn-delivery-secret";
const text="Show my shortlisted programmes.";
const delivery=(logs:unknown[])=>logs.filter((l:any)=>l.event==="chat_profile_delivery") as any[];

test("T-055.9 only a fresh dev owner turn with the exact data-page fallback requests the visible shortlist", async () => {
  const w=chatWorld();
  try {
    const token=await studentToken(adult(id,vy)), thread=await newThread(w,token,id);
    const ask=()=>call(w,"POST",turnsPath(id,thread),{token,body:{text,clientTurnId:"fresh"}});
    const fresh=await ask();
    assert.equal(fresh.status,200,fresh.body);
    assert.equal(fresh.json.shortlistCheck,"visible",fresh.body);
    assert.equal(fresh.json.liveRecord,undefined);
    assert.equal(fresh.json.sources[0].url,"https://dev-new.vidysea.com/student/journey-details?section=shortlisted");
    await settle();
    assert.doesNotMatch(everythingStored(w.fakeDb),/shortlistCheck|chat_profile_delivery/);
    const turns=w.fakeDb.collection<{_id:string;role:string;response?:Record<string,unknown>}>(COLLECTION_NAMES.chat_turns);
    const row=turns.all().find(t=>t.role==="assistant");
    assert.ok(row?.response);
    await turns.updateOne({_id:row._id},{$set:{response:{...row.response,shortlistCheck:"visible",liveRecord:"shortlist"}}});
    assert.doesNotMatch((await ask()).body,/shortlistCheck|liveRecord/);
    assert.doesNotMatch((await call(w,"GET",threadsPath(id)+"/"+thread,{token})).body,/shortlistCheck/);
    const events=delivery(w.logs);
    assert.equal(events.length,1);
    assert.equal(events[0].reader,"missing");
    assert.equal(events[0].site,vy);
    assert.equal(events[0].tool,"vidysea_shortlisted_programmes");
    assert.doesNotMatch(JSON.stringify(events),/syn-delivery|shortlistCheck|Show my|studentId|threadId|turnId|clientTurnId/);
  } finally {w.cleanup();}
});

test("T-055.9 a native list, an authoritative empty list, open and other-person asks have no fallback control",async()=>{
  for (const rows of [[],[{programme_name:"Synthetic Programme",university_name:"Synthetic University"}]]) {
    const w=chatWorld({deps:{platformForTenant:()=>({vidysea:{getShortlistedProgrammes:async()=>({ok:true,rows})} as never})}});
    try {
      const token=await studentToken(adult(id,vy)), thread=await newThread(w,token,id);
      for(const question of [text,"Open my shortlist.","Show my friend's shortlisted programmes."]) {
        const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
        assert.equal(res.status,200,res.body);
        assert.doesNotMatch(res.body,/shortlistCheck/);
        assert.equal(res.json.liveRecord,rows.length && question===text?"shortlist":undefined);
      }
    } finally {w.cleanup();}
  }
});

test("T-055.9 delivery log uses verified shape and field presence only, including cached expanded profiles with empty lists", async () => {
  const uuid="11111111-1111-4111-8111-111111111111", subject="preprod."+uuid;
  const privateKeyPem=generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({type:"pkcs8",format:"pem"}).toString();
  const basic={studentId:uuid,name:"PRIVATE-NAME",grade:"PRIVATE-GRADE",verifiedAdult:true};
  const wide={...basic,careerMatches:[],savedCareers:[],compareList:[],assessments:null,chosenSubjects:[],truncated:[]};
  const progress={completedTitles:[],learningStyle:null,nextStep:"Read Sample Chapter",extracurriculars:[]};
  // Null counts beside an accepted progress block mean none started, so a status ("0 assessments completed") arrives; null alone says nothing.
  for(const [shape,body,assessment] of [["basic",basic,false],["expanded",wide,false],["expanded",{...wide,assessments:{completed:3,total:4}},true],["progress",{...wide,progress},true]] as const) {
    let reads=0;
    const reader=createPartnerProfileReader({tenantId:pl,url:"https://test.example/students",audience:"pathlynks-preprod-profile",privateKeyPem,source:"pathlynks",fetch:async()=>{reads++;return new Response(JSON.stringify(body));}});
    const w=chatWorld({deps:{
      memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
      profile:{facts:(who,notice)=>reader.facts(who.studentId,notice)},
    }});
    try {
      const token=await studentToken(adult(subject,pl)), thread=await newThread(w,token,subject);
      const res=await call(w,"POST",turnsPath(subject,thread),{token,body:{text:"Which assessments have I completed?"}});
      assert.equal(res.status,200,res.body);
      const [event]=delivery(w.logs);
      assert.ok(event);
      assert.equal(reads,1);
      assert.equal(event.reader,"signed");
      assert.equal(event.shape,shape);
      assert.equal(event.cached,true);
      assert.equal(event.context,"ready");
      assert.equal(event.arrived.assessment,assessment);
      assert.equal(event.kept.assessment,event.arrived.assessment);
      assert.equal(event.kept.next,shape==="progress");
      assert.equal(event.tool,"pathlynks_assessment");
      assert.equal(event.identity,"student");
      assert.equal(event.pairing,"off");
      assert.doesNotMatch(JSON.stringify(event),/PRIVATE|111111|test.example|preprod\.|Which assessments|3 assessments|studentId|threadId|turnId|grade|name|secret/);
    } finally {w.cleanup();}
  }
});

test("T-055.9 an attested pair and policy cap expose only the presence of dropped records",async()=>{
  const subject="preprod.11111111-1111-4111-8111-111111111111", other="preprod.22222222-2222-4222-8222-222222222222";
  const persons=devPairingFromEnv({
    VC_TEST_PAIRING_CONFIRMED_SAME_PERSON:"1",VC_TEST_VIDYSEA_DEV_SUBJECT:subject,VC_TEST_PATHLYNKS_PREPROD_SUBJECT:other,
  },new Map([[pl,{tenantId:pl,facts:async()=>[{source:"pathlynks",key:"assessment_status",value:"3 assessments completed"}]}]]));
  const w=chatWorld({deps:{persons,
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY,maxFacts:1}),
    profile:{facts:async()=>[
      {source:"vidysea",key:"shortlist",value:"Synthetic Programme (at: Sample University)"},
      {source:"vidysea",key:"journey_plans",value:"Synthetic Plan"},
    ]},
  }});
  try {
    const token=await studentToken(adult(subject,vy)), thread=await newThread(w,token,subject);
    const res=await call(w,"POST",turnsPath(subject,thread),{token,body:{text}});
    assert.equal(res.status,200,res.body);
    assert.doesNotMatch(res.body,/shortlistCheck/);
    const [event]=delivery(w.logs);
    assert.equal(event.pairing,"linked");
    assert.equal(event.arrived.shortlist,true);
    assert.equal(event.arrived.journey,true);
    assert.equal(event.arrived.linkedAssessment,true);
    assert.equal(event.kept.shortlist,true);
    assert.equal(event.kept.journey,false);
    assert.equal(event.kept.linkedAssessment,false);
    assert.doesNotMatch(JSON.stringify(event),/preprod\.|Synthetic Programme|Sample University|Synthetic Plan|3 assessments|111111|222222/);
  } finally {w.cleanup();}
});

for(const [kind,site,question] of [
  ["shortlist",vy,"Which university have I shortlisted?"],
  ["shortlist",vy,"Compare my shortlist."],
  ["activity",pl,"What is my next activity?"],
  ["activity",pl,"What is the next step on my weekly plan?"],
  ["linked",pl,"Which universities have I shortlisted on Vidysea?"],
] as const) test("T-055.9 live reply preserves the question only and never sends the record into KB or extraction: "+question,async()=>{
  const subject="preprod.11111111-1111-4111-8111-111111111111", other="preprod.22222222-2222-4222-8222-222222222222";
  const privateRow={source:"vidysea" as const,key:"shortlist",value:"Botany (at: Cedarpoint University)"};
  const privateStep={source:"pathlynks" as const,key:"quest_next_step",value:"Study Cedarpoint Chapter"};
  const privateText=/Cedarpoint|Botany/;
  const extracted:unknown[]=[];
  let available=true;
  const persons=kind==="linked"?devPairingFromEnv({
    VC_TEST_PAIRING_CONFIRMED_SAME_PERSON:"1",VC_TEST_VIDYSEA_DEV_SUBJECT:other,VC_TEST_PATHLYNKS_PREPROD_SUBJECT:subject,
  },new Map([[vy,{tenantId:vy,facts:async()=>[privateRow]}]])):undefined;
  const w=chatWorld({deps:{
    persons,memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async()=>!available||kind==="linked"?[]:[kind==="activity"?privateStep:privateRow]},
    extractFacts:async turn=>{extracted.push(turn);return [];},
  }});
  try {
    const token=await studentToken(adult(subject,site)), thread=await newThread(w,token,subject);
    const post=(q:string,clientTurnId:string)=>call(w,"POST",turnsPath(subject,thread),{token,body:{text:q,clientTurnId}});
    const fresh=await post(question,"record");
    assert.equal(fresh.status,200,fresh.body);
    assert.match(fresh.json.message,privateText);
    assert.equal(fresh.json.liveRecord,kind,fresh.body);
    assert.doesNotMatch(fresh.body,/shortlistCheck|activityCheck|hostAction|livePortalResult/);
    await settle();
    assert.deepEqual(extracted,[]);
    assert.doesNotMatch(everythingStored(w.fakeDb),/Cedarpoint|Botany|liveRecord|livePortalResult|vc_switch/);
    assert.doesNotMatch(JSON.stringify([w.logs,w.kb.calls,w.provider.calls]),privateText);
    const replay=await post(question,"record");
    assert.equal(replay.status,200,replay.body);
    assert.doesNotMatch(replay.body,/Cedarpoint|Botany|liveRecord|livePortalResult|vc_switch|hostAction/);
    const history=await call(w,"GET",threadsPath(subject)+"/"+thread,{token});
    assert.equal(history.status,200,history.body);
    assert.equal(history.json.turns[0].text,question);
    assert.equal(history.json.turns[1].text,replay.json.message);
    assert.match(replay.json.message,/checked live/);
    assert.doesNotMatch(history.body,privateText);
    if(kind!=="linked"){
      available=false;
      const follow=await post(GERMANY_QUESTION,"follow");
      assert.equal(follow.status,200,follow.body);
      assert.doesNotMatch(JSON.stringify([w.provider.calls,w.kb.calls,w.logs,follow.body]),privateText);
    }
  } finally {w.cleanup();}
});

test("T-055.9 an unpaired label in a site profile cannot authorize another portal's read",async()=>{
  const w=chatWorld({deps:{
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async()=>[{source:"vidysea",key:"Vidysea shortlisted programmes",value:"Unverified University"}]},
  }});
  try {
    const token=await studentToken(adult(id,pl)), thread=await newThread(w,token,id);
    const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text:"Which universities have I shortlisted on Vidysea?"}});
    assert.doesNotMatch(res.body,/Unverified University|liveRecord/);
    assert.doesNotMatch(everythingStored(w.fakeDb),/Unverified University/);
  } finally {w.cleanup();}
});

const assessmentQuestion="Which assessments have I completed, and how should I use my learning style to study biology?";
const titles={key:"assessment_status",source:"pathlynks" as const,value:"2 assessments completed; Learning Style; Cedarpoint Aptitude"};
const style={key:"assessment_learning_style",source:"pathlynks" as const,value:"Visual"};
const privateAssessment=/Cedarpoint|Visual|plant cell|2 assessments completed|recorded assessment submissions|activityCheck|livePortalResult/;
for (const [label,facts,partial] of [
  ["signed titles and learning style",[titles,style],undefined],
  ["signed titles awaiting style",[titles],{names:false,learning:true,biology:true}],
  ["signed count awaiting titles",[{...titles,value:"2 assessments completed"}],{names:true,learning:true,biology:true}],
  ["signed learning style awaiting titles",[style],{names:true,learning:false,biology:false}],
] as const) test("T-055.10 owner-only assessment data is live, including partial reads: "+label,async()=>{
  const extracted:unknown[]=[];
  const w=chatWorld({deps:{
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async()=>facts},
    extractFacts:async turn=>{extracted.push(turn);return [];},
  }});
  try{
    const token=await studentToken(adult(id,pl)), thread=await newThread(w,token,id);
    const post=(q:string,clientTurnId:string)=>call(w,"POST",turnsPath(id,thread),{token,body:{text:q,clientTurnId}});
    const fresh=await post(assessmentQuestion,"assessment");
    assert.equal(fresh.status,200,fresh.body);
    assert.match(fresh.json.message,privateAssessment);
    assert.equal(fresh.json.liveRecord,"assessment");
    assert.deepEqual(fresh.json.assessmentCheck,partial);
    assert.equal(fresh.json.hostAction,undefined);
    await settle();
    assert.deepEqual(extracted,[]);
    assert.doesNotMatch(everythingStored(w.fakeDb),privateAssessment);
    const replay=await post(assessmentQuestion,"assessment");
    assert.equal(replay.status,200,replay.body);
    assert.match(replay.json.message,/checked live/);
    assert.doesNotMatch(replay.body,/liveRecord|assessmentCheck|hostAction/);
    assert.doesNotMatch(replay.body,privateAssessment);
    const history=await call(w,"GET",threadsPath(id)+"/"+thread,{token});
    assert.equal(history.json.turns[0].text,assessmentQuestion);
    assert.equal(history.json.turns[1].text,replay.json.message);
    assert.doesNotMatch(history.body,privateAssessment);
    const follow=await post(GERMANY_QUESTION,"unrelated");
    assert.equal(follow.status,200,follow.body);
    assert.doesNotMatch(JSON.stringify([w.provider.calls,w.kb.calls,w.logs,follow.body]),privateAssessment);
  }finally{w.cleanup();}
});

test("T-055.10 verified native assessment rows and combined reports are transient, missing records still prompt a live check",async()=>{
  for(const [question,present] of [["Which assessments have I completed?",true],["Show me my combined report.",true],[assessmentQuestion,false]] as const) {
    const w=chatWorld({deps:{
      platformForTenant:()=>({pathlynks:{
        getAssessmentStatus:async()=>({status:"ok",data:present?{completed:2,inProgress:1,totalResponses:3,reportsAvailable:2}:null}),
        getCombinedReportSummary:async()=>({status:"ok",data:present?{summary:"Cedarpoint report"}:null}),
      } as never}),
      memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    }});
    try{
      const token=await studentToken(adult(id,pl)), thread=await newThread(w,token,id);
      const fresh=await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
      assert.equal(fresh.status,200,fresh.body);
      if(present) {
        assert.match(fresh.json.message,privateAssessment);
        assert.equal(fresh.json.liveRecord,"assessment");
      }else{
        assert.equal(fresh.json.liveRecord,undefined);
        assert.deepEqual(fresh.json.assessmentCheck,{names:true,learning:true,biology:true});
      }
      assert.doesNotMatch(everythingStored(w.fakeDb),privateAssessment);
    }finally{w.cleanup();}
  }
});

test("T-055.9 a dev proxy without a valid test subject cannot publish a positive native result",async()=>{
  const w=chatWorld({deps:{
    partners:{authenticate:async()=>({partnerId:vy,name:"Synthetic",allowedOrigins:[]})},
    platformForTenant:()=>({vidysea:{getShortlistedProgrammes:async()=>({ok:true,rows:[{university_name:"Cedarpoint University"}]})} as never}),
  }});
  try {
    const headers={"x-vc-student-id":id,"x-vc-student-age":"20","x-vc-guardian-consent":"true"};
    const post=(path:string,body:object)=>call(w,"POST",path,{token:"vck_synthetic",headers,body});
    const thread=await post(threadsPath(id),{});
    assert.equal(thread.status,201,thread.body);
    const res=await post(turnsPath(id,thread.json.threadId),{text});
    assert.doesNotMatch(res.body,/Cedarpoint|liveRecord|shortlistCheck/);
    assert.doesNotMatch(everythingStored(w.fakeDb),/Cedarpoint/);
    assert.deepEqual(delivery(w.logs),[]);
  } finally {w.cleanup();}
});

test("T-055.9 memory-disabled and failed reads stay distinguishable with no arbitrary metadata in logs",async()=>{
  for(const broken of [true,false]) {
    const w=chatWorld({deps:{
      memoryPolicyForTenant:async()=>({...NO_MEMORY_POLICY}),
      profile:{facts:async(_who,notice)=>{
        notice?.("signed","secret-shape" as never,"secret-cache" as never);
        if(broken)throw new Error("secret-source");
        return [{key:"secret-key",value:"secret-value",source:"vidysea"}];
      }},
    }});
    try {
      const token=await studentToken(adult(id,vy)), thread=await newThread(w,token,id);
      const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text}});
      assert.equal(res.status,broken?503:200,res.body);
      const [event]=delivery(w.logs);
      assert.equal(event?.context,broken?"unavailable":"disabled");
      assert.equal(event.arrived,undefined);
      assert.equal(event.kept,undefined);
      assert.doesNotMatch(JSON.stringify(w.logs),/secret|Show my|turnId|threadId|studentId/);
    } finally {w.cleanup();}
  }
});

test("T-055.9 no delivery metadata or shortlist check on production, unconsented or safety-sensitive turns",async()=>{
  const w=chatWorld();
  try{
    for (const [claims,question] of [[adult(id,"vidysea"),text],[adult(id,"pathlynks"),text],[minor(id,vy),text],[adult(id,vy),CRISIS_TEXT],[adult(id,vy),"I am stressed. "+text]] as const) {
      const token=await studentToken(claims), thread=await newThread(w,token,id);
      const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
      assert.equal(res.status,200,res.body);
      assert.doesNotMatch(res.body,/shortlistCheck/);
    }
    assert.deepEqual(delivery(w.logs),[]);
  } finally {w.cleanup();}
});
