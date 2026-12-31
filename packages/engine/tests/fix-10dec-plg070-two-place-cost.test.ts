// PL-G-070 (10 Dec, PathLynks guest, live 90f75a7f): "Which is cheaper for a bachelor degree, the UK or New Zealand?" came back with
// "New Zealand generally comes out cheaper ... tuition fees are usually lower", no figure and no source (no_sourced_answer). The single-place
// curated figures stay silent on a two-place ask by design. A cost comparison of exactly two places that each have a curated official
// figure now carries both figures (hint and fixed dated lines with their official pages); tuition stays "depends on the university".
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { FIGURES, PAIR_LEAD, asksToExplain, dollarNamed, documentsHint, figureFor, figureHint, figureLine, workHint, figuresForCompare, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const UK_URL = "https://www.gov.uk/student-visa/money";
const NZ_URL = "https://www.immigration.govt.nz/process-to-apply/applying-for-a-visa/providing-evidence-and-documents-to-support-your-visa-application/student-fund-requirements";
const Q = "Which is cheaper for a bachelor degree, the UK or New Zealand?";

test("PL-G-070: a two-place cost comparison gets both official figures, in the order named", () => {
  const ids = (q: string) => figuresForCompare(q).map((f) => f.id);
  assert.deepEqual(ids(Q), ["uk_living_funds", "nz_living_funds"]);
  assert.deepEqual(ids("New Zealand or UK, which is cheaper to study in?"), ["nz_living_funds", "uk_living_funds"]);
  assert.deepEqual(ids("Germany vs UK, which is cheaper to live in?"), ["de_blocked_account", "uk_living_funds"]);
  assert.deepEqual(ids("Canada ya Australia, kahan padhai sasti hai?"), ["ca_living_funds", "au_living_funds"]);
  assert.deepEqual(ids("Ireland vs Germany cost of living for students"), ["ie_living_funds", "de_blocked_account"]);
  assert.deepEqual(ids("यूके या न्यूज़ीलैंड, कहाँ पढ़ाई सस्ती है?"), ["uk_living_funds", "nz_living_funds"]);
  // the single-place figure is unchanged: a two-place ask still has no single figure
  assert.equal(figureFor(Q), undefined);
});

test("PL-G-070 hostile: one place, three places, an uncurated place, no money word, visa fee, distress, child, tourist visa, loans, tuition-only get none", () => {
  for (const q of ["Which is cheaper, the UK or the USA?", "UK, Canada or Germany, which is cheapest?", "UK or New Zealand, which is better for a bachelor degree?",
    "UK or New Zealand visa fee, which is cheaper?", "UK vs New Zealand cost, I am so stressed", "UK or New Zealand cheaper for my 10 year old son at school?",
    "UK or New Zealand tourist visa, which is cheaper?", "UK or New Zealand education loan, which is cheaper?", "UK or New Zealand tuition fees, which is cheaper?",
    "Is the UK cheaper than it used to be?", "Canada vs Quebec cost of living", "UK or Austria, which is cheaper?", "Russia vs UK MBBS cost"]) {
    assert.deepEqual(figuresForCompare(q), [], q);
  }
});

test("PL-G-070: the hint names both figures; both amounts survive the amount guard, another amount does not", () => {
  const hint = guidanceHint(Q);
  assert.match(hint, /£1,\d{3}/u, hint);
  assert.match(hint, /NZD 20,000/u, hint);
  assert.match(hint, /depends on the university/u, hint);
  assert.doesNotMatch(hint, /lakh/u, "no rupee-range hint on a foreign compare");
  const text = "For living costs, the UK asks you to show £1,203 a month outside London, while New Zealand asks for NZD 20,000 a year. A blog says rent is NZD 35,000 a year.";
  const out = withoutUnsourcedAmounts(text, [], "en", hint) ?? "";
  assert.match(out, /NZD 20,000/u, out);
  assert.doesNotMatch(out, /35,000/u, out);
});

function guest(reply?: string, web: { title: string; url: string }[] = []) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const answer = reply ?? "New Zealand generally comes out cheaper for a bachelor's degree than the UK because tuition fees are usually lower. Both destinations also require significant living costs, which vary by institution and location.";
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: web })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string, partner = "pathlynks-preprod", context?: { q: string; a: string }[]) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner, ...(context ? { context } : {}) } as never);
}

test("PL-G-070 graph: the live qualitative reply gets both official dated lines and both government pages, once each", async () => {
  const out = await guest()(Q);
  const m = out.response.message ?? "";
  assert.match(m, /£1,\d{3}/u, m);
  assert.match(m, /NZD 20,000/u, m);
  for (const url of [UK_URL, NZ_URL]) {
    assert.ok(!m.includes(url), `the page is a source, not a long address in the text: ${m}`);
    assert.ok(out.response.sources.some((x) => x.url === url), JSON.stringify(out.response.sources));
  }
  // a one-place or uncurated compare is unchanged
  const us = await guest()("Which is cheaper, the UK or the USA?");
  assert.ok(!(us.response.message ?? "").includes(UK_URL), us.response.message);
});

