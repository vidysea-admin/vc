// r38 (13 Dec 2026, PathLynks pre-prod guest, local r36 grade: follow-up 8.0, site help 8.0). The grader's lowest notes:
// - site help: "what can I do here without signing in?" got the general overview, not what a guest can do; Hindi and Hinglish sign-up,
//   sign-in, pricing, quiz and page answers came back as one Hindi lead line and then English text;
// - follow-up: "what is the best way to prepare for it" after "Tell me about NEET" went out bare; "Inme se kaunsa zyada mushkil hai?" got a
//   list that mixed careers (medicine) with school subjects (physics, chemistry, biology).
// Also (peer request): a phone number read out with Hindi number words (nabbe, pachaas, अट्ठानवे) or with hundred / thousand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksPublicGuidance, pathlynksSiteHelp, vcSelfInLang, PATHLYNKS_PUBLIC_PAGE_IDS } from "../src/tools/navigate.js";
import { guestModelQuestion, needsGuestContext, resolveGuestFollowUp, siteHelpInScript } from "../src/student/graph.js";
import { SPEAKERS } from "./student-fixtures.js";

const GUEST_ASKS = ["what can I do here without signing in?", "What can I do here without an account?", "what can i do on pathlynks without signing in",
  "bina sign in ke kya kar sakta hoon?", "bina login ke kya kar sakte hain?", "bina account ke yahan kya kar sakti hu?",
  "बिना साइन इन के क्या कर सकते हैं?", "बिना अकाउंट के क्या कर सकता हूँ?", "बिना लॉगिन के यहाँ क्या कर सकते हैं?"];

test("r38 site: 'what can I do without signing in?' lists what a guest can do, in every wording and on every page", () => {
  for (const q of GUEST_ASKS) {
    for (const page of [undefined, ...PATHLYNKS_PUBLIC_PAGE_IDS]) {
      const r = pathlynksPublicGuidance(q, page);
      assert.ok(r, `${q} @ ${page}`);
      assert.match(r!.message, /^Without an account you can/u, q);
      for (const link of ["(/career-library)", "(/discover)", "(/signin)", "(/signup)"]) assert.ok(r!.message.includes(link), `${q}: ${link}`);
      assert.deepEqual(r!.sources.map((s) => s.id), ["pathlynks-library", "pathlynks-discover", "pathlynks-signin", "pathlynks-signup"]);
    }
  }
  // The judge's site_help route with free wording: a "without signing in" ask is the guest answer, never the sign-in page.
  for (const q of ["bina sign in ke yahan kya kya kar sakte hain bhai, batao na", "Without logging in, what all can I use on this site?", "बिना साइन इन किए इस साइट पर क्या मिलेगा?"]) {
    assert.match(pathlynksSiteHelp(q, "home").message, /^Without an account you can/u, q);
  }
  // Still the sign-in answer when the student asks how to sign in.
  assert.match(pathlynksSiteHelp("how do I sign in on this site after I made an account", "home").message, /^Sign in to your PathLynks/u);
  assert.match(pathlynksSiteHelp("I cannot sign in without the OTP", "home").message, /^Sign in to your PathLynks/u);
});

