# Manifest - kb-direct-scale-path (corpus-size alarm for the direct knowledge-base read: one bounded read of turn ids after the first search, then at most once an hour)
**Contract:** none new. Ground truth for the criterion below: criterion C1 of the readiness plan for this queue row (quoted verbatim), the owner's approval of the row (D-156 item 6) and the maker's scope choice "alarm only" (D-158 item 7). `qa/contracts/` was not edited.
**Goal task:** none (queue row `kb-direct-scale-path`, approved 2026-11-25)
**Date:** 2026-11-25
**Issues addressed:** none closed (related ledger row ISS-kb-direct-read-10 stays open: this unit is the alarm, the in-process turn cache is not built)
**Executor:** claude-sonnet-subagent (one builder, resumed once for the review repair; worktree `D:/vc/.worktrees/kb-scale-alarm`, branch `wave/kb-direct-scale-path`)
**Fix cycle:** 0
**Dual check:** no (the body of `scopedRead`, `mcp/university-kb/src/kb-direct.ts` lines 313-351, is unchanged and the alarm read goes through that one helper; the route tool gives no floor for this diff: `{"floor":null,"dual":false,"rules_fired":[]}`)
**Persona walk:** skip (no screen changed)
**Status:** checked-PASS

Policy-Version: proportional-verification/2026-11-22.19

## Acceptance criteria (verbatim from the brief)
- **C1.** Corpus-size alarm that does not depend on the question. After the first search, and then at most once per hour of the injected clock, the client makes ONE bounded read of turn ids only for the tenant (through `scopedRead`) and logs `kb_direct_corpus_size` with a count; at 80 percent of the 5000 ceiling or more it also logs `kb_direct_corpus_near_ceiling`. A corpus over the ceiling logs its own count-only event and does NOT make a search unavailable; any error in this read never changes a search's result. Logs hold event name and counts only (existing test C10 "logs hold event names and counts only" stays green).
  - Verify (one new test, run in `mcp/university-kb`): `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C12 scale: corpus-size alarm" tests/kb-direct.test.ts`

## What this unit does not prove
- **A log line is the only signal.** Nothing pages or mails anyone. An alert rule has to be set where the logs are read. The rule that matches this code: `kb_direct_corpus_near_ceiling` OR `kb_direct_corpus_over_ceiling` OR a repeated `kb_direct_corpus_check_failed` whose code is a timeout.
- **A slow alarm read is itself a scale signal, and it shows as a failure line.** The alarm read has its own time limit (`maxTimeMS` = the smaller of 1500 ms and what is left of the read deadline). On a corpus too large or too slow to list in that time the unit logs `kb_direct_corpus_check_failed` with a code, not a size. That is why the alert rule above includes it.
- **`count: 5001` means "more than 5000", not a count.** The read stops one row past the ceiling.
- **The hour is per process.** Each API process keeps its own clock and makes its own read; a restart reads again after its first search. A process that never searches never logs a size.
- **The search limit itself is unchanged.** A question that matches more than 5000 turns is still answered "unavailable" by the existing rule (test "follows a search that ends unavailable on more than 5000 matches, once" pins both facts: the search is unavailable for the old reason, and the alarm logs once). The in-process turn cache that would lift that limit is NOT built; it is the owner's open choice.
- **No real database was read.** Every test uses a fake database handle and an injected clock. No live run, no knowledge-base document was opened.
- **Tests run:** the whole `mcp/university-kb/tests/kb-direct.test.ts` (81 tests) and the `kb-direct A2` tests of `apps/api/tests/main.test.ts` (20 tests). No other file and no full suite.
- The pinned-hash test in `kb-direct.test.ts` (about line 926) depends on the knowledge-base checkout being present on the machine (ledger ISS-kb-direct-read-11). It passed here; on a machine without that checkout it behaves as that ledger row says.

## What changed
Four commits on top of f8342c5e: eb87c2a3 (tests, red), d8255305 (alarm), 6090678a (repair tests), 24003707 (repair). `git diff --numstat f8342c5e 24003707`: `kb-direct.ts` 62 added / 2 removed; `kb-direct.test.ts` 275 added / 0 removed (no existing test line was edited).
- `mcp/university-kb/src/kb-direct.ts`, the only source file:
  - constants near lines 94-96: `CORPUS_CHECK_INTERVAL_MS` (one hour) and `CORPUS_ID_PROJECTION` (`_id` and `tenantId` only);
  - `runSearch` takes a third argument `reached`, so `search` knows whether the database handle was opened;
  - new `checkCorpusSize`: ONE read, `scopedRead(db, ctx, "turns", {}, { max: 5000, projection })`, then the log lines `kb_direct_corpus_size {count}`, and `kb_direct_corpus_near_ceiling {count}` at 4000 or more, or `kb_direct_corpus_over_ceiling {count: 5001}`; any error becomes `kb_direct_corpus_check_failed {code}`;
  - new `scheduleCorpusCheck` (about lines 621-639): skips when a check ran less than an hour ago by the injected clock (a clock that moved backwards does not hold it off), skips when one is running, and starts the read with `setImmediate`, so it never starts in the same event-loop turn as the search that triggered it;
  - `search` calls `scheduleCorpusCheck()` in its `finally`, only when the handle was opened.
