// 30 Dec (w16, X1): the lean of a budget-only pick is the code's, the Netherlands cost card reads plainly, the next step opens our own search. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, budgetOnlyPick, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean };
/** A guest turn as the live API builds it; `model` is what the fake model says (empty string = an empty answer). */
async function guest(text: string, model: string, o: Opt = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: model, inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.modelFails) throw new Error("model down"); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.modelFails) throw new Error("web down"); return { text: model, sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", ui: JSON.stringify(r.ui ?? {}), state: r.state, sources: r.sources.map((x) => x.url ?? ""), r };
}
/** The part above the figure table: the lean and its reason. */
const head = (m: string): string => m.split(/\n\n/u)[0]!;

// ---- A: the lean of a budget-only pick ----
const ASK = "UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai";
const MODELS: Record<string, string> = {
  leansUk: "Agar yeh budget poore course ke liye hai, to mera jhukaav UK ki taraf hai kyunki yahan MBA aam taur par 1 saal ka hota hai.\n\nAapke liye kya zyada zaroori hai?",
  leansCanada: "Agar yeh budget poore course ke liye hai, to mera jhukaav Canada ki taraf hai kyunki yahan MBA do saal ka hota hai aur post-study work permit teen saal tak ka milta hai.\n\nKya aap job ke liye wahan rukna chahte hain?",
  neither: "Dono achhe hain aur dono ke apne fayde hain.",
  empty: "",
};
test("w16 A: the lean of a budget-only pick is the same for every model text, and it is the table's own result", async () => {
  const seen = new Set<string>();
  for (const [name, model] of Object.entries(MODELS)) {
    const o = await guest(ASK, model);
    const h = head(o.message);
    assert.match(h, /^₹30 lakh mein UK zyada paas hai, par wahan bhi thoda kam padega/u, `${name}: ${o.message}`);
    assert.doesNotMatch(h, /Canada ki taraf/u, name);
    assert.match(o.message, /\nCourse ke baad kaam ke liye Canada mein post-graduation work permit 3 saal tak/u, `${name}: ${o.message}`);
    assert.match(o.message, /- Kul: lagbhag ₹32\.9–34 lakh/u, "the table is still there");
    assert.equal(o.state, "ok", name);
    seen.add(h);
  }
  const failed = await guest(ASK, "x", { modelFails: true });
  assert.match(head(failed.message), /^₹30 lakh mein UK zyada paas hai/u, failed.message);
  seen.add(head(failed.message));
  assert.equal(seen.size, 1, [...seen].join("\n---\n"));
});
test("w16 A: both orders, 'vs', English, Hindi script", async () => {
  const cases: [string, RegExp][] = [
    ["Canada ya UK, MBA ke liye kaunsa better hai? mera budget 30 lakh hai", /^₹30 lakh mein UK zyada paas hai/u],
    ["UK vs Canada for an MBA, which is better for me? My budget is 30 lakh", /^With ₹30 lakh the UK is closer, but it falls a little short/u],
    ["MBA के लिए यूके या कनाडा, कौन सा बेहतर है? मेरा बजट 30 लाख है", /^₹30 लाख में यूके ज़्यादा पास है/u],
  ];
  for (const [q, re] of cases) for (const model of [MODELS.leansUk!, MODELS.leansCanada!]) {
    const o = await guest(q, model);
    assert.match(head(o.message), re, `${q}: ${o.message}`);
    assert.doesNotMatch(head(o.message), /Canada ki taraf|towards Canada|कनाडा की ओर/u, q);
  }
});
test("w16 A: a budget given in the turn before counts; other wishes leave the model's pick alone", async () => {
  const early = await guest("UK ya Canada, MBA ke liye kaunsa better hai mere liye?", MODELS.leansCanada!, { context: [{ q: "mera budget 30 lakh hai", a: "Theek hai." }] });
  assert.match(head(early.message), /^₹30 lakh mein UK zyada paas hai/u, early.message);
  for (const q of ["UK ya Canada, MBA ke liye kaunsa better hai? budget 30 lakh hai, mujhe wahan job karni hai", "UK or Canada for an MBA, which is better? budget 30 lakh, I want courses in English"]) {
    const o = await guest(q, MODELS.leansCanada!);
    assert.match(o.message, /Canada/u, q);
    assert.doesNotMatch(head(o.message), /Counting the first year only|Pehle saal ka hisaab lein/u, q);
  }
});
test("w16 A: no level is never guessed; a smaller budget gap is no lean", async () => {
  const none = await guest("UK ya Canada, kaunsa better hai mere liye? budget 30 lakh hai", MODELS.leansUk!);
  assert.doesNotMatch(none.message, /jhukaav UK ki taraf/u, none.message);
  assert.match(none.message, /bachelor's plan kar rahe hain ya master's\?/u, none.message);
});

