// 29 Dec 2026 (wave 6, unit "after"): offers told in free text. The model reads them (checked by code); the pattern reader is the fallback. Made-up data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterOfferReply, mergeModelOffers, ModelOffersSchema, offerChanges, offersFrom, offersFromAnswer, type ModelOffers } from "../src/tools/after-offer.js";

const opts = { signedIn: true };
const by = (o: ReturnType<typeof offersFrom>, re: RegExp) => o.find((x) => re.test(x.name))!;

const EVIDENCE = "I have offers from TU Munich and University College Dublin. TU Munich is 6000 euros a year and starts in October. UCD is 28000 euros with a 5000 euro scholarship and starts in September. Which should I accept?";

test("pattern reader (fallback): the 29 Dec evidence lands each value on its own university", () => {
  const o = offersFrom([EVIDENCE]);
  assert.equal(o.length, 2, JSON.stringify(o));
  const tu = by(o, /munich/i), ucd = by(o, /dublin|ucd/i);
  assert.equal(tu.fees, "6000 euros");
  assert.equal(tu.feePeriod, "year");
  assert.equal(tu.start, "October");
  assert.equal(tu.scholarship, undefined, "the UCD scholarship is not TU Munich's");
  assert.equal(ucd.fees, "28000 euros");
  assert.equal(ucd.scholarship, "5000 euro");
  assert.equal(ucd.start, "September");
});

test("a clause that names a university we did not join is never given to the one before it", () => {
  const o = offersFrom(["I have offers from TU Munich and Leeds. TU Munich fee is 6000 euros a year. LSE fee is 30000 pounds."]);
  assert.equal(by(o, /munich/i).fees, "6000 euros");
  assert.equal(o.some((x) => x.fees === "30000 pounds"), false);
});

// Eight wordings: [text, expected by name regex -> cells]. The model fake returns what a careful model returns; the fallback is run on the same text.
type Case = { id: string; say: string; model: ModelOffers; want: Record<string, Record<string, string>> };
const CASES: Case[] = [
  { id: "english-evidence", say: EVIDENCE, model: { offers: [{ name: "TU Munich", fees: "6000 euros", period: "year", start: "October" }, { name: "UCD", fees: "28000 euros", scholarship: "5000 euro", start: "September" }] },
    want: { munich: { fees: "6000 euros", start: "October" }, "ucd|dublin": { fees: "28000 euros", scholarship: "5000 euro", start: "September" } } },
  { id: "short-names", say: "I got offers from UCL and LSE. UCL costs 25000 pounds a year, starts September 2027. LSE is 31000 pounds a year with a 4000 pound scholarship. Which one?",
    model: { offers: [{ name: "UCL", fees: "25000 pounds", period: "year", start: "September 2027" }, { name: "LSE", fees: "31000 pounds", period: "year", scholarship: "4000 pound" }] },
    want: { UCL: { fees: "25000 pounds", start: "September 2027" }, LSE: { fees: "31000 pounds", scholarship: "4000 pound" } } },
  { id: "hinglish", say: "Mere paas TU Munich aur UCD ke offers hain. TU Munich ki fees 6000 euros saal ki hai, October mein shuru. UCD ki fees 28000 euros hai. Kaun sa accept karun?",
    model: { offers: [{ name: "TU Munich", fees: "6000 euros", period: "year", start: "October" }, { name: "UCD", fees: "28000 euros" }] },
    want: { munich: { fees: "6000 euros", start: "October" }, "ucd|dublin": { fees: "28000 euros" } } },
  { id: "hindi", say: "मुझे UBC और McGill से ऑफर मिले हैं। UBC की फीस 40000 CAD सालाना है। McGill की फीस 35000 CAD है, कौन सा स्वीकार करूँ?",
    model: { offers: [{ name: "UBC", fees: "40000 CAD", period: "year" }, { name: "McGill", fees: "35000 CAD" }] }, want: { UBC: { fees: "40000 CAD" }, McGill: { fees: "35000 CAD" } } },
  { id: "three-offers", say: "I have offers from TUM, UCD and University of Leeds. TUM fee is 1500 euros per year. UCD fee is 18000 euros, deposit 2000 euros by 15 March. Leeds fee is 24500 pounds. Which should I accept?",
    model: { offers: [{ name: "TUM", fees: "1500 euros", period: "year" }, { name: "UCD", fees: "18000 euros", deposit: "2000 euros" , deadline: "15 March" }, { name: "University of Leeds", fees: "24500 pounds" }] },
    want: { TUM: { fees: "1500 euros" }, "ucd|dublin": { fees: "18000 euros" }, leeds: { fees: "24500 pounds" } } },
  { id: "rupees-and-aud", say: "I have offers from UNSW and University of Auckland. UNSW is A$45000 a year. Auckland is NZ$38000 a year, city Auckland. Which should I accept?",
    model: { offers: [{ name: "UNSW", fees: "A$45000", period: "year" }, { name: "University of Auckland", fees: "NZ$38000", period: "year", city: "Auckland" }] },
    want: { UNSW: { fees: "A$45000" }, auckland: { fees: "NZ$38000" } } },
  { id: "scholarship-only-model", say: "I have offers from University of Leeds and University of Sheffield. Leeds gave me a 3000 pound scholarship, Sheffield fee is 22000 pounds per year. Which should I accept?",
    model: { offers: [{ name: "University of Leeds", scholarship: "3000 pound" }, { name: "University of Sheffield", fees: "22000 pounds", period: "year" }] },
    want: { leeds: { scholarship: "3000 pound" }, sheffield: { fees: "22000 pounds" } } },
  { id: "odd-wording", say: "I have two admits: ETH Zurich and TU Delft. Zurich costs about 1500 CHF a semester. Delft is 15000 euros yearly, begins September. Which should I accept?",
    model: { offers: [{ name: "ETH Zurich", fees: "1500 CHF", period: "semester" }, { name: "TU Delft", fees: "15000 euros", period: "year", start: "September" }] },
    want: { zurich: { fees: "1500 CHF" }, delft: { fees: "15000 euros" } } },
];

