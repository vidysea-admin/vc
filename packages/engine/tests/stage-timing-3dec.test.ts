/**
 * Speed batch, step 1 (3 Dec): answers take 7 to 25 s and nothing says which step takes the time. A run now reports how long each step took
 * through the turn probe: a name from a closed list and a number, never text.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer } from "@vc/providers";
import { runStudentTurn, TURN_STAGES, type StudentTurnProbe } from "../src/student/graph.js";
import { HIT_SEMINAR, NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const judge = {
  model: "j",
  generate: async (req: { input: { question: string } }) => {
    const q = req.input.question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "study_question" };
  },
};

function world(hits: unknown[]) {
  const kb = fakeKb({ search: { status: "ok", hits: hits as never, dropped: 0 }, anonymous: true });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "Public universities in Canada charge tuition to international students.", sources: [{ url: "https://www.canada.ca/x", title: "Canada" }] }));
  const deps = {
    kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded, guestPrivacyJudge: { provider: judge },
  };
  return { deps, grounded };
}

function collector() {
  const seen: unknown[][] = [];
  const probe: StudentTurnProbe = { stage: (...args: unknown[]) => { seen.push(args); } } as StudentTurnProbe;
  return { seen, probe };
}

const names = (seen: unknown[][]) => seen.map((a) => a[0] as string);

test("a library answer reports the judge, the library search and the answer call, each as a closed name and a whole number of ms", async () => {
  const { deps } = world([HIT_SEMINAR]);
  const { seen, probe } = collector();
  const out = await runStudentTurn(deps as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: "Do public universities in Germany charge tuition?" } as never, probe);
  assert.equal(out.response.state, "ok");
  for (const stage of ["lang", "judge", "kb_search", "kb_answer"]) assert.ok(names(seen).includes(stage), `${stage} reported, got ${names(seen).join(",")}`);
  assert.ok(!names(seen).includes("web"), "no web call on a library answer");
  for (const args of seen) {
    assert.equal(args.length, 2, "a name and a number, nothing else");
    assert.ok((TURN_STAGES as readonly string[]).includes(args[0] as string), `closed list: ${String(args[0])}`);
    assert.ok(Number.isInteger(args[1]) && (args[1] as number) >= 0, `whole ms: ${String(args[1])}`);
  }
});

test("a turn with no library hit reports the web call", async () => {
  const { deps, grounded } = world([]);
  const { seen, probe } = collector();
  await runStudentTurn(deps as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: "What is the tuition for public universities in Canada?" } as never, probe);
  assert.equal(grounded.calls.length, 1);
  assert.ok(names(seen).includes("kb_search"));
  assert.ok(names(seen).includes("web"), `web reported, got ${names(seen).join(",")}`);
  assert.ok(!names(seen).includes("kb_answer"), "no answer call without evidence");
});

test("what the probe receives never holds the question, the answer or a source", async () => {
  const { deps } = world([]);
  const { seen, probe } = collector();
  const out = await runStudentTurn(deps as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: "What is the tuition for public universities in Canada?" } as never, probe);
  const dump = JSON.stringify(seen);
  assert.doesNotMatch(dump, /Canada|tuition|canada\.ca/iu);
  assert.ok(typeof out.response.message === "string" && out.response.message.length > 0);
  assert.ok(!dump.includes(out.response.message.slice(0, 20)));
});

test("a probe whose stage callback throws does not change the turn", async () => {
  const { deps } = world([HIT_SEMINAR]);
  const probe = { stage: () => { throw new Error("sink down"); } } as StudentTurnProbe;
  const withProbe = await runStudentTurn(deps as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: "Do public universities in Germany charge tuition?" } as never, probe);
  const without = await runStudentTurn(world([HIT_SEMINAR]).deps as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: "Do public universities in Germany charge tuition?" } as never);
  assert.deepEqual(withProbe.response, without.response);
});
