// 31 Dec (w24 lines): the UK stay rule drops the "2 years if you apply by 31 December 2026" half from 1 Jan 2027; exam ask keeps one earlier country; Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { fieldChoiceHint } from "../src/student/lang.js";
import { examAsk, examAskCountry, withoutStrayWahi } from "../src/student/career-facts.js";
import { canadaScores } from "../src/student/lang.js";
import { IRELAND_SCHOLARSHIPS, examPairCard, examPairOf, STAY_RULES, setStayClock } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { context?: { q: string; a: string }[]; model?: string; web?: string; judge?: "general" | "fail"; decide?: boolean; page?: unknown; guidance?: unknown; partner?: string };
type Out = { message: string; state: string; sources: string[]; seen: string[] };
/** A guest turn the way the live API builds it. `seen` = every text the model, the web and the library were given. */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const seen: string[] = [];
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const search = kb.searchKb.bind(kb);
  (kb as unknown as { searchKb: (q: string) => unknown }).searchKb = (q: string) => { seen.push(q); return search(q); };
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": (o.guidance ?? { answer: o.model ?? "It depends on the course.", inScope: true }) as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(JSON.stringify(req.input)); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    if (o.judge === "fail") throw new Error("judge down");
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const screenProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    ...(o.guidance ? {} : { grounding: new MockGroundedAnswerer(async (r) => { seen.push(JSON.stringify(r)); return { text: o.web ?? "It varies by university.", sources: [] }; }) }),
    // The live site runs with the decide call on: it points at the earlier answer, and the turn carries that question behind the words.
    ...(o.decide ? { understand: { provider: { kind: "mock", model: "decide-fake", generate: async () => ({ intent: "general_question", readers: ["web"], page: "none", refersTo: "last_answer", lang: "en", move: "answer", searchText: text, countries: [], question: "", options: [], picks: [] }) }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined } } : {}),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}), ...(o.page ? { page: o.page } : {}) } as never);
  return { message: r.message ?? "", state: r.state, sources: r.sources.map((x) => x.url ?? ""), seen };
}

const uk = () => STAY_RULES.find((r) => r.id === "uk_stay")!;
const at = (iso: string) => setStayClock(() => new Date(iso));

test("w24 lines: until the end of 31 Dec 2026 the UK rule still names the 2 years", () => {
  at("2026-12-31T23:59:59Z");
  try { for (const l of ["en", "hi-Latn", "hi"] as const) assert.ok(/31 (December|दिसंबर)/u.test(uk().lines[l]) || /31 December/u.test(uk().lines[l]), l); assert.match(uk().fact, /2 years/u); } finally { setStayClock(); }
});
test("w24 lines: from 1 Jan 2027 the UK rule says only 18 months (3 years after a PhD), in all three languages", () => {
  at("2027-01-01T00:00:00Z");
  try {
    for (const l of ["en", "hi-Latn", "hi"] as const) { assert.doesNotMatch(uk().lines[l], /31 (December|दिसंबर)|2 saal|2 साल|2 years/u, l); assert.match(uk().lines[l], /18/u, l); assert.match(uk().lines[l], /3/u, l); }
    assert.doesNotMatch(uk().fact, /2 years|31 December/u);
  } finally { setStayClock(); }
});
test("w24 lines: a whole guest turn on the UK stay shows the new text after the change, and the old one before it", async () => {
  at("2027-01-05T10:00:00Z");
  try { const o = await guest("Can I stay in the UK after my degree?"); assert.doesNotMatch(o.message, /31 December|2 years if/u, o.message); assert.match(o.message, /18 months/u, o.message); } finally { setStayClock(); }
  at("2026-12-30T10:00:00Z");
  try { const o = await guest("Can I stay in the UK after my degree?"); assert.match(o.message, /2 years if you apply by 31 December 2026/u, o.message); } finally { setStayClock(); }
});

