import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerNamesIn, entranceAsk, reasonAsk, withEntrance, withoutCareerFiller, yearsReplyFixed } from "../src/student/career-facts.js";

const Q1 = "What are good careers for someone who likes maths?";
const A1 = "Good careers for someone who likes maths include data scientist, actuary, financial analyst, and cryptographer. A usual day involves analysing data.";
const FEW = "Which of these needs the least years of study?";

test("29 Dec T-03: the carried list keeps every career by its full name", () => {
  const q = resolveGuestFollowUp(FEW, [{ q: Q1, a: A1 }]);
  assert.match(q, /\(among data scientist, actuary, financial analyst, cryptographer\)$/u, q);
});
test("29 Dec T-03: one table gives the figures, the least follows from the low numbers, in every language", () => {
  const q = `${FEW} (among data scientist, actuary, financial analyst, cryptographer)`;
  const en = yearsReplyFixed(q, "Analyst needs the least study: 3 years.", "en");
  assert.match(en, /^Counting the years after class 12 by the usual shortest way in: financial analyst needs the least study, usually 3 years/u, en);
  // 29 Dec w8: one line per career
  assert.match(en, /- Data scientist: 4 years[^\n]*\n- Cryptographer: 4 years/u, en);
  assert.match(en, /- Actuary: 5 to 8 years to qualify fully/u);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
  assert.equal(yearsReplyFixed(q, "x", "en"), en, "desktop and phone agree");
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /sabse kam padhai/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /सबसे कम पढ़ाई/u);
  assert.equal(yearsReplyFixed(`${FEW} (among actuary, beekeeper)`, "kept", "en"), "kept");
  assert.equal(yearsReplyFixed("Which pays most? (among actuary, doctor)", "kept", "en"), "kept");
});
test("29 Dec ranges: a half year and a range print as written, in three languages", () => {
  const q = `${FEW} (among doctor, pilot, chartered accountant, software developer)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /about 5 and a half years/u, en);
  assert.match(en, /2 to 3 years/u, en);
  assert.match(en, /at least 3 and a half years, usually 4 to 5/u, en);
  assert.match(en, /3 to 4 years/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /lagbhag saade 5 saal/u);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /2 se 3 saal/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /लगभग साढ़े 5 साल/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /2 से 3 साल/u);
});
test("29 Dec overlap: rows whose ranges overlap are about the same, never ranked by a hair", () => {
  const en = yearsReplyFixed(`${FEW} (among pilot, software developer, journalist)`, "x", "en");
  assert.match(en, /about the same study, the least of these/u, en);
  // 29 Dec w8: one line per career, the same figures
  assert.match(en, /- Pilot: 2 to 3 years/u); assert.match(en, /- Software developer: 3 to 4 years/u); assert.match(en, /- Journalist: 3 years/u);
  assert.doesNotMatch(en, /needs the least study/u);
});
test("30 Dec T-03: a 3-year career beside a 3 to 4 year one is named as the least, the other keeps its range", () => {
  const q = `${FEW} (among data scientist, software engineer, actuary, financial analyst)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /financial analyst needs the least study, usually 3 years; software engineer can also take 3, or up to 4\./iu, en);
  assert.doesNotMatch(en, /about the same/u, en);
  assert.match(en, /- Data scientist: 4 years/u); assert.match(en, /- Actuary: 5 to 8 years to qualify fully/u);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /mein sabse kam padhai lagti hai, aam taur par 3 saal; .* mein bhi 3 saal lag sakte hain, ya 4 saal tak\./u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /में सबसे कम पढ़ाई लगती है, आमतौर पर 3 साल; .* में भी 3 साल लग सकते हैं, या 4 साल तक।/u);
});
test("29 Dec T-07: the real question, answered from the table in the student's own words, verdict first", () => {
  const exp = /^Engineering takes fewer years: usually 4 years, against about 5 and a half years for medicine \(4 and a half years of study plus 1 year of internship; a specialisation comes after that\)\. Years are counted after class 12/u;
  for (const q of ["Which takes the fewest years to study, engineering or medicine?", "Which takes the fewest years to study, engineering and medicine?", "Which of these takes the fewest years? (among engineering medicine)", "Which of these takes the fewest years? (among engineering, medicine)"]) {
    const out = yearsReplyFixed(q, "model text", "en");
    assert.match(out, exp, `${q} => ${out}`);
    assert.doesNotMatch(out, /NMC|ICAI|IAI\b/u);
  }
  assert.match(yearsReplyFixed("Kaunsa kam saal ki padhai hai, engineering ya medicine?", "x", "hi-Latn"), /^Engineering mein kam saal lagte hain/u);
  assert.match(yearsReplyFixed("कौन सा कम साल की पढ़ाई है, engineering या medicine?", "x", "hi"), /^Engineering में कम साल लगते हैं/u);
  assert.match(yearsReplyFixed("Which takes fewer years to study, engineering or design?", "x", "en"), /about the same time/u, "ranges that overlap are about the same");
});
test("29 Dec review 2: ordinary sentences are never turned into the years table", () => {
  const frame = " (among doctor, engineer, lawyer)";
  for (const q of ["Which of these should I shortlist?", "Which of these has the shortest working hours?", "Which of these has long working hours?", "Which of these is a good career long term?",
    "Which is a long way from my city?", "Which of these is the shortest course in Canada?", "Which of these needs the most years of experience?"])
    assert.equal(yearsReplyFixed(q + frame, "model text", "en"), "model text", q);
  assert.notEqual(yearsReplyFixed("Which of these needs the fewest years to become?" + frame, "model text", "en"), "model text");
  assert.notEqual(yearsReplyFixed("Kitne saal ki padhai lagti hai?" + frame, "model text", "hi-Latn"), "model text");
});
test("29 Dec review 7: overlaps do not chain, they group with the lowest row", () => {
  // pilot 2-3, software 3-4, data scientist 4 (overlaps software only): data scientist is ranked after the group
  const en = yearsReplyFixed(`${FEW} (among pilot, software developer, data scientist)`, "x", "en");
  assert.match(en, /pilot and software developer take about the same/u, en);
  assert.match(en, /- Pilot: 2 to 3 years[^\n]*\n- Software developer: 3 to 4 years[^\n]*\n- Data scientist: 4 years/u, en);
});
test("29 Dec review 3: no Indian entrance test outside India or on a study-abroad site", () => {
  assert.doesNotMatch(withEntrance("I want to become a lawyer in canada", "Study law.", "en"), /CLAT/u);
  assert.doesNotMatch(withEntrance("How do I become a doctor in USA?", "Study medicine.", "en"), /NEET/u);
  assert.equal(entranceAsk("How do I become a doctor in USA?", "en"), "");
  assert.equal(entranceAsk("How do I become a doctor?", "en", { abroad: true }), "");
  assert.equal(entranceAsk("How do I become a doctor?", "en", { vidysea: true }), "");
  assert.match(entranceAsk("How do I become a doctor in India?", "en", { vidysea: true }), /NEET/u);
  assert.match(withEntrance("How do I become a doctor?", "Study.", "en"), /NEET/u);
});
test("29 Dec T-11: only the filler phrase goes, the facts stay, no stray dots", () => {
  assert.equal(withoutCareerFiller("A typical day involves building models, sharing a strong foundation in quantitative reasoning and critical data interpretation. Next."), "A typical day involves building models. Next.");
  assert.equal(withoutCareerFiller("A pilot, sharing a strong bond with the crew; the training lasts 2 years."), "A pilot; the training lasts 2 years.");
  assert.equal(withoutCareerFiller("Engineers and doctors, sharing a strong foundation in logic, earn well and get respect."), "Engineers and doctors earn well and get respect.");
  assert.equal(withoutCareerFiller("They all share strong analytical skills. A day is long."), "A day is long.");
  assert.doesNotMatch(withoutCareerFiller("Good work. They all share strong analytical skills."), /\.\./u);
});
test("29 Dec T-05: a how-to-become ask names the entrance test and asks one question", () => {
  assert.match(withEntrance("How do I become a lawyer?", "Do a law degree.", "en"), /CLAT/u);
  assert.equal(withEntrance("How do I become a lawyer?", "Take CLAT after 12.", "en"), "Take CLAT after 12.");
  assert.match(withEntrance("वकील कैसे बनते हैं?", "डिग्री करें।", "hi"), /क्लैट/u);
  assert.match(entranceAsk("How do I become a doctor?", "en"), /NEET\?$/u);
  assert.equal(entranceAsk("What does a lawyer earn?", "en"), "");
  assert.deepEqual(careerNamesIn("software engineer and lawyer"), ["software developer", "lawyer"]);
});
import { likedPair } from "../src/student/classify.js";
test("29 Dec review 6: likedPair reads Devanagari, the combined-project ask fires only for both interests", async () => {
  const { asksCombinedProject } = await import("../src/student/career-facts.js");
  assert.deepEqual(likedPair([{ q: "मुझे कंप्यूटर और ड्रॉइंग पसंद है", a: "ok" }]), ["computers", "drawing"]);
  const pair: [string, string] = ["computers", "drawing"];
  assert.equal(asksCombinedProject("give me one project that uses both", pair), true);
  assert.equal(asksCombinedProject("a project with drawing and a website", pair), true);
  for (const t of ["give me a project idea for computers", "projects for my resume", "two project ideas please"]) assert.equal(asksCombinedProject(t, pair), false, t);
});

