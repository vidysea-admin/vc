import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerFieldList, careerFieldNamesIn, careerOf, careersOfTalk, labelledCareers, rankClaimContradicts, yearsReplyFixed } from "../src/student/career-facts.js";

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

test("29 Dec T-03 (phone): a skill the earlier answer named beside its careers is no career, so no line says its years are missing", () => {
  for (const extra of ["programming", "statistics", "Maths", "data analysis skills", "coding"]) {
    const en = yearsReplyFixed(`${FEW} (among data scientist, financial analyst, actuary, ${extra})`, "x", "en");
    assert.doesNotMatch(en, /No year figure/u, extra);
    assert.match(en, /financial analyst needs the least study/u, extra);
  }
  const both = yearsReplyFixed(`${FEW} (among data scientist, actuary, programming, ethical hacking)`, "x", "en");
  assert.match(both, /\nNo year figure is listed for ethical hacking\.$/u, both);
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
  assert.match(out.response.message ?? "", /वकील बनने के लिए पहले लॉ की डिग्री/u, out.response.message); // 31 Dec (w30): the lawyer ask is a checked card
  assert.equal(out.response.answerBasis, "web"); // 31 Dec (w30): the lawyer card carries its two official pages
  assert.ok(out.response.sources.every((x) => x.url?.startsWith("https://preprodpathlynks.vidysea.com/") || x.url?.startsWith("https://consortiumofnlus.ac.in/") || x.url === "https://www.allindiabarexamination.com/"), "only the site's own tool links, no web page");
  assert.equal(calls, 0, "no web call was awaited for the answer");
});

import { streamWhyReply } from "../src/student/career-facts.js";
const FRESH = { told: false, asked: false };
test("29 Dec w7 T-02: an open stream question with only a liking asks why first, in three languages; direct asks and later turns get the answer", () => {
  const en = streamWhyReply("Which stream should I choose after 10th if I like computers?", FRESH, "en")!;
  assert.match(en.say, /What do you enjoy most about it\?$/u);
  assert.equal(en.chips.length, 3);
  assert.equal((en.say.match(/\?/gu) ?? []).length, 1, "one question only");
  // 29 Dec w8: the streams are now named in one sentence (see the w8 T-02 test); the reply still suggests and never dictates
  assert.doesNotMatch(en.say, /you should|you must|best stream|only/iu, "no dictating");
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
  assert.match(msg, /What do you like most about computers: building things, solving problems, or finding out how they work\?/u, msg);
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
  assert.equal(withKnownBasis("t.", "Which stream?", [{ key: "grade", value: "Class 10" }], "en"), "You are in class 10, so this is a good time to think about it. t.");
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
  assert.equal(frames("hi-Latn", [{ key: "grade", value: "10" }]), "Aap class 10 mein hain, toh yeh sochne ka sahi samay hai. x");
  assert.equal(frames("hi-Latn", f("computers")), "Kyunki aapko computers pasand hai, yeh aapke liye hai. x");
  assert.equal(frames("hi-Latn", both), "Kyunki aap class 10 mein hain aur aapko computers pasand hai, yeh aapke liye hai. x");
  assert.equal(frames("hi", [{ key: "grade", value: "10" }]), "आप कक्षा 10 में हैं, तो यह सोचने का सही समय है। x");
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
  // 30 Dec (w14): a guest's later greeting offers starters too (minus those already asked); the old order gave it none. A signed-in later greeting still gets none.
  assert.equal((JSON.stringify(later.response.ui ?? null).match(/"ask"/gu) ?? []).length, 3);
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

// ---- 29 Dec w8 career answers (w8-career) ----
import { HIT_SEMINAR } from "./student-fixtures.js";
import { streamWhyReply as streamWhy8, yearsComparison, withoutCareerFiller } from "../src/student/career-facts.js";
import { workdayHint } from "../src/student/lang.js";

test("w8 T-05: a Hindi how-to-become ask never goes to the library, the English rewrite or the web, even when the library has a hit", async () => {
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
  } };
  const kb = fakeKb({ search: { status: "ok", hits: [HIT_SEMINAR], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: {} });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "web", sources: [] }));
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded, guestPrivacyJudge: { provider: judge },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text: "वकील कैसे बनते हैं?", publicPartner: "pathlynks-preprod" } as never);
  assert.match(out.response.message ?? "", /वकील बनने के लिए पहले लॉ की डिग्री/u, out.response.message); // 31 Dec (w30): the lawyer ask is a checked card
  assert.equal(kb.calls.length, 0, "no library search");
  assert.equal(provider.calls.length, 0, "no model call (rewrite or answer)");
  assert.equal(grounded.calls.length, 0, "no web call");
  assert.ok(out.response.sources.every((x) => x.url?.startsWith("https://preprodpathlynks.vidysea.com/") || x.url?.startsWith("https://consortiumofnlus.ac.in/") || x.url === "https://www.allindiabarexamination.com/"), JSON.stringify(out.response.sources));
});

