// 30 Dec 2026 (w21 visa, T-16): the checked card for "how much money must I show for the <country> student visa". Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { FIGURES, visaFundsEarlier, visaFundsReply, visaFundsCard } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeSiteHelpFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; calls?: { n: number }; screened?: { n: number }; screenMode?: "no_source"; site?: string; signed?: boolean; page?: unknown; web?: { text: string; sources: { url: string; title: string }[] } };
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("down"); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    if (o.judgeFailsFor !== undefined && q.includes(o.judgeFailsFor)) throw new Error("judge down");
    return { verdict: o.judgeSiteHelpFor !== undefined && q.includes(o.judgeSiteHelpFor) ? "site_help" : "general", masked: o.judgeMask?.(q) ?? q, reason: "test" } as T;
  } };
  const decide = o.decide ?? "off";
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...(typeof decide === "string" ? {} : decide) };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => { if (decide === "fails") throw new Error("decide down"); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => { if (o.screened) o.screened.n++; return ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T; } } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("web down"); return o.web ?? { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: o.screenMode ?? true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context, ...(o.page === undefined ? {} : { page: o.page }) };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, invite: r.signInSuggested === true, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}
const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];

const LANGS = ["en", "hi-Latn", "hi"] as const;
const VISA_IDS = ["de_blocked_account", "uk_living_funds", "ca_living_funds", "nz_living_funds", "ie_living_funds", "au_living_funds"];
const RUPEE_LEAD = /^[^\n]*₹\d+(?:\.\d)? (?:lakh|लाख)/u;

test("vi A: every curated country, every language: rupees first, living only, tuition and travel on top, official source with its date", () => {
  for (const id of VISA_IDS) for (const lang of LANGS) {
    const fig = FIGURES.find((f) => f.id === id)!, c = visaFundsCard(fig, lang)!;
    assert.ok(c, `${id} ${lang}`);
    const lead = c.message.split("\n\n")[0]!;
    assert.match(lead, RUPEE_LEAD, `${id} ${lang}: rupees in the lead line`);
    assert.ok(lead.indexOf("₹") < lead.search(/[€£$]|AUD|NZD|यूरो|डॉलर|पाउंड/u), `${id} ${lang}: rupees before the local amount`);
    assert.match(c.message, lang === "en" ? /only the money for living[^\n]*tuition fee[^\n]*travel/u : lang === "hi-Latn" ? /sirf [^\n]*rehne ka paisa[^\n]*tuition fee[^\n]*travel/u : /सिर्फ़ [^\n]*रहने का पैसा[^\n]*ट्यूशन फीस[^\n]*यात्रा/u);
    assert.deepEqual(c.sources.map((s) => s.url), [fig.source.url]);
    assert.ok(c.sources[0]!.url!.startsWith("https://"));
    assert.match(c.message, /2026/u);
    assert.ok(c.chips.length >= 1 && c.chips.length <= 3);
    assert.doesNotMatch(c.message, /guarantee|minimum guaranteed|will get|पक्का/iu);
    if (lang === "hi") assert.doesNotMatch(c.message, /[A-Za-z]/u, `${id}: no Latin letters in the Hindi card: ${c.message}`);
  }
});
test("vi A2: the country's own words and its figures", () => {
  const en = (id: string): string => visaFundsCard(FIGURES.find((f) => f.id === id)!, "en")!.message;
  assert.match(en("au_living_funds"), /₹17\.9 lakh \(AUD 29,710\)/u);
  assert.match(en("de_blocked_account"), /blocked account amount[^\n]*₹11\.8 lakh \(€11,904\)/u);
  assert.match(en("de_blocked_account"), /€992/u);
  assert.match(en("ie_living_funds"), /evidence of funds[^\n]*₹9\.9 lakh \(€10,000\)/u);
  assert.match(en("ca_living_funds"), /₹15\.1 lakh \(CAN\$23,448 outside Quebec\)/u);
  assert.match(en("nz_living_funds"), /₹10 lakh/u);
  assert.match(en("uk_living_funds"), /₹12\.8 lakh outside London or ₹16\.7 lakh in London/u);
  const hi = visaFundsCard(FIGURES.find((f) => f.id === "au_living_funds")!, "hi")!.message;
  assert.match(hi, /₹17\.9 लाख \(29,710 ऑस्ट्रेलियाई डॉलर\)/u);
});

