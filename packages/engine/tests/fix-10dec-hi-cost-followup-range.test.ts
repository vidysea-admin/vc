// VY-G-033 / VY-G-116 (10 Dec, live turn records of the 90f75a7f re-score): "कितना खर्चा आएगा?" and "कितनी फीस लगेगी?" after a pilot or doctor
// question ended in no_sourced_answer. Web and model both answered with a generic rupee range; the amount guard dropped it. Causes found:
// a plain word before "college" ("jo college,", "जो कॉलेज,", "राशि कॉलेज,") read as a college's name, a capitalised plain word ("Route",
// "NDA") read as a name, and a range end written as a word ("डेढ़ करोड़"). The texts below are the live and probe answers, verbatim.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutUnsourcedAmounts, isGenericRupeeRange } from "../src/tools/catalog.js";
import { guidanceHint } from "../src/student/graph.js";

const PILOT_HI = 'कितना खर्चा आएगा? (follow-up to: "पायलट बनने के लिए क्या करना होगा?")';
const PILOT_HL = 'kitna kharcha aayega? (follow-up to: "pilot banne ke liye kya karna hoga?")';
const DOCTOR_HI = 'कितनी फीस लगेगी? (follow-up to: "डॉक्टर बनने के लिए क्या करना होगा?")';

const keeps = (q: string, lang: "hi" | "hi-Latn", text: string, want: readonly string[]): void => {
  const kept = withoutUnsourcedAmounts(text, [], lang, guidanceHint(q));
  assert.ok(kept !== undefined, `dropped: ${text}`);
  for (const w of want) assert.ok(kept.includes(w), `missing ${w} in ${kept}`);
};

test("Hinglish web answer: 'jo college, city aur ...' is no college name", () => {
  keeps(PILOT_HL, "hi-Latn",
    "Pilot banne ke liye aam taur par training ka kharcha 40 lakh se 1 crore rupees tak aa sakta hai, jo college, city aur flying hours par depend karta hai.",
    ["40 lakh se 1 crore rupees tak"]);
});

test("Hinglish model answer: a sentence opening with 'Route' keeps its ranges", () => {
  keeps(PILOT_HL, "hi-Latn",
    "Route ke hisaab se kharcha badalta hai: India mein flying school se CPL training usually about 35 lakh to 50 lakh rupaye, type rating alag se about 15 lakh to 30 lakh, aur abroad training about 50 lakh to 80 lakh tak. NDA/Air Force route mein sarkar zyada kharcha uthati hai. Yeh cost college, city aur experience ke hisaab se badalti hai.",
    ["35 lakh to 50 lakh rupaye", "15 lakh to 30 lakh", "50 lakh to 80 lakh"]);
});

test("Hindi model answer naming the NDA route keeps its lead ranges, joined with से", () => {
  keeps(PILOT_HI, "hi",
    "पायलट बनने का खर्चा रास्ते पर निर्भर करता है: NDA/भारतीय वायुसेना का रास्ता लगभग मुफ्त होता है (साथ में स्टाइपेंड भी मिलती है), भारत में CPL के लिए फ्लाइंग स्कूल का खर्च आमतौर पर ₹35 लाख to ₹50 लाख, विदेश में थोड़ा कम ₹25 लाख to ₹45 लाख और एयरलाइन कैडेट प्रोग्राम ₹50 लाख to ₹1 करोड़ तक लग सकता है। इसके ऊपर type rating जैसा अलग खर्च भी आ सकता है। फीस फ्लाइंग स्कूल, शहर और आपकी पूर्व तैयारी के हिसाब से बदलती है, तो सटीक आंकड़ा हमेशा संस्थान या विभाग की official जानकारी से लें।",
    ["₹35 लाख से ₹50 लाख", "₹50 लाख से ₹1 करोड़ तक"]);
});

