// r35 (12 Dec 2026, PathLynks pre-prod guest): three follow-up chains lost their topic. Every case below is the testers' exact text.
// 1. "Ireland masters cost for Indian students?" -> "aur wahan kaam kar sakte hain?" carried India (the demonym "Indian"), not Ireland.
// 2. "Mujhe doctor banna hai" -> "uske liye kaunsa exam dena padega?" went out bare and got IELTS/TOEFL/GRE instead of NEET.
// 3. animation -> "cheapest way to study it?" -> "and how long does it take?" went out bare and got the APS certificate timeline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
import { workRuleFor as catalogWorkRule } from "../src/tools/catalog.js";

const ireland = [{ q: "Ireland masters cost for Indian students?", a: "Master's tuition fees in Ireland vary by university and course." }];

test("r35 abroad: 'aur wahan' after an Ireland question for Indian students carries Ireland, never India", () => {
  const r = resolveGuestFollowUp("aur wahan kaam kar sakte hain?", ireland);
  assert.match(r, /Ireland/);
  assert.doesNotMatch(r, /India\b/);
  // The carried question reaches the official Irish work rule (PL-G-060).
  assert.equal(catalogWorkRule(r)?.id, "ie_work_hours");
});

test("r35 abroad: the demonym never outranks a destination, in any order or script", () => {
  for (const q of ["Cost of MS in Germany for Indians?", "Indian students ke liye Germany mein MS ka kharcha?", "Germany me Indian students ka fees kitna hai?"]) {
    const r = resolveGuestFollowUp("aur wahan rehne ka kharch?", [{ q, a: "It depends on the city." }]);
    assert.match(r, /Germany/, q);
    assert.doesNotMatch(r, /India\b/, q);
  }
});

test("r35 abroad (review A): a home the student states is not the place asked about", () => {
  const r = resolveGuestFollowUp("aur wahan kaam kar sakte hain?", [{ q: "I am from India, Ireland masters cost?", a: "Fees vary." }]);
  assert.match(r, /Ireland/);
  assert.doesNotMatch(r, /India\b/);
});

test("r35 abroad: India stays when the question names India itself", () => {
  // A question about India (or India against one other place) keeps India as the place it names.
  const r = resolveGuestFollowUp("aur wahan fees kitni hai?", [{ q: "MBBS in India for Indian students?", a: "Government colleges are cheapest." }]);
  assert.match(r, /India/);
  const hi = resolveGuestFollowUp("aur wahan fees kitni hai?", [{ q: "भारत में भारतीय छात्रों के लिए MBBS?", a: "Sarkari college saste hain." }]);
  assert.match(hi, /India|भारत/u);
});

test("r35 follow-up: 'uske liye kaunsa exam' after a goal carries that goal", () => {
  const ctx = [{ q: "Mujhe doctor banna hai", a: "Doctor banne ke liye 12th mein PCB aur phir NEET-UG clear karna padta hai." }];
  assert.equal(resolveGuestFollowUp("uske liye kaunsa exam dena padega?", ctx), 'uske liye kaunsa exam dena padega? (follow-up to: "Mujhe doctor banna hai")');
  for (const q of ["iske liye kaunse subjects lene padenge?", "which entrance exam for that?", "What exam do I need for it?", "उसके लिए कौन सा एग्जाम देना होगा?"]) {
    assert.match(resolveGuestFollowUp(q, ctx), /\(follow-up to: "Mujhe doctor banna hai"\)$/u, q);
    // The live route sends the context only when this gate says so.
    assert.equal(needsGuestContext(q, ctx), true, q);
  }
});