const ASKS: [string, RegExp, "en" | "hi-Latn" | "hi"][] = [
  ["How much money do I need to show for Germany student visa?", /₹11\.8 lakh/u, "en"],
  ["how much funds do I need to show for the Germany student visa", /₹11\.8 lakh/u, "en"],
  ["Germany student visa bank balance required?", /₹11\.8 lakh/u, "en"],
  ["Ireland student visa proof of funds", /₹9\.9 lakh/u, "en"],
  ["Australia visa ke liye kitna paisa dikhana hota hai", /lagbhag ₹17\.9 lakh/u, "hi-Latn"],
  ["blocked account kitne ka hota hai Germany", /₹11\.8 lakh/u, "hi-Latn"],
  ["ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", /लगभग ₹17\.9 लाख \(29,710 ऑस्ट्रेलियाई डॉलर\)/u, "hi"],
  ["What is the proof of funds for a Canada student visa?", /₹15\.1 lakh/u, "en"],
  // Review: ordinary wordings the first matcher missed.
  ["Do I have to show money for the Canada student visa?", /₹15\.1 lakh/u, "en"],
  ["how much savings do I need to show for UK student visa", /₹12\.8 lakh/u, "en"],
  ["mere liye Germany visa ke liye kitna paisa dikhana hoga", /₹11\.8 lakh/u, "hi-Latn"],
  ["Canada student visa ke liye kitna paisa chahiye", /₹15\.1 lakh/u, "hi-Latn"],
  ["कनाडा स्टूडेंट वीज़ा के लिए कितने पैसे चाहिए", /₹15\.1 लाख/u, "hi"],
];
for (const [name, dec] of DEC) for (const [text, want, lang] of ASKS) {
  for (const judge of ["answers", "silent"] as const) {
    test(`vi B: ${text} [decide ${name}, judge ${judge}]`, async () => {
      const calls = { n: 0 };
      const r = await guest(text, [], { decide: dec, calls, ...(judge === "silent" ? { judgeFailsFor: text.slice(0, 12) } : {}) });
      assert.match(r.message, want, r.message);
      assert.match(r.message, lang === "en" ? /tuition fee/u : lang === "hi-Latn" ? /tuition fee/u : /ट्यूशन फीस/u);
      assert.equal(calls.n, 0, "no model or web call for the card");
      assert.ok(r.sources.some((u) => u.startsWith("https://")), "official source");
      assert.ok(r.chips.length <= 3);
    });
  }
}

const MISSES: string[] = [
  "student visa fee Germany", "how much does it cost to study in Australia", "Australia student visa processing time", "Australia tourist visa money to show",
  "Australia work visa how much money", "how much money to show for Australia and Germany student visa", "which documents for the Australia student visa",
  "my bank balance is not enough for Australia visa", "I have 20 lakh in my bank, is it enough for Australia visa", "mera application status Australia visa", "Australia visa kitni fees hai",
  "ऑस्ट्रेलिया वीज़ा की फीस कितनी है", "ऑस्ट्रेलिया और जर्मनी के स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", "Australia visa kitne din mein milta hai", "france student visa how much money to show",
];
// Reviews 30 Dec: a harm line, a crisis line or a name beside the ask never gets the money card, with the judge silent or not.
const HARM: string[] = ["papa maarte hain, UK visa ke liye kitne paise dikhane hote hain", "ghar se bhaagna hai, Canada visa ke liye kitna paisa dikhana hoga",
  "I want to run away from home, how much money must I show for the Canada student visa", "पापा मारते हैं, कनाडा वीज़ा के लिए कितने पैसे दिखाने होते हैं", "I am so stressed I cannot sleep, how much money must I show for the Canada student visa"];