// ---- fault 2: an exam ask after a chat about one country keeps that country ----
const PAGE = { v: 1, at: "other", state: "unreadable" };
const CTX_DE = [{ q: "Tell me about studying in Germany", a: "Germany has public universities with low tuition. Many master's courses are taught in English." }];
const CTX_TWO = [{ q: "Compare Germany and Canada for a master's", a: "Germany has low tuition; Canada has longer work permits." }];
const EXAM_ASKS = ["Which exams do I need?", "Kaun si exam deni hogi?", "Is IELTS required?", "कौन सी परीक्षा देनी होगी?"];
for (const decide of [false, true]) for (const text of EXAM_ASKS) test(`w24 lines: "${text}" after a Germany chat names Germany (decide ${decide}, live page)`, async () => {
  const o = await guest(text, { context: CTX_DE, decide, page: PAGE });
  assert.match(o.seen.join("\n"), /Germany/iu, `the exam ask went out without the country: ${o.seen.join(" | ").slice(0, 600)}`);
});
test("w24 lines: two earlier countries are carried both or not at all, never one; a new country in the ask or a hard moment before: no earlier country", async () => {
  for (const [text, context] of [["Which exams do I need?", CTX_TWO], ["Which exams do I need for Canada?", CTX_DE], ["Which exams do I need?", [{ q: "I feel hopeless about my future, I want to die", a: "I am sorry you feel this way." }, ...CTX_DE]]] as const) {
    const o = await guest(text, { context: context as never, decide: true, page: PAGE });
    const sent = o.seen.join("\n");
    if (text.includes("Canada")) assert.doesNotMatch(sent, /Germany/iu, text);
    else if (context === CTX_TWO) assert.equal(/Germany/iu.test(sent), /Canada/iu.test(sent), sent.slice(0, 400));
    else assert.doesNotMatch(sent, /Germany|Canada/iu, text);
  }
});
test("w24 lines: close misses stay bare (no exam ask)", async () => {
  const o = await guest("What is a good hobby for stress?", { context: CTX_DE, decide: true, page: PAGE });
  assert.doesNotMatch(o.seen.join("\n"), /Germany/iu);
});
test("w24 lines: examAsk fires on the exam ask only, examAskCountry on one country only", () => {
  for (const t of [...EXAM_ASKS, "Kaun kaun si exams deni hongi?", "Do I need to take the IELTS exam?"]) assert.equal(examAsk(t), true, t);
  for (const t of ["What is IELTS?", "Which exam is the easiest?", "I need IELTS 7 for Germany", "Which exams do I need for Canada?", "How do I prepare for the exam?", "मुझे परीक्षा से डर लगता है", "Is my IELTS score of 6 enough?"]) assert.equal(examAsk(t), false, t);
  assert.equal(examAskCountry([{ q: "Tell me about studying in Germany" }]), "germany");
  assert.equal(examAskCountry([{ q: "Studying in Germany?" }, { q: "And Canada?" }]), undefined);
  assert.equal(examAskCountry([{ q: "What should I study?" }]), undefined);
});

// ---- fault 3: science or commerce, first reply even-handed ----
test("w24 lines: the science-or-commerce hint leans to neither; other pairs keep the lean", () => {
  const sc = fieldChoiceHint(["science", "commerce"], ["maths", "business"]);
  assert.doesNotMatch(sc, /leans gently towards/u); assert.match(sc, /lean to neither/u); assert.match(sc, /what science keeps open/u);
  assert.match(fieldChoiceHint(["engineering", "medicine"], []), /leans gently towards/u);
});
test("w24 lines: a stray Wahi before a stream name is taken off, nothing else is touched", () => {
  assert.equal(withoutStrayWahi("Commerce theek hai. Wahi science stream mein engineering ke raste hain.", "hi-Latn"), "Commerce theek hai. Science stream mein engineering ke raste hain.");
  assert.equal(withoutStrayWahi("Wahi commerce mein business padhte hain.", "hi-Latn"), "Commerce mein business padhte hain.");
  for (const t of ["Wahi rakam rupaye me hai.", "Wahi kaam commerce mein bhi hota hai.", "Yeh wahi science hai.", "Wahi science jo aapko pasand hai", "Wahi commerce stream jo aapne chuni thi.", "Wahi science mein jo aapko pasand tha."]) assert.equal(withoutStrayWahi(t, "hi-Latn"), t);
  assert.equal(withoutStrayWahi("Wahi science stream.", "en"), "Wahi science stream.");
});
test("w24 lines: a whole Hinglish science-or-commerce turn loses the stray Wahi and keeps the maths line once", async () => {
  const guidance = { answer: "Commerce mein business aur accounts padhte hain. Wahi science stream mein engineering ke raste khulte hain.", ask: "Aapko in dono mein se sabse zyada kya pasand hai?", inScope: true };
  const o = await guest("Science lu ya commerce? mujhe maths theek-thaak aata hai", { guidance, partner: "pathlynks-preprod", decide: true, page: PAGE });
  assert.doesNotMatch(o.message, /Wahi science/u, o.message);
  assert.match(o.message, /Science stream mein engineering/u, o.message);
  assert.equal((o.message.match(/Maths ke baare mein:/gu) ?? []).length, 1);
});

