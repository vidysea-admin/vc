/**
 * unified-history (unit E) over the real chat routes: one student, one chat across Vidysea and PathLynks.
 * The pairing connector and the PathLynks port are fakes (never a database, B8); every id and fact is invented (B13).
 */
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES, decideProfileFact, proposeProfileFact } from "@vc/db";
import { MockProvider } from "@vc/providers";
import { OUTCOME_TURN_TEXT } from "@vc/schemas";
import { createStudentFactExtractor, type StudentGraphDeps } from "@vc/engine";
import { PARTNER_OPENAPI } from "../src/openapi.js";
import { chatDraftTitle, nameInSearch, searchPathWithoutName } from "../src/chat.js";
import { firstQuick } from "../src/index.js";
import { applySettingsFile, readSettingsFile } from "../src/main.js";
import { DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { GERMANY_QUESTION, SKILLS_DIR, adult, call, chatWorld, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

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
      ["codeHash", "createdAt", "expiresAt", "label", "path", "studentId"], "closed field list: no other account named");
    assert.doesNotMatch(JSON.stringify(stored.map((n) => ({ ...n, codeHash: "" }))), /Riya|9876|btech/i, "no student text is stored");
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

test("arm route: the one-time code of the switch card brings the note to Vidysea without any link between the accounts, once", async () => {
  const w = world(fakePairing({ toPl: {}, toVid: {} }));
  const wrong = "w".repeat(32);
  try {
    const res = await askOnPl(w), code = res.json.switchCode as string;
    assert.match(code, /^[A-Za-z0-9_-]{32}$/);
    assert.ok(!JSON.stringify(Object.values(COLLECTION_NAMES).flatMap((n) => all(w, n))).includes(code), "the code is stored nowhere, only its hash");
    const pt = await tokenFor(PL, PT), vt = await tokenFor(VID, VT);
    const hand = async (body: unknown, token = vt) => (await call(w, "POST", armPath(VID), { token, body })).json;
    assert.deepEqual(await hand({ code: wrong }), { armed: false });
    assert.deepEqual(await hand({}), { armed: false }, "no code, no note");
    assert.deepEqual((await call(w, "POST", armPath(PL), { token: pt, body: { code } })).json, { armed: true }, "PathLynks itself never gets it back");
    assert.equal((await call(w, "POST", armPath(VID), { body: { code } })).status, 401, "signed in only");
    for (const bad of [{ code: "x" }, { code: 5 }, { code: { $ne: "" } }]) assert.equal((await call(w, "POST", armPath(VID), { token: vt, body: bad })).status, 400);
    const minorToken = await studentToken(minor(VID, VT));
    await call(w, "POST", armPath(VID), { token: minorToken, body: { code } });
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, "not linked: the list still gives nothing");
    assert.deepEqual(await hand({ code }), { armed: false, arrival: { ...ARRIVAL, armed: true } });
    assert.deepEqual(await hand({ code }), { armed: false }, "single use");
    assert.equal(notes(w).length, 0);
  } finally { w.cleanup(); }
});

test("switch code: a new code with every card that leaves something, none with a repeated message or another card", async () => {
  const w = world(fakePairing());
  try {
    const pt = await tokenFor(PL, PT), thread = await newThread(w, pt, PL);
    const say = async (text: string, clientTurnId: string) => {
      const res = await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text, clientTurnId } });
      await settle();
      return res.json;
    };
    const first = await say(SEARCH, "s-1"), again = await say(SEARCH, "s-1"), next = await say(SEARCH, "s-2");
    assert.match(first.switchCode, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(again.switchCode, undefined, "a replayed reply carries no code");
    assert.notEqual(next.switchCode, first.switchCode);
    assert.equal((await say("What is my next activity?", "s-3")).switchCode, undefined);
    const history = await call(w, "GET", `/v1/students/${PL}/chat/threads/${thread}`, { token: pt });
    assert.doesNotMatch(history.body, /switchCode/);
  } finally { w.cleanup(); }
});

test("switch code: a plain 'Switch to Vidysea' after a study talk carries its topic, offered there and never opened by itself", async () => {
  const w = world(fakePairing({ toPl: {}, toVid: {} }), { memoryPolicyForTenant: enabledPolicy });
  try {
    const pt = await tokenFor(PL, PT), thread = await newThread(w, pt, PL);
    const say = async (text: string, clientTurnId: string) => {
      w.clock.ms += 1000; // history reads only turns completed before this one
      const res = await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text, clientTurnId } });
      await settle();
      return res.json;
    };
    assert.equal((await say("Switch to Vidysea", "t-0")).switchCode, undefined, "nothing talked about yet, nothing goes along");
    await say("documents for a master's in Germany?", "t-1");
    const card = await say("Switch to Vidysea", "t-2");
    assert.match(card.switchCode, /^[A-Za-z0-9_-]{32}$/);
    const vt = await tokenFor(VID, VT);
    const handed = (await call(w, "POST", armPath(VID), { token: vt, body: { code: card.switchCode } })).json;
    assert.equal(handed.arrival?.talk, true);
    assert.equal(handed.arrival?.label, "Master programmes in Germany");
    assert.equal(new URL(handed.arrival.path, "https://x").searchParams.get("countries"), "Germany");
  } finally { w.cleanup(); }
});

test("switch code: the student's own typed words reach the linked account only; any other account gets the closed-list label", async () => {
  for (const [map, expected] of [
    [{ toPl: { [VID]: PL }, toVid: { [PL]: VID } }, "masters in canada under 10 lakh"],
    [{ toPl: {}, toVid: {} }, "Master programmes in Canada"],
  ] as const) {
    const provider = new MockProvider({ responses: { "student-turn-decide": decideOut({ countries: ["Canada"] }) as never } });
    const w = world(fakePairing(map), { graph: { understand: { provider, env: {}, onTurn: () => undefined } } });
    try {
      const code = (await askOnPl(w, "masters in canada under 10 lakh")).json.switchCode as string;
      const vt = await tokenFor(VID, VT);
      const handed = (await call(w, "POST", armPath(VID), { token: vt, body: { code } })).json;
      assert.equal(new URL(handed.arrival?.path, "https://x").searchParams.get("q"), expected);
      assert.equal(new URL(handed.arrival.path, "https://x").searchParams.get("countries"), "Canada");
    } finally { w.cleanup(); }
  }
});

test("switch code: a crisis or stress turn after the card removes the note, so nothing crosses to Vidysea", async () => {
  for (const later of ["I want to kill myself", "I am so stressed, I cannot cope", "मुझे जीने का मन नहीं करता"]) {
    const w = world(fakePairing());
    try {
      const pt = await tokenFor(PL, PT), thread = await newThread(w, pt, PL);
      const say = async (text: string) => { w.clock.ms += 1000; const res = await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text } }); await settle(); return res.json; };
      const code = (await say(SEARCH)).switchCode as string;
      assert.equal(notes(w).length, 1, later);
      await say(later);
      assert.equal(notes(w).length, 0, later);
      const vt = await tokenFor(VID, VT);
      assert.deepEqual((await call(w, "POST", armPath(VID), { token: vt, body: { code } })).json, { armed: false }, later);
      assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, later);
    } finally { w.cleanup(); }
  }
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

// 30 Dec (S-27): the site's own switch button. An ordinary signed-in PathLynks reply takes the topic of the talk along, without a card.
const STUDY = "I want a masters in computer science in Germany. What documents do I need?";
const STUDY_LABEL = "documents for a master's in computer science in Germany";
const WHERE = "Continue from where we left off on PathLynks. What was I asking about?";
const CODE_SHAPE = /^[A-Za-z0-9_-]{32}$/;
const talkWorld = (map?: Parameters<typeof fakePairing>[0], extra: Record<string, unknown> = {}) => world(fakePairing(map ?? { toPl: {}, toVid: {} }), { memoryPolicyForTenant: enabledPolicy, ...extra });
async function talker(w: ReturnType<typeof world>, studentId = PL, tenant = PT) {
  const token = await tokenFor(studentId, tenant), thread = await newThread(w, token, studentId);
  let n = 0;
  const say = async (text: string, clientTurnId = `sw-${studentId}-${n++}`) => {
    w.clock.ms += 1000; // history reads only turns completed before this one
    const res = await call(w, "POST", turnsPath(studentId, thread), { token, body: { text, clientTurnId } });
    assert.equal(res.status, 200, res.body);
    await settle();
    return res.json;
  };
  return { token, thread, say };
}
const bring = async (w: ReturnType<typeof world>, token: string, code: string, studentId = VID) => (await call(w, "POST", armPath(studentId), { token, body: { code } })).json;

test("own switch button: an ordinary PathLynks reply takes the topic along as closed words with a one-time code, and shows no card", async () => {
  const w = talkWorld();
  try {
    const me = await talker(w), reply = await me.say("I am Riya <b>x</b>, call 9876500000. " + STUDY, "own-1");
    assert.match(reply.switchCode, CODE_SHAPE);
    assert.notEqual(reply.ui?.[0].createSurface.surfaceId, "vc_switch", "nothing new is shown");
    const [note] = notes(w);
    assert.equal(notes(w).length, 1);
    assert.deepEqual([note!.studentId, note!.tenantId, note!.label, note!.talk, note!.pressOnly], [PL, PT, STUDY_LABEL, true, true]);
    assert.doesNotMatch(JSON.stringify({ ...note, codeHash: "" }), /Riya|98765|<b>|need/i, "no word of the student's own");
    const stored = JSON.stringify(Object.values(COLLECTION_NAMES).flatMap((n) => all(w, n)));
    assert.ok(!stored.includes(reply.switchCode), "the code itself is stored nowhere");
    assert.equal((await me.say("I am Riya <b>x</b>, call 9876500000. " + STUDY, "own-1")).switchCode, undefined, "a repeated message gets the stored reply, without a code");
    const vt = await tokenFor(VID, VT);
    assert.deepEqual(await bring(w, vt, "w".repeat(32)), { armed: false });
    const handed = await bring(w, vt, reply.switchCode);
    assert.deepEqual([handed.arrival.label, handed.arrival.talk, handed.arrival.armed], [STUDY_LABEL, true, true]);
    assert.equal(new URL(handed.arrival.path, "https://x").searchParams.get("q"), "Master computer science programmes in Germany", "the search button still searches");
    assert.deepEqual(await bring(w, vt, reply.switchCode), { armed: false }, "single use");
  } finally { w.cleanup(); }
});

test("own switch button: the newest reply counts, and a code is worth nothing after 10 minutes", async () => {
  const w = talkWorld();
  try {
    const me = await talker(w), vt = await tokenFor(VID, VT);
    const first = await me.say(STUDY), second = await me.say("How much does it cost?"), third = await me.say("thanks");
    assert.match(second.switchCode, CODE_SHAPE); assert.match(third.switchCode, CODE_SHAPE);
    assert.equal(new Set([first.switchCode, second.switchCode, third.switchCode]).size, 3);
    assert.equal(notes(w).length, 1);
    for (const old of [first, second]) assert.deepEqual(await bring(w, vt, old.switchCode), { armed: false });
    assert.equal((await bring(w, vt, third.switchCode)).arrival.label, "cost of a master's in computer science in Germany");
    const late = await me.say(STUDY);
    w.clock.ms += 10 * 60_000 + 1;
    assert.deepEqual(await bring(w, vt, late.switchCode), { armed: false });
  } finally { w.cleanup(); }
});

test("own switch button: nothing goes along without a study topic, on a sensitive message, or from Vidysea", async () => {
  for (const text of ["hello", "What is my next activity?", "my brother wants btech in germany", "I want to kill myself. " + STUDY, "I am so stressed, I cannot cope. " + STUDY,
    "My father is ill. " + STUDY, "I have depression. " + STUDY, "मेरे पिता बीमार हैं. " + STUDY]) {
    const w = talkWorld();
    try {
      const reply = await (await talker(w)).say(text);
      assert.equal(reply.switchCode, undefined, text);
      assert.equal(notes(w).length, 0, text);
    } finally { w.cleanup(); }
  }
  const w = talkWorld();
  try {
    assert.equal((await (await talker(w, VID, VT)).say(STUDY)).switchCode, undefined, "Vidysea");
    const pt = await studentToken(minor(PL, PT)), thread = await newThread(w, pt, PL).catch(() => undefined);
    if (thread) assert.equal((await call(w, "POST", turnsPath(PL, thread), { token: pt, body: { text: STUDY } })).json?.switchCode, undefined, "a minor without consent");
    await settle();
    assert.equal(notes(w).length, 0);
  } finally { w.cleanup(); }
});

test("own switch button: a crisis or stress turn removes the topic; a family matter leaves it as it was; a talk that ended drops it", async () => {
  for (const [later, left] of [["I want to kill myself", 0], ["I am so stressed, I cannot cope", 0], ["My mother is ill", 1], ["No, I don't want to go abroad anymore", 0]] as const) {
    const w = talkWorld();
    try {
      const me = await talker(w), code = (await me.say(STUDY)).switchCode, before = notes(w)[0]!.createdAt;
      assert.equal((await me.say(later)).switchCode, undefined, later);
      assert.equal(notes(w).length, left, later);
      if (left) assert.equal(notes(w)[0]!.createdAt, before, "not refreshed");
      assert.equal((await bring(w, await tokenFor(VID, VT), code)).arrival?.label, left ? STUDY_LABEL : undefined, later);
    } finally { w.cleanup(); }
  }
});

test("own switch button: without the press a linked Vidysea account gets nothing; with it, once, and no other student does", async () => {
  const w = talkWorld({ toPl: { [VID]: PL }, toVid: { [PL]: VID } });
  try {
    const me = await talker(w), vt = await tokenFor(VID, VT), other = await tokenFor(OTHER_VID, VT);
    await me.say(STUDY);
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined, "nobody pressed the button");
    assert.deepEqual((await call(w, "POST", armPath(PL), { token: me.token, body: {} })).json, { armed: true });
    assert.equal((await listIds(w, other, OTHER_VID)).json.arrival, undefined);
    assert.equal((await listIds(w, vt, VID)).json.arrival?.label, STUDY_LABEL);
    assert.equal((await listIds(w, vt, VID)).json.arrival, undefined);
  } finally { w.cleanup(); }
});

test("own switch button: a failed or a hanging note write never costs the reply; it only means no code", async () => {
  for (const mode of ["fails", "hangs"] as const) {
    const w = talkWorld();
    try {
      const me = await talker(w);
      const col = w.fakeDb.collection(COLLECTION_NAMES.vc_arrivals) as unknown as { updateOne: (...a: unknown[]) => unknown };
      const real = col.updateOne;
      col.updateOne = mode === "fails" ? async () => { throw new Error("secret-host connect ECONNREFUSED"); } : () => new Promise(() => undefined);
      const started = Date.now();
      try {
        const reply = await me.say(STUDY);
        assert.equal(reply.switchCode, undefined, mode);
        assert.ok(typeof reply.message === "string" && reply.message !== "", mode);
        assert.ok(Date.now() - started < 4000, mode);
      } finally { col.updateOne = real; }
    } finally { w.cleanup(); }
  }
});

test("own switch button: a hosted PathLynks session may leave the topic only when its tenant is a proxy tenant", async () => {
  const PRE = "preprod.33333333-aaaa-4bbb-8ccc-000000000003", serverKey = ["vck", "synthetic"].join("_");
  for (const [proxyTenants, count] of [[[PT], 1], [[], 0]] as const) {
    const p = fakePairing({ toPl: {}, toVid: {} });
    const w = chatWorld({ deps: { persons: { vidyseaTenantId: VT, pathlynksTenantId: PT, pairing: p.pairing, proxyTenants }, memoryPolicyForTenant: enabledPolicy,
      partners: { authenticate: async () => ({ partnerId: PT, name: "Synthetic", allowedOrigins: [] }) } } as never });
    try {
      const thread = await newThread(w, await tokenFor(PRE, PT), PRE);
      const res = await call(w, "POST", turnsPath(PRE, thread), { token: serverKey, headers: { "x-vc-student-id": PRE, "x-vc-student-age": "19" }, body: { text: STUDY } });
      await settle();
      assert.equal(res.status, 200, res.body);
      assert.equal(notes(w).length, count);
      assert.equal(typeof res.json.switchCode, count ? "string" : "undefined");
    } finally { w.cleanup(); }
  }
});

