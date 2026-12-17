Verdict: PASS  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `2fcc3898529e4c5a2ee8c1bb993904ae1fa42c9d`  
Base: `7f023999e3fe5eb0804884455f112b97a5b6baa5`

## Independent evidence

All eight supplied source hashes and the pinned checker hash matched. The candidate diff contains two files.

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="PL-64|T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**22 passed, 0 failed, 0 skipped.**

```powershell
node --import tsx --test --test-name-pattern="^JSON path:|^an ask may|^options:|^a crisis, stress|^grounded path:" tests/reply-shape.test.ts
```

**6 passed, 0 failed, 0 skipped.**

## B2/B24 findings

- `lang.ts:926–939,968–969` delivers distinct reasons and activities for each stream, a separate confidence question, explicit protection against inferring low ability, and direct answers for measurable comparisons. Student agency remains explicit.
- PL-64 wording and confirmed-fact delivery passed. The recommendation exception remains exclusive to general guidance. `graph.ts:4303–4311` excludes anonymous memory.
- T-09 exercised both actual synthetic request paths with the original Hinglish question and exactly one displayed follow-up.
- `graph.ts:6699–6728,6954–6960,7159–7183` preserves question separation, deduplication, script checks and safety filtering. Signed-in exploration regression cases passed.
- `apps/api/src/anonymous.ts:1128` preserves the response schema and `chat.ts:1763–1767` avoids appending a second question. Inspected the recorded API TAP showing 60/60 passed. I did not rerun those API tests.

Falsification[B2]: Recorded PL-64 red-before and T-09 red-before assertions were inspected. Both passed independently on the candidate.

## Outstanding release hold

Compared both `D:/vc/.tmp/vc-t09-class-{baseline,actual}17.tap` files directly.

| TF-5 | 200 reps | 600 reps | Result |
|---|---:|---:|---:|
| Baseline | 2.40 ms | 17.22 ms | 68/69 |
| Earlier candidate | 2.23 ms | 14.79 ms | 68/69 |

Both normalized failure hashes match `947b9dee08d8e3c9`. `git rev-parse` and `git hash-object` confirmed identical classifier test blob `90d70db7207a97accfaa4c96d4652849f73729f8` across baseline, candidate and working file.

**TF-5 remains documented and unwaived.** This scoped acceptance establishes local prompt delivery only. Live model adherence, hosted quality and scrolling remain unverified.

Metrics: start=2026-12-17T21:13:58+05:30 end=2026-12-17T21:15:47+05:30 wall_min=1.82 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=1.82 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=109 mutants=0 defects_unit=0 defects_6c=0
