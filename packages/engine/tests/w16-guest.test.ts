// 30 Dec (w16 X3): checked guest replies without a model call. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean; screen?: "critical"; modelText?: string; webText?: string; webSources?: { url: string; title: string }[] };
type Out = { message: string; json: string; state: string; chips: string[]; sources: string[]; counts: Record<string, number>; webQs: string[]; response: Awaited<ReturnType<typeof runStudentTurn>>["response"] };
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const counts: Record<string, number> = { judge: 0, model: 0, web: 0, kb: 0, screen: 0 };
  const webQs: string[] = [];
  const kbBase = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const kb = new Proxy(kbBase, { get: (t, k, r) => { const v = Reflect.get(t, k, r); return typeof v === "function" ? (...a: unknown[]) => { counts.kb!++; return (v as (...x: unknown[]) => unknown).apply(t, a); } : v; } });
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: o.modelText ?? "It depends on the course.", inScope: true } as never } });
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
    grounding: new MockGroundedAnswerer(async (r) => { counts.web!++; webQs.push(JSON.stringify(r).slice(0, 600)); if (o.modelFails) throw new Error("web down"); return { text: o.webText ?? "Tuition varies by university.", sources: (o.webSources ?? []).map((s, i) => ({ id: `w${i}`, kind: "web", ...s })) as never }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", json: JSON.stringify(r), state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), counts, webQs, response: r };
}
const chipsOf = (ui: unknown): string[] => (JSON.stringify(ui ?? []).match(/"component":"Chips","items":(\[[^\]]*\])/u) ? (JSON.parse(/"component":"Chips","items":(\[[^\]]*\])/u.exec(JSON.stringify(ui))![1]!) as { label: string }[]).map((c) => c.label) : []);

import { careerListTopic, careerWorkTopic, guestFixedReply, streamGuide, labelledCareers, fixedListItems } from "../src/student/career-facts.js";
import { isForumSource } from "../src/student/classify.js";

const TOOLS = "\n\nYou can also";
/** What the next question carries as the earlier answer: the shown text without the tool lines. */
const said = (o: Out): string => o.message.split("\n\n").slice(0, 2).join("\n\n");
const lines = (m: string): string[] => m.split("\n").filter((l) => l.startsWith("- "));
const noCalls = (o: Out, why: string): void => { assert.equal(o.counts.model, 0, `${why}: model`); assert.equal(o.counts.web, 0, `${why}: web`); assert.equal(o.counts.kb, 0, `${why}: kb`); assert.equal(o.counts.screen, 1, `${why}: the crisis screen still runs`); };
const PL = "pathlynks-preprod" as const, VD = "vidysea-dev" as const;

