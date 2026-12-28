import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, everythingStored, newThread, settle, studentToken, turnsPath } from "./chat-fixtures.js";

// 29 Dec (w6-slow): a linked student's turn read the own site's profile and, only after it came back, the other site's. The two reads do not depend on each other.
const tenant = "pathlynks-preprod", id = "preprod.11111111-1111-4111-8111-111111111111";

test("a linked turn starts the other site's profile read while the own site's read is still running", async (t) => {
  const order: string[] = [];
  let release!: () => void;
  const otherStarted = new Promise<void>((resolve) => { release = resolve; });
  const w = chatWorld({ deps: {
    persons: { vidyseaTenantId: "vidysea-dev", pathlynksTenantId: tenant,
      pairing: { getPathlynksPairing: async () => ({ ok: true, rows: [{ pathlynksStudentId: id }] }),
        getVidyseaPairing: async () => ({ ok: true, rows: [{ vidyseaUserId: "11111111-aaaa-bbbb-cccc-000000000001" }] }) },
      readLinkedProfile: async () => { order.push("other-started"); release(); return [{ key: "shortlist", value: "Synthetic college", source: "vidysea" as const }]; } },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY }),
    // The own read ends only once the other read has begun (or after a bounded 1 s, so a sequential build fails by order, not by hanging).
    profile: { facts: async () => {
      order.push("own-started");
      await Promise.race([otherStarted, new Promise((r) => setTimeout(r, 1000))]);
      order.push("own-done");
      return [{ key: "grade", value: "10", source: "pathlynks" as const }];
    } },
  } });
  t.after(w.cleanup);
  const token = await studentToken(adult(id, tenant)), threadId = await newThread(w, token, id);
  const out = await call(w, "POST", turnsPath(id, threadId), { token, body: { text: "Hello there" } });
  assert.equal(out.status, 200, out.body);
  assert.ok(order.indexOf("other-started") >= 0, "the other site was never read");
  assert.ok(order.indexOf("other-started") < order.indexOf("own-done"), `order: ${order.join(",")}`);
});

const OTHER = "11111111-aaaa-bbbb-cccc-000000000001";
function linkedWorld(over: { ownFails?: () => boolean; policy?: (site: string) => object }) {
  const reads = { other: 0, own: 0 };
  const w = chatWorld({ deps: {
    persons: { vidyseaTenantId: "vidysea-dev", pathlynksTenantId: tenant,
      pairing: { getPathlynksPairing: async () => ({ ok: true, rows: [{ pathlynksStudentId: id }] }), getVidyseaPairing: async () => ({ ok: true, rows: [{ vidyseaUserId: OTHER }] }) },
      readLinkedProfile: async () => { reads.other += 1; return [{ key: "shortlist", value: "Synthetic college", source: "vidysea" as const }]; } },
    memoryPolicyForTenant: async (site: string) => ({ ...DEFAULT_MEMORY_POLICY, ...(over.policy?.(site) ?? {}) }),
    profile: { facts: async () => {
      reads.own += 1;
      await new Promise((r) => setTimeout(r, 20)); // the other read has begun and ended before the own one fails
      if (over.ownFails?.()) throw new Error("own site down");
      return [{ key: "grade", value: "10", source: "pathlynks" as const }];
    } },
  } });
  return { w, reads };
}

test("the own-site read fails while the other site's read ran ahead: the turn ends as it did before, nothing is left over, nothing is unhandled", async (t) => {
  const loose: unknown[] = [];
  const onLoose = (e: unknown) => { loose.push(e); };
  process.on("unhandledRejection", onLoose);
  t.after(() => { process.off("unhandledRejection", onLoose); });
  let down = true;
  const { w, reads } = linkedWorld({ ownFails: () => down });
  t.after(w.cleanup);
  const token = await studentToken(adult(id, tenant)), threadId = await newThread(w, token, id);
  const failed = await call(w, "POST", turnsPath(id, threadId), { token, body: { text: "Hello there", clientTurnId: "own-down" } });
  await settle();
  assert.ok(failed.status === 503 || failed.status === 200, `status ${failed.status}`);
  assert.doesNotMatch(JSON.stringify(failed.json ?? failed.body), /Synthetic college/);
  assert.doesNotMatch(everythingStored(w.fakeDb), /Synthetic college/);
  assert.deepEqual(loose, []);
  const before = reads.other;
  down = false;
  const next = await call(w, "POST", turnsPath(id, threadId), { token, body: { text: "Hello again", clientTurnId: "own-up" } });
  assert.equal(next.status, 200, next.body);
  assert.ok(reads.other > before, "the next turn reads the other site afresh: no entry of the failed turn is reused");
});

test("memory policy switches the linked read off: the other site is never read and no fact of it reaches the turn", async (t) => {
  const { w, reads } = linkedWorld({ policy: (site) => (site === "vidysea-dev" ? { longTermEnabled: false, maxFacts: 0 } : {}) });
  t.after(w.cleanup);
  const token = await studentToken(adult(id, tenant)), threadId = await newThread(w, token, id);
  const out = await call(w, "POST", turnsPath(id, threadId), { token, body: { text: "Hello there", clientTurnId: "policy-off" } });
  await settle();
  assert.equal(out.status, 200, out.body);
  assert.equal(reads.other, 0);
  assert.doesNotMatch(everythingStored(w.fakeDb), /Synthetic college/);
});
