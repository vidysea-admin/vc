/**
 * 29 Dec (w6-next): "What should I do next?" through the API from a signed Vidysea profile body. No database port exists on the live sites, so the
 * reply must come from the signed facts alone, and no record value or plan text may land in the saved turn (receipt rule).
 */
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {test} from "node:test";
import {createPartnerProfileReader,DEFAULT_MEMORY_POLICY} from "../src/partners.js";
import {adult,call,chatWorld,everythingStored,newThread,studentToken,turnsPath} from "./chat-fixtures.js";

const site="vidysea-dev", uuid="33333333-3333-4333-8333-333333333333", owner="preprod."+uuid;
const key=generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({type:"pkcs8",format:"pem"}).toString();
const base={studentId:uuid,name:"",profile:{},academicHistory:[],testScores:[],workExperience:[],
  shortlist:[],journeyMaps:[],applications:[],visaApplications:[],milestones:[],favourites:[],savedScholarships:[],
  aiProfileAssessment:null,furtherProfileAssessment:null,pathlynksSnapshot:null,truncated:[] as string[]};
const reader=(body:object)=>createPartnerProfileReader({tenantId:site,url:"https://test.invalid/students",source:"vidysea",shape:"vidysea",
  privateKeyPem:key,audience:"vidysea-dev-profile",cacheMs:0,fetch:async()=>new Response(JSON.stringify(body))});
const ask=async(body:object,text:string)=>{
  const r=reader(body);
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>r.facts(who.studentId,n)}}});
  try{
    const token=await studentToken(adult(owner,site)),th=await newThread(w,token,owner);
    const res=await call(w,"POST",turnsPath(owner,th),{token,body:{text,clientTurnId:"n-1"}});
    return {res,stored:everythingStored(w.fakeDb)};
  }finally{w.cleanup();}
};

test("w6-next: a signed profile with a shortlist and no journey map gives the journey-map step, with no record value and nothing stored",async()=>{
  const body={...base,shortlist:[{programme_name:"Synthetic Programme",university_name:"Synthetic College"}]};
  for(const text of ["What should I do next?","what next"]){
    const {res,stored}=await ask(body,text);
    assert.equal(res.status,200,res.body);
    assert.match(res.json.message,/journey map/i,res.json.message);
    assert.doesNotMatch(res.json.message,/general knowledge|Synthetic/i);
    assert.doesNotMatch(stored,/Make a journey map|Synthetic Programme/);
  }
});

test("w6-next: a list the site cut is never read as none: the reply says it could not read",async()=>{
  const body={...base,shortlist:[{programme_name:"Synthetic Programme",university_name:"Synthetic College"}],truncated:["applications"]};
  const {res}=await ask(body,"What should I do next?");
  assert.equal(res.status,200,res.body);
  assert.match(res.json.message,/could not read[^\n]*application/i,res.json.message);
  assert.doesNotMatch(res.json.message,/Start an application/i);
});

test("w6-next: an application with a near deadline gives the application step, with no record value stored",async()=>{
  const body={...base,shortlist:[{programme_name:"Synthetic Programme",university_name:"Synthetic College"}],
    applications:[{program_name:"Synthetic Programme",university_name:"Synthetic College",application_status:"application_started",application_deadline:"2026-11-08"}]};
  const {res,stored}=await ask(body,"What should I do next?");
  assert.equal(res.status,200,res.body);
  assert.match(res.json.message.split("\n").find((l:string)=>/^1\./.test(l))??"",/applications.*deadline is near/i,res.json.message);
  assert.doesNotMatch(stored,/Synthetic Programme|Synthetic College/);
});

test("w6-next: lists the site proved empty send the student to the University Explorer",async()=>{
  const {res}=await ask({...base},"What should I do next?");
  assert.equal(res.status,200,res.body);
  assert.match(res.json.message,/University Explorer/i,res.json.message);
});

// PathLynks: the same turn from a signed PathLynks body (no port). One step, a reason; no match name, grade or subject is saved.
const plSite="pathlynks-preprod", plOwner="preprod."+uuid;
const plReader=(body:object)=>createPartnerProfileReader({tenantId:plSite,url:"https://test.invalid/students",source:"pathlynks",
  privateKeyPem:key,audience:"pathlynks-preprod-profile",cacheMs:0,fetch:async()=>new Response(JSON.stringify(body))});
test("w6-next: a signed PathLynks body gives one personal next step, and no match name, grade or subject is stored",async()=>{
  const body={studentId:uuid,name:"",grade:"10",verifiedAdult:false,
    careerMatches:[{category:"Zoology Studies",fit:82,careers:["Wildlife Warden"]}],savedCareers:[],compareList:[],
    assessments:{completed:5,total:5},chosenSubjects:["Astrophysics"],truncated:[]};
  const r=plReader(body);
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>r.facts(who.studentId,n)}}});
  try{
    const token=await studentToken(adult(plOwner,plSite)),th=await newThread(w,token,plOwner);
    const res=await call(w,"POST",turnsPath(plOwner,th),{token,body:{text:"What should I do next?",clientTurnId:"p-1"}});
    assert.equal(res.status,200,res.body);
    assert.match(res.json.message,/Zoology/i,res.json.message);
    const stored=everythingStored(w.fakeDb);
    assert.doesNotMatch(stored,/Zoology|Wildlife Warden|Astrophysics|Class 10/);
  }finally{w.cleanup();}
});

// 29 Dec (live check of 5631e2cf): two record replies were made by the engine and refused by this API, so the widget said "couldn't verify this chat".
const askPl=async(body:object,text:string)=>{
  const r=plReader(body);
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),profile:{facts:(who,n)=>r.facts(who.studentId,n)}}});
  try{
    const token=await studentToken(adult(plOwner,plSite)),th=await newThread(w,token,plOwner);
    const res=await call(w,"POST",turnsPath(plOwner,th),{token,body:{text,clientTurnId:"p-2"}});
    return {res,stored:everythingStored(w.fakeDb)};
  }finally{w.cleanup();}
};
test("29 Dec: 'which assessments are left' on PathLynks reaches the student as a live record, with a button and nothing opened or stored",async()=>{
  const body={studentId:uuid,name:"",grade:"10",verifiedAdult:false,careerMatches:[],savedCareers:[],compareList:[],
    assessments:{completed:2,total:5},chosenSubjects:[],truncated:[]};
  for(const text of ["Which assessments are still left for me?","kaun se assessments baaki hain?"]){
    const {res,stored}=await askPl(body,text);
    assert.equal(res.status,200,text+": "+res.body);
    assert.equal(res.json.liveRecord,"assessment",text);
    assert.equal(res.json.hostAction,undefined,text+": a record reply opens no page by itself");
    assert.match(res.json.message,/2/,res.json.message);
    assert.match(JSON.stringify(res.json.ui??""),/know-yourself|page_assessments/i,text+": button to the Assessments page");
    assert.doesNotMatch(stored,/2 assessments completed|2 of 5|2 (?:are )?done/i,text+": the count is not kept");
  }
});
test("29 Dec: 'what are my test scores' on Vidysea reaches the student as a live record and no score is stored",async()=>{
  const body={...base,testScores:[{test_name:"IELTS",total_score:"7.5",status:"completed",date_taken:"2026-08-11"}]};
  const {res,stored}=await ask(body,"What are my test scores?");
  assert.equal(res.status,200,res.body);
  assert.equal(res.json.liveRecord,"vidysea_list");
  assert.match(res.json.message,/IELTS[^\n]*7\.5/,res.json.message);
  assert.doesNotMatch(stored,/7\.5|2026-08-11/);
});
