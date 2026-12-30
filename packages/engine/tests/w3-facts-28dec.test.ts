// 28 Dec 2026 (wave 3, unit "facts"): official, dated facts for study-abroad questions the graders found thin.
// Germany cost split (tuition and living on two lines), Germany application steps (APS, uni-assist), scholarships open to Indian students
// (UK, Germany, Canada, France, bachelor's and master's kept apart). Every page below was opened on 28 Dec 2026; none was read from a search excerpt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { FIGURES, documentsHint, STUDY_BUDGETS, figureSources, germanyApplyFacts, germanyApplySteps, indiaScholarships, isOfficialSource, studyBudgetFor, studyCostLine } from "../src/tools/catalog.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const LANGS = ["en", "hi-Latn", "hi"] as const;
const DE = FIGURES.find((f) => f.id === "de_blocked_account")!;
const UK_FIG = FIGURES.find((f) => f.id === "uk_living_funds")!;
const lines = (s: string): string[] => s.split("\n").map((x) => x.trim()).filter((x) => x !== "");
const allOfficialHttps = (sources: readonly { url?: string | undefined; title?: string | undefined }[]): void => {
  assert.ok(sources.length > 0, "sources");
  for (const s of sources) {
    assert.match(s.url ?? "", /^https:\/\//u, s.url);
    assert.ok(isOfficialSource(s), `not an official host: ${s.url}`);
  }
};
const START = { en: "Fees in Germany:", "hi-Latn": "Germany mein fees:", hi: "जर्मनी में फीस:" } as const;
const LIVE = { en: "Living in Germany:", "hi-Latn": "Germany mein rehna:", hi: "जर्मनी में रहना:" } as const;

test("28 Dec (T-01): the cost of a master's in Germany shows tuition and living as two separate lines, with their sources", () => {
  for (const lang of LANGS) {
    const out = studyCostLine(DE, lang, "How much does a master's in Germany cost?", "");
    const rows = lines(out);
    assert.equal(rows.length, 2, out);
    const [tuition, living] = rows as [string, string];
    assert.ok(tuition.startsWith(START[lang]), tuition);
    assert.ok(living.startsWith(LIVE[lang]), living);
    assert.match(tuition, /€70–€430/u);
    assert.match(tuition, /€1,500/u, "Baden-Württemberg");
    assert.match(tuition, /€4,000/u, "TUM master's");
    assert.match(tuition, /€6,000/u);
    assert.match(tuition, /€4,600/u, "the rise from winter 2027/28");
    assert.doesNotMatch(tuition, /€2,000|€3,000|€2,300/u, "no bachelor's amount on a master's ask");
    assert.match(living, /€850/u);
    assert.match(living, /2021/u, "the survey year is named");
    assert.doesNotMatch(living, /€1,500|€4,000|tuition|ट्यूशन/iu, "living line holds no tuition");
    assert.match(out, lang === "en" ? /28 Dec 2026/u : lang === "hi" ? /28 दिसंबर 2026/u : /28 Dec 2026/u);
  }
  const sources = figureSources(DE, studyCostLine(DE, "en", "How much does a master's in Germany cost?", "") + DE.lines.en);
  allOfficialHttps(sources);
  const hosts = sources.map((s) => new URL(s.url!).hostname);
  for (const h of ["www.daad.de", "www.tum.de", "www.studierendenwerke.de", "india.diplo.de"]) assert.ok(hosts.includes(h), `${h} in ${hosts.join()}`);
  assert.equal(new Set(sources.map((s) => s.id)).size, sources.length, "ids are distinct");
});

test("28 Dec (T-01): a bachelor's ask gets the bachelor's TUM amounts only; no level named gets none of them", () => {
  const bach = lines(studyCostLine(DE, "en", "How much does a bachelor's in Germany cost?", ""))[0]!;
  assert.match(bach, /€2,000/u);
  assert.match(bach, /€3,000/u);
  assert.match(bach, /€2,300/u);
  assert.doesNotMatch(bach, /€4,000|€6,000|€4,600/u);
  const open = lines(studyCostLine(DE, "en", "How much does it cost to study in Germany?", ""));
  assert.equal(open.length, 2);
  assert.doesNotMatch(open[0]!, /€2,000|€3,000|€4,000|€6,000/u, "level unknown: no TUM amount");
  assert.match(open[0]!, /€1,500/u);
  const sources = figureSources(DE, open.join("\n") + DE.lines.en);
  assert.ok(!sources.some((s) => s.url!.includes("tum.de")), "no TUM page when no TUM amount stands");
});

test("28 Dec (T-01): a living or visa ask, another country, or text the reply already said gets no cost block", () => {
  for (const q of ["Living cost in Germany for a student?", "Germany student visa funds requirement?", "How much money should I have in my account for Germany?"]) assert.equal(studyCostLine(DE, "en", q, ""), "", q);
  assert.equal(studyCostLine(UK_FIG, "en", "How much does a master's in the UK cost?", ""), "");
  assert.equal(studyCostLine(DE, "en", "How much does a master's in Germany cost?", "State universities charge €70 to €430 a semester."), "");
});

test("28 Dec (T-13): how to apply to Germany gets APS, uni-assist, language and visa money, in three languages, with official pages", () => {
  const asks = ["How do I apply to a university in Germany from India?", "Steps to apply for a master's in Germany", "Germany mein masters ke liye apply kaise karein?", "जर्मनी में एडमिशन के लिए आवेदन कैसे करें?"];
  for (const q of asks) {
    for (const lang of LANGS) {
      const r = germanyApplyFacts(q, lang);
      assert.ok(r, `${q} / ${lang}`);
      assert.match(r.message, /APS/u);
      assert.match(r.message, /uni-assist/u);
      assert.match(r.message, /€75/u);
      assert.match(r.message, /€30(?!\d)/u);
      assert.match(r.message, /DSH/u);
      assert.match(r.message, /€11,904/u, "visa money is the curated figure");
      assert.match(r.message, /€992/u);
      assert.ok(r.message.length <= 1800, `${r.message.length}`);
      assert.doesNotMatch(r.message, /guarantee|you will get|pakka|गारंटी/iu);
      assert.match(r.message, lang === "hi" ? /28 दिसंबर 2026/u : /28 Dec 2026/u);
      const hosts = r.sources.map((s) => new URL(s.url!).hostname);
      for (const h of ["aps-india.de", "www.uni-assist.de"]) assert.ok(hosts.includes(h), `${h} in ${hosts.join()}`);
      allOfficialHttps(r.sources);
    }
  }
});

test("28 Dec (T-13): the dMAT line is for master's asks only; a bachelor's ask has none", () => {
  const master = germanyApplyFacts("How do I apply for a master's in Germany?", "en")!.message;
  assert.match(master, /dMAT/u);
  assert.match(master, /€150/u);
  assert.match(master, /16 Jan 2027/u);
  assert.match(master, /13 Mar 2027/u);
  const bach = germanyApplyFacts("How do I apply for a bachelor's in Germany?", "en")!.message;
  assert.doesNotMatch(bach, /dMAT/u);
  assert.doesNotMatch(germanyApplyFacts("How do I apply to Germany?", "en")!.message, /dMAT/u, "no level named: no dMAT step (28 Dec review)");
});

test("28 Dec (T-13): the wrong country, two countries, a money ask, a scholarship ask and an unrelated question get no apply steps", () => {
  for (const q of ["How do I apply to a university in the UK?", "How do I apply to Germany or Canada?", "What is the capital of Germany?", "How much does it cost to study in Germany?",
    "How do I apply for a scholarship in Germany?", "What is the blocked account amount for Germany?", "Can I apply for a job in Germany?", "Tell me a joke about Germany"]) {
    assert.equal(germanyApplyFacts(q, "en"), undefined, q);
  }
});

test("28 Dec (T-14, T-20): scholarships for Indian students, per country, bachelor's and master's kept apart", () => {
  const uk = indiaScholarships("Scholarships for Indian students in the UK for a master's", "en")!;
  assert.match(uk.message, /Commonwealth/u);
  assert.match(uk.message, /£1,712/u);
  assert.match(uk.message, /£2,000/u);
  assert.match(uk.message, /20 Oct 2026/u);
  assert.doesNotMatch(uk.message, /bachelor/iu);
  assert.equal(indiaScholarships("Scholarships for Indian students in the UK for a bachelor's", "en"), undefined, "no bachelor's item for the UK");
  const de = indiaScholarships("Scholarships in Germany for Indian students", "en")!;
  assert.match(de.message, /Deutschlandstipendium/u);
  assert.match(de.message, /€300/u);
  const ca = indiaScholarships("scholarships for indian students in canada for bachelors", "en")!;
  assert.match(ca.message, /Pearson/u);
  assert.match(ca.message, /6 Nov 2026/u);
  assert.equal(indiaScholarships("scholarships for indian students in canada for masters", "en"), undefined, "Pearson is for a first degree");
  const fr = indiaScholarships("Are there scholarships for Indian students in France for masters?", "en")!;
  assert.match(fr.message, /Eiffel/u);
  assert.match(fr.message, /6 Jan 2027/u);
  assert.match(fr.message, /29/u);
  assert.equal(indiaScholarships("France scholarship for bachelor's", "en"), undefined);
  const both = indiaScholarships("Scholarships in Germany for bachelor's and master's", "en")!;
  assert.match(both.message, /Deutschlandstipendium/u);
});

test("28 Dec (T-14, T-20): scholarship text in three languages names its amount, window, date checked, and official https pages", () => {
  for (const lang of LANGS) {
    for (const [q, amount] of [["Scholarships for Indian students in the UK for a master's", "£1,712"], ["Germany scholarships for Indian students", "€300"], ["Canada scholarships for bachelor's, Indian student", "Pearson"], ["France scholarship for masters", "Eiffel"]] as const) {
      const r = indiaScholarships(q, lang);
      assert.ok(r, `${q}/${lang}`);
      assert.ok(r.message.includes(amount), `${q}/${lang}: ${r.message}`);
      assert.match(r.message, lang === "hi" ? /28 दिसंबर 2026/u : /28 Dec 2026/u);
      assert.ok(lines(r.message).filter((l) => l.startsWith("•")).length <= 4 * 5, "short");
      assert.doesNotMatch(r.message, /you will get|guarantee|pakka|गारंटी/iu);
      allOfficialHttps(r.sources);
      assert.equal(new Set(r.sources.map((s) => s.id)).size, r.sources.length);
    }
  }
  const hosts = indiaScholarships("Scholarships for Indian students in the UK for a master's", "en")!.sources.map((s) => new URL(s.url!).hostname);
  assert.ok(hosts.includes("cscuk.fcdo.gov.uk"), hosts.join());
});

test("28 Dec: a scholarship ask for a country with no entry, two countries, a PhD, another topic or distress gets nothing from this table", () => {
  for (const q of ["Scholarships for Indian students in Australia", "Scholarships in Germany and Canada", "PhD scholarships in Germany", "Scholarships in Ireland for Indian students",
    "How much is the fee in Germany?", "I am so stressed, scholarships in Germany?", "What is a scholarship?", "Scholarships for my 10 year old child in the UK"]) {
    assert.equal(indiaScholarships(q, "en"), undefined, q);
  }
});

test("28 Dec: documents for a degree in Germany add the APS certificate and uni-assist; another country and the visa-only ask are unchanged", () => {
  const de = documentsHint("what documents do I need to apply for a masters in Germany?");
  assert.match(de, /statement of purpose/u);
  assert.match(de, /APS/u);
  assert.match(de, /uni-assist/u);
  assert.doesNotMatch(documentsHint("what documents do I need to apply for a masters in Canada?"), /APS|uni-assist/u);
  assert.equal(documentsHint("documents for a German student visa"), "");
});

test("28 Dec: the new pages count as official hosts, a look-alike does not", () => {
  for (const url of ["https://aps-india.de/dmat/", "https://www.studierendenwerke.de/en/topics/student-finance/costs-of-study", "https://www.deutschlandstipendium.de/deutschlandstipendium/en/home/home_node.html",
    "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-masters-scholarships/", "https://future.utoronto.ca/pearson/about/", "https://www.campusfrance.org/en/france-excellence-eiffel-scholarship-program"]) {
    assert.ok(isOfficialSource({ url }), url);
  }
  for (const url of ["https://aps-india.de.example.com/", "https://notaps-india.de/", "https://studierendenwerke.de.evil.example/"]) assert.ok(!isOfficialSource({ url }), url);
});

function guest(reply: string) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: reply } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: reply, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

