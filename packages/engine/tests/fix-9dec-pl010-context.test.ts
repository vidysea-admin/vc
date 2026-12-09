// PL-G-010 (9 Dec, live walk on ee0ef5aa): "Which of those pays the most in India?" after a biology careers list was carried as
// "(among biology medicine biotechnology microbiology engineering)": "biomedical engineering" became plain "engineering" and the student's own
// interest ("likes biology") became an option, so the answer said "Engineering pays the most".
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";

const BIO_A = "If you like biology, good career options include medicine, biotechnology, microbiology, biomedical engineering, and clinical research. You can also explore forensic science or environmental science depending on your specific interests.";
const BIO = [{ q: "What are good careers for someone who likes biology?", a: BIO_A }];

test("PL-G-010: a qualified field ('biomedical engineering') is not carried as the bare field", () => {
  const out = resolveGuestFollowUp("Which of those pays the most in India?", BIO);
  assert.match(out, /medicine/u, out);
  assert.match(out, /biotechnology/u, out);
  assert.doesNotMatch(out, /\bengineering\b(?! *[a-z]*\))/u, out);
  assert.ok(!/\(among [^)]*\bengineering\b/u.test(out), out);
});
test("PL-G-010: the student's own interest in the list question is the frame, not an option", () => {
  const out = resolveGuestFollowUp("Which of those pays the most in India?", BIO);
  assert.ok(!/\(among [^)]*\bbiology\b/u.test(out), out);
});
test("PL-G-010 control: a plain listed field and a two-word field pair still carry", () => {
  const out = resolveGuestFollowUp("Which of those pays the most?", [{ q: "What are good careers after 12th science?", a: "Good options include engineering, medicine, civil engineering and pharmacy." }]);
  assert.match(out, /engineering/u, out);
  assert.match(out, /medicine/u, out);
  const cmp = resolveGuestFollowUp("Which of those is easier?", [{ q: "Should I pick biology or maths?", a: "Biology suits medicine; maths suits engineering." }]);
  assert.match(cmp, /biology|maths/u, cmp);
});
const among = (s: string): string => s.match(/\(among ([^)]*)\)/u)?.[1] ?? "";
test("PL-G-010 review: engineering branches keep the field ('electrical engineering', 'chemical engineering')", () => {
  const out = resolveGuestFollowUp("Which of those pays the most?", [{ q: "Careers after 12th?", a: "Options: mechanical engineering, electrical engineering, chemical engineering and medicine." }]);
  assert.match(among(out), /engineering/u, out);
  assert.match(among(out), /medicine/u, out);
});
test("PL-G-010 review: 'graphic design' and 'physical education' are options, not dropped", () => {
  const d = resolveGuestFollowUp("Which of those pays the most?", [{ q: "Careers after 12th?", a: "Options: graphic design, law, medicine." }]);
  assert.match(among(d), /design/u, d);
  // "education" is not in the closed topic vocabulary (never carried, before or after this rule); "medicine" after "sports" must stay.
  const e = resolveGuestFollowUp("Which of those pays the most?", [{ q: "Careers after 12th?", a: "Options: sports medicine, physical education, law." }]);
  assert.match(among(e), /medicine/u, e);
  assert.match(among(e), /law/u, e);
});
test("PL-G-010 review: interests the student is choosing between stay options", () => {
  const out = resolveGuestFollowUp("Which of those pays the most?", [{ q: "I like biology and chemistry, which is better?", a: "Biology leads to medicine and biotechnology; chemistry leads to pharmacy." }]);
  assert.match(among(out), /biology/u, out);
  assert.match(among(out), /chemistry/u, out);
});
test("PL-G-010 review: an interest the answer lists as its own option stays", () => {
  const out = resolveGuestFollowUp("Which of those pays the most?", [{ q: "Careers if I love medicine?", a: "Options: surgery, nursing, medicine, pharmacy." }]);
  assert.match(among(out), /medicine/u, out);
});
// PL-G-011 (9 Dec, live on cc57f144): "What should I study in 11th for that one?" after "Which of those pays the most in India?" (answer: "Medicine
// generally pays the most…") was carried back to the first biology question, so the answer was about biology in general, not medicine.
const PAY_A = "Medicine generally pays the most among these options due to clinical practice demands and specialized training requirements. Typical earnings for medicine range from ₹6,00,000 to ₹1,00,00,000 per year, for biotechnology from ₹3,00,000 to ₹15,00,000 per year, and for microbiology from ₹2,50,000 to ₹10,00,000 per year.";
const PICKED = [...BIO, { q: "Which of those pays the most in India?", a: PAY_A }];
test("PL-G-011: 'that one' after a 'which of those pays the most' answer is the option that answer picked", () => {
  for (const q of ["What should I study in 11th for that one?", "What should I study in 11th for it?", "11th me uske liye kya padhu?", "Which entrance exam for that?", "How long does it take to become that?"]) {
    const out = resolveGuestFollowUp(q, PICKED);
    assert.match(out, /\(about medicine\)/u, `${q} => ${out}`);
    assert.doesNotMatch(out, /follow-up to|biology/u, `${q} => ${out}`);
  }
});
test("PL-G-011 controls: no pick, no single winner, or a subject of its own carries nothing new", () => {
  // The newest turn was not a pick among options.
  const plain = resolveGuestFollowUp("What should I study in 11th for that one?", BIO);
  assert.doesNotMatch(plain, /\(about /u, plain);
  // The pick answer named no single winner in its first sentence.
  const tie = resolveGuestFollowUp("What should I study in 11th for that one?", [...BIO, { q: "Which of those pays the most in India?", a: "It depends on the college and city; all three can pay well." }]);
  assert.doesNotMatch(tie, /\(about /u, tie);
  // A subject of its own is a new question.
  const own = resolveGuestFollowUp("What should I study in 11th for law?", PICKED);
  assert.doesNotMatch(own, /\(about medicine\)/u, own);
  // A list ask still points at the list.
  const list = resolveGuestFollowUp("Which of those is the easiest?", PICKED);
  assert.doesNotMatch(list, /\(about medicine\)/u, list);
  // Small talk is not a question about the pick.
  const thanks = resolveGuestFollowUp("Thanks, that helps", PICKED);
  assert.equal(thanks, "Thanks, that helps");
});
test("PL-G-011 review: the winner is the one option the pick answer names; two, a negation or none carry nothing", () => {
  const withA = (a: string) => [...BIO, { q: "Which of those pays the least in India?", a }];
  const least = resolveGuestFollowUp("What should I study in 11th for that one?", withA("Microbiology usually pays the least of these at the start. Medicine pays the most."));
  assert.match(least, /\(about microbiology\)/u, least);
  for (const a of ["Medicine pays the most, but biotechnology is the best for research.", "Not medicine; biotechnology pays the least here.", "It depends on the city. Medicine pays the most."]) {
    const out = resolveGuestFollowUp("What should I study in 11th for that one?", withA(a));
    assert.doesNotMatch(out, /\(about /u, `${a} => ${out}`);
  }
});
test("PL-G-011 review: a bare 'it/that' about the answer's claim is not the pick ('Is that true?'); Hindi 'iske liye' is", () => {
  for (const q of ["Is that true?", "What does that mean?", "Is it worth it?"]) {
    const out = resolveGuestFollowUp(q, PICKED);
    assert.doesNotMatch(out, /\(about medicine\)/u, `${q} => ${out}`);
  }
  for (const q of ["इसके लिए क्या पढ़ूँ?", "iske liye 11th me kya padhna hai?"]) {
    const out = resolveGuestFollowUp(q, PICKED);
    assert.match(out, /\(about medicine\)/u, `${q} => ${out}`);
  }
});
test("PL-G-010 review: a Hinglish stated interest ('biology pasand hai') frames the list too", () => {
  const out = resolveGuestFollowUp("Which of those pays the most in India?", [{ q: "mujhe biology pasand hai, kaunse career?", a: BIO_A }]);
  assert.ok(!/\(among [^)]*\bbiology\b/u.test(out), out);
});

// PL-G-037 (9 Dec, live re-score b4374f45): "These fields rely on analytical and problem-solving skills" put "skills" among the options, and the
// model answered "Skills learning takes the fewest years". "skills" frames a list; it is never one of its options.
test("PL-G-037: 'skills' in the list answer is not carried as an option", () => {
  const a = "If you like maths, great career options include data science, software engineering, actuarial science, finance, and economics. These fields rely heavily on analytical and problem-solving skills.";
  const out = resolveGuestFollowUp("Which of these needs the fewest years of study?", [{ q: "What are good careers for someone who likes maths?", a }]);
  assert.match(out, /\(among [^)]*data science/u, out);
  assert.doesNotMatch(out, /\bskills?\b/u, out);
});

// PL-G-041 (9 Dec, live re-score b4374f45): "where can I study animation?" named NIFT, a fashion institute. Both guidance prompts now name a
// college only when it is known for that exact field, else the course type. This test proves the prompt wiring only; the model outcome is
// proved by the next live re-score of PL-G-041.
test("PL-G-041: both guidance prompts name an institute only for its own field", async () => {
  const { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, INSTITUTE_FIELD_LINE } = await import("../src/student/lang.js");
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) assert.ok(p.includes(INSTITUTE_FIELD_LINE));
  assert.match(INSTITUTE_FIELD_LINE, /NIFT/u);
});
