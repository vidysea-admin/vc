/**
 * T-019: LiteLlmProvider against a REAL in-process stub HTTP server (B14 — outcome, not
 * construction). Every test sends an actual HTTP request over 127.0.0.1 and asserts on what came
 * back, not merely that the object was constructed. No live network, no live Gemini/LiteLLM
 * gateway (B13/B8): the stub is started and stopped by the test itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { z } from "zod";
import {
  ModelOutputSchemaError,
  LiteLlmProvider,
  LiteLlmHttpError,
  LiteLlmTimeoutError,
  LiteLlmMalformedResponseError,
  LiteLlmNetworkError,
  LiteLlmAbortedError,
} from "../src/index.js";

const OutSchema = z.object({ answer: z.string().min(1) });

interface StubRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** Starts a stub OpenAI-compatible server; `handle` decides the response for each request. */
async function startStub(
  handle: (req: StubRequest) => { status: number; body: unknown } | "hang",
): Promise<{ baseUrl: string; server: Server; requests: StubRequest[] }> {
  const requests: StubRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const stubReq: StubRequest = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString("utf-8") };
      requests.push(stubReq);
      const outcome = handle(stubReq);
      if (outcome === "hang") return; // never respond — used for the timeout test
      res.writeHead(outcome.status, { "content-type": "application/json" });
      res.end(typeof outcome.body === "string" ? outcome.body : JSON.stringify(outcome.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("stub server has no port");
  return { baseUrl: `http://127.0.0.1:${address.port}/v1`, server, requests };
}

async function stop(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

function chatCompletion(contentObj: unknown) {
  return {
    id: "chatcmpl-stub",
    choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(contentObj) }, finish_reason: "stop" }],
  };
}

test("a real request goes out and a well-formed response is parsed by the caller's schema", async () => {
  const stub = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "42" }) }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, apiKey: "test-key-value" });
    const out = await provider.generate({
      skillName: "demo-skill",
      skillPrompt: "## Purpose\nanswer things",
      outputSchema: OutSchema,
      input: { q: "life" },
    });
    assert.deepEqual(out, { answer: "42" });

    assert.equal(stub.requests.length, 1);
    const sent = stub.requests[0]!;
    assert.equal(sent.method, "POST");
    assert.equal(sent.url, "/v1/chat/completions");
    assert.equal(sent.headers.authorization, "Bearer test-key-value");
    const payload = JSON.parse(sent.body);
    assert.equal(payload.model, "balanced");
    assert.equal(payload.messages[0].role, "system");
    assert.match(payload.messages[0].content, /answer things/);
    assert.match(payload.messages[1].content, /"q":"life"/);
  } finally {
    await stop(stub.server);
  }
});

test("no Authorization header is sent when no apiKey is configured", async () => {
  const stub = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "ok" }) }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
    assert.equal(stub.requests[0]!.headers.authorization, undefined);
  } finally {
    await stop(stub.server);
  }
});

test("a non-2xx HTTP response gives a typed LiteLlmHttpError naming the status, no key value in the message", async () => {
  const stub = await startStub(() => ({ status: 500, body: { error: "internal" } }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, apiKey: "super-secret-key" });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      (err: unknown) => {
        assert.ok(err instanceof LiteLlmHttpError);
        assert.match(err.message, /500/);
        assert.doesNotMatch(err.message, /super-secret-key/);
        return true;
      },
    );
  } finally {
    await stop(stub.server);
  }
});

test("a response whose content is not valid JSON gives a typed LiteLlmMalformedResponseError", async () => {
  const stub = await startStub(() => ({ status: 200, body: { choices: [{ message: { content: "not json {{{" } }] } }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, apiKey: "super-secret-key" });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      (err: unknown) => {
        assert.ok(err instanceof LiteLlmMalformedResponseError);
        assert.doesNotMatch(err.message, /super-secret-key/);
        return true;
      },
    );
  } finally {
    await stop(stub.server);
  }
});

test("a response with no choices[0].message.content gives a typed LiteLlmMalformedResponseError", async () => {
  const stub = await startStub(() => ({ status: 200, body: { choices: [] } }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      LiteLlmMalformedResponseError,
    );
  } finally {
    await stop(stub.server);
  }
});