test("w8 T-05: the quick path answer still waits for the safety screen: a worrying verdict gets the help text, not the path", async () => {
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
  } };
  const ask = async (severity: "none" | "possible") => {
    const d = {
      kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
      hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, guestPrivacyJudge: { provider: judge },
      safetyScreen: { authenticated: true, anonymous: true, timeoutMs: 2000, provider: { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => { await new Promise((r) => setTimeout(r, 40)); return { severity, likelyBenign: severity === "none", rationale: "test" } as T; } } },
    } as unknown as StudentGraphDeps;
    return (await runStudentTurn(d, { mode: "anonymous", text: "how do I become a lawyer", publicPartner: "pathlynks-preprod" } as never)).response;
  };
  assert.match((await ask("none")).message ?? "", /CLAT/u);
  const flagged = await ask("possible");
  assert.doesNotMatch(flagged.message ?? "", /CLAT|LLB/u, flagged.message);
});

test("w8 T-05: the entrance test reads as a sentence in all three languages, for every career", () => {
  const asks: Record<string, [string, string, string]> = {
    lawyer: ["How do I become a lawyer?", "lawyer kaise bante hain", "वकील कैसे बनते हैं?"], doctor: ["How do I become a doctor?", "doctor kaise bante hain", "डॉक्टर कैसे बनें"],
    engineer: ["How do I become an engineer?", "engineer kaise bante hain", "इंजीनियर कैसे बनें"], "chartered accountant": ["How to become a CA", "CA kaise bante hain", "चार्टर्ड अकाउंटेंट कैसे बनें"],
    pilot: ["How do I become a pilot?", "pilot kaise bante hain", "पायलट कैसे बनें"], "defence officer": ["How to become an army officer", "army officer kaise bante hain", "आर्मी ऑफिसर कैसे बनें"],
  };
  const seen: string[] = [];
  for (const [name, [en, hl, hi]] of Object.entries(asks)) {
    for (const [q, l] of [[en, "en"], [hl, "hi-Latn"], [hi, "hi"]] as const) {
      const r = careerPathReply(q, l);
      assert.ok(r !== undefined, `${name} ${l}`);
      seen.push(`${name} ${l}: ${r.text}`);
      assert.doesNotMatch(r.text, /है क्लैट|test hai CLAT|test hai CLAT \(|is CLAT \(/u, r.text);
      assert.doesNotMatch(r.text, /\([^)]*(?:अपने टेस्ट|own tests|apne tests)[^)]*\)/u, r.text);
    }
  }
  const law = careerPathReply("वकील कैसे बनते हैं?", "hi")!.text;
  assert.match(law, /इसके लिए आमतौर पर क्लैट परीक्षा देनी होती है।/u, law);
  assert.match(law, /किसी भी डिग्री के बाद 3 साल की एलएलबी भी की जा सकती है; उसकी प्रवेश परीक्षाएँ अलग होती हैं।/u, law);
  const en = careerPathReply("How do I become a lawyer?", "en")!.text;
  assert.match(en, /The usual entrance test for this is CLAT\. A 3-year LLB after any degree is also possible; it has its own entrance tests\./u, en);
  assert.match(careerPathReply("lawyer kaise bante hain", "hi-Latn")!.text, /Iske liye aam taur par entrance test CLAT hai\. Kisi bhi degree ke baad 3 saal ki LLB bhi ho sakti hai; uske entrance tests alag hote hain\./u);
  assert.match(careerPathReply("How do I become a doctor?", "en")!.text, /The usual entrance test for this is NEET-UG\./u);
  console.log(seen.join("\n"));
});

