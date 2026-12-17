Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
CHECKED-STATE: `4c9508186769eb1e558e1a5dc1c6faff3032ebe6`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`

### Blocking finding — T-077, B2/B24

`mcp/university-kb/src/source-kind.ts:216–220` uses a finite verb list to distinguish negative instructions from questions. Unlisted verbs and intervening adverbs bypass that protection.

| Synthetic input | Expected lexical terms | Actual lexical terms | Score change |
|---|---|---|---|
| Please don't email my teacher? | please email teacher | email teacher | 2/3 → 1 |
| Please don't ever tell my teacher? | please ever tell teacher | ever tell teacher | 3/4 → 1 |
| Please don’t publish my transcript? | please publish transcript | publish transcript | 2/3 → 1 |

The base implementation preserves `please` in these cases. The changed implementation admits previously partial evidence through the existing full-match threshold. This violates the explicit imperative-preservation acceptance criterion.

### Independent verification

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
```

8 passed, 0 failed. Includes lexical fallback, unchanged route, contractions, partial scores and consent withdrawal.

```powershell
node --import tsx --test --test-name-pattern="C5 repair: consent|C11 drift: an older|a source with no consent record|withdrawn consent" tests/kb-direct.test.ts
```

2 passed, 0 failed.

Independent reproduction:

```powershell
node --import tsx --input-type=module -e "import {contentWordsQuery as q} from './src/source-kind.ts'; import {lexicalSearchTurns as s} from './src/kb-direct.ts'; for(const end of ['','?']){const t=q('Please don\x27t email my teacher'+end); console.log(t,s(t,[{_id:'t',sessionId:'s',text:'email teacher'}],1)[0].score)}"
```

```text
please email teacher 0.6666666666666666
email teacher 1
```

From `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="one-destination|a hit that names" tests/country-kb-3dec.test.ts
```

3 passed, 0 failed.

Additional in-memory `node --import tsx --input-type=module` probes confirmed five contracted-negative forms at both edges, content-free fallback, embedded subjects and intact `/route`. Synthetic `runStudentTurn` checks returned `ok` for two exact matches and `no_sourced_answer` for a 5/6 partial match. The threshold remains 1.

**Remaining:** Repair negative imperative recognition and add regression cases for unlisted verbs and intervening adverbs. Browser and hosted verification excluded by assignment. No files or ledger entries written.

Metrics: start=2026-12-17T20:27:42+05:30 end=2026-12-17T20:31:15+05:30 wall_min=3.55 agent_min=3.55 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=3.55 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