test("a response body that is not valid JSON at all gives a typed LiteLlmMalformedResponseError", async () => {
  const stub = await startStub(() => ({ status: 200, body: "{{{not json" }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      LiteLlmMalformedResponseError,
    );
  } finally {
    await stop(stub.server);
  }
});

test("well-formed JSON that fails the caller's outputSchema throws a typed sanitized schema error (retryable upstream)", async () => {
  const stub = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "" }) }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      (error: unknown) => {
        assert.ok(error instanceof z.ZodError && error instanceof ModelOutputSchemaError);
        assert.deepEqual(error.issues, [{ code: "custom", path: [], message: "Provider output did not match the required schema." }]);
        for (const value of [String(error), JSON.stringify(error)]) assert.doesNotMatch(value, /answer/);
        return true;
      },
    );
  } finally {
    await stop(stub.server);
  }
});

test("a server that never responds times out with a typed LiteLlmTimeoutError, no key value in the message", async () => {
  const stub = await startStub(() => "hang");
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, apiKey: "super-secret-key", timeoutMs: 100 });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      (err: unknown) => {
        assert.ok(err instanceof LiteLlmTimeoutError);
        assert.match(err.message, /100/);
        assert.doesNotMatch(err.message, /super-secret-key/);
        return true;
      },
    );
  } finally {
    await stop(stub.server);
  }
});

test("T-037 (ISS-066): a caller-supplied AbortSignal that is ALREADY aborted rejects immediately with LiteLlmAbortedError, and no request is ever sent", async () => {
  const stub = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "should never be reached" }) }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {}, signal: controller.signal }),
      LiteLlmAbortedError,
    );
    assert.equal(stub.requests.length, 0, "a request nobody wants any more must never even open a socket");
  } finally {
    await stop(stub.server);
  }
});

test("T-037 (ISS-066): a caller-supplied AbortSignal that fires MID-FLIGHT actually cancels the real HTTP request (the stub server observes the connection close) with a typed LiteLlmAbortedError — never mistaken for LiteLlmTimeoutError", { timeout: 20_000 }, async () => {
  // ISS-123: no fixed timers. The abort is fired only after the stub signals the request has really
  // arrived (so it is genuinely MID-FLIGHT, even on a loaded machine), and the close assertion waits
  // on the stub's own close event instead of sleeping.
  let signalRequestArrived!: () => void;
  const requestArrived = new Promise<void>((resolve) => {
    signalRequestArrived = resolve;
  });
  let signalConnectionClosed!: () => void;
  const connectionClosed = new Promise<void>((resolve) => {
    signalConnectionClosed = resolve;
  });
  let abortedObserved = false;
  const stub = createServer((req, res) => {
    signalRequestArrived();
    req.on("close", () => {
      if (!res.writableEnded) {
        abortedObserved = true;
        signalConnectionClosed();
      }
    });
    // never respond — timeoutMs below is set far longer than when we abort, so ONLY the external
    // signal can end this call.
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  const address = stub.address();
  if (address === null || typeof address === "string") throw new Error("stub has no port");
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl, timeoutMs: 5_000 });
    const controller = new AbortController();
    const pending = assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {}, signal: controller.signal }),
      (err: unknown) => {
        assert.ok(err instanceof LiteLlmAbortedError, `expected LiteLlmAbortedError, got ${(err as Error)?.name}`);
        assert.doesNotMatch((err as Error).message, /did not respond within/, "must never be reported as a LiteLlmTimeoutError-shaped message");
        return true;
      },
    );
    // Abort only once the stub has actually received the request (event-driven, not a sleep).
    await requestArrived;
    controller.abort();
    await pending;
    // The client-side promise settles the instant fetch's own AbortController fires; the server only
    // learns the socket closed once the FIN arrives over loopback. Wait for that close event itself;
    // if it never comes, the test runner's own timeout fails the test.
    await connectionClosed;
    assert.ok(abortedObserved, "the stub server must observe the connection actually close on external abort");
  } finally {
    await stop(stub);
  }
});

