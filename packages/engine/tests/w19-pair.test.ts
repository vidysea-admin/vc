// 30 Dec 2026 (wave 19, pair): the two-country degree compare and the UK-or-Canada MBA pick come from code. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { FIGURES, pairOpenCompare, PAIR_LENGTH_FIGURES, PAIR_OPEN_QUESTION, STAY_RULES, STAY_SHORT, pairBudgetLean, figuresForCompare } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { model?: string; decide?: Decide; judgeFailsFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; site?: string; signed?: boolean };
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.modelFails) throw new Error("down"); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    if (o.judgeFailsFor !== undefined && q.includes(o.judgeFailsFor)) throw new Error("judge down");
    return { verdict: "general", masked: o.judgeMask?.(q) ?? q, reason: "test" } as T;
  } };
  const decide = o.decide ?? "off";
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...(typeof decide === "string" ? {} : decide) };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => { if (decide === "fails") throw new Error("decide down"); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.modelFails) throw new Error("web down"); return { text: o.model ?? "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}


const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];
const LANGS = ["en", "hi-Latn", "hi"] as const;
const MODELS = ["Tuition varies by university.", "", "Australia: cheaper and better, you will love it. Canada is cold.", "Canada is the better choice. Australia costs a lot, about AUD 99,999 a year.", "The cost level is set by the official living-cost figure shown below."];
/** Everything above the money table: the compare lines. */
const head = (m: string): string => m.split("\n\n")[0]!;
const digits = (x: string): string[] => x.match(/\d+/gu) ?? [];

