// 29 Dec (S-24): the level a student already gave is not asked again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutKnownLevelQuestion } from "../src/tools/catalog.js";

test("a known level removes the question that asks for it and keeps the rest", () => {
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?", "master"),
    "Ireland suits you.\n\nHow soon do you want to start?");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's or a master's?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you. Aap bachelor's ke liye apply kar rahe hain ya master's ke liye?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("आयरलैंड ठीक है।\n\nक्या आप बैचलर्स के लिए आवेदन कर रहे हैं?", "master"), "आयरलैंड ठीक है।");
});
test("close misses stay: other questions, an unknown level, tables", () => {
  const q = "Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?";
  assert.equal(withoutKnownLevelQuestion(q, undefined), q);
  for (const t of ["Which master's course in Ireland interests you?", "Do you hold a bachelor's degree already?", "Are you applying this autumn or next year?",
    "Should I show master's fees?", "| Are you applying for a bachelor's |"]) assert.equal(withoutKnownLevelQuestion(t, "master"), t, t);
});

// ---- through runStudentTurn, as the API runs a signed-in turn ----
import { MockProvider } from "@vc/providers";
import { asksOneLine } from "../src/student/lang.js";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
async function turn(text: string, guidance: Record<string, unknown>, extra: Record<string, unknown> = {}, facts: { key: string; value: string; source: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": guidance as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" }, ...extra } as never);
  return out.response;
}
const LEAN = { answer: "I would lean towards Ireland, because it is taught in English.", ask: "Are you applying for a bachelor's course, and how soon do you want to start?" };
const ASK = "Germany or Ireland for computer science? My budget is 25 lakh. Which is better for me?";

