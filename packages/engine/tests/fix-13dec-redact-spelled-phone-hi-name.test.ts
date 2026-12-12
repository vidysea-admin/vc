// r36 privacy review B (13 Dec 2026): a carried earlier question went to the model with a phone number spelled out in words
// ("nine eight seven six ...") and with a Devanagari name ("मेरा नाम राहुल है") unmasked. guestModelQuestion is the redaction floor for
// every PathLynks guest model call, so both are masked there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guestModelQuestion, resolveGuestFollowUp } from "../src/student/graph.js";
import { SPEAKERS } from "./student-fixtures.js";

const red = (s: string) => guestModelQuestion(s, SPEAKERS);

test("redact: a phone number spelled out in English, Hinglish or Hindi words is masked", () => {
  const cases: Array<[string, RegExp]> = [
    ["doctor banna hai, my phone is nine eight seven six five four three two one zero", /nine eight|three two one/iu],
    ["call me on nine eight double seven six five four three two one", /nine eight|three two one/iu],
    ["mera number nau aath saat chhe paanch chaar teen do ek shunya hai", /nau aath|teen do ek/iu],
    ["मेरा नंबर नौ आठ सात छह पांच चार तीन दो एक शून्य है", /नौ आठ|दो एक/u],
    ["my number is 98765 four three two one zero", /98765|two one zero/iu],
  ];
  for (const [q, leak] of cases) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
});

test("redact: a phone number in Devanagari digits is masked (already by the identifier floor)", () => {
  const out = red("मेरा फ़ोन ९८७६५४३२१० है");
  assert.doesNotMatch(out, /९८७६/u, out);
  assert.match(out, /\[(?:phone|number removed)\]/u);
});

test("redact: a Devanagari name after 'मेरा नाम' (or a relative's 'का नाम') is masked; the study goal stays", () => {
  const cases: Array<[string, RegExp, RegExp]> = [
    ["मेरा नाम राहुल है, मुझे डॉक्टर बनना है", /राहुल/u, /डॉक्टर/u],
    ["मेरा नाम राहुल शर्मा है", /राहुल|शर्मा/u, /मेरा नाम/u],
    ["मेरा नाम है प्रिया, मुझे CA बनना है", /प्रिया/u, /CA/u],
    ["मेरे भाई का नाम अमित है, वो इंजीनियर है", /अमित/u, /इंजीनियर/u],
    ["मेरी बहन का नाम सुनीता वर्मा है", /सुनीता|वर्मा/u, /बहन/u],
  ];
  for (const [q, leak, keep] of cases) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, keep, `${q} -> ${out}`);
    assert.match(out, /\[name\]/u, q);
  }
});

test("redact: ordinary study text with number words or 'नाम' is not masked", () => {
  for (const q of [
    "I scored 95 in maths and 90 in science",
    "one or two exams after 12th, which is easier?",
    "do saal ka course hai ya teen saal ka?",
    "दो या तीन साल का कोर्स?",
    "मेरा नाम क्या है?",
    "इस कोर्स का नाम क्या है?",
    "IELTS 6.5 and class 12 in 2026",
  ]) {
    assert.equal(red(q), q.normalize("NFKC"), q);
  }
});

test("redact: the carried earlier question goes out masked (the r36 repro)", () => {
  const a = "Doctor banne ke liye NEET-UG clear karna padta hai.";
  const r1 = resolveGuestFollowUp("what exam is it for?", [{ q: "doctor banna hai, my phone is nine eight seven six five four three two one zero", a }], red);
  assert.doesNotMatch(r1, /nine eight|three two one/iu, r1);
  assert.match(r1, /doctor banna hai/u, r1);
  const r2 = resolveGuestFollowUp("उसके लिए कौन सी परीक्षा देनी होगी?", [{ q: "मेरा नाम राहुल है, मुझे डॉक्टर बनना है", a }], red);
  assert.doesNotMatch(r2, /राहुल/u, r2);
  assert.match(r2, /डॉक्टर/u, r2);
});

test("r36 review: more name and phone forms are masked; question words after 'नाम' are not names", () => {
  for (const [q, name] of [
    ["मेरा नाम राहुल और मैं 12वीं में हूँ", "राहुल"],
    ["मेरा नाम राहुल शर्मा और मुझे डॉक्टर बनना है", "शर्मा"],
    ["मेरा नाम राहुल ही है", "राहुल"],
    ["मेरा नाम राहुल कुमार सिंह यादव है", "यादव"],
    ["मेरा पूरा नाम राहुल शर्मा है", "शर्मा"],
    ["मेरा नाम: राहुल है", "राहुल"],
    ["मेरा नाम - राहुल", "राहुल"],
    ["हमारा नाम राहुल है", "राहुल"],
    ["मेरा नाम Rahul है", "Rahul"],
    ["मेरा नाम rahul sharma hai", "sharma"],
    ["मेरा नाम राहुल मैं डॉक्टर बनना चाहता हूं", "राहुल"],
    ["मेरा नाम राहुल कुमार सिंह यादव वर्मा है", "वर्मा"],
    ["मेरा नाम राहुल से बात करो", "राहुल"],
  ] as const) {
    const out = red(q);
    assert.ok(!out.includes(name), `${q} -> ${out}`);
    assert.match(out, /\[name\]/u, q);
  }
  for (const q of ["nine eight seven six / five four three two one zero", "nine eight seven six (five four three two one) zero", "नौ आठ सात छह पांच चार तीन दो एक सुन्न", "नौ आठ सात छह पांच चार तीन दो एक सिफर", "nau aath saat chhe paanch chaar teen do ek sifar"]) {
    const out = red(q);
    assert.doesNotMatch(out, /five four|three two|पांच चार|सुन्न|सिफर|sifar/u, `${q} -> ${out}`);
  }
  for (const q of ["मेरा नाम बदलना है", "मेरा नाम कैसे लिखें?", "मेरा नाम है", "मेरा नाम क्या है?"]) assert.equal(red(q), q);
  // A word that only starts with "नाम" is not the word "नाम".
  assert.equal(red("मेरा नामांकन कब होगा?"), "मेरा नामांकन कब होगा?");
});
