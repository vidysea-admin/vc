// score-pl-guest-8 (8 Dec, run-8dec-live-a75d034b grades): PL-G-059/064/069 gave money amounts with no date from blog or consultancy pages
// (Ireland costs, Australia and New Zealand visa funds), although the grounded prompt already forbids it (fix 1). The engine now enforces it:
// a web answer keeps an amount only when a shown source is official and the answer names the year; otherwise the amount sentences go and one
// fixed line points to the official page. The curated official figures (Germany, UK, Canada) are untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { hasMoneyAmount, isOfficialSource, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const REDIRECT = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc";

test("amounts: money amounts are found in English, Hinglish and Hindi; plain numbers are not", () => {
  for (const s of ["It costs €12,000 a year.", "NZD $20,000 per year", "AUD 29,710 is needed", "12,000 euro se 40,000 euro tak", "about 15 lakh rupees", "लगभग 20,000 यूरो", "Rs. 4,50,000", "₹40 lakh", "CAN$23,448"]) assert.ok(hasMoneyAmount(s), s);
  for (const s of ["The course takes 2 years.", "IELTS 6.5 is needed.", "Apply by 2026.", "Top 100 universities", "20 hours of work a week"]) assert.equal(hasMoneyAmount(s), false, s);
});

test("amounts: official sources are government, embassy, university and official study pages; blogs are not", () => {
  for (const t of ["immigration.govt.nz", "www.homeaffairs.gov.au", "canada.ca", "www.gov.uk", "irishimmigration.ie", "www.tcd.ie", "ucd.ie", "studyinaustralia.gov.au", "daad.de", "india.diplo.de", "mit.edu", "ox.ac.uk", "unimelb.edu.au", "educationinireland.com"]) {
    assert.ok(isOfficialSource({ title: t, url: REDIRECT }), t);
  }
  for (const t of ["iegc.nz", "mastersportal.com", "leverageedu.com", "youtube.com", "shiksha.com", "", "gov.uk.example.com"]) assert.equal(isOfficialSource({ title: t, url: REDIRECT }), false, t);
});

test("amounts: an undated or blog-sourced amount sentence is dropped and the fixed line added", () => {
  const text = "Masters in Ireland cost between 12,000 euro and 40,000 euro a year. Living costs are extra. Many students work part-time.";
  const out = withoutUnsourcedAmounts(text, [{ title: "mastersportal.com", url: REDIRECT }], "en", "");
  assert.ok(out);
  assert.doesNotMatch(out, /12,000|40,000/);
  assert.match(out, /Living costs are extra\. Many students work part-time\./);
  assert.match(out, /official university, embassy or government page/);
});

test("amounts: an official, dated amount stays; R2 (9 Dec): an official undated one is removed like a blog amount", () => {
  const dated = "For 2025, you must show NZD 20,000 a year (Immigration New Zealand). Plan early.";
  assert.equal(withoutUnsourcedAmounts(dated, [{ title: "immigration.govt.nz", url: REDIRECT }], "en", ""), dated);
  const undated = "Plan your funds early for the visa. You must show NZD 20,000 a year. Keep bank statements ready for the application.";
  const out = withoutUnsourcedAmounts(undated, [{ title: "immigration.govt.nz", url: REDIRECT }], "en", "") ?? "";
  assert.doesNotMatch(out, /20,000/);
  assert.match(out, /Plan your funds early/);
  assert.match(out, /official university, embassy or government page/);
  assert.doesNotMatch(withoutUnsourcedAmounts(undated, [{ title: "iegc.nz", url: REDIRECT }], "en", "") ?? "", /20,000/);
});

