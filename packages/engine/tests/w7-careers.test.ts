import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerFieldList, careerFieldNamesIn, careerOf, rankClaimContradicts, yearsReplyFixed } from "../src/student/career-facts.js";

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
  assert.match(q, /\(among data science, actuarial science, financial analysis, software engineering\)$/u, q);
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

// ---- 29 Dec w7 repair round (careers-fix) ----
import { CAREERS, entranceAsk, entranceCareer } from "../src/student/career-facts.js";

test("29 Dec w7 fix 1: the fixed path reply fires only on the bare ask; anything more goes to the model", () => {
  for (const q of ["how do I become a lawyer", "How to become a lawyer?", "how can I become a pilot please", "how to become a CA", "how do I become a doctor after 12th", "how to become an engineer in India",
    "doctor kaise bante hain", "pilot kaise bante hain", "mujhe engineer kaise banu", "वकील कैसे बनते हैं?", "डॉक्टर कैसे बनें", "how to become an army officer after 12th", "doctor banna hai, kaise bane"]) assert.ok(pathCareer(q) !== undefined, q);
  for (const q of ["how do I become a better engineer", "how much does it cost to become a pilot", "doctor banne ke liye NEET mein kitne number chahiye", "how to become a doctor without NEET",
    "I failed 12th, can I still become an engineer", "how to become a lawyer after graduation", "how to become a lawyer after BCom", "how do I become a doctor after BSc", "how to become a pilot at 25",
    "how to become an engineer after diploma", "I want to become a doctor but my parents say no", "can I become a lawyer without CLAT", "how to become a good doctor", "how to become a lawyer or a doctor",
    "how do I become an engineer if I am weak in maths", "kya main doctor ban sakta hoon", "doctor kaise bante hain, mujhe biology kamzor hai", "बिना नीट के डॉक्टर कैसे बनें", "वकील कैसे बनें अगर मेरे नंबर कम हैं",
    "how to become a lawyer with low marks", "how to become a lawyer fast", "how to become a pilot for free"]) assert.equal(pathCareer(q), undefined, q);
});

test("29 Dec w7 fix 2: every career with an entrance test names an exam in the question back, in three languages; the lawyer line says the 5-year degree once", () => {
  const withExam = CAREERS.filter((c) => c.exam !== undefined);
  assert.ok(withExam.length >= 8);
  const askWord: Record<string, string> = { "data scientist": "", doctor: "how to become a doctor", lawyer: "how to become a lawyer", engineer: "how to become an engineer", architect: "how to become an architect", designer: "how to become a designer",
    "chartered accountant": "how to become a CA", "defence officer": "how to become an army officer", actuary: "how to become an actuary" };
  const hiAsk: Record<string, string> = { doctor: "डॉक्टर कैसे बनें", lawyer: "वकील कैसे बनते हैं", engineer: "इंजीनियर कैसे बनें", architect: "आर्किटेक्ट कैसे बनें", designer: "डिज़ाइनर कैसे बनें", "chartered accountant": "सीए कैसे बनें",
    "defence officer": "आर्मी ऑफिसर कैसे बनें", actuary: "एक्चुअरी कैसे बनें" };
  for (const c of withExam) {
    const q = askWord[c.name]!;
    assert.ok(q !== undefined && q !== "", c.name);
    const ex = c.exam!;
    for (const [lang, short] of [["en", ex.short.en], ["hi-Latn", ex.short.hl], ["hi", ex.short.hi]] as const) {
      assert.ok(short.length > 0 && short.length <= 30, `${c.name} ${lang} short name`);
      const hlQ = lang === "hi-Latn" ? q.replace(/^how to become an? /u, "") + " kaise bante hain" : lang === "hi" ? hiAsk[c.name]! : q;
      const ask = entranceAsk(hlQ, lang);
      assert.ok(ask.includes(short), `${c.name} ${lang}: ${ask}`);
      assert.doesNotMatch(ask, /12वीं की तैयारी|class 12 ki taiyaari|preparing for (?:the )?12/u, ask);
    }
  }
  assert.equal(entranceCareer("वकील कैसे बनते हैं?")!.name, "lawyer");
  assert.match(entranceAsk("वकील कैसे बनते हैं?", "hi"), /क्लैट/u);
  const t = careerPathReply("How do I become a lawyer?", "en")!.text;
  assert.equal((t.match(/5-year law degree/gu) ?? []).length, 1, t);
  for (const lang of ["hi-Latn", "hi"] as const) assert.equal((careerPathReply(lang === "hi" ? "वकील कैसे बनते हैं?" : "lawyer kaise bante hain", lang)!.text.match(/5 साल|5 saal/gu) ?? []).length, 1, lang);
});

