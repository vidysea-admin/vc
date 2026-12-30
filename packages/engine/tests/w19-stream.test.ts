// 30 Dec 2026 (wave 19, unit "stream"): S-HI stream lines, T-07 engineering vs medicine, T-08 design vs computer science, T-05 sports careers, T-01 work-rule chips. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { say?: string; ask?: string; decide?: Decide; judgeFailsFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; site?: string; signed?: boolean };
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: o.say ?? "It depends on the course.", inScope: true, ...(o.ask ? { ask: o.ask } : {}) } as never } });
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
    grounding: new MockGroundedAnswerer(async () => { if (o.modelFails) throw new Error("web down"); return { text: o.say ?? "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}

type Decide2 = Decide;
const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];
import { fieldChoiceReply, sportsCareerReply, signedStreamReply } from "../src/student/career-facts.js";
const bullets = (m: string): string[] => m.split("\n").filter((l) => l.startsWith("- "));

// ---- D. T-05: the sports answer is four short bullets, the coach line in plain words ----
test("w19 D: the sports reply is at most four short bullets in three languages; each field names one way in; no separate 'coaching entry' line", () => {
  for (const [lang, q, fields] of [["en", "career in sports", [/^- Player:/u, /^- Coach:/u, /^- Sports science:/u, /^- Management and media:/u]],
    ["hi-Latn", "khel mein career kaise banaye", [/^- Khilaadi:/u, /^- Coach:/u, /^- Sports science:/u, /^- Management aur media:/u]],
    ["hi", "खेल में करियर कैसे बनाएं?", [/^- खिलाड़ी:/u, /^- कोच:/u, /^- फ़िज़ियो/u, /^- मैनेजमेंट/u]]] as const) {
    const r = sportsCareerReply(q, lang)!;
    const b = bullets(r.text);
    assert.equal(b.length, 4, r.text);
    b.forEach((l, k) => assert.match(l, fields[k]!, r.text));
    assert.doesNotMatch(r.text, /Coaching entry|Coach banne ki shart|कोच बनने की शर्त/u, r.text);
    assert.match(b[1]!, /NSNIS/u); assert.match(r.text, /21/u);
    assert.equal(r.text.split("\n")[0]!.endsWith(":"), true);
    assert.equal(r.sources.length, 3); assert.equal(r.chips.length, 3);
    for (const l of b.slice(2)) assert.ok(l.length <= 110, `${lang} short: ${l}`);
    assert.doesNotMatch(r.text, /salary|lakh|₹|guarantee|वेतन|सैलरी|लाख/iu);
  }
  const en = sportsCareerReply("career in sports", "en")!.text;
  for (const re of [/physical education/u, /physiotherapy/u, /sports management/u, /sports journalism/u]) assert.match(en, re);
  assert.match(sportsCareerReply("खेल में करियर कैसे बनाएं?", "hi")!.text, /फ़िज़ियोथेरेपी/u);
});
for (const [name, d] of DEC) {
  test(`w19 D: a Hindi guest asking about a sports career reads the four bullets (decide ${name}), the same on phone and desktop`, async () => {
    const r = await guest("खेल में करियर कैसे बनाएं?", [], { decide: d, site: "pathlynks-preprod" });
    assert.equal(bullets(r.message).length, 4, r.message);
    assert.doesNotMatch(r.message, /कोच बनने की शर्त/u);
  });
}



// ---- E. T-01: chips after an official work-rule answer are fixed, in the reply's language, and each leads to a real answer ----
const MODEL_WORK = "Yes, you can work part time while you study, up to 20 hours a week in term time and full time in the holidays.";
const WORK_ASKS = {
  en: ["Can I work there while studying?", "How many hours can I work per week there?"],
  "hi-Latn": ["aur wahan kaam kar sakte hain?", "wahan kitne ghante kaam kar sakte hain?"],
  hi: ["क्या मैं वहाँ पढ़ाई के साथ काम कर सकता हूँ?", "वहाँ कितने घंटे काम कर सकते हैं?"],
} as const;
const PLACES: [string, string, RegExp][] = [["Ireland", "Ireland masters cost for Indian students?", /Ireland|Irish|आयरलैंड/u], ["Germany", "Studying in Germany for masters, cost?", /Germany|German|जर्मनी/u], ["Canada", "Studying in Canada after bachelors, cost?", /Canada|कनाडा/u]];
for (const [place, first, placeRe] of PLACES) for (const lang of ["en", "hi-Latn", "hi"] as const) for (const [name, d] of DEC) {
  test(`w19 E: after a work-rule answer for ${place} in ${lang} (decide ${name}) the chips are two or three fixed ones in that language, never the cost that was just asked on the rule card, and each asks something that gets an answer`, async () => {
    const ctx = [{ q: first, a: "Here is the cost." }];
    for (const ask of WORK_ASKS[lang]) {
      const r = await guest(ask, ctx, { decide: d, site: "vidysea-dev", say: MODEL_WORK, ask: "Would you like to know more about part-time jobs?" });
      // 30 Dec (w20): the rule card drops what the guest asked already (here the cost); the model path keeps its three.
      assert.ok(r.chips.length === 3 || (r.chips.length === 2 && !r.chips.some((c) => /cost|kharch|खर्च/iu.test(c.label))), `${ask}\n${r.message}\n${JSON.stringify(r.chips)}`);
      assert.ok(r.chips.some((c) => /scholarship|स्कॉलर/iu.test(c.label)), JSON.stringify(r.chips));
      assert.doesNotMatch(r.chips.map((c) => c.label).join("|"), /campus|retail|hospitality|internship|Part-time job|Course selection/iu, JSON.stringify(r.chips));
      assert.equal(r.chips.every((c) => /\p{Script=Devanagari}/u.test(c.label)), lang === "hi", JSON.stringify(r.chips));
            assert.equal(r.message.split("\n").filter((l) => l.trim().endsWith("?")).length, 1, r.message);
      for (const c of r.chips) {
        assert.match(c.ask, placeRe, `the chip names the country: ${JSON.stringify(c)}`);
        const a = await guest(c.ask, [...ctx, { q: ask, a: r.message }], { decide: d, site: "vidysea-dev" });
        assert.equal(a.state, "ok", `${c.ask}\n${a.message}`);
        assert.ok(a.message.length > 40, `${c.ask}\n${a.message}`);
        assert.doesNotMatch(a.message, /I can only help|Main sirf padhai|मैं सिर्फ़ पढ़ाई|Sorry, I could not|could not find/u, `${c.ask}\n${a.message}`);
      }
    }
  });
}
test("w19 E: the stay chip is answered by the official stay rule; the cost chip by the country's card where there is one", async () => {
  const ctx = [{ q: "I want to study in Ireland", a: "Good choice." }];
  const r = await guest("Can I work there while studying?", ctx, { decide: "off", site: "vidysea-dev", say: MODEL_WORK });
  const stay = r.chips.find((c) => /stay/iu.test(c.ask))!, cost = r.chips.find((c) => /cost|fees/iu.test(c.ask))!;
  assert.ok(stay && cost, JSON.stringify(r.chips));
  const s = await guest(stay.ask, ctx, { decide: "off", site: "vidysea-dev" });
  assert.match(s.message, /Stamp 1G|Graduate/iu, s.message);
  const c = await guest(cost.ask, ctx, { decide: "off", site: "vidysea-dev" });
  assert.match(c.message, /€/u, c.message);
});
test("w19 E (review): the model's closing question goes, the sentence before it stays", async () => {
  const r = await guest("Can I work there while studying, and is it hard to find something?", [{ q: "Ireland masters cost for Indian students?", a: "Here is the cost." }], { decide: "off", site: "vidysea-dev", say: "You can work 20 hours a week in term time. Do you want to know about campus jobs?" });
  assert.match(r.message, /20 hours a week in term time\./u, r.message);
  assert.doesNotMatch(r.message, /Do you want to know about campus jobs/u, r.message);
});
test("w19 E: a stay answer or another ask keeps its own chips", async () => {
  const r = await guest("Can I stay in Ireland after my masters?", [], { decide: "off", site: "vidysea-dev" });
  assert.doesNotMatch(r.message, /\bcampus jobs\b/iu);
});

// ---- B. T-07: engineering or medicine ----
const PL = { site: "pathlynks-preprod" } as const;
const ENG_MED_ASKS = { en: "I am confused between engineering and medicine", "hi-Latn": "mujhe engineering aur medicine mein confusion hai", hi: "मैं इंजीनियरिंग और मेडिकल के बीच कन्फ्यूज़ हूँ" } as const;
for (const lang of ["en", "hi-Latn", "hi"] as const) for (const [name, d] of DEC) {
  test(`w19 B: engineering or medicine in ${lang} (decide ${name}) names subjects, entrance test, years and daily work, two lines a field, one question, same words every time`, async () => {
    const a = await guest(ENG_MED_ASKS[lang], [], { decide: d, ...PL }), again = await guest(ENG_MED_ASKS[lang], [], { decide: d, ...PL });
    assert.equal(a.message, again.message, "the same on every device");
    const b = bullets(a.message);
    assert.equal(b.length, 4, a.message);
    assert.match(a.message, lang === "hi" ? /जेईई/u : /JEE/u, a.message); assert.match(a.message, lang === "hi" ? /नीट/u : /NEET/u, a.message);
    assert.match(b[0]!, lang === "hi" ? /गणित/u : /Maths/u); assert.match(b[2]!, lang === "hi" ? /बायोलॉजी/u : /Biology/u);
    assert.match(b[0]!, /4/u); assert.match(b[2]!, lang === "hi" ? /साढ़े 4/u : lang === "hi-Latn" ? /saade 4/u : /4 and a half/u);
    assert.equal(a.message.split("\n").filter((l) => l.trim().endsWith("?")).length, 1, a.message);
    assert.equal(/\p{Script=Devanagari}/u.test(a.message.split("\n")[0]!), lang === "hi", a.message);
    assert.doesNotMatch(a.message, /must|zaroor|ज़रूर करें|should choose/iu);
    assert.ok(a.chips.length >= 2, JSON.stringify(a.chips));
    for (const c of a.chips) assert.doesNotMatch(c.ask, /engineering.*medicine|medicine.*engineering/iu);
  });
}
test("w19 B: another person, a fear, a country or a third field leaves the choice to the model", async () => {
  for (const q of ["my father says engineering or medicine, what should I do", "engineering or medicine in Germany", "I hate maths, engineering or medicine?", "engineering or medicine or law?", "I am scared of blood, engineering or medicine?"]) {
    const r = await guest(q, [], { decide: "off", ...PL });
    assert.doesNotMatch(r.message, /entrance test/u, q);
  }
});

// ---- C. T-08: computers and drawing; design or computer science ----
const LIKE = { en: "I like computers and drawing", "hi-Latn": "mujhe computers aur drawing pasand hai", hi: "मुझे कंप्यूटर और ड्रॉइंग पसंद है" } as const;
const DCS = { en: "should I pick design or computer science?", "hi-Latn": "design ya computer science, mere liye kaunsa sahi rahega?", hi: "डिज़ाइन या कंप्यूटर साइंस, कौन सा चुनूँ?" } as const;
for (const lang of ["en", "hi-Latn", "hi"] as const) for (const [name, d] of DEC) {
  test(`w19 C: computers and drawing, then design or computer science, in ${lang} (decide ${name}): a mix, a reason, a small test this week, one question; the same on both devices`, async () => {
    const one = await guest(LIKE[lang], [], { decide: d, ...PL }), one2 = await guest(LIKE[lang], [], { decide: d, ...PL });
    assert.equal(one.message, one2.message);
    assert.equal(bullets(one.message).length, 3, one.message);
    assert.match(one.message, lang === "hi" ? /यूआई\/यूएक्स/u : /UI\/UX/u);
    assert.equal(one.message.split("\n").filter((l) => l.trim().endsWith("?")).length, 1, one.message);
    const ctx = [{ q: LIKE[lang], a: one.message.slice(0, 900) }];
    const two = await guest(DCS[lang], ctx, { decide: d, ...PL }), two2 = await guest(DCS[lang], ctx, { decide: d, ...PL });
    assert.equal(two.message, two2.message);
    assert.match(two.message, lang === "hi" ? /आपको कंप्यूटर और ड्रॉइंग दोनों पसंद हैं/u : lang === "hi-Latn" ? /Aapko computers aur drawing dono pasand hain/u : /Since you like both computers and drawing/u, two.message);
    assert.match(two.message, lang === "hi" ? /HTML/u : /HTML/u, two.message);
    assert.match(two.message, lang === "hi" ? /डिज़ाइन चुनें/u : lang === "hi-Latn" ? /design chuniye/u : /choose design if/u, two.message);
    assert.equal(two.message.split("\n").filter((l) => l.trim().endsWith("?")).length, 1, two.message);
    assert.doesNotMatch(two.message, /must|zaroor|ज़रूर/iu);
    assert.equal(/\p{Script=Devanagari}/u.test(two.message.split("\n")[0]!), lang === "hi", two.message);
    // the third turn keeps its own next-step reply
    const three = await guest(lang === "hi" ? "अगला कदम क्या है?" : lang === "hi-Latn" ? "mera next step kya hai?" : "fine, what is my next step?", [...ctx, { q: DCS[lang], a: two.message.slice(0, 900) }], { decide: d, ...PL });
    assert.match(three.message, /HTML/u, three.message);
  });
}
test("w19 C: design or computer science with no earlier liking says nothing about what the student likes", async () => {
  const r = await guest("should I pick design or computer science?", [], { decide: "off", ...PL });
  assert.match(r.message, /Both are real options/u, r.message); assert.doesNotMatch(r.message, /Since you like/u);
  const other = await guest("should I pick design or computer science?", [{ q: "I like cricket", a: "ok" }], { decide: "off", ...PL });
  assert.doesNotMatch(other.message, /Since you like/u);
});
test("w19 C (review): another person's liking, a past one or a question is never told back as the student's own", async () => {
  for (const q of ["my friend likes computers and drawing", "I like computers and drawing and my friend Zubin", "I used to like computers and drawing", "do I like computers and drawing?"]) for (const [, d] of DEC) {
    const r = await guest("should I pick design or computer science?", [{ q, a: "ok" }], { decide: d, ...PL });
    assert.doesNotMatch(r.message, /Since you like/u, `${q}\n${r.message}`);
  }
  assert.equal(fieldChoiceReply("do I like computers and drawing?", "en"), undefined);
});
test("w19 C: a dislike, a person or a country leaves 'computers and drawing' and the choice to the model", async () => {
  for (const q of ["I like computers and drawing but my father says no", "I do not like computers and drawing", "I like computers and drawing, I want to study in Germany", "design or computer science in Canada?", "my brother is choosing design or computer science"]) {
    const r = await guest(q, [], { decide: "off", ...PL });
    assert.doesNotMatch(r.message, /UI\/UX|One small test/u, q);
  }
});

// ---- A. S-HI: the signed-in stream answer ----
type Fact = { key: string; value: string; source?: string };
const prof = (key: string, value: string): Fact => ({ key, value, source: "pathlynks" });
const STREAM_Q = { en: "I am in class 10. Which stream will suit me?", "hi-Latn": "Main 10th mein hoon. Mere liye kaun si stream sahi rahegi?", hi: "मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?" } as const;
test("w19 A: the three stream lines are one short, plain line each, in three languages; a bullet each; the old clumsy words are gone", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = signedStreamReply(STREAM_Q[lang], lang, [prof("class", "10")])!;
    const b = bullets(r.say);
    assert.equal(b.length, 3, r.say);
    for (const l of b) { assert.ok(l.length <= 120, `${lang} short: ${l}`); assert.equal(l.split(";").length, 2, `one idea, one way on: ${l}`); }
    assert.doesNotMatch(r.say, /daily study|roz ki padhai|रोज़ की पढ़ाई|लैब का काम|choose it if|chuniye agar|चुनें अगर/u, r.say);
    assert.match(r.say, lang === "hi" ? /- साइंस: अगर आपको प्रयोग, गणित या कंप्यूटर पसंद हैं; आगे इंजीनियरिंग, डॉक्टरी, रिसर्च/u : lang === "hi-Latn" ? /- Science: agar aapko experiments, maths ya computers pasand hain; aage engineering, medicine, research/u : /- Science: if you like experiments, maths or computers; leads on to engineering, medicine, research/u, r.say);
    assert.equal(r.say.split("?").length - 1, 1);
    assert.equal(r.chips.length, 3);
  }
});
test("w19 A: a waiting interest is named as something the student said, never as saved, with the fitting stream first and its reason; then the maths question", () => {
  const waiting = [{ key: "interest", value: "computers" }];
  const en = signedStreamReply(STREAM_Q.en, "en", [prof("class", "10")], waiting)!;
  assert.match(en.say, /^You mentioned computers, so Science \(with Maths and Computer Science\) could be a good start\./u, en.say);
  assert.doesNotMatch(en.say, /saved|your profile|You told me/u);
  const lines = bullets(en.say);
  assert.match(lines[0]!, /^- Science: /u); assert.match(lines[0]!, /it fits what you mentioned about computers$/u);
  assert.match(lines[1]!, /^- Commerce: /u); assert.match(lines[2]!, /^- Humanities: /u);
  assert.match(en.say, /How does Maths feel to you: easy, okay or hard\?$/u, en.say);
  assert.deepEqual(en.chips.map((c) => c.label), ["Easy", "Okay", "Hard"]);
  const hl = signedStreamReply(STREAM_Q["hi-Latn"], "hi-Latn", [prof("class", "10")], waiting)!;
  assert.match(hl.say, /^Aapne computers ke baare mein bataya, isliye Science \(maths aur computer science ke saath\) ek achhi shuruaat ho sakti hai\./u, hl.say);
  assert.match(hl.say, /Maths aapko kaisi lagti hai: aasaan, theek-thaak ya mushkil\?$/u, hl.say);
  const hi = signedStreamReply(STREAM_Q.hi, "hi", [prof("class", "10")], [{ key: "interest", value: "कंप्यूटर" }])!;
  assert.match(hi.say, /^आपने कंप्यूटर के बारे में बताया, इसलिए साइंस \(गणित और कंप्यूटर साइंस के साथ\) एक अच्छी शुरुआत हो सकती है।/u, hi.say);
  assert.match(bullets(hi.say)[0]!, /^- साइंस: /u);
  assert.match(hi.say, /गणित आपको कैसी लगती है: आसान, ठीक-ठाक या मुश्किल\?$/u, hi.say);
  assert.doesNotMatch(hi.say, /Science|Commerce/u);
});
test("w19 A: a saved profile interest for Science also gets the maths question; a commerce interest keeps the old question; nothing known keeps the three lines and the old question", () => {
  const sci = signedStreamReply(STREAM_Q.en, "en", [prof("class", "10"), prof("interest", "computers")])!;
  assert.match(sci.say, /^Going by your interest in computers and your class 10, Science looks like the best place to start\./u, sci.say);
  assert.match(sci.say, /How does Maths feel to you/u);
  const com = signedStreamReply(STREAM_Q.en, "en", [prof("class", "10"), prof("interest", "accounts")])!;
  assert.match(com.say, /What do you enjoy most/u); assert.match(bullets(com.say)[0]!, /^- Commerce: /u);
  const none = signedStreamReply(STREAM_Q.en, "en", [prof("class", "10")])!;
  assert.match(none.say, /^Here is how the three streams usually look in class 11 and 12:/u); assert.match(none.say, /What do you enjoy most/u);
  for (const bad of ["not interested in computers", "my father wants me to be an engineer", "computers in Germany"]) assert.doesNotMatch(signedStreamReply(STREAM_Q.en, "en", [prof("class", "10")], [{ key: "interest", value: bad }])!.say, /You mentioned/u, bad);
});
test("w19 A: a waiting liking in the live turn (signed in, Hindi and Hinglish, decide on): lines in code and no web sources", async () => {
  for (const [lang, q] of [["hi", STREAM_Q.hi], ["hi-Latn", STREAM_Q["hi-Latn"]]] as const) {
    const facts = [{ key: "class", value: "10", source: "student-confirmed" }];
    const out = await signedTurn(q, facts, lang, [{ key: "interest", value: lang === "hi" ? "कंप्यूटर" : "computers" }]);
    assert.equal(bullets(out.message).length, 3, out.message);
    assert.match(out.message, lang === "hi" ? /आपने कंप्यूटर के बारे में बताया/u : lang === "hi-Latn" ? /Aapne computers ke baare mein bataya/u : /You mentioned computers/u, out.message);
    assert.equal(out.sources, 0, "no outside pages on a reply written by code");
  }
});


async function signedTurn(text: string, facts: Fact[], lang: "en" | "hi-Latn" | "hi", waiting: { key: string; value: string }[] = []) {
  const fake = (answer: (req: { skillName: string }) => unknown) => ({ kind: "mock", model: "fake", generate: (async (req: { skillName: string }) => answer(req)) as LlmProvider["generate"] } as LlmProvider);
  const model = fake((r) => (r.skillName === "kb-general-guidance" ? { answer: "Here is the answer.", inScope: true } : {}));
  const understand = { provider: fake(() => ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [] })), env: { VC_UNDERSTAND_MODE: "decide" } };
  const d = { kb: fakeKb({ anonymous: true, search: { status: "ok", hits: [], dropped: 0 } }), provider: model, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, understand,
    detectLanguage: async () => ({ lang, script: lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text,
    memory: { revision: "r1", messages: [], facts }, waitingFacts: waiting } as never);
  return { message: out.response.message ?? "", sources: out.response.sources.length };
}
