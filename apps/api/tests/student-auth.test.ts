/**
 * P1 U8 (D-093 item 11, 4A): the config-driven student JWT. Every key here is generated in-process and every token is synthetic;
 * nothing reads the real environment and the JWKS "fetch" is a local function (no network, B8).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { SignJWT, exportJWK, type JWTPayload } from "jose";
import {
  AuthError,
  JwtConfigError,
  STUDENT_JWT_ENV,
  createJwtVerifier,
  createPartnerStudentVerifier,
  createStudentJwtVerifier,
  jwtConfigFromEnv,
  studentJwtConfigFromEnv,
  type AuthFailureReason,
  type PartnerStudentTokenConfig,
} from "../src/auth.js";
import { call, chatWorld, threadsPath } from "./chat-fixtures.js";

const ISSUER = "https://pathlynks.synthetic.test";
const AUDIENCE = "vc-student";
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsaOther = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = (k: KeyObject) => k.export({ type: "spki", format: "pem" }).toString();
const HS_SECRET = "synthetic-student-hs256-secret-0123456789";
const nowSec = () => Math.floor(Date.now() / 1000);

const ADULT = { tenant: "tenant-a", studentId: "stu-1", role: "student", isMinor: false };

async function sign(
  claims: Record<string, unknown>,
  opts: { key?: KeyObject | Uint8Array; alg?: string; kid?: string; iss?: string; aud?: string | null; exp?: number } = {},
): Promise<string> {
  const jwt = new SignJWT(claims as JWTPayload).setProtectedHeader({ alg: opts.alg ?? "RS256", ...(opts.kid ? { kid: opts.kid } : {}) }).setIssuedAt();
  jwt.setIssuer(opts.iss ?? ISSUER);
  if (opts.aud !== null) jwt.setAudience(opts.aud ?? AUDIENCE);
  jwt.setExpirationTime(opts.exp ?? nowSec() + 300);
  return jwt.sign(opts.key ?? rsa.privateKey);
}

const rsaEnv = (extra: Record<string, string> = {}) => ({
  [STUDENT_JWT_ENV.issuer]: ISSUER,
  [STUDENT_JWT_ENV.audience]: AUDIENCE,
  [STUDENT_JWT_ENV.publicKey]: pem(rsa.publicKey),
  ...extra,
});
const verifier = (extra: Record<string, string> = {}) => createStudentJwtVerifier(studentJwtConfigFromEnv(rsaEnv(extra)));

async function rejectsWith(p: Promise<unknown>, reason: AuthFailureReason): Promise<void> {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof AuthError, `expected AuthError, got ${String(err)}`);
    assert.equal(err.reason, reason);
    return true;
  });
}

test("student config comes from its own env names: issuer, audience and ONE key source, with the audience mandatory", () => {
  assert.throws(() => studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: ISSUER, [STUDENT_JWT_ENV.publicKey]: pem(rsa.publicKey) }), JwtConfigError);
  assert.throws(() => studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.audience]: AUDIENCE, [STUDENT_JWT_ENV.publicKey]: pem(rsa.publicKey) }), JwtConfigError);
  assert.throws(() => studentJwtConfigFromEnv(rsaEnv({ [STUDENT_JWT_ENV.jwksUrl]: "https://pathlynks.synthetic.test/jwks" })), JwtConfigError);
  assert.throws(
    () => studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: ISSUER, [STUDENT_JWT_ENV.audience]: AUDIENCE, [STUDENT_JWT_ENV.jwksUrl]: "http://x.test/jwks" }),
    JwtConfigError,
  );
  // The counsellor variables are NOT read for students (a counsellor-only environment configures no student verifier).
  assert.throws(() => studentJwtConfigFromEnv({ VC_JWT_ISSUER: ISSUER, VC_JWT_AUDIENCE: AUDIENCE, VC_JWT_PUBLIC_KEY: pem(rsa.publicKey) }), JwtConfigError);
  const hs = studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: ISSUER, [STUDENT_JWT_ENV.audience]: AUDIENCE, [STUDENT_JWT_ENV.algorithms]: "HS256", [STUDENT_JWT_ENV.hs256Secret]: HS_SECRET });
  assert.deepEqual(hs.jwt.algorithms, ["HS256"]);
  assert.throws(() => studentJwtConfigFromEnv(rsaEnv({ [STUDENT_JWT_ENV.claimStudentId]: "bad name!" })), JwtConfigError);
  assert.throws(() => studentJwtConfigFromEnv(rsaEnv({ [STUDENT_JWT_ENV.claimStudentId]: "__proto__" })), JwtConfigError);
});

test("a student whose adult token verifies gets their tenant, student id and a persist-text context", async () => {
  const ctx = await verifier().verify(await sign(ADULT));
  assert.deepEqual(ctx, { tenantId: "tenant-a", studentId: "stu-1", role: "student", minor: false, guardianConsent: false });
});

test("a Pathlynks student whose claim names differ is accepted once the claim names are configured", async () => {
  const v = verifier({
    [STUDENT_JWT_ENV.claimTenant]: "org",
    [STUDENT_JWT_ENV.claimStudentId]: "pl_student",
    [STUDENT_JWT_ENV.claimRole]: "typ",
    [STUDENT_JWT_ENV.claimIsMinor]: "under18",
    [STUDENT_JWT_ENV.claimGuardianConsent]: "guardian_ok",
  });
  const ctx = await v.verify(await sign({ org: "tenant-b", pl_student: "stu-9", typ: "student", under18: true, guardian_ok: true }));
  assert.deepEqual(ctx, { tenantId: "tenant-b", studentId: "stu-9", role: "student", minor: true, guardianConsent: true });
  await rejectsWith(v.verify(await sign(ADULT)), "claims");
});

test("an under-18 student with no age or minor claim is treated as a minor (fail closed); a stated adult is not", async () => {
  const v = verifier();
  assert.equal((await v.verify(await sign({ tenant: "t", studentId: "s", role: "student" }))).minor, true);
  assert.equal((await v.verify(await sign({ tenant: "t", studentId: "s", role: "student", age: 17 }))).minor, true);
  assert.equal((await v.verify(await sign({ tenant: "t", studentId: "s", role: "student", age: 18 }))).minor, false);
  assert.equal((await v.verify(await sign({ tenant: "t", studentId: "s", role: "student", isMinor: false, age: 16 }))).minor, true, "any minor signal wins");
});

test("guardian consent counts only as the boolean true, and a non-boolean value is not consent", async () => {
  const v = verifier();
  const base = { tenant: "t", studentId: "s", role: "student", isMinor: true };
  assert.equal((await v.verify(await sign({ ...base, guardianConsent: true }))).guardianConsent, true);
  for (const bad of ["true", 1, "yes", null, [true]]) {
    assert.equal((await v.verify(await sign({ ...base, guardianConsent: bad }))).guardianConsent, false, JSON.stringify(bad));
  }
});

test("a counsellor, admin or approver token is refused on the student verifier with the role reason, even when signed by the same key", async () => {
  const v = verifier();
  for (const role of ["counsellor", "admin", "approver"]) {
    await rejectsWith(v.verify(await sign({ tenant: "tenant-a", counsellorId: "c-1", role })), "role");
  }
  await rejectsWith(v.verify(await sign({ tenant: "tenant-a", studentId: "stu-1" })), "claims");
});

test("a student token is refused by the counsellor verifier (not a counsellor claim set), so a student cannot reach counsellor routes", async () => {
  const counsellor = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: ISSUER, VC_JWT_AUDIENCE: AUDIENCE, VC_JWT_PUBLIC_KEY: pem(rsa.publicKey) }));
  await assert.rejects(counsellor.verify(await sign(ADULT)), (e: unknown) => e instanceof AuthError && e.reason === "claims");
});

test("invalid student tokens are refused: wrong key, wrong issuer, wrong audience, expired, none-alg, malformed, empty", async () => {
  const v = verifier();
  await rejectsWith(v.verify(await sign(ADULT, { key: rsaOther.privateKey })), "signature");
  await rejectsWith(v.verify(await sign(ADULT, { iss: "https://evil.test" })), "issuer");
  await rejectsWith(v.verify(await sign(ADULT, { aud: "someone-else" })), "audience");
  await rejectsWith(v.verify(await sign(ADULT, { aud: null })), "audience");
  await rejectsWith(v.verify(await sign(ADULT, { exp: nowSec() - 3600 })), "expired");
  await rejectsWith(v.verify("not-a-token"), "malformed");
  await rejectsWith(v.verify(""), "missing");
  const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify({ ...ADULT, iss: ISSUER, aud: AUDIENCE, exp: nowSec() + 300 })).toString("base64url")}.`;
  await assert.rejects(v.verify(none), AuthError);
});

test("an HS256 student secret is accepted alone and an RS256 token is not accepted under it (no algorithm confusion)", async () => {
  const v = createStudentJwtVerifier(
    studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: ISSUER, [STUDENT_JWT_ENV.audience]: AUDIENCE, [STUDENT_JWT_ENV.algorithms]: "HS256", [STUDENT_JWT_ENV.hs256Secret]: HS_SECRET }),
  );
  const ok = await sign(ADULT, { key: new TextEncoder().encode(HS_SECRET), alg: "HS256" });
  assert.equal((await v.verify(ok)).studentId, "stu-1");
  await assert.rejects(v.verify(await sign(ADULT)), AuthError);
});

test("a JWKS-configured student verifier resolves the signing key by kid from a local fetch", async () => {
  const jwk = { ...(await exportJWK(rsa.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const v = createStudentJwtVerifier(
    studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: ISSUER, [STUDENT_JWT_ENV.audience]: AUDIENCE, [STUDENT_JWT_ENV.jwksUrl]: "https://pathlynks.synthetic.test/jwks" }),
    { jwksFetch: async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json" } }) },
  );
  assert.equal((await v.verify(await sign(ADULT, { kid: "k1" }))).tenantId, "tenant-a");
  await rejectsWith(v.verify(await sign(ADULT, { kid: "missing" })), "key");
});

test("a student id with control characters or over 128 characters is refused", async () => {
  const v = verifier();
  await rejectsWith(v.verify(await sign({ ...ADULT, studentId: "a\nb" })), "claims");
  await rejectsWith(v.verify(await sign({ ...ADULT, studentId: "x".repeat(129) })), "claims");
  await rejectsWith(v.verify(await sign({ ...ADULT, tenant: "bad:tenant" })), "claims");
});

// ---------------------------------------------------------------------------
// signed-in-token-hook: a token signed by a partner site, verified against THAT partner's own keys only
// ---------------------------------------------------------------------------

const ecA = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const rsaB = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsaStranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SITE_A: PartnerStudentTokenConfig = {
  partnerId: "site-a",
  issuer: "https://site-a.synthetic.test",
  audience: "vc-site-a",
  keys: [
    { kid: "shared", pem: pem(rsa.publicKey) },
    { kid: "a-ec", pem: pem(ecA.publicKey) },
  ],
  allowedOrigins: ["https://site-a.example"],
};
const SITE_B: PartnerStudentTokenConfig = {
  partnerId: "site-b",
  issuer: "https://site-b.synthetic.test",
  audience: "vc-site-b",
  keys: [{ kid: "shared", pem: pem(rsaB.publicKey) }],
  allowedOrigins: ["https://site-b.example"],
};
const sites = () => {
  const byId = new Map([SITE_A, SITE_B].map((c) => [c.partnerId, c]));
  return { studentTokenConfig: async (id: string) => byId.get(id) };
};
const siteVerifier = () => createPartnerStudentVerifier(sites());
const sec = () => Math.floor(Date.now() / 1000);

interface SiteOpts {
  key?: KeyObject | Uint8Array;
  alg?: string;
  kid?: string | null;
  iss?: string;
  aud?: string | null;
  iat?: number | null;
  exp?: number | null;
  jti?: string | null;
}
/** A site token with every field controllable; `null` leaves a field out. Defaults: partner A, RS256, its key "shared", 10 minutes. */
async function siteToken(claims: Record<string, unknown> = {}, o: SiteOpts = {}): Promise<string> {
  const iat = o.iat === undefined ? sec() : o.iat;
  const jwt = new SignJWT({ tenant: "site-a", studentId: "stu-1", role: "student", age: 25, guardianConsent: false, ...claims } as JWTPayload).setProtectedHeader({
    alg: o.alg ?? "RS256",
    ...(o.kid === null ? {} : { kid: o.kid ?? "shared" }),
  });
  if (iat !== null) jwt.setIssuedAt(iat);
  jwt.setIssuer(o.iss ?? SITE_A.issuer);
  if (o.aud !== null) jwt.setAudience(o.aud ?? SITE_A.audience);
  if (o.exp !== null) jwt.setExpirationTime(o.exp ?? (iat ?? sec()) + 600);
  if (o.jti !== null) jwt.setJti(o.jti ?? `jti-${Math.random().toString(16).slice(2)}`);
  return jwt.sign(o.key ?? rsa.privateKey);
}

