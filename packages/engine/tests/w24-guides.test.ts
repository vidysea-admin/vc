// 31 Dec 2026 (w24 guides): "Tell me about studying in Germany / the UK / Canada / Australia / New Zealand" is one checked guide from the code's tables, the same on every device. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { GUIDE_LENGTHS, guideCostFor, setStayClock, studyGuideFor, STUDY_BUDGETS } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Lang = "en" | "hi-Latn" | "hi";
const LANGS: Lang[] = ["en", "hi-Latn", "hi"];
const PLACES = ["de", "uk", "ca", "au", "nz"] as const;
const ASK: Record<(typeof PLACES)[number], Record<Lang, string>> = {
  de: { en: "Tell me about studying in Germany", "hi-Latn": "Germany mein padhai ke baare mein batao", hi: "जर्मनी में पढ़ाई के बारे में बताओ" },
  uk: { en: "Tell me about studying in the UK", "hi-Latn": "UK me padhai ke baare mein batao", hi: "यूके में पढ़ाई के बारे में बताओ" },
  ca: { en: "Tell me about studying in Canada", "hi-Latn": "Canada mein padhai ke baare mein batao", hi: "कनाडा में पढ़ाई के बारे में बताओ" },
  au: { en: "Tell me about studying in Australia", "hi-Latn": "Australia mein padhai ke baare mein batao", hi: "ऑस्ट्रेलिया में पढ़ाई के बारे में बताओ" },
  nz: { en: "Tell me about studying in New Zealand", "hi-Latn": "New Zealand mein padhai ke baare mein batao", hi: "न्यूज़ीलैंड में पढ़ाई के बारे में बताओ" },
};
// Every figure of each guide (the master's money, as the code holds it), as it reads in the three languages.
const FIGS: Record<(typeof PLACES)[number], RegExp[]> = {
  de: [/€12,000–€12,800/u, /₹11\.9–12\.7 (?:lakh|लाख)/u, /€1,500/u, /18 (?:months|mahine|महीने)/u],
  uk: [/£9,000–£30,000/u, /₹10\.6–35\.4 (?:lakh|लाख)/u, /£1,203/u, /£1,570/u, /₹12\.8 (?:lakh|लाख)/u, /18 (?:months|mahine|महीने)/u],
  ca: [/(?:CAN\$|कनाडाई डॉलर )24,028/u, /₹15\.5 (?:lakh|लाख)/u, /(?:CAN\$|कनाडाई डॉलर )23,448/u, /₹15\.1 (?:lakh|लाख)/u, /3 (?:years|saal|साल)/u],
  au: [/AUD 29,710/u, /₹17\.9 (?:lakh|लाख)/u, /(?:no official tuition range|koi official tuition range nahi|कोई आधिकारिक ट्यूशन रेंज नहीं)/u, /3 (?:years|saal|साल)/u],
  nz: [/(?:NZD |न्यूज़ीलैंड डॉलर )20,000/u, /₹10 (?:lakh|लाख)/u, /(?:no official tuition range|koi official tuition range nahi|कोई आधिकारिक ट्यूशन रेंज नहीं)/u, /3 (?:years|saal|साल)/u],
};
// What a line says, by its words: tuition a year / living money the visa asks you to show.
const MEANING: Record<(typeof PLACES)[number], Record<Lang, RegExp[]>> = {
  de: { en: [/living money and semester contributions/u, /no tuition/u], "hi-Latn": [/rehne ke paise/u, /tuition fee nahi/u], hi: [/रहने का खर्च/u, /ट्यूशन फीस नहीं/u] },
  uk: { en: [/Tuition for international master’s students: .* a year/u, /Living money the Student visa asks you to show/u], "hi-Latn": [/tuition fee: har saal/u, /Rehne ka paisa jo Student visa/u], hi: [/ट्यूशन फीस: हर साल/u, /रहने का वह खर्च जो स्टूडेंट वीज़ा/u] },
  ca: { en: [/Tuition for international master’s students: .* a year on average/u, /Living money the study permit asks you to show/u], "hi-Latn": [/tuition fee: har saal/u, /Rehne ka paisa jo study permit/u], hi: [/ट्यूशन फीस: हर साल/u, /रहने का वह खर्च जो स्टडी परमिट/u] },
  au: { en: [/Living money the Student visa asks you to show: AUD 29,710 a year/u], "hi-Latn": [/Rehne ka paisa jo Student visa/u], hi: [/रहने का वह खर्च जो स्टूडेंट वीज़ा/u] },
  nz: { en: [/Living money the student visa asks you to show: NZD 20,000 a year/u], "hi-Latn": [/Rehne ka paisa jo student visa/u], hi: [/रहने का वह खर्च जो स्टूडेंट वीज़ा/u] },
};
const LATIN_OK = new Set(["pathlynks", "vidysea", "vc", "ielts", "toefl", "mba", "phd", "llm", "ms", "usd", "inr", "gbp", "eur", "aud", "cad", "nz", "uk", "usa"]);
const latin = (t: string): string[] => (t.replace(/https?:\/\/\S+/gu, " ").match(/[A-Za-z][A-Za-z0-9]*/gu) ?? []).filter((w) => !LATIN_OK.has(w.toLowerCase()));
const bullets = (m: string): string[] => m.split("\n").filter((l) => l.startsWith("- "));

