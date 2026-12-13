import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { decideProfileFact, proposeProfileFact } from "@vc/db";
import { loadStudentMemoryContext } from "../src/chat.js";
import { createPartnerProfileReader, DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, everythingStored, newThread, settle, studentToken, turnsPath } from "./chat-fixtures.js";

const tenant = "pathlynks-preprod", uuid = "11111111-1111-4111-8111-111111111111", id = "preprod." + uuid;
const privateKeyPem = generateKeyPairSync("ec", { namedCurve:"P-256" }).privateKey.export({type:"pkcs8",format:"pem"}).toString();
const question = "What are my top 10 career categories and their fit scores?";
function reader(careerMatches:unknown[], truncated:string[] = []) {
  const data = {studentId:uuid, name:"Tester", grade:"10", verifiedAdult:true, careerMatches,
    savedCareers:[], compareList:[], assessments:null, chosenSubjects:[], truncated};
  return createPartnerProfileReader({tenantId:tenant, url:"https://example.test/students",
    audience:"pathlynks-preprod-profile", privateKeyPem, source:"pathlynks", fetch:async()=>new Response(JSON.stringify(data))});
}
async function ask(matches:unknown[], truncated:string[] = []) {
  const r = reader(matches,truncated);
  const w = chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:(who,notice)=>r.facts(who.studentId,notice)}}});
  try {
    const token = await studentToken(adult(id,tenant)), thread = await newThread(w,token,id);
    const response = await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
    assert.equal(response.status,200,response.body);
    await settle();
    assert.doesNotMatch(everythingStored(w.fakeDb),/Synthetic Area|Synthetic Career/);
    return response.json;
  } finally {w.cleanup();}
}

test("T-055.11 signed ranks keep all ten names and exact fits ahead of lengthy career examples", async()=>{
  const rows = Array.from({length:10},(_,i)=>({category:"Synthetic Area "+(i+1), fit:92.25-i,
    careers:Array.from({length:5},(_,j)=>"Synthetic Career "+j+" "+"x".repeat(74))}));
  const facts = await reader(rows).facts(id);
  assert.ok(facts.find(f=>f.key==="career_matches")!.value.length<=1000);
  const res = await ask(rows);
  assert.equal(res.matchCheck,undefined);
  const ranked = res.message.split("\n").filter((s:string)=>/^\d+\./.test(s));
  assert.deepEqual(ranked,rows.map((r,i)=>(i+1)+". "+r.category+" (fit score "+r.fit+")"));
});

test("T-055.11 host order, fit bands and missing scores stay distinct even for a cut list",async()=>{
  const res = await ask([
    {category:"Synthetic Area B",fit:"Very high fit",careers:["Synthetic Career"]},
    {category:"Synthetic Area A",fit:"High"},
    {category:"Synthetic Area C",fit:0},
    {category:"Synthetic Area D",fit:null},
  ],["careerMatches"]);
  assert.match(res.message,/4 of the 10/);
  assert.match(res.message,/1\. Synthetic Area B \(fit band: Very high\)\n2\. Synthetic Area A \(fit band: High\)\n3\. Synthetic Area C \(fit score 0\)\n4\. Synthetic Area D \(fit score unavailable\)/);
  assert.doesNotMatch(res.message,/%|Synthetic Career|5\. /);
});

test("T-055.11 invalid or duplicate rows cannot promote another category and text cannot inject a rank",async()=>{
  const first = {category:"Synthetic Area One",fit:92,careers:["Nurse; Fake (fit: 99)"]};
  for (const bad of [null, {category:"  "}, {category:"Bad; Fake"}, {category:"Bad (fit: 99)"}, {...first,category:"synthetic area one"}]) {
    const res = await ask([first,bad,{category:"Synthetic Area Three",fit:87}]);
    assert.match(res.message,/1 of the 10/);
    assert.doesNotMatch(res.message,/Fake|Bad|Three|2\. Synthetic/);
  }
  const untrustedFit = await ask([{category:"Synthetic Area One",fit:"95; Fake (fit: 100)"}]);
  assert.doesNotMatch(untrustedFit.message,/95|Fake/);
  const empty = await ask([]);
  assert.equal(empty.matchCheck,"categories");
  assert.doesNotMatch(empty.message,/returned no career/);
});

test("T-055.11 only live PathLynks matches survive the memory cap, after active progress",async()=>{
  const w = chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY})}});
  try {
    const db = w.deps.dbForTenant(tenant);
    const threadId = await newThread(w,await studentToken(adult(id,tenant)),id);
    const opts = {now:new Date(w.clock.ms)};
    const old = await proposeProfileFact(db,{studentId:id,key:"career_matches",value:"Stale (fit: 100)"},opts);
    assert.ok(old);
    await decideProfileFact(db,{studentId:id,factId:old.factId,action:"confirm"},opts);
    const matches = {key:"career_matches",value:"Healthcare (fit: 88)",source:"pathlynks" as const};
    const context = async(maxFacts:number,liveFacts:typeof matches[]) => (await loadStudentMemoryContext(db,{
      studentId:id,threadId,before:new Date(w.clock.ms+1000).toISOString(),liveFacts,policy:{...DEFAULT_MEMORY_POLICY,maxFacts},
    })).facts;
    const grade = {...matches,key:"grade",value:"10"};
    const progress = {...matches,key:"assessment_status",value:"3 assessments completed"};
    assert.deepEqual(await context(1,[grade,matches]),[matches]);
    assert.deepEqual(await context(1,[grade,matches,progress]),[progress]);
    assert.deepEqual(await context(2,[grade,matches,progress]),[matches,progress]);
    assert.deepEqual(await context(0,[matches]),[]);
    assert.deepEqual(await context(2,[]),[]);
  } finally {w.cleanup();}
});