// ---- 1: the stream guide for computers ----
test("w16 1: which stream after 10th if I like computers: four lines (science, commerce, arts, diploma), one question, the chips and the page cards stay, no model call", async () => {
  for (const [text, lang] of [["Which stream should I choose after 10th if I like computers?", "en"], ["10th ke baad kaunsi stream lu agar computers pasand hai", "hi-Latn"], ["मुझे कंप्यूटर पसंद है, 10वीं के बाद कौन सी स्ट्रीम?", "hi"]] as const) {
    const o = await guest(text, { partner: PL });
    const own = said(o);
    assert.equal(lines(own).length, 4, `${text}: ${own}`);
    assert.equal((own.match(/\?/gu) ?? []).length, 1, "one question");
    assert.match(own, lang === "en" ? /What do you enjoy most about it\?/u : lang === "hl" || lang === "hi-Latn" ? /Aapko ismein sabse zyada kya pasand hai\?/u : /आपको इसमें सबसे ज़्यादा क्या पसंद है\?/u, own);
    assert.match(lines(own)[0]!, lang === "hi" ? /पीसीएम/u : /PCM/u);
    assert.match(lines(own)[1]!, lang === "hi" ? /कॉमर्स/u : /Commerce/u);
    assert.match(lines(own)[2]!, lang === "hi" ? /आर्ट्स/u : /Arts/u);
    assert.match(lines(own)[3]!, lang === "hi" ? /लेटरल एंट्री/u : /lateral entry/u);
    assert.equal(/[\u0900-\u097F]/u.test(own), lang === "hi", own);
    assert.equal(o.chips.length, 3, o.json);
    assert.match(o.message, /Career Discovery Quiz|करियर खोज क्विज़/u, "the page card stays");
    assert.ok(o.sources.some((u) => u.startsWith("https://cbseacademic.nic.in/")) && o.sources.some((u) => u.startsWith("https://www.aicte.gov.in/")), o.sources.join());
    noCalls(o, text);
    assert.doesNotMatch(own, /guarantee|you must|only way/iu);
  }
});
test("w16 1: the stream guide is for the bare computers ask only; other likings and direct asks keep their old reply", () => {
  const fresh = { told: false, asked: false };
  for (const q of ["Which stream should I choose if I like maths?", "Which stream should I choose if I like biology?", "Which stream should I choose after 10th if I like computers? Just tell me", "Compare the streams, I like computers", "Which stream is good after 10th?", "Which stream should I choose if I like computers and drawing?"])
    assert.equal(streamGuide(q, fresh, "en"), undefined, q);
  assert.equal(streamGuide("Which stream should I choose if I like computers?", { told: true, asked: false }, "en"), undefined);
  assert.ok(streamGuide("Which stream should I choose if I like computers?", fresh, "en"));
});
test("w16 1: a crisis turn never gets the stream guide", async () => {
  const o = await guest("Which stream should I choose after 10th if I like computers?", { partner: PL, screen: "critical" });
  assert.doesNotMatch(o.message, /PCM/u);
  assert.equal(o.state, "escalated");
});