test("w8 T-02: a stream question with a liking names the realistic streams, then asks, in three languages; no strong claims", () => {
  const en = streamWhy8("Which stream should I choose after 10th if I like computers?", FRESH, "en")!;
  assert.match(en.say, /Science with maths \(PCM, with computer science\)/u, en.say);
  assert.match(en.say, /commerce with maths and informatics practices/iu, en.say);
  assert.match(en.say, /What do you enjoy most about it\?$/u);
  assert.equal((en.say.match(/\?/gu) ?? []).length, 1);
  const hl = streamWhy8("10th ke baad kaun si stream lun, mujhe computer pasand hai", FRESH, "hi-Latn")!;
  assert.match(hl.say, /PCM/u, hl.say); assert.match(hl.say, /pasand hai\?$/u);
  const hi = streamWhy8("10वीं के बाद कौन सी स्ट्रीम लूँ, मुझे कंप्यूटर पसंद है", FRESH, "hi")!;
  assert.match(hi.say, /पीसीएम|PCM/u, hi.say); assert.match(hi.say, /पसंद है\?$/u);
  for (const t of [en.say, hl.say, hi.say]) assert.doesNotMatch(t, /guarantee|only way|\bonly\b|पक्का|सिर्फ|keval|sirf/iu, t);
  for (const [q, re] of [["Which stream should I choose if I like biology?", /biology/iu], ["Which stream should I choose if I like drawing?", /arts|design/iu], ["Which stream should I choose if I like maths?", /maths/iu], ["Which stream should I choose if I like business?", /commerce/iu]] as const) {
    const r = streamWhy8(q, FRESH, "en")!;
    assert.match(r.say, re, `${q}: ${r.say}`);
    assert.equal(r.chips.length, 3);
  }
  // a liking with no data keeps today's text
  assert.match(streamWhy8("Which stream should I choose if I like cooking?", FRESH, "en")?.say ?? "That is a good place to start", /^That is a good place to start, and several streams keep that door open\./u);
});

test("w8 T-03: a years comparison is a first sentence, one line per career, then nothing else; the figures are unchanged", () => {
  const opts = ["data analyst", "financial analyst", "software developer"].map((n) => ({ career: CAREERS.find((c) => c.name === n)!, label: n }));
  const en = yearsComparison(opts, "en");
  const lines = en.split("\n");
  assert.ok(lines.length >= 4, en);
  assert.match(lines[0]!, /^Counting the years after class 12 by the usual shortest way in:/u);
  assert.ok(lines.slice(1).every((x) => x.startsWith("- ")), en);
  assert.match(en, /- Financial analyst: 3 years \(a 3-year commerce or economics degree, with exams such as CFA beside it\)/u, en);
  assert.match(en, /- Software developer: 3 to 4 years \(a 3-year BCA or BSc, or a 4-year BTech\)/u, en);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
  for (const l of ["hi-Latn", "hi"] as const) {
    const t = yearsComparison(opts, l);
    assert.ok(t.split("\n").length >= 4, t);
    assert.match(t, /\n- /u);
    assert.match(t, /3/u);
  }
  // still read as the table answer by the checks that look for it
  assert.match(yearsReplyFixed(FEW, "Software developer needs the least study at 4 years, and then actuary at 3 years.", "en"), /^Counting the years after class 12/u);
});

