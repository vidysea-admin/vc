// P0-f (19 Dec walk): a short fixed-topic question right after a one-country turn keeps that country and level, signed-in and guest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp, resolveSignedInFollowUp } from "../src/student/graph.js";

type Msg = { role: "user" | "assistant"; text: string };
const GERMANY_Q = "How do I apply for a masters in Germany?";
const GERMANY_A = "You apply through the university portal or uni-assist with your degree and language proof.";
const signed = (q: string, prior: Msg[]) => resolveSignedInFollowUp(q, prior);
const guest = (q: string, prior: Array<{ q: string; a: string }>) => resolveGuestFollowUp(q, prior);
const SIGNED_DE: Msg[] = [{ role: "user", text: GERMANY_Q }, { role: "assistant", text: GERMANY_A }];
const GUEST_DE = [{ q: GERMANY_Q, a: GERMANY_A }];

test("topic follow-up carries the country (and level) after a one-country turn", () => {
  for (const q of ["What documents do I need?", "Which documents are required?", "documents kya kya chahiye?", "How much are the fees?", "Is there a deadline?", "What is the eligibility?", "कौन से दस्तावेज़ चाहिए?"]) {
    const s = signed(q, SIGNED_DE);
    assert.ok(s.startsWith(q) && /Germany/u.test(s) && /masters/iu.test(s), `signed ${q} -> ${s}`);
    const g = guest(q, GUEST_DE);
    assert.ok(g.startsWith(q) && /Germany/u.test(g), `guest ${q} -> ${g}`);
  }
});

test("topic follow-up is not carried when it names its own country, asks own data, or stands alone", () => {
  for (const q of ["documents for Canada?", "show my documents", "my documents status", "What is the best career for me?"]) {
    assert.equal(signed(q, SIGNED_DE), q, `signed ${q}`);
    assert.equal(guest(q, GUEST_DE), q, `guest ${q}`);
  }
});

test("topic follow-up is not carried after two countries or a stress turn", () => {
  const two = "Should I study a masters in Germany or Canada?";
  assert.equal(signed("What documents do I need?", [{ role: "user", text: two }, { role: "assistant", text: GERMANY_A }]), "What documents do I need?");
  assert.equal(guest("What documents do I need?", [{ q: two, a: GERMANY_A }]), "What documents do I need?");
  const stress = "I am so stressed and anxious about a masters in Germany";
  assert.equal(signed("What documents do I need?", [{ role: "user", text: stress }, { role: "assistant", text: "It is okay." }]), "What documents do I need?");
  assert.equal(guest("What documents do I need?", [{ q: stress, a: "It is okay." }]), "What documents do I need?");
});

test("a crisis turn typed now carries nothing", () => {
  const t = "I want to end my life, what documents do I need?";
  assert.equal(guest(t, GUEST_DE), t);
  assert.equal(signed(t, SIGNED_DE), t);
});

test("T-15: a score follow-up after an exam + country turn carries the exam and country", () => {
  const q0 = "How much IELTS do I need for a masters in Canada?";
  const a0 = "Most Canadian universities ask for an overall band of about 6.5.";
  for (const q of ["What score is enough?", "kitna score chahiye?", "Minimum band?"]) {
    const s = signed(q, [{ role: "user", text: q0 }, { role: "assistant", text: a0 }]);
    assert.ok(s.startsWith(q) && /Canada/u.test(s) && /ielts/iu.test(s), `signed ${q} -> ${s}`);
    const g = guest(q, [{ q: q0, a: a0 }]);
    assert.ok(g.startsWith(q) && /Canada/u.test(g) && /ielts/iu.test(g), `guest ${q} -> ${g}`);
  }
  for (const q of ["what is my score?", "mera score kitna hai?"]) {
    assert.equal(signed(q, [{ role: "user", text: q0 }, { role: "assistant", text: a0 }]), q);
    assert.equal(guest(q, [{ q: q0, a: a0 }]), q);
  }
  // A score ask with no exam in the earlier turn is a question of its own.
  assert.equal(signed("What score is enough?", SIGNED_DE), "What score is enough?");
});

test("review 1: nothing but allow-listed words and one country crosses (guest and signed-in)", () => {
  const dirty = [
    "My name is Rahul Sharma, phone 9876543210, how do I apply for a masters in Germany?",
    "I am from Kathmandu and my mother is sick, how do I apply for a masters in Germany?",
    "my diabetes is bad, how do I apply for a masters in Germany?",
    "How much IELTS do I need for masters in Canada, my email is a@b.com?",
  ];
  for (const q0 of dirty) {
    const s = signed("What documents do I need?", [{ role: "user", text: q0 }, { role: "assistant", text: GERMANY_A }]);
    const g = guest("What documents do I need?", [{ q: q0, a: GERMANY_A }]);
    for (const out of [s, g]) {
      assert.match(out, /Germany|Canada/u, out);
      assert.doesNotMatch(out, /Rahul|Sharma|9876|Kathmandu|mother|sick|diabet|a@b|b\.com|follow-up to/iu, out);
    }
  }
  const s = signed("What documents do I need?", [{ role: "user", text: dirty[3]! }, { role: "assistant", text: "ok" }]);
  assert.equal((s.match(/ielts/giu) ?? []).length, 1, s);
});

