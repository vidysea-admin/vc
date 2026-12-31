// 30 Dec 2026 (wave 21, unit "career"): signed-in career talk on PathLynks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { type LlmProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const fake = (answer: (req: { skillName: string; input: unknown }) => unknown) => ({ kind: "mock", model: "fake", generate: (async (req: { skillName: string; input: unknown }) => answer(req)) as LlmProvider["generate"] } as LlmProvider);
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const EMPTY_PORT = { getStudentProfile: async () => ({ status: "ok", data: null }), getSavedCareers: async () => ({ status: "ok", data: [] }), getCompareList: async () => ({ status: "ok", data: [] }),
  getCategoryFits: async () => ({ status: "ok", data: [] }), getAssessmentStatus: async () => ({ status: "ok", data: { status: "none", completed: 0, inProgress: 0, totalResponses: 0 } }), getCombinedReportSummary: async () => ({ status: "unavailable" }) };
const ZERO: Fact = { key: "assessment_status", value: "0 assessments completed", source: "pathlynks" };
const told = (key: string, value: string): Fact => ({ key, value, source: "student-confirmed" });
const LIVE: Fact[] = [told("extracurricular_activity", "coding club"), told("career_goal", "pilot"), told("interest", "building drones"), told("study_plan", "computer science"), ZERO];
type Say = { text: string; facts: Fact[]; over?: Partial<DecideOutput>; messages?: { role: "user" | "assistant"; text: string }[]; lang?: "en" | "hi-Latn" | "hi"; model?: unknown };
async function say(a: Say) {
  const model = fake((r) => (r.skillName === "kb-general-guidance" ? a.model ?? { answer: "Since you enjoy building drones, aerospace would suit you well. Start with one small project this month.", inScope: true } : {}));
  const understand = { provider: fake(() => decided(a.over)), env: { [UNDERSTAND_MODE_ENV]: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand, pathlynks: EMPTY_PORT,
    detectLanguage: async () => ({ lang: a.lang ?? "en", script: a.lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text: a.text,
    memory: { revision: "r1", messages: a.messages ?? [], facts: a.facts } } as never);
  return { message: out.response.message ?? "", ui: JSON.stringify(out.response.ui ?? {}), out };
}
const CAREERS = { readers: ["pathlynks_career_fit"] } as Partial<DecideOutput>;

import { plainReplyText } from "../src/student/graph.js";
import { toldWhyMore, toldGoalWhy, toldPlanNames, toldLinePicked } from "../src/student/career-facts.js";
import { monthPlanText, noResultsAgain, noResultsLine } from "../src/student/lang.js";

const SUBJECTS: Fact = { key: "chosen_subjects", value: "Physics, Mathematics, English", source: "pathlynks" };
const listOf = async (facts: Fact[], lang?: "hi-Latn" | "hi") => {
  const first = await say({ text: lang === "hi-Latn" ? "mere liye kaunse careers sahi rahenge?" : "Which careers match me best?", facts, over: CAREERS, ...(lang ? { lang } : {}) });
  return [{ role: "user" as const, text: "Which careers match me best?" }, { role: "assistant" as const, text: first.message }];
};

// ---- 1. no stray blank lines ----
test("w21 ca-1: two or more empty lines in a row, and an empty line inside a list, never stay in a reply (en, hi-Latn, hi)", () => {
  for (const [a, b] of [["Here is what I can go on.", "Shall I suggest careers?"], ["Abhi aapki batayi baaton se yeh hai.", "Kya main careers suggest karun?"], ["अभी आपकी बताई बातों से यह है।", "क्या मैं करियर सुझाऊँ?"]] as const) {
    assert.equal(plainReplyText(`${a}\n\n\n\n${b}`), `${a}\n\n${b}`);
    assert.equal(plainReplyText(`${a}\n\n \n\t\n${b}`), `${a}\n\n${b}`);
    assert.equal(plainReplyText(`${a}\n\n- one\n\n- two\n\n- three\n\n${b}`), `${a}\n\n- one\n- two\n- three\n\n${b}`);
    assert.equal(plainReplyText(`${a}\n\n1. one\n\n2. two\n\n${b}`), `${a}\n\n1. one\n2. two\n\n${b}`);
  }
});
test("w21 ca-1 close misses: a real table, a list with a paragraph after it, one blank line and a code fence are not touched", () => {
  const table = "Compare:\n\n| Country | Fee |\n| --- | --- |\n| Germany | low |\n\nThat is all.";
  assert.equal(plainReplyText(table), table);
  const lines = "- Pilot: goal\n- Drone work: drones\n\nWhich first?";
  assert.equal(plainReplyText(lines), lines);
  const para = "Intro.\n\n1. Step one\n\nA sentence between.\n\n2. Step two";
  assert.equal(plainReplyText(para), para);
  assert.equal(plainReplyText("One.\n\nTwo."), "One.\n\nTwo.");
  const piped = "Intro\n\n\n\n\n| a b |\n| c d |\n\nSource";
  assert.equal(plainReplyText(piped), piped, "text with table rows keeps its shape");
  const fence = "Code:\n```\na\n\n\n\nb\n```";
  assert.equal(plainReplyText(fence), fence);
  assert.equal(plainReplyText("a\r\n\r\n\r\n\r\nb"), "a\r\n\r\nb");
});

// ---- 2. why does the first one fit me ----
test("w21 ca-2: the goal's why-answer uses the details told and the subjects the signed profile holds; each reason is a fact of the turn", async () => {
  const messages = await listOf([...LIVE, SUBJECTS]);
  const r = await say({ text: "Why does the first one fit me?", facts: [...LIVE, SUBJECTS], over: CAREERS, messages });
  // 31 Dec (w24 S-WN): straight answer, ONE true link (the told detail comes before the profile subject), then the first step
  assert.match(r.message, /Pilot comes first because you saved it as your goal\. You like building drones, which is hands-on work with flying machines\.\n\nBe ready for this: flying training/u, r.message);
  assert.doesNotMatch(r.message, /English|the only link|Career Interest|Physics/u, "one link only; a subject that does not fit pilot is not a reason");
  assert.doesNotMatch(r.message, /\d+\s*(?:%|marks?|out of)/iu);
});
test("w21 ca-2: two students whose facts differ get different reasons; a student with only the goal is told so and gets the Know Yourself page", async () => {
  const a = [told("career_goal", "pilot"), told("interest", "cooking"), told("study_plan", "computer science"), ZERO, SUBJECTS];
  const b = [told("career_goal", "pilot"), told("interest", "building drones"), told("extracurricular_activity", "coding club"), ZERO];
  const c = [told("career_goal", "pilot"), told("interest", "cooking"), told("extracurricular_activity", "coding club"), ZERO];
  const ask = async (facts: Fact[]) => say({ text: "Why does the first one fit me?", facts, over: CAREERS, messages: await listOf(facts) });
  const [ra, rb, rc] = [await ask(a), await ask(b), await ask(c)];
  assert.match(ra.message, /Physics is one of the subjects/u); assert.doesNotMatch(rb.message, /Physics/u);
  assert.notEqual(ra.message, rb.message);
  assert.doesNotMatch(rc.message, /cooking|Cooking/u);
  assert.match(rc.message, /Pilot comes first because you saved it as your goal\.\n\nBe ready for this: flying training/u, rc.message);
  assert.match(rc.message, /https:\/\/preprodpathlynks\.vidysea\.com\/career-quest\/know-yourself/u, "the page is offered, as a button once the widget draws it");
  assert.equal(JSON.stringify(rc.out.response.sources).includes("know-yourself"), true);
  assert.doesNotMatch(ra.message + rb.message + rc.message, /the only link|on the list for this reason/u);
});
test("w21 ca-2: only the goal is known, in Hinglish and Hindi (builder) and in English", () => {
  const goalOnly = [{ key: "career_goal", value: "pilot", source: "student-confirmed" }, { key: "interest", value: "cooking", source: "student-confirmed" }];
  assert.equal(toldWhyMore("Pilot", "en", goalOnly).onlyGoal, true);
  assert.match(toldWhyMore("Pilot", "hi-Latn", goalOnly).text, /^Abhi mujhe bas yahi ek judaav pata hai; Know Yourself mein Career Interest assessment .*\. Pilot banne ka aam raasta hai .*\(source: IGRUA\)\./u);
  const hi = toldWhyMore("पायलट", "hi", goalOnly);
  assert.equal(hi.onlyGoal, true);
  assert.match(hi.text, /^अभी मुझे बस यही एक जुड़ाव पता है;/u);
  assert.doesNotMatch(hi.text.replace(/IGRUA|PathLynks|Know Yourself|Career Interest/gu, ""), /[A-Za-z]{3,}/u, "no Latin words in Hindi but product names and the source");
  // a goal with no checked way in: the same honest sentence, nothing invented
  assert.equal(toldWhyMore("Teacher", "en", goalOnly).onlyGoal, true);
  // a subject from the profile that fits, Hindi and Hinglish
  const sub = [{ key: "chosen_subjects", value: "Physics, Mathematics", source: "pathlynks" }, ...goalOnly];
  assert.equal(toldWhyMore("Pilot", "en", sub).onlyGoal, false);
  assert.match(toldWhyMore("Pilot", "hi-Latn", sub).text, /^Physics aapki PathLynks profile ke subjects mein hai, Mathematics aapki PathLynks profile ke subjects mein hai, aur Pilot banne/u);
  assert.match(toldWhyMore("पायलट", "hi", sub).text, /^भौतिकी आपकी PathLynks प्रोफ़ाइल के विषयों में है, गणित आपकी PathLynks प्रोफ़ाइल के विषयों में है, और पायलट बनने/u);
  // a cut notice, a number or free text in the subject list is never a reason
  assert.equal(toldGoalWhy("Pilot", "en", [{ key: "chosen_subjects", value: "more not shown, Maths 91, I love maths", source: "pathlynks" }]), toldGoalWhy("Pilot", "en", []));
  // a told detail with the same word is said once
  assert.doesNotMatch(toldGoalWhy("Pilot", "en", [{ key: "subject", value: "physics" }, { key: "chosen_subjects", value: "Physics", source: "pathlynks" }]), /PathLynks profile/u);
});
test("w21 ca-2 review: a goal with no checked way in keeps its told reason and never says that the goal is the only link", async () => {
  const facts = [told("career_goal", "software engineer"), told("extracurricular_activity", "coding club"), told("interest", "building drones"), SUBJECTS, ZERO];
  const messages = await listOf(facts);
  const r = await say({ text: "Why does the first one fit me?", facts, over: CAREERS, messages });
  assert.match(r.message, /comes first because you saved it as your goal\. You take part in coding club\./u, r.message);
  assert.doesNotMatch(r.message, /only link|Career Interest/u, r.message);
  assert.equal(toldWhyMore("Teacher", "en", [], "this is the goal you saved").onlyGoal, true);
  // the other word order in Hinglish and Hindi points at the line too; "pehle mujhe samjhao" does not
  const lines = [{ name: "Pilot", reason: "r" }, { name: "Teacher", reason: "r" }];
  assert.equal(toldLinePicked("ye pehla mujhe kyun suit karta hai?", lines), 0); assert.equal(toldLinePicked("दूसरा मुझे क्यों सूट करता है?", lines), 1);
  assert.equal(toldLinePicked("pehle mujhe samjhao", lines), undefined);
  // free text beside a subject name is never said back
  for (const v of ["Physics - failed", "Mathematics grade A", "Physics topper", "Physics weak"]) assert.equal(toldGoalWhy("Pilot", "en", [{ key: "chosen_subjects", value: v, source: "pathlynks" }]), toldGoalWhy("Pilot", "en", []), v);
});
test("w21 ca-2 through the turn: Hinglish asks the why of the first line", async () => {
  const facts = [told("career_goal", "pilot"), told("interest", "cooking"), ZERO, told("extracurricular_activity", "coding club")];
  const messages = await listOf(facts, "hi-Latn");
  const r = await say({ text: "pehla wala mere liye kyun sahi hai?", facts, over: CAREERS, messages, lang: "hi-Latn" });
  assert.match(r.message, /Pilot sabse upar isliye hai kyunki aapne ise apna goal save kiya hai\./u, r.message);
  assert.match(r.message, /Dhyan rakhiye: pilot training/u, r.message);
});

// ---- 3. one career, one name in a talk ----
test("w21 ca-3: the month plan names the careers as the list showed them", async () => {
  const facts = [...LIVE, SUBJECTS];
  const m1 = await listOf(facts);
  const why = await say({ text: "Why does the first one fit me?", facts, over: CAREERS, messages: m1 });
  const m2 = [...m1, { role: "user" as const, text: "Why does the first one fit me?" }, { role: "assistant" as const, text: why.message }];
  const nx = await say({ text: "What should I do next this month?", facts, over: {}, messages: m2 });
  assert.match(nx.message, /for example Pilot, or Drone and robotics engineering\./u, nx.message);
  assert.match(nx.message, /Which would you like to open first: Pilot, Drone and robotics engineering or another one\?/u, nx.message);
  assert.doesNotMatch(nx.message, /Robotics Engineer|Drone And Robotics/u, nx.message);
});
test("w21 ca-3: Hinglish and Hindi plans, names with and without a list", () => {
  const list = (n: string) => `Yeh list hai:\n\n- Pilot: yeh aapka saved goal hai\n- ${n}: aapko drones pasand hai\n\nKaunsa?`;
  assert.deepEqual(toldPlanNames([list("Drone aur robotics engineering")]), ["Pilot", "Drone aur robotics engineering"]);
  const hl = monthPlanText("hi-Latn", "x", 0, false, ["This is still only from what you told me: x"].concat(["Yeh bhi sirf aapki batayi baaton se hai, assessment se nahi:"]), { named: ["Pilot", "Drone aur robotics engineering"] });
  assert.match(hl, /jaise Pilot, ya Drone aur robotics engineering\./u);
  const hi = monthPlanText("hi", "x", 0, false, ["यह भी सिर्फ़ आपकी बताई बातों से है, असेसमेंट से नहीं:"], { named: ["पायलट", "ड्रोन और रोबोटिक्स इंजीनियरिंग"] });
  assert.match(hi, /जैसे पायलट, या ड्रोन और रोबोटिक्स इंजीनियरिंग।/u);
  assert.match(hi, /आप पहले कौन सा खोलना चाहेंगे: पायलट, ड्रोन और रोबोटिक्स इंजीनियरिंग या कोई और\?/u);
  // no list in the talk: the table careers are named as before; a Hindi plan with Latin names names none
  assert.deepEqual(toldPlanNames(["A pilot or a robotics engineer could suit you."]).length > 0, true);
  assert.doesNotMatch(monthPlanText("hi", "x", 0, false, ["यह भी सिर्फ़ आपकी बताई बातों से है, असेसमेंट से नहीं:"], { named: ["pilot", "robotics engineer"] }), /pilot|robotics/u);
  assert.match(monthPlanText("en", "x", 0, false, ["This is still only from what you told me, not from an assessment:"], { named: ["pilot", "robotics engineer"] }), /for example Pilot and Robotics Engineer\./u);
});

// ---- 4. the second "no result" is short and moves on ----
test("w21 ca-4: the second time no result is said, it is short and names where to start", () => {
  for (const l of ["en", "hi-Latn", "hi"] as const) {
    const first = noResultsLine(l, undefined);
    const messages = [{ role: "user", text: "What do my records say?" }, { role: "assistant", text: first }];
    const again = noResultsAgain(messages, l, first + "\n\nx", "", "Show my assessment results");
    assert.ok(again.length < first.length, `${l} shorter`);
    assert.match(again, /Career Interest/u);
    assert.doesNotMatch(again, new RegExp(first.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "u"));
    // the same question once more
    assert.match(noResultsAgain(messages, l, first, "", "What do my records say?"), /Career Interest/u);
  }
  // the first time stays whole
  const full = noResultsLine("en", undefined);
  // 31 Dec (w30 review): with nothing told, the third time does not speak of "what you told me".
  for (const l of ["en", "hi-Latn", "hi"] as const) {
    const start = noResultsLine(l, undefined), second = noResultsAgain([{ role: "user", text: "a" }, { role: "assistant", text: start }], l, start, "", "b"), talk = [{ role: "user", text: "a" }, { role: "assistant", text: second }];
    assert.match(noResultsAgain(talk, l, start, "", "c", false), /Career Interest/u);
    assert.doesNotMatch(noResultsAgain(talk, l, start, "", "c", true), /Career Interest/u);
  }
  assert.equal(noResultsAgain([], "en", full, ""), full);
});
test("w21 ca-4 through the turn: the second answer about results is short, names Career Interest and does not bring the Know Yourself card twice in a row", async () => {
  const first = await say({ text: "What do my PathLynks records say about me? List my assessment results and what they mean for my career choice.", facts: LIVE, over: { readers: ["pathlynks_report", "pathlynks_career_fit"] } });
  assert.match(first.message, /^You haven't finished any PathLynks assessment yet, so there are no results to show\./u);
  const messages = [{ role: "user" as const, text: "What do my PathLynks records say about me?" }, { role: "assistant" as const, text: first.message }];
  const second = await say({ text: "Show my assessment results", facts: LIVE, over: { readers: ["pathlynks_assessment"] }, messages });
  assert.match(second.message, /^No assessment is finished yet, so there are no results to show\. To get results, start with Career Interest under Know Yourself\./u, second.message);
  assert.doesNotMatch(second.message, /Assessments appear under Know Yourself once your school/u);
  // 31 Dec (w24, fault 5): the first answer already brought the way to that page, so the next one names it in words only.
  assert.match(first.message + first.ui, /Know Yourself/u);
  assert.doesNotMatch(second.ui, /Know Yourself/u);
  assert.doesNotMatch(first.message, /\n{3,}/u);
});
