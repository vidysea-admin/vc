import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent } from "../src/student/classify.js";
import { runStudentTurn, type PathlynksPort } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

test("T-077: saved career goal uses the same recall path as career goal, not Favourites", () => {
  for (const q of [
    "What is my saved career goal, and which subject did I say I want to study?",
    "What is my saved career goal?", "Which career goal did I save?",
  ]) assert.equal(classifyIntent(q), "search_kb", q);
  for (const q of ["Show my saved careers", "Which career did I save?", "Show my saved careers and my career goal"])
    assert.equal(classifyIntent(q), "pathlynks_saved_careers", q);
  assert.equal(classifyIntent("Delete my saved career goal"), "data_erasure");
});

test("T-077.2: the student's own report answers interpretation questions", () => {
  for (const q of [
    "What is my learning style?", "What’s my preferred learning style?",
    "Explain my assessment results.", "What do my assessment results say about how I learn?",
    "Show my multiple intelligence report", "Mera learning style kya hai?",
    "मेरी सीखने की शैली क्या है?",
  ]) assert.equal(classifyIntent(q), "pathlynks_report", q);
});

test("T-077.2: own plans and recorded activities reach the Career Quest reader", () => {
  for (const q of [
    "What is the first task in my one-week profile building plan?",
    "What's the next step on my weekly plan?", "Show my profile-building plan",
    "What is my next task in Career Quest?", "Mere weekly plan mein agla step kya hai?",
    "What extracurricular activity have I saved in my profile?",
    "Which activities did I log?", "Show my saved extracurricular activities",
    "मेरे प्लान में अगला कदम क्या है?",
  ]) assert.equal(classifyIntent(q), "pathlynks_year_plan", q);
});

test("T-077.2: general advice stays general and existing routes retain priority", () => {
  for (const q of [
    "What is a learning style?", "How can I improve my learning style?",
    "What extracurricular activities should I put on my resume?",
    "What is the first task in a one-week profile building plan?",
    "Suggest a weekly plan for me", "What is my next task in a programming course?",
    "Should I put my extracurricular activities on my CV?",
    "My friend is asking what is my learning style?",
  ]) assert.ok(!["pathlynks_report", "pathlynks_year_plan"].includes(classifyIntent(q)),q);
  assert.equal(classifyIntent("Show my assessment results."),"pathlynks_assessment");
  assert.equal(classifyIntent("What is my assessment status?"),"pathlynks_assessment");
  assert.equal(classifyIntent("Where can I see my assessment results?"),"navigate_steps");
  assert.equal(classifyIntent("Show my journey map progress"),"vidysea_journey_maps");
  assert.equal(classifyIntent("Delete my learning style"),"data_erasure");
});

test("T-077.2: signed-in questions use the verified student's plan and report, never a guest's", async () => {
  const reads: string[] = [];
  const unavailable = async () => ({ status: "unavailable" as const });
  const pathlynks: PathlynksPort = {
    getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable, getAssessmentStatus: unavailable,
    getQuestPlan: async id => {
      reads.push("plan:" + id);
      return { status: "ok", data: { planTitle: "One week", nextStep: "Review biology diagrams", activitiesLogged: 2 } };
    },
    getCombinedReportSummary: async id => {
      reads.push("report:" + id);
      return { status: "ok", data: { summary: "Learns through labelled diagrams" } };
    },
  };
  const deps = { pathlynks, kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG };
  const auth = { role: "student" as const, studentId: "syn-A", tenantId: "pathlynks-preprod" };
  for (const [text, expected] of [
    ["What is the first task in my one-week profile building plan?", /Review biology diagrams/],
    ["What is my learning style?", /Learns through labelled diagrams/],
  ] as const) {
    const result = await runStudentTurn(deps, { mode: "authenticated", auth, threadId: "th", turnId: "tu", text });
    assert.match(result.response.message ?? "", expected);
    const guest = await runStudentTurn(deps, { mode: "anonymous", text });
    assert.doesNotMatch(guest.response.message ?? "", expected);
  }
  assert.deepEqual(reads, ["plan:syn-A", "report:syn-A"]);
});