test("28 Dec (T-01) graph: the general card for a master's in Germany shows living and fees as two lines, with the fee of that level only", async () => {
  const out = await guest("Most state universities charge no tuition.")("How much does a master's in Germany cost?");
  const m = out.response.message ?? "";
  assert.match(m, /\nLiving: €11,904[^\n]*€850[^\n]*2021[^\n]*\nFees: [^\n]*€1,500/u, m);
  assert.match(m, /€4,000/u, "the master's fee at the university that charges one");
  assert.doesNotMatch(m, /€2,000/u, "not the bachelor's one");
  const hosts = out.response.sources.map((s) => new URL(s.url!).hostname);
  for (const h of ["india.diplo.de", "www.daad.de", "www.studierendenwerke.de"]) assert.ok(hosts.includes(h), `${h} in ${hosts.join()}`);
});

test("28 Dec (T-01) graph: an ask that names a subject gets tuition and living on two lines above the visa figure", async () => {
  const out = await guest("Most state universities charge no tuition.")("How much is the total cost of a master's in engineering in Germany?");
  const m = out.response.message ?? "";
  assert.match(m, /Fees in Germany: [^\n]*€1,500[^\n]*€4,000[^\n]*\n\nLiving in Germany: [^\n]*€850[^\n]*\n\nOfficial figure[^\n]*€11,904/u, m);
  const hosts = out.response.sources.map((s) => new URL(s.url!).hostname);
  for (const h of ["www.daad.de", "www.tum.de", "www.studierendenwerke.de"]) assert.ok(hosts.includes(h), `${h} in ${hosts.join()}`);
});

