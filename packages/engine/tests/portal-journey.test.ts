import { test } from "node:test";
import assert from "node:assert/strict";
import { TurnResponseSchema } from "@vc/schemas";
import { runStudentTurn } from "../src/student/graph.js";
import { portalJourney } from "../src/tools/portal-journey.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const pl="pathlynks-preprod", vy="vidysea-dev";
type Fact={key:string; value:string; source:"pathlynks"|"vidysea"|"student-confirmed"};
async function turn(tenantId:string, text:string, facts:Fact[]=[], blocked=false) {
  const provider=studentProvider();
  const out=await runStudentTurn({
    kb:fakeKb(), provider, skillsDir:SKILLS_DIR, speakers:SPEAKERS, now:()=>NOW, hasPriorFlag:NO_PRIOR_FLAG,
    blockPortalJourney:blocked,
  },{mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},threadId:"t",turnId:"r",
     text,memory:{revision:"r",messages:[],facts}});
  assert.ok(!provider.calls.some(c=>/kb-|student-explore/.test(c.skillName)),text);
  assert.equal(out.response.hostAction,undefined,text);
  assert.ok(TurnResponseSchema.safeParse(out.response).success);
  return out;
}
const shortlist="Which universities have I shortlisted on Vidysea?";
const assessments="Which PathLynks assessments have I completed?";
const next="What is my next activity on PathLynks?";
const linked:Fact={key:"Vidysea shortlisted programmes",value:"Marine Biology at University A",source:"vidysea"};
const step:Fact={key:"quest_next_step",value:"Review cell diagrams",source:"pathlynks"};

test("T-055.9 explicit cross-site commands return just a signed switch card and never navigate",async()=>{
  for(const [tenant,text,destination] of [
    [pl,shortlist,"vy_shortlist"],[pl,"Open my Vidysea shortlist.","vy_shortlist"],
    [pl,"Open my shortlist on Vidysea","vy_shortlist"],[pl,"Open my Journey Map on Vidysea","vy_journey"],
    [pl,"Show me my Vidysea applications","vy_applications"],[pl,"Open my university search on Vidysea","vy_search"],
    [pl,"Open my saved scholarships on Vidysea","vy_scholarships"],[pl,"Switch to Vidysea","vy_dashboard"],
    [pl,"Meri Vidysea shortlist kholo","vy_shortlist"],
    [vy,assessments,"pl_assessments"],[vy,"Open my PathLynks assessments","pl_assessments"],
    [vy,"Open my next activity on PathLynks","pl_activities"],[vy,"Open subject selection on PathLynks","pl_subjects"],
    [vy,"Show my PathLynks career matches","pl_matches"],[vy,"Switch to PathLynks","pl_dashboard"],
  ] as const) {
    const {selectedTool,response}=await turn(tenant,text);
    assert.equal(selectedTool,"navigate_steps",text);
    assert.equal(response.ui?.[0].createSurface.surfaceId,"vc_switch",text);
    const parts=response.ui?.[1].updateComponents.components;
    assert.equal(parts?.length,5,text);
    const ack=parts?.[2],go=parts?.[3];
    assert.ok(ack?.component==="CheckBox" && ack.value===false,text);
    assert.ok(go?.component==="Button",text);
    assert.deepEqual(go.action.event,{name:"vc_switch",context:{destination}},text);
    assert.equal(response.activityCheck,undefined);
    assert.doesNotMatch(response.message??"",/https?:|biology|engineering/i);
  }
});

test("T-055.9 only labelled facts from the corresponding linked source answer cross-site reads",async()=>{
  assert.match((await turn(pl,shortlist,[linked])).response.message??"",/University A/);
  assert.match((await turn(vy,assessments,[{key:"PathLynks assessment status",value:"3 assessments completed",source:"pathlynks"}])).response.message??"",/3 assessments completed/);
  for(const facts of [[{...linked,source:"student-confirmed" as const}],[{...linked,source:"pathlynks" as const}],
    [{...linked,key:"shortlist"}],[linked,{...linked,value:"Another programme"}],[{...linked,value:"University A https://untrusted.example"}]]) {
    assert.doesNotMatch((await turn(pl,shortlist,facts)).response.message??"",/University A|Another programme/);
  }
});

