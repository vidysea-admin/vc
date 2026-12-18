# T-077 — Independent checker A

**Verdict: PASS**  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `6de0ea7604fd8a639ab77a8e942997c54f8194f9`  
Base: `745dafc9613eaa0afceaaa92731b718ed8a31546`

The approved local scope passes. Both guidance paths receive the field-trial instruction and preserve the expected response structure.

## Acceptance evidence

| Check | Result |
|---|---|
| Reversible project, concrete task per field, reason and separate reflection | PASS |
| No assumed experience, unstated interests, equipment or restarted intake | PASS |
| Design/CS and architecture/engineering, two follow-up phrasings | PASS |
| Latest comparison only, previous answers excluded | PASS |
| One guidance call per tested path | PASS |
| Signed-in, privacy, distress and language regressions | PASS |
| Country comparisons and explicit measures | PASS |

Source evidence comes from `lang.ts:933–945,978`, `graph.ts:3656–3664,3895–3902,6954–6959` and `reply-shape.test.ts:319–353`. The diff contains four production lines and 36 test lines. No routing, persistence or provider-call implementation changed.

## Independent execution

From `packages/engine`, Node `v24.13.1`.

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-08:|T-09: both|PL-64|FU-3/FU-4|r39 safety" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**14 passed, 0 failed, 0 skipped.** Duration 18.26 seconds.

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="^bare next steps|^T-12:|^PL-27:|^grounding:|^signed-in:|^privacy (review|re-review)|^a crisis, stress|^fix 1: a guest|^fix 5: the question" tests/reply-shape.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/pl27-reply-lang.test.ts
```

**23 passed, 0 failed, 0 skipped.** Duration 27.18 seconds.

## Proof and falsification

- `git rev-parse HEAD` matched the full candidate SHA. `git diff --check 745dafc9 6de0ea76` was clean.
- `Get-FileHash -Algorithm SHA256` matched all **19/19** entries in `vc-t08-proof18.txt`, including both TAP files. All six supplied source, contract and manifest hashes matched. Both protocol hashes matched.
- Recorded engine TAP contains **209/209** passes. Recorded API TAP contains **60/60** passes. Both have zero failures, skips and cancellations.
- `Falsification[B2]` — all four recorded red cases failed the missing reversible-project instruction assertion. All four recorded green cases and my independent rerun passed. The base source lacks that instruction.
- Downstream `apps/api/src/anonymous.ts:1087–1094,1127–1128,1247` forwards partner context, validates the response including its message and returns it. Recorded API coverage includes SSE/JSON equivalence, privacy and context validation.

## Limitations and release holds

- Mock responses establish instruction delivery and rendering. Generated counselling quality, hosted partner behavior and live scoring remain unverified.
- API fixtures require filesystem writes. I inspected their source and hash-verified TAP evidence without rerunning them. Compiler and contract-validator results remain maker-reported.
- The recorded browser recheck shows rendering at both widths. The design response initially started 514 px and 400 px above the viewport. The architecture case returned `no_sourced_answer` with zero links. I did not independently launch a browser.
- Retain the five existing euro-budget failures and T-12 release hold. This verdict grants no release approval.

**FAILURES:** None within approved scope.  
**ISSUES-WRITTEN:** None. Read-only handoff preserved.

```text
Metrics: start=2026-12-18T10:27:05+05:30 end=2026-12-18T10:29:11+05:30 wall_min=2.1 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=3 check_min=2.1 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
```
