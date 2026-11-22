# Checkpoint host-proxy-ref B (checker B, cycle 0), written 2026-11-22T22:32+05:30
Policy: proportional-verification/2026-11-22.19. Bound root D:/vc/.worktrees/host-proxy-ref. HEAD 0d635127, code head 492444f9 (handler, contract test, both documents unchanged since).
Base 9256b85a (equals `git merge-base HEAD integrate/vc-22nov`); D3.15 base 4aea79fe (ancestor of HEAD).
Resume: 0 of 2 used so far (this checkpoint ends the first dispatch).

## Completed checks (evidence identity = code head 492444f9, command, result)
| Check | Command / scope | Result | Evidence |
|---|---|---|---|
| floor recompute | `node tick.mjs --route 9256b85a..HEAD --root <bound>` | floor L, dual false (contracts rule); manifest tier L with dual required + dual-trigger line: floor met | verdict |
| contract test, bound tree | `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` via vc-testlock.sh | exit 0, 67 tests, 67 pass, 0 fail | run1-contract.log |
| typecheck | `pnpm exec tsc --noEmit` (apps/api) | exit 0, empty output | run1-tsc.log |
| syntax | `node --check host-proxy/vc-host-proxy.js` | exit 0 | run1-check.log |
| widget canary | `node --test tests/config.test.js` | 12 pass, 0 fail | run1-config.log |
| Express 5.2.1 mount probe (real, offline, from the repo's own node_modules) | tools/probe-express.cjs | 22 checks, 0 failed (mounted route, hostile paths, two Origin lines, absolute-form, HEAD/OPTIONS, chunked 200 KiB -> 413, browser identity headers, key scan) | probe-express.log |
| D3.15 scope, step 4c, D3.14 sentences vs code, key and address scans | sub-checker (read-only), coordinator re-read of the cited lines | see verdict | verdict |
| handler read in full (498 lines) | coordinator | no security or data-loss defect found | verdict |
| falsification rows m01..m09 (D3.1 to D3.9) | isolated copy per mutant under the scratchpad, named test only (`--test-name-pattern`), green before, edit, red after | all 9 green-before, all 9 red-after, named tests fired | mut/results.txt (run tools/sum.mjs) |

## Remaining (mandatory, falsification floor)
In flight inside the lock call that this checker started (nothing to re-queue; m10 already ended at 22:32:46, its logs are on disk): m11 (D3.11), m12 and m12b (D3.12), m13 (D3.13), m14 (D3.14), m15 (D3.15), then m16, m17 (beyond the floor). Results land in `qa/evidence/host-proxy-ref-checker-b/mut/` (`summary.txt` gets one line per mutant; `RUN2-DONE` in `run1.status` marks the end). Then run `node qa/evidence/host-proxy-ref-checker-b/tools/sum.mjs` (paths inside are the scratchpad copies; edit the two constants if the scratchpad is gone) and read each `<id>-green.log`, `<id>-edit.diff`, `<id>-red.log`.
Estimate: the runner ends about 23:10 (m11 to m17 at about 5 min each); the final judgement then needs about 10 minutes and NO new lock wait.
Open judgement for the resume: the builder table cells M3, M4, M5 are two-hunk edits and M15 edits `apps/api/src/main.ts`, which "What changed" does not list: not admissible as written (not executed); my own single-hunk edits replace them.

## Environmental note
Several named-test runs end with a libuv teardown assertion (`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), src\win\async.c:76`) after every selected test printed its result line; exit code 1 then. Judge those runs on the per-test lines, not the exit code. The full-file run in the bound tree exited 0.
