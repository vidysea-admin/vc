// PL-26 (vidyax guest R3, 1 Dec): replies were cut mid-list at "Aap pure sciences (B.Sc." because the dot before a capitalised
// "Physics" counted as a sentence end. Degree short forms, inner-dot abbreviations and a dot inside an open bracket never end a sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chatLength, chatLengthFor } from "../src/student/lang.js";

test("PL-26: B.Sc., B.Com., Ph.D., M.Sc. and a dot inside an open bracket do not cut the reply", () => {
  const a = "Engineering ke alawa BBA aur law hain. Aap pure sciences (B.Sc. Physics, Chemistry) bhi kar sakte hain. Teesra option design hai.";
  assert.equal(chatLength(a), "Engineering ke alawa BBA aur law hain. Aap pure sciences (B.Sc. Physics, Chemistry) bhi kar sakte hain.");
  // 24 Dec (S-24): asked for one line, one sentence is shown; any other wording keeps two.
  for (const ask of ["So which one do you recommend for me, in one line, and why?", "ek line mein batao", "एक वाक्य में बताओ", "Explain in just one sentence"])
    assert.equal(chatLengthFor("I lean towards Ireland, for its B.Sc. Courses in English. Germany has low fees.", ask).endsWith("Germany has low fees."), false, ask);
  for (const ask of ["which one is better?", "one line of work I like is law", "Can I stay in one line of work for life?", "How do I explain a gap in one line on my CV?", "online courses?"]) assert.equal(chatLengthFor("One. Two. Three.", ask), "One. Two.", ask);
  // 24 Dec (T-12): a two-country answer keeps two sentences for each country, not two in all.
  assert.equal(chatLength("Canada: Fees are high. Courses take two years. Third one. Australia: Fees are high too. Courses take two years. Third one."),
    "Canada: Fees are high. Courses take two years.\n\nAustralia: Fees are high too. Courses take two years.");
  assert.equal(chatLength("कनाडा: फ़ीस ज़्यादा है। कोर्स दो साल का है। तीसरा। ऑस्ट्रेलिया: फ़ीस ज़्यादा है। काम मिलता है। तीसरा।"),
    "कनाडा: फ़ीस ज़्यादा है। कोर्स दो साल का है।\n\nऑस्ट्रेलिया: फ़ीस ज़्यादा है। काम मिलता है।");
  assert.equal(chatLengthFor("Canada: Fees are high. Work is allowed. Australia: Fees vary. Work is allowed.", "Compare Canada and Australia in one line"), "Canada: Fees are high.\n\nAustralia: Fees vary.");
  assert.equal(chatLengthFor("Yes! Many courses are taught in English. Third one.", "in one line, can I study in Germany?"), "Yes! Many courses are taught in English.");
  assert.equal(chatLength("Fees are high. Note: rules change. Third."), "Fees are high. Note: rules change.");
  assert.equal(chatLength("Fees: high. Work: allowed. Stay: depends. Fourth: no."), "Fees: high. Work: allowed.");
  assert.equal(chatLength("Try B.Com. Finance or law. Both pay well. Third."), "Try B.Com. Finance or law. Both pay well.");
  assert.equal(chatLength("A Ph.D. Takes years. It needs funding. Third."), "A Ph.D. Takes years. It needs funding.");
  assert.equal(chatLength("Consider M.Sc. Data Science. It is in demand. Third."), "Consider M.Sc. Data Science. It is in demand.");
});

test("PL-26: ordinary sentence ends still cut at two", () => {
  assert.equal(chatLength("One. Two. Three."), "One. Two.");
  assert.equal(chatLength("Law is good (and pays). Design too. Third."), "Law is good (and pays). Design too.");
});

