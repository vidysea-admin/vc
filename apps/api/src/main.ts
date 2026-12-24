/**
 * The production launcher (golive-launcher; gate qa/gates/golive-launch.md Q1): the process entrypoint that turns the
 * environment into one `startApi` call. `pnpm -C apps/api start` runs it (systemd unit: infra/ubuntu/vc-api.service).
 *
 * It owns only wiring, no behaviour:
 *   - the knowledge-base ports come from mcp/university-kb (`createStudentKbPort` over the real KB client): an ANONYMOUS
 *     port from the search-only key VC_KB_ANON_API_KEY, a CHAT port from VC_KB_API_KEY (`/ask` + sessions);
 *   - kb-direct-read (D-153 item 2, D-155): VC_KB_SOURCE=direct builds BOTH ports over the knowledge base's own database, read-only
 *     (`createDirectKbClient` over `openKbReadOnlyDb`), instead of the KB service: no KB address or key is read, VC_KB_TENANT_ID names the
 *     one tenant (required, no default) and the database is opened lazily on the first search, on a second client from MONGODB_URL;
 *   - the speakers file comes from VC_SPEAKERS_FILE (JSON, SpeakersFileSchema), else an empty list (nothing is quotable
 *     by name until the KnowledgeBase team supplies one, gate Q5);
 *   - the per-client rate-limit key is the `X-Real-IP` header nginx sets from `$remote_addr` (gate Q3). `X-Forwarded-For`
 *     is never read: a client can put anything in its left entries. The server binds 127.0.0.1, so only nginx can reach it.
 *     Cloud Run (cloudrun-deploy, opt-in): VC_BIND_HOST=0.0.0.0 with VC_CLIENT_IP_SOURCE=cloud-run binds every interface and
 *     keys on the right-most X-Forwarded-For entry (the one Google's front end appends); any other pairing is refused. The
 *     container maps Cloud Run's PORT onto VC_API_PORT.
 *   - a surface whose flag is on but whose configuration is missing REFUSES to start, naming the missing variable.
 *
 * `buildLauncherConfig` is pure (no network, no listening socket); `launch` is the only function that starts anything.
 * Importing this module does nothing: it runs only when it is the process entrypoint.
 */
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SpeakersFileSchema, createCareerLibraryClient, createSiteSearchClient, type SpeakersFile } from "@vc/engine";
import { GeminiLiveProvider, type GeminiLiveConnector } from "@vc/providers";
import { KB_DB_NAME, connectFromEnv, openKbReadOnlyDb, type MongoClientFactory } from "@vc/db";
import {
  createAnonymousKbClient,
  createDirectKbClient,
  createKnowledgeBaseClient,
  createStudentKbPort,
  resolveSearchTimeoutCapMs,
  type KbDirectDb,
} from "@vc/mcp-university-kb";
import { anonymousEnabledFromEnv, normalizeClientAddress } from "./anonymous.js";
import { STUDENT_JWT_ENV, studentJwtConfigFromEnv } from "./auth.js";
import { chatEnabledFromEnv } from "./chat.js";
import { voiceEnabledFromEnv } from "./voice.js";
import { startApi, type Api, type StartApiOptions, type StartApiVoiceOptions } from "./index.js";
import type { ApiRequest } from "./server.js";

type Env = Record<string, string | undefined>;
type HttpOptions = NonNullable<StartApiOptions["http"]>;

/** A launch refusal: names the missing or bad variable, never its value. */
export class LauncherConfigError extends Error {
  constructor(message: string) {
    super(`LauncherConfigError: ${message}`);
    this.name = "LauncherConfigError";
  }
}

/**
 * D-168: the non-secret tunables that `config/vc-settings.json` may set. The file is committed and ships in the image, so a
 * change is a reviewed push through CI/CD, not a console edit. A value in the file OVERRIDES the environment; a key the file
 * leaves out keeps the environment value, then the code default. Secrets and addresses never belong here: the list is
 * closed, and a key outside it refuses startup (Cloud Run keeps serving the previous revision).
 */
