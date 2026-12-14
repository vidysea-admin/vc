/**
 * r37 P0 (15 Dec, R37-8): a signed-in Vidysea student asked "What are my upcoming deadlines?" and got "I do not have access to your
 * personal calendar", while the site's signed profile carried the dates (open milestones, applications, saved scholarships). The deadline
 * ask now lists the dated rows the site sent, earliest first, overdue ones marked, with the Journey Map page. Never a guess.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
type Fact = { key: string; value: string; source: string };
function ask(text: string, facts: Fact[], tenantId = "vidysea-dev") {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth: { ...DEV, tenantId }, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
// NOW is 17 Oct 2026.
const MILESTONES: Fact = { key: "open_milestones", source: "vidysea", value:
  "Submit application (status: not started, deadline: 2026-09-01, for: MA Theatre at Example Uni Hamburg); " +
  "Submit application (status: not started, due: 2026-12-01, for: MA Heritage at Sample Uni Canterbury); Record a test result (status: not started)" };
const APPS: Fact = { key: "applications", source: "vidysea", value: "Example Uni Hamburg MA Theatre (status: draft, deadline: 2026-09-01)" };
const SCHOL: Fact = { key: "saved_scholarships", source: "vidysea", value: "Sample Grant (by: Sample Trust, deadline: 2027-02-10)" };

test("r37: 'what are my upcoming deadlines' lists the dated rows the site sent, earliest first, overdue marked, never 'no access'", async () => {
  for (const q of ["What are my upcoming deadlines?", "my deadlines", "when are my deadlines?", "meri deadlines kya hai?", "मेरी डेडलाइन क्या है?"]) {
    const out = await ask(q, [MILESTONES, SCHOL]);
    const m = out.response.message;
    assert.doesNotMatch(m, /access to your|calendar|application portal/i, `${q}: ${m}`);
    assert.match(m, /Hamburg/, `${q}: ${m}`);
    assert.match(m, /Canterbury/, `${q}: ${m}`);
    assert.match(m, /Sample Grant/, `${q}: ${m}`);
    assert.ok(m.indexOf("Hamburg") < m.indexOf("Canterbury") && m.indexOf("Canterbury") < m.indexOf("Sample Grant"), `${q}: earliest first: ${m}`);
    assert.match(m, /1 Sep 2026/, `${q}: ${m}`);
    assert.match(m, /overdue|nikal|बीत/i, `${q}: overdue marked: ${m}`);
    assert.doesNotMatch(m, /Record a test result/, `${q}: an undated row is not a deadline: ${m}`);
    assert.match(m, /journey/i, `${q}: the Journey Map page: ${m}`);
  }
});

test("r37: a deadline ask naming one university keeps that university's rows; the same application is not listed twice", async () => {
  const out = await ask("mera Hamburg wala application kab tak submit karna hai?", [MILESTONES, APPS]);
  const m = out.response.message;
  assert.match(m, /Hamburg/, m);
  assert.doesNotMatch(m, /Canterbury/, m);
  assert.match(m, /1 Sep 2026/, m);
  assert.equal(m.match(/1 Sep 2026/g)?.length, 1, `listed once: ${m}`);
});

test("r37: no dated rows gives a plain 'none saved' line with the page; no facts, another site or a general ask is untouched", async () => {
  const none = await ask("What are my upcoming deadlines?", [{ key: "open_milestones", source: "vidysea", value: "Record a test result (status: not started)" }]);
  assert.match(none.response.message, /no deadline|can't see any deadline|koi deadline/i, none.response.message);
  // A fact the student typed, or a PathLynks student, never becomes a Vidysea deadline list.
  const typed = await ask("What are my upcoming deadlines?", [{ ...MILESTONES, source: "student-confirmed" }]);
  assert.doesNotMatch(typed.response.message, /Hamburg/, typed.response.message);
  const pl = await ask("What are my upcoming deadlines?", [MILESTONES], "pathlynks-preprod");
  assert.doesNotMatch(pl.response.message, /Hamburg/, pl.response.message);
  // The general chip ("What are the usual application deadlines?") is not an own-record ask.
  const general = await ask("What are the usual application deadlines?", [MILESTONES]);
  assert.doesNotMatch(general.response.message, /Your deadlines on Vidysea/, general.response.message);
});

// Review (15 Dec, two blind reviewers): the cue answers a request to SEE the deadlines, never a statement, a feeling or another "until when".
test("r37 review: statements, feelings and other 'kab tak' asks never get the deadline list", async () => {
  for (const q of ["my deadline is tomorrow, can you review my SOP?", "I missed my deadline, can I get an extension?", "how do I manage my deadlines and stress",
    "I'm panicking about my deadlines", "I'm scared about my deadlines", "my deadlines are killing me", "What are my deadlines? I'm so worried",
    "Can my parents help me meet the deadline?", "mera visa kab tak milega", "mera result kab tak aayega?", "मेरा रिजल्ट कब तक आएगा"]) {
    const m = (await ask(q, [MILESTONES, SCHOL])).response.message;
    assert.doesNotMatch(m, /Your deadlines on Vidysea|Vidysea par aapki deadlines|Vidysea पर आपकी डेडलाइन/, `${q}: ${m}`);
  }
});

test("r37 review: invalid dates dropped, first label wins, a dash in a name kept, one unsafe row drops only that row", async () => {
  const odd: Fact = { key: "open_milestones", source: "vidysea", value:
    "Bad month (status: pending, deadline: 2026-13-45); Zero month (status: pending, due: 2026-00-10); " +
    "Submit SOP — Hamburg (status: pending, deadline: 2026-11-20); Pay fees @ bank (status: pending, deadline: 2026-11-21); " +
    "Injected (status: pending, deadline: 2026-11-22, for: X, deadline: 2020-01-01)" };
  const m = (await ask("What are my deadlines?", [odd])).response.message;
  assert.doesNotMatch(m, /45 13|10 00|Bad month|Zero month/, m);
  assert.match(m, /20 Nov 2026: Submit SOP — Hamburg/, m);
  assert.doesNotMatch(m, /Pay fees|@/, m);
  assert.match(m, /22 Nov 2026: Injected/, m);
  assert.doesNotMatch(m, /2020/, m);
});

test("r37 review: an application is folded into a milestone only when that milestone is the application itself; a cut list says so", async () => {
  const ms: Fact = { key: "open_milestones", source: "vidysea", value: "Book IELTS (status: pending, due: 2027-01-15, for: MSc CS at TU Hamburg); +3 more" };
  const ap: Fact = { key: "applications", source: "vidysea", value: "TU Hamburg MSc CS (status: draft, deadline: 2027-01-15)" };
  const m = (await ask("What are my deadlines?", [ms, ap])).response.message;
  assert.match(m, /Book IELTS/, m);
  assert.match(m, /15 Jan 2027: TU Hamburg MSc CS/, m);
  assert.match(m, /may not be every deadline/i, m);
});

// Review cycle 2 (15 Dec): advice asks are not a records read; the common phrasings are; a "Submit SOP" milestone never hides an application;
// 31 Feb is not a date; cue words never narrow the list; a dropped unsafe row makes the list partial; "ऑर्डर" is not a feeling.
test("r37 review c2: advice asks get no list; 'do I have any deadlines' and 'deadline for my X application' do", async () => {
  for (const q of ["What happens if I miss my deadline?", "What can I do if I miss my deadline?", "When can I extend my deadline?",
    "Tell me how to meet my deadlines", "What is my deadline extension policy?", "Can you show me how to plan for my deadlines"]) {
    const m = (await ask(q, [MILESTONES, SCHOL])).response.message;
    assert.doesNotMatch(m, /Your deadlines on Vidysea/, `${q}: ${m}`);
  }
  for (const q of ["Do I have any deadlines?", "What is the deadline for my Hamburg application?", "What are my next deadlines?"]) {
    const m = (await ask(q, [MILESTONES, SCHOL])).response.message;
    assert.match(m, /Your deadlines on Vidysea/, `${q}: ${m}`);
  }
});

test("r37 review c2: Submit SOP keeps the application; 31 Feb dropped; 'next' does not narrow; an unsafe row marks the list partial", async () => {
  const ms: Fact = { key: "open_milestones", source: "vidysea", value:
    "Submit SOP (status: pending, due: 2027-01-15, for: MSc CS at TU Hamburg); Next steps interview (status: pending, due: 2027-02-01); " +
    "Ghost (status: pending, deadline: 2027-02-31); Pay @ bank (status: pending, deadline: 2027-03-01)" };
  const ap: Fact = { key: "applications", source: "vidysea", value: "TU Hamburg MSc CS (status: draft, deadline: 2027-01-15)" };
  const m = (await ask("What are my next deadlines?", [ms, ap])).response.message;
  assert.match(m, /15 Jan 2027: Submit SOP/, m);
  assert.match(m, /15 Jan 2027: TU Hamburg MSc CS/, m);
  assert.match(m, /1 Feb 2027: Next steps interview/, m);
  assert.doesNotMatch(m, /Ghost|31 Feb|Pay @/, m);
  assert.match(m, /may not be every deadline/i, m);
  const hi = (await ask("मेरी अंडरग्रेजुएट डेडलाइन", [MILESTONES])).response.message;
  assert.match(hi, /Vidysea पर आपकी डेडलाइन|Your deadlines on Vidysea/, hi);
});