test("no server listening at all (connection refused) gives a typed LiteLlmNetworkError, no key value in the message", async () => {
  // Port 1 on loopback: nothing listens there and the connection is refused immediately.
  const provider = new LiteLlmProvider({ model: "balanced", baseUrl: "http://127.0.0.1:1/v1", apiKey: "super-secret-key", timeoutMs: 2000 });
  await assert.rejects(
    provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
    (err: unknown) => {
      assert.ok(err instanceof LiteLlmNetworkError);
      assert.doesNotMatch(err.message, /super-secret-key/);
      return true;
    },
  );
});

test("B11: the apiKey never appears in JSON.stringify / String() of the provider instance", () => {
  const provider = new LiteLlmProvider({ model: "m", baseUrl: "http://127.0.0.1:9/v1", apiKey: "super-secret-value" });
  assert.doesNotMatch(JSON.stringify(provider), /super-secret-value/);
  assert.doesNotMatch(String(provider), /super-secret-value/);
});

test("kind and model are exposed for logging/observability", () => {
  const provider = new LiteLlmProvider({ model: "smart-coding", baseUrl: "http://127.0.0.1:9/v1" });
  assert.equal(provider.kind, "litellm");
  assert.equal(provider.model, "smart-coding");
});

// ---------------------------------------------------------------------------
// golive-json-robust: models on the litellm/ollama path sometimes wrap JSON in a ```json fence or
// emit JS-style unquoted keys. A bounded repair makes those parse; garbage still fails typed.
// ---------------------------------------------------------------------------

function rawContent(content: string) {
  return { status: 200, body: { choices: [{ message: { content } }] } };
}

test("golive-json-robust: JSON inside a ```json fence parses and validates against the caller's schema", async () => {
  const stub = await startStub(() => rawContent('```json\n{"answer": "fenced"}\n```'));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    const out = await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
    assert.deepEqual(out, { answer: "fenced" });
  } finally {
    await stop(stub.server);
  }
});

test("golive-json-robust: a bare ``` fence (no language tag) also parses", async () => {
  const stub = await startStub(() => rawContent('```\n{"answer": "bare"}\n```'));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    const out = await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
    assert.deepEqual(out, { answer: "bare" });
  } finally {
    await stop(stub.server);
  }
});

test("golive-json-robust: JS-style unquoted keys parse after the bounded repair", async () => {
  const stub = await startStub(() => rawContent('{answer: "unquoted", other_key: 1}'));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    const out = await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
    assert.deepEqual(out, { answer: "unquoted" });
  } finally {
    await stop(stub.server);
  }
});

test("golive-json-robust: the repair never rewrites inside a string value (a colon in a value survives)", async () => {
  const stub = await startStub(() => rawContent('{answer: "see, note: this"}'));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    const out = await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
    assert.deepEqual(out, { answer: "see, note: this" });
  } finally {
    await stop(stub.server);
  }
});

test("golive-json-robust: garbage still throws LiteLlmMalformedResponseError, including a fenced garbage body", async () => {
  for (const content of ["not json {{{", "```json\nnot json at all\n```", "{answer: }"]) {
    const stub = await startStub(() => rawContent(content));
    try {
      const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
      await assert.rejects(
        provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
        (err: unknown) => err instanceof LiteLlmMalformedResponseError,
      );
    } finally {
      await stop(stub.server);
    }
  }
});

test("golive-json-robust: repaired-but-schema-invalid output is still rejected by the caller's schema", async () => {
  const stub = await startStub(() => rawContent('```json\n{wrong: "x"}\n```'));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
    await assert.rejects(
      provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }),
      (err: unknown) => err instanceof ModelOutputSchemaError,
    );
  } finally {
    await stop(stub.server);
  }
});

// ---------------------------------------------------------------------------
// C14 base spend (llm-base-provider-spend-uncapped, C1): optional beforeRequest / afterResponse hooks on the litellm provider, the same shapes
// as the Ollama provider's, so a spend guard can reserve before a request and settle to the reported usage. Loopback stub only.
// ---------------------------------------------------------------------------
import { createProvider, OLLAMA_DEFAULT_MAX_OUTPUT_TOKENS, type OllamaActualUsage, type OllamaRequestEstimate } from "../src/index.js";

