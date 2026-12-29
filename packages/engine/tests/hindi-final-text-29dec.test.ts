// 29 Dec (unit hindi): the last-step clean-up of a finished reply: one digit style, no raw web address in the body, no English tool name in brackets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { latinDigits, withoutBodyAddresses } from "../src/student/lang.js";
import { withoutHindiToolBrackets } from "../src/tools/catalog.js";
import { pathlynksPublicGuidance, vidyseaPublicGuidance } from "../src/tools/navigate.js";
import { siteHelpInScript, withoutSignInSentences } from "../src/student/graph.js";

test("digits: Devanagari digits become Latin ones, so one reply holds one digit style", () => {
  assert.equal(latinDigits("२९,७१० ऑस्ट्रेलियाई डॉलर, यानी ₹17.9 लाख"), "29,710 ऑस्ट्रेलियाई डॉलर, यानी ₹17.9 लाख");
  assert.equal(latinDigits("12वीं के बाद 3 साल"), "12वीं के बाद 3 साल");
  assert.equal(latinDigits("no digits here"), "no digits here");
});

test("address: bracketed, 'see' and bare web addresses leave the body whole, in three languages", () => {
  const u = "https://www.legislation.gov.au/F2019L01366/latest/text";
  assert.equal(withoutBodyAddresses(`Funds must be shown (${u}). Next step.`, ""), "Funds must be shown. Next step.");
  assert.equal(withoutBodyAddresses(`Dhan dikhana hoga (dekhein: ${u}). Agla kadam.`, ""), "Dhan dikhana hoga. Agla kadam.");
  assert.equal(withoutBodyAddresses(`रकम दिखानी होगी (देखें ${u})। अगला कदम।`, ""), "रकम दिखानी होगी। अगला कदम।");
  assert.equal(withoutBodyAddresses(`रकम दिखानी होगी, देखें ${u}।`, ""), "रकम दिखानी होगी, देखें legislation.gov.au।");
  assert.equal(withoutBodyAddresses(`See [the rules](${u}) for details.`, ""), "See the rules for details.");
});

test("address: a bare address is said by its short name, so no sentence loses its end", () => {
  for (const [said, want] of [
    ["The rules are at https://www.legislation.gov.au/F2019L01366/latest/text.", "The rules are at legislation.gov.au."],
    ["Apply via https://uni-assist.de.", "Apply via uni-assist.de."], ["Visit https://www.uni-assist.de/en/how-to-apply/ for details.", "Visit uni-assist.de for details."],
    ["Have you opened www.uni-assist.de?", "Have you opened uni-assist.de?"], ["Sources: https://www.aps-india.de/x", "Sources: aps-india.de"],
    ["आधिकारिक साइट: https://www.aps-india.de/x देखें।", "आधिकारिक साइट: aps-india.de देखें।"], ["Use “https://a.org/x” now.", "Use “a.org” now."],
  ] as const) for (const q of ["", "official site do", "कहाँ apply करूँ", "where do I apply"]) assert.equal(withoutBodyAddresses(said, q), want, said);
});

test("address: an e-mail, an address the student typed and a name with a dot stay as they are", () => {
  for (const t of ["Mail me at x@www.example.com please", "Write to help@uni-assist.de.", "B.Tech, Ph.D and 3.5 CGPA, e.g. at uni-assist.de"]) assert.equal(withoutBodyAddresses(t, ""), t);
  assert.equal(withoutBodyAddresses("You wrote https://www.foo.org/a earlier.", "check https://www.foo.org/a"), "You wrote https://www.foo.org/a earlier.");
});

test("digits: the student's own quoted words stay letter for letter, the rest of the reply has one style", () => {
  assert.equal(latinDigits('आपने लिखा: "मेरे ९५% हैं"। यह ८५% से ऊपर है।', "मेरे ९५% हैं"), 'आपने लिखा: "मेरे ९५% हैं"। यह 85% से ऊपर है।');
  assert.equal(latinDigits('"८५%" चाहिए, आपके ९५% हैं।', "मेरे ९५% हैं"), '"85%" चाहिए, आपके 95% हैं।');
});

test("address: the two sites' own page links stay (the widget draws them as buttons); another site's address goes", () => {
  const own = "Your shortlist is here.\n\nhttps://dev-new.vidysea.com/student/journey-details?section=favourites";
  assert.equal(withoutBodyAddresses(own, ""), own);
  const mixed = "Open https://preprodpathlynks.vidysea.com/profile or read https://www.legislation.gov.au/x.";
  assert.equal(withoutBodyAddresses(mixed, ""), "Open https://preprodpathlynks.vidysea.com/profile or read legislation.gov.au.");
  assert.equal(withoutBodyAddresses("Open (https://dev-new.vidysea.com/a) now", ""), "Open (https://dev-new.vidysea.com/a) now");
  assert.equal(withoutBodyAddresses("Open https://notvidysea.com/a now", ""), "Open notvidysea.com now");
  assert.equal(withoutBodyAddresses("Go to https://pathlynks.com/x now", ""), "Go to https://pathlynks.com/x now");
});

