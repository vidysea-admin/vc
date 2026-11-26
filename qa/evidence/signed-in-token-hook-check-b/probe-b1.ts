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
  const global = refuseTenantClaims(createStudentJwtVerifier(studentJwtConfigFromEnv({ [STUDENT_JWT_ENV.issuer]: "https://glob", [STUDENT_JWT_ENV.audience]: "g", [STUDENT_JWT_ENV.publicKey]: pemOf(stranger.publicKey) })), async (t) => w.registry.isPartnerTenantClaim(t));
  const pv = createPartnerStudentVerifier(w.registry, global);

  // ---- C1
  const r1 = await pv.verify(await mk({ claims: { age: 30, guardianConsent: false } }));
  check("C1 RS256 adult", JSON.stringify(r1) === JSON.stringify({ tenantId: "site-a", studentId: "stu-1", role: "student", minor: false, guardianConsent: false }), JSON.stringify(r1));
  const r2 = await pv.verify(await mk({ key: ecA.privateKey, alg: "ES256", kid: "a2", claims: { studentId: "stu-9", age: 16, guardianConsent: true } }));
  check("C1 ES256 minor with consent", JSON.stringify(r2) === JSON.stringify({ tenantId: "site-a", studentId: "stu-9", role: "student", minor: true, guardianConsent: true }), JSON.stringify(r2));
  const r3 = await pv.verify(await mk({ key: rsaB.privateKey, kid: "b1", tenant: "site-b", iss: ISS_B, aud: AUD_B, claims: { age: 17, guardianConsent: false } }));
  check("C1 site B own token, minor no consent", r3.tenantId === "site-b" && r3.minor === true && r3.guardianConsent === false);
  const r4 = await pv.verify(await mk({ claims: { age: undefined, isMinor: undefined } }));
  check("C1 no age -> minor", r4.minor === true);
  const r5 = await pv.verify(await mk({ claims: { age: 20, guardianConsent: "true" } }));
  check("C1 consent must be boolean true", r5.guardianConsent === false);

  // ---- C2/C3 verifier level, each reason
  const at = sec();
  const none = `${Buffer.from('{"alg":"none","kid":"a1"}').toString("base64url")}.${Buffer.from(JSON.stringify({ tenant: "site-a", studentId: "stu-1", role: "student", iss: ISS_A, aud: AUD_A, iat: at, exp: at + 300, jti: "x" })).toString("base64url")}.`;
  const nonSig = `${none}x`;
  const rows: Array<[string, string]> = [
    ["A key, B tenant (site B record, A's key)", await mk({ tenant: "site-b", iss: ISS_B, aud: AUD_B, kid: "b1" })],
    ["B key, A tenant under a1", await mk({ key: rsaB.privateKey })],
    ["B key, A tenant under B's kid b1", await mk({ key: rsaB.privateKey, kid: "b1" })],
    ["A key under kid a2 (ec kid) RS256", await mk({ kid: "a2" })],
    ["ES256 header on RSA kid", await mk({ key: ecA.privateKey, alg: "ES256", kid: "a1" })],
    ["expired", await mk({ iat: at - 1200, exp: at - 600 })],
    ["expired 31 s ago", await mk({ iat: at - 700, exp: at - 31 })],
    ["iat 31 s ahead", await mk({ iat: at + 31, exp: at + 600 })],
    ["nbf in the future", await mk({ claims: { nbf: at + 600 } })],
    ["alg none empty sig", none],
    ["alg none junk sig", nonSig],
    ["HS256 secret=public key text", await mk({ alg: "HS256", key: new TextEncoder().encode(pemOf(rsaA.publicKey)) })],
    ["HS256 secret=public key text, kid a2", await mk({ alg: "HS256", kid: "a2", key: new TextEncoder().encode(pemOf(ecA.publicKey)) })],
    ["unknown kid", await mk({ kid: "zzz" })],
    ["no kid", await mk({ kid: null })],
    ["wrong issuer", await mk({ iss: "https://x" })],
    ["wrong audience", await mk({ aud: "x" })],
    ["lifetime 901", await mk({ iat: at, exp: at + 901 })],
    ["missing jti", await mk({ jti: null })],
    ["empty jti", await mk({ jti: "" })],
    ["missing iat", await mk({ iat: null, exp: at + 300 })],
    ["role counsellor", await mk({ claims: { role: "counsellor" } })],
    ["tenant partner with no key (site-c), signed by A key", await mk({ tenant: "site-c" })],
    ["tenant unknown, signed by stranger", await mk({ tenant: "nobody", key: stranger.privateKey })],
    ["huge token", "a.b." + "c".repeat(9000)],
    ["private-key-less garbage", "x.y.z"],
  ];
  const reasons: string[] = [];
  for (const [n, t] of rows) {
    let res = "ACCEPTED";
    try { await pv.verify(t); } catch (e) { res = e instanceof AuthError ? e.reason : "OTHER:" + textOf(e); }
    reasons.push(`${n} => ${res}`);
    check(`C3 refused: ${n}`, res !== "ACCEPTED" && !res.startsWith("OTHER"), res);
  }
  // boundaries accepted
  for (const [n, o] of [["lifetime exactly 900", { iat: at, exp: at + 900 }], ["iat 30 s ahead", { iat: at + 30, exp: at + 630 }]] as const) {
    let ok = true; try { await pv.verify(await mk(o)); } catch { ok = false; }
    check(`C3 boundary accepted: ${n}`, ok);
  }

  // ---- C2/C3/C5 through the real chat handler, with a store spy (dbForTenant calls)
  const { db } = createFakeDb();
  let dbCalls = 0;
  const cw = chatWorld({ deps: { verifier: pv, dbForTenant: (t) => { dbCalls++; return tenantScopedDb(db, t); } } });
  const bodies = new Set<string>();
  for (const [n, t] of rows) {
    if (n.startsWith("role")) continue;
    if (n.includes("huge") ) continue;
    const res = await call(cw, "POST", threadsPath("stu-1"), { token: t });
    bodies.add(`${res.status} ${res.body} ${JSON.stringify(res.headers)}`);
    if (res.status !== 401) check(`route 401 for ${n}`, false, String(res.status));
  }
  check("route: one uniform 401 (status+body+headers identical) for every bad class", bodies.size === 1, [...bodies].slice(0, 3).join(" | "));
  const roleRes = await call(cw, "POST", threadsPath("stu-1"), { token: await mk({ claims: { role: "counsellor" } }) });
  log(`INFO role counsellor through route: ${roleRes.status} ${roleRes.body}`);
  check("route: dbForTenant never called for refused tokens", dbCalls === 0, String(dbCalls));
  const good = await mk();
  const created = await call(cw, "POST", threadsPath("stu-1"), { token: good });
  check("route positive control 201", created.status === 201, `${created.status} ${created.body}`);
  const callsAfterOwn = dbCalls;
  // C5 on every student chat route
  const th = created.json.threadId as string;
  const routes: Array<[string, string, unknown?]> = [
    ["GET", threadsPath("stu-2")], ["POST", threadsPath("stu-2"), {}], ["GET", `${threadsPath("stu-2")}/${th}`],
    ["POST", turnsPath("stu-2", th), { text: "hi" }], ["GET", profilePath("stu-2")], ["POST", `${profilePath("stu-2")}/facts/f1/decision`, { decision: "confirm" }],
    ["GET", threadsPath("stu-1.")], ["GET", threadsPath("STU-1")], ["GET", threadsPath("stu-1%20")], ["GET", threadsPath("stu%2D1")],
  ];
  for (const [m, p, body] of routes) {
    const before = dbCalls;
    const res = await call(cw, m, p, { token: good, ...(body !== undefined ? { body } : {}) });
    check(`C5 ${m} ${p.replace(/\/threads\/.*/, "/threads/..")}`, res.status === 404 && dbCalls === before, `${res.status} dbCalls+${dbCalls - before}`);
  }

  // ---- C4 clock edge, removal, third key etc.
  const w2 = await world();
  const pv2 = createPartnerStudentVerifier(w2.registry);
  const tA1 = await mk({}), tA2 = await mk({ key: ecA.privateKey, alg: "ES256", kid: "a2" });
  const v = async (t: string) => { try { return (await pv2.verify(t)).studentId; } catch (e) { return e instanceof AuthError ? "refused:" + e.reason : "ERR"; } };
  check("C4 both keys work", (await v(tA1)) === "stu-1" && (await v(tA2)) === "stu-1");
  await removeStudentTokenKey(w2.store, "site-a", "a1");
  w2.clock.ms += 59_999;
  check("C4 at 59.999 s old list may still answer", (await v(tA1)) === "stu-1");
  w2.clock.ms += 1;
  check("C4 at 60 s removed key refused", (await v(tA1)) === "refused:key");
  check("C4 other key untouched", (await v(tA2)) === "stu-1");
  // fresh registry cache: remove, then exactly 60 s after the cache was LOADED
  const w3 = await world();
  const pv3 = createPartnerStudentVerifier(w3.registry);
  await pv3.verify(await mk());
  await removeStudentTokenKey(w3.store, "site-a", "a1");
  w3.clock.ms += 30_000;
  const still = await pv3.verify(await mk()).then(() => "ok", () => "refused");
  w3.clock.ms += 30_000;
  const gone = await pv3.verify(await mk()).then(() => "ok", () => "refused");
  log(`INFO C4 cache: +30s ${still}, +60s ${gone}`);
  check("C4 +60s refused", gone === "refused");

  // writes: third key, repeated kid, private key, P-384, RSA 1024, issuer change, key text in errors
  const w4 = await world();
  const before4 = JSON.stringify(await w4.store.get("site-a"));
  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["third key", () => setStudentTokenKey(w4.store, "site-a", { kid: "a3", pem: pemOf(rsaA2.publicKey) })],
    ["repeated kid", async () => { await removeStudentTokenKey(w4.store, "site-a", "a2"); return setStudentTokenKey(w4.store, "site-a", { kid: "a1", pem: pemOf(rsaA2.publicKey) }); }],
  ];
  for (const [n, f] of attempts) {
    let err = ""; try { await f(); } catch (e) { err = textOf(e); }
    check(`C4 refused: ${n}`, err !== "", err);
    check(`C4 no key text in error: ${n}`, noKeyText(err), err);
  }
  const w5 = await world();
  await removeStudentTokenKey(w5.store, "site-a", "a2");
  const priv = (rsaA2.privateKey.export({ type: "pkcs8", format: "pem" }) as string);
  const p384 = generateKeyPairSync("ec", { namedCurve: "secp384r1" });
  const rsa1024 = generateKeyPairSync("rsa", { modulusLength: 1024 });
  const ed = generateKeyPairSync("ed25519");
  const snap = JSON.stringify(await w5.store.get("site-a"));
  for (const [n, pem] of [["private key", priv], ["P-384", pemOf(p384.publicKey)], ["RSA 1024", pemOf(rsa1024.publicKey)], ["ed25519", pemOf(ed.publicKey)], ["private key wrapped in public header", priv.replace(/PRIVATE KEY/g, "PUBLIC KEY")], ["oversize", "-----BEGIN PUBLIC KEY-----\n" + "A".repeat(5000)], ["garbage", "-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----"]] as const) {
    let err = ""; try { await setStudentTokenKey(w5.store, "site-a", { kid: "zz", pem }); } catch (e) { err = textOf(e); }
    check(`C4 refused: ${n}`, err !== "", err);
    check(`C4 no key text in error: ${n}`, noKeyText(err) && !err.includes(pem.slice(30, 60)), err);
  }
  check("C4 nothing written by refusals", JSON.stringify(await w5.store.get("site-a")) === snap);
  for (const [n, o] of [["other issuer", { issuer: "https://other" }], ["other audience", { audience: "other" }]] as const) {
    let err = ""; try { await setStudentTokenKey(w5.store, "site-a", { kid: "a9", pem: pemOf(rsaA2.publicKey), ...o }); } catch (e) { err = textOf(e); }
    check(`C4 refused while a key is stored: ${n}`, /locked|issuer|audience/.test(err), err);
  }
  check("C4 still nothing written", JSON.stringify(await w5.store.get("site-a")) === snap);
  // CLI output
  const lines: string[] = [];
  try {
    const fs = { readFile: async () => pemOf(rsaA2.publicKey), fileSize: async () => 500 } as any;
    const o = await runPartnerCli(["token-key", "list", "site-a"], { store: w5.store, pepper: PEPPER, now: () => new Date(), ...fs } as any);
    lines.push(...o);
  } catch (e) { lines.push("CLI-ERR " + textOf(e)); }
  log("INFO CLI list output: " + lines.join(" / ").slice(0, 300));
  check("C4 CLI list shows no key text", noKeyText(lines.join("\n")));
  // concurrent writes
  const w6 = await world();
  await removeStudentTokenKey(w6.store, "site-a", "a2");
  const k1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const rs = await Promise.allSettled([setStudentTokenKey(w6.store, "site-a", { kid: "c1", pem: pemOf(k1.publicKey) }), setStudentTokenKey(w6.store, "site-a", { kid: "c2", pem: pemOf(ecA.publicKey) })]);
  const kids = ((await w6.store.get("site-a")) as any).studentToken.keys.map((k: any) => k.kid).sort();
  log(`INFO concurrent: ${rs.map((r) => r.status).join(",")} kids=${kids.join(",")}`);
  check("C4 same-moment writes: at most 2 keys and no lost write (a1 + exactly one of c1/c2 only if capacity; else refusal)", kids.length <= 2 && kids.includes("a1"));
  const w7 = await world();
  await removeStudentTokenKey(w7.store, "site-a", "a1"); await removeStudentTokenKey(w7.store, "site-a", "a2");
  const rs7 = await Promise.allSettled([setStudentTokenKey(w7.store, "site-a", { kid: "c1", pem: pemOf(rsaA2.publicKey), issuer: ISS_A, audience: AUD_A }), setStudentTokenKey(w7.store, "site-a", { kid: "c2", pem: pemOf(ecA.publicKey), issuer: ISS_A, audience: AUD_A })]);
  const kids7 = ((await w7.store.get("site-a")) as any).studentToken.keys.map((k: any) => k.kid).sort();
  check("C4 two writes at the same moment both land", rs7.every((r) => r.status === "fulfilled") && kids7.join() === "c1,c2", `${rs7.map((r) => r.status)} ${kids7}`);

  // ---- C6 through the browser wrapper over the real chat handler
  const w8 = await world();
  const pv8 = createPartnerStudentVerifier(w8.registry);
  const cw8 = chatWorld({ deps: { verifier: pv8, partners: w8.registry } });
  const h = withPartnerRoutes(cw8.handler, w8.registry, pv8);
  const req = (method: string, headers: Record<string, string | string[]>, path = threadsPath("stu-1"), body?: unknown) => ({ ...chatRequest(method, path, body !== undefined ? { body } : {}), headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers } as any });
  const tokA = await mk();
  const acao = (r: { headers: Record<string, string> }) => r.headers["access-control-allow-origin"];
  const acac = (r: { headers: Record<string, string> }) => Object.keys(r.headers).filter((k) => k.toLowerCase() === "access-control-allow-credentials");
  const ok = await h(req("POST", { origin: ORIGIN_A, authorization: `Bearer ${tokA}` }, undefined, {}));
  check("C6 allowed address: 201 + header, vary Origin, no credentials", ok.status === 201 && acao(ok) === ORIGIN_A && /Origin/i.test(ok.headers.vary ?? "") && acac(ok).length === 0, `${ok.status} ${JSON.stringify(ok.headers)}`);
  const foreign = ["https://evil.example", ORIGIN_B, "null", "", "https://SITE-A.example", "https://site-a.example:443", "http://site-a.example", "https://site-a.example.", "https://site-a.example/", " https://site-a.example", "https://site-a.example, https://evil.example"];
  for (const o of foreign) {
    const r = await h(req("POST", { origin: o, authorization: `Bearer ${tokA}` }, undefined, {}));
    check(`C6 verified token from ${JSON.stringify(o)} -> 401, no header`, r.status === 401 && acao(r) === undefined && acac(r).length === 0, `${r.status} ${acao(r)}`);
  }
  const two = await h(req("POST", { origin: [ORIGIN_A, ORIGIN_A], authorization: `Bearer ${tokA}` }, undefined, {}));
  check("C6 two Origin headers (verified) -> 401 no header", two.status === 401 && acao(two) === undefined, `${two.status}`);
  const noOrigin = await h(req("POST", { authorization: `Bearer ${tokA}` }, undefined, {}));
  log(`INFO no-Origin verified call: ${noOrigin.status} acao=${acao(noOrigin)}`);
  // server keys
  const srvA = w8.a.keys.srv, pubA = w8.a.keys.pub;
  for (const [n, hd] of [["srv bearer own origin", { origin: ORIGIN_A, authorization: `Bearer ${srvA}` }], ["srv bearer foreign", { origin: "https://evil.example", authorization: `Bearer ${srvA}` }], ["srv x-vc-key", { origin: ORIGIN_A, "x-vc-key": srvA, authorization: `Bearer ${tokA}` }], ["pub bearer", { origin: ORIGIN_A, authorization: `Bearer ${pubA}` }], ["srv bearer, bad student headers (401/400 path)", { origin: ORIGIN_A, authorization: `Bearer vck_srv_site-a_${"x".repeat(43)}` }], ["srv uppercase scheme", { origin: ORIGIN_A, authorization: `bearer ${srvA}` }]] as const) {
    const r = await h(req("POST", hd as any, undefined, {}));
    check(`C6 server key never gets header: ${n}`, acao(r) === undefined && acac(r).length === 0, `${r.status} ${acao(r)}`);
  }
  // unverified tokens
  const forged = await mk({ key: stranger.privateKey });
  for (const [n, o, tk, want] of [["forged from own listed", ORIGIN_A, forged, true], ["forged from other partner's listed", ORIGIN_B, forged, true], ["forged from unlisted", "https://evil.example", forged, false], ["forged from null", "null", forged, false], ["forged from empty", "", forged, false], ["garbage token listed", ORIGIN_A, "garbage", true], ["no Authorization header listed", ORIGIN_A, "", false]] as const) {
    const r = await h(req("POST", { origin: o, ...(tk ? { authorization: `Bearer ${tk}` } : {}) }, undefined, {}));
    const has = acao(r) === o && o !== "";
    check(`C6 readable 401 ${n}: 401 ${want ? "WITH" : "without"} header, no data`, r.status === 401 && has === want && acac(r).length === 0 && !/threadId/.test(r.body), `${r.status} acao=${acao(r)}`);
  }
  const rep = await h(req("POST", { origin: [ORIGIN_A, ORIGIN_A], authorization: `Bearer ${forged}` }, undefined, {}));
  check("C6 forged + two Origin headers -> no header", acao(rep) === undefined, `${rep.status} ${acao(rep)}`);
  // preflight
  for (const [o, want] of [[ORIGIN_A, true], [ORIGIN_B, true], ["https://evil.example", false], ["null", false], ["https://site-a.example.", false], ["https://SITE-A.example", false], ["", false], ["https://site-c.example", true]] as const) {
    const r = await h(req("OPTIONS", { origin: o, "access-control-request-method": "POST" }));
    check(`C6 preflight ${JSON.stringify(o)}`, (acao(r) === o && o !== "") === want && acac(r).length === 0, `${r.status} ${acao(r)}`);
  }
  const prRep = await h(req("OPTIONS", { origin: [ORIGIN_A, ORIGIN_A] }));
  check("C6 preflight two Origin headers -> none", acao(prRep) === undefined);
  // revoked partner's address and token
  await revokePartner(w8.store, "site-b");
  w8.clock.ms += 61_000;
  const tokB = await mk({ key: rsaB.privateKey, kid: "b1", tenant: "site-b", iss: ISS_B, aud: AUD_B });
  const rb = await h(req("POST", { origin: ORIGIN_B, authorization: `Bearer ${tokB}` }, undefined, {}));
  check("C6 revoked partner's token from its address: 401 no header", rb.status === 401 && acao(rb) === undefined, `${rb.status} ${acao(rb)}`);
  const rbf = await h(req("POST", { origin: ORIGIN_B, authorization: `Bearer ${forged}` }, undefined, {}));
  check("C6 forged token from revoked partner's address: no header", acao(rbf) === undefined, `${rbf.status} ${acao(rbf)}`);
  const pb = await h(req("OPTIONS", { origin: ORIGIN_B }));
  check("C6 preflight for revoked partner's address: none", acao(pb) === undefined);
  // reserved partner id: a partner whose id is reserved
  const w9 = await world();
  const regRes = createPartnerRegistry({ store: w9.store, pepper: PEPPER, nowMs: () => w9.clock.ms, reservedIds: ["site-a"] });
  check("C6 reserved id: originAllowedByAnyPartner false for its address", (await regRes.originAllowedByAnyPartner(ORIGIN_A)) === false);
  const pvR = createPartnerStudentVerifier(regRes);
  const hR = withPartnerRoutes(chatWorld({ deps: { verifier: pvR } }).handler, regRes, pvR);
  const rr = await hR(req("POST", { origin: ORIGIN_A, authorization: `Bearer ${tokA}` }, undefined, {}));
  check("C6 reserved id token: 401 no header", rr.status === 401 && acao(rr) === undefined, `${rr.status} ${acao(rr)}`);

  writeFileSync(process.argv[2] ?? "probe-b1.out", out.join("\n") + "\n");
  log(`DONE bad=${bad}`);
  process.exit(bad === 0 ? 0 : 1);
}
main().catch((e) => { console.log("PROBE CRASH", e); process.exit(2); });
