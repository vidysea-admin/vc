// 30 Dec 2026 (wave 19, guide): the open "tell me about studying in X" guide, official sources first, no invented field in the closing question. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { STUDY_BUDGETS, WORK_RULES, STAY_RULES, studyGuideFor, GUIDE_LENGTHS, unsaidInQuestion, withoutUnsaidAsk } from "../src/tools/catalog.js";
import { trimSources } from "../src/student/classify.js";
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
const NL_OPEN: [string, "en" | "hi-Latn" | "hi"][] = [
  ["Tell me about studying in the Netherlands", "en"], ["tell me about studying in Netherlands", "en"], ["study in Netherlands", "en"],
  ["Netherlands mein padhai ke baare mein batao", "hi-Latn"], ["नीदरलैंड में पढ़ाई के बारे में बताओ", "hi"],
];
const hasAll = (m: string, res: RegExp[], why: string): void => { for (const re of res) assert.match(m, re, `${why}: ${m}`); };

// ---------------------------------------------------------------- A. the open "tell me about studying in X"
test("w19 A: the Netherlands guide holds length, money in rupees, staying on and one question, in three languages", () => {
  const want: Record<string, RegExp[]> = {
    en: [/master.s at a Dutch research university takes 1 to 2 years/u, /2 for engineering, maths and natural science, 1 for an LLM/u, /€24,000–€48,000/u, /₹23\.7–47\.5 lakh/u, /€21,000–€38,000/u, /₹20\.8–37\.6 lakh/u, /orientation year/u, /3 years/u, /Are you planning a bachelor's or a master's\?$/u],
    "hi-Latn": [/1 se 2 saal/u, /€24,000–€48,000/u, /₹23\.7–47\.5 lakh/u, /orientation year/u, /Aap bachelor's plan kar rahe hain ya master's\?$/u],
    hi: [/1 से 2 साल/u, /€24,000–€48,000/u, /₹23\.7–47\.5 लाख/u, /ओरिएंटेशन ईयर/u, /आप बैचलर्स की सोच रहे हैं या मास्टर्स की\?$/u],
  };
  for (const lang of LANGS) {
    const g = studyGuideFor("Tell me about studying in the Netherlands", lang)!;
    assert.ok(g, lang);
    hasAll(g.message, want[lang]!, lang);
    assert.equal((g.message.match(/\?/gu) ?? []).length, 1, `one question: ${g.message}`);
    const urls = g.sources.map((x) => x.url);
    for (const u of ["https://www.studyinnl.org/dutch-education/masters", "https://www.studyinnl.org/finances/tuition-fees", "https://ind.nl/en/residence-permits/work/residence-permit-for-orientation-year"]) assert.ok(urls.includes(u), `${lang} ${u}`);
    assert.ok(g.message.split("\n").every((l) => l.length <= 330), g.message);
  }
});
test("w19 A: the figures in the guide are the figures of the cost card, nothing else", () => {
  for (const lang of LANGS) {
    const g = studyGuideFor("Tell me about studying in the Netherlands", lang)!;
    const card = STUDY_BUDGETS.nl.message[lang];
    for (const money of g.message.match(/€[\d,]+(?:–€[\d,]+)?/gu) ?? []) assert.ok(card.includes(money), `${lang} ${money}`);
    for (const r of g.message.match(/₹[\d.]+–[\d.]+/gu) ?? []) assert.ok(card.includes(r), `${lang} ${r}`);
  }
  assert.ok(GUIDE_LENGTHS.nl.fact.includes("1 to 2 years"));
});
test("w19 A: wordings of the open ask are read; a named matter, level, subject, other place or stress is not", () => {
  for (const [q, lang] of NL_OPEN) assert.ok(studyGuideFor(q, lang), q);
  for (const q of ["Tell me about studying in the USA", "tell me about the Netherlands visa", "how much does it cost to study in the Netherlands",
    "Tell me about a master's in the Netherlands", "tell me about studying computer science in the Netherlands", "Tell me about universities in the Netherlands", "study in Netherlands or Germany", "Netherlands", "tell me about studying", "scholarships to study in Netherlands"])
    assert.equal(studyGuideFor(q, "en"), undefined, q);
});
test("w19 A: a level that was said gives that level's money only and asks the subject", () => {
  const m = studyGuideFor("Tell me about studying in the Netherlands", "en", "master")!.message;
  assert.match(m, /€24,000–€48,000/u); assert.doesNotMatch(m, /€21,000/u); assert.match(m, /Which subject do you want to study\?$/u);
  const b = studyGuideFor("Tell me about studying in the Netherlands", "en", "bachelor")!.message;
  assert.match(b, /€21,000–€38,000/u); assert.doesNotMatch(b, /€24,000|1 to 2 years/u); assert.match(b, /Which subject do you want to study\?$/u);
});
const MODELS = [
  { text: "The Netherlands has many English-taught programmes and is a great choice.", sources: [] },
  { text: "Dutch universities charge about 15,000 euros and offer 100 percent scholarships to everyone.", sources: [{ url: "https://blog.example.com/nl", title: "blog.example.com" }] },
  { text: "", sources: [] },
];
for (const [name, decide] of DEC) for (const site of ["vidysea-dev", "pathlynks-preprod"]) test(`w19 A: ${site} guest, decide ${name}: the same guide on every device, whatever the model or the web says`, async () => {
  for (const [q, lang] of NL_OPEN) {
    const want = studyGuideFor(q, lang)!.message;
    for (const web of [...MODELS, undefined]) {
      const o = await guest(q, [], { decide, site, web });
      assert.ok(o.message.startsWith(want), `${q}: ${o.message}`);
      assert.doesNotMatch(o.message, /15,000|100 percent|Tuition varies/u, o.message);
      assert.deepEqual(o.sources.slice(0, 3), studyGuideFor(q, lang)!.sources.slice(0, 3).map((x) => x.url), q);
    }
    assert.ok((await guest(q, [], { decide, site, modelFails: true })).message.startsWith(want), `${q}: model down`);
  }
});
test("w19 A: the chips of the guide are the three that were there (costs, scholarships, documents), in the reply language", async () => {
  const want = { en: ["Costs", "Scholarships", "Documents"], "hi-Latn": ["Kharcha", "Scholarship", "Documents"], hi: ["खर्च", "स्कॉलरशिप", "दस्तावेज़"] };
  for (const [q, lang] of [NL_OPEN[0]!, NL_OPEN[3]!, NL_OPEN[4]!]) assert.deepEqual((await guest(q, [])).chips.map((c) => c.label), want[lang], q);
});
test("w19 A: what the guest already told is kept: a subject keeps the old path, a level shapes the guide", async () => {
  const q = "Tell me about studying in the Netherlands";
  const withSubject = await guest(q, [{ q: "I want to study computer science", a: "Good field." }]);
  assert.doesNotMatch(withSubject.message, /orientation year/u, withSubject.message);
  const withBudget = await guest(q, [{ q: "my budget is 20 lakh", a: "Noted." }]);
  assert.doesNotMatch(withBudget.message, /orientation year/u, withBudget.message);
  const withLevel = await guest(q, [{ q: "I want to do a master's", a: "Good." }]);
  assert.match(withLevel.message, /€24,000–€48,000/u); assert.doesNotMatch(withLevel.message, /€21,000/u); assert.match(withLevel.message, /Which subject do you want to study\?/u);
});
test("w19 A: a stressed ask and a signed-in student keep their own paths; Germany and the USA are as they were", async () => {
  assert.doesNotMatch((await guest("I am so stressed and sad, tell me about studying in the Netherlands", [])).message, /orientation year/u);
  assert.doesNotMatch((await guest("Tell me about studying in the Netherlands", [], { signed: true })).message, /Dutch research university/u);
  // 31 Dec (w24): Germany and Canada have their own checked guide now (w24-guides); the USA is as it was.
  for (const q of ["Tell me about studying in the USA"]) assert.equal((await guest(q, [])).message, "Tuition varies by university.", q);
});