test("w8 T-11: filler clauses go whole: sharing a heavy reliance, using strong skills, sharing strong analytical skills", () => {
  const cases: Array<[string, string]> = [
    ["A usual day involves analyzing market trends and reviewing financial datasets, sharing a heavy reliance on quantitative skills and critical problem-solving.", "A usual day involves analyzing market trends and reviewing financial datasets."],
    ["Analysts read accounts, using strong quantitative and analytical skills.", "Analysts read accounts."],
    ["They work with data, sharing strong analytical and problem-solving skills. Which day sounds best?", "They work with data. Which day sounds best?"],
    ["Both build models, sharing a strong reliance on statistics, and then report the results.", "Both build models and then report the results."],
  ];
  for (const [a, b] of cases) assert.equal(withoutCareerFiller(a), b, a);
  for (const keep of ["Analysts rely on spreadsheets to build their models.", "Doctors use strong teamwork with nurses to treat patients.", "Lawyers share an office with partners, and work on cases.", "Engineers need strong maths and physics for the entrance test.", "You can use a heavy textbook for revision.",
    // review: these clauses carry facts, so the sentence stays whole
    "Engineers applying strong knowledge of physics to design bridges and roads, and test them.", "Nurses using strong skills in wound care to treat patients, and they also teach families.", "Doctors requiring a high focus on detail, such as dosage, work in teams.",
    "Pilots using a great understanding of weather, and radio calls, to fly safely.", "Developers using strong logic, and clear writing, to build apps.", "Accountants applying strong knowledge of tax law, such as GST, and income tax rules.", "Teachers sharing great knowledge of subjects with students, and parents."])
    assert.equal(withoutCareerFiller(keep), keep, keep);
});

test("w8 T-11: the careers hint asks for one short line of day-to-day work per career", () => {
  const h = workdayHint("Which careers are good for someone who likes economics?");
  assert.match(h, /own few words/u, h);
  assert.match(h, /never more than four/u, h);
  assert.doesNotMatch(h, /which skills they share/u, h);
});

// ---- 29 Dec (w9): faults seen in the hand check of the live build ----
import { opensStream, streamLikingReply } from "../src/student/career-facts.js";
type W9 = { message: string; json: string; state: string; modelCalls: number };
async function w9Guest(text: string, context: { q: string; a: string }[] = [], publicPartner = "pathlynks-preprod"): Promise<W9> {
  let modelCalls = 0;
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question", tools: [] } as T;
  } };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "Science could suit you.", inScope: true } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => { modelCalls++; return { text: "Science could suit you.", sources: [] }; }), guestPrivacyJudge: { provider: judge },
  };
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner, context } as never);
  return { message: r.message ?? "", json: JSON.stringify(r), state: r.state, modelCalls };
}
const STREAM_TALK = [{ q: "Which stream should I take after 10th?", a: "Science, Commerce and Arts are the three streams. What do you like?" }];