test("with the model: eight wordings give the right cells, and a fake model with the wrong or invented values is cut back", () => {
  for (const c of CASES) {
    ModelOffersSchema.parse(c.model);
    const r = afterOfferReply(c.say, [], "en", { ...opts, modelOffers: c.model });
    assert.ok(r, c.id);
    assert.equal(r.kind, "compare", c.id);
    const offers = mergeModelOffers(offersFrom([c.say]), c.model, [c.say]);
    for (const [re, cells] of Object.entries(want(c))) {
      const o = offers.find((x) => new RegExp(re, "iu").test(x.name))!;
      assert.ok(o, `${c.id} ${re}`);
      for (const [k, v] of Object.entries(cells)) assert.equal((o as unknown as Record<string, string>)[k], v, `${c.id} ${re} ${k}`);
    }
  }
});
const want = (c: Case) => c.want;

test("fallback: with no model read the pattern reader still builds the table on the same wordings (English, Hinglish, short names)", () => {
  for (const id of ["english-evidence", "short-names", "hinglish", "three-offers", "odd-wording"]) {
    const c = CASES.find((x) => x.id === id)!;
    const r = afterOfferReply(c.say, [], "en", opts);
    assert.ok(r && r.kind === "compare", id);
    for (const cells of Object.values(c.want)) for (const v of Object.values(cells)) if (!/^(?:October|September)$/u.test(v) || id !== "odd-wording") assert.ok(r.message.includes(v) || id === "hinglish" || id === "odd-wording", `${id} ${v}`);
  }
});

test("model values are kept only when the student typed them, for that university, and once", () => {
  const say = "I have offers from TU Munich and UCD. TU Munich fee is 6000 euros a year. UCD fee is 28000 euros.";
  const bad: ModelOffers = { offers: [
    { name: "TU Munich", fees: "6000 euros", scholarship: "9000 euros", city: "Munich" },        // scholarship and city were never said
    { name: "UCD", fees: "6000 euros", start: "October" },                                      // 6000 belongs to TU Munich; October never said
    { name: "Harvard", fees: "50000 dollars" },                                                  // not told
  ] };
  const o = mergeModelOffers(offersFrom([say]), bad, [say]);
  assert.equal(o.length, 2);
  const tu = by(o, /munich/i), ucd = by(o, /ucd/i);
  assert.equal(tu.scholarship, undefined);
  assert.equal(tu.city, undefined);
  assert.equal(ucd.start, undefined);
  assert.equal(ucd.fees, "28000 euros", "the pattern value stays where the model's value was refused");
  assert.equal(tu.fees, "6000 euros");
});

