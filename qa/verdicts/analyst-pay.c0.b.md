Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `e083bcb86319ad9e2d223ad286fc1419ddbb36c0`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`

### Blocking finding — B2/B24, T-17 v_j7a

Country-only salary switches lose the occupation on both partner configurations.

Independent synthetic reproduction using the graph’s own preceding sourced answer, an unchanged general privacy verdict, successful empty KB and valid model guidance:

| Follow-up | KB query | Result |
|---|---|---|
| What about India? | What is the salary of a data analyst in India? | `ok`, `web`, `answered` |
| India? | India? | `no_sourced_answer`, `model_knowledge`, `no_answer` |
| In India? | In India? | `no_sourced_answer`, `model_knowledge`, `no_answer` |
| Germany? | Germany? | `no_sourced_answer`, `model_knowledge`, `no_answer` |
| In Germany? | In Germany? | `no_sourced_answer`, `model_knowledge`, `no_answer` |

**8/8 bare or preposition-only switches failed** across both directions and partners. All eight surrounding “What about” controls succeeded.

`packages/engine/src/student/graph.ts:5461–5465` recognizes these country forms but requires an existing resolver rewrite ending in `for studying in …`. Bare forms remain unchanged, preventing the salary rewrite. This violates `qa/manifests/analyst-pay.md:23`.

Repair within the existing privacy and adjacency guards. Add both directions and both bare forms to the regression tests.

### Independent evidence

- `git rev-parse HEAD HEAD^` — exact requested commits. All three supplied SHA-256 file hashes matched.
- `packages/engine> node --import tsx --test --test-reporter=tap tests/understand.test.ts` — 49 passed, 0 failed, 0 skipped, 84.789 seconds.
- `packages/engine> node --import tsx --input-type=module -` — independent in-memory synthetic probes reproduced the finding. Direct sourced benchmarks, explicit switches, affirmative source preservation, signed-in exclusion, masked and stale-context exclusions, negative specificity cases and text-free counting behaved as expected. No private-answer sentinel surfaced.
- Falsification used changed synthetic follow-up inputs with successful controls before and after. No source mutations, external verification, hosted checks or duplicate full suite.

Metrics: wall_min=~4 check_s=~250 builder_min=8 check_min=~4 suite_runs=0 repeat_runs=0 mutants=0 defects_unit=1 defects_6c=unknown cycle=0 resumes=0 blocked_min=0 tokens=unknown policy=proportional-verification/2026-11-22.19
