# Verdict - vidysea-main-merge-6c (maker step 6c pre-push integration check, mode full-affected)
Cycle checked: 0
Date: 2026-11-25 11:21 to 11:49 IST. Bound to D:/vc/.worktrees/vmain-merge, branch wave/vidysea-main-merge, head 3d2b0713dd7097aa07ed063afeb5bc261549fdf5 (re-read with `git rev-parse HEAD` before the api run and before the stamp: unchanged). Batch base 6f70e0e5. Policy-Version: proportional-verification/2026-11-22.19.
Unit verdict before this check: qa/verdicts/vidysea-main-merge.md, cycle 1 PASS, commit 00821bbd.

## Scope
Batch product files (`git diff --stat 6f70e0e5 HEAD -- . ':!qa' ':!docs' ':!TASKS.md'`): .dockerignore, Dockerfile, deploy/cloudrun.env.template, apps/api/src/index.ts, apps/api/src/main.ts, apps/api/tests/main.test.ts (420 insertions, 6 deletions). Public network bind plus an admin rate-limit key, so the whole apps/api suite ran (no -x, no maxfail). Every other package is reused from the 6f70e0e5 full-suite verdict with the evidence below.

## Cheap checks
- `git diff --check 6f70e0e5 HEAD`: prints nothing.
- `git grep -n -E '^(<<<<<<<|>>>>>>>) ' -- . ':!qa/evidence'`: prints nothing.
- `python contracts/verify_contracts.py` (through the lock): "no frozen contracts yet (research phase) -- PASS by vacuity", exit 0.

## Reuse evidence (rule: byte-identical to base AND no dependency on the api package)
- (a) `git diff --stat 6f70e0e5 HEAD` is EMPTY for: package.json, pnpm-lock.yaml, pnpm-workspace.yaml, tsconfig.base.json and every tsconfig*, packages/*, apps/web, apps/widget, mcp/*, scripts, config, contracts, infra, skills. The only non-qa, non-docs differences are the six files listed above.
- Source of the reused counts: qa/verdicts/int-22nov-b2-6c.md is bound to head d0d95f3c, not 6f70e0e5. `git diff --stat d0d95f3c 6f70e0e5` over packages, apps, mcp, scripts and the root files is empty (6f70e0e5 is d0d95f3c plus its own qa verdict commit), so those counts describe the base tree.
- (b) No other package.json lists the api package (grep over apps/web, apps/widget, packages/*; apps/student has no package.json). A grep for imports of api source from packages, apps/web, apps/widget, mcp and scripts finds only scripts/demo.ts (not a test package). The remaining hits are comments, a README line and fixture description strings.
- Both hold for every package other than apps/api, so their counts are REUSED, not rerun.

## Per-package results
| package | tests | pass | fail | skip | source |
|---|---|---|---|---|---|
| apps/api | 986 | 986 | 0 | 0 | RUN here (`pnpm test`, exit 0, 48.7 s test time; base had 980, +6 new in main.test.ts) |
| packages/schemas | 129 | 129 | 0 | 0 | reused from 6f70e0e5 (byte-identical) |
| packages/engine | 2377 | 2332 | 0 | 45 | reused |
| apps/web | 132 | 132 | 0 | 0 | reused |
| apps/widget | 189 | 189 | 0 | 0 | reused |
| packages/providers | 237 | 237 | 0 | 0 | reused |
| mcp/pathlynks | 82 | 81 | 0 | 1 | reused |
| mcp/student-profile | 12 | 12 | 0 | 0 | reused |
| mcp/university-kb | 118 | 118 | 0 | 0 | reused |
| packages/db | 395 | 395 | 0 | 0 | reused |
| packages/observability | 59 | 59 | 0 | 0 | reused |
| TOTAL | 4716 | 4670 | 0 | 46 | 986 run, 3730 reused |

## Typecheck
`bash D:/vc/scripts/vc-testlock.sh pnpm -r --workspace-concurrency=1 typecheck`, all 10 workspace packages with a typecheck script (widget has none): exit 0, about 56 s.
- First run (11:25) failed: mcp/student-profile had no node_modules in this worktree (TS2307 on the MCP SDK, @vc/db and @vc/schemas). Environment, not code.
- Install check: `bash D:/vc/scripts/vc-testlock.sh pnpm install --frozen-lockfile --offline`: exit 0, 23 packages added from the store, no download. pnpm-lock.yaml unchanged (git status clean afterward).
- Rerun (11:26:53): exit 0.

## Collection check (all packages, through the lock, one at a time)
`pnpm exec tsx --test --test-name-pattern '^__no_such_test__$' <the package's own test globs>` (widget: `node --test` with the same pattern). Every file imported, no test ran; each exit 0. Files per package: schemas 9, db 13, observability 6, providers 7, engine 69 (tests/ and evals/ globs), pathlynks 3, student-profile 1, university-kb 5, api 36, web 9 (tests/*.test.ts and *.test.tsx), widget 5. These equal the file counts of the base collection check.

## Floors (free RAM >= 1.5 GB, commit-free >= 4 GB, C: >= 6 GiB)
- Typecheck run 1 (11:25:51): free RAM 1.60 GB, commit-free 12.74 GB, C: 26.96 GiB. OK. Dispatch reading at 11:21 was 1.30 GB (under); one wait used, the floor passed at 11:25:44 (1.62 GB).
- Install (about 11:26): free RAM 1.61 GB, commit-free 12.73, C: 26.96. OK.
- **FLOOR MISS, recorded: typecheck run 2 (11:26:53) started with free RAM 0.51 GB** (commit-free 12.14 GB, C: 26.95 GiB). I read the figure into the log but did not gate on it, so the run started under the 1.5 GB floor. It exited 0 with no out-of-memory sign, so the result is kept, but this is a floor miss by this checker, not a clean run.
- Wait for the api run (11:27:58 to 11:32:30): the floor did not pass in that 5-minute window (0.92 to 1.48 GB). That was floor wait 1 of 3; the check then paused when plan mode came on.
- After the coordinator reported plan mode off: api run (11:45:50) free RAM 2.52 GB, commit-free 12.19, C: 26.93 OK; collection check (11:47:01) 4.85 / 13.18 / 26.94 OK; contracts check (11:49:07) 4.53 / 12.94 / 26.93 OK.

## Baseline reds (qa/checkpoints/baseline-reds.md)
No red appeared anywhere in the run packages (api 0 fail, typecheck and collection green), so there is nothing to compare. No rerun was used and the base worktree D:/vc/.worktrees/vmm-6c-base was not created.

## Notes (not failures)
- Coordinator note: the test-lock runner scrubs service credentials from the child environment; no .env was loaded, no database or other live service was reached.
- Processes: tsx and pnpm via the lock, one at a time. No Start-Job, no parallel test process. A floor-poll shell of mine ended by itself.

VERDICT: PASS
STAMP: 6c-green: 26beb1db1fcfa35d93187018f70a9c6459985f96 (qa/.6c-green, git-ignored, not committed)
EXECUTOR: one Sonnet checker agent (claude-sonnet-subagent), fresh context
Leftovers: mcp/student-profile/node_modules in this worktree (untracked, git-ignored; created by the frozen offline install); scratchpad logs and gate.sh in the session scratchpad; no worktrees, no processes, no tracked changes besides this verdict.
Metrics: start=2026-11-25T11:21:48+05:30 end=2026-11-25T11:49:13+05:30 wall_min=28 agent_min=unavailable blocked_min=10 suite_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=1650 mutants=0 defects_unit=0 defects_6c=0 prepush_wall_min=28 tests=4716 mode=full-affected shards=1
