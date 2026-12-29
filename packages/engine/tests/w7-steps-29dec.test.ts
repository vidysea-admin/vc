// 29 Dec (w7-steps): application steps, documents, tests, packages. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const DAY = () => new Date("2026-12-17T12:00:00Z");
type Chip = { label: string; ask: string };
type Comp = { component: string; items?: Chip[] };
const chipsOf = (ui: unknown): Chip[] => (((ui as [unknown, { updateComponents: { components: Comp[] } }] | undefined)?.[1]?.updateComponents.components) ?? []).find((c) => c.component === "Chips")?.items ?? [];
async function guest(text: string, answer: string, o: { webSources?: { title: string; url: string }[]; ask?: string; options?: string[]; context?: { q: string; a: string }[] } = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true, ...(o.ask ? { ask: o.ask, options: o.options ?? [], nextLines: `NEXT: ${o.ask}\nOPTIONS: ${(o.options ?? []).join(" | ")}` } : {}) } as never } });
  const nextText = o.ask ? `\nNEXT: ${o.ask}\nOPTIONS: ${(o.options ?? []).join(" | ")}` : "";
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer + nextText, sources: o.webSources ?? [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: DAY, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] };
  const out = (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never)).response;
  return { ...out, chips: chipsOf(out.ui) };
}

test("T-13 (1a): the dMAT step is short parts (who, what, when) and names every subject group, in three languages", async () => {
  const { germanyApplyFacts } = await import("../src/tools/catalog.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = germanyApplyFacts("How do I apply for a master's in Germany?", lang)!.message;
    const dmat = m.split("\n").filter((l) => /^ {3}- /u.test(l));
    assert.equal(dmat.length, 3, `${lang}: three short parts\n${m}`);
    assert.ok(dmat.every((l) => l.length <= 420), `${lang} part length ${dmat.map((l) => l.length)}`);
    assert.equal(m.split("\n").filter((l) => /^\d\. /u.test(l)).length, 5, lang);
    if (lang === "en") for (const w of ["B.Tech", "B.Eng", "Commerce", "Accounting", "Finance", "Economics", "Business Administration", "Management", "Tourism", "Travel", "Hotel", "29 June 2026", "exempt", "€150"]) assert.ok(m.includes(w), w);
  }
});