export const SETTINGS_FILE_KEYS = [
  "VC_GROUNDING",
  "VC_GROUNDING_MAX_PER_SESSION",
  "VC_GROUNDING_MAX_PER_DAY",
  "VC_TEXT_CHAIN",
  "VC_TEXT_CHAIN_HOP_TIMEOUT_MS",
  "VC_TEXT_CHAIN_DEADLINE_MS",
  "VC_LLM_ATTEMPT_TIMEOUT_MS",
  "VC_CONCERN_TIMEOUT_MS",
  "VC_CHAIN_MONTHLY_CAP_USD",
] as const;

/** Where the launcher reads the settings file: `config/vc-settings.json` at the repository root (the image copies the repo). */
export const SETTINGS_FILE_PATH = fileURLToPath(new URL("../../../config/vc-settings.json", import.meta.url));

/** The file's text, or undefined when there is no file. Any other read failure (a directory, no permission) refuses startup. */
export function readSettingsFile(path: string = SETTINGS_FILE_PATH): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new LauncherConfigError(`config/vc-settings.json could not be read (${(err as NodeJS.ErrnoException).code ?? "error"})`);
  }
}

/** Every listed setting except the word settings and the model order below is a positive whole number: digits only (no sign, exponent, hex, space, newline or `=`), checked before anything is written. */
const SETTINGS_VALUE = /^[1-9][0-9]{0,8}$/;

/** D-238: the one word-valued setting. Grounding is on only for exactly "gemini"; "off" turns it off. Anything else refuses startup. */
const WORD_SETTINGS: Readonly<Record<string, readonly string[]>> = { VC_GROUNDING: ["gemini", "off"] };

/** 24 Dec (Umesh): the order of the chat's models. Model names only: `ollama:<id>` entries, then at most one closing `gemini:<id>`. */
const CHAIN_VALUE = /^ollama:[A-Za-z0-9][A-Za-z0-9._:-]{0,63}(?:,ollama:[A-Za-z0-9][A-Za-z0-9._:-]{0,63}){0,4}(?:,gemini:[A-Za-z0-9][A-Za-z0-9._-]{0,63})?$/;

/**
 * Validates the whole file first, then writes the listed values into `env` (the process environment in production), so every
 * reader, including modules that read `process.env` directly, sees one value. Returns the keys set and the keys whose
 * environment value was replaced: names only, never values. A bad file changes nothing.
 */
export function applySettingsFile(env: Env, raw: string | undefined): { applied: string[]; overrode: string[] } {
  if (raw === undefined) return { applied: [], overrode: [] };
  let doc: unknown;
  try {
    doc = JSON.parse(raw.replace(/^﻿/, "")); // a byte-order mark from a Windows editor is not an error
  } catch {
    throw new LauncherConfigError("config/vc-settings.json is not valid JSON");
  }
  if (typeof doc !== "object" || doc === null || Array.isArray(doc) || (doc as { version?: unknown }).version !== 1) {
    throw new LauncherConfigError('config/vc-settings.json must be an object with "version": 1');
  }
  const settings = (doc as { settings?: unknown }).settings;
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) {
    throw new LauncherConfigError('config/vc-settings.json needs a "settings" object');
  }
  const allowed: ReadonlySet<string> = new Set(SETTINGS_FILE_KEYS);
  const values: [string, string][] = [];
  for (const key of Object.keys(settings)) {
    if (!allowed.has(key)) throw new LauncherConfigError(`config/vc-settings.json: ${key} is not a setting this file may hold (allowed: ${SETTINGS_FILE_KEYS.join(", ")})`);
    const v = (settings as Record<string, unknown>)[key];
    if (key === "VC_TEXT_CHAIN") {
      if (typeof v !== "string" || !CHAIN_VALUE.test(v)) throw new LauncherConfigError('config/vc-settings.json: VC_TEXT_CHAIN must list "ollama:<model>" names, then at most one closing "gemini:<model>"');
      values.push([key, v]);
      continue;
    }
    const words = Object.hasOwn(WORD_SETTINGS, key) ? WORD_SETTINGS[key] : undefined;
    if (words) {
      if (typeof v !== "string" || !words.includes(v)) throw new LauncherConfigError(`config/vc-settings.json: ${key} must be ${words.map((w) => `"${w}"`).join(" or ")}`);
      values.push([key, v]);
      continue;
    }
    const text = typeof v === "number" && Number.isSafeInteger(v) ? String(v) : typeof v === "string" ? v : undefined;
    if (text === undefined || !SETTINGS_VALUE.test(text)) throw new LauncherConfigError(`config/vc-settings.json: ${key} must be a positive whole number`);
    values.push([key, text]);
  }
  const overrode = values.filter(([k, v]) => env[k] !== undefined && env[k] !== v).map(([k]) => k);
  for (const [k, v] of values) env[k] = v;
  return { applied: values.map(([k]) => k), overrode };
}

