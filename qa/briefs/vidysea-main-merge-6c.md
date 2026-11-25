# /checker 6c pre-push integration check, wave/vidysea-main-merge (push candidate for the public vidysea main)

You are /checker. Read your protocol first: C:/Users/Lenovo/.claude/skills/checker/SKILL.md (maker step 6c). You run in fresh context and stay read-only toward the code. Policy: proportional-verification/2026-11-22.19.

## Bound tree
- Worktree D:/vc/.worktrees/vmain-merge, branch wave/vidysea-main-merge. Check the head named in your dispatch message. If `git rev-parse HEAD` differs, stop and report.
- Work only in this worktree. D:/vc (root) and every other worktree belong to other sessions: never edit, stash, reset or clean them.
- **Batch base: 6f70e0e5.** This is integrate/vc-22nov as pushed to the private origin. Its full-suite 6c PASSED there: `qa/verdicts/int-22nov-b2-6c.md` reports 4710 tests, 0 fail, 46 skip. `git log --oneline --first-parent 6f70e0e5..HEAD` lists the batch:
  - e02bf3b5, the backstop sweep (qa only).
  - ba6ea4d9, the merge of vidysea/main a7cb4e90. It adds Dockerfile, .dockerignore and deploy/cloudrun.env.template, and edits apps/api/src/main.ts and apps/api/tests/main.test.ts (the 0.0.0.0 / cloud-run bind).
  - 72da78c2, TASKS.md bookkeeping.
  - f6a84a37 and db0ef2b9, the fix for ISS-vidysea-main-merge-1: the admin login limiter is keyed on the cloud-run client key. It touches apps/api/src/index.ts, apps/api/src/main.ts, apps/api/tests/main.test.ts and .dockerignore.
  - 9a0d66ad, the merge of integrate 94c3f8b2 (D-148, docs only).
  - qa commits: the manifest and the unit verdict `qa/verdicts/vidysea-main-merge.md` (cycle 1).
- Product files of the batch: `git diff --stat 6f70e0e5 HEAD -- . ':!qa' ':!docs' ':!TASKS.md'`.

## What to run
- **Mode:** full for the affected package. The batch changes the public network bind and an admin rate-limit key (a security path), and this head will be pushed to a PUBLIC repo. So the whole `apps/api` package suite runs, with no -x and no --maxfail.
- **Every other package:**
  - (a) Show that it is byte-identical to 6f70e0e5: `git diff --stat 6f70e0e5 HEAD -- <package dir>` is empty. Do the same for the root files every package reads: package.json, pnpm-lock.yaml, pnpm-workspace.yaml, the tsconfig files, and any test or runner config.
  - (b) Show that it does not depend on `@vc/api`: grep its package.json and src.
  - If (a) and (b) both hold, reuse that package's counts from the 6f70e0e5 full-suite verdict and say so per package.
  - If either fails, run that package's full suite too.
- **Cheap first:**
  - `git diff --check 6f70e0e5 HEAD` must print nothing.
  - `git grep -n -E '^(<<<<<<<|>>>>>>>) ' -- . ':!qa/evidence'` must print nothing.
- **Always run** (each through the lock):
  - `bash D:/vc/scripts/vc-testlock.sh pnpm -r typecheck`
  - the collection check over ALL packages. node:test has no collect-only, so use `tsx --test --test-name-pattern '^__no_such_test__$' <globs>`, which imports every file and runs no test.
  - `python contracts/verify_contracts.py`
- **Install check:** if a package reports a missing module, run `bash D:/vc/scripts/vc-testlock.sh pnpm install --frozen-lockfile --offline`. The lockfile must not change.
- **How to run tests:** only through `bash D:/vc/scripts/vc-testlock.sh <cmd>`, from the package dir (`pnpm test`), one package at a time. Give each run a hard `timeout` ceiling of 15 min. A hang is a finding: name the test file and the last passing test.
- **Reruns:** at most one full-package rerun in this check. A red that passes on that rerun is then rerun alone, never the whole package again.

## Judging a red
- Compare it with qa/checkpoints/baseline-reds.md.
- A red in a test or code path that the batch's product files can reach is a FAIL. Name the test and the file.
- A red the batch cannot reach still counts as new until it is shown on the base. To show it, you may create ONE detached worktree of 6f70e0e5 at D:/vc/.worktrees/vmm-6c-base and run that one test file there. Leave the worktree in place and list it under Leftovers.

## Machine floors (the owner's) and environment
- Floors: free RAM at least 1.5 GB, commit-free at least 4 GB, C: at least 6 GiB. One test round at a time, one worker. Print the free RAM, commit-free and C: readings before each run.
- If a floor fails before a run, wait once for at most 5 minutes. If it still fails, stop that run as BLOCKED-PROCESS and record the readings. Never lower a floor.
- No fan-out: never start a second test process, a Start-Job or any other parallel process. Every wait loop has a cap. Long waits on the shared lock are normal; count them as blocked_min.
- A run that dies with out-of-memory, a heap error, a killed worker, a full disk or a lock timeout, rather than an assertion, is BLOCKED-PROCESS. It is never a PASS and never a code FAIL. Rerun that package alone once before deciding.
- Never connect to MongoDB, Postgres, GitHub, the knowledge base, Google Cloud or any other live service. Do not load D:/vc/.env.
- Kill only PIDs you started. Do not edit code, tests, docs or .claude/**. Delete nothing outside this worktree.
- Do not run `git push`. Write no email address into anything under qa/.

## On green
- From this worktree as the working directory, run `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --stamp-6c-green`. NEVER commit qa/.6c-green.
- Write qa/verdicts/vidysea-main-merge-6c.md with:
  - the verdict word and the head;
  - per-package pass/fail/skip counts, each marked as run here or reused from 6f70e0e5 with the byte-identity evidence;
  - the exact commands and the floors read;
  - a Metrics line with `prepush_wall_min=<n> tests=<n> mode=full-affected shards=<n>`.
- Commit only that file, with a narrow pathspec. End the commit message with the trailer line given in the dispatch message.

## On red or BLOCKED-PROCESS
Write the same verdict file with the evidence and commit it the same way. Do not stamp.

## Return
1. The verdict word first.
2. The head sha.
3. Per-package counts (run or reused).
4. Total pass/fail/skip.
5. Wall minutes and blocked minutes.
6. The stamp line, if any.
7. Every red, with its judgement.
8. A Leftovers list: files, folders, processes or worktrees you left behind.
