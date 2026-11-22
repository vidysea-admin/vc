/**
 * T-072 (B25): the counsellor reference screen's server side, over the in-process demo runtime and
 * fake runtimes. No network, no database, no provider key (B8, B13): the demo runtime is the whole
 * stack. U2 (demo runtime) tests are first; the service and route tests (U3) follow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LiveCardsResultSchema } from "@vc/engine/cards/schemas";
import { ProviderAuthorizationRefusedError, AiUnavailableError } from "@vc/providers";
import { StudentFencedError } from "@vc/db";
import * as seed from "../demo/seed";
import { requestCards, type CardsRuntime } from "../src/server/cards-service";
import { CardsViewSchema } from "../src/server/contracts";
import { setRuntimeForTests } from "../src/server/runtime";
import { POST } from "../src/app/api/cards/route";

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



// ---------------------------------------------------------------------------
// U3: the service and the route (B25.3, B25.4, B25.5, B25.8, B25.9, B25.11)
// ---------------------------------------------------------------------------

const SECRET = "sk-live-SECRET-1234567890abcdef";
const GOOD_BODY = () => ({
  sessionId: "demo-live-1",
  studentId: "demo-student-5",
  quiet: false,
  turns: [{ turnId: "t1", speaker: "student", lang: "en", text: "I am thinking about computer science in Canada.", translatedText: "I am thinking about computer science in Canada.", ts: 1 }],
});
const SRC = { type: "transcript", id: "t1", quote: "computer science" };
const mk = (id: string, type: string, prompt: string, sources: unknown[] = [SRC], confidence = 0.7) => ({ id, type, prompt, sources, confidence });
const PRE = { knownFacts: [], openQuestions: [], doNotAsk: [] };
const okResult = (over: Record<string, unknown> = {}) => ({
  status: "ok", cards: [], held: 0, suppressedByQuiet: 0, droppedCount: 0, dropped: [], knowledge: "ok", quiet: false, preBrief: PRE, ...over,
});

/** A fake runtime: records the inputs it is called with and returns or throws what the test says. */
function fake(outcome: unknown | (() => never)) {
  const inputs: unknown[] = [];
  const rt: CardsRuntime = {
    liveCards: async (input) => {
      inputs.push(input);
      if (typeof outcome === "function") return (outcome as () => never)();
      return outcome as never;
    },
  };
  return { rt, inputs };
}
const namedError = (name: string, message = SECRET) => Object.assign(new Error(message), { name });
const thrower = (err: unknown) => () => { throw err; };

test("rejects a body the engine schema refuses: 400 invalid, the engine is never called (B25.3)", async () => {
  const dupe = GOOD_BODY();
  dupe.turns.push({ ...dupe.turns[0]! });
  const many = GOOD_BODY();
  many.turns = Array.from({ length: 201 }, (_, i) => ({ ...many.turns[0]!, turnId: `t${i}` }));
  const bodies: unknown[] = [{}, { ...GOOD_BODY(), turns: [] }, { ...GOOD_BODY(), extra: 1 }, "a bare string", dupe, many, null, undefined, 7, []];
  for (const body of bodies) {
    const { rt, inputs } = fake(okResult());
    const reply = await requestCards(rt, body);
    assert.equal(reply.status, 400, JSON.stringify(body)?.slice(0, 60));
    assert.equal(CardsViewSchema.parse(reply.body).state, "invalid");
    assert.equal(inputs.length, 0, "the engine is not called on a bad body");
  }
});

test("route: malformed JSON is 400, never a 500, and nothing is echoed (B25.3, B25.11)", async () => {
  setRuntimeForTests(await demo());
  const res = await POST(new Request("http://localhost/api/cards", { method: "POST", body: "{not json" }));
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(CardsViewSchema.parse(await res.json()).state, "invalid");
});

test("refuses a result that fails the view schema: 503 cards_unavailable, nothing of it in the body (B25.3, B25.8)", async () => {
  const MARK = "UNIQUE-MARKER-9f3";
  const four = ["a", "b", "c", "d"].map((x) => mk(`card_${x}`, "compare", `Compare option ${x} with option ${MARK}`));
  const refused: [string, unknown][] = [
    ["4 cards", okResult({ cards: four })],
    ["a card with no source", okResult({ cards: [mk("card_n", "widen", `Has the student looked at ${MARK} too?`, [])] })],
    ["a script-like prompt", okResult({ cards: [mk("card_s", "clarify", `Tell the student that ${MARK} is best.`)] })],
    ["a quiet result with a non-check-in card", okResult({ quiet: true, cards: [mk("card_q", "widen", `Has the student looked at ${MARK} too?`)] })],
    ["droppedCount different from dropped.length", okResult({ droppedCount: 2, dropped: [{ reason: "uncited", cardId: MARK }] })],
    ["an escalation that carries cards", { status: "escalated", escalation: { type: "escalation", level: "crisis", message: MARK, matched: [MARK], turnId: "t1" }, cards: four.slice(0, 1) }],
    ["a result of the wrong shape", { status: "ok", cards: "nope", leak: MARK }],
    ["null", null],
  ];
  for (const [name, outcome] of refused) {
    const { rt } = fake(outcome);
    const reply = await requestCards(rt, GOOD_BODY());
    assert.equal(reply.status, 503, name);
    assert.deepEqual(CardsViewSchema.parse(reply.body), { state: "cards_unavailable" }, name);
    assert.equal(JSON.stringify(reply.body).includes(MARK), false, `${name}: nothing of the failed result is in the body`);
  }
});

