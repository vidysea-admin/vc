/**
 * 7 Dec (Umesh: "pathlynks change bhi kar"): PathLynks pre-prod has no database reader in VC, so "my saved careers", "my top career matches" and
 * the other own-data asks only named the page ("I can't read your PathLynks results from the chat yet"). The site's signed profile may now carry
 * these lists (live facts, source pathlynks); VC lists them with the page line. A fact from any other source is never read as the list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const PL = { role: "student" as const, studentId: "stu-A", tenantId: "pathlynks-preprod" };
type Fact = { key: string; value: string; source: string };
function ask(text: string, facts: Fact[], auth: typeof PL = PL) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
const SAVED: Fact = { key: "saved_careers", source: "pathlynks", value: "Doctor; Physiotherapist; +3 more" };
const MATCHES: Fact = { key: "career_matches", source: "pathlynks", value: "Healthcare (fit: 82, careers: Doctor, Nurse); Design (fit: 64)" };

test("my saved careers: listed from the site's own profile with the count not shown and the page line; no 'can't read' text", async () => {
  const out = await ask("show my saved careers", [SAVED]);
  const m = out.response.message ?? "";
  assert.equal(out.response.state, "ok");
  assert.match(m, /^Your saved careers on PathLynks:\n- Doctor\n- Physiotherapist\n\.\.\.and 3 more\./u, m);
  assert.doesNotMatch(m, /can't read/i, m);
});

test("my top career matches: the categories with their fit and careers", async () => {
  const out = await ask("what are my top career matches", [MATCHES]);
  const m = out.response.message ?? "";
  assert.match(m, /Your top career matches on PathLynks:/u, m);
  assert.match(m, /- Healthcare — fit: 82, careers: Doctor, Nurse/u, m);
  assert.match(m, /- Design — fit: 64/u, m);
});

test("no PathLynks fact, or a fact from another source: the page reply stays, never a guessed list", async () => {
  for (const facts of [[], [{ ...SAVED, source: "student-confirmed" }], [{ ...SAVED, source: "vidysea" }]]) {
    const m = (await ask("show my saved careers", facts)).response.message ?? "";
    assert.doesNotMatch(m, /Physiotherapist/u, m);
  }
});

test("a Vidysea student is never shown a PathLynks list from this path", async () => {
  const m = (await ask("show my saved careers", [SAVED], { ...PL, tenantId: "vidysea-dev" })).response.message ?? "";
  assert.doesNotMatch(m, /Your saved careers on PathLynks/u, m);
});

test("review 7 Dec: a list the site already cut says 'at least' (the count is a floor)", async () => {
  const cut: Fact = { key: "saved_careers", source: "pathlynks", value: "Doctor; Nurse; +8 more; more not shown" };
  const m = (await ask("show my saved careers", [cut])).response.message ?? "";
  assert.match(m, /\.\.\.and at least 8 more\./u, m);
  const plain = (await ask("show my saved careers", [SAVED])).response.message ?? "";
  assert.doesNotMatch(plain, /at least/u, plain);
});

test("review 7 Dec r2: a site-cut list with nothing more counted still says there are more", async () => {
  const cut: Fact = { key: "compare_list", source: "pathlynks", value: "Doctor; Nurse; more not shown" };
  const m = (await ask("show my compare list", [cut])).response.message ?? "";
  assert.match(m, /- Nurse\n\.\.\.and more\./u, m);
});
