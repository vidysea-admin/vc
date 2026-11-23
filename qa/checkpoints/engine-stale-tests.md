# Checkpoint - engine-stale-tests (checker cycle 0)
Verdict: PASS (qa/verdicts/engine-stale-tests.md). Agent: claude-sonnet-subagent checker.
Evidence identity (all one round, lock slot 0, node v24.13.1, tsx via bound node_modules, lock file blob 91accd8c9ffc):
- step3: command npx tsx --test --test-timeout=60000 --test-force-exit <file>, whole file each; code hashes b18 b70c99dc, per-fact 87ceeb60, graph.ts 9c72b037; result per-fact 48/48, b18 81 pass 45 skipped 0 fail; typecheck exit 0.
- falsification rows c, d1, e, b1, b2, b3, a1, a2 and the hostile forge probe: command as above plus --test-name-pattern, one copy each under D:/_chk_engine_stale_tests/r-<row>, results in qa/evidence/engine-stale-tests/checker-cycle0.md.
Remaining: none.
