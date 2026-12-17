Verdict: PASS
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
CHECKED-STATE: `c88e920b8e3a538c279a4749b675d9161259a966`
Base: `2a241494826e3ee6df93023d8cb2af3b69b574dd`

**CHECK-PLAN:** Independent Tier L review of T-077 J8 against B2, B24.6 and the approved guest-pricing plan. All five supplied file hashes matched.

**SCOREBOARD:** 1/1 changed criterion passed. Six focused engine tests and four focused API tests passed.

- All three supported follow-ups returned four existing pricing sources. No invented price, free-counselling claim, registration prompt, history echo or automatic navigation.
- Independent instrumentation recorded zero judge, provider and grounding calls on matching turns. The anonymous counter received only `answered`.
- Unanswered, unrelated and intervening history, tuition, saved-data requests, distress, PathLynks and authenticated controls passed.
- `invite:false` correctly removes the signed-in sentence while retaining all four source records.

**Commands and evidence**

```powershell
git diff --check 2a241494..c88e920b
# exit 0

# packages/engine
node --import tsx --test --test-reporter=tap --test-name-pattern='J8:|F3:|F12 end to end' tests/batch-4dec-d.test.ts
# 6 passed, 0 failed

# apps/api — synthetic temporary gate fixtures held in memory
node --import tsx --input-type=module --test-reporter=tap --test-name-pattern='J8:|unit 3 context:|unit 2 invite-off:' -
# 4 passed, 0 failed
```

The ordinary API runner encountered sandbox `EPERM` at `mkdtemp`. The permission request failed. I reran the unchanged test cases with process-local in-memory fixture storage, preserving gate validation.

**Falsification[B2]:** `node --import tsx --input-type=module -` loaded the original graph using `git show 2a241494:packages/engine/src/student/graph.ts` in memory. Identical synthetic overview and pricing input produced the following results.

| Graph | State | Sources | Judge / provider / grounding |
|---|---|---:|---|
| Candidate | `ok` | 4 | 0 / 0 / 0 |
| Base | `no_sourced_answer` | 0 | 1 / 0 / 1 |
| Restored candidate | `ok` | 4 | 0 / 0 / 0 |

An additional inline-link assertion failed with invitations disabled. Inspection confirmed the intended sign-in sentence filter at `graph.ts:4144`. The contracted four-source assertion passed.

Saved TAP evidence reviewed separately — engine 151/151 and API 55/55, zero failures or skips. No full-suite rerun.

FAILURES: None against J8.
REMAINING: None within the assigned local scope.
LIVE-BROWSER: Hosted retest pending and excluded from this assignment.
ISSUES-WRITTEN: None. No source or Git mutations.

Metrics: start=2026-12-17T14:36:10+05:30 end=2026-12-17T14:39:23+05:30 wall_min=3.22 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=4 check_min=3.22 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
