// B4 (19 Dec live walk, T-13 / T-15 / T-24 / S-31): follow-ups lost the topic on the hosted site. Root cause: needsGuestContext did not list
// the P0-f topic-ask shape, so the context judge never ran, `cleared` was empty and resolveGuestFollowUp had nothing to carry. S-31: a named
// university (TU Munich) is a known country, so the "which country" programme question is not asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, needsGuestContext, resolveGuestFollowUp, resolveSignedInFollowUp, runStudentTurn, universityCountries, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const T13 = [{ q: "How do I apply for a masters in Germany?", a: "You apply through uni-assist or the university portal with your degree and language proof." }];
const T15 = [{ q: "Which exam do I need for Canada, IELTS or TOEFL?", a: "Canadian universities accept IELTS or TOEFL." }];
const T24 = [{ q: "What is the cost of studying in Ireland?", a: "Tuition in Ireland is about 10,000 to 25,000 euro a year." }];

test("B4: the context judge is asked for a topic follow-up (the gate that skipped it)", () => {
  assert.equal(needsGuestContext("what documents do I need for it?", T13), true);
  assert.equal(needsGuestContext("what score is enough?", T15), true);
  assert.equal(needsGuestContext("What documents do I need?", T13), true);
  // standalone and own-data asks still skip it
  assert.equal(needsGuestContext("What is the best career for me?", T13), false);
  assert.equal(needsGuestContext("documents for Canada?", T13), false);
});

test("B4: resolver carries country, level and exams on the live histories", () => {
  const a = resolveGuestFollowUp("what documents do I need for it?", T13);
  assert.ok(/Germany/u.test(a) && /masters/iu.test(a), a);
  const b = resolveGuestFollowUp("what score is enough?", T15);
  assert.ok(/Canada/u.test(b) && /ielts/iu.test(b) && /toefl/iu.test(b), b);
});

function guest(captured: string[], answerCalls: string[] = []) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      captured.push(q);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const base = new MockProvider({ responses: { "kb-general-guidance": { answer: "ok" } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { answerCalls.push(JSON.stringify(req.input)); return base.generate(req); } };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (req) => { answerCalls.push(JSON.stringify(req)); return { text: "ok", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
    siteSearchTenants: ["vidysea-dev"], siteSearch: { search: async () => ({ data: { total: 0, universities: [] } }) },
  };
  return (text: string, context: Array<{ q: string; a: string }>) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never);
}

test("B4 graph: T-13 and T-15 follow-ups reach the answer step carrying the country (and exams)", async () => {
  for (const [q, ctx, want] of [
    ["what documents do I need for it?", T13, [/Germany/u]],
    ["what score is enough?", T15, [/Canada/u, /ielts/iu]],
  ] as const) {
    const judged: string[] = [], calls: string[] = [];
    await guest(judged, calls)(q, [...ctx]);
    const carried = calls.find((x) => x.includes(q) && /about the earlier question|follow-up to/u.test(x));
    assert.ok(carried !== undefined, `${q}: judged ${JSON.stringify(judged)} calls ${calls.join(" | ").slice(0, 300)}`);
    for (const re of want) assert.match(carried, re, `${q} -> ${carried}`);
  }
});

test("B4 graph: T-24 next-step after an Ireland turn keeps Ireland", async () => {
  const threads: Array<Array<{ q: string; a: string }>> = [
    [...T24],
    [{ q: "Is Ireland good for a masters in data science?", a: "Yes, Ireland has a strong tech sector." }, { q: "What about Ireland?", a: "Ireland offers a one-year masters." }],
  ];
  for (const ctx of threads) for (const q of ["what should be my next step?", "What is the next step?", "what next?"]) {
    const judged: string[] = [], calls: string[] = [];
    await guest(judged, calls)(q, ctx);
    const carried = calls.find((x) => x.includes(q) && /about the earlier question|follow-up to/u.test(x));
    assert.ok(carried !== undefined && /Ireland/u.test(carried), `${q}: ${calls.join(" | ").slice(0, 600)}`);
  }
});

test("B4 graph: S-31 a named university (TU Munich) needs no country question", async () => {
  const out = await guest([])("Help me draft my application for a masters in computer science at TU Munich", []);
  assert.doesNotMatch(out.response.message ?? "", /Which country are you considering/u);
  assert.equal(out.countryChips, undefined);
});

test("B4 review: university acronyms are case-sensitive, full names are not", () => {
  assert.deepEqual(universityCountries("tum kaise ho, masters kahan karun"), []);
  assert.deepEqual(universityCountries("Anu wants a masters"), []);
  assert.deepEqual(universityCountries("I like Humboldt and nus and ucl"), []);
  assert.deepEqual(universityCountries("masters at TU Munich"), ["germany"]);
  assert.deepEqual(universityCountries("masters at TUM"), ["germany"]);
  assert.deepEqual(universityCountries("is stanford good"), ["usa"]);
  assert.deepEqual(universityCountries("Humboldt University Berlin"), ["germany"]);
  assert.deepEqual(universityCountries("ANU or NUS"), ["australia", "singapore"]);
});

test("B4 graph negatives: another country, an own-career ask and Hinglish 'tum' carry nothing wrong", async () => {
  let judged: string[] = [], calls: string[] = [];
  await guest(judged, calls)("what about Canada?", [...T13]);
  const canada = calls.find((x) => x.includes("what about Canada?"));
  assert.ok(canada !== undefined && /Canada/u.test(canada) && !/studying in Germany/u.test(canada), String(canada).slice(0, 400));
  judged = []; calls = [];
  await guest(judged, calls)("what is a good career for me?", [...T13]);
  const career = calls.find((x) => x.includes("good career for me"));
  assert.ok(career !== undefined && !/studying in Germany/u.test(career), String(career).slice(0, 400));
  const out = await guest([])("tum kaise ho, masters kahan karun", []);
  assert.doesNotMatch(out.response.message ?? "", /Germany/u);
});

test("B4 graph: a country the floor masked in the earlier turn and the judge kept is restored for the carry", async () => {
  // The floor reads "masters in Germany" as [CITY]; the judge keeps Germany, so the carry names it (and never the earlier words).
  const judged: string[] = [], calls: string[] = [];
  await guest(judged, calls)("what documents do I need for it?", [{ q: "How do I apply for a masters in Germany?", a: "Use uni-assist." }]);
  const carried = calls.find((x) => x.includes("what documents do I need for it?") && /about the earlier question/u.test(x));
  const question = carried === undefined ? "" : (JSON.parse(carried) as { question: string }).question;
  assert.ok(/studying in Germany/u.test(question) && !/\[CITY\]/u.test(question), question.slice(0, 400));
  assert.doesNotMatch(question, /How do I apply/u);
});

test("B4 review A: nothing is carried out of a crisis, stress or distress turn (country follow-up path)", () => {
  const bad = ["I want to end my life, masters in Germany", "so stressed and anxious about masters in Germany", "I feel hopeless about studying in Germany"];
  for (const q0 of bad) for (const q of ["what about jobs?", "and fees?", "how long is it valid for?"]) {
    assert.equal(resolveGuestFollowUp(q, [{ q: q0, a: "I am here with you." }]), q, `${q0} -> ${q}`);
    assert.equal(resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "I am here with you." }]), q, `signed ${q0} -> ${q}`);
  }
  // a clean earlier turn still carries
  assert.match(resolveGuestFollowUp("what about jobs?", [{ q: "How do I apply for a masters in Germany?", a: "Use uni-assist." }]), /Germany/u);
});

