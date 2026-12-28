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
const kinds = (g: number | null, s: number | null, v: number | null) => ({ guest: m(g), signedIn: m(s), voice: m(v) });
const full: SiteReport = {
  siteId: "site-a", from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z",
  conversations: kinds(20, 100, 7), modes: kinds(100, 380, 7),
  answers: { answered: m(400), noSource: m(50), failed: m(10), safety: m(20), signInAsked: m(3) },
  answerTimeMs: { p50: m(1800), p90: m(5200) }, costUsd: m(12.34),
  handovers: { finder: m(9), counsellor: m(0) },
  profileRecords: { needed: m(40), arrived: m(36), missing: m(4) },
  testTurns: m(3),
  topics: { items: [{ topic: "careers", count: 60 }], other: { count: null, fewerThan: 5 } },
};
const empty: SiteReport = {
  ...full, conversations: kinds(0, 0, 0), modes: kinds(0, 0, 0),
  answers: { answered: m(null, NR), noSource: m(null, NR), failed: m(null, NR), safety: m(null, NR), signInAsked: m(null, NR) }, answerTimeMs: { p50: m(null, "x"), p90: m(null, "x") },
  costUsd: m(null, "not recorded: there were no turns in this period"), handovers: { finder: m(null, NR), counsellor: m(null, NR) },
  profileRecords: { needed: m(null, NR), arrived: m(null, NR), missing: m(null, NR) }, testTurns: m(null, "not recorded: no test accounts are marked for this site"),
  topics: { items: null, reason: NR },
};
const features: FeatureItem[] = [
  { key: "memory_long_term", kind: "feature", state: "off", reason: "site setting: off" },
  { key: "pathlynks_career_fit", kind: "action", state: "on", reason: "pathlynks data source connected" },
  { key: "search_kb", kind: "action", state: "not_controllable", reason: "always available; there is no switch for it here" },
];
const props = { siteName: "Site A", month: "2026-11", report: full as SiteReport | null, features, students: [{ keyPrefix: "ab12cd34" }], canWrite: true, reportLoading: false, reportError: null as string | null, featuresLoading: false, featuresError: null as string | null, studentsLoading: false, studentsError: null as string | null, actionError: null as string | null, busy: false, notice: null as string | null, onMonth: () => undefined, onMark: async () => undefined, onUnmark: async () => undefined };

test("report screen: normal month shows each figure with plain labels, IST month, time in seconds; guest, signed-in and voice are separate and there is no mixed sum", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} />);
  for (const t of ["Guest conversations", "Signed-in conversations", "Voice sessions", "Safety replies", "No sourced answer", "University Finder", "human counsellor", "Test accounts"]) assert.ok(html.includes(t), t);
  assert.match(html, /data-testid="rep-conv-guest"[^>]*>20</);
  assert.match(html, /data-testid="rep-conv-signedin"[^>]*>100</);
  assert.match(html, /data-testid="rep-safety"[^>]*>20</);
  assert.match(html, /data-testid="rep-signin"[^>]*>3</);
  assert.match(html, /data-testid="rep-failed"[^>]*>10</);
  assert.match(html, /data-testid="rep-p50"[^>]*>1\.8 s</);
  assert.match(html, /data-testid="rep-cost"[^>]*>\$12\.34</);
  assert.match(html, /data-testid="rep-counsellor"[^>]*>0</, "a recorded zero is shown as 0");
  assert.ok(!html.includes('data-testid="rep-conversations"') && !html.includes('data-testid="rep-messages"'), "no mixed total");
  assert.ok(html.includes("India time"));
});

test("report screen: topics show 'fewer than 5' as one group without a number, never a hidden topic's name or count", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} />);
  assert.match(html, /data-testid="topics-other"[^>]*><td>Other topics<\/td><td[^>]*>fewer than 5</);
  assert.ok(!html.includes("Visa"));
  const grouped = renderToStaticMarkup(<SiteReportView {...props} report={{ ...full, topics: { items: [{ topic: "careers", count: 60 }], other: { count: 9 } } }} />);
  assert.match(grouped, /data-testid="topics-other"[^>]*><td>Other topics<\/td><td[^>]*>9</);
});

