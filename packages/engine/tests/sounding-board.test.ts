// 28 Dec (sound): the sounding board for guests and signed-in students. A stated wish or decision gets one note that makes the model react, ask ONE
// question back, give two or three options with one reason each and test one assumption; the second turn uses the answer; plain facts and open requests are untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { soundingHint, statesWish } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const WISHES = [
  "I want to do an MBA abroad", "I will take commerce because my friends are", "I want to become a pilot", "BTech ya BSc?", "I am thinking of studying law", "I want to be a doctor",
  "mujhe pilot banna hai", "main commerce lunga kyunki mere dost le rahe hain", "main MBA karna chahta hoon", "BTech or BSc?",
  "मुझे पायलट बनना है", "मैं कॉमर्स लूँगा क्योंकि मेरे दोस्त ले रहे हैं", "मैं डॉक्टर बनना चाहती हूँ",
];
const NOT_WISHES = [
  "What is the fee for an MBA in Germany?", "I want to know the fees for MBA in Canada", "Show me MBA colleges in Germany", "open the search for pilot courses", "How do I become a pilot?",
  "What does a pilot do?", "Canada or Germany?", "Which is cheaper, Canada or Germany?", "I want to see universities in Germany", "mujhe fees batao", "MBA ki fees kitni hai?", "मुझे जर्मनी की यूनिवर्सिटी दिखाओ", "Hello", "I want to apply to TU Munich",
];

test("a stated wish or decision is a wish, a fact ask or an open request is not", () => {
  for (const q of WISHES) assert.equal(statesWish(q), true, q);
  for (const q of NOT_WISHES) assert.equal(statesWish(q), false, q);
});

test("a wish gets the sounding note: react, one question, two or three options with a reason, one assumption tested", () => {
  for (const q of WISHES) {
    const h = soundingHint(q, []);
    assert.match(h, /reacts to what they said/u, q);
    assert.match(h, /two or three options[^)]*one short reason/u, q);
    assert.match(h, /tests? one assumption/iu, q);
    assert.match(h, /ONE short question/u, q);
    assert.doesNotMatch(h, /\d|₹|€|£|\$/u, "the amount guard reads the hint");
    assert.doesNotMatch(h, /Canada|Germany|Australia|UK\b|USA/u, "no country is pushed");
    assert.ok(guidanceHint(q) === guidanceHint(q) && h.length > 0);
  }
});

test("a reason already said (this turn or earlier, or in the saved profile) turns the question to the assumption, not to the reason", () => {
  assert.match(soundingHint("I will take commerce because my friends are", []), /already told why[^)]*not ask why/u);
  assert.match(soundingHint("I want to become a pilot", [], true), /already told why[^)]*not ask why/u);
  assert.doesNotMatch(soundingHint("I want to become a pilot", []), /already told why/u);
  assert.match(soundingHint("I want to become a pilot", []), /about their reason or a limit/u);
});

test("the second turn uses the answer and does not ask again", () => {
  const seen = [{ q: "I want to become a pilot", a: "Nice goal. What draws you to flying? Many pilots start with a medical check, have you looked at it?" }];
  for (const answer of ["because I love planes", "mujhe udna pasand hai", "मुझे विमान पसंद हैं", "my parents can spend only a little"]) {
    const h = soundingHint(answer, seen);
    assert.match(h, /answered the question you asked before/u, answer);
    assert.match(h, /do not ask[^)]*again/u, answer);
    assert.doesNotMatch(h, /two or three options/u, answer);
    assert.doesNotMatch(h, /\d|₹|€/u);
  }
  // Once per topic: another wish while the talk is open is not sounded again.
  assert.equal(soundingHint("I want to do a pilot course", seen), "");
  // A plain fact asked after the answer gets nothing from this note.
  assert.equal(soundingHint("What is the medical check?", seen), "");
  // No earlier wish, so a short sentence alone is no answer.
  assert.equal(soundingHint("because I love planes", []), "");
});

test("plain facts and open requests are unchanged", () => {
  for (const q of NOT_WISHES) { assert.equal(soundingHint(q, []), "", q); assert.doesNotMatch(guidanceHint(q), /reacts to what they said/u, q); }
});

// The note rides on the model call for a guest.
function fake(answer: (req: { input: unknown }) => unknown): LlmProvider & { calls: { input: { question?: string } }[] } {
  const calls: { input: { question?: string } }[] = [];
  return { kind: "mock", model: "fake", calls, generate: (async (req: { input: { question?: string } }) => { calls.push(req); return answer(req); }) as LlmProvider["generate"] } as never;
}
const echoJudge = { guestPrivacyJudge: { provider: fake((r) => ({ verdict: "general", masked: (r.input as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "test" })), timeoutMs: 2000, hedgeMs: 1500 } };
async function guest(text: string, provider: ReturnType<typeof fake>, context: { q: string; a: string }[] = []) {
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }), ...echoJudge } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never);
}
test("a guest's wish reaches the model with the note, a guest's fact question does not", async () => {
  const answer = { answer: "That is a clear goal. Do you want to look at it more?", inScope: true };
  const wish = fake(() => answer);
  await guest("I want to become a pilot", wish);
  assert.ok(wish.calls.some((c) => /reacts to what they said/u.test(c.input.question ?? "")), JSON.stringify(wish.calls.map((c) => c.input.question)).slice(0, 400));
  const fact = fake(() => answer);
  await guest("What is the fee for an MBA in Germany?", fact);
  assert.ok(!fact.calls.some((c) => /reacts to what they said/u.test(c.input.question ?? "")));
  const again = fake(() => answer);
  await guest("because I love planes", again, [{ q: "I want to become a pilot", a: "Nice goal. What draws you to flying?" }]);
  assert.ok(again.calls.some((c) => /answered the question you asked before/u.test(c.input.question ?? "")), JSON.stringify(again.calls.map((c) => c.input.question)).slice(0, 900));
  assert.ok(!again.calls.some((c) => /two or three options/u.test(c.input.question ?? "")));
});

void MockProvider;