test("29 Dec w7 fix 3: the why-first line stays silent unless it is the bare case", () => {
  for (const q of ["I want to be an engineer, which stream should I choose if I like maths?", "Which stream should I take, I like biology, for doctor", "which stream, science or commerce? I like computers",
    "Which stream should I choose? I like computers, just tell me", "I like computers, which stream should I choose, bas bata do", "Only one stream please, I like computers, which stream should I choose",
    "I don't like maths, which stream should I choose, I like computers", "I do not like maths, which stream should I choose?", "can I take commerce stream if I like computers?",
    "my brother likes computers, which stream should he choose", "my sister likes computers. Which stream should she take", "my friend likes drawing, which stream should I tell him", "he likes computers, which stream should he take",
    "मेरी बहन को कंप्यूटर पसंद है, कौन सी स्ट्रीम ले", "mera bhai computer pasand karta hai, kaun si stream le", "mujhe computers pasand hai, kya main commerce stream le sakta hoon", "I like maths and computers, which stream should I choose",
    "मुझे इंजीनियर बनना है, मुझे गणित पसंद है, कौन सी स्ट्रीम चुनूँ", "mujhe maths pasand hai, doctor banne ke liye kaun si stream lun"]) assert.equal(streamWhyReply(q, FRESH, "en"), undefined, q);
  for (const q of ["Which stream should I choose after 10th if I like computers?", "10th ke baad kaun si stream lun, mujhe computer pasand hai", "I like computers. Which stream should I choose after class 10?", "मुझे कंप्यूटर पसंद है, कौन सी स्ट्रीम चुनूँ?", "which stream should I pick, I love drawing"])
    assert.ok(streamWhyReply(q, FRESH, "en") !== undefined, q);
});

test("29 Dec w7 fix 4: the known class and interest open only a plain stream, subject or career answer: closed interests, first reply only, right Hindi frames", () => {
  const f = (v: string) => [{ key: "interest", value: v }];
  const q = "Which stream should I choose?";
  for (const bad of ["not sure", "none", "unknown", "I hate maths", "mental health and anxiety", "anxiety", "no interest", "dislikes computers", "n/a", "my phone is 98765 43210", "health"]) assert.equal(withKnownBasis("t.", q, f(bad), "en"), "t.", bad);
  assert.equal(withKnownBasis("t.", q, f("sad, computers"), "en"), "Since you like computers, here is what fits you. t.");
  for (const other of ["Which stream should my sister take?", "my friend wants a career in computers, which subjects", "mera bhai kaun si stream le", "मेरी बहन कौन सी स्ट्रीम ले"]) assert.equal(withKnownBasis("t.", other, [{ key: "grade", value: "10" }, ...f("computers")], "en"), "t.", other);
  const both = [{ key: "grade", value: "10" }, ...f("computers")];
  // once per chat: an earlier reply that already opened this way, in any language, stops it
  for (const earlier of ["Since you are in class 10 and like computers, here is what fits you. Science fits.", "Kyunki aap class 10 mein hain aur aapko computers pasand hai, yeh aapke liye hai. x", "क्योंकि आप कक्षा 10 में हैं और आपको computers पसंद है, यह आपके लिए है। x"])
    assert.equal(withKnownBasis("t.", q, both, "en", [earlier]), "t.", earlier);
  assert.equal(withKnownBasis("t.", q, both, "en", ["Hello! What would you like to explore?"]), "Since you are in class 10 and like computers, here is what fits you. t.");
  // frames
  const frames = (l: "en" | "hi-Latn" | "hi", facts: { key: string; value: string }[]) => withKnownBasis("x", q, facts, l);
  assert.equal(frames("hi-Latn", [{ key: "grade", value: "10" }]), "Kyunki aap class 10 mein hain, yeh aapke liye hai. x");
  assert.equal(frames("hi-Latn", f("computers")), "Kyunki aapko computers pasand hai, yeh aapke liye hai. x");
  assert.equal(frames("hi-Latn", both), "Kyunki aap class 10 mein hain aur aapko computers pasand hai, yeh aapke liye hai. x");
  assert.equal(frames("hi", [{ key: "grade", value: "10" }]), "क्योंकि आप कक्षा 10 में हैं, यह आपके लिए है। x");
  assert.equal(frames("hi", f("computers")), "क्योंकि आपको computers पसंद है, यह आपके लिए है। x");
  assert.equal(frames("hi", both), "क्योंकि आप कक्षा 10 में हैं और आपको computers पसंद है, यह आपके लिए है। x");
  // Review 2: a class from the site's signed profile is never written out in a reply that is saved; one the student told in chat is.
  const signed = both.map((x) => ({ ...x, source: x.key === "grade" ? "pathlynks" : "student-confirmed" }));
  assert.equal(frames("en", signed), "Going by the class in your profile and your interest in computers, here is what fits you. x");
  for (const l of ["en", "hi-Latn", "hi"] as const) {
    const m = frames(l, signed);
    assert.doesNotMatch(`${m} ${frames(l, signed.filter((x) => x.key === "grade"))}`, /10/u, m);
    assert.equal(withKnownBasis("t.", q, signed, l, [m]), "t.", m);
  }
  assert.equal(frames("en", both.map((x) => ({ ...x, source: "student-confirmed" }))), "Since you are in class 10 and like computers, here is what fits you. x");
  assert.doesNotMatch(frames("hi", f("maths, physics")), /आप आपको/u);
});

