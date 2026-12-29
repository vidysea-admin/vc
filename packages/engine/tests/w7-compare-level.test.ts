// 29 Dec (S-24): the level a student already gave is not asked again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutKnownLevelQuestion } from "../src/tools/catalog.js";

test("a known level removes the question that asks for it and keeps the rest", () => {
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?", "master"),
    "Ireland suits you.\n\nHow soon do you want to start?");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you.\n\nAre you applying for a bachelor's or a master's?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("Ireland suits you. Aap bachelor's ke liye apply kar rahe hain ya master's ke liye?", "master"), "Ireland suits you.");
  assert.equal(withoutKnownLevelQuestion("आयरलैंड ठीक है।\n\nक्या आप बैचलर्स के लिए आवेदन कर रहे हैं?", "master"), "आयरलैंड ठीक है।");
});
test("close misses stay: other questions, an unknown level, tables", () => {
  const q = "Ireland suits you.\n\nAre you applying for a bachelor's course, and how soon do you want to start?";
  assert.equal(withoutKnownLevelQuestion(q, undefined), q);
  for (const t of ["Which master's course in Ireland interests you?", "Do you hold a bachelor's degree already?", "Are you applying this autumn or next year?",
    "Should I show master's fees?", "| Are you applying for a bachelor's |"]) assert.equal(withoutKnownLevelQuestion(t, "master"), t, t);
});

// ---- through runStudentTurn, as the API runs a signed-in turn ----
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
async function turn(text: string, guidance: Record<string, unknown>, extra: Record<string, unknown> = {}, facts: { key: string; value: string; source: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": guidance as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" }, ...extra } as never);
  return out.response;
}
const LEAN = { answer: "I would lean towards Ireland, because it is taught in English.", ask: "Are you applying for a bachelor's course, and how soon do you want to start?" };
const ASK = "Germany or Ireland for computer science? My budget is 25 lakh. Which is better for me?";

test("graph: a master's level that still waits for the student's yes is used, said as likely, and not asked again", async () => {
  const r = await turn(ASK, LEAN, { waitingFacts: [{ key: "degree_level", value: "Master's" }] });
  const m = r.message ?? "";
  assert.match(m, /international master's students/);
  assert.doesNotMatch(m, /international bachelor's/);
  assert.doesNotMatch(m, /applying for a bachelor/);
  assert.match(m, /waiting for your OK says master's/);
});
test("graph: a confirmed level is used without the 'waiting' note; no level known still shows no bachelor's table", async () => {
  const sure = (await turn(ASK, LEAN, {}, [{ key: "degree_level", value: "Master's", source: "student-confirmed" }])).message ?? "";
  assert.match(sure, /international master's students/);
  assert.doesNotMatch(sure, /waiting for your OK/);
  assert.doesNotMatch(sure, /applying for a bachelor/);
  const none = (await turn(ASK, LEAN)).message ?? "";
  assert.doesNotMatch(none, /international bachelor's/);
});
