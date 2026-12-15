/**
 * golive-launcher: the production launcher's configuration builder (apps/api/src/main.ts). Synthetic values only (B13); no
 * network (the KB clients are built but never called by the builder tests), no real Mongo (fake client), no listening
 * socket except the loopback test server that startApi opens on port 0.
 */
import { GeminiLiveProvider, MockLiveProvider, type GeminiLiveConnector, type GeminiLiveConnection } from "@vc/providers";
import { VC_DB_NAME, tenantScopedDb, createChatThread, createAdminStore, getVcDb } from "@vc/db";
import { WebSocket } from "ws";
import { studentVerifier, studentToken, adult } from "./chat-fixtures.js";
import { until } from "./voice-fixtures.js";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { request as httpRequest } from "node:http";
import { connect as netConnect } from "node:net";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createFakeMongoClient } from "@vc/db/testing";
import { CLIENT_KEY_HEADER, LauncherConfigError, SETTINGS_FILE_KEYS, adminOptionsFromEnv, applySettingsAtStartup, applySettingsFile, readSettingsFile, buildLauncherConfig, buildLauncherParts, clientKeyFromForwardedFor, clientKeyFromRequest, describeStartupError, launch, loadSpeakers } from "../src/main.js";
import { startApi, type Api, type StartApiAdminOptions } from "../src/index.js";
import { WIDGET_ROUTES, DEFAULT_WIDGET_DIR, type WidgetLogLine } from "../src/server.js";
import { ADMIN_EMAILS, ADMIN_PATH, JWT_SECRET_TEXT, MASTER_KEY, passwordHash } from "./admin-fixtures.js";
import { ANONYMOUS_PATH, normalizeClientAddress } from "../src/anonymous.js";
import { SKILLS_DIR, cleanupGates, gatesFixture, kbAnswerProvider } from "./anonymous-fixtures.js";

const KB = { VC_KB_BASE_URL: "http://127.0.0.1:1", VC_KB_ANON_API_KEY: "synthetic-anon-key", VC_KB_API_KEY: "synthetic-chat-key" };
const STUDENT_JWT = { VC_STUDENT_JWT_ALGORITHMS: "HS256", VC_STUDENT_JWT_ISSUER: "https://issuer.synthetic.test", VC_STUDENT_JWT_AUDIENCE: "vc-student", VC_STUDENT_JWT_HS256_SECRET: "s".repeat(40) };
const req = (headers: Record<string, string | string[] | undefined>) => ({ headers });

// (a) anonymous refuses without its KB config
test("a: VC_ANONYMOUS_ENABLED=true without the KB URL or the search-only key refuses to start, naming the variable", () => {
  assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true" }), (e: unknown) => e instanceof LauncherConfigError && /VC_KB_BASE_URL/.test(e.message));
  assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_BASE_URL: KB.VC_KB_BASE_URL }), (e: unknown) => e instanceof LauncherConfigError && /VC_KB_ANON_API_KEY/.test(e.message));
  // the chat key is never a fallback for the anonymous (search-only) key
  assert.throws(
    () => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_BASE_URL: KB.VC_KB_BASE_URL, VC_KB_API_KEY: KB.VC_KB_API_KEY }),
    (e: unknown) => e instanceof LauncherConfigError && /VC_KB_ANON_API_KEY/.test(e.message),
  );
  const ok = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_BASE_URL: KB.VC_KB_BASE_URL, VC_KB_ANON_API_KEY: KB.VC_KB_ANON_API_KEY });
  assert.equal(ok.host, "127.0.0.1");
  assert.ok(ok.anonymous?.kb && ok.anonymous.speakers && ok.anonymous.clientKey);
  assert.equal(ok.chat, undefined);
  assert.equal(typeof ok.anonymous.kb.searchKb, "function");
  assert.equal((ok.anonymous.kb as { askKnowledgeBase?: unknown }).askKnowledgeBase, undefined, "the anonymous port is search-only");
  assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "yes" }), /must be "true" or "false"/);
});

test("a: with both flags off the builder serves nothing and binds loopback", () => {
  assert.deepEqual(buildLauncherConfig({}), { host: "127.0.0.1" });
  assert.deepEqual(buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "false", VC_CHAT_ENABLED: "false" }), { host: "127.0.0.1" });
});

// (b) the client key
test("b: the client key is X-Real-IP; X-Forwarded-For (any entry) is ignored", () => {
  assert.equal(CLIENT_KEY_HEADER, "x-real-ip");
  assert.equal(clientKeyFromRequest(req({ "x-real-ip": "203.0.113.9" })), "203.0.113.9");
  assert.equal(clientKeyFromRequest(req({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 10.0.0.1" })), "203.0.113.9");
  assert.equal(clientKeyFromRequest(req({ "x-forwarded-for": "198.51.100.1" })), undefined, "XFF alone is not a client key");
  assert.equal(clientKeyFromRequest(req({ "x-real-ip": "not-an-ip", "x-forwarded-for": "198.51.100.1" })), undefined);
  assert.equal(clientKeyFromRequest(req({ "x-real-ip": ["203.0.113.9", "198.51.100.1"] })), undefined, "a repeated header is not what nginx sets");
  assert.equal(clientKeyFromRequest(req({ "x-real-ip": "::ffff:203.0.113.9" })), "203.0.113.9", "IPv4-mapped IPv6 is normalised like the socket address");
  assert.equal(clientKeyFromRequest(req({})), undefined);
});

// (c) Cloud Run mode (cloudrun-deploy): opt-in bind address and client-key source; the defaults above are unchanged.
test("cr: VC_BIND_HOST accepts only 127.0.0.1 or 0.0.0.0 and never echoes a bad value", () => {
  assert.equal(buildLauncherConfig({ VC_BIND_HOST: "127.0.0.1" }).host, "127.0.0.1");
  assert.equal(buildLauncherConfig({ VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run" }).host, "0.0.0.0");
  for (const bad of ["::", "localhost", "10.0.0.5", "0.0.0.0 ", "SENTINELHOST"]) {
    const env = { VC_BIND_HOST: bad, VC_CLIENT_IP_SOURCE: "cloud-run" };
    if (bad === "0.0.0.0 ") { assert.equal(buildLauncherConfig(env).host, "0.0.0.0", "surrounding whitespace is trimmed like every other variable"); continue; }
    assert.throws(() => buildLauncherConfig(env), (e: unknown) => e instanceof LauncherConfigError && /VC_BIND_HOST/.test(e.message) && !e.message.includes(bad));
  }
});

test("cr: VC_CLIENT_IP_SOURCE accepts only x-real-ip or cloud-run, and each is tied to its bind address", () => {
  assert.throws(() => buildLauncherConfig({ VC_CLIENT_IP_SOURCE: "SENTINELSRC" }), (e: unknown) => e instanceof LauncherConfigError && /VC_CLIENT_IP_SOURCE/.test(e.message) && !e.message.includes("SENTINELSRC"));
  // cloud-run behind a loopback bind is meaningless; a public bind trusting X-Real-IP lets any client pick its own bucket
  assert.throws(() => buildLauncherConfig({ VC_CLIENT_IP_SOURCE: "cloud-run" }), (e: unknown) => e instanceof LauncherConfigError && /VC_BIND_HOST/.test(e.message));
  assert.throws(() => buildLauncherConfig({ VC_BIND_HOST: "0.0.0.0" }), (e: unknown) => e instanceof LauncherConfigError && /VC_CLIENT_IP_SOURCE/.test(e.message));
  assert.throws(() => buildLauncherConfig({ VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "x-real-ip" }), (e: unknown) => e instanceof LauncherConfigError && /VC_CLIENT_IP_SOURCE/.test(e.message));
  assert.deepEqual(buildLauncherConfig({ VC_BIND_HOST: "127.0.0.1", VC_CLIENT_IP_SOURCE: "x-real-ip" }), { host: "127.0.0.1" });
});

test("cr: in cloud-run mode the anonymous limiter keys on the X-Forwarded-For entry Google's front end appended", () => {
  const env = { VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run", VC_ANONYMOUS_ENABLED: "true", ...KB };
  const key = buildLauncherConfig(env).anonymous!.clientKey!;
  assert.equal(key(req({ "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
  // client-supplied left entries are never the key: rotating them must not buy a fresh bucket
  assert.equal(key(req({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" })), "203.0.113.9");
  assert.equal(key(req({ "x-forwarded-for": "9.9.9.9,8.8.8.8 ,  203.0.113.9" })), "203.0.113.9");
  assert.equal(key(req({ "x-forwarded-for": "2001:db8::1" })), normalizeClientAddress("2001:db8::1"), "IPv6 is normalised by the same function as X-Real-IP");
  assert.equal(key(req({ "x-forwarded-for": "::ffff:203.0.113.9" })), "203.0.113.9");
  // X-Real-IP is client-controlled on Cloud Run (no nginx): ignored
  assert.equal(key(req({ "x-real-ip": "203.0.113.50" })), undefined);
  assert.equal(key(req({ "x-real-ip": "203.0.113.50", "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
  // garbage, empty, a trailing empty entry, or a repeated header -> one shared bucket (stricter, never looser)
  for (const bad of ["", " ", "not-an-ip", "203.0.113.9,", "203.0.113.9, junk", "203.0.113.9:443"]) assert.equal(key(req({ "x-forwarded-for": bad })), undefined, `bad XFF ${JSON.stringify(bad)}`);
  assert.equal(key(req({ "x-forwarded-for": ["1.1.1.1", "203.0.113.9"] })), undefined);
  assert.equal(key(req({})), undefined);
  // the default (nginx) mode still keys on X-Real-IP only
  const nginx = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB }).anonymous!.clientKey!;
  assert.equal(nginx, clientKeyFromRequest);
});

// ISS-vidysea-main-merge-1: on the public Cloud Run bind the admin login limiter must not key on the client-controlled X-Real-IP.
test("cr: in cloud-run mode the launcher hands the admin login limiter the X-Forwarded-For client key; behind nginx nothing is added", () => {
  const cloud = { VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run" };
  assert.equal(adminOptionsFromEnv(cloud)?.clientKey, clientKeyFromForwardedFor);
  const nowMs = () => 0;
  assert.equal(adminOptionsFromEnv(cloud, { nowMs })?.nowMs, nowMs, "test overrides are kept");
  assert.equal(adminOptionsFromEnv(cloud, { nowMs })?.clientKey, clientKeyFromForwardedFor);
  assert.equal(adminOptionsFromEnv({}), undefined, "loopback + nginx: no admin option is added");
  assert.equal(adminOptionsFromEnv({}, { nowMs })?.clientKey, undefined, "loopback keeps the admin default key");
});

const ADMIN_LOGIN_ENV = {
  MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh",
  VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_ALGORITHMS: "HS256", VC_JWT_HS256_SECRET: "j".repeat(40),
  VC_ADMIN_JWT_SECRET: JWT_SECRET_TEXT, VC_ADMIN_MASTER_KEY: MASTER_KEY,
};
type AdminLoginStart = (env: Record<string, string>, clientFactory: () => ReturnType<typeof createFakeMongoClient>["client"]) => Promise<Api>;
const viaStartApi = (admin: StartApiAdminOptions | undefined): AdminLoginStart => (env, clientFactory) =>
  startApi(env, { clientFactory, ...(admin ? { admin } : {}), http: { port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR } });

/** Seven wrong-password admin logins over real HTTP: every X-Real-IP is new, the X-Forwarded-For client is the same. */
async function adminLoginStatuses(start: AdminLoginStart, extraEnv: Record<string, string> = {}): Promise<number[]> {
  const fake = createFakeMongoClient();
  const store = createAdminStore(getVcDb(fake.client, VC_DB_NAME), { masterKey: MASTER_KEY });
  await store.users.create({ email: ADMIN_EMAILS.admin, passwordHash: await passwordHash(), role: "admin" });
  const api = await start({ ...ADMIN_LOGIN_ENV, ...extraEnv }, () => fake.client);
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const res = await fetch(`http://127.0.0.1:${api.port}${ADMIN_PATH}login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": `198.51.100.${i + 1}`, "x-forwarded-for": "203.0.113.9" },
        body: JSON.stringify({ email: ADMIN_EMAILS.admin, password: "wrong-password-xyz" }),
      });
      statuses.push(res.status);
    }
    return statuses;
  } finally {
    await api.stop();
  }
}

test("cr: over real HTTP through startApi, the bound cloud-run key limits admin password guesses however X-Real-IP rotates", async () => {
  const bound = await adminLoginStatuses(viaStartApi(adminOptionsFromEnv({ VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run" })));
  assert.deepEqual(bound.slice(0, 5), Array(5).fill(401));
  assert.deepEqual(bound.slice(5), [429, 429], "one X-Forwarded-For client: the 6th guess is limited although every X-Real-IP was new");
  // Control: the admin default (X-Real-IP, right behind nginx) gives a rotating header a fresh bucket each time, which is why cloud-run must not use it.
  const unbound = await adminLoginStatuses(viaStartApi(undefined));
  assert.deepEqual(unbound, Array(7).fill(401));
});

test("cr: through launch() with the cloud-run env, admin password guesses are limited per X-Forwarded-For client, and an undefined override key does not erase it", async () => {
  const cloud = { VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run" };
  // The env selects the cloud-run key; the listener is pinned to loopback so the test opens no public port.
  const statuses = await adminLoginStatuses((env, clientFactory) =>
    launch(env, { clientFactory, admin: { clientKey: undefined } as StartApiAdminOptions, http: { host: "127.0.0.1", port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR } }), cloud);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429, 429]);
});

test("b: over real HTTP through launch(), the limiter keys on X-Real-IP and a rotating X-Forwarded-For does not buy a fresh bucket", async () => {
  const fake = createFakeMongoClient();
  const gates = gatesFixture();
  const env = {
    MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh",
    VC_JWT_ISSUER: "https://issuer.synthetic.test",
    VC_JWT_ALGORITHMS: "HS256",
    VC_JWT_HS256_SECRET: "j".repeat(40),
    VC_ANONYMOUS_ENABLED: "true",
    VC_KB_BASE_URL: KB.VC_KB_BASE_URL,
    VC_KB_ANON_API_KEY: KB.VC_KB_ANON_API_KEY,
  };
  const api = await launch(env, { clientFactory: () => fake.client, http: { port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, anonymous: { gatesDir: gates.gates } } });
  try {
    const post = (realIp: string | undefined, xff: string) =>
      fetch(`http://127.0.0.1:${api.port}${ANONYMOUS_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(realIp ? { "x-real-ip": realIp } : {}), "x-forwarded-for": xff },
        body: JSON.stringify({ text: "What are the tuition fees for public universities in Germany?" }),
      });
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await post("203.0.113.9", `198.51.100.${i}`)).status);
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(200));
    assert.equal(statuses[10], 429, "the 11th request from one X-Real-IP is limited however X-Forwarded-For changes");
    assert.equal((await post("203.0.113.10", "198.51.100.1")).status, 200, "another X-Real-IP has its own bucket");
  } finally {
    await api.stop();
    cleanupGates(gates);
  }
});

// (c) speakers
test("c: speakers default to an empty list, and a set file is parsed against the schema", () => {
  assert.deepEqual(loadSpeakers({}), { speakers: [] });
  assert.deepEqual(loadSpeakers({ VC_SPEAKERS_FILE: "  " }), { speakers: [] });
  const file = { speakers: [{ id: "spk-1", name: "Synthetic Speaker", aliases: ["S. Speaker"] }] };
  let asked = "";
  const parsed = loadSpeakers({ VC_SPEAKERS_FILE: "/etc/vc/speakers.json" }, (p) => ((asked = p), JSON.stringify(file)));
  assert.equal(asked, "/etc/vc/speakers.json");
  assert.deepEqual(parsed, file);
  // the builder carries it into the surface it enables
  const cfg = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB, VC_SPEAKERS_FILE: "x.json" }, { readFile: () => JSON.stringify(file) });
  assert.deepEqual(cfg.anonymous?.speakers, file);
  assert.deepEqual(buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB }).anonymous?.speakers, { speakers: [] });
});

test("c: a speakers file that is set but unreadable or invalid refuses to start (never a silent empty list)", () => {
  assert.throws(
    () => loadSpeakers({ VC_SPEAKERS_FILE: "missing.json" }, () => {
      throw new Error("ENOENT");
    }),
    (e: unknown) => e instanceof LauncherConfigError && /VC_SPEAKERS_FILE/.test(e.message),
  );
  assert.throws(() => loadSpeakers({ VC_SPEAKERS_FILE: "bad.json" }, () => "{not json"), /VC_SPEAKERS_FILE/);
  assert.throws(() => loadSpeakers({ VC_SPEAKERS_FILE: "bad.json" }, () => JSON.stringify({ speakers: [{ id: "x" }] })), /VC_SPEAKERS_FILE/);
});

// (d) chat refuses without its config
test("d: VC_CHAT_ENABLED=true refuses to start when its config is missing, naming each missing variable", () => {
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...STUDENT_JWT }), (e: unknown) => e instanceof LauncherConfigError && /VC_KB_BASE_URL/.test(e.message));
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: "true", VC_KB_BASE_URL: KB.VC_KB_BASE_URL, VC_KB_ANON_API_KEY: KB.VC_KB_ANON_API_KEY, ...STUDENT_JWT }), /VC_KB_API_KEY/);
  const { VC_STUDENT_JWT_ISSUER: _i, ...noIssuer } = STUDENT_JWT;
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...KB, ...noIssuer }), /VC_STUDENT_JWT_ISSUER/);
  const { VC_STUDENT_JWT_HS256_SECRET: _s, ...noKey } = STUDENT_JWT;
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...KB, ...noKey }), /VC_STUDENT_JWT_PUBLIC_KEY.*VC_STUDENT_JWT_HS256_SECRET/);
  assert.throws(
    () => buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...KB, ...STUDENT_JWT, VC_STUDENT_JWT_HS256_SECRET: "tooshortsecret" }),
    (e: unknown) => e instanceof LauncherConfigError && /VC_STUDENT_JWT/.test((e as Error).message) && !/tooshortsecret/.test((e as Error).message),
  );
  const ok = buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...KB, ...STUDENT_JWT });
  assert.ok(ok.chat?.kb && ok.chat.speakers);
  assert.equal(typeof ok.chat.kb.searchKb, "function");
  assert.equal(typeof ok.chat.kb.askKnowledgeBase, "function");
  assert.equal(typeof ok.chat.kb.getSession, "function");
  assert.equal(ok.anonymous, undefined);
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: " true" }), /must be "true" or "false"/);
});