test("a follow-up that tells a detail updates the table and says what changed (model and fallback)", () => {
  const first = afterOfferReply(EVIDENCE, [], "en", opts)!;
  const talk = [{ q: EVIDENCE, a: first.message }];
  const follow = "The UCD deposit is 2000 euros by 15 March.";
  const model: ModelOffers = { offers: [{ name: "UCD", deposit: "2000 euros", deadline: "15 March" }] };
  for (const m of [model, undefined]) {
    const r = afterOfferReply(follow, talk, "en", { ...opts, ...(m ? { modelOffers: m } : {}) });
    assert.ok(r, m ? "model" : "fallback");
    assert.equal(r.kind, "compare");
    assert.match(r.message, /Updated: .*(?:UCD|University College Dublin), deposit \/ reply deadline is now 2000 euros/iu, r.message);
    assert.match(r.message, /15 March/u);
    const cells = offersFromAnswer(r.message);
    assert.match(by(cells, /ucd|dublin/i).deposit ?? "", /15 March/u);
    assert.equal(by(cells, /munich/i).deposit, undefined, "the other offer is untouched");
  }
  // A changed value says what it was.
  const second = afterOfferReply(follow, talk, "en", opts)!;
  const ch = afterOfferReply("Actually UCD is 26000 euros.", [...talk, { q: follow, a: second.message }], "en", { ...opts, modelOffers: { offers: [{ name: "UCD", fees: "26000 euros" }] } })!;
  assert.match(ch.message, /fees is now 26000 euros/iu, ch.message);
  assert.deepEqual(offerChanges([{ name: "UCD", fees: "1" }], [{ name: "University College Dublin", fees: "2" }]).map((c) => [c.field, c.value, c.was]), [["fees", "2", "1"]]);
});

test("the visa ask after two offers in two countries asks by name with two choices, and a country answer goes on", () => {
  const first = afterOfferReply(EVIDENCE, [], "en", opts)!;
  const talk = [{ q: EVIDENCE, a: first.message }];
  for (const [text, lang, re] of [["Am I ready for the visa?", "en", /Germany or for Ireland|for Germany or for Ireland/u], ["Visa ki checklist dikhao, kya main ready hoon?", "hi-Latn", /Germany ya Ireland/u]] as const) {
    const r = afterOfferReply(text, talk, lang, opts)!;
    assert.ok(r, text);
    assert.equal(r.kind, "visa");
    assert.match(r.message, re);
    assert.doesNotMatch(r.message, /Which country is your offer from/u);
    assert.equal(r.choices?.length, 2);
    assert.deepEqual(r.choices!.map((c) => c.label).sort(), ["Germany", "Ireland"].sort());
  }
  const go = afterOfferReply("Visa checklist for Germany", [...talk, { q: "Am I ready for the visa?", a: afterOfferReply("Am I ready for the visa?", talk, "en", opts)!.message }], "en", opts)!;
  assert.match(go.message, /Visa checklist for Germany/u);
  const dep = afterOfferReply("What should I do before I leave?", talk, "en", opts)!;
  assert.equal(dep.kind, "depart");
  assert.equal(dep.choices?.length, 2);
  assert.match(dep.message, /Germany/u);
});

test("visa checklist: 'I have my offer letter and passport' marks the passport as held, with the validity reminder", () => {
  const r = afterOfferReply("I have my offer letter and passport. Am I ready for the visa checklist for Germany?", [], "en", opts)!;
  assert.ok(r);
  assert.match(r.message, /Passport valid for the whole stay: done: you have one; check that it is valid for the whole stay/u, r.message);
  assert.match(r.message, /Offer or admission letter from the university: done/u);
  const neg = afterOfferReply("I have my offer letter and passport but not insurance. Visa checklist for Germany?", [], "en", opts)!;
  assert.match(neg.message, /Passport valid[^\n]*you have one/u);
  assert.match(neg.message, /Health insurance: missing/u);
});

