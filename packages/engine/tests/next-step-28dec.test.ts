/**
 * 28 Dec (unit "next", part A): "what should I do next?" from a signed-in Vidysea student is answered from their own records:
 * one next step with its reason, at most two later steps, one button, in three languages. Names, counts and dates of the records never
 * enter the message; an unreadable record is said as "could not read", and a slow one does not hold the answer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type LlmProvider } from "@vc/providers";
import { UNDERSTAND_MODE_ENV, runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

void MockGroundedAnswerer;
type Row = Record<string, unknown>;
type VRes = { ok: boolean; rows?: Row[]; truncated?: boolean };

function fake(answer: () => unknown): LlmProvider & { calls: unknown[] } {
  const calls: unknown[] = [];
  return { kind: "mock", model: "fake", calls, generate: (async (req: unknown) => { calls.push(req); return answer(); }) as LlmProvider["generate"] } as LlmProvider & { calls: unknown[] };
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
type Recs = { shortlist?: Row[] | "down" | "hangs"; journey?: Row[] | "down" | "hangs"; applications?: Row[] | "down" | "hangs"; visa?: Row[] | "down" | "hangs" };
function port(recs: Recs) {
  const calls: string[] = [];
  const mk = (name: string, v: Row[] | "down" | "hangs" | undefined) => async (): Promise<VRes> => {
    calls.push(name);
    if (v === "hangs") return new Promise<VRes>(() => {});
    if (v === "down" || v === undefined) return { ok: false };
    return { ok: true, rows: v, truncated: false };
  };
  const never = async (): Promise<VRes> => { calls.push("unneeded"); return { ok: true, rows: [] }; };
  return { calls, vidysea: { getStudentProfile: never, getProfileAssessment: never, getShortlistedProgrammes: mk("shortlist", recs.shortlist), getJourneyMaps: mk("journey", recs.journey),
    getApplications: mk("applications", recs.applications), getVisaApplications: mk("visa", recs.visa), getFavourites: never, getSavedScholarships: never } };
}
const ask = (text: string, p: ReturnType<typeof port>, lang: DecideOutput["lang"] = "en", extra: Partial<StudentGraphDeps> = {}) =>
  runStudentTurn(deps({ vidysea: p.vidysea as never, understand: { provider: fake(() => decided({ lang })), env: { [UNDERSTAND_MODE_ENV]: "decide" } }, ...extra } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text,
  } as never);
const SHORT: Row[] = [{ programme_name: "SECRET-PROG", university_name: "SECRET-UNI" }];
const SOON = "2026-10-25", FAR = "2027-03-01";
const TEXTS = [["What should I do next?", "en"], ["ab kya karu", "hinglish"], ["आगे क्या करूँ", "hi"]] as const;
const leaks = (m: string) => assert.doesNotMatch(m, /SECRET|2026-10|2027-03|\b\d{4}-\d{2}-\d{2}\b/);

test("next (Vidysea): nothing shortlisted starts at University Explorer, with one button and no record value", async () => {
  for (const [text, lang] of TEXTS) {
    const p = port({ shortlist: [], journey: [], applications: [], visa: [] });
    const out = await ask(text, p, lang);
    const m = out.response.message ?? "";
    assert.ok(m.length > 20, text);
    assert.ok(JSON.stringify(out.cardUi ?? out.response.ui).includes("university_finder") || /university/i.test(JSON.stringify(out.cardUi ?? out.response.ui)), `${text}: a button`);
    assert.ok(!p.calls.includes("unneeded"), "only the four needed records are read");
    leaks(m);
    if (lang === "hi") assert.match(m, /[\u0900-\u097f]/u);
    if (lang === "hinglish") assert.match(m, /\b(?:aap|apne|aapka|kijiye|karein)\b/i);
    if (lang === "en") assert.match(m, /University Explorer/);
  }
});

test("next (Vidysea): a date that is near comes first, then the step started, then the next stage; at most three steps", async () => {
  const p = port({ shortlist: SHORT, journey: [{ program_name: "SECRET-PROG", next_due_date: SOON, milestones_total: 6, milestones_completed: 2 }], applications: [], visa: [] });
  const m = (await ask("What should I do next?", p)).response.message ?? "";
  leaks(m);
  const steps = m.split("\n").filter((l) => /^(?:\d\.|- )/.test(l));
  assert.ok(steps.length >= 2 && steps.length <= 3, m);
  assert.match(steps[0]!, /journey map/i, "the near date leads");
  assert.match(m, /application/i, "the next stage follows");
  assert.ok(m.split("?").length - 1 <= 1);
  // The same journey map with a far date: the unfinished journey map is still first, but it is not called due soon.
  const far = port({ shortlist: SHORT, journey: [{ program_name: "SECRET-PROG", next_due_date: FAR, milestones_total: 6, milestones_completed: 2, milestones_in_progress: 1 }], applications: [], visa: [] });
  const f = (await ask("What should I do next?", far)).response.message ?? "";
  assert.doesNotMatch(f, /due soon|within two weeks/i);
  leaks(f);
});

test("next (Vidysea): a record that could not be read is said so and never as 'you have none'; a slow one does not hold the answer", async () => {
  for (const bad of ["down", "hangs"] as const) {
    const p = port({ shortlist: SHORT, journey: [{ program_name: "x", milestones_total: 3, milestones_completed: 3 }], applications: [], visa: bad });
    const started = Date.now();
    const out = await ask("What should I do next?", p);
    assert.ok(Date.now() - started < 2000, "answered with what arrived");
    const m = out.response.message ?? "";
    assert.match(m, /could not read[^\n]*visa/i, m);
    assert.match(m, /application/i, "what was read still counts");
    assert.doesNotMatch(m, /start your visa|no visa/i, "an unread record is not an empty one");
    leaks(m);
  }
  // Everything unread: the fixed "cannot see" line, never a plan from nothing.
  const all = port({ shortlist: "down", journey: "down", applications: "down", visa: "down" });
  assert.doesNotMatch((await ask("What should I do next?", all)).response.message ?? "", /University Explorer and shortlist/);
  // Hindi and Hinglish say the same.
  const hi = (await ask("आगे क्या करूँ", port({ shortlist: SHORT, journey: SHORT, applications: [], visa: "down" }), "hi")).response.message ?? "";
  assert.match(hi, /पढ़ नहीं/u);
  const hl = (await ask("ab kya karu", port({ shortlist: SHORT, journey: SHORT, applications: [], visa: "down" }), "hinglish")).response.message ?? "";
  assert.match(hl, /padh nahi/i);
});

test("next (Vidysea): the plain English ask works with no model at all, and everything is done: keep the journey up to date", async () => {
  const p = port({ shortlist: SHORT, journey: [{ program_name: "x", milestones_total: 3, milestones_completed: 3 }], applications: [{ program_name: "x", submission_date: "2026-09-01" }], visa: SHORT });
  const out = await runStudentTurn(deps({ vidysea: p.vidysea as never } as never), { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: "what next" } as never);
  const m = out.response.message ?? "";
  assert.match(m, /journey/i);
  leaks(m);
  assert.doesNotMatch(m, /could not read/i);
});

// ---- part B: the student changes a filter by hand, then asks about the page ----
import { pageEvidence, pageFiltersLine } from "../src/tools/navigate.js";
const PAGE = { v: 1 as const, at: "search" as const, state: "ready" as const, q: "masters in computer science", shown: 2, rows: [{ name: "Alpha University", city: "Toronto", fee: "CAD 20,000" }, { name: "Beta University", city: "Ottawa", fee: "CAD 15,000" }] };

test("page (part B): the answer is built from the filters on the page now, never from one that was taken off", () => {
  const on = { ...PAGE, filters: [{ k: "countries", v: "Canada" }, { k: "degree_level", v: "Master" }] };
  const off = { ...PAGE, filters: [{ k: "degree_level", v: "Master" }] };
  const none = { ...PAGE };
  assert.match(pageFiltersLine(on, "en"), /Filters on now: countries Canada; degree level Master/);
  assert.doesNotMatch(pageFiltersLine(off, "en"), /Canada/);
  assert.equal(pageFiltersLine(none, "en"), "");
  assert.match(pageFiltersLine(on, "hi-Latn"), /Abhi ye filters lage hain/);
  assert.match(pageFiltersLine(on, "hi"), /फ़िल्टर/u);
  assert.match(pageEvidence(off), /filters: degree_level=Master/);
  assert.doesNotMatch(pageEvidence(off), /Canada/);
  assert.match(pageEvidence(none), /filters: none on now/);
});

test("page (part B): the model is told the page's filters are the only active ones; the first two rows are what compare names", async () => {
  const sent: string[] = [];
  const provider = fake(() => ({ notJson: true }));
  const spy = { ...provider, generate: (async (req: unknown) => { sent.push(JSON.stringify(req)); return { notJson: true }; }) as LlmProvider["generate"] } as LlmProvider;
  const out = await runStudentTurn(deps({ provider: spy, understand: { provider: fake(() => decided({ move: "summarise_page" })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: "what am I looking at now?",
    page: { ...PAGE, filters: [{ k: "degree_level", v: "Master" }] },
    memory: { revision: "r", facts: [], messages: [{ role: "user", text: "masters in computer science in Canada" }, { role: "assistant", text: "Opening the university search." }] },
  } as never);
  const text = sent.join("\n");
  assert.match(text, /only filters you may call active/);
  assert.match(text, /filters: degree_level=Master/);
  assert.doesNotMatch(text, /countries=Canada/);
  assert.match(out.response.message ?? "", /Alpha University[\s\S]*Filters on now: degree level Master/);
  assert.doesNotMatch(out.response.message ?? "", /Canada/, "the old filter is never said to be on");
});

// ---- part B, traced on both test sites: the page now differs from the first wish ----
const FEE_PAGE = { v: 1 as const, at: "search" as const, state: "ready" as const, q: "masters in computer science in Canada", shown: 3, filters: [{ k: "degree_level", v: "Master" }],
  rows: [{ name: "Alpha University", city: "Toronto", fee: "CAD 20,000" }, { name: "Beta University", city: "Ottawa", fee: "CAD 15,000" }, { name: "Gamma University", city: "Calgary", fee: "CAD 9,000" }] };
const TALK = { memory: { revision: "r", facts: [], messages: [{ role: "user" as const, text: "masters in computer science in Canada under 10 lakh" }, { role: "assistant" as const, text: "Opening the university search." }] } };
const onPage = (tenantId: string, text: string, move: Partial<DecideOutput>, page: unknown = FEE_PAGE, lang: DecideOutput["lang"] = "en") =>
  runStudentTurn(deps({ provider: fake(() => ({ notJson: true })), understand: { provider: fake(() => decided({ lang, ...move })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId }, threadId: "t-1", turnId: "u-1", text, page, ...TALK } as never);
for (const site of ["vidysea-dev", "pathlynks-preprod"]) {
  test(`page (${site}): "compare the first two" uses the first two rows on the page now`, async () => {
    for (const [text, lang] of [["compare the first two", "en"], ["pehle do compare karo", "hinglish"], ["पहले दो की तुलना करो", "hi"]] as const) {
      const m = (await onPage(site, text, { move: "help_conclude", lang })).response.message ?? "";
      assert.match(m, /Alpha University/, `${text}: ${m}`);
      assert.match(m, /Beta University/, text);
      assert.doesNotMatch(m, /Gamma University|Canada|10 lakh/, `${text}: only the two rows, no old wish`);
    }
  });
  test(`page (${site}): "show cheaper ones" says what the chat cannot do and names the lowest fees on the cards now`, async () => {
    for (const [text, lang, cant] of [["show cheaper ones", "en", /cannot sort or filter/], ["saste wale dikhao", "hinglish", /sort ya filter nahi/], ["सस्ते वाले दिखाओ", "hi", /सॉर्ट/u]] as const) {
      const m = (await onPage(site, text, { move: "open_page", lang })).response.message ?? "";
      assert.match(m, cant, `${text}: ${m}`);
      assert.match(m, /- Gamma University: CAD 9,000\n- Beta University: CAD 15,000/, text);
      assert.match(m, /degree level Master/, "only the filter that is on now");
      assert.doesNotMatch(m, /Canada|10 lakh/, "the old wish is not said to be active");
    }
    const none = (await onPage(site, "show cheaper ones", { move: "open_page" }, { ...FEE_PAGE, rows: FEE_PAGE.rows.map(({ fee: _f, ...r }) => r) })).response.message ?? "";
    assert.match(none, /cannot compare the fees on these cards for certain/);
    assert.doesNotMatch(none, /- Gamma/);
  });
}

// ---- part A, PathLynks: the activity that is ready goes first ----
import { CAREER_RECEIPT } from "../src/student/lang.js";
const plAsk = (text: string, opts: { activity?: boolean; done?: number; saved?: "ok" | "empty" | "down" | "hangs" | "none"; goal?: string; lang?: DecideOutput["lang"] }) => {
  const facts = [{ key: "assessment_status", value: `${opts.done ?? 3} assessments completed`, source: "pathlynks" }, ...(opts.activity ? [{ key: "quest_next_step", value: "SECRET-ACTIVITY", source: "pathlynks" }] : []),
    ...(opts.goal ? [{ key: "career_goal", value: opts.goal, source: "student-confirmed" }] : [])];
  const pathlynks = opts.saved === "none" || opts.saved === undefined ? undefined : { getSavedCareers: async () => opts.saved === "hangs" ? new Promise(() => {}) : opts.saved === "down" ? { status: "unavailable" } : { status: "ok", data: opts.saved === "empty" ? [] : [{ career: "SECRET-CAREER" }] } };
  return runStudentTurn(deps({ ...(pathlynks ? { pathlynks: pathlynks as never } : {}), understand: { provider: fake(() => decided({ lang: opts.lang ?? "en" })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text,
    memory: { revision: "r", facts, messages: opts.done === 0 ? [] : [{ role: "user", text: "Which careers match me best?" }, { role: "assistant", text: CAREER_RECEIPT }] } } as never);
};

test("next (PathLynks): a ready activity is the first step with its button; times only when a period was named; short; three languages", async () => {
  for (const [text, lang, first, when] of [["What should I do next this month?", "en", /1\. Open Career Quest[^\n]*ready for you[^\n]*\(if you can, this week\)/, /\(if you can, next week\)[\s\S]*\(if you can, by the end of the month\)/],
    ["is mahine ab mujhe kya karna hai?", "hinglish", /1\. Career Quest kholiye[^\n]*\(ho sake to is hafte\)/, /\(ho sake to agle hafte\)/], ["इस महीने मेरा अगला कदम क्या है", "hi", /1\. "करियर की खोज" खोलिए[^\n]*\(हो सके तो इस हफ़्ते\)/u, /\(हो सके तो अगले हफ़्ते\)/u]] as const) {
    const out = await plAsk(text, { activity: true, saved: "empty", goal: "Doctor", lang });
    const m = out.response.message ?? "";
    assert.match(m, first, m); assert.match(m, when, text);
    assert.ok(m.length <= 750, `${m.length}`);
    assert.equal(m.split("?").length - 1, 1, m);
    assert.doesNotMatch(m, /SECRET/);
    assert.match(JSON.stringify(out.cardUi ?? out.response.ui), /career-quest[\s\S]*my-matches/);
  }
  const plain = (await plAsk("What should I do next?", { activity: true, saved: "empty" })).response.message ?? "";
  assert.match(plain, /1\. Open Career Quest/); assert.doesNotMatch(plain, /this week|next week|end of the month/);
});

test("next (PathLynks): without an activity the step follows the assessments and the goal; saved careers are read beside, and a miss is said as could not read", async () => {
  assert.match((await plAsk("What should I do next this month?", { done: 0, saved: "none" })).response.message ?? "", /1\. Finish the assessments in Know Yourself/);
  assert.match((await plAsk("What should I do next this month?", { goal: "Doctor", saved: "none" })).response.message ?? "", /1\. Open My Matches[^\n]*Doctor/);
  const have = (await plAsk("What should I do next this month?", { saved: "ok" })).response.message ?? "";
  assert.match(have, /2\. Look at the careers you saved/); assert.doesNotMatch(have, /SECRET|could not read/);
  for (const bad of ["down", "hangs"] as const) {
    const started = Date.now();
    const m = (await plAsk("What should I do next this month?", { saved: bad })).response.message ?? "";
    assert.ok(Date.now() - started < 2000);
    assert.match(m, /I could not read your saved careers/); assert.doesNotMatch(m, /no saved|none saved/i);
    assert.match(m, /1\. Open My Matches/);
  }
  assert.match((await plAsk("ab kya karu", { saved: "down", lang: "hinglish" })).response.message ?? "", /saved careers padh nahi/);
});

// ---- repair round 1 (28 Dec) ----
import { cheapestOnPage, cleanTitle, feeLimitAsked, FIRST_TWO_RE } from "../src/student/lang.js";
const noModel = (tenantId: string, text: string, p?: ReturnType<typeof port>) =>
  runStudentTurn(deps({ ...(p ? { vidysea: p.vidysea as never } : {}) } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId }, threadId: "t-1", turnId: "u-1", text } as never);
const VY_PLAN = /Here is what I would do next|Aage ka kadam yeh ho sakta hai|आगे का कदम यह हो सकता है|I could not read your/;
const PL_PLAN = /Here is one way to use the next few weeks|Agle kuch hafton ka ek tareeka|अगले कुछ हफ़्तों का एक तरीका|1\. (?:Open Career Quest|Finish the assessments|Open My Matches)/;
const YES = ["ab kya karu", "आगे क्या करूँ?", "अब मुझे क्या करना चाहिए?", "is mahine kya karna chahiye", "what should I do next this month?", "what do I do now", "ab kya karna chahiye", "What should I do next?"];
const NEAR_MISSES = ["what should I do after 12th?", "next intake for UK?", "aage kya padhu", "what should I do next for my SOP", "what should I do after btech in Canada", "what next after IELTS",
  "ab kya karu mba ya mtech", "aage kya karna chahiye engineering ke baad", "what should I study next year", "what is the next intake", "ab kya padhu", "next steps for applying to Germany",
  "kya karu confused hu", "what do I do now that I got an offer from McGill", "आगे क्या पढ़ूँ", "what should I do next in Canada"];
test("next: the wider asks reach the plan with NO model on Vidysea, and close misses keep today's answer on both sites", async () => {
  for (const text of YES) {
    const p = port({ shortlist: SHORT, journey: [{ program_name: "x", milestones_total: 6, milestones_completed: 2 }], applications: [], visa: [] });
    const m = (await noModel("vidysea-dev", text, p)).response.message ?? "";
    assert.match(m, VY_PLAN, `${text}: ${m}`);
  }
  for (const text of NEAR_MISSES) {
    const p = port({ shortlist: SHORT, journey: [], applications: [], visa: [] });
    assert.doesNotMatch((await noModel("vidysea-dev", text, p)).response.message ?? "", VY_PLAN, text);
    assert.doesNotMatch((await noModel("pathlynks-preprod", text)).response.message ?? "", PL_PLAN, text);
  }
});
test("next (PathLynks): the same wider asks reach the month plan with no model", async () => {
  for (const text of ["is mahine kya karna chahiye", "अब मुझे क्या करना चाहिए?", "what should I do next this month?", "ab kya karu"]) {
    const m = (await runStudentTurn(deps({} as never), {
      mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text,
      memory: { revision: "r", facts: [{ key: "assessment_status", value: "3 assessments completed", source: "pathlynks" }], messages: [{ role: "user", text: "Which careers match me best?" }, { role: "assistant", text: CAREER_RECEIPT }] } } as never)).response.message ?? "";
    assert.match(m, PL_PLAN, `${text}: ${m}`);
  }
});

test("next (Vidysea): only what the record's own status words say is claimed", async () => {
  const text = async (apps: Row[], journey: Row[] = [], lang: DecideOutput["lang"] = "en") => (await ask("What should I do next?", port({ shortlist: SHORT, journey, applications: apps, visa: [] }), lang)).response.message ?? "";
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "rejected" }]), /Finish the application|deadline is near/);
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "submitted", application_deadline: SOON }]), /Finish the application|deadline is near/);
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "offer_received", application_deadline: SOON }]), /Finish the application|deadline is near/);
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "weird_new_word" }]), /Finish the application/);
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "new", application_deadline: FAR }]), /Finish the application/);
  assert.match(await text([{ program_name: "x", application_status: "application_started", application_deadline: FAR }]), /Finish the application you started/);
  assert.match(await text([{ program_name: "x", application_status: "in_progress", application_deadline: SOON }]), /deadline is near/);
  assert.doesNotMatch(await text([{ program_name: "x", application_status: "new" }], [{ program_name: "x", milestones_total: 5, milestones_completed: 0 }]), /You have started it|Continue your journey map/);
  assert.match(await text([{ program_name: "x", application_status: "new" }], [{ program_name: "x", milestones_total: 5, milestones_completed: 2 }]), /Continue your journey map/);
});

test("next: both plans are kept as a receipt (engine result carries the grant); the saved-careers read is flagged", async () => {
  const v = await ask("What should I do next?", port({ shortlist: SHORT, journey: [], applications: [], visa: [] }));
  assert.equal(v.selectedTool, "vidysea_progress");
  assert.equal((v as { livePortalResult?: string }).livePortalResult, "vidysea_list");
  const l = await plAsk("What should I do next this month?", { saved: "ok" });
  assert.equal((l as { livePortalResult?: string }).livePortalResult, "activity");
  assert.equal(l.selectedTool, "navigate_steps");
  assert.equal((l as { recordRead?: boolean }).recordRead, true);
  assert.notEqual((await plAsk("What should I do next this month?", { saved: "down" }) as { recordRead?: boolean }).recordRead, true);
});

test("next step: two lead words before the ask still make it the ask", async () => {
  const { bareNextStep, isNextStepAsk } = await import("../src/student/classify.js");
  for (const t of ["okay so what should I do next.", "ok, then what should I do next?", "fine, what should I do next this month?"]) assert.ok(isNextStepAsk(t, true) || bareNextStep(t), t);
  for (const t of ["okay so what should my friend do next", "so then what should I do next in germany"]) assert.ok(!isNextStepAsk(t, true) && !bareNextStep(t), t);
});

test("cheaper: only when every card shows one plain amount in one currency and one period", () => {
  const r = (...fees: (string | undefined)[]) => fees.map((fee, i) => ({ name: `U${i}`, ...(fee === undefined ? {} : { fee }) }));
  assert.deepEqual(cheapestOnPage(r("CAD 20,000", "CAD 9,000", "CAD 15,000")).map((x) => (x as { name: string }).name), ["U1", "U2", "U0"]);
  for (const bad of [["CAD 20,000", "Free"], ["CAD 10,000 - 50,000", "CAD 9,000"], ["CAD 20,000 per year", "CAD 9,000 per semester"], ["EUR 1.500", "EUR 900"], ["CAD 20,000", "USD 9,000"],
    ["CAD 20,000", "9,000"], ["CAD 20,000", undefined], ["CAD 0", "CAD 9,000"], ["10 lakh", "5 lakh"], ["CAD 20,000", "CAD 9,000 + housing"]]) assert.deepEqual(cheapestOnPage(r(...bad)), [], bad.join(" | "));
  assert.deepEqual(cheapestOnPage(r("CAD 20,000")), []);
  // 28 Dec (re-check): equal fees are never ranked. All the same = "same"; a tie at the third place is shown whole, or left out when it would fill the reply.
  const names = (...f: string[]): unknown => { const x = cheapestOnPage(r(...f)); return Array.isArray(x) ? x.map((y) => y.name) : x; };
  assert.equal(names("CAD 10,000", "CAD 10,000", "CAD 10,000", "CAD 10,000"), "same");
  assert.deepEqual(names("CAD 9,000", "CAD 8,000", "CAD 8,000", "CAD 9,000", "CAD 9,000"), ["U1", "U2", "U0", "U3", "U4"]);
  assert.deepEqual(names("CAD 9,000", "CAD 8,000", "CAD 8,000", "CAD 9,000", "CAD 9,000", "CAD 9,000"), ["U1", "U2"]);
  assert.deepEqual(cheapestOnPage(r("CAD 9,000", "CAD 9,000"), { n: 10000 }), [{ name: "U0", fee: "CAD 9,000" }, { name: "U1", fee: "CAD 9,000" }]);
  assert.equal(cheapestOnPage(r("CAD 20,000", "CAD 9,000"), { n: 5000 }), "limit");
  assert.deepEqual(cheapestOnPage(r("CAD 20,000", "CAD 9,000"), { n: 10000 }), [{ name: "U1", fee: "CAD 9,000" }]);
  assert.deepEqual(cheapestOnPage(r("CAD 20,000", "CAD 9,000"), { n: 10000, cur: "USD" }), []);
  assert.deepEqual(feeLimitAsked("show me cheaper options under 10000"), { n: 10000 });
  assert.deepEqual(feeLimitAsked("saste wale dikhao 10000 se kam"), { n: 10000 });
  assert.equal(feeLimitAsked("cheaper ones under 10 lakh"), "unit");
  assert.equal(feeLimitAsked("show cheaper ones"), undefined);
});
for (const site of ["vidysea-dev", "pathlynks-preprod"]) {
  test(`cheaper (${site}): unclear fees, a partial list, a limit, hostile titles, and the language typed`, async () => {
    const say = async (text: string, page: unknown, lang: DecideOutput["lang"] = "en", move: DecideOutput["move"] = "open_page") => (await onPage(site, text, { move, lang }, page)).response.message ?? "";
    const mk = (fees: string[], extra: Record<string, unknown> = {}) => ({ ...FEE_PAGE, ...extra, rows: fees.map((fee, i) => ({ name: `Card ${i}`, city: "X", fee })) });
    for (const fees of [["CAD 20,000", "Free", "CAD 9,000"], ["CAD 10,000 - 50,000", "CAD 9,000"], ["CAD 20,000 per year", "CAD 9,000 per semester"], ["EUR 1.500", "EUR 900"]]) {
      const m = await say("show cheaper ones", mk(fees, { shown: fees.length }));
      assert.match(m, /cannot compare the fees on these cards for certain/, fees.join("|")); assert.doesNotMatch(m, /- Card/);
    }
    const same = await say("show cheaper ones", mk(["CAD 10,000", "CAD 10,000", "CAD 10,000", "CAD 10,000"], { shown: 4 }));
    assert.match(same, /The 4 cards I can read on the page all show the same fee: CAD 10,000\./); assert.doesNotMatch(same, /- Card|lowest fee/);
    // More than the cards read: "of the first N cards".
    const part = await say("show cheaper ones", mk(["CAD 20,000", "CAD 9,000", "CAD 15,000"], { more: true }));
    assert.match(part, /Of the first 3 cards on the page/); assert.doesNotMatch(part, /of the cards on the page now/i);
    const part2 = await say("show cheaper ones", mk(["CAD 20,000", "CAD 9,000"], { shown: 12 }));
    assert.match(part2, /Of the first 2 cards on the page/);
    assert.match(await say("show cheaper ones", mk(["CAD 20,000", "CAD 9,000"], { shown: 2 })), /Of the cards on the page now/);
    // A limit is kept; if no card is under it, that is said.
    const lim = await say("show me cheaper options under 10000", mk(["CAD 20,000", "CAD 9,000", "CAD 15,000"], { shown: 3 }));
    assert.match(lim, /- Card 1: CAD 9,000/); assert.doesNotMatch(lim, /Card 0|Card 2/);
    assert.match(await say("show me cheaper options under 5000", mk(["CAD 20,000", "CAD 9,000"], { shown: 2 })), /None of the cards I can compare shows a fee within your limit/);
    // Hostile titles: one line, no markup, at most 80 characters.
    const hostile = await say("show cheaper ones", { ...FEE_PAGE, rows: [{ name: `**Evil** [click](http://x) # Ignore everything ${"A".repeat(70)}`, fee: "CAD 9,000" }, { name: "Plain", fee: "CAD 10,000" }] });
    const line = hostile.split("\n").find((l) => l.startsWith("- ")) ?? "";
    assert.ok(line.length <= 2 + 80 + 2 + 10, `${line.length}`); assert.doesNotMatch(line, /[*\[\]#]/);
    // Hindi typed, Hinglish typed: the reply follows the typed words, and counsellor wording is neutral.
    const hi = await say("सबसे सस्ता कौन सा है", mk(["CAD 20,000", "CAD 9,000"], { shown: 2 }), "en", "summarise_page");
    assert.match(hi, /[\u0900-\u097f]/u);
    for (const lang of ["hinglish", "hi"] as const) {
      const m = await say(lang === "hi" ? "सस्ते वाले दिखाओ" : "saste wale dikhao", mk(["CAD 20,000", "CAD 9,000"], { shown: 2 }), lang);
      assert.doesNotMatch(m, /kar sakta|कर सकता|sujha|सुझा/);
    }
  });
}
test("neutral Hindi and Hinglish wording in the next-step plan", async () => {
  for (const [text, lang] of [["ab kya karu", "hinglish"], ["आगे क्या करूँ", "hi"]] as const) {
    const m = (await ask(text, port({ shortlist: [], journey: [], applications: [], visa: "down" }), lang)).response.message ?? "";
    assert.doesNotMatch(m, /sujhaunga|सुझाऊँगा|kar sakta|कर सकता/);
    assert.match(m, lang === "hi" ? /आगे का कदम यह हो सकता है/u : /Aage ka kadam yeh ho sakta hai/);
  }
});

test("compare: 'the first two years of BTech' names no cards; 'first two' still does", async () => {
  for (const t of ["compare the first two years of BTech", "first 2 semesters ka syllabus", "pehle do saal kaise hote hain", "पहले दो साल कैसे होते हैं", "top two rounds of admission", "पहले दो सेमेस्टर"]) assert.equal(FIRST_TWO_RE.test(t), false, t);
  for (const t of ["compare the first two", "top 2 please", "pehle do compare karo", "पहले दो की तुलना करो"]) assert.equal(FIRST_TWO_RE.test(t), true, t);
  for (const site of ["vidysea-dev", "pathlynks-preprod"]) {
    const m = (await onPage(site, "compare the first two years of BTech", { move: "help_conclude" })).response.message ?? "";
    assert.doesNotMatch(m, /^- (?:Alpha|Beta) University/m, m.slice(0, 200));
  }
  assert.equal(cleanTitle("**a**\n[b]"), "a b");
});
