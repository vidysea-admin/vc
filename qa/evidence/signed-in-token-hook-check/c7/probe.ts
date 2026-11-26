// C7 independent probe (sub-checker). Synthetic only: fake placeholders, loopback ephemeral ports.
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { SignJWT } from "jose";
import { WebSocket } from "ws";
import { createChatThread, tenantScopedDb } from "@vc/db";
import { createFakeDb } from "@vc/db/testing";
import { createPartnerStudentVerifier } from "../../../../apps/api/src/auth.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry, withPartnerRoutes } from "../../../../apps/api/src/partners.js";
import type { VoiceApiDeps } from "../../../../apps/api/src/voice.js";
import type { ApiHandler, ApiResponse } from "../../../../apps/api/src/server.js";
import { chatRequest, studentToken, studentVerifier, adult } from "../../../../apps/api/tests/chat-fixtures.js";
import { VoiceClient, voiceWorld, type ConnectResult, type VoiceWorld } from "../../../../apps/api/tests/voice-fixtures.js";

const PEPPER = "synthetic-pepper-".padEnd(40, "x");
const T0 = Date.parse("2026-11-01T10:00:00.000Z");
const ORIGIN = "https://site-a.example";
const OTHER_LISTED = "https://site-b.example";
const STUDENT = "stu-9";
const SITE_KEYS = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SITE_ISS = "https://site.synthetic.test";
const SITE_AUD = "vc-site";
const siteTok = (studentId: string) =>
  new SignJWT({ tenant: "pathlynks", studentId, role: "student", age: 25, guardianConsent: false })
    .setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(SITE_ISS).setAudience(SITE_AUD).setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + 600).setJti(`jti-${Math.random().toString(16).slice(2)}`).sign(SITE_KEYS.privateKey);

interface PV { w: VoiceWorld; handler: ApiHandler; srv: string; partnerId: string; dbCalls: string[]; sockets: WebSocket[]; close(): Promise<void> }
async function pvWorld(opts: { rpm?: number } = {}): Promise<PV> {
  const { db: pdb } = createFakeDb();
  const store = createMongoPartnerStore(pdb);
  const registry = createPartnerRegistry({ store, pepper: PEPPER, nowMs: () => T0 });
  const added = await addPartner(store, { name: "Pathlynks", origins: [ORIGIN, OTHER_LISTED] }, { pepper: PEPPER, now: () => new Date(T0) });
  await store.update(added.partner.partnerId, { studentToken: { issuer: SITE_ISS, audience: SITE_AUD, rev: 1, keys: [{ kid: "k1", pem: SITE_KEYS.publicKey.export({ type: "spki", format: "pem" }).toString() }] } } as never);
  const dbCalls: string[] = [];
  let holder!: VoiceWorld;
  const deps: Partial<VoiceApiDeps> = {
    partners: registry,
    verifier: createPartnerStudentVerifier(registry, studentVerifier()),
    dbForTenant: (tenantId) => { dbCalls.push(tenantId); return tenantScopedDb(holder.rawDb, tenantId); },
    ...(opts.rpm ? { limitsForTenant: () => ({ requestsPerMinute: opts.rpm }) } : {}),
  };
  const w = await voiceWorld({ deps });
  holder = w;
  const pv: PV = {
    w, handler: withPartnerRoutes(w.handler, registry, createPartnerStudentVerifier(registry)), srv: added.keys.srv, partnerId: added.partner.partnerId, dbCalls, sockets: [],
    async close() { for (const s of this.sockets) s.terminate(); await w.cleanup(); },
  };
  return pv;
}
async function send(pv: PV, path: string, o: Parameters<typeof chatRequest>[2] & { rawHeaders?: Record<string, unknown> } = {}) {
  const base = chatRequest("POST", path, o);
  const res: ApiResponse = await pv.handler({ ...base, headers: { ...base.headers, ...(o.rawHeaders ?? {}) } as never });
  let json: any; try { json = JSON.parse(res.body); } catch { json = undefined; }
  return Object.assign(res, { json });
}
const sess = (s: string, t: string) => `/v1/students/${s}/chat/threads/${t}/voice/sessions`;
async function thread(pv: PV, studentId = STUDENT) {
  return (await createChatThread(tenantScopedDb(pv.w.rawDb, pv.partnerId), { studentId, textStored: true }, { now: new Date(pv.w.clock.ms) })).threadId;
}
const claims = (tok: string) => JSON.parse(Buffer.from(tok.split(".")[1]!, "base64url").toString("utf8"));
/** Own raw socket: can send an EMPTY Origin header (the fixture drops "" values). */
function raw(pv: PV, token: string, threadId: string, headers: Record<string, string>, how: "header" | "protocol" = "header"): Promise<ConnectResult> {
  const url = `ws://127.0.0.1:${pv.w.port}/v1/students/${STUDENT}/chat/threads/${threadId}/voice/stream`;
  const h: Record<string, string> = { ...headers };
  if (how === "header") h.authorization = `Bearer ${token}`;
  const protocols = ["vc-voice-v1", ...(how === "protocol" ? [`vc-token.${token}`] : [])];
  return new Promise((resolve) => {
    const ws = new WebSocket(url, protocols, { headers: h });
    pv.sockets.push(ws);
    ws.on("unexpected-response", (_r, res) => { res.resume(); resolve({ ok: false, status: res.statusCode ?? 0 }); });
    ws.on("open", () => resolve({ ok: true, client: new VoiceClient(ws) }));
    ws.on("error", () => undefined);
  });
}

