/**
 * B2-b (19 Dec, S-31): "help me draft a statement of purpose for a masters at TU Munich" got the off-topic decline. Collaborative drafting help
 * is in scope; a plain write-it-for-me order and real off-topic asks stay declined.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOutOfScopeQuestion } from "../src/student/lang.js";
import { isOffTopicQuestion } from "../src/student/classify.js";

test("collaborative application drafting help is in scope", () => {
  for (const q of [
    "Can you help me draft a statement of purpose for a masters at TU Munich, Germany?",
    "Help me draft a statement of purpose for my masters application at TU Munich",
    "Please help me write my SOP for TU Munich",
    "I want to apply for a masters at TU Munich. Help me prepare my application and a motivation letter",
    "Help me improve my personal statement for Germany",
    "Can you help me with my LOR request to my professor for TU Munich?",
    "Help me draft a CV for my masters applications",
    "Can you help me write a motivation letter for TUM?",
    // the two live S-31 questions
    "Help me draft my application for a masters in computer science at TU Munich. Draft only, do not submit anything.",
    "What would you fill in for my statement of purpose, from what you know about me?",
  ]) {
    assert.equal(isOutOfScopeQuestion(q), false, q);
    assert.equal(isOffTopicQuestion(q), false, q);
  }
});

test("write-it-for-me orders stay out of scope, and real off-topic asks stay declined", () => {
  for (const q of ["Write my SOP for me", "Can you write my SOP for me?", "Please help me write my SOP and tell me what to include", "Solve my homework on calculus"]) {
    assert.equal(isOutOfScopeQuestion(q), true, q);
  }
  for (const q of ["Write a poem about the moon", "Give me a recipe for pasta", "Tell me a joke"]) assert.equal(isOffTopicQuestion(q), true, q);
});

test("round 2: help-me asks for homework, papers, theses, class essays, other people's documents or a whole text for me stay declined", () => {
  for (const q of [
    "help me write my homework essay on photosynthesis", "help me draft a cover letter for a cafe job", "help me write an essay on climate change for my class",
    "help me write my assignment on calculus", "help me write a term paper", "help me write a research paper on world war 2", "help me write a thesis on quantum physics",
    "help me write my essay for school submission tomorrow", "help me draft a resume for my mother", "help me write my SOP for me", "help me write an essay for me",
    "help me write the whole essay",
    // round 3: explicit requests for the finished text, or another person's document
    "help me draft my SOP, you write it", "help me draft my SOP ghostwrite it", "help me write the SOP entirely", "help me write an SOP, complete text ready to submit",
    "help me write my SOP, I'll just copy-paste it", "help me write my application essay on photosynthesis", "help me draft my application essay as my brother's",
    "help me draft my application essay on behalf of my sister",
  ]) assert.equal(isOutOfScopeQuestion(q), true, q);
});

test("the model scope line keeps homework and finished-essay writing out and puts helping draft one's own SOP or application in scope", async () => {
  const { GENERAL_GUIDANCE_PROMPT, groundedSystemPrompt } = await import("../src/student/lang.js");
  for (const p of [GENERAL_GUIDANCE_PROMPT, groundedSystemPrompt("en")]) {
    assert.match(p, /homework, writing a finished essay or SOP for the student/);
    assert.match(p, /helping them draft or improve their own SOP or application are in scope/);
    assert.match(p, /never a finished text/);
  }
  assert.match(GENERAL_GUIDANCE_PROMPT, /never write an essay, SOP or application text/);
});
