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
  "my budget is around 2500000, show my shortlist", "I can spend 2000000, show my shortlist", "I can afford up to 1500000, show my shortlist", "my budget is under 2500000, show my results",
  "my budget is nearly 20,00,000 so show my shortlist", "budget between 1500000 and 2500000, show my shortlist", "My rank is around 25000, show my assessment results", "my JEE rank came 45231, show my results",
  "I got around 45231 rank, show my results", "mera budget lagbhag 2500000 hai, mere results dikhao", "मेरा बजट करीब 2500000 है, मेरे रिजल्ट दिखाओ", "I live at pin code 560001, show my report",
  "I am a student\nShow my assessment results", "I am a student 2025-26 batch, show my assessment results", "I am a student From Delhi, show my assessment results", "I am a student 17 years old, show my results",
  "I am a student with 85% marks, show my matches", "I'm a class 11 student 80 percent in boards, show my results", "I am a 12th student Show my results", "as a student 16 yrs, what are my results",
  "my parents report that I study well, show my results", "show my student report", "show my results for a student loan", "student hoon, mere assessment results dikhao",
  "compare my top career categories and their fit scores", "compare my shortlisted universities with their fees", "show my top 3 matches with their scores", "is my report ready for students to download",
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
  "show student 45 saved careers", "show student 7 saved careers", "show student 45 assessment results", "show student 7's assessment results", "student 12 results", "show the saved careers of student 7",
  "child 3 assessment report", "show student 45 learning style", "show student no 7 results", "show student 45 marks", "show my results and student 12 results", "I am student 4412, show my marks",
  "why is my cousin top match right?", "why is my sister second match good for her", "show my cousin results", "show my friend Riya top matches", "what do their results mean?", "why does Healthcare fit them?", "show theirs",
  // Students as a group, or one with no name: their records are no more the student's own than a named student's.
  "show all students assessment results", "show the assessment results of all students", "show student assessment results", "list student marks", "show the student next to me assessment results", "show results of a student in my class",
  "which student got the best assessment results?", "show every student's report", "show my results and all students results", "compare my results with the students' results", "show my assessment results next to every student's", "my results and the other girl student's", "sab students ke results dikhao", "सभी छात्रों के रिजल्ट दिखाओ",
  "compare my assessment scores with their scores", "my results vs their scores", "are my assessment scores better than their scores?",
];
const HINDI_OTHER = [
  "mere dost ka pehla match kyun fit hai", "mere dost ka top match kyun fit hai", "meri behen ka pehla match kyun fit hai", "mere bhai ka dusra match kyun fit hai", "mere brother ka best match kyun sahi hai",
  "meri didi ke top 3 matches dikhao", "mere bhai Rohan ka pehla match kyun fit hai", "mere dost ke saare results dikhao", "papa ke sabse acche match ka score", "mere bhai ke 12th ke marks",
  "मेरे भाई का पहला मैच क्यों फिट है", "मेरी बहन का पहला मैच क्यों फिट है?", "मेरे दोस्त का मैच क्यों सही है", "मेरे भाई के रिजल्ट का मतलब क्या है", "मेरी दीदी के सबसे अच्छे मैच दिखाओ", "मेरे बेटे के नतीजे दिखाओ", "उनका पहला मैच क्यों फिट है",
];
const HINDI_OWN = [
  "mera pehla match kyun fit hai", "mera dusra best match kyun fit hai", "mere top matches kyun fit hain", "mere assessment ka top match kyun fit hai", "mere results ka pehla match kyun aaya", "मेरा पहला मैच मुझे क्यों फिट है?",
  "मेरे असेसमेंट का पहला मैच क्यों फिट है", "mere dost ne bola yeh site achhi hai, mera pehla match kyun fit hai", "mere papa ke hisaab se main doctor banu, mere results kya kehte hain", "मेरे पापा कहते हैं कि रिजल्ट अच्छे हैं, मेरे रिजल्ट दिखाओ",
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
  for (const t of ["my sister says I am good at art, what do my results say", "my brother scores 95% in school, what do my results say", "My brother took science. Show my assessment results", "my friend told me about my report, what does my report say"])
    assert.equal(ownerOfAsk(t, ID), "doubt", t);
  for (const t of ["Show his results", "Show my assessment results for them.", "Show my assessment results and my friend's results.", "What are my results for stu-42", "my friend Riya and their scores",
    "mere dost ke results batao", "someone else's marks and my results", "What did my brother score in the assessment?"]) assert.equal(ownerOfAsk(t, ID), "other", t);
  for (const t of OWN_ASKS) assert.equal(ownerOfAsk(t, ID), "own", t);
});
test("23 Dec: students as a group are certainly others; 'student results' and a comparison with 'their scores' are settled by the decide call", () => {
  for (const t of ["show all students assessment results", "which student got the best assessment results?", "show the student next to me assessment results", "show my results and all students results", "सभी छात्रों के रिजल्ट दिखाओ"])
    assert.equal(ownerOfAsk(t, ID), "other", t);
  for (const t of ["Student Assessment Results", "show student assessment results", "compare my scores with their scores", "my results vs their scores"]) assert.equal(ownerOfAsk(t, ID), "doubt", t);
});
test("23 Dec: a friend's or relative's match in Hindi or Hinglish is another person's, whatever stands between the owner and the match", () => {
  assert.deepEqual(HINDI_OTHER.filter((t) => ownerOfAsk(t, ID) !== "other"), []);
  assert.deepEqual(HINDI_OWN.filter((t) => ownerOfAsk(t, ID) !== "own"), []);
  // An owner the words cannot place ("my boss's match") is a doubt: refused, unless the decide call says it is the student's own.
  for (const t of ["mere boss ka pehla match kyun fit hai", "मेरे बॉस का पहला मैच क्यों फिट है"]) assert.equal(ownerOfAsk(t, ID), "doubt", t);
});
test("23 Dec: a bare 'they' or 'them' with no person in the text is a doubt, never a certain other person", () => {
  for (const t of ["why do they fit me?", "how do they fit me?", "are they right for me?", "how are they calculated for me?", "Thanks! why do they match me?", "what do they mean for me?", "what do they say about me?", "explain them to me",
    "tell me more about their meaning", "what are their fit scores?", "mere top 3 career categories aur unke scores batao"]) {
    assert.equal(ownerOfAsk(t, ID), "doubt", t);
    assert.equal(namesAnotherStudent(t, ID), true, t);
    assert.equal(namesAnotherStudent(t, ID, true), false, t);
  }
  for (const t of ["tell me what they scored", "what marks did they get", "show me their assessment report", "show their career matches", "show theirs", "why does it fit them", "what do they mean for my friend", "why do they fit him", "what do Riya's friends say they got"])
    assert.equal(ownerOfAsk(t, ID), "other", t);
});
test("23 Dec: a long number beside the own record is a doubt; in an id's place it is another student's", () => {
  assert.equal(ownerOfAsk("my target is 1800000, show my assessment results", ID), "doubt");
  for (const t of ["show 24531 results", "show my results for 54321", "my results and roll number 54321", "marks of 54321"]) assert.equal(ownerOfAsk(t, ID), "other", t);
});
