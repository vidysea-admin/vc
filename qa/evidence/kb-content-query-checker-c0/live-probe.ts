// Checker c0 live probe, read-only, <=10 questions through the real port. Prints status, counts, scores, word counts and times only.
import { createAnonymousKbClient } from "../../../mcp/university-kb/src/kb-client.js";
import { createStudentKbPort, contentWordsQuery } from "../../../mcp/university-kb/src/source-kind.js";
const base = process.env.VC_KB_BASE_URL, key = process.env.VC_KB_ANON_API_KEY;
if (!base || !key) { console.log(JSON.stringify({ error: "env names missing" })); process.exit(2); }
const client = createAnonymousKbClient({ baseUrl: base, apiKey: key, timeoutMs: 15000 });
const port = createStudentKbPort({ client, routeEnabled: false });
const QS = ["What about fees?", "What about scholarships?", "What about visas?", "What are the scholarship options in Australia?", "What is the cost of studying in Ireland?"];
for (const q of QS) {
  const t0 = Date.now();
  try {
    const r: any = await port.searchKb(q);
    const ms = Date.now() - t0;
    if (r.status !== "ok") { console.log(JSON.stringify({ q, sent: contentWordsQuery(q), status: r.status, reason: r.unavailableReason, ms })); continue; }
    const scores = r.hits.map((h: any) => h.score);
    const words = r.hits.map((h: any) => (typeof h.text === "string" ? h.text.trim().split(/\s+/).length : null));
    console.log(JSON.stringify({ q, sent: contentWordsQuery(q), status: "ok", hits: r.hits.length, dropped: r.dropped, scores, wordsPerHit: words, at1: scores.filter((s: number) => s >= 1).length, kinds: [...new Set(r.hits.map((h: any) => h.sourceKind))], ms }));
  } catch (e: any) { console.log(JSON.stringify({ q, thrown: e?.name ?? "error" })); }
}
