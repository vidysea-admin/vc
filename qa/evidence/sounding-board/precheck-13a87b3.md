# Pre-check round, T-070 sounding-board slice 1 (after the clause-3 question-text fix)

Final code SHA: 13a87b3292c8023614fd238b67307722f6d6bc0d (13a87b3), branch wave/sounding-board. Tree status at start (tracked files): `` (empty = clean).
One lock call for the whole round: `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash round.sh`; inside it each file runs alone under `timeout 900` with `--test-timeout=60000 --test-force-exit` (node:test runner via tsx).
Each line: command (from the package directory), exit code, the runner's own counts, wall seconds, blob of the test file at HEAD.

- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/student-classify.test.ts` | exit 1 | tests 22;pass 21;fail 1;skipped 0; | 8 s | blob 3b621d1 | failing: ✖ TF-5 (ReDoS): classifyIntent stays linear on hostile input built from the new rule vocabulary (1774.741ms)|
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/student-graph.test.ts` | exit 0 | tests 169;pass 169;fail 0;skipped 0; | 26 s | blob 3ced596
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/crisis-defaults.test.ts` | exit 0 | tests 19;pass 19;fail 0;skipped 0; | 11 s | blob 56b765e
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/capability-manifest.test.ts` | exit 0 | tests 3;pass 3;fail 0;skipped 0; | 14 s | blob 103d430
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/loader.test.ts` | exit 0 | tests 23;pass 23;fail 0;skipped 0; | 5 s | blob 1c8a5c0
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/pathlynks-tools.test.ts` | exit 0 | tests 60;pass 60;fail 0;skipped 0; | 16 s | blob 4f18378
- `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/routing-probe.test.ts` | exit 0 | tests 3;pass 3;fail 0;skipped 0; | 3 s | blob 8051317
- `cd packages/engine && pnpm run typecheck` | exit 0 | 0 TS errors | 52 s
- `cd packages/providers && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/index.test.ts` | exit 0 | tests 50;pass 50;fail 0;skipped 0; | 7 s | blob efbe262
- `cd packages/providers && pnpm run typecheck` | exit 0 | 0 TS errors | 8 s
- `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/anonymous-zero-persistence.test.ts` | exit 0 | tests 36;pass 36;fail 0;skipped 0; | 15 s | blob 7bed020

## Rerun and notes
- TF-5 timing, suspected baseline load-sensitivity: the first classify run failed only `TF-5 (ReDoS) ... (1774.741ms)`, a timing assertion; `student-classify.ts` is not touched by any commit in this unit since the earlier 22/22 run. Rerun once alone, same command, in a second lock call (the round script's own TF-5 rerun did not trigger, because its filter missed the failure mark's prefix): exit 0, tests 22 / pass 22 / fail 0 / skipped 0. Both results recorded; the test and its limit were not changed.
- No memory-killed run (no exit 134 or 137, no heap error). A line in the first draft of this file flagged the providers run as environmental; that was a false positive of the script (the word "Aborted" is in a passing test name). Providers: exit 0, 50 of 50.
- student-graph.test.ts is 169 of 169, which includes the new clause-3 question-text test (it was red, 1 fail of 169, before the code change).
- Lock waits: the round waited behind another session's holder for about 50 minutes before it ran; no run was killed.
