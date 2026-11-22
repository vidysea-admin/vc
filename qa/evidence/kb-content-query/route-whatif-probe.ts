// T-069 evidence script (maker's own run, not a product file and not a test). A WHAT-IF measurement: no product code is changed.
// Starts the real API in this process through the launcher's own test hook (`launch(env, overrides)`), on a local port, with
//   - the real search-only knowledge-base port, wrapped only to RECORD what each search returned inside the turn, and
//   - the engine's score limit set to the value given on the command line (the product default is 1.0).
// Then it sends full questions to the real anonymous route the way the widget does, prints one JSON line per question and
// stops the API again. It never prints the address, a key, a hit's text or a reply's text: counts, scores, states, lengths, times.
//
// Run (the .env path is the launcher's own file; values are never printed):
//   VC_ANONYMOUS_ENABLED=true VC_KB_SEARCH_TIMEOUT_CAP_MS=15000 pnpm --dir apps/api exec tsx --env-file=<path to .env> \
//     ../../qa/evidence/kb-content-query/route-whatif-probe.ts <score limit> <port> <demo page html with data-vc-key> <page origin> ["question" ...]
import { readFileSync } from "node:fs";
import { buildLauncherConfig, describeStartupError, launch } from "../../../apps/api/src/main.js";
import { createAnonymousKbClient } from "../../../mcp/university-kb/src/kb-client.js";
import { createStudentKbPort } from "../../../mcp/university-kb/src/source-kind.js";
import { guardClaims } from "../../../packages/engine/src/student/claims.js";
import { createProvider, loadProviderConfig } from "../../../packages/providers/src/index.js";

const [limitArg, portArg, page, origin, ...extra] = process.argv.slice(2);
const scoreLimit = Number(limitArg);
const port = Number(portArg);
const QUESTIONS =
  extra.length > 0
    ? extra
    : [
        "What are the visa requirements for studying in Canada?",
        "How do I apply for a scholarship in the UK?",
        "What are the fees for MBBS in India?",
        "Scholarships in Germany?",
        "What are the MBBS fees in Russia?",
        "What is the cost of living in Germany?",
        "Which exams are needed for the USA?",
        "What is the IELTS score needed for Canada?",
      ];

const pageKey = readFileSync(page!, "utf8").match(/data-vc-key\s*=\s*"([^"]+)"/)?.[1];
const baseUrl = process.env.VC_KB_BASE_URL?.trim();
const apiKey = process.env.VC_KB_ANON_API_KEY?.trim();
if (!pageKey || !baseUrl || !apiKey || !Number.isFinite(scoreLimit) || !Number.isInteger(port)) {
  console.log(JSON.stringify({ error: "missing page key, VC_KB_BASE_URL, VC_KB_ANON_API_KEY, score limit or port" }));
  process.exit(2);
}

// Same client the launcher builds (apps/api/src/main.ts): VC_KB_TIMEOUT_MS when set, else the client default.
const rawTimeout = Number(process.env.VC_KB_TIMEOUT_MS ?? "");
const timeout = Number.isInteger(rawTimeout) && rawTimeout >= 1_000 && rawTimeout <= 30_000 ? { timeoutMs: rawTimeout } : {};
const realPort = createStudentKbPort({ client: createAnonymousKbClient({ baseUrl, apiKey, ...timeout }) });

interface SearchRecord {
  status: string;
  hits: number;
  scores: number[];
  atOrAboveLimit: number;
  sourceKinds: string[];
  /** Words per hit, in score order (a length, never the text): tells a one-line chat turn from a passage that could carry a fact. */
  hitWords: number[];
  withSpeakerLabel: number;
  distinctSessions: number;
  ms: number;
}
let searches: SearchRecord[] = [];
// Held in memory for the guard replay below; never printed.
let lastSearchHits: unknown[] = [];
const recordingPort = {
  async searchKb(...args: Parameters<typeof realPort.searchKb>) {
    const started = Date.now();
    const r = await realPort.searchKb(...args);
    const hits = r.status === "ok" ? r.hits : [];
    lastSearchHits = hits;
    const scores = hits.map((h) => Math.round(h.score * 1000) / 1000);
    searches.push({
      status: r.status,
      hits: hits.length,
      scores,
      atOrAboveLimit: scores.filter((s) => s >= scoreLimit).length,
      sourceKinds: [...new Set(hits.map((h) => String(h.sourceKind)))],
      hitWords: hits.map((h) => String(h.text ?? "").split(/\s+/).filter(Boolean).length),
      withSpeakerLabel: hits.filter((h) => !!h.speakerLabel?.trim()).length,
      distinctSessions: new Set(hits.map((h) => h.sessionId)).size,
      ms: Date.now() - started,
    });
    return r;
  },
};

