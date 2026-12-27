// Follow-up row (10 Dec, VY-G-048/049): "जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?" reached the model as
// "जर्मनी में [NAME] की पढ़ाई ...", so the answer gave general Germany requirements with no nursing point. Every Devanagari subject,
// degree, exam and destination word in the "X की / का / के" slot was masked as a name. Real names in the same slot stay masked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskGuestIdentifiers } from "../src/student/classify.js";

const KEPT = ("नर्सिंग पायलट एमबीबीएस बीडीएस फार्मेसी आर्किटेक्चर डिज़ाइन डिजाइन फैशन लॉ एलएलबी वकालत मैनेजमेंट होटल एविएशन पत्रकारिता " +
  "जर्नलिज्म कंप्यूटर साइंस मेडिसिन डेंटल वेटरनरी एग्रीकल्चर बायोटेक्नोलॉजी साइकोलॉजी मनोविज्ञान अकाउंटिंग बिजनेस इकोनॉमिक्स " +
  "अर्थशास्त्र एनिमेशन फिजियोथेरेपी डेटा इंजीनियरिंग बीटेक एमटेक एमबीए एमएस बीएससी एमएससी बीकॉम बीबीए पीएचडी नीट जेईई " +
  "रूस यूक्रेन जॉर्जिया कजाकिस्तान किर्गिस्तान फिलीपींस नेपाल बांग्लादेश न्यूज़ीलैंड जर्मनी कनाडा ऑस्ट्रेलिया").split(" ");

test("only an exact Hindi Course Compare location question exempts the course noun", () => {
  for (const noun of ["कोर्स", "कोर्सों", "पाठ्यक्रम", "पाठ्यक्रमों", "प्रोग्राम", "प्रोग्रामों"]) {
    const q = `${noun} की तुलना कहाँ करें?`;
    assert.deepEqual(maskGuestIdentifiers(q), { masked: q, spans: [] }, q);
  }
  for (const name of ["प्रिया", "प्रीतिप्रोग्राम", "अनजाना"]) {
    assert.deepEqual(maskGuestIdentifiers(`${name} की तुलना कहाँ करें?`), {
      masked: "[NAME] की तुलना कहाँ करें?", spans: [{ text: name, tag: "NAME" }],
    });
  }
  assert.deepEqual(maskGuestIdentifiers("प्रोग्राम की तुलना कहाँ करें? 9876501234"), {
    masked: "[NAME] की तुलना कहाँ करें? [CONTACT]",
    spans: [{ text: "9876501234", tag: "CONTACT" }, { text: "प्रोग्राम", tag: "NAME" }],
  });
  assert.deepEqual(maskGuestIdentifiers("प्रोग्राम की तुलना कहाँ करें? और कुछ भी"), {
    masked: "[NAME] की तुलना कहाँ करें? और कुछ भी", spans: [{ text: "प्रोग्राम", tag: "NAME" }],
  });
});

test("Hindi subject, degree, exam and country words in the की slot are kept", () => {
  for (const w of KEPT) {
    const q = `जर्मनी में ${w} की पढ़ाई के लिए क्या योग्यता चाहिए?`;
    assert.equal(maskGuestIdentifiers(q).masked, q, w);
  }
});

test("the live questions keep their subject", () => {
  for (const q of ["जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?", "रूस में एमबीबीएस का खर्च कितना है?", "कनाडा में एमबीए की फीस"]) {
    assert.equal(maskGuestIdentifiers(q).masked, q, q);
  }
});

// 27 Dec (T-23): "यूके या कनाडा, मास्टर्स के लिए" reached the model as "यूके या कनाडा, [NAME] के लिए", so the comparison lost the level and its official figures.
test("a level of study is not a person's name", () => {
  for (const w of ["मास्टर्स", "बैचलर्स", "बैचलर", "ग्रेजुएशन", "स्नातक", "परास्नातक", "स्नातकोत्तर"]) for (const q of [`यूके या कनाडा, ${w} के लिए कौन सा बेहतर है?`, `जर्मनी में ${w} की फीस कितनी है?`, `${w} का खर्च`])
    assert.equal(maskGuestIdentifiers(q).masked, q, q);
  for (const [q, name] of [["मास्टर्स के लिए रोहित की फीस कितनी होगी?", "रोहित"], ["प्रिया के लिए मास्टर्स", "प्रिया"]] as const) assert.ok(!maskGuestIdentifiers(q).masked.includes(name), maskGuestIdentifiers(q).masked);
});

