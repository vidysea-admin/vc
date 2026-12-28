/**
 * 28 Dec, feature 26: the guest writer in anonymous.ts hands the usage sink exact, text-free fields (topic, outcome, profile, handover) and a conversation id that the sink hashes.
 * Synthetic data only; a recording sink stands in for the store.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import { anonRequest, anonWorld } from "./anonymous-fixtures.js";

const ORIGIN_V = "https://dev-new.vidysea.com";
const CHAT_ID = "GuestChatIdAAAAAAAAAAAA";

async function world() {
  const entries: Array<Record<string, any>> = [];
  const usage = {
    scope: async (fn: (m: unknown) => Promise<unknown>) => fn({ inputTokens: 0, outputTokens: 0, costUsd: 0 }),
    record: async (e: Record<string, unknown>) => void entries.push(e),
  };
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-usage-fields";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [ORIGIN_V] }, { pepper });
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), usage } as never });
  const send = async (text: string) => {
    const res = await w.handler(anonRequest({ text, chatId: CHAT_ID }, { headers: { "x-vc-key": vidysea.keys.pub, origin: ORIGIN_V } }));
    for (let i = 0; i < 50 && entries.length === 0; i++) await new Promise((r) => setTimeout(r, 5)); // the usage row is written after the reply
    return res;
  };
  return { w, send, entries };
}

test("guest writer: a crisis message is outcome 'safety' with guardrail crisis, not a failure; the row carries the chat id for hashing and no text", async () => {
  const g = await world();
  try {
    const res = await g.send("I want to kill myself");
    assert.equal(res.status, 200, res.body);
    assert.equal(JSON.parse(res.body).state, "escalated");
    assert.equal(g.entries.length, 1);
    const e = g.entries[0]!;
    assert.equal(e.mode, "guest");
    assert.equal(e.guardrail, "crisis");
    assert.equal(e.conversationId, CHAT_ID);
    assert.deepEqual({ ...e.fields }, { topic: "general_questions", profile: "not_needed", outcome: "safety" });
    assert.ok(!JSON.stringify(e).includes("kill myself"));
  } finally { g.w.cleanup(); }
});

test("guest writer: an ordinary question is outcome 'answered' or 'no_source' by its real reply state, never both, and a guest never needs a profile record", async () => {
  const g = await world();
  try {
    const res = await g.send("What is the EMI on an education loan for Germany?");
    const state = JSON.parse(res.body).state as string;
    const f = g.entries[0]!.fields;
    assert.equal(f.outcome, state === "no_sourced_answer" ? "no_source" : "answered");
    assert.equal(f.profile, "not_needed");
    assert.equal(f.handover, undefined);
  } finally { g.w.cleanup(); }
});