test("PL-G-070 graph: stress and crisis compare turns carry no figure", async () => {
  for (const q of ["UK vs New Zealand cost, I am so stressed", "I want to die, UK or New Zealand which is cheaper"]) {
    const out = await guest()(q);
    assert.ok(!(out.response.message ?? "").includes(NZ_URL), `${q}: ${out.response.message}`);
  }
});

// Review round 1 (10 Dec): a "cheaper" word is not a study-cost ask on its own; a third place, a minor, distress or a non-study cost gets none.
test("PL-G-070 review: non-study cheaper asks, unknown third places, a minor's age, distress and dependants get no figures", () => {
  for (const q of ["Which is cheaper, flights from the UK to Canada?", "Is it cheaper to buy an iPhone in the UK or Canada?", "UK or Canada, which is cheaper for a family holiday?",
    "UK or Canada, which country has cheaper health insurance?", "Is UK cheaper than Canada for PR?", "UK or Canada, cheaper for IELTS",
    "UK or Canada cheaper for study? US", "UK or Canada cheaper for study? the States", "UK or Canada cheaper for study? Europe", "UK or Canada cheaper for study? Aus",
    "UK or Canada cheaper for study? Kiwi", "UK or Canada cheaper for study? Kyrgyzstan", "UK or Canada cheaper for undergraduate, I am 14 years old", "UK or Canada cheaper for study, I'm 16",
    "UK or Canada cheaper for study? I can't sleep", "UK or Canada cheaper for study? lonely and sad", "Ireland vs Northern Ireland, which is cheaper for study?",
    "UK or Canada cheaper for study with a dependent spouse"]) {
    assert.deepEqual(figuresForCompare(q), [], q);
  }
  // still found: lower-case "us" is the pronoun, NZ short form, New South Wales
  assert.deepEqual(figuresForCompare("Tell us, UK or Canada, which is cheaper to study in?").map((f) => f.id), ["uk_living_funds", "ca_living_funds"]);
  assert.deepEqual(figuresForCompare("is NZ or UK sasta for masters?").map((f) => f.id), ["nz_living_funds", "uk_living_funds"]);
  assert.match(guidanceHint(Q), /do not say which place is cheaper/u);
});

test("24 Dec (T-12): an open comparison of a degree in two countries gets both official figures; one about a single other point does not", () => {
  for (const q of ["Compare masters in computer science in Canada and Australia for an Indian student", "Canada aur Australia mein masters ki tulna karo", "कनाडा और ऑस्ट्रेलिया में मास्टर्स की तुलना करो",
    "Please compare a master's degree in Canada vs Australia", "compare Canada and Australia for masters in data science", "Compare MBA in Canada and Australia for international students."]) {
    assert.deepEqual(figuresForCompare(q).map((f) => f.id), ["ca_living_funds", "au_living_funds"], q);
  }
  assert.equal(figuresForCompare("Compare master's degree in CSE in the UK and Germany").length, 2);
  for (const q of ["Compare work rights after a masters in Canada and Australia", "Compare the ranking of masters degrees in Canada and Australia", "Compare masters in Canada, Australia and the UK", "Compare masters in Canada and Australia, I am 14 years old",
    "Compare BCom and BBA", "Compare masters in Canada and Australia for my GPA 7.5", "Compare masters in Canada and Australia admission requirements", "compare masters in canada and australia course content",
    "Compare masters in Canada and Australia, which universities are best", "Compare masters in Canada and Australia, my father died", "compare masters in canada and australia research quality", "Compare masters course content in Canada and Australia", "Compare a masters loan for Canada and Australia"]) assert.deepEqual(figuresForCompare(q), [], q);
});

test("PL-G-070 review graph: a lead line frames the figures as visa minimums; a page the reply cites is not repeated", async () => {
  const out = await guest()(Q);
  assert.ok((out.response.message ?? "").includes(PAIR_LEAD.en), out.response.message);
  const cites = await guest(`The UK asks you to show £1,203 a month outside London (${UK_URL}). New Zealand is often cheaper.`)(Q);
  const m = cites.response.message ?? "";
  assert.ok(m.split(UK_URL).length - 1 <= 1, m);
  assert.match(m, /NZD 20,000/u, m);
  assert.ok(!m.includes(NZ_URL) && cites.response.sources.some((x) => x.url === NZ_URL), "the other page is a source, not a long address in the text");
  assert.equal(cites.response.sources.filter((x) => x.url === UK_URL).length <= 1, true, JSON.stringify(cites.response.sources));
});

