# Manifest - engine-stale-tests (T-074: repair six engine tests that went stale after the D-144 guard)
**Contract:** `qa/contracts/counselling-engine.md` B2 (lines 134-138), B3 (lines 162-163), B18 (lines 293-297), B23.3 (lines 417-421), quoted in full below. The contract was not edited by this unit.
**Goal task:** T-074 (TASKS.md)
**Date:** 2026-11-22
**Issues addressed:** none
**Executor:** one Sonnet build agent (the diagnosis agent, resumed), session below. One owner for both test files.
**Review:** a fresh read-only `senior-software-engineer` agent reviewed 90930699..a7f0e3de and returned Warning (no block). The review is evidence: `qa/evidence/engine-stale-tests/senior-review.md`. Its finding 1 (E1) and the claim half of finding 2 (E2) were repaired in bfde391c; findings 3, 4, 5 and the binding-check half of finding 2 are recorded under Not done.
**Executor rationale:** the two files share one guard (`packages/engine/src/scribe/graph.ts` session authority) and one set of fixtures, so one owner. Worktree `D:/vc/.worktrees/engine-stale-tests`, branch `wave/engine-stale-tests`, cut from integrate/vc-22nov 90930699.
**Fix cycle:** 0
**Status:** checked-PASS (verdict qa/verdicts/engine-stale-tests.md, cycle 0, 371567bf)

Policy-Version: proportional-verification/2026-11-22.19

## Read this first: what this unit does not prove
- **No product code changed.** `packages/engine/src/scribe/graph.ts` has the same blob (`9c72b03783082f7ff0e44b8d6e1d83c0d8481661`) at 90930699, 8d9a41b4, a7f0e3de and bfde391c. The unit proves that six stale tests now exercise the D-144 guard through its public entry; it does not prove the guard itself is complete.
- **Falsification row (a) is only partial.** The abort is enforced in two layers: the guard race and post-read check at `graph.ts:165-166`, and the node's own race and `signal.aborted` checks at `packages/engine/src/scribe/nodes.ts:94-121`. Removing ONE layer alone (the guard layer) is NOT caught by the four b18 abort tests (mutant a2: 4 of 4 still pass). They go red only when the caller signal is withheld from the nodes (a3, 3 of 4). This is a known gap, not closed here.
- **Falsification row (e) was closed with a NEW test, not an existing one.** C5(e) literally says "an existing guard test must go red". None did: under mutant e the 11 scribe-area files ran 361 tests with 0 fail. One test was added in a7f0e3de to meet it (see "Step on row e"). The checker should rule whether a new test meets the word "existing".
- **The node-level binding check at `graph.ts:228-229` can no longer be reached on its own** by the nested-graph test: `graph.ts:143` (in `authorizeSnapshot`, called at `:224` before `interrupt`) refuses first. The pair is covered (row d); the node check alone has no test (plan review R4b, low gap).
- **One earlier row-e run was invalid.** The first mutate script matched four `const authority = ...` lines and refused to edit, so that copy was unmutated. It is discarded; the recorded run is the rerun with the edit at line 139 only.
- **A test outside the six timed out on base** ("T-045 late claim acquire erased binds observable settlement to original checkpoint authority", 60000 ms, the second cancelled test) and passes on the final head. It was NOT diagnosed (it ran right after the hung abort test, so a leak from that hang is possible, not shown).
- **One per-fact test failed twice under memory pressure and is not one of the repaired tests.** "ISS-t-018-rev-2: recordRejectReasons' own insert is bound to the SAME (short) outer writerDeadlineMs" (a 200 ms deadline test, listed by the plan as load-sensitive) failed in both whole-file runs on bfde391c at 2.28 GB free RAM (47 of 48). Round 11 (2026-11-23, 3.09 GB free RAM, lock slot 1) ran it alone three times each on bfde391c, a7f0e3de and the base da97efbb: 9 of 9 pass; the whole file on bfde391c then passed 48 of 48, exit 0. Verdict: a timing flake under load, not a product or test defect of this unit (the test, `graph.ts` and its path are unchanged since base; it fails only when the machine is starved). Evidence: `qa/evidence/engine-stale-tests/precheck-bfde391.md`, section "ISS-t-018-rev-2 and the green re-run (round 11)".
- **No full suite, no push, no merge.** Only the two named test files and the engine typecheck were run, each through the shared test lock.

