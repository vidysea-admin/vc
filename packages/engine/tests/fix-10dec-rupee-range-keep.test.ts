// VY-G-033 / 116 (9 Dec, Vidysea guest re-grade of 18e5f21e): a Hindi pilot-cost answer lost its rupee range, and the reply was a one-line
// fragment ("साथ में मेडिकल, टाइप-रेटिंग और रहने-खाने का खर्च अलग से जुड़ता है।") marked as answered.
// - "35 लाख रुपये से 60 लाख रुपये" (a rupee word after the first end too) was not read as a range;
// - a duration in the same sentence ("200 घंटे की उड़ान") was read as a stray long number;
// - the model-only path kept a fragment when the lead went (fragmentOk), which is no answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isGenericRupeeRange, withoutUnsourcedAmounts, RUPEE_RANGE_HINT } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

test("a rupee range with a rupee word after each end is a range (Hindi, Hinglish, English)", () => {
  for (const s of [
    "पायलट ट्रेनिंग में आम तौर पर 35 लाख रुपये से 60 लाख रुपये लगते हैं।",
    "Pilot training mein aam taur par 35 lakh rupaye se 60 lakh rupaye lagte hain.",
    "Pilot training usually costs 35 lakh rupees to 60 lakh rupees.",
  ]) assert.equal(isGenericRupeeRange(s), true, s);
});

test("the ranges kept before stay kept", () => {
  for (const s of [
    "भारत में CPL पायलट ट्रेनिंग पर आम तौर पर करीब 35 से 60 लाख रुपये तक खर्च आ सकता है।",
    "पायलट की ट्रेनिंग का खर्च आम तौर पर 35 लाख से 60 लाख रुपये के बीच होता है।",
    "पायलट की ट्रेनिंग का खर्च आम तौर पर ₹35 लाख से ₹60 लाख तक होता है।",
    "पायलट ट्रेनिंग में आम तौर पर 35-60 लाख रुपये लगते हैं।",
    "पायलट ट्रेनिंग में आम तौर पर ₹35–60 लाख लगते हैं।",
    "सरकारी कॉलेजों में MBBS की सालाना फीस आम तौर पर 10,000 से 1,00,000 रुपये होती है, जबकि प्राइवेट कॉलेजों में 10 से 25 लाख रुपये सालाना तक होती है।",
  ]) assert.equal(isGenericRupeeRange(s), true, s);
});

test("a flying-hours or training-time count beside the range is no second amount", () => {
  for (const s of [
    "CPL के लिए 200 घंटे की उड़ान ज़रूरी है और इसमें आम तौर पर 35 से 60 लाख रुपये लगते हैं।",
    "CPL ke liye 200 ghante ki udaan zaroori hai aur ismein aam taur par 35 se 60 lakh rupaye lagte hain.",
    "CPL needs 200 hours of flying and usually costs ₹35 lakh to ₹60 lakh.",
    "Training takes 18 months and usually costs ₹35 lakh to ₹60 lakh.",
    "ट्रेनिंग में 18 महीने लगते हैं और खर्च आम तौर पर 35 से 60 लाख रुपये होता है।",
    "CPL needs 1,500 hours in total and usually costs ₹35 lakh to ₹60 lakh.",
    // "शुरू" and "शुरुआत" hold the letters रू / रु inside a word; they are no rupee sign.
    "शुरुआत में 200 घंटे की उड़ान होती है और खर्च आम तौर पर 35 से 60 लाख रुपये होता है।",
  ]) assert.equal(isGenericRupeeRange(s), true, s);
});

