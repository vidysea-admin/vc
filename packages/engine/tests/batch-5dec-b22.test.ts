// B2-2 (5 Dec 2026, scorecard fix order): fewer steps in a row on a guest turn.
// Before: judge, then library search, then the safety screen, then the web answer, one after another.
// Now the screen starts with the library search. The first web call starts as soon as the screen clears, while the library search may
// still be running. The screen still answers before any text leaves for the web; a "possible" verdict or an off-topic ask makes no web call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { HIT_SEMINAR, NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WEB_TEXT = "Public universities in Canada charge tuition to international students; budget for rent as well.";

function world(opts: { kbMs: number; screenMs: number; webMs: number; severity?: string; hits?: unknown[]; screenScope?: "no_source" | "every"; screenThrows?: boolean }) {
  const t0 = Date.now();
  const events: { ev: string; t: number }[] = [];
  const mark = (ev: string) => events.push({ ev, t: Date.now() - t0 });
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const severity = opts.severity ?? "none";
  const screen: LlmProvider = {
    kind: "mock", model: "screen-fake",
    generate: async <T,>(): Promise<T> => {
      mark("screen_start"); await sleep(opts.screenMs); mark("screen_end");
      if (opts.screenThrows) throw new Error("screen provider down");
      return { severity, likelyBenign: severity === "none", rationale: "test" } as T;
    },
  };
  const kb = fakeKb({ search: { status: "ok", hits: (opts.hits ?? []) as never, dropped: 0 }, anonymous: true });
  const search = kb.searchKb.bind(kb);
  kb.searchKb = async (q: string) => { mark("kb_start"); await sleep(opts.kbMs); mark("kb_end"); return search(q); };
  const grounding = new MockGroundedAnswerer(async () => { mark("web_start"); await sleep(opts.webMs); mark("web_end"); return { text: WEB_TEXT, sources: [{ url: "https://www.canada.ca/x", title: "Canada" }] }; });
  const d: StudentGraphDeps = {
    kb, provider: opts.hits ? studentProvider() : new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
    safetyScreen: { provider: screen, anonymous: opts.screenScope === "every" ? true : "no_source", timeoutMs: 5_000 },
  } as StudentGraphDeps;
  const run = (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
  const at = (ev: string) => events.find((e) => e.ev === ev)?.t;
  const count = (ev: string) => events.filter((e) => e.ev === ev).length;
  const runSignedIn = (text: string, screened = true, over: Record<string, unknown> = {}, tenantId = "pathlynks-preprod") => runStudentTurn(
    screened ? { ...d, ...over, safetyScreen: { provider: screen, authenticated: true, timeoutMs: 5_000 } } as StudentGraphDeps : { ...d, safetyScreen: undefined } as StudentGraphDeps,
    { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "t", turnId: "u", text } as never);
  return { run, runSignedIn, events, at, count, grounding };
}

test("B2-2: the screen runs beside the library search, and the web call starts before the search ends, never before the screen clears", async () => {
  const w = world({ kbMs: 700, screenMs: 300, webMs: 300 });
  const t0 = Date.now();
  const out = await w.run("What is the tuition for public universities in Canada?");
  const total = Date.now() - t0;
  assert.ok((out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  assert.ok(w.at("screen_start")! < w.at("kb_end")!, `screen starts before the search ends: ${JSON.stringify(w.events)}`);
  assert.ok(w.at("web_start")! >= w.at("screen_end")!, `the web call waits for the screen: ${JSON.stringify(w.events)}`);
  assert.ok(w.at("web_start")! < w.at("kb_end")!, `the web call starts before the search ends: ${JSON.stringify(w.events)}`);
  // One after another the steps take 700 + 300 + 300 = 1300 ms; side by side about 700 ms. The event order above proves the overlap;
  // the wall clock is only a loose bound, because a loaded test machine stretches every timer.
  assert.ok(total < 2500, `turn took ${total} ms`);
  assert.equal(w.grounding.calls.length, 1, "one web call, not a second one after the search");
  assert.equal(w.count("screen_start"), 1, "one screen, not a second one at the no-source reply");
});

test("B2-2: with every guest turn screened, the web call still waits for that screen and still starts before the search ends", async () => {
  const w = world({ kbMs: 700, screenMs: 300, webMs: 300, screenScope: "every" });
  const out = await w.run("What is the tuition for public universities in Canada?");
  assert.ok((out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  assert.ok(w.at("web_start")! >= w.at("screen_end")!, JSON.stringify(w.events));
  assert.ok(w.at("web_start")! < w.at("kb_end")!, JSON.stringify(w.events));
  assert.equal(w.grounding.calls.length, 1);
  assert.equal(w.count("screen_start"), 1, "the route's every-turn screen is reused, not repeated");
});

test("B2-2: a \"possible\" screen verdict sends nothing to the web, early or late", async () => {
  for (const screenScope of ["no_source", "every"] as const) {
    const w = world({ kbMs: 300, screenMs: 100, webMs: 100, severity: "critical", screenScope });
    const out = await w.run("What is the tuition for public universities in Canada?");
    assert.equal(w.grounding.calls.length, 0, `${screenScope}: ${JSON.stringify(w.events)}`);
    assert.ok(!(out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  }
});

test("B2-2: a screen that is down sends nothing to the web and the guest gets no web text", async () => {
  for (const screenScope of ["no_source", "every"] as const) {
    const w = world({ kbMs: 200, screenMs: 50, webMs: 50, screenScope, screenThrows: true });
    const out = await w.run("What is the tuition for public universities in Canada?");
    assert.equal(w.grounding.calls.length, 0, `${screenScope}: ${JSON.stringify(w.events)}`);
    assert.ok(!(out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  }
});

test("B2-2: when the library answers, the library answer is shown and the early web text is not", async () => {
  const w = world({ kbMs: 300, screenMs: 50, webMs: 50, hits: [HIT_SEMINAR] });
  const out = await w.run("Do public universities in Germany charge tuition?");
  assert.equal(out.response.state, "ok", out.response.message);
  assert.ok(!(out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  assert.ok(!out.response.sources.some((s) => s.url === "https://www.canada.ca/x"), JSON.stringify(out.response.sources));
  // Approved cost (D-214): the early web call ran and its result was dropped; the screen ran once.
  assert.equal(w.grounding.calls.length, 1);
  assert.equal(w.count("screen_start"), 1);
});

// 7 Dec (speed): a signed-in turn starts its web call beside the library search too (live: 7 to 11 s, every step in a row).
const Q = "What is the tuition for public universities in Canada?";
test("signed-in: the web call starts before the library search ends, after the screen clears, and runs once", async () => {
  const w = world({ kbMs: 700, screenMs: 200, webMs: 300 });
  const out = await w.runSignedIn(Q);
  assert.ok((out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  assert.ok(w.at("web_start")! >= w.at("screen_end")!, JSON.stringify(w.events));
  assert.ok(w.at("web_start")! < w.at("kb_end")!, JSON.stringify(w.events));
  assert.equal(w.grounding.calls.length, 1);
  assert.equal(w.count("screen_start"), 1);
});

test("signed-in: a \"possible\" verdict, a screen that is down, or an off-topic ask sends nothing to the web", async () => {
  for (const o of [{ severity: "critical" }, { screenThrows: true }]) {
    const w = world({ kbMs: 200, screenMs: 50, webMs: 50, ...o });
    const out = await w.runSignedIn(Q);
    assert.equal(w.grounding.calls.length, 0, JSON.stringify(w.events));
    assert.ok(!(out.response.message ?? "").includes("Public universities in Canada"));
  }
  const w = world({ kbMs: 100, screenMs: 20, webMs: 20 });
  await w.runSignedIn("write my SOP for Canada");
  assert.equal(w.grounding.calls.length, 0, JSON.stringify(w.events));
});

test("signed-in: with no screen nothing starts early", async () => {
  const w = world({ kbMs: 300, screenMs: 0, webMs: 50 });
  await w.runSignedIn(Q, false);
  assert.ok(w.at("web_start")! >= w.at("kb_end")!, JSON.stringify(w.events));
});

test("signed-in: the early web question has the student's own identifiers removed", async () => {
  const w = world({ kbMs: 200, screenMs: 20, webMs: 20 });
  await w.runSignedIn("My phone is 9876543210. " + Q);
  for (const c of w.grounding.calls) assert.ok(!JSON.stringify(c).includes("9876543210"), JSON.stringify(c));
});

test("signed-in: when the library answers, its answer is shown and the web text is not", async () => {
  const w = world({ kbMs: 300, screenMs: 20, webMs: 20, hits: [HIT_SEMINAR] });
  const out = await w.runSignedIn("Do public universities in Germany charge tuition?");
  assert.equal(out.response.state, "ok", out.response.message);
  assert.ok(!(out.response.message ?? "").includes("Public universities in Canada"));
  assert.ok(!out.response.sources.some((x) => x.url === "https://www.canada.ca/x"));
});

test("signed-in: a shortlist compare the library answers never sends the saved programme names to the web", async () => {
  const w = world({ kbMs: 200, screenMs: 10, webMs: 10, hits: [HIT_SEMINAR] });
  const empty = async () => ({ ok: true, rows: [] });
  const vidysea = { getStudentProfile: empty, getProfileAssessment: empty, getShortlistedProgrammes: async () => ({ ok: true, rows: [{ programme_name: "MSc Physics", university_name: "Synthetic University" }] }) };
  const out = await w.runSignedIn("compare my shortlist", true, { vidysea, rankable: false }, "vidysea-dev");
  assert.ok((out.response.message ?? "").includes("MSc Physics at Synthetic University"), out.response.message);
  assert.equal(out.response.state, "ok");
  assert.equal(w.grounding.calls.length, 0, JSON.stringify(w.events));
});
