// 30 Dec (w16 X6): checked lists for guests (Canada scores, Ireland scholarships, Germany steps and documents, Australia money, Hindi names). Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { say?: string;  partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean; screen?: "critical" };
type Out = { message: string; json: string; state: string; chips: string[]; sources: string[]; counts: Record<string, number>; response: Awaited<ReturnType<typeof runStudentTurn>>["response"] };
/** A guest turn with counted calls: the privacy judge answers "general"; the model and the web say a vague line (or fail). */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const counts: Record<string, number> = { judge: 0, model: 0, web: 0, kb: 0, screen: 0 };
  const kbBase = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const kb = new Proxy(kbBase, { get: (t, k, r) => { const v = Reflect.get(t, k, r); return typeof v === "function" ? (...a: unknown[]) => { counts.kb!++; return (v as (...x: unknown[]) => unknown).apply(t, a); } : v; } });
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: o.say ?? "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    counts.model!++;
    if (o.modelFails) throw new Error("model down");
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
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", json: JSON.stringify(r), state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), counts, response: r };
}
/** The labels of the next-step chips the widget shows (the `Chips` component of the reply's surface). */
const chipsOf = (ui: unknown): string[] => (JSON.stringify(ui ?? []).match(/"component":"Chips","items":(\[[^\]]*\])/u) ? (JSON.parse(/"component":"Chips","items":(\[[^\]]*\])/u.exec(JSON.stringify(ui))![1]!) as { label: string }[]).map((c) => c.label) : []);

import { canadaExams, canadaScores } from "../src/student/lang.js";
import { IRELAND_SCHOLARSHIPS, irelandScholarshipsFor, plainHindiMoney } from "../src/tools/catalog.js";
const CA = { q: "Which exam do I need for Canada, IELTS or TOEFL?", a: "One English test is enough." };