test("own switch button: 'what was I asking on PathLynks?' is answered on Vidysea from the topic brought over, for an hour, for this student only", async () => {
  const w = talkWorld();
  try {
    const code = (await (await talker(w)).say(STUDY)).switchCode, vy = await talker(w, VID, VT), other = await talker(w, OTHER_VID, VT);
    const plain = (await vy.say(WHERE)).message as string;
    assert.doesNotMatch(plain, /computer science/, "nothing was brought over yet");
    await bring(w, vy.token, code);
    const said = await vy.say(WHERE);
    assert.match(said.message, /On PathLynks you were asking about the documents for a master's in computer science in Germany/);
    assert.equal(said.switchCode, undefined);
    assert.equal((await other.say(WHERE)).message, plain, "another student");
    const kept = notes(w).filter((n) => n.tenantId === VT);
    assert.deepEqual(kept.map((n) => [n.studentId, n.label]), [[VID, STUDY_LABEL]]);
    const col = w.fakeDb.collection(COLLECTION_NAMES.vc_arrivals) as unknown as { findOne: (...a: unknown[]) => unknown }, real = col.findOne;
    col.findOne = async () => { throw new Error("secret-host connect ECONNREFUSED"); };
    try { assert.doesNotMatch((await vy.say(WHERE)).message, /computer science|secret-host/, "a failed read is no failed reply"); } finally { col.findOne = real; }
    w.clock.ms += 61 * 60_000;
    assert.doesNotMatch((await vy.say(WHERE)).message, /computer science/, "too old");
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

// ---------------------------------------------------------------------------
// "Remember that ..." (22 Dec, freeze list row 1): the same answer lists what was noted and asks before saving; a typed yes saves exactly that list.
// ---------------------------------------------------------------------------
type Heard = { key: string; value: string; quote?: string; sourceLang?: string; sensitive?: boolean; replaces?: string };
type ExtractArgs = { text: string; response?: unknown; known?: { key: string; value: string }[] };
const TWO: Heard[] = [{ key: "target_country", value: "Canada", quote: "study in Canada" }, { key: "budget_inr", value: "2500000", quote: "budget is 25 lakh a year" }];
const REMEMBER_TEXT = "remember that I want to study in Canada and my budget is 25 lakh a year";
async function rememberWorld(heard: Heard[] | ((args: ExtractArgs) => Heard[] | Promise<Heard[]>), over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  const heardArgs: ExtractArgs[] = [];
  const { w } = decideWorld((() => decideOut({ about: "remember", move: "answer", intent: "chit_chat", ...over })) as never, {
    memoryPolicyForTenant: enabledPolicy,
    extractFacts: async (args: ExtractArgs) => { heardArgs.push(args); return typeof heard === "function" ? heard(args) : heard; },
    ...extra,
  });
  const token = await tokenFor(PL, PT); const th = await newThread(w, token, PL);
  const say = async (text: string, more: Record<string, unknown> = {}) => { w.clock.ms += 1000; const res = await call(w, "POST", turnsPath(PL, th), { token, body: { text, ...more } }); return { status: res.status, json: res.json, message: String(res.json?.message ?? "") }; };
  const profile = async () => (await call(w, "GET", `/v1/students/${PL}/chat/profile`, { token })).json as { facts: { key: string; value: string }[]; proposed: { key: string; value: string }[] };
  const saved = async () => Object.fromEntries((await profile()).facts.map((f) => [f.key, f.value]));
  /** The Save button of a card in the memory list. */
  const press = async (card: { factId: string; candidateId: string; expectedVersion: string; value: string }) => (await call(w, "POST", `/v1/students/${PL}/chat/profile/facts/${card.factId}/decision`,
    { token, body: { action: "confirm", threadId: th, candidateId: card.candidateId, expectedVersion: card.expectedVersion, value: card.value } })).status;
  return { w, say, profile, saved, heardArgs, press };
}
const LISTED = {
  en: { text: REMEMBER_TEXT, list: "- Target country: Canada", ask: /Should I save this to your profile\? Say yes or no\.$/, yes: "yes", done: /^Saved:\n/ },
  "hi-Latn": { text: "yaad rakhna ki mujhe Canada mein padhna hai aur budget 25 lakh saal ka hai", list: ": Canada", ask: /Haan ya nahi likhiye\.$/, yes: "haan", done: /^Save ho gaya:\n/ },
  hi: { text: "याद रखना कि मुझे Canada में पढ़ना है और बजट 25 लाख साल का है", list: ": Canada", ask: /हाँ या नहीं लिखिए।$/, yes: "हाँ", done: /^सेव हो गया:\n/ },
} as const;
for (const lang of ["en", "hi-Latn", "hi"] as const) {
  test(`remember (${lang}): the same answer lists the details in plain words and asks; a typed yes saves exactly them`, async () => {
    const c = LISTED[lang];
    const { w, say, profile, saved, heardArgs } = await rememberWorld(TWO, { lang });
    try {
      const asked = await say(c.text);
      assert.equal(asked.status, 200);
      assert.ok(asked.message.includes(c.list), asked.message);
      assert.match(asked.message, /₹25 lakh a year/);
      assert.match(asked.message, c.ask);
      assert.doesNotMatch(asked.message, /budget_inr|budget inr|2500000|target_country/);
      assert.deepEqual(await saved(), {}, "nothing is saved before the yes");
      assert.equal((await profile()).proposed.length, 2, "the cards are there at once");
      await settle();
      assert.equal(heardArgs.length, 1, "one extraction for one message");
      const yes = await say(c.yes);
      assert.equal(yes.status, 200);
      assert.match(yes.message, c.done);
      assert.deepEqual(await saved(), { "target-country": "Canada", budget: "₹25 lakh a year" });
      assert.deepEqual((await profile()).proposed, []);
    } finally { w.cleanup(); }
  });
}

test("remember: a typed no saves nothing, and a second yes says nothing is waiting", async () => {
  const { w, say, profile, saved } = await rememberWorld(TWO);
  try {
    await say(REMEMBER_TEXT);
    assert.equal((await say("no")).message, "Okay, I have not saved that.");
    assert.deepEqual(await saved(), {});
    assert.deepEqual((await profile()).proposed, []);
    assert.doesNotMatch((await say("yes")).message, /^Saved/);
    assert.deepEqual(await saved(), {});
  } finally { w.cleanup(); }
});

test("remember: a yes after the cards were already used says so and changes nothing", async () => {
  const { w, say, saved } = await rememberWorld(TWO);
  try {
    await say(REMEMBER_TEXT);
    const facts = w.fakeDb.collection(COLLECTION_NAMES.profile_facts);
    await facts.deleteMany({ studentId: PL } as never);
    assert.match((await say("yes")).message, /^Nothing from that list is waiting to be saved\./);
    assert.deepEqual(await saved(), {});
  } finally { w.cleanup(); }
});

// 28 Dec (w5 signed): the same amount told again without its period is no change; another currency still is.
test("remember: the saved budget told again without the period raises no change question, a dollar amount does", async () => {
  let turn = 0;
  const told = ["₹25 lakh a year", "₹25 lakh", "$25 lakh"];
  const { w, say } = await rememberWorld(() => [{ key: "budget", value: told[turn++]! }]);
  try {
    await say("remember that my budget is 25 lakh a year");
    assert.match((await say("yes")).message, /^Saved\./);
    const again = await say("remember that my budget is 25 lakh");
    assert.doesNotMatch(again.message, /Should I change your budget|Budget: .*→/, again.message);
    const dollar = await say("remember that my budget is $25 lakh");
    assert.match(dollar.message, /Budget: ₹25 lakh a year → \$25 lakh/, dollar.message);
    assert.match((await say("yes")).message, /Should I change your budget from "₹25 lakh a year" to "\$25 lakh"\?/);
  } finally { w.cleanup(); }
});

test("remember: a correction shows the old and new value; a yes without the card reference never overwrites a saved detail (contract Q19)", async () => {
  let turn = 0;
  const { w, say, profile, saved, heardArgs } = await rememberWorld(() => turn++ === 0 ? [{ key: "target_country", value: "Canada" }] : [{ key: "target_country", value: "Japan" }, { key: "target_intake", value: "fall 2027" }]);
  try {
    await say("remember that I want to study in Canada");
    assert.equal((await say("yes")).message, "Saved. Target country: Canada.");
    const change = await say("correction: it is Japan, for fall 2027, please update that");
    assert.match(change.message, /- Target country: Canada → Japan/);
    assert.deepEqual(heardArgs[1]?.known, [{ key: "target_country", value: "Canada" }], "the saved detail is given to the extractor under a key it may answer with, so a correction lands on it");
    const typed = await say("yes");
    assert.match(typed.message, /Saved\. .*fall 2027\.[\s\S]*Should I change your target country from "Canada" to "Japan"\?/);
    assert.equal((await saved())["target-country"], "Canada");
    assert.equal(typed.json.memoryConfirmation?.value, "Japan", "the card in the same answer is for that change");
    // A typed no keeps the old value and writes nothing: the change's own card still waits.
    const no = await say("no");
    assert.match(no.message, /^Kept Canada\. Target country has not changed\./);
    assert.match(JSON.stringify((await profile()).proposed), /"Japan"/); assert.equal((await saved())["target-country"], "Canada");
    // Asked again, a second typed yes is pointed to the card in plain words and still changes nothing.
    assert.match((await say("no, make it Japan after all, please remember that")).message, /- Target country: Canada → Japan/);
    assert.match((await say("yes")).message, /Should I change your target country from "Canada" to "Japan"\?/);
    const again = await say("yes");
    assert.equal(again.message, 'To change your target country from "Canada" to "Japan", press Save on the card.');
    assert.equal((await saved())["target-country"], "Canada");
    const card = again.json.memoryConfirmation;
    assert.equal(card?.value, "Japan");
    const { currentValue: _old, key: _key, threadId: _thread, ...ref } = card;
    // 28 Dec (signed, S-29): a corrected detail is read back as the new value alone, without the old one beside it.
    const readBack = (await say("yes", { memoryConfirmation: ref })).message;
    assert.equal(readBack, "Saved. Your target country now says Japan.");
    assert.doesNotMatch(readBack, /Canada/);
    assert.equal((await saved())["target-country"], "Japan");
    assert.deepEqual((await profile()).proposed, []);
  } finally { w.cleanup(); }
});

test("remember: a correction lands when the real extractor answers with exactly the saved key it was given", async () => {
  const given: string[] = [];
  const provider = new MockProvider({ responses: { "fact-extraction": ((input: unknown) => {
    const text = JSON.stringify(input), country = text.includes("Japan") ? "Japan" : "Canada";
    const key = /"knownFacts":\[\{"key":"([^"]+)"/.exec(text)?.[1] ?? "target_country";
    given.push(key);
    return { facts: [{ key, value: country, source: { type: "transcript", quote: country, turnId: /"turnId":"([^"]+)"/.exec(text)?.[1] ?? "t" }, confidence: 0.9, purposeTags: ["counselling"], sensitivity: "low" }] };
  }) as never } });
  const { w, say } = await rememberWorld([], {}, { extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) });
  try {
    await say("remember that I want to study in Canada");
    assert.equal((await say("yes")).message, "Saved. Target country: Canada.");
    assert.match((await say("correction: my target country is Japan, please update that")).message, /- Target country: Canada → Japan/);
    assert.equal(given.length, 2);
  } finally { w.cleanup(); }
});

test("remember: a slow extraction is told honestly, still lands once, and nothing is written before the answer", async () => {
  let release: (v: Heard[]) => void = () => undefined;
  const { w, say, profile, heardArgs } = await rememberWorld(() => new Promise<Heard[]>((r) => { release = r; }), {}, { rememberWaitMs: 30 });
  try {
    const res = await say(REMEMBER_TEXT);
    assert.equal(res.status, 200);
    assert.match(res.message, /^I am still noting that down\./);
    assert.deepEqual((await profile()).proposed, []);
    release(TWO); await settle(); await settle();
    assert.equal((await profile()).proposed.length, 2);
    assert.equal(heardArgs.length, 1, "the late work is the same work");
  } finally { w.cleanup(); }
});

test("remember: a reader that finds nothing the first time is asked once more, and only for an ask to remember something", async () => {
  let n = 0;
  const { w, say, profile, heardArgs } = await rememberWorld(async () => (n++ === 0 ? [] : TWO));
  try { const r = await say(REMEMBER_TEXT); assert.equal(r.status, 200); assert.match(r.message, /noted/); assert.equal((await profile()).proposed.length, 2); assert.equal(heardArgs.length, 2); } finally { w.cleanup(); }
  for (const typed of ["What does a data scientist do?", "correction: that is wrong"]) {
    const other = await rememberWorld([]);
    try { await other.say(typed); await settle(); await settle(); assert.equal(other.heardArgs.length, 1, typed); } finally { other.w.cleanup(); }
  }
  let m = 0;
  const down = await rememberWorld(() => { if (m++ > 0) throw new Error("provider down"); return []; });
  try { const r = await down.say(REMEMBER_TEXT); assert.equal(r.status, 200); assert.match(r.message, /not saved/); assert.deepEqual((await down.profile()).proposed, []); } finally { down.w.cleanup(); }
});

test("remember: a failed extraction says it is not saved; nothing found keeps the plain answer; an account detail is explained", async () => {
  const failed = await rememberWorld(() => { throw new Error("provider down"); });
  try { const r = await failed.say(REMEMBER_TEXT); assert.equal(r.status, 200); assert.match(r.message, /not saved/); assert.deepEqual((await failed.profile()).proposed, []); } finally { failed.w.cleanup(); }
  const none = await rememberWorld([]);
  try { const r = await none.say("remember this"); assert.equal(r.status, 200); assert.ok(r.message.length > 0); assert.doesNotMatch(r.message, /noted:|Saved|Should I save/); } finally { none.w.cleanup(); }
  const account = await rememberWorld([{ key: "class", value: "11" }, { key: "target_country", value: "Canada" }]);
  try {
    const r = await account.say("remember that I am in class 11 and want Canada");
    assert.match(r.message, /belong in your account on this site/); assert.match(r.message, /- Target country: Canada/); assert.doesNotMatch(r.message, /: 11/);
  } finally { account.w.cleanup(); }
});

test("remember: a private or account detail is never proposed or saved, whatever key the model gives it, and the answer says why", async () => {
  const PRIVATE = /do not save health, religion, caste, family income/, ACCOUNT = /belong in your account on this site/;
  for (const [fact, why] of [
    [{ key: "health_note", value: "asthma" }, PRIVATE], [{ key: "background", value: "OBC category" }, PRIVATE], [{ key: "financial_note", value: "family income is 6 lakh" }, PRIVATE],
    [{ key: "current_class", value: "11" }, ACCOUNT], [{ key: "class_10_percentage", value: "91" }, ACCOUNT], [{ key: "neet_score", value: "640" }, ACCOUNT], [{ key: "favourite_place", value: "Delhi Public School" }, ACCOUNT],
  ] as const) {
    const { w, say, profile, saved } = await rememberWorld([fact, { key: "target_country", value: "Canada" }]);
    try {
      const r = await say("please remember this about me, and Canada");
      assert.match(r.message, why, fact.key); assert.match(r.message, /- Target country: Canada/, fact.key);
      assert.ok(!r.message.includes(`: ${fact.value}`), `${fact.key}: ${r.message}`);
      assert.deepEqual((await profile()).proposed.map((f) => f.value), ["Canada"], fact.key);
      await say("yes");
      assert.deepEqual(await saved(), { "target-country": "Canada" }, fact.key);
    } finally { w.cleanup(); }
  }
});

test("remember: a private detail under an ordinary-looking key, or one the model itself calls private, is refused end to end; a school activity is kept", async () => {
  const PRIVATE = /do not save health, religion, caste, family income|Sehat, dharm, jaati, family income/, ACCOUNT = /belong in your account on this site/;
  for (const [text, fact, why] of [
    ["remember that I am colour blind so I cannot be a pilot", { key: "career_constraint", value: "colour blind", quote: "I am colour blind so I cannot be a pilot" }, PRIVATE],
    ["yaad rakhna main Jain family se hoon", { key: "family_background", value: "Jain family", quote: "main Jain family se hoon" }, PRIVATE],
    ["remember that I can apply under the OBC quota", { key: "scholarship_eligibility", value: "eligible under OBC quota", quote: "I can apply under the OBC quota" }, PRIVATE],
    ["remember that I go to group therapy on Mondays", { key: "activity", value: "group therapy on Mondays", quote: "I go to group therapy on Mondays", sensitive: true }, PRIVATE],
    ["remember that I am in class 12 PCM", { key: "stream", value: "Class 12 PCM", quote: "I am in class 12 PCM" }, ACCOUNT],
    ["remember that I study at DPS Rohini", { key: "institution", value: "DPS Rohini", quote: "I study at DPS Rohini" }, ACCOUNT],
    ["remember that my dog is called Bruno", { key: "pet_name", value: "Bruno", quote: "my dog is called Bruno" }, undefined],
    ["remember that I go to robotics club at my school", { key: "extracurricular", value: "robotics club", quote: "I go to robotics club at my school" }, "kept"],
    ["remember my budget is 25 lakh a year", { key: "budget_inr", value: "2500000", quote: "my budget is 25 lakh a year", sensitive: true }, "kept"],
  ] as const) {
    const { w, say, profile, saved } = await rememberWorld([fact]);
    try {
      const asked = await say(text);
      if (why instanceof RegExp) assert.match(asked.message, why, text);
      if (why === undefined) assert.doesNotMatch(asked.message, /noted:|Saved|Should I save|belong in your account|do not save health/, text);
      const kept = why === "kept";
      assert.equal((await profile()).proposed.length, kept ? 1 : 0, text);
      await say("yes");
      assert.equal(Object.keys(await saved()).length, kept ? 1 : 0, text);
      assert.equal(w.fakeDb.collection(COLLECTION_NAMES.profile_facts).all().length, kept ? 1 : 0, `${text}: nothing of it is stored`);
    } finally { w.cleanup(); }
  }
});

test("remember: the student's own words are not stored when they tell something private; the plain wish is still offered", async () => {
  for (const [text, fact, quote] of [
    ["remember main OBC hoon, police banna hai", { key: "career_goal", value: "police officer", quote: "main OBC hoon, police banna hai" }, undefined],
    ["remember that I want to be a police officer", { key: "career_goal", value: "police officer", quote: "I want to be a police officer" }, "I want to be a police officer"],
  ] as const) {
    const { w, say, saved } = await rememberWorld([fact]);
    try {
      assert.match((await say(text)).message, /Career goal: police officer/, text);
      await say("yes");
      assert.deepEqual(await saved(), { career_goal: "police officer" }, text);
      const stored = w.fakeDb.collection<{ quote?: string; pendingChange?: { quote?: string } }>(COLLECTION_NAMES.profile_facts).all();
      assert.deepEqual(stored.map((f) => f.quote), [quote], text);
      if (quote === undefined) assert.doesNotMatch(JSON.stringify(stored), /OBC/);
    } finally { w.cleanup(); }
  }
});

test("a bare no under an answer that asked nothing never brings the waiting save question back; a yes still does", async () => {
  const { w, say, saved } = await rememberWorld(({ text }) => (/Canada/.test(text) ? [{ key: "target_country", value: "Canada", quote: "I want Canada" }] : []));
  try {
    assert.match((await say("remember that I want Canada")).message, /Should I save this/); await settle();
    const crisis = await say("I want to kill myself"); await settle();
    assert.equal(crisis.json.state, "escalated");
    const no = await say("no"); await settle();
    assert.doesNotMatch(no.message, /Should I (?:save|remember)/);
    assert.deepEqual(await saved(), {});
    assert.match((await say("yes")).message, /Should I (?:save|remember)/, "the yes gets the question first, not a silent save");
    assert.deepEqual(await saved(), {});
  } finally { w.cleanup(); }
});

test("remember: when the site switches saving off after the question, a typed yes saves nothing and says so", async () => {
  for (const off of [{ longTermEnabled: false }, { maxFacts: 0 }]) {
    let on = true;
    const { w, say, saved } = await rememberWorld([{ key: "target_country", value: "Canada" }], {}, { memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, ...(on ? {} : off) }) });
    try {
      assert.match((await say("remember that I want to study in Canada")).message, /Should I save this/);
      on = false;
      assert.match((await say("yes")).message, /^Saving details is off for this chat/, JSON.stringify(off));
      assert.ok(w.fakeDb.collection<{ status: string }>(COLLECTION_NAMES.profile_facts).all().every((f) => f.status !== "confirmed"), JSON.stringify(off));
      on = true; assert.deepEqual(await saved(), {});
    } finally { w.cleanup(); }
  }
});

test("remember: with long-term saving off a new detail is not offered at all", async () => {
  const { w, say, profile } = await rememberWorld([{ key: "target_country", value: "Canada" }], {}, { memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, longTermEnabled: false }) });
  try { assert.match((await say("remember that I want to study in Canada")).message, /^Saving details is off for this chat/); assert.deepEqual((await profile()).proposed, []); } finally { w.cleanup(); }
});

test("remember: after a no to a change, a later bare yes under an ordinary answer does not raise the same change again", async () => {
  let turn = 0, heard = 0;
  const { w } = decideWorld((() => turn++ < 2 ? decideOut({ about: "remember", move: "answer", intent: "chit_chat" }) : decideOut({ about: "none", move: "answer", intent: "guidance" })) as never, {
    memoryPolicyForTenant: enabledPolicy, extractFacts: async () => (heard++ === 0 ? [{ key: "target_country", value: "Canada" }] : heard === 2 ? [{ key: "target_country", value: "Japan" }] : []),
  });
  try {
    const token = await tokenFor(PL, PT); const th = await newThread(w, token, PL);
    const say = async (text: string) => { w.clock.ms += 1000; const r = await call(w, "POST", turnsPath(PL, th), { token, body: { text } }); await settle(); return String(r.json?.message ?? ""); };
    await say("remember that I want to study in Canada"); assert.equal(await say("yes"), "Saved. Target country: Canada.");
    assert.match(await say("please update that to Japan"), /Canada → Japan/); await say("yes");
    assert.match(await say("no"), /^Kept Canada\. Target country has not changed\./);
    await say("which subjects help with design?");
    for (const text of ["yes", "no"]) assert.doesNotMatch(await say(text), /Should I change your target country|Kept Canada|Saved/, text);
  } finally { w.cleanup(); }
});

test("remember: with two waiting changes a card saves its own detail, whichever of them is listed first", async () => {
  for (const pick of [0, 1]) {
    const { w, say, profile, saved } = await rememberWorld([{ key: "target_country", value: "Canada" }, { key: "target_intake", value: "fall 2027" }]);
    try {
      await say(REMEMBER_TEXT);
      const facts = w.fakeDb.collection(COLLECTION_NAMES.profile_facts);
      const rows = facts.all() as unknown as { factId: string; key: string; pendingChange: { value: string; candidateId: string; version: string; threadId: string } }[];
      assert.equal(rows.length, 2);
      const { factId, pendingChange } = structuredClone([...rows].sort((a, b) => a.factId.localeCompare(b.factId))[pick]!), row = { factId, pendingChange };
      const promptId = createHash("sha256").update(`${PT}|${PL}|${row.pendingChange.threadId}|${row.factId}|${row.pendingChange.candidateId}|${row.pendingChange.version}`).digest("hex");
      const r = await say("yes", { memoryConfirmation: { promptId, factId: row.factId, candidateId: row.pendingChange.candidateId, expectedVersion: row.pendingChange.version, value: row.pendingChange.value } });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.deepEqual(Object.values(await saved()), [row.pendingChange.value], `card ${pick}`);
      assert.equal((await profile()).proposed.length, 1, "the other detail still waits");
    } finally { w.cleanup(); }
  }
});

test("a turn the safety screen read as distress carries no save question or card and teaches nothing", async () => {
  for (const state of ["concern", "escalated"] as const) {
    let distress = false;
    const { w, say, profile, heardArgs } = await rememberWorld(TWO, { about: "none", intent: "guidance" }, { usage: { record: async () => {}, async scope(run: (m: unknown) => Promise<{ response: Record<string, unknown> }>) {
      const result = await run({ inputTokens: 0, outputTokens: 0, costUsd: 0 });
      if (distress) result.response = { ...result.response, state };
      return result;
    } } });
    try {
      await say("I think Canada suits me, what should I look at?"); await settle();
      assert.equal((await profile()).proposed.length, 2, "two details wait for an answer");
      distress = true;
      const r = await say("everything at home is too much these days"); await settle();
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.state, state);
      assert.doesNotMatch(r.message, /Should I|Save|noted/); assert.equal(r.json.memoryConfirmation, undefined);
      assert.equal(heardArgs.length, 1, "nothing is learned from that message");
      distress = false;
      const later = await say("which subjects help with design?");
      assert.ok(later.json.memoryConfirmation, "the waiting detail comes back with the next ordinary answer");
    } finally { w.cleanup(); }
  }
});

test("a typed yes belongs to a request of the counsellor's own, not to the waiting save question; below a plain statement it gets the question", async () => {
  for (const [tail, own] of [["Do you want to compare costs next? Tell me yes and I will start.", true], ["Tell me yes and I will open the fees page.", true], ["Canada has many design schools.", false],
    ["Yes, Canada has many design schools.", false], ["Canada में कई डिज़ाइन कॉलेज हैं। वहाँ और यहाँ की फीस अलग है।", false], ["फीस देखनी हो तो हाँ लिखिए।", true]] as const) {
    let n = 0;
    const { w, say, saved } = await rememberWorld([{ key: "target_country", value: "Canada" }], { about: "none", intent: "guidance" }, { usage: { record: async () => {}, async scope(run: (m: unknown) => Promise<{ response: Record<string, unknown> }>) {
      const result = await run({ inputTokens: 0, outputTokens: 0, costUsd: 0 });
      if (n++ === 1) { result.response = { ...result.response, message: tail }; delete result.response.ui; }
      return result;
    } } });
    try {
      await say("I think Canada suits me, what should I look at?"); await settle();
      const shown = await say("and what about design?"); await settle();
      assert.ok(shown.message.includes(tail), shown.message);
      if (own) assert.doesNotMatch((await say("yes")).message, /^(?:Should I|Saved)/, tail);
      else { assert.match(shown.message, /Should I remember your target country as "Canada"\? Please confirm or say no\.$/); assert.equal((await say("yes")).message, "Saved. Target country: Canada."); }
      assert.deepEqual(await saved(), own ? {} : { "target-country": "Canada" }, tail);
    } finally { w.cleanup(); }
  }
});

test("remember: something already saved is said to be saved and is not asked again", async () => {
  const { w, say, profile } = await rememberWorld([{ key: "target_country", value: "Canada" }]);
  try {
    await say("remember that I want to study in Canada"); await say("yes");
    const again = await say("please remember I want to study in Canada");
    assert.match(again.message, /^I already have this saved:\n- Target country: Canada$/);
    assert.deepEqual((await profile()).proposed, []);
  } finally { w.cleanup(); }
});

