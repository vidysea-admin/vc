import { createRequire } from "node:module";
const z: any = createRequire("D:/vc/.worktrees/vmain-merge/packages/providers/package.json")("zod");
import { pathToFileURL } from "node:url";
const SRC = process.env.SRC_INDEX!;
const m: any = await import(pathToFileURL(SRC).href);
const { OllamaProvider, OllamaMalformedResponseError, ModelOutputSchemaError, FailoverProvider, createProvider } = m;
const Obj = z.object({ answer: z.string() });
function prov(content: any, schemaModel = "glm-5.3-flash") {
  const fetchImpl = (async () => new Response(JSON.stringify({ message: { role: "assistant", content }, done: true }), { status: 200 })) as typeof fetch;
  return new OllamaProvider({ model: schemaModel, apiKey: "k", price: { inputUsdPerMTok: 1, outputUsdPerMTok: 4 }, fetchImpl });
}
async function run(name: string, content: any, schema: any = Obj) {
  const t = performance.now();
  try {
    const r = await prov(content).generate({ skillName: "s", skillPrompt: "p", outputSchema: schema, input: {} });
    console.log(`${name.padEnd(34)} OK    ${JSON.stringify(r).slice(0, 110)} (${(performance.now() - t).toFixed(1)}ms)`);
    return r;
  } catch (e: any) {
    console.log(`${name.padEnd(34)} ERR   ${e.constructor?.name ?? e.name} (${(performance.now() - t).toFixed(1)}ms)`);
  }
}
const F = "```";
await run("clean", '{"answer":"hi"}');
await run("fence json tag", `${F}json\n{"answer":"hi"}\n${F}`);
await run("fence no tag", `${F}\n{"answer":"hi"}\n${F}`);
await run("fenced array (array schema)", `${F}json\n["a","b"]\n${F}`, z.array(z.string()));
await run("fenced array (obj schema)", `${F}json\n["a","b"]\n${F}`);
await run("bare keys", '{answer: "hi"}');
const tricky = 'x ```json\n{"a": 1, b: [2,3]}\n``` y: {z, "q": 1}';
const r1: any = await run("value contains fence/colon/braces", JSON.stringify({ answer: tricky }));
console.log("   byte-for-byte:", r1?.answer === tricky);
// escaped quotes followed by key-like text
const t2 = 'say "hello", foo: 1, {bar: 2} and \\"baz\\": 3';
const r2: any = await run("escaped quotes + key-like", JSON.stringify({ answer: t2 }));
console.log("   byte-for-byte:", r2?.answer === t2);
// raw JSON (manually written) with escaped quotes and key-like text after, plus bare key at top
await run("bare key + escaped-quote value", '{answer: "he said \\"x, y: 1\\" ok, z: 2", other: 1}', z.object({ answer: z.string(), other: z.number() }));
// try to corrupt: value containing  ", k:  after an escaped backslash
const raw3 = '{"answer": "path C:\\dir\\\\", note: "a, b: c"}';
console.log("   raw3 =", raw3);
await run("backslash-end string then bare key", raw3, z.object({ answer: z.string(), note: z.string() }));
await run("prose before fence", `Here you go:\n${F}json\n{"answer":"hi"}\n${F}`);
await run("prose after fence", `${F}json\n{"answer":"hi"}\n${F}\nHope that helps!`);
await run("two fenced blocks", `${F}json\n{"answer":"a"}\n${F}\n${F}json\n{"answer":"b"}\n${F}`);
await run("unterminated fence", `${F}json\n{"answer":"hi"}`);
await run("BOM + clean", '\uFEFF{"answer":"hi"}');
await run("BOM + fence", `\uFEFF${F}json\n{"answer":"hi"}\n${F}`);
await run("empty reply", "");
await run("whitespace only", "   \n\t ");
await run("fence empty body", `${F}json\n${F}`);
await run("fence empty body 2", `${F}\n\n${F}`);
// large
const big = JSON.stringify({ answer: "x".repeat(200_000) });
await run("200KB clean", big);
await run("200KB fenced", `${F}json\n${big}\n${F}`);
// pathological for bare-key repair: 200KB of non-JSON with many quotes
const patho = '{' + 'a:"b",'.repeat(35000) + '}';
await run("200KB bare-key repair", patho, z.any());
const patho2 = '"'.repeat(100000) + '{ k: 1';
await run("200KB quote soup (malformed)", patho2, z.any());
const patho3 = ("{ " + "\\".repeat(1) ).repeat(50000);
await run("200KB brace soup (malformed)", patho3, z.any());
// 2: schema judges
console.log("--- schema / class checks");
try { await prov('{"answer":5}').generate({ skillName:"s", skillPrompt:"p", outputSchema: Obj, input:{} }); console.log("wrong shape: NO ERROR"); } catch (e:any) { console.log("wrong shape ->", e.constructor.name, e instanceof ModelOutputSchemaError); }
try { await prov(`${F}json\n{"answer":5}\n${F}`).generate({ skillName:"s", skillPrompt:"p", outputSchema: Obj, input:{} }); console.log("fenced wrong shape: NO ERROR"); } catch (e:any) { console.log("fenced wrong shape ->", e.constructor.name, e instanceof ModelOutputSchemaError); }
try { await prov('not json at all').generate({ skillName:"s", skillPrompt:"p", outputSchema: Obj, input:{} }); } catch (e:any) { console.log("malformed ->", e.constructor.name, e instanceof OllamaMalformedResponseError, "|", e.message.slice(0,140)); }
// chain: first malformed, second fenced ok
let calls = 0;
const mk = (model: string, content: string) => new OllamaProvider({ model, apiKey: "k", price: { inputUsdPerMTok: 1, outputUsdPerMTok: 4 }, fetchImpl: (async () => { calls++; return new Response(JSON.stringify({ message: { content }, done: true }), { status: 200 }); }) as typeof fetch });
const chain = new FailoverProvider({ chain: [mk("deepseek-v4.1-flash", "totally not json"), mk("glm-5.3-flash", `${F}json\n{"answer":"from second"}\n${F}`)], baseDelayMs: 1, maxDelayMs: 2, sleep: async () => {}, random: () => 0, singlePass: true, onExhausted: () => {} } as any);
console.log("chain result:", JSON.stringify(await chain.generate({ skillName:"s", skillPrompt:"p", outputSchema: Obj, input:{} })), "calls:", calls);
// chain: all malformed -> AiUnavailable
calls = 0;
const chain2 = new FailoverProvider({ chain: [mk("deepseek-v4.1-flash", "nope"), mk("glm-5.3-flash", "nope2")], baseDelayMs: 1, maxDelayMs: 2, sleep: async () => {}, random: () => 0, singlePass: true, onExhausted: () => {} } as any);
try { await chain2.generate({ skillName:"s", skillPrompt:"p", outputSchema: Obj, input:{} }); } catch (e:any) { console.log("chain all-malformed ->", e.constructor.name, "calls:", calls); }
