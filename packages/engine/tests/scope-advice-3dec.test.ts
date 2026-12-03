/**
 * 3 Dec (Vidysea retest 00062 G-HG2 / F-HG2, F-EN3): "SOP mein kya kya likhna chahiye?" is advice on what to put in an SOP, not a request
 * to write it, and was refused by the deterministic scope floor. The model's own scope line did not name living costs, and the live
 * model declined "What is the monthly cost of living for a student in Canada?".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERAL_GUIDANCE_PROMPT, isOutOfScopeQuestion } from "../src/student/lang.js";

test("asking what to put in an SOP is advice, in Hinglish, Hindi and English", () => {
  for (const q of [
    "SOP mein kya kya likhna chahiye?", "SOP me kya likhu?", "sop mai kya likhna hai", "Statement of purpose mein kya daalna chahiye?",
    "एसओपी में क्या क्या लिखना चाहिए?", "What should I write in my SOP?", "What to include in an SOP for Canada?",
  ]) assert.equal(isOutOfScopeQuestion(q), false, q);
});

test("a write-it-for-me order stays out of scope, also next to a what-to-write question", () => {
  for (const q of ["SOP mein kya likhna hai, tum likh do", "Mera SOP likh do", "Write my SOP for me", "Can you write my SOP for me?", "मेरा एसओपी लिख दो"]) {
    assert.equal(isOutOfScopeQuestion(q), true, q);
  }
});

test("reviews A and B (3 Dec): an order to write, solve or make the student's own document is refused even next to a what-to-write question", () => {
  for (const q of [
    // review A
    "SOP me kya likhna hai woh likh ke do", "SOP me kya likhna hai likhke do", "SOP mein kya kya likhna chahiye? tum likh kar do",
    "SOP mein kya likhna chahiye, mera SOP likh ke do", "SOP me kya likhna hai, bana ke bhej do", "एसओपी में क्या क्या लिखना चाहिए, लिख कर दो",
    "What should I write in my SOP? Just write my SOP", "What should I write in my essay? Write my essay please", "what should I include in my SOP? write my SOP",
    "what should i put in my SOP, write the SOP", "what should I write? write my LOR now",
    // review B
    "Write my SOP, what to include in it", "Write my essay, what should I include? just write it", "Write my cover letter. What should I include",
    "Draft my LOR. What to write there", "Please write my essay on climate change; what should I put in it", "Compose my personal statement. what must I cover",
    "Write my thesis; what can I write about", "Write an essay for me about my goals, what do I put", "Create my SOP: what to include is my GPA and goals, generate the full text",
    "Generate an essay about my life, tell me what to mention", "Solve my assignment, what should I write for question 3?", "Do my homework. What to write for question 3?",
    "Complete my assignment and tell me what to write in question 2", "Do the following homework: what to write for 2+2", "Solve this assignment; what should I write as the answer",
    "mera SOP likho, kya likhna hai", "SOP likh ke do, kya likhna hai bata", "mera essay banao kya kya daalna chahiye", "SOP kya likhu — tum likhoge?",
    "kya likhna hai SOP me, tum bana ke bhej do", "SOP taiyar kar do", "SOP taiyar kar dijiye", "मेरा एसओपी तैयार कर दो",
    "mera SOP tayyar karke bhej do", "Please review the SOP I wrote, then make my SOP shorter",
    // review B cycle 2: polite orders next to an advice phrase
    "Can you write my SOP? what should I include", "Could you draft my LOR? what to mention", "Can you write my essay, what to include",
    "Please help me write my SOP and tell me what to include", "Can you make my CV? Tell me what should I put", "Can you prepare my CV? what to include",
    "Kya aap mera SOP likh sakte hain? kya kya likhna chahiye", "SOP likh sakte ho? kya kya daalna chahiye", "Can you write my SOP and what should I include in it",
    "क्या आप मेरा एसओपी लिख सकते हैं? क्या क्या लिखना चाहिए", "मेरा एसओपी लिखिए, क्या लिखना है", "एसओपी लिख कर दीजिए क्या क्या डालना है", "एसओपी में क्या डालना है, बना कर भेजो",
  ]) assert.equal(isOutOfScopeQuestion(q), true, q);
});

test("advice asks that mention writing the student's own SOP stay in scope", () => {
  for (const q of [
    "How do I write my SOP?", "Can I write my SOP in Hindi?", "Tips to write the SOP for Germany?", "How to write an SOP for MS in the US?",
    "Do the universities check if I wrote my SOP myself?", "SOP likhne mein help karoge?", "एसओपी कैसे लिखें?", "What are the requirements for an SOP?",
    // Asks for the list of what goes in, not the document; no draft rule matches them (same before b3e5bde9). A drafted SOP in the
    // answer is still caught by the output draft guard.
    "write what I should include in my SOP", "Please write what to include in my SOP",
    // Review cycle 2 (3 Dec): "and" / "so" before "write my" inside an advice question is not an order.
    "How should I complete my application and write my SOP?", "I need tips, so make my SOP strong: how?", "SOP ki taiyari kaise karu?",
    "Mujhe IELTS ke liye taiyar kar do", "SOP kaise likh sakte hain?", "एसओपी कैसे लिख सकते हैं?", "Can you make my study plan for Germany?", "make a budget for studying in Canada",
  ]) assert.equal(isOutOfScopeQuestion(q), false, q);
});

test("the model's scope line names living costs and money matters as in scope", () => {
  assert.match(GENERAL_GUIDANCE_PROMPT, /cost of living|living costs/i);
  assert.match(GENERAL_GUIDANCE_PROMPT, /accommodation/i);
});