test("graph: a master's level that still waits for the student's yes is used, said as likely, and not asked again", async () => {
  const r = await turn(ASK, LEAN, { waitingFacts: [{ key: "degree_level", value: "Master's" }] });
  const m = r.message ?? "";
  assert.match(m, /international master's students/);
  assert.doesNotMatch(m, /international bachelor's/);
  assert.doesNotMatch(m, /applying for a bachelor/);
  assert.match(m, /waiting for your OK says master's/);
});
test("graph: a confirmed level is used without the 'waiting' note; no level known still shows no bachelor's table", async () => {
  const sure = (await turn(ASK, LEAN, {}, [{ key: "degree_level", value: "Master's", source: "student-confirmed" }])).message ?? "";
  assert.match(sure, /international master's students/);
  assert.doesNotMatch(sure, /waiting for your OK/);
  assert.doesNotMatch(sure, /applying for a bachelor/);
  const none = (await turn(ASK, LEAN)).message ?? "";
  assert.doesNotMatch(none, /international bachelor's/);
});

import { addressedToYou } from "../src/tools/catalog.js";
test("a closing question about what matters most is put to the student, not to 'them'", () => {
  assert.equal(addressedToYou("Germany is cheap.\n\nWhich one thing matters most to them: a lower cost, courses taught in English, or work after the degree?"),
    "Germany is cheap.\n\nWhich one thing matters most to you: a lower cost, courses taught in English, or work after the degree?");
  assert.equal(addressedToYou("Which matters more for them: cost or work options?"), "Which matters more for you: cost or work options?");
  assert.equal(addressedToYou("Aapke liye sabse zaroori kya hai? Kharcha ya kaam? Sabse zyada zaroori unke liye kya hai?"), "Aapke liye sabse zaroori kya hai? Kharcha ya kaam? Sabse zyada zaroori aapke liye kya hai?");
  assert.equal(addressedToYou("सबसे ज़रूरी बात उनके लिए क्या है?"), "सबसे ज़रूरी बात आपके लिए क्या है?");
  assert.equal(addressedToYou("माता-पिता के लिए सबसे ज़रूरी बात उनके लिए क्या है?"), "माता-पिता के लिए सबसे ज़रूरी बात उनके लिए क्या है?");
});
test("close misses: 'them' for parents, universities or a statement stays", () => {
  for (const t of ["What matters most to them, your parents: the cost or the city?", "Do the universities say what matters most to them?", "Which one thing matters most to them, the colleges?",
    "Germany and Ireland matter to them.", "Should I tell them about the fees?", "Would you like me to open them?", "Do your parents think cost matters most to them?"]) assert.equal(addressedToYou(t), t, t);
});

import { leaningCountry, germanyFirstStep, handsToSites } from "../src/tools/catalog.js";
test("the country an earlier reply leaned to; a plain list of both leans to none", () => {
  assert.equal(leaningCountry("For computer science, I’d explore Ireland first because it fits your preference. Germany also offers programmes taught in English."), "ireland");
  assert.equal(leaningCountry("I would lean towards Germany, mainly because of the fees."), "germany");
  assert.equal(leaningCountry("Germany has no tuition. Ireland teaches in English."), undefined);
  assert.equal(leaningCountry(undefined), undefined);
});
test("the first official step for Germany comes from the steps already in the code, with its pages; no other country has one", () => {
  const r = germanyFirstStep("en");
  assert.match(r?.message ?? "", /^Pick the course and read its page/);
  assert.ok((r?.sources ?? []).length > 0 && r!.sources.every((x) => /uni-assist\.de/.test(x.url ?? "")));
});
test("a next step that only sends the student to university portals is a hand-off, also with two lines of generic advice; a fact keeps it", () => {
  const advice = "Check the exact module structures and English-taught computer science admission requirements on the Trinity College Dublin and University College Dublin portals this week. Reviewing their specific credit criteria and syllabus breakdowns will help clarify your path forward.";
  assert.equal(handsToSites(advice, "fine, what is my next step?", true), true);
  assert.equal(handsToSites(`${advice} The fee is 12,000 euro a year.`, "fine, what is my next step?", true), false);
  assert.equal(handsToSites(advice, "tell me about Ireland", false), false);
});

// ---- a guest's "what is my next step?" after a comparison that leaned to one country (T-24) ----
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
async function guest(text: string, answer: string, context: { q: string; a: string }[]) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer, sources: [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  void GUEST_PRIVACY_JUDGE_SKILL;
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => new Date("2026-12-17T12:00:00Z"), hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never)).response;
}
const ADVICE = "Check the exact module structures and English-taught computer science admission requirements on the Trinity College Dublin and University College Dublin portals this week. Reviewing their specific credit criteria and syllabus breakdowns will help clarify your path forward.";
test("graph (guest): a next step after a comparison that leaned to Ireland opens the finder with country, subject and level; the portal advice is gone", async () => {
  const context = [{ q: "Germany or Ireland for a master's in computer science?", a: "I'd explore Ireland first because it fits your preference. Germany also offers programmes taught in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.doesNotMatch(r.message ?? "", /Trinity|portals/u);
  assert.match(r.message ?? "", /Your next step: open the University Finder/u);
  assert.match(JSON.stringify(r.ui ?? []), /ireland/iu);
});
test("graph (guest): the level is still asked once when it is the one thing missing", async () => {
  const context = [{ q: "Germany or Ireland for computer science?", a: "I'd explore Ireland first because it fits your preference. Germany also offers programmes taught in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.doesNotMatch(r.message ?? "", /Trinity|portals/u);
  assert.match(r.message ?? "", /bachelor's or a master's/u);
});
test("graph (guest): leaning to Germany, the finder line is followed by the first official step with its pages", async () => {
  const context = [{ q: "Germany or Ireland for a master's in computer science?", a: "I would lean towards Germany, because the state universities charge no tuition. Ireland teaches in English." }];
  const r = await guest("fine, what is my next step?", ADVICE, context);
  assert.match(r.message ?? "", /Your next step: open the University Finder[\s\S]*Pick the course and read its page/u);
  assert.ok(r.sources.some((x) => /uni-assist\.de/.test(x.url ?? "")));
  assert.match(JSON.stringify(r.ui ?? []), /germany/iu);
});

import { withoutChangeFiller } from "../src/tools/catalog.js";
test("the 'figures change, check the official page' sentence goes when the dated figures stand below; other sentences stay", () => {
  assert.equal(withoutChangeFiller("Mera jhukaav UK ki taraf hai.\nRakam har saal badalti hai, isliye current figure official university, embassy ya government page par check karein."), "Mera jhukaav UK ki taraf hai.");
  assert.equal(withoutChangeFiller("I lean to the UK. Figures change every year, so check the official page."), "I lean to the UK.");
  for (const t of ["Fees change every year in the UK: about 12,000 pounds, so check the page.", "Canada fees change by province, so check the page of Canada.", "I lean to the UK because fees vary less."]) assert.equal(withoutChangeFiller(t), t, t);
});

// ---- 30 Dec repair of 912f2c28 ----
import { settledCountry, handsToSites as hands2 } from "../src/tools/catalog.js";
test("repair 2/9: a negated, conditional or crowd lean is no lean; a clause with one country and a lean word is", () => {
  const none = ["I would not recommend Ireland for a tight budget. Germany is cheaper.", "I don't suggest Germany; the blocked account is high. Ireland is easier.", "Main Ireland ko recommend nahi karunga.",
    "I would not pick Germany unless you speak German. Ireland is easier.", "Please don't choose Ireland yet.", "many pick Germany for cost", "Many students prefer Germany for its fees, but Ireland teaches in English.",
    "If cost matters most, start with Germany; if speed matters, Ireland.", "Pick the country by cost: Germany is cheaper than Ireland.", "मैं आयरलैंड चुनने की सलाह नहीं दूँगा।", "Explore Canada's University Finder page.", "I can't suggest one country without your budget."];
  for (const t of none) assert.equal(leaningCountry(t), undefined, t);
  const yes: [string, string][] = [["Ireland is costlier, so I'd go for Germany.", "germany"], ["I would lean towards Ireland for CS.", "ireland"], ["I'd explore Ireland first.", "ireland"], ["Mera jhukaav UK ki taraf hai.", "uk"],
    ["Main Ireland ko recommend nahi karunga, Germany behtar hai.", "germany"], ["मैं आयरलैंड चुनने की सलाह नहीं दूँगा, जर्मनी बेहतर है।", "germany"], ["I'd start with Germany: no tuition. Ireland costs more.", "germany"], ["Mera suggestion hai Germany ke bajay Ireland.", "ireland"]];
  for (const [t, c] of yes) assert.equal(leaningCountry(t), c, t);
});
test("repair 1b/3: what the student's own words settle", () => {
  assert.equal(settledCountry("ok Germany looks better"), "germany");
  assert.equal(settledCountry("I am from India and want to study in Germany"), "germany");
  assert.equal(settledCountry("Germany or Canada for CS?"), undefined);
  assert.equal(settledCountry("next step?"), undefined);
  assert.equal(settledCountry("forget Germany, I want Canada"), "canada");
});
test("repair 4: 'briefly' is a one-line ask only with an answer verb or as the first or last word", () => {
  for (const t of ["briefly, which is cheaper?", "which is cheaper, briefly?", "please answer briefly: which is cheaper", "tell me briefly which is cheaper", "Which is cheaper? Briefly."]) assert.equal(asksOneLine(t), true, t);
  for (const t of ["I lived in Dubai briefly, which country is cheaper?", "I briefly studied in Germany, which course is best?", "main Dubai mein briefly raha, kaunsa desh sasta hai?"]) assert.equal(asksOneLine(t), false, t);
});
test("repair 5/12: 'them' that means a child or the people named on the line stays", () => {
  for (const t of ["Aapke bachhe ke liye sabse zaroori kya hai unke liye?", "What matters most to your son: cost or work, to them?", "आपके बच्चे के लिए सबसे ज़रूरी बात उनके लिए क्या है?",
    "Universities decide what matters to them. Which matters most to them?", "Is it your daughter who decides? What matters most to them?"]) assert.equal(addressedToYou(t), t, t);
  assert.equal(addressedToYou("Germany is cheaper. Ireland teaches in English.\n\nWhich one thing matters most to them?"), "Germany is cheaper. Ireland teaches in English.\n\nWhich one thing matters most to you?");
});
test("repair 6: a portal named once inside a longer, real answer is no hand-off", () => {
  const next = (m: string) => hands2(m, "what is my next step?", true);
  for (const m of [
    "Check whether the course you pick is taught in English, has no tuition at public universities and offers a post-study work route, and note that the DAAD portal lists such courses with deadlines for the next intake.",
    "Compare the programme length, the credit requirements, the scholarships and the language scores of three universities, then record them on the Vidysea portal to see which course gives the best value.",
    "Visit the Education in Ireland site, which says non-EU students pay between 10,000 and 29,000 euro a year.",
    "Check your marks against each of the three courses you shortlisted for the intake next year in Ireland and Germany, because the admissions page of each university sets its own minimum scores, and the portal only opens in October.",
    "Review your budget first: tuition, rent and the visa funds add up, and the official university website gives the exact numbers for each course you shortlisted.",
    "Explore the finder with your subject and budget, then read each course's own page for the exact fee that applies to you, because fees differ by course and intake year."]) assert.equal(next(m), false, m);
  assert.equal(next("Check the exact module structures and English-taught computer science admission requirements on the Trinity College Dublin and University College Dublin portals this week."), true);
});
test("repair 10: only a question that asks for nothing but the level goes", () => {
  const keepQ = ["Are you planning to study a master's in CS or data science?", "Do you want to apply for a bachelor's in Germany or Ireland?", "Are you interested in a master's scholarship from DAAD?", "Are you looking at a master's or a PhD?"];
  for (const q of keepQ) assert.equal(withoutKnownLevelQuestion(`Ireland suits you.\n\n${q}`, "master"), `Ireland suits you.\n\n${q}`, q);
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's or a master's?", "master"), "Ireland suits you.\n\nAre you applying for a bachelor's or a master's?".replace("\n\nAre you applying for a bachelor's or a master's?", ""));
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAap bachelor's ke liye apply kar rahe hain, aur kab?", "master"), "Ireland suits you.\n\nAap kab shuru karna chahte hain?");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?", "master"), "Ireland suits you.\n\nHow soon do you want to start?");
  assert.equal(withoutKnownLevelQuestion("Are you applying for a bachelor's?", "master"), "Are you applying for a bachelor's?", "never an empty message");
});
test("repair 7: the Hindi filler goes with the dated figures, a fact stays", () => {
  assert.equal(withoutChangeFiller("मेरा झुकाव यूके की तरफ है।\nरकम हर साल बदलती है, इसलिए सरकारी पेज पर जाँच लें।"), "मेरा झुकाव यूके की तरफ है।");
  assert.equal(withoutChangeFiller("फीस हर साल बदलती है: यूके में लगभग 12000 पाउंड, जाँच लें।"), "फीस हर साल बदलती है: यूके में लगभग 12000 पाउंड, जाँच लें।");
});
const SAID = "Germany or Canada for a master's in computer science?";
test("repair 3 (turn): the student's own last choice decides the finder, before our own lean", async () => {
  const context = [{ q: SAID, a: "I would lean towards Ireland." }, { q: "ok Germany looks better", a: "Good, Germany has no tuition at public universities." }];
  const r = await guest("ok, what is my next step?", ADVICE, context);
  assert.match(JSON.stringify(r.ui ?? []), /germany/iu);
  assert.doesNotMatch(JSON.stringify(r.ui ?? []), /ireland/iu);
  assert.match(r.message ?? "", /Pick the course and read its page/u);
});
test("repair 3 (turn): two countries still weighed and no lean gives the finder without a country", async () => {
  const r = await guest("ok, what is my next step?", ADVICE, [{ q: SAID, a: "Both have strong courses." }]);
  assert.match(r.message ?? "", /University Finder/u);
  assert.doesNotMatch(JSON.stringify(r.ui ?? []), /countries=/iu);
});
test("repair 3b (turn, signed in): the same help for a signed-in Vidysea student; their own records reader is not replaced", async () => {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ADVICE, inScope: true } as never } });
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const deps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, siteSearchTenants: ["vidysea-dev"] } as never;
  const messages = [{ role: "user", text: SAID }, { role: "assistant", text: "I would lean towards Ireland, because fees are fine." }];
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text: "fine, what is my next step?", memory: { messages, facts: [], revision: "r1" } } as never);
  assert.doesNotMatch(out.response.message ?? "", /Trinity|portals/u);
  assert.match(JSON.stringify(out.response.ui ?? []), /ireland/iu);
});