// ---- 2, 4, 6: the three careers lists ----
const LISTS = [
  { q: "Which careers are good for someone who likes economics?", hl: "economics se kaun se careers achhe hain, mujhe economics pasand hai", hi: "मुझे अर्थशास्त्र पसंद है, कौन से करियर अच्छे हैं?", names: ["Economist / policy analyst", "Financial analyst", "Actuary", "Data analyst / market researcher"], chips: ["Economist", "Financial analyst", "Actuary"], src: ["https://upsc.gov.in/", "https://www.actuariesindia.org/"], second: /\(about financial analyst\)/u },
  { q: "I like drawing, what careers can I choose?", hl: "mujhe drawing pasand hai, kaun se careers chun sakta hoon", hi: "मुझे ड्रॉइंग पसंद है, कौन से करियर चुन सकता हूँ?", names: ["Graphic designer", "Animator", "Fine artist", "Architect"], chips: ["Graphic designer", "Animator", "Fine artist"], src: ["https://admissions.nid.edu/", "https://www.nata.in/"], second: /\(about animator\)/u },
  { q: "Which careers are good for someone who likes maths?", hl: "mujhe maths pasand hai, kaun se careers achhe hain", hi: "मुझे गणित पसंद है, कौन से करियर अच्छे हैं?", names: ["Data scientist", "Actuary", "Software engineer", "Financial analyst"], chips: ["Data scientist", "Actuary", "Software engineer"], src: ["https://www.actuariesindia.org/"], second: /\(about actuary\)/u },
] as const;
test("w16 2/4/6: each careers list has four named lines with what, study and entry, the chips in the same order, its pages, and no model, web or library call, in three languages", async () => {
  for (const L of LISTS) for (const [text, lang] of [[L.q, "en"], [L.hl, "hi-Latn"], [L.hi, "hi"]] as const) for (const partner of [PL, VD]) {
    const o = await guest(text, { partner, modelText: "Some careers.", webText: "Some careers." });
    const own = said(o), ls = lines(own);
    assert.equal(ls.length, 4, `${text}: ${own}`);
    if (lang === "en") L.names.forEach((n, i) => assert.ok(ls[i]!.startsWith(`- ${n}: `), `${n} in ${ls[i]}`));
    for (const l of ls) assert.match(l, lang === "en" ? /; study: / : lang === "hi-Latn" ? /; padhai: / : /; पढ़ाई: /u, l);
    assert.equal((own.match(/\?/gu) ?? []).length, 1, own);
    assert.equal(/[\u0900-\u097F]/u.test(own), lang === "hi", own);
    if (lang === "en") assert.deepEqual(o.chips.slice(0, 3), L.chips, o.json);
    assert.ok(o.chips.length >= 3);
    for (const u of L.src) assert.ok(o.sources.some((x) => x.startsWith(u)), `${text}: ${u} in ${o.sources}`);
    assert.doesNotMatch(o.sources.join(), /stackexchange|actuatorseducation/u);
    const fixed = guestFixedReply(text, lang)!;
    assert.ok(fixed.text.length + fixed.ask.length <= 1000, `fits the context a follow-up carries: ${fixed.text.length + fixed.ask.length}`);
    noCalls(o, text);
    // the same words on both devices
    if (partner === VD) assert.equal(own, said(await guest(text, { partner: PL })).replace(/^/u, ""), "same on both sites");
  }
});
test("w16 2/4/6: a list with a country, a second subject, a number or more words goes the normal way", () => {
  for (const q of ["Which careers are good for someone who likes economics in Germany?", "I like drawing and maths, what careers can I choose?", "I like drawing, what careers can I choose after 10th?", "Which careers are good for someone who likes economics and earns well?",
    "I like drawing, which careers pay more than 5 lakh?", "I like singing, what careers can I choose?", "mujhe drawing pasand hai lekin parents nahi maante, kaun se careers"])
    assert.equal(careerListTopic(q), undefined, q);
  assert.equal(guestFixedReply("I like drawing, what careers can I choose?", "en")!.chips.length, 4);
});
test("w16 2/4/6: after a list, 'tell me more about the second one' names that career, and 'which takes the least years' is the table's answer with the same pages on both sites", async () => {
  for (const L of LISTS) {
    const first = await guest(L.q, { partner: PL });
    const context = [{ q: L.q, a: said(first) }];
    assert.ok(fixedListItems(said(first)).length === 4, said(first));
    const labelled = labelledCareers(said(first));
    assert.ok(labelled.length >= 2, labelled.join());
    for (const partner of [PL, VD]) {
      const second = await guest("tell me more about the second one", { partner, context, webText: "A career.", modelText: "A career." });
      assert.ok(second.webQs.join().match(L.second) !== null || second.counts.web === 0, `${L.q}: ${second.webQs.join()}`);
      assert.match(second.webQs.join() + second.message, L.second, `${L.q}`);
    }
  }
  const maths = LISTS[2]; const first = await guest(maths.q, { partner: PL });
  const years = [];
  for (const partner of [PL, VD]) for (const modelText of ["Data scientists need about 4 years.", "Software takes 2 years.", ""]) {
    const o = await guest("Which of these takes the least years of study?", { partner, context: [{ q: maths.q, a: said(first) }], modelText: modelText || "x", webText: modelText || "x", ...(modelText === "" ? { modelFails: true } : {}) });
    noCalls(o, "years");
    assert.match(o.message, /Software engineer: 3 to 4 years/u, o.message);
    assert.match(o.message, /Financial analyst: 3 years/u);
    assert.match(o.message, /Data scientist: 4 years/u);
    assert.match(o.message, /Actuary: 5 to 8 years/u);
    assert.ok(o.sources.some((u) => u === "https://www.actuariesindia.org/actuarial-credentials"), o.sources.join());
    years.push(o.message + "|" + o.sources.join());
  }
  assert.equal(new Set(years).size, 1, "the same words and pages on both devices, whatever the model said");
});