test("PL-G-070 review graph: a Hindi compare gets the Hindi lead and lines", async () => {
  const out = await guest("न्यूज़ीलैंड आम तौर पर सस्ता पड़ता है।")("यूके या न्यूज़ीलैंड, कहाँ पढ़ाई सस्ती है?");
  const m = out.response.message ?? "";
  assert.ok(m.includes(PAIR_LEAD.hi), m);
  assert.match(m, /£1,203[\s\S]*NZD 20,000/u, m);
  assert.ok([UK_URL, NZ_URL].every((u) => out.response.sources.some((x) => x.url === u)), JSON.stringify(out.response.sources));
});

test("27 Dec: an exam, visa or documents question in a talk that carries a budget gets no cost figures; a cost question in the same talk still does", () => {
  const talk = " (about the earlier question: comparing Canada and Ireland for masters data science, budget 30 lakh, leaning towards Ireland)";
  for (const q of ["which exam do I need?", "मास्टर्स के लिए कौन सा एग्जाम देना होगा?", "student visa rules?", "masters ke liye kaunsa exam dena hoga?", "वीज़ा के नियम क्या हैं?", "कौन सा टेस्ट देना होगा?", "एक्ज़ाम कौन सा देना होगा?", "pariksha kaun si deni hogi?"]) assert.deepEqual(figuresForCompare(q + talk), [], q);
  for (const q of ["total cost there", "aur wahan total kharcha kitna hoga?", "how much money do I need to show for the visa?", "वहाँ कुल खर्च कितना होगा?", "what should I do next?"]) assert.equal(figuresForCompare(q + talk).length, 2, q);
});

// Review round 2 (10 Dec).
test("PL-G-070 review 2: a work visa, a stated class or age, and more third places get none; budget and affordable study asks get both", () => {
  for (const q of ["UK or Canada cheaper for a work visa after study", "UK or Canada cheaper to study, my age is 16", "UK or Canada cheaper to study, class 10th",
    "UK or Canada cheaper to study? Mauritius", "UK, Canada, Estonia living cost for students", "Which is cheaper to study, UK or Canada or maybe somewhere else"]) {
    assert.deepEqual(figuresForCompare(q), [], q);
  }
  for (const q of ["UK vs Canada student budget per month", "United Kingdom or Canada, which one is more affordable for studies?"]) {
    assert.deepEqual(figuresForCompare(q).map((f) => f.id), ["uk_living_funds", "ca_living_funds"], q);
  }
});

test("PL-G-070 review 2 graph: the model's own wrong amounts are removed; only the official figures remain", async () => {
  const out = await guest("The UK needs about £900 a month and NZ needs NZD 15,000 a year. Tuition is around £12,000. New Zealand is often cheaper.")(Q);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /£900|15,000|£12,000/u, m);
  assert.match(m, /NZD 20,000/u, m);
  assert.match(m, /£1,\d{3}/u, m);
});

// 23 Dec (T-23, S-24, both graders): the budget was never used and the two official lines were long. Short lines, rupees, and what is left for the fees.
const T23 = "UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai";
const LEANS = "The UK suits you if a shorter course matters. Canada gives more time to work after the degree.";
test("23 Dec: a stated budget is set against each country's first-year living money, in the student's language", async () => {
  const m = (await guest(LEANS)(T23)).response.message ?? "";
  // £1,203 x 9 x 118.1 = 12.8 lakh; CAN$23,448 x 64.6 = 15.1 lakh
  // 30 Dec (w19, T-23): the UK or Canada MBA ask has its own table (tuition, living, total) and its verdict from code, not the all-subjects living lines and the fit block.
  assert.match(m, /- Rehna: lagbhag ₹12\.8 lakh \(London ke bahar £1,203 mahina, 9 mahine ke liye, GOV\.UK, 5 Dec 2026 ko dekha\)/u, m);
  assert.match(m, /- Rehna: lagbhag ₹15\.1 lakh \(Quebec ke bahar CAN\$23,448, Canada\.ca, 7 Dec 2026 ko dekha\)/u, m);
  assert.match(m, /^₹30 lakh mein UK zyada paas hai, par wahan bhi thoda kam padega\.\n[^\n]*₹32\.9–34 lakh[^\n]*\.\nCanada mein sirf pehla saal hi lagbhag ₹46\.3 lakh hai/u, m);
  assert.match(m, /22 Dec 2026 ke rate par/u, m);
  const en = (await guest(LEANS)("Germany or Ireland for a master's in computer science, which is better? My budget is 10 lakh")).response.message ?? "";
  assert.match(en, /leaves this for fees:\nGermany: nothing\nIreland: almost nothing\nA second year adds/u, en);
  const fees = (await guest(LEANS)("UK or Canada for an MBA, what is the living cost? My budget for fees is 30 lakh")).response.message ?? "";
  assert.match(fees, /₹12\.8 lakh/u, fees);
  assert.doesNotMatch(fees, /for fees:/u, "a budget for the fees alone does not pay the living money");
  const none = (await guest(LEANS)(Q)).response.message ?? "";
  assert.match(none, /₹12\.8 lakh/u, none);
  assert.doesNotMatch(none, /budget|for fees:/u, "no budget said, no sum");
});

