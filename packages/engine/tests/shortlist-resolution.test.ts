import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer } from "@vc/providers";
import { classifyIntent } from "../src/student/classify.js";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const VY = "vidysea-dev", PL = "pathlynks-preprod";
const SELECT = "vidysea_shortlisted_programmes";
const PAGE = "/student/journey-details?section=shortlisted";
const ask = "Which university have I shortlisted?";
const record = {key:"shortlist",source:"vidysea" as const,value:"BSc Physics (at: Sample University, decision: pending)"};
type Fact = {key:string;source:"student-confirmed"|"pathlynks"|"vidysea";value:string};
type Message = {role:"assistant"|"user";text:string};
const after = (text:string):Message[]=>[{role:"user",text},{role:"assistant",text:"A previous answer mentions Outdated College."}];
type Options = { tenantId?:string; facts?:Fact[]; read?:()=>Promise<unknown>; messages?:Message[]; blocked?:boolean; emptyKb?:boolean; rankable?:boolean };
async function turn(text:string,{tenantId=VY,facts=[],read,messages=[],blocked=false,emptyKb=false,rankable=false}:Options={}) {
  const calls:string[] = [], kb = fakeKb(emptyKb?{search:{status:"ok",hits:[],dropped:0}}:{}),provider=studentProvider();
  const grounding=new MockGroundedAnswerer(async()=>({text:"Unknown",sources:[]}));
  const deps = { kb, provider,...(emptyKb?{grounding}:{}),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,
    hasPriorFlag:NO_PRIOR_FLAG,rankable,blockPortalJourney:blocked,pathlynksTimeoutMs:100,
    ...(read ? {vidysea:{getShortlistedProgrammes: async (id:string)=>{calls.push(id);return read();}}}:{}),
  } as unknown as StudentGraphDeps;
  const {response,selectedTool,livePortalResult} = await runStudentTurn(deps, {mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},
    threadId:"t",turnId:"r",text,memory:{revision:"rev",facts,messages}});
  return {calls,kb,provider,grounding,selectedTool,livePortalResult,ui:response.ui,sources:response.sources,message:response.message ?? ""};
}

test("T-055.9 shortlist comparison stays local even when public search would be empty",async()=>{
  const read=async()=>({ok:true,rows:[{programme_name:"MSc Astronomy",university_name:"Private College"}]});
  for(const input of [{read},{facts:[record]}]) for(const emptyKb of [false,true]){
    const out=await turn("Compare my shortlist",{...input,emptyKb});
    assert.deepEqual(out.kb.calls,[]);
    assert.deepEqual(out.provider.calls,[]);
    assert.deepEqual(out.grounding.calls,[]);
    assert.equal(out.selectedTool,SELECT);
    assert.equal(out.livePortalResult,"shortlist");
    assert.match(out.message,/Private College|Sample University/);
    assert.match(out.message,/one programme/i);
  }
  const pair=await turn("Compare my shortlist",{facts:[{...record,value:record.value+"; BSc Chemistry (at: Sample University)"}]});
  assert.match(pair.message,/2 programmes at the same university/i);
  assert.deepEqual(pair.kb.calls,[]);
});

test("T-055.9 a denied session never reads, returns, or routes existing shortlist evidence",async()=>{
  const read=async()=>({ok:true,rows:[{university_name:"Private College"}]});
  for(const text of [ask,"Compare my shortlist","Show my shortlist","Which university?"]) {
    for(const native of [false,true]){
      const out=await turn(text,{read:native?read:undefined,blocked:true,facts:[record],messages:after(ask)});
      assert.deepEqual(out.calls,[],text);
      assert.deepEqual(out.kb.calls,[],text);
      assert.equal(out.livePortalResult,undefined);
      assert.doesNotMatch(out.message,/Private College|Sample University/);
      assert.equal(out.ui,undefined);
    }
  }
  const denied=await turn("Compare my shortlist",{blocked:true,read,rankable:true});
  assert.notEqual(denied.selectedTool,"rank_options");
  const wrong=await turn("Compare my shortlist",{tenantId:PL,facts:[record]});
  assert.deepEqual(wrong.kb.calls,[]);
  assert.doesNotMatch(wrong.message,/Sample University/);
});

