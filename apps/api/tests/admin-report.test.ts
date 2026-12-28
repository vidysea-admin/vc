/**
 * 28 Dec, feature 26: the per-site report route, the "what is switched on" route, the test-account marks and the optional site scope of an admin.
 * Fake Db only, made-up ids, no real data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { studentKeyOf } from "@vc/db";
import { signAdminToken } from "../src/admin-auth.js";
import { addPartner, updatePartner } from "../src/partners.js";
import { createHash } from "node:crypto";
import { adminRouteScopes, usageStudentKeyOf } from "../src/admin-routes.js";
import { ADMIN_PATH, JWT_SECRET, T0, adminWorld, passwordHash, type World } from "./admin-fixtures.js";

const HM = "test-hmac-key-not-real-0123456789-abcdef";
const RANGE = "from=2026-10-31T18:30:00.000Z&to=2026-11-30T18:30:00.000Z";
const rowFor = (site: string, over: Record<string, unknown> = {}) => ({
  at: "2026-11-10T08:00:00.000Z", siteId: site, studentKey: studentKeyOf(HM, site, "s1"), mode: "chat", inputTokens: 1, outputTokens: 1, costUsd: 0.01, latencyMs: 900, answered: true, topic: "careers", profile: "not_needed", ...over,
});

async function world(over: Parameters<typeof adminWorld>[0] = {}): Promise<World> {
  const w = await adminWorld(over);
  await addPartner(w.partnerStore, { name: "Site A", origins: ["https://a.example"], id: "site-a" }, w.deps.partnerCtx!);
  await addPartner(w.partnerStore, { name: "Site B", origins: ["https://b.example"], id: "site-b" }, w.deps.partnerCtx!);
  return w;
}
async function scopedToken(w: World, siteId: string): Promise<string> {
  await w.store.users.create({ email: `scoped-${siteId}@vc.test`, passwordHash: await passwordHash(), role: "admin", siteId });
  return (await signAdminToken({ sub: `scoped-${siteId}@vc.test`, role: "admin" }, JWT_SECRET, w.clock.ms)).token;
}

test("report route: one read gives the figures for a site and range; a figure with no source is null plus a reason", async () => {
  const w = await world();
  for (let i = 0; i < 5; i++) await w.store.usage.record(rowFor("site-a") as never);
  await w.store.usage.record(rowFor("site-b") as never);
  const res = await w.call("GET", `${ADMIN_PATH}sites/site-a/report?${RANGE}`, { token: await w.token("viewer") });
  assert.equal(res.status, 200, res.body);
  assert.equal(res.json.siteId, "site-a");
  assert.equal(res.json.modes.signedIn.value, 5);
  assert.equal(res.json.conversations.signedIn.value, null); // 5 rows of ONE student: fewer than 5 students, and no conversation key on these rows
  assert.ok(res.json.conversations.signedIn.reason);
  assert.equal(res.json.topics.items, null); // one student only: the signed-in part of the topics is hidden
  assert.ok(res.json.topics.reason);
  assert.equal(res.json.testTurns.value, null);
});

test("report route: no student key, id or text appears in the answer", async () => {
  const w = await world();
  await w.store.usage.record(rowFor("site-a") as never);
  const res = await w.call("GET", `${ADMIN_PATH}sites/site-a/report?${RANGE}`, { token: await w.token("viewer") });
  assert.ok(!res.body.includes(studentKeyOf(HM, "site-a", "s1")));
  assert.ok(!/studentKey|studentId/.test(res.body));
});

test("report route: refusals - bad range, bad site id, unknown site, no token", async () => {
  const w = await world();
  const token = await w.token("viewer");
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/site-a/report`, { token })).status, 400);
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/site-a/report?from=2026-12-01T00:00:00.000Z&to=2026-11-01T00:00:00.000Z`, { token })).status, 400);
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/no-such/report?${RANGE}`, { token })).status, 404);
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/site-a/report?${RANGE}`)).status, 401);
});

/** The routes a site-tied admin may use, and only for their own site where the path names one. Written out here on purpose: marking a new route in the table fails this test until it is listed. */
const SITE_OPEN = new Set(["GET me", "GET sites"]);
const SITE_OWN = new Set(["GET sites/*/report", "GET sites/*/features", "GET sites/*/test-students", "POST sites/*/test-students", "DELETE sites/*/test-students/*"]);

