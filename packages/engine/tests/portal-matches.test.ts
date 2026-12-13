import { test } from "node:test";
import assert from "node:assert/strict";
import { portalPlan } from "../src/tools/portal-index.js";
import { runStudentTurn, type PathlynksPort } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const tenant = "pathlynks-preprod";
const auth = {role:"student" as const, tenantId:tenant, studentId:"syn-owner"};
const simple = "What are my top 10 career categories?";
const full = "What are my top 10 career categories based on my PathLynks assessment results? List them in order with my fit scores.";
const people = "Who are my top three matches in People Like Me on PathLynks, and why do they match me? Use the traits from my results.";
const unavailable = async () => ({status:"unavailable" as const});
type Fact = { key:string; source:"pathlynks" | "student-confirmed" | "vidysea"; value:string };
async function ask(text:string, facts:Fact[] = [], getCategoryFits?:PathlynksPort["getCategoryFits"]) {
  const provider = studentProvider();
  const port = getCategoryFits && {getCategoryFits, getStudentProfile:unavailable, getSavedCareers:unavailable, getCompareList:unavailable, getAssessmentStatus:unavailable};
  const result = await runStudentTurn({
    kb:fakeKb(), provider, skillsDir:SKILLS_DIR, speakers:SPEAKERS, now:()=>NOW,
    hasPriorFlag:NO_PRIOR_FLAG, ...(port ? {pathlynks:port} : {}), pathlynksTimeoutMs:100,
  }, {mode:"authenticated", auth, threadId:"t", turnId:"r", text, memory:{revision:"r", messages:[], facts}});
  assert.equal(provider.calls.some(c=>/kb-|student-explore/.test(c.skillName)), false, text);
  return result;
}
const signed: Fact = {key:"career_matches", source:"pathlynks", value:"Healthcare (fit: 82, careers: Doctor, Nurse); Design (fit: 64)"};

test("T-055.8 missing results only prompt a scoped live check, without guessing", async()=>{
  for (const text of [simple, full, "Show my top ten career categories", "What are my top 10 career categories and their fit scores?", "Meri top 10 career categories kya hain?"]) {
    assert.deepEqual(portalPlan(tenant,text), {kind:"read", tool:"pathlynks_career_fit"}, text);
    const result = await ask(text, [{...signed,source:"student-confirmed"}], unavailable);
    assert.equal(result.selectedTool,"pathlynks_career_fit");
    assert.equal(result.response.matchCheck,"categories");
    assert.equal(result.response.message?.split("\n")[0],"I can’t verify a ranked list of your career categories yet.");
    assert.match(result.response.message ?? "",/career-quest\/know-yourself/);
    assert.doesNotMatch(result.response.message ?? "",/Healthcare|Design/);
  }
});
test("T-055.8 People Like Me requires its own evidence, never the career list",async()=>{
  for (const text of [people, "Who are my top People Like Me matches and why?", "Show my People Like Me matches", "Who are my top 3 People Like Me matches?", "Who are my top three matches on People Like Me and why?", "Mere People Like Me matches kaun hain?"]) {
    let reads=0;
    const result = await ask(text,[signed],async()=>{reads++;return unavailable();});
    assert.equal(reads,0);
    assert.equal(result.selectedTool,"pathlynks_career_fit");
    assert.equal(result.response.matchCheck,"people");
    assert.equal(result.response.message?.split("\n")[0],"I can’t verify your People Like Me matches yet.");
    assert.match(result.response.message ?? "",/career-quest\/know-yourself/);
    assert.doesNotMatch(result.response.message ?? "",/Healthcare|Design/);
  }
});
test("T-055.8 ranked categories use owner data, limit to the requested count and disclose partial lists",async()=>{
  const calls:string[]=[];
  const reader: NonNullable<PathlynksPort["getCategoryFits"]> = async id=>{
    calls.push(id);
    return {status:"ok",data:Array.from({length:12},(_,i)=>({category:"Area "+(i+1),fitScore:95-i,internal:"omit"}))};
  };
  const {response}=await ask(full,[signed],reader);
  assert.deepEqual(calls,[auth.studentId]);
  assert.equal(response.matchCheck,undefined);
  assert.match(response.message ?? "",/10\. Area 10.*86/);
  assert.doesNotMatch(response.message ?? "",/Area 11|omit|Healthcare/);
  const shorter=await ask("List my top 3 career categories",[],reader);
  assert.match(shorter.response.message ?? "",/3\. Area 3/);
  assert.doesNotMatch(shorter.response.message ?? "",/Area 4/);
  const partial=await ask(simple,[signed],unavailable);
  assert.equal(partial.response.matchCheck,undefined);
  assert.match(partial.response.message ?? "",/2 of the 10/);
  assert.match(partial.response.message ?? "",/Healthcare.*82[\s\S]*Design.*64/);
  const empty=await ask(simple,[signed],async()=>({status:"ok",data:[]}));
  assert.doesNotMatch(empty.response.message ?? "",/Healthcare|Design/);
  assert.equal(empty.response.matchCheck,undefined);
});
test("T-055.8 named students, extra beneficiaries and unrelated tenants never get a live check",async()=>{
  for (const text of ["Show Riya's top 10 career categories", "Show my friend's People Like Me matches", "What are my top 10 career categories for stu-42?", "Who are my People Like Me matches and their results for Riya?"]) {
    let reads=0;
    const out=await ask(text,[signed],async()=>{reads++;return unavailable();});
    assert.equal(reads,0);
    assert.equal(out.response.matchCheck,undefined);
    assert.equal(out.selectedTool,undefined);
    assert.match(out.response.message ?? "",/another student/);
  }
  for (const site of ["vidysea-dev","pathlynks","unknown"]) {
    assert.notDeepEqual(portalPlan(site,simple),{kind:"read",tool:"pathlynks_career_fit"});
    assert.notDeepEqual(portalPlan(site,people),{kind:"read",tool:"pathlynks_career_fit"});
  }
  assert.equal(portalPlan(tenant,"What does People Like Me mean?"),undefined);
  assert.notEqual(portalPlan(tenant,"What are the best career categories for biology?")?.kind,"refuse");
});
