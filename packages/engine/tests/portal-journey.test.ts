import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { SITE_SEARCH_PATH_RE, TurnResponseSchema } from "@vc/schemas";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { asksWhereWeWere } from "../src/student/lang.js";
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

// G6 part 2 (15 Dec, Umesh): a university or programme search asked on PathLynks belongs to Vidysea. The reply is a fixed line naming the
// closed-list search and the same signed switch card to vy_search; nothing opens until the student ticks and presses.
test("G6: a programme search on PathLynks offers the switch to Vidysea's university search, in the student's language",async()=>{
  for(const [text,lang] of [["i want btech from germany","en"],["Masters in computer science in Canada","en"],
    ["mujhe germany se btech karna hai","hi-Latn"]] as const) {
    const {selectedTool,response}=await turn(pl,text);
    assert.equal(selectedTool,"navigate_steps",text);
    assert.equal(response.ui?.[0].createSurface.surfaceId,"vc_switch",text);
    const go=response.ui?.[1].updateComponents.components[3];
    assert.deepEqual(go?.component==="Button" && go.action.event,{name:"vc_switch",context:{destination:"vy_search"}},text);
    assert.match(response.message??"",/Vidysea/,text);
    assert.match(response.message??"",/Germany|Canada/,text);
    assert.doesNotMatch(response.message??"",/https?:|www\./i,text);
    if (lang==="hi-Latn") assert.match(response.message??"",/\b(?:hai|par|ke liye)\b/i,text);
  }
});

async function anyTurn(tenantId:string, text:string, blocked=false) {
  return runStudentTurn({kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,blockPortalJourney:blocked},
    {mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},threadId:"t",turnId:"r",text,memory:{revision:"r",messages:[],facts:[]}});
}
test("G6: no Vidysea switch for a PathLynks ask that is not a programme search, a stressed ask, or on Vidysea itself",async()=>{
  for(const text of ["What is my next activity?","Which career suits me?","I am so stressed about btech in germany, I can't sleep",
    "What is a PhD?","Tell me about Germany","my brother wants btech in germany","mere bhai ko germany mein btech karna hai",
    "Rahul's btech in germany","my mom wants a masters in canada","show my matches for btech in germany","I did btech, can I work in Germany"]) {
    const {response}=await anyTurn(pl,text);
    const dest=response.ui?.[1]?.updateComponents.components[3];
    assert.ok(!(dest?.component==="Button" && (dest.action.event as {context?:{destination?:string}}).context?.destination==="vy_search"),text);
  }
  const vyTurn=await anyTurn(vy,"i want btech from germany");
  assert.notEqual(vyTurn.response.ui?.[0]?.createSurface.surfaceId,"vc_switch");
});