test("w24 guides: each country in three languages has every figure with its meaning, short, one question, https sources", () => {
  for (const p of PLACES) for (const l of LANGS) {
    const g = studyGuideFor(ASK[p][l], l);
    assert.ok(g, `${p} ${l}`); assert.equal(g.place, p);
    for (const re of FIGS[p]) assert.match(g.message, re, `${p} ${l}: ${g.message}`);
    for (const re of MEANING[p][l]) assert.match(g.message, re, `${p} ${l}: ${g.message}`);
    assert.ok(g.message.length <= 900, `${p} ${l}: ${g.message.length}`);
    assert.equal((g.message.match(/[?？]/gu) ?? []).length, 1, g.message);
    assert.equal(bullets(g.message).length, 3, g.message);
    assert.ok(g.sources.length >= 3 && g.sources.every((x) => x.url?.startsWith("https://")), JSON.stringify(g.sources));
    assert.ok(g.message.endsWith(l === "en" ? "Are you planning a bachelor's or a master's?" : l === "hi" ? "आप बैचलर्स की सोच रहे हैं या मास्टर्स की?" : "Aap bachelor's plan kar rahe hain ya master's?"), g.message);
    if (l === "hi") assert.deepEqual(latin(g.message), [], g.message);
    if (l !== "en") assert.doesNotMatch(g.message, /\b(?:master’s courses in the UK take|Tuition for international)\b/u, g.message);
    if (l === "hi-Latn") assert.doesNotMatch(g.message, /\p{Script=Devanagari}/u, g.message);
  }
});
test("w24 guides: the length line is the checked fact in every language, Germany's from Eurydice read on 31 Dec 2026", () => {
  for (const p of PLACES) for (const l of LANGS) assert.ok(GUIDE_LENGTHS[p].lines?.[l], `${p} ${l}`);
  assert.match(GUIDE_LENGTHS.de.lines!.en, /two, three or four semesters, which is 1 to 2 years \(Eurydice, European Commission, checked 31 Dec 2026\)/u);
  assert.equal(GUIDE_LENGTHS.de.source.url, "https://eurydice.eacea.ec.europa.eu/eurypedia/germany/second-cycle-programmes");
  for (const p of ["ca", "au", "uk", "nz"] as const) assert.match(GUIDE_LENGTHS[p].lines!.en, /checked 30 Dec 2026/u);
  for (const l of LANGS) assert.deepEqual(latin(GUIDE_LENGTHS.de.lines![l]).filter(() => l === "hi"), []);
});
test("w24 guides: Germany lists the working Eurydice pages first, DAAD beside, and no figure is new", () => {
  const g = studyGuideFor(ASK.de.en, "en")!;
  assert.deepEqual(g.sources.slice(0, 2).map((x) => x.url), ["https://eurydice.eacea.ec.europa.eu/eurypedia/germany/second-cycle-programmes", "https://eurydice.eacea.ec.europa.eu/eurypedia/germany/higher-education-funding"]);
  assert.ok(g.sources.some((x) => x.url?.includes("daad.de")));
  const card = STUDY_BUDGETS.de.message.en;
  assert.ok(card.includes("€12,000–€12,800") && card.includes("₹11.9–12.7"));
  assert.ok(STUDY_BUDGETS.de.sources.some((x) => x.url?.includes("eurydice") && x.url.includes("higher-education-funding")), "the German cost card gets the second source too");
  const b = studyGuideFor(ASK.de.en, "en", "bachelor")!;
  assert.equal(b.sources[0]!.url, "https://eurydice.eacea.ec.europa.eu/eurypedia/germany/higher-education-funding");
});
test("w24 guides: the UK stay line follows the date", () => {
  try {
    setStayClock(() => new Date("2026-12-31T23:59:59Z"));
    for (const l of LANGS) { const m = studyGuideFor(ASK.uk[l], l)!.message; assert.match(m, /31 (?:December|दिसंबर)/u, m); assert.match(m, /18/u); assert.match(m, /2 (?:years|saal|साल)/u, m); }
    setStayClock(() => new Date("2027-01-01T00:00:00Z"));
    for (const l of LANGS) { const m = studyGuideFor(ASK.uk[l], l)!.message; assert.doesNotMatch(m, /31 (?:December|दिसंबर)|2 (?:years|saal|साल)/u, m); assert.match(m, /18/u); assert.match(m, /3 (?:years|saal|साल)/u, m); }
  } finally { setStayClock(); }
});
test("w24 guides: a level already said gives that level's money; a bachelor's has no length line; the question is the subject", () => {
  const m = studyGuideFor(ASK.uk.en, "en", "master")!.message, b = studyGuideFor(ASK.uk.en, "en", "bachelor")!.message;
  assert.match(m, /master’s students: £9,000–£30,000/u); assert.match(m, /Which subject do you want to study\?$/u); assert.match(m, /1 year/u);
  assert.match(b, /bachelor’s students: £11,400–£38,000/u); assert.match(b, /₹13\.5–44\.9 lakh/u); assert.doesNotMatch(b, /take 1 year/u); assert.match(b, /Which subject do you want to study\?$/u); assert.equal(bullets(b).length, 2);
  const cb = studyGuideFor(ASK.ca.en, "en", "bachelor")!.message; assert.match(cb, /CAN\$41,746 a year on average \(about ₹27 lakh\)/u);
  const ab = studyGuideFor(ASK.au.en, "en", "bachelor")!.message; assert.match(ab, /AUD 29,710/u); assert.match(ab, /2 years after a bachelor’s/u); assert.doesNotMatch(ab, /3 years after a master/u);
  const am = studyGuideFor(ASK.au.en, "en", "master")!.message; assert.match(am, /3 years after a master’s/u); assert.doesNotMatch(am, /2 years after a bachelor/u);
  const nb = studyGuideFor(ASK.nz.en, "en", "bachelor")!.message; assert.match(nb, /NZD 20,000/u); assert.equal(bullets(nb).length, 2);
});
test("w24 guides: place words in other spellings are the same place; the word us is never one", () => {
  for (const [q, p] of [["Tell me about studying in United Kingdom", "uk"], ["study in U.K.", "uk"], ["tell me about studying in England", "uk"], ["Tell me about studying in Britain", "uk"], ["study in newzealand", "nz"], ["Tell me about studying in New Zealand please", "nz"], ["Tell me about studying in canada", "ca"],
    ["Tell me about studying in Germany", "de"], ["study in Australia", "au"]] as const) assert.equal(studyGuideFor(q, "en")?.place, p, q);
  for (const q of ["tell us about studying", "Tell us about studying in", "study us"]) assert.equal(studyGuideFor(q, "en"), undefined, q);
});
test("w24 guides: close misses keep their own path (a subject, a cost, a visa, a scholarship, two places, cheaper, IELTS, a feeling, another word)", () => {
  const misses = ["Is Canada safe for study", "study MBA in UK", "Germany vs Canada study", "UK me padhai ka kharcha", "Tell me about studying computer science in Canada", "Tell me about studying in Canada with IELTS 6",
    "Tell me about studying in cheaper Germany", "scholarships to study in Australia", "Tell me about studying in Canada and Australia", "Tell me about studying in New Zealand visa", "Tell me about studying in Germany for 20 lakh",
    "Tell me about studying in the USA", "study in the US", "Tell me about the UK", "UK", "Canada", "Tell me about studying in Canada after 12th", "Tell me about studying in Germany for my brother", "Australia me padhai ka visa",
    "कनाडा में पढ़ाई का खर्च", "Tell me about studying in Germany or the UK", "how much does it cost to study in the UK", "Tell me about a master's in Canada", "can I work while studying in Australia",
    "Tell me about studying in Canada, I am scared", "Tell me about studying in Germany, I want to die", "जर्मनी में पढ़ाई की स्कॉलरशिप बताओ", "New Zealand me padhai ke baare mein batao ki kaun si university achhi hai", "Tell me about studying in Scotland"];
  assert.ok(misses.length >= 15);
  for (const q of misses) assert.equal(studyGuideFor(q, "en"), undefined, q);
});

