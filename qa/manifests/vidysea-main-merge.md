# Manifest - vidysea-main-merge (merge the vendor-facing Dockerfile commit a7cb4e90 into integrate)
**Contract:** none new (criteria C1, C2, C3 below). This unit adds no product behaviour of its own: it brings the already-built commit a7cb4e90 (on the public remote `vidysea`, branch `main`) under the integration branch so a later push to `vidysea/main` is a fast-forward. Ground truth for the criteria below is the commit message of a7cb4e90 and the existing `apps/api/tests/main.test.ts`. `qa/contracts/` was not edited.
**Goal task:** T-066 deploy handover (ticket 2129) and the TASKS.md bookkeeping the sweep proposed (`qa/verdicts/sweep-20261124.md` section 10)
**Date:** 2026-11-24
**Issues addressed:** none
**Executor:** one Sonnet build agent, worktree `D:/vc/.worktrees/vmain-merge`, branch `wave/vidysea-main-merge`, cut from integrate/vc-22nov e02bf3b5.
**Fix cycle:** 0
**Status:** ready-for-check

Policy-Version: proportional-verification/2026-11-22.19

## Read this first: what this unit does not prove
- **The merge was clean.** `git merge --no-ff vidysea/main` made no conflict; integrate had not touched `apps/api/src/main.ts` or `apps/api/tests/main.test.ts` since the merge base. No integrate code was dropped; the merged `main.ts` differs from e02bf3b5 only by the a7cb4e90 hunks (`git diff e02bf3b5 HEAD -- apps/api/src/main.ts` shows additions plus two changed lines).
- **No docker build was run** (the brief bans it). C2 is a path check on paper, not a build. a7cb4e90's own message records a local docker build and a /health and /ready run on its tree; this unit did not repeat them on the merged tree.
- **Typecheck was not run** on the merged tree.
- **Nothing was pushed.** The merge commit message is the brief's exact text and carries no trailer line; the TASKS.md and manifest commits carry the trailer.

## Criteria
- **C1 Cloud Run entry and port work; existing main.ts behaviour is unchanged.** Defaults stay `127.0.0.1` + X-Real-IP; `VC_BIND_HOST=0.0.0.0` is accepted only with `VC_CLIENT_IP_SOURCE=cloud-run` (right-most X-Forwarded-For); any other pairing is refused naming the variable; the container maps `PORT` onto `VC_API_PORT`, which `apps/api/src/index.ts:577` reads. The anonymous, chat and voice launch paths and the partner launch path keep passing.
- **C2 Dockerfile paths are valid on the merged tree.** `COPY . .` takes the whole repo; the entry `apps/api/src/main.ts` exists; `tsx` is a dependency of `apps/api/package.json`; the pnpm pin 10.33.0 equals root `packageManager`; `pnpm-lock.yaml`, `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `mcp/*`) and every workspace dir the `.dockerignore` re-includes (`apps/web`, `apps/student`, `apps/widget` package.json) exist; the runtime-read dirs `skills/`, `config/sources.json` and `qa/gates` exist and are not excluded by `.dockerignore`; the six `@vc/*` workspace dependencies of `@vc/api` resolve to `packages/{db,engine,providers,schemas}` and `mcp/{pathlynks,university-kb}`. Mismatches found: none.
- **C3 TASKS.md rows as the sweep proposed.** T-068 and T-069 read `done` (T-069 keeps its outcome line: 0 of 8 full questions got a sourced answer); T-071 to T-074 cite the push to the private origin (D-145) and the 6c verdict `qa/verdicts/int-22nov-b2-6c.md` in place of "not yet pushed; pre-push check pending"; T-070 stays `in_progress`; no other row changed.

## What changed
- Merge ba6ea4d9 (parents e02bf3b5 and a7cb4e90): adds `Dockerfile`, `.dockerignore`, `deploy/cloudrun.env.template`; edits `apps/api/src/main.ts` (+41/-3: `clientKeyFromForwardedFor`, `bindingFromEnv`, bind host and client-key source) and `apps/api/tests/main.test.ts` (+43). Why: the deploy vendor builds only from `vidysea/main`.
- Docs commit 72da78c2: `TASKS.md` only, six rows (T-068, T-069, T-071, T-072, T-073, T-074). Why: sweep 2026-11-24 section 10.
- Added by this commit: this manifest.

Tier: M (a new network bind and rate-limit key path in the API entry file, plus a deploy file set; `tick.mjs --route e02bf3b5..72da78c2` returned floor null, dual false, no rule fired). One checker, no dual. No existing test was deleted, weakened or skipped.
Round: 7 files, 3 criteria, est 15 min - a clean merge, a paper path check, two test files through the shared lock; lock waits not counted.

## Evidence
Tests[C1]: apps/api/tests/main.test.ts (the file a7cb4e90 extended: bind and client-key pairing, forwarded-for parsing, defaults, launcher refusal messages, startup via tsx) - it imports the changed lines directly
Tests[C1]: apps/api/tests/partners.test.ts - it imports `launch` from `../src/main.js`, the only other importer of the changed file (found with `git grep` on `src/main`)
Tests[C2]: none - a path check, not behaviour; the commands are in the Pre-check[C2] line below
Tests[C3]: none - a docs-only table edit; the diff is the evidence (`git diff ba6ea4d9 72da78c2 --stat` shows TASKS.md, 6 lines)

Pre-check[C1]: 72da78c2 `cd apps/api && bash D:/vc/scripts/vc-testlock.sh pnpm exec tsx --test tests/main.test.ts tests/partners.test.ts` -> exit 0, 97 tests, 97 pass, 0 failed, 0 skipped, 129 s (floors read before the run: free RAM 2.31 GB, commit-free 6.38 GB, C: 35.4 GiB)
Pre-check[C2]: 72da78c2 `git ls-files` plus `ls`/`grep` on Dockerfile, .dockerignore, package.json, apps/api/package.json, pnpm-workspace.yaml, `git grep` for runtime path reads in apps/api/src, packages/*/src, mcp/*/src -> exit 0, every COPYed and read path exists, the entry file exists, no runtime read of an ignored directory (docs, contracts, infra, deploy) found, mismatches 0
Pre-check[C3]: 72da78c2 `git diff ba6ea4d9 72da78c2 --stat -- TASKS.md` -> exit 0, 1 file, 6 insertions, 6 deletions, rows T-068, T-069, T-071..T-074 only

Metrics: tier=M builder_min=unavailable check_min=unavailable tests=97 tests_min=2 tokens=unavailable