import { figuresForCompare, pairBudgetLean } from "../src/tools/catalog.js";
const NAMES = ["Germany", "UK", "Canada", "New Zealand", "Ireland", "Australia"];
test("w16 A: every pair, both orders, every level and budget: one lean, the same in both orders; same rank with a clear money gap leans to the richer; a small gap leans to none", () => {
  const kinds = new Set<string>();
  for (const a of NAMES) for (const b of NAMES) {
    if (a >= b) continue;
    for (const level of ["bachelor", "master"] as const) for (let lakh = 5; lakh <= 90; lakh += 1) {
      const text = `${a} or ${b} ${level}'s, which is better on my budget`;
      const ab = figuresForCompare(text), ba = figuresForCompare(`${b} or ${a} ${level}'s, which is better on my budget`);
      if (ab.length !== 2 || ba.length !== 2) continue;
      const budget = `${lakh} lakh`;
      for (const lang of ["en", "hi-Latn", "hi"] as const) {
        const x = pairBudgetLean(ab, lang, text, budget), y = pairBudgetLean(ba, lang, text, budget);
        assert.ok(x && y, `${a} ${b} ${level} ${lakh}`);
        assert.equal(x.lean, y.lean, `${a}/${b} ${level} ${lakh} ${lang}: the lean follows the table, not the order`);
        assert.doesNotMatch(x.message, /undefined|NaN/u);
        if (lang === "en") kinds.add(x.lean === undefined ? (/about the same/u.test(x.message) ? "same" : /not lean towards either/u.test(x.message) ? "neither" : "nofee") : "lean");
      }
    }
  }
  assert.deepEqual([...kinds].sort(), ["lean", "neither", "nofee"]); // "same" (equal rank, under 2 lakh apart) only ever happened where neither country fits
});

// ---- B: the Netherlands cost card reads plainly ----
import { STUDY_BUDGETS } from "../src/tools/catalog.js";
test("w16 B: the three country cards: plain wording, same figures", () => {
  const nl = STUDY_BUDGETS.nl.message;
  assert.match(nl.en, /These totals add up the estimates published by Study in NL \(checked 17 Dec 2026\)/u);
  assert.match(nl["hi-Latn"], /Yeh kul Study in NL ke apne anumaanon ko jodkar bana hai/u);
  assert.match(nl.hi, /यह कुल Study in NL के अपने अनुमानों को जोड़कर बना है/u);
  for (const t of Object.values(nl)) assert.doesNotMatch(t, /These add up Study|ka jod hai|का जोड़ है/u);
  for (const lang of ["en", "hi-Latn", "hi"] as const) for (const fig of ["€24,000–€48,000", "€21,000–€38,000", "€9,000–€20,000", "€12,000–€30,000", "€1,000–€1,500", "₹23.7–47.5", "₹20.8–37.6"]) assert.ok(nl[lang].includes(fig), `${lang} ${fig}`);
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    for (const fig of ["€35,000–€67,000", "€14,000–€40,000", "€15,000–€30,000", "€21,050–€27,050", "₹34.7–66.3"]) assert.ok(STUDY_BUDGETS["ie-masters"].message[lang].includes(fig), `ie ${lang} ${fig}`);
    for (const fig of ["€12,000–€12,800", "€11,904", "€992", "€850", "₹11.9–12.7"]) assert.ok(STUDY_BUDGETS.de.message[lang].includes(fig), `de ${lang} ${fig}`);
  }
  assert.match(STUDY_BUDGETS.de.message.en, /Living: €11,904 for the year, which is up to €992 a month\./u);
  assert.match(STUDY_BUDGETS["ie-masters"].message.en, /Living: in Dublin, Trinity estimates €21,050–€27,050 per year for postgraduate students\. This includes accommodation but not tuition/u);
});
test("w16 B: a student reads the plain Netherlands line", async () => {
  const o = await guest("What does it cost to study in the Netherlands?", "x");
  assert.match(o.message, /These totals add up the estimates published by Study in NL/u, o.message);
});

