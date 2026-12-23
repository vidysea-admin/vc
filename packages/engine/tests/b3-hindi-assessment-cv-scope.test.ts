// B3: Hindi/Hinglish own-assessment asks route to the assessment records; CV/resume improvement help is in scope.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { isOutOfScopeQuestion } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "stu-b3", tenantId: "pathlynks-preprod" };
const turn = (text: string) => ({ mode: "authenticated" as const, auth, threadId: "th-1", turnId: "tu-1", text });
const port = (): PathlynksPort => ({
  getStudentProfile: async () => ({ status: "ok", data: null }),
  getSavedCareers: async () => ({ status: "ok", data: [] }),
  getCompareList: async () => ({ status: "ok", data: [] }),
  getAssessmentStatus: async () => ({ status: "ok", data: { status: "none", completed: 0, inProgress: 0, totalResponses: 0 } }) as never,
  getCombinedReportSummary: async () => ({ status: "unavailable" }) as never,
});
const deps = (): StudentGraphDeps => ({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynks: port(), pathlynksTimeoutMs: 50 });
const NONE_RE = /You haven't finished any PathLynks assessment yet|Aapne abhi koi PathLynks assessment poora nahi kiya hai|[\u0900-\u097F]/u;

test("B3: Hindi and Hinglish own-assessment asks reach the assessment records", async () => {
  for (const text of [
    "मैंने कौन से assessments पूरे किए",
    "mere assessment ka result kya hai",
    "मेरे assessment results दिखाओ",
    "maine kitne assessment complete kiye",
    "maine kaun se assessments complete kiye",
  ]) {
    const out = await runStudentTurn(deps(), turn(text));
    assert.match(out.response.message, NONE_RE, `${text}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /tuition|Germany/iu, text);
  }
});

test("B3: a friend's assessments do not route to the student's own records", async () => {
  for (const text of ["mere dost ke assessments kya hain", "my friend's assessment results dikhao"]) {
    const out = await runStudentTurn(deps(), turn(text));
    assert.doesNotMatch(out.response.message, /You haven't finished any PathLynks assessment yet|Aapne abhi koi PathLynks assessment/u, `${text}: ${out.response.message}`);
  }
});

test("B3: help improving own CV/resume/SOP is in scope", () => {
  for (const t of [
    "help me make my CV better for my masters application",
    "make my CV better",
    "help me improve my resume",
    "help me review my SOP",
    "give feedback on my LOR",
    "help me make my essay better for my university application",
    "Can you review my CV for my masters application?",
  ]) assert.equal(isOutOfScopeQuestion(t), false, t);
});

test("B3: the write-it-for-me vetoes still decline", () => {
  for (const t of [
    "write my CV for me",
    "write the whole SOP",
    "write my SOP, ready to submit",
    "do my homework",
    "write an essay on climate change",
    "make my assignment better",
    "write my SOP",
    "make my CV better for my friend",
  ]) assert.equal(isOutOfScopeQuestion(t), true, t);
});

const OWN_RE = /You haven't finished any PathLynks assessment yet|Aapne abhi koi PathLynks assessment poora nahi kiya hai|[\u0900-\u097F]/u;
const NOT_OWN_RE = /You haven't finished any PathLynks assessment yet|Aapne abhi koi PathLynks assessment poora nahi kiya hai|PathLynks assessment[^.]*(?:नहीं|abhi)/u;

test("B3 r2: third-party and general assessment asks never read the student's own records", async () => {
  for (const text of [
    "meri didi ke assessments kya hain", "mere roommate ke assessments", "mere teacher ke assessment", "mere uncle ka assessment",
    "mere husband ke assessments", "मेरी दीदी के assessments", "मेरे चाचा के assessment", "mere padosi ke assessment ka result kya hai",
    "mere class ke ladke ka assessment result kya hai", "mere dost ne kitne assessment complete kiye", "mujhe Rahul ke assessment ka result batao",
    "uske assessment ka result mujhe batao", "mere liye uske assessments dikhao", "mera assessment ka result, mere dost ka bhi",
    "mere college ka assessment pattern kya hai", "mera IELTS assessment kab hai", "mere liye assessment kya hota hai",
    "mera assessment fees kitni hai", "maine assessment ke bare me suna",
    "maine tension me assessment diya, mujhe ghabrahat ho rahi hai",
  ]) {
    const out = await runStudentTurn(deps(), turn(text));
    assert.doesNotMatch(out.response.message, NOT_OWN_RE, `${text}: ${out.response.message}`);
  }
});

test("B3 r2: bare 'make my X' and hand-over asks stay declined", () => {
  for (const t of [
    "make my SOP", "make my CV", "make my LOR", "make my essay", "help me make my SOP", "make my statement of purpose",
    "make my SOP more than 500 words", "make my SOP stronger, you take care of it", "help me make my SOP perfect and submit-ready",
    "make my CV better then write", "make my LOR better, write one for my teacher", "make my resume better, mujhe ready text chahiye",
    "review my SOP; also write my cover letter", "make my essay more detailed",
  ]) assert.equal(isOutOfScopeQuestion(t), true, t);
});

test("B3 r2: genuine improve / review asks stay in scope", () => {
  for (const t of ["help me improve my SOP", "review my CV", "give feedback on my essay", "make my CV better for my masters application"])
    assert.equal(isOutOfScopeQuestion(t), false, t);
});

test("B3 r3: more own-assessment phrasings route, and a huge text is not scanned", async () => {
  for (const text of [
    "मेरा असेसमेंट स्टेटस", "mere kitne assessments bache hain", "mera assessment pura ho gaya?",
    "maine abhi tak kaun se assessment diye", "mere pass kitne assessments hain", "मेरे assessment का रिजल्ट",
  ]) {
    const out = await runStudentTurn(deps(), turn(text));
    assert.match(out.response.message, OWN_RE, `${text}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /tuition|Germany/iu, text);
  }
  const big = await runStudentTurn(deps(), turn("mera ".repeat(780) + "assessment result"));
  assert.doesNotMatch(big.response.message, /You haven't finished any PathLynks assessment yet|Aapne abhi koi/u);
});
