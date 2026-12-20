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

// G6: the pairing comes from Vidysea's own signed reply (its SSO snapshot names the PathLynks account), never from env, a token or a header.
import { profilePairingFromReaders } from "../src/dev-pairing.js";
import { createFakeDb } from "@vc/db/testing";
import { tenantScopedDb } from "@vc/db";

function g6Readers(named: () => string | null | Error) {
  const reads: string[] = [];
  const readers = new Map<string, PartnerProfileReader>([
    [vt, { tenantId: vt, facts: async () => [{ key: "shortlist", value: "Marine Biology BSc", source: "vidysea" }],
      pairedAccount: async (id: string) => { reads.push(id); const v = named(); if (v instanceof Error) throw v; return v; } }],
    [pt, { tenantId: pt, facts: async () => [{ key: "saved_careers", value: "Marine Biologist", source: "pathlynks" }] }],
  ]);
  return { readers, reads };
}

test("G6: profile pairing is off unless both test-site readers exist and Vidysea's reader can pair", () => {
  const { db } = createFakeDb();
  const dbf = (t: string) => tenantScopedDb(db, t);
  assert.equal(profilePairingFromReaders(new Map(), dbf), undefined);
  const { readers } = g6Readers(() => pl);
  assert.equal(profilePairingFromReaders(new Map([[vt, readers.get(vt)!]]), dbf), undefined);
  assert.equal(profilePairingFromReaders(new Map([[vt, { tenantId: vt, facts: async () => [] }], [pt, readers.get(pt)!]]), dbf), undefined);
  const p = profilePairingFromReaders(readers, dbf)!;
  assert.deepEqual(p.proxyTenants, [pt]);
  assert.equal(p.acceptsSubject!({ tenantId: vt, studentId: vid }), true);
  assert.equal(p.acceptsSubject!({ tenantId: pt, studentId: pl }), true);
  for (const s of [{ tenantId: vt, studentId: "stu-1" }, { tenantId: "vidysea", studentId: vid }, { tenantId: pt, studentId: pl + " " }]) assert.equal(p.acceptsSubject!(s), false);
});

test("G6: Vidysea side reads its own reply; PathLynks side needs a VC link that Vidysea still confirms", async () => {
  const { db } = createFakeDb();
  const dbf = (t: string) => tenantScopedDb(db, t);
  let named: string | null | Error = pl;
  const { readers, reads } = g6Readers(() => named);
  const p = profilePairingFromReaders(readers, dbf)!;
  assert.deepEqual(await p.pairing.getPathlynksPairing(vid), { ok: true, rows: [{ pathlynksStudentId: pl }] });
  named = null;
  assert.deepEqual(await p.pairing.getPathlynksPairing(vid), { ok: true, rows: [] });
  named = new Error("down");
  assert.deepEqual(await p.pairing.getPathlynksPairing(vid), { ok: false });
  named = pl;
  reads.length = 0;
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: true, rows: [] }, "no VC link yet: nothing to confirm");
  assert.deepEqual(reads, [], "no Vidysea read without a link");
  const { resolvePerson } = await import("@vc/db");
  await resolvePerson({ dbForTenant: dbf }, { tenantId: vt, studentId: vid, paired: { tenantId: pt, studentId: pl } });
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: true, rows: [{ vidyseaUserId: vid }] });
  assert.deepEqual(reads, [vid]);
  named = "preprod.33333333-3333-4333-8333-333333333333";
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: true, rows: [] }, "Vidysea no longer names this account");
  named = new Error("down");
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: false });
});

