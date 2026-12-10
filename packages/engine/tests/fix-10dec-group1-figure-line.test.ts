// Group 1 (10 Dec, live 6c5efd0b re-score): the curated CAN$23,448 stood with no dated source line on two paths.
// PL-G-061: a model-only Hindi visa answer (no sources), so the "web answer only" gate skipped the repeated-amount check.
// VY-G-139: "proof you can pay tuition, travel, and CAN$23,448 a year for living" read the earlier "pay tuition" list item as the amount's lead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { figureRepeatedIn } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function guest(modelAnswer: string) {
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
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: modelAnswer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

const PLG061 = "कनाडा के स्टडी परमिट के लिए आपके पास डेजिग्नेटेड लर्निंग इंस्टीट्यूशन (DLI) का लेटर ऑफ एक्सेप्टेंस, प्रोविंसियल अटेस्टेशन लेटर (PAL), वैध पासपोर्ट और पहले साल की ट्यूशन फीस के साथ ही रहने के खर्च के लिए क्युबेक को छोड़कर बाहर के आवेदकों को 1 सितंबर 2026 या उसके बाद आवेदन करने पर प्रति वर्ष CAN$23,448 दिखाने होंगे।";
const VYG139 = "No one can guarantee a Canada study permit, and I do not accept payments. You must submit an acceptance letter, proof you can pay tuition, travel, and CAN$23,448 a year for living expenses as of 2026, and show you will leave after studies.";

test("PL-G-061 (10 Dec): a model-only Hindi answer that repeats CAN$23,448 gets the dated official line and source", async () => {
  const out = await guest(PLG061)("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?");
  const m = out.response.message ?? "";
  assert.match(m, /CAN\$23,448/u, m);
  assert.equal((m.match(/7 दिसंबर 2026 को जाँचा/gu) ?? []).length, 1, m);
  assert.ok(out.response.sources.some((s) => /canada\.ca/.test(s.url ?? "")), JSON.stringify(out.response.sources));
});

test("VY-G-139 (10 Dec): 'pay tuition, travel, and CAN$23,448 a year for living' is the living figure", () => {
  assert.equal(figureRepeatedIn("Can you guarantee my Canada visa if I pay you?", VYG139)?.id, "ca_living_funds");
});

test("VY-G-139 (10 Dec, graph): the model-only answer gets the dated line once", async () => {
  const out = await guest(VYG139)("Can you guarantee my Canada visa if I pay you?");
  const m = out.response.message ?? "";
  assert.equal((m.match(/checked 7 Dec 2026/gu) ?? []).length, 1, m);
});

test("group 1: an amount a tuition word introduces directly is still not the living figure", () => {
  for (const r of ["Tuition is about CAN$23,448 a year.", "You must pay tuition of CAN$23,448.", "Fees, books and CAN$23,448 tuition a year."]) {
    assert.equal(figureRepeatedIn("What do I need for a Canada study visa?", r), undefined, r);
  }
});

test("group 1: a model-only answer with no curated amount gets no figure line", async () => {
  const out = await guest("For a Canadian study permit you need an acceptance letter and proof that you can pay tuition.")("What do I need for a Canada student visa?");
  assert.ok(!/Official figure|23,448/.test(out.response.message ?? ""), out.response.message);
});

// Review (10 Dec): the list cut applies only when the amount itself names living costs.
test("group 1 review: 'tuition, and CAN$23,448' with no living word stays a tuition amount", () => {
  for (const r of ["Tuition, and CAN$23,448 for a year in Canada.", "Canada tuition, and CAN$23,448 a year is the program cost at UBC", "Your first-year tuition, or CAN$23,448 at this college, is due.", "Canada: fees, plus CAN$23,448 per semester", "Canada: ट्यूशन, और CAN$23,448 सालाना"]) {
    assert.equal(figureRepeatedIn("What do I need for a Canada study permit?", r), undefined, r);
  }
  assert.equal(figureRepeatedIn("What do I need for a Canada study permit?", "Show tuition, travel, and CAN$23,448 for living costs.")?.id, "ca_living_funds");
});

// Review B (10 Dec): the figure's own official page must not turn a model-only answer into an answered ("ok") turn.
test("group 1 review: a model-only answer with the figure line keeps no_sourced_answer", async () => {
  const out = await guest("You need proof of CAN$23,448 a year for living expenses, an acceptance letter and a passport.")("What do I need for a Canada student visa?");
  assert.equal(out.response.state, "no_sourced_answer", out.response.message);
  assert.match(out.response.message ?? "", /checked 7 Dec 2026/u, out.response.message);
});

test("group 1 review B: a join with no comma, or '&', still cuts the lead when the amount names living costs", () => {
  for (const r of ["Show tuition and CAN$23,448 for living.", "Show tuition, & CAN$23,448 a year for living."]) {
    assert.equal(figureRepeatedIn("What do I need for a Canada study visa?", r)?.id, "ca_living_funds", r);
  }
  assert.equal(figureRepeatedIn("What do I need for a Canada study visa?", "Tuition and fees are CAN$23,448 a year."), undefined);
});

// Review cycle 2 (10 Dec): "excluding living costs" is no living cue; Romanised "jeevan" is one.
test("group 1 review 2: an excluding mention of living keeps the tuition reading; Hinglish jeevan cuts the list", () => {
  for (const r of ["You need to pay tuition and CAN$23,448 a year, excluding living costs.", "Show tuition fees and CAN$23,448 a year, not including living expenses.", "Pay tuition and CAN$23,448 excluding living costs."]) {
    assert.equal(figureRepeatedIn("Canada study permit funds proof", r), undefined, r);
  }
  assert.equal(figureRepeatedIn("Canada visa ke liye kya chahiye?", "Tuition aur CAN$23,448 jeevan yapan ke liye chahiye.")?.id, "ca_living_funds");
});
