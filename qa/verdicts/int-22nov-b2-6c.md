# Verdict - int-22nov-b2-6c (maker step 6c pre-push integration check, batch 2, mode full)
Cycle checked: 0
Date: 2026-11-23 to 2026-11-24. Bound to D:/vc/.worktrees/integrate-22nov, branch integrate/vc-22nov, head d0d95f3c2b60334651b6562aae8ba4549a87b665, batch base fcc73a43. Policy-Version: proportional-verification/2026-11-22.19.
Batch: T-071 host-proxy-ref (auth, tier L), T-072 counsellor-panel, T-074 engine-stale-tests, T-073 widget-extras, T-070 slice 1 sounding-board (student data, tier L), bookkeeping.

## Why full
Rule .13-2a: the batch holds auth and student-data units, so the FULL suite on the merged head plus the collection check is required. No -x, no --maxfail.

## Cheap checks
- git grep for conflict markers: prints nothing.
- Contracts qa/contracts/counselling-engine.md and partner-chatbot.md: every clause id defined once (the two regex hits H:pc-widget and D3 are heading and cross-reference lines, read and cleared); amendment logs intact, every amendment entry of the base and of the five wave tips is present at head, no duplicate entries.
- git diff --check fcc73a43 HEAD: DIRTY, 722 warnings. 511 are mixed CRLF in packages/engine/tests/student-graph.test.ts (sounding-board unit; base has 0), about 211 are trailing whitespace in qa/evidence/** logs. Judged a hygiene finding, not a FAIL (reviewer scope). PROPOSED-ISSUE low: normalise student-graph.test.ts line endings. Note for the maker: any normalising commit changes the tree and voids this stamp.
- python contracts/verify_contracts.py: "no frozen contracts yet (research phase) -- PASS by vacuity", exit 0.

## Runs (all via bash D:/vc/scripts/vc-testlock.sh, one package at a time, one worker)
Floors (ram>=1.5 GB, commit-free>=4 GB, C:>=6 GiB) were read before every round; values are in the scratchpad status files. Round 1 (23 Nov 19:04) read ram 1.17 GB, failed once, passed after one 40 s wait (1.63 GB). The run was interrupted on 23 Nov ~19:17 by a network error outside the code (coordinator note); schemas and typecheck had already finished at this same head and are kept; the rest was run on 24 Nov 12:06-12:16 with floors ram 1.89 to 5.4 GB, commit-free 10.9 to 12.9 GB, C: 34.8 GiB.

| round | command (cwd) | exit | tests | pass | fail | cancelled | skipped |
|---|---|---|---|---|---|---|---|
| schemas | pnpm test (packages/schemas) | 0 | 129 | 129 | 0 | 0 | 0 |
| typecheck | pnpm -r --workspace-concurrency=1 typecheck (root) | 0 | - | - | - | - | - |
| engine | pnpm test (packages/engine) | 0 | 2377 | 2332 | 0 | 0 | 45 |
| api | pnpm test (apps/api) | 0 | 980 | 980 | 0 | 0 | 0 |
| web | pnpm test (apps/web) | 0 | 132 | 132 | 0 | 0 | 0 |
| widget | pnpm test (apps/widget) | 0 | 189 | 189 | 0 | 0 | 0 |
| providers | pnpm test (packages/providers) | 0 | 237 | 237 | 0 | 0 | 0 |
| mcp/pathlynks | pnpm test | 0 | 82 | 81 | 0 | 0 | 1 |
| mcp/student-profile | pnpm test | 0 | 12 | 12 | 0 | 0 | 0 |
| mcp/university-kb | pnpm test | 0 | 118 | 118 | 0 | 0 | 0 |
| db | pnpm test (packages/db) | 0 | 395 | 395 | 0 | 0 | 0 |
| observability | pnpm test (packages/observability) | 0 | 59 | 59 | 0 | 0 | 0 |
| TOTAL full suites | | | 4710 | 4664 | 0 | 0 | 46 |

Collection check, pnpm exec tsx --test --test-name-pattern '^__no_such_test__$' <globs> (widget: node --test): schemas 9, db 13, observability 6, providers 7, engine 69 (tests/ and evals/ globs), pathlynks 3, student-profile 1, university-kb 5, api 36, web 9 (tests/*.test.ts and *.test.tsx), widget 5; all exit 0, every file imports, zero tests run.

Skips: engine 45 (equal to the 45 in the T-074 verdict and baseline), pathlynks 1. No fail, no cancelled, no hang. Widget real-browser floater tests ran (0 skipped).

## Baseline reds (qa/checkpoints/baseline-reds.md, baseline da97efbb)
- b18 hang (hash 95efc4c14a0115ec): FIXED. The engine round finished in 91 s with 0 fail; the T-039 B18 blind-fixture and B18 suppression tests complete.
- tests/scribe-per-fact.test.ts (2 tests, hash c5b96da3ae27eef1): green, 0 fail in the engine round.
- flaky B22 offline E1 CLI (hash ebb90f6c591539c7): green. flaky TF-5 ReDoS (hash 344b42c27404aaa7): green.
- New reds: none. No rerun was needed; the single permitted rerun and the base worktree D:/vc/.worktrees/int22nov-b2-base were not used.

## Notes and deviations (not failures)
- Typecheck ran with --workspace-concurrency=1 (memory); package tests used the verbatim `pnpm test`, no concurrency cap.
- The runner scrubbed AWS_*, POSTHOG_API_KEY and CLAUDE_CODE_MESSAGING_TOKEN from the child environment; no live service, no .env, no network use by the suites.
- Low PROPOSED-ISSUE: vc-testlock.sh free-RAM gate is a no-op (awk ENVIRON reads an unexported variable), so it never waits on low RAM.
- The engine suite created 18 untracked qa/evals/p1/reports/b22-test-* folders; removed with git clean limited to that pathspec before the stamp (tree clean, nothing tracked touched).
- Lowest memory seen mid-run: free RAM 0.46 GB (engine, other sessions share the laptop), commit-free 2.31 GB (typecheck on 23 Nov); floors are pre-run gates and no process died of memory.

VERDICT: PASS
STAMP: 6c-green: 09282cee41670d140d8b990b6e2470f6c33a6577 (qa/.6c-green, not committed)
EXECUTOR: one Sonnet checker agent (claude-sonnet-subagent), fresh context
Leftovers: scratchpad logs and scripts under the session scratchpad 6c folder only; no worktrees, no processes, no files in the repo besides this verdict and the uncommitted qa/.6c-green.
Metrics: prepush_wall_min=22 tests=4710 mode=full shards=1 blocked_min=2
