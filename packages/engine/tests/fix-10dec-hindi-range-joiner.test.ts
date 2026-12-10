// VY-G-033 / VY-G-116 (10 Dec, live re-score of 90f75a7f): a Devanagari reply kept its rupee range but the model joined the two ends with the
// English word "to" ("35 लाख to 60 लाख रुपये"), because the range hint asks for two figures joined by 'to'. A Hindi reply says "से".
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

const PILOT = "पायलट बनने में कितना खर्च आता है?";

test("a Devanagari reply's rupee range is joined with से, not to", () => {
  const hint = guidanceHint(PILOT);
  for (const [text, want] of [
    ["पायलट की CPL ट्रेनिंग का खर्चा आम तौर पर लगभग 35 लाख to 60 लाख रुपये के बीच माना जाता है। साथ में मेडिकल का खर्च अलग होता है।", "35 लाख से 60 लाख रुपये"],
    ["सरकारी मेडिकल कॉलेजों में एमबीबीएस की फीस 50,000 to 10,00,000 भारतीय रुपये तक हो सकती है। यह शहर पर निर्भर करता है।", "50,000 से 10,00,000"],
    ["पायलट ट्रेनिंग का खर्च आम तौर पर ₹35 लाख to ₹60 लाख होता है। मेडिकल का खर्च अलग है।", "₹35 लाख से ₹60 लाख"],
    ["पायलट ट्रेनिंग का खर्च आम तौर पर 35 लाख TO 60 लाख रुपये होता है। मेडिकल का खर्च अलग है।", "35 लाख से 60 लाख"],
  ] as const) {
    const kept = withoutUnsourcedAmounts(text, [], "hi", hint) ?? "";
    assert.ok(kept.includes(want), kept);
    assert.doesNotMatch(kept, /[\d०-९]\s*(?:लाख\s*)?to\s+[₹\d०-९]/iu, kept);
  }
});

test("the same range in an English or Hinglish reply keeps its joiner", () => {
  const hint = guidanceHint("How much does pilot training cost?");
  const en = "Pilot training usually costs 35 lakh rupees to 60 lakh rupees. Medical and exam fees are extra.";
  assert.match(withoutUnsourcedAmounts(en, [], "en", hint) ?? "", /35 lakh rupees to 60 lakh rupees/);
  const hl = "Pilot training mein aam taur par 35 lakh to 60 lakh rupaye lagte hain. Medical ka kharcha alag hai.";
  assert.match(withoutUnsourcedAmounts(hl, [], "hi-Latn", guidanceHint("pilot banne me kitna kharcha aata hai?")) ?? "", /35 lakh to 60 lakh/);
});

test("a Devanagari reply's English words that are not a range joiner are untouched", () => {
  const hint = guidanceHint(PILOT);
  const text = "पायलट ट्रेनिंग का खर्च आम तौर पर 35 लाख से 60 लाख रुपये होता है। Apply to DGCA for the licence after training.";
  const kept = withoutUnsourcedAmounts(text, [], "hi", hint) ?? "";
  assert.match(kept, /Apply to DGCA/);
});

test("review A (10 Dec): any number range in a Devanagari reply takes से, deliberately; to before a word stays", () => {
  const hint = guidanceHint(PILOT);
  const kept = withoutUnsourcedAmounts("पायलट ट्रेनिंग में 2 to 3 साल लगते हैं और खर्च 35 लाख to 60 लाख रुपये होता है। Go to 5 colleges first.", [], "hi", hint) ?? "";
  assert.match(kept, /2 से 3 साल/);
  assert.match(kept, /Go to 5 colleges/);
});
