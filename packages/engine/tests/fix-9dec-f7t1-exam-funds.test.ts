import { test } from "node:test";
import assert from "node:assert/strict";

// Live 9 Dec on 00137-8bp, Vidysea guest F7 turn 1: "What IELTS score do I need for Canada?" came back with the Canada living-funds figure
// (CAN$23,448) and a literal "[USER_INSTRUCTION]" in the text. fundsHint gave every Canada question the funds figure, and the grounded
// answer's cleanup only dropped [1]-style citation marks.

test("F7 t1: an exam-score question about Canada, the UK or Germany gets no funds figure", async () => {
  const { fundsHint } = await import("../src/tools/catalog.js");
  for (const [dest, q] of [
    ["canada", "What IELTS score do I need for Canada?"],
    ["uk", "What IELTS band is needed for the UK?"],
    ["germany", "Which TOEFL score do German universities need? I want to study in Germany"],
    ["canada", "Canada ke liye IELTS kitna chahiye?"],
    ["canada", "Is UCAT needed for medicine in Canada?"],
  ] as const) assert.equal(fundsHint(dest, q), "", q);
});

test("F7 t1 negatives: a Canada visa or funds ask, or an exam ask that also asks money, keeps the funds figure", async () => {
  const { fundsHint, figureHint } = await import("../src/tools/catalog.js");
  assert.notEqual(fundsHint("canada", "What documents do I need for a Canada study visa?"), "");
  assert.notEqual(fundsHint("canada", "i want to do masters in canada"), "");
  // A direct money ask gets the figure through figureHint (fundsHint stays silent there by design).
  assert.notEqual(figureHint("IELTS score and proof of funds for a Canada study permit?"), "");
  assert.notEqual(fundsHint("canada", "IELTS score for a Canada study visa?"), "");
  assert.notEqual(fundsHint("germany", "i want btech from germany"), "");
  // Review (9 Dec): plain words and cost asks beside an exam keep the figure.
  assert.notEqual(fundsHint("germany", "i sat 12th, want btech in germany"), "");
  assert.notEqual(fundsHint("germany", "low neet score, can i study in germany?"), "");
  assert.notEqual(fundsHint("canada", "what is the cost for studying in canada with 6 band"), "");
  assert.notEqual(figureHint("canada me kitne paise chahiye, sat score 1200"), "");
});

test("F7 t1: the grounded answer drops bracketed upper-case markers, keeps the masked placeholders", async () => {
  const { groundedGuidance } = await import("../src/student/lang.js");
  const answer = (text: string) => groundedGuidance({ answer: async () => ({ text, sources: [] }) } as never, { question: "q", replyLang: "en" }, 2000);
  const a = await answer("You show CAN$23,448 a year for living expenses [USER_INSTRUCTION]. See [SYSTEM NOTE] too [2].");
  assert.ok(a && a.kind === "answer");
  assert.equal((a as { text: string }).text, "You show CAN$23,448 a year for living expenses. See too.");
  const b = await answer("Hi [NAME], ask [SCHOOL] about it. Take the [IELTS] test or the [UK VI] route.");
  assert.equal((b as { text: string }).text, "Hi [NAME], ask [SCHOOL] about it. Take the [IELTS] test or the [UK VI] route.");
});

test("F7 t1: the non-grounded answer drops the same markers", async () => {
  const { generalGuidance } = await import("../src/student/lang.js");
  const provider = { generate: async () => ({ answer: "IELTS is set by each college [USER_INSTRUCTION].", inScope: true }) } as never;
  const a = await generalGuidance(provider, { question: "q", replyLang: "en" }, 2000);
  assert.equal(a && a.kind === "answer" ? a.text : "", "IELTS is set by each college.");
});

test("F7 t1 follow-up: mixed-case role markers such as [User prompt] are dropped too, ordinary brackets stay", async () => {
  const { groundedGuidance } = await import("../src/student/lang.js");
  const answer = async (text: string) => {
    const r = await groundedGuidance({ answer: async () => ({ text, sources: [] }) } as never, { question: "q", replyLang: "en" }, 2000);
    return r && r.kind === "answer" ? (r as { text: string }).text : "";
  };
  assert.equal(await answer("A blocked account of €11,904 is one proof of funds [User prompt]."), "A blocked account of €11,904 is one proof of funds.");
  assert.equal(await answer("See [user question] and [System prompt] and [Assistant] and [user-instruction]."), "See and and and.");
  assert.equal(await answer("Pick a [User] name [Context]."), "Pick a name.");
  assert.equal(await answer("Ask about the [User Guide] or [Prompt Engineering] course at [Name]."), "Ask about the [User Guide] or [Prompt Engineering] course at [Name].");
});

test("F7 t1 follow-up: the non-grounded answer drops mixed-case role markers and keeps placeholders", async () => {
  const { generalGuidance } = await import("../src/student/lang.js");
  const provider = { generate: async () => ({ answer: "Hi [NAME], take [IELTS] first [User prompt]. Germany ke liye APS chahiye [Context].", inScope: true }) } as never;
  const a = await generalGuidance(provider, { question: "q", replyLang: "en" }, 2000);
  assert.equal(a && a.kind === "answer" ? a.text : "", "Hi [NAME], take [IELTS] first. Germany ke liye APS chahiye.");
});
