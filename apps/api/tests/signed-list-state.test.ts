import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {test} from "node:test";
import {createPartnerProfileReader,DEFAULT_MEMORY_POLICY,NO_MEMORY_POLICY} from "../src/partners.js";
import {adult,call,chatWorld,everythingStored,minor,newThread,studentToken,turnsPath} from "./chat-fixtures.js";

const site="vidysea-dev", uuid="11111111-1111-4111-8111-111111111111", owner="preprod."+uuid;
const key=generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({type:"pkcs8",format:"pem"}).toString();
const empty={studentId:uuid,name:"",profile:{},academicHistory:[],testScores:[],workExperience:[],
  shortlist:[],journeyMaps:[],applications:[],visaApplications:[],milestones:[],favourites:[],savedScholarships:[],
  aiProfileAssessment:null,furtherProfileAssessment:null,pathlynksSnapshot:null,truncated:[]};
function signed(body:object, cacheMs=60000){
  return createPartnerProfileReader({tenantId:site,url:"https://test.invalid/students",source:"vidysea",shape:"vidysea",
    privateKeyPem:key,audience:"vidysea-dev-profile",cacheMs,fetch:async()=>new Response(JSON.stringify(body))});
}
const question="What is the status of my university applications?";
const present={...empty, applications:[{university_name:"Synthetic College",application_status:"Review pending"}]};
const cases=[
  [question,/no applications/i],["Do I have any active applications?",/no applications/i],
  ["show my visa applications",/no visa applications/i],["show my journey maps",/no journey maps/i],
  ["show my favourites",/no favourites/i],["show my saved scholarships",/no saved scholarships/i],
  ["show my shortlisted programmes",/no shortlisted programmes/i],
] as const;

test("T-055.13 signed zero is owner-only, not profile memory, including cache hits, replay and all six lists",async()=>{
  const reader=signed(empty);
  assert.deepEqual(await reader.facts(owner),[]);
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>reader.facts(who.studentId,n)}}});
  try {
    const token=await studentToken(adult(owner,site)), th=await newThread(w,token,owner);
    for (const [i,[text,expected]] of cases.entries()){
      w.clock.ms+=1500;
      const ask=()=>call(w,"POST",turnsPath(owner,th),{token,body:{text,clientTurnId:"empty-"+i}});
      const result=await ask();
      assert.equal(result.status,200,result.body);
      assert.match(result.json.message,expected,text+" "+result.json.message);
      assert.ok(result.json.liveRecord);
      assert.equal(result.json.liveTable,undefined);
      assert.equal(result.json.shortlistCheck,undefined);
      assert.ok(result.json.sources.length);
      const replay=await ask();
      assert.match(replay.json.message,/checked live/);
      assert.doesNotMatch(everythingStored(w.fakeDb),expected);
    }
    assert.doesNotMatch(JSON.stringify(w.logs),/emptyVidysea|vidyseaEmpty|emptyLists/);
  }finally{w.cleanup();}
});

test("T-055.13 never infer zero from incomplete, unreadable, other-owner or preflight-only results",async()=>{
  for (const body of [{...empty,truncated:["applications"]},{...empty,truncated:["applications.someField"]},
    {...empty,applications:[null]},{...empty,applications:[{}]},{...empty,applications:null},
    {...empty,studentId:"22222222-2222-4222-8222-222222222222"},undefined]){
    const reader=signed(body??empty,0);
    let reads=0;
    const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:async(who,n)=>{
      if(!body && ++reads>1)return [];
      return reader.facts(who.studentId,n);
    }}}});
    try{
      const token=await studentToken(adult(owner,site)),th=await newThread(w,token,owner);
      const r=await call(w,"POST",turnsPath(owner,th),{token,body:{text:question}});
      assert.doesNotMatch(r.body,/no applications|no active applications/i);
    }finally{w.cleanup();}
  }
});

test("T-055.13 positive records stay private and a second owner's empty response is independent",async()=>{
  const other=owner.replace("11111111","22222222");
  const reader=createPartnerProfileReader({tenantId:site,url:"https://test.invalid/students",source:"vidysea",shape:"vidysea",
    privateKeyPem:key,audience:"vidysea-dev-profile",fetch:async url=>new Response(JSON.stringify(
      String(url).includes(uuid)?present:{...empty,studentId:other.slice(8)}))});
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>reader.facts(who.studentId,n)}}});
  try{
    for(const id of [owner,other,owner]){
      const token=await studentToken(adult(id,site)), th=await newThread(w,token,id);
      const r=await call(w,"POST",turnsPath(id,th),{token,body:{text:question}});
      assert.equal(r.status,200);
      assert.match(r.json.message,id===owner?/Synthetic College/:/no applications/i);
      assert.doesNotMatch(r.json.message,id===owner?/no applications/i:/Synthetic College/);
      assert.ok(r.json.liveRecord);
      assert.doesNotMatch(everythingStored(w.fakeDb),/Synthetic College|Review pending|no applications/i);
    }
  }finally{w.cleanup();}
});

