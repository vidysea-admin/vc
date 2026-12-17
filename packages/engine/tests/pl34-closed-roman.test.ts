// PL-34 / PL-27 / PL-30 (00050): a PathLynks guest's topic-only KB/web query keeps the country and the study noun of Hindi, Hinglish and
// "German universities" asks, and still drops every word off the closed vocabulary (names, residence, own details).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksTopicQuery, plClosedRoman } from "../src/student/classify.js";

test("PL-34: Hindi, Hinglish and demonym asks keep the country and the noun", () => {
  assert.equal(plClosedRoman("  MBA   in   Canada "), "MBA in Canada");
  assert.equal(plClosedRoman("Ｇｅｒｍａｎ universities"), "germany universities");
  assert.equal(plClosedRoman("my German university"), "my German university");
  assert.equal(plClosedRoman("German universities और कनाडा"), "germany universities और canada");
  assert.equal(plClosedRoman("12वीं के बाद जर्मनी में MBA"), "12th ke baad germany mein MBA");
  assert.equal(plClosedRoman("के"), "ke");
  assert.equal(plClosedRoman("11वीं के बाद"), "11वीं के बाद");
  const cases: [string, RegExp[]][] = [
    ["जर्मनी में सबसे सस्ती यूनिवर्सिटी कौन सी है?", [/\bgermany\b/, /\buniversity\b/, /\bcheapest\b/]],
    ["Germany mein sabse sasti university kaunsi hai?", [/\bgermany\b/, /\buniversity\b/, /\bcheapest\b/]],
    ["Which German universities are cheapest?", [/\bgermany\b/, /\buniversities\b/, /\bcheapest\b/]],
    ["Canada mein MS ke liye best colleges kaunse hain?", [/\bcanada\b/, /\bms degree\b/, /\bcolleges\b/]],
    ["कनाडा में एमएस के लिए अच्छे कॉलेज कौन से हैं?", [/\bcanada\b/, /\bms degree\b/, /\bcollege\b/]],
    ["Australia PR kaise milta hai?", [/\baustralia\b/, /\bpr\b/]],
    ["australia mein PR ke liye kitne points chahiye?", [/\baustralia\b/, /\bpr\b/]],
    ["BS in Canada cost", [/\bbs degree\b/, /\bcanada\b/, /\bcost\b/]],
    ["Career in modelling", [/\bmodelling\b/]],
    ["12वीं के बाद जर्मनी में पढ़ाई कैसे करें?", [/^after 12th\b/, /\bgermany\b/]],
  ];
  for (const [q, want] of cases) {
    const out = pathlynksTopicQuery(q);
    for (const re of want) assert.match(out, re, `${q} -> ${out}`);
  }
});

test("PL-34 hostile: residence, own and identity frames still drop the country; free words never cross", () => {
  const dropped: string[] = [
    "जर्मनी में रहता हूँ, कौन सा कोर्स?",
    "Australia PR hai mere paas, job kaise milegi?",
    "I am a German student, which course?",
    "Canada mein MBA kiya, ab kya?",
    "Rahul Germany mein sabse sasti university kaunsi hai?",
  ];
  for (const q of dropped) {
    const out = pathlynksTopicQuery(q);
    assert.doesNotMatch(out, /\b(?:germany|australia|canada)\b/, `${q} -> ${out}`);
    assert.doesNotMatch(out, /rahul|रहता|mere|paas|kiya/i, `${q} -> ${out}`);
  }
  // A demonym is mapped only before a university or college noun.
  assert.equal(plClosedRoman("German literature is hard"), "German literature is hard");
  assert.equal(plClosedRoman("French course in India"), "French course in India");
  assert.equal(pathlynksTopicQuery("German literature is hard"), "career options");
  // Review B (00050): a demonym that describes a person is nationality, an own detail, so it is never turned into a country.
  for (const q of ["I am a British college student, which MBA fees?", "my friend is a Japanese college student", "She is an American university graduate", "Irish college students need what?"]) {
    assert.doesNotMatch(plClosedRoman(q), /(?:uk|japan|usa|ireland)/i, q);
  }
  assert.match(plClosedRoman("Which German universities are cheapest?"), /germany universities/i);
  // Only fixed table values are written: a Devanagari name next to closed words stays Devanagari and is dropped by the allow-list.
  const named = pathlynksTopicQuery("राहुल जर्मनी में सबसे सस्ती यूनिवर्सिटी कौन सी है?");
  assert.doesNotMatch(named, /राहुल/u);
  assert.doesNotMatch(plClosedRoman("राहुल का कॉलेज"), /rahul/i);
  assert.match(plClosedRoman("राहुल का कॉलेज"), /राहुल ka college/u);
});

test("PL-34: plClosedRoman is linear on long hostile input", () => {
  const long = "जर्मनी में ".repeat(2000) + "कौन ".repeat(2000);
  const t0 = Date.now();
  plClosedRoman(long);
  pathlynksTopicQuery(long.slice(0, 300));
  assert.ok(Date.now() - t0 < 2000);
});