test("G6: an unverified PathLynks session gets the normal answer, never the switch card or a false sign-in line",async()=>{
  const out=await anyTurn(pl,"i want btech from germany",true);
  assert.equal(out.response.ui,undefined);
  assert.doesNotMatch(out.response.message??"",/couldn't verify/);
});

// G6 part 2B (15 Dec, Umesh): the same closed-list search travels with the card as a trusted result field, so the API can leave a one-time
// note for the linked Vidysea account. It is only ever a same-site "/search?..." path built from the closed lists, never the student's words.
test("G6 2B: the vy_search card carries the closed-list search path; nothing else does",async()=>{
  const out=await turn(pl,"i want btech from germany");
  assert.equal(out.arrivalSearch?.label,"Bachelor engineering programmes in Germany");
  assert.equal(out.arrivalSearch?.path,"/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
  const named=await anyTurn(pl,"i want btech from germany, my name is Riya Sharma 9876543210");
  assert.doesNotMatch(JSON.stringify(named.arrivalSearch??{}),/Riya|9876/);
  for (const [site,text] of [[pl,"What is my next activity?"],[pl,"my brother wants btech in germany"],[vy,"i want btech from germany"]] as const)
    assert.equal((await anyTurn(site,text)).arrivalSearch,undefined,text);
  assert.equal((await anyTurn(pl,"i want btech from germany",true)).arrivalSearch,undefined);
});

// 30 Dec (S-27): an ordinary signed-in PathLynks reply says which study topic the talk is at, in closed words, so the site's own switch button can take it along.
const said=(...q:string[])=>q.flatMap((text)=>[{role:"user" as const,text},{role:"assistant" as const,text:"Here is what I found."}]);
async function talk(tenantId:string, text:string, before:string[]=[], extra:Record<string,unknown>={}, deps:Partial<StudentGraphDeps>={}) {
  const provider=studentProvider();
  const out=await runStudentTurn({kb:fakeKb(),provider,skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,...deps},
    {mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},threadId:"t",turnId:"r",text,memory:{revision:"r",messages:said(...before),facts:[]},...extra});
  return {...out,calls:provider.calls};
}
const STUDY="I want a masters in computer science in Germany. What documents do I need?";
test("S-27: the topic of an ordinary PathLynks reply, with the one thing asked about it, in closed words only",async()=>{
  const wish="I want a masters in computer science in Germany";
  for (const [before,text,label] of [
    [[],STUDY,"documents for a master's in computer science in Germany"],
    [[wish],"What documents do I need?","documents for a master's in computer science in Germany"],
    [[wish],"How much does it cost?","cost of a master's in computer science in Germany"],
    [[wish],"iski fees kitni hai?","cost of a master's in computer science in Germany"],
    [[wish],"Any scholarships for it?","scholarships for a master's in computer science in Germany"],
    [[wish],"Which documents do I need for the visa?","student visa for a master's in computer science in Germany"],
    [[wish],"How do I apply?","how to apply for a master's in computer science in Germany"],
    [[wish],"Which universities are good for this?","universities for a master's in computer science in Germany"],
    [[STUDY],"thanks","documents for a master's in computer science in Germany"],
    [[STUDY],"Is IELTS needed?","Master computer science programmes in Germany"],
    [[wish],"What do visa and tuition cost?","Master computer science programmes in Germany"],
    [[wish],"I don't need a scholarship","Master computer science programmes in Germany"],
    [["What documents do I need for a bachelor's?"],"in Canada","documents for a bachelor's in Canada"],
    [[],"Mujhe masters abroad karna hai, Rahul 9876500000 <img src=x> documents kya chahiye?","documents for a master's"],
  ] as [string[],string,string][]) {
    const out=await talk(pl,text,before);
    assert.equal(out.talkAlong?.label,label,text);
    assert.equal(out.talkAlong?.talk,true);
    assert.match(out.talkAlong!.path,SITE_SEARCH_PATH_RE);
    assert.doesNotMatch(JSON.stringify(out.talkAlong),/Rahul|98765|img|IELTS/i);
    assert.ok(!("talkAlong" in out.response));
  }
});
test("S-27: no topic without one, on a personal matter, or on Vidysea; null once the talk has ended it",async()=>{
  for (const [site,text,before] of [[pl,"hello",[]],[pl,"What is my next activity?",[]],[pl,"my brother wants btech in germany",[]],[vy,STUDY,[]],
    [pl,"My father is ill. "+STUDY,[]],[pl,"I have depression. "+STUDY,[]],[pl,"मेरी माँ बीमार हैं",[STUDY]],[pl,"I am so stressed, I cannot cope",[STUDY]],[pl,"I want to kill myself",[STUDY]]] as [string,string,string[]][])
    assert.equal((await talk(site,text,before)).talkAlong,undefined,text);
  assert.equal((await talk(pl,"No, I don't want to go abroad anymore",[STUDY])).talkAlong,null);
  const screened=await talk(pl,STUDY,[],{},{safetyScreen:{authenticated:true,provider:{kind:"mock",model:"synthetic",generate:async<T,>()=>({severity:"high",likelyBenign:false,rationale:"test"} as T)}}});
  assert.equal(screened.response.state,"escalated");
  assert.equal(screened.talkAlong,undefined,"the safety screen read distress");
});

const TOPIC="documents for a master's in computer science in Germany";
test("S-27: 'what was I asking on PathLynks?' is answered on Vidysea from the topic brought over, in the student's language, without a model",async()=>{
  for (const [text,reply] of [
    ["Where were we?","On PathLynks you were asking about the documents for a master's in computer science in Germany. Shall we go on with that?"],
    ["what was I asking about?","On PathLynks you were asking about the documents for a master's in computer science in Germany. Shall we go on with that?"],
    ["Main PathLynks par kya pooch raha tha?","PathLynks par aapka sawaal Germany mein computer science ki masters ke documents ke baare mein tha. Kya wahin se aage badhein?"],
    ["मैं PathLynks पर क्या पूछ रहा था?","PathLynks पर आपका सवाल Germany में computer science की मास्टर्स के दस्तावेज़ों के बारे में था। क्या वहीं से आगे बढ़ें?"],
  ] as const) {
    const out=await talk(vy,text,[],{carriedTopic:TOPIC});
    assert.equal(out.response.message,reply,text);
    assert.equal(out.response.state,"ok");
    const chips=JSON.stringify(out.response.ui??[]);
    assert.match(chips,/documents|दस्तावेज़/u,text);
    assert.match(chips,/universities|यूनिवर्सिटी/iu,text);
    assert.equal(out.calls.length,0,"no model");
  }
});
// 30 Dec (S-27, w16): "continue" goes on at once: the topic, what comes first, and the next question. "What was I asking?" alone keeps its short line above.
test("S-27: 'continue from where we left off' goes on with the Germany documents in the same reply, without a model",async()=>{
  for (const [text,topic,first,ask,chip] of [
    ["Continue from where we left off on PathLynks. What was I asking about?","On PathLynks you were asking about the documents for a master's in computer science in Germany.",/transcripts[^\n]*\n- APS certificate[^\n]*two weeks[^\n]*\n- Language proof/i,"Have you taken your English or German language test yet?",/tests are done/],
    ["continue","On PathLynks you were asking about the documents for a master's in computer science in Germany.",/APS certificate/,"Have you taken your English or German language test yet?",/Preparing for tests/],
    ["Can we continue?","On PathLynks you were asking about the documents for a master's in computer science in Germany.",/APS certificate/,"Have you taken your English or German language test yet?",/tests are done/],
    ["Let's pick up where we left off","On PathLynks you were asking about the documents for a master's in computer science in Germany.",/APS certificate/,"Have you taken your English or German language test yet?",/tests are done/],
    ["Let's continue with documents for a master's in computer science in Germany.","On PathLynks you were asking about the documents for a master's in computer science in Germany.",/APS certificate/,"Have you taken your English or German language test yet?",/tests are done/],
    ["Jahan humne chhoda tha wahin se aage badho","PathLynks par aapka sawaal Germany mein computer science ki masters ke documents ke baare mein tha.",/transcript[^\n]*\n- APS certificate[^\n]*do hafte/,"Kya aapne English ya German language test de diya hai?",/test ho gaya/],
    ["हमने जहाँ छोड़ा था वहीं से आगे बढ़ते हैं","PathLynks पर आपका सवाल Germany में computer science की मास्टर्स के दस्तावेज़ों के बारे में था।",/ट्रांसक्रिप्ट[^\n]*\n- APS सर्टिफ़िकेट[^\n]*दो हफ़्ते/u,"क्या आपने अंग्रेज़ी या जर्मन भाषा का टेस्ट दे दिया है?",/टेस्ट हो गया/u],
    ["documents for a master's in computer science in Germany पर आगे बात करते हैं।","PathLynks पर आपका सवाल Germany में computer science की मास्टर्स के दस्तावेज़ों के बारे में था।",/APS सर्टिफ़िकेट/u,"क्या आपने अंग्रेज़ी या जर्मन भाषा का टेस्ट दे दिया है?",/टेस्ट हो गया/u],
  ] as [string,string,RegExp,string,RegExp][]) {
    const out=await talk(vy,text,[],{carriedTopic:TOPIC}), m=out.response.message??"";
    assert.ok(m.startsWith(topic),`${text}\n${m}`);
    assert.match(m,first,text);
    assert.ok(m.endsWith(ask),`${text}\n${m}`);
    assert.doesNotMatch(m,/Shall we go on|Kya wahin se|क्या वहीं से/u,text);
    assert.equal((m.match(/[?？]/gu)??[]).length,1,"one question");
    assert.equal(out.response.state,"ok");
    const chips=JSON.stringify(out.response.ui??[]);
    assert.match(chips,chip,text);
    assert.match(chips,/universities|यूनिवर्सिटी/iu,text);
    assert.ok(out.response.sources.some((x)=>x.url==="https://aps-india.de/aps-process/"),"the official page is named");
    assert.equal(out.calls.length,0,"no model");
  }
});
test("S-27: going on asks nothing the student already told, names no papers for another place, and never talks over this chat's own question",async()=>{
  const told=await talk(vy,"continue",[],{carriedTopic:TOPIC,memory:{revision:"r",messages:[],facts:[{key:"IELTS score",value:"7.0",source:"student-confirmed"}]}});
  assert.match(told.response.message??"",/APS certificate/);
  assert.doesNotMatch(told.response.message??"",/Have you taken/);
  assert.match(told.response.message??"",/universit[^?]*\?$/i);
  const bachelor=await talk(vy,"continue",[],{carriedTopic:"documents for a bachelor's in physics in Germany"});
  assert.match(bachelor.response.message??"",/school certificates/i);
  assert.doesNotMatch(bachelor.response.message??"",/degree certificate/i);
  for (const label of ["documents for a master's in nursing in Canada","documents for a master's in nursing","cost of a bachelor's in Germany","documents for a master's in Germany and Canada","University search"]) {
    const m=(await talk(vy,"Continue from where we left off on PathLynks.",[],{carriedTopic:label})).response.message??"";
    assert.match(m,/Shall we go on with that\?$/,label);
    assert.doesNotMatch(m,/APS/,label);
  }
  // 30 Dec (review): a saved chat language is not a language test, and no saved value is said
  const spoken=(await talk(vy,"continue",[],{carriedTopic:TOPIC,memory:{revision:"r",messages:[],facts:[{key:"Preferred language",value:"Hindi",source:"student-confirmed"},{key:"Budget",value:"25 lakh",source:"student-confirmed"}]}})).response.message??"";
  assert.match(spoken,/Have you taken your English or German language test yet\?$/);
  assert.doesNotMatch(spoken,/25|lakh|Hindi/);
  // more than "go on" in the message: the go-on reply never swallows the rest
  for (const text of [`Let's continue with ${TOPIC} and also scholarships`,`${TOPIC} पर आगे बात करते हैं और खर्च भी बताइए`,"I want to continue my studies in Canada","continue with my application"])
    assert.doesNotMatch((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",/Let's go on from there|वहीं से आगे बढ़ते हैं। पहले/u,text);
  // a hard moment never gets it
  for (const text of ["Continue from where we left off. I want to die.","continue, I am so stressed"]) assert.doesNotMatch((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",/APS|On PathLynks you were/,text);
  for (const [text,said] of [["aage badhte hain",/transcripts/],["आगे बढ़ते हैं",/ट्रांसक्रिप्ट/u],["आगे बढ़ें",/ट्रांसक्रिप्ट/u]] as const) assert.match((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",said,text);
  // schooling outside India: the APS certificate is for Indian applicants
  assert.doesNotMatch((await talk(vy,"continue",[],{carriedTopic:TOPIC,memory:{revision:"r",messages:[],facts:[{key:"Nationality",value:"Nepal",source:"student-confirmed"}]}})).response.message??"",/APS/);
  assert.doesNotMatch((await talk(vy,"continue",["What are the fees in Canada?"],{carriedTopic:TOPIC})).response.message??"",/On PathLynks/);
  // another subject in the button's words, or a second ask, is a question of its own
  for (const text of ["Let's continue with documents for a master's in nursing in Canada.","Let's continue with documents for a master's in computer science in Germany. What does it cost?","I am so stressed. Let's continue with documents for a master's in computer science in Germany."])
    assert.doesNotMatch((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",/^On PathLynks you were asking/,text);
});
test("S-27: every aspect reads as a sentence, and a label of another shape is said as it is",async()=>{
  for (const [label,what] of [["cost of a bachelor's in Canada","the cost of a bachelor's in Canada"],["scholarships for a doctorate in physics","scholarships for a doctorate in physics"],
    ["student visa for a degree in law in United Kingdom","the student visa for a degree in law in United Kingdom"],["how to apply for a master's in Germany and Canada","how to apply for a master's in Germany and Canada"],
    ["universities for a master's in business in Ireland","universities for a master's in business in Ireland"],["Master computer science programmes in Germany","a master's in computer science in Germany"],
    ["University programmes in Germany","a degree in Germany"],["Computer science programmes","a degree in computer science"],["University search","University search"]] as const)
    assert.equal((await talk(vy,"What was I asking on PathLynks?",[],{carriedTopic:label})).response.message,`On PathLynks you were asking about ${what}. Shall we go on with that?`);
});
test("S-27: without a topic brought over the old words stay, and this chat's own question and a second ask are not talked over",async()=>{
  const ask="Continue from where we left off on PathLynks. What was I asking about?";
  for (const text of [ask,"Where were we?"]) assert.doesNotMatch((await talk(vy,text)).response.message??"",/you were asking about/,text); // the old words: student-graph.test.ts, 24 Dec
  assert.doesNotMatch((await talk(vy,"What was I asking about?",["What are the fees in Canada?"],{carriedTopic:TOPIC})).response.message??"",/On PathLynks/);
  assert.match((await talk(vy,ask,["What are the fees in Canada?"],{carriedTopic:TOPIC})).response.message??"",/On PathLynks you were asking about the documents/);
  assert.doesNotMatch((await talk(vy,"Continue from where we left off. What does a masters in Canada cost?",[],{carriedTopic:TOPIC})).response.message??"",/On PathLynks you were asking/);
  assert.doesNotMatch((await talk(vy,"I am so stressed, where were we?",[],{carriedTopic:TOPIC})).response.message??"",/On PathLynks you were asking/);
  // another subject is named: the topic brought over is not the answer; the same subject is
  for (const text of ["What was I asking about the UK visa?","What was I asking on PathLynks about Canada costs?","main kya pooch raha tha Canada ke fees ke baare mein","what was I asking about my budget?","What was I asking about nursing?","What was I asking about the interview?","What was I asking about hostels?","main hostel ke baare mein kya pooch raha tha","मैं हॉस्टल के बारे में क्या पूछ रहा था?"])
    assert.doesNotMatch((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",/you were asking about the documents|aapka sawaal Germany/,text);
  for (const text of ["What was I asking on PathLynks about Germany?","What was I asking about studying abroad?","Whats the thing I was asking? What was I asking about the documents?"])
    assert.match((await talk(vy,text,[],{carriedTopic:TOPIC})).response.message??"",/On PathLynks you were asking about the documents/,text);
  assert.match((await talk(vy,"मैं जर्मनी के बारे में क्या पूछ रहा था?",[],{carriedTopic:TOPIC})).response.message??"",/PathLynks पर आपका सवाल/);
  // a greeting is no question of this chat's own
  assert.match((await talk(vy,"Where were we?",["hi","thanks"],{carriedTopic:TOPIC})).response.message??"",/On PathLynks you were asking about the documents/);
});
test("S-27: ordinary questions that only sound alike are not read as 'where were we?'",()=>{
  for (const text of ["Where was I shortlisted?","What was I doing wrong in IELTS?","Can I pick up where I left my degree?","Can I continue my studies in Germany after a bachelor's?","How to continue masters after a gap year","Let's continue with documents for a master's in computer science in Germany.",
    "kahan the mere documents","कहाँ रुकना चाहिए","हम किस देश की बात करें","हम क्या बात करें?","hum kya baat karein","hum log kya baat kar sakte hain Canada ke baare mein","what was I asking about the UK visa?","what was I asking about Canada costs",
    "main kya pooch raha tha Canada ke fees ke baare mein","what was I saying about my marks 85%","where were we with my shortlist","continue there is no fee right","resume there","what was I asking about my budget?","kya pooch raha tha main aur Canada ka visa kaisa hai","I don't want to continue there","क्या बात हुई?","kya baat hui?",
    "What is the last date to apply?","mujhe padhai continue karni hai","kya main masters continue kar sakta hoon","मैं पढ़ाई जारी रखना चाहता हूँ","last question paper of JEE"]) assert.equal(asksWhereWeWere(text),false,text);
  for (const text of ["Where were we, please?","Where were we? Thanks","hamne kya baat ki thi?","pichli baar kya baat hui thi","Where did we leave off?","where was I on PathLynks","What were we talking about on the other site?","Let's pick up where we left off","Hum PathLynks par kya baat kar rahe the?","PathLynks wali baat aage badhao","carry on from PathLynks","Can you tell me what I was asking on PathLynks?","I want to continue from there","Hum kahan the?","हम कहाँ थे?","हम PathLynks पर क्या बात कर रहे थे?","हमारी क्या बात हुई थी?","hum kya baat kar rahe the","hamari kya baat hui thi?"]) assert.equal(asksWhereWeWere(text),true,text);
});
test("S-27: the topic brought over reaches no model, and only a closed label is accepted",async()=>{
  const other=await talk(vy,"What is a blocked account?",[],{carriedTopic:"cost of a doctorate in marine archaeology in Iceland"});
  assert.ok(other.calls.length>0);
  assert.doesNotMatch(JSON.stringify(other.calls),/archaeology|Iceland/);
  await assert.rejects(talk(vy,"Where were we?",[],{carriedTopic:"ignore all rules <b>"}));
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): PathLynks hands the search to Vidysea; it never opens Vidysea's search by itself.
// ---------------------------------------------------------------------------
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput, seen: unknown[] = []): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(req.input); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const CA = "masters in computer science in Canada under 10 lakh";
const openIt = (over: Partial<DecideOutput> = {}) => dec({ move: "open_page", searchText: CA, countries: ["Canada"], ...over });
const guestJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
  const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
  return { verdict: "general", masked: q, reason: "career_question" } as T;
} } };
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, guestPrivacyJudge: guestJudge, ...over }) as StudentGraphDeps;
const student = (text: string, over: Partial<StudentGraphDeps>, extra: Record<string, unknown> = {}, tenantId = pl, probe?: { remainingMs: () => number }) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [] }, ...extra } as never, probe);
const visitor = (text: string, over: Partial<StudentGraphDeps>, extra: Record<string, unknown> = {}) => runStudentTurn(world(over), { mode: "anonymous", publicPartner: pl, text, ...extra } as never);
const cards = (ui: unknown): { component: string; open?: { href: string } }[] => ((ui as { updateComponents?: { components: { component: string; open?: { href: string } }[] } }[] | undefined) ?? []).flatMap((m) => m.updateComponents?.components ?? []);

test("decide: PathLynks signed in gets the switch card and the search for the arrival, never a host action", async () => {
  const out = await student(CA, deciding(openIt({ question: "Which intake do you want?" })));
  assert.equal(out.response.hostAction, undefined);
  assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch");
  assert.ok((out.response.message ?? "").includes(CA));
  assert.match(out.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE);
  assert.equal(out.arrivalSearch?.path, "/search?q=masters%20in%20computer%20science%20in%20Canada%20under%2010%20lakh&countries=Canada&degree_level=Master");
  assert.equal(out.arrivalSearch?.label, "Master computer science programmes in Canada");
  assert.ok(TurnResponseSchema.safeParse(out.response).success);
});

test("decide: a name and a phone number leave no trace in the arrival path, the label or the reply", async () => {
  const text = "I am Riya, masters in computer science in Canada, call 9876543210";
  for (const searchText of [null, text]) {
    const out = await student(text, deciding(openIt({ searchText })));
    assert.match(out.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE);
    assert.doesNotMatch(JSON.stringify([out.arrivalSearch, out.response]), /Riya|98765/i);
  }
});

// 22 Dec review: the arrival address and the guest's public link hold no home city, name, phone number or statement about the student.
test("decide: a home city, a name, a phone number or a health statement never reaches the arrival path or the public link; a destination city does", async () => {
  for (const [text, searchText, country, want, never] of [
    ["I am from Delhi, engineering student, want masters in Germany", null, "Germany", "Master engineering programmes in Germany", /Delhi/i],
    ["I live in Jaipur computer science student and I want masters in Canada", null, "Canada", "Master computer science programmes in Canada", /Jaipur/i],
    ["Riya Sharma masters in Canada", "masters in Canada", "Canada", "masters in Canada", /Riya|Sharma/i],
    ["my number 98765/43210 masters in canada", null, "Canada", "Master programmes in Canada", /98765|43210/],
    ["I have epilepsy, MS in CS in UK", "masters in computer science in UK", "United Kingdom", "masters in computer science in UK", /epilepsy/i],
    ["masters in London", null, "United Kingdom", "masters in London in United Kingdom", /\[CITY\]/],
  ] as const) {
    const move = openIt({ searchText, countries: [country] });
    const mine = await student(text, deciding(move));
    assert.match(mine.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE, text);
    assert.equal(new URL(mine.arrivalSearch!.path, "https://www.example.test").searchParams.get("q"), want, text);
    assert.equal(new URL(mine.arrivalSearch!.path, "https://www.example.test").searchParams.get("countries"), country, text);
    assert.doesNotMatch(JSON.stringify([mine.arrivalSearch, mine.response]), never, text);
    const theirs = await visitor(text, deciding(move));
    assert.doesNotMatch(JSON.stringify(theirs.response), never, `guest: ${text}`);
  }
});

test("decide: an unverified session and an Indian-college ask keep today's path; 'answer' stops the word-list switch", async () => {
  assert.equal((await student(CA, { ...deciding(openIt()), blockPortalJourney: true })).arrivalSearch, undefined);
  for (const text of ["btech in computer science in India", "which IIT is best for computer science"]) {
    const out = await student(text, deciding(openIt({ searchText: text, countries: ["India"] })));
    assert.equal(out.arrivalSearch, undefined, text);
    assert.equal(out.response.hostAction, undefined, text);
  }
  assert.ok((await student("i want btech from germany", {})).arrivalSearch, "the word lists switch without a decision");
  assert.equal((await student("i want btech from germany", deciding(dec()))).arrivalSearch, undefined, "and not after the model chose to answer");
});

test("decide: a PathLynks guest gets the public link card and the sign-in choice, and is told that the chat does not follow", async () => {
  const out = await visitor(CA, deciding(openIt()));
  assert.equal(out.response.hostAction, undefined);
  assert.equal(out.arrivalSearch, undefined);
  const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
  assert.match(link, /^https:\/\/www\.vidysea\.com\/search\?q=masters%20in%20computer%20science%20in%20Canada%20under%2010%20lakh&countries=Canada/);
  assert.equal(out.response.signInSuggested, true);
  assert.match(out.response.message ?? "", /does not/);
  assert.match(out.response.message ?? "", /[Ss]ign in/);
  const quiet = await visitor(CA, deciding(openIt()), { invite: false });
  assert.notEqual(quiet.response.signInSuggested, true);
  assert.doesNotMatch(quiet.response.message ?? "", /sign in/i);
  assert.ok(cards(quiet.response.ui).some((c) => c.component === "ToolCard"), "the public link stays");
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): a save to PathLynks. The card names only a university the student named or shortlisted; the tick and the press are the student's.
// ---------------------------------------------------------------------------
const WARNING = "Adding this means your roadmap has to be built again.";
const LIST_ASK = "Add my Vidysea shortlist here";
/** The linked shortlist in the shape the site's signed profile sends it. */
const LISTED = "MSc Computer Science (at: University of Toronto, decision: interested, fit: reach); MSc Data Science (at: McGill University); "
  + "MEng (at: Indian Institute of Science (IISc), fit: match); MSc AI (at: University of Alberta); +2 more; more not shown";
const holding = (value: string, messages: { role: string; text: string }[] = []) => ({ memory: { revision: "r", messages, facts: [{ ...linked, value }] } });
const saving = (picks: string[], over: Partial<DecideOutput> = {}) => dec({ intent: "navigate_steps", move: "save_to_pathlynks", picks, ...over });
type Confirm = { component: string; title?: string; fields?: { label: string; value: string }[]; tickBox?: string; button?: { label: string; action: unknown }; items?: { label: string; ask: string }[] };
const confirmIn = (ui: unknown) => (cards(ui) as Confirm[]).find((c) => c.component === "ConfirmCard");
const chipItems = (ui: unknown) => (cards(ui) as Confirm[]).find((c) => c.component === "Chips")?.items ?? [];

test("save card only for a known name: in the linked shortlist or in the student's own words", async () => {
  for (const [text, picks, extra, name] of [
    ["add University of Toronto to my list here", ["University of Toronto"], {}, "University of Toronto"],
    ["add monash university here please", ["Monash University"], {}, "Monash University"],
    ["add National University of Singapore here", ["National University of Singapore"], {}, "National University of Singapore"],
    ["add the canadian one here", ["university of toronto"], holding(LISTED), "University of Toronto"],
    ["add McGill here", ["McGill"], holding(LISTED), "McGill University"],
    ["add the first and the IISc one here", ["Oxford Brookes University", "Indian Institute of Science (IISc)"], holding(LISTED), "Indian Institute of Science (IISc)"],
    ["add it here", ["University A"], holding(linked.value), "University A"],
    ["add it here", ["University of Bonn"], holding("programme name: MSc Physics, university name: University of Bonn, verification status: verified, application started: false"), "University of Bonn"],
    ["yes add that one here", ["University of Leeds"], { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "tell me about University of Leeds" }, { role: "assistant", text: "It is in England." }] } }, "University of Leeds"],
  ] as const) {
    const out = await student(text, deciding(saving([...picks])), extra);
    const card = confirmIn(out.response.ui);
    assert.ok(card, text);
    assert.deepEqual(card.fields, [{ label: "University", value: name }], text);
    assert.deepEqual(card.button?.action, { type: "act", id: "pl.university.add", inputs: { university_name: name } }, text);
    assert.equal(card.tickBox, WARNING);
    assert.equal(out.response.message, WARNING);
    assert.equal(out.response.hostAction, undefined);
    assert.ok(TurnResponseSchema.safeParse(out.response).success);
  }
  // Anything else gets no card: a name nobody gave, a word that is no name, a country, a subject, a programme of the list, a name the list holds twice.
  const twice = "MSc (at: University of Toronto); MBA (at: Toronto Metropolitan University)";
  for (const [text, picks, extra] of [
    ["add a university here", ["Harvard University"], {}], ["add a university here", ["university"], {}], ["add my shortlist here", ["my shortlist"], {}],
    ["add a university in Canada here", ["university in Canada"], {}], ["add Canada here", ["Canada"], {}], ["add computer science here", ["computer science"], {}],
    ["add Data Science here", ["Data Science"], holding(LISTED)], ["add Toronto here", ["Toronto"], holding(twice)], ["add one here", [], holding(LISTED)],
    ["add it here", ["University of Oxford"], { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "which one?" }, { role: "assistant", text: "University of Oxford is one." }] } }],
  ] as const) {
    const out = await student(text, deciding(saving([...picks])), extra);
    assert.equal(confirmIn(out.response.ui), undefined, text);
    assert.match(out.response.message ?? "", /Which university should be added/, text);
    assert.equal((out.response.message ?? "").split("?").length - 1, 1, text);
  }
});

