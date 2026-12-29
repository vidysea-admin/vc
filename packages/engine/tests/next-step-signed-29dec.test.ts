/**
 * 29 Dec (w6-next): "What should I do next?" on the live sites has no database port. The student's records arrive only as signed facts
 * (partners.ts), so every turn here is built that way: input.memory.facts, no deps.vidysea, no PathLynks port.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { UNDERSTAND_MODE_ENV, runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: "vidysea" | "pathlynks" };
function fake(answer: () => unknown): LlmProvider {
  return { kind: "mock", model: "fake", generate: (async () => answer()) as LlmProvider["generate"] } as LlmProvider;
}
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "next_step", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
function deps(over: Partial<StudentGraphDeps> = {}): StudentGraphDeps {
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, pathlynksTimeoutMs: 120,
    detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }), ...over,
  } as never;
}
const ask = (tenantId: string, text: string, facts: Fact[], lang: DecideOutput["lang"] = "en", extra: Record<string, unknown> = {}) =>
  runStudentTurn(deps({ understand: { provider: fake(() => decided({ lang })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId }, threadId: "t-1", turnId: "u-1", text,
    memory: { revision: "r", facts, messages: [] }, ...extra,
  } as never);
const V = (key: string, value: string): Fact => ({ key, value, source: "vidysea" });
const P = (key: string, value: string): Fact => ({ key, value, source: "pathlynks" });
const TEXTS = [["What should I do next?", "en"], ["ab kya karu?", "hinglish"], ["आगे क्या करूँ?", "hi"], ["what next", "en"]] as const;
const noValues = (m: string) => assert.doesNotMatch(m, /SECRET|\b\d{4}-\d{2}-\d{2}\b/);
const buttons = (o: { cardUi?: unknown; response?: { ui?: unknown } }) => JSON.stringify(o.cardUi ?? o.response?.ui ?? "");
const SOON = "2026-10-25"; // NOW fixture is in Oct 2026

test("Vidysea, signed facts only: an application whose deadline is near comes first, in all three languages, with one button", async () => {
  const facts = [V("shortlist", "SECRET-PROG (at: SECRET-UNI)"), V("applications", `SECRET-UNI SECRET-PROG (status: application_started, deadline: ${SOON})`),
    V("journey_plans", "SECRET-PROG (at: SECRET-UNI)")];
  for (const [text, lang] of TEXTS) {
    const out = await ask("vidysea-dev", text, facts, lang);
    const m = out.response.message ?? "";
    assert.match(m, lang === "hi" ? /आवेदन/u : lang === "hinglish" ? /application/i : /application/i, `${text}: ${m}`);
    assert.doesNotMatch(m, /general knowledge|Canada/i, text);
    assert.match(buttons(out), /applications/, `${text}: button`);
    noValues(m);
    if (lang === "hi") assert.match(m, /[\u0900-\u097f]/u);
  }
});

test("Vidysea, signed facts only: a proven empty shortlist says find programmes; an absent key says could not read, never none", async () => {
  const empty = await ask("vidysea-dev", "What should I do next?", [V("academic_level", "Bachelor")], "en", { emptyVidyseaLists: ["shortlist", "applications", "visa_applications", "journey_plans"] });
  assert.match(empty.response.message ?? "", /University Explorer/);
  const absent = await ask("vidysea-dev", "What should I do next?", [V("shortlist", "SECRET-PROG (at: SECRET-UNI)")], "en");
  const m = absent.response.message ?? "";
  assert.match(m, /could not read/i, m);
  assert.doesNotMatch(m, /University Explorer and shortlist|no applications|no visa/i);
  noValues(m);
  const nothing = await ask("vidysea-dev", "What should I do next?", [V("academic_level", "Bachelor")], "en");
  assert.doesNotMatch(nothing.response.message ?? "", /University Explorer and shortlist|general knowledge/i);
  assert.match(nothing.response.message ?? "", /can't see|could not|couldn't/i);
});

test("Vidysea, signed facts only: a started journey step and a near visa date lead; a PathLynks fact never counts", async () => {
  const facts = [V("shortlist", "A (at: B)"), V("applications", "A B (status: submitted)"), V("journey_plans", "A (at: B)"), V("visa_applications", `Canada study (status: scheduled, interview: ${SOON})`)];
  const m = (await ask("vidysea-dev", "What should I do next?", facts)).response.message ?? "";
  assert.match(m.split("\n").find((l) => /^1\./.test(l)) ?? "", /visa/i, m);
  const other = await ask("vidysea-dev", "What should I do next?", [P("shortlist", "A (at: B)")]);
  assert.match(other.response.message ?? "", /can't see|could not|couldn't/i);
});

test("PathLynks, signed facts only: the assessment still open is named with a reason and one button; the generic plan stays only with no fact", async () => {
  const facts = [P("assessment_status", "1 assessment completed, 2 started and not finished; Interest Explorer"), P("grade", "Class 10")];
  for (const [text, lang] of TEXTS) {
    const out = await ask("pathlynks-preprod", text, facts, lang);
    const m = out.response.message ?? "";
    assert.doesNotMatch(m, /one way to use the next few weeks/i, `${text}: ${m}`);
    assert.doesNotMatch(m, /which class|kaun si class|कौन सी कक्षा/i);
    assert.match(m, lang === "hi" ? /असेसमेंट/u : /assessment/i, `${text}: ${m}`);
    assert.match(buttons(out), /know-yourself/, `${text}: button`);
  }
  const bare = await ask("pathlynks-preprod", "What should I do next?", []);
  assert.match(bare.response.message ?? "", /one way to use the next few weeks/i);
});

test("PathLynks, signed facts only: matches present and none saved names the first match; saved careers lead to a compare", async () => {
  const facts = [P("assessment_status", "3 assessments completed"), P("career_matches", "Healthcare and Medicine (fit: High, careers: Doctor, Nurse); Technology (fit: Medium, careers: Engineer)")];
  const m = (await ask("pathlynks-preprod", "What should I do next?", facts)).response.message ?? "";
  assert.match(m, /Healthcare and Medicine/, m);
  assert.match(m, /My Matches|matches/i);
  const saved = (await ask("pathlynks-preprod", "What should I do next?", [...facts, P("saved_careers", "Doctor")])).response.message ?? "";
  assert.doesNotMatch(saved, /not saved|have not saved/i);
  const exact = "Here is one step to take next:\nOpen My Matches and look at your first match, Healthcare and Medicine. Save a career from it if it feels like you. Your results are ready and this shows what each match involves.";
  assert.equal(m, exact);
  assert.equal(saved, exact, "one saved career is not 'compare two'");
  // A list the site cut may hold more: no count is said.
  for (const cut of ["Doctor; more not shown", "Doctor; Pilot; Actuary; more not shown"]) assert.equal((await ask("pathlynks-preprod", "What should I do next?", [...facts, P("saved_careers", cut)])).response.message ?? "", exact, cut);
});

// ---- 29 Dec (coordinator A, B, C): the same live conditions, no port, no decided move that helps ----
const plain = (tenantId: string, text: string, facts: Fact[], lang: DecideOutput["lang"] = "en") =>
  runStudentTurn(deps({ understand: { provider: fake(() => decided({ lang, move: "none" as never, intent: "search_kb" })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r", facts, messages: [] },
  } as never);
const LEFT = [["Which assessments are still left for me?", "en"], ["kaun se assessments baaki hain?", "hinglish"], ["मेरे कौन से असेसमेंट बाकी हैं?", "hi"]] as const;
const openedPage = (o: { response?: unknown; openPage?: unknown; cardUi?: unknown }) => JSON.stringify([o.openPage ?? "", o.cardUi ?? "", o.response ?? ""]);

test("A: 'which assessments are left' names what is done and what is left from the site's own five, with no model and the Assessments page", async () => {
  const facts = [P("assessment_status", "2 assessments completed; Learning Style; Personality")];
  for (const [text, lang] of LEFT) {
    const out = await plain("pathlynks-preprod", text, facts, lang);
    const m = out.response.message ?? "";
    assert.doesNotMatch(m, /JEE|school or exam portal|don't have access/i, `${text}: ${m}`);
    const hi = lang === "hi";
    assert.match(m, hi ? /करियर इंटरेस्ट/u : /Career Interest/, `${text}: left names ${m}`);
    assert.match(m, hi ? /मल्टीपल इंटेलिजेंस/u : /Multiple Intelligence/);
    assert.match(m, hi ? /वर्क वैल्यूज़/u : /Work Values/);
    assert.doesNotMatch(m.split(/\n/).find((l) => /Career Interest|करियर इंटरेस्ट/u.test(l)) ?? "", /Learning Style|Personality|लर्निंग स्टाइल|पर्सनैलिटी/u, "done ones are not in the left line");
    assert.match(buttons(out), /know-yourself|page_assessments/, `${text}: a button to the page`);
    assert.equal(out.response.hostAction, undefined, `${text}: a live-record reply opens nothing by itself, the API and the widget refuse one that does`);
    assert.equal(out.livePortalResult, "assessment");
    if (lang === "hi") assert.match(m, /[\u0900-\u097f]/u);
  }
  // Names not signed: an honest count line, never a made-up list of what is left.
  const noNames = (await plain("pathlynks-preprod", "Which assessments are still left for me?", [P("assessment_status", "2 assessments completed")])).response.message ?? "";
  assert.match(noNames, /2/);
  assert.doesNotMatch(noNames, /left: .*Career Interest|still to do: .*Career Interest/i);
  assert.match(noNames, /Know Yourself/);
  // No fact at all.
  const none = (await plain("pathlynks-preprod", "Which assessments are still left for me?", [])).response.message ?? "";
  assert.match(none, /can't see|could not|couldn't/i);
  assert.match(none, /Know Yourself/);
  assert.doesNotMatch(none, /JEE/);
});

test("B: 'show my saved careers' opens Favourites with a fitting line, and names the saved careers when the facts hold them", async () => {
  for (const text of ["Show my saved careers", "show my saved careers please"]) {
    const bare = await plain("pathlynks-preprod", text, []);
    assert.match(openedPage(bare), /favorite|page_saved_careers/, `${text}: ${bare.response.message}`);
    assert.doesNotMatch(bare.response.message ?? "", /can't read your PathLynks results from the chat yet/);
    assert.match(bare.response.message ?? "", /Favourites/);
    const named = await plain("pathlynks-preprod", text, [P("saved_careers", "Doctor; Pilot")]);
    assert.match(named.response.message ?? "", /Doctor/);
    assert.match(named.response.message ?? "", /Pilot/);
    assert.match(openedPage(named), /favorite|page_saved_careers/);
  }
});

test("C: a wish for a college shows and searches the topic only, in the line and in the link, in all three languages", async () => {
  for (const [text, lang, topic] of [["mujhe college chahiye computer science ke liye", "hinglish", /computer science/i], ["I want a college for commerce", "en", /commerce/i], ["मुझे कंप्यूटर साइंस के लिए कॉलेज चाहिए", "hi", /कंप्यूटर साइंस|Computer science/u]] as const) {
    const out = await runStudentTurn(deps({ understand: { provider: fake(() => decided({ lang, move: "open_page" as never, intent: "navigate_steps" as never })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
      mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r", facts: [], messages: [] },
    } as never);
    const all = JSON.stringify([out.response.message, out.response.ui, (out as { arrivalSearch?: unknown }).arrivalSearch]);
    assert.match(all, topic, `${text}: ${all}`);
    assert.doesNotMatch(all, /chahiye|want a college|चाहिए|mujhe/i, `${text}: the frame words stay out: ${all}`);
  }
});

// ---- 29 Dec review repairs (items 1 to 8) ----
import { pathlynksNextStep, assessmentsLeftText } from "../src/student/lang.js";
import { isLeftAssessmentsAsk } from "../src/student/classify.js";
import { topicOnly } from "../src/student/graph.js";

test("R1: one saved career is never 'compare two'; two or more is", () => {
  const one = pathlynksNextStep({ done: 3, firstMatch: "Healthcare", saved: 1 }, "en")!.message;
  assert.doesNotMatch(one, /compare two/i);
  assert.match(one, /Healthcare/);
  const none = pathlynksNextStep({ done: 3, saved: 1 }, "en")!.message;
  assert.doesNotMatch(none, /compare two/i);
  assert.match(none, /saved career/i);
  assert.match(pathlynksNextStep({ done: 3, firstMatch: "Healthcare", saved: 2 }, "en")!.message, /compare two/i);
});

test("R2: 'which assessments are left' is a tight shape, never an ordinary sentence with the word left", () => {
  for (const t of ["I left school, which assessment suits me", "I left the assessment", "I left my assessment halfway", "I did the assessment and left a review", "What is left in the personality assessment?",
    "I am left with 2 questions in assessment", "left side of the assessment page", "बाकी सब ठीक है असेसमेंट अच्छा था", "my assessment result not yet shown", "assessment not completed error",
    "When will the pending assessment result come", "IELTS assessment pending, what to do", "maine assessment chhod diya"]) assert.equal(isLeftAssessmentsAsk(t), false, t);
  for (const t of ["Which assessments are still left for me?", "which assessments are pending", "assessments left?", "kaun se assessments baaki hain?", "konsa assessment baki hai",
    "मेरे कौन से असेसमेंट बाकी हैं?", "maine kaun se assessment nahi diye"]) assert.equal(isLeftAssessmentsAsk(t), true, t);
});

test("R3: saved careers open only for a show, open or where ask; a friend's list never answers with the student's own", async () => {
  const facts = [P("saved_careers", "Doctor; Pilot")];
  for (const t of ["remove a saved career", "delete saved career", "how do saved careers work", "how many careers can I save", "what is a saved career"]) {
    const out = await plain("pathlynks-preprod", t, facts);
    assert.equal((out as { openPage?: unknown }).openPage, undefined, `${t}: must not open the page`);
    assert.doesNotMatch(out.response.message ?? "", /Your saved careers are in Favourites/, t);
  }
  for (const t of ["mere dost ke saved careers", "show saved careers of my sister", "show my friend's saved careers"]) {
    const out = await plain("pathlynks-preprod", t, facts, "hinglish");
    assert.doesNotMatch(JSON.stringify([out.response.message, (out as { openPage?: unknown }).openPage ?? ""]), /Doctor|Pilot|Your saved careers are in Favourites/, `${t}: ${out.response.message}`);
  }
  assert.match(openedPage(await plain("pathlynks-preprod", "where are my saved careers", [])), /favorite/);
});

test("R4: topicOnly keeps a college name whole and leaves no stray join or filler word", () => {
  assert.equal(topicOnly("I want College of Engineering Pune"), "College of Engineering Pune");
  assert.equal(topicOnly("I want a Commerce College Jaipur"), "Commerce College Jaipur");
  assert.equal(topicOnly("I want a college for commerce"), "commerce");
  assert.equal(topicOnly("mujhe college chahiye computer science ke liye"), "computer science");
  assert.equal(topicOnly("mujhe computer science mein college chahiye"), "computer science");
  assert.equal(topicOnly("mujhe jo college chahiye commerce ke liye"), "commerce");
});

test("R5: short forms of 'what next' reach the signed step; a topic or a trouble does not", async () => {
  const facts = [V("shortlist", "SECRET-PROG (at: SECRET-UNI)"), V("applications", `SECRET-UNI SECRET-PROG (status: application_started, deadline: ${SOON})`), V("journey_plans", "SECRET-PROG (at: SECRET-UNI)")];
  for (const t of ["ok so what next", "next step kya hai", "mera agla kadam kya hai", "अगला कदम क्या है", "aage kya karein", "what now", "now what", "where do I start"]) {
    const m = (await plain("vidysea-dev", t, facts)).response.message ?? "";
    assert.match(m, /application|आवेदन/i, `${t}: ${m}`);
  }
  for (const t of ["what next year fees", "ab kya karu visa reject ho gaya"]) {
    const m = (await plain("vidysea-dev", t, facts)).response.message ?? "";
    assert.doesNotMatch(m, /Here is what I would do next|Aage ka kadam|आगे का कदम/, `${t}: ${m}`);
  }
});

test("R6: a status the site has not finished ('ready_to_submit') with a near deadline is a step; the site's final statuses are not", async () => {
  const mk = (status: string) => [V("shortlist", "A (at: B)"), V("applications", `B A (status: ${status}, deadline: ${SOON})`), V("journey_plans", "A (at: B)"), V("visa_applications", "x (status: approved)")];
  const first = (m: string) => m.split("\n").find((l) => /^1\./.test(l)) ?? "";
  assert.match(first((await ask("vidysea-dev", "What should I do next?", mk("ready_to_submit"))).response.message ?? ""), /application/i);
  for (const done of ["submitted", "offer_received", "enrolled"]) assert.doesNotMatch(first((await ask("vidysea-dev", "What should I do next?", mk(done))).response.message ?? ""), /application/i, done);
});

test("R7 and R8: a bare grade number is a class; Hindi and Hinglish keep a neutral voice and the singular", () => {
  assert.match(pathlynksNextStep({ done: 3, firstMatch: "Healthcare", grade: "10" }, "en")!.message, /Class 10/);
  assert.match(pathlynksNextStep({ done: 3, firstMatch: "Healthcare", grade: "10" }, "hi-Latn")!.message, /Class 10 mein/);
  assert.match(pathlynksNextStep({ done: 3, firstMatch: "Healthcare", grade: "10" }, "hi")!.message, /कक्षा 10 में/u);
  for (const lang of ["hi-Latn", "hi"] as const) {
    const texts = [pathlynksNextStep({ started: 1, done: 1 }, lang)!.message, pathlynksNextStep({ started: 2, done: 1 }, lang)!.message, pathlynksNextStep({ done: 3, firstMatch: "X", saved: 2 }, lang)!.message,
      assessmentsLeftText({ done: 2, titles: [] }, lang), assessmentsLeftText({ titles: [] }, lang)].join("\n");
    assert.doesNotMatch(texts, /sujhaunga|सुझाऊँगा|bata nahi sakta|बता नहीं सकता/i, lang);
  }
  assert.match(pathlynksNextStep({ started: 1, done: 1 }, "hi-Latn")!.message, /Aapka 1 assessment shuru hua hai, poora nahi hua/);
  assert.match(pathlynksNextStep({ started: 1, done: 1 }, "hi")!.message, /आपका 1 असेसमेंट शुरू हुआ है, पूरा नहीं हुआ/u);
});

import { isNextStepAsk } from "../src/student/classify.js";
import { savedCareersShowAsk } from "../src/student/graph.js";

test("recheck: polite endings, short asks and 'near me' are read; a statement or a compare opens no page; a cut saved list is never counted", async () => {
  for (const t of ["next step", "Next step?", "what next please", "what next sir", "what next sir ji", "what should I do next please"]) assert.equal(isNextStepAsk(t, true), true, t);
  for (const t of ["next steps for my visa", "next step mein fees kitni hai", "please", "sir"]) assert.equal(isNextStepAsk(t, true), false, t);
  for (const t of ["pending assessments", "which assessments do I still need to take?", "which assessments have I not taken", "असेसमेंट कौन से बाकी हैं"]) assert.equal(isLeftAssessmentsAsk(t), true, t);
  for (const t of ["my pending assessments are too long", "which assessments do I still need to take for IELTS"]) assert.equal(isLeftAssessmentsAsk(t), false, t);
  for (const t of ["my saved careers", "saved careers list", "show my saved careers", "मेरे सेव किए हुए करियर"]) assert.equal(savedCareersShowAsk(t, "s1"), true, t);
  for (const t of ["I saved careers", "compare my saved careers", "rank saved careers", "save career"]) assert.equal(savedCareersShowAsk(t, "s1"), false, t);
  assert.equal(topicOnly("I want an engineering college near me"), "engineering");
  assert.equal(topicOnly("mujhe Delhi mein medical college chahiye"), "Delhi medical");
  assert.equal(topicOnly("mujhe commerce college chahiye jo sasta ho"), "commerce sasta");
});

// ---- 29 Dec (live check of 5631e2cf) ----
const RECEIPT = "Your portal records are checked live. Ask again to see them.";
test("the next-step ask gets the student's own step again when it is asked twice, in another language too", async () => {
  const facts = [P("assessment_status", "2 assessments completed"), P("grade", "10")];
  const first = await ask("pathlynks-preprod", "What should I do next?", facts);
  for (const [text, lang] of [["What should I do next?", "en"], ["आगे क्या करूँ?", "hi"], ["ab kya karu?", "hinglish"]] as const) {
    const memory = { revision: "r", facts, messages: [{ role: "user", text: "What should I do next?" }, { role: "assistant", text: RECEIPT }] };
    const out = await ask("pathlynks-preprod", text, facts, lang, { memory });
    assert.equal(out.livePortalResult, "activity", `${text}: ${out.response.message}`);
    assert.doesNotMatch(out.response.message ?? "", /general knowledge/i);
    if (text === "What should I do next?") assert.equal(out.response.message, first.response.message);
  }
  // A talk about something else, and a shortlist read, are still what the next step goes on from.
  for (const [q, a] of [["Tell me about robotics", "Robotics joins machines and code."], ["Show my shortlist", RECEIPT]] as const) {
    const memory = { revision: "r", facts, messages: [{ role: "user", text: q }, { role: "assistant", text: a }] };
    assert.notEqual((await ask("pathlynks-preprod", "What should I do next?", facts, "en", { memory })).response.message, first.response.message, q);
  }
});
