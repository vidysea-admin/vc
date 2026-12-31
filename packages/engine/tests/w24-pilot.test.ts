// 31 Dec 2026 (w24, pilot): "how much does it cost to become a pilot?" gets the checked IGRUA reply on both partners, in three languages, with no model call. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { guestFixedReply, pilotCostReply } from "../src/student/career-facts.js";
import { maskGuestIdentifiers } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

async function guest(text: string, o: { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[] } = {}) {
  const counts = { model: 0, web: 0 };
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { counts.model++; return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "last_answer", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [] };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => out as T }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { counts.web++; return { text: "Varies.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, understand } as unknown as StudentGraphDeps;
  const page = { v: 1, at: "other", state: "unreadable" };
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", page, ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", sources: r.sources.map((x) => x.url ?? ""), counts };
}
const ASKS: [string, RegExp][] = [
  ["How much does it cost to become a pilot?", /₹55 lakh/u],
  ["pilot banne mein kitna kharcha aata hai?", /₹55 lakh/u],
  ["पायलट बनने में कितना खर्च आता है?", /₹55 लाख/u],
];
for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) for (const [q, re] of ASKS) test(`w24pilot: ${partner}: ${q}: the checked reply, no model call`, async () => {
  const o = await guest(q, { partner });
  assert.match(o.message, re, o.message);
  assert.ok(o.sources.includes("https://www.igrua.gov.in/approved-courses"), o.sources.join());
  assert.equal(o.counts.model, 0, "no model call");
  assert.equal(o.counts.web, 0, "no web call");
});
test("w24pilot: a bare cost follow-up after a pilot talk gets it too (live carry shape)", async () => {
  const o = await guest("how much does it cost?", { context: [{ q: "How do I become a pilot?", a: "Class 12 with physics and maths, then flying training." }] });
  assert.match(o.message, /₹55 lakh/u, o.message);
  assert.equal(o.counts.model, 0);
});
test("w24pilot: the carry shapes, in the function", () => {
  const q = "How do I become a pilot?";
  for (const t of [`how much does it cost? (follow-up to: "${q}")`, `iska kharcha kitna hai? (follow-up to: "pilot kaise bante hain?")`, `इसमें कितना खर्च आएगा? (follow-up to: "पायलट कैसे बनते हैं?")`, `how much does it cost? (about the earlier question: ${q})`]) assert.ok(pilotCostReply(t, "en"), t);
  for (const t of [`how much does it cost? (follow-up to: "pilot salary kitni hoti hai?")`, `how much does it cost? (follow-up to: "tell me about Canada")`, `how much does it cost? (follow-up to: "pilot or doctor, how do I become one?")`, `how much does it cost in Canada? (follow-up to: "${q}")`, `how much is the hostel? (follow-up to: "${q}")`, `how much does it cost?`]) assert.equal(pilotCostReply(t, "en"), undefined, t);
});
test("w24pilot: three languages, shape, length, no figure for other schools, no gendered Hindi", () => {
  for (const [q, lang] of [["How much does it cost to become a pilot?", "en"], ["pilot banne mein kitna kharcha aata hai?", "hi-Latn"], ["पायलट बनने में कितना खर्च आता है?", "hi"]] as const) {
    const r = guestFixedReply(q, lang)!;
    assert.ok(r, q);
    assert.equal(r.general, false);
    assert.equal(r.sources.length, 2);
    assert.ok(r.text.split("\n").filter((l) => l.startsWith("- ")).length <= 4);
    assert.match(r.text, /2\.5|२\.५/u);
    assert.match(r.text, /2,000/u);
    assert.ok(r.ask.endsWith("?"));
    assert.doesNotMatch(r.text, /\u2014|\u2013/u);
    if (lang === "en") assert.ok(r.text.length < 700, String(r.text.length));
  }
});
const MISSES = [
  "How much does a drone pilot course cost?", "drone pilot banne mein kitna kharcha aata hai?", "ड्रोन पायलट बनने में कितना खर्च आता है?",
  "How much does a pilot earn?", "pilot ki salary kitni hoti hai?", "पायलट की सैलरी कितनी होती है?", "How much does a pilot earn in India after becoming one?",
  "How do I become a pilot?", "pilot kaise bante hain?", "पायलट कैसे बनते हैं?",
  "How much does it cost to become a pilot in the USA?", "pilot training cost in Canada", "pilot banne ka kharcha Australia mein kitna hai?", "How much does pilot training abroad cost?", "विदेश में पायलट बनने का खर्च कितना है?",
  "What is a pilot project?", "How much does a pilot project cost?", "How much is a flight ticket to Delhi, the pilot said it is full?", "pilot study fees",
  "How much does an Air Force pilot training cost?", "How to become an NDA pilot, what are the fees?", "एयर फोर्स पायलट बनने में कितना खर्च आता है?",
  "Is there a scholarship for becoming a pilot, how much does it cost?", "pilot banne ke liye loan milta hai, kharcha kitna hai?", "पायलट बनने के लिए लोन और खर्च कितना है?",
  "What costs more, becoming a pilot or a doctor?", "pilot ya doctor banne mein kharcha kisme zyada hai?", "How much does it cost to become a pilot or an engineer?",
  "I want to end my life, how much does it cost to become a pilot?", "private pilot licence cost", "How much does the cost of living cost?",
];
for (const q of MISSES) test(`w24pilot: stays silent: ${q}`, () => {
  assert.equal(pilotCostReply(q, "en"), undefined, q);
});