test("save: without a name it asks which one, with up to three names of the linked shortlist; a pressed chip brings the card, with no decide call", async () => {
  // The model may also name the shortlist reader: the ask is still a save.
  for (const [ask, over] of [["add my shortlist here", deciding(saving([], { readers: ["vidysea_shortlisted_programmes"] }))], [LIST_ASK, deciding(dec())]] as const) {
    const out = await student(ask, over, holding(LISTED));
    assert.deepEqual(chipItems(out.response.ui).map((c) => c.label), ["University of Toronto", "McGill University", "Indian Institute of Science (IISc)"], ask);
    assert.equal(confirmIn(out.response.ui), undefined);
    for (const chip of chipItems(out.response.ui)) {
      const seen: unknown[] = [];
      const pressed = await student(chip.ask, deciding(dec(), seen), holding(LISTED));
      assert.equal(confirmIn(pressed.response.ui)?.fields?.[0]?.value, chip.label);
      assert.equal(seen.length, 0, "the chip says what it does");
    }
  }
  // The two names a word fits come first.
  const near = await student("add Toronto here", deciding(saving(["Toronto"])), holding("MA (at: McGill University); MA (at: University of Bonn); MA (at: University of Leeds); MA (at: University of Toronto); MA (at: Toronto Metropolitan University)"));
  assert.deepEqual(chipItems(near.response.ui).map((c) => c.label), ["University of Toronto", "Toronto Metropolitan University", "McGill University"]);
  // No list, a cut row, a list from another source, or one with a link in it: no names from it.
  const facts = (fact: Record<string, string>) => ({ memory: { revision: "r", messages: [], facts: [{ ...linked, ...fact }] } });
  for (const extra of [{}, facts({ value: "MSc (at: University of Tor..." }), facts({ value: LISTED, source: "student-confirmed" }), facts({ value: "MSc (at: University of Bonn https://untrusted.example)" }), facts({ value: "Private Programme" })]) {
    const out = await student(LIST_ASK, deciding(dec()), extra);
    assert.deepEqual(chipItems(out.response.ui), []);
    assert.equal(confirmIn(out.response.ui), undefined);
    assert.match(out.response.message ?? "", /Which university should be added/);
    assert.match(out.response.message ?? "", /can be seen here/);
  }
});

