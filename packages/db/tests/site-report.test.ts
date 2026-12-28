/**
 * 28 Dec, feature 26: the per-site monthly report over turn_usage, the new text-free usage fields, the fixed topic list and the
 * per-site test-account marks. In-memory fake Db only. Every id is made up.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminStoreError, aggregateSiteReport, createAdminStore, studentKeyOf, usageFieldsOf, USAGE_TOPICS } from "../src/admin-store.js";
import { createFakeDb } from "./fakes.js";

const HMAC = "test-hmac-key-not-real-0123456789-abcdef";
const FROM = "2026-11-01T00:00:00.000Z";
const TO = "2026-12-01T00:00:00.000Z";
const key = (site: string, id: string) => studentKeyOf(HMAC, site, id);
const conv = (n: number) => String(n).padStart(64, "0");

type Row = Record<string, unknown>;
function world() {
  const { fakeDb, db } = createFakeDb();
  const store = createAdminStore(db, {});
  const add = (over: Row = {}) =>
    store.usage.record({
      at: "2026-11-10T08:00:00.000Z",
      siteId: "site-a",
      studentKey: key("site-a", "s1"),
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

test("usage.record accepts the new optional fields and refuses a value outside the fixed lists or any text", async () => {
  const { fakeDb, add } = world();
  await add({ topic: "careers", action: "finder", handover: "finder", profile: "arrived", conversationKey: conv(1) });
  const row = fakeDb.collection<Row>("turn_usage").all()[0]!;
  assert.equal(row.topic, "careers");
  assert.equal(row.handover, "finder");
  for (const bad of [{ topic: "tell me about my marks" }, { action: "x y" }, { handover: "yes" }, { profile: "ok" }, { conversationKey: "thread-1" }]) {
    await assert.rejects(add(bad), AdminStoreError, JSON.stringify(bad));
  }
  assert.equal(fakeDb.collection("turn_usage").size(), 1);
});

test("old rows without the new fields still work (an old row is just not counted in the new figures)", async () => {
  const { db, add } = world();
  await add();
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.messages.value, 1);
  assert.equal(r.handovers.finder.value, null);
  assert.match(r.handovers.finder.reason!, /not recorded/i);
});

test("usageFieldsOf: topic from the chosen tool, handover from the opened link, profile from the portal read; no text in, none out", () => {
  assert.equal(usageFieldsOf({ selectedTool: "pathlynks_career_fit", ok: true, signedIn: true }).topic, "careers");
  assert.equal(usageFieldsOf({ selectedTool: "search_kb", ok: true, signedIn: true }).topic, "general_questions");
  assert.equal(usageFieldsOf({ selectedTool: undefined, ok: true, signedIn: false }).topic, "general_questions");
  assert.equal(usageFieldsOf({ selectedTool: "something_new", ok: true, signedIn: true }).topic, "general_questions");
  const f = usageFieldsOf({ selectedTool: "navigate_steps", hostActionUrl: "https://x.test/ai-university-finder-study-abroad?q=1", ok: true, signedIn: true });
  assert.equal(f.handover, "finder");
  assert.equal(f.action, "finder");
  const c = usageFieldsOf({ hostActionUrl: "https://x.test/packages", ok: true, signedIn: true });
  assert.equal(c.handover, "counsellor");
  assert.equal(usageFieldsOf({ hostActionUrl: "https://x.test/search?q=universities", ok: true, signedIn: true }).handover, "finder");
  // Only the exact pages count; a look-alike path or a page that merely mentions counselling is another link.
  for (const u of ["https://x.test/counselling-tips", "https://x.test/search/extra", "https://x.test/packages/x", "https://x.test/university-finder"]) assert.equal(usageFieldsOf({ hostActionUrl: u, ok: true, signedIn: true }).handover, undefined, u);
  const o = usageFieldsOf({ hostActionUrl: "https://x.test/colleges", ok: true, signedIn: true });
  assert.equal(o.handover, undefined);
  assert.equal(o.action, "other_link");
  assert.equal(usageFieldsOf({ selectedTool: "pathlynks_profile", ok: true, signedIn: true }).profile, "arrived");
  assert.equal(usageFieldsOf({ selectedTool: "pathlynks_profile", ok: false, signedIn: true }).profile, "missing");
  assert.equal(usageFieldsOf({ selectedTool: "pathlynks_profile", ok: true, retryable: true, signedIn: true }).profile, "missing");
  assert.equal(usageFieldsOf({ selectedTool: "search_kb", ok: true, signedIn: true }).profile, "not_needed");
  assert.equal(usageFieldsOf({ selectedTool: "pathlynks_profile", ok: true, signedIn: false }).profile, "not_needed");
  for (const t of ["careers", "general_questions"]) assert.ok((USAGE_TOPICS as readonly string[]).includes(t));
});

test("report: counts, modes, no-answer share, answer time, cost for one site and range (hand computed)", async () => {
  const { db, add } = world();
  await add({ ...rec, latencyMs: 1000, conversationKey: conv(1), costUsd: 0.01 });
  await add({ ...rec, latencyMs: 2000, conversationKey: conv(1), costUsd: 0.02, answered: false });
  await add({ ...rec, latencyMs: 3000, conversationKey: conv(2), costUsd: 0.03, mode: "guest", studentKey: undefined });
  await add({ ...rec, latencyMs: 4000, conversationKey: conv(3), costUsd: 0.04 });
  await add({ mode: "voice", latencyMs: 600000, costUsd: 0.1 });
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.messages.value, 4); // chat + guest turns
  assert.deepEqual([r.modes.signedIn.value, r.modes.guest.value, r.modes.voice.value], [3, 1, 1]);
  assert.equal(r.conversations.value, 4); // 3 keyed chat/guest conversations + 1 voice session
  assert.equal(r.noAnswerShare.value, 0.25);
  assert.equal(r.answerTimeMs.p50.value, 2000); // voice session length is not an answer time
  assert.equal(r.answerTimeMs.p90.value, 4000);
  assert.equal(r.costUsd.value, 0.2);
});

test("report: zero turns is a real 0 for counts but 'not recorded' for shares, times and per-turn figures, never 0", async () => {
  const { db } = world();
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.messages.value, 0);
  assert.equal(r.noAnswerShare.value, null);
  assert.ok(r.noAnswerShare.reason);
  assert.equal(r.answerTimeMs.p50.value, null);
  assert.equal(r.costUsd.value, null);
  assert.equal(r.topics.items, null);
});

test("report: cost that is zero on every row is not recorded, not 0", async () => {
  const { db, add } = world();
  await add({ ...rec, costUsd: 0 });
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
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
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.messages.value, 2);
  // An IST month (caller passes the instants) holds exactly the rows between the two instants.
  const ist = await aggregateSiteReport(db, { siteId: "site-a", from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
  assert.equal(ist.messages.value, 2); // FROM row + the 2026-10-31T23:59 row; not the 2026-11-30T23:59 one
});

test("report: bad range or bad site is refused", async () => {
  const { db } = world();
  await assert.rejects(aggregateSiteReport(db, { siteId: "site-a", from: TO, to: FROM }), AdminStoreError);
  await assert.rejects(aggregateSiteReport(db, { siteId: "bad site!", from: FROM, to: TO }), AdminStoreError);
  await assert.rejects(aggregateSiteReport(db, { siteId: "site-a", from: "nope", to: TO }), AdminStoreError);
});

test("report: handovers, profile records and conversations count only rows that recorded the field; a mixed month says partial", async () => {
  const { db, add } = world();
  await add(); // old row: no new fields
  await add({ ...rec, handover: "finder", action: "finder", conversationKey: conv(1) });
  await add({ ...rec, handover: "counsellor", action: "counsellor", conversationKey: conv(1) });
  await add({ ...rec, topic: "careers", profile: "arrived", conversationKey: conv(2) });
  await add({ ...rec, topic: "careers", profile: "missing", conversationKey: conv(2) });
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.handovers.finder.value, 1);
  assert.equal(r.handovers.finder.partial, true);
  assert.equal(r.handovers.counsellor.value, 1);
  assert.equal(r.profileRecords.arrived.value, 1);
  assert.equal(r.profileRecords.missing.value, 1);
  assert.equal(r.profileRecords.needed.value, 2);
  assert.equal(r.conversations.value, 2);
  assert.equal(r.conversations.partial, true);
});

test("report: a month that is fully recorded is not partial and a recorded zero is a real 0", async () => {
  const { db, add } = world();
  await add({ ...rec, conversationKey: conv(1) });
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.handovers.finder.value, 0);
  assert.equal(r.handovers.finder.partial, undefined);
  assert.equal(r.conversations.value, 1);
});

test("report: topics are counts per fixed key; fewer than 5 is hidden; an unknown stored topic is not shown as text", async () => {
  const { db, add, fakeDb } = world();
  for (let i = 0; i < 5; i++) await add({ ...rec, topic: "careers" });
  for (let i = 0; i < 4; i++) await add({ ...rec, topic: "visa_and_money" });
  await fakeDb.collection<Row>("turn_usage").insertOne({ _id: "x", at: "2026-11-11T00:00:00.000Z", siteId: "site-a", mode: "chat", inputTokens: 1, outputTokens: 1, costUsd: 1, latencyMs: 1, answered: true, topic: "my marks are 71 in maths" } as never);
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  const items = r.topics.items!;
  assert.deepEqual(items.find((t) => t.topic === "careers"), { topic: "careers", count: 5 });
  assert.deepEqual(items.find((t) => t.topic === "visa_and_money"), { topic: "visa_and_money", count: null, fewerThan: 5 });
  assert.ok(items.every((t) => (USAGE_TOPICS as readonly string[]).includes(t.topic)));
  assert.ok(!JSON.stringify(r).includes("71 in maths"));
});

test("test accounts: marked keys are excluded from every figure and counted on their own; the list is per site and never holds a plain id", async () => {
  const { db, add, store, fakeDb } = world();
  const t = key("site-a", "tester");
  await store.testAccounts.mark("site-a", t, "viewer-1");
  await store.testAccounts.mark("site-a", t, "viewer-1"); // idempotent
  await add({ ...rec, studentKey: t, conversationKey: conv(9) });
  await add({ ...rec, studentKey: t, conversationKey: conv(9), costUsd: 5 });
  await add({ ...rec, conversationKey: conv(1) });
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.messages.value, 1);
  assert.equal(r.conversations.value, 1);
  assert.equal(r.costUsd.value, 0.01);
  assert.equal(r.testTurns.value, 2);
  assert.deepEqual(await store.testAccounts.list("site-a"), [t]);
  assert.deepEqual(await store.testAccounts.list("site-b"), []);
  assert.ok(!JSON.stringify(fakeDb.collection<Row>("test_accounts").all()).includes("tester"));
  assert.equal(await store.testAccounts.unmark("site-a", t), true);
  assert.equal(await store.testAccounts.unmark("site-a", t), false);
});

test("test accounts: with none marked the test-turn figure is 'not recorded', not 0; a malformed key is refused", async () => {
  const { db, store } = world();
  const r = await aggregateSiteReport(db, { siteId: "site-a", from: FROM, to: TO });
  assert.equal(r.testTurns.value, null);
  assert.match(r.testTurns.reason!, /no test accounts/i);
  await assert.rejects(store.testAccounts.mark("site-a", "student-123", "x"), AdminStoreError);
});
