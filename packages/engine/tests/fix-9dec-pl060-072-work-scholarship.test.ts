// PL-G-060 / PL-G-072 (9 Dec, rescore of 3bdef718). PL-G-060: an Ireland work-while-studying follow-up gave 20/40 hours from a blog only.
// PL-G-072: "Are there scholarships for Indian students in Canada?" got the Canada living-funds figure instead of scholarships.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { fundsHint, isOfficialSource, officialRuleFor, stayRuleFor, STAY_RULES, workRuleFor, workHint, workLine, workSource, statesWorkHours, WORK_RULES } from "../src/tools/catalog.js";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, resolveGuestFollowUp, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

test("PL-G-072: a scholarship, loan or job ask about Canada gets no living-funds figure", () => {
  assert.equal(fundsHint("canada", "Are there scholarships for Indian students in Canada?"), "");
  assert.equal(fundsHint("canada", "Canada me education loan kaise milega?"), "");
  assert.equal(fundsHint("uk", "Can I get a part-time job in the UK?"), "");
  // A living or visa word keeps the figure (the ask is about the funds rule too).
  assert.ok(guidanceHint("Scholarships and living costs in Canada?").includes("23,448"));
  assert.notEqual(fundsHint("canada", "i want btech from canada"), "");
  assert.ok(!guidanceHint("Are there scholarships for Indian students in Canada?").includes("23,448"));
});