test("amounts (review 8 Dec): Rs., Devanagari digits, thousand words and US dollars are amounts; a count of students is not", () => {
  for (const s of ["Rs. 4,50,000 is the fee.", "₹५ लाख", "20 हजार रुपये", "1.5 million dollars", "30,000 US dollars", "¥100000", "RM 5000"]) assert.equal(hasMoneyAmount(s), true, s);
  for (const s of ["2 lakh students go abroad.", "13 lakh Indians study abroad"]) assert.equal(hasMoneyAmount(s), false, s);
  const out = withoutUnsourcedAmounts("Rs. 4,50,000 is the fee. Hostels are near the campus and most students share rooms in the first year.", [{ title: "shiksha.com", url: REDIRECT }], "en", "") ?? "";
  assert.doesNotMatch(out, /4,50,000/);
  assert.equal(isOfficialSource({ title: "cic.gc.ca" }), true);
  assert.equal(isOfficialSource({ title: "tum.de" }), true);
});

test("amounts (review 8 Dec): a heading over a removed list goes; a bullet keeps its marker", () => {
  const text = ["**Costs:**", "- Fee is $30k a year.", "", "Life in the city is calm and students find part-time work near the campus easily.",
    "- A costs $30k. Then more text about the campus clubs and sports."].join("\n");
  const out = withoutUnsourcedAmounts(text, [{ title: "blog.example", url: REDIRECT }], "en", "") ?? "";
  assert.doesNotMatch(out, /\*\*Costs:\*\*/);
  assert.match(out, /^- Then more text/m);
});

test("amounts (review cycle 2): a numbered item that was only an amount goes whole, with no stray number left", () => {
  const text = ["1. Apply early to the universities you like most and keep every document ready.", "2. Tuition is $20,000.", "3. Keep documents and bank letters ready for the visa interview."].join(String.fromCharCode(10));
  const out = withoutUnsourcedAmounts(text, [{ title: "blog.example", url: REDIRECT }], "en", "") ?? "";
  assert.doesNotMatch(out, /^2\./m);
  assert.match(out, /^3\. Keep documents/m);
});

test("amounts: an amount the question's official-figure hint gave is kept", () => {
  const text = "You need €11,904 in a blocked account. Tuition at public universities is low.";
  assert.equal(withoutUnsourcedAmounts(text, [{ title: "blog.example", url: REDIRECT }], "en", " Official figure to use: the blocked account is €11,904 a year (checked 2026-12-05)."), text);
});

test("amounts: an answer with no amount is unchanged; one that is all amounts returns undefined", () => {
  const none = "Ireland has many good universities; check entry rules early.";
  assert.equal(withoutUnsourcedAmounts(none, [], "en", ""), none);
  assert.equal(withoutUnsourcedAmounts("It costs NZD 20,000.", [], "en", ""), undefined);
});

test("amounts: Hindi and Hinglish answers get the fixed line in their language", () => {
  const hl = withoutUnsourcedAmounts("Ireland mein masters ka kharcha university par depend karta hai. Tuition 12,000 euro se 40,000 euro hai. Wahan padhai ki quality achhi hai aur kai universities hain.", [], "hi-Latn", "");
  assert.match(hl ?? "", /^Ireland mein masters ka kharcha university par depend karta hai\. Wahan padhai/);
  assert.match(hl ?? "", /official university, embassy ya government page/);
  const hi = withoutUnsourcedAmounts("आयरलैंड में मास्टर्स का खर्च यूनिवर्सिटी पर निर्भर करता है। फीस 12,000 यूरो से 40,000 यूरो है। वहाँ पढ़ाई की गुणवत्ता अच्छी है और कई विश्वविद्यालय हैं।", [], "hi", "");
  assert.doesNotMatch(hi ?? "", /12,000/);
  assert.match(hi ?? "", /आधिकारिक/);
});

function guest(answer: string, sources: { url: string; title: string }[], plain = "Costs depend on the university and city; the official pages publish the current amounts.") {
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
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: plain } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string, partner = "pathlynks-preprod") => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
}

// 30 Dec (w21): the plain visa-money ask is answered by the checked card (last test below), so these guards on a web answer are asked with a partner coming along, which the card leaves to the web path.
const NZ_ASK = "New Zealand student visa funds requirement with a dependent partner?";
const AU_ASK = "How much money must I show for an Australian student visa with a dependent partner?";