## Criteria (verbatim from the contract)
> **B2 (lines 134-138):** **Edit provenance (gate `edit-provenance`, answered 2026-09-26):** a fact the counsellor edits on approval is stored with source `counsellor-edit` (counsellorId, time), and its original transcript quote is kept as `editedFrom`. The saved value is never shown with a quote that contradicts it. The same provenance goes out to the client (API response and the fact-approved event, B21), so both VC and the Pathlynks side hold it. A test proves an edited fact carries `counsellor-edit` + `editedFrom` and that an unedited fact keeps its transcript source.

> **B3 (lines 162-163):** A profile change reaches the student graph only after the counsellor approves it, through LangGraph `interrupt`. A test proves no write happens before approval.

> **B18 (lines 293-297):** The engine does not show or ask about what doesn't apply to this student, or what is already known.
> - A topic the student's own facts make irrelevant is suppressed in scribe output, the summary and (from T-010) live cards. For example, a student whose only destination is India gets no visa facts, questions or cards.
> - An approved fact is never asked again as if it were unknown.
> - Nothing on the student's do-not-ask list is raised.
> - Proof is an outcome test on synthetic transcripts. An India-only student produces zero visa items, and a student with a known fact gets no card or question asking for that fact. A test that only checks a filter function exists does not count (B14).

> **B23.3 (lines 417-421):** Each invocation preserves its original authority, creation attempt and deadline across reads, CAS races, retries and late settlement. Awaited operations are followed by current consent-incarnation and erasure-fence checks before publication. No retry or persisted-winner read renews the original deadline or borrows another invocation's authority. Revoked, changed, expired or fenced authority refuses activation/publication and cannot recreate authority.

The ids are the contract's own; the plan (`docs/features/engine-stale-tests/plan.md`, "## Acceptance", line 57) says only "the contract criteria these six tests are instruments for", and the plan review did not rename them.

## Plan review conditions C1 to C5 (verdict `qa/verdicts/engine-stale-tests-plan.md`, lines 34-38) as the bar
- **C1 met.** The four b18 abort tests start through `startScribe` (`historyStart`), hold the same leaf authorization read by call site (not ordinal), inject a caller signal by a wrapper on `graph.invoke` (`callerAbortSignal`), abort while held, and assert 0 provider calls after the abort (the original count per stage) and 0 facts. No deadline-only version was used. Evidence: `precheck-8d9a41b.md` "Held-read targeting" and "Is the caller signal reaching the node?"; b18 whole file 126 tests, 81 pass, 0 fail, 45 skipped.
- **C2 met.** The nested test rejects with `ProviderAuthorizationRefusedError` (by name) and asserts 0 facts, through `resumeScribe`; since bfde391c (E2) it also asserts that exactly one claim remains and is the outer actor's (the winner claim taken before the invoke). Evidence: `precheck-8d9a41b.md` C4 record "Nested second graph".
- **C3 met.** The forged-config test goes through `resumeScribe` with the real actor `real-actor` and a wrapper that injects forged `counsellorId` and `approvalMetadata`; it asserts the wrapper ran and the forged fields reached `graph.invoke` (E1, bfde391c), that the actor is real, and that `FORGED_CONFIG` appears in no fact and no claim. `scribe-per-fact.test.ts:622-628` untouched.
- **C4 met.** Four-part record for each of the two CHANGED rows (below, in full in the evidence file); skip counts equal base (b18 45 and 45, per-fact 0 and 0).
- **C5 partly met.** (a) partial (two layers, see above), (b) met, (c) met, (d) met, (e) met only by one NEW test (not an existing one). Rows below.

