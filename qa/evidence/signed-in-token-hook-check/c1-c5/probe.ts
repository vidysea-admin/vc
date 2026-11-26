// C1-C5 independent probe (coordinator A). Synthetic only; keys generated here.
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";
import { tenantScopedDb } from "@vc/db";
import { createFakeDb } from "@vc/db/testing";
import { AuthError, createPartnerStudentVerifier } from "../../../../apps/api/src/auth.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry, setStudentTokenKey, removeStudentTokenKey, listPartners, runPartnerCli } from "../../../../apps/api/src/partners.js";
import { call, chatWorld, threadsPath, profilePath } from "../../../../apps/api/tests/chat-fixtures.js";

const rsaA = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ecA = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const rsaB = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsa1024 = generateKeyPairSync("rsa", { modulusLength: 1024 });
const p384 = generateKeyPairSync("ec", { namedCurve: "secp384r1" });
const pem = (k: KeyObject) => k.export({ type: "spki", format: "pem" }).toString();
const ISS_A = "https://iss-a.synthetic.test", AUD_A = "aud-a", ISS_B = "https://iss-b.synthetic.test", AUD_B = "aud-b";
const cfgA = { partnerId: "site-a", issuer: ISS_A, audience: AUD_A, keys: [{ kid: "ka", pem: pem(rsaA.publicKey) }, { kid: "ke", pem: pem(ecA.publicKey) }], allowedOrigins: ["https://site-a.example"] };
const cfgB = { partnerId: "site-b", issuer: ISS_B, audience: AUD_B, keys: [{ kid: "ka", pem: pem(rsaB.publicKey) }], allowedOrigins: ["https://site-b.example"] };
const src = () => ({ studentTokenConfig: async (id: string) => (id === "site-a" ? cfgA : id === "site-b" ? cfgB : undefined) });
const now = () => Math.floor(Date.now() / 1000);
async function tok(o: { claims?: Record<string, unknown>; key?: any; alg?: string; kid?: string | null; iss?: string; aud?: string | null; iat?: number | null; exp?: number | null; jti?: string | null } = {}) {
  const iat = o.iat === undefined ? now() : o.iat;
  const j = new SignJWT({ tenant: "site-a", studentId: "stu-1", role: "student", age: 25, guardianConsent: false, ...(o.claims ?? {}) } as any).setProtectedHeader({ alg: o.alg ?? "RS256", ...(o.kid === null ? {} : { kid: o.kid ?? "ka" }) } as any);
  if (iat !== null) j.setIssuedAt(iat);
  j.setIssuer(o.iss ?? ISS_A);
  if (o.aud !== null) j.setAudience(o.aud ?? AUD_A);
  if (o.exp !== null) j.setExpirationTime(o.exp ?? (iat ?? now()) + 600);
  if (o.jti !== null) j.setJti(o.jti ?? "j" + Math.random());
  return j.sign(o.key ?? rsaA.privateKey);
}
const reason = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
    return "ACCEPTED";
  } catch (e) {
    return e instanceof AuthError ? e.reason : "other:" + String(e);
  }
};
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const L = (s: string) => console.log(s);