test("w16 review: the years question after any of the lists names all of its careers, in the three languages, and 'which is the hardest' carries them all", async () => {
  for (const [q, a, ask, names] of [
    ["Which careers are good for someone who likes economics?", "", "which of these needs the least years?", [/Economist: 5 years/u, /Financial analyst: 3 years/u, /Actuary: 5 to 8/u, /Data analyst: 3 years/u]],
    ["Mujhe economics pasand hai, kaunse career acche hain?", "", "inme se sabse kam saal kisme lagte hain?", [/Economist: 5 saal/u, /Financial analyst: 3 saal/u, /Actuary: /u, /Data analyst: 3 saal/u]],
    ["मुझे अर्थशास्त्र पसंद है, कौन से करियर अच्छे हैं?", "", "इनमें से कौन सा सबसे कम साल में होता है?", [/Economist: 5 साल/u, /Financial analyst: 3 साल/u, /Actuary: /u, /Data analyst: 3 साल/u]],
  ] as const) {
    void a;
    const first = await guest(q, { partner: PL });
    assert.equal(fixedListItems(said(first)).length, 4, said(first));
    const o = await guest(ask, { partner: PL, context: [{ q, a: said(first).slice(0, 1000) }], modelText: "x", webText: "x" });
    noCalls(o, ask);
    for (const n of names) assert.match(o.message, n, `${ask}: ${o.message}`);
  }
  const q = "Which careers are good for someone who likes economics?"; const first = await guest(q, { partner: PL });
  const hard = await guest("Which of these is the hardest?", { partner: PL, context: [{ q, a: said(first) }], webText: "Actuary is the hardest." });
  for (const n of ["economist", "financial analyst", "actuary", "data analyst"]) assert.ok(hard.webQs.join().toLowerCase().includes(n), `${n}: ${hard.webQs.join().slice(0, 400)}`);
});

// ---- 3: what an actuary / a data scientist does ----
test("w16 3: what does an actuary / a data scientist do: a checked day-in-the-work reply, the same on both devices, no model call, no coaching site", async () => {
  for (const [text, lang, who] of [["What does an actuary do?", "en", "actuary"], ["What does a data scientist do?", "en", "ds"], ["actuary kya kaam karta hai", "hi-Latn", "actuary"], ["data scientist kya karta hai?", "hi-Latn", "ds"], ["एक्चुअरी क्या काम करता है?", "hi", "actuary"], ["डेटा साइंटिस्ट क्या करता है", "hi", "ds"]] as const) {
    const outs: string[] = [];
    for (const partner of [PL, VD]) {
      const o = await guest(text, { partner, modelText: "It depends.", webText: "Actuaries earn well.", webSources: [{ url: "https://actuatorseducation.com/x", title: "Actuators Education" }] });
      const own = said(o);
      assert.equal(lines(own).length, 2, own);
      assert.equal((own.match(/\?/gu) ?? []).length, 1, own);
      assert.equal(/[\u0900-\u097F]/u.test(own), lang === "hi", own);
      assert.doesNotMatch(o.sources.join(), /actuatorseducation/u);
      if (who === "actuary") { assert.ok(o.sources.some((u) => u === "https://www.actuariesindia.org/what-does-actuaries-do"), o.sources.join()); assert.match(own, /13/u); }
      else assert.doesNotMatch(o.sources.join(), /actuariesindia/u);
      assert.doesNotMatch(own, /Does spending your day building models/u);
      noCalls(o, text);
      outs.push(own);
    }
    assert.equal(outs[0], outs[1], "same words on both devices");
  }
  for (const q of ["What does an actuary do in Germany?", "What does an actuary earn?", "What does a data scientist do at Google?", "Tell me about actuaries"]) assert.equal(careerWorkTopic(q), undefined, q);
});