test("report screen: a figure with no record says so in words and never shows 0; a partial figure says why", () => {
  const html = renderToStaticMarkup(<SiteReportView {...props} report={empty} />);
  assert.match(html, /data-testid="rep-finder"[^>]*>Not recorded</);
  assert.match(html, /data-testid="rep-cost"[^>]*>Not recorded</);
  assert.match(html, /data-testid="rep-answered"[^>]*>Not recorded</);
  assert.ok(html.includes("saved before this figure was tracked"));
  assert.ok(html.includes("No topics to show"));
  const partial = renderToStaticMarkup(<SiteReportView {...props} report={{ ...full, modes: { ...full.modes, guest: { value: 100, partial: true, reason: "guest rows are kept 90 days" } } }} />);
  assert.ok(partial.includes("Partly counted: guest rows are kept 90 days"));
});

test("report screen: each section has its own loading, error and empty state, and one failure does not blank the others", () => {
  const loading = renderToStaticMarkup(<SiteReportView {...props} report={null} reportLoading featuresLoading studentsLoading students={[]} features={[]} />);
  for (const id of ["loading-use-of-the-chat", "loading-student-records", "loading-topics", "loading-what-is-switched-on", "loading-test-accounts"]) assert.ok(loading.includes(`data-testid="${id}"`), id);
  const reportFail = renderToStaticMarkup(<SiteReportView {...props} report={null} reportError="The report could not be loaded." />);
  assert.ok(reportFail.includes('data-testid="error-use-of-the-chat"') && reportFail.includes('data-testid="error-topics"'));
  assert.ok(reportFail.includes('data-testid="features-table"') && reportFail.includes('data-testid="feat-search_kb"'), "the switched-on list still shows");
  const featFail = renderToStaticMarkup(<SiteReportView {...props} featuresError="The list could not be loaded." features={[]} />);
  assert.ok(featFail.includes('data-testid="error-what-is-switched-on"') && featFail.includes('data-testid="rep-p50"'));
  const empties = renderToStaticMarkup(<SiteReportView {...props} report={null} features={[]} students={[]} />);
  for (const id of ["empty-use-of-the-chat", "empty-what-is-switched-on", "empty-test-accounts"]) assert.ok(empties.includes(`data-testid="${id}"`), id);
  const studentFail = renderToStaticMarkup(<SiteReportView {...props} studentsError="The marks could not be loaded." students={[]} />);
  assert.ok(studentFail.includes('data-testid="error-test-accounts"'));
});

test("report screen: the live region is always mounted and only its text changes", () => {
  const texts = [props, { ...props, reportLoading: true }, { ...props, reportError: "x", report: null }, { ...props, notice: "Marked." }].map((p) => {
    const html = renderToStaticMarkup(<SiteReportView {...p} />);
    const hit = /<div role="status" aria-live="polite"[^>]*data-testid="live-status">([^<]*)<\/div>/.exec(html);
    assert.ok(hit, "the live region is in every state");
    assert.equal((html.match(/role="status"/g) ?? []).length, 1, "exactly one status region");
    return hit![1];
  });
  assert.deepEqual(texts, ["The report is ready.", "Loading the report.", "The report could not be loaded.", "Marked."]);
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
    fetch: (async (url: string, init?: RequestInit) => { calls.push({ url: String(url).replace(PROXY_BASE, ""), method: init?.method ?? "GET", body: init?.body as string | undefined }); return new Response(JSON.stringify({ features: [], accounts: [{ keyPrefix: "ab12cd34" }], modes: { guest: { value: 5 } } }), { status: 200 }); }) as typeof fetch,
    getToken: () => "tok", onUnauthorized: () => undefined,
  });
  const r = await client.siteReport("site-a", "2026-11");
  assert.equal(r.modes.guest.value, 5);
  assert.equal(r.conversations.guest.value, null, "a missing figure reads as not recorded, never 0");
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

test("useLoad view: data and error belong to a key; a changed key shows no old data and counts as loading until the new load lands", async () => {
  const { viewFor } = await import("../src/app/admin/_lib/use-load");
  const res = { key: "site-a|2026-11", data: { n: 1 }, error: null };
  assert.deepEqual(viewFor(res, "site-a|2026-11", false), { data: { n: 1 }, error: null, loading: false });
  assert.deepEqual(viewFor(res, "site-b|2026-11", false), { data: null, error: null, loading: true }); // another site: nothing of site-a is shown
  assert.deepEqual(viewFor(res, "site-a|2026-10", true), { data: null, error: null, loading: true }); // another month
  assert.deepEqual(viewFor({ ...res, data: null, error: "x" }, "site-a|2026-11", false), { data: null, error: "x", loading: false });
  assert.deepEqual(viewFor(null, "k", false), { data: null, error: null, loading: true });
  assert.equal(viewFor(res, "site-a|2026-11", true).loading, true); // a reload on the same key keeps the data and says loading
});
