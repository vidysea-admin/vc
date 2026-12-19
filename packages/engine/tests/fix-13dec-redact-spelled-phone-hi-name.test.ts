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
  // B4 review B (19 Dec): a turn that gives a phone now carries only its topic words, never its own words.
  assert.match(r1, /\(about the earlier question: doctor\)/u, r1);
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

// r37 (13 Dec, peer bucket B): the e-mail and handle patterns were quadratic (about 25 s on 48k characters); zero-width characters split a
// name past the mask; "ninety ..." leaked its first word.
test("r37: guestModelQuestion stays fast on 48k-character hostile input (best of 3 under 100 ms)", () => {
  const N = 48_000;
  red("warm up a@b.co x#12 nine eight " + "नौ-".repeat(N / 3)); // a long warm-up, so the first timed call is not a cold JIT
  for (const [k, v] of [["nau-dash", "नौ-".repeat(N / 3)], ["devanagari", "राहुल".repeat(N / 5)], ["letters", "a".repeat(N)], ["digits", "1".repeat(N)],
    ["at-run", "a@" + "b".repeat(N)], ["at-dots", "x@" + "b.".repeat(N / 2)], ["hash", "a#".repeat(N / 2)], ["underscore", "_".repeat(N)], ["zero-width", "र\u200D".repeat(N / 2)]] as const) {
    let best = Infinity;
    for (let i = 0; i < 3; i += 1) { const t = performance.now(); red(v); best = Math.min(best, performance.now() - t); }
    assert.ok(best < 100, `${k}: ${Math.round(best)} ms`);
  }
});

