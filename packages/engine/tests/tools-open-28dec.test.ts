// 28 Dec (tools unit): the site's own tools open from chat when asked, naming what is known; nothing is calculated or saved by the chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { isToolOrder, toolAskLines, toolForAsk, toolKnownFrom } from "../src/tools/catalog.js";
import { PAGE_IDS } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const base = { intent: "navigate_steps", readers: [], page: null, refersTo: "none", lang: "en", move: "open_page", searchText: null, countries: [], question: null, options: [], picks: [], about: "none" };
async function ask(text: string, decided: Record<string, unknown>, tenant: string | "guest") {
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => ({ ...base, ...decided })) as never } }) };
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: text, reason: "tool_ask" } as never } });
  const d = { ...(tenant === "guest" ? { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 } } : {}), kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, understand };
  const input = tenant === "guest" ? { mode: "anonymous", text, publicPartner: "vidysea-dev" }
    : { mode: "authenticated", auth: { role: "student", studentId: "syn-tools", tenantId: tenant }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts: [], revision: "r1" } };
  const out = await runStudentTurn(d as never, input as never);
  return { said: out.response.message ?? "", action: out.response.hostAction as { url?: string } | undefined, ui: out.response.ui, tool: out.selectedTool };
}
const V = "vidysea-dev", P = "pathlynks-preprod";

test("the decide call can name the GPA, test-score and SOP tools", () => {
  for (const id of ["page_gpa", "page_sop", "cost_calculator"]) assert.ok(PAGE_IDS.includes(id), id);
  assert.equal(toolForAsk("page_gpa")?.link, "/student/tools/gpa_calculator");
  assert.equal(toolForAsk("documents"), undefined);
  assert.equal(toolForAsk(null), undefined);
});

test("known values come only from the student's own words; no page parameter is invented", () => {
  assert.deepEqual(toolKnownFrom("estimate my cost for a masters in Germany", ["Germany"], "20 lakh"), { country: "Germany", level: "masters", budget: "20 lakh" });
  assert.deepEqual(toolKnownFrom("convert my 7.8 CGPA", []), { score: "7.8" });
  assert.deepEqual(toolKnownFrom("scholarship dhundo", []), {});
  for (const id of ["cost_calculator", "scholarship_finder", "page_gpa", "journey_map"]) assert.doesNotMatch(toolForAsk(id)!.link, /country=|level=|budget=|score=/);
});

test("signed-in on Vidysea, English, asked: the cost calculator opens, the known values are named, the chat calculates nothing", async () => {
  const r = await ask("estimate my cost for a masters in Germany", { page: "cost_calculator", countries: ["Germany"] }, V);
  assert.match(r.action?.url ?? "", /\/student\/tools\/cost_calculator$/);
  assert.match(r.said, /Germany/); assert.match(r.said, /masters/);
  assert.match(r.said, /I do not calculate/);
  assert.match(r.said, /Loan/i, "one next step");
  assert.doesNotMatch(r.said, /(?:total|estimate)[^.\n]*(?:€|₹|\$|EUR|INR)\s?\d/i, "no figure from the chat");
});

test("Hinglish, asked: scholarship finder opens; no value is made up when none was said", async () => {
  const r = await ask("scholarship dhundo", { page: "scholarship_finder", lang: "hinglish" }, V);
  assert.match(r.action?.url ?? "", /\/student\/tools\/scholarship_finder$/);
  assert.doesNotMatch(r.said, /From your message|Aapke message se/);
  assert.match(r.said, /Aap|aap/);
});

test("Hindi, asked: the GPA tool opens with the score named, converted by the page", async () => {
  const r = await ask("मेरा 7.8 CGPA कन्वर्ट करो", { page: "page_gpa", lang: "hi" }, V);
  assert.match(r.action?.url ?? "", /\/student\/tools\/gpa_calculator$/);
  assert.match(r.said, /7\.8/);
  assert.match(r.said, /कन्वर्ट नहीं करता/);
});

test("test requirements and test scores open on Vidysea", async () => {
  const a = await ask("show my test requirements", { page: "test_requirements" }, V);
  assert.match(a.action?.url ?? "", /\/student\/journey-details\?section=testreq$/);
  assert.equal(toolForAsk("page_test_scores"), undefined, "/student/test-score is not a route of the Vidysea site code");
  assert.ok(!PAGE_IDS.includes("page_test_scores"));
});

