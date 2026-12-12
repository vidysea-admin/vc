// PL-G-060 / PL-G-072 (9 Dec, rescore of 3bdef718). PL-G-060: an Ireland work-while-studying follow-up gave 20/40 hours from a blog only.
// PL-G-072: "Are there scholarships for Indian students in Canada?" got the Canada living-funds figure instead of scholarships.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fundsHint, workRuleFor, workHint, workLine, workSource, statesWorkHours, WORK_RULES } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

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
    "Can I work while studying in the Netherlands?", "France student visa cost?",
    // r41 review: a tourist or visitor may not work; Algerian students have a separate rule; names and other places are not France.
    "Can I work in France on a tourist visa", "Can I work part time in the UK on a visitor visa?", "Can I work in France as a student from Algeria?",
    "Paris Hilton part time job", "Paris Saint-Germain job", "Lyon works part time job in my college",
    "Can I work part time while studying in Paris, Texas?"]) {
    assert.equal(workRuleFor(q), undefined, q);
  }
});
