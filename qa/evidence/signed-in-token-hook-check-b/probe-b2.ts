// coordinator B probe 1: C1-C6 against the real verifier, registry, key operations, chat handler and browser wrapper. Keys are generated here.
import { writeFileSync } from "node:fs";
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";
import { createFakeDb } from "@vc/db/testing";
import { tenantScopedDb } from "@vc/db";
import { AuthError, createPartnerStudentVerifier, createStudentJwtVerifier, studentJwtConfigFromEnv, STUDENT_JWT_ENV, refuseTenantClaims } from "./src/auth.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry, removeStudentTokenKey, revokePartner, runPartnerCli, setStudentTokenKey, withPartnerRoutes } from "./src/partners.js";
import { call, chatRequest, chatWorld, threadsPath, turnsPath, profilePath } from "./tests/chat-fixtures.js";

const out: string[] = [];
const log = (s: string) => { out.push(s); console.log(s); };
let bad = 0;
const check = (name: string, ok: boolean, detail = "") => { if (!ok) bad++; log(`${ok ? "OK  " : "BAD "} ${name}${detail ? " :: " + detail : ""}`); };

const PEPPER = "probe-pepper-".padEnd(40, "x");
const pemOf = (k: KeyObject) => k.export({ type: "spki", format: "pem" }).toString();
const rsaA = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsaA2 = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ecA = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const rsaB = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sec = () => Math.floor(Date.now() / 1000);
const ISS_A = "https://iss-a.synthetic.test", AUD_A = "aud-a", ISS_B = "https://iss-b.synthetic.test", AUD_B = "aud-b";
const ORIGIN_A = "https://site-a.example", ORIGIN_B = "https://site-b.example";

async function mk(o: { tenant?: string; kid?: string | null; alg?: string; key?: KeyObject | Uint8Array; iss?: string; aud?: string | null; iat?: number | null; exp?: number | null; jti?: string | null; claims?: Record<string, unknown> } = {}) {
  const iat = o.iat === undefined ? sec() : o.iat;
  const jwt = new SignJWT({ tenant: o.tenant ?? "site-a", studentId: "stu-1", role: "student", age: 25, guardianConsent: false, ...(o.claims ?? {}) });
  jwt.setProtectedHeader({ alg: o.alg ?? "RS256", ...(o.kid === null ? {} : { kid: o.kid ?? "a1" }) });
  if (iat !== null) jwt.setIssuedAt(iat);
  jwt.setIssuer(o.iss ?? ISS_A);
  if (o.aud !== null) jwt.setAudience(o.aud ?? AUD_A);
  if (o.exp !== null) jwt.setExpirationTime(o.exp ?? (iat ?? sec()) + 600);
  if (o.jti !== null) jwt.setJti(o.jti ?? "j" + Math.random().toString(16).slice(2));
  return jwt.sign(o.key ?? rsaA.privateKey);
}

async function world() {
  const { db, fakeDb } = createFakeDb();
  const store = createMongoPartnerStore(db);
  const clock = { ms: Date.now() };
  const registry = createPartnerRegistry({ store, pepper: PEPPER, nowMs: () => clock.ms });
  const mkp = (name: string, origins: string[], id: string) => addPartner(store, { name, origins, id }, { pepper: PEPPER, now: () => new Date(clock.ms) });
  const a = await mkp("Site A", [ORIGIN_A], "site-a");
  const b = await mkp("Site B", [ORIGIN_B], "site-b");
  await mkp("Site C nokey", ["https://site-c.example"], "site-c");
  await setStudentTokenKey(store, "site-a", { kid: "a1", pem: pemOf(rsaA.publicKey), issuer: ISS_A, audience: AUD_A });
  await setStudentTokenKey(store, "site-a", { kid: "a2", pem: pemOf(ecA.publicKey) });
  await setStudentTokenKey(store, "site-b", { kid: "b1", pem: pemOf(rsaB.publicKey), issuer: ISS_B, audience: AUD_B });
  return { db, fakeDb, store, clock, registry, a, b };
}

const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const noKeyText = (s: string) => !/BEGIN|PRIVATE|PUBLIC KEY|MII|MFk/.test(s);

async function main() {
  const w = await world();
  const pv = createPartnerStudentVerifier(w.registry);
  let refused31 = 0, accepted29 = 0, refused32 = 0; const N = 15;
  for (let i = 0; i < N; i++) {
    const s = sec();
    try { await pv.verify(await mk({ iat: s + 31, exp: s + 631 })); } catch (e) { if (e instanceof AuthError && e.reason === "not_yet_valid") refused31++; }
    const s2 = sec();
    try { await pv.verify(await mk({ iat: s2 + 29, exp: s2 + 629 })); accepted29++; } catch {}
    const s3 = sec();
    try { await pv.verify(await mk({ iat: s3 + 32, exp: s3 + 632 })); } catch (e) { if (e instanceof AuthError && e.reason === "not_yet_valid") refused32++; }
  }
  log(`iat+31 refused ${refused31}/${N}; iat+29 accepted ${accepted29}/${N}; iat+32 refused ${refused32}/${N}`);
  check("C3 iat 31 s ahead refused (fresh clock each time)", refused31 >= N - 1);
  check("C3 iat 32 s ahead always refused", refused32 === N);
  check("C3 iat 29 s ahead accepted", accepted29 === N);
  const cw8 = chatWorld({ deps: { verifier: pv, partners: w.registry } });
  const h = withPartnerRoutes(cw8.handler, w.registry, pv);
  const req = (headers: Record<string, string | string[]>) => ({ ...chatRequest("POST", threadsPath("stu-1"), { body: {} }), headers: { "content-type": "application/json", ...headers } as any });
  const srv = w.a.keys.srv, pub = w.a.keys.pub;
  const stu = { "x-vc-student-id": "stu-1", "x-vc-student-age": "25", "x-vc-guardian-consent": "false" };
  for (const [n, hd] of [["srv bearer + student headers, own origin", { origin: ORIGIN_A, authorization: `Bearer ${srv}`, ...stu }], ["srv x-vc-key alone", { origin: ORIGIN_A, "x-vc-key": srv, ...stu }], ["srv bearer foreign origin + student headers", { origin: "https://evil.example", authorization: `Bearer ${srv}`, ...stu }], ["pub key in bearer", { origin: ORIGIN_A, authorization: `Bearer ${pub}`, ...stu }], ["bad srv key", { origin: ORIGIN_A, authorization: `Bearer vck_srv_site-a_${"A".repeat(43)}`, ...stu }]] as const) {
    const r = await h(req(hd as any));
    log(`INFO ${n}: ${r.status} acao=${r.headers["access-control-allow-origin"]}`);
    check(`C6 server key: no header (${n})`, r.headers["access-control-allow-origin"] === undefined && !Object.keys(r.headers).some((k) => k.toLowerCase() === "access-control-allow-credentials"));
  }
  log(`DONE bad=${bad}`);
  process.exit(bad === 0 ? 0 : 1);
}
main().catch((e) => { console.log("PROBE CRASH", e); process.exit(2); });
