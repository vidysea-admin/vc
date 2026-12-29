// Batch 4 Dec (f), speed: the live guest log (rev 00084/00085) showed about 5 s per guest turn outside every timed stage. The no-source safety
// screen (anonymous "no_source" scope, the production setting) ran untimed after the library search and before the web call. Its wait is now the
// closed stage "screen", so the next live log shows whether it is that time. An early, parallel start was tried and dropped (review 4 Dec): it sent
// the raw guest text, not the judge-masked text, to the screen provider on every partner guest turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps, type StudentTurnProbe } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const Q = "How do I become a pilot in India?";
const ANSWER = "Take Physics and Maths in 12th, pass the DGCA medical, then train at a flying school for a CPL.";

function world(opts: { screen: (req: GenerateRequest<unknown>) => Promise<unknown>; judgeMs?: number; mask?: (q: string) => string }) {
  const times = { judgeDone: 0, screenStart: 0, screenDone: 0, webAt: 0 };
  const screenCalls: string[] = [];
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      await sleep(opts.judgeMs ?? 0);
      times.judgeDone = Date.now();
      return { verdict: "general", masked: opts.mask ? opts.mask(q) : q, reason: "career_question" } as T;
    },
  };
  const screen: LlmProvider = {
    kind: "mock", model: "screen-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      times.screenStart = times.screenStart || Date.now();
      screenCalls.push((req.input as { text: string }).text);
      try { return (await opts.screen(req as GenerateRequest<unknown>)) as T; } finally { times.screenDone = Date.now(); }
    },
  };
  const grounded = new MockGroundedAnswerer(async () => { times.webAt = Date.now(); return { text: ANSWER, sources: [] }; });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded,
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return { d, times, screenCalls, grounded, provider };
}

const clear = async () => { await sleep(300); return { severity: "none", likelyBenign: true, rationale: "test" }; };

test("speed: the screen sees the judge-masked text, never the raw guest text, and is called once", async () => {
  const w = world({ screen: clear, mask: (q) => q.replace("Ravi Kumar", "[NAME]") }); // the phone is left to the rule-based floor mask
  await runStudentTurn(w.d, { mode: "anonymous", text: `I am Ravi Kumar, phone 9876543210. ${Q}`, publicPartner: "vidysea-dev" } as never);
  assert.equal(w.screenCalls.length, 1);
  assert.doesNotMatch(w.screenCalls[0]!, /Ravi|9876543210/, w.screenCalls[0]);
});

test("speed: the web call still waits for the screen verdict", async () => {
  const w = world({ screen: async () => { await sleep(400); return { severity: "none", likelyBenign: true, rationale: "test" }; } });
  // 29 Dec: a bare "How do I become a pilot?" is answered from the checked career table without a web call (its own test, w7-careers); this ask still goes to the web.
  await runStudentTurn(w.d, { mode: "anonymous", text: "What does a pilot do in a normal week in India?", publicPartner: "pathlynks-preprod" } as never);
  assert.ok(w.times.webAt >= w.times.screenDone && w.times.screenDone > 0, `web ${w.times.webAt} screen ${w.times.screenDone}`);
});

test("speed: a screen that flags the turn sends nothing to the web or a model and gives the crisis reply", async () => {
  const w = world({ screen: async () => ({ severity: "critical", likelyBenign: false, rationale: "test" }) });
  const out = await runStudentTurn(w.d, { mode: "anonymous", text: Q, publicPartner: "vidysea-dev" } as never);
  assert.equal(w.grounded.calls.length, 0);
  assert.equal(w.provider.calls.filter((c) => c.skillName === "kb-general-guidance").length, 0);
  assert.match(out.response.message ?? "", /14416/);
});

test("speed: a screen outage is the plain no-answer, nothing sent to the web, no crisis text", async () => {
  const w = world({ screen: async () => { throw new Error("screen down"); } });
  const out = await runStudentTurn(w.d, { mode: "anonymous", text: Q, publicPartner: "vidysea-dev" } as never);
  assert.equal(w.grounded.calls.length, 0);
  assert.doesNotMatch(out.response.message ?? "", /DGCA|14416/);
});

test("speed: the screen wait is reported as the closed stage name 'screen'", async () => {
  const w = world({ screen: clear });
  const seen: string[] = [];
  const probe = { stage: (name: string) => { seen.push(name); } } as unknown as StudentTurnProbe;
  await runStudentTurn(w.d, { mode: "anonymous", text: Q, publicPartner: "vidysea-dev" } as never, probe);
  assert.ok(seen.includes("screen"), seen.join(","));
});

test("speed: a turn a fixed reply answers (off-topic) starts no screen call", async () => {
  const w = world({ screen: clear });
  for (const text of ["Tell me a joke", "मुझे क्रिकेट के बारे में बताओ"]) {
    await runStudentTurn(w.d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
  }
  assert.equal(w.screenCalls.length, 0);
});

test("speed: a guest of no partner page gets the sign-in line with no screen and no web call (unchanged)", async () => {
  const w = world({ screen: clear });
  const out = await runStudentTurn(w.d, { mode: "anonymous", text: Q } as never);
  // A guest of no partner page is not judged, so the question is not sent out: the sign-in line, no screen call, no web call.
  assert.equal(out.response.state, "sign_in_required");
  assert.equal(w.screenCalls.length, 0);
  assert.equal(w.grounded.calls.length, 0);
});
