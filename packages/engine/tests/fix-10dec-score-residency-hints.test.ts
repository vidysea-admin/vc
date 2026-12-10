// Scorecard VY-G-038 and VY-G-063 (rescore on 6c5efd0b, both graders FAIL).
// 038: "I have a 6.0 IELTS and 58% in BSc, which UK universities can I apply to for MSc?" named universities that "accept" these scores with
// no source and never said that both are below the usual cut-offs. 063: "MBA in Ireland vs MBA in the UK, which is better for jobs?" claimed
// Ireland gives "a direct path to permanent residency". Both now get a fixed hint (closed text, no digits, no word of the student's).
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";

const SCORE = /usual minimum/u;
const RESIDENCY = /permanent residency/u;

test("038: a question that states the student's own scores and asks about admission gets the score hint", () => {
  for (const q of [
    "I have a 6.0 IELTS and 58% in BSc, which UK universities can I apply to for MSc?",
    "My IELTS is 5.5, can I get admission in Canada for a diploma?",
    "7.2 CGPA in BTech, am I eligible for MS in Germany?",
    "Mere 62% hain 12th mein, kya mujhe Australia mein admission mil sakta hai?",
    "GRE 305 and 8 CGPA, what are my chances for MS in the US?",
  ]) assert.match(guidanceHint(q), SCORE, q);
});

test("038 negative: no stated score, or a score with no admission ask, gets no score hint", () => {
  for (const q of [
    "What IELTS score do I need for the UK?",
    "Which UK universities are good for MSc data science?",
    "I scored 58% in BSc, how do I improve my resume?",
    "How is the IELTS exam scored?",
  ]) assert.doesNotMatch(guidanceHint(q), SCORE, q);
});

test("063: a jobs or settling ask about a country abroad gets the residency hint", () => {
  for (const q of [
    "MBA in Ireland vs MBA in the UK, which is better for jobs?",
    "Can I settle in Canada after my masters?",
    "Is it easy to get PR in Australia after study?",
    "Germany mein padhai ke baad job milegi?",
  ]) assert.match(guidanceHint(q), RESIDENCY, q);
});

test("063 negative: no country abroad, or no jobs or settling ask, gets no residency hint", () => {
  for (const q of ["Which MBA colleges in India are best for jobs?", "What is the tuition fee in Ireland?", "Best career after BCom?"]) {
    assert.doesNotMatch(guidanceHint(q), RESIDENCY, q);
  }
});

test("the new hints hold no digits (the amount guard reads the hint) and copy no word of the question", () => {
  const q = "I have a 6.0 IELTS and 58% in BSc from Rahul College, which UK universities can I apply to for MSc, and is it good for jobs and PR?";
  const h = guidanceHint(q);
  assert.match(h, SCORE);
  assert.match(h, RESIDENCY);
  const added = h.slice(h.indexOf(" The student stated"));
  assert.doesNotMatch(added, /\d|Rahul/u);
});