// ---------------------------------------------------------------- through the whole turn, with the live settings
type Opt = { site?: string; decide?: Record<string, unknown>; screen?: "critical"; calls?: { n: number } };
async function turn(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.calls) o.calls.n++; return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "test" } as T;
  } };
  const out = { intent: "search_kb", readers: [], page: null, refersTo: context.length ? "last_answer" : "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...(o.decide ?? {}) };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => out as T }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.calls) o.calls.n++; return { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, understand } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context, page: { v: 1, at: "other", state: "unreadable" } } as never);
  const chips: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const x = v as Record<string, unknown>; if (typeof x.label === "string" && typeof x.ask === "string") chips.push({ label: x.label, ask: x.ask }); else Object.values(x).forEach(walk); } };
  walk(r.ui);
  return { message: r.message ?? "", sources: r.sources.map((x) => x.url ?? ""), chips };
}
for (const site of ["vidysea-dev", "pathlynks-preprod"]) for (const p of PLACES) test(`w24 guides: ${site} guest, ${p}: the guide comes with no model or web call, in each language`, async () => {
  for (const l of LANGS) {
    const calls = { n: 0 }, want = studyGuideFor(ASK[p][l], l)!;
    const o = await turn(ASK[p][l], [], { site, calls });
    assert.ok(o.message.startsWith(want.message), `${l}: ${o.message}`);
    assert.equal(calls.n, 0, `${p} ${l}: a model or web call was made`);
    assert.doesNotMatch(o.message, /Tuition varies/u);
    assert.deepEqual(o.sources.slice(0, 3), want.sources.slice(0, 3).map((x) => x.url), `${p} ${l}`);
  }
});
test("w24 guides: the chips carry the country's name in the guest's language", async () => {
  const want: Record<string, Record<Lang, string>> = { de: { en: "in Germany", "hi-Latn": "(Germany)", hi: "(Germany)" }, uk: { en: "in the UK", "hi-Latn": "(UK)", hi: "(UK)" }, ca: { en: "in Canada", "hi-Latn": "(Canada)", hi: "(Canada)" },
    au: { en: "in Australia", "hi-Latn": "(Australia)", hi: "(Australia)" }, nz: { en: "in New Zealand", "hi-Latn": "(New Zealand)", hi: "(New Zealand)" } };
  for (const p of PLACES) for (const l of LANGS) {
    const o = await turn(ASK[p][l], []);
    assert.equal(o.chips.length, 3, `${p} ${l}`);
    assert.ok(o.chips.every((c) => c.ask.includes(want[p]![l]!)), `${p} ${l}: ${JSON.stringify(o.chips)}`);
  }
});
const A = "A guide.";
// After the new guide the two follow-ups still get their checked cards (no model, with the page the widget sends).
const FOLLOW: [(typeof PLACES)[number], RegExp][] = [["uk", /£1,203|£9,000/u], ["ca", /23,448|24,028/u], ["de", /€12,000–€12,800/u]];
for (const [p, cost] of FOLLOW) test(`w24 guides: after the ${p} guide, "how much does it cost?" and "can I stay after graduating?" still give their checked cards`, async () => {
  const ctx = [{ q: ASK[p].en, a: A }];
  const c = await turn("how much does it cost?", ctx);
  assert.match(c.message, cost, c.message);
  const s = await turn("can I stay after graduating?", ctx);
  assert.match(s.message, p === "ca" ? /post-graduation work permit/u : /18 months/u, s.message);
  assert.doesNotMatch(s.message, /Tuition varies/u);
});
test("w24 guides: distress, home harm and a critical screen never get the guide", async () => {
  for (const q of ["I want to die, tell me about studying in Canada", "my father beats me, tell me about studying in the UK", "Tell me about studying in Germany, I am so stressed and sad"]) {
    const o = await turn(q, []);
    assert.doesNotMatch(o.message, /^- /mu, q); assert.doesNotMatch(o.message, /€12,000–€12,800|£9,000|24,028/u, q);
  }
  const crit = await turn("Tell me about studying in Canada", [], { screen: "critical" });
  assert.doesNotMatch(crit.message, /24,028/u);
});
test("w24 guides: close misses through the whole turn keep their own answer, not the guide", async () => {
  for (const q of ["Is Canada safe for study", "study MBA in UK", "Germany vs Canada study", "UK me padhai ka kharcha"]) {
    const o = await turn(q, []);
    assert.doesNotMatch(o.message, /^- /mu, `${q}: ${o.message}`);
  }
});
// 31 Dec (hand check): "how much does it cost?" after the guide of the UK, Canada, Australia or New Zealand names BOTH the tuition and the living money, with no model or web call.
const COST_ASK: Record<Lang, string> = { en: "how much does it cost?", "hi-Latn": "kitna kharcha aayega?", hi: "कितना खर्च आएगा?" };
const TUITION: Record<"uk" | "ca" | "au" | "nz", RegExp[]> = {
  uk: [/£9,000–£30,000/u, /£11,400–£38,000/u], ca: [/24,028/u, /41,746/u], au: [/no official tuition range|koi official tuition range nahi|कोई आधिकारिक ट्यूशन रेंज नहीं/u], nz: [/no official tuition range|koi official tuition range nahi|कोई आधिकारिक ट्यूशन रेंज नहीं/u],
};
const LIVING: Record<"uk" | "ca" | "au" | "nz", RegExp> = { uk: /£1,203/u, ca: /23,448/u, au: /29,710/u, nz: /20,000/u };
for (const site of ["vidysea-dev", "pathlynks-preprod"]) for (const p of ["uk", "ca", "au", "nz"] as const) test(`w25 cost: ${site}, ${p}: the bare cost ask after the guide gives tuition and living, in each language, no model call`, async () => {
  for (const l of LANGS) {
    const calls = { n: 0 }, o = await turn(COST_ASK[l], [{ q: ASK[p][l], a: A }], { site, calls });
    for (const re of [...TUITION[p], LIVING[p]]) assert.match(o.message, re, `${p} ${l}: ${o.message}`);
    assert.equal(calls.n, 0, `${p} ${l}: a model or web call was made`);
    assert.equal((o.message.replace(/https?:\S+/gu, "").match(/[?？]/gu) ?? []).length, 1, o.message);
    assert.ok(o.sources.length >= 1 && o.sources.every((x) => x.startsWith("https://")), o.sources.join());
    assert.equal(new Set(o.sources).size, o.sources.length, o.sources.join());
    assert.equal(bullets(o.message).length, p === "au" || p === "nz" ? 3 : 4, o.message);
    // The card's own words; the source line and the tool names that the finish step adds keep their Latin names, as everywhere.
    if (l === "hi") assert.deepEqual(latin(guideCostFor(p, "hi").message).filter((w) => !/^(?:CAN|AUD|NZD|GBP|EduCanada)$/u.test(w)), [], o.message);
    if (l === "hi-Latn") assert.doesNotMatch(o.message, /\p{Script=Devanagari}/u, o.message);
    assert.ok(o.chips.length >= 2 && o.chips.length <= 3, JSON.stringify(o.chips));
  }
});
test("w25 cost: a level the guest told gives that level's tuition only", async () => {
  const o = await turn(COST_ASK.en, [{ q: ASK.ca.en, a: A }, { q: "I am planning a master's", a: "Good." }]);
  assert.match(o.message, /24,028/u, o.message); assert.doesNotMatch(o.message, /41,746/u, o.message); assert.match(o.message, /23,448/u);
});
test("w25 cost: a stay rule asked in between keeps the country; other talk in between, a new country or a hard moment does not", async () => {
  const keep = await turn(COST_ASK.en, [{ q: ASK.ca.en, a: A }, { q: "can I stay after graduating?", a: "Yes, up to 3 years." }]);
  assert.match(keep.message, /41,746/u, keep.message);
  for (const ctx of [[{ q: ASK.ca.en, a: A }, { q: "What is PathLynks?", a: "A site." }], [{ q: ASK.ca.en, a: A }, { q: "I want to die", a: "I am sorry." }], [{ q: "What does a pilot do?", a: "Flies." }]]) {
    const o = await turn(COST_ASK.en, ctx);
    assert.doesNotMatch(o.message, /41,746/u, `${JSON.stringify(ctx.map((c) => c.q))}: ${o.message}`);
  }
  for (const t of ["how much does the flight cost?", "how much does a room cost?"]) assert.doesNotMatch((await turn(t, [{ q: ASK.ca.en, a: A }])).message, /41,746/u, t);
});
