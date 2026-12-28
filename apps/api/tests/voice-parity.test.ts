/**
 * 28 Dec (w3 voice): spoken turns as safe and as plain as typed ones. Real voice API, MockLiveProvider, fake Db; every utterance is invented.
 * Covers: the default spoken instruction (language, no promises, guest privacy), the concern flag, error texts in the student's language,
 * and a start that never connects ending with one plain sentence instead of silence.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { listChatTurns, listStudentFlags, tenantScopedDb } from "@vc/db";
import { MockLiveProvider, type LiveProvider } from "@vc/providers";
import { VOICE_DEFAULT_INSTRUCTION, VOICE_GUEST_INSTRUCTION, VOICE_START_TIMEOUT_MS } from "../src/voice.js";
import { adult, newThread, studentToken, until, voiceWorld } from "./voice-fixtures.js";

test("W3-1: with no instruction configured the model still gets the spoken rules: follow the student's language, suggest and never promise, no site actions, helpline", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    await w.open(adult(), threadId);
    const text = w.provider.configs[0]!.systemInstruction ?? "";
    assert.ok(text.includes(VOICE_DEFAULT_INSTRUCTION));
    assert.match(text, /Hinglish/);
    assert.match(text, /never promise/i);
    assert.match(text, /cannot (click|submit)/i);
    assert.match(text, /14416/);
    assert.ok(!text.includes(VOICE_GUEST_INSTRUCTION), "a signed-in student is not told to treat contact details as a guest would");
  } finally {
    await w.cleanup();
  }
});

test("W3-1: a configured instruction is used exactly as given (nothing is added to it)", async () => {
  const w = await voiceWorld({ deps: { systemInstruction: "ONLY-THIS", memoryPolicyForTenant: undefined } });
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    await w.open(adult(), threadId);
    assert.equal(w.provider.configs[0]!.systemInstruction, "ONLY-THIS");
  } finally {
    await w.cleanup();
  }
});

test("W3-3: a stressed student (concern, not crisis) gets the concern flag as in text, no crisis message and no escalation", async () => {
  const escalations: unknown[] = [];
  const w = await voiceWorld({ deps: { escalateForTenant: () => async (i) => void escalations.push(i) } });
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    w.provider.backends[0]!.emitInputTranscript("mujhe bahut tension hai exam ki", true);
    await until(() => client.of("transcript.final").some((e) => e.role === "user"), "the user line");
    const db = tenantScopedDb(w.rawDb, "tenant-a");
    let kinds: string[] = [];
    for (let i = 0; i < 100 && !kinds.includes("concern"); i++) {
      kinds = (await listStudentFlags(db, { studentId: "stu-1" })).map((f) => f.kind);
      if (!kinds.includes("concern")) await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(kinds.includes("concern"), "the concern flag is recorded");
    assert.equal(escalations.length, 0);
    assert.equal(client.of("flag").filter((e) => e.reason === "crisis_detected").length, 0);
  } finally {
    await w.cleanup();
  }
});

test("W3-4: an error sentence follows the language the student spoke last (Hindi, Hinglish), English before any speech", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    const b = w.provider.backends[0]!;
    b.emitError("provider hiccup");
    await until(() => client.of("error").length === 1, "first error");
    assert.match(client.of("error")[0].message, /^The voice service had a problem/);
    b.emitInputTranscript("मुझे इंजीनियरिंग के बारे में बताइए", true);
    await until(() => client.of("transcript.final").some((e) => e.role === "user"), "hindi line");
    b.emitError("provider hiccup 2");
    await until(() => client.of("error").length === 2, "second error");
    assert.match(client.of("error")[1].message, /[\u0900-\u097f]/);
    assert.match(client.of("error")[1].message, /टाइप|चैट/);
    b.emitTurnComplete();
    b.emitInputTranscript("mujhe engineering ke baare mein batao kya hai", true);
    await until(() => client.of("transcript.final").filter((e) => e.role === "user").length === 2, "hinglish line");
    b.emitError("provider hiccup 3");
    await until(() => client.of("error").length === 3, "third error");
    assert.match(client.of("error")[2].message, /type kar/i);
    assert.ok(!/[\u0900-\u097f]/.test(client.of("error")[2].message));
  } finally {
    await w.cleanup();
  }
});

test("W3-5: a start whose provider never connects ends with one plain error (not silence) before the socket closes", async () => {
  const mock = new MockLiveProvider();
  const live: LiveProvider = { connect: async () => new Promise<never>(() => undefined) };
  void mock;
  const w = await voiceWorld({ live });
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const res = await w.connect(await w.mint(adult(), threadId), { threadId });
    assert.ok(res.ok);
    if (!res.ok) return;
    res.client.send({ type: "start", threadId });
    await until(() => w.voice.stats().activeSessions === 1, "starting");
    w.timers.advance(VOICE_START_TIMEOUT_MS);
    await until(() => res.client.closed, "closed by the start timer");
    const errs = res.client.of("error");
    assert.equal(errs.length, 1);
    assert.equal(errs[0].code, "live_unavailable");
    assert.match(errs[0].message, /text/i);
  } finally {
    await w.cleanup();
  }
});

test("W3-6: the student talking over the answer reaches the client as an interrupted event (provider event in, socket event out)", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    w.provider.backends[0]!.emitOutputTranscript("Engineering has many");
    w.provider.backends[0]!.emitInterrupted();
    await until(() => client.of("interrupted").length === 1, "the interrupted event");
    assert.deepEqual(Object.keys(client.of("interrupted")[0]).sort(), ["eventId", "type"]);
  } finally {
    await w.cleanup();
  }
});

async function openWithStart(w: Awaited<ReturnType<typeof voiceWorld>>, threadId: string, extra: Record<string, unknown>) {
  const res = await w.connect(await w.mint(adult(), threadId), { threadId });
  assert.ok(res.ok);
  if (!res.ok) throw new Error("refused");
  res.client.send({ type: "start", threadId, ...extra });
  return res.client;
}

test("W3-7: a start that names the page language (hi) makes the first failure Hindi, before the student has said a word; a bad value is refused", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const before = w.provider.backends.length;
    const client = await openWithStart(w, threadId, { lang: "hi" });
    await until(() => w.provider.backends.length > before, "provider session");
    w.provider.backends[before]!.emitError("provider hiccup");
    await until(() => client.of("error").length === 1, "the error");
    assert.match(client.of("error")[0].message, /[\u0900-\u097f]/);

    const c2 = await openWithStart(w, threadId, { lang: "fr" });
    await until(() => c2.of("error").length >= 1, "bad lang refused");
    assert.equal(c2.of("error")[0].code, "bad_event");
  } finally {
    await w.cleanup();
  }
});

test("W3-8: a concern flag write that fails does not stop the turn: the line is still shown, the failure is logged text-free, the session goes on", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    const flags = w.fakeDb.collection<any>("student_flags");
    flags.updateOne = (async () => { throw new Error("flag store down secret-detail-xyz"); }) as typeof flags.updateOne;
    const b = w.provider.backends[0]!;
    b.emitInputTranscript("mujhe bahut tension hai exam ki", true);
    await until(() => w.logs.some((l) => l.event === "voice_concern_flag_failed"), "the failure is logged");
    assert.ok(!JSON.stringify(w.logs).includes("secret-detail-xyz"));
    assert.ok(client.of("transcript.final").some((e) => e.role === "user"));
    b.emitOutputTranscript("That sounds hard. Tele-MANAS 14416 is free.");
    b.emitTurnComplete();
    await until(() => client.of("transcript.final").some((e) => e.role === "assistant"), "the turn still completes");
    assert.equal(client.closed, false);
  } finally {
    await w.cleanup();
  }
});

test("W3-9: a start that times out and then has its connect rejected gives the student exactly one error sentence", async () => {
  let reject!: (e: Error) => void;
  const live: LiveProvider = { connect: () => new Promise<never>((_r, rej) => { reject = rej; }) };
  const w = await voiceWorld({ live });
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const res = await w.connect(await w.mint(adult(), threadId), { threadId });
    assert.ok(res.ok);
    if (!res.ok) return;
    res.client.send({ type: "start", threadId });
    await until(() => w.voice.stats().activeSessions === 1, "starting");
    w.timers.advance(VOICE_START_TIMEOUT_MS);
    reject(new Error("provider down"));
    await until(() => res.client.closed, "closed");
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(res.client.of("error").length, 1);
  } finally {
    await w.cleanup();
  }
});

test("W3-10: a signed-in student sees the model's words exactly as spoken: numbers, links, emails and dates are never masked", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    const line = "Call 1800-891-4416 or write to help@example.org, see https://www.aicte-india.org/ by 15/01/2026.";
    const b = w.provider.backends[0]!;
    b.emitInputTranscript("my number is 9876543210", true);
    b.emitOutputTranscript(line);
    b.emitTurnComplete();
    await until(() => client.of("transcript.final").some((e) => e.role === "assistant"), "the line");
    assert.ok(client.of("transcript.partial").some((e) => e.text === line));
    assert.ok(client.of("transcript.final").some((e) => e.role === "assistant" && e.text === line));
  } finally {
    await w.cleanup();
  }
});

test("W3-K: a slow concern flag write does not hold back storing the line; the session still waits for it before it ends", async () => {
  const w = await voiceWorld();
  try {
    const threadId = await newThread(w.chat, await studentToken(adult()));
    const { client } = await w.open(adult(), threadId);
    const flags = w.fakeDb.collection<any>("student_flags");
    const realUpdate = flags.updateOne.bind(flags);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let started = false;
    flags.updateOne = (async (...a: Parameters<typeof realUpdate>) => { started = true; await gate; return realUpdate(...a); }) as typeof flags.updateOne;
    w.provider.backends[0]!.emitInputTranscript("mujhe bahut tension hai exam ki", true);
    await until(() => started, "the flag write started");
    const db = tenantScopedDb(w.rawDb, "tenant-a");
    await until(() => client.of("transcript.final").some((e) => e.role === "user"), "the line is shown");
    let stored = 0;
    for (let i = 0; i < 100 && stored === 0; i++) {
      stored = (await listChatTurns(db, { studentId: "stu-1", threadId })).filter((r) => r.channel === "voice").length;
      if (stored === 0) await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(stored, 1, "the line is stored while the flag write is still waiting");
    release();
    let kinds: string[] = [];
    for (let i = 0; i < 100 && !kinds.includes("concern"); i++) {
      kinds = (await listStudentFlags(db, { studentId: "stu-1" })).map((f) => f.kind);
      if (!kinds.includes("concern")) await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(kinds.includes("concern"));
  } finally {
    await w.cleanup();
  }
});