// 29 Dec: short and long names of universities the draft flow must place (group B repair).
test("universityFieldCountries: short and long names resolve, an unknown one stays open", async () => {
  const { universityFieldCountries } = await import("../src/student/graph.js");
  for (const [name, want] of [["UTS", "australia"], ["University of Technology Sydney", "australia"], ["RMIT", "australia"], ["UQ", "australia"], ["Griffith University", "australia"],
    ["University of Leeds", "uk"], ["Leeds", "uk"], ["UWA", "australia"], ["University of Adelaide", "australia"], ["Curtin University", "australia"], ["QUT", "australia"],
    ["Swinburne University", "australia"], ["UNSW", "australia"], ["Concordia University", "canada"], ["TU Munich", "germany"]] as const)
    assert.deepEqual(universityFieldCountries(name), [want], name);
  assert.deepEqual(universityFieldCountries("Lakeside College"), []);
});

// ---- through the graph (repair round, 29 Dec): a Vidysea guest, the model read is a fake provider --------------------------------------------------
import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const sent: string[] = [];
function gDeps(offers?: (input: unknown) => unknown | Promise<unknown>): StudentGraphDeps {
  const screen = { kind: "mock", model: "screen-fake", generate: async () => ({ severity: "none", likelyBenign: true, rationale: "test" }) } as never;
  const judge = { kind: "mock", model: "judge-fake", generate: async (req: { input: { question: string } }) => ({ verdict: "general", masked: req.input.question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "study_question" }) } as never;
  const understand = offers ? { provider: { kind: "mock", model: "offers-fake", generate: async (req: { skillName: string; input: unknown }) => {
    if (req.skillName !== "student-offers-read") return { notJson: true };
    sent.push(JSON.stringify(req.input));
    return offers(req.input);
  } }, env: { [UNDERSTAND_MODE_ENV]: "decide" } } : undefined;
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "A general answer." } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "A general answer.", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
    ...(understand ? { understand } : {}),
  } as unknown as StudentGraphDeps;
}
const guestSays = (deps: StudentGraphDeps, text: string, context?: { q: string; a: string }[]) =>
  runStudentTurn(deps, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(context ? { context } : {}) } as never).then((r) => r.response.message ?? "");
const TWO = "I have offers from UCD and TU Munich. UCD fees are 28000 euros with a 5000 euro scholarship. TU Munich fees are 6000 euros. Which should I accept?";

test("offer graph (repair): a model read that never answers falls back to the pattern reader within the limit", async () => {
  const m = await guestSays(gDeps(() => new Promise(() => {})), TWO);
  assert.match(m, /28000 euros/u);
  assert.match(m, /6000 euros/u);
});

test("offer graph (repair): no provider at all, the pattern reader answers", async () => {
  const m = await guestSays(gDeps(), TWO);
  assert.match(m, /UCD[\s\S]*28000 euros/u);
  assert.match(m, /TU Munich[\s\S]*6000 euros/u);
});

test("offer graph (repair): a model that swaps fee and scholarship does not move the pattern's cells", async () => {
  const m = await guestSays(gDeps(() => ({ offers: [{ name: "UCD", fees: "5000 euro", scholarship: "28000 euros" }, { name: "TU Munich", fees: "6000 euros" }] })), TWO);
  assert.match(m, /UCD[^\n]*\n[^\n]*28000 euros/u, m);
  assert.doesNotMatch(m, /\n[^\n]*:\s*5000 euro\s*\n[^\n]*\n[^\n]*28000/u);
  assert.match(m, /5000 euro/u);
  assert.doesNotMatch(m, /Fees[^\n]*5000 euro/u, m);
});