test("T-055.9 only positive portal reads carry internal retention labels",async()=>{
  assert.equal((await turn(ask,{facts:[record]})).livePortalResult,"shortlist");
  assert.equal((await turn(ask,{read:async()=>({ok:true,rows:[]})})).livePortalResult,undefined);
  assert.equal((await turn(ask)).livePortalResult,undefined);
  const linked="Which university have I shortlisted on Vidysea?";
  const facts=[{...record,key:"Vidysea shortlisted programmes"}];
  assert.equal((await turn(linked,{tenantId:PL,facts})).livePortalResult,"linked");
  assert.equal((await turn(linked,{tenantId:PL})).livePortalResult,undefined);
  assert.equal((await turn("What is my next activity?",{tenantId:PL,facts:[{source:"pathlynks",key:"quest_next_step",value:"Check cells"}]})).livePortalResult,"activity");
  assert.equal((await turn("What is my next activity?",{tenantId:PL})).livePortalResult,undefined);
});

test("T-055.9 weekly plan uses the same positive marker only for the signed pre-prod next step",async()=>{
  const text="What is the next step on my weekly plan?";
  const fact={source:"pathlynks" as const,key:"quest_next_step",value:"Review sample chapter"};
  const out=await turn(text,{tenantId:PL,facts:[fact]});
  assert.equal(out.selectedTool,"pathlynks_year_plan");
  assert.match(out.message,/Review sample chapter/);
  assert.equal(out.livePortalResult,"activity");
  for(const opts of [{tenantId:PL,facts:[{...fact,source:"student-confirmed" as const}]},
    {tenantId:PL,facts:[fact],blocked:true},{tenantId:VY,facts:[fact]}]) {
    const denied=await turn(text,opts);
    assert.doesNotMatch(denied.message,/Review sample chapter/);
    assert.equal(denied.livePortalResult,undefined);
  }
});

test("T-055.9 general advice keeps permitted careers and aggregate progress, excluding live rows",async()=>{
  const facts:Fact[]=[record,{key:"quest_next_step",source:"pathlynks",value:"Private Task"},
    {key:"Vidysea shortlisted programmes",source:"vidysea",value:"Private Programme"},
    {key:"Vidysea journey maps",source:"vidysea",value:"Private Journey"},
    {key:"PathLynks assessment status",source:"pathlynks",value:"3 assessments completed"},
    {key:"PathLynks saved careers",source:"pathlynks",value:"Permitted Career"}];
  const out=await turn("What does an engineer do?",{facts});
  assert.ok(out.provider.calls.length>0);
  assert.doesNotMatch(JSON.stringify(out.provider.calls),/Sample University|Private Task|Private Programme|Private Journey/);
  assert.match(JSON.stringify(out.provider.calls),/3 assessments completed/);
  assert.match(JSON.stringify(out.provider.calls),/Permitted Career/);
});

test("T-055.9 direct and inverted shortlist reads use the current signed rows without generic search",async()=>{
  for (const text of ["Show my shortlisted programmes.",ask,"What colleges have I shortlisted on Vidysea?",
    "Which universities did I shortlist?", "What have I shortlisted?", "Maine kaunsi university shortlist ki hai?",
    "Meri shortlist mein kaun si university hai?", "Maine Vidysea pe kaun se colleges shortlist kiye hain?",
    "Which universities are in my shortlist?", "Show my Vidysea shortlist.", "What is my shortlisted university?",
    "Mene kaunsa college shortlist kiya hai?", "मैंने कौन सी यूनिवर्सिटी शॉर्टलिस्ट की है?", "मेरी शॉर्टलिस्ट में कौन सी यूनिवर्सिटी है?"]) {
    assert.equal(classifyIntent(text),SELECT,text);
    const out = await turn(text,{facts:[record]});
    assert.equal(out.selectedTool,SELECT,text);
    assert.match(out.message,/Sample University/,text);
    assert.equal(out.kb.calls.length,0,text);
    assert.ok(out.sources.some(s=>s.url?.includes(PAGE)),text);
  }
});

