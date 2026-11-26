# Verdict - kb-direct-scale-path (Mode A, cycle 0, single coordinator)
Date: 2026-11-25 · Code head checked: 24003707 (manifest commit 758420f2 changes only the manifest) · Base f8342c5e · Policy proportional-verification/2026-11-22.19
Cycle checked: 0

## Check plan
Logic changed in one shared module (read path), no UI, no live service, no model call. Plan: (1) diff scope read; (2) re-run C1 verify command; (3) reuse the maker's two Pre-check lines after identity check; (4) hostile probes in a copy, one batched runner; (5) floor falsification plus 2 mutants in own copies. `tick.mjs --route f8342c5e..24003707` -> `{"floor":null,"dual":false}`; merge-base with the integration branch equals f8342c5e.

VERDICT: PASS
SCOREBOARD: 1/1 criteria met (C1), 0/0 invariants (no contract file)
TIER: M (one source file, shared kb-direct module; no L trigger: `scopedRead` body unchanged, no write, no index, no config; the one `setImmediate` is not a concurrency primitive of the product's shared state)
FAILURES: none
CAPABILITY-COVERAGE: not-applicable (manifest has Falsify[] lines, no capability table; floor re-proved below)
LIVE-BROWSER: not-applicable (changed paths: mcp/university-kb/src/kb-direct.ts, its test file)
ISSUES-WRITTEN: none
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)

## What I proved myself
1. Diff scope (`git diff f8342c5e 24003707 --name-only`): only `kb-direct.ts` and `kb-direct.test.ts`; 0 removed test lines. Source hunks are at head lines 94, 518, 530, 591-642, 652-663 only. `scopedRead` block, base 311-354 vs head 314-357: `diff` empty (byte-identical). Added source lines grepped for `.find(`, aggregate, countDocuments, estimatedDocumentCount, insert, update, delete, replace, drop, createIndex, bulkWrite, `.db(`: no match. The one read is `scopedRead(db, ctx, "turns", {}, { max: 5000, projection })`; the tenant is added last by the helper.
2. C1 verify command re-run (lock, package folder): 13 pass, 0 fail (`evidence/.../c12-run.txt`).
3. Pre-check reuse (.8-2/.11): both Pre-check lines name 24003707; test blobs `kb-direct.test.ts:dcc3ce3` and `main.test.ts:edeed85` equal `git rev-parse` at head; source unchanged since. Reused, not re-run: 81 pass (kb-direct) and 20 pass (`kb-direct A2`). This covers the existing C10, C2 (no write verb in the source) and the 256-read test.
4. Hostile probes (copy only, 8 tests, all green, `evidence/.../run-c1.txt`, source `probes-copy-only.ts`):
   - alarm read returns an object / string / number / null / undefined: search result equal to the run without the fault, one `kb_direct_corpus_check_failed` line, code from the fixed set ("bad read result"), no unhandled rejection. (Existing tests: not covered. Mine.)
   - the log function throws on every event, alarm lines included: search result unchanged, alarm still reads once, no unhandled rejection. (Mine.)
   - throws synchronously, rejects late, never settles: already in the maker's tests (and I read them); I did not repeat them.
   - exactly 5000 rows -> size + near_ceiling; 5001 -> over_ceiling only, through a handle that honours the limit. (Maker's test covers the boundary; mine re-checks 5000/5001 end to end.)
   - foreign-tenant row WITH text and id returned to the alarm read: no id, tenant id or text in any log line or in the search result; log line is `kb_direct_corpus_check_failed` with code "row outside the tenant" (plus the helper's own count-only `kb_direct_tenant_mismatch`). Every find on the handle carries the tenant, the alarm one included.
5. Shutdown (copy): (a) opener rejecting as the launcher's opener does after `stop()`, set between the search's return and the alarm's `setImmediate`: no read at all, one check_failed line with a fixed code, no message text in the log, no unhandled rejection; (b) alarm read in flight, then the read rejects with a driver-like "client closed" error: one line, code read_failed, no host text. `kb-direct A2` (main.test.ts 904-920) runs a search over HTTP and then `stop()`, but by then the alarm has long run and nothing asserts on it; it does NOT deterministically reach the close-before-alarm or close-during-alarm case. My copy probes do. Note (low): after a stop an in-flight or pending alarm logs one `kb_direct_corpus_check_failed`; harmless noise.
6. Rate: `corpusCheckedAt` is stamped when the read is SCHEDULED, not when it succeeds. Probe: failing alarm read, three concurrent searches then 25 more searches a minute apart: 1 alarm read; the next one after an hour: 2. So a failed read waits a full hour, which matches C1 "at most once per hour": a failing database gets no read per search. A read that never settles ends at the client deadline (<= 5000 ms) and the running flag then clears.
7. Log content: all `KbDirectError` constructions in the file take string literals as code (grep, lines 302-587); `codeOf` returns that code or one of two constants (`read_timed_out`, `read_failed`). A driver message cannot reach the log. Boundaries: 3999 -> size only; 4000 and 5000 -> size + near_ceiling; 5001 -> over_ceiling (`count: 5001` = "more than 5000").
8. Timing claim (copy): after `await search()` the alarm read count is 0 synchronously and after 60 microtasks, on the ok path, on a search ending in an error after the handle opened, and on a real-timer timeout path; one read appears only after the loop turns. The claim holds for any caller that waits only on microtasks. A caller that waits a macrotask (a timer or setImmediate) can see the read; the manifest wording ("right after await search()") is correct as worded.
9. Falsification floor for C1 (each in its own copy, node_modules by junction, removed as link afterwards): (a) base source (alarm removed) + head tests: 12 of 13 C12 tests red, the first on its own assertion (`[]` vs `[{kb_direct_corpus_size, count 3999}]`), the 13th ("handle could not be opened") stays green, as it should; green-before shown by the 13/13 run in step 2 and in `run-c1` copy. (b) hourly guard dropped: red on "59 minutes later: no new read" (`2 !== 1`) and the backwards-clock and never-settles tests. (c) near-ceiling `>=` -> `>`: red on the boundary test (4000). Evidence `run-m0/m1/m2.txt`. I did not re-run the maker's three red-at-commit pairs; (a) replaces the first.

## Notes (non-blocking)
- WARN none over-scope. Tests (13) are all reachable by real callers.
- Manifest wording: it cites `scopedRead` as "lines 313-351"; actual lines are 316-354 at head (low, wording, no FAIL).
- Low, process: a never-settling alarm read keeps a timer of up to the client deadline (<= 5 s) alive at shutdown; no effect on a search.
- Not proved by anyone, by design (manifest says so): the alert rule, a real database, a slow-corpus timeout in production.

PROPOSED-ISSUE: none (single check; no ledger rows written).
Metrics: start=2026-11-25T17:29:38+05:30 end=2026-11-25T17:38:56+05:30 wall_min=9.5 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=3 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=570 mutants=2 defects_unit=0 defects_6c=0 slow: probe authoring and the batched copy runs 4
