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
    en: "In Ireland students with Stamp 2 can work 20 hours a week in term and 40 hours a week in June to September and from 15 December to 15 January.",
    "hi-Latn": "Ireland mein Stamp 2 wale term mein hafte mein 20 hours aur chhuttiyon (15 December se 15 January) mein 40 hours kaam kar sakte hain.",
  };
  for (const lang of ["en", "hi-Latn"] as const) {
    const line = figureLine(rule, lang, said[lang]);
    assert.doesNotMatch(line, /\b20\b|\b40\b/u, `${lang}: the hours are said once`);
    assert.ok(!line.includes(rule.source.url), "no raw address; the page is the source button");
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
  assert.equal(withoutClosedOffers("Use the SDS route for Canada with an IELTS score of 6.0 in each band."), "");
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
  const { assessmentListHint } = await import("../src/student/classify.js"), { guidanceHint } = await import("../src/student/graph.js");
  for (const q of ["Which assessments can I take on PathLynks?", "what tests are there on pathlynks", "PathLynks par kaun kaun se assessments hain?", "List the assessments on PathLynks"]) {
    const h = assessmentListHint(q);
    assert.match(h, /Career Interest[^.]*Personality[^.]*Multiple Intelligence[^.]*Learning Style[^.]*Work Values/u, q);
    assert.match(h, /Career Discovery Quiz/u, q);
    assert.doesNotMatch(h, /free/iu, q);
    assert.doesNotMatch(guidanceHint(q), /Multiple Intelligence/u, "the call sites add it for a PathLynks guest only");
  }
  // Own results, a finished list, admission or language tests, a country, a university or a course are not this ask.
  for (const q of ["Which assessments have I completed?", "Show my assessment results", "Which exam should I take for Canada?", "What is the career test for class 10?", "What can I do on PathLynks?",
    "Which tests can I take for MBA admission?", "What tests are required for GRE or GMAT?", "Which language tests can I take for Germany?", "Which tests are available for Oxford University?", "Which assessments can I take for the B.Tech course?", "which IELTS tests are available"]) assert.equal(assessmentListHint(q), "", q);
});

test("28 Dec (item 5, review): a sentence that goes with a dropped one goes too, a true one stays, bare SDS needs its setting", async () => {
  const { withoutClosedOffers, offersClosedScheme } = await import("../src/student/lang.js");
  assert.equal(withoutClosedOffers("Many students used the Student Direct Stream before. It was fast. Pick a programme next."), "Pick a programme next.");
  assert.equal(withoutClosedOffers("Student Direct Stream was popular. This is open to Indian students. Check your programme."), "Check your programme.");
  assert.equal(withoutClosedOffers("Student Direct Stream was popular.\nYe fast tha. Programme dekhiye."), "Programme dekhiye.");
  for (const keep of ["The Student Direct Stream was abolished.", "Student Direct Stream ab khatam ho gaya.", "SDS was withdrawn by Canada.", "The Student Direct Stream does not exist now.", "Student Direct Stream was replaced by the regular permit.",
    "Student Direct Stream samapt ho gaya.", "The Student Direct Stream was shut down.", "The SDS (safety data sheet) must be kept in the lab.", "Our SDS team will call you.", "SDS stands for Standard Deviation Score."]) assert.equal(withoutClosedOffers(keep), keep, keep);
  assert.equal(withoutClosedOffers("Use SDS for your Canada study permit."), "");
  assert.equal(offersClosedScheme("Shall I explain the Student Direct Stream route?"), true);
  assert.equal(offersClosedScheme("Do you want a normal study permit?"), false);
});

test("28 Dec (item 7, review): a reply that swaps the hours, or speaks of another country, keeps the whole official line", async () => {
  const { workRuleFor, figureLine } = await import("../src/tools/catalog.js");
  const ie = workRuleFor("Can I work while studying in Ireland?")!;
  const short = (r: string) => figureLine(ie, "en", r) !== ie.lines.en;
  assert.equal(short("In Ireland with Stamp 2 you can work 20 hours a week in term and 40 hours a week in June to September and from 15 December to 15 January."), true);
  assert.equal(short("In Ireland with Stamp 2 you can work 40 hours a week in term and 20 hours a week in June to September and from 15 December to 15 January."), false, "swapped");
  assert.equal(short("In Ireland with Stamp 2 you can work 20 hours a week outside term and 40 hours in term, and 15 December to 15 January."), false, "swapped with outside term");
  assert.equal(short("Australia lets you work 20 hours a week in term, Ireland with Stamp 2 40 hours in June to September and from 15 December to 15 January."), false, "another country");
  assert.equal(short("With Stamp 2 you can work 20 hours a week in term and 40 hours in June to September and from 15 December to 15 January."), false, "no country said");
});

test("28 Dec (item 4, review): options answer a question; level chips only under a level question", async () => {
  const { guidanceNextOptions } = await import("../src/student/classify.js");
  const lvl = ["Undergraduate course", "Postgraduate course", "Not sure yet"];
  assert.deepEqual(guidanceNextOptions(undefined, "You can work 20 hours a week in term.", lvl), ["Not sure yet"], "no question at all: topics stay, level chips go");
  assert.deepEqual(guidanceNextOptions("Are you planning to work part time or full time?", "x", lvl), ["Not sure yet"], "level chips under another question");
  assert.deepEqual(guidanceNextOptions("Are you applying for an undergraduate or a postgraduate course?", "x", lvl), lvl);
  assert.deepEqual(guidanceNextOptions(undefined, "You can work 20 hours.\n\nWhich city are you thinking of?", ["Dublin", "Cork"]), ["Dublin", "Cork"], "the reply's last sentence is the question");
});
test("28 Dec (item 4): the stream prompt says the options answer the question back, never stream names", async () => {
  const { GENERAL_GUIDANCE_PROMPT } = await import("../src/student/lang.js");
  assert.match(GENERAL_GUIDANCE_PROMPT, /options beside the question are answers to that question[^.]*school subjects[^.]*never the names of the streams/u);
});