// ---- 29 Dec repair 2 (second review) ----
test("review 2: a clear choice is kept whatever else is named; two open countries settle nothing", () => {
  const yes: [string, string][] = [["I don't want Germany, I want Ireland", "ireland"], ["I will go to Ireland, Germany is too far", "ireland"], ["Ireland chalega, Germany ke baad dekhenge", "ireland"],
    ["Canada se better Ireland hai, Ireland chalega", "ireland"], ["my friend is in Germany, I will go to Ireland", "ireland"], ["my parents want Germany but I want Canada", "canada"], ["Germany, no UK", "germany"],
    ["I live in Germany now but want to move to Canada", "canada"], ["my brother wants to study in Canada, I want Germany", "germany"], ["Germany over there? no, Ireland", "ireland"],
    ["Germany nahi jaana, Canada jaana hai", "canada"], ["I am interested in Germany", "germany"], ["My friend and I want to go to Germany", "germany"], ["I want Ireland, Germany is costly, what should I do?", "ireland"],
    ["Germany is cheap. Actually, Canada", "canada"], ["मुझे जर्मनी नहीं, कनाडा जाना है", "canada"], ["I want Germany, not Canada or Ireland", "germany"]];
  for (const [t, c] of yes) assert.equal(settledCountry(t), c, t);
  const no = ["Germany or Canada for CS?", "I want Germany or Canada", "I want Germany, and Ireland", "I want Germany, Ireland, Canada", "Should I go to Germany, or will Canada be better?", "I want to choose between Germany, Ireland",
    "I want to know about Germany, Ireland fees are lower", "Germany jana mehenga hai, Ireland sasta hai", "I'd go to Germany if it were cheap, Ireland is cheaper", "my brother wants to study in Canada", "I live in Germany",
    "I want cheap fees in Germany, what about Ireland?", "Germany ya Ireland, pata nahi", "I like Germany, I like Ireland", "Should I pick Germany? Actually, is Canada better?"];
  for (const t of no) assert.equal(settledCountry(t), undefined, t);
});
test("review 2: 'is better' of two countries leans nowhere; of one it leans there; an answer with a figure is no hand-off", () => {
  assert.equal(leaningCountry("Germany is better for cost, Ireland is better for English."), undefined);
  assert.equal(leaningCountry("Germany is better for cost. I would still pick Ireland."), "ireland");
  assert.equal(leaningCountry("For your budget Germany is better. Ireland teaches in English."), "germany");
  for (const m of ["Germany charges no tuition at public universities, but you pay a semester contribution of about 300 euro, and you can check the exact amount on each university website.",
    "You pay about 300 euro a semester, so check the university website.", "Trinity asks for IELTS 6.5, check the official website.",
    "Germany charges no tuition at public universities for most courses taught there in either language, though living costs differ a lot by city, and you can check the details on each university website."])
    assert.equal(handsToSites(m, "what is my next step?", true), false, m);
  assert.equal(handsToSites("Check the 2027 intake rules on the Trinity portal.", "what is my next step?", true), true);
});
test("review 2: only the level part of a question goes, the intake part stays", () => {
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a master's and which intake?", "master"), "Ireland suits you.\n\nWhich intake?");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a master's, and when?", "master"), "Ireland suits you.\n\nWhen do you want to start?");
});
import { degreeLevelOf } from "../src/tools/catalog.js";
test("review 2: the newest correction of the level wins over the talk and the saved detail", () => {
  const saved = [{ key: "degree_level", value: "Master's" }];
  for (const t of ["actually bachelor's, not master's", "bachelors, master nahi", "अब बैचलर्स, मास्टर्स नहीं"]) assert.equal(degreeLevelOf([t, "a master's in data science"], saved), "bachelor", t);
  for (const t of ["bachelor's nahi, master's", "I meant masters, not bachelors"]) assert.equal(degreeLevelOf([t], [{ key: "degree_level", value: "Bachelor's" }]), "master", t);
});
test("review 2 (turn, signed in): a saved or waiting level and a saved subject are not asked again; they go into the finder", async () => {
  for (const extra of [{ facts: [{ key: "degree_level", value: "Master's", source: "vidysea" }, { key: "subject", value: "computer science", source: "vidysea" }], waiting: [] }, { facts: [{ key: "subject", value: "computer science", source: "vidysea" }], waiting: [{ key: "degree_level", value: "Master's" }] }]) {
    const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ADVICE, inScope: true } as never } });
    const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
    const deps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, siteSearchTenants: ["vidysea-dev"] } as never;
    const messages = [{ role: "user", text: "Germany or Ireland, which one?" }, { role: "assistant", text: "I would lean towards Ireland, because fees are fine." }];
    const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text: "fine, what is my next step?",
      waitingFacts: extra.waiting, memory: { messages, facts: extra.facts, revision: "r1" } } as never);
    assert.doesNotMatch(out.response.message ?? "", /Trinity|portals|bachelor's or a master's/u);
    assert.match(out.response.message ?? "", /Your next step: open the University Finder/u);
    assert.match(JSON.stringify(out.response.ui ?? []), /ireland/iu);
  }
});
test("review 3: someone else's wish, a past stay and a dropped country are no choice; the student's own is", () => {
  for (const t of ["mom wants Germany", "papa chahte hain Germany", "parents chahte hain Germany", "पापा जर्मनी चाहते हैं", "dost Germany ja raha hai", "I lived in Canada", "I stayed in Germany", "I work in Canada", "I studied in Germany",
    "I lived in Ireland for 2 years", "I have worked in Germany", "main Germany mein rehta hoon", "main Canada mein kaam karta hoon"]) assert.equal(settledCountry(t), undefined, t);
  for (const [t, c] of [["I studied in Germany, want Ireland", "ireland"], ["bhai Germany mein padh raha hai, mujhe Ireland jana hai", "ireland"], ["Germany ko chhodo, Ireland", "ireland"], ["Germany chodo, Ireland batao", "ireland"],
    ["bhai Germany jana hai", "germany"], ["bhai Germany chahiye", "germany"], ["papa main Germany jana chahta hoon", "germany"], ["bhai Germany ja raha hu", "germany"], ["mujhe Germany mein rehna hai", "germany"], ["if I work in Germany after masters", "germany"],
    ["मुझे जर्मनी में रहना है", "germany"], ["I want to work in Canada", "canada"], ["I want to live in Ireland", "ireland"]] as const) assert.equal(settledCountry(t), c, t);
});
test("review 3: a perhaps, a wish or 'not final' is never saved as the target country, a search button may still use it", () => {
  for (const t of ["maybe Germany", "shayad Germany", "I might go to Germany", "wish I could go to Germany", "if Germany then fine", "agar Germany mile to", "Germany ho sakta hai", "Germany final nahi hai", "Germany pakka nahi hai", "शायद जर्मनी",
    "I am not sure about Germany", "agar Germany mile to chalega", "जर्मनी पक्का नहीं है"]) assert.equal(settledCountry(t, true), undefined, t);
  assert.equal(settledCountry("maybe Germany"), "germany");
  for (const t of ["I want Germany if the fees are low", "Germany final hai", "Germany", "I want to go to Germany", "Mujhe Germany jana hai", "Which universities in Germany are good for CS?", "Germany in May"]) assert.equal(settledCountry(t, true), "germany", t);
});
test("review 4: a past trip, a dropped country and a not-sure settle nothing to save; a clear choice beside them does", () => {
  for (const t of ["I have been to Germany", "I visited Germany last summer", "I went to Germany last year", "I have visited Germany twice", "main Germany gaya tha", "maine Germany dekha hai", "मैं जर्मनी गया था",
    "Germany is not my choice", "Germany isn't for me", "Germany bilkul nahi", "जर्मनी बिल्कुल नहीं"]) { assert.equal(settledCountry(t), undefined, t); assert.equal(settledCountry(t, true), undefined, t); }
  for (const t of ["I am thinking of Germany", "Germany sochta hoon", "Germany jaane ka soch raha hoon", "I don't know, Germany", "mujhe Germany jana hai, pata nahi", "mujhe Germany jana hai lekin pata nahi", "Germany is my first choice but I'm not sure",
    "Germany is too expensive", "Germany bahut mehenga hai", "मुझे जर्मनी जाना है, पता नहीं"]) assert.equal(settledCountry(t, true), undefined, t);
  for (const [t, c] of [["I visited Germany last year and loved it, I want to study in Germany", "germany"], ["I went to Germany last year, I want Ireland", "ireland"], ["I want Germany not Canada", "germany"], ["Canada nahi, Germany", "germany"],
    ["I want Germany, maybe later Canada", "germany"], ["I was thinking of Canada but now I want Germany", "germany"], ["I want to go to Germany but I don't know which university", "germany"], ["mujhe Germany jana hai, pata nahi kaise", "germany"],
    ["I don't know German but I want to go to Germany", "germany"], ["I want Germany but it is expensive", "germany"], ["Mujhe Germany jana hai", "germany"], ["Germany bahut mehenga hai, Ireland jana hai", "ireland"]] as const) assert.equal(settledCountry(t, true), c, t);
});
test("review 5: a country the student knows nothing about is not settled; a choice beside it is", () => {
  for (const t of ["Germany ke bare me pata nahi", "Germany ke baare mein mujhe kuch pata nahi", "जर्मनी के बारे में पता नहीं", "I don't know much about Germany", "no idea about Germany"]) assert.equal(settledCountry(t, true), undefined, t);
  for (const t of ["Mujhe Germany jana hai, wahan ke bare me pata nahi hai", "I want to go to Germany but I don't know much about it"]) assert.equal(settledCountry(t, true), "germany", t);
});