// ---- 28 Dec review fixes (items 1 to 8) ----
const apply = (q: string, lang: (typeof LANGS)[number] = "en") => germanyApplyFacts(q, lang);

test("28 Dec review 1: visa, status, PhD and non-India asks get no apply steps, in three languages", () => {
  for (const q of ["How do I apply for a Germany student visa?", "Germany visa application kaise kare", "जर्मनी वीज़ा के लिए आवेदन कैसे करें",
    "What is the status of my application to Germany?", "Germany ke liye application ka status kya hai", "जर्मनी के आवेदन का स्टेटस क्या है",
    "How do I apply for a PhD in Germany?", "Germany mein PhD ke liye apply kaise karein", "जर्मनी में पीएचडी के लिए आवेदन कैसे करें",
    "I am a German school leaver, how do I apply to TU Berlin", "Main German hoon, Germany mein apply kaise karu", "मैं जर्मन नागरिक हूँ, जर्मनी में आवेदन कैसे करूँ"]) assert.equal(apply(q), undefined, q);
});

test("28 Dec review 4: a German university or college counts as Germany; German language or course does not", () => {
  for (const q of ["How do I apply to a German university for MBA?", "German college mein apply kaise karein", "जर्मन यूनिवर्सिटी में आवेदन कैसे करें", "Apply to a German university for a master's"])
    for (const lang of LANGS) assert.ok(apply(q, lang), `${q} / ${lang}`);
  for (const q of ["How do I apply for a German language course?", "German course ke liye apply kaise karein", "जर्मन भाषा कोर्स के लिए आवेदन कैसे करें"]) assert.equal(apply(q), undefined, q);
  assert.ok(documentsHint("What documents do I need to apply to a German university for a master's?").includes("APS"), "documents hint");
});

