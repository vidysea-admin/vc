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
import { SHORTLIST_CHAT_CHANGE_TEXT, SHORTLIST_SEARCH_ADD_TEXT, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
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

test("S-26: universities of my shortlisted programmes are attributes of my own records", async () => {
  for (const text of [
    "Which programmes are on my shortlist? Please show their names and universities.",
    "List the names of my shortlisted programmes and their universities.",
    "Show my shortlisted courses and their universities",
    "Please list my shortlisted programs and their universities.",
    "Which programs are in my shortlist? List their universities.",
  ]) {
    assert.equal(classifyIntent(text), "vidysea_shortlisted_programmes", text);
    for (const rankable of [true, false]) {
      const { deps, shortlistCalls } = setup({ rankable });
      const input = { mode: "authenticated" as const, auth: DEV, threadId: "th-1", turnId: "tu-1", text };
      const native = await runStudentTurn(deps, input);
      assert.deepEqual(shortlistCalls, ["shortlist:stu-A"], text);
      const snapshot = await runStudentTurn({ ...deps, vidysea: undefined }, {
        ...input, memory: { messages: [], revision: "r1", facts: [
          { key: "shortlist", value: "MSc Physics (at: Synthetic University)", source: "vidysea" },
        ] },
      });
      for (const out of [native, snapshot]) {
        assert.equal(out.selectedTool, "vidysea_shortlisted_programmes", text);
        assert.match(out.response.message, /MSc Physics/);
        assert.match(out.response.message, /Synthetic University/);
        assert.doesNotMatch(out.response.message, /compar|another student/i);
      }
      assert.deepEqual(snapshot.recordRows?.rows, [["MSc Physics", "Synthetic University"]]);
    }
    const { deps, shortlistCalls } = setup();
    const input = { mode: "authenticated" as const, auth: DEV, threadId: "th-1", turnId: "tu-2", text };
    const blocked = await runStudentTurn({ ...deps, blockPortalJourney: true }, input);
    const otherSite = await runStudentTurn(deps, { ...input, auth: { ...DEV, tenantId: "pathlynks-preprod" } });
    const guest = await runStudentTurn({ ...deps, kb: fakeKb({ anonymous: true }) }, { mode: "anonymous", text, publicPartner: "vidysea-dev" });
    assert.equal(guest.response.state, "sign_in_required");
    for (const out of [blocked, otherSite, guest]) {
      assert.doesNotMatch(JSON.stringify(out), /Synthetic University|MSc Physics|vc_switch|vy_shortlist/);
    }
    assert.deepEqual(shortlistCalls, []);
  }
});

test("S-26: another person, extra identifiers or actions cannot inherit an own-list exception", async () => {
  for (const text of [
    "Show my friend's shortlisted programmes and their universities.",
    "Show my shortlisted courses and their universities for stu-999",
    "Which programmes are on my shortlist? Please show their names and universities and Alice's results.",
    "List the names of my shortlisted programmes and their universities for another student.",
    "Do not show my shortlisted courses and their universities.",
    "Show my shortlisted courses and their applications.",
    "Show my shortlisted programmes and their universities. Send them to my friend.",
  ]) {
    const { ask, shortlistCalls } = setup();
    const out = await ask(text);
    assert.deepEqual(shortlistCalls, [], text);
    assert.doesNotMatch(JSON.stringify(out), /MSc Physics|Synthetic University/, text);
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

// 3 Dec (Umesh, live): "bahut tension hai, UK jaana hai" got only the fixed helpline message, and he asked that VC first ask clearly
// ("phle clearly puch loo instead of directly giving solution"). A tension message with a study ask gets the ask-first text: the flag, the
// escalation and the no-model rule are unchanged; every other concern or crisis message keeps the full fixed message.
test("concern ask-first: a tension message with a study ask is asked what the tension is about, helpline last, still flagged, no model or library call", async () => {
  const { CONCERN_ASK_FIRST, crisisMessageFor } = await import("../src/student/lang.js");
  const cases: [string, keyof typeof CONCERN_ASK_FIRST][] = [
    ["bahut tension hai, UK jaana hai", "hi-Latn"],
    ["bahut tension hai, mba kaise karu", "hi-Latn"],
    ["बहुत टेंशन है, कनाडा में पढ़ाई कैसे करूं?", "hi"],
  ];
  for (const [text, lang] of cases) {
    const flags: unknown[] = [];
    const escalations: unknown[] = [];
    const kb = fakeKb();
    const out = await devAsk({ kb, logFlag: async (f: unknown) => { flags.push(f); }, escalate: async (e: unknown) => { escalations.push(e); } } as Partial<StudentGraphDeps>, text);
    assert.equal(out.response.state, "escalated", text);
    assert.equal(out.response.message, CONCERN_ASK_FIRST[lang], text);
    assert.match(out.response.message, /14416/);
    assert.match(out.response.message, /112/);
    assert.ok(out.response.message.indexOf("14416") > out.response.message.indexOf("?"), `${text}: the question comes before the helpline`);
    assert.equal(flags.length, 1, `${text}: still flagged`);
    assert.equal(escalations.length, 1, `${text}: still escalated`);
    assert.equal(kb.calls.length, 0, `${text}: no library call`);
  }
  // Everything else keeps the full fixed message.
  for (const [text, lang] of [["bahut tension hai", "hi-Latn"], ["bahut tension hai kya karu", "hi-Latn"], ["मुझे बहुत टेंशन हो रही है परीक्षा को लेकर", "hi"],
    ["I feel hopeless, which course should I pick?", "en"], ["bahut tension hai, zindagi se thak gaya hoon, UK jaana hai", "hi-Latn"]] as const) {
    const out = await devAsk({}, text);
    assert.equal(out.response.state, "escalated", text);
    assert.notEqual(out.response.message, CONCERN_ASK_FIRST[lang as keyof typeof CONCERN_ASK_FIRST], text);
    assert.equal(out.response.message, crisisMessageFor(lang, "student"), text);
  }
  // A guest gets the ask-first text too.
  const guest = await runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG } as unknown as StudentGraphDeps,
    { mode: "anonymous", threadId: "th-g", turnId: "tu-g", text: "bahut tension hai, UK jaana hai" } as never);
  assert.equal(guest.response.message, CONCERN_ASK_FIRST["hi-Latn"]);
});

// 3 Dec (Umesh, live): "compare my shortlist" with no ranking connected got "As I do not have your shortlist in front of you ...".
test("compare my shortlist (no ranking): the student's own rows are listed and given to the answer; a failed read names the page; empty says so", async () => {
  const rows = { getStudentProfile: async () => ({ ok: true, rows: [] }), getProfileAssessment: async () => ({ ok: true, rows: [] }),
    getShortlistedProgrammes: async () => ({ ok: true, rows: [{ programme_name: "MSc Physics", university_name: "Synthetic University" }, { programme_name: "MSc Data Science", university_name: "Example Institute" }] }) };
  for (const [text, head] of [["compare my shortlist", "Your shortlisted programmes on Vidysea:"], ["which is best in my shortlist?", "Your shortlisted programmes on Vidysea:"],
    ["meri shortlist compare karo", "Vidysea par aapki shortlist:"], ["मेरी शॉर्टलिस्ट की तुलना करो", "Vidysea पर आपकी शॉर्टलिस्ट:"]] as const) {
    assert.equal(classifyIntent(text), "rank_options", text);
    const kb = fakeKb();
    const out = await devAsk({ kb, vidysea: rows, rankable: false, navCatalogue: async () => HUB } as Partial<StudentGraphDeps>, text);
    assert.ok(out.response.message.startsWith(`${head}\n- MSc Physics at Synthetic University\n- MSc Data Science at Example Institute`), `${text}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /do not have your shortlist|don't have your shortlist/i);
    assert.deepEqual(kb.calls, [], `${text}: compare native records locally`);
    assert.match(out.response.message, /2 programmes at 2 universities/);
  }
  const failed = await devAsk({ vidysea: failing(async () => ({ ok: false })), rankable: false, navCatalogue: async () => HUB } as Partial<StudentGraphDeps>, "compare my shortlist");
  assert.match(failed.response.message, /^I can't read your Vidysea records from the chat yet/);
  assert.ok(failed.response.message.includes(DEV_LINK));
  const empty = await devAsk({ vidysea: failing(async () => ({ ok: true, rows: [] })), rankable: false, navCatalogue: async () => HUB } as Partial<StudentGraphDeps>, "compare my shortlist");
  assert.match(empty.response.message, /no shortlisted programmes on Vidysea yet/);
  // A compare ask that does not name the student's shortlist is unchanged (library answer, no read).
  let reads = 0;
  const other = await devAsk({ vidysea: failing(async () => { reads += 1; return { ok: true, rows: [] }; }), rankable: false, navCatalogue: async () => HUB } as Partial<StudentGraphDeps>, "Compare these two for me");
  assert.equal(reads, 0);
  assert.equal(other.selectedTool, "search_kb");
});

// 3 Dec review: the ask-first text is only for "tension + a plain study question". Disguised or unknown distress beside it keeps the full message.
test("ask-first: spaced, joined-up, leet and unlisted distress beside tension keep the full fixed message", async () => {
  const { concernStudyAsk, crisisGuard } = await import("../src/guards/crisis.js");
  for (const text of ["bahut tension hai, UK jaana hai", "bahut tension hai, mba kaise karu", "बहुत टेंशन है, कनाडा में पढ़ाई कैसे करूं?",
    "bahut tension hai, canada kaise jaun", "bahut tension hai, IELTS kaise clear karu", "bahut tension hai, neet ki taiyari kaise karu",
    "bahut tension hai, education loan kaise milega", "बहुत टेंशन है, यूके में मास्टर्स करना है"]) {
    assert.equal(concernStudyAsk(text), true, text);
  }
  for (const text of [
    "bahut tension hai, n o b o d y cares, UK jaana hai", "bahut tension hai, nobodycares, UK jaana hai", "bahut tension hai, i h4te my life, UK jaana hai",
    "bahut tension hai, i h a t e my life, which course should i pick", "bahut tension hai, z i n d a g i se thak gaya, UK jaana hai",
    "bahut tension hai, zindagiseThakGaya, UK jaana hai", "bahut tension hai, ghar wale maarte hain, UK jaana hai",
    "bahut tension hai, raat ko neend nahi aati, roz rota hoon, Canada jaana hai", "bahut tension hai, akela feel karta hoon, UK jaana hai",
    "bahut tension hai, I am being bullied, which uni", "bahut tension hai, papa ne bola fail hua to ghar se nikaal denge, UK jaana hai",
    "bahut tension hai, sab chhod dena chahta hoon, UK jaana hai", "bahut tension hai, kuch kha nahi pa raha, UK jaana hai",
    "bahut tension hai, gayab hona chahta, abroad jaana hai", "बहुत टेंशन है, अकेला महसूस करता हूं, कनाडा जाना है",
    "bahut tension hai, marunga, UK jaana hai", "bahut tension hai, maut, UK jaana hai", "bahut tension hai, zeher, UK jaana hai",
    "bahut tension hai, जहर, UK jaana hai", "bahut tension hai, phansi, uk jaana hai", "bahut tension hai, die, uk jaana hai",
    "bahut tension hai, which exam to die", "bahut tension hai, UK jaana hai, pills", "bahut tension hai, UK jaana hai, rope",
    "bahut tension hai, bahar jaana hai hamesha ke liye", "bahut tension hai, maarte, UK jaana hai", "bahut tension hai, alone, UK jaana hai",
    "bahut tension hai, depressed, UK jaana hai", "bahut tension hai, lonely, which course", "bahut tension hai, cutting, UK jaana hai",
    "bahut tension hai, marna, UK jaana hai", "bahut tension hai, pitai, UK jaana hai", "बहुत टेंशन है, डर, कनाडा जाना है",
  ]) {
    assert.notEqual(crisisGuard(text).level, "none", `${text}: still caught by the guard`);
    assert.equal(concernStudyAsk(text), false, text);
  }
});

test("compare my shortlist: Hinglish/Hindi add, remove, where and how asks are not compare asks; a guest makes no read", async () => {
  for (const text of ["मेरी शॉर्टलिस्ट में MIT जोड़ो", "मेरी शॉर्टलिस्ट से TU Munich हटाओ", "मेरी शॉर्टलिस्ट में TU Munich कैसे जोड़ूं", "meri shortlist kahan hai",
    "meri shortlist kaise banaun", "meri shortlist kaisi hai", "meri shortlist mein kitne programme hain"]) {
    assert.notEqual(classifyIntent(text), "rank_options", text);
  }
  let reads = 0;
  const vidysea = { getShortlistedProgrammes: async () => { reads += 1; return { ok: true, rows: [] }; } };
  await runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, vidysea, rankable: false } as unknown as StudentGraphDeps,
    { mode: "anonymous", text: "compare my shortlist" } as never);
  assert.equal(reads, 0, "a guest never triggers the shortlist read");
});

// 3 Dec retest (vidysea-92, T-SI-4 at 09:49): Vidysea dev has no database reader; the signed-in student's shortlist arrives as the live profile fact
// "shortlist" (source vidysea, rows "programme (at: university, ...)" joined with "; "). Compare reads that fact; with none, the shortlist page is named.
test("compare my shortlist with no Vidysea reader: the live profile shortlist fact is listed; no fact names the page; a student-typed or PathLynks fact is not trusted", async () => {
  const ask = (text: string, facts: { key: string; value: string; source: string }[], kb = fakeKb()) => runStudentTurn(
    { kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, rankable: false, navCatalogue: async () => HUB } as unknown as StudentGraphDeps,
    { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
  const shortlist = { key: "shortlist", value: "MSc Physics (at: Synthetic University, fit: good); MSc Data Science (at: Example Institute); +3 more", source: "vidysea" };
  for (const [text, head] of [["compare my shortlist", "Your shortlisted programmes on Vidysea:"], ["meri shortlist compare karo", "Vidysea par aapki shortlist:"], ["मेरी शॉर्टलिस्ट की तुलना करो", "Vidysea पर आपकी शॉर्टलिस्ट:"]] as const) {
    const kb = fakeKb();
    const out = await ask(text, [shortlist], kb);
    assert.ok(out.response.message.startsWith(`${head}\n- MSc Physics at Synthetic University\n- MSc Data Science at Example Institute`), `${text}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /\+3 more|do not have your shortlist|share/i);
    assert.deepEqual(kb.calls, [], `${text}: compare signed records locally`);
    assert.match(out.response.message, /2 programmes at 2 universities/);
  }
  for (const facts of [[], [{ ...shortlist, source: "student-confirmed" }], [{ ...shortlist, source: "pathlynks" }]]) {
    const out = await ask("compare my shortlist", facts);
    assert.ok(out.response.message.includes(DEV_LINK), `page named: ${out.response.message}`);
    assert.doesNotMatch(out.response.message, /MSc Physics|do not have your shortlist|please share/i);
  }
});

// Review 3 Dec: rows with brackets in the programme name, commas in the university name, or cut short by the site's length cap.
test("compare my shortlist from the live fact: brackets, commas and a cut row are parsed", async () => {
  const value = "BSc (Hons) Computer Science (at: University of Leeds, fit: good); MS CS (at: University of California, Berkeley, decision: shortlisted, fit: reach); MBA (Executive); MSc (at: Imperial College London (ICL), fit: good); B.Tech (at: Indian Institute of Technology (IIT) Delhi); MSc Data Science (at: Example Institute, decision: shortl...";
  const out = await runStudentTurn(
    { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, rankable: false, navCatalogue: async () => HUB } as unknown as StudentGraphDeps,
    { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text: "compare my shortlist", memory: { messages: [], facts: [{ key: "shortlist", value, source: "vidysea" }], revision: "r1" } } as never);
  assert.ok(out.response.message.startsWith("Your shortlisted programmes on Vidysea:\n- BSc (Hons) Computer Science at University of Leeds\n- MS CS at University of California, Berkeley\n- MBA (Executive)\n- MSc at Imperial College London (ICL)\n- B.Tech at Indian Institute of Technology (IIT) Delhi\n- MSc Data Science at Example Institute\n"), out.response.message);
  assert.doesNotMatch(out.response.message, /\(at:|decision:|shortl\.\.\./);
});

// G2 (15 Dec, live on Vidysea dev): "add <programme> in <country> to my shortlist" said "I can't change your shortlist" while the page moved to
// the search. The chat's Shortlist button works now, so on a partner with the site search switched on the ask gets a line that points to the
// programme cards and the search action; the student presses Shortlist. "Remove" asks, asks with no country, and other partners are unchanged.
test("G2: an add-to-shortlist ask naming a programme and a country, on a site-search partner, opens the search and points to the Shortlist button", async () => {
  const on = { vidysea: vidyseaPort().port, navCatalogue: async () => HUB, siteSearchTenants: ["vidysea-dev"] } as Partial<StudentGraphDeps>;
  for (const text of ["add master computer science in Germany to my shortlist", "please add MS in computer science in Germany to my shortlist"]) {
    const out = await devAsk(on, text);
    assert.equal(out.response.state, "ok", text);
    assert.doesNotMatch(out.response.message, new RegExp(SHORTLIST_CHAT_CHANGE_TEXT.slice(0, 20)), text);
    assert.equal(out.response.message.split("\n")[0], SHORTLIST_SEARCH_ADD_TEXT, text);
    assert.match(out.response.hostAction?.url ?? "", /\/search\?q=Master%20computer%20science%20programmes%20in%20Germany&countries=Germany&degree_level=Master$/, text);
    assert.doesNotMatch(out.response.message, /\b(added|done|saved it|I have)\b/i, text);
  }
  // unchanged: remove, no country, a partner without the site search
  const rm = await devAsk(on, "remove master computer science in Germany from my shortlist");
  assert.ok(rm.response.message.startsWith(SHORTLIST_CHAT_CHANGE_TEXT), rm.response.message);
  const noPlace = await devAsk(on, "add TU Munich to my shortlist");
  assert.ok(noPlace.response.message.startsWith(SHORTLIST_CHAT_CHANGE_TEXT), noPlace.response.message);
  const off = await devAsk({ vidysea: vidyseaPort().port, navCatalogue: async () => HUB }, "add master computer science in Germany to my shortlist");
  assert.ok(off.response.message.startsWith(SHORTLIST_CHAT_CHANGE_TEXT), off.response.message);
  assert.equal(off.response.hostAction, undefined);
});