test("d: chat config present but the flag unset serves no chat", () => {
  assert.equal(buildLauncherConfig({ ...KB, ...STUDENT_JWT }).chat, undefined);
});

// (e) the startup failure line never carries a credential
test("e: describeStartupError redacts Mongo URI credentials and credential-shaped runs, and leaves a config error unchanged", () => {
  const leak = describeStartupError(new Error("connect failed for mongodb+srv://user:SENTINELPW@host/db?x=1"));
  assert.ok(!/SENTINELPW/.test(leak) && !/user:/.test(leak), leak);
  assert.equal(leak, "Error: connect failed for mongodb://***@host/db?x=1");
  // hostile variants: raw "@" in the password, upper-case scheme, a second URI, a secret run
  assert.ok(!/SENTINELPW|TAIL/.test(describeStartupError(new Error("x mongodb://u:SENTINELPW@TAIL@h:1/d"))));
  assert.ok(!/SENTINELPW/.test(describeStartupError(new Error("x MONGODB+SRV://u:SENTINELPW@h/d and mongodb://a:b@h2/d"))));
  assert.ok(!/SENTINELPW/.test(describeStartupError(new Error("bad key sk-SENTINELPW0123456789abcdef or token_SENTINELPW0123456789abcdef"))));
  assert.ok(!/SENTINELPW/.test(describeStartupError(Object.assign(new Error("m"), { name: "mongodb://u:SENTINELPW@h" }))));
  // a config error already names the variable and never a value; it passes through
  const cfg = new LauncherConfigError("VC_ANONYMOUS_ENABLED is enabled but VC_KB_BASE_URL is not set");
  assert.equal(describeStartupError(cfg), cfg.message);
  assert.equal(describeStartupError("a string"), "unknown error");
});

test("e: the real entrypoint prints no credential when a non-config startup error echoes a Mongo URI", () => {
  const env = {
    PATH: process.env.PATH ?? "",
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    VC_JWT_ISSUER: "https://issuer.synthetic.test",
    VC_JWT_ALGORITHMS: "HS256",
    VC_JWT_HS256_SECRET: "j".repeat(40),
    VC_LLM_PROVIDER: "mongodb+srv://user:SENTINELPW@host", // loadProviderConfig echoes the bad value in its message
  };
  const r = spawnSync(process.execPath, ["--import", "tsx", "src/main.ts"], { cwd: new URL("..", import.meta.url), env, encoding: "utf8", timeout: 60_000 });
  const out = `${r.stdout}${r.stderr}`;
  assert.equal(r.status, 1, out);
  assert.match(out, /vc-api failed to start: Error: loadProviderConfig: VC_LLM_PROVIDER must be/);
  assert.match(out, /mongodb:\/\/\*\*\*@host/);
  assert.ok(!/SENTINELPW/.test(out), out);
});

const VOICE_ENV = { VC_VOICE_ENABLED: "true", GEMINI_API_KEY: "SENTINEL-GOOGLE-KEY", VC_VOICE_MODEL: "explicit-test-model", VC_VOICE_WS_SECRET: "w".repeat(40), VC_VOICE_WS_BASE_URL: "ws://127.0.0.1:9012" };
const NO_CONNECT: GeminiLiveConnector = { async connect() { throw new Error("must not connect during config"); } };

test("S7: voice-only builder requires explicit config, needs no crisis audio asset (voice-crisis-same-as-chat) and never connects", () => {
  assert.throws(() => buildLauncherConfig({ VC_VOICE_ENABLED: "true" }), /GEMINI_API_KEY/);
  for (const name of Object.keys(VOICE_ENV).filter(n => n !== "VC_VOICE_ENABLED")) {
    const env: Record<string, string | undefined> = { ...VOICE_ENV }; delete env[name];
    assert.throws(() => buildLauncherConfig(env), LauncherConfigError, name);
  }
  const cfg = buildLauncherConfig({ ...VOICE_ENV, get VC_VOICE_CRISIS_PCM_FILE(): string { throw new Error("a crisis audio asset is no longer read"); } }, { voiceConnector: NO_CONNECT });
  assert.ok(cfg.voice?.live instanceof GeminiLiveProvider);
  assert.equal(cfg.voice.live.model, VOICE_ENV.VC_VOICE_MODEL);
  assert.deepEqual(cfg.voice.crisis, {}, "no crisis message or audio is configured: voice.ts shows the engine's chat constant as text");
  assert.equal(cfg.anonymous, undefined); assert.equal(cfg.chat, undefined);
});

test("S7: flag off does not read voice env, files or connector; exact parser retained", () => {
  const env = { VC_VOICE_ENABLED: "false", get GEMINI_API_KEY(): string { throw new Error("voice credential read"); } };
  assert.deepEqual(buildLauncherConfig(env, { voiceConnector: NO_CONNECT }), { host: "127.0.0.1" });
  assert.throws(() => buildLauncherConfig({ VC_VOICE_ENABLED: "yes" }), /true.*false/);
});

test("S7: bad effective secret and URL refuse without leaking", () => {
  for (const patch of [ { VC_VOICE_WS_SECRET: "SENTINEL-SHORT" }, ...["ws://example.test", "wss://u:SENTINELPW@example.test", "wss://example.test?key=SENTINELPW", "wss://example.test#SENTINELPW", "https://example.test"].map(VC_VOICE_WS_BASE_URL => ({ VC_VOICE_WS_BASE_URL })) ]) {
    assert.throws(() => buildLauncherConfig({ ...VOICE_ENV, ...patch }, { voiceConnector: NO_CONNECT }), (e: unknown) => e instanceof LauncherConfigError && !/SENTINEL/.test(describeStartupError(e)));
  }
});

