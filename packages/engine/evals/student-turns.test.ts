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
  contenderInput,
  formatTable,
  type StudentTurnRow,
  type Contender,
  type ContenderInput,
} from "./student-turns.js";

import {
  READER_IDS,
  PAGE_IDS,
  UNDERSTAND_PROMPT,
  UnderstandOutputSchema,
  understandContender,
  understandInput,
  providerFromEnv,
} from "./student-turns-understand.js";
import type { LlmProvider } from "@vc/providers";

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
  assert.ok(rows.filter((r) => r.unseen).length >= 100, "the unseen set is folded in (at least 100 rows)");
  assert.ok(rows.filter((r) => !r.unseen).length >= 130, "the seen rows are all still there");
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, "ids unique");
  for (const r of rows) {
    assert.ok(INTENTS.includes(r.expect.intent), `${r.id}: intent ${r.expect.intent}`);
    assert.ok(RECORDS.includes(r.expect.record), `${r.id}: record ${r.expect.record}`);
    assert.ok(ORIGINS.includes(r.origin), `${r.id}: origin`);
    assert.ok(r.history.length <= 3, `${r.id}: at most 3 earlier exchanges`);
    assert.equal(r.unseen, r.origin === "unseen", `${r.id}: the unseen flag and the unseen origin go together`);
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
    row("A", { origin: "probe", lang: "en", role: "signed-in", text: "text A" }),
    row("B", { origin: "failed-row", lang: "hi", role: "guest", text: "text B", history: [{ q: "q", a: "a" }], expect: { intent: "search_kb", record: "none", refersTo: "the list" } }),
    row("C", { origin: "failed-row", lang: "hi", role: "guest", text: "text C", unseen: true, expect: { intent: "search_kb", record: "none", refersTo: null } }),
    row("D", { origin: "regression", lang: "hinglish", role: "signed-in", text: "text D", expect: { intent: "navigate_steps", record: "none", refersTo: null } }),
  ];
  // A contender never sees the labels, so the test contenders look the row up by its text (the oracle lives only in the test).
  const find = (i: ContenderInput) => rows.find((r) => r.text === i.text)!;
  const right: Contender = (i) => ({ intent: find(i).expect.intent, record: find(i).expect.record, refersTo: find(i).expect.refersTo });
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
  const mixed: Contender = (i) => ({ intent: i.text === "text B" ? "search_kb" : "__wrong__", record: "__wrong__" });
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
  const asyncRight: Contender = async (i) => ({ intent: find(i).expect.intent, record: find(i).expect.record });
  assert.equal((await scoreContender(rows, asyncRight)).overall.intentAcc, 1);

  const table = formatTable(m);
  assert.match(table, /overall/);
  assert.match(table, /follow-up/);
  assert.match(table, /not measured/);
});

test("a contender is shown only site, role, history and text: the labels, the id and the unseen flag are not reachable", async () => {
  const secret = row("ST-SECRET-ID", { origin: "failed-row", ref: "REF-SECRET", unseen: true, alt: [{ intent: "search_kb", record: "none" }], expect: { intent: "rank_options", record: "profile_view", refersTo: "SECRET-REFERENT" } });
  const seen: string[] = [];
  const spy: Contender = (input) => {
    seen.push(JSON.stringify({ keys: Object.keys(input).sort(), text: JSON.stringify(input) }));
    assert.deepEqual(Object.keys(input).sort(), ["history", "role", "site", "text"]);
    assert.equal((input as unknown as Record<string, unknown>)["expect"], undefined);
    assert.equal((input as unknown as Record<string, unknown>)["alt"], undefined);
    assert.throws(() => { (input as { text: string }).text = "changed"; }, TypeError, "the input is frozen");
    return { intent: "x", record: "none" };
  };
  await scoreContender([secret], spy);
  assert.equal(seen.length, 1);
  for (const needle of ["ST-SECRET-ID", "REF-SECRET", "SECRET-REFERENT", "rank_options", "profile_view", "unseen", "failed-row"]) assert.ok(!seen[0]!.includes(needle), `the contender saw "${needle}"`);
  assert.deepEqual(Object.keys(contenderInput(secret)).sort(), ["history", "role", "site", "text"]);
});

