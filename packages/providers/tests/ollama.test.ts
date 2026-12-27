/**
 * P1 U13b prep (D-100): OllamaProvider + VC_REAL_MODEL selection. MOCKED fetch only: no network
 * call, no paid call (B13). Asserts on what the adapter put on the wire and what it did with the
 * response, not just that the object constructs (B14).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { z } from "zod";
import {
  AiUnavailableError,
  GeminiProvider,
  isRetryableProviderError,
  withGeminiBackup,
  LiteLlmHttpError,
  loadTextChainConfig,
  TEXT_CHAIN_DEFAULT_DEADLINE_MS,
  TEXT_CHAIN_DEFAULT_SPEC,
  TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS,
  ModelOutputSchemaError,
  OllamaAbortedError,
  OllamaHttpError,
  OllamaMalformedResponseError,
  OllamaNetworkError,
  OllamaProvider,
  OllamaRefusedError,
  OllamaTimeoutError,
  OLLAMA_DEFAULT_BASE_URL,
  OLLAMA_PRICE_TABLE_USD_PER_MTOK,
  createProvider,
  loadProviderConfig,
  parseRealModel,
  prepareOllamaProvider,
  type OllamaActualUsage,
  type OllamaRequestEstimate,
  OLLAMA_PRICE_ENV,
} from "../src/index.js";

const OutSchema = z.object({ answer: z.string().min(1) });
const SECRET = "ollama-secret-key-xyz";
const PRICE = { inputUsdPerMTok: 1, outputUsdPerMTok: 4 };

interface Captured {
  url: string;
  init: RequestInit;
}

function mockFetch(respond: (cap: Captured) => Response | Promise<Response>): { fetchImpl: typeof fetch; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const cap = { url: String(url), init: init ?? {} };
    calls.push(cap);
    return respond(cap);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const okChat = (content: unknown) =>
  new Response(JSON.stringify({ message: { role: "assistant", content: typeof content === "string" ? content : JSON.stringify(content) }, done: true }), { status: 200 });

function provider(fetchImpl: typeof fetch, extra: Partial<ConstructorParameters<typeof OllamaProvider>[0]> = {}): OllamaProvider {
  return new OllamaProvider({ model: "glm-5.3-flash", apiKey: SECRET, price: PRICE, fetchImpl, ...extra });
}
const req = (extra: Record<string, unknown> = {}) => ({
  skillName: "s",
  skillPrompt: "SYSTEM PROMPT",
  outputSchema: OutSchema,
  input: { q: "hello" },
  ...extra,
});

test("request shape: POST {base}/api/chat, Bearer key, model, system+user messages, stream off, JSON format", async () => {
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "hi" }));
  const out = await provider(fetchImpl).generate(req());
  assert.deepEqual(out, { answer: "hi" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, `${OLLAMA_DEFAULT_BASE_URL}/api/chat`);
  assert.equal(calls[0]!.init.method, "POST");
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers["authorization"], `Bearer ${SECRET}`);
  const body = JSON.parse(String(calls[0]!.init.body));
  assert.equal(body.model, "glm-5.3-flash");
  assert.equal(body.stream, false);
  assert.equal(body.format, "json");
  assert.equal(typeof body.options.num_predict, "number");
  assert.deepEqual(body.messages, [
    { role: "system", content: "SYSTEM PROMPT" },
    { role: "user", content: JSON.stringify({ q: "hello" }) },
  ]);
});

// 27 Dec: DeepSeek spent the whole output limit on hidden thinking in 3 of 4 written replies and came back empty after about nine seconds.
test("27 Dec: hidden thinking is switched off only when the caller asks and only for a model proven to take the switch", async () => {
  const sent = async (model: string, extra: Record<string, unknown>) => {
    const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "hi" }));
    await provider(fetchImpl, { model }).generate(req(extra));
    return JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
  };
  for (const model of ["deepseek-v4.1-flash:1214", "deepseek-v4.1-flash:1017", "deepseek-v4.1-flash", "glm-5.3-flash"]) {
    assert.equal((await sent(model, { thinking: "off" })).think, false, model);
    assert.equal("think" in (await sent(model, {})), false, `${model}: a step that did not ask keeps the model's own default`);
  }
  for (const model of ["deepseek-v4.1", "deepseek-v4.1-flash-lite:1", "glm-5.3", "glm-5.3-flashx", "gpt-oss:120b", "x-glm-5.3-flash"]) assert.equal("think" in (await sent(model, { thinking: "off" })), false, model);
});
test("27 Dec: the switch reaches the model through the failover chain", async () => {
  const { fetchImpl, calls } = mockFetch((c) => (String(c.init.body).includes("glm-5.3-flash") ? okChat({ answer: "hi" }) : new Response("busy", { status: 503 })));
  const chain = createProvider({ provider: "ollama", model: "deepseek-v4.1-flash:1214", apiKey: SECRET, chain: [{ model: "deepseek-v4.1-flash:1214", ...PRICE }, { model: "glm-5.3-flash", ...PRICE }] }, { fetchImpl });
  assert.deepEqual(await chain.generate(req({ thinking: "off" })), { answer: "hi" });
  assert.deepEqual(calls.map((c) => (JSON.parse(String(c.init.body)) as { think?: unknown }).think), [false, false]);
});

test("custom base URL is used and a trailing slash is tolerated", async () => {
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "x" }));
  await provider(fetchImpl, { baseUrl: "https://proxy.example/" }).generate(req());
  assert.equal(calls[0]!.url, "https://proxy.example/api/chat");
});

test("response parsing: schema-invalid output -> ModelOutputSchemaError; non-JSON content / empty / bad body -> malformed", async () => {
  await assert.rejects(provider(mockFetch(() => okChat({ answer: "" })).fetchImpl).generate(req()), ModelOutputSchemaError);
  await assert.rejects(provider(mockFetch(() => okChat("not json at all")).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => new Response(JSON.stringify({ message: {} }), { status: 200 })).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => new Response("<html>", { status: 200 })).fetchImpl).generate(req()), OllamaMalformedResponseError);
});

test("error path: non-2xx -> OllamaHttpError carrying the status; network failure -> OllamaNetworkError; neither leaks the key", async () => {
  const http = await provider(mockFetch(() => new Response("nope", { status: 429 })).fetchImpl)
    .generate(req())
    .then(
      () => assert.fail("must reject"),
      (e: unknown) => e,
    );
  assert.ok(http instanceof OllamaHttpError);
  assert.equal((http as OllamaHttpError).status, 429);
  assert.ok(!String((http as Error).message).includes(SECRET));

  const net = await provider(
    mockFetch(() => {
      throw new TypeError("fetch failed");
    }).fetchImpl,
  )
    .generate(req())
    .then(
      () => assert.fail("must reject"),
      (e: unknown) => e,
    );
  assert.ok(net instanceof OllamaNetworkError);
  assert.ok(!String((net as Error).message).includes(SECRET));
});

test("timeout path: a hung request is aborted and reported as OllamaTimeoutError", async () => {
  const { fetchImpl } = mockFetch(
    (cap) =>
      new Promise<Response>((_, reject) => {
        (cap.init.signal as AbortSignal).addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      }),
  );
  await assert.rejects(provider(fetchImpl, { timeoutMs: 20 }).generate(req()), OllamaTimeoutError);
});

test("caller signal: already-aborted sends nothing; mid-flight abort is OllamaAbortedError, not a timeout", async () => {
  const pre = new AbortController();
  pre.abort();
  const a = mockFetch(() => okChat({ answer: "x" }));
  await assert.rejects(provider(a.fetchImpl).generate(req({ signal: pre.signal })), OllamaAbortedError);
  assert.equal(a.calls.length, 0);

  const mid = new AbortController();
  const b = mockFetch(
    (cap) =>
      new Promise<Response>((_, reject) => {
        (cap.init.signal as AbortSignal).addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
        setTimeout(() => mid.abort(), 5);
      }),
  );
  await assert.rejects(provider(b.fetchImpl, { timeoutMs: 5_000 }).generate(req({ signal: mid.signal })), OllamaAbortedError);
});

test("the key never appears in toString / JSON / inspect output", () => {
  const p = provider(mockFetch(() => okChat({ answer: "x" })).fetchImpl);
  for (const text of [p.toString(), JSON.stringify(p), inspect(p, { depth: 5 })]) assert.ok(!text.includes(SECRET), text);
});

test("constructor refuses a missing key and a non-positive or non-finite price (never assumes zero)", () => {
  const f = mockFetch(() => okChat({})).fetchImpl;
  assert.throws(() => new OllamaProvider({ model: "m", apiKey: "", price: PRICE, fetchImpl: f }), OllamaRefusedError);
  for (const bad of [{ inputUsdPerMTok: 0, outputUsdPerMTok: 1 }, { inputUsdPerMTok: 1, outputUsdPerMTok: 0 }, { inputUsdPerMTok: NaN, outputUsdPerMTok: 1 }, { inputUsdPerMTok: -1, outputUsdPerMTok: 1 }]) {
    assert.throws(() => new OllamaProvider({ model: "m", apiKey: "k", price: bad, fetchImpl: f }), OllamaRefusedError);
  }
});

test("budget: beforeRequest gets an upper-bound estimate BEFORE fetch; a throw there means NO request is sent", async () => {
  const seen: OllamaRequestEstimate[] = [];
  const ok = mockFetch(() => okChat({ answer: "x" }));
  await provider(ok.fetchImpl, {
    maxOutputTokens: 1000,
    beforeRequest: (e) => {
      assert.equal(ok.calls.length, 0, "charged before the request is sent");
      seen.push(e);
    },
  }).generate(req());
  const promptChars = "SYSTEM PROMPT".length + JSON.stringify({ q: "hello" }).length;
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.estimatedInputTokens, promptChars);
  assert.equal(seen[0]!.maxOutputTokens, 1000);
  assert.ok(Math.abs(seen[0]!.estimatedCostUsd - (promptChars * 1 + 1000 * 4) / 1e6) < 1e-12);

  class Stop extends Error {}
  const blocked = mockFetch(() => okChat({ answer: "x" }));
  await assert.rejects(
    provider(blocked.fetchImpl, {
      beforeRequest: () => {
        throw new Stop("budget");
      },
    }).generate(req()),
    Stop,
  );
  assert.equal(blocked.calls.length, 0);
});

test("authorization preflight refusal sends nothing and charges nothing", async () => {
  let charged = 0;
  const f = mockFetch(() => okChat({ answer: "x" }));
  await assert.rejects(
    provider(f.fetchImpl, { beforeRequest: () => void charged++ }).generate(
      req({
        preflight: async () => {
          throw new Error("denied");
        },
      }),
    ),
    /authorization/i,
  );
  assert.equal(f.calls.length, 0);
  assert.equal(charged, 0);
});

test("selection: unset / empty / gemini keep the default (no ollama provider); ollama:<id> selects it; junk is refused", () => {
  assert.deepEqual(parseRealModel({}), { backend: "gemini" });
  assert.deepEqual(parseRealModel({ VC_REAL_MODEL: "" }), { backend: "gemini" });
  assert.deepEqual(parseRealModel({ VC_REAL_MODEL: "gemini" }), { backend: "gemini" });
  assert.deepEqual(parseRealModel({ VC_REAL_MODEL: "ollama:glm-5.3-flash" }), { backend: "ollama", model: "glm-5.3-flash" });
  for (const bad of ["ollama:", "openai:gpt", "glm-5.3-flash"]) assert.throws(() => parseRealModel({ VC_REAL_MODEL: bad }), OllamaRefusedError);

  assert.equal(prepareOllamaProvider({}), undefined);
  assert.equal(prepareOllamaProvider({ VC_REAL_MODEL: "gemini", OLLAMA_API_KEY: SECRET }), undefined);
  // The default path is the existing factory, untouched.
  const gem = createProvider(loadProviderConfig({ VC_LLM_PROVIDER: "gemini", VC_LLM_MODEL: "gemini-x", GEMINI_API_KEY: "g" }));
  assert.ok(gem instanceof GeminiProvider);
});

test("prepareOllamaProvider: missing OLLAMA_API_KEY and unknown-price models are refused before any provider exists; key never in the message", () => {
  assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash" }), /OLLAMA_API_KEY/);
  assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:mystery-model", OLLAMA_API_KEY: SECRET }), (e: unknown) => {
    assert.ok(e instanceof OllamaRefusedError);
    assert.match((e as Error).message, /no price/);
    assert.ok(!(e as Error).message.includes(SECRET));
    return true;
  });
  // __proto__-style ids are not "known" through the prototype chain.
  assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:constructor", OLLAMA_API_KEY: SECRET }), /no price/);
});

test("prepareOllamaProvider: price override env works, bad overrides are refused; table entries resolve; base URL env is honoured", async () => {
  for (const bad of ["", "1", "1,2,3", "0,1", "a,b", "-1,2", "1,Infinity"]) {
    assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:mystery-model", OLLAMA_API_KEY: SECRET, OLLAMA_PRICE_USD_PER_MTOK: bad }), OllamaRefusedError, bad);
  }
  for (const id of Object.keys(OLLAMA_PRICE_TABLE_USD_PER_MTOK)) {
    assert.ok(prepareOllamaProvider({ VC_REAL_MODEL: `ollama:${id}`, OLLAMA_API_KEY: SECRET }));
  }
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "x" }));
  const make = prepareOllamaProvider(
    { VC_REAL_MODEL: "ollama:mystery-model", OLLAMA_API_KEY: SECRET, OLLAMA_PRICE_USD_PER_MTOK: "2, 8", OLLAMA_BASE_URL: "https://alt.example" },
    { fetchImpl },
  )!;
  const seen: OllamaRequestEstimate[] = [];
  const p = make((e) => void seen.push(e));
  assert.equal(p.kind, "ollama");
  assert.equal(p.model, "mystery-model");
  await p.generate(req());
  assert.equal(calls[0]!.url, "https://alt.example/api/chat");
  assert.ok(seen[0]!.estimatedCostUsd > 2048 * 8 / 1e6 - 1e-12, "uses the overridden 8 USD/MTok output price");
});

// ---------------------------------------------------------------------------
// p1-deepseek-id: the price table is keyed by Ollama's REAL ids (GET /api/tags, 2026-10-19).
// ---------------------------------------------------------------------------

test("p1-deepseek-id: ollama:deepseek-v4.1-flash resolves a price with no override; the old wrong id 'deepseek-4.1-flash' no longer does", async () => {
  assert.ok(Object.hasOwn(OLLAMA_PRICE_TABLE_USD_PER_MTOK, "deepseek-v4.1-flash"));
  assert.ok(!Object.hasOwn(OLLAMA_PRICE_TABLE_USD_PER_MTOK, "deepseek-4.1-flash"));
  assert.ok(Object.hasOwn(OLLAMA_PRICE_TABLE_USD_PER_MTOK, "glm-5.3-flash"));
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "x" }));
  const seen: OllamaRequestEstimate[] = [];
  const make = prepareOllamaProvider({ VC_REAL_MODEL: "ollama:deepseek-v4.1-flash", OLLAMA_API_KEY: SECRET }, { fetchImpl })!;
  assert.ok(make);
  const p = make((e) => void seen.push(e));
  await p.generate(req());
  assert.equal(JSON.parse(String(calls[0]!.init.body)).model, "deepseek-v4.1-flash");
  // Priced from the table (USD 1 in / 4 out per MTok), not zero and not an override.
  const want = (seen[0]!.estimatedInputTokens * 1 + seen[0]!.maxOutputTokens * 4) / 1e6;
  assert.ok(seen[0]!.estimatedCostUsd > 0);
  assert.ok(Math.abs(seen[0]!.estimatedCostUsd - want) < 1e-12, "uses the table price");
  assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:deepseek-4.1-flash", OLLAMA_API_KEY: SECRET }), (e: unknown) => {
    assert.ok(e instanceof OllamaRefusedError);
    assert.match((e as Error).message, /no price/);
    return true;
  });
});

test("p1-deepseek-id: a pinned ':<tag>' id (deepseek-v4.1-flash:1017) is priced from its base id; the full id is still what is sent; unknown bases stay refused", async () => {
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "x" }));
  const make = prepareOllamaProvider({ VC_REAL_MODEL: "ollama:deepseek-v4.1-flash:1017", OLLAMA_API_KEY: SECRET }, { fetchImpl })!;
  assert.ok(make);
  const p = make(() => {});
  assert.equal(p.model, "deepseek-v4.1-flash:1017");
  await p.generate(req());
  assert.equal(JSON.parse(String(calls[0]!.init.body)).model, "deepseek-v4.1-flash:1017");
  assert.ok(prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash:latest", OLLAMA_API_KEY: SECRET }));
  for (const bad of ["mystery-model:1017", "deepseek-4.1-flash:1017", "constructor:x", "deepseek-v4.1-flash:", ":1017", "deepseek-v4.1-flashx:1"]) {
    assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: `ollama:${bad}`, OLLAMA_API_KEY: SECRET }), /no price/, bad);
  }
});

// ---------------------------------------------------------------------------
// U13b before-first-paid-run fixes (ISS-270..274).
// ---------------------------------------------------------------------------

test("ISS-273: the abort timer stays armed until res.json() resolves; a stalled body is OllamaTimeoutError, not a hang", async () => {
  const { fetchImpl } = mockFetch((cap) => {
    const signal = cap.init.signal as AbortSignal;
    return {
      ok: true,
      status: 200,
      json: () =>
        new Promise<unknown>((_, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
        }),
    } as unknown as Response;
  });
  const outcome = await Promise.race([
    provider(fetchImpl, { timeoutMs: 30 }).generate(req()).then(() => "resolved", (e: unknown) => e),
    new Promise((r) => setTimeout(() => r("HUNG"), 1500)),
  ]);
  assert.ok(outcome instanceof OllamaTimeoutError, `expected OllamaTimeoutError, got ${String(outcome)}`);
});

test("ISS-273: a caller abort while the body is streaming is OllamaAbortedError", async () => {
  const mid = new AbortController();
  const { fetchImpl } = mockFetch((cap) => {
    const signal = cap.init.signal as AbortSignal;
    setTimeout(() => mid.abort(), 5);
    return {
      ok: true,
      status: 200,
      json: () =>
        new Promise<unknown>((_, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
        }),
    } as unknown as Response;
  });
  await assert.rejects(provider(fetchImpl, { timeoutMs: 5_000 }).generate(req({ signal: mid.signal })), OllamaAbortedError);
});

test("ISS-274: OLLAMA_MAX_OUTPUT_TOKENS sets num_predict and the cost bound; default 2048; non-positive-integer values are refused", async () => {
  const { fetchImpl, calls } = mockFetch(() => okChat({ answer: "x" }));
  const seen: OllamaRequestEstimate[] = [];
  const env = { VC_REAL_MODEL: "ollama:glm-5.3-flash", OLLAMA_API_KEY: SECRET, OLLAMA_MAX_OUTPUT_TOKENS: "512" };
  await prepareOllamaProvider(env, { fetchImpl })!((e) => void seen.push(e)).generate(req());
  assert.equal(JSON.parse(String(calls[0]!.init.body)).options.num_predict, 512);
  assert.equal(seen[0]!.maxOutputTokens, 512);

  const dflt = mockFetch(() => okChat({ answer: "x" }));
  await prepareOllamaProvider({ ...env, OLLAMA_MAX_OUTPUT_TOKENS: undefined }, { fetchImpl: dflt.fetchImpl })!(() => {}).generate(req());
  assert.equal(JSON.parse(String(dflt.calls[0]!.init.body)).options.num_predict, 2048);

  for (const bad of ["0", "-5", "1.5", "abc", "1e3", "999999999999999999999"]) {
    assert.throws(() => prepareOllamaProvider({ ...env, OLLAMA_MAX_OUTPUT_TOKENS: bad }), OllamaRefusedError, bad);
  }
});

test("ISS-271: a price below 0.01 USD/MTok is refused (table-independent): constructor and override env", () => {
  const f = mockFetch(() => okChat({})).fetchImpl;
  assert.throws(() => new OllamaProvider({ model: "m", apiKey: "k", price: { inputUsdPerMTok: 0.001, outputUsdPerMTok: 1 }, fetchImpl: f }), OllamaRefusedError);
  assert.throws(() => new OllamaProvider({ model: "m", apiKey: "k", price: { inputUsdPerMTok: 1, outputUsdPerMTok: 0.009 }, fetchImpl: f }), OllamaRefusedError);
  assert.doesNotThrow(() => new OllamaProvider({ model: "m", apiKey: "k", price: { inputUsdPerMTok: 0.01, outputUsdPerMTok: 0.01 }, fetchImpl: f }));
  assert.throws(
    () => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:mystery-model", OLLAMA_API_KEY: SECRET, OLLAMA_PRICE_USD_PER_MTOK: "0.001,4" }),
    /0\.01/,
  );
});

test("ISS-272: the key is trimmed before use and a whitespace-only key is refused (constructor and env)", async () => {
  const f = mockFetch(() => okChat({ answer: "x" }));
  assert.throws(() => new OllamaProvider({ model: "m", apiKey: "   \n", price: PRICE, fetchImpl: f.fetchImpl }), OllamaRefusedError);
  await provider(f.fetchImpl, { apiKey: `  ${SECRET}\n` }).generate(req());
  assert.equal((f.calls[0]!.init.headers as Record<string, string>)["authorization"], `Bearer ${SECRET}`);
  assert.throws(() => prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash", OLLAMA_API_KEY: " \t " }), /OLLAMA_API_KEY/);
  const g = mockFetch(() => okChat({ answer: "x" }));
  await prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash", OLLAMA_API_KEY: `${SECRET}\r\n` }, { fetchImpl: g.fetchImpl })!(() => {}).generate(req());
  assert.equal((g.calls[0]!.init.headers as Record<string, string>)["authorization"], `Bearer ${SECRET}`);
});

test("ISS-270: the input estimate is the UTF-8 byte length (Devanagari is 3 bytes per character), not the UTF-16 length", async () => {
  const seen: OllamaRequestEstimate[] = [];
  const prompt = "नमस्ते विद्यार्थी";
  const input = { q: "मुझे जर्मनी में पढ़ाई करनी है" };
  await provider(mockFetch(() => okChat({ answer: "x" })).fetchImpl, { beforeRequest: (e) => void seen.push(e) }).generate(req({ skillPrompt: prompt, input }));
  const bytes = Buffer.byteLength(prompt, "utf8") + Buffer.byteLength(JSON.stringify(input), "utf8");
  assert.equal(seen[0]!.estimatedInputTokens, bytes);
  assert.ok(bytes > prompt.length + JSON.stringify(input).length * 2, "sanity: bytes far exceed code units for Devanagari");
});

// ---------------------------------------------------------------------------
// p1-ollama-actual-tokens (D-103): read prompt_eval_count / eval_count from each successful response.
// MOCKED fetch only. The pre-request reservation (beforeRequest) is untouched.
// ---------------------------------------------------------------------------
const chatWithCounts = (counts: Record<string, unknown>) =>
  new Response(JSON.stringify({ message: { role: "assistant", content: JSON.stringify({ answer: "hi" }) }, done: true, ...counts }), { status: 200 });

test("p1-ollama-actual-tokens: present counts reach afterResponse as reported actuals priced at the model price; the reservation hook still runs first", async () => {
  const order: string[] = [];
  const seen: OllamaActualUsage[] = [];
  const { fetchImpl } = mockFetch(() => {
    order.push("fetch");
    return chatWithCounts({ prompt_eval_count: 1200, eval_count: 300 });
  });
  const p = provider(fetchImpl, {
    beforeRequest: () => order.push("before"),
    afterResponse: (u) => {
      order.push("after");
      seen.push(u);
    },
  });
  assert.deepEqual(await p.generate(req()), { answer: "hi" });
  assert.deepEqual(order, ["before", "fetch", "after"]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.actual, "reported");
  assert.equal(seen[0]!.inputTokens, 1200);
  assert.equal(seen[0]!.outputTokens, 300);
  assert.equal(seen[0]!.usd, (1200 * PRICE.inputUsdPerMTok + 300 * PRICE.outputUsdPerMTok) / 1e6);
  assert.ok(seen[0]!.estimate.estimatedCostUsd > 0, "the reservation figure travels with the actual");
});

test("p1-ollama-actual-tokens: missing, negative, fractional, string, NaN/null, or half-present counts are 'unreported' (never zero)", async () => {
  const bad: Record<string, unknown>[] = [
    {},
    { prompt_eval_count: 10 },
    { eval_count: 10 },
    { prompt_eval_count: -1, eval_count: 5 },
    { prompt_eval_count: 5, eval_count: -1 },
    { prompt_eval_count: "12", eval_count: 5 },
    { prompt_eval_count: 12, eval_count: "5" },
    { prompt_eval_count: 1.5, eval_count: 5 },
    { prompt_eval_count: null, eval_count: 5 },
    { prompt_eval_count: Number.MAX_SAFE_INTEGER + 2, eval_count: 5 },
    { prompt_eval_count: [3], eval_count: 5 },
  ];
  for (const counts of bad) {
    const seen: OllamaActualUsage[] = [];
    const { fetchImpl } = mockFetch(() => chatWithCounts(counts));
    await provider(fetchImpl, { afterResponse: (u) => seen.push(u) }).generate(req());
    assert.equal(seen.length, 1, JSON.stringify(counts));
    assert.equal(seen[0]!.actual, "unreported", JSON.stringify(counts));
    assert.equal(seen[0]!.inputTokens, undefined, JSON.stringify(counts));
    assert.equal(seen[0]!.outputTokens, undefined, JSON.stringify(counts));
    assert.equal(seen[0]!.usd, undefined, JSON.stringify(counts));
    assert.ok(seen[0]!.estimate.estimatedCostUsd > 0, "the reservation figure is still present");
  }
});

test("p1-ollama-actual-tokens: zero counts are valid integers (reported as 0), and afterResponse is NOT called for a failed (non-2xx) response", async () => {
  const seen: OllamaActualUsage[] = [];
  const zero = mockFetch(() => chatWithCounts({ prompt_eval_count: 0, eval_count: 0 }));
  await provider(zero.fetchImpl, { afterResponse: (u) => seen.push(u) }).generate(req());
  assert.equal(seen[0]!.actual, "reported");
  assert.equal(seen[0]!.usd, 0);
  const failing = mockFetch(() => new Response("nope", { status: 500 }));
  await assert.rejects(provider(failing.fetchImpl, { afterResponse: (u) => seen.push(u) }).generate(req()), OllamaHttpError);
  assert.equal(seen.length, 1, "no actual for a request that returned an error status");
});

test("p1-ollama-actual-tokens: the reservation still happens BEFORE the request: a throwing beforeRequest means no fetch and no afterResponse", async () => {
  const seen: OllamaActualUsage[] = [];
  const { fetchImpl, calls } = mockFetch(() => chatWithCounts({ prompt_eval_count: 1, eval_count: 1 }));
  const p = provider(fetchImpl, {
    beforeRequest: () => {
      throw new Error("budget stop");
    },
    afterResponse: (u) => seen.push(u),
  });
  await assert.rejects(p.generate(req()), /budget stop/);
  assert.equal(calls.length, 0);
  assert.equal(seen.length, 0);
});

test("p1-ollama-actual-tokens: prepareOllamaProvider's factory passes afterResponse through to the provider", async () => {
  const seen: OllamaActualUsage[] = [];
  const { fetchImpl } = mockFetch(() => chatWithCounts({ prompt_eval_count: 7, eval_count: 3 }));
  const make = prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash", OLLAMA_API_KEY: SECRET }, { fetchImpl });
  await make!(() => undefined, (u) => seen.push(u)).generate(req());
  assert.equal(seen[0]!.inputTokens, 7);
  assert.equal(seen[0]!.outputTokens, 3);
});

test("p1-ollama-actual-tokens: the price override env prices the actual tokens", async () => {
  const seen: OllamaActualUsage[] = [];
  const { fetchImpl } = mockFetch(() => chatWithCounts({ prompt_eval_count: 1_000_000, eval_count: 1_000_000 }));
  const make = prepareOllamaProvider({ VC_REAL_MODEL: "ollama:glm-5.3-flash", OLLAMA_API_KEY: SECRET, [OLLAMA_PRICE_ENV]: "0.5,2" }, { fetchImpl });
  await make!(() => undefined, (u) => seen.push(u)).generate(req());
  assert.equal(seen[0]!.usd, 2.5);
});

test("p1-ollama-actual-tokens: a throwing afterResponse never discards the paid response; it is returned, the failure is counted, and a later call still records", async () => {
  let n = 0;
  const seen: OllamaActualUsage[] = [];
  const { fetchImpl, calls } = mockFetch(() => chatWithCounts({ prompt_eval_count: 5, eval_count: 2 }));
  const p = provider(fetchImpl, {
    afterResponse: (u) => {
      n += 1;
      if (n === 1) throw new Error("EIO ledger write failed");
      seen.push(u);
    },
  });
  assert.equal(p.actualHookFailures, 0);
  assert.deepEqual(await p.generate(req()), { answer: "hi" }, "the response that was already paid for is returned");
  assert.equal(p.actualHookFailures, 1);
  assert.equal(calls.length, 1, "no re-send, so no second charge");
  assert.deepEqual(await p.generate(req()), { answer: "hi" });
  assert.equal(seen.length, 1);
  assert.equal(p.actualHookFailures, 1);
});

// ---------------------------------------------------------------------------
// p1-lk1 (D-105): the Ollama text chain as a production seam. MOCKED fetch only: no network, no paid call.
// VC_TEXT_CHAIN -> loadTextChainConfig -> createProvider -> FailoverProvider over OllamaProviders.
// ---------------------------------------------------------------------------
const GLM = "glm-5.3-flash";
const DSK = "deepseek-v4.1-flash";
const CHAIN_ENV = { VC_TEXT_CHAIN: `ollama:${GLM},ollama:${DSK}`, OLLAMA_API_KEY: SECRET };

type ModelResponder = (cap: Captured) => Response | Promise<Response>;
/** Routes each request to a per-model responder by the model id on the wire; records the model order. */
function chainRig(responders: Record<string, ModelResponder>, env: Record<string, string> = {}, deps: Record<string, unknown> = {}) {
  const order: string[] = [];
  const exhausted: unknown[] = [];
  const { fetchImpl } = mockFetch((cap) => {
    const model = JSON.parse(String(cap.init.body)).model as string;
    order.push(model);
    return responders[model]!(cap);
  });
  const config = loadTextChainConfig({ ...CHAIN_ENV, ...env });
  assert.ok(config, "chain config present");
  const chain = createProvider(config, { fetchImpl, onExhausted: (i: unknown) => exhausted.push(i), ...deps } as never);
  return { provider: chain, order, exhausted };
}
const hang: ModelResponder = (cap) =>
  new Promise<Response>((_, reject) => {
    (cap.init.signal as AbortSignal).addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  });
