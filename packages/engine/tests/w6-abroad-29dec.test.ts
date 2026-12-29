// 29 Dec (w6-abroad): study-abroad answers that two graders held under 9. Offline, no model call, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const DAY = () => new Date("2026-12-17T12:00:00Z");
// A guest turn offline: the model answer (and the web answer, when given) are the given texts; the privacy judge says "general".
async function guest(text: string, answer: string, o: { web?: string; next?: string; partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[] } = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true, ...(o.next ? { nextLines: o.next } : {}) } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: o.web ?? answer, sources: o.web ? [{ title: "Education in Ireland", url: "https://www.educationinireland.com/en/fees" }, { title: "Immigration", url: "https://www.irishimmigration.ie/students" }] : [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: DAY, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never)).response;
}

test("T-01: the fixed Ireland master's estimate wins over a web answer that names tuition and a minimum-funds figure", async () => {
  const web = "Master's tuition for non-EU students in Ireland is €12,000 to €40,000 for 2025/26, with figures on each university's fees page. Immigration Service Delivery asks non-EEA students to show €10,000 for living costs on top of course fees.";
  for (const [q, re] of [
    ["Ireland masters cost for Indian students?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
    ["Ireland me masters ka kharcha kitna hai?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
    ["आयरलैंड में मास्टर्स का खर्च कितना है?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
  ] as const) {
    const r = await guest(q, web, { web });
    assert.match(r.message!, re, q);
    assert.doesNotMatch(r.message!, /€10,000/u, q);
  }
});

test("T-01: Hinglish \"jaan na\" is written \"jaanna\"", async () => {
  const r = await guest("Ireland me masters ke baad kaam kar sakte hain kya?", "Haan, kaam kar sakte hain. Kya aapko course fees ya living costs ke baare mein kuch aur jaan na hai?");
  assert.doesNotMatch(r.message!, /jaan na/u);
  assert.match(r.message!, /jaanna hai/u);
});

test("T-13: how to apply to Germany is at most five short steps, in three languages, and the dMAT step only for a master's", async () => {
  const { germanyApplyFacts } = await import("../src/tools/catalog.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) for (const [q, steps] of [["How do I apply for a master's in Germany?", 5], ["How do I apply for a bachelor's in Germany?", 4], ["How do I apply to Germany?", 4]] as const) {
    const m = germanyApplyFacts(q, lang)!.message, n = m.split("\n").filter((l) => /^\d\. /u.test(l)).length;
    assert.equal(n, steps, `${q} ${lang}`);
    assert.ok(m.length <= 1700, `${lang} ${m.length}`);
    assert.match(m, /DSH/u);
    assert.match(m, /€11,904/u);
  }
});

test("T-13/S-13: a documents ask for Germany gets two short lists first, then one line on uni-assist and one question", async () => {
  const dense = "For your master's application to Germany, you need two groups of documents: academic transcripts, degree certificates, a language test score, a CV, a statement of purpose, references, and the mandatory APS certificate. For your student visa, you need a blocked account of €11,904 for the first year with at most €992 released monthly.\n\nWhich intake are you aiming for, and have you taken your language test yet?";
  const context = [{ q: "How do I apply for a masters in Germany?", a: "Applying to a German university from India, step by step: 1. Pick the course." }];
  for (const [q, lead, partner] of [["what documents do I need for it?", /^Documents for a master's application to a German university from India:/u, "vidysea-dev"], ["what documents do I need for it?", /^Documents for a master's application to a German university from India:/u, "pathlynks-preprod"]] as const) {
    const r = await guest(q, dense, { context, partner });
    const m = r.message!;
    assert.match(m, lead, m);
    assert.ok(m.indexOf("Academic:") < m.indexOf("The rest:") && m.indexOf("The rest:") < m.indexOf("uni-assist"), m);
    assert.match(m, /transcripts/iu);
    assert.doesNotMatch(m, /€11,904/u, "the visa money is not part of the documents list");
    assert.equal(m.split("?").length - 1, 1, m);
    assert.ok(r.sources.some((s) => /aps-india/u.test(s.url ?? "")), JSON.stringify(r.sources));
  }
  const hi = await guest("Germany ke liye kaunse documents chahiye masters ke liye?", dense);
  assert.match(hi.message!, /Academic:[\s\S]*Baaki:/u, hi.message);
});

test("T-15: IELTS or TOEFL for Canada names no Student Direct Stream unless the student does; the open-line is closed in every language", async () => {
  const { canadaExams } = await import("../src/student/lang.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = canadaExams("IELTS or TOEFL for Canada?", lang)!;
    assert.doesNotMatch(r.message, /Direct Stream/u, lang);
    assert.ok(!r.sources.some((s) => /canada\.ca/u.test(s.url)), lang);
    assert.match(r.message, /IELTS/u);
    assert.match(r.message, /TOEFL/u);
  }
  const asked = canadaExams("IELTS or TOEFL for Canada, and the SDS?", "en")!;
  assert.match(asked.message, /Student Direct Stream[\s\S]*closed it on 8 November 2024/u);
  assert.ok(asked.sources.some((s) => /canada\.ca/u.test(s.url)));
});

test("T-16 recheck: an amount inside the closing question still gets its rupee value, before the source line", async () => {
  const m = (await guest("How much money do I need to show for an Australian student visa?", "For a year you need to show AUD 29,710 in funds, want to know the fees too?")).message!;
  assert.match(m, /AUD 29,710[\s\S]*₹17\.9 lakh/u, m);
});
test("T-16: a visa-funds answer shows the amount in rupees, then the other ways to show the money, and the question last", async () => {
  const model = "For an Australian student visa you show AUD 29,710 for 12 months of living costs, plus travel and the first year's fees.\n\nDo you want to know the course fees too?";
  const r = await guest("How much money do I need to show for an Australian student visa?", model);
  const m = r.message!;
  assert.match(m, /AUD 29,710[\s\S]*₹17\.9 lakh[\s\S]*education loan[\s\S]*Do you want to know the course fees too\?/u, m);
  assert.equal(m.split("?").length - 1, 1, m);
  const hi = await guest("ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", "ऑस्ट्रेलियाई वीज़ा के लिए 29,710 AUD दिखाने होते हैं।\n\nक्या आप कोर्स फ़ीस भी जानना चाहेंगे?");
  assert.match(hi.message!, /₹17\.9 लाख[\s\S]*एजुकेशन लोन[\s\S]*जानना चाहेंगे\?/u, hi.message);
});

// 29 Dec (T-24): checked on the function only; a whole guest "next step" turn is answered by another path in the fakes (see the report).
test("T-24: a reply that only sends the student to university websites becomes the one missing question", async () => {
  const { siteHandOffAsk } = await import("../src/tools/catalog.js");
  const model = "Visit the admissions pages of Trinity College Dublin or University College Dublin to review their module lists.\n\nWould you like to look at the course modules first?";
  const said = ["Germany or Ireland for computer science?", "I prefer English-speaking countries", "fine, what is my next step?"];
  assert.match(siteHandOffAsk(model, said, true, "en", true)!, /^One thing first[\s\S]*bachelor's or a master's\?$/u);
  assert.match(siteHandOffAsk(model, said, true, "hi-Latn", true)!, /^Pehle ek baat[\s\S]*master's\?$/u);
  assert.equal(siteHandOffAsk(model, [...said, "a master's"], true, "en", true), undefined, "level and subject known: left as written");
  assert.equal(siteHandOffAsk("Compare tuition and language first.", said, true, "en", true), undefined);
});

// Coordinator finding (29 Dec): a signed-in Vidysea student asked what Germany costs for two years and waited for general text about a bachelor's.
// Signed turn as the live API runs it: facts in the memory, no database port, a model that must not be needed.
async function signedTurn(text: string, facts: { key: string; value: string; source: string }[] = [], tenantId = "vidysea-dev") {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "For a bachelor's degree at a public German university, tuition is usually free. Which course are you looking at?", inScope: true } as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: DAY, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" } } as never);
  return { response: out.response, calls: provider.calls };
}
const MASTERS = [{ key: "study_level", value: "master's", source: "student-confirmed" }];

test("signed-in Germany cost: the fixed estimate, for the saved level, with the years as a plain multiple, and no model call", async () => {
  for (const [q, re] of [
    ["How much will Germany cost me for two years?", /For 2 years the living part is about twice that, €23,808 \(about ₹23\.5 lakh\), before any yearly rise/u, "en"],
    ["Germany mein 2 saal ka kharcha kitna hoga?", /2 saal ke liye rehne ka hissa lagbhag do guna hai, €23,808/u, "hi-Latn"],
    ["जर्मनी में दो साल का खर्च कितना होगा?", /2 साल के लिए रहने का हिस्सा लगभग दोगुना है, €23,808/u, "hi"],
  ] as unknown as [string, RegExp][]) {
    const r = await signedTurn(q, MASTERS);
    const m = r.response.message!;
    assert.match(m, re, `${q}: ${m}`);
    assert.match(m, /€12,000–€12,800/u, m);
    assert.doesNotMatch(m, /bachelor|बैचलर/iu, `a saved master's is never answered as a bachelor's: ${m}`);
    assert.match(m, /TUM|tum\.de|Technical University of Munich/iu, m);
    assert.deepEqual(r.calls.map((c) => (c as { skillName?: string }).skillName), [], "no model call");
    assert.ok(r.response.sources.some((s) => /tum\.de/u.test(s.url ?? "")), JSON.stringify(r.response.sources));
  }
  const bach = (await signedTurn("How much will Germany cost me for two years?", [{ key: "study_level", value: "bachelor's", source: "student-confirmed" }])).response.message!;
  assert.match(bach, /twice that/u);
  assert.doesNotMatch(bach, /master's/u);
  const one = (await signedTurn("How much does Germany cost?", MASTERS)).response.message!;
  assert.doesNotMatch(one, /twice that|yearly rise/u, "no years named: the yearly estimate only");
  const unknownLevel = (await signedTurn("How much will Germany cost me for two years?")).response.message!;
  assert.match(unknownLevel, /twice that/u);
  assert.doesNotMatch(unknownLevel, /TUM/u, "level unknown: no level's university fee");
});

test("Germany cost: a guest keeps the guest path, and a country with no fixed estimate keeps today's path", async () => {
  const g = await guest("Germany me padhai ka kharcha kitna hai?", "Kharcha course par nirbhar karta hai.");
  assert.match(g.message!, /€12,000–€12,800/u);
  const canada = await signedTurn("How much will Canada cost me for two years?", MASTERS);
  assert.match(canada.response.message!, /bachelor's degree at a public German university/u, "the model path, unchanged");
  assert.equal(canada.calls.length > 0, true);
  const pl = await signedTurn("How much will Germany cost me for two years?", MASTERS, "pathlynks-preprod");
  assert.doesNotMatch(pl.response.message ?? "", /twice that/u, "Vidysea students only");
  const visa = await signedTurn("How much money for a Germany visa for two years?", MASTERS);
  assert.doesNotMatch(visa.response.message ?? "", /twice that/u);
});

test("T-15 step 2: the Toronto TOEFL minimums for an undergraduate programme are named, with the graduate caveat, in three languages", async () => {
  const { canadaScores } = await import("../src/student/lang.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = canadaScores("IELTS / TOEFL", lang)!;
    const row = r.message.split("\n").find((l) => /Toronto: .*TOEFL|Toronto: .*TOEFL iBT/u.test(l)) ?? "";
    assert.match(row, /4\.5/u, `${lang}: ${row}`);
    assert.match(row, /4\.0/u);
    assert.match(row, /89/u);
    assert.match(row, /22/u);
    assert.ok(r.sources.some((s) => s.url === "https://future.utoronto.ca/english-language-requirements"), lang);
  }
  assert.doesNotMatch(canadaScores("IELTS", "en")!.message, /Toronto: TOEFL/u, "an IELTS-only ask gets no TOEFL row");
});

test("T-20: an overview ask gets the fixed order and the level rule; an untold level in the closing question becomes the level question", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  const hint = guidanceHint("Tell me about studying in the Netherlands");
  assert.match(hint, /what the country is good for, then the study language and how long a degree takes, then the cost, then work after study/u);
  assert.match(hint, /Never name the student's own study level/u);
  assert.doesNotMatch(guidanceHint("What is the capital of the Netherlands?"), /overview of studying/u);
  const model = "After an accredited Dutch degree you can apply within 3 years for the orientation year permit.\n\nDo you plan to look for jobs right after your bachelor's or continue to a master's first?";
  const r = await guest("and can I stay after graduating in the Netherlands?", model);
  assert.match(r.message!, /Are you planning a bachelor's or a master's\?/u, r.message);
  assert.doesNotMatch(r.message!, /right after your bachelor/u);
  const told = await guest("and can I stay after my master's in the Netherlands?", model);
  assert.match(told.message!, /right after your bachelor/u, "a level the student told is left alone");
});

test("T-24 whole turn: level and subject known gives the University Finder button; one missing gets the one question", async () => {
  const weak = "Visit the admissions pages of Trinity College Dublin or University College Dublin to review their module lists and entry requirements.\n\nWould you like to look at the course modules first?";
  const known = await guest("fine, what is my next step?", weak, { context: [{ q: "I want a master's in computer science in Ireland", a: "Ireland has several options in English." }] });
  assert.doesNotMatch(known.message!, /admissions pages/u, known.message);
  assert.match(known.message!, /University Finder/u);
  const ui = JSON.stringify(known.ui ?? {});
  assert.match(ui, /search/u, ui);
  assert.match(ui, /Computer|computer/u);
  const open = await guest("fine, what is my next step?", weak, { context: [{ q: "I want to study computer science in Ireland", a: "Ireland has several options in English." }] });
  assert.match(open.message!, /bachelor's or a master's\?/u, open.message);
  assert.doesNotMatch(open.message!, /admissions pages/u);
}
);

test("T-12/T-23: a two-country figure comparison tells the model to give the verdict first and stay short", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  const hint = guidanceHint("Compare masters in computer science in Canada and Australia for an Indian student, which costs less to live?");
  if (/Official figures to use for the two places/u.test(hint)) assert.match(hint, /verdict or the main difference in the first sentence[\s\S]*about 60 words/u);
  assert.match(guidanceHint("What is the cost of living in Canada versus Australia for a student?"), /about 60 words/u);
});

// Repair 29 Dec: the hand-off rule fires only for a next-step or find-programmes ask whose reply has nothing else of substance.
test("hand-off rule: sentences that must NOT fire", async () => {
  const { handOffOnly, siteHandOffAsk } = await import("../src/tools/catalog.js");
  const cases: [string, string, boolean][] = [
    ["How much is the Canada student visa fee?", "The Canada study permit fee is CAD 150. Please check the official IRCC website for the latest amount.", false],
    ["What is my next step?", "Your IELTS score needs to be 6.5. Check the official university website for the exact rule.", false],
    ["What is my next step?", "The German blocked account is about 11,904 euros a year. Visit the official DAAD website to confirm.", false],
    ["Which universities in Ireland?", "Trinity and UCD both teach in English. Browse their admissions pages for the intake dates in 2027.", false],
    ["Does Canada allow work?", "Yes, on a study permit you may work part time. Check the official portal for hours.", false],
    ["What is IELTS?", "IELTS is an English test. Visit the official IELTS website to book it.", false],
    ["How do I apply to Germany?", "First choose a programme, then apply through uni-assist or the university. Check the official website for deadlines in October.", false],
    ["Is Australia safe?", "Australia is generally safe for students. Look at the official university website for campus safety.", false],
    ["What is the tuition fee?", "Fees differ by programme. Check the university website.", false],
    ["How long is a master's in the UK?", "Usually one year. Visit the official website to confirm for your course.", false],
    ["Tell me about scholarships", "Several scholarships exist for Indian students. Check the official portal.", false],
    ["Do I need a visa?", "Yes, most students need a visa. Visit the embassy website for steps.", false],
    ["What is my next step?", "Write your statement of purpose and ask two teachers for letters. Then check the university website for the deadline.", false],
    ["Compare Canada and Germany", "Germany has low fees and Canada has more work hours. Review the official websites for details.", false],
    ["How is Toronto?", "Toronto is large and diverse. Explore the university website for housing.", false],
    ["Thanks", "You are welcome. Visit the university website anytime.", false],
  ];
  for (const [ask, msg, want] of cases) assert.equal(handOffOnly(msg, ask, /next step/iu.test(ask)), want, `${ask} | ${msg}`);
  assert.equal(handOffOnly("Visit the admissions pages of Trinity College Dublin to review modules.\n\nWould you like to look at the course modules first?", "what is my next step?", true), true);
  assert.equal(handOffOnly("Visit the official university websites to compare programmes.", "Suggest universities for me", false), true);
  assert.equal(siteHandOffAsk("The visa fee is CAD 150. Check the official IRCC website.", ["computer science in Canada", "What is my next step?"], true, "en", true), undefined);
});

test("question tail: only the last sentence, only when it is a question", async () => {
  const { splitQuestionTail } = await import("../src/tools/catalog.js");
  assert.deepEqual(splitQuestionTail("You need proof of funds. Which country do you prefer?"), { head: "You need proof of funds.", tail: "Which country do you prefer?" });
  assert.deepEqual(splitQuestionTail("You need proof of funds.\n\nWhich country do you prefer?"), { head: "You need proof of funds.", tail: "Which country do you prefer?" });
  assert.deepEqual(splitQuestionTail("Which country do you prefer?"), { head: "", tail: "Which country do you prefer?" });
  assert.deepEqual(splitQuestionTail("You need proof of funds."), { head: "You need proof of funds." });
  assert.deepEqual(splitQuestionTail("Is it fine? You need proof of funds."), { head: "Is it fine? You need proof of funds." });
  assert.deepEqual(splitQuestionTail("आपको फंड का प्रमाण चाहिए। आप कौन सा देश चाहते हैं?"), { head: "आपको फंड का प्रमाण चाहिए।", tail: "आप कौन सा देश चाहते हैं?" });
});

test("Canada TOEFL scores: Toronto page is a source; a master's student does not see the undergraduate row first", async () => {
  const { canadaScores } = await import("../src/student/lang.js");
  const ug = canadaScores("TOEFL", "en")!;
  assert.ok(ug.sources.some((x) => /future\.utoronto\.ca/u.test(x.url)), JSON.stringify(ug.sources));
  assert.match(ug.message.split("\n")[1]!, /Toronto/u);
  const pg = canadaScores("TOEFL", "en", true)!;
  assert.ok(pg.sources.some((x) => /future\.utoronto\.ca/u.test(x.url)));
  const rows = pg.message.split("\n").filter((l) => l.startsWith("- "));
  assert.match(rows[0]!, /British Columbia/u);
  assert.match(rows[rows.length - 1]!, /Toronto[\s\S]*undergraduate/u);
});

test("taken-level question: only the closing plan question is rewritten", async () => {
  const { withoutTakenLevelQuestion: f } = await import("../src/tools/catalog.js");
  const mk = (q: string) => `You can stay and work after study.\n\n${q}`;
  for (const q of ["Which of your master's courses interest you?", "What is your master's subject?", "Is your bachelor's from a recognised university?"]) assert.equal(f(mk(q), undefined, "en"), mk(q), q);
  assert.match(f(mk("Do you want to work right after your bachelor's, or study a master's first?"), undefined, "en"), /Are you planning a bachelor's or a master's\?$/u);
  assert.equal(f(mk("Do you want to work right after your bachelor's, or study a master's first?"), undefined, "en", "I have a master's in physics"), mk("Do you want to work right after your bachelor's, or study a master's first?"));
  assert.match(f(mk("Kya aap apne bachelor's ke baad kaam karna chahte hain?"), undefined, "hi-Latn"), /Aap bachelor's plan kar rahe hain ya master's\?$/u);
  assert.match(f(mk("क्या आप मास्टर्स के बाद काम करना चाहते हैं?"), undefined, "hi"), /आप बैचलर्स की सोच रहे हैं या मास्टर्स की\?$/u);
});

test("overview hint also fires for Hinglish and Hindi overview asks", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  for (const q of ["Canada ke baare mein batao", "Germany mein padhai kaisi hai", "Germany padhne ke liye kaisa hai", "कनाडा के बारे में बताओ"]) assert.match(guidanceHint(q), /overview of studying/u, q);
  for (const q of ["Canada visa ke baare mein batao", "Canada scholarship ke baare mein batao", "Canada PR ke baare mein batao", "Germany blocked account ke baare mein batao", "Ireland mein work visa ke baare mein bataiye", "Canada mein padhai kaise karein", "UK mein padhne ke liye loan kaisa milega", "कनाडा वीज़ा के बारे में बताओ", "Tell me about the Canada student visa"]) assert.doesNotMatch(guidanceHint(q), /overview of studying/u, q);
  for (const q of ["Tell me about studying in Germany", "Tell me about studying in Canada"]) assert.match(guidanceHint(q), /overview of studying/u, q);
});
test("Germany multi-year cost: the rupee line is a real number", async () => {
  // RUPEES is frozen, so a missing rate cannot be faked here; the guard in the function returns the plain estimate in that case.
  const { germanyCostSigned } = await import("../src/tools/catalog.js");
  const r = germanyCostSigned("How much will Germany cost me for two years?", "master", "en");
  assert.ok(r !== undefined && !/NaN/u.test(r.message) && /23,808/u.test(r.message), JSON.stringify(r));
});

// ---- w8-figures (29 Dec) ----
test("w8 T-16: the short figure line is clean sentences and a source line, never a raw address, in every language and country", async () => {
  const { FIGURES, figureLine } = await import("../src/tools/catalog.js");
  const au = FIGURES.find((x) => x.id === "au_living_funds")!;
  const hi = figureLine(au, "hi", "ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए 29,710 AUD दिखाने होते हैं।");
  assert.equal(hi, "यह पैसा एजुकेशन लोन, स्कॉलरशिप, या माता-पिता/पार्टनर की तय सीमा से ज़्यादा सालाना आय से भी दिखाया जा सकता है। स्रोत: ऑस्ट्रेलिया सरकार, 10 दिसंबर 2026 को जाँचा।");
  assert.doesNotMatch(hi, /https?:|\.gov\.au|ऊपर की रकम/u);
  assert.match(figureLine(au, "en", "You need AUD 29,710."), /^The money can also be shown[^\n]*above the set limit\. Source: Australian Government, checked 10 Dec 2026\.$/u);
  assert.match(figureLine(au, "hi-Latn", "AUD 29,710 dikhane hote hain."), /Source: Australian Government, 10 Dec 2026 ko check kiya\.$/u);
  for (const f of FIGURES) for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const full = figureLine(f, lang), short = figureLine(f, lang, full);
    if (short === full) continue;
    assert.doesNotMatch(short, /https?:\/\/|www\./u, `${f.id} ${lang}: ${short}`);
    assert.match(short, /(?:Source|source|स्रोत)[^\n]*(?:20\d\d)/u, `${f.id} ${lang}: ${short}`);
  }
});

test("w8 T-01: a reply that states a work rule's figures gets only a source line, for every country; a missing or other figure keeps the whole rule", async () => {
  const { WORK_RULES, workLine } = await import("../src/tools/catalog.js");
  const rule = (id: string) => WORK_RULES.find((r) => r.id === id)!;
  const ie = "Ireland mein Stamp 2 par term ke dauraan hafte mein 20 ghante aur June se September aur 15 December se 15 January mein 40 ghante kaam kar sakte hain.";
  assert.equal(workLine(rule("ie_work_hours"), "hi-Latn", ie), "Source: Irish Immigration Service, 9 Dec 2026 ko check kiya.");
  assert.equal(workLine(rule("ie_work_hours"), "en", "In Ireland with Stamp 2 you can work 20 hours a week in term and 40 hours a week in June to September and from 15 December to 15 January."), "Source: Irish Immigration Service, checked 9 Dec 2026.");
  assert.equal(workLine(rule("ie_work_hours"), "hi", "आयरलैंड में Stamp 2 वाले पढ़ाई के दिनों में हफ्ते में 20 घंटे और जून से सितंबर और 15 दिसंबर से 15 जनवरी में 40 घंटे काम कर सकते हैं।"), "स्रोत: आयरिश इमिग्रेशन सर्विस, 9 दिसंबर 2026 को जाँचा।");
  assert.equal(workLine(rule("au_work_hours"), "en", "In Australia a student visa lets you work 48 hours per fortnight in session, and any hours in course breaks."), "Source: Study Australia, checked 9 Dec 2026.");
  assert.equal(workLine(rule("ca_work_hours"), "hi-Latn", "Canada mein term ke dauraan campus ke bahar hafte mein 24 ghante kaam kar sakte hain."), "Source: Canada.ca, 9 Dec 2026 ko check kiya.");
  assert.equal(workLine(rule("de_work_hours"), "en", "In Germany you can work 140 full days or 280 half days a year, or 20 hours a week in lectures."), "Source: Make it in Germany, the Federal Government portal, checked 13 Dec 2026.");
  assert.equal(workLine(rule("fr_work_hours"), "hi", "फ्रांस में साल में 964 घंटे तक काम कर सकते हैं, यानी फुल-टाइम का 60%।"), "स्रोत: Service-Public.fr, फ्रांस सरकार की साइट, 13 दिसंबर 2026 को जाँचा।");
  // must NOT shorten: no reply, a figure missing, a different figure, another country, no country said
  assert.equal(workLine(rule("ie_work_hours"), "en"), rule("ie_work_hours").lines.en);
  assert.equal(workLine(rule("ie_work_hours"), "en", "In Ireland with Stamp 2 you can work 20 hours a week in term."), rule("ie_work_hours").lines.en);
  assert.equal(workLine(rule("au_work_hours"), "en", "In Australia you can work 40 hours per fortnight."), rule("au_work_hours").lines.en);
  assert.equal(workLine(rule("ca_work_hours"), "en", "In Australia you can work 24 hours a week."), rule("ca_work_hours").lines.en);
  assert.equal(workLine(rule("de_work_hours"), "en", "You can work 140 full days or 280 half days, or 20 hours a week."), rule("de_work_hours").lines.en);
  assert.equal(workLine(rule("fr_work_hours"), "en", "In France you can work part time."), rule("fr_work_hours").lines.en);
});

test("w8 T-12/T-23: a two-country money comparison is a table: living money, one year's tuition, what is left of the budget; two short notes under it", async () => {
  const { figuresForCompare, pairFigureLines } = await import("../src/tools/catalog.js");
  const q = "Compare masters in computer science in Canada and Australia for an Indian student";
  const pair = figuresForCompare(q);
  assert.deepEqual(pair.map((f) => f.id), ["ca_living_funds", "au_living_funds"]);
  const out = pairFigureLines(pair, pair, "en", undefined, q);
  const rows = out.split("\n").filter((l) => l.startsWith("|"));
  assert.equal(rows.length, 4, out); // header, divider, living, tuition
  assert.match(rows[0]!, /^\| \| Canada \| Australia \|$/u);
  assert.match(rows[1]!, /^\|---\|---\|---\|$/u);
  assert.match(rows[2]!, /^\| [^|]*living[^|]* \| CAN\$23,448[^|]*Canada\.ca, checked 7 Dec 2026\)? ?\| AUD 29,710[^|]*\|$/iu, rows[2]);
  assert.match(rows[3]!, /tuition[^|]*\| (?:average )?CAN\$24,028[^|]*EduCanada[^|]*checked 24 Dec 2026[^|]*\| [^|]*examples?[^|]*Southern Cross University AUD 26,000[^|]*University of Melbourne AUD 64,000[^|]*checked 28 Dec 2026[^|]*\|$/iu, rows[3]);
  const notes = out.split("\n").filter((l) => l !== "" && !l.startsWith("|") && l !== PAIR_LEAD_EN);
  assert.ok(notes.length <= 2, out);
  assert.match(out, /Rupee amounts are rounded, at 22 Dec 2026 rates/u);
  assert.doesNotMatch(out, /A second year/u);
  // with a budget (T-23): a third row, what is left
  const q2 = "UK or Canada for an MBA, my budget is 30 lakh";
  const p2 = figuresForCompare(q2);
  const out2 = pairFigureLines(p2, p2, "hi-Latn", "30 lakh", q2);
  const rows2 = out2.split("\n").filter((l) => l.startsWith("|"));
  assert.equal(rows2.length, 5, out2);
  assert.match(rows2[4]!, /30 lakh[^|]*\| lagbhag ₹[\d.]+ lakh[^|]*\| lagbhag ₹[\d.]+ lakh/u, rows2[4]);
  assert.match(out2, /MBA/u);
  assert.equal(out2.split("\n").filter((l) => l !== "" && !l.startsWith("|") && !/^Pehle saal/u.test(l)).length <= 2, true, out2);
  // one country's page already in the reply: the old per-country lines, no table
  const one = pairFigureLines(pair, [pair[0]!], "en", undefined, q);
  assert.doesNotMatch(one, /^\|/mu);
});
const PAIR_LEAD_EN = "First-year living money each student visa asks you to show (a minimum; fees are extra):";

test("w8 T-12: the two-country hint keeps to length, work after study and cost, unless residency was asked", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  const no = /Compare only the length of the course, work after study and the cost level; say nothing about permanent residency/u;
  for (const q of ["Compare masters in computer science in Canada and Australia for an Indian student", "Canada ya Australia, masters ka kharcha kahan kam hai?", "कनाडा और ऑस्ट्रेलिया में मास्टर्स का खर्च कितना है?", "UK or Canada, how much money do I need to show?", "Compare the cost of a masters in Germany and Ireland"]) {
    const hint = guidanceHint(q);
    if (/Official figures to use for the two places/u.test(hint)) assert.match(hint, no, q); else assert.doesNotMatch(hint, no, q);
  }
  for (const q of ["Compare the cost of a masters in Canada and Australia, and which gives permanent residency?", "Canada or Australia, cost and PR for a masters?", "Compare Canada and Australia living cost, can I settle there?"]) assert.doesNotMatch(guidanceHint(q), no, q);
  assert.match(guidanceHint("Compare the cost of a masters in Canada and Australia"), no);
});