test("hostile: a second amount, an open low end, a year, a foreign amount or a name still drops the sentence", () => {
  for (const s of [
    // a second single amount outside the range
    "भारत में CPL ट्रेनिंग का खर्च लगभग 40 से 70 लाख रुपये होता है, विदेश में यह 1 करोड़ तक जा सकता है।",
    "Training usually costs 35 lakh rupees to 60 lakh rupees, plus 5 lakh rupees for the type rating.",
    // an open low end
    "सरकारी मेडिकल कॉलेज में MBBS की फीस कुछ हज़ार रुपये से 1 लाख रुपये सालाना तक होती है।",
    // a year is no duration
    "2025 में पायलट ट्रेनिंग में 35 लाख रुपये से 60 लाख रुपये लगते हैं।",
    // a large month count is a money amount, not a duration
    "ट्रेनिंग में 35 से 60 लाख रुपये लगते हैं और रहने का खर्च 15,000 महीने होता है।",
    // a rupee-marked number before a duration word stays money
    "ट्रेनिंग में 35 से 60 लाख रुपये लगते हैं और ₹500 घंटे का किराया अलग है।",
    // review B (10 Dec): a money amount next to a duration, a unit before a duration word, a rupee-marked rate beside a duration
    "Training usually costs ₹35 lakh to ₹60 lakh, plus 5 lakh for the 18 months of type rating.",
    "Training usually costs ₹35 lakh to ₹60 lakh, and living adds 3.5 lakh months.",
    "Training usually costs ₹35 lakh to ₹60 lakh, plus 5 hours at Rs 9000.",
    // review A (10 Dec): a second amount marked by a less common rupee sign or word is money, never a time count
    ...[", also रु 900 दिन", ", also रु. 900 दिन", ", also रू 900 दिन", ", also ₨ 900 days", ", also ₨900 hours", ", also रुपया 900 दिन",
      ", also rupiya 900 din", ", also rupiye 900 din", ", also Re. 900 days", ", also 900/- days",
      // review A cycle 2 (10 Dec): any rup… / रुप… spelling, not a closed list
      ", also rupya 900 din", ", also rupyay 900 din", ", also rupaiya 900 din", ", also रुपैया 900 दिन", ", also रुपयों 900 दिन"].map((t) => `Typical pay is ₹6 lakh to ₹12 lakh${t}.`),
    // review A (10 Dec): an hour count is at most 4 digits
    "Typical pay is ₹6 lakh to ₹12 lakh after about 15000 hours.",
    // foreign currency
    "Training costs 35 lakh rupees to 60 lakh rupees, or about $40,000 abroad.",
    // a named school
    "Redbird Flight Academy charges 35 lakh rupees to 60 lakh rupees.",
  ]) assert.equal(isGenericRupeeRange(s), false, s);
});

test("VY-G-033: the pilot-cost answer keeps its range with the tail line", () => {
  const hint = guidanceHint("पायलट बनने में कितना खर्च आता है?");
  assert.ok(hint.includes(RUPEE_RANGE_HINT), hint);
  const text = "पायलट बनने के लिए CPL ट्रेनिंग ज़रूरी है। CPL के लिए 200 घंटे की उड़ान ज़रूरी है और इसमें आम तौर पर 35 लाख रुपये से 60 लाख रुपये लगते हैं। साथ में मेडिकल, टाइप-रेटिंग और रहने-खाने का खर्च अलग से जुड़ता है।";
  const kept = withoutUnsourcedAmounts(text, [], "hi", hint);
  assert.ok(kept !== undefined && kept.startsWith(text), String(kept));
});

// Removing fragmentOk: a model-only answer whose lead amount went and left one sentence is no answer. The caller then goes on to the web
// step or the no-sourced reply; it never sends the fragment as answered.
test("model-only: a lead amount removed with one sentence left is no answer", () => {
  const hint = guidanceHint("पायलट बनने में कितना खर्च आता है?");
  const text = "पायलट ट्रेनिंग का खर्च 45 लाख रुपये है। साथ में मेडिकल, टाइप-रेटिंग और रहने-खाने का खर्च अलग से जुड़ता है।";
  assert.equal(withoutUnsourcedAmounts(text, [], "hi", hint), undefined);
  // Two sentences left after the lead went is still an answer.
  const enough = "पायलट ट्रेनिंग का खर्च 45 लाख रुपये है। साथ में मेडिकल का खर्च अलग से जुड़ता है। फ्लाइंग स्कूल चुनने से पहले DGCA की सूची देखें।";
  assert.match(withoutUnsourcedAmounts(enough, [], "hi", hint) ?? "", /DGCA की सूची देखें/);
});
