// 29 Dec (w6 cards): cards and chips under a reply fit the question and the site the student is on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { careerFactAsk, catalogTool, fitsAskOnSite, questionChips, siteFollowUps } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const ANSWER = "A data analyst in Germany earns a good salary. Which city should we look at?";
async function guest(text: string, partner: "vidysea-dev" | "pathlynks-preprod", tools: string[] = []) {
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: text, reason: "x", tools } as never } });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: ANSWER, sources: [] })), guestPrivacyJudge: { provider: judge },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
  const comps = (out.response.ui ? JSON.stringify(out.response.ui) : "");
  return { msg: out.response.message ?? "", ui: comps, ids: out.response.sources.map((s) => s.id) };
}

test("1: on Vidysea a salary answer carries no PathLynks quiz or library, and its chips continue the question", async () => {
  const r = await guest("What is the salary of a data analyst in Germany?", "vidysea-dev", ["vidysea_discover", "vidysea_career_library"]);
  assert.doesNotMatch(r.msg, /PathLynks/);
  assert.ok(!r.ids.some((i) => /discover|career_library/.test(i)), r.ids.join());
  assert.doesNotMatch(r.ui, /Career Discovery Quiz|Career Library|Choose a stream/);
  assert.match(r.ui, /Degree needed/);
});
test("1: a student who asks to pick a career, or names the quiz, still gets it on Vidysea", () => {
  const quiz = catalogTool("vidysea_discover")!;
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "What is the salary of a data analyst?"), false);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "Which career suits me?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "How do I become a pilot?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "and in India?", "What is the salary of a data analyst in Germany?"), false, "a short follow-up takes the earlier ask");
  assert.equal(careerFactAsk("What does an actuary do?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "is there a career quiz?"), true);
  assert.equal(fitsAskOnSite(quiz, "pathlynks-preprod", "salary"), true);
});
test("2: chips follow from the ask on Vidysea, in all three languages, and none for other asks", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    assert.ok((siteFollowUps("What is Vidysea?", "vidysea-dev", lang) ?? []).length > 0, lang);
    assert.ok((siteFollowUps("how do I shortlist a university here?", "vidysea-dev", lang) ?? []).length > 0, lang);
    assert.ok((siteFollowUps("is it free?", "vidysea-dev", lang) ?? []).length > 0, lang);
  }
  assert.match(siteFollowUps("What is Vidysea?", "vidysea-dev", "en")!.map((c) => c.label).join(), /Find universities/);
  assert.match(siteFollowUps("show my shortlist", "vidysea-dev", "en")!.map((c) => c.label).join(), /University Finder/);
  assert.equal(siteFollowUps("Which German universities are cheapest?", "vidysea-dev", "en"), undefined);
  assert.equal(siteFollowUps("What is Vidysea?", "pathlynks-preprod", "en"), undefined);
});
test("2: what-is-Vidysea turn has chips that are not the stock Costs/Scholarships/Documents", async () => {
  const r = await guest("What is Vidysea?", "vidysea-dev");
  assert.doesNotMatch(r.ui, /Scholarships/);
});
test("6: Hinglish and Hindi chip labels are natural phrases", () => {
  const labels = (["compare", "fund", "apply", "career", "find", "results", "matches", "quest", "why", "careerAbroad", "about", "free", "shortlist"] as const)
    .flatMap((g) => (["hi-Latn", "hi"] as const).flatMap((l) => questionChips(g, l).map((c) => c.label)));
  assert.ok(!labels.includes("Stream chunna") && !labels.includes("स्ट्रीम चुनना") && !labels.includes("Fees compare") && !labels.includes("Poore hue assessments"));
  assert.ok(questionChips("career", "hi-Latn").some((c) => c.label === "Stream kaise chunein?"));
});
test("5: a first decided question never stands bare: one plain sentence comes first", async () => {
  const text = "I want to do a masters but I don't know where";
  const decided = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "ask_why", searchText: null, countries: [], question: "What do you want this degree to lead to?", options: ["Higher studies or research", "High-paying corporate jobs"], picks: [], about: "none" };
  const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "x" });
  const judge = new MockProvider({ responses: { "guest-privacy-judge": echo as never } });
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => decided) as never } }) };
  const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, understand };
  const out = await runStudentTurn(d as never, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
  const said = out.response.message ?? "";
  assert.match(said, /depends on what you want/, said);
  assert.match(said, /What do you want this degree to lead to\?$/, said);
});