test("site rule: a site-tied admin is refused on EVERY route of the table except `me`, the filtered sites list and the five marked ones, and those only for their own site (even as super-admin)", async () => {
  const w = await world();
  await w.store.users.create({ email: "scoped-super@vc.test", passwordHash: await passwordHash(), role: "super-admin", siteId: "site-a" });
  const token = (await signAdminToken({ sub: "scoped-super@vc.test", role: "super-admin" }, JWT_SECRET, w.clock.ms)).token;
  const table = adminRouteScopes().filter((r) => !r.startsWith("POST login "));
  assert.ok(table.length >= 22, `the whole table is walked (${table.length} routes)`);
  const concrete = (pattern: string, site: string) => pattern.split("/").map((seg, i) => (seg !== "*" ? seg : i === 1 && pattern.startsWith("sites/") ? site : "a".repeat(i === 1 ? 24 : 8))).join("/");
  const seen = new Set<string>();
  for (const row of table) {
    const [method, pattern, scope] = row.split(" ") as [string, string, string];
    const key = `${method} ${pattern}`;
    seen.add(key);
    const own = SITE_OWN.has(key);
    const open = SITE_OPEN.has(key);
    // the marks in the table are exactly the expected ones
    assert.equal(scope, open ? "open" : own ? "site" : "none", `table mark of ${key}`);
    const q = pattern.endsWith("/report") ? `?${RANGE}` : "";
    const onOwn = await w.call(method, `${ADMIN_PATH}${concrete(pattern, "site-a")}${q}`, { token, ...(method === "GET" ? {} : { body: {} }) });
    const onOther = await w.call(method, `${ADMIN_PATH}${concrete(pattern, "site-b")}${q}`, { token, ...(method === "GET" ? {} : { body: {} }) });
    if (open) {
      assert.notEqual(onOwn.status, 403, key);
      assert.notEqual(onOther.status, 403, key);
    } else if (own) {
      assert.notEqual(onOwn.status, 403, `${key} on their own site`);
      assert.equal(onOther.status, 403, `${key} on another site`);
    } else {
      assert.equal(onOwn.status, 403, `${key} on their own site`);
      assert.equal(onOther.status, 403, `${key} on another site`);
    }
  }
  for (const k of [...SITE_OPEN, ...SITE_OWN]) assert.ok(seen.has(k), `${k} is in the route table`);
  // the filtered list shows only their site; `me` carries it; an unscoped admin still sees both
  assert.deepEqual((await w.call("GET", `${ADMIN_PATH}sites`, { token })).json.sites.map((s: { partnerId: string }) => s.partnerId), ["site-a"]);
  assert.equal((await w.call("GET", `${ADMIN_PATH}me`, { token })).json.siteId, "site-a");
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites`, { token: await w.token("admin") })).json.sites.length, 2);
});

test("site rule: the refusals change nothing (no key rotated, no site changed, no source read) and a refused write leaves an ok:false audit row", async () => {
  const w = await world();
  const token = await scopedToken(w, "site-a");
  const before = JSON.stringify((await w.call("GET", `${ADMIN_PATH}sites`, { token: await w.token("admin") })).json);
  for (const [m, p, body] of [["POST", "sites/site-a/keys/rotate", { scope: "pub" }], ["PATCH", "sites/site-a", { name: "Renamed" }], ["POST", "sites/site-a/revoke", {}]] as const) {
    assert.equal((await w.call(m, ADMIN_PATH + p, { token, body })).status, 403, p);
  }
  assert.equal((await w.call("GET", `${ADMIN_PATH}sources`, { token })).status, 403);
  assert.equal((await w.call("GET", `${ADMIN_PATH}metrics?from=2026-10-31T18:30:00.000Z&to=2026-11-30T18:30:00.000Z`, { token })).status, 403);
  assert.equal((await w.call("GET", `${ADMIN_PATH}audit`, { token })).status, 403);
  assert.equal(JSON.stringify((await w.call("GET", `${ADMIN_PATH}sites`, { token: await w.token("admin") })).json), before);
  assert.ok(w.auditRows().filter((r) => r.ok === false).length >= 3);
});

test("report route: only whole IST calendar months, inside 62 days; every other range is a 400 with its own code", async () => {
  const w = await world();
  const token = await w.token("viewer");
  const get = async (q: string) => w.call("GET", `${ADMIN_PATH}sites/site-a/report?${q}`, { token });
  // Oct 1 to Dec 1 (IST) is 61 days: allowed. Oct 1 to Jan 1 is 92 days: over the cap.
  assert.equal((await get("from=2026-09-30T18:30:00.000Z&to=2026-11-30T18:30:00.000Z")).status, 200);
  assert.equal((await get("from=2026-09-30T18:30:00.000Z&to=2026-12-31T18:30:00.000Z")).status, 400);
  // The same instants written with the IST offset are the same months.
  assert.equal((await get("from=2026-11-01T00:00:00.000%2B05:30&to=2026-12-01T00:00:00%2B05:30")).status, 200);
  // UTC month edges, a mid-month start, a mid-day end, and a start one second late are refused as not whole IST months.
  for (const q of [
    "from=2026-11-01T00:00:00.000Z&to=2026-12-01T00:00:00.000Z",
    "from=2026-11-14T18:30:00.000Z&to=2026-11-30T18:30:00.000Z",
    "from=2026-10-31T18:30:00.000Z&to=2026-11-15T18:30:00.000Z",
    "from=2026-10-31T18:30:01.000Z&to=2026-11-30T18:30:00.000Z",
  ]) {
    const res = await get(q);
    assert.equal(res.status, 400, q);
    assert.match(res.body, /range_whole_months/, q);
  }
});

test("report route: dates must exist, carry an offset and hold real clock values (no 31 February, no 24:00)", async () => {
  const w = await world();
  const token = await w.token("viewer");
  const get = async (q: string) => w.call("GET", `${ADMIN_PATH}sites/site-a/report?${q}`, { token });
  for (const q of [
    "from=2026-02-31T00:00:00.000%2B05:30&to=2026-03-31T00:00:00.000%2B05:30",
    "from=2026-10-31T18:30:00.000Z&to=2026-11-30T24:00:00Z",
    "from=2026-10-31T18:30:00.000&to=2026-11-30T18:30:00.000Z", // no offset
    "from=2026-11-01&to=2026-12-01", // a bare date has no offset either
    "from=2026-10-31T18:60:00.000Z&to=2026-11-30T18:30:00.000Z",
  ]) assert.equal((await get(q)).status, 400, q);
});

test("test accounts: mark by hashed key (or by id when the server can hash it), list shows only a short prefix, unmark removes; the report then leaves them out", async () => {
  const w = await world({ studentKeyOf: (site, id) => studentKeyOf(HM, site, id) });
  const admin = await w.token("admin");
  const viewer = await w.token("viewer");
  const key = studentKeyOf(HM, "site-a", "tester-1");
  assert.equal((await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: viewer, body: { studentKey: key } })).status, 403);
  assert.equal((await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: admin, body: { studentKey: "not-a-key" } })).status, 400);
  assert.equal((await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: admin, body: {} })).status, 400);
  assert.equal((await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: admin, body: { studentKey: key } })).status, 201);
  const byId = await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: admin, body: { studentId: "tester-2" } });
  assert.equal(byId.status, 201);
  assert.ok(!byId.body.includes("tester-2"));
  const list = await w.call("GET", `${ADMIN_PATH}sites/site-a/test-students`, { token: viewer });
  assert.equal(list.json.accounts.length, 2);
  assert.ok(list.json.accounts.every((a: { keyPrefix: string }) => a.keyPrefix.length === 8));
  assert.ok(!list.body.includes(key));
  assert.ok(!w.auditRows().some((r) => r.target.includes(key) || r.target.includes("tester-2")), "the audit row never holds the key or the id");
  await w.store.usage.record(rowFor("site-a", { studentKey: key }) as never);
  await w.store.usage.record(rowFor("site-a") as never);
  const rep = await w.call("GET", `${ADMIN_PATH}sites/site-a/report?${RANGE}`, { token: viewer });
  assert.equal(rep.json.modes.signedIn.value, 1);
  assert.equal(rep.json.testTurns.value, 1);
  assert.equal((await w.call("DELETE", `${ADMIN_PATH}sites/site-b/test-students/${key.slice(0, 8)}`, { token: admin })).status, 404, "another site's mark cannot be removed");
  assert.equal((await w.call("DELETE", `${ADMIN_PATH}sites/site-a/test-students/${key.slice(0, 8)}`, { token: admin })).status, 200);
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/site-a/test-students`, { token: viewer })).json.accounts.length, 1);
  assert.equal((await w.call("DELETE", `${ADMIN_PATH}sites/site-a/test-students/${key}`, { token: admin })).status, 404);
});