test("S7: exact launch/startApi voice-only path mints an owned socket and reaches the injected connector; shutdown closes it", async () => {
  const fake = createFakeMongoClient(), gates = gatesFixture({ gProd: "Answered: 2026-10-16T10:10:00+05:30 - c - all three including voice\n" });
  let connects = 0, closes = 0;
  const connection: GeminiLiveConnection = {
    sendRealtimeInput() { assert.equal(this, connection); },
    sendToolResponse() { assert.equal(this, connection); },
    close() { assert.equal(this, connection); closes++; },
  };
  const connector: GeminiLiveConnector = { async connect(input) { connects++; assert.equal(input.model, VOICE_ENV.VC_VOICE_MODEL); assert.ok(input.config.responseModalities); return connection; } };
  const api = await launch({ ...VOICE_ENV, MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh" }, {
    clientFactory: () => fake.client,
    http: { port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, verifier: { verify: async () => { throw new Error("student test only"); } }, voice: { verifier: studentVerifier(), gatesDir: gates.gates } },
  }, { voiceConnector: connector });
  let socket: WebSocket | undefined;
  try {
    assert.equal(connects, 0, "startup never connects to the paid provider");
    const db = tenantScopedDb(fake.dbFor(VC_DB_NAME) as any, "tenant-a");
    const thread = await createChatThread(db, { studentId: "stu-1", textStored: true });
    const base = `http://127.0.0.1:${api.port}/v1/students/stu-1/chat/threads/${thread.threadId}/voice`;
    const mint = await fetch(base + "/sessions", { method: "POST", headers: { authorization: `Bearer ${await studentToken(adult())}`, "content-type": "application/json" }, body: "{}" });
    assert.equal(mint.status, 201);
    const body: any = await mint.json();
    socket = new WebSocket(base.replace("http:", "ws:") + "/stream", ["vc-voice-v1", "vc-token." + body.token]);
    await new Promise<void>((resolve, reject) => { socket!.once("open", resolve); socket!.once("error", reject); });
    socket.send(JSON.stringify({ type: "start", threadId: thread.threadId }));
    await until(() => connects === 1, "injected connector reached after owned start");
    const closed = new Promise<void>(resolve => socket!.once("close", () => resolve()));
    await api.stop(); await closed;
    assert.equal(closes, 1);
  } finally { socket?.terminate(); await api.stop(); cleanupGates(gates); }
});

test("S7: complete trusted voice override needs no Google credential/asset; incomplete effective config fails before DB connect", async () => {
  const fake = createFakeMongoClient(), gates = gatesFixture({ gProd: "Answered: 2026-10-16T10:10:00+05:30 - c - voice\n" });
  let connects = 0;
  const original = fake.client.connect.bind(fake.client);
  fake.client.connect = async () => { connects++; return original(); };
  const voice = { live: new MockLiveProvider(), crisis: {}, wsSecret: new Uint8Array(40).fill(7), wsBaseUrl: "ws://127.0.0.1:9012", verifier: studentVerifier(), gatesDir: gates.gates };
  const env = { VC_VOICE_ENABLED: "true", MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh" };
  const base = { port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, verifier: { verify: async () => { throw Error("unused"); } } };
  await assert.rejects(launch(env, { clientFactory: () => fake.client, http: { ...base, voice: { ...voice, wsBaseUrl: "wss://example.test?secret=SENTINEL" } } }), LauncherConfigError);
  assert.equal(connects, 0);
  const api = await launch(env, { clientFactory: () => fake.client, http: { ...base, voice } });
  try { assert.equal(connects, 1); assert.ok(api.port); }
  finally { await api.stop(); cleanupGates(gates); }
});

test("T057: VC_KB_TIMEOUT_MS is optional and bounded; an out-of-range value refuses to start, naming the variable", () => {
  const base = { VC_ANONYMOUS_ENABLED: "true", ...KB, VC_KB_ANON_API_KEY: "anon-key" };
  assert.ok(buildLauncherConfig(base).anonymous);
  assert.ok(buildLauncherConfig({ ...base, VC_KB_TIMEOUT_MS: "25000" }).anonymous);
  for (const bad of ["999", "30001", "abc", "2.5"]) {
    assert.throws(() => buildLauncherConfig({ ...base, VC_KB_TIMEOUT_MS: bad }), (e: unknown) => e instanceof LauncherConfigError && /VC_KB_TIMEOUT_MS/.test(e.message), bad);
  }
});


// ---- widget-served-by-api: the chat-window script is served by the API itself (Cloud Run has no nginx) ----------------------------------------
// Ground truth: the three nginx aliases in infra/ubuntu/nginx-vc.conf (lines 159-175; the paths and files) and the script tag in docs/partner-integration.md.
// Cache differs on purpose (C1 amendment; G9 15 Dec): all three answer `public, no-cache` with the ETag, because on Cloud Run the bytes behind a .v1 name change with each deploy and a 5-minute cache kept the old widget after a release.
const WIDGET_SRC_DIR = fileURLToPath(new URL("../../widget/src/", import.meta.url));
const NGINX_ALIASES: ReadonlyArray<{ path: string; file: string; cache: string }> = [
  { path: "/widget/vc-widget.v1.js", file: "vc-widget.js", cache: "public, no-cache" },
  { path: "/widget/vc-widget.js", file: "vc-widget.js", cache: "public, no-cache" },
  { path: "/widget/vc-widget-voice.v1.js", file: "voice.js", cache: "public, no-cache" },
];
const WIDGET_ENV = { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_ALGORITHMS: "HS256", VC_JWT_HS256_SECRET: "j".repeat(40) };
type RawReply = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer };

/** A request with the path sent exactly as given (no URL normalisation on the client side). */
function rawRequest(port: number, method: string, path: string): Promise<RawReply> {
  return new Promise((resolve, reject) => {
    const r = httpRequest({ host: "127.0.0.1", port, method, path, headers: method === "POST" ? { "content-length": "0" } : {} }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on("error", reject);
    r.end();
  });
}

async function withWidgetApi<T>(mode: "loopback" | "cloud-run", fn: (port: number) => Promise<T>, widget?: { dir?: string; log?: (l: WidgetLogLine) => void }): Promise<T> {
  const fake = createFakeMongoClient();
  const http = { port: 0, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR, ...(widget ? { widget } : {}) };
  const api = mode === "cloud-run"
    ? await launch({ ...WIDGET_ENV, VC_BIND_HOST: "0.0.0.0", VC_CLIENT_IP_SOURCE: "cloud-run" }, { clientFactory: () => fake.client, http: { ...http, host: "127.0.0.1" } })
    : await startApi(WIDGET_ENV, { clientFactory: () => fake.client, http });
  try { return await fn(api.port!); } finally { await api.stop(); }
}

for (const mode of ["loopback", "cloud-run"] as const) {
  test(`C1 (${mode}): GET and HEAD serve each nginx-aliased widget file at its public path, byte for byte, with the nginx headers and no credentials`, async () => {
    await withWidgetApi(mode, async (port) => {
      assert.deepEqual(WIDGET_ROUTES.map((r) => r.path).sort(), NGINX_ALIASES.map((a) => a.path).sort(), "the route table is exactly the three nginx aliases");
      for (const a of NGINX_ALIASES) {
        const bytes = readFileSync(join(WIDGET_SRC_DIR, a.file));
        const g = await rawRequest(port, "GET", a.path);
        assert.equal(g.status, 200, a.path);
        assert.ok(g.body.equals(bytes), `${a.path}: exact bytes of ${a.file}`);
        assert.match(String(g.headers["content-type"]), /^application\/javascript(;|$)/);
        assert.equal(g.headers["x-content-type-options"], "nosniff");
        assert.equal(g.headers["cache-control"], a.cache);
        assert.equal(g.headers["content-length"], String(bytes.length));
        const h = await rawRequest(port, "HEAD", a.path);
        assert.equal(h.status, 200);
        assert.equal(h.body.length, 0);
        assert.equal(h.headers["content-length"], String(bytes.length));
        assert.equal(h.headers["cache-control"], a.cache);
        assert.equal(h.headers["x-content-type-options"], "nosniff");
        assert.match(String(h.headers["content-type"]), /^application\/javascript(;|$)/);
      }
      // Existing routes behave as before.
      const health = await rawRequest(port, "GET", "/health");
      assert.equal(health.status, 200);
      assert.equal(health.body.toString(), '{"status":"ok"}');
      const oa = await rawRequest(port, "GET", "/v1/partner/openapi.json");
      assert.equal(oa.status, 200);
      assert.equal(oa.headers["cache-control"], "no-store");
      const none = await rawRequest(port, "GET", "/nope");
      assert.equal(none.status, 404);
    });
  });
}

test("C1: hostile and near-miss paths under /widget/ answer 404, other methods 405, and a query string on a good path is ignored (served), as nginx does", async () => {
  await withWidgetApi("loopback", async (port) => {
    const jsBytes = readFileSync(join(WIDGET_SRC_DIR, "vc-widget.js"));
    const hostile = [
      "/widget/../package.json", "/widget/%2e%2e/%2e%2e/.env", "/widget/%2E%2E/package.json", "/widget/..%2fpackage.json", "/widget/..%5cpackage.json",
      "/widget/vc-widget.v1.js/", "/widget/vc-widget.v1.js.", "/widget/VC-WIDGET.V1.JS", "/widget//vc-widget.v1.js", "/widget/./vc-widget.v1.js",
      "/widget/vc-widget.v1.js%00", "/widget/vc-widget.v1.js%00.png", "/widget/voice.js", "/widget/vc-widget-voice.js", "/widget/", "/widget/releases/" + "a".repeat(40) + "/vc-widget.v1.js",
      "/widget/vc-widget.v1.js;x", "/widget/vc-widget.v1.js%20", "/widget/%76c-widget.v1.js",
    ];
    for (const p of hostile) {
      const r = await rawRequest(port, "GET", p);
      assert.equal(r.status, 404, p);
      assert.equal(r.body.toString(), '{"error":"not_found"}', p);
      assert.ok(!r.body.includes(jsBytes.subarray(0, 40)), p);
    }
    for (const a of NGINX_ALIASES) {
      for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
        const r = await rawRequest(port, method, a.path);
        assert.equal(r.status, 405, `${method} ${a.path}`);
        assert.equal(r.headers["allow"], "GET, HEAD");
        assert.equal(r.body.toString(), '{"error":"method_not_allowed"}');
      }
    }
    assert.equal((await rawRequest(port, "POST", "/widget/unknown.js")).status, 404, "an unknown name is 404 whatever the method");
    // Decision: a query string is not part of the path (nginx `location =` ignores it), so cache-busting `?v=2` works.
    const q = await rawRequest(port, "GET", "/widget/vc-widget.v1.js?v=2");
    assert.equal(q.status, 200);
    assert.ok(q.body.equals(jsBytes));
    assert.equal((await rawRequest(port, "GET", "/widget/vc-widget.v1.js?")).status, 200);
    assert.equal((await rawRequest(port, "GET", "/widget/vc-widget.v1.js?/../x")).status, 200);
    assert.equal((await rawRequest(port, "GET", "/widget/other.js?/widget/vc-widget.v1.js")).status, 404);
  });
});

/** The Docker context filter: patterns in order, last match wins, a pattern that matches a parent directory matches the file too (moby fileutils MatchesOrParentMatches). */
function dockerKept(patterns: string[], file: string): boolean {
  const toRegex = (pat: string) => new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "\u0001").replace(/\*\*/g, "\u0002").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0001/g, "(?:.*/)?").replace(/\u0002/g, ".*") + "$");
  const parts = file.split("/");
  const prefixes = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
  let excluded = false;
  for (const raw of patterns) {
    const neg = raw.startsWith("!");
    const re = toRegex((neg ? raw.slice(1) : raw).replace(/^\/+/, "").replace(/\/+$/, ""));
    if (prefixes.some((p) => re.test(p))) excluded = !neg;
  }
  return !excluded;
}