test("C1 C2 C3 verifier and route", async () => {
  const v = createPartnerStudentVerifier(src());
  const ok = await v.verify(await tok());
  L("C1 RS256 " + JSON.stringify(ok));
  assert.deepEqual(ok, { tenantId: "site-a", studentId: "stu-1", role: "student", minor: false, guardianConsent: false });
  const es = await v.verify(await tok({ claims: { age: 15, guardianConsent: true, studentId: "s2" }, key: ecA.privateKey, alg: "ES256", kid: "ke" }));
  L("C1 ES256 " + JSON.stringify(es));
  assert.deepEqual(es, { tenantId: "site-a", studentId: "s2", role: "student", minor: true, guardianConsent: true });
  const bOwn = await v.verify(await tok({ claims: { tenant: "site-b" }, key: rsaB.privateKey, iss: ISS_B, aud: AUD_B }));
  assert.equal(bOwn.tenantId, "site-b");
  const cross: Record<string, string> = {
    "A-signed tenant B": await tok({ claims: { tenant: "site-b" } }),
    "A-signed tenant B with B iss/aud": await tok({ claims: { tenant: "site-b" }, iss: ISS_B, aud: AUD_B }),
    "B-signed tenant A": await tok({ key: rsaB.privateKey }),
    "B-signed tenant A, A iss": await tok({ key: rsaB.privateKey, iss: ISS_A }),
  };
  for (const [n, t] of Object.entries(cross)) {
    const r = await reason(v.verify(t));
    L(`C2 ${n}: ${r}`);
    assert.notEqual(r, "ACCEPTED", n);
  }
  const at = now();
  const none = `${b64({ alg: "none", kid: "ka" })}.${b64({ tenant: "site-a", studentId: "stu-1", role: "student", iss: ISS_A, aud: AUD_A, iat: at, exp: at + 300, jti: "x" })}.`;
  const hsPub = await tok({ key: new TextEncoder().encode(pem(rsaA.publicKey)), alg: "HS256" });
  const rows: Array<[string, string]> = [
    ["expired", await tok({ iat: at - 1200, exp: at - 100 })],
    ["not yet valid (iat +3600)", await tok({ iat: at + 3600, exp: at + 4200 })],
    ["alg none", none],
    ["HS256 pubkey secret", hsPub],
    ["unknown kid", await tok({ kid: "nope" })],
    ["no kid", await tok({ kid: null })],
    ["wrong issuer", await tok({ iss: "https://x" })],
    ["wrong audience", await tok({ aud: "zzz" })],
    ["lifetime 901", await tok({ iat: at, exp: at + 901 })],
    ["iat 33 ahead", await tok({ iat: at + 33, exp: at + 400 })],
    ["no jti", await tok({ jti: null })],
    ["empty jti", await tok({ jti: "" })],
    ["role counsellor", await tok({ claims: { role: "counsellor" } })],
    ["tenant without key", await tok({ claims: { tenant: "site-z" } })],
    ["ES256 header on RSA kid", await tok({ key: ecA.privateKey, alg: "ES256", kid: "ka" })],
  ];
  for (const [n, t] of rows) {
    const r = await reason(v.verify(t));
    L(`C3 ${n}: ${r}`);
    assert.notEqual(r, "ACCEPTED", n);
  }
  assert.equal(await reason(v.verify(await tok({ iat: at, exp: at + 900 }))), "ACCEPTED");
  assert.equal(await reason(v.verify(await tok({ iat: at + 29, exp: at + 400 }))), "ACCEPTED");
  L("C3 edges: lifetime 900 accepted, iat+29 accepted"); { const t31 = await tok({ iat: now() + 31, exp: now() + 400 }); L("C3 iat+31 (fresh, same second): " + (await reason(v.verify(t31)))); }
  const w = chatWorld({ deps: { verifier: v } });
  try {
    const bodies = new Set<string>();
    for (const [n, t] of [...Object.entries(cross), ...rows]) {
      const res = await call(w, "POST", threadsPath("stu-1"), { token: t });
      if (n === "role counsellor") {
        L(`route role counsellor -> ${res.status}`);
        continue;
      }
      bodies.add(`${res.status} ${res.body} ${res.headers["www-authenticate"]}`);
      assert.equal(res.status, 401, n);
    }
    L("route distinct 401 shapes (excluding role): " + [...bodies].length);
    assert.equal(bodies.size, 1);
    assert.equal((await call(w, "POST", threadsPath("stu-1"), { token: await tok() })).status, 201);
  } finally {
    w.cleanup();
  }
});

test("C5 student A on B's path: 404, no store read, every chat route", async () => {
  const { db } = createFakeDb();
  const reads: string[] = [];
  const v = createPartnerStudentVerifier(src());
  const w = chatWorld({ deps: { verifier: v, dbForTenant: (t: string) => { reads.push(t); return tenantScopedDb(db, t); } } });
  try {
    const t = await tok();
    const routes: Array<[string, string]> = [
      ["GET", threadsPath("stu-2")],
      ["POST", threadsPath("stu-2")],
      ["GET", threadsPath("stu-2") + "/th-1"],
      ["POST", threadsPath("stu-2") + "/th-1/turns"],
      ["GET", profilePath("stu-2")],
      ["POST", profilePath("stu-2") + "/facts/f1/decision"],
      ["GET", profilePath("stu-2") + "?cursor=abc"],
    ];
    for (const [m, p] of routes) {
      const res = await call(w, m, p, { token: t, body: m === "POST" ? { message: "hi", decision: "confirm" } : undefined });
      L(`C5 ${m} ${p} -> ${res.status} reads=${reads.length}`);
      assert.equal(res.status, 404, `${m} ${p}`);
    }
    assert.deepEqual(reads, []);
    for (const id of ["STU-1", "stu-1.", "stu-1%20"]) {
      const res = await call(w, "GET", threadsPath(id), { token: t });
      L(`C5 variant ${id} -> ${res.status} reads=${reads.length}`);
      assert.notEqual(res.status, 200);
    }
    assert.equal((await call(w, "GET", threadsPath("stu-1"), { token: t })).status, 200);
    assert.ok(reads.length > 0, "positive control read the store");
  } finally {
    w.cleanup();
  }
});