test("test accounts: a plain id is refused (501) when the server has no way to hash it, and nothing is stored", async () => {
  const w = await world();
  const res = await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: await w.token("admin"), body: { studentId: "tester-3" } });
  assert.equal(res.status, 501);
  assert.deepEqual(await w.store.testAccounts.list("site-a"), []);
});

test("features route: memory switches read from the site's policy; data actions follow connected sources; the rest say not controllable", async () => {
  const w = await world();
  await updatePartner(w.partnerStore, "site-a", { memoryPolicy: { shortTermEnabled: true, longTermEnabled: false, learningEnabled: false, contextMessages: 12, maxFacts: 20 } });
  await w.store.sources.upsert({ id: "pl-db", siteId: "site-a", kind: "postgres", config: { platform: "pathlynks", siteId: "site-a", host: "h.example", port: 5432, database: "d", user: "u", sslmode: "require", passwordRef: "PATHLYNKS_DB_PASSWORD", tables: ["users"] } } as never);
  const res = await w.call("GET", `${ADMIN_PATH}sites/site-a/features`, { token: await w.token("viewer") });
  assert.equal(res.status, 200, res.body);
  const by = new Map<string, { state: string; reason: string }>((res.json.features as { key: string; state: string; reason: string }[]).map((f) => [f.key, f]));
  assert.equal(by.get("memory_short_term")!.state, "on");
  assert.equal(by.get("memory_long_term")!.state, "off");
  assert.equal(by.get("memory_learning")!.state, "off");
  assert.equal(by.get("pathlynks_career_fit")!.state, "on");
  assert.equal(by.get("vidysea_visa")!.state, "off");
  assert.equal(by.get("navigate_steps")!.state, "off");
  assert.equal(by.get("search_kb")!.state, "not_controllable");
  assert.ok(by.get("search_kb")!.reason.length > 0);
  assert.equal((await w.call("GET", `${ADMIN_PATH}sites/no-such/features`, { token: await w.token("viewer") })).status, 404);
});

