# engine-stale-tests pre-check on the repaired head (T-074)

Tested commit: bfde391c738b4899ca03d008d145f4e5b4be024a (branch wave/engine-stale-tests). It changes ONE file against a7f0e3de: packages/engine/tests/scribe-per-fact.test.ts (senior review items E1 and E2; review at `qa/evidence/engine-stale-tests/senior-review.md`). No product code changed; no new file; no existing assertion removed or weakened (the diff only wraps the forging wrapper so it records the configs it forges, and adds assertions).

Every run went through `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash <script>`, commands from packages/engine with `--test-timeout=60000 --test-force-exit`. Run window 2026-11-22T20:47 to 21:00 IST (free RAM 2.28 GB at lock acquisition).

## Identity of the files (git ls-tree)

| file | blob at bfde391c | blob at 8d9a41b4 / a7f0e3de |
|---|---|---|
| packages/engine/tests/b18-suppression-outcome.test.ts | b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2 | b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2 at both |
| packages/engine/src/scribe/graph.ts | 9c72b03783082f7ff0e44b8d6e1d83c0d8481661 | same at 90930699, 8d9a41b4, a7f0e3de |
| packages/engine/tests/scribe-per-fact.test.ts | 87ceeb605cc335c43323ede2cc1d40d129e10f72 | 2427f99a... at 8d9a41b4, 22852342... at a7f0e3de |

The b18 file is byte-identical (same blob id) to the head its whole-file run was taken on (8d9a41b4: 126 tests, 81 pass, 0 fail, 0 cancelled, 45 skipped; `precheck-8d9a41b.md`), so that run and the b18 mutant rows (a1, a2, a3, b) keep their records. They are not rerun.

## Runs on bfde391c

| command (cwd D:/vc/.worktrees/engine-stale-tests/packages/engine) | exit | tests | pass | fail | skipped |
|---|---|---|---|---|---|
| `npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` (run 1) | 1 | 48 | 47 | 1 | 0 |
| same, rerun once (second lock call) | 1 | 48 | 47 | 1 | 0 |
| `pnpm run typecheck` | 0 | | | | |

The one failing test in both runs is NOT one of the repaired tests and NOT a new one: "ISS-t-018-rev-2: recordRejectReasons' own insert is bound to the SAME (short) outer writerDeadlineMs, not the package's full 60s default" (scribe-per-fact.test.ts:558), `FencedWriterDeadlineError` at graph.ts:619, a deadline test of about 200 ms that the plan lists as load-sensitive on this machine (plan, "Out of scope": failed 3 of 3 runs alone). It passed in the whole-file runs on 8d9a41b4 and a7f0e3de (47 and 48 pass, taken at 4.4 GB free RAM) and failed in both runs here (taken at 2.28 GB free RAM, other jobs on the machine). The comparison of that test alone on bfde391c, a7f0e3de and base da97efbb is in the section "ISS-t-018-rev-2" below. The other 47 tests, including all six repaired tests and the T-062 test, pass.

## E1 and E2 in the test file

E1 (config forgery, scribe-per-fact.test.ts "T046 serialized configurable actor fields cannot grant edit authority"): the wrapper now records every config it forges; after `resumeScribe` the test asserts `forgedConfigs.length >= 1` and that every recorded config carries `counsellorId` `FORGED_CONFIG` and `approvalMetadata.counsellorId` `FORGED_CONFIG`. Red first: in a copy (D:/vc/.worktrees/est-falsify/m-b detached at bfde391c) with the wrapper not installed (the text `h.graph.invoke = ` removed so the wrapper is built and never assigned), the test goes red: `AssertionError [ERR_ASSERTION]: the forging wrapper ran: resumeScribe called graph.invoke through the property`, 1 test, 0 pass, 1 fail, exit 1. Copy restored (diff empty).

E2 (nested second graph, "T046 private invocation metadata cannot authorize nested second graph sharing DB student and thread"): what the product does, read from a probe run that printed the claims after the refusal and was then replaced by the assertions: after the refusal exactly ONE claim exists, the winner claim `resumeScribe` took before it invoked, with `approvalMetadata.counsellorId` `outer-actor`; no fact is written. The test now asserts `claims(h).length === 1` and that claim's `approvalMetadata.counsellorId === "outer-actor"`, with a comment saying so. The product was not changed.

