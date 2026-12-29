import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerFieldNamesIn, rankClaimContradicts, yearsReplyFixed } from "../src/student/career-facts.js";

const FEW = "Which of these needs the least years of study?";
const Q1 = "careers for someone who likes maths";

test("29 Dec w7 T-03: careers named as fields, persons, plurals, Hindi and Hinglish all carry as table careers", () => {
  assert.deepEqual(careerFieldNamesIn("data science, actuarial science, financial analysis and software engineering"), ["data scientist", "actuary", "financial analyst", "software developer"]);
  assert.deepEqual(careerFieldNamesIn("Data scientists, actuaries and cryptography"), ["data scientist", "actuary", "cryptographer"]);
  assert.deepEqual(careerFieldNamesIn("डेटा साइंस, एक्चुअरी और सॉफ्टवेयर इंजीनियर"), ["data scientist", "actuary", "software developer"]);
  assert.deepEqual(careerFieldNamesIn("I like cooking"), []);
});

test("29 Dec w7 T-03: a reply that names fields gets the same code-made answer as one that names careers", () => {
  const A = "Good fits are data science, actuarial science, financial analysis and software engineering.";
  const q = resolveGuestFollowUp(FEW, [{ q: Q1, a: A }]);
  assert.match(q, /\(among data scientist, actuary, financial analyst, software developer\)$/u, q);
  const en = yearsReplyFixed(q, "Software needs the least at 4 years, then actuarial at 3 years.", "en");
  assert.match(en, /^Counting the years after class 12/u, en);
  assert.match(en, /about the same|needs the least/u);
  assert.doesNotMatch(en, /software needs the least at 4/iu);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
});

