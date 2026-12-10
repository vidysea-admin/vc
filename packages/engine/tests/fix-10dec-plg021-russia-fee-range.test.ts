// PL-G-021 (10 Dec, live 90f75a7f): "What is the fees for MBBS in Russia?" -> "and for masters?" got "fees depend on the university ...
// published on the HSE page", no figure. Cause 1: the web hint asked only what the fee depends on and where it is published. Cause 2: a dated
// range from a Russian university's own page (hse.ru, itmo.ru) was removed by the amount guard, because no Russian host was on the official list.
// Cause 3 (seen in the local probe): with the range sentence removed, "These figures come from ..." was left pointing at nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";
import { hasMoneyAmount, isOfficialSource, isUniversityPage, withoutUnsourcedAmounts } from "../src/tools/catalog.js";

test("PL-G-021: a one-country fee ask asks the web for the published yearly range, its year and its page", () => {
  for (const q of ["and for masters? (about fees for studying in Russia)", "What is the fees for MBBS in Russia?"]) {
    const h = guidanceHint(q);
    assert.match(h, /typical published tuition per year[\s\S]*range[\s\S]*academic year[\s\S]*page it comes from/u, h);
    assert.doesNotMatch(h, /where the official figure is published/u, h);
    assert.match(h, /Do not list entry requirements or documents/u, h);
  }
});

test("PL-G-021: Russian universities' own pages are university pages, not general official sources; look-alikes are neither", () => {
  for (const url of ["https://admissions.hse.ru/en/graduate-apply/fees/", "https://nnov.hse.ru/en/admissions/ma/fees/", "https://en.itmo.ru/en/page/1",
    "https://english.spbu.ru/admission/tuition", "https://priem.sechenov.ru/en/international/", "https://studyinrussia.ru/en/", "https://www.msu.ru/en/"]) {
    assert.ok(isUniversityPage({ url }), url);
    assert.ok(!isOfficialSource({ url }), url);
  }
  for (const url of ["https://applyrussia.com/360/masters-in-russia-fees", "https://fakehse.ru/fees", "https://hse.ru.example.com/fees",
    "https://studymbbsinrussia.co.in/mbbs-fee-russia", "https://hse-admission-help.ru/fees"]) {
    assert.ok(!isOfficialSource({ url }) && !isUniversityPage({ url }), url);
  }
});

const DATED = "For the 2026/2027 academic year, international Master's programmes at Russian public universities typically cost between 150,000 ₽ and 400,000 ₽ per year, as published by HSE University. These fees depend on the university, the field and the language of instruction.";

test("PL-G-021: a dated range shown with a Russian university's own page keeps its amounts", () => {
  const out = withoutUnsourcedAmounts(DATED, [{ title: "hse.ru", url: "https://admissions.hse.ru/en/graduate-apply/fees/" }], "en", "");
  assert.equal(out, DATED);
});

test("PL-G-021: the same range from a blog only is still removed (unchanged rule)", () => {
  const out = withoutUnsourcedAmounts(DATED, [{ title: "applyrussia.com", url: "https://applyrussia.com/360/masters-in-russia-fees" }], "en", "");
  assert.ok(out === undefined || !/150,000|400,000/u.test(out), String(out));
});

test("PL-G-021: a sentence that only points back at a removed amount goes with it", () => {
  const text = "For the 2026/27 academic year, published first-year tuition fees for General Medicine range from 193,500 ₽ to 1,800,000 ₽ per year. These figures come directly from official university fee schedules compiled on ApplyRussia. The exact cost depends heavily on the university, its city and whether the programme is taught in English or Russian. Hostel and insurance are paid on top of tuition.";
  const out = withoutUnsourcedAmounts(text, [{ title: "applyrussia.com", url: "https://applyrussia.com/360/mbbs-in-russia-fees" }], "en", "");
  assert.ok(out !== undefined, "two plain sentences remain");
  assert.doesNotMatch(out!, /193,500|1,800,000/u);
  assert.doesNotMatch(out!, /These figures/u, out);
  assert.match(out!, /^The exact cost depends heavily/u, out);
  // a back-reference that follows a kept sentence stays
  const kept = withoutUnsourcedAmounts("Fees depend on the university and city. These figures change every year, so check the university page. Hostel is extra.", [], "en", "");
  assert.match(String(kept), /These figures change every year/u);
});

