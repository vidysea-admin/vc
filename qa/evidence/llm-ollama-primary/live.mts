// Checker live proof. Prints only model id, status, ms, counts. Hard cap 4 HTTP calls.
import { createRequire } from "node:module";
const z: any = createRequire("D:/vc/.worktrees/vmain-merge/packages/providers/package.json")("zod");
const R = "file:///D:/vc/.worktrees/vmain-merge";
const P: any = await import(`${R}/packages/providers/src/index.ts`);
const mode = process.argv[2];
const env = process.env as Record<string, string | undefined>;
let calls = 0; const log: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  calls++; if (calls > 4) throw new Error("call budget exhausted");
  let model = "-"; try { model = JSON.parse(String(init?.body)).model; } catch {}
  const e: any = { n: calls, model }; log.push(e);
  const t0 = Date.now();
  try { const res = await realFetch(input, init); e.status = res.status; e.ms = Date.now() - t0;
    try { const b: any = await res.clone().json(); const c = b?.message?.content; e.fenced = typeof c === "string" && /^\s*```/.test(c); e.len = typeof c === "string" ? c.length : null; } catch {}
    return res; } catch (err: any) { e.ms = Date.now() - t0; e.netErr = err?.name; throw err; }
}) as typeof fetch;
const cfg = P.loadTextChainConfig(env);
if (!cfg) { console.log("NO TEXT CHAIN CONFIG"); process.exit(0); }
console.log("chain:", cfg.chain.map((h: any) => h.model).join(" -> "));
const provider = P.createProvider(cfg);
if (mode === "probe") {
  try { const r = await provider.generate({ skillName: "probe", skillPrompt: "Reply with a JSON object {\"ok\": true} and nothing else.", outputSchema: z.object({ ok: z.boolean() }), input: { ping: 1 } }); console.log("probe result:", JSON.stringify(r)); }
  catch (e: any) { console.log("probe threw:", e?.name, e?.failureClass ?? ""); }
} else {
  const S: any = await import(`${R}/packages/engine/src/scribe/nodes.ts`);
  const events: string[] = [];
  const ex = S.createStudentFactExtractor({ provider, skillsDir: "D:/vc/.worktrees/vmain-merge/skills", log: (e: any) => events.push(String(e.event)) } as any);
  const t0 = Date.now();
  try { const facts = await ex({ turnId: "t1", text: "I enjoy chemistry and I would like to study in Australia next year.", lang: "en" });
    console.log("EXTRACT PASS facts=", facts.length, "keys=", facts.map((f: any) => f.key).join(","), "events=", events.join(",") || "-"); }
  catch (e: any) { console.log("EXTRACT THREW", e?.name, e?.failureClass ?? ""); }
  console.log("totalMs", Date.now() - t0);
}
console.log(JSON.stringify(log));
