Verdict: PASS  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
HEAD: `0d71572d8d8687e7c469548fa6b769536ce783da`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`

**Scope** — T-077, T-17 v_j7a, B2/B24. Both guest partners. All three supplied file hashes matched.

**Independent evidence**

From `.worktrees/vc-compare17/packages/engine`:

```text
node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts
49 passed, 0 failed, 0 skipped, 0 cancelled
```

Three independent in-memory synthetic runs using `node --import tsx --input-type=module -` returned:

```text
matrix 100 0
boundary 54 0
extra 52 0
```

**206/206 synthetic probes passed.**

- Bare and preposition-only country switches retained the occupation and destination in KB queries.
- Rejected immediate turns after earn/make questions excluded stale salary context, including duplicate prior questions.
- Senior and junior full-sentence questions retained their qualifier without receiving the general benchmark.
- Dated sources, anonymous counting, privacy masking, signed-in exclusion, sourced guidance, screening, declines and failure handling passed.

**Failures** — None observed within scope.

**Remaining** — No mandatory assigned checks outstanding. External source verification, hosted acceptance, scrolling and wider regression suites were excluded. No files changed.

Metrics: start=2026-12-17T14:05:08Z end=2026-12-17T14:08:52Z wall_min=3.73 agent_min=3.73 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=unavailable check_min=3.73 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=224 mutants=0 defects_unit=0 defects_6c=0