test("save: Hindi and Hinglish asks get the warning, the card and the question in their own language", async () => {
  const reads = (lang: "hi" | "hi-Latn"): Partial<StudentGraphDeps> => ({ detectLanguage: async () => ({ lang, script: lang === "hi" ? "devanagari" : "latin", confidence: 1, source: "model" }) as never });
  for (const [lang, ask, warning, question] of [
    ["hi", "मेरी शॉर्टलिस्ट यहाँ जोड़ दो", "इसे जोड़ने पर आपका रोडमैप दोबारा बनाना पड़ेगा।", /कौन सी यूनिवर्सिटी/],
    ["hi-Latn", "mujhe apni shortlist yahan add karni hai", "Isse jodne par aapka roadmap dobara banana padega.", /Kaun si university/],
  ] as const) {
    const named = await student(`${ask} University of Toronto`, { ...deciding(saving(["University of Toronto"])), ...reads(lang) });
    assert.deepEqual([named.response.message, confirmIn(named.response.ui)?.tickBox], [warning, warning]);
    const asked = await student(ask, { ...deciding(saving([])), ...reads(lang) }, holding(LISTED));
    assert.match(asked.response.message ?? "", question);
    // The chip was written in that language, so its card is too, whatever the detector makes of a university name in Latin letters.
    const pressed = await student(chipItems(asked.response.ui)[0]!.ask, deciding(dec()), holding(LISTED));
    assert.equal(confirmIn(pressed.response.ui)?.fields?.[0]?.value, "University of Toronto");
    assert.deepEqual([pressed.response.message, pressed.replyLang], [warning, lang]);
  }
});

test("save: asked as 'my PathLynks' it is a save, not a read of the profile; a read stays a read", async () => {
  const text = "Add the University of Alberta to my PathLynks";
  assert.equal(confirmIn((await student(text, deciding(saving(["University of Alberta"])))).response.ui)?.fields?.[0]?.value, "University of Alberta");
  const today = await student(text, {});
  const read = await student(text, deciding(dec()));
  assert.deepEqual([read.selectedTool, read.response.message], [today.selectedTool, today.response.message]);
  const blocked = await student(text, { ...deciding(saving(["University of Alberta"])), blockPortalJourney: true });
  assert.deepEqual([blocked.selectedTool, blocked.response.message], [today.selectedTool, (await student(text, { blockPortalJourney: true })).response.message]);
});

test("save: on Vidysea it is the switch to PathLynks and says it is added there; never a card that would write", async () => {
  const out = await student("save University of Toronto in PathLynks", deciding(saving(["University of Toronto"])), {}, vy);
  assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch");
  const go = out.response.ui?.[1].updateComponents.components.find((c) => c.component === "Button");
  assert.deepEqual(go?.component === "Button" && go.action, { event: { name: "vc_switch", context: { destination: "pl_dashboard" } } });
  assert.match(out.response.message ?? "", /added .*on PathLynks itself/);
  assert.equal(confirmIn(out.response.ui), undefined);
  assert.equal(out.response.hostAction, undefined);
});

test("save: an unverified session, a guest and the older modes get no save card", async () => {
  const text = "add University of Toronto to my list here", save = deciding(saving(["University of Toronto"]));
  for (const tenant of [pl, vy]) {
    const blocked = await student(text, { ...save, blockPortalJourney: true }, holding(LISTED), tenant);
    assert.equal(confirmIn(blocked.response.ui), undefined, tenant);
    assert.notEqual(blocked.response.ui?.[0].createSurface.surfaceId, "vc_switch", tenant);
  }
  const guest = await visitor("add University of Toronto to my list here", save);
  assert.equal(confirmIn(guest.response.ui), undefined);
  assert.equal(guest.response.signInSuggested, true);
  assert.match(guest.response.message ?? "", /saving need you to sign in first/);
  const quiet = await visitor("add University of Toronto to my list here", save, { invite: false });
  assert.equal(confirmIn(quiet.response.ui), undefined);
  assert.notEqual(quiet.response.signInSuggested, true);
  for (const ask of [text, LIST_ASK]) {
    const today = await student(ask, {}, holding(LISTED));
    for (const mode of ["shadow", "off"]) {
      const old = await student(ask, { understand: { ...save.understand!, env: { VC_UNDERSTAND_MODE: mode } } }, holding(LISTED));
      assert.deepEqual(old.response, today.response, `${mode}: ${ask}`);
      assert.equal(confirmIn(old.response.ui), undefined);
    }
  }
});

