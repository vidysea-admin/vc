// score-pl-guest-9 (8 Dec, graded run a75d034b): PL-G-004 opened with "There is no single test" and listed the quiz only after;
// PL-G-010 and PL-G-014 answered a pay / fees follow-up with no range at all. The fixed model hint now asks for both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";

test("PL-G-004: a career-test ask tells the model to lead with the site's quiz, not 'no single test'", () => {
  for (const q of ["Is there a test that tells me which career suits me?", "Koi career test hai kya jo bataye mere liye kya sahi hai?", "Which quiz can tell me my stream?"]) {
    const h = guidanceHint(q);
    assert.match(h, /Career Discovery Quiz/u, q);
    assert.match(h, /no single test/u, q);
  }
});

test("PL-G-010 / PL-G-014: a pay or fees ask without a foreign country asks for a hedged range in rupees", () => {
  for (const q of ["Which of those pays the most in India?", "Aur fees kitni lagti hai?", "What is the salary of a doctor?", "इंजीनियरिंग की फीस कितनी है?"]) {
    const h = guidanceHint(q);
    assert.match(h, /hedged typical range in Indian rupees/u, q);
  }
});

test("hints stay silent where they do not belong", () => {
  assert.equal(guidanceHint("What is the scope of BCom in India?"), "");
  assert.equal(guidanceHint("Which test do I need for Canada, IELTS or PTE?").includes("Career Discovery Quiz"), false);
  // A foreign destination keeps its own hint; the rupee range never applies to it.
  const de = guidanceHint("What are the fees for masters in Germany?");
  assert.match(de, /specifically for Germany/u);
  assert.equal(de.includes("Indian rupees"), false);
  assert.equal(guidanceHint("Germany vs India, which has lower fees?").includes("Indian rupees"), false);
  assert.equal(guidanceHint("MBA fees in the US?").includes("Indian rupees"), false);
  // The hint carries no digits, so the amount guard's curated-figure allowance is unchanged.
  assert.equal(/\d/u.test(guidanceHint("Aur fees kitni lagti hai?")), false);
});