test("PL-G-021: 'Russian rubles' written out is money, so a blog's or an unsourced range is removed", async () => {
  for (const t of ["typically ranges from 250,000 to 600,000 Russian Rubles per year", "about 150,000 to 710,000 Russian rubles per year", "300,000 Russian roubles"]) {
    assert.ok(hasMoneyAmount(t), t);
  }
  const text = "Tuition for an MBBS programme in Russia typically ranges from 250,000 to 600,000 Russian Rubles per year for the 2026 academic year, as published by state medical universities. The exact fee depends on the university, its location and the language of instruction. Hostel and insurance are extra.";
  const out = withoutUnsourcedAmounts(text, [{ title: "studymbbsinrussia.co.in", url: "https://studymbbsinrussia.co.in/mbbs-fee-russia" }], "en", "");
  assert.ok(out === undefined || !/600,000/u.test(out), String(out));
  assert.equal(withoutUnsourcedAmounts(text, [{ title: "sechenov.ru", url: "https://priem.sechenov.ru/en/international/" }], "en", ""), text);
});

// Review B HIGH (10 Dec): one university page beside a consultancy must not carry the consultancy's amounts.
test("PL-G-021 review B: a university page shown with a consultancy keeps no amount", () => {
  const text = "In 2026 a consultancy says MBBS costs 400,000 to 900,000 rubles per year. Hostel is 2,000 rubles a month.";
  const out = withoutUnsourcedAmounts(text, [{ title: "applyrussia.com", url: "https://applyrussia.com/x" }, { title: "itmo.ru", url: "https://en.itmo.ru/x" }], "en", "");
  assert.ok(out === undefined || !/400,000|900,000|2,000/u.test(out), String(out));
  // only university pages (or official ones) shown: kept
  assert.equal(withoutUnsourcedAmounts(text, [{ title: "itmo.ru", url: "https://en.itmo.ru/x" }, { title: "hse.ru", url: "https://www.hse.ru/x" }], "en", ""), text);
  // no year: still removed
  const noYear = "MBBS costs 400,000 to 900,000 rubles per year.";
  const o2 = withoutUnsourcedAmounts(noYear, [{ title: "itmo.ru", url: "https://en.itmo.ru/x" }], "en", "");
  assert.ok(o2 === undefined || !/400,000/u.test(o2), String(o2));
});

test("PL-G-021 review B: rouble forms written before the number or with Russian multipliers are money", () => {
  for (const t of ["Rubles 400,000 per year", "Russian Rubles 200,000", "RUR 150000", "1.2 mln rubles", "150 тыс. руб", "2 млн ₽", "roubles 90,000"]) {
    assert.ok(hasMoneyAmount(t), t);
  }
  for (const t of ["a 6-year programme", "in 2026", "top 100 universities"]) assert.ok(!hasMoneyAmount(t), t);
});

test("PL-G-021 review B: a back-reference sentence that carries a number is judged on its own, not dropped", () => {
  const text = "Fees depend on the university and the city. MBBS costs 400,000 to 900,000 rubles per year. These figures are about 4 to 6 years of study. Hostel is booked through the university.";
  const out = withoutUnsourcedAmounts(text, [], "en", "");
  assert.match(String(out), /These figures are about 4 to 6 years/u, String(out));
});

test("PL-G-021 review A: a back-reference on the next line or bullet goes with the removed amount", () => {
  const text = "Fees vary by university.\n- MBBS costs 400,000 to 900,000 rubles per year.\n- These figures come from consultancy lists.\n- Hostel is booked through the university.";
  const out = String(withoutUnsourcedAmounts(text, [], "en", ""));
  assert.doesNotMatch(out, /400,000|These figures/u, out);
  assert.match(out, /Hostel is booked/u, out);
});