const answer = (a: string): ModelResponder => () => okChat({ answer: a });

for (const [name, bad, env] of [
  ["GLM timeout", hang, { VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "30" }],
  ["GLM HTTP 500", () => new Response("boom", { status: 500 }), {}],
  ["GLM HTTP 503", () => new Response("boom", { status: 503 }), {}],
  ["GLM HTTP 429", () => new Response("slow down", { status: 429 }), {}],
  ["GLM malformed JSON", () => okChat("not json at all"), {}],
  ["GLM wrong-shape output", () => okChat({ nope: 1 }), {}],
  [
    "GLM network error",
    () => {
      throw new TypeError("fetch failed");
    },
    {},
  ],
] as Array<[string, ModelResponder, Record<string, string>]>) {
  test(`p1-lk1 C1: ${name} fails over to hop 2 (deepseek) and its answer is returned`, async () => {
    const { provider: chain, order, exhausted } = chainRig({ [GLM]: bad, [DSK]: answer("from-deepseek") }, env);
    assert.deepEqual(await chain.generate(req()), { answer: "from-deepseek" });
    assert.deepEqual(order, [GLM, DSK]);
    assert.equal(exhausted.length, 0);
  });
}

for (const status of [400, 401, 403, 404]) {
  test(`p1-lk1 C2: HTTP ${status} on hop 1 does NOT fail over (config/auth error surfaces, hop 2 never called)`, async () => {
    const { provider: chain, order } = chainRig({ [GLM]: () => new Response("no", { status }), [DSK]: answer("never") });
    const err = await chain.generate(req()).then(
      () => assert.fail("must reject"),
      (e: unknown) => e,
    );
    assert.ok(err instanceof OllamaHttpError);
    assert.equal((err as OllamaHttpError).status, status);
    assert.deepEqual(order, [GLM]);
  });
}

