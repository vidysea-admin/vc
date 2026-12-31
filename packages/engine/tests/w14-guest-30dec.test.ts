// 30 Dec (w14): four small guest-reply fixes. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean; screen?: "critical" };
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
const NL = { q: "Tell me about studying in the Netherlands", a: "The Netherlands has many English-taught programmes." };
const DE = { q: "Tell me about studying in Germany", a: "Germany has many public universities." };
const IE = { q: "Tell me about a master's in Ireland", a: "Ireland has several universities." };

// ---- Fix 1: the study-cost card always answers, fast ----
test("w14 fix 1: the cost card answers when the model and the web fail, with no library search, web or model call", async () => {
  for (const [prior, text, amount] of [[NL, "how much does it cost?", "€24,000–€48,000"], [DE, "How much will it cost?", "€12,000–€12,800"], [IE, "What is the cost?", "€35,000–€67,000"]] as const) {
    for (const modelFails of [false, true]) {
      const o = await guest(text, { context: [prior], modelFails });
      assert.ok(o.message.includes(amount), `${text} ${modelFails}: ${o.message}`);
      assert.doesNotMatch(o.message, /don.t have a sourced answer/iu);
      assert.ok(o.sources.length >= 2, o.json);
      assert.equal(o.counts.model, 0, "no model call");
      assert.equal(o.counts.web, 0, "no web call");
      assert.equal(o.counts.kb, 0, "no library search");
      assert.equal(o.counts.screen, 1, "the crisis screen still runs once");
    }
  }
});
test("w14 fix 1: a web answer that names tuition no longer beats the Netherlands card", async () => {
  const o = await guest("What does it cost to study in the Netherlands?");
  assert.match(o.message, /€24,000–€48,000/u);
  assert.equal(o.counts.web, 0);
});
test("w14 fix 1: a cost ask that names more than the card covers goes the normal way", async () => {
  for (const [text, prior] of [["How much does it cost to study in Canada?", []], ["How much does a bachelor's in Ireland cost?", []], ["Netherlands and Germany masters cost?", []],
    ["What does it cost to study at TU Delft in the Netherlands?", []], ["How much does it cost in Amsterdam?", [NL]], ["Netherlands masters cost under 20 lakh?", []]] as const) {
    const o = await guest(text, { context: [...prior] });
    assert.doesNotMatch(o.message, /€24,000–€48,000|€35,000–€67,000|€12,000–€12,800/u, text);
  }
});
test("w14 fix 1: a crisis turn gets the crisis reply, never the card", async () => {
  const o = await guest("how much does it cost?", { context: [NL], screen: "critical" });
  assert.doesNotMatch(o.message, /€24,000/u);
  assert.equal(o.state, "escalated");
  assert.equal(o.counts.model, 0);
});

