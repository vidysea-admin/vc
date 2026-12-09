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
test("PL-G-010 review: a Hinglish stated interest ('biology pasand hai') frames the list too", () => {
  const out = resolveGuestFollowUp("Which of those pays the most in India?", [{ q: "mujhe biology pasand hai, kaunse career?", a: BIO_A }]);
  assert.ok(!/\(among [^)]*\bbiology\b/u.test(out), out);
});
