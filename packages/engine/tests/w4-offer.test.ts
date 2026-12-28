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
    assert.match(r.message, /^TU Munich/mu, r.message);
    assert.match(r.message, /^UCD/mu, r.message);
    assert.doesNotMatch(r.message, /\|/u, "no raw table bars");
    assert.ok(r.message.length < 900, `${lang} ${r.message.length}`);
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
  assert.match(r.message, /official pages below/u, "work rules point to the official pages");
  assert.ok(r.sources.some((x) => /^work-de_/u.test(x.id)), "the German rule is a source");
  assert.ok(r.sources.length > 0 && r.sources.every((s) => /^https:\/\//u.test(s.url ?? "")));
});

test("offer: a leaning comes only with its reason and only when the fees are in one currency", () => {
  const same = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500 per year. UCD fee is €18,000 per year. Which should I accept?", [], "en", opts)!;
  assert.match(same.message, /TU Munich has the lower fees \(€1,500 per year\)/u);
  assert.match(same.message, /the choice is yours/u);
  const mixed = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500. UCD fee is £18,000. Which should I accept?", [], "en", opts)!;
  assert.doesNotMatch(mixed.message, /lower fees/u);
  // A1: a per-semester fee is not compared with a per-year fee.
  const periods = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500 per semester. UCD fee is €18,000 per year. Which should I accept?", [], "en", opts)!;
  assert.doesNotMatch(periods.message, /lower fees/u);
  assert.match(periods.message, /not for the same period/u);
  assert.match(periods.message, /€1,500 \(per semester\)/u);
});