test("C4 keys: two work, removal within 60 s cache, refusals write nothing, no key text, concurrent writes", async () => {
  const { db } = createFakeDb();
  const store = createMongoPartnerStore(db);
  const clock = { ms: Date.parse("2026-11-01T10:00:00.000Z") };
  const PEPPER = "p".repeat(40);
  const registry = createPartnerRegistry({ store, pepper: PEPPER, nowMs: () => clock.ms });
  await addPartner(store, { name: "Site A", origins: ["https://site-a.example"], id: "site-a" }, { pepper: PEPPER, now: () => new Date(clock.ms) });
  const texts: string[] = [];
  const grab = async (p: Promise<unknown>) => {
    try {
      return await p;
    } catch (e) {
      texts.push(String((e as Error).message));
      return e;
    }
  };
  await setStudentTokenKey(store, "site-a", { kid: "ka", pem: pem(rsaA.publicKey), issuer: ISS_A, audience: AUD_A });
  await setStudentTokenKey(store, "site-a", { kid: "ke", pem: pem(ecA.publicKey) });
  const snap = async () => JSON.stringify(await store.get("site-a"));
  const before = await snap();
  const refused: Array<[string, Promise<unknown>]> = [
    ["third key", setStudentTokenKey(store, "site-a", { kid: "k3", pem: pem(rsaB.publicKey) })],
    ["repeated kid", setStudentTokenKey(store, "site-a", { kid: "ka", pem: pem(rsaB.publicKey) })],
  ];
  for (const [n, p] of refused) {
    const e: any = await grab(p);
    L(`C4 ${n}: ${e?.code ?? e}`);
    assert.ok(e instanceof Error, n);
  }
  assert.equal(await snap(), before);
  await removeStudentTokenKey(store, "site-a", "ke");
  const b2 = await snap();
  const bad: Array<[string, any]> = [
    ["private key", { kid: "kp", pem: rsaB.privateKey.export({ type: "pkcs8", format: "pem" }).toString() }],
    ["P-384", { kid: "kc", pem: pem(p384.publicKey) }],
    ["RSA 1024", { kid: "kr", pem: pem(rsa1024.publicKey) }],
    ["other issuer while key stored", { kid: "ki", pem: pem(rsaB.publicKey), issuer: "https://other.test" }],
    ["other audience while key stored", { kid: "ku", pem: pem(rsaB.publicKey), audience: "other" }],
    ["garbage", { kid: "kg", pem: "not a key" }],
  ];
  for (const [n, doc] of bad) {
    const e: any = await grab(setStudentTokenKey(store, "site-a", doc));
    L(`C4 ${n}: ${e instanceof Error ? e.code ?? "error" : "ACCEPTED"}`);
    assert.ok(e instanceof Error, n);
    assert.equal(await snap(), b2, n + " wrote");
  }
  assert.ok(!/BEGIN|PRIVATE|PUBLIC KEY|MII[A-Za-z0-9]{10}/.test(texts.join("\n")), "error text holds key text");
  const listing = JSON.stringify(await listPartners(store));
  const cli = (await runPartnerCli(["token-key", "list", "site-a"], { store, pepper: PEPPER, now: () => new Date(clock.ms) })).join("\n");
  assert.ok(!/BEGIN|PUBLIC KEY|MII[A-Za-z0-9]{10}/.test(listing + cli), "listing holds key text");
  L("C4 list output: " + cli.replace(/\n/g, " / "));
  await removeStudentTokenKey(store, "site-a", "ka");
  const [r1, r2] = await Promise.allSettled([
    setStudentTokenKey(store, "site-a", { kid: "c1", pem: pem(rsaA.publicKey), issuer: ISS_A, audience: AUD_A }),
    setStudentTokenKey(store, "site-a", { kid: "c2", pem: pem(ecA.publicKey), issuer: ISS_A, audience: AUD_A }),
  ]);
  const doc: any = await store.get("site-a");
  L(`C4 concurrent: ${r1.status}/${r2.status} kids=${doc.studentToken.keys.map((k: any) => k.kid)}`);
  assert.deepEqual(doc.studentToken.keys.map((k: any) => k.kid).sort(), ["c1", "c2"]);
  const v = createPartnerStudentVerifier(registry);
  clock.ms += 61_000;
  const tc1 = await tok({ kid: "c1" });
  const tc2 = await tok({ kid: "c2", key: ecA.privateKey, alg: "ES256" });
  assert.equal(await reason(v.verify(tc1)), "ACCEPTED");
  assert.equal(await reason(v.verify(tc2)), "ACCEPTED");
  await removeStudentTokenKey(store, "site-a", "c1");
  clock.ms += 59_999;
  const edgeBefore = await reason(v.verify(tc1));
  clock.ms += 1;
  const edgeAfter = await reason(v.verify(tc1));
  L(`C4 removed key at 59.999s: ${edgeBefore}; at 60s: ${edgeAfter}; other key: ${await reason(v.verify(tc2))}`);
  assert.equal(edgeBefore, "ACCEPTED");
  assert.equal(edgeAfter, "key");
  const bad2 = createPartnerStudentVerifier({ studentTokenConfig: async () => { throw new Error("db down"); } });
  L("C4 store failure: " + (await reason(bad2.verify(await tok()))));
});