test("journey map: opened, and the chat says plainly that the student saves it there (no save from chat)", async () => {
  const r = await ask("start my journey map", { page: "journey_map" }, V);
  assert.match(r.action?.url ?? "", /journey-details/);
  assert.match(r.said, /Nothing is saved until you confirm/);
  assert.match(r.said, /I do not save a journey map from this chat/);
});

test("SOP checker opens", async () => {
  const r = await ask("check my SOP", { page: "page_sop" }, V);
  assert.match(r.action?.url ?? "", /\/student\/sop-architect$/);
});

test("a tool that is not on PathLynks leads to the Vidysea card and does not move the page", async () => {
  const r = await ask("estimate my cost for a masters in Germany", { page: "cost_calculator", countries: ["Germany"] }, P);
  assert.equal(r.action, undefined);
  assert.match(r.said, /PathLynks has no/);
  assert.ok(JSON.stringify(r.ui).includes("cost_calculator"), "a card for the Vidysea tool");
});

test("a guest is not moved to a sign-in page; the reply says what comes after sign-in", async () => {
  const r = await ask("scholarship dhundo", { page: "scholarship_finder", lang: "hinglish" }, "guest");
  assert.equal(r.action, undefined);
  assert.match(r.said, /sign-in|sign in|Sign/i);
});

test("toolAskLines never claims a calculation, in any language", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) for (const id of ["cost_calculator", "loan_estimator", "page_gpa", "profile_strength", "journey_map", "scholarship_finder", "test_requirements"]) {
    const line = toolAskLines(toolForAsk(id)!, { country: "Germany", level: "masters", budget: "20 lakh", score: "7.8" }, lang);
    assert.ok(line.length > 0, `${id} ${lang}`);
    assert.doesNotMatch(line, /\b(?:I calculated|aapka kharch|your cost is)\b/i);
  }
});

// ---- repair round 1 ----
const noTool = (r: { said: string; action?: { url?: string } }, why: string) => {
  assert.equal(r.action, undefined, why);
  assert.doesNotMatch(r.said, /(?:is in your Vidysea account|aapke Vidysea account mein hai|Vidysea अकाउंट में है)/, why);
};
test("a blocked intent keeps its own answer: the tool is not opened over an erasure or an off-topic ask", async () => {
  for (const intent of ["data_erasure", "off_topic", "data_export", "distress_support"]) {
    const r = await ask("delete my data and open cost calculator", { page: "cost_calculator", intent }, V);
    noTool(r, intent);
  }
});

test("a question keeps its normal answer: no page opens (English, Hinglish, Hindi)", async () => {
  const qs: readonly (readonly [string, string, string])[] = [
    ["what is GPA?", "page_gpa", "en"], ["what is a good CGPA for Germany", "page_gpa", "en"], ["what is the IELTS score for TU Munich", "test_requirements", "en"],
    ["what is a journey map?", "journey_map", "en"], ["explain loan estimator", "loan_estimator", "en"], ["can I get a loan?", "loan_estimator", "en"],
    ["how much does it cost to study in Germany?", "cost_calculator", "en"], ["GPA kya hota hai", "page_gpa", "hinglish"],
    ["Germany mein padhne ka kharcha kitna hai", "cost_calculator", "hinglish"], ["क्या मुझे लोन मिल सकता है?", "loan_estimator", "hi"],
    ["जर्नी मैप क्या होता है?", "journey_map", "hi"], ["scholarship kaise milti hai", "scholarship_finder", "hinglish"],
  ];
  for (const [text, page, lang] of qs) noTool(await ask(text, { page, lang }, V), text);
});

test("an order opens the tool (English, Hinglish, Hindi), also as 'can you ...'", async () => {
  const orders: readonly (readonly [string, string, string])[] = [
    ["convert my CGPA", "page_gpa", "en"], ["find scholarships for me", "scholarship_finder", "en"], ["estimate my loan", "loan_estimator", "en"],
    ["calculate my cost", "cost_calculator", "en"], ["check my SOP", "page_sop", "en"], ["can you open the cost calculator?", "cost_calculator", "en"],
    ["scholarship dhundo", "scholarship_finder", "hinglish"], ["meri CGPA convert karo", "page_gpa", "hinglish"], ["journey map banao", "journey_map", "hinglish"],
    ["स्कॉलरशिप खोजो", "scholarship_finder", "hi"], ["मेरा खर्च निकालो", "cost_calculator", "hi"], ["मेरा SOP चेक करो", "page_sop", "hi"],
  ];
  for (const [text, page, lang] of orders) assert.ok((await ask(text, { page, lang }, V)).action?.url, text);
});