// 10 Dec (PL-G-069 unit): New Zealand now has a curated INZ figure (NZD 20,000 a year), so a blog stating that same amount is kept beside the
// official line, as for Germany, the UK and Canada. A different blog amount is still never shown.
test("PL-G-069 graph: a New Zealand funds amount from a blog is not shown; the rest of the answer and the fixed line are", async () => {
  const out = await guest("You need to show NZD $15,000 per year for living costs. You also need a confirmed offer and health insurance for the visa. Apply early.",
    [{ url: REDIRECT, title: "iegc.nz" }])(NZ_ASK);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /15,000/, m);
  assert.match(m, /confirmed offer and health insurance/, m);
  assert.match(m, /Immigration New Zealand, checked 10 Dec 2026/, m);
});

test("PL-G-069 unit (10 Dec): the blog amount equal to the curated INZ figure is shown with the official line", async () => {
  const out = await guest("You need to show NZD $20,000 per year for living costs. You also need a confirmed offer and health insurance for the visa. Apply early.",
    [{ url: REDIRECT, title: "iegc.nz" }])(NZ_ASK);
  const m = out.response.message ?? "";
  assert.match(m, /NZD \$20,000 per year/, m);
  // 29 Dec: the body says a listed source by its short site name; the full page address is in the sources.
  assert.match(m, /immigration\.govt\.nz/, m);
  assert.ok(out.response.sources.some((s) => /immigration\.govt\.nz\/process-to-apply/u.test(s.url ?? "")), JSON.stringify(out.response.sources));
});

test("PL-G-069 graph: the same amount from the official page with its year is shown", async () => {
  const out = await guest("For 2025, Immigration New Zealand asks for NZD 20,000 a year for living costs. You also need a confirmed offer.",
    [{ url: REDIRECT, title: "immigration.govt.nz" }])(NZ_ASK);
  assert.match(out.response.message ?? "", /NZD 20,000/);
});

test("PL-G-064 live (8 Dec, rev 00117): an official, dated two-sentence amount answer keeps the fixed line after the chat-length cut", async () => {
  const text = "For an Australian student visa (Subclass 500), you must show proof of AUD 29,710 for 12 months of living costs, plus your first year of tuition fees and travel costs. Alternatively, you can show a personal annual income of AUD 87,856 if applying alone (as of 2025).";
  const out = await guest(text, [{ url: REDIRECT, title: "immi.homeaffairs.gov.au" }])(AU_ASK);
  const m = out.response.message ?? "";
  assert.match(m, /29,710/, m);
});

test("R2 (9 Dec): the same official answer with no year shows no amount; the model answer, which states none, is used", async () => {
  // 10 Dec: Australia has a curated figure now (AUD 29,710), so this undated answer carries amounts other than the curated one.
  const text = "For an Australian student visa (Subclass 500), you must show proof of AUD 24,505 for 12 months of living costs, plus your first year of tuition fees and travel costs. Alternatively, you can show a personal annual income of AUD 72,465 if applying alone.";
  const out = await guest(text, [{ url: REDIRECT, title: "immi.homeaffairs.gov.au" }])(AU_ASK);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /24,505|72,465/, m);
  assert.match(m, /Official figure \(Australian Government/, m);
  assert.match(m, /official pages publish the current amounts/, m);
});

test("PL-G-069 graph: a blog amount removed from a long answer still shows the fixed line", async () => {
  // 10 Dec: a blog amount other than the curated INZ figure (see above); the official INZ line is the fixed line now.
  const out = await guest("You need to show NZD $15,000 per year for living costs. You also need a confirmed offer. Health insurance is required. Plan early.",
    [{ url: REDIRECT, title: "iegc.nz" }])(NZ_ASK);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /15,000/, m);
  assert.match(m, /Official figure \(Immigration New Zealand/, m);
});

