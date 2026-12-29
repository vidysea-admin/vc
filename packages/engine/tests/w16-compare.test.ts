// 30 Dec (w16, X1): the lean of a budget-only pick is the code's, the Netherlands cost card reads plainly, the next step opens our own search. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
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
    assert.match(h, /mera jhukaav UK ki taraf hai/u, `${name}: ${o.message}`);
    assert.doesNotMatch(h, /Canada ki taraf/u, name);
    assert.match(o.message, /Canada ke paksh mein: post-graduation work permit 3 saal tak/u, `${name}: ${o.message}`);
    assert.match(o.message, /kam fees wale courses fit hote hain/u, "the table is still there");
    assert.equal(o.state, "ok", name);
    seen.add(h);
  }
  const failed = await guest(ASK, "x", { modelFails: true });
  assert.match(head(failed.message), /mera jhukaav UK ki taraf hai/u, failed.message);
  seen.add(head(failed.message));
  assert.equal(seen.size, 1, [...seen].join("\n---\n"));
});
test("w16 A: both orders, 'vs', English, Hindi script", async () => {
  const cases: [string, RegExp][] = [
    ["Canada ya UK, MBA ke liye kaunsa better hai? mera budget 30 lakh hai", /mera jhukaav UK ki taraf hai/u],
    ["UK vs Canada for an MBA, which is better for me? My budget is 30 lakh", /I lean towards UK:/u],
    ["MBA के लिए यूके या कनाडा, कौन सा बेहतर है? मेरा बजट 30 लाख है", /झुकाव यूके की ओर है/u],
  ];
  for (const [q, re] of cases) for (const model of [MODELS.leansUk!, MODELS.leansCanada!]) {
    const o = await guest(q, model);
    assert.match(head(o.message), re, `${q}: ${o.message}`);
    assert.doesNotMatch(head(o.message), /Canada ki taraf|towards Canada|कनाडा की ओर/u, q);
  }
});
test("w16 A: a budget given in the turn before counts; other wishes leave the model's pick alone", async () => {
  const early = await guest("UK ya Canada, MBA ke liye kaunsa better hai mere liye?", MODELS.leansCanada!, { context: [{ q: "mera budget 30 lakh hai", a: "Theek hai." }] });
  assert.match(head(early.message), /mera jhukaav UK ki taraf hai/u, early.message);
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
        if (lang === "en") kinds.add(x.lean === undefined ? (/about the same/u.test(x.message) ? "same" : "nofee") : "lean");
      }
    }
  }
  assert.deepEqual([...kinds].sort(), ["lean", "nofee", "same"]);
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