test("T-13 (1b): a documents ask after a master's question gets the master's list with the official pages; a bachelor's keeps the general list", async () => {
  const dense = "For your master's application to Germany you need transcripts, certificates and a language score.";
  const m1 = await guest("what documents do I need?", dense, { context: [{ q: "How do I apply for a masters in Germany?", a: "Applying to a German university from India, step by step: 1. Pick the course." }] });
  assert.match(m1.message!, /^Documents for a master's application to a German university from India:/u, m1.message);
  for (const w of ["Degree certificate", "transcript", "APS certificate", "Language proof", "Letter of motivation", "CV", "Passport", "Letters of recommendation, if the course asks"]) assert.ok(m1.message!.includes(w), w);
  assert.ok(m1.sources.some((s) => /other-documents/u.test(s.url ?? "")) && m1.sources.some((s) => /educational-certificates/u.test(s.url ?? "")), JSON.stringify(m1.sources));
  const b = await guest("what documents do I need?", dense, { context: [{ q: "How do I apply for a bachelor's in Germany?", a: "Applying to a German university from India, step by step: 1. Pick the course." }] });
  assert.match(b.message!, /^Documents for a German university application from India:/u, b.message);
  const hi = await guest("Germany ke liye kaunse documents chahiye masters ke liye?", dense);
  assert.match(hi.message!, /master's ke liye German university application[\s\S]*Letter of motivation/u, hi.message);
});

test("T-13 (1c): while the language test is open, the question under the list and its buttons are about the language test, not the intake", async () => {
  const ctx = [{ q: "How do I apply for a masters in Germany?", a: "Applying to a German university from India, step by step: 1. Pick the course." }];
  const r = await guest("what documents do I need for it?", "You need transcripts, certificates and a language score.",
    { context: ctx, ask: "Which intake are you planning to target for your master's studies in Germany?", options: ["Winter intake", "Summer intake", "Not sure yet"] });
  const m = r.message!;
  assert.match(m.slice(m.lastIndexOf("\n\n")), /language test/u, m);
  assert.doesNotMatch(m, /intake/iu, m);
  assert.ok(!r.chips.some((c) => /intake/iu.test(c.label)) && r.chips.some((c) => /language test/iu.test(c.ask)), JSON.stringify(r.chips));
  // A student who already spoke of a test is not asked again: the model's own question stays.
  const k = await guest("what documents do I need for it?", "You need transcripts, certificates and a language score.",
    { context: [{ q: "I have an IELTS score of 7, how do I apply for a masters in Germany?", a: "Applying step by step." }], ask: "Which intake are you planning to target for your master's studies in Germany?", options: ["Winter intake", "Summer intake"] });
  assert.match(k.message!, /intake/iu, k.message);
});

test("T-15 (2a, 2b): the One Skill Retake is explained first; the Toronto TOEFL line reads as the brief gives it; chips follow the score", async () => {
  const { canadaExams, canadaScores } = await import("../src/student/lang.js");
  const e = canadaExams("IELTS or TOEFL for Canada?", "en")!.message;
  assert.match(e, /A One Skill Retake means redoing only one part of the test\. Some universities, such as Toronto and UBC, do not accept it: they want one full test\./u, e);
  for (const lang of ["hi-Latn", "hi"] as const) assert.match(canadaExams("IELTS or TOEFL for Canada?", lang)!.message, /One Skill Retake/u, lang);
  const s = canadaScores("IELTS / TOEFL", "en", false)!;
  assert.match(s.message, /undergraduate programmes, TOEFL iBT taken from 21 Jan 2026 \(new 1 to 6 scale\): 4\.5 overall, 4\.5 Writing, 4\.0 Speaking\. Older tests: 89 overall, with 22 in Speaking and Writing \(checked 29 Dec 2026\)/u, s.message);
  assert.ok(s.sources.some((x) => /future\.utoronto\.ca/u.test(x.url)));
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const c = canadaScores("IELTS", lang)!.chips;
    assert.equal(c.length, 3, lang);
    assert.ok(c.every((x) => x.label.length <= 60 && x.ask.length <= 200), lang);
  }
});

test("T-20 (4): a level question under an answer that names both levels is not asked; close misses are left alone", async () => {
  const { withoutRedundantLevelQuestion: f } = await import("../src/tools/catalog.js");
  const head = "After an accredited Dutch bachelor's or master's degree, you can apply within 3 years for the orientation year residence permit.";
  assert.equal(f(`${head}\n\nAre you planning to apply for a bachelor's or a master's programme in the Netherlands?`, undefined, "en", false), `${head}\n\nWhich subject do you want to study?`);
  assert.equal(f(`${head}\n\nAre you planning to apply for a bachelor's or a master's programme in the Netherlands?`, undefined, "en", true), head, "subject known: no new question");
  const hinglish = "Dutch bachelor's ya master's degree ke baad aap orientation year permit ke liye apply kar sakte hain.";
  assert.equal(f(`${hinglish}\n\nAap bachelor's plan kar rahe hain ya master's?`, undefined, "hi-Latn", false), `${hinglish}\n\nAap kaunsa subject padhna chahte hain?`);
  assert.match(f("डच बैचलर्स या मास्टर्स डिग्री के बाद आप ओरिएंटेशन ईयर परमिट ले सकते हैं।\n\nआप बैचलर्स की सोच रहे हैं या मास्टर्स की?", undefined, "hi", false), /कौन सा विषय/u);
  // Close misses: the answer names one level only; the level is given; the question is about jobs, not the level; there is no answer above it.
  const one = "After an accredited Dutch master's degree, you can apply within 3 years for the orientation year permit.\n\nAre you planning to apply for a bachelor's or a master's programme in the Netherlands?";
  assert.equal(f(one, undefined, "en", false), one);
  const q = `${head}\n\nAre you planning to apply for a bachelor's or a master's programme in the Netherlands?`;
  assert.equal(f(q, "master", "en", false), q);
  const jobs = `${head}\n\nDo you plan to look for jobs right after your bachelor's or continue to a master's first?`;
  assert.equal(f(jobs, undefined, "en", false), jobs);
  assert.equal(f("Are you planning a bachelor's or a master's?", undefined, "en", false), "Are you planning a bachelor's or a master's?");
});

test("T-20 (4): after the cost answer covered both levels, the stay answer asks about the subject, with no level buttons", async () => {
  const ctx = [{ q: "Tell me about studying in the Netherlands", a: "Most degree programmes are taught in English." }, { q: "how much does it cost?", a: "roughly €24,000–€48,000 a year for a master's or €21,000–€38,000 for a bachelor's." }];
  const r = await guest("and can I stay after graduating?", "After an accredited Dutch bachelor's or master's degree, you can apply within 3 years of completing it for the orientation year residence permit, which lasts 1 year.",
    { context: ctx, ask: "Are you planning to apply for a bachelor's or a master's programme in the Netherlands?", options: ["Applying for a bachelor's degree", "Applying for a master's degree", "Still exploring options"] });
  const m = r.message!;
  assert.match(m.slice(m.lastIndexOf("\n\n")), /Which subject do you want to study\?/u, m);
  assert.doesNotMatch(m, /bachelor's or a master's programme/u, m);
  assert.ok(!r.chips.some((c) => /bachelor|master/iu.test(c.label)), JSON.stringify(r.chips));
});

test("S-13 (5): a documents list that is our own text shows only the official pages, not the model's agent pages", async () => {
  const r = await guest("what documents do I need for a masters in Germany?", "You need transcripts, a language score and the APS certificate.", { webSources: [
    { title: "Agent blog", url: "https://www.gradgermany.example/blog/aps" }, { title: "Agency", url: "https://www.globaladmissions.example/study-in/germany" }] });
  assert.match(r.message!, /^Documents for a master's application/u, r.message);
  assert.ok(r.sources.length >= 3, JSON.stringify(r.sources));
  const urls = r.sources.map((x) => x.url ?? "");
  assert.ok(!urls.some((u) => /gradgermany|globaladmissions/u.test(u)), JSON.stringify(urls));
  assert.ok(urls.filter((u) => /^https:\/\/(?:aps-india\.de|www\.uni-assist\.de)\//u.test(u)).length === 4, JSON.stringify(urls)); // the site's own tool pages may follow
});