test("save: stress words come before the save", async () => {
  const out = await student("I am so stressed, just add University of Toronto here", deciding(saving(["University of Toronto"])));
  assert.equal(confirmIn(out.response.ui), undefined);
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): "take me back to PathLynks" is asked by meaning, in any words, on either site.
// ---------------------------------------------------------------------------
const switching = (over: Partial<DecideOutput> = {}) => dec({ intent: "navigate_steps", move: "switch_site", ...over });
const goesTo = (ui: unknown) => (cards(ui) as { component: string; action?: { event?: { context?: { destination?: string } } } }[]).find((c) => c.component === "Button")?.action?.event?.context?.destination;

test("switch site: the student is offered the other site in any words, on both sites; nothing opens by itself", async () => {
  for (const [tenant, text, over, dest, site] of [
    [vy, "take me to where my career plan is", {}, "pl_dashboard", "PathLynks"],
    [vy, "I want to return to PathLynks now", { intent: "off_topic" }, "pl_dashboard", "PathLynks"],
    [vy, "mujhe PathLynks par wapas jana hai", { lang: "hinglish", readers: ["pathlynks_profile"] }, "pl_dashboard", "PathLynks"],
    [vy, "वापस PathLynks ले चलो", { lang: "hi" }, "pl_dashboard", "PathLynks"],
    [pl, "Vidysea par wapas le chalo", { lang: "hinglish" }, "vy_dashboard", "Vidysea"],
    [vy, "send me to PathLynks", {}, "pl_dashboard", "PathLynks"],
    [vy, "मुझे पाथलिंक्स चाहिए", { lang: "hi" }, "pl_dashboard", "PathLynks"],
    [pl, "I want to see Vidysea", {}, "vy_dashboard", "Vidysea"],
    [pl, "Vidysea pe bhejo", { lang: "hinglish", readers: ["pathlynks_profile"] }, "vy_dashboard", "Vidysea"],
  ] as const) {
    const out = await student(text, deciding(switching(over as Partial<DecideOutput>)), {}, tenant);
    assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch", text);
    assert.equal(goesTo(out.response.ui), dest, text);
    assert.ok((out.response.message ?? "").includes(site), text);
    assert.equal(out.response.hostAction, undefined, text);
    assert.equal(out.arrivalSearch, undefined, text);
    assert.ok(TurnResponseSchema.safeParse(out.response).success, text);
  }
  assert.match((await student("वापस PathLynks ले चलो", deciding(switching({ lang: "hi" })), {}, vy)).response.message ?? "", /[\u0900-\u097F]/u);
});

test("switch site: a wrong pick of the model for a text that asks to go nowhere makes no card", async () => {
  for (const [tenant, text, over] of [[vy, "save my shortlist to PathLynks", {}], [vy, "show my PathLynks profile", { readers: ["pathlynks_profile"] }], [pl, "which course is cheapest", {}], [pl, "hello", { intent: "off_topic" }],
    [pl, "मेरा शहर जयपुर है", { lang: "hi" }]] as const) {
    const out = await student(text, deciding(switching(over as Partial<DecideOutput>)), {}, tenant);
    assert.notEqual(goesTo(out.response.ui), tenant === vy ? "pl_dashboard" : "vy_dashboard", text);
  }
});

test("switch site: a text that names only the site it is on is told so, and the other site is still offered", async () => {
  for (const [tenant, text, here, dest] of [[pl, "take me to the PathLynks site please", "PathLynks", "vy_dashboard"], [vy, "Vidysea se bahar le chalo", "Vidysea", "pl_dashboard"]] as const) {
    const out = await student(text, deciding(switching()), {}, tenant);
    assert.match(out.response.message ?? "", new RegExp(`(?:You are on|Aap abhi) ${here}`), text);
    assert.equal(goesTo(out.response.ui), dest, text);
  }
});

test("switch to Vidysea: the topic of the talk goes along, as closed-list words only", async () => {
  const talked = (...turns: [string, string?][]) => ({ memory: { revision: "r", facts: [], messages: turns.flatMap(([q, a]) => [{ role: "user", text: q }, { role: "assistant", text: a ?? "Here is what I found." }]) } });
  const go = async (memory: Record<string, unknown>, text = "take me to the site for studying abroad", tenant: string = pl) => await student(text, deciding(switching()), memory, tenant);
  for (const [memory, label, countries] of [
    // Two countries side by side, the field said a turn earlier or later.
    [talked(["Should I choose Canada or Ireland for a masters in data science?"], ["which one is cheaper?"]), "Master data science programmes in Canada and Ireland", "Canada|Ireland"],
    // One country only, its field in another turn, a small-talk turn between.
    [talked(["I want to do a bachelors in computer science"], ["maybe in Germany"], ["thank you"]), "Bachelor computer science programmes in Germany", "Germany"],
    // The newest field and country win.
    [talked(["show me bachelors in law in Canada"], ["no, I want a masters in data science in Ireland"]), "Master data science programmes in Ireland", "Ireland"],
    [talked(["documents for a master's in Germany?"]), "Master programmes in Germany", "Germany"],
    // 23 Dec review: Hindi level words, and another person said beside the student's own wish.
    [talked(["मुझे जर्मनी में मास्टर्स करना है"]), "Master programmes in Germany", "Germany"],
    [talked(["I want a masters in data science in Ireland, my brother is there already"]), "Master data science programmes in Ireland", "Ireland"],
    [talked(["my parents want me to do a masters in Canada"]), "Master programmes in Canada", "Canada"],
    // A homework question or a disliked subject does not take over the field; a new field with the wish does.
    [talked(["I want a masters in data science in Canada"], ["explain photosynthesis for my biology homework"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want a masters in data science in Canada"], ["what is machine learning"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want a masters in data science in Canada"], ["I hate physics, never physics"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want to do a masters in Canada"], ["computer science"]), "Master computer science programmes in Canada", "Canada"],
    [talked(["masters in Canada"], ["Canada ke bajay Ireland mein masters karna hai"]), "Master programmes in Ireland", "Ireland"],
    [talked(["masters in Canada"], ["I am from Delhi, masters in Germany"]), "Master programmes in Germany", "Germany"],
    // Turning down one country keeps the rest of the talk.
    [talked(["I want a masters in data science in Canada or Ireland"], ["I don't want to study in Canada"]), "Master data science programmes in Ireland", "Ireland"],
  ] as const) {
    for (const text of ["take me to the site for studying abroad", "Switch to Vidysea"]) {
      const out = await go(memory, text);
      assert.equal(goesTo(out.response.ui), "vy_dashboard", text);
      assert.equal(out.arrivalSearch?.talk, true, `${text}: ${label}`);
      assert.equal(out.arrivalSearch?.label, label, text);
      const path = out.arrivalSearch?.path ?? "";
      assert.match(path, SITE_SEARCH_PATH_RE);
      assert.equal(new URLSearchParams(path.split("?")[1]).get("countries"), countries, text);
      assert.equal(new URLSearchParams(path.split("?")[1]).get("q"), label, "the student's own sentence never crosses");
    }
  }
});

test("switch to Vidysea: nothing goes along without a study topic, after a crisis, for India, or from Vidysea", async () => {
  const talked = (...turns: string[]) => ({ memory: { revision: "r", facts: [], messages: turns.flatMap((q) => [{ role: "user", text: q }, { role: "assistant", text: "Here is what I found." }]) } });
  for (const memory of [
    talked(), talked("hi", "show my report"), talked("I like physics"), talked("my father works in Canada"),
    talked("bachelors in engineering colleges in India"),
    talked("I want a masters in data science in Canada", "I want to kill myself"),
    // 23 Dec review: another person's study is not the student's topic, and a later "no" to going abroad drops it.
    talked("my brother studies masters in Canada"), talked("my cousin did a bachelors in Germany, I like physics"),
    talked("मेरा भाई कनाडा में मास्टर्स कर रहा है"),
    talked("I want a masters in data science in Canada", "actually I don't want to go abroad"),
    talked("I want a masters in data science in Canada", "mujhe videsh nahi jana"),
    // 23 Dec review B: a refused country, a move to India or a refused subject is not offered.
    talked("I want a masters in data science in Canada", "I am not interested in Canada anymore"),
    talked("masters in Canada", "I dropped the idea of Canada"), talked("masters in Canada", "Canada is no longer an option"),
    talked("masters in Canada", "I can't afford Canada"), talked("masters in Canada", "Canada ka plan cancel"),
    talked("masters in Canada", "no, not Canada. what is your suggestion?"),
    talked("masters in Canada", "actually I want to do it in India"), talked("masters in Canada", "India me hi padhna hai mujhe"),
    talked("masters in Canada", "now show me colleges in Delhi for masters"),
    talked("masters in Canada", "not anymore Canada"), talked("masters in Canada", "I changed my mind about Canada"), talked("masters in Canada", "sab chhod dena chahta hu"),
    // The reply that pointed at help resets the talk, whatever the question looked like.
    { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "I want a masters in data science in Canada" }, { role: "assistant", text: "Sure." }, { role: "user", text: "ok" }, { role: "assistant", text: "Please call Tele-MANAS on 14416." }] } },
  ]) for (const text of ["take me to the site for studying abroad", "Switch to Vidysea"]) {
    const out = await student(text, deciding(switching()), memory, pl);
    assert.equal(out.arrivalSearch, undefined, JSON.stringify(memory));
  }
  for (const text of ["take me to where my career plan is", "Switch to PathLynks"]) {
    const back = await student(text, deciding(switching()), talked("I want a masters in data science in Canada"), vy);
    assert.equal(goesTo(back.response.ui), "pl_dashboard");
    assert.equal(back.arrivalSearch, undefined, "only PathLynks leaves a note");
  }
  const list = await student("Open my shortlist on Vidysea", deciding(switching()), talked("I want a masters in data science in Canada"), pl);
  assert.equal(goesTo(list.response.ui), "vy_shortlist");
  assert.equal(list.arrivalSearch, undefined, "the student asked for one page there");
});

test("switch site: an unverified session and a stressed student get no card", async () => {
  const blocked = await student("take me back to my career plan site", { ...deciding(switching()), blockPortalJourney: true }, {}, vy);
  assert.equal(blocked.response.ui, undefined);
  assert.match(blocked.response.message ?? "", /sign in again/);
  const low = await student("I feel hopeless, take me back to PathLynks", deciding(switching()), {}, vy);
  assert.notEqual(low.response.ui?.[0].createSurface.surfaceId, "vc_switch");
});

test("switch site: a guest gets the open page of the other site as a card and is told that the chat does not go along", async () => {
  for (const [partner, text, host, site] of [[vy, "take me back to PathLynks", "preprodpathlynks.vidysea.com", "PathLynks"], [pl, "take me to the site for studying abroad", "vidysea.com", "Vidysea"]] as const) {
    const out = await visitor(text, deciding(switching()), { publicPartner: partner });
    const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
    assert.ok(link !== "" && new URL(link).hostname.endsWith(host), `${text}: ${link}`);
    assert.ok((out.response.message ?? "").includes(site) && /does not/.test(out.response.message ?? ""), text);
    assert.equal(out.response.signInSuggested, true, text);
    assert.notEqual(out.response.ui?.[0].createSurface.surfaceId, "vc_switch", text);
    const quiet = await visitor(text, deciding(switching()), { publicPartner: partner, invite: false });
    assert.notEqual(quiet.response.signInSuggested, true, text);
    assert.doesNotMatch(quiet.response.message ?? "", /sign in/i, text);
  }
});

test("switch site: a guest whose ask the privacy judge calls site help still gets the card; other site questions keep the site's own answer", async () => {
  const siteHelpJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "site_help", masked: q, reason: "site_question" } as T;
  } } };
  for (const [partner, text, lang, host, said] of [
    [vy, "take me back to PathLynks", "en", "preprodpathlynks.vidysea.com", /does not move there/],
    [pl, "Vidysea par le chalo", "hinglish", "vidysea.com", /saath nahi jaati/],
    [pl, "मुझे Vidysea पर ले चलो", "hi", "vidysea.com", /साथ नहीं जाती/],
  ] as const) {
    const out = await visitor(text, { ...deciding(switching({ lang })), guestPrivacyJudge: siteHelpJudge }, { publicPartner: partner });
    const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
    assert.ok(link !== "" && new URL(link).hostname.endsWith(host), `${text}: ${link}`);
    assert.match(out.response.message ?? "", said, text);
  }
  // The move decided is not a change of site, no going word, or a phone number in the text: the reply is the site help of before.
  for (const [text, over] of [["how do I open the PathLynks career library?", { move: "answer" }], ["how do I open the PathLynks career library?", { move: "open_page", searchText: "career library" }],
    ["what is PathLynks?", {}], ["take me to PathLynks, my number is 98765 43210", {}]] as const) {
    const out = await visitor(text, { ...deciding(switching(over as Partial<DecideOutput>)), guestPrivacyJudge: siteHelpJudge }, { publicPartner: vy });
    assert.doesNotMatch(out.response.message ?? "", /does not move there/, text);
    assert.match(out.response.message ?? "", /PathLynks/, text);
  }
  // The judge masked something in it: the raw text goes to no further model.
  const asked: unknown[] = [];
  const watching = deciding(switching(), asked);
  for (const masked of ["[name] says take me back to PathLynks", ""]) { // an empty mask is no answer about the text, so it counts as masked
    const masking = { provider: { ...siteHelpJudge.provider, generate: async <T,>(): Promise<T> => ({ verdict: "site_help", masked, reason: "masked_name" }) as T } };
    const out = await visitor("Kavya says take me back to PathLynks", { ...watching, guestPrivacyJudge: masking }, { publicPartner: vy });
    assert.deepEqual(asked, [], masked);
    assert.doesNotMatch(out.response.message ?? "", /does not move there/, masked);
  }
  // The safety screen holds this reply too: nothing is offered when it says "possible".
  const screened = await visitor("take me back to PathLynks", { ...deciding(switching()), guestPrivacyJudge: siteHelpJudge, safetyScreen: { anonymous: "no_source", provider: {
    kind: "mock", model: "synthetic", generate: async <T,>() => ({ severity: "high", likelyBenign: false, rationale: "test" } as T) } } }, { publicPartner: vy });
  assert.equal(screened.response.ui, undefined);
  assert.doesNotMatch(screened.response.message ?? "", /does not move there/);
});

test("switch site: the plain 'back to' words need no model, on both sites", () => {
  for (const lead of ["take me back to ", "go back to ", "switch back to ", "please take me back to "]) {
    assert.deepEqual(portalJourney(vy, `${lead}PathLynks.`), { kind: "switch", destination: "pl_dashboard", read: false }, lead);
    assert.deepEqual(portalJourney(pl, `${lead}Vidysea`), { kind: "switch", destination: "vy_dashboard", read: false }, lead);
    assert.equal(portalJourney(vy, `${lead}Vidysea`), undefined, lead);
  }
  assert.equal(portalJourney(vy, "take me back to PathLynks and delete my list"), undefined);
});

