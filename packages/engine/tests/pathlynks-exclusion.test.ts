// PL-22 (vidyax guest R2, 1 Dec): "12th ke baad engineering ke alawa kya options hain?" reached the web as "12th engineering options" and the
// answer listed engineering branches, the opposite of the ask. The topic-only query now keeps an exclusion as "other than <topic>".
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksTopicQuery } from "../src/student/classify.js";
import { guestWebQuestion } from "../src/student/graph.js";

const SPEAKERS = { speakers: [] } as never;

test("PL-22: a Hinglish 'X ke alawa' keeps the exclusion", () => {
  assert.equal(pathlynksTopicQuery("12th ke baad engineering ke alawa kya options hain?", { marks: true }), "after 12th options other than engineering"); // vidyax r13 PL-28: the stage is the fixed term "after 12th".
  assert.equal(pathlynksTopicQuery("engineering ke siwa kya kar sakte hain?"), "other than engineering");
  assert.equal(pathlynksTopicQuery("medical ko chhodkar kaunse career hain?"), "career other than medical");
});

test("PL-22: English exclusions keep the exclusion", () => {
  assert.equal(pathlynksTopicQuery("What careers are there other than engineering?"), "careers other than engineering");
  assert.equal(pathlynksTopicQuery("Which courses except medicine?"), "courses other than medicine");
  assert.match(pathlynksTopicQuery("Options apart from engineering after 12th"), /other than engineering$/);
  assert.match(pathlynksTopicQuery("Besides engineering, what can I study in Germany?"), /other than engineering$/);
});

test("PL-22: the web question for a PathLynks guest carries the exclusion", () => {
  assert.match(guestWebQuestion("12th ke baad engineering ke alawa kya options hain?", SPEAKERS), /options other than engineering/);
});

test("PL-22: no exclusion word, no change; only topic words are excluded (nothing else leaks)", () => {
  assert.equal(pathlynksTopicQuery("Can I study engineering in Germany?"), "engineering germany");
  assert.equal(pathlynksTopicQuery("Can Abhi become a doctor?", { marks: true }), "doctor");
  // A name next to an exclusion word is never echoed: only topic words can follow "other than".
  assert.doesNotMatch(pathlynksTopicQuery("Rahul ke alawa engineering options?"), /rahul/i);
  assert.doesNotMatch(pathlynksTopicQuery("other than Mumbai, which engineering colleges?"), /mumbai/i);
  assert.equal(pathlynksTopicQuery("ke alawa kya?"), "career options");
});

// Blind reviews A+B (1 Dec): lists and fillers flipped the meaning again; most exclusion forms were refused by the gate before the web.
import { isPathlynksGeneralAsk } from "../src/student/classify.js";

test("PL-22 review: every topic in an excluded list stays excluded (Hinglish and English)", () => {
  assert.equal(pathlynksTopicQuery("engineering aur medical ke alawa kya options hain?"), "options other than engineering medical");
  assert.equal(pathlynksTopicQuery("engineering ya medical ke alawa options?"), "options other than engineering medical");
  assert.equal(pathlynksTopicQuery("options other than engineering or medicine"), "options other than engineering medicine");
  assert.equal(pathlynksTopicQuery("other than engineering and medicine, what can I study?"), "other than engineering medicine");
  assert.match(pathlynksTopicQuery("Besides engineering, medical and law, which careers?"), /^careers other than engineering medical law$/);
});

test("PL-22 review: fillers between the exclusion and the topic do not flip it; a later clause is not swept in", () => {
  assert.equal(pathlynksTopicQuery("careers other than the engineering"), "careers other than engineering");
  assert.equal(pathlynksTopicQuery("courses except for medicine"), "courses other than medicine");
  assert.equal(pathlynksTopicQuery("except engineering, what about medicine courses?"), "medicine courses other than engineering");
  assert.equal(pathlynksTopicQuery("engineering ke baad medical ke alawa options"), "engineering options other than medical");
});

test("PL-22 review: the guest gate lets the exclusion forms through (no personal detail in them); a name still fails it", () => {
  for (const q of [
    "courses except medicine",
    "besides engineering what can I study",
    "options apart from engineering after 12th",
    "engineering ke siwa kya kar sakte hain?",
    "medical ko chhodkar kaunse career hain?",
    "12th ke baad engineering ke alawa kya options hain?",
    "What careers are there other than engineering?",
  ]) assert.equal(isPathlynksGeneralAsk(q), true, q);
  assert.equal(isPathlynksGeneralAsk("Rahul ke alawa engineering options?"), false);
  assert.equal(isPathlynksGeneralAsk("besides Priya Sharma what can I study"), false);
});

test("PL-22 review 2: a comma ends the exclusion unless the topic sits in a list; a dropped destination is not a list member", () => {
  assert.equal(pathlynksTopicQuery("Besides engineering, medicine is good?"), "medicine other than engineering");
  assert.equal(pathlynksTopicQuery("besides engineering, medical bhi batao"), "medical other than engineering");
  assert.equal(pathlynksTopicQuery("other than engineering, medicine and law, what can I study?"), "other than engineering medicine law");
  assert.equal(pathlynksTopicQuery("other than engineering, medicine or law"), "other than engineering medicine law");
  assert.doesNotMatch(pathlynksTopicQuery("other than Pune colleges"), /pune/i);
});
