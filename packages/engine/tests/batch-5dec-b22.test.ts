// B2-2 (5 Dec 2026, scorecard fix order): fewer steps in a row on a guest turn.
// Before: judge, then library search, then the safety screen, then the web answer, one after another.
// Now the screen starts with the library search. The first web call starts as soon as the screen clears, while the library search may
// still be running. The screen still answers before any text leaves for the web; a "possible" verdict or an off-topic ask makes no web call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps, type StudentTurnProbe } from "../src/student/graph.js";
import { isLibraryQuestion } from "../src/student/classify.js";
import { HIT_SEMINAR, NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WEB_TEXT = "Public universities in Canada charge tuition to international students; budget for rent as well.";

function world(opts: { kbMs: number; screenMs: number; webMs: number; severity?: string; hits?: unknown[]; screenScope?: "no_source" | "every"; screenThrows?: boolean; ask?: { ms: number; out: Record<string, unknown> }; webSources?: unknown[]; modelText?: string; judgeMs?: number; verdict?: string; decide?: { ms: number; out: Record<string, unknown> } }) {
  const t0 = Date.now();
  const events: { ev: string; t: number }[] = [];
  const mark = (ev: string) => events.push({ ev, t: Date.now() - t0 });
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      if (opts.judgeMs) await sleep(opts.judgeMs);
      mark("judge_end");
      return { verdict: opts.verdict ?? "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const severity = opts.severity ?? "none";
  const screened: string[] = [];
  const understand = opts.decide && {
    provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => { mark("decide_start"); await sleep(opts.decide!.ms); mark("decide_end"); return opts.decide!.out as T; } },
    env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined,
  };
  const screen: LlmProvider = {
    kind: "mock", model: "screen-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      screened.push(JSON.stringify(req.input));
      mark("screen_start"); await sleep(opts.screenMs); mark("screen_end");
      if (opts.screenThrows) throw new Error("screen provider down");
      return { severity, likelyBenign: severity === "none", rationale: "test" } as T;
    },
  };
  const kb = fakeKb({ search: { status: "ok", hits: (opts.hits ?? []) as never, dropped: 0 }, anonymous: true });
  const queries: string[] = [];
  const search = kb.searchKb.bind(kb);
  kb.searchKb = async (q: string) => { mark("kb_start"); queries.push(q); await sleep(opts.kbMs); mark("kb_end"); return search(q); };
  if (opts.ask) (kb as { askKnowledgeBase?: unknown }).askKnowledgeBase = async () => { mark("ask_start"); await sleep(opts.ask!.ms); mark("ask_end"); return opts.ask!.out; };
  const guide: LlmProvider = {
    kind: "mock", model: "guide-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { mark("model_start"); modelAsks.push(JSON.stringify([req.skillName, req.input])); await sleep(50); mark("model_end"); return { inScope: true, answer: opts.modelText! } as T; },
  };
  const modelAsks: string[] = [];
  const grounding = new MockGroundedAnswerer(async () => { mark("web_start"); await sleep(opts.webMs); mark("web_end"); return { text: WEB_TEXT, sources: (opts.webSources ?? [{ url: "https://www.canada.ca/x", title: "Canada" }]) as never }; });
  const d: StudentGraphDeps = {
    kb, provider: opts.modelText !== undefined ? guide : opts.hits ? studentProvider() : new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
    safetyScreen: { provider: screen, anonymous: opts.screenScope === "every" ? true : "no_source", timeoutMs: 5_000 },
    ...(understand ? { understand } : {}),
  } as StudentGraphDeps;
  const run = (text: string, extra: Record<string, unknown> = {}) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...extra } as never);
  const at = (ev: string) => events.find((e) => e.ev === ev)?.t;
  const count = (ev: string) => events.filter((e) => e.ev === ev).length;
  const runSignedIn = (text: string, screened = true, over: Record<string, unknown> = {}, tenantId = "pathlynks-preprod", extra: Record<string, unknown> = {}, probe?: StudentTurnProbe) => runStudentTurn(
    over.shared ? over.shared as StudentGraphDeps :
    screened ? { ...d, ...over, safetyScreen: { provider: screen, authenticated: true, timeoutMs: 5_000 } } as StudentGraphDeps : { ...d, safetyScreen: undefined } as StudentGraphDeps,
    { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "t", turnId: "u", text, ...extra } as never, probe);
  const signedDeps = { ...d, safetyScreen: { provider: screen, authenticated: true, timeoutMs: 5_000 } } as StudentGraphDeps;
  return { run, runSignedIn, signedDeps, queries, modelAsks, events, at, count, grounding, screened };
}

