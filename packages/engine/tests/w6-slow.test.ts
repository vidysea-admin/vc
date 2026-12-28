import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps, type StudentTurnProbe } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

// 29 Dec (w6-slow): which awaited calls stand before the first word of a signed-in or guest turn.
const pl = "pathlynks-preprod", vy = "vidysea-dev";
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
/** A decide call that answers only after `lateMs`; `state.done` says whether it has answered. */
const slowDecide = (out: DecideOutput, state: { done: boolean; started: number }, lateMs = 300): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(_req: GenerateRequest<T>): Promise<T> => {
    state.started += 1;
    await new Promise((r) => setTimeout(r, lateMs));
    state.done = true;
    return out as T;
  } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const guestJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
  const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
  return { verdict: "general", masked: q, reason: "career_question" } as T;
} } };
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, guestPrivacyJudge: guestJudge, ...over }) as StudentGraphDeps;
const student = (text: string, over: Partial<StudentGraphDeps>, tenantId: string, probe?: StudentTurnProbe) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [] } } as never, probe);
const visitor = (text: string, over: Partial<StudentGraphDeps>, partner: string) => runStudentTurn(world(over), { mode: "anonymous", publicPartner: partner, text } as never);

test("a plain order to open a known page is answered without waiting for the decide call (signed in, both sites, and a guest)", async () => {
  for (const [who, text] of [[pl, "Open the career library"], [vy, "Can I upload my transcript here so you can check my documents?"], ["guest", "take me to the career library"]] as const) {
    const state = { done: false, started: 0 };
    const over = slowDecide(dec(), state);
    const out = who === "guest" ? await visitor(text, over, pl) : await student(text, over, who);
    assert.equal(state.done, false, `${text}: the turn waited for the decide call`);
    assert.equal(out.response.state, "ok", text);
    assert.ok((out.response.message ?? "") !== "", text);
  }
});