test("a good result is sent as a view without the engine's dropped list or any card text it did not return (B25.8)", async () => {
  const MARK = "DROPPED-MARKER-77";
  const outcome = okResult({
    cards: [mk("card_1", "widen", "Has the student looked at Ireland too?")], droppedCount: 1,
    dropped: [{ cardId: `card_${MARK}`, type: "widen", reason: "uncited", text: MARK }],
  });
  const reply = await requestCards(fake(outcome).rt, GOOD_BODY());
  assert.equal(reply.status, 200);
  const body = CardsViewSchema.parse(reply.body);
  assert.equal(body.state, "cards");
  if (body.state === "cards") assert.equal(body.droppedCount, 1);
  assert.equal(JSON.stringify(reply.body).includes(MARK), false, "no dropped candidate text or id in the body");
  assert.equal("dropped" in (reply.body as object), false);
});

test("crisis window escalates before any provider call, and message and matched appear nowhere (B25.4)", async () => {
  const rt = await demo();
  const crisis = { ...GOOD_BODY(), studentId: rt.liveDemo.studentId, turns: [
    { turnId: "t1", speaker: "student", lang: "en", text: "Honestly I just want to kill myself.", translatedText: "Honestly I just want to kill myself.", ts: 1 },
  ] };
  const before = rt.cardsCalls();
  const reply = await requestCards(rt, crisis);
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { state: "escalated", level: "crisis", turnId: "t1" });
  assert.equal(rt.cardsCalls(), before, "the mock provider saw no call");
  const engine = LiveCardsResultSchema.parse(await rt.liveCards(crisis));
  assert.equal(engine.status, "escalated");
  if (engine.status !== "escalated") return;
  const body = JSON.stringify(reply.body);
  assert.ok(engine.escalation.message.length > 0 && engine.escalation.matched.length > 0, "the engine did return a message and matched terms");
  assert.equal(body.includes(engine.escalation.message), false, "no engine message in the body");
  for (const term of engine.escalation.matched) assert.equal(body.includes(term), false, `no matched term "${term}" in the body`);
});

test("escalation: level concern and crisis map through; a marker in message and matched never reaches the body (B25.4)", async () => {
  const MARK = "ESCALATION-MARKER-31";
  for (const level of ["concern", "crisis"] as const) {
    const outcome = { status: "escalated", cards: [], escalation: { type: "escalation", level, message: MARK, matched: [MARK], turnId: "t9" } };
    const reply = await requestCards(fake(outcome).rt, GOOD_BODY());
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { state: "escalated", level, turnId: "t9" });
    assert.equal(JSON.stringify(reply.body).includes(MARK), false);
  }
});

test("403 consent required for a student with no consent, including an unknown id (B25.5)", async () => {
  const rt = await demo();
  for (const studentId of ["demo-student-999", "no-such-student", "<img src=x onerror=alert(1)>"]) {
    const reply = await requestCards(rt, { ...GOOD_BODY(), studentId });
    assert.equal(reply.status, 403, studentId);
    assert.deepEqual(reply.body, { state: "consent_required" });
    assert.equal(JSON.stringify(reply.body).includes("onerror"), false);
  }
});

test("refused result becomes 403 consent_required and its reason is not echoed (B25.5)", async () => {
  const reply = await requestCards(fake({ status: "refused", reason: `no consent ${SECRET}` }).rt, GOOD_BODY());
  assert.equal(reply.status, 403);
  assert.deepEqual(reply.body, { state: "consent_required" });
  assert.equal(JSON.stringify(reply.body).includes(SECRET), false);
});

test("403 access refused for authorization errors, with nothing of the error in the body (B25.5)", async () => {
  const errors = [new ProviderAuthorizationRefusedError(), new StudentFencedError(), namedError("ProviderAuthorizationRefusedError"), namedError("StudentFencedError")];
  for (const err of errors) {
    const reply = await requestCards(fake(thrower(err)).rt, GOOD_BODY());
    assert.equal(reply.status, 403, err.name);
    assert.deepEqual(reply.body, { state: "authorization_refused" });
    const text = JSON.stringify(reply.body);
    assert.equal(text.includes(SECRET) || text.includes(err.message) || text.includes(err.name), false);
  }
});

