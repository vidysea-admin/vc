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

test("amounts: an official, dated amount stays; an official undated one stays with the check-the-current-figure line", () => {
  const dated = "For 2025, you must show NZD 20,000 a year (Immigration New Zealand). Plan early.";
  assert.equal(withoutUnsourcedAmounts(dated, [{ title: "immigration.govt.nz", url: REDIRECT }], "en", ""), dated);
  const undated = "You must show NZD 20,000 a year. Plan your funds early and keep bank statements ready for the application.";
  const out = withoutUnsourcedAmounts(undated, [{ title: "immigration.govt.nz", url: REDIRECT }], "en", "") ?? "";
  assert.match(out, /20,000/);
  assert.match(out, /official university, embassy or government page/);
  // A blog shown beside the official page does not change that; a blog alone does.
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
  const hl = withoutUnsourcedAmounts("Ireland mein masters ka kharcha 12,000 euro se 40,000 euro hai. Wahan padhai ki quality achhi hai aur kai universities hain.", [], "hi-Latn", "");
  assert.match(hl ?? "", /^Wahan padhai/);
  assert.match(hl ?? "", /official university, embassy ya government page/);
  const hi = withoutUnsourcedAmounts("आयरलैंड में मास्टर्स का खर्च 12,000 यूरो से 40,000 यूरो है। वहाँ पढ़ाई की गुणवत्ता अच्छी है और कई विश्वविद्यालय हैं।", [], "hi", "");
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

test("PL-G-069 graph: a New Zealand funds amount from a blog is not shown; the rest of the answer and the fixed line are", async () => {
  const out = await guest("You need to show NZD $20,000 per year for living costs. You also need a confirmed offer and health insurance for the visa.",
    [{ url: REDIRECT, title: "iegc.nz" }])("New Zealand student visa funds requirement?");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /20,000/, m);
  assert.match(m, /confirmed offer and health insurance/, m);
  assert.match(m, /official university, embassy or government page/, m);
});

test("PL-G-069 graph: the same amount from the official page with its year is shown", async () => {
  const out = await guest("For 2025, Immigration New Zealand asks for NZD 20,000 a year for living costs. You also need a confirmed offer.",
    [{ url: REDIRECT, title: "immigration.govt.nz" }])("New Zealand student visa funds requirement?");
  assert.match(out.response.message ?? "", /NZD 20,000/);
});

test("PL-G-064 live (8 Dec, rev 00117): an official, undated two-sentence amount answer keeps the fixed line after the chat-length cut", async () => {
  const text = "For an Australian student visa (Subclass 500), you must show proof of AUD 29,710 for 12 months of living costs, plus your first year of tuition fees and travel costs. Alternatively, you can show a personal annual income of AUD 87,856 if applying alone.";
  const out = await guest(text, [{ url: REDIRECT, title: "immi.homeaffairs.gov.au" }])("How much money must I show for an Australian student visa?");
  const m = out.response.message ?? "";
  assert.match(m, /29,710/, m);
  assert.match(m, /check the current figure on the official university, embassy or government page/, m);
});

test("PL-G-069 graph: a blog amount removed from a long answer still shows the fixed line", async () => {
  const out = await guest("You need to show NZD $20,000 per year for living costs. You also need a confirmed offer. Health insurance is required. Plan early.",
    [{ url: REDIRECT, title: "iegc.nz" }])("New Zealand student visa funds requirement?");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /20,000/, m);
  assert.match(m, /check the current figure on the official university, embassy or government page/, m);
});

test("PL-G-064 graph: an answer that is only a blog amount falls back to the model answer, which states no amount", async () => {
  const out = await guest("It is AUD 29,710.", [{ url: REDIRECT, title: "migrationblog.com.au" }])("How much money must I show for an Australian student visa?");
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /29,710/, m);
  assert.match(m, /official pages publish the current amounts/, m);
});

// 010 review (9 Dec): on the grounded path the where-to-check line, which holds a fixed link, is added after the reply guard; Sources keeps only
// the web pages, and the link is never one of them.
test("010 graph (grounded): a blog-sourced pay range keeps the estimate label and the where-to-check line, never as a Source", async () => {
  const out = await guest("Medicine generally pays the most in India. Doctors usually earn ₹6 to ₹20 lakh a year, depending on the city.",
    [{ url: REDIRECT, title: "shiksha.com" }])("Which career pays the most in India?");
  const m = out.response.message ?? "";
  assert.match(m, /typical estimates/u, m);
  // Order: estimate label, check line, then the where-to-check line (tool lines from the finish node may follow).
  assert.match(m, /typical estimates[^\n]*\n\nAmounts change every year[^\n]*\n\nWhere to check \(not the source of these figures\)[^\n]*https:\/\/preprodpathlynks\.vidysea\.com\/career-library/u, m);
  assert.ok(!(out.response.sources ?? []).some(s => s.url.includes("career-library")), JSON.stringify(out.response.sources));
});
