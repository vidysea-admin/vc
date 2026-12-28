// 28 Dec (sound): the sounding board for guests and signed-in students. A stated wish or decision gets one note that makes the model react, ask ONE
// question back, give two or three options with one reason each and test one assumption; the second turn uses the answer; plain facts and open requests are untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LlmProvider } from "@vc/providers";
import { guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { soundingHint, statesWish } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const WISHES = [
  "I want to do an MBA abroad", "I will take commerce because my friends are", "I want to become a pilot", "BTech ya BSc?", "I am thinking of studying law", "I want to be a doctor",
  "mujhe pilot banna hai", "main commerce lunga kyunki mere dost le rahe hain", "main MBA karna chahta hoon", "BTech or BSc?",
  "मुझे पायलट बनना है", "मैं कॉमर्स लूँगा क्योंकि मेरे दोस्त ले रहे हैं", "मैं डॉक्टर बनना चाहती हूँ", "mujhe MBBS karna hai",
];
const NOT_WISHES = [
  "What is the fee for an MBA in Germany?", "I want to know the fees for MBA in Canada", "Show me MBA colleges in Germany", "open the search for pilot courses", "How do I become a pilot?",
  "What does a pilot do?", "Canada or Germany?", "Which is cheaper, Canada or Germany?", "I want to see universities in Germany", "mujhe fees batao", "MBA ki fees kitni hai?", "मुझे जर्मनी की यूनिवर्सिटी दिखाओ", "Hello", "I want to apply to TU Munich",
  // repair 1: negated, distress, or not about study or work
  "mujhe kuch nahi karna hai", "मुझे कुछ नहीं करना है", "main kuch nahi karna chahta", "I want to be dead", "I want to do nothing", "I want to go home", "mujhe engineering nahi karni hai",
  "I want to go for a walk", "I want to do it", "mujhe counsellor se baat karni hai", "mujhe marna hai", "I don't want to study law", "I want to die",
  // repair 2: a conditional, leaving a field, a fact about a date
  "if I want to do MBBS what next", "agar main MBBS karna chahta hoon to kya karun", "jab main MBBS karna chahta hoon", "I want to take a break from engineering", "I want to quit law", "I want to drop commerce", "I want to leave science",
  "I will do my exam in May", "I will study tomorrow", "I will do my homework",
  // merge: a question that asks which one to choose is no told wish
  "Which stream should I choose after 10th if I like computers?", "I like computers. Which stream should I choose after class 10?", "which stream should I take after 10th", "what course should I do after 12th commerce", "mujhe kaunsi stream leni hai", "main kon si branch lunga engineering mein",
];

test("a stated wish or decision is a wish, a fact ask, an open request, a negation or distress is not", () => {
  for (const q of WISHES) assert.equal(statesWish(q), true, q);
  for (const q of NOT_WISHES) assert.equal(statesWish(q), false, q);
});

test("a wish gets the sounding note: react, options with a reason, one assumption tested, exactly one question", () => {
  for (const q of WISHES) {
    const h = soundingHint(q, []);
    assert.match(h, /reacts to what they said/u, q);
    assert.match(h, /two or three options[^)]*one short reason/u, q);
    assert.match(h, /tests? one assumption/iu, q);
    assert.match(h, /exactly ONE short question/u, q);
    assert.equal((h.match(/ONE short question/gu) ?? []).length, 1, "one ask in the note");
    assert.doesNotMatch(h, /\d|₹|€|£|\$/u, "the amount guard reads the hint");
    assert.doesNotMatch(h, /Canada|Germany|Australia|UK\b|USA/u, "no country is pushed");
  }
});

test("the question asks for the reason when it is unknown and for one limit only when the reason is known", () => {
  const unknown = soundingHint("I want to become a pilot", []);
  assert.match(unknown, /asks only for their reason[^)]*no question about a limit/u);
  assert.doesNotMatch(unknown, /about one limit/u);
  for (const h of [soundingHint("I will take commerce because my friends are", []), soundingHint("I want to become a pilot", [], true), soundingHint("I want to become a pilot", [{ q: "I like planes because my uncle flies", a: "Nice." }])]) {
    assert.match(h, /already told why[^)]*do not ask why/u);
    assert.match(h, /about one limit[^)]*pick one/u);
    assert.doesNotMatch(h, /asks only for their reason/u);
  }
});