// Blind reviews A+B (1 Dec): common words, plain degree names, domains, emoticons and a bracket from an earlier sentence must still cut.
test("PL-26 review: 'be', 'me', a plain degree name, a domain or a stray '(' at a sentence end still cut at two", () => {
  assert.equal(chatLength("It could be. Another thing is useful. Third sentence here."), "It could be. Another thing is useful.");
  assert.equal(chatLength("That works for me. It pays well. Third sentence here."), "That works for me. It pays well.");
  assert.equal(chatLength("You can try BBA, BCA or MBA. Each takes three years. Third thing."), "You can try BBA, BCA or MBA. Each takes three years.");
  assert.equal(chatLength("Check nta.ac.in. It lists dates. Third one here."), "Check nta.ac.in. It lists dates.");
  assert.equal(chatLength("I am sorry :( Please talk to someone. You matter. Third."), "I am sorry :( Please talk to someone. You matter.");
  assert.equal(chatLength("Try law (it pays. Design is fun. Third one. Fourth."), "Try law (it pays. Design is fun. Third one.");
});

// 27 Dec (T-21): "फीस नहीं होती है." closed a Hindi sentence with the English full stop.
test("27 Dec: a Hindi sentence ends with the Hindi full stop; a title, dots of a pause and English stay", () => {
  const f = (t: string): string => chatLengthFor(t, "जर्मनी में खर्च?");
  assert.equal(f("ट्यूशन फीस नहीं होती है. आप आवेदन कर सकते हैं."), "ट्यूशन फीस नहीं होती है। आप आवेदन कर सकते हैं।");
  assert.equal(f("पोर्टल पर देखिए. खर्च कम होगा."), "पोर्टल पर देखिए। खर्च कम होगा।");
  for (const same of ["डॉ. शर्मा से मिलिए।", "यह अच्छा है... फिर भी सोचिए।", "Fees are low. Rent is not.", "B.Sc. करना है।"]) assert.equal(f(same), same);
});

test("29 Dec (T-11 on a phone): a list the first sentence names keeps one short line for each name, whether or not the lines end in a full stop", () => {
  const lead = "Financial analyst, economic consultant, policy analyst, and market research analyst.";
  const lines = ["Financial analyst: reads company accounts and advises on investments.", "Economic consultant: studies markets for companies.", "Policy analyst: checks what a public scheme changes.", "Market research analyst: studies what customers buy."];
  const want = [lead, ...lines].join("\n");
  for (const sep of [" ", "\n", "\n\n"]) assert.equal(chatLength([lead, ...lines].join(sep)), want, JSON.stringify(sep));
  // the same list with no full stop on the first line, and text after the list
  assert.equal(chatLength([lead.slice(0, -1), ...lines].join("\n")), [lead.slice(0, -1), ...lines].join("\n"));
  assert.equal(chatLength(`${[lead, ...lines].join(" ")} All of them need statistics. Third thing.`), want);
  assert.equal(chatLength("वित्तीय विश्लेषक और अर्थशास्त्री अच्छे विकल्प हैं। वित्तीय विश्लेषक: कंपनियों के खाते पढ़ते हैं। अर्थशास्त्री: बाज़ार का अध्ययन करते हैं। तीसरी बात।"), "वित्तीय विश्लेषक और अर्थशास्त्री अच्छे विकल्प हैं।\nवित्तीय विश्लेषक: कंपनियों के खाते पढ़ते हैं।\nअर्थशास्त्री: बाज़ार का अध्ययन करते हैं।");
  // five lines at most; a label the first sentence does not name is no part of the list; one line stays one line
  assert.equal(chatLength("A nurse, a pilot, a lawyer, a doctor, a designer and a chef. Nurse: cares. Pilot: flies. Lawyer: argues. Doctor: treats. Designer: draws. Chef: cooks.").split("\n").length, 6);
  assert.equal(chatLength("Law and design suit you. Note: rules change. Tip: ask your school. Law: cases."), "Law and design suit you. Note: rules change.");
  assert.equal(chatLength("Notes on engineering and law. Note: rules change. Law: cases."), "Notes on engineering and law. Note: rules change.");
  assert.equal(chatLength("Lawn care and piloting. Law: cases. Pilot: flies."), "Lawn care and piloting. Law: cases.");
  assert.equal(chatLength("Nurses and pilots help people. Nurse: cares. Pilots: fly. Third."), "Nurses and pilots help people.\nNurse: cares.\nPilots: fly.");
  assert.equal(chatLength("Law suits you. Law: you argue cases. It pays well. Third."), "Law suits you. Law: you argue cases.");
  assert.equal(chatLengthFor([lead, ...lines].join(" "), "in one line, which careers suit economics?"), lead);
});
