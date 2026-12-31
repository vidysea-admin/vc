/**
 * p1-lk6 (D-104, D-105; design row LK6): the student fact extractor. A student's chat or voice turn is read in its ORIGINAL language and
 * written into the English knowledge graph: `key` and `value` are English, `quote` is the verbatim original-language snippet. Extraction is
 * model-based through an injected provider (mocked here, no network, no key); a quote that is not a verbatim substring of the original text
 * drops the fact. Synthetic students only (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import {
  correctsNothing,
  createStudentFactExtractor,
  extractStudentTurnFacts,
  readsPlainNote,
  STUDENT_TURN_ID,
  StudentFactExtractionError,
  verifyCandidateFact,
  type ScribeTurn,
} from "../src/index.js";
import { guardTurn } from "../src/guards/escalation.js";
import { CandidateFactSchema } from "../src/scribe/schemas.js";
import { SKILLS_DIR } from "./scribe-fixtures.js";

const NOW = new Date("2026-10-19T10:30:00.000Z");
const cand = (key: string, value: unknown, quote: string, turnId = STUDENT_TURN_ID) => ({
  key,
  value,
  source: { type: "transcript", quote, turnId },
  confidence: 0.8,
  purposeTags: ["profile_synthesis"],
  sensitivity: "low",
});
const provider = (facts: unknown[]) => new MockProvider({ responses: { "fact-extraction": { facts } } });
const run = (p: MockProvider, text: string, turnId = "t-1", lang?: string) =>
  extractStudentTurnFacts({ turnId, text, ...(lang !== undefined ? { lang } : {}), now: NOW }, { provider: p, skillsDir: SKILLS_DIR });

const HINDI = "मैं जर्मनी में एमबीए करना चाहता हूँ और मेरा बजट बीस लाख रुपये है";
const HINGLISH = "Mujhe Germany mein MBA karna hai, budget lagbhag 20 lakh hai";
const ENGLISH = "I want to study computer science in Canada and my budget is around 20 lakh rupees";

test("LK6: a Devanagari turn yields English key and value, with the Devanagari quote kept as the source", async () => {
  const p = provider([cand("target_country", "Germany", "जर्मनी में एमबीए"), cand("intended_degree", "MBA", "एमबीए करना चाहता हूँ")]);
  const r = await run(p, HINDI);
  assert.deepEqual(
    r.facts.map((f) => [f.key, f.value, f.quote]),
    [["target_country", "Germany", "जर्मनी में एमबीए"], ["intended_degree", "MBA", "एमबीए करना चाहता हूँ"]],
  );
  for (const f of r.facts) assert.ok(HINDI.includes(f.quote), "the quote is a verbatim substring of the original text");
  assert.ok(r.facts.every((f) => f.sourceLang === "hi"));
  assert.deepEqual(r.dropped, []);
});

test("LK6: a Hinglish turn yields English values, quotes verbatim from the Latin-script original", async () => {
  const p = provider([cand("target_country", "Germany", "Germany mein MBA"), cand("budget_inr", 2000000, "20 lakh")]);
  const r = await run(p, HINGLISH);
  assert.deepEqual(r.facts.map((f) => [f.key, f.value, f.quote]), [["target_country", "Germany", "Germany mein MBA"], ["budget_inr", "2000000", "20 lakh"]]);
  for (const f of r.facts) assert.ok(HINGLISH.includes(f.quote));
  assert.ok(r.facts.every((f) => !("sourceLang" in f)), "Latin script alone does not name a language, so none is guessed");
});

test("LK6: an English turn yields English facts", async () => {
  const r = await run(provider([cand("target_country", "Canada", "computer science in Canada")]), ENGLISH, "t-1", "en");
  assert.deepEqual(r.facts.map((f) => [f.key, f.value, f.quote, f.sourceLang]), [["target_country", "Canada", "computer science in Canada", "en"]]);
});

test("LK6: a quote that is not a verbatim substring of the original text drops the fact (a fabricated quote, an English translation of a Hindi turn, a case drift)", async () => {
  const p = provider([
    cand("target_country", "Germany", "I want to study in Germany"), // the model translated the quote: not in the original
    cand("budget_inr", 2000000, "बजट पच्चीस लाख"), // invented
    cand("intended_degree", "MBA", "एमबीए करना चाहता हूँ"), // real
  ]);
  const r = await run(p, HINDI);
  assert.deepEqual(r.facts.map((f) => f.key), ["intended_degree"]);
  assert.deepEqual(r.dropped.map((d) => d.key).sort(), ["budget_inr", "target_country"]);
  const drift = await run(provider([cand("target_country", "Germany", "GERMANY MEIN MBA")]), HINGLISH);
  assert.deepEqual(drift.facts, [], "a quote that matches only after case normalisation is not a verbatim substring, so it is dropped");
  assert.equal(drift.dropped.length, 1);
});

test("LK6: the model reads the ORIGINAL text, translatedText is empty, and the skill carries the English-KG rule", async () => {
  const p = provider([]);
  await run(p, HINDI, "t-9");
  assert.equal(p.calls.length, 1);
  const call = p.calls[0]!;
  assert.equal(call.skillName, "fact-extraction");
  const turns = (call.input as { turns: ScribeTurn[] }).turns;
  assert.equal(turns.length, 1);
  assert.deepEqual([turns[0]!.turnId, turns[0]!.speaker, turns[0]!.text, turns[0]!.translatedText], [STUDENT_TURN_ID, "student", HINDI, ""]);
  assert.match(call.skillPrompt, /English/, "the skill tells the model to write key and value in English");
  assert.match(call.skillPrompt, /original/i);
});

test("LK6: translatedText \"\" is safe in the citation check and in the escalation guard", async () => {
  const turnsById = new Map<string, ScribeTurn>([["t-1", { turnId: "t-1", speaker: "student", lang: "hi", text: HINDI, translatedText: "", ts: 1 }]]);
  const ok = verifyCandidateFact(cand("intended_degree", "MBA", "एमबीए करना", "t-1"), turnsById, NOW.toISOString());
  assert.ok("fact" in ok);
  assert.equal("fact" in ok && ok.fact.citationMatch, "verbatim");
  for (const quote of ["", " ", "not in the turn"]) {
    const bad = verifyCandidateFact(cand("x", "y", quote), turnsById, NOW.toISOString());
    assert.ok("dropped" in bad, `an empty translatedText never makes ${JSON.stringify(quote)} a match`);
  }
  assert.deepEqual(guardTurn({ text: HINDI, translatedText: "" }).level, "none");
  assert.equal(guardTurn({ text: "I want to kill myself", translatedText: "" }).level, "crisis", "the guard still reads the original text when the translation is empty");
});

test("LK6: a value or key that is not English, or not a plain scalar, is dropped; the KG is English by construction", async () => {
  const p = provider([
    cand("target_country", "जर्मनी", "जर्मनी में एमबीए"), // value left in Devanagari
    cand("लक्ष्य_देश", "Germany", "जर्मनी में एमबीए"), // key not an English slug
    cand("budget", { amount: 1 }, "बजट बीस लाख"), // not a scalar
    cand("budget_inr", 2000000, "बजट बीस लाख"), // good
  ]);
  const r = await run(p, HINDI);
  assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["budget_inr", "2000000"]]);
  assert.equal(r.dropped.length, 3);
});

test("LK6: no provider call when there is no text to read", async () => {
  const p = provider([cand("x", "y", "z")]);
  for (const text of ["", "   ", "\n\t"]) {
    const r = await run(p, text);
    assert.deepEqual(r.facts, []);
  }
  assert.equal(p.calls.length, 0);
});

test("LK6: extraction failure surfaces as a text-free error (no student words, no quote), a schema-invalid model output is an empty result", async () => {
  const secret = "मेरा नाम अनीता है, फोन 9876543210";
  const boom = new MockProvider({ responses: { "fact-extraction": () => { throw new Error(`upstream said: ${secret}`); } } });
  await assert.rejects(run(boom, secret), (err: unknown) => {
    assert.ok(err instanceof StudentFactExtractionError);
    assert.ok(!String((err as Error).message).includes("अनीता"));
    assert.ok(!String((err as Error).message).includes("9876543210"));
    assert.ok(!JSON.stringify(err, Object.getOwnPropertyNames(err)).includes("9876543210"), "no student words in any own property of the error");
    return true;
  });
  const bad = new MockProvider({ responses: { "fact-extraction": { nonsense: true } } });
  const r = await run(bad, HINDI);
  assert.deepEqual(r.facts, []);
  assert.ok(r.failedReason);
});

test("LK6: createStudentFactExtractor returns the chat/voice port shape {key, value, quote, sourceLang} and keeps the sourceLang off a fact it cannot name", async () => {
  const p = provider([cand("target_country", "Germany", "जर्मनी में एमबीए")]);
  const extract = createStudentFactExtractor({ provider: p, skillsDir: SKILLS_DIR, now: () => NOW });
  const facts = await extract({ tenantId: "ten-1", studentId: "stu-1", threadId: "th-1", turnId: "t-1", text: HINDI });
  assert.deepEqual(facts, [{ key: "target_country", value: "Germany", quote: "जर्मनी में एमबीए", sourceLang: "hi" }]);
  assert.deepEqual(await extract({ tenantId: "ten-1", studentId: "stu-1", threadId: "th-1", turnId: "t-2", text: "" }), []);
});

test("22 Dec: only the model's own label \"high\" marks a fact private; any other label leaves the shape as it was", async () => {
  const p = provider([{ ...cand("target_country", "Canada", "computer science in Canada"), sensitivity: "high" }, cand("intended_major", "computer science", "computer science in Canada"), { ...cand("interest", "computer science", "computer science"), sensitivity: "medium" }]);
  const facts = await createStudentFactExtractor({ provider: p, skillsDir: SKILLS_DIR, now: () => NOW, log: () => undefined })({ turnId: "t-1", text: ENGLISH });
  assert.deepEqual(facts.map((f) => [f.key, f.sensitive]), [["target_country", true], ["intended_major", undefined], ["interest", undefined]]);
  assert.equal("sensitive" in facts[1]!, false);
});

test("22 Dec: the saved details reach the model as knownFacts, a correction keeps their key, and they are never evidence", async () => {
  const known = [{ key: "extracurricular", value: "robotics club" }];
  const p = provider([cand("extracurricular", "coding club", "it is the coding club"), cand("target_country", "Canada", "robotics club")]);
  const extract = createStudentFactExtractor({ provider: p, skillsDir: SKILLS_DIR, now: () => NOW, log: () => undefined });
  const facts = await extract({ turnId: "t-1", text: "correction: it is the coding club, please update that", known });
  assert.deepEqual(facts.map((f) => [f.key, f.value]), [["extracurricular", "coding club"]], "a quote that is only in the saved detail is not in the turn, so that fact is dropped");
  assert.deepEqual((p.calls[0]!.input as { knownFacts?: unknown }).knownFacts, known);
  assert.match(p.calls[0]!.skillPrompt, /knownFacts/);
  await extract({ turnId: "t-2", text: ENGLISH });
  assert.equal("knownFacts" in (p.calls[1]!.input as object), false, "nothing saved: the input is as before");
});

test("LK6: the read-only audit proposal counts non-Latin fact values per tenant, prints ids only, and never calls a write method", async () => {
  const { pathToFileURL } = await import("node:url");
  const { resolve } = await import("node:path");
  const mod = (await import(pathToFileURL(resolve(SKILLS_DIR, "..", "qa", "evidence", "p1-lk6", "audit-fact-value-language.proposal.mjs")).href)) as {
    auditFactValueLanguage(db: unknown): Promise<{ collections: Record<string, { scanned: number; nonLatin: number; byTenant: Record<string, number>; ids: string[] }>; totalHits: number }>;
  };
  const rows: Record<string, unknown[]> = {
    profile_facts: [
      { _id: "a", tenantId: "t1", value: "Germany" },
      { _id: "b", tenantId: "t1", value: "जर्मनी" },
      { _id: "c", tenantId: "t2", value: "20 lakh" },
    ],
    facts: [{ _id: "d", tenantId: "t2", value: "தமிழ்" }, { _id: "e", tenantId: "t2", value: 2000000 }],
  };
  const touched: string[] = [];
  const db = {
    collection: (name: string) =>
      new Proxy(
        { find: async function* () { for (const r of rows[name] ?? []) yield r; } },
        { get: (target, prop) => (prop in target ? (target as never)[prop] : (touched.push(String(prop)), () => { throw new Error("write attempted"); })) },
      ),
  };
  const report = await mod.auditFactValueLanguage(db);
  assert.deepEqual([report.collections.profile_facts!.scanned, report.collections.profile_facts!.nonLatin, report.collections.profile_facts!.byTenant, report.collections.profile_facts!.ids], [3, 1, { t1: 1 }, ["b"]]);
  assert.deepEqual([report.collections.facts!.scanned, report.collections.facts!.nonLatin, report.collections.facts!.byTenant], [2, 1, { t2: 1 }]);
  assert.equal(report.totalHits, 2);
  assert.deepEqual(touched, [], "only find() is used");
  assert.ok(!JSON.stringify(report).includes("जर्मनी") && !JSON.stringify(report).includes("தமிழ்"), "no value in the report");
});

test("LK6: a crisis or concern turn makes no extraction call (a crisis turn is never sent to a model, and never becomes a profile fact)", async () => {
  const p = provider([cand("feeling", "wants to die", "kill myself")]);
  for (const text of ["I want to kill myself", "mujhe marna hai, main apni jaan dena chahta hoon", "मैं आत्महत्या करना चाहता हूँ"]) {
    const r = await run(p, text);
    assert.deepEqual(r.facts, [], text);
  }
  assert.equal(p.calls.length, 0, "the crisisGuard runs first on the original text and the model is never called");
});

test("LK6: a value written in non-ASCII digits is not English and is dropped", async () => {
  const r = await run(provider([cand("budget_inr", "२००००००", "बजट बीस लाख"), cand("budget_usd", "20000", "बजट बीस लाख")]), HINDI.replace("बीस लाख रुपये", "बजट बीस लाख"));
  assert.deepEqual(r.facts.map((f) => f.key), ["budget_usd"]);
});

// t057-walk-run4-fixes (A): Gemini returns the skill's documented bare `Fact[]`; the schema must accept it as well as `{facts:[...]}`.
test("t057 run4: a bare JSON array of facts parses into facts, the {facts:[...]} wrapper still does, an empty array is no facts, garbage is rejected", async () => {
  const bare = new MockProvider({ responses: { "fact-extraction": [cand("target_country", "Canada", "computer science in Canada")] } });
  const r = await run(bare, ENGLISH, "t-1", "en");
  assert.equal(r.failedReason, undefined);
  assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["target_country", "Canada"]]);
  const wrapped = await run(provider([cand("target_country", "Canada", "computer science in Canada")]), ENGLISH, "t-1", "en");
  assert.deepEqual(wrapped.facts.map((f) => f.key), ["target_country"]);
  const empty = await run(new MockProvider({ responses: { "fact-extraction": [] } }), ENGLISH, "t-1", "en");
  assert.deepEqual(empty.facts, []);
  assert.equal(empty.failedReason, undefined, "an empty array is no facts, not an error");
  for (const garbage of ["nope", 7, { notfacts: [] }, { facts: [], extra: 1 }]) {
    const g = await run(new MockProvider({ responses: { "fact-extraction": garbage } }), ENGLISH, "t-1", "en");
    assert.deepEqual(g.facts, []);
    assert.match(g.failedReason ?? "", /schema-invalid/, `garbage ${JSON.stringify(garbage)} is still rejected`);
  }
});

test("t057 run4: a schema-invalid extraction logs one text-free event (name, reason code, attempts) and still returns no facts", async () => {
  const events: unknown[] = [];
  const x = createStudentFactExtractor({
    provider: new MockProvider({ responses: { "fact-extraction": "nope" } }),
    skillsDir: SKILLS_DIR,
    log: (e) => events.push(e),
  });
  assert.deepEqual(await x({ turnId: "t-1", text: ENGLISH }), []);
  assert.deepEqual(events, [{ event: "fact_extraction_schema_invalid", reason: "schema_invalid", attempts: 2 }]);
  assert.ok(!JSON.stringify(events).includes("Canada"), "no student text in the event");
  const ok: unknown[] = [];
  await createStudentFactExtractor({ provider: provider([]), skillsDir: SKILLS_DIR, log: (e) => ok.push(e) })({ turnId: "t-1", text: ENGLISH });
  assert.deepEqual(ok, [], "a clean extraction logs nothing");
});

test("t057 c6: a candidate carrying a model-emitted validFrom is kept (validFrom ignored, the engine sets its own); other unknown keys are still rejected", async () => {
  const withValidFrom = { ...cand("target_country", "Canada", "computer science in Canada"), validFrom: 1760870000000 };
  const r = await run(provider([withValidFrom]), ENGLISH, "t-1", "en");
  assert.deepEqual(r.dropped, [], "validFrom must not make the candidate malformed");
  assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["target_country", "Canada"]]);
  const bogus = { ...cand("target_country", "Canada", "computer science in Canada"), somethingElse: 1 };
  const b = await run(provider([bogus]), ENGLISH, "t-1", "en");
  assert.deepEqual(b.facts, []);
  assert.match(b.dropped[0]?.reason ?? "", /malformed fact/, "any other unknown key is still rejected (.strict kept)");
});

test("t057 run7 c6: Gemini's sensitivity \"normal\" (and case/space variants of the enum) is kept as a routine fact; an unknown label is still dropped", async () => {
  const withSens = (sensitivity: unknown) => ({ ...cand("target_country", "Canada", "computer science in Canada"), sensitivity });
  for (const s of ["normal", "Normal", " LOW ", "Medium", "HIGH"]) {
    const r = await run(provider([withSens(s)]), ENGLISH, "t-1", "en");
    assert.deepEqual(r.dropped, [], `sensitivity ${JSON.stringify(s)} must not drop the fact`);
    assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["target_country", "Canada"]]);
  }
  // "normal" is kept but never becomes "low": only "low" facts feed the external KB question (cards/nodes.ts).
  const parsed = CandidateFactSchema.parse(withSens("normal"));
  assert.equal(parsed.sensitivity, "medium");
  assert.equal(CandidateFactSchema.parse(withSens(" LOW ")).sensitivity, "low");
  for (const s of ["secret", "", 3, null]) {
    const r = await run(provider([withSens(s)]), ENGLISH, "t-1", "en");
    assert.deepEqual(r.facts, [], `sensitivity ${JSON.stringify(s)} is not a known label`);
    assert.match(r.dropped[0]?.reason ?? "", /malformed fact/);
  }
});

test("t057 c6: when every candidate is dropped the extractor emits one text-free fact_extraction_all_dropped event with the count", async () => {
  const events: unknown[] = [];
  const bogus = { ...cand("target_country", "Canada", "computer science in Canada"), somethingElse: 1 };
  const x = createStudentFactExtractor({ provider: provider([bogus, { ...bogus, key: "budget_inr" }]), skillsDir: SKILLS_DIR, log: (e) => events.push(e) });
  assert.deepEqual(await x({ turnId: "t-1", text: ENGLISH }), []);
  assert.deepEqual(events, [{ event: "fact_extraction_all_dropped", dropped: 2 }]);
  assert.ok(!JSON.stringify(events).includes("Canada"), "no student text in the event");
  const kept: unknown[] = [];
  await createStudentFactExtractor({ provider: provider([cand("target_country", "Canada", "computer science in Canada")]), skillsDir: SKILLS_DIR, log: (e) => kept.push(e) })({ turnId: "t-1", text: ENGLISH });
  assert.deepEqual(kept, [], "a turn that keeps a fact logs nothing");
});

// route-fix-1 item 7: the default failure logger ends its line with an escaped \n in a one-line template literal, never a raw line break inside the backticks
// (a raw break makes the emitted bytes depend on the file's line endings and reads as a stray edit).
test("RF1-7: the default fact-extraction logger writes one JSON line with an escaped newline, not a raw newline inside the template literal", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const src = readFileSync(join(import.meta.dirname, "..", "src", "scribe", "nodes.ts"), "utf8");
  assert.doesNotMatch(src, /\$\{JSON\.stringify\(e\)\}\r?\n`/, "raw newline inside the template literal");
  assert.match(src, /process\.stderr\.write\(`\$\{JSON\.stringify\(e\)\}\\n`\)/);
});

test("T-SI-8 (3 Dec): a stress or low-mood turn makes no extraction call, and a wellbeing key is never proposed", async () => {
  for (const text of ["mujhe bahut tension hai, kuch accha nahi lag raha", "मैं बहुत परेशान हूँ, कुछ भी अच्छा नहीं लगता", "I'm so anxious about results"]) {
    const p = provider([cand("wellbeing_stress", "very stressed", text.slice(0, 10))]);
    const r = await run(p, text);
    assert.deepEqual(r.facts, [], text);
    assert.equal(p.calls.length, 0, text);
  }
  const p = provider([
    cand("wellbeing_stress", "very stressed", "Germany mein MBA"),
    cand("mood", "low", "Germany mein MBA"),
    cand("mental_health", "anxious", "Germany mein MBA"),
    cand("target_country", "Germany", "Germany mein MBA"),
  ]);
  const r = await run(p, HINGLISH);
  assert.deepEqual(r.facts.map((f) => f.key), ["target_country"]);
  assert.equal(r.dropped.filter((d) => /wellbeing/.test(d.reason)).length, 3);
});

test("T-SI-8 review: clinical keys, camelCase keys and a mental-health value are dropped; everyday keys that only contain such a word stay", async () => {
  const TEXT = "mujhe depression hai, UK jaana hai, fees ki chinta hai";
  const q = "UK jaana hai";
  const bad = ["health_condition", "medical_condition", "diagnosis", "therapy", "self_harm", "suicide_risk", "panic_attacks", "burnout", "exam_pressure",
    "depressive_symptoms", "wellbeingStress", "stresslevel", "student_wellness", "exam_burnout", "psychological_state", "happiness_level", "stressLevel", "moodLevel", "emotionalState", "mentalHealthStatus", "anxietyLevel", "stress", "mood", "wellBeing"];
  const p = provider(bad.map((k) => cand(k, "yes", q)));
  const r = await run(p, TEXT);
  assert.deepEqual(r.facts, [], "every wellbeing key is dropped");
  const v = await run(provider([cand("why_targetCountry", "depression at home", q), cand("target_country", "UK", q)]), TEXT);
  assert.deepEqual(v.facts.map((f) => f.key), ["target_country"], "a mental-health value is dropped");
  const good = ["worried_about_fees", "feeling_about_canada", "well_known_universities", "english_well", "stress_free_country_pref", "mood_board", "health_insurance", "financial_worry", "main_worry"];
  const g = await run(provider(good.map((k) => cand(k, "UK", q))), TEXT);
  assert.deepEqual(g.facts.map((f) => f.key), good, "ordinary keys stay");
});

test("T-SI-8 review cycle 2: study goals in mental-health fields stay; named conditions in other fields are dropped", async () => {
  const TEXT = "I want to study in UK and my budget is 20 lakh";
  const q = "study in UK";
  const study: [string, string][] = [["intended_course", "MD Psychiatry"], ["intended_course_2", "Occupational Therapy"], ["specialisation", "Psychiatric nursing"],
    ["career_goal", "therapist"], ["career_interest", "Pharmacy and medication safety"], ["research_interest", "depression in adolescents"],
    ["emotional_intelligence_score", "high"], ["mental_ability_score", "82"], ["blood_pressure", "normal"]];
  const s = await run(provider(study.map(([k, v]) => cand(k, v, q))), TEXT);
  assert.deepEqual(s.facts.map((f) => f.key), study.map(([k]) => k));
  const named: [string, string][] = [["condition", "ADHD"], ["disability", "bipolar disorder"], ["health", "OCD"], ["notes", "PTSD from accident"],
    ["notes2", "eating disorder"], ["notes3", "takes antidepressants"]];
  const n = await run(provider(named.map(([k, v]) => cand(k, v, q))), TEXT);
  assert.deepEqual(n.facts, []);
});

// 23 Dec (live, Vidysea dev, signed in): "correction: it was the robotics club, not the coding club" right after a save took 13 s and ended in "I am still noting that down";
// "I like robotics club" replaced "building drones".
const hear = (p: MockProvider, text: string, known: { key: string; value: string }[] = []) =>
  createStudentFactExtractor({ provider: p, skillsDir: SKILLS_DIR, now: () => NOW, log: () => undefined })({ turnId: "t-1", text, known });
const SAVED = [{ key: "interest", value: "building drones" }, { key: "extracurricular", value: "coding club" }, { key: "budget", value: "₹20 lakh" }];

test("24 Dec (S-29): a correction whose right value is the saved one needs no model call and changes nothing", async () => {
  for (const text of ["Correction: it is the coding club, not the robotics club. Please update that.", "not the robotics club, the coding club", "robotics club nahi, coding club"]) {
    const p = provider([]);
    const facts = await hear(p, text, SAVED);
    assert.deepEqual(facts.map((f) => [f.key, f.value, f.replaces]), [["extracurricular", "coding club", undefined]], text);
    assert.equal(p.calls.length, 0, text); assert.equal(correctsNothing(text, SAVED), true, text);
  }
  for (const text of ["correction: it was the robotics club, not the coding club", "it is the coding club, not the robotics club, and I also like chess", "is it the coding club, not the robotics club?", "it is the coding club, not the diabetes club"])
    assert.equal(correctsNothing(text, SAVED), false, text);
  // both are saved: the wrong one is replaced, as before
  const both = [...SAVED, { key: "interest", value: "robotics club" }];
  assert.equal(correctsNothing("it is the coding club, not the robotics club", both), false);
});

test("24 Dec (S-29): the saved name may be said without its leading place word", async () => {
  const known = [{ key: "extracurricular", value: "school robotics club" }];
  const p = provider([]);
  const facts = await hear(p, "Correction: it is the coding club, not the robotics club.", known);
  assert.deepEqual(facts.map((f) => [f.key, f.value, f.replaces]), [["extracurricular", "coding club", "school robotics club"]]); assert.equal(p.calls.length, 0);
  // Only the last word in common is not the same club, and a word that is not a place word is never dropped.
  for (const [value, text] of [["school robotics club", "it is the coding club, not the club"], ["junior robotics club", "it is the coding club, not the robotics club"]] as const) {
    const q = provider([]); await hear(q, text, [{ key: "extracurricular", value }]); assert.equal(q.calls.length, 1, `${value}: ${text}`);
  }
});

test("24 Dec (S-29): a detail never replaces itself", async () => {
  const [f] = await hear(provider([{ ...cand("extracurricular", "coding club", "coding club"), replaces: "coding club" }]), "please save that I am in the coding club", SAVED);
  assert.equal(f?.value, "coding club"); assert.equal(f?.replaces, undefined);
});

test("23 Dec: a plain correction that names the saved value and the new one needs no model call, and says what it replaces", async () => {
  for (const text of [
    "correction: it was the robotics club, not the coding club",
    "Sorry, it's the robotics club, not coding club.",
    "not the coding club, the robotics club",
    "not coding club, it was robotics club please correct it",
    "change the coding club to robotics club",
    "please replace my Coding Club with the robotics club",
    "coding club nahi, robotics club",
    "robotics club hai, coding club nahi",
    "correction: coding club nahi tha, robotics club tha",
  ]) {
    const p = provider([]);
    const facts = await hear(p, text, SAVED);
    assert.deepEqual(facts.map((f) => [f.key, f.value.toLowerCase(), f.replaces]), [["extracurricular", "robotics club", "coding club"]], text);
    assert.ok(text.includes(facts[0]!.quote), "the quote is the student's own words");
    assert.equal(p.calls.length, 0, `no model call: ${text}`);
  }
});

test("23 Dec: anything less plain goes to the model: no saved match, a question, more to the message, another kind of value", async () => {
  for (const [text, known] of [
    ["correction: it was the robotics club, not the chess club", SAVED],
    ["correction: it was the robotics club, not the coding club", []],
    ["is it the robotics club, not the coding club?", SAVED],
    ["it was the robotics club, not the coding club, and my budget is 30 lakh", SAVED],
    ["change coding club to diabetes", SAVED],
    ["it was robotics, not building drones", SAVED],
    ["correction: it was the coding club, not the coding club", SAVED],
  ] as const) {
    const p = provider([]);
    await hear(p, text, [...known]);
    assert.equal(p.calls.length, 1, text);
  }
  const p = provider([]);
  assert.deepEqual(await hear(p, "I want to die. it was the robotics club, not the coding club", SAVED), []);
  assert.equal(p.calls.length, 0, "a crisis message is never read for details");
});

test("23 Dec: the model's `replaces` counts only when it names a saved interest, hobby, activity or skill", async () => {
  const text = "scratch that drone thing, I am into telescopes now, and my budget is 30 lakh";
  const facts = await hear(provider([
    { ...cand("interest", "telescopes", "I am into telescopes now"), replaces: "Building drones" },
    { ...cand("budget_inr", "30 lakh", "my budget is 30 lakh"), replaces: "₹20 lakh" },
  ]), text, SAVED);
  assert.deepEqual(facts.map((f) => [f.key, f.value, f.replaces]), [["interest", "telescopes", "building drones"], ["budget_inr", "30 lakh", undefined]]);
  for (const replaces of ["chess", 7, null, ""]) {
    const [f] = await hear(provider([{ ...cand("interest", "telescopes", "I am into telescopes now"), replaces }]), text, SAVED);
    assert.equal(f?.value, "telescopes", "an unknown `replaces` never costs the detail"); assert.equal("replaces" in f!, false);
  }
});

test("23 Dec: two interests in one message are two details; a second budget is still one", async () => {
  const text = "I like chess and robotics, budget 20 lakh or maybe 25 lakh";
  const r = await run(provider([
    cand("interest", "chess", "I like chess"), cand("interest", "robotics", "robotics"), cand("interest", "Chess", "chess"),
    cand("budget_inr", "20 lakh", "budget 20 lakh"), cand("budget_inr", "25 lakh", "25 lakh"),
  ]), text);
  assert.deepEqual(r.facts.map((f) => [f.key, f.value]), [["interest", "chess"], ["interest", "robotics"], ["budget_inr", "20 lakh"]]);
});

test("23 Dec: the skill tells the model that another interest is a new detail and that a correction names what it replaces", async () => {
  const p = provider([]);
  await run(p, ENGLISH);
  assert.match(p.calls[0]!.skillPrompt, /`replaces`/);
  assert.match(p.calls[0]!.skillPrompt, /one of several/);
});

test("23 Dec: when the message itself says the saved one is wrong, the detail replaces it even if the model did not say so", async () => {
  const p = (text: string, key = "extracurricular", value = "robotics") => hear(provider([cand(key, value, /robotics/i.exec(text)?.[0] ?? value)]), text, SAVED);
  for (const text of ["I am doing robotics after school, not the coding club", "coding club nahi, ab main robotics karta hoon", "ab coding club नहीं, robotics", "I do robotics now instead of coding club", "I am no longer in the coding club, I do robotics"])
    assert.equal((await p(text))[0]?.replaces, "coding club", text);
  for (const text of ["not only the coding club, I also do robotics", "I like robotics", "I am in the coding club and robotics", "I am not sure the coding club is enough, I like robotics too", "not just coding club but robotics"])
    assert.equal((await p(text))[0]?.replaces, undefined, text);
  assert.equal((await p("not the coding club, my budget is robotics", "budget_inr", "20 lakh"))[0]?.replaces, undefined, "a detail with one value names nothing");
});

// 23 Dec (review): the quick reading above also took a private word ("epilepsy support group") and a remark ("some other club"), without the model that marks a detail private.
test("23 Dec: a plain correction with any word that is not an ordinary school activity is read by the model, and its private mark stays", async () => {
  const known = [{ key: "extracurricular", value: "study group" }, { key: "extracurricular", value: "coding club" }];
  for (const [text, value] of [
    ["correction: it was the epilepsy support group, not the study group", "epilepsy support group"],
    ["it was the HIV positive group, not the study group", "HIV positive group"],
    ["it was the cancer survivors group, not the study group", "cancer survivors group"],
    ["it was the wheelchair users club, not the coding club", "wheelchair users club"],
    ["it was the lupus group, not the study group", "lupus group"],
    ["study group nahi, thalassemia group", "thalassemia group"],
    ["change the coding club to Dalit students club", "Dalit students club"],
    ["it was the Christian youth club, not the coding club", "Christian youth club"],
    ["it was my cousin's drama club, not the coding club", "drama club"],
    ["it was some other club, not the coding club", undefined],
    ["it was a boring club, not the coding club", undefined],
    ["it was a very bad club, not the coding club", undefined],
    ["coding club nahi, koi aur club", undefined],
  ] as const) {
    const p = provider(value === undefined ? [] : [{ ...cand("extracurricular", value, value), sensitivity: "high" }]);
    const facts = await hear(p, text, known);
    assert.equal(p.calls.length, 1, `the model reads it: ${text}`);
    if (value !== undefined) assert.ok(facts.length === 0 || facts.every((f) => f.sensitive === true), `the private mark is kept: ${text}`);
    else assert.deepEqual(facts, [], text);
  }
  for (const [text, value] of [["it was the school drama club, not the coding club", "school drama club"], ["coding club nahi, table tennis club", "table tennis club"], ["it was the maths group, not the study group", "maths group"]] as const) {
    const p = provider([]);
    assert.deepEqual((await hear(p, text, known)).map((f) => f.value), [value], text); assert.equal(p.calls.length, 0, `an ordinary activity needs no model: ${text}`);
  }
});

test("23 Dec: a detail the model reads as one more is added, whatever the message says about the saved one", async () => {
  const known = [{ key: "interest", value: "chess" }, { key: "extracurricular", value: "coding club" }];
  for (const [text, value] of [
    ["yaad rakhna, sirf chess nahi, football bhi pasand hai", "football"],
    ["मुझे सिर्फ chess नहीं, football भी पसंद है, याद रखना", "football"],
    ["chess nahi chhoda, football bhi khelta hoon, yaad rakhna", "football"],
    ["remember that I have not left chess, I also play football", "football"],
    ["please note that my friend left chess, I like football", "football"],
    ["my friend left coding club, I joined robotics", "robotics"],
    ["my brother quit chess but I like football", "football"],
    ["mere dost ne coding club chhoda, coding club nahi, robotics", "robotics"],
    ["I have never left chess and now I play football", "football"],
    ["chess nahi chhodunga, football khelunga", "football"],
    ["I did not quit chess, I started football", "football"],
    ["I am not leaving chess, I like football", "football"],
    ["when I left the coding club for the day I went to the drama class", "drama class"],
    ["not just chess, I like football", "football"],
    ["If not chess then football is my thing", "football"],
    ["maybe not chess, football is nice", "football"],
    ["chess nahi aata tha pehle, ab football seekha", "football"],
    ["I am not good at chess, I like football", "football"],
    ["is it football, not chess?", "football"],
    ["they said not chess, I like football", "football"],
  ] as const) assert.deepEqual((await hear(provider([cand("interest", value, value)]), text, known)).map((f) => [f.value, f.replaces]), [[value, undefined]], text);
  for (const [text, value] of [["it was not the coding club but robotics", "robotics"], ["It was robotics, not the coding club", "robotics"], ["I left coding club, now in robotics", "robotics"], ["It wasn't the coding club, it was robotics", "robotics"], ["robotics karta hoon, coding club nahi", "robotics"]] as const)
    assert.deepEqual((await hear(provider([cand("interest", value, value)]), text, known)).map((f) => [f.value, f.replaces]), [[value, "coding club"]], text);
});

test("24 Dec (S-29): the model is shown the short turn id, never the chat's own uuid, and a fact that cites it is kept", async () => {
  const uuid = "5b0f7c1e-93a4-4c0e-8f7e-2d5a1c9b7e60";
  const p = provider([cand("intended_degree", "MBA", "MBA karna")]);
  const r = await run(p, HINGLISH, uuid);
  assert.equal(r.facts.length, 1, JSON.stringify(r));
  assert.ok(!JSON.stringify(p.calls).includes(uuid));
});

// 29 Dec (S-29, live, signed in on a phone): "Please remember: I joined the school robotics club this month and I like building drones." found nothing when the model answered
// {facts: []}. A plain first-person statement of an activity or a liking is read without the model, only when the model found nothing or failed.
const nothing = () => provider([]);
const boom = () => new MockProvider({ responses: { "fact-extraction": () => { throw new Error("upstream down"); } } });
const pairs = (facts: { key: string; value: string }[]) => facts.map((f) => [f.key, f.value]);

test("29 Dec (S-29): a plain statement is kept when the model finds nothing, and when it fails", async () => {
  const text = "Please remember: I joined the school robotics club this month and I like building drones.";
  for (const p of [nothing(), boom()]) {
    const facts = await hear(p, text, [{ key: "extracurricular", value: "coding club" }, { key: "interest", value: "building drones" }]);
    assert.deepEqual(pairs(facts), [["extracurricular", "school robotics club"], ["interest", "building drones"]]);
    for (const f of facts) assert.ok(text.includes(f.quote), f.quote);
  }
  for (const [said, want] of [
    ["I am in the chess club", [["extracurricular", "chess club"]]],
    ["I am part of the school drama club.", [["extracurricular", "school drama club"]]],
    ["please remember I play for the junior cricket team", [["extracurricular", "junior cricket team"]]],
    ["I love chess", [["interest", "chess"]]],
    ["Remember that I enjoy playing football", [["interest", "playing football"]]],
    ["maine robotics club join kiya", [["extracurricular", "robotics club"]]],
    ["main chess club mein hoon", [["extracurricular", "chess club"]]],
    ["mujhe drones banana pasand hai", [["interest", "building drones"]]],
    ["mujhe chess khelna pasand hai", [["interest", "playing chess"]]],
    ["मैंने रोबोटिक्स क्लब जॉइन किया", [["extracurricular", "robotics club"]]],
    ["मुझे ड्रोन बनाना पसंद है", [["interest", "building drones"]]],
  ] as const) {
    const facts = await hear(nothing(), said, []);
    assert.deepEqual(pairs(facts), want.map((w) => [...w]), said);
    for (const f of facts) assert.ok(said.includes(f.quote), `${said}: ${f.quote}`);
  }
});

test("29 Dec (S-29): the no-model reading is never used when the model found a detail, and never for a negated, asked, other-person, finished or wished statement", async () => {
  const model = await hear(provider([cand("extracurricular", "chess club", "I am in the chess club")]), "I am in the chess club and I like drones", []);
  assert.deepEqual(pairs(model), [["extracurricular", "chess club"]]);
  for (const text of [
    "I did not join the robotics club", "I never joined the robotics club", "maine robotics club join nahi kiya", "Did I join the robotics club?", "I like drones, do you?",
    "my brother joined the robotics club", "he is in the chess club", "I left the robotics club", "I was in the chess club last year", "I want to join the robotics club",
    "I would like to join the chess club", "maybe I will join the robotics club", "I joined the Sunrise Valley Public School band", "I joined the diabetes support club",
    "I joined the Arya Samaj youth club", "I like my teacher Mr Sharma", "I like the Muslim student group", "I joined the club", "I like it", "I am in the chess club but I quit",
    "मैंने रोबोटिक्स क्लब जॉइन नहीं किया", "मेरे भाई ने क्लब जॉइन किया", "mere bhai ne chess club join kiya", "I joined the robotics club and I want to go to Canada",
  ]) assert.deepEqual(await hear(nothing(), text, []), [], text);
});

test("29 Dec (S-29): the no-model reading answers to the same checks as the model's (a blocked or private word never becomes a detail)", async () => {
  for (const text of ["I joined the depression club", "I like suicide", "I like building bombs", "I am in the 9876543210 club"]) assert.deepEqual(await hear(nothing(), text, []), [], text);
});

test("29 Dec (S-29): 'not robotics' without the last word is the same correction when exactly one saved value starts with that word", async () => {
  const known = [{ key: "extracurricular", value: "school robotics club" }];
  for (const text of ["it's the coding club, not robotics", "Correction: it is the coding club, not the robotics. Please update that.", "not robotics, the coding club"]) {
    const p = nothing();
    assert.deepEqual((await hear(p, text, known)).map((f) => [f.value, f.replaces]), [["coding club", "school robotics club"]], text); assert.equal(p.calls.length, 0, text);
  }
  const two = [...known, { key: "interest", value: "robotics kit" }];
  const q = nothing(); await hear(q, "it's the coding club, not robotics", two); assert.equal(q.calls.length, 1, "two saved values start with robotics: not read here");
});

test("29 Dec (S-29, review): a bare general word is no detail, a model fact that failed its check is not replaced, and a closing 'please' does not hide the statement", async () => {
  for (const text of ["I like making", "I like watching", "I like learning", "I like playing", "I love school", "I like class", "I enjoy flying", "I like junior college", "I joined the school club", "I like table"])
    assert.deepEqual(await hear(nothing(), text, []), [], text);
  assert.deepEqual(await hear(provider([cand("extracurricular", "chess club", "words the student never typed")]), "I am in the chess club", []), []);
  assert.deepEqual(pairs(await hear(nothing(), "Please remember I like drones please", [])), [["interest", "drones"]]);
  assert.deepEqual(pairs(await hear(nothing(), "I like watching films", [])), [["interest", "watching films"]]);
});

test("29 Dec (S-29, review): 'I joined the chess club, not robotics' says nothing about leaving the saved robotics club", async () => {
  const known = [{ key: "extracurricular", value: "school robotics club" }];
  for (const text of ["I joined the chess club, not robotics", "Correction: I joined the chess club, not robotics"]) {
    const p = nothing(); const facts = await hear(p, text, known);
    assert.ok(facts.every((f) => f.replaces === undefined), text); assert.equal(p.calls.length, 1, text);
  }
  assert.deepEqual((await hear(nothing(), "I joined the coding club, not the robotics club", known)).map((f) => [f.value, f.replaces]), [["coding club", "school robotics club"]]);
});

// 31 Dec (S-29, live on a desktop, 16 s): "Please remember: I joined the school robotics club ..." waited for a slow model until the answer gave up, and no Save card came.
// A message that asks to keep something and is read whole by the closed word list needs no model at all.
const hangs = () => new MockProvider({ responses: { "fact-extraction": (() => new Promise(() => undefined)) as never } });
test("31 Dec (S-29): an ask to remember that the word list reads whole makes no model call", async () => {
  for (const [said, want] of [
    ["Please remember: I joined the school robotics club this month and I like building drones.", [["extracurricular", "school robotics club"], ["interest", "building drones"]]],
    ["I joined the coding club, please save this activity", [["extracurricular", "coding club"]]],
    ["I like chess, please remember that", [["interest", "chess"]]],
    ["Yaad rakhna: maine robotics club join kiya", [["extracurricular", "robotics club"]]],
    ["yaad rakhna ki mujhe drones banana pasand hai", [["interest", "building drones"]]],
    ["maine robotics club join kiya, yaad rakhna", [["extracurricular", "robotics club"]]],
    ["याद रखना कि मुझे ड्रोन बनाना पसंद है", [["interest", "building drones"]]],
    ["याद रखो: मैंने रोबोटिक्स क्लब जॉइन किया", [["extracurricular", "robotics club"]]],
  ] as const) {
    const p = hangs();
    assert.deepEqual(pairs(await hear(p, said, [])), want.map((w) => [...w]), said);
    assert.equal(p.calls.length, 0, said);
    assert.equal(readsPlainNote(said, []), true, said);
  }
});
test("31 Dec (S-29): any other message is still the model's to read", async () => {
  for (const text of ["I am in the chess club", "Please remember: I joined the Arya Samaj youth club", "Please remember: my brother joined the robotics club", "Please remember I want to study in Canada",
    "Please remember: I joined the robotics club and my budget is 20 lakh", "Please remember my marks", "remember that I have diabetes", "Do you remember that I like chess?"]) {
    const p = nothing(); await hear(p, text, []);
    assert.equal(p.calls.length, 1, text); assert.equal(readsPlainNote(text, []), false, text);
  }
  for (const text of ["Please remember: I like chess and I want to die", "remember that I like chess, I am so stressed", ""]) assert.equal(readsPlainNote(text, []), false, text);
});
test("31 Dec (S-29): a plain correction of a kept detail is read whole too, an unknown one is not", () => {
  const known = [{ key: "extracurricular", value: "coding club" }, { key: "extracurricular", value: "school robotics club" }];
  for (const text of ["Correction: it is the coding club, not the robotics club. Please update that.", "robotics club nahi, coding club"]) assert.equal(readsPlainNote(text, known), true, text);
  assert.equal(readsPlainNote("Correction: it is the coding club, not the robotics club. Please update that.", []), false);
  assert.equal(readsPlainNote("Correction: it is Japan", known), false);
});
test("31 Dec (S-29, review): a message longer than any plain note is refused at once, and a no is never a yes", () => {
  for (const text of ["\u0964".repeat(7990) + "x", "\u092F\u093E\u0926 " + "\u0964".repeat(7990), " ".repeat(7990) + "x", "remember ".repeat(880)]) {
    const t0 = performance.now(); assert.equal(readsPlainNote(text, []), false); const ms = performance.now() - t0;
    assert.ok(ms < 200, `${Math.round(ms)} ms`);
  }
  for (const text of ["remember I do NOT like chess", "yaad mat rakhna ki mujhe chess pasand hai", "mujhe chess pasand hai, yaad na rakhna", "याद मत रखना कि मुझे शतरंज पसंद है", "I like chess, no don't save this",
    "my brother likes chess, remember that", "remember I like chess and I want to end my life"]) assert.equal(readsPlainNote(text, []), false, text);
});