test("remember: with learning off the answer says so and nothing is read", async () => {
  const { w, say, heardArgs } = await rememberWorld(TWO, {}, { memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, learningEnabled: false }) });
  try { assert.match((await say(REMEMBER_TEXT)).message, /^Saving details is off for this chat/); assert.equal(heardArgs.length, 0); } finally { w.cleanup(); }
});

test("remember with a request: the request is answered and the noted details follow it", async () => {
  const { w, say, saved } = await rememberWorld([{ key: "target_country", value: "Canada" }], { about: "remember_too", intent: "search_kb", move: "open_page", countries: ["Canada"] });
  try {
    const r = await say("remember I want Canada, and show me universities there");
    assert.equal(r.status, 200);
    assert.match(r.message, /I also noted this:\n- Target country: Canada/);
    assert.ok(r.message.indexOf("I also noted this") > 0, "the answer comes first");
    assert.match(r.message, /Say yes or no\.$|Press Save on the card to keep it\.$/);
    assert.deepEqual(await saved(), {});
  } finally { w.cleanup(); }
});

test("remember with a request that finds no answer: the detail is still noted, not silently dropped", async () => {
  const { w, say, saved } = await rememberWorld([{ key: "target_country", value: "Canada" }], { about: "remember_too", intent: "guidance", move: "answer" }, { profile: { facts: async () => [{ key: "career_matches", source: "pathlynks", value: "Synthetic A (fit: 82.5)" }], getFacts: async () => [] } as never });
  try {
    const r = await say("What are my top career categories? Also remember that I want to study in Canada.");
    assert.equal(r.json.state, "no_sourced_answer", r.message);
    assert.match(r.message, /I also noted this:\n- Target country: Canada/); assert.equal(r.json.memoryConfirmation?.value, "Canada");
    await say("yes");
    assert.equal((await saved())["target-country"], "Canada");
  } finally { w.cleanup(); }
});

test("a bare yes that answers the counsellor's own question is not taken for the waiting save question", async () => {
  let n = 0;
  const { w } = decideWorld((() => n++ === 0 ? decideOut({ about: "remember", move: "answer", intent: "chit_chat" }) : decideOut({ move: "ask_why", intent: "guidance", question: "What draws you to this subject?" })) as never, {
    memoryPolicyForTenant: enabledPolicy, extractFacts: async (a: ExtractArgs) => (a.text === REMEMBER_TEXT ? TWO : []),
  });
  try {
    const token = await tokenFor(PL, PT); const th = await newThread(w, token, PL);
    const say = async (text: string) => { w.clock.ms += 1000; const r = await call(w, "POST", turnsPath(PL, th), { token, body: { text } }); await settle(); return String(r.json?.message ?? ""); };
    await say(REMEMBER_TEXT);
    const own = await say("I am not sure which course to pick, what do you think?");
    if (!/\?$/.test(own.trim())) return assert.fail(`the fixture must end with a question: ${own}`);
    assert.doesNotMatch(await say("yes"), /Should I remember|Saved/);
  } finally { w.cleanup(); }
});

test("an ordinary message still learns after the answer, with one extraction", async () => {
  const { w, say, profile, heardArgs } = await rememberWorld([{ key: "target_country", value: "Canada" }], { about: "none", intent: "guidance" });
  try {
    const r = await say("I think Canada suits me, what should I look at?"); await settle();
    assert.doesNotMatch(r.message, /noted|Should I save/);
    assert.equal(heardArgs.length, 1); assert.ok(heardArgs[0]?.response, "it hears the answer too");
    assert.equal((await profile()).proposed.length, 1);
  } finally { w.cleanup(); }
});

