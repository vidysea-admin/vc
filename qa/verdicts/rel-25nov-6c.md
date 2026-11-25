# Verdict - rel-25nov-6c (maker step 6c pre-push integration check, mode full)
Cycle checked: 0
Date: 2026-11-25 15:36 to 15:55 IST. Bound to D:/vc/.worktrees/vmain-merge, branch wave/vidysea-main-merge, head 4f320343c627516e0ca22d749daada42c01e93ee (read with `git rev-parse HEAD` at the start and again before this verdict: unchanged). Base: public head 3d2b0713 (vidysea/main); batch `3d2b0713..HEAD`, 66 commits, 55 files. Policy-Version: proportional-verification/2026-11-22.19.
Unit verdicts before this check: qa/verdicts/widget-served-by-api.md, llm-ollama-primary.md, kb-direct-read.md, all checked-PASS.

## Scope
- Product code of the batch (`git diff --stat 3d2b0713..HEAD -- . ':!qa' ':!docs'`): 16 files, 3762 insertions, 42 deletions: .dockerignore, .env.example, HANDOFF.md, apps/api/src/{index,main,server}.ts, apps/api/tests/main.test.ts, apps/widget/README.md, mcp/university-kb/src/{index,kb-client,kb-direct}.ts, mcp/university-kb/tests/kb-direct.test.ts, packages/db/src/client.ts, packages/db/tests/client.test.ts, packages/providers/src/index.ts, packages/providers/tests/ollama.test.ts.
- "Product code last changed at 1428f0c5; later commits touch only qa/ and docs/": CONFIRMED. `git diff --stat 1428f0c5..HEAD -- . ':!qa' ':!docs'` is empty (also without the TASKS.md exclusion). No newer product change is unchecked.
- Unchanged since base 3d2b0713 (empty diff): packages/engine, packages/schemas, packages/observability, apps/web, mcp/pathlynks, mcp/student-profile, scripts, config, contracts, package.json, pnpm-lock.yaml, pnpm-workspace.yaml, tsconfig.base.json. apps/widget differs by one README only.

## Rule .13-2 (closed list), which item applies
- (a) tier L by a security/auth/tenancy trigger or production data write: APPLIES. All three manifests are Tier L; kb-direct-read is a new production read path on a public route whose criteria C3/C5 are tenant isolation and fail-closed reads, and widget-served-by-api serves files on a public bind with hostile-path criteria. Judged a tenancy/security trigger, so the full suite runs once.
- (b) dependency bump or lockfile change: no. package.json files and pnpm-lock.yaml are empty in the diff.
- (c) conftest, shared fixture, test config or runner config: no.
- (d) affected-set tool uncertainty: not computed, because (a) already requires the full suite.

## Results (all RUN on the bound head, none reused; `pnpm test` per package through `bash scripts/vc-testlock.sh`, one at a time, no -x, no maxfail)
| package | exit | tests | pass | fail | skip | test time |
|---|---|---|---|---|---|---|
| packages/db | 0 | 517 | 517 | 0 | 0 | 4.6 s |
| packages/providers | 0 | 247 | 247 | 0 | 0 | 8.6 s |
| mcp/university-kb | 0 | 186 | 186 | 0 | 0 | 8.3 s (kb-direct pinned-hash test ran and passed) |
| apps/api | 0 | 1016 | 1016 | 0 | 0 | 75.4 s |
| packages/schemas | 0 | 129 | 129 | 0 | 0 | 1.3 s |
| packages/observability | 0 | 59 | 59 | 0 | 0 | 3.5 s |
| mcp/pathlynks | 0 | 82 | 81 | 0 | 1 | 1.7 s |
| mcp/student-profile | 0 | 12 | 12 | 0 | 0 | 1.7 s |
| apps/widget | 0 | 189 | 189 | 0 | 0 | 152.0 s |
| apps/web | 0 | 132 | 132 | 0 | 0 | 6.7 s |
| packages/engine | 1 | 2377 | 2331 | 1 | 45 | 68.2 s |
| TOTAL | | 4946 | 4899 | 1 | 46 | |