/** What main() runs before launch(): applies the settings file to `env` and logs the key names (never values). Throws on a bad file, so startup fails. */
export function applySettingsAtStartup(env: Env, path: string = SETTINGS_FILE_PATH, log: (line: string) => void = (l) => console.error(l)): { applied: string[]; overrode: string[] } {
  const settings = applySettingsFile(env, readSettingsFile(path));
  log(JSON.stringify({ level: "info", event: "vc_settings_file", applied: settings.applied, overrode: settings.overrode, ts: new Date().toISOString() }));
  return settings;
}

/** The header nginx sets (`proxy_set_header X-Real-IP $remote_addr`). */
export const CLIENT_KEY_HEADER = "x-real-ip";

/**
 * The anonymous limiter's client key: the single `X-Real-IP` header value when it is a well-formed IP address, else
 * `undefined` (one shared bucket: stricter, never looser). `X-Forwarded-For` is deliberately not consulted.
 */
export function clientKeyFromRequest(req: Pick<ApiRequest, "headers">): string | undefined {
  const raw = req.headers[CLIENT_KEY_HEADER];
  if (typeof raw !== "string") return undefined; // absent, or repeated (an array): not a value nginx sets
  const value = raw.trim();
  if (isIP(value) === 0) return undefined;
  return normalizeClientAddress(value);
}

/**
 * Cloud Run mode (VC_CLIENT_IP_SOURCE=cloud-run): the client key is the RIGHT-MOST `X-Forwarded-For` entry. Google's front
 * end appends the address it saw to whatever the client sent, so every entry to its left is client-controlled and is never
 * read. If a Google external load balancer is ever put in front, the right-most entry becomes the balancer's own address and
 * every client shares one bucket: stricter, never looser. A malformed list, a trailing empty entry, an address with a port,
 * or a repeated header is `undefined` (one shared bucket). `X-Real-IP` is ignored here: without nginx a client can set it.
 */
export function clientKeyFromForwardedFor(req: Pick<ApiRequest, "headers">): string | undefined {
  const raw = req.headers["x-forwarded-for"];
  if (typeof raw !== "string") return undefined;
  const entries = raw.split(",").map((e) => e.trim());
  if (entries.some((e) => e === "" || isIP(e) === 0)) return undefined;
  return normalizeClientAddress(entries[entries.length - 1]!);
}

const BIND_HOSTS = ["127.0.0.1", "0.0.0.0"] as const;
const CLIENT_IP_SOURCES = ["x-real-ip", "cloud-run"] as const;

/**
 * The bind address and the client-key source, checked together. Default: 127.0.0.1 + X-Real-IP (nginx in front). Cloud Run:
 * 0.0.0.0 + cloud-run. Any other pairing is refused: a public bind that trusts X-Real-IP lets a client choose its own
 * rate-limit bucket, and cloud-run behind loopback means no proxy can be Google's front end. Errors name the variable only.
 */