test("r37: e-mail addresses and handles are still masked the same way after the speed fix", () => {
  for (const [q, leak] of [["mail me at a.b@x.com please", /a\.b@x\.com/u], ["(rahul_9@gmail.com)", /rahul_9/u], ["contact,me@site.in", /me@site/u],
    ["my discord is rahul_k#1234", /rahul_k/u], ["insta @rahul.k99 pe", /rahul\.k99/u], ["राहुल@example.org", /राहुल@/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[(?:email|handle)\]/u, q);
  }
  for (const q of ["IELTS 6.5 chahiye", "C# seekhna hai", "fees 2026 me kitni hai?"]) assert.equal(red(q), q);
});

test("r37: a zero-width character inside a name or a number does not stop the mask", () => {
  for (const zw of ["\u200D", "\u200C", "\u200B", "\u2060", "\uFEFF", "\u00AD"]) {
    for (const [q, leak] of [[`मेरा नाम रा${zw}हुल है`, /रा.?हुल|हुल/u], [`मेरा नाम राहुल श${zw}र्मा है`, /र्मा/u], [`my number is nine${zw} eight seven six five four three two one zero`, /seven six|two one/u]] as const) {
      const out = red(q);
      assert.doesNotMatch(out, leak, `${JSON.stringify(q)} -> ${out}`);
      assert.match(out, /\[(?:name|phone)\]/u, q);
      assert.equal(out.includes(zw), false, "invisible characters are removed");
    }
  }
});

test("r37: a phone number read out with tens and teens ('ninety eight seventy six ...') is masked whole", () => {
  for (const [q, leak] of [
    ["call me on ninety eight seventy six fifty four thirty two ten", /ninety|seventy|ten\b/u],
    ["ninety eight seven six five four three two one zero is my number", /ninety|eight seven/u],
    ["my number is nineteen eighty seven sixty five forty three twenty one", /nineteen|forty/u],
  ] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
  // Short counts stay: under 8 digits is not a phone number.
  for (const q of ["I scored ninety five in maths and eighty in science", "twenty one years old, class twelve", "top ten colleges",
    "in twenty twenty six twenty twenty seven intakes", "my marks are ninety five eighty two seventy six sixty one", "ninety ninety ninety ninety"]) assert.equal(red(q), q);
});

test("r37 review: two addresses or handles written back to back are both masked (as before the speed fix)", () => {
  for (const [q, leak] of [["a@b.co1x@y.zz", /x@y/u], ["x@y.com1a@b.cc", /a@b/u], ["a#12b#3", /b#3/u], ["foo#12bar#3 baz", /bar#3/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
  }
  // A Devanagari handle keeps no part of the name; a full-width "＠" or "．" address is still an address.
  for (const [q, leak] of [["राहुल#1234", /राहु/u], ["rahul＠gmail.com", /rahul/u], ["rahul@gmail．com", /rahul/u], ["rahul@gmail。com", /rahul/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
  }
});

test("r37 review: any invisible character, between words or inside one, does not stop the mask", () => {
  for (const zw of ["\u034F", "\uFE0F", "\u{E0041}", "\u115F", "\u061C", "\u2800", "\u3164", "\u2065", "\u180E"]) {
    for (const [q, leak] of [[`मेरा नाम रा${zw}हुल है`, /हुल/u], [`my name is Ra${zw}hul Sharma`, /hul|Sharma/u],
      [`my number is nine${zw} eight seven six five four three two one zero`, /nine|seven six/u], [`98765${zw}43210`, /98765|43210/u]] as const) {
      const out = red(q);
      assert.doesNotMatch(out, leak, `${JSON.stringify(q)} -> ${out}`);
    }
  }
  for (const [q, leak] of [["my name is\u200Brahul sharma", /rahul|sharma/u], ["nine\u200Beight\u200Bseven\u200Bsix\u200Bfive\u200Bfour\u200Bthree\u200Btwo", /nine|seven|three/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${JSON.stringify(q)} -> ${out}`);
  }
});

test("r37 review: 'triple' adds two digits and 'o' is a zero", () => {
  for (const [q, leak] of [["triple nine triple eight triple seven one", /triple|nine/u], ["nine eight o seven six five four three two", /nine eight|three two/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
  assert.equal(red("o bhai, kya karu?"), "o bhai, kya karu?");
});

// r41 (13 Dec, peer bucket B): the redactor's known limits from the r38/r39 reviews.
test("r41: a phone number with digits and number words glued together is masked whole, with no '+' left over", () => {
  for (const [q, leak] of [
    ["my number is 9876five43210", /9876|43210|five/u], ["98765four3210 pe call karo", /98765|3210|four/u], ["nine876543210", /nine|876543210/u],
    ["call 9 8 7 six5 4 3 2 1 0 now", /six5|7 six|3 2 1/u], ["mera number nau8765 43210 hai", /nau|8765|43210/u], ["९८७६५चार३२१०", /९८७६५|३२१०/u],
  ] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
  for (const q of ["+91 nine 8765 43210", "+91-98765-four-three-two-one-zero", "+91nine876543210"]) {
    const out = red(q);
    assert.equal(out, "[phone]", `${q} -> ${out}`);
  }
  // Ordinary text with digits next to letters stays.
  for (const q of ["class 10th aur 12th ke baad", "covid19 ke baad ek do saal", "mp3 aur mp4 files", "B2B vs B2C marketing course", "2nd year me 3 subjects"]) assert.equal(red(q), q);
});

test("r41: 'saath' (with / together) is not read as sixty unless the run has other number context", () => {
  for (const q of ["paanch saath char saath teen saath do saath", "ek saath do saath teen saath char saath", "mere saath ek do teen char paanch chhe saath",
    "hum saath saath ek do teen char paanch padhenge"]) assert.equal(red(q), q, q);
  // A real number with "saath" in it is still masked: next to numerals, next to other tens words, or long enough on its own.
  for (const [q, leak] of [["mera number 98 76 saath 43 21 hai", /98|76|43/u], ["nabbe saath sattar assi pachas", /nabbe|sattar/u],
    ["nau aath saath chhe paanch chaar teen do ek shunya", /nau aath|teen do/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
});

test("r41: chained '@' addresses leave no tail", () => {
  for (const [q, leak] of [["p@q.rs@t.uv", /@|t\.uv|p@/u], ["mail a@b.com@c.org now", /@|c\.org/u], ["x@y.co@z", /@|z$/u], ["x@p@q.rs hi", /x@|@/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[email\]/u, q);
  }
});

test("r41: still fast on 48k-character hostile input built from the new shapes (best of 3 under 100 ms)", () => {
  const N = 48_000;
  for (const [k, v] of [["glued", "9five".repeat(N / 5)], ["glued-word", "nine8".repeat(N / 5)], ["at-chain", "a@b.cc".repeat(N / 6)],
    ["at-bare", "a@".repeat(N / 2)], ["saath", "saath ".repeat(N / 6)], ["plus", "+9 ".repeat(N / 3)]] as const) {
    let best = Infinity;
    for (let i = 0; i < 3; i += 1) { const t = performance.now(); red(v); best = Math.min(best, performance.now() - t); }
    assert.ok(best < 100, `${k}: ${Math.round(best)} ms`);
  }
});

test("r41 review: a number glued to the word before it, or written in full-width digits, is masked; short glued codes stay", () => {
  for (const [q, leak] of [["mob9876five43210", /9876|43210|five/u], ["num9876five43210.", /9876|43210/u], ["９８７６five43210", /9876|43210/u],
    ["nine876５43210", /nine|876/u]] as const) {
    const out = red(q);
    assert.doesNotMatch(out, leak, `${q} -> ${out}`);
    assert.match(out, /\[phone\]/u, q);
  }
  for (const q of ["iPhone15 ten 11 12 13", "H2O one 1 one 2 one 3", "ps5 nine eight seven six five", "COVID19 ten one two"]) assert.equal(red(q), q, q);
});
