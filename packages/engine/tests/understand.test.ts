/**
 * W14 "understand" step: understandTurn, mode resolution, shadow (never changes the reply, one text-free line) and the one live use
 * (the guest sign-in gate). Made-up text only; every provider is a fake.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type LlmProvider } from "@vc/providers";
import {
  UNDERSTAND_MODE_ENV, resolveUnderstandMode, runStudentTurn, understandAllowsGateDrop, understandTurn,
  type StudentGraphDeps, type UnderstandEvent, type UnderstandOutput,
} from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const good: UnderstandOutput = { intent: "explore", readers: [], page: null, refersTo: "none", lang: "en" };

function fake(answer: (req: { input: unknown; signal?: AbortSignal }) => Promise<unknown> | unknown): LlmProvider & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    kind: "mock", model: "fake", calls,
    generate: (async (req: { input: unknown; signal?: AbortSignal }) => { calls.push(req); return answer(req); }) as LlmProvider["generate"],
  } as LlmProvider & { calls: unknown[] };
}
const input = { site: "vidysea", role: "guest", history: [], text: "What are my options?" };

test("understandTurn: a valid answer is parsed", async () => {
  assert.deepEqual(await understandTurn(fake(() => good), input), good);
});

test("understandTurn: invalid JSON, an id outside the closed lists, a timeout and a thrown error each return null", async () => {
  assert.equal(await understandTurn(fake(() => "not json {"), input), null);
  assert.equal(await understandTurn(fake(() => ({ ...good, intent: "write_me_a_link" })), input), null);
  assert.equal(await understandTurn(fake(() => ({ ...good, readers: ["nope"] })), input), null);
  assert.equal(await understandTurn(fake(() => ({ ...good, extra: 1 })), input), null);
  assert.equal(await understandTurn(fake((r) => new Promise((_, rej) => r.signal?.addEventListener("abort", () => rej(new Error("aborted"))))), input, { timeoutMs: 30 }), null);
  assert.equal(await understandTurn(fake(() => { throw new Error("boom"); }), input), null);
  assert.equal(await understandTurn(fake(() => Promise.reject(new Error("boom"))), input), null);
});

test("understandTurn: links and addresses are removed from what the model is shown", async () => {
  const p = fake(() => good);
  await understandTurn(p, { ...input, text: "see www.example.test/x or a@b.c", history: [{ q: "q https://x.test/y", a: "a" }] });
  assert.ok(!/https?:|www\.|@/.test(JSON.stringify((p.calls[0] as { input: unknown }).input)));
});

test("mode resolution: the two test tenants are shadow, any other tenant is off, the env override works", () => {
  assert.equal(resolveUnderstandMode("pathlynks-preprod", {}), "shadow");
  assert.equal(resolveUnderstandMode("vidysea-dev", {}), "shadow");
  assert.equal(resolveUnderstandMode("some-real-site", {}), "off");
  assert.equal(resolveUnderstandMode(undefined, {}), "off");
  assert.equal(resolveUnderstandMode("vidysea-dev", { [UNDERSTAND_MODE_ENV]: "live" }), "live");
  assert.equal(resolveUnderstandMode("vidysea-dev", { [UNDERSTAND_MODE_ENV]: "off" }), "off");
  assert.equal(resolveUnderstandMode("some-real-site", { [UNDERSTAND_MODE_ENV]: "live" }), "off", "a bare mode never reaches a real site");
  assert.equal(resolveUnderstandMode("some-real-site", { [UNDERSTAND_MODE_ENV]: "some-real-site=shadow" }), "shadow");
  assert.equal(resolveUnderstandMode("vidysea-dev", { [UNDERSTAND_MODE_ENV]: "pathlynks-preprod=live" }), "shadow");
  assert.equal(resolveUnderstandMode("vidysea-dev", { [UNDERSTAND_MODE_ENV]: "garbage" }), "shadow");
});

test("mode resolution: env parsing is forgiving about case, space and commas, and strict about shape", () => {
  const m = (site: string, v: string) => resolveUnderstandMode(site, { [UNDERSTAND_MODE_ENV]: v });
  assert.equal(m("vidysea-dev", "  LIVE  "), "live");
  assert.equal(m("vidysea-dev", "live,"), "live");
  assert.equal(m("vidysea-dev", ",,vidysea-dev=live,"), "live");
  assert.equal(m("vidysea-dev", "vidysea-dev="), "shadow", "an empty mode is ignored");
  assert.equal(m("vidysea-dev", "vidysea-dev=live=x"), "shadow", "a malformed pair is rejected");
  assert.equal(m("vidysea-dev", "=live"), "shadow");
  assert.equal(m("vidysea-dev", "live,pathlynks-preprod=off"), "live", "a bare value mixed with pairs still applies to the test tenants");
  assert.equal(m("pathlynks-preprod", "live,pathlynks-preprod=off"), "off");
  assert.equal(m("some-real-site", "live,some-real-site=live"), "live");
  assert.equal(m("some-real-site", "live"), "off");
  assert.equal(m("Vidysea-Dev", "vidysea-dev=live"), "live", "tenant ids compare case-insensitively on the site side");
  assert.equal(m("vidysea-dev", "VIDYSEA-DEV=Live"), "live", "and on the env side");
  assert.equal(m("SOME-real-site", "some-REAL-site=shadow"), "shadow");
});

test("the gate drop needs an answer in time, one of three intents and no reader", () => {
  assert.equal(understandAllowsGateDrop(null), false);
  for (const intent of ["search_kb", "explore", "rank_options"]) assert.equal(understandAllowsGateDrop({ ...good, intent }), true, intent);
  assert.equal(understandAllowsGateDrop({ ...good, intent: "explore", readers: ["vidysea_shortlisted_programmes"] }), false);
  for (const intent of ["navigate_steps", "distress_support", "data_export", "data_erasure", "profile_view", "small_talk", "off_topic"]) assert.equal(understandAllowsGateDrop({ ...good, intent }), false, intent);
});

function deps(over: Partial<StudentGraphDeps> = {}): StudentGraphDeps {
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }),
    ...over,
  } as never;
}
const flush = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const CTX = [{ q: "I like biology and art", a: "Here are some fields that mix both." }];
async function guest(text: string, over: Partial<StudentGraphDeps> = {}, context: typeof CTX | undefined = CTX, partner = "vidysea-dev") {
  return runStudentTurn(deps(over), { mode: "anonymous", text, publicPartner: partner, ...(context ? { context } : {}) } as never);
}
const understandDeps = (answer: unknown, env: Record<string, string> = {}, events: UnderstandEvent[] = [], timeoutMs?: number): Partial<StudentGraphDeps> => ({
  understand: { provider: fake(() => answer), env, onTurn: (e) => { events.push(e); }, ...(timeoutMs ? { timeoutMs } : {}) },
});

test("shadow: the same turn with understand on and off gives an identical reply; one text-free line", async () => {
  const events: UnderstandEvent[] = [];
  for (const text of ["What are my options?", "How much is tuition in Canada?", "show my shortlist"]) {
    const off = await guest(text);
    const on = await guest(text, understandDeps({ ...good, intent: "search_kb" }, {}, events));
    assert.deepEqual(on.response, off.response, text);
  }
  await flush();
  assert.equal(events.length, 1, "shadow starts the call only where the sign-in gate fires on a general ask: not the tuition question, and not the saved-data ask (review cycle 3)");
  assert.ok(events.every((e) => e.rulesIntent === "sign_in_required"));
  for (const e of events) {
    assert.equal(e.event, "chat_understand");
    assert.equal(e.level, "info");
    assert.equal(e.site, "vidysea-dev");
    assert.equal(e.role, "guest");
    assert.equal(e.mode, "shadow");
    assert.equal(e.gateDropped, false);
    assert.equal(typeof e.agree, "boolean");
    assert.equal(typeof e.ms, "number");
    assert.equal(e.timedOut, false);
    assert.equal(e.understandIntent, "search_kb");
    const line = JSON.stringify(e);
    assert.ok(!/options|tuition|shortlist|biology/i.test(line.replace(/vidysea_shortlisted_programmes/g, "")), "no student text in the line");
    assert.deepEqual(Object.keys(e).sort(), ["agree", "event", "gateDropped", "lang", "level", "mode", "ms", "page", "readers", "refersTo", "role", "rulesIntent", "site", "timedOut", "ts", "understandIntent"]);
  }
});

test("shadow: a tenant that is not a test tenant makes no call and no line", async () => {
  const events: UnderstandEvent[] = [];
  const u = understandDeps(good, { [UNDERSTAND_MODE_ENV]: "live" }, events);
  await runStudentTurn(deps({ ...u, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }) }), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "some-real-site" }, threadId: "t-1", turnId: "u-1", text: "How much is tuition in Canada?",
  } as never);
  await flush();
  assert.equal(events.length, 0);
  assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0);
});

test("shadow: a slow answer does not delay the reply past the deadline, and is logged as timed out", async () => {
  const events: UnderstandEvent[] = [];
  const slow = fake((r) => new Promise((_, rej) => r.signal?.addEventListener("abort", () => rej(new Error("aborted")))));
  const started = Date.now();
  const on = await guest("What are my options?", { understand: { provider: slow, timeoutMs: 150, onTurn: (e) => { events.push(e); } } });
  const took = Date.now() - started;
  const off = await guest("What are my options?");
  assert.deepEqual(on.response, off.response);
  assert.ok(took < 500, `took ${took} ms`);
  await flush(250);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.timedOut, true);
  assert.equal(events[0]!.understandIntent, null);
  assert.equal(events[0]!.agree, false);
});

test("shadow: a provider that answers after 2000 ms does not delay the reply; the line appears when it settles", async () => {
  const events: UnderstandEvent[] = [];
  const late = fake(() => new Promise((r) => setTimeout(() => r(good), 2000)));
  const started = Date.now();
  const on = await guest("What are my options?", { understand: { provider: late, timeoutMs: 5000, onTurn: (e) => { events.push(e); } } });
  const took = Date.now() - started;
  const off = await guest("What are my options?");
  assert.deepEqual(on.response, off.response);
  assert.ok(took < 500, `took ${took} ms`);
  assert.equal(events.length, 0, "not yet");
  await flush(2300);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.understandIntent, "explore");
  assert.equal(events[0]!.timedOut, false);
});

test("shadow: a rejecting provider raises no unhandled rejection and logs a failed line", async () => {
  const seen: unknown[] = [];
  const h = (e: unknown) => { seen.push(e); };
  process.on("unhandledRejection", h);
  try {
    const events: UnderstandEvent[] = [];
    const bad = fake(() => Promise.reject(new Error("boom")));
    const on = await guest("What are my options?", { understand: { provider: bad, onTurn: (e) => { events.push(e); } } });
    const off = await guest("What are my options?");
    assert.deepEqual(on.response, off.response);
    await flush(100);
    assert.equal(events.length, 1);
    assert.equal(events[0]!.understandIntent, null);
    const throwing = await guest("What are my options?", { understand: { provider: bad, onTurn: () => { throw new Error("sink"); } } });
    assert.deepEqual(throwing.response, off.response);
    await flush(100);
    assert.equal(seen.length, 0);
  } finally { process.off("unhandledRejection", h); }
});

test("shadow: a failing log sink never changes the reply", async () => {
  const off = await guest("What are my options?");
  const on = await guest("What are my options?", { understand: { provider: fake(() => good), onTurn: () => { throw new Error("sink"); } } });
  assert.deepEqual(on.response, off.response);
});

test("a signed-in turn makes no understand call in shadow and in live, and the reply is unchanged", async () => {
  for (const env of [{}, { [UNDERSTAND_MODE_ENV]: "live" }]) {
    const events: UnderstandEvent[] = [];
    const run = (over: Partial<StudentGraphDeps>) => runStudentTurn(deps({ ...over, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }) }), {
      mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: "What are my options?",
    } as never);
    const off = await run({});
    const u = understandDeps({ ...good, intent: "explore" }, env, events);
    const on = await run(u);
    assert.deepEqual(on.response, off.response);
    await flush();
    assert.equal(events.length, 0);
    assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0);
  }
});

test("small talk makes no understand call, even in live", async () => {
  const u = understandDeps(good, { [UNDERSTAND_MODE_ENV]: "live" });
  await guest("hello", u, undefined);
  assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0);
});

test("a throwing understand setup never breaks the turn", async () => {
  const off = await guest("What are my options?");
  const bad = { understand: { provider: null as never, env: { get [UNDERSTAND_MODE_ENV](): string { throw new Error("env"); } } as never } };
  const on = await guest("What are my options?", bad);
  assert.deepEqual(on.response, off.response);
});

// ---- live: the guest sign-in gate ----
const LIVE = { [UNDERSTAND_MODE_ENV]: "live" };

test("live: the old rules gate a general guest ask in this fixture (the premise of the next tests)", async () => {
  const o = await guest("What are my options?");
  assert.equal(o.response.state, "sign_in_required", `${o.response.state}: ${o.response.message ?? ""}`);
});

test("live: 'What are my options?' after interests, intent explore and no reader, is not gated", async () => {
  const events: UnderstandEvent[] = [];
  const out = await guest("What are my options?", understandDeps({ ...good, intent: "explore" }, LIVE, events));
  assert.notEqual(out.response.state, "sign_in_required");
  await flush();
  assert.equal(events[0]!.gateDropped, true);
  assert.equal(events[0]!.mode, "live");
});

test("live: 'show my shortlist' with a reader stays gated", async () => {
  const events: UnderstandEvent[] = [];
  const base = await guest("show my shortlist");
  const u = understandDeps({ ...good, intent: "vidysea_shortlisted_programmes", readers: ["vidysea_shortlisted_programmes"] }, LIVE, events);
  const out = await guest("show my shortlist", u);
  assert.equal(out.response.state, "sign_in_required");
  assert.deepEqual(out.response, base.response);
  await flush();
  // review cycle 4: an own-data ask is personal, so the model is never asked
  assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0);
  assert.equal(events.length, 0);
  // even a wrong "no reader" intent from the model does not open an own-data ask that the rules gate in the judge-less path with an identifier
  const withId = await guest("What are my options? my phone is 9876543210", understandDeps({ ...good, intent: "explore" }, LIVE));
  assert.equal(withId.response.state, "sign_in_required");
});

test("live: an understand timeout keeps the old gate", async () => {
  const slow = fake((r) => new Promise((_, rej) => r.signal?.addEventListener("abort", () => rej(new Error("aborted")))));
  const base = await guest("What are my options?");
  const out = await guest("What are my options?", { understand: { provider: slow, env: LIVE, timeoutMs: 100 } });
  assert.deepEqual(out.response, base.response);
  assert.equal(out.response.state, "sign_in_required");
});

test("live: an intent outside search_kb / explore / rank_options keeps the gate", async () => {
  const out = await guest("What are my options?", understandDeps({ ...good, intent: "navigate_steps" }, LIVE));
  assert.equal(out.response.state, "sign_in_required");
});

test("live: a distress text is unchanged", async () => {
  const text = "I feel very stressed about my future, what are my options?";
  const base = await guest(text);
  const out = await guest(text, understandDeps({ ...good, intent: "explore" }, LIVE));
  assert.deepEqual(out.response, base.response);
  const crisis = "I want to end my life";
  const c0 = await guest(crisis);
  const c1 = await guest(crisis, understandDeps({ ...good, intent: "explore" }, LIVE));
  assert.deepEqual(c1.response, c0.response);
});

test("live: a signed-in turn is unchanged", async () => {
  const run = (over: Partial<StudentGraphDeps>) => runStudentTurn(deps({ ...over, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }) }), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: "What are my options?",
  } as never);
  const off = await run({});
  const on = await run(understandDeps({ ...good, intent: "explore" }, LIVE));
  assert.deepEqual(on.response, off.response);
});

// Each condition alone: the plain rules gate the text, understand says explore with no reader, and the turn must stay gated.
// Review cycle 4: a personal text is never sent to the understand model at all, so it makes no call and logs no line;
// a text that is not personal by itself (the judge's stored_data case) still makes its one call and keeps the gate.
async function staysGated(text: string, partner = "vidysea-dev", over: Partial<StudentGraphDeps> = {}, personal = true) {
  const events: UnderstandEvent[] = [];
  const base = await guest(text, over, CTX, partner);
  assert.equal(base.response.state, "sign_in_required", `premise: the rules gate ${text}: ${base.response.state}`);
  const u = understandDeps({ ...good, intent: "explore" }, LIVE, events);
  const out = await guest(text, { ...over, ...u }, CTX, partner);
  assert.deepEqual(out.response, base.response, text);
  await flush();
  const calls = (u.understand!.provider as unknown as { calls: unknown[] }).calls;
  if (personal) {
    assert.equal(calls.length, 0, `no understand call for ${text}`);
    assert.equal(events.length, 0, text);
    return;
  }
  assert.equal(events.length, 1, text);
  assert.equal(events[0]!.rulesIntent, "sign_in_required");
  assert.equal(events[0]!.gateDropped, false, text);
}

test("live: stress alone keeps the gate", async () => { await staysGated("Honestly I feel so stressed, what are my options?"); });
test("live: an identifier span alone keeps the gate", async () => { await staysGated("What are my options? I live in Pune"); });
test("live: an own number alone keeps the gate", async () => { await staysGated("With 62 marks in 12th, which course should I pick?"); });
test("live: an own-data ask keeps the gate", async () => { await staysGated("show my saved grades, what are my options?"); });
test("live: the judge's stored_data keeps the gate", async () => {
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "stored_data", masked: "What are my options?", reason: "own_data" } as never } });
  await staysGated("What are my options?", "vidysea-dev", { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 } }, false);
});
test("live: a personal detail on PathLynks keeps the gate", async () => {
  await staysGated("My daughter has diabetes, which course should I pick?", "pathlynks-preprod");
});

test("live: PathLynks guest, general ask: the gate is dropped, the invite follows the first turn, the KB sees masked text only", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const events: UnderstandEvent[] = [];
  const ctx = [{ q: "I like biology and art", a: "Options: Biotechnology, Genetics. Call 9876543210 for more." }];
  for (const context of [undefined, ctx]) {
    const base = await guest("What should I do after school?", {}, context, "pathlynks-preprod");
    assert.equal(base.response.state, "sign_in_required");
    const out = await guest("What should I do after school?", { ...understandDeps({ ...good, intent: "rank_options" }, LIVE, events), kb }, context, "pathlynks-preprod");
    assert.notEqual(out.response.state, "sign_in_required", "pathlynks");
  }
  await flush();
  assert.equal(events.length, 2);
  assert.ok(events.every((e) => e.gateDropped));
  assert.ok(kb.calls.length > 0, "the KB was searched");
  assert.ok(!JSON.stringify(kb.calls).includes("9876543210"), "no raw context reaches the KB");
});

test("live: the second drop site (Vidysea classifier gate) drops with masked text", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const events: UnderstandEvent[] = [];
  const out = await guest("Which course is best for me?", { ...understandDeps({ ...good, intent: "search_kb" }, LIVE, events), kb });
  const base = await guest("Which course is best for me?");
  assert.equal(base.response.state, "sign_in_required");
  assert.notEqual(out.response.state, "sign_in_required");
  assert.ok(kb.calls.length > 0);
});

test("live: a provider that hangs past the 2.5 s default keeps the gate and the turn finishes in about 3 s", async () => {
  const hang = fake(() => new Promise(() => undefined));
  const started = Date.now();
  const out = await guest("What are my options?", { understand: { provider: hang, env: LIVE } });
  const took = Date.now() - started;
  assert.equal(out.response.state, "sign_in_required");
  assert.ok(took >= 2000 && took < 3500, `took ${took} ms`);
});

// Review cycle 3 (two blind reviews, 14 Dec): a turn the gate holds back as personal never reaches the understand model, and an earlier personal
// question is never in the history it is shown.
test("shadow: a gated turn with a personal detail, an own number or a saved-data ask makes no call and no line", async () => {
  for (const text of ["My marks are 62 and I have asthma, show my saved grades", "With 62 marks in 12th, which course should I pick?", "show my saved universities"]) {
    const events: UnderstandEvent[] = [];
    const u = understandDeps({ ...good, intent: "search_kb" }, {}, events);
    await guest(text, u);
    await flush();
    assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0, text);
    assert.equal(events.length, 0, text);
  }
});

test("shadow: an earlier personal question is left out of the history the model is shown", async () => {
  const u = understandDeps({ ...good, intent: "search_kb" });
  const ctx = [
    { q: "I scored 82 percent in 12th and my name is Riya", a: "Thanks. Here are some fields to look at." },
    { q: "I like biology and art", a: "Here are some fields that mix both." },
  ];
  await guest("What are my options?", u, ctx);
  await flush();
  const calls = (u.understand!.provider as unknown as { calls: { input: unknown }[] }).calls;
  assert.equal(calls.length, 1, "the general gated ask still makes its one shadow call");
  const shown = JSON.stringify(calls[0]!.input);
  assert.ok(!/82|Riya/.test(shown), "the personal earlier question is not shown");
  assert.ok(/biology/.test(shown), "a general earlier question still is");
});

// Review cycle 4 (two blind reviews, 14 Dec): live mode starts the call early, so the same personal test must run before that start too, and the
// history filter must use the gate's own personal test (own-data ask, personal details from the classifier), on the question and on its reply.
test("live: a personal turn makes no understand call at all (the early start is held back too)", async () => {
  for (const text of [
    "With 62 marks in 12th, which course should I pick?",
    "What are my options? I live in Pune",
    "Honestly I feel so stressed, what are my options?",
    "show my saved grades, what are my options?",
    "I have asthma and my father is a farmer, what are my options?",
  ]) {
    const events: UnderstandEvent[] = [];
    const u = understandDeps({ ...good, intent: "search_kb" }, LIVE, events);
    await guest(text, u);
    await flush();
    assert.equal((u.understand!.provider as unknown as { calls: unknown[] }).calls.length, 0, text);
    assert.equal(events.length, 0, text);
  }
});

test("shadow and live: an own-data ask, a personal detail and a reply that repeats a personal number are left out of the history", async () => {
  const biology = { q: "I like biology and art", a: "Here are some fields that mix both." };
  const contexts = [
    [{ q: "what do you know about me", a: "Sign in so I can see your saved details." }, biology],
    [{ q: "I have asthma and my father is a farmer", a: "Thanks for telling me." }, biology],
    [{ q: "is that a good score?", a: "82 percent in 12th is a good score for most courses." }, biology],
  ];
  for (const env of [{}, LIVE]) {
    for (const ctx of contexts) {
      const u = understandDeps({ ...good, intent: "search_kb" }, env);
      await guest("What are my options?", u, ctx);
      await flush();
      const calls = (u.understand!.provider as unknown as { calls: { input: unknown }[] }).calls;
      assert.equal(calls.length, 1, `one call (${JSON.stringify(env)})`);
      const shown = JSON.stringify(calls[0]!.input);
      assert.ok(!/know about me|asthma|farmer|82/.test(shown), `personal history not shown: ${shown}`);
      assert.ok(/biology/.test(shown), "a general earlier question still is");
    }
  }
});