test("P1: site-token student mints on a listed address; session records exact Origin; every other address refused 403 before open; token not spent", async () => {
  const pv = await pvWorld();
  try {
    const th = await thread(pv);
    const site = await siteTok(STUDENT);
    const m = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: ORIGIN } });
    assert.equal(m.status, 201, m.body);
    const tok = m.json.token as string;
    assert.equal(claims(tok).origin, ORIGIN, "recorded exactly");
    const bad = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: "https://evil.example" } });
    assert.equal(bad.status, 401, "site token from unlisted address: uniform 401");
    assert.equal(bad.json.token, undefined);
    const before = pv.w.voice.stats().sockets;
    const variants: Array<[string, Record<string, string>]> = [
      ["other host", { origin: "https://evil.example" }],
      ["other listed host", { origin: OTHER_LISTED }],
      ["other scheme", { origin: "http://site-a.example" }],
      ["other port", { origin: "https://site-a.example:8443" }],
      ["explicit default port", { origin: "https://site-a.example:443" }],
      ["upper case", { origin: "https://SITE-A.example" }],
      ["trailing dot", { origin: "https://site-a.example." }],
      ["trailing slash", { origin: "https://site-a.example/" }],
      ["null", { origin: "null" }],
      ["empty string", { origin: "" }],
      ["no header", {}],
    ];
    for (const how of ["header", "protocol"] as const) {
      for (const [name, h] of variants) {
        const r = await raw(pv, tok, th, h, how);
        assert.deepEqual(r, { ok: false, status: 403 }, `${name} (${how})`);
        console.log(`P1 refused ${name} via ${how}: ${JSON.stringify(r)}`);
      }
    }
    assert.equal(pv.w.voice.stats().sockets, before, "no socket opened");
    const ok = await raw(pv, tok, th, { origin: ORIGIN });
    assert.equal(ok.ok, true, "same token still opens from the right address: not spent by the refusals");
    const second = await raw(pv, tok, th, { origin: ORIGIN });
    assert.deepEqual(second, { ok: false, status: 401 }, "single use after a real open");
    console.log("P1 right-address open after 22 refusals: ok; replay: 401");
  } finally { await pv.close(); }
});

test("P2: script mint (no Origin) ties to no address; socket without Origin for an address-bound session refused", async () => {
  const pv = await pvWorld();
  try {
    const th = await thread(pv);
    const bound = await send(pv, sess(STUDENT, th), { token: await siteTok(STUDENT), headers: { origin: ORIGIN } });
    assert.deepEqual(await raw(pv, bound.json.token, th, {}), { ok: false, status: 403 });
    console.log("P2 bound session, socket with no Origin: 403");
    const s = await send(pv, sess(STUDENT, th), { token: await siteTok(STUDENT) });
    console.log("P2 site-token mint with no Origin ->", s.status, s.json?.token ? "recorded " + String(claims(s.json.token).origin) : "");
    const sk = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { "x-vc-student-id": STUDENT, "x-vc-student-age": "25" } });
    assert.equal(sk.status, 201, sk.body);
    assert.equal(claims(sk.json.token).origin, undefined, "nothing recorded");
    const r = await raw(pv, sk.json.token, th, { origin: "https://anything.example" });
    console.log("P2 no-Origin server-key session, socket from arbitrary Origin ->", JSON.stringify(r.ok ? { ok: true } : r));
    assert.equal(r.ok, true, "tied to no address");
  } finally { await pv.close(); }
});

test("P3: site token and a global student JWT offered as the socket credential are refused 401 without opening", async () => {
  const pv = await pvWorld();
  try {
    const th = await thread(pv);
    const site = await siteTok(STUDENT);
    const global = await studentToken({ ...adult(), tenant: pv.partnerId, studentId: STUDENT });
    const before = pv.w.voice.stats().sockets;
    for (const [name, t] of [["site", site], ["global", global]] as const) {
      for (const how of ["header", "protocol"] as const) {
        for (const h of [{ origin: ORIGIN }, {}]) {
          const r = await raw(pv, t, th, h, how);
          assert.deepEqual(r, { ok: false, status: 401 }, `${name} ${how} ${JSON.stringify(h)}`);
        }
      }
      console.log(`P3 ${name} token as socket credential: 401 in header/protocol, with and without Origin`);
    }
    assert.equal(pv.w.voice.stats().sockets, before);
  } finally { await pv.close(); }
});

