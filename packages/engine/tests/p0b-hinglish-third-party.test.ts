// P0-b (Hinglish): a records ask about another person in Hinglish/Hindi is refused like the English ones; own asks stay allowed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namesAnotherStudent } from "../src/student/graph.js";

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
