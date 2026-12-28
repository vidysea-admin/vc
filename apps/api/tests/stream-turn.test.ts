/**
 * Streaming (a), 8 Dec 2026: over `Accept: text/event-stream` every guest study answer starts with the code-written line, also when no tool fits.
 * The `turn` event is byte-for-byte the plain JSON answer, so the safety screen and the answer checks ran on the whole answer before it is shown.
 * Synthetic data only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import type { ApiResponse } from "../src/server.js";
import { leadStream } from "../src/anonymous.js";
import { respond } from "../src/server.js";
import { anonRequest, anonWorld } from "./anonymous-fixtures.js";
import { CRISIS_TEXT, adult, chatRequest, chatWorld, everythingStored, minor, newThread, settle, studentToken, turnsPath } from "./chat-fixtures.js";

const ORIGIN_V = "https://dev-new.vidysea.com";
const SSE = "text/event-stream, application/json";
const FIXED = new Set([
  "Working on your answer.", "Aapka jawab taiyaar ho raha hai.", "आपका जवाब तैयार हो रहा है।",
  "Working on your answer. Meanwhile, this may help:", "Aapka jawab taiyaar ho raha hai. Tab tak yeh kaam aa sakta hai:", "आपका जवाब तैयार हो रहा है। तब तक यह काम आ सकता है:",
]);

async function world() {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-stream-turn";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  // Live guest turns run the no-source safety screen; here it always clears.
  const screen = { kind: "mock", model: "screen-fake", generate: async () => ({ severity: "none", likelyBenign: true, rationale: "test" }) };
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), safetyScreen: { provider: screen, scope: "no_source" } } });
  const send = (text: string, accept?: string) =>
    w.handler(anonRequest({ text }, { headers: { "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V, ...(accept ? { accept } : {}) } }));
  return { w, send };
}
async function collect(res: ApiResponse): Promise<string> {
  let out = "";
  for await (const c of res.stream!) out += c;
  return out;
}
function events(raw: string): { event: string; data: any }[] {
  return raw.split("\n\n").filter(Boolean).map((blk) => {
    const [e, d] = blk.split("\n");
    return { event: e!.slice("event: ".length), data: JSON.parse(d!.slice("data: ".length)) };
  });
}

test("stream (a): a study ask with no matching tool streams the plain fixed line, then the turn equal to the plain JSON answer", async () => {
  const g = await world();
  try {
    for (const text of ["Which subjects are needed for engineering?", "Engineering ke liye kaunse subjects chahiye?", "इंजीनियरिंग के लिए कौन से विषय चाहिए?"]) {
      const plain = await g.send(text);
      assert.equal(plain.status, 200, plain.body);
      const res = await g.send(text, SSE);
      assert.ok(res.stream, `${text}: expected a stream`);
      const ev = events(await collect(res));
      assert.deepEqual(ev.map((e) => e.event), ["lead", "turn"], text);
      assert.ok(FIXED.has(ev[0]!.data.text), `${text} -> ${ev[0]!.data.text}`);
      assert.deepEqual(ev[0]!.data.tools, [], text);
      assert.deepEqual(ev[1]!.data, JSON.parse(plain.body), text);
    }
  } finally { g.w.cleanup(); }
});

test("stream (a): a greeting or small talk still gets the plain JSON reply with no stream", async () => {
  const g = await world();
  try {
    for (const text of ["Hello", "Tell me about yourself", "ok thanks"]) {
      const res = await g.send(text, SSE);
      assert.equal(res.stream, undefined, text);
      assert.equal(res.headers["content-type"], "application/json; charset=utf-8");
    }
  } finally { g.w.cleanup(); }
});

// ---------------------------------------------------------------------------
// 26 Dec: the signed-in turn sends the same early line, over the real chat route (and the partner wrapper with its CORS headers).
// ---------------------------------------------------------------------------
const LOAN_ASK = "What is the EMI on an education loan for Germany?";
const NOW_LINES = new Set([...FIXED].filter((l) => l.startsWith("Working on your answer")));
const clearing = (severity = "none") => ({ kind: "mock", model: "screen-fake", generate: async () => ({ severity, likelyBenign: severity === "none", rationale: "test" }) });
function signedWorld(over: Record<string, unknown> = {}, severity?: string) {
  return chatWorld({ deps: { graph: { safetyScreen: { provider: clearing(severity), authenticated: true } }, ...over } as never });
}
type SignedWorld = ReturnType<typeof signedWorld>;
/** One turn in a new thread; a stream is read to its end. */
async function signedTurn(w: SignedWorld, text: string, accept: string | undefined, o: { claims?: Record<string, unknown>; body?: Record<string, unknown>; thread?: string } = {}) {
  const token = await studentToken(o.claims ?? adult("stu-1", "vidysea-dev"));
  const thread = o.thread ?? (await newThread(w, token));
  const res = await w.handler(chatRequest("POST", turnsPath("stu-1", thread), { token, body: { text, ...o.body }, headers: accept ? { accept } : {} }));
  const ev = res.stream ? events(await collect(res)) : [];
  await settle();
  return { res, ev, thread, token };
}
const sameTurn = (b: any) => { const { turnId: _t, ...rest } = b; return JSON.parse(JSON.stringify(rest).replace(/"(?:turnId|surfaceId)":"[^"]*"/g, '"id"')); };

test("signed-in: Accept SSE gets the fixed line, then the very answer the plain call gives; the line is stored nowhere", async () => {
  const a = signedWorld(); const b = signedWorld();
  try {
    const plain = await signedTurn(a, LOAN_ASK, undefined);
    assert.equal(plain.res.status, 200, plain.res.body);
    assert.equal(plain.res.stream, undefined);
    const s = await signedTurn(b, LOAN_ASK, SSE);
    assert.equal(s.res.headers["content-type"], "text/event-stream; charset=utf-8");
    assert.equal(s.res.headers["cache-control"], "no-store");
    assert.deepEqual(s.ev.map((e) => e.event), ["lead", "turn"]);
    assert.ok(NOW_LINES.has(s.ev[0]!.data.text), s.ev[0]!.data.text);
    assert.deepEqual(sameTurn(s.ev[1]!.data), sameTurn(JSON.parse(plain.res.body)));
    assert.doesNotMatch(everythingStored(b.fakeDb), /Working on your answer/);
  } finally { a.cleanup(); b.cleanup(); }
});

test("signed-in: no Accept for a stream, or no line for the turn, is the plain JSON answer", async () => {
  const w = signedWorld();
  try {
    for (const accept of [undefined, "application/json", "*/*"]) {
      const r = await signedTurn(w, LOAN_ASK, accept);
      assert.equal(r.res.stream, undefined, String(accept));
      assert.match(r.res.headers["content-type"]!, /^application\/json/);
    }
  } finally { w.cleanup(); }
});

test("signed-in: no early line beside a crisis, a stress-shaped message, a message the screen flags, or a student without consent", async () => {
  const w = signedWorld(); const flagged = signedWorld({}, "possible");
  try {
    for (const text of [CRISIS_TEXT, "I feel hopeless about my education loan"]) {
      const r = await signedTurn(w, text, SSE);
      assert.equal(r.res.stream, undefined, text);
      assert.equal(r.res.status, 200, r.res.body);
    }
    const f = await signedTurn(flagged, LOAN_ASK, SSE);
    assert.equal(f.res.stream, undefined, "flagged by the screen");
    const adultThread = await signedTurn(w, "Hello", undefined);
    const m = await signedTurn(w, LOAN_ASK, SSE, { claims: minor("stu-1", "vidysea-dev"), thread: adultThread.thread });
    assert.equal(m.res.stream, undefined, "no consent");
  } finally { w.cleanup(); flagged.cleanup(); }
});

test("signed-in: a refusal before the line keeps its own status and plain JSON", async () => {
  const w = signedWorld();
  try {
    const token = await studentToken(adult("stu-1", "vidysea-dev"));
    const at = turnsPath("stu-1", await newThread(w, token));
    const accept = { accept: SSE };
    for (const [res, status] of [
      [await w.handler(chatRequest("POST", at, { body: { text: LOAN_ASK }, headers: accept })), 401],
      [await w.handler(chatRequest("POST", at, { token, body: { text: 1 }, headers: accept })), 400],
      [await w.handler(chatRequest("POST", turnsPath("stu-1", "no-such-thread"), { token, body: { text: LOAN_ASK }, headers: accept })), 404],
    ] as const) {
      assert.equal(res.status, status, res.body);
      assert.equal(res.stream, undefined);
      assert.match(res.headers["content-type"]!, /^application\/json/);
    }
  } finally { w.cleanup(); }
});

test("leadStream: a turn that fails after its line ends with an error event; one that throws before it rejects as before", async () => {
  const req = chatRequest("POST", "/x", { headers: { accept: SSE } });
  const lead = { text: "Working on your answer.", tools: [] };
  const mapped = (err: unknown) => respond(409, { error: (err as Error).message });
  const thrown = await leadStream(req, async (onLead) => { onLead!(lead); await new Promise((r) => setImmediate(r)); throw new Error("conflict"); }, mapped);
  await settle(); // nobody reads the stream yet: this must not become an unhandled rejection
  assert.deepEqual(events(await collect(thrown)).map((e) => [e.event, e.data]), [["lead", lead], ["error", { status: 409, body: { error: "conflict" } }]]);
  const refused = await leadStream(req, async (onLead) => { onLead!(lead); await new Promise((r) => setImmediate(r)); return respond(503, { error: "busy" }); }, mapped);
  assert.deepEqual(events(await collect(refused)).at(-1), { event: "error", data: { status: 503, body: { error: "busy" } } });
  await assert.rejects(leadStream(req, async () => { throw new Error("early"); }, mapped), /early/);
});

// ---------------------------------------------------------------------------
// 28 Dec (stream): a signed-in turn that fits no tool names the step that runs; a broken stream never doubles a turn.
// ---------------------------------------------------------------------------
const SUBJECTS_ASK = "Which subjects are needed for engineering?";

test("signed-in (28 Dec): a question that fits no tool streams the step line, then the plain answer; the line is stored nowhere", async () => {
  const a = signedWorld(); const b = signedWorld();
  try {
    const plain = await signedTurn(a, SUBJECTS_ASK, undefined);
    const s = await signedTurn(b, SUBJECTS_ASK, SSE);
    assert.deepEqual(s.ev.map((e) => e.event), ["lead", "turn"]);
    assert.equal(s.ev[0]!.data.text, "Searching the library.");
    assert.deepEqual(s.ev[0]!.data.tools, []);
    assert.deepEqual(sameTurn(s.ev[1]!.data), sameTurn(JSON.parse(plain.res.body)));
    assert.doesNotMatch(everythingStored(b.fakeDb), /Searching the library/);
  } finally { a.cleanup(); b.cleanup(); }
});

test("signed-in (28 Dec): a stream nobody reads, then the same turn id sent again, stores the question once", async () => {
  const w = signedWorld();
  try {
    const token = await studentToken(adult("stu-1", "vidysea-dev"));
    const thread = await newThread(w, token);
    const body = { text: SUBJECTS_ASK, clientTurnId: "dup-stream-1" };
    const first = await w.handler(chatRequest("POST", turnsPath("stu-1", thread), { token, body, headers: { accept: SSE } }));
    assert.ok(first.stream, "a stream was opened");
    await settle(); // the connection broke: the stream is never read
    const again = await w.handler(chatRequest("POST", turnsPath("stu-1", thread), { token, body, headers: { accept: SSE } }));
    if (again.stream) await collect(again);
    await settle();
    assert.ok(again.status === 200 || again.status === 409, String(again.status));
    const stored = everythingStored(w.fakeDb);
    assert.equal(stored.split(SUBJECTS_ASK).length - 1, 1, "the question is stored once");
  } finally { w.cleanup(); }
});