- `mcp/university-kb/tests/kb-direct.test.ts`: 13 new tests named `C12 scale: corpus-size alarm ...` (6 in eb87c2a3, 7 in 6090678a).
- No new file, no new setting, no write, no index, no second read helper.

## Decisions
- **Alarm only (D-158 item 7).** The turn cache moves the limit from about 5000 matching turns per question to about 20000 turns in the corpus and keeps word lists in memory. That is the owner's choice and is not built.
- **Through the one existing helper.** The alarm read uses `scopedRead`, so the tenant filter, the bound, the returned-row tenant check and the read-only rule are the helper's, not a second copy.
- **The alarm never touches a search result.** It is scheduled after the search has produced its result, on a later event-loop turn, and every failure of it ends in one count-only log line.
- **No setting.** One hour and 80 percent are constants. A setting can be added when someone needs a different value.
- **Why `setImmediate` (repair).** Round one deferred the read by one microtask. Existing tests that assert right after `await search()` stayed green only by ordering luck. With `setImmediate` an assertion made right after the search can never see the alarm's read or its log line; a new test pins that ("does not start until the event loop turns, however many microtasks pass").

## Verification scope
Tier: M (one shared module on the knowledge-base read path, several behaviours; no L trigger: the tenancy helper's body is unchanged, no write, no setting, no concurrency primitive beyond one `setImmediate`)
Round: 2 files, 1 criteria, est 45 min - one source file and its test file, 13 new tests, one review repair.
slow-plan: one source file cannot be split further; the estimate covers the build plus one review repair (5 findings, 7 more tests).
Owners: university-kb (one builder)
Base / checked state: base f8342c5e; code head 24003707 (`2400370746abe559af0d32223430b6d8a278216a`); the manifest commit follows and changes only this file.
Gate answers: `qa/gates/mongo-host.md` B12 (the knowledge-base database is read-only for VC) is kept: the unit adds one bounded read and no write or index. No gate is changed.
Affected tests / full-suite trigger: `mcp/university-kb/tests/kb-direct.test.ts` (whole file, 81 tests, 13 new) and the `kb-direct A2` tests of `apps/api/tests/main.test.ts` (20 tests: the launcher builds the direct client that now also makes the hourly read). No full suite; no full-suite trigger applies.
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm logs the size at 3999, adds near-ceiling at 4000 and 5000, and its own event at 5001; a search still answers" — the size line and both threshold events at the boundary values, with the search result beside them
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm does not depend on the question and never reads before the first search" — the alarm is independent of the question text and makes no read before a search
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read that throws leaves the search result exactly as it is, with a count-only failure line" — an alarm read that throws leaves the search result untouched and logs counts only
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read that is slow does not delay the search" — a slow alarm read adds no time to the search
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm makes one read for two searches at once, and one more only after an hour of the injected clock" — one read for concurrent searches and one more only after an hour of the injected clock
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read that returns a row of another tenant is an error line, never the row's content" — a row of another tenant from the alarm read becomes an error line with no content
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read does not start until the event loop turns, however many microtasks pass" — the read starts on a later event-loop turn, never beside the search's own assertions
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm runs again when the injected clock has moved backwards since the last check" — a clock that moved backwards does not hold the check off
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm follows a search that ends unavailable on more than 5000 matches, once" — over the ceiling the search keeps its existing unavailable answer and the alarm logs once
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm follows a search that hit its deadline after the handle opened" — a search that timed out after the handle opened still gets its one alarm read
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm does not follow a search whose handle could not be opened" — no alarm when the handle never opened
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read that rejects after the search returned gives no unhandled rejection and one fixed-code line" — a late rejection is handled and logged with a fixed code
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read that never settles ends at the read deadline, blocks no search and starts no second read inside the hour" — a read that never settles ends at its deadline and blocks nothing
Tests[C1]: mcp/university-kb/tests/kb-direct.test.ts (the 68 existing tests of the file, run in the same command: they pin what must not move, among them the C10 "logs hold event names and counts only" test, the 256-read test and the tenant-mismatch test) — existing behaviour of the read path that must not move, run in the same command
Tests[C1]: apps/api/tests/main.test.ts::"kb-direct A2" (the 20 tests with that prefix, run by name pattern: the launcher path that builds and closes the direct client) — the launcher path that builds, uses and closes the direct client
Falsify[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm logs the size at 3999, adds near-ceiling at 4000 and 5000, and its own event at 5001; a search still answers" red@eb87c2a3 green@24003707 — at eb87c2a3 the assertion on the log lines failed: actual `[]`, expected `[{ event: kb_direct_corpus_size, count: 3999 }]`
Falsify[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm read does not start until the event loop turns, however many microtasks pass" red@6090678a green@24003707 — at 6090678a (microtask deferral) "no alarm read in the same turn as the search": `1 !== 0`
Falsify[C1]: mcp/university-kb/tests/kb-direct.test.ts::"C12 scale: corpus-size alarm runs again when the injected clock has moved backwards since the last check" red@6090678a green@24003707 — at 6090678a the read count after the clock moved back: `1 !== 2`
Pre-check[C1]: 24003707 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/kb-direct.test.ts` (in mcp/university-kb) -> pass 81, 0 failed, 0 skipped t=5.97 blobs=mcp/university-kb/tests/kb-direct.test.ts:dcc3ce3
Pre-check[C1]: 24003707 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="kb-direct A2" tests/main.test.ts` (in apps/api) -> pass 20, 0 failed t=31.86 blobs=apps/api/tests/main.test.ts:edeed85
Metrics: start=unavailable end=2026-11-25T17:23:48+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=1 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=unavailable mutants=0 defects_unit=unavailable defects_6c=unavailable

Notes on the Metrics line: the builder was dispatched at about 16:47 IST (D-158, Result line). Its last three runs waited for free memory (floor 1.0 GB) for some minutes; the wait was not measured, so `blocked_min` is not a measurement. The falsification is the three red-then-green commit pairs above (tests committed first, D-158 item 8); no source mutant was run by the maker.
Typecheck: `tsc --noEmit` in `mcp/university-kb` at 24003707, exit 0.

## How to verify (commands + expected)
- In `mcp/university-kb`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C12 scale: corpus-size alarm" tests/kb-direct.test.ts` -> expected: 13 pass, 0 fail.
- In `mcp/university-kb`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/kb-direct.test.ts` -> expected: 81 pass, 0 fail.
- In `apps/api`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="kb-direct A2" tests/main.test.ts` -> expected: 20 pass, 0 fail.
- `git diff f8342c5e 24003707 -- mcp/university-kb/src/kb-direct.ts` -> expected: no hunk inside `scopedRead` (lines 313-351), no second `.find(` outside that helper, no write call.
- Hostile variants worth trying in a copy: return a row of another tenant from the alarm read; make the alarm read throw, reject late, or never settle; drop the hourly guard; move the alarm back to a microtask. Each has a test above that should go red.

## Test selection (haiku)
One selector agent (Explore, haiku) read the diff, the criterion and the candidate list. Its result, condensed by the maker (the selector's own lines were not kept verbatim):
- Tests: every changed behaviour is covered inside `mcp/university-kb/tests/kb-direct.test.ts`, so the whole file is the set; plus six `kb-direct A2` tests of `apps/api/tests/main.test.ts`, which are inside the 20-test pattern run above.
- Dropped: `packages/db/tests/client.test.ts` (it covers `openKbReadOnlyDb`, which this diff does not touch); the other A2 and C tests the selector did not name are run anyway by the two commands above.
- Sibling: `apps/api/src/main.ts:304` changed in effect (one extra hourly read through the same opened handle; no line of that file is edited). `mcp/university-kb/src/index.ts:62` not affected. `mcp/university-kb/src/kb-direct.ts:537` not affected.
- Risk the selector raised: three existing tests assert directly after `await search()` (the 256-read test, the tenant-mismatch repair test, the `clean.logs` repair test). Answered by the `setImmediate` repair and its test; all three and the pinned-hash test pass at 24003707.

## Capability coverage
Needs only node, tsx and the repo's test-lock script. No browser, no live service, no database, no model call.

## Live browser evidence
Not UI-touching.

## Review
Senior review of d8255305 (fresh-context agent, read-only): verdict **Warning**, five findings. All handled in 6090678a and 24003707; the repair itself was not reviewed again, so the checker reads it fresh.
- **Finding 1, test gap** (a search over the ceiling, a search that hit its deadline, a handle that failed to open): three tests added ("follows a search that ends unavailable on more than 5000 matches, once"; "follows a search that hit its deadline after the handle opened"; "does not follow a search whose handle could not be opened").
- **Finding 2, the alarm read can time out on exactly the corpus it should report:** no code change. Recorded as a limit above: a repeated `kb_direct_corpus_check_failed` with a timeout code is itself the scale signal and belongs in the alert rule.
- **Finding 3, `count: 5001` reads like a count:** a code comment was added at the log call ("5001 means more than 5000, not a count: the read stops one row past the ceiling"), and the alert rule above names the over-ceiling event.
- **Finding 4, a clock that moves backwards could hold the check off for a long time:** the guard now skips only when the elapsed time is between zero and one hour; one test added.
- **Finding 5, a late rejection or a read that never settles:** the read's promise chain now always ends in a handler and clears the running flag; two tests added ("gives no unhandled rejection and one fixed-code line"; "ends at the read deadline, blocks no search and starts no second read inside the hour").
