Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `6a54f6d8b8cdcf677fa2de0e459c2ef50cad4fd6`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`

### Blocking finding — B2/B24 lexical equivalence

`mcp/university-kb/src/source-kind.ts:214–217` excludes contracted negative auxiliaries from question recognition. Adding courtesy words to an explicit negative English question can still eliminate an exact match.

| Synthetic question | Score | Graph `kb-answer` calls |
|---|---:|---:|
| Don't public universities in Germany charge tuition? | 1 | 1 |
| Please, don't public universities in Germany charge tuition? | 5/6 | 0 |
| Doesn't Germany charge tuition? | 1 | 1 |
| Doesn't Germany charge tuition, please? | 3/4 | 0 |

Independently reproduced in both anonymous and authenticated modes with the direct client, synthetic recording, student port and `runStudentTurn`. The unchanged threshold of 1 excludes both polite variants. The mock returned no verified final claims even for controls, so this finding establishes retrieval and graph dispatch behavior only.

### Commands and evidence

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
```

8 passed, 0 failed, 0 skipped.

```powershell
node --import tsx --test --test-name-pattern="C5 fail-closed: every hostile row|C3 tenant: a hostile database" tests/kb-direct.test.ts
```

2 passed, 0 failed, 0 skipped.

Additional in-memory probes using `node --import tsx --input-type=module` verified ordinary courtesy equivalence, embedded subjects, imperative preservation, empty-content fallback, original `/route` query and lexical fallback. Restricted and withdrawn sources returned zero hits. Partial matches remained below threshold.

Falsification using the base implementation extracted through `git show 7f4083f7:mcp/university-kb/src/source-kind.ts` produced HEAD/base/HEAD equivalence results of `true / false / true` for the standard polite question.

**Required repair:** Cover explicit contracted-negative questions at both courtesy boundaries while preserving imperative handling. Add regression assertions for lexical equality and downstream eligibility.

Metrics: start=2026-12-17T20:17:47+05:30 end=2026-12-17T20:21:46+05:30 wall_min=3.98 check_s=239 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutants=1 defects_unit=1 defects_6c=unavailable cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
