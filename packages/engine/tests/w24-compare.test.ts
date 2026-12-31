// 31 Dec 2026 (w24, unit "compare"): S-24 (saved master's reaches the fee table on live), the pick reply's length and honesty, T-12 and T-23 table labels. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const PAGE = { v: 1, at: "other", state: "unreadable" } as const;
// The live turn: signed profile facts (source vidysea) next to the facts the chat saved (source student-confirmed), and the page the widget sends with every turn.
async function signed(text: string, answer: string, facts: Fact[], messages: { role: "user" | "assistant"; text: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, ask: "Which matters more: English or low fees?" } as never } });
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-24", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text, page: PAGE, memory: { messages, facts, revision: "r1" } } as never);
  return out.response.message ?? "";
}
const S24 = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
const LEAN = "I would lean towards Ireland, because it is taught in English.";
const SAVED_MASTERS: Fact[][] = [
  [{ key: "study_level", value: "masters", source: "student-confirmed" }],
  [{ key: "degree_level", value: "Masters", source: "student-confirmed" }, { key: "target_country", value: "Germany, Ireland", source: "student-confirmed" }],
  [{ key: "academic_level", value: "masters", source: "vidysea" }, { key: "preferred_courses", value: "B.Tech Computer Science", source: "vidysea" }],
  [{ key: "academic_level", value: "masters", source: "vidysea" }, { key: "shortlist", value: "BSc Computer Science (at Test University)", source: "vidysea" }],
  [{ key: "academic_level", value: "Class 12", source: "vidysea" }, { key: "study_level", value: "masters", source: "student-confirmed" }],
];
test("w24 S-24: a saved master's, in any key the live turn carries, gives master's fees and never names a bachelor's", async () => {
  for (const facts of SAVED_MASTERS) {
    const m = await signed(S24, LEAN, facts);
    assert.doesNotMatch(m, /bachelor/iu, `${JSON.stringify(facts)}\n${m}`);
    assert.match(m, /international master's students/u, `${JSON.stringify(facts)}\n${m}`);
  }
});
test("w24 S-24: close misses keep their order (a level typed in the question wins; no master's anywhere stays a bachelor's table)", async () => {
  const typed = await signed(S24.replace("computer science", "a bachelor's in computer science"), LEAN, SAVED_MASTERS[2]!);
  assert.match(typed, /international bachelor's students/u, typed);
  const none = await signed(S24, LEAN, [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "preferred_courses", value: "B.Tech Computer Science", source: "vidysea" }]);
  assert.match(none, /international bachelor's students/u, none);
  const later = await signed(S24, LEAN, [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "shortlist", value: "MSc Computer Science (at Test University, decision: interested)", source: "vidysea" }]);
  assert.match(later, /international master's students/u, later);
});