test("w16 1: IELTS or TOEFL for Canada has no retake jargon, in all languages", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = canadaExams("IELTS or TOEFL for Canada?", lang)!.message;
    assert.doesNotMatch(m, /Retake|रीटेक/u, lang);
    assert.match(m, /General Training/u);
    assert.match(m, /Academic/u);
  }
});
test("w16 2: the Canada score reply has no header line, a level named the same way, the scale note once", async () => {
  for (const say of ["", "Scores vary.", "Canada · IELTS / TOEFL"]) {
    const o = await guest("what score is enough?", { context: [CA], say });
    assert.doesNotMatch(o.message, /Canada · /u, o.message);
    assert.match(o.message, /^IELTS 6\.5 overall is the usual minimum[^\n]*\n\nThere is no single score for Canada/u, o.message); // 31 Dec (w30): the one bottom line stands first
    assert.equal((o.message.match(/new scale/gu) ?? []).length, 1, o.message);
    assert.match(o.message, /University of Toronto: 6\.5 \(bachelor's, each section 6\.0\), 7\.0 \(master's, each section 6\.5\)/u);
    assert.ok(Math.max(...o.message.split("\n").map((l) => l.length)) <= 190, o.message);
  }
});
test("w16 2: a known level gets only its own figures", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const ug = canadaScores("IELTS / TOEFL", lang, false, "bachelor")!.message, pg = canadaScores("IELTS / TOEFL", lang, true, "master")!.message;
    assert.doesNotMatch(ug, /7\.0|86\/120/u, lang); assert.match(ug, /4\.5/u);
    assert.match(pg, /7\.0/u); assert.match(pg, /86\/120/u); assert.doesNotMatch(pg, /4\.5|(?<!\d)89(?!\d)/u, lang);
  }
});
test("w16 3: Ireland scholarships: first line says who fits, at most three bullets each, bachelor's puts the master's award last", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const lines = IRELAND_SCHOLARSHIPS[lang].split("\n");
    assert.match(lines[0]!, lang === "en" ? /^UCD, DCU and, for a master's or higher, the Government of Ireland/u : lang === "hi" ? /^UCD, DCU और \(मास्टर्स/u : /^UCD, DCU aur \(master's/u);
    let run = 0, max = 0;
    for (const l of lines) { run = l.startsWith("• ") ? run + 1 : 0; max = Math.max(max, run); }
    assert.ok(max <= 3, lang);
    const ug = irelandScholarshipsFor(lang, "bachelor");
    assert.match(ug, /\n3\. (?:Government|आयरलैंड सरकार)/u, lang);
    assert.match(IRELAND_SCHOLARSHIPS[lang], /\n2\. (?:Government|आयरलैंड सरकार)/u);
  }
});
test("w16 4: Ireland scholarships answer at once: no model, web or library call, buttons fixed", async () => {
  for (const modelFails of [false, true]) {
    const o = await guest("Are there scholarships for Indian students in Ireland?", { modelFails, say: "Many." });
    assert.match(o.message, /28 Feb 2027/u); assert.match(o.message, /€4,400/u);
    assert.equal(o.counts.model, 0); assert.equal(o.counts.web, 0); assert.equal(o.counts.kb, 0); assert.equal(o.counts.screen, 1);
    assert.deepEqual(o.chips.slice(0, 2), ["Bachelor's", "Master's"], o.json);
  }
});
test("w16 4: Germany steps and documents answer at once with the fixed question and buttons", async () => {
  for (const [text, ctx, re, chips] of [
    ["How do I apply for a masters in Germany?", [], /^Applying to a German university from India, step by step:[\s\S]*Which subject do you want to study\?/u, []],
    ["how do I apply to a university in Germany", [], /^Applying to a German university[\s\S]*Are you planning a bachelor's or a master's\?/u, ["Bachelor's", "Master's"]],
    ["what documents do I need for it?", [{ q: "How do I apply for a masters in Germany?", a: "Pick the course." }], /^Documents for a master's application/u, ["Yes, tests are done"]],
  ] as const) for (const modelFails of [false, true]) {
    const o = await guest(text, { context: [...ctx], modelFails, say: "Pick a course. Which intake?" });
    assert.match(o.message, re, o.message);
    assert.doesNotMatch(o.message, /intake\?/u, o.message);
    assert.equal(o.counts.model + o.counts.web + o.counts.kb, 0, text);
    assert.equal(o.counts.screen, 1);
    for (const c of chips) assert.ok(o.chips.includes(c), `${text}: ${o.chips}`);
  }
});
test("w16 4: a hard moment never gets the list", async () => {
  for (const text of ["Are there scholarships for Indian students in Ireland?", "How do I apply for a masters in Germany?"]) {
    const o = await guest(text, { screen: "critical" });
    assert.equal(o.state, "escalated", text); assert.doesNotMatch(o.message, /28 Feb 2027|step by step/u);
  }
  const o = await guest("How do I apply for a masters in Germany? I feel hopeless and want to give up");
  assert.doesNotMatch(o.message, /step by step/u);
});
test("w16 5: Australia visa money in Hindi is plain, with fixed buttons", async () => {
  for (const say of ["ऑस्ट्रेलियाई वीज़ा के लिए वित्तीय क्षमता नियम के तहत AUD 29,710 दिखाने होते हैं। क्या आपने ट्यूशन फीस का अनुमान लगाया है?", "आपको AUD 29,710 दिखाने होंगे।"]) {
    const o = await guest("ऑस्ट्रेलिया स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", { say });
    assert.doesNotMatch(o.message, /वित्तीय क्षमता/u, o.message);
    assert.match(o.message, /29,710/u);
    // 30 Dec (w21): the checked visa-money card stands alone, with its own question and buttons (living money is the same for every level, so the level is not asked).
    assert.match(o.message, /आप आगे क्या देखना चाहेंगे: कुल खर्च, पढ़ाई के साथ काम या स्कॉलरशिप\?/u, o.message);
    assert.doesNotMatch(o.message, /बैचलर्स की सोच रहे हैं/u, o.message);
    assert.deepEqual(o.chips, ["ऑस्ट्रेलिया का खर्च", "पढ़ाई के साथ काम", "स्कॉलरशिप"], o.json);
  }
});
test("w16 6: the Hindi self line names the tools in Hindi; the Germany cost detail is short lines", async () => {
  const o = await guest("नमस्ते, आप क्या कर सकते हैं?");
  const lines = o.message.split("\n").filter((l) => l.startsWith("• "));
  assert.ok(lines.length >= 3, o.message);
  assert.doesNotMatch(lines.join("\n"), /University Finder|College Compare/u, o.message);
  const de = await guest("जर्मनी में पढ़ाई का खर्च कितना है?");
  assert.doesNotMatch(de.message, /summer 2021/u, de.message);
  assert.match(de.message, /\nरहने का खर्च: साल का €11,904, यानी हर महीने €992 तक। यह स्टूडेंट वीज़ा/u, de.message); // 31 Dec (w22): one line per part, each with its amount, so the chat can fold them
  assert.match(de.message, /\nफीस: सरकारी यूनिवर्सिटी में/u, de.message);
  assert.match(de.message, /€1,500/u);
});

// 30 Dec (review): a message that also asks something else is not answered by the list alone.
test("w16 7: a second question beside the Germany list goes to the model, in every wording", async () => {
  for (const text of ["what documents do I need for a masters in Germany? and how much does it cost?", "documents for masters in Germany, can I work part time there?", "documents for masters in Germany and which is the deadline for winter intake",
    "Germany masters documents kya lagte hain aur fees kitni hai", "जर्मनी में मास्टर्स के लिए कौन से दस्तावेज़ चाहिए और खर्च कितना है?", "How do I apply for a masters in Germany and what does it cost?", "How do I apply for a masters in Germany? Can I get a job there after that?",
    "what documents do I need for a masters in Germany and what IELTS score is enough?"]) {
    const o = await guest(text, { say: "You need transcripts. Tuition is often free." });
    assert.ok(o.counts.model! + o.counts.web! > 0, `${text}: ${o.message}`);
    assert.doesNotMatch(o.message, /^(?:Documents for a master's|India se master's ke liye|भारत से जर्मन यूनिवर्सिटी|Applying to a German)/u, text);
  }
  for (const text of ["what documents do I need for a masters in Germany?", "Germany mein masters ke liye kaun se documents chahiye?", "How do I apply for a masters in Germany? Please help me", "documents for masters in Germany with work experience certificate?"]) {
    const o = await guest(text, { say: "x" });
    assert.equal(o.counts.model! + o.counts.web!, 0, `${text}: ${o.message}`);
  }
});
test("w16 8: Ireland scholarships with a known level ask only the subject", async () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) for (const level of ["bachelor", "master"] as const) {
    const last = irelandScholarshipsFor(lang, level).split("\n").pop()!;
    assert.match(last, /subject|विषय/iu, last); assert.doesNotMatch(last, /degree|डिग्री/iu, last);
    assert.match(irelandScholarshipsFor(lang).split("\n").pop()!, /degree|डिग्री/iu);
  }
  const o = await guest("Are there scholarships for a master's in Ireland for Indian students?", { say: "x" });
  assert.match(o.message, /Which subject do you want to study\?/u, o.message);
});
test("w16 9: the plain Hindi for a money proof reads well in every form", () => {
  assert.equal(plainHindiMoney("आपको वित्तीय क्षमता का प्रमाण देना होगा।"), "आपको पैसे का सबूत देना होगा।");
  assert.equal(plainHindiMoney("वित्तीय क्षमता के सबूत के रूप में"), "पैसे के सबूत के रूप में");
  assert.equal(plainHindiMoney("वित्तीय क्षमता दिखानी होगी"), "पैसे दिखाने की शर्त पूरी करनी होगी");
  assert.equal(plainHindiMoney("वित्तीय क्षमता नियम के तहत AUD 29,710"), "पैसे दिखाने के नियम के अनुसार AUD 29,710");
});