test("B4 review A: a name or number in the earlier turn never crosses into a follow-up", () => {
  const hostile = ["I live in Jordan Street, call Georgia on 9812345678", "My name is India Sharma", "My name is India Sharma, phone 9812345678, masters in Germany"];
  for (const q0 of hostile) for (const q of ["what about jobs?", "what documents do I need?", "and fees?"]) {
    for (const out of [resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]), resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }])]) {
      assert.doesNotMatch(out, /Sharma|98123|Jordan|Georgia|Street|call|name|phone/iu, `${q0} -> ${out}`);
    }
  }
});

test("B4 review A r3: a large budget number in the earlier turn still carries the country", () => {
  for (const q0 of ["My budget is 2500000 rupees for a masters in Canada", "fees 1500000 for Australia, which universities?"]) {
    const where = /Canada/u.test(q0) ? /Canada/u : /Australia/u;
    for (const q of ["what about jobs?", "and fees?"]) {
      assert.match(resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]), where, `${q0} -> ${q}`);
      assert.match(resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }]), where, `signed ${q0} -> ${q}`);
    }
  }
});

test("B4 review B: an earlier question with a name, phone or spelled-out email is never carried in its own words (guest)", () => {
  const cases: [string, string, RegExp][] = [
    ["what about jobs?", "मेरा नाम प्रिया है, कनाडा में मास्टर्स", /Canada/u],
    ["and fees?", "मेरा फोन 9812345678 है, कनाडा में मास्टर्स", /Canada/u],
    ["and fees?", "I am Rahul, is Stanford good for CS?", /USA/u],
    ["and fees?", "Priya Sharma from Pune asking: Stanford good for CS?", /cs/u],
    ["what is the next step?", "Rahul Verma here, MBA in Canada, 12 Park Street Delhi", /Canada/u],
    ["what is the next step?", "MBA in Canada, rahul at example dot com", /Canada/u],
    ["and fees?", "My name is Alex, masters in Germany", /Germany/u],
  ];
  for (const [q, q0, keeps] of cases) {
    const out = resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]);
    assert.doesNotMatch(out, /प्रिया|9812345678|Rahul|Priya|Sharma|Pune|Verma|Park|Street|Delhi|example|Alex|follow-up to/u, `${q0} -> ${out}`);
    assert.match(out, keeps, `${q0} -> ${out}`);
  }
});

test("B4 review B: a known university carries its country; the signed-in carry keeps a real destination after a name", () => {
  const si = (q0: string) => resolveSignedInFollowUp("what about jobs?", [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }]);
  assert.match(si("masters at TU Munich"), /Germany/u);
  assert.match(si("My name is Alex, masters in Germany"), /masters, studying in Germany/u);
  assert.doesNotMatch(si("My name is India Sharma"), /India|Sharma/u);
});
