/** 29 Dec (w6-career): turn-level checks for the reason question (point 4) and the one combined project (point 5). Made-up chats, fake providers. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function fake(answer: (n: number) => unknown): LlmProvider & { calls: unknown[] } {
  const calls: unknown[] = [];
  return { kind: "mock", model: "fake", calls, generate: (async (req: unknown) => { calls.push(req); return answer(calls.length); }) as LlmProvider["generate"] } as LlmProvider & { calls: unknown[] };
}
const deps = (over: Partial<StudentGraphDeps> = {}): StudentGraphDeps => ({
  kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
  provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
  recordGap: async () => undefined, countAnonymous: async () => undefined,
  detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }),
  ...over,
}) as never;
const echoJudge = { guestPrivacyJudge: { provider: fake(() => ({})), timeoutMs: 2000, hedgeMs: 1500 } } as unknown as Partial<StudentGraphDeps>;
const judge = (): Partial<StudentGraphDeps> => ({ guestPrivacyJudge: { provider: fake(() => ({})), timeoutMs: 2000, hedgeMs: 1500 } } as never);
const PL = "pathlynks-preprod";
async function ask(text: string, reply: (n: number) => unknown, context: { q: string; a: string }[] = []) {
  const provider = fake(reply);
  const j = { guestPrivacyJudge: { provider: fake((() => ({})) as never), timeoutMs: 2000, hedgeMs: 1500 } };
  void j; void echoJudge; void judge;
  const echo = { guestPrivacyJudge: { provider: { kind: "mock", model: "fake", generate: (async (r: { input: { question: string } }) => ({ verdict: "general", masked: r.input.question.replace(/^<<<GUEST_QUESTION\n/u, "").replace(/\nGUEST_QUESTION>>>$/u, ""), reason: "test" })) as never } as never, timeoutMs: 2000, hedgeMs: 1500 } };
  const out = await runStudentTurn(deps({ ...echo, provider } as never), { mode: "anonymous", text, publicPartner: PL, context } as never);
  return { message: out.response.message ?? "", calls: provider.calls.length };
}

test("29 Dec point 4: a career answer with no question ends with a question about the liked part, once per chat", async () => {
  const reply = () => ({ answer: "A pilot flies aircraft after training at a flying school.", inScope: true });
  const first = await ask("What does a pilot do?", reply);
  assert.match(first.message, /Which part of being a pilot draws you more: handling the aircraft, or travelling\?\n/u, first.message);
  const second = await ask("What does a pilot do?", reply, [{ q: "What does a doctor do?", a: first.message }]);
  assert.doesNotMatch(second.message, /draws you more/u, second.message);
  const told = await ask("I want to be a pilot because I love flying. What does a pilot do?", reply);
  assert.doesNotMatch(told.message, /draws you more/u, told.message);
  const asked = await ask("What does a pilot do?", () => ({ answer: "A pilot flies aircraft.", ask: "Do you prefer short or long flights?", inScope: true }));
  assert.doesNotMatch(asked.message, /draws you more/u);
  const stress = await ask("I am so stressed, what does a pilot do?", reply);
  assert.doesNotMatch(stress.message, /draws you more/u);
});

test("29 Dec point 5: two interests and a project: two separate projects are asked again once, then a fixed plan", async () => {
  const ctx = [{ q: "I like computers and drawing", a: "Here are some ideas." }, { q: "should I pick design or computer science?", a: "Design suits drawing; computer science suits code." }];
  const two = { answer: "Try a mini project: sketch an app screen by hand, and the next weekend write a web page with code.", inScope: true };
  const one = { answer: "Make a small comic web page: draw three panels, then put them on a page with simple code. Step 1: sketch the panels. Step 2: scan them. Step 3: write the page. Step 4: show a friend.", inScope: true };
  const retried = await ask("fine, what is my next project?", (n) => (n === 1 ? two : one), ctx);
  assert.match(retried.message, /comic web page/u, retried.message);
  assert.ok(retried.calls >= 2);
  const failed = await ask("fine, what is my next project?", () => two, ctx);
  assert.match(failed.message, /Pick one small idea that uses both computers and drawing/u, failed.message);
  const fine = await ask("fine, what is my next project?", () => one, ctx);
  assert.match(fine.message, /comic web page/u);
});