test("29 Dec recheck 2: one known career, its figure first, no contradicting year in the model text", () => {
  for (const [q, lang, re] of [
    ["How many years to become a doctor?", "en", /^Becoming a doctor usually takes about 5 and a half years after class 12/u],
    ["doctor banne mein kitne saal lagte hain", "hi-Latn", /^Doctor banne mein 12th ke baad aam taur par lagbhag saade 5 saal lagte hain/u],
    ["How many years does MBBS take?", "en", /^MBBS usually takes about 5 and a half years/u],
    ["How long does it take to become a pilot?", "en", /^Becoming a pilot usually takes 2 to 3 years/u],
    ["डॉक्टर बनने में कितने साल लगते हैं", "hi", /^डॉक्टर बनने में 12वीं के बाद आमतौर पर लगभग साढ़े 5 साल लगते हैं/u],
  ] as const) {
    const out = yearsReplyFixed(q, "It takes 8 years in all. Then you may specialise.", lang);
    assert.match(out, re, `${q} => ${out}`);
    assert.doesNotMatch(out, /8 years/u);
    assert.match(out, /specialise/u);
  }
  assert.equal(yearsReplyFixed("How many years of experience does a doctor need?", "kept", "en"), "kept");
  assert.equal(yearsReplyFixed("How many years to become a doctor in Canada?", "kept", "en"), "kept");
  assert.equal(yearsReplyFixed("How many years old should I be to become a pilot?", "kept", "en"), "kept");
  assert.match(yearsReplyFixed("How many years to become a doctor?", "It takes 8 years.\n\n- Study biology\n- Practise papers", "en"), /\n\n- Study biology\n- Practise papers$/u, "a list keeps its lines");
  assert.match(yearsReplyFixed("इंजीनियरिंग या मेडिकल, किसमें कम साल लगते हैं?", "x", "hi"), /^इंजीनियरिंग में कम साल लगते हैं/u);
});
test("29 Dec recheck 3 to 5: duration asks get no reason question, filler cut is clean, a common room stays, no partner means PathLynks", () => {
  assert.equal(reasonAsk({ text: "How many years to become a pilot?", said: "A pilot trains.", hasAsk: false, state: { told: false, asked: false }, lang: "en", careerAsk: false }), "");
  assert.equal(withoutCareerFiller("Engineers, sharing a strong foundation in logic;"), "Engineers");
  assert.equal(withoutCareerFiller("Nurses, sharing a common room with staff, rest well."), "Nurses, sharing a common room with staff, rest well.");
  assert.match(withEntrance("How do I become a lawyer?", "Study.", "en", { vidysea: false }), /CLAT/u);
});
