// Fix item 3 (8 Dec, run-8dec-live-a35cc9a3 grades): four Roman Hinglish guest asks got English replies.
// The fixed replies (sign-in line, page location) take the offline detector's language, and it read these asks as English.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectLanguageOffline, resolveReplyLang } from "../src/student/lang.js";
import { GUEST_OWN_DATA_SIGN_IN_TEXT, guestSignInCopy, resolveGuestFollowUp } from "../src/student/graph.js";
import { pageToOpen, renderToolLocation } from "../src/tools/catalog.js";

const HINGLISH_ASKS = ["mere marks dikhao", "mera dashboard kholo", "career library kholo", "aur 10 lakh me?"];

test("PL-G-044, VY-G-090, VY-G-107, VY-G-043: short Roman Hinglish asks are read as Hinglish", () => {
  for (const q of HINGLISH_ASKS) assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
  for (const q of ["meri shortlist dikhao", "pricing page kholiye", "aur 5 lakh mein?"]) assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
});

// Hinglish row (10 Dec, live 4868dd83): the Russia MBBS follow-up "do lakh me ho jayega?" was answered in English; no word of it was a marker.
test("Hinglish future verbs (jayega, chalega, sakega ...) make a short Roman ask Hinglish", () => {
  for (const q of ["do lakh me ho jayega?", "2 lakh me ho jayega?", "itne me chalega?", "kya admission mil jayegi?", "ye kar sakega?", "kab tak ho jaega?",
    "kya mil payega?", "ho jaayegi?", "ye sakenge?", "kab tak ho jaaega?", "admission ho paega?", "scholarship milegi?", "itne me ho jayenge?"]) {
    assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
  }
  for (const q of ["Do you have a list?", "Is 2 lakh enough?", "I will go to Russia", "Jay is my friend, what should he study?", "I met Hoga Singh yesterday", "Sakti is my sister, what should she study?"]) {
    assert.equal(detectLanguageOffline(q).lang, "en", q);
  }
});

test("fix item 3: English asks stay English", () => {
  for (const q of ["Open my dashboard", "show my marks", "open the career library", "Tell me about me and my options", "and in 10 lakh?", "What can I study with 10 lakh?", "Is Aur a good university?", "Can you show me the fees?"]) {
    assert.equal(detectLanguageOffline(q).lang, "en", q);
  }
});

test("PL-G-044: 'mere marks dikhao' gets the Hinglish sign-in line", () => {
  const lang = resolveReplyLang(detectLanguageOffline("mere marks dikhao"), ["en", "hi", "hi-Latn"], "mere marks dikhao");
  assert.equal(guestSignInCopy({ text: "mere marks dikhao", publicPartner: "pathlynks-preprod" }, false, lang, true), GUEST_OWN_DATA_SIGN_IN_TEXT["hi-Latn"]);
});

test("VY-G-090, VY-G-107: the page location line is in Hinglish", () => {
  for (const q of ["mera dashboard kholo", "career library kholo"]) {
    const lang = resolveReplyLang(detectLanguageOffline(q), ["en", "hi", "hi-Latn"], q);
    const tool = pageToOpen(q, "vidysea-dev");
    assert.ok(tool, q);
    const msg = renderToolLocation(tool!, lang).message;
    assert.doesNotMatch(msg, /is in your|You can open/u, `${q}: ${msg}`);
    assert.match(msg, /aapke|bina sign-in/u, `${q}: ${msg}`);
  }
});

test("VY-G-043: 'aur 10 lakh me?' after a budget question with no country keeps the question, not one country from the answer", () => {
  const out = resolveGuestFollowUp("aur 10 lakh me?", [{ q: "mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", a: "20 lakh ke budget mein Germany, France ya Italy ke public universities mein masters ke options mil sakte hain." }], (s) => s);
  assert.match(out, /budget|kis desh/u, out);
  assert.doesNotMatch(out, /\(for studying in (?:France|Germany|Italy)\)/u, out);
});

test("fix item 3: a one-country answer still lends its country to a bare follow-up", () => {
  const out = resolveGuestFollowUp("and the fees?", [{ q: "Where should I study MBBS?", a: "Russia is a popular choice for MBBS." }], (s) => s);
  assert.match(out, /Russia/u, out);
});

test("fix item 3: the budget follow-up passes the context gate; longer or own-topic budget asks are not this shape", async () => {
  const { needsGuestContext } = await import("../src/student/graph.js");
  const c = [{ q: "mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", a: "Germany, France ya Italy." }];
  assert.equal(needsGuestContext("aur 10 lakh me?", c), true);
  for (const q of ["and 10 lakh is enough for an MBA in Canada?", "What can I do with 10 lakh?"]) {
    assert.doesNotMatch(resolveGuestFollowUp(q, c, (s) => s), /follow-up to/u, q);
  }
});

// Review cycle 1 (8 Dec).
test("fix item 3 review: a multi-country answer stops the search, so an older turn's country is not lent", () => {
  const c = [
    { q: "Tell me about studying in Canada", a: "Canada has many options." },
    { q: "mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", a: "Germany, France ya Italy." },
  ];
  const out = resolveGuestFollowUp("aur 10 lakh me?", c, (s) => s);
  assert.doesNotMatch(out, /Canada|France|Germany|Italy/u, out);
  assert.match(out, /follow-up to: "mere paas 20 lakh/u, out);
});

test("fix item 3 review: the budget carry is masked; non-budget asks are left exactly as typed", () => {
  const mask = (s: string) => s.replace(/\bRahul\b/gu, "[name]").replace(/\d{10}/gu, "[num]");
  const c = [{ q: "I am Rahul 9876543210, mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", a: "Germany, France ya Italy." }];
  const out = resolveGuestFollowUp("aur 10 lakh me?", c, mask);
  assert.doesNotMatch(out, /Rahul|9876543210/u, out);
  // B4 review B (19 Dec): a turn that says who the student is ("I am Rahul", a phone) now carries only topic words, never its own words.
  assert.match(out, /\(about the earlier question: masters\)/u, out);
  for (const q of ["and the weather there?", "aur 10 lakh rupees se kya hoga dost", "and 5 k in USD"]) assert.equal(resolveGuestFollowUp(q, c, mask), q, q);
});

test("fix item 3 review: English lines with 'Aur', 'me' or 'nahi' stay English (crisis lines pick their message language here)", () => {
  for (const q of ["Aur hurt me", "Mr Aur hurt me", "give me aur", "Aur me IELTS", "show me nahi", "Aur hit me, I want to die"]) {
    assert.equal(detectLanguageOffline(q).lang, "en", q);
  }
  for (const q of ["aur 10 lakh me?", "aur 5 lakh mein?", "aur 2 crore me"]) assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
});

// r41 (13 Dec, r36 grade note): "aur wahan rehne ka kharcha?" read as English. Place and living-cost words are never English,
// and they count only beside a second Hindi word, so an English sentence or a lone word stays English.
test("r41: a Hinglish living-cost follow-up is Hinglish; English asks with the same words stay English", () => {
  for (const q of ["aur wahan rehne ka kharcha?", "rehne ka kharcha?", "yahan ka kharcha kitna?", "wahan rehna mehenga hai?", "aur waha ka kharcha", "Netherlands masters kharcha bata do"]) {
    assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
  }
  // r41 review: an English crisis line with one of the new words stays English.
  for (const q of ["What is the cost of living in Germany?", "Wahan Restaurant in Delhi", "Tell me about the Yahan app", "kharcha",
    "I want to die, kharcha is too much", "I live in Waha Sasta Nagar"]) {
    assert.equal(detectLanguageOffline(q).lang, "en", q);
  }
});