test("PL-G-060: an Ireland work ask (carried follow-up, Hinglish) gets the official Stamp 2 rule", () => {
  const q = "aur wahan kaam kar sakte hain? (about studying in Ireland)";
  const r = workRuleFor(q);
  assert.equal(r?.id, "ie_work_hours");
  assert.match(r!.source.url, /^https:\/\/www\.irishimmigration\.ie\//);
  assert.match(workHint(q), /20 hours a week/);
  assert.match(workHint(q), /40 hours/);
  assert.match(guidanceHint(q), /irish|Ireland/i);
  assert.match(workLine(r!, "hi-Latn"), /20/);
  assert.match(workLine(r!, "hi-Latn"), /9 Dec 2026/);
  assert.equal(workSource(r!).url, r!.source.url);
});

test("work rules for Australia, the UK and Canada cite the official pages", () => {
  assert.equal(workRuleFor("Can I work while studying in Australia?")?.id, "au_work_hours");
  assert.match(workRuleFor("Can I work while studying in Australia?")!.fact, /48 hours per fortnight/);
  assert.match(workRuleFor("Can I work while studying in Australia?")!.source.url, /studyaustralia\.gov\.au/);
  assert.equal(workRuleFor("How many hours can students work part-time in the UK?")?.id, "uk_work_hours");
  assert.match(workRuleFor("UK me padhai ke saath job kar sakte hain?")!.source.url, /gov\.uk/);
  assert.equal(workRuleFor("Can I work while studying in Canada?")?.id, "ca_work_hours");
  assert.match(workRuleFor("Can I work while studying in Canada?")!.fact, /24 hours a week/);
  assert.match(workRuleFor("Can I work while studying in Canada?")!.source.url, /canada\.ca/);
  assert.equal(workRuleFor("क्या कनाडा में पढ़ाई के साथ काम कर सकते हैं?")?.id, "ca_work_hours");
  for (const r of WORK_RULES) for (const l of ["en", "hi-Latn", "hi"] as const) assert.ok(r.lines[l].length > 40, `${r.id} ${l}`);
});

test("no work rule: two countries, no work word, distress, jobs after the course", () => {
  assert.equal(workRuleFor("Can I work while studying in Germany or Canada?"), undefined);
  assert.equal(workRuleFor("Can I work while studying in Canada or Australia?"), undefined);
  assert.equal(workRuleFor("What is the cost of living in Ireland?"), undefined);
  assert.equal(workRuleFor("I am so stressed, can I even work in Canada while studying?"), undefined);
  assert.equal(workRuleFor("Which jobs can I get in Canada after my masters?"), undefined);
  assert.equal(workHint("Can I work while studying in Germany or Canada?"), "");
  assert.equal(workRuleFor("Germany ka job seeker visa kitne time ka hota hai?"), undefined);
  for (const q of ["Can I work in Germany after my masters?", "जर्मनी जॉब सीकर वीजा", "Which jobs can MBA graduates get in Germany?",
    "Germany mein job ke chances", "Germany mein job placement kaisa hai", "Can I work in Germany after 12th",
    "Germany student visa for working professionals", "Germany working holiday", "Germany student visa requirements job offer"]) {
    assert.equal(workRuleFor(q), undefined, q);
  }
  // r41 review: part-time job chances while studying is still a student-work ask.
  assert.equal(workRuleFor("Germany mein part time job ke chances kitne hain padhai ke saath?")?.id, "de_work_hours");
});

test("statesWorkHours: only a reply that gives an hours figure", () => {
  assert.ok(statesWorkHours("You can work 20 hours a week during term."));
  assert.ok(statesWorkHours("Aap term mein 20 ghante kaam kar sakte hain."));
  assert.ok(statesWorkHours("आप हफ्ते में 20 घंटे काम कर सकते हैं।"));
  assert.ok(statesWorkHours("up to 48 hrs per fortnight"));
  assert.ok(!statesWorkHours("Yes, students can work part-time; check the official page."));
  assert.ok(!statesWorkHours("The course is 24 months long."));
});

test("review 9 Dec: fee-worded work ask still gets the rule; US, post-study, spouse, Northern Ireland do not", () => {
  assert.match(guidanceHint("Can I work in Canada to pay my fees?"), /24 hours a week/);
  assert.equal(workRuleFor("can i work while studying in the United States, Canada"), undefined);
  assert.equal(workRuleFor("Can I work in Canada after completing my degree?"), undefined);
  assert.equal(workRuleFor("can i get a job in uk once i graduate"), undefined);
  assert.equal(workRuleFor("Can I stay back and work in Australia?"), undefined);
  assert.equal(workRuleFor("Can my spouse work in Australia?"), undefined);
  assert.equal(workRuleFor("Is work experience needed for an MBA in the UK?"), undefined);
  assert.equal(workRuleFor("Can I work in Northern Ireland while studying?"), undefined);
  assert.equal(workRuleFor("work in Sydney, New South Wales while studying")?.id, "au_work_hours");
  assert.ok(statesWorkHours("There is a 20-hour limit in term."));
  assert.ok(statesWorkHours("20 घण्टे तक"));
});

// r41 (13 Dec): r36 grade note abroad_new3 - "and how many hours can I work there?" after a Germany cost ask carried Germany but got no
// official rule. The rule is now checked on the federal portal Make it in Germany (page dated 20 Nov 2026).
test("r41: a Germany work-while-studying ask gets the official 140 / 280 days or 20 hours a week rule", () => {
  for (const q of ["and how many hours can I work there? (for studying in Germany)", "Can I work part time while studying in Germany?",
    "Germany mein padhai ke saath part time job kar sakte hain?", "क्या जर्मनी में पढ़ाई के साथ काम कर सकते हैं?"]) {
    const r = workRuleFor(q);
    assert.equal(r?.id, "de_work_hours", q);
    assert.match(r!.source.url, /^https:\/\/www\.make-it-in-germany\.com\//u);
    assert.match(r!.fact, /140 full days or 280 half days/u);
    assert.match(r!.fact, /20 hours a week/u);
    assert.match(workHint(q), /140 full days/u);
  }
  const r = workRuleFor("Can I work while studying in Germany?")!;
  assert.match(workLine(r, "en"), /Make it in Germany/u);
  assert.match(workLine(r, "hi-Latn"), /140/u);
  assert.match(workLine(r, "hi"), /140/u);
  // A reply that gives days, not hours, still gets the dated official line.
  assert.ok(statesWorkHours("You can work 120 full days or 240 half days a year."));
  assert.ok(statesWorkHours("Aap saal mein 140 poore din kaam kar sakte hain."));
  assert.ok(statesWorkHours("आप साल में 140 पूरे दिन काम कर सकते हैं।"));
  assert.ok(!statesWorkHours("The visa takes 15 days to process."));
});

// r41 (13 Dec, grader note): "How many hours can I work on a student visa in France?" got no official rule.
test("r41: a France work-while-studying ask gets the official 964 hours a year rule", () => {
  for (const q of ["How many hours can I work on a student visa in France?", "and can I work part time there? (for studying in France)",
    "France mein padhai ke saath part time job kar sakte hain?", "क्या फ्रांस में पढ़ाई के साथ काम कर सकते हैं?", "Paris me student job kitne ghante?"]) {
    const r = workRuleFor(q);
    assert.equal(r?.id, "fr_work_hours", q);
    assert.match(r!.source.url, /^https:\/\/www\.service-public\.gouv\.fr\//u);
    assert.match(r!.fact, /964 hours a year/u);
    assert.match(workHint(q), /964 hours/u);
  }
  const r = workRuleFor("Can I work while studying in France?")!;
  assert.match(workLine(r, "en"), /Service-Public/u);
  assert.match(workLine(r, "hi-Latn"), /964/u);
  assert.match(workLine(r, "hi"), /964/u);
  for (const q of ["Can I work while studying in France or Germany?", "Can I work in France after my masters?", "France job seeker visa",
    "Can I work while studying in Italy?", "France student visa cost?",
    // r41 review: a tourist or visitor may not work; Algerian students have a separate rule; names and other places are not France.
    "Can I work in France on a tourist visa", "Can I work part time in the UK on a visitor visa?", "Can I work in France as a student from Algeria?",
    "Paris Hilton part time job", "Paris Saint-Germain job", "Lyon works part time job in my college",
    "Can I work part time while studying in Paris, Texas?"]) {
    assert.equal(workRuleFor(q), undefined, q);
  }
});

// 27 Dec (T-20, both graders): "and can I stay after graduating?" for the Netherlands rested on three blogs. Each rule was checked on the
// government's own page on 27 Dec 2026.
test("T-20: a stay-after-study ask about exactly one country gets that government's rule", () => {
  for (const [q, id] of [
    ["and can I stay after graduating? (for studying in Netherlands)", "nl_stay"],
    ["Netherlands me padhai ke baad ruk sakte hain?", "nl_stay"],
    ["What is the orientation year in the Netherlands?", "nl_stay"],
    ["Can I stay in Germany after my masters?", "de_stay"],
    ["जर्मनी में पढ़ाई के बाद कितने समय तक रुक सकते हैं?", "de_stay"],
    ["Can I work after graduation in Australia?", "au_stay"],
    ["As an Indian student, how long can I stay in the UK after I graduate?", "uk_stay"],
    ["I am from India. What is the post-study work visa in the UK?", "uk_stay"],
    ["UK me PSW kitne saal ka hai?", "uk_stay"],
    ["How long is the post-study work permit in Canada?", "ca_stay"],
    ["Canada PGWP kitne saal ka hota hai?", "ca_stay"],
    ["Once I finish my degree, can I stay in Ireland?", "ie_stay"],
    ["How does STEM OPT work in the USA?", "us_stay"],
    ["Will I get a work visa after studying in New Zealand?", "nz_stay"],
    ["Can I stay in NZ after my masters?", "nz_stay"],
    ["How does STEM OPT work in the US?", "us_stay"],
    ["Can I stay in the US after MS?", "us_stay"],
    ["bhai Canada me masters ke baad ruk sakta hoon?", "ca_stay"],
    ["My friend said I can stay in Germany after my masters, is it true?", "de_stay"],
    ["What is the post-graduation work permit in Canada?", "ca_stay"],
    ["क्या कनाडा में डिग्री के बाद काम कर सकते हैं?", "ca_stay"],
  ] as const) assert.equal(stayRuleFor(q)?.id, id, q);
});

test("T-20: other asks get no stay rule", () => {
  for (const q of [
    "Can I stay after graduating?", "Can I stay in Germany or Canada after my masters?", "Which countries offer post-study work visas?",
    "Can I work while studying in Germany?", "Which jobs can I get in Canada after my masters?", "What salary can I get in the UK after my masters?",
    "How much does it cost to stay in Germany after my degree?", "Can my spouse stay in Australia after I graduate?",
    "I will work two years after graduation before a masters in Germany", "Can I work in Germany after 12th?", "After my BTech in India can I work in Germany?",
    "Can I get PR in Canada after my masters?", "Can I stay permanently in Canada after studying?", "Germany ka job seeker visa kitne time ka hota hai?",
    "Can I stay in Italy after graduating?", "I feel hopeless, can I even stay in the UK after graduating?", "Can I stay in a hostel in Germany after my course starts?",
    "How many hours can I work in Ireland after my masters starts?", "Can I stay in Germany after my degree begins?", "Canada after my masters, can you tell us if I can stay in Italy?",
    "Can I stay in the UK on a tourist visa after graduating?", "What should I study after graduation in Germany?", "",
    // Review, 27 Dec: another person's stay, a distressed message, a place to live, a short visit, a course choice.
    "Can my girlfriend stay in Germany after I graduate?", "Can I stay in Germany after masters with my boyfriend", "Can I stay in Germany with my fiancee after my masters?", "Can my brother stay in Canada after I finish my degree?",
    "Can my mother stay with me in Canada after my masters", "can my family stay in Australia after my studies", "मेरी पत्नी कनाडा में पढ़ाई के बाद रुक सकती है?", "Canada me padhai ke baad meri girlfriend ruk sakti hai?", "Canada me padhai ke baad mera bhai ruk sakta hai?",
    "क्या मेरा भाई कनाडा में पढ़ाई के बाद रुक सकता है?", "I am so worried about my future, can I stay in Germany after masters?", "I am very sad, can I stay in Germany after masters?", "I feel lonely, can I stay in Germany after masters?", "I am nervous. Can I stay in Canada after my degree?",
    "mujhe bahut dar hai, kya main Canada me masters ke baad ruk sakta hoon", "मैं बहुत चिंतित हूँ, क्या मैं कनाडा में मास्टर्स के बाद रुक सकता हूँ?", "मुझे बहुत टेंशन है, कनाडा में पढ़ाई के बाद रुक सकते हैं?", "Germany after masters, can I work there, I am very tense",
    "Can I stay with a host family in Germany after my course starts?", "Can I stay in Germany after my course begins in a flat?", "After my bachelors can I stay in Germany for a year and then do my masters?", "Can I stay in Germany after masters for 2 weeks as a tourist",
    "Can I stay in Germany for an internship after my course?", "Which course is best so I can work in Germany after studies?", "Post graduation visa requirements for Canada", "Which post graduation options are there in Germany?",
  ]) assert.equal(stayRuleFor(q), undefined, q);
});

test("T-20: every stay rule has an official page, a check date and all three languages; the work rule is not taken over", () => {
  assert.equal(STAY_RULES.length, 8);
  for (const r of STAY_RULES) {
    assert.equal(r.asOf, "2026-12-27", r.id);
    assert.ok(isOfficialSource(workSource(r)), `${r.id} ${r.source.url}`);
    for (const l of ["en", "hi-Latn", "hi"] as const) {
      assert.match(workLine(r, l), /27 (?:Dec|दिसंबर) 2026/u, `${r.id} ${l}`);
      // The line itself always says the length, so it is never added twice.
      assert.equal(officialRuleFor(`Can I stay after graduating? (for studying in ${{ nl: "Netherlands", de: "Germany", uk: "UK", ca: "Canada", ie: "Ireland", au: "Australia", us: "USA", nz: "New Zealand" }[r.id.slice(0, 2)]})`, workLine(r, l))?.told, true, `${r.id} ${l}`);
    }
    assert.ok(!WORK_RULES.some((w) => w.id === r.id));
  }
  assert.equal(workRuleFor("Can I stay in Germany after my masters?"), undefined);
});

test("T-20: the hint gives the model the official length, and only for this ask", () => {
  const q = "and can I stay after graduating? (for studying in Netherlands)";
  assert.match(workHint(q), /cannot be extended/u);
  assert.match(guidanceHint(q), /within 3 years/u);
  assert.match(guidanceHint("How long is the post-study work visa in the UK?"), /18 months/u);
  assert.match(workHint("Can I work while studying in Germany?"), /140 full days/u);
  assert.equal(workHint("Tell me about studying in the Netherlands"), "");
  assert.match(workHint(resolveGuestFollowUp("and can I stay after graduating?", [{ q: "Tell me about studying in the Netherlands", a: "Most masters are in English." }])), /cannot be extended/u);
});

test("T-20: a reply that already gives the length is recognised in English, Hinglish and Hindi", () => {
  const nl = "Can I stay in the Netherlands after graduating?";
  for (const m of ["You get a 1-year permit.", "You can stay for one year.", "Aap ek saal ruk sakte hain.", "आप १ साल रुक सकते हैं।"]) assert.equal(officialRuleFor(nl, m)?.told, true, m);
  for (const m of ["Yes, you can stay.", "Apply within 3 years of graduating.", "You can stay 11 years."]) assert.equal(officialRuleFor(nl, m)?.told, false, m);
  // Review, 27 Dec: the number must be the length of the stay, not a deadline, a course, a waiting time or work experience.
  for (const [where, m] of [["Netherlands", "You must apply within 1 year of graduating to stay."], ["Netherlands", "Dutch masters programmes last 1 year or 2 years; you can stay."], ["Netherlands", "A 1-year masters lets you stay to look for work."], ["Germany", "Processing takes 18 months."],
    ["UK", "A masters in the UK is 18 months long."], ["Canada", "You need 3 years of work experience for PR."], ["Canada", "With 3 years work experience you can stay."], ["Australia", "3 years of study in Australia lets you stay."], ["Ireland", "Masters here lasts 2 years, and the stay is 12 months."],
    ["Ireland", "A masters there takes 2 years and the stay is 12 months."]] as const) assert.equal(officialRuleFor(`Can I stay in ${where} after graduating?`, m)?.told, false, m);
  for (const [where, m] of [["Germany", "After your degree, you can stay for up to 18 months to look for work."], ["Germany", "डिग्री के बाद आप 18 महीने तक रुक सकते हैं।"], ["Canada", "The PGWP can be valid for up to 3 years."], ["Ireland", "With a master's you can stay for up to 24 months under Stamp 1G."],
    ["UK", "The Graduate visa, which lasts 18 months, lets you work."]] as const) assert.equal(officialRuleFor(`Can I stay in ${where} after graduating?`, m)?.told, true, m);
  // Hindi "after the degree" is about staying on, not about the hours during the course; an ask about hours keeps the hours rule.
  const hi = "क्या कनाडा में डिग्री के बाद काम कर सकते हैं?";
  assert.equal(officialRuleFor(hi, "हाँ, कर सकते हैं।")?.rule.id, "ca_stay");
  assert.match(workHint(hi), /Post-Graduation Work Permit/iu);
  assert.equal(officialRuleFor("क्या कनाडा में पढ़ाई के साथ पार्ट टाइम काम कर सकते हैं?", "हफ्ते में 24 घंटे तक।")?.rule.id, "ca_work_hours");
  // An old UK length is not the current rule: the dated line follows it.
  assert.equal(officialRuleFor("How long can I stay in the UK after graduating?", "The Graduate visa gives you 2 years.")?.told, false);
  // The work-while-studying rule keeps its own condition: only a reply that speaks about hours.
  assert.equal(officialRuleFor("Can I work while studying in Canada?", "Yes, students can work part-time."), undefined);
  assert.deepEqual([officialRuleFor("Can I work while studying in Canada?", "Up to 24 hours a week.")?.rule.id, officialRuleFor("Can I work while studying in Canada?", "Up to 24 hours a week.")?.told], ["ca_work_hours", false]);
});

const STAY_BLOGS = [{ title: "leapscholar.com", url: "https://leapscholar.com/blog/nl" }, { title: "yocket.com", url: "https://yocket.com/blog/nl" }];
async function askGuest(answer: string, text: string) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "" } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: answer === "" ? [] : STAY_BLOGS })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
}

