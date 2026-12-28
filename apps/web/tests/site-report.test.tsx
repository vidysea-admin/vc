/**
 * 28 Dec, feature 26: the per-site usage report screen (server-rendered markup), its client calls and the IST month window. Made-up numbers only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteReportView } from "../src/app/admin/_components/SiteReportView";
import { createAdminClient, PROXY_BASE } from "../src/app/admin/_lib/client";
import { istMonthWindow } from "../src/app/admin/_lib/format";
import type { FeatureItem, SiteReport } from "../src/app/admin/_lib/types";

const m = (value: number | null, reason?: string) => ({ value, ...(reason ? { reason } : {}) });
const NR = "not recorded: turns in this period were saved before this figure was tracked";
const full: SiteReport = {
  siteId: "site-a", from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z",
  conversations: m(120), messages: m(480),
  modes: { guest: m(100), signedIn: m(380), voice: m(7) },
  noAnswerShare: m(0.125), answerTimeMs: { p50: m(1800), p90: m(5200) }, costUsd: m(12.34),
  handovers: { finder: m(9), counsellor: m(0) },
  profileRecords: { needed: m(40), arrived: m(36), missing: m(4) },
  testTurns: m(3),
  topics: { items: [{ topic: "careers", count: 60 }, { topic: "visa_and_money", count: null, fewerThan: 5 }] },
};
const empty: SiteReport = {
  ...full, conversations: m(0), messages: m(0), modes: { guest: m(0), signedIn: m(0), voice: m(0) },
  noAnswerShare: m(null, "not recorded: there were no chat turns in this period"), answerTimeMs: { p50: m(null, "x"), p90: m(null, "x") },
  costUsd: m(null, "not recorded: there were no turns in this period"), handovers: { finder: m(null, NR), counsellor: m(null, NR) },
  profileRecords: { needed: m(null, NR), arrived: m(null, NR), missing: m(null, NR) }, testTurns: m(null, "not recorded: no test accounts are marked for this site"),
  topics: { items: null, reason: NR },
};
const features: FeatureItem[] = [
  { key: "memory_long_term", kind: "feature", state: "off", reason: "site setting: off" },
  { key: "pathlynks_career_fit", kind: "action", state: "on", reason: "pathlynks data source connected" },
  { key: "search_kb", kind: "action", state: "not_controllable", reason: "always available; there is no switch for it here" },
];
const props = { siteName: "Site A", month: "2026-11", report: full as SiteReport | null, features, students: [{ keyPrefix: "ab12cd34" }], canWrite: true, error: null, loading: false, busy: false, notice: null, onMonth: () => undefined, onMark: async () => undefined, onUnmark: async () => undefined };

test("report screen: normal month shows each figure with plain labels, IST month, shares as percent, time in seconds", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} />);
  for (const t of ["Conversations", "Messages", "Guest", "Signed in", "Voice", "University Finder", "human counsellor", "Test accounts"]) assert.ok(html.includes(t), t);
  assert.match(html, /data-testid="rep-conversations"[^>]*>120</);
  assert.match(html, /data-testid="rep-noanswer"[^>]*>12\.5%</);
  assert.match(html, /data-testid="rep-p50"[^>]*>1\.8 s</);
  assert.match(html, /data-testid="rep-cost"[^>]*>\$12\.34</);
  assert.match(html, /data-testid="rep-finder"[^>]*>9</);
  assert.match(html, /data-testid="rep-counsellor"[^>]*>0</, "a recorded zero is shown as 0");
  assert.ok(html.includes("fewer than 5"));
  assert.ok(html.includes("India time"));
});

test("report screen: a figure with no record says so in words and never shows 0", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} report={empty} />);
  assert.match(html, /data-testid="rep-finder"[^>]*>Not recorded</);
  assert.match(html, /data-testid="rep-cost"[^>]*>Not recorded</);
  assert.match(html, /data-testid="rep-noanswer"[^>]*>Not recorded</);
  assert.ok(html.includes("saved before this figure was tracked"));
  assert.ok(html.includes("No topics to show"));
});

test("report screen: loading, error and no-report states are plain words", () => {
  assert.ok(renderToStaticMarkup(<SiteReportView {...props} report={null} loading />).includes("Loading"));
  assert.ok(renderToStaticMarkup(<SiteReportView {...props} report={null} error="You are not allowed to do that." />).includes("You are not allowed to do that."));
});

test("report screen: switched-on list shows on, off and 'not controllable here'", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} />);
  assert.match(html, /data-testid="feat-memory_long_term"[^>]*>[^<]*Off/);
  assert.match(html, /data-testid="feat-pathlynks_career_fit"[^>]*>[^<]*On/);
  assert.match(html, /data-testid="feat-search_kb"[^>]*>[^<]*Not controllable here/);
});

test("report screen: test-account controls are present for an admin, absent for a viewer; the list shows only a short prefix", () => {
  const admin = renderToStaticMarkup(<SiteReportView {...props} />);
  assert.ok(admin.includes('data-testid="mark-test-student"'));
  assert.ok(admin.includes("ab12cd34"));
  const viewer = renderToStaticMarkup(<SiteReportView {...props} canWrite={false} />);
  assert.ok(!viewer.includes('data-testid="mark-test-student"'));
  assert.ok(!viewer.includes('data-testid="unmark-ab12cd34"'));
  assert.ok(viewer.includes("ab12cd34"));
});

test("IST month window: the month runs from midnight India time to the next midnight India time", () => {
  assert.deepEqual(istMonthWindow("2026-11"), { from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
  assert.deepEqual(istMonthWindow("2026-12"), { from: "2026-11-30T18:30:00.000Z", to: "2026-12-31T18:30:00.000Z" });
});

test("client: report, features and test-student calls use the site routes; a plain id is only ever sent in the body of the mark call", async () => {
  const calls: { url: string; method: string; body?: string }[] = [];
  const client = createAdminClient({
    fetch: (async (url: string, init?: RequestInit) => { calls.push({ url: String(url).replace(PROXY_BASE, ""), method: init?.method ?? "GET", body: init?.body as string | undefined }); return new Response(JSON.stringify({ features: [], accounts: [{ keyPrefix: "ab12cd34" }], messages: { value: 5 } }), { status: 200 }); }) as typeof fetch,
    getToken: () => "tok", onUnauthorized: () => undefined,
  });
  const r = await client.siteReport("site-a", "2026-11");
  assert.equal(r.messages.value, 5);
  assert.equal(r.conversations.value, null, "a missing figure reads as not recorded, never 0");
  await client.siteFeatures("site-a");
  assert.deepEqual(await client.testStudents("site-a"), [{ keyPrefix: "ab12cd34" }]);
  await client.markTestStudent("site-a", "student-77");
  await client.unmarkTestStudent("site-a", "ab12cd34");
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    "GET /sites/site-a/report?from=2026-10-31T18%3A30%3A00.000Z&to=2026-11-30T18%3A30%3A00.000Z",
    "GET /sites/site-a/features", "GET /sites/site-a/test-students", "POST /sites/site-a/test-students", "DELETE /sites/site-a/test-students/ab12cd34",
  ]);
  assert.equal(calls[3]!.body, JSON.stringify({ studentId: "student-77" }));
  assert.ok(calls.filter((_, i) => i !== 3).every((c) => !(c.body ?? "").includes("student-77") && !c.url.includes("student-77")));
});