function bindingFromEnv(env: Env): { host: (typeof BIND_HOSTS)[number]; clientKey: (req: Pick<ApiRequest, "headers">) => string | undefined } {
  const host = present(env, "VC_BIND_HOST") ?? "127.0.0.1";
  if (!(BIND_HOSTS as readonly string[]).includes(host)) throw new LauncherConfigError("VC_BIND_HOST must be 127.0.0.1 or 0.0.0.0");
  const source = present(env, "VC_CLIENT_IP_SOURCE") ?? "x-real-ip";
  if (!(CLIENT_IP_SOURCES as readonly string[]).includes(source)) throw new LauncherConfigError("VC_CLIENT_IP_SOURCE must be x-real-ip or cloud-run");
  if (source === "cloud-run" && host !== "0.0.0.0") throw new LauncherConfigError("VC_CLIENT_IP_SOURCE=cloud-run requires VC_BIND_HOST=0.0.0.0");
  if (source === "x-real-ip" && host === "0.0.0.0") throw new LauncherConfigError("VC_BIND_HOST=0.0.0.0 requires VC_CLIENT_IP_SOURCE=cloud-run (X-Real-IP is client-controlled without nginx)");
  return { host: host as (typeof BIND_HOSTS)[number], clientKey: source === "cloud-run" ? clientKeyFromForwardedFor : clientKeyFromRequest };
}

function present(env: Env, name: string): string | undefined {
  const v = env[name];
  return v === undefined || v.trim() === "" ? undefined : v.trim();
}

function requireVars(env: Env, surface: string, names: readonly string[]): void {
  for (const name of names) {
    if (present(env, name) === undefined) throw new LauncherConfigError(`${surface} is enabled but ${name} is not set`);
  }
}

/** VC_SPEAKERS_FILE (JSON, SpeakersFileSchema) else an empty list. A set-but-unreadable or invalid file is a refusal, never a silent empty list. */
export function loadSpeakers(env: Env, readFile: (path: string) => string = (p) => readFileSync(p, "utf8")): SpeakersFile {
  const path = present(env, "VC_SPEAKERS_FILE");
  if (path === undefined) return { speakers: [] };
  let json: unknown;
  try {
    json = JSON.parse(readFile(path));
  } catch {
    throw new LauncherConfigError("VC_SPEAKERS_FILE is set but the file cannot be read as JSON");
  }
  const parsed = SpeakersFileSchema.safeParse(json);
  if (!parsed.success) throw new LauncherConfigError("VC_SPEAKERS_FILE does not match the speakers file schema");
  return parsed.data;
}

export interface LauncherDeps {
  /** Tests inject a reader; default reads the file from disk. */
  readFile?: (path: string) => string;
  /** Offline connector seam; not used with voice off. */
  voiceConnector?: GeminiLiveConnector;
  /** Trusted programmatic wiring, never supplied by a browser. */
  voiceOverride?: StartApiVoiceOptions;
  /** Tests only: the Mongo client factory for the direct knowledge-base read (default: the real driver). Never read from the environment. */
  kbClientFactory?: MongoClientFactory;
}

type KbSource = "service" | "direct";

/** Mirrors KB_DIRECT_MAX_DEADLINE_MS in mcp/university-kb/src/kb-direct.ts (the direct client's own ceiling); a test pins that the second client's timeout never exceeds it. */
const KB_DIRECT_DEADLINE_CEILING_MS = 5000;

/** VC_KB_SOURCE: absent or empty is `service` (today's behaviour); only the exact words `service` and `direct` are accepted, anything else refuses start. */
function kbSourceFromEnv(env: Env): KbSource {
  const raw = env.VC_KB_SOURCE;
  if (raw === undefined || raw === "") return "service";
  if (raw === "service" || raw === "direct") return raw;
  throw new LauncherConfigError("VC_KB_SOURCE must be service or direct");
}

/** VC_KB_DB_NAME (direct mode): unset or empty is the default database; any other value (even a padded or re-cased default) refuses start. */
function kbDbNameFromEnv(env: Env): string {
  const raw = env.VC_KB_DB_NAME;
  if (raw === undefined || raw === "") return KB_DB_NAME;
  if (raw !== KB_DB_NAME) throw new LauncherConfigError("VC_KB_DB_NAME must be the knowledge-base database name, or left unset");
  return raw;
}

/**
 * The lazy second connection for the direct knowledge-base read (plan section 2, the KB contract section 9): the first search builds a client from
 * MONGODB_URL (the one connection setting), connects, and opens the knowledge-base database read-only. Only a SUCCESSFUL open is kept; a failed connect
 * closes that client, logs an event name only (never the error text, which can echo the connection value) and is thrown so the search reads as
 * "unavailable", and the next search tries again. `closers` receives the one function that closes the client if it was opened.
 */
