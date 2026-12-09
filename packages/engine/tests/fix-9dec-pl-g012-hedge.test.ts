// PL-G-012 (9 Dec): a 10.5 s guest turn spent 7.9 s waiting on the safety screen (median 0.8 s). When the screen has not answered
// after `hedgeAfterMs`, a second identical call goes to the same model; the first classified answer wins and the other call is
// cancelled. The overall deadline is unchanged (the second call ends when the first one's time is up), and both failing is still
// "possible" (fail closed), then the fallback provider as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { GenerateRequest, LlmProvider } from "@vc/providers";
import { safetyScreen } from "../src/guards/concern-classifier.js";

type Step = { hang: true } | { delayMs: number; severity?: string; throws?: string };

/** Call n follows script[n] (the last entry repeats). Records each call's abort signal. */
class ScriptedProvider implements LlmProvider {
  readonly kind = "mock" as const;
  readonly model = "flash-lite";
  calls = 0;
  readonly signals: (AbortSignal | undefined)[] = [];
  constructor(private readonly script: Step[]) {}
  generate<T>(request: GenerateRequest<T>): Promise<T> {
    const step = this.script[Math.min(this.calls, this.script.length - 1)]!;
    this.calls++;
    this.signals.push(request.signal);
    if ("hang" in step) return new Promise<T>(() => {});
    return new Promise<T>((resolve, reject) =>
      setTimeout(() => {
        if (step.throws) reject(Object.assign(new Error("x"), { name: step.throws }));
        else resolve({ severity: step.severity ?? "none", likelyBenign: true, rationale: "synthetic" } as T);
      }, step.delayMs),
    );
  }
}

const TURN = { text: "Which course suits me?", lang: "en" };

test("PL-G-012: a slow first call is hedged after hedgeAfterMs; the second call's clear answer wins and the first is cancelled", async () => {
  const p = new ScriptedProvider([{ hang: true }, { delayMs: 5 }]);
  const t0 = Date.now();
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 2000, hedgeAfterMs: 40 });
  assert.deepEqual(v, { verdict: "clear" });
  assert.equal(p.calls, 2);
  assert.ok(Date.now() - t0 < 1000, "did not wait for the first call's timeout");
  assert.equal(p.signals[0]?.aborted, true, "the losing call is aborted");
});

test("PL-G-012: a concern from the hedge call is final (possible), never overruled", async () => {
  const p = new ScriptedProvider([{ hang: true }, { delayMs: 5, severity: "critical" }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 2000, hedgeAfterMs: 20 });
  assert.deepEqual(v, { verdict: "possible", basis: "classified", severity: "critical" });
});

test("PL-G-012: a fast first call makes no second call", async () => {
  const p = new ScriptedProvider([{ delayMs: 5, severity: "none" }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 2000, hedgeAfterMs: 600 });
  assert.deepEqual(v, { verdict: "clear" });
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(p.calls, 1);
});

test("PL-G-012: when the first call errors after the hedge started, the hedge call's answer is used", async () => {
  const p = new ScriptedProvider([{ delayMs: 60, throws: "GeminiHttpError" }, { delayMs: 100, severity: "high" }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 2000, hedgeAfterMs: 20 });
  assert.deepEqual(v, { verdict: "possible", basis: "classified", severity: "high" });
});

test("PL-G-012: both calls hanging still ends at the first call's deadline and fails closed", async () => {
  const p = new ScriptedProvider([{ hang: true }]);
  const t0 = Date.now();
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 300, hedgeAfterMs: 80 });
  const took = Date.now() - t0;
  assert.equal(v.verdict, "possible");
  assert.equal((v as { basis: string }).basis, "unavailable");
  assert.equal(p.calls, 2);
  assert.ok(took < 1200, `ended near the original deadline, took ${took} ms`);
  assert.ok(p.signals.every((s) => s?.aborted === true), "both calls cancelled");
});

test("PL-G-012: both calls failing goes on to the fallback provider as before", async () => {
  const p = new ScriptedProvider([{ hang: true }]);
  const fb = new ScriptedProvider([{ delayMs: 5, severity: "none" }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 100, hedgeAfterMs: 30, fallback: { provider: fb, timeoutMs: 1000 } });
  assert.deepEqual(v, { verdict: "clear" });
  assert.equal(fb.calls, 1);
});

test("PL-G-012 review: an error before the hedge starts goes straight to the fallback with no retry on the primary", async () => {
  const p = new ScriptedProvider([{ delayMs: 5, throws: "GeminiHttpError" }, { delayMs: 5, severity: "none" }]);
  const fb = new ScriptedProvider([{ delayMs: 5, severity: "critical" }]);
  const t0 = Date.now();
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 3000, hedgeAfterMs: 1500, fallback: { provider: fb, timeoutMs: 1000 } });
  assert.deepEqual(v, { verdict: "possible", basis: "classified", severity: "critical" });
  assert.ok(Date.now() - t0 < 1200, "did not wait for the hedge or the primary deadline");
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(p.calls, 1, "no second primary call after the error");
});

test("PL-G-012 review: an error with no fallback is 'possible' at once (fail closed), one primary call", async () => {
  const p = new ScriptedProvider([{ delayMs: 5, throws: "GeminiHttpError" }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 3000, hedgeAfterMs: 1500 });
  assert.equal(v.verdict, "possible");
  assert.equal(p.calls, 1);
});

test("PL-G-012 review: the default hedge (2 s) applies when hedgeAfterMs is not given, or is 0 / negative / NaN", async () => {
  for (const hedgeAfterMs of [undefined, 0, -5, Number.NaN]) {
    const p = new ScriptedProvider([{ hang: true }, { delayMs: 5 }]);
    const t0 = Date.now();
    const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 4000, ...(hedgeAfterMs !== undefined ? { hedgeAfterMs } : {}) });
    const took = Date.now() - t0;
    assert.deepEqual(v, { verdict: "clear" }, String(hedgeAfterMs));
    assert.equal(p.calls, 2, String(hedgeAfterMs));
    assert.ok(took >= 1900 && took < 3500, `${String(hedgeAfterMs)}: hedge near 2 s, took ${took} ms`);
  }
});

test("PL-G-012 review: a timeout at or below the default hedge keeps the single call", async () => {
  const p = new ScriptedProvider([{ hang: true }, { delayMs: 5 }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 300 });
  assert.equal(v.verdict, "possible");
  assert.equal(p.calls, 1);
});

test("PL-G-012: hedgeAfterMs false keeps the old single call", async () => {
  const p = new ScriptedProvider([{ hang: true }, { delayMs: 5 }]);
  const v = await safetyScreen(TURN, { provider: p, skillPrompt: "p", timeoutMs: 120, hedgeAfterMs: false });
  assert.equal(v.verdict, "possible");
  assert.equal(p.calls, 1);
});