test("T-055.13 policy, consent and self-only checks precede a zero answer",async()=>{
  for(const mode of ["disabled","noConsent","wrong","request"]){
    const reader=signed(empty);
    const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...mode==="disabled"?NO_MEMORY_POLICY:DEFAULT_MEMORY_POLICY}),
      profile:{facts:(who,n)=>reader.facts(who.studentId,n)}}});
    try{
      const token=await studentToken(mode==="noConsent"?minor(owner,site):adult(owner,site)),th=await newThread(w,token,owner);
      const r=await call(w,"POST",turnsPath(owner,th),{token,body:{
        text:mode==="wrong"?"Show me another student's applications":question,
        ...(mode==="request"?{emptyVidyseaLists:["applications"]}:{})}});
      assert.doesNotMatch(r.body,/no applications/i,mode);
      if(mode==="request")assert.equal(r.status,400);
    }finally{w.cleanup();}
  }
});

test("T-055.13 uncertain cut markers, malformed data and unsafe labels cannot become verified answers",async()=>{
  for(const body of [{...empty,truncated:["applications[0]"]},{...empty,truncated:["*"]},
    {...empty,truncated:["applications "]},{...empty,applications:[{university_name:"https://invalid.test/@marker"}]},
    {...empty,applications:[null,...present.applications]}, {...empty,applications:[...present.applications,{}]}]){
    const reader=signed(body);
    const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>reader.facts(who.studentId,n)}}});
    try {
      const token=await studentToken(adult(owner,site)), th=await newThread(w,token,owner);
      const r=await call(w,"POST",turnsPath(owner,th),{token,body:{text:"Do I have any active applications?"}});
      assert.doesNotMatch(r.body,/no applications|invalid\.test|Synthetic College|Review pending/i);
      assert.equal(r.json.liveRecord,undefined);
    }finally{w.cleanup();}
  }
});

test("T-055.14: a new application replaces the cached zero immediately and a failed read cannot replay it",async()=>{
  let reply:object|undefined=empty;
  let reads=0;
  const reader=createPartnerProfileReader({tenantId:site,url:"https://test.invalid/students",source:"vidysea",shape:"vidysea",
    privateKeyPem:key,audience:"vidysea-dev-profile",fetch:async()=>{
      reads++;
      return reply ? new Response(JSON.stringify(reply)) : new Response(null,{status:503});
    }});
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:(who,n,turn)=>reader.facts(who.studentId,n,turn)}}});
  try {
    const token=await studentToken(adult(owner,site)), th=await newThread(w,token,owner);
    const ask=(id:string)=>call(w,"POST",turnsPath(owner,th),{token,body:{text:question,clientTurnId:id}});
    assert.match((await ask("first")).json.message,/no applications/i);
    const before=reads;
    reply=present;
    w.clock.ms+=1000;
    const saved=await ask("second");
    assert.equal(saved.status,200);
    assert.match(saved.json.message,/Synthetic College/);
    assert.equal(reads,before+1);
    reply=undefined;
    w.clock.ms+=1000;
    const failed=await ask("third");
    assert.equal(failed.status,503);
    assert.equal(failed.json.error,"profile_unavailable");
    assert.doesNotMatch(failed.body,/Synthetic College|no applications/i);
  } finally {w.cleanup();}
});

test("T-055.14: concurrent threads use the same signed snapshot for redaction and their own answer",async()=>{
  for (const failure of [false,true]) {
    let pause=false, reads=0;
    let begin!:()=>void, finish!:()=>void;
    const started=new Promise<void>(resolve=>{begin=resolve;});
    const release=new Promise<void>(resolve=>{finish=resolve;});
    const reader=createPartnerProfileReader({tenantId:site,url:"https://test.invalid/students",source:"vidysea",shape:"vidysea",
      privateKeyPem:key,audience:"vidysea-dev-profile",fetch:async()=>{
        if(!pause) return new Response(JSON.stringify(empty));
        if(++reads===1) {begin();await release;return new Response(JSON.stringify(present));}
        return failure ? new Response(null,{status:503}) : new Response(JSON.stringify(empty));
      }});
    const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
      profile:{facts:(who,n,turn)=>reader.facts(who.studentId,n,turn)}}});
    try {
      const token=await studentToken(adult(owner,site));
      const a=await newThread(w,token,owner), b=await newThread(w,token,owner);
      const ask=(thread:string,id:string)=>call(w,"POST",turnsPath(owner,thread),{token,body:{text:question,clientTurnId:id}});
      pause=true;
      const one=ask(a,"overlap-a");
      await Promise.race([started,one.then(()=>{throw new Error("first turn did not read");})]);
      try {
        const two=await ask(b,"overlap-b");
        assert.equal(two.status,failure?503:200);
        assert.doesNotMatch(two.body,/Synthetic College/);
        if(!failure) assert.match(two.json.message,/no applications/i);
      } finally {finish();}
      const first=await one;
      assert.equal(first.status,200);
      assert.match(first.json.message,/Synthetic College/);
      assert.equal(reads,2);
      assert.doesNotMatch(everythingStored(w.fakeDb),/Synthetic College|Review pending|no applications/i);
    } finally {finish();w.cleanup();}
  }
});