test("T-055.9 activity reads check the signed step first and open only the requested control",async()=>{
  const verified=await turn(pl,next,[step]);
  assert.match(verified.response.message??"",/Review cell diagrams/);
  assert.equal(verified.response.activityCheck,undefined);
  for(const [text,action] of [[next,"next"],["What is my next activity?","next"],["Meri next activity kya hai?","next"],
    ["Open my next activity on PathLynks","next"],["Open my activity upload form on PathLynks.","form"],
    ["Upload my next activity","form"],["Open my activity upload form","form"],["Log my activity","form"],
    ["Meri next activity upload kar do","form"],["Meri activity upload kar do","form"],
    ["Open my log book.","log"],["Meri log book kholo","log"]] as const) {
    const {response,selectedTool}=await turn(pl,text,[{...step,source:"student-confirmed"}]);
    assert.equal(selectedTool,"pathlynks_year_plan",text);
    assert.equal(response.activityCheck,action,text);
    assert.equal(response.ui,undefined);
    assert.doesNotMatch(response.message??"",/Review cell diagrams|has been (?:saved|uploaded)/i,text);
  }
});

test("T-055.9 no action on ambiguous, third-party, negated, unrelated or wrong-site requests",()=>{
  for(const text of ["Open my shortlist","Open my assessments","What is Vidysea?","Open my dashboard","Show Alice's Vidysea shortlist",
    "Open my Vidysea shortlist for Sam","Mere dost ki next activity dikhao","Do not open my Vidysea shortlist",
    "Open my Vidysea shortlist and upload my activity","Open my next activity for stu-345",
    "Switch to Vidysea https://invalid.example","Open my log book and mark done","What is my next activity in my weekly plan?"]) {
    assert.equal(portalJourney(pl,text),undefined,text);
  }
  for(const tenant of [vy,"pathlynks","vidysea","unrelated"]) assert.equal(portalJourney(tenant,shortlist),undefined);
  assert.equal(portalJourney(vy,next.replace(" on PathLynks","")),undefined);
});

test("T-055.9 denial suppresses both control types and any personal details",async()=>{
  for(const text of [shortlist,next,"Upload my next activity"]) {
    const out=await turn(pl,text,[step,linked],true);
    assert.equal(out.response.ui,undefined);
    assert.equal(out.response.activityCheck,undefined);
    assert.doesNotMatch(out.response.message??"",/University A|Review cell diagrams/);
  }
});

test("T-055.9 neither guest replies nor a blocked safety screen can carry controls or linked facts",async()=>{
  for(const text of [shortlist,next]) {
    const base={kb:fakeKb({anonymous:true}),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG};
    const guest=await runStudentTurn(base,{mode:"anonymous",publicPartner:pl,text});
    const screened=await runStudentTurn({...base,safetyScreen:{authenticated:true,provider:{
      kind:"mock",model:"synthetic",generate:async<T,>()=>({severity:"high",likelyBenign:false,rationale:"test"} as T)
    }}},{mode:"authenticated",auth:{role:"student",tenantId:pl,studentId:"syn"},threadId:"t",turnId:"r",text,
      memory:{revision:"r",messages:[],facts:[linked,step]}});
    assert.equal(screened.response.state,"escalated");
    for (const out of [guest,screened]) {
      assert.notEqual(out.response.ui?.[0].createSurface.surfaceId,"vc_switch");
      assert.equal(out.response.activityCheck,undefined);
      assert.doesNotMatch(out.response.message??"",/Review cell diagrams|University A/);
    }
  }
});