// 27 Dec (live): "वहाँ के लिए कौन सा एग्जाम देना होगा?" went out as "[NAME] के लिए ...", so a comparison of two countries lost both of them.
test("words for a place, a pair, a time or a study thing are not a person's name", () => {
  for (const w of "वहाँ वहां यहाँ यहां दोनों तीनों सभी किस साल महीने विदेश शहर बैंक पेपर टेस्ट एग्ज़ाम यूनिवर्सिटी विश्वविद्यालय कॉलेज स्कूल काम परमिट दस्तावेज़ अंग्रेज़ी".split(" "))
    for (const q of [`${w} के लिए कौन सा फॉर्म चाहिए?`, `${w} का खर्च कितना है?`]) assert.equal(maskGuestIdentifiers(q).masked, q, q);
  for (const w of ["dono", "Dono", "donon", "teeno", "sabhi", "saal", "mahine", "videsh", "shehar", "bank", "test", "kaam", "documents"])
    for (const q of [`${w} ke liye kya chahiye?`, `${w} ka kharcha kitna hai?`]) assert.equal(maskGuestIdentifiers(q).masked, q, q);
  // "देश / desh" is a country only behind "which / that / every": Desh is a given name too.
  for (const q of ["किस देश के लिए कौन सा एग्ज़ाम है?", "किसी देश का खर्च कितना है?", "kis desh ka kharcha kam hai?", "us desh ke liye kya chahiye?"]) assert.equal(maskGuestIdentifiers(q).masked, q, q);
  // A name beside such a word, and a word that can be a name, still go.
  for (const [q, name] of [["वहाँ रोहन के लिए क्या चाहिए?", "रोहन"], ["दोनों में प्रिया का खर्च कितना है?", "प्रिया"], ["रोहन के लिए वहाँ कौन सा टेस्ट है?", "रोहन"], ["dono me Rohan ka kharcha kitna hai?", "Rohan"], ["अभी के लिए क्या चाहिए?", "अभी"], ["Desh ka kharcha kitna hai?", "Desh"], ["मेरे भाई देश के लिए कॉलेज बताओ", "देश"], ["mere bhai desh ke liye college batao", "desh"],
    ["kis desh ke liye Desh ka form hai?", "Desh"], ["जॉब की फीस कितनी है?", "जॉब"], ["Sabhi wants a job", "Sabhi"], ["Can Sabhi become a doctor?", "Sabhi"], ["Can Dono become a doctor?", "Dono"], ["Sabhi ke liye kya chahiye?", "Sabhi"]] as const)
    assert.ok(!maskGuestIdentifiers(q).masked.includes(name), maskGuestIdentifiers(q).masked);
});

test("a person's name in the same slot is still masked", () => {
  for (const [q, name] of [["प्रिया की पढ़ाई के लिए क्या चाहिए?", "प्रिया"], ["राहुल का खर्च कितना है?", "राहुल"], ["नेहा की फीस", "नेहा"]] as const) {
    const m = maskGuestIdentifiers(q).masked;
    assert.ok(!m.includes(name) && m.includes("[NAME]"), `${q} -> ${m}`);
  }
});

// "wahan ka kharch kitna hai?" after a Russia MBBS question went out as "[NAME] ka kharch", so the place was lost. "there" / "here"
// adverbs name no one, in any case.
test("Hinglish place adverbs in the ka slot are kept, in any case", () => {
  for (const q of ["wahan ka kharch kitna hai?", "Wahan ka kharch kitna hai?", "vahan ki fees?", "yahan ka kharcha", "Waha ki padhai kaisi hai?", "wahaan ke rules"]) {
    assert.equal(maskGuestIdentifiers(q).masked, q, q);
  }
  assert.match(maskGuestIdentifiers("Rahul ka kharch kitna hai?").masked, /\[NAME\]/u);
});

// "do lakh me ho jayega?" after a Russia MBBS question went out bare, so the answer guessed abroad vs India. A short "will it fit in
// <amount>?" ask, with the amount in digits or Hinglish number words, carries the earlier question.
test("a bare budget-fit ask carries the earlier question", async () => {
  const { resolveGuestFollowUp } = await import("../src/student/graph.js");
  const ctx = [{ q: "Russia me MBBS karna hai, kya chahiye?", a: "Russia me MBBS ke liye NEET qualify karna zaroori hai." }];
  for (const t of ["do lakh me ho jayega?", "20 lakh me ho jayega?", "paanch lakh mein hoga?", "kya 10 lakh me ho jayega?", "das lakh tak chalega?"]) {
    assert.match(resolveGuestFollowUp(t, ctx), /Russia me MBBS/u, t);
  }
  // The "aur <amount>" shape (fix 3, 8 Dec) carries the earlier country; number words now count as an amount there too.
  for (const t of ["aur do lakh me?", "aur paanch lakh mein?"]) assert.match(resolveGuestFollowUp(t, ctx), /Russia/u, t);
  // A budget ask that names its own topic is a question of its own.
  for (const t of ["do lakh me kaunsa course ho jayega?", "Canada me 20 lakh me ho jayega?"]) {
    assert.doesNotMatch(resolveGuestFollowUp(t, ctx), /Russia me MBBS/u, t);
  }
});