// ---- C: Germany or Ireland for computer science, "what next" ----
const T24 = "Germany or Ireland for computer science? I want courses in English";
const T24_A = "Ireland teaches in English and has many computer science courses, so I would lean towards Ireland. Germany also has English-taught programmes.\n\nWhat matters most to you?";
const NEXTS: Record<string, string> = {
  weak: "Visit the admissions pages of Trinity College Dublin or University College Dublin to review the undergraduate computer science module lists and entry requirements.\n\nWould you like to look at the course modules first?",
  steps: "Shortlist three courses, compare their entry requirements and check the intake dates.\n\nWhich city do you prefer?",
  empty: "",
};
test("w16 C: 'what should I do next?' offers our own search first, on every model text; level unknown asks bachelor's or master's; no undergraduate link", async () => {
  const bad: string[] = [];
  for (const [name, model] of Object.entries(NEXTS)) for (const modelFails of [false, true]) {
    const o = await guest("What should I do next?", model, { context: [{ q: T24, a: T24_A }], modelFails });
    const label = `${name} fails=${modelFails}: ${o.message}`;
    const ok = /University Finder/u.test(o.message) && /search/u.test(o.ui) && /[Cc]omputer/u.test(o.ui) && /bachelor's or a master's\?/u.test(o.message)
      && !/undergraduate|admissions pages|tcd\.ie|ucd\.ie/iu.test(o.message) && !/undergraduate/iu.test(o.sources.join(" "));
    if (!ok) bad.push(label.replace(/\n/gu, " / "));
  }
  assert.deepEqual(bad, []);
});
test("w16 C: with the level known, the finder is for that level and the question is the subject or none", async () => {
  const o = await guest("What should I do next?", NEXTS.weak!, { context: [{ q: "I want a master's in computer science in Germany or Ireland, in English", a: T24_A }] });
  assert.match(o.message, /University Finder/u, o.message);
  assert.doesNotMatch(o.message, /bachelor's or a master's\?|admissions pages/u, o.message);
  assert.match(o.ui, /[Mm]aster/u, o.ui);
});