test("PL-G-021 review B: Hindi and Hinglish back-references go with the removed amount", () => {
  for (const [lang, text, back] of [
    ["hi", "रूस में MBBS की फीस 400,000 से 900,000 रूबल प्रति वर्ष है। ये आंकड़े एजेंसी की सूची से हैं। फीस विश्वविद्यालय पर निर्भर करती है।", /ये आंकड़े/u],
    ["en", "Russia me MBBS ki fees 400,000 se 900,000 rubles per year hai. Ye aankde agency list se hain. Fees university par depend karti hai.", /Ye aankde/u],
  ] as const) {
    const out = String(withoutUnsourcedAmounts(text, [], lang, ""));
    assert.doesNotMatch(out, /400,000/u, out);
    assert.doesNotMatch(out, back, out);
  }
});

// Review A HIGH: the model-only path of a Russia fee ask is guarded too.
import { MockProvider, MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { FEE_RANGE_MARK, GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

test("PL-G-021 review A: a Russia fee ask answered by the model alone keeps no rouble amount", async () => {
  const q = "What is the fees for MBBS in Russia?";
  assert.ok(guidanceHint(q).includes(FEE_RANGE_MARK));
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const t = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: t, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "MBBS in Russia typically costs 250,000 to 600,000 Russian Rubles per year for 2026. It depends on the university and city." } as never } }),
    skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text: q, publicPartner: "pathlynks-preprod" } as never);
  assert.doesNotMatch(out.response.message ?? "", /250,000|600,000/u, out.response.message);
});

// Review cycle 2 (10 Dec): the findings of both blind reviews, each as a test.
test("PL-G-021 cycle 2: more rouble forms are money", () => {
  for (const t of ["Fees are Rub. 400000 per year", "RUB. 400,000", "400000 р.", "5000 р", "руб. 400000", "400 тысяч рублей", "1,2 млн руб"]) assert.ok(hasMoneyAmount(t), t);
  for (const t of ["5 mln views", "12 million people", "Russian rubles are used"]) assert.ok(!hasMoneyAmount(t), t);
});

test("PL-G-021 cycle 2: a back-reference after a paragraph break still goes", () => {
  const text = "Fees depend on the university and the city.\n\nMBBS costs 400,000 rubles per year.\n\nThese figures come from HSE.\n\nVisa support comes from the university you join.";
  const out = String(withoutUnsourcedAmounts(text, [], "en", ""));
  assert.doesNotMatch(out, /400,000|These figures/u, out);
  assert.match(out, /Visa support comes/u, out);
});

test("PL-G-021 cycle 2: a sentence that only opens like a back-reference but says something new stays", () => {
  for (const s of ["This cost of living is separate: food and rent vary a lot between cities.", "This fee depends on the course and the city, so ask each university directly.",
    "This range is wide because private colleges differ a lot."]) {
    const text = `Fees depend on the university and the city. MBBS costs 400,000 rubles per year. ${s} Hostel is booked through the university.`;
    const out = String(withoutUnsourcedAmounts(text, [], "en", ""));
    assert.doesNotMatch(out, /400,000/u, out);
    assert.ok(out.includes(s), out);
  }
});

test("PL-G-021 cycle 2: a university title with a link elsewhere is not a university page", () => {
  assert.ok(!isUniversityPage({ title: "hse.ru", url: "https://evil.com/p" }));
  assert.ok(isUniversityPage({ title: "hse.ru" }));
  assert.ok(isUniversityPage({ title: "HSE", url: "https://www.hse.ru/en/fees" }));
  const out = withoutUnsourcedAmounts(DATED, [{ title: "hse.ru", url: "https://evil.com/p" }], "en", "");
  assert.ok(out === undefined || !/150,000/u.test(out), String(out));
  // mixed with an empty entry or a malformed link: removed
  for (const extra of [{}, { url: "not a link" }, { title: "Some blog" }]) {
    const o = withoutUnsourcedAmounts(DATED, [{ title: "hse.ru", url: "https://www.hse.ru/x" }, extra], "en", "");
    assert.ok(o === undefined || !/150,000/u.test(o), JSON.stringify(extra));
  }
});

test("PL-G-021 cycle 2: a rupee-asked Russia fee ask and the UK nations keep the old fee wording", () => {
  for (const q of ["MBBS fees in Russia in rupees", "Russia me MBBS fees kitni hai in INR", "fees in England", "fees in Scotland", "What are the fees in Germany?"]) {
    assert.ok(!guidanceHint(q).includes(FEE_RANGE_MARK), q + " => " + guidanceHint(q));
  }
});