test("PL-G-064 graph: an answer that is only a blog amount falls back to the model answer, which states no amount", async () => {
  // 10 Dec: a blog amount other than the curated AUD 29,710; the official line is the fixed line now.
  const out = await guest("It is AUD 24,505.", [{ url: REDIRECT, title: "migrationblog.com.au" }])(AU_ASK);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /24,505/, m);
  assert.match(m, /Official figure \(Australian Government/, m);
  assert.match(m, /official pages publish the current amounts/, m);
});

// 010 review (9 Dec): on the grounded path the where-to-check line, which holds a fixed link, is added after the reply guard; Sources keeps only
// the web pages, and the link is never one of them.
// 077 review (10 Dec): shiksha.com is a consultancy source and is never shown, so this range keeps the estimate label (no shown web page).
test("010 graph (grounded): a blog-sourced pay range keeps the estimate label and the where-to-check line, never as a Source", async () => {
  const out = await guest("Medicine generally pays the most in India. Doctors usually earn ₹6 to ₹20 lakh a year, depending on the city.",
    [{ url: REDIRECT, title: "shiksha.com" }])("Which career pays the most in India?");
  const m = out.response.message ?? "";
  assert.match(m, /typical estimates/u, m);
  // Order: estimate label, check line, then the where-to-check line (tool lines from the finish node may follow).
  assert.match(m, /typical estimates[^\n]*\n\nAmounts change every year[^\n]*\n\nWhere to check \(not the source of these figures\)[^\n]*https:\/\/preprodpathlynks\.vidysea\.com\/career-library/u, m);
  // r36 (13 Dec): only the link-only source for the invite's bare path may name the page; never a source of the figures.
  assert.ok(!(out.response.sources ?? []).some(s => s.url.includes("career-library") && !s.id.startsWith("pathlynks-page-")), JSON.stringify(out.response.sources));
  if ((out.response.sources ?? []).some(s => s.id.startsWith("pathlynks-page-"))) assert.match(m, /: \/career-library(?:\n|$)/u, m);
});

// 077 review A/B (10 Dec): a search-results page is never shown as a source, so a range grounded only on one keeps the estimate label.
test("077 graph: a range whose only citation is a search-results page keeps the estimate label, never 'listed under Sources'", async () => {
  const out = await guest("Medicine generally pays the most in India. Doctors usually earn ₹6 to ₹20 lakh a year, depending on the city.",
    [{ url: "https://www.google.com/search?q=doctor+salary", title: "google.com" }])("Which career pays the most in India?");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /listed under Sources/u, m);
});

test("077 graph: a range grounded on a web page that is shown gets the 'listed under Sources' label, and that page is a Source", async () => {
  const out = await guest("Medicine generally pays the most in India. Doctors usually earn ₹6 to ₹20 lakh a year, depending on the city.",
    [{ url: "https://www.prepinsta.com/doctor-salary", title: "prepinsta.com" }])("Which career pays the most in India?");
  const m = out.response.message ?? "";
  assert.match(m, /listed under Sources/u, m);
  assert.doesNotMatch(m, /typical estimates/u, m);
  assert.ok((out.response.sources ?? []).some((s) => s.url.includes("prepinsta.com")), JSON.stringify(out.response.sources));
});

// R1 (9 Dec, live re-score b4374f45: PL-G-021, PL-G-040, PL-G-064): the guard removed the answer's lead sentence (it held an amount) and sent the one
// sentence left over ("Success depends heavily on building a strong technical skill set and a creative portfolio."). When the lead goes and fewer
// than two sentences are left, the guard returns undefined, so the caller uses the model-only answer, which states no amounts.
test("R1: lead sentence removed and one sentence left -> undefined (no fragment)", () => {
  const frag = "Animation careers in India pay freshers ₹25,000 a month at most studios. Success depends heavily on building a strong technical skill set and a creative portfolio.";
  assert.equal(withoutUnsourcedAmounts(frag, [{ title: "blog.example", url: REDIRECT }], "en", ""), undefined);
  const ru = "Masters tuition in Russia is about 250,000 rubles a year at public universities. Admissions require an undergraduate degree certificate, a passport, and a medical fitness certificate, all officially translated into Russian.";
  assert.equal(withoutUnsourcedAmounts(ru, [{ title: "applyrussia.example", url: REDIRECT }], "en", ""), undefined);
  const hi = "एनिमेशन में शुरुआत में 25,000 रुपये महीना मिलता है। अच्छा पोर्टफोलियो बनाना सबसे ज़रूरी है।";
  assert.equal(withoutUnsourcedAmounts(hi, [], "hi", ""), undefined);
});