/** What a call resolved to, or what it rejected with: an assertion line then reports the difference instead of the test dying on an exception. */
async function outcome<T>(p: Promise<T>): Promise<T | { rejected: string }> {
  try {
    return await p;
  } catch (err) {
    return { rejected: err instanceof AuthError ? err.reason : String(err) };
  }
}

test("signed-in-token-hook C1: a valid RS256 and a valid ES256 site token give the partner's tenant, the student, the age group and the consent claim", async () => {
  const v = siteVerifier();
  assert.deepEqual(await outcome(v.verify(await siteToken({ age: 25, guardianConsent: false }))), { tenantId: "site-a", studentId: "stu-1", role: "student", minor: false, guardianConsent: false });
  const es = await siteToken({ studentId: "stu-2", age: 16, guardianConsent: true }, { key: ecA.privateKey, alg: "ES256", kid: "a-ec" });
  assert.deepEqual(await outcome(v.verify(es)), { tenantId: "site-a", studentId: "stu-2", role: "student", minor: true, guardianConsent: true });
  // No age at all is a minor (fail closed), as on the global path; a lifetime of exactly 900 s is the longest that passes.
  assert.equal(((await outcome(v.verify(await siteToken({ age: undefined, studentId: "stu-3" })))) as { minor: boolean }).minor, true);
  const at = sec();
  assert.equal(((await outcome(v.verify(await siteToken({ studentId: "stu-4" }, { iat: at, exp: at + 900 })))) as { studentId: string }).studentId, "stu-4");
  // verifyPartner names the partner's browser addresses for the caller's browser rule, and key text is never part of what it returns.
  const verified = await v.verifyPartner(await siteToken());
  assert.deepEqual(verified?.allowedOrigins, ["https://site-a.example"]);
  assert.ok(!JSON.stringify(verified).includes("PUBLIC KEY"));
});

