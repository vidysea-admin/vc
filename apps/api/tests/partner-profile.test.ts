/**
 * 1 Dec PL-20: a partner test site's student profile is read from the site's own read-only endpoint (GET {base}/{uuid}/profile), signed by VC with a
 * short-lived ES256 token. Outcome tests over a fake fetch: what VC sends, what it accepts, and that every failure is a refusal (fail closed).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { decodeProtectedHeader, importSPKI, jwtVerify } from "jose";
import { createPartnerProfileReader, partnerProfileReadersFromEnv } from "../src/partners.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const PRIV = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const PUB = publicKey.export({ type: "spki", format: "pem" }).toString();
const BASE = "https://preprodpathlynks.example/api/pathlynks-quest/internal/vc/students";
const UUID = "4bb76778-b95b-43c9-b116-a6afa8f1543b";
const SID = "preprod." + UUID;
const body = (o: unknown) => JSON.stringify(o);
const ok = (o: Record<string, unknown> = {}) => body({ studentId: UUID, name: "Asha Rao", grade: "10", verifiedAdult: false, ...o });

type Call = { url: string; init: RequestInit };
function fakeFetch(respond: (c: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (url: string | URL, init: RequestInit = {}) => {
    const c = { url: String(url), init };
    calls.push(c);
    return respond(c, calls.length);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const reader = (f: typeof fetch, extra: Partial<Parameters<typeof createPartnerProfileReader>[0]> = {}) =>
  createPartnerProfileReader({ tenantId: "pathlynks-preprod", url: BASE, audience: "pathlynks-preprod-profile", privateKeyPem: PRIV, source: "pathlynks", fetch: f, ...extra });

test("PL-20: VC strips the preprod. prefix, signs a fresh ES256 token per call and returns name and grade as facts", async () => {
  const { f, calls } = fakeFetch(() => new Response(ok(), { status: 200 }));
  const r = reader(f, { cacheMs: 0 });
  const facts = await r.facts(SID);
  assert.deepEqual(facts, [{ key: "name", value: "Asha Rao", source: "pathlynks" }, { key: "grade", value: "10", source: "pathlynks" }]);
  await r.facts(SID);
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.url, `${BASE}/${UUID}/profile`);
  assert.equal(calls[0]!.init.redirect, "error");
  const tokens = calls.map((c) => String((c.init.headers as Record<string, string>).authorization).replace(/^Bearer /, ""));
  assert.notEqual(tokens[0], tokens[1], "a fresh token every attempt");
  const key = await importSPKI(PUB, "ES256");
  const { payload } = await jwtVerify(tokens[0]!, key, { audience: "pathlynks-preprod-profile", issuer: "vidysea-vc", algorithms: ["ES256"] });
  assert.equal(decodeProtectedHeader(tokens[0]!).kid, "vc-profile-1");
  assert.equal(payload.sub, UUID);
  assert.equal(payload.aud, "pathlynks-preprod-profile", "aud is a single string");
  assert.ok(typeof payload.jti === "string" && payload.jti.length >= 8);
  assert.ok(payload.exp! - payload.iat! <= 60);
});

test("PL-20: the token's iat sits 5 s in the past (site clock skew) with a 60 s lifetime", async () => {
  const { f, calls } = fakeFetch(() => new Response(ok(), { status: 200 }));
  await reader(f, { nowMs: () => 1_700_000_000_000 }).facts(SID);
  const token = String((calls[0]!.init.headers as Record<string, string>).authorization).slice(7);
  const { payload } = await jwtVerify(token, await importSPKI(PUB, "ES256"), { currentDate: new Date(1_700_000_000_000) });
  assert.equal(payload.iat, 1_700_000_000 - 5);
  assert.equal(payload.exp! - payload.iat!, 60);
});

test("PL-20: verifiedAdult false is not a refusal (a consented minor is eligible); empty name or grade gives no fact", async () => {
  const { f } = fakeFetch(() => new Response(ok({ name: "", grade: "", verifiedAdult: false }), { status: 200 }));
  assert.deepEqual(await reader(f).facts(SID), []);
});

test("PL-20: a successful profile is cached briefly per student and returned as a copy; a failure is never cached", async () => {
  let t = 1_000_000;
  let status = 503;
  const { f, calls } = fakeFetch(() => new Response(status === 200 ? ok() : "{}", { status }));
  const r = reader(f, { nowMs: () => t, cacheMs: 60_000 });
  await assert.rejects(r.facts(SID));
  status = 200;
  const first = await r.facts(SID);
  first[0]!.value = "MUTATED";
  assert.equal((await r.facts(SID))[0]!.value, "Asha Rao", "a caller cannot change the cached facts");
  assert.equal(calls.length, 2, "the 503 was not cached; the 200 was");
  t += 60_001;
  status = 503;
  await assert.rejects(r.facts(SID), "after expiry a failure is not hidden by a stale entry");
});

test("PL-20 hostile: every non-200, bad body, wrong student, extra key, oversize or endless body, bad id or timeout refuses (throws) and never returns facts", async () => {
  const cases: Array<[string, () => Response | Promise<Response>]> = [
    ["404", () => new Response("{}", { status: 404 })],
    ["401", () => new Response("{}", { status: 401 })],
    ["500", () => new Response("{}", { status: 500 })],
    ["302", () => new Response("", { status: 302, headers: { location: "https://evil.example/" } })],
    ["not json", () => new Response("<html>", { status: 200 })],
    ["null body", () => new Response("null", { status: 200 })],
    ["array body", () => new Response("[]", { status: 200 })],
    ["other student", () => new Response(ok({ studentId: "11111111-1111-4111-8111-111111111111" }), { status: 200 })],
    ["upper-case echo", () => new Response(ok({ studentId: UUID.toUpperCase() }), { status: 200 })],
    ["extra key", () => new Response(body({ studentId: UUID, name: "A", grade: "10", verifiedAdult: true, email: "x" }), { status: 200 })],
    ["missing key", () => new Response(body({ studentId: UUID, name: "A", grade: "10" }), { status: 200 })],
    ["wrong type", () => new Response(ok({ grade: 10 }), { status: 200 })],
    ["oversize", () => new Response(ok({ name: "x".repeat(5000) }), { status: 200 })],
    ["declared too large", () => new Response(ok(), { status: 200, headers: { "content-length": "999999" } })],
    ["endless stream", () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1024).fill(32)); } }), { status: 200 })],
    ["network error", () => { throw new Error("ECONNRESET"); }],
  ];
  for (const [label, respond] of cases) {
    const { f } = fakeFetch(respond);
    await assert.rejects(reader(f).facts(SID), label);
  }
  const { f, calls } = fakeFetch(() => new Response(ok(), { status: 200 }));
  for (const bad of ["preprod.not-a-uuid", "../admin", SID + "/x", "", "prod." + UUID, UUID, "preprod." + UUID.toUpperCase()]) await assert.rejects(reader(f).facts(bad), bad);
  assert.equal(calls.length, 0, "a bad id (bare, upper-case, other prefix) is never sent");
  const slow = fakeFetch((c) => new Promise<Response>((_, reject) => c.init.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
  const t0 = Date.now();
  await assert.rejects(reader(slow.f, { timeoutMs: 50 }).facts(SID));
  assert.ok(Date.now() - t0 < 2000, "the timeout fails closed quickly");
  const stalled = fakeFetch((c) => new Response(new ReadableStream({ start(ctl) { c.init.signal!.addEventListener("abort", () => ctl.error(new Error("aborted"))); } }), { status: 200 }));
  await assert.rejects(reader(stalled.f, { timeoutMs: 50 }).facts(SID), "a stalled body is cut by the same timeout");
  const capped = fakeFetch((c) => new Promise<Response>((_, reject) => c.init.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
  const t1 = Date.now();
  await assert.rejects(reader(capped.f, { timeoutMs: 60_000 }).facts(SID));
  assert.ok(Date.now() - t1 < 5_900, "a configured timeout above 5 s is capped at 5 s");
});

test("PL-20 config (reviews A+B): a url without the key, a bad key or an http url never boots silently and never throws; that tenant refuses and the error is reported", async () => {
  const errs: string[] = [];
  const onConfigError = (m: string) => errs.push(m);
  assert.equal(partnerProfileReadersFromEnv({}, { onConfigError }).size, 0);
  const good = partnerProfileReadersFromEnv({ VC_PATHLYNKS_PREPROD_PROFILE_URL: BASE, VC_PROFILE_SIGNING_KEY: PRIV.replace(/\n/g, "\\n") }, { onConfigError });
  assert.deepEqual([...good.keys()], ["pathlynks-preprod"]);
  assert.deepEqual(errs, []);
  const bad: Record<string, string>[] = [
    { VC_PATHLYNKS_PREPROD_PROFILE_URL: BASE },
    { VC_PATHLYNKS_PREPROD_PROFILE_URL: "http://x.example/s", VC_PROFILE_SIGNING_KEY: PRIV },
    { VC_PATHLYNKS_PREPROD_PROFILE_URL: BASE, VC_PROFILE_SIGNING_KEY: PUB },
  ];
  for (const env of bad) {
    errs.length = 0;
    const m = partnerProfileReadersFromEnv(env, { onConfigError });
    assert.equal(errs.length, 1, Object.keys(env).join(","));
    assert.ok(!errs[0]!.includes("PRIVATE KEY") && !errs[0]!.includes("PUBLIC KEY"), "the error never carries the key");
    await assert.rejects(m.get("pathlynks-preprod")!.facts(SID), "the misconfigured tenant refuses");
  }
  errs.length = 0;
  assert.equal(partnerProfileReadersFromEnv({ VC_PROFILE_SIGNING_KEY: "garbage" }, { onConfigError }).size, 0);
  assert.equal(errs.length, 1, "a bad key with no url is reported too");
});