test("C2: .dockerignore keeps exactly the widget files the route reads and still excludes the rest of apps/widget (patterns applied in order, last match wins)", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const patterns = readFileSync(join(root, ".dockerignore"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const readByRoute = [...new Set(WIDGET_ROUTES.map((r) => r.file))].map((f) => relative(root, join(DEFAULT_WIDGET_DIR, f)).split(sep).join("/"));
  assert.deepEqual([...readByRoute].sort(), ["apps/widget/src/vc-widget.js", "apps/widget/src/voice.js"]);
  for (const f of readByRoute) assert.equal(dockerKept(patterns, f), true, `${f} must be in the image`);
  const all: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(join(root, d))) { if (n === "node_modules") continue; const rel = `${d}/${n}`; if (statSync(join(root, rel)).isDirectory()) walk(rel); else all.push(rel); } };
  walk("apps/widget");
  const kept = all.filter((f) => dockerKept(patterns, f)).sort();
  assert.deepEqual(kept, ["apps/widget/package.json", ...readByRoute].sort(), "only the manifest and the two route files are kept");
  assert.equal(dockerKept(patterns, "apps/widget/tests/config.test.js"), false, "a widget test file stays out");
  assert.equal(dockerKept(patterns, "apps/widget/demo.html"), false);
  assert.equal(dockerKept(patterns, "apps/student/index.html"), false, "the student page is still out");
  assert.equal(dockerKept(patterns, "apps/widget/src/.env"), false, "secret patterns still win over the re-include");
  // Control: the matcher really excludes before the re-include lines (drop them and the route files are out).
  assert.equal(dockerKept(patterns.filter((p) => !p.startsWith("!apps/widget/src")), "apps/widget/src/vc-widget.js"), false);
});

test("C2: a missing widget file answers 404, logs one vc_widget_file_missing line naming it, and the API still starts and serves everything else", async () => {
  const empty = mkdtempSync(join(tmpdir(), "vc-widget-empty-"));
  const lines: WidgetLogLine[] = [];
  try {
    await withWidgetApi("loopback", async (port) => {
      const r = await rawRequest(port, "GET", "/widget/vc-widget-voice.v1.js");
      assert.equal(r.status, 404);
      assert.equal(r.body.toString(), '{"error":"not_found"}');
      assert.equal((await rawRequest(port, "HEAD", "/widget/vc-widget-voice.v1.js")).status, 404);
      const miss = lines.filter((l) => l.event === "vc_widget_file_missing");
      assert.equal(miss.length, 1, "one line, however many requests");
      assert.equal(miss[0]!.file, "apps/widget/src/voice.js");
      assert.equal((await rawWithHeader(port, "GET", "/widget/vc-widget-voice.v1.js", { "if-none-match": "*" })).status, 404, "a missing file is a 404 whatever If-None-Match says");
      assert.equal(JSON.stringify(lines).includes(empty), false, "no absolute path in the log");
      assert.equal((await rawRequest(port, "GET", "/widget/vc-widget.v1.js")).status, 404);
      assert.deepEqual(lines.map((l) => [l.level, l.event, l.file]), [["error", "vc_widget_file_missing", "apps/widget/src/voice.js"], ["error", "vc_widget_file_missing", "apps/widget/src/vc-widget.js"]], "exactly two lines, in request order: the exact event and the exact repo-relative file, once each");
      assert.equal((await rawRequest(port, "GET", "/widget/vc-widget.js")).status, 404);
      assert.equal(lines.length, 2, "the second name of the same file adds no line");
      assert.equal((await rawRequest(port, "GET", "/health")).status, 200);
    }, { dir: empty, log: (l) => lines.push(l) });
  } finally { rmSync(empty, { recursive: true, force: true }); }
});

test("C3: the docs name the three served script addresses and how a site points the tag, and the widget really takes the API address from its own script src", async () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const doc = (f: string) => readFileSync(join(root, f), "utf8");
  const handover = doc("docs/DEVOPS-HANDOVER.md");
  const partA = handover.slice(0, handover.indexOf("# Part B"));
  assert.ok(!/does not hold the student page or the chat widget script/.test(partA), "A1 no longer says the image serves no widget");
  assert.ok(!/no `\/widget\/\.\.\.` address/.test(partA));
  for (const a of NGINX_ALIASES) {
    assert.ok(partA.includes(a.path), `A1/A7 name ${a.path}`);
    assert.ok(doc("apps/widget/README.md").includes(a.path), `widget README names ${a.path}`);
  }
  const a7 = partA.slice(partA.indexOf("## A7."), partA.indexOf("## A8."));
  assert.ok(a7.includes("GET B/widget/vc-widget.v1.js") && a7.includes("vc_widget_file_missing") && a7.includes("data-vc-api"), "A7 has the script up-check, its failure line and the address rule");
  assert.ok(doc("docs/partner-integration.md").includes("the VC API serves the script at `https://VC_HOST/widget/vc-widget.v1.js`"));
  assert.ok(a7.includes("cache-control: public, no-cache") && a7.includes("If-None-Match") && !a7.includes("31536000"), "A7 expects the no-cache header, the ETag and the 304");
  assert.ok(partA.includes("public, no-cache") && !partA.includes("immutable"), "A1 says no-cache and no longer claims immutable");
  const guide = doc("docs/partner-integration.md");
  assert.ok(guide.includes("Cache-Control: public, no-cache") && guide.includes("`ETag`") && guide.includes("a site does not need to redeploy"), "section 1 says no-cache with an ETag");
  assert.ok(guide.includes("exists only on the Ubuntu and nginx runbook") && guide.includes("NEXT_PUBLIC_VC_WIDGET_SCRIPT_URL=https://<vc-origin>/widget/vc-widget.v1.js") && guide.includes("NEXT_PUBLIC_VC_WIDGET_BASE_URL=https://<vc-origin>/widget`"), "S13 gives the Cloud Run values");
  assert.ok(/no-cache[^\r\n]*ETag/.test(doc("apps/widget/README.md")), "README says no-cache with an ETag");
  // The rule the docs state: with no data-vc-api, the chat calls go to the origin of the script's own src.
  const { createRequire } = await import("node:module");
  const widget = createRequire(import.meta.url)("../../widget/src/vc-widget.js") as { parseConfig: (d: Record<string, string>, src: string) => { ok: boolean; turnUrl: string } };
  const c = widget.parseConfig({ vcKey: "vck_pub_acme_x" }, "https://vc.example.org/widget/vc-widget.v1.js");
  assert.equal(c.turnUrl, "https://vc.example.org/v1/public/chat/turns");
  assert.equal(widget.parseConfig({ vcKey: "vck_pub_acme_x", vcApi: "https://api.partner.test/" }, "https://vc.example.org/widget/vc-widget.v1.js").turnUrl, "https://api.partner.test/v1/public/chat/turns");
});

const etagOf = (bytes: Buffer) => `"${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}"`;

/** One raw request on a plain socket: the request line is sent exactly as given (absolute-form targets, odd paths). */
function rawSocket(port: number, requestLine: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const sock = netConnect({ host: "127.0.0.1", port }, () => sock.write(`${requestLine}\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`));
    const chunks: Buffer[] = [];
    sock.on("data", (c: Buffer) => chunks.push(c));
    sock.on("error", reject);
    sock.on("close", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      resolve({ status: Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1] ?? 0), body: text.slice(text.indexOf("\r\n\r\n") + 4) });
    });
  });
}

async function rawWithHeader(port: number, method: string, path: string, headers: Record<string, string>): Promise<RawReply> {
  return new Promise((resolve, reject) => {
    const r = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on("error", reject);
    r.end();
  });
}

for (const mode of ["loopback", "cloud-run"] as const) {
  test(`C1 (${mode}): every address answers no-cache and carries a strong ETag; If-None-Match naming it answers 304 without a body`, async () => {
    await withWidgetApi(mode, async (port) => {
      for (const a of NGINX_ALIASES) {
        const bytes = readFileSync(join(WIDGET_SRC_DIR, a.file));
        const etag = etagOf(bytes);
        assert.equal(a.cache, "public, no-cache");
        for (const method of ["GET", "HEAD"]) {
          const ok = await rawRequest(port, method, a.path);
          assert.equal(ok.status, 200);
          assert.equal(ok.headers["cache-control"], "public, no-cache", `${method} ${a.path}`);
          assert.equal(ok.headers["etag"], etag, `${method} ${a.path}: first 32 hex of sha256 of the file, double-quoted`);
          assert.match(String(ok.headers["etag"]), /^"[0-9a-f]{32}"$/);
          const same = (value: string) => rawWithHeader(port, method, a.path, { "if-none-match": value });
          for (const value of [etag, `W/${etag}`, `"zzz", ${etag}`, `${etag} , "other"`, "*", ` ${etag} `]) {
            const r = await same(value);
            assert.equal(r.status, 304, `${method} ${a.path} If-None-Match: ${value}`);
            assert.equal(r.body.length, 0);
            assert.equal(r.headers["etag"], etag);
            assert.equal(r.headers["cache-control"], "public, no-cache");
            assert.equal(r.headers["x-content-type-options"], "nosniff");
          }
          for (const value of ['"0123456789abcdef0123456789abcdef"', etag.slice(0, -2) + '"', `${etag}x`, "", "x*", "W/", "**"]) {
            const r = await same(value);
            assert.equal(r.status, 200, `${method} ${a.path} If-None-Match: ${value}`);
            if (method === "GET") assert.ok(r.body.equals(bytes));
            assert.equal(r.headers["etag"], etag);
          }
        }
        // The two names of one file share an ETag; the voice file has its own.
        assert.equal((await rawRequest(port, "GET", a.path)).headers["etag"], etagOf(readFileSync(join(WIDGET_SRC_DIR, a.file))));
      }
      assert.equal((await rawRequest(port, "GET", "/widget/vc-widget.v1.js")).headers["etag"], (await rawRequest(port, "GET", "/widget/vc-widget.js")).headers["etag"]);
      assert.notEqual((await rawRequest(port, "GET", "/widget/vc-widget.v1.js")).headers["etag"], (await rawRequest(port, "GET", "/widget/vc-widget-voice.v1.js")).headers["etag"]);
      // A 405 or 404 is not turned into a 304 by the header.
      assert.equal((await rawWithHeader(port, "POST", "/widget/vc-widget.v1.js", { "if-none-match": "*" })).status, 405);
      assert.equal((await rawWithHeader(port, "GET", "/widget/other.js", { "if-none-match": "*" })).status, 404);
    });
  });
}

test("C1: /widget, a different case, and an absolute-form target are not served by the widget route: the API answers its fixed 404, never the script", async () => {
  await withWidgetApi("loopback", async (port) => {
    const script = readFileSync(join(WIDGET_SRC_DIR, "vc-widget.js"));
    const baseline = await rawRequest(port, "GET", "/nope");
    assert.equal(baseline.status, 404);
    assert.equal(baseline.body.toString(), '{"error":"not_found"}');
    // These do not start with "/widget/", so they go to the rest of the API untouched: the same 404 any unknown path gets (as before this unit).
    for (const p of ["/widget", "/Widget/vc-widget.v1.js", "/WIDGET/vc-widget.v1.js", "/widgets/vc-widget.v1.js", "//widget/vc-widget.v1.js"]) {
      const r = await rawRequest(port, "GET", p);
      assert.equal(r.status, 404, p);
      assert.equal(r.body.toString(), baseline.body.toString(), p);
      assert.ok(!r.body.includes(script.subarray(0, 40)), p);
    }
    // Absolute-form request target: the widget route does not match it (it does not start with /widget/); the rest of the API parses the URL, finds no route, and answers the same 404.
    // No file is chosen by the request in either case.
    for (const target of [`http://127.0.0.1:${port}/widget/vc-widget.v1.js`, "http://evil.example/widget/vc-widget.v1.js", `http://127.0.0.1:${port}/widget/../package.json`, `http://127.0.0.1:${port}/widget/vc-widget.v1.js?x=1`]) {
      const r = await rawSocket(port, `GET ${target} HTTP/1.0`);
      assert.equal(r.status, 404, target);
      assert.equal(r.body, '{"error":"not_found"}', target);
      assert.ok(!r.body.includes(script.subarray(0, 40).toString("utf8")), target);
    }
    const head = await rawSocket(port, `HEAD http://127.0.0.1:${port}/widget/vc-widget.v1.js HTTP/1.0`);
    assert.equal(head.status, 404);
    assert.equal(head.body, "");
  });
});

