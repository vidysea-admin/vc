// T-069 evidence script (maker's own run, not a product file and not a test).
// Sends FULL questions through the real port (createStudentKbPort over the anonymous KnowledgeBase client) to the
// KnowledgeBase named in the environment, and prints one JSON line per question: status, hit count, scores and time.
// It never prints the address, the key, an error detail or any hit text.
//
// Run from the worktree root (the .env path is the launcher's own file; values are never printed):
//   VC_KB_SEARCH_TIMEOUT_CAP_MS=15000 pnpm --dir mcp/university-kb exec tsx --env-file=<path to .env> \
//     ../../qa/evidence/kb-content-query/live-port-probe.ts 15000
// The argument is the client timeout in ms (what VC_KB_TIMEOUT_MS sets in the launcher). The /search ceiling comes from
// env VC_KB_SEARCH_TIMEOUT_CAP_MS, read by the client itself; unset = 4000.
import { createAnonymousKbClient } from "../../../mcp/university-kb/src/kb-client.js";
import { contentWordsQuery, createStudentKbPort } from "../../../mcp/university-kb/src/source-kind.js";

const QUESTIONS: [string, string][] = [
  ["q1", "What are the fees for MBBS in India?"],
  ["q2", "Which countries are best for studying computer science?"],
  ["q3", "How do I apply for a scholarship in the UK?"],
  ["q4", "What is the eligibility for engineering admission in Germany?"],
  ["q5", "What are the visa requirements for studying in Canada?"],
  ["q6", "What can I do after a BSc in biology?"],
  ["off-topic", "How do I bake a chocolate cake at home?"],
];

// Extra arguments replace the list above: each one is a full question (labelled x1, x2, ...).
const extra = process.argv.slice(3);
if (extra.length > 0) QUESTIONS.splice(0, QUESTIONS.length, ...extra.map((q, i): [string, string] => [`x${i + 1}`, q]));

const timeoutMs = Number(process.argv[2] ?? "8000");
const baseUrl = process.env.VC_KB_BASE_URL?.trim();
const apiKey = process.env.VC_KB_ANON_API_KEY?.trim();
if (!baseUrl || !apiKey) {
  console.log(JSON.stringify({ error: "VC_KB_BASE_URL or VC_KB_ANON_API_KEY is not set" }));
  process.exit(2);
}

// failThreshold 100: each question is measured on its own; the product default (2) would fail fast after two slow answers.
const client = createAnonymousKbClient({ baseUrl, apiKey, timeoutMs, breaker: { failThreshold: 100 }, onBreakerEvent: () => {} });
const port = createStudentKbPort({ client, routeEnabled: false });

console.log(
  JSON.stringify({
    key: "VC_KB_ANON_API_KEY (value not shown)",
    clientTimeoutMs: timeoutMs,
    searchCeilingEnv: process.env.VC_KB_SEARCH_TIMEOUT_CAP_MS ?? "(unset: 4000)",
    route: "off",
    k: 5,
  }),
);

for (const [label, question] of QUESTIONS) {
  const started = Date.now();
  try {
    const r = await port.searchKb(question);
    const ms = Date.now() - started;
    if (r.status !== "ok") {
      console.log(JSON.stringify({ label, sent: contentWordsQuery(question), status: r.status, reason: r.unavailableReason, ms }));
      continue;
    }
    const scores = r.hits.map((h) => Math.round(h.score * 1000) / 1000);
    console.log(
      JSON.stringify({
        label,
        sent: contentWordsQuery(question),
        status: r.status,
        hits: r.hits.length,
        scores,
        passVcLimit1: scores.filter((s) => s >= 1).length,
        ge075: scores.filter((s) => s >= 0.75).length,
        ge05: scores.filter((s) => s >= 0.5).length,
        sourceKinds: [...new Set(r.hits.map((h) => h.sourceKind))],
        ms,
      }),
    );
  } catch (err) {
    console.log(JSON.stringify({ label, status: "threw", errorName: err instanceof Error ? err.name : "unknown", ms: Date.now() - started }));
  }
}
console.log(JSON.stringify({ done: true }));
