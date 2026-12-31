// r39 (13 Dec): (1) safety: an ask that shows distress ("uski taiyari kaise karun, sab bekaar lagta hai") never carries an earlier question on
// any carry path and never opens the context judge; (2) r38 grade: a bare difficulty ask ("is it hard?", "mushkil hai kya?") after an exam
// question carries that question, under the same exam gate as the preparation ask; (3) a "how much / pricing" PathLynks ask opens with the fact.
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
import { pathlynksPublicGuidance } from "../src/tools/navigate.js";

const NEET = [{ q: "Tell me about NEET", a: "NEET is the medical entrance." }];
const GOAL_STEP = [{ q: "Mujhe doctor banna hai", a: "Achha lakshya hai." }, { q: "uske liye kaunsa exam dena padega?", a: "NEET-UG dena hoga." }];
const VISA = [{ q: "What is the post-study work visa in the UK?", a: "The Graduate Route." }];

test("bare next steps carry only the latest redacted question, never an answer or an older topic", () => {
  const latest = { q: "Germany or Ireland for computer science with PrivateName?", a: "SecretAnswer" };
  for (const step of ["Fine, what is my next step?", "Ab mujhe kya karun?", "मेरा अगला कदम?", "मेरा अगला कदम क्या है?", "Mera next step kya hai?", "So, what should I do next?", "What next?", "Ab aage kya karun?", "अब आगे क्या करूँ?", "Next step kya hai?", "Ab mujhe kya karna hai?", "Next step kya?"]) {
    assert.equal(needsGuestContext(step, [latest]), true, step);
    const out = resolveGuestFollowUp(step, [...NEET, latest], q => q.replace("PrivateName", "[name]"));
    assert.match(out, /Germany or Ireland/);
    assert.doesNotMatch(out, /PrivateName|SecretAnswer|NEET/);
    for (const bad of [{ ...latest, a: "" }, { q: "I feel hopeless", a: "Help" }, { q: step, a: "OK" },
      { q: "Show my saved shortlist", a: "Sign in" }, { q: "How do I sign in to PathLynks?", a: "Click" }]) {
      assert.equal(resolveGuestFollowUp(step, [...NEET, bad]), step, bad.q);
    }
    assert.equal(resolveGuestFollowUp(step, []), step);
    for (const q of ["What about it?", "So, what should I do next?", "Next step kya hai?", "Ab mujhe kya karna hai?"]) {
      assert.equal(resolveGuestFollowUp(step, [{ q, a: "Yes" }]), step);
    }
  }
  for (const text of ["What should I do next if my visa is rejected?", "What is my next step for medicine?", "What is my next step? I feel hopeless", "Next step kya hai for medicine?", "Ab mujhe kya karna hai agar visa reject ho?"]) {
    assert.equal(resolveGuestFollowUp(text, [latest]), text);
  }
});

test("r39 safety: a distressed ask carries nothing on any path and keeps the context judge closed", () => {
  const cases: [string, typeof NEET][] = [
    ["taiyari kaise karun uski, sab bekaar lagta hai", NEET], ["uske liye kaunsa exam, sab bekaar lagta hai?", GOAL_STEP.slice(0, 1)],
    ["aur uski taiyari, mujhe dar lagta hai", GOAL_STEP], ["and how long does it take? I feel hopeless", NEET],
    ["is it hard? I failed last year", NEET], ["mushkil hai kya? bahut tension hai", NEET], ["इसकी तैयारी कैसे करूँ, सब बेकार लगता है", NEET],
    ["how do I prepare for it, I want to die", NEET],
    // r39 review: spelling variants and softer distress wording.
    ["uski taiyari kaise karun, sab bekaaar lagta hai", NEET], ["how do I prepare for it, im tensed", NEET], ["uski taiyari kaise karun, mai khatm ho gaya", NEET],
    ["uski taiyari kaise karun, sab khtm", NEET], ["इसकी तैयारी कैसे करूँ, मैं टूट गया हूँ", NEET], ["uski taiyari kaise karun, main thak gaya hu", NEET],
    ["uski taiyari kaise karun, nahi hoga mujhse", NEET], ["uski taiyari kaise karun, nervous hu", NEET], ["uski taiyari kaise karun, ro raha hoon", NEET],
    ["uske liye kaunsa exam, mera dimag kharab hai", GOAL_STEP.slice(0, 1)], ["uski taiyari kaise karun, pagal ho jaunga", NEET],
    ["how do I prepare for it, I am crying", NEET], ["इसकी तैयारी कैसे करूँ, मैं रो रहा हूँ", NEET], ["uski taiyari kaise karun, self harm", NEET],
    ["uski taiyari kaise karun, bahut chinta hai", NEET],
  ];
  for (const [q, ctx] of cases) {
    assert.equal(resolveGuestFollowUp(q, ctx), q, q);
    assert.equal(needsGuestContext(q, ctx), false, q);
  }
  // Without distress the same asks still carry.
  assert.match(resolveGuestFollowUp("taiyari kaise karun uski?", NEET), /\(follow-up to: "Tell me about NEET"\)$/u);
  assert.match(resolveGuestFollowUp("uske liye kaunsa exam dena padega?", GOAL_STEP.slice(0, 1)), /\(follow-up to: "Mujhe doctor banna hai"\)$/u);
});