test("G6: a PathLynks proxy turn sees the linked Vidysea history only after Vidysea named the pair; Vidysea proxy turns stay unlinked", async () => {
  let named: string | null = pl;
  const { readers } = g6Readers(() => named);
  let w: ReturnType<typeof chatWorld>;
  const persons = profilePairingFromReaders(readers, t => w.deps.dbForTenant(t))!;
  const partner = { id: pt };
  w = chatWorld({ deps: { persons, partners: { authenticate: async () => ({ partnerId: partner.id, name: "Synthetic", allowedOrigins: [] }) } } });
  try {
    const proxy = (id: string) => ({ "x-vc-student-id": id, "x-vc-student-age": "20", "x-vc-guardian-consent": "true" });
    const list = async (id: string) => (await call(w, "GET", threadsPath(id), { token: "vck_synthetic", headers: proxy(id) })).json;
    const vToken = await studentToken(adult(vid, vt));
    const vThread = await newThread(w, vToken, vid);
    const before = JSON.stringify(await list(pl));
    assert.ok(!before.includes(vThread), "no link before a Vidysea turn named the pair");
    assert.equal((await call(w, "GET", threadsPath(vid), { token: vToken })).status, 200);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 2, "Vidysea's own reply linked the pair");
    assert.ok(JSON.stringify(await list(pl)).includes(vThread), "the PathLynks proxy turn now lists the Vidysea thread");
    const other = "preprod.44444444-4444-4444-8444-444444444444";
    assert.ok(!JSON.stringify(await list(other)).includes(vThread), "another PathLynks student never sees it");
    named = null;
    assert.ok(!JSON.stringify(await list(pl)).includes(vThread), "an unlink on Vidysea's side ends the shared view");
  } finally { w.cleanup(); }
});

test("G6: a Vidysea proxy turn never gets a person or a link, even when Vidysea names a pair", async () => {
  const { readers } = g6Readers(() => pl);
  let w: ReturnType<typeof chatWorld>;
  const persons = profilePairingFromReaders(readers, t => w.deps.dbForTenant(t))!;
  w = chatWorld({ deps: { persons, partners: { authenticate: async () => ({ partnerId: vt, name: "Synthetic", allowedOrigins: [] }) } } });
  try {
    const res = await call(w, "GET", threadsPath(vid), { token: "vck_synthetic", headers: { "x-vc-student-id": vid, "x-vc-student-age": "20", "x-vc-guardian-consent": "true" } });
    assert.equal(res.status, 200);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 0);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 0);
  } finally { w.cleanup(); }
});

test("G6: an old Vidysea account on the same person never blocks the one Vidysea names today", async () => {
  const { db } = createFakeDb();
  const dbf = (t: string) => tenantScopedDb(db, t);
  const vid2 = "preprod.55555555-5555-4555-8555-555555555555";
  const names = new Map<string, string | null>([[vid, pl], [vid2, pl]]);
  const readers = new Map<string, PartnerProfileReader>([
    [vt, { tenantId: vt, facts: async () => [], pairedAccount: async (id: string) => names.get(id) ?? null }],
    [pt, { tenantId: pt, facts: async () => [] }],
  ]);
  const p = profilePairingFromReaders(readers, dbf)!;
  const { resolvePerson } = await import("@vc/db");
  await resolvePerson({ dbForTenant: dbf }, { tenantId: vt, studentId: vid, paired: { tenantId: pt, studentId: pl } });
  await resolvePerson({ dbForTenant: dbf }, { tenantId: vt, studentId: vid2, paired: { tenantId: pt, studentId: pl } });
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: true, rows: [] }, "both still named: ambiguous, unlinked");
  names.set(vid, null);
  assert.deepEqual(await p.pairing.getVidyseaPairing(pl), { ok: true, rows: [{ vidyseaUserId: vid2 }] }, "Vidysea re-paired: the new account wins");
});

test("SH01: an inconsistent link or merge stops reverse pairing before any partner lookup", async () => {
  const { PERSON_TENANT, resolvePerson } = await import("@vc/db");
  for (const fault of ["own", "child"]) {
    const { db } = createFakeDb();
    const dbForTenant = (t: string) => tenantScopedDb(db, t);
    const { readers, reads } = g6Readers(() => pl);
    const persons = profilePairingFromReaders(readers, dbForTenant)!;
    const root = await resolvePerson({ dbForTenant }, { tenantId: pt, studentId: pl, paired: { tenantId: vt, studentId: vid } });
    if (fault === "own") {
      await dbForTenant(pt).collection<{ _id: string; studentId: string }>(COLLECTION_NAMES.vc_person_links)
        .updateOne({ _id: pl }, { $set: { studentId: "mismatch" } });
    } else {
      await dbForTenant(PERSON_TENANT).collection<{ _id: string; status: string; mergedInto: string }>(COLLECTION_NAMES.vc_persons)
        .insertOne({ _id: "bad", status: "active", mergedInto: root!.personId });
    }
    assert.deepEqual(await persons.pairing.getVidyseaPairing(pl), { ok: false }, fault);
    assert.deepEqual(reads, []);
  }
});