function kbDirectOpener(env: Env, deps: LauncherDeps, dbName: string, deadlineMs: number, closers: Array<() => Promise<void>>): () => Promise<KbDirectDb> {
  let client: ReturnType<typeof connectFromEnv>["client"] | undefined;
  let ready: Promise<KbDirectDb> | undefined;
  let closed = false; // set by the closer: after shutdown no client is kept and none is built
  closers.push(async () => {
    closed = true;
    const open = client;
    client = undefined;
    ready = undefined;
    if (open) await open.close();
  });
  // One fixed text for every way an open can fail: a driver or builder error can carry a setting value and must never be copied on.
  const failure = (): Error => new Error("knowledge-base connection failed");
  // The knowledge-base client's own timeout is never longer than the search deadline: a copy of the settings carries it (the process environment is not changed,
  // and the first database client, built elsewhere from the real environment, is unaffected).
  const clientEnv: Env = { ...env, MONGO_CLIENT_TIMEOUT_MS: String(deadlineMs) };
  const open = async (): Promise<KbDirectDb> => {
    let connected: ReturnType<typeof connectFromEnv>["client"] | undefined;
    try {
      connected = connectFromEnv(clientEnv, deps.kbClientFactory).client;
      // The connect is bounded: a connect that never settles must not become the remembered open (the next search would wait on it forever).
      const attempt = connected.connect();
      attempt.catch(() => undefined);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([attempt, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), deadlineMs); })]);
      } catch (error) {
        // A connect that finishes after its timeout leaves a connected client nobody owns: close it again when it does.
        const late = connected;
        void attempt.then(() => late.close().catch(() => undefined), () => undefined);
        throw error;
      } finally {
        clearTimeout(timer);
      }
      if (closed) throw new Error("closed while connecting"); // shutdown ran while the connect was in flight
      const db = openKbReadOnlyDb(connected, dbName);
      client = connected;
      return db;
    } catch {
      // not awaited: closing a client that is still connecting must not block the search
      if (connected) void connected.close().catch(() => undefined);
      throw failure();
    }
  };
  return () => {
    if (closed) return Promise.reject(failure());
    ready ??= open().catch((err: unknown) => {
      ready = undefined; // a failed attempt is never cached: the next search tries again
      console.warn(JSON.stringify({ level: "warn", event: "vc_kb_direct_connect_failed", ts: new Date().toISOString() }));
      throw err;
    });
    return ready;
  };
}

function voiceConfig(env: Env, deps: LauncherDeps): StartApiVoiceOptions {
  const supplied = deps.voiceOverride ?? {};
  let live = supplied.live;
  if (!live) {
    requireVars(env, "VC_VOICE_ENABLED", ["GEMINI_API_KEY", "VC_VOICE_MODEL"]);
    const apiKey = env.GEMINI_API_KEY!, model = env.VC_VOICE_MODEL!;
    if (!/^[A-Za-z0-9._/-]{1,200}$/.test(model)) throw new LauncherConfigError("VC_VOICE_MODEL is invalid");
    // Client/SDK import and network are deferred until the existing gated voice session connects.
    const connector: GeminiLiveConnector = deps.voiceConnector ?? {
      async connect({ model, config, callbacks }) {
        try {
          const { GoogleGenAI } = await import("@google/genai");
          const sdk = new GoogleGenAI({ apiKey, httpOptions: { timeout: 10_000 } });
          const connection = await sdk.live.connect({ model, config, callbacks });
          return {
            sendRealtimeInput: (input) => connection.sendRealtimeInput(input),
            sendToolResponse: (input) => connection.sendToolResponse(input),
            close: () => connection.close(),
          };
        } catch { throw new Error("Voice provider connection failed"); }
      },
    };
    live = new GeminiLiveProvider({ model, connector });
  }
  const wsSecret = supplied.wsSecret ?? new TextEncoder().encode(env.VC_VOICE_WS_SECRET ?? "");
  if (!(wsSecret instanceof Uint8Array) || wsSecret.byteLength < 32) throw new LauncherConfigError("VC_VOICE_WS_SECRET must contain at least32 UTF-8 bytes");
  const wsBaseUrl = supplied.wsBaseUrl ?? env.VC_VOICE_WS_BASE_URL;
  try {
    const url = new URL(wsBaseUrl ?? "");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (!(url.protocol === "wss:" || (url.protocol === "ws:" && local)) || url.username || url.password || url.search || url.hash) throw new Error("invalid");
  } catch { throw new LauncherConfigError("VC_VOICE_WS_BASE_URL must be a credential-free wss URL (ws allowed only on loopback)"); }
  // voice-crisis-same-as-chat (Umesh 2026-10-29): a voice crisis is the chat crisis. The message is the engine's own constant (voice.ts), shown as text;
  // there is no pre-recorded crisis clip, no PCM file or hash to configure, and nothing to vet. `{}` takes the default crisis detector.
  const crisis = supplied.crisis ?? {};
  return { ...supplied, live, crisis, wsSecret, wsBaseUrl: wsBaseUrl! };
}