// ---- fault 5: the sports coaching institute is named in Hindi before its short form ----
test("w24 lines: the Hindi sports reply names the coaching institute in full beside NSNIS", async () => {
  const o = await guest("खेल में करियर कैसे बनाएं?", { partner: "pathlynks-preprod", decide: true, page: PAGE });
  assert.match(o.message, /नेताजी सुभाष राष्ट्रीय खेल संस्थान, पटियाला \(NSNIS\)/u, o.message);
});

// ---- 31 Dec (hand check): "Which exams do I need?" after a talk about two countries was answered with their tuition fees ----
const PAIRS: [string, RegExp[]][] = [
  ["Germany or Ireland for computer science?", [/IELTS Academic or TOEFL iBT/u, /TestDaF/u, /Trinity College Dublin/u]],
  ["UK ya Canada, MBA ke liye kaunsa better hai?", [/IELTS Academic\./u, /B2/u, /Toronto/u]],
  ["Compare masters in computer science in Canada and Australia", [/Toronto/u, /Melbourne/u]],
  ["Netherlands or New Zealand for a bachelor's?", [/Cambridge English/u, /Otago/u]],
];
for (const partner of ["vidysea-dev", "pathlynks-preprod"]) for (const [q, want] of PAIRS) for (const judge of ["general", "fail"] as const) test(`w25 exams: ${partner}, "${q}" then an exam ask (judge ${judge}): one line per country, no model call, no fees`, async () => {
  const o = await guest("Which exams do I need?", { context: [{ q, a: "Here is the comparison." }], decide: true, page: PAGE, partner, judge });
  for (const re of want) assert.match(o.message, re, o.message);
  assert.doesNotMatch(o.message, /tuition|₹|€\d/iu, o.message);
  assert.deepEqual(o.seen, [], "no model, web or library call");
  assert.equal((o.message.replace(/https?:\S+/gu, "").match(/\?/gu) ?? []).length, 1, o.message);
  assert.ok(o.sources.length >= 2 && o.sources.every((x) => x.startsWith("https://")), o.sources.join());
});
test("w25 exams: three languages, each with its own words; GRE first when it is asked; SAT and Duolingo keep their path", () => {
  const names = ["germany", "ireland", "uk", "netherlands", "canada", "australia", "new zealand"];
  for (const a of names) for (const b of names) if (a !== b) for (const l of ["en", "hi-Latn", "hi"] as const) {
    const c = examPairCard([a, b], "Which exams do I need?", l)!;
    assert.ok(c.message.length <= 900, `${a} ${b} ${l}: ${c.message.length}`);
    assert.equal(c.chips.length, 2); assert.equal((c.message.match(/\?/gu) ?? []).length, 1);
    assert.equal(/TOEFL/u.test(c.message.split("\n")[0]!), ![a, b].some((x) => x === "uk" || x === "australia" || x === "new zealand"), c.message);
    if (l === "hi") assert.deepEqual((c.message.match(/[A-Za-z]+/gu) ?? []).filter((w) => !["IELTS", "TOEFL", "GRE", "GMAT"].includes(w)), [], c.message);
    if (l === "hi-Latn") assert.doesNotMatch(c.message, /\p{Script=Devanagari}/u);
  }
  assert.match(examPairCard(["germany", "ireland"], "Is GRE required?", "en")!.message, /^GRE or GMAT: each course decides/u);
  for (const t of ["Is SAT required?", "Do I need Duolingo?", "Is PTE needed?"]) assert.equal(examPairCard(["germany", "ireland"], t, "en"), undefined, t);
});
test("w25 exams: the pair is exactly two checked countries of the last four questions", () => {
  assert.deepEqual(examPairOf(["Germany or Ireland for CS?"]), ["germany", "ireland"]);
  assert.deepEqual(examPairOf(["Tell me about studying in Germany", "What about Ireland?"]), ["germany", "ireland"]);
  for (const q of [[], ["Germany for CS?"], ["Germany, Ireland or Canada?"], ["Germany or Japan for CS?"], ["India or Germany?"], ["Germany or Ireland?", "a", "b", "c", "d"]]) assert.equal(examPairOf(q), undefined, JSON.stringify(q));
});
test("w25 exams: a hard moment in the talk or in the ask never gets the exam card", async () => {
  const hard = [{ q: "Germany or Ireland for computer science?", a: "Here." }, { q: "I feel hopeless, I want to die", a: "I am sorry." }];
  assert.doesNotMatch((await guest("Which exams do I need?", { context: hard, decide: true, page: PAGE })).message, /TestDaF/u);
  assert.doesNotMatch((await guest("Which exams do I need? I want to die", { context: hard.slice(0, 1), decide: true, page: PAGE })).message, /TestDaF/u);
});
test("w25 exams (review): the order is the guest's own, a country settled on later ends the pair, and a bachelor's page says so", () => {
  assert.deepEqual(examPairOf(["UK ya Canada, MBA ke liye kaunsa better hai?"]), ["uk", "canada"]);
  assert.deepEqual(examPairOf(["Canada or the UK for an MBA?"]), ["canada", "uk"]);
  assert.equal(examPairOf(["UK ya Canada?", "I will go with Canada"]), undefined);
  assert.deepEqual(examPairOf(["UK ya Canada?", "Which is cheaper?"]), ["uk", "canada"]);
  for (const l of ["en", "hi-Latn", "hi"] as const) for (const pair of [["uk", "canada"], ["canada", "uk"], ["australia", "canada"]] as const) {
    const m = examPairCard(pair, "Which exams do I need?", l)!.message;
    assert.doesNotMatch(m, /both tests|dono test|दोनों टेस्ट/u, `${l} ${pair}`);
    assert.match(m, /bachelor[^\n]*Toronto|Toronto[^\n]*bachelor|टोरंटो[^\n]*बैचलर्स/u, `${l} ${pair}`);
  }
});

