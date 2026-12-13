import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type PathlynksPort } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "syn-owner", tenantId: "pathlynks-preprod" };
const status = { key: "assessment_status", value: "2 assessments completed; Learning Style; Personality", source: "pathlynks" as const };
const learning = { key: "assessment_learning_style", value: "Visual", source: "pathlynks" as const };
type Fact = {key: string; value: string; source: "pathlynks" | "student-confirmed" | "vidysea"};
const unavailable = async () => ({ status: "unavailable" as const });
async function ask(text: string, facts: Fact[] = [], overrides?: Partial<PathlynksPort>) {
  const provider = studentProvider();
  const pathlynks = overrides && {
    getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable,
    getAssessmentStatus: unavailable, ...overrides,
  };
  const out = await runStudentTurn({
    kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, ...(pathlynks ? {pathlynks} : {}), pathlynksTimeoutMs: 100,
  }, { mode: "authenticated", auth, threadId: "t", turnId: "r", text, memory: { revision:"r1", messages:[], facts } });
  assert.deepEqual(provider.calls.filter(c => /kb-|student-explore/.test(c.skillName)), []);
  if (/another student/.test(out.response.message ?? "")) {
    assert.equal(out.selectedTool, undefined);
    assert.equal(out.openPage, undefined);
  }
  return out.response.message ?? "";
}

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