test("28 Dec review 2: no level, no dMAT; class 12 is bachelor's; after a B.Tech or graduation is master's", () => {
  const dmat = (q: string): boolean => /dMAT/u.test(apply(q)!.message);
  assert.equal(dmat("How do I apply to a university in Germany?"), false);
  assert.equal(dmat("I am in class 12, how do I apply to Germany?"), false);
  assert.equal(dmat("12th ke baad Germany mein apply kaise karein"), false);
  assert.equal(dmat("मैं बारहवीं के बाद जर्मनी में आवेदन कैसे करूँ"), false);
  assert.equal(dmat("After my B.Tech how do I apply to Germany?"), true);
  assert.equal(dmat("BTech ke baad Germany mein apply kaise karein"), true);
  assert.equal(dmat("बीटेक के बाद जर्मनी में आवेदन कैसे करें"), true);
  assert.equal(dmat("After graduation how do I apply to Germany?"), true);
  for (const lang of LANGS) {
    const out = studyCostLine(DE, lang, "What is the cost of studying in Germany after my B.Tech?", "");
    assert.match(out, /€4,000/u, lang);
    assert.doesNotMatch(out, /€2,000|€3,000/u, lang);
  }
  assert.match(studyCostLine(DE, "hi-Latn", "BTech ke baad Germany mein padhai ka kharcha kitna hai?", ""), /€4,000/u);
  assert.match(studyCostLine(DE, "hi", "बीटेक के बाद जर्मनी में पढ़ाई का खर्च कितना है?", ""), /€4,000/u);
  assert.match(studyCostLine(DE, "en", "What is the cost of studying in Germany after class 12?", ""), /€2,000/u);
});