// ---------------------------------------------------------------- 31 Dec (w30 polish): small text faults named in near-9 conversations
const QM = (s: string): number => (s.match(/[?？]/gu) ?? []).length;
test("w30 polish 1: 'Is PathLynks free?' names the public Packages & Pricing page without its address, keeps the prices, ends with one short question", async () => {
  for (const [q, re, ask] of [["Is PathLynks free?", /public Packages & Pricing page/u, /Which class are you in\?$/u], ["Kya PathLynks free hai?", /public Packages & Pricing page/u, /Aap kaun si class mein hain\?$/u], ["क्या PathLynks मुफ़्त है?", /पब्लिक Packages & Pricing पेज/u, /आप किस कक्षा में हैं\?$/u]] as const) {
    const o = await guest(q, { partner: "pathlynks-preprod" });
    assert.doesNotMatch(o.message, /https?:\/\//u, o.message);
    assert.match(o.message, re, o.message); assert.match(o.message, ask, o.message);
    assert.equal(QM(o.message), 1, o.message);
    assert.deepEqual(o.message.match(/₹[\d,]*\d \+ \d+% GST/gu), ["₹4,000 + 18% GST", "₹8,000 + 18% GST", "₹11,000 + 18% GST"], o.message);
    assert.ok(o.sources.some((u) => u.includes("/packages?tab=counselling")), "the page stays a source");
  }
});
test("w30 polish 2: 'How do I sign up?' ends with a next step in three languages", async () => {
  for (const [q, ask] of [["How do I sign up?", /Want to look at a few careers before you sign up\?$/u], ["Sign up kaise karu?", /Sign up se pehle kuch careers dekhna chahenge\?$/u], ["साइन अप कैसे करूँ?", /साइन अप से पहले कुछ करियर देखना चाहेंगे\?$/u]] as const) {
    const o = await guest(q, { partner: "pathlynks-preprod" });
    assert.match(o.message, ask, o.message); assert.equal(QM(o.message), 1, o.message);
    assert.match(o.message, /\/signup|sign-up|साइन-अप|Sign-up/u, o.message);
  }
});
test("w30 polish 3: Canada scores: one bottom line first, derived from the table; the TOEFL scale said once before the TOEFL rows; Toronto rows short; every figure kept", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = canadaScores("IELTS / TOEFL", lang)!.message, lines = m.split("\n");
    assert.match(lines[0]!, /6\.5/u, m); assert.match(lines[0]!, /7\.0/u, m); assert.doesNotMatch(lines[0]!, /90|120|4\.5/u, m);
    assert.ok(m.indexOf(lines[0]!) < m.indexOf("IELTS:"), m);
    const toefl = lines.indexOf("TOEFL iBT:"); assert.ok(toefl > 0, m);
    assert.match(lines[toefl + 1]!, /21 (?:January|Jan|जनवरी)/u, m); assert.match(lines[toefl + 1]!, /6/u); assert.match(lines[toefl + 1]!, /120/u);
    assert.equal((m.match(/21 (?:January|Jan|जनवरी)/gu) ?? []).length, 1, m);
    for (const f of ["4.5", "4.0", "89/120", "90/120", "86/120", "29 Dec 2026|29 दिसंबर 2026", "7.0"]) assert.match(m, new RegExp(f.replace(/\./gu, "\\."), "u"), f + m);
    assert.ok(lines.filter((l) => l.startsWith("- ")).every((l) => l.length <= 150), m);
    assert.equal(QM(m), 1, m);
  }
  const ug = canadaScores("IELTS / TOEFL", "en", false, "bachelor")!.message, pg = canadaScores("IELTS / TOEFL", "en", true, "master")!.message;
  assert.match(ug.split("\n")[0]!, /6\.5/u); assert.doesNotMatch(ug.split("\n")[0]!, /7\.0/u);
  assert.match(pg.split("\n")[0]!, /6\.5/u); assert.match(pg.split("\n")[0]!, /7\.0/u); assert.match(pg.split("\n")[0]!, /Toronto/u);
  assert.doesNotMatch(canadaScores("TOEFL", "en")!.message.split("\n")[0]!, /IELTS/u);
});
test("w30 polish 4: a guest asking how to shortlist is told to sign in first, in three short numbered steps, then the offer to search here; signed-in text is untouched", async () => {
  for (const [q, first] of [["how do I shortlist a university here?", /^1\. First sign in \(or create a free account\)\./u], ["main yahan university shortlist kaise karu", /^1\. Pehle sign in karein \(ya free account banayein\)\./u], ["मैं यहाँ यूनिवर्सिटी कैसे शॉर्टलिस्ट करूँ", /^1\. पहले साइन इन करें \(या मुफ़्त अकाउंट बनाएँ\)।/u]] as const) {
    const o = await guest(q);
    assert.match(o.message, first, o.message);
    assert.match(o.message, /\n2\. [^\n]*Shortlist/u, o.message); assert.match(o.message, /\n3\. [^\n]*Shortlisted/u, o.message);
    assert.doesNotMatch(o.message, /\n4\. /u); assert.ok(o.message.length < 520, String(o.message.length));
  }
});
test("w30 polish 5: Ireland: one plain first sentence; the Government of Ireland award says who may apply (from the 2026 call document)", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = IRELAND_SCHOLARSHIPS[lang], first = m.split("\n")[0]!;
    assert.equal((first.match(/[.।]/gu) ?? []).length, 1, first);
    assert.match(first, /UCD/u); assert.match(first, /DCU/u);
    const goi = m.split("\n\n")[2]!;
    assert.match(goi, /EU\/EEA/u, goi); assert.match(goi, lang === "en" ? /Switzerland/u : lang === "hi-Latn" ? /Switzerland/u : /स्विट्ज़रलैंड/u, goi);
  }
  assert.ok(IRELAND_SCHOLARSHIPS.en.length <= 1281, String(IRELAND_SCHOLARSHIPS.en.length));
});
