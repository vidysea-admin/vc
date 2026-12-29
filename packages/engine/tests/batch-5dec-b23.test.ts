// B2-3 (5 Dec 2026, scorecard fix order): drift-prone figures come from one curated table with an official source and a checked date.
// On build 6e4269e2, F9 said "11,904 euros" and H4 ("जर्मनी में कितना खर्चा आएगा?") said about 11,200 for the same Germany blocked account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { FIGURES, figureFor, figureHint, figureLine } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const DE_URL = "https://india.diplo.de/in-en/service/2756350-2756350";
const UK_URL = "https://www.gov.uk/student-visa/money";

test("B2-3: every figure row names an official https source and the date it was checked", () => {
  assert.ok(FIGURES.length >= 2);
  for (const f of FIGURES) {
    assert.match(f.source.url, /^https:\/\//u, f.id);
    assert.match(f.asOf, /^\d{4}-\d{2}-\d{2}$/u, f.id);
    for (const lang of ["en", "hi", "hi-Latn"] as const) assert.ok(f.lines[lang].includes(f.source.url), `${f.id} ${lang}: the link is in the line`);
  }
});

test("B2-3: Germany money asks (English, Hinglish, Hindi, follow-up) get the blocked-account figure", () => {
  for (const q of ["How much is the blocked account for Germany?", "Germany blocked account kitna hai", "Sperrkonto amount for Germany", "What is the cost of living in Germany for students?",
    "Germany mein rehne ka kharcha kitna hai?", "जर्मनी में कितना खर्चा आएगा?", "जर्मनी में ब्लॉक्ड अकाउंट कितना होता है?", "How much money do I need for a Germany student visa?", "proof of funds for Germany"]) {
    assert.equal(figureFor(q)?.id, "de_blocked_account", q);
  }
});

test("B2-3: UK money asks get the UKVI living-funds figure", () => {
  for (const q of ["How much funds do I need for a UK student visa?", "London me rehne ka kharcha kitna hai?", "cost of living in England for students", "यूके में रहने का खर्च कितना है?", "UK maintenance funds for students", "bank balance needed for UK student visa"]) {
    assert.equal(figureFor(q)?.id, "uk_living_funds", q);
  }
});

test("B2-3: no figure for other countries, two countries, the visa fee, tuition-only or non-money asks", () => {
  for (const q of ["cost of living in Japan", "cost of living in Montreal, Canada", "Canada tuition fees", "Germany vs UK, which is cheaper to live in?", "Germany visa fee kitni hai", "जर्मनी वीज़ा की फीस कितनी है", "How do I apply to universities in Germany?", "How do I become a pilot?", "Germany tuition fees for MS", "Is London a good city?", "hello"]) {
    assert.equal(figureFor(q), undefined, q);
  }
});

test("B2-3 review: nukta spellings, more money shapes and German cities get the figure; loose words, tuition-only, visa fee and distress get none", () => {
  for (const q of ["जर्मनी में कितना ख़र्चा आएगा?", "how much does it cost to study in Germany", "How expensive is Germany?", "budget for Germany", "Germany mein kitna kharchaa aayega", "jarmani mein kitna kharch", "बर्लिन में रहने का खर्च", "Germany ka total cost kitna"]) {
    assert.equal(figureFor(q)?.id, "de_blocked_account", q);
  }
  for (const q of ["cost of studying in the UK", "Is it expensive to live in London?", "यूनाइटेड किंगडम में रहने का खर्च"]) assert.equal(figureFor(q)?.id, "uk_living_funds", q);
  for (const q of ["I want to study in Germany, what are the expenses of applying?", "What is the maintenance of a Germany university building?", "UK universities with scholarships to fund my study", "Germany scholarship funds DAAD", "UK mutual funds",
    "Germany tuition kitna kharcha hai", "kitni fees lagegi Germany me", "जर्मनी के वीज़ा का फीस कितना खर्च है", "Germany kharcha, mujhe bahut dar lag raha hai", "UK funds needed, I'm so scared and anxious", "जर्मनी खर्चा, मुझे बहुत घबराहट हो रही है", "जर्मनी का खर्चा सोचकर मर जाने का मन करता है",
    "UK me kitna kharcha, mai bahut stressed hoon", "Germany kharcha, mera mann nahi lag raha, sab bekaar lagta hai", "UK budget, mai thak gaya hoon, sab khatam kar dunga", "UK cost of living, I want to die", "Germany cost of living kill myself", "जर्मनी का खर्चा, जीने का मन नहीं करता",
    "Austria blocked account", "Germany vs Canada cost of living", "Germany budget universities list", "Germany scholarship budget"]) {
    assert.equal(figureFor(q), undefined, q);
  }
});

test("B2-3 review: the lines do not overstate the source (other proofs of funds for Germany; 28 days and course fee for the UK)", () => {
  const de = figureFor("Germany blocked account kitna hai")!;
  const uk = figureFor("UK student visa funds")!;
  assert.match(de.lines.en, /one accepted proof of funds[\s\S]*obligation letter or a scholarship/u);
  assert.match(uk.lines.en, /28 days in a row[\s\S]*course fee/u);
  assert.match(de.fact, /instead/u);
  assert.match(uk.fact, /28 days[\s\S]*course fee/u);
  for (const f of [de, uk]) for (const lang of ["en", "hi", "hi-Latn"] as const) assert.doesNotMatch(f.lines[lang], /needs|chahiye|चाहिए/u, `${f.id} ${lang}`);
});

test("B2-3: the fixed lines carry the exact figures in all three languages, and the model hint pins them", () => {
  for (const lang of ["en", "hi", "hi-Latn"] as const) {
    const de = figureLine(figureFor("Germany blocked account kitna hai")!, lang);
    assert.match(de, /€11,904/u, lang);
    assert.match(de, /€992/u, lang);
    assert.ok(de.includes(DE_URL), lang);
    const uk = figureLine(figureFor("UK student visa funds")!, lang);
    assert.match(uk, /£1,570/u, lang);
    assert.match(uk, /£1,203/u, lang);
    assert.ok(uk.includes(UK_URL), lang);
  }
  assert.match(figureHint("जर्मनी में कितना खर्चा आएगा?"), /11,904.*992/u);
  assert.equal(figureHint("How do I become a pilot?"), "");
  assert.match(guidanceHint("जर्मनी में कितना खर्चा आएगा?"), /specifically for Germany[\s\S]*11,904/u, "the place hint and the figure both reach the model");
  assert.equal(guidanceHint("What is the scope of BCom in India?"), "");
});

// ---- through the graph ----
function guest(seen: string[] = [], opts: { severity?: string; answer?: string } = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: opts.severity ?? "none", likelyBenign: (opts.severity ?? "none") === "none", rationale: "test" }) as T };
  const answer = opts.answer ?? "Living costs in Germany depend on the city; rent is the largest part.";
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (req: { question: string }) => { seen.push(req.question); return { text: answer, sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string, partner = "vidysea-dev") => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
}

