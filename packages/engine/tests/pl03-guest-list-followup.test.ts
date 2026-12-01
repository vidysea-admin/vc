// PL-03 (vidyax guest R3, 1 Dec): after "What careers are there other than engineering?", the follow-up "Which of those pays better in India?"
// lost the list it pointed at: the guest follow-up only ever carried a country. A list reference now carries the allow-listed topic words of
// the last answer (else the last question); nothing else from the context crosses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
import { pathlynksTopicWords } from "../src/student/classify.js";

const CTX = [{
  q: "What careers are there other than engineering?",
  a: "Besides engineering, you could look at design, law, medicine, psychology or data science. Rahul Sharma at 98765 43210 can help.",
}];

test("PL-03: 'which of those' after a careers answer carries the listed topics, not the excluded one", () => {
  const q = "Which of those pays better in India?";
  assert.equal(needsGuestContext(q, CTX), true, "a list reference needs context even when it names a country");
  const out = resolveGuestFollowUp(q, CTX);
  assert.ok(out.startsWith(q), out);
  const words = out.toLowerCase().split(/[^a-z]+/);
  for (const w of ["design", "law", "psychology"]) assert.ok(words.includes(w), `${w}: ${out}`);
  assert.doesNotMatch(out, /\bengineering\b/, out);
});

test("PL-03: only allow-listed topic words cross; a name or a number in the context never does", () => {
  const out = resolveGuestFollowUp("Which of those pays better in India?", CTX);
  assert.doesNotMatch(out, /rahul|sharma|\d{5}/i, out);
  assert.equal(pathlynksTopicWords("Rahul Sharma 98765 43210"). length, 0);
});

test("PL-03: Hinglish and Hindi list references", () => {
  for (const q of ["inme se kaunsa best hai?", "in me se sabse achha kaunsa hai?", "इनमें से कौन सा अच्छा है?", "which of these is easiest?", "are those options good for girls?"]) {
    assert.equal(needsGuestContext(q, CTX), true, q);
    assert.match(resolveGuestFollowUp(q, CTX), /\(among [^)]*design/, q);
  }
});

test("PL-03: no list reference, no change; an empty context, no change; the English 'in me' alone is not a list reference", () => {
  assert.equal(resolveGuestFollowUp("Is IT a good career?", CTX), "Is IT a good career?");
  assert.equal(needsGuestContext("Is IT a good career?", CTX), false);
  assert.equal(needsGuestContext("Does design interest in me matter?", CTX), false);
  assert.equal(resolveGuestFollowUp("Which of those pays better?", []), "Which of those pays better?");
});

test("PL-03 review: a word the question excludes is never carried back; a question with its own subject carries nothing; generic words are no list", () => {
  const ctx = [{ q: "What careers are there?", a: "You could look at engineering, design, law, medicine or psychology." }];
  for (const [q, excluded] of [
    ["Which of those, other than law, pays better?", ["law"]],
    ["Which of those except medicine and law is easiest?", ["medicine", "law"]],
    ["inme se engineering ke alawa kaunsa best hai?", ["engineering"]],
  ] as const) {
    const out = resolveGuestFollowUp(q, ctx);
    const carried = (/\(among ([^)]*)\)/.exec(out)?.[1] ?? "").split(" ");
    assert.ok(carried.includes("design"), `${q} -> ${out}`);
    for (const ex of excluded) assert.ok(!carried.includes(ex), `${q} -> ${out}`);
  }
  assert.equal(resolveGuestFollowUp("Which of these is better, BBA or BCom?", CTX), "Which of these is better, BBA or BCom?");
  assert.equal(resolveGuestFollowUp("Which of these is best for a career in law?", CTX), "Which of these is best for a career in law?");
  for (const q of ["Can I learn from them?", "What is the difference between them?"]) assert.equal(resolveGuestFollowUp(q, CTX), q, q);
  const streams = [{ q: "Should I pick commerce or arts after 10th?", a: "Both streams can work well and many careers open up after either." }];
  assert.match(resolveGuestFollowUp("Which of these has more scope?", streams), /\(among commerce arts\)/);
});

test("PL-03: the last question's topics are used when the answer lists none; the country carry still works", () => {
  const ctx = [{ q: "Should I pick commerce or arts after 10th?", a: "Both can work well, it depends on what you enjoy." }];
  assert.match(resolveGuestFollowUp("Which of these has more scope?", ctx), /\(among [^)]*commerce[^)]*arts/);
  const ctxGermany = [{ q: "Can I study engineering in Germany?", a: "Yes, public universities charge little or no tuition." }];
  assert.match(resolveGuestFollowUp("and what about fees there?", ctxGermany), /for studying in Germany/);
});