test("SH01: malformed or excess candidates stop shared history, recovery requires the current pairing", async () => {
  const { resolvePerson } = await import("@vc/db");
  const ids = Array.from({ length: 5 }, (_, i) => vid.slice(0, -1) + (i + 1));
  const confirmed = new Set([vid]);
  const reads: string[] = [];
  const readers = new Map<string, PartnerProfileReader>([
    [vt, { tenantId: vt, facts: async () => [], pairedAccount: async id => { reads.push(id); return confirmed.has(id) ? pl : null; } }],
    [pt, { tenantId: pt, facts: async () => [] }],
  ]);
  let w: ReturnType<typeof chatWorld>;
  const dbForTenant = (t: string) => w.deps.dbForTenant(t);
  const persons = profilePairingFromReaders(readers, dbForTenant)!;
  w = chatWorld({ deps: { persons, partners: { authenticate: async () => ({ partnerId: pt, name: "Synthetic", allowedOrigins: [] }) } } });
  try {
    const own = await newThread(w, await studentToken(adult(pl, pt)), pl);
    const first = await newThread(w, await studentToken(adult(vid, vt)), vid);
    const list = async () => {
      const res = await call(w, "GET", threadsPath(pl), { token: "vck_synthetic",
        headers: { "x-vc-student-id": pl, "x-vc-student-age": "20", "x-vc-guardian-consent": "true" } });
      assert.equal(res.status, 200);
      return JSON.stringify(res.json);
    };
    const links = dbForTenant(vt).collection<{ _id: string; studentId: string; vcPersonId: string }>(COLLECTION_NAMES.vc_person_links);
    for (const studentId of ["preprod.invalid", vid + " ", vid.slice(0, -1) + "A"]) {
      const valid = await resolvePerson({ dbForTenant }, { tenantId: vt, studentId: vid, paired: { tenantId: pt, studentId: pl } });
      assert.ok(valid?.linked);
      await links.insertOne({ _id: studentId, studentId, vcPersonId: valid.personId });
      reads.length = 0;
      assert.deepEqual(await persons.pairing.getVidyseaPairing(pl), { ok: false });
      const ownOnly = await list();
      assert.ok(ownOnly.includes(own) && !ownOnly.includes(first));
      assert.deepEqual(reads, []);
      await links.deleteMany({ studentId });
      const recovered = await list();
      assert.ok(reads.includes(vid) && recovered.includes(own) && recovered.includes(first));
    }
    for (const studentId of ids.slice(0, 4)) {
      await resolvePerson({ dbForTenant }, { tenantId: vt, studentId, paired: { tenantId: pt, studentId: pl } });
    }
    const second = await newThread(w, await studentToken(adult(ids[1]!, vt)), ids[1]!);
    assert.deepEqual(await persons.pairing.getVidyseaPairing(pl), { ok: true, rows: [{ vidyseaUserId: vid }] });
    assert.ok((await list()).includes(first));
    const fifth = ids[4]!;
    confirmed.add(fifth);
    await resolvePerson({ dbForTenant }, { tenantId: vt, studentId: fifth, paired: { tenantId: pt, studentId: pl } });
    reads.length = 0;
    assert.deepEqual(await persons.pairing.getVidyseaPairing(pl), { ok: false });
    const blocked = await list();
    assert.ok(blocked.includes(own) && !blocked.includes(first) && !blocked.includes(second));
    assert.deepEqual(reads, []);
    await dbForTenant(vt).collection(COLLECTION_NAMES.vc_person_links).deleteMany({ studentId: fifth });
    confirmed.clear();
    confirmed.add(ids[1]!);
    const restored = await list();
    assert.ok(reads.includes(ids[1]!));
    assert.ok(restored.includes(own) && restored.includes(second) && !restored.includes(first));
  } finally { w.cleanup(); }
});
