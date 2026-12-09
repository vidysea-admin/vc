// PL-G-014 (9 Dec, live re-score on eea387a9): the Hinglish follow-up "Aur fees kitni lagti hai?" got the bare English "I don't have a sourced
// answer for this yet." Two causes: (1) the institution check read the word before a sentence-opening "College"/"कॉलेज" ("hai. College ...",
// "mein, college ...") as a college's name, which switched the rupee-range exception off for the whole answer, so every range was removed;
// (2) the fixed no-answer line was English on Hindi and Hinglish turns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NO_SOURCED_ANSWER_BY_LANG, NO_SOURCED_ANSWER_TEXT, stressReplyBody } from "../src/student/lang.js";
import { withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const Q = "Aur fees kitni lagti hai?";
const REDIRECT = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc";
const BLOG = [{ title: "shiksha.com", url: REDIRECT }];

test("a sentence that opens with 'College' or 'कॉलेज' after a full stop or comma is not a named college", () => {
  const h = guidanceHint(Q);
  for (const [t, keep, lang] of [
    ["Engineering ki fees ₹1–8 lakh total hoti hai. College type par depend karta hai.", "₹1–8 lakh", "hi-Latn"],
    ["Engineering ki fees ₹1–8 lakh total hoti hai, MBBS ki ₹5–80 lakh. College type par sab depend karta hai.", "₹5–80 lakh", "hi-Latn"],
    ["Fees alag hoti hai. Private mein, college ki fees ₹2 se ₹5 lakh saalana hoti hai.", "₹2 se ₹5 lakh", "hi-Latn"],
    ["Engineering fees usually run ₹1 to ₹8 lakh in total. Colleges differ a lot, so check each one.", "₹1 to ₹8 lakh", "en"],
    ["इंजीनियरिंग की फीस ₹1 से ₹8 लाख तक होती है। कॉलेज के प्रकार पर निर्भर करता है।", "₹1 से ₹8 लाख", "hi"],
  ] as const) {
    const out = withoutUnsourcedAmounts(t, BLOG, lang, h) ?? "UNDEFINED";
    assert.ok(out.includes(keep), `${t}\n-> ${out}`);
  }
});

test("names before an institution noun are still caught", () => {
  const h = guidanceHint(Q);
  for (const t of [
    "Fees depend on the seat. At st xavier's college it is ₹2 to ₹5 lakh a year.",
    "Fees depend on the seat. apollo hospitals pays ₹3 to ₹6 lakh a year.",
    "फीस सीट पर निर्भर करती है। हिन्दू कॉलेज में फीस ₹20,000 से ₹50,000 है।",
    "Fees depend on the seat. At Hindu College it is ₹20,000 to ₹50,000.",
    // Review B (9 Dec): dotted short forms end in a full stop but are names.
    "Fees depend on the seat. Fees at p.e.s. university are ₹2 to ₹5 lakh a year.",
    "Fees depend on the seat. Fees at b.m.s. college are ₹2 to ₹5 lakh a year.",
    "फीस सीट पर निर्भर करती है। बी.एम.एस. कॉलेज में फीस ₹2 से ₹5 लाख है।",
    "फीस सीट पर निर्भर करती है। जी.एल.ए. यूनिवर्सिटी की फीस ₹2 से ₹5 लाख है।",
    "Fees vary. d.a.v. college charges ₹20,000 to ₹50,000 a year.",
    "फीस सीट पर निर्भर करती है। डी.ए.वी. कॉलेज में फीस ₹20,000 से ₹50,000 है।",
  ]) {
    const out = withoutUnsourcedAmounts(t, BLOG, "en", h) ?? "";
    assert.ok(!/₹\d/u.test(out), `${t}\n-> ${out}`);
  }
});

function guest(answer: string, plain: string) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: plain } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: answer === "" ? [] : BLOG })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

test("PL-G-014 graph: a web fees answer whose later sentence opens with 'College' keeps its rupee ranges", async () => {
  const out = await guest("Engineering ki fees aam taur par ₹1 lakh se ₹8 lakh total hoti hai, aur MBBS ki ₹5 lakh se ₹80 lakh. College type par sab depend karta hai.", "")(Q);
  const m = out.response.message ?? "";
  assert.match(m, /₹1 lakh se ₹8 lakh/u, m);
  assert.ok(!m.includes(NO_SOURCED_ANSWER_TEXT), m);
});

test("the no-answer line follows the turn's language; English is unchanged", async () => {
  assert.equal(NO_SOURCED_ANSWER_BY_LANG.en, NO_SOURCED_ANSWER_TEXT);
  const hl = (await guest("", "")("Engineering aur medical ki fees kitni lagti hai?")).response;
  assert.equal(hl.state, "no_sourced_answer");
  assert.ok((hl.message ?? "").startsWith(NO_SOURCED_ANSWER_BY_LANG["hi-Latn"]), hl.message);
  assert.ok(!(hl.message ?? "").includes(NO_SOURCED_ANSWER_TEXT), hl.message);
  const hi = (await guest("", "")("इंजीनियरिंग और मेडिकल की फीस कितनी लगती है?")).response;
  assert.ok((hi.message ?? "").startsWith(NO_SOURCED_ANSWER_BY_LANG.hi), hi.message);
  const en = (await guest("", "")("How much do engineering and medical courses cost?")).response;
  assert.ok((en.message ?? "").startsWith(NO_SOURCED_ANSWER_TEXT), en.message);
});

test("a localized no-answer line never stands inside an answer that has sources", async () => {
  for (const l of ["hi", "hi-Latn"] as const) assert.ok(!/sourced answer/u.test(NO_SOURCED_ANSWER_BY_LANG[l]));
});

test("review (9 Dec): under a distress turn the Hindi and Hinglish no-answer lines are replaced like the English one", () => {
  for (const [l, turn] of [["hi", "मैं बहुत परेशान हूँ"], ["hi-Latn", "main bahut pareshan hoon"], ["en", "I am very stressed"]] as const) {
    const out = stressReplyBody(`${NO_SOURCED_ANSWER_BY_LANG[l]} Career Library free hai.`, turn);
    assert.ok(!out.includes(NO_SOURCED_ANSWER_BY_LANG[l]), out);
    assert.ok(out.endsWith(" Career Library free hai."), out);
  }
});