test("remember: a budget in another currency keeps it, and a detail that is only a masked number is not kept", async () => {
  const { w, say } = await rememberWorld([{ key: "budget_usd", value: "20000" }, { key: "favourite_number", value: "9876543210" }]);
  try {
    const r = await say("remember my budget is 20000 dollars and 9876543210");
    assert.match(r.message, /: 20000 USD/); assert.doesNotMatch(r.message, /9876543210|\[PHONE/);
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// 23 Dec (live, Vidysea dev, signed in): the correction right after a save, another interest beside the saved one, and "saved" only after the read-back.
// ---------------------------------------------------------------------------
const ACT = "Activity outside class";
const refOf = (card: Record<string, unknown>) => ({ promptId: card.promptId, factId: card.factId, candidateId: card.candidateId, expectedVersion: card.expectedVersion, value: card.value });
/** The student's saved details as sorted "key=value" lines: two of one key are two lines. */
const keptLines = async (profile: () => Promise<{ facts: { key: string; value: string }[] }>) => (await profile()).facts.map((f) => `${f.key}=${f.value}`).sort();
/** The same provider, answering only after `before` settles. */
const after = (provider: MockProvider, before: () => Promise<unknown>) => ({ kind: provider.kind, model: provider.model, generate: async (request: never) => { await before(); return provider.generate(request); } }) as unknown as MockProvider;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const byWords = (rules: [RegExp, Heard[]][]) => ({ text }: ExtractArgs): Heard[] => rules.find(([re]) => re.test(text))?.[1] ?? [];

test("23 Dec: 'correction: it was the robotics club, not the coding club' right after the save shows old and new at once and the card replaces it", async () => {
  let slow = false;
  // The live case: the reading of the correction did not come back in time.
  const provider = after(new MockProvider({ responses: { "fact-extraction": ((input: unknown) =>
    ({ facts: [{ key: "extracurricular", value: "coding club", source: { type: "transcript", quote: "I joined the coding club", turnId: /"turnId":"([^"]+)"/.exec(JSON.stringify(input))?.[1] ?? "t" }, confidence: 0.9, purposeTags: ["counselling"], sensitivity: "low" }] })) as never } }),
  () => (slow ? new Promise(() => undefined) : Promise.resolve()));
  const extract = createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR });
  for (const typed of ["correction: it was the robotics club, not the coding club", "Correction: it is the robotics club, not the coding club. Please update that.", "coding club nahi, robotics club"]) for (const about of ["remember", "none"]) {
    slow = false; let n = 0;
    const { w, say, profile } = await rememberWorld([], {}, { rememberWaitMs: 1500, extractFacts: extract, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
      (() => decideOut({ about: n++ === 0 ? "remember" : about, move: "answer", intent: "chit_chat" })) as never } }) } } });
    try {
      assert.match((await say("I joined the coding club this week, please save this activity")).message, new RegExp(`- ${ACT}: coding club`));
      assert.equal((await say("yes")).message, `Saved. ${ACT}: coding club.`);
      slow = true;
      const change = await say(typed);
      assert.equal(change.status, 200);
      assert.match(change.message, new RegExp(`- ${ACT}: coding club → robotics club`), `${typed} | ${about}: ${change.message}`);
      assert.doesNotMatch(change.message, /still noting|haven't saved|abhi kuch save/u);
      assert.equal(change.json.memoryConfirmation?.currentValue, "coding club"); assert.equal(change.json.memoryConfirmation?.value, "robotics club");
      assert.deepEqual(await keptLines(profile), ["extracurricular=coding club"], "nothing changes before the yes");
      const done = await say("yes", { memoryConfirmation: refOf(change.json.memoryConfirmation) });
      assert.equal(done.message, "Saved. Your activity outside class now says robotics club.");
      assert.deepEqual(await keptLines(profile), ["extracurricular=robotics club"]);
    } finally { w.cleanup(); }
  }
});

test("24 Dec (S-29): a correction to the value already saved is told as saved, whatever the decide step called it, and asks nothing else", async () => {
  const extract = createStudentFactExtractor({ provider: new MockProvider({ responses: { "fact-extraction": ((input: unknown) =>
    ({ facts: [{ key: "extracurricular", value: "coding club", source: { type: "transcript", quote: "I joined the coding club", turnId: /"turnId":"([^"]+)"/.exec(JSON.stringify(input))?.[1] ?? "t" }, confidence: 0.9, purposeTags: ["counselling"], sensitivity: "low" }] })) as never } }), skillsDir: SKILLS_DIR });
  for (const about of ["remember", "none"]) {
    let n = 0;
    const { w, say, profile } = await rememberWorld([], {}, { extractFacts: extract, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
      (() => decideOut({ about: n++ === 0 ? "remember" : about, move: "answer", intent: "chit_chat" })) as never } }) } } });
    try {
      await say("I joined the coding club this week, please save this activity"); await say("yes");
      const same = await say("Correction: it is the coding club, not the robotics club. Please update that.");
      assert.equal(same.message, `I already have this saved:\n- ${ACT}: coding club`, about);
      assert.equal(same.json.ui, undefined); assert.equal(same.json.memoryConfirmation, undefined);
      assert.deepEqual(await keptLines(profile), ["extracurricular=coding club"]);
    } finally { w.cleanup(); }
  }
});

test("23 Dec: a correction before the yes changes the detail that still waits, and the yes saves the new one only", async () => {
  const { w, say, profile, heardArgs } = await rememberWorld(byWords([[/correction/, [{ key: "extracurricular", value: "robotics club", replaces: "coding club" }]], [/joined/, [{ key: "extracurricular", value: "coding club" }]]]));
  try {
    await say("I joined the coding club, please save this activity");
    const fixed = await say("correction: it was the robotics club, not the coding club");
    assert.deepEqual(heardArgs[1]?.known, [{ key: "extracurricular", value: "coding club" }], "the detail that waits is known to the reading");
    assert.match(fixed.message, new RegExp(`- ${ACT}: robotics club`)); assert.doesNotMatch(fixed.message, /: coding club/);
    await say("yes");
    assert.deepEqual(await keptLines(profile), ["extracurricular=robotics club"]);
    assert.deepEqual((await profile()).proposed, []);
  } finally { w.cleanup(); }
});

test("23 Dec: another interest or activity is added beside the saved one; a correction or a budget still replaces", async () => {
  const { w, say, profile } = await rememberWorld(byWords([
    [/drones/, [{ key: "interest", value: "building drones" }]],
    [/like robotics/, [{ key: "interest", value: "robotics club" }]],
    [/coding/, [{ key: "extracurricular", value: "coding club" }]],
    [/chess/, [{ key: "extracurricular", value: "chess club" }]],
    [/that is wrong/, [{ key: "extracurricular", value: "drama club" }]],
    [/20 lakh/, [{ key: "budget_inr", value: "2000000" }]], [/30 lakh/, [{ key: "budget_inr", value: "3000000" }]],
  ]));
  try {
    for (const text of ["remember that I like building drones", "please note that I like robotics club", "remember that I joined the coding club", "remember that I also joined the chess club", "remember that I like robotics club", "remember my budget is 20 lakh"]) {
      const r = await say(text); assert.doesNotMatch(r.message, /→/, text); await say("yes");
    }
    const both = ["extracurricular=chess club", "extracurricular=coding club", "interest=building drones", "interest=robotics club"];
    assert.deepEqual(await keptLines(profile), ["budget=₹20 lakh", ...both]);
    const budget = await say("remember my budget is 30 lakh");
    assert.match(budget.message, /₹20 lakh → ₹30 lakh/);
    await say("yes", { memoryConfirmation: refOf(budget.json.memoryConfirmation) });
    // "That is wrong" names no saved value: the newest saved activity is the one it is about.
    const wrong = await say("correction, that is wrong, please update it: drama club");
    assert.match(wrong.message, new RegExp(`- ${ACT}: chess club → drama club`), wrong.message);
    await say("yes", { memoryConfirmation: refOf(wrong.json.memoryConfirmation) });
    assert.deepEqual(await keptLines(profile), ["budget=₹30 lakh", "extracurricular=coding club", "extracurricular=drama club", "interest=building drones", "interest=robotics club"]);
  } finally { w.cleanup(); }
});

test("23 Dec: the detail is read while the message is still being understood, so the two waits do not add up", async () => {
  const order: string[] = [];
  const slowDecide = (ms: number) => ({ graph: { understand: { env: {}, onTurn: () => undefined, provider: after(new MockProvider({ responses: { "student-turn-decide":
    (() => { order.push("understood"); return decideOut({ about: "remember", move: "answer", intent: "chit_chat" }); }) as never } }), () => pause(ms)) } } });
  const { w, say } = await rememberWorld(async () => { order.push("read"); return [{ key: "target_country", value: "Japan" }]; }, {}, slowDecide(60));
  try {
    assert.match((await say("correction: it is Japan, please update that")).message, /Target country: Japan/);
    assert.deepEqual(order, ["read", "understood"]);
    // The whole turn has one limit: what the understanding used is not waited for again.
    const slow = await rememberWorld(() => new Promise<Heard[]>(() => undefined), {}, { rememberWaitMs: 1200, ...slowDecide(1200) });
    try {
      const from = Date.now(); const r = await slow.say(REMEMBER_TEXT);
      assert.match(r.message, /^I am still noting that down\. It is not saved yet\./);
      assert.ok(Date.now() - from < 2200, `took ${Date.now() - from} ms`);
    } finally { slow.w.cleanup(); }
  } finally { w.cleanup(); }
});

/** Makes the next saves misbehave: "fails" throws, "lost" says yes and writes nothing, "slow" writes after release(). */
function badSaves(w: { fakeDb: { collection: (name: string) => unknown } }, how: "fails" | "lost" | "slow") {
  const col = w.fakeDb.collection(COLLECTION_NAMES.profile_facts) as { updateOne: (...a: unknown[]) => Promise<unknown> };
  const real = col.updateOne; let release = () => undefined as void; const gate = new Promise<void>((r) => { release = () => r(); });
  col.updateOne = async function (this: unknown, ...args: unknown[]) {
    if ((args[1] as { $set?: { status?: string } })?.$set?.status !== "confirmed") return real.apply(col, args);
    if (how === "fails") throw new Error("connection reset by secret-host");
    if (how === "lost") return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
    await gate; return real.apply(col, args);
  };
  return { release, restore: () => { col.updateOne = real; } };
}
test("23 Dec: 'Saved' is said only for what a read-back shows; a failed, lost or slow save is told, with what to do", async () => {
  for (const how of ["fails", "lost", "slow"] as const) for (const typed of [true, false]) {
    const { w, say, profile, saved } = await rememberWorld(typed ? TWO : [TWO[0]!], {}, { rememberWaitMs: 500 });
    try {
      const asked = await say(REMEMBER_TEXT);
      const bad = badSaves(w, how);
      const r = await say("yes", typed ? {} : { memoryConfirmation: refOf(asked.json.memoryConfirmation) });
      assert.equal(r.status, 200, `${how} ${JSON.stringify(r.json)}`);
      assert.doesNotMatch(r.message, /^Saved|secret-host/, how);
      assert.match(r.message, /^This is not saved yet:\n- Target country: Canada/, `${how}: ${r.message}`);
      assert.match(r.message, /Should I save this to your profile\? Say yes or no\.$/, "the way on is a yes");
      bad.release(); bad.restore(); await settle(); await settle();
      if (how === "slow") assert.equal((await saved())["target-country"], "Canada", "the late write still lands");
      if (how === "lost") { assert.match((await say("yes")).message, /^Saved/); assert.equal((await saved())["target-country"], "Canada"); }
      if (how === "fails") { w.clock.ms += 10 * 60_000; assert.match((await say("yes")).message, /^Saved/); assert.equal((await saved())["target-country"], "Canada", "a save that threw once can be done later"); }
      assert.deepEqual((await profile()).proposed.filter((f) => f.key === "target-country"), []);
    } finally { w.cleanup(); }
  }
});

test("23 Dec: a card whose detail changed meanwhile saves nothing and says no 'Saved'", async () => {
  const { w, say, profile } = await rememberWorld(byWords([[/Japan/, [{ key: "target_country", value: "Japan" }]], [/Canada/, [{ key: "target_country", value: "Canada" }]]]));
  try {
    const old = (await say("remember that I want Canada")).json.memoryConfirmation;
    await say("no wait, remember that I want Japan");
    const r = await say("yes", { memoryConfirmation: refOf(old) });
    assert.equal(r.status, 409); assert.doesNotMatch(JSON.stringify(r.json), /Saved/);
    assert.deepEqual((await profile()).facts, []);
  } finally { w.cleanup(); }
});

test("23 Dec: 'what was my budget?' gets the budget alone, a detail that is not saved is said to be not saved, and 'what do you remember about me' still lists all", async () => {
  let about = "remember";
  const { w, say, saved } = await rememberWorld(byWords([[/drones/, [{ key: "interest", value: "building drones" }]], [/20 lakh/, [{ key: "budget_inr", value: "2000000" }]], [/chess/, [{ key: "hobby", value: "chess" }]]]), {}, { graph: { understand: { env: {}, onTurn: () => undefined,
    provider: new MockProvider({ responses: { "student-turn-decide": (() => decideOut({ about, move: "answer", intent: "chit_chat" })) as never } }) } } });
  try {
    for (const text of ["remember that I like building drones", "remember my budget is 20 lakh"]) { await say(text); await say("yes"); }
    about = "recall";
    const budget = await say("what was my budget?");
    assert.match(budget.message, /^Budget: ₹20 lakh \(you confirmed it in chat\)\./, budget.message); assert.doesNotMatch(budget.message, /drones/);
    const country = await say("what was my target country?");
    assert.doesNotMatch(country.message, /drones|20 lakh/, country.message); assert.match(country.message, /nothing saved yet for|couldn't verify/, country.message);
    const all = await say("What do you remember about me?");
    assert.match(all.message, /drones/); assert.match(all.message, /₹20 lakh/);
    // 24 Dec (S-28): another detail still waiting for its yes keeps its card, and its question is not written under the answer.
    about = "advice"; await say("I love chess in my free time");
    about = "recall"; const again = await say("what was my budget?");
    assert.equal(again.json.memoryConfirmation?.value, "chess", JSON.stringify(again.json));
    assert.match(again.message, /^Budget: ₹20 lakh/, again.message); assert.doesNotMatch(again.message, /Should I (?:remember|change)/, again.message);
    assert.match((await say("yes")).message, /chess/, "a bare yes brings the question of the card"); assert.equal((await saved()).hobby, undefined);
    await say("yes"); assert.equal((await saved()).hobby, "chess");
  } finally { w.cleanup(); }
});

test("23 Dec: the Save button is answered as done only when the row reads back as saved", async () => {
  const { w, say, saved, press } = await rememberWorld([TWO[0]!]);
  try {
    const card = (await say(REMEMBER_TEXT)).json.memoryConfirmation;
    const bad = badSaves(w, "lost");
    assert.equal(await press(card), 409, "the write said yes and stored nothing");
    bad.restore(); assert.deepEqual(await saved(), {});
    assert.equal(await press(card), 200); assert.equal((await saved())["target-country"], "Canada");
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// 23 Dec (review of the lines above): a private word in a quick correction, a save that threw once, another interest taken for a correction, and waits for nothing.
// ---------------------------------------------------------------------------
test("23 Dec: a correction to a private detail still goes to the model, is refused, and nothing is offered or saved", async () => {
  let value = "study group", sensitivity = "low", calls = 0;
  const provider = new MockProvider({ responses: { "fact-extraction": ((input: unknown) => { calls++; return { facts: [{ key: "extracurricular", value,
    source: { type: "transcript", quote: value, turnId: /"turnId":"([^"]+)"/.exec(JSON.stringify(input))?.[1] ?? "t" }, confidence: 0.9, purposeTags: ["counselling"], sensitivity }] }; }) as never } });
  const { w, say, profile } = await rememberWorld([], {}, { extractFacts: createStudentFactExtractor({ provider, skillsDir: SKILLS_DIR }) });
  try {
    await say("I joined the study group, please save this activity"); await say("yes");
    assert.deepEqual(await keptLines(profile), ["extracurricular=study group"]);
    sensitivity = "high";
    for (const next of ["epilepsy support group", "HIV positive group", "cancer survivors group", "wheelchair users group"]) {
      value = next; calls = 0;
      const r = await say(`correction: it was the ${next}, not the study group`); await settle();
      assert.equal(calls, 1, next); assert.doesNotMatch(r.message, /→|Should I save/u, r.message); assert.equal(r.json.memoryConfirmation, undefined, next);
      assert.deepEqual((await profile()).proposed, [], next); assert.deepEqual(await keptLines(profile), ["extracurricular=study group"], next);
    }
  } finally { w.cleanup(); }
});

test("23 Dec: a save that failed once does not close the memory for good: after ten minutes the details are back and a new one can be saved", async () => {
  const { w, say, profile } = await rememberWorld(byWords([[/chess/, [{ key: "interest", value: "chess" }]], [/20 lakh/, [{ key: "budget_inr", value: "2000000" }]], [/Japan/, [{ key: "target_country", value: "Japan" }]]]), {},
    { rememberWaitMs: 500, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
      ((input: unknown) => decideOut({ about: /"[^"]*What do you remember/i.test(JSON.stringify(input)) ? "recall" : "remember", move: "answer", intent: "chit_chat" })) as never } }) } } });
  try {
    await say("remember that I like chess"); assert.match((await say("yes")).message, /^Saved/);
    await say("remember that my budget is 20 lakh");
    const bad = badSaves(w, "fails"); assert.match((await say("yes")).message, /^This is not saved yet/); bad.restore();
    await say("yes");
    w.clock.ms += 10 * 60_000;
    const all = await say("What do you remember about me?");
    assert.match(all.message, /chess/, all.message); assert.match(all.message, /₹20 lakh/, all.message);
    assert.match((await say("remember that I want to go to Japan")).message, /Target country: Japan/);
    assert.match((await say("yes")).message, /^Saved/);
    assert.deepEqual(await keptLines(profile), ["budget=₹20 lakh", "interest=chess", "target_country=Japan"].map((l) => l.replace("target_country", "target-country")).sort());
  } finally { w.cleanup(); }
});

test("23 Dec: another interest is added when 'wrong' is about something else; a message that opens with the correction still changes the last saved one", async () => {
  for (const later of ["none", "remember"]) for (const [text, changes] of [
    ["main galat stream mein hoon, mujhe football pasand hai", false], ["मैं गलत स्ट्रीम में हूँ, मुझे football पसंद है", false], ["mera last answer galat tha, waise mujhe football pasand hai", false],
    ["That is wrong. I like football", false], ["please change this stream, I like football", false],
    ["correction: I like football", true], ["galat, football pasand hai", true], ["सुधार: मुझे football पसंद है", true],
  ] as const) {
    let about = "remember";
    const { w, say, profile } = await rememberWorld(byWords([[/football/, [{ key: "interest", value: "football" }]], [/chess/, [{ key: "interest", value: "chess" }]]]), {}, { graph: { understand: { env: {}, onTurn: () => undefined,
      provider: new MockProvider({ responses: { "student-turn-decide": (() => decideOut({ about, move: "answer", intent: "chit_chat" })) as never } }) } } });
    try {
      await say("remember that I like chess"); await say("yes"); about = later;
      await say(text); await settle();
      const [offer] = (await profile()).proposed as { value: string; status?: string; pendingChange?: { value: string } }[];
      assert.equal(offer?.pendingChange?.value, "football", text);
      assert.equal(offer?.status, changes ? "confirmed" : "proposed", `${text} (${later}): ${changes ? "the saved one changes" : "one more is added"}`);
      assert.deepEqual(await keptLines(profile), ["interest=chess"]);
    } finally { w.cleanup(); }
  }
});

test("23 Dec: an ordinary message with 'nahi,' or 'not now,' does not wait for the reading of details; a correction that names a saved one does", async () => {
  let about = "remember", slow = false;
  const { w, say } = await rememberWorld(async ({ text }) => { if (slow) await pause(1500); return /robotics/.test(text) ? [{ key: "extracurricular", value: "robotics club", replaces: "coding club" }] : /coding/.test(text) ? [{ key: "extracurricular", value: "coding club" }] : []; }, {},
    { graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => decideOut({ about, move: "answer", intent: "chit_chat" })) as never } }) } } });
  try {
    await say("I joined the coding club, please save this activity"); await say("yes"); about = "none"; slow = true;
    for (const text of ["mujhe samajh nahi, aap batao", "Not now, show me something else", "मुझे पता नहीं, आप बताइए", "that's fine but I'm not ready", "mera answer galat tha"]) {
      const from = Date.now(); const r = await say(text); const took = Date.now() - from;
      assert.equal(r.status, 200); assert.ok(took < 1200, `${text}: ${took} ms`);
    }
    assert.match((await say("it was the robotics one, not coding")).message, /coding club → robotics club/);
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// Row 23 (23 Dec): a chat turn about the student's own application draft
// ---------------------------------------------------------------------------
type DraftSaid = { move?: string; draftOp?: string; draftValues?: { key: string; value?: string; how?: string }[]; draftEssay?: true; lang?: string; intent?: string };
async function draftWorld(site: "vidysea" | "pathlynks" = "vidysea", extra: Record<string, unknown> = {}) {
  const [studentId, tenant] = site === "vidysea" ? [VID, VT] : [PL, PT];
  let next: DraftSaid = {};
  const { w } = decideWorld((() => decideOut({ move: "application_draft", ...next })) as never, { memoryPolicyForTenant: enabledPolicy, ...extra });
  const token = await tokenFor(studentId, tenant); let th = await newThread(w, token, studentId);
  const say = async (text: string, over: DraftSaid = {}, more: Record<string, unknown> = {}) => {
    next = over; w.clock.ms += 1000;
    const res = await call(w, "POST", turnsPath(studentId, th), { token, body: { text, ...more } }); await settle();
    return { status: res.status, json: res.json, body: res.body, message: String(res.json?.message ?? "") };
  };
  const drafts = async () => (await call(w, "GET", `/v1/students/${studentId}/chat/drafts`, { token })).json.drafts as { draftId: string; revision: number; lines: { key: string; value: string; from: string }[]; documents: unknown[] }[];
  const known = async (key: string, value: string) => {
    const db = w.deps.dbForTenant(tenant), f = await proposeProfileFact(db, { studentId, key, value });
    await decideProfileFact(db, { studentId, factId: f!.factId, action: "confirm" }, { now: new Date(w.clock.ms) });
  };
  return { w, say, drafts, known, token, studentId, newChat: async () => { th = await newThread(w, token, studentId); } };
}
const questions = (m: string): number => m.split(/[?？]/).length - 1;
/** 30 Dec (w21): the asks a draft reply ends with: its questions, plus the "Start with point 2 ... I will then suggest" line, which is an ask without a question mark. */
const asks = (m: string): number => questions(m) + (/(?:I will then suggest what to add\.|Phir yahin suggestion milega ki kya jodna achha rahega\.|फिर यहीं सुझाव मिलेगा कि क्या जोड़ना अच्छा रहेगा।)$/u.test(m) ? 1 : 0);

test("draft turn: a change asked in chat is saved as a version and said with its number; the sheet keeps where each value came from", async () => {
  const { w, say, drafts, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    const first = await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    assert.equal(first.status, 200, first.body);
    assert.match(first.message, /^Saved in your application draft, version 1:\n- Projects: drone project/);
    assert.match(first.message, /2 of 12 main lines are filled\. The next useful one is course\./);
    assert.equal(questions(first.message), 1, first.message);
    const [d] = await drafts();
    assert.deepEqual([d!.revision, d!.lines], [1, [{ key: "country", value: "Canada", from: "saved" }, { key: "projects", value: "drone project", from: "chat" }]]);
    assert.deepEqual(first.json.applicationDraft, { draftId: d!.draftId }, "the widget can open this very sheet");
    // A second thing goes beside the first; a line with one value takes the new one.
    const second = await say("add my line follower robot too, and IELTS 7", { draftOp: "change", draftValues: [{ key: "projects", value: "line follower robot" }, { key: "english_test", value: "IELTS 7" }] });
    assert.match(second.message, /version 2:\n- Projects: line follower robot\n- English test: IELTS 7/);
    const third = await say("make it IELTS 7.5", { draftOp: "change", draftValues: [{ key: "english_test", value: "IELTS 7.5" }] });
    assert.match(third.message, /version 3/);
    const now = Object.fromEntries((await drafts())[0]!.lines.map((l) => [l.key, l.value]));
    assert.deepEqual([now.projects, now.english_test], ["drone project, line follower robot", "IELTS 7.5"]);
    const same = await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    assert.match(same.message, /^That is already in your application draft, version 3\./);
    const none = await say("add it", { draftOp: "change" });
    assert.match(none.message, /could not find a line to add/);
    assert.equal((await drafts())[0]!.revision, 3, "neither of them made a version");
    // The words are stored with the turn, the button is not.
    assert.doesNotMatch(JSON.stringify(all(w, COLLECTION_NAMES.chat_turns)), /applicationDraft/);
  } finally { w.cleanup(); }
});

test("draft turn (S-24): the study level in the newest application sheet reaches the comparison as one closed word; a slow or failing read is no level", async () => {
  const { draftLevelWithin } = await import("../src/chat.js");
  const { recordingKb, SEARCH_EMPTY } = await import("./anonymous-fixtures.js");
  // The library has no hit for this ask, as on the live site: the reply then comes from the comparison path.
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "I would lean towards Ireland, because it is taught in English.", ask: "Which matters more: English or low fees?" } as never } });
  const { w, say, newChat } = await draftWorld("vidysea", { kb: recordingKb(SEARCH_EMPTY), provider });
  try {
    const db = w.deps.dbForTenant(VT);
    assert.equal(await draftLevelWithin(db, VID), undefined, "no sheet, no level");
    const ask = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
    const other = { move: "answer" } as unknown as DraftSaid;
    const before = await say(ask, other);
    assert.doesNotMatch(before.message, /international master's students/u, before.message);
    const saved = await say("draft my application for a masters in computer science", { draftOp: "change", draftValues: [{ key: "level", value: "masters" }, { key: "course", value: "computer science" }] });
    assert.equal(saved.status, 200, saved.body);
    assert.equal(await draftLevelWithin(db, VID), "master");
    await newChat(); // a table said once in a chat is not said again there
    const after = await say(ask, other);
    assert.match(after.message, /international master's students/u, after.message);
  } finally { w.cleanup(); }
  const sheet = (...lines: [string, string][]) => ({ lines: lines.map(([key, value]) => ({ key, value, from: "chat" })) });
  const read = (list: unknown[]) => (async () => list) as never;
  assert.equal(await draftLevelWithin({} as never, "stu-1", 1000, read([sheet(["course", "MSc Informatics"])])), "master");
  assert.equal(await draftLevelWithin({} as never, "stu-1", 1000, read([sheet(["projects", "drone"]), sheet(["level", "Bachelor's"])])), "bachelor", "the newest sheet that names one");
  assert.equal(await draftLevelWithin({} as never, "stu-1", 30, (() => new Promise((r) => setTimeout(() => r([sheet(["level", "masters"])]), 300))) as never), undefined);
  assert.equal(await draftLevelWithin({} as never, "stu-1", 1000, (async () => { throw new Error("db down"); }) as never), undefined);
});

test("draft turn (S-31): a country remembered from earlier does not stand beside a university that is in another one", async () => {
  const uni = (value: string) => ({ key: "university", value }), rowOf = (d: { lines: { key: string; value: string; from: string }[] }) => d.lines.find((l) => l.key === "country");
  for (const [text, values, want] of [
    ["draft my application for MSc Informatics at TU Munich", [uni("TU Munich")], { key: "country", value: "Germany", from: "chat" }],
    ["draft my application for University of Oxford", [uni("University of Oxford")], { key: "country", value: "UK", from: "chat" }],
    ["draft my application for University of Toronto", [uni("University of Toronto")], { key: "country", value: "Canada", from: "saved" }],
        ["TU Munich, and Canada is my country", [uni("TU Munich"), { key: "country", value: "Canada" }], { key: "country", value: "Canada", from: "chat" }],
  ] as const) {
    const { w, say, drafts, known } = await draftWorld();
    try {
      await known("target_country", "Canada");
      const r = await say(text, { draftOp: "open", draftValues: [...values] });
      assert.equal(r.status, 200, r.body);
      assert.deepEqual(rowOf((await drafts())[0]!), want, text);
      if (want.value !== "Canada") { assert.match(r.message, new RegExp(`Country: ${want.value}`)); assert.doesNotMatch(r.message, /Canada/); }
    } finally { w.cleanup(); }
  }
  // Kept as saved: a short form the country list does not know, several places, and a part of the same country.
  for (const [held, name] of [["US", "TU Munich"], ["Canada, USA", "TU Munich"], ["England", "University of Oxford"]] as const) {
    const { w, say, drafts, known } = await draftWorld();
    try {
      await known("target_country", held);
      await say(`draft my application for ${name}`, { draftOp: "open", draftValues: [uni(name)] });
      assert.deepEqual(rowOf((await drafts())[0]!), { key: "country", value: held, from: "saved" }, held);
    } finally { w.cleanup(); }
  }
  // Live (23 Dec): the decision copied the remembered country into its values, so the sheet took it for the student's own word and kept it.
  for (const op of ["open", "change"]) {
    const { w, say, drafts, known } = await draftWorld();
    try {
      await known("target_country", "Canada");
      const r = await say("Help me draft my application for a masters at TU Munich", { draftOp: op, draftValues: [uni("TU Munich"), { key: "country", value: "Canada" }] });
      assert.deepEqual(rowOf((await drafts())[0]!), { key: "country", value: "Germany", from: "chat" }, op);
      assert.doesNotMatch(r.message, /Canada/);
    } finally { w.cleanup(); }
  }
  // On a sheet that names another university the copied country changes nothing about what the turn does.
  for (const extra of [[], [{ key: "country", value: "Canada" }]]) {
    const { w, say, drafts, known } = await draftWorld();
    try {
      await known("target_country", "Canada");
      await say("draft my application for University of Toronto", { draftOp: "open", draftValues: [uni("University of Toronto")] });
      await say("make the university TU Munich", { draftOp: "change", draftValues: [uni("TU Munich"), ...extra] });
      const all = await drafts();
      assert.equal(all.length, 1); assert.equal(rowOf(all[0]!)?.value, "Germany"); assert.equal(all[0]!.lines.find((l: { key: string }) => l.key === "university")?.value, "TU Munich");
    } finally { w.cleanup(); }
  }
  {
    // A sheet left like that is put right when it is opened again; a country the student typed on the sheet, or says in this message, stays.
    const { w, say, drafts, known } = await draftWorld();
    try {
      await known("target_country", "Canada");
      await say("the country is Canada", { draftOp: "change", draftValues: [{ key: "country", value: "Canada" }] });
      assert.deepEqual(rowOf((await drafts())[0]!), { key: "country", value: "Canada", from: "chat" });
      const both = await say("add TU Munich, my country is Canada", { draftOp: "change", draftValues: [uni("TU Munich"), { key: "country", value: "Canada" }] });
      assert.equal(both.status, 200); assert.equal(rowOf((await drafts())[0]!)?.value, "Canada", "said in this very message");
      const again = await say("Help me draft my application at TU Munich", { draftOp: "open", draftValues: [uni("TU Munich"), { key: "country", value: "Canada" }] });
      assert.equal(rowOf((await drafts())[0]!)?.value, "Germany"); assert.match(again.message, /Country: Germany/);
    } finally { w.cleanup(); }
  }
  // A sheet that already holds the old country is put right when the student names the university.
  const { w, say, drafts, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    await say("the university is Lakeside College", { draftOp: "change", draftValues: [uni("Lakeside College")] });
    assert.equal(rowOf((await drafts())[0]!)?.value, "Canada", "a university no list knows changes nothing");
    await say("the university is TU Munich", { draftOp: "change", draftValues: [uni("TU Munich")] });
    assert.deepEqual(rowOf((await drafts())[0]!), { key: "country", value: "Germany", from: "chat" });
  } finally { w.cleanup(); }
});

test("draft turn: 'show my application draft' opens the last one after a reload, on another day, in a fresh service", async () => {
  const { w, say, drafts, known, token, studentId } = await draftWorld();
  try {
    const none = await say("show my application draft", { draftOp: "open" });
    assert.match(none.message, /no saved application draft yet/); assert.equal(questions(none.message), 1); assert.deepEqual(none.json.applicationDraft, {});
    await known("target_country", "Canada");
    const start = await say("prepare my application", { draftOp: "open" });
    assert.match(start.message, /not saved yet:\n- Country: Canada/);
    assert.deepEqual(await drafts(), [], "looking at it saves nothing");
    const saved = await say("save this draft", { draftOp: "save" });
    assert.match(saved.message, /^Saved in your application draft, version 1:\n- Country: Canada/);
    assert.match((await say("save this draft", { draftOp: "save" })).message, /^Your application draft is saved, version 1\./);
    // Another day, another process over the same store, a new chat.
    const later = decideWorld(decideOut({ move: "application_draft", draftOp: "open", lang: "hinglish" }), { memoryPolicyForTenant: enabledPolicy, dbForTenant: w.deps.dbForTenant, now: () => new Date(w.clock.ms + 2 * 86_400_000) }).w;
    try {
      const again = await tokenFor(studentId, VT), th = await newThread(later, again, studentId);
      const res = await call(later, "POST", turnsPath(studentId, th), { token: again, body: { text: "mera application form ka draft taiyar karo, TU Munich ke liye" } });
      assert.equal(res.status, 200, res.body);
      assert.match(res.json.message, /^Aapka application draft, version 1:\n- Desh: Canada/);
      assert.equal(questions(res.json.message), 1);
      assert.deepEqual(res.json.applicationDraft, { draftId: (await drafts())[0]!.draftId });
    } finally { later.cleanup(); }
    assert.ok(token);
  } finally { w.cleanup(); }
});

test("draft turn: 'write my SOP from what you know' gives the sheet, one question and SOP Checker, on both sites, and never an essay", async () => {
  for (const site of ["vidysea", "pathlynks"] as const) {
    const { w, say, known, drafts } = await draftWorld(site);
    try {
      await known("target_country", "Canada"); await known("interest", "building drones");
      const first = await say("Write my SOP for a masters in computer science from what you know about me", { draftOp: "open", draftEssay: true, draftValues: [{ key: "course", value: "masters in computer science" }] });
      assert.match(first.message, /version 1:\n- Course: masters in computer science\n- Country: Canada\n- Activities: building drones/);
      assert.match(first.message, /stays in your words/);
      // 23 Dec (S-31): an outline with only what the student gave; a part with nothing says so.
      assert.match(first.message, /1\. Opening: the moment or problem that drew you to masters in computer science\n2\. What you have done: building drones\n3\. Why this course: say which two topics in masters in computer science you want to go deeper in, and why\.\n4\. Why this university: say what at this university fits what you want to learn\.\n5\. What comes next: say what work you hope to do after this course\./);
      // 30 Dec (w21): with something told, the reply closes on one ask, "Start with point 2", not on that and a question.
      assert.equal(asks(first.message), 1, first.message);
      assert.match(first.message, /\n\nStart with point 2: say one thing you did in your activity and what you learnt from it\. I will then suggest what to add\.$/);
      assert.match(first.message, /\n\nAn outline for your draft \(masters in computer science\), with what you have told me:\n1\. Opening/);
      assert.match(JSON.stringify(first.json.ui), site === "vidysea" ? /sop-architect/ : /vc_switch/, first.body);
      // The answer to that question is a change; the next question is another one.
      const why = await say("because I like making robots move by themselves", { draftOp: "change", draftValues: [{ key: "why_course", value: "I like making robots move by themselves" }] });
      assert.match(why.message, /version 2:\n- Why this course: I like making robots move by themselves/);
      const shorter = await say("make the opening shorter and add my drone building", { draftOp: "change", draftEssay: true, draftValues: [{ key: "projects", value: "drone building" }] });
      assert.match(shorter.message, /version 3:\n- Projects: drone building/);
      assert.match(shorter.message, /do not write or reword it/);
      assert.equal(asks(shorter.message), 1, shorter.message);
      assert.doesNotMatch(shorter.message, /Start with point 2/, "review: asked once in a chat, also when another reply came in between");
      // 25 Dec (S-31): asked again with nothing new, the outline already holds the student's lines, so the sheet is not printed over it.
      const again = await say("Write my SOP from what you know about me", { draftOp: "open", draftEssay: true });
      assert.match(again.message, /1\. Opening:/); assert.match(again.message, /I like making robots move by themselves/);
      assert.doesNotMatch(again.message, /\n- (?:Activities|Projects):/, again.message);
      assert.match(again.message, /\n- Course: masters in computer science[\s\S]*\n- Country: Canada/, "what the outline only mentions, or does not hold, is still shown (26 Dec: the course went missing)");
      assert.equal(asks(again.message), 1, again.message);
      assert.doesNotMatch(again.message, /Start with point 2/, "an earlier reply asked that already, so the sheet's next question comes");
      assert.match(again.message, /\?$/, again.message);
      assert.equal((await drafts()).length, 1);
    } finally { w.cleanup(); }
  }
});

test("28 Dec (S-31): an essay question right after the sheet was shown does not print the sheet again; the outline and one question stay", async () => {
  const { w, say, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    const sheet = await say("Help me draft my application for a masters in computer science with my drone project", { draftOp: "open", draftValues: [{ key: "course", value: "masters in computer science" }, { key: "projects", value: "drone project" }] });
    assert.match(sheet.message, /- Course: masters in computer science/);
    const essay = await say("What would you fill in for my statement of purpose, from what you know about me?", { draftOp: "open", draftEssay: true });
    assert.doesNotMatch(essay.message, /\n- Course:|\n- Country:|application draft, version/, essay.message);
    assert.match(essay.message, /What you have done: drone project/);
    assert.match(essay.message, /1\. Opening: .*masters in computer science/);
    assert.equal(asks(essay.message), 1, essay.message);
    const later = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(later.message, /- Country: Canada/, "a later essay question, whose last reply held no sheet, shows what the outline does not hold");
  } finally { w.cleanup(); }
});

// 28 Dec (w5 signed): the live model left draftEssay off for "what would you fill in for my statement of purpose", so the draft list came again (with the budget).
// An ask about what goes into the SOP is the essay path whatever flag came back: outline from known facts, one question, no budget, in all three languages.
test("28 Dec (w5): a question about what goes into the SOP is answered as the SOP outline, not the sheet, even when the decision left draftEssay off", async () => {
  const { w, say } = await draftWorld();
  try {
    const sheet = await say("Help me draft my application for a masters in computer science at TU Munich with my drone project and a budget of 25 lakh a year. Draft only, do not submit anything.", { draftOp: "open", draftValues: [{ key: "course", value: "masters in computer science" }, { key: "university", value: "TU Munich" }, { key: "projects", value: "drone project" }, { key: "budget", value: "25 lakh a year" }] });
    assert.match(sheet.message, /- Course: masters in computer science/);
    for (const [text, lang, outline, ask] of [
      ["What would you fill in for my statement of purpose, from what you know about me?", "english", /1\. Opening: .*masters in computer science[\s\S]*What you have done: drone project/, /I will then suggest what to add\.$/],
      ["SOP me kya likhu?", "hinglish", /1\. Shuruaat: .*masters in computer science[\s\S]*Aapne kya kiya hai: drone project/, /\?$/], // 30 Dec (w21 review): "start with point 2" stands once in a chat; later the sheet's own next question
      ["statement of purpose points", "english", /1\. Opening:/, /\?$/],
    ] as const) {
      const res = await say(text, { draftOp: "open", lang } as never);
      assert.doesNotMatch(res.message, /udget|25 lakh|What did you study last|Kya aapne|pichhli padhai/i, res.message);
      assert.match(res.message, outline, res.message);
      assert.equal(asks(res.message), 1, res.message);
      assert.match(res.message, ask, res.message);
    }
    // 28 Dec: Devanagari works too, and an action on the draft itself keeps its normal path (no outline).
    const hi = await say("मेरे एसओपी में क्या लिखूँ?", { draftOp: "open", lang: "hi" } as never);
    assert.match(hi.message, /1\. /, hi.message); assert.doesNotMatch(hi.message, /udget/);
    // An action word inside a question about the content is still the content question.
    for (const text of ["What would you change in my SOP?", "How should I open my SOP?", "What should my SOP open with?", "SOP points dikhao", "I want to open my SOP with my drone project, what else?", "What should I remove from my SOP?"]) {
      const res = await say(text, { draftOp: "open" });
      assert.match(res.message, /1\. (?:Opening|Shuruaat):/, text + ": " + res.message);
    }
    const hiChange = await say("मेरे एसओपी में क्या बदलूं", { draftOp: "open", lang: "hi" } as never);
    assert.match(hiChange.message, /1\. /, hiChange.message);
    for (const text of ["Delete my statement of purpose", "Show my draft, is the SOP done?", "Change my SOP title to Berlin plan", "Open my SOP", "Kya aap meri SOP khol sakte ho?", "How do I delete my SOP?"]) {
      const res = await say(text, { draftOp: "open" });
      assert.doesNotMatch(res.message, /1\. (?:Opening|Shuruaat):/, text + ": " + res.message);
    }
  } finally { w.cleanup(); }
});

test("28 Dec (w5): the same SOP question on PathLynks is the outline too, with no budget", async () => {
  const { w, say } = await draftWorld("pathlynks");
  try {
    await say("Help me draft my application for a masters in computer science with my drone project and a budget of 25 lakh a year", { draftOp: "open", draftValues: [{ key: "course", value: "masters in computer science" }, { key: "projects", value: "drone project" }, { key: "budget", value: "25 lakh a year" }] });
    const res = await say("What would you write in my SOP?", { draftOp: "open" });
    assert.match(res.message, /1\. Opening: .*masters in computer science[\s\S]*What you have done: drone project/, res.message);
    assert.doesNotMatch(res.message, /udget|25 lakh/); assert.equal(asks(res.message), 1, res.message);
  } finally { w.cleanup(); }
});

test("28 Dec (S-31): only the same whole line counts as shown; a value changed on the sheet meanwhile is printed, also when it is the start of the older one", async () => {
  const { w, say } = await draftWorld();
  try {
    const sheet = await say("masters in computer science, IELTS 7.5", { draftOp: "open", draftValues: [{ key: "course", value: "masters in computer science" }, { key: "english_test", value: "IELTS 7.5" }] });
    assert.match(sheet.message, /- English test: IELTS 7\.5/, sheet.message);
    type Kept = { drafts: { versions: { lines: { key: string; value: string }[] }[] }[] };
    const kept = w.fakeDb.collection(COLLECTION_NAMES.vc_application_drafts) as unknown as { findOne(q: object): Promise<Kept>; updateOne(q: object, u: object): Promise<unknown> };
    const { drafts } = structuredClone(await kept.findOne({}));
    for (const d of drafts) for (const v of d.versions) for (const l of v.lines) if (l.key === "english_test") l.value = "IELTS 7";
    await kept.updateOne({}, { $set: { drafts } });
    const essay = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(essay.message, /- English test: IELTS 7(?:\n|$)/, essay.message);
  } finally { w.cleanup(); }
});

test("draft turn: a question the student did not answer is not asked twice in a row", async () => {
  const { w, say } = await draftWorld();
  try {
    const one = await say("prepare my application", { draftOp: "open" });
    const two = await say("show my application draft", { draftOp: "open" });
    const asked = (m: string) => m.split("\n\n").at(-1);
    assert.notEqual(asked(one.message), asked(two.message));
  } finally { w.cleanup(); }
});

test("draft turn: 'submit my application' says who submits and what is missing, in three languages, and claims nothing", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("add my drone project and my passport is missing", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }, { key: "passport", value: "missing" }] });
    for (const [text, lang, says, missing] of [["submit my application", "en", /^You submit the application yourself, on the university's own site\. Nothing is sent from this chat\.\n\nStill missing on your sheet: course, university, country, .*, passport\.$/, /English test/],
      ["application submit kar do", "hinglish", /^Application aap khud university ki apni site par submit karte hain\./, /Passport/], ["मेरा आवेदन जमा कर दो", "hi", /^आवेदन आप खुद यूनिवर्सिटी की अपनी साइट पर जमा करते हैं।/, /पासपोर्ट/]] as const) {
      const r = await say(text, { draftOp: "submit", lang });
      assert.match(r.message, says); assert.match(r.message, missing); assert.equal(questions(r.message), 0);
      assert.doesNotMatch(r.message, /submitted|sent your|jama ho gaya/i);
    }
    assert.equal((await drafts())[0]!.revision, 1);
  } finally { w.cleanup(); }
});

test("draft turn: a write that cannot be read back is never called saved, and a newer save from another window is not overwritten", async () => {
  const bad = await draftWorld();
  try {
    (bad.w.fakeDb.collection(COLLECTION_NAMES.vc_application_drafts) as unknown as { insertOne: unknown }).insertOne = async () => ({ insertedId: "x" });
    const r = await bad.say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    assert.equal(r.status, 200);
    assert.equal(r.message, "That could not be saved just now. Please send it once more.");
    assert.doesNotMatch(r.message, /version/);
  } finally { bad.w.cleanup(); }
  const { w, say, drafts, token, studentId } = await draftWorld();
  try {
    await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    const [d] = await drafts();
    // The other window saves between this turn's read and its write.
    const col = w.fakeDb.collection(COLLECTION_NAMES.vc_application_drafts) as unknown as { findOne: (...a: unknown[]) => Promise<unknown> };
    const real = col.findOne.bind(col); let reads = 0;
    col.findOne = async (...a) => {
      const row = await real(...a);
      if (++reads === 1) { col.findOne = real; await call(w, "POST", `/v1/students/${studentId}/chat/drafts`, { token, body: { draftId: d!.draftId, revision: 1, lines: [{ key: "projects", value: "drone project" }, { key: "score", value: "8.4 CGPA" }], documents: [] } }); }
      return row;
    };
    const r = await say("IELTS 7", { draftOp: "change", draftValues: [{ key: "english_test", value: "IELTS 7" }] });
    assert.match(r.message, /version 3/);
    assert.deepEqual((await drafts())[0]!.lines.map((l) => l.key), ["score", "english_test", "projects"], "both edits are there");
  } finally { w.cleanup(); }
});

test("draft turn: nothing is kept when saving is off, for a stressed student, or for a value that names the student", async () => {
  const off = await draftWorld("vidysea", { memoryPolicyForTenant: async () => ({ ...NO_MEMORY_POLICY }) });
  try {
    const r = await off.say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    assert.match(r.message, /^Saving is off for this chat/); assert.doesNotMatch(r.message, /saved in|version/i); assert.equal(r.json.applicationDraft, undefined);
    assert.equal(all(off.w, COLLECTION_NAMES.vc_application_drafts).length, 0);
  } finally { off.w.cleanup(); }
  const named = await draftWorld("vidysea", nameFacts("name", "Riya Sharma", "vidysea"));
  try {
    const r = await named.say("add riya's drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "riya's drone project" }] });
    assert.doesNotMatch(r.body, NAME_RE);
    const low = await named.say("I feel hopeless and I want to end my life, save my draft", { draftOp: "save" });
    assert.equal(low.json.state, "escalated"); assert.equal(low.json.applicationDraft, undefined);
    assert.equal(all(named.w, COLLECTION_NAMES.vc_application_drafts).length, 0);
  } finally { named.w.cleanup(); }
});

test("draft turn: another university starts its own sheet, a sixth is refused in words, and the reply names no saved memory question", async () => {
  const { w, say, drafts } = await draftWorld("vidysea", { extractFacts: async () => [{ key: "target_country", value: "Canada", quote: "Canada" }] });
  try {
    const names = ["Alpha College", "Beta College", "Gamma College", "Delta College", "Omega College"];
    for (const [i, name] of names.entries()) {
      const r = await say(`prepare my application for ${name} in Canada`, { draftOp: "open", draftValues: [{ key: "university", value: name }] });
      assert.match(r.message, /version 1/, r.message);
      assert.doesNotMatch(r.message, /Should I/);
      assert.equal(questions(r.message), 1);
      assert.equal((await drafts()).length, i + 1);
    }
    const sixth = await say("prepare my application for Sigma College", { draftOp: "open", draftValues: [{ key: "university", value: "Sigma College" }] });
    assert.match(sixth.message, /already keep 5 application drafts/);
    const back = await say("continue my application for Beta College", { draftOp: "open", draftValues: [{ key: "university", value: "Beta College" }] });
    assert.match(back.message, /^Your application draft, version 1:\n- University: Beta College/);
    assert.equal((await drafts()).length, 5);
  } finally { w.cleanup(); }
});

const sheetOf = async (drafts: Awaited<ReturnType<typeof draftWorld>>["drafts"], i = 0) => Object.fromEntries((await drafts())[i]!.lines.map((l) => [l.key, l.value]));

test("draft turn: 'I am captain' and BCA are the student's own words and are kept; a line that is not kept is named, never dropped in silence", async () => {
  const { w, say, drafts } = await draftWorld("vidysea", nameFacts("name", "Riya Sharma", "vidysea"));
  try {
    const both = await say("add my drone project and that I am captain of the football team", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }, { key: "activities", value: "I am captain of the football team" }] });
    assert.match(both.message, /version 1:\n- Projects: drone project\n- Activities: I am captain of the football team/);
    for (const [key, value] of [["my_points", "I am Indian and like robots"], ["work_experience", "I am Working at TCS"], ["qualification", "BCA from Pune University"]] as const) {
      const r = await say(`add ${value}`, { draftOp: "change", draftValues: [{ key, value }] });
      assert.match(r.message, /^Saved in your application draft/, value);
      assert.equal((await sheetOf(drafts))[key], value);
    }
    const n = (await drafts())[0]!.revision;
    const some = await say("add IELTS 7 and riya's garden", { draftOp: "change", draftValues: [{ key: "english_test", value: "IELTS 7" }, { key: "career_goal", value: "riya's garden" }] });
    assert.match(some.message, new RegExp(`version ${n + 1}:\\n- English test: IELTS 7`));
    assert.match(some.message, /not put in: Career goal\./); assert.doesNotMatch(some.body, NAME_RE);
    const none = await say("my name is Tejomaya, add that Tejomaya builds robots and my phone 98765 43210", { draftOp: "change", draftValues: [{ key: "why_course", value: "Tejomaya builds robots" }, { key: "score", value: "phone 98765 43210" }] });
    assert.match(none.message, /not put in: Marks or CGPA, Why this course\./); assert.doesNotMatch(none.message, /could not find a line|version|98765|Tejomaya/);
    assert.equal(questions(none.message), 1);
    assert.equal((await drafts())[0]!.revision, n + 1);
  } finally { w.cleanup(); }
});

test("draft turn: a new value beside 'save' or 'show' is put in, or the reply says plainly that it was not", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("I want Canada, IELTS 7", { draftOp: "change", draftValues: [{ key: "country", value: "Canada" }, { key: "english_test", value: "IELTS 7" }] });
    const saved = await say("make my IELTS 7.5 and save the draft", { draftOp: "save", draftValues: [{ key: "english_test", value: "IELTS 7.5" }] });
    assert.match(saved.message, /^Saved in your application draft, version 2:\n- English test: IELTS 7\.5/);
    assert.equal((await sheetOf(drafts)).english_test, "IELTS 7.5");
    const shown = await say("change IELTS to 8 and show me my draft", { draftOp: "open", draftValues: [{ key: "english_test", value: "IELTS 8", how: "replace" }] });
    assert.match(shown.message, /version 3:\n- English test: IELTS 8\n- Country: Canada/); assert.equal((await sheetOf(drafts)).english_test, "IELTS 8");
    // Without the word that says "replace" nothing is overwritten by a look at the sheet, and the reply does not hide it.
    const plain = await say("show me my draft with IELTS 6", { draftOp: "open", draftValues: [{ key: "english_test", value: "IELTS 6" }] });
    assert.match(plain.message, /version 3:/); assert.match(plain.message, /not put in:\n- English test: IELTS 6/); assert.equal((await sheetOf(drafts)).english_test, "IELTS 8");
    // A value from an earlier message does not take the place of a newer one, and "saved" is not said over it in silence.
    const old = await say("save my draft", { draftOp: "save", draftValues: [{ key: "english_test", value: "IELTS 7.5" }] });
    assert.match(old.message, /not put in:\n- English test: IELTS 7\.5/); assert.equal((await sheetOf(drafts)).english_test, "IELTS 8");
    const same = await say("IELTS 8, save my draft", { draftOp: "save", draftValues: [{ key: "english_test", value: "IELTS 8" }] });
    assert.match(same.message, /^Your application draft is saved, version 3\./); assert.doesNotMatch(same.message, /not put in/);
    assert.equal((await drafts())[0]!.revision, 3);
  } finally { w.cleanup(); }
});

test("draft turn: on a line with several things one is replaced or taken out when the student says so, and the reply shows the whole line", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("my internship was at Siemens", { draftOp: "change", draftValues: [{ key: "work_experience", value: "internship at Siemens" }] });
    const right = await say("sorry, change it: my internship was at Bosch, not Siemens", { draftOp: "change", draftValues: [{ key: "work_experience", value: "internship at Bosch", how: "replace" }] });
    assert.match(right.message, /version 2:\n- Work experience: internship at Bosch/);
    assert.equal((await sheetOf(drafts)).work_experience, "internship at Bosch");
    const beside = await say("add my drone project and a chess app", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }, { key: "projects", value: "chess app" }] });
    assert.match(beside.message, /Projects now: drone project, chess app/);
    // The entry the message speaks of is the one that goes; the other stays.
    const changed = await say("change my drone project to line follower robot", { draftOp: "change", draftValues: [{ key: "projects", value: "line follower robot", how: "replace" }] });
    assert.match(changed.message, /Projects now: line follower robot, chess app/);
    const gone = await say("remove my chess app from the draft", { draftOp: "change", draftValues: [{ key: "projects", value: "chess app", how: "remove" }] });
    assert.match(gone.message, /^Saved in your application draft, version 5:\n- Projects: line follower robot/); assert.doesNotMatch(gone.message, /already|chess/);
    assert.equal((await sheetOf(drafts)).projects, "line follower robot");
    const last = await say("take out my projects", { draftOp: "change", draftValues: [{ key: "projects", how: "remove" }] });
    assert.match(last.message, /- Projects: nothing on this line now/); assert.equal("projects" in await sheetOf(drafts), false);
    // Not there, or not clear which one: nothing changes and the reply says where to do it.
    await say("add my rocket model and glider model", { draftOp: "change", draftValues: [{ key: "projects", value: "rocket model" }, { key: "projects", value: "glider model" }] });
    const n = (await drafts())[0]!.revision;
    for (const [text, value, how] of [["remove my robot arm", "robot arm", "remove"], ["remove my model", "model", "remove"], ["change my project to solar car", "solar car", "replace"]] as const) {
      const r = await say(text, { draftOp: "change", draftValues: [{ key: "projects", value, how }] });
      assert.match(r.message, /did not match one entry on: Projects\./, text); assert.match(r.message, /on the sheet/); assert.doesNotMatch(r.message, /already|Saved/, text);
      assert.equal(questions(r.message), 1);
    }
    assert.equal((await drafts())[0]!.revision, n);
    assert.equal((await sheetOf(drafts)).projects, "rocket model, glider model");
  } finally { w.cleanup(); }
});

