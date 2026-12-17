Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `13ee5992e3965b7fc3e062875e7a3850365764e2`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`

### Blocking findings

**1. B24 — Rejected context still exposes an older occupation to retrieval.**  
`packages/engine/src/student/graph.ts:5481–5483`

Reproduced on both partners with answered synthetic history.

- Older question — `How much does a data analyst earn in Germany?`
- Rejected immediate question — `What are my saved courses?`
- Current question — `and in India?`
- Actual KB query — `and in India? (about data analyst for studying in India)`
- Expected KB query — `and in India?`

The generic resolver drops `earn` or `make`. The stale-context guard requires a pay keyword alongside the occupation, so it misses this case. The benchmark was withheld, but retrieval still received the stale occupation.

**2. B2 — Complete senior and junior salary questions lose their qualifier on country change.**  
`packages/engine/src/student/graph.ts:5465–5476`

Reproduced on both partners for both seniority levels, using the successful first response as context.

| Previous question | Follow-up | Actual KB query |
|---|---|---|
| What is the salary of a senior data analyst in Germany? | India? | `India?` |
| Same | In India? | `In India?` |
| Same | and in India? | `and in India? (about salary data analyst for studying in India)` |

Expected `What is the salary of a senior data analyst in India?` with no general benchmark. The equivalent junior cases also failed. The `rolePay` expression only accepts the short noun-first form.

### Independent evidence

From `.worktrees/vc-compare17/packages/engine`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts
```

```text
# tests 49
# pass 49
# fail 0
# cancelled 0
# skipped 0
# duration_ms 60097.7465
```

Additional in-memory probes executed using `node --import tsx --input-type=module` with `runStudentTurn`, `fakeKb`, synthetic privacy judges and mock providers.

- General country switches, including bare and preposition-only destinations in both directions, passed on both partners.
- The 88-case boundary matrix returned 76 passes and 12 stale-context failures.
- All 12 complete-question seniority switches failed retrieval preservation. Short-form seniority controls passed.
- Source preservation, signed-in exclusion, counting, negative cases and synthetic contact masking passed.

HEAD and supplied source hashes matched. No source mutations, external calls, hosted verification or full-suite run.

Metrics: start=2026-12-17T19:22:47+05:30 end=2026-12-17T19:27:31+05:30 wall_min=4.73 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=4.73 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=284 mutants=0 defects_unit=2 defects_6c=0