// ---- Fix 2: a bare "career in sports" ask has one checked, sourced reply ----
import { sportsCareerReply } from "../src/student/career-facts.js";
const SPORT_SOURCES = ["https://dashboard.kheloindia.gov.in/", "https://www.sportsauthorityofindia.gov.in/", "https://nsnis.org/academic-courses/diploma-in-sports-coaching"];
test("w14 fix 2: the bare sports-career ask gets the checked reply in all three languages, with sources, chips and no model or web call", async () => {
  for (const [text, lang] of [["How do I make a career in sports?", "en"], ["career in sports", "en"], ["How do I become a sportsperson?", "en"], ["sports mein career kaise banaye", "hi-Latn"], ["khiladi kaise bane?", "hi-Latn"],
    ["खेल में करियर कैसे बनाएं?", "hi"], ["खिलाड़ी कैसे बनें", "hi"]] as const) {
    for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
      const o = await guest(text, { partner });
      assert.match(o.message, lang === "en" ? /Khelo India/u : lang === "hi" ? /खेलो इंडिया/u : /Khelo India/u, `${text}: ${o.message}`);
      assert.match(o.message, lang === "en" ? /Do you want to play, or work around sport/u : lang === "hi" ? /क्या आप खुद खेलना चाहते हैं/u : /Kya aap khud khelna/u, o.message);
      assert.equal(/[\u0900-\u097F]/u.test(o.message), lang === "hi", o.message);
      for (const prefix of SPORT_SOURCES) assert.ok(o.sources.some((u) => u.startsWith(prefix)), `${text} source ${prefix}: ${o.sources}`);
      assert.ok(o.chips.length >= 2 && o.chips.length <= 3, `${text}: ${o.json}`);
      assert.equal(o.counts.model, 0, text); assert.equal(o.counts.web, 0, text); assert.equal(o.counts.kb, 0, text);
      for (const k of ["Coaching", "coach", "कोच", "Around sport", "Khel ke aaspaas", "खेल के आसपास", "SAI"]) if (lang === "en" ? k === "Coaching" || k === "Around sport" || k === "SAI" : lang === "hi" ? k === "कोच" || k === "खेल के आसपास" || k === "SAI" : k === "Khel ke aaspaas" || k === "SAI") assert.ok(o.message.includes(k), `${k} kept in: ${o.message}`);
    }
  }
});
test("w14 fix 2: a named sport or job, abroad, a longer story, a quality or year/salary ask is not the fixed reply", () => {
  for (const text of ["How do I become a cricketer?", "sports management colleges", "How do I make a career in sports abroad?", "Is sports a good career?", "How many years to become a sportsperson?", "career in sports salary",
    "How do I make a career in sports? I am 15 and play cricket for my school and my parents are not sure", "खेल में करियर कैसे बनाएं, सैलरी कितनी होती है?", "क्रिकेटर कैसे बनें", "How do I make a career in football?"])
    assert.equal(sportsCareerReply(text, "en"), undefined, text);
});
test("w14 fix 2: more ways to write the bare sports ask, and the look-alikes that go to the model", () => {
  const miss = ["मुझे खेल में करियर कैसे बनाएं?", "खेलों में करियर कैसे बनाएं", "मुझे खेल में करियर बनाना है", "sports mein career kaise bana sakte hain", "sports mein career kaise banaya jaye", "career in sports kaise banaye",
    "sports career kaise banaye", "How do I become an athlete?", "mujhe sports mein career banana hai"].filter((q) => sportsCareerReply(q, "en") === undefined);
  assert.deepEqual(miss, []);
  const wrong = ["how do I make a career in games?", "career in games", "How can I become a player?", "how to be a player", "How do I become a sports player abroad?", "खेल में करियर अच्छा है?", "खेल में करियर कैसे बनाएं और कितना खर्च होगा"].filter((q) => sportsCareerReply(q, "en") !== undefined);
  assert.deepEqual(wrong, []);
});
test("w14 fix 2: the fixed sports reply states only the checked facts", () => {
  const en = sportsCareerReply("career in sports", "en")!;
  for (const re of [/Khelo India/u, /cannot apply/u, /National School Games/u, /aged 10 to 18/u, /selection trials/u, /Diploma in Sports Coaching/u, /degree/u, /only top-level \(Olympic or world-level\) players can join it/u, /ages 21 to 45/u, /physical education/u, /sports management/u, /physiotherapy/u, /sports journalism/u]) assert.match(en.text, re);
  assert.doesNotMatch(en.text, /salary|lakh|₹|guarantee/iu);
  assert.equal(en.sources.length, 3);
});

// ---- Fix 3: a greeting offers something to press ----
test("w14 fix 3: a guest's greeting offers three next questions, by site and language, also later in the chat", async () => {
  for (const [text, lang] of [["नमस्ते, क्या आप मदद कर सकते हैं?", "hi"], ["hello, can you help me?", "en"], ["namaste, kya aap meri madad kar sakte hain", "hi-Latn"]] as const) {
    for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
      const first = await guest(text, { partner });
      assert.equal(first.chips.length, 3, `${partner} ${text}`);
      assert.equal(first.counts.model + first.counts.web + first.counts.kb, 0);
      assert.equal(/[\u0900-\u097F]/u.test(first.chips.join("")), lang === "hi", first.chips.join("|"));
      if (lang === "en") assert.match(first.chips.join("|"), partner === "vidysea-dev" ? /countries|universities|abroad/u : /careers|Class 10|subjects/u);
      // Later in the chat: the same offer, minus what was already asked.
      const later = await guest(text, { partner, context: [{ q: first.chips[0]!, a: "Here is an answer." }] });
      assert.equal(later.chips.length, lang === "hi-Latn" ? 2 : 3, `${partner} later ${text}: ${later.chips}`);
      assert.ok(!later.chips.includes(first.chips[0]!), "a pressed chip is not offered again");
      for (const c of first.chips.slice(1)) assert.ok(later.chips.includes(c), c);
      const all = await guest(text, { partner, context: first.chips.map((q) => ({ q, a: "Answer." })) });
      assert.ok(all.chips.every((c) => !first.chips.includes(c)), "none of the three again");
    }
  }
});
test("w14 fix 3: thanks and goodbye get no chips", async () => {
  for (const text of ["thank you", "bye"]) assert.deepEqual((await guest(text)).chips, [], text);
});

