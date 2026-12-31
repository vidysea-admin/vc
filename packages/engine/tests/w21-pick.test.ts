// 30 Dec 2026 (wave 21, pick): the open pick between two curated countries, the lean after a stated wish, the next step of the leaned country. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { isNextStepAsk } from "../src/student/classify.js";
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
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context, ...(o.page === undefined ? {} : { page: o.page }) };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, invite: r.signInSuggested === true, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}

const DEC: [string, Decide][] = [["off", "off"], ["on", {}]];
const LANGS = ["en", "hi-Latn", "hi"] as const;
type L = (typeof LANGS)[number];
// Each pair: the ask in three languages, the three stated wishes (chips' texts), and the country each wish leans to.
const PAIRS = [
  { key: "de-ie", ids: ["de_blocked_account", "ie_living_funds"], ask: { en: "Germany or Ireland for computer science?", "hi-Latn": "Computer science ke liye Germany ya Ireland?", hi: "कंप्यूटर साइंस के लिए जर्मनी या आयरलैंड?" }, names: { en: ["Germany", "Ireland"], "hi-Latn": ["Germany", "Ireland"], hi: ["जर्मनी", "आयरलैंड"] }, leans: { english: 1, cost: 0, work: undefined } },
  { key: "de-uk", ids: ["de_blocked_account", "uk_living_funds"], ask: { en: "Germany or UK for engineering?", "hi-Latn": "Engineering ke liye Germany ya UK?", hi: "इंजीनियरिंग के लिए जर्मनी या यूके?" }, names: { en: ["Germany", "UK"], "hi-Latn": ["Germany", "UK"], hi: ["जर्मनी", "यूके"] }, leans: { english: 1, cost: 0, work: undefined } },
  { key: "ca-au", ids: ["ca_living_funds", "au_living_funds"], ask: { en: "Canada or Australia for business?", "hi-Latn": "Business ke liye Canada ya Australia?", hi: "बिज़नेस के लिए कनाडा या ऑस्ट्रेलिया?" }, names: { en: ["Canada", "Australia"], "hi-Latn": ["Canada", "Australia"], hi: ["कनाडा", "ऑस्ट्रेलिया"] }, leans: { english: undefined, cost: 0, work: 0 } },
] as const;
const WISH: Record<L, Record<"english" | "cost" | "work", string>> = {
  en: { english: "I prefer English-speaking countries", cost: "Lower cost matters most to me", work: "Work after the degree matters most to me" },
  "hi-Latn": { english: "Mere liye English mein padhai sabse zaruri hai", cost: "Mere liye kam kharch sabse zaruri hai", work: "Mere liye degree ke baad kaam sabse zaruri hai" },
  hi: { english: "मेरे लिए अंग्रेज़ी में पढ़ाई सबसे ज़रूरी है", cost: "मेरे लिए कम खर्च सबसे ज़रूरी है", work: "मेरे लिए डिग्री के बाद काम सबसे ज़रूरी है" },
};
const NEXT: Record<L, string> = { en: "fine, what is my next step?", "hi-Latn": "ok, mera agla kadam kya hai?", hi: "मेरा अगला कदम क्या है?" };
const OFFICIAL = /^https:\/\/(?:[a-z0-9-]+\.)*(?:gov\.uk|canada\.ca|gov\.au|govt\.nz|immigration\.govt\.nz|studyaustralia\.gov\.au|daad\.de|educationinireland\.com|irishimmigration\.ie|ie|de|europa\.eu|aps-india\.de|uni-assist\.de|britishcouncil\.org|educanada\.ca|diplo\.de|make-it-in-germany\.com|auswaertiges-amt\.de|ec\.europa\.eu|gc\.ca|nz|studyinnl\.org|ind\.nl)(?:\/|$)/u;
const sourcesOfficial = (urls: string[], why: string): void => { assert.ok(urls.length > 0, why); for (const u of urls) assert.match(u, OFFICIAL, `${why}: ${u}`); };
const asCtx = (steps: { q: string; a: string }[]) => steps.map((x) => ({ q: x.q, a: x.a }));