// The role table of admin-routes.test.ts is not edited (its dummy values stay as they are); the five new routes are checked here.
const ROLE_RANK = { viewer: 1, admin: 2, "super-admin": 3 } as const;
const SEEDED_KEY = "ab".repeat(32);
const NEW_ROUTES: { method: string; path: string; min: keyof typeof ROLE_RANK; ok: number; body?: unknown }[] = [
  { method: "GET", path: `sites/site-a/report?${RANGE}`, min: "viewer", ok: 200 },
  { method: "GET", path: "sites/site-a/features", min: "viewer", ok: 200 },
  { method: "GET", path: "sites/site-a/test-students", min: "viewer", ok: 200 },
  { method: "POST", path: "sites/site-a/test-students", min: "admin", ok: 201, body: { studentKey: SEEDED_KEY } },
  { method: "DELETE", path: `sites/site-a/test-students/${SEEDED_KEY}`, min: "admin", ok: 200 },
];
for (const row of NEW_ROUTES) {
  for (const role of ["viewer", "admin", "super-admin"] as const) {
    const allowed = ROLE_RANK[role] >= ROLE_RANK[row.min] && (row.method === "GET" || role !== "viewer");
    test(`feature 26 roles: ${role} ${row.method} ${row.path.split("?")[0]} -> ${allowed ? row.ok : 403}, audit row only for a write`, async () => {
      const w = await world();
      await w.store.testAccounts.mark("site-a", SEEDED_KEY, "seed");
      const before = w.auditRows().length;
      const res = await w.call(row.method, ADMIN_PATH + row.path, { token: await w.token(role), ...(row.body === undefined ? {} : { body: row.body }) });
      assert.equal(res.status, allowed ? row.ok : 403, res.body);
      const wrote = row.method !== "GET" ? 1 : 0;
      assert.equal(w.auditRows().length, before + wrote, "one audit row per write, none for a read");
      if (wrote) assert.equal(w.auditRows().at(-1)!.ok, allowed);
      assert.equal((await w.call(row.method, ADMIN_PATH + row.path, row.body === undefined ? {} : { body: row.body })).status, 401);
    });
  }
}

test("wiring: usageStudentKeyOf hashes a plain id to the same key the usage sink stores, so a marked test student matches their rows", () => {
  const master = "master-key-not-real-0123456789-abcdefghij";
  const sinkKey = studentKeyOf(createHash("sha256").update(`vc-usage-student-key|${master}`).digest("hex"), "site-a", "tester-9");
  assert.equal(usageStudentKeyOf(master)("site-a", "tester-9"), sinkKey);
  assert.notEqual(usageStudentKeyOf(master)("site-b", "tester-9"), sinkKey);
  assert.ok(!sinkKey.includes("tester-9"));
});

test("marking by id keeps the id out of the store, the audit log and the logs", async () => {
  const w = await world({ studentKeyOf: usageStudentKeyOf("master-key-not-real-0123456789-abcdefghij") });
  const res = await w.call("POST", `${ADMIN_PATH}sites/site-a/test-students`, { token: await w.token("admin"), body: { studentId: "plain-id-4242" } });
  assert.equal(res.status, 201);
  const everything = JSON.stringify([w.fakeDb.collection("test_students_probe").all(), await w.store.testAccounts.list("site-a"), w.auditRows(), w.logs, res.json]);
  assert.ok(!everything.includes("plain-id-4242"));
  assert.ok(!JSON.stringify(w.fakeDb.collection("test_accounts").all()).includes("plain-id-4242"));
});