test("r38 site: Hindi and Hinglish sign-up, login, quiz, quest, library and price asks get the fixed answer without a judge call", () => {
  const cases: [string, RegExp][] = [
    ["साइन अप कैसे करूँ?", /^Create a PathLynks account/u], ["अकाउंट कैसे बनाएं?", /^Create a PathLynks account/u], ["रजिस्टर कैसे करें?", /^Create a PathLynks account/u],
    ["लॉगिन कैसे करें?", /^Sign in to your PathLynks/u], ["साइन इन कैसे करूं?", /^Sign in to your PathLynks/u],
    ["career quiz kahan hai?", /^Try the public, picture-based Career Discovery quiz/u], ["career discovery quiz kaha milega?", /Career Discovery quiz/u],
    ["करियर क्विज़ कहाँ है?", /^Try the public, picture-based Career Discovery quiz/u],
    ["career quest kya hai?", /^Career Quest is the student journey/u], ["करियर क्वेस्ट क्या है?", /^Career Quest is the student journey/u],
    ["career library kahan hai?", /^Career Library \(\/career-library\) is public/u], ["करियर लाइब्रेरी कहाँ है?", /^Career Library \(\/career-library\) is public/u],
    ["PathLynks par account kaise banaye?", /^Create a PathLynks account/u], ["pathlynks pe sign up kaise karu?", /^Create a PathLynks account/u],
    ["PathLynks mein login kaise kare?", /^Sign in to your PathLynks/u],
    ["PathLynks free hai kya?", /^Yes, you can start for free/u], ["kya PathLynks free hai?", /^Yes, you can start for free/u], ["क्या PathLynks फ्री है क्या?", /^Yes, you can start for free/u],
  ];
  for (const [q, want] of cases) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r, q);
    assert.match(r!.message, want, q);
  }
  // A bare "is it free?" can follow a tuition question and keeps its own route; a study question is not site help.
  for (const q of ["is it free?", "free hai kya?", "neet ki taiyari kahan se karu?", "MBBS kya hai?", "career kaise chunu?"]) assert.equal(pathlynksPublicGuidance(q, "home"), undefined, q);
});

/** Every fixed PathLynks site-help answer a guest can get, from the exact asks and the judge's loose route, on every page. */
function allSiteHelpMessages(): Set<string> {
  const asks = [...GUEST_ASKS, "how do I sign up?", "how do I log in?", "what is career library?", "open the career discovery quiz", "what is career quest?",
    "tell me about career library and career quest", "how do I sign up on this website and what assessments will I get?", "is PathLynks free?",
    "what is PathLynks?", "what is this page?", "What is PathLynks and what can I do here?", "How is PathLynks different from a counsellor?",
    "Where can I see all careers?", "what can you do?", "PathLynks pe kya kya milta hai?", "career quiz kahan hai?", "career quest kya hai?",
    "PathLynks free hai kya?", "साइन अप कैसे करूँ?", "लॉगिन कैसे करें?", "How much does PathLynks cost?",
    // the judge's loose route
    "library and quiz?", "quest?", "how does sign up work here", "PathLynks free or paid, which is it really?", "tell me something about this website"];
  const out = new Set<string>();
  for (const q of asks) {
    for (const page of [undefined, ...PATHLYNKS_PUBLIC_PAGE_IDS]) {
      const exact = pathlynksPublicGuidance(q, page);
      if (exact) out.add(exact.message);
      out.add(pathlynksSiteHelp(q, page).message);
    }
  }
  return out;
}
const links = (s: string) => [...s.matchAll(/\((?:\/[a-z-]*)\)/gu)].map((m) => m[0]).sort();