test("Hindi doctor web answers: 'जो कॉलेज,' and 'राशि कॉलेज,' are no college names", () => {
  keeps(DOCTOR_HI, "hi",
    "सरकारी मेडिकल कॉलेजों में फीस 5,000 to 1,50,000 रुपये प्रति वर्ष और प्राइवेट कॉलेजों में 10,00,000 to 1,00,00,000 रुपये तक हो सकती है, जो कॉलेज, शहर और सीट के प्रकार पर निर्भर करती है।",
    ["5,000 से 1,50,000 रुपये", "10,00,000 से 1,00,00,000 रुपये"]);
  keeps(DOCTOR_HI, "hi",
    "डॉक्टर बनने की पढ़ाई यानी एमबीबीएस के लिए सरकारी कॉलेजों में फीस ₹5,000 से ₹10,00,000 तक होती है, जबकि प्राइवेट कॉलेजों में यह ₹40,00,000 से ₹2,00,00,000 तक हो सकती है; यह राशि कॉलेज, शहर और अन्य खर्चों के आधार पर अलग-अलग होती है।",
    ["₹5,000 से ₹10,00,000", "₹40,00,000 से ₹2,00,00,000"]);
});

test("Hindi doctor model answers keep their ranges, a word end (डेढ़ करोड़) too", () => {
  keeps(DOCTOR_HI, "hi",
    "MBBS की फीस आमतौर पर सरकारी मेडिकल कॉलेज में पूरे कोर्स के लिए लगभग ₹1 लाख से ₹5 लाख और प्राइवेट कॉलेज में लगभग ₹50 लाख से ₹1 करोड़ तक लगती है। यह कॉलेज, शहर और सीट के कोटे पर निर्भर करती है, और हॉस्टल-खर्च अलग से जुड़ता है।",
    ["₹1 लाख से ₹5 लाख", "₹50 लाख से ₹1 करोड़"]);
  keeps(DOCTOR_HI, "hi",
    "डॉक्टर बनने के मुख्य रास्ते MBBS की फीस आमतौर पर सरकारी कॉलेज में करीब 1 लाख से 10 लाख रुपये कुल और प्राइवेट कॉलेज में करीब 60 लाख से डेढ़ करोड़ रुपये तक लगती है; फीस कॉलेज, शहर और साल के हिसाब से अलग होती है, इसलिए सही आंकड़ा उस वर्ष की NEET काउंसलिंग में आधिकारिक रूप से जारी फीस से देखें। BDS या BAMS जैसे विकल्प आमतौर पर सस्ते होते हैं, जहाँ कुल फीस करीब 1 लाख से 40 लाख रुपये तक रह सकती है।",
    ["60 लाख से डेढ़ करोड़", "1 लाख से 40 लाख रुपये"]);
});

test("hostile: names, extra amounts and word ends that are no range still drop the sentence", () => {
  for (const s of [
    // a real name before "college" still names it
    "Manav rachna college mein fees 2 lakh se 5 lakh rupaye hoti hai.",
    "रचना कॉलेज में फीस 2 लाख से 5 लाख रुपये है।",
    // a capitalised employer still reads as a name
    "Indigo cadet programme ka kharcha 40 lakh se 1 crore tak aata hai.",
    // a word end beside a second, separate amount
    "फीस ₹50,000 से डेढ़ लाख तक है और हॉस्टल 3,00,000 रुपये अलग से।",
    // डेढ़ alone, with no unit, is no amount end
    "कोर्स 1 से डेढ़ साल का है और फीस 4 लाख रुपये है।",
    // review A (10 Dec): a lower-case institution after a route or defence word is still a name
    "defence academy mein fees 35 to 50 lakh hai.",
    "route college mein fees 35 lakh to 50 lakh hai.",
    // review B (10 Dec): a plain word before a real name does not hide it
    "यह एमिटी कॉलेज में फीस 2 लाख से 5 लाख रुपये है।",
    "जो रचना कॉलेज में फीस 2 लाख से 5 लाख रुपये है।",
    "NDA academy fees 2 lakh se 5 lakh rupaye hai.",
    // a word end lower than the first end is no range
    "फीस 5 करोड़ से डेढ़ लाख रुपये तक है।",
  ]) assert.equal(isGenericRupeeRange(s), false, s);
});

test("review B (10 Dec): every spelling of a half word end reads as a range end", () => {
  for (const s of [
    "फीस 60 लाख से डेढ़ करोड़ रुपये तक है।",
    "फीस 60 लाख से डेढ करोड़ रुपये तक है।",
    "फीस 60 लाख से डे\u0922\u093C करोड़ रुपये तक है।",
    "फीस 1 करोड़ से ढाई करोड़ रुपये तक है।",
    "fees 60 lakh se dedh crore rupaye tak hai.",
    "fees 1 crore se dhai crore rupaye tak hai.",
  ]) assert.equal(isGenericRupeeRange(s), true, s);
});
