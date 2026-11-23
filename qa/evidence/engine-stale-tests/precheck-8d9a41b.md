# engine-stale-tests pre-check (T-074)

Test commit: 8d9a41b4eee52ffb516a33d47f45e1bba48be2a6 (branch wave/engine-stale-tests, cut from 90930699).
This file and falsify-8d9a41b.md are evidence-only commits after it. The ONE later change to a test file is commit a7f0e3de (adds one test to scribe-per-fact.test.ts, see the last section); the tables below up to that section are the 8d9a41b4 runs.
Product code changed on the branch: none. Files changed: packages/engine/tests/b18-suppression-outcome.test.ts, packages/engine/tests/scribe-per-fact.test.ts.
Every run went through `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash <script>`; the script runs the commands below from packages/engine, each under `timeout`. Run window 2026-11-22T18:48 to 19:15 IST.

## Final commit, whole files, end to end

| command (cwd D:/vc/.worktrees/engine-stale-tests/packages/engine) | exit | tests | pass | fail | cancelled | skipped |
|---|---|---|---|---|---|---|
| `npx tsx --test --test-timeout=60000 --test-force-exit tests/b18-suppression-outcome.test.ts` | 0 | 126 | 81 | 0 | 0 | 45 |
| `npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` | 0 | 47 | 47 | 0 | 0 | 0 |
| `pnpm run typecheck` (tsc --noEmit, evals/tsconfig.json, scripts/tsconfig.json) | 0 | | | | | |

## Base commit, same two files, same flags (skip count must be equal)

Base = clean worktree D:/vc/.worktrees/int22nov-base (da97efbb). `git diff 90930699 da97efbb` over the two test files is empty, so the files are byte-identical to the unit base.

| file | tests | pass | fail | cancelled | skipped |
|---|---|---|---|---|---|
| b18-suppression-outcome.test.ts | 126 | 76 | 3 | 2 | 45 |
| scribe-per-fact.test.ts | 47 | 45 | 2 | 0 | 0 |

Skip counts: b18 base 45, final 45; per-fact base 0, final 0. Equal. No skip, todo or expected-failure mark was added (the diff adds none).
Base also timed out one test outside this unit's six: "T-045 late claim acquire erased binds observable settlement to original checkpoint authority" ('test timed out after 60000ms', the second cancelled). It passes on the final commit. Not diagnosed (out of scope; it ran right after the hung test, so a leak from that hang is possible, not shown).

## Red then green, the six tests (base red from 18:2x run on the unit worktree before editing; green from the final runs above)

| test | base (red) | final (green) |
|---|---|---|
| b18 "graph invocation abort during held leaf preflight prevents actual late execution" | `'test timed out after 60000ms'` (hangs; also 60048 ms fail in the base whole-file run) | pass |
| b18 "abort during empty-context release authority read cannot release a summary" | AssertionError: separate post-generation release authority read must actually run (actual false, expected true) | pass |
| b18 "graph abort during held summary generation leaf authorization prevents late execution" | AssertionError: actual targeted graph-owned leaf authorization reached (false, true) | pass |
| b18 "graph abort during held summary verification leaf authorization prevents late execution" | same message | pass |
| per-fact "T046 private invocation metadata cannot authorize nested second graph sharing DB student and thread" | assert.rejects validation returned false; caught ProviderAuthorizationRefusedError | pass |
| per-fact "T046 serialized configurable actor fields cannot grant edit authority" | same: ProviderAuthorizationRefusedError from the direct invoke | pass |

## Is the caller signal reaching the node? (open question in the plan review)

Yes. Probe on the unit worktree (temporary logging, removed before the commit): with the wrapper merging a caller AbortController signal into the config that startScribe passes, aborting while the leaf read is held ends the run with an error and 0 provider calls; with controller.abort() removed (mutant b) the same test fails ("a caller abort during the held leaf read cannot end in a result"). So the abort is the stopper and the wrapper-injected signal is honoured. See falsify-8d9a41b.md, rows a1 to a3, for which product layer actually stops it.

## Held-read targeting (the target must not move with startScribe's own reads)

startScribe adds two consent reads before the graph runs (requireConsent in startScribe, recordSessionConcerns). Probe on the unit worktree, consent reads in one start: 1 startScribe, 2 recordSessionConcerns, 3 consent node, 4 loadApprovedContext in the node, 5 leaf `preflight` of the first provider call (providerCalls 0), 6 and 7 later preflights, 8 onward after both provider calls. The original direct-invoke ordinals (3 and 5) therefore became 5 and 7. The repaired tests do not use ordinals: the leaf test holds the first consent read whose stack contains `preflight` while 0 provider calls have run; the release test holds the first consent read after 2 provider calls; the two stage tests hold inside the provider `preflight` hook exactly as before.

## Rule-3 / C4 records (every assertion changed beyond the entry path)