## The one red (packages/engine), judged a load flake of a timing assertion
- Test: tests/student-graph.test.ts :: "S13 fix-c1: promisesOutcome stays linear on a 20,000-char hostile obfuscation input". Failure: `AssertionError [ERR_ASSERTION]: hostile obfuscation inputs finish under 50 ms (took 53.2 ms)` (file line 1788).
- Not in qa/checkpoints/baseline-reds.md, so treated as new until shown otherwise. Evidence it is not the batch: `git diff --stat 3d2b0713..HEAD -- packages/engine` is empty (the test, the code under test and the file are byte-identical to the base), and at base 3d2b0713 the engine suite was 2332 pass, 0 fail (qa/verdicts/vidysea-main-merge-6c.md). The assertion is a wall-clock bound of 50 ms with a measured 53.2 ms on a shared laptop.
- Rerun alone (rule .17-2: one rerun, only the red, never the whole suite again), through the lock: the test by name, 3 runs (15:47:26, 15:47:37, 15:47:47), each exit 0, 3 of 3 pass. The whole file once (15:48:06): exit 0, 187 of 187 pass. No second full-suite run was made.
- Proposed for the maker (not written by this checker): record it in baseline-reds.md as flaky (load only), node id above, message hash not computed here.

## Typecheck, contracts, cheap checks
- `bash scripts/vc-testlock.sh pnpm -r --workspace-concurrency=1 typecheck`: exit 0, "Scope: 11 of 12 workspace projects", 15:48:40 to 15:50:30.
- `python contracts/verify_contracts.py` (through the lock): "no frozen contracts yet (research phase) -- PASS by vacuity", exit 0.
- `git diff --check 3d2b0713 HEAD -- . ':!qa/evidence'`: prints nothing. `git grep -n -E '^(<<<<<<<|>>>>>>>) ' -- . ':!qa/evidence'`: prints nothing.

## Collection check (run, every package, through the lock, one at a time)
`pnpm exec tsx --test --test-name-pattern '^__no_such_test__$' <the package's own test globs>` (widget: `node --test` with the same pattern). Every file imported, no test ran, each exit 0. Files: schemas 9, db 13, observability 6, providers 7, engine 69, pathlynks 3, student-profile 1, university-kb 6 (was 5 at base: kb-direct.test.ts is new), api 36, web 9, widget 5. The full run above also imported every file.

## RAM floor (1.0 GB free, per the brief)
- Dispatch readings 15:35 2259 MB; at 15:36:51 989 MB (under the floor): waited, readings 1108 (15:37:55), 1265 (15:38:26), 1727 (15:38:57) MB, then started. One wait of about 2 minutes, well inside the 15-minute and 3-wait bounds.
- Before each run: db 2231, providers 2264, kb 2032, api 1820, schemas 4436, observability 4414, pathlynks 4157, student-profile 4004, widget 3941, web 4077, engine 3900, engine reruns 3933 / 3685 / 3538, engine file 3100, typecheck 1916, contracts 3632 MB; collection runs 3223 to 4451 MB. No run started under the floor. No out-of-memory sign anywhere. No environmental failure; the kb-direct hash test against the knowledge-base checkout passed (not red).

## Baseline reds
The recorded baseline reds (scribe-per-fact, b18 hang, p1-runners and student-classify flakes) did not appear. The only red is the one above.

## Notes (not failures)
- Processes: tsx and pnpm through the lock, one at a time, each finished. No Start-Job, no background test job, no parallel test run. Two of my foreground calls ran past the 3-minute display limit (the widget real-browser tests, 152 s; the collection loop) and were moved to the background by the tool, still one process at a time.
- The engine suite created 18 untracked folders qa/evals/p1/reports/b22-test-* (all stamped 15:44 to 15:45, created by this run); removed with `git clean -fdq -- 'qa/evals/p1/reports/b22-test-*'` and nothing else, leaving the tree clean before the verdict. Nothing tracked was touched.
- No network call to any database or model; tests only. No setting or key value was printed.
- No scratch worktree or copy was created: the check ran in the bound worktree, as in the precedent.

