// 30 Dec 2026 (wave 18, money): the cost cards show the tuition and living split in the open sentence; each TOEFL line names its own scale; the exam chips answer the level question. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { BUDGET_RUPEE_PARTS, STUDY_BUDGETS, studyBudgetFor } from "../src/tools/catalog.js";
import { canadaScores, EXAM_LEVEL_CHIPS, examLevelScoreAsk } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; site?: string; signed?: boolean };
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
    grounding: new MockGroundedAnswerer(async () => { if (o.modelFails) throw new Error("web down"); return { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}

type Decide2 = Decide;
const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];
const firstSentence = (m: string): string => m.split("\n")[0]!;
const sentences = (t: string): number => (t.match(/[.।](?=\s|$)/gu) ?? []).length;

test("w18 T-01: the Ireland card shows tuition and living in its first sentence, in three languages", () => {
  const want = { en: [/€35,000–€67,000/u, /€14,000–€40,000 for tuition/u, /€21,050–€27,050 for living/u, /₹34\.7–66\.3 lakh/u], "hi-Latn": [/€35,000–€67,000/u, /€14,000–€40,000/u, /€21,050–€27,050/u, /₹34\.7–66\.3 lakh/u], hi: [/€35,000–€67,000/u, /€14,000–€40,000/u, /€21,050–€27,050/u, /₹34\.7–66\.3 लाख/u] } as const;
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const first = firstSentence(STUDY_BUDGETS["ie-masters"].message[lang]);
    for (const re of want[lang]) assert.match(first, re, `${lang}: ${first}`);
    assert.ok(sentences(first) <= 2, first);
  }
  assert.equal(firstSentence(STUDY_BUDGETS["ie-masters"].message.en), "For a master’s in Ireland, plan for roughly €35,000–€67,000 for one year in Dublin: about €14,000–€40,000 for tuition and €21,050–€27,050 for living (about ₹34.7–66.3 lakh in all).");
});
test("w18 T-01: the Netherlands card shows tuition and living in its first sentence, in three languages", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const first = firstSentence(STUDY_BUDGETS.nl.message[lang]);
    for (const re of [/€24,000–€48,000/u, /€21,000–€38,000/u, /€12,000–€30,000/u, /€9,000–€20,000/u, /€1,000–€1,500/u]) assert.match(first, re, `${lang}: ${first}`);
    assert.ok(sentences(first) <= 2, first);
  }
});
test("w18 T-01: the split's low+low and high+high round to the headline", () => {
  const round = (n: number): number => Math.round(n / 1000) * 1000;
  const ie = BUDGET_RUPEE_PARTS["ie-masters"], [tot, tui, liv] = [ie[0]!, ie[1]!, ie[2]!];
  assert.equal(round(tui.low + liv.low), round(tot.low)); assert.equal(round(tui.high! + liv.high!), round(tot.high!));
  const nl = BUDGET_RUPEE_PARTS.nl, [mT, bT, mU, bU, liveMonth] = [nl[0]!, nl[1]!, nl[2]!, nl[3]!, nl[4]!];
  assert.equal(round(mU.low + 12 * liveMonth.low), round(mT.low)); assert.equal(round(mU.high! + 12 * liveMonth.high!), round(mT.high!));
  assert.equal(round(bU.low + 12 * liveMonth.low), round(bT.low)); assert.equal(round(bU.high! + 12 * liveMonth.high!), round(bT.high!));
});
test("w18 T-01: the fold and the rupee follow-up are as they were", async () => {
  assert.match(STUDY_BUDGETS["ie-masters"].message.en, /Tuition: for students from outside the EU[^\n]*\nLiving: in Dublin, Trinity estimates €21,050–€27,050/u);
  const o = await guest("rupees me kitna?", [{ q: "Tell me about a master's in Ireland", a: "x" }, { q: "how much does it cost?", a: "x" }], { decide: "off" });
  assert.match(o.message, /₹34\.7–66\.3 lakh/u);
  assert.match(studyBudgetFor("ie-masters", "", "en").message, /^For a master’s in Ireland/u);
});

