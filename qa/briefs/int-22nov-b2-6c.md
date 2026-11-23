# /checker 6c pre-push integration check, integrate/vc-22nov batch 2 (T-071 to T-074 and T-070 slice 1 merged)

You are /checker. Read your protocol first: C:/Users/Lenovo/.claude/skills/checker/SKILL.md (maker step 6c). Fresh context, read-only toward the code. Policy proportional-verification/2026-11-22.19.

## Bound tree
- Worktree D:/vc/.worktrees/integrate-22nov, branch integrate/vc-22nov. Check the head named in your dispatch message; if `git rev-parse HEAD` differs, stop and report.
- Work only in this worktree. D:/vc (root) and every other worktree belong to other sessions or to finished units: never edit, stash, reset or clean them.
- Batch base: fcc73a43 (what origin/integrate/vc-22nov holds; the earlier scoped 6c, qa/verdicts/int-22nov-6c.md, passed there). `git log --oneline --first-parent fcc73a43..HEAD` lists the batch:
  - wave/host-proxy-ref (T-071), dual checked-PASS cycle 0: qa/verdicts/host-proxy-ref.md and host-proxy-ref.b.md. Auth tier L (dual-trigger at vc-host-proxy.js:364).
  - wave/counsellor-panel (T-072), PASS cycle 0: qa/verdicts/counsellor-panel.md
  - wave/engine-stale-tests (T-074), PASS cycle 0: qa/verdicts/engine-stale-tests.md. It addressed the engine base reds in qa/checkpoints/baseline-reds.md; read its verdict for what is fixed.
  - wave/widget-extras (T-073), PASS cycle 0 retry 1: qa/verdicts/widget-extras.md
  - wave/sounding-board (T-070 slice 1), dual checked-PASS cycle 1: qa/verdicts/sounding-board.md and sounding-board.b.md. Student-data tier L (dual-trigger at packages/engine/src/student/graph.ts:2302).
  - bookkeeping commits (TASKS.md, decisions log D-147, qa files)
- Merge conflicts were resolved by text union only (TASKS.md, qa/contracts/counselling-engine.md, qa/contracts/partner-chatbot.md, qa/feedback-inbox.md, qa/stage-log.jsonl); no product file conflicted.
- Product files of the batch: `git diff --stat fcc73a43 HEAD -- . ':!qa' ':!docs' ':!TASKS.md'`.

## What to run
- Mode full, no -x and no --maxfail. The batch holds an auth unit and a student-data unit, so maker step 6c rule .13-2a applies: the FULL suite on the merged head plus the collection check. If you judge .13-2 does not apply, say why in the verdict and run the behaviour-scoped set instead.
- Cheap first: `git diff --check fcc73a43 HEAD`, and `git grep -n -E '^(<<<<<<<|>>>>>>>) ' -- . ':!qa/evidence'` must print nothing. In qa/contracts/counselling-engine.md and qa/contracts/partner-chatbot.md each clause id is defined once and the amendment logs are intact (the partner-chatbot contract carries two amendment-log headings after an earlier union merge; that is known).
- Install check: the worktree has node_modules in the root and in several packages. If a package reports a missing module, run `bash D:/vc/scripts/vc-testlock.sh pnpm install --frozen-lockfile --offline`; the lockfile must not change.
- Tests only through `bash D:/vc/scripts/vc-testlock.sh <cmd>` from each package dir (`pnpm test`), one package at a time. Also `bash D:/vc/scripts/vc-testlock.sh pnpm -r typecheck`, the collection check (node:test has no collect-only: `tsx --test --test-name-pattern '^__no_such_test__$' <globs>` imports every file and runs no test) and `python contracts/verify_contracts.py`.
- Give each package run a hard ceiling with `timeout` (engine 40 min, others 15 min). A hang is a finding: name the test file and the last passing test. Before T-074 the engine suite hung at tests/b18-suppression-outcome.test.ts on the base; say whether it completes now.
- At most one full-suite rerun in this check. A red that passes on that rerun is rerun alone, never the whole suite again.

## Judging a red
- Compare with qa/checkpoints/baseline-reds.md (same baseline sha, node id and message hash). A red in a test or code path that the batch's product files can reach is a FAIL: name the test and the file.
- A red the batch cannot reach (its package and the workspace files it imports are byte-identical to fcc73a43: show `git diff --stat fcc73a43 HEAD -- <paths>`) still counts as new until shown on the base. To show it you may create ONE detached worktree of fcc73a43 at D:/vc/.worktrees/int22nov-b2-base and run that one test file there; leave it in place and list it under Leftovers.

## Machine floors (the owner's) and environment
- Floors: free RAM at least 1.5 GB, commit-free at least 4 GB, C: at least 6 GiB. One test round at a time, one worker. The dispatch message gives the readings at dispatch. Print free RAM, commit-free and C: before each package run.
- If a floor fails before a run, wait once for at most 5 minutes, then stop that run as BLOCKED-PROCESS with the readings. Never lower a floor. Never start a second test process, a Start-Job or any other fan-out. Every wait loop has a cap; long waits on the shared lock are normal (count them as blocked_min).
- A package that dies with out-of-memory, a heap error, a killed worker, a full disk or a lock timeout, and not with an assertion, is BLOCKED-PROCESS: never PASS and never a code FAIL. Rerun that one package alone once before deciding.
- Never connect to Pathlynks Postgres, MongoDB, GitHub, the knowledge base or any other live service. Do not load D:/vc/.env. Kill only PIDs you started. Do not edit code, tests, docs or .claude/**. Delete nothing outside this worktree. Do not run `git push`. Write no email address into anything under qa/.

## On green
- With this worktree as the working directory run `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --stamp-6c-green`. NEVER commit qa/.6c-green.
- Write qa/verdicts/int-22nov-b2-6c.md: verdict word, head, per-package pass/fail/skip counts, the exact commands, floors read, and a Metrics line with `prepush_wall_min=<n> tests=<n> mode=full shards=<n>`. Commit only that file with a narrow pathspec; end the commit message with the trailer line given in the dispatch message.
- On red or BLOCKED-PROCESS: write the same verdict file with the evidence, commit it the same way, and do not stamp.

## Return
The verdict word first. Then the head sha, per-package counts, total pass/fail/skip, wall minutes, blocked minutes, the stamp line (if any), every red with its judgement, and a Leftovers list (files, folders, processes or worktrees you left behind).
