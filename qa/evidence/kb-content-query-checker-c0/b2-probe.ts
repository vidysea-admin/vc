// Checker c0 instrument for B2/B3: the wait the client really arms on /search, /ask, /route.
// Method 1: wrap globalThis.setTimeout, record the delay armed during one call (fetch answers at once, timer is cleared).
// Method 2: a fetch that hangs until the abort signal fires; measure real elapsed ms (a few cases only).
import { createAnonymousKbClient, createKnowledgeBaseClient, resetKbBreakers } from "../../../mcp/university-kb/src/kb-client.js";

const realSetTimeout = globalThis.setTimeout;
let armed: number[] = [];
(globalThis as any).setTimeout = (fn: any, ms?: number, ...rest: any[]) => {
  armed.push(Number(ms));
  return realSetTimeout(fn, ms, ...rest);
};

const okFetch = (async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;

async function armedFor(kind: "search" | "ask" | "route", opts: Record<string, unknown>, env: string | undefined): Promise<number[]> {
  resetKbBreakers();
  if (env === undefined) delete process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS;
  else process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS = env;
  const base = { baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl: okFetch, ...opts } as any;
  const c: any = kind === "search" ? createAnonymousKbClient(base) : createKnowledgeBaseClient(base);
  armed = [];
  if (kind === "search") await c.search("fees", 5);
  else if (kind === "ask") await c.ask("fees");
  else await c.route("fees", 5);
  const out = armed.filter((n) => n >= 100);
  armed = [];
  return out;
}

const T30 = { timeoutMs: 30000 };
const CASES: { name: string; opts: Record<string, unknown>; env: string | undefined }[] = [
  { name: "no setting (client default timeoutMs)", opts: {}, env: undefined },
  { name: "no setting, timeoutMs 30000", opts: { ...T30 }, env: undefined },
  { name: "option 9000, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 9000 }, env: undefined },
  { name: "option 9000, no timeoutMs", opts: { searchTimeoutCapMs: 9000 }, env: undefined },
  { name: "env 9000, timeoutMs 30000", opts: { ...T30 }, env: "9000" },
  { name: "env 9000, no timeoutMs", opts: {}, env: "9000" },
  { name: "option 7000 + env 9000, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 7000 }, env: "9000" },
  { name: "option 9000 + env 7000, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 9000 }, env: "7000" },
  { name: "option 0, no env", opts: { ...T30, searchTimeoutCapMs: 0 }, env: undefined },
  { name: "option 0, env 9000", opts: { ...T30, searchTimeoutCapMs: 0 }, env: "9000" },
  { name: "env 0", opts: { ...T30 }, env: "0" },
  { name: "option -5, no env", opts: { ...T30, searchTimeoutCapMs: -5 }, env: undefined },
  { name: "env -5", opts: { ...T30 }, env: "-5" },
  { name: "option 2500.5", opts: { ...T30, searchTimeoutCapMs: 2500.5 }, env: undefined },
  { name: "env 2500.5", opts: { ...T30 }, env: "2500.5" },
  { name: "option NaN", opts: { ...T30, searchTimeoutCapMs: NaN }, env: undefined },
  { name: "option Infinity", opts: { ...T30, searchTimeoutCapMs: Infinity }, env: undefined },
  { name: "option text 'abc'", opts: { ...T30, searchTimeoutCapMs: "abc" }, env: undefined },
  { name: "option string '9000'", opts: { ...T30, searchTimeoutCapMs: "9000" }, env: undefined },
  { name: "env text 'abc'", opts: { ...T30 }, env: "abc" },
  { name: "env empty string", opts: { ...T30 }, env: "" },
  { name: "env spaces only", opts: { ...T30 }, env: "   " },
  { name: "env ' 9000 '", opts: { ...T30 }, env: " 9000 " },
  { name: "env '9e3'", opts: { ...T30 }, env: "9e3" },
  { name: "env '9000ms'", opts: { ...T30 }, env: "9000ms" },
  { name: "option 1e9, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 1e9 }, env: undefined },
  { name: "env 99999999999, timeoutMs 30000", opts: { ...T30 }, env: "99999999999" },
  { name: "option 20000, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 20000 }, env: undefined },
  { name: "option 20001, timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 20001 }, env: undefined },
  { name: "option 9000, timeoutMs 2000 (smaller client timeout)", opts: { timeoutMs: 2000, searchTimeoutCapMs: 9000 }, env: undefined },
  { name: "env 9000, timeoutMs 2000", opts: { timeoutMs: 2000 }, env: "9000" },
  { name: "no setting, timeoutMs 2000", opts: { timeoutMs: 2000 }, env: undefined },
  { name: "option 1500 (below default), timeoutMs 30000", opts: { ...T30, searchTimeoutCapMs: 1500 }, env: undefined },
];

async function hang(opts: Record<string, unknown>, env: string | undefined): Promise<number> {
  if (env === undefined) delete process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS;
  else process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS = env;
  const hangFetch = ((_u: string, init?: RequestInit) =>
    new Promise((_res, rej) => {
      init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })));
    })) as unknown as typeof fetch;
  const c = createAnonymousKbClient({ baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl: hangFetch, ...opts } as any);
  const t0 = Date.now();
  const r: any = await c.search("fees", 5);
  const ms = Date.now() - t0;
  if (r.status !== "unavailable" || r.reason !== "timeout") throw new Error("expected timeout, got " + r.status + "/" + r.reason);
  return ms;
}

async function main() {
  for (const c of CASES) {
    const s = await armedFor("search", c.opts, c.env);
    console.log(JSON.stringify({ case: c.name, searchWaitMs: s }));
  }
  for (const [label, opts] of [["default", {}], ["option 9000 + timeoutMs 30000", { ...T30, searchTimeoutCapMs: 9000 }]] as const) {
    const a = await armedFor("ask", opts as any, undefined);
    const r = await armedFor("route", opts as any, undefined);
    console.log(JSON.stringify({ case: `ask/route with ${label}`, askWaitMs: a, routeWaitMs: r }));
  }
  // real hang measurements (separate clients, run in parallel). env must be set per client at construction, so run option-only cases here.
  delete process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS;
  const real = await Promise.all([
    hang({}, undefined),
    hang({ searchTimeoutCapMs: 6000 }, undefined),
    hang({ searchTimeoutCapMs: 12000 }, undefined),
    hang({ timeoutMs: 30000, searchTimeoutCapMs: 12000 }, undefined),
    hang({ timeoutMs: 2000, searchTimeoutCapMs: 12000 }, undefined),
  ]);
  const labels = ["default", "option 6000 alone", "option 12000 alone", "option 12000 + timeoutMs 30000", "option 12000 + timeoutMs 2000"];
  labels.forEach((l, i) => console.log(JSON.stringify({ realHangElapsedMs: real[i], case: l })));
}
main();
