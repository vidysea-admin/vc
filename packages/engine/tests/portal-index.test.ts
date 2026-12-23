import {test} from "node:test";
import assert from "node:assert/strict";
import {PORTAL_READERS,explainRequest,ordinalIn,portalMatchRequest,portalPlan,readConfirmedGoal} from "../src/tools/portal-index.js";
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
test("23 Dec: several saved hobbies are all told, not refused as a conflict; one with a link in it is left out",()=>{
  const hobby=(value:string,source="student-confirmed")=>({key:"hobby",source,value});
  assert.equal(readConfirmedGoal([hobby("Chess"),hobby("Coding")],false,"hobby"),"Your confirmed hobbies are Chess and Coding.");
  assert.equal(readConfirmedGoal([hobby("Chess"),hobby("https://example.invalid"),hobby("Swimming","pending")],false,"hobby"),"Your confirmed hobby is Chess.");
  assert.doesNotMatch(readConfirmedGoal([{...hobby("Japan"),key:"target_country"},{...hobby("Germany"),key:"target_country"}],false,"target_country"),/Japan|Germany/);
});

// 23 Dec: live defects of the own-record asks (a closing "Thanks.", a self-introduction) and the asks that want a record explained.
const PRE = "pathlynks-preprod";
test("own-record asks with a thank-you, 'their' or 'I am a student' are read, never refused",()=>{
  for (const text of ["What are my top 3 career categories and their fit scores? Thanks.","Hi, show my top 5 career categories please","Thank you! What are my top 3 career categories?"])
    assert.deepEqual(portalPlan(PRE,text),{kind:"read",tool:"pathlynks_career_fit"},text);
  assert.deepEqual(portalMatchRequest(PRE,"What are my top 3 career categories and their fit scores? Thanks."),{kind:"categories",limit:3});
  assert.deepEqual(portalMatchRequest(PRE,"What are my top 3 career categories and their fit scores?"),{kind:"categories",limit:3});
  for (const text of ["I am a student preparing for boards, show my assessment results","What are my assessment results and their meanings?","Show my completed assessments and their scores",
    "show my assessment results for class 10","my assessment results for grade 11","What are my assessment results for class 12?","show my assessment results for this year","my assessment results for 2025","my assessment results for 10th",
    "my test results for the last semester","my assessment report for the 2025-26 session","What are my top 3 career categories for this year?","what are my career areas of interest"])
    assert.notEqual(portalPlan(PRE,text)?.kind,"refuse",text);
  // A word the rules cannot place is refused, and marked so that the decide call can settle it. A name or an id never is.
  assert.deepEqual(portalPlan(PRE,"my assessment results for aptitude"),{kind:"refuse",unsure:true});
  assert.notEqual(portalPlan(PRE,"my assessment results for aptitude",true)?.kind,"refuse");
  for (const text of ["my assessment results for Riya","my assessment results for my friend","my assessment results for the student next to me","my assessment results for stu-9876","my assessment results for 4412","assessment results for class 10 student Riya","show assessment results for aptitude"])
    assert.deepEqual(portalPlan(PRE,text),{kind:"refuse"},text);
  for (const text of ["Show his assessment results","Show their career categories","My career categories for Riya. Thanks","Show my friend's career categories please","Show my career categories and Riya's career categories. Thanks"])
    assert.equal(portalPlan(PRE,text)?.kind,"refuse",text);
});
test("explainRequest reads why-a-match and what-does-it-mean asks in three languages, on PathLynks only",()=>{
  for (const [text,pick] of [["why does my first match fit me?",1],["Why does my second career match suit me",2],["Why is my top match a good fit for me? Thanks",1],["mera pehla match kyun fit hai",1],
    ["mera dusra match mere liye kyun sahi hai",2],["मेरा पहला मैच मुझे क्यों फिट है?",1],["how does my third match fit me?",3]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",pick},text);
  for (const [text,name] of [["why does my Healthcare match fit me?","healthcare"],["why is Arts & Design in my career matches","arts & design"],["mera Healthcare match kyun fit hai","healthcare"]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",name},text);
  // "my list" may be another list: only a readable match of that name, or the decide call, makes it the matches.
  for (const [text,name] of [["Why is Healthcare on my list?","healthcare"],["Healthcare meri list mein kyun hai","healthcare"],["why is my Healthcare match ranked so high","healthcare"]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",name,unsure:true},text);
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
test("the place in the list: a real ordinal wins over top or best, and a plural or 'top 3' names no single one",()=>{
  for (const [text,pick] of [["why is my second best match good for me?",2],["why does my second top match fit me?",2],["mera dusra best match kyun fit hai",2],["meri doosri match kyun fit hai",2],["why is my third strongest match right for me",3],
    ["मेरा दूसरा सबसे अच्छा मैच क्यों फिट है",2],["why is my best match good for me",1],["mera sabse accha match kyun fit hai",1],["why does my number 2 match fit me",2],["why does my 3rd top match fit me",3]] as const)
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",pick},text);
  for (const text of ["why do my top 3 matches fit me?","why are my top matches good for me?","mere top matches kyun fit hain","mere top match kyun fit hain","why do my top three career matches suit me","मेरे टॉप मैच क्यों फिट हैं","why do my first and second matches fit me","explain my top 3 matches"])
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match"},text);
  for (const [text,place] of [["what makes the third one the top choice for me?",3],["so what makes that first one right for somebody like me?",1],["why is the top one right for me",1],["why are the top ones right for me",undefined],
    ["what puts these careers at the top for me",undefined],["I am in first year, why do these fit me",undefined],["first of all, why does the second one fit me",2],["why is number 2 there",2]] as const) assert.equal(ordinalIn(text),place,text);
});
test("'match' as a verb, a list of something else and 'not on my list' are never read as a sure ask about a listed match",()=>{
  for (const text of ["how do my grades match the requirements of a good college?","How do my marks match top universities?","how do my interests match with the right career?","how does my profile match the top universities abroad?","how does my personality match me with careers?",
    "meri profile match kyun nahi ho rahi","mere marks match kyun nahi karte","why do my marks not match my top choice?","why are my matches not good for me","how are colleges ranked in my list?","why is University of Toronto on my list?","why is engineering not on my list?"]) {
    const asked = explainRequest(PRE,text);
    assert.ok(asked === undefined || (asked.kind === "why_match" && asked.unsure === true),text);
  }
  for (const text of ["why is engineering not in my matches?","why isn't engineering in my career matches","engineering mere matches mein kyun nahi hai","engineering मेरे मैच में क्यों नहीं है"])
    assert.deepEqual(explainRequest(PRE,text),{kind:"why_match",name:"engineering",missing:true},text);
  assert.deepEqual(explainRequest(PRE,"why is engineering not on my list?"),{kind:"why_match",name:"engineering",missing:true,unsure:true});
});
