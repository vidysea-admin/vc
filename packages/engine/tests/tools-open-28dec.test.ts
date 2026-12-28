// 28 Dec (tools unit): the site's own tools open from chat when asked, naming what is known; nothing is calculated or saved by the chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { toolAskLines, toolForAsk, toolKnownFrom } from "../src/tools/catalog.js";
import { PAGE_IDS } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const base = { intent: "navigate_steps", readers: [], page: null, refersTo: "none", lang: "en", move: "open_page", searchText: null, countries: [], question: null, options: [], picks: [], about: "none" };
async function ask(text: string, decided: Record<string, unknown>, tenant: string | "guest") {
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => ({ ...base, ...decided })) as never } }) };
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, understand };
  const input = tenant === "guest" ? { mode: "anonymous", text, publicPartner: "vidysea-dev" }
    : { mode: "authenticated", auth: { role: "student", studentId: "syn-tools", tenantId: tenant }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts: [], revision: "r1" } };
  const out = await runStudentTurn(d as never, input as never);
  return { said: out.response.message ?? "", action: out.response.hostAction as { url?: string } | undefined, ui: out.response.ui, tool: out.selectedTool };
}
const V = "vidysea-dev", P = "pathlynks-preprod";

test("the decide call can name the GPA, test-score and SOP tools", () => {
  for (const id of ["page_gpa", "page_test_scores", "page_sop", "cost_calculator"]) assert.ok(PAGE_IDS.includes(id), id);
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
  const a = await ask("which tests do I need for this programme", { page: "test_requirements" }, V);
  assert.match(a.action?.url ?? "", /\/student\/journey-details\?section=testreq$/);
  const b = await ask("open my test scores", { page: "page_test_scores" }, V);
  assert.match(b.action?.url ?? "", /\/student\/test-score$/);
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
