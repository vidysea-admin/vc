/**
 * Vidysea scorecard on 80b3a7c7 (3 Dec): the country was lost whenever the question said "<country> student visa" (B19, H-EN4, F-HG3, I-HG7,
 * I-EN4, I-HI6, X6: "How much money do I need to show for a US student visa?" listed Germany, Canada, UK and Australia). The privacy floor
 * hid the country as [CITY] / [SCHOOL] and the Hindi word for visa as [NAME]. Also: a made-up "AI University" was carried into follow-ups
 * from the tool line "AI University Finder".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { finalGuestMask, maskGuestIdentifiers } from "../src/student/classify.js";
import { keepJudgedCountries, resolveGuestFollowUp, resolveSignedInFollowUp } from "../src/student/graph.js";
import { withoutToolLines } from "../src/tools/catalog.js";

const through = (q: string, judged = q) => { const f = maskGuestIdentifiers(q); return keepJudgedCountries(q, judged, finalGuestMask(judged, f.spans, f.masked)); };

test("a country in front of 'student visa' stays in the question the model sees", () => {
  for (const q of [
    "How much money do I need to show for a US student visa?",
    "How do I apply for a UK student visa?",
    "What documents do I need for an Australia student visa?",
    "Australia student visa ke liye kya documents chahiye?",
    "UK student visa ke liye kitna paisa dikhana hota hai?",
    "Canada student visa process?",
    "Canada study permit ke liye kitna fund chahiye?",
    "Germany visa ke liye blocked account kitna?",
  ]) assert.equal(through(q), q, q);
  assert.equal(through("What are the Australian student visa requirements?"), "What are the Australian student visa requirements?");
  assert.equal(through("Canadian study permit processing time?"), "Canadian study permit processing time?");
});

test("the Hindi words for visa, loan and scholarship are never masked as a name", () => {
  for (const q of ["अमेरिका के स्टूडेंट वीज़ा के लिए क्या चाहिए?", "अमेरिका के स्टूडेंट वीजा के लिए क्या चाहिए?", "यूके स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?",
    "ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए दस्तावेज़?", "एजुकेशन लोन के लिए क्या चाहिए?", "स्कॉलरशिप के लिए कैसे अप्लाई करें?", "छात्रवृत्ति के लिए कौन पात्र है?"]) {
    assert.doesNotMatch(maskGuestIdentifiers(q).masked, /\[NAME\]/u, q);
  }
});

test("a person, a school or a home town in front of 'student visa' stays hidden", () => {
  for (const [q, hidden] of [
    ["Rahul student visa ke liye kya chahiye?", "Rahul"],
    ["DPS student visa process?", "DPS"],
    ["Kanpur student visa office?", "Kanpur"],
    ["My friend Georgia student visa got rejected, Georgia visa rules?", "Georgia"],
    ["Sharma student visa consultants ka number?", "Sharma"],
    ["Jordan student visa ke liye kya chahiye? Mera dost Jordan bhi apply karega", "Jordan"],
    ["tell us about the US student visa", " US "],
  ] as const) {
    const out = through(q);
    assert.ok(!out.includes(hidden), `${q} -> ${out}`);
  }
  // The judge masked the country: the mask stands.
  assert.ok(!through("Canada student visa process?", "[SCHOOL] student visa process?").includes("Canada"));
});

test("a tool name in the previous answer ('AI University Finder') is never carried as a university", () => {
  const context = [{
    q: "Best universities in Germany for computer science?",
    a: "Good options are Heidelberg University and RWTH Aachen University.\nYou can also use these on Vidysea:\nAI University Finder: a chat that builds your preferences. /ai-university-finder-study-abroad\nUniversity Finder: search programmes. /search",
  }];
  const out = resolveGuestFollowUp("Which of these is cheapest?", context);
  assert.match(out, /Heidelberg University/u);
  assert.match(out, /RWTH Aachen/u);
  assert.doesNotMatch(out, /AI University/u, out);
  const inline = [{ q: "Best universities in Germany?", a: "Try the AI University Finder first. Good options are Heidelberg University and LMU Munich." }];
  assert.doesNotMatch(resolveGuestFollowUp("Which of these is cheapest?", inline), /AI University/u);
});

test("the appended tool lines are not read as part of the previous answer (guest and signed-in)", () => {
  const tool = "\nYou can also use these on Vidysea:\nAI University Finder: a chat that builds your preferences. /ai-university-finder-study-abroad\nUniversity Finder: search programmes. /search";
  const q = "Best universities in Germany for computer science?";
  // No university in the answer: the topic fallback must not pick "ai" out of the tool name.
  const none = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: "Germany has many public universities with low fees." + tool }]);
  assert.doesNotMatch(none, /(?<![\p{L}\p{N}])ai(?![\p{L}\p{N}])/iu, none);
  const hinglish = resolveGuestFollowUp("Which of these is cheapest?", [{
    q,
    a: "Achhe options Heidelberg University aur RWTH Aachen University hain.\nAap Vidysea par ye tools bhi use kar sakte hain:\nAI University Finder: preferences chat. /ai-university-finder-study-abroad",
  }]);
  assert.match(hinglish, /Heidelberg University/u);
  assert.doesNotMatch(hinglish, /AI University/u, hinglish);
  const signedIn = resolveSignedInFollowUp("Which of these is cheapest?", [
    { role: "user", text: q },
    { role: "assistant", text: "Good options are Heidelberg University and RWTH Aachen University." + tool },
    { role: "user", text: "Which of these is cheapest?" },
  ]);
  assert.match(signedIn, /Heidelberg University/u);
  assert.doesNotMatch(signedIn, /AI University/u, signedIn);
});

test("review fixes: a surname that is also a nationality word stays hidden; a Hindi country keeps the student's spelling", () => {
  for (const q of ["Mary German student visa process?", "Singh Dutch student visa kaise milega?", "Raj Australian student visa status?"]) {
    const out = through(q);
    assert.doesNotMatch(out, /German|Dutch|Australian/u, `${q} -> ${out}`);
  }
  assert.equal(through("What are the German student visa requirements?"), "What are the German student visa requirements?");
  assert.equal(through("ऑस्ट्रेलिया के लिए IELTS में कितने बैंड चाहिए?"), "ऑस्ट्रेलिया के लिए IELTS में कितने बैंड चाहिए?");
  assert.equal(through("कनाडा में पढ़ाई का खर्च कितना है?"), "कनाडा में पढ़ाई का खर्च कितना है?");
  // Study nouns in the "X का / की" slot are not a person; a real name in the same slot still is.
  for (const q of ["कोर्स की फीस कितनी है?", "डिग्री का स्कोप क्या है?", "नौकरी के लिए क्या चाहिए?"]) assert.doesNotMatch(maskGuestIdentifiers(q).masked, /\[NAME\]/u, q);
  assert.match(maskGuestIdentifiers("राहुल का एडमिशन कैसे होगा?").masked, /\[NAME\]/u);
});

test("review fixes: the single-tool line, a hyphenated tool name and a tool named inside the answer are never carried", () => {
  const q = "Best universities in Germany for computer science?";
  const list = "Options in Germany: Technical University of Munich, RWTH Aachen University and University of Mannheim.";
  for (const promo of [
    "\n\nYou can also use University Finder on Vidysea to search universities and programmes and filter the results: https://dev-new.vidysea.com/search",
    "\n\nAap Vidysea ka University Finder bhi use kar sakte hain (universities aur programmes search): https://dev-new.vidysea.com/search",
    "\n\nआप Vidysea का University Finder भी इस्तेमाल कर सकते हैं (यूनिवर्सिटी खोजें): https://dev-new.vidysea.com/search",
  ]) {
    const out = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: list + promo }]);
    assert.match(out, /University of Mannheim in Germany\)$/u, out);
    assert.doesNotMatch(out, /You|Aap|आप|Finder/u, out);
  }
  const hyphen = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: "Use the AI University-Finder, plus Monash University and Deakin University." }]);
  assert.match(hyphen, /Monash University, Deakin University/u);
  assert.doesNotMatch(hyphen, /AI University/u, hyphen);
  const inline = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: "Try AI University Finder. Also Monash University." }]);
  assert.doesNotMatch(inline, /(?<![\p{L}\p{N}])ai(?![\p{L}\p{N}])/iu, inline);
  // A genuine answer line that only starts like the lead-in is kept.
  const kept = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: "You can also use DAAD scholarships at Heidelberg University and RWTH Aachen University." }]);
  assert.match(kept, /Heidelberg University, RWTH Aachen University/u, kept);
});

test("second review: a Hindi name that is also India, 'and Irish', a list hyphen and words in front of a tool name", () => {
  // भारत is also a first name: the student's spelling is never echoed for it (the English word comes back, as before).
  assert.doesNotMatch(through("मेरा दोस्त भारत के लिए आवेदन करना चाहता है"), /भारत/u);
  assert.doesNotMatch(through("Mary and Irish student visa process?"), /Irish/u);
  const q = "Best universities in Germany for engineering?";
  const dash = resolveGuestFollowUp("Which of these is cheapest?", [{ q, a: "Options: Technical University of Munich - compare tuition and fees, and RWTH Aachen University - tool for engineers." }]);
  assert.match(dash, /Technical University of Munich, RWTH Aachen University/u, dash);
  // Only the catalog's own tool labels are removed; a country or a university in front of one stays.
  assert.equal(withoutToolLines("Germany Cost Calculator shows fees."), "Germany  shows fees.");
  assert.equal(withoutToolLines("Oxford University Explorer programme is good"), "Oxford University Explorer programme is good");
  assert.equal(withoutToolLines("The Georgia Tech Finder Program"), "The Georgia Tech Finder Program");
  assert.equal(withoutToolLines("Try the AI University-Finder or the University Finder."), "Try the  or the .");
  assert.equal(withoutToolLines("the test requirements for Germany"), "the test requirements for Germany");
});