test("w19 T-12: every number in a short stay phrase stands in its rule's own line, in all languages and both levels", () => {
  for (const [id, levels] of Object.entries(STAY_SHORT)) {
    const rule = STAY_RULES.find((r) => r.id === id);
    assert.ok(rule, id);
    for (const level of ["bachelor", "master"] as const) for (const lang of LANGS) {
      const line = rule!.lines[lang], phrase = levels[level][lang];
      const own = new Set(digits(line));
      for (const d of digits(phrase)) assert.ok(own.has(d), `${id} ${level} ${lang}: ${d} not in ${line}`);
      assert.ok(digits(phrase).length > 0, `${id} ${level} ${lang}`);
    }
  }
});
test("w19 T-12: lengths are kept for the five checked countries only, never Germany", () => {
  assert.deepEqual([...PAIR_LENGTH_FIGURES].sort(), ["au_living_funds", "ca_living_funds", "ie_living_funds", "nz_living_funds", "uk_living_funds"]);
});
const OPEN: Record<(typeof LANGS)[number], string> = { en: "Compare masters in computer science in Canada and Australia for an Indian student", "hi-Latn": "Canada aur Australia mein computer science mein masters ki tulna karo", hi: "कनाडा और ऑस्ट्रेलिया में मास्टर्स की तुलना करो" };
for (const lang of LANGS) for (const [dn, decide] of DEC) test(`w19 T-12: ${lang}, decide ${dn}: the two country lines are the code's, the same for every model text`, async () => {
  const seen = new Set<string>();
  for (const model of MODELS) {
    const o = await guest(OPEN[lang], [], { decide, model });
    const h = head(o.message), lines = h.split("\n");
    assert.equal(lines.length, 3, `${lang}: ${o.message}`);
    assert.match(lines[1]!, lang === "hi" ? /^कनाडा: मास्टर्स 1 या 2 साल का होता है; उसके बाद पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल तक का/u : lang === "hi-Latn" ? /^Canada: master's 1 ya 2 saal ka hota hai; uske baad post-graduation work permit 3 saal tak ka/u : /^Canada: a master's takes 1 or 2 years; then a post-graduation work permit of up to 3 years, set by the length of your programme\.$/u, lines[1]);
    assert.match(lines[2]!, lang === "hi" ? /^ऑस्ट्रेलिया: मास्टर्स 1 से 2 साल का होता है; उसके बाद टेम्पररी ग्रेजुएट वीज़ा 3 साल का/u : lang === "hi-Latn" ? /^Australia: master's 1 se 2 saal ka hota hai; uske baad Temporary Graduate visa 3 saal ka/u : /^Australia: a master's takes 1 to 2 years; then a Temporary Graduate visa of 3 years for Indian citizens \(most applicants must be 35 or under\)\.$/u, lines[2]);
    assert.doesNotMatch(o.message, /cost level|living-cost figure|99,999|Canada is cold|will love/u, o.message);
    // the money table stays, then one question, then the tools block
    assert.match(o.message, /CAN\$23,448/u, o.message);
    const q = PAIR_OPEN_QUESTION[lang];
    assert.equal(o.message.split(q).length, 2, `${lang}: the question stands once: ${o.message}`);
    assert.ok(o.message.indexOf(q) > o.message.indexOf("CAN$23,448"), "the question comes after the table");
    assert.ok(o.sources.includes("https://www.educanada.ca/study-plan-etudes/graduate-studies-etudes-superieures.aspx?lang=eng"), o.sources.join(" "));
    assert.ok(o.sources.includes("https://www.studyaustralia.gov.au/en/plan-your-studies/universities-and-higher-education/postgraduate-qualifications"));
    assert.ok(o.sources.some((u) => u.includes("homeaffairs.gov.au")) && o.sources.some((u) => u.includes("canada.ca") && u.includes("after-graduation")), o.sources.join(" "));
    seen.add(h + "\n" + o.message.slice(o.message.indexOf("\n\n") + 2).split("\n\n").slice(0, 2).join("\n\n"));
  }
  assert.equal(seen.size, 1, [...seen].join("\n=====\n"));
});
test("w19 T-12: the lead is true for the pair and derived from the tables", async () => {
  const o = await guest(OPEN.en, []);
  assert.match(head(o.message).split("\n")[0]!, /^By the official figures, Canada costs less to live in: about ₹15\.1 lakh for the first year, against about ₹17\.9 lakh for Australia\. Tuition varies, so compare it course by course\. After the degree you can work for up to 3 years in both\.$/u); // 31 Dec (w28, changed on purpose): a verdict with its figures, "living costs"
  const u = await guest("Compare masters in computer science in the UK and Canada for an Indian student", []);
  assert.match(head(u.message).split("\n")[0]!, /After the degree you can work longer in Canada: up to 3 years, against 18 months in the UK\.$/u, u.message);
  assert.match(head(u.message), /\nUK: many master's courses are 1 year of full-time study; then a Graduate visa of 18 months\.\n/u, u.message);
  const ie = await guest("Compare masters in Ireland and Australia", []);
  assert.match(head(ie.message).split("\n")[0]!, /^By the official figures, Ireland costs less to live in: .* After the degree you can work longer in Australia: 3 years, against up to 24 months in Ireland\.$/u, ie.message);
  assert.match(head(ie.message), /Ireland: a master's takes 1 to 2 years; then Stamp 1G for up to 24 months\./u, ie.message);
});
test("w19 T-12: no length for a bachelor's, and none for either country when Germany is one of them", async () => {
  const b = await guest("Compare bachelors in computer science in Canada and Australia", []);
  assert.match(head(b.message), /\nCanada: then a post-graduation work permit|\nCanada: a post-graduation work permit of up to 3 years/u, b.message);
  assert.doesNotMatch(head(b.message), /takes 1|1 year/u, b.message);
  assert.match(head(b.message), /\nAustralia: a Temporary Graduate visa of 2 years/u, b.message);
  const g = await guest("Compare masters in computer science in Germany and Canada", []);
  assert.doesNotMatch(head(g.message), /takes|1 year|1 or 2/u, g.message);
  assert.match(head(g.message), /\nGermany: a residence permit of up to 18 months to look for a qualified job\.\nCanada: a post-graduation work permit of up to 3 years/u, g.message);
});
test("w19 T-12: the Australia fee cell says no range once, and is shorter", async () => {
  const o = await guest(OPEN.en, []);
  const au = o.message.split("\n").find((l) => l.startsWith("Australia: no range"))!;
  assert.ok(au, o.message);
  assert.doesNotMatch(au, /official/u, au);
  assert.match(au, /Southern Cross University AUD 26,000/u); assert.match(au, /University of Melbourne AUD 64,000/u);
  assert.ok(au.length <= 260, String(au.length));
});
test("w19 T-12: a degree the code line does not cover keeps the old path", async () => {
  const o = await guest("Compare phd in Canada and Australia", []);
  assert.doesNotMatch(o.message, /The real differences between the two|By the official figures, /u, o.message);
});

// ---- T-23 ----
const MBA: Record<(typeof LANGS)[number], (b: string) => string> = { en: (b) => `UK or Canada for an MBA? My budget is ${b} lakh`, "hi-Latn": (b) => `UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget ${b} lakh hai`, hi: (b) => `यूके या कनाडा, एमबीए के लिए कौन सा बेहतर है? बजट ${b} लाख है` };
const STIFF = /jhukaav|bache hue paise|baki bachi|झुकाव|बची हुई रकम|no separate official MBA|MBA ka alag official|I have no MBA|nahi hai\. MBA/u;
const CASES: [string, RegExp][] = [
  ["20", /^On this budget I would not lean towards either\. A one-year MBA in the UK costs about ₹32\.9–34 lakh for the whole course with living, at least about ₹12\.9 lakh more than the ₹20 lakh; these are two lower-fee examples, and many schools charge more\. In Canada the first year alone /u],
  ["30", /^With ₹30 lakh the UK is closer, but it falls a little short\. A one-year MBA there costs about ₹32\.9–34 lakh for the whole course with living, which is at least about ₹2\.9 lakh more; these are two lower-fee examples, and many schools charge more\. In Canada the first year alone /u],
  ["25", /^With ₹25 lakh the UK is closer, but it falls well short\. A one-year MBA there costs about ₹32\.9–34 lakh for the whole course with living, which is at least about ₹7\.9 lakh more; these are two lower-fee examples, and many schools charge more\. In Canada /u],
  ["33.5", /^With ₹33\.5 lakh, the UK is just within reach\. Of the two lower-fee examples, the lower costs about ₹32\.9 lakh with living, which fits, and the higher about ₹34 lakh, a little over; many schools charge more\. In Canada /u],
  ["40", /^With ₹40 lakh, the UK fits\. A one-year MBA there costs about ₹32\.9–34 lakh for the whole course, with living; these are two lower-fee examples, and many schools charge more\. In Canada /u],
  ["34", /^With ₹34 lakh, the UK is just within reach\. Of the two lower-fee examples, the lower costs about ₹32\.9 lakh with living, which fits, and the higher about ₹34 lakh, right at your budget; many schools charge more\. In Canada /u],
  ["46", /^With ₹46 lakh, the UK fits\. /u],
  ["95", /^Your ₹95 lakh covers both, so the money does not decide between them\. The whole one-year UK MBA is about ₹32\.9–34 lakh \(these are two lower-fee examples, and many schools charge more\), and Canada's first year about ₹46\.3 lakh\. /u],
  ["46.5", /^Your ₹46\.5 lakh covers the whole UK course, and in Canada the first year\. /u],
  ["60", /^Your ₹60 lakh covers the whole UK course, and in Canada the first year\. The whole one-year UK MBA is about ₹32\.9–34 lakh \(these are two lower-fee examples, and many schools charge more\), and Canada's first year about ₹46\.3 lakh\. /u],
];
for (const [b, re] of CASES) for (const [dn, decide] of DEC.slice(0, 2)) test(`w19 T-23: budget ${b} lakh, decide ${dn}: the verdict, the table and no stiff words`, async () => {
  for (const model of ["Tuition varies by university.", "I lean towards Canada, it is better.", ""]) {
    const o = await guest(MBA.en(b), [], { decide, model });
    assert.match(o.message, re, o.message);
    assert.doesNotMatch(o.message, STIFF, o.message);
    assert.match(o.message, / In Canada the first year alone is about ₹46\.3 lakh \(average fee ₹31\.2 lakh plus living ₹15\.1 lakh\)(?:, above your ₹[\d.]+ lakh)?; after the course it offers a post-graduation work permit of up to 3 years, set by the length of your programme\.\nIf the course runs a second year, its cost is extra\. /u, o.message);
    assert.match(o.message, /\nIf the course runs a second year, its cost is extra\. In the UK: a Graduate visa of 18 months \(official rules, checked 27 Dec 2026\)\.\n(?:What could help: a scholarship, a higher budget, or a lower-fee course\.\n)?\n/u, o.message);
    assert.match(o.message.split("\n\n")[1]!.split("\n")[0]!, /^Is the ₹\d+(?:\.\d)? lakh for the whole course, or could a scholarship or loan add to it\?$/u, o.message);
    // 31 Dec (w30 T-23): the opening is one paragraph of three connected sentences (the verdict, the UK money, Canada), and says plainly that the UK figures are two lower-fee examples; the other lines stay short
    const top = o.message.split("\n\n")[0]!.split("\n"), sentences = top[0]!.split(/(?<=[.।])\s+/u);
    assert.equal(sentences.length, 3, top[0]);
    assert.ok(sentences.every((s) => s.length <= 330), top[0]);
    assert.match(top[0]!, /two lower-fee examples/u, top[0]);
    assert.ok(Math.max(...top.slice(1).map((l) => l.length)) <= 160, o.message);
    assert.equal((o.message.match(/\?/gu) ?? []).length, 1, "one question");
    // the table: the same three rows for both countries, never "no MBA figure"
    for (const row of ["- Tuition: about ₹20.1–21.3 lakh", "- Living: about ₹12.8 lakh", "- Total: about ₹32.9–34 lakh", "- Tuition: average ₹31.2 lakh", "- Living: about ₹15.1 lakh", "- Total: about ₹46.3 lakh for the first year alone"]) assert.ok(o.message.includes(row), `${row}\n${o.message}`);
    assert.doesNotMatch(o.message, /no separate official MBA|Executive MBA/u, o.message);
    for (const u of ["https://www150.statcan.gc.ca/n1/en/catalogue/3710000601", "https://www.tees.ac.uk/sections/international/fees.cfm", "https://www.derby.ac.uk/postgraduate/business-courses/mba", "https://www.gov.uk/graduate-visa", "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/about.html"]) assert.ok(o.sources.includes(u), `${u}\n${o.sources.join(" ")}`);
  }
});
test("w19 T-23: the same question in English, Hinglish and Hindi gives the same figures", async () => {
  const nums: string[][] = [];
  for (const lang of LANGS) {
    const o = await guest(MBA[lang]("30"), []);
    assert.doesNotMatch(o.message, STIFF, o.message);
    assert.match(o.message, lang === "hi" ? /^₹30 लाख में यूके ज़्यादा पास है, पर वहाँ भी थोड़ा कम पड़ेगा। एक साल का MBA रहने के साथ पूरे कोर्स के लिए लगभग ₹32\.9–34 लाख पड़ता है, यानी कम से कम लगभग ₹2\.9 लाख और चाहिए; ये कम फीस वाले दो उदाहरण हैं, और कई स्कूल इससे ज़्यादा फीस लेते हैं। कनाडा में /u : lang === "hi-Latn" ? /^₹30 lakh mein UK zyada paas hai, par wahan bhi thoda kam padega\. Ek saal ka MBA rehne ke saath poore course ke liye lagbhag ₹32\.9–34 lakh padta hai, yaani kam se kam lagbhag ₹2\.9 lakh aur chahiye; yeh kam fees wale do udaharan hain, aur kai schools isse zyada fees lete hain\. Canada mein /u : /^With ₹30 lakh the UK/u, o.message);
    assert.ok(Math.max(...o.message.split("\n\n")[0]!.split("\n").slice(1).map((l) => l.length)) <= 160, o.message);
    if (lang !== "en") assert.match(o.message, lang === "hi" ? /\nऔर दूसरा साल हो तो उसका खर्च अलग। यूके में: /u : /\nAur doosra saal ho to uska kharcha alag\. UK mein: /u, o.message);
    const top = o.message.split("\n\n")[0]!;
    nums.push(digits(top).filter((d) => d !== "2026" && d !== "27"));
    assert.ok(o.message.includes("₹20.1–21.3"), lang);
    assert.ok(o.message.includes("₹46.3"), lang);
    assert.match(o.message.split("\n\n")[1]!.split("\n")[0]!, /\?$/u, o.message);
  }
  assert.deepEqual(nums[1], nums[0]); assert.deepEqual(nums[2], nums[0]);
});
test("w19 T-23: a budget said per year or for the whole course is used, and the question changes", async () => {
  for (const [q, re] of [["UK or Canada for an MBA? My budget is 30 lakh per year", /With ₹30 lakh a year the UK/u], ["UK or Canada for an MBA? My budget is 30 lakh for the whole course", /With ₹30 lakh the UK/u]] as const) {
    const o = await guest(q, []);
    assert.match(o.message.split("\n")[0]!, re, o.message);
    assert.match(o.message.split("\n\n")[1]!.split("\n")[0]!, /^Could a scholarship or an education loan add to it\?$/u, o.message);
  }
  const y = await guest("UK or Canada for an MBA? My budget is 30 lakh per year", []);
  assert.match(y.message, /A second year, if the course has one, is paid again from the same yearly budget/u, y.message);
});
test("w19 T-23: a budget code does not read keeps the old path and still gets the MBA table", async () => {
  for (const b of ["35-40 lakh", "GBP 25000"]) {
    const o = await guest(`UK or Canada for an MBA? My budget is ${b}`, []);
    assert.doesNotMatch(o.message, /With ₹|Your ₹/u, o.message);
    assert.match(o.message, /- Total: about ₹46\.3 lakh for the first year alone/u, o.message);
    assert.doesNotMatch(o.message, /no separate official MBA|I have no/u, o.message);
  }
});
test("w19 T-23: no stiff word anywhere in the lean family, and other MBA pairs get a plain honest line", async () => {
  const o = await guest("Germany or Ireland for an MBA? My budget is 30 lakh", []);
  assert.match(o.message, /These figures are for master's courses in general, not for an MBA alone\. MBA fees can be higher, so check the programme page\./u, o.message);
  const h = await guest("Canada ya Australia, MBA ke liye kaunsa better hai? budget 30 lakh hai", []);
  assert.doesNotMatch(h.message, STIFF, h.message);
  assert.match(h.message, /Ye figures master's courses ke liye hain, sirf MBA ke liye nahi\./u, h.message);
  for (const lang of LANGS) for (const lvl of ["bachelor's", "master's"]) {
    const pair = figuresForCompare(`UK or Canada ${lvl} cost, my budget`);
    for (const budget of ["30 lakh", "50 lakh"]) { const r = pairBudgetLean(pair, lang, `UK or Canada ${lvl} cost`, budget); assert.ok(r !== undefined && pair.length === 2, "lean made"); assert.doesNotMatch(r.message, STIFF, `${lang} ${lvl} ${budget}`); }
  }
});
test("w19 review: an Executive MBA never gets the regular MBA's fees, an online application beside the MBA still does", async () => {
  for (const q of ["UK or Canada for an Executive MBA? My budget is 30 lakh", "UK or Canada for an EMBA? My budget is 30 lakh", "UK ya Canada, online MBA ke liye kaunsa better hai? budget 30 lakh hai"]) {
    const o = await guest(q, []);
    assert.doesNotMatch(o.message, /Teesside|48,222|What a full-time MBA costs|full-time MBA ka kharcha/u, o.message);
  }
  assert.match((await guest("UK or Canada for an MBA? I can apply online. My budget is 30 lakh", [])).message, /Teesside/u);
});
test("w19 review: an MBA compare of another pair is not given a plain master's length", async () => {
  const o = await guest("Compare MBA in Canada and Australia", []);
  assert.doesNotMatch(o.message, /a master's takes/u, o.message);
  assert.match(o.message, /post-graduation work permit of up to 3 years/u, o.message);
});

// ---- 31 Dec (w24, T-12): the opening line, the kind of each tuition figure and the work period in the table ----
test("w24 T-12: the opening line does not call the work period a difference when it is the same; the tuition label names the kinds; the table has the stay row", async () => {
  for (const lang of LANGS) {
    const o = await guest(OPEN[lang], []);
    const first = head(o.message).split("\n")[0]!;
    assert.doesNotMatch(first, lang === "en" ? /real differences/u : lang === "hi-Latn" ? /asli fark do/u : /असली फर्क दो/u, first);
    const lines = o.message.split("\n");
    if (lang === "en") {
      const label = lines.find((l) => l.startsWith("Official tuition for one year"))!;
      assert.equal(label, "Official tuition for one year, international master's students (Canada: an average; Australia: examples only):", label);
      const at = lines.indexOf("After the degree, how long you can work:");
      assert.ok(at > lines.indexOf(label), o.message);
      assert.match(lines[at + 1]!, /^Canada: a post-graduation work permit of up to 3 years, set by the length of your programme$/u, lines[at + 1]);
      assert.match(lines[at + 2]!, /^Australia: a Temporary Graduate visa of 3 years/u, lines[at + 2]);
      assert.ok(at < lines.findIndex((l) => l.startsWith("Your ")) || !lines.some((l) => l.startsWith("Your ")), "the stay row sits inside the table, before the budget rows");
    }
  }
  // close misses: a pair whose fee lines are the same kind gets the old label, and a pair with a longer work period says so in its opening line (31 Dec, w28: new words)
  const uk = await guest("Compare masters in computer science in the UK and Canada for an Indian student", []);
  assert.match(uk.message, /^The UK asks you to show less for living costs: about ₹12\.8 lakh \(9 months, outside London\), against about ₹15\.1 lakh for the first year in Canada\. Tuition varies, so compare it course by course\. After the degree you can work longer in Canada: up to 3 years, against 18 months in the UK\./u, uk.message);
  assert.match(uk.message, /\nOfficial tuition for one year, international master's students:\n/u, uk.message);
});
// ---- 31 Dec (w24, T-23): the table header says how long the Canadian course is, beside "first year" ----
test("w24 T-23: UK or Canada MBA: both course lengths are in the table headers, and the page behind the Canadian length is a source", async () => {
  const ask = { en: "UK or Canada for an MBA? My budget is 30 lakh", "hi-Latn": "UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai", hi: "यूके या कनाडा, एमबीए के लिए कौन सा बेहतर है? बजट 30 लाख है" } as const;
  for (const lang of LANGS) {
    const o = await guest(ask[lang], []);
    const lines = o.message.split("\n");
    const uk = lines.find((l) => /^(?:UK|यूके) \(/u.test(l))!, ca = lines.find((l) => /^(?:Canada|कनाडा) \(/u.test(l))!;
    assert.ok(uk && ca, `${lang}: ${o.message}`);
    assert.match(uk, lang === "en" ? /one-year MBA/u : lang === "hi-Latn" ? /ek saal ka MBA/u : /एक साल का MBA/u, uk);
    assert.match(ca, lang === "en" ? /first year; a master's takes 1 or 2 years/u : lang === "hi-Latn" ? /pehla saal; master's 1 ya 2 saal/u : /पहला साल; मास्टर्स 1 या 2 साल/u, ca);
    assert.ok(o.sources.includes("https://www.educanada.ca/study-plan-etudes/graduate-studies-etudes-superieures.aspx?lang=eng"), o.sources.join(" "));
  }
});
// ---- 31 Dec (w28, T-12): the opening line is a verdict in plain words, with only what the table under it holds ----
const W28_PLACE: Record<(typeof LANGS)[number], Record<string, string>> = {
  en: { de: "Germany", ie: "Ireland", uk: "the UK", ca: "Canada", au: "Australia", nz: "New Zealand" },
  "hi-Latn": { de: "Germany", ie: "Ireland", uk: "UK", ca: "Canada", au: "Australia", nz: "New Zealand" },
  hi: { de: "जर्मनी", ie: "आयरलैंड", uk: "यूके", ca: "कनाडा", au: "ऑस्ट्रेलिया", nz: "न्यूज़ीलैंड" },
};
const W28_ID: Record<string, string> = { de: "de_blocked_account", ie: "ie_living_funds", uk: "uk_living_funds", ca: "ca_living_funds", au: "au_living_funds", nz: "nz_living_funds" };
const w28Ask = (a: string, b: string, level: "bachelor" | "master", lang: (typeof LANGS)[number]): string => { const p = W28_PLACE[lang], x = p[a]!, y = p[b]!;
  return lang === "en" ? `Compare ${level}s in ${x} and ${y}` : lang === "hi-Latn" ? `${x} aur ${y} mein ${level}s ki tulna karo` : `${x} और ${y} में ${level === "master" ? "मास्टर्स" : "बैचलर्स"} की तुलना करो`; };
const w28Card = (a: string, b: string, level: "bachelor" | "master", lang: (typeof LANGS)[number]): string => {
  const pair = [a, b].map((k) => FIGURES.find((f) => f.id === W28_ID[k])!), ask = w28Ask(a, b, level, lang), c = pairOpenCompare(ask, pair, ask, lang);
  assert.ok(c, ask); return c.message.split("\n")[0]!;
};
test("w28 T-12: Canada and Australia, the opening line in three languages", () => {
  assert.equal(w28Card("ca", "au", "master", "en"), "By the official figures, Canada costs less to live in: about ₹15.1 lakh for the first year, against about ₹17.9 lakh for Australia. Tuition varies, so compare it course by course. After the degree you can work for up to 3 years in both.");
  assert.equal(w28Card("ca", "au", "master", "hi-Latn"), "Official figures ke hisaab se Canada mein rehna sasta hai: pehle saal ke liye lagbhag ₹15.1 lakh, jabki Australia mein lagbhag ₹17.9 lakh. Tuition fee har course mein alag hoti hai, isliye course dekhkar compare kijiye. Degree ke baad dono mein 3 saal tak kaam kar sakte hain.");
  assert.equal(w28Card("ca", "au", "master", "hi"), "सरकारी आँकड़ों के हिसाब से कनाडा में रहना सस्ता है: पहले साल के लिए लगभग ₹15.1 लाख, जबकि ऑस्ट्रेलिया में लगभग ₹17.9 लाख। ट्यूशन फीस हर कोर्स में अलग होती है, इसलिए कोर्स देखकर तुलना कीजिए। डिग्री के बाद दोनों में 3 साल तक काम कर सकते हैं।");
});
test("w28 T-12: every pair, level and language: no odd phrase, no tuition verdict but Germany's, every figure stands in the table, the same figures in all languages", async () => {
  const keys = Object.keys(W28_ID);
  for (const a of keys) for (const b of keys) if (a !== b) for (const level of ["bachelor", "master"] as const) {
    const nums = LANGS.map((lang) => {
      const m = w28Card(a, b, level, lang), why = `${a}-${b} ${level} ${lang}: ${m}`;
      assert.doesNotMatch(m, /living money|rehne ka paisa|main difference|cheaper|undefined|NaN/iu, why);
      assert.ok(m.length <= 360, `${m.length} ${why}`);
      const de = a === "de" || b === "de";
      assert.equal(/Germany's state universities mostly charge no tuition|its state universities mostly charge no tuition|zyadatar tuition fee nahi|ज़्यादातर ट्यूशन फीस नहीं/u.test(m), de, why);
      if (!de) assert.match(m, /compare it course by course|course dekhkar compare|कोर्स देखकर तुलना/u, why);
      if (lang === "hi") assert.doesNotMatch(m, /[A-Za-z]/u, why);
      if (a === "uk" || b === "uk") assert.match(m, /9 months, outside London|9 mahine, London ke bahar|9 महीने, लंदन के बाहर/u, why); // the UK figure is nine months, so it is never told as a year
      return digits(m).sort().join(" ");
    });
    assert.equal(nums[1], nums[0], `${a}-${b} ${level}`); assert.equal(nums[2], nums[0], `${a}-${b} ${level}`);
  }
  // Ireland and New Zealand ask for nearly the same amount: neither is called less.
  assert.match(w28Card("ie", "nz", "master", "en"), /^Living costs are about the same: you show about ₹9\.9 lakh for the first year in Ireland and about ₹10 lakh in New Zealand\./u);
  // the figures of the line stand in the table below it
  const o = await guest("Compare masters in Ireland and Australia", []);
  const table = o.message.slice(o.message.indexOf("\n\n") + 2);
  for (const x of head(o.message).split("\n")[0]!.match(/₹[\d.]+/gu)!) assert.ok(table.includes(x), `${x}\n${o.message}`);
});
test("w28 T-12: Germany's line puts the tuition first and its living amount beside the other's", () => {
  assert.equal(w28Card("de", "ie", "master", "en"), "Germany is strong on tuition: its state universities mostly charge no tuition. For living costs Ireland asks you to show less: about ₹9.9 lakh for the first year, against about ₹11.8 lakh for Germany. After the degree you can work longer in Ireland: up to 24 months, against up to 18 months in Germany.");
  assert.match(w28Card("de", "ca", "master", "en"), /^Germany is strong on cost: its state universities mostly charge no tuition\. For the first year's living costs you show about ₹11\.8 lakh there, against about ₹15\.1 lakh in Canada\./u);
  for (const lang of LANGS) assert.doesNotMatch(w28Card("ie", "de", "master", lang), /strong on cost|Kharche ke hisaab se|^खर्च के हिसाब से/u);
  assert.match(w28Card("de", "uk", "master", "en"), /After the degree you can work for up to 18 months in both\.$/u);
});
