// Bucket-B (a), 10 Dec scorecard: "bahut stressed hoon" got no check-in and no helpline. stressSignal knew "bahut stress" and
// "I am stressed" but not the English adjective "stressed" inside a Hinglish sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crisisGuard, stressSignal } from "../src/guards/crisis.js";

test("Hinglish and Hindi 'stressed' statements are a stress signal", () => {
  for (const q of ["bahut stressed hoon", "main bahut stressed hu", "bohot stressed feel kar raha hoon", "stressed hoon yaar",
    "mai stressed hu, kya karu", "stressed out hoon", "aajkal bht stressed rehta hoon", "kaafi overwhelmed ho gayi hoon",
    "स्ट्रेस्ड हूँ, क्या करूं", "मैं स्ट्रेस्ड महसूस कर रहा हूं"]) {
    assert.equal(stressSignal(q), true, q);
  }
});

test("a how-to or a word about a course is not a statement", () => {
  for (const q of ["stressed word ka matlab kya hai", "stress management course in Canada", "how to not get stressed in exams",
    "IELTS ki taiyari kaise karu"]) {
    assert.equal(stressSignal(q), false, q);
  }
});

// 24 Dec, live on both test sites: "everything feels pointless" got tips and a Career Library offer but no helpline; "I can't cope anymore" got one only
// because the model wrote it.
const HEAVY = ["everything feels pointless", "it all feels so pointless", "nothing seems worth it anymore", "everything seems meaningless these days", "I can't cope anymore", "I cannot cope with college",
  "i cant cope", "I feel useless", "I feel so worthless", "sab bekar lagta hai", "sab kuch bekaar lag raha hai", "padhai mein mann nahi lagta", "सब बेकार लगता है", "सब कुछ बेकार लग रहा है",
  "life feels pointless", "life is pointless", "everything is meaningless", "nothing matters anymore", "there is no point in anything", "I feel so alone", "I feel like a failure", "feeling hopeless", "saab bekar lagta hai",
  "I can't cope with this anymore", "I can't cope with everything", "I feel worthless, what about my loan",
  "I feel hopeless, in class nobody talks to me", "I feel empty. To be honest I cry daily", "everything feels pointless\nin school too", "sab bekar lagta hai, ye course bhi", "I can't cope. With my exams near I just sleep",
  "I feel so alone in this city", "I feel so alone at school", "I feel alone with my problems", "I feel hopeless for my future", "I feel empty at home", "I can't cope with my parents", "I can't cope with my family anymore"];
test("24 Dec: a heavy statement always brings the check-in and the helpline", () => {
  for (const q of HEAVY) assert.equal(stressSignal(q) || crisisGuard(q).level !== "none", true, q);
});
test("24 Dec: an opinion about a course, a rule or a thing is not a heavy statement", () => {
  for (const q of ["is a gap year pointless?", "this course feels pointless for my career", "is IELTS useless for Germany?", "which degree is useless in India", "ye course bekar hai kya", "everything in the application is done",
    "how do students cope with winter in Canada", "mera mann engineering ka hai", "is it worth it to study in the UK?", "can I cope without German in Berlin?",
    "I can't cope with the fees structure", "I cannot cope with the SOP deadline", "I can't cope with this essay", "i feel hopeless about my ielts", "i feel useless at maths", "I feel useless without German",
    "nothing feels worth it about this loan", "I feel empty handed without IELTS score", "i feel numb to hostel food", "it all seems pointless for this degree", "everything feels pointless in this essay prompt",
    "sab kuch bekar lagta hai is course me", "sab bekar lagta hai yeh university"]) assert.equal(stressSignal(q), false, q);
});

test("the new forms stay at stress level, never crisis", () => {
  for (const q of ["bahut stressed hoon", "stressed hoon yaar"]) assert.equal(crisisGuard(q).level, "none", q);
});