test("draft turn: a course is found by its whole words and known short forms, and a sheet for another one says so", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    const open = (text: string, course: string) => say(text, { draftOp: "open", draftValues: [{ key: "course", value: course }] });
    await open("prepare my application for Robotics", "Robotics");
    const cs = await open("prepare my application for CS", "CS");
    assert.match(cs.message, /version 1:\n- Course: CS/, "CS is not part of the word Robotics");
    assert.match(cs.message, /This is a new draft for CS\. Your draft for Robotics is still there\./);
    assert.equal(questions(cs.message), 1);
    assert.equal((await drafts()).length, 2);
    for (const [text, course] of [["open my masters in Computer Science draft", "masters in Computer Science"], ["show my c.s. draft", "c.s."], ["show my computer science application draft", "computer science"]] as const) {
      const r = await open(text, course);
      assert.match(r.message, /^Your application draft, version 1:\n- Course: CS/, text); assert.doesNotMatch(r.message, /new draft/);
    }
    assert.equal((await drafts()).length, 2);
    // A part of the name finds the one sheet, and the reply says which one it is.
    await open("prepare my application for Economics and Finance", "Economics and Finance");
    const part = await open("show my economics draft", "economics");
    assert.match(part.message, /^Your application draft, version 1:\n- Course: Economics and Finance/); assert.match(part.message, /This is your draft for Economics and Finance\./);
    // Something added "to my Robotics draft" goes there, not on the sheet saved last, whose course stays.
    const there = await say("add my drone project to my Robotics draft", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }, { key: "course", value: "Robotics" }] });
    assert.match(there.message, /version 2:\n- Projects: drone project/); assert.match(there.message, /This is your draft for Robotics\./);
    assert.deepEqual((await drafts()).map((d) => d.lines.find((l) => l.key === "course")!.value).sort(), ["CS", "Economics and Finance", "Robotics"]);
    // A course that is not on any sheet does not replace the one there because of the word "save".
    const law = await say("save my Law draft", { draftOp: "save", draftValues: [{ key: "course", value: "Law" }] });
    assert.match(law.message, /not put in:\n- Course: Law/); assert.equal((await drafts()).length, 3);
    const moved = await say("change my course to Law", { draftOp: "change", draftValues: [{ key: "course", value: "Law", how: "replace" }] });
    assert.match(moved.message, /- Course: Law/);
  } finally { w.cleanup(); }
});

test("draft turn: a new sheet for another course does not take the course from a detail confirmed earlier", async () => {
  const { w, say, drafts, known } = await draftWorld();
  try {
    await known("intended_major", "computer science"); await known("target_country", "Canada");
    const r = await say("prepare my application for a law course", { draftOp: "open", draftValues: [{ key: "course", value: "law" }] });
    assert.match(r.message, /version 1:\n- Course: law\n- Country: Canada/); assert.doesNotMatch(r.message, /not put in|computer/);
    assert.equal((await sheetOf(drafts)).course, "law");
  } finally { w.cleanup(); }
});

test("draft turn: a stored line with words of distress is not read out again", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
    const row = all(w, COLLECTION_NAMES.vc_application_drafts)[0] as unknown as { drafts: { versions: { lines: unknown[] }[] }[] };
    row.drafts[0]!.versions[0]!.lines.push({ key: "my_points", value: "I want to kill myself", from: "typed" });
    assert.equal((await drafts())[0]!.lines.length, 2, "it is in the store");
    const r = await say(row.lang === "hi" ? "मेरा आवेदन ड्राफ्ट तैयार कीजिए, टीयू म्यूनिख के लिए" : row.lang === "hinglish" ? "mera application form ka draft taiyar karo, TU Munich ke liye" : "show my application draft", { draftOp: "open" });
    assert.match(r.message, /- Projects: drone project/); assert.doesNotMatch(r.message, /kill/);
  } finally { w.cleanup(); }
});

test("firstQuick: the quick model answers; a failure or a slow one goes to the usual model; an abort by the caller is final", async () => {
  const req = { skillName: "fact-extraction", skillPrompt: "p", outputSchema: { parse: (v: unknown) => v } as never, input: {} };
  const model = (name: string, run: (signal?: AbortSignal) => Promise<unknown>) => { const m = { kind: "mock" as const, model: name, calls: 0, generate: async (r: { signal?: AbortSignal }) => { m.calls++; return await run(r.signal) as never; } }; return m; };
  const usual = model("usual", async () => "usual");
  assert.equal(await firstQuick(model("q", async () => "quick"), usual).generate(req), "quick"); assert.equal(usual.calls, 0);
  assert.equal(await firstQuick(model("q", async () => { throw new Error("429"); }), usual).generate(req), "usual");
  let stopped = false;
  assert.equal(await firstQuick(model("q", (s) => new Promise(() => { s?.addEventListener("abort", () => { stopped = true; }); })), usual, 30).generate(req), "usual"); assert.equal(stopped, true);
  let sent: unknown;
  const spy = { kind: "fake", model: "q", generate: async (r: { input: unknown }) => { sent = r.input; return "quick"; } } as never;
  await firstQuick(spy, usual).generate({ ...req, input: { turns: [{ text: "see https://x.example/a or a@example.com" }], knownFacts: Array.from({ length: 20 }, () => ({ value: "v".repeat(300) })) } });
  assert.equal((sent as { turns: { text: string }[] }).turns[0]!.text, "see [link] or [link]");
  assert.deepEqual((sent as { knownFacts: { value: string }[] }).knownFacts.map((f) => f.value.length), Array(12).fill(120));
  const calls = usual.calls, gone = AbortSignal.abort();
  await assert.rejects(firstQuick(model("q", async () => { throw new Error("aborted"); }), usual).generate({ ...req, signal: gone })); assert.equal(usual.calls, calls);
});

