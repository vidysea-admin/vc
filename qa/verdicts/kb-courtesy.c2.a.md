Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `70f1c15ef573a7e46058a06ad495d05c4f7a1c27`  
Base: `7f4083f7b694790e32e4e3472d32047e4f82911c`

### Blocking finding — T-077 imperative preservation

`mcp/university-kb/src/source-kind.ts:217–221` treats an allowlisted noun or pronoun after `do` or `don't` as sufficient evidence of a question. This removes meaningful `please` tokens from instructions and promotes partial matches to full matches.

Independent synthetic comparison against the actual base implementation:

| Input | Base terms | Head terms | Score change |
|---|---|---|---|
| Please do the applications for me? | please applications | applications | 0.50 → 1 |
| Please do students a favour and keep fees low? | please students favour keep fees low | students favour keep fees low | 0.833 → 1 |
| Please don't you dare email my transcript? | please dare email transcript | dare email transcript | 0.75 → 1 |
| Please don’t you ever publish my grades? | please ever publish grades | ever publish grades | 0.75 → 1 |

Each synthetic turn contained exactly the head terms. The unchanged graph threshold of `1.0` admits these newly promoted matches.

### Independent evidence

From `mcp/university-kb`:

```powershell
node --import tsx --test --test-name-pattern="T-077|T-069" tests/kb-direct.test.ts tests/student-port.test.ts
```

8 passed, 0 failed, 0 skipped.

```powershell
node --import tsx --test --test-name-pattern="C5 fail-closed: every hostile row|C5 repair: consent" tests/kb-direct.test.ts
```

2 passed, 0 failed, 0 skipped.

Additional `node --import tsx --input-type=module` synthetic probes compared `contentWordsQuery` against the base extracted with `git show`, then scored matching turns through `lexicalSearchTurns`. Four regressions reproduced above. Contracted negatives, `shall`, ordinary email/publish instructions, embedded courtesy terms and empty-content fallback behaved as expected.

Downstream `runStudentTurn` probe from `packages/engine` using synthetic fixtures:

```text
threshold 1
public universities germany charge tuition 1 ok
public universities germany charge tuition France 0.8333333333333334 no_sourced_answer
```

Original `/route` handling, restricted-source filtering and consent withdrawal passed the focused tests. All seven supplied file hashes matched. No source changes, external calls, delegation or duplicate full suite.

**Remaining:** Preserve ambiguous imperatives and add regression coverage for the four reproductions. Cycle 2 repair cap reached. Coordinator should record the failure and rewrite the repair brief.

Metrics: start=2026-12-17T15:09:00Z end=2026-12-17T15:12:56Z wall_min=3.93 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=unavailable check_min=3.93 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