C5, verbatim: "Falsification, each in a separate copy, repaired test red, then restored: (a) remove the abort race or the post-read aborted check at `graph.ts:134,165-166` (b18 abort tests: late provider call or non-error); (b) a repaired abort test with `controller.abort()` removed must not pass (proves the abort is the stopper); (c) node takes actor from `runtime.configurable.approvalMetadata` (`graph.ts:229`): forged-config test red; (d) remove the binding comparison at `graph.ts:143` and the node check at `:228-229` together: nested test red on error type and facts; (e) make the guard accept a missing store (`:140`): an existing guard test must go red, to show the repair did not just hide the guard."

## What changed
Branch `wave/engine-stale-tests`, base 90930699. Commits, in order: d1211eb8 plan (docs), c52dc1a4 plan-review verdict and contract amendment-log line (checker's, not the maker's), 8d9a41b4 the six-test repair, 10272af8 pre-check and falsification evidence, a7f0e3de one added test (row e), bfde391c the review repair E1 and E2 (one file, `scribe-per-fact.test.ts`). Code head: **bfde391c**. Evidence commits and this manifest come after it and change no test or product file.

- Test files changed: `packages/engine/tests/b18-suppression-outcome.test.ts` (+35 / -13 against 90930699; blob `b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2` at both 8d9a41b4 and a7f0e3de) and `packages/engine/tests/scribe-per-fact.test.ts` (+44 / -4 against 90930699 at bfde391c; blob `2427f99a67c76514bdd37a2970302ff00a977ec3` at 8d9a41b4, `22852342aeb2f986371ff57a1a94fd80373aa146` at a7f0e3de, `87ceeb605cc335c43323ede2cc1d40d129e10f72` at bfde391c). No new file in `packages/`, no product code, no skip, todo or expected-failure mark added. The unused `Command` import was removed from the per-fact file.
- The b18 file is byte-identical at 8d9a41b4, a7f0e3de and bfde391c (blob `b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2`, from `git ls-tree`), and `graph.ts` is unchanged, so the b18 whole-file run and the b18 mutant runs (a1, a2, a3, b) taken on 8d9a41b4 stay valid for the code head. The per-fact file changed, so its runs and the mutants that run it (c, d, e, and the E1 red-first check) were repeated on bfde391c.

| test | verdict | what changed |
|---|---|---|
| b18 "graph invocation abort during held leaf preflight prevents actual late execution" | KEPT | entry through `historyStart` plus `callerAbortSignal`; trigger (caller-owned abort during the held read) and assertions (0 provider calls, 0 facts, error outcome) kept; hold selected by call site |
| b18 "abort during empty-context release authority read cannot release a summary" | KEPT | same entry change; holds the first consent read once 2 provider calls are done; assertions kept |
| b18 "graph abort during held summary generation leaf authorization prevents late execution" | KEPT | same entry change; thread `held-generation` |
| b18 "graph abort during held summary verification leaf authorization prevents late execution" | KEPT | same entry change; thread `held-verification` |
| per-fact "T046 private invocation metadata cannot authorize nested second graph sharing DB student and thread" | CHANGED | now `ProviderAuthorizationRefusedError` plus 0 facts (C4 record below) |
| per-fact "T046 serialized configurable actor fields cannot grant edit authority" | CHANGED | now through `resumeScribe` with a real actor and a config-forging wrapper (C4 record below) |

C4 records for the two CHANGED rows (full four-part text in `qa/evidence/engine-stale-tests/precheck-8d9a41b.md`, section "Rule-3 / C4 records"):
- Nested test: old proved a second graph sharing db, student and thread gets no outer actor grant (`ApprovalResponseError` from the node). New proves the same property refused earlier (`ProviderAuthorizationRefusedError`, 0 facts). Unreachable before because `graph.ts:143` runs first in `authorizeSnapshot` at `:224`. Remaining coverage: pair covered by this test (row d); the node check alone has none.
- Forged-config test: old proved a direct invoke with forged config and no actor was refused. New proves forged config is inert when a real actor resumes. Unreachable before because a direct invoke has no store (`graph.ts:139-144` refuses with the wrong error) and `resumeScribe` throws at `graph.ts:1076-1078` with no actor. The old refusal stays covered by `scribe-per-fact.test.ts:622-628`.