test("B2-2: the screen runs beside the library search, and the web call starts before the search ends, never before the screen clears", async () => {
  // The first turn of a process also builds the graph and its patterns (over a second on a busy machine): one turn before the clock starts, so only the overlap is timed.
  await world({ kbMs: 1, screenMs: 1, webMs: 1 }).run("What is the tuition for public universities in Canada?");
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

// 26 Dec (speed): the guest screen also runs beside the decide call, once per text. Live, judge, decide, screen and web ran in a row.
const decided = (over: Record<string, unknown> = {}) => ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const OPEN = decided({ move: "open_page", searchText: "masters in computer science in Canada", countries: ["Canada"] });
const FIND = "masters in computer science in Canada";

test("decide: the screen starts after the judge and before the decide call ends, runs once, and the web still waits for it", async () => {
  const w = world({ kbMs: 200, judgeMs: 50, screenMs: 900, webMs: 50, decide: { ms: 700, out: decided() } });
  const out = await w.run(Q);
  const seen = JSON.stringify(w.events);
  assert.ok((out.response.message ?? "").includes("Public universities in Canada"), out.response.message);
  assert.ok(w.at("screen_start")! >= w.at("judge_end")!, seen);
  assert.ok(w.at("screen_start")! < w.at("decide_end")!, seen);
  assert.ok(w.at("web_start")! >= w.at("screen_end")!, seen);
  assert.deepEqual([w.count("screen_start"), w.count("web_start"), w.count("decide_start")], [1, 1, 1], seen);
});

test("decide: a page the chat opens is held until the same screen clears; a \"possible\" or failed screen opens nothing", async () => {
  const ok = world({ kbMs: 10, screenMs: 400, webMs: 10, decide: { ms: 50, out: OPEN } });
  const t0 = Date.now();
  const opened = await ok.run(FIND);
  assert.equal(opened.response.hostAction?.type, "open", JSON.stringify(opened.response));
  assert.ok(Date.now() - t0 >= 390, "not released before the screen answered");
  assert.equal(ok.count("screen_start"), 1);
  for (const o of [{ severity: "critical" }, { screenThrows: true }]) for (const out of [OPEN, decided()]) {
    const w = world({ kbMs: 10, screenMs: 100, webMs: 10, decide: { ms: 10, out }, ...o });
    const r = (await w.run(FIND)).response;
    const seen = JSON.stringify([o, w.events, r]);
    assert.equal(r.hostAction, undefined, seen);
    assert.equal(w.grounding.calls.length, 0, seen);
    assert.ok(!(r.message ?? "").includes("Public universities in Canada"), seen);
  }
});

// 28 Dec (live): the chip "What career options fit my interests?" was sent to the university search as "career options".
test("decide: a careers ask never opens the university search, on either site, whatever page the model picked", async () => {
  for (const publicPartner of ["pathlynks-preprod", "vidysea-dev"]) for (const [text, searchText] of [["What career options fit my interests?", "career options"], ["Which careers can I do after 12th commerce?", "careers"], ["mere liye kaun sa career sahi rahega?", "career"]] as const) {
    const out = await world({ kbMs: 10, screenMs: 10, webMs: 10, decide: { ms: 10, out: decided({ move: "open_page", searchText }) } }).run(text, { publicPartner });
    const seen = JSON.stringify([publicPartner, text, out.response]);
    assert.equal(out.response.hostAction, undefined, seen);
    assert.doesNotMatch(out.response.message ?? "", /public search/i, seen);
  }
  // Review: a country in a careers question does not make it a search either, told now or before.
  for (const [text, countries] of [["Which careers pay most in Germany?", ["Germany"]], ["Which careers pay the most?", ["Germany"]]] as const) {
    const out = await world({ kbMs: 10, screenMs: 10, webMs: 10, decide: { ms: 10, out: decided({ move: "open_page", searchText: "careers", countries: [...countries] }) } }).run(text, { publicPartner: "vidysea-dev" });
    assert.equal(out.response.hostAction, undefined, JSON.stringify([text, out.response]));
  }
  // A field with a country, a college word, or a degree to study beside the career, is still a search.
  for (const [text, over] of [["I want a career in IT, show me BCA options in Canada", { searchText: "BCA in Canada", countries: ["Canada"] }], ["career in law, LLB admission in Canada", { searchText: "LLB in Canada", countries: ["Canada"] }], [FIND, { searchText: FIND, countries: ["Canada"] }], ["Show me universities in Canada for a career in nursing", { searchText: "nursing universities in Canada", countries: ["Canada"] }]] as const) {
    const out = await world({ kbMs: 10, screenMs: 10, webMs: 10, decide: { ms: 10, out: decided({ move: "open_page", ...over }) } }).run(text);
    assert.equal(out.response.hostAction?.type, "open", JSON.stringify([text, out.response]));
  }
});

test("decide: the early screen gets the masked text only, and never starts for a question the judge kept back", async () => {
  const w = world({ kbMs: 10, screenMs: 10, webMs: 10, decide: { ms: 50, out: decided() } });
  await w.run("My phone is 9876543210. " + Q);
  assert.ok(w.screened.length > 0, JSON.stringify(w.events));
  for (const s of w.screened) assert.ok(!s.includes("9876543210"), s);
  const p = world({ kbMs: 10, screenMs: 10, webMs: 10, verdict: "stored_data", decide: { ms: 50, out: decided() } });
  await p.run(Q);
  assert.deepEqual([p.count("decide_start"), p.count("screen_start")], [0, 0], JSON.stringify(p.events));
  assert.equal(p.grounding.calls.length, 0);
});

test("decide: a follow-up that is searched with the earlier topic is screened on that text too before the web", async () => {
  const w = world({ kbMs: 10, screenMs: 60, webMs: 10, decide: { ms: 10, out: decided({ refersTo: "last_answer" }) } });
  await w.run("What about the fees?", { context: [{ q: Q, a: WEB_TEXT }] });
  const seen = JSON.stringify([w.events, w.screened, w.grounding.calls]);
  assert.equal(w.grounding.calls.length, 1, seen);
  assert.ok(JSON.stringify(w.grounding.calls).includes("Canada"), seen);
  assert.equal(w.screened.length, 2, seen);
  assert.ok(!w.screened[0]!.includes("Canada") && w.screened[1]!.includes("Canada"), seen);
  assert.ok(w.at("web_start")! >= w.events.filter((e) => e.ev === "screen_end").at(-1)!.t, seen);
});

test("decide: the compiled graph is shared, so no turn ever reads another turn's screen: same text, one after another and at the same time", async () => {
  const w = world({ kbMs: 10, screenMs: 60, webMs: 10, decide: { ms: 10, out: OPEN } });
  await w.run(FIND);
  await w.run(FIND);
  assert.equal(w.count("screen_start"), 2, "a later guest with the same words gets a screen of their own");
  await Promise.all([w.run(FIND), w.run(FIND), w.run("masters in data science in Canada")]);
  assert.equal(w.count("screen_start"), 5, JSON.stringify(w.screened));
  assert.equal(w.screened.filter((s) => s.includes("data science")).length, 1);
});

// 26 Dec (speed): a signed-in turn. Live before: decide, library search, second library step and model or web ran in a row (4 to 6 s).
const MEMORY = { memory: { revision: "r1", messages: [], facts: [{ key: "class", value: "10", source: "pathlynks" }, { key: "interest", value: "computers", source: "pathlynks" }] } };
const OWN = "Which subjects should I choose for data science?";
const OWN_TEXT = "Mathematics matters most for data science, and computer science is a strong second choice.";
const PLAIN_DECIDE = { ms: 300, out: decided() };

test("signed-in own choice: the model call starts once the screen clears, beside the library search, and runs once", async () => {
  const w = world({ kbMs: 500, screenMs: 100, webMs: 10, modelText: OWN_TEXT });
  const out = await w.runSignedIn(OWN, true, {}, "pathlynks-preprod", MEMORY);
  const seen = JSON.stringify([w.events, out.response.message]);
  assert.ok((out.response.message ?? "").includes("Mathematics matters most"), seen);
  assert.ok(w.at("model_start")! >= w.at("screen_end")! && w.at("model_start")! < w.at("kb_end")!, seen);
  assert.deepEqual([w.count("model_start"), w.count("web_start"), w.count("screen_start")], [1, 0, 1], seen);
  assert.ok(w.modelAsks[0]!.includes("computers"), "the same call as before, with the saved facts");
});

test("signed-in own choice: no model call before or after a \"possible\" verdict, and none starts early for a fact question or without saved facts", async () => {
  const p = world({ kbMs: 200, screenMs: 50, webMs: 10, modelText: OWN_TEXT, severity: "critical" });
  const out = await p.runSignedIn(OWN, true, {}, "pathlynks-preprod", MEMORY);
  assert.equal(p.count("model_start"), 0, JSON.stringify(p.events));
  assert.ok(!(out.response.message ?? "").includes("Mathematics matters most"));
  for (const [text, extra] of [[Q, MEMORY], [OWN, {}]] as const) {
    const w = world({ kbMs: 300, screenMs: 20, webMs: 10, modelText: OWN_TEXT });
    await w.runSignedIn(text, true, {}, "pathlynks-preprod", extra);
    assert.ok(w.at("model_start") === undefined || w.at("model_start")! >= w.at("kb_end")!, JSON.stringify(w.events));
  }
});

test("signed-in: the library search starts beside the decide call and is not repeated", async () => {
  const w = world({ kbMs: 200, screenMs: 20, webMs: 20, decide: PLAIN_DECIDE });
  const out = await w.runSignedIn(Q);
  const seen = JSON.stringify([w.events, w.queries]);
  assert.ok((out.response.message ?? "").includes("Public universities in Canada"), seen);
  assert.ok(w.at("kb_start")! < w.at("decide_end")!, seen);
  assert.deepEqual(w.queries, [Q], seen);
});

test("signed-in: no early library search for a request, a thing to note, the student's own record, a stress text, an off-topic ask, Hinglish, an open page or personal details", async () => {
  for (const text of ["Can you note that I have diabetes?", "Can you store that my father earns 5 lakh a year?", "Can you note that my sister Priya lives in Pune?", "Can you delete my data?",
    "What are my marks in class 12?", "How much did I score in IELTS?", "Is it ok that I failed maths?", "What can a student with diabetes study?", "Is Priya Sharma good at maths?", "Will he get into medicine?",
    "I have asthma, which careers suit?", "What other subjects are there?", "open the career library", "mujhe kya karna chahiye?"]) assert.equal(isLibraryQuestion(text), false, text);
  for (const text of [Q, "What documents do I need for Germany?", "Which scholarships are there for Ireland?", "How do I become a lawyer in India?", "Which subjects should I choose for data science?", "Germany tuition fees?"])
    assert.equal(isLibraryQuestion(text), true, text);
  let decided = 0;
  for (const [text, extra] of [["Can you note that I have diabetes?", {}], ["What are my marks in class 12?", {}], ["I feel hopeless and lost, what should I do?", {}], ["Can you write my SOP for Canada?", {}],
    ["My phone is 9876543210. " + Q, {}], ["Can you delete my data?", {}], [Q, { page: { v: 1, at: "search", state: "ready", q: "masters in Canada", shown: 0, more: false, filters: [], rows: [] } }]] as const) {
    const w = world({ kbMs: 10, screenMs: 10, webMs: 10, decide: PLAIN_DECIDE });
    await w.runSignedIn(text, true, {}, "pathlynks-preprod", extra);
    const end = w.at("decide_end");
    if (end === undefined) { assert.equal(w.count("decide_start"), 0, text); continue; }
    decided += 1;
    assert.ok(w.at("kb_start") === undefined || w.at("kb_start")! >= end, text + JSON.stringify(w.events));
  }
  assert.ok(decided >= 3, `the decision ran for ${decided} of the texts`);
});

test("signed-in: a library answer still wins although the model started early", async () => {
  const w = world({ kbMs: 200, screenMs: 10, webMs: 10, hits: [HIT_SEMINAR] });
  const asked: string[] = [];
  const library = studentProvider();
  const provider: LlmProvider = { kind: "mock", model: "both-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    asked.push(req.skillName);
    return req.skillName === "kb-answer" ? library.generate(req) : { inScope: true, answer: OWN_TEXT } as T;
  } };
  const out = await w.runSignedIn("Which country should I choose, does Germany charge tuition at public universities?", true, { provider }, "pathlynks-preprod", MEMORY);
  const seen = JSON.stringify([asked, out.response]);
  assert.equal(asked.at(-1), "kb-answer", seen);
  assert.ok(asked.length === 2, seen);
  assert.ok(!seen.slice(seen.indexOf("]")).includes("Mathematics matters most"), seen);
  assert.match(JSON.stringify(out.response), /charge no tuition/, seen);
});

test("signed-in: an early search with other words than the final query is not used", async () => {
  const w = world({ kbMs: 20, screenMs: 20, webMs: 20, decide: { ms: 60, out: decided({ refersTo: "last_answer" }) } });
  await w.runSignedIn("What about the fees?", true, {}, "vidysea-dev", { memory: { revision: "r1", facts: [], messages: [{ role: "user", text: Q }, { role: "assistant", text: WEB_TEXT }] } });
  const seen = JSON.stringify(w.queries);
  assert.equal(w.queries.at(-1) !== "What about the fees?" || w.queries.length === 1, true, seen);
  assert.ok(w.queries.at(-1)!.includes("Canada"), seen);
});

test("signed-in: a sourced web answer that is ready does not wait for the second library step; without a source it does", async () => {
  const refused = { status: "not_answered" };
  const fast = world({ kbMs: 200, screenMs: 10, webMs: 10, ask: { ms: 10, out: refused } });
  const a = await fast.runSignedIn(Q);
  assert.ok((a.response.message ?? "").includes("Public universities in Canada"), a.response.message);
  assert.equal(fast.count("ask_start"), 0, JSON.stringify(fast.events));
  const slow = world({ kbMs: 10, screenMs: 10, webMs: 200, ask: { ms: 3000, out: refused } });
  const t0 = Date.now();
  await slow.runSignedIn(Q);
  assert.equal(slow.count("ask_end"), 0, JSON.stringify(slow.events));
  assert.ok(Date.now() - t0 < 2500);
  const bare = world({ kbMs: 100, screenMs: 10, webMs: 10, webSources: [], ask: { ms: 100, out: refused } });
  await bare.runSignedIn(Q);
  assert.equal(bare.count("ask_end"), 1, JSON.stringify(bare.events));
});

test("signed-in: two students on one shared graph never read each other's early work", async () => {
  const w = world({ kbMs: 30, screenMs: 10, webMs: 10, modelText: OWN_TEXT, decide: { ms: 30, out: decided() } });
  const other = { memory: { revision: "r2", messages: [], facts: [{ key: "interest", value: "painting", source: "pathlynks" }] } };
  const go = (extra: Record<string, unknown>) => w.runSignedIn(OWN, true, { shared: w.signedDeps }, "pathlynks-preprod", extra);
  await Promise.all([go(MEMORY), go(other)]);
  assert.equal(w.queries.length, 2);
  assert.deepEqual(w.modelAsks.map((x) => [x.includes("computers"), x.includes("painting")]).sort(), [[false, true], [true, false]], JSON.stringify(w.modelAsks));
});

test("signed-in: the first line is sent only once the screen clears, and never for a moved, stressed or unscreened turn", async () => {
  const leads: string[] = [];
  const probe = (): StudentTurnProbe => ({ onLead: (l) => { leads.push(l.text); } });
  const ok = world({ kbMs: 300, screenMs: 50, webMs: 10 });
  await ok.runSignedIn(Q, true, {}, "vidysea-dev", {}, probe());
  assert.equal(leads.length, 1);
  assert.ok(!leads[0]!.includes("Canada"), "a fixed line, never the student's words");
  leads.length = 0;
  for (const [o, text, screened] of [[{ severity: "critical" }, Q, true], [{ screenThrows: true }, Q, true], [{}, Q, false], [{}, "I feel hopeless, which university should I pick?", true], [{ decide: { ms: 10, out: OPEN } }, FIND, true]] as const) {
    const w = world({ kbMs: 50, screenMs: 10, webMs: 10, ...o });
    await w.runSignedIn(text, screened, {}, "vidysea-dev", {}, probe());
    assert.deepEqual(leads, [], text + JSON.stringify(o));
  }
});