test("SOP: the pasted essay is never mined; the line says to paste it in the tool", async () => {
  const essay = "check my SOP: I dream of a masters in Canada. My budget is 40 lakh and my CGPA is 8.1. I want to study how robots learn and what makes them fail.";
  const r = await ask(essay, { page: "page_sop", intent: "coach_draft_feedback", move: "answer", countries: ["Canada"] }, V);
  assert.equal(r.action, undefined, "a pasted essay stays with the chat's draft feedback");
  assert.doesNotMatch(r.said, /From your message|Paste your text into the tool/);
  const bare = await ask("check my SOP", { page: "page_sop", intent: "coach_draft_feedback", move: "answer" }, V);
  assert.match(bare.action?.url ?? "", /sop-architect$/);
  assert.match(bare.said, /[Pp]aste/);
  assert.doesNotMatch(bare.said, /From your message/);
});

test("values that are refused or belong to someone else are left out; countries in normal case", async () => {
  const cases: readonly (readonly [string, string, readonly RegExp[], readonly RegExp[]])[] = [
    ["not Germany, estimate cost for masters", "cost_calculator", [/masters/], [/Germany/]],
    ["my sister wants masters, I want bachelors in UK, estimate my cost", "cost_calculator", [/bachelors/, /(?:UK|United Kingdom)/], [/masters/]],
    ["my friend got 9.1 CGPA, convert my 7.8 CGPA", "page_gpa", [/7\.8/], [/9\.1/]],
    ["my brother has 20 lakh budget and I want masters in Canada, estimate my cost", "cost_calculator", [/Canada/, /masters/], [/20 lakh/]],
    ["meri behen ko germany jana hai, mujhe canada ke liye cost calculate karo", "cost_calculator", [/Canada/], [/Germany/]],
    ["estimate my cost for a masters in germany", "cost_calculator", [/Germany/], [/germany/]],
  ];
  for (const [text, page, yes, no] of cases) {
    const r = await ask(text, { page, countries: [] }, V);
    for (const re of yes) assert.match(r.said, re, text);
    for (const re of no) assert.doesNotMatch(r.said, re, text);
  }
});

test("a guest: the public order reaches the tool path, with the sign-in line and no page move; a question does not", async () => {
  const r = await ask("scholarship dhundo", { page: "scholarship_finder", lang: "hinglish" }, "guest");
  assert.equal(r.action, undefined);
  assert.match(r.said, /Scholarship Finder/);
  assert.match(r.said, /Search page chalata hai/, "the tool-ask lines came from toolOpenMove, not another route");
  const gpa = await ask("convert my CGPA", { page: "page_gpa", move: "answer", intent: "search_kb" }, "guest");
  assert.equal(gpa.action, undefined);
  assert.match(gpa.said, /GPA Calculator/);
  const q = await ask("what is a scholarship?", { page: "scholarship_finder" }, "guest");
  assert.doesNotMatch(q.said, /The page runs the search|Search page chalata hai/, "a question is not opened as a tool");
});

