// 28 Dec (T-048): fixed lines of a Hindi or Hinglish turn are in that language, not English.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, reportMessage, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "syn-owner", tenantId: "pathlynks-preprod" };
const unavailable = async () => ({ status: "unavailable" as const });
async function ask(text: string, overrides: Partial<PathlynksPort> = {}, extra: Partial<StudentGraphDeps> = {}) {
  const pathlynks = { getStudentProfile: unavailable, getSavedCareers: unavailable, getCompareList: unavailable, getAssessmentStatus: unavailable, ...overrides };
  const out = await runStudentTurn({
    kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, pathlynks, pathlynksTimeoutMs: 100, ...extra,
  }, { mode: "authenticated", auth, threadId: "t", turnId: "r", text, memory: { revision: "r1", messages: [], facts: [] } });
  return out.response.message ?? "";
}
const noLatinSentence = (s: string) => assert.doesNotMatch(s, /\b(?:I can't|I don't see|You have|Your)\b/, s);

test("no Combined Report on the account: English stays as it was (the other languages are in NO_REPORT_LINE, checked by the table test)", async () => {
  const none = { getCombinedReportSummary: async () => ({ status: "ok" as const, data: null }) };
  const en = await ask("show my combined report", none);
  assert.match(en, /I don't see a Combined Report/);
});

test("assessment names that cannot be read: said in the language of the ask", async () => {
  const hl = await ask("mere kaun se assessments complete hue hain, naam batao");
  noLatinSentence(hl);
  assert.match(hl, /nahi/i);
});

test("report summary labels follow the language", () => {
  const row = { summary: "Likes drawing.", strengths: ["Focus"], areasToGrow: ["Speed"], recommendation: "Try design." };
  assert.match(reportMessage(row) ?? "", /Your Pathlynks Combined Report, in short:[\s\S]*Strengths: Focus/);
  const hi = reportMessage(row, undefined, "hi") ?? "";
  assert.match(hi, /खूबियाँ/); assert.doesNotMatch(hi, /Strengths|Areas to grow|in short/);
  const hl = reportMessage(row, undefined, "hi-Latn") ?? "";
  assert.match(hl, /Aapki/); assert.doesNotMatch(hl, /Strengths|Areas to grow|in short/);
});

test("the three no-report lines say the same thing: nothing found, in each language", async () => {
  const { NO_REPORT_LINE } = await import("../src/student/lang.js");
  assert.match(NO_REPORT_LINE.hi, /[\u0900-\u097F]/);
  assert.match(NO_REPORT_LINE["hi-Latn"], /nahi/);
  assert.doesNotMatch(NO_REPORT_LINE.hi, /\b(?:I|don't|see|your)\b/i);
});

test("the widget's live page check knows the lines the engine says in each language", async () => {
  const { readFileSync } = await import("node:fs");
  const lang = await import("../src/student/lang.js");
  const widget = readFileSync(new URL("../../../apps/widget/src/vc-widget.js", import.meta.url), "utf8");
  for (const table of [lang.MISSING_ASSESSMENT_NAMES_BY_LANG, lang.MISSING_LEARNING_STYLE_BY_LANG])
    for (const line of Object.values(table)) assert.ok(widget.includes(line), line);
});
