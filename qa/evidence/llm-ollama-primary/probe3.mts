import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const z: any = createRequire("D:/vc/.worktrees/vmain-merge/packages/providers/package.json")("zod");
const m: any = await import(pathToFileURL(process.env.SRC_INDEX!).href);
const mk = (content: string) => new m.OllamaProvider({ model: "glm-5.3-flash", apiKey: "k", price: { inputUsdPerMTok: 1, outputUsdPerMTok: 4 }, fetchImpl: (async () => new Response(JSON.stringify({ message: { content }, done: true }), { status: 200 })) as typeof fetch });
const B = String.fromCharCode(92); const Q = String.fromCharCode(34);
const cases: [string, string][] = [
  ["backslash-end string + bare key", `{"answer": "path C:${B}${B}dir${B}${B}", note: "a, b: c"}`],
  ["escaped quote + key-like in bare-key doc", `{note: "he said ${B}${Q}hi, x: 1${B}${Q} ok, y: 2", z: 3}`],
  ["string ends with escaped backslash then key-like", `{a: "x${B}${B}", b: "y, c: 1"}`],
  ["escaped quote at string end", `{a: "x${B}${Q}", b: "y, c: 1"}`],
  ["unbalanced inner quote (invalid)", `{"answer": "he said ${Q}hi, x: 1${Q} ok"}`],
];
for (const [n, c] of cases) {
  console.log("  raw:", c);
  try { const r = await mk(c).generate({ skillName: "s", skillPrompt: "p", outputSchema: z.any(), input: {} }); console.log(n.padEnd(48), "OK ", JSON.stringify(r)); }
  catch (e: any) { console.log(n.padEnd(48), "ERR", e.constructor.name); }
}
