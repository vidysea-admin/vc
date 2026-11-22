/**
 * T-072 (B25): the counsellor reference screen's server side, over the in-process demo runtime and
 * fake runtimes. No network, no database, no provider key (B8, B13): the demo runtime is the whole
 * stack. U2 (demo runtime) tests are first; the service and route tests join in U3.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LiveCardsResultSchema } from "@vc/engine/cards/schemas";
import * as seed from "../demo/seed";

type LiveResult = Extract<ReturnType<typeof LiveCardsResultSchema.parse>, { held: number }>;

/** The demo runtime as B25 needs it (the fields are asserted present, not assumed). */
async function demo() {
  const rt = (await seed.createDemoRuntime()) as Awaited<ReturnType<typeof seed.createDemoRuntime>> & {
    liveDemo?: { sessionId: string; studentId: string; quiet?: boolean; turns: { turnId: string; text: string }[] };
    liveCards?: (input: unknown) => Promise<unknown>;
    cardsCalls?: () => number;
  };
  assert.ok(rt.liveDemo, "the demo runtime carries a synthetic live window (liveDemo)");
  assert.equal(typeof rt.liveCards, "function", "the demo runtime wires the real cards graph (liveCards)");
  return rt as typeof rt & { liveDemo: NonNullable<typeof rt.liveDemo>; liveCards: NonNullable<typeof rt.liveCards>; cardsCalls: () => number };
}

test("seed ids are synthetic (B25.9)", async () => {
  const rt = await demo();
  assert.match(rt.liveDemo.studentId, /^demo-student-\d+$/);
  assert.match(rt.liveDemo.sessionId, /^demo-/);
  const source = readFileSync(new URL("../demo/seed.ts", import.meta.url), "utf8");
  assert.ok(source.includes('"vc-synthetic-demo"'), "the demo tenant is the synthetic one");
  assert.equal(/[\w.+-]+@[\w-]+\.[\w.]+/.test(source), false, "no email address in the seed");
});

test("live runtime has no cards path (B25.9)", () => {
  const source = readFileSync(new URL("../src/server/runtime.ts", import.meta.url), "utf8");
  const start = source.indexOf("async function createLiveRuntime");
  const end = source.indexOf("async function createRuntime");
  assert.ok(start >= 0 && end > start, "createLiveRuntime is found in runtime.ts");
  const live = source.slice(start, end);
  assert.equal(/liveCards|runLiveCards|liveDemo|cardsDeps/.test(live), false, "createLiveRuntime wires no cards");
});

test("demo window yields cards through the real graph (B25.13)", async () => {
  const rt = await demo();
  const parsed = LiveCardsResultSchema.parse(await rt.liveCards(rt.liveDemo));
  assert.equal(parsed.status, "ok", `the demo window is not escalated or refused: ${JSON.stringify(parsed).slice(0, 200)}`);
  const result = parsed as LiveResult;
  assert.ok(result.cards.length >= 1, "at least 1 verified card");
  assert.ok(result.cards.length <= 3);
  assert.ok(result.preBrief.knownFacts.length >= 1, "the pre-brief holds the synthetic profile");
  assert.ok(rt.cardsCalls() >= 1, "the mock planner ran");
  // The three bad demo candidates (a script, a re-ask, an uncited one) are dropped and counted.
  assert.equal(result.droppedCount, 3, "the three bad demo candidates are dropped and counted");
  assert.deepEqual(result.dropped.map((d) => d.reason).sort(), ["already_known", "script_like", "uncited"]);
});
