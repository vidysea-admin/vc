# W04 — Independent checker B

**Verdict: PASS**
Cycle checked: 2
Policy-Version: proportional-verification/2026-11-22.19
Tier: L
HEAD: `2a78620469dae9c75dfcf8f878014fb5ca4b45a8`
Base: `123a5869`
Repair: `dc81006d`

## Checked state

Both commits are ancestors of HEAD. All six supplied file hashes and the installed checker protocol hash matched. No active pause. HEAD remained unchanged.

## Commands and results

Executed from `.worktrees/vc-dec17/packages/engine` with `TSX_DISABLE_CACHE=1`.

```powershell
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

```text
tests 42
pass 42
fail 0
cancelled 0
skipped 0
duration_ms 16563.6573
exit 0
```

Independent synthetic graph probes used `node --import tsx --input-type=module -` with in-memory fake providers, KB, privacy judge, safety screen, shadow observer and lead callback.

## Scoreboard

| B2/B24 affected behavior | Result |
|---|---|
| Both Hinglish phrases as current questions | PASS |
| Both phrases as preceding questions | PASS |
| Named Germany topic retained | PASS |
| Rejected, unanswered and ambiguous history excluded | PASS |
| Stored-data, site-help, invalid-mask and timeout handling | PASS |
| Guarded final tools suppressed | PASS |
| No provisional lead or shadow-history leak | PASS |
| Crisis escalation preserved | PASS |

Both `pathlynks-preprod` and `vidysea-dev` were exercised.

**Falsification[B2]** — 52 synthetic scenarios and two positive controls. The controls produced the expected portal-specific career tools and lead callbacks. No forbidden history, answer, lead or guarded tool appeared in the affected scenarios.

The initial probe incorrectly expected ordinary provider activity in four distress cases. A focused rerun confirmed all four returned `escalated` with zero judge, answer-provider, KB, shadow or lead calls, consistent with `graph.ts:5071–5082`.

**Failures:** None within the assigned scope.
**Remaining:** None for this synthetic check. Hosted acceptance remains separate.
**Live-browser:** Excluded by handoff.
**Issues-written:** None. Coordinator records this verdict. No files or Git state modified.

Metrics: start=2026-12-17T12:56:57+05:30 end=2026-12-17T12:59:46+05:30 wall_min=2.82 agent_min=2.82 blocked_min=0 suite_runs=0 repeat_runs=1 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=unavailable check_min=2.82 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
