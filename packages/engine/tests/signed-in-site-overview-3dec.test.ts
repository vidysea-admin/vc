/**
 * 3 Dec (Vidysea retest C-S1): a signed-in student asking "What is Vidysea?" got the knowledge-base stub, while a guest got the fixed overview with
 * University Finder and College Compare. The overview is site help, not student data, so a signed-in student on a Vidysea site gets it too.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { vidyseaPublicGuidance } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

function ask(text: string, tenantId: string) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts: [], revision: "r1" } } as never);
}

test("signed-in on Vidysea: 'What is Vidysea?' gets the site overview with its sources, in English or Hindi", async () => {
  const en = await ask("What is Vidysea?", "vidysea-dev");
  assert.match(en.response.message, /^Vidysea helps students explore study options\./, en.response.message);
  assert.ok(en.response.sources.length > 0, "the overview carries its sources");
  assert.doesNotMatch(en.response.message, /sign in/i, "no sign-in note for a signed-in student");
  const hi = await ask("Vidysea क्या है?", "vidysea-dev");
  assert.match(hi.response.message, /^Vidysea छात्रों को/, hi.response.message);
});

test("T-077: only guests need the sign-in instruction for College Compare in both languages", async () => {
  for (const [question, login] of [["Vidysea क्या है?", /साइन इन/], ["What is Vidysea?", /sign in/i]] as const) {
    const guest = vidyseaPublicGuidance(question);
    assert.ok(guest);
    assert.match(guest.message, /College Compare/);
    assert.match(guest.message, login);
    const { response } = await ask(question, "vidysea-dev");
    assert.match(response.message, /College Compare/);
    assert.doesNotMatch(response.message, /sign in|साइन इन/i);
    assert.deepEqual(response.sources, guest.sources);
  }
});

test("the overview stays on its own site: a PathLynks student asking about Vidysea is not given it, and a study question is not", async () => {
  const pl = await ask("What is Vidysea?", "pathlynks-preprod");
  assert.doesNotMatch(pl.response.message, /^Vidysea helps students explore study options\./, pl.response.message);
  const study = await ask("What is the cost of living in Germany?", "vidysea-dev");
  assert.doesNotMatch(study.response.message, /^Vidysea helps students explore study options\./, study.response.message);
});
