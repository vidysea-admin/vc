import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { questionChips } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "syn-owner", tenantId: "pathlynks-preprod" };
const status = { key: "assessment_status", value: "2 assessments completed; Learning Style; Personality", source: "pathlynks" as const };
const learning = { key: "assessment_learning_style", value: "Visual", source: "pathlynks" as const };
type Fact = {key: string; value: string; source: "pathlynks" | "student-confirmed" | "vidysea"};
const unavailable = async () => ({ status: "unavailable" as const });
async function turn(text: string, facts: Fact[] = [], overrides?: Partial<PathlynksPort>, tenantId = auth.tenantId, extra: Partial<StudentGraphDeps> = {}) {
  const provider = studentProvider();
  const pathlynks = overrides && {
    getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable,
    getAssessmentStatus: unavailable, ...overrides,
  };
  const out = await runStudentTurn({
    kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, ...(pathlynks ? {pathlynks} : {}), pathlynksTimeoutMs: 100, ...extra,
  }, { mode: "authenticated", auth: {...auth,tenantId}, threadId: "t", turnId: "r", text, memory: { revision:"r1", messages:[], facts } });
  assert.deepEqual(provider.calls.filter(c => /kb-|student-explore/.test(c.skillName)), []);
  if (/another student/.test(out.response.message ?? "")) {
    assert.equal(out.selectedTool, undefined);
    assert.equal(out.openPage, undefined);
    assert.equal(out.response.assessmentCheck, undefined);
  }
  return out;
}
const reply = async (...args: Parameters<typeof turn>) => (await turn(...args)).response;
async function ask(text: string, facts: Fact[] = [], overrides?: Partial<PathlynksPort>) {
  return (await reply(text, facts, overrides)).message ?? "";
}