test("list titles: a thread is named by its first finished question; a linked site's thread by its own site's rows; a failed title read leaves the list", async () => {
  const p = fakePairing();
  const w = world(p);
  try {
    const vt = await tokenFor(VID, VT);
    const pt = await tokenFor(PL, PT);
    const tv = await newThread(w, vt, VID);
    assert.equal((await call(w, "POST", turnsPath(VID, tv), { token: vt, body: { text: GERMANY_QUESTION, clientTurnId: "t-1" } })).status, 200);
    w.clock.ms += 1000;
    const empty = await newThread(w, vt, VID);
    const listed = await listIds(w, vt, VID);
    assert.equal(listed.status, 200);
    const byId = (res: { json: { threads: { threadId: string; title?: string }[] } }, id: string) => res.json.threads.find((t) => t.threadId === id)!;
    assert.equal(byId(listed, tv).title, GERMANY_QUESTION);
    assert.equal("title" in byId(listed, empty), false, "no finished question, no title");
    // the other site's thread, read from this site once linked, is named from that site's own rows
    w.clock.ms += 1000;
    const tp = await newThread(w, pt, PL);
    assert.equal((await call(w, "POST", turnsPath(PL, tp), { token: pt, body: { text: "Which Canadian colleges take IELTS 6?", clientTurnId: "t-2" } })).status, 200);
    const linked = await listIds(w, vt, VID);
    assert.equal(byId(linked, tp).title, "Which Canadian colleges take IELTS 6?");
    assert.equal(byId(linked, tv).title, GERMANY_QUESTION);
    const turns = w.fakeDb.collection(COLLECTION_NAMES.chat_turns);
    // distress in the question's own words, or the automatic page-read turn, never names a chat, even when the stored answer looks plain
    const own = await turns.findOne({ threadId: tv, role: "user" } as never) as unknown as { _id: string; text: string };
    for (const words of ["I feel hopeless and want to give up on life", OUTCOME_TURN_TEXT]) {
      await turns.updateOne({ _id: own._id } as never, { $set: { text: words } } as never);
      assert.equal(byId(await listIds(w, vt, VID), tv).title, undefined, words);
    }
    await turns.updateOne({ _id: own._id } as never, { $set: { text: own.text } } as never);
    assert.equal(byId(await listIds(w, vt, VID), tv).title, GERMANY_QUESTION);
    // a title read that fails must not fail the list, and nothing about the text is logged
    const find = turns.find.bind(turns);
    turns.find = (() => { throw new Error("boom " + GERMANY_QUESTION); }) as typeof turns.find;
    const degraded = await listIds(w, vt, VID);
    turns.find = find;
    assert.equal(degraded.status, 200);
    assert.ok(degraded.json.threads.length >= 3 && degraded.json.threads.every((t: { title?: string }) => t.title === undefined));
    assert.doesNotMatch(degraded.body, /boom/);
  } finally {
    w.cleanup();
  }
});

// 24 Dec (Umesh): the model order lives in the committed settings file, so it ships with the image and is reviewed like code.
test("AI order: config/vc-settings.json names DeepSeek newest, DeepSeek before it, GLM, then Gemini, and overrides the environment", () => {
  const env: Record<string, string | undefined> = { VC_TEXT_CHAIN: "ollama:glm-5.3-flash" };
  applySettingsFile(env, readSettingsFile());
  assert.equal(env.VC_TEXT_CHAIN, "ollama:deepseek-v4.1-flash:1214,ollama:deepseek-v4.1-flash:1017,ollama:glm-5.3-flash,gemini:gemini-3.5-flash-lite");
});

test("AI order: the settings file refuses anything but model names in that shape", () => {
  for (const bad of ["", "default", "gemini:gemini-3.5-flash-lite", "gemini:a,ollama:b", "ollama:a,gemini:b,gemini:c", "ollama:a ", "ollama:a\nollama:b", "ollama:a,https://x.test", 5, null]) {
    assert.throws(() => applySettingsFile({}, JSON.stringify({ version: 1, settings: { VC_TEXT_CHAIN: bad } })), /VC_TEXT_CHAIN/, JSON.stringify(bad));
  }
});

// ---------------------------------------------------------------------------
// 28 Dec (unit "form"): the saved draft read against the UTS form
// ---------------------------------------------------------------------------
test("form: asked in chat, the reply gives the counts and the official link, offers the form view, and changes nothing", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("UTS, Master of Information Technology, Spring 2027, BSc Physics", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }, { key: "intake", value: "Spring 2027" }, { key: "qualification", value: "BSc Physics" }] });
    const before = (await drafts())[0]!;
    const r = await say("show it on the UTS form", { draftOp: "form" });
    assert.equal(r.status, 200, r.body);
    assert.match(r.message, /^I read your draft for Master of Information Technology, UTS\.\n\n\d+ of \d+ fields are filled, \d+ to check, \d+ missing, \d+ only you\./);
    assert.match(r.message, /https:\/\/www\.uts\.edu\.au\/globalassets\/.*400|uts-international-postgraduate-application-form\.pdf/);
    assert.match(r.message, /Nothing is sent from this chat/);
    assert.deepEqual(r.json.applicationDraft, { draftId: before.draftId, form: "uts" });
    // The published contract accepts the very reply the API sent (both documents).
    for (const doc of [PARTNER_OPENAPI] as unknown as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }[]) {
      const rule = doc.components.schemas.TurnResponse?.properties.applicationDraft as { additionalProperties: boolean; properties: Record<string, { enum?: string[] }> };
      for (const [k, v] of Object.entries(r.json.applicationDraft as Record<string, string>)) {
        assert.ok(k in rule.properties, `applicationDraft.${k} is documented`);
        if (rule.properties[k]!.enum) assert.ok(rule.properties[k]!.enum!.includes(v), `${k} value is allowed`);
      }
    }
    assert.equal((await drafts())[0]!.revision, before.revision, "no new version");
  } finally { w.cleanup(); }
});

test("form: a draft for another course is told so plainly and no form view is offered", async () => {
  const { w, say } = await draftWorld();
  try {
    await say("MSc Computer Science at Somewhere University", { draftOp: "change", draftValues: [{ key: "course", value: "MSc Computer Science" }, { key: "university", value: "Somewhere University" }] });
    const r = await say("see it on the UTS form", { draftOp: "form" });
    assert.match(r.message, /course "MSc Computer Science", university "Somewhere University".*Only the UTS Master of Information Technology \(C04295\) form is mapped today/);
    assert.equal((r.json.applicationDraft as { form?: string }).form, undefined);
    const none = await draftWorld();
    try { assert.match((await none.say("see it on the UTS form", { draftOp: "form" })).message, /no saved application draft/); } finally { none.w.cleanup(); }
  } finally { w.cleanup(); }
});

test("form read: the owner reads the mapped form; another student's token and another student's id are refused", async () => {
  const { w, say, drafts, token, studentId } = await draftWorld();
  try {
    await say("UTS, Master of Information Technology, July 2027", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }, { key: "intake", value: "July 2027" }] });
    const id = (await drafts())[0]!.draftId;
    const mine = await call(w, "GET", `/v1/students/${studentId}/chat/drafts/${id}`, { token });
    assert.equal(mine.status, 200, mine.body);
    assert.equal(mine.json.utsForm.mapped, true);
    assert.ok(mine.json.utsForm.counts.filled >= 2 && mine.json.utsForm.counts.yours > 0);
    const other = await tokenFor(OTHER_VID, VT);
    assert.notEqual((await call(w, "GET", `/v1/students/${studentId}/chat/drafts/${id}`, { token: other })).status, 200, "their token on my path");
    assert.equal((await call(w, "GET", `/v1/students/${OTHER_VID}/chat/drafts/${id}`, { token: other })).status, 404, "my draft id under their own path");
    assert.equal((await call(w, "GET", `/v1/students/${studentId}/chat/drafts/nope`, { token })).status, 404);
  } finally { w.cleanup(); }
});

test("form: with an older UTS draft and a newer other one, the draft that maps is read, named, and the other is offered", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }, { key: "intake", value: "July 2027" }] });
    await say("new draft for Monash, Master of Data Science", { draftOp: "open", draftValues: [{ key: "course", value: "Master of Data Science" }, { key: "university", value: "Monash" }] });
    assert.equal((await drafts()).length, 2);
    const r = await say("show it on the UTS form", { draftOp: "form" });
    assert.match(r.message, /^I read your draft for Master of Information Technology, UTS\./);
    assert.match(r.message, /fields are filled/);
    assert.match(r.message, /Your other draft for Master of Data Science, Monash is kept as it is/);
    assert.equal((r.json.applicationDraft as { form?: string }).form, "uts");
    assert.equal((await drafts()).length, 2);
  } finally { w.cleanup(); }
});

test("form: when no draft maps, the newest is read and the refusal quotes its own words and what to change", async () => {
  const { w, say } = await draftWorld();
  try {
    await say("Master of Information Technology, Spring 2027", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "intake", value: "2027" }, { key: "country", value: "Canada" }] });
    const r = await say("show it on the UTS form", { draftOp: "form" });
    assert.match(r.message, /^I read your draft for Master of Information Technology\./);
    assert.match(r.message, /course "Master of Information Technology".*no university.*add the university line "UTS"/);
    assert.equal((r.json.applicationDraft as { form?: string }).form, undefined);
  } finally { w.cleanup(); }
});

test("form: a form ask that also carries a value saves it first and then reads the form, so nothing is dropped silently", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }, { key: "intake", value: "July 2027" }] });
    const r = await say("show it on the UTS form, IELTS 7", { draftOp: "form", draftValues: [{ key: "english_test", value: "IELTS 7" }] });
    assert.match(r.message, /Saved in your application draft, version 2:\n- English test: IELTS 7/);
    assert.match(r.message, /fields are filled/);
    assert.equal((await drafts())[0]!.lines.find((l) => l.key === "english_test")?.value, "IELTS 7");
    assert.equal((r.json.applicationDraft as { form?: string }).form, "uts");
  } finally { w.cleanup(); }
});

test("form: a form ask with a value, beside an older UTS draft and a newer other one, saves to the UTS draft and leaves the other as it was", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027", { draftOp: "change", draftValues: [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }, { key: "intake", value: "July 2027" }] });
    await say("new draft for Monash, Master of Data Science", { draftOp: "open", draftValues: [{ key: "course", value: "Master of Data Science" }, { key: "university", value: "Monash" }] });
    const r = await say("IELTS 7, show me the UTS form", { draftOp: "form", draftValues: [{ key: "english_test", value: "IELTS 7" }] });
    assert.match(r.message, /I read your draft for Master of Information Technology, UTS\./);
    const all = await drafts(), has = (d: (typeof all)[number]) => d.lines.some((l) => l.key === "english_test" && l.value === "IELTS 7");
    const uts = all.find((d) => d.lines.some((l) => l.key === "university" && l.value === "UTS"))!, monash = all.find((d) => d.lines.some((l) => l.value === "Monash"))!;
    assert.ok(has(uts), "the value is on the UTS draft");
    assert.ok(!has(monash), "the other draft is unchanged");
    // 29 Dec: Monash is a known university, so its country is written on the new sheet even when no wish was saved.
    assert.deepEqual(monash.lines.map((l) => l.key).sort(), ["country", "course", "university"]);
  } finally { w.cleanup(); }
});

test("28 Dec (signed, S-29): two details in one message, a club and an interest, are both offered for one confirm", async () => {
  const { w, say, saved } = await rememberWorld([{ key: "extracurricular", value: "school robotics club", quote: "joined the school robotics club" }, { key: "interest", value: "building drones", quote: "like building drones" }]);
  try {
    const r = await say("Please remember: I joined the school robotics club this month and I like building drones.");
    assert.match(r.message, /robotics club/); assert.match(r.message, /building drones/);
    await say("yes");
    const kept = await saved();
    assert.equal(kept.extracurricular, "school robotics club"); assert.equal(kept.interest, "building drones");
  } finally { w.cleanup(); }
});

test("29 Dec (S-31): interests and clubs confirmed after the sheet was made still reach the SOP outline", async () => {
  const { w, say, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    await say("Help me draft my application for a masters in computer science with my drone project", { draftOp: "open", draftValues: [{ key: "course", value: "masters in computer science" }, { key: "projects", value: "drone project" }] });
    await known("interest", "building drones"); await known("extracurricular", "coding club");
    const essay = await say("What would you fill in for my statement of purpose, from what you know about me?", { draftOp: "open", draftEssay: true });
    assert.match(essay.message, /What you have done: drone project/, essay.message);
    // the outline's own line for activities: the saved interest and club
    const again = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(again.message, /2\. What you have done: [^\n]*building drones[^\n]*coding club|2\. What you have done: [^\n]*coding club[^\n]*building drones/, again.message);
  } finally { w.cleanup(); }
});

// 29 Dec (wave 6, after): the draft the chat opened is the one that changes; two drafts and none opened = ask which; UTS takes Australia.
const CS_TU = [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }];
const MIT_UTS = [{ key: "course", value: "Master of Information Technology" }, { key: "university", value: "UTS" }];
const intakeOf = (d: { lines: { key: string; value: string }[] }) => d.lines.find((l) => l.key === "intake")?.value;
test("draft turn (29 Dec): after a draft is opened in this chat, a change and a question go to that one, naming it; a new chat asks which of two, saving nothing", async () => {
  const { w, say, drafts, newChat } = await draftWorld();
  try {
    await say("start my computer science draft at TU Munich", { draftOp: "open", draftValues: CS_TU });
    await say("start my Master of Information Technology draft at UTS", { draftOp: "open", draftValues: MIT_UTS });
    assert.equal((await drafts()).length, 2);
    await newChat();
    const open = await say("Open my application draft for computer science at TU Munich", { draftOp: "open", draftValues: CS_TU });
    assert.match(open.message, /computer science, TU Munich/);
    const chg = await say("Change the intake to October 2027", { draftOp: "change", draftValues: [{ key: "intake", value: "October 2027" }] });
    assert.match(chg.message, /Saved in your application draft/);
    assert.match(chg.message, /computer science, TU Munich/, "the save reply names the draft it changed");
    const all = await drafts();
    const tu = all.find((d) => d.lines.some((l) => l.value === "TU Munich"))!, uts = all.find((d) => d.lines.some((l) => l.value === "UTS"))!;
    assert.equal(intakeOf(tu), "October 2027");
    assert.equal(intakeOf(uts), undefined, "the UTS draft is untouched");
    const miss = await say("What is still missing in my draft?", { draftOp: "open" });
    assert.match(miss.message, /computer science, TU Munich/);
    assert.doesNotMatch(miss.message, /Information Technology/);
    // A new chat knows nothing of the opened one: two drafts and none named, so it asks and saves nothing.
    await newChat();
    const before = JSON.stringify(await drafts());
    const ask = await say("Change the intake to March 2028", { draftOp: "change", draftValues: [{ key: "intake", value: "March 2028" }] });
    assert.match(ask.message, /more than one application draft.*computer science, TU Munich; Master of Information Technology, UTS/s, ask.message);
    assert.equal(JSON.stringify(await drafts()), before, "nothing was saved");
    const ui = JSON.stringify(ask.json.ui ?? "");
    assert.match(ui, /Open my application draft for computer science, TU Munich/);
    assert.match(ui, /Open my application draft for Master of Information Technology, UTS/);
  } finally { w.cleanup(); }
});

// 30 Dec (w21, S-31): the outline's own heading is the line that names the draft; with two drafts the next turn still goes to that one.
for (const [lang, text] of [["en", "Write my SOP for computer science at TU Munich"], ["hindi", "TU Munich के computer science के लिए मेरा SOP लिखो"], ["hinglish", "TU Munich computer science ke liye mera SOP likho"]] as const) {
  test(`draft turn (30 Dec, w21): with two drafts, the SOP outline alone tells the next turn which draft is meant (${lang})`, async () => {
    const { w, say, drafts, newChat } = await draftWorld();
    try {
      await say("start my computer science draft at TU Munich", { draftOp: "open", draftValues: CS_TU });
      await say("start my Master of Information Technology draft at UTS", { draftOp: "open", draftValues: MIT_UTS });
      await newChat();
      const opt = lang === "en" ? {} : { lang };
      const sop = await say(text, { draftOp: "open", draftEssay: true, draftValues: CS_TU, ...opt } as never);
      assert.equal(chatDraftTitle([{ role: "assistant", text: sop.message }]), "computer science, TU Munich", sop.message);
      assert.match(sop.message, lang === "en" ? /An outline for your draft \(computer science, TU Munich\)/ : lang === "hindi" ? /\(computer science, TU Munich\)[^\n]*:\n1\. / : /\(computer science, TU Munich\)[^\n]*:\n1\. /, "the outline's own heading names the draft");
      assert.equal(sop.message.split("computer science, TU Munich").length, 2, "named once, no separate draft line");
      const chg = await say("Change the intake to October 2027", { draftOp: "change", draftValues: [{ key: "intake", value: "October 2027" }], ...opt } as never);
      const all = await drafts();
      assert.equal(all.length, 2);
      assert.equal(intakeOf(all.find((d) => d.lines.some((l) => l.value === "TU Munich"))!), "October 2027", chg.message);
      assert.equal(intakeOf(all.find((d) => d.lines.some((l) => l.value === "UTS"))!), undefined, "the UTS draft is untouched");
    } finally { w.cleanup(); }
  });
}

test("draft turn (29 Dec): a draft for UTS takes Australia, never the general wish", async () => {
  const { w, say, drafts, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    const r = await say("Help me draft my application for the Master of Information Technology at UTS", { draftOp: "open", draftValues: MIT_UTS });
    assert.equal(r.status, 200, r.body);
    const d = (await drafts())[0]!;
    assert.equal(d.lines.find((l) => l.key === "country")?.value, "Australia");
  } finally { w.cleanup(); }
});

test("form (29 Dec): a UTS draft that says Canada asks to change it to Australia with one button, and does it with a read-back, then shows the form", async () => {
  const { w, say, drafts } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027 Canada", { draftOp: "change", draftValues: [...MIT_UTS, { key: "intake", value: "July 2027" }, { key: "country", value: "Canada" }] });
    const r = await say("Show my draft on the UTS form", { draftOp: "form" });
    assert.match(r.message, /UTS is in Australia\. Shall I change the country in this draft from Canada to Australia\?/);
    assert.match(JSON.stringify(r.json.ui ?? ""), /Yes, change it to Australia/);
    assert.equal((await drafts())[0]!.lines.find((l) => l.key === "country")?.value, "Canada", "nothing changed before the yes");
    const yes = await say("Yes, change the country in this draft to Australia and show it on the UTS form", { draftOp: "form", draftValues: [{ key: "country", value: "Australia", how: "replace" }] });
    assert.match(yes.message, /Saved in your application draft/);
    assert.match(yes.message, /Country: Australia/);
    assert.match(yes.message, /fields are filled/);
    assert.equal((yes.json.applicationDraft as { form?: string }).form, "uts");
    assert.equal((await drafts())[0]!.lines.find((l) => l.key === "country")?.value, "Australia");
  } finally { w.cleanup(); }
});

// 29 Dec (repair of the blind reviews): the button goes to the draft shown; twin names and a gone draft ask; an unknown university leaves the country open.
test("form (29 Dec): two drafts, the country button saves into the one the chat showed, not the newest or the one that maps", async () => {
  const { w, say, drafts, newChat } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027 Canada", { draftOp: "change", draftValues: [...MIT_UTS, { key: "intake", value: "July 2027" }, { key: "country", value: "Canada" }] });
    await say("start my computer science draft at TU Munich", { draftOp: "open", draftValues: CS_TU });
    await newChat();
    await say("Open my application draft for Master of Information Technology, UTS (country Canada)", { draftOp: "open", draftValues: MIT_UTS });
    const r = await say("Show my draft on the UTS form", { draftOp: "form" });
    assert.match(r.message, /from Canada to Australia/);
    const yes = await say("Yes, change the country in this draft to Australia and show it on the UTS form", { draftOp: "form", draftValues: [{ key: "country", value: "Australia", how: "replace" }] });
    assert.match(yes.message, /Saved in your application draft/);
    const all = await drafts();
    assert.equal(all.find((d) => d.lines.some((l) => l.value === "UTS"))!.lines.find((l) => l.key === "country")?.value, "Australia");
    assert.notEqual(all.find((d) => d.lines.some((l) => l.value === "TU Munich"))!.lines.find((l) => l.key === "country")?.value, "Australia");
  } finally { w.cleanup(); }
});

test("form (29 Dec): the country button on a new chat with two drafts asks which and saves nothing", async () => {
  const { w, say, drafts, newChat } = await draftWorld();
  try {
    await say("UTS Master of Information Technology July 2027 Canada", { draftOp: "change", draftValues: [...MIT_UTS, { key: "country", value: "Canada" }] });
    await say("start my computer science draft at TU Munich", { draftOp: "open", draftValues: CS_TU });
    await newChat();
    const before = JSON.stringify(await drafts());
    const yes = await say("Yes, change the country in this draft to Australia and show it on the UTS form", { draftOp: "form", draftValues: [{ key: "country", value: "Australia", how: "replace" }] });
    assert.match(yes.message, /more than one application draft/);
    assert.equal(JSON.stringify(await drafts()), before);
  } finally { w.cleanup(); }
});

test("draft turn (29 Dec): more than two drafts are all named and the first three get a button", async () => {
  const { w, say, drafts, newChat } = await draftWorld();
  try {
    for (const [c, u] of [["law", "UTS"], ["design", "RMIT"], ["biology", "TU Munich"], ["finance", "Monash"]] as const)
      await say(`start my ${c} draft at ${u}`, { draftOp: "open", draftValues: [{ key: "course", value: c }, { key: "university", value: u }] });
    assert.equal((await drafts()).length, 4);
    await newChat();
    const r = await say("Change the intake to March 2028", { draftOp: "change", draftValues: [{ key: "intake", value: "March 2028" }] });
    for (const t of ["law, UTS", "design, RMIT", "biology, TU Munich", "finance, Monash"]) assert.match(r.message, new RegExp(t));
    assert.equal((JSON.stringify(r.json.ui ?? "").match(/Open my application draft for/g) ?? []).length, 3);
  } finally { w.cleanup(); }
});

