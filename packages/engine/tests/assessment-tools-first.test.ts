import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type PathlynksPort } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "syn-owner", tenantId: "pathlynks-preprod" };
const status = { key: "assessment_status", value: "2 assessments completed; Learning Style; Personality", source: "pathlynks" as const };
const learning = { key: "assessment_learning_style", value: "Visual", source: "pathlynks" as const };
type Fact = {key: string; value: string; source: "pathlynks" | "student-confirmed" | "vidysea"};
const unavailable = async () => ({ status: "unavailable" as const });
async function reply(text: string, facts: Fact[] = [], overrides?: Partial<PathlynksPort>, tenantId = auth.tenantId) {
  const provider = studentProvider();
  const pathlynks = overrides && {
    getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable,
    getAssessmentStatus: unavailable, ...overrides,
  };
  const out = await runStudentTurn({
    kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, ...(pathlynks ? {pathlynks} : {}), pathlynksTimeoutMs: 100,
  }, { mode: "authenticated", auth: {...auth,tenantId}, threadId: "t", turnId: "r", text, memory: { revision:"r1", messages:[], facts } });
  assert.deepEqual(provider.calls.filter(c => /kb-|student-explore/.test(c.skillName)), []);
  if (/another student/.test(out.response.message ?? "")) {
    assert.equal(out.selectedTool, undefined);
    assert.equal(out.openPage, undefined);
    assert.equal(out.response.assessmentCheck, undefined);
  }
  return out.response;
}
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