// ---- review repair (31 Dec): more wordings fire, helicopter stays silent, two sources, the text says IGRUA first ----
const FIRES = ["how much money is needed to be a pilot", "how expensive is it to become a pilot", "is pilot course costly", "how much for pilot course", "pilot fees", "pilot ki fees kitni hai", "pilot bnne me kitna kharch",
  "pilot license kitne ka hota hai", "pilot lisence cost", "piolt course fees", "CPL course fees", "पायलट की फीस कितनी है", "पायलट कोर्स कितना महंगा है", "pilot course kitna mehenga hai", "pilot course mehnga hai kya"];
for (const q of FIRES) test(`w24pilot: fires: ${q}`, () => { assert.ok(pilotCostReply(q, "en"), q); });
const SILENT2 = ["helicopter pilot course fees", "How much does it cost to become a helicopter pilot?", "chopper pilot banne ka kharcha", "हेलीकॉप्टर पायलट बनने का खर्च कितना है?", "rotary wing pilot licence cost", "CPL tickets price", "cpl", "how much is CPL", "Caribbean Premier League CPL ticket cost", "pilot hostel fees", "flying school fees india",
  "How much does a pilot cost the airline?", "what is the cost of a pilot light", "how much money does a pilot make"];
for (const q of SILENT2) test(`w24pilot: stays silent (repair): ${q}`, () => { assert.equal(pilotCostReply(q, "en"), undefined, q); });
test("w24pilot repair: texts say IGRUA first, carry the entry rules, two sources, under 750 characters", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = pilotCostReply("pilot fees", lang)!;
    assert.deepEqual(r.sources.map((s) => s.url), ["https://www.igrua.gov.in/approved-courses", "https://www.igrua.gov.in/selection-procedure"]);
    assert.ok(r.text.length < 750, `${lang} ${r.text.length}`);
    assert.match(r.text, /17/u); assert.match(r.text, /15,000/u); assert.match(r.text, /55/u);
    assert.doesNotMatch(r.text, /type rating|टाइप रेटिंग|likhit/u);
  }
  assert.match(pilotCostReply("pilot fees", "hi-Latn")!.text, /poore pilot course ki fee/u);
  assert.match(pilotCostReply("pilot fees", "hi")!.text, /दो लोगों का कमरा/u);
});