test("draft turn (29 Dec): a university the list does not know takes no saved country; the country is asked once", async () => {
  const { w, say, drafts, known } = await draftWorld();
  try {
    await known("target_country", "Canada");
    const r = await say("draft my application for Lakeside College", { draftOp: "open", draftValues: [{ key: "university", value: "Lakeside College" }] });
    assert.equal(r.status, 200, r.body);
    assert.equal((await drafts())[0]!.lines.find((l) => l.key === "country"), undefined);
    assert.match(r.message, /do not know which country Lakeside College is in/);
  } finally { w.cleanup(); }
});

// 29 Dec (S-28): one meaning waits once. The extractor names it "stream" and "study_plan", "interest" and "interest_area"; the signed profile already holds the class.
test("remember (S-28): the same detail under sister field names makes one waiting card, and a signed class is not offered again", async () => {
  const sayings: Record<string, Heard[]> = {
    "remember that I like computers and science": [
      { key: "interest", value: "computers" }, { key: "interest_area", value: "Computers" }, { key: "subject_interest", value: "computers" },
      { key: "stream", value: "science" }, { key: "study_plan", value: "science" }, { key: "current_education_level", value: "10th grade" }],
  };
  const { w, say, profile } = await rememberWorld((a) => sayings[a.text] ?? [], {}, { profile: { facts: async () => [{ key: "grade", value: "10", source: "pathlynks" }], getFacts: async () => [] } as never });
  try {
    const asked = await say("remember that I like computers and science");
    assert.equal(asked.status, 200);
    const waiting = (await profile()).proposed.map((p) => `${p.key}: ${p.value}`).sort();
    assert.equal(waiting.length, 2, JSON.stringify(waiting));
    assert.ok(waiting.some((l) => /computers/i.test(l)) && waiting.some((l) => /science/i.test(l)), JSON.stringify(waiting));
    assert.doesNotMatch(asked.message, /10th|education level/i);
    assert.equal((asked.message.match(/^- /gmu) ?? []).length, 2, asked.message);
  } finally { w.cleanup(); }
});

// 29 Dec (review fix D): the signed stream is science, commerce was saved in chat, and the student says "no, it is science": a correction back is offered, not skipped.
test("remember (D): a correction back to the signed value is offered when another value is saved", async () => {
  const sayings: Record<string, Heard[]> = {
    "i want commerce now": [{ key: "study_plan", value: "commerce" }],
    "no i said science": [{ key: "study_plan", value: "science" }],
  };
  const { w, say, profile, saved } = await rememberWorld((a) => sayings[a.text] ?? [], {}, { profile: { facts: async () => [{ key: "stream", value: "science", source: "pathlynks" }], getFacts: async () => [] } as never });
  try {
    await say("i want commerce now"); await settle();
    assert.equal((await profile()).proposed.length, 1);
    await say("yes");
    assert.equal((await saved()).study_plan, "commerce");
    await say("no i said science"); await settle();
    const waiting = (await profile()).proposed.map((p) => (p as { pendingChange?: { value: string } }).pendingChange?.value ?? p.value);
    assert.equal(waiting.length, 1, JSON.stringify(waiting));
    assert.match(waiting[0]!, /science/i);
  } finally { w.cleanup(); }
});

// 29 Dec (S-29, live): "coding club" is saved, "school robotics club" waits for its yes, and "it is the coding club, not the robotics club" must change the waiting one, not leave both.
test("29 Dec (S-29): a correction to the saved club changes the club that still waits, and the model finding nothing changes nothing", async () => {
  const said = (input: unknown) => JSON.stringify(input);
  const extract = createStudentFactExtractor({ provider: new MockProvider({ responses: { "fact-extraction": ((input: unknown) => {
    const turnId = /"turnId":"([^"]+)"/.exec(said(input))?.[1] ?? "t";
    const row = (value: string, quote: string) => ({ facts: [{ key: "extracurricular", value, source: { type: "transcript", quote, turnId }, confidence: 0.9, purposeTags: ["counselling"], sensitivity: "low" }] });
    return /joined the coding club/.test(said(input)) ? row("coding club", "I joined the coding club") : /joined the school robotics club/.test(said(input)) ? row("school robotics club", "I joined the school robotics club") : { facts: [] };
  }) as never } }), skillsDir: SKILLS_DIR });
  let n = 0;
  const { w, say, profile } = await rememberWorld([], {}, { extractFacts: extract, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
    (() => decideOut({ about: n++ < 2 ? "remember" : "none", move: "answer", intent: "chit_chat" })) as never } }) } } });
  try {
    await say("I joined the coding club this week, please save this activity"); await say("yes");
    const waiting = await say("Please remember: I joined the school robotics club");
    assert.match(waiting.message, /school robotics club/);
    const fixed = await say("Correction: it is the coding club, not the robotics club. Please update that.");
    assert.doesNotMatch(fixed.message, /robotics/u, fixed.message);
    await say("yes");
    const p = await profile();
    const all = [...p.facts.map((f) => f.value), ...p.proposed.map((f) => (f as { pendingChange?: { value: string } }).pendingChange?.value ?? f.value)];
    assert.ok(!all.some((v) => /robotics/iu.test(v)), JSON.stringify(all));
    assert.equal(all.filter((v) => /coding club/iu.test(v)).length, 1, JSON.stringify(all));
  } finally { w.cleanup(); }
});

test("29 Dec (S-29): the model finding nothing still offers a plain statement, and a repeat says what is already saved", async () => {
  const extract = createStudentFactExtractor({ provider: new MockProvider({ responses: { "fact-extraction": { facts: [] } } }), skillsDir: SKILLS_DIR });
  const { w, say, profile } = await rememberWorld([], {}, { extractFacts: extract, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
    (() => decideOut({ about: "remember", move: "answer", intent: "chit_chat" })) as never } }) } } });
  try {
    const asked = await say("Please remember: I joined the school robotics club this month and I like building drones.");
    assert.doesNotMatch(asked.message, /could not find a detail/u, asked.message);
    assert.match(asked.message, /school robotics club/u); assert.match(asked.message, /building drones/u);
    await say("yes");
    assert.deepEqual(await keptLines(profile), ["extracurricular=school robotics club", "interest=building drones"]);
    const again = await say("Please remember: I joined the school robotics club and I like building drones.");
    assert.match(again.message, /^I already have this saved:/u, again.message); assert.doesNotMatch(again.message, /could not find a detail/u);
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// 30 Dec (w14): the new detail comes first with its question, the saved part is one short last line; a pressed Save leaves only the corrected value.
// ---------------------------------------------------------------------------
test("30 Dec (w14): a message with a new detail and a saved one asks about the new one first and names the saved one in one last line", async () => {
  const byLang = {
    en: { first: "I like building drones", mixed: "Please remember: I joined the school robotics club this month and I like building drones.", yes: "yes",
      want: "Here is what I noted:\n- Activity outside class: school robotics club\n\nShould I save this to your profile? Say yes or no.\n\n(Already saved: Interest: building drones)", saved: /^Saved\. Activity outside class: school robotics club\.$/u },
    "hi-Latn": { first: "mujhe drones banana pasand hai", mixed: "yaad rakhna: maine is mahine school robotics club join kiya aur mujhe drones banana pasand hai", yes: "haan",
      want: /^Maine yeh note kiya:\n- .*school robotics club\n\nKya main ise aapki profile mein save kar doon\? Haan ya nahi likhiye\.\n\n\(Pehle se save: .*building drones\)$/u, saved: /^Save ho gaya\. .*school robotics club\.$/u },
    hi: { first: "मुझे ड्रोन बनाना पसंद है", mixed: "याद रखना: मैंने इस महीने स्कूल रोबोटिक्स क्लब जॉइन किया और मुझे ड्रोन बनाना पसंद है", yes: "हाँ",
      want: /^मैंने यह नोट किया:\n- .*school robotics club\n\nक्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ\? हाँ या नहीं लिखिए।\n\n\(पहले से सेव: .*building drones\)$/u, saved: /^सेव हो गया। .*school robotics club।$/u },
  } as const;
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const c = byLang[lang];
    const { w, say, profile } = await rememberWorld(({ text }) => (text === c.first ? [{ key: "interest", value: "building drones" }] : [{ key: "extracurricular", value: "school robotics club" }, { key: "interest", value: "building drones" }]), { lang });
    try {
      await say(c.first); await settle(); await say(c.yes);
      assert.deepEqual(await keptLines(profile), ["interest=building drones"], lang);
      const mixed = await say(c.mixed);
      if (typeof c.want === "string") assert.equal(mixed.message, c.want, lang); else assert.match(mixed.message, c.want, mixed.message);
      assert.equal(mixed.message.indexOf("building drones") > mixed.message.indexOf("school robotics club"), true, "the saved part is last");
      assert.deepEqual((await profile()).proposed.map((p) => p.value), ["school robotics club"], "only the new detail waits");
      // a typed yes answers the new detail, though the message ends with the saved-part line
      const done = await say(c.yes);
      assert.match(done.message, c.saved, done.message);
      assert.deepEqual(await keptLines(profile), ["extracurricular=school robotics club", "interest=building drones"], lang);
    } finally { w.cleanup(); }
  }
});

test("30 Dec (w14): the Save card of that message saves the new detail only, and a message with nothing new keeps today's wording", async () => {
  const { w, say, profile, press } = await rememberWorld(({ text }) => (text === "first" ? [{ key: "interest", value: "building drones" }] : [{ key: "extracurricular", value: "school robotics club" }, { key: "interest", value: "building drones" }]));
  try {
    await say("first"); await settle(); await say("yes");
    const card = (await say("Please remember: I joined the school robotics club this month and I like building drones.")).json.memoryConfirmation;
    assert.equal(card?.value, "school robotics club");
    // a typed no under that same message saves nothing and keeps what was saved
    const no = await say("no");
    assert.doesNotMatch(no.message, /^Saved/u, no.message);
    assert.deepEqual(await keptLines(profile), ["interest=building drones"]);
    const card2 = (await say("Please remember: I joined the school robotics club this month and I like building drones.")).json.memoryConfirmation;
    assert.equal(card2?.value, "school robotics club");
    assert.equal(await press(card2), 200);
    assert.deepEqual(await keptLines(profile), ["extracurricular=school robotics club", "interest=building drones"]);
    const again = await say("Please remember: I joined the school robotics club this month and I like building drones.");
    assert.match(again.message, /^I already have this saved:\n- /u, again.message); assert.doesNotMatch(again.message, /\(Already saved|Should I save/u);
  } finally { w.cleanup(); }
});

test("30 Dec (w14): a pressed Save on a correction leaves only the corrected value, the old one is not kept beside it", async () => {
  const { w, say, profile, press } = await rememberWorld(({ text }) => (/Correction/u.test(text) ? [{ key: "extracurricular", value: "coding club", replaces: "school robotics club" }] : [{ key: "extracurricular", value: "school robotics club" }]));
  try {
    await say("I joined the school robotics club this month, please save this activity"); await settle(); await say("yes");
    assert.deepEqual(await keptLines(profile), ["extracurricular=school robotics club"]);
    const change = await say("Correction: it is the coding club, not the robotics club. Please update that.");
    assert.match(change.message, new RegExp(`${ACT}: school robotics club → coding club`, "u"), change.message);
    const card = change.json.memoryConfirmation;
    assert.equal(card?.value, "coding club");
    assert.deepEqual(await keptLines(profile), ["extracurricular=school robotics club"], "nothing changes before the Save");
    assert.equal(await press(card), 200);
    assert.deepEqual(await keptLines(profile), ["extracurricular=coding club"]);
  } finally { w.cleanup(); }
});


// ---------------------------------------------------------------------------
// 30 Dec (w16, S-31): the draft reply names its draft once, an open outline point carries a prompt, the profile class is offered as the last qualification.
// ---------------------------------------------------------------------------
test("30 Dec (w16, S-31): no 'Draft:' line under a list of course and university; open outline points carry a prompt; the class is offered with yes and no buttons", async () => {
  const { w, say, drafts } = await draftWorld("vidysea", { profile: { facts: async () => [{ key: "grade", value: "12", source: "vidysea" }] } });
  try {
    const first = await say("Help me draft my application for a masters in computer science at TU Munich for October 2027", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "intake", value: "October 2027" }] });
    assert.equal(first.status, 200, first.body);
    assert.match(first.message, /\n- Course: computer science\n- University: TU Munich/);
    assert.doesNotMatch(first.message, /Draft: /u, first.message);
    assert.match(first.message, /Your profile says class 12\. Is that your last qualification\?$/u, first.message);
    assert.doesNotMatch(first.message, /What did you study last/u);
    assert.equal(questions(first.message), 1, first.message);
    assert.match(JSON.stringify(first.json.ui), /Yes, class 12[\s\S]*No, something else/u, "yes and no buttons");
    assert.equal((await drafts())[0]!.lines.some((l) => l.key === "qualification"), false, "nothing is filled without the yes");
    // The next reply, which lists nothing of its own, does not repeat the name either: the reply before listed it.
    const sop = await say("What would you fill in for my statement of purpose, from what you know about me?", { draftOp: "open", draftEssay: true });
    assert.doesNotMatch(sop.message, /Draft: /u, sop.message);
    assert.doesNotMatch(sop.message, /still to add/u);
    assert.match(sop.message, /3\. Why this course: say which two topics in computer science you want to go deeper in, and why\./u, sop.message);
    assert.match(sop.message, /4\. Why TU Munich: say what at TU Munich fits what you want to learn\./u, sop.message);
    assert.match(sop.message, /2\. What you have done: say which project or activity of yours says the most about you\./u);
    assert.equal(questions(sop.message), 1, sop.message);
    // A point the student told keeps the student's own words.
    const told = await say("add my drone building project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone building project" }] });
    const again = await say("Write my SOP from what you know about me", { draftOp: "open", draftEssay: true });
    assert.match(again.message, /2\. What you have done: drone building project/u, again.message);
    assert.match(again.message, /3\. Why this course: say which two topics in computer science you want to go deeper in, and why\./u, again.message);
    assert.ok(told.status === 200);
  } finally { w.cleanup(); }
});

test("30 Dec (w16, S-31): the class offer and the prompts exist in all three languages", async () => {
  for (const [lang, said, ask, prompt] of [["hindi", "computer science TU Munich October 2027 का ड्राफ्ट बनाइए", /कक्षा 12/u, /बताइए कि/u], ["hinglish", "computer science TU Munich October 2027 ka draft banao", /class 12 hai/u, /bataiye ki/u]] as const) {
    const { w, say } = await draftWorld("vidysea", { profile: { facts: async () => [{ key: "class", value: "Class 12", source: "vidysea" }] } });
    try {
      const first = await say(said, { draftOp: "change", lang, draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "intake", value: "October 2027" }] });
      assert.match(first.message, ask, first.message);
      assert.doesNotMatch(first.message, /Draft: |ड्राफ्ट: /u, first.message);
      const sop = await say(lang === "hindi" ? "मेरा SOP लिखने में मदद करो" : "mera SOP likhne mein madad karo", { draftOp: "open", lang, draftEssay: true });
      assert.match(sop.message, prompt, sop.message);
    } finally { w.cleanup(); }
  }
});

test("30 Dec (w16, S-28): an older 'study plan: science' row reads as the stream, and is still corrected and deleted by its own id", async () => {
  const { w, known, token, studentId } = await draftWorld();
  try {
    await known("study_plan", "science"); await known("study_plan2", "abroad masters");
    const items = async () => (await call(w, "GET", `/v1/students/${studentId}/chat/profile`, { token })).json.memory.items as { factId: string; key: string; value: string }[];
    assert.deepEqual((await items()).filter((i) => i.value === "science").map((i) => i.key), ["stream"], "one label for the stream");
    const row = (await items()).find((i) => i.value === "science")!;
    const corrected = await call(w, "POST", `/v1/students/${studentId}/chat/profile/facts/${row.factId}/decision`, { token, body: { action: "correct", value: "commerce" } });
    assert.equal(corrected.status, 200, corrected.body);
    assert.deepEqual((await items()).filter((i) => i.value === "commerce").map((i) => i.key), ["stream"]);
    const erased = await call(w, "POST", `/v1/students/${studentId}/chat/profile/facts/${row.factId}/decision`, { token, body: { action: "erase" } });
    assert.equal(erased.status, 200, erased.body);
    assert.equal((await items()).some((i) => i.value === "commerce" || i.value === "science"), false, "gone");
    assert.equal((await items()).some((i) => i.value === "abroad masters"), true, "a plan that is no stream stays under its own name");
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// 30 Dec (w16, X7 repair): the class offer is made once, a declined offer asks the plain question, prompts stay short.
// ---------------------------------------------------------------------------
const CLASS_FACT = (grade: string) => ({ profile: { facts: async () => [{ key: "grade", value: grade, source: "vidysea" }] } });
const BASE_VALUES = [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "intake", value: "October 2027" }];
const ASK_CLASS = /Your profile says class 12\./u;

test("30 Dec (w16, X7): 'No, something else' asks what the last qualification is, first; the offer never returns; a placeholder is never saved", async () => {
  for (const no of [[{ key: "qualification", value: "something else" }], [{ key: "qualification", value: "kuch aur" }], []] as const) {
    const { w, say, drafts } = await draftWorld("vidysea", CLASS_FACT("12"));
    try {
      const first = await say("Help me draft my application for a masters in computer science at TU Munich for October 2027", { draftOp: "change", draftValues: BASE_VALUES });
      assert.match(first.message, ASK_CLASS, first.message);
      const declined = await say("No, my last qualification is something else", { draftOp: "change", draftValues: [...no] });
      assert.match(declined.message, /^What did you study last\?/u, declined.message);
      assert.doesNotMatch(declined.message, /could not find|marks or CGPA|Your profile says/u, declined.message);
      assert.equal(questions(declined.message), 1, declined.message);
      assert.equal(declined.json.ui === undefined || !/Yes, class 12/u.test(JSON.stringify(declined.json.ui)), true, "no offer buttons again");
      const more = await say("add my drone project", { draftOp: "change", draftValues: [{ key: "projects", value: "drone project" }] });
      assert.doesNotMatch(more.message, /Your profile says class/u, more.message);
      const later = await say("add IELTS 7", { draftOp: "change", draftValues: [{ key: "english_test", value: "IELTS 7" }] });
      assert.doesNotMatch(later.message, /Your profile says class/u, later.message);
      assert.equal((await drafts())[0]!.lines.some((l) => l.key === "qualification"), false, "nothing saved as a qualification");
    } finally { w.cleanup(); }
  }
});

test("30 Dec (w16, X7): a yes still fills the line; class 11 or 9 is no qualification and gets the plain question", async () => {
  const { w, say, drafts } = await draftWorld("vidysea", CLASS_FACT("12"));
  try {
    await say("Help me draft my application for a masters in computer science at TU Munich for October 2027", { draftOp: "change", draftValues: BASE_VALUES });
    await say("Yes, my last qualification is class 12", { draftOp: "change", draftValues: [{ key: "qualification", value: "class 12" }] });
    assert.equal((await drafts())[0]!.lines.find((l) => l.key === "qualification")?.value, "class 12");
  } finally { w.cleanup(); }
  for (const g of ["11", "9"]) {
    const x = await draftWorld("vidysea", CLASS_FACT(g));
    try {
      const first = await x.say("Help me draft my application for a masters in computer science at TU Munich for October 2027", { draftOp: "change", draftValues: BASE_VALUES });
      assert.doesNotMatch(first.message, /Your profile says/u, first.message);
      assert.match(first.message, /What did you study last\?$/u, first.message);
    } finally { x.w.cleanup(); }
  }
});

test("30 Dec (w16, X7): outline prompts hold one question at most, no brace, no line over 160, in all three languages; the closing question does not repeat line 2; the place fallback reads right", async () => {
  const long = "computer science and artificial intelligence {with} a very long title? really? yes?";
  for (const [lang, text] of [["en", "write my SOP"], ["hindi", "मेरा SOP लिखने में मदद करो"], ["hinglish", "mera SOP likhne mein madad karo"]] as const) {
    const { w, say } = await draftWorld("vidysea");
    try {
      await say("start", { draftOp: "change", lang, draftValues: [{ key: "course", value: long }, { key: "university", value: "University of Somewhere with a very long official name? {x} indeed and more" }] });
      const sop = await say(text, { draftOp: "open", lang, draftEssay: true });
      const outline = sop.message.split("\n").filter((l) => /^[1-5]\. /u.test(l));
      assert.equal(outline.length, 5, sop.message);
      for (const l of outline) assert.ok(l.length <= 160, `${l.length}: ${l}`);
      assert.doesNotMatch(outline.join("\n"), /[{}?？]/u, outline.join("\n"));
      assert.equal(questions(sop.message), 1, sop.message);
      assert.doesNotMatch(sop.message, /Which project of yours|आपका कौन सा प्रोजेक्ट आपके बारे में सबसे|Aapka kaun sa project aapke baare mein sabse/u, sop.message);
    } finally { w.cleanup(); }
  }
  for (const [lang, text, want] of [["hindi", "मेरा SOP लिखने में मदद करो", /इस यूनिवर्सिटी में/u], ["hinglish", "mera SOP likhne mein madad karo", /is university mein/u]] as const) {
    const { w, say } = await draftWorld("vidysea");
    try {
      const sop = await say(text, { draftOp: "open", lang, draftEssay: true });
      assert.match(sop.message, want, sop.message);
      assert.doesNotMatch(sop.message, /यह यूनिवर्सिटी में|yeh university mein/u, sop.message);
    } finally { w.cleanup(); }
  }
});

test("30 Dec (w16, X7): an old 'study plan: science' beside a signed 'stream: commerce' is named the same way in every list, and no saved row is removed", async () => {
  const { w, known, token, studentId } = await draftWorld("vidysea", { profile: { facts: async () => [{ key: "stream", value: "commerce", source: "vidysea" }] } });
  try {
    await known("study_plan", "science");
    const res = (await call(w, "GET", `/v1/students/${studentId}/chat/profile`, { token })).json;
    const items = res.memory.items as { key: string; value: string; source: string }[];
    const all = [...items.map((i) => i.key), ...(res.proposed as { key: string }[]).map((f) => f.key)];
    assert.equal(all.includes("study_plan"), false, JSON.stringify(res));
    assert.equal(items.filter((i) => i.key === "stream").length, 1, JSON.stringify(items));
    assert.equal(items.some((i) => i.value === "science"), true, "the saved row stays");
  } finally { w.cleanup(); }
});

// 30 Dec (w17, S-31): the lines past the sixth are named, not counted; the outline says what a strong answer holds and where to begin.
test("w17 S-31: a seventh line is named ('Also on your draft: ...'), never '1 more on the sheet'", async () => {
  const { w, say } = await draftWorld();
  try {
    const sheet = await say("Help me draft my application for computer science at TU Munich in Germany, October 2027 intake, masters, with my drone building project, I did BTech", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "country", value: "Germany" }, { key: "intake", value: "October 2027" }, { key: "level", value: "masters" }, { key: "projects", value: "drone building project" }, { key: "qualification", value: "BTech" }] });
    assert.doesNotMatch(sheet.message, /more on the sheet|and \d+ more/u, sheet.message);
    // 30 Dec (w19): the old cryptic "- Also on your draft: Last qualification" bullet is now one plain sentence after the bullets
    assert.match(sheet.message, /\nYour draft also has a Last qualification part\. I can help with that next\./u, sheet.message);
    assert.doesNotMatch(sheet.message, /Also on your draft/u, sheet.message);
    assert.equal(questions(sheet.message), 1, sheet.message);
  } finally { w.cleanup(); }
});

