/**
 * 28 Dec, golive: the rollout gate through the real server (startApi, real HTTP, really signed student tokens). If the wrapper in index.ts is removed,
 * the "default off" test fails. Fake Mongo and made-up students only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { VC_DB_NAME } from "@vc/db";
import { createFakeMongoClient } from "@vc/db/testing";
import { startApi } from "../src/index.js";
import { addPartner, createMongoPartnerStore, DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { createJwtVerifier, jwtConfigFromEnv } from "../src/auth.js";
import { teamHash } from "../src/site-rollout.js";
import { SKILLS_DIR, SPEAKERS, adult, cleanupGates, gatesFixture, kbAnswerProvider, recordingKb, studentToken, studentVerifier, threadsPath } from "./chat-fixtures.js";

const PEPPER = "synthetic-pepper-".padEnd(40, "x");
const counsellorKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const counsellorVerifier = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_PUBLIC_KEY: counsellorKeys.publicKey.export({ type: "spki", format: "pem" }).toString() }));

async function withApi<T>(extraEnv: Record<string, string>, run: (base: string) => Promise<T>): Promise<T> {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  await addPartner(createMongoPartnerStore(fake.client.db(VC_DB_NAME)), { name: "Pathlynks" }, { pepper: PEPPER, now: () => new Date() });
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_CHAT_ENABLED: "true", VC_PARTNER_KEY_PEPPER: PEPPER, VC_PARTNER_OWN_TENANTS: "pathlynks:pathlynks", ...extraEnv },
    { clientFactory: () => fake.client, http: { port: 0, verifier: counsellorVerifier, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, chat: { memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY }), kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, verifier: studentVerifier(), profile: { facts: async () => [] } } } as never },
  );
  try {
    return await run(`http://127.0.0.1:${api.port}`);
  } finally {
    await api.stop();
    cleanupGates(f);
  }
}
const open = async (base: string, claims: Record<string, unknown>, headers: Record<string, string> = {}) =>
  (await fetch(base + threadsPath(String(claims.studentId)), { method: "POST", headers: { authorization: `Bearer ${await studentToken(claims)}`, "content-type": "application/json", ...headers } })).status;

test("default: the real site is refused through startApi while another tenant is served", async () => {
  await withApi({}, async (base) => {
    assert.equal(await open(base, adult("stu-1", "pathlynks")), 403);
    assert.equal(await open(base, adult("stu-1", "tenant-a")), 201);
  });
});

test("team step through startApi: a signed vcGroup team claim or an upper-case listed hash gets in, others do not", async () => {
  const env = { VC_ROLLOUT_PATHLYNKS: "team", VC_ROLLOUT_PATHLYNKS_TEAM: teamHash("pathlynks", "stu-listed").toUpperCase() };
  await withApi(env, async (base) => {
    assert.equal(await open(base, adult("stu-1", "pathlynks")), 403, "no group");
    assert.equal(await open(base, { ...adult("stu-1", "pathlynks"), vcGroup: "team" }), 201, "signed team claim");
    assert.equal(await open(base, { ...adult("stu-1", "pathlynks"), vcGroup: "teamx" }), 403, "any other value is no group");
    assert.equal(await open(base, adult("stu-listed", "pathlynks")), 201, "hash list, upper case");
    assert.equal(await open(base, adult("stu-1", "tenant-a")), 201, "other tenants unaffected");
  });
});

test("students step through startApi, with no Origin header and with a wrong one", async () => {
  await withApi({ VC_ROLLOUT_PATHLYNKS: "students", VC_PATHLYNKS_ORIGINS: "https://pl.example" }, async (base) => {
    assert.equal(await open(base, adult("stu-1", "pathlynks")), 201, "no Origin");
    assert.equal(await open(base, adult("stu-1", "pathlynks"), { origin: "https://pl.example" }), 201);
    assert.equal(await open(base, adult("stu-1", "pathlynks"), { origin: "https://evil.example" }), 403);
  });
});
