import assert from "node:assert/strict";
import { test } from "node:test";
import { runStudentTurn, type PathlynksPort } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = {role:"student" as const, tenantId:"pathlynks-preprod", studentId:"syn-owner"};
const unavailable = async()=>({status:"unavailable" as const});
const signed = {source:"pathlynks" as const,key:"career_matches",value:"Old Area (fit: 88)"};
async function ask(getCategoryFits:NonNullable<PathlynksPort["getCategoryFits"]>, value=signed.value, text="Show my top 3 career categories with my fit scores") {
  const provider=studentProvider();
  const out=await runStudentTurn({
    kb:fakeKb(),provider,skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,
    pathlynks:{getCategoryFits,getStudentProfile:unavailable,getSavedCareers:unavailable,getCompareList:unavailable,getAssessmentStatus:unavailable},
  }, {mode:"authenticated",auth,threadId:"t",turnId:"r",text,
    memory:{revision:"r",messages:[],facts:[{...signed,value}]}});
  assert.equal(provider.calls.some(c=>/kb-|student-explore/.test(c.skillName)),false);
  return out;
}

test("T-055.11 native fits retain exact numeric precision and ties in source order", async()=>{
  const out=await ask(async()=>({status:"ok",data:[
    {category:"Technology",fitScore:"89.25"}, {category:"Architecture",fitScore:89.25}, {category:"Commerce",fitScore:"0"},
  ]}));
  assert.match(out.response.message ?? "",/1\. Technology \(fit score 89\.25\)\n2\. Architecture \(fit score 89\.25\)\n3\. Commerce \(fit score 0\)/);
  assert.doesNotMatch(out.response.message ?? "",/%|Old Area/);
  assert.equal(out.liveCareerRanking,true);
});

test("T-055.11 only a contiguous, distinct owner prefix can be ranked",async()=>{
  const out=await ask(async()=>({status:"ok",data:[
    {category:"Technology",fitScore:92},{category:"technology",fitScore:91},{category:"Accounting",fitScore:74},
  ]}));
  assert.match(out.response.message ?? "",/1 of the 3/);
  assert.doesNotMatch(out.response.message ?? "",/Accounting|Old Area|91/);
  const bad=await ask(unavailable,"Healthcare (fit: 82); +3 more; Phantom (fit: 95)");
  assert.doesNotMatch(bad.response.message ?? "",/Phantom/);
  const empty=await ask(async()=>({status:"ok",data:[]}));
  assert.match(empty.response.message ?? "",/returned no career/);
  assert.equal(empty.response.matchCheck,undefined);
});
test("23 Dec: a greeting, a thank-you or 'their' does not change the live ranking; the next questions are about the results",async()=>{
  const rows=async()=>({status:"ok" as const,data:[{category:"Technology",fitScore:92},{category:"Architecture",fitScore:74}]});
  for (const text of ["What are my top 2 career categories and their fit scores?","Hi, what are my top 2 career categories and their fit scores? Thank you"]) {
    const out=await ask(rows,signed.value,text);
    assert.match(out.response.message ?? "",/1\. Technology \(fit score 92\)\n2\. Architecture \(fit score 74\)/,text);
    assert.equal(out.liveCareerRanking,true);
    const ui=JSON.stringify(out.response.ui);
    assert.match(ui,/Why does my first match fit me\?/);
    assert.doesNotMatch(ui,/study abroad|scholarship/i);
  }
});