// ---- X1 repair (x1r): neither fits; whose budget and which wishes; next-step words ----
const LEAN_HEAD = /Counting the first year only|Pehle saal ka hisaab lein|पहले साल का हिसाब लें/u;
test("x1r A: neither country fits: no lean, the honest words, one line on what would help (3 lakh, 15 lakh, 20 lakh UK/Canada MBA)", async () => {
  for (const lakh of [3, 15, 20]) for (const model of [MODELS.leansUk!, MODELS.leansCanada!, MODELS.empty!]) {
    const o = await guest(`UK or Canada for an MBA, which is better for me? My budget is ${lakh} lakh`, model);
    const h = head(o.message);
    assert.match(h, /would not lean towards either/u, `${lakh}: ${o.message}`);
    assert.doesNotMatch(h, /I lean towards|Counting the first year only/u, `${lakh}: ${h}`);
    assert.match(h, /scholarship/u, `${lakh}: ${h}`);
    assert.match(h, /higher budget/u, `${lakh}: ${h}`);
    assert.match(h, /lower-fee course/u, `${lakh}: ${h}`);
  }
  const o3 = await guest("UK or Canada for an MBA, which is better for me? My budget is 3 lakh", "x");
  assert.match(head(o3.message), /at least about ₹29\.9 lakh more than the ₹3 lakh/u, o3.message);
  const o15 = await guest("UK or Canada for an MBA, which is better for me? My budget is 15 lakh", "x");
  assert.match(head(o15.message), /at least about ₹17\.9 lakh more than the ₹15 lakh/u, o15.message);
  const hl = await guest("UK ya Canada, MBA ke liye kaunsa better hai? budget 20 lakh hai", "x");
  assert.match(head(hl.message), /dono mein se kisi ek ko behtar kehna mushkil hai/u, hl.message);
  const hi = await guest("MBA के लिए यूके या कनाडा, कौन सा बेहतर है? मेरा बजट 20 लाख है", "x");
  assert.match(head(hi.message), /दोनों में से किसी एक को बेहतर कहना मुश्किल है/u, hi.message);
});
test("x1r A: neither: Germany's no-tuition universities are named only when the pair lacks Germany and the budget covers Germany's living money plus 1 lakh", () => {
  const pair = figuresForCompare("UK or Canada master's on my budget");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = pairBudgetLean(pair, lang, "UK or Canada master's on my budget", "20 lakh")!;
    assert.equal(r.lean, undefined); assert.equal(r.asksLevel, false);
    assert.match(r.message, lang === "en" ? /Germany/u : lang === "hi" ? /जर्मनी/u : /Germany/u, `${lang}: ${r.message}`);
    assert.doesNotMatch(r.message, /undefined|NaN/u);
  }
  // 12 lakh: Germany's living money (about 11.8 lakh) plus 1 lakh is not covered, so Germany is not named; 3 lakh likewise.
  for (const lakh of ["3 lakh", "12 lakh"]) {
    const r = pairBudgetLean(pair, "en", "UK or Canada master's on my budget", lakh)!;
    assert.equal(r.lean, undefined);
    assert.doesNotMatch(r.message, /Germany/u, `${lakh}: ${r.message}`);
  }
  // A pair that holds Germany never names it again as the way out.
  const de = figuresForCompare("Germany or Canada master's on my budget");
  const r = pairBudgetLean(de, "en", "Germany or Canada master's on my budget", "3 lakh")!;
  assert.equal((r.message.match(/Germany/gu) ?? []).length <= 2, true, r.message);
});

