// Checker c0: own assertion instrument for the falsification copies. usage: tsx falsify-checks.ts <b1|b2|b3>; env C0_SRC = dir holding the copy's src/
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const SRC = process.env.C0_SRC!;
const kb: any = await import(pathToFileURL(SRC + "/kb-client.ts").href);
const sk: any = await import(pathToFileURL(SRC + "/source-kind.ts").href);
const FIX = SRC + "/../kb-fixture/";
const searchBody = readFileSync(FIX + "search.json", "utf8"), sourcesBody = readFileSync(FIX + "sources.json", "utf8");
const fails: string[] = [];
const eq = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${what}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

async function sentQ(text: string): Promise<string | null> {
  kb.resetKbBreakers();
  let q: string | null = null;
  const fetchImpl = (async (url: string) => { const u = new URL(url); if (u.pathname === "/search") q = u.searchParams.get("q"); return new Response(u.pathname === "/sources" ? sourcesBody : searchBody, { status: 200 }); }) as unknown as typeof fetch;
  const port = sk.createStudentKbPort({ client: kb.createAnonymousKbClient({ baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl }), routeEnabled: false });
  await port.searchKb(text);
  return q;
}
const realST = globalThis.setTimeout; let armed: number[] = [];
(globalThis as any).setTimeout = (fn: any, ms?: number, ...r: any[]) => { armed.push(Number(ms)); return realST(fn, ms, ...r); };
const okFetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
async function wait(kind: "search" | "ask" | "route", opts: any, env?: string) {
  kb.resetKbBreakers(); if (env === undefined) delete process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS; else process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS = env;
  const base = { baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl: okFetch, ...opts };
  const c: any = kind === "search" ? kb.createAnonymousKbClient(base) : kb.createKnowledgeBaseClient(base);
  armed = []; if (kind === "search") await c.search("x", 5); else if (kind === "ask") await c.ask("x"); else await c.route("x", 5);
  return armed.filter((n) => n >= 100);
}
const which = process.argv[2];
if (which === "b1") {
  eq("straight apostrophe", await sentQ("What's the UK's fee?"), "uk fee");
  eq("curly apostrophe", await sentQ("What’s the UK’s fee?"), "uk fee");
  eq("all filler unchanged", await sentQ("What is it?"), "What is it?");
} else if (which === "b2") {
  eq("option 9000", await wait("search", { timeoutMs: 30000, searchTimeoutCapMs: 9000 }), [9000]);
  eq("env 9000", await wait("search", { timeoutMs: 30000 }, "9000"), [9000]);
  eq("option 0 ignored", await wait("search", { timeoutMs: 30000, searchTimeoutCapMs: 0 }), [4000]);
} else if (which === "b3") {
  eq("default search", await wait("search", { timeoutMs: 30000 }), [4000]);
  eq("ask", await wait("ask", { timeoutMs: 30000 }), [4000]);
  eq("route", await wait("route", { timeoutMs: 30000 }), [3500]);
  eq("anon keys", Object.keys(kb.createAnonymousKbClient({ baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl: okFetch })).sort(), ["search", "sources"]);
}
console.log(fails.length ? "RED " + which + ": " + fails.join(" | ") : "GREEN " + which);
process.exit(fails.length ? 1 : 0);