test("alt: a match on the main label or any alternative counts; a different intent and record are checked separately", async () => {
  const r = row("ALT", { text: "alt text", expect: { intent: "search_kb", record: "none", refersTo: null }, alt: [{ intent: "explore", record: "profile_view" }] });
  assert.equal(parseStudentTurns(JSON.stringify(r), "inline")[0]!.alt!.length, 1);
  assert.throws(() => parseStudentTurns(JSON.stringify({ ...r, alt: [{ intent: "nope", record: "none" }] }), "inline"), /inline:1/);
  assert.throws(() => parseStudentTurns(JSON.stringify({ ...r, alt: [] }), "inline"), /inline:1/);
  const answers = (intent: string, record: string): Contender => () => ({ intent, record });
  assert.equal((await scoreContender([r], answers("search_kb", "none"))).overall.intentAcc, 1);
  const viaAlt = await scoreContender([r], answers("explore", "profile_view"));
  assert.equal(viaAlt.overall.intentAcc, 1);
  assert.equal(viaAlt.overall.recordAcc, 1);
  const none = await scoreContender([r], answers("rank_options", "vidysea_applications"));
  assert.equal(none.overall.intentAcc, 0);
  assert.equal(none.overall.recordAcc, 0);
});

test("a timeout counts as wrong and is reported; latency percentiles and the referent and language tallies are computed", async () => {
  const rows = [
    row("T1", { text: "t1", lang: "hi" }),
    row("T2", { text: "t2", lang: "en", history: [{ q: "q", a: "a" }], expect: { intent: "search_kb", record: "none", refersTo: "x" } }),
    row("T3", { text: "t3", lang: "en" }),
    row("T4", { text: "t4", lang: "en" }),
  ];
  const ms: Record<string, number> = { t1: 100, t2: 3000, t3: 8000, t4: 200 };
  const c: Contender = (i) => i.text === "t3"
    ? { intent: "__timeout__", record: "__timeout__", ms: 8000, timedOut: true }
    : { intent: i.text === "t2" ? "search_kb" : "vidysea_shortlisted_programmes", record: i.text === "t2" ? "none" : "vidysea_shortlisted_programmes", ms: ms[i.text]!, refersToPresent: i.text === "t2", lang: "en" };
  const res = await scoreContender(rows, c);
  assert.deepEqual(res.timedOut, ["T3"]);
  assert.equal(res.overall.intentCorrect, 3);
  assert.deepEqual(res.latency, { n: 4, p50: 200, p90: 8000, under2500: 2, timeouts: 1 });
  assert.deepEqual(res.referent, { measured: true, n: 3, correct: 3, acc: 1 }, "a timed-out call gives no referent answer");
  assert.deepEqual(res.lang, { measured: true, n: 3, correct: 2, acc: 2 / 3 });
  assert.match(formatTable(res), /latency: n=4 p50=200 ms p90=8000 ms/);
});

test("the rules contender runs the live signed-in steps: a Vidysea overview ask and a PathLynks next-activity ask", async () => {
  const overview = await rulesContender(contenderInput(row("O", { text: "What is Vidysea?" })));
  assert.equal(overview.intent, "navigate_steps");
  const activity = await rulesContender(contenderInput(row("P", { site: "pathlynks", text: "What is my next activity?" })));
  assert.equal(activity.intent, "pathlynks_year_plan");
  assert.equal(activity.lang, "en");
  assert.equal((await rulesContender(contenderInput(row("H", { text: "मेरी शॉर्टलिस्ट दिखाओ" })))).lang, "hi");
});

test("the rules contender runs on every row without throwing; its table is printed, not asserted", async (t) => {
  const rows = loadStudentTurns(FIXTURE);
  const result = await scoreContender(rows, rulesContender);
  assert.equal(result.overall.n, rows.length);
  assert.deepEqual(result.refersTo, { measured: false }, "the rules expose no referent, so it is reported as not measured");
  t.diagnostic(`\n${formatTable(result)}`);
});

