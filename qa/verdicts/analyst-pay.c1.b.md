Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
HEAD: `13ee5992e3965b7fc3e062875e7a3850365764e2`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`

### Failures

1. **Stale occupation reaches KB after rejection.** `packages/engine/src/student/graph.ts:5481–5483` requires a pay keyword in the resolved query. On both partners, an older “How much does a data analyst earn in Germany?” followed by a `stored_data` rejection of the immediate question and then “and in India?” produces `and in India? (about data analyst for studying in India)`. The general benchmark is withheld, but the stale occupation survives.

2. **Full-sentence seniority is lost.** `graph.ts:5465–5476` recognises only the abbreviated senior/junior salary pattern. Following “What is the salary of a senior data analyst in Germany?” with “India?” searches only `India?`. “and in India?” produces `and in India? (about salary data analyst for studying in India)`. Junior earnings questions exhibit the same loss. Both partners reproduced this with unchanged privacy masks and zero identifier spans.

### Independent evidence

From `.worktrees/vc-compare17/packages/engine`:

`node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts`

**49 passed, 0 failed, 0 skipped.**

`node --import tsx --input-type=module -` with in-memory synthetic `runStudentTurn`, fake KB, privacy judge and provider fixtures:

| Check | Passed |
|---|---:|
| Eligible country switches, sources and counters | 30/30 |
| Rejected or unusable immediate context | 116/120 |
| Masking, failures, declines, signed-in and sourced answers | 10/10 |
| Excluded questions | 12/12 |
| Abbreviated senior/junior switches | 12/12 |
| Full-sentence senior/junior qualifier retention | 0/16 |

All supplied source hashes and the checker protocol hash matched. No source changes, external calls, hosted checks or full-suite runs. Source facts assessed against supplied evidence only.

Metrics: start=2026-12-17T19:23:06+05:30 end=2026-12-17T19:27:03+05:30 wall_min=3.95 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