const lean = (q: string, earlier: string[] = []): string | undefined => budgetOnlyPick(q, earlier);
test("x1r B1: a budget said for another person is not the student's; parents' words are", () => {
  for (const q of ["UK or Canada for MBA? My friend's budget is 30 lakh", "UK ya Canada MBA ke liye kaunsa behtar hai? mere bhai ka budget 30 lakh hai", "UK or Canada for MBA, which is better? My cousin said his budget is 30 lakh", "यूके या कनाडा MBA के लिए कौन सा बेहतर है? मेरे दोस्त का बजट 30 लाख है"])
    assert.equal(lean(q), undefined, q);
  assert.equal(lean("UK or Canada for MBA, which is better? My friend says Canada, but my budget is 30 lakh"), "30 lakh");
  assert.equal(lean("UK or Canada for MBA, which is better? My father's budget for me is 30 lakh"), "30 lakh");
  assert.equal(lean("UK or Canada for MBA, which is better? papa ka budget 30 lakh hai"), "30 lakh");
  // an earlier turn: the friend's budget never becomes the student's
  assert.equal(lean("UK or Canada for MBA, which is better for me?", ["my friend's budget is 30 lakh"]), undefined);
  assert.equal(lean("UK or Canada for MBA, which is better for me?", ["my budget is 30 lakh"]), "30 lakh");
});
test("x1r B2: a wish from an earlier turn stops the lean in code", () => {
  for (const early of ["I want to work after my studies", "mujhe wahan settle hona hai", "I want courses taught in English", "can I stay on after the degree?"])
    assert.equal(lean("UK or Canada for MBA, which is better for me? My budget is 30 lakh", [early]), undefined, early);
  assert.equal(lean("UK or Canada for MBA, which is better for me? My budget is 30 lakh", ["hello"]), "30 lakh");
});
test("x1r B3: only known words leave the lean to the code; any other wish falls back to the model", () => {
  for (const extra of ["rukna", "nokri", "angrezi", "I want London", "I like Toronto", "friendly people", "Indian community", "GPA 7", "MBA in marketing"])
    for (const q of [`UK or Canada for MBA, which is better? My budget is 30 lakh. ${extra}`, `UK ya Canada MBA ke liye kaunsa behtar hai? budget 30 lakh hai, ${extra}`])
      assert.equal(lean(q), undefined, q);
  for (const q of ["UK or Canada for MBA? My budget is 30 lakh", "budget 30 lakh hai, UK ya Canada MBA ke liye kaunsa behtar hai", "बजट 30 लाख है, यूके या कनाडा MBA के लिए कौन सा बेहतर है?",
    ASK, "Canada ya UK, MBA ke liye kaunsa better hai? mera budget 30 lakh hai", "UK vs Canada for an MBA, which is better for me? My budget is 30 lakh", "MBA के लिए यूके या कनाडा, कौन सा बेहतर है? मेरा बजट 30 लाख है"])
    assert.equal(lean(q), "30 lakh", q);
});
test("x1r B4: budget spellings give the same lean as lakh; a range and other currencies give none", async () => {
  for (const [spell, as] of [["2.5 million", "25 lakh"], ["3 million rupees", "30 lakh"], ["30,00,000", "30 lakh"], ["3000000", "30 lakh"], ["Rs 30,00,000", "30 lakh"], ["30 lakh", "30 lakh"]] as const)
    assert.equal(lean(`UK or Canada for MBA, which is better? My budget is ${spell}`), as, spell);
  for (const q of ["My budget is 30000 USD", "My budget is 40,000 CAD", "My budget is 30000 pounds", "My budget is 3 million dollars", "My budget is 50,000 euros", "My budget is $30,000"])
    assert.equal(lean(`UK or Canada for MBA, which is better? ${q}`), undefined, q);
  for (const model of [MODELS.leansUk!, MODELS.leansCanada!]) {
    const a = await guest("UK or Canada for an MBA, which is better for me? My budget is 25 lakh", model), b = await guest("UK or Canada for an MBA, which is better for me? My budget is 2.5 million", model);
    const c = await guest("UK or Canada for an MBA, which is better for me? My budget is 3000000", model), d = await guest("UK or Canada for an MBA, which is better for me? My budget is 30 lakh", model);
    assert.equal(head(a.message), head(b.message)); assert.equal(head(c.message), head(d.message));
    assert.match(head(a.message), /lean|jhuk|neither|either|closer/u, a.message);
    const r = await guest("UK or Canada for an MBA, which is better for me? My budget is 30-40 lakh", model);
    assert.doesNotMatch(r.message, LEAN_HEAD, r.message);
  }
});
test("x1r B4: the table and the lean use the same budget, also when it came from an earlier turn", async () => {
  const o = await guest("UK or Canada for an MBA, which is better on my budget?", MODELS.leansCanada!, { context: [{ q: "my budget is 2.5 million", a: "Okay." }] });
  assert.match(head(o.message), /the UK is closer/u, o.message);
  assert.match(o.message, /^With ₹25 lakh/u, o.message);
  const p = await guest("UK or Canada for an MBA, which is better for me? My budget is 3000000", MODELS.leansUk!);
  assert.match(p.message, /^With ₹30 lakh the UK is closer/u, p.message);
});

import { isNextStepAsk } from "../src/student/classify.js";
test("x1r C: whole-message next-step asks in plain words; longer questions do not match", () => {
  const yes = ["अब मुझे आगे क्या करना चाहिए?", "Mera next step kya ho?", "kya karu ab?", "ab kya karun", "Tell me the next steps", "how do I start", "How should I begin?", "how do i start?", "Tell me the next steps please", "अब मुझे आगे क्या करना चाहिए"];
  for (const t of yes) for (const bare of [false, true]) assert.equal(isNextStepAsk(t, bare), true, `${t} bare=${bare}`);
  const no = ["how do I start a business", "kya karu agar fail ho gaya", "अब मुझे क्या करना चाहिए अगर नंबर कम आए", "tell me the next steps for the visa", "how should I begin my visa application", "kya karu ab agar fail ho gaya"];
  for (const t of no) for (const bare of [false, true]) assert.equal(isNextStepAsk(t, bare), false, `${t} bare=${bare}`);
});