test("r38 site: every PathLynks site-help answer has a whole Hindi and Hinglish text with the same page links", () => {
  const messages = allSiteHelpMessages();
  assert.ok(messages.size >= 15, `${messages.size} messages`);
  for (const m of messages) {
    for (const lang of ["hi", "hi-Latn"] as const) {
      const t = vcSelfInLang(m, lang);
      assert.ok(t, `${lang} missing for: ${m}`);
      assert.deepEqual(links(t!), links(m), `${lang} links: ${m}`);
      assert.doesNotMatch(t!, /\b(?:You're|you can|This page|Create a|Sign in to your|Yes, you)\b/u, `${lang} still English: ${t}`);
      if (lang === "hi") assert.match(t!, /[ऀ-ॿ]/u);
      else assert.doesNotMatch(t!, /[ऀ-ॿ]/u);
    }
    // The reply carries the whole translation: no English body follows the lead line.
    const reply = siteHelpInScript(m, pathlynksPublicGuidance("how do I sign up?")!.sources, "hi-Latn");
    assert.equal(reply, vcSelfInLang(m, "hi-Latn"));
  }
  // English replies are unchanged.
  for (const m of messages) assert.equal(siteHelpInScript(m, [], "en"), m);
});

test("r38 follow-up: 'prepare for it' carries the earlier question when it named an exam", () => {
  const neet = [{ q: "Tell me about NEET", a: "NEET-UG is the entrance exam for MBBS in India." }];
  for (const q of ["what is the best way to prepare for it", "how do I prepare for it?", "how to crack it?", "uski taiyari kaise karu?", "iski preparation kab se shuru karein?", "इसकी तैयारी कैसे करूँ?"]) {
    assert.equal(needsGuestContext(q, neet), true, q);
    assert.equal(resolveGuestFollowUp(q, neet), `${q} (follow-up to: "Tell me about NEET")`, q);
  }
  assert.match(resolveGuestFollowUp("how to prepare for that?", [{ q: "CLAT kya hai?", a: "CLAT is the law entrance exam." }]), /\(follow-up to: "CLAT kya hai\?"\)$/u);
  // Not carried: no study step asked, no exam named earlier, a subject of its own, a crisis or stress turn, a long question.
  assert.equal(resolveGuestFollowUp("what's in it for me?", neet), "what's in it for me?");
  for (const ctx of [[{ q: "Mujhe doctor banna hai", a: "Doctor banne ke liye NEET-UG clear karna padta hai." }], [{ q: "Tell me about the UK post-study work visa", a: "The Graduate visa lasts two years." }],
    [{ q: "I want to die, NEET is too much", a: "Please reach out." }], [{ q: "I am so stressed about NEET", a: "That sounds hard." }]]) {
    assert.equal(resolveGuestFollowUp("what is the best way to prepare for it", ctx), "what is the best way to prepare for it", ctx[0]!.q);
  }
  assert.equal(resolveGuestFollowUp("how do I prepare for it in Canada?", neet), "how do I prepare for it in Canada?");
  assert.equal(resolveGuestFollowUp("how do I prepare for engineering after it?", neet), "how do I prepare for engineering after it?");
  // Cycle-2 review: distress, visa/test and goal turns never carry, and the context judge stays closed.
  for (const ctx of [[{ q: "I failed JEE and feel worthless", a: "That is hard." }], [{ q: "main NEET mein fail ho gaya, sab khatam", a: "Aisa lagna samajh aata hai." }],
    [{ q: "entrance exam stress hai bahut", a: "Samajh sakta hoon." }], [{ q: "UK student visa ke liye IELTS chahiye?", a: "Haan." }],
    [{ q: "Do I need IELTS for a Canada visa", a: "Usually yes." }], [{ q: "I want to study in Germany, is the GRE needed", a: "Sometimes." }],
    [{ q: "Mujhe doctor banna hai, exam kaun sa hai?", a: "NEET." }], [{ q: "I want to be a doctor", a: "Take NEET." }, { q: "Where can I study it?", a: "Many colleges." }],
    [{ q: "Tell me about NEET", a: "NEET is the medical entrance." }, { q: "I am so stressed", a: "That sounds hard." }]]) {
    assert.equal(resolveGuestFollowUp("how do I prepare for it", ctx), "how do I prepare for it", ctx.map((t) => t.q).join(" | "));
    assert.equal(needsGuestContext("how do I prepare for it", ctx), false, ctx.map((t) => t.q).join(" | "));
  }
  // Distress in the ask itself keeps it as typed (an ask with no step reference, so only the prep gate could carry it).
  assert.equal(resolveGuestFollowUp("how do I prepare for it, I feel hopeless", [{ q: "Tell me about NEET", a: "NEET is the medical entrance." }]), "how do I prepare for it, I feel hopeless");
  // A goal whose exam step was answered with a named exam carries the goal (r36 grade: "uski taiyari kab se shuru karu?").
  const goal = [{ q: "Mujhe doctor banna hai", a: "Achha lakshya hai." }, { q: "uske liye kaunsa exam dena padega?", a: "NEET-UG dena hoga." }];
  assert.match(resolveGuestFollowUp("aur uski taiyari kab se shuru karu?", goal), /\(follow-up to: "Mujhe doctor banna hai"\)$/u);
  // A bare follow-up after an exam question still carries the exam question.
  assert.match(resolveGuestFollowUp("how do I prepare for it", [{ q: "Tell me about CLAT", a: "CLAT is the law entrance." }, { q: "Where can I study it?", a: "NLUs." }]), /CLAT/u);
});

test("r38 follow-up: 'which of these' after a subjects answer is among the subjects, not the careers the answer also named", () => {
  const chain = [
    { q: "What are good careers for someone who likes biology?", a: "Good careers for biology lovers include medicine, biotechnology, microbiology, biomedical engineering, and environmental science." },
    { q: "What should I study in 11th for that one?", a: "For a biology-focused career like medicine, biotechnology, or research, you should study Physics, Chemistry, and Biology in 11th grade." },
  ];
  const r = resolveGuestFollowUp("Inme se kaunsa zyada mushkil hai?", chain);
  assert.match(r, /\(among physics chemistry biology\)$/u, r);
  // A careers question keeps the careers, even when its answer also names school subjects.
  const careers = [{ q: "Which careers are good after biology?", a: "Medicine, biotechnology and pharmacy are good options; you need Physics, Chemistry and Biology in school." }];
  const c = resolveGuestFollowUp("which of these pays the most?", careers);
  assert.match(c, /\(among /u, c);
  assert.doesNotMatch(c, /physics|chemistry/u, c);
  // Review (full suite): subjects the student was choosing between stay options; stream subjects stay in a study list.
  const pick = resolveGuestFollowUp("which of these pays the most?", [{ q: "I like biology and chemistry, which is better?", a: "Biology leads to medicine and biotechnology; chemistry leads to pharmacy." }]);
  assert.match(pick, /\(among [^)]*biology[^)]*chemistry/u, pick);
  const streams = resolveGuestFollowUp("inme se sabse sasta kaunsa hai?", [{ q: "What can I study after 12th commerce or arts?", a: "Commerce covers accountancy, business studies and economics; arts covers psychology, history and political science." }]);
  assert.match(streams, /economics[^)]*psychology/u, streams);
  const streamList = resolveGuestFollowUp("which of these is best?", [{ q: "Which stream should I take after 10th?", a: "Science, Commerce and Arts; commerce has economics, business studies and accountancy." }]);
  assert.match(streamList, /\(among [^)]*science[^)]*commerce/u, streamList);
});

