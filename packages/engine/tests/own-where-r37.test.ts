// r37 P0 (15 Dec): a signed-in "where do I upload my documents?" (Vidysea) fell to the model, and "where can I see my report?" (PathLynks)
// got "I don't know that page yet". Navigation cues (OWN_WHERE in tools/catalog.ts) now name the site's own page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
const ask = async (tenantId: string, text: string) => (await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts: [], revision: "r1" } } as never)).response;

test("r37: Vidysea signed-in documents asks name the Documents page", async () => {
  for (const q of ["Where do I upload my documents?", "where can i upload documents", "Where are my documents?", "where can I see my uploaded documents", "documents kahan upload karu?", "दस्तावेज़ कहाँ अपलोड करूँ?"]) {
    const r = await ask("vidysea-dev", q);
    assert.match(r.message ?? "", /documents/i, q);
    assert.doesNotMatch(r.message ?? "", /Germany charge no tuition|I don't know that page/i, q);
    assert.ok((r.sources ?? []).some((s) => /document/i.test(`${s.title} ${s.url ?? ""}`)), q);
  }
});

test("r37: PathLynks signed-in report asks name My Report", async () => {
  for (const q of ["where can I see my report", "Where is my assessment report?", "where are my reports", "meri report kahan hai?"]) {
    const r = await ask("pathlynks-preprod", q);
    assert.doesNotMatch(r.message ?? "", /I don't know that page yet|Germany charge no tuition/i, q);
    assert.match(`${r.message} ${(r.sources ?? []).map((s) => s.url ?? "").join(" ")}`, /my-report|My Report/i, q);
  }
});

test("r37: a documents-needed question is not a page ask", async () => {
  const r = await ask("vidysea-dev", "What documents do I need to apply?");
  assert.ok(!(r.sources ?? []).some((s) => /\/student\/documents|Documents page/i.test(`${s.title} ${s.url ?? ""}`)) || /need|require/i.test(r.message ?? ""));
});