// The same model provider the API builds by default (apps/api/src/index.ts: createProvider(loadProviderConfig(env))), wrapped only to
// RECORD each model call: the skill name, the time, and for the answer skill how many claims the model drafted. The usage meter hook is
// not attached here, so this run's tokens are not counted by the per-turn meter; nothing else differs. Draft text stays in memory.
interface ModelRecord {
  skill: string;
  ok: boolean;
  ms: number;
  evidenceGiven?: number;
  draftClaims?: number;
  claimKinds?: string[];
  claimsCitingGivenEvidence?: number;
}
let modelCalls: ModelRecord[] = [];
let lastDraft: { claims: { text: string; kind: string; sourceIds: string[] }[]; evidenceIds: string[] } | undefined;
const realProvider = createProvider(loadProviderConfig(process.env)) as unknown as Record<string, unknown>;
const recordingProvider = new Proxy(realProvider, {
  get(target, prop) {
    const value = target[prop as string];
    if (prop !== "generate") return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    return async (req: { skillName?: string; input?: { evidence?: { id: string }[] } }) => {
      const started = Date.now();
      const rec: ModelRecord = { skill: String(req?.skillName ?? "?"), ok: false, ms: 0 };
      modelCalls.push(rec);
      try {
        const out = (await (value as (r: unknown) => Promise<unknown>).call(target, req)) as { claims?: { text: string; kind: string; sourceIds: string[] }[] };
        rec.ok = true;
        if (rec.skill === "kb-answer") {
          const evidenceIds = Array.isArray(req?.input?.evidence) ? req.input!.evidence!.map((e) => e.id) : [];
          const claims = Array.isArray(out?.claims) ? out.claims : [];
          rec.evidenceGiven = evidenceIds.length;
          rec.draftClaims = claims.length;
          rec.claimKinds = claims.map((c) => String(c.kind));
          rec.claimsCitingGivenEvidence = claims.filter((c) => Array.isArray(c.sourceIds) && c.sourceIds.some((id) => evidenceIds.includes(id))).length;
          lastDraft = { claims, evidenceIds };
        }
        return out;
      } finally {
        rec.ms = Date.now() - started;
      }
    };
  },
});

// The speakers file the launcher itself loads (needed by the guard replay); opens nothing.
const speakers = (buildLauncherConfig(process.env).anonymous as { speakers?: unknown } | undefined)?.speakers;

/** Replays the product's own claim guard on what the model drafted, with the same hits the turn gave the model. Counts only. */
async function replayGuard(): Promise<Record<string, unknown> | null> {
  if (!lastDraft) return null;
  const hits = (lastSearchHits as { turnId: string }[]).filter((h) => lastDraft!.evidenceIds.includes(h.turnId));
  const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
  try {
    const g = await guardClaims(lastDraft.claims as never, { hits: hits as never, now: new Date(), ...(speakers ? { speakers: speakers as never } : {}) });
    return { hitsGivenToGuard: hits.length, claimStatuses: count(g.claims.map((c) => String(c.status))), dropped: count(g.dropped.map((d) => d.reason)), unverifiedCount: g.unverifiedCount };
  } catch (err) {
    return { guardReplayFailed: err instanceof Error ? err.name : "error" };
  }
}

let api: Awaited<ReturnType<typeof launch>> | undefined;
try {
  // The override is merged into what the launcher builds from the environment (speakers, client key source); only kb and config are replaced.
  // The listening port is an http option (apps/api/src/index.ts resolvePort(env, http.port)), not a top-level one.
  api = await launch(process.env, { http: { port, provider: recordingProvider, anonymous: { kb: recordingPort, config: { searchScoreThreshold: scoreLimit } } } } as Parameters<typeof launch>[1]);
} catch (err) {
  // The launcher's own redaction first (credentials), then every address-shaped run is removed before anything is printed.
  const detail = describeStartupError(err)
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<url>")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "<ip>")
    .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)+\b/gi, "<host>")
    .slice(0, 300);
  console.log(JSON.stringify({ error: "launch failed", errorName: err instanceof Error ? err.name : "unknown", detail }));
  process.exit(1);
}

console.log(JSON.stringify({ scoreLimit, port: api.port, searchCeilingEnv: process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS ?? "(unset: 4000)", grounding: process.env.VC_GROUNDING ?? "(unset: off)" }));

for (const text of QUESTIONS) {
  searches = [];
  modelCalls = [];
  lastDraft = undefined;
  lastSearchHits = [];
  const started = Date.now();
  try {
    const res = await fetch(`http://127.0.0.1:${api.port}/v1/public/chat/turns`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "X-VC-Key": pageKey, origin: origin! },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(90_000),
    });
    let body: { state?: string; claims?: unknown[]; sources?: { kind?: string; sourceKind?: string }[]; message?: string } | null = null;
    try {
      body = (await res.json()) as typeof body;
    } catch {
      /* not json */
    }
    const sources = Array.isArray(body?.sources) ? body!.sources! : [];
    console.log(
      JSON.stringify({
        question: text,
        http: res.status,
        ms: Date.now() - started,
        state: body?.state ?? null,
        claims: Array.isArray(body?.claims) ? body!.claims!.length : null,
        sources: sources.length,
        sourceKinds: [...new Set(sources.map((s) => s?.kind ?? s?.sourceKind ?? "?"))],
        messageChars: typeof body?.message === "string" ? body!.message!.length : null,
        searchesInTurn: searches,
        modelCallsInTurn: modelCalls,
        guardReplay: await replayGuard(),
      }),
    );
  } catch (err) {
    console.log(JSON.stringify({ question: text, noAnswer: err instanceof Error ? err.name : "error", ms: Date.now() - started, searchesInTurn: searches }));
  }
}

try {
  await api.stop();
  console.log(JSON.stringify({ done: true, stopped: true }));
} catch {
  console.log(JSON.stringify({ done: true, stopped: false }));
}
process.exit(0);
