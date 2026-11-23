# Verdict - engine-stale-tests (Mode A, cycle 0, tier L, one checker)
Cycle checked: 0
Date: 2026-11-23. Bound to D:/vc/.worktrees/engine-stale-tests. Head 46e1ad97 (code head bfde391c; base 90930699 = merge-base with integrate/vc-22nov). Policy-Version: proportional-verification/2026-11-22.19.

## Check plan (step 0)
- Diff: two test files (packages/engine/tests/b18-suppression-outcome.test.ts, scribe-per-fact.test.ts) plus docs/qa/TASKS; no product code (graph.ts blob 9c72b037... unchanged). Route recomputed: tick.mjs --route 90930699..HEAD -> floor L, dual false (protected test change). Tier L confirmed, not raised, no dual trigger.
- No UI surface, no external data, no prompt/LLM change: persona walk, Mode D, auditors skipped. One check type (tests plus falsification), shared test lock: SERIAL: no fan-out, all runs in one lock call (11:15:48-11:19:14).
- Selection review (.13-8, non-Python): git grep of graph.invoke( in both files finds only the intended bare invoke in the new T-062 test; no unrepaired sibling. The python candidate tool does not apply to this TS repo (exit 2).

## Criteria (contract B2, B3, B18, B23.3 read in the contract file)
- B2 MET. Step 3: per-fact 48/48 pass. Falsify c (graph.ts:229 takes actor from configurable) -> forged-config test red with ApprovalResponseError (winning decision metadata differs); green before in the copy. Hostile probe: forged config as casing, blank actor, nested key and forged winner key all inert (4/4 green, real-actor stored, no FORGED_CONFIG in any fact or claim).
- B3 MET. Falsify d1 (single hunk, graph.ts:143 binding comparison -> false) -> nested-graph test red; the node check then raises ApprovalResponseError, so the test pins the guard refusal named in its assertion. 0-facts and one-claim (outer actor) assertions read in the diff.
- B18 MET. Step 3: b18 126 tests, 81 pass, 0 fail, 0 cancelled, 45 skipped (base 45 per manifest; the diff adds no skip/todo/only). Falsify b1 (abort removed from the leaf test) red; I also removed the abort from the other three (b2 release read, b3 generation and verification): all red. Held read is chosen by call site (stack has preflight with 0 provider calls; first consent read after 2 provider calls; provider.generate preflight wrapper), not by an ordinal.
- B23.3 MET. Falsify e (graph.ts:139 guard accepts a missing store) -> the new T-062 test red (Missing expected rejection), green before. a1 red 1 of 4 (unhandled AbortError side effect), a2 4 of 4 green: reproduced.
- Typecheck: pnpm run typecheck exit 0.
- Diff scope (4c): 12 files, all in What changed; nothing deleted beyond the two CHANGED rows. Assertions in the forged-config test were replaced by stronger positive ones (real actor stored, claim carries real actor, no FORGED_CONFIG); nested test keeps 0 facts, narrows the error to a name check and adds the claim assertions. b18 assertions all kept, two added (entered, error outcome). No weakening found.

## Rulings asked by the manifest
1. C5(e): MET in substance. No existing test covers the missing-store guard (builder-recorded 361-test survival, not re-run by me); the new T-062 test is green unmutated and red under the bypass. A new test adds coverage and weakens nothing, so "existing" is a wording gap (low row ISS-engine-stale-tests-3), not a FAIL.
2. Row (a): the tests meet C5(a). a1 does go red. a2 stays green because the node layer enforces the abort, so the outcome the tests claim (0 provider calls after abort, an error result) still holds: an outcome-equivalent mutant, not a missed defect. Single-layer gap filed low (ISS-engine-stale-tests-1). Manifest a3 (five hunks) was not run: inadmissible form; unreproduced.
3. The 200 ms ISS-t-018-rev-2 test: not in the six, test and graph.ts unchanged since base; it passed in my one whole-file run (48/48). No timing claim by this unit that needs more runs (policy repeat rule: causal explanation is the load; accepted).

CAPABILITY-COVERAGE: 7/9 rows reproduced (c, d as d1, e, b, a1, a2, plus b2 b3 extras); a3 and the E2-claims row not reproduced (a3 five hunks, E2 has no mutant: builder-enumerated debt, mitigated by d1 and the E1 check in c).
Falsification floor met: B2 c, B3 d1, B18 b1, B23.3 e, each green-before in its own copy, red-after with the named assertion, bound tree untouched (git status clean).
full-suite trigger: none (test-only diff, no config/conftest/fixture change).

VERDICT: PASS
SCOREBOARD: 4/4 criteria met, 0/0 invariants
TIER: L (protected test change, tick.mjs --route floor L; no raise, no product-code defect)
FAILURES: none
CAPABILITY-COVERAGE: 6 rows reproduced by me plus b2/b3 extras; 3 unreproduced as enumerated debt (a3, E1 wrapper edit covered by step 3, E2 claims)
LIVE-BROWSER: not-applicable (test files only)
ISSUES-WRITTEN: ISS-engine-stale-tests-1, -2, -3, -4 (all low)
EXECUTOR: one Sonnet build agent (checker: claude-sonnet-subagent)
EXPLANATION: The six repaired tests now exercise the D-144 guard through its public entry and each goes red under its own bypass in a clean copy (assertion fired is the one the test is named for). Row a2 and the unreproduced a3 are recorded debt, not a missing outcome. Evidence: qa/evidence/engine-stale-tests/checker-cycle0.md. Leftovers: D:/_chk_engine_stale_tests/ (copies r-*, dry, dry2, dry3, logs, scripts).
Metrics: start=2026-11-23T11:05:50+05:30 end=2026-11-23T11:21:09+05:30 wall_min=15 agent_min=unavailable blocked_min=1 suite_runs=0 repeat_runs=0 mutations=8 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=900 mutants=2 defects_unit=0 defects_6c=0