test("offer: a follow-up that adds a missing value fills the table without a new ask word", () => {
  const first = afterOfferReply("I have offers from TU Munich and UCD, which should I accept?", [], "en", opts)!;
  assert.match(first.message, /What are the fees for TU Munich, and for what period\?/u);
  const talk = [{ q: "I have offers from TU Munich and UCD, which should I accept?", a: first.message }];
  const next = afterOfferReply("TU Munich fee is €2,000 a year", talk, "en", opts)!;
  assert.ok(next, "follow-up answered");
  assert.ok(next.message.includes("€2,000"));
  assert.match(next.message, /What are the fees for UCD, and for what period\?/u, "the next gap is asked");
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
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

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
  assert.match(m1, /^TU Munich/mu, m1);
  assert.doesNotMatch(m1, /\|/u);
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

// ---- repair round 1 (28 Dec): fire only on a told-offer turn, read fees and persons with care, continue our own reply -------------------------------
test("offer repair: documents, process and difficulty visa asks keep their present answer; readiness asks fire", () => {
  for (const q of ["what documents do I need for the visa", "visa ke liye kya documents chahiye", "what is the process to apply for the student visa", "Is the visa step for UK hard?"]) assert.equal(afterOfferAsk(q, []), undefined, q);
  for (const q of ["Am I ready for the visa?", "Am I set for the visa?", "visa ke liye main taiyaar hoon?", "क्या मैं वीज़ा के लिए तैयार हूँ?", "Give me a visa checklist"]) assert.equal(afterOfferAsk(q, []), "visa", q);
});

test("offer repair: offer as a verb, a bank or a friend's offer is no told offer", () => {
  for (const q of ["Does Leeds and Manchester offer MBA? which one is cheaper", "do TU Munich and RWTH offer english programmes? which is better", "Which loan offers lower interest, SBI or HDFC?", "TU Munich offers a free hostel, which should I pick?", "My friend got offers from TU Munich and UCD, which should he accept?"]) assert.equal(afterOfferAsk(q, []), undefined, q);
  assert.equal(afterOfferAsk("I have offers from SBI and HDFC loan, which should I accept?", []), undefined);
});

test("offer repair: an amount beside the name is that offer's fee; no fee, a waived fee and no scholarship are read", () => {
  const o = offersFrom(["I have offers from TU Munich, UCD and University of Leeds. TU Munich 1,500 euros a year. UCD has no tuition fee. Leeds did not give me a scholarship, fees £24,500 per year."]);
  const by = (n: string) => o.find((x) => x.name.includes(n))!;
  assert.equal(by("TU Munich").fees, "1,500 euros");
  assert.equal(by("TU Munich").feePeriod, "year");
  assert.equal(by("UCD").fees, "none");
  assert.equal(by("Leeds").scholarship, "none");
  assert.equal(by("Leeds").fees, "£24,500");
  assert.equal(by("Leeds").country, "uk", "University of Leeds has a country");
  const loan = offersFrom(["I have offers from TU Munich and UCD. TU Munich deposit is 500 euros. UCD living cost is 900 euros."]);
  assert.equal(loan[0]!.fees, undefined);
  assert.equal(loan[1]!.fees, undefined, "a living cost is no fee");
});

test("offer repair: Hinglish scholarship amount and a Devanagari name are read", () => {
  const o = offersFrom(["Mere paas TU Munich aur UCD ke offers hain. TU Munich scholarship hai 2000 euro ka. यूसीडी की फीस 18000 यूरो है"]);
  assert.equal(o.find((x) => x.name === "TU Munich")!.scholarship, "2000 euro");
  assert.equal(o.find((x) => x.name === "UCD")!.fees, "18000 यूरो");
});

test("offer repair: a friend's clause marks no visa step", () => {
  const talk = [{ q: "My friend has all his funds ready and a booked appointment but I have not booked an appointment. I have my passport and IELTS 7", a: "" }];
  const r = afterOfferReply("Am I ready for the visa?", talk, "en", opts)!;
  const rows = r.message.split("\n").filter((l) => /^\d\. /u.test(l));
  assert.match(rows[1]!, /not known/u, "funds: only the friend's");
  assert.match(rows[5]!, /missing/u, "appointment: mine is not booked");
  assert.match(rows[4]!, /done/u);
  assert.match(rows[3]!, /done/u);
});

test("offer repair: remembered facts mark visa steps but never become offers", () => {
  assert.equal(afterOfferReply("which should I accept?", [], "en", { signedIn: true, facts: ["offers: I have offers from TU Munich and UCD"] }), undefined);
  const r = afterOfferReply("Am I ready for the visa?", [], "en", { signedIn: true, facts: ["ielts_score: 7"] })!;
  assert.match(r.message.split("\n").find((l) => /^4\. /u.test(l))!, /done/u);
});

test("offer repair: a payment sign (personal account, crypto, pay today) puts the warning first and gives no leaning", () => {
  const r = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500 per year, UCD fee is €18,000 per year. The agent asks me to pay the deposit into a personal account today or lose the seat. Which should I accept?", [], "en", opts)!;
  assert.match(r.message, /^Please do not pay anything yet\. Confirm the payment details with the university itself/u);
  assert.doesNotMatch(r.message, /lower fees/u);
  const only = afterOfferReply("An agent says pay the deposit in crypto or lose my seat", [], "en", opts)!;
  assert.equal(only.kind, "fraud");
  assert.match(only.message, /official website/u);
  assert.equal(afterOfferReply("How do I pay my tuition fee for the course?", [], "en", opts), undefined);
});

test("offer repair: names and cells come back from our own table when the chat kept only the last turns", () => {
  const first = afterOfferReply("I have offers from TU Munich and UCD. TU Munich fee is €1,500 per year. UCD deposit by 15 March 2027. Which should I accept?", [], "en", opts)!;
  const cut = first.message.slice(0, 1000);
  const talk = [{ q: "thanks", a: "You are welcome." }, { q: "which is better?", a: cut }];
  const next = afterOfferReply("UCD fee is €18,000 per year", talk, "en", opts)!;
  assert.ok(next, "table names survive");
  assert.ok(next.message.includes("€1,500 (per year)") && next.message.includes("€18,000 (per year)") && next.message.includes("15 March 2027"), next.message);
  // a value the student corrects later wins
  const fixed = afterOfferReply("sorry, TU Munich fee is €1,800 per year", [{ q: "x", a: next.message.slice(0, 1000) }], "en", opts)!;
  assert.ok(fixed.message.includes("€1,800") && !fixed.message.includes("€1,500"));
});

test("offer repair: short follow-ups continue our offers or checklist reply; an unrelated ask in between ends it", () => {
  const first = afterOfferReply("I have offers from TU Munich and UCD, which should I accept?", [], "en", opts)!;
  const ours = [{ q: "I have offers from TU Munich and UCD, which should I accept?", a: first.message }];
  for (const q of ["ok so which is better?", "which of these should I pick?", "yes", "haan"]) assert.equal(afterOfferReply(q, ours, "en", opts)?.kind, "compare", q);
  assert.equal(afterOfferReply("which university is best for computer science?", ours, "en", opts), undefined);
  const between = [...ours, { q: "what is the weather like in Pune", a: "It is warm." }];
  assert.equal(afterOfferReply("ok so which is better?", between, "en", opts), undefined);
  const v = afterOfferReply("Am I ready for the visa for Germany?", [], "en", opts)!;
  const vt = [{ q: "Am I ready for the visa for Germany?", a: v.message }];
  const again = afterOfferReply("I have my passport and IELTS 7. No funds yet", vt, "en", opts)!;
  assert.equal(again.kind, "visa");
  const rows = again.message.split("\n").filter((l) => /^\d\. /u.test(l));
  assert.match(rows[1]!, /missing/u);
  assert.match(rows[3]!, /done/u);
  assert.match(again.message, /Visa checklist for Germany/u);
});

// ---- through the graph --------------------------------------------------------------------------------------------------------------------------
function graphDeps(): StudentGraphDeps {
  const screen = { kind: "mock", model: "screen-fake", generate: async () => ({ severity: "none", likelyBenign: true, rationale: "test" }) } as never;
  const judge = { kind: "mock", model: "judge-fake", generate: async (req: { input: { question: string } }) => ({ verdict: "general", masked: req.input.question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "study_question", tools: [] }) } as never;
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "A general answer." } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "A general answer.", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  } as unknown as StudentGraphDeps;
}
const guestOn = (partner: string) => (text: string, context?: { q: string; a: string }[]) => runStudentTurn(graphDeps(), { mode: "anonymous", text, publicPartner: partner, ...(context ? { context } : {}) } as never);

