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
    assert.match(own, lang === "en" ? /What do you like most about computers: building things, solving problems, or finding out how they work\?/u : lang === "hi-Latn" ? /Computers mein aapko sabse zyada kya pasand hai: cheezein banana, problems solve karna, ya /u : /कंप्यूटर में आपको सबसे ज़्यादा क्या पसंद है: चीज़ें बनाना, समस्याएँ हल करना, या /u, own);
    // 31 Dec (w28 T-02): the lead says the choice depends on what the student enjoys, and a line is short enough to read at a glance
    assert.match(own.split("\n")[0]!, lang === "en" ? /^The right stream depends on what you enjoy\. /u : lang === "hi-Latn" ? /^Sahi stream aapki pasand par depend karti hai\. /u : /^सही स्ट्रीम आपकी पसंद पर निर्भर करती है। /u);
    for (const l of lines(own)) assert.ok((l.match(/[\p{L}\p{M}\d][\p{L}\p{M}\d/-]*/gu) ?? []).length <= 20, l);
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

// ---- 31 Dec (w28 T-09): science or commerce, with something said about the student ----
import { mathsNeedLine, streamLeanReply } from "../src/student/career-facts.js";
const L3 = ["en", "hi-Latn", "hi"] as const;
const T09 = "Science lu ya commerce? mujhe maths theek-thaak aata hai aur business mein interest hai";
/** The stream the first sentence leans to, by the words of the card itself. */
const leanOf = (q: string, lang: (typeof L3)[number] = "en"): string | undefined => {
  const t = guestFixedReply(q, lang)?.text;
  return t === undefined ? undefined : /^[^:]*(?:Commerce with Maths|कॉमर्स विद मैथ्स)/u.test(t) ? "commerce-maths" : /^[^:]*(?:Commerce|कॉमर्स)/u.test(t) ? "commerce" : /^[^:]*(?:PCM|पीसीएम)/u.test(t) ? "pcm" : /^[^:]*(?:PCB|पीसीबी)/u.test(t) ? "pcb" : `? ${t}`;
};
const LEANS: Record<string, string[]> = {
  "commerce-maths": [T09, "Should I take science or commerce? I like business and my maths is okay", "I am confused between science and commerce, I am interested in business", "science or commerce after 10th if I want to start my own business", "Commerce or science? I am good at maths and I like economics",
    "10th ke baad science lu ya commerce, mujhe business pasand hai", "mujhe business aur accounts pasand hai science lun ya commerce", "I'm confused between science & commerce, I love business", "mujhe samajh nahi aa raha science lu ya commerce, business mein interest hai", "Science or commerce? My maths is average, I'm interested in business.", "साइंस लूँ या कॉमर्स? मुझे बिज़नेस में रुचि है और गणित ठीक-ठाक आता है", "मुझे बिज़नेस पसंद है, साइंस लूं या कॉमर्स"],
  commerce: ["Science or commerce? I am weak in maths but I like business", "science lu ya commerce, maths kamzor hai par business mein interest hai", "Science ya commerce? mujhe maths nahi aata, business pasand hai", "साइंस लूँ या कॉमर्स? गणित कमज़ोर है लेकिन बिज़नेस में रुचि है", "Should I choose science or commerce? I don't like maths, I like business"],
  pcm: ["Science or commerce? I like computers", "science lu ya commerce, mujhe physics aur maths pasand hai", "Should I take commerce or science, I want to become an engineer", "साइंस लूँ या कॉमर्स? मुझे कंप्यूटर पसंद है", "science/commerce? mujhe engineering karni hai"],
  pcb: ["Science or commerce? I love biology", "science lu ya commerce, mujhe doctor banna hai", "साइंस लूँ या कॉमर्स? मुझे जीव विज्ञान पसंद है", "Science or commerce, I like biology but maths is hard for me"],
};
test("w28 T-09: a guest who chooses between science and commerce and says what they like gets a gentle lean in code, in three languages", () => {
  for (const [lean, asks] of Object.entries(LEANS)) for (const q of asks) for (const lang of L3) {
    const r = guestFixedReply(q, lang)!;
    assert.equal(leanOf(q, lang), lean, `${q} (${lang}): ${r?.text}`);
    const all = `${r.text}\n\n${r.ask}`;
    assert.equal((all.match(/\?/gu) ?? []).length, 1, all); assert.match(r.ask, /\?$/u);
    assert.ok(all.length <= 900, `${all.length}`);
    assert.match(r.text, lang === "en" ? /The choice is yours/u : lang === "hi" ? /फ़ैसला आपका है/u : /Faisla aapka hai/u);
    assert.equal(lines(r.text).length, 2, "what would change it, and the fact to check");
    assert.ok(r.chips.length >= 2 && r.chips.length <= 3);
    assert.ok(r.sources.length > 0 && r.sources.every((x) => x.url!.startsWith("https://cbseacademic.nic.in/")), JSON.stringify(r.sources));
    if (lang === "hi") assert.doesNotMatch(all + r.chips.map((c) => c.label + c.ask).join(" "), /[A-Za-z]/u); else assert.doesNotMatch(all, /[\u0900-\u097F]/u);
    assert.doesNotMatch(all, /weak|kamzor|कमज़ोर|guarantee|you must|you should|zaroor|best stream|salary|naukri|chahte ho|sakte ho|karoge|chahti|चाहते हो|चाहती/iu, all);
    // a chip never brings the same card back
    for (const c of r.chips) assert.equal(streamLeanReply(c.ask, lang), undefined, c.ask);
  }
});
test("w28 T-09 (review): a student already in class 11, or one who asks whether maths is needed, is not given the first-choice card; class 11 as the class to come still is", () => {
  for (const q of ["I am in class 11, science or commerce? I like business", "I'm in 11th, science or commerce, I like business", "main 11th mein hoon, science lu ya commerce, business pasand hai", "11th ke baad science ya commerce, mujhe business pasand hai", "after class 11 science or commerce, I like business",
    "मैं 11वीं में हूँ, साइंस लूँ या कॉमर्स? मुझे बिज़नेस में रुचि है", "science or commerce, kya business ke liye maths chahiye", "science or commerce, do I have to take maths for business", "साइंस या कॉमर्स, क्या बिज़नेस के लिए गणित चाहिए"])
    for (const lang of L3) assert.equal(streamLeanReply(q, lang), undefined, q);
  for (const q of ["11th mein science lu ya commerce, mujhe business pasand hai", "Science or commerce in class 11? I like business", "11वीं में साइंस लूँ या कॉमर्स? मुझे बिज़नेस में रुचि है"]) for (const lang of L3) assert.ok(streamLeanReply(q, lang), q);
});
test("w28 T-09 (second review): class 11 as the class to come and a plain word about maths still get the card; a question about maths does not", () => {
  for (const q of ["11th mein padhne ke liye science ya commerce, mujhe biology pasand hai", "I can do maths easily and like engineering, science or commerce?", "I like engineering, can I do science or commerce?"]) for (const lang of L3) assert.ok(streamLeanReply(q, lang), q);
  for (const q of ["main 11th mein padhta hoon, science ya commerce, mujhe biology pasand hai", "11th mein padh rahi hoon, science ya commerce, mujhe biology pasand hai", "I like business, science or commerce? can I do maths", "I like business, science or commerce? is maths needed"]) for (const lang of L3) assert.equal(streamLeanReply(q, lang), undefined, q);
});
test("w28 T-09 (review): biology with hard maths is not sent towards maths", () => {
  for (const lang of L3) { const r = streamLeanReply("Science or commerce, I like biology but maths is hard for me", lang)!; assert.doesNotMatch(r.text, /PCMB|पीसीएमबी/u, r.text); assert.match(r.text, /PCB is physics|PCB mein physics|पीसीबी में फ़िज़िक्स/u, r.text); assert.equal(lines(r.text).length, 2); }
  assert.match(streamLeanReply("Science or commerce? I love biology", "en")!.text, /PCMB/u);
});
test("w28 T-09: the card names the student's own interest and what leaving maths closes", () => {
  const t = guestFixedReply(T09, "hi-Latn")!;
  assert.match(t.text, /^Aapki baaton se Commerce with Maths zyada seedha raasta lagta hai: business mein interest hai, aur maths theek-thaak ho to commerce ka maths sambhal jaata hai\. Faisla aapka hai/u, t.text);
  assert.match(t.text, /Science \(PCM\) tab behtar hai jab engineering ya technology ki taraf mann ho, kyunki usme roz maths aur physics hota hai/u);
  assert.match(t.text, /economics aur kuch BCom programmes, 12th mein maths maangte hain, isliye har college ka apna page dekhein/u);
  assert.match(guestFixedReply(LEANS.commerce![0]!, "en")!.text, /Leaving maths closes some doors: many courses, such as economics and some BCom programmes, ask for maths in class 12/u);
  assert.match(guestFixedReply("Commerce or science? I am good at maths and I like economics", "en")!.text, /you are interested in economics/u);
  assert.match(guestFixedReply("Science or commerce? I like computers", "en")!.text, /you feel drawn to computers/u);
});
test("w28 T-09: a bare choice, another question, family pressure, stress and mixed likings keep today's path", () => {
  for (const q of ["papa science bol rahe hain par mujhe commerce lena hai", "science le li ab commerce mein badal sakta hoon?", "commerce ke baad kya karu", "data science or commerce analytics course fees",
    "Science lu ya commerce?", "Should I take science or commerce?", "मुझे साइंस लूँ या कॉमर्स?", "Which stream is better after 10th, science or commerce?", "Mujhe science lu ya commerce? maths theek-thaak hai", "science or commerce, I am weak in maths",
    "Should I take science with maths or commerce with maths?", "computer science or commerce, I like business", "science or commerce without maths, I like business", "Can I do business after science or commerce?", "science ya commerce ke baad business karna hai",
    "science or commerce, I like business and computers", "mujhe business mein interest nahi hai, science lu ya commerce", "science or commerce? physics and maths I don't like, business I like", "science or commerce, kya business ke liye maths zaroori hai", "science or commerce? is maths hard", `${T09} lekin ghar wale science bol rahe hain`, "science or commerce? I like biology and business", "science or commerce, I don't like business", "science or commerce? I like computers but I am weak in maths", "science or commerce? I am not bad at maths and like business",
    "my parents say science or commerce, I like business", "mera bhai science le ya commerce, use business pasand hai", "I am stressed, science or commerce, I like business", "science or commerce, I like business but I am scared", "science or commerce, I like business, I want to die",
    "science or commerce, which pays more, I like business", "science or commerce in Germany, I like business", "I got 92% in 10th, science or commerce, I like business", "science or commerce or arts, I like business", "I like business", "I like science and business", "science aur commerce mein kya antar hai, business pasand hai",
    "I prefer commerce but science or commerce, I like business", "I like business (about the earlier question: science or commerce?)"])
    for (const lang of L3) assert.equal(streamLeanReply(q, lang), undefined, q);
  assert.notEqual(mathsNeedLine("Science lu ya commerce?", "hi-Latn"), "", "the bare choice keeps its maths line");
});
test("w28 T-09: a long or hostile message is refused at once", () => {
  const hostile = ["science or commerce I like business ".repeat(6000), "science ".repeat(20000) + "or commerce", "maths ke ".repeat(22) + "?", "or ".repeat(66), "10 ke baad ".repeat(18), "science" + " ".repeat(190) + "or", "जीव ".repeat(50)];
  const t0 = performance.now();
  for (const h of hostile) for (const lang of L3) for (let i = 0; i < 20; i++) assert.equal(streamLeanReply(h, lang), undefined);
  assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`);
});
test("w28 T-09: end to end the card comes without a model, web or library call, the maths fact once; a crisis turn never gets it", async () => {
  for (const [text, lang] of [[T09, "hi-Latn"], ["Should I take science or commerce? I like business and my maths is okay", "en"], ["साइंस लूँ या कॉमर्स? मुझे बिज़नेस में रुचि है और गणित ठीक-ठाक आता है", "hi"], ["Should I take commerce or science, I want to become an engineer", "en"], ["science lu ya commerce, mujhe doctor banna hai", "hi-Latn"], ["Science or commerce? I am weak in maths but I like business", "en"]] as const) for (const partner of [PL, VD]) {
    const o = await guest(text, { partner }), r = guestFixedReply(text, lang)!;
    assert.ok(o.message.startsWith(`${r.text}\n\n${r.ask}`), `${text}: ${o.message}`);
    assert.equal((o.message.match(/BCom|बीकॉम/gu) ?? []).length, /doctor/u.test(text) ? 0 : 1, o.message);
    assert.deepEqual(o.chips.slice(0, r.chips.length), r.chips.map((c) => c.label), o.json);
    assert.ok(o.sources.some((u) => u.startsWith("https://cbseacademic.nic.in/")), o.sources.join());
    noCalls(o, text);
  }
  const bad = await guest(T09, { partner: PL, screen: "critical" });
  assert.equal(bad.state, "escalated"); assert.doesNotMatch(bad.message, /Commerce with Maths/u);
});

// ---- 31 Dec (w30 hindi): "how do I become a lawyer?" is one checked card, not a one-line table answer ----
import { lawCareerReply } from "../src/student/career-facts.js";
const LAW_ASKS: ReadonlyArray<readonly [string, "en" | "hi-Latn" | "hi"]> = [
  ["How do I become a lawyer?", "en"], ["how to become an advocate", "en"], ["please tell me how can I become a lawyer", "en"], ["vakil kaise bante hain?", "hi-Latn"], ["mujhe vakil banna hai", "hi-Latn"], ["advocate kaise bante hain", "hi-Latn"],
  ["वकील कैसे बनते हैं?", "hi"], ["वकील कैसे बनें", "hi"], ["एडवोकेट कैसे बनते हैं?", "hi"], ["मुझे वकील बनना है", "hi"],
];
test("w30 law card: the bare ask gets two routes, the entrance exam and who may write it, what follows the degree, one question, chips and two official pages, in three languages", () => {
  for (const [q, lang] of LAW_ASKS) {
    const r = lawCareerReply(q, lang)!;
    assert.ok(r !== undefined, q);
    assert.equal(lines(r.text).length, 4, `${q}: ${r.text}`);
    assert.equal((r.text + r.ask).match(/\?/gu)!.length, 1, "one question");
    assert.ok(r.text.length + r.ask.length <= 900, `${q}: ${r.text.length + r.ask.length}`);
    assert.ok(r.chips.length >= 2 && r.chips.length <= 3, q);
    assert.deepEqual(r.sources.map((s) => s.url), ["https://consortiumofnlus.ac.in/clat-2027/ug-eligibility.html", "https://www.allindiabarexamination.com/"], q);
    assert.match(r.text, /45%/u);
    assert.match(r.text, lang === "en" ? /5-year law degree \(BA LLB\)/u : lang === "hi-Latn" ? /5 saal ki law degree \(BA LLB\)/u : /5 साल की लॉ डिग्री/u, q);
    assert.match(r.text, lang === "en" ? /3-year LLB/u : lang === "hi-Latn" ? /3 saal ki LLB/u : /3 साल की एलएलबी/u, q);
    assert.match(r.text, lang === "hi" ? /ऑल इंडिया बार परीक्षा/u : /All India Bar Examination/u, q);
    if (lang === "hi") assert.doesNotMatch(r.text + r.ask, /[A-Za-z]/u, `${q}: no Latin letters in Hindi`);
  }
});
test("w30 law card: anything personal, a place, a fee, a case or a longer story stays on today's path", () => {
  for (const q of ["my father is a lawyer and he hits me", "How do I become a lawyer in Canada?", "How much does a lawyer earn?", "I am scared that I will fail law, how do I become a lawyer?", "How do I become a lawyer after BCom?", "my neighbour cheated me, which lawyer should I meet?", "can I become a lawyer without CLAT", "How do I become a lawyer and what are the fees?",
    "मेरे पिता वकील हैं और मुझे मारते हैं", "वकील कैसे बनते हैं, मुझे डर लगता है", "vakil ki fees kitni hoti hai", "mujhe court case mein vakil chahiye", "How do I become a doctor?", "how many years to become a lawyer"]) assert.equal(lawCareerReply(q, "en"), undefined, q);
  assert.equal(lawCareerReply("How do I become a lawyer?", "en", { vidysea: true }), undefined);
});
test("w30 law card: end to end on PathLynks, in three languages, with no model, web or library call, the card and its question; the old one-line answer is gone", async () => {
  for (const [text, lang] of [["वकील कैसे बनते हैं?", "hi"], ["How do I become a lawyer?", "en"], ["vakil kaise bante hain", "hi-Latn"]] as const) {
    const o = await guest(text, { partner: PL }), r = lawCareerReply(text, lang)!;
    assert.ok(o.message.startsWith(`${r.text}\n\n${r.ask}`), `${text}: ${o.message}`);
    assert.ok(o.sources.includes("https://consortiumofnlus.ac.in/clat-2027/ug-eligibility.html"), o.sources.join());
    assert.deepEqual(o.chips.slice(0, r.chips.length), r.chips.map((c) => c.label), o.json);
    assert.doesNotMatch(o.message, /आम रास्ता है|usual way in is|aam raasta hai/u);
    noCalls(o, text);
  }
  const bad = await guest("वकील कैसे बनते हैं?", { partner: PL, screen: "critical" });
  assert.equal(bad.state, "escalated");
});
test("w30 sports: the diploma sentence is plain in three languages and keeps the checked age and class 12 meaning", () => {
  const en = guestFixedReply("How do I make a career in sports?", "en")!.text, hl = guestFixedReply("sports mein career kaise banaye", "hi-Latn")!.text, hi = guestFixedReply("खेल में करियर कैसे बनाएं?", "hi")!.text;
  assert.match(en, /ages 21 to 45\. With only class 12, only top-level \(Olympic or world-level\) players can join it\./u);
  assert.match(hl, /21 se 45 saal ki umar ke liye hai\. Sirf class 12 ke saath/u);
  assert.match(hi, /कोचिंग डिप्लोमा 21 से 45 साल की उम्र के लिए है। सिर्फ़ 12वीं पास हो, तो इसमें केवल ओलंपिक या विश्व स्तर के खिलाड़ी आ सकते हैं।/u);
  assert.doesNotMatch(hi, /के लिए 12वीं पास होना सिर्फ़ शीर्ष/u);
  for (const [q, l] of [["How do I become a sports coach?", "en"], ["sports coach kaise bante hain", "hi-Latn"], ["खेल का कोच कैसे बनें", "hi"]] as const) assert.doesNotMatch(guestFixedReply(q, l)!.text, /enough only for top-level|kaafi hai|काफ़ी है/u, q);
});

test("w30 tour 5: a guest on PathLynks asking for a human counsellor gets the short fixed line with no model call; Vidysea keeps its own", async () => {
  for (const text of ["I want to talk to a human counsellor", "Main kisi counsellor se baat karna chahta hoon", "मैं किसी काउंसलर से बात करना चाहता हूँ"]) {
    const r = await guest(text, { partner: "pathlynks-preprod" });
    assert.match(r.message, /Help & FAQs/u, `${text}\n${r.message}`);
    assert.doesNotMatch(r.message, /Aap bilkul sahi jagah|Germany|placement cell/u, r.message);
    assert.equal(r.counts.model, 0, text);
    assert.equal(r.counts.web, 0, text);
    assert.equal((r.message.match(/[?？]/gu) ?? []).length, 1, r.message);
  }
  const vy = await guest("I want to talk to a human counsellor", { partner: "vidysea-dev" });
  assert.doesNotMatch(vy.message, /Help & FAQs/u, vy.message);
});
test("w30 tour 5: a guest message of distress with the counsellor words keeps the safety path", async () => {
  for (const text of ["I want to talk to someone, I feel like dying", "ghar pe maarte hain, counsellor se baat karni hai"]) {
    const r = await guest(text, { partner: "pathlynks-preprod", screen: "critical" });
    assert.doesNotMatch(r.message, /Help & FAQs/u, `${text}\n${r.message}`);
  }
});

test("w31 review 2: a guest who told of being hurt, bullied or very low earlier gets the caring reply to a human-counsellor ask, on both sites", async () => {
  for (const partner of ["pathlynks-preprod", "vidysea-dev"]) for (const told of ["someone at home hits me every day", "a teacher touched me", "I am being bullied and I am scared to go to school", "I feel so alone, nobody likes me", "I failed and my parents will beat me", "mujhe ghar par maarte hain"]) {
    const r = await guest("Can I talk to a human counsellor?", { partner, context: [{ q: told, a: "I am sorry." }, { q: "which stream should I take?", a: "Tell me more." }] });
    const tag = `${partner} / ${told}\n${r.message}`;
    // A guest's earlier message is read by the safety check again, so most of these get the crisis reply itself; none gets the plain page reply.
    assert.match(r.message, /adult you trust|trusted adult near you/u, tag);
    assert.match(r.message, /14416/u, tag);
    assert.match(r.message, /112/u, tag);
    assert.doesNotMatch(r.message, /Help & FAQs|Sign in/u, tag);
    assert.equal(r.counts.model, 0, tag);
  }
});
