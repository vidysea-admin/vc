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
  // 30 Dec (w16): the list is answered at once with no model call, so the question back is the fixed one (the subject), never the language test again.
  assert.doesNotMatch(k.message!, /language test/iu, k.message); assert.match(k.message!, /Which subject do you want to study\?/u, k.message);
});

test("T-15 (2a, 2b): the One Skill Retake is explained first; the Toronto TOEFL line reads as the brief gives it; chips follow the score", async () => {
  const { canadaExams, canadaScores } = await import("../src/student/lang.js");
  const e = canadaExams("IELTS or TOEFL for Canada?", "en")!.message;
  assert.doesNotMatch(e, /One Skill Retake/u, e); // 30 Dec (w16): no retake jargon unless the student speaks of a retake
  for (const lang of ["hi-Latn", "hi"] as const) assert.doesNotMatch(canadaExams("IELTS or TOEFL for Canada?", lang)!.message, /One Skill Retake/u, lang);
  const s = canadaScores("IELTS / TOEFL", "en", false)!;
  assert.match(s.message, /University of Toronto, new scale: 4\.5 out of 6 overall, 4\.5 Writing, 4\.0 Speaking \(bachelor's\)\n- University of Toronto, older tests: 89\/120 overall, 22 in Speaking and Writing \(bachelor's; checked 29 Dec 2026\)\n- University of Toronto, master's: each programme sets its own score/u, s.message);
  assert.match(s.message, /University of Toronto, older tests: 89\/120 overall, 22 in Speaking and Writing \(bachelor's; checked 29 Dec 2026\)/u, s.message);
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
  const hinglish = "Dutch bachelor's ya master's degree ke baad aap 3 saal ke andar orientation year permit ke liye apply kar sakte hain.";
  assert.equal(f(`${hinglish}\n\nAap bachelor's plan kar rahe hain ya master's?`, undefined, "hi-Latn", false), `${hinglish}\n\nAap kaunsa subject padhna chahte hain?`);
  assert.match(f("डच बैचलर्स या मास्टर्स डिग्री के बाद आप 3 साल के अंदर ओरिएंटेशन ईयर परमिट ले सकते हैं।\n\nआप बैचलर्स की सोच रहे हैं या मास्टर्स की?", undefined, "hi", false), /कौन सा विषय/u);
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
  const r = await guest("and can I stay after graduating? please explain", "After an accredited Dutch bachelor's or master's degree, you can apply within 3 years of completing it for the orientation year residence permit, which lasts 1 year.",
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

// ---- Repair round (29 Dec) ----
test("fix 1: the dMAT certificate is issued by g.a.s.t. and sent on to APS India, in three languages", async () => {
  const { germanyApplyFacts } = await import("../src/tools/catalog.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = germanyApplyFacts("How do I apply for a master's in Germany?", lang)!.message;
    assert.match(m, /g\.a\.s\.t\./u, `${lang}\n${m}`);
    assert.doesNotMatch(m, /APS India issues your certificate after|APS India iske baad aapka certificate deta|इसके बाद APS India आपका सर्टिफ़िकेट देता/u, lang);
    assert.ok(m.includes("APS India"), lang);
  }
  assert.match(germanyApplyFacts("How do I apply for a master's in Germany?", "en")!.message, /run by g\.a\.s\.t\.; you get the dMAT certificate from g\.a\.s\.t\. and send it to APS India, which then issues the APS certificate/u);
});

test("fix 2: a level question is replaced only when the reply answered both levels and the question asks only for the level", async () => {
  const { withoutRedundantLevelQuestion: f } = await import("../src/tools/catalog.js");
  const both = "Yearly cost in the Netherlands:\n- Bachelor's: about €10,000 to €15,000\n- Master's: about €12,000 to €20,000";
  const subj = "Which subject do you want to study?";
  // The level-only question after a per-level answer is replaced (English, Hinglish, Hindi).
  assert.equal(f(`${both}\n\nAre you planning a bachelor's or a master's?`, undefined, "en", false), `${both}\n\n${subj}`);
  assert.equal(f(`Bachelor's: lagbhag €10,000\nMaster's: lagbhag €12,000\n\nAap bachelor's plan kar rahe hain ya master's?`, undefined, "hi-Latn", false), "Bachelor's: lagbhag €10,000\nMaster's: lagbhag €12,000\n\nAap kaunsa subject padhna chahte hain?");
  assert.match(f("- बैचलर्स: लगभग €10,000\n- मास्टर्स: लगभग €12,000\n\nआप बैचलर्स की सोच रहे हैं या मास्टर्स की?", undefined, "hi", false), /कौन सा विषय/u);
  // Close misses stay, in three languages: the question is about something else.
  for (const [q, lang] of [["Which scholarships do you want, for a bachelor's or a master's?", "en"], ["Would you like scholarships for a bachelor's or master's?", "en"], ["Do you want to compare costs of a bachelor's or a master's?", "en"],
    ["Which course interests you, bachelor's or master's?", "en"], ["Kaunsi scholarship chahiye, bachelor's ya master's ke liye?", "hi-Latn"], ["Kya aap bachelor's ya master's ke courses compare karna chahte hain?", "hi-Latn"],
    ["क्या आपको बैचलर्स या मास्टर्स की स्कॉलरशिप चाहिए?", "hi"], ["आप बैचलर्स या मास्टर्स के कोर्स की तुलना करना चाहते हैं?", "hi"]] as const) {
    const text = `${both}\n\n${q}`;
    assert.equal(f(text, undefined, lang, false), text, q);
  }
  // A reply that only names the words, with no figure, heading or bullet for each level, is not an answer for both.
  const words = "The Netherlands has bachelor's and master's programmes in English at many universities.";
  assert.equal(f(`${words}\n\nAre you planning a bachelor's or a master's?`, undefined, "en", false), `${words}\n\nAre you planning a bachelor's or a master's?`);
  const oneFig = "Bachelor's: about €10,000 a year. Master's programmes cost more.";
  assert.equal(f(`${oneFig}\n\nAre you planning a bachelor's or a master's?`, undefined, "en", false), `${oneFig}\n\nAre you planning a bachelor's or a master's?`);
});

test("fix 2b: a signed-in student whose saved facts hold a subject is not asked for the subject again", async () => {
  const head = "After an accredited Dutch bachelor's or master's degree, you can apply within 3 years for the orientation year residence permit.";
  const ASKQ = "Are you planning to apply for a bachelor's or a master's programme in the Netherlands?";
  const run = async (facts: { key: string; value: string; source: "student-confirmed" }[]) => {
    const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: head, inScope: true, ask: ASKQ, options: [], nextLines: `NEXT: ${ASKQ}\nOPTIONS: ` } as never } });
    const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false };
    const input = { mode: "authenticated" as const, auth: { role: "student" as const, studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text: "and can I stay after graduating in the Netherlands?",
      memory: { messages: [{ role: "user" as const, text: "how much does it cost in the Netherlands?" }, { role: "assistant" as const, text: "Bachelor's: about €10,000 a year\nMaster's: about €12,000 a year" }], facts, revision: "r1" } };
    return (await runStudentTurn(d, input as Parameters<typeof runStudentTurn>[1])).response.message ?? "";
  };
  const withSubject = await run([{ key: "preferred_course", value: "computer science", source: "student-confirmed" }]);
  assert.doesNotMatch(withSubject, /Which subject do you want to study\?/u, withSubject);
  assert.doesNotMatch(withSubject, /bachelor's or a master's programme/u, withSubject);
  const without = await run([{ key: "target_country", value: "Netherlands", source: "student-confirmed" }]);
  assert.doesNotMatch(without, /bachelor's or a master's programme/u, without);
});

test("fix 3: a level the student corrects in this message wins over the earlier one", async () => {
  const { germanyDocumentList: g, degreeLevelOf } = await import("../src/tools/catalog.js");
  const head = (m: string): string => m.split("\n")[0]!;
  const bach = /^Documents for a German university application from India:/u, mast = /^Documents for a master's application/u;
  for (const t of ["actually I want bachelor not master. documents for Germany?", "what documents do I need for a German university, not master's but bachelor's", "documents for Germany, bachelor's instead of master's"])
    assert.match(head(g(t, "en", "", "master")!.message), bach, t);
  for (const t of ["actually I want master not bachelor. documents for Germany?", "what documents do I need for a German university, not bachelor's but master's"])
    assert.match(head(g(t, "en", "", "bachelor")!.message), mast, t);
  assert.match(g("Germany ke documents batao, master nahi bachelor", "hi-Latn", "", "master")!.message, /^India se German university application ke documents:/u);
  assert.match(g("जर्मनी के दस्तावेज़ बताइए, मास्टर नहीं बैचलर", "hi", "", "master")!.message, /^भारत से जर्मन यूनिवर्सिटी के आवेदन के दस्तावेज़:/u);
  assert.equal(degreeLevelOf(["actually bachelor not master", "I want a master's in Germany"], []), "bachelor");
  // Close misses: nothing corrected, the older level stays; a finished degree is not a correction.
  assert.match(head(g("documents for a German university", "en", "", "master")!.message), mast);
  assert.equal(degreeLevelOf(["I did my bachelor, not master yet", "documents for Germany"], []), "master");
  assert.equal(degreeLevelOf(["bachelor ya master, not sure"], []), undefined);
  for (const [t, want] of [["actually bachelor's, not master's", "bachelor"], ["bachelors, master nahi", "bachelor"], ["bachelor's nahi, master's", "master"], ["I meant masters, not bachelors", "master"],
    ["अब बैचलर्स, मास्टर्स नहीं", "bachelor"], ["instead of a master's I want a bachelor's", "bachelor"], ["bachelor's or master's?", undefined]] as const)
    assert.equal(degreeLevelOf([t, "I want a master's in Germany", "bachelor"], [{ key: "level", value: "master's" }]), want ?? (t.startsWith("bachelor's or") ? "master" : undefined), t);
  const { correctedLevel } = await import("../src/tools/catalog.js");
  assert.equal(correctedLevel("bachelor's or master's?"), undefined);
  assert.equal(correctedLevel("actually bachelor's, not master's"), "bachelor");
});

test("fix 4: the master's documents list says what the university asks for, with no 'may be required'", async () => {
  const { germanyDocumentList: g } = await import("../src/tools/catalog.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const m = g("documents for a master's in Germany", lang, "", undefined)!.message;
    assert.doesNotMatch(m, /may be required|some universities require/iu, lang);
    if (lang === "en") for (const w of ["Degree certificate, once you have finished", "(your current ones if you are still studying)", "CV, if the university asks for it", "Letter of motivation, if the university asks for it", "Passport copy, if the university asks for it"]) assert.ok(m.includes(w), `${w}\n${m}`);
    else assert.ok((m.match(/university|यूनिवर्सिटी/giu)?.length ?? 0) >= 3, m);
  }
});

test("review 2: a Hindi ask with the nukta gets the list; a level turned down in plain words is not taken", async () => {
  const { germanyDocumentList: g, correctedLevel: c, degreeLevelOf: lv } = await import("../src/tools/catalog.js");
  for (const t of ["जर्मनी में पढ़ाई के लिए कौन से दस्तावेज़ चाहिए", "जर्मनी में पढाई के लिए कौन से दस्तावेज चाहिए"]) assert.ok(g(t.normalize("NFC"), "hi", "", "master"), t);
  assert.equal(c("I don't want a bachelor's, I want a master's"), "master");
  assert.equal(c("I do not want master's; bachelor's only"), "bachelor");
  assert.equal(c("I don\u2019t want to do a master's, bachelor's is fine"), "bachelor");
  assert.equal(c("no master's, only bachelor's"), "bachelor");
  assert.equal(lv(["bachelor's ke baad master's nahi karna"], []), undefined);
  assert.equal(lv(["bachelor's ke baad master's karna hai"], []), "master");
  assert.equal(lv(["I have a bachelor's, not a master's"], []), "master");
  assert.equal(c("I know bachelor's and master's cost differently"), undefined);
});

test("fix 5: the Canada buttons carry the known level, and each sent text is routed sensibly", async () => {
  const { canadaScores } = await import("../src/student/lang.js");
  const asks = (lang: "en" | "hi-Latn" | "hi", level?: "bachelor" | "master") => canadaScores("IELTS", lang, level === "master", level)!.chips.map((c) => c.ask);
  assert.ok(asks("en", "master")[2]!.includes("master's"), asks("en", "master")[2]);
  assert.ok(asks("en", "bachelor")[2]!.includes("bachelor's"));
  assert.match(asks("hi-Latn", "master")[2]!, /master's/u);
  assert.match(asks("hi", "bachelor")[2]!, /बैचलर्स/u);
  assert.ok(!/master|bachelor/u.test(asks("en")[2]!), "no level known: no level named");
  // End to end: what each button sends.
  const sent = asks("en", "master");
  const finder = await guest(sent[2]!, "Canada has many universities with master's programmes.");
  assert.doesNotMatch(finder.message ?? "", /couldn't|saved deadline/iu, finder.message);
  assert.ok((finder.message ?? "").length > 0 && !/your (?:own )?(?:saved|application) deadlines?/iu.test(finder.message ?? ""), finder.message);
  const deadline = await guest(sent[1]!, "Canadian universities usually set deadlines between November and March, but each one sets its own.");
  assert.doesNotMatch(deadline.message ?? "", /your (?:own )?(?:saved|application) deadlines?|sign in to see your/iu, deadline.message);
  const docs = await guest(sent[0]!, "You need transcripts and a language score.");
  assert.match(docs.message ?? "", /Canada|transcripts/iu);
});