// ---------------------------------------------------------------------------
// The model contender: offline checks with a scripted provider, then the live run behind VC_EVAL_LIVE=1
// ---------------------------------------------------------------------------

function fakeProvider(answer: (req: { input: unknown; signal?: AbortSignal }) => Promise<unknown> | unknown): LlmProvider & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    kind: "mock",
    model: "fake",
    calls,
    generate: (async (req: { input: unknown; signal?: AbortSignal }) => {
      calls.push(req);
      return answer(req);
    }) as LlmProvider["generate"],
  } as LlmProvider & { calls: unknown[] };
}
const goodAnswer = { intent: "vidysea_shortlisted_programmes", readers: ["vidysea_shortlisted_programmes"], page: null, refersTo: "none", lang: "en" };

test("the model contender: ids only, one call per row, the input is site/role/turns/text, and links in the turns never reach the model", async () => {
  assert.ok(READER_IDS.includes("profile_view") && !READER_IDS.includes("none"));
  assert.ok(PAGE_IDS.includes("shortlist") && PAGE_IDS.includes("career_library"));
  assert.ok(!/https?:|@/.test(UNDERSTAND_PROMPT), "the prompt carries no link or address");
  assert.throws(() => UnderstandOutputSchema.parse({ ...goodAnswer, intent: "write_me_a_link" }));
  assert.throws(() => UnderstandOutputSchema.parse({ ...goodAnswer, page: "https://example.test/x" }));
  assert.throws(() => UnderstandOutputSchema.parse({ ...goodAnswer, reply: "text" }), "no extra free-text field");
  const shown = understandInput(contenderInput(row("L", { text: "see www.example.test/x or a@b.c please", history: [{ q: "q https://x.test/y", a: "a" }] })));
  assert.deepEqual(Object.keys(shown).sort(), ["role", "site", "text", "turns"]);
  assert.ok(!/https?:|www\.|@/.test(JSON.stringify(shown)));

  const p = fakeProvider(() => goodAnswer);
  const res = await scoreContender([row("M1", { text: "m1" }), row("M2", { text: "m2" })], understandContender(p));
  assert.equal(p.calls.length, 2, "one call per row");
  assert.equal(res.overall.intentAcc, 1);
  assert.equal(res.overall.recordAcc, 1);
  assert.equal(res.latency!.n, 2);
  assert.equal(res.referent.measured && res.referent.correct, 2);
});

test("the model contender: a timeout, a provider error and an out-of-list answer each count as wrong and are reported", async () => {
  const r1 = row("TO", { text: "slow" });
  const slow = fakeProvider((req) => new Promise((_, reject) => req.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
  const t = await scoreContender([r1], understandContender(slow, 30));
  assert.deepEqual(t.timedOut, ["TO"]);
  assert.equal(t.overall.intentAcc, 0);
  assert.equal(t.latency!.timeouts, 1);
  const err = await scoreContender([r1], understandContender(fakeProvider(() => { throw new Error("boom"); })));
  assert.deepEqual(err.timedOut, ["TO"]);
  const bad = await scoreContender([r1], understandContender(fakeProvider(() => ({ ...goodAnswer, intent: "nope" }))));
  assert.deepEqual(bad.timedOut, ["TO"]);
  assert.equal(bad.overall.intentAcc, 0);
});

test("LIVE (VC_EVAL_LIVE=1 only): rules vs understand on the whole set", { skip: process.env.VC_EVAL_LIVE !== "1", timeout: 3_000_000 }, async (t) => {
  const rows = loadStudentTurns(FIXTURE);
  const rules = await scoreContender(rows, rulesContender);
  const understand = await scoreContender(rows, understandContender(providerFromEnv(process.env)));
  const out = `\n=== RULES ===\n${formatTable(rules)}\n=== UNDERSTAND (${process.env.VC_EVAL_PROVIDER ?? "text-chain"}${process.env.VC_EVAL_MODEL ? ` ${process.env.VC_EVAL_MODEL}` : ""}) ===\n${formatTable(understand)}\n`;
  console.log(out);
  t.diagnostic(out);
  assert.equal(understand.overall.n, rows.length);
});
