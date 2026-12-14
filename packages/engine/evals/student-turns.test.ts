/** W14: the offline "what did the student mean" set. Asserts STRUCTURE and scoring math only; never an accuracy threshold for the rules. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { STUDENT_TOOLS } from "../src/student/graph.js";
import {
  INTENTS,
  EXTRA_INTENTS,
  RECORDS,
  ORIGINS,
  loadStudentTurns,
  parseStudentTurns,
  rulesContender,
  scoreContender,
  formatTable,
  type StudentTurnRow,
  type Contender,
} from "./student-turns.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const FIXTURE = join(here, "fixtures", "student-turns.jsonl");

function row(id: string, over: Partial<StudentTurnRow> = {}): StudentTurnRow {
  return {
    id,
    origin: "probe",
    site: "vidysea",
    role: "signed-in",
    lang: "en",
    history: [],
    text: "Show my shortlisted programmes.",
    expect: { intent: "vidysea_shortlisted_programmes", record: "vidysea_shortlisted_programmes", refersTo: null },
    unseen: false,
    ...over,
  };
}

test("the closed lists come from the code: every registered student tool is an intent, own-record tools are the records", () => {
  const registered = STUDENT_TOOLS.map((t) => t.name).filter((n) => n !== "ask_knowledge_base" && n !== "get_session");
  for (const name of registered) assert.ok(INTENTS.includes(name), `intent list is missing ${name}`);
  for (const extra of EXTRA_INTENTS) assert.ok(INTENTS.includes(extra));
  assert.equal(INTENTS.length, new Set(INTENTS).size, "intent ids are unique");
  assert.ok(RECORDS.includes("none") && RECORDS.includes("vidysea_shortlisted_programmes") && RECORDS.includes("pathlynks_assessment") && RECORDS.includes("profile_view"));
  for (const rec of RECORDS) assert.ok(rec === "none" || INTENTS.includes(rec), `record ${rec} is not a tool id`);
});

test("a label typo fails the parse, with the line number", () => {
  const good = JSON.stringify(row("ST-001"));
  assert.equal(parseStudentTurns(good, "inline").length, 1);
  const badIntent = JSON.stringify(row("ST-002", { expect: { intent: "vidysea_shortlist", record: "none", refersTo: null } }));
  assert.throws(() => parseStudentTurns(`${good}\n${badIntent}`, "inline"), /inline:2/);
  const badRecord = JSON.stringify(row("ST-003", { expect: { intent: "search_kb", record: "shortlist", refersTo: null } }));
  assert.throws(() => parseStudentTurns(badRecord, "inline"), /inline:1/);
  assert.throws(() => parseStudentTurns(`${good}\n${good}`, "inline"), /duplicate/);
  assert.throws(() => parseStudentTurns(JSON.stringify({ ...row("ST-004"), origin: "guess" }), "inline"), /inline:1/);
  assert.throws(() => parseStudentTurns(JSON.stringify(row("ST-005", { history: Array.from({ length: 4 }, () => ({ q: "q", a: "a" })) })), "inline"), /inline:1/);
});

test("the first labelled set: parses, ids unique, labels closed, minimum counts hold, follow-ups carry history", () => {
  const rows = loadStudentTurns(FIXTURE);
  assert.ok(rows.length >= 80, `at least 80 rows (got ${rows.length})`);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, "ids unique");
  for (const r of rows) {
    assert.ok(INTENTS.includes(r.expect.intent), `${r.id}: intent ${r.expect.intent}`);
    assert.ok(RECORDS.includes(r.expect.record), `${r.id}: record ${r.expect.record}`);
    assert.ok(ORIGINS.includes(r.origin), `${r.id}: origin`);
    assert.ok(r.history.length <= 3, `${r.id}: at most 3 earlier exchanges`);
    assert.equal(r.unseen, false, `${r.id}: the first set is all seen`);
    if (r.expect.refersTo !== null) assert.ok(r.history.length > 0, `${r.id}: names a referent but has no history`);
    assert.ok(!/@|https?:\/\//i.test(JSON.stringify(r)), `${r.id}: no email- or link-shaped text`);
  }
  const count = (f: (r: StudentTurnRow) => boolean) => rows.filter(f).length;
  assert.ok(count((r) => r.lang === "hi") >= 15, "at least 15 Hindi rows");
  assert.ok(count((r) => r.lang === "hinglish") >= 15, "at least 15 Hinglish rows");
  assert.ok(count((r) => r.history.length > 0) >= 25, "at least 25 follow-ups");
  for (const r of rows.filter((x) => x.lang === "hi")) assert.match(r.text, /\p{Script=Devanagari}/u, `${r.id}: Hindi rows are in Devanagari`);
  for (const site of ["pathlynks", "vidysea"] as const) for (const role of ["guest", "signed-in"] as const) assert.ok(count((r) => r.site === site && r.role === role) > 0, `${site}/${role} present`);
  for (const origin of ORIGINS) assert.ok(count((r) => r.origin === origin) > 0, `origin ${origin} present`);
});

test("scoring math: an always-right and an always-wrong contender on a tiny set", async () => {
  const rows = [
    row("A", { origin: "probe", lang: "en", role: "signed-in" }),
    row("B", { origin: "failed-row", lang: "hi", role: "guest", history: [{ q: "q", a: "a" }], expect: { intent: "search_kb", record: "none", refersTo: "the list" } }),
    row("C", { origin: "failed-row", lang: "hi", role: "guest", unseen: true, expect: { intent: "search_kb", record: "none", refersTo: null } }),
    row("D", { origin: "regression", lang: "hinglish", role: "signed-in", expect: { intent: "navigate_steps", record: "none", refersTo: null } }),
  ];
  const right: Contender = (r) => ({ intent: r.expect.intent, record: r.expect.record, refersTo: r.expect.refersTo });
  const wrong: Contender = () => ({ intent: "__wrong__", record: "__wrong__" });

  const ok = await scoreContender(rows, right);
  assert.equal(ok.overall.n, 4);
  assert.equal(ok.overall.intentAcc, 1);
  assert.equal(ok.overall.recordAcc, 1);
  assert.deepEqual(ok.wrong, { intent: [], record: [] });
  assert.deepEqual(ok.refersTo, { measured: true, n: 4, correct: 4, acc: 1 });

  const bad = await scoreContender(rows, wrong);
  assert.equal(bad.overall.intentAcc, 0);
  assert.equal(bad.overall.recordAcc, 0);
  assert.deepEqual(bad.wrong.intent, ["A", "B", "C", "D"]);
  assert.deepEqual(bad.wrong.record, ["A", "B", "C", "D"]);
  assert.deepEqual(bad.refersTo, { measured: false });

  // a contender that is right only on the follow-up row, and only on intent
  const mixed: Contender = (r) => ({ intent: r.id === "B" ? "search_kb" : "__wrong__", record: "__wrong__" });
  const m = await scoreContender(rows, mixed);
  assert.equal(m.overall.intentCorrect, 1);
  assert.equal(m.overall.intentAcc, 0.25);
  assert.deepEqual(m.wrong.intent, ["A", "C", "D"]);
  assert.equal(m.by.turn["follow-up"]!.n, 1);
  assert.equal(m.by.turn["follow-up"]!.intentAcc, 1);
  assert.equal(m.by.turn["first"]!.n, 3);
  assert.equal(m.by.turn["first"]!.intentAcc, 0);
  assert.equal(m.by.origin["failed-row"]!.n, 2);
  assert.equal(m.by.origin["failed-row"]!.intentAcc, 0.5);
  assert.equal(m.by.lang["hi"]!.n, 2);
  assert.equal(m.by.role["guest"]!.n, 2);
  assert.equal(m.by.unseen["unseen"]!.n, 1);
  assert.equal(m.by.unseen["seen"]!.n, 3);
  assert.equal(m.by.unseen["unseen"]!.intentAcc, 0);

  // an async contender works the same
  const asyncRight: Contender = async (r) => ({ intent: r.expect.intent, record: r.expect.record });
  assert.equal((await scoreContender(rows, asyncRight)).overall.intentAcc, 1);

  const table = formatTable(m);
  assert.match(table, /overall/);
  assert.match(table, /follow-up/);
  assert.match(table, /not measured/);
});

test("the rules contender runs on every row without throwing; its table is printed, not asserted", async (t) => {
  const rows = loadStudentTurns(FIXTURE);
  const result = await scoreContender(rows, rulesContender);
  assert.equal(result.overall.n, rows.length);
  assert.deepEqual(result.refersTo, { measured: false }, "the rules expose no referent, so it is reported as not measured");
  t.diagnostic(`\n${formatTable(result)}`);
});
