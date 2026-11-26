/**
 * C6 independent probe (sub-checker). Real started server (startApi over the in-memory fake Mongo), real HTTP over a local port with node:http so that
 * two Origin header lines can really be sent. All names, keys and addresses are synthetic.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { appendFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { MockLiveProvider } from "@vc/providers";
import { createJwtVerifier, jwtConfigFromEnv } from "../../../../apps/api/src/auth.js";
import { startApi } from "../../../../apps/api/src/index.js";
import { addPartner, createMongoPartnerStore, revokePartner } from "../../../../apps/api/src/partners.js";
import { SKILLS_DIR, cleanupGates, gatesFixture, kbAnswerProvider, studentVerifier } from "../../../../apps/api/tests/chat-fixtures.js";

const OUT = new URL("./probe-run.txt", import.meta.url);
const PEPPER = "synthetic-pepper-".padEnd(40, "x");
const T0 = Date.parse("2026-11-01T10:00:00.000Z");
const A = "https://site-a.example";
const B = "https://site-b.example";
const R = "https://site-r.example";
const Z = "https://site-z.example";
const EVIL = "https://evil.example";
const STU = "stu-9";
const VOICE = (s = STU) => `/v1/students/${s}/chat/threads/th-1/voice/sessions`;
const THREADS = (s = STU) => `/v1/students/${s}/chat/threads`;

const pair = () => ({ rsa: generateKeyPairSync("rsa", { modulusLength: 2048 }), ec: generateKeyPairSync("ec", { namedCurve: "prime256v1" }) });
const pem = (k: { publicKey: import("node:crypto").KeyObject }) => k.publicKey.export({ type: "spki", format: "pem" }).toString();
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ka = generateKeyPairSync("rsa", { modulusLength: 2048 });
const kb = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const kr = generateKeyPairSync("rsa", { modulusLength: 2048 });
const kz = generateKeyPairSync("rsa", { modulusLength: 2048 });
void pair;
const CFG: Record<string, { kp: ReturnType<typeof generateKeyPairSync>; alg: string; iss: string; aud: string; kid: string }> = {
  "site-a": { kp: ka, alg: "RS256", iss: "https://site-a.synthetic.test", aud: "vc-site-a", kid: "ka" },
  "site-b": { kp: kb, alg: "ES256", iss: "https://site-b.synthetic.test", aud: "vc-site-b", kid: "kb" },
  "site-r": { kp: kr, alg: "RS256", iss: "https://site-r.synthetic.test", aud: "vc-site-r", kid: "kr" },
  "site-z": { kp: kz, alg: "RS256", iss: "https://site-z.synthetic.test", aud: "vc-site-z", kid: "kz" },
};

async function tok(pid: string, o: { claims?: Record<string, unknown>; key?: import("node:crypto").KeyObject; alg?: string; exp?: number; secret?: Uint8Array } = {}): Promise<string> {
  const c = CFG[pid]!;
  const alg = o.alg ?? c.alg;
  const b = new SignJWT({ tenant: pid, studentId: STU, role: "student", age: 25, guardianConsent: false, ...(o.claims ?? {}) })
    .setProtectedHeader({ alg, kid: c.kid })
    .setIssuer(c.iss)
    .setAudience(c.aud)
    .setIssuedAt(o.exp ? o.exp - 700 : undefined)
    .setExpirationTime(o.exp ?? Math.floor(Date.now() / 1000) + 600)
    .setJti(`jti-${Math.random().toString(16).slice(2)}`);
  return b.sign(o.secret ?? o.key ?? (c.kp.privateKey as import("node:crypto").KeyObject));
}
const b64u = (s: string) => Buffer.from(s).toString("base64url");

type H = Record<string, string | string[]>;
type Res = { status: number; headers: Record<string, string | string[] | undefined>; body: string };
function hit(port: number, method: string, path: string, headers: H): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers, agent: false }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end(method === "POST" ? "{}" : undefined);
  });
}

let mismatches = 0;
function log(line: string) {
  appendFileSync(OUT, line + "\n");
}
const s1 = (v: string | string[] | undefined) => (v === undefined ? "-" : Array.isArray(v) ? v.join("|") : v);
type Exp = { status?: number; acao?: string | null; acaoAny?: boolean };

test("C6 independent probe over the started server", async () => {
  writeFileSync(OUT, "C6 probe run (synthetic; started server, real HTTP, node:http)\n");
  const fake = createFakeMongoClient();
  const gates = gatesFixture({ gProd: "Answered: 2026-10-16T10:10:00+05:30 - c - all three including voice\n" });
  const port = await new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const ctx = { pepper: PEPPER, now: () => new Date(T0) };
  const keys: Record<string, { pub: string; srv: string }> = {};
  for (const [id, origin] of [["site-a", A], ["site-b", B], ["site-r", R], ["site-z", Z]] as const) {
    const added = await addPartner(store, { name: id, origins: [origin], id }, ctx);
    keys[id] = added.keys;
    const c = CFG[id]!;
    await store.update(id, { studentToken: { issuer: c.iss, audience: c.aud, rev: 1, keys: [{ kid: c.kid, pem: pem(c.kp as { publicKey: import("node:crypto").KeyObject }) }] } } as never);
  }
  await revokePartner(store, "site-r");
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_VOICE_ENABLED: "true", VC_PARTNER_KEY_PEPPER: PEPPER, VC_RESERVED_TENANT_IDS: "site-z" },
    {
      clientFactory: () => fake.client,
      http: {
        port,
        verifier: createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_PUBLIC_KEY: pem(stranger) })),
        provider: kbAnswerProvider(),
        skillsDir: SKILLS_DIR,
        voice: { live: new MockLiveProvider(), crisis: {}, wsSecret: new Uint8Array(randomBytes(32)), wsBaseUrl: `ws://127.0.0.1:${port}`, verifier: studentVerifier(), gatesDir: gates.gates },
      } as any,
    },
  );
  try {
    const row = async (label: string, method: string, path: string, headers: H, exp: Exp = {}): Promise<Res> => {
      const r = await hit(port, method, path, headers);
      const acao = s1(r.headers["access-control-allow-origin"]);
      const bad: string[] = [];
      if (exp.status !== undefined && r.status !== exp.status) bad.push(`status want ${exp.status}`);
      if (exp.acao !== undefined && acao !== (exp.acao === null ? "-" : exp.acao)) bad.push(`acao want ${exp.acao}`);
      if (exp.acaoAny === false && acao !== "-") bad.push("acao want none");
      if (acao === "*" || s1(r.headers["access-control-allow-credentials"]) !== "-") bad.push("STAR-OR-CREDENTIALS");
      if (bad.length) mismatches += 1;
      log(`${bad.length ? "MISMATCH" : "ok      "} | ${label} | ${method} ${path.replace(/\/th-1.*/, "/th-1/..")} | status=${r.status} acao=${acao} vary=${s1(r.headers.vary)} creds=${s1(r.headers["access-control-allow-credentials"])} wwwauth=${s1(r.headers["www-authenticate"])} body=${r.body.slice(0, 70)}${bad.length ? " | " + bad.join(",") : ""}`);
      return r;
    };
    const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
    const tokA = await tok("site-a");
    const UNI = '{"error":"unauthorized"}';

    log("== a) valid site-a token from site-a's listed address");
    const a1 = await row("a voice-session", "POST", VOICE(), { origin: A, ...bearer(tokA) }, { acao: A });
    assert.match(s1(a1.headers.vary), /Origin/i);
    await row("a threads", "POST", THREADS(), { origin: A, ...bearer(tokA) }, { acao: A });
    log("== g) no Origin header; another student's path; wrong-method/other inner statuses");
    await row("g no-origin script", "POST", VOICE(), { ...bearer(tokA) }, { acao: null });
    await row("g other student's path from listed addr", "POST", VOICE("stu-8"), { origin: A, ...bearer(tokA) });
    await row("g GET threads from listed addr", "GET", THREADS(), { origin: A, ...bearer(tokA) });

    log("== b) verified site-a token from addresses not on site-a's own list: wrapper 401, no header, uniform body");
    const bOrigins: Array<[string, string | string[]]> = [
      ["site-b listed addr (another partner)", B], ["unlisted", EVIL], ["Origin: null", "null"], ["empty Origin", ""],
      ["upper-case host+scheme", "HTTPS://SITE-A.EXAMPLE"], ["mixed case host", "https://SITE-A.example"], ["other port", A + ":8443"], ["other scheme", "http://site-a.example"],
      ["trailing dot", A + "."], ["trailing slash", A + "/"], ["with path", A + "/x"], ["two Origin lines (real)", [A, EVIL]], ["two Origin lines (real, same)", [A, A]], ["revoked partner's addr", R],
    ];
    for (const [name, o] of bOrigins) {
      const r = await row("b " + name, "POST", VOICE(), { origin: o, ...bearer(tokA) }, { status: 401, acao: null });
      if (r.body !== UNI) { mismatches += 1; log("MISMATCH body " + r.body); }
    }
    // in-process array form is covered by tests/partners.test.ts (corsReq with an array); node joins repeated Origin lines into one string, see rows above.

    log("== c) server key / page key: never an access-control-allow-origin");
    for (const [label, hdr] of [
      ["srv bearer", { authorization: `Bearer ${keys["site-a"]!.srv}` }], ["srv x-vc-key", { "x-vc-key": keys["site-a"]!.srv }],
      ["pub x-vc-key", { "x-vc-key": keys["site-a"]!.pub }], ["pub bearer", { authorization: `Bearer ${keys["site-a"]!.pub}` }],
    ] as const) {
      for (const o of [A, B, EVIL]) await row(`c ${label} from ${o}`, "POST", VOICE(), { origin: o, ...hdr }, { acao: null });
      await row(`c ${label} from ${A} on threads`, "POST", THREADS(), { origin: A, ...hdr }, { acao: null });
    }

    log("== d) tokens that do not verify: from listed addr -> readable 401; from unlisted/null/empty/repeated -> no header");
    const nowS = Math.floor(Date.now() / 1000);
    const noneTok = `${b64u(JSON.stringify({ alg: "none", typ: "JWT" }))}.${b64u(JSON.stringify({ tenant: "site-a", studentId: STU, role: "student", iss: CFG["site-a"]!.iss, aud: CFG["site-a"]!.aud, exp: nowS + 600 }))}.`;
    const unverified: Array<[string, string]> = [
      ["forged signature", await tok("site-a", { key: stranger.privateKey })],
      ["expired", await tok("site-a", { exp: nowS - 100 })],
      ["alg none", noneTok],
      ["HS256 with public key text as secret", await tok("site-a", { alg: "HS256", secret: new TextEncoder().encode(pem(ka)) })],
      ["wrong tenant (not a partner)", await tok("site-a", { claims: { tenant: "tenant-x" } })],
      ["staff role", await tok("site-a", { claims: { role: "counsellor" } })],
      ["vck_x bearer", "vck_x"],
      ["garbage", "not-a-token"],
      ["revoked partner's valid token", await tok("site-r")],
      ["reserved-id partner's valid token", await tok("site-z")],
    ];
    for (const [name, t] of unverified) {
      for (const [who, o] of [["own addr", A], ["other partner's addr", B]] as const) {
        // vck_x never reaches the verifier: the inner handler judges it, and the wrapper adds no header (rule: a vck_ bearer never gets it)
        const want = name === "vck_x bearer" ? null : o;
        // a staff token is judged by the inner handler as 403 (not a 401): it never gets the readable header
        if (name === "staff role") { await row(`d ${name} from ${who}`, "POST", VOICE(), { origin: o, ...bearer(t) }, { status: 403, acao: null }); continue; }
        await row(`d ${name} from ${who}`, "POST", VOICE(), { origin: o, ...bearer(t) }, { status: 401, acao: want });
      }
      for (const [who, o] of [["unlisted", EVIL], ["null", "null"], ["empty", ""], ["repeated real", [A, B]], ["revoked partner's addr", R], ["reserved partner's addr", Z]] as Array<[string, string | string[]]>) {
        await row(`d ${name} from ${who}`, "POST", VOICE(), { origin: o, ...bearer(t) }, { status: name === "staff role" ? 403 : 401, acao: null });
      }
      await row(`d ${name} no Origin`, "POST", VOICE(), { ...bearer(t) }, { status: name === "staff role" ? 403 : 401, acao: null });
    }
    // reserved partner's address alone does not count: no preflight grant either
    log("== d2) reserved partner (site-z, id reserved by env) address must not count");
    await row("d2 any token from reserved partner's own addr", "POST", VOICE(), { origin: Z, ...bearer("not-a-token") }, { status: 401, acao: null });
    await row("d2 preflight from reserved partner's addr", "OPTIONS", VOICE(), { origin: Z, "access-control-request-method": "POST" }, { acao: null });

    log("== e) preflights");
    const chatPaths = [THREADS(), THREADS() + "/th-1", THREADS() + "/th-1/turns", VOICE(), `/v1/students/${STU}/chat/profile`, `/v1/students/${STU}/chat/profile/facts/f-1/decision`];
    for (const p of chatPaths) {
      for (const [who, o, want] of [["site-a", A, A], ["site-b (other listed)", B, B], ["unlisted", EVIL, null], ["null", "null", null], ["empty", "", null], ["repeated real", [A, B] as string[], null], ["revoked partner", R, null], ["reserved partner", Z, null]] as Array<[string, string | string[], string | null]>) {
        await row(`e chat preflight ${who}`, "OPTIONS", p, { origin: o, "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" }, { acao: want });
      }
    }
    for (const p of [`/v1/students/${STU}/chat/threads/th-1/voice/stream`, `/v1/students/${STU}/openapi`, `/v1/students/${STU}/sessions/s-1/scribe`, `/v1/students/${STU}/erasure-requests`, "/v1/students/stu-9/profile", "/v1/counsellors/c-1/students", "/v1/openapi.json", "/v1/students"]) {
      for (const o of [A, B]) await row(`e non-chat preflight from ${o}`, "OPTIONS", p, { origin: o, "access-control-request-method": "POST" }, { acao: null });
      await row("e non-chat POST verified token from site-a", "POST", p, { origin: A, ...bearer(tokA) }, { acao: null });
    }

    log("== f) body of readable 401 identical to a foreign address's 401");
    const readable = await hit(port, "POST", VOICE(), { origin: A, ...bearer("not-a-token") });
    const opaque = await hit(port, "POST", VOICE(), { origin: EVIL, ...bearer("not-a-token") });
    const verifiedForeign = await hit(port, "POST", VOICE(), { origin: B, ...bearer(tokA) });
    log(`f readable.body=${readable.body} | foreign(unverified).body=${opaque.body} | foreign(verified).body=${verifiedForeign.body}`);
    log(`f header-sets: readable=${Object.keys(readable.headers).sort().join(",")}`);
    log(`f header-sets: unlisted-unverified=${Object.keys(opaque.headers).sort().join(",")}`);
    log(`f header-sets: verified-foreign=${Object.keys(verifiedForeign.headers).sort().join(",")}`);
    assert.equal(readable.body, opaque.body);
    assert.equal(readable.body, verifiedForeign.body);

    log("== R-b oracle: what a page on site-b's listed address can observe about a site-a token");
    const oValid = await hit(port, "POST", VOICE(), { origin: B, ...bearer(tokA) });
    const oForged = await hit(port, "POST", VOICE(), { origin: B, ...bearer(await tok("site-a", { key: stranger.privateKey })) });
    const oExpired = await hit(port, "POST", VOICE(), { origin: B, ...bearer(await tok("site-a", { exp: nowS - 100 })) });
    log(`oracle from site-b page: valid site-a token -> status=${oValid.status} acao=${s1(oValid.headers["access-control-allow-origin"])} (browser: opaque, fetch rejects)`);
    log(`oracle from site-b page: forged token      -> status=${oForged.status} acao=${s1(oForged.headers["access-control-allow-origin"])} (browser: readable 401)`);
    log(`oracle from site-b page: expired token     -> status=${oExpired.status} acao=${s1(oExpired.headers["access-control-allow-origin"])} (browser: readable 401)`);
    const oUnlistedValid = await hit(port, "POST", VOICE(), { origin: EVIL, ...bearer(tokA) });
    const oUnlistedForged = await hit(port, "POST", VOICE(), { origin: EVIL, ...bearer("not-a-token") });
    log(`oracle from UNLISTED page: valid -> acao=${s1(oUnlistedValid.headers["access-control-allow-origin"])}; forged -> acao=${s1(oUnlistedForged.headers["access-control-allow-origin"])} (both opaque: no oracle)`);
    log(`TOTAL MISMATCHES=${mismatches}`);
    assert.equal(mismatches, 0, "see probe-run.txt");
  } finally {
    await api.stop();
    cleanupGates(gates);
  }
});
