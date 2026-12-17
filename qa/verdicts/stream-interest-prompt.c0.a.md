# T-077 — Independent checker A

Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `7a1472464f751dcaff3fa19c965e6c95969fc74a`  
Base: `5cf4bc9ea7445dc9a64c894f9b550ffc471dee47`

**Release remains held.** The prompt change satisfies the inspected functional requirements. Independent verification reproduced an unresolved timing failure and could not complete downstream API verification.

## Findings

| Check | Evidence |
|---|---|
| T-02 original and paraphrase | Both passed grounded and model-only paths |
| Student agency | `lang.ts:927` explicitly prohibits ranking, assumed aptitude, eligibility, availability and invented saved facts |
| Reflection and delivery | Both synthetic answers delivered two distinct activities and one separate reflection |
| T-09, PL-64, explicit comparisons | All selected functional checks passed |
| B24.10 | Both authenticated synthetic questions independently routed to `student-explore`, with three options and exactly one question |
| Safety and language | 46/46 additional checks passed |
| Scope | Two changed files, no classifier, persistence, provider-call or API changes |

### Unresolved timing failure

`packages/engine/tests/student-classify.test.ts:480` failed independently on `"hi "+"!"` with 8.88 ms at 200 repetitions and 54.73 ms at 600 repetitions, exceeding the 53.28 ms threshold.

Recorded evidence under `D:/vc/.tmp/` confirms existing timing instability.

| Evidence | Result |
|---|---|
| `vc-t02-focusbase17.tap` | 21 passed, T-070 failed on `"hi "+"x"` |
| `vc-t02-focus17.tap` | 23 passed, T-070 failed on `"hi "+"!"` |
| `vc-t02-focusnew17.tap` | 24 passed |
| `vc-t02-classbase17.tap` | 68 passed, TF-5 failed |
| `vc-t02-class17.tap` | 68 passed, TF-5 failed |
| `vc-t02-engine17.tap`, `vc-t02-repeat17.tap` | 245 passed, TF-5 failed twice |

The baseline supports a pre-existing timing problem. Its different T-070 failure input prevents an exact failure match. No waiver applied.

### Downstream verification

Independent API execution returned 10 passed and 50 failed. Two targeted reproductions confirmed `EPERM` creating temporary gate fixtures at `apps/api/tests/anonymous-fixtures.ts:47`. The escalation approval request failed.

Recorded `vc-t02-api17.tap` shows 60/60 passing. Independent downstream acceptance remains unverified.

## Commands executed

From `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="T-02: explore|PL-64|T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**23 passed, 1 failed, 0 skipped.**

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/grounding-stress-skip.test.ts tests/pl27-reply-lang.test.ts tests/followup-signedin-7dec.test.ts tests/pl03-guest-list-followup.test.ts
```

**46 passed, 0 failed, 0 skipped.**

From `apps/api`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts
```

**10 passed, 50 failed, 0 skipped.**

Falsification[B2]: Inspected `vc-t02-red17.tap`. All three golden tests failed on the missing stream-interest instruction. `vc-t02-green17.tap` and independent execution confirmed all three subsequently passed.

No new product defect attributable to the prompt diff was established. Synthetic providers demonstrate prompt delivery and response handling only. Live generation, hosted quality and scrolling remain outside this verdict.

Metrics: start=2026-12-17T21:36:12+05:30 end=2026-12-17T21:40:54+05:30 wall_min=4.7 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=17 check_min=4.7 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