// ---------------------------------------------------------------- A. the closed grammar
test("w21 pick A: the open ask is read in three languages; a degree, a budget, a third place, an unknown place or another matter is not", () => {
  for (const p of PAIRS) for (const l of LANGS) assert.deepEqual(pickOpenAsk(p.ask[l])?.map((f) => f.id), [...p.ids], `${p.key} ${l}`);
  for (const q of ["Which is better for computer science: Germany or Ireland?", "For computer science, Germany or Ireland?", "Should I study Germany or Ireland for computer science", "Ireland vs Germany for CS?", "Germany or Ireland for computer science please"])
    assert.ok(pickOpenAsk(q), q);
  assert.deepEqual(pickOpenAsk("Ireland vs Germany for CS?")?.map((f) => f.id), ["ie_living_funds", "de_blocked_account"]);
  for (const q of ["Germany or Ireland for a holiday?", "Germany or Ireland for a master's in computer science?", "Germany or Ireland for computer science with a budget of 20 lakh?", "Germany or Ireland or Canada for computer science?",
    "Germany or France for computer science?", "Germany or computer science?", "Germany or Germany for computer science?", "Germany or Ireland for computer science and law?", "Germany or Ireland for an MBA?", "Germany or Ireland for a PhD?", "Compare Germany and Ireland for computer science", "Which has better weather, Germany or Ireland, for computer science?",
    "Germany or Ireland for computer science, my budget is 20 lakh", "Germany or Ireland?", "Germany", "Germany or Ireland for computer science visa fees?"])
    assert.equal(pickOpenAsk(q), undefined, q);
});
test("w21 pick A: a stated wish is read only when the whole message says it", () => {
  for (const l of LANGS) for (const k of ["english", "cost", "work"] as const) assert.equal(pickPreference(WISH[l][k]), k, `${l} ${k}`);
  for (const [q, k] of [["I prefer English-speaking countries", "english"], ["I would prefer an English-speaking country", "english"], ["Lower cost", "cost"], ["lower cost matters most", "cost"], ["I prefer a lower cost", "cost"], ["Work after the degree", "work"], ["Courses taught in English", "english"],
    ["Studying in English matters most to me", "english"], ["mujhe english bolne wale desh chahiye", "english"], ["मुझे अंग्रेज़ी बोलने वाले देश पसंद हैं", "english"], ["कम खर्च चाहिए", "cost"], ["डिग्री के बाद काम", "work"]] as const)
    assert.equal(pickPreference(q), k, q);
  for (const q of ["I prefer English-speaking countries but my budget is 20 lakh", "I prefer English-speaking countries, show me universities", "Is lower cost possible in Canada?", "what is the cost in Ireland?", "Work after the degree in Canada?", "I hate English-speaking countries", "English", "cost",
    "Lower cost matters most to me and I am worried about my future", "mujhe english bolne wale desh chahiye lekin 20 lakh budget hai"])
    assert.equal(pickPreference(q), undefined, q);
});
test("w21 pick A: the pair and the wish come from earlier QUESTIONS; an answer is never read", () => {
  assert.deepEqual(pickTold(["Germany or Ireland for computer science?"]), { ids: ["de_blocked_account", "ie_living_funds"], field: "computer science" }); // 31 Dec (w22 next): the subject of the question is kept for the next-step action
  assert.deepEqual(pickTold(["Germany or Ireland for computer science?", "I prefer English-speaking countries"]), { ids: ["de_blocked_account", "ie_living_funds"], pref: "english", field: "computer science" });
  assert.equal(pickTold(["Germany or Ireland for computer science?", "tell me a joke"]), undefined);
  assert.equal(pickTold(["I prefer English-speaking countries"]), undefined);
  assert.equal(pickTold([]), undefined);
});
test("w21 pick A: the lean follows checked facts only", () => {
  const f = (id: string) => FIGURES.find((x) => x.id === id)!;
  const deIe = [f("de_blocked_account"), f("ie_living_funds")], caAu = [f("ca_living_funds"), f("au_living_funds")], ukCa = [f("uk_living_funds"), f("ca_living_funds")];
  assert.equal(pickLeanIndex(deIe, "english"), 1); assert.equal(pickLeanIndex(deIe, "cost"), 0); assert.equal(pickLeanIndex(deIe, "work"), undefined);
  assert.equal(pickLeanIndex(caAu, "english"), undefined); assert.equal(pickLeanIndex(caAu, "work"), undefined, "equal for a master's, so no country leads"); assert.equal(pickLeanIndex(ukCa, "work"), 1);
  assert.equal(pickLeanIndex(ukCa, "cost"), 0);
});