test("p1-lk1 C3: single pass - both hops failing retryably makes exactly one attempt per hop (no wrap-around) then AiUnavailableError + one alert", async () => {
  const { provider: chain, order, exhausted } = chainRig({
    [GLM]: () => new Response("boom", { status: 500 }),
    [DSK]: () => new Response("boom", { status: 502 }),
  });
  await assert.rejects(chain.generate(req()), AiUnavailableError);
  assert.deepEqual(order, [GLM, DSK], "a second lap over the chain would show GLM again");
  assert.equal(exhausted.length, 1);
  assert.equal((exhausted[0] as { attempts: number }).attempts, 2);
});

test("p1-lk1 C4: the product deadline is honoured (configurable) and the in-flight request is aborted", async () => {
  let aborted = false;
  const { provider: chain, order, exhausted } = chainRig(
    {
      [GLM]: (cap) => {
        (cap.init.signal as AbortSignal).addEventListener("abort", () => {
          aborted = true;
        });
        return hang(cap);
      },
      [DSK]: hang,
    },
    { VC_TEXT_CHAIN_DEADLINE_MS: "120", VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "5000" },
  );
  const t0 = Date.now();
  const err = await chain.generate(req()).then(
    () => assert.fail("must reject"),
    (e: unknown) => e,
  );
  assert.ok(err instanceof AiUnavailableError);
  assert.ok(Date.now() - t0 < 2000, "far below the 5000 ms hop timeout");
  assert.equal((exhausted[0] as { lastErrorName: string }).lastErrorName, "FailoverDeadlineExceededError");
  assert.equal(aborted, true, "the real request was cancelled, not just abandoned");
  assert.ok(order.length >= 1 && order.length <= 2);
});

