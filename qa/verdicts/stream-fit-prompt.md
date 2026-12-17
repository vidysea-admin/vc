Verdict: PASS  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `2fcc3898529e4c5a2ee8c1bb993904ae1fa42c9d`  
Base: `7f023999e3fe5eb0804884455f112b97a5b6baa5`

### Independent evidence

All eight supplied file hashes matched. The base-to-head diff changes only `lang.ts` and `reply-shape.test.ts`. Cycle 1 restores the confirmed-fact instruction at `lang.ts:939`.

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="PL-64|T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**22 passed, 0 failed, 0 skipped.** Duration 5.912 seconds.

- **PL-64** — Confirmed the prior assertion failure in `vc-kb-t09pl64red17.tap`. The repaired test passed independently and verified delivery of the saved facts.
- **T-09** — Both synthetic PathLynks guest requests received the intended question and prompt. Both displayed the supplied Hinglish answer and separate question exactly once.
- **Prompt inspection** — Independent `node --import tsx --input-type=module` assertions passed for all four prompt variants. Distinct reasons, concrete activities, confidence exploration, no inferred low ability, explicit-measure precedence and student agency are present. The saved-fact recommendation exception remains exclusive to general guidance.
- **Downstream** — Inspected `graph.ts:4303–4310,6699–6728,6954–6959,7042–7043,7102–7103,7159–7181` and `anonymous.ts:1087–1096,1127–1128`. Memory filtering, safety checks, question deduplication and API response handling remain unchanged. T-070 routing cases passed. The recorded API TAP contains 60 passing tests, which I did not independently rerun.

### Outstanding timing failure

Compared both `D:/vc/.tmp/vc-t09-class-{baseline,actual}17.tap` files and verified the unchanged classifier test blob using `git rev-parse`.

| TF-5 evidence | Baseline | Candidate |
|---|---:|---:|
| Passed / total | 68/69 | 68/69 |
| 200 repetitions | 2.40 ms | 2.23 ms |
| 600 repetitions | 17.22 ms | 14.79 ms |

Both normalized assertion hashes equal `947b9dee08d8e3c9`. The later cycle 1 TAP records TF-5 passing. **The existing timing failure remains documented and the release hold remains in force. No waiver.**

Scope covers local synthetic prompt delivery and the inspected downstream behavior. No full suite, live model, hosted quality or scrolling assessment was performed.

Metrics: start=2026-12-17T21:13:55+05:30 end=2026-12-17T21:15:15+05:30 wall_min=1.33 agent_min=1.33 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=1.33 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=80 mutants=0 defects_unit=0 defects_6c=0