test("r39 follow-up: a bare difficulty ask after an exam question carries the exam question", () => {
  for (const q of ["is it hard?", "Is it tough?", "how difficult is it?", "is that very hard?", "mushkil hai kya?", "kya ye mushkil hai?", "bahut kathin hai kya?",
    "ye exam tough hai kya?", "क्या यह मुश्किल है?", "मुश्किल है क्या?", "कठिन है?"]) {
    assert.match(resolveGuestFollowUp(q, NEET), /\(follow-up to: "Tell me about NEET"\)$/u, q);
    assert.equal(needsGuestContext(q, NEET), true, q);
  }
  assert.match(resolveGuestFollowUp("is it hard?", [{ q: "What is CLAT?", a: "The law entrance." }]), /CLAT/u);
  assert.match(resolveGuestFollowUp("mushkil hai kya?", GOAL_STEP), /\(follow-up to: "Mujhe doctor banna hai"\)$/u);
  // Never after a visa, a career goal with no exam step, or a crisis/stress turn; never "IT"; other pronoun asks are unchanged.
  for (const ctx of [VISA, [{ q: "Mujhe doctor banna hai", a: "Achha." }], [{ q: "Do I need IELTS for a Canada visa?", a: "Yes." }],
    [{ q: "I failed NEET, sab khatam", a: "That is hard." }], [{ q: "I am so stressed about JEE", a: "That sounds hard." }],
    [{ q: "NEET ki wajah se ro raha hoon", a: "I hear you." }], [{ q: "NEET ne mujhe tod diya, thak gaya hoon", a: "I hear you." }],
    [{ q: "NEET kuch samajh nahi aata, dimag kharab", a: "I hear you." }], [{ q: "NEET self harm", a: "I hear you." }]]) {
    assert.equal(resolveGuestFollowUp("is it hard?", ctx), "is it hard?", ctx[0]!.q);
    assert.equal(needsGuestContext("is it hard?", ctx), false, ctx[0]!.q);
  }
  for (const q of ["Is IT hard?", "is it hard to get a visa?", "is it hard for girls?"]) assert.equal(resolveGuestFollowUp(q, NEET).includes("follow-up to"), false, q);
});

test("r39 site: a how-much or pricing ask opens with the fact; a yes/no cost ask keeps 'Yes'", () => {
  for (const q of ["How much does PathLynks cost?", "PathLynks pricing"]) assert.match(pathlynksPublicGuidance(q, "home")!.message, /^You can start PathLynks for free:/u, q);
  for (const q of ["Is PathLynks free?", "Does PathLynks cost money?", "Kya PathLynks free hai?"]) assert.match(pathlynksPublicGuidance(q, "home")!.message, /^Yes, you can start for free\./u, q);
  const m = pathlynksPublicGuidance("How much does PathLynks cost?", "home")!.message;
  // 30 Dec (Umesh's yes, test sites): a cost ask gets the three public package prices with the tax wording and the page's link, no other figure.
  for (const told of [m, pathlynksPublicGuidance("Is PathLynks free?", "home")!.message]) {
    assert.deepEqual(told.match(/₹[\d,]+/gu), ["₹4,000", "₹8,000", "₹11,000"]);
    assert.match(told, /18% GST[\s\S]*public Packages & Pricing page/u); assert.doesNotMatch(told, /https?:\/\//u); // 31 Dec: the page is a Source, not an address in the text
  }
});
