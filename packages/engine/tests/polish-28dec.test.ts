// 28 Dec (polish unit): guest answers that two graders held just under 9. Offline, no model call.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

// A guest turn offline: the model answer is the given text, the privacy judge says "general".
async function guest(text: string, answer: string, partner: "pathlynks-preprod" | "vidysea-dev" = "vidysea-dev") {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer, sources: [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
  } };
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge } };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never)).response;
}

test("28 Dec (item 9): a short becoming-ask with no choosing word is asked first", async () => {
  const { asksUnnamedInterest } = await import("../src/student/classify.js");
  for (const q of ["mai kya banu", "main kya banu?", "Mai kya banun", "मैं क्या बनूँ?", "What should I become?", "what do I become"]) assert.equal(asksUnnamedInterest(q), true, q);
  // An interest told, another person, or a place keeps the old path.
  for (const q of ["mai kya banu, mujhe drawing pasand hai", "my brother kya banu", "What can I become in Germany?", "Who is the main career counsellor?"]) assert.equal(asksUnnamedInterest(q), false, q);
});

test("28 Dec (item 7): a work rule the reply already states is not printed twice, only its source", async () => {
  const { workRuleFor, figureLine } = await import("../src/tools/catalog.js");
  const rule = workRuleFor("Ireland mein kaam kar sakte hain padhai ke saath?")!;
  assert.ok(rule);
  const said: Record<"en" | "hi-Latn", string> = {
    en: "Students with Stamp 2 can work 20 hours a week in term and 40 hours a week in June to September and from 15 December to 15 January.",
    "hi-Latn": "Stamp 2 wale term mein hafte mein 20 hours aur chhuttiyon (15 December se 15 January) mein 40 hours kaam kar sakte hain.",
  };
  for (const lang of ["en", "hi-Latn"] as const) {
    const line = figureLine(rule, lang, said[lang]);
    assert.doesNotMatch(line, /\b20\b|\b40\b/u, `${lang}: the hours are said once`);
    assert.ok(line.endsWith(rule.source.url), "the official page stays");
    assert.match(line, /9 Dec 2026/u, "the check date stays");
  }
  // A reply that does not state the hours still gets the whole official rule.
  assert.equal(figureLine(rule, "en", "You can work part time in Ireland."), rule.lines.en);
  // A reply with a different number for the same rule keeps the whole line, so the official figure is seen next to it.
  assert.equal(figureLine(rule, "en", "You can work 30 hours a week."), rule.lines.en);
});

test("28 Dec (item 5): a closed scheme is never offered as open and no 100 percent acceptance is claimed", async () => {
  const { withoutClosedOffers, CLOSED_SCHEMES } = await import("../src/student/lang.js");
  // The table is small, dated and every row has an official page.
  assert.ok(CLOSED_SCHEMES.length >= 1);
  for (const r of CLOSED_SCHEMES) assert.match(`${r.closedOn} ${r.url}`, /^20\d\d-\d\d-\d\d https:\/\/[^ ]*\.(?:ca|gov\.uk|gov\.au|gov)\//u);
  const open = "Apply through the Student Direct Stream for faster processing. Pick a programme next.";
  assert.equal(withoutClosedOffers(open), "Pick a programme next.");
  assert.equal(withoutClosedOffers("Use the SDS route with an IELTS score of 6.0 in each band."), "");
  // Said as closed it stays, and so do sentences that do not name a closed scheme.
  const closed = "Canada closed the Student Direct Stream on 8 November 2024. Apply for a normal study permit.";
  assert.equal(withoutClosedOffers(closed), closed);
  assert.equal(withoutClosedOffers("Student Direct Stream ab band ho chuka hai."), "Student Direct Stream ab band ho chuka hai.");
  assert.equal(withoutClosedOffers("Study permits need an acceptance letter."), "Study permits need an acceptance letter.");
  // A claim that every institution accepts a test is dropped, whatever the test or the country.
  assert.equal(withoutClosedOffers("100 percent of Canadian institutions accept TOEFL. Check your own programme."), "Check your own programme.");
  assert.equal(withoutClosedOffers("TOEFL is accepted by 100% of universities in the UK.\nBook early."), "Book early.");
  assert.equal(withoutClosedOffers("Over 100 percent of..."), "Over 100 percent of...");
});

test("28 Dec (item 8): a guest asking which assessments exist is told to name them, the best fit first", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  for (const q of ["Which assessments can I take on PathLynks?", "what tests are there on pathlynks", "PathLynks par kaun kaun se assessments hain?", "List the assessments on PathLynks"]) {
    const h = guidanceHint(q);
    assert.match(h, /Career Interest[^.]*Personality[^.]*Multiple Intelligence[^.]*Learning Style[^.]*Work Values/u, q);
    assert.match(h, /Career Discovery Quiz/u, q);
    assert.match(h, /home page/u, q);
  }
  // Own results, a finished list, one exam and other tools are not this ask.
  for (const q of ["Which assessments have I completed?", "Show my assessment results", "Which exam should I take for Canada?", "What is the career test for class 10?", "What can I do on PathLynks?"]) assert.doesNotMatch(guidanceHint(q), /Multiple Intelligence/u, q);
});

test("28 Dec (item 1): the shortlist steps say where the Shortlist button is", async () => {
  const r = await guest("how do I shortlist a university here?", "unused");
  assert.match(r.message!, /Shortlist button on the programme's card/u);
  assert.match(r.message!, /Shortlisted.*remove/isu);
});

test("28 Dec (item 5): a model answer that offers a closed scheme or a 100 percent claim never reaches the student", async () => {
  for (const bad of ["Apply through the Student Direct Stream for a faster study permit.", "100 percent of Canadian institutions accept TOEFL."]) {
    const r = await guest("Which exam do I need for Canada, and how do I get the permit fast?", `${bad} IELTS and TOEFL are both widely accepted.`);
    assert.match(r.message ?? "", /IELTS and TOEFL are both widely accepted/u, "the rest of the answer stays");
    assert.doesNotMatch(r.message ?? "", /Student Direct Stream|100 percent/u);
  }
});

test("28 Dec (item 4): the stream prompt says the options answer the question back, never stream names", async () => {
  const { GENERAL_GUIDANCE_PROMPT } = await import("../src/student/lang.js");
  assert.match(GENERAL_GUIDANCE_PROMPT, /options beside the question are answers to that question[^.]*school subjects[^.]*never the names of the streams/u);
});