// ---- 5: sports as short lines ----
test("w16 5: the sports reply is short lines that start with a name, at most about twenty-five words each, one opening and one question, in three languages", () => {
  for (const [q, lang] of [["How do I make a career in sports?", "en"], ["sports mein career kaise banaye", "hi-Latn"], ["खेल में करियर कैसे बनाएं?", "hi"]] as const) {
    const r = guestFixedReply(q, lang)!;
    const all = r.text.split("\n");
    assert.ok(!all[0]!.startsWith("- ") && !all[0]!.includes(":\n"), "one opening");
    const ls = lines(r.text);
    assert.ok(ls.length >= 4, r.text);
    for (const l of ls) { assert.match(l, /^- [^:]{2,50}: /u, l); assert.ok(l.split(/\s+/u).length <= 26, `${l.split(/\s+/u).length} words: ${l}`); }
    assert.equal((r.text + r.ask).match(/\?/gu)!.length, 1);
    assert.ok(r.text.length + r.ask.length <= 1000, `fits the carried context: ${r.text.length + r.ask.length}`);
    assert.equal(r.sources.length, 3);
  }
  const hi = guestFixedReply("खेल में करियर कैसे बनाएं?", "hi")!.text;
  for (const k of ["- खिलाड़ी:", "- कोच:", "- फ़िज़ियो / फिज़िकल एजुकेशन:", "- मैनेजमेंट / मीडिया:", "भारतीय खेल प्राधिकरण (SAI)", "(NSNIS)"]) assert.ok(hi.includes(k), k);
});

// ---- 8: forum, Q&A and coaching-ad pages are never a source ----
test("w16 8: Stack Exchange, Q&A forums and coaching-ad sites are no source; with none left the general-information answer shows", async () => {
  for (const url of ["https://ux.stackexchange.com/questions/1/x", "https://stackoverflow.com/q/1", "https://www.quora.com/x", "https://www.reddit.com/r/x", "https://byjus.com/x", "https://vedantu.com/x", "https://www.toppr.com/x", "https://unacademy.com/x"])
    assert.equal(isForumSource({ url, title: "page" }), true, url);
  for (const url of ["https://www.cbse.gov.in/x", "https://nid.edu/x", "https://stackexchangeless.org/x", "https://allen.gov.in/x", "https://www.actuariesindia.org/x"]) assert.equal(isForumSource({ url, title: "page" }), false, url);
  for (const partner of [PL, VD]) {
    const o = await guest("I like computers and drawing", { partner, webText: "Try a small project.", webSources: [{ url: "https://ux.stackexchange.com/questions/1/x", title: "ux.stackexchange.com" }, { url: "https://www.vedantu.com/x", title: "vedantu.com" }] });
    assert.doesNotMatch(o.sources.join(), /stackexchange|vedantu/u, o.json);
  }
});

// ---- 7: science or commerce says how strong the maths must be ----
test("w16 7: a plain science-or-commerce choice carries one checked line on maths, whatever the model said", async () => {
  for (const [text, lang] of [["Mujhe science lu ya commerce? maths theek-thaak hai", "hi-Latn"], ["Should I take science or commerce?", "en"], ["मुझे साइंस लूँ या कॉमर्स?", "hi"]] as const) for (const modelText of lang === "hi" ? ["साइंस आपके लिए ठीक हो सकता है। कॉमर्स भी अच्छा है।", "दोनों अच्छे विकल्प हैं, यह आपकी पसंद पर निर्भर है।"] : ["Science may suit you. Commerce is also fine.", "Both are good options, it depends on what you like."]) {
    const o = await guest(text, { partner: PL, modelText, webText: modelText });
    assert.match(o.message, lang === "en" ? /On maths: science with PCM means maths every day and JEE tests it/u : lang === "hi" ? /गणित के बारे में: पीसीएम/u : /Maths ke baare mein: PCM/u, `${text}: ${o.message}`);
    assert.equal((o.message.match(/On maths:|Maths ke baare mein:|गणित के बारे में:/gu) ?? []).length, 1);
    assert.doesNotMatch(o.message, /guarantee|you must/iu);
  }
  const other = await guest("Which is better, engineering or medicine?", { partner: PL, modelText: "Both are fine.", webText: "Both are fine." });
  assert.doesNotMatch(other.message, /On maths:/u);
});