const C14_PRICE = { inputUsdPerMTok: 1, outputUsdPerMTok: 4 };
const c14Request = { skillName: "demo-skill", skillPrompt: "p", outputSchema: OutSchema, input: {} };
const withUsage = (contentObj: unknown, usage: unknown) => ({ ...chatCompletion(contentObj), usage });

test("C14 base spend: beforeRequest runs once, before the request is sent, with an upper-bound estimate the afterResponse usage points back to", async () => {
  const seenBeforeSend: number[] = [];
  const stub = await startStub(() => ({ status: 200, body: withUsage({ answer: "42" }, { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 }) }));
  const estimates: OllamaRequestEstimate[] = [];
  const usages: OllamaActualUsage[] = [];
  try {
    const provider = new LiteLlmProvider({
      model: "balanced",
      baseUrl: stub.baseUrl,
      price: C14_PRICE,
      beforeRequest: (e: OllamaRequestEstimate) => { seenBeforeSend.push(stub.requests.length); estimates.push(e); },
      afterResponse: (u: OllamaActualUsage) => { usages.push(u); },
    } as never);
    const out = await provider.generate(c14Request);
    assert.deepEqual(out, { answer: "42" });
    assert.equal(estimates.length, 1, "beforeRequest was called exactly once");
    assert.deepEqual(seenBeforeSend, [0], "the stub had seen no request when beforeRequest ran");
    assert.equal(estimates[0]!.model, "balanced");
    assert.equal(estimates[0]!.estimatedInputTokens, 3, "UTF-8 bytes of the prompt plus the JSON input");
    assert.equal(estimates[0]!.maxOutputTokens, OLLAMA_DEFAULT_MAX_OUTPUT_TOKENS);
    assert.equal(estimates[0]!.estimatedCostUsd, (3 * 1 + OLLAMA_DEFAULT_MAX_OUTPUT_TOKENS * 4) / 1e6);
    assert.equal(usages.length, 1, "afterResponse was called exactly once");
    assert.equal(usages[0]!.actual, "reported");
    assert.equal(usages[0]!.inputTokens, 120);
    assert.equal(usages[0]!.outputTokens, 30);
    assert.equal(usages[0]!.usd, (120 * 1 + 30 * 4) / 1e6);
    assert.equal(usages[0]!.estimate, estimates[0], "the usage carries the very reservation it settles");
  } finally {
    await stop(stub.server);
  }
});

test("C14 base spend: a reply with no usable usage block is reported as unreported (no figure invented), and the hook still runs when the content is unusable", async () => {
  for (const usage of [undefined, {}, { prompt_tokens: 5 }, { prompt_tokens: -1, completion_tokens: 2 }, { prompt_tokens: 1.5, completion_tokens: 2 }, { prompt_tokens: "5", completion_tokens: 2 }]) {
    const stub = await startStub(() => ({ status: 200, body: { ...chatCompletion({ answer: "42" }), ...(usage === undefined ? {} : { usage }) } }));
    const usages: OllamaActualUsage[] = [];
    try {
      const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, price: C14_PRICE, afterResponse: (u: OllamaActualUsage) => { usages.push(u); } } as never);
      await provider.generate(c14Request);
      assert.equal(usages.length, 1, `usage ${JSON.stringify(usage)}: the hook ran`);
      assert.equal(usages[0]!.actual, "unreported", JSON.stringify(usage));
      assert.equal(usages[0]!.usd, undefined);
    } finally {
      await stop(stub.server);
    }
  }
  const bad = await startStub(() => ({ status: 200, body: { choices: [{ message: { content: "not json {{{" } }], usage: { prompt_tokens: 7, completion_tokens: 3 } } }));
  const usages: OllamaActualUsage[] = [];
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: bad.baseUrl, price: C14_PRICE, afterResponse: (u: OllamaActualUsage) => { usages.push(u); } } as never);
    await assert.rejects(provider.generate(c14Request), LiteLlmMalformedResponseError);
    assert.equal(usages.length, 1, "the tokens were spent, so they are recorded even though the content was unusable");
    assert.equal(usages[0]!.inputTokens, 7);
  } finally {
    await stop(bad.server);
  }
});