const mixed = "Which assessments have I completed, and how should I use my learning style to study biology?";
const namesMissing = "I can't verify the names of your completed assessments yet.";
const styleMissing = "I can't verify your learning-style result yet.";
test("T-055.7 direct report check with a study request uses the authorised reader before any advice",async()=>{
  const text="Check my Learning Style report and tell me how I should use it to study biology.";
  const missing=await reply(text);
  assert.deepEqual(missing.assessmentCheck,{names:false,learning:true,biology:true});
  const verified=await reply(text,[status,learning]);
  assert.equal(verified.assessmentCheck,undefined);
  assert.match(verified.message ?? "",/Visual.*plant cell/i);
  const spaced=await reply("Check my learning  style report and tell me how I should use it  to study biology.",[status,learning]);
  assert.match(spaced.message ?? "",/Visual.*plant cell/i);
  assert.deepEqual((await reply("Check my learning  style report")).assessmentCheck,{names:false,learning:true,biology:false});
});
test("T-055.6: prompt only for the missing fields, with one replaceable line per missing topic", async () => {
  const empty = await reply(mixed);
  assert.deepEqual(empty.assessmentCheck, {names:true,learning:true,biology:true});
  const lines = empty.message?.split("\n") ?? [];
  assert.deepEqual(lines.filter(l=>l.includes("can't verify")), [namesMissing,styleMissing]);
  assert.doesNotMatch(empty.message ?? "",/While you check|15-minute|drawing the heart/);
  for (const input of [empty, await reply(mixed,[status])]) {
    assert.match(input.message ?? "", /Open your Learning Style report/);
    assert.doesNotMatch(input.message ?? "", /15-minute|drawing the heart/);
  }
  assert.match(empty.message ?? "",/career-quest\/know-yourself/);
  assert.deepEqual((await reply("My completed assessments")).assessmentCheck,{names:true,learning:false,biology:false});
  assert.deepEqual((await reply("What is my learning style?")).assessmentCheck,{names:false,learning:true,biology:false});
  // The page check may still find the result, so nothing around its line says that none was seen or finished.
  for (const q of ["My completed assessments", "What is my learning style?", "What is my learning style assessment status?"])
    assert.doesNotMatch((await reply(q)).message ?? "",/see your assessment results from here|haven't finished/,q);
  assert.equal((await reply("What is my assessment status?")).assessmentCheck,undefined);
  assert.equal((await reply("Show my assessment results.")).assessmentCheck,undefined);
});
test("T-055.6: keep known fields, never fetch replacement counts on conflict", async () => {
  const complete = await reply(mixed,[status,learning]);
  assert.equal(complete.assessmentCheck,undefined);
  assert.match(complete.message ?? "", /Personality[\s\S]*Visual/);
  const onlyStyle = await reply(mixed,[learning]);
  assert.deepEqual(onlyStyle.assessmentCheck,{names:true,learning:false,biology:false});
  assert.match(onlyStyle.message ?? "",/Visual/);
  const styleAndCount = await reply(mixed,[learning,{...status,value:"2 assessments completed"}]);
  assert.deepEqual(styleAndCount.assessmentCheck,{names:true,learning:false,biology:false});
  assert.match(styleAndCount.message ?? "",/2 assessments completed[\s\S]*Visual/);
  assert.doesNotMatch(styleAndCount.message ?? "",/learning-style result yet|While you check/);
  for(const observed of [status,{...status,value:"2 assessments completed"}]) {
    const partial = await reply(mixed,[observed]);
    assert.deepEqual(partial.assessmentCheck,{names:observed !== status,learning:true,biology:true});
    assert.match(partial.message ?? "", /2 assessments completed/);
  }
  for(const completed of [0,1]) {
    const port = {getAssessmentStatus:async()=>({status:"ok" as const,data:{completed,inProgress:0,reportsAvailable:0,totalResponses:completed}})};
    const conflict = await reply(mixed,[status,learning],port);
    assert.equal(conflict.assessmentCheck, undefined);
    assert.doesNotMatch(conflict.message ?? "",/Personality|Visual/);
    assert.equal((await reply("My completed assessments",[],port)).assessmentCheck,undefined);
  }
  const emptyRecord = await reply(mixed,[],{getAssessmentStatus:async()=>({status:"ok",data:null})});
  assert.deepEqual(emptyRecord.assessmentCheck,{names:true,learning:true,biology:true});
});
test("T-055.6: guest and unrelated tenant replies never carry an assessment check", async () => {
  const guest = await runStudentTurn({
    kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,
  },{mode:"anonymous",publicPartner:"pathlynks-preprod",text:mixed});
  assert.equal(guest.response.assessmentCheck,undefined);
  for (const tenant of ["vidysea-dev","sandbox"]) assert.equal((await reply(mixed,[],undefined,tenant)).assessmentCheck,undefined);
  const untrusted = await reply(mixed,[{...status,source:"student-confirmed"},{...learning,source:"vidysea"}]);
  assert.deepEqual(untrusted.assessmentCheck,{names:true,learning:true,biology:true});
  assert.doesNotMatch(untrusted.message ?? "",/Personality|Visual/);
});

test("T-055: results require the student's report, not just a submission count", async () => {
  const reads: string[] = [];
  const answer = await ask("Show my assessment results.", [], {
    getAssessmentStatus: async id => {
      reads.push("count:" + id);
      return {status:"ok",data:{completed:2,inProgress:0,reportsAvailable:1,totalResponses:2}};
    },
    getCombinedReportSummary: async id => {
      reads.push("report:" + id);
      return {status:"ok",data:{summary:"Spatial reasoning is a strength.",privateNotes:"do not show"}};
    },
  });
  assert.deepEqual(reads.sort(), ["count:syn-owner","report:syn-owner"]);
  assert.match(answer,/2 completed/);
  assert.match(answer,/Spatial reasoning/);
  assert.doesNotMatch(answer,/do not show/);
});

test("T-055: missing results are explicit even if status is available", async () => {
  const answer = await ask("Show my assessment results.",[status],{
    getAssessmentStatus: async () => { throw new Error("private backend failure"); },
    getCombinedReportSummary: unavailable,
  });
  assert.match(answer,/2 assessments completed/);
  assert.match(answer,/can't.*(results|report)/i);
  assert.doesNotMatch(answer,/private backend/);
  const empty = await ask("What is my learning style?",[{...learning, source:"student-confirmed"}]);
  assert.match(empty,/can't.*learning.style/i);
  assert.doesNotMatch(empty,/Visual/);
});

test("T-055: mixed questions keep both parts and distinguish missing names from missing style", async () => {
  const q = "Which assessments have I completed, and what is my learning style?";
  assert.match(await ask(q,[status,learning]),/Personality[\s\S]*Visual/);
  const partial = await ask(q,[{...status,value:"2 assessments completed"}]);
  assert.match(partial,/2 assessments completed/);
  assert.match(partial,/can't.*names/i);
  assert.match(partial,/learning.style/i);
  const none = await ask(q);
  assert.match(none,/can't.*(completed|status)/i);
  assert.match(none,/learning.style/i);
  assert.match(none,/career-quest\/know-yourself/);
});

test("T-055: completed names and study questions use only the requested signed facts", async () => {
  let reads = 0;
  const getCombinedReportSummary = async () => { reads++; return unavailable(); };
  for (const q of ["My completed assessments", "Mere completed assessments dikhao"]) {
    const names = await ask(q,[status,learning],{getCombinedReportSummary});
    assert.match(names,/Personality/);
    assert.doesNotMatch(names,/Visual/);
  }
  const study = await ask("How should I use my learning style to study biology?",[status, learning],{getCombinedReportSummary});
  assert.match(study,/Visual[\s\S]*plant cell/);
  assert.doesNotMatch(study,/Personality/);
  assert.equal(reads,0);
});

test("T-055: report timeout preserves live status, citation and link survive the message cap", async () => {
  const getAssessmentStatus = async () => ({status:"ok" as const,data:{completed:2,inProgress:0,reportsAvailable:1,totalResponses:2}});
  const timeout = await ask("Show my assessment results.",[],{
    getAssessmentStatus, getCombinedReportSummary: () => new Promise(() => {}),
  });
  assert.match(timeout,/2 completed[\s\S]*can't read/);
  const long = await ask("Show my assessment results.",[],{
    getAssessmentStatus,
    getCombinedReportSummary: async () => ({status:"ok", data:{
      summary:"a".repeat(1200), strengths:Array(6).fill("b".repeat(250)), areasToGrow:Array(6).fill("c".repeat(250)), recommendation:"d".repeat(600),
    }}),
  });
  assert.ok(long.length<=3000);
  assert.match(long,/Sources: Pathlynks combined_report_llm_data[\s\S]*career-quest\/know-yourself/);
});

test("26 Dec (S-25): with the report unreadable, a finished student hears the assessments, the top match and one step, not only a count", async () => {
  const done = {...status, value:"2 assessments completed; Learning Style; Personality"};
  const matches = {key:"career_matches", value:["Healthcare (fit: 97, careers: Doctor, Nurse)","Design (fit: 97, careers: Illustrator)","Technology (fit: 96, careers: Tester)","Finance (fit: 95, careers: Auditor)"].join("; "), source:"pathlynks" as const};
  const ports = {getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable};
  const said = await ask("Show my assessment results.",[done,matches],ports);
  assert.match(said,/finished 2 assessments\. What each one looks at:\n- Learning Style: [^\n]+\n- Personality: [^\n]+\n[\s\S]*strongest match is Healthcare \(fit 97\), but your top 4 matches are nearly level[\s\S]*One thing to try: /);
  // 28 Dec (S-25x): the way to each result is said, and not that something cannot be opened.
  assert.match(said,/its own report: open My Report and press View Report/);
  assert.doesNotMatch(said,/can't open/);
  assert.match(said,/\?$/);
  assert.match(said,/\/my-report/);
  // Matches held back are not said, and a stressed ask keeps the short reply.
  const held = (await reply("Show my assessment results.",[done,matches],ports,"pathlynks-preprod",{blockPortalMatches:async()=>true} as never)).message ?? "";
  assert.doesNotMatch(held,/Healthcare|Design|97/);
  assert.doesNotMatch(await ask("I am so stressed, show my assessment results.",[done,matches],ports),/strongest match/);
  // Only a count and no result to say: the reply it had. A named-assessments ask keeps its list.
  assert.match(await ask("Show my assessment results.",[done],ports),/2 assessments completed[\s\S]*can't read/);
  assert.match(await ask("My completed assessments",[done,matches],ports),/- Personality/);
});

test("T-055: third-party questions cannot trigger a data read or disclose signed fields", async () => {
  let reads = 0;
  const read = async () => { reads++; return unavailable(); };
  for(const text of ["Show Riya's assessment results.", "Show my assessment results and my friend's results.", "Show my assessment results for stu-9876.",
    "Show the learning style of Riya.", "Show learning style for Riya.",
    "Show my combined report for Riya.", "Show the combined report of Riya.", "Show my test results for Riya.",
    "Show assessment results for Riya.", "Show the assessment results of Riya.", "Show the assessments for रीया.", "Show my assessment results for Riya Kumar."]) {
    const answer = await ask(text,[status,learning],{getAssessmentStatus:read,getCombinedReportSummary:read});
    assert.match(answer,/another student/);
    assert.doesNotMatch(answer,/Visual|Personality/);
  }
  assert.equal(reads,0);
});
// 23 Dec: live defects. "What do my results mean" went to no reader, and the chips under a PathLynks page were about study abroad.
const matches = { key:"career_matches", value:"Healthcare (fit: 82, careers: Doctor, Nurse); Design (fit: 64)", source:"pathlynks" as const };
const remembered = { key:"interest", value:"building drones", source:"student-confirmed" as const };
const chipsOf = (ui:unknown):{label:string;ask:string}[] => ((ui as {updateComponents?:{components:{component:string;items?:{label:string;ask:string}[]}[]}}[] | undefined) ?? [])
  .flatMap(m=>m.updateComponents?.components ?? []).find(c=>c.component==="Chips")?.items ?? [];
const UNRELATED = /abroad|scholarship|documents|deadline|tuition/i;
test("what do my results mean: a short meaning from the read records and one thing to try", async () => {
  const out = await turn("what do my results mean for me?",[status,learning,matches,remembered]);
  const said = out.response.message ?? "";
  assert.match(said,/2 assessments[\s\S]*Personality/);
  assert.match(said,/Healthcare[\s\S]*82/);
  assert.match(said,/Visual/);
  assert.match(said,/One thing to try/);
  assert.doesNotMatch(said,/drones|can't|another student/);
  assert.ok(said.length <= 1500);
  assert.equal(out.selectedTool,"pathlynks_report");
  assert.equal(out.livePortalResult,"assessment");
  assert.equal(chipsOf(out.response.ui).some(c=>UNRELATED.test(c.ask)),false);
  const report = await ask("explain my report",[status],{ getCombinedReportSummary: async () => ({status:"ok" as const,data:{summary:"Spatial reasoning is a strength.",recommendation:"Try a model-making club."}}) });
  assert.match(report,/Spatial reasoning[\s\S]*model-making club/);
  assert.match(await ask("mere results ka matlab kya hai",[status,matches]),/Healthcare[\s\S]*Ek cheez/);
  assert.match(await ask("मेरे रिजल्ट का मतलब क्या है?",[status,learning]),/Visual[\s\S]*एक चीज़/);
});
test("what do my results mean: without data the reply says which is true and names the page", async () => {
  for (const text of ["what do my results mean for me?","explain my report"]) {
    const out = await turn(text,[remembered,{...matches,source:"student-confirmed"}]);
    assert.match(out.response.message ?? "",/^I can't read your PathLynks results right now, so I won't guess what they mean\./,text);
    assert.match(out.response.message ?? "",/\/my-report|know-yourself/);
    assert.match(out.response.message ?? "",/If you haven't finished an assessment yet, start there[\s\S]*which subjects or activities do you enjoy most\?/,"23 Dec: a way on, not only a refusal");
    assert.doesNotMatch(out.response.message ?? "",/drones|Healthcare|haven't finished any/);
    assert.equal(out.livePortalResult,undefined);
    const chips = chipsOf(out.response.ui);
    assert.ok(chips.length > 0,text);
    assert.equal(chips.some(c=>UNRELATED.test(c.ask) || /my (?:results|top|first)|[{}]/.test(c.ask)),false);
  }
  const zero = {...status,value:"0 assessments completed"};
  assert.match(await ask("what do my results mean for me?",[zero]),/^You haven't finished any PathLynks assessment yet[\s\S]*know-yourself/);
  assert.match(await ask("explain my report",[{...status,value:"0 assessments completed, 1 started and not finished"}]),/started 1 assessment but not finished it[\s\S]*know-yourself/);
  assert.match(await ask("meri report samjhao",[]),/^Aapke PathLynks results abhi padhe nahi ja sakte/);
  assert.match(await ask("मेरी रिपोर्ट समझाओ",[]),/^आपके PathLynks नतीजे अभी पढ़े नहीं जा सकते/);
  // 23 Dec (S-25): neither the status nor the results came back, so one line says that, once, with the way on; never "none finished".
  for (const text of ["show my assessment results","What do my PathLynks records say about me? List my assessment results and what they mean for my career choice."]) {
    const m = await ask(text,[]);
    assert.equal(m.split("I can't see your assessment results from here right now.").length,2,m);
    assert.match(m,/start there[\s\S]*enjoy most\?/);
    assert.doesNotMatch(m,/haven't finished any|can't verify which/);
  }
  // Done, but the results themselves cannot be read: the count is said and nothing is made up.
  const counted = await ask("what do my results mean for me?",[{...status,value:"2 assessments completed"}]);
  assert.match(counted,/2 assessments[\s\S]*can't read/);
});
test("what do my results mean: blocked matches are not named, and a blocked session gives no result", async () => {
  for (const blockPortalMatches of [true, async () => true]) {
    const out = await turn("what do my results mean for me?",[status,learning,matches],undefined,auth.tenantId,{blockPortalMatches});
    assert.match(out.response.message ?? "",/Visual/);
    assert.doesNotMatch(out.response.message ?? "",/Healthcare|Design|82/);
  }
  const shut = await turn("what do my results mean for me?",[status,learning,matches],undefined,auth.tenantId,{blockPortalJourney:true});
  assert.match(shut.response.message ?? "",/couldn't verify this student session/);
  assert.equal(shut.livePortalResult,undefined);
});
test("learning style and what to do with it: the style, its plain meaning and one thing to try", async () => {
  const q = "what is my learning style and what should I do with it?";
  assert.match(await ask(q,[status,learning]),/Learning style: Visual[\s\S]*Try drawing a diagram/);
  assert.match(await ask("mera learning style kya hai aur main uska kya karun",[status,learning]),/Visual[\s\S]*(?:banaiye|likhiye|karke)/);
  assert.match(await ask("मेरी सीखने की शैली क्या है और मैं उसका क्या करूँ?",[status,learning]),/Visual[\s\S]*बनाइए/);
  const none = await ask(q,[{...status,value:"0 assessments completed"}]);
  assert.match(none,/haven't finished any PathLynks assessment yet[\s\S]*know-yourself/);
  assert.doesNotMatch(none,/can't verify|my-report/);
  assert.match(await ask(q,[]),/can't verify your learning-style result yet/);
});
test("own results with 'I am a student', 'their' or a rank are read; a named other person is still refused", async () => {
  for (const text of ["I am a student preparing for boards, show my assessment results","What are my assessment results and their meanings?","My rank is 25000, what do my assessment results say"])
    assert.doesNotMatch(await ask(text,[status,learning]),/another student/,text);
  for (const text of ["What do Riya's assessment results mean?","explain my friend's assessment report","what do his assessment results mean for me?","show all students assessment results","show student assessment results","which student got the best assessment results?"]) {
    const answer = await ask(text,[status,learning,matches]);
    assert.doesNotMatch(answer,/Healthcare|Visual|Personality/,text);
    assert.match(answer,/only show your own Pathlynks data/,text);
  }
});
test("two assessments done and one pending: the finished ones are named, the pending one is counted", async () => {
  const mixedStatus = {...status,value:"2 assessments completed, 1 started and not finished; Learning Style; Personality"};
  for (const text of ["which assessments have I completed","Which assessments have I completed? Name them. Thanks"]) {
    const said = await ask(text,[mixedStatus]);
    assert.match(said,/2 assessments completed, 1 started and not finished[\s\S]*Learning Style[\s\S]*Personality/,text);
    assert.doesNotMatch(said,/can't verify/);
  }
});
test("chips under a PathLynks page or record are about that page, never study-abroad costs", async () => {
  const report = (await turn("where can I see my report?")).response;
  assert.match(report.message ?? "",/my-report/);
  assert.ok(chipsOf(report.ui).some(c=>/results mean/.test(c.ask)));
  for (const text of ["where can I see my report?","where is my report?","What is my assessment status?","show my saved careers","open my profile","where is my dashboard?","meri report kahan hai?","मेरे असेसमेंट दिखाओ"]) {
    const out = (await turn(text)).response;
    assert.deepEqual(chipsOf(out.ui).filter(c=>UNRELATED.test(c.ask) || /विदेश|स्कॉलरशिप|दस्तावेज़|videsh/i.test(c.ask)),[],text);
    assert.equal(chipsOf(out.ui).some(c=>c.ask===text),false,text);
  }
});
test("every record chip is a question its own reader answers, in each language", async () => {
  const facts:Fact[] = [status,learning,matches,{key:"quest_next_step",value:"Join a science club",source:"pathlynks"}];
  for (const group of ["results","matches","quest","why"] as const) for (const lang of ["en","hi-Latn","hi"] as const) for (const {ask:text} of questionChips(group,lang)) {
    if (/options|विकल्प/.test(text)) continue; // a guidance question, not a record
    const out = await turn(text,facts); // turn() fails when a knowledge search or a model answers
    assert.match(out.response.message ?? "",/Healthcare|Visual|Personality|science club/,text);
    assert.match(String(out.selectedTool),/^pathlynks_/,text);
  }
});
// 23 Dec, after the review.
test("learning style that cannot be read: said in the student's language; the English line stays as the widget knows it", async () => {
  for (const [q,re] of [["मेरी सीखने की शैली क्या है और मैं उसका क्या करूँ?",/^आपकी सीखने की शैली का नतीजा अभी पढ़ा नहीं जा सकता/],["mera learning style kya hai aur main uska kya karun",/^Aapka learning style result abhi padha nahi ja sakta/]] as const)
    for (const facts of [[],[{...status,value:"2 assessments completed"}],[status]]) {
      const {response} = await turn(q,facts);
      assert.match(response.message ?? "",re,q);
      assert.doesNotMatch(response.message ?? "",/I can't|yet\./,q);
      assert.match(response.message ?? "",/https:\/\/\S+/,q);
      // The live check in the widget replaces the English line only, so it is not started for another one.
      assert.equal(response.assessmentCheck,undefined,q);
    }
  const english = (await turn("what is my learning style and what should I do with it?")).response;
  assert.equal((english.message ?? "").split("\n")[0],styleMissing);
  assert.equal(english.assessmentCheck?.learning,true);
});
test("no finished assessment: no chip asks about results, matches or finished assessments that do not exist", async () => {
  for (const value of ["0 assessments completed","0 assessments completed, 1 started and not finished"])
    for (const text of ["what is my learning style and what should I do with it?","मेरी सीखने की शैली क्या है और मैं उसका क्या करूँ?","mera learning style kya hai aur main uska kya karun","what do my results mean for me?","Which assessments have I completed?","why does my first match fit me?"]) {
      const {response} = await turn(text,[{...status,value}]);
      const chips = chipsOf(response.ui);
      assert.match(response.message ?? "",/assessment|असेसमेंट/,text);
      assert.deepEqual(chips.filter(c=>/\bmy (?:results|top|first)|have I completed|mere (?:results|top|completed)|मेरे (?:रिजल्ट|असेसमेंट)|मेरा पहला/i.test(c.ask)),[],text);
      assert.ok(chips.length > 0,text);
    }
});
// 28 Dec (S-25x): two asks for the results in a row got the same block twice. The reply before is saved only as its receipt.
test("28 Dec (S-25x): asked again right after, the results come short and end in a choice between the top matches", async () => {
  const done = {...status, value:"3 assessments completed; Learning Style; Personality; Multiple Intelligence"};
  const top = {key:"career_matches", value:["Technology (fit: 97, careers: Tester)","Healthcare (fit: 96, careers: Doctor, Nurse)","Education (fit: 96, careers: Teacher)","Finance (fit: 95, careers: Auditor)"].join("; "), source:"pathlynks" as const};
  const ports = {getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable, getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable};
  const after = async (before: string, text: string, answer = "Your portal records are checked live.", over: Partial<PathlynksPort> = {}, facts: Fact[] = [done,top]) => (await runStudentTurn({
    kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynks: {...ports,...over}, pathlynksTimeoutMs: 100,
  }, { mode: "authenticated", auth, threadId: "t", turnId: "r", text, memory: { revision:"r1", messages:[{role:"user",text:before},{role:"assistant",text:answer}] as never, facts } })).response;
  const first = "What do my PathLynks records say about me? List my assessment results and what they mean for my career choice.";
  const again = await after(first,"Show my assessment results"), said = again.message ?? "";
  assert.match(said,/^In short: you have finished 3 assessments \(Learning Style, Personality, Multiple Intelligence\)/);
  assert.match(said,/Technology \(fit 97\)/);
  assert.match(said,/View Report/);
  assert.match(said,/Technology, Healthcare or Education\?$/);
  assert.doesNotMatch(said,/One thing to try|- Personality:/);
  assert.deepEqual(chipsOf(again.ui).map(c=>c.label),["Technology","Healthcare","Education"]);
  // The tap asks by place, so the name from the record is not saved as the student's own words, and the ask is one the record answers.
  assert.deepEqual(chipsOf(again.ui).map(c=>c.ask),["Why does my first match fit me?","Why does my second match fit me?","Why does my third match fit me?"]);
  assert.match((await after(first,"Why does my second match fit me?")).message ?? "",/Healthcare/);
  // A report that can be read says more than the short form could: its words are told, never replaced by it.
  const report = {getCombinedReportSummary: async () => ({status:"ok" as const,data:{summary:"Spatial reasoning is a strength.",recommendation:"Try a model-making club."}})};
  for (const q of ["Show my assessment results","What do my results mean for me?"]) assert.match((await after(first,q,undefined,report)).message ?? "",/Spatial reasoning is a strength/,q);
  // The reply before only named the finished assessments, or this ask is about one of them: the whole explanation.
  for (const [before,now] of [["Which assessments have I finished?","Show my assessment results"],[first,"What do my personality results mean?"],[first,"Explain my report"],[first,"Which assessments have I finished?"]] as const)
    assert.doesNotMatch((await after(before,now)).message ?? "",/^In short: /,`${before} -> ${now}`);
  // One match gives nothing to choose from.
  assert.doesNotMatch((await after(first,"Show my assessment results",undefined,{},[done,{...top,value:"Technology (fit: 97, careers: Tester)"}])).message ?? "",/^In short: /);
  // Another record, or an answer that was no record, came before: the whole explanation.
  for (const [before,answer] of [["Show my shortlist results",undefined],["Which assessments should I take?","Start with Learning Style."]] as const)
    assert.match((await after(before,"Show my assessment results",answer)).message ?? "",/What each one looks at:/,before);
  assert.match((await after("mere assessment results dikhao","mere assessment results dikhao")).message ?? "",/^Short mein: /);
  assert.match((await after("मेरे असेसमेंट के नतीजे दिखाओ","मेरे असेसमेंट के नतीजे दिखाओ")).message ?? "",/^संक्षेप में: /);
});
test("28 Dec: the results asked for in Hinglish or Hindi are explained in that language, and a list of assessments stays a list", async () => {
  const ports = {getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable};
  const latin = await ask("mere assessment results dikhao",[status,matches],ports), hindi = await ask("मेरे असेसमेंट के नतीजे दिखाओ",[status,matches],ports);
  assert.match(latin,/2 assessments poore kiye hain\. Har ek kya dekhta hai:\n- Learning Style: aap [\s\S]*Healthcare/); assert.doesNotMatch(latin,/I can't read|right now/);
  assert.match(hindi,/2 असेसमेंट पूरे किए हैं। हर एक क्या देखता है:\n- Learning Style: आप [\s\S]*Healthcare/); assert.doesNotMatch(hindi,/I can't read|right now/);
  for (const text of ["mera assessment ka result kya hai","mere assessment ka natija dikhao"]) assert.match(await ask(text,[status,matches],ports),/Healthcare/,text);
  for (const text of ["Mere completed assessments dikhao","मेरे असेसमेंट दिखाओ"]) { const m = await ask(text,[status,matches],ports); assert.match(m,/- Personality/,text); assert.doesNotMatch(m,/Healthcare|What each|kya dekhta|क्या देखता/,text); }
});
test("28 Dec (review): asked for the report itself, the reply says the chat did not open it; asked for the results it does not", async () => {
  const ports = {getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable};
  assert.match(await ask("explain my report",[status,matches],ports),/I can't open the report here\. /);
  assert.doesNotMatch(await ask("Show my assessment results.",[status,matches],ports),/can't open/);
});
test("28 Dec (S-25x): an assessment the chat has no words for is only named, and an unread name list gives the count", async () => {
  const ports = {getAssessmentStatus: unavailable, getCombinedReportSummary: unavailable};
  const said = await ask("Show my assessment results.",[{...status,value:"2 assessments completed; Resilience; Personality"},matches],ports);
  assert.match(said,/\n- Resilience\n- Personality: /);
  const counted = await ask("Show my assessment results.",[{...status,value:"3 assessments completed; Personality"},matches],ports);
  assert.match(counted,/You have finished 3 assessments\./); assert.doesNotMatch(counted,/looks at/);
});