### Step on row e (the one added test)
Commit a7f0e3de adds to `scribe-per-fact.test.ts`, before "T046 structured batch subset", the test "T-062 bare graph invoke without startScribe/resumeScribe is refused before any provider call, fact or claim": `h.graph.invoke(baseInput(), { configurable: { thread_id: "t062-bare-invoke" } })` must reject with `ProviderAuthorizationRefusedError` (by name), with 0 provider calls, 0 facts, 0 claims. It passes unmutated (whole file 48 of 48) and goes red under mutant e as a single test node.

### Numbers
- Skip counts: b18 45 on base and 45 on final; per-fact 0 and 0.
- Base (da97efbb, files byte-identical to 90930699): b18 126 tests, 76 pass, 3 fail, 2 cancelled, 45 skipped; per-fact 47 tests, 45 pass, 2 fail, 0 skipped.
- Final: b18 on 8d9a41b4 126 tests, 81 pass, 0 fail, 0 cancelled, 45 skipped (blob unchanged to the head); per-fact on a7f0e3de 48 tests, 48 pass, 0 fail, 0 skipped (taken at 4.4 GB free RAM); per-fact on bfde391c 48 tests, exit 0, 48 pass, 0 fail, 0 skipped on the 2026-11-23 re-run (47 of 48 twice on 2026-11-22 at 2.28 GB free RAM, the one red being the load-sensitive ISS-t-018-rev-2 test, see Read this first); engine typecheck exit 0 on a7f0e3de and on bfde391c.
- Route (`node D:/ai_os/.claude/skills/maker/tools/tick.mjs --route 90930699..bfde391c --root D:/vc/.worktrees/engine-stale-tests`, exit 0): `{"floor":"L","dual":false,"rules_fired":[{"id":"contracts","path":"qa/contracts/counselling-engine.md","rule_text":"Ground truth `qa/contracts/` is never edited by the maker; feedback goes verbatim into `qa/feedback-inbox.md` for `/checker` to fold in."}]}`. The contract path is in the range only through the checker's amendment-log line in c52dc1a4; the maker made no edit to it.

## Acceptance criteria and evidence
Tier: L (protected test change: assertions of existing tests were changed; `tick.mjs --route` -> floor L, dual false, rule `contracts`)
Dual check: no (the diff is tests only; no security, auth, tenancy or production-write file changed, and `--route` reports `dual: false`)
Persona walk: skip (no UI surface changed)
Round: 1 (est 120 min — two test files, four criteria, one guard; the b18 file takes minutes per run and five agents shared the lock)
SERIAL: one builder owned both test files because they share one guard and one fixture set; no second independent file set existed.
Final sha for every check below: bfde391c for the per-fact file and the typecheck; the b18 file is byte-identical (blob `b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2`) at 8d9a41b4, a7f0e3de and bfde391c.
Metrics: start=2026-11-22T16:42:38+05:30 end=2026-11-23T10:59:56+05:30 builder_min=unavailable check_min=0 wall_min=1097 agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=3 mutations=11 cycle=0 policy=proportional-verification/2026-11-22.19 tokens=unavailable
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8

Tests[B2]: packages/engine/tests/scribe-per-fact.test.ts — the repaired forged-config test proves a real counsellor actor, not forged config, is stored as `counsellor-edit` provenance, and that the forged config actually reached `graph.invoke`
Tests[B3]: packages/engine/tests/scribe-per-fact.test.ts — the repaired nested-graph test proves no outer grant, so 0 facts are written and only the winner's claim remains, without the bound approval
Tests[B18]: packages/engine/tests/b18-suppression-outcome.test.ts — the four repaired abort tests prove an aborted held read leaves 0 provider calls after the abort and 0 facts
Tests[B23.3]: packages/engine/tests/b18-suppression-outcome.test.ts, packages/engine/tests/scribe-per-fact.test.ts — late settlement after abort cannot publish, and a bare graph invoke with no authority is refused before any provider call, fact or claim