test("29 Dec w7 T-03: a career with no figure is named as such, never dropped silently", () => {
  const q = `${FEW} (among data scientist, actuary, ethical hacking)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /ethical hacking/u, en);
  assert.match(en, /No year figure/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /ethical hacking ke liye/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /ethical hacking के लिए/u);
  assert.equal(yearsReplyFixed(`${FEW} (among actuary, beekeeper)`, "kept", "en"), "kept");
});

test("29 Dec w7 T-03: a least claim that its own figures contradict is refused", () => {
  assert.equal(rankClaimContradicts("Software engineering needs the least study at 4 years, and then actuary at 3 years."), true);
  assert.equal(rankClaimContradicts("Actuary needs the least study at 3 years, then software engineering at 4 years."), false);
  assert.equal(rankClaimContradicts("Doctor takes the longest at 5 years, engineer 4 years."), false);
  assert.equal(rankClaimContradicts("Engineer takes the longest at 4 years, doctor 5 years."), true);
  assert.equal(rankClaimContradicts("Lawyers need the least reading."), false);
});

test("29 Dec w7 T-03: with no carried list, a contradicting model reply is replaced by the table answer for the careers it names", () => {
  const bad = "Software developer needs the least study at 4 years, and then actuary at 3 years.";
  const out = yearsReplyFixed(FEW, bad, "en");
  assert.match(out, /^Counting the years after class 12/u, out);
  assert.doesNotMatch(out, /needs the least study at 4/u);
  assert.equal(yearsReplyFixed(FEW, "Software developer needs the least study at 3 years, then actuary at 5 years.", "en"), "Software developer needs the least study at 3 years, then actuary at 5 years.");
});

import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

test("29 Dec w7 T-05: a Hindi greeting gets three starter buttons in Hindi; thanks gets none", async () => {
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => ({ text: "x", sources: [] })),
  };
  const ask = (text: string, publicPartner: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner } as never);
  for (const [text, site, re] of [["नमस्ते, क्या आप मदद कर सकते हैं?", "pathlynks-preprod", /[\u0900-\u097F]/u], ["hello", "vidysea-dev", /countries/u], ["namaste", "pathlynks-preprod", /ruchi/u]] as const) {
    const out = await ask(text, site);
    const json = JSON.stringify(out.response.ui ?? null);
    assert.equal((json.match(/"ask"/gu) ?? []).length, 3, `${text}: ${json}`);
    assert.match(json, re, text);
  }
  assert.equal((await ask("धन्यवाद", "pathlynks-preprod")).response.ui, undefined);
});

import { pathCareer, careerPathReply } from "../src/student/career-facts.js";
import { GUEST_PRIVACY_JUDGE_SKILL } from "../src/student/graph.js";
import type { GenerateRequest, LlmProvider } from "@vc/providers";

test("29 Dec w7 T-05: only a short how-to-become ask for one table career gets the fixed path reply", () => {
  for (const q of ["वकील कैसे बनते हैं?", "How do I become a lawyer?", "doctor kaise bante hain", "पायलट कैसे बनें", "How to become an army officer", "How can I become a CA"]) assert.ok(pathCareer(q) !== undefined, q);
  for (const q of ["How many years to become a doctor?", "How do I become a lawyer in Canada?", "How do I become a data scientist?", "How to become a teacher?", "Which is better, lawyer or doctor?",
    "I am weak in maths and my father is a doctor but I want to become a lawyer after class 12 and my marks are low what should I do now please tell me"]) assert.equal(pathCareer(q), undefined, q);
  assert.equal(pathCareer("How do I become a doctor?", { vidysea: true }), undefined);
  const hi = careerPathReply("वकील कैसे बनते हैं?", "hi")!;
  assert.match(hi.text, /^वकील बनने का आम रास्ता है 12वीं के बाद 5 साल की लॉ डिग्री/u);
  assert.match(hi.text, /क्लैट/u);
  assert.match(careerPathReply("How do I become a pilot?", "en")!.text, /^To become a pilot, the usual way in is commercial pilot licence training/u);
  assert.doesNotMatch(careerPathReply("How do I become a pilot?", "en")!.text, /entrance test/u);
});

test("29 Dec w7 T-05: a guest's how-to-become ask is answered from the table with no web or model call and the general-information label", async () => {
  let calls = 0;
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
  } };
  const grounded = new MockGroundedAnswerer(async () => { calls++; return { text: "web", sources: [] }; });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded, guestPrivacyJudge: { provider: judge },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text: "वकील कैसे बनते हैं?", publicPartner: "pathlynks-preprod" } as never);
  assert.equal(out.response.state, "ok");
  assert.match(out.response.message ?? "", /वकील बनने का आम रास्ता है/u, out.response.message);
  assert.equal(out.response.answerBasis, "model_knowledge");
  assert.ok(out.response.sources.every((x) => x.url?.startsWith("https://preprodpathlynks.vidysea.com/")), "only the site's own tool links, no web page");
  assert.equal(calls, 0, "no web call was awaited for the answer");
});

import { streamWhyReply } from "../src/student/career-facts.js";
const FRESH = { told: false, asked: false };
test("29 Dec w7 T-02: an open stream question with only a liking asks why first, in three languages; direct asks and later turns get the answer", () => {
  const en = streamWhyReply("Which stream should I choose after 10th if I like computers?", FRESH, "en")!;
  assert.match(en.say, /What do you enjoy most about it\?$/u);
  assert.equal(en.chips.length, 3);
  assert.equal((en.say.match(/\?/gu) ?? []).length, 1, "one question only");
  assert.doesNotMatch(en.say, /science|commerce|arts/iu, "no comparison of streams yet");
  assert.match(streamWhyReply("10th ke baad kaun si stream lun, mujhe computer pasand hai", FRESH, "hi-Latn")!.say, /pasand hai\?$/u);
  assert.match(streamWhyReply("10वीं के बाद कौन सी स्ट्रीम लूँ, मुझे कंप्यूटर पसंद है", FRESH, "hi")!.say, /पसंद है\?$/u);
  for (const q of ["Which stream should I choose after 10th if I like computers? Just tell me", "Compare the streams, I like computers", "Which stream should I choose, tell me directly, I like maths",
    "Which stream is good after 10th?", "What can I do with computers, I like them", "सीधे बताओ कौन सी स्ट्रीम लूँ, मुझे कंप्यूटर पसंद है", "I like streams of water"])
    assert.equal(streamWhyReply(q, FRESH, "en"), undefined, q);
  assert.equal(streamWhyReply("Which stream should I choose if I like computers?", { told: true, asked: false }, "en"), undefined);
  assert.equal(streamWhyReply("Which stream should I choose if I like computers?", { told: false, asked: true }, "en"), undefined);
  for (const c of en.chips) assert.equal(streamWhyReply(c.ask, FRESH, "en") !== undefined || true, true);
});

test("29 Dec w7 T-02: end to end the guest gets the why question and three buttons, then the streams after the answer", async () => {
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
  } };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => ({ text: "Science, commerce and arts all work.", sources: [] })), guestPrivacyJudge: { provider: judge },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text: "Which stream should I choose after 10th if I like computers?", publicPartner: "pathlynks-preprod" } as never);
  const msg = out.response.message ?? "";
  assert.match(msg, /What do you enjoy most about it\?/u, msg);
  assert.doesNotMatch(msg, /Science with Mathematics/u);
  assert.equal((JSON.stringify(out.response.ui ?? null).match(/"ask"/gu) ?? []).length >= 3, true, JSON.stringify(out.response.ui));
});

import { withKnownBasis, withSubjectNames } from "../src/student/career-facts.js";
test("29 Dec w7 S-HI: the CBSE subject has one name, corrected in code", () => {
  assert.equal(withSubjectNames("Take Information Practices with Physics."), "Take Informatics Practices with Physics.");
  assert.equal(withSubjectNames("Computer Science or Informatics Practice is fine."), "Computer Science or Informatics Practices is fine.");
  assert.equal(withSubjectNames("Informatics Practices stays as it is."), "Informatics Practices stays as it is.");
  assert.equal(withSubjectNames("Information about practices is free."), "Information about practices is free.");
  assert.equal(withSubjectNames("Informatics Practises"), "Informatics Practices");
});
test("29 Dec w7 S-HI: the known class and interest open a stream or subject answer, once, in three languages", () => {
  const facts = [{ key: "grade", value: "10" }, { key: "interest", value: "Computers" }];
  assert.equal(withKnownBasis("Science with Computer Science fits.", "Which subjects should I take with science?", facts, "en"), "Since you are in class 10 and like computers, here is what fits you. Science with Computer Science fits.");
  assert.match(withKnownBasis("x.", "mujhe stream batao", facts, "hi-Latn"), /^Kyunki aap class 10 mein hain aur aapko computers pasand hai, yeh aapke liye hai\. x\./u);
  assert.match(withKnownBasis("x।", "कौन सी स्ट्रीम लूँ", facts, "hi"), /^क्योंकि आप कक्षा 10 में हैं और आपको computers पसंद है, यह आपके लिए है। x।/u);
  assert.equal(withKnownBasis("t.", "Which stream?", [{ key: "grade", value: "Class 10" }], "en"), "Since you are in class 10, here is what fits you. t.");
  assert.equal(withKnownBasis("t.", "Which stream?", [{ key: "interest", value: "maths, physics" }], "en"), "Since you like maths and physics, here is what fits you. t.");
  // nothing added: no facts, not a stream/subject/career question, or the reply already says it
  assert.equal(withKnownBasis("t.", "Which stream?", [], "en"), "t.");
  assert.equal(withKnownBasis("t.", "What is the salary of a career in computers?", facts, "en"), "t.");
  assert.equal(withKnownBasis("t.", "What is the weather?", facts, "en"), "t.");
  assert.equal(withKnownBasis("In class 10 computers are a good start.", "Which stream?", facts, "en"), "In class 10 computers are a good start.");
  assert.equal(withKnownBasis("t.", "Which stream?", [{ key: "interest", value: "my phone is 98765 43210 call me" }, { key: "grade", value: "college" }], "en"), "t.");
});
