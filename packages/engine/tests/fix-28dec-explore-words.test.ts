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

// Review 28 Dec: the interest and marks questions are narrow; plural praise steers.
test("plural praise steers", () => {
  for (const q of ["Are these great choices for you?", "Are these perfect options?", "Which of these are obvious picks?", "Excellent choices, right?"]) assert.ok(EXPLORE_STEER_RE.test(q), q);
});

const SAVED = memory([{ key: "interests", value: "biology" }, { key: "marks", value: "82" }]);
test("questions that ask something new are never 'known fact' questions, even with interest and marks saved", () => {
  for (const q of ["Which subjects are required for engineering?", "What do you like about the city?", "Are you interested in studying in Germany?", "Which field has the best scope?",
    "Which subject would you like to study abroad?", "What marks do you need for NEET?",
    "Engineering ke liye kaunse subjects zaroori hain?", "Shehar mein aapko kya pasand hai?", "NEET ke liye kitne marks chahiye?", "Germany mein padhne mein aapki ruchi hai?",
    "इंजीनियरिंग के लिए कौन से विषय ज़रूरी हैं?", "शहर में आपको क्या पसंद है?", "NEET के लिए कितने अंक चाहिए?"]) assert.ok(!asksKnownFact(draft(q), "hello", SAVED), q);
});
test("the student's own liking of subjects and own marks are known-fact questions (English, Hinglish, Hindi)", () => {
  for (const q of ["Which subjects do you like most?", "What subjects do you enjoy?", "What are you interested in?", "What do you enjoy studying?", "Which subject interests you?",
    "What are your marks in class 10?", "What percentage did you score?", "How many marks did you get?",
    "Aapko kaunse subjects pasand hain?", "Kaunsa subject aapko pasand hai?", "Aapke kitne marks aaye the?",
    "आपको कौन से विषय पसंद हैं?", "आपके कितने अंक आए थे?"]) assert.ok(asksKnownFact(draft(q), "hello", SAVED), q);
});
test("a liking of a place or a sport does not make the subject interest known", () => {
  for (const said of ["I like Germany", "I'm interested in Germany", "I love cricket", "Mujhe Germany pasand hai", "मुझे क्रिकेट पसंद है"]) {
    assert.ok(!asksKnownFact(draft("Which subject do you like?"), "ok", memory([], [said])), said);
  }
});
test("a liking of a study subject or field does make it known", () => {
  for (const said of ["I like biology", "I love maths and physics", "I'm interested in nursing", "Mujhe biology pasand hai", "मुझे गणित पसंद है"]) {
    assert.ok(asksKnownFact(draft("Which subject do you like?"), "ok", memory([], [said])), said);
  }
});

// Re-check 28 Dec: a dislike, a pastime and a scholarship are no known interest; a test score is no marks question.
test("a dislike does not make the interest known, but a like beside it does", () => {
  for (const said of ["I'm not interested in biology", "I am not interested in medicine", "not really interested in law", "I don't like maths", "मुझे गणित पसंद नहीं है", "mujhe maths pasand nahi", "Mujhe maths bilkul pasand nahi hai", "मुझे गणित बिल्कुल पसंद नहीं"]) {
    assert.ok(!asksKnownFact(draft("Which subject do you like?"), "ok", memory([], [said])), said);
  }
  for (const said of ["I don't like maths but I like biology", "maths pasand nahi, biology pasand hai", "I do not like law. I love biology", "मुझे गणित पसंद नहीं है लेकिन मुझे जीव विज्ञान पसंद है"]) {
    assert.ok(asksKnownFact(draft("Which subject do you like?"), "ok", memory([], [said])), said);
  }
});
test("a pastime or a scholarship is no study subject", () => {
  for (const said of ["I like to travel", "I'm interested in a scholarship", "I love travelling", "I like scholarships"]) {
    assert.ok(!asksKnownFact(draft("Which subject do you like?"), "ok", memory([], [said])), said);
  }
});
test("the marks question: own board marks yes, a test score no", () => {
  assert.ok(asksKnownFact(draft("आपके 12वीं में कितने प्रतिशत आए?"), "hello", SAVED));
  for (const q of ["What score did you get in IELTS?", "Aapka IELTS mein kitna score aaya?", "What did you score in GRE?"]) assert.ok(!asksKnownFact(draft(q), "hello", SAVED), q);
});
