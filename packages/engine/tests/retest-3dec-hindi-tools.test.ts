/**
 * 3 Dec (Vidysea retest T-TC-2): "CGPA को प्रतिशत में कैसे बदलें?" was declined as out of scope, while the English and Roman Hindi forms open
 * GPA Calculator. The Hindi form now reaches the same tool; a general grading question stays with the knowledge base.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent } from "../src/student/classify.js";
import { toolLocation } from "../src/tools/catalog.js";

test("Hindi grade conversion asks reach the GPA Calculator recipe", () => {
  for (const q of ["CGPA को प्रतिशत में कैसे बदलें?", "मेरा CGPA प्रतिशत में कैसे बदलूं", "8.5 CGPA को परसेंटेज में बदलो", "सीजीपीए को प्रतिशत में कैसे बदलें"]) {
    assert.equal(classifyIntent(q), "navigate_steps", q);
  }
});

test("Hindi questions that only mention grades are not sent to the converter", () => {
  for (const q of ["जर्मनी में ग्रेडिंग सिस्टम क्या है?", "कम CGPA के साथ कौन सा देश अच्छा है?"]) {
    assert.notEqual(classifyIntent(q), "navigate_steps", q);
  }
});

// 3 Dec (Vidysea N5): a Vidysea tool asked for by its own name is located on its page (guest and signed-in both call toolLocation).
test("'Where is the scholarship finder?' and other named Vidysea tools are located; PathLynks and data asks are not", () => {
  for (const [q, id] of [["Where is the scholarship finder?", "scholarship_finder"], ["where can I find the AI University Finder", "ai_finder"],
    ["where is college compare", "college_compare"], ["is the cost calculator free?", "cost_calculator"]] as const) {
    assert.equal(toolLocation(q, "vidysea-dev")?.id, id, q);
  }
  assert.equal(toolLocation("Where is the scholarship finder?", "pathlynks-preprod"), undefined);
  assert.equal(toolLocation("where is my scholarship finder result", "vidysea-dev"), undefined);
});

// 3 Dec (Vidysea T-TC-1, S9): the Hindi forms of "where can I compare universities" and "where is my shortlist" name their pages too.
test("Hindi location asks name College Compare and the shortlist page; a comparison of two countries does not", () => {
  for (const [q, id] of [["मैं विश्वविद्यालयों की तुलना कहाँ कर सकता हूँ?", "college_compare"], ["कॉलेजों की तुलना कहां करूं", "college_compare"],
    ["मेरी शॉर्टलिस्ट कहाँ है", "shortlist"], ["स्कॉलरशिप फाइंडर कहाँ है?", "scholarship_finder"]] as const) {
    assert.equal(toolLocation(q, "vidysea-dev")?.id, id, q);
  }
  for (const q of ["जर्मनी और कनाडा की तुलना करो", "विश्वविद्यालयों की तुलना में फीस क्या है"]) assert.equal(toolLocation(q, "vidysea-dev"), undefined, q);
  assert.equal(toolLocation("मेरी शॉर्टलिस्ट कहाँ है", "pathlynks-preprod"), undefined);
});
