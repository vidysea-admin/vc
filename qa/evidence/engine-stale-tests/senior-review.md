# Senior engineering review, T-074 engine stale tests

Saved by the maker from the reviewer's hand-back on 2026-11-22. The table, findings and answers are the reviewer's words; the last section is the maker's.
Reviewer: a fresh `senior-software-engineer` agent (Sonnet), read-only. It ran no test and no typecheck. It ran two small Node scripts that rebuild the async-stack shape, to check one claim about the leaf test. It did not read qa/manifests, qa/verdicts, qa/evidence, qa/briefs or docs/features.
Head reviewed: 8d9a41b4 plus a7f0e3de (range 90930699..HEAD).

## Verdict: Warning

No block. Two cheap tightenings are worth doing before merge.

`--stat` over the range shows no product file changed. Only the two test files, the contract amendment line, plan, evidence, verdict and stage-log files changed. The head commit a7f0e3de adds one test: a bare `graph.invoke` with no `startScribe` must reject with `ProviderAuthorizationRefusedError`, with 0 provider calls, 0 facts and 0 claims. That test is sound. The harness has a tenant, so the refusal comes from the missing invocation authority at `graph.ts:140`, not from the tenant check at `graph.ts:133`.

## Test by test

| Test | Result | Why |
|---|---|---|
| T-045 abort during held leaf preflight (`b18-suppression-outcome.test.ts:425`) | same, slightly stronger | It still holds the first leaf authorization read and asserts 0 provider calls and 0 facts. It now also asserts that the run ends in an error and that the held point was reached. |
| T-045 abort during empty-context release read (`:622`) | same | Same trigger and assertions as before. The hold is now keyed on `calls.length >= 2` instead of a read count. For an empty context the 2 calls are extraction and summary generation. The first read after them is the first `authorizeRelease` at `nodes.ts:1368`. |
| Abort during held summary generation (loop, `:793`) | same | The hold is keyed on skill and task, and the call-count assertions are unchanged. |
| Abort during held summary verification (loop, `:793`) | same | Same as the generation case. |
| Nested second graph (`scribe-per-fact.test.ts:662`) | proves something different | The refusal is now `ProviderAuthorizationRefusedError` from the binding check at `graph.ts:143`, which matches the contract (d). If that check were removed, the old `ApprovalResponseError` would appear and the test would fail. |
| Config forgery (`scribe-per-fact.test.ts:719`) | proves something different, and less | It now proves a forged config value cannot override a real actor. It no longer proves that forged config with no actor writes nothing. |

## Findings

1. Fix before merge. `scribe-per-fact.test.ts:722-724`. Nothing asserts that the forging wrapper actually ran. If `resumeScribe` stopped calling `graph.invoke` as a property, the test would pass with no forgery applied. Fix: count wrapper calls and assert at least 1. Better, capture the config and assert `counsellorId === "FORGED_CONFIG"` reached `invoke`.
2. Later. `scribe-per-fact.test.ts:662-677`. The nested-graph test is now refused earlier, at `graph.ts:143`, so the trusted-actor binding at `graph.ts:228-230` is no longer reached by any test in these two files. Other test files were not checked. A regression that weakened only that second check would be missed. The nested test also never asserts claim state, although `resumeUnderDeadline` takes a claim before the invoke. Fix: add `claims(h).length === 0`, or assert the claim equals the winner's, and say so in the test.
3. Later. `b18-suppression-outcome.test.ts:441`. The hold is found by `new Error().stack.includes("preflight")`. That relies on V8 naming the async frame `Object.preflight` and on that frame sitting within the 10-frame stack limit. The reviewer's simulation, which included `Promise.race`, showed the name surviving. A mismatch fails loudly at `assert.ok(entered)` rather than passing silently. Safer fix: wrap `h.provider.generate` and hold inside its `preflight`, as the loop tests do.
4. Later. `b18-suppression-outcome.test.ts:630` has a comment saying "then its verification". An empty context makes no verification call, so the comment is misleading. Fix the wording.
5. Later. None of the abort tests asserts the error name is `AbortError`. A refusal would pass as an abort. The old tests had the same gap.

## Answers

- Wrapper exercising the product. The abort wrapper only merges the caller signal with the writer-deadline signal. It does not supply authority, which still comes from `startScribe`'s `sessionInvocation` store at `graph.ts:683`. So the authority path is the product's. The abort is injected by the test, as the contract bar (a) requires.
- Held reads and deadlock. Every hold has an `assert.ok(entered)` guard placed before the release. A hold that is never reached therefore fails rather than passing, and `ready` or `observed` always settles. No deadlock found.
- Weakened or hidden assertions. No assertion is wrapped in a swallowing try/catch, and no `skip`, `todo`, `only` or timeout change was added.
- Flake risk. There are no sleeps. Abort timing is deterministic, with one `setImmediate` flush. Every `run` has a rejection handler, so no unhandled rejections were found.
- Test hygiene. The `callerAbortSignal` helper has no existing equivalent in the fixtures and does not clash with anything.

## Not looked at (reviewer)

Other test files, in case they cover the `graph.ts:228` check; the qa manifests, verdicts, evidence and briefs and docs/features (as instructed); test results, since none were run.

## Maker's disposition (not the reviewer's words)

- Repair before the check, in `scribe-per-fact.test.ts` only: finding 1 (assert the forged value reached `invoke`), and the claim-state assertion of finding 2 if it holds with no product change.
- `b18-suppression-outcome.test.ts` is left untouched in this round, so its recorded runs and mutants stay valid for the same file contents. That is why findings 3, 4 and 5 are recorded as later items, with the rest of finding 2.
- The builder records, with file and line, whether any other engine test reaches the binding check at `graph.ts:228-230`.