// Fixtures: what the real decision model returned for these phrases (28 Dec, Vidysea, signed in), written as move | intent | page.
test("real decision fixtures: orders open the named tool whichever move was picked; questions and record answers stay answers", async () => {
  const opened: readonly (readonly [string, string, string, string | null, string])[] = [
    ["open the cost calculator", "open_page", "navigate_steps", "cost_calculator", "en"], ["find scholarships for me", "open_page", "search_kb", "scholarship_finder", "en"],
    ["scholarship dhundo mere liye", "open_page", "search_kb", "scholarship_finder", "hinglish"], ["estimate my loan", "open_page", "search_kb", "loan_estimator", "en"],
    ["GPA calculator kholo", "open_page", "navigate_steps", "page_gpa", "hinglish"], ["education loan ka hisaab laga do", "answer", "navigate_steps", "loan_estimator", "hinglish"],
    ["मेरा खर्च निकालो जर्मनी के लिए", "answer", "search_kb", "cost_calculator", "hi"], ["start my journey map", "next_step", "navigate_steps", "journey_map", "en"],
    ["check my SOP", "answer", "coach_draft_feedback", "page_sop", "en"], ["convert my CGPA 7.8 to German scale", "answer", "search_kb", null, "en"],
  ];
  for (const [text, move, intent, page, lang] of opened) assert.ok((await ask(text, { move, intent, page, lang }, V)).action?.url, text);
  const stays: readonly (readonly [string, string, string, string | null, string])[] = [
    ["what is GPA?", "answer", "search_kb", null, "en"], ["what is a journey map?", "answer", "navigate_steps", "journey_map", "en"],
    ["how much does it cost to study in Germany?", "answer", "search_kb", null, "en"], ["can I get a loan?", "answer", "search_kb", null, "en"],
    ["which tests do I need for Canada", "answer", "search_kb", null, "en"], ["mera profile kitna strong hai", "answer", "vidysea_profile_assessment", "profile_strength", "hinglish"],
    ["what is GPA?", "answer", "search_kb", "page_gpa", "en"], ["how much does a loan cost? open the estimator", "answer", "search_kb", "loan_estimator", "en"],
  ];
  for (const [text, move, intent, page, lang] of stays) assert.equal((await ask(text, { move, intent, page, lang, readers: intent.startsWith("vidysea_") ? [intent] : [] }, V)).action, undefined, text);
});

// ---- repair round 2 ----
const REFUSED = ["don't open the loan page", "do not open the loan page", "please do not start my journey map", "loan page mat kholo", "loan page nahi kholna", "लोन पेज मत खोलो",
  "never open the cost calculator", "stop opening the loan page", "please don't calculate my cost", "journey map mat banao", "gpa calculator nahi kholna hai", "मेरा SOP चेक मत करो",
  "kya loan mil sakta hai", "can I get a loan?"];
const POLITE = ["don't worry, open the loan page", "why don't you open the loan page", "मेरा CGPA बदल दो", "gpa badal do", "cost calculator chalao", "calculator चलाओ",
  "kya aap loan calculator khol sakte ho", "क्या आप लोन कैलकुलेटर खोल सकते हैं", "could you please open the cost calculator", "loan calculator khol do", "scholarship finder kholiye", "can you start my journey map?"];
test("a refused order is not an order; polite orders in Hindi and Hinglish are", () => {
  for (const t of REFUSED) assert.equal(isToolOrder(t), false, t);
  for (const t of POLITE) assert.equal(isToolOrder(t), true, t);
});
test("through the graph: refused orders open nothing, polite orders open the tool", async () => {
  for (const t of ["don't open the loan page", "loan page mat kholo", "लोन पेज मत खोलो", "please do not start my journey map"]) {
    const r = await ask(t, { page: "loan_estimator", move: "open_page" }, V);
    assert.equal(r.action, undefined, t);
  }
  for (const [t, page, lang] of [["gpa badal do", "page_gpa", "hinglish"], ["क्या आप लोन कैलकुलेटर खोल सकते हैं", "loan_estimator", "hi"], ["why don't you open the loan page", "loan_estimator", "en"], ["cost calculator chalao", "cost_calculator", "hinglish"]] as const) {
    assert.ok((await ask(t, { page, lang, move: "answer" }, V)).action?.url, t);
  }
});
test("a refused country is never shown; a decided country narrows two; two unclear show none", async () => {
  const a = await ask("estimate my cost for masters in Germany, I don't want Canada", { page: "cost_calculator" }, V);
  assert.match(a.said, /Germany/); assert.doesNotMatch(a.said, /Canada/);
  const b = await ask("estimate my cost for masters in Germany and Canada", { page: "cost_calculator", countries: ["Canada"] }, V);
  assert.match(b.said, /Canada/); assert.doesNotMatch(b.said, /Germany/);
  const c = await ask("estimate my cost for masters in Germany or Canada", { page: "cost_calculator", countries: [] }, V);
  assert.doesNotMatch(c.said, /Germany|Canada/);
  const e = await ask("estimate my cost for masters in Germany", { page: "cost_calculator", countries: ["France"] }, V);
  assert.doesNotMatch(e.said, /France/);
  for (const t of ["estimate my cost, I won't go to Canada", "estimate my cost, avoid Canada", "estimate my cost, except Canada", "estimate my cost for Germany, Canada nahi chahiye", "estimate my cost for Germany, कनाडा नहीं चाहिए"]) {
    assert.doesNotMatch((await ask(t, { page: "cost_calculator" }, V)).said, /Canada|कनाडा/, t);
  }
});