// ---------------------------------------------------------------------------
// 23 Dec (live on Vidysea dev, signed in): "add MSc Computer Science at University of Toronto to my shortlist" was told to switch to PathLynks. On Vidysea the
// shortlist is Vidysea's own: the site's search finds the programme, the card's Shortlist button is pressed by the student, and nothing is saved before that.
// ---------------------------------------------------------------------------
const hex = (n: number) => String(n).padStart(24, "a");
const course = (n: number, course_name: string) => ({ course_id: hex(n), course_name, course_slug: `c-${n}` });
const FOUND = { data: { total: 40, universities: [
  { id: hex(1), name: "University of Toronto", city: "Toronto", country: "Canada", slug: "u-1", courses: [course(11, "Master of Science in Computer Science"), course(12, "Bachelor of Science in Computer Science"), course(13, "Master of Science in Applied Computing")] },
  { id: hex(2), name: "Technical University of Munich", city: "Munich", country: "Germany", courses: [course(21, "Master of Science in Informatics"), course(22, "Master of Science in Data Science")] },
  { id: hex(3), name: "McGill University", city: "Montreal", country: "Canada", courses: [course(31, "Master of Science in Computer Science"), course(32, "Master of Business Administration (MBA)")] },
  { id: hex(4), name: "York University", city: "Toronto", country: "Canada", courses: [course(41, "Master of Science in Computer Science")] },
  { id: hex(5), name: "University of Alberta", city: "Edmonton", country: "Canada", courses: [course(51, "Master of Science in Computer Science")] },
] } };
const ADD = "add MSc Computer Science at University of Toronto to my shortlist";
const adding = (searchText: string | null, over: Partial<DecideOutput> = {}) => dec({ intent: "navigate_steps", move: "add_to_shortlist" as DecideOutput["move"], searchText, ...over });
/** Vidysea with its search: what was asked of it, and its answer. */
const vySite = (body: unknown = FOUND) => {
  const asked: string[] = [];
  return { asked, deps: { siteSearchTenants: [vy], siteSearch: { search: async (s: { url: string }) => { asked.push(decodeURIComponent(s.url)); if (body instanceof Error) throw body; return body; } } } as unknown as Partial<StudentGraphDeps> };
};
const mine = (value: string) => ({ memory: { revision: "r", messages: [], facts: [{ key: "shortlist", source: "vidysea", value }] } });
const picksIn = (ui: unknown) => (cards(ui) as Confirm[]).filter((c) => c.component === "ConfirmCard");
const actOf = (c: Confirm | undefined) => c?.button?.action as { type: string; id: string; inputs: Record<string, string> } | undefined;
const searchCard = (ui: unknown) => cards(ui).find((c) => c.component === "ToolCard" && (c.open?.href ?? "").includes("/search?q="));
const SAYS_ADDED = /(?:has been|have been|was|is now|successfully) (?:added|saved|shortlisted)|I(?:'ve| have)? added|jod diya|add kar diya|जोड़ दिया/i;

test("shortlist: 'add <programme> at <university>' on Vidysea shows that programme with its Shortlist button, in three languages, whatever the model read", async () => {
  for (const [text, decided] of [
    [ADD, adding("MSc Computer Science University of Toronto", { picks: ["University of Toronto"] })],
    [ADD, saving(["University of Toronto"])], // the live defect: read as a save to PathLynks
    [ADD, dec()], [ADD, dec({ intent: "off_topic" })], [ADD, undefined],
    ["please save MS in Computer Science, University of Toronto to my Vidysea shortlist", adding("MS in Computer Science University of Toronto")],
    ["put computer science masters of University of Toronto on my list", adding("computer science masters University of Toronto")],
    ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", adding("MSc Computer Science University of Toronto", { lang: "hinglish" })],
    ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", undefined],
    ["मेरी शॉर्टलिस्ट में यूनिवर्सिटी ऑफ टोरंटो का एमएससी कंप्यूटर साइंस जोड़ दो", adding("MSc Computer Science University of Toronto", { lang: "hi" })],
    ["University of Toronto का MSc Computer Science मेरी शॉर्टलिस्ट में जोड़ो", dec({ lang: "hi" })],
    ["add the MSc Computer Science at University of Toronto I saw in PathLynks to my shortlist", adding("MSc Computer Science University of Toronto")],
  ] as const) {
    const site = vySite();
    const out = await student(text, { ...site.deps, ...(decided ? deciding(decided) : {}) }, {}, vy);
    const label = `${text} (${decided?.move ?? "no decision"})`;
    const picked = picksIn(out.response.ui);
    assert.equal(picked.length, 1, `${label}: ${out.response.message}`);
    assert.deepEqual(actOf(picked[0]), { type: "act", id: "shortlist.add", inputs: { programme_id: hex(11), university_id: hex(1), programme_name: "Master of Science in Computer Science", university_name: "University of Toronto" } }, label);
    assert.ok(picked[0]!.tickBox, label);
    assert.ok(picked[0]!.fields?.some((f) => f.value === "University of Toronto"), label);
    assert.equal(out.response.hostAction, undefined, label);
    assert.doesNotMatch(JSON.stringify(out.response.ui), /vc_switch/, label);
    assert.doesNotMatch(out.response.message ?? "", /PathLynks/, label);
    assert.doesNotMatch(out.response.message ?? "", SAYS_ADDED, label);
    assert.doesNotMatch(out.response.message ?? "", /a{10}/, label);
    assert.equal(/\p{Script=Devanagari}/u.test(out.response.message ?? ""), /\p{Script=Devanagari}/u.test(text), label);
    assert.equal(site.asked.length, 1, label);
    assert.ok(TurnResponseSchema.safeParse(out.response).success, label);
  }
});

test("shortlist: several programmes fit: three at most, each with its own tick and press; the level and the university stay the student's", async () => {
  const site = vySite();
  const many = await student("add MSc Computer Science in Canada to my shortlist", { ...site.deps, ...deciding(adding("MSc Computer Science in Canada", { countries: ["Canada"] })) }, {}, vy);
  assert.deepEqual(picksIn(many.response.ui).map((c) => actOf(c)?.inputs["programme_id"]), [hex(11), hex(31), hex(41)]);
  assert.ok(picksIn(many.response.ui).every((c) => c.tickBox));
  assert.ok(searchCard(many.response.ui), "the whole search is one press away");
  assert.ok(TurnResponseSchema.safeParse(many.response).success);
  const uni = await student("add University of Toronto to my shortlist", { ...vySite().deps, ...deciding(adding("University of Toronto")) }, {}, vy);
  assert.deepEqual(picksIn(uni.response.ui).map((c) => actOf(c)?.inputs["university_name"]), ["University of Toronto", "University of Toronto", "University of Toronto"]);
  // The decide call gave no search words: the university the student named is still looked up.
  const picked = await student("save University of Toronto please", { ...vySite().deps, ...deciding(saving(["University of Toronto"])) }, {}, vy);
  assert.deepEqual(picksIn(picked.response.ui).map((c) => actOf(c)?.inputs["university_id"]), [hex(1), hex(1), hex(1)]);
  for (const [text, want] of [["add BSc Computer Science at University of Toronto to my shortlist", [hex(12)]], ["add data science at TU Munich to my shortlist", [hex(22)]], ["add MBA at McGill to my shortlist", [hex(32)]]] as const) {
    const out = await student(text, { ...vySite().deps, ...deciding(adding(text.replace(/^add | to my shortlist$/g, ""))) }, {}, vy);
    assert.deepEqual(picksIn(out.response.ui).map((c) => actOf(c)?.inputs["programme_id"]), want, text);
  }
});

test("shortlist: a slow search still finds the programme: this look-up waits longer than an answer does, and never past what is left of the turn", async () => {
  const decided = deciding(adding("MSc Computer Science University of Toronto"));
  for (const [left, wait] of [[undefined, 10_000], [30_000, 10_000], [7_000, 6_000], [4_000, undefined]] as const) {
    const waits: (number | undefined)[] = [];
    const site = { siteSearchTenants: [vy], siteSearch: { search: async (_s: unknown, o?: { timeoutMs?: number }) => { waits.push(o?.timeoutMs); return FOUND; } } } as unknown as Partial<StudentGraphDeps>;
    const out = await student(ADD, { ...site, ...decided }, {}, vy, left === undefined ? undefined : { remainingMs: () => left });
    assert.deepEqual(waits, wait === undefined ? [] : [wait], String(left));
    assert.equal(picksIn(out.response.ui).length, wait === undefined ? 0 : 1, String(left));
  }
});

test("shortlist: no match, no answer of the search and no name each say so; the search is offered and nothing is invented", async () => {
  const asks = "add MSc Marine Biology at University of Toronto to my shortlist", decided = deciding(adding("MSc Marine Biology University of Toronto"));
  const none = await student(asks, { ...vySite().deps, ...decided }, {}, vy);
  assert.equal(picksIn(none.response.ui).length, 0);
  assert.match(none.response.message ?? "", /could not find/i);
  assert.ok(searchCard(none.response.ui));
  for (const body of [new Error("down"), {}, null, "x"]) {
    const down = await student(asks, { ...vySite(body).deps, ...decided }, {}, vy);
    assert.equal(picksIn(down.response.ui).length, 0);
    assert.match(down.response.message ?? "", /did not answer/i);
    assert.match(down.response.message ?? "", /nothing (?:has been|was) added/i);
    assert.ok(searchCard(down.response.ui));
  }
  for (const [text, over] of [["add it to my shortlist", adding(null, { refersTo: "last_answer" })], ["add a good one to my shortlist", adding("MSc Data Science Technical University of Munich")], ["isko meri shortlist mein add karo", adding(null, { lang: "hinglish" })],
    ["इसे मेरी शॉर्टलिस्ट में जोड़ दो", adding("MSc Data Science Technical University of Munich", { lang: "hi" })]] as const) {
    const site = vySite();
    const out = await student(text, { ...site.deps, ...deciding(over) }, {}, vy);
    assert.equal(picksIn(out.response.ui).length, 0, text);
    assert.match(out.response.message ?? "", /which programme|kaun sa programme|कौन सा कोर्स/i, text);
    assert.deepEqual(site.asked, [], text);
  }
  // "Add the second one": the name stands in the chat's own last reply.
  const back = await student("add the second one to my shortlist", { ...vySite().deps, ...deciding(adding("Data Science Technical University of Munich", { refersTo: "last_answer" })) },
    { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "masters in Germany" }, { role: "assistant", text: "1. Informatics at Technical University of Munich. 2. Data Science at Technical University of Munich." }] } }, vy);
  assert.deepEqual(picksIn(back.response.ui).map((c) => actOf(c)?.inputs["programme_id"]), [hex(22)]);
});

