# /checker 6c pre-push integration check — integrate/vc-22nov (T-068 + T-069 merged)

You are /checker. Read your protocol first: C:/Users/Lenovo/.claude/skills/checker/SKILL.md (maker step 6c). Fresh context, read-only toward the code.

## Bound tree
- Worktree D:/vc/.worktrees/integrate-22nov, branch integrate/vc-22nov. Check the head named in your dispatch message; if `git rev-parse HEAD` differs, stop and report.
- Work only in this worktree. D:/vc (root), D:/vc/.worktrees/vc-completion and every other worktree belong to other sessions: never edit, stash, reset or clean them.
- Base: da97efbb (the committed head of codex/vc-completion). `git log --oneline da97efbb..HEAD` lists the batch:
  - merge of wave/widget-stitch-layout (T-068, verdict qa/verdicts/widget-stitch-layout.md, PASS cycle 0)
  - merge of wave/kb-content-query (T-069, verdict qa/verdicts/kb-content-query.md, PASS cycle 0)
  - one merge conflict, TASKS.md only (both task rows kept)
- Product files in the batch: .env.example; apps/widget (README.md, package.json, src/vc-widget.js, tests); mcp/university-kb/src/kb-client.ts and source-kind.ts with their tests.

## What to run
- Policy proportional-verification/2026-10-19.17. The owner (Umesh, chat 2026-11-22) asked for ONE full suite on this merged head. So run mode=full: the full suite and the collection check, no -x and no --maxfail. Also `pnpm -r typecheck` (or `tsc --noEmit` per package) and `python contracts/verify_contracts.py`.
- The worktree has no node_modules. Install first with `pnpm install --frozen-lockfile --offline`. If the local store lacks a package, `pnpm install --frozen-lockfile` is allowed. The lockfile must not change, and `git status --porcelain` must stay empty.
- Run tests only through `bash D:/vc/scripts/vc-testlock.sh <cmd>` from each package directory. Long waits on the shared lock are normal: wait, do not quit, and count the wait as blocked_min.
- At most one full-suite rerun in this check. A red that passes on that rerun is rerun alone, never the whole suite again.

## Judging a red
- Compare with qa/checkpoints/baseline-reds.md (same baseline sha, node id and message hash).
- A red in a test or code path that the batch's product files can reach is a FAIL: name the test and the file.
- A red the batch cannot reach (its package and the workspace files it imports are byte-identical to da97efbb; show `git diff --stat da97efbb HEAD -- <paths>`) is not this batch's. It still counts as new until it is shown on the base. To show it you may create ONE detached worktree of da97efbb at D:/vc/.worktrees/int22nov-base and run that one test file there. Leave that worktree in place and list it under Leftovers.

## Environment
- C: is 99% full (about 8 GB free) and holds the pagefile. Print free RAM and free disk before the suite.
- A package that dies with out-of-memory, a heap error, a killed worker or a lock timeout, and not with an assertion, is BLOCKED-PROCESS: never PASS and never a code FAIL. Rerun that one package alone with lower concurrency once before deciding.
- Never connect to Pathlynks Postgres, MongoDB, GitHub, the knowledge base or any other live service. Do not load D:/vc/.env. Kill only PIDs you started.
- Do not edit code, tests, docs or .claude/**. Do not delete anything outside this worktree. Do not run `git push`.

## On green
- With this worktree as the working directory, run `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --stamp-6c-green`. NEVER commit qa/.6c-green.
- Write qa/verdicts/int-22nov-6c.md: verdict word, per-package pass/fail/skip counts, the exact commands, and a Metrics line with `prepush_wall_min=<n> tests=<n> mode=full shards=<n>`. Commit only that file with a narrow pathspec. End the commit message with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- On red or BLOCKED-PROCESS: write the same verdict file with the evidence, commit it the same way, and do not stamp.

## Return
The verdict word first. Then the head sha, per-package counts, total pass/fail/skip, wall minutes, blocked minutes, the stamp line (if any), every red with its judgement, and a Leftovers list (files, folders, processes or worktrees you left behind).
