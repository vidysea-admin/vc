Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `8b150f17a4c5e21d3b710b951918daac5516dda8`  
Tier: L

**FAILURES — B2, unsupported euro amounts**

Both partner configurations displayed invented tuition after rejected context and failed KB searches.

| Synthetic amount | Rejected context | Failed search |
|---|---|---|
| `€77,777` | Suppressed | Suppressed |
| `77,777 €` | Displayed | Displayed |
| `77,777€` | Displayed | Displayed |
| `EUR77,777` | Suppressed with no older context | Displayed |
| `77,777EUR` | Suppressed with no older context | Displayed |

**Reproduction.** Ask `What about the cost?` after `Tell me about an MSc in Ireland`, make `fakeKb.search` throw, and return `Tuition is 77,777 € per year.` from the mock provider. Both partners display that unsupported amount. Vidysea additionally records `answered` with `answerBasis: model_knowledge`.

**Cause.** `packages/engine/src/student/graph.ts:6952-6957` misses currency codes adjoining digits. `packages/engine/src/tools/catalog.ts:1470-1474,1884` excludes trailing `€` from money recognition, allowing the sentence through.

**CHECK-PLAN / SCOREBOARD**

- Independent focused rerun passed 46/46, including all seven study-budget tests.
- Both partners returned the correct cited Ireland budget for MSc and “study for a master's” continuations.
- Signed-in isolation, prior-answer privacy, critical screening, grounded-answer preservation and dated budget figures passed the exercised checks.
- Unsupported-price falsification failed. The standard prefixed-euro control remained suppressed before and after the variants.

**Commands and evidence**

- `git rev-parse HEAD` → exact SHA above. All three supplied file hashes matched.
- From `packages/engine`, `node --import tsx --test --test-reporter=tap tests/understand.test.ts` → 46 passed, 0 failed, 0 skipped, exit 0.
- `node --import tsx --input-type=module -` → two independent inline synthetic probe batches exercising `runStudentTurn`, 44 calls total. The second batch reproduced 12 unsupported-price responses across 24 calls.

**REMAINING:** Repair and independently recheck the unsupported-price cases.  
**LIVE-BROWSER:** Outside this handoff. No hosted acceptance claim.  
**ISSUES-WRITTEN:** None. Coordinator records this verdict.

Metrics: start=2026-12-17T18:22:40+05:30 end=2026-12-17T18:26:30+05:30 wall_min=3.83 agent_min=3.83 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=69 check_min=3.83 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
