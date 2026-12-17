# T-077 — Independent checker A

Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `24c0487d80606d0de27016e470f6c55a59795b12`  
Base: `5cf4bc9ea7445dc9a64c894f9b550ffc471dee47`

## Blocking finding

`packages/engine/tests/student-classify.test.ts:1901` failed twice with `AssertionError: chain too slow`.

The test requires `pathlynksTopicQuery()` to process its 4,000-character synthetic country chain in under 100 ms. An independent five-call probe measured **238.23, 86.49, 78.42, 80.57 and 78.41 ms**.

The timed function at `classify.ts:1345` is unchanged in this diff. Regression attribution remains unproven. The failure cannot be waived.

## Independent checks

From `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-02: explore|T-09: both|T-070|TF-5|PL-64|tool-refresh|^00045 live" tests/student-classify.test.ts tests/navigate.test.ts tests/reply-shape.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**32 tests, 31 passed, 1 failed, 0 skipped. Exit 1.**

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="^00045 live" tests/student-classify.test.ts
```

**1 test, 0 passed, 1 failed, 0 skipped. Exit 1.**

## Source and downstream review

| Area | Evidence |
|---|---|
| T-02 | Both phrasings succeeded through grounded and model-only synthetic paths. Instructions require two activities, no ranking, no assumed ability or eligibility, and one interest question. |
| T-09 and PL-64 | Existing stream-fit guidance, measurable comparisons and relevant confirmed-fact selection remain intact. |
| Classifier | Reviewed shared greeting scope, intent priority, repeated comparisons and multiline boundaries. TF-5 and T-070 checks succeeded. |
| Navigation | Admission lookaheads reuse the consuming expressions. Destination, authentication and exclusion checks succeeded. |
| Safety and language | Reviewed `graph.ts:6954–6959` and `7527–7533`. Existing guarded follow-ups and authenticated-only exploration remain in place. |

All six changed files were inspected.

## Evidence verification

Recomputed SHA-256 using `Get-FileHash` against `D:/vc/.tmp/vc-t02-c1-proof17.txt`. All nine source/test inputs and both TAP files matched. Independently counted TAP results using `Select-String`.

| Recorded evidence | Verified result |
|---|---|
| Engine TAP | 305 passed, 0 failed, 0 skipped |
| API TAP | 60 passed, 0 failed, 0 skipped |
| Proof exit records | Engine 0, compiler 0, API 0 |

The recorded successful run does not supersede the independent failure.

**Evidence limits:** API fixtures require temporary writes, so API tests were not independently rerun. Compiler exit was verified from the proof only. No full suite, hosted generation, browser acceptance or production verification. No files changed.

**Remaining:** Resolve the reproducible timing failure and independently recheck the affected criterion.

Metrics: start=2026-12-17T22:01:03+05:30 end=2026-12-17T22:04:09+05:30 wall_min=3.1 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=1 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=43 check_min=3.1 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