Pre-check[B2]: bfde391c `cd packages/engine && npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` -> exit 0, 48 tests, 48 passed, 0 failed, 0 skipped (run 2026-11-23T10:57 IST through the lock, free RAM 3.09 GB; log D:/vc_tmp/engine-stale-tests/r11-A.log)
Pre-check[B3]: bfde391c `cd packages/engine && npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` -> exit 0, 48 tests, 48 passed, 0 failed, 0 skipped (run 2026-11-23T10:57 IST through the lock, free RAM 3.09 GB; log D:/vc_tmp/engine-stale-tests/r11-A.log)
Pre-check[B18]: 8d9a41b4 `cd packages/engine && npx tsx --test --test-timeout=60000 --test-force-exit tests/b18-suppression-outcome.test.ts` -> exit 0, 126 tests, 81 passed, 0 failed, 0 cancelled, 45 skipped (same blob b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2 at bfde391c; skipped equals base 45)
Pre-check[B23.3]: 8d9a41b4 `cd packages/engine && npx tsx --test --test-timeout=60000 --test-force-exit tests/b18-suppression-outcome.test.ts` -> exit 0, 126 tests, 81 passed, 0 failed, 45 skipped
Pre-check[B23.3]: bfde391c `cd packages/engine && npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` -> exit 0, 48 tests, 48 passed, 0 failed, 0 skipped (run 2026-11-23T10:57 IST through the lock, free RAM 3.09 GB; log D:/vc_tmp/engine-stale-tests/r11-A.log)
Pre-check[B23.3]: bfde391c `cd packages/engine && pnpm run typecheck` -> exit 0 (tsc --noEmit, evals/tsconfig.json, scripts/tsconfig.json)
mutant-cap-raise: the plan review (C5) prescribes rows a to e, and row a had to be split into a1, a2, a3 to show the two-layer finding; the bfde391c head then changed the per-fact file, so the three rows that run that file (c, d, e) and the E1 red-first check were repeated on it. 7 runs on 8d9a41b4 (a1, a2, a3, b, c, d, e) plus 4 on bfde391c (E1, c, d, e) = 11, one over the L cap; each is a separate detached copy, restored, diff empty.
Also: all runs went through `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh`. Full record: `qa/evidence/engine-stale-tests/precheck-bfde391.md` (the repaired head, blob ids, E1 and E2, the rerun mutants, the 228-230 search) and `qa/evidence/engine-stale-tests/precheck-8d9a41b.md` (the earlier head, base runs, C4 records). The independent review is `qa/evidence/engine-stale-tests/senior-review.md`. No full suite was run.

### Falsification (one single-hunk product edit per run, each in its own detached copy under `D:/vc/.worktrees/est-falsify/`, never in this tree)
Full table with exact edits, counts and assertion messages: `qa/evidence/engine-stale-tests/falsify-8d9a41b.md`. Rows a1, a2, a3 and b run only the b18 file and keep their records taken on 8d9a41b4, because the b18 blob (`b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2`) and `graph.ts` are unchanged at bfde391c. Rows c, d, e and the E1 red-first check were rerun on bfde391c, one copy per mutant (details in `precheck-bfde391.md`). Every copy was restored (diff empty).

Falsify[B2]: row c on bfde391c, `graph.ts:229` takes the actor from `runtime.configurable?.approvalMetadata` -> per-fact "T046 serialized configurable actor fields cannot grant edit authority" RED with `ApprovalResponseError: approval: winning decision metadata differs from current proposal` (`graph.ts:231`). E1 red-first on bfde391c: with the forging wrapper not installed (test-file edit in copy m-b) the same test is RED with `the forging wrapper ran: resumeScribe called graph.invoke through the property`. Both restored, diff empty.
Falsify[B3]: row d on bfde391c, binding comparison removed at `graph.ts:143` and `:228` -> per-fact nested-graph test RED with `AssertionError: Missing expected rejection` (nested graph runs to completion; the error-type assertion fails first, so the 0-facts line was not reached). Restored.
Falsify[B18]: rows a3 and b. a3: `runtime.signal` replaced by `undefined` at `graph.ts:193,194,195,201,202` -> 3 of the 4 b18 abort tests RED ("graph abort must cancel the leaf attempt while its authority read is held"; "held summary leaf never actually executes after graph abort" twice); the release-read test still passes. b: `controller.abort();` removed at `b18-suppression-outcome.test.ts:448` -> RED "a caller abort during the held leaf read cannot end in a result". Restored.
Falsify[B23.3]: rows a and e. a (PARTIAL, debt): removing the abort race and post-read check at `graph.ts:165-166` -> a1 RED 1 of 4 only through an unhandled `AbortError` at `graph.ts:136` (a side effect), a2 (same plus swallowing that rejection) NOT RED, 4 of 4 pass, because `nodes.ts:94-121` also enforces the abort. e on bfde391c (first measured on a7f0e3de, same result): `graph.ts:139` `if (!authority) return;` -> the NEW test "T-062 bare graph invoke ..." RED as a single test node with `AssertionError [ERR_ASSERTION]: Missing expected rejection.` (actual undefined), exit 1; no pre-existing test went red (361 tests, 316 pass, 0 fail, 45 skipped across 11 scribe-area files). Restored, diff empty.

