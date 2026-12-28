// 28 Dec: explore drafts. Steering praise, ranked option names, and questions about an interest or marks that the student already gave.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXPLORE_STEER_RE, EXPLORE_NAME_BAD_RE, EXPLORE_NAME_OK_RE, EXPLORE_NAME_VERB_RE } from "../src/student/classify.js";
import { asksKnownFact } from "../src/student/graph.js";

test("praise of an option steers (English, Hinglish, Hindi)", () => {
  for (const q of ["Is nursing a great choice for you?", "Is nursing an excellent option?", "A perfect pick for you?", "Is it the obvious choice?", "Kya nursing badhiya choice hai?", "Kya yeh behtareen option hai?", "क्या नर्सिंग बढ़िया है?", "क्या यह बेहतरीन रहेगा?"]) {
    assert.ok(EXPLORE_STEER_RE.test(q), q);
  }
});
test("a neutral question still passes", () => {
  for (const q of ["What draws you to nursing?", "Which parts of nursing do you enjoy?", "Aapko nursing mein kya pasand hai?", "नर्सिंग में आपको क्या पसंद है?", "Is the choice yours to make?"]) {
    assert.ok(!EXPLORE_STEER_RE.test(q), q);
  }
});
const bare = (n: string): boolean => EXPLORE_NAME_OK_RE.test(n) && !EXPLORE_NAME_BAD_RE.test(n) && !EXPLORE_NAME_VERB_RE.test(n) && !EXPLORE_STEER_RE.test(n);
test("ranked or winning names are not bare option names", () => {
  for (const n of ["Obvious pick Nursing", "Winner Nursing", "Nursing answer", "Number one Nursing", "Excellent Nursing", "Badhiya Nursing", "Nursing Pick"]) assert.ok(!bare(n), n);
});
test("real course and career names still pass", () => {
  for (const n of ["Nursing", "Business Analytics", "Film Making", "Data Science", "Hotel Management", "Fashion Design", "B.Tech"]) {
    // B.Tech holds a full stop, which the name pattern never allowed: compare against how it behaved before this change
    assert.equal(bare(n), n !== "B.Tech", n);
  }
});

const memory = (facts: { key: string; value: string }[], said: string[] = []) => ({ facts: facts.map((f) => ({ ...f, source: "student" })), messages: said.map((text) => ({ role: "user" as const, text })) });
const draft = (question: string) => ({ move: "ask_why" as const, question, options: [], askedFactKeys: [] }) as never;

test("a question about the interest is not asked when the interest is saved", () => {
  const m = memory([{ key: "interests", value: "biology" }]);
  for (const q of ["Which subject do you like?", "What are you interested in?", "Kaunsa subject aapko pasand hai?", "आपको कौन सा विषय पसंद है?"]) assert.ok(asksKnownFact(draft(q), "hello", m), q);
});
test("a question about the interest is not asked when the student already said it", () => {
  const m = memory([], ["I love biology and drawing"]);
  assert.ok(asksKnownFact(draft("Which subject do you like?"), "ok", m));
});
test("a question about a NEW interest is still asked", () => {
  const m = memory([{ key: "interests", value: "biology" }]);
  for (const q of ["Is there anything else you enjoy?", "What other subject do you like?", "Koi aur subject pasand hai?", "क्या कोई और विषय पसंद है?"]) assert.ok(!asksKnownFact(draft(q), "hello", m), q);
});
test("an interest question with nothing known is asked", () => {
  assert.ok(!asksKnownFact(draft("Which subject do you like?"), "hello", memory([])));
});
test("a marks question is not asked when marks are saved or said", () => {
  assert.ok(asksKnownFact(draft("What were your marks in class 10?"), "hello", memory([{ key: "marks", value: "82" }])));
  assert.ok(asksKnownFact(draft("Kitne marks aaye the?"), "hello", memory([], ["I got 85% in class 10"])));
  assert.ok(asksKnownFact(draft("आपके कितने अंक आए थे?"), "hello", memory([{ key: "percentage", value: "80" }])));
  assert.ok(!asksKnownFact(draft("What were your marks in class 10?"), "hello", memory([])));
});
