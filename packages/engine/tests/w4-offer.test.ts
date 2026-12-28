// 28 Dec 2026 (wave 4, unit "offer"): after-offer help. Compare offers, visa readiness, pre-departure list. All names and amounts are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterOfferAsk, afterOfferReply, offersFrom } from "../src/tools/after-offer.js";

const LANGS = ["en", "hi-Latn", "hi"] as const;
const opts = { signedIn: false };

test("offer: two offers in three languages give a side-by-side with gaps, one question and no 'accept this'", () => {
  const asks = {
    en: "I have offers from TU Munich and UCD, which should I accept?",
    "hi-Latn": "Mere paas TU Munich aur UCD ke offers hain, kaun sa accept karun?",
    hi: "मुझे TU Munich और UCD से ऑफर मिले हैं, कौन सा स्वीकार करूँ?",
  } as const;
  for (const lang of LANGS) {
    const r = afterOfferReply(asks[lang], [], lang, opts);
    assert.ok(r, lang);
    assert.equal(r.kind, "compare");
    assert.match(r.message, /TU Munich \| UCD/u, r.message);
    assert.match(r.message, lang === "en" ? /not told yet/u : lang === "hi" ? /अभी बताया नहीं/u : /abhi bataya nahi/u);
    assert.equal((r.message.match(/\?/gu) ?? []).length, 1, "one question back");
    assert.doesNotMatch(r.message, /you should accept|accept (?:TU|UCD)/iu);
  }
});

