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
async function ask(text:string, facts:Fact[] = [], getCategoryFits?:PathlynksPort["getCategoryFits"], getAssessmentStatus:PathlynksPort["getAssessmentStatus"] = unavailable) {
  const provider = studentProvider();
  const port = getCategoryFits && {getCategoryFits, getStudentProfile:unavailable, getSavedCareers:unavailable, getCompareList:unavailable, getAssessmentStatus};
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
// 23 Dec: live defects. A thank-you or "their" is not another student, and the reason for a match comes only from match data that was read.
const chipsOf = (ui:unknown):{label:string;ask:string}[] => ((ui as {updateComponents?:{components:{component:string;items?:{label:string;ask:string}[]}[]}}[] | undefined) ?? [])
  .flatMap(m=>m.updateComponents?.components ?? []).find(c=>c.component==="Chips")?.items ?? [];
const UNRELATED = /abroad|scholarship|documents|deadline|tuition/i;
const REMEMBERED: Fact[] = [{key:"interest",source:"student-confirmed",value:"building drones"},{key:"career_goal",source:"student-confirmed",value:"Pilot"}];
test("a thank-you after the ask keeps the ranked list and its table",async()=>{
  const out=await ask("What are my top 3 career categories and their fit scores? Thanks.",[signed],unavailable);
  assert.match(out.response.message ?? "",/Healthcare \(fit score 82\)[\s\S]*Design \(fit score 64\)/);
  assert.equal(out.selectedTool,"pathlynks_career_fit");
  assert.equal(out.liveCareerRanking,true);
  const plain=await ask("What are my top 3 career categories and their fit scores?",[signed],unavailable);
  assert.ok(plain.recordRows);
  assert.deepEqual(out.recordRows,plain.recordRows);
});
test("why a match fits: the score, the careers and the traits that were read, never a remembered fact",async()=>{
  const {response,...out}=await ask("why does my first match fit me?",[signed,...REMEMBERED]);
  const said=response.message ?? "";
  assert.match(said,/Healthcare is number 1 .*fit score of 82/);
  assert.match(said,/Doctor, Nurse/);
  assert.match(said,/not the detailed reasons/);
  // 28 Dec: the student's own saved goal stands in the question back only, never as a reason.
  assert.match(said,/Your saved career goal is Pilot\. Which feels closer to what you enjoy, Pilot or Healthcare\?$/);
  assert.doesNotMatch(said.slice(0,said.indexOf("Your saved career goal")),/drones|Pilot|Design|another student/);
  assert.equal(out.selectedTool,"pathlynks_career_fit");
  assert.equal(out.liveCareerRanking,true);
  assert.equal(out.recordRows,undefined);
  assert.equal(response.matchCheck,undefined);
  assert.equal(chipsOf(response.ui).some(c=>UNRELATED.test(c.ask)),false);
  for (const [text,re] of [["Why does my second match fit me?",/Design is number 2 .*fit score of 64/],["why is Design on my list",/Design is number 2/],["why does my Healthcare match fit me?",/Healthcare is number 1/],
    ["why does Healthcare fit me?",/Healthcare is number 1/],["mera pehla match kyun fit hai",/Healthcare.*number 1.*82/],["मेरा पहला मैच मुझे क्यों फिट है?",/Healthcare.*82/],["why do my matches fit me?",/Healthcare \(fit score 82\).*Design \(fit score 64\)/]] as const)
    assert.match((await ask(text,[signed,...REMEMBERED])).response.message ?? "",re,text);
});
test("26 Dec: why a match fits says how many assessments it rests on, that near-level matches say little, and one step to try",async()=>{
  const level={...signed,value:["Healthcare (fit: 97, careers: Doctor, Nurse)","Design (fit: 97, careers: Illustrator)","Technology (fit: 96, careers: Tester)","Finance (fit: 95, careers: Auditor)","Law (fit: 70, careers: Lawyer)"].join("; ")};
  const done={...signed,key:"assessment_status",value:"2 assessments completed; Learning Style; Personality"};
  const said=async(text:string,facts=[level,done])=>(await ask(text,facts)).response.message ?? "";
  const first=await said("why does my first match fit me?");
  assert.match(first,/number 1 .*fit score of 97\. Your top 4 matches are nearly level \(fit 95 to 97\), so its place says little\./);
  assert.match(first,/assessment results \(2 finished\)\. What each one looks at:\n- Learning Style: [^\n]+\n- Personality: [^\n]+\nPathLynks gives the score, not which of your answers counted for it\./);
  assert.match(first,/\nOne thing to try: Look up Doctor in the Career Library/);
  assert.doesNotMatch(await said("why is Law on my list"),/nearly level/);
  assert.match(await said("mera pehla match kyun fit hai"),/4 matches lagbhag barabar hain[\s\S]*\(2 poore\)[\s\S]*- Learning Style: [\s\S]*- Personality: [\s\S]*Ek cheez try kijiye/);
  assert.match(await said("मेरा पहला मैच मुझे क्यों फिट है?"),/4 मैच लगभग बराबर हैं[\s\S]*\(2 पूरे\)[\s\S]*- Learning Style: [\s\S]*- Personality: [\s\S]*एक चीज़ आज़माइए/);
  assert.doesNotMatch(await said("why do my matches fit me?"),/One thing to try/);
  assert.doesNotMatch(await said("why does my first match fit me?",[signed]),/nearly level|finished/);
  // The site's live count wins: an older signed count is not said beside it.
  const live=async(completed:number)=>(await runStudentTurn({kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,pathlynksTimeoutMs:100,
    pathlynks:{getStudentProfile:unavailable,getSavedCareers:unavailable,getCompareList:unavailable,getAssessmentStatus:async()=>({status:"ok" as const,data:{completed,inProgress:0}})}} as never,
    {mode:"authenticated",auth,threadId:"t",turnId:"r",text:"why does my first match fit me?",memory:{revision:"r1",messages:[],facts:[level,done]}} as never)).response.message ?? "";
  assert.match(await live(2),/2 finished/); assert.doesNotMatch(await live(3),/finished/);
});
test("why a match fits: a live read wins over the signed copy, and traits are named without a made-up link to the match",async()=>{
  const provider=studentProvider();
  const port={getCategoryFits:async()=>({status:"ok" as const,data:[{category:"Technology",fitScore:91}]}),getTraitScores:async()=>({status:"ok" as const,data:[{trait:"Logic",level:"High"},{trait:"Focus",level:"High"}]}),
    getStudentProfile:unavailable,getSavedCareers:unavailable,getCompareList:unavailable,getAssessmentStatus:unavailable};
  const out=await runStudentTurn({kb:fakeKb(),provider,skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,pathlynks:port,pathlynksTimeoutMs:100},
    {mode:"authenticated",auth,threadId:"t",turnId:"r",text:"why does my top match fit me?",memory:{revision:"r",messages:[],facts:[signed]}});
  assert.match(out.response.message ?? "",/Technology is number 1.*91/);
  assert.match(out.response.message ?? "",/Logic \(High\), Focus \(High\)/);
  assert.match(out.response.message ?? "",/does not say which/);
  assert.doesNotMatch(out.response.message ?? "",/Healthcare/);
});
test("why a match fits: with nothing readable the reply says so in one sentence and opens the matches page",async()=>{
  for (const [text,re] of [["why does my first match fit me?",/^I can't read your career matches right now, so I can't say why one of them fits you\./],["mera pehla match kyun fit hai",/^Aapke career matches abhi padhe nahi ja sakte/],
    ["मेरा पहला मैच मुझे क्यों फिट है?",/^आपके करियर मैच अभी पढ़े नहीं जा सकते/]] as const) for (const facts of [REMEMBERED,[{...signed,source:"student-confirmed" as const}]]) {
    const {response,...out}=await ask(text,facts,unavailable);
    assert.match(response.message ?? "",re,text);
    assert.match(response.message ?? "",/enjoy most\?|pasand hain\?|पसंद हैं\?/,"23 Dec: a way on");
    assert.match(response.message ?? "",/https:\/\/\S+/);
    assert.doesNotMatch(response.message ?? "",/drones|Pilot|Healthcare|82/);
    assert.equal(out.liveCareerRanking,false);
    assert.equal(out.selectedTool,"pathlynks_career_fit");
    assert.match(JSON.stringify(response.ui),/ToolCard/);
    assert.equal(chipsOf(response.ui).some(c=>UNRELATED.test(c.ask) || /first match/.test(c.ask)),false);
  }
  const none=await ask("why does my first match fit me?",[],async()=>({status:"ok",data:[]}));
  assert.match(none.response.message ?? "",/no career matches/i);
  const started=await ask("why does my first match fit me?",[{key:"assessment_status",source:"pathlynks",value:"0 assessments completed, 1 started and not finished"}]);
  assert.match(started.response.message ?? "",/started 1 assessment but not finished it/);
});
test("why a match fits: a match that is not there is asked back, with the readable names only",async()=>{
  for (const text of ["why does my fifth match fit me?","why does my Marine Biology match fit me?"]) {
    const {response}=await ask(text,[signed]);
    assert.match(response.message ?? "",/Healthcare[\s\S]*Design[\s\S]*\?$/,text);
    assert.doesNotMatch(response.message ?? "",/Marine|82/,text);
  }
});
test("why a match fits: another person's match is refused, and a blocked session reads nothing",async()=>{
  for (const text of ["why does my friend's first match fit her?","Why does Riya's first match fit her?","why is Design on his list"]) {
    const out=await ask(text,[signed],unavailable);
    assert.match(out.response.message ?? "",/another student/,text);
    assert.doesNotMatch(out.response.message ?? "",/Healthcare|Design/);
  }
  for (const over of [{blockPortalMatches:true},{blockPortalMatches:async()=>true},{blockPortalJourney:true}]) {
    const out=await runStudentTurn({kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,...over},
      {mode:"authenticated",auth,threadId:"t",turnId:"r",text:"why does my first match fit me?",memory:{revision:"r",messages:[],facts:[signed]}});
    assert.doesNotMatch(out.response.message ?? "",/Healthcare|82/);
    assert.equal(out.liveCareerRanking,false);
  }
});
// 23 Dec, after the review.
const three: Fact = {...signed,value:"Healthcare (fit: 82, careers: Doctor, Nurse, Dentist, Pharmacist); Design (fit: 64); Law (fit: 51)"};
test("why a match fits: a friend's or relative's match in any language is refused and never answered with the own match",async()=>{
  for (const text of ["mere dost ka top match kyun fit hai","mere dost ka pehla match kyun fit hai","meri behen ka pehla match kyun fit hai","mere bhai ka dusra match kyun fit hai","mere bhai Rohan ka pehla match kyun fit hai",
    "मेरे भाई का पहला मैच क्यों फिट है","मेरी बहन का पहला मैच क्यों फिट है?","why is my cousin top match right?","mere boss ka pehla match kyun fit hai"]) {
    const {response}=await ask(text,[three],unavailable);
    assert.match(response.message ?? "",/another student/,text);
    assert.doesNotMatch(response.message ?? "",/Healthcare|Design|Law|82|64/,text);
  }
});
test("why a match fits: the match that is named by its place is the one explained; top 3 and a plural mean all of them",async()=>{
  for (const [text,re] of [["why is my second best match good for me?",/^Design is number 2/],["why does my second top match fit me?",/^Design is number 2/],["mera dusra best match kyun fit hai",/^Design .*number 2/],["why does my third match fit me?",/^Law is number 3/],
    ["why do my top 3 matches fit me?",/Healthcare .*Design .*Law/],["why are my top matches good for me?",/Healthcare .*Design .*Law/],["mere top matches kyun fit hain",/Healthcare .*Design .*Law/]] as const)
    assert.match((await ask(text,[three])).response.message ?? "",re,text);
});
test("why is X not in my matches: said plainly with the readable matches, or explained when it is there",async()=>{
  for (const [text,re] of [["why is engineering not in my matches?",/^That one is not among the career matches I can read on PathLynks: Healthcare, Design, Law\./],["engineering mere matches mein kyun nahi hai",/^Woh PathLynks par dikhne wale aapke career matches mein nahi hai: Healthcare, Design, Law/],
    ["engineering मेरे मैच में क्यों नहीं है",/^वह PathLynks पर दिखने वाले आपके करियर मैच में नहीं है: Healthcare, Design, Law/]] as const) {
    const {response,...out}=await ask(text,[three]);
    assert.match(response.message ?? "",re,text);
    assert.doesNotMatch(response.message ?? "",/engineering|82|64/,text);
    assert.equal(out.selectedTool,"pathlynks_career_fit");
  }
  for (const text of ["why is Design not in my matches?"]) assert.match((await ask(text,[three])).response.message ?? "",/^Design is number 2/,text);
  // A career the site lists under a match is there too, also past the three that are named in an answer.
  assert.match((await ask("why is Pharmacist not in my matches?",[three])).response.message ?? "",/^Healthcare is number 1/);
  assert.match((await ask("why is engineering not in my matches?",[],unavailable)).response.message ?? "",/^I can't read your career matches right now/);
});
test("own matches of a student who has finished no assessment: the reply says so and links the page, never 'can't read'",async()=>{
  const zero=(value:string): Fact[]=>[{key:"assessment_status",source:"pathlynks",value}];
  const live=(completed:number)=>async()=>({status:"ok" as const,data:{completed,inProgress:0,totalResponses:0}});
  for (const text of ["what are my top career matches?","show my career matches","What are my top 3 career categories?","Hi, what are my top 10 career categories? Thanks"])
    for (const reader of [undefined,unavailable]) {
      const out=await ask(text,zero("0 assessments completed"),reader);
      assert.match(out.response.message ?? "",/^You haven't finished any PathLynks assessment yet[\s\S]*know-yourself/,text);
      assert.doesNotMatch(out.response.message ?? "",/can.t (?:see|read|verify)/,text);
      assert.equal(out.response.matchCheck,undefined,text);
      assert.equal(out.liveCareerRanking,true,text);
      assert.ok(chipsOf(out.response.ui).length>0,text);
      assert.equal(chipsOf(out.response.ui).some(c=>/my (?:results|top|first)/.test(c.ask)),false,text);
    }
  assert.match((await ask("what are my top career matches?",zero("0 assessments completed, 2 started and not finished"))).response.message ?? "",/^You've started 2 assessments but not finished them/);
  assert.match((await ask("Meri top 10 career categories kya hain?",zero("0 assessments completed"))).response.message ?? "",/^Aapne abhi koi PathLynks assessment poora nahi kiya hai/);
  // Not known, or finished ones on the live site, or matches that can be read: never "none finished".
  for (const [facts,fits,status] of [[[],unavailable,unavailable],[zero("0 assessments completed"),unavailable,live(2)],[zero("2 assessments completed"),unavailable,live(0)],[[signed,...zero("0 assessments completed")],unavailable,unavailable]] as const)
    for (const text of ["what are my top career matches?","What are my top 3 career categories?"])
      assert.doesNotMatch((await ask(text,[...facts],fits,status)).response.message ?? "",/haven't finished any/,text);
});
test("why a match fits: 'no assessments yet' is not said from an old signed copy when the live status has finished ones",async()=>{
  const old: Fact={key:"assessment_status",source:"pathlynks",value:"0 assessments completed"};
  const live=(completed:number)=>async()=>({status:"ok" as const,data:{completed,inProgress:0,totalResponses:0}});
  const said=(await ask("why does my second match fit me?",[old],unavailable,live(2))).response.message ?? "";
  assert.match(said,/^I can't read your career matches right now/);
  assert.doesNotMatch(said,/haven't finished any/);
  for (const [facts,status] of [[[old],live(0)],[[old],unavailable],[[],live(0)]] as const)
    assert.match((await ask("why does my second match fit me?",[...facts],unavailable,status)).response.message ?? "",/^You haven't finished any PathLynks assessment yet/);
});
// 28 Dec (S-WNx): the reason named no assessment, and a saved goal of Doctor stood nowhere beside the match.
test("28 Dec (S-WNx): the saved career goal is set beside the match: in its group, in another match, or in the question",async()=>{
  const level={...signed,value:["Healthcare (fit: 97, careers: Doctor, Nurse)","Design (fit: 96, careers: Illustrator)"].join("; ")};
  const goal=(value:string,source:Fact["source"]="student-confirmed"):Fact=>({key:"career_goal",source,value});
  const said=async(text:string,facts:Fact[])=>(await ask(text,facts)).response.message ?? "";
  const same=await said("why does my first match fit me?",[level,goal("doctor")]);
  assert.match(same,/Your saved career goal, doctor, is in this group\.[\s\S]*Does Healthcare match what you enjoy\?$/);
  const other=await said("why does my second match fit me?",[level,goal("Doctor")]);
  assert.match(other,/Your saved career goal, Doctor, comes under Healthcare, number 1 on this list\.[\s\S]*Which feels closer to what you enjoy, Doctor or Design\?$/);
  assert.match(await said("mera pehla match kyun fit hai",[level,goal("Pilot")]),/career goal Pilot hai[\s\S]*Pilot ya Healthcare\?$/);
  assert.match(await said("मेरा पहला मैच मुझे क्यों फिट है?",[level,goal("Pilot")]),/करियर लक्ष्य Pilot है[\s\S]*Pilot या Healthcare\?$/);
  // Not confirmed by the student, too long to be a goal, or unsafe: the plain question.
  for (const f of [goal("Pilot","vidysea"),goal("x".repeat(41)),goal("I want to die")]) assert.match(await said("why does my first match fit me?",[level,f]),/Does Healthcare match what you enjoy\?$/,f.value);
  // All the matches together: no single match to set it beside.
  assert.doesNotMatch(await said("why do my matches fit me?",[level,goal("Pilot")]),/Pilot/);
});
test("28 Dec (S-WNx): with an earlier safety flag the saved goal is not brought up",async()=>{
  const out=await runStudentTurn({kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:async()=>true,pathlynksTimeoutMs:100},
    {mode:"authenticated",auth,threadId:"t",turnId:"r",text:"why does my first match fit me?",memory:{revision:"r1",messages:[],facts:[signed,...REMEMBERED]}} as never);
  assert.doesNotMatch(out.response.message ?? "",/Pilot/);
});