const Q1 = "Which exam do I need for Canada, IELTS or TOEFL?";
test("w18 T-15: each TOEFL line names its own scale, and the separate scale paragraph is gone", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = canadaScores("IELTS / TOEFL", lang, false)!.message;
    assert.doesNotMatch(m, /1 to 6|1 se 6|1 से 6/u, `${lang}: ${m}`);
    assert.ok(Math.max(...m.split("\n").map((l) => l.length)) <= 190, m);
    for (const f of ["4.5", "4.0", "89/120", "90/120", "86/120", "22"]) assert.ok(m.includes(f), `${lang} ${f}`);
    assert.ok(m.includes(lang === "hi" ? "29 दिसंबर 2026" : "29 Dec 2026"), lang);
  }
  const m = canadaScores("IELTS / TOEFL", "en", false)!.message;
  assert.match(m, /\n- University of Toronto: 4\.5 out of 6 overall, 4\.5 Writing, 4\.0 Speaking \(bachelor's; new scale, tests from 21 Jan 2026\); master's: each programme sets its own score\n- University of Toronto, older tests: 89\/120 overall, 22 in Speaking and Writing \(bachelor's; checked 29 Dec 2026\)\n/u, m);
  assert.match(m, /\n- University of British Columbia: 90\/120 \(bachelor's \/ master's\)\n/u, m);
  assert.doesNotMatch(m, /old scale/u);
  assert.equal((m.match(/new scale/gu) ?? []).length, 1);
  const b = canadaScores("TOEFL", "en", false, "bachelor")!.message;
  assert.match(b, /University of Toronto: TOEFL iBT 4\.5 out of 6 overall, 4\.5 Writing, 4\.0 Speaking \(new scale, tests from 21 Jan 2026\)\n- University of Toronto, older tests: TOEFL iBT 89\/120/u, b);
  const mm = canadaScores("TOEFL", "en", true, "master")!.message;
  assert.doesNotMatch(mm, /4\.5|older tests|new scale/u, mm);
});
for (const [name, decide] of DEC) test(`w18 T-15: decide ${name}: the first exam answer has level chips, and each chip leads to the scores`, async () => {
  const first = await guest(Q1, [], { decide });
  assert.match(first.message, /Are you applying for a bachelor's or a master's\?/u, first.message);
  assert.deepEqual(first.chips.map((c) => c.label), ["Bachelor's", "Master's", "What score is enough?"], JSON.stringify(first.chips));
  for (const chip of first.chips) {
    const next = await guest(chip.ask, [{ q: Q1, a: first.message }], { decide });
    assert.match(next.message, /University of Toronto/u, `${chip.label}: ${next.message}`);
    assert.match(next.message, /TOEFL/u, next.message);
    if (/achelor/u.test(chip.label)) assert.doesNotMatch(next.message, /master's: each programme|7\.0/u, next.message);
    if (/aster/u.test(chip.label)) assert.doesNotMatch(next.message, /4\.5 out of 6/u, next.message);
  }
});
test("w18 T-15: a level already named keeps the test-step chips", async () => {
  const o = await guest("Which exam do I need for a master's in Canada, IELTS or TOEFL?", []);
  assert.deepEqual(o.chips.map((c) => c.label), ["Book the test", "Test dates", "Retake the test"], JSON.stringify(o.chips));
});
test("w18 T-15: Hindi and Hinglish level chips lead to the score answer in their language", async () => {
  const hl = await guest("Canada ke liye IELTS ya TOEFL kaun sa chahiye?", []);
  const hi = await guest("कनाडा के लिए IELTS या TOEFL कौन सा चाहिए?", []);
  for (const o of [hl, hi]) {
    assert.equal(o.chips.length, 3, JSON.stringify(o.chips));
    const next = await guest(o.chips[0]!.ask, [{ q: "x", a: o.message }]);
    assert.match(next.message, /University of Toronto/u, next.message);
  }
  assert.match((await guest(hi.chips[1]!.ask, [])).message, /सेक्शन|कनाडा/u);
});
// ---- review repairs: the exam chips with the carried subject, on the other site and in a signed-in chat ----
test("w18 T-15: a chip's question is known with the subject the turn carried on, and nothing else is", () => {
  const want = ["bachelor", "master", "any"];
  for (const chips of Object.values(EXAM_LEVEL_CHIPS)) chips.forEach(([, ask], i) => {
    for (const tail of ["", ' (follow-up to: "Do I need IELTS or TOEFL for Canada?")', " (about the earlier question: Canada, IELTS)", " (for studying in Canada)"]) assert.equal(examLevelScoreAsk(`${ask}${tail}`), want[i], `${ask}${tail}`);
    assert.equal(examLevelScoreAsk(`${ask} I have 6.0`), undefined);
  });
});
test("w18 T-15: every chip names the country and the tests, so it is answered with no earlier talk", async () => {
  for (const chips of Object.values(EXAM_LEVEL_CHIPS)) for (const [label, ask] of chips) assert.match((await guest(ask, [])).message, /University of Toronto/u, label);
});
for (const [who, o] of [["a PathLynks guest", { site: "pathlynks-preprod" }], ["a signed-in Vidysea student", { signed: true }], ["a signed-in PathLynks student", { signed: true, site: "pathlynks-preprod" }]] as const) {
  for (const [name, decide] of DEC) test(`w18 T-15: ${who} gets the scores for each chip (decide ${name})`, async () => {
    for (const [label, ask] of EXAM_LEVEL_CHIPS.en) {
      const m = (await guest(ask, [{ q: Q1, a: "Either test is accepted. Are you applying for a bachelor's or a master's?" }], { ...o, decide })).message;
      assert.match(m, /University of Toronto/u, `${label}: ${m}`);
      assert.match(m, /IELTS/u, m);
    }
  });
}
