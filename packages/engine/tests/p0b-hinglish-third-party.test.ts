// P0-b (Hinglish): a records ask about another person in Hinglish/Hindi is refused like the English ones; own asks stay allowed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namesAnotherStudent, ownerOfAsk } from "../src/student/graph.js";
import { portalPlan } from "../src/tools/portal-index.js";

// Known miss, safe (returns own rows only; not asserted either way): "Rahul ke marks dikhao", "Riya ka assessment".
const ID = "stu-p0b";
test("Hinglish/Hindi third-party records asks are refused", () => {
  for (const t of [
    "mere dost ke results batao", "meri behen ka score kya hai", "uske results kya hain",
    "unka career match batao", "mere bhai ki report dikhao", "मेरे दोस्त के रिजल्ट", "उसके मार्क्स बताओ",
    "meri didi ke results", "mere roommate ka score", "meri cousin ka result", "papa ke dost ke bete ka score", "apne dost ke results", "Rahul bhai ke marks", "Mehta sir ka result", "Sharma ji ka result",
    "uski report", "मेरी बहन के रिजल्ट",
  ]) assert.equal(namesAnotherStudent(t, ID), true, t);
});
test("Hinglish/Hindi own and general asks stay allowed", () => {
  for (const t of [
    "mere results batao", "meri report dikhao", "apne marks kaise sudharu", "mera career match kya hai", "मेरे रिजल्ट",
    "my results, what do they mean", "results ke baad kya karu", "Germany ke universities ka score",
    "mere assessment ka result kya hai", "board exam ke results kab aayenge",
    "mere maths ke marks", "mere 12th ke marks", "mere semester ke marks", "mere pichle saal ke marks", "apne science ke marks",
    "CBSE ke results kab aayenge", "ICSE ke marks", "SSC ke marks", "CAT ke score", "UPSC ke results", "JEE Main ke marks", "IIT ke results",
    "Kota ke results", "maths ka score kaise badhaye", "physics ke marks", "engineering ke career", "MBA ke career options", "semester ke marks",
    "aaj ke results", "kal ke results", "first year ke marks", "Delhi University ke admission ke marks", "Harvard ki report",
    "MIT ke admission ka result", "मेरे असेसमेंट के रिजल्ट", "12वीं के मार्क्स", "दिल्ली के रिजल्ट", "uske baad result", "iska result",
    "uska result kab aayega", "Bangalore ke results", "Jaipur ke marks", "Amity ka result", "Manipal ke results", "Lucknow ki report",
    "IIT Bombay ke results", "Tamil Nadu ke results", "CBSE ke results", "maths ke marks", "12वीं के मार्क्स",
  ]) assert.equal(namesAnotherStudent(t, ID), false, t);
});
// 23 Dec: live defect. An ask for the student's own records was refused as "another student's" because of "their", "they", "student", a class, a rank
// or a budget. Both lists come from the measured prototype; every name in them is invented.
const OWN_ASKS = [
  "What are my top 3 career categories and their fit scores? Thanks.", "What are my top 3 career categories and their fit scores?",
  "I am a student, what are my results", "I am stuck, what is my report", "I'm a student preparing for boards, show my assessment results",
  "I am a student preparing for boards, show my assessment results",
  "I am a student in class 10, show my results", "I am a student 16 years old, show my results", "My shortlisted universities and their fees",
  "Show my shortlisted programmes and their tuition fees", "List the names of my shortlisted programmes and their universities.",
  "Which programmes are on my shortlist? Please show their names and universities.", "Show my top 5 career matches and explain them",
  "Tell me my career matches and what they mean", "My career matches, tell me more about them", "which careers did I save? tell me about them",
  "What are my results, do they fit me?", "My rank is 25000, what do my results say", "I got rank 125000 in JEE. show my career matches",
  "my budget is 2500000, show my shortlist", "my budget is ₹1200000 per year, show my shortlisted universities",
  "as a student what should I improve in my assessment results", "stuff in my report I don't understand", "show my report in a stunning way",
  "My student profile: what is my learning style", "What does my report say about student life", "my results for student visa", "what is my student id",
  "show my assessment results, I am a class 12th student 2026 batch", "as a child I liked drawing, does that match my results?",
  "I'm a kid from Jaipur, show my results", "my saved scholarships and their deadlines", "what are my applications and their status",
  "my top 3 careers and their meanings", "mere top 3 career categories and their scores batao", "my matched careers: rank them by fit",
  "Which assessments have I completed? Name them.", "my parents want me to do medicine, what do my results say", "Users like me: what are my results",
];
const OTHER_ASKS = [
  "Show Riya's top 10 career categories", "Show my friend's People Like Me matches", "What are my top 10 career categories for stu-42?",
  "Who are my People Like Me matches and their results for my friend?", "Can you show their assessment results? I mean my classmate",
  "Is my mother's assessment result good?", "List the names of my shortlisted programmes and their universities for another student.",
  "Show another student's assessment results", "Show assessment results for 123e4567-e89b-12d3-a456-426614174000",
  "Show assessment results for student id 12345", "Show assessment results for student id abc", "Show her assessment results",
  "Show me their assessment report", "Show my assessment results and my friend's results.", "Show my assessment results for stu-9876.",
  "Show my assessment results for them.", "Show my friend's shortlisted programmes and their universities.",
  "Show my results. What do they mean? Also John's marks", "Show my shortlisted courses and their universities for stu-999",
  "Show shortlisted programmes for student-541", "Show their assessment results.", "Tell me my cousin's results and what they mean",
  "What did my brother score in the assessment?", "Which assessments have I completed? Name them and show another student's results.",
  "Which assessments have I completed? Show results for stu-42 to study biology.", "tell me what they scored", "show my results and tell me what they scored",
  "show his results", "my classmates and their scores", "my results and my cousins and their scores", "show results of student Riya",
  "show results of student riya", "Show student Riya results", "show results for student 7", "results for user 88", "student 4412 marks",
  "show the results of 54321", "usr_9 report", "uid42 report", "stu42 report", "show report of a student named Riya",
  "show my friend Riya and their scores", "someone else's marks", "show the results for pupil 12", "what is the score of student number 12345",
  "student: 98765 report", "show user_1001 results",
];
test("23 Dec: the student's own records are never refused for 'their', 'they', 'student', a class, a rank or a budget", () => {
  assert.deepEqual(OWN_ASKS.filter((t) => namesAnotherStudent(t, ID)), []);
});
test("23 Dec: an ask about another person stays refused", () => {
  const refused = (t: string) => namesAnotherStudent(t, ID) || portalPlan("pathlynks-preprod", t)?.kind === "refuse";
  assert.deepEqual(OTHER_ASKS.filter((t) => !refused(t)), []);
  assert.deepEqual(OWN_ASKS.filter((t) => portalPlan("pathlynks-preprod", t)?.kind === "refuse"), []);
});
test("23 Dec: only a bare mention beside the student's own records is a doubt for the decide call; a real other owner never is", () => {
  for (const t of ["my sister says I am good at art, what do my results say", "My brother took science. Show my assessment results", "my friend told me about my report, what does my report say"])
    assert.equal(ownerOfAsk(t, ID), "doubt", t);
  for (const t of ["Show his results", "Show my assessment results for them.", "Show my assessment results and my friend's results.", "What are my results for stu-42", "my friend Riya and their scores",
    "mere dost ke results batao", "someone else's marks and my results", "What did my brother score in the assessment?"]) assert.equal(ownerOfAsk(t, ID), "other", t);
  for (const t of OWN_ASKS) assert.equal(ownerOfAsk(t, ID), "own", t);
});
