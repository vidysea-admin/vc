/**
 * 28 Dec, golive: the real-site switch. Real PathLynks and Vidysea are present but OFF; each site has one rollout setting
 * (off | guest | team | students) and anything unknown is off. The test sites are not governed and behave as before.
 * Synthetic ids only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { REAL_SITES, decideRollout, rolloutOf, teamHash, withRolloutGate } from "../src/site-rollout.js";
import { AuthError, type PartnerStudentVerifier, type StudentAuthContext } from "../src/auth.js";
import type { PartnerRegistry } from "../src/partners.js";
import type { ApiRequest, ApiResponse } from "../src/server.js";

const ctx = (tenantId: string, studentId: string, team?: boolean): StudentAuthContext =>
  ({ tenantId, studentId, role: "student", minor: false, guardianConsent: true, ...(team ? { team: true } : {}) }) as StudentAuthContext;

test("both real sites are off by default, and unknown values are off", () => {
  for (const s of REAL_SITES) {
    assert.equal(rolloutOf({}, s.tenantId), "off");
    for (const bad of ["", " ", "ON", "all", "students ", "true", "1", "Guest"]) assert.equal(rolloutOf({ [s.rolloutEnv]: bad }, s.tenantId), "off", bad);
    assert.equal(rolloutOf({ [s.rolloutEnv]: "students" }, s.tenantId), "students");
  }
  assert.equal(rolloutOf({ VC_ROLLOUT_PATHLYNKS: "guest" }, "vidysea"), "off", "one site's setting never opens the other");
});

test("each step allows only its own group", () => {
  const env = (v: string) => ({ VC_ROLLOUT_VIDYSEA: v, VC_ROLLOUT_VIDYSEA_TEAM: teamHash("vidysea", "s-team") });
  const guest = { tenantId: "vidysea", surface: "guest" as const };
  const stu = (id: string, team?: boolean) => ({ tenantId: "vidysea", surface: "student" as const, context: ctx("vidysea", id, team) });
  assert.equal(decideRollout(env("off"), guest).allowed, false);
  assert.equal(decideRollout(env("off"), stu("s-team", true)).allowed, false);
  assert.equal(decideRollout(env("guest"), guest).allowed, true);
  assert.equal(decideRollout(env("guest"), stu("s-team", true)).allowed, false, "guest step: no signed-in student, even a team one");
  assert.equal(decideRollout(env("team"), guest).allowed, true);
  assert.equal(decideRollout(env("team"), stu("s-team")).allowed, true, "on the hashed allow-list");
  assert.equal(decideRollout(env("team"), stu("s-other", true)).allowed, true, "role in the signed token");
  assert.equal(decideRollout(env("team"), stu("s-other")).allowed, false, "outside the team");
  assert.equal(decideRollout(env("students"), stu("s-other")).allowed, true);
  assert.equal(decideRollout(env("students"), guest).allowed, true);
});

test("the allow-list holds hashes, never raw ids, and a raw id in it does not match", () => {
  assert.equal(teamHash("vidysea", "s1"), createHash("sha256").update("vidysea:s1").digest("hex"));
  const env = { VC_ROLLOUT_VIDYSEA: "team", VC_ROLLOUT_VIDYSEA_TEAM: "s1, " + teamHash("vidysea", "s2") };
  assert.equal(decideRollout(env, { tenantId: "vidysea", surface: "student", context: ctx("vidysea", "s1") }).allowed, false);
  assert.equal(decideRollout(env, { tenantId: "vidysea", surface: "student", context: ctx("vidysea", "s2") }).allowed, true);
  // the same id on the other site is a different hash
  assert.equal(decideRollout({ VC_ROLLOUT_PATHLYNKS: "team", VC_ROLLOUT_PATHLYNKS_TEAM: teamHash("vidysea", "s2") }, { tenantId: "pathlynks", surface: "student", context: ctx("pathlynks", "s2") }).allowed, false);
});

test("the test sites and other partners are not governed", () => {
  for (const t of ["pathlynks-preprod", "vidysea-dev", "some-other-partner"]) {
    assert.equal(decideRollout({}, { tenantId: t, surface: "guest" }).allowed, true);
    assert.equal(decideRollout({}, { tenantId: t, surface: "student", context: ctx(t, "x") }).allowed, true);
  }
});

// ---- the wrapper ----
const req = (url: string, headers: Record<string, string> = {}, method = "POST"): ApiRequest => ({ method, url, headers, readBody: async () => "" });
const OK: ApiResponse = { status: 200, headers: {}, body: "inner" } as ApiResponse;

function build(env: Record<string, string>, tokens: Record<string, StudentAuthContext | "bad">, pubKeys: Record<string, string> = {}, srvKeys: Record<string, string> = {}) {
  let inner = 0;
  const verifier = {
    async verify(t: string) { const v = tokens[t]; if (!v || v === "bad") throw new AuthError("expired"); return v; },
    async verifyPartner(t: string) { const v = tokens[t]; if (!v || v === "bad") throw new AuthError("expired"); return { context: v, allowedOrigins: [] }; },
  } as unknown as PartnerStudentVerifier;
  const registry = {
    async authenticate(k: string, scope: "pub" | "srv") { const id = (scope === "pub" ? pubKeys : srvKeys)[k]; return id ? { partnerId: id, name: id, allowedOrigins: [] } : undefined; },
  } as unknown as PartnerRegistry;
  const h = withRolloutGate(async () => { inner++; return OK; }, { env, registry, studentTokens: verifier });
  return { h, count: () => inner };
}
const CHAT = "/v1/students/stu1/chat/threads/t1/turns";
const ANON = "/v1/public/chat/turns";
// a made-up unsigned token whose payload names a tenant, for the stale-token case
const fakeJwt = (tenant: string) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ tenant })).toString("base64url")}.x`;

test("default: real sites refused with a plain 403 and no inner call, on every route", async () => {
  const { h, count } = build({}, { tA: ctx("pathlynks", "a"), tB: ctx("vidysea", "b") }, { vck_pub_a: "pathlynks", vck_pub_b: "vidysea" }, { vck_srv_a: "pathlynks" });
  for (const r of [req(CHAT, { authorization: "Bearer tA" }), req(CHAT, { authorization: "Bearer tB" }), req(ANON, { "x-vc-key": "vck_pub_a" }), req(ANON, { "x-vc-key": "vck_pub_b" }), req(CHAT, { authorization: "Bearer vck_srv_a" })]) {
    const res = await h(r);
    assert.equal(res.status, 403);
    assert.match(JSON.stringify(res.body), /site_not_live/);
  }
  assert.equal(count(), 0);
});

test("test sites pass straight through, even with the real sites off", async () => {
  const { h, count } = build({}, { tT: ctx("pathlynks-preprod", "a") }, { vck_pub_t: "vidysea-dev" });
  assert.equal((await h(req(CHAT, { authorization: "Bearer tT" }))).status, 200);
  assert.equal((await h(req(ANON, { "x-vc-key": "vck_pub_t" }))).status, 200);
  assert.equal((await h(req("/health", {}, "GET"))).status, 200);
  assert.equal(count(), 3);
});

test("guest step: guest chat opens, signed-in routes and a guest key on a student route stay shut", async () => {
  const env = { VC_ROLLOUT_PATHLYNKS: "guest" };
  const { h } = build(env, { tA: ctx("pathlynks", "a", true) }, { vck_pub_a: "pathlynks" });
  assert.equal((await h(req(ANON, { "x-vc-key": "vck_pub_a" }))).status, 200);
  assert.equal((await h(req(CHAT, { authorization: "Bearer tA" }))).status, 403);
  assert.equal((await h(req(CHAT, { "x-vc-key": "vck_pub_a" }))).status, 403, "a page key is never a student");
  assert.equal((await h(req(CHAT, { authorization: "Bearer vck_pub_a" }))).status, 403);
});

test("a guest key reaches no student route even when the whole site is on", async () => {
  const { h } = build({ VC_ROLLOUT_PATHLYNKS: "students" }, {}, { vck_pub_a: "pathlynks" });
  assert.equal((await h(req(CHAT, { "x-vc-key": "vck_pub_a" }))).status, 403);
});

test("team step: only the team's students pass; a server key needs the full step", async () => {
  const env = { VC_ROLLOUT_VIDYSEA: "team", VC_ROLLOUT_VIDYSEA_TEAM: teamHash("vidysea", "mem") };
  const { h } = build(env, { tIn: ctx("vidysea", "mem"), tRole: ctx("vidysea", "x", true), tOut: ctx("vidysea", "other") }, {}, { vck_srv_v: "vidysea" });
  assert.equal((await h(req(CHAT, { authorization: "Bearer tIn" }))).status, 200);
  assert.equal((await h(req(CHAT, { authorization: "Bearer tRole" }))).status, 200);
  assert.equal((await h(req(CHAT, { authorization: "Bearer tOut" }))).status, 403);
  assert.equal((await h(req(CHAT, { "x-vc-key": "vck_srv_v" }))).status, 403);
});

test("students step opens the whole site and nothing else", async () => {
  const { h } = build({ VC_ROLLOUT_VIDYSEA: "students" }, { t: ctx("vidysea", "any"), tP: ctx("pathlynks", "any") }, {}, { vck_srv_v: "vidysea" });
  assert.equal((await h(req(CHAT, { authorization: "Bearer t" }))).status, 200);
  assert.equal((await h(req(CHAT, { "x-vc-key": "vck_srv_v" }))).status, 200);
  assert.equal((await h(req(CHAT, { authorization: "Bearer tP" }))).status, 403, "the other real site is still off");
});

test("a wrong origin is refused on a real site once its origins are set", async () => {
  const env = { VC_ROLLOUT_VIDYSEA: "students", VC_VIDYSEA_ORIGINS: "https://vidysea.example" };
  const { h } = build(env, { t: ctx("vidysea", "a") }, { vck_pub_v: "vidysea" });
  assert.equal((await h(req(CHAT, { authorization: "Bearer t", origin: "https://vidysea.example" }))).status, 200);
  assert.equal((await h(req(CHAT, { authorization: "Bearer t", origin: "https://evil.example" }))).status, 403);
  assert.equal((await h(req(ANON, { "x-vc-key": "vck_pub_v", origin: "https://evil.example" }))).status, 403);
  assert.equal((await h(req(ANON, { "x-vc-key": "vck_pub_v", origin: "https://vidysea.example" }))).status, 200);
});

test("a stale or bad token for a real site is a 401; for a test site it passes on to the usual check", async () => {
  const { h, count } = build({ VC_ROLLOUT_VIDYSEA: "students" }, { stale: "bad" });
  const res = await h(req(CHAT, { authorization: "Bearer " + fakeJwt("vidysea") }));
  assert.equal(res.status, 401);
  assert.equal(count(), 0);
  assert.equal((await h(req(CHAT, { authorization: "Bearer " + fakeJwt("vidysea-dev") }))).status, 200);
});

test("OPTIONS and other paths are never touched", async () => {
  const { h } = build({}, {});
  assert.equal((await h(req(CHAT, {}, "OPTIONS"))).status, 200);
  assert.equal((await h(req("/v1/other", { "x-vc-key": "vck_pub_a" }))).status, 200);
});

// ---- the preflight ----
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { rolloutPreflight, formatPreflight } from "../src/site-rollout.js";

test("preflight with nothing set: every step of both real sites is not ready, with a reason", () => {
  const empty = mkdtempSync(join(tmpdir(), "vc-pf-"));
  try {
    const out = rolloutPreflight({}, empty);
    assert.deepEqual(out.map((s) => s.tenantId), ["pathlynks", "vidysea"]);
    for (const s of out) {
      assert.equal(s.current, "off");
      assert.deepEqual(s.steps.map((x) => x.step), ["guest", "team", "students"]);
      for (const st of s.steps) { assert.equal(st.ready, false); assert.ok(st.reasons.length > 0); }
    }
  } finally { rmSync(empty, { recursive: true, force: true }); }
});

test("preflight never prints a value of any setting, and reports team and origin problems", () => {
  const empty = mkdtempSync(join(tmpdir(), "vc-pf-"));
  try {
    const secret = "S3CRET-PEPPER-VALUE-0123456789abcdef0123456789";
    const env = { VC_PARTNER_KEY_PEPPER: secret, VC_GATE_APPROVER: "Somebody", VC_VIDYSEA_ORIGINS: "http://not-https.example/x", VC_ROLLOUT_VIDYSEA_TEAM: "plainid", VC_ROLLOUT_VIDYSEA: "team" };
    const text = formatPreflight(rolloutPreflight(env, empty));
    for (const v of [secret, "Somebody", "not-https", "plainid"]) assert.equal(text.includes(v), false, v);
    const v = rolloutPreflight(env, empty).find((s) => s.tenantId === "vidysea")!;
    assert.equal(v.current, "team");
    const team = v.steps.find((x) => x.step === "team")!;
    assert.ok(team.reasons.some((r) => /origin/.test(r)));
    assert.ok(team.reasons.some((r) => /team list/.test(r)));
  } finally { rmSync(empty, { recursive: true, force: true }); }
});

test("the preflight command runs, prints both sites and exits 1 while anything is not ready", () => {
  const cli = fileURLToPath(new URL("../scripts/rollout-preflight.ts", import.meta.url));
  const r = spawnSync(process.execPath, ["--import", "tsx", cli], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /pathlynks/);
  assert.match(r.stdout, /vidysea/);
  assert.match(r.stdout, /NOT READY/);
});

test("counsellor routes under /v1/students are not the student surface and are never touched", async () => {
  const { h, count } = build({}, {});
  assert.equal((await h(req("/v1/students/stu1/sessions/s1/scribe", { authorization: "Bearer " + fakeJwt("vidysea") }))).status, 200);
  assert.equal(count(), 1);
});