test("P4: mint-time Origin rules (empty, repeated, 257, 256) and server-key behaviour", async () => {
  const pv = await pvWorld({ rpm: 3 });
  try {
    const th = await thread(pv);
    const site = await siteTok(STUDENT);
    const hdr = { "x-vc-student-id": STUDENT, "x-vc-student-age": "25" };
    pv.dbCalls.length = 0;
    const long = (n: number) => `https://${"a".repeat(n - "https://".length - ".example".length)}.example`;
    assert.equal(long(257).length, 257);
    assert.equal(long(256).length, 256);
    const e = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: "" } });
    const rep = await send(pv, sess(STUDENT, th), { token: site, rawHeaders: { origin: [ORIGIN, ORIGIN] } });
    const o257 = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: long(257) } });
    for (const [n, r] of [["empty", e], ["repeated", rep], ["257", o257]] as const) {
      assert.equal(r.status, 401, n);
      assert.equal(r.json?.token, undefined, n);
      console.log(`P4 site-token mint ${n} Origin ->`, r.status, r.body);
    }
    for (const [n, h] of [["empty", { origin: "" }], ["257", { origin: long(257) }]] as const) {
      const r = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { ...hdr, ...h } });
      assert.equal(r.status, 401, `srv ${n}`);
      console.log(`P4 server-key mint ${n} Origin ->`, r.status);
    }
    const rs = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: hdr, rawHeaders: { origin: [ORIGIN, ORIGIN] } });
    assert.equal(rs.status, 401);
    console.log("P4 server-key repeated Origin ->", rs.status);
    assert.deepEqual(pv.dbCalls, [], "no store read for any refused mint");
    const o256 = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { ...hdr, origin: long(256) } });
    console.log("P4 server-key 256-char Origin ->", o256.status, "recorded len", o256.json?.token ? claims(o256.json.token).origin.length : "n/a");
    assert.equal(o256.status, 201);
    const g2 = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: ORIGIN } });
    const g3 = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: ORIGIN } });
    const g4 = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: ORIGIN } });
    assert.deepEqual([g2.status, g3.status, g4.status], [201, 201, 429], "the 6 refused mints spent no limiter budget (3 allowed: 256-char + 2)");
    const s256 = await send(pv, sess(STUDENT, th), { token: site, headers: { origin: long(256) } });
    console.log("P4 site-token 256-char (unlisted address) mint ->", s256.status, "(limiter may answer first)");
  } finally { await pv.close(); }
});

test("P4b: server-key mint with an Origin: valid binds the socket; unlisted also binds; socket with no Origin then refused (proxy flow)", async () => {
  const pv = await pvWorld();
  try {
    const th = await thread(pv);
    const hdr = { "x-vc-student-id": STUDENT, "x-vc-student-age": "25" };
    const a = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { ...hdr, origin: ORIGIN } });
    assert.equal(a.status, 201);
    assert.equal(claims(a.json.token).origin, ORIGIN);
    console.log("P4b srv+listed Origin ->", a.status, "ACAO:", a.headers["access-control-allow-origin"]);
    assert.deepEqual(await raw(pv, a.json.token, th, {}), { ok: false, status: 403 });
    console.log("P4b proxy flow: bound session, server-side socket with NO Origin ->", 403);
    const b = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { ...hdr, origin: "https://unlisted.example" } });
    console.log("P4b srv+UNLISTED Origin ->", b.status, b.json?.token ? "recorded " + claims(b.json.token).origin : "");
    const c = await send(pv, sess(STUDENT, th), { token: pv.srv, headers: { ...hdr, origin: "null" } });
    console.log("P4b srv+Origin 'null' ->", c.status, c.json?.token ? "recorded " + claims(c.json.token).origin : "");
  } finally { await pv.close(); }
});

test("P5: site token for student A on student B's session path: 404, no store read, no limiter spend", async () => {
  const pv = await pvWorld({ rpm: 2 });
  try {
    const tA = await thread(pv, STUDENT);
    const tB = await thread(pv, "stu-8");
    const site = await siteTok(STUDENT);
    pv.dbCalls.length = 0;
    for (let i = 0; i < 6; i++) {
      for (const t of [tA, tB]) {
        const r = await send(pv, sess("stu-8", t), { token: site, headers: i % 2 ? {} : { origin: ORIGIN } });
        assert.equal(r.status, 404);
        assert.equal(r.json.token, undefined);
      }
    }
    assert.deepEqual(pv.dbCalls, []);
    const own = [await send(pv, sess(STUDENT, tA), { token: site, headers: { origin: ORIGIN } }), await send(pv, sess(STUDENT, tA), { token: site, headers: { origin: ORIGIN } })];
    assert.deepEqual(own.map((r) => r.status), [201, 201]);
    assert.equal((await send(pv, sess(STUDENT, tA), { token: site, headers: { origin: ORIGIN } })).status, 429, "limiter armed");
    console.log("P5 12 cross-student attempts: 404, dbCalls=[], limiter budget intact (2 own mints 201, 3rd 429)");
  } finally { await pv.close(); }
});