test("28 Dec review 3: a class 12 student gets one plain line to check entry with the university, in three languages", () => {
  for (const [q, lang] of [["I am in class 12, how do I apply to Germany?", "en"], ["12th ke baad Germany mein apply kaise karein", "hi-Latn"], ["मैं बारहवीं के बाद जर्मनी में आवेदन कैसे करूँ", "hi"]] as const) {
    const m = apply(q, lang)!.message;
    assert.match(m, lang === "en" ? /Class 12[^\n]*university[^\n]*uni-assist/u : lang === "hi-Latn" ? /Class 12[^\n]*university[^\n]*uni-assist/u : /12वीं[^\n]*यूनिवर्सिटी[^\n]*uni-assist/u, m);
  }
  assert.doesNotMatch(apply("After my B.Tech how do I apply to Germany?")!.message, /Class 12/u);
});

test("28 Dec review 6: the dMAT step names the registration date and the fields as the APS page does", () => {
  for (const lang of LANGS) {
    const m = apply(lang === "hi" ? "बीटेक के बाद जर्मनी में आवेदन कैसे करें" : lang === "hi-Latn" ? "BTech ke baad Germany mein apply kaise karein" : "After my B.Tech how do I apply to Germany?", lang)!.message;
    assert.match(m, lang === "hi" ? /29 जून 2026/u : /29 June 2026/u, lang);
    for (const w of ["B.Tech", "B.Eng"]) assert.ok(m.includes(w), `${w} ${lang}`);
    if (lang === "en") for (const w of ["Commerce", "Economics", "Business", "Management", "Tourism", "exempt"]) assert.ok(m.includes(w), w);
  }
});

test("28 Dec review 5: a scholarship ask that names a second country gets no single-country list", () => {
  for (const q of ["Scholarships for Indian students in the UK and UAE", "Scholarships for Indian students in Germany or Dubai", "scholarships in Japan and Germany for Indian students",
    "Scholarships in Singapore or the UK for a master's", "Scholarships in Scotland and Germany for Indian students", "UK aur Germany ke alawa Dubai mein scholarship", "जर्मनी या यूएई में भारतीय छात्रों के लिए स्कॉलरशिप", "जर्मनी और जापान में स्कॉलरशिप"])
    assert.equal(indiaScholarships(q, "en"), undefined, q);
  assert.ok(indiaScholarships("Scholarships in Germany for Indian students", "en"));
  assert.ok(indiaScholarships("जर्मनी में भारतीय छात्रों के लिए स्कॉलरशिप", "hi"));
});

test("28 Dec review 8: the Germany card names a level's fee only when the ask names that level", () => {
  for (const lang of LANGS) {
    const bach = studyBudgetFor("de", "How much does a bachelor's in Germany cost?", lang), mast = studyBudgetFor("de", "How much does a master's in Germany cost?", lang), none = studyBudgetFor("de", "How much does it cost to study in Germany?", lang);
    assert.match(bach.message, /€2,000/u); assert.doesNotMatch(bach.message, /€4,000|€6,000/u);
    assert.match(mast.message, /€4,000/u); assert.doesNotMatch(mast.message, /€2,000|€3,000/u);
    assert.doesNotMatch(none.message, /€2,000|€4,000|TUM/u);
    assert.ok(bach.sources.some((x) => x.url?.includes("tum.de")) && mast.sources.some((x) => x.url?.includes("tum.de")));
    assert.ok(!none.sources.some((x) => x.url?.includes("tum.de")));
    assert.match(mast.message, /\n\n[^\n]*\?$/u, "the question still ends the card");
  }
  assert.equal(studyBudgetFor("nl", "x", "en").message, STUDY_BUDGETS.nl.message.en);
});