// ---- 29 Dec, live round 13: what still went wrong after the release ----
import { handOffOnly, leaningCountry } from "../src/tools/catalog.js";
import { createModelLanguageDetector } from "../src/student/lang.js";
import { yearsReplyFixed } from "../src/student/career-facts.js";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { fieldIn } from "../src/tools/navigate.js";
const LIVE_BROWSE = [
  "Your best next step this week is to check the course structures and module lists for computer science at University College Dublin and Trinity College Dublin to see which curriculum fits your goals. You can do this by visiting their official admissions pages to review the specific subjects and entry requirements offered.\n\nWould you prefer to focus on software development or artificial intelligence modules?",
  "Your next step this week is to check the course structures and specific entry requirements for computer science at Trinity College Dublin or University College Dublin. Look at their official admissions pages to see what specific modules, English language scores, and application deadlines apply to your background.\n\nWould you like to look at Trinity College Dublin or University College Dublin first?",
];
test("next step: two live replies that only send the student to read university pages are no step; replies with a real act or figure are", () => {
  for (const m of LIVE_BROWSE) assert.equal(handOffOnly(m, "fine, what is my next step?", true), true, m.slice(0, 80));
  for (const m of ["Book your IELTS test this month, then shortlist universities that accept your score.", "Shortlist 3 universities in Ireland, then compare their fees.", "Ask two teachers for recommendation letters before you look at university websites.",
    "Talk to your parents about the budget first, then pick universities.", "Apply through uni-assist for the German universities you pick.", "Write down what matters most to you: cost, language or work."]) assert.equal(handOffOnly(m, "what is my next step?", true), false, m);
  assert.equal(handOffOnly(LIVE_BROWSE[0]!, "Is Trinity a good university?", false), false, "only a next-step ask");
});
test("graph (guest): the live T-24 talk ends in the finder for Ireland with the one open point, not in admissions pages", async () => {
  const context = [{ q: "Germany or Ireland for computer science?", a: "Germany has many programmes with low tuition. Ireland teaches in English.\n\nWhich one thing matters most to you?" },
    { q: "I prefer English-speaking countries", a: "For computer science, I'd explore Ireland first because it fits your preference for an English-speaking country. Germany also offers programmes taught in English." }];
  for (const m of LIVE_BROWSE) {
    const r = await guest("fine, what is my next step?", m, context);
    assert.doesNotMatch(r.message ?? "", /Trinity|admissions pages/u);
    assert.match(r.message ?? "", /Your next step: open the University Finder[\s\S]*bachelor's or a master's\?/u);
    assert.match(JSON.stringify(r.ui ?? []), /ireland/iu);
  }
});
test("graph (guest): a next step that weighs the two countries once more becomes the finder for the one that was leaned to", async () => {
  const context = [{ q: "Germany aur Canada me se CS masters ke liye kaunsa sahi rahega?", a: "Mera jhukaav Germany ki taraf hai kyunki wahan public universities mein tuition fees ya to nahi hoti ya bahut kam hoti hai. Canada mein kharcha zyada hai." }];
  const r = await guest("What is my next step?", "Compare tuition and living costs in Germany and Canada against your budget. Germany is cheaper and Canada has more work options.", context);
  assert.match(r.message ?? "", /open the University Finder/u, r.message);
  assert.match(JSON.stringify(r.ui ?? []), /germany/iu);
  const open = await guest("What is my next step?", "Compare tuition and living costs in Germany and Canada against your budget.", [{ q: "Germany or Canada for a master's in computer science?", a: "Both fit. It depends on your budget." }]);
  assert.doesNotMatch(open.message ?? "", /University Finder with what/u, "no country settled: nothing is picked for the student");
});
test("CS next to a degree word is computer science, CS alone is not", () => {
  for (const t of ["CS masters in Germany", "masters in CS", "MS in CS", "CS ms abroad", "master's in cs"]) assert.equal(fieldIn(t), "computer science", t);
  for (const t of ["CS in Germany", "I want to become a CS", "CS course after 12th", "CSIR exam", "physics masters"]) assert.notEqual(fieldIn(t), "computer science", t);
});
test("a lean with its reason in the same clause is read, a refusal is not", () => {
  assert.equal(leaningCountry("Mera jhukaav Germany ki taraf hai kyunki wahan public universities mein tuition fees ya to nahi hoti ya bahut kam hoti hai."), "germany");
  assert.equal(leaningCountry("मेरा झुकाव जर्मनी की तरफ़ है क्योंकि वहाँ ट्यूशन फ़ीस नहीं होती।"), "germany");
  assert.equal(leaningCountry("I would not lean towards Germany because the language is hard."), undefined);
});
test("two careers in one years question: a longer career name is one career, and the Hinglish wording is Hinglish even when the model says English", async () => {
  const q = "software engineer ya actuary, kisme kam saal lagte hain?";
  assert.equal(detectLanguageOffline(q).lang, "hi-Latn");
  const fixed = yearsReplyFixed(q, "Software engineering takes fewer years. An actuary takes six to ten years.", "hi-Latn");
  assert.match(fixed, /^Software developer mein kam saal[\s\S]*actuary mein poori tarah qualify hone mein 5 se 8 saal/u);
  const model = createModelLanguageDetector(new MockProvider({ responses: { "lang-detect": { lang: "en", confidence: 0.9 } as never } }));
  assert.equal((await model(q)).lang, "hi-Latn");
  for (const t of ["Tell me about the Saal Museum in Germany", "Is Hain a good surname for a visa form?", "How many years does a CA take?", "Which is better, Mein Kampf history or Aur design?"]) assert.equal((await model(t)).lang, "en", t);
});
test("a follow-up about documents keeps its country in the usual wordings", () => {
  const context = [{ q: "How do I apply for a master's in Germany?", a: "Applying to a German university from India, step by step." }];
  for (const t of ["What documents will I need?", "What papers should I keep ready?", "Which documents must I submit?", "mujhe kaunse documents dene honge?", "मुझे कौन से दस्तावेज़ चाहिए?"]) assert.match(resolveGuestFollowUp(t, context), /germany|जर्मनी/iu, t);
});
// ---- 29 Dec, review of the live repairs ----
test("next step: an instruction to check a requirement or fee of the programmes is a real step, not a visit", () => {
  for (const m of ["Check the language requirement of each programme.", "Compare the programme fees and check eligibility.", "Check whether the programme is taught in English."]) assert.equal(handOffOnly(m, "what is my next step?", true), false, m);
});
test("graph (guest): a next step with a real act stays although it names two countries", async () => {
  const context = [{ q: "Germany or Canada for a CS masters?", a: "I'd start with Germany because public universities there charge little or no tuition." }];
  const r = await guest("What should I do next?", "Germany has low fees. Canada needs a study permit as well.", context);
  assert.match(r.message ?? "", /Canada needs a study permit/u, r.message);
});
test("next step: only looking at programmes is still a visit, not a step (review, 29 Dec)", () => {
  for (const m of ["Look at programmes in Germany and shortlist a few.", "Explore programmes that match your interest.", "Visit the programme pages to see what suits you.", "Look through the programmes and pick three."])
    assert.equal(handOffOnly(m, "what is my next step?", true), true, m);
  for (const m of ["Review the programme fees.", "Check the programme deadline.", "Check the eligibility of each programme."]) assert.equal(handOffOnly(m, "what is my next step?", true), false, m);
});
test("a CS programme is not settled as computer science; M.Tech in CS is", () => {
  for (const t of ["CS programme after 12th", "cs programs", "CS programme"]) assert.equal(fieldIn(t), undefined, t);
  for (const t of ["M.Tech in CS", "B.Tech in CS", "CS M.Tech"]) assert.equal(fieldIn(t), "computer science", t);
});
test("a country the student knows little about is not settled, with the negation before the verb too", () => {
  for (const t of ["Germany ke bare me bahut kuch nahi pata", "Germany ke baare mein nahi pata", "जर्मनी के बारे में ज़्यादा नहीं पता"]) assert.equal(settledCountry(t, true), undefined, t);
  assert.equal(settledCountry("Germany jaana hai", true), "germany");
});