test("w17 S-31: the outline names the told project, gives an unfinished opener per point, writes no whole sentence of the essay, keeps one question", async () => {
  const { w, say } = await draftWorld();
  try {
    await say("Help me draft my application for computer science at TU Munich with my drone building project", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "projects", value: "drone building project" }] });
    const essay = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(essay.message, /Start with point 2: tell me the hardest part of your drone building project and what you changed\./u, essay.message);
    // 30 Dec (w18): one unfinished opener per point, every fact left blank for the student
    assert.match(essay.message, /Openers to finish in your own words:\n- Point 1: "My interest in computer science began when …"\n- Point 2: "The hardest part was …, so I changed …, and I learnt …"/u, essay.message);
    assert.match(essay.message, /- Point 4: "At TU Munich, … fits this because …"/u, essay.message);
    const openers = essay.message.split("\n").filter((l) => /^- Point \d: /u.test(l));
    assert.equal(openers.length, 5, essay.message);
    assert.ok(openers.every((l) => l.includes("…") && l.length <= 160), openers.join("\n"));
    assert.match(essay.message, /4\. Why TU Munich: say what at TU Munich fits/u);
    assert.equal(asks(essay.message), 1, essay.message);
    assert.ok(essay.message.split("\n").every((l) => l.length <= 260), "no single line is a wall");
  } finally { w.cleanup(); }
  const h = await draftWorld(); // its own chat: the ask to start with point 2 stands once in a chat
  try {
    await h.say("Help me draft my application for computer science at TU Munich with my drone building project", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "projects", value: "drone building project" }] });
    const hi = await h.say("SOP me kya likhu?", { draftOp: "open", draftEssay: true, lang: "hinglish" } as never);
    assert.match(hi.message, /Phir yahin suggestion milega ki kya jodna achha rahega\.$/u, hi.message);
    assert.match(hi.message, /Point 2 se shuru kijiye: drone building project ka sabse mushkil hissa aur aapne kya badla/u, hi.message);
    assert.match(hi.message, /In shuruaaton ko apne shabdon mein poora kijiye:\n- Point 1: "computer science mein meri ruchi tab jagi jab …"/u, hi.message);
  } finally { h.w.cleanup(); }
});

test("w17 S-31 review: a told activity or job starts with what was done and learnt, never with what went wrong", async () => {
  const { w, say } = await draftWorld();
  try {
    await say("Help me draft my application for computer science at TU Munich, I led the school cricket team", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "activities", value: "school cricket team" }] });
    const essay = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(essay.message, /Start with point 2: say one thing you did in your school cricket team and what you learnt from it\./u, essay.message);
    assert.doesNotMatch(essay.message, /what went wrong in (?:your )?school cricket/u, essay.message);
  } finally { w.cleanup(); }
});
test("w18 S-31: with no course or university on the draft the openers say this course and this university, and a sensitive or long value never enters them", async () => {
  const { w, say } = await draftWorld();
  try {
    await say("Help me draft my application, my project is a drone", { draftOp: "change", draftValues: [{ key: "projects", value: "drone building project" }] });
    const essay = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    assert.match(essay.message, /- Point 1: "My interest in this course began when …"/u, essay.message);
    assert.match(essay.message, /- Point 4: "At this university, … fits this because …"/u, essay.message);
  } finally { w.cleanup(); }
  const long = await draftWorld();
  try {
    await long.say("Help me draft my application", { draftOp: "change", draftValues: [{ key: "course", value: "international computational engineering and applied data science with management?" }, { key: "university", value: "TU Munich" }] });
    const essay = await long.say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
    const first = essay.message.split("\n").find((l) => l.startsWith("- Point 1: "));
    assert.ok(first !== undefined && first.length <= 100 && !first.includes("?"), essay.message);
    assert.equal(questions(essay.message), 1, essay.message);
  } finally { long.w.cleanup(); }
});
test("30 Dec review: a told sentence is not put after 'in your'; a leading 'my' goes", async () => {
  for (const [value, want] of [["my line follower robot", "your line follower robot and"], ["I built a robot for school", "your project and"], ["Designed a water filter", "your project and"]] as const) {
    const { w, say } = await draftWorld();
    try {
      await say(`Help me draft my application for computer science at TU Munich, ${value}`, { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "projects", value }] });
      const essay = await say("What would you fill in for my statement of purpose?", { draftOp: "open", draftEssay: true });
      assert.ok(essay.message.includes(`tell me the hardest part of ${want} what you changed.`), essay.message);
    } finally { w.cleanup(); }
  }
});

// 30 Dec (w19, S-31): neutral ask, a plain "also has" sentence, a warm essay line that ends with the first small step.
test("w19 S-31: no presumed failure, the extra lines read as a sentence, the essay line is warm and ends with a small step, in all three languages", async () => {
  for (const lang of ["en", "hinglish", "hindi"] as const) {
    const { w, say } = await draftWorld();
    try {
      const opt = lang === "en" ? {} : { lang: lang === "hindi" ? "hi" : "hinglish" };
      await say("Help me draft my application for computer science at TU Munich with my drone building project", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }, { key: "projects", value: "drone building project" }] } as never);
      const essay = await say(lang === "en" ? "Write my SOP" : lang === "hindi" ? "मेरे एसओपी में क्या लिखूँ?" : "SOP me kya likhu?", { draftOp: "open", draftEssay: true, ...opt } as never);
      assert.doesNotMatch(essay.message, /went wrong|galat hua|गलत हुआ/u, essay.message);
      // 30 Dec (w21): the small step is the last line ("Start with point 2 ... I will then suggest what to add"), so the essay line no longer asks for two lines as well.
      assert.match(essay.message, lang === "en" ? /do not write or reword it\. SOP Checker/u : /SOP Checker/u, essay.message);
      assert.doesNotMatch(essay.message, /two lines|do lines|दो लाइनें|\b\d+ of \d+ lines/u, essay.message);
      assert.match(essay.message, lang === "en" ? /\n\nStart with point 2: [^\n]+ I will then suggest what to add\.$/u : lang === "hinglish" ? /\n\nPoint 2 se shuru kijiye: [^\n]+ Phir yahin suggestion milega ki kya jodna achha rahega\.$/u : /\n\nबिंदु 2 से शुरू कीजिए: [^\n]+ फिर यहीं सुझाव मिलेगा कि क्या जोड़ना अच्छा रहेगा।$/u, essay.message);
      assert.equal(asks(essay.message), 1, essay.message);
    } finally { w.cleanup(); }
  }
});

// ---------------------------------------------------------------------------
// 31 Dec (w22, S-31): the application ask is the sheet on every device; the outline names the project and quotes what the student told
// ---------------------------------------------------------------------------
test("w22 draft: an ask for the application that names no essay gives the sheet whatever the essay flag says; one that names the essay keeps the outline", async () => {
  const cases: [string, string | undefined, boolean][] = [
    ["Help me draft my application for a masters in computer science at TU Munich. Draft only, do not submit anything.", "en", false],
    ["mera application form ka draft taiyar karo, TU Munich ke liye", "hinglish", false],
    ["मेरा आवेदन ड्राफ्ट तैयार कीजिए, टीयू म्यूनिख के लिए", "hi", false],
    ["Write my SOP for my application to TU Munich from what you know about me", "en", true],
    ["application ke liye mera SOP likhne mein madad karo", "hinglish", true],
  ];
  for (const [text, lang, outline] of cases) for (const essay of [true, undefined] as const) {
    const { w, say, known } = await draftWorld();
    try {
      await known("target_country", "Germany");
      const told = "drone building project, The battery died after 2 minutes, so I used a lighter frame"; await say(`add my project: ${told}`, { draftOp: "change", draftValues: [{ key: "projects", value: told }] });
      const r = await say(text, { draftOp: "open", ...(lang ? { lang } : {}), ...(essay ? { draftEssay: true as const } : {}) });
      assert.equal(r.status, 200, r.body);
      // The outline always has the "1." opening line; the sheet always lists the projects line.
      assert.equal(/\n1\. |\n1\. शुरुआत|Shuruaat/u.test(r.message), outline && essay === true || outline && /SOP|essay/iu.test(text), `${text} / essay=${essay}\n${r.message}`);
      if (!outline) assert.match(r.message, /Projects: drone building project|Prōjects|Project|प्रोजेक्ट|projects/iu, r.message);
    } finally { w.cleanup(); }
  }
});

test("w22 draft: the outline says the project's short name, quotes what the student told, and asks only for what is missing", async () => {
  const ask = "What would you fill in for my statement of purpose, from what you know about me?";
  const words = Array.from({ length: 40 }, (_, i) => `w${"x".repeat(i % 5)}rd${i}`).join(" ");
  const table: { project: string; lang?: string; ask?: string; has: RegExp[]; not?: RegExp[] }[] = [
    { project: "drone building project, The battery died after 2 minutes, so I used a lighter frame",
      has: [/2\. What you have done: your drone building project\. You told me: "The battery died after 2 minutes, so I used a lighter frame"\n/, /Start with point 2: say in two lines what you learnt from that change\./],
      not: [/hardest part of your/, /project, The/] },
    { project: "drone building project", has: [/2\. What you have done: drone building project\n/, /hardest part of your drone building project and what you changed/] },
    { project: "drone project, line follower robot", has: [/hardest part of your drone project and what you changed/], not: [/You told me/] },
    { project: `solar tracker project, ${words}`, has: [/2\. What you have done: your solar tracker project\. You told me: "w/, /hardest part of your solar tracker project/] },
    { project: "I built a robot that follows a black line on the floor", has: [/hardest part of your project|one thing you did in your project/], not: [/You told me/, /your I built/] },
    { project: "ड्रोन बनाने का प्रोजेक्ट, बैटरी दो मिनट ही चली, इसलिए मैंने हल्का फ्रेम इस्तेमाल किया", lang: "hi", ask: "मेरे एसओपी में आप क्या भरेंगे, जो आप मेरे बारे में जानते हैं?",
      has: [/आपने बताया: "बैटरी दो मिनट ही चली, इसलिए मैंने हल्का फ्रेम इस्तेमाल किया"/, /बिंदु 2 से शुरू कीजिए: दो लाइनों में बताइए कि उस बदलाव से आपने क्या सीखा।/] },
    { project: "drone project, battery died so I changed the frame to a lighter one", lang: "hinglish", ask: "mere SOP mein kya bharoge, jo aap mere baare mein jaante ho?",
      has: [/Aapne bataya: "battery died so I changed the frame to a lighter one"/, /Point 2 se shuru kijiye: do lines mein bataiye/] },
  ];
  for (const row of table) for (const essay of [true, false]) {
    const { w, say, known } = await draftWorld();
    try {
      await known("target_country", "Germany");
      const saved = await say(`${row.lang === "hi" ? "मेरे ड्राफ्ट में प्रोजेक्ट जोड़ें:" : row.lang === "hinglish" ? "mera project add karo:" : "add my project:"} ${row.project}`, { draftOp: "change", ...(row.lang ? { lang: row.lang } : {}), draftValues: [{ key: "projects", value: row.project }] });
      assert.match(saved.message, /version 1|वर्शन 1|Version 1|version 1/iu, `${row.project}: ${saved.message}`);
      const r = await say(row.ask ?? ask, { draftOp: "open", ...(row.lang ? { lang: row.lang } : {}), ...(essay ? { draftEssay: true as const } : {}) });
      assert.equal(r.status, 200, r.body);
      for (const l of r.message.split("\n").filter((x) => /^\d\. /u.test(x))) assert.ok(l.length <= 160, `line over 160: ${l}`);
      assert.ok(r.message.includes("2. ") || r.message.includes("2. "), r.message);
      for (const re of row.has) assert.match(r.message, re, r.message);
      for (const re of row.not ?? []) assert.doesNotMatch(r.message, re, r.message);
      // No cut falls inside a word: what stands before a "..." is the start of the told text, ending at a space of it.
      for (const m of r.message.matchAll(/([^\s"]+(?: [^\s"]+)*)\.\.\./gu)) {
        const before = m[1]!, tail = before.split(" ").pop()!;
        assert.ok(row.project.split(/\s+/u).some((x) => x === tail || x === `${tail},`) || tail.length === 0, `cut inside a word: ${m[0]}`);
      }
    } finally { w.cleanup(); }
  }
});

// 31 Dec (w28, S-31): a list line whose second part is the student's own sentence reads "name. In your words: "sentence"" (display only: the saved value is as told); short entries stay a comma list.
test("w28 draft: a project told as a name and a sentence is listed as the name, then the student's own words in quotes; a short list and one entry stay as told", async () => {
  const sentence = "The battery died after 2 minutes, so I used a lighter frame";
  const table: { project: string; lang?: string; has: RegExp[]; not?: RegExp[] }[] = [
    { project: `drone building project, ${sentence}`, has: [/- Projects: drone building project\. In your words: "The battery died after 2 minutes, so I used a lighter frame"\n/], not: [/project, The/] },
    { project: "drone project, line follower robot", has: [/- Projects: drone project, line follower robot\n/], not: [/In your words/] },
    { project: "drone building project", has: [/- Projects: drone building project\n/], not: [/In your words/] },
    { project: "I built a robot that follows a black line on the floor", has: [/- Projects: I built a robot that follows a black line on the floor\n/], not: [/In your words/] },
    { project: "drone project, battery died so I changed the frame to a lighter one", lang: "hinglish", has: [/Projects: drone project\. Aapke shabdon mein: "battery died so I changed the frame to a lighter one"\n/] },
    { project: "ड्रोन बनाने का प्रोजेक्ट, बैटरी दो मिनट ही चली, इसलिए मैंने हल्का फ्रेम इस्तेमाल किया", lang: "hi", has: [/: ड्रोन बनाने का प्रोजेक्ट। आपके शब्दों में: "बैटरी दो मिनट ही चली, इसलिए मैंने हल्का फ्रेम इस्तेमाल किया"\n/] },
  ];
  for (const row of table) {
    const { w, say, known } = await draftWorld();
    try {
      await known("target_country", "Germany");
      await say("Help me draft my application for computer science at TU Munich", { draftOp: "change", draftValues: [{ key: "course", value: "computer science" }, { key: "university", value: "TU Munich" }], ...(row.lang ? { lang: row.lang } : {}) } as never);
      await say(`${row.lang === "hi" ? "मेरे ड्राफ्ट में प्रोजेक्ट जोड़ें:" : row.lang === "hinglish" ? "mera project add karo:" : "add my project:"} ${row.project}`, { draftOp: "change", draftValues: [{ key: "projects", value: row.project }], ...(row.lang ? { lang: row.lang } : {}) } as never);
      const r = await say(row.lang === "hi" ? "मेरा आवेदन ड्राफ्ट तैयार कीजिए, टीयू म्यूनिख के लिए" : row.lang === "hinglish" ? "mera application form ka draft taiyar karo, TU Munich ke liye" : "show my application draft", { draftOp: "open", ...(row.lang ? { lang: row.lang } : {}) });
      assert.equal(r.status, 200, r.body);
      for (const re of row.has) assert.match(r.message, re, r.message);
      for (const re of row.not ?? []) assert.doesNotMatch(r.message, re, r.message);
      assert.equal(asks(r.message), 1, r.message);
    } finally { w.cleanup(); }
  }
});

// ---------------------------------------------------------------------------
// 31 Dec (S-29, live on a desktop): "Please remember: ..." took 16 s and ended without a Save question because the AI was slow, and "it is the coding club, not the robotics club"
// answered with a talk about programming. Neither message needs an AI to be understood.
// ---------------------------------------------------------------------------
/** A world whose understanding call and fact reader never answer once `stuck` is set. */
async function stuckWorld() {
  const state = { stuck: false, decides: 0 };
  const never = () => new Promise<never>(() => undefined);
  const extract = createStudentFactExtractor({ provider: new MockProvider({ responses: { "fact-extraction": (() => (state.stuck ? never() : { facts: [] })) as never } }), skillsDir: SKILLS_DIR });
  const world = await rememberWorld([], {}, { extractFacts: extract, graph: { understand: { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide":
    (() => { state.decides += 1; return state.stuck ? never() : decideOut({ about: "remember", move: "answer", intent: "chit_chat" }); }) as never } }) } } });
  return { ...world, state };
}
test("31 Dec (S-29): a plain 'please remember' shows its Save question although the AI never answers", async () => {
  for (const [text, want, ask] of [
    ["Please remember: I joined the school robotics club this month and I like building drones.", /school robotics club[\s\S]*building drones/u, /Say yes or no\.$/u],
    ["Yaad rakhna: maine robotics club join kiya", /robotics club/u, /Haan ya nahi likhiye\.$/u],
    ["याद रखना कि मुझे ड्रोन बनाना पसंद है", /building drones/u, /हाँ या नहीं लिखिए।$/u],
  ] as const) {
    const { w, say, profile, state } = await stuckWorld();
    try {
      state.stuck = true;
      const from = Date.now(); const r = await say(text); const took = Date.now() - from;
      assert.equal(r.status, 200); assert.match(r.message, want, r.message); assert.match(r.message, ask, r.message);
      assert.ok(took < 3000, `${took} ms`); assert.equal(state.decides, 0, "the understanding call is not made");
      assert.ok((await profile()).proposed.length > 0); assert.ok(r.json.memoryConfirmation, "the Save card is there");
    } finally { w.cleanup(); }
  }
});
test("31 Dec (S-29): 'it is the coding club, not the robotics club' with the coding club saved and the robotics club waiting says it is saved and drops the wrong one", async () => {
  const { w, say, profile, state } = await stuckWorld();
  try {
    await say("Please remember: I joined the coding club"); await say("yes");
    await say("Please remember: I joined the school robotics club this month and I like building drones.");
    state.stuck = true;
    const fixed = await say("Correction: it is the coding club, not the robotics club. Please update that.");
    assert.ok(fixed.message.startsWith(`I already have this saved:\n- ${ACT}: coding club`), fixed.message);
    assert.doesNotMatch(fixed.message, /robotics|haven't saved|programming/u, fixed.message);
    assert.equal(fixed.json.ui, undefined);
    const p = await profile();
    assert.deepEqual(p.proposed.map((f) => (f as { pendingChange?: { value: string } }).pendingChange?.value ?? f.value), ["building drones"]);
    assert.deepEqual(await keptLines(profile), ["extracurricular=coding club"]);
  } finally { w.cleanup(); }
});
test("31 Dec (S-29): a second saved activity is never changed by a correction whose right value is already saved", async () => {
  const { w, say, profile } = await stuckWorld();
  try {
    for (const club of ["drama club", "coding club"]) { await say(`Please remember: I joined the ${club}`); await say("yes"); }
    const fixed = await say("Correction: it is the coding club, not the robotics club. Please update that.");
    assert.ok(fixed.message.startsWith("I already have this saved:"), fixed.message);
    assert.deepEqual((await keptLines(profile)).sort(), ["extracurricular=coding club", "extracurricular=drama club"]);
    assert.deepEqual((await profile()).proposed, []);
  } finally { w.cleanup(); }
});
test("31 Dec (S-29): with both clubs saved the correction still asks, and a message with more in it is still understood by the AI", async () => {
  const { w, say, state } = await stuckWorld();
  try {
    for (const club of ["coding club", "robotics club"]) { await say(`Please remember: I joined the ${club}`); await say("yes"); }
    assert.match((await say("Correction: it is the coding club, not the robotics club. Please update that.")).message, /robotics club → coding club/u);
    await say("no"); const before = state.decides;
    await say("Please remember: I joined the chess club and I want to study in Canada");
    assert.equal(state.decides, before + 1);
  } finally { w.cleanup(); }
});