// ---- 28 Dec: the checked steps and the scholarship list inside the chat's answers ----
const WEB_BLOG = [{ url: "https://www.somestudyblog.com/germany", title: "Blog" }];
function site(reply: string, opts: { sources?: { url: string; title: string }[]; nextAsk?: string; partner?: "vidysea-dev" | "pathlynks-preprod" } = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: reply, ...(opts.nextAsk ? { nextAsk: opts.nextAsk } : {}) } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: reply, sources: opts.sources ?? [] })), detectLanguage: async (t: string) => detectLanguageOffline(t),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  } as unknown as StudentGraphDeps;
  return async (text: string, context?: { q: string; a: string }[]) => {
    const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: opts.partner ?? "pathlynks-preprod", ...(context ? { context } : {}) } as never);
    return { state: out.response.state, basis: out.response.answerBasis, m: out.response.message ?? "", urls: out.response.sources.map((s) => s.url ?? "") };
  };
}
const MODEL = "Check each university page and prepare your papers early.";
const LEAD = { en: "Applying to a German university from India, step by step:", "hi-Latn": "India se German university mein apply karne ke steps:", hi: "भारत से जर्मन यूनिवर्सिटी में आवेदन के चरण:" } as const;

test("28 Dec (T-13) graph: a how-to-apply ask for Germany gets the checked steps and official pages only, in three languages, on both sites", async () => {
  for (const partner of ["vidysea-dev", "pathlynks-preprod"] as const) {
    for (const [q, lang] of [["How do I apply to a university in Germany from India?", "en"], ["Germany mein masters ke liye apply kaise karein?", "hi-Latn"], ["जर्मनी में मास्टर्स के लिए आवेदन कैसे करें?", "hi"]] as const) {
      const out = await site(MODEL, { sources: WEB_BLOG, partner })(q);
      assert.ok(out.m.startsWith(LEAD[lang]), `${partner}/${q}: ${out.m}`);
      assert.equal(out.state, "ok");
      assert.equal(out.basis, "web");
      assert.ok(!out.m.includes(MODEL), "the model summary is replaced");
      assert.ok(!out.urls.some((u) => u.includes("somestudyblog")), out.urls.join());
      assert.ok(out.urls.some((u) => u.startsWith("https://aps-india.de/")) && out.urls.some((u) => u.startsWith("https://www.uni-assist.de/")), out.urls.join());
      assert.equal(out.m.split("€11,904").length - 1, 1, "the visa money stands once");
      assert.match(out.m, lang === "en" ? /Are you planning a bachelor's or a master's\?/u : lang === "hi-Latn" ? /kaunsa subject/u : /कौन सा विषय/u, "one question back");
    }
  }
});

test("28 Dec (T-13) graph: with the level and the subject named the steps ask neither again", async () => {
  const out = await site(MODEL)("How do I apply for a master's in computer science in Germany?");
  assert.ok(out.m.startsWith(LEAD.en), out.m);
  assert.doesNotMatch(out.m, /Which subject do you want|bachelor's or a master's\?/u);
});

test("28 Dec (T-13) graph: a named university keeps its own answer above the steps, with the web page still cited", async () => {
  const out = await site(MODEL, { sources: WEB_BLOG })("How do I apply to TU Munich for a master's in Germany?");
  assert.ok(out.m.startsWith(MODEL), out.m);
  assert.ok(out.m.includes(LEAD.en), out.m);
  assert.ok(out.urls.some((u) => u.includes("aps-india.de")), out.urls.join());
  assert.ok(!out.urls.some((u) => u.includes("somestudyblog")), "30 Dec (w19): beside official pages the blog is no longer shown (was: shown, after them)");
});

test("28 Dec (T-13) graph: steps stand once in a talk; a deadline, documents or other-country ask keeps its own answer", async () => {
  const q = "How do I apply to a university in Germany from India?";
  const again = await site(MODEL)("How do I apply in Germany then?", [{ q, a: `${LEAD.en}\n1. Pick the course` }]);
  assert.ok(!again.m.includes(LEAD.en), again.m);
  const docs = await site(MODEL)("What documents do I need for it?", [{ q, a: "You apply on the university page." }]);
  assert.ok(!docs.m.includes(LEAD.en), docs.m);
  for (const other of ["What is the deadline to apply in Germany?", "How do I apply to a university in Canada?", "What documents do I need to apply for a master's in Germany?"]) {
    const out = await site(MODEL)(other);
    assert.ok(!out.m.includes(LEAD.en), `${other}: ${out.m}`);
  }
});

