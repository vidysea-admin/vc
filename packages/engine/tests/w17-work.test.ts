// 30 Dec (w17 work): checked work rules for New Zealand, the Netherlands and the USA; bare work follow-ups keep the country; intake follow-ups keep the subject.
// Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { WORK_RULES, STAY_RULES, withoutSaidParagraphs, workLine, workRuleFor, workFollowRuleFor } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { context?: { q: string; a: string }[]; model?: string; web?: string; judge?: "general" | "fail"; decide?: boolean };
type Out = { message: string; state: string; sources: string[]; seen: string[] };
/** A guest turn the way the live API builds it. `seen` = every text the model, the web and the library were given. */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const seen: string[] = [];
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const search = kb.searchKb.bind(kb);
  (kb as unknown as { searchKb: (q: string) => unknown }).searchKb = (q: string) => { seen.push(q); return search(q); };
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: o.model ?? "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(JSON.stringify(req.input)); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    if (o.judge === "fail") throw new Error("judge down");
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const screenProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (r) => { seen.push(JSON.stringify(r)); return { text: o.web ?? "It varies by university.", sources: [] }; }),
    // The live site runs with the decide call on: it points at the earlier answer, and the turn carries that question behind the words.
    ...(o.decide ? { understand: { provider: { kind: "mock", model: "decide-fake", generate: async () => ({ intent: "general_question", readers: ["web"], page: "none", refersTo: "last_answer", lang: "en", move: "answer", searchText: text, countries: [], question: "", options: [], picks: [] }) }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined } } : {}),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", state: r.state, sources: r.sources.map((x) => x.url ?? ""), seen };
}
const rule = (id: string) => [...WORK_RULES, ...STAY_RULES].find((r) => r.id === id)!;

// ---- 1: the three new work rules ----
test("w17 work: New Zealand, the Netherlands and the USA have a frozen, dated, three-language rule with a government page", () => {
  for (const [id, host] of [["nz_work_hours", "immigration.govt.nz"], ["nl_work_hours", "ind.nl"], ["us_work_hours", "ice.gov"]] as const) {
    const r = rule(id);
    assert.ok(r, id);
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.lines) && Object.isFrozen(r.source), id);
    assert.equal(r.asOf, "2026-12-30");
    assert.ok(r.source.url.includes(host), r.source.url);
    for (const l of ["en", "hi-Latn", "hi"] as const) assert.ok(r.lines[l].length > 60, `${id} ${l}`);
  }
  assert.match(rule("nz_work_hours").lines.en, /25 hours/u);
  assert.match(rule("nl_work_hours").lines.en, /16 hours/u);
  assert.match(rule("nl_work_hours").lines.en, /June, July and August/u);
  assert.match(rule("nl_work_hours").lines.en, /work permit/iu);
  assert.match(rule("us_work_hours").lines.en, /20 hours/u);
});
test("w17 work: workRuleFor picks each new country, and never on a pronoun or two places", () => {
  for (const [text, id] of [["Can I work part time while studying in New Zealand?", "nz_work_hours"], ["part time job NZ for students?", "nz_work_hours"], ["Can I work while studying in the Netherlands?", "nl_work_hours"],
    ["Can I do a part-time job in the USA while studying?", "us_work_hours"], ["part time work in the US as a student", "us_work_hours"], ["Can students work in America?", "us_work_hours"],
    ["क्या अमेरिका में पढ़ाई के साथ पार्ट टाइम काम कर सकते हैं?", "us_work_hours"], ["Netherlands mein padhai ke saath part time kaam kar sakte hain?", "nl_work_hours"], ["न्यूजीलैंड में पढ़ाई के साथ काम कर सकते हैं?", "nz_work_hours"]] as const) {
    assert.equal(workRuleFor(text)?.id, id, text);
  }
  for (const text of ["Can you tell us about part time work?", "part time work in Italy while studying", "part time work in USA or Canada", "part time work in Spain"]) assert.equal(workRuleFor(text), undefined, text);
});
test("w17 work: F-10, the answer for New Zealand carries the checked rule whatever the model says", async () => {
  for (const model of ["You can work up to 25 hours a week.", "Up to 20 hours a week.", "Students can work about 15 hours a week in term."]) {
    const o = await guest("Can I work part time while studying in New Zealand?", { model, web: model });
    assert.match(o.message, /25 hours a week/u, `${model}: ${o.message}`);
    assert.ok(o.sources.some((u) => u.includes("immigration.govt.nz")), o.sources.join());
  }
});