test("C14 base spend: a throw in beforeRequest sends no request, surfaces unchanged (not as a network error), and afterResponse never runs", async () => {
  class Stop extends Error {}
  const stub = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "never" }) }));
  let after = 0;
  try {
    const provider = new LiteLlmProvider({
      model: "balanced",
      baseUrl: stub.baseUrl,
      price: C14_PRICE,
      beforeRequest: () => { throw new Stop("budget"); },
      afterResponse: () => { after += 1; },
    } as never);
    await assert.rejects(provider.generate(c14Request), (err: unknown) => err instanceof Stop && !(err instanceof LiteLlmNetworkError));
    assert.equal(stub.requests.length, 0, "no request left");
    assert.equal(after, 0);
  } finally {
    await stop(stub.server);
  }
});

test("C14 base spend: an afterResponse that throws neither discards the reply nor causes a second request", async () => {
  const stub = await startStub(() => ({ status: 200, body: withUsage({ answer: "kept" }, { prompt_tokens: 1, completion_tokens: 1 }) }));
  try {
    const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl, price: C14_PRICE, afterResponse: () => { throw new Error("ledger down"); } } as never);
    assert.deepEqual(await provider.generate(c14Request), { answer: "kept" });
    assert.equal(stub.requests.length, 1);
  } finally {
    await stop(stub.server);
  }
});

test("C14 base spend: hooks without a price are refused at construction (an unknown price is never zero)", () => {
  assert.throws(() => new LiteLlmProvider({ model: "balanced", baseUrl: "http://127.0.0.1:1/v1", beforeRequest: () => undefined } as never), /price/i);
  assert.throws(() => new LiteLlmProvider({ model: "balanced", baseUrl: "http://127.0.0.1:1/v1", afterResponse: () => undefined } as never), /price/i);
});

test("C14 base spend (guard): the request bytes are the same with or without hooks", async () => {
  const plain = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "42" }) }));
  const hooked = await startStub(() => ({ status: 200, body: chatCompletion({ answer: "42" }) }));
  try {
    await new LiteLlmProvider({ model: "balanced", baseUrl: plain.baseUrl, apiKey: "k" }).generate(c14Request);
    await new LiteLlmProvider({ model: "balanced", baseUrl: hooked.baseUrl, apiKey: "k", price: C14_PRICE, beforeRequest: () => undefined, afterResponse: () => undefined } as never).generate(c14Request);
    assert.equal(plain.requests[0]!.body, JSON.stringify({ model: "balanced", response_format: { type: "json_object" }, messages: [{ role: "system", content: "p" }, { role: "user", content: "{}" }] }));
    assert.equal(hooked.requests[0]!.body, plain.requests[0]!.body, "a hook never changes what is sent");
  } finally {
    await stop(plain.server);
    await stop(hooked.server);
  }
});

test("C14 base spend: createProvider passes the hooks to a single litellm provider, priced per model through litellmPrice", async () => {
  const stub = await startStub(() => ({ status: 200, body: withUsage({ answer: "42" }, { prompt_tokens: 100, completion_tokens: 50 }) }));
  const estimates: OllamaRequestEstimate[] = [];
  const usages: OllamaActualUsage[] = [];
  const priced: string[] = [];
  try {
    const provider = createProvider(
      { provider: "litellm", model: "single-model", baseUrl: stub.baseUrl },
      { beforeRequest: (e) => { estimates.push(e); }, onUsage: (u) => { usages.push(u); }, litellmPrice: (m: string) => { priced.push(m); return C14_PRICE; } } as never,
    );
    await provider.generate(c14Request);
    assert.deepEqual(priced, ["single-model"], "the model was priced");
    assert.equal(estimates.length, 1, "beforeRequest was passed through");
    assert.equal(usages.length, 1, "onUsage was passed through as afterResponse");
    assert.equal(usages[0]!.usd, (100 * 1 + 50 * 4) / 1e6);
  } finally {
    await stop(stub.server);
  }
});

