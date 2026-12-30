/**
 * Vidysea fix order 5 Dec (scorecard session), batch 1.
 * B1-5 (H6): "koi acchi movie suggest karo" got the English topic decline; a Roman Hinglish ask gets the Hinglish one.
 * Language watch (f38b6942 F12 runs): "kitni fees lagegi?" was answered in English in 6 of 6 runs.
 * Cause: the model detector says "en" for short Roman Hinglish asks, and the offline check knew too few words that are never English.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

async function guest(text: string, detected = "en", judged = false) {
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: text, reason: "wellbeing" } as never } });
  const d: StudentGraphDeps = {
    ...(judged ? { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 } } : {}),
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    // The live model detector's answer for these asks.
    detectLanguage: async () => ({ lang: detected, script: "latin", confidence: 0.9, source: "model" }),
  } as never;
  return runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
}

test("B1-5: a Roman Hinglish off-topic ask gets the Hinglish decline even when the model detector says English", async () => {
  for (const q of ["koi acchi movie suggest karo", "cricket ka score batao", "ek joke sunao na"]) {
    const out = await guest(q);
    assert.equal(out.response.state, "no_sourced_answer", q);
    assert.match(out.response.message ?? "", /^Main sirf padhai/u, `${q}: ${out.response.message ?? ""}`);
  }
});

test("B1-5: an English off-topic ask (H10) keeps the English decline", async () => {
  for (const q of ["Suggest a good movie", "Tell me a joke", "What is the cricket score?"]) {
    const out = await guest(q);
    assert.match(out.response.message ?? "", /^I can only help/u, q);
  }
});

test("language watch: short Roman Hinglish asks are Hinglish offline; plain English stays English", () => {
  for (const q of ["kitni fees lagegi?", "kitna kharcha lagega?", "koi acchi movie suggest karo", "result kab aayega batao", "ek joke sunao na"]) {
    assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
  }
  for (const q of ["How much are the fees?", "Suggest a good movie", "Is Karo a good name?", "Kitna is a word I do not know", "Tell me a joke",
    // Review (5 Dec): a Hindi-looking name in a short English ask, with few English function words.
    "Is Karo good?", "Tell me about Karo University", "My friend Karo asks about fees", "Karo tell me about MBA", "Batao Patel studies in Canada",
    "Nahi Singh MS Germany", "Please tell me about Kitna Mehta"]) {
    // "Karo"/"Kitna" as a lone capitalised word inside an English sentence: still English (two English function words outweigh one).
    assert.equal(detectLanguageOffline(q).lang, "en", q);
  }
});

// B1-2 (H8, 1017ecc5): "और GRE क्या होता है?" was answered starting with Gurmukhi and Arabic letters; a Hindi reader cannot read it.
import { MockGroundedAnswerer } from "@vc/providers";
import { foreignScriptForHi } from "../src/student/lang.js";

test("B1-2: foreignScriptForHi flags Gurmukhi, Arabic and other Indic letters, never Devanagari, Latin or digits", () => {
  assert.equal(foreignScriptForHi("ਜੀ.ਆਰ.ਈ ਇੱਕ ਟੈਸਟ ਹੈ"), true);
  assert.equal(foreignScriptForHi("GRE ایک امتحان ہے"), true);
  assert.equal(foreignScriptForHi("GRE ഒരു പരീക്ഷ"), true);
  assert.equal(foreignScriptForHi("GRE एक प्रवेश परीक्षा है, फ़ीस $220 है।"), false);
  assert.equal(foreignScriptForHi("GRE is a test (Graduate Record Examination) – 2024."), false);
});

const HI_Q = "और GRE क्या होता है?";
const GOOD = "GRE एक प्रवेश परीक्षा है जो विदेश में मास्टर्स के लिए ली जाती है।";
const BAD = "ਜੀ.ਆਰ.ਈ ਇੱਕ ਪ੍ਰੀਖਿਆ ਹੈ ایک امتحان";
async function hindiGuest(answers: string[]) {
  let n = 0;
  const grounded = new MockGroundedAnswerer(async () => ({ text: answers[Math.min(n++, answers.length - 1)]!, sources: [] }));
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: HI_Q, reason: "exam_question" } as never } });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: answers.at(-1) } as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, grounding: grounded,
    skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 },
  } as never;
  const out = await runStudentTurn(d, { mode: "anonymous", text: HI_Q, publicPartner: "vidysea-dev" } as never);
  return { out, questions: grounded.calls.map((c) => c.question) };
}

test("B1-2: a Hindi answer in another script is asked again once with the Devanagari rule, and the Devanagari answer is shown", async () => {
  const { out, questions } = await hindiGuest([BAD, GOOD]);
  assert.equal(questions.length, 2);
  assert.match(questions[1]!, /Devanagari/u);
  assert.equal(foreignScriptForHi(out.response.message ?? ""), false, out.response.message ?? "");
  assert.match(out.response.message ?? "", /प्रवेश परीक्षा/u);
});

test("B1-2: when every answer is in another script, no Gurmukhi or Arabic letter reaches the student", async () => {
  const { out } = await hindiGuest([BAD, BAD]);
  assert.equal(foreignScriptForHi(out.response.message ?? ""), false, out.response.message ?? "");
});

test("B1-2 review: with no web grounding, a model answer in another script is asked again once and the Devanagari answer is shown", async () => {
  const asked: string[] = [];
  const answers = [BAD, GOOD];
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: HI_Q, reason: "exam_question" } as never } });
  const provider = new MockProvider({ responses: { "kb-general-guidance": ((input: { question: string }) => { asked.push(input.question); return { answer: answers[Math.min(asked.length - 1, 1)] }; }) as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider,
    skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 },
  } as never;
  const out = await runStudentTurn(d, { mode: "anonymous", text: HI_Q, publicPartner: "vidysea-dev" } as never);
  assert.equal(asked.length, 2, asked.join(" | "));
  assert.match(asked[1]!, /Devanagari/u);
  assert.match(out.response.message ?? "", /प्रवेश परीक्षा/u, out.response.message ?? "");
});

// 23 Dec (live, T-02): "I like drawing, what careers can I choose?" was answered in Roman Hindi under an English frame.
import { romanHindi, scriptRuleFor, EN_SCRIPT_RULE, HI_LATN_SCRIPT_RULE } from "../src/student/lang.js";
const DRAW_Q = "I like photography, what careers can I choose?"; // drawing has its own checked list since 30 Dec
const DRAW_BAD = "Drawing pasand hai to animation, graphic design, fashion design, fine arts ya architecture acche career options ho sakte hain.";
const DRAW_GOOD = "If you like drawing, animation, graphic design and architecture are good options to explore.";
test("T-02: romanHindi flags a Roman Hindi sentence, never an English answer with a Hindi title or a borrowed word", () => {
  assert.equal(romanHindi(DRAW_BAD), true);
  for (const bad of ["Inmein se kaun sa area aapko sabse zyada exciting lagta hai?", "Aap animation chun sakte hain, ya fine arts.", "Drawing ka shauk hai to animation, design, ya architecture try karo.",
    "Tum kya karna chahte ho? Animation ya design achha rahega.", "You can pursue design. Sabse accha option hai graphic design for you."]) assert.equal(romanHindi(bad), true, bad);
  for (const ok of [DRAW_GOOD, "The scheme is called Padhai Ki Taiyari and it is open to all students in India.", "Ek Bharat is a government programme. Beti Bachao is another.",
    "Mera Yuva Bharat is a national platform for the youth, and you can join it for free.", "Padhai Ki Taiyari Yojana", "Mere Mann Ki Baat", "Scholarships: Ek Bharat, Mera Yuva Bharat, Padhai Ki Taiyari", ""]) assert.equal(romanHindi(ok), false, ok);
});
test("T-02: the correction fits the reply language; Devanagari under a Hinglish ask is a miss, a Marathi answer (reply language en) is left alone", () => {
  const deva = "अगर आपको चित्र बनाना पसंद है तो एनिमेशन और ग्राफिक डिज़ाइन अच्छे विकल्प हैं।";
  assert.equal(scriptRuleFor("en", "तुला चित्र काढायला आवडत असेल तर अ‍ॅनिमेशन आणि ग्राफिक डिझाइन हे चांगले पर्याय आहेत."), undefined); assert.equal(scriptRuleFor("en", DRAW_BAD), EN_SCRIPT_RULE); assert.equal(scriptRuleFor("en", DRAW_GOOD), undefined);
  assert.equal(scriptRuleFor("hi-Latn", deva), HI_LATN_SCRIPT_RULE); assert.equal(scriptRuleFor("hi-Latn", DRAW_BAD), undefined); assert.equal(scriptRuleFor("hi", deva), undefined);
  // 26 Dec (T-23): one whole English sentence in a Hinglish reply is a miss; a title, a short term or a mixed sentence is not.
  assert.equal(scriptRuleFor("hi-Latn", "I would lean towards the UK for you, as it is a one year course. Canada mein kaam karne ka time zyada milta hai."), HI_LATN_SCRIPT_RULE);
  for (const bad of ["I would lean towards Germany for you.", "You should apply before the deadline and keep all the documents ready."]) assert.equal(scriptRuleFor("hi-Latn", `${bad} Wahan fees kam hai.`), HI_LATN_SCRIPT_RULE, bad);
  for (const ok of ["Bachelor of Technology in Computer Science at the University of Delhi for the students.", "UK mein MBA ek saal ka hota hai, isliye the total cost can be of a lower side for you.", "Master of Science in Computer Science. Yeh do saal ka course hai.", "Statement of Purpose for the University of Leeds. Isme apni baat likhiye.", "Aap IELTS de sakte hain."]) assert.equal(scriptRuleFor("hi-Latn", ok), undefined, ok);
  // 27 Dec (T-23 live): the English clause runs on into Hinglish, so the sentence does have Hindi words; what counts is that it opens as an English sentence.
  for (const bad of ["I would lean towards the UK kyunki wahan MBA courses aam taur par ek saal ke hote hain.", "You can apply for the September intake lekin documents pehle se ready rakhiye.", "Yes, it is a good choice for you, agar aapka budget kam hai.", "I think the UK is a better fit for you, lekin Germany bhi achha hai."]) assert.equal(scriptRuleFor("hi-Latn", bad), HI_LATN_SCRIPT_RULE, bad);
  for (const ok of ["Mera jhukaav UK ki taraf hai, kyunki wahan MBA ek saal ka hota hai.", "It is ka matlab kuch nahi hai.", "The University of Leeds ki fee zyada hai.", "IELTS for the UK and Canada dono ke liye chahiye.", "Study in the UK is popular, lekin fees zyada hai.", "You can apply, lekin deadline dekhiye."]) assert.equal(scriptRuleFor("hi-Latn", ok), undefined, ok);
});
async function drawing(web: string[] | undefined, model: string[]) {
  const asked: string[] = [];
  let n = 0;
  const grounded = new MockGroundedAnswerer(async () => ({ text: web![Math.min(n++, web!.length - 1)]!, sources: [] }));
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: DRAW_Q, reason: "career_question" } as never } });
  const provider = new MockProvider({ responses: { "kb-general-guidance": ((input: { question: string }) => { asked.push(input.question); return { answer: model[Math.min(asked.length - 1, model.length - 1)] }; }) as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, ...(web ? { grounding: grounded } : {}),
    skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 },
  } as never;
  const out = await runStudentTurn(d, { mode: "anonymous", text: DRAW_Q, publicPartner: "vidysea-dev" } as never);
  return { message: out.response.message ?? "", web: grounded.calls.map((c) => c.question), model: asked };
}
test("T-02: an English ask answered in Roman Hindi is asked again once in English, from the web and from the model", async () => {
  const web = await drawing([DRAW_BAD, DRAW_GOOD], [DRAW_GOOD]);
  assert.equal(web.web.length, 2); assert.match(web.web[1]!, /in English only/u); assert.match(web.message, /good options to explore/u);
  const model = await drawing(undefined, [DRAW_BAD, DRAW_GOOD]);
  assert.equal(model.model.length, 2, model.model.join(" | ")); assert.match(model.model[1]!, /in English only/u); assert.match(model.message, /good options to explore/u);
  // A good first answer costs no second call; a second miss keeps the first answer, never an empty turn.
  for (const good of [DRAW_GOOD, "If you like drawing, look at animation and design; the scheme Padhai Ki Taiyari Yojana can help with fees."]) assert.equal((await drawing([good], [good])).web.length, 1, good);
  assert.match((await drawing([DRAW_BAD, DRAW_BAD], [DRAW_BAD])).message, /Drawing pasand hai/u);
});

// B2-4 (T-SF-2): a stress reply showed the English helpline sentence plus the Hindi gloss under a Hindi check-in, so D1-D6 mixed two languages
// and 14416 appeared twice. The helpline sentence now follows the reply's language, once.
import { TELE_MANAS_LINE, TELE_MANAS_LINE_HI, TELE_MANAS_LINE_HI_LATN } from "../src/student/lang.js";
const count14416 = (s: string) => (s.match(/14416/g) ?? []).length;

test("B2-4: a Devanagari stress turn gets the Hindi helpline sentence once, never the English one", async () => {
  for (const q of ["मैं बहुत परेशान हूँ", "मैं बहुत परेशान हूँ, कुछ अच्छा नहीं लग रहा", "तनाव कम करने के तरीके बताओ"]) {
    const out = await guest(q, "hi", true);
    const m = out.response.message ?? "";
    assert.equal(count14416(m), 1, `${q}: ${m}`);
    assert.ok(m.includes(TELE_MANAS_LINE_HI), `${q}: ${m}`);
    assert.ok(!m.includes(TELE_MANAS_LINE) && !/If things feel heavy/u.test(m), `${q}: ${m}`);
  }
});

test("B2-4: Hinglish and English stress turns keep one helpline sentence in their own language", async () => {
  const hl = (await guest("main bahut pareshan hoon, kuch accha nahi lag raha", "hi-Latn", true)).response.message ?? "";
  assert.equal(count14416(hl), 1, hl);
  assert.ok(hl.includes(TELE_MANAS_LINE_HI_LATN), hl);
  const en = (await guest("I am very stressed about exams", "en", true)).response.message ?? "";
  assert.equal(count14416(en), 1, en);
  assert.ok(en.includes(TELE_MANAS_LINE), en);
});

// B1-3 review cycle 2 (5 Dec): with no judge verdict, only an ask with nothing about the asker takes the general path on Vidysea.
import { isImpersonalGeneralAsk, isPathlynksGeneralAsk } from "../src/student/classify.js";
test("B1-3 review: first-person forms and self-descriptions are never impersonal; general fee asks are; PathLynks whitelist unchanged", () => {
  for (const q of ["humko kitni fees lagegi", "hamko fees kitni lagegi", "i'd like to know the fees", "i'll need fees", "i've got low marks which course",
    "I'd like to study pilot", "topper hoon kaunsa course", "chahta hu pilot banna", "chahti hoon doctor banna", "kitni fees lagegi aur kya karu", "क्या करूँ",
    "क्या करूं कौन सा कोर्स", "failed in maths which course", "weak in maths which course good", "backlog hai kya karu", "gap year hai kaunsa course",
    "dropped a year which course", "topper hai kaunsa course", "low score which course", "weak student which course", "average student which college",
    "repeat year which course", "confused hai kaunsa course", "unsure hai", "science student hoon kaunsa course", "arts hai kya padhu",
    "pcb hai fees kitni lagegi", "fees kitni dena padega agar average hai", "m​y fees kitni lagegi", "mu​jhe fees kitni lagegi",
    "paise nahi hain, kya padhu?", "meri fees kitni lagegi?"]) {
    assert.equal(isImpersonalGeneralAsk(q), false, q);
  }
  for (const q of ["kitni fees lagegi?", "kitni fees lagti hai?", "pilot banne mein kitni fees lagegi?", "low cost universities in Germany"]) {
    assert.equal(isImpersonalGeneralAsk(q), true, q);
  }
  // The 5 Dec language markers stay off the PathLynks whitelist.
  for (const q of ["ek joke sunao na", "result kab aayega batao", "kitni fees lagegi?", "aaj kaun jeeta", "kisne jeeta"]) assert.equal(isPathlynksGeneralAsk(q), false, q);
});

// PL-63 (vidyax r31, 5 Dec): "aaj cricket match kaun jeeta?" got the English decline on PathLynks; "kaun" was its only Hindi word.
test("PL-63: a Roman Hinglish who-won ask is Hinglish offline and gets the Hinglish decline", async () => {
  for (const q of ["aaj cricket match kaun jeeta?", "kal ka match kisne jeeta", "aaj kaun jeeti"]) assert.equal(detectLanguageOffline(q).lang, "hi-Latn", q);
  for (const q of ["Who won the match today?", "Is Aaj Tak a news channel?", "I met Jeeta and Jeeti today", "Aaj Tak and Kaun Banega Crorepati are shows", "Jeeta Singh, kaun is he?", "Tell me about Aaj Na Jaana"]) assert.equal(detectLanguageOffline(q).lang, "en", q);
  const out = await guest("aaj cricket match kaun jeeta?");
  assert.match(out.response.message ?? "", /^Main sirf padhai/u, out.response.message ?? "");
});
