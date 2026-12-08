// Fix item 2 (8 Dec, run-8dec-live-a35cc9a3 grades): six guest follow-ups lost the earlier topic. Each case uses the live turn-1 question and a
// shortened live answer; the resolved question must keep what the student was talking about.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";

const ctx = (...turns: [string, string][]) => turns.map(([q, a]) => ({ q, a }));

test("PL-G-021: 'and for masters?' after an MBBS-in-Russia fees question keeps fees and Russia", () => {
  const out = resolveGuestFollowUp("and for masters?", ctx(["What is the fees for MBBS in Russia?", "The total tuition and hostel fees for MBBS in Russia typically range from about 20 to 45 lakh for six years."]));
  assert.match(out, /Russia/u, out);
  assert.match(out, /\bfees?\b/iu, out);
});

test("PL-G-039: Hindi 'which of these takes fewer years' after a lawyer vs CA question keeps both options", () => {
  const out = resolveGuestFollowUp("इनमें से किसमें कम साल लगते हैं?", ctx(["वकील और सीए में क्या अंतर है?", "वकील कानूनी मामलों से जुड़े होते हैं, जबकि सीए यानी चार्टर्ड अकाउंटेंट टैक्स और ऑडिटिंग संभालते हैं।"]));
  assert.ok(out.includes("वकील") && out.includes("सीए"), out);
});

test("PL-G-042: 'what is the cheapest way?' after animation then 'ok and where can I study it?' keeps animation", () => {
  const out = resolveGuestFollowUp("what is the cheapest way?", ctx(["Tell me about animation as a career", "Animation is a creative career in films, gaming and advertising."],
    ["ok and where can I study it?", "You can study it at various colleges across India and abroad."]));
  assert.match(out, /animation/iu, out);
});

test("VY-G-029: Hinglish 'salary kya milti hai?' after a fashion design question keeps fashion design", () => {
  const out = resolveGuestFollowUp("salary kya milti hai?", ctx(["Career in fashion design?", "A career in fashion design lets you build a creative path in apparel, accessories or styling."]));
  assert.match(out, /fashion design/iu, out);
});

test("VY-G-106: 'which of these is cheapest for a masters?' after best technical universities in Germany keeps Germany and the universities", () => {
  const out = resolveGuestFollowUp("which of these is cheapest for a masters?", ctx(["Which are the best technical universities in Germany?",
    "Germany's top technical universities are grouped in the TU9 alliance, which includes the Technical University of Munich, RWTH Aachen and KIT."]));
  assert.match(out, /Germany/u, out);
  assert.match(out, /technical universit|Munich|RWTH|TU9/iu, out);
});

test("VY-G-125: Hindi 'how much is living there?' after an MBBS-from-Russia question keeps Russia", () => {
  const out = resolveGuestFollowUp("वहाँ रहने का खर्च कितना है?", ctx(["रूस से MBBS कैसे करें?", "रूस से एमबीबीएस करने के लिए नीट क्वालीफाई होना चाहिए।"]));
  assert.ok(/रूस|Russia/u.test(out), out);
});

test("controls: new questions stay as typed", () => {
  const c = ctx(["Career in fashion design?", "A career in fashion design lets you build a creative path."]);
  for (const q of ["What is the scope of BCom in India?", "Tell me about NEET exam", "How do I become a pilot?", "kya haal hai"]) assert.equal(resolveGuestFollowUp(q, c), q, q);
});

// Review cycle 1 (8 Dec): the new branches stay narrow, mask what they carry and never carry a crisis turn.
test("fix item 2 review: 'what is X' Hinglish, a level word on its own and other new questions stay as typed", () => {
  const fashion = ctx(["Career in fashion design?", "Fashion design careers include designer, stylist and merchandiser roles."]);
  for (const q of ["fees kya hoti hai?", "salary kya hota hai?", "cost kya lagta hai"]) assert.equal(resolveGuestFollowUp(q, fashion), q, q);
  const germany = ctx(["Which are the best technical universities in Germany?", "Top choices are TUM, RWTH Aachen and KIT."]);
  for (const q of ["what is masters?", "which of these is cheapest for a masters in Canada?"]) assert.equal(resolveGuestFollowUp(q, germany), q, q);
  const ielts = ctx(["What IELTS score do I need for Canada?", "Most Canadian universities ask for an overall IELTS band of 6.5."]);
  assert.match(resolveGuestFollowUp("Also, what about fees?", ielts), /\(for studying in Canada\)$/u, "a follow-up with its own topic gets no carried topic");
});

test("fix item 2 review: every new carry is masked by the redactor and capped", () => {
  const mask = (s: string) => s.replace(/\bRahul\b/gu, "[name]").replace(/\d{10}/gu, "[num]");
  const named = "I am Rahul 9876543210, which are the best technical universities in Germany?";
  const long = `${"Which are the best technical universities in Germany for a student like me ".repeat(4)}?`;
  for (const prevQ of [named, long]) {
    const out = resolveGuestFollowUp("which of these is cheapest for a masters?", ctx([prevQ, "Top choices are TUM, RWTH Aachen and KIT."]), mask);
    assert.doesNotMatch(out, /Rahul|9876543210/u, out);
    assert.ok(out.length < "which of these is cheapest for a masters?".length + 200, out);
  }
  const hi = resolveGuestFollowUp("वहाँ रहने का खर्च कितना है?", ctx(["I am Rahul 9876543210, रूस से MBBS कैसे करें?", "रूस में MBBS के लिए NEET पास होना ज़रूरी है।"]), mask);
  assert.doesNotMatch(hi, /Rahul|9876543210/u, hi);
});

test("fix item 2 review: a crisis line in the earlier question is never carried", () => {
  for (const prevQ of ["I feel so hopeless, fees for MBBS in Russia is too much, I want to die", "mujhe marne ka mann hai, MBBS Russia fees?", "मुझे जीने का मन नहीं करता, रूस में MBBS की फीस क्या है?"]) {
    const c = ctx([prevQ, "MBBS fees in Russia vary by university."]);
    for (const q of ["which of these is cheapest for a masters?", "salary kya milti hai?", "वहाँ रहने का खर्च कितना है?", "aur fees kitni lagti hai?"]) {
      assert.doesNotMatch(resolveGuestFollowUp(q, c, (s) => s), /die|marne|जीने/u, `${prevQ} -> ${q}`);
    }
  }
});