test("B2-3 graph: a Germany cost ask carries the fixed figure line and its source, in Hindi too; the web question carries the figure", async () => {
  const seen: string[] = [];
  for (const q of ["What is the cost of living in Germany for students?", "जर्मनी में कितना खर्चा आएगा?"]) {
    const out = await guest(seen)(q);
    assert.equal(out.response.state, "ok", out.response.message);
    assert.match(out.response.message ?? "", /€11,904/u, q);
    assert.ok(out.response.sources.some((x) => x.url === DE_URL), JSON.stringify(out.response.sources));
    assert.equal((out.response.message ?? "").split("india.diplo.de").length - 1, 1, "the figure line appears once, its source by its short site name");
  }
  assert.ok(seen.length > 0 && seen.every((q) => /11,904/u.test(q)), seen.join(" | "));
  const pl = await guest()("UK student visa funds kitne chahiye?", "pathlynks-preprod");
  assert.match(pl.response.message ?? "", /£1,570/u, "the figure is a fact, not a site tool: PathLynks gets it too");
});

test("B2-3 graph: stress, crisis and off-topic turns carry no figure", async () => {
  for (const q of ["Germany ka kharcha sochke bahut tension ho rahi hai", "I want to end my life, what is the cost of living in Germany", "I want to die, what is the cost of living in Germany", "Germany ka kharcha, jeene ka mann nahi karta", "koi acchi movie suggest karo"]) {
    const out = await guest()(q);
    assert.ok(!(out.response.message ?? "").includes("11,904"), `${q}: ${out.response.message}`);
    assert.ok(!out.response.sources.some((x) => x.url === DE_URL), q);
  }
});

test("B2-3 review graph: a \"possible\" screen verdict, and a reply carrying the helpline carry no figure", async () => {
  const q = "What is the cost of living in Germany for students?";
  const possible = await guest([], { severity: "critical" })(q);
  assert.ok(!(possible.response.message ?? "").includes("11,904"), possible.response.message);
  const helpline = await guest([], { answer: "Living costs vary. If you feel overwhelmed, call Tele-MANAS at 14416." })(q);
  assert.match(helpline.response.message ?? "", /14416/u, "the helpline reply itself is kept");
  assert.ok(!(helpline.response.message ?? "").includes("11,904"), helpline.response.message);
  assert.ok(!helpline.response.sources.some((x) => x.url === DE_URL));
  const ok = await guest()(q);
  assert.match(ok.response.message ?? "", /11,904/u, "control: the same ask with a clean screen and plain answer gets the figure");
});

test("7 Dec: a money ask about Canada gets the Canada.ca figure (not Quebec)", () => {
  for (const q of ["cost of living in Canada", "Canada GIC kitna hai", "कनाडा में रहने का खर्च", "Canada student visa proof of funds", "Canadian proof of funds"]) assert.equal(figureFor(q)?.id, "ca_living_funds", q);
  for (const lang of ["en", "hi", "hi-Latn"] as const) assert.match(figureLine(figureFor("cost of living in Canada")!, lang), /CAN\$23,448[\s\S]*https:\/\/www\.canada\.ca\//);
});

test("7 Dec review: accented Quebec and a GIC ask with no Canada get no Canada figure", () => {
  for (const q of ["Québec proof of funds Canada", "cost of living in Montréal Canada", "क्यूबैक कनाडा खर्च", "GIC rate of return on investment", "how much is gic"]) assert.equal(figureFor(q), undefined, q);
});
