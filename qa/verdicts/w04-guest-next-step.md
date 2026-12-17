# W04 — Independent checker A

**Verdict: PASS**
Cycle checked: 2
Policy-Version: proportional-verification/2026-11-22.19
Tier: L
HEAD: `2a78620469dae9c75dfcf8f878014fb5ca4b45a8`
Base: `123a5869`
Repair: `dc81006d`

### Findings

No blocking findings within the requested scope.

| Acceptance check | Result |
|---|---|
| Both Hinglish phrases as current and previous turns | PASS |
| Germany named-topic retention on both portals | PASS |
| Rejected, unanswered and older history exclusion | PASS |
| Guarded final tool suppression | PASS |
| Provisional lead suppression | PASS |
| Shadow history isolation | PASS |
| Qualified next-step questions remain independent | PASS |

### Commands and evidence

From `.worktrees/vc-dec17/packages/engine`:

```powershell
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

Exit 0. **42 passed, 0 failed, 0 skipped** in 17.53 seconds.

Independent synthetic graph probes using `node --import tsx --input-type=module -` with fake providers and KB:

- 60 scenarios across both portals, 0 failures.
- 52 shadow calls, all restricted to the current question.
- Zero provisional leads.
- 16 permitted tool-bearing responses.
- Two qualified-question controls passed.
- B2 falsification passed GREEN → RED → GREEN by removing and restoring an intervening step in synthetic input.

The initial probe incorrectly expected shadow calls after stored-data verdicts and provider calls during distress escalation. Corrected those expectations against the implementation and reran successfully.

```powershell
node D:/ai_os/.claude/skills/maker/tools/tick.mjs --route 123a5869..2a786204 --root .
```

Returned `floor=L`, `dual=true`, triggered by student data. The installed Codex tick adapter rejected `--route`, so the shared tick implementation supplied the classification.

All six supplied source hashes and both protocol hashes matched. Final HEAD remained unchanged and the scoped Git diff exited 0.

**Scope:** Local synthetic verification only. No source mutations, other verdict access, external calls, hosted verification or deployment. This verdict covers checker A only.

Metrics: start=2026-12-17T12:56:54+05:30 end=2026-12-17T13:00:01+05:30 wall_min=3.12 agent_min=3.12 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=unavailable check_min=3.12 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=187 mutants=0 defects_unit=0 defects_6c=0