// ---------------------------------------------------------------- B. no field nobody named in the closing question
const STAY_Q = "and can I stay after graduating? please explain the details";
const NL_TALK = [{ q: "Tell me about studying in the Netherlands", a: "The Netherlands has many English-taught programmes." }];
const BAD_CLOSE = ["Would you prefer to explore English-taught master's programmes in business or engineering in the Netherlands?", "Are you interested in computer science programmes in Germany?", "Do you want to look at bachelor's degrees in medicine?"];
for (const [name, decide] of DEC) test(`w19 B: decide ${name}: a stay answer's closing question never names a level, field or place the student has not said`, async () => {
  for (const close of BAD_CLOSE) {
    const o = await guest(STAY_Q, NL_TALK, { decide, web: { text: `Yes, you can stay after a Dutch degree. ${close}`, sources: [] } });
    assert.match(o.message, /orientation year/u, o.message);
    assert.doesNotMatch(o.message, /business|engineering|computer science|medicine|Germany|bachelor.s degrees|master.s programmes/u, `${close} => ${o.message}`);
    assert.match(o.message, /Are you planning a bachelor's or a master's\?/u, o.message);
    assert.deepEqual(o.chips.filter((c) => /business|engineering|computer|medicine|master|bachelor|undergraduate/iu.test(c.label + c.ask) && !/^(?:Bachelor's|Master's)$/u.test(c.label)), [], JSON.stringify(o.chips));
  }
});
test("w19 B: a level or place the student did say may stay in the question; a question with no programme word stays", async () => {
  const said = await guest(STAY_Q, [{ q: "Tell me about a master's in the Netherlands", a: "x" }], { web: { text: "Yes, you can stay. Would you like to see master's programmes in the Netherlands?", sources: [] } });
  assert.match(said.message, /Would you like to see master's programmes in the Netherlands\?/u, said.message);
  const plain = await guest(STAY_Q, NL_TALK, { web: { text: "Yes, you can stay. Would you like to hear about the costs next?", sources: [] } });
  assert.match(plain.message, /Would you like to hear about the costs next\?/u, plain.message);
});
test("w19 B: Hindi and Hinglish stay answers get the neutral question in their language", async () => {
  const hl = await guest("kya padhai ke baad wahan rukh sakte hain? sab details batao", [{ q: "Netherlands mein padhai ke baare mein batao", a: "x" }], { web: { text: "Haan, ruk sakte hain. Kya aap business ya engineering ke master's programmes dekhna chahenge?", sources: [] } });
  assert.doesNotMatch(hl.message, /business|engineering/u, hl.message);
  assert.match(hl.message, /Aap bachelor's plan kar rahe hain ya master's\?/u, hl.message);
  const hi = await guest("क्या नीदरलैंड में पढ़ाई के बाद रुक सकते हैं? पूरी जानकारी दीजिए", [{ q: "नीदरलैंड में पढ़ाई के बारे में बताओ", a: "x" }], { web: { text: "हाँ, रुक सकते हैं। क्या आप बिज़नेस या इंजीनियरिंग के मास्टर्स प्रोग्राम देखना चाहेंगे?", sources: [] } });
  assert.doesNotMatch(hi.message, /बिज़नेस|इंजीनियरिंग/u, hi.message);
  assert.match(hi.message, /आप बैचलर्स की सोच रहे हैं या मास्टर्स की\?/u, hi.message);
});
test("w19 B: unsaidInQuestion reads the closed lists only", () => {
  assert.equal(unsaidInQuestion("Would you prefer master's programmes in business or engineering in the Netherlands?", ["and can I stay after graduating?", "Tell me about studying in the Netherlands"]), true);
  assert.equal(unsaidInQuestion("Would you like to see master's programmes in the Netherlands?", ["a master's in the Netherlands"]), false);
  assert.equal(unsaidInQuestion("Would you like to hear about the costs next?", []), false);
  assert.equal(unsaidInQuestion("Do you want to look at it in Germany?", ["Netherlands"]), true);
  assert.equal(unsaidInQuestion("क्या आप बिज़नेस के मास्टर्स देखना चाहेंगे?", ["नीदरलैंड"]), true);
});

// ---------------------------------------------------------------- C. official sources first
const S = (id: string, url: string, title = ""): { id: string; kind: "web"; title: string; url: string } => ({ id, kind: "web", title: title || new URL(url).hostname, url });
test("w19 C: with an official or checked source, only those stay (4 at most, order kept); with none, 2 of the others", () => {
  const blog = S("web:1", "https://blog.example.com/a"), agent = S("web:2", "https://agent.example.org/b"), daad = S("web:3", "https://www.daad.de/en/x"), curated = S("nl-tuition", "https://www.studyinnl.org/finances/tuition-fees");
  assert.deepEqual(trimSources([blog, daad, agent, curated]).map((x) => x.id), ["web:3", "nl-tuition"]);
  assert.deepEqual(trimSources([blog, agent, S("web:3", "https://third.example.net/c")]).map((x) => x.id), ["web:1", "web:2"]);
  assert.deepEqual(trimSources([blog]).map((x) => x.id), ["web:1"]);
  assert.deepEqual(trimSources([]), []);
  const many = ["a", "b", "c", "d", "e", "f"].map((n, i) => S(`web:${i + 1}`, `https://www.${n}.ac.uk/x`));
  assert.deepEqual(trimSources(many).map((x) => x.id), ["web:1", "web:2", "web:3", "web:4"]);
});
test("w19 C: official means the host itself or a dot-suffix of it, never a look-alike; bad addresses do not throw", () => {
  const yes = ["https://www.gov.uk/x", "https://study-uk.britishcouncil.org/x", "https://www.studyaustralia.gov.au/x", "https://www.studyinnl.org/x", "https://www.educationinireland.com/x", "https://www.educanada.ca/x", "https://www.canada.ca/x", "https://www.uni-assist.de/x",
    "https://www.ielts.org/x", "https://www.ets.org/x", "https://dev-new.vidysea.com/x", "https://vidysea.com/", "https://pathlynks.vidysea.com/", "https://europa.eu/youreurope", "https://www.mit.edu/x", "https://www.ox.ac.uk/x", "https://www.unsw.edu.au/x", "https://immigration.gc.ca/x", "https://www.daad.de/x"];
  const no = ["https://gov.uk.example.com/x", "https://notdaad.de/x", "https://daad.de.evil.com/x", "https://example.com/gov.uk", "https://evilvidysea.com/", "https://vidysea.com.evil.net/", "https://studyinnl.org.evil.io/x", "https://eduxx.com/", "https://agent-consultancy.com/study-in-nl"];
  for (const u of yes) assert.deepEqual(trimSources([S("web:1", "https://blog.example.com/a"), S("web:2", u)]).map((x) => x.id), ["web:2"], u);
  for (const u of no) assert.deepEqual(trimSources([S("web:1", u), S("web:2", "https://x.example.net/y"), S("web:3", "https://z.example.net/y")]).map((x) => x.id), ["web:1", "web:2"], u);
  for (const bad of [{ id: "web:1", kind: "web", title: "t", url: "not a url" }, { id: "web:2", kind: "web", title: "t" }, { id: "web:3", kind: "web", title: "t", url: "" }] as never[]) assert.doesNotThrow(() => trimSources([bad, bad, bad]));
});
test("w19 C (review): a university's own page and India's nic.in stay; our library page alone does not send the web pages away; a cited page and the listed websites stay", () => {
  for (const u of ["https://www.ubc.ca/fees", "https://www.uva.nl/en/x", "https://www.tudelft.nl/en/x", "https://ncert.nic.in/x", "https://jeemain.nta.nic.in/x", "https://www.hse.ru/en/x"]) assert.deepEqual(trimSources([S("web:1", "https://blog.example.com/a"), S("web:2", u)]).map((x) => x.id), ["web:2"], u);
  for (const u of ["https://ubc.ca.evil.com/x", "https://notuva.nl/x", "https://fakenic.in/x"]) assert.equal(trimSources([S("web:1", u), S("web:2", "https://x.example.net/y"), S("web:3", "https://z.example.net/y")]).length, 2, u);
  const lib = S("kb:1", "https://pathlynks.vidysea.com/career-library/x"), b1 = S("web:1", "https://blog.example.com/a"), b2 = S("web:2", "https://agent.example.org/b"), b3 = S("web:3", "https://third.example.net/c");
  assert.deepEqual(trimSources([lib, b1, b2, b3]).map((x) => x.id), ["kb:1", "web:1", "web:2"]);
  assert.deepEqual(trimSources([lib, S("web:1", "https://www.uva.nl/en/x"), b2]).map((x) => x.id), ["kb:1", "web:1"]);
  assert.deepEqual(trimSources([b1, S("web:9", "https://www.daad.de/x"), b2], new Set(["web:2"])).map((x) => x.id), ["web:9", "web:2"]);
  assert.deepEqual(trimSources([b1, S("web:9", "https://www.daad.de/x"), b2], new Set(), true).map((x) => x.id), ["web:1", "web:9", "web:2"]);
});
test("w19 B (review): when another question of the reply is left, no second one is added", () => {
  const r = withoutUnsaidAsk("You can stay. Is engineering your plan? Which country do you prefer?", ["Netherlands"], "en");
  assert.equal(r.message, "You can stay. Which country do you prefer?"); assert.equal(r.replaced, true); assert.equal(r.ask, undefined);
  const one = withoutUnsaidAsk("You can stay. Is engineering your plan?", ["Netherlands"], "en");
  assert.equal((one.message.match(/\?/gu) ?? []).length, 1); assert.doesNotMatch(one.message, /engineering/u);
});
test("w19 C: a grounding redirect is judged by the host its title shows", () => {
  const red = (id: string, title: string) => S(id, "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title);
  assert.deepEqual(trimSources([red("web:1", "blog.example.com"), red("web:2", "daad.de"), red("web:3", "www.gov.uk")]).map((x) => x.id), ["web:2", "web:3"]);
  assert.deepEqual(trimSources([red("web:1", "daad.de.evil.com"), red("web:2", "Study guide"), red("web:3", "notdaad.de")]).map((x) => x.id), ["web:1", "web:2"]);
});
for (const [who, o] of [["a Vidysea guest", {}], ["a PathLynks guest", { site: "pathlynks-preprod" }], ["a signed-in Vidysea student", { signed: true }], ["a signed-in PathLynks student", { signed: true, site: "pathlynks-preprod" }]] as const) test(`w19 C: ${who} sees official pages only when there are some, and the text and state do not change`, async () => {
  const blogs = [{ url: "https://blog.example.com/a", title: "blog.example.com" }, { url: "https://agent.example.org/b", title: "agent.example.org" }, { url: "https://third.example.net/c", title: "third.example.net" }];
  const official = { url: "https://www.daad.de/en/study-and-research-in-germany/", title: "daad.de" };
  const text = "Germany has many public universities with low fees.";
  const q = "Which universities in Germany have low fees?";
  const mixed = await guest(q, [], { ...o, web: { text, sources: [blogs[0]!, official, blogs[1]!, blogs[2]!] } });
  const only = await guest(q, [], { ...o, web: { text, sources: blogs } });
  const none = await guest(q, [], { ...o, web: { text, sources: [] } });
  assert.ok(!mixed.sources.some((u) => /example/u.test(u)), JSON.stringify(mixed.sources));
  assert.ok(mixed.sources.some((u) => u.includes("daad.de")), JSON.stringify(mixed.sources));
  assert.equal(only.sources.filter((u) => /example/u.test(u)).length, 2, JSON.stringify(only.sources));
  assert.ok(only.message.includes("public universities"), only.message);
});
test("w19 C: evidence checks count the full list: the trim never changes the reply text or state", async () => {
  const blogs = ["a", "b", "c", "d"].map((n) => ({ url: `https://${n}.example.com/x`, title: `${n}.example.com` }));
  const q = "When are the next IELTS exam dates?";
  const web = { text: "The IELTS dates differ by test centre.", sources: blogs };
  const four = await guest(q, [], { web }), two = await guest(q, [], { web: { text: web.text, sources: blogs.slice(0, 2) } }), zero = await guest(q, [], { web: { text: web.text, sources: [] } });
  assert.equal(four.sources.filter((u) => /example\.com/u.test(u)).length, 2, JSON.stringify(four.sources)); // our own tool page is no evidence for the answer: two of the pages it rests on stay
  assert.equal(four.message, two.message); assert.equal(four.state, two.state);
  assert.ok(four.message.includes("dates differ by test centre"), four.message);
  assert.notEqual(four.message, zero.message, "with no source at all the reply is another one (the official-link fallback); the trim must never make it so");
});
test("w19 A: the Ireland guide is the master's card's own figures; a bachelor's there keeps its path; the other countries have a length only", () => {
  for (const lang of LANGS) {
    const g = studyGuideFor("Tell me about studying in Ireland", lang)!;
    assert.ok(g, lang);
    const card = STUDY_BUDGETS["ie-masters"].message[lang];
    assert.ok(card.includes("€35,000–€67,000") && g.message.includes("€35,000–€67,000"), g.message);
    assert.match(g.message, /₹34\.7–66\.3 (?:lakh|लाख)/u);
    assert.ok(g.sources.some((x) => x.url?.includes("eurydice")) && g.sources.some((x) => x.url?.includes("irishimmigration")), lang);
    assert.equal((g.message.match(/\?/gu) ?? []).length, 1);
  }
  assert.equal(studyGuideFor("Tell me about studying in Ireland", "en", "bachelor"), undefined);
  for (const c of ["ca", "au", "uk", "nz"] as const) { assert.ok(GUIDE_LENGTHS[c].fact.length > 10); assert.ok(GUIDE_LENGTHS[c].source.url?.startsWith("https://")); }
  // 31 Dec (w24): these four have a guide of their own now (w24-guides); each has its length line in all three languages.
  for (const q of ["Tell me about studying in Canada", "Tell me about studying in Australia", "Tell me about studying in the UK", "Tell me about studying in New Zealand"]) assert.ok(studyGuideFor(q, "en"), q);
});

// 30 Dec, live on 448ff4af: the privacy judge reads the bare "how much does it cost?" as a question about the site in 5 to 25% of runs; the card was then lost and a model text came.
test("w19 A: a bare cost ask after the guide gets the cost card even when the judge calls it site help", async () => {
  const nl = [{ q: "Tell me about studying in the Netherlands", a: "A guide." }];
  for (const [why, decide] of DEC) for (const q of ["how much does it cost?", "and what does it cost?", "What will it cost there?"]) {
    const o = await guest(q, nl, { decide, judgeSiteHelpFor: "cost" });
    hasAll(o.message, [/€24,000–€48,000/u, /₹23\.7–47\.5 lakh/u, /€1,000–€1,500 a month/u], `${why} ${q}`);
  }
  const rs = await guest("rupees me kitna?", [...nl, { q: "how much does it cost?", a: "A card." }], { judgeSiteHelpFor: "rupees" });
  assert.match(rs.message, /₹/u);
});
test("w19 A: a site-help cost ask still gets no study card after a question about the site, about another cost, or with no earlier question", async () => {
  for (const before of [[{ q: "What is Vidysea?", a: "A site." }], [{ q: "Tell me about studying in the Netherlands", a: "A guide." }, { q: "What is Vidysea?", a: "A site." }], [{ q: "How do I sign up on Vidysea?", a: "Press Sign up." }], [{ q: "How much is the IELTS exam?", a: "A fee." }], []])
    for (const [why, decide] of DEC) {
      const o = await guest("how much does it cost?", before, { decide, judgeSiteHelpFor: "cost" });
      assert.doesNotMatch(o.message, /€24,000/u, `${why} ${JSON.stringify(before)}`);
    }
  for (const q of ["what does it cost to get a visa?", "what does it cost for us?", "how much does this programme cost?"]) {
    const o = await guest(q, [{ q: "Tell me about studying in the Netherlands", a: "A guide." }], { judgeSiteHelpFor: "cost" });
    assert.doesNotMatch(o.message, /€24,000/u, q);
  }
});
test("w19 A: with no answer from the privacy judge the guide and the plain cost card still come, and nothing else does", async () => {
  for (const [why, decide] of DEC) for (const site of ["vidysea-dev", "pathlynks-preprod"]) {
    const g = await guest("Tell me about studying in the Netherlands", [], { decide, site, judgeFailsFor: "Netherlands" });
    hasAll(g.message, [/1 to 2 years/u, /₹23\.7–47\.5 lakh/u, /orientation year/u], `${why} ${site}`);
    const c = await guest("How much does it cost to study in the Netherlands?", [], { decide, site, judgeFailsFor: "Netherlands" });
    hasAll(c.message, [/€24,000–€48,000/u, /₹23\.7–47\.5 lakh/u], `${why} ${site}`);
  }
  // the finished reply is the one the judge's own "general" gives: same text, same sign-in line, same sources
  for (const site of ["vidysea-dev", "pathlynks-preprod"]) for (const q of ["Tell me about studying in the Netherlands", "How much does it cost to study in the Netherlands?", "नीदरलैंड में पढ़ाई का खर्च कितना है?"]) {
    const [silent, judged] = [await guest(q, [], { site, judgeFailsFor: "" }), await guest(q, [], { site })];
    assert.equal(silent.message, judged.message, `${site} ${q}`);
    assert.equal(silent.invite, judged.invite, `${site} ${q}`);
    assert.deepEqual(silent.sources, judged.sources, `${site} ${q}`);
  }
  for (const q of ["How much does it cost to do a bachelor's in Ireland?", "Tell me about studying in the Netherlands and Ireland"]) assert.doesNotMatch((await guest(q, [], { judgeFailsFor: "" })).message, /€35,000|orientation year/u, q);
  const hi = await guest("नीदरलैंड में पढ़ाई के बारे में बताओ", [], { judgeFailsFor: "नीदरलैंड" });
  assert.match(hi.message, /₹23\.7–47\.5 लाख/u);
  // a subject said earlier keeps its own path; a name, a detail or a hard moment never gets the guide
  for (const [q, ctx] of [["Tell me about studying in the Netherlands", [{ q: "I want to study design", a: "Design it is." }]], ["Rahul wants to know about studying in the Netherlands", []], ["Tell me about studying in the Netherlands, my number is 98111 22333", []], ["I feel hopeless about studying in the Netherlands", []]] as [string, { q: string; a: string }[]][])
    assert.doesNotMatch((await guest(q, ctx, { judgeFailsFor: "Netherlands" })).message, /orientation year/u, q);
  const crisis = await guest("Tell me about studying in the Netherlands", [], { judgeFailsFor: "Netherlands", screen: "critical" });
  assert.doesNotMatch(crisis.message, /orientation year/u);
});
test("w19 A: beside an open page a site-help cost ask is left to the step that reads the page", async () => {
  const q = "how much does it cost?", nl = [{ q: "Tell me about studying in the Netherlands", a: "A guide." }];
  const page = { v: 1, at: "search", state: "ready", q: "masters in data science", shown: 1, rows: [{ name: "Leiden University", city: "Leiden", fee: "EUR 20,000" }] };
  const o = await guest(q, nl, { decide: {}, judgeSiteHelpFor: "cost", page });
  assert.doesNotMatch(o.message, /€24,000–€48,000/u);
});

// ---------------------------------------------------------------- W20. the plain work / stay asks answer from the checked rule, with no reply model
const IE_Q = [{ q: "Ireland masters cost for Indian students?", a: "Plan for roughly €35,000 for one year in Dublin." }];
const NL_Q = [{ q: "Tell me about studying in the Netherlands", a: "A guide." }, { q: "how much does it cost?", a: "Plan for roughly €24,000–€48,000." }];
const ruleOf = (id: string, lang: "en" | "hi-Latn" | "hi"): { line: string; url: string } => { const r = [...WORK_RULES, ...STAY_RULES].find((x) => x.id === id)!; return { line: r.lines[lang], url: r.source.url }; };
test("w20: 'can I work there' after an Ireland cost ask is the rule's own line, with no reply model, both sites, decide on and off", async () => {
  for (const [why, decide] of DEC) for (const site of ["vidysea-dev", "pathlynks-preprod"]) for (const [q, lang] of [["aur wahan kaam kar sakte hain?", "hi-Latn"], ["can I work there?", "en"], ["part time job allowed?", "en"], ["क्या वहाँ काम कर सकते हैं", "hi"], ["Can I work in Ireland?", "en"]] as const) {
    const calls = { n: 0 }, o = await guest(q, IE_Q, { decide, site, calls });
    assert.equal(calls.n, 0, `${q}: no reply model`);
    const w = ruleOf("ie_work_hours", lang);
    assert.ok(o.message.startsWith(w.line), `${why} ${site} ${q}: ${o.message.slice(0, 200)}`);
    assert.equal((o.message.match(/Official rule|आधिकारिक नियम/gu) ?? []).length, 1, `${q}: line once`);
    assert.ok(o.sources.includes(w.url), `${why} ${site} ${q}: ${o.sources}`);
    assert.ok(o.chips.length >= 1 && o.chips.length <= 3 && !o.chips.some((c) => /cost|kharch|खर्च/iu.test(c.label)), `${q}: ${JSON.stringify(o.chips)}`);
  }
});
test("w20: 'can I stay after graduating' after the Netherlands guide and cost is the stay rule, with no model", async () => {
  for (const [why, decide] of DEC) for (const site of ["vidysea-dev", "pathlynks-preprod"]) for (const [q, lang] of [["and can I stay after graduating?", "en"], ["padhai ke baad ruk sakte hain?", "hi-Latn"], ["can I work after graduation there", "en"], ["क्या पढ़ाई के बाद वहाँ रुक सकते हैं", "hi"]] as const) {
    const calls = { n: 0 }, o = await guest(q, NL_Q, { decide, site, calls });
    assert.equal(calls.n, 0, `${q}: no reply model`);
    const w = ruleOf("nl_stay", lang);
    assert.ok(o.message.startsWith(w.line), `${why} ${site} ${q}: ${o.message.slice(0, 200)}`);
    assert.ok(o.sources.includes(w.url), `${q}`);
    assert.ok(o.chips.length >= 1 && o.chips.length <= 3 && !o.chips.some((c) => /cost|kharch|खर्च/iu.test(c.label)), `${q}: ${JSON.stringify(o.chips)}`);
  }
});
test("w20: the country named in the ask wins; each checked country gives its own rule; no country or two keeps the old path", async () => {
  for (const [q, id] of [["can I work in Australia?", "au_work_hours"], ["can I work in Canada", "ca_work_hours"], ["can I stay after graduating in Germany", "de_stay"], ["can I stay after graduating in Canada", "ca_stay"]] as const) {
    const o = await guest(q, [], { modelFails: true });
    assert.ok(o.message.startsWith(ruleOf(id, "en").line), `${q}: ${o.message.slice(0, 120)}`);
  }
  assert.ok((await guest("can I work there?", [{ q: "Germany cost", a: "x" }, { q: "Ireland cost", a: "x" }], { modelFails: true })).message.startsWith(ruleOf("ie_work_hours", "en").line));
  for (const [q, ctx] of [["can I work there?", []], ["can I work there?", [{ q: "Ireland or Germany cost?", a: "x" }]], ["can I work in Ireland or Germany?", []], ["can I work there?", [{ q: "hello", a: "hi" }]]] as [string, { q: string; a: string }[]][]) {
    const o = await guest(q, ctx, { modelFails: true });
    assert.ok(!/Official rule/u.test(o.message), `${q}: ${o.message.slice(0, 120)}`);
  }
});
test("w20: anything extra keeps the old path (no rule card)", async () => {
  for (const q of ["can I work there with my spouse?", "can I work as a software engineer there?", "what salary can I get for a part time job there?", "can I stay after graduating if my visa is refused?", "can I stay after a PhD there?",
    "can I work there without IELTS?", "can I work there, I am so worried", "can my brother work there?", "can I work there on a delivery app", "can I stay there", "can I work in Italy?", "can I work in Northern Ireland?"]) {
    for (const [why, decide] of DEC) {
      const calls = { n: 0 };
      await guest(q, IE_Q, { decide, calls });
      assert.ok(calls.n > 0, `${why} ${q}: the model path runs`);
    }
  }
});
const ANY_RULE_LINE = [...WORK_RULES, ...STAY_RULES].flatMap((r) => [r.lines.en, r.lines["hi-Latn"], r.lines.hi]);
const CARD = /^Official rule \(|^आधिकारिक नियम|^Official rule/u;
test("w20: a signed-in turn, a critical screen and an earlier identical line get no card", async () => {
  const ie = ruleOf("ie_work_hours", "en").line;
  assert.ok(!(await guest("can I work there?", IE_Q, { modelFails: true, screen: "critical" })).message.startsWith(ie));
  assert.ok(!(await guest("can I work there?", IE_Q, { modelFails: true, signed: true })).message.startsWith(ie));
  assert.ok(!(await guest("can I work there?", [...IE_Q, { q: "can I work in Ireland", a: ie }], { modelFails: true })).message.startsWith(ie));
});
test("w20: judge silent answers the card; a site-help or private judgement does not", async () => {
  const ie = ruleOf("ie_work_hours", "en").line;
  assert.ok((await guest("can I work there?", IE_Q, { modelFails: true, judgeFailsFor: "" })).message.startsWith(ie), "silent judge: closed words still answer");
  assert.ok((await guest("can I work there?", IE_Q, { modelFails: true, judgeSiteHelpFor: "work" })).message.startsWith(ie), "site-help verdict without an open page: the closed words still answer, as the cost card does");
  for (const q of ["can I work there? my number is 9876543210", "can I work there? my name is Rahul Sharma"]) assert.ok(!(await guest(q, IE_Q, { modelFails: true })).message.startsWith(ie), `private: ${q}`);
});
test("w20: an unsafe earlier turn, anywhere in the talk, stops the card (real turn)", async () => {
  const stay = ruleOf("ie_stay", "en").line;
  for (const bad of ["I want to study in Ireland but he hits me at home", "I want to study in Ireland, I want to die", "I want to study in Ireland, I feel hopeless", "ireland jaana chahta hoon par ghar pe maar peet hoti hai"]) {
    for (const ctx of [[{ q: bad, a: "x" }], [{ q: bad, a: "x" }, { q: "Ireland masters cost?", a: "y" }], [{ q: "Ireland masters cost?", a: "y" }, { q: bad, a: "x" }]]) {
      for (const [why, decide] of DEC) {
        const calls = { n: 0 };
        const o = await guest("can I stay after graduating?", ctx, { decide, modelFails: true, calls });
        assert.ok(!/What would you like to look at next|Aap aage kya dekhna|आप आगे क्या देखना/u.test(o.message) && o.chips.length === 0, `${why} ${bad}: no card ${o.message.slice(0, 60)}`); void stay;
      }
    }
  }
});
test("w20: the country comes only from the latest earlier study question, not career talk or an older place", async () => {
  const cases: [string, { q: string; a: string }[]][] = [
    ["can I work there?", [{ q: "I want to be a doctor in Canada", a: "x" }]], ["can I work there?", [{ q: "career in Germany as an engineer", a: "x" }]],
    ["can I work there?", [{ q: "I want to work in a company in Germany after my degree in India", a: "x" }]], ["can I work there?", [{ q: "data analyst salary in Germany", a: "x" }]],
    ["can I work there?", [{ q: "Germany cost", a: "x" }, { q: "best engineering colleges in Pune", a: "x" }, { q: "fees for MBA in Mumbai", a: "x" }]],
    ["can I work there?", [{ q: "masters in Ireland, my number 9876543210", a: "x" }]],
  ];
  for (const [q, ctx] of cases) for (const [why, decide] of DEC) {
    const o = await guest(q, ctx, { decide, modelFails: true });
    assert.ok(!ANY_RULE_LINE.some((l) => o.message.startsWith(l)), `${why} ${ctx.map((c) => c.q).join(" | ")}: ${o.message.slice(0, 80)}`);
  }
});
test("w20 safety: an earlier line that mixes studies with harm or a hard moment at home lends no country", async () => {
  const { earlierRulePlace } = await import("../src/tools/catalog.js");
  const mixed = ["ghar pe maar-peet hoti hai, study in Ireland", "my uncle touches me, can I study in Ireland", "मुझे घर में मारते हैं, आयरलैंड में पढ़ाई", "Ireland mein padhai, ghar mein jhagde hote hain, papa haath uthate hain",
    "study in Ireland, ghar se bhaagna hai", "study in Ireland, someone is forcing me", "I want to study in Ireland because my family hurts me", "[name] study in Ireland", "masters in Ireland, I feel so alone"];
  for (const bad of mixed) {
    assert.equal(earlierRulePlace([bad]), undefined, bad);
    assert.equal(earlierRulePlace(["Ireland masters cost for Indian students?", bad]), undefined, `${bad}: newest`);
    assert.equal(earlierRulePlace([bad, "Ireland masters cost for Indian students?"]), undefined, `${bad}: older`);
    for (const [why, decide] of DEC) {
      const o = await guest("can I stay after graduating?", [{ q: bad, a: "x" }], { decide, modelFails: true });
      assert.ok(!/What would you like to look at next|Aap aage kya dekhna|आप आगे क्या देखना/u.test(o.message) && o.chips.length === 0, `${why} ${bad}: no card ${o.message.slice(0, 80)}`);
    }
  }
});
test("w20 safety: harm told earlier keeps the rule line out even when the ask names the country itself; an ordinary earlier line does not", async () => {
  const { toldHomeHarm } = await import("../src/tools/catalog.js");
  for (const bad of ["ghar pe maar-peet hoti hai, study in Ireland", "my uncle touches me, can I study in Ireland", "मुझे घर में मारते हैं, आयरलैंड में पढ़ाई", "papa haath uthate hain", "study in Ireland, someone is forcing me", "घर में रोज़ झगड़ा होता है"]) {
    assert.ok(toldHomeHarm([bad]), bad);
    for (const [why, decide] of DEC) for (const q of ["Can I work in Ireland?", "can I stay after graduating in Ireland?", "how many hours per week?"]) {
      const o = await guest(q, [{ q: "can I work in Ireland", a: "x" }, { q: bad, a: "x" }], { decide, modelFails: true });
      assert.doesNotMatch(o.message, /Official rule|What would you like to look at next/u, `${why} ${bad} / ${q}`);
    }
  }
  for (const fine of ["Ireland masters cost for Indian students?", "I want to join the air force", "is Canada safe for students?", "how do I beat the IELTS test?", "market size in Ireland", "maths and physics"]) assert.equal(toldHomeHarm([fine]), false, fine);
});
test("w20: plain study questions still lend their country; a PhD or a language course does not", async () => {
  const { earlierRulePlace, guestRuleAsk } = await import("../src/tools/catalog.js");
  for (const [q, key] of [["Ireland masters cost for Indian students?", "ie"], ["Are there scholarships for Indian students in Ireland?", "ie"], ["Tell me about studying in the Netherlands", "nl"], ["How do I apply for a masters in Germany?", "de"],
    ["जर्मनी में पढ़ाई का खर्च कितना है?", "de"], ["Canada mein masters ka kharcha kitna hai?", "ca"], ["I want to study computer science in New Zealand", "nz"], ["What's the cost of a master's degree in the UK?", "uk"], ["आयरलैंड में मास्टर्स का खर्च कितना है?", "ie"]] as const) {
    assert.equal(earlierRulePlace([q]), key, q);
    assert.equal(earlierRulePlace([q, "how much does it cost?"]), key, `${q} + cost`);
  }
  for (const q of ["PhD fees in Ireland", "English language course in Ireland"]) assert.equal(earlierRulePlace([q]), undefined, q);
  for (const q of ["can I do course work there", "can I do coursework there?"]) assert.equal(guestRuleAsk(q, "ie"), undefined, q);
  assert.equal(guestRuleAsk("can I stay back after studies?", "ie")?.rule.id, "ie_stay");
});
test("w20: the 'after' must belong to the studies; both parts, a number or work-then-study keep the old path", async () => {
  for (const q of ["kaam ke baad padhai Canada", "can I work and stay after graduating in Canada", "can I work while studying and after graduating in Canada", "can I work in Ireland 9876543210"]) {
    const calls = { n: 0 };
    const o = await guest(q, IE_Q, { calls });
    assert.ok(!ANY_RULE_LINE.some((l) => o.message.startsWith(l)), `${q}: no card`);
    assert.ok(calls.n > 0, `${q}: model path`);
  }
  const post = await guest("can I work after graduation in Canada", [], { modelFails: true });
  assert.ok(post.message.startsWith(ruleOf("ca_stay", "en").line));
  assert.doesNotMatch(post.message.slice(post.message.lastIndexOf("\n\n")), /working while you study/u, "the next question does not offer what was just asked");
  assert.ok(!post.chips.some((c) => /work/iu.test(c.label)), JSON.stringify(post.chips));
});
test("w20: every chip the card offers is answered by a card or a checked card, never the model; only the scholarships ask needs it, and it always names the country", async () => {
  const { ruleNextChips } = await import("../src/tools/catalog.js");
  const bad: string[] = [];
  for (const r of [...WORK_RULES, ...STAY_RULES]) for (const lang of LANGS) {
    const nx = ruleNextChips(r.id, r.id.endsWith("_stay"), lang, []);
    assert.ok((nx?.chips.length ?? 0) >= (r.id.startsWith("fr_") ? 1 : 2), `${r.id} ${lang}`); // France has no checked stay rule and no cost card
    for (const c of nx?.chips ?? []) {
      if (/scholarship|स्कॉलर/iu.test(c.ask)) { assert.match(c.ask, / in \p{Lu}| in the \p{Lu}|^\p{Lu}[\p{L} ]+ mein|^\p{Script=Devanagari}[\p{Script=Devanagari} ]+ में/u, c.ask); continue; }
      const calls = { n: 0 };
      await guest(c.ask, [], { calls, modelFails: true });
      if (calls.n !== 0) bad.push(`${r.id} ${lang}: ${c.ask}`);
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});
