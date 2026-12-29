/**
 * unified-history (unit E): resolvePerson, the link rows and the once-only history merge. Fake DB only (B8); every id is invented (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES, PERSON_TENANT, claimChatTurn, executeErasure, requestErasure, createChatThread, listChatThreads, mergePersonHistory, resolvePerson, tenantScopedDb } from "../src/index.js";
import { confirmTwiceAndApprove } from "../src/testing.js";
import { createFakeDb } from "./fakes.js";

const VID = { tenantId: "vidysea-dev", studentId: "11111111-aaaa-bbbb-cccc-000000000001" };
const PL = { tenantId: "pathlynks-preprod", studentId: "pl-student-7001" };

function setup() {
  const { db, fakeDb } = createFakeDb();
  let n = 0;
  let clock = Date.parse("2026-12-01T00:00:00Z");
  const deps = {
    dbForTenant: (t: string) => tenantScopedDb(db, t),
    newId: () => `person-${++n}`,
    now: () => new Date((clock += 1000)),
  };
  return { db, fakeDb, deps };
}

test("a pairing found: both site accounts share one person", async () => {
  const { deps, fakeDb } = setup();
  const a = await resolvePerson(deps, { ...VID, paired: PL });
  assert.ok(a);
  assert.equal(a.linked, true);
  const b = await resolvePerson(deps, { ...PL, paired: VID });
  assert.equal(b?.personId, a.personId);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 1);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 2);
  const c = await resolvePerson(deps, VID);
  assert.equal(c?.personId, a.personId, "the stored link answers a later turn with no pairing read");
});

test("no pairing: separate persons and nothing merged", async () => {
  const { deps, fakeDb } = setup();
  const a = await resolvePerson(deps, { ...VID, paired: null });
  const b = await resolvePerson(deps, PL);
  assert.ok(a && b);
  assert.notEqual(a.personId, b.personId);
  assert.equal(a.linked, false);
  assert.deepEqual(await mergePersonHistory(deps, a), { merged: false, threads: 0, turns: 0 });
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 2);
});

test("a guest or a malformed identity never resolves to a person and writes nothing", async () => {
  const { deps, fakeDb } = setup();
  for (const studentId of ["", "   ", "guest-abc", "guest_1", "Guest:77", "anonymous", "anon-9"]) {
    assert.equal(await resolvePerson(deps, { tenantId: "vidysea-dev", studentId, paired: PL }), null, studentId);
  }
  assert.equal(await resolvePerson(deps, { tenantId: "bad tenant!", studentId: "x1" }), null);
  assert.equal(await resolvePerson(deps, { tenantId: PERSON_TENANT, studentId: "x1" }), null);
  assert.equal(await resolvePerson(deps, { tenantId: "vidysea-dev", studentId: undefined as never }), null);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 0);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 0);
  const own = await resolvePerson(deps, { ...VID, paired: { tenantId: "pathlynks-preprod", studentId: "guest-1" } });
  assert.equal(own?.linked, false, "a guest named as the paired account is not linked");
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 1);
});

test("both accounts already have a person: the older survives and the other is marked merged, idempotently", async () => {
  const { deps, fakeDb } = setup();
  const first = await resolvePerson(deps, VID);
  const second = await resolvePerson(deps, PL);
  assert.ok(first && second);
  const merged = await resolvePerson(deps, { ...PL, paired: VID });
  assert.equal(merged?.personId, first.personId);
  const again = await resolvePerson(deps, { ...VID, paired: PL });
  assert.equal(again?.personId, first.personId);
  const persons = fakeDb.collection(COLLECTION_NAMES.vc_persons).all() as unknown as { _id: string; status: string; mergedInto?: string }[];
  const loser = persons.find((p) => p._id.endsWith(second.personId));
  assert.equal(loser?.status, "merged");
  assert.equal(loser?.mergedInto, first.personId);
  const links = fakeDb.collection(COLLECTION_NAMES.vc_person_links).all() as unknown as { vcPersonId: string }[];
  assert.deepEqual(new Set(links.map((l) => l.vcPersonId)), new Set([first.personId]));
});

async function seedThread(deps: ReturnType<typeof setup>["deps"], site: { tenantId: string; studentId: string }, threadId: string) {
  const db = deps.dbForTenant(site.tenantId);
  await createChatThread(db, { studentId: site.studentId, threadId, textStored: true });
  await claimChatTurn(db, { studentId: site.studentId, threadId, turnId: "t1", text: "hello", requestHash: "h", channel: "text" });
}

test("the history merge tags both sites' rows once and a second call writes nothing", async () => {
  const { deps, fakeDb } = setup();
  await seedThread(deps, VID, "th-v");
  await seedThread(deps, PL, "th-p");
  const person = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  const first = await mergePersonHistory(deps, person);
  assert.equal(first.merged, true);
  assert.equal(first.threads, 2);
  assert.ok(first.turns >= 2);
  const threads = fakeDb.collection(COLLECTION_NAMES.chat_threads).all() as unknown as { vcPersonId?: string }[];
  assert.equal(threads.length, 2, "no thread is copied");
  assert.ok(threads.every((t) => t.vcPersonId === person.personId));
  assert.deepEqual(await mergePersonHistory(deps, person), { merged: false, threads: 0, turns: 0 });
  assert.equal(fakeDb.collection(COLLECTION_NAMES.chat_threads).all().length, 2);
});

test("a malformed same-site pairing cannot join two students in one tenant", async () => {
  const { deps, fakeDb } = setup();
  const other = { ...VID, studentId: "vid-other" };
  const person = await resolvePerson(deps, { ...VID, paired: other });
  assert.equal(person?.linked, false);
  assert.deepEqual(person?.sites, [VID]);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 1);
});

test("a concurrent first sign-in at the paired site converges on one person before returning linked", async () => {
  const { deps, fakeDb } = setup();
  const first = (await resolvePerson(deps, VID))!;
  const links = fakeDb.collection<{ _id: string; studentId: string }>(COLLECTION_NAMES.vc_person_links);
  const insert = links.insertOne.bind(links);
  links.insertOne = async (doc) => {
    links.insertOne = insert;
    assert.equal(doc.studentId, PL.studentId);
    await resolvePerson(deps, PL);
    return insert(doc);
  };
  const joined = await resolvePerson(deps, { ...VID, paired: PL });
  assert.equal(joined?.linked, true);
  assert.equal(joined?.personId, first.personId);
  assert.equal((await resolvePerson(deps, PL))?.personId, first.personId);
});

test("newly paired account with existing chats and no link gets history tagged after an earlier merge", async () => {
  const { deps } = setup();
  const early = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  await mergePersonHistory(deps, early);
  const next = { ...PL, studentId: "pl-student-7002" };
  await seedThread(deps, next, "new-pair-chat");
  const joined = (await resolvePerson(deps, { ...VID, paired: next }))!;
  assert.equal(joined.personId, early.personId);
  const merge = await mergePersonHistory(deps, joined);
  assert.equal(merge.threads, 1);
  assert.ok(merge.turns >= 1);
  assert.equal((await mergePersonHistory(deps, joined)).merged, false);
});

test("another student's rows are never tagged or read", async () => {
  const { deps, fakeDb } = setup();
  const other = { tenantId: "vidysea-dev", studentId: "22222222-aaaa-bbbb-cccc-000000000002" };
  await seedThread(deps, other, "th-other");
  await seedThread(deps, VID, "th-v");
  const person = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  await mergePersonHistory(deps, person);
  const rows = fakeDb.collection(COLLECTION_NAMES.chat_threads).all() as unknown as { threadId: string; vcPersonId?: string }[];
  assert.equal(rows.find((r) => r.threadId === "th-other")?.vcPersonId, undefined);
  assert.equal(rows.find((r) => r.threadId === "th-v")?.vcPersonId, person.personId);
  const other2 = await resolvePerson(deps, other);
  assert.notEqual(other2?.personId, person.personId);
  assert.equal((await listChatThreads(deps.dbForTenant("vidysea-dev"), { studentId: other.studentId })).items.length, 1);
});

test("a person that absorbs another is merged again so the newly joined account's history is tagged", async () => {
  const { deps, fakeDb } = setup();
  await seedThread(deps, VID, "th-v");
  const early = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  await mergePersonHistory(deps, early);
  const third = { tenantId: "pathlynks-preprod", studentId: "pl-student-7002" };
  await seedThread(deps, third, "th-3");
  const older = await resolvePerson(deps, third); // its own person, created after
  const joined = (await resolvePerson(deps, { ...third, paired: VID }))!;
  assert.equal(joined.personId, early.personId);
  assert.notEqual(older?.personId, early.personId);
  const again = await mergePersonHistory(deps, joined);
  assert.equal(again.merged, true);
  const rows = fakeDb.collection(COLLECTION_NAMES.chat_threads).all() as unknown as { threadId: string; vcPersonId?: string }[];
  assert.equal(rows.find((r) => r.threadId === "th-3")?.vcPersonId, early.personId);
});

test("erasing a student on one site removes that site's link only; the person and the other site's link stay", async () => {
  const { deps, fakeDb } = setup();
  const person = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  const vdb = deps.dbForTenant(VID.tenantId);
  const { requestId } = await requestErasure(vdb, { studentId: VID.studentId, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmTwiceAndApprove(vdb, { requestId, confirmedBy: "admin-2" });
  const { receipt } = await executeErasure(vdb, requestId);
  assert.equal(receipt.collections.find((l) => l.collection === COLLECTION_NAMES.vc_person_links)?.deleted, 1);
  const links = fakeDb.collection(COLLECTION_NAMES.vc_person_links).all() as unknown as { studentId: string; vcPersonId: string }[];
  assert.deepEqual(links.map((l) => l.studentId), [PL.studentId]);
  assert.equal(links[0]!.vcPersonId, person.personId);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 1);
});

async function eraseSite(deps: ReturnType<typeof setup>["deps"], site: { tenantId: string; studentId: string }, complete: boolean) {
  const sdb = deps.dbForTenant(site.tenantId);
  const { requestId } = await requestErasure(sdb, { studentId: site.studentId, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmTwiceAndApprove(sdb, { requestId, confirmedBy: "admin-2" });
  if (complete) await executeErasure(sdb, requestId);
}

test("a fenced paired account is never linked or stamped; the caller continues unlinked", async () => {
  const { deps, fakeDb } = setup();
  await seedThread(deps, PL, "th-p");
  await eraseSite(deps, PL, false); // approved, fence in force
  const r = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  assert.equal(r.linked, false);
  assert.deepEqual(r.sites, [VID]);
  const links = fakeDb.collection(COLLECTION_NAMES.vc_person_links).all() as unknown as { studentId: string }[];
  assert.deepEqual(links.map((l) => l.studentId), [VID.studentId], "no link row for the fenced account");
  const rows = fakeDb.collection(COLLECTION_NAMES.chat_threads).all() as unknown as { vcPersonId?: string }[];
  assert.ok(rows.every((t) => t.vcPersonId === undefined));
});

test("a fenced own account resolves to no person at all", async () => {
  const { deps, fakeDb } = setup();
  await eraseSite(deps, VID, false);
  assert.equal(await resolvePerson(deps, { ...VID, paired: PL }), null);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_person_links).all().length, 0);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 0);
});

test("mergePersonHistory skips a site fenced after linking and leaves the person unmarked so a later call finishes", async () => {
  const { deps, fakeDb } = setup();
  await seedThread(deps, VID, "th-v");
  await seedThread(deps, PL, "th-p");
  const person = (await resolvePerson(deps, { ...VID, paired: PL }))!;
  await eraseSite(deps, PL, false);
  const r = await mergePersonHistory(deps, person);
  assert.equal(r.merged, false);
  const rows = fakeDb.collection(COLLECTION_NAMES.chat_threads).all() as unknown as { threadId: string; vcPersonId?: string }[];
  assert.equal(rows.find((t) => t.threadId === "th-p")?.vcPersonId, undefined);
  assert.equal(rows.find((t) => t.threadId === "th-v")?.vcPersonId, person.personId);
  assert.equal((fakeDb.collection(COLLECTION_NAMES.vc_persons).all() as unknown as { historyMergedAt?: string }[])[0]!.historyMergedAt, undefined);
});

test("a concurrent first sign-in that loses the link race leaves no orphan person row", async () => {
  const { deps, fakeDb } = setup();
  const winner = (await resolvePerson(deps, VID))!;
  // The loser's first read of its own link misses (as if read just before the winner inserted), then the insert collides.
  let misses = 1;
  const racing = {
    ...deps,
    dbForTenant: (t: string) => {
      const db = deps.dbForTenant(t);
      return new Proxy(db, {
        get(target, prop, recv) {
          if (prop !== "collection") return Reflect.get(target, prop, recv);
          return (name: string, ...rest: unknown[]) => {
            const col = (target.collection as (n: string, ...r: unknown[]) => Record<string, unknown>)(name, ...rest);
            if (name !== COLLECTION_NAMES.vc_person_links) return col;
            return new Proxy(col, {
              get(c, p, r2) {
                if (p === "findOne") return async (...a: unknown[]) => (misses-- > 0 ? null : (c.findOne as (...x: unknown[]) => unknown)(...a));
                const v = Reflect.get(c, p, r2);
                return typeof v === "function" ? v.bind(c) : v;
              },
            });
          };
        },
      });
    },
  };
  const loser = await resolvePerson(racing as typeof deps, VID);
  assert.equal(loser?.personId, winner.personId);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_persons).all().length, 1, "the loser's person row was removed");
});

test("G6: linkedAccountsOf names the other site's accounts of the same person, and nothing before a link", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  const { deps } = setup();
  assert.deepEqual(await linkedAccountsOf(deps, PL, VID.tenantId), [], "no link row yet");
  await resolvePerson(deps, PL);
  assert.deepEqual(await linkedAccountsOf(deps, PL, VID.tenantId), [], "an unlinked person has no other account");
  await resolvePerson(deps, { ...VID, paired: PL });
  assert.deepEqual(await linkedAccountsOf(deps, PL, VID.tenantId), [VID.studentId]);
  assert.deepEqual(await linkedAccountsOf(deps, VID, PL.tenantId), [PL.studentId]);
  assert.deepEqual(await linkedAccountsOf(deps, PL, PL.tenantId), [], "never the same site");
  assert.deepEqual(await linkedAccountsOf(deps, { tenantId: PL.tenantId, studentId: "guest-1" }, VID.tenantId), []);
});

test("G6: a second account on the other site is returned as a candidate, not hidden", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  const { deps } = setup();
  await resolvePerson(deps, { ...VID, paired: PL });
  const second = { tenantId: VID.tenantId, studentId: "11111111-aaaa-bbbb-cccc-000000000002" };
  await resolvePerson(deps, { ...second, paired: PL });
  assert.deepEqual((await linkedAccountsOf(deps, PL, VID.tenantId)).sort(), [VID.studentId, second.studentId].sort());
});

test("G6: an account left on a person that merged away is still a candidate (older second account wins the merge)", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  const { deps } = setup();
  const second = { tenantId: VID.tenantId, studentId: "11111111-aaaa-bbbb-cccc-000000000003" };
  await resolvePerson(deps, second);
  await resolvePerson(deps, { ...VID, paired: PL });
  await resolvePerson(deps, { ...second, paired: PL });
  assert.deepEqual((await linkedAccountsOf(deps, PL, VID.tenantId)).sort(), [VID.studentId, second.studentId].sort());
});

test("SH01: a full candidate budget still checks accounts on later merged people", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  const { deps } = setup();
  const root = (await resolvePerson(deps, { ...PL, paired: VID }))!.personId;
  const people = deps.dbForTenant(PERSON_TENANT).collection<{ _id: string; mergedInto: string; status: string }>(COLLECTION_NAMES.vc_persons);
  await people.insertOne({ _id: "old", mergedInto: root, status: "merged" });
  assert.deepEqual(await linkedAccountsOf(deps, PL, VID.tenantId, 1), [VID.studentId]);
  const links = deps.dbForTenant(VID.tenantId).collection<{ _id: string; studentId: string; vcPersonId: string }>(COLLECTION_NAMES.vc_person_links);
  await links.insertOne({ _id: "earlier", studentId: "earlier", vcPersonId: "old" });
  await assert.rejects(linkedAccountsOf(deps, PL, VID.tenantId, 1), /incomplete/i);
  assert.deepEqual((await linkedAccountsOf(deps, PL, VID.tenantId, 2)).sort(), [VID.studentId, "earlier"].sort());
  for (const n of [0, -1, 1.5, NaN, Infinity, 2 ** 31 - 1]) {
    await assert.rejects(linkedAccountsOf(deps, PL, VID.tenantId, n), RangeError);
  }
});

test("SH01: exact depth, breadth and total people are accepted, even an extra empty branch is detected", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  for (const dimension of ["depth", "breadth", "people"]) {
    const { deps } = setup();
    const root = (await resolvePerson(deps, { ...PL, paired: VID }))!.personId;
    const people = deps.dbForTenant(PERSON_TENANT).collection<{ _id: string; mergedInto: string; status: string }>(COLLECTION_NAMES.vc_persons);
    const ids = [root];
    const count = dimension === "depth" ? 3 : dimension === "breadth" ? 4 : 15;
    for (let i = 1; i <= count + 1; i++) {
      const parent = dimension === "depth" ? i - 1 : dimension === "breadth" ? 0 : Math.floor((i - 1) / 4);
      const id = "merged-" + i;
      await people.insertOne({ _id: id, mergedInto: ids[parent]!, status: "merged" });
      ids.push(id);
      if (i === count) assert.deepEqual(await linkedAccountsOf(deps, PL, VID.tenantId), [VID.studentId], dimension);
    }
    await assert.rejects(linkedAccountsOf(deps, PL, VID.tenantId), /incomplete/i, dimension);
  }
});

test("SH01: malformed links and inconsistent person rows are not evidence of an empty or unique match", async () => {
  const { linkedAccountsOf } = await import("../src/index.js");
  for (const fault of ["own", "other", "missing", "merged", "active edge", "active child"]) {
    const { deps } = setup();
    const root = (await resolvePerson(deps, { ...PL, paired: VID }))!.personId;
    const people = deps.dbForTenant(PERSON_TENANT).collection<{ _id: string; mergedInto?: string; status: string }>(COLLECTION_NAMES.vc_persons);
    if (fault === "own" || fault === "other") {
      const site = fault === "own" ? PL : VID;
      await deps.dbForTenant(site.tenantId).collection<{ _id: string; studentId: string }>(COLLECTION_NAMES.vc_person_links)
        .updateOne({ _id: site.studentId }, { $set: { studentId: "mismatch" } });
    } else if (fault === "missing") await people.deleteMany({ _id: root });
    else if (fault === "active child") await people.insertOne({ _id: "bad", mergedInto: root, status: "active" });
    else await people.updateOne({ _id: root }, { $set: { status: fault === "merged" ? "merged" : "active", mergedInto: "elsewhere" } });
    await assert.rejects(linkedAccountsOf(deps, PL, VID.tenantId), /incomplete/i, fault);
  }
});

// Side-by-side: the one-time arrival note is kept in the SENDER's own tenant database under the sender's id.
const NOTE = { label: "Bachelor engineering programmes in Germany",
  path: "/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor" };
const NOTE_SENTENCE = { label: "Master data science programmes in Canada", path: "/search?q=masters%20in%20data%20science%20in%20Canada%20under%2010%20lakh&countries=Canada&degree_level=Master" };
test("arrival: erasure removes a real note of the sender and keeps another sender's", async () => {
  const { leaveArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  const OTHER = "pl-student-7002";
  assert.equal(await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now }), true);
  assert.equal(await leaveArrival(sdb, { studentId: OTHER, ...NOTE, now }), true);
  await seedThread(deps, PL, "th-p");
  await eraseSite(deps, PL, true);
  const left = fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all() as unknown as { studentId: string }[];
  assert.deepEqual(left.map((r) => r.studentId), [OTHER]);
});
test("arrival: a note is refused for a sender whose erasure is approved (fence in force)", async () => {
  const { leaveArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  await seedThread(deps, PL, "th-p");
  await eraseSite(deps, PL, false);
  await assert.rejects(leaveArrival(deps.dbForTenant(PL.tenantId), { studentId: PL.studentId, ...NOTE, now: new Date() }));
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 0);
});
test("arrival: a note whose sender is being erased is not handed out, by account or by code", async () => {
  const { leaveArrival, takeArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date(), code = "A".repeat(32);
  await seedThread(deps, PL, "th-p");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, code, now });
  await eraseSite(deps, PL, false); // approved, fence in force; the note is still stored
  assert.equal(await takeArrivalByCode(sdb, { code, now }), null);
  assert.equal(await takeArrival(sdb, { studentId: PL.studentId, now }), null);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 1, "erasure removes it, not the read");
});
test("arrival: the reader by code learns only whether the note is its own, through the caller's check", async () => {
  const { leaveArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z"), code = "A".repeat(32);
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, code, now });
  const seen: string[] = [];
  const taken = await takeArrivalByCode(sdb, { code, now, onSource: (id) => seen.push(id) });
  assert.deepEqual(seen, [PL.studentId]);
  assert.deepEqual(taken, { ...NOTE, armed: true }, "the answer itself names no account");
});
test("arrival: the stored note holds the sender's id, no other account and no armedAt", async () => {
  const { leaveArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const now = new Date("2026-12-01T00:00:00Z");
  await leaveArrival(deps.dbForTenant(PL.tenantId), { studentId: PL.studentId, ...NOTE, now });
  const [row] = fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all() as unknown as Record<string, unknown>[];
  assert.equal(row!.studentId, PL.studentId);
  assert.equal("fromTenantId" in row!, false);
  assert.equal("fromStudentId" in row!, false);
  assert.equal("armedAt" in row!, false);
  assert.equal((row!.expiresAt as Date).getTime(), now.getTime() + 10 * 60_000);
});
test("arrival: two parallel reads give the note once; a newer note replaces an older one", async () => {
  const { leaveArrival, takeArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  const both = await Promise.all([takeArrival(sdb, { studentId: PL.studentId, now }), takeArrival(sdb, { studentId: PL.studentId, now })]);
  assert.equal(both.filter(Boolean).length, 1);
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE_SENTENCE, now: new Date(now.getTime() + 1000) });
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 1);
  assert.deepEqual(await takeArrival(sdb, { studentId: PL.studentId, now }), NOTE_SENTENCE);
  assert.equal(await takeArrival(sdb, { studentId: PL.studentId, now }), null, "read once");
  for (const bad of [{ ...NOTE, path: "//evil.example/search?q=x&countries=y" }, { ...NOTE, label: "<b>x</b>" }, { ...NOTE, path: "/search?q=a#frag" }, { ...NOTE, path: "/search?q=a&q=b" }])
    assert.equal(await leaveArrival(sdb, { studentId: PL.studentId, ...bad, now }), false);
});
test("arrival: a note without a country and with the student's own words is accepted", async () => {
  const { leaveArrival, takeArrival } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  const noCountry = { label: "University search", path: "/search?q=University%20search" };
  assert.equal(await leaveArrival(sdb, { studentId: PL.studentId, ...noCountry, now }), true);
  assert.deepEqual(await takeArrival(sdb, { studentId: PL.studentId, now }), noCountry);
});
test("arrival: unarmed lasts 10 minutes, armed lasts 60", async () => {
  const { leaveArrival, armArrival, takeArrival, ARRIVAL_ARMED_TTL_MS, ARRIVAL_TTL_MS } = await import("../src/index.js");
  assert.equal(ARRIVAL_TTL_MS, 10 * 60_000);
  assert.equal(ARRIVAL_ARMED_TTL_MS, 60 * 60_000);
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  const at = (min: number) => new Date(now.getTime() + min * 60_000);
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  assert.equal(await takeArrival(sdb, { studentId: PL.studentId, now: at(11) }), null, "unarmed note is gone after 10 minutes");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  assert.equal(await armArrival(sdb, { studentId: PL.studentId, now: at(1) }), true);
  assert.deepEqual(await takeArrival(sdb, { studentId: PL.studentId, now: at(50) }), { ...NOTE, armed: true });
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  await armArrival(sdb, { studentId: PL.studentId, now: at(1) });
  assert.equal(await takeArrival(sdb, { studentId: PL.studentId, now: at(62) }), null, "armed note is gone after 60 minutes from arming");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  assert.equal((await takeArrival(sdb, { studentId: PL.studentId, now: at(5) }))?.armed, undefined, "an unarmed note carries no armed flag");
});
test("arrival: the one-time code of the switch card takes the note once, whoever carries it; the code itself is never stored", async () => {
  const { leaveArrival, armArrival, takeArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z"), code = "A".repeat(31) + "b", second = "Z".repeat(32);
  const at = (min: number) => new Date(now.getTime() + min * 60_000);
  const leave = (over: { talk?: true; code?: string } = {}) => leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, ...over, now });
  await leave();
  assert.equal(await takeArrivalByCode(sdb, { code, now }), null, "a note left without a code");
  await leave({ code });
  assert.ok(!JSON.stringify(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all()).includes(code), "only its hash is kept");
  for (const bad of ["", "short", second, code + "x", "$ne"]) assert.equal(await takeArrivalByCode(sdb, { code: bad, now }), null, bad);
  assert.equal(await takeArrivalByCode(deps.dbForTenant(VID.tenantId), { code, now }), null, "only the site it was left on holds it");
  const both = await Promise.all([takeArrivalByCode(sdb, { code, now: at(5) }), takeArrivalByCode(sdb, { code, now: at(5) })]);
  assert.deepEqual(both.filter(Boolean), [{ ...NOTE, armed: true }], "once, without a word about who left it");
  await leave({ code }); await leave({ code: second });
  assert.equal(await takeArrivalByCode(sdb, { code, now: at(1) }), null, "a second card replaces the first code");
  assert.deepEqual(await takeArrivalByCode(sdb, { code: second, now: at(1) }), { ...NOTE, armed: true });
  await leave({ code }); await leave();
  assert.equal(await takeArrivalByCode(sdb, { code, now }), null, "a newer note is not opened by an older code");
  await leave({ code: "x" });
  assert.equal(await takeArrivalByCode(sdb, { code: "x", now }), null, "a malformed code is no code");
  await leave({ code });
  assert.equal(await takeArrivalByCode(sdb, { code, now: at(11) }), null, "expired");
  await leave({ code }); await armArrival(sdb, { studentId: PL.studentId, now });
  assert.deepEqual(await takeArrivalByCode(sdb, { code, now: at(59) }), { ...NOTE, armed: true }, "the press that reaches the server keeps it for an hour");
  await leave({ talk: true, code });
  assert.deepEqual(await takeArrivalByCode(sdb, { code, now }), { ...NOTE, talk: true, armed: true }, "a topic the student pressed for says so; the page still only offers it");
  await leave({ talk: true }); await leave();
  assert.deepEqual(await takeArrival(sdb, { studentId: PL.studentId, now }), NOTE, "a later search is not taken for a topic");
});
test("arrival: arming twice is harmless; arming with no note, an expired note, or another student's note does nothing", async () => {
  const { leaveArrival, armArrival, takeArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  assert.equal(await armArrival(sdb, { studentId: PL.studentId, now }), false, "no note");
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 0, "arming creates nothing");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  assert.equal(await armArrival(sdb, { studentId: "pl-student-7002", now }), false, "another student");
  assert.equal(await armArrival(sdb, { studentId: PL.studentId, now: new Date(now.getTime() + 11 * 60_000) }), false, "expired");
  assert.equal(await armArrival(sdb, { studentId: PL.studentId, now }), true);
  const [first] = fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all() as unknown as { expiresAt: Date }[];
  const t1 = first!.expiresAt.getTime();
  assert.equal(await armArrival(sdb, { studentId: PL.studentId, now }), true);
  const [second] = fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all() as unknown as { expiresAt: Date }[];
  assert.equal(second!.expiresAt.getTime(), t1);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 1);
  assert.equal((await takeArrival(sdb, { studentId: PL.studentId, now }))?.armed, true);
});
test("arrival: a newer note after arming is unarmed again", async () => {
  const { leaveArrival, armArrival, takeArrival } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  await armArrival(sdb, { studentId: PL.studentId, now });
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE_SENTENCE, now });
  assert.deepEqual(await takeArrival(sdb, { studentId: PL.studentId, now }), NOTE_SENTENCE);
});
test("arrival: a note is read only through the tenant it was written in", async () => {
  const { leaveArrival, takeArrival } = await import("../src/index.js");
  const { deps } = setup();
  const now = new Date("2026-12-01T00:00:00Z");
  await leaveArrival(deps.dbForTenant(PL.tenantId), { studentId: PL.studentId, ...NOTE, now });
  assert.equal(await takeArrival(deps.dbForTenant(VID.tenantId), { studentId: PL.studentId, now }), null);
  assert.deepEqual(await takeArrival(deps.dbForTenant(PL.tenantId), { studentId: PL.studentId, now }), NOTE);
});

test("dropArrival removes only the asking account's own note, armed or not, and is harmless when there is none", async () => {
  const { leaveArrival, armArrival, dropArrival, takeArrival } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-01T00:00:00Z");
  const OTHER = "pl-student-7002";
  assert.equal(await dropArrival(sdb, { studentId: PL.studentId }), false, "nothing to drop");
  await leaveArrival(sdb, { studentId: PL.studentId, ...NOTE, now });
  await leaveArrival(sdb, { studentId: OTHER, ...NOTE, now });
  await armArrival(sdb, { studentId: PL.studentId, now });
  assert.equal(await dropArrival(sdb, { studentId: PL.studentId }), true);
  assert.equal(await takeArrival(sdb, { studentId: PL.studentId, now }), null, "gone");
  assert.notEqual(await takeArrival(sdb, { studentId: OTHER, now }), null, "another student's note stays");
});

// 30 Dec (S-27): the topic left with an ordinary reply, for the site's own switch button, and the topic kept for the student who brought it over.
const TALK = { label: "documents for a master's in computer science in Germany",
  path: "/search?q=Master%20computer%20science%20programmes%20in%20Germany&countries=Germany&degree_level=Master", talk: true as const };
test("arrival: a topic left without a card waits for the press; a linked account's ordinary read neither gets nor spends it", async () => {
  const { leaveArrival, armArrival, takeArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-30T00:00:00Z"), code = "A".repeat(32), mine = { studentId: PL.studentId, now };
  const rows = () => fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all();
  const quiet = () => leaveArrival(sdb, { ...mine, ...TALK, code, pressOnly: true });
  assert.equal(await quiet(), true);
  assert.equal(await takeArrival(sdb, mine), null, "nobody pressed anything");
  assert.equal(rows().length, 1, "and it is still there for the press");
  assert.deepEqual(await takeArrivalByCode(sdb, { code, now }), { ...TALK, armed: true }, "the code is only carried by a press");
  assert.equal(await takeArrivalByCode(sdb, { code, now }), null, "once");
  await quiet(); await armArrival(sdb, mine);
  assert.deepEqual(await takeArrival(sdb, mine), { ...TALK, armed: true }, "pressed: the linked account gets it without a code");
  await quiet();
  assert.equal(await takeArrivalByCode(sdb, { code, now: new Date(now.getTime() + 11 * 60_000) }), null, "expired");
  await quiet(); await leaveArrival(sdb, { ...mine, ...NOTE });
  assert.deepEqual(await takeArrival(sdb, mine), NOTE, "a card's own note is read as before");
});
test("arrival: an ordinary reply's topic never takes the place of a card's own live note; an expired one or an older topic it does", async () => {
  const { leaveArrival, armArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-30T00:00:00Z"), card = "C".repeat(32), one = "A".repeat(32), two = "B".repeat(32), mine = { studentId: PL.studentId, now };
  assert.equal(await leaveArrival(sdb, { ...mine, ...NOTE, code: card }), true);
  assert.equal(await leaveArrival(sdb, { ...mine, ...TALK, code: one, pressOnly: true }), false, "nothing is left, so no code goes out");
  assert.equal(await takeArrivalByCode(sdb, { code: one, now }), null);
  assert.deepEqual(await takeArrivalByCode(sdb, { code: card, now }), { ...NOTE, armed: true }, "the card the student sees still works");
  await leaveArrival(sdb, { ...mine, ...NOTE, code: card }); await armArrival(sdb, mine);
  assert.equal(await leaveArrival(sdb, { ...mine, ...TALK, code: one, pressOnly: true }), false, "a pressed card too");
  const later = new Date(now.getTime() + 61 * 60_000);
  assert.equal(await leaveArrival(sdb, { ...mine, now: later, ...TALK, code: one, pressOnly: true }), true, "the card's note has expired");
  assert.equal(await leaveArrival(sdb, { ...mine, now: later, ...TALK, code: two, pressOnly: true }), true);
  assert.equal(await takeArrivalByCode(sdb, { code: one, now: later }), null, "a newer topic ends the older code");
  assert.deepEqual(await takeArrivalByCode(sdb, { code: two, now: later }), { ...TALK, armed: true });
});
test("arrival: a card's note left while an ordinary reply is being saved is kept, and that reply sends no code", async () => {
  const { leaveArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-30T00:00:00Z"), card = "C".repeat(32), one = "A".repeat(32), mine = { studentId: PL.studentId, now };
  for (const before of ["none", "topic", "expired"] as const) {
    if (before === "topic") await leaveArrival(sdb, { ...mine, ...TALK, code: "D".repeat(32), pressOnly: true });
    if (before === "expired") await leaveArrival(sdb, { ...mine, now: new Date(now.getTime() - 61 * 60_000), ...NOTE });
    // The card's own save lands between this reply's look and its write.
    const racing = new Proxy(sdb, { get: (t, k) => k !== "collection" ? Reflect.get(t, k) : (name: string) => {
      const col = t.collection(name);
      return name !== COLLECTION_NAMES.vc_arrivals ? col : new Proxy(col, { get: (c, m) => m !== "updateOne" ? Reflect.get(c, m).bind(c) : async (...args: unknown[]) => {
        await leaveArrival(sdb, { ...mine, ...NOTE, code: card });
        return (c.updateOne as (...a: unknown[]) => unknown).apply(c, args);
      } });
    } });
    assert.equal(await leaveArrival(racing as never, { ...mine, ...TALK, code: one, pressOnly: true }), false, before);
    assert.equal(await takeArrivalByCode(sdb, { code: one, now }), null, before);
    assert.deepEqual(await takeArrivalByCode(sdb, { code: card, now }), { ...NOTE, armed: true }, before);
  }
});
test("arrival: a talk that ended drops only a topic left without a card, never a card's own note or another student's", async () => {
  const { leaveArrival, dropArrival, takeArrival, takeArrivalByCode } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-30T00:00:00Z"), code = "A".repeat(32), other = "B".repeat(32), mine = { studentId: PL.studentId, now };
  await leaveArrival(sdb, { ...mine, ...TALK, code, pressOnly: true });
  await leaveArrival(sdb, { studentId: "pl-student-7002", now, ...TALK, code: other, pressOnly: true });
  assert.equal(await dropArrival(sdb, { studentId: PL.studentId, pressOnly: true }), true);
  assert.equal(await takeArrivalByCode(sdb, { code, now }), null);
  assert.deepEqual(await takeArrivalByCode(sdb, { code: other, now }), { ...TALK, armed: true });
  await leaveArrival(sdb, { ...mine, ...NOTE });
  assert.equal(await dropArrival(sdb, { studentId: PL.studentId, pressOnly: true }), false);
  assert.deepEqual(await takeArrival(sdb, mine), NOTE);
});
test("arrival: the topic is kept 60 minutes for the student who brought it over, for nobody else, and never as a note", async () => {
  const { keepArrival, keptArrival, armArrival, takeArrival, ARRIVAL_ARMED_TTL_MS } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const vdb = deps.dbForTenant(VID.tenantId), now = new Date("2026-12-30T00:00:00Z"), mine = { studentId: VID.studentId, now };
  assert.equal(await keptArrival(vdb, mine), undefined, "nothing was brought over");
  assert.equal(await keepArrival(vdb, { ...mine, ...TALK }), true);
  assert.equal(await keptArrival(vdb, mine), TALK.label);
  assert.equal(await keptArrival(vdb, mine), TALK.label, "it can be asked about again");
  assert.equal(await keptArrival(vdb, { ...mine, studentId: "vy-student-other" }), undefined, "another student");
  assert.equal(await keptArrival(deps.dbForTenant(PL.tenantId), mine), undefined, "another site");
  assert.equal(await armArrival(vdb, mine), false);
  assert.equal(await takeArrival(vdb, mine), null);
  const [row] = fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all() as unknown as { studentId: string; expiresAt: Date }[];
  assert.equal(row!.studentId, VID.studentId, "the erasure filter finds it");
  assert.equal(row!.expiresAt.getTime(), now.getTime() + ARRIVAL_ARMED_TTL_MS, "a Date, so the expiry index removes it");
  assert.equal(await keptArrival(vdb, { ...mine, now: new Date(now.getTime() + 61 * 60_000) }), undefined, "too old");
  assert.equal(await keepArrival(vdb, { ...mine, ...TALK, label: "<b>x</b>" }), false);
  assert.equal(await keptArrival(vdb, mine), TALK.label, "a refused label changes nothing");
  await keepArrival(vdb, { ...mine, ...NOTE });
  assert.equal(await keptArrival(vdb, mine), NOTE.label, "the newest one counts");
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 1);
});
test("arrival: erasure of the receiver removes the kept topic, and none is kept while an erasure is under way", async () => {
  const { keepArrival } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const vdb = deps.dbForTenant(VID.tenantId);
  await seedThread(deps, VID, "th-v");
  await keepArrival(vdb, { studentId: VID.studentId, ...TALK, now: new Date() });
  await eraseSite(deps, VID, true);
  assert.equal(fakeDb.collection(COLLECTION_NAMES.vc_arrivals).all().length, 0);
  await assert.rejects(keepArrival(vdb, { studentId: VID.studentId, ...TALK, now: new Date() }));
});

// Row 23 (23 Dec): the student's application drafts. One document per student in the student's own tenant database.
const LINE = (key: string, value: string, from = "chat") => ({ key, value, from }) as never;
const saveInput = (over: Record<string, unknown> = {}) => ({ studentId: PL.studentId, revision: 0, lines: [LINE("course", "MSc Computer Science")], documents: [], now: new Date("2026-12-23T10:00:00Z"), ...over }) as never;
const draftRows = (fakeDb: ReturnType<typeof setup>["fakeDb"]) => fakeDb.collection(COLLECTION_NAMES.vc_application_drafts).all() as unknown as { _id: string; studentId: string; drafts: { draftId: string; versions: { version: number }[] }[] }[];

test("drafts: a saved draft is read back with its lines, where each came from and its number; each save is a new version", async () => {
  const { saveApplicationDraft, listApplicationDrafts, readApplicationDraft } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId);
  const first = await saveApplicationDraft(sdb, saveInput());
  assert.equal(first.kind, "saved");
  const d = first.draft!;
  assert.equal(d.revision, 1);
  assert.deepEqual(d.lines, [{ key: "course", value: "MSc Computer Science", from: "chat" }]);
  const second = await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 1, lines: [LINE("course", "MSc Computer Science"), LINE("intake", "September 2027", "typed")], documents: [{ name: "passport", status: "ready" }], now: new Date("2026-12-23T11:00:00Z") }));
  assert.equal(second.kind, "saved");
  assert.equal(second.draft!.revision, 2);
  assert.deepEqual(second.draft!.versions.map((v) => v.version), [1, 2]);
  assert.deepEqual(await readApplicationDraft(sdb, { studentId: PL.studentId, draftId: d.draftId }), second.draft);
  assert.deepEqual(await listApplicationDrafts(sdb, { studentId: PL.studentId }), [second.draft]);
  const same = await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 2, lines: second.draft!.lines, documents: second.draft!.documents }));
  assert.equal(same.kind, "unchanged", "pressing Save again on the same sheet makes no new version");
  assert.equal(same.draft!.revision, 2);
  assert.equal(draftRows(fakeDb).length, 1, "one document per student");
});

test("drafts: a save that started from an older one is refused and gets the newer draft; nothing is lost", async () => {
  const { saveApplicationDraft, readApplicationDraft } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId);
  const d = (await saveApplicationDraft(sdb, saveInput())).draft!;
  await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 1, lines: [LINE("country", "Canada")] }));
  const late = await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 1, lines: [LINE("country", "Germany")] }));
  assert.equal(late.kind, "changed");
  assert.equal(late.draft!.lines[0]!.value, "Canada");
  assert.equal((await readApplicationDraft(sdb, { studentId: PL.studentId, draftId: d.draftId }))!.revision, 2);
  const two = await Promise.all(["A", "B"].map((v) => saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 2, lines: [LINE("course", v)] }))));
  assert.deepEqual(two.map((r) => r.kind).sort(), ["changed", "saved"], "two saves at the same moment: one wins, the other is told");
});

test("drafts: at most 5 drafts and 10 versions each; the oldest version goes, a draft never does by itself", async () => {
  const { saveApplicationDraft, listApplicationDrafts } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId);
  let d = (await saveApplicationDraft(sdb, saveInput())).draft!;
  for (let i = 0; i < 11; i++) d = (await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: d.revision, lines: [LINE("course", "MSc Computer Science"), LINE("score", String(60 + i))] }))).draft!;
  assert.equal(d.revision, 12);
  assert.deepEqual(d.versions.map((v) => v.version), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const course of ["Physics", "Design", "Law", "Economics"]) assert.equal((await saveApplicationDraft(sdb, saveInput({ lines: [LINE("course", course)] }))).kind, "saved");
  assert.equal((await saveApplicationDraft(sdb, saveInput({ lines: [LINE("course", "History")] }))).kind, "full");
  assert.equal((await listApplicationDrafts(sdb, { studentId: PL.studentId })).length, 5);
});

test("drafts: one draft for one course and university; the same new sheet sent twice is stored once", async () => {
  const { saveApplicationDraft, listApplicationDrafts } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId);
  const d = (await saveApplicationDraft(sdb, saveInput())).draft!;
  const again = await saveApplicationDraft(sdb, saveInput());
  assert.deepEqual([again.kind, again.draft!.draftId], ["unchanged", d.draftId]);
  const other = await saveApplicationDraft(sdb, saveInput({ lines: [LINE("course", " msc computer science"), LINE("country", "Canada")] }));
  // Review of row 23: a NEW draft for a course that has one already is not "changed somewhere else"; the store says so in its own word and gives the draft that is there.
  assert.deepEqual([other.kind, other.draft!.draftId], ["same_target", d.draftId]);
  assert.equal((await listApplicationDrafts(sdb, { studentId: PL.studentId })).length, 1);
  const twice = await Promise.all([0, 1].map(() => saveApplicationDraft(sdb, saveInput({ studentId: "pl-student-7003" }))));
  assert.deepEqual(twice.map((r) => r.kind).sort(), ["saved", "unchanged"]);
});

test("drafts: a new sheet with no course and no university yet is a draft of its own, never taken for the other empty one", async () => {
  const { saveApplicationDraft, listApplicationDrafts } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId);
  const first = await saveApplicationDraft(sdb, saveInput({ lines: [LINE("country", "Canada")] }));
  const second = await saveApplicationDraft(sdb, saveInput({ lines: [LINE("country", "Germany")] }));
  assert.deepEqual([first.kind, second.kind], ["saved", "saved"]);
  assert.notEqual(second.draft!.draftId, first.draft!.draftId);
  assert.deepEqual((await listApplicationDrafts(sdb, { studentId: PL.studentId })).map((d) => d.lines[0]!.value).sort(), ["Canada", "Germany"]);
  const again = await saveApplicationDraft(sdb, saveInput({ lines: [LINE("country", "Germany")] }));
  assert.deepEqual([again.kind, again.draft!.draftId], ["unchanged", second.draft!.draftId], "the same new sheet sent twice is still stored once");
  const named = await saveApplicationDraft(sdb, saveInput({ lines: [LINE("university", "Example University"), LINE("country", "Canada")] }));
  assert.equal(named.kind, "saved");
  assert.equal((await saveApplicationDraft(sdb, saveInput({ lines: [LINE("university", "example university")] }))).kind, "same_target", "one name is enough");
});

test("drafts: an older version comes back as a new one; a wrong number, an old revision and a missing draft change nothing", async () => {
  const { saveApplicationDraft, restoreApplicationDraft } = await import("../src/index.js");
  const { deps } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), now = new Date("2026-12-23T12:00:00Z");
  const d = (await saveApplicationDraft(sdb, saveInput())).draft!;
  await saveApplicationDraft(sdb, saveInput({ draftId: d.draftId, revision: 1, lines: [LINE("course", "Law")] }));
  const base = { studentId: PL.studentId, draftId: d.draftId, now };
  const back = await restoreApplicationDraft(sdb, { ...base, revision: 2, version: 1 });
  assert.equal(back.kind, "saved");
  assert.equal(back.draft!.revision, 3);
  assert.equal(back.draft!.lines[0]!.value, "MSc Computer Science");
  assert.deepEqual(back.draft!.versions.map((v) => v.version), [1, 2, 3]);
  assert.equal((await restoreApplicationDraft(sdb, { ...base, revision: 2, version: 1 })).kind, "changed");
  assert.equal((await restoreApplicationDraft(sdb, { ...base, revision: 3, version: 9 })).kind, "gone");
  assert.equal((await restoreApplicationDraft(sdb, { ...base, draftId: "nope", revision: 1, version: 1 })).kind, "gone");
  assert.equal((await saveApplicationDraft(sdb, saveInput({ draftId: "nope", revision: 1 }))).kind, "gone");
});

test("drafts: another student and the other site see nothing and change nothing; a deleted draft is gone from the store", async () => {
  const { saveApplicationDraft, listApplicationDrafts, readApplicationDraft, restoreApplicationDraft, deleteApplicationDraft } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), OTHER = "pl-student-7002", now = new Date("2026-12-23T12:00:00Z");
  const d = (await saveApplicationDraft(sdb, saveInput())).draft!;
  for (const [db, studentId] of [[sdb, OTHER], [deps.dbForTenant(VID.tenantId), PL.studentId]] as const) {
    assert.deepEqual(await listApplicationDrafts(db, { studentId }), []);
    assert.equal(await readApplicationDraft(db, { studentId, draftId: d.draftId }), null);
    assert.equal((await saveApplicationDraft(db, saveInput({ studentId, draftId: d.draftId, revision: 1 }))).kind, "gone");
    assert.equal((await restoreApplicationDraft(db, { studentId, draftId: d.draftId, revision: 1, version: 1, now })).kind, "gone");
    assert.equal(await deleteApplicationDraft(db, { studentId, draftId: d.draftId }), false);
  }
  assert.equal((await readApplicationDraft(sdb, { studentId: PL.studentId, draftId: d.draftId }))!.revision, 1);
  assert.equal(await deleteApplicationDraft(sdb, { studentId: PL.studentId, draftId: d.draftId }), true);
  assert.equal(await deleteApplicationDraft(sdb, { studentId: PL.studentId, draftId: d.draftId }), false);
  assert.equal(draftRows(fakeDb).length, 0, "no empty document is left behind");
});

test("drafts: erasure removes the student's drafts and no other's, the export holds them, and a student being erased saves nothing", async () => {
  const { saveApplicationDraft, exportStudent } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  const sdb = deps.dbForTenant(PL.tenantId), OTHER = "pl-student-7002";
  await seedThread(deps, PL, "th-p");
  await saveApplicationDraft(sdb, saveInput());
  await saveApplicationDraft(sdb, saveInput({ studentId: OTHER, lines: [LINE("course", "Law")] }));
  const bundle = await exportStudent(sdb, PL.studentId);
  assert.deepEqual(bundle.applicationDrafts.map((d) => d.versions.map((v) => v.lines[0]!.value)), [["MSc Computer Science"]]);
  await eraseSite(deps, PL, false);
  await assert.rejects(saveApplicationDraft(sdb, saveInput({ lines: [LINE("course", "Physics")] })));
  const { requestId } = await requestErasure(sdb, { studentId: OTHER, requestedBy: "counsellor-7", reason: "student_request" });
  await confirmTwiceAndApprove(sdb, { requestId, confirmedBy: "admin-2" });
  await executeErasure(sdb, requestId);
  assert.deepEqual(draftRows(fakeDb).map((r) => r.studentId), [PL.studentId]);
});

test("drafts: a write that is not there when read back is an error, never a save", async () => {
  const { saveApplicationDraft } = await import("../src/index.js");
  const { deps, fakeDb } = setup();
  (fakeDb.collection(COLLECTION_NAMES.vc_application_drafts) as unknown as { insertOne: unknown }).insertOne = async () => ({ insertedId: "x" });
  await assert.rejects(saveApplicationDraft(deps.dbForTenant(PL.tenantId), saveInput()), /ApplicationDraftNotSaved/);
});