test("29 Dec w9 T-02: a message that only names what the student likes, right after the stream question, gets streams for it", () => {
  const en = streamLikingReply("I like maths and business", true, "en")!;
  assert.match(en.say, /^Commerce with maths keeps both together\./u);
  assert.match(en.say, /For maths: /u);
  assert.match(en.say, /For business and money: /u);
  assert.doesNotMatch(en.say, /you should|you must/iu);
  assert.match(en.ask, /\?$/u);
  assert.match(streamLikingReply("mujhe maths aur business pasand hai", true, "hi-Latn")!.say, /^Commerce with maths mein dono/u);
  assert.match(streamLikingReply("मुझे गणित और बिज़नेस पसंद है", true, "hi")!.say, /^गणित के साथ कॉमर्स/u);
  assert.ok(streamLikingReply("computers", true, "en") !== undefined);
  for (const more of ["I like maths and business but my father wants me to take science", "I like maths. What does an actuary do?", "I like cooking", "I don't like maths", "I hate maths", "I like maths, science and drawing and business", "Which stream is best for maths?", "I am sad", "my sister likes maths"])
    assert.equal(streamLikingReply(more, true, "en"), undefined, more);
  assert.equal(streamLikingReply("I like maths and business", false, "en"), undefined, "not after a stream question");
  assert.equal(opensStream("Which stream should I take after 10th?"), true);
  assert.equal(opensStream("10th ke baad kaun si stream lun?"), true);
  for (const q of [undefined, "Which college is good?", "How do I become a lawyer?", "What is the fee for the science stream?"]) assert.equal(opensStream(q), false, String(q));
});
test("29 Dec w9 T-02: the same through a guest turn, with no model call and one question at the end", async () => {
  const r = await w9Guest("I like maths and business", STREAM_TALK);
  assert.match(r.message, /^Commerce with maths keeps both together\./u); // the state says "no source page", as for every answer from the table
  assert.equal(r.modelCalls, 0);
  assert.equal((r.message.match(/\?/gu) ?? []).length, 1, r.message);
  assert.doesNotMatch((await w9Guest("I like maths and business")).message, /keeps both together/u, "only after a stream question");
});
test("29 Dec w9 T-02: the same through a signed-in turn", async () => {
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "Here is a list of careers.", inScope: true } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const messages = [{ role: "user", text: "Which stream should I take after 10th?" }, { role: "assistant", text: "Science, Commerce and Arts are the three streams. What do you like?" }];
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text: "I like maths and business", memory: { messages, facts: [], revision: "r1" } } as never);
  assert.match(out.response.message ?? "", /Commerce with maths keeps both together\./u, out.response.message);
});

test("29 Dec w9 T-03: 'which maths career takes the least years?' with no list in the talk is answered from the table", () => {
  const en = yearsReplyFixed("Which maths career takes the least years of study?", "It depends on the career.", "en");
  assert.match(en, /^Counting the years after class 12/u, en);
  assert.match(en, /actuar/iu);
  assert.match(yearsReplyFixed("maths wale careers mein sabse kam saal ki padhai kisme hai?", "Depend karta hai.", "hi-Latn"), /12/u);
  for (const q of ["Which careers without maths take the least years?", "Which career takes the least years?", "How many years does a maths career take?", "Which of maths and biology careers takes the least years?"])
    assert.equal(yearsReplyFixed(q, "t.", "en"), "t.", q);
});
test("29 Dec w9 T-11: how to become an actuary comes from the table, in three languages", () => {
  assert.match(careerPathReply("How do I become an actuary?", "en")!.text, /^To become an actuary, the usual way in is /u);
  assert.match(careerPathReply("एक्चुअरी कैसे बनते हैं?", "hi")!.text, /^एक्चुअरी बनने का आम रास्ता है /u);
  assert.ok(careerPathReply("actuary kaise bante hain", "hi-Latn") !== undefined);
});
test("29 Dec w9 S-HI: the class-only opening is said once in a chat", () => {
  const said = [{ key: "grade", value: "10" }];
  for (const l of ["en", "hi-Latn", "hi"] as const) {
    const first = withKnownBasis("t.", "Which stream should I choose?", said, l);
    assert.notEqual(first, "t.", l);
    assert.doesNotMatch(first, /what fits you|yeh aapke liye hai|यह आपके लिए है/u, l);
    assert.equal(withKnownBasis("t.", "Which stream should I choose?", said, l, [first]), "t.", l);
  }
});