test("p1-lk1 C4b: defaults - 12000 ms product deadline and 8000 ms hop timeout when nothing is set; env overrides them", () => {
  const c = loadTextChainConfig(CHAIN_ENV)!;
  assert.ok(c.provider === "ollama");
  if (c.provider !== "ollama") return;
  assert.equal(c.deadlineMs, TEXT_CHAIN_DEFAULT_DEADLINE_MS);
  assert.equal(c.hopTimeoutMs, TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS);
  assert.equal(TEXT_CHAIN_DEFAULT_DEADLINE_MS, 12_000);
  assert.equal(TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS, 6_000);
  const o = loadTextChainConfig({ ...CHAIN_ENV, VC_TEXT_CHAIN_DEADLINE_MS: "5000", VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "2500" })!;
  assert.ok(o.provider === "ollama" && o.deadlineMs === 5000 && o.hopTimeoutMs === 2500);
});

// ---------------------------------------------------------------------------
// C13 (ISS-llm-ollama-primary-1): a first model that hangs to its own hop limit must leave the second model a usable
// share of the 12 s product bound. Node mock timers (setTimeout + Date), shipped defaults, no timing settings.
// ---------------------------------------------------------------------------
const C13_MIN_SECOND_HOP_MS = 6_000;
/** Advances fake time in small steps, letting promise chains settle between steps, until `settled()` or `maxMs`. */
async function c13Advance(t: { mock: { timers: { tick(ms: number): void } } }, settled: () => boolean, maxMs: number, stepMs = 10): Promise<number> {
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
  let elapsed = 0;
  for (let i = 0; i < 5; i += 1) await flush(); // let the first hop start before any fake time passes
  while (!settled() && elapsed < maxMs) {
    t.mock.timers.tick(stepMs);
    elapsed += stepMs;
    for (let i = 0; i < 3; i += 1) await flush();
  }
  return elapsed;
}