// ---- 2: the bare follow-up keeps the country ----
const NZ_Q = { q: "Can I work part time while studying in New Zealand?", a: "Yes, students can usually work part time." };
const ASKS: [string, "en" | "hi-Latn" | "hi", string][] = [
  ["how many hours per week?", "en", "nz_work_hours"], ["kitne ghante?", "hi-Latn", "nz_work_hours"], ["कितने घंटे?", "hi", "nz_work_hours"],
  ["and in holidays?", "en", "nz_work_hours"], ["do I need a permit?", "en", "nz_work_hours"], ["chhuttiyon mein?", "hi-Latn", "nz_work_hours"], ["छुट्टियों में?", "hi", "nz_work_hours"],
  ["and after the course?", "en", "nz_stay"], ["can I stay after that?", "en", "nz_stay"],
];
test("w17 work: a bare work follow-up answers with the country's rule, with the model saying anything", async () => {
  for (const [text, lang, id] of ASKS) {
    for (const model of ["Which level are you planning?", "Up to 99 hours a week.", "It depends."]) {
      const o = await guest(text, { context: [NZ_Q], model, web: model });
      const r = rule(id);
      assert.ok(o.message.includes(r.lines[lang].slice(0, 60)), `${text} | ${model}: ${o.message}`);
      assert.doesNotMatch(o.message, /99 hours/u, o.message);
      assert.ok(o.sources.includes(r.source.url), `${text}: ${o.sources.join()}`);
    }
  }
});
test("w17 work: the follow-up still works when the judge of the earlier turn fails, and after a chain of follow-ups", async () => {
  const a = await guest("how many hours per week?", { context: [NZ_Q], judge: "fail" });
  assert.match(a.message, /25 hours/u, a.message);
  const b = await guest("and after the course?", { context: [NZ_Q, { q: "how many hours per week?", a: "Up to 25 hours a week." }] });
  assert.ok(b.sources.includes(rule("nz_stay").source.url), b.message);
});
test("w17 work: Netherlands and USA follow-ups", async () => {
  const nl = await guest("do I need a permit?", { context: [{ q: "Can I work while studying in the Netherlands?", a: "Yes, with limits." }] });
  assert.match(nl.message, /work permit/iu, nl.message);
  const us = await guest("how many hours?", { context: [{ q: "Can I work part time while studying in the USA?", a: "On campus, yes." }] });
  assert.match(us.message, /20 hours/u, us.message);
});
test("w17 work: no carry when the follow-up names its own place, the earlier turn is no work talk, or a country word sits only in the answer", async () => {
  assert.equal(workFollowRuleFor("how many hours per week?", ["Which universities are good in New Zealand?"]), undefined);
  assert.equal(workFollowRuleFor("how many hours in Canada?", ["Can I work part time while studying in New Zealand?"]), undefined);
  assert.equal(workFollowRuleFor("how many hours per week?", []), undefined);
  assert.equal(workFollowRuleFor("how many hours per week?", ["Can I work part time while studying in New Zealand?"])?.rule.id, "nz_work_hours");
  assert.equal(workFollowRuleFor("what is the weather like?", ["Can I work part time while studying in New Zealand?"]), undefined);
  const o = await guest("how many hours per week do I need to study?", { context: [{ q: "tell me about studying in New Zealand", a: "A work rule: up to 25 hours." }] });
  assert.doesNotMatch(o.message, /Official rule/u, o.message);
});

// ---- 4: an intake follow-up keeps the subject ----
const ITALY = { q: "When is the deadline for fall intake in Italy?", a: "Deadlines for Italy's fall intake vary by university." };
test("w17 work: F-16, 'and for spring?' goes on about the intake deadline in Italy", async () => {
  for (const text of ["and for spring?", "and January?", "what about fall?", "spring intake?", "aur spring me?", "और स्प्रिंग में?", "aur september mein?"]) {
    const o = await guest(text, { context: [ITALY] });
    const sent = o.seen.join(" ");
    assert.match(sent, /intake deadline, Italy/u, `${text}: ${sent}`);
  }
});
test("w17 work: the intake carry takes only closed words from the earlier question", async () => {
  const o = await guest("and for spring?", { context: [{ q: "My name is Ravi Kumar, deadline for fall intake in Italy? call 9876543210", a: "Varies." }] });
  const sent = o.seen.join(" ");
  assert.doesNotMatch(sent, /Ravi|9876543210/u, sent);
});
test("w17 work: the intake follow-up question reaches the model and the library with the matter and the country, in the closed words", async () => {
  const o = await guest("and for spring?", { context: [ITALY] });
  assert.ok(o.seen.some((x) => x.includes("(about the earlier question: intake deadline, Italy)")), o.seen.join("\n").slice(0, 600));
  const k = await guest("what about fall?", { context: [{ q: "intake in Canada?", a: "Several." }] });
  assert.ok(k.seen.join(" ").includes("(about the earlier question: intake, Canada)"));
  // no carry without an intake question before it, or with two places
  for (const context of [[{ q: "which course is good?", a: "Many." }], [{ q: "deadline for intake in Italy or Spain?", a: "Varies." }]]) {
    const n = await guest("and for spring?", { context });
    assert.doesNotMatch(n.seen.join(" "), /about the earlier question/u);
  }
});