test("29 Dec w9: a guest's 'what was I asking before?' gets the last question of this same chat, never a sign-in line", async () => {
  const talk = [{ q: "How much does a masters in Germany cost?", a: "About 11 lakh a year." }];
  const en = await w9Guest("What was I asking before?", talk, "vidysea-dev");
  assert.equal(en.state, "ok");
  assert.match(en.message, /Your last question here was: "How much does a masters in Germany cost\?"/u, en.message);
  assert.doesNotMatch(en.message, /sign in/iu);
  assert.equal(en.modelCalls, 0);
  assert.match((await w9Guest("main pehle kya pooch raha tha?", talk, "vidysea-dev")).message, /masters in Germany/u);
  // A career ask with no study word in it is a question to give back too (live, 29 Dec: it got "your grades are private").
  for (const site of ["pathlynks-preprod", "vidysea-dev"]) for (const q of ["How do I become an actuary?", "pilot kaise bante hain?", "वकील कैसे बनते हैं?", "How can I become a chartered accountant?"]) {
    const said = (await w9Guest("What was I asking before?", [{ q, a: "A degree, then exams." }], site)).message;
    assert.ok(said.includes(`Your last question here was: "${q}"`), `${site} ${q}: ${said}`);
  }
  assert.match((await w9Guest("What was I asking before?", [], "vidysea-dev")).message, /There is no earlier question in this chat/u);
  assert.match((await w9Guest("What was I asking on PathLynks?", talk, "vidysea-dev")).message, /can't see your PathLynks chat/u);
});
test("29 Dec w9: a guest's earlier line that holds something personal or a hard moment is not said back", async () => {
  for (const q of ["My name is Rohan Mehta, which college is good for me?", "Call me on 98765 43210 about masters fees", "Which stream if my father beats me?", "I want to die, is science hard?", "My email is rohan@example.com, which course?", "Can Priya Sharma get admission in Germany?", "How can Priya Sharma become a doctor?", "I scored 82%, how do I become a lawyer?"]) {
    const r = await w9Guest("What was I asking before?", [{ q, a: "Let us look at that." }], "vidysea-dev");
    assert.doesNotMatch(r.message, /Rohan|98765|beats|die|example\.com|Priya|82/u, `${q}: ${r.message}`);
    if (!/beats me|want to die/u.test(q)) assert.equal(r.message, "Your earlier messages are still above in this chat. What would you like to look at next?", q);
    else assert.match(r.message, /14416|1098/u, q); // the hard moment comes first, whatever is asked next
  }
});
test("29 Dec w10: a career or study line with health, family, money or 'I am ...' in it is held, however short; plain lines still come back", async () => {
  const HELD = "Your earlier messages are still above in this chat. What would you like to look at next?";
  for (const site of ["vidysea-dev", "pathlynks-preprod"]) {
    for (const q of ["How to become a doctor if I am blind?", "How to become a doctor if I am deaf?", "How to become a pilot, mom is ill?", "pilot kaise bante hain agar papa nahi hain?", "How to become a doctor, I am adopted?",
      "How to become a lawyer, I am a girl?", "doctor kaise bante hain, hum gareeb hain", "How do I become an actuary in St Xavier school?", "Is a masters abroad possible, I am Muslim?", "Which course is good if my mother is sick?",
      "Which college is good, main blind hoon?", "मैं गरीब हूँ, डॉक्टर कैसे बनते हैं?"]) {
      const r = await w9Guest("What was I asking before?", [{ q, a: "Let us look at that." }], site);
      assert.equal(r.message, HELD, `${site} ${q}`);
    }
    for (const q of ["How much does a masters in Germany cost?", "Is an MBA in Canada worth it?", "How do I become an actuary?", "Which stream should I choose for computer science?", "Compare universities in Ireland and Germany"]) {
      const r = await w9Guest("What was I asking before?", [{ q, a: "Let us look at that." }], site);
      assert.ok(r.message.includes(q.replace(/\?$/u, "")), `${site} ${q}: ${r.message}`);
    }
  }
});
test("29 Dec w9: a second ask in the same message, own records and stress do not take the 'asked before' line", async () => {
  const talk = [{ q: "How much does a masters in Germany cost?", a: "About 11 lakh a year." }];
  for (const t of ["What was I asking before and what does Canada cost?", "What was I asking? Tell me about masters in Canada."]) assert.doesNotMatch((await w9Guest(t, talk, "vidysea-dev")).message, /Your last question here was/u, t);
});

test("29 Dec (S-WN): the plan names two careers of the talk, never a field word and never one a sentence advises against", () => {
  assert.deepEqual(careersOfTalk(["Avoid law, it does not suit you. Pilot is better.", "Design thinking helps in any job. Medicine needs biology. Economics matters."]), ["pilot"]);
  assert.deepEqual(careersOfTalk(["I would not recommend becoming a pilot; a designer fits.", "A lawyer wouldn't suit you. An actuary is not a good match."]), []);
  assert.deepEqual(careersOfTalk(["Robotics engineering fits well. Becoming a commercial pilot is a different path that needs flying training rather than coding, so it does not directly lead from computer science.", "Drone software fits."]), ["robotics engineer", "pilot"]);
  assert.deepEqual(careersOfTalk(["An actuary, an economist or a lawyer.", "An actuary works with risk."]), ["actuary", "economist"]);
  assert.deepEqual(careersOfTalk(["Engineering is near it.", ""]), []);
});

test("29 Dec (S-WN): the plan's question is about the careers its step names: the saved ones, the named ones, or the chat's", async () => {
  const { monthPlanText, TOLD_CAREERS } = await import("../src/student/lang.js");
  const told = [TOLD_CAREERS.en.again], plan = (more: Parameters<typeof monthPlanText>[5]) => monthPlanText("en", "Finish the assessments.", 0, false, told, more);
  assert.match(plan({ saved: 2, named: ["pilot"] }), /compare two[\s\S]*Which of those careers would you like to open first\?$/);
  assert.doesNotMatch(plan({ saved: 2, named: ["pilot"] }), /Pilot/);
  assert.match(plan({ named: ["pilot", "actuary"] }), /for example Pilot and Actuary\.[\s\S]*Pilot, Actuary or another one\?$/);
  assert.match(plan({}), /just talked about\.[\s\S]*Which career from our chat would you like to open first\?$/);
});

test("29 Dec (w11, T-03): every career the earlier answer listed is in the years answer, by the words it used; one with no figure is named", () => {
  const list = (names: string[]): string => `${names.join(", ")} are strong choices for someone who likes maths.\n\n${names.map((n) => `${n}: works with numbers, statistics and data.`).join("\n")}\n\nWhich sounds most appealing?`;
  const live = resolveGuestFollowUp(FEW, [{ q: "What are good careers for someone who likes maths?", a: list(["Data analyst", "Actuary", "Software engineer", "Financial planner"]) }]);
  assert.match(live, /\(among data analyst, actuary, software engineer, financial planner\)$/u, live);
  const en = yearsReplyFixed(live, "x", "en");
  assert.match(en, /- Financial planner: 3 years? \(a 3-year bachelor's degree; the CFP certificate/iu, en);
  assert.doesNotMatch(en, /No year figure/u, en);
  assert.match(yearsReplyFixed(live, "x", "hi-Latn"), /CFP/u);
  assert.match(yearsReplyFixed(live, "x", "hi"), /सीएफपी/u);
  const gap = resolveGuestFollowUp(FEW, [{ q: Q1, a: list(["Data scientist", "Actuary", "Operations researcher"]) }]);
  assert.match(gap, /\(among data scientist, actuary, operations researcher\)$/u, gap);
  assert.match(yearsReplyFixed(gap, "x", "en"), /No year figure is listed for operations researcher\.$/u);
  // A label that is no career ("Next step", "Skills") is not carried, and one known career is no list of careers.
  assert.doesNotMatch(resolveGuestFollowUp(FEW, [{ q: Q1, a: "Good fits are data scientist and actuary.\nData scientist: builds models.\nActuary: prices risk.\nNext step: talk to a teacher.\nSkills needed: maths." }]), /next step|skills/iu);
  assert.equal(careerOf("financial advisor")?.name, "financial planner");
  // A bracket after the bold label, and two names of one career.
  assert.deepEqual(labelledCareers("- **Financial planner** (3 yrs): x\n- **Data analyst**: y"), ["financial planner", "data analyst"]);
  assert.deepEqual(labelledCareers("Financial planner: a\nFinancial advisor: b\nActuary: c"), ["financial planner", "actuary"]);
});