test("offer graph: only the Vidysea site is answered; a PathLynks guest turn is left as before", async () => {
  const r = await guestOn("pathlynks-preprod")("Am I ready for the visa for Germany?");
  assert.doesNotMatch(r.response.message ?? "", /Visa checklist/u);
});

test("offer graph: distress next to offer words is left to the existing path", async () => {
  const r = await guestOn("vidysea-dev")("I am very stressed and cannot sleep. I have offers from TU Munich and UCD, which should I accept?");
  assert.doesNotMatch(r.response.message ?? "", /side by side/u);
});

test("offer graph: a guest with only the last 3 turns of context and a 1,000-character cut still continues the table", async () => {
  const ask = guestOn("vidysea-dev");
  const q1 = "I have offers from TU Munich and UCD. TU Munich fee is €1,500 per year, which should I accept?";
  const one = await ask(q1);
  const table = (one.response.message ?? "").slice(0, 1000);
  const ctx = [{ q: "hello", a: "Hello." }, { q: "thanks", a: "You are welcome." }, { q: "ok so which is better?", a: table }];
  const two = await ask("UCD fee is €18,000 per year", ctx);
  const m = two.response.message ?? "";
  assert.ok(m.includes("€1,500 (per year)") && m.includes("€18,000 (per year)"), m);
});

test("offer graph: a signed-in Vidysea student continues the offers from the saved turns", async () => {
  const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
  const run = (text: string, messages: { role: "user" | "assistant"; text: string }[]) => runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps,
    { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text, memory: { messages, facts: [], revision: "r1" } } as never);
  const q1 = "I have offers from TU Munich and UCD, which should I accept?";
  const one = await run(q1, []);
  assert.match(one.response.message ?? "", /^TU Munich/mu);
  const two = await run("UCD fee is €18,000 per year", [{ role: "user", text: q1 }, { role: "assistant", text: one.response.message ?? "" }]);
  assert.ok((two.response.message ?? "").includes("€18,000 (per year)"), two.response.message);
});

test("offer repair 2: the pre-departure list is only about going abroad", () => {
  for (const s of ["what should I do before applying to universities", "Can I work part-time before I leave?", "what to do before leaving for the interview", "what should I do before I leave the house"]) {
    assert.equal(afterOfferAsk(s, []), undefined, s);
  }
  for (const s of ["what to do before I fly to Germany", "before I leave India what should I prepare", "pre-departure checklist please", "what should I do before my flight"]) {
    assert.equal(afterOfferAsk(s, []), "depart", s);
  }
  assert.equal(afterOfferAsk("what should I do before I leave", ["I got a visa for Germany"]), "depart");
  assert.equal(afterOfferAsk("what should I do before I leave", []), undefined);
});

test("offer repair 2: a scholarship amount is only one that stands at the scholarship; a fee beside it is not one", () => {
  const sch = (text: string) => offersFrom([`I have offers from UCD and TU Munich. ${text}`]).find((o) => o.name === "UCD")!;
  assert.equal(sch("UCD fee €8,000 per year with scholarship").scholarship, "yes");
  assert.equal(sch("UCD fee €1,000 per year after a 50% waiver").scholarship, "yes");
  assert.equal(sch("UCD scholarship €2,000").scholarship, "€2,000");
  assert.equal(sch("UCD gives a €2,000 scholarship").scholarship, "€2,000");
});

test("offer repair 2: a fee follow-up right after our table continues the table", () => {
  const first = afterOfferReply("I have offers from TU Munich and UCD, which should I accept?", [], "en", opts)!;
  for (const q of ["what about fees?", "fees ka kya?"]) {
    const r = afterOfferReply(q, [{ q: "I have offers from TU Munich and UCD, which should I accept?", a: first.message }], "en", opts);
    assert.equal(r?.kind, "compare", q);
  }
});

test("offer repair 2: a visa ask about someone else, wishes and questions tick nothing, two countries ask which", () => {
  assert.equal(afterOfferAsk("my sister has an offer from UCL and a visa ready", []), undefined);
  const r = afterOfferReply("am I ready for the visa?", [{ q: "I want to have insurance. If I get IELTS 7 I will go to Germany. Will an IELTS of 5.5 be enough?", a: "" }], "en", opts)!;
  assert.ok(r && r.kind === "visa");
  assert.doesNotMatch(r.message, /(?:insurance|English)[^\n]*done/iu, r.message);
  const two = afterOfferReply("Am I ready for the visa?", [{ q: "I have offers from TU Munich and UCD. The weather in Dublin is cold.", a: "" }], "en", opts)!;
  assert.ok(two && two.kind === "visa");
  assert.match(two.message, /which country/iu, two.message);
});