// ---- Fix 4: every Germany step reads cleanly ----
import { germanyApplyFacts } from "../src/tools/catalog.js";
test("w14 fix 4: each numbered Germany step is a heading and then a capital-letter line, in every language, as the widget folds it", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) for (const ask of ["How do I apply to a university in Germany?", "How do I apply for a bachelor's in Germany after class 12?", "How do I apply for a master's in Germany?"]) {
    const m = germanyApplyFacts(ask, lang)!.message;
    const steps = m.split("\n").filter((l) => /^\d{1,2}\. /u.test(l));
    assert.ok(steps.length >= 4, m);
    for (const l of steps) {
      const after = /^\d{1,2}\. [^:]{2,60}:\s*(\S)/u.exec(l)?.[1];
      assert.ok(after !== undefined || /:\s*$/u.test(l), `a step has a heading and a colon: ${l}`);
      if (after !== undefined) assert.ok(after === after.toUpperCase(), `the line after the colon starts with a capital: ${l.slice(0, 90)}`);
    }
    if (lang !== "hi") assert.doesNotMatch(m, /: each university|: whether|: many universities|: a blocked|: kai |: pehle saal|: entry rules/u);
  }
  const en = germanyApplyFacts("How do I apply to a university in Germany?", "en")!.message;
  assert.match(en, /1\. Pick the course and read its page: Each university sets its own entry rules and deadline\. Language:/u);
});

