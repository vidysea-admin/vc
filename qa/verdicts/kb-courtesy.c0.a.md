Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `6a54f6d8b8cdcf677fa2de0e459c2ef50cad4fd6`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`

### Blocking finding — T-077, B2/B24

`mcp/university-kb/src/source-kind.ts:214–217` fails to recognize contracted negative questions. The courtesy word survives lexical normalization and prevents an otherwise exact match.

Independent synthetic reproduction using `createStudentKbPort` and `lexicalSearchTurns` against the turn `tuition free` produced these results.

| Question | Lexical query | Score |
|---|---|---:|
| Isn't tuition free? | `tuition free` | 1 |
| Please, isn't tuition free? | `please tuition free` | ⅔ |
| Isn't tuition free, please? | `tuition free please` | ⅔ |

The graph's unchanged threshold of 1.0 excludes both polite variants (`packages/engine/src/student/graph.ts:1515,7390–7392`).

The existing negative example exercises an embedded contraction after *what*. It misses contracted interrogatives at the question boundary.

**Required repair** — Recognize negated interrogatives while preserving negative imperatives. Add leading and trailing courtesy regression cases against their plain equivalents. Retain the existing threshold.

### Independent evidence

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
# 8 passed, 0 failed, 0 skipped

node --import tsx --test --test-name-pattern="C5 fail-closed: every hostile row" tests/kb-direct.test.ts
# 1 passed, 0 failed, 0 skipped
```

From `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="a one-destination question|a hit that names|signed-in:" tests/country-kb-3dec.test.ts
# 3 passed, 0 failed, 0 skipped

node --import tsx --test --test-name-pattern="^answer_from_kb: .*threshold" tests/student-graph.test.ts
# 3 passed, 0 failed, 0 skipped
```

**Falsification[B2]** — In-memory comparison against `git show 7f4083f7:mcp/university-kb/src/source-kind.ts` confirmed the ordinary polite question improved from ⅔ to 1. Contracted negative variants remain at ⅔ against their plain score of 1.

All 15 selected tests passed. Original `/route` input, fallback, embedded terms, imperative controls, restricted sources, consent withdrawal and partial-match exclusion passed their scoped checks. All seven supplied file hashes matched. HEAD remained unchanged.

Local synthetic evidence only. No external calls, source edits, delegation or deployment.

Metrics: start=2026-12-17T20:17:36+05:30 end=2026-12-17T20:20:26+05:30 wall_min=2.83 agent_min=2.83 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=8 check_min=2.83 policy=proportional-verification/2026-11-22.19