test("offer: three offers, values told in one message land under the right offer, and the money is repeated exactly", () => {
  const text = "I have offers from TU Munich, UCD and University of Leeds. TU Munich fees are €1,500 a year, starts October 2027. UCD tuition is 18,000 euros, deposit by 15 March 2027. Leeds fee is £24,500 with a scholarship of £3,000.";
  const o = offersFrom([text]);
  assert.equal(o.length, 3, JSON.stringify(o));
  const by = Object.fromEntries(o.map((x) => [x.name, x]));
  assert.equal(by["TU Munich"]!.fees, "€1,500");
  assert.equal(by["TU Munich"]!.start, "October 2027");
  assert.equal(by["UCD"]!.fees, "18,000 euros");
  assert.equal(by["UCD"]!.deposit, "15 March 2027");
  const leeds = o.find((x) => /leeds/iu.test(x.name))!;
  assert.equal(leeds.fees, "£24,500");
  assert.equal(leeds.scholarship, "£3,000");
  const r = afterOfferReply(`${text} Which should I accept?`, [], "en", opts)!;
  for (const exact of ["€1,500", "18,000 euros", "£24,500", "£3,000", "15 March 2027"]) assert.ok(r.message.includes(exact), exact);
  assert.match(r.message, /Germany: Official rule/u, "official work rule for the country of an offer");
  assert.ok(r.sources.length > 0 && r.sources.every((s) => /^https:\/\//u.test(s.url ?? "")));
});

test("offer: a leaning comes only with its reason and only when the fees are in one currency", () => {
  const same = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500. UCD fee is €18,000. Which should I accept?", [], "en", opts)!;
  assert.match(same.message, /TU Munich has the lower fees \(€1,500\)/u);
  assert.match(same.message, /the choice is yours/u);
  const mixed = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500. UCD fee is £18,000. Which should I accept?", [], "en", opts)!;
  assert.doesNotMatch(mixed.message, /lower fees/u);
});

test("offer: a follow-up that adds a missing value fills the table without a new ask word", () => {
  const first = afterOfferReply("I have offers from TU Munich and UCD, which should I accept?", [], "en", opts)!;
  assert.match(first.message, /What are the yearly fees for TU Munich\?/u);
  const talk = [{ q: "I have offers from TU Munich and UCD, which should I accept?", a: first.message }];
  const next = afterOfferReply("TU Munich fee is €2,000 a year", talk, "en", opts)!;
  assert.ok(next, "follow-up answered");
  assert.ok(next.message.includes("€2,000"));
  assert.match(next.message, /What are the yearly fees for UCD\?/u, "the next gap is asked");
  assert.equal(afterOfferReply("what is the weather like", talk, "en", opts), undefined);
});

test("offer: one offer, or no ask, is no comparison", () => {
  assert.equal(afterOfferAsk("I have an offer from TU Munich, which should I accept?", []), undefined);
  assert.equal(afterOfferAsk("Which university is best for computer science?", []), undefined);
});

test("offer: the visa checklist marks done, missing and not known from the student's words, with the official page", () => {
  const talk = [{ q: "I have an offer from TU Munich. I have my IELTS 7.0. I have not opened a blocked account yet.", a: "" }];
  for (const lang of LANGS) {
    const q = { en: "Am I ready for the visa?", "hi-Latn": "Kya main visa ke liye ready hoon?", hi: "क्या मैं वीज़ा के लिए तैयार हूँ?" }[lang];
    const r = afterOfferReply(q, talk, lang, opts)!;
    assert.ok(r, lang);
    assert.equal(r.kind, "visa");
    const rows = r.message.split("\n").filter((l) => /^\d\. /u.test(l));
    assert.equal(rows.length, 6);
    const word = { en: ["done", "missing", "not known"], "hi-Latn": ["ho gaya", "baaki hai", "pata nahi"], hi: ["हो गया", "बाकी है", "पता नहीं"] }[lang];
    assert.ok(rows[0]!.includes(word[0]!), rows[0]); // offer told
    assert.ok(rows[1]!.includes(word[1]!), rows[1]); // funds: not opened yet
    assert.ok(rows[3]!.includes(word[0]!), rows[3]); // english test with a score
    assert.ok(rows[4]!.includes(word[2]!), rows[4]); // passport: not told
    assert.ok(r.sources.some((s) => /diplo\.de/u.test(s.url ?? "")), "official German visa page");
    assert.doesNotMatch(r.message, /you will get|will be approved/iu);
  }
});

test("offer: a country without checked facts gets general steps and no figure; no country asks for it", () => {
  const r = afterOfferReply("Am I ready for the visa for Japan?", [], "en", opts)!;
  assert.match(r.message, /no checked visa figures for Japan/u);
  assert.equal(r.sources.length, 0);
  const none = afterOfferReply("Am I ready for the visa?", [], "en", opts)!;
  assert.match(none.message, /Which country is your offer from, so/u);
});

test("offer: a signed-in checklist also names the site's Visa Readiness page", () => {
  const r = afterOfferReply("Am I ready for the visa for Germany?", [], "en", { signedIn: true })!;
  assert.ok(r.sources.some((s) => /visa_readiness/u.test(s.url ?? "")));
});

test("offer: pre-departure list by time, in three languages, adapted to a country with official lines", () => {
  const asks = { en: "What do I do before I leave for Germany?", "hi-Latn": "Germany jaane se pehle kya karna hai?", hi: "जर्मनी जाने से पहले क्या करना है?" } as const;
  for (const lang of LANGS) {
    const r = afterOfferReply(asks[lang], [], lang, opts)!;
    assert.ok(r, lang);
    assert.equal(r.kind, "depart");
    const heads = { en: ["Now", "One month before", "The last week"], "hi-Latn": ["Abhi", "Ek mahina pehle", "Aakhri hafta"], hi: ["अभी", "एक महीना पहले", "आखिरी हफ्ता"] }[lang];
    let at = -1;
    for (const h of heads) { const i = r.message.indexOf(`\n\n${h}\n`); assert.ok(i > at, h); at = i; }
    assert.ok(r.sources.length > 0);
  }
  const jp = afterOfferReply("What do I do before I leave for Japan?", [], "en", opts)!;
  assert.match(jp.message, /no checked facts for Japan/u);
  assert.equal(jp.sources.length, 0);
});

test("offer: visa fee, page-location and unrelated asks are left to the other routes", () => {
  for (const q of ["How much is the Germany visa fee?", "Where is the pre-departure checklist?", "How long does visa processing take?", "Tell me about TU Munich"]) assert.equal(afterOfferAsk(q, []), undefined, q);
});

// ---- through the graph: a Vidysea guest, no model call is needed for these asks ---------------------------------------------------------------
import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function vidyseaGuest() {
  const screen = { kind: "mock", model: "screen-fake", generate: async () => ({ severity: "none", likelyBenign: true, rationale: "test" }) } as never;
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "x", sources: [] })),
    safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string, context?: { q: string; a: string }[]) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(context ? { context } : {}) } as never);
}

test("offer graph: a Vidysea guest comparing two offers gets the table, then a follow-up fills a gap", async () => {
  const ask = vidyseaGuest();
  const q1 = "I have offers from TU Munich and UCD, which should I accept?";
  const one = await ask(q1);
  const m1 = one.response.message ?? "";
  assert.equal(one.response.state, "ok");
  assert.match(m1, /TU Munich \| UCD/u, m1);
  const two = await ask("UCD fee is €18,000", [{ q: q1, a: m1.slice(0, 1000) }]); // the widget keeps 1000 characters of an answer
  assert.ok((two.response.message ?? "").includes("€18,000"), two.response.message);
});

test("offer graph: visa readiness and pre-departure on a Vidysea guest turn", async () => {
  const ask = vidyseaGuest();
  const v = await ask("Am I ready for the visa for Germany?");
  assert.match(v.response.message ?? "", /Visa checklist for Germany/u);
  assert.ok(v.response.sources.some((s) => /diplo\.de/u.test(s.url ?? "")));
  const p = await ask("What do I do before I leave for Germany?");
  assert.match(p.response.message ?? "", /Before you leave for Germany/u);
});