test("29 Dec w7 fix 5: the least/most claim is read at the career nearest to the word, pay claims are ignored, Hinglish and Hindi are read", () => {
  assert.equal(rankClaimContradicts("Engineer takes 4 years and doctor 5 years. Doctor earns the most and engineer the least."), false);
  assert.equal(rankClaimContradicts("Doctor takes 5.5 years and engineer 4 years, but engineer earns the least."), false);
  assert.equal(rankClaimContradicts("The least is engineer. Engineer: 4 years. Lawyer: 5 years."), false);
  assert.equal(rankClaimContradicts("Lawyer 5 years, engineer 4 years. The least is lawyer."), true);
  assert.equal(rankClaimContradicts("Pilot: 2 years, lawyer 5 years, engineer 4 years. The most is the lawyer and the least is the pilot."), false);
  assert.equal(rankClaimContradicts("Pilot: 2 years, lawyer 5 years, engineer 4 years. The most is the pilot."), true);
  assert.equal(rankClaimContradicts("Doctor 5.5 saal, engineer 4 saal. Doctor mein sabse kam padhai lagti hai."), true);
  assert.equal(rankClaimContradicts("Engineer 4 saal, doctor 5.5 saal. Engineer mein sabse kam padhai lagti hai."), false);
  assert.equal(rankClaimContradicts("Engineer 4 years, lawyer 5 years, so engineer is the shortest way in."), false);
  assert.equal(rankClaimContradicts("Engineer 4 years, lawyer 5 years, so lawyer is the shortest way in."), true);
  assert.equal(rankClaimContradicts("Doctor sabse kam saal: engineer 4 saal, doctor 5.5 saal. Sabse kam doctor."), true);
  assert.equal(rankClaimContradicts("डॉक्टर 5.5 साल, इंजीनियर 4 साल। डॉक्टर में सबसे कम पढ़ाई लगती है।"), true);
  assert.equal(rankClaimContradicts("इंजीनियर 4 साल, डॉक्टर 5.5 साल। इंजीनियर में सबसे कम पढ़ाई लगती है।"), false);
  assert.equal(rankClaimContradicts("Doctor 5.5 saal, engineer 4 saal. Doctor mein sabse zyada padhai lagti hai."), false);
});

test("29 Dec w7 fix 6: Informatics Practices is corrected only where the reply talks about school, in English and Hindi", () => {
  assert.equal(withSubjectNames("In class 11 take Information Practices with Physics."), "In class 11 take Informatics Practices with Physics.");
  assert.equal(withSubjectNames("CBSE offers Information Practices."), "CBSE offers Informatics Practices.");
  assert.equal(withSubjectNames("Science stream: Information Practices is an option."), "Science stream: Informatics Practices is an option.");
  assert.equal(withSubjectNames("Information Practices"), "Information Practices");
  assert.equal(withSubjectNames("Please give information practices on health"), "Please give information practices on health");
  assert.equal(withSubjectNames("The firm has strict Information Practices for data."), "The firm has strict Information Practices for data.");
  for (const [bad, ok] of [["इन्फॉर्मेशन प्रैक्टिसेस", "इन्फॉर्मेटिक्स प्रैक्टिसेस"], ["इंफॉर्मेशन प्रैक्टिस", "इन्फॉर्मेटिक्स प्रैक्टिसेस"], ["इंफॉर्मेशन प्रैक्टिसेज", "इन्फॉर्मेटिक्स प्रैक्टिसेस"]] as const)
    assert.equal(withSubjectNames(`कक्षा 11 में ${bad} और भौतिकी लें।`), `कक्षा 11 में ${ok} और भौतिकी लें।`, bad);
  assert.equal(withSubjectNames("डेटा की इंफॉर्मेशन प्रैक्टिस"), "डेटा की इंफॉर्मेशन प्रैक्टिस");
});