test("T-20 (turn): the government page stands before the blogs, and the length is not told twice", async () => {
  const out = await askGuest("Yes. The orientation year permit lets you stay and work for 1 year after an accredited Dutch degree.", "Can I stay in the Netherlands after graduating? Please explain.");
  const m = out.response.message ?? "";
  assert.match(out.response.sources[0]?.url ?? "", /^https:\/\/ind\.nl\//u, JSON.stringify(out.response.sources));
  assert.ok(!/Official rule/u.test(m), m);
  assert.equal(out.response.state, "ok");
});

test("T-20 (turn): a reply without the length gets the dated official line once", async () => {
  const out = await askGuest("Yes, graduates of Dutch universities can stay to look for work.", "Can I stay in the Netherlands after graduating?");
  const m = out.response.message ?? "";
  assert.equal((m.match(/checked 27 Dec 2026/gu) ?? []).length, 1, m);
  assert.match(m, /1 year/u);
  assert.match(out.response.sources[0]?.url ?? "", /ind\.nl/u);
});

test("T-20 (turn): when no model or web answer comes, the official rule is the answer, with no 'no source' line", async () => {
  const out = await askGuest("", "Can I stay in Germany after my masters?");
  const m = out.response.message ?? "";
  assert.match(m, /18 months/u, m);
  assert.ok(!/sourced answer/iu.test(m), m);
  assert.equal(out.response.state, "ok", m);
  assert.match(out.response.sources[0]?.url ?? "", /make-it-in-germany/u);
});