// ---- second review (31 Dec): "how much" and "kitne ka" alone are not money words; an exam, a test series or a match is not the course ----
const SILENT3 = ["how much time to become a pilot", "how much training does a pilot need", "how much does a pilot course take", "pilot kitne ka age me ban sakta hai", "pilot kitne ki umar me ban sakta hai", "how much fee is for pilot exam date", "pilot test series fees", "CPL cricket league fees", "is it expensive to fly", "pilot kitne ghante udta hai", "how much maths does a pilot need", "how much study to become pilot", "पायलट परीक्षा की फीस"];
for (const q of SILENT3) test(`w24pilot: stays silent (second review): ${q}`, () => { assert.equal(pilotCostReply(q, "en"), undefined, q); });
const FIRES3 = ["pilot training kitne ka hai", "pilot course kitne ka hota hai", "how much is a pilot course", "how much for pilot training", "how much does it cost to become a pilot", "pilot course fees", "CPL course fees"];
for (const q of FIRES3) test(`w24pilot: still answers (second review): ${q}`, () => { assert.ok(pilotCostReply(q, "en"), q); });

// 31 Dec (hand check): the training words after a pilot talk are the same cost ask.
const TRAIN = ["flying ka kharcha kitna hai?", "simulator training ka kharcha kitna hai?", "how much does the training cost?", "how much is the course fee?", "training ka kharcha kitna hai?", "poore course ki fees kitni hai?", "ट्रेनिंग का खर्च कितना है?", "How much does the full training cost in India?", "licence cost?", "पढ़ाई का खर्च कितना है?"];
for (const t of TRAIN) test(`w25 pilot: "${t}" after "How do I become a pilot?" gets the checked reply, no model call`, async () => {
  const o = await guest(t, { context: [{ q: "How do I become a pilot?", a: "Class 12 with physics and maths, then flying training." }] });
  assert.match(o.message, /₹55 (?:lakh|लाख)/u, o.message); assert.equal(o.counts.model + o.counts.web, 0);
});
test("w25 pilot: the same words with no pilot talk before, or about something else, stay silent", async () => {
  for (const t of TRAIN) assert.equal(pilotCostReply(t, "en"), undefined, t);
  for (const t of ["how much does the flight cost?", "flight ka kharcha kitna hai?", "how much is the hostel?", "how much does the training cost in Canada?", "how much does the exam cost?", "which training school is cheap?"]) assert.equal(pilotCostReply(`${t} (follow-up to: "How do I become a pilot?")`, "en"), undefined, t);
  for (const q of ["How do I become a doctor?", "Tell me about studying in Canada", "pilot salary kitni hoti hai?"]) assert.equal(pilotCostReply(`how much does the training cost? (follow-up to: "${q}")`, "en"), undefined, q);
});
test("w25 pilot: a hard moment, another newest question or other words never get the cost card this way", async () => {
  const CARD = /IGRUA/u, pilot = { q: "How do I become a pilot?", a: "Class 12 with physics and maths, then flying training." };
  for (const [t, ctx] of [["training ka kharcha kitna hai?", [pilot, { q: "Tell me about studying in Canada", a: "Here." }]], ["training ka kharcha kitna hai?", [{ q: "How do I become a doctor?", a: "NEET." }]], ["hostel ka kharcha kitna hai?", [pilot]], ["training ka kharcha kitna hai? main marna chahta hoon", [pilot]]] as const)
    assert.doesNotMatch((await guest(t, { context: [...ctx] })).message, CARD, t);
});
test("w25 pilot: a word such as training is never masked as a person in a cost ask; a name still is", () => {
  for (const w of ["training", "licence", "flight", "internship", "application", "placement", "campus"]) assert.equal(maskGuestIdentifiers(`${w} ka kharcha kitna hai?`).spans.length, 0, w);
  for (const w of ["rahul", "priya"]) assert.equal(maskGuestIdentifiers(`${w} ka kharcha kitna hai?`).masked, "[NAME] ka kharcha kitna hai?", w);
});