/**
 * Turns the environment into the `http` options for `startApi`. Pure: builds clients (no I/O until a request) and reads the
 * speakers file; opens nothing. Throws `LauncherConfigError` naming the missing variable when an enabled surface lacks config.
 */
export function buildLauncherConfig(env: Env, deps: LauncherDeps = {}): HttpOptions {
  return buildLauncherParts(env, deps).http;
}

/** `buildLauncherConfig` plus the function that closes what the config opened lazily (the direct knowledge-base client). Opens nothing itself. Exported so tests can drive the shutdown path without a server. */
export function buildLauncherParts(env: Env, deps: LauncherDeps): { http: HttpOptions; close: () => Promise<void> } {
  const closers: Array<() => Promise<void>> = [];
  const close = async (): Promise<void> => {
    for (const fn of closers) await fn();
  };
  const binding = bindingFromEnv(env);
  const http: HttpOptions = { host: binding.host };
  const anonymous = anonymousEnabledFromEnv(env);
  const chat = chatEnabledFromEnv(env);
  const voice = voiceEnabledFromEnv(env);
  const kbSource = kbSourceFromEnv(env);
  if (!anonymous && !chat && !voice) return { http, close };

  const speakers = loadSpeakers(env, deps.readFile);
  // T-057: optional KB client timeout (ms), bounded 1000..30000; unset keeps the client default. A bad value fails startup by name.
  const kbTimeoutRaw = present(env, "VC_KB_TIMEOUT_MS");
  const kbTimeoutMs = kbTimeoutRaw === undefined ? undefined : Number(kbTimeoutRaw);
  if (kbTimeoutMs !== undefined && !(Number.isInteger(kbTimeoutMs) && kbTimeoutMs >= 1_000 && kbTimeoutMs <= 30_000)) {
    throw new LauncherConfigError("VC_KB_TIMEOUT_MS must be an integer between 1000 and 30000");
  }
  const kbTimeout = kbTimeoutMs === undefined ? {} : { timeoutMs: kbTimeoutMs };

  // kb-direct-read: ONE direct client serves both ports (one lazy second connection). Built on first use, after the surface's own checks, so a refusal names the surface.
  let direct: ReturnType<typeof createDirectKbClient> | undefined;
  const directClient = (surface: string): ReturnType<typeof createDirectKbClient> => {
    requireVars(env, surface, ["VC_KB_TENANT_ID", "MONGODB_URL"]);
    const dbName = kbDbNameFromEnv(env);
    if (direct === undefined) {
      // The ceiling is the shared parser's own (it reads VC_KB_SEARCH_TIMEOUT_CAP_MS from the process environment, as the service client does): no second parse here.
      // The direct client never uses more than KB_DIRECT_MAX_DEADLINE_MS (not exported by the package), so the opener's bound and the second client's timeout use the same effective value.
      const cap = Math.min(resolveSearchTimeoutCapMs({}), KB_DIRECT_DEADLINE_CEILING_MS);
      const deadlineMs = kbTimeoutMs === undefined ? cap : Math.min(cap, kbTimeoutMs);
      try {
        // The tenant is read raw (never trimmed): a padded, control-character or over-long value is refused by the client, and the refusal never carries the value.
        direct = createDirectKbClient({ openDb: kbDirectOpener(env, deps, dbName, deadlineMs, closers), tenantId: env.VC_KB_TENANT_ID!, deadlineMs });
      } catch {
        throw new LauncherConfigError("VC_KB_TENANT_ID must be a non-empty string of at most 64 characters, without surrounding whitespace or control characters");
      }
    }
    return direct;
  };

  if (anonymous) {
    // 30 Nov "help, then tell": the public PathLynks Career Library search; unset = the pre-prod default. A bad value fails startup by name, never echoed.
    let careerLibrary: ReturnType<typeof createCareerLibraryClient>;
    try {
      const libraryUrl = present(env, "VC_PATHLYNKS_LIBRARY_URL");
      careerLibrary = createCareerLibraryClient(libraryUrl === undefined ? {} : { baseUrl: libraryUrl });
    } catch {
      throw new LauncherConfigError("VC_PATHLYNKS_LIBRARY_URL must be an https address");
    }
    if (kbSource === "direct") {
      http.anonymous = { kb: createStudentKbPort({ client: directClient("VC_ANONYMOUS_ENABLED") }), speakers, clientKey: binding.clientKey, careerLibrary };
    } else {
      requireVars(env, "VC_ANONYMOUS_ENABLED", ["VC_KB_BASE_URL", "VC_KB_ANON_API_KEY"]);
      const client = createAnonymousKbClient({ baseUrl: present(env, "VC_KB_BASE_URL")!, apiKey: present(env, "VC_KB_ANON_API_KEY")!, ...kbTimeout });
      http.anonymous = { kb: createStudentKbPort({ client }), speakers, clientKey: binding.clientKey, careerLibrary };
    }
  }

  if (chat) {
    if (kbSource === "service") requireVars(env, "VC_CHAT_ENABLED", ["VC_KB_BASE_URL", "VC_KB_API_KEY"]);
    // The student JWT verifier is built here only to fail early and by name; startApi builds its own from the same env.
    const jwtVars = [STUDENT_JWT_ENV.issuer, STUDENT_JWT_ENV.audience];
    requireVars(env, "VC_CHAT_ENABLED", jwtVars);
    if (![STUDENT_JWT_ENV.publicKey, STUDENT_JWT_ENV.jwksUrl, STUDENT_JWT_ENV.hs256Secret].some((n) => present(env, n) !== undefined)) {
      throw new LauncherConfigError(
        `VC_CHAT_ENABLED is enabled but none of ${STUDENT_JWT_ENV.publicKey}, ${STUDENT_JWT_ENV.jwksUrl}, ${STUDENT_JWT_ENV.hs256Secret} is set`,
      );
    }
    try {
      studentJwtConfigFromEnv(env);
    } catch (err) {
      throw new LauncherConfigError(`VC_CHAT_ENABLED is enabled but the student JWT configuration is invalid (${err instanceof Error ? err.message : "error"})`);
    }
    // Direct mode: the same search-only client; the chat port then has no /ask and no getSession (zero hits give the fixed no-sourced-answer text).
    const client = kbSource === "direct"
      ? directClient("VC_CHAT_ENABLED")
      : createKnowledgeBaseClient({ baseUrl: present(env, "VC_KB_BASE_URL")!, apiKey: present(env, "VC_KB_API_KEY")!, ...kbTimeout });
    http.chat = { kb: createStudentKbPort({ client }), speakers };
  }
  // 7 Dec: the site's public search, read before a programme-search answer (one fixed https address; closed-list words only).
  if (anonymous || chat) http.siteSearch = createSiteSearchClient();
  if (voice) http.voice = { speakers, ...voiceConfig(env, deps) };
  return { http, close };
}

