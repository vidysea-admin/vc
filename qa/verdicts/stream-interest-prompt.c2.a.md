Verdict: FAIL  
Cycle checked: 2  
Policy: proportional-verification/2026-11-22.19  
SHA: `8a908e7a9e21fd4f295ef765ebfa1773cffe9b66`  
Tier: L — independent checker A

### Blocking finding

`packages/engine/tests/student-classify.test.ts:502` — T-070 U1 timing assertion failed in the requested run.

| Input | Measured |
|---|---:|
| `"hi ".repeat(200) + "x"` | 3.46 ms |
| `"hi ".repeat(600) + "x"` | 24.46 ms |
| Maximum permitted | 20.76 ms |

The isolated rerun passed. The timing failure remains unresolved. Its underlying cause is unconfirmed.

### Independent verification

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-02: explore|T-09: both|T-070|TF-5|PL-64|tool-refresh|^00045 live|PL-34" tests/student-classify.test.ts tests/navigate.test.ts tests/reply-shape.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/pl34-closed-roman.test.ts
```

**35 tests, 34 passed, 1 failed, 0 skipped. Exit 1.**

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="^T-070 U1 .*explore rules stay linear" tests/student-classify.test.ts
```

**1 passed, 0 failed. Exit 0.**

### Source and downstream evidence

- Reviewed all seven changed files against `5cf4bc9e`. The three cycle-2 changes against `24c0487d` preserve the existing thresholds.
- T-02 both phrasings, T-09, PL-64, TF-5, PL-34, navigation and **00045 country-chain** passed independently.
- Both guidance prompts specify two distinct activities, student agency, reply language and one enjoyment question. Confirmed-fact handling and signed-in B24.10 routing remain separate.
- The per-question cache preserves residence vetoes, postposition exceptions, repeated-country exclusions and strict guest fallback. Normalization retains NFKC before the Devanagari guard.
- Inspected greeting handling, admission exclusions and anonymous API response validation at `apps/api/src/anonymous.ts:1087–1128`.

Verified using `Get-FileHash -Algorithm SHA256`, TAP recounts and `git diff --check 5cf4bc9e HEAD`.

| Recorded evidence | Independently reconciled |
|---|---|
| Source and fixture hashes | 10/10 matched |
| TAP hashes | 2/2 matched |
| Engine TAP | 308 passed, 0 failed |
| API TAP | 60 passed, 0 failed |
| Recorded engine/compiler/API exits | 0/0/0 |
| Cold country-chain logs | 43.169, 44.918, 45.439 ms |

API and compiler results were verified from saved evidence. Neither was independently rerun. No full suite, hosted generation, deployment or scrolling assessment was performed. No files were modified.

**Cycle-2 disposition:** Keep T-077 stalled under the repair-cycle cap. The independent timing failure cannot be waived.

Metrics: start=2026-12-17T22:20:45+05:30 end=2026-12-17T22:23:44+05:30 wall_min=2.98 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=1 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=62 check_min=2.98 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=179 mutants=0 defects_unit=1 defects_6c=0