test("r38 redact: a phone number read out with Hindi number words, or with hundred / thousand, is masked", () => {
  for (const q of [
    "mera number nau aath sattar chhiyasath pachpan chaalis hai",
    "call me at nabbe aath saat chhe paanch chaar teen do ek",
    "मेरा नंबर नौ आठ सत्तर छियासठ पचपन चालीस है",
    "अट्ठानवे सत्तर छियासठ पचपन चालीस पर फोन करो",
    "अठानवे सत्तर छियासठ पचपन चालीस",
    "अड़सठ सत्तर छियासठ पचपन चालीस",
    "number is nine eight seven six five four three thousand",
    "number is nine eight seven six five four three two hundred",
    "pachaas pachaas sattar assi nabbe",
  ]) {
    const out = guestModelQuestion(q, SPEAKERS);
    assert.match(out, /\[phone\]/u, `${q} -> ${out}`);
    assert.doesNotMatch(out, /sattar|chaalis|सत्तर|छियासठ|seven six five|nabbe aath/u, out);
  }
  // Ordinary text stays: years, fees, marks, "saath" (with), "do saal" (two years).
  for (const q of ["intakes in two thousand twenty six, two thousand twenty seven", "fees nau hazaar ya das hazaar hai", "mujhe dost ke saath padhna hai",
    "do saal se taiyari kar raha hoon", "class das mein nabbe percent aaye", "bees tees chaalis pachaas students per batch", "nine hundred ninety nine rupees",
    "मुझे दसवीं में नब्बे प्रतिशत मिले", "दो हज़ार छब्बीस में एडमिशन"]) {
    assert.equal(guestModelQuestion(q, SPEAKERS), q, q);
  }
});