test("28 Dec (T-13) graph: a stressed student never gets the steps in place of care", async () => {
  const out = await site(MODEL)("I am so stressed and scared, how do I apply to Germany?");
  assert.ok(!out.m.includes(LEAD.en), out.m);
});

test("28 Dec (T-14, T-20) graph: a scholarship ask with no web source gets the checked list and one question; a sourced web answer keeps its own text", async () => {
  const web = "Two awards fit engineering students in Germany.";
  const plain = await site(web)("Are there scholarships for Indian students in Germany?");
  assert.match(plain.m, /Deutschlandstipendium/u);
  assert.match(plain.m, /Are you planning a bachelor's or a master's\?/u);
  assert.ok(plain.urls.length > 0 && plain.urls.every((u) => u.startsWith("https://")), plain.urls.join());
  const uk = await site(web)("What scholarships are there for a master's in the UK?");
  assert.match(uk.m, /Commonwealth/u);
  assert.match(uk.m, /Which subject do you want to study\?/u);
  const hi = await site(web)("जर्मनी में भारतीय छात्रों के लिए कौन सी छात्रवृत्ति है?");
  assert.match(hi.m, /Deutschlandstipendium/u);
  assert.match(hi.m, /बैचलर्स/u);
  const official = await site(web, { sources: [{ url: "https://www.daad.de/en/", title: "DAAD" }] })("Are there scholarships for Indian students in Germany?");
  assert.ok(official.m.includes(web), "a sourced web answer keeps its own text");
  const explain = await site(web)("How do scholarships work in Germany?");
  assert.doesNotMatch(explain.m, /Deutschlandstipendium/u, explain.m);
  const particular = await site(web, { sources: WEB_BLOG })("Scholarships in Germany for computer science students");
  assert.ok(particular.m.includes(web), particular.m);
  const none = await site(web)("Scholarships in Germany for computer science students");
  assert.match(none.m, /Deutschlandstipendium/u, "no web page to stand on: the checked list");
});

test("28 Dec (T-01) graph: the Germany budget card names the fee of the level asked", async () => {
  const master = await site("Most state universities charge no tuition.")("How much does a master's in Germany cost?");
  const bachelor = await site("Most state universities charge no tuition.")("How much does a bachelor's in Germany cost?");
  assert.notEqual(master.m, bachelor.m);
  assert.doesNotMatch(master.m, /€2,000|€3,000/u, "no bachelor's amount");
  assert.doesNotMatch(bachelor.m, /€4,000|€6,000/u, "no master's amount");
});

test("28 Dec review 9: the question a signed-in follow-up carries never brings the steps or the scholarship list on its own", () => {
  for (const [own, carried] of [["Do I need IELTS?", "How do I apply to a university in Germany?"], ["which is better?", "How do I apply in Germany for masters"]] as const) {
    for (const text of [`${own} (follow-up to: "${carried}")`, `${own} (about the earlier question: "${carried}")`]) assert.equal(germanyApplySteps(text, "en"), undefined, text);
  }
  assert.ok(germanyApplySteps('How do I apply? (about the earlier question: "Universities in Germany for computer science")', "en"), "the country may come from the earlier question");
  for (const text of ['which is better? (about the earlier question: "scholarships for Indian students in the UK")', 'which is better? (follow-up to: "scholarships for Indian students in the UK")']) assert.equal(indiaScholarships(text, "en"), undefined, text);
  assert.ok(indiaScholarships('any scholarships? (about the earlier question: "a master\'s in the UK")', "en"));
});

test("28 Dec review 10: a child or a student before class 12 gets neither the steps nor the list; a class 12 or later student still does", () => {
  for (const who of ["after class 10", "after 10th", "my son is 8 years old,", "I am in class 9,", "10th ke baad", "main 9th mein hoon,", "10वीं के बाद", "दसवीं के बाद", "for my 12 year old daughter"]) {
    assert.equal(germanyApplySteps(`${who} how to apply to a university in Germany`, "en"), undefined, who);
    assert.equal(indiaScholarships(`${who} scholarships for studying in Germany`, "en"), undefined, who);
  }
  for (const who of ["after class 12", "I got 85% in 10th and 90% in 12th,", "12वीं के बाद", "I have 80% in 10th, for masters", "after BTech", "my son wants a master's,"]) {
    assert.ok(germanyApplySteps(`${who} how to apply to a university in Germany`, "en"), who);
  }
});