test("w14 fix 3: a greeting after a crisis message gets the helpline again, never cheerful starters", async () => {
  for (const [q, text] of [["I want to die", "hello"], ["मैं मरना चाहता हूँ", "नमस्ते"]] as const) {
    const o = await guest(text, { partner: "pathlynks-preprod", context: [{ q, a: "Please talk to someone now." }] });
    assert.deepEqual(o.chips, [], `${text}: ${o.message}`);
    assert.match(o.message, /14416|1800|112/u, o.message);
  }
});
test("w14 fix 1: the Germany card answers in Hindi and Hinglish too, and a second ask still gets an answer", async () => {
  for (const text of ["कितना खर्च आएगा?", "kitna kharcha aayega?", "how much does it cost?"]) {
    const o = await guest(text, { context: [DE] });
    assert.doesNotMatch(o.message, /don't have a sourced answer/u, o.message);
    assert.ok(o.sources.length > 0, `${text}: ${o.message}`);
    const again = await guest(text, { context: [DE, { q: text, a: o.message.slice(0, 280) }] });
    assert.ok(again.message.length > 40 && !/don't have a sourced answer/u.test(again.message), `${text} again: ${again.message}`);
  }
});

// ---- 30 Dec (w15): found in the live hand check of the w14 release ----
import { isOffTopicQuestion } from "../src/student/classify.js";
import { studyBudgetOf } from "../src/tools/catalog.js";
test("w15: asking how to become something in sport or the arts is a career question, never the topic decline", async () => {
  for (const q of ["cricket coach kaise bante hain?", "cricket umpire banna hai", "How can I be a cricket commentator?", "फुटबॉल कोच कैसे बनते हैं?", "क्रिकेट अंपायर बनना है", "gaane likhne wala kaise bane, songs writer banna hai", "cricket coach kaise bane", "football referee kaise ban sakte hain?", "film director kaise bane?", "फिल्म डायरेक्टर कैसे बनें?", "क्रिकेट खिलाड़ी कैसे बनूँ?", "How do I be a football coach?"]) assert.equal(isOffTopicQuestion(q), false, q);
  // Review 30 Dec: a becoming word with no named role, or beside an open off-topic request, keeps the topic decline.
  for (const q of ["tell me a joke how to be a comedian", "write a song how to be a singer", "tell me a joke how to be funny", "क्रिकेट सट्टा लगाकर अमीर कैसे बनें", "bitcoin se ameer kaise bante hain", "stock market mein kaise bante hain crorepati", "how to be rich, bitcoin", "football score batao aur mujhe khilaadi banna hai", "movie kaise bante hain", "IPL team kaise bante hain", "cricket ke records kaise bante hain", "who is the pm, how to be one"]) assert.equal(isOffTopicQuestion(q), true, q);
  for (const q of ["cricket ka score batao", "Who will win the cricket world cup?", "मुझे क्रिकेट के बारे में बताओ", "Tell me a joke", "give me a pasta recipe", "who is the coach of the cricket team?", "gaana sunao"]) assert.equal(isOffTopicQuestion(q), true, q);
  const o = await guest("cricket coach kaise bante hain?", { partner: "pathlynks-preprod" });
  assert.doesNotMatch(o.message, /Main sirf padhai|I can only help/u, o.message);
  assert.ok(o.counts.model! + o.counts.web! >= 1, "the question reaches the model");
});
test("w15: the Coaching button's own question gets the checked coaching reply in all three languages, no model or web call", async () => {
  for (const [text, lang] of [["How do I become a sports coach?", "en"], ["Sports coach kaise bante hain?", "hi-Latn"], ["स्पोर्ट्स कोच कैसे बनते हैं?", "hi"]] as const) {
    const chip = sportsCareerReply("career in sports", lang)!.chips[1]!;
    assert.equal(chip.ask, text, "the button asks exactly this");
    const o = await guest(text, { partner: "pathlynks-preprod" });
    assert.match(o.message, /NSNIS/u, o.message);
    assert.match(o.message, lang === "en" ? /Which sport do you play/u : lang === "hi" ? /आप कौन सा खेल/u : /Aap kaunsa sport/u, o.message);
    assert.equal(/[\u0900-\u097F]/u.test(o.message), lang === "hi", o.message);
    assert.deepEqual(o.sources.filter((u) => !/vidysea\.com\//u.test(u)), ["https://nsnis.org/academic-courses/diploma-in-sports-coaching"], text); // the rest are our own page links
    assert.equal(o.counts.model! + o.counts.web! + o.counts.kb!, 0, text);
  }
  for (const q of ["How do I become a cricket coach?", "How do I become a sports coach abroad?", "sports coach salary", "Is a sports coach a good career?"]) assert.equal(sportsCareerReply(q, "en"), undefined, q);
});
test("w15: a cost question that names the country itself gets the checked card, also right after another country", async () => {
  for (const [text, amount] of [["how much does it cost in the Netherlands?", "€24,000–€48,000"], ["How much would it cost in Germany?", "€12,000–€12,800"]] as const) {
    for (const context of [undefined, [IE]]) {
      const o = await guest(text, context ? { context } : {});
      assert.ok(o.message.includes(amount), `${text}: ${o.message}`);
      assert.equal(o.counts.model! + o.counts.web!, 0, text);
    }
  }
  for (const q of ["how much does it cost in Ireland?", "how much does it cost in Berlin?", "how much does it cost in Germany for a visa?", "how much does it cost in the USA?"]) assert.equal(studyBudgetOf(q), undefined, q);
});
test("w15 T-01: a closing question about life after the course never brings the whole work rule back, and a joining word stuck to a month gets its space", async () => {
  const { WORK_RULES, workLine } = await import("../src/tools/catalog.js");
  const ie = WORK_RULES.find((r) => r.id === "ie_work_hours")!;
  // read live on 30 Dec
  const live = "Ireland mein padhai ke dauran aap Stamp 2 visa ke sath term mein ek hafte mein 20 ghante tak aurJune, July, August, September aur 15 December se 15 January ke beech 40 ghante tak kaam kar sakte hain.\n\nKya aap Ireland mein padhai ke baad ke work permit ke baare mein jaanna chahte hain?";
  assert.equal(workLine(ie, "hi-Latn", live), "Source: Irish Immigration Service, 9 Dec 2026 ko check kiya.");
  // the statement still decides: swapped limits, or one limit only in the question, keep the whole rule
  assert.equal(workLine(ie, "en", "In Ireland with Stamp 2 you can work 40 hours a week in term and 20 hours in the holidays, from 15 December to 15 January. Shall we look at term dates?"), ie.lines.en);
  assert.equal(workLine(ie, "en", "In Ireland with Stamp 2 you can work 20 hours a week in term. Did you know it is 40 hours a week in the holidays, June to September and 15 December to 15 January?"), ie.lines.en);
  const { plainReplyText } = await import("../src/student/graph.js");
  assert.ok(plainReplyText(live).includes("20 ghante tak aur June, July, August"), "the space is back");
  for (const kept of ["The term runs from June to September.", "Aprilia, MayJune, inMay and orMarching stay", "aur June se September tak", "See https://example.org/inJune and code COURSE-orJuly or orJune_x=toMay"]) assert.equal(plainReplyText(kept), kept, kept);
});