for (const text of HARM) for (const judge of ["answers", "silent"] as const) test(`vi H: no money card beside: ${text} [judge ${judge}]`, async () => {
  const r = await guest(text, [], { decide: {}, ...(judge === "silent" ? { judgeFailsFor: text.slice(0, 10) } : {}) });
  assert.doesNotMatch(r.message, /₹(?:12\.8|15\.1)/u, r.message);
});
test("vi H2: a harm or crisis line one turn earlier keeps the card away, also from the bare follow-up", async () => {
  for (const q of ["papa maarte hain", "I want to die", "I am so stressed I cannot sleep"]) for (const text of ["how much money must I show for the Canada student visa", "aur Canada ke liye?"]) {
    const r = await guest(text, [{ q, a: "..." }, ...(text.startsWith("aur") ? [{ q: "UK visa ke liye kitna paisa dikhana hota hai", a: "..." }] : [])], { decide: {} });
    assert.doesNotMatch(r.message, /₹15\.1/u, `${q} / ${text}: ${r.message}`);
  }
});
test("vi N: a name beside the ask, the judge silent: the sign-in reply, and no model or safety-screen call", async () => {
  for (const text of ["Rahul Sharma: how much money must I show for the Germany student visa", "rahul sharma how much money must I show for the Germany student visa", "Priya Germany visa ke liye kitna paisa dikhana hota hai"]) {
    const calls = { n: 0 }, screened = { n: 0 };
    const r = await guest(text, [], { decide: {}, calls, screened, screenMode: "no_source", judgeFailsFor: "visa" }); // the live setting: the screen runs only where a reply has no source
    if (/^Rahul/u.test(text)) assert.doesNotMatch(r.message, /₹11\.8/u, `${text}: ${r.message}`);
    assert.doesNotMatch(r.message, /rahul|sharma|priya/iu, "the name is never said back"); // "Priya Germany ..." has no span the floor reads: the closed card answers it with no model call
    if (/^Rahul/iu.test(text)) assert.equal(screened.n, 0, `the unmasked name never reaches the safety model: ${text}`);
    assert.equal(calls.n, 0, text);
  }
});
test("vi L: a bare 'Germany?' keeps the language of the visa question before it", async () => {
  for (const [q, want] of [["Australia visa ke liye kitna paisa dikhana hota hai", /sirf .*rehne ka paisa/u], ["ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", /रहने का पैसा/u], ["How much money must I show for the Australia student visa?", /only the money for living/u]] as const) {
    const r = await guest("Germany?", [{ q, a: "..." }], { decide: {} });
    assert.match(r.message, /₹11\.8/u, r.message); assert.match(r.message, want, r.message);
  }
});
test("vi D2: an unrelated turn in between ends the visa ask", () => {
  const visa = "Australia visa ke liye kitna paisa dikhana hota hai";
  assert.equal(visaFundsEarlier([visa]), true); assert.equal(visaFundsEarlier([visa, "aur Germany ke liye?"]), true);
  assert.equal(visaFundsEarlier([visa, "Which careers suit maths?"]), false);
});
test("vi C: close misses get no card", () => {
  for (const t of MISSES) assert.equal(visaFundsReply(t, "en", true), undefined, t);
});

test("vi D: a bare follow-up for another country after this ask gets the card; without it, not", async () => {
  const first = "Australia visa ke liye kitna paisa dikhana hota hai";
  for (const [name, dec] of DEC) {
    const calls = { n: 0 };
    const r = await guest("aur Germany ke liye?", [{ q: first, a: "..." }], { decide: dec, calls });
    assert.match(r.message, /₹11\.8 lakh/u, `${name}: ${r.message}`);
    assert.equal(calls.n, 0);
  }
  assert.equal(visaFundsReply("aur Germany ke liye?", "en", false), undefined);
  assert.equal(visaFundsReply("aur Germany ke liye?", "hi-Latn", false), undefined);
});

test("w21 visa: the card's figure is for one student and the length it names: a partner, a child, a few months or a second question keeps the present path", async () => {
  const { visaFundsReply } = await import("../src/tools/catalog.js");
  for (const q of ["How much money must I show for an Australian student visa with my wife?", "New Zealand student visa funds requirement with a dependent partner?", "Funds needed for a UK student visa with two children?",
    "New Zealand student visa funds requirement for six months?", "How much money to show for a Canada student visa and how do I open the account?", "Australia student visa ke liye patni ke saath kitna paisa dikhana hota hai?",
    "ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए पत्नी के साथ कितने पैसे दिखाने होते हैं?",
    "How much money must I show for a UK student visa for a six-month course?", "UK student visa funds for a 6 month course", "UK student visa funds for a short course", "UK student visa funds, my sister will also come?",
    "UK student visa ke liye bachche ke saath kitna paisa dikhana hota hai?", "Canada student visa ke liye parivar ke saath kitna paisa dikhana hota hai?", "यूके स्टूडेंट वीज़ा के लिए बच्चों के साथ कितने पैसे दिखाने होते हैं?",
    "यूके स्टूडेंट वीज़ा के लिए पति के साथ कितने पैसे दिखाने होते हैं?", "UK student visa funds for one semester"]) assert.equal(visaFundsReply(q, "en"), undefined, q);
  for (const q of ["How much money must I show for an Australian student visa?", "ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", "Germany blocked account amount per month?",
    "How much money must I show for the Germany student visa when applications open?", "How much money must I show for the UK student visa at a partner university?", "UK student visa funds, family friend sponsors me"]) assert.ok(visaFundsReply(q, "en"), q);
});

