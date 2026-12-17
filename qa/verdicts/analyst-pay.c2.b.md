Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `0d71572d8d8687e7c469548fa6b769536ce783da`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`  
Scope: T-077, B2/B24, T-17 v_j7a, independent checker B

### Blocking finding — stale salary context reaches KB

`packages/engine/src/student/graph.ts:5459–5462` checks the already-masked context for `data analyst`. Partial masking removes that match, allowing the generic resolver to reuse an older salary topic after the immediate turn was rejected.

Reproduced independently on both partners with these synthetic inputs.

| Turn | Question | Judge result |
|---|---|---|
| Older | What is the salary of a data analyst in India? | `general`, analyst replaced with `[NAME]` |
| Immediate | What is the salary of a data analyst in Germany? | `stored_data` |
| Current | and in Germany? | `general`, unchanged |

Expected KB query: `and in Germany?`

Actual KB query: `and in Germany? (about salary data for studying in Germany)`

Both responses returned `no_sourced_answer`. The benchmark remained suppressed, but the stale retrieval violates the immediate-context requirement. No disclosure of the masked identifier was observed.

### Independent execution evidence

From `.worktrees/vc-compare17/packages/engine`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts
```

**49 passed, 0 failed, 0 skipped.** Duration 55.344 seconds.

Synthetic `node --import tsx --input-type=module -` probes using `runStudentTurn`, `fakeKb`, fake judges and mock providers produced these results.

| Check | Passed |
|---|---:|
| Direct sourced benchmarks and counting | 4/4 |
| Country switches, including bare destinations and prepositions | 24/24 |
| Full-sentence senior/junior retrieval with benchmark excluded | 48/48 |
| Rejected immediate turn after earn/make | 48/48 |
| Partial masking and context isolation | 18/24 |
| Specific, personal and compound exclusions | 12/12 |
| Signed-in exclusion | 2/2 |
| Existing sourced guidance preserved | 2/2 |

Additional 32-case controlled probe produced eight failures, including four with a rejected immediate turn following partially masked older context.

Minimal independent reproduction logged:

```text
JUDGE general and in Germany?
JUDGE general What is the salary of a data [NAME] in India?
JUDGE stored_data What is the salary of a data analyst in Germany?
RESULT vidysea-dev and in Germany? (about salary data for studying in Germany) no_sourced_answer
RESULT pathlynks-preprod and in Germany? (about salary data for studying in Germany) no_sourced_answer
node exit 1
```

`git rev-parse HEAD` reconfirmed the requested SHA after reproduction. All three supplied source hashes matched.

**Disposition:** Cycle 2 exhausted. Retain the failing fixture for coordinator escalation. No source edits, external calls, deployment, full-suite rerun or hosted acceptance claim. Salary-source facts were checked against the supplied evidence only.

Metrics: start=2026-12-17T19:35:19+05:30 end=2026-12-17T19:38:39+05:30 wall_min=3.33 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=41 check_min=3.33 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=200 mutants=0 defects_unit=1 defects_6c=0
