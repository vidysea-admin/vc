/**
 * B2-1 step 1 (6 Dec 2026): a guest that sends `Accept: text/event-stream` gets the code-written lead line first when one exists, then the turn.
 * Without the header, or with it but no lead, the reply is the plain JSON it always was. Synthetic data only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import { createApiServer, type ApiResponse } from "../src/server.js";
import { anonRequest, anonWorld } from "./anonymous-fixtures.js";

const ORIGIN_V = "https://dev-new.vidysea.com";
const LOAN = "What is the EMI on an education loan for Germany?";
const SSE = "text/event-stream, application/json";

async function world(deps: Record<string, unknown> = {}) {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-lead-sse";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), ...deps } });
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

test("B2-1 API: Accept SSE with a lead streams lead then turn, and the turn deep-equals the plain JSON body", async () => {
  const g = await world();
  try {
    const plain = await g.send(LOAN);
    assert.equal(plain.status, 200, plain.body);
    assert.equal(plain.stream, undefined);
    const res = await g.send(LOAN, SSE);
    assert.equal(res.status, 200);
    assert.equal(res.headers["content-type"], "text/event-stream; charset=utf-8");
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.headers["x-accel-buffering"], "no");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    const ev = events(await collect(res));
    assert.deepEqual(ev.map((e) => e.event), ["lead", "turn"]);
    assert.equal(ev[0]!.data.text, "Working on your answer. Meanwhile, this may help:");
    assert.ok(ev[0]!.data.tools.length >= 1);
    assert.deepEqual(ev[1]!.data, JSON.parse(plain.body));
  } finally { g.w.cleanup(); }
});

test("B2-1 API: without the Accept header the response is plain JSON as before", async () => {
  const g = await world();
  try {
    for (const accept of [undefined, "application/json", "*/*"]) {
      const res = await g.send(LOAN, accept);
      assert.equal(res.stream, undefined);
      assert.equal(res.headers["content-type"], "application/json; charset=utf-8");
      assert.equal(res.status, 200);
      JSON.parse(res.body);
    }
  } finally { g.w.cleanup(); }
});

test("B2-1 API: Accept SSE but no lead (greeting, no-intent ask) is plain JSON", async () => {
  const g = await world();
  try {
    for (const text of ["Hello", "Tell me about yourself"]) {
      const res = await g.send(text, SSE);
      assert.equal(res.stream, undefined, text);
      assert.equal(res.headers["content-type"], "application/json; charset=utf-8");
      JSON.parse(res.body);
    }
  } finally { g.w.cleanup(); }
});

test("B2-1 API: a failure after the lead is an error event", async () => {
  const usage = {
    scope: async (fn: (m: unknown) => Promise<unknown>) => { await fn({ inputTokens: 0, outputTokens: 0, costUsd: 0 }); throw new Error("synthetic failure after the turn"); },
    record: async () => undefined,
  };
  const g = await world({ usage });
  try {
    const res = await g.send(LOAN, SSE);
    assert.equal(res.status, 200);
    const ev = events(await collect(res));
    assert.deepEqual(ev.map((e) => e.event), ["lead", "error"]);
    assert.equal(ev[1]!.data.status, 500);
    assert.equal(ev[1]!.data.body.error, "internal");
  } finally { g.w.cleanup(); }
});

test("B2-1 API: through the node:http adapter the events reach the client with the stream headers", async () => {
  const g = await world();
  const res = await g.send(LOAN, SSE);
  assert.ok(res.stream);
  const server = createApiServer(async () => res);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const { port } = server.address() as { port: number };
    const r = await fetch(`http://127.0.0.1:${port}/`, { method: "POST" });
    assert.equal(r.headers.get("content-type"), "text/event-stream; charset=utf-8");
    assert.equal(r.headers.get("x-accel-buffering"), "no");
    assert.deepEqual(events(await r.text()).map((e) => e.event), ["lead", "turn"]);
  } finally { server.close(); g.w.cleanup(); }
});
