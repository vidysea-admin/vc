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

test("29 Dec point 5: two interests named: two separate projects are asked again once; a failed retry keeps the model's reply", async () => {
  const ctx = [{ q: "I like computers and drawing", a: "Here are some ideas." }, { q: "should I pick design or computer science?", a: "Design suits drawing; computer science suits code." }];
  const two = { answer: "First project: sketch an app screen by hand. Second project: write a web page with code.", inScope: true };
  const one = { answer: "Make a small comic web page: draw three panels, then put them on a page with simple code. Step 1: sketch the panels. Step 2: scan them. Step 3: write the page. Step 4: show a friend.", inScope: true };
  const retried = await ask("give me one project that uses both", (n) => (n === 1 ? two : one), ctx);
  assert.match(retried.message, /comic web page/u, retried.message);
  assert.ok(retried.calls >= 2);
  const failed = await ask("give me one project that uses both", () => two, ctx);
  assert.match(failed.message, /First project: sketch an app screen/u, failed.message);
  assert.doesNotMatch(failed.message, /Pick one small idea/u);
  const fine = await ask("give me one project that uses both", () => one, ctx);
  assert.match(fine.message, /comic web page/u);
  // never for one interest, a resume, or two ideas
  for (const t of ["give me a project idea for computers", "projects for my resume", "two project ideas please"]) {
    const r = await ask(t, () => two, ctx);
    assert.equal(r.calls, 1, t);
  }
});
test("29 Dec review 4 and 5: a liking is a reason told, buttons and fact asks get no reason question, Hindi liking counts", async () => {
  const reply = () => ({ answer: "A pilot flies aircraft after training at a flying school.", inScope: true });
  for (const t of ["I love flying. What does a pilot do?", "mujhe planes pasand hai, what does a pilot do?", "मुझे उड़ना पसंद है, what does a pilot do?", "What is the salary of a pilot?", "What are the fees for a pilot course?"])
    assert.doesNotMatch((await ask(t, reply)).message, /draws you more/u, t);
  const buttons = await ask("What does a pilot do?", () => ({ answer: "A pilot flies aircraft.", options: ["Flying", "Travel"], inScope: true }));
  assert.doesNotMatch(buttons.message, /draws you more/u);
  const none = await ask("What does a teacher do?", () => ({ answer: "A teacher teaches students.", inScope: true }));
  assert.doesNotMatch(none.message, /What draws you to it/u);
});

test("29 Dec T-08 step 3: a bare next-step ask after a liked pair the checked texts do not know gets the combined-project check; not on Vidysea, not after a college talk, not without a project", async () => {
  const ctx = [{ q: "I like computers and drawing", a: "Here are a few nearby options you could look at." }, { q: "should I pick design or computer science?", a: "Since you enjoy drawing, design could be a good fit." }];
  const other = [{ q: "I like computers and music", a: "Here are a few nearby options you could look at." }, { q: "should I pick music or computer science?", a: "Since you enjoy music, it could be a good fit." }];
  const real = { answer: "To help decide between design and computer science, try a small dual-track mini project: spend a weekend sketching out a user interface for a mobile app by hand, and the following weekend write a simple interactive script or webpage using basic code.", inScope: true };
  const one = { answer: "Make a small web page that plays your own music: record a short tune, then put it on a page with simple code. Step 1: record. Step 2: save the file. Step 3: write the page.", inScope: true };
  // 30 Dec (w17): design with computer science has its own checked next step (no model call); a pair the checked texts do not know keeps the check of 29 Dec.
  for (const t of ["fine, what is my next step?", "ok what next", "what should I do next"]) {
    const fixed = await ask(t, () => real, ctx);
    assert.match(fixed.message, /This week:[^\n]*web page/u, `${t}: ${fixed.message}`);
    assert.equal(fixed.calls, 0, "no model call");
  }
  for (const t of ["fine, what is my next step?", "ok what next", "what should I do next"]) {
    const r = await ask(t, (n) => (n === 1 ? real : one), other);
    assert.match(r.message, /plays your own music/u, `${t}: ${r.message}`);
    const kept = await ask(t, () => real, other);
    assert.match(kept.message, /dual-track/u, "a failed retry keeps the model's reply");
  }
  assert.equal((await ask("what should I do next", () => ({ answer: "Talk to your teacher and read about both fields.", inScope: true }), other)).calls, 1, "no project in the reply");
  assert.equal((await ask("what should I do next", () => real, [...ctx, { q: "what are the college fees?", a: "Fees vary." }])).calls, 1, "the talk moved to colleges and fees");
});