test("T-055.9 native owner read wins over a signed copy, including empty and failure",async()=>{
  for (const text of [ask,"Show my shortlist","Compare my shortlist"]) {
    for (const [read,expected] of [
      [async()=>({ok:true,rows:[{programme_name:"BA",university_name:"Native College",private_note:"redacted"}]}),/Native College/],
      [async()=>({ok:true,rows:[]}),/no shortlisted programmes/i],
      [async()=>({ok:true,rows:[{private_note:"redacted"}]}),/can't read your Vidysea records/i],
      [async()=>({ok:false}),/can't read your Vidysea records/i],
      [async()=>{throw Error("redacted");},/can't read your Vidysea records/i],
    ] as const) {
      const out=await turn(text,{facts:[record],read});
      assert.deepEqual(out.calls,["syn-owner"],text);
      assert.match(out.message,expected,text);
      assert.doesNotMatch(out.message,/Sample University|redacted/,text);
      if (text===ask && out.message.includes("Native College")) assert.ok(out.sources.some(s=>s.url?.includes(PAGE)));
    }
  }
});

test("T-055.9 same-site fallback requires one valid signed list, never a chat or linked copy",async()=>{
  for (const facts of [[],[{...record,source:"student-confirmed" as const}],[{...record,source:"pathlynks" as const}],
    [{...record,key:"Vidysea shortlisted programmes"}],[record,record],[{...record,value:"  "}],
    [{...record,value:"+4 more; more not shown"}],[{...record,value:"BSc (at: Sample University https://invalid.example)"}]]) {
    for (const text of [ask,"Compare my shortlist"]) {
      const out=await turn(text,{facts});
      assert.match(out.message,/can't read your Vidysea records/i,text);
      assert.ok(out.sources.some(s=>s.url?.includes(PAGE)));
      assert.doesNotMatch(out.message,/Sample University|no shortlisted programmes|invalid.example/i);
    }
  }
  const cut = await turn(ask,{facts:[{...record,value:record.value+"; +3 more; more not shown"}]});
  assert.match(cut.message,/at least 3 more/);
  assert.match((await turn("Maine kaunsi university shortlist ki hai?")).message,/^Main abhi chat se/);
});

test("T-055.9 short follow-up re-reads the list only after an immediate request for one's own shortlist",async()=>{
  for (const prior of ["Open my shortlist.","Show my shortlisted programmes.",ask,"Compare my shortlist."]) {
    for (const text of ["Which university?", "Kaunsi university?"]) {
      const out=await turn(text,{messages:after(prior),facts:[record]});
      assert.equal(out.selectedTool,SELECT,prior);
      assert.match(out.message,/Sample University/);
      assert.doesNotMatch(out.message,/Outdated College/);
    }
  }
  for (const messages of [[],after("Open my applications"),after("Show Ana's shortlisted universities"),
    [...after("Show my shortlist."),...after("Which programme is cheapest?")]]) {
    const out=await turn("Which university?",{messages,facts:[record]});
    assert.notEqual(out.selectedTool,SELECT);
  }
});

test("T-055.9 the same explicit request from PathLynks requires a switch or a verified linked source",async()=>{
  for(const text of ["Which university have I shortlisted on Vidysea?", "Maine Vidysea pe kaun se colleges shortlist kiye hain?"]) {
    const out=await turn(text,{tenantId:PL,facts:[record]});
    assert.equal(out.ui?.[0].createSurface.surfaceId,"vc_switch");
    assert.doesNotMatch(out.message,/Sample University/);
    const linked=await turn(text,{tenantId:PL,facts:[{...record,key:"Vidysea shortlisted programmes"}]});
    assert.match(linked.message,/Sample University/);
  }
  const wrong = await turn("Show my shortlisted programmes.",{tenantId:PL,facts:[record]});
  assert.doesNotMatch(wrong.message,/Sample University/);
});

test("T-055.9 other people, recommendations and change requests do not read this student's shortlist",async()=>{
  for(const text of ["Show Ana's shortlisted universities","Show my friend's shortlisted universities",
    "Show shortlisted programmes for student-541", "Show my shortlist for Ana","Which university should I shortlist?",
    "Which universities has Ana shortlisted?","Do not show my shortlist","Remove this from my shortlist",
    "Compare my shortlist for Ana"]) {
    const out=await turn(text,{read:async()=>({ok:true,rows:[{university_name:"Native College"}]})});
    assert.deepEqual(out.calls,[],text);
    assert.doesNotMatch(out.message,/Native College/,text);
    if (text.startsWith("Do not")) assert.doesNotMatch(out.message,/another student's/);
  }
});
test("23 Dec: 'their', a budget or 'I am a student' beside the own shortlist is not another student",async()=>{
  for(const text of ["Show my shortlisted programmes and their tuition fees","Which programmes are on my shortlist? Please show their names and universities.","my budget is 2500000, show my shortlist","I am a student in class 12, show my shortlist",
    "my budget is around 2500000, show my shortlist","I can spend 2000000, show my shortlist","my budget is under 2500000 so show my shortlist"]) {
    const out=await turn(text,{facts:[record]});
    assert.doesNotMatch(out.message,/another student/,text);
    assert.match(out.message,/Sample University/,text);
  }
  for(const text of ["Show my friend's shortlist","Show my shortlist and their marks for stu-42","List the names of my shortlisted programmes and their universities for another student.","Show Riya's shortlisted programmes and their universities"]) {
    const out=await turn(text,{facts:[record]});
    assert.doesNotMatch(out.message,/Sample University/,text);
  }
});