test("23 Dec: a follow-up on the same two countries does not print the figures again", async () => {
  const first = ((await guest(LEANS)(T23)).response.message ?? "").slice(0, 1000); // the widget sends back the first 1,000 characters
  const again = (await guest(LEANS)("So which one do you recommend for me, in one line, and why?", "pathlynks-preprod", [{ q: T23, a: first }])).response.message ?? "";
  assert.doesNotMatch(again, /CAN\$23,448|First-year living money/u, again);
  const other = (await guest(LEANS)("Germany or Ireland, what is the total cost for an MBA?", "pathlynks-preprod", [{ q: T23, a: first }])).response.message ?? "";
  assert.match(other, /€11,904[\s\S]*€10,000/u, "another pair is printed");
});

// 24 Dec (T-12, T-23, S-24): the comparison names the official tuition too, from each country's own study site.
test("24 Dec: a comparison that names a level gets the official yearly tuition; a country without a figure is said so", async () => {
  const t12 = await guest("Both take one to two years.")("Compare masters in computer science in Canada and Australia for an Indian student");
  const m = t12.response.message ?? "";
  assert.match(m, /Official tuition for one year, international master's students \(Canada: an average; Australia: examples only\):\nCanada: average CAN\$24,028, about ₹15\.5 lakh \(EduCanada, checked 24 Dec 2026\)\nAustralia: no range is published; two examples for a Master of IT \(other subjects differ\): Southern Cross University AUD 26,000 \(about ₹[\d.]+ lakh\), University of Melbourne AUD 64,000 \(about ₹[\d.]+ lakh\) \(Study Australia, checked 28 Dec 2026\)/u, m);
  assert.equal(t12.response.sources.filter((x) => x.url?.startsWith("https://search.studyaustralia.gov.au/course/master-of-information-technology/")).length, 2, "each example has its own page");
  assert.ok(t12.response.sources.some((x) => x.url?.startsWith("https://www.educanada.ca/")), JSON.stringify(t12.response.sources));
  const t23 = (await guest(LEANS)(T23)).response.message ?? "";
  // 30 Dec (w19, T-23): for an MBA the UK and Canada have MBA figures, so no all-subjects range and no "no MBA figure" line.
  assert.match(t23, /- Tuition: lagbhag ₹20\.1–21\.3 lakh \(Teesside University £17,000, University of Derby £18,000; har university ka apna page, 30 Dec 2026 ko dekha\)/u, t23);
  assert.doesNotMatch(t23, /£9,000–£30,000|MBA ka alag official figure/u, t23);
  const bach = (await guest()(Q)).response.message ?? "";
  assert.match(bach, /bachelor's students \(not medicine\):\nUK: £11,400–£38,000/u, bach);
  assert.doesNotMatch(bach, /MBA fees/u, bach);
  const done = (await guest()("I finished my bachelor's. Compare the cost of a masters in UK and Canada")).response.message ?? "";
  assert.match(done, /master's students:\nUK: £9,000–£30,000/u, done);
  const none = await guest()("Compare the cost of a masters in Germany and Australia");
  assert.match(none.response.message ?? "", /Germany: state universities mostly charge no tuition, only a semester contribution of €70–€430;[^\n]*€1,500 a semester[^\n]*\(DAAD, checked 24 Dec 2026\)\nAustralia: no range is published; two examples/u);
  assert.deepEqual(none.response.sources.filter((x) => x.id.startsWith("fees-")).map((x) => new URL(x.url!).hostname), ["www.daad.de", "eurydice.eacea.ec.europa.eu", "search.studyaustralia.gov.au", "search.studyaustralia.gov.au"]);
  // 28 Dec: a bachelor's ask gets its own example, a Hinglish ask gets the same line in Hinglish, and an MBA ask gets no IT degree as a stand-in.
  assert.match((await guest()("Compare the cost of a bachelor's in Canada and Australia")).response.message ?? "", /Australia: no range is published; one example for a Bachelor of IT \(other subjects differ\): University of Canberra AUD 38,000 /u);
  assert.match((await guest()("Canada ya Australia, masters ka kharcha kahan kam hai?")).response.message ?? "", /Australia: koi range nahi hai; Master of IT ke do udaharan \(doosre subjects ki fees alag\): Southern Cross University AUD 26,000 /u);
  const mba = await guest()("Compare the cost of an MBA in Canada and Australia");
  assert.match(mba.response.message ?? "", /Australia: I have no official figure for this yet/u, mba.response.message ?? "");
  assert.ok(!mba.response.sources.some((x) => x.url?.includes("studyaustralia")), "no course page for an MBA");
  // 28 Dec (review): the examples are IT courses, so another subject gets neither them nor their pages; an IT ask still does.
  for (const q of ["Compare the cost of a masters in nursing in Canada and Australia", "Compare the cost of a master's in law in Canada and Australia", "Compare the cost of a masters in education in Canada and Australia", "Compare the cost of a master's degree in mechanical engineering in Canada and Australia", "Compare the cost of an education masters in Canada and Australia"]) {
    const other = await guest()(q);
    assert.doesNotMatch(other.response.message ?? "", /Master of IT/u, q);
    assert.ok(!other.response.sources.some((x) => x.url?.includes("studyaustralia")), q);
  }
  // The subject counts, not an ordinary word: "finance" as a verb names none, and a computing subject keeps the examples.
  for (const q of ["Compare the cost of a masters in data science in Canada and Australia", "Compare the cost of a masters in Canada and Australia, and how can I finance it?", "Compare the cost of masters in both Canada and Australia"]) assert.match((await guest()(q)).response.message ?? "", /two examples for a Master of IT/u, q);
  const open = await guest()("Germany vs UK, which is cheaper to live in?");
  assert.doesNotMatch(open.response.message ?? "", /Official tuition/u, "no level named, no fee line");
  assert.ok(!open.response.sources.some((x) => x.id.startsWith("fees-")));
});
test("28 Dec (S-24): an ask with no level, answered for one level, gets that level's official fees and pages; a reply about both or none gets none", async () => {
  const ask = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
  const one = await guest("I would lean towards Ireland, since most bachelor's degrees there are taught in English. Germany has strong technical universities.")(ask), m = one.response.message ?? "";
  assert.match(m, /bachelor's students \(not medicine\):\nGermany: state universities mostly charge no tuition[^\n]*\nIreland: €10,300–€29,000/u, m);
  assert.match(m, /\nGermany: about ₹[\d.]+ lakh; most state universities fit[^\n]*\nIreland: about ₹[\d.]+ lakh; /u, m);
  assert.deepEqual(one.response.sources.filter((x) => x.id.startsWith("fees-")).map((x) => new URL(x.url!).hostname), ["www.daad.de", "eurydice.eacea.ec.europa.eu", "www.educationinireland.com"]);
  assert.match((await guest("I would lean towards Ireland. Germany is still worth comparing for your bachelor's. Have you checked which Irish universities offer the course you want at bachelor's level?")(ask)).response.message ?? "", /bachelor's students \(not medicine\)/u);
  assert.match((await guest("I would lean towards Ireland for a master's in computer science. Germany has strong technical universities.")(ask)).response.message ?? "", /master's students:\nGermany: [^\n]*\nIreland: €12,000–€40,000/u);
  for (const reply of ["I would lean towards Ireland. Germany has strong technical universities.", "Ireland teaches most bachelor's and master's degrees in English. Germany has strong technical universities.",
    // a level the student already holds, or one for later, is not the level asked about
    "Ireland suits you; since you already have a bachelor's degree, check the fees. Germany has strong technical universities.", "I would lean towards Ireland. A master's can come later, and Germany is strong too.",
    "I would lean towards Ireland. With your B.Tech completed, Germany is open too.", "Main Ireland ki taraf jaunga. Bachelor's ke baad Germany bhi khula hai."]) {
    const none = await guest(reply)(ask);
    assert.doesNotMatch(none.response.message ?? "", /Official tuition/u, reply);
    assert.ok(!none.response.sources.some((x) => x.id.startsWith("fees-")), reply);
  }
  // the student's own words win: a level they named is never changed by the reply's
  assert.match((await guest("Both teach most bachelor's degrees in English.")("Germany or Ireland for a masters in computer science, budget 25 lakh, which is better?")).response.message ?? "", /master's students:\nGermany/u);
});

test("28 Dec (T-23): beside the official pages at most two other web pages stay, a video never; without official pages the list is unchanged", async () => {
  const web = [{ title: "Video", url: "https://www.youtube.com/watch?v=1" }, { title: "Blog A", url: "https://blog-a.example.com/x" }, { title: "Blog B", url: "https://blog-b.example.com/x" }, { title: "Blog C", url: "https://blog-c.example.com/x" }, { title: "UKVI", url: "https://www.gov.uk/browse/visas-immigration" }];
  const hosts = (r: Awaited<ReturnType<ReturnType<typeof guest>>>) => r.response.sources.map((x) => new URL(x.url!).hostname);
  const said = "The UK degree is shorter. Canada gives more time to work after the degree.";
  const cost = hosts(await guest(said, web)("Compare the cost of a masters in UK and Canada"));
  assert.deepEqual(cost.filter((h) => h.endsWith(".example.com")), [], cost.join(" ")); // 30 Dec (w19): beside official pages no other page stays (was two)
  assert.ok(cost.includes("www.educanada.ca") && cost.includes("www.gov.uk") && !cost.includes("www.youtube.com"), cost.join(" "));
  const plain = hosts(await guest("A longer course gives more time for projects.", web)("Is a longer course better for projects?"));
  assert.deepEqual(plain.filter((h) => h.endsWith(".example.com")).length, 0, plain.join(" ")); // 30 Dec (w19): gov.uk is an official page, so no blog stays beside it (was three)
  assert.ok(!plain.includes("www.youtube.com"), plain.join(" "));
});
test("25 Dec (T-16, T-21): an amount said with the currency in words, or after the number, is said too", () => {
  const short = (id: string, reply: string) => { const f = FIGURES.find((x) => x.id === id)!; return figureLine(f, "hi", reply) !== f.lines.hi; };
  for (const [id, reply] of [["de_blocked_account", "पहले वर्ष के लिए 11,904 यूरो का खाता, जिसमें से प्रति माह 992 यूरो मिलते हैं।"], ["de_blocked_account", "You need 11904 euros, EUR 992 a month."], ["de_blocked_account", "११,९०४ यूरो और ९९२ यूरो"],
    ["au_living_funds", "खर्च के लिए 29,710 ऑस्ट्रेलियन डॉलर दिखाने होते हैं।"], ["au_living_funds", "29,710 ऑस्ट्रेलियाई डॉलर"], ["au_living_funds", "रहने के लिए ऑस्ट्रेलियन डॉलर 29,710 दिखाने होंगे"], ["au_living_funds", "ऑस्ट्रेलियन डॉलर (AUD) 29,710"], ["au_living_funds", "Australian dollars 29,710"], ["au_living_funds", "You show A$29,710."], ["au_living_funds", "29,710 Australian dollars"], ["au_living_funds", "AU$29,710"],
    ["uk_living_funds", "लंदन में 1,570 पाउंड और बाहर £1,203"], ["ca_living_funds", "साल के 23,448 कनाडाई डॉलर"], ["ca_living_funds", "CAD 23,448"], ["ca_living_funds", "C$23,448"], ["nz_living_funds", "NZ$20,000 or 1,667 न्यूज़ीलैंड डॉलर"]] as const) assert.ok(short(id, reply), reply);
  for (const [id, reply] of [["de_blocked_account", "11,904 यूरो"], ["de_blocked_account", "11,904 students and 992 यूरो"], ["au_living_funds", "29,710 अमेरिकी डॉलर"], ["au_living_funds", "अमेरिकी डॉलर 29,710"], ["au_living_funds", "50,000 Australian dollars 29,710 students"], ["au_living_funds", "50 Australian dollars) 29,710 places"], ["au_living_funds", "29,710 डॉलर"], ["au_living_funds", "NZ$29,710"], ["ca_living_funds", "AUD 23,448"], ["ca_living_funds", "123,448 कनाडाई डॉलर"], ["au_living_funds", "29,710.50 Australian dollars"]] as const) assert.ok(!short(id, reply), reply);
});
test("28 Dec (T-16, live): a currency name the model garbled beside an official amount is put right, and that amount gets its dated line", async () => {
  assert.equal(dollarNamed("सालाना 23,448 केंबियाई डॉलर दिखाने होते हैं"), "सालाना 23,448 कनाडाई डॉलर दिखाने होते हैं");
  assert.equal(dollarNamed("साल के 29710 आस्टेलियाई डॉलर और 23,448 कैंडियाई डॉलर"), "साल के 29710 ऑस्ट्रेलियाई डॉलर और 23,448 कनाडाई डॉलर");
  for (const same of ["23,448 कनाडाई डॉलर", "23,448 कैनेडियन डॉलर", "29,710 ऑस्ट्रेलियन डॉलर", "20,000 न्यूज़ीलैंड डॉलर", "20,000 अमेरिकी डॉलर", "20,000 सिंगापुरी डॉलर", "50,000 केंबियाई डॉलर", "23,448 डॉलर", "23,448 छात्र और डॉलर", "1,23,448 केंबियाई डॉलर", "29,710 ज़िम्बाब्वियन डॉलर", "29,710 ब्रुनेई डॉलर", "23,448 कैरिबियन डॉलर", "23,448 कैरेबियाई डॉलर", "29,710 अमरीकी डॉलर", "29,710 अमेरिकन डॉलर", "20,000 नामीबियाई डॉलर", "23,448 सिंगापुरियन डॉलर", "\u095b़रूरी 23,448 रुपये", "23,448.50 केंबियाई डॉलर", "CAN$23,448", "€11,904 यूरो", "23,448 में डॉलर"])
    assert.equal(dollarNamed(same), same);
  const out = (await guest("कनाडा में स्टडी परमिट के लिए सालाना 23,448 केंबियाई डॉलर दिखाने होते हैं।")("और कनाडा के लिए कितने पैसे दिखाने होते हैं?")).response;
  assert.match(out.message ?? "", /23,448 कनाडाई डॉलर/u); assert.doesNotMatch(out.message ?? "", /केंबियाई/u);
  assert.match(out.message ?? "", /2026 को (?:जाँचा|देखा)/u, out.message);
});
test("28 Dec (T-16, live): no note to the model carries a raw 2026-12-10 date, which a Hindi reply copied", () => {
  for (const q of ["ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", "how much money do I need to show for Germany?", "Germany or Canada, which is cheaper for an Indian student?", "Can I work while studying in Ireland?", "Can I stay in Germany after my masters?"]) {
    const note = figureHint(q) + workHint(q);
    assert.match(note, /\(checked \d{1,2} \p{L}{3,4} 20\d{2}\)/u, q); assert.doesNotMatch(note, /20\d{2}-\d{2}-\d{2}/, q);
  }
});
test("24 Dec: a reply that already states every amount of a figure is not told them again", () => {
  const f = figureFor("how much money do I need to show for Germany?")!;
  const reply = "You show €11,904 for the first year, of which €11,904, and at most €992, a month.";
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const short = figureLine(f, lang, reply);
    assert.doesNotMatch(short, /11,904|992/u, short); assert.ok(!short.includes(f.source.url), short); /* 29 Dec (w8): no raw address */ assert.ok(short.length < f.lines[lang].length, short);
    assert.equal(figureLine(f, lang, "You show €11,904."), f.lines[lang], "one amount missing keeps the full line");
    assert.equal(figureLine(f, lang), f.lines[lang]);
  }
});
test("24 Dec: documents for a degree abroad name the application and the visa; a visa, loan or home ask is unchanged", () => {
  for (const q of ["what documents do I need to apply for a masters in Germany?", "Germany mein masters ke liye kaunse documents chahiye?", "जर्मनी में एडमिशन के लिए कौन से दस्तावेज़ चाहिए? masters"]) assert.match(documentsHint(q), /statement of purpose/u, q);
  for (const q of ["documents for a German student visa", "documents for an education loan for Canada", "documents for a Canada study permit", "documents to apply to a college in India", "how do I apply for a masters in Germany?"]) assert.equal(documentsHint(q), "", q);
});
test("24 Dec: asking to be told about studying somewhere is no search", () => {
  for (const q of ["Tell me about studying in the Netherlands", "I want to know more about higher studies in Canada", "Germany mein padhai ke baare mein batao", "जर्मनी में पढ़ाई के बारे में बताओ"]) assert.ok(asksToExplain(q), q);
  for (const q of ["BTech from Germany", "show me universities, tell me about studying there", "Tell me about universities in Germany", "masters in Germany dikhao"]) assert.ok(!asksToExplain(q), q);
});

// 24 Dec (T-21, both graders): "जर्मनी में पढ़ाई का खर्च कितना है?" got the visa money and no fee figure at all. 27 Dec: that general ask now gets the year's estimate; one that names a subject keeps these lines.
test("24 Dec: the cost of studying in Germany comes with the DAAD's fees before the visa money; a living or visa ask does not", async () => {
  const hi = await guest("ज़्यादातर सरकारी यूनिवर्सिटी में ट्यूशन फीस नहीं होती।")("जर्मनी में इंजीनियरिंग की पढ़ाई का खर्च कितना है?");
  const m = hi.response.message ?? "";
  assert.match(m, /जर्मनी में फीस: [^\n]*€70–€430[^\n]*€1,500[^\n]*।\n\nजर्मनी में रहना: [^\n]*€850[^\n]*\n\nआधिकारिक आँकड़ा[^\n]*€11,904/u, m);
  assert.ok(hi.response.sources.some((x) => x.url?.startsWith("https://www.daad.de/")), JSON.stringify(hi.response.sources));
  const en = await guest("Most state universities charge no tuition.")("How much is the total cost of studying in Germany?");
  assert.match(en.response.message ?? "", /Fees in Germany: state universities[^\n]*\.\n\nLiving in Germany: [^\n]*\n\nOfficial figure/u, en.response.message);
  const away = await guest("It depends on the city.")("I live in Delhi. How much does it cost to study in Germany?");
  assert.match(away.response.message ?? "", /Fees in Germany/u, away.response.message);
  for (const q of ["Living cost in Germany for a student?", "Germany student visa funds requirement?", "financial requirements for Germany", "How much money should I have in my account for Germany?", "money needed for Germany study", "What is the total cost of studying in Ireland?"]) {
    const r = await guest("It depends on the city.")(q);
    assert.doesNotMatch(r.response.message ?? "", /Fees in Germany/u, q);
    assert.ok(!r.response.sources.some((x) => x.url?.includes("daad.de")), q);
  }
  const said = await guest("State universities charge no tuition, only €70 to €430 a semester.")("How much is the total cost of studying in Germany?");
  assert.doesNotMatch(said.response.message ?? "", /Fees in Germany/u, "not said twice");
});

// 25 Dec (T-23, both graders): the sum and the fees stood there, and nothing said whether the fees fit.
test("25 Dec: a budget with a level says per country whether one year's fees fit what is left", async () => {
  const say = async (q: string): Promise<string> => (await guest(LEANS)(q)).response.message ?? "";
  // UK: 17.2 lakh left against 10.6-35.4; Canada: 14.9 left against an average of 15.5.
  // 27 Dec (T-23, both graders: too dense): the sum and the fit stand in one block after the fees, one line per country, and nothing is said twice.
  const t23 = await say(T23);
  // 30 Dec (w19, T-23): the MBA ask of the UK and Canada has its verdict first and one table of tuition, living and total; the old fit block (17.2 and 14.9 lakh left for fees) is gone.
  assert.match(t23, /- Kul: lagbhag ₹32\.9–34 lakh\nCanada \(pehla saal; master's 1 ya 2 saal ka hota hai, isliye doosra saal bhi lag sakta hai\):/u, t23);
  assert.doesNotMatch(t23, /₹17\.2 lakh|₹14\.9 lakh|fees ke liye:/u, t23);
  assert.equal(t23.match(/₹32\.9–34 lakh/gu)?.length, 2, "the verdict and the table's total, once each");
  assert.match((await guest("दोनों अच्छे हैं।")("यूके या कनाडा, मास्टर्स के लिए कौन सा बेहतर है? मेरा बजट 30 लाख है")).response.message ?? "", /₹30 लाख में से पहले साल का रहना निकालने के बाद फीस के लिए:\nयूके: लगभग ₹17\.2 लाख; कम फीस वाले कोर्स इसमें आते हैं, महंगे नहीं\n/u);
  const big = await say("Germany or UK for a master's in computer science, which is better? My budget is 60 lakh");
  assert.match(big, /Your ₹60 lakh budget, after the first year's living money, leaves this for fees:\nGermany: about ₹48\.2 lakh; most state universities fit, as they charge no tuition\nUK: about ₹47\.2 lakh; the official range fits\n/u, big);
  const small = await say("UK or Canada for a master's in computer science, which is better? My budget is 20 lakh");
  assert.match(small, /UK: about ₹7\.2 lakh; even the lowest official fee is more than this/u, small);
  for (const q of ["UK or Canada for a master's, which is better?", "UK or Canada, which is better? My budget is 30 lakh", "Germany or Ireland for a master's, which is better? My budget is 10 lakh"]) assert.doesNotMatch(await say(q), /\b(?:courses|range|fee|universities) (?:fits?|is more than this)/u, q);
});
// 27 Dec (T-21, both graders): "€11,904" stood in the answer and again in the source line, because the answer had left the monthly amount out.
test("27 Dec (T-21): a reply that gives the blocked account but not the monthly limit is told the limit only", () => {
  const f = figureFor("how much money do I need to show for Germany?")!;
  for (const [lang, reply, limit] of [["en", "You need a blocked account of €11,904 for the first year.", /at most €992 of that is released each month; a sponsor/u],
    ["hi-Latn", "Pehle saal ke liye €11,904 ka blocked account chahiye.", /isme se har mahine zyada se zyada €992 milte hain; blocked account ki jagah/u],
    ["hi", "पहले साल के लिए 11,904 यूरो का ब्लॉक्ड अकाउंट चाहिए।", /इसमें से हर महीने ज़्यादा से ज़्यादा €992 निकाले जा सकते हैं; ब्लॉक्ड अकाउंट की जगह/u]] as const) {
    const line = figureLine(f, lang, reply);
    assert.match(line, limit); assert.doesNotMatch(line, /11,904/u, line); assert.ok(!line.includes(f.source.url), line); /* 29 Dec (w8): no raw address */
  }
  assert.equal(figureLine(f, "en", "A blocked account pays €992 a month."), f.lines.en, "the year's amount is missing");
});
test("25 Dec (T-21): the short figure line stands on its own", () => {
  const f = figureFor("how much money do I need to show for Germany?")!, reply = "You show €11,904, and at most €992 a month.";
  assert.match(figureLine(f, "en", reply), /instead of the blocked account/u);
  assert.match(figureLine(f, "hi-Latn", reply), /^Blocked account ki jagah/u);
  assert.match(figureLine(f, "hi", reply), /^ब्लॉक्ड अकाउंट की जगह/u);
});