test("C13 hop budget: with the shipped defaults a first model that hangs to its own limit still leaves the second model 6000 ms", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const slowAnswer: ModelResponder = (cap) =>
      new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(okChat({ answer: "from-deepseek" })), 5_900);
        (cap.init.signal as AbortSignal).addEventListener("abort", () => {
          clearTimeout(timer);
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    const { provider: chain, order, exhausted } = chainRig({
      [GLM]: hang,
      [DSK]: slowAnswer,
    });
    let outcome: { ok: unknown } | { err: unknown } | undefined;
    chain.generate(req()).then(
      (v) => (outcome = { ok: v }),
      (e: unknown) => (outcome = { err: e }),
    );
    await c13Advance(t, () => outcome !== undefined, 13_000);
    assert.deepEqual(outcome, { ok: { answer: "from-deepseek" } }, "hop 2 answers 5900 ms after it starts: it must not be cut off");
    assert.deepEqual(order, [GLM, DSK]);
    assert.equal(exhausted.length, 0);
  } finally {
    t.mock.timers.reset();
  }
});

test("C13 hop budget invariant: deadline minus default hop timeout leaves a two-model chain at least 6000 ms for the second model", () => {
  const c = loadTextChainConfig(CHAIN_ENV)!;
  assert.ok(c.provider === "ollama");
  if (c.provider !== "ollama") return;
  assert.equal(c.deadlineMs, 12_000, "the product bound stays 12 s");
  assert.ok(
    c.deadlineMs - c.hopTimeoutMs >= C13_MIN_SECOND_HOP_MS,
    `deadline ${c.deadlineMs} - hop ${c.hopTimeoutMs} leaves ${c.deadlineMs - c.hopTimeoutMs} ms for hop 2`,
  );
  assert.ok(
    TEXT_CHAIN_DEFAULT_DEADLINE_MS - TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS >= C13_MIN_SECOND_HOP_MS,
    "the exported defaults keep the same relationship",
  );
});

test("C13 hop budget explicit settings win: a user-set pair (hop 5000, deadline 120) still loads as written", () => {
  const o = loadTextChainConfig({ ...CHAIN_ENV, VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "5000", VC_TEXT_CHAIN_DEADLINE_MS: "120" })!;
  assert.ok(o.provider === "ollama" && o.hopTimeoutMs === 5000 && o.deadlineMs === 120);
});

test("C13 hop budget: both models hung with the shipped defaults still ends within 12 s with AiUnavailableError and one alert", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const { provider: chain, order, exhausted } = chainRig({ [GLM]: hang, [DSK]: hang });
    let outcome: { ok: unknown } | { err: unknown } | undefined;
    chain.generate(req()).then(
      (v) => (outcome = { ok: v }),
      (e: unknown) => (outcome = { err: e }),
    );
    const elapsed = await c13Advance(t, () => outcome !== undefined, 13_000);
    assert.ok(outcome && "err" in outcome && outcome.err instanceof AiUnavailableError, "must end with AiUnavailableError");
    assert.ok(elapsed <= TEXT_CHAIN_DEFAULT_DEADLINE_MS, `ended after ${elapsed} ms of fake time`);
    assert.deepEqual(order, [GLM, DSK]);
    assert.equal(exhausted.length, 1);
  } finally {
    t.mock.timers.reset();
  }
});

