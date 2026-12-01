// PL-26 (vidyax guest R3, 1 Dec): replies were cut mid-list at "Aap pure sciences (B.Sc." because the dot before a capitalised
// "Physics" counted as a sentence end. Degree short forms, inner-dot abbreviations and a dot inside an open bracket never end a sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chatLength } from "../src/student/lang.js";

test("PL-26: B.Sc., B.Com., Ph.D., M.Sc. and a dot inside an open bracket do not cut the reply", () => {
  const a = "Engineering ke alawa BBA aur law hain. Aap pure sciences (B.Sc. Physics, Chemistry) bhi kar sakte hain. Teesra option design hai.";
  assert.equal(chatLength(a), "Engineering ke alawa BBA aur law hain. Aap pure sciences (B.Sc. Physics, Chemistry) bhi kar sakte hain.");
  assert.equal(chatLength("Try B.Com. Finance or law. Both pay well. Third."), "Try B.Com. Finance or law. Both pay well.");
  assert.equal(chatLength("A Ph.D. Takes years. It needs funding. Third."), "A Ph.D. Takes years. It needs funding.");
  assert.equal(chatLength("Consider M.Sc. Data Science. It is in demand. Third."), "Consider M.Sc. Data Science. It is in demand.");
});

test("PL-26: ordinary sentence ends still cut at two", () => {
  assert.equal(chatLength("One. Two. Three."), "One. Two.");
  assert.equal(chatLength("Law is good (and pays). Design too. Third."), "Law is good (and pays). Design too.");
});

// Blind reviews A+B (1 Dec): common words, plain degree names, domains, emoticons and a bracket from an earlier sentence must still cut.
test("PL-26 review: 'be', 'me', a plain degree name, a domain or a stray '(' at a sentence end still cut at two", () => {
  assert.equal(chatLength("It could be. Another thing is useful. Third sentence here."), "It could be. Another thing is useful.");
  assert.equal(chatLength("That works for me. It pays well. Third sentence here."), "That works for me. It pays well.");
  assert.equal(chatLength("You can try BBA, BCA or MBA. Each takes three years. Third thing."), "You can try BBA, BCA or MBA. Each takes three years.");
  assert.equal(chatLength("Check nta.ac.in. It lists dates. Third one here."), "Check nta.ac.in. It lists dates.");
  assert.equal(chatLength("I am sorry :( Please talk to someone. You matter. Third."), "I am sorry :( Please talk to someone. You matter.");
  assert.equal(chatLength("Try law (it pays. Design is fun. Third one. Fourth."), "Try law (it pays. Design is fun. Third one.");
});