test("w17 work: a long or different ask after a work question goes to the model as before, not to the rule", () => {
  for (const q of ["how many hours per week should I study for IELTS?", "after that which exam do I give?", "after that what should I do?", "after graduation which jobs can I get?",
    "kitne ghante padhna chahiye?", "is there a summer school?", "do I need a permit for a car?"]) {
    assert.equal(workFollowRuleFor(q, [NZ_Q.q]), undefined, q);
  }
  for (const q of ["how many hours per week?", "and in holidays?", "do I need a permit?", "can I stay after that?", "and after the course?", "kya wahan permit chahiye?", "uske baad?"]) {
    assert.ok(workFollowRuleFor(q, [NZ_Q.q]), q);
  }
});
test("w17 work: the US rule says off-campus work needs separate authorization and the school's international office, in three languages", () => {
  const r = rule("us_work_hours");
  assert.doesNotMatch(r.fact + r.lines.en + r.lines["hi-Latn"] + r.lines.hi, /USCIS|hardship|tangi|तंगी/u);
  assert.match(r.lines.en, /DSO/u); assert.match(r.lines["hi-Latn"], /DSO/u); assert.match(r.lines.hi, /DSO/u);
});
test("w17 work: 'may' as a plain word after an intake question carries nothing", async () => {
  for (const text of ["may I apply?", "may i ask one thing"]) {
    const o = await guest(text, { context: [ITALY] });
    assert.doesNotMatch(o.seen.join(" "), /about the earlier question/u, text);
  }
});

// ---- review repairs (30 Dec) ----
import { maskGuestIdentifiers as gmReview } from "../src/student/classify.js";
import { workRuleFor as ruleReview } from "../src/tools/catalog.js";
test("w17 work review: a part of the world is not the USA, 'U.S.' is, and work after the course is another rule", () => {
  for (const q of ["Can I work part time while studying in South America?", "Can I work part time in Latin America?", "kya main dakshin america mein part time kaam kar sakta hoon?", "क्या मैं दक्षिण अमेरिका में पार्ट टाइम काम कर सकता हूँ?", "Can I work part time in the Netherlands Antilles?",
    "Can I work in the USA on OPT?", "Can I work part time on CPT in the USA?", "Can I work in the USA after my nursing?", "Can I work in New Zealand after my MS?"]) assert.equal(ruleReview(q), undefined, q);
  for (const [q, id] of [["Can I work part time while studying in the U.S.?", "us_work_hours"], ["Can I work part time in the U.S.A. as a student?", "us_work_hours"], ["Can I work part time while studying in the USA?", "us_work_hours"], ["Can I work part time in America while studying?", "us_work_hours"], ["Can I work part time while studying in the Netherlands?", "nl_work_hours"]] as const) assert.equal(ruleReview(q)?.id, id, q);
});
test("w17 work review: an intake season that is also a name stays masked as a name", () => {
  const sent = (q: string) => gmReview(q).masked;
  for (const [q, name] of [["Can Summer Rae become a doctor?", "Summer"], ["Can Winter Smith study in Canada?", "Winter"], ["Can Autumn become a doctor?", "Autumn"], ["Can February Kumar become a doctor?", "February"], ["Summer ke papa kya karte hain?", "Summer"], ["Winter ke bhai ka kharcha kitna hai?", "Winter"], ["summer ke papa ka kharcha kitna hai?", "summer"]] as const) assert.ok(!sent(q).includes(name), `${q} -> ${sent(q)}`);
  for (const q of ["and for spring?", "and January?", "what about fall?", "Spring intake?", "aur september mein?", "aur September ke liye?", "Winter semester ke liye deadline kya hai?", "fall ke liye kharcha kitna hai?"]) assert.ok(!sent(q).includes("[NAME]"), `${q} -> ${sent(q)}`);
});
test("w17 work review: the date of an exam, a scholarship, a visa or a loan is not carried as the intake deadline", async () => {
  for (const q of ["What is the scholarship deadline in Italy?", "IELTS last date for Italy?", "visa deadline for Italy?"]) {
    const o = await guest("and for spring?", { context: [{ q, a: "It varies." }] });
    assert.doesNotMatch(o.seen.join(" "), /about the earlier question: intake/u, q);
  }
});