test("C13 hop budget exact: the second model is still alive 5999 ms after it starts, and the call ends at 12000 ms", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    let dskAborted = false;
    const dskHang: ModelResponder = (cap) =>
      new Promise<Response>((_, reject) => {
        (cap.init.signal as AbortSignal).addEventListener("abort", () => {
          dskAborted = true;
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    const { provider: chain, order, exhausted } = chainRig({ [GLM]: hang, [DSK]: dskHang });
    let outcome: { ok: unknown } | { err: unknown } | undefined;
    chain.generate(req()).then(
      (v) => (outcome = { ok: v }),
      (e: unknown) => (outcome = { err: e }),
    );
    const flush = async () => {
      for (let i = 0; i < 5; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
    };
    await flush(); // hop 1 starts at fake time 0
    t.mock.timers.tick(6_000); // one tick: hop 1 aborts at exactly 6000
    await flush();
    // The chain sleeps 0 ms between hops (baseDelayMs 0), a setTimeout that node floors to 1 ms: hop 2 starts at 6001.
    t.mock.timers.tick(1);
    await flush();
    assert.deepEqual(order, [GLM, DSK], "hop 1 was cut at 6000 and hop 2 started");
    t.mock.timers.tick(5_998); // fake time 11999: 5999 ms after hop 1 was cut
    await flush();
    assert.equal(outcome, undefined, "the call has not settled 5999 ms after hop 1 was cut");
    assert.equal(dskAborted, false, "hop 2 is still alive 5999 ms after hop 1 was cut");
    t.mock.timers.tick(1); // fake time 12000
    await flush();
    assert.ok(outcome && "err" in outcome && outcome.err instanceof AiUnavailableError, "must end with AiUnavailableError at 12000 ms");
    assert.equal(dskAborted, true);
    assert.equal(exhausted.length, 1);
  } finally {
    t.mock.timers.reset();
  }
});

test("p1-lk1 C5: a budget stop (beforeRequest throws) does NOT fail over: it surfaces, no request is sent, hop 2 is not tried", async () => {
  class BudgetStop extends Error {}
  const { provider: chain, order } = chainRig({ [GLM]: answer("x"), [DSK]: answer("y") }, {}, {
    beforeRequest: () => {
      throw new BudgetStop("cap");
    },
  });
  await assert.rejects(chain.generate(req()), BudgetStop);
  assert.deepEqual(order, []);
});

test("p1-lk1 C6: the per-hop usage hook gets actual counts for a hop that answered (even unusable), and 'unreported' when counts are missing", async () => {
  const usage: OllamaActualUsage[] = [];
  const { provider: chain, order } = chainRig(
    {
      [GLM]: () => new Response(JSON.stringify({ message: { role: "assistant", content: "not json" }, prompt_eval_count: 900, eval_count: 40 }), { status: 200 }),
      [DSK]: () => okChat({ answer: "ok" }),
    },
    {},
    { onUsage: (u: OllamaActualUsage) => usage.push(u) },
  );
  assert.deepEqual(await chain.generate(req()), { answer: "ok" });
  assert.deepEqual(order, [GLM, DSK]);
  assert.equal(usage.length, 2);
  assert.equal(usage[0]!.model, GLM);
  assert.equal(usage[0]!.actual, "reported");
  assert.equal(usage[0]!.inputTokens, 900);
  assert.equal(usage[0]!.outputTokens, 40);
  assert.equal(usage[1]!.model, DSK);
  assert.equal(usage[1]!.actual, "unreported");
  assert.equal(usage[1]!.inputTokens, undefined);
});

test("p1-lk1 C7: a caller abort is not failed over", async () => {
  const ac = new AbortController();
  const { provider: chain, order } = chainRig({
    [GLM]: (cap) => {
      queueMicrotask(() => ac.abort());
      return hang(cap);
    },
    [DSK]: answer("never"),
  });
  await assert.rejects(chain.generate(req({ signal: ac.signal })), OllamaAbortedError);
  assert.deepEqual(order, [GLM]);
});

test("p1-lk1 C8: isRetryableProviderError whitelist covers Ollama timeout/network/malformed/429/5xx and nothing else", () => {
  assert.equal(isRetryableProviderError(new OllamaTimeoutError("m", 1)), true);
  assert.equal(isRetryableProviderError(new OllamaNetworkError("m", "x")), true);
  assert.equal(isRetryableProviderError(new OllamaMalformedResponseError("m", "x")), true);
  assert.equal(isRetryableProviderError(new OllamaHttpError(429, "m")), true);
  assert.equal(isRetryableProviderError(new OllamaHttpError(500, "m")), true);
  assert.equal(isRetryableProviderError(new OllamaHttpError(599, "m")), true);
  for (const s of [400, 401, 403, 404, 422]) assert.equal(isRetryableProviderError(new OllamaHttpError(s, "m")), false, String(s));
  assert.equal(isRetryableProviderError(new OllamaAbortedError("m")), false);
  assert.equal(isRetryableProviderError(new OllamaRefusedError("x")), false);
});

test("p1-lk1 C9: loadTextChainConfig - absent/blank is undefined; entries parse in order; bad input is refused without leaking the key", () => {
  assert.equal(loadTextChainConfig({}), undefined);
  assert.equal(loadTextChainConfig({ VC_TEXT_CHAIN: "  ", OLLAMA_API_KEY: SECRET }), undefined);
  const c = loadTextChainConfig({ ...CHAIN_ENV, OLLAMA_BASE_URL: "https://proxy.example" })!;
  assert.ok(c.provider === "ollama");
  if (c.provider !== "ollama") return;
  assert.deepEqual(c.chain.map((h) => h.model), [GLM, DSK]);
  assert.equal(c.chain[0]!.inputUsdPerMTok, OLLAMA_PRICE_TABLE_USD_PER_MTOK[GLM]!.inputUsdPerMTok);
  assert.equal(c.baseUrl, "https://proxy.example");
  assert.throws(() => loadTextChainConfig({ VC_TEXT_CHAIN: `ollama:${GLM}` }), /OLLAMA_API_KEY/);
  assert.throws(
    () => loadTextChainConfig({ VC_TEXT_CHAIN: "ollama:no-such-model-x", OLLAMA_API_KEY: SECRET }),
    (e: Error) => /price/.test(e.message) && !e.message.includes(SECRET),
  );
  assert.throws(() => loadTextChainConfig({ VC_TEXT_CHAIN: `ollama:${GLM},gemini:flash-lite`, OLLAMA_API_KEY: SECRET }), /gemini/i);
  assert.throws(() => loadTextChainConfig({ VC_TEXT_CHAIN: `${GLM}`, OLLAMA_API_KEY: SECRET }), /VC_TEXT_CHAIN/);
  assert.throws(() => loadTextChainConfig({ VC_TEXT_CHAIN: "ollama:", OLLAMA_API_KEY: SECRET }), /VC_TEXT_CHAIN/);
  assert.throws(() => loadTextChainConfig({ ...CHAIN_ENV, VC_TEXT_CHAIN_DEADLINE_MS: "0" }), /VC_TEXT_CHAIN_DEADLINE_MS/);
  assert.throws(() => loadTextChainConfig({ ...CHAIN_ENV, VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "abc" }), /VC_TEXT_CHAIN_HOP_TIMEOUT_MS/);
});

test("p1-lk1 C10: the chain is opt-in only: VC_LLM_PROVIDER=ollama is still refused by loadProviderConfig (classifier/scribe never inherit it)", () => {
  assert.throws(() => loadProviderConfig({ VC_LLM_PROVIDER: "ollama", ...CHAIN_ENV }), /VC_LLM_PROVIDER/);
  assert.deepEqual(loadProviderConfig({ VC_LLM_PROVIDER: "mock", ...CHAIN_ENV }), { provider: "mock", model: "mock" });
});

test("p1-lk1 C11: the chain provider never exposes the key in toString/inspect", () => {
  const { provider: chain } = chainRig({ [GLM]: answer("x"), [DSK]: answer("y") });
  assert.ok(!String(chain).includes(SECRET));
  assert.ok(!inspect(chain, { depth: 6 }).includes(SECRET));
});

test("p1-lk1 C12: VC_TEXT_CHAIN=default is glm-5.3-flash then deepseek-v4.1-flash (Ollama), and nothing else", () => {
  assert.equal(TEXT_CHAIN_DEFAULT_SPEC, "ollama:glm-5.3-flash,ollama:deepseek-v4.1-flash");
  const c = loadTextChainConfig({ VC_TEXT_CHAIN: "default", OLLAMA_API_KEY: SECRET })!;
  assert.ok(c.provider === "ollama");
  if (c.provider !== "ollama") return;
  assert.deepEqual(c.chain.map((h) => h.model), ["glm-5.3-flash", "deepseek-v4.1-flash"]);
  assert.equal(c.model, "glm-5.3-flash");
});

// llm-ollama-primary C1: the native provider accepts ONE markdown code fence around the JSON reply (same helper the litellm provider uses).
// Live finding 25 Nov: glm-5.3-flash and deepseek-v4.1-flash answered HTTP 200 with a ```json fence, which the bare JSON.parse refused.
test("llm-ollama-primary C1: a fenced object reply (```json) is accepted and validated by the caller's schema", async () => {
  const { fetchImpl } = mockFetch(() => okChat('```json\n{"answer": "hi"}\n```'));
  assert.deepEqual(await provider(fetchImpl).generate(req()), { answer: "hi" });
});

test("llm-ollama-primary C1: a fenced array reply is parsed (and then judged by the caller's schema)", async () => {
  const ArraySchema = z.array(z.object({ key: z.string() }));
  const { fetchImpl } = mockFetch(() => okChat('```json\n[\n  {"key": "target_country"}\n]\n```'));
  assert.deepEqual(await provider(fetchImpl).generate(req({ outputSchema: ArraySchema })), [{ key: "target_country" }]);
});

test("llm-ollama-primary C1: a fence without the json tag, and with surrounding whitespace, is accepted", async () => {
  const { fetchImpl } = mockFetch(() => okChat('  ```\n{"answer": "plain fence"}\n```  \n'));
  assert.deepEqual(await provider(fetchImpl).generate(req()), { answer: "plain fence" });
});

test("llm-ollama-primary C1: clean JSON behaves as before (including a fence-looking string INSIDE a value)", async () => {
  const { fetchImpl } = mockFetch(() => okChat({ answer: "use ```code``` blocks" }));
  assert.deepEqual(await provider(fetchImpl).generate(req()), { answer: "use ```code``` blocks" });
});

test("llm-ollama-primary C1: a fenced reply that is not JSON once the fence is removed, and a fenced empty body, are still OllamaMalformedResponseError", async () => {
  await assert.rejects(provider(mockFetch(() => okChat("```json\nnot json at all\n```")).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => okChat("```json\n```")).fetchImpl).generate(req()), OllamaMalformedResponseError);
});

test("llm-ollama-primary C1: an empty reply is still OllamaMalformedResponseError, and a fenced reply that is schema-invalid is still ModelOutputSchemaError", async () => {
  await assert.rejects(provider(mockFetch(() => okChat("")).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => okChat('```json\n{"answer": ""}\n```')).fetchImpl).generate(req()), ModelOutputSchemaError);
});

// llm-ollama-primary review notes (senior review of f61272e7, verdict Approve): the native provider now shares `parseModelJson` with the litellm and Gemini
// paths, so it also tolerates what that helper tolerates beyond ONE fence: a trim first (a byte-order mark goes with it), an independently stripped leading
// and trailing fence (an unterminated fence parses when the inner text is JSON), and a bare-key repair. These tests pin that reading and the limits of it.
test("llm-ollama-primary review: bare identifier keys are repaired ({answer: ...} is accepted); a string VALUE that looks like a key is left byte-for-byte intact", async () => {
  const bare = mockFetch(() => okChat('{answer: "hi"}'));
  assert.deepEqual(await provider(bare.fetchImpl).generate(req()), { answer: "hi" });
  const clean = mockFetch(() => okChat('{"answer": "a, b: c"}'));
  assert.deepEqual(await provider(clean.fetchImpl).generate(req()), { answer: "a, b: c" });
  const fencedLookalike = mockFetch(() => okChat('```json\n{"answer": "x, key: y {z: 1}"}\n```'));
  assert.deepEqual(await provider(fencedLookalike.fetchImpl).generate(req()), { answer: "x, key: y {z: 1}" });
});

test("llm-ollama-primary review: prose around the JSON still fails as OllamaMalformedResponseError (text before the fence, text after the closing fence)", async () => {
  await assert.rejects(provider(mockFetch(() => okChat('Here you go:\n```json\n{"answer": "hi"}\n```')).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => okChat('```json\n{"answer": "hi"}\n```\nHope that helps!')).fetchImpl).generate(req()), OllamaMalformedResponseError);
  await assert.rejects(provider(mockFetch(() => okChat('Sure. {"answer": "hi"}')).fetchImpl).generate(req()), OllamaMalformedResponseError);
});