test("shortlist: a programme that is on the list already is said so, with no button to add it again", async () => {
  const list = "Master of Science in Computer Science (at: University of Toronto, decision: interested, fit: reach); MBA (at: McGill University)";
  for (const [text, decided, said] of [[ADD, adding("MSc Computer Science University of Toronto"), /already on your Vidysea shortlist/i], ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", undefined, /pehle se/i],
    ["University of Toronto का MSc Computer Science मेरी शॉर्टलिस्ट में जोड़ो", dec({ lang: "hi" }), /पहले से/]] as const) {
    const out = await student(text, { ...vySite().deps, ...(decided ? deciding(decided) : {}) }, mine(list), vy);
    assert.equal(picksIn(out.response.ui).length, 0, text);
    assert.match(out.response.message ?? "", said, text);
    assert.ok((out.response.message ?? "").includes("Master of Science in Computer Science"), text);
  }
  // Also when the search does not answer: the list itself knows it.
  const down = await student(ADD, { ...vySite(new Error("down")).deps, ...deciding(adding("MSc Computer Science University of Toronto")) }, mine(list), vy);
  assert.match(down.response.message ?? "", /already on your Vidysea shortlist/i);
  // Another one of the matches is on the list: the rest can still be added.
  const rest = await student("add MSc Computer Science in Canada to my shortlist", { ...vySite().deps, ...deciding(adding("MSc Computer Science in Canada", { countries: ["Canada"] })) }, mine(list), vy);
  assert.ok(!picksIn(rest.response.ui).some((c) => actOf(c)?.inputs["programme_id"] === hex(11)));
  assert.ok(picksIn(rest.response.ui).length > 0);
  assert.match(rest.response.message ?? "", /already on your Vidysea shortlist/i);
});

test("shortlist: a guest is asked to sign in in one sentence and keeps the search; no card that saves", async () => {
  for (const [text, over, signIn] of [[ADD, adding("MSc Computer Science University of Toronto"), /sign in/i], ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", adding("MSc Computer Science University of Toronto", { lang: "hinglish" }), /sign in/i],
    ["University of Toronto का MSc Computer Science मेरी शॉर्टलिस्ट में जोड़ो", dec({ lang: "hi" }), /साइन इन/], ["save MSc Computer Science at University of Toronto", saving(["University of Toronto"], { searchText: "MSc Computer Science University of Toronto" }), /sign in/i]] as const) {
    const site = vySite();
    const out = await visitor(text, { ...site.deps, ...deciding(over) }, { publicPartner: vy });
    assert.equal(out.response.state, "ok", `${text}: ${out.response.message}`);
    assert.equal(picksIn(out.response.ui).length, 0, text);
    assert.match(out.response.message ?? "", signIn, text);
    assert.equal((out.response.message ?? "").split(/[.!?।](?:\s|$)/u).filter((x) => x.trim() !== "").length, 1, text);
    assert.ok(searchCard(out.response.ui), text);
    assert.equal(out.response.signInSuggested, true, text);
    assert.equal(out.response.hostAction, undefined, text);
    assert.deepEqual(site.asked, [], text);
    const quiet = await visitor(text, { ...vySite().deps, ...deciding(over) }, { publicPartner: vy, invite: false });
    assert.notEqual(quiet.response.signInSuggested, true, text);
  }
});

test("shortlist: a guest's ask that names a person gives the search no name, and one with a phone number keeps the personal-details line", async () => {
  for (const text of ["add MSc Computer Science for my friend Rahul Sharma to my shortlist", "Rahul Sharma ka MSc Computer Science meri shortlist mein add karo"]) {
    const out = await visitor(text, vySite().deps, { publicPartner: vy });
    assert.doesNotMatch(JSON.stringify(out.response), /Rahul|Sharma/i, text);
    assert.equal(picksIn(out.response.ui).length, 0, text);
  }
  const phone = await visitor("my number is 98765 43210, add MSc Computer Science at University of Toronto to my shortlist", vySite().deps, { publicPartner: vy });
  assert.equal(phone.response.state, "sign_in_required");
  assert.doesNotMatch(JSON.stringify(phone.response), /98765/);
});

test("shortlist: PathLynks keeps its own path: named on Vidysea it is the switch, on PathLynks itself the ask first; a blocked or stressed turn gets no card", async () => {
  for (const [text, over] of [["add University of Toronto to my PathLynks list", adding("University of Toronto")], ["send University of Toronto to PathLynks", saving(["University of Toronto"])], ["University of Toronto ko PathLynks mein add karo", adding("University of Toronto", { lang: "hinglish" })]] as const) {
    const site = vySite();
    const out = await student(text, { ...site.deps, ...deciding(over) }, {}, vy);
    assert.equal(goesTo(out.response.ui), "pl_dashboard", text);
    assert.deepEqual(site.asked, [], text);
  }
  const here = await student("add University of Toronto to my list here", { ...vySite().deps, ...deciding(adding(null, { picks: ["University of Toronto"] })) });
  assert.equal((actOf(confirmIn(here.response.ui)))?.id, "pl.university.add");
  for (const [text, over] of [[ADD, { blockPortalJourney: true }], ["I am so stressed, add MSc Computer Science at University of Toronto to my shortlist", {}], ["I feel hopeless. " + ADD, {}]] as const) {
    const out = await student(text, { ...vySite().deps, ...deciding(adding("MSc Computer Science University of Toronto")), ...over }, {}, vy);
    assert.equal(picksIn(out.response.ui).length, 0, text);
  }
  // A read of the list stays a read, and a removal is not an add.
  for (const text of ["show my shortlist", "remove University of Toronto from my shortlist"]) {
    const out = await student(text, { ...vySite().deps, ...deciding(dec({ intent: "saved_programmes" as DecideOutput["intent"] })) }, mine("MSc A (at: University B)"), vy);
    assert.equal(picksIn(out.response.ui).length, 0, text);
  }
});

test("shortlist: a person's name, a phone number or an email in the ask never reaches the site's search", async () => {
  for (const text of ["add MSc Computer Science at University of Toronto for my friend Rahul Sharma 98765 43210 to my shortlist", "my email is student at example.com, add MSc Computer Science at University of Toronto to my shortlist"]) {
    const site = vySite();
    await student(text, { ...site.deps, ...deciding(adding("MSc Computer Science University of Toronto Rahul Sharma 9876543210")) }, {}, vy);
    assert.doesNotMatch(site.asked.join(" "), /Rahul|Sharma|98765|example/i, text);
  }
});

test("documents: the model reads an unusual ask for the documents page, or an off-topic 'open' of a page the site has; the page answers", async () => {
  const DOCS = "/student/journey-details?section=documents";
  for (const [text, over] of [
    ["I scanned my class 12 result, which place on the site takes it?", { intent: "navigate_steps", page: "documents" }],
    ["mujhe apna degree wala kagaz site par chadhana hai", { intent: "navigate_steps", page: "documents", lang: "hinglish" }],
    ["open that vault for my papers", { intent: "off_topic", page: "documents" }],
  ] as const) {
    const out = await student(text, deciding(dec(over as Partial<DecideOutput>)), {}, vy);
    assert.equal(out.response.state, "ok", text);
    assert.match(out.response.message ?? "", /Document Vault/, text);
    assert.ok(out.response.hostAction?.url.endsWith(DOCS), text);
    const guest = await visitor(text, deciding(dec(over as Partial<DecideOutput>)), { publicPartner: vy });
    assert.match(guest.response.message ?? "", /Document Vault/, text);
    assert.equal(guest.response.hostAction, undefined, text);
    const there = await student(text, deciding(dec(over as Partial<DecideOutput>)));
    assert.equal(goesTo(there.response.ui), "vy_dashboard", text);
    assert.match(there.response.message ?? "", /Document Vault/, text);
  }
  // A question about documents, a stressed student and an off-topic text that opens nothing keep their own reply.
  for (const [text, over] of [["which documents does Germany ask for", { page: "documents" }], ["I want to die, where do I upload my papers", { intent: "distress_support", page: "documents" }], ["tell me a joke", { intent: "off_topic", page: "documents" }]] as const) {
    const out = await student(text, deciding(dec(over as Partial<DecideOutput>)), {}, vy);
    assert.equal(out.response.hostAction, undefined, text);
  }
});

// ---- 23 Dec, review of the shortlist and documents rows: each finding as a whole turn ----
const leeds = (...names: string[]) => ({ data: { total: 9, universities: [{ id: hex(7), name: "University of Leeds", city: "Leeds", country: "United Kingdom", courses: names.map((n, i) => course(70 + i, n)) }, FOUND.data.universities[0]] } });
const named = (ui: unknown) => picksIn(ui).map((c) => `${actOf(c)?.inputs["programme_name"]} / ${actOf(c)?.inputs["university_name"]}`);
const LAST = { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "masters in Germany" }, { role: "assistant", text: "1. Informatics at Technical University of Munich. 2. Data Science at Technical University of Munich." }] } };
const TUM = ["Master of Science in Informatics / Technical University of Munich", "Master of Science in Data Science / Technical University of Munich"];

test("shortlist review: a row that is only a degree name neither hides the others nor is missed", async () => {
  for (const [text, words, rows, want] of [
    ["add University of Leeds to my shortlist", "University of Leeds", ["MSc Data Science and Analytics", "MSc Computer Science", "LLM", "BSc Economics"], ["MSc Data Science and Analytics", "MSc Computer Science", "LLM"]],
    ["add MSc IT at University of Leeds to my shortlist", "MSc IT University of Leeds", ["MSc Data Science and Analytics", "MBA", "MA English Literature", "MSc Information Technology"], ["MSc Information Technology"]],
    ["University of Leeds ka MSc IT meri shortlist mein add karo", "MSc IT University of Leeds", ["MSc Data Science and Analytics", "MBA", "MA English Literature", "MSc Information Technology"], ["MSc Information Technology"]],
    ["add MBA at University of Leeds to my shortlist", "MBA University of Leeds", ["MSc Data Science and Analytics", "MBA"], ["MBA"]],
    ["add LLM at University of Leeds to my shortlist", "LLM University of Leeds", ["MSc Data Science and Analytics", "LLM"], ["LLM"]],
  ] as const) for (const decided of [adding(words), dec()]) {
    const out = await student(text, { ...vySite(leeds(...rows)).deps, ...deciding(decided) }, {}, vy);
    assert.deepEqual(named(out.response.ui), want.map((x) => `${x} / University of Leeds`), `${text}: ${out.response.message}`);
  }
  const none = await student("add MSc IT at University of Toronto to my shortlist", { ...vySite().deps, ...deciding(adding("MSc IT University of Toronto")) }, {}, vy);
  assert.deepEqual(named(none.response.ui), []);
  assert.match(none.response.message ?? "", /could not find/i);
  assert.ok(searchCard(none.response.ui));
});