test("address: kept when the student asked for the address, and plain text is untouched", () => {
  const u = "https://pathlynks.vidysea.com/signup";
  const said = `The site is ${u}.`;
  for (const q of ["What is the PathLynks website?", "link do please", "वेबसाइट क्या है?", "send me the url"]) assert.equal(withoutBodyAddresses(said, q), said, q);
  assert.equal(withoutBodyAddresses("Open the Career Library (/career-library). Fees: 3 lakh (about).", ""), "Open the Career Library (/career-library). Fees: 3 lakh (about).");
  const lines = "Line one\n• point (a)\n• point  b";
  assert.equal(withoutBodyAddresses(lines, ""), lines);
});

test("tool names: PathLynks shows the Hindi name only; Vidysea keeps the English name once", () => {
  const pl = "आप करियर लाइब्रेरी (Career Library) देखिए। करियर लाइब्रेरी (Career Library) में खोजिए।";
  assert.equal(withoutHindiToolBrackets(pl, "pathlynks"), "आप करियर लाइब्रेरी देखिए। करियर लाइब्रेरी में खोजिए।");
  const vy = "यूनिवर्सिटी खोजें (University Finder) खोलिए। फिर यूनिवर्सिटी खोजें (University Finder) में फ़िल्टर लगाइए।";
  assert.equal(withoutHindiToolBrackets(vy, "vidysea"), "यूनिवर्सिटी खोजें (University Finder) खोलिए। फिर यूनिवर्सिटी खोजें में फ़िल्टर लगाइए।");
  const fixed = "मेरी रिपोर्ट (My Report) खोलिए";
  assert.equal(withoutHindiToolBrackets(fixed, "pathlynks"), fixed.replace(" (My Report)", ""), "any PathLynks label, not only the listed ones");
});

test("tool names: a Vidysea page named on PathLynks keeps its English name once, as it is printed there", () => {
  const t = "दस्तावेज़ों का फ़ोल्डर (Document Vault) आपके Vidysea अकाउंट में है। दस्तावेज़ों का फ़ोल्डर (Document Vault) में अपलोड करें, फिर करियर लाइब्रेरी (Career Library) देखिए।";
  assert.equal(withoutHindiToolBrackets(t, "pathlynks"), "दस्तावेज़ों का फ़ोल्डर (Document Vault) आपके Vidysea अकाउंट में है। दस्तावेज़ों का फ़ोल्डर में अपलोड करें, फिर करियर लाइब्रेरी देखिए।");
});

test("tool names: close misses stay as written", () => {
  for (const t of ["Open the Career Library (free).", "career library (Career Library) in English", "करियर लाइब्रेरी (मुफ़्त) देखिए", "वीज़ा (Visa Guide)", "Career Library (Career Library)"]) {
    assert.equal(withoutHindiToolBrackets(t, "pathlynks"), t, t);
  }
});

test("what can you do: one sentence and at most four short points, in three languages, on both sites", () => {
  const cases = [
    [pathlynksPublicGuidance("what can you do?"), "en"], [pathlynksPublicGuidance("aap kya kar sakte ho?"), "hi-Latn"], [pathlynksPublicGuidance("आप क्या कर सकते हैं?"), "hi"],
    [vidyseaPublicGuidance("what can you do?"), "en"], [vidyseaPublicGuidance("aap kya kar sakte ho?"), "hi-Latn"], [vidyseaPublicGuidance("आप क्या कर सकते हैं?"), "hi"],
  ] as const;
  for (const [g, lang] of cases) {
    assert.ok(g, lang);
    const out = siteHelpInScript(g.message, g.sources, lang);
    const lines = out.split("\n");
    assert.ok(lines.length >= 3 && lines.length <= 5, `${lang}: ${lines.length} lines`);
    assert.ok(!lines[0]!.startsWith("•") && lines.slice(1).every((l) => l.startsWith("• ")), `${lang}: lead then points`);
    assert.ok(lines[0]!.split(/[.।]\s/u).length === 1, `${lang}: one lead sentence`);
    assert.ok(lines.slice(1).every((l) => l.length <= 150), `${lang}: short points`);
    const cleaned = withoutSignInSentences(out);
    assert.doesNotMatch(cleaned, /साइन इन|sign in/iu, `${lang}: no-invite removal still works`);
  }
});

test("29 Dec: with the reply's source list given, a listed address is said by its site name and one that stands nowhere else is kept", () => {
  const u = "https://www.josaa.nic.in/seats";
  assert.equal(withoutBodyAddresses(`Official site: ${u}`, "", ["https://josaa.nic.in/"]), "Official site: josaa.nic.in");
  assert.equal(withoutBodyAddresses(`Official site: ${u}`, "", ["https://other.org/a"]), `Official site: ${u}`);
  assert.equal(withoutBodyAddresses(`Official site: ${u}`, "", []), `Official site: ${u}`);
  assert.equal(withoutBodyAddresses(`Funds must be shown (${u}). Next.`, "", ["https://josaa.nic.in/"]), "Funds must be shown. Next.");
});
