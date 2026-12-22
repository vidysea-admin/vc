/**
 * unified-history (unit E) over the real chat routes: one student, one chat across Vidysea and PathLynks.
 * The pairing connector and the PathLynks port are fakes (never a database, B8); every id and fact is invented (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES } from "@vc/db";
import { MockProvider } from "@vc/providers";
import { OUTCOME_TURN_TEXT } from "@vc/schemas";
import type { StudentGraphDeps } from "@vc/engine";
import { nameInSearch, searchPathWithoutName } from "../src/chat.js";
import { DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { GERMANY_QUESTION, adult, call, chatWorld, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const VID = "11111111-aaaa-bbbb-cccc-000000000001";
const PL = "pl-student-7001";
const OTHER_VID = "22222222-aaaa-bbbb-cccc-000000000002";
const VT = "vidysea-dev";
const PT = "pathlynks-preprod";
const enabledPolicy = async () => ({ ...DEFAULT_MEMORY_POLICY });

function fakePairing(map: { toPl?: Record<string, string | number>; toVid?: Record<string, string> } = { toPl: { [VID]: PL }, toVid: { [PL]: VID } }, mode: "ok" | "throws" | "notok" = "ok") {
  const calls: string[] = [];
  return {
    calls,
    pairing: {
      getPathlynksPairing: async (id: string) => {
        calls.push(`toPl:${id}`);
        if (mode === "throws") throw new Error("connect ECONNREFUSED host=db.internal password=hunter2");
        if (mode === "notok") return { ok: false };
        const v = map.toPl?.[id];
        return { ok: true, rows: v === undefined ? [] : [{ pathlynksStudentId: v }] };
      },
      getVidyseaPairing: async (id: string) => {
        calls.push(`toVid:${id}`);
        if (mode === "throws") throw new Error("connect ECONNREFUSED");
        if (mode === "notok") return { ok: false };
        const v = map.toVid?.[id];
        return { ok: true, rows: v === undefined ? [] : [{ vidyseaUserId: v }] };
      },
    },
  };
}

function world(pairing: ReturnType<typeof fakePairing>, extra: Record<string, unknown> = {}) {
  return chatWorld({ deps: { persons: { vidyseaTenantId: VT, pathlynksTenantId: PT, pairing: pairing.pairing }, ...extra } as never });
}
const tokenFor = (studentId: string, tenant: string) => studentToken(adult(studentId, tenant));
const listIds = async (w: ReturnType<typeof world>, token: string, studentId: string, query = "") =>
  call(w, "GET", `${threadsPath(studentId)}${query}`, { token });
const all = (w: ReturnType<typeof world>, name: string) => w.fakeDb.collection(name).all() as unknown as Record<string, unknown>[];

test("E link found: one person for both subjects, and each site's history shows both sites' threads", async () => {
  const p = fakePairing();
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    const tv = await newThread(w, vt, VID);
    w.clock.ms += 1000;
    const tp = await newThread(w, pt, PL);
    const fromVid = await listIds(w, vt, VID);
    assert.equal(fromVid.status, 200);
    assert.deepEqual(fromVid.json.threads.map((t: { threadId: string }) => t.threadId), [tp, tv]);
    const fromPl = await listIds(w, pt, PL);
    assert.deepEqual(fromPl.json.threads.map((t: { threadId: string }) => t.threadId), [tp, tv]);
    assert.equal(all(w, COLLECTION_NAMES.vc_persons).length, 1);
    const links = all(w, COLLECTION_NAMES.vc_person_links);
    assert.equal(links.length, 2);
    assert.equal(new Set(links.map((l) => l.vcPersonId)).size, 1);
    // the other site's thread opens, with its own turns, from either site
    const opened = await call(w, "GET", `${threadsPath(VID)}/${tp}`, { token: vt });
    assert.equal(opened.status, 200);
    assert.equal(opened.json.threadId, tp);
    assert.equal(opened.json.readOnlySite, "PathLynks");
    const reverse = await call(w, "GET", `${threadsPath(PL)}/${tv}`, { token: pt });
    assert.equal(reverse.json.readOnlySite, "Vidysea");
    const local = await call(w, "GET", `${threadsPath(VID)}/${tv}`, { token: vt });
    assert.equal(local.json.readOnlySite, undefined);
  } finally {
    w.cleanup();
  }
});

test("E no link: separate persons, nothing merged, only the own site's threads", async () => {
  const p = fakePairing({ toPl: {}, toVid: {} });
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    const tv = await newThread(w, vt, VID);
    const tp = await newThread(w, pt, PL);
    assert.deepEqual((await listIds(w, vt, VID)).json.threads.map((t: { threadId: string }) => t.threadId), [tv]);
    assert.deepEqual((await listIds(w, pt, PL)).json.threads.map((t: { threadId: string }) => t.threadId), [tp]);
    assert.equal(all(w, COLLECTION_NAMES.vc_persons).length, 2);
    assert.ok(all(w, COLLECTION_NAMES.chat_threads).every((t) => t.vcPersonId === undefined));
    assert.equal((await call(w, "GET", `${threadsPath(VID)}/${tp}`, { token: vt })).status, 404, "the other site's thread is not reachable without a link");
  } finally {
    w.cleanup();
  }
});

test("E the merge is idempotent: repeated reads change nothing after the first", async () => {
  const p = fakePairing();
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    await newThread(w, vt, VID);
    await newThread(w, pt, PL);
    await listIds(w, vt, VID);
    const snapshot = () => JSON.stringify([all(w, COLLECTION_NAMES.vc_persons), all(w, COLLECTION_NAMES.vc_person_links), all(w, COLLECTION_NAMES.chat_threads)]);
    const first = snapshot();
    assert.ok(all(w, COLLECTION_NAMES.vc_persons)[0]!.historyMergedAt, "marked merged once");
    w.clock.ms += 600_000;
    await listIds(w, vt, VID);
    await listIds(w, pt, PL);
    assert.equal(snapshot(), first);
    assert.equal(all(w, COLLECTION_NAMES.vc_persons).length, 1);
  } finally {
    w.cleanup();
  }
});

test("E another student's rows are never read: the pairing query carries the caller's own id and their threads stay hidden", async () => {
  const p = fakePairing({ toPl: { [VID]: PL }, toVid: { [PL]: VID } });
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const other = await tokenFor(OTHER_VID, VT);
    const theirs = await newThread(w, other, OTHER_VID);
    await newThread(w, vt, VID);
    const res = await listIds(w, vt, VID);
    assert.ok(!res.json.threads.some((t: { threadId: string }) => t.threadId === theirs));
    assert.equal((await call(w, "GET", `${threadsPath(VID)}/${theirs}`, { token: vt })).status, 404);
    assert.ok(p.calls.length > 0 && p.calls.every((c) => c === `toPl:${VID}`), JSON.stringify(p.calls));
    // a path for someone else's id is refused before any pairing read
    const before = p.calls.length;
    assert.equal((await listIds(w, vt, OTHER_VID)).status, 404);
    assert.equal(p.calls.length, before);
  } finally {
    w.cleanup();
  }
});

test("E a guest-like id never resolves to a person and no pairing read is made", async () => {
  const p = fakePairing({ toPl: { "guest-abc": PL }, toVid: {} });
  const w = world(p);
  try {
    const gt = await tokenFor("guest-abc", VT);
    await newThread(w, gt, "guest-abc");
    assert.equal((await listIds(w, gt, "guest-abc")).status, 200);
    assert.deepEqual(p.calls, []);
    assert.equal(all(w, COLLECTION_NAMES.vc_persons).length, 0);
    assert.equal(all(w, COLLECTION_NAMES.vc_person_links).length, 0);
  } finally {
    w.cleanup();
  }
});

test("E a connector error leaves the turn working unlinked", async () => {
  for (const mode of ["throws", "notok"] as const) {
    const p = fakePairing(undefined, mode);
    const w = world(p);
    try {
      const vt = await tokenFor(VID, VT);
      const tv = await newThread(w, vt, VID);
      const turn = await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "e-1" } });
      assert.equal(turn.status, 200, mode);
      await settle();
      const list = await listIds(w, vt, VID);
      assert.equal(list.status, 200);
      assert.deepEqual(list.json.threads.map((t: { threadId: string }) => t.threadId), [tv]);
      assert.equal(all(w, COLLECTION_NAMES.vc_person_links).length, 1, "only the own account is linked to a person");
      assert.ok(!JSON.stringify(w.logs).includes("hunter2"), "no connector text reaches the log");
    } finally {
      w.cleanup();
    }
  }
});

test("E pagination across both sites returns every thread once, newest first", async () => {
  const p = fakePairing();
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    const made: string[] = [];
    for (const [t, id] of [[vt, VID], [pt, PL], [vt, VID], [pt, PL], [vt, VID]] as const) {
      made.unshift(await newThread(w, t, id));
      w.clock.ms += 1000;
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 6; page++) {
      const res = await listIds(w, vt, VID, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      assert.equal(res.status, 200);
      seen.push(...res.json.threads.map((t: { threadId: string }) => t.threadId));
      cursor = res.json.nextCursor;
      if (!cursor) break;
    }
    assert.deepEqual(seen, made);
    assert.equal((await listIds(w, vt, VID, "?cursor=not-a-cursor")).status, 400);
  } finally {
    w.cleanup();
  }
});

test("E linked: the other site's status joins the turn's fixed facts, read with the linked id only", async () => {
  const p = fakePairing();
  const reads: string[] = [];
  const pathlynks = {
    getStudentProfile: async () => ({ status: "unavailable" }),
    getCompareList: async () => ({ status: "unavailable" }),
    getSavedCareers: async (id: string) => { reads.push(`careers:${id}`); return { status: "ok", data: [{ career_name: "Marine Biologist" }] }; },
    getAssessmentStatus: async (id: string) => { reads.push(`assessment:${id}`); return { status: "ok", data: { status: "completed", completed: 3, inProgress: 0 } }; },
  } as unknown as NonNullable<StudentGraphDeps["pathlynks"]>;
  const w = world(p, {
    memoryPolicyForTenant: enabledPolicy,
    profile: { facts: async () => [] },
    platformForTenant: (t: string) => (t === PT ? { pathlynks } : undefined),
  });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(w, vt, VID);
    const turn = await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "f-1" } });
    assert.equal(turn.status, 200);
    const sent = w.provider.calls.filter((c) => c.skillName === "kb-answer").at(-1)!.input as { memory: { facts: { key: string; value: string; source: string }[] } };
    const keys = sent.memory.facts.map((f) => f.key);
    assert.ok(keys.includes("PathLynks assessment status") && keys.includes("PathLynks saved careers"), JSON.stringify(keys));
    assert.ok(sent.memory.facts.every((f) => f.source === "pathlynks"));
    assert.deepEqual(reads.sort(), [`assessment:${PL}`, `careers:${PL}`]);
  } finally {
    w.cleanup();
  }
});

test("E unlinked: no other-site read is made", async () => {
  const p = fakePairing({ toPl: {}, toVid: {} });
  let touched = 0;
  const pathlynks = new Proxy({}, { get: () => { touched += 1; return async () => ({ status: "unavailable" }); } }) as unknown as NonNullable<StudentGraphDeps["pathlynks"]>;
  const w = world(p, { memoryPolicyForTenant: enabledPolicy, profile: { facts: async () => [] }, platformForTenant: (t: string) => (t === PT ? { pathlynks } : undefined) });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(w, vt, VID);
    assert.equal((await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "u-1" } })).status, 200);
    assert.equal(touched, 0);
  } finally {
    w.cleanup();
  }
});

const plPort = (reads: string[], hang = false) =>
  ({
    getStudentProfile: async () => ({ status: "unavailable" }),
    getCompareList: async () => ({ status: "unavailable" }),
    getSavedCareers: async (id: string) => { reads.push(`careers:${id}`); return hang ? new Promise(() => undefined) : { status: "ok", data: [{ career_name: "Marine Biologist" }] }; },
    getAssessmentStatus: async (id: string) => { reads.push(`assessment:${id}`); return hang ? new Promise(() => undefined) : { status: "ok", data: { status: "completed", completed: 3, inProgress: 0 } }; },
  }) as unknown as NonNullable<StudentGraphDeps["pathlynks"]>;
const factKeys = (w: ReturnType<typeof world>) => {
  const sent = w.provider.calls.filter((c) => c.skillName === "kb-answer").at(-1)!.input as { memory: { facts: { key: string }[] } };
  return sent.memory.facts.map((f) => f.key);
};

test("E the other tenant's memory policy gates the other site's facts, and the smaller maxFacts caps them", async () => {
  const off = world(fakePairing(), { memoryPolicyForTenant: async (t: string) => (t === PT ? { ...DEFAULT_MEMORY_POLICY, longTermEnabled: false } : { ...DEFAULT_MEMORY_POLICY }), profile: { facts: async () => [] }, platformForTenant: (t: string) => (t === PT ? { pathlynks: plPort([]) } : undefined) });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(off, vt, VID);
    assert.equal((await call(off, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "g-1" } })).status, 200);
    assert.ok(!factKeys(off).some((k) => /PathLynks/.test(k)), "the other tenant does not allow long-term facts");
  } finally {
    off.cleanup();
  }
  const reads: string[] = [];
  const cap = world(fakePairing(), { memoryPolicyForTenant: async (t: string) => ({ ...DEFAULT_MEMORY_POLICY, maxFacts: t === PT ? 1 : 12 }), profile: { facts: async () => [] }, platformForTenant: (t: string) => (t === PT ? { pathlynks: plPort(reads) } : undefined) });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(cap, vt, VID);
    assert.equal((await call(cap, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "g-2" } })).status, 200);
    assert.equal(factKeys(cap).filter((k) => /PathLynks/.test(k)).length, 1, "the smaller maxFacts wins");
  } finally {
    cap.cleanup();
  }
});

test("E other-site facts are cached per linked pair (60 s), and a hanging read adds at most the overall deadline to a turn", async () => {
  const reads: string[] = [];
  const w = world(fakePairing(), { memoryPolicyForTenant: enabledPolicy, profile: { facts: async () => [] }, platformForTenant: (t: string) => (t === PT ? { pathlynks: plPort(reads) } : undefined) });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(w, vt, VID);
    assert.equal((await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "h-1" } })).status, 200);
    const first = reads.length;
    assert.ok(first > 0);
    w.clock.ms += 20_000;
    assert.equal((await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "h-2" } })).status, 200);
    assert.equal(reads.length, first, "inside 60 s: no new read");
    w.clock.ms += 70_000;
    assert.equal((await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "h-3" } })).status, 200);
    assert.ok(reads.length > first, "after 60 s: read again");
  } finally {
    w.cleanup();
  }
  const hung: string[] = [];
  const slow = world(fakePairing(), { memoryPolicyForTenant: enabledPolicy, profile: { facts: async () => [] }, platformForTenant: (t: string) => (t === PT ? { pathlynks: plPort(hung, true) } : undefined) });
  try {
    const vt = await tokenFor(VID, VT);
    const tv = await newThread(slow, vt, VID);
    const t0 = Date.now();
    assert.equal((await call(slow, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "h-4" } })).status, 200);
    assert.ok(Date.now() - t0 < 4500, `turn took ${Date.now() - t0} ms`);
    const again = hung.length;
    slow.clock.ms += 5_000;
    const t1 = Date.now();
    assert.equal((await call(slow, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "h-5" } })).status, 200);
    assert.equal(hung.length, again, "a failure is remembered for 30 s: no second hanging read");
    assert.ok(Date.now() - t1 < 2000);
  } finally {
    slow.cleanup();
  }
});

test("E a turn posted to the other site's thread is refused with thread_on_other_site and writes nothing", async () => {
  const w = world(fakePairing());
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    const tp = await newThread(w, pt, PL);
    const before = all(w, COLLECTION_NAMES.chat_turns).length;
    const res = await call(w, "POST", turnsPath(VID, tp), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "o-1" } });
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "thread_on_other_site");
    assert.equal(all(w, COLLECTION_NAMES.chat_turns).length, before);
    const missing = await call(w, "POST", turnsPath(VID, "no-such-thread-0001"), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "o-2" } });
    assert.equal(missing.status, 404);
  } finally {
    w.cleanup();
  }
});

test("E a cursor survives link flaps in both directions (no 400)", async () => {
  const map = { toPl: { [VID]: PL } as Record<string, string>, toVid: { [PL]: VID } as Record<string, string> };
  const w = world(fakePairing(map));
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    for (const [t, id] of [[vt, VID], [pt, PL], [vt, VID], [pt, PL], [vt, VID]] as const) {
      await newThread(w, t, id);
      w.clock.ms += 1000;
    }
    // linked page -> combined cursor
    const linked = await listIds(w, vt, VID, "?limit=2");
    assert.equal(linked.status, 200);
    const combined = linked.json.nextCursor as string;
    assert.ok(combined);
    // the pairing disappears (cache expires): the combined cursor still works and shows only this site's threads
    const saved = { toPl: map.toPl, toVid: map.toVid };
    map.toPl = {}; map.toVid = {};
    w.clock.ms += 400_000;
    const unlinked = await listIds(w, vt, VID, `?limit=2&cursor=${encodeURIComponent(combined)}`);
    assert.equal(unlinked.status, 200);
    const own = new Set(all(w, COLLECTION_NAMES.chat_threads).filter((t) => t.studentId === VID).map((t) => t.threadId as string));
    assert.ok(unlinked.json.threads.every((t: { threadId: string }) => own.has(t.threadId)));
    // unlinked page -> native cursor, then the link returns: the native cursor is accepted for this site
    const native = await listIds(w, vt, VID, "?limit=1");
    const nativeCursor = native.json.nextCursor as string;
    assert.ok(nativeCursor);
    map.toPl = saved.toPl; map.toVid = saved.toVid;
    w.clock.ms += 400_000;
    const relinked = await listIds(w, vt, VID, `?limit=2&cursor=${encodeURIComponent(nativeCursor)}`);
    assert.equal(relinked.status, 200);
    assert.ok(relinked.json.threads.length > 0);
    assert.equal((await listIds(w, vt, VID, "?cursor=not-a-cursor")).status, 400);
  } finally {
    w.cleanup();
  }
});

test("E a minor without consent cannot look up or create links by opening history", async () => {
  const p = fakePairing();
  const w = world(p);
  try {
    const token = await studentToken(minor(VID, VT));
    const other = await newThread(w, await tokenFor(PL, PT), PL);
    assert.equal((await listIds(w, token, VID)).status, 403);
    assert.equal((await call(w, "GET", `${threadsPath(VID)}/${other}`, { token })).status, 404);
    assert.equal(p.calls.length, 0);
    assert.equal(all(w, COLLECTION_NAMES.vc_person_links).length, 0);
  } finally { w.cleanup(); }
});

test("E revocation during a list removes linked metadata and the linked cursor", async () => {
  const p = fakePairing();
  const read = p.pairing.getPathlynksPairing;
  let reads = 0;
  p.pairing.getPathlynksPairing = async id => ++reads === 1 ? read(id) : { ok:true, rows:[] };
  const w = world(p);
  try {
    const token = await tokenFor(VID, VT);
    const own = await newThread(w, token, VID);
    await newThread(w, await tokenFor(PL, PT), PL);
    const result = await listIds(w, token, VID, "?limit=1");
    assert.deepEqual(result.json.threads.map((t:{threadId:string})=>t.threadId), [own]);
    assert.equal(result.json.nextCursor, undefined);
    assert.equal(reads, 2);
  } finally { w.cleanup(); }
});

test("E a pairing revoked during an open never returns the partner thread", async () => {
  const p = fakePairing();
  const read = p.pairing.getPathlynksPairing;
  let revoked = false;
  p.pairing.getPathlynksPairing = async id => {
    if (revoked) return { ok:true, rows:[] };
    revoked = true;
    return read(id);
  };
  const w = world(p);
  try {
    const token = await tokenFor(VID, VT);
    const other = await newThread(w, await tokenFor(PL, PT), PL);
    const response = await call(w, "GET", `${threadsPath(VID)}/${other}`, { token });
    assert.equal(response.status, 404);
    assert.equal(response.json.readOnlySite, undefined);
  } finally { w.cleanup(); }
});

test("E concurrent turns of one student share one pairing read", async () => {
  const p = fakePairing();
  // Make the connector stay in flight while all three tokens are verified.
  // Sequential requests must always revalidate a successful link.
  const read = p.pairing.getPathlynksPairing;
  p.pairing.getPathlynksPairing = async id => {
    await new Promise(resolve => setTimeout(resolve, 150));
    return read(id);
  };
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    await Promise.all([listIds(w, vt, VID), listIds(w, vt, VID), listIds(w, vt, VID)]);
    assert.equal(p.calls.length, 2); // one shared resolution and one shared recheck
  } finally {
    w.cleanup();
  }
});

// Side-by-side hand-over: a university-search card on PathLynks leaves one short note in the SENDER's own tenant database under the sender's id.
// Vidysea's thread list hands it back once to the account linked right now (10 minutes unarmed, 60 minutes after the student pressed the switch and the
// arm route armed it; single use). Unarmed, nothing opens by itself: the widget offers a button.
const SEARCH = "i want btech from germany";
const ARRIVAL = { label: "Bachelor engineering programmes in Germany",
  path: "/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor" };
async function askOnPl(w: ReturnType<typeof world>, text = SEARCH) {
  const pt = await tokenFor(PL, PT);
  const thread = await newThread(w, pt, PL);
  const res = await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text } });
  assert.equal(res.status, 200, res.body);
  await settle();
  return res;
}
const armPath = (studentId: string) => `/v1/students/${studentId}/chat/arrival/arm`;
const notes = (w: ReturnType<typeof world>) => all(w, COLLECTION_NAMES.vc_arrivals);

test("G6 2B: a linked student's search card on PathLynks reaches Vidysea's thread list once", async () => {
  const w = world(fakePairing());
  try {
    const res = await askOnPl(w);
    assert.equal(res.json.ui?.[1].updateComponents.components[3].action.event.context.destination, "vy_search", res.body);
    assert.equal(res.json.arrival, undefined, "the PathLynks reply itself never carries the note");
    assert.equal(notes(w).length, 1);
    assert.equal(notes(w)[0]!.studentId, PL, "the note sits under the sender's id");
    assert.equal(notes(w)[0]!.tenantId, PT, "and in the sender's own tenant");
    const vt = await tokenFor(VID, VT);
    const first = await listIds(w, vt, VID);
    assert.equal(first.status, 200, first.body);
    assert.deepEqual(first.json.arrival, ARRIVAL);
    const again = await listIds(w, vt, VID);
    assert.equal(again.json.arrival, undefined, "single use");
    assert.equal(notes(w).length, 0);
  } finally { w.cleanup(); }
});

test("G6 2B: no note for another card or for a non-search ask", async () => {
  for (const text of ["switch to vidysea", "What is my next activity?", "my brother wants btech in germany"]) {
    const w = world(fakePairing());
    try {
      await askOnPl(w, text);
      assert.equal(notes(w).length, 0, text);
      const vt = await tokenFor(VID, VT);
      assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, text);
    } finally { w.cleanup(); }
  }
});

test("G6 2B: a note left before the accounts were linked is read once by the account linked at that moment", async () => {
  const map = { toPl: {} as Record<string, string>, toVid: {} as Record<string, string> };
  const w = world(fakePairing(map));
  try {
    const res = await askOnPl(w);
    assert.equal(res.status, 200);
    const vt = await tokenFor(VID, VT);
    assert.equal(notes(w).length, 1, "the note is left although the accounts are not linked yet");
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, "not linked yet: nothing is read, nothing is spent");
    assert.equal(notes(w).length, 1);
    map.toPl[VID] = PL; map.toVid[PL] = VID;
    assert.deepEqual((await listIds(w, vt, VID)).json.arrival, ARRIVAL);
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined);
  } finally { w.cleanup(); }
});

test("G6 2B: the note lasts 10 minutes unarmed; PathLynks never reads or spends it; another student never sees it", async () => {
  const w = world(fakePairing());
  try {
    await askOnPl(w);
    const pt = await tokenFor(PL, PT);
    assert.equal((await listIds(w, pt, PL)).json.arrival, undefined, "PathLynks list never returns it");
    const other = await tokenFor(OTHER_VID, VT);
    await newThread(w, other, OTHER_VID);
    assert.equal((await listIds(w, other, OTHER_VID)).json.arrival, undefined, "another Vidysea student never gets it");
    const stored = notes(w);
    assert.equal(stored.length, 1);
    assert.deepEqual(Object.keys(stored[0]!).filter((k) => k !== "_id" && k !== "tenantId").sort(),
      ["createdAt", "expiresAt", "label", "path", "studentId"], "closed field list: no other account named");
    assert.doesNotMatch(JSON.stringify(stored), /Riya|9876|btech/i, "no student text is stored");
    w.clock.ms += 10 * 60_000 + 1;
    const vt = await tokenFor(VID, VT);
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, "expired");
  } finally { w.cleanup(); }
});

test("G6 2B: a refused read (minor without consent on Vidysea) neither returns nor spends the note", async () => {
  const w = world(fakePairing());
  try {
    await askOnPl(w);
    const vt = await studentToken(minor(VID, VT));
    const res = await listIds(w, vt, VID);
    assert.equal(res.json?.arrival, undefined);
    assert.equal(notes(w).length, 1, "a refused read does not spend the note");
  } finally { w.cleanup(); }
});

test("G6 2B: a minor without consent on PathLynks leaves no note", async () => {
  const w = world(fakePairing());
  try {
    const pt = await studentToken(minor(PL, PT));
    const thread = await newThread(w, pt, PL).catch(() => undefined);
    if (thread) await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text: SEARCH } });
    await settle();
    assert.equal(notes(w).length, 0);
  } finally { w.cleanup(); }
});

test("G6 2B: a crisis message that also asks a search leaves no note", async () => {
  const w = world(fakePairing());
  try {
    const pt = await tokenFor(PL, PT);
    const thread = await newThread(w, pt, PL);
    await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text: "I want to kill myself. i want btech from germany" } });
    await settle();
    assert.equal(notes(w).length, 0);
  } finally { w.cleanup(); }
});

test("G6 2B: a hosted PathLynks session (partner key of a proxy tenant) leaves a note under its own student id", async () => {
  const PRE = "preprod.33333333-aaaa-4bbb-8ccc-000000000003"; // the only proxy subject that gets the switch card
  const p = fakePairing({ toPl: { [VID]: PRE }, toVid: { [PRE]: VID } });
  const w = chatWorld({ deps: { persons: { vidyseaTenantId: VT, pathlynksTenantId: PT, pairing: p.pairing, proxyTenants: [PT] },
    partners: { authenticate: async () => ({ partnerId: PT, name: "Synthetic", allowedOrigins: [] }) } } as never });
  try {
    const pt = await tokenFor(PRE, PT);
    const thread = await newThread(w, pt, PRE);
    const res = await call(w, "POST", turnsPath(PRE, thread), { token: "vck_synthetic", headers: { "x-vc-student-id": PRE, "x-vc-student-age": "19" }, body: { text: SEARCH } });
    await settle();
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.ui?.[1].updateComponents.components[3].action.event.context.destination, "vy_search", "the card itself is still sent: " + res.body.slice(0, 400));
    assert.equal(all(w, COLLECTION_NAMES.vc_arrivals).length, 1);
    assert.equal(all(w, COLLECTION_NAMES.vc_arrivals)[0]!.studentId, PRE, "under the proxy session's own student id, in its own tenant");
    assert.equal(all(w, COLLECTION_NAMES.vc_arrivals)[0]!.tenantId, PT);
  } finally { w.cleanup(); }
});

test("G6 2B: a partner-key session of a tenant NOT in proxyTenants leaves no note", async () => {
  const PRE = "preprod.33333333-aaaa-4bbb-8ccc-000000000003"; // the only proxy subject that gets the switch card
  const p = fakePairing({ toPl: { [VID]: PRE }, toVid: { [PRE]: VID } });
  const w = chatWorld({ deps: { persons: { vidyseaTenantId: VT, pathlynksTenantId: PT, pairing: p.pairing, proxyTenants: [] },
    partners: { authenticate: async () => ({ partnerId: PT, name: "Synthetic", allowedOrigins: [] }) } } as never });
  try {
    const pt = await tokenFor(PRE, PT);
    const thread = await newThread(w, pt, PRE);
    const res = await call(w, "POST", turnsPath(PRE, thread), { token: "vck_synthetic", headers: { "x-vc-student-id": PRE, "x-vc-student-age": "19" }, body: { text: SEARCH } });
    await settle();
    assert.equal(res.status, 200, res.body);
    assert.equal(res.json.ui?.[1].updateComponents.components[3].action.event.context.destination, "vy_search", "the card itself is still sent: " + res.body.slice(0, 400));
    assert.equal(all(w, COLLECTION_NAMES.vc_arrivals).length, 0);
  } finally { w.cleanup(); }
});

test("G6 2B: a link removed or moved to another PathLynks account after the note was left gives nothing", async () => {
  for (const change of ["removed", "moved"] as const) {
    const map = { toPl: { [VID]: PL } as Record<string, string>, toVid: { [PL]: VID } as Record<string, string> };
    const w = world(fakePairing(map));
    try {
      await askOnPl(w);
      assert.equal(notes(w).length, 1);
      if (change === "removed") { delete map.toPl[VID]; delete map.toVid[PL]; }
      else { map.toPl[VID] = "pl-student-7002"; delete map.toVid[PL]; map.toVid["pl-student-7002"] = VID; }
      const vt = await tokenFor(VID, VT);
      const res = await listIds(w, vt, VID);
      assert.equal(res.status, 200, res.body);
      assert.equal(res.json.arrival, undefined, change);
    } finally { w.cleanup(); }
  }
});

test("G6 2B: a later page of the list never spends the note; the first page does", async () => {
  const w = world(fakePairing());
  try {
    const vt = await tokenFor(VID, VT);
    await newThread(w, vt, VID); w.clock.ms += 1000; await newThread(w, vt, VID); w.clock.ms += 1000;
    const page1 = await listIds(w, vt, VID, "?limit=1");
    assert.ok(page1.json.nextCursor, page1.body);
    await askOnPl(w);
    const page2 = await listIds(w, vt, VID, `?limit=1&cursor=${encodeURIComponent(page1.json.nextCursor)}`);
    assert.equal(page2.status, 200, page2.body);
    assert.equal(page2.json.arrival, undefined);
    assert.equal(notes(w).length, 1, "not spent by a later page");
    assert.deepEqual((await listIds(w, vt, VID)).json.arrival, ARRIVAL);
  } finally { w.cleanup(); }
});

test("arm route: pressing the switch arms the note; the thread list returns armed:true and the note lasts 60 minutes", async () => {
  const w = world(fakePairing());
  try {
    await askOnPl(w);
    const pt = await tokenFor(PL, PT);
    const armed = await call(w, "POST", armPath(PL), { token: pt, body: {} });
    assert.equal(armed.status, 200, armed.body);
    assert.deepEqual(armed.json, { armed: true });
    const again = await call(w, "POST", armPath(PL), { token: pt });
    assert.deepEqual(again.json, { armed: true }, "repeating it is harmless, and an empty body is accepted");
    assert.ok(notes(w)[0]!.armedAt);
    w.clock.ms += 30 * 60_000;
    const vt = await tokenFor(VID, VT);
    assert.deepEqual((await listIds(w, vt, VID)).json.arrival, { ...ARRIVAL, armed: true });
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, "single use");
  } finally { w.cleanup(); }
});

test("arm route: an armed note is gone after 60 minutes", async () => {
  const w = world(fakePairing());
  try {
    await askOnPl(w);
    const pt = await tokenFor(PL, PT);
    await call(w, "POST", armPath(PL), { token: pt, body: {} });
    w.clock.ms += 61 * 60_000;
    const vt = await tokenFor(VID, VT);
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined);
  } finally { w.cleanup(); }
});

test("arm route: no note, another student, a Vidysea student and a no-token call arm nothing", async () => {
  const w = world(fakePairing());
  try {
    const pt = await tokenFor(PL, PT);
    assert.deepEqual((await call(w, "POST", armPath(PL), { token: pt, body: {} })).json, { armed: false }, "no note");
    await askOnPl(w);
    const other = await tokenFor("pl-student-7002", PT);
    assert.deepEqual((await call(w, "POST", armPath("pl-student-7002"), { token: other, body: {} })).json, { armed: false }, "another student has no note");
    const vt = await tokenFor(VID, VT);
    assert.deepEqual((await call(w, "POST", armPath(VID), { token: vt, body: {} })).json, { armed: false }, "Vidysea tenant");
    const crossed = await call(w, "POST", armPath(PL), { token: other, body: {} });
    assert.notEqual(crossed.status, 200, "a token for another student cannot arm this student's note");
    const unauth = await call(w, "POST", armPath(PL), { body: {} });
    assert.equal(unauth.status, 401);
    assert.equal(notes(w)[0]!.armedAt, undefined, "the note is still unarmed");
  } finally { w.cleanup(); }
});

test("arm route: an oversized body is refused and a database error is a text-free 503", async () => {
  const w = world(fakePairing());
  try {
    await askOnPl(w);
    const pt = await tokenFor(PL, PT);
    const big = await call(w, "POST", armPath(PL), { token: pt, body: { x: "y".repeat(2000) } });
    assert.equal(big.status, 413, big.body);
    const col = w.fakeDb.collection(COLLECTION_NAMES.vc_arrivals) as unknown as { findOne: (...a: unknown[]) => unknown };
    const real = col.findOne;
    col.findOne = async () => { throw new Error("secret-host connect ECONNREFUSED"); };
    try {
      const res = await call(w, "POST", armPath(PL), { token: pt, body: {} });
      assert.equal(res.status, 503, res.body);
      assert.doesNotMatch(res.body, /secret-host|ECONNREFUSED/);
    } finally { col.findOne = real; }
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// Side-by-side repairs (22 Dec): names, threads that keep no text, a stale note, the page and the outcome flag on the signed route.
// ---------------------------------------------------------------------------
const decideOut = (over: Record<string, unknown> = {}) => ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "open_page", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
function decideWorld(out: unknown, extra: Record<string, unknown> = {}) {
  const provider = new MockProvider({ responses: { "student-turn-decide": out as never } });
  const w = world(fakePairing(), { graph: { understand: { provider, env: {}, onTurn: () => undefined } }, ...extra });
  return { w, provider };
}
const switchDest = (res: { json: any }) => res.json?.ui?.[1]?.updateComponents?.components?.[3]?.action?.event?.context?.destination;
const NAME_RE = /riya|sharma/i;
const nameFacts = (key: string, value: string, source: string) => ({ profile: { facts: async () => [{ key, value, source }], getFacts: async () => [] } as never });

test("the student's own profile name never reaches the note's path (PathLynks) or the open-page address (Vidysea)", async () => {
  for (const text of ["masters in canada for riya under 10 lakh", "I am riya, masters in canada under 10 lakh", "masters in canada for Riya under 10 lakh", "Riya Sharma masters in canada", "masters in canada for RIYA SHARMA", "masters in london for riya"]) {
    // A city search gets its country behind the words, so the address and the reply do not hold the same sentence.
    const countries = [/london/.test(text) ? "United Kingdom" : "Canada"];
    const pl = decideWorld(decideOut({ countries }), nameFacts("student_name", "Riya Sharma", "pathlynks"));
    try {
      const pt = await tokenFor(PL, PT); const th = await newThread(pl.w, pt, PL);
      const res = await call(pl.w, "POST", turnsPath(PL, th), { token: pt, body: { text } }); await settle();
      assert.equal(res.status, 200, res.body);
      assert.equal(notes(pl.w).length, 1, `PathLynks note is still left (with the label words): ${text}`);
      assert.doesNotMatch(JSON.stringify(notes(pl.w)), NAME_RE, `PathLynks note: ${text}`);
      assert.doesNotMatch(res.body, NAME_RE, `PathLynks reply: ${text} ${res.body.slice(Math.max(0, res.body.search(NAME_RE) - 80), res.body.search(NAME_RE) + 60)}`);
    } finally { pl.w.cleanup(); }
    for (const name of ["Riya Sharma", "riya sharma", "RIYA"]) {
      const vy = decideWorld(decideOut({ countries }), nameFacts("name", name, "vidysea"));
      try {
        const vt = await tokenFor(VID, VT); const th = await newThread(vy.w, vt, VID);
        const res = await call(vy.w, "POST", turnsPath(VID, th), { token: vt, body: { text } }); await settle();
        assert.equal(res.status, 200, res.body);
        assert.match(String(res.json.hostAction?.url), /\/search\?q=Master%20programmes%20in%20/, `Vidysea still opens the search, with the fixed words: ${text}`);
        assert.match(String(res.json.hostAction?.label), /^Master programmes in /, text);
        assert.doesNotMatch(JSON.stringify(res.json.hostAction ?? null), NAME_RE, `Vidysea hostAction (${name}): ${text}`);
        assert.doesNotMatch(res.body, NAME_RE, `Vidysea reply (${name}): ${text}`);
      } finally { vy.w.cleanup(); }
    }
  }
});

test("a name part of two letters is held back too, and one that is an ordinary search word does not spoil the search", () => {
  const same = (s: string) => s;
  const at = "/search?q=masters%20in%20ai%20for%20bo&countries=Canada";
  assert.equal(nameInSearch(at, same, ["Bo"]), "masters in ai for bo");
  assert.equal(nameInSearch(at, same, ["Ai Tanaka"]), undefined);
  assert.equal(nameInSearch(at, same, ["B O"]), undefined);
  assert.equal(nameInSearch("/search?q=mba%20in%20uk%20for%20om", same, ["Om Kumar"]), "mba in uk for om");
  // Written without its accent, with one, or run together.
  assert.equal(nameInSearch("/search?q=btech%20for%20jose", same, ["Jos\u00e9"]), "btech for jose");
  assert.equal(nameInSearch("/search?q=btech%20for%20jos%C3%A9", same, ["Jose"]), "btech for jos\u00e9");
  assert.equal(nameInSearch("/search?q=anitarao%20mba", same, ["Anita Rao"]), "anitarao mba");
  assert.equal(nameInSearch("/search?q=raoanita%20mba", same, ["Anita Rao"]), "raoanita mba");
  assert.equal(nameInSearch("/search?q=masters%20in%20marketing", same, ["Mark Eton"]), undefined);
  // Two parts of a longer name, or of two facts, run together; letters that are no accents; full-width letters.
  for (const [said, names] of [["anitarao mba", ["Anita Kumari Rao"]], ["anitakumari mba", ["Anita Kumari Rao"]], ["riyasharma mba", ["Riya", "Sharma"]], ["mba for soren", ["S\u00f8ren"]], ["mba for s\u00f8ren", ["Soren"]], ["mba for lukasz", ["\u0141ukasz"]], ["mba for \uff32\uff49\uff59\uff41", ["Riya"]]] as const) {
    assert.equal(nameInSearch(`/search?q=${encodeURIComponent(said)}`, same, names), said, said);
  }
  for (const said of ["masters in data science", "btech in computer engineering", "mba in international business"]) assert.equal(nameInSearch(`/search?q=${encodeURIComponent(said)}`, same, ["Anita Kumari Rao", "Om", "Ann"]), undefined, said);
  assert.equal(searchPathWithoutName(at, "Master programmes in Canada", same, ["bo"]), "/search?q=Master%20programmes%20in%20Canada&countries=Canada");
});

test("the deciding step gets no earlier turn when the site's memory setting was switched off after the turn's last check", async () => {
  for (const [flipAt, wanted] of [[99, true], [3, false]] as const) {
    let reads = 0;
    const seen: unknown[] = [];
    const provider = { kind: "mock", model: "mock", generate: async (r: { input: unknown }) => { seen.push(r.input); return decideOut({ move: "answer", searchText: null, countries: [] }); } };
    const w = world(fakePairing(), { graph: { understand: { provider: provider as never, env: {}, onTurn: () => undefined } },
      memoryPolicyForTenant: async () => (++reads > flipAt ? { ...NO_MEMORY_POLICY } : { ...DEFAULT_MEMORY_POLICY }) } as never);
    try {
      const vt = await tokenFor(VID, VT); const th = await newThread(w, vt, VID);
      assert.equal((await call(w, "POST", turnsPath(VID, th), { token: vt, body: { text: "Which subjects are close to zoology CANARYTURN?" } })).status, 200); await settle();
      w.clock.ms += 60_000; reads = 0; seen.length = 0;
      const res = await call(w, "POST", turnsPath(VID, th), { token: vt, body: { text: "Which subjects suit me for a master's abroad?" } }); await settle();
      assert.equal(res.status, 200, res.body);
      assert.equal(JSON.stringify(seen).includes("CANARYTURN"), wanted, `switched off after read ${flipAt}`);
    } finally { w.cleanup(); }
  }
});

test("the deciding step gets no remembered fact when the site's memory setting was switched off after the turn's last check", async () => {
  const text = "Which subjects suit me for a master's abroad?";
  for (const [flipAt, wanted] of [[99, true], [3, false]] as const) {
    let reads = 0;
    const seen: unknown[] = [];
    const provider = { kind: "mock", model: "mock", generate: async (r: { input: unknown }) => { seen.push(r.input); return decideOut({ move: "answer", searchText: null, countries: [] }); } };
    const w = world(fakePairing(), { ...nameFacts("interest", "CANARYFACT biology", "vidysea"), graph: { understand: { provider: provider as never, env: {}, onTurn: () => undefined } },
      memoryPolicyForTenant: async () => (++reads > flipAt ? { ...NO_MEMORY_POLICY } : { ...DEFAULT_MEMORY_POLICY }) } as never);
    try {
      const vt = await tokenFor(VID, VT); const th = await newThread(w, vt, VID); reads = 0;
      const res = await call(w, "POST", turnsPath(VID, th), { token: vt, body: { text } }); await settle();
      assert.equal(res.status, 200, res.body);
      assert.equal(JSON.stringify(seen).includes("CANARYFACT"), wanted, `switched off after read ${flipAt}`);
    } finally { w.cleanup(); }
  }
});

test("a search without a name still opens with the student's own words (the name guard does not remove the feature)", async () => {
  const pl = decideWorld(decideOut({ countries: ["Canada"] }), nameFacts("student_name", "Riya Sharma", "pathlynks"));
  try {
    const pt = await tokenFor(PL, PT); const th = await newThread(pl.w, pt, PL);
    const res = await call(pl.w, "POST", turnsPath(PL, th), { token: pt, body: { text: "masters in canada under 10 lakh" } }); await settle();
    assert.equal(switchDest(res), "vy_search", res.body);
    assert.equal(notes(pl.w).length, 1);
    assert.match(String(notes(pl.w)[0]!.path), /under%2010%20lakh/);
  } finally { pl.w.cleanup(); }
});

test("a thread that keeps no text leaves no sentence of the student in the note", async () => {
  const { w } = decideWorld(decideOut({ countries: ["Canada"] }));
  try {
    const mt = await studentToken(minor(PL, PT)); const th = await newThread(w, mt, PL);
    const pt = await tokenFor(PL, PT);
    const res = await call(w, "POST", turnsPath(PL, th), { token: pt, body: { text: "masters in canada under 10 lakh" } }); await settle();
    assert.equal(res.status, 200, res.body);
    assert.equal(all(w, COLLECTION_NAMES.chat_turns).length, 0, "the thread keeps no text");
    assert.doesNotMatch(JSON.stringify(notes(w)), /lakh|under/i, "and the note holds no typed word either");
  } finally { w.cleanup(); }
});

test("a search-switch card with no search of its own removes the older note; pressing it arms nothing", async () => {
  for (const second of ["open the vidysea university search", "open university search on vidysea"]) {
    let n = 0;
    const provider = new MockProvider({ responses: { "student-turn-decide": (() => decideOut({ intent: n ? "navigate_steps" : "search_kb", move: n++ ? "answer" : "open_page", countries: n > 1 ? [] : ["Germany"] })) as never } });
    const w = world(fakePairing(), { graph: { understand: { provider, env: {}, onTurn: () => undefined } } });
    try {
      const pt = await tokenFor(PL, PT); const th = await newThread(w, pt, PL);
      const r1 = await call(w, "POST", turnsPath(PL, th), { token: pt, body: { text: SEARCH } }); await settle();
      assert.equal(notes(w).length, 1, "the first card leaves a note");
      w.clock.ms += 5 * 60_000;
      const r2 = await call(w, "POST", turnsPath(PL, th), { token: pt, body: { text: second } }); await settle();
      assert.equal(r1.status, 200); assert.equal(r2.status, 200, r2.body);
      if (switchDest(r2) === "vy_search") {
        assert.equal(notes(w).length, 0, `${second}: the older search is gone`);
        assert.deepEqual((await call(w, "POST", armPath(PL), { token: pt, body: {} })).json, { armed: false });
        assert.equal((await listIds(w, await tokenFor(VID, VT), VID)).json.arrival, undefined);
      }
    } finally { w.cleanup(); }
  }
});

test("a search-switch card with no search of its own removes the older note (default mode)", async () => {
  const w = world(fakePairing());
  try {
    const pt = await tokenFor(PL, PT); const th = await newThread(w, pt, PL);
    await call(w, "POST", turnsPath(PL, th), { token: pt, body: { text: SEARCH } }); await settle();
    assert.equal(notes(w).length, 1);
    w.clock.ms += 5 * 60_000;
    const r2 = await call(w, "POST", turnsPath(PL, th), { token: pt, body: { text: "switch to vidysea university search" } }); await settle();
    assert.equal(r2.status, 200, r2.body);
    if (switchDest(r2) === "vy_search") {
      assert.equal(notes(w).length, 0);
      assert.deepEqual((await call(w, "POST", armPath(PL), { token: pt, body: {} })).json, { armed: false });
    }
  } finally { w.cleanup(); }
});

const SBS_PAGE = { v: 1, at: "search", state: "ready", q: "QMARKER masters", shown: 1, rows: [{ name: "Sentinel University Alpha", city: "Toronto" }] };
test("signed route: a good page and outcome:true reach the engine; a bad page does not; the fixed text without the flag is an ordinary turn", async () => {
  const run = async (body: Record<string, unknown>) => {
    const { w, provider } = decideWorld(decideOut({ move: "answer" }));
    try {
      const vt = await tokenFor(VID, VT); const th = await newThread(w, vt, VID);
      const res = await call(w, "POST", turnsPath(VID, th), { token: vt, body }); await settle();
      assert.equal(res.status, 200, res.body);
      return { message: String(res.json.message), decideSaw: JSON.stringify(provider.calls) };
    } finally { w.cleanup(); }
  };
  const good = await run({ text: OUTCOME_TURN_TEXT, outcome: true, page: SBS_PAGE });
  assert.match(good.message, /Sentinel University Alpha/, "the page and the flag reached the engine");
  assert.doesNotMatch((await run({ text: OUTCOME_TURN_TEXT, outcome: true })).message, /Sentinel University/);
  assert.doesNotMatch((await run({ text: OUTCOME_TURN_TEXT, outcome: true, page: { ...SBS_PAGE, extra: 1 } })).message, /Sentinel University/, "a bad page is dropped");
  assert.doesNotMatch((await run({ text: OUTCOME_TURN_TEXT, page: SBS_PAGE })).message, /Sentinel University Alpha/, "without the flag it is an ordinary turn");
  // An ordinary turn: the decide step sees a good page and never a bad one.
  assert.match((await run({ text: "Which of these is the cheapest option for me?", page: SBS_PAGE })).decideSaw, /QMARKER|Sentinel University Alpha/);
  assert.doesNotMatch((await run({ text: "Which of these is the cheapest option for me?", page: { ...SBS_PAGE, extra: 1 } })).decideSaw, /QMARKER|Sentinel University Alpha/);
});
