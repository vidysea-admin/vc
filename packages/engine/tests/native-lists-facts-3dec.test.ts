/**
 * 3 Dec (Umesh: "I cannot check your individual application status here ... ye tho as per the plan nhi hai"; Vidysea tester T-SI-9 / N2):
 * Vidysea dev has no database reader, so "my applications" and the other signed-in lists only named the page, and several phrasings never
 * reached the tool. The site already sends these lists in the student's own signed profile (live facts, source vidysea); VC now lists them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent } from "../src/student/classify.js";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
type Fact = { key: string; value: string; source: string };
function ask(text: string, facts: Fact[]) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
const APPS: Fact = { key: "applications", source: "vidysea", value: "Example University MSc Data Science (status: submitted, deadline: 2027-01-15); Synthetic Institute (Main Campus) MBA (status: draft); +2 more" };

test("own application asks reach the applications tool; general application questions do not", () => {
  for (const q of ["what is my application status", "my applications", "where is my application", "where are my applications",
    "what's the status of my university applications", "show me the status of my applications", "मेरे आवेदन की स्थिति क्या है", "मेरे आवेदन दिखाओ", "मेरी एप्लीकेशन का स्टेटस क्या है"]) {
    assert.equal(classifyIntent(q), "vidysea_applications", q);
  }
  for (const q of ["how do university applications work", "where is the application form for IELTS", "what is the status of applications in Germany this year", "आवेदन कैसे करें"]) {
    assert.notEqual(classifyIntent(q), "vidysea_applications", q);
  }
});

test("review: the bare list asks reach their list tool, the page recipes keep theirs, including a curly apostrophe", () => {
  for (const [q, tool] of [["my saved scholarships", "vidysea_saved_scholarships"], ["my journey map", "vidysea_journey_maps"],
    // The page recipes keep "my scholarships" / "my favourites" (TF-5, T4).
    ["my scholarships", "navigate_steps"], ["my favourites", "navigate_steps"], ["where are my favourites", "navigate_steps"],
    // review 2: every spelling of "where is" and a curly apostrophe route the same way
    ["where's my favourites", "navigate_steps"], ["where’s my favourites", "navigate_steps"], ["where's my journey map", "navigate_steps"], ["where’s my journey map", "navigate_steps"], ["where is my journey map", "navigate_steps"], ["where are my journey maps", "vidysea_journey_maps"],
    ["what’s my applications", "vidysea_applications"], ["how’s my visa", "vidysea_visa"], ["show my journey map page", "vidysea_journey_maps"], ["my visa applications", "vidysea_visa"], ["where’s my application", "vidysea_applications"]] as const) {
    assert.equal(classifyIntent(q), tool, q);
  }
  for (const q of ["make my journey map", "my applications got rejected", "where is my scholarship money", "how many applications should I send"]) {
    assert.ok(!/^vidysea_(?:applications|saved_scholarships|journey_maps)$/.test(classifyIntent(q)), q);
  }
});

test("review 2: 'where’s my favourites' opens the Favourites page steps end to end, as 'where are my favourites' does", async () => {
  for (const q of ["where are my favourites", "where's my favourites", "where’s my favourites"]) {
    const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100,
      navCatalogue: async () => ({ routes: [{ path: "/student/journey-details", file: "x" }] }) } as unknown as StudentGraphDeps;
    const out = await runStudentTurn(deps, { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text: q, memory: { messages: [], facts: [], revision: "r1" } } as never);
    assert.match(out.response.message, /section=favourites/, `${q}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /don't know that page/i, q);
  }
});

test("review: a guest or a PathLynks student is never shown a Vidysea list, even with a vidysea fact present", async () => {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  const pl = await runStudentTurn(deps, { mode: "authenticated", auth: { ...DEV, tenantId: "pathlynks-preprod" }, threadId: "th-1", turnId: "tu-1", text: "what is my application status", memory: { messages: [], facts: [APPS], revision: "r1" } } as never);
  assert.doesNotMatch(pl.response.message, /Example University|Your applications on Vidysea/, pl.response.message);
  const guest = await runStudentTurn(deps, { mode: "anonymous", text: "what is my application status", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(guest.response.message, /Example University|Your applications on Vidysea/, guest.response.message);
});

test("review: a very long name is cut on its own, so the status survives", async () => {
  const out = await ask("what is my application status", [{ key: "applications", source: "vidysea", value: `${"😀".repeat(150)} (status: offer received)` }]);
  assert.match(out.response.message, /\.\.\. — status: offer received/, out.response.message);
  assert.doesNotMatch(out.response.message, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, "no half emoji");
});

test("my applications with no Vidysea reader: listed from the site's profile, with the count not shown and the page", async () => {
  for (const [text, head] of [["what is my application status", "Your applications on Vidysea:"], ["meri application ka status kya hai", "Vidysea par aapke applications:"],
    ["मेरे आवेदन की स्थिति क्या है", "Vidysea पर आपके आवेदन:"]] as const) {
    const out = await ask(text, [APPS]);
    const m = out.response.message;
    assert.ok(m.startsWith(`${head}\n- Example University MSc Data Science — status: submitted, deadline: 2027-01-15\n- Synthetic Institute (Main Campus) MBA — status: draft`), `${text}: ${m}`);
    assert.match(m, /(?:and 2 more|aur 2 aur hain|और 2 और हैं)/, "the rows not shown are counted");
    assert.doesNotMatch(m, /\+2 more|cannot check|can't (?:see|read)/i, m);
    assert.ok(out.response.sources.some((s) => /journey-details|applications/.test(s.url ?? "")), "the applications page is linked");
  }
});

test("other lists come from their own facts; a missing, student-typed or PathLynks fact is never read as the list", async () => {
  const jm = await ask("show my journey maps", [{ key: "journey_plans", source: "vidysea", value: "MSc Physics (at: Example University, in: Germany, offer: pending)" }]);
  assert.ok(jm.response.message.startsWith("Your journey maps on Vidysea:\n- MSc Physics — at: Example University, in: Germany, offer: pending"), jm.response.message);
  const sc = await ask("show my saved scholarships", [{ key: "saved_scholarships", source: "vidysea", value: "Example Merit Award (by: Example Trust, deadline: 2027-03-01)" }]);
  assert.ok(sc.response.message.startsWith("Your saved scholarships on Vidysea:\n- Example Merit Award — by: Example Trust, deadline: 2027-03-01"), sc.response.message);
  for (const facts of [[], [{ ...APPS, source: "student-confirmed" }], [{ ...APPS, source: "pathlynks" }]]) {
    const out = await ask("what is my application status", facts);
    assert.doesNotMatch(out.response.message, /Example University|Your applications on Vidysea/, out.response.message);
    assert.match(out.response.message, /can't read your Vidysea records|can't see your Vidysea data/i, out.response.message);
  }
});