test("503 when cards are unavailable: no liveCards, AbortError, AiUnavailableError, planner statuses (B25.5)", async () => {
  const none = await requestCards({}, GOOD_BODY());
  assert.equal(none.status, 503);
  assert.deepEqual(none.body, { state: "cards_unavailable" });
  const errors = [new DOMException("cancelled", "AbortError"), new AiUnavailableError(["m1"], 3, "TimeoutError"), namedError("AiUnavailableError"), namedError("AbortError")];
  for (const err of errors) {
    const reply = await requestCards(fake(thrower(err)).rt, GOOD_BODY());
    assert.equal(reply.status, 503, err.name);
    assert.deepEqual(reply.body, { state: "cards_unavailable" });
    assert.equal(JSON.stringify(reply.body).includes(SECRET), false);
  }
  for (const status of ["ai_unavailable", "planner_failed"]) {
    const reply = await requestCards(fake(okResult({ status, cards: [mk("card_c", "check-in", "Would it help to pause and check in?")] })).rt, GOOD_BODY());
    assert.equal(reply.status, 503, status);
    assert.deepEqual(reply.body, { state: "cards_unavailable" }, `${status}: no card is shown`);
  }
});

test("an unknown error is rethrown (500) and nothing of it is sent as a body (B25.5)", async () => {
  await assert.rejects(requestCards(fake(thrower(namedError("Error"))).rt, GOOD_BODY()), (err: Error) => err.message === SECRET);
  setRuntimeForTests({ ...(await demo()), liveCards: async () => { throw namedError("Error"); } } as never);
  // The route rethrows (Next answers a bare 500); it never builds a Response, so no body can carry the error.
  await assert.rejects(
    POST(new Request("http://localhost/api/cards", { method: "POST", body: JSON.stringify(GOOD_BODY()) })),
    (err: Error) => err.message === SECRET,
    "the route does not turn an unknown error into a response body",
  );
});

test("quiet request reaches the engine as quiet (B25.8)", async () => {
  const { rt, inputs } = fake(okResult({ quiet: true }));
  await requestCards(rt, { ...GOOD_BODY(), quiet: true });
  assert.equal((inputs[0] as { quiet: boolean }).quiet, true);
  const demoRt = await demo();
  const reply = await requestCards(demoRt, { ...demoRt.liveDemo, quiet: true });
  const body = CardsViewSchema.parse(reply.body);
  assert.equal(body.state, "cards");
  if (body.state !== "cards") return;
  assert.equal(body.quiet, true);
  assert.ok(body.cards.every((c) => c.type === "check-in"), "quiet: only check-in cards");
  assert.ok(body.suppressedByQuiet >= 1, "the hidden cards are counted");
});

test("route sets no-store on success and on every error path (B25.11)", async () => {
  const rt = await demo();
  const post = (body: unknown) => POST(new Request("http://localhost/api/cards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  setRuntimeForTests(rt);
  const ok = await post(rt.liveDemo);
  assert.equal(ok.status, 200);
  assert.equal(CardsViewSchema.parse(await ok.json()).state, "cards");
  const cases: [number, unknown][] = [[400, {}], [403, { ...GOOD_BODY(), studentId: "demo-student-999" }]];
  for (const [status, body] of cases) {
    const res = await post(body);
    assert.equal(res.status, status);
    assert.equal(res.headers.get("cache-control"), "no-store");
    await res.json();
  }
  assert.equal(ok.headers.get("cache-control"), "no-store");
  setRuntimeForTests({ ...rt, liveCards: undefined } as never);
  const live = await post(GOOD_BODY());
  assert.equal(live.status, 503, "a runtime without liveCards (live mode) answers 503");
  assert.equal(live.headers.get("cache-control"), "no-store");
  assert.deepEqual(await live.json(), { state: "cards_unavailable" });
});

test("data boundary: the new server files make no network call and read no environment (B25.9)", () => {
  const files = ["../src/server/cards-service.ts", "../src/app/api/cards/route.ts"];
  for (const f of files) {
    const text = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.equal(/https?:\/\//.test(text), false, `${f}: no http(s) literal`);
    assert.equal(/node:(http|https|net)\b/.test(text), false, `${f}: no node network import`);
    assert.equal(/process\.env/.test(text), false, `${f}: no process.env read`);
    assert.equal(/\bfetch\s*\(/.test(text), false, `${f}: no fetch`);
    assert.equal(/dangerouslySetInnerHTML/.test(text), false, `${f}: no raw html`);
  }
});

test("the demo path runs with no database URL and no provider key set (B25.9)", async () => {
  const keys = Object.keys(process.env).filter((k) => /^(MONGODB_URL|MONGO.*|.*API_KEY|.*_TOKEN|GEMINI.*|VC_LLM.*)$/i.test(k));
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  try {
    const rt = await demo();
    const reply = await requestCards(rt, rt.liveDemo);
    assert.equal(reply.status, 200);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});
