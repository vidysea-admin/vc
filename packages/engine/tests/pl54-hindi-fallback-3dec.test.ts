// vidyax r27 (3 Dec, live 12:46:28 UTC on d3a1314e): "आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?" got the Hindi sign-in note. The gate log shows
// the privacy judge timed out twice (7002 ms, 2 attempts), so the fail-closed whitelist decided, and it did not know "पढ़ने" or "आर्किटेक्ट".
// The whitelist gains the study verb forms (Devanagari and Roman) and common Devanagari career nouns; names, digits and own-data asks still block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPathlynksGeneralAsk } from "../src/student/classify.ts";

test("PL-54 r27: general Hindi and Hinglish subject asks pass the fallback whitelist", () => {
  for (const q of [
    "आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?",
    "डॉक्टर बनने के लिए कौन से विषय पढ़ने चाहिए?",
    "वैज्ञानिक बनने के लिए क्या पढ़ें?",
    "architect banne ke liye kaun se subject padhne chahiye?",
    "doctor banne ke liye kya padhni chahiye?",
  ]) assert.equal(isPathlynksGeneralAsk(q), true, q);
});

test("PL-54 r27: the fallback still blocks a name, a mark sheet, contact details and an own-data ask in the same frame", () => {
  for (const q of [
    "mujhe neend nahi aati",
    "meri neend kam hai",
    "राहुल आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?",
    "Rahul architect banne ke liye kaun se subject padhne chahiye?",
    "मुझे 98% 76% 54% मिले, आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?",
    "9876543210 आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?",
    "मेरे सेव किए गए करियर दिखाओ",
  ]) assert.equal(isPathlynksGeneralAsk(q), false, q);
});
