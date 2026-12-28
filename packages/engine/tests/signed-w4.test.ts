// 28 Dec (signed): level read from the student, one-line asks, a documents list that names APS, no repeated paragraphs, class and board used.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, asksOneLine } from "../src/student/lang.js";
import { apsInDocuments, askWithLevel, degreeLevelOf, withoutAssumedLevel, withoutSaidParagraphs } from "../src/tools/catalog.js";

test("the level is read from this message, then the talk, then the saved facts; none known stays unknown", () => {
  assert.equal(degreeLevelOf(["Germany or Ireland for a master's in CS?", "earlier: bachelor"], []), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?", "I want to do my masters abroad"], []), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "intended_degree", value: "Master of Science" }]), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "class", value: "Class 12" }]), "bachelor");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "interest", value: "bachelor of robots" }]), undefined);
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], []), undefined);
});
test("a reply never calls a level the student's own unless they gave it", () => {
  const said = "I would lean towards Ireland for your bachelor's in computer science, since it is taught in English.";
  assert.equal(withoutAssumedLevel(said, "master"), "I would lean towards Ireland for your master's in computer science, since it is taught in English.");
  assert.doesNotMatch(withoutAssumedLevel(said), /bachelor|master/i);
  assert.match(withoutAssumedLevel(said), /your studies in computer science/);
  assert.equal(withoutAssumedLevel(said, "bachelor"), said);
});
test("the fee lines follow the level the student gave, never the model's guess", () => {
  const reply = "I would lean towards Ireland for your bachelor's in computer science.";
  assert.equal(askWithLevel("Germany or Ireland for CS?", reply, "master"), "Germany or Ireland for CS? (master's)");
  assert.equal(askWithLevel("Germany or Ireland for CS?", reply), "Germany or Ireland for CS?");
  assert.equal(askWithLevel("Germany or Ireland for a master's?", reply, "bachelor"), "Germany or Ireland for a master's?");
});
test("in one line is recognised in the three languages", () => {
  for (const t of ["So which one do you recommend for me, in one line, and why?", "in one sentence please", "ek line mein batao", "एक लाइन में बताइए"]) assert.ok(asksOneLine(t), t);
  for (const t of ["Write one line of my SOP", "Tell me about Germany"]) assert.equal(asksOneLine(t), false, t);
});
test("a Germany documents list always names the APS certificate, once", () => {
  const out = apsInDocuments("What documents do I need to study in Germany?", "You need transcripts, a language score and a passport.", "en");
  assert.match(out?.message ?? "", /APS certificate/);
  assert.equal(out?.sources[0]?.url, "https://aps-india.de/aps-process/");
  assert.equal(apsInDocuments("What documents do I need to study in Germany?", "Bring transcripts and the APS certificate.", "en"), undefined);
  assert.equal(apsInDocuments("What documents do I need to study in Canada?", "Bring transcripts.", "en"), undefined);
  assert.equal(apsInDocuments("How do I apply in Germany?", "Pick a course.", "en"), undefined);
});
test("a paragraph already said is not said again; new ones stay", () => {
  const aps = "APS certificate: Indian applicants have their academic documents checked by APS India, and it takes at least two weeks.";
  assert.equal(withoutSaidParagraphs(`${aps}\n\nAlso bring a passport copy.`, [`Steps:\n\n${aps}`]), "Also bring a passport copy.");
  assert.equal(withoutSaidParagraphs(aps, [aps]), aps);
  assert.equal(withoutSaidParagraphs("Short.\n\nOther.", ["Short.\n\nOther."]), "Short.\n\nOther.");
});
test("both model prompts carry the level, class and already-said rules", () => {
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) {
    assert.match(p, /never write "your bachelor's" or "your master's"/);
    assert.match(p, /class or board, use it in plain words/);
    assert.match(p, /already told the student/);
  }
});