Four b18 abort tests: KEPT. Entry changed (direct h.graph.invoke becomes historyStart through a wrapper on graph.invoke that merges the caller signal, helper `callerAbortSignal` in the same file). Trigger kept: a caller-owned AbortController aborts while the same authorization read is held. Assertions kept (0 provider calls after abort for the leaf test, `provider.calls.length === 2` and an error outcome for the release test, the per-stage call count for the two stage tests, 0 facts). Added, not weakened: the leaf test now fails fast if the hold is not reached (`assert.ok(entered)`) instead of waiting forever on `await ready`, and asserts `"error" in outcome`.

Nested second graph (per-fact, was line 665): CHANGED.
1. Old proved: a second graph sharing db, student and thread got no outer actor grant: resumeScribe rejected with ApprovalResponseError from the nested approval node.
2. New proves: same property, refused earlier: rejects with ProviderAuthorizationRefusedError (checked by error name), `h.facts.all().length === 0` kept.
3. Why the old one is unreachable: the nested graph is not the graph resumeScribe bound. packages/engine/src/scribe/graph.ts:143 (`approvalBindings.get(authority.graph) !== binding`) runs in authorizeSnapshot, called at graph.ts:224 before `interrupt`, so the node-level binding check at graph.ts:228-229 (the source of ApprovalResponseError here) is never reached.
4. Remaining coverage: the node-level binding check alone has none (low gap, plan review R4b). The pair is covered by this test (falsify row d). The ApprovalResponseError no-actor path stays covered through the authorized path by scribe-per-fact.test.ts:622-628.

Forged serialized config (per-fact, was line 714): CHANGED.
1. Old proved: a direct invoke with forged counsellorId/approvalMetadata in config.configurable and no trusted actor was refused (ApprovalResponseError), 0 facts, 0 claims.
2. New proves: a wrapper adds the forged fields to the config resumeScribe passes to graph.invoke; resumeScribe is called with a REAL actor; the written intendedMajor source is counsellor-edit with counsellorId "real-actor" and the claim approvalMetadata is {real-actor, source.editedAt}; the strings FORGED_CONFIG and the forged timestamp appear in no fact and no claim.
3. Why the old one is unreachable: a direct invoke has no sessionInvocation store, so graph.ts:139-144 refuses with ProviderAuthorizationRefusedError at the first authorizeSnapshot (a wrong error, and it proves nothing about forged config); through resumeScribe a missing actor throws ApprovalResponseError at graph.ts:1076-1078 before the graph runs, so a forged config is never exercised on that path.
4. Remaining coverage of the old refusal: scribe-per-fact.test.ts:622-628 (no actor and blank actor, before claim or write). Forged-config inertness now has coverage (falsify row c).

## Contract clauses served (qa/contracts/counselling-engine.md, read-only)

- B2 edit provenance, lines 134-138: "a fact the counsellor edits on approval is stored with source `counsellor-edit` (counsellorId, time) ... A test proves an edited fact carries `counsellor-edit` + `editedFrom`" (forged-config test).
- B3, lines 162-163: "A profile change reaches the student graph only after the counsellor approves it, through LangGraph `interrupt`. A test proves no write happens before approval." (0 facts, 0 claims in the nested test).
- B18, lines 293-297: "A topic the student's own facts make irrelevant is suppressed ... An approved fact is never asked again as if it were unknown ... Proof is an outcome test on synthetic transcripts." (the b18 history tests).
- B23.3, lines 417-421: "Each invocation preserves its original authority, creation attempt and deadline across reads, CAS races, retries and late settlement. Awaited operations are followed by current consent-incarnation and erasure-fence checks before publication ... Revoked, changed, expired or fenced authority refuses activation/publication and cannot recreate authority." (the four abort-during-held-read tests).

## Head a7f0e3de (one test added for row e; re-run)

Commit a7f0e3de adds ONE test to scribe-per-fact.test.ts ("T-062 bare graph invoke without startScribe/resumeScribe is refused before any provider call, fact or claim"); nothing else changed in code or tests after 8d9a41b4. Run through the lock on 2026-11-22 between 19:48 and 19:53 IST (free RAM 4.4 GB):

| command (cwd D:/vc/.worktrees/engine-stale-tests/packages/engine) | exit | tests | pass | fail | skipped |
|---|---|---|---|---|---|
| `npx tsx --test --test-timeout=60000 --test-force-exit tests/scribe-per-fact.test.ts` | 0 | 48 | 48 | 0 | 0 |
| `pnpm run typecheck` | 0 | | | | |

Blob ids (git rev-parse): b18-suppression-outcome.test.ts is b70c99dcfb6f8dfee2c9338b9c81ef034d7010b2 at both 8d9a41b4 and a7f0e3de, so the b18 whole-file run above (81 pass, 45 skipped, 0 fail) stays valid. packages/engine/src/scribe/graph.ts is 9c72b03783082f7ff0e44b8d6e1d83c0d8481661 at 90930699, 8d9a41b4 and a7f0e3de (product code unchanged). scribe-per-fact.test.ts is 2427f99a67c76514bdd37a2970302ff00a977ec3 at 8d9a41b4 and 22852342aeb2f986371ff57a1a94fd80373aa146 at a7f0e3de (the 47 pass above is the earlier blob; 48 pass is the head). Skip counts: b18 45 base, 45 final; per-fact 0 base, 0 final.