## Capability coverage
| Capability (clause) | Named check | Falsifying edit (single hunk, single file, file:line) | Result |
|---|---|---|---|
| Caller abort cannot end in a late provider call (B23.3, B18) | the four b18 abort tests | a1: `graph.ts:165-166` race and post-read check removed | red 1 of 4, only via an unhandled rejection (side effect) |
| same, guard layer alone | the four b18 abort tests | a2: a1 plus `cancelled.catch(() => undefined)` at `graph.ts:165-166` | NOT red, 4 of 4 pass. PARTIAL: two layers enforce the abort, so removing the guard layer alone is not caught. Debt, not a pass |
| same, caller signal reaches the node | the four b18 abort tests | a3: `runtime.signal` withheld, `graph.ts:193,194,195,201,202` | red 3 of 4 |
| The abort is the stopper | b18 leaf abort test | b: `controller.abort()` removed, `b18-suppression-outcome.test.ts:448` (test file, not product) | red, does not pass |
| Forged config cannot grant edit authority (B2) | per-fact forged-config test | c: `graph.ts:229` | red (rerun on bfde391c) |
| The forgery actually reaches `graph.invoke` (B2) | the same test, E1 assertions | E1: wrapper not installed, test file in copy m-b (a test-side edit, not product code) | red (bfde391c) |
| A second graph with the same db, student and thread gets no grant (B3) | per-fact nested-graph test | d: `graph.ts:143` and `:228` (two hunks in one file, as the plan review C5(d) prescribes) | red (rerun on bfde391c) |
| Guard refuses a missing invocation store (B23.3) | NEW per-fact test "T-062 bare graph invoke ..." (a7f0e3de) | e: `graph.ts:139` `if (!authority) return;` | red (rerun on bfde391c). SURVIVED before the test existed; closed by a new test, not an existing one |
| Nested refusal leaves only the winner's claim (B3) | per-fact nested test, E2 assertions | none run: the claim assertions were added and not mutated; mutant d fails earlier, on the rejection | UNVERIFIED by a mutant (debt). Product behaviour was probed, not assumed (`precheck-bfde391.md`) |

## Not done
- **No full suite, no push, no merge.** Only the two test files and the engine typecheck were run (through the shared lock).
- **Row (a) single-layer gap** (above) is not closed. Smallest closing test, one line: a test in `scribe-per-fact.test.ts` that aborts a held `authorizeSnapshot` read directly and asserts the guard itself rejects (without the nodes), or a product decision to keep one layer.
- **The node-level binding check at `graph.ts:228-230` alone** has no test. Searched once, as the coordinator asked: none found. `ApprovalResponseError` is asserted only at `scribe-per-fact.test.ts:200, 391, 624, 625, 660, 829`; none builds a graph, db, tenant, student or thread that differs from the one `resumeScribe` bound, and the only second-graph test (`:664`) is refused earlier at `graph.ts:143`. A reading and a grep, not a mutant run. A regression that weakened only the second check would be missed.
- **Later items from the senior review, recorded and not fixed (the b18 file is untouched so its recorded runs stay valid):**
  - Finding 3: the leaf test finds its hold with `new Error().stack.includes("preflight")` (`b18-suppression-outcome.test.ts:441`), which depends on V8 naming the async frame and on it being within the 10-frame limit. A mismatch fails loudly at `assert.ok(entered)`, never silently. The review's safer way is to wrap `h.provider.generate` and hold inside its `preflight`, as the loop tests do.
  - Finding 4: the comment "then its verification" at `b18-suppression-outcome.test.ts:630` is misleading (an empty context makes no verification call).
  - Finding 5: none of the abort tests asserts the error name is `AbortError`, so a refusal would pass as an abort (the old tests had the same gap).