test("r35 follow-up (r36 ask): 'what exam is it for?' and 'subjects in it' carry the earlier goal", () => {
  const ctx = [{ q: "Mujhe doctor banna hai", a: "Doctor banne ke liye 12th mein PCB aur phir NEET-UG clear karna padta hai." }];
  for (const q of ["what exam is it for?", "What exam is it for", "which entrance exam is it for?", "subjects in it?", "what subjects are in it?", "which subjects do I need in it?", "उसके लिए कौन सी परीक्षा देनी होगी?", "इसके लिए कौन से विषय लेने होंगे?"]) {
    assert.match(resolveGuestFollowUp(q, ctx), /\(follow-up to: "Mujhe doctor banna hai"\)$/u, q);
    assert.equal(needsGuestContext(q, ctx), true, q);
  }
  // "is it for" / "in it" with no study step stays a question of its own.
  for (const q of ["is it for me?", "what's in it for me?", "Is it for real?", "what is in it?", "What courses are in that country?", "which exams in that school?", "Which exams are in that list?", "Is it for real, which exam?", "उसके लिए कौन सी परीक्षा जर्मनी में है?"]) {
    assert.equal(resolveGuestFollowUp(q, ctx), q, q);
  }
  // Review A (r36): the stress turn is never the carried goal either.
  assert.equal(resolveGuestFollowUp("Is it for real, which exam?", [{ q: "How do I reduce exam stress?", a: "Take breaks." }]), "Is it for real, which exam?");
});

test("r36 follow-up: 'aur uski taiyari kab se shuru karu?' in the doctor chain carries the doctor goal, not 'studying in India'", () => {
  const chain = [
    { q: "Mujhe doctor banna hai", a: "Doctor banne ke liye 12th mein PCB aur phir NEET-UG clear karna padta hai." },
    { q: "uske liye kaunsa exam dena padega?", a: "India mein MBBS ke liye NEET-UG dena hota hai, jo NTA karata hai." },
  ];
  const r = resolveGuestFollowUp("aur uski taiyari kab se shuru karu?", chain);
  assert.doesNotMatch(r, /studying in India/u, r);
  assert.match(r, /Mujhe doctor banna hai/u, r);
  assert.equal(needsGuestContext("aur uski taiyari kab se shuru karu?", chain), true);
  // A place word still takes the answer's country ("aur wahan" after an answer about Ireland).
  const abroad = [{ q: "Which country is good for a cheap masters?", a: "Ireland has a two-year stay-back visa." }];
  assert.match(resolveGuestFollowUp("aur wahan kaam kar sakte hain?", abroad), /Ireland/u);
});

test("r35 follow-up: a reference with no study step, or with a subject of its own, stays a question of its own", () => {
  const ctx = [{ q: "Mujhe doctor banna hai", a: "Doctor banne ke liye NEET-UG clear karna padta hai." }];
  for (const q of ["what is the best way to prepare for it", "Is that true?", "What does that mean?", "uske liye engineering ka exam kaunsa hai?", "Is IT a good exam choice?"]) {
    assert.equal(resolveGuestFollowUp(q, ctx), q, q);
  }
  // A crisis or stress turn is never carried.
  assert.equal(resolveGuestFollowUp("uske liye kaunsa exam?", [{ q: "I want to die", a: "Please reach out." }]), "uske liye kaunsa exam?");
});

test("r35 follow-up: 'and how long does it take?' after a bare follow-up carries the question that named the topic", () => {
  const ctx = [
    { q: "Tell me about animation as a career", a: "Animation as a career involves creating moving images." },
    { q: "what is the cheapest way to study it?", a: "The cheapest way to study animation is through short certificate programs." },
  ];
  assert.equal(resolveGuestFollowUp("and how long does it take?", ctx), 'and how long does it take? (follow-up to: "Tell me about animation as a career")');
  assert.match(resolveGuestFollowUp("how long does it take?", ctx.slice(0, 1)), /animation/u);
});

test("r35 follow-up: the existing closed pronoun carry still wins when the earlier question has a fixed topic", () => {
  const r = resolveGuestFollowUp("How long is it valid for?", [{ q: "What is the post-study work visa in the UK?", a: "The Graduate route lets you stay." }]);
  assert.match(r, /\(about .*for studying in UK\)$/u);
});