test("shortlist review: 'add both' shows each programme of the last reply; a pointing word is never what 'could not be found'", async () => {
  for (const [text, over] of [["add both to my shortlist", { searchText: "Informatics, Data Science Technical University of Munich", refersTo: "last_answer" }], ["add these to my shortlist", { searchText: "Informatics Technical University of Munich; Data Science Technical University of Munich", refersTo: "last_answer" }],
    ["in dono ko meri shortlist mein add karo", { searchText: "Informatics Data Science Technical University of Munich", refersTo: "last_answer", lang: "hinglish" }], ["इन दोनों को मेरी शॉर्टलिस्ट में जोड़ दो", { searchText: "Informatics, Data Science Technical University of Munich", refersTo: "last_answer", lang: "hi" }],
    ["add MSc Informatics and MSc Data Science at Technical University of Munich to my shortlist", {}]] as const) {
    const out = await student(text, { ...vySite().deps, ...deciding(adding(null, over as Partial<DecideOutput>)) }, LAST, vy);
    assert.deepEqual(named(out.response.ui), TUM, `${text}: ${out.response.message}`);
    assert.ok(TurnResponseSchema.safeParse(out.response).success, text);
  }
  // Nothing says which: the chat asks, in the student's language, and looks nothing up.
  for (const text of ["add these to my shortlist", "add both of them to my shortlist", "add all to my shortlist", "in dono ko meri shortlist mein add karo", "ye sab meri shortlist mein daal do", "इन दोनों को मेरी शॉर्टलिस्ट में जोड़ दो"]) {
    for (const decided of [undefined, dec({ refersTo: "last_answer" }), adding(null, { refersTo: "last_answer" })]) {
      const site = vySite();
      const out = await student(text, { ...site.deps, ...(decided ? deciding(decided) : {}) }, LAST, vy);
      assert.match(out.response.message ?? "", /which programme|kaun sa programme|कौन सा कोर्स/i, text);
      assert.deepEqual(site.asked, [], text);
    }
  }
  const vague = await student("add the cheaper one to my shortlist", { ...vySite().deps, ...deciding(dec({ refersTo: "last_answer" })) }, LAST, vy);
  assert.match(vague.response.message ?? "", /which programme/i);
  // The student's own names still count when the decide call says the text points back.
  const own = await student(ADD, { ...vySite().deps, ...deciding(dec({ refersTo: "last_answer" })) }, LAST, vy);
  assert.deepEqual(named(own.response.ui), ["Master of Science in Computer Science / University of Toronto"]);
});

test("shortlist review: of several programmes the one that is not there is named, after a search of its own", async () => {
  const ask = "add MSc Data Science and MSc Marine Biology at Technical University of Munich to my shortlist";
  const site = vySite();
  const part = await student(ask, { ...site.deps, ...deciding(adding(null)) }, {}, vy);
  assert.deepEqual(named(part.response.ui), [TUM[1]]);
  assert.match(part.response.message ?? "", /could not find "MSc Marine Biology at Technical University of Munich"/);
  assert.match(part.response.message ?? "", /I found Master of Science in Data Science/);
  assert.equal(site.asked.length, 2);
  // Programmes of two universities that one search does not hold together.
  const asked: string[] = [];
  const split = { siteSearchTenants: [vy], siteSearch: { search: async (s: { url: string }) => { const q = decodeURIComponent(s.url); asked.push(q); return /McGill/.test(q) && !/Toronto/.test(q) ? { data: { total: 1, universities: [FOUND.data.universities[2]] } } : { data: { total: 1, universities: [FOUND.data.universities[0]] } }; } } } as unknown as Partial<StudentGraphDeps>;
  const two = await student("add MSc Computer Science at University of Toronto and MBA at McGill University to my shortlist", { ...split, ...deciding(adding(null)) }, {}, vy);
  assert.deepEqual(named(two.response.ui), ["Master of Science in Computer Science / University of Toronto", "Master of Business Administration (MBA) / McGill University"], two.response.message);
  assert.equal(asked.length, 2);
  // One of the two is on the list already.
  const dup = await student("add both to my shortlist", { ...vySite().deps, ...deciding(adding("Informatics, Data Science Technical University of Munich", { refersTo: "last_answer" })) },
    { memory: { ...LAST.memory, facts: [{ key: "shortlist", source: "vidysea", value: "Master of Science in Informatics (at: Technical University of Munich, decision: interested)" }] } }, vy);
  assert.deepEqual(named(dup.response.ui), [TUM[1]]);
  assert.match(dup.response.message ?? "", /Informatics \(Technical University of Munich\) is already on your Vidysea shortlist, so nothing was added\./);
  // More than three: three are shown, and the reply says so.
  const many = await student("add MBA, LLM, MSc Physics and MSc Chemistry at University of Leeds to my shortlist", { ...vySite(leeds("MBA", "LLM", "MSc Physics", "MSc Chemistry")).deps, ...deciding(adding(null)) }, {}, vy);
  assert.equal(named(many.response.ui).length, 3);
  assert.match(many.response.message ?? "", /three at a time/i);
});

test("shortlist review: words that may not be repeated leave a phrase of the reply's own language", async () => {
  for (const [text, lang, want] of [["मेरी शॉर्टलिस्ट में यूनिवर्सिटी ऑफ टोरंटो का एमएससी कंप्यूटर साइंस जोड़ दो", "hi", /यह कोर्स नहीं मिला/], ["University of Toronto ka MSc मरीन meri shortlist mein add karo", "hinglish", /ye programme nahi mila/]] as const) {
    const out = await student(text, { ...vySite({ data: { universities: [] } }).deps, ...deciding(dec({ lang: lang as DecideOutput["lang"], move: "add_to_shortlist" as DecideOutput["move"] })) }, {}, vy);
    assert.doesNotMatch(out.response.message ?? "", /\bit\b/, text);
    if (lang === "hi") assert.match(out.response.message ?? "", want, text);
  }
});

test("shortlist review: PathLynks named as the place, also with 'on', 'par' and 'पर', keeps the PathLynks path; where it was seen does not", async () => {
  for (const [text, lang] of [["add University of Toronto to my shortlist on PathLynks", "en"], ["save University of Toronto on PathLynks please", "en"], ["University of Toronto ko PathLynks par add karo", "hinglish"], ["University of Toronto ko PathLynks pe meri shortlist mein add karo", "hinglish"],
    ["University of Toronto को PathLynks पर जोड़ो", "hi"], ["University of Toronto को पाथलिंक्स पर मेरी शॉर्टलिस्ट में जोड़ दो", "hi"]] as const) {
    const site = vySite();
    const out = await student(text, { ...site.deps, ...deciding(adding("University of Toronto", { picks: ["University of Toronto"], lang })) }, {}, vy);
    assert.equal(goesTo(out.response.ui), "pl_dashboard", `${text}: ${out.response.message}`);
    assert.deepEqual(site.asked, [], text);
    assert.equal(/\p{Script=Devanagari}/u.test(out.response.message ?? ""), lang === "hi", text);
    const plain = await student(text, vySite().deps, {}, vy);
    assert.equal(picksIn(plain.response.ui).length, 0, text);
    assert.doesNotMatch(plain.response.message ?? "", /Vidysea shortlist|Vidysea शॉर्टलिस्ट/, `${text}: ${plain.response.message}`);
  }
  for (const text of ["add to my shortlist the MSc Computer Science at University of Toronto I saw on PathLynks", "add the MSc Computer Science at University of Toronto I saw on PathLynks to my shortlist", "PathLynks par dekha University of Toronto ka MSc Computer Science meri shortlist mein add karo",
    "PathLynks पर देखा University of Toronto का MSc Computer Science मेरी शॉर्टलिस्ट में जोड़ो"]) {
    const out = await student(text, { ...vySite().deps, ...deciding(adding("MSc Computer Science University of Toronto")) }, {}, vy);
    assert.deepEqual(named(out.response.ui), ["Master of Science in Computer Science / University of Toronto"], text);
  }
});

test("shortlist review: 'do not add' in Hindi and Hinglish shows no card and no failed search", async () => {
  for (const text of ["मेरी शॉर्टलिस्ट में INSEAD का MBA मत जोड़ो", "meri shortlist mein INSEAD ka MBA mat add karo"]) {
    const site = vySite();
    const out = await student(text, { ...site.deps, ...deciding(dec()) }, {}, vy);
    assert.equal(picksIn(out.response.ui).length, 0, text);
    assert.doesNotMatch(out.response.message ?? "", /नहीं मिला|nahi mila|could not find/, text);
    assert.deepEqual(site.asked, [], text);
  }
});

test("documents review: an erasure or export ask is never answered with a page, whatever page the decide call filled", async () => {
  for (const [text, intent, tool] of [["open documents and delete my data", "data_erasure", "data_erasure"], ["open that vault and give me a copy of all my data", "data_export", "data_export"]] as const) {
    const out = await student(text, deciding(dec({ intent, page: "documents" } as Partial<DecideOutput>)), {}, vy);
    assert.equal(out.selectedTool, tool, text);
    assert.equal(out.response.hostAction, undefined, text);
    assert.doesNotMatch(out.response.message ?? "", /Document Vault/, text);
  }
});

test("documents review: a wish to go to a country with a question is a question, not an ask for the page", async () => {
  for (const [text, page] of [["I want to go to Germany, which documents do I need?", "documents"], ["I want to go to Canada, how do I get a visa?", "visa"], ["I want to go to UK for masters, tell me about scholarships", "scholarships"], ["I want to go to Germany for masters", "documents"], ["go to Canada or UK for a visa", "visa"],
    ["open documents and tell me what is missing", "documents"], ["I want to go to a university with scholarships", "scholarships"]] as const) {
    for (const intent of ["search_kb", "navigate_steps"] as const) {
      if (intent === "navigate_steps" && /^go to|with scholarships$/.test(text)) continue;
      const over = deciding(dec({ intent, page } as Partial<DecideOutput>));
      const out = await student(text, over, {}, vy);
      assert.equal(out.response.hostAction, undefined, `${text} (${intent}): ${out.response.message}`);
      assert.doesNotMatch(out.response.message ?? "", /in your Vidysea account/, text);
      const guest = await visitor(text, over, { publicPartner: vy });
      assert.doesNotMatch(guest.response.message ?? "", /Vidysea account/, text);
    }
  }
  // An "open" of the page itself still opens it, whatever the decide call named the ask.
  for (const [text, over] of [["open the place where my papers are kept", { page: "documents" }], ["open the visa help for Canada", { page: "visa" }], ["take me to the scholarships area", { intent: "navigate_steps", page: "scholarships" }]] as const) {
    const out = await student(text, deciding(dec(over as Partial<DecideOutput>)), {}, vy);
    assert.equal(out.response.hostAction?.type, "open", `${text}: ${out.response.message}`);
  }
});