test("R1: lead kept, or two sentences left after the lead went -> the rest is kept with the fixed line", () => {
  const leadKept = "Animation is a creative career in films, games and advertising. Freshers earn $400 a month. Build a strong portfolio.";
  const a = withoutUnsourcedAmounts(leadKept, [{ title: "blog.example", url: REDIRECT }], "en", "") ?? "";
  assert.match(a, /^Animation is a creative career in films, games and advertising\. Build a strong portfolio\./);
  assert.match(a, /official university, embassy or government page/);
  // A lead kept with one sentence is the answer itself, so it stays.
  const short = withoutUnsourcedAmounts("Animation is a creative career in films, games and advertising across India. Freshers earn $400 a month.", [{ title: "blog.example", url: REDIRECT }], "en", "") ?? "";
  assert.match(short, /^Animation is a creative career/);
  const twoLeft = "Tuition is €15,000 a year. Ireland has strong universities in Dublin and Cork. Many students also work part-time during term.";
  assert.match(withoutUnsourcedAmounts(twoLeft, [{ title: "blog.example", url: REDIRECT }], "en", "") ?? "", /^Ireland has strong universities/);
});

test("R1 graph (PL-G-040 live): a web answer cut to one stray sentence is replaced by the model answer", async () => {
  const out = await guest("Animators in India earn ₹3 lakh to ₹8 lakh a year at big studios. Success depends heavily on building a strong technical skill set and a creative portfolio.",
    [{ url: REDIRECT, title: "animationblog.example" }], "Animation is a creative career in films, games, ads and education, built on drawing, software skills and a strong portfolio.")("Tell me about animation as a career");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /^Success depends heavily/, m);
  assert.match(m, /Animation is a creative career in films, games, ads and education/, m);
});

// R2 (9 Dec, live re-score b4374f45: PL-G-059, PL-G-070): one official page among the sources let every amount through, including a blog's
// tuition range, with no date. An official source now keeps amounts only when the answer names the year, the same rule as the prompt.
test("R2 graph (PL-G-070 live): undated NZ$ and £ ranges beside an official page are not shown", async () => {
  const out = await guest("New Zealand generally comes out cheaper for a bachelor's degree because undergraduate courses typically range from about NZ$35,000 to NZ$55,000 per year, whereas many UK undergraduate degrees for international students start higher and can exceed £38,000 annually. However, most UK bachelor's degrees take three years instead of four, which can shorten your overall living costs.",
    [{ url: REDIRECT, title: "studywithnewzealand.govt.nz" }, { url: REDIRECT + "2", title: "topuniversities.com" }])("Which is cheaper for a bachelor degree, the UK or New Zealand?");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /35,000|55,000|exceed/, m);
  // 24 Dec: the only £38,000 left is the dated official range printed under the answer.
  assert.equal(m.split("38,000").length - 1, 1, m); assert.match(m, /£11,400–£38,000, .*Study UK, British Council, checked 24 Dec 2026/u, m);
});

