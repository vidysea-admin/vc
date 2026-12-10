// Name-leak fix (10 Dec, narrowed per Umesh): a guest's name before "ke / के" reached the model in clear ("Priya ke papa",
// "Rahul ke rehne ka kharch"). Only two shapes are masked: any word before "ke" + a family word, and a listed name before "ke".
// Places, institutions, exams and budget words stay readable (review B cycle 2: IIT, Kerala, Sydney, Russia).
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskGuestIdentifiers } from "../src/student/classify.ts";

test("a name before ke / के + a family word is masked", () => {
  for (const [q, name] of [["Priya ke papa doctor hain", "Priya"], ["Aman ke papa", "Aman"], ["रोहन के पापा", "रोहन"], ["Neha ke bhai ka college", "Neha"],
    ["Ishaan ke mummy kya bolengi", "Ishaan"], ["अनन्या के पिताजी", "अनन्या"], ["AMAN ke papa", "AMAN"]] as const) {
    const m = maskGuestIdentifiers(q).masked;
    assert.ok(!m.includes(name) && m.includes("[NAME]"), `${q} => ${m}`);
  }
});

test("a listed name before ke is masked whatever follows", () => {
  for (const [q, name] of [["Rahul ke rehne ka kharch", "Rahul"], ["rahul ke marks", "rahul"], ["Rohit ke 90 marks", "Rohit"]] as const) {
    const m = maskGuestIdentifiers(q).masked;
    assert.ok(!m.includes(name) && m.includes("[NAME]"), `${q} => ${m}`);
  }
});

test("places, institutions, exams, months and budget words before ke stay readable", () => {
  for (const q of ["IIT hostel ka kharch", "IIT ke baad kya", "Kerala ke marks", "Sydney ke rehne ka kharch", "Russia ke colleges kaise hain",
    "CBSE ke marks", "NEET ke 600 marks", "Kota ke coaching", "June ke exams", "May ke baad admission", "mere bhai ke papa", "मेरे भाई के पापा",
    "papa ke paas 10 lakh hain", "20 lakh ka budget hai", "रूस के कॉलेज", "दोस्त के साथ", "wahan rehne ka kharch", "college ke hostel ka kharch",
    "Bhopal ke papa log", "Kerala ke dada", "Jaipur ke maa", "IIT ke bhai log"]) {
    const m = maskGuestIdentifiers(q).masked;
    assert.equal(m, q, `${q} => ${m}`);
  }
  // "bhai ka" was already masked before this fix; the acronym before "ke" is not.
  assert.equal(maskGuestIdentifiers("IIT ke bhai ka kharch").masked, "IIT ke [NAME] ka kharch");
});

// Review (10 Dec, कला): a name introduced in the message is masked at every later use, also where the word alone would be kept.
test("a name introduced once is masked at every use", () => {
  for (const [q, name] of [["मेरा नाम कला है, कला की फीस कितनी है?", "कला"], ["My name is Priya. Priya ke liye kaunsa course?", "Priya"]] as const) {
    const m = maskGuestIdentifiers(q).masked;
    assert.ok(!m.includes(name), `${q} => ${m}`);
  }
  // The stream word alone stays: "कला की पढ़ाई" is arts, not a person.
  assert.equal(maskGuestIdentifiers("कला की पढ़ाई के बाद क्या करें?").masked, "कला की पढ़ाई के बाद क्या करें?");
  assert.match(maskGuestIdentifiers("My name is Will, will I get a visa?").masked, /will I get/u);
  // Review (10 Dec): a capitalised possessor that is also a word stays readable in lower case elsewhere.
  assert.equal(maskGuestIdentifiers("Hope ke papa. I hope to get IIT").masked, "[NAME] ke papa. I hope to get IIT");
  assert.equal(maskGuestIdentifiers("Sunny ke papa, sunny day").masked, "[NAME] ke papa, sunny day");
});
