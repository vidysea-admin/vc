// 30 Dec 2026 (wave 17, cost): a bare cost follow-up gets the checked card whatever the decide call says; rupee follow-ups; the USA master's card. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { studyBudgetOf, bareCostAsk, rupeeFollowUp, BUDGET_RUPEE_PARTS, STUDY_BUDGETS } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean };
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
    grounding: new MockGroundedAnswerer(async () => { if (o.modelFails) throw new Error("web down"); return { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never);
  return { message: r.message ?? "", state: r.state, sources: r.sources.map((x) => x.url ?? "") };
}
const A = "The Netherlands has many English-taught programmes.";
const NL = { q: "Tell me about studying in the Netherlands", a: A }, DE = { q: "Tell me about studying in Germany", a: A }, IE = { q: "Tell me about a master's in Ireland", a: A };
const ENGLISH = { q: "is English enough?", a: A };
const DECIDES: [string, Decide][] = [["off", "off"], ["fails", "fails"], ["answer none", {}], ["answer last_answer", { refersTo: "last_answer" }], ["answer earlier_turn", { refersTo: "earlier_turn" }],
  ["asks a question", { move: "ask", refersTo: "none", question: "Which course do you want?", options: ["Engineering", "Business"] }],
  ["suggests", { move: "suggest", refersTo: "last_answer", options: ["Compare costs"] }], ["cross", { move: "cross", refersTo: "earlier_turn" }], ["next_step", { move: "next_step", refersTo: "last_answer" }]];

for (const [name, decide] of DECIDES) test(`w17 cost 1: decide ${name}: a bare cost follow-up gets the card`, async () => {
  for (const [ctx, text, amount] of [[[NL], "how much does it cost?", "€24,000–€48,000"], [[NL, ENGLISH], "how much does it cost?", "€24,000–€48,000"], [[DE], "How much will it cost?", "€12,000–€12,800"], [[IE], "What is the cost?", "€35,000–€67,000"]] as const) {
    const o = await guest(text, [...ctx], { decide });
    assert.ok(o.message.includes(amount), `${name} ${text}: ${o.message}`);
    assert.ok(o.sources.length >= 2);
  }
});
test("w17 cost 1: the earlier turn's judge is silent, the model and web fail: the same card", async () => {
  for (const decide of ["off", "fails", { move: "ask", question: "Which course?" }] as Decide[]) {
    const o = await guest("how much does it cost?", [NL], { decide, judgeFailsFor: NL.q, modelFails: true });
    assert.ok(o.message.includes("€24,000–€48,000"), `${JSON.stringify(decide)}: ${o.message}`);
  }
});
test("w17 cost 1: Hindi and Hinglish cost follow-ups get the card in their language", async () => {
  const hinglish = await guest("kitna kharcha hoga?", [NL], { decide: { move: "ask", question: "Kaunsa course?" } });
  assert.match(hinglish.message, /€24,000–€48,000/u); assert.match(hinglish.message, /Netherlands me/u);
  const hindi = await guest("कुल खर्च कितना होगा?", [NL], { decide: { move: "suggest", refersTo: "last_answer" } });
  assert.match(hindi.message, /€24,000–€48,000/u); assert.match(hindi.message, /नीदरलैंड/u);
});
test("w17 cost 1: never a card for a crisis, for distress, for another place after the country, or without a country talk", async () => {
  assert.doesNotMatch((await guest("how much does it cost?", [NL], { screen: "critical" })).message, /€24,000/u);
  assert.doesNotMatch((await guest("how much does it cost? I feel hopeless", [NL])).message, /€24,000/u);
  assert.doesNotMatch((await guest("how much does it cost?", [{ q: "I want to end my life, studying in the Netherlands", a: A }])).message, /€24,000/u);
  assert.doesNotMatch((await guest("how much does it cost?", [NL, { q: "what about Canada?", a: A }])).message, /€24,000/u);
  assert.doesNotMatch((await guest("how much does it cost?", [{ q: "What is a good career?", a: A }])).message, /€24,000|€12,000|€35,000/u);
  assert.doesNotMatch((await guest("how much does it cost?", [{ q: "tell me about visas", a: A }, { q: "and jobs?", a: A }, ENGLISH])).message, /€24,000/u);
});
test("w17 cost 1: a closed key only: the card is chosen from the earlier question, never copied from it", () => {
  assert.equal(studyBudgetOf(NL.q, true), "nl");
  assert.equal(studyBudgetOf("is English enough?", true), undefined);
  assert.ok(bareCostAsk("how much does it cost?"));
});

// ---- 3. the same money in rupees ----
test("w17 cost 3: rupee words are recognised", () => {
  for (const t of ["and in lakh rupees?", "in INR?", "rupees me kitna?", "lakh me batao", "रुपये में कितना?", "in rupees", "Rupaye me kitna hoga?"]) assert.ok(rupeeFollowUp(t), t);
  for (const t of ["how much does it cost?", "visa documents in rupees list", "which universities are cheaper?", "and in Canada?"]) assert.ok(!rupeeFollowUp(t), t);
});
for (const [name, decide] of DECIDES) test(`w17 cost 3: decide ${name}: rupees after a card question answer in lakh from that card only`, async () => {
  for (const [ctx, text, want] of [
    [[NL, { q: "how much does it cost?", a: "x" }], "and in lakh rupees?", /₹23\.7–47\.5 lakh/u],
    [[DE, { q: "how much does it cost?", a: "x" }], "in INR?", /₹11\.9–12\.7 lakh/u],
    [[IE, { q: "how much does it cost?", a: "x" }], "rupees me kitna?", /₹34\.7–66\.3 lakh/u],
    [[NL], "lakh me batao", /₹23\.7–47\.5 lakh/u]] as const) {
    const o = await guest(text, [...ctx], { decide });
    assert.match(o.message, want, `${name} ${text}: ${o.message}`);
    assert.match(o.message, /22 Dec 2026/u);
    assert.ok(o.message.length < 800, "short, not the whole card");
    
  }
});
test("w17 cost 3: Hindi and Hinglish rupee follow-up", async () => {
  const hi = await guest("रुपये में कितना?", [NL, { q: "कितना खर्च होगा?", a: "x" }]);
  assert.match(hi.message, /₹23\.7–47\.5 लाख/u);
  const hl = await guest("rupaye me kitna hoga?", [NL]);
  assert.match(hl.message, /₹23\.7–47\.5 lakh/u); assert.match(hl.message, /rupaye|Rupaye/u);
});
test("w17 cost 3: after a country with no card the rupee ask goes the normal way", async () => {
  const o = await guest("and in lakh rupees?", [{ q: "Tell me about studying in Canada", a: A }, { q: "how much does it cost?", a: A }]);
  assert.doesNotMatch(o.message, /€|₹23\.7/u);
});

// ---- 2. the USA master's card ----
const US_Q = "I want to do MS in USA, what is the total cost for Indian students?";
test("w17 cost 2: which questions are the USA master's card", () => {
  for (const t of [US_Q, "MS in USA cost", "How much does a master's in the USA cost?", "what is the cost of MS in the U.S.?", "MS in United States total cost", "Masters in America kitna kharcha hoga?", "USA me MS ka total kharcha kitna hoga?", "अमेरिका में एमएस का कुल खर्च कितना होगा?", "ms in US cost"]) assert.equal(studyBudgetOf(t), "us-masters", t);
  for (const t of ["MBA in USA cost", "BTech in USA cost", "cost of living in USA", "visa cost for USA", "bachelor's in USA cost", "How much does it cost in USA?", "tell us how much MS costs", "what does MS cost for us", "MS cost for us in Germany", "MS in USA and Canada cost", "MS in USA cost under 30 lakh", "MS in usa visa cost"]) assert.notEqual(studyBudgetOf(t), "us-masters", t);
  assert.equal(studyBudgetOf("Tell me about an MS in the USA", true), "us-masters");
});
for (const [name, decide] of DECIDES) test(`w17 cost 2: decide ${name}: the F-09 question gets the USA card, and the rupee follow-up its rupees`, async () => {
  const o = await guest(US_Q, [], { decide });
  for (const part of ["$41,790", "$73,188", "$83,580–$146,376", "₹78.3–137.1 lakh", "these are examples, not an official average", "I-20", "assistantship", "29 Dec 2026"]) assert.ok(o.message.toLowerCase().includes(part.toLowerCase()), `${name} ${part}: ${o.message}`);
  assert.doesNotMatch(o.message, /don.t have a sourced answer/iu);
  assert.deepEqual(o.sources.filter((u) => /usf\.edu|iastate\.edu|colostate\.edu|osu\.edu|studyinthestates/u.test(u)).length, 5);
  const r = await guest("and in lakh rupees?", [{ q: US_Q, a: o.message.slice(0, 200) }], { decide });
  assert.match(r.message, /₹39\.1–68\.5 lakh/u); assert.match(r.message, /₹78\.3–137\.1 lakh/u); assert.match(r.message, /93\.64/u); assert.match(r.message, /29 Dec 2026/u);
  assert.doesNotMatch(r.message, /visa|document/iu);
});
test("w17 cost 2: Hinglish and Hindi USA asks; the model and the web failing changes nothing", async () => {
  const hl = await guest("USA me MS ka total kharcha kitna hoga?", [], { modelFails: true });
  assert.match(hl.message, /USA me master’s/u); assert.match(hl.message, /\$41,790/u);
  const hi = await guest("अमेरिका में एमएस का कुल खर्च कितना होगा?", [], { modelFails: true });
  assert.match(hi.message, /अमेरिका में मास्टर्स/u); assert.match(hi.message, /\$83,580–\$146,376/u);
});
test("w17 cost 2: MBA / BTech / living / visa asks for the USA never get the master's card", async () => {
  for (const t of ["MBA in USA cost", "BTech in USA cost", "cost of living in USA", "visa cost for USA"]) assert.doesNotMatch((await guest(t, [])).message, /\$41,790|\$83,580/u, t);
});
test("w17 cost 2: the word 'us' is not a place", async () => {
  for (const t of ["tell us how much it costs", "what does it cost for us?"]) assert.doesNotMatch((await guest(t, [{ q: "MS in Canada", a: A }])).message, /\$41,790/u, t);
});
test("w17 cost 3: rupee follow-up in Hindi and Hinglish after the USA card", async () => {
  const hi = await guest("रुपये में कितना?", [{ q: US_Q, a: A }]);
  assert.match(hi.message, /₹78\.3–137\.1 लाख/u);
  const hl = await guest("lakh me batao", [{ q: US_Q, a: A }]);
  assert.match(hl.message, /₹78\.3–137\.1 lakh/u);
});
test("w17 cost 1: the judge is silent for this very turn: the card and the rupee answer still come", async () => {
  const c = await guest("how much does it cost?", [NL], { judgeFailsFor: "how much does it cost?", modelFails: true });
  assert.match(c.message, /€24,000–€48,000/u);
  const r = await guest("in INR?", [NL], { judgeFailsFor: "in INR?" });
  assert.match(r.message, /₹23\.7–47\.5 lakh/u);
});

// ---- the USA figures must add up ----
test("w17 cost 2: for every USA figure the tuition high plus the living high reaches the total high, and the card says the same ranges", () => {
  const p = BUDGET_RUPEE_PARTS["us-masters"], at = (re: RegExp) => p.find((x) => re.test(x.label.en))!;
  const total = at(/one academic year/u), two = at(/two-year/u), tuition = at(/^Tuition/u), living = at(/^Living/u);
  assert.ok(tuition.high! + living.high! >= total.high!, "tuition high + living high >= total high");
  assert.equal(tuition.high, 51_556); assert.equal(living.high, 21_632); assert.equal(total.high, 73_188);
  assert.equal(two.low, total.low * 2); assert.equal(two.high, total.high! * 2);
  for (const lang of ["en", "hi-Latn", "hi"] as const) assert.ok(STUDY_BUDGETS["us-masters"].message[lang].includes("$18,071–$51,556"), lang);
});
test("w17 cost 3: the USA rupee reply names the tuition range with Ohio State and asks the card's own question", async () => {
  const r = await guest("in INR?", [{ q: US_Q, a: A }]);
  assert.match(r.message, /₹16\.9–48\.3 lakh/u);
  assert.match(r.message, /Which subject and which university are you considering\?$/u);
  const hi = await guest("रुपये में कितना?", [{ q: US_Q, a: A }]);
  assert.match(hi.message, /कौन सा विषय और कौन सी यूनिवर्सिटी आपके मन में है\?$/u);
});

test("w17 cost review: the judge's mask drops the question mark or adds the earlier question: the card and the rupees still come", async () => {
  for (const judgeMask of [(q: string) => q.replace(/\?$/u, ""), (q: string) => (q === NL.q ? q : `${q} (follow-up to: "${NL.q}")`)]) {
    for (const decide of ["off", { move: "ask", question: "Which course?" }] as Decide[]) {
      const cost = await guest("how much does it cost?", [NL], { decide, judgeMask });
      assert.ok(cost.message.includes("€24,000–€48,000"), `${JSON.stringify(decide)}: ${cost.message}`);
      assert.match((await guest("and in lakh rupees?", [NL, { q: "how much does it cost?", a: A }], { decide, judgeMask })).message, /lakh/u);
    }
  }
});
test("w17 cost review: a cost asked after a turn with a price of its own is never the study card", async () => {
  for (const q of ["What about the visa?", "do I need IELTS?", "which English test do I need?", "can I get a hostel room near the university?", "is there a scholarship for this course?", "can I work during the course?", "can I get a loan for the degree?", "वीज़ा कैसे मिलेगा?"]) {
    const m = (await guest("how much does it cost?", [NL, { q, a: A }])).message;
    assert.doesNotMatch(m, /€24,000–€48,000/u, `${q}\n${m}`);
  }
});
test("w17 cost review: the USA is read in every usual spelling and with 'international students'", () => {
  for (const t of ["what does a masters in the U.S cost?", "How much does it cost to do masters in United States of America?", "what does ms in the usa cost for international students", "What is the cost of masters in the US?"]) assert.equal(studyBudgetOf(t), "us-masters", t);
  for (const t of ["how much will it be in rupees?", "what does it come to in lakhs?", "how much would that be in INR?"]) assert.ok(rupeeFollowUp(t), t);
  assert.ok(!rupeeFollowUp("how much would the visa be in INR?"));
});
