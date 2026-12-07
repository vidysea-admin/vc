// 7 Dec 2026 (vidyax r34, PL-53 + PL-74): a comparison, "where can I study it?" and "cheapest way" keep the earlier question; a two-word country survives the mask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { finalGuestMask, maskGuestIdentifiers } from "../src/student/classify.js";
import { keepJudgedCountries, needsGuestContext, resolveGuestFollowUp, resolveSignedInFollowUp } from "../src/student/graph.js";

const ctx = (...t: string[]) => t.flatMap((q, i) => (i % 2 === 0 ? [{ q, a: t[i + 1]! }] : []));
const talk = (...t: string[]) => t.map((text, i) => ({ role: i % 2 === 0 ? ("user" as const) : ("assistant" as const), text }));
const A = "Both are three-year degrees. One is about management and the other about accounts.";
const ANIM = "How do I become an animator?", ANIM_A = "Learn drawing and 3D software, then build a portfolio.";
const final = (q: string, judged = q) => { const f = maskGuestIdentifiers(q); return keepJudgedCountries(q, judged, finalGuestMask(judged, f.spans, f.masked)); };

test("guest and signed-in: 'Which has better placements?' carries the two courses compared", () => {
  for (const q of ["BBA vs B.Com", "What is the difference between BBA and B.Com?", "BBA vs B.Com: which is better?", "Which is better, BBA or B.Com?"]) {
    assert.ok(needsGuestContext("Which has better placements?", ctx(q, A)), q);
    for (const out of [resolveGuestFollowUp("Which has better placements?", ctx(q, A)), resolveSignedInFollowUp("Which has better placements?", talk(q, A))]) {
      assert.match(out, /^Which has better placements\? \(comparing BBA and B\.Com\)$/u, `${q} -> ${out}`);
    }
  }
});
test("guest and signed-in: 'where can I study it?' and 'cheapest way' carry the earlier question", () => {
  for (const q of ["Where can I study it?", "where can i learn this", "And where can I study it in India?", "What is the cheapest way to study it?", "cheapest way?", "ise kahan se kar sakte hain?", "kaha se padh sakta hu?", "इसे कहाँ से पढ़ सकते हैं?"]) {
    assert.ok(needsGuestContext(q, ctx(ANIM, ANIM_A)), q);
    const g = resolveGuestFollowUp(q, ctx(ANIM, ANIM_A));
    assert.ok(g.startsWith(q) && /animator/u.test(g), g);
    assert.match(resolveSignedInFollowUp(q, talk("Tell me about animation as a career", ANIM_A)), /animation/u, q);
  }
});
test("guest: a second bare follow-up reaches the question that named the topic, never past one with a topic of its own", () => {
  assert.match(resolveGuestFollowUp("What is the cheapest way?", ctx(ANIM, ANIM_A, "Where can I study it?", "NID and several private institutes.")), /animator/u);
  const out = resolveGuestFollowUp("What is the cheapest way?", ctx(ANIM, ANIM_A, "what about law fees?", "About 2 lakh."));
  assert.doesNotMatch(out, /animator/u);
});
test("questions of their own carry nothing", () => {
  for (const q of ["Where can I study law?", "Where can I study IT?", "Where can I see my marks?", "What is the cheapest way to travel to Canada?", "kahan se loan le sakte hain?", "Where can I find it?"]) {
    assert.equal(resolveGuestFollowUp(q, ctx(ANIM, ANIM_A)), q, q);
    assert.equal(resolveSignedInFollowUp(q, talk(ANIM, ANIM_A)), q, q);
  }
});
test("PL-74: a two-word country in front of a visa survives the mask; a person or school does not", () => {
  for (const q of ["New Zealand student visa funds requirement?", "How much money do I need for a New Zealand student visa?", "South Korea student visa funds requirement?"]) assert.equal(final(q), q);
  // The judge hid it: it stays hidden.
  assert.doesNotMatch(final("New Zealand student visa funds?", "New [SCHOOL] student visa funds?"), /Zealand/u);
  for (const [q, hidden] of [["New Horizon student visa help?", /Horizon/u], ["I go to New Zealand Public School, student visa?", /Zealand Public/u]] as const) {
    const f = maskGuestIdentifiers(q);
    assert.equal(hidden.test(final(q)), hidden.test(finalGuestMask(q, f.spans, f.masked)), final(q));
  }
  // Written twice: never put back.
  assert.doesNotMatch(final("My friend Zealand wants a New Zealand student visa"), /New Zealand student/u);
});
test("reviews: 'Which one ...' carries the pair for a guest too; a stress turn is never carried", () => {
  for (const q of ["Which one has better placements?", "Which is easier?"]) assert.equal(resolveGuestFollowUp(q, ctx("BBA vs B.Com", A)), `${q} (comparing BBA and B.Com)`);
  assert.doesNotMatch(resolveGuestFollowUp("cheapest way?", ctx("I am so stressed and my father beats me, how do I become an animator?", "I hear you.", "Where can I study it?", "NID.")), /stressed|father/u);
});
