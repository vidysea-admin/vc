# T-077 — Independent checker B

**Verdict: FAIL**  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `24c0487d80606d0de27016e470f6c55a59795b12`  
Base: `5cf4bc9ea7445dc9a64c894f9b550ffc471dee47`

## Check plan

Review all six changed files, independently exercise prompt and routing acceptance, falsify the new prompt requirement in memory, trace downstream safety controls and verify recorded execution evidence.

## Blocking finding

**`packages/engine/tests/student-classify.test.ts:1898–1901`** — `00045 live` failed with `AssertionError: chain too slow`.

The test requires `pathlynksTopicQuery` to process a 4,000-character synthetic country comparison in under 100 ms. An independent ten-call measurement exceeded that limit three times, at **101.70, 103.95 and 103.37 ms**.

The measured function at `classify.ts:1345` was unchanged in this diff. Regression attribution remains unproven. The required timing check failed and receives no waiver.

## Independent execution

From `packages/engine`, Node `v24.13.1`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-02: explore|T-09: both|T-070|TF-5|PL-64|tool-refresh|^00045 live" tests/student-classify.test.ts tests/navigate.test.ts tests/reply-shape.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

| Tests | Passed | Failed | Skipped | Exit |
|---:|---:|---:|---:|---:|
| 32 | 31 | 1 | 0 | 1 |

## Acceptance evidence

- **T-02** — Both phrasings and both guidance paths passed. `lang.ts:926–940,968–970` specifies two distinct activities, no premature ranking, no assumed eligibility or aptitude, and one separate interest question. Removing the new clause from in-memory copies of both prompts triggered the expected assertion failures. Original prompts passed again.
- **T-09 and PL-64** — Hinglish stream comparison and relevant saved-fact guidance passed.
- **Routing** — TF-5, T-070 and tool-refresh passed, including timing checks. Inspected same-line comparison matching, greeting-prefix scope, multiline inputs, intent priority and admission recipe prefix equivalence.
- **Student safety** — `graph.ts:6046–6064,6889–6893,7524–7589` retains crisis precedence, stress-related grounding restrictions and separate signed-in exploration validation. Anonymous response validation remains in `apps/api/src/anonymous.ts`.

## Recorded evidence verification

Recomputed all nine input SHA-256 hashes and both TAP hashes against `D:/vc/.tmp/vc-t02-c1-proof17.txt`. All matched. Independently counted sequential TAP results.

| Recorded execution | Passed | Failed | Skipped | Recorded exit |
|---|---:|---:|---:|---:|
| Engine | 305 | 0 | 0 | 0 |
| API | 60 | 0 | 0 | 0 |
| TypeScript | — | — | — | 0 |

The recorded green results do not supersede the independent timing failure. API fixtures require temporary writes, so API execution was verified from saved evidence only. Compiler exit was verified from the proof record. No full suite, hosted generation, browser acceptance or deployment was performed.

**Release remains held pending the timing failure.**

Metrics: start=2026-12-17T22:01:06+05:30 end=2026-12-17T22:04:08+05:30 wall_min=3.03 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=182 mutants=0 defects_unit=1 defects_6c=0
