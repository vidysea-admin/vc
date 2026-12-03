// vidyax retest 3 Dec (d3a1314e): "How long does it take?" after "Is there a career quiz I can take?" was answered about degree length, or asked
// what "it" is, though the context reached the engine. The pronoun carry only knew study-abroad topic words; the platform's own tool words
// (quiz, assessment, test, psychometric, aptitude, career) now cross too, closed vocabulary only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp, needsGuestContext } from "../src/student/graph.ts";

test("3 Dec: a pronoun follow-up after a career quiz question carries the tool words", () => {
  const ctx = [{ q: "Is there a career quiz I can take?", a: "Try the public, picture-based Career Discovery quiz (/discover) to explore possible career areas." }];
  assert.equal(needsGuestContext("How long does it take?", ctx), true);
  assert.equal(resolveGuestFollowUp("How long does it take?", ctx), "How long does it take? (about career quiz)");
  assert.equal(resolveGuestFollowUp("How long does it take?", [{ q: "how do I take the career assessment", a: "x" }]), "How long does it take? (about career assessment)");
  assert.equal(resolveGuestFollowUp("Is it free?", [{ q: "Is there an aptitude test?", a: "x" }]), "Is it free?", "only the duration / eligibility asks carry (unchanged rule)");
});

test("3 Dec: a follow-up that names its own tool is its own question; old carries are unchanged", () => {
  assert.equal(resolveGuestFollowUp("How long does it take to finish the psychometric test?", [{ q: "Is there a career quiz?", a: "x" }]), "How long does it take to finish the psychometric test?", "it names its own tool");
  assert.equal(resolveGuestFollowUp("How long is it valid for?", [{ q: "What is the post-study work visa in the UK?", a: "ok" }]), "How long is it valid for? (about post-study work visa for studying in UK)");
});

test("3 Dec review A: the word career alone never crosses; a country follow-up after a career question keeps its old carry", () => {
  assert.equal(resolveGuestFollowUp("How long does it take?", [{ q: "Which career suits me after 12th?", a: "x" }]), "How long does it take?");
  const r = resolveGuestFollowUp("And for Australia?", [{ q: "Which career is best after BBA?", a: "x" }]);
  assert.doesNotMatch(r, /career/);
});
