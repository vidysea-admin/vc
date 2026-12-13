import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES } from "@vc/db";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { DEFAULT_MEMORY_POLICY, type PartnerProfileReader } from "../src/partners.js";
import { adult, call, chatWorld, GERMANY_QUESTION, newThread, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const vt = "vidysea-dev";
const pt = "pathlynks-preprod";
const vid = "preprod.11111111-1111-4111-8111-111111111111";
const pl = "preprod.22222222-2222-4222-8222-222222222222";
const config = {
  VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "1",
  VC_TEST_VIDYSEA_DEV_SUBJECT: vid,
  VC_TEST_PATHLYNKS_PREPROD_SUBJECT: pl,
};

test("dev pairing requires explicit confirmation and two exact test-site subjects", () => {
  const none = new Map<string, PartnerProfileReader>();
  assert.equal(devPairingFromEnv({ ...config, VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "true" }, none), undefined);
  assert.equal(devPairingFromEnv({ ...config, VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: undefined }, none), undefined);
  assert.equal(devPairingFromEnv({ VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "1", VC_TEST_PATHLYNKS_USER_ID: pl, VC_TEST_VIDYSEA_USER_ID: vid }, none), undefined);
  for (const bad of ["", "guest", "synthetic@example.test", pl.slice(8), "prod." + pl.slice(8), pl + " "]) {
    assert.equal(devPairingFromEnv({ ...config, VC_TEST_PATHLYNKS_PREPROD_SUBJECT: bad }, none), undefined);
    assert.equal(devPairingFromEnv({ ...config, VC_TEST_VIDYSEA_DEV_SUBJECT: bad }, none), undefined);
  }
});

test("only the signed test pair sees both histories, never server headers, wrong tenants or another account", async () => {
  const persons = devPairingFromEnv(config, new Map())!;
  const w = chatWorld({ deps: {
    persons,
    partners: { authenticate: async () => ({ partnerId: vt, name: "Synthetic", allowedOrigins: [] }) },
  } });
  try {
    const vToken = await studentToken(adult(vid, vt));
    const pToken = await studentToken(adult(pl, pt));
    const vThread = await newThread(w, vToken, vid);
    const pThread = await newThread(w, pToken, pl);
    const open = (id: string, thread: string, token: string, headers?: Record<string, string>) =>
      call(w, "GET", threadsPath(id) + "/" + thread, { token, ...(headers ? { headers } : {}) });
    for (const [id, tenant] of [[vid, "vidysea"], [pl, "pathlynks"], [pl, vt], [vid, pt], [vid.replace("1111", "3333"), vt]] as const) {
      const token = await studentToken({ ...adult(id, tenant), paired: pl, email: "shared@example.test" });
      assert.equal((await open(id, pThread, token)).status, 404);
    }
    assert.equal((await open(vid, pThread, "vck_synthetic", { "x-vc-student-id": vid })).status, 404);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 0);
    assert.equal((await open(vid, pThread, vToken)).status, 200);
    assert.equal((await open(pl, vThread, pToken)).status, 200);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 2);
    assert.equal((await open(vid, pThread, "vck_synthetic", { "x-vc-student-id": vid })).status, 404);
  } finally { w.cleanup(); }
});

test("a missing or unavailable signed reader never falls back to platform data", async () => {
  for (const reader of [undefined, { tenantId: pt, facts: async () => { throw new Error("unavailable"); } }]) {
    const readers = new Map<string, PartnerProfileReader>();
    if (reader) readers.set(pt, reader);
    const persons = devPairingFromEnv(config, readers)!;
    const runtimeReads: string[] = [];
    const w = chatWorld({ deps: {
      persons, profile: { facts: async () => [] },
      memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY }),
      platformForTenant: tenant => { runtimeReads.push(tenant); return undefined; },
    } });
    try {
      const token = await studentToken(adult(vid, vt));
      const thread = await newThread(w, token, vid);
      const res = await call(w, "POST", turnsPath(vid, thread), { token, body: { text: GERMANY_QUESTION, clientTurnId: "no-profile" } });
      assert.equal(res.status, 200);
      assert.equal(runtimeReads.includes(pt), false);
    } finally { w.cleanup(); }
  }
});

test("signed partner profile supplies only allowed cross-site facts without a platform DB runtime", async () => {
  const reads: string[] = [];
  const readers = new Map<string, PartnerProfileReader>([
    [pt, { tenantId: pt, facts: async id => {
      reads.push(id);
      return [
        { key: "name", value: "Private Name", source: "pathlynks" },
        { key: "saved_careers", value: "Marine Biologist", source: "pathlynks" },
        { key: "assessment_status", value: "3 assessments completed", source: "pathlynks" },
        { key: "saved_careers", value: "Wrong Source", source: "vidysea" },
      ];
    } }],
    [vt, { tenantId: vt, facts: async id => {
      reads.push(id);
      return [
        { key: "shortlist", value: "Marine Biology BSc", source: "vidysea" },
        { key: "applications", value: "Private Application", source: "vidysea" },
      ];
    } }],
  ]);
  const persons = devPairingFromEnv(config, readers)!;
  let enabled = false;
  const w = chatWorld({ deps: {
    persons, profile: { facts: async () => [] },
    memoryPolicyForTenant: async tenant => ({ ...DEFAULT_MEMORY_POLICY, longTermEnabled: enabled || tenant === vt }),
  } });
  try {
    async function ask(id: string, tenant: string, turn: string) {
      const token = await studentToken(adult(id, tenant));
      const thread = await newThread(w, token, id);
      const start = w.provider.calls.length;
      const res = await call(w, "POST", turnsPath(id, thread), { token, body: { text: GERMANY_QUESTION, clientTurnId: turn } });
      assert.equal(res.status, 200);
      return JSON.stringify(w.provider.calls.slice(start).find(c => c.skillName === "kb-answer")?.input);
    }
    assert.doesNotMatch(await ask(vid, vt, "off"), /Marine Biologist/);
    assert.deepEqual(reads, []);
    enabled = true;
    const inVidysea = await ask(vid, vt, "on-v");
    assert.match(inVidysea, /Marine Biologist/);
    assert.match(inVidysea, /3 assessments completed/);
    assert.doesNotMatch(inVidysea, /Private Name|Wrong Source/);
    const inPathlynks = await ask(pl, pt, "on-p");
    // The linked reader is used, but unrelated public advice never needs named programme rows.
    assert.doesNotMatch(inPathlynks, /Marine Biology BSc/);
    assert.doesNotMatch(inPathlynks, /Private Application/);
    assert.deepEqual(reads, [pl, vid]);
    const token = await studentToken(adult(pl, pt));
    const thread = await newThread(w, token, pl);
    const own = await call(w, "POST", turnsPath(pl, thread), { token, body: {
      text:"Which universities have I shortlisted on Vidysea?",clientTurnId:"own-list",
    } });
    assert.equal(own.status,200);
    assert.equal(own.json.liveRecord,"linked");
    assert.match(own.json.message,/Marine Biology BSc/);
  } finally { w.cleanup(); }
});
