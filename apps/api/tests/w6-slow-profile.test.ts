import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, newThread, studentToken, turnsPath } from "./chat-fixtures.js";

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