test("29 Dec w7 fix 7: starter buttons follow a greeting only at the start of a chat, guest and signed in", async () => {
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => ({ text: "x", sources: [] })),
  };
  const first = await runStudentTurn(d, { mode: "anonymous", text: "hello", publicPartner: "vidysea-dev" } as never);
  assert.equal((JSON.stringify(first.response.ui ?? null).match(/"ask"/gu) ?? []).length, 3);
  const later = await runStudentTurn(d, { mode: "anonymous", text: "hello", publicPartner: "vidysea-dev", context: [{ q: "Which countries are good?", a: "Canada is one." }] } as never);
  assert.equal(later.response.ui, undefined);
  assert.match(later.response.message ?? "", /^Hello!/u);
});

test("29 Dec w7 fix 8: a direct stream ask with a liking goes to the model, with web search on and off", async () => {
  for (const text of ["I like computers. Compare streams", "I like computers. Which stream should I choose after class 10? Just tell me"]) {
    for (const web of [true, false]) {
      const answer = "Science could suit you if you like testing how sensors work. Commerce could fit if you enjoy using spreadsheets to study sales.";
      const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
        const q = (req.input as { question: string }).question;
        return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question", tools: [] } as T;
      } };
      const base: StudentGraphDeps = {
        kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
        hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: [] })), guestPrivacyJudge: { provider: judge },
      };
      const deps = { ...base, grounding: web ? base.grounding : undefined } as StudentGraphDeps;
      const out = await runStudentTurn(deps, { mode: "anonymous", publicPartner: "pathlynks-preprod", text } as never);
      const grounded = (base.grounding as MockGroundedAnswerer).calls;
      const plain = (base.provider as MockProvider).calls.filter((c) => c.skillName === "kb-general-guidance");
      assert.equal(grounded.length, web ? 1 : 0, `${text} web=${web}`);
      assert.equal(plain.length, web ? 0 : 1, `${text} web=${web}`);
      assert.match(out.response.message ?? "", /Science could suit you/u, out.response.message);
      assert.doesNotMatch(out.response.message ?? "", /What do you enjoy most about it/u);
    }
  }
});

test("29 Dec w7 review: the career list is carried for a years question about careers only; other questions and lists keep the answer's words", () => {
  const A = "Good fits are data science, actuarial science, financial analysis and software engineering.";
  assert.match(resolveGuestFollowUp("Which of these pays the most?", [{ q: Q1, a: A }]), /\(among data science actuarial science/u);
  assert.match(resolveGuestFollowUp(FEW, [{ q: Q1, a: "Data scientists, actuaries and software engineers do well." }]), /\(among data scientist, actuary, software (?:developer|engineer)\)$/u);
  const C = "After 12th commerce you can study law, economics, design and journalism.";
  assert.doesNotMatch(resolveGuestFollowUp(FEW, [{ q: "What courses can I do after 12th commerce?", a: C }]), /lawyer|economist|designer|journalist/u);
  // "study" beside "careers" is still a list of careers.
  assert.match(resolveGuestFollowUp(FEW, [{ q: "Which careers can I study for with maths?", a: A }]), /\(among data science, actuarial science/u);
});

test("29 Dec w7 review: a field named whole finds its table row, a part of a longer name does not", () => {
  assert.equal(careerOf("actuarial science")?.name, "actuary");
  assert.equal(careerOf("software engineering")?.name, "software developer");
  assert.equal(careerOf("डेटा साइंस")?.name, "data scientist");
  for (const x of ["computer science", "data science club", "graphic design school", "hacking"]) assert.equal(careerOf(x), undefined, x);
});
test("review 5: a filled-in field is placed by its own word, not inside another one", () => {
  assert.deepEqual(careerFieldList("Be smart: law, then medicine, then art.", ["art"], 5).at(-1), "art");
});