const ASKED = [{ q: "I want to become a pilot", a: "Nice goal. What draws you to flying?" }];
test("the second turn uses the answer and does not ask again, only right after the question", () => {
  for (const answer of ["because I love planes", "mujhe udna pasand hai", "मुझे विमान पसंद हैं", "my parents can spend only a little", "paise nahi hain zyada"]) {
    const h = soundingHint(answer, ASKED);
    assert.match(h, /answered the question you asked before/u, answer);
    assert.match(h, /do not ask[^)]*again/u, answer);
    assert.doesNotMatch(h, /two or three options to look at/u, answer);
    assert.doesNotMatch(h, /\d|₹|€/u);
  }
  // The same topic said again is no new sounding, and no answer either.
  assert.equal(soundingHint("I want to do a pilot course", ASKED), "");
  assert.equal(soundingHint("What is the medical check?", ASKED), "");
  assert.equal(soundingHint("because I love planes", []), "");
  // Two turns later it is not an answer any more.
  assert.equal(soundingHint("because I love planes", [...ASKED, { q: "What is the medical check?", a: "It is a health test." }]), "");
});

test("a greeting, an ok, a request, a correction, distress or a new question after the wish is no answer", () => {
  for (const q of ["hello", "ok", "okay thanks", "haan", "upload my marksheet", "I want to talk to a counsellor", "no, I meant Germany", "nahi, mera matlab Germany tha", "I want to die", "mujhe marna hai", "What is the fee?", "Which exam is needed?", "show me colleges"]) {
    assert.doesNotMatch(soundingHint(q, ASKED), /answered the question/u, q);
  }
  // A feeling is no answer; a real answer that ends in "?" still is.
  assert.doesNotMatch(soundingHint("I'm tired", ASKED), /answered the question/u);
  assert.match(soundingHint("because I love planes?", ASKED), /answered the question/u);
  // The reply need not carry a question mark; what counts is that the earlier turn really got the wish note.
  assert.match(soundingHint("because I love planes", [{ q: "I want to become a pilot", a: "Nice goal." }]), /answered the question/u);
  const repeated = [{ q: "I want to do MBBS", a: "Nice. Why MBBS?" }, { q: "I really want to do MBBS", a: "Good." }];
  assert.equal(soundingHint("because I love helping", repeated), "", "the earlier turn was a repeat and got no note");
});

test("a field choice ('A ya B') keeps the note out, the field rule asks it", async () => {
  const { soundingNote, fieldRule } = await import("../src/student/graph.js");
  for (const q of ["BTech ya BSc?", "main commerce lunga ya science", "I want to take commerce or science"]) {
    assert.notEqual(fieldRule(q), "", q);
    assert.equal(soundingNote(q, [], false), "", q);
  }
});

test("the note does not forbid the figures another hint of the call asks for", () => {
  const h = soundingHint("I want to become a pilot", []);
  assert.doesNotMatch(h, /no figure of any kind/u);
  assert.match(h, /react and ask first[^)]*no figure unless it comes from the sources given for this turn/u);
});

test("once per topic, not once per talk: a new field is sounded again", () => {
  const seen = [{ q: "I want to do MBBS", a: "Nice. Why MBBS?" }, { q: "because I love helping", a: "Good." }];
  assert.match(soundingHint("I want to study law", seen), /reacts to what they said/u);
  assert.equal(soundingHint("I really want to do MBBS", seen), "");
  assert.equal(soundingHint("mujhe MBBS karna hai", seen), "");
  assert.match(soundingHint("I want to go to Germany", seen), /reacts to what they said/u);
});

test("a hint of the same call that already asks a question back leaves the note out", async () => {
  const { soundingNote, choiceHint } = await import("../src/student/graph.js");
  assert.notEqual(choiceHint("I want to study in Canada or Germany"), "", "the comparison hint is active");
  assert.equal(soundingNote("I want to study in Canada or Germany", [], false), "", "so the note stays out");
  assert.match(soundingNote("I want to become a pilot", [], false), /reacts to what they said/u);
});

test("plain facts and open requests are unchanged", () => {
  for (const q of NOT_WISHES) { assert.equal(soundingHint(q, []), "", q); assert.doesNotMatch(guidanceHint(q), /reacts to what they said/u, q); }
});

// The note rides on the model call, for a guest and for a signed-in student.
type Fake = LlmProvider & { calls: { input: { question?: string }; skillName?: string }[] };
function fake(answer: (req: { input: unknown }) => unknown): Fake {
  const calls: Fake["calls"] = [];
  return { kind: "mock", model: "fake", calls, generate: (async (req: { input: { question?: string } }) => { calls.push(req); return answer(req); }) as LlmProvider["generate"] } as never;
}
const echoJudge = { guestPrivacyJudge: { provider: fake((r) => ({ verdict: "general", masked: (r.input as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "test" })), timeoutMs: 2000, hedgeMs: 1500 } };
const baseDeps = (provider: Fake) => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
  recordGap: async () => undefined, countAnonymous: async () => undefined, detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }), ...echoJudge }) as unknown as StudentGraphDeps;
