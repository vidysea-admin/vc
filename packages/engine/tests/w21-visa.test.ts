// 30 Dec 2026 (w21 visa, T-16): the checked card for "how much money must I show for the <country> student visa". Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { FIGURES, visaFundsReply, visaFundsCard } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeSiteHelpFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; calls?: { n: number }; site?: string; signed?: boolean; page?: unknown; web?: { text: string; sources: { url: string; title: string }[] } };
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
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("web down"); return o.web ?? { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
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
