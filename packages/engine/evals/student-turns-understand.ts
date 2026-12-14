/**
 * W14 lane A: the model contender. ONE typed model call per turn ("understand"): it is shown {site, role, last turns, text} and the closed
 * id lists, and answers with ids only (intent, readers, page, refersTo, lang) through a zod schema. It writes no reply, no link, no address
 * and no student id, and the prompt never carries one: links and e-mail shapes in the turns are replaced before the call.
 * Offline by default: nothing here runs a model unless `understandContender` is handed a provider (see `providerFromEnv`, behind VC_EVAL_LIVE=1).
 */
import { createProvider, loadTextChainConfig, type LlmProvider } from "@vc/providers";
import {
  PAGE_IDS, READER_IDS, REFERS_TO, UNDERSTAND_PROMPT, UNDERSTAND_SKILL, UNDERSTAND_TIMEOUT_MS, UnderstandOutputSchema, runUnderstand, understandInput,
  type UnderstandOutput,
} from "../src/student/graph.js";
import type { Contender, ContenderInput, Prediction } from "./student-turns.js";

// One copy: the schema, prompt, input cleaning and the call itself live in src/student/graph.ts (W14 understand step). Re-exported for the eval tests.
export { PAGE_IDS, READER_IDS, REFERS_TO, UNDERSTAND_PROMPT, UNDERSTAND_SKILL, UNDERSTAND_TIMEOUT_MS, UnderstandOutputSchema, understandInput, type UnderstandOutput };

export function toPrediction(out: UnderstandOutput, ms: number): Prediction {
  return {
    intent: out.intent,
    record: out.readers[0] ?? "none",
    refersToPresent: out.refersTo !== "none",
    lang: out.lang,
    page: out.page,
    ms,
  };
}

/** One typed call per row, 8 s deadline. A timeout, an error or a refused/unparseable answer counts as wrong and is reported (`timedOut`). */
export function understandContender(provider: LlmProvider, timeoutMs: number = UNDERSTAND_TIMEOUT_MS): Contender {
  return async (input: ContenderInput) => {
    const r = await runUnderstand(provider, input, { timeoutMs });
    if (r.out) return toPrediction(r.out, r.ms);
    const id = r.status === "invalid" ? "__invalid__" : `__${r.status}__`;
    return { intent: id, record: id, ms: r.ms, timedOut: true };
  };
}

/**
 * The provider for a live run: the live student text chain (VC_TEXT_CHAIN, same factory the API calls) unless VC_EVAL_PROVIDER=gemini, which uses
 * GEMINI_API_KEY and VC_EVAL_MODEL (default gemini-2.5-flash, the API's fast-guard model). Reads names from `env`; never prints a value.
 */
export function providerFromEnv(env: Record<string, string | undefined>): LlmProvider {
  if ((env.VC_EVAL_PROVIDER ?? "").trim() === "gemini") {
    const apiKey = (env.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) throw new Error("VC_EVAL_PROVIDER=gemini needs GEMINI_API_KEY");
    return createProvider({ provider: "gemini", model: env.VC_EVAL_MODEL?.trim() || "gemini-2.5-flash", apiKey });
  }
  const chain = loadTextChainConfig(env);
  if (!chain) throw new Error("no VC_TEXT_CHAIN in the environment (or set VC_EVAL_PROVIDER=gemini)");
  return createProvider(chain);
}