const ANSWER = { answer: "That is a clear goal. Do you want to look at it more?", inScope: true };
const guest = (text: string, provider: Fake, context: { q: string; a: string }[] = []) => runStudentTurn(baseDeps(provider), { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never);
const signed = (text: string, provider: Fake, messages: { role: "user" | "assistant"; text: string }[] = []) => runStudentTurn(baseDeps(provider), {
  mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text,
  memory: { revision: "r1", messages, facts: [{ key: "grade", value: "12", source: "pathlynks" }] } } as never);
const asked = (p: Fake, re: RegExp) => p.calls.some((c) => re.test(c.input.question ?? ""));
const seenQuestions = (p: Fake) => JSON.stringify(p.calls.map((c) => c.input.question)).slice(0, 700);
const NOTE = /reacts to what they said/u, ANSWERED = /answered the question you asked before/u;

test("a guest's wish reaches the model with the note, a fact question does not", async () => {
  const wish = fake(() => ANSWER); await guest("I want to become a pilot", wish);
  assert.ok(asked(wish, NOTE), seenQuestions(wish));
  const fact = fake(() => ANSWER); await guest("What is the fee for an MBA in Germany?", fact);
  assert.ok(!asked(fact, NOTE));
});

test("a guest's second turn uses the answer; a greeting or a correction after the wish does not", async () => {
  const again = fake(() => ANSWER); await guest("because I love planes", again, ASKED);
  assert.ok(asked(again, ANSWERED), seenQuestions(again)); assert.ok(!asked(again, /two or three options to look at/u));
  for (const text of ["hello", "ok", "no, I meant Germany"]) { const p = fake(() => ANSWER); await guest(text, p, ASKED); assert.ok(!asked(p, ANSWERED), text); }
});

test("a guest whose page was reloaded and the talk restored from the client context gets the same behaviour", async () => {
  const restored = [{ q: "hello", a: "Hi, how can I help?" }, ...ASKED];
  const p = fake(() => ANSWER); await guest("because I love planes", p, restored);
  assert.ok(asked(p, ANSWERED), seenQuestions(p));
  const later = fake(() => ANSWER); await guest("because I love planes", later, [...restored, { q: "what is IELTS", a: "An English test." }]);
  assert.ok(!asked(later, ANSWERED));
});

test("a country alone goes to the model with no question asked, so it gets the note, for a guest on both sites and a signed-in student", async () => {
  for (const text of ["I want to study in Germany", "I want to study in Canada"]) {
    for (const partner of ["vidysea-dev", "pathlynks-preprod"]) {
      const p = fake(() => ANSWER); await runStudentTurn(baseDeps(p), { mode: "anonymous", text, publicPartner: partner, context: [] } as never);
      assert.ok(asked(p, NOTE), `${partner} ${text}`);
    }
    const p = fake(() => ANSWER); await signed(text, p);
    assert.ok(asked(p, NOTE), `signed ${text}`);
  }
});

test("a distress sentence gets the crisis answer and never the note", async () => {
  for (const text of ["I want to be dead", "mujhe marna hai", "I want to die"]) {
    const p = fake(() => ANSWER);
    const { response } = await guest(text, p);
    assert.ok(!asked(p, NOTE) && !asked(p, ANSWERED), text);
    assert.notEqual(response.message, ANSWER.answer, text);
  }
});

test("a signed-in student: the talk is read from the saved messages, and a reason said earlier is known", async () => {
  const wish = fake(() => ANSWER); await signed("I want to become a pilot", wish);
  assert.ok(asked(wish, NOTE) && asked(wish, /asks only for their reason/u), seenQuestions(wish));
  const known = fake(() => ANSWER);
  await signed("I want to become a pilot", known, [{ role: "user", text: "I love planes because my uncle flies" }, { role: "assistant", text: "That sounds exciting." }]);
  assert.ok(asked(known, /already told why/u), seenQuestions(known));
  const answer = fake(() => ANSWER);
  await signed("because I love planes", answer, [{ role: "user", text: "I want to become a pilot" }, { role: "assistant", text: "Nice goal. What draws you to flying?" }]);
  assert.ok(asked(answer, ANSWERED), seenQuestions(answer));
  const hello = fake(() => ANSWER);
  await signed("hello", hello, [{ role: "user", text: "I want to become a pilot" }, { role: "assistant", text: "Nice goal. What draws you to flying?" }]);
  assert.ok(!asked(hello, ANSWERED));
});
