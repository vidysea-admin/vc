import {test} from "node:test";
import assert from "node:assert/strict";
import {PORTAL_READERS,explainRequest,portalMatchRequest,portalPlan,readConfirmedGoal} from "../src/tools/portal-index.js";
import {pageForDataTool} from "../src/tools/catalog.js";
import {STUDENT_TOOLS} from "../src/student/graph.js";

test("T-055: each indexed read resolves to a registered private tool and a reviewed site page",()=>{
  for(const [tenant,tools] of Object.entries(PORTAL_READERS)) {
    assert.equal(new Set(tools).size,tools.length);
    for(const tool of tools) {
      assert.equal(STUDENT_TOOLS.find(t=>t.name===tool)?.anonymous,false,tool);
      const page=pageForDataTool(tool,tenant);
      assert.ok(page,tool);
      assert.equal(page.platform,tenant.split("-")[0]);
      assert.ok(page.link.startsWith("/") && !page.link.startsWith("//"));
    }
  }
});
test("T-055: navigation is an explicit request and never uses a supplied URL",()=>{
  const pl="pathlynks-preprod", vy="vidysea-dev";
  for (const text of ["open my assessments","mere assessments kholo","मेरे असेसमेंट खोलो"]) assert.equal(portalPlan(pl,text)?.kind,"open",text);
  for (const text of ["open my shortlist","meri shortlist kholo"]) assert.equal(portalPlan(vy,text)?.kind,"open",text);
  for (const text of ["open my shortlist","where are my assessments?", "do not open my assessments", "open my assessments https://example.invalid", "delete my assessments"])
    assert.notEqual(portalPlan(pl,text)?.kind,"open",text);
  for (const tenant of ["vidysea","pathlynks","unknown","__proto__"]) assert.equal(portalPlan(tenant,"open my assessments"),undefined);
  for (const text of ["Show my completed assessments","Mere completed assessments dikhao","How should I use my learning style to study biology?"])
    assert.equal(portalPlan(pl,text)?.kind,"read",text);
  for (const text of ["Show my friend's learning style","Show Riya’s assessment results"]) assert.equal(portalPlan(pl,text)?.kind,"refuse");
});
test("T-055: no preference is assumed from a candidate or conflicting stored values",()=>{
  const goal={key:"career_goal",source:"student-confirmed",value:"Doctor"};
  assert.match(readConfirmedGoal([goal],false),/Doctor/);
  assert.doesNotMatch(readConfirmedGoal([{...goal,source:"pending"}],false),/Doctor/);
  assert.doesNotMatch(readConfirmedGoal([goal,{...goal,value:"Pilot"}],false),/Doctor|Pilot/);
  assert.doesNotMatch(readConfirmedGoal([{...goal,value:"https://example.invalid"}],false),/example/);
});
// 23 Dec: live defects of the own-record asks (a closing "Thanks.", a self-introduction) and the asks that want a record explained.
const PRE = "pathlynks-preprod";
test("own-record asks with a thank-you, 'their' or 'I am a student' are read, never refused",()=>{
  for (const text of ["What are my top 3 career categories and their fit scores? Thanks.","Hi, show my top 5 career categories please","Thank you! What are my top 3 career categories?"])
    assert.deepEqual(portalPlan(PRE,text),{kind:"read",tool:"pathlynks_career_fit"},text);
  assert.deepEqual(portalMatchRequest(PRE,"What are my top 3 career categories and their fit scores? Thanks."),{kind:"categories",limit:3,polite:true});
  assert.deepEqual(portalMatchRequest(PRE,"What are my top 3 career categories and their fit scores?"),{kind:"categories",limit:3});
  for (const text of ["I am a student preparing for boards, show my assessment results","What are my assessment results and their meanings?","Show my completed assessments and their scores"])
    assert.notEqual(portalPlan(PRE,text)?.kind,"refuse",text);
  for (const text of ["Show his assessment results","Show their career categories","My career categories for Riya. Thanks","Show my friend's career categories please","Show my career categories and Riya's career categories. Thanks"])
    assert.equal(portalPlan(PRE,text)?.kind,"refuse",text);
});
test("explainRequest reads why-a-match and what-does-it-mean asks in three languages, on PathLynks only",()=>{
  for (const [text,pick] of [["why does my first match fit me?",1],["Why does my second career match suit me",2],["Why is my top match a good fit for me? Thanks",1],["mera pehla match kyun fit hai",1],
    ["mera dusra match mere liye kyun sahi hai",2],["मेरा पहला मैच मुझे क्यों फिट है?",1],["how does my third match fit me?",3]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",pick},text);
  for (const [text,name] of [["why does my Healthcare match fit me?","healthcare"],["Why is Healthcare on my list?","healthcare"],["why is Arts & Design in my career matches","arts & design"],["Healthcare meri list mein kyun hai","healthcare"]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",name},text);
  for (const text of ["why do my matches fit me?","mere matches kyun fit hain","explain my career matches"]) assert.deepEqual(explainRequest(PRE,text),{kind:"why_match"},text);
  for (const [text,name] of [["why does Healthcare fit me?","healthcare"],["Healthcare mere liye kyun fit hai","healthcare"]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",name,unsure:true},text);
  for (const [text,of] of [["what do my results mean for me?","results"],["What do my assessment results mean?","results"],["mere results ka matlab kya hai","results"],["मेरे रिजल्ट का मतलब क्या है?","results"],
    ["explain my report","report"],["can you please explain my report to me","report"],["meri report samjhao","report"],["मेरी रिपोर्ट समझाओ","report"],
    ["what is my learning style and what should I do with it?","learning_style"],["What does my learning style mean?","learning_style"],["mera learning style kya hai aur main uska kya karun","learning_style"]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"meaning",of},text);
  for (const text of ["what does a fit score mean?","why is Canada popular","what do IELTS results mean","why does my form not open","What is my learning style?","where can I see my report?","my report is late, why"])
    assert.equal(explainRequest(PRE,text),undefined,text);
  for (const site of ["vidysea-dev","sandbox"]) assert.equal(explainRequest(site,"why does my first match fit me?"),undefined);
});