// score-pl-guest-9, second part (8 Dec, graded run a96d6c03): PL-G-021 gave rouble fees from a consultancy page with no caution (the guard did
// not know roubles); PL-G-061 and PL-G-072 repeated the official Canada funds figure but showed only a blog as its source; PL-G-066 opened the
// official UK figure line with the English "I don't have a sourced answer for this yet."
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NO_SOURCED_ANSWER_TEXT } from "../src/student/lang.js";
import { figureAmounts, figureFor, figuresNamedIn, hasMoneyAmount, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const REDIRECT9 = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc";

test("PL-G-021: rouble amounts are money amounts, and a consultancy rouble fee is not shown", () => {
  for (const s of ["about 150,000 to 400,000 rubles per year", "₽150,000 a year", "RUB 400,000", "400,000 roubles", "3 lakh rubles"]) assert.ok(hasMoneyAmount(s), s);
  const text = "For a Master's degree in Russia, international tuition fees typically range from about 150,000 to 400,000 rubles per year for standard programmes, while English-taught or top metropolitan university courses usually cost between 400,000 and 710,000 rubles per year for the 2026/27 academic year.";
  const out = withoutUnsourcedAmounts(text, [{ title: "applyrussia.com", url: REDIRECT9 }, { title: "itmo.ru", url: REDIRECT9 }], "en", "");
  assert.doesNotMatch(out ?? "", /150,000|710,000/);
});

test("PL-G-061 / PL-G-072: the official Canada funds figure is found in a reply in English or Hindi; other amounts are not", () => {
  assert.deepEqual(figuresNamedIn("one student outside Quebec shows CAN$23,448 a year for living expenses").map((f) => f.id), ["ca_living_funds"]);
  assert.deepEqual(figuresNamedIn("एक स्टूडेंट को प्रति वर्ष CAN$23,448 दिखाने होते हैं।").map((f) => f.id), ["ca_living_funds"]);
  assert.deepEqual(figuresNamedIn("London ke course par har mahine £1,570").map((f) => f.id), ["uk_living_funds"]);
  assert.deepEqual(figuresNamedIn("Tuition is CAN$25,000 a year."), []);
  assert.deepEqual(figuresNamedIn("23448 students applied last year."), []);
});

function guest9(answer: string, sources: { url: string; title: string }[], plain: string) {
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
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

test("PL-G-072 graph: the official Canada figure repeated from a blog answer also shows its official source", async () => {
  const out = await guest9("Yes, Indian students can apply for various scholarships in Canada, such as university-specific awards like the Lester B. Pearson International Scholarship. For a Canadian study permit applied for on or after 1 September 2026, one student outside Quebec shows CAN$23,448 a year for living expenses; tuition and travel are needed on top.",
    [{ url: REDIRECT9, title: "applyboard.com" }], "Many Canadian universities offer scholarships to international students.")("Can Indian students get scholarships in Canada?");
  const m = out.response.message ?? "";
  if (/23,448/.test(m)) assert.ok(out.response.sources.some((s) => /canada\.ca/.test(s.url ?? "")), JSON.stringify(out.response.sources));
});

test("PL-G-066 graph: the official UK figure line never stands under the English no-source line", async () => {
  const out = await guest9("", [], "")("UK student visa ke liye kitna paisa dikhana padta hai?");
  const m = out.response.message ?? "";
  assert.match(m, /£1,570/, m);
  assert.ok(!m.includes(NO_SOURCED_ANSWER_TEXT), m);
  // B1-4 (9 Dec, live rev 00134): no model text is left, so the reply is only the official dated figure with its GOV.UK page: answered ("ok").
  assert.equal(out.response.state, "ok", "the reply is only the official figure");
  assert.ok(out.response.sources.some((s) => /gov\.uk\/student-visa\/money/.test(s.url ?? "")), JSON.stringify(out.response.sources));
});

test("B1-4: a refused reply with no official figure keeps no_sourced_answer", async () => {
  const out = await guest9("", [], "")("Do students get jobs in the UK after studying there?");
  assert.doesNotMatch(out.response.message ?? "", /£1,570/u);
  assert.equal(out.response.state, "no_sourced_answer");
});

test("review (8 Dec): figure matching ignores decimals and other currencies; ₽ after the number is money; exam and tool asks get no hint", () => {
  for (const s of ["The minimum wage is £12.03 per hour.", "It costs £15.70 a week.", "Fees are CAN$234.48 per credit.", "In the US you need $1,570 a month.", "Rent is €1,570 a month."]) assert.deepEqual(figuresNamedIn(s), [], s);
  assert.deepEqual(figuresNamedIn("Outside London you show £1,203 a month.").map((f) => f.id), ["uk_living_funds"]);
  for (const s of ["The fee is 45,000 ₽ per year.", "45 000 руб в год"]) assert.ok(hasMoneyAmount(s), s);
  for (const q of ["Which test should I take for a career in law, like CLAT?", "When is the NEET test? I want the medical field"]) assert.doesNotMatch(guidanceHint(q), /Career Discovery Quiz/u, q);
  assert.match(guidanceHint("Kya koi करियर का टेस्ट hai?"), /Career Discovery Quiz/u);
  for (const q of ["How do I pay for the quiz?", "Does the career quiz cost anything?", "Which software package should I learn?"]) assert.doesNotMatch(guidanceHint(q), /Indian rupees/u, q);
  for (const q of ["What is the salary package of a CA?", "Does a pilot's pay scale grow fast?"]) assert.match(guidanceHint(q), /Indian rupees/u, q);
});

// score-pl-guest-9, third part (9 Dec, live on 63b0ec99): PL-G-010 and PL-G-014 still showed no range. The rupee hint asked for one, but the
// amount guard removed every unsourced money sentence and the model-only prompt forbade amounts. goal-00 (9 Dec, option a): on a turn that got
// the rupee hint, a generic Indian rupee range passes; a single exact amount, a named institution's fee and any foreign currency never do.
const RUPEE_Q = "Aur fees kitni lagti hai?";
const BLOG = [{ title: "shiksha.com", url: REDIRECT9 }];
test("rupee range: a generic rupee range passes on a rupee-hint turn, with the check line", () => {
  const hint = guidanceHint(RUPEE_Q);
  for (const s of [
    "Private engineering colleges usually charge about ₹1.5 to ₹4 lakh a year, while government colleges cost less.",
    "Government MBBS seats typically cost ₹10,000–₹1 lakh a year in total fees.",
    "Private medical colleges mein fees aam taur par ₹10 se 25 lakh saalana tak hoti hai.",
    "Freshers usually earn Rs 3 to 6 lakh a year, depending on the city.",
    "सरकारी कॉलेज में फीस लगभग ₹50,000 से ₹2 लाख सालाना होती है।",
  ]) {
    const out = withoutUnsourcedAmounts(`It depends on the college. ${s}`, BLOG, "en", hint) ?? "";
    assert.ok(out.includes(s), `${s}\n-> ${out}`);
    assert.match(out, /Amounts change every year/u, s);
  }
});
test("rupee range: single amounts, named institutions, foreign currency and no-hint turns are still removed", () => {
  const hint = guidanceHint(RUPEE_Q);
  for (const s of [
    "A private engineering college charges ₹3,50,000 a year.",
    "The fee is about 4 lakh rupees a year.",
    "IIT Bombay charges about ₹2 to ₹2.5 lakh a year.",
    "Manipal University fees are ₹4 to ₹5 lakh a year.",
    "In Russia it costs about ₹3 to ₹5 lakh, or $4,000 to $6,000 a year.",
    "Abroad it is $20,000 to $40,000 a year.",
    "Fees run ₹2 to ₹5 lakh, and the hostel alone is ₹1,20,000.",
    "Tuition is €1,500 to €3,000 a semester.",
  ]) {
    const out = withoutUnsourcedAmounts(`Fees depend on the college and the seat type you get. ${s}`, BLOG, "en", hint) ?? "";
    assert.ok(!out.includes(s), `${s}\n-> ${out}`);
  }
  const range = "Private engineering colleges usually charge about ₹1.5 to ₹4 lakh a year.";
  const plain = withoutUnsourcedAmounts(`Fees depend on the college and the seat type you get. ${range}`, BLOG, "en", guidanceHint("What is the scope of BCom in India?")) ?? "";
  assert.ok(!plain.includes(range), "a turn without the rupee hint keeps today's rule");
  const abroad = withoutUnsourcedAmounts(`Fees depend on the university and the city you pick. ${range}`, BLOG, "en", guidanceHint("What are the fees for masters in Germany?")) ?? "";
  assert.ok(!abroad.includes(range), "a foreign-destination turn never gets the rupee allowance");
});
test("rupee range: the hint allows a range only and still carries no digits", () => {
  const h = guidanceHint(RUPEE_Q);
  assert.match(h, /never one exact figure/u);
  assert.match(h, /named college/u);
  assert.equal(/\d/u.test(h), false);
});
test("PL-G-014 graph: a model-only fees answer keeps its rupee range and drops a single exact amount", async () => {
  const ask = guest9("", [], "Fees college par depend karti hai. Government colleges mein aam taur par ₹20,000 se ₹1 lakh saalana, private colleges mein ₹1.5 se 4 lakh tak. Ek college ki fees ₹3,45,000 hai.");
  const out = await ask(RUPEE_Q);
  const m = out.response.message ?? "";
  assert.match(m, /₹20,000 se ₹1 lakh/u, m);
  assert.doesNotMatch(m, /3,45,000/u, m);
  assert.match(m, /Rakam har saal badalti hai|Amounts change every year/u, m);
});
test("model-only answers on other turns are unchanged by the rupee rule", async () => {
  const out = await guest9("", [], "BCom opens roles in accounting, banking and finance, and many students add CA or an MBA later.")("What is the scope of BCom in India?");
  assert.match(out.response.message ?? "", /accounting, banking and finance/u);
});

// Review A and B (9 Dec, two blind reviews of the first cut): labels next to one amount, a bare second number, foreign currencies with a ₹
// elsewhere, names in any case or script, a name in another sentence, a foreign country in the answer, leftover figures and flat ranges.
test("rupee range review: every bypass the reviewers found is removed", () => {
  const hint = guidanceHint(RUPEE_Q);
  for (const s of [
    "Year 1 – ₹1,20,000, Year 2 – ₹1,30,000.",
    "Option 1 - ₹3,50,000 for the full course.",
    "The total is ₹3,50,000 - 4 years of study.",
    "Total ₹4,50,000 se 4 saal ka course.",
    "Fees are ₹2 to ₹5 lakh, or RM 20,000 to RM 30,000 in Malaysia.",
    "Fees are ₹2 to ₹5 lakh, or 40,000 to 60,000 baht.",
    "At iit bombay it is ₹2 to ₹2.5 lakh a year.",
    "आईआईटी में फीस ₹2 से ₹2.5 लाख सालाना है।",
    "दिल्ली विश्वविद्यालय में फीस ₹20,000 से ₹50,000 है।",
    "Fees are mostly 3,50,000 and range ₹2 to ₹5 lakh.",
    "Fees are ₹5 to ₹5 lakh a year.",
    "Fees are ₹8 to ₹3 lakh a year.",
    "TCS pays ₹3.36 to ₹7 LPA to freshers.",
    "Fees are ₹2 to ₹5 lakh, plus 2 lakh for the hostel.",
  ]) {
    const out = withoutUnsourcedAmounts(`Fees depend on the college and the seat type you get. ${s}`, BLOG, "en", hint) ?? "";
    assert.ok(!out.includes(s), `${s}\n-> ${out}`);
  }
  // A name in another sentence switches the range exception off for the whole answer.
  const two = "Manipal is a popular choice for many students. Fees there are usually ₹4 to ₹5 lakh a year.";
  const out = withoutUnsourcedAmounts(`Fees depend on the college and the seat type you get. ${two}`, BLOG, "en", hint) ?? "";
  assert.ok(!out.includes("₹4 to ₹5 lakh"), out);
});
test("rupee range review: a range in the third sentence, two ranges in one sentence and Devanagari digits pass", () => {
  const hint = guidanceHint(RUPEE_Q);
  const t = "It depends on the college. Seats differ a lot. Private colleges charge ₹1.5 to ₹4 lakh, government ones ₹20,000 to ₹1 lakh a year.";
  assert.ok((withoutUnsourcedAmounts(t, BLOG, "en", hint) ?? "").includes("₹1.5 to ₹4 lakh, government ones ₹20,000 to ₹1 lakh"));
  const d = "सरकारी कॉलेज में फीस लगभग २ से ५ लाख रुपये सालाना होती है।";
  assert.ok((withoutUnsourcedAmounts(`फीस कॉलेज पर निर्भर करती है। ${d}`, BLOG, "hi", hint) ?? "").includes(d));
});
const RUSSIA = "MBBS abroad is cheaper for some students. MBBS in Russia costs ₹3 to ₹5 lakh a year in tuition.";
test("rupee range review (graph): an answer naming a foreign country loses the range allowance", async () => {
  const out = await guest9("", [], RUSSIA)(RUPEE_Q);
  assert.doesNotMatch(out.response.message ?? "", /₹3 to ₹5 lakh/u, out.response.message);
});
test("rupee range review (graph): a non-rupee turn keeps a model answer with no amount and adds no check line", async () => {
  const out = await guest9("", [], "BCom opens roles in accounting, banking and finance; fees vary by college.")("What is the scope of BCom in India?");
  assert.doesNotMatch(out.response.message ?? "", /Amounts change every year|Rakam har saal/u);
});
test("rupee range review (graph): when the guard leaves too little, no amount leaks into the reply", async () => {
  const out = await guest9("", [], "Fees: ₹3,45,000.")(RUPEE_Q);
  assert.doesNotMatch(out.response.message ?? "", /3,45,000/u, out.response.message);
});
test("rupee range review (graph): a Hindi rupee turn keeps the range and adds the Hindi check line", async () => {
  const out = await guest9("", [], "फीस कॉलेज पर निर्भर करती है। सरकारी कॉलेज में फीस लगभग ₹50,000 से ₹2 लाख सालाना होती है।")("इंजीनियरिंग की फीस कितनी लगती है?");
  const m = out.response.message ?? "";
  assert.match(m, /₹50,000 से ₹2 लाख/u, m);
  assert.match(m, /रकम हर साल बदलती है/u, m);
});
test("rupee range review (graph): the check line is not left under an answer whose amount the chat cut removed", async () => {
  const out = await guest9("", [], "Fees depend on many things. Seat type matters a lot. The city matters too. Hostel adds more. Private colleges charge ₹1.5 to ₹4 lakh a year. Ek college ki fees ₹3,45,000 hai.")(RUPEE_Q);
  const m = out.response.message ?? "";
  assert.match(m, /Fees depend on many things/u, m);
  assert.doesNotMatch(m, /₹/u, m);
  assert.doesNotMatch(m, /Amounts change every year|Rakam har saal/u, m);
  // An amount inside the first two sentences keeps the line.
  const kept = await guest9("", [], "Fees depend on the college. Private colleges charge ₹1.5 to ₹4 lakh a year. The city matters too.")(RUPEE_Q);
  assert.match(kept.response.message ?? "", /₹1\.5 to ₹4 lakh[\s\S]*(?:Amounts change every year|Rakam har saal)/u, kept.response.message);
});
test("rupee range review, round 2: lower-case and Devanagari names, unlisted currencies and near-flat ranges are removed", () => {
  const hint = guidanceHint(RUPEE_Q);
  for (const s of [
    "apollo hospitals pay ₹4 to ₹8 lakh.",
    "At st xavier's college fees are ₹2 to ₹4 lakh.",
    "टीसीएस में सैलरी ₹3 से ₹7 लाख है।",
    "एमिटी में फीस ₹2 से ₹4 लाख है।",
    "Fees are ₹2 to ₹5 lakh or 2 to 3 million tenge.",
    "Fees are ₹2 to ₹5 lakh, about 3 to 5 lakh nepali rupees.",
    "Fees are ₹3,49,000 to ₹3,50,000 a year.",
  ]) {
    const out = withoutUnsourcedAmounts(`Fees depend on the college and the seat type you get. ${s}`, BLOG, "en", hint) ?? "";
    assert.ok(!out.includes(s), `${s}\n-> ${out}`);
  }
  assert.ok(hasMoneyAmount("Freshers earn 3 to 6 LPA in most companies."), "LPA is a money amount, so the check line follows it");
  const ok = "Private colleges charge ₹1.5 to ₹4 lakh a year, while good government colleges cost less.";
  assert.ok((withoutUnsourcedAmounts(`It depends on the college. ${ok}`, BLOG, "en", hint) ?? "").includes(ok));
});
test("rupee range review, round 2 (graph): an answer about kyrgyzstan or studying abroad loses the range allowance", async () => {
  for (const a of ["MBBS is popular there. in kyrgyzstan it costs ₹3 to ₹4 lakh a year.", "Many students go abroad for MBBS. It costs ₹3 to ₹4 lakh a year."]) {
    const out = await guest9("", [], a)(RUPEE_Q);
    assert.doesNotMatch(out.response.message ?? "", /₹3 to ₹4 lakh/u, a);
  }
});
test("rupee range review B (graph): a foreign country in lower case, Hinglish or Devanagari loses the range (only the graph check can catch these)", async () => {
  for (const a of [
    "Fees depend on the country. mbbs in russia costs ₹3 to ₹5 lakh a year.",
    "Fees country par depend karti hai. russia mein mbbs fees ₹3 se 5 lakh saalana hoti hai.",
    "फीस देश पर निर्भर करती है। रूस में एमबीबीएस की फीस ₹3 से ₹5 लाख सालाना है।",
    "Fees depend on the country. mbbs in the uk costs about ₹20 to ₹40 lakh a year.",
  ]) {
    const out = await guest9("", [], a)(RUPEE_Q);
    assert.doesNotMatch(out.response.message ?? "", /₹3 to ₹5|₹3 se 5|₹3 से ₹5|₹20 to ₹40/u, a);
  }
});
test("rupee range review B: a very long sentence is never kept as a range", () => {
  const long = `Fees are ₹1 to ₹2 lakh ${"and it depends on many things ".repeat(25)}a year.`;
  const out = withoutUnsourcedAmounts(`It depends on the college. ${long}`, BLOG, "en", guidanceHint(RUPEE_Q)) ?? "";
  assert.ok(!out.includes("₹1 to ₹2 lakh"), out);
});

// Blog-amount gap (9 Dec, after score-pl-guest-9): when the reply matched a curated official figure, the amount guard was skipped, so a blog's
// own amounts stood beside the official figure line. The guard now runs; only the curated figure's own digits pass unsourced.
test("blog-amount gap: a blog amount beside the official Germany figure is removed, the official figure stays", async () => {
  const out = await guest9("A private university in Germany charges about €12,500 a year in tuition, says one portal. For the student visa you must show €11,904 a year in a blocked account.",
    BLOG, "Germany needs a blocked account for the student visa.")("How much money do I need in the blocked account for Germany?");
  const m = out.response.message ?? "";
  assert.match(m, /11,904/u, m);
  assert.doesNotMatch(m, /12,500/u, m);
});
test("blog-amount gap: the same blog amount on a UK funds turn is removed, £1,570 stays", async () => {
  const out = await guest9("For a UK student visa you show living funds. Outside London that is £1,023 a month, and in London £1,334. One blog says rent alone is £950 a month.",
    BLOG, "The UK asks for proof of living funds.")("UK student visa ke liye kitna paisa dikhana padta hai?");
  const m = out.response.message ?? "";
  assert.match(m, /£1,570/u, m);
  assert.doesNotMatch(m, /£950/u, m);
});
// Review cycle 1 (9 Dec): the whole fact was the hint, so its "28 days" let a "£28" blog amount pass; and on a turn with no money ask the
// official figure was lost when the guard dropped the sentence it shared with a blog amount.
test("blog-amount gap review: a small blog amount that matches a number in the fact text is still removed", async () => {
  const out = await guest9("Living funds are £1,570 a month in London. A typical student spends about £28 a week on food.",
    BLOG, "The UK asks for proof of living funds.")("How much money for UK student visa?");
  const m = out.response.message ?? "";
  assert.match(m, /£1,570/u, m);
  assert.doesNotMatch(m, /£28/u, m);
});
test("blog-amount gap review: with no money ask, the official figure line stays when its sentence is dropped", async () => {
  const out = await guest9("The blocked account is €11,904 for the first year, but one blog says €12,500 or €11,904 plus €992. Public universities charge little tuition and are popular.",
    BLOG, "Germany has many public universities.")("i want to study in Germany, tell me about it");
  const m = out.response.message ?? "";
  assert.match(m, /11,904/u, m);
  assert.doesNotMatch(m, /12,500/u, m);
  assert.ok(out.response.sources.some((x) => x.id === "figure-de_blocked_account"), JSON.stringify(out.response.sources));
});
const UK_FIG = figureFor("How much money for UK student visa?")!;
test("blog-amount gap review 2: the model's own official sentence with '28 days' or '2026' stays; '£28' as money still goes", () => {
  const hint = ` ${figureAmounts(UK_FIG)}`;
  const ok = withoutUnsourcedAmounts("You must show £1,570 a month for a London course, held for at least 28 days in a row. The UK sets £1,203 a month outside London in 2026.", BLOG, "en", hint) ?? "";
  assert.match(ok, /28 days/u, ok);
  assert.match(ok, /£1,203 a month outside London in 2026/u, ok);
  const bad = withoutUnsourcedAmounts("Living funds are £1,570 a month in London, and students spend about £28 a week on food. Rent is 28 pounds a night.", BLOG, "en", hint) ?? "";
  assert.doesNotMatch(bad, /£28|28 pounds/u, bad);
  // A context number alone never makes a sentence pass.
  const alone = withoutUnsourcedAmounts("It costs £2026 to apply. Funds must be held for 28 days.", BLOG, "en", hint) ?? "";
  assert.doesNotMatch(alone, /£2026/u, alone);
});
test("blog-amount gap review 2: a one-digit or trailing-sign blog amount beside the official figure is removed", () => {
  const hint = ` ${figureAmounts(UK_FIG)}`;
  for (const s of ["You need £1,570 a month in London plus a £9 booking fee.", "You need £1,570 a month, held for 28 days, and one blog adds 28 £ for the test.",
    "You need £1,570 a month in London; blogs say 28 quid a day."]) {
    const out = withoutUnsourcedAmounts(s, BLOG, "en", hint) ?? "";
    assert.ok(!out.includes(s), out);
  }
});

// 010 amount gap (9 Dec, goal-1b option a): a model rupee range has no page behind it, so Sources stayed empty. The range is now labelled as an
// estimate, and a pay range gets one fixed "where to check" page (the PathLynks Career Library, which shows a salary midpoint per career
// area), labelled as not the source of the figures. It sits in the text tail, never in Sources. A fee range has no fitting fixed page: label only.
import { splitAmountTail } from "../src/tools/catalog.js";
import { PATHLYNKS_PREPROD } from "../src/tools/navigate.js";
const CL = `${PATHLYNKS_PREPROD}/career-library`;
test("010: a pay range is labelled an estimate and gets the Career Library as 'where to check', after the check line", () => {
  const hint = guidanceHint("Which of those pays the most in India?");
  const out = withoutUnsourcedAmounts("Medicine generally pays the most. Doctors usually earn ₹6 to ₹20 lakh a year, depending on the city.", [], "en", hint) ?? "";
  assert.match(out, /typical estimates, not figures from a cited source/u, out);
  assert.match(out, /Where to check \(not the source of these figures\)/u, out);
  assert.ok(out.includes(CL), out);
  // The link line comes last: the reply guard refuses links in its input, so the caller adds it after the guard.
  assert.ok(out.endsWith(CL), out);
  const split = splitAmountTail(out, "en");
  assert.ok(split, out);
  assert.ok(split.body.endsWith("depending on the city."), split.body);
  assert.ok(split.tail.includes("estimates") && split.tail.includes("Amounts change every year") && !split.tail.includes(CL), split.tail);
  assert.ok(split.where?.includes(CL), String(split.where));
});
test("010: a fee range gets the estimate label only, with no filler link", () => {
  const out = withoutUnsourcedAmounts("It depends on the college. Private engineering colleges usually charge about ₹1.5 to ₹4 lakh a year.", BLOG, "en", guidanceHint(RUPEE_Q)) ?? "";
  assert.match(out, /typical estimates/u, out);
  assert.doesNotMatch(out, /Where to check|career-library/u, out);
});
test("010 review A/B: fee ranges worded with pay / package get no salary link; live-shaped pay answers and Devanagari salary words do", () => {
  const hint = guidanceHint(RUPEE_Q);
  for (const t of [
    "It depends on the college. Private engineering colleges: students usually pay about ₹1.5 to ₹4 lakh a year.",
    "It depends on the college. The total package for a private BTech is about ₹1.5 to ₹4 lakh a year.",
    "It depends on the hostel. The hostel package costs ₹60,000 to ₹1,20,000 a year.",
    "Doctors earn well, but tuition at private colleges runs ₹10 to ₹25 lakh a year.",
  ]) {
    const out = withoutUnsourcedAmounts(t, [], "en", hint) ?? "";
    assert.doesNotMatch(out, /career-library/u, out);
  }
  // Rev 00124 live text (PL-G-011 turn 2): "pays the most" and "compensation" with no fee word.
  const live = withoutUnsourcedAmounts("Medicine generally pays the most among these options. Medicine typically ranges from ₹8,00,000 to ₹25,00,000 per annum, biotechnology from ₹3,00,000 to ₹10,00,000 per annum, though exact compensation varies by city and experience.", [], "en", guidanceHint("Which of those pays the most in India?")) ?? "";
  assert.ok(live.endsWith(CL), live);
  const hi = withoutUnsourcedAmounts("डॉक्टर की तनख्वाह आम तौर पर ₹6 से ₹20 लाख सालाना होती है।", [], "hi", guidanceHint("डॉक्टर की सैलरी कितनी होती है?")) ?? "";
  assert.ok(hi.includes(CL), hi);
});
test("010: no label when no range passed, nor on an official-source answer", () => {
  const none = withoutUnsourcedAmounts("Fees depend on the college. A private college charges ₹3,50,000 a year.", BLOG, "en", guidanceHint(RUPEE_Q)) ?? "";
  assert.doesNotMatch(none, /estimates|Where to check/u, none);
  const official = withoutUnsourcedAmounts("Fees are ₹1.5 to ₹4 lakh a year.", [{ title: "nirfindia.org", url: "https://www.nirfindia.org/" }, { title: "ugc.gov.in", url: "https://www.ugc.gov.in/" }], "en", guidanceHint(RUPEE_Q)) ?? "";
  assert.doesNotMatch(official, /estimates|Where to check/u, official);
  assert.equal(splitAmountTail("Plain answer with no tail.", "en"), undefined);
});
test("010: Hindi and Hinglish labels", () => {
  const hint = guidanceHint("doctor ki salary kitni hoti hai?");
  const hl = withoutUnsourcedAmounts("Doctor aam taur par ₹6 se ₹20 lakh saalana kamate hain.", [], "hi-Latn", hint) ?? "";
  assert.match(hl, /andaaze/u, hl);
  assert.match(hl, /Kahan check karein/u, hl);
  assert.ok(hl.includes(CL), hl);
  const hi = withoutUnsourcedAmounts("डॉक्टर आम तौर पर ₹6 से ₹20 लाख सालाना कमाते हैं।", [], "hi", guidanceHint("डॉक्टर की सैलरी कितनी होती है?")) ?? "";
  assert.match(hi, /अनुमान/u, hi);
  assert.match(hi, /कहाँ देखें/u, hi);
});
test("010 graph: a model-only pay answer shows the label and the where-to-check line, and Sources stays empty", async () => {
  const q = "Aur salary kitni milti hai?";
  const out = await guest9("", [], "Salary city aur experience par depend karti hai. Doctors aam taur par ₹6 se ₹20 lakh saalana kamate hain.")(q);
  const m = out.response.message ?? "";
  assert.match(m, /₹6 se ₹20 lakh/u, m);
  assert.match(m, /andaaze|typical estimates/u, m);
  assert.ok(m.includes(CL), m);
  // r36 (13 Dec): the page may come back only as the link-only source for the invite's bare path (id "pathlynks-page-"), which the widget
  // shows as a button and never lists under Sources; never as a source of the figures.
  const srcs = (out.response.sources ?? []) as { id: string; url?: string }[];
  assert.ok(!srcs.some((s) => (s.url ?? "").includes("career-library") && !s.id.startsWith("pathlynks-page-")), JSON.stringify(srcs));
  if (srcs.some((s) => s.id.startsWith("pathlynks-page-"))) assert.match(m, /: \/career-library(?:\n|$)/u, m);
});

// R1 review B (9 Dec) kept the one sentence left after a model-only lead amount went. 10 Dec (VY-G-033, approved by goal-0a): that rule sent
// a one-line fragment out marked as answered ("saath mein medical ... alag se judta hai"), which graders failed. A fragment is no answer on
// the model-only path either, so the turn ends in the honest no-sourced reply, never the fragment and never the removed amount.
test("R1 review, 10 Dec: a model-only rupee answer whose lead amount went is no answer, not a fragment", async () => {
  const out = await guest9("", [], "Ek college ki fees ₹3,45,000 saalana hai. Government colleges aam taur par private colleges se kaafi sasti padti hain, isliye dono ki list banao.")(RUPEE_Q);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /3,45,000/u, m);
  assert.doesNotMatch(m, /Government colleges aam taur par private colleges se kaafi sasti/u, m);
  assert.equal(out.response.state, "no_sourced_answer", m);
});