test("C2: a widget file that is not valid UTF-8 answers 404 and logs exactly one vc_widget_file_invalid line naming it, also after a second request", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vc-widget-bad-"));
  writeFileSync(join(dir, "vc-widget.js"), Buffer.from([0x2f, 0x2a, 0xff, 0xfe, 0x2a, 0x2f]));
  writeFileSync(join(dir, "voice.js"), "/* fine */\n");
  const lines: WidgetLogLine[] = [];
  try {
    await withWidgetApi("loopback", async (port) => {
      for (const p of ["/widget/vc-widget.v1.js", "/widget/vc-widget.v1.js", "/widget/vc-widget.js"]) {
        const r = await rawRequest(port, "GET", p);
        assert.equal(r.status, 404, p);
        assert.equal(r.body.toString(), '{"error":"not_found"}');
        assert.ok(!r.body.includes(0xff));
      }
      assert.equal((await rawWithHeader(port, "GET", "/widget/vc-widget.v1.js", { "if-none-match": "*" })).status, 404, "an invalid file is a 404 whatever If-None-Match says");
      assert.equal(lines.length, 1, "exactly one line for the bad file, however many requests");
      assert.deepEqual({ level: lines[0]!.level, event: lines[0]!.event, file: lines[0]!.file }, { level: "error", event: "vc_widget_file_invalid", file: "apps/widget/src/vc-widget.js" });
      assert.match(lines[0]!.ts, /^\d{4}-\d{2}-\d{2}T/);
      assert.equal(JSON.stringify(lines).includes(dir), false, "no absolute path in the log");
      const ok = await rawRequest(port, "GET", "/widget/vc-widget-voice.v1.js");
      assert.equal(ok.status, 200, "the other file is still served");
      assert.equal(ok.body.toString(), "/* fine */\n");
      assert.equal(lines.length, 1);
    }, { dir, log: (l) => lines.push(l) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// kb-direct-read A2 (D-153 item 2, D-155; plan criteria 8, 9, 10): VC_KB_SOURCE=direct builds both student knowledge-base ports over the
// read-only knowledge-base database instead of the KB service. Synthetic values only; the "Mongo client" below is a recording fake
// handed in through the tests-only `kbClientFactory` launcher dependency, so no test opens a real database or a socket to it.
// ---------------------------------------------------------------------------

import type { MongoClientFactory } from "@vc/db";
import { HIT, captureOutput } from "./anonymous-fixtures.js";

type KbRow = Record<string, unknown>;
const KB_TENANT = "toc";
const DIRECT = { VC_KB_SOURCE: "direct", VC_KB_TENANT_ID: KB_TENANT, MONGODB_URL: "mongodb://kb-fake-host/ignored" };

function kbRowMatches(row: KbRow, filter: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(filter)) {
    if (key === "$or") {
      if (!(value as Record<string, unknown>[]).some((clause) => kbRowMatches(row, clause))) return false;
    } else if (value !== null && typeof value === "object" && "$regex" in value) {
      const v = value as { $regex: string; $options?: string };
      if (!new RegExp(v.$regex, v.$options).test(String(row[key]))) return false;
    } else if (value !== null && typeof value === "object" && "$in" in value) {
      if (!(value as { $in: unknown[] }).$in.includes(row[key])) return false;
    } else if (value !== null && typeof value === "object") {
      throw new Error(`kb fake: unsupported filter operator on ${key}`);
    } else if (row[key] !== value) return false;
  }
  return true;
}

/** A recording stand-in for the driver's MongoClient: it honours the filter, records every call, and can refuse to connect. */
function kbMongoFake(data: Record<string, KbRow[]>, opts: { connectFails?: () => boolean; connectHangs?: () => boolean; connectGate?: () => Promise<void> | undefined; closeFails?: () => boolean; makeThrows?: () => string | undefined } = {}) {
  const dbCalls: string[] = [];
  const finds: { db: string; coll: string; filter: Record<string, unknown>; options: Record<string, unknown> }[] = [];
  const state = { made: 0, connects: 0, closes: 0 };
  const made: { url: string; options: Record<string, unknown> }[] = [];
  const factory = ((url: string, options: Record<string, unknown>) => {
    const boom = opts.makeThrows?.();
    if (boom !== undefined) throw new Error(boom);
    state.made += 1;
    made.push({ url, options });
    const client = {
      db(name: string) {
        dbCalls.push(name);
        return {
          collection: (coll: string) => new Proxy({}, {
            get(_t, method: string) {
              if (method !== "find") throw new Error(`kb fake: forbidden method ${method}`);
              return (filter: Record<string, unknown>, options: Record<string, unknown> = {}) => {
                finds.push({ db: name, coll, filter, options });
                return { toArray: async () => structuredClone((data[coll] ?? []).filter((r) => kbRowMatches(r, filter))) };
              };
            },
          }),
        };
      },
      connect: async () => {
        state.connects += 1;
        if (opts.connectHangs?.()) return new Promise<never>(() => undefined);
        const gate = opts.connectGate?.();
        if (gate) await gate;
        if (opts.connectFails?.()) throw new Error("connect failed to kb-fake-host with secret mongodb://user:pw@kb-fake-host");
        return client;
      },
      appendMetadata: () => undefined,
      close: async () => {
        state.closes += 1;
        if (opts.closeFails?.()) throw new Error("close failed for kb-fake-host SENTINELCLOSE");
      },
    };
    return client;
  }) as unknown as MongoClientFactory;
  return { factory, dbCalls, finds, state, made };
}

const kbSession = (id: string, sourceId: string, tenantId = KB_TENANT): KbRow => ({
  tenantId, _id: id, sourceId, title: "Study in Germany seminar", date: "2026-03-04",
  status: { transcribe: "done", index: "done" }, indexAttempt: { state: "complete", sessionId: id, sourceId },
});
const kbSource = (id: string, tenantId = KB_TENANT): KbRow => ({ tenantId, _id: id, kind: "recording", consent: { given: true } });
const kbTurn = (id: string, sessionId: string, text: string, tenantId = KB_TENANT): KbRow => ({ tenantId, _id: id, sessionId, text, speakerRef: "spk:0", tStart: 1, tEnd: 5 });
/** Holds every content word of the test question: the direct scorer is the KB's word-overlap fraction, and the student graph keeps a hit only at score 1.0 (all query words), exactly as with the KB service. */
const KB_TEXT = "Tuition fees at public universities in Germany are waived for most programmes, though students pay a semester contribution of about 300 euros.";
/** Another tenant holds the same text: only tenant toc may come back. */
function kbData(): Record<string, KbRow[]> {
  return {
    turns: [kbTurn("t-sem-1", "sess-sem-1", KB_TEXT), kbTurn("t-other", "sess-other", KB_TEXT, "other-tenant")],
    sessions: [kbSession("sess-sem-1", "src-sem-1"), kbSession("sess-other", "src-other", "other-tenant")],
    sources: [kbSource("src-sem-1"), kbSource("src-other", "other-tenant")],
    transcript_reviews: [],
  };
}

/** A paraphrase: a hit of unknown source kind (the launcher passes no source-kind list, as in service mode) is paraphrase-only, so a claim may not copy its words. */
const KB_PARAPHRASE_CLAIM = { text: "Public universities in Germany waive tuition fees for most programmes.", kind: "fact", sourceIds: ["t-sem-1"] };

const KB_CHAT_ENV = { VC_CHAT_ENABLED: "true", ...STUDENT_JWT };
const directMsg = (e: unknown, name: string, value?: string): boolean =>
  e instanceof LauncherConfigError && e.message.includes(name) && (value === undefined || value.trim() === "" || !e.message.includes(value));

// (b) criterion 9, start-up: what direct mode requires, and what it no longer requires
test("kb-direct A2 (b): direct mode needs MONGODB_URL and VC_KB_TENANT_ID, and no knowledge-base address or key; each missing one is named", () => {
  const fake = kbMongoFake(kbData());
  const deps = { kbClientFactory: fake.factory };
  const cfg = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, deps);
  assert.ok(cfg.anonymous?.kb && cfg.anonymous.speakers && cfg.anonymous.clientKey);
  assert.equal(cfg.chat, undefined);
  const chat = buildLauncherConfig({ ...KB_CHAT_ENV, ...DIRECT }, deps);
  assert.ok(chat.chat?.kb);
  assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_SOURCE: "direct", MONGODB_URL: DIRECT.MONGODB_URL }, deps), (e) => directMsg(e, "VC_KB_TENANT_ID"));
  assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_SOURCE: "direct", VC_KB_TENANT_ID: KB_TENANT }, deps), (e) => directMsg(e, "MONGODB_URL"));
  assert.throws(() => buildLauncherConfig({ ...KB_CHAT_ENV, VC_KB_SOURCE: "direct", MONGODB_URL: DIRECT.MONGODB_URL }, deps), (e) => directMsg(e, "VC_KB_TENANT_ID"));
  // direct chat still needs its student JWT settings, by name
  assert.throws(() => buildLauncherConfig({ VC_CHAT_ENABLED: "true", ...DIRECT }, deps), (e) => directMsg(e, "VC_STUDENT_JWT_ISSUER"));
  assert.deepEqual(fake.state, { made: 0, connects: 0, closes: 0 }, "building the config opens nothing");
  assert.deepEqual(fake.dbCalls, []);
});

test("kb-direct A2 (b): both direct ports come from the direct client: the anonymous port is search-only, the chat port has no ask and no getSession", () => {
  const deps = { kbClientFactory: kbMongoFake(kbData()).factory };
  const anon = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, deps).anonymous!.kb as unknown as Record<string, unknown>;
  const chat = buildLauncherConfig({ ...KB_CHAT_ENV, ...DIRECT }, deps).chat!.kb as unknown as Record<string, unknown>;
  for (const port of [anon, chat]) {
    assert.equal(typeof port.searchKb, "function");
    assert.equal(port.askKnowledgeBase, undefined, "no /ask in direct mode");
    assert.equal(port.getSession, undefined, "no getSession in direct mode");
    assert.deepEqual(Object.keys(port).sort(), ["searchKb"]);
  }
});

test("kb-direct A2 (b): a missing, empty-looking or hostile VC_KB_TENANT_ID refuses start, naming the setting and never its value", () => {
  const deps = { kbClientFactory: kbMongoFake(kbData()).factory };
  for (const surface of [{ VC_ANONYMOUS_ENABLED: "true" }, KB_CHAT_ENV]) {
    for (const bad of [undefined, "", " toc", "toc ", "  ", "to\nc", "to\u0000c", "to\u007fc", "to c", `SENTINEL${"x".repeat(60)}`]) {
      const env = { ...surface, ...DIRECT, VC_KB_TENANT_ID: bad };
      assert.throws(() => buildLauncherConfig(env, deps), (e) => directMsg(e, "VC_KB_TENANT_ID", bad), JSON.stringify(bad));
    }
  }
  assert.doesNotThrow(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT, VC_KB_TENANT_ID: "a".repeat(64) }, deps));
});