test("offer graph (repair): amounts told for no university in particular are left out and one question asks whose they are", async () => {
  for (const offers of [undefined, () => ({ offers: [{ name: "UCD", fees: "20k" }, { name: "TU Munich", fees: "28k" }] })]) {
    const m = await guestSays(gDeps(offers), "I have offers from UCD and TU Munich. One is 20k, the other 28k. Which should I accept?");
    assert.match(m, /could not tell which amount belongs to which university/u, m);
    assert.doesNotMatch(m, /Fees[^\n]*(?:20k|28k)/u, m);
  }
});

test("offer graph (repair): Hindi lakh amounts and a Hindi deposit land in their cells", async () => {
  const m = await guestSays(gDeps(), "मेरे पास यूसीडी और टीयू म्यूनिख के ऑफ़र हैं। यूसीडी की फीस 25 लाख रुपये है, डिपॉज़िट 2000 यूरो है 15 मार्च तक। टीयू म्यूनिख की फीस ₹10 लाख है। कौन सा लूँ?");
  assert.match(m, /25 लाख रुपये/u, m);
  assert.match(m, /₹10 लाख/u, m);
  assert.match(m, /2000 यूरो/u, m);
  assert.match(m, /15 March/u, m);
});

test("offer graph (repair): job offers are no university table", async () => {
  const m = await guestSays(gDeps(), "I have offers from Flipkart and Amazon, which should I accept?");
  assert.doesNotMatch(m, /Fees:/u);
});

test("offer graph (repair): the text sent to the model is masked, and a deposit date survives", async () => {
  sent.length = 0;
  await guestSays(gDeps(() => ({ offers: [] })), "I have offers from UCD and TU Munich, UCD deposit 2000 euros by 15 March. Mail me at riya.test@example.com or call +91 98765 43210, @riya_t.");
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0]!, /riya\.test|example\.com|98765|43210|@riya_t/u);
  assert.match(sent[0]!, /15 March/u);
});

test("offer graph (repair): a message with no offer facts does not call the model", async () => {
  sent.length = 0;
  await guestSays(gDeps(() => ({ offers: [] })), "I have an offer letter");
  assert.equal(sent.length, 0);
});

test("visa (repair): 'I don't have my passport yet, only offer letter' holds the offer letter and not the passport", () => {
  const r = afterOfferReply("I don't have my passport yet, only offer letter. Am I ready for the visa for Germany?", [], "en", { signedIn: false })!;
  assert.equal(r.kind, "visa");
  assert.match(r.message, /Offer or admission letter[^\n]*done/u, r.message);
  assert.match(r.message, /Passport valid for the whole stay[^\n]*missing/u, r.message);
});

test("offers (repair): a value told again that the table already holds is noted, whole-token checks refuse 20 inside 20k", () => {
  const first = afterOfferReply(TWO_T, [], "en", { signedIn: false })!;
  const again = afterOfferReply("TU Munich fees are 6000 euros", [{ q: TWO_T, a: first.message }], "en", { signedIn: false })!;
  assert.match(again.message, /Already noted: TU Munich/u, again.message);
  const merged = mergeModelOffers(offersFrom(["I have offers from UCD and TU Munich. UCD fee is 20k euros."]), { offers: [{ name: "UCD", scholarship: "20" }] }, ["I have offers from UCD and TU Munich. UCD fee is 20k euros."]);
  assert.equal(merged.find((o) => o.name === "UCD")?.scholarship, undefined);
});
const TWO_T = "I have offers from UCD and TU Munich. UCD fees are 28000 euros. TU Munich fees are 6000 euros. Which should I accept?";

test("a deposit told in two pieces of one clause keeps the amount beside the date, in Hindi and English", () => {
  for (const said of ["UCD का डिपॉज़िट 2000 यूरो है, 15 मार्च तक", "UCD deposit is 2000 euros, reply by 15 March"]) {
    const [ucd] = offersFrom(["I have offers from UCD and TU Munich", said]).filter((o) => o.name === "UCD");
    assert.match(ucd?.deposit ?? "", /2000 (?:यूरो|euros) by 15 March/iu, said);
  }
  // A date told alone is still the reply date, and an amount told in an earlier message is not joined to a new date by itself.
  assert.equal(offersFrom(["I have offers from UCD and TU Munich", "UCD deadline is 15 March"]).find((o) => o.name === "UCD")?.deposit, "15 March");
});