test("llm-ollama-primary review: two fenced blocks in one reply fail as OllamaMalformedResponseError (only one leading and one trailing fence are stripped)", async () => {
  const two = '```json\n{"answer": "one"}\n```\n```json\n{"answer": "two"}\n```';
  await assert.rejects(provider(mockFetch(() => okChat(two)).fetchImpl).generate(req()), OllamaMalformedResponseError);
});

test("llm-ollama-primary review: an unterminated fence with valid inner JSON, and a byte-order mark before clean JSON, are accepted (the helper trims first)", async () => {
  assert.deepEqual(await provider(mockFetch(() => okChat('```json\n{"answer": "open fence"}')).fetchImpl).generate(req()), { answer: "open fence" });
  assert.deepEqual(await provider(mockFetch(() => okChat('\uFEFF{"answer": "bom"}')).fetchImpl).generate(req()), { answer: "bom" });
});

// ---------------------------------------------------------------------------
// 24 Dec (Umesh): DeepSeek newest, DeepSeek before it, GLM, then Gemini on its own account. Ollama refused every call that day (HTTP 403, unpaid bill)
// and the chat said sorry, because an account refusal went nowhere. MOCKED fetch only.
// ---------------------------------------------------------------------------
const NEWEST = "deepseek-v4.1-flash:1214";
const BEFORE = "deepseek-v4.1-flash:1017";
const GEM = "gemini-3.5-flash-lite";
const GEM_KEY = "gemini-synthetic-key";
const ORDER_ENV = { VC_TEXT_CHAIN: `ollama:${NEWEST},ollama:${BEFORE},ollama:${GLM},gemini:${GEM}`, OLLAMA_API_KEY: SECRET, GEMINI_API_KEY: GEM_KEY };
const okGemini = (text: unknown) => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(text) }] } }] }), { status: 200 });
/** Every Ollama model answers with `ollama`, Gemini with `gemini`; `order` holds the model of each request. */
function orderRig(ollama: ModelResponder, gemini: ModelResponder = () => okGemini({ answer: "from-gemini" }), env: Record<string, string> = {}) {
  const order: string[] = [];
  const { fetchImpl } = mockFetch((cap) => {
    const g = /models\/([^:/]+):generateContent/.exec(cap.url)?.[1];
    order.push(g ?? (JSON.parse(String(cap.init.body)).model as string));
    return g ? gemini(cap) : ollama(cap);
  });
  return { order, fetchImpl, provider: createProvider(loadTextChainConfig({ ...ORDER_ENV, ...env })!, { fetchImpl } as never) };
}

test("AI order: the healthy case asks only the newest DeepSeek", async () => {
  const { provider: chain, order } = orderRig(answer("from-deepseek"));
  assert.deepEqual(await chain.generate(req()), { answer: "from-deepseek" });
  assert.deepEqual(order, [NEWEST]);
});

test("AI order: a server fault walks the whole order, Gemini last", async () => {
  const { provider: chain, order } = orderRig(() => new Response("boom", { status: 503 }));
  assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
  assert.deepEqual(order, [NEWEST, BEFORE, GLM, GEM]);
});

for (const status of [401, 402, 403]) {
  test(`AI order: Ollama refusing the account (HTTP ${status}) goes straight to Gemini, and the next call does not ask Ollama again`, async () => {
    const { provider: chain, order } = orderRig(() => new Response("past due", { status }));
    assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
    assert.deepEqual(order, [NEWEST, GEM]);
    assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
    assert.deepEqual(order, [NEWEST, GEM, GEM]);
  });
}