test("30 Dec live check: an answer said before stays when only a question would be left of the reply", () => {
  const rule = "A student visa may allow part-time work of up to 25 hours a week during the school year and full-time work during scheduled breaks in study.";
  const ask = "Would you like to know about the post-study work visa options available after completing your studies?";
  assert.equal(withoutSaidParagraphs(`${rule}\n\n${ask}`, [`${rule}\n\nWhat course level are you planning to study in New Zealand?`], "how many hours per week?"), `${rule}\n\n${ask}`);
  assert.equal(withoutSaidParagraphs(`${rule}\n\n(Checked 30 Dec 2026.)\n\n${ask}`, [rule], "how many hours per week?"), `${rule}\n\n(Checked 30 Dec 2026.)\n\n${ask}`);
  const fresh = "During the summer break you can take a full-time job, and many students use it to save for the next year.";
  assert.equal(withoutSaidParagraphs(`${rule}\n\n${fresh}\n\n${ask}`, [rule], "tell me more"), `${fresh}\n\n${ask}`, "what is new still stands alone");
});
test("30 Dec live check: 'how many hours per week?' answers with the rule once, also when the model repeats itself and the page reader is on", async () => {
  const web = `${rule("nz_work_hours").fact} (checked 30 Dec 2026).\n\nWould you like to know about the post-study work visa options available after completing your studies?`;
  for (const decide of [false, true]) for (const text of ["how many hours per week?", "and in holidays?"]) {
    const o = await guest(text, { decide, context: [{ q: "Can I work part time while studying in New Zealand?", a: `${web}\n\n${rule("nz_work_hours").lines.en}` }], web, model: web });
    assert.equal(o.message.match(/25 hours/gu)?.length, 1, o.message);
    assert.ok(o.sources.includes(rule("nz_work_hours").source.url), o.sources.join());
    const after = await guest("and after the course?", { decide, context: [{ q: "Can I work part time while studying in New Zealand?", a: web }], web, model: web });
    assert.ok(after.sources.includes(rule("nz_stay").source.url), `${decide}: ${after.message}`);
  }
});
test("30 Dec live check: a reply that repeats the given rule word for word gets only who says so; any difference keeps the whole official line", () => {
  for (const id of ["nz_work_hours", "nl_work_hours", "us_work_hours"]) {
    const r = rule(id), short = workLine(r, "en", `${r.fact} (checked 30 Dec 2026).\n\nWhat course level are you planning to study?`);
    assert.match(short, /^Source: .+ 30 Dec 2026\.$/u, `${id}: ${short}`);
    for (const reply of [`You can work ${r.fact.match(/\d+ hours/u)![0]} a week.`, `${r.fact}. In Canada it is 24 hours.`, `${r.fact}. Some people say 40 hours.`, r.fact.replace(/\d+ hours/u, "30 hours"), r.fact.replace(/\bmay\b/u, "may not")]) assert.equal(workLine(r, "en", reply), r.lines.en, `${id}: ${reply}`);
    assert.equal(workLine(r, "hi", r.fact), r.lines.hi);
  }
  // The same words in another order turn the rule round: the official line stays.
  for (const [id, reply] of [["us_work_hours", "An F-1 student may work off campus up to 20 hours a week while school is in session and full-time when school is not in session or during the annual vacation; on campus work needs separate authorization first, so ask the university's international student office (the DSO)."],
    ["nz_work_hours", "A student visa may allow full-time work of up to 25 hours a week during the school year and part-time work during scheduled breaks in study; the work conditions are written on the eVisa or the visa letter."],
    ["nl_work_hours", rule("nl_work_hours").fact.replace("needs no TWV", "needs TWV")]] as const) assert.equal(workLine(rule(id), "en", reply), rule(id).lines.en, reply);
  const nz = ["Can I work part time while studying in New Zealand?"];
  for (const q of ["how many hours is the course?", "how many hours in the degree?", "course kitne ghante ka hai?", "how many weeks?"]) assert.equal(workFollowRuleFor(q, nz), undefined, q);
  for (const q of ['how many hours per week? (follow-up to: "Can I work (part time) in New Zealand?")', 'how many hours per week? (for studying in New Zealand) (follow-up to: "x")', "how many hours (full time)?", "kitne ghante?"]) assert.equal(workFollowRuleFor(q, nz)?.rule.id, "nz_work_hours", q);
});