## Falsification rerun on bfde391c (rows whose proof runs scribe-per-fact.test.ts)

One detached copy per mutant, each at bfde391c with the earlier install; one product edit each; the named test run as a single node; each copy restored (diff empty) after its run. One lock call (round6).

| row | copy | edit | result |
|---|---|---|---|
| E1-red | m-b | wrapper not installed (test file) | RED: `the forging wrapper ran: resumeScribe called graph.invoke through the property`; 1 test, 0 pass, 1 fail |
| c | m-c | graph.ts:229 takes the actor from `runtime.configurable?.approvalMetadata` | RED: `ApprovalResponseError: approval: winning decision metadata differs from current proposal`; "T046 serialized configurable actor fields cannot grant edit authority" |
| d | m-d | graph.ts:143 and :228 binding comparisons removed | RED: `AssertionError: Missing expected rejection.`; "T046 private invocation metadata cannot authorize nested second graph ..." |
| e | m-e | graph.ts:139 `if (!authority) return;` | RED: `AssertionError: Missing expected rejection.`; "T-062 bare graph invoke without startScribe/resumeScribe is refused before any provider call, fact or claim" |

Rows a1, a2, a3 and b run only the b18 file (blob b70c99dc... unchanged), so they keep the records in `falsify-8d9a41b.md`.

## Is the node-level binding check at graph.ts:228-230 reached by any test? (review item, search answer)

None found. `ApprovalResponseError` is asserted at scribe-per-fact.test.ts:200, 391, 624, 625, 660 and 829 and nowhere else in packages/engine/tests or apps/api/tests; read one by one, none builds a graph, db, tenant, student or thread that differs from the one `resumeScribe` bound (the only test that builds a second graph is the nested test at :664, which is refused earlier at graph.ts:143). A search for `approvalBindings` and `approvalInvocation` in packages/engine/tests, apps/api/tests and mcp finds only a comment in the nested test. This is a reading and a grep, not a mutant run.

## ISS-t-018-rev-2 and the green re-run (round 11)

Round 11, 2026-11-23T10:57 to 10:59 IST, one lock call (`VC_TESTLOCK_SLOTS=1 VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash D:/vc_tmp/engine-stale-tests/round11.sh`), free RAM 3.09 GB at acquisition, C: 7.3 GB free, TEMP on D:. Commands from packages/engine with `--test-timeout=60000 --test-force-exit`, unpiped, output to logs under D:/vc_tmp/engine-stale-tests/ (r11-*.log). An earlier attempt the same morning (round 10) produced no test output, only fork failures and Win32 error 1455 (out of memory); it is environmental and gave no result.

| run | head | command | exit | tests | pass | fail | skipped |
|---|---|---|---|---|---|---|---|
| whole file | bfde391c | `npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` | 0 | 48 | 48 | 0 | 0 |
| single x3 | bfde391c | same plus `--test-name-pattern="ISS-t-018-rev-2"` | 0 each | 1 | 1 | 0 | 0 |
| single x3 | a7f0e3de (copy m-e, detached, diff empty) | same | 0 each | 1 | 1 | 0 | 0 |
| single x3 | da97efbb (base, worktree int22nov-base) | same | 0 each | 1 | 1 | 0 | 0 |

Reading. The test passes 9 of 9 alone on the repaired head, the previous head and the base, and the whole file passes 48 of 48 on bfde391c once free RAM was 3 GB. It failed in the two earlier whole-file runs at 2.28 GB free RAM with other jobs on the machine (`FencedWriterDeadlineError` at graph.ts:619, a roughly 200 ms deadline). The test body and `graph.ts` are the same on all three heads for that path, so no change of this unit can have caused it. Classification: timing flake under load (the plan's out-of-scope list already names it as load-sensitive). It is not fixed here (out of scope) and not claimed as passing under load; the pass is at 3 GB free RAM. Every acceptance criterion now has a green per-fact pre-check on bfde391c, and the typecheck line (exit 0 on bfde391c) is in the table above.
