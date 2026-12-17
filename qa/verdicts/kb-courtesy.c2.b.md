Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `70f1c15ef573a7e46058a06ad495d05c4f7a1c27`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`  
Tier: L

### Blocking finding — T-077 imperative preservation

`mcp/university-kb/src/source-kind.ts:214–221` still classifies negative instructions beginning with “don't you” and imperative “have” constructions as questions.

Independent synthetic reproduction against the actual lexical scorer:

| Input | Observed lexical query | Expected score | Actual score |
|---|---|---:|---:|
| Please don't you dare email my transcript? | `dare email transcript` | 0.75 | 1 |
| Please have my transcript ready? | `transcript ready` | 0.667 | 1 |
| Please don’t you ever publish my grades? | `ever publish grades` | 0.75 | 1 |

Removing the question mark preserves `please` in the first two cases. Adding it incorrectly promotes partial evidence to a full match at the unchanged threshold (`packages/engine/src/student/graph.ts:1515,7390–7393`).

This violates the manifest's explicit imperative-preservation requirement. No consent bypass or actual data disclosure was observed.

### Independent verification

All seven supplied source hashes matched. The diff contains three files, with production changes confined to `contentWordsQuery`.

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
```

8 passed, 0 failed, 0 skipped. 20.84 seconds.

```powershell
node --import tsx --test --test-name-pattern="C3 tenant: two|C5 repair: consent|C11 drift: an older" tests/kb-direct.test.ts
```

3 passed, 0 failed, 0 skipped. 0.97 seconds.

From `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="a one-destination question|a hit that names|signed-in:" tests/country-kb-3dec.test.ts
```

3 passed, 0 failed, 0 skipped. 12.09 seconds.

Reproduction from `mcp/university-kb`:

```powershell
node --import tsx --input-type=module -e "import {contentWordsQuery as q} from './src/source-kind.ts'; import {lexicalSearchTurns as f} from './src/kb-direct.ts'; for (const s of ['Please don\x27t you dare email my transcript','Please have my transcript ready']) for (const x of [s,s+'?']) console.log(q(x),f(q(x),[{_id:'t',sessionId:'s',text:s}],1)[0].score,f(q(x),[{_id:'t',sessionId:'s',text:s.slice(7)}],1)[0].score)"
```

```text
please dare email transcript 1 0.75
dare email transcript 1 1
please transcript ready 1 0.6666666666666666
transcript ready 1 1
```

Additional synthetic controls confirmed contracted negatives, shall, ordinary do/don't instructions, embedded courtesy terms, Unicode, empty-content fallback, untouched `/route` input and partial score 2/3. The initial Unicode probe encountered PowerShell encoding substitution and was rerun successfully with escaped Unicode.

**Required repair:** Preserve ambiguous imperatives containing explicit “you” and causative “have”, with regression assertions covering both lexical terms and scores. Cycle 2 is exhausted.

No edits, delegation, external calls, hosted checks or duplicate full suite.

Metrics: start=2026-12-17T20:39:16+05:30 end=2026-12-17T20:42:02+05:30 wall_min=2.77 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=unavailable check_min=2.77 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=166 mutants=0 defects_unit=1 defects_6c=0
