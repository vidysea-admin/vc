/**
 * 3 Dec (T-SI-4, signed-in scorecard): a signed-in student who asked "Which of these takes the longest to arrange?" or "Add TU Munich to my shortlist"
 * got the fixed line "Let me compare those options ..." and nothing else. That line is the placeholder the API replaces with a ranking; on a site
 * with no ranking connected it was the whole reply.
 *  - `rankable: false` (the API sets it when no ranking is connected): a compare / "which of these" ask is answered like any other question.
 *  - `rankable` unset or true: today's reply, so the API's ranking keeps working.
 *  - "show my shortlist" reads the student's own shortlist (the same tool as "my shortlisted universities").
 *  - "add X to my shortlist" (and Hinglish forms) gets the fixed how-to steps with the Shortlisted link and one honest line: the chat can not change
 *    the shortlist. "remove X from my shortlist" gets that line and the link only (no how-to-add steps).
 *  - a guest still gets the sign-in reply for these.
 * Outcome tests through `runStudentTurn` with the shared fakes; synthetic names only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent } from "../src/student/classify.js";
import { SHORTLIST_CHAT_CHANGE_TEXT, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { navigateSteps, type NavCatalogue } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const STUB = "Let me compare those options against the profile facts you have confirmed.";
const HUB = { routes: ["/student/journey-details", "/ai-university-finder-study-abroad", "/search"].map((path) => ({ path, file: "x" })) } as NavCatalogue;
const LINK = "/student/journey-details?section=shortlisted";
const auth = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea" };
const SHORTLIST_ROWS = [{ programme_name: "MSc Physics", university_name: "Synthetic University", verification_status: "verified" }];

function vidyseaPort() {
  const calls: string[] = [];
  const empty = async () => ({ ok: true as const, rows: [], truncated: false });
  return {
    calls,
    port: {
      getStudentProfile: empty,
      getProfileAssessment: empty,
      getShortlistedProgrammes: async (id: string) => { calls.push(`shortlist:${id}`); return { ok: true as const, rows: SHORTLIST_ROWS, truncated: false }; },
    },
  };
}

function setup(over: Partial<StudentGraphDeps> = {}) {
  const kb = fakeKb();
  const v = vidyseaPort();
  const deps = { kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, vidysea: v.port, navCatalogue: async () => HUB, pathlynksTimeoutMs: 100, ...over } as unknown as StudentGraphDeps;
  const ask = (text: string) => runStudentTurn(deps, { mode: "authenticated", auth, threadId: "th-1", turnId: "tu-1", text });
  return { kb, shortlistCalls: v.calls, ask, deps };
}

const COMPARE_ASKS = [
  "Which of these takes the longest to arrange?",
  "Compare these two for me",
  "TU Munich vs RWTH Aachen for mechanical engineering",
  "MBA vs MS, which has better salary?",
  "rank these by fees",
];

test("no ranking connected: a compare or 'which of these' ask is answered from the library like any question, never with the placeholder", async () => {
  for (const text of COMPARE_ASKS) {
    assert.equal(classifyIntent(text), "rank_options", text);
    const { ask, kb } = setup({ rankable: false });
    const out = await ask(text);
    assert.notEqual(out.response.message, STUB, text);
    assert.doesNotMatch(out.response.message, /Let me compare those options/, text);
    assert.notEqual(out.selectedTool, "rank_options", text);
    assert.equal(out.selectedTool, "search_kb", text);
    assert.ok(kb.calls.some((c) => c.tool === "search_kb"), `${text}: the library was searched`);
    assert.match(out.response.message, /Germany/, `${text}: the sourced answer is the reply`);
  }
});

test("ranking connected (rankable true) or not stated: the placeholder the API replaces is unchanged", async () => {
  for (const over of [{}, { rankable: true }] as Partial<StudentGraphDeps>[]) {
    const { ask, kb } = setup(over);
    const out = await ask("Compare these two for me");
    assert.equal(out.selectedTool, "rank_options");
    assert.equal(out.response.message, STUB);
    assert.equal(kb.calls.length, 0);
  }
});

test("'show my shortlist' reads the student's own shortlist, with or without ranking", async () => {
  for (const text of ["show my shortlist", "Show me my shortlist please", "what is in my shortlist?", "what's on my shortlist", "view my shortlist", "meri shortlist dikhao", "what's my shortlist"]) {
    assert.equal(classifyIntent(text), "vidysea_shortlisted_programmes", text);
  }
  for (const over of [{}, { rankable: false }] as Partial<StudentGraphDeps>[]) {
    const { ask, shortlistCalls } = setup(over);
    const out = await ask("show my shortlist");
    assert.equal(out.selectedTool, "vidysea_shortlisted_programmes");
    assert.match(out.response.message, /MSc Physics/);
    assert.match(out.response.message, /Synthetic University/);
    assert.deepEqual(shortlistCalls, ["shortlist:stu-A"]);
  }
});

test("compare / rank asks that mention the shortlist still go to ranking", () => {
  for (const text of ["compare my shortlist", "rank my shortlist by fees", "shortlist these", "which of these is best in my shortlist",
    // review (3 Dec): a "show" ask that also asks to compare or rank stays a ranking ask
    "show my shortlist ranked by fees", "list my shortlist and compare", "view my shortlist fees"]) {
    assert.equal(classifyIntent(text), "rank_options", text);
  }
  // the Hinglish compare ask is answered from the library; what matters is that it is never only the shortlist rows
  assert.notEqual(classifyIntent("meri shortlist dikhao aur compare karo"), "vidysea_shortlisted_programmes");
});

const ADD_ASKS = [
  "Add TU Munich to my shortlist",
  "add this to my shortlist",
  "please add University of Toronto to my shortlist",
  "can you add it to my shortlist?",
  "put RWTH Aachen in my shortlist",
  "save this programme to my shortlist please",
  "isko meri shortlist mein add karo",
  "Shortlist me TU Munich daal do",
  "TU Munich ko meri shortlist mein add kar do",
  // review (3 Dec): accented names, brackets, "the shortlist", no name in Hinglish
  "add TU München to my shortlist",
  "add Technische Universität München to my shortlist",
  "add Univ. of Toronto (Canada) to my shortlist",
  "Add TU Munich to the shortlist",
  "shortlist me add karo",
  "Add “TU Munich” to my shortlist",
  "add the MSc Data Science at University of Toronto to my shortlist",
];

test("'add X to my shortlist' gets the how-to steps, the Shortlisted link and the line that the chat can not change the shortlist", async () => {
  for (const text of ADD_ASKS) {
    assert.equal(classifyIntent(text), "navigate_steps", text);
    assert.deepEqual(navigateSteps(HUB, text).routes, [LINK], text);
    for (const over of [{}, { rankable: false }] as Partial<StudentGraphDeps>[]) {
      const { ask, shortlistCalls } = setup(over);
      const out = await ask(text);
      assert.equal(out.selectedTool, "navigate_steps", text);
      assert.equal(out.response.state, "ok", text);
      const lines = out.response.message.split("\n");
      assert.equal(lines[0], SHORTLIST_CHAT_CHANGE_TEXT, text);
      assert.ok(lines[1]!.endsWith(`(${LINK})`), text);
      assert.match(out.response.message, /\n1\. Find a programme/, text);
      assert.match(out.response.message, /\n2\. Shortlist it from the programme card\./, text);
      // the typed name is never echoed and nothing is read or changed
      assert.doesNotMatch(out.response.message, /Munich|München|Toronto|Aachen|Technische/i, text);
      assert.doesNotMatch(out.response.message, /\b(added|done|saved it|I have)\b/i, text);
      assert.deepEqual(shortlistCalls, [], text);
    }
  }
});

test("'remove X from my shortlist' gets the honest line and the link only, never the how-to-add steps", async () => {
  for (const text of ["remove TU Munich from my shortlist", "delete this from my shortlist", "please remove it from my shortlist", "isko meri shortlist se hata do", "TU Munich ko shortlist se hatao", "meri shortlist se TU Munich hatao", "remove TU München from the shortlist"]) {
    assert.equal(classifyIntent(text), "navigate_steps", text);
    const { ask, shortlistCalls } = setup({ rankable: false });
    const out = await ask(text);
    assert.equal(out.selectedTool, "navigate_steps", text);
    const lines = out.response.message.split("\n");
    assert.equal(lines.length, 2, text);
    assert.equal(lines[0], SHORTLIST_CHAT_CHANGE_TEXT, text);
    assert.ok(lines[1]!.endsWith(`(${LINK})`), text);
    assert.doesNotMatch(out.response.message, /Find a programme|removed|deleted|done/i, text);
    assert.deepEqual(shortlistCalls, [], text);
  }
});

test("the plain how-to ask keeps its reply without the extra line", async () => {
  for (const text of ["how do I shortlist a university", "how do I add TU Munich to my shortlist", "can I add TU Munich to my shortlist?"]) {
    assert.equal(classifyIntent(text), "navigate_steps", text);
    const { ask } = setup({ rankable: false });
    const out = await ask(text);
    assert.equal(out.selectedTool, "navigate_steps", text);
    assert.doesNotMatch(out.response.message, new RegExp(SHORTLIST_CHAT_CHANGE_TEXT.slice(0, 20)), text);
    assert.ok(out.response.message.split("\n")[0]!.endsWith(`(${LINK})`), text);
  }
});

test("questions that only look like a shortlist change are not taken by the how-to", () => {
  const stay: [string, string][] = [
    ["should I add TU Munich to my shortlist or apply directly?", "rank_options"],
    ["add TU Munich to my shortlist and compare it with RWTH", "rank_options"],
    ["what does it mean to add a university to a shortlist?", "search_kb"],
    ["how many universities should be in my shortlist", "rank_options"],
    ["remove my data from your shortlist of students", "data_erasure"],
  ];
  for (const [text, want] of stay) assert.equal(classifyIntent(text), want, text);
});

test("the new patterns stay fast on long hostile input", () => {
  const hostile = [
    `add ${"a ".repeat(40_000)}to my shortlist x`,
    `add ${"word-".repeat(40_000)} to my shortlist`,
    `meri shortlist mein ${"x ".repeat(40_000)}add`,
    `${"ko ".repeat(40_000)}shortlist se hata`,
    `remove ${"b ".repeat(40_000)}from my shortlis`,
    `show my shortlist ${"and ".repeat(40_000)}`,
    `add ${"(x), ".repeat(40_000)}to the shortlist`,
    `meri shortlist se ${"ü ".repeat(40_000)}`,
  ];
  for (const text of hostile) {
    const t0 = performance.now();
    classifyIntent(text);
    navigateSteps(HUB, text);
    const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${text.slice(0, 30)}... took ${Math.round(ms)} ms`);
  }
});

test("a guest asking to add to a shortlist still gets the sign-in reply and no shortlist read", async () => {
  const v = vidyseaPort();
  const kb = fakeKb({ anonymous: true });
  const deps = { kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, vidysea: v.port, navCatalogue: async () => HUB, rankable: false } as unknown as StudentGraphDeps;
  for (const text of ["Add TU Munich to my shortlist", "show my shortlist", "remove this from my shortlist"]) {
    const out = await runStudentTurn(deps, { mode: "anonymous", text, publicPartner: "vidysea-dev" });
    assert.equal(out.response.state, "sign_in_required", text);
    assert.doesNotMatch(out.response.message, /MSc Physics|Find a programme/, text);
    assert.deepEqual(v.calls, [], text);
  }
});

// 3 Dec (Vidysea retest of 4a014d3e): on the live Vidysea dev site the shortlist read failed and the reply was a bare "I can't see your Vidysea
// data right now"; the stored page list held no shortlist route, so add / remove asks got a model reply without the honest line or the link.
const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
const DEV_LINK = "/student/journey-details?section=shortlisted";
function devAsk(over: Partial<StudentGraphDeps>, text: string) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, ...over } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text });
}
const failing = (shortlist: () => Promise<unknown>) => ({ getStudentProfile: async () => ({ ok: true, rows: [] }), getProfileAssessment: async () => ({ ok: true, rows: [] }), getShortlistedProgrammes: shortlist });

test("T-SI-7: a shortlist read that fails, throws or stalls names the shortlist page with its link, never a bare can't-see line", async () => {
  for (const read of [async () => ({ ok: false }), async () => { throw new Error("boom"); }, () => new Promise(() => {})]) {
    const out = await devAsk({ vidysea: failing(read), navCatalogue: async () => HUB }, "show my shortlist");
    assert.equal(out.selectedTool, "vidysea_shortlisted_programmes");
    assert.doesNotMatch(out.response.message, /can't see your Vidysea data/);
    assert.match(out.response.message, /^I can't read your Vidysea records from the chat yet/);
    assert.ok(out.response.message.includes(DEV_LINK), out.response.message);
    assert.ok(out.response.sources.some((s) => s.url?.includes(DEV_LINK)));
  }
  const hl = await devAsk({ vidysea: failing(async () => ({ ok: false })), navCatalogue: async () => HUB }, "meri shortlist dikhao");
  assert.match(hl.response.message, /^Main abhi chat se aapke Vidysea records nahi padh sakta/);
  const hi = await devAsk({ vidysea: failing(async () => ({ ok: false })), navCatalogue: async () => HUB }, "मेरी शॉर्टलिस्ट दिखाओ");
  assert.match(hi.response.message, /^मैं अभी चैट से आपके Vidysea रिकॉर्ड नहीं पढ़ सकता/);
  assert.ok(hi.response.message.includes(DEV_LINK));
});

test("T-SI-7: a site with no catalog page keeps the old line; a read that works still lists the rows", async () => {
  const { ask } = setup({ vidysea: failing(async () => ({ ok: false })) } as Partial<StudentGraphDeps>);
  assert.equal((await ask("show my shortlist")).response.message, "I can't see your Vidysea data right now");
  const ok = await devAsk({ vidysea: vidyseaPort().port, navCatalogue: async () => HUB }, "show my shortlist");
  assert.match(ok.response.message, /MSc Physics/);
});

test("T-SI-7: Devanagari 'show my shortlist' reads the shortlist; a compare ask in Devanagari does not", () => {
  for (const text of ["मेरी शॉर्टलिस्ट दिखाओ", "मेरी शॉर्टलिस्ट दिखा दो", "मेरी शार्टलिस्ट बताओ?", "मेरी शोर्टलिस्ट दिखाओ", "मेरी शॉर्ट लिस्ट दिखाओ", "मेरी शॉर्टलिस्ट में क्या है?"]) assert.equal(classifyIntent(text), "vidysea_shortlisted_programmes", text);
  for (const text of ["मेरी शॉर्टलिस्ट दिखाओ और तुलना करो", "मेरी शॉर्टलिस्ट दिखाओ फीस के साथ", "मेरी शॉर्टलिस्ट दिखाओ फ़ीस के साथ", "मेरी शॉर्टलिस्ट दिखाओ कॉस्ट के साथ",
    "मेरी शॉर्टलिस्ट दिखाओ और खर्चा बताओ", "मेरी शॉर्टलिस्ट दिखाओ vs", "मेरी शॉर्टलिस्ट दिखाओ सबसे सस्ता कौन", "मेरी शॉर्टलिस्ट दिखाओ fees के साथ", "मेरी शॉर्टलिस्ट दिखाओ rank के हिसाब से", "मेरी शॉर्टलिस्ट दिखाओ कम्पेयर करके", "मेरी शॉर्टलिस्ट दिखाओ खर्चे के साथ", "मेरी शॉर्टलिस्ट दिखाओ और सबसे अच्छा बताओ"]) assert.notEqual(classifyIntent(text), "vidysea_shortlisted_programmes", text);
});

test("T-SI-4 retest: with no shortlist route in the stored page list, add and remove asks still get the honest line and the shortlist link", async () => {
  for (const text of ["add TU Munich to my shortlist", "remove TU Munich from my shortlist", "TU Munich ko meri shortlist mein add kar do"]) {
    for (const navCatalogue of [async () => ({ routes: [] }) as unknown as NavCatalogue, async () => { throw new Error("no catalogue"); }]) {
      const out = await devAsk({ vidysea: vidyseaPort().port, navCatalogue }, text);
      assert.equal(out.selectedTool, "navigate_steps", text);
      assert.ok(out.response.message.startsWith(SHORTLIST_CHAT_CHANGE_TEXT), out.response.message);
      assert.ok(out.response.message.includes(DEV_LINK), text);
      assert.doesNotMatch(out.response.message, /Munich/, "the name is never repeated back");
    }
  }
  const how = await devAsk({ vidysea: vidyseaPort().port, navCatalogue: async () => ({ routes: [] }) as unknown as NavCatalogue }, "how do I add TU Munich to my shortlist");
  assert.doesNotMatch(how.response.message, new RegExp(SHORTLIST_CHAT_CHANGE_TEXT.slice(0, 20)));
});