// (c) criterion 8, start-up side
test("kb-direct A2 (c): VC_KB_DB_NAME is optional (default lkb_prod); any other value refuses start, naming the setting and never the value", () => {
  const deps = { kbClientFactory: kbMongoFake(kbData()).factory };
  const base = { VC_ANONYMOUS_ENABLED: "true", ...DIRECT };
  assert.doesNotThrow(() => buildLauncherConfig(base, deps));
  assert.doesNotThrow(() => buildLauncherConfig({ ...base, VC_KB_DB_NAME: "lkb_prod" }, deps));
  assert.doesNotThrow(() => buildLauncherConfig({ ...base, VC_KB_DB_NAME: "" }, deps), "an empty value is the default");
  for (const bad of ["virtual_counsellor", "pathlynks_journey", "admin", "LKB_PROD", "lkb_prod ", " lkb_prod", "lkb_prod.x", "SENTINELDB"]) {
    assert.throws(() => buildLauncherConfig({ ...base, VC_KB_DB_NAME: bad }, deps), (e) => directMsg(e, "VC_KB_DB_NAME", bad), JSON.stringify(bad));
    assert.throws(() => buildLauncherConfig({ ...KB_CHAT_ENV, ...DIRECT, VC_KB_DB_NAME: bad }, deps), (e) => directMsg(e, "VC_KB_DB_NAME", bad), JSON.stringify(bad));
  }
});

// (d) VC_KB_SOURCE
test("kb-direct A2 (d): an unknown VC_KB_SOURCE refuses start (never a silent fallback), naming the setting and never the value", () => {
  for (const bad of ["Direct", "DIRECT", "directt", "mongo", " ", "direct ", "SENTINELSRC"]) {
    assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB, VC_KB_SOURCE: bad }), (e) => directMsg(e, "VC_KB_SOURCE", bad), JSON.stringify(bad));
    assert.throws(() => buildLauncherConfig({ VC_KB_SOURCE: bad }), (e) => directMsg(e, "VC_KB_SOURCE", bad), `no surface enabled: ${JSON.stringify(bad)}`);
  }
});

// (e) service mode is unchanged
test("kb-direct A2 (e): service mode (absent, empty or explicit) still requires its address and keys exactly as before, and ignores the direct settings", () => {
  const fake = kbMongoFake(kbData());
  for (const source of [{}, { VC_KB_SOURCE: "" }, { VC_KB_SOURCE: "service" }]) {
    assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...source }, { kbClientFactory: fake.factory }), (e) => directMsg(e, "VC_KB_BASE_URL"));
    assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", VC_KB_BASE_URL: KB.VC_KB_BASE_URL, ...source }), (e) => directMsg(e, "VC_KB_ANON_API_KEY"));
    assert.throws(() => buildLauncherConfig({ ...KB_CHAT_ENV, VC_KB_ANON_API_KEY: "k", ...source }), (e) => directMsg(e, "VC_KB_BASE_URL"));
    const ok = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB, ...source, VC_KB_TENANT_ID: " bad tenant ", VC_KB_DB_NAME: "not-lkb" }, { kbClientFactory: fake.factory });
    assert.ok(ok.anonymous?.kb);
    const chat = buildLauncherConfig({ ...KB_CHAT_ENV, ...KB, ...source }).chat!.kb as unknown as Record<string, unknown>;
    assert.equal(typeof chat.askKnowledgeBase, "function", "service chat port still has /ask");
    assert.equal(typeof chat.getSession, "function", "service chat port still has getSession");
  }
  assert.deepEqual(fake.state, { made: 0, connects: 0, closes: 0 });
});

// (a) criterion 10: an anonymous turn's search reaches the injected handle; the hit has the service-mode shape
test("kb-direct A2 (a): in direct mode a search reaches only the injected lkb_prod handle, every find carries the tenant, the hit has the service-mode shape, and the connection is opened lazily once", async () => {
  const fake = kbMongoFake(kbData());
  const cfg = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
  assert.equal(fake.state.made, 0);
  const query = "What are the tuition fees for public universities in Germany?";
  const result = await cfg.anonymous!.kb.searchKb(query);
  assert.equal(result.status, "ok");
  if (result.status !== "ok") return;
  assert.deepEqual(result.hits.map((h) => h.turnId), ["t-sem-1"], "only the tenant's turn; the other tenant's identical text never comes back");
  const hit = result.hits[0]! as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(hit).sort(), Object.keys(HIT).filter((k) => k in hit).sort());
  for (const key of Object.keys(HIT)) assert.ok(key in hit, `hit has ${key}`);
  assert.equal(hit.sessionId, "sess-sem-1");
  assert.equal(hit.sourceId, "src-sem-1");
  assert.equal(hit.sessionTitle, "Study in Germany seminar");
  assert.equal(hit.sessionDate, "2026-03-04");
  assert.equal(hit.text, KB_TEXT);
  assert.equal(typeof hit.score, "number");
  assert.ok(fake.finds.length > 0);
  for (const f of fake.finds) {
    assert.equal(f.db, "lkb_prod", "every read goes to the knowledge-base database");
    assert.equal(f.filter.tenantId, KB_TENANT, `${f.coll} find carries the tenant`);
    assert.equal(typeof f.filter.tenantId, "string");
    assert.equal(f.options.readPreference, "secondaryPreferred");
    assert.equal(typeof f.options.maxTimeMS, "number");
    assert.equal(typeof f.options.limit, "number");
  }
  // `virtual_counsellor` appears once: connectFromEnv's own local, never-used handle on the new client. No collection was read from it.
  assert.deepEqual([...new Set(fake.dbCalls)].sort(), ["lkb_prod", "virtual_counsellor"]);
  const searchResultAgain = await cfg.anonymous!.kb.searchKb(query);
  assert.equal(searchResultAgain.status, "ok");
  assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 1, connects: 1 }, "one second client, connected once, reused by the next search");
});