/**
 * ISS-vidysea-main-merge-1: the admin options the launcher adds. On the public bind (0.0.0.0, which bindingFromEnv ties to
 * cloud-run) the admin login limiter keys on the same client key as the anonymous limiter, because X-Real-IP is client-controlled
 * there. Behind nginx (loopback) nothing is added and the admin default stays. A test override's own clientKey wins; an
 * absent or undefined one never erases the bound key.
 */
export function adminOptionsFromEnv(env: Env, over?: StartApiOptions["admin"]): StartApiOptions["admin"] {
  const binding = bindingFromEnv(env);
  if (binding.host !== "0.0.0.0") return over;
  return { ...over, clientKey: over?.clientKey ?? binding.clientKey };
}

/**
 * Builds the config and starts the API. `overrides` are for tests (a fake Mongo client, a mock provider, a port 0, a gates
 * directory): the built `anonymous` / `chat` options are extended by, not replaced with, the override's.
 */
export async function launch(env: Env = process.env, overrides: Partial<StartApiOptions> & { http?: HttpOptions } = {}, deps: LauncherDeps = {}): Promise<Api> {
  const { http: over, ...rest } = overrides;
  const { http: built, close: closeKb } = buildLauncherParts(env, { ...deps, ...(over?.voice ? { voiceOverride: over.voice } : {}) });
  const http: HttpOptions = {
    ...built,
    ...over,
    ...(built.anonymous || over?.anonymous ? { anonymous: { ...built.anonymous, ...over?.anonymous } } : {}),
    ...(built.chat || over?.chat ? { chat: { ...built.chat, ...over?.chat } } : {}),
    ...(built.voice || over?.voice ? { voice: { ...built.voice, ...over?.voice } } : {}),
  };
  const admin = adminOptionsFromEnv(env, rest.admin);
  let api: Api;
  try {
    api = await startApi(env, { ...rest, ...(admin ? { admin } : {}), http });
  } catch (err) {
    await closeKb().catch(() => undefined);
    throw err;
  }
  // kb-direct-read: the lazily opened knowledge-base client (if any search opened one) closes with the API, so the process can exit.
  const stopApi = api.stop;
  return {
    ...api,
    stop: async () => {
      try {
        await stopApi();
      } finally {
        // A failing close must not turn a finished shutdown into a rejection; the log line holds the event name only (a driver error can echo a setting).
        await closeKb().catch(() => console.warn(JSON.stringify({ level: "warn", event: "vc_kb_direct_close_failed", ts: new Date().toISOString() })));
      }
    },
  };
}