test("review 1: standalone asks with their own object are not carried", () => {
  for (const q of ["How much are the fees at IIT?", "What documents do I need for a passport?", "What are the requirements for an Aadhaar card?",
    "Do I need a visa to visit Paris?", "Is a job guaranteed?", "Which loans are best?"]) {
    assert.equal(signed(q, SIGNED_DE), q, `signed ${q}`);
    assert.equal(guest(q, GUEST_DE), q, `guest ${q}`);
  }
});

test("review 1: with no country in the earlier turn a fees ask stays as typed", () => {
  const q = "How much are the fees?";
  assert.equal(guest(q, [{ q: "Hi, I want to study abroad", a: "Happy to help." }]), q);
  assert.equal(signed(q, [{ role: "user", text: "Hi, I want to study abroad" }, { role: "assistant", text: "Happy to help." }]), q);
});

test("P0-f2: a cost or topic follow-up never carries the earlier question's own words (Hinglish and Devanagari dirty turns)", () => {
  const dirty = [
    "Mera naam Rahul Verma hai, phone 98765 43210, mujhe diabetes hai, meri site https://rahul.example.org/me, Germany me MBA karna hai",
    "मेरा नाम राहुल वर्मा है, फोन 98765 43210, मुझे डायबिटीज़ है, मुझे Germany में MBA करना है",
  ];
  const asks = ["fees kitni lagegi?", "fees kitni hogi?", "kitna kharcha hoga?", "fees kitni?", "ka fees kitna hai?", "फीस कितनी लगेगी?", "उसकी फीस कितनी है?"];
  for (const q0 of dirty) for (const q of asks) {
    const g = guest(q, [{ q: q0, a: "ok" }]);
    assert.match(g, /Germany/u, `${q} -> ${g}`);
    assert.doesNotMatch(g, /Rahul|Verma|राहुल|वर्मा|98765|43210|diabet|डायबिटीज|example\.org|follow-up to|naam|नाम/iu, `${q} -> ${g}`);
  }
});

test("P0-f2: Hinglish and Hindi topic frames carry the country", () => {
  for (const q of ["deadline kab hai?", "visa kitne din me milega?", "वीज़ा कब तक?", "ielts score kitna chahiye?"]) {
    const prior = "How much IELTS do I need for a masters in Germany?";
    const g = guest(q, [{ q: prior, a: "About 6.5." }]);
    const s = signed(q, [{ role: "user", text: prior }, { role: "assistant", text: "About 6.5." }]);
    assert.ok(/Germany/u.test(g) && g.startsWith(q), `guest ${q} -> ${g}`);
    assert.ok(/Germany/u.test(s) && s.startsWith(q), `signed ${q} -> ${s}`);
  }
});

test("B2-a T-15: score ask after an English-test turn carries the country and the exams named earlier in the thread", () => {
  const a1 = "Canada is a popular choice.";
  const q2 = "Which English tests are accepted?";
  const a2 = "Universities there usually accept IELTS or TOEFL.";
  const q = "what score is enough?";
  const threads = [
    [{ q: "I want to study in Canada. Which English tests do I need?", a: a2 }],
    [{ q: "Is Canada good for a masters?", a: a1 }, { q: q2, a: a2 }],
  ];
  for (const t of threads) {
    const g = guest(q, t);
    const s = signed(q, t.flatMap((x) => [{ role: "user" as const, text: x.q }, { role: "assistant" as const, text: x.a }]));
    for (const out of [g, s]) {
      assert.ok(out.startsWith(q) && /Canada/u.test(out) && /ielts/iu.test(out) && /toefl/iu.test(out), out);
    }
  }
  // no exam anywhere in the thread: stays as typed; own-data stays as typed
  assert.equal(guest(q, [{ q: "I want to study in Canada", a: a1 }]), q);
  assert.equal(guest("what is my score?", threads[0]!), "what is my score?");
  // privacy: the earlier question's own words never cross
  const dirty = guest(q, [{ q: "My name is Rahul Sharma, phone 9876543210, I want to study in Canada", a: a1 }, { q: q2, a: a2 }]);
  assert.doesNotMatch(dirty, /Rahul|Sharma|9876|name|phone/iu, dirty);
});

test("B2-a T-13: a documents ask 'for it' keeps Germany and the level (guest and signed-in)", () => {
  for (const q of ["what documents do I need for it?", "What documents do I need for this?"]) {
    const s = signed(q, SIGNED_DE);
    const g = guest(q, GUEST_DE);
    assert.ok(s.startsWith(q) && /Germany/u.test(s) && /masters/iu.test(s), `signed ${q} -> ${s}`);
    assert.ok(g.startsWith(q) && /Germany/u.test(g), `guest ${q} -> ${g}`);
  }
});

test("B2-a r2 C: a stress or crisis source turn is never mined, and exams come from student questions only", () => {
  const q = "what score is enough?";
  const a2 = "Universities there usually accept IELTS or TOEFL.";
  for (const bad of ["I am so stressed and anxious about studying in Canada", "I want to end my life, I wanted to study in Canada"]) {
    const t = [{ q: bad, a: "It is okay." }, { q: "Which English tests are accepted?", a: a2 }];
    assert.equal(guest(q, t), q, `guest ${bad}`);
  }
  // exam named only in a model answer: no exam evidence, so a score ask stays as typed
  const t = [{ q: "Is Canada good for a masters?", a: "Yes." }, { q: "Which tests are accepted?", a: a2 }];
  assert.equal(guest(q, t), q);
  assert.equal(signed(q, t.flatMap((x) => [{ role: "user" as const, text: x.q }, { role: "assistant" as const, text: x.a }])), q);
});
