Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `4c9508186769eb1e558e1a5dc1c6faff3032ebe6`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`  
Tier: L · T-077 · B2/B24

### Blocking findings

1. **Negative instructions lose courtesy terms.** `mcp/university-kb/src/source-kind.ts:217–221` recognizes only a limited set of imperative verbs. `Please don’t email my transcript?` becomes `email transcript` instead of the baseline `please email transcript`. A synthetic turn containing `email transcript` consequently scores **1 instead of 2/3**, crossing the evidence threshold. `Please don’t ever share my grades?` also loses `please`. This violates imperative preservation. No actual disclosure was demonstrated.

2. **Explicit English questions using “shall” miss both courtesy edges.** `source-kind.ts:216` omits `shall` from the auxiliary matcher. The plain question `Shall I apply for a visa?` returns `apply visa` and scores 1. Leading and trailing courtesy variants retain `please` and score 2/3 against identical evidence.

### Independent evidence

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
```

8 passed, 0 failed, 0 skipped. Contracted negatives, embedded terms, empty-content fallback, original `/route` and lexical fallback passed.

Reproduction:

```powershell
node --import tsx --input-type=module -e "import {contentWordsQuery as f} from './src/source-kind.ts';import {lexicalSearchTurns as s} from './src/kb-direct.ts';for(const q of ['Please don’t email my transcript?', 'Please don’t ever share my grades?', 'Shall I apply for a visa?', 'Please, shall I apply for a visa?', 'Shall I apply for a visa, please?']) console.log(q,f(q),s(f(q),[{_id:'t',sessionId:'s',text:'email transcript apply visa ever share grades'}],1)[0].score)"
```

| Observed lexical query | Score |
|---|---:|
| `email transcript` | 1 |
| `ever share grades` | 1 |
| `apply visa` | 1 |
| `please apply visa` | 2/3 |
| `apply visa please` | 2/3 |

Additional in-memory probes via `node --import tsx --input-type=module`:

- Direct client and student port returned 1 for permitted evidence, 5/6 for partial evidence, and zero hits for restricted `whatsapp-batch` and withdrawn consent.
- `packages/engine` synthetic `runStudentTurn` integration confirmed threshold 1, four verified full-match replies and one `no_sourced_answer` at 5/6. An initial malformed fixture was corrected in memory before the successful control run.
- `git diff --exit-code 4c950818 -- mcp/university-kb/src/source-kind.ts mcp/university-kb/tests/kb-direct.test.ts mcp/university-kb/tests/student-port.test.ts packages/engine/src/student/graph.ts` produced no diff.

Local synthetic scope only. No source edits, external calls or full-suite rerun.

Metrics: start=2026-12-17T20:27:29+05:30 end=2026-12-17T20:31:26+05:30 wall_min=3.95 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=237 mutants=0 defects_unit=2 defects_6c=0