// ---------------------------------------------------------------- B. the cards
test("w21 pick B: the first card has one lead, the table, one question and three chips; the lean keeps the choice with the student", () => {
  const f = (id: string) => FIGURES.find((x) => x.id === id)!;
  for (const p of PAIRS) for (const l of LANGS) {
    const c = pickReplyFor(p.ask[l], l, undefined, false)!;
    assert.ok(c, `${p.key} ${l}`);
    const parts = c.message.split("\n\n");
    assert.equal(parts.length, 3, c.message);
    assert.match(parts[1]!, /^(?:First-year living money|Pehle saal|पहले साल)/u);
    assert.equal((c.message.match(/\?/gu) ?? []).length, 1, c.message);
    assert.equal(c.chips.length, p.key === "ca-au" ? 2 : 3);
    for (const bad of [/better than|best choice|you should (?:choose|go)|cheaper|sasta|सस्ता/iu]) assert.doesNotMatch(parts[0]!, bad);
    sourcesOfficial(c.sources.map((x) => x.url ?? ""), `${p.key} ${l}`);
    for (const k of ["english", "cost", "work"] as const) {
      const lean = pickReplyFor(WISH[l][k], l, { ids: [...p.ids] as [string, string] }, false);
      const want = p.leans[k];
      assert.ok(lean, `${p.key} ${l} ${k}`);
      if (want === undefined) { assert.doesNotMatch(lean.message, /fits that better|zyada fit baithta|ज़्यादा ठीक बैठता/u, lean.message); assert.match(lean.message, /(?:The decision is yours\.|Faisla aapka hai\.|फैसला आपका है।)$/u, lean.message); continue; }
      assert.ok(lean.message.includes(p.names[l][want]!), lean.message);
      assert.ok(lean.message.includes(p.names[l][1 - want]!), "the other stays named: " + lean.message);
      assert.ok(lean.chips.length >= 1 && lean.chips.length <= 3);
      assert.ok(lean.chips[0]!.ask.length > 0);
      sourcesOfficial(lean.sources.map((x) => x.url ?? ""), `${p.key} ${l} ${k} lean`);
    }
  }
  void f;
});
test("w21 pick B: 'cheaper' is never said, and the lean for cost between two fee-charging countries rests on the figures it shows", () => {
  const m = pickReplyFor(WISH.en.cost, "en", { ids: ["uk_living_funds", "ca_living_funds"] }, false)!.message;
  assert.match(m, /^UK fits that better, because its first-year living money is lower \(see the figures/u);
  assert.doesNotMatch(m, /cheaper/u);
});
test("w21 pick B: the next step goes to the guide of the leaned country, the level question last", () => {
  const ie = pickReplyFor(NEXT.en, "en", { ids: ["de_blocked_account", "ie_living_funds"], pref: "english" }, true)!;
  // 31 Dec (w22 next, changed on purpose): the third reply opens with one action and no longer carries the guide's money and stay facts; the level question stays last.
  assert.equal(ie.guide, undefined);
  assert.match(ie.message, /^Your next step: /u);
  assert.match(ie.message, /Are you planning a bachelor's or a master's\?$/u);
  assert.equal((ie.message.match(/\?/gu) ?? []).length, 1);
  assert.equal(pickReplyFor(NEXT.en, "en", { ids: ["de_blocked_account", "ie_living_funds"], pref: "english" }, false), undefined);
  const de = pickReplyFor(NEXT.en, "en", { ids: ["de_blocked_account", "ie_living_funds"], pref: "cost" }, true);
  assert.ok(de, "Germany leaned: its application steps");
  assert.equal(pickReplyFor(NEXT.en, "en", { ids: ["de_blocked_account", "ie_living_funds"], pref: "work" }, true), undefined);
});

// ---------------------------------------------------------------- C. the whole turns
for (const [dn, decide] of DEC) for (const lang of LANGS) {
  test(`w21 pick C: Germany/Ireland, three steps, ${lang}, decide ${dn}, no model call, judge silent or not`, async () => {
    for (const judgeDown of [false, true]) {
      const calls = { n: 0 }, p = PAIRS[0]!;
      const o = (): Opt => ({ decide, calls, ...(judgeDown ? { judgeFailsFor: "" } : {}) });
      const q1 = p.ask[lang];
      const r1 = await guest(q1, [], o());
      assert.match(r1.message, /(?:First-year living money|Pehle saal|पहले साल)/u, r1.message);
      assert.equal(r1.chips.length >= 3, true, JSON.stringify(r1.chips));
      sourcesOfficial(r1.sources, "step 1");
      const q2 = WISH[lang].english;
      const r2 = await guest(decide === "off" ? q2 : `${q2} (follow-up to: "${q1}")`, asCtx([{ q: q1, a: r1.message }]), o());
      assert.ok(r2.message.includes(p.names[lang][1]!), r2.message);
      assert.doesNotMatch(r2.message, /^$/u);
      sourcesOfficial(r2.sources, "step 2");
      const q3 = NEXT[lang];
      const r3 = await guest(decide === "off" ? q3 : `${q3} (follow-up to: "${q2}")`, asCtx([{ q: q1, a: r1.message }, { q: q2, a: r2.message }]), o());
      assert.match(r3.message, /Ireland|आयरलैंड/u, r3.message);
      assert.match(r3.message, /(?:bachelor's or a master's\?|plan kar rahe hain ya master.s\?|बैचलर्स की सोच रहे हैं या मास्टर्स की\?)$/u, "the level question is last: " + r3.message);
      // 31 Dec (w22 next, changed on purpose): the action comes first; the guide's lengths and money left this reply, so it has no source of its own.
      assert.match(r3.message, /^(?:Your next step|Aapka agla kadam|आपका अगला कदम): /u, "the action comes first: " + r3.message);
      assert.doesNotMatch(r3.message, /1 (?:to|se|से) 2/u);
      assert.equal(calls.n, 0, "no model or web call in three steps");
    }
  });
}
test("w21 pick C: other pairs on a phone-sized turn run without the model", async () => {
  for (const p of PAIRS.slice(1)) for (const lang of LANGS) {
    const calls = { n: 0 }, q1 = p.ask[lang];
    const r1 = await guest(q1, [], { calls });
    assert.match(r1.message, /(?:First-year living money|Pehle saal|पहले साल)/u, `${p.key} ${lang}: ${r1.message}`);
    const k = p.leans.cost !== undefined ? "cost" : "work";
    const r2 = await guest(WISH[lang][k], asCtx([{ q: q1, a: r1.message }]), { calls });
    assert.ok(r2.message.includes(p.names[lang][p.leans[k]!]!), `${p.key} ${lang}: ${r2.message}`);
    assert.equal(calls.n, 0, `${p.key} ${lang} model calls`);
  }
});
test("w21 pick C: close misses keep the present path", async () => {
  const r = await guest("Germany or Ireland for a master's in computer science?", [], {});
  assert.doesNotMatch(r.message, /The choice is yours/u);
  const r2 = await guest("I prefer English-speaking countries", [], {});
  assert.doesNotMatch(r2.message, /fits that better/u);
});

// ---------------------------------------------------------------- D. review repairs (30 Dec)
const PLACES: Record<L, Record<string, string>> = {
  en: { de_blocked_account: "Germany", ie_living_funds: "Ireland", uk_living_funds: "UK", ca_living_funds: "Canada", au_living_funds: "Australia", nz_living_funds: "New Zealand" },
  "hi-Latn": { de_blocked_account: "Germany", ie_living_funds: "Ireland", uk_living_funds: "UK", ca_living_funds: "Canada", au_living_funds: "Australia", nz_living_funds: "New Zealand" },
  hi: { de_blocked_account: "जर्मनी", ie_living_funds: "आयरलैंड", uk_living_funds: "यूके", ca_living_funds: "कनाडा", au_living_funds: "ऑस्ट्रेलिया", nz_living_funds: "न्यूज़ीलैंड" },
};
const SUBJ: Record<L, (a: string, b: string) => string> = { en: (a, b) => `${a} or ${b} for engineering?`, "hi-Latn": (a, b) => `Engineering ke liye ${a} ya ${b}?`, hi: (a, b) => `इंजीनियरिंग के लिए ${a} या ${b}?` };
test("w21 pick D: every chip the card or a lean offers is answered, for every pair, language and wish", () => {
  const ids = Object.keys(PLACES.en);
  let walked = 0;
  for (let i = 0; i < ids.length; i++) for (let j = 0; j < ids.length; j++) {
    if (i === j) continue;
    for (const l of LANGS) {
      const pair: [string, string] = [ids[i]!, ids[j]!], ask = SUBJ[l](PLACES[l][ids[i]!]!, PLACES[l][ids[j]!]!);
      const card = pickReplyFor(ask, l, undefined, false);
      assert.ok(card, `card ${ask}`);
      assert.ok(card.chips.length >= 2 && card.chips.length <= 3, ask);
      assert.equal((card.message.match(/\?/gu) ?? []).length, 1, card.message);
      for (const c of card.chips) {
        const pref = pickPreference(c.ask)!;
        assert.ok(pref, `chip ${c.ask}`);
        const lean = pickReplyFor(c.ask, l, { ids: pair }, false);
        assert.ok(lean, `lean ${ask} / ${c.ask}`);
        for (const c2 of lean.chips) {
          walked++;
          const p2 = pickPreference(c2.ask);
          if (p2 !== undefined) assert.ok(pickReplyFor(c2.ask, l, { ids: pair, pref }, false), `re-lean ${ask} / ${c.ask} / ${c2.ask}`);
          else { assert.ok(isNextStepAsk(c2.ask, true), c2.ask); assert.ok(pickReplyFor(c2.ask, l, { ids: pair, pref }, true), `next ${ask} / ${c.ask}`); }
        }
      }
      // typed anyway: the English wish between two English-speaking countries is answered, and says it does not separate them
      const eng = pickReplyFor(WISH[l].english, l, { ids: pair }, false);
      assert.ok(eng, `english ${ask}`);
      const enChip = card.chips.some((c) => pickPreference(c.ask) === "english");
      assert.equal(enChip, !(ids[i] !== "de_blocked_account" && ids[j] !== "de_blocked_account"), `english chip only where one is not English-speaking: ${ask}`);
    }
  }
  assert.ok(walked > 250, String(walked));
});
test("w21 pick D: work after the degree is told by level, or as the same, with no invented lean", () => {
  const deIe = pickReplyFor(WISH.en.work, "en", { ids: ["de_blocked_account", "ie_living_funds"] }, false)!.message;
  assert.match(deIe, /For a bachelor's, Germany's up to 18 months is longer than Ireland's 12\. For a master's, Ireland's up to 24 months is longer than Germany's 18\. The decision is yours\.$/u);
  const same = pickReplyFor(WISH.en.work, "en", { ids: ["de_blocked_account", "uk_living_funds"] }, false)!.message;
  assert.match(same, /they are the same: both allow up to 18 months\./u);
  assert.doesNotMatch(same, /fits that better/u);
  const both = pickReplyFor(WISH.en.english, "en", { ids: ["ca_living_funds", "au_living_funds"] }, false)!.message;
  assert.match(both, /^Both are English-speaking countries, so this does not separate them\. What does: /u);
});
test("w21 pick D: a changed wish leans again; the next step is offered only where a guide stands", () => {
  const ie = { ids: ["de_blocked_account", "ie_living_funds"] as [string, string] };
  const eng = pickReplyFor(WISH.en.english, "en", ie, false)!;
  assert.match(eng.message, /^Ireland fits that better/u);
  assert.ok(eng.chips.some((c) => isNextStepAsk(c.ask, true)));
  const cost = pickReplyFor(WISH.en.cost, "en", { ...ie, pref: "english" }, false)!;
  assert.match(cost.message, /^Germany fits that better/u);
  assert.match(cost.message, /Ireland's first-year living money is lower \(see the figures/u);
  assert.equal(pickTold(["Germany or Ireland for computer science?", WISH.en.english, WISH.en.cost])?.pref, "cost");
  const uk = pickReplyFor(WISH.en.cost, "en", { ids: ["uk_living_funds", "ca_living_funds"] }, false)!;
  assert.ok(!uk.chips.some((c) => isNextStepAsk(c.ask, true)), "UK has no guide, so no next-step chip");
  assert.equal(pickReplyFor(NEXT.en, "en", { ids: ["uk_living_funds", "ca_living_funds"], pref: "cost" }, true), undefined);
});
test("w21 pick D: English is told only as the sources allow", () => {
  const card = (a: string, b: string) => pickReplyFor(`${a} or ${b} for engineering?`, "en", undefined, false)!.message;
  assert.match(card("Germany", "Ireland"), /English is the everyday language in Ireland/u);
  assert.doesNotMatch(card("Germany", "UK"), /everyday language/u);
  assert.match(card("Germany", "UK"), /UK is an English-speaking country/u);
  assert.match(card("Germany", "Canada"), /Canada is English-speaking outside mainly French-speaking Quebec/u);
  for (const x of ["UK", "Australia", "New Zealand", "Canada"]) assert.doesNotMatch(pickReplyFor(WISH.en.english, "en", { ids: ["de_blocked_account", { UK: "uk_living_funds", Australia: "au_living_funds", "New Zealand": "nz_living_funds", Canada: "ca_living_funds" }[x]!] }, false)!.message, /everyday language/u, x);
});
test("w21 pick D: a new pair after an earlier pair gets its own card; a long text gets none; alike living money is no lean", () => {
  assert.match(pickReplyFor("Canada or Australia for business?", "en", { ids: ["de_blocked_account", "ie_living_funds"] }, false)!.message, /Canada/u);
  assert.equal(pickOpenAsk("Germany or Ireland for computer science?" + " ".repeat(5) + "x".repeat(300)), undefined);
  assert.equal(pickOpenAsk(("Germany or Ireland for computer science? " + "a ".repeat(200)).trim()), undefined);
  assert.equal(pickPreference("I prefer English-speaking countries" + " very".repeat(80)), undefined);
  // New Zealand 20,000 NZD and Canada: within 10%? no; UK and Australia are not alike either; check the rule on a constructed pair
  const f = (id: string) => FIGURES.find((x) => x.id === id)!;
  for (const [a, b] of [["uk_living_funds", "ca_living_funds"], ["au_living_funds", "nz_living_funds"], ["ca_living_funds", "nz_living_funds"], ["ie_living_funds", "nz_living_funds"]] as const) {
    const i = pickLeanIndex([f(a), f(b)], "cost"), m = pickReplyFor(WISH.en.cost, "en", { ids: [a, b] }, false)!.message;
    assert.equal(i === undefined, /about the same/u.test(m), `${a} ${b}: ${m}`);
  }
});

test("w21 pick review 2: 'longer' is said without a level only when it is true for a bachelor's and a master's; Canada and Australia are told by level", () => {
  const ask = (a: string, b: string, l: "en" | "hi-Latn" | "hi") => pickReplyFor("Work after the degree matters most to me", l, pickTold([`${a} or ${b} for computer science?`]), false, undefined)?.message ?? "";
  for (const [a, b] of [["Canada", "Australia"], ["New Zealand", "Australia"], ["Australia", "Canada"]] as const) {
    const m = ask(a, b, "en"), other = a === "Australia" ? b : a;
    assert.ok(m.includes(`For a bachelor's, ${other}'s up to 36 months is longer than Australia's 24. For a master's, both allow up to 36 months. The decision is yours.`), m);
    assert.doesNotMatch(m, /fits that better/u);
    assert.doesNotMatch(pickReplyFor(`${a} or ${b} for computer science?`, "en", undefined, false, undefined)?.message ?? "", /stay on longer/u);
    for (const l of ["hi-Latn", "hi"] as const) { assert.match(ask(a, b, l), /36/u); assert.doesNotMatch(ask(a, b, l), /fit baithta|ठीक बैठता/u); }
  }
  assert.match(ask("UK", "Australia", "en"), /^Australia fits that better/u, "longer at both levels stays a lean");
});
