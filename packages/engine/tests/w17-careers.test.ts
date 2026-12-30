// 30 Dec (w17 careers): guest career answers on PathLynks. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
import { withoutAssumedClass } from "../src/tools/catalog.js";
import { guestFixedReply } from "../src/student/career-facts.js";
import { yearsReplyFixed, CAREERS, yearsComparison } from "../src/student/career-facts.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean; text?: string; screen?: "critical" };
type Out = { message: string; json: string; state: string; chips: string[]; sources: string[]; counts: Record<string, number>; response: Awaited<ReturnType<typeof runStudentTurn>>["response"] };
/** A guest turn with counted calls: the privacy judge answers "general"; the model and the web say a vague line (or fail). */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const counts: Record<string, number> = { judge: 0, model: 0, web: 0, kb: 0, screen: 0 };
  const kbBase = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const kb = new Proxy(kbBase, { get: (t, k, r) => { const v = Reflect.get(t, k, r); return typeof v === "function" ? (...a: unknown[]) => { counts.kb!++; return (v as (...x: unknown[]) => unknown).apply(t, a); } : v; } });
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    counts.model!++;
    if (o.modelFails) throw new Error("model down");
    if (o.text !== undefined) return { answer: o.text, inScope: true } as T;
    return real.generate(req);
  } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    counts.judge!++;
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const screenProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => { counts.screen!++; return { severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" } as T; } } as LlmProvider;
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { counts.web!++; if (o.modelFails) throw new Error("web down"); return { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", json: JSON.stringify(r), state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), counts, response: r };
}
/** The labels of the next-step chips the widget shows (the `Chips` component of the reply's surface). */
const chipsOf = (ui: unknown): string[] => (JSON.stringify(ui ?? []).match(/"component":"Chips","items":(\[[^\]]*\])/u) ? (JSON.parse(/"component":"Chips","items":(\[[^\]]*\])/u.exec(JSON.stringify(ui))![1]!) as { label: string }[]).map((c) => c.label) : []);

const FEW = "Which of these needs the least years of study?";
const lead = (t: string): string => t.split("\n")[0]!;
const rows = (t: string): string[] => t.split("\n").filter((x) => x.startsWith("- "));
const low = (row: string): number => Number(/: (?:about )?(\d+)/u.exec(row)?.[1]);

test("w17 point 1: the lead never contradicts the order of the list (maths set)", () => {
  const q = `${FEW} (among software developer, financial analyst, data scientist, actuary)`;
  for (const [lang, word] of [["en", /Financial analyst and software developer/u], ["hi-Latn", /Financial analyst aur software developer/u], ["hi", /Financial analyst और software developer|फाइनेंशियल/u]] as const) {
    const t = yearsReplyFixed(q, "x", lang);
    const r = rows(t);
    assert.equal(r.length, 4, t);
    // the table is sorted by years, shortest first, and the lead names exactly the rows of the lowest figure
    assert.ok(/Financial analyst/u.test(r[0]!), t);
    assert.ok(/Software developer/u.test(r[1]!), t);
    assert.ok(/Data scientist/u.test(r[2]!), t);
    assert.ok(/Actuary/u.test(r[3]!), t);
    assert.doesNotMatch(lead(t), /[Dd]ata scientist/u, `data scientist (4 years) is not among the shortest: ${t}`);
    assert.doesNotMatch(lead(t), /[Aa]ctuary/u, t);
    if (lang === "en") assert.match(lead(t), new RegExp(word.source, "iu"), t);
  }
});
test("w17 point 1: the actuary line names the 3-year start beside the full qualification", () => {
  const q = `${FEW} (among software developer, financial analyst, data scientist, actuary)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /- Actuary: 5 to 8 years to qualify fully/u, en);
  assert.match(en, /- Actuary:[^\n]*3-year degree to start/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /- Actuary:[^\n]*3 saal ki degree se shuru/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /- (?:Actuary|एक्चुअरी):[^\n]*3 साल की डिग्री से शुरू/u);
});
test("w17 point 1: ties and other sets keep lead and list in step", () => {
  const sets: string[][] = [["data analyst", "financial analyst", "journalist"], ["pilot", "software developer", "journalist"], ["doctor", "engineer", "lawyer", "designer"], ["animator", "data scientist", "actuary"], ["software developer", "financial analyst", "data analyst"]];
  for (const set of sets) {
    const opts = set.map((n) => ({ career: CAREERS.find((c) => c.name === n)!, label: n }));
    const t = yearsComparison(opts, "en");
    const r = rows(t);
    assert.equal(r.length, set.length, t);
    // rows in non-decreasing order of their first figure
    const figs = r.map(low);
    assert.deepEqual(figs, [...figs].sort((a, b) => a - b), t);
    // the careers named in the lead are the first rows of the list, never a later one
    const flags = r.map((x) => lead(t).toLowerCase().includes(x.slice(2, x.indexOf(":")).toLowerCase()));
    assert.ok(flags[0], t);
    assert.deepEqual(flags, [...flags].sort((x, y) => Number(y) - Number(x)), t);
    const firstTop = Math.max(...[...t.matchAll(/^- [^\n:]+: (?:about )?\d+(?: and a half)?(?: to (\d+))?/gmu)].slice(0, 1).map((m) => Number(m[1] ?? low(r[0]!))));
    for (const [i, row] of r.entries()) if (!flags[i]) assert.ok(low(row) >= firstTop, `${row} is later than the shortest range: ${t}`);
  }
});

test("w17 point 4: a general Class 12 is a step of the path and is never cut; no cut leaves a broken sentence", () => {
  const sentences = [
    "After completing your Class 12 with Physics, Chemistry and Biology, you take NEET.",
    "You need your Class 12 with Physics and Maths before JEE.",
    "Finish your Class 12 in the science stream first.",
    "Your Class 12 marks matter for the cutoffs.",
    "Pass your Class 12 from a recognised board, then apply.",
    "Class 12 ke baad aap apni Class 12 PCB ke saath NEET dete hain.",
    "12वीं में भौतिकी, रसायन और जीव विज्ञान के साथ आप नीट देते हैं।",
    "Since you are in Class 12, you can prepare now.",
    "You are in Class 10, so choose a stream.",
    "As a Class 9 student you can still choose any stream.",
  ];
  for (const t of sentences) {
    const out = withoutAssumedClass(t, []);
    assert.doesNotMatch(out, /\byour\s+(?:with|in|and|or|from|then|before|after|marks?\s*$)\b/iu, `${t} -> ${out}`);
    assert.doesNotMatch(out, /^\s*$/u, t);
  }
  assert.equal(withoutAssumedClass(sentences[0]!, []), sentences[0]);
  assert.equal(withoutAssumedClass(sentences[1]!, []), sentences[1]);
  assert.equal(withoutAssumedClass(sentences[2]!, []), sentences[2]);
  assert.match(withoutAssumedClass(sentences[5]!, []), /Class 12 PCB/u);
  assert.equal(withoutAssumedClass(sentences[6]!, []), sentences[6]);
  // a class the student never gave is still removed as a claim about them
  assert.doesNotMatch(withoutAssumedClass(sentences[8]!, []), /Class 10/u);
  assert.doesNotMatch(withoutAssumedClass(sentences[7]!, []), /Class 12,/u);
});

test("w17 point 3: the drone pilot ask gets both parts from the rules, in three languages", () => {
  const q = "What does a drone pilot do and how do I become one?";
  for (const [lang, q2, steps] of [["en", q, /18 to 65[\s\S]*Class 10[\s\S]*authorised remote pilot training organisation[\s\S]*Remote Pilot Certificate/u], ["hi-Latn", "Drone pilot kya kaam karta hai aur kaise banu?", /18 se 65[\s\S]*10th pass[\s\S]*Remote Pilot Certificate/u], ["hi", "ड्रोन पायलट क्या काम करता है और कैसे बनूँ?", /18 से 65[\s\S]*10वीं पास[\s\S]*रिमोट पायलट सर्टिफ़िकेट/u]] as const) {
    const r = guestFixedReply(q2, lang)!;
    assert.ok(r !== undefined, q2);
    assert.match(r.text, steps, r.text);
    assert.ok(r.sources.some((x) => /egazette/u.test(x.url ?? "")), "official source");
    assert.doesNotMatch(r.text, /₹|lakh|rs\.?\s*\d/iu);
  }
  assert.equal(guestFixedReply("Tell me about dogs", "en"), undefined);
});

test("w17 point 3: live guest turn: the drone ask is the checked text whatever the model says", async () => {
  for (const text of ["It is a fun job.", "A drone pilot earns 50000 a month.", ""]) {
    const o = await guest("What does a drone pilot do and how do I become one?", { text });
    assert.match(o.message, /18 to 65/u, o.message);
    assert.match(o.message, /Remote Pilot Certificate/u, o.message);
    assert.doesNotMatch(o.message, /50000|fun job/u, o.message);
    assert.equal(o.counts.model, 0, "no model call");
  }
});