- **The T-045 test that timed out on base** is not diagnosed.
- **The four out-of-scope items** in the plan (runner flags, TF-5 timing test, the B22 command-line test, the `ISS-t-018-rev-2` test) are not touched. `ISS-t-018-rev-2` is the test that failed in the whole-file per-fact runs on bfde391c (see "Read this first").
- **Data-boundary check** (`python D:/ai_os/.claude/skills/_shared_validation/data_boundary.py D:/vc/.worktrees/engine-stale-tests`, unpiped): see the line under "Data boundary" at the end of this file.
- **Leftovers, not deleted:** `D:/vc/.worktrees/est-falsify/` (seven detached copies m-a, m-a2, m-a3, m-b, m-c, m-d, m-e, each restored, diff empty, with `node_modules`), `D:/vc/.worktrees/int22nov-base` (the clean da97efbb worktree used read-only for the base runs; left as is), and the build agent's logs and scripts in the session scratchpad.
- **Commit trailer discrepancy:** the coordinator asked for a Fable 5.2 trailer; the session's attribution rule says the Claude Sonnet 5.5 co-author trailer, which is what these commits carry (address not spelled here, per the data-boundary rule).

## Asks for the checker (outcome, not construction)
1. Rule on C5(e): the pre-existing tests did not go red; one new test did. Decide whether that meets "an existing guard test must go red", or whether row e stays a recorded gap.
2. Rule on row (a): the guard-layer-alone removal (a2) is not caught. Decide whether four tests that go red only when both layers are bypassed (a3) meet C5(a), and whether the debt needs a ledger row.
3. Re-run mutant b yourself (it uses the b18 file, which is byte-identical to the head its recorded run was taken on): with `controller.abort()` removed at `b18-suppression-outcome.test.ts:448` the leaf test must not pass. Also try aborting at a different point (before the held read, after release) and see whether any of the four tests still pass.
4. Hostile variants for the forged-config test: forge `counsellorId` and `approvalMetadata` with different casing, with a blank actor, and in a nested key; confirm `FORGED_CONFIG` still appears in no fact and no claim.
5. Confirm the held-read selector in the b18 tests is by call site (stack contains `preflight`, or first read after 2 provider calls) and does not depend on an ordinal that moves with `startScribe`'s own two consent reads.
6. Confirm by diff that no assertion was deleted or weakened beyond the two CHANGED rows (`git diff 90930699..a7f0e3de -- packages/engine/tests/`) and that no skip, todo or `.skip` mark was added; skip counts are b18 45 and 45, per-fact 0 and 0.
7. Machine rules: free memory is low and the test lock runs one job at a time. Put all test files in ONE call of `scripts/vc-testlock.sh`; long lock waits are normal and are blocked time. Reuse the pre-check results above where the blob ids match.

## Data boundary
Data boundary: `python D:/ai_os/.claude/skills/_shared_validation/data_boundary.py D:/vc/.worktrees/engine-stale-tests` (unpiped, run 2026-11-23, output in D:/vc_tmp/engine-stale-tests/boundary.out) exits 1 with 118 files flagged across the existing tree (older qa briefs, evidence, verdicts and ledger files that carry addresses); 0 of them are files this unit added or changed (the six-file list of its diff: the plan, the two test files, the contract amendment-log line, this unit's evidence and stage-log; plus this manifest, precheck-bfde391.md, senior-review.md and TASKS.md). The unit adds no address. The 118 are not touched here.
