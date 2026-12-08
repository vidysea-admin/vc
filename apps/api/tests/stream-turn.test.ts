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
import { anonRequest, anonWorld } from "./anonymous-fixtures.js";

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