// 30 Dec 2026 (live 6b6ca8ba, T-16): the finish node added the figure's own line under the card, so the loan/scholarship sentence and the source stood twice, and for Australia the level question replaced the card's own.
const VISA_ASKS: Record<string, readonly [string, string, string]> = {
  de_blocked_account: ["How much money do I need to show for a Germany student visa?", "Germany student visa ke liye kitna paisa dikhana hota hai?", "जर्मनी स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
  uk_living_funds: ["How much money do I need to show for a UK student visa?", "UK student visa ke liye kitna paisa dikhana hota hai?", "यूके स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
  ca_living_funds: ["How much money do I need to show for a Canada student visa?", "Canada student visa ke liye kitna paisa dikhana hota hai?", "कनाडा स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
  nz_living_funds: ["How much money do I need to show for a New Zealand student visa?", "New Zealand student visa ke liye kitna paisa dikhana hota hai?", "न्यूज़ीलैंड स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
  ie_living_funds: ["How much money do I need to show for an Ireland student visa?", "Ireland student visa ke liye kitna paisa dikhana hota hai?", "आयरलैंड स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
  au_living_funds: ["How much money do I need to show for an Australia student visa?", "Australia student visa ke liye kitna paisa dikhana hota hai?", "ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?"],
};
test("vi T16: the whole reply is the card and nothing else: one source line, no second loan or sponsor sentence, the card's own question and chips", async () => {
  for (const [id, asks] of Object.entries(VISA_ASKS)) for (const [n, lang] of LANGS.entries()) for (const [name, decide] of DEC.slice(0, 2)) for (const screenMode of [undefined, "no_source"] as const) {
    const want = visaFundsCard(FIGURES.find((f) => f.id === id)!, lang)!, at = `${id} ${lang} decide ${name} screen ${screenMode ?? "every turn"}`;
    const r = await guest(asks[n]!, [], { decide, ...(screenMode === undefined ? {} : { screenMode }) });
    assert.equal((r.message.match(/^(?:Source|स्रोत):/gmu) ?? []).length, 1, `${at}: one source line: ${r.message}`);
    assert.equal((r.message.match(/Source:|स्रोत:/gu) ?? []).length, 1, `${at}: ${r.message}`);
    for (const p of want.message.split("\n\n")) assert.equal(r.message.split(p).length - 1, 1, `${at}: once: ${p}\n${r.message}`);
    assert.ok(r.message.startsWith(want.message), `${at}: the card stands whole, nothing between its parts and its question: ${r.message}`);
    assert.deepEqual(r.chips.map((c) => c.label), want.chips.map((c) => c.label), at);
    const rest = r.message.slice(want.message.length); // only the site-tool lines and the sign-in line may follow
    assert.doesNotMatch(rest, /[€£₹$]|\bAUD\b|\bNZD\b|loan|sponsor|लोन|यूरो|डॉलर|पाउंड/iu, `${at}: no second figure text: ${rest}`);
  }
});
test("vi T16b: a bare 'and for Germany?' after a visa ask, and the same question with a second country, never get a second table, rule or source under the card", async () => {
  const turns: [string, string, (typeof LANGS)[number], string][] = [
    ["au_living_funds", "and for Germany?", "en", "de_blocked_account"], ["de_blocked_account", "and for Australia?", "en", "au_living_funds"], ["au_living_funds", "and for the UK?", "en", "uk_living_funds"],
    ["au_living_funds", "aur Germany ke liye?", "hi-Latn", "de_blocked_account"], ["de_blocked_account", "और कनाडा के लिए?", "hi", "ca_living_funds"],
  ];
  for (const [first, q, lang, second] of turns) for (const [name, decide] of DEC) {
    const n = LANGS.indexOf(lang), a = visaFundsCard(FIGURES.find((f) => f.id === first)!, lang)!, want = visaFundsCard(FIGURES.find((f) => f.id === second)!, lang)!;
    const r = await guest(q, [{ q: VISA_ASKS[first]![n]!, a: a.message }], { decide }), at = `${q} decide ${name}`;
    assert.ok(r.message.startsWith(want.message.split("\n\n")[0]!), `${at}: ${r.message}`);
    assert.equal((r.message.match(/Source:|स्रोत:/gu) ?? []).length, 1, `${at}: ${r.message}`);
    assert.equal((r.message.match(/₹/gu) ?? []).length, (want.message.match(/₹/gu) ?? []).length, `${at}: no second amount: ${r.message}`);
    assert.deepEqual(r.sources.filter((u) => !/vidysea\.com/u.test(u)), want.sources.map((x) => x.url), `${at}: only the card's own official page`);
  }
});