VERDICT: PASS
STAMP: written after this verdict is committed, to qa/.6c-green (git-ignored, not committed); it records the tree of the verdict commit.
EXECUTOR: one Sonnet checker agent (claude-sonnet-subagent), fresh context
Leftovers: logs in the session scratchpad folder rel-6c; no worktrees, no processes, no tracked changes besides this verdict.
Metrics: start=2026-11-25T15:36:51+05:30 end=2026-11-25T15:56:00+05:30 wall_min=19 agent_min=unavailable blocked_min=2 suite_runs=1 repeat_runs=4 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=1150 mutants=0 defects_unit=0 defects_6c=0 prepush_wall_min=15 tests=4946 mode=full shards=1

## Follow-up: head 33958e71 (markdown-only commit after the PASS)
Checked: 2026-11-25T16:08:11+05:30. Fresh checker, bound to D:/vc/.worktrees/vmain-merge, branch wave/vidysea-main-merge. Question: does the 6c PASS above (head 4f320343, verdict commit 3a6b9d21) still hold for head 33958e71, under the identity rules of .8-2 (reuse only after full command/selection/input/config/runtime/dependency identity validation)? The earlier verdict text above is unchanged.

### What changed after the PASS
One commit, 33958e71 ("general wording in the knowledge-base key note; IP addresses removed from five notes"). `git diff --name-status 3a6b9d21 33958e71` gives exactly five files, all .md, all modified:
- qa/.delivery/briefs/devops-handover-plan.md
- qa/evidence/deploy-readiness.md
- qa/evidence/t057-demo.md
- qa/gates/kb-anon-key.md
- reports.md (repo root)
I read the whole diff (about 26 changed lines). It is wording only: IP addresses replaced by general phrases in four notes plus reports.md, and in the kb-anon-key gate note the key-handling detail made more general (some finding lines shortened). No code block, command, path, test id, Result/Evidence line or gate field the code reads was changed.