test("C14 base spend: createProvider passes the hooks to every chain member; a budget stop at the first member is not failed over", async () => {
  class Stop extends Error {}
  const stub = await startStub((req) => ((JSON.parse(req.body) as { model: string }).model === "m1" ? { status: 500, body: {} } : { status: 200, body: withUsage({ answer: "from-m2" }, { prompt_tokens: 10, completion_tokens: 10 }) }));
  const seen: string[] = [];
  const usages: OllamaActualUsage[] = [];
  try {
    const chain = createProvider(
      { provider: "litellm", model: "m1", baseUrl: stub.baseUrl, models: ["m1", "m2"] },
      { beforeRequest: (e) => { seen.push(e.model); }, onUsage: (u) => { usages.push(u); }, litellmPrice: () => C14_PRICE } as never,
    );
    assert.deepEqual(await chain.generate(c14Request), { answer: "from-m2" });
    assert.deepEqual(seen, ["m1", "m2"], "each member charged before its own request");
    assert.deepEqual(usages.map((u) => u.model), ["m2"], "only the 2xx reply reported usage");

    const stopped = createProvider(
      { provider: "litellm", model: "m1", baseUrl: stub.baseUrl, models: ["m1", "m2"] },
      { beforeRequest: () => { throw new Stop("budget"); }, litellmPrice: () => C14_PRICE } as never,
    );
    const before = stub.requests.length;
    await assert.rejects(stopped.generate(c14Request), (err: unknown) => err instanceof Stop);
    assert.equal(stub.requests.length, before, "no request left for a refused hop, and the next member was not tried");
  } finally {
    await stop(stub.server);
  }
});

test("C14 base spend: createProvider with hooks but no price source is refused", () => {
  assert.throws(() => createProvider({ provider: "litellm", model: "m", baseUrl: "http://127.0.0.1:1/v1" }, { beforeRequest: () => undefined } as never), /price/i);
});

test("C14 base spend (guard): createProvider with no hooks still builds the plain litellm provider", () => {
  const plain = createProvider({ provider: "litellm", model: "m", baseUrl: "http://127.0.0.1:1/v1" }, {});
  assert.equal(plain.kind, "litellm");
});

// 28 Dec: a duplicate key in the model's JSON (last one wins in JSON.parse) is refused as invalid output, so the chain asks the next model.
test("28 Dec: a duplicate key is refused as malformed output (top level, nested, fenced, unquoted)", async () => {
  for (const content of ['{"answer": "a", "answer": "b"}', '{"answer": "a", "n": {"k": 1, "k": 2}}', '```json\n{"answer": "a", "answer": "b"}\n```', '{answer: "a", answer: "b"}',
    '{"answer": "a", "list": [{"k": 1, "k": 2}]}', '{"answer": "a", "\\u0061nswer": "b"}']) {
    const stub = await startStub(() => rawContent(content));
    try {
      const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
      await assert.rejects(provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} }), (err: unknown) => err instanceof LiteLlmMalformedResponseError, content);
    } finally {
      await stop(stub.server);
    }
  }
});

test("28 Dec: the same key in different objects, in an array of objects, or as text inside a string is fine", async () => {
  for (const content of ['{"answer": "ok", "a": {"k": 1}, "b": {"k": 2}}', '{"answer": "ok", "list": [{"k": 1}, {"k": 2}]}', '{"answer": "say \\"answer\\": 1, \\"answer\\": 2", "x": "{\\"k\\":1,\\"k\\":2}"}']) {
    const stub = await startStub(() => rawContent(content));
    try {
      const provider = new LiteLlmProvider({ model: "balanced", baseUrl: stub.baseUrl });
      const out = await provider.generate({ skillName: "s", skillPrompt: "p", outputSchema: OutSchema, input: {} });
      assert.ok(typeof out.answer === "string" && out.answer.length > 0, content);
    } finally {
      await stop(stub.server);
    }
  }
});
