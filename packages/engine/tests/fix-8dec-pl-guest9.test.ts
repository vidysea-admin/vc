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
import { figuresNamedIn, hasMoneyAmount, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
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
  assert.equal(out.response.state, "no_sourced_answer", "D-110: the state stays; only the line goes");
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