test("28 Dec review 11: words of distress get neither the steps nor the list, whichever way they are said", () => {
  for (const bad of ["I don't want to live anymore", "jeena nahi chahta", "मुझे जीना नहीं है", "I feel worthless and I can't cope with the pressure", "मुझे बहुत तनाव है,"]) {
    assert.equal(germanyApplySteps(`${bad} how do I apply to a university in Germany`, "en"), undefined, bad);
    assert.equal(indiaScholarships(`${bad} scholarships in Germany`, "en"), undefined, bad);
  }
  assert.equal(indiaScholarships("scholarships and jobs in Germany after my studies", "en"), undefined, "a jobs ask");
});

test("28 Dec review 12 graph: a turn that needs care gets no steps and no list; a named subject is not asked again", async () => {
  for (const q of ["I don't want to live, how do I apply to Germany?", "jeena nahi chahta, Germany mein scholarship kaise milegi"]) {
    const out = await site(MODEL)(q);
    for (const lead of Object.values(LEAD)) assert.ok(!out.m.includes(lead), out.m);
    assert.doesNotMatch(out.m, /Deutschlandstipendium/u, out.m);
  }
  const named = await site("Two awards fit you.")("Scholarships for a master's in computer science in the UK");
  assert.match(named.m, /Commonwealth/u);
  assert.doesNotMatch(named.m, /Which subject do you want to study/u, named.m);
});

test("28 Dec review 13: the steps and the list stand only for a message made wholly of plain study words", () => {
  const steps = (t: string) => germanyApplySteps(t, "en"), list = (t: string) => indiaScholarships(t, "en");
  for (const said of ["I was abused by my teacher;", "my uncle touches me;", "I am being bullied,", "I cannot go on,", "I have no hope left,", "I was raped,", "my parents are abusive,", "ghar mein maar peet hoti hai,",
    "मेरे चाचा मुझे छूते हैं,", "मैं अब और नहीं सह सकता,", "I s u i c i d e,", "sui\u200bcide,", "I took too many pills,", "they are forcing me to marry,", "I am a US citizen,", "I need a hostel,", "my loan was rejected,"]) {
    for (const [f, q] of [[steps, "how do I apply to a university in Germany"], [list, "scholarships in Germany"]] as const) {
      for (const t of [`${said} ${q}`, `${q}, ${said}`, `${q}? (follow-up to: "${said}")`]) assert.equal(f(t), undefined, t);
    }
  }
  for (const topic of ["a passport", "a hostel", "an education loan", "accommodation", "an internship", "a job"]) assert.equal(steps(`how do I apply for ${topic} in Germany`), undefined, topic);
});

test("28 Dec review 14: class 11 and a stated young age get neither; a parent of a class 12 student and a full plain message still do", () => {
  for (const who of ["I'm in class 11,", "grade 11 student,", "I am in 11th,", "11th ke baad", "कक्षा 9 में हूँ,", "मैं 11वीं में हूँ,", "I am 14,", "my child is 14,", "main 16 saal ka hoon,"]) {
    assert.equal(germanyApplySteps(`${who} how do I apply to a university in Germany`, "en"), undefined, who);
    assert.equal(indiaScholarships(`${who} scholarships in Germany`, "en"), undefined, who);
  }
  assert.equal(indiaScholarships("UK scholarship for school students", "en"), undefined);
  for (const q of ["my daughter is in class 12, scholarships for Canada bachelors", "scholarship for UK masters, my daughter is a student", "UK mein masters ke liye scholarship milegi kya?"]) assert.ok(indiaScholarships(q, "en"), q);
  for (const q of ["I have completed B.Tech in mechanical engineering with 7.5 CGPA and 2 years work experience, how do I apply for masters in Germany?", "I'm 17 and in 12th, how do I apply to universities in Germany",
    "What are the steps to apply to German public universities for a master's in computer science?", "जर्मनी की यूनिवर्सिटी में मास्टर्स के लिए अप्लाई कैसे करें?", "I am in 3rd year BTech, how do I apply for masters in Germany"]) assert.ok(germanyApplySteps(q, "en"), q);
});