### Checks
1. Identity. `git rev-parse HEAD` = 33958e71bb2cfa03b4b7802081194c10966f45d6; `git status --short` empty. OK.
2. Diff. `git diff --name-status 3a6b9d21 33958e71`: the five .md files above, nothing else. OK.
3. Test-input search (RUN now). Searched tracked non-markdown files (`git grep -I` with `:!*.md`) for each of the five paths and file names, and for scanners of qa/**, qa/evidence/**, qa/gates/**, qa/.delivery/** or root *.md by pattern.
   - devops-handover-plan: no hit in any tracked non-md file.
   - deploy-readiness and t057-demo: hits only as plain text inside qa/.delivery handoff/request JSON and the qa/.delivery/local builder scripts (mk_wave1.mjs builds a request string; nothing opens the file). They are bookkeeping text, not test input.
   - kb-anon-key: hits only in qa/.last-tick and qa/stage-log.jsonl (log text). No source or test names it.
   - reports.md: hits only in .dockerignore (excludes it from the image) and in qa/.last-sweep and qa/issues.jsonl (log text). Nothing reads it.
   - Pattern scanners: the only code that reads qa/gates is apps/api/src/go-live-gate.ts, which opens fixed names (p1-u0-amendment-signatures.md, g-publish.md, g-prod.md, nights.md, a10-voice-gate.md; join(gatesDir, file) over a fixed list, no readdir or glob), plus tests that copy or point at the real qa/gates (anonymous-route, chat, chat-profile, go-live-gate tests): they go through that same fixed list. Other qa reads are fixed single files: qa/evidence/p1-u12/trace.md (acceptance-trace.test.ts), qa/evidence/a10-voice-20261016/report.md (go-live-gate tests), qa/evidence/t057/tool-first-inventory.md (packages/engine/src/ingest/routes.ts), qa/gates/g-real.md and real-transcripts-gemini.md (engine evals). None of these is one of the five changed files. The readdirSync/glob hits in tests (admin-sync migrations, auth src dir, coverage-report output dir) read src, migration or temp folders, not qa or root markdown. scripts/ holds no scanner of qa or root markdown. No test or script takes any of the five files as input.
   Result: no test takes a changed file as input.
4. Test run: NOT needed (step 3 found no test that takes a changed file as input), so none was run and the lock was not used. Free RAM read before deciding: 2.28 GB.
5. `git diff --stat 1428f0c5 33958e71 -- . ":!qa" ":!docs"`: one file, reports.md, 1 insertion, 1 deletion (one wording change in a status table row). Nothing else, so no unchecked product change. reports.md is a root markdown report, not product code, and step 3 shows nothing reads it (same treatment as the earlier sweep record in qa/.last-sweep, which reused a 6c run under "non-qa diff empty except reports.md").
6. `python contracts/verify_contracts.py`: "no frozen contracts yet (research phase) -- PASS by vacuity", exit 0 (RUN now).

### Reused versus run now
- Reused from the first run (identity holds): the full-suite result (4946 tests, 4899 pass, 46 skip, 1 load-flake red that passed alone 3 of 3), the typecheck (exit 0), and the collection and contract checks. Identity: product code and tests are byte-identical between 4f320343 and 33958e71 (step 5: only a root markdown report differs, and no qa or docs file the code reads changed), no package.json, lockfile, fixture, test config or runner config changed, same runtime and dependencies, same policy version. A different bookkeeping or docs SHA alone does not invalidate the evidence (.8-2).
- Run now: steps 1, 2, 3, 5 and 6 above. No test, no typecheck, no suite re-run (none required by steps 3 or 5).

### Stamp note
The commits after the 6c stamp touch only markdown outside the stamp keep-list, so the old stamp would not cover this head. This follow-up PASS covers head 33958e71, and the stamp is re-issued on the tree of the verdict commit that carries this section.

VERDICT (head 33958e71): PASS
Evidence reused from the 4f320343 run, validated under .8-2; this commit changes wording in five markdown notes only and nothing in them is test or code input.
Metrics: start=2026-11-25T16:08:11+05:30 end=2026-11-25T16:08:11+05:30 suite_runs=0 repeat_runs=0 mutations=0 tests=0 mode=follow-up-identity-check

## Follow-up 2: head 93c2adab (one more markdown-only commit)
Checked: 2026-11-25T16:12:25+05:30. Same method as the first follow-up above; earlier lines unchanged.

- Head: 93c2adab24ca8eaae1eb1140b504459720f0f364, on top of the first follow-up verdict commit dee58e27. `git status --short` empty before the check.
- Changed since dee58e27: `git diff --name-status dee58e27 93c2adab` gives exactly one file, modified: qa/gates/kb-anon-key.md. I read the whole diff (5 changed lines). It is wording only: the "Blocks" line, two "Facts" lines and the two option lines were made more general (vendor-specific phrasing removed). No field the code reads, no path, line reference or Answered line changed.
- Step 1 (head, clean tree): OK.
- Step 2 (diff is exactly that one file): OK, no other file.
- Step 3 (test input): RUN again for this one path, `git grep -n -I -e "kb-anon-key" -- . ':!*.md'`: hits only in qa/.last-tick and qa/stage-log.jsonl (log text). No source, test or script names it, and go-live-gate.ts opens a fixed list of other gate files with no directory scan. The first follow-up result stands.
- Step 4: `git diff --stat 1428f0c5 93c2adab -- . ":!qa" ":!docs"` shows reports.md only (1 insertion, 1 deletion), as before. No unchecked product change.
- Step 5: `python contracts/verify_contracts.py`: "no frozen contracts yet (research phase) -- PASS by vacuity", exit 0.
- Reused: the 4f320343 full-suite, typecheck and collection evidence, under the same .8-2 identity as the first follow-up (product code and tests byte-identical). Run now: the five steps above. No test, typecheck or suite run (no reason from steps 2 or 3).

VERDICT (head 93c2adab): PASS
Metrics: start=2026-11-25T16:12:25+05:30 end=2026-11-25T16:12:25+05:30 suite_runs=0 repeat_runs=0 mutations=0 tests=0 mode=follow-up-identity-check
