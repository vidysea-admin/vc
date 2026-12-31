// 31 Dec 2026 (w22 next): the third reply opens with one action. Header copied from w21-pick.
// 30 Dec 2026 (wave 21, pick): the open pick between two curated countries, the lean after a stated wish, the next step of the leaned country. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { isNextStepAsk } from "../src/student/classify.js";
import { siteSearchFor } from "../src/tools/navigate.js";
import { pickOpenAsk, pickPreference, pickTold, pickLeanIndex, pickReplyFor, FIGURES } from "../src/tools/catalog.js";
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
    siteSearchTenants: ["vidysea-dev"], guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context: context?.map((c) => ({ ...c, a: c.a.slice(0, 1000) })) /* 31 Dec (w28): cut as the widget cuts it (CONTEXT_A_MAX) */, ...(o.page === undefined ? {} : { page: o.page }) };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, invite: r.signInSuggested === true, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), ui: JSON.stringify([r.ui ?? null, (r as { hostAction?: unknown }).hostAction ?? null]) };
}

const DEC: [string, Decide][] = [["off", "off"], ["on", {}]];
const LANGS = ["en", "hi-Latn", "hi"] as const;
type L = (typeof LANGS)[number];
const ASK: Record<L, string> = { en: "Germany or Ireland for computer science?", "hi-Latn": "Computer science ke liye Germany ya Ireland?", hi: "कंप्यूटर साइंस के लिए जर्मनी या आयरलैंड?" };
const WISH: Record<L, string> = { en: "I prefer English-speaking countries", "hi-Latn": "Mere liye English mein padhai sabse zaruri hai", hi: "मेरे लिए अंग्रेज़ी में पढ़ाई सबसे ज़रूरी है" };
const COST: Record<L, string> = { en: "Lower cost matters most to me", "hi-Latn": "Mere liye kam kharch sabse zaruri hai", hi: "मेरे लिए कम खर्च सबसे ज़रूरी है" };
const NEXT: Record<L, string> = { en: "fine, what is my next step?", "hi-Latn": "ok, mera agla kadam kya hai?", hi: "मेरा अगला कदम क्या है?" };
const ACTION: Record<L, RegExp> = { en: /^Your next step: make a first list of 3 to 5 (?:[a-z' ]+ )?courses in (?:Ireland|Germany),/u, "hi-Latn": /^Aapka agla kadam: (?:Ireland|Germany) mein /u, hi: /^आपका अगला कदम: (?:आयरलैंड|जर्मनी) में / };
const asCtx = (steps: { q: string; a: string }[]) => steps;
async function three(lang: L, decide: Decide, wish: string, extra = "", site = "vidysea-dev", pre: { q: string; a: string }[] = []) {
  const calls = { n: 0 }, o = { decide, calls, site };
  const q1 = ASK[lang], r1 = await guest(q1, [], o);
  const r2 = await guest(decide === "off" ? wish : `${wish} (follow-up to: "${q1}")`, asCtx([...pre, { q: q1, a: r1.message }]), o);
  const q3 = NEXT[lang] + extra;
  const r3 = await guest(decide === "off" ? q3 : `${q3} (follow-up to: "${wish}")`, asCtx([...pre, { q: q1, a: r1.message }, { q: wish, a: r2.message }]), o);
  return { r3, calls };
}
for (const [dn, decide] of DEC) for (const lang of LANGS) {
  test(`w22 next: Ireland third reply opens with one action, ${lang}, decide ${dn}, level not said`, async () => {
    const { r3, calls } = await three(lang, decide, WISH[lang]);
    const paras = r3.message.split("\n\n");
    assert.match(paras[0]!, ACTION[lang], r3.message);
    assert.ok(paras.length === 3, "action, after-that, one question: " + r3.message);
    assert.equal((r3.message.match(/\?/gu) ?? []).length, 1, r3.message);
    assert.match(r3.message, /(?:bachelor's or a master's\?|plan kar rahe hain ya master.s\?|बैचलर्स की सोच रहे हैं या मास्टर्स की\?)$/u);
    assert.doesNotMatch(r3.message, /master's (?:course|computer)|मास्टर्स (?:कंप्यूटर|के)|₹|months|महीने|mahine/u, "no level assumed, no money or stay facts: " + r3.message);
    assert.match(r3.message, lang === "hi" ? /कंप्यूटर साइंस/u : /computer science/u, "the subject comes from the question");
    assert.ok(r3.chips.length <= 3 && r3.chips.length >= 2, JSON.stringify(r3.chips));
    assert.match(r3.chips[0]!.ask, { en: /^Show me computer science courses in Ireland$/u, "hi-Latn": /^Ireland mein computer science ke courses dikhaiye$/u, hi: /^आयरलैंड में कंप्यूटर साइंस के कोर्स दिखाइए$/u }[lang], JSON.stringify(r3.chips));
    assert.ok(siteSearchFor(r3.chips[0]!.ask, "ireland"), "the first chip builds the site search card");
    if (lang === "hi") assert.doesNotMatch(r3.message.replace(/IELTS/gu, ""), /[A-Za-z]/u, "no Latin words in Hindi: " + r3.message);
    assert.equal(r3.state, "ok");
    assert.equal(calls.n, 0, "no model call");
  });
}
test("w22 next: the level said puts it in the action and another question closes it; a bachelor's now answers too", async () => {
  for (const lvl of ["master", "bachelor"] as const) {
    const { r3 } = await three("en", "off", WISH.en, "", "vidysea-dev", [{ q: `I am planning a ${lvl}'s`, a: "Noted." }]);
    assert.match(r3.message.split("\n\n")[0]!, new RegExp(`3 to 5 ${lvl}'s computer science courses in Ireland`, "u"), r3.message);
    assert.doesNotMatch(r3.message, /bachelor's or a master's\?/u);
    assert.match(r3.message, /costs or scholarships next\?$/u, r3.message);
    assert.match(r3.chips[0]!.ask, new RegExp(`^Show me ${lvl}'s computer science courses in Ireland$`, "u"));
  }
  const { r3 } = await three("hi", "off", WISH.hi, "", "vidysea-dev", [{ q: "मेरी योजना मास्टर्स की है", a: "ठीक है।" }]);
  assert.match(r3.message.split("\n\n")[0]!, /मास्टर्स कंप्यूटर साइंस के 3 से 5 कोर्स/u, r3.message);
});
for (const lang of LANGS) test(`w22 next: Germany third reply (${lang}) opens with one action and keeps its steps`, async () => {
  const { r3, calls } = await three(lang, "off", COST[lang]);
  assert.match(r3.message.split("\n\n")[0]!, ACTION[lang], r3.message);
  assert.match(r3.message, /uni-assist/u);
  assert.ok(r3.sources.length > 1);
  assert.equal(calls.n, 0);
});
test("w22 next: a PathLynks guest gets the same, and an MBA pair or an unlisted pair keep the old path", async () => {
  const { r3 } = await three("en", "off", WISH.en, "", "pathlynks-preprod");
  assert.ok(r3.message.length > 0);
  const r = await guest("Canada or Australia for an MBA?", [], {});
  assert.doesNotMatch(r.message, /Your next step/u);
  const u = await guest("Germany or Japan for computer science?", [], {});
  assert.doesNotMatch(u.message, /Your next step/u);
});
test("w22 next: the pick reply never carries the Ireland money or stay facts", () => {
  const r = pickReplyFor(NEXT.en, "en", { ids: ["de_blocked_account", "ie_living_funds"], pref: "english", field: "computer science" }, true)!;
  assert.doesNotMatch(r.message, /\d{2,}|lakh|year/u);
  assert.equal(r.guide, undefined);
});

// ---- 31 Dec, review repairs ----
test("w22 next review: a PathLynks guest gets no search button (that search is on the other site), a Vidysea guest does", async () => {
  for (const lang of LANGS) {
    const pl = (await three(lang, "off", WISH[lang], "", "pathlynks-preprod")).r3, vd = (await three(lang, "off", WISH[lang])).r3;
    assert.ok(!pl.chips.some((c) => /courses dekhein|See these courses|ये कोर्स देखें/u.test(c.label)), `${lang} ${JSON.stringify(pl.chips)}`);
    assert.ok(vd.chips.some((c) => /courses dekhein|See these courses|ये कोर्स देखें/u.test(c.label)), `${lang} ${JSON.stringify(vd.chips)}`);
    assert.ok(pl.chips.length >= 1, "the other buttons stay");
  }
});
test("w22 next review: CS, IT, AI and Hindi data science give their subject and a working button", async () => {
  for (const [q, field, ask] of [["Germany or Ireland for CS?", /computer science/u, /computer science/iu], ["Germany or Ireland for IT?", /information technology/u, /information technology/iu], ["Germany or Ireland for AI?", /artificial intelligence/u, /artificial intelligence/iu]] as const) {
    const r1 = await guest(q), r2 = await guest(WISH.en, [{ q, a: r1.message }]);
    const r3 = await guest(NEXT.en, [{ q, a: r1.message }, { q: WISH.en, a: r2.message }]);
    assert.match(r3.message, field, `${q}\n${r3.message}`);
    assert.match(r3.chips[0]!.ask, ask, JSON.stringify(r3.chips));
    assert.ok(siteSearchFor(r3.chips[0]!.ask, "ireland"), q);
  }
  const q = "डेटा साइंस के लिए जर्मनी या आयरलैंड?", r1 = await guest(q), r2 = await guest(WISH.hi, [{ q, a: r1.message }]);
  const r3 = await guest(NEXT.hi, [{ q, a: r1.message }, { q: WISH.hi, a: r2.message }]);
  assert.match(r3.message, /डेटा साइंस/u, r3.message);
  assert.ok(siteSearchFor(r3.chips[0]!.ask, "ireland")?.url.includes("Data%20science"), JSON.stringify(r3.chips));
});
test("w22 next review: the button asks in the chat's language and its own turn builds the same search", async () => {
  for (const lang of LANGS) {
    const chip = (await three(lang, "off", WISH[lang])).r3.chips[0]!;
    assert.equal(/[\u0900-\u097F]/u.test(chip.ask), lang === "hi", chip.ask);
    const o = await guest(chip.ask, []);
    assert.match(o.ui, /search\?q=Computer%20science%20programmes%20in%20Ireland/iu, `${lang}: ${chip.ask}\n${o.message}\n${o.ui.slice(0, 300)}`);
    if (lang === "hi") assert.match(o.message, /[\u0900-\u097F]/u, o.message);
  }
});
