// B2-a S-25: a signed-in PathLynks student who has started no assessment gets a plain "none finished yet" line, not "can't read".
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "stu-none", tenantId: "pathlynks-preprod" };
const turn = (text: string) => ({ mode: "authenticated" as const, auth, threadId: "th-1", turnId: "tu-1", text });
const deps = (pathlynks: PathlynksPort): StudentGraphDeps => ({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynks, pathlynksTimeoutMs: 50 });
const port = (assessment: unknown, report: unknown): PathlynksPort => ({
  getStudentProfile: async () => ({ status: "ok", data: null }),
  getSavedCareers: async () => ({ status: "ok", data: [] }),
  getCompareList: async () => ({ status: "ok", data: [] }),
  getAssessmentStatus: async () => assessment as never,
  getCombinedReportSummary: async () => report as never,
});
const NONE = { status: "ok", data: { status: "none", completed: 0, inProgress: 0, totalResponses: 0 } };
const DOWN = { status: "unavailable" };

test("S-25: zero completed assessments (read ok) says so plainly and never says 'can't read'", async () => {
  for (const text of ["List my assessment results", "what is my assessment status"]) {
    for (const report of [DOWN, { status: "ok", data: null }]) {
      const out = await runStudentTurn(deps(port(NONE, report)), turn(text));
      const m = out.response.message;
      assert.match(m, /You haven't finished any PathLynks assessment yet/u, `${text}: ${m}`);
      assert.match(m, /Know Yourself/u, m);
      assert.match(m, /once your school assigns them/u, m);
      assert.doesNotMatch(m, /can't read|can't verify|complete an assessment/iu, m);
    }
  }
});

test("S-25: a real read failure keeps the 'can't' wording", async () => {
  const out = await runStudentTurn(deps(port(DOWN, DOWN)), turn("List my assessment results"));
  assert.doesNotMatch(out.response.message, /You haven't finished any PathLynks assessment yet/u);
  assert.match(out.response.message, /can't/iu);
});

// Round 2 A: "none yet" only when nothing is completed AND nothing is started.
const memory = (value: string) => ({ revision: "synthetic", messages: [], facts: [{ key: "assessment_status", value, source: "pathlynks" as const }] }) as never;
const turnWithMemory = (text: string, value: string) => ({ ...turn(text), memory: memory(value) });

test("S-25 r2: a live row with work in progress is never 'none yet'", async () => {
  for (const row of [{ status: "in_progress", completed: 0, inProgress: 2, totalResponses: 5 }, { status: "in_progress", completed: 0, inProgress: 0, totalResponses: 5 }]) {
    const out = await runStudentTurn(deps(port({ status: "ok", data: row }, DOWN)), turn("List my assessment results"));
    const m = out.response.message;
    assert.doesNotMatch(m, /You haven't finished any PathLynks assessment yet/u, m);
    assert.match(m, /You've started .*assessments? but not finished/u, m);
    assert.match(m, /Know Yourself/u, m);
    assert.doesNotMatch(m, /can't read/iu, m);
  }
  const two = await runStudentTurn(deps(port({ status: "ok", data: { status: "in_progress", completed: 0, inProgress: 2, totalResponses: 5 } }, DOWN)), turn("List my assessment results"));
  assert.match(two.response.message, /started 2 assessments/u);
});

test("S-25 r2: the signed summary stays authoritative", async () => {
  // "0 completed, 3 started": not none, 3 started
  const a = await runStudentTurn(deps(port(DOWN, DOWN)), turnWithMemory("List my assessment results", "0 assessments completed, 3 started and not finished"));
  assert.doesNotMatch(a.response.message, /You haven't finished any PathLynks assessment yet/u, a.response.message);
  assert.match(a.response.message, /started 3 assessments but not finished/u, a.response.message);
  // summary "0 assessments completed" with no started part: none yet
  const b = await runStudentTurn(deps(port(DOWN, DOWN)), turnWithMemory("List my assessment results", "0 assessments completed"));
  assert.match(b.response.message, /You haven't finished any PathLynks assessment yet/u, b.response.message);
  // summary says 2 completed but live says 0: never none
  const c = await runStudentTurn(deps(port(NONE, DOWN)), turnWithMemory("List my assessment results", "2 assessments completed"));
  assert.doesNotMatch(c.response.message, /You haven't finished any PathLynks assessment yet/u, c.response.message);
});

test("S-25 r3: Hindi and Hinglish none-yet lines, and none-yet wins over names/status lines", async () => {
  const hi = await runStudentTurn(deps(port(NONE, DOWN)), turn("मेरा assessment status बताओ"));
  assert.match(hi.response.message, /[\u0900-\u097F]/u, hi.response.message);
  assert.doesNotMatch(hi.response.message, /You (?:don't have|haven't)|can't (?:read|verify)|started/u, hi.response.message);
  const started = await runStudentTurn(deps(port({ status: "ok", data: { status: "in_progress", completed: 0, inProgress: 2, totalResponses: 5 } }, DOWN)), turn("मेरा assessment status बताओ"));
  assert.match(started.response.message, /[\u0900-\u097F]/u, started.response.message);
  assert.doesNotMatch(started.response.message, /You've started/u, started.response.message);
  const hl = await runStudentTurn(deps(port(NONE, DOWN)), turn("mere assessment results dikhao"));
  assert.match(hl.response.message, /Aapne abhi koi PathLynks assessment poora nahi kiya hai/u, hl.response.message);
  assert.doesNotMatch(hl.response.message, /status: none|completed: 0|can't|You (?:don't have|haven't)/iu, hl.response.message);
  const en = await runStudentTurn(deps(port(NONE, DOWN)), turn("Which assessments have I completed?"));
  assert.match(en.response.message, /You haven't finished any PathLynks assessment yet/u, en.response.message);
  assert.doesNotMatch(en.response.message, /status: none|completed: 0|can't/iu, en.response.message);
});

test("S-25 r4: names ask with started work and nothing completed returns only the started line", async () => {
  const row = { status: "ok", data: { status: "in_progress", completed: 0, inProgress: 2, totalResponses: 5 } };
  const hl = await runStudentTurn(deps(port(row, DOWN)), turn("mere assessment results dikhao"));
  assert.match(hl.response.message, /Aapne 2 assessment shuru kiye hain/u, hl.response.message);
  assert.doesNotMatch(hl.response.message, /status:|completed:|can't|verify|names/iu, hl.response.message);
  const en = await runStudentTurn(deps(port(row, DOWN)), turn("which assessments did I complete"));
  assert.match(en.response.message, /You've started 2 assessments but not finished them/u, en.response.message);
  assert.doesNotMatch(en.response.message, /status:|completed:|can't|verify|names/iu, en.response.message);
});

// 25 Dec (S-25, both graders): the second "Show my assessment results" printed the whole first reply again.
test("S-25: asked again with still nothing finished, the reply is short and new; the link and the first answer stay", async () => {
  const NONE_ROW = port(NONE, DOWN);
  for (const [text, again] of [["Show my assessment results", /^Nothing has changed since I last checked/u], ["mere assessment results dikhao", /^Pichhli baar/u], ["मेरा assessment status बताओ", /^पिछली बार/u]] as const) {
    const first = (await runStudentTurn(deps(NONE_ROW), turn(text))).response.message;
    assert.doesNotMatch(first, again, "the first answer is the full one");
    let last = first;
    for (let i = 0; i < 2; i++) { // a third ask is no full block either
      const mem = { revision: "synthetic", messages: [{ role: "user", text }, { role: "assistant", text: last }], facts: [] } as never;
      const out = await runStudentTurn(deps(NONE_ROW), { ...turn(text), memory: mem });
      last = out.response.message;
      assert.match(last, again); assert.ok(last.length < first.length, last); assert.match(last, /Know Yourself|खुद को जानें/u, last);
    }
  }
  // Work has started since: that is news, so it is told in full.
  const told = { revision: "synthetic", messages: [{ role: "assistant", text: (await runStudentTurn(deps(NONE_ROW), turn("Show my assessment results"))).response.message }], facts: [] } as never;
  const news = await runStudentTurn(deps(port({ status: "ok", data: { status: "in_progress", completed: 0, inProgress: 2, totalResponses: 5 } }, DOWN)), { ...turn("Show my assessment results"), memory: told });
  assert.match(news.response.message, /started 2 assessments/u);
});

// 25 Dec, live re-walk: the API saves a record reply only as a neutral line, so the first answer's words are never in the history.
test("S-25: the saved neutral line after a question about the results counts as told; after another record, or a failed read, it does not", async () => {
  const RECEIPT = "Your portal records are checked live. Ask again to see the current result.";
  const again = async (before: string, saved = RECEIPT, text = "Show my assessment results") => (await runStudentTurn(deps(port(NONE, DOWN)),
    { ...turn(text), memory: { revision: "synthetic", messages: [{ role: "user", text: before }, { role: "assistant", text: saved }], facts: [] } as never })).response.message ?? "";
  for (const before of ["What do my PathLynks records say about me? List my assessment results and what they mean for my career choice.", "Show my assessment results", "मेरे असेसमेंट के नतीजे दिखाओ"])
    // 29 Dec (S-25): "since I last checked" only for the very same ask; another way of asking gets the plain short line
    assert.match(await again(before), before === "Show my assessment results" ? /^Nothing has changed since I last checked/u : /^No assessment is finished yet, so there are no results to show\./u, before);
  assert.match(await again("Show my assessment results", RECEIPT, "What do my assessment results mean?"), /^No assessment is finished yet, so there are no results to show\./u);
  for (const before of ["What is my next activity?", "What do you remember about me?", "Show my shortlist results", "What does my progress report say?", "Is my school report card linked?", "Show my career match results", "What do my goals results say?", "mera report dikhao"]) assert.match(await again(before), /^You haven't finished any/u, before);
  assert.match(await again("Show my assessment results", "I can't read your results right now."), /^You haven't finished any/u);
});
