# Verdict - int-22nov-6c (pre-push integration check, maker step 6c), second pass
Cycle checked: 0
Date: 2026-11-22. Bound to D:/vc/.worktrees/integrate-22nov, branch integrate/vc-22nov. Head checked 156da74a (= ef62203d plus one commit touching only qa/verdicts/int-22nov-6c.md, verified with `git show --stat`). Base da97efbb. Batch: T-068 widget-stitch-layout + T-069 kb-content-query. Earlier verdict (BLOCKED-PROCESS, first pass) kept at qa/verdicts/int-22nov-6c.r0-1.md.

VERDICT: PASS (6c pre-push check at the .13-1 policy-default scope). Stamp written: `6c-green: bf01f8fa7e0789e480b36b07c38276198ed586f1` (qa/.6c-green, not committed).
EXECUTOR: claude checker subagent (fresh context, read-only toward code). Policy proportional-verification/2026-10-19.17.

## Why scoped, not full
No .13-2 trigger: no lockfile or dependency change (`git diff da97efbb HEAD -- packages pnpm-lock.yaml package.json tsconfig.base.json` is empty; apps/widget/package.json is a version string 1.1.0 to 1.2.0 only), no conftest, shared fixture or runner config change, no security/auth/tenancy or data-write unit (T-069 is tier L for config and timing, which is not on the closed list), the set tool is Python-only and reported no uncertainty. The full engine suite is the .13-3 backstop and cannot finish today (pre-existing hang below). The owner's one-full-suite request was run by the first pass: every package green except packages/engine, which cannot complete on base or head.

## What I ran (all through `bash D:/vc/scripts/vc-testlock.sh`, from the package dir, on this head) vs reused
- RAN, behaviour-scoped set (the two batch packages plus the one importer of mcp/university-kb, apps/api): apps/widget 151 / 151 / 0 / 0 skip; mcp/university-kb 118 / 118 / 0 / 0; apps/api 913 / 913 / 0 / 0 (tests / pass / fail / skip).
- RAN, typecheck (`pnpm run typecheck`), exit 0 in all ten packages that have the script: schemas, db, observability, providers, engine (3 tsconfigs), mcp/pathlynks, mcp/student-profile, mcp/university-kb, apps/api, apps/web. apps/widget has no typecheck script.
- RAN, collection check (`tsx --test --test-name-pattern '^__no_such_test__$' <package test globs>`, imports every test file and runs no test): schemas 9 files, db 13, observability 6, providers 7, pathlynks 3, student-profile 1, university-kb 5, engine 69 (tests/ and evals/, the b18 file imports and does not hang), web 7, widget 5 (node --test), all exit 0, 0 fail. apps/api: this instrument stalled (14 of 29 files had printed when `timeout 400` killed it, exit 124); that is an instrument limit, not a product red, and api's import proof is the full 913-test run above (all 35 test files load and pass in 73 s).
- RAN, `python contracts/verify_contracts.py`: PASS by vacuity.
- RAN, base proof (item 1, below). REUSED nothing for the pass: the first pass's logs were read only for the two load flakes and for message text (identity not validated for reuse, so not counted). Packages the batch cannot reach (schemas, db, observability, providers, engine, pathlynks, student-profile, web) were not re-executed beyond typecheck and collection: their test inputs are byte-identical to base and the first pass showed them green (not counted as my evidence).

## Reachability (engine)
`git diff --stat da97efbb HEAD -- packages/engine` is empty (0 bytes); `git diff da97efbb HEAD -- packages pnpm-lock.yaml package.json tsconfig.base.json` is empty. Engine imports nothing from apps/widget or mcp/university-kb (grep of `from ...university-kb` in engine src, tests and evals: no hit); apps/api is the only importer of @vc/mcp-university-kb and its 913 tests are green.

## Pre-existing reds (base da97efbb), recorded in qa/checkpoints/baseline-reds.md (commit 4591daac, before the stamp)
- tests/scribe-per-fact.test.ts, 47 tests: on base 45 pass / 2 fail (T046 private invocation metadata ..., T046 serialized configurable actor fields ...); on head 45 / 2, same names. Message hash c5b96da3ae27eef1 (ProviderAuthorizationRefusedError at src/scribe/graph.ts:170).
- tests/b18-suppression-outcome.test.ts: HANG on base. `timeout 240` ended it, exit 124 at 232 s, no assertion. Last passing test: "T-045 approved history: unscoped graph cannot query or disclose even an empty authorized-looking profile"; stuck at "T-045 graph invocation abort during held leaf preflight prevents actual late execution" (line 414). The same file hangs on head per the first pass; engine bytes are identical so I did not re-hang it on head.
- Two load-only flakes (B22 offline E1 CLI; TF-5 ReDoS classifyIntent) recorded as flaky from the first pass's logs, which show them passing alone on base and head (76/76, 14/14). I did not rerun them myself.
None is reachable from the batch; none is in the behaviour-scoped set.

## For the owner
The stamp covers the batch; it does not make engine green. A full engine run still hangs at b18 on the base branch: until codex/vc-completion fixes it, `pnpm test` in packages/engine cannot be a pre-push gate or a backstop, and the "one full suite" you asked for can only be completed for the other ten packages.

PROPOSED-ISSUE: packages/engine tests/b18-suppression-outcome.test.ts hangs forever at "T-045 graph invocation abort during held leaf preflight prevents actual late execution" (line 414) on base da97efbb; no test timeout, so the whole engine suite never completes. Owner: codex/vc-completion.
PROPOSED-ISSUE: packages/engine tests/scribe-per-fact.test.ts, 2 failing tests ("T046 private invocation metadata cannot authorize nested second graph ..." and "T046 serialized configurable actor fields cannot grant edit authority") fail with ProviderAuthorizationRefusedError at src/scribe/graph.ts:170 on base da97efbb. Owner: codex/vc-completion.
PROPOSED-ISSUE: packages/engine has no per-test timeout (node `--test-timeout=0`), plus two load-sensitive tests (evals/p1-runners.test.ts "B22 offline E1 CLI" 30 s; tests/student-classify.test.ts "TF-5 ReDoS" timing assert) fail only under full-suite load. Owner: codex/vc-completion.

Metrics: start=2026-11-22T12:37:00+05:30 end=2026-11-22T13:30:00+05:30 wall_min=53 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=3180 mutants=0 defects_unit=0 defects_6c=0 prepush_wall_min=40 tests=1182 mode=scoped shards=1