// "rent aur food ka kharch kitna hai?" and "mess ka kharch kitna?" after a Russia MBBS question went out bare. A cost ask made only of
// living-cost items and frame words carries the earlier question.
test("a bare living-cost item ask carries the earlier question", async () => {
  const { resolveGuestFollowUp } = await import("../src/student/graph.js");
  const ctx = [{ q: "Russia me MBBS karna hai, kya chahiye?", a: "Russia me MBBS ke liye NEET qualify karna zaroori hai." }];
  for (const t of ["rent aur food ka kharch kitna hai?", "mess ka kharch kitna?", "hostel aur khane ka kharcha kitna hoga?", "How much is rent and food?", "kiraya kitna hai?"]) {
    assert.match(resolveGuestFollowUp(t, ctx), /Russia/u, t);
  }
  for (const t of ["rent in Canada kitna hai?", "IELTS ka kharch kitna hai?", "Priya ka kharch kitna hai?"]) {
    assert.doesNotMatch(resolveGuestFollowUp(t, ctx), /Russia me MBBS|for studying in Russia/u, t);
  }
});

// Live replay (10 Dec): "food" and "mess" were masked as names before the follow-up check ran, and "do lakh me ho jayega?" never asked
// for the earlier turns, so both still went out bare.
test("living-cost items are not masked, and a budget-fit ask asks for the earlier turns", async () => {
  for (const q of ["rent aur food ka kharch kitna hai?", "mess ka kharch kitna?", "Food ka kharcha?", "accommodation ka kharch"]) {
    assert.equal(maskGuestIdentifiers(q).masked, q, q);
  }
  const { needsGuestContext } = await import("../src/student/graph.js");
  const ctx = [{ q: "Russia me MBBS karna hai, kya chahiye?", a: "Russia me MBBS ke liye NEET qualify karna zaroori hai." }];
  for (const t of ["do lakh me ho jayega?", "kya 10 lakh me ho jayega?", "rent aur food ka kharch kitna hai?", "mess ka kharch kitna?"]) {
    assert.ok(needsGuestContext(t, ctx), t);
  }
});

// Review (10 Dec): negatives come back exactly as typed, and a living-cost ask after a question with no place or study topic is a
// question of its own.
test("asks that are not follow-ups come back unchanged", async () => {
  const { resolveGuestFollowUp, needsGuestContext } = await import("../src/student/graph.js");
  const ctx = [{ q: "Russia me MBBS karna hai, kya chahiye?", a: "Russia me MBBS ke liye NEET qualify karna zaroori hai." }];
  for (const t of ["rent in Canada kitna hai?", "Priya ka kharch kitna hai?", "Canada me 20 lakh me ho jayega?", "do lakh me MBBS ho jayega?"]) {
    assert.equal(resolveGuestFollowUp(t, ctx), t, t);
  }
  assert.ok(!needsGuestContext("do lakh me MBBS ho jayega?", ctx));
  const offTopic = [{ q: "What is photosynthesis?", a: "Photosynthesis is how plants make food from light." }];
  for (const t of ["how much is food", "hostel kitna hai?", "rent aur food ka kharch kitna hai?", "mess ka kharch kitna?"]) {
    assert.equal(resolveGuestFollowUp(t, offTopic), t, t);
  }
});

// Hinglish row (10 Dec, VY-G-075): study-process nouns, tests and documents in the की slot are kept.
test("Hindi study-process words in the की slot are kept", () => {
  for (const w of "इंटरव्यू एग्जाम एप्लीकेशन फॉर्म कोचिंग ट्रेनिंग इंटर्नशिप प्लेसमेंट रिजल्ट सर्टिफिकेट डिप्लोमा सिलेबस काउंसलिंग ब्याज ईएमआई टोफेल जीआरई सैट पीटीई एसओपी रिज्यूमे".split(" ")) {
    const q = `वीज़ा ${w} की तैयारी कैसे करें?`;
    assert.equal(maskGuestIdentifiers(q).masked, q, w);
  }
  assert.equal(maskGuestIdentifiers("वीज़ा इंटरव्यू की तैयारी कैसे करें?").masked, "वीज़ा इंटरव्यू की तैयारी कैसे करें?");
  assert.match(maskGuestIdentifiers("अनन्या की तैयारी कैसे करें?").masked, /\[NAME\]/u);
  // Reviewer (10 Dec): जॉब is also the given name Job, so it is not on the keep-list and stays masked in the slot.
  assert.match(maskGuestIdentifiers("जॉब की फीस कितनी है?").masked, /\[NAME\]/u);
});
