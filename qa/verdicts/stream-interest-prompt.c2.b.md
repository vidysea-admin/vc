# T-077 · Independent checker B

Verdict: PASS  
Cycle checked: 2  
Policy: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `8a908e7a9e21fd4f295ef765ebfa1773cffe9b66`  
Base: `5cf4bc9ea7445dc9a64c894f9b550ffc471dee47`

### Independent verification

All seven changed files reviewed. HEAD remained unchanged throughout verification.

From `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-02: explore|T-09: both|T-070|TF-5|PL-64|tool-refresh|^00045 live|PL-34" tests/student-classify.test.ts tests/navigate.test.ts tests/reply-shape.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/pl34-closed-roman.test.ts
```

**35 passed, 0 failed, 0 skipped. Exit 0.** Node v24.13.1, 57.640 seconds.

| Check | Evidence |
|---|---|
| T-02 | Both phrasings passed through grounded and plain guidance. Two activities, no ranking, one interest question and no inferred saved fact. |
| T-09 / PL-64 | Named-stream comparison, measurable comparison instructions and confirmed-fact guidance preserved. |
| B24.10 | Signed-in exploration, direct-answer overrides and intent priority preserved. Draft validation and fallback remain intact at `graph.ts:7582–7589`. |
| Student safety | Language, agency, eligibility, unsourced-figure and memory restrictions preserved. Crisis processing precedes routing at `graph.ts:6046–6047`. |
| 00045 | Original 100 ms assertion passed. Per-token-array cache preserves residence vetoes, repeated-country exclusions, postpositions and bounded traversal. |
| PL-34 | NFKC precedes the Devanagari shortcut. Fixed vocabulary, demonym restrictions and strict guest fallback preserved. |
| Routing | Greeting handling remains restricted to matching service/progress rules. Admission exclusions and comparison priority preserved. |

### Falsification

`node --import tsx --input-type=module` verified the country query before, during and after a synthetic residence disclosure.

```text
["mba germany canada","mba","mba germany canada"]
```

An isolated stale-output copy failed the assertion as expected. Restored output passed. Exit 0. No source mutation.

### Downstream evidence

Independently recomputed SHA-256 using `Get-FileHash` against `D:/vc/.tmp/vc-t02-c2-proof17.txt`. All ten input hashes and both TAP hashes matched.

| Recorded execution | Verified result |
|---|---|
| Engine | 308 passed, 0 failed, 0 skipped |
| API | 60 passed, 0 failed, 0 skipped |
| Compiler | Recorded exit 0 |

All three recorded execution exits were zero. Inspected anonymous and authenticated consumers at `apps/api/src/anonymous.ts:1087` and `apps/api/src/chat.ts:1583`.

Fresh-process logs `vc-t02-cold-final-{1,2,3}.log` recorded **43.169, 44.918 and 45.439 ms**, each below 100 ms.

**Limits:** API and compiler evidence was inspected, not independently rerun. API fixtures require temporary writes. Synthetic responses establish prompt wiring and response handling only. No full suite, live generation, hosted quality, scrolling or deployment verdict.

Metrics: start=2026-12-17T16:50:55Z end=2026-12-17T16:53:34Z wall_min=2.65 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=159 mutants=0 defects_unit=0 defects_6c=0 builder_min=62 check_min=2.65