test("AI order: Ollama is asked again a minute after it refused the account", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  let paid = false;
  const { provider: chain, order } = orderRig((cap) => (paid ? okChat({ answer: "from-deepseek" }) : new Response("past due", { status: 403 })));
  await chain.generate(req());
  paid = true;
  t.mock.timers.tick(59_000);
  assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
  t.mock.timers.tick(2_000);
  assert.deepEqual(await chain.generate(req()), { answer: "from-deepseek" });
  assert.deepEqual(order, [NEWEST, GEM, GEM, NEWEST]);
});

test("AI order: one Ollama timeout goes to Gemini, not to a second full wait", async () => {
  const { provider: chain, order } = orderRig(hang, undefined, { VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "30" });
  assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
  assert.deepEqual(order, [NEWEST, GEM]);
});

test("AI order: two slow failing Ollama models still leave Gemini time to answer inside the deadline", async () => {
  const slow503 = () => new Promise<Response>((done) => setTimeout(() => done(new Response("busy", { status: 503 })), 250));
  const { provider: chain, order } = orderRig(slow503 as never, undefined, { VC_TEXT_CHAIN_HOP_TIMEOUT_MS: "350", VC_TEXT_CHAIN_DEADLINE_MS: "600" });
  const t0 = Date.now();
  assert.deepEqual(await chain.generate(req()), { answer: "from-gemini" });
  assert.ok(Date.now() - t0 < 600, "answered inside the deadline");
  assert.deepEqual([order[0], order.at(-1)], [NEWEST, GEM]);
});

test("AI order: a model Ollama no longer has (404) hands over to the next one, down to Gemini; with no other vendor it surfaces as before", async () => {
  const { provider: chain, order } = orderRig((cap) => (JSON.parse(String(cap.init.body)).model === NEWEST ? new Response("no such model", { status: 404 }) : okChat({ answer: "from-before" })));
  assert.deepEqual(await chain.generate(req()), { answer: "from-before" });
  const none = orderRig(() => new Response("no such model", { status: 404 }));
  assert.deepEqual(await none.provider.generate(req()), { answer: "from-gemini" });
  assert.deepEqual([order, none.order], [[NEWEST, BEFORE], [NEWEST, BEFORE, GLM, GEM]]);
  const alone = orderRig(() => new Response("no such model", { status: 404 }), undefined, { VC_TEXT_CHAIN: `ollama:${NEWEST},ollama:${GLM}` });
  await assert.rejects(alone.provider.generate(req()), OllamaHttpError);
  assert.deepEqual(alone.order, [NEWEST]);
});

test("AI order: Gemini reserves its cost before it is asked and settles by the same reservation; a spent budget sends nothing", async () => {
  const seen: Array<{ model: string; estimatedCostUsd: number }> = [], settled: unknown[] = [];
  const asked: string[] = [];
  const { fetchImpl } = mockFetch((cap) => {
    const g = cap.url.includes(":generateContent");
    asked.push(g ? GEM : "ollama");
    return g ? new Response(JSON.stringify({ usageMetadata: { promptTokenCount: 1_000_000, candidatesTokenCount: 1_000_000 }, candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"answer":"from-gemini"}' }] } }] }), { status: 200 }) : new Response("past due", { status: 403 });
  });
  const config = loadTextChainConfig(ORDER_ENV)!;
  const usage: Array<{ usd?: number }> = [];
  await createProvider(config, { fetchImpl, beforeRequest: (e) => void seen.push(e), onUsage: (u) => { settled.push(u.estimate); usage.push(u); } }).generate(req());
  assert.deepEqual(seen.map((e) => e.model), [NEWEST, GEM]);
  assert.ok(seen[1]!.estimatedCostUsd > 0);
  assert.equal(settled[0], seen[1], "the usage must carry the reservation object itself");
  assert.equal(usage[0]!.usd, 2.8);
  asked.length = 0;
  const stop = new Error("budget spent");
  await assert.rejects(createProvider(config, { fetchImpl, beforeRequest: (e) => { if (e.model === GEM) throw stop; } }).generate(req()), (e) => e === stop);
  assert.deepEqual(asked, ["ollama"]);
  asked.length = 0;
  await assert.rejects(createProvider(config, { fetchImpl, beforeRequest: () => { throw stop; } }).generate(req()), (e) => e === stop, "a budget stop on Ollama is not a reason to spend at Gemini");
  assert.deepEqual(asked, []);
  const unpriced = loadTextChainConfig({ ...ORDER_ENV, VC_TEXT_CHAIN: `ollama:${GLM},gemini:gemini-9-unknown` })!;
  assert.throws(() => createProvider(unpriced, { beforeRequest: () => undefined }), /no known price/);
});

test("AI order: a caller's abort never goes on to Gemini", async () => {
  const stop = new AbortController();
  const { provider: chain, order } = orderRig((cap) => { stop.abort(); return hang(cap); });
  await assert.rejects(chain.generate({ ...req(), signal: stop.signal }));
  assert.deepEqual(order, [NEWEST]);
});

test("AI order: a bad request (400, 422) is still our own fault and surfaces at once", async () => {
  for (const status of [400, 422]) {
    const { provider: chain, order } = orderRig(() => new Response("no", { status }));
    await assert.rejects(chain.generate(req()), OllamaHttpError);
    assert.deepEqual(order, [NEWEST]);
  }
});

test("AI order: the gemini entry needs its key, comes last, is single, and follows at least one Ollama model; no message holds a key", () => {
  const c = loadTextChainConfig(ORDER_ENV)!;
  assert.ok(c.provider === "ollama" && c.geminiBackup?.model === GEM);
  const { GEMINI_API_KEY: _k, ...noKey } = ORDER_ENV;
  for (const [env, re] of [
    [noKey, /GEMINI_API_KEY/],
    [{ ...ORDER_ENV, VC_TEXT_CHAIN: `gemini:${GEM},ollama:${GLM}` }, /only as the last/],
    [{ ...ORDER_ENV, VC_TEXT_CHAIN: `ollama:${GLM},gemini:${GEM},gemini:${GEM}` }, /only as the last/],
    [{ ...ORDER_ENV, VC_TEXT_CHAIN: `gemini:${GEM}` }, /at least one ollama/],
    [{ ...ORDER_ENV, VC_TEXT_CHAIN: `ollama:${GLM},gemini:` }, /gemini:<model-id>/],
  ] as Array<[Record<string, string>, RegExp]>) {
    assert.throws(() => loadTextChainConfig(env), (e: Error) => re.test(e.message) && !e.message.includes(SECRET) && !e.message.includes(GEM_KEY), JSON.stringify(re.source));
  }
  const { provider: chain } = orderRig(answer("x"));
  assert.ok(!inspect(chain, { depth: 8 }).includes(GEM_KEY));
});

test("AI order: the single-model gateway (fact reader, summary) gets the same Gemini backup, and only when the order names one", async () => {
  const refusing = { kind: "litellm", model: "glm", generate: async () => { throw new LiteLlmHttpError(403, "glm"); } } as never;
  const { fetchImpl } = mockFetch(() => okGemini({ answer: "from-gemini" }));
  const backed = withGeminiBackup({ ...ORDER_ENV, VC_LLM_PROVIDER: "litellm" }, refusing, { fetchImpl });
  assert.deepEqual(await backed.generate(req()), { answer: "from-gemini" });
  // A gateway that is itself a chain ends in AiUnavailableError: Gemini is asked then too.
  const spent = { kind: "litellm", model: "glm", generate: async () => { throw new AiUnavailableError(["glm"], 2, "LiteLlmHttpError"); } } as never;
  assert.deepEqual(await withGeminiBackup({ ...ORDER_ENV, VC_LLM_PROVIDER: "litellm" }, spent, { fetchImpl }).generate(req()), { answer: "from-gemini" });
  assert.equal(withGeminiBackup({ ...CHAIN_ENV, VC_LLM_PROVIDER: "litellm" }, refusing), refusing);
  assert.equal(withGeminiBackup({ ...ORDER_ENV, VC_LLM_PROVIDER: "gemini" }, refusing), refusing);
});