test("signed-in-token-hook C2: a token signed by one site is refused for the other, even with the tenant field changed, and the student route answers one uniform 401", async () => {
  const v = siteVerifier();
  const w = chatWorld({ deps: { verifier: v } });
  try {
    const own = await call(w, "POST", threadsPath("stu-1"), { token: await siteToken() });
    assert.equal(own.status, 201, "partner A's own token works (positive control)");
    const bOwn = await siteToken({ tenant: "site-b" }, { key: rsaB.privateKey, kid: "shared", iss: SITE_B.issuer, aud: SITE_B.audience });
    assert.equal((await call(w, "POST", threadsPath("stu-1"), { token: bOwn })).status, 201, "partner B's own token works (positive control)");
    const aSignedForB = await siteToken({ tenant: "site-b" }, { iss: SITE_B.issuer, aud: SITE_B.audience });
    const bSignedForA = await siteToken({ tenant: "site-a" }, { key: rsaB.privateKey, kid: "shared" });
    const bWithAKid = await siteToken({ tenant: "site-a" }, { key: rsaB.privateKey, kid: "a-ec" });
    const bodies = new Set<string>();
    for (const [name, token] of [["A key, B tenant", aSignedForB], ["B key, A tenant", bSignedForA], ["B key under A's other kid", bWithAKid]] as const) {
      const res = await call(w, "POST", threadsPath("stu-1"), { token });
      assert.equal(res.status, 401, name);
      bodies.add(`${res.status} ${res.body}`);
    }
    assert.equal(bodies.size, 1, "the refusals look the same");
  } finally {
    w.cleanup();
  }
});

