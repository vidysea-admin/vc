Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `8b150f17a4c5e21d3b710b951918daac5516dda8`  
Base: `6e9e178eb9b7a8a7aad228e7ee6cf29f143a2f0e`

### Blocking findings

Both defects reproduced independently on `vidysea-dev` and `pathlynks-preprod`.

| Finding | Synthetic reproduction | Actual result |
|---|---|---|
| B2 — Unsupported currency format | `graph.ts:6952` — MSc Ireland context, failed KB search, “What about the cost?”, model supplies `77,777EUR` | Invented tuition displayed. Vidysea also counted it as `answered`. The spaced control `77,777 EUR` was suppressed. |
| B2 — Unsupported price after rejected context | `graph.ts:6953` — Earlier Netherlands question, latest Ireland question rejected as `stored_data`, then “What is the price?” | Displayed `Tuition is €77,777 and living costs are €6,666 monthly.` without sources. The control “What is the cost?” suppressed both figures. |

The currency detector requires a word boundary before `EUR`. The question filter excludes `price`. Both conditions can bypass the amount guard.

### Independent evidence

- `git rev-parse HEAD` matched the requested SHA. All three supplied SHA-256 hashes matched.
- `node --import tsx --test --test-reporter=tap tests/understand.test.ts` → **46 passed, 0 failed, 0 skipped**, 74.495 seconds.
- `node --import tsx --input-type=module -` → 44 synthetic graph invocations across two batches. Both blocking cases reproduced with passing controls before and after.
- MSc Ireland, “study for a master's in Ireland”, Netherlands, immediate-topic chronology, supplied official figures, existing grounded answers, privacy canaries, critical screening and screening outages behaved correctly in the tested cases.
- Four authenticated probes retained their original guidance without guest budgets or anonymous accounting.
- `git diff --exit-code HEAD -- src/student/graph.ts tests/understand.test.ts` → exit 0.

Local synthetic verification only. No source mutations, external validation, hosted acceptance or scrolling assessment.

Metrics: start=2026-12-17T12:52:56Z end=2026-12-17T12:56:24Z wall_min=3.47 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=208 mutants=0 defects_unit=2 defects_6c=0 builder_min=69 check_min=3.47