/** One anonymous turn over real HTTP through launch(). */
async function kbDirectLaunch(extraEnv: Record<string, string>, fake: ReturnType<typeof kbMongoFake>) {
  const startupMongo = createFakeMongoClient();
  const gates = gatesFixture();
  const env = {
    MONGODB_URL: DIRECT.MONGODB_URL, VC_GATE_APPROVER: "Umesh", VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_ALGORITHMS: "HS256", VC_JWT_HS256_SECRET: "j".repeat(40),
    VC_ANONYMOUS_ENABLED: "true", VC_KB_SOURCE: "direct", VC_KB_TENANT_ID: KB_TENANT, ...extraEnv,
  };
  const api = await launch(env, { clientFactory: () => startupMongo.client, http: { port: 0, provider: kbAnswerProvider([KB_PARAPHRASE_CLAIM]), skillsDir: SKILLS_DIR, anonymous: { gatesDir: gates.gates } } }, { kbClientFactory: fake.factory });
  const turn = async (text = "What are the tuition fees for public universities in Germany?", ip = "203.0.113.9") => {
    const res = await fetch(`http://127.0.0.1:${api.port}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip }, body: JSON.stringify({ text }) });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  };
  return { api, turn, cleanup: () => cleanupGates(gates), done: async () => { await api.stop(); cleanupGates(gates); } };
}

test("kb-direct A2 (a): real HTTP through launch(), direct mode with no knowledge-base address or key answers a sourced turn from the injected handle, and stop() closes the second client", async () => {
  const fake = kbMongoFake(kbData());
  const { turn, done } = await kbDirectLaunch({}, fake);
  try {
    const { status, json } = await turn();
    assert.equal(status, 200);
    assert.equal(json.state, "ok", JSON.stringify(json).slice(0, 300));
    assert.equal((json.claims as unknown[]).length, 1, "the answer is sourced from the direct-read turn");
    assert.doesNotMatch(JSON.stringify(json), /src-sem-1|sess-sem-1|t-sem-1|src-other|toc/, "no knowledge-base id or tenant name reaches the visitor");
    assert.ok(fake.finds.length > 0);
    assert.ok(fake.finds.every((f) => f.db === "lkb_prod" && f.filter.tenantId === KB_TENANT));
    assert.equal(fake.state.closes, 0, "still open while the API runs");
  } finally {
    await done();
  }
  assert.equal(fake.state.closes, 1, "the API's shutdown closed the knowledge-base client it opened");
});

test("kb-direct A2: when no search ever ran, shutdown has no knowledge-base client to close (it was never opened)", async () => {
  const fake = kbMongoFake(kbData());
  const { done } = await kbDirectLaunch({}, fake);
  await done();
  assert.deepEqual(fake.state, { made: 0, connects: 0, closes: 0 });
});

// (f) no HTTP to the knowledge-base service in direct mode
test("kb-direct A2 (f): in direct mode no HTTP request goes to the knowledge-base service even when its address and keys are set", async () => {
  const fake = kbMongoFake(kbData());
  const realFetch = globalThis.fetch;
  const toKb: string[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if (url.startsWith(KB.VC_KB_BASE_URL)) { toKb.push(url); throw new Error("the knowledge-base service must not be called in direct mode"); }
    return realFetch(input, init);
  }) as typeof fetch;
  const { turn, done } = await kbDirectLaunch({ ...KB }, fake);
  try {
    const { status, json } = await turn();
    assert.equal(status, 200);
    assert.equal(json.state, "ok");
    assert.deepEqual(toKb, []);
  } finally {
    globalThis.fetch = realFetch;
    await done();
  }
});

// (g) a failing opener
test("kb-direct A2 (g): a failed connection gives the no-source reply (never a 500, no connection value in the output) and the next search tries again", async () => {
  let failing = true;
  const fake = kbMongoFake(kbData(), { connectFails: () => failing });
  const { turn, done } = await kbDirectLaunch({}, fake);
  try {
    const { result: first, output } = await captureOutput(() => turn("What are the tuition fees for public universities in Germany?", "203.0.113.20"));
    assert.equal(first.status, 200, "an outage is a reply, not a 500");
    assert.equal(first.json.state, "no_sourced_answer");
    assert.equal(fake.state.connects, 1);
    assert.equal(fake.state.closes, 1, "the failed client was closed");
    assert.doesNotMatch(output, /kb-fake-host|user:pw|mongodb:/, "no connection value in any log line");
    assert.doesNotMatch(JSON.stringify(first.json), /kb-fake-host|user:pw|mongodb:/);
    failing = false;
    const second = await turn("What are the tuition fees for public universities in Germany?", "203.0.113.21");
    assert.equal(second.status, 200);
    assert.equal(second.json.state, "ok", "the failed connection was not cached");
    assert.equal(fake.state.connects, 2);
    assert.equal(fake.state.made, 2);
  } finally {
    await done();
  }
  assert.equal(fake.state.closes, 2, "shutdown closed the client that did open");
});

test("kb-direct A2 (g): a connection that never settles is bounded by the search deadline, gives the no-source reply, is not remembered, and the next search opens again", async () => {
  let hanging = true;
  const fake = kbMongoFake(kbData(), { connectHangs: () => hanging });
  const { turn, done } = await kbDirectLaunch({ VC_KB_SEARCH_TIMEOUT_CAP_MS: "300" }, fake);
  try {
    const started = Date.now();
    const first = await turn("What are the tuition fees for public universities in Germany?", "203.0.113.30");
    assert.equal(first.status, 200);
    assert.equal(first.json.state, "no_sourced_answer");
    assert.ok(Date.now() - started < 5000, "the hung open did not hold the turn");
    assert.equal(fake.state.closes, 1, "the hung client was closed");
    hanging = false;
    const second = await turn("What are the tuition fees for public universities in Germany?", "203.0.113.31");
    assert.equal(second.status, 200);
    assert.equal(second.json.state, "ok", "the hung open was not remembered");
    assert.equal(fake.state.made, 2);
  } finally {
    await done();
  }
});

test("kb-direct A2: one direct client serves both ports and every search (one second connection, built once at launch), and no source list or id is ever handed to a route", async () => {
  const fake = kbMongoFake(kbData());
  const cfg = buildLauncherConfig({ ...KB_CHAT_ENV, VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
  const q = "What are the tuition fees for public universities in Germany?";
  await cfg.anonymous!.kb.searchKb(q);
  await cfg.chat!.kb.searchKb(q);
  await cfg.anonymous!.kb.searchKb(q);
  assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 1, connects: 1 });
  // the source-kind map lives inside the port's closure: neither port exposes anything but searchKb
  assert.deepEqual(Object.keys(cfg.anonymous!.kb), ["searchKb"]);
  assert.deepEqual(Object.keys(cfg.chat!.kb), ["searchKb"]);
});

// ---- review fixes on 19b60298 (items 1 to 5) ----
const KB_Q = "What are the tuition fees for public universities in Germany?";
const settle = (ms = 40) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function waitFor(condition: () => boolean, ms = 2000): Promise<void> {
  const until = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > until) throw new Error("waitFor: condition not reached");
    await settle(5);
  }
}
/** Runs `fn` with one process environment value set (the shared search ceiling reads the process environment), then restores it. */
async function withProcessEnv<T>(name: string, value: string | undefined, fn: () => Promise<T>): Promise<T> {
  const before = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env[name]; else process.env[name] = before;
  }
}
const manualGate = () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  return { gate, release };
};

test("kb-direct A2 fix 1: stop() while a connect is in flight, then the connect resolves: that client is closed, the open fails, and no later search opens another", async () => {
  const { gate, release } = manualGate();
  const fake = kbMongoFake(kbData(), { connectGate: () => gate });
  const parts = buildLauncherParts({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
  const kb = parts.http.anonymous!.kb;
  const pending = kb.searchKb(KB_Q);
  await waitFor(() => fake.state.connects === 1);
  await parts.close();
  assert.equal(fake.state.closes, 0, "nothing had finished opening, so the closer had nothing to close yet");
  release();
  const result = await pending;
  assert.notEqual(result.status, "ok", "an open that finished after shutdown is not used");
  await settle();
  assert.equal(fake.state.closes, 1, "the client the late connect produced was closed, not left holding sockets");
  const again = await kb.searchKb(KB_Q);
  assert.notEqual(again.status, "ok");
  assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 1, connects: 1 }, "after shutdown no search builds another client");
});

test("kb-direct A2 fix 1: a connect that resolves after the opener's timeout is closed and not kept, and the next search opens a new client", async () => {
  await withProcessEnv("VC_KB_SEARCH_TIMEOUT_CAP_MS", "300", async () => {
    const hold = manualGate();
    let gateNow: Promise<void> | undefined = hold.gate;
    const fake = kbMongoFake(kbData(), { connectGate: () => gateNow });
    const parts = buildLauncherParts({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
    const kb = parts.http.anonymous!.kb;
    const first = await kb.searchKb(KB_Q);
    assert.notEqual(first.status, "ok");
    assert.equal(fake.state.closes, 1, "closed when the open timed out");
    hold.release();
    await settle();
    assert.equal(fake.state.closes, 2, "the connect that finished late was closed again, not kept");
    gateNow = undefined;
    const second = await kb.searchKb(KB_Q);
    assert.equal(second.status, "ok", "the late client was not remembered: a new one opened");
    assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 2, connects: 2 });
    await parts.close();
    assert.equal(fake.state.closes, 3);
  });
});

test("kb-direct A2 fix 1: two first searches arriving together make one client and one connect", async () => {
  const { gate, release } = manualGate();
  const fake = kbMongoFake(kbData(), { connectGate: () => gate });
  const parts = buildLauncherParts({ ...KB_CHAT_ENV, VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
  const both = Promise.all([parts.http.anonymous!.kb.searchKb(KB_Q), parts.http.chat!.kb.searchKb(KB_Q)]);
  await waitFor(() => fake.state.connects >= 1);
  await settle();
  assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 1, connects: 1 }, "both first searches share the one open in flight");
  release();
  const [a, b] = await both;
  assert.equal(a.status, "ok");
  assert.equal(b.status, "ok");
  assert.deepEqual({ made: fake.state.made, connects: fake.state.connects }, { made: 1, connects: 1 });
  await parts.close();
  assert.equal(fake.state.closes, 1);
});

test("kb-direct A2 fix 2: a client builder that throws with a setting value in its message gives the fixed text everywhere: no value in the search result, the visitor's response or any log line, and the next search tries again", async () => {
  let boom: string | undefined = "SENTINELURL malformed mongodb://u:pw@kb-fake-host/x";
  const fake = kbMongoFake(kbData(), { makeThrows: () => boom });
  const direct = buildLauncherParts({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT }, { kbClientFactory: fake.factory });
  const { result: viaPort, output: portOutput } = await captureOutput(() => direct.http.anonymous!.kb.searchKb(KB_Q));
  assert.equal(viaPort.status, "unavailable");
  assert.doesNotMatch(JSON.stringify(viaPort) + portOutput, /SENTINELURL|kb-fake-host|u:pw|mongodb:/);
  const { turn, done } = await kbDirectLaunch({}, fake);
  try {
    const { result: first, output } = await captureOutput(() => turn(KB_Q, "203.0.113.50"));
    assert.equal(first.status, 200);
    assert.equal(first.json.state, "no_sourced_answer");
    assert.doesNotMatch(JSON.stringify(first.json) + output, /SENTINELURL|kb-fake-host|u:pw|mongodb:/, "no setting value in the response body or the output");
    boom = undefined;
    const second = await turn(KB_Q, "203.0.113.51");
    assert.equal(second.json.state, "ok", "a failed build was not remembered");
  } finally {
    await done();
  }
});

test("kb-direct A2 fix 3: if closing the knowledge-base client fails, stop() still resolves and the log line holds the event name only", async () => {
  const fake = kbMongoFake(kbData(), { closeFails: () => true });
  const { api, turn, cleanup } = await kbDirectLaunch({}, fake);
  try {
    assert.equal((await turn()).json.state, "ok");
    const { output } = await captureOutput(() => api.stop());
    assert.match(output, /vc_kb_direct_close_failed/);
    assert.doesNotMatch(output, /SENTINELCLOSE|kb-fake-host/);
    assert.equal(fake.state.closes, 1);
  } finally {
    cleanup();
  }
});

test("kb-direct A2 fix 4: the search ceiling comes from the one shared parser (the process setting), not a second parse in the launcher", async () => {
  const { resolveSearchTimeoutCapMs } = await import("@vc/mcp-university-kb");
  for (const raw of ["300", "1e3", "0x10", " 700 ", "-5", "abc", undefined]) {
    await withProcessEnv("VC_KB_SEARCH_TIMEOUT_CAP_MS", raw, async () => {
      const fake = kbMongoFake(kbData());
      const env = { VC_ANONYMOUS_ENABLED: "true", ...DIRECT, VC_KB_SEARCH_TIMEOUT_CAP_MS: "9999" };
      const cfg = buildLauncherConfig(env, { kbClientFactory: fake.factory });
      await cfg.anonymous!.kb.searchKb(KB_Q);
      assert.equal(fake.made[0]!.options.timeoutMS, Math.min(resolveSearchTimeoutCapMs({}), 5000), `same value as the shared parser for ${JSON.stringify(raw)}`);
    });
  }
});

test("kb-direct A2 fix 5: the second client gets a client-level timeout equal to the search deadline, a malformed operator value is never read for it, and the environment object is untouched", async () => {
  const cases: { cap: string | undefined; kbTimeout?: string; expect: number }[] = [
    { cap: "300", expect: 300 },
    { cap: "20000", expect: 5000 },
    { cap: "20000", kbTimeout: "2000", expect: 2000 },
    { cap: "300", kbTimeout: "2000", expect: 300 },
  ];
  for (const c of cases) {
    await withProcessEnv("VC_KB_SEARCH_TIMEOUT_CAP_MS", c.cap, async () => {
      const fake = kbMongoFake(kbData());
      const env = Object.freeze({ VC_ANONYMOUS_ENABLED: "true", ...DIRECT, MONGO_CLIENT_TIMEOUT_MS: "SENTINELTIMEOUT", ...(c.kbTimeout ? { VC_KB_TIMEOUT_MS: c.kbTimeout } : {}) });
      const before = JSON.stringify(env);
      const cfg = buildLauncherConfig(env, { kbClientFactory: fake.factory });
      const result = await cfg.anonymous!.kb.searchKb(KB_Q);
      assert.equal(result.status, "ok", JSON.stringify(c));
      assert.equal(fake.made.length, 1);
      assert.equal(fake.made[0]!.options.timeoutMS, c.expect, JSON.stringify(c));
      assert.equal(JSON.stringify(env), before, "the environment passed in was not changed");
      assert.equal(env.MONGO_CLIENT_TIMEOUT_MS, "SENTINELTIMEOUT");
    });
  }
});

// D-168: config/vc-settings.json, committed and shipped with the image, overrides the environment for a closed list of
// non-secret tunables; anything else keeps the environment value, then the code default.
test("settings file: a listed value overrides the environment and is reported by name only", () => {
  const env: Record<string, string | undefined> = { VC_GROUNDING_MAX_PER_SESSION: "5", OTHER: "x" };
  const r = applySettingsFile(env, JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_SESSION: "10000", VC_CONCERN_TIMEOUT_MS: 15000 } }));
  assert.equal(env.VC_GROUNDING_MAX_PER_SESSION, "10000");
  assert.equal(env.VC_CONCERN_TIMEOUT_MS, "15000");
  assert.equal(env.OTHER, "x");
  assert.deepEqual(r, { applied: ["VC_GROUNDING_MAX_PER_SESSION", "VC_CONCERN_TIMEOUT_MS"], overrode: ["VC_GROUNDING_MAX_PER_SESSION"] });
});

test("settings file: no file and an empty settings object leave the environment as it was", () => {
  const env: Record<string, string | undefined> = { VC_GROUNDING_MAX_PER_SESSION: "7" };
  assert.deepEqual(applySettingsFile(env, undefined), { applied: [], overrode: [] });
  assert.deepEqual(applySettingsFile(env, JSON.stringify({ version: 1, settings: {} })), { applied: [], overrode: [] });
  assert.deepEqual(env, { VC_GROUNDING_MAX_PER_SESSION: "7" });
});

test("settings file: hostile and malformed files are refused before anything is changed, naming the key, never a value", () => {
  const bad: [string, RegExp][] = [
    ["{not json", /not valid JSON/],
    [JSON.stringify([]), /"version": 1/],
    [JSON.stringify({ version: 2, settings: {} }), /"version": 1/],
    [JSON.stringify({ version: 1 }), /settings/],
    [JSON.stringify({ version: 1, settings: [] }), /settings/],
    [JSON.stringify({ version: 1, settings: { MONGODB_URL: "mongodb://h" } }), /MONGODB_URL is not a setting this file may hold/],
    [JSON.stringify({ version: 1, settings: { GEMINI_API_KEY: "abc" } }), /GEMINI_API_KEY is not a setting/],
    ['{"version":1,"settings":{"__proto__":{"VC_GROUNDING_MAX_PER_SESSION":"1"}}}', /__proto__ is not a setting/],
    [JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_SESSION: "10000", VC_CONCERN_TIMEOUT_MS: "1\nX=2" } }), /VC_CONCERN_TIMEOUT_MS/],
    [JSON.stringify({ version: 1, settings: { VC_CONCERN_TIMEOUT_MS: true } }), /VC_CONCERN_TIMEOUT_MS/],
    [JSON.stringify({ version: 1, settings: { VC_CONCERN_TIMEOUT_MS: null } }), /VC_CONCERN_TIMEOUT_MS/],
    [JSON.stringify({ version: 1, settings: { VC_CONCERN_TIMEOUT_MS: "" } }), /VC_CONCERN_TIMEOUT_MS/],
    [JSON.stringify({ version: 1, settings: { VC_CONCERN_TIMEOUT_MS: 1.5 } }), /VC_CONCERN_TIMEOUT_MS/],
    ...["abc", "1e3", "0x10", "-1", "0", "01", "1234567890", " 5"].map((v): [string, RegExp] => [JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_SESSION: v } }), /VC_GROUNDING_MAX_PER_SESSION must be a positive whole number/]),
    [JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_SESSION: -1 } }), /VC_GROUNDING_MAX_PER_SESSION/],
  ];
  for (const [raw, msg] of bad) {
    const env: Record<string, string | undefined> = { VC_GROUNDING_MAX_PER_SESSION: "5" };
    assert.throws(() => applySettingsFile(env, raw), (e: Error) => e instanceof LauncherConfigError && msg.test(e.message) && !e.message.includes("mongodb://h") && !e.message.includes("abc"), raw);
    assert.deepEqual(env, { VC_GROUNDING_MAX_PER_SESSION: "5" }, `unchanged after ${raw}`);
  }
});

// D-238 (Umesh, 15 Dec): grounding is switched on through the same reviewed file. VC_GROUNDING takes exactly "gemini" or "off";
// any other value refuses startup, so a typo never silently turns grounding off or on.
test("settings file: VC_GROUNDING takes exactly gemini or off, and refuses anything else naming the key only", () => {
  for (const v of ["gemini", "off"]) {
    const env: Record<string, string | undefined> = { VC_GROUNDING: v === "off" ? "gemini" : undefined };
    const r = applySettingsFile(env, JSON.stringify({ version: 1, settings: { VC_GROUNDING: v } }));
    assert.equal(env.VC_GROUNDING, v);
    assert.deepEqual(r.applied, ["VC_GROUNDING"]);
  }
  for (const v of ["on", "Gemini", "GEMINI", "", " gemini", "gemini\n", "gemini\nX=1", "true", 1, true, null]) {
    const env: Record<string, string | undefined> = { VC_GROUNDING: "off" };
    assert.throws(() => applySettingsFile(env, JSON.stringify({ version: 1, settings: { VC_GROUNDING: v } })), (e: Error) => e instanceof LauncherConfigError && /VC_GROUNDING must be "gemini" or "off"/.test(e.message), String(v));
    assert.deepEqual(env, { VC_GROUNDING: "off" });
  }
  // a number key still refuses a word: the grounding rule is per key, not a looser rule for every key
  assert.throws(() => applySettingsFile({}, JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_DAY: "gemini" } })), /VC_GROUNDING_MAX_PER_DAY must be a positive whole number/);
});

test("settings file: the list holds no secret-shaped name, and readSettingsFile treats only a missing file as absent", () => {
  for (const k of SETTINGS_FILE_KEYS) assert.doesNotMatch(k, /KEY|SECRET|TOKEN|PASSWORD|PEPPER|URL|PEM|PRIVATE|MONGO/, k);
  const dir = mkdtempSync(join(tmpdir(), "vc-settings-"));
  try {
    assert.equal(readSettingsFile(join(dir, "missing.json")), undefined);
    writeFileSync(join(dir, "s.json"), '{"version":1,"settings":{}}');
    assert.equal(readSettingsFile(join(dir, "s.json")), '{"version":1,"settings":{}}');
    assert.throws(() => readSettingsFile(dir), LauncherConfigError); // a directory is not "absent"
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("settings file: the committed config/vc-settings.json applies cleanly and every value passes its own loader", async () => {
  const raw = readSettingsFile(fileURLToPath(new URL("../../../config/vc-settings.json", import.meta.url)));
  assert.ok(raw !== undefined, "config/vc-settings.json is committed");
  const env: Record<string, string | undefined> = {};
  const { applied } = applySettingsFile(env, raw);
  assert.ok(applied.includes("VC_GROUNDING_MAX_PER_SESSION"));
  assert.equal(env.VC_GROUNDING, "gemini"); // D-238: grounding is on
  const { loadGroundingBudget, loadTextChainConfig } = await import("@vc/providers");
  const { loadConcernClassifierConfig } = await import("@vc/engine");
  const budget = loadGroundingBudget(env);
  assert.equal(budget.maxPerSession, 50); // D-239: 50 web searches per caller (a signed-in chat thread, or a guest address per UTC day), a tenth of the daily 500
  assert.equal(budget.maxPerDay, 500);
  const chain = loadTextChainConfig({ ...env, VC_TEXT_CHAIN: "default", OLLAMA_API_KEY: "synthetic" });
  assert.equal(chain?.hopTimeoutMs, 12000);
  assert.equal(chain?.deadlineMs, 22000);
  assert.ok(chain!.deadlineMs < 25_000, "the chain deadline stays under the signed-in turn deadline (chat.ts TURN_DEADLINE_MS 25 s)");
  assert.equal(loadConcernClassifierConfig(env).timeoutMs, 15000);
  const { parseChainMonthlyCap } = await import("../src/index.js");
  assert.equal(parseChainMonthlyCap(env), 1_000_000, "owner 29 Nov: no practical monthly cap; a real cap is set here and pushed");
});

test("settings file: startup wiring applies the file over a conflicting environment value, tolerates a BOM, logs names only, and a bad file throws", () => {
  const dir = mkdtempSync(join(tmpdir(), "vc-settings-start-"));
  try {
    const good = join(dir, "good.json");
    writeFileSync(good, "﻿" + JSON.stringify({ version: 1, settings: { VC_GROUNDING_MAX_PER_SESSION: 10000 } }));
    const env: Record<string, string | undefined> = { VC_GROUNDING_MAX_PER_SESSION: "5" };
    const lines: string[] = [];
    assert.deepEqual(applySettingsAtStartup(env, good, (l) => lines.push(l)), { applied: ["VC_GROUNDING_MAX_PER_SESSION"], overrode: ["VC_GROUNDING_MAX_PER_SESSION"] });
    assert.equal(env.VC_GROUNDING_MAX_PER_SESSION, "10000");
    assert.equal(lines.length, 1);
    assert.match(lines[0]!, /"event":"vc_settings_file"/);
    assert.doesNotMatch(lines[0]!, /10000/);
    const bad = join(dir, "bad.json");
    writeFileSync(bad, JSON.stringify({ version: 1, settings: { GEMINI_API_KEY: "abc" } }));
    assert.throws(() => applySettingsAtStartup({}, bad, () => undefined), LauncherConfigError);
    assert.deepEqual(applySettingsAtStartup(env, join(dir, "none.json"), () => undefined), { applied: [], overrode: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("30 Nov: the anonymous route gets the Career Library client; VC_PATHLYNKS_LIBRARY_URL overrides the pre-prod default and must be https", () => {
  const cfg = buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB });
  assert.equal(typeof cfg.anonymous?.careerLibrary?.search, "function");
  assert.equal(typeof cfg.anonymous?.careerLibrary?.categories, "function");
  assert.equal(typeof buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB, VC_PATHLYNKS_LIBRARY_URL: "https://lib.synthetic.test/api/career-management/" }).anonymous?.careerLibrary?.search, "function");
  for (const bad of ["http://lib.synthetic.test/", "not a url", "javascript:alert(1)"]) {
    assert.throws(() => buildLauncherConfig({ VC_ANONYMOUS_ENABLED: "true", ...KB, VC_PATHLYNKS_LIBRARY_URL: bad }), (e: unknown) => e instanceof LauncherConfigError && /VC_PATHLYNKS_LIBRARY_URL/.test((e as Error).message) && !(e as Error).message.includes(bad), bad);
  }
});

// Turn 2a1926fe (1 Dec): the safety-screen fallback setting.
import { safetyScreenFallbackFromEnv, SAFETY_SCREEN_FALLBACK_TIMEOUT_MS } from "../src/index.js";
test("VC_SAFETY_SCREEN_FALLBACK: unset = none; gemini = a Gemini provider on the grounding model with a 5 s limit; typo or no key = startup error", () => {
  assert.equal(safetyScreenFallbackFromEnv({}), undefined);
  assert.equal(safetyScreenFallbackFromEnv({ VC_SAFETY_SCREEN_FALLBACK: " " }), undefined);
  const fb = safetyScreenFallbackFromEnv({ VC_SAFETY_SCREEN_FALLBACK: "gemini", GEMINI_API_KEY: "test-key-not-real", VC_GROUNDING_MODEL: "gemini-x" });
  assert.equal(fb!.provider.kind, "gemini");
  assert.equal(fb!.provider.model, "gemini-x");
  assert.equal(fb!.timeoutMs, SAFETY_SCREEN_FALLBACK_TIMEOUT_MS);
  assert.equal(safetyScreenFallbackFromEnv({ VC_SAFETY_SCREEN_FALLBACK: "gemini", GEMINI_API_KEY: "k", VC_SAFETY_SCREEN_FALLBACK_MODEL: "gemini-y", VC_GROUNDING_MODEL: "gemini-x" })!.provider.model, "gemini-y");
  assert.throws(() => safetyScreenFallbackFromEnv({ VC_SAFETY_SCREEN_FALLBACK: "gemni", GEMINI_API_KEY: "k" }), /must be "gemini" or unset/);
  assert.throws(() => safetyScreenFallbackFromEnv({ VC_SAFETY_SCREEN_FALLBACK: "gemini" }), /needs GEMINI_API_KEY/);
});

// 8 Dec (speed, Umesh: "Yes, move both"): the guest safety screen and the privacy judge on Gemini Flash, the old model as their backup.
import { fastGuardWiring, FAST_GUARD_DEFAULT_MODEL, FAST_GUARD_TIMEOUT_MS, FAST_GUARD_JUDGE_HEDGE_MS } from "../src/index.js";
test("VC_SAFETY_SCREEN_PRIMARY / VC_GUEST_JUDGE_PRIMARY: unset = unchanged; gemini = Gemini first with the old model as backup; typo or no key = startup error", () => {
  const slow = { screen: { kind: "litellm", model: "glm-slow" } as never, screenTimeoutMs: 9000, judge: { kind: "litellm", model: "glm-router" } as never };
  assert.deepEqual(fastGuardWiring({}, {}, slow), {});
  assert.deepEqual(fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: " ", VC_GUEST_JUDGE_PRIMARY: "" }, {}, slow), {});
  const both = fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: "gemini", VC_GUEST_JUDGE_PRIMARY: "gemini", GEMINI_API_KEY: "test-key-not-real" }, {}, slow);
  assert.equal(both.screen!.provider.kind, "gemini");
  assert.equal(both.screen!.provider.model, FAST_GUARD_DEFAULT_MODEL);
  assert.equal(FAST_GUARD_DEFAULT_MODEL, "gemini-2.5-flash", "the model the 8 Dec evals measured");
  assert.equal(both.screen!.timeoutMs, FAST_GUARD_TIMEOUT_MS);
  assert.equal(both.screen!.fallback.provider, slow.screen, "the old screen model is the backup");
  assert.equal(both.screen!.fallback.timeoutMs, 9000, "the backup keeps its own (longer) limit");
  assert.equal(both.judge!.provider.kind, "gemini");
  assert.equal(both.judge!.backup, slow.judge);
  assert.equal(both.judge!.hedgeMs, FAST_GUARD_JUDGE_HEDGE_MS);
  const screenOnly = fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: "gemini", GEMINI_API_KEY: "k" }, {}, slow);
  assert.ok(screenOnly.screen && !screenOnly.judge);
  const judgeOnly = fastGuardWiring({ VC_GUEST_JUDGE_PRIMARY: "gemini", GEMINI_API_KEY: "k", VC_FAST_GUARD_MODEL: "gemini-z" }, {}, slow);
  assert.ok(judgeOnly.judge && !judgeOnly.screen);
  assert.equal(judgeOnly.judge!.provider.model, "gemini-z");
  assert.throws(() => fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: "gemni", GEMINI_API_KEY: "k" }, {}, slow), /VC_SAFETY_SCREEN_PRIMARY must be "gemini" or unset/);
  assert.throws(() => fastGuardWiring({ VC_GUEST_JUDGE_PRIMARY: "gemini" }, {}, slow), /VC_GUEST_JUDGE_PRIMARY=gemini needs GEMINI_API_KEY/);
  // a rules (no-model) setup stays exactly as it was, but a typo still stops the start
  const rules = { kind: "rules", model: "rules" } as never;
  assert.deepEqual(fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: "gemini", VC_GUEST_JUDGE_PRIMARY: "gemini", GEMINI_API_KEY: "k" }, {}, { screen: rules, screenTimeoutMs: 9000, judge: rules }), {});
  assert.deepEqual(fastGuardWiring({ VC_SAFETY_SCREEN_PRIMARY: "gemini", GEMINI_API_KEY: "k" }, {}, { screenTimeoutMs: 0 }), {});
  assert.throws(() => fastGuardWiring({ VC_GUEST_JUDGE_PRIMARY: "glm" }, {}, { screenTimeoutMs: 0 }), /VC_GUEST_JUDGE_PRIMARY must be "gemini" or unset/);
});