test("signed-in-token-hook C3: each bad site token fails for its own reason, and the student route answers the same 401 for all of them", async () => {
  const v = siteVerifier();
  const at = sec();
  const hsWithPublicKeyText = await siteToken({}, { key: new TextEncoder().encode(pem(rsa.publicKey)), alg: "HS256" });
  const none = `${Buffer.from('{"alg":"none","kid":"shared"}').toString("base64url")}.${Buffer.from(JSON.stringify({ tenant: "site-a", studentId: "stu-1", role: "student", iss: SITE_A.issuer, aud: SITE_A.audience, iat: at, exp: at + 300, jti: "j1" })).toString("base64url")}.`;
  const good = await siteToken();
  const table: Array<[string, string, AuthFailureReason]> = [
    ["HS256 signed with the partner's public key text", hsWithPublicKeyText, "algorithm"],
    ["alg none", none, "algorithm"],
    ["a kid that belongs to another partner", await siteToken({}, { key: rsaB.privateKey, kid: "b-only" }), "key"],
    ["no kid", await siteToken({}, { kid: null }), "key"],
    ["partner A's key with partner B's tenant", await siteToken({ tenant: "site-b" }, { iss: SITE_B.issuer, aud: SITE_B.audience }), "signature"],
    ["a stranger's key under A's kid", await siteToken({}, { key: rsaStranger.privateKey }), "signature"],
    ["expired", await siteToken({}, { iat: at - 1200, exp: at - 600 }), "expired"],
    ["issued in the future", await siteToken({}, { iat: at + 3600, exp: at + 4200 }), "not_yet_valid"],
    ["lifetime above 900 s", await siteToken({}, { iat: at, exp: at + 901 }), "claims"],
    ["no iat", await siteToken({}, { iat: null, exp: at + 300 }), "claims"],
    ["no exp", await siteToken({}, { exp: null }), "claims"],
    ["no aud", await siteToken({}, { aud: null }), "audience"],
    ["no jti", await siteToken({}, { jti: null }), "claims"],
    ["wrong audience", await siteToken({}, { aud: "someone-else" }), "audience"],
    ["wrong issuer", await siteToken({}, { iss: "https://evil.test" }), "issuer"],
    ["a counsellor role", await siteToken({ role: "counsellor" }), "role"],
    ["a student id with a control character", await siteToken({ studentId: "a\nb" }), "claims"],
    ["a malformed token", "not-a-token", "malformed"],
  ];
  assert.deepEqual(await outcome(v.verify(good)), { tenantId: "site-a", studentId: "stu-1", role: "student", minor: false, guardianConsent: false }, "a good token passes (positive control)");
  for (const [name, token, reason] of table) {
    assert.deepEqual(await outcome(v.verify(token)), { rejected: reason }, name);
  }
  const w = chatWorld({ deps: { verifier: v } });
  try {
    const bodies = new Set<string>();
    for (const [name, token, reason] of table) {
      const res = await call(w, "POST", threadsPath("stu-1"), { token });
      assert.equal(res.status, reason === "role" ? 403 : 401, name);
      if (reason !== "role") bodies.add(res.body);
    }
    assert.equal(bodies.size, 1, "one uniform 401 body");
    assert.equal(w.fakeDb.collection<{ _id: string }>("chat_threads").size(), 0, "nothing was written");
  } finally {
    w.cleanup();
  }
});

test("signed-in-token-hook: a partner with no key of its own falls to the global verifier, and a partner with one never does", async () => {
  const global = verifier();
  const plain = createPartnerStudentVerifier({ studentTokenConfig: async () => undefined }, global);
  assert.equal((await plain.verify(await sign(ADULT))).tenantId, "tenant-a", "no partner keys: the global verifier answers");
  const both = createPartnerStudentVerifier(sites(), global);
  // The global key is valid for the global issuer, but a token claiming partner A's tenant is judged by A's keys only (no kid, wrong issuer: refused).
  assert.deepEqual(await outcome(both.verify(await sign({ ...ADULT, tenant: "site-a" }))), { rejected: "key" });
  assert.equal((await both.verify(await sign(ADULT))).tenantId, "tenant-a", "another tenant still goes to the global verifier");
});