test("R2 (PL-G-059 live, Hinglish): undated euro amounts beside an official source are removed", () => {
  const text = "Ireland mein non-EU students ke liye master's degree ki tuition fee aam taur par 12,000 euro se 35,000 euro per year tak hoti hai. Iske alawa, Irish Immigration Service Delivery ke mutabiq living expenses ke liye proof of funds ke taur par kam se kam 10,000 euro dikhana zaroori hai.";
  const out = withoutUnsourcedAmounts(text, [{ title: "study.eu", url: REDIRECT }, { title: "irishimmigration.ie", url: REDIRECT + "2" }], "hi-Latn", "");
  assert.ok(out === undefined || !/12,000|35,000|10,000/.test(out), String(out));
  const dated = "Irish Immigration Service Delivery ke mutabiq 2025 mein proof of funds ke taur par 10,000 euro dikhana zaroori hai.";
  assert.equal(withoutUnsourcedAmounts(dated, [{ title: "irishimmigration.ie", url: REDIRECT }], "hi-Latn", ""), dated);
});

// Review cycle 1 (9 Dec, reviewers A and B): a heading over the lead amount made the heading the "lead", and a surviving heading counted as a
// second sentence, so the fragment still went out.
test("R1 review: a heading never counts as the lead or as a sentence", () => {
  const src = [{ title: "blog.example", url: REDIRECT }];
  const headed = "## Salary\nFreshers earn ₹25,000 a month at most studios. Success depends heavily on building a strong portfolio and software skills.";
  assert.equal(withoutUnsourcedAmounts(headed, src, "en", ""), undefined);
  const tips = "Freshers earn ₹25,000 a month at most studios.\n**Tips:**\nSuccess depends heavily on building a strong portfolio and software skills.";
  assert.equal(withoutUnsourcedAmounts(tips, src, "en", ""), undefined);
  const bold = "**Costs:**\nTuition is about €15,000 a year at most colleges. Ireland has strong universities in Dublin and Cork. Many students also work part-time.";
  assert.match(withoutUnsourcedAmounts(bold, src, "en", "") ?? "", /Ireland has strong universities/);
  // 10 Dec (VY-G-033): the model-only caller no longer keeps the one sentence. The fragmentOk exception sent a one-line fragment out as
  // answered, so it was removed; the model-only path now treats a fragment like the web path does (see fix-10dec-rupee-range-keep).
  assert.equal(withoutUnsourcedAmounts(tips, [], "en", ""), undefined);
});

// Review cycle 2 (9 Dec, reviewer C): a greeting or an intro line ending in a colon took the lead slot, so the fragment still went out.
test("R1 review cycle 2: an opener is never the lead and never the second sentence", () => {
  const src = [{ title: "blog.example", url: REDIRECT }];
  const greet = "Great question! Animators in India earn ₹25,000 a month at most studios. Success depends heavily on building a strong technical skill set and a creative portfolio.";
  assert.equal(withoutUnsourcedAmounts(greet, src, "en", ""), undefined);
  const intro = "Here is what animation freshers can expect in India at present across studios:\nFreshers earn ₹25,000 a month at most studios.\nSuccess depends heavily on building a strong technical skill set and a creative portfolio.";
  assert.equal(withoutUnsourcedAmounts(intro, src, "en", ""), undefined);
  const enough = "Great question! Animators in India earn ₹25,000 a month at most studios. Build a strong portfolio of short films. Learn Maya or Blender well.";
  assert.match(withoutUnsourcedAmounts(enough, src, "en", "") ?? "", /Build a strong portfolio of short films\. Learn Maya or Blender well\./);
});

test("30 Dec (w21): the plain visa-money ask gets the checked card: only the checked figure, whatever the web answer says", async () => {
  for (const [ask, blog, figure, web] of [
    ["New Zealand student visa funds requirement?", "You need to show NZD $15,000 per year for living costs.", /NZD 20,000/, /15,000/],
    ["How much money must I show for an Australian student visa?", "It is AUD 24,505.", /AUD 29,710/, /24,505/],
  ] as const) {
    const m = (await guest(blog, [{ url: REDIRECT, title: "migrationblog.example" }])(ask)).response.message ?? "";
    assert.match(m, figure, m);
    assert.match(m, /This is only the money for living/, m);
    assert.doesNotMatch(m, web, m);
  }
});
