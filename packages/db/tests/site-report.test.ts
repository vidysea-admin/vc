/**
 * 28 Dec, feature 26: the per-site monthly report over turn_usage, the new text-free usage fields, the fixed topic list and the
 * per-site test-account marks. In-memory fake Db only. Every id is made up.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminStoreError, aggregateSiteReport, createAdminStore, GUEST_PARTIAL_REASON, studentKeyOf, usageFieldsOf, usageOutcomeOf, USAGE_TOPICS } from "../src/admin-store.js";
import { createFakeDb } from "./fakes.js";

const HMAC = "test-hmac-key-not-real-0123456789-abcdef";
const FROM = "2026-11-01T00:00:00.000Z";
const TO = "2026-12-01T00:00:00.000Z";
const NOW = new Date("2026-12-05T00:00:00.000Z"); // 34 days after FROM: inside guest retention
const LATE = new Date("2027-03-01T00:00:00.000Z"); // 120 days after FROM: past it
const key = (site: string, id: string) => studentKeyOf(HMAC, site, id);
const conv = (n: number) => String(n).padStart(64, "0");

type Row = Record<string, unknown>;
function world() {
  const { fakeDb, db } = createFakeDb();
  const store = createAdminStore(db, {});
  let n = 0; // the default student rotates over six, so a test is not in the small-site rule unless it says so
  const add = (over: Row = {}) =>
    store.usage.record({
      at: "2026-11-10T08:00:00.000Z",
      siteId: "site-a",
      studentKey: key("site-a", `default-${n++ % 6}`),
      mode: "chat",
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0.01,
      latencyMs: 1000,
      answered: true,
      ...over,
    } as never);
  return { fakeDb, db, store, add };
}
const rec = { topic: "general_questions", profile: "not_needed" };

const rep = (db: Parameters<typeof aggregateSiteReport>[0], over: Partial<Parameters<typeof aggregateSiteReport>[1]> = {}) => aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO, now: NOW, ...over });

test("usage.record keeps the row and drops ALL the new fields when one of them is bad; no text is ever stored", async () => {
  const { fakeDb, add } = world();
  await add({ topic: "careers", action: "finder", handover: "finder", profile: "arrived", outcome: "answered", conversationKey: conv(1) });
  let row = fakeDb.collection<Row>("turn_usage").all()[0]!;
  assert.deepEqual([row.topic, row.handover, row.outcome, row.conversationKey], ["careers", "finder", "answered", conv(1)]);
  for (const bad of [{ topic: "tell me about my marks" }, { action: "x y" }, { handover: "yes" }, { profile: "ok" }, { outcome: "great" }, { conversationKey: "thread-1" }]) {
    await add({ topic: "careers", costUsd: 0.5, ...bad });
  }
  const rows = fakeDb.collection<Row>("turn_usage").all();
  assert.equal(rows.length, 7); // a bad new field never loses the row
  for (const r of rows.slice(1)) {
    assert.equal(r.costUsd, 0.5);
    for (const k of ["topic", "action", "handover", "profile", "outcome", "conversationKey"]) assert.equal(r[k], undefined, k); // all dropped together
  }
  assert.ok(!JSON.stringify(rows).includes("my marks"));
  // an unknown KEY is still a programmer error
  await assert.rejects(add({ message: "hello" }), AdminStoreError);
  row = rows[0]!;
});

test("old rows without the new fields still work (an old row is just not counted in the new figures)", async () => {
  const { db, add } = world();
  await add();
  const r = await rep(db);
  assert.equal(r.modes.signedIn.value, 1);
  assert.equal(r.handovers.finder.value, null);
  assert.match(r.handovers.finder.reason!, /not recorded/i);
  assert.equal(r.answers.answered.value, null);
  assert.match(r.answers.answered.reason!, /not recorded/i);
});

test("usageFieldsOf: topic from the chosen tool, handover from the opened link, profile from the record result; no text in, none out", () => {
  const base = { state: "ok", signedIn: true };
  assert.equal(usageFieldsOf({ ...base, selectedTool: "pathlynks_career_fit" }).topic, "careers");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "search_kb" }).topic, "general_questions");
  assert.equal(usageFieldsOf({ ...base, signedIn: false }).topic, "general_questions");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "something_new" }).topic, "general_questions");
  // Names that exist on every object must not be read as topics (own keys only).
  for (const t of ["constructor", "toString", "__proto__", "hasOwnProperty"]) assert.equal(usageFieldsOf({ ...base, selectedTool: t }).topic, "general_questions", t);
  const f = usageFieldsOf({ ...base, selectedTool: "navigate_steps", hostActionUrl: "https://x.test/ai-university-finder-study-abroad?q=1" });
  assert.equal(f.handover, "finder");
  assert.equal(f.action, "finder");
  assert.equal(usageFieldsOf({ ...base, hostActionUrl: "https://x.test/packages" }).handover, "counsellor");
  assert.equal(usageFieldsOf({ ...base, hostActionUrl: "https://x.test/search?q=universities" }).handover, "finder");
  for (const u of ["https://x.test/counselling-tips", "https://x.test/search/extra", "https://x.test/packages/x", "https://x.test/university-finder"]) assert.equal(usageFieldsOf({ ...base, hostActionUrl: u }).handover, undefined, u);
  const o = usageFieldsOf({ ...base, hostActionUrl: "https://x.test/colleges" });
  assert.equal(o.handover, undefined);
  assert.equal(o.action, "other_link");
  // profile: the record tool's own result decides, not the reply state.
  assert.equal(usageFieldsOf({ ...base, selectedTool: "pathlynks_profile", recordArrived: true }).profile, "arrived");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "pathlynks_profile", recordArrived: false }).profile, "missing");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "pathlynks_profile" }).profile, "missing");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "search_kb", recordArrived: true }).profile, "not_needed");
  assert.equal(usageFieldsOf({ ...base, selectedTool: "pathlynks_profile", signedIn: false, recordArrived: true }).profile, "not_needed");
  for (const t of ["careers", "general_questions"]) assert.ok((USAGE_TOPICS as readonly string[]).includes(t));
});

test("outcome mapping: safety replies are their own kind, never failures; every real reply state is covered", () => {
  assert.equal(usageOutcomeOf({ state: "ok" }), "answered");
  assert.equal(usageOutcomeOf({ state: "no_sourced_answer" }), "no_source");
  assert.equal(usageOutcomeOf({ state: "escalated" }), "safety");
  assert.equal(usageOutcomeOf({ state: "concern" }), "safety");
  assert.equal(usageOutcomeOf({ state: "sign_in_required" }), "sign_in"); // counted apart, never as answered
  assert.equal(usageOutcomeOf({ state: "ok", retryable: true }), "failed");
  assert.equal(usageOutcomeOf({ state: "escalated", retryable: true }), "safety"); // a crisis reply is never called a failure
});

test("report: counts per kind, answers split, answer time, cost for one site and range (hand computed)", async () => {
  const { db, add } = world();
  const st = (n: number) => key("site-a", `s-${n}`);
  await add({ ...rec, studentKey: st(1), latencyMs: 1000, conversationKey: conv(1), costUsd: 0.01, outcome: "answered" });
  await add({ ...rec, studentKey: st(2), latencyMs: 2000, conversationKey: conv(1), costUsd: 0.02, outcome: "no_source" });
  await add({ ...rec, latencyMs: 3000, conversationKey: conv(2), costUsd: 0.03, mode: "guest", studentKey: undefined, outcome: "failed" });
  await add({ ...rec, studentKey: st(3), latencyMs: 4000, conversationKey: conv(3), costUsd: 0.04, outcome: "safety" });
  await add({ ...rec, studentKey: st(4), latencyMs: 1500, conversationKey: conv(3), costUsd: 0.015, outcome: "answered" });
  await add({ ...rec, studentKey: st(5), latencyMs: 2500, conversationKey: conv(3), costUsd: 0.025, outcome: "answered" });
  await add({ mode: "voice", studentKey: st(1), latencyMs: 600000, costUsd: 0.1 });
  const r = await rep(db);
  assert.deepEqual([r.modes.signedIn.value, r.modes.guest.value, r.modes.voice.value], [5, 1, 1]);
  assert.deepEqual([r.conversations.signedIn.value, r.conversations.guest.value, r.conversations.voice.value], [2, 1, 1]);
  assert.deepEqual([r.answers.answered.value, r.answers.noSource.value, r.answers.failed.value, r.answers.safety.value], [3, 1, 1, 1]);
  assert.equal(r.answerTimeMs.p50.value, 2000); // sorted 1000 1500 2000 2500 3000 4000; the voice session length is not an answer time
  assert.equal(r.answerTimeMs.p90.value, 4000);
  assert.equal(r.costUsd.value, 0.24);
  assert.ok(!("messages" in r) && !("noAnswerShare" in r), "no mixed sum, no old share");
});

test("report: the answer time comes from sorted one-row reads, never from loading the rows", async () => {
  const { db, add, fakeDb } = world();
  for (const ms of [5000, 100, 900, 300, 700, 200, 800, 400, 600, 500]) await add({ ...rec, latencyMs: ms });
  const usage = fakeDb.collection<Row>("turn_usage") as unknown as { find: (f: unknown, o?: Record<string, unknown>) => unknown };
  const calls: Array<Record<string, unknown> | undefined> = [];
  const orig = usage.find.bind(usage);
  usage.find = (f, o) => (calls.push(o), orig(f, o));
  const r = await rep(db);
  assert.equal(r.answerTimeMs.p50.value, 500);
  assert.equal(r.answerTimeMs.p90.value, 900);
  assert.equal(calls.length, 2);
  for (const o of calls) assert.equal(o?.limit, 1);
});

test("report: more than 62 days is refused", async () => {
  const { db } = world();
  await rep(db, { from: "2026-10-01T00:00:00.000Z", to: "2026-12-02T00:00:00.000Z" }); // exactly 62 days
  await assert.rejects(rep(db, { from: "2026-10-01T00:00:00.000Z", to: "2026-12-02T00:00:00.001Z" }), (e: unknown) => e instanceof AdminStoreError && e.code === "range");
});

test("report: zero turns is a real 0 for counts but 'not recorded' for times and per-turn figures, never 0", async () => {
  const { db } = world();
  const r = await rep(db);
  assert.equal(r.modes.signedIn.value, 0);
  assert.equal(r.answers.answered.value, null);
  assert.ok(r.answers.answered.reason);
  assert.equal(r.answerTimeMs.p50.value, null);
  assert.equal(r.costUsd.value, null);
  assert.equal(r.topics.items, null);
});

test("report: cost that is zero on every row is not recorded, not 0", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, costUsd: 0 });
  const r = await rep(db);
  assert.equal(r.costUsd.value, null);
  assert.match(r.costUsd.reason!, /cost/i);
});

test("report: range edges are from-inclusive, to-exclusive; another site is left out", async () => {
  const { db, add } = world();
  await add({ ...rec, at: FROM });
  await add({ ...rec, at: "2026-11-30T23:59:59.999Z" });
  await add({ ...rec, at: TO });
  await add({ ...rec, at: "2026-10-31T23:59:59.999Z" });
  await add({ ...rec, siteId: "site-b", studentKey: key("site-b", "s1") });
  assert.equal((await rep(db)).modes.signedIn.value, 2);
  const ist = await rep(db, { from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
  assert.equal(ist.modes.signedIn.value, 2); // FROM row + the 2026-10-31T23:59 row; not the 2026-11-30T23:59 one
});

test("report: bad range or bad site is refused", async () => {
  const { db } = world();
  await assert.rejects(rep(db, { from: TO, to: FROM }), AdminStoreError);
  await assert.rejects(rep(db, { siteId: "bad site!" }), AdminStoreError);
  await assert.rejects(rep(db, { from: "nope" }), AdminStoreError);
});

test("report: handovers and profile records count only rows that recorded the field; a mixed month says partial", async () => {
  const { db, add } = world();
  await add(); // old row: no new fields
  await add({ ...rec, handover: "finder", action: "finder", conversationKey: conv(1) });
  await add({ ...rec, handover: "counsellor", action: "counsellor", conversationKey: conv(1) });
  await add({ ...rec, topic: "careers", profile: "arrived", conversationKey: conv(2) });
  await add({ ...rec, topic: "careers", profile: "missing", conversationKey: conv(2) });
  // six distinct students keep the signed-in side out of the small-site rule
  for (let i = 0; i < 6; i++) await add({ ...rec, studentKey: key("site-a", `many-${i}`) });
  const r = await rep(db);
  assert.equal(r.handovers.finder.value, 1);
  assert.equal(r.handovers.finder.partial, true);
  assert.equal(r.handovers.counsellor.value, 1);
  assert.equal(r.profileRecords.arrived.value, 1);
  assert.equal(r.profileRecords.missing.value, 1);
  assert.equal(r.profileRecords.needed.value, 2);
  assert.equal(r.conversations.signedIn.value, 2);
  assert.equal(r.conversations.signedIn.partial, true);
});

test("report: a month that is fully recorded is not partial and a recorded zero is a real 0", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, conversationKey: conv(i + 1), outcome: "answered" });
  const r = await rep(db);
  assert.equal(r.handovers.finder.value, 0);
  assert.equal(r.handovers.finder.partial, undefined);
  assert.equal(r.answers.failed.value, 0);
});

test("report: a range that starts before guest retention marks guest and mixed figures partial, with the reason; signed-in figures stay whole", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, studentKey: key("site-a", `s-${i}`), conversationKey: conv(i + 1), outcome: "answered", handover: "finder" });
  await add({ ...rec, mode: "guest", studentKey: undefined, conversationKey: conv(50), outcome: "answered" });
  const recent = await rep(db); // 34 days
  assert.equal(recent.modes.guest.partial, undefined);
  assert.equal(recent.answers.answered.partial, undefined);
  const old = await rep(db, { now: LATE }); // 120 days: guest rows older than 90 days are gone
  for (const m of [old.modes.guest, old.conversations.guest, old.answers.answered, old.answerTimeMs.p50, old.costUsd, old.handovers.finder]) {
    assert.equal(m.partial, true);
    assert.match(m.reason!, new RegExp(GUEST_PARTIAL_REASON));
  }
  assert.equal(old.topics.partial, true);
  assert.match(old.topics.reason!, new RegExp(GUEST_PARTIAL_REASON));
  assert.equal(old.modes.signedIn.partial, undefined);
  assert.equal(old.conversations.signedIn.partial, undefined);
  assert.equal(old.modes.guest.value, 1); // the number itself is unchanged; only the label changes
  // exactly 90 days is still whole
  const edge = await rep(db, { now: new Date(Date.parse(FROM) + 90 * 86400000) });
  assert.equal(edge.modes.guest.partial, undefined);
});

test("report: topics under 5 are never shown with a number, and what is hidden cannot be found by subtraction", async () => {
  const { db, add, fakeDb } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, topic: "careers" });
  for (let i = 0; i < 4; i++) await add({ ...rec, topic: "visa_and_money" });
  await fakeDb.collection<Row>("turn_usage").insertOne({ _id: "x", at: "2026-11-11T00:00:00.000Z", siteId: "site-a", mode: "chat", inputTokens: 1, outputTokens: 1, costUsd: 1, latencyMs: 1, answered: true, topic: "my marks are 71 in maths" } as never);
  const one = await rep(db);
  // one hidden topic (4): folded with the smallest shown one (6) into a single group of 10
  assert.deepEqual(one.topics.items, []);
  assert.deepEqual(one.topics.other, { count: 10 });
  assert.ok(!JSON.stringify(one).includes("71 in maths"));
  assert.ok(!JSON.stringify(one.topics).includes("visa_and_money"));
  // two hidden topics are given as ONE group (4 + 2 together)
  await add({ ...rec, topic: "planning" });
  await add({ ...rec, topic: "planning" });
  const two = await rep(db);
  assert.deepEqual(two.topics.items, [{ topic: "careers", count: 6 }]);
  assert.deepEqual(two.topics.other, { count: 6 });
  assert.ok(!JSON.stringify(two.topics).includes("planning") && !JSON.stringify(two.topics).includes("visa_and_money"));
});

test("report: a hidden group under 5 shows 'fewer than 5' and no number", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, topic: "careers" });
  await add({ ...rec, topic: "visa_and_money" });
  await add({ ...rec, topic: "planning" });
  const r = await rep(db);
  // two hidden topics of 1 + 1 reach no 5: the smallest shown topic (6) is folded in, so the group is 8 and nothing is left to subtract
  assert.deepEqual(r.topics.items, []);
  assert.deepEqual(r.topics.other, { count: 8 });
  const only = world();
  await only.add({ ...rec, topic: "explore", mode: "guest", studentKey: undefined });
  const o = await rep(only.db);
  assert.deepEqual(o.topics.other, { count: null, fewerThan: 5 }); // nothing shown to fold with
  // ... so the totals that would give the hidden figure are hidden too
  assert.equal(o.modes.guest.value, null);
  assert.equal(o.modes.signedIn.value, null);
  for (const m of Object.values(o.answers)) assert.equal(m.value, null);
});

test("report: fewer than 5 different signed-in students shows signed-in turns only, and says why; 5 or more shows the full figures", async () => {
  const { db, add } = world();
  for (let i = 0; i < 4; i++) await add({ ...rec, studentKey: key("site-a", `s-${i}`), conversationKey: conv(i + 1), profile: "arrived" });
  const small = await rep(db);
  assert.equal(small.modes.signedIn.value, 4);
  assert.equal(small.conversations.signedIn.value, null);
  assert.match(small.conversations.signedIn.reason!, /fewer than 5/);
  assert.equal(small.profileRecords.arrived.value, null);
  assert.match(small.profileRecords.arrived.reason!, /fewer than 5/);
  await add({ ...rec, studentKey: key("site-a", "s-4"), conversationKey: conv(5), profile: "arrived" });
  const big = await rep(db);
  assert.equal(big.conversations.signedIn.value, 5);
  assert.equal(big.conversations.signedIn.reason, undefined);
});

test("test accounts: marked keys are excluded from every figure and counted on their own; the list is per site and never holds a plain id", async () => {
  const { db, add, store, fakeDb } = world();
  const t = key("site-a", "tester");
  await store.testAccounts.mark("site-a", t, "viewer-1");
  await store.testAccounts.mark("site-a", t, "viewer-1"); // idempotent
  await add({ ...rec, studentKey: t, conversationKey: conv(9) });
  await add({ ...rec, studentKey: t, conversationKey: conv(9), costUsd: 5 });
  for (let i = 0; i < 6; i++) await add({ ...rec, conversationKey: conv(i + 1) });
  const r = await rep(db);
  assert.equal(r.modes.signedIn.value, 6);
  assert.equal(r.costUsd.value, 0.06);
  assert.equal(r.testTurns.value, 2);
  assert.deepEqual(await store.testAccounts.list("site-a"), [t]);
  assert.deepEqual(await store.testAccounts.list("site-b"), []);
  assert.ok(!JSON.stringify(fakeDb.collection<Row>("test_accounts").all()).includes("tester"));
  assert.equal(await store.testAccounts.unmark("site-a", t), true);
  assert.equal(await store.testAccounts.unmark("site-a", t), false);
});

test("test accounts: with none marked the test-turn figure is 'not recorded', not 0; a malformed key is refused", async () => {
  const { db, store } = world();
  const r = await rep(db);
  assert.equal(r.testTurns.value, null);
  assert.match(r.testTurns.reason!, /no test accounts/i);
  await assert.rejects(store.testAccounts.mark("site-a", "student-123", "x"), AdminStoreError);
});

test("small group: with fewer than 5 signed-in students no figure carries a signed-in part, and none can be found by subtraction", async () => {
  const { db, add } = world();
  // guest rows: 7 careers (answered), 6 planning (no_source); signed-in rows: 3 students, 6 turns about careers (the hidden part)
  for (let i = 0; i < 7; i++) await add({ ...rec, mode: "guest", studentKey: undefined, topic: "careers", outcome: "answered", costUsd: 0.01, latencyMs: 100 });
  for (let i = 0; i < 6; i++) await add({ ...rec, mode: "guest", studentKey: undefined, topic: "planning", outcome: "no_source", costUsd: 0.01, latencyMs: 100 });
  for (let i = 0; i < 6; i++) await add({ ...rec, studentKey: key("site-a", `small-${i % 3}`), topic: "careers", outcome: "answered", handover: "finder", action: "finder", costUsd: 1, latencyMs: 9000, conversationKey: conv(i % 3 + 1) });
  await add({ mode: "voice", studentKey: key("site-a", "small-0"), latencyMs: 600000, costUsd: 3 });
  const r = await rep(db);
  // every mixed figure equals the guest-only figure
  assert.deepEqual(r.topics.items, [{ topic: "careers", count: 7 }, { topic: "planning", count: 6 }]);
  assert.deepEqual([r.answers.answered.value, r.answers.noSource.value], [7, 6]);
  assert.equal(r.handovers.finder.value, 0);
  assert.equal(r.costUsd.value, 0.13);
  assert.equal(r.answerTimeMs.p90.value, 100);
  assert.equal(r.modes.guest.value, 13);
  // the signed-in side itself shows only its turn count
  assert.equal(r.modes.signedIn.value, 6);
  assert.equal(r.conversations.signedIn.value, null);
  // nothing shown can be turned into the hidden signed-in part: no shown figure moves when signed-in rows are added
  const before = JSON.stringify({ ...r, modes: { ...r.modes, signedIn: null, voice: null }, conversations: { ...r.conversations, signedIn: null, voice: null } });
  await add({ ...rec, studentKey: key("site-a", "small-1"), topic: "careers", outcome: "failed", handover: "counsellor", action: "counsellor", costUsd: 7, latencyMs: 50000 });
  const r2 = await rep(db);
  assert.equal(JSON.stringify({ ...r2, modes: { ...r2.modes, signedIn: null, voice: null }, conversations: { ...r2.conversations, signedIn: null, voice: null } }), before);
});

test("small site: every figure read from guest turns only says so, and with no guest turns the reason is the small site, not 'no chat turns' (28 Dec)", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, studentKey: key("site-a", `few-${i % 3}`), topic: "careers", outcome: "answered", costUsd: 1 });
  const only = await rep(db);
  assert.equal(only.modes.signedIn.value, 6);
  for (const m of [only.answers.answered, only.answers.failed, only.answerTimeMs.p50, only.costUsd, only.handovers.finder]) {
    assert.equal(m.value, null);
    assert.match(m.reason!, /fewer than 5 different signed-in students/);
  }
  assert.match(only.topics.reason!, /fewer than 5 different signed-in students/);
  for (let i = 0; i < 6; i++) await add({ ...rec, mode: "guest", studentKey: undefined, topic: "explore", outcome: "answered", costUsd: 0.5 });
  const both = await rep(db);
  assert.equal(both.answers.answered.value, 6);
  assert.equal(both.costUsd.value, 3);
  for (const m of [both.answers.answered, both.answers.failed, both.answerTimeMs.p50, both.costUsd, both.handovers.finder, both.topics]) {
    assert.equal(m.partial, true);
    assert.match(m.reason!, /guest chats only/);
  }
  assert.equal(both.modes.guest.partial, undefined, "the guest count itself is whole");
  assert.equal(both.conversations.guest.reason?.includes("guest chats only") ?? false, false);
});

test("hidden topic group: a group under 5 folds shown topics until it reaches 5, so total minus shown never gives a hidden figure", async () => {
  const { db, add } = world();
  for (let i = 0; i < 9; i++) await add({ ...rec, topic: "careers" });
  for (let i = 0; i < 5; i++) await add({ ...rec, topic: "planning" });
  await add({ ...rec, topic: "visa_and_money" });
  await add({ ...rec, topic: "explore" });
  const r = await rep(db);
  const shownSum = (r.topics.items ?? []).reduce((a, t) => a + t.count, 0);
  assert.deepEqual(r.topics.other, { count: 7 }); // 1 + 1 + the smallest shown (5)
  assert.equal(r.modes.signedIn.value! - shownSum, 7); // what is left is the shown group, never one hidden topic
});

test("failed signed-in turns: signed-in rows saved before the outcome field make the figure carry the note, never a plain 0; sign-in asks are their own figure", async () => {
  const { db, add } = world();
  for (let i = 0; i < 6; i++) await add({ ...rec, outcome: "answered" });
  await add({ ...rec, outcome: "sign_in", mode: "guest", studentKey: undefined });
  const whole = await rep(db);
  assert.equal(whole.answers.failed.value, 0);
  assert.equal(whole.answers.failed.reason, undefined);
  assert.equal(whole.answers.signInAsked.value, 1);
  assert.equal(whole.answers.answered.value, 6);
  await add({ ...rec }); // an older signed-in row without outcome
  const old = await rep(db);
  assert.equal(old.answers.failed.partial, true);
  assert.match(old.answers.failed.reason!, /failed signed-in turns are recorded only from this release/);
});