/** A Mongo URI's userinfo (user:password@) up to the LAST "@" before the first "/" (a raw "@" in a password must not end the match early). */
const MONGO_USERINFO = /mongodb(\+srv)?:\/\/[^\s/]*@/gi;
/** A credential-shaped run: sk-..., key..., token... followed by 16 or more id characters. */
const SECRET_RUN = /\b(sk|key|token)[-_A-Za-z0-9]{16,}/g;

/**
 * What the process prints when it fails to start: the error name and message only (never the environment), with any
 * Mongo URI credentials and credential-shaped runs redacted. A third-party error (the Mongo driver, a provider loader) can
 * echo a value it was handed, e.g. `VC_LLM_PROVIDER must be ... (got "mongodb+srv://user:pw@host")`; a config error
 * already names the variable and never a value, and passes through unchanged.
 */
export function describeStartupError(err: unknown): string {
  if (!(err instanceof Error)) return "unknown error";
  const raw = err.message.startsWith(err.name) ? err.message : `${err.name}: ${err.message}`;
  return raw.replace(MONGO_USERINFO, "mongodb://***@").replace(SECRET_RUN, "[redacted]");
}

async function main(): Promise<void> {
  let api: Api;
  try {
    applySettingsAtStartup(process.env);
    api = await launch(process.env);
  } catch (err) {
    console.error(`vc-api failed to start: ${describeStartupError(err)}`);
    process.exit(1);
  }
  console.error(JSON.stringify({ level: "info", event: "vc_api_listening", port: api.port, ts: new Date().toISOString() }));
  let stopping = false;
  const shutdown = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.error(JSON.stringify({ level: "info", event: "vc_api_stopping", signal, ts: new Date().toISOString() }));
    api.stop().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// Run only as the process entrypoint (never on import: contract B8).
if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  void main();
}
