/**
 * 29 Dec (w6-next): "What should I do next?" on the live sites has no database port. The student's records arrive only as signed facts
 * (partners.ts), so every turn here is built that way: input.memory.facts, no deps.vidysea, no PathLynks port.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { UNDERSTAND_MODE_ENV, runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: "vidysea" | "pathlynks" };
function fake(answer: () => unknown): LlmProvider {
  return { kind: "mock", model: "fake", generate: (async () => answer()) as LlmProvider["generate"] } as LlmProvider;
}
const decided = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "next_step", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
function deps(over: Partial<StudentGraphDeps> = {}): StudentGraphDeps {
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, pathlynksTimeoutMs: 120,
    detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }), ...over,
  } as never;
}
const ask = (tenantId: string, text: string, facts: Fact[], lang: DecideOutput["lang"] = "en", extra: Record<string, unknown> = {}) =>
  runStudentTurn(deps({ understand: { provider: fake(() => decided({ lang })), env: { [UNDERSTAND_MODE_ENV]: "decide" } } } as never), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId }, threadId: "t-1", turnId: "u-1", text,
    memory: { revision: "r", facts, messages: [] }, ...extra,
  } as never);
const V = (key: string, value: string): Fact => ({ key, value, source: "vidysea" });
const P = (key: string, value: string): Fact => ({ key, value, source: "pathlynks" });
const TEXTS = [["What should I do next?", "en"], ["ab kya karu?", "hinglish"], ["आगे क्या करूँ?", "hi"], ["what next", "en"]] as const;
const noValues = (m: string) => assert.doesNotMatch(m, /SECRET|\b\d{4}-\d{2}-\d{2}\b/);
const buttons = (o: { cardUi?: unknown; response?: { ui?: unknown } }) => JSON.stringify(o.cardUi ?? o.response?.ui ?? "");
const SOON = "2026-10-25"; // NOW fixture is in Oct 2026

test("Vidysea, signed facts only: an application whose deadline is near comes first, in all three languages, with one button", async () => {
  const facts = [V("shortlist", "SECRET-PROG (at: SECRET-UNI)"), V("applications", `SECRET-UNI SECRET-PROG (status: application_started, deadline: ${SOON})`),
    V("journey_plans", "SECRET-PROG (at: SECRET-UNI)")];
  for (const [text, lang] of TEXTS) {
    const out = await ask("vidysea-dev", text, facts, lang);
    const m = out.response.message ?? "";
    assert.match(m, lang === "hi" ? /आवेदन/u : lang === "hinglish" ? /application/i : /application/i, `${text}: ${m}`);
    assert.doesNotMatch(m, /general knowledge|Canada/i, text);
    assert.match(buttons(out), /applications/, `${text}: button`);
    noValues(m);
    if (lang === "hi") assert.match(m, /[\u0900-\u097f]/u);
  }
});

test("Vidysea, signed facts only: a proven empty shortlist says find programmes; an absent key says could not read, never none", async () => {
  const empty = await ask("vidysea-dev", "What should I do next?", [V("academic_level", "Bachelor")], "en", { emptyVidyseaLists: ["shortlist", "applications", "visa_applications", "journey_plans"] });
  assert.match(empty.response.message ?? "", /University Explorer/);
  const absent = await ask("vidysea-dev", "What should I do next?", [V("shortlist", "SECRET-PROG (at: SECRET-UNI)")], "en");
  const m = absent.response.message ?? "";
  assert.match(m, /could not read/i, m);
  assert.doesNotMatch(m, /University Explorer and shortlist|no applications|no visa/i);
  noValues(m);
  const nothing = await ask("vidysea-dev", "What should I do next?", [V("academic_level", "Bachelor")], "en");
  assert.doesNotMatch(nothing.response.message ?? "", /University Explorer and shortlist|general knowledge/i);
  assert.match(nothing.response.message ?? "", /can't see|could not|couldn't/i);
});

test("Vidysea, signed facts only: a started journey step and a near visa date lead; a PathLynks fact never counts", async () => {
  const facts = [V("shortlist", "A (at: B)"), V("applications", "A B (status: submitted)"), V("journey_plans", "A (at: B)"), V("visa_applications", `Canada study (status: scheduled, interview: ${SOON})`)];
  const m = (await ask("vidysea-dev", "What should I do next?", facts)).response.message ?? "";
  assert.match(m.split("\n").find((l) => /^1\./.test(l)) ?? "", /visa/i, m);
  const other = await ask("vidysea-dev", "What should I do next?", [P("shortlist", "A (at: B)")]);
  assert.match(other.response.message ?? "", /can't see|could not|couldn't/i);
});

test("PathLynks, signed facts only: the assessment still open is named with a reason and one button; the generic plan stays only with no fact", async () => {
  const facts = [P("assessment_status", "1 assessment completed, 2 started and not finished; Interest Explorer"), P("grade", "Class 10")];
  for (const [text, lang] of TEXTS) {
    const out = await ask("pathlynks-preprod", text, facts, lang);
    const m = out.response.message ?? "";
    assert.doesNotMatch(m, /one way to use the next few weeks/i, `${text}: ${m}`);
    assert.doesNotMatch(m, /which class|kaun si class|कौन सी कक्षा/i);
    assert.match(m, lang === "hi" ? /असेसमेंट/u : /assessment/i, `${text}: ${m}`);
    assert.match(buttons(out), /know-yourself/, `${text}: button`);
  }
  const bare = await ask("pathlynks-preprod", "What should I do next?", []);
  assert.match(bare.response.message ?? "", /one way to use the next few weeks/i);
});

test("PathLynks, signed facts only: matches present and none saved names the first match; saved careers lead to a compare", async () => {
  const facts = [P("assessment_status", "3 assessments completed"), P("career_matches", "Healthcare and Medicine (fit: High, careers: Doctor, Nurse); Technology (fit: Medium, careers: Engineer)")];
  const m = (await ask("pathlynks-preprod", "What should I do next?", facts)).response.message ?? "";
  assert.match(m, /Healthcare and Medicine/, m);
  assert.match(m, /My Matches|matches/i);
  const saved = (await ask("pathlynks-preprod", "What should I do next?", [...facts, P("saved_careers", "Doctor")])).response.message ?? "";
  assert.doesNotMatch(saved, /not saved|have not saved/i);
});
