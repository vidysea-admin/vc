# T-077 — Independent checker B

Verdict: FAIL  
Cycle checked: 0  
Policy: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `7a1472464f751dcaff3fa19c965e6c95969fc74a`  
Base: `5cf4bc9ea7445dc9a64c894f9b550ffc471dee47`

**The prompt change meets the inspected T-02 requirements. The verification gate remains open because the required timing assertion failed independently.** No new prompt-specific defect was established.

## Acceptance evidence

| Check | Result |
|---|---|
| T-02 original and paraphrase | Both passed through grounded and model-only requests |
| Student agency | Two possible streams, distinct activities, no ranking or assumed aptitude, eligibility or availability |
| Reflection and memory | Separate reflection question in the reply language, with explicit protection against invented saved facts |
| T-09, PL-64, explicit comparisons | Passed |
| B24.10 signed-in exploration | 28/28 passed |
| Safety, privacy, language and follow-ups | 148/148 passed |
| Downstream API | Recorded 60/60. Independent rerun blocked by temporary-directory permissions |

The shared instruction at `packages/engine/src/student/lang.ts:927` reaches both prompts at lines 938 and 969. The graph retains its existing question guards, signed-in routing and provider call structure. The candidate changes one production prompt line and its regression tests.

## Blocking evidence

`packages/engine/tests/student-classify.test.ts:480` failed the required T-070 linearity assertion.

- Independent candidate run returned **23 passed, 1 failed, 0 skipped**. The `"hi "+"!"` case measured 5.40 ms and 32.78 ms against a sixfold limit.
- `vc-t02-focusbase17.tap` records the same test failing on baseline with `"hi "+"x"`, measuring 1.87 ms and 21.58 ms.
- `vc-t02-classbase17.tap` and `vc-t02-class17.tap` also reproduce TF-5 on both revisions. The recorded affected runs each returned 245/246.
- The classifier and its timing tests are unchanged. This supports a pre-existing timing problem, without establishing an identical failure signature or granting a waiver.

## Falsification and downstream

`D:/vc/.tmp/vc-t02-red17.tap` contains three genuine missing-instruction assertion failures. The corresponding green log contains three passes. Independent read-only comparison of the prompt requirement against candidate → base → candidate returned `True → False → True`.

The API rerun encountered `EPERM` at `apps/api/tests/anonymous-fixtures.ts:47` while creating temporary fixtures. The escalation request failed. The recorded API evidence was inspected, but independent API execution remains unconfirmed.

## Commands executed

From `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="T-02: explore|PL-64|T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/fix-13dec-signedin-followup-facts.test.ts

node --import tsx --test --test-reporter=tap --test-name-pattern="T-070 U2" tests/student-graph.test.ts

node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/pl03-guest-list-followup.test.ts
```

From `apps/api`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts
```

Focused check took 14.43 seconds, signed-in exploration 22.84 seconds, safety checks 76.75 seconds and the restricted API attempt 29.26 seconds.

Synthetic evidence only. No live generation, hosted quality, scrolling or deployment assessment. No source or Git mutations.

Metrics: start=2026-12-17T21:36:24+05:30 end=2026-12-17T21:40:37+05:30 wall_min=4.22 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=253 mutants=0 defects_unit=1 defects_6c=0
