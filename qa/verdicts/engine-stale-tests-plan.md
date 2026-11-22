# Plan review: engine-stale-tests (T-074)

Plan verdict: APPROVE

Reviewer: fresh /checker, read-only toward code and plan. Time: 2026-11-22T17:26+05:30 (clock). Base 90930699, plan d1211eb8.
Scope of this verdict: the plan only. It is not a PASS of any test repair; the repair still needs the final checker (tier L, protected test change).
Binding conditions C1 to C5 below are the fixed bar for that checker; the plan's own rule is kept, and these only fill in what it left to me.

## Rulings

R1 Test defect, not product defect. The guard is intended. `packages/engine/src/scribe/graph.ts:126-127` says authority is invocation-private and no checkpointed permission is accepted; `:139-144` refuses when no invocation store exists or the graph, tenant, student, session, thread binding or incarnation differ. Every public entry sets the store: startScribe `:683`, resumeScribe `:966`, inspectScribe `:1240`. D-144 (`docs/DECISIONS.md:1344`) records T-062 as the session-authority mitigation, and its manifest `qa/manifests/authority-guard-120-121.md` implementation invariant 3 states the design. No contract clause requires a direct graph invoke (grep of the contract for abort, cancel, signal finds no such requirement). The authorized path reaches the same nodes, so the required product path is not broken. Note: startScribe/resumeScribe take no caller signal (`ScribeRunOptions` `:371-390`; `runnableConfig` `:460` passes only the writer-deadline signal), so a caller abort is reachable only by injecting it into the run config (see C1).

R2 Clauses served (`qa/contracts/counselling-engine.md`):
- B4 consent first, `:164`: no processing without consent, b18 abort tests at held consent reads.
- B23.3 original authority and deadline, `:417-421`: authority checks after awaited reads, no borrowed authority, refusal on revoked or fenced authority, b18 tests at 429, 620, 792.
- B3 `:162-163`: no write before or without approval, 0 facts and 0 claims in all six.
- B2 edit provenance `:135-138` (with B5 `:178`): T046 edit-actor tests; counsellor-edit needs a trusted actor, never a forged field.
- Guard origin: D-144 / T-062, authority-guard manifest invariant 3 and 4; T-046 manifest `qa/manifests/t-046-canonical-edit-provenance.md:14` ("serialized configurable/body fields cannot grant authority", exact graph binding).
The contract names none of the six tests. I added an amendment-log line (see end) fixing the bar.

R3 The rule (keep trigger and outcome where the authorized path reaches them; justify and note remaining coverage otherwise; guarded-property assertions stay) is sound but not enough alone, because it leaves open what "trigger" means for an abort and for a forged config. C1 to C4 close that. Also: the b18 file hangs at test 429, and tests 605 and 776 come after it, so they were masked on the base. `qa/checkpoints/baseline-reds.md:13` records one hang; the three siblings are real but unrecorded reds. The final checker must therefore judge the whole file end to end, not the baseline row.

R4a The abort must come from a caller-owned signal, not from the writer deadline. The test names say "graph abort" and the property is cancellation by the caller of a held authority read (`graph.ts:134-138,165-166`). A deadline expiry takes a different branch (FencedWriterDeadlineError, `:168`, with post-check and undo), so it proves B23.3 deadline behaviour, not this. It is reachable by construction: the suite already wraps `h.graph.invoke` inside authorized calls (`b18-suppression-outcome.test.ts:822-823`, `scribe-per-fact.test.ts:798`); a wrapper can merge a controller signal into the config the public path passes (`AbortSignal.any`). I did not run it; the builder must show it works (C1).

R4b Two different cases.
- Nested second graph (`scribe-per-fact.test.ts:665-673`): it already goes through resumeScribe. ProviderAuthorizationRefusedError is acceptable, since the guard check `graph.ts:143` is now what enforces "a second graph gets no grant". Keep `h.facts.all().length === 0`. The older node-level binding at `graph.ts:228-229` cannot be reached independently any more (the guard condition at `:143` is the same comparison and runs first); record that plainly, as a low ledger row, not a FAIL.
- Forged serialized config (`:714-719`): refusal on a direct invoke is NOT an acceptable replacement; it proves nothing about forged config. The ApprovalResponseError edit-actor path stays covered through the authorized path by the existing test at `:622-628` (changed value with no actor or a blank actor, via resumeScribe, before claim or write). The forged-config property is reachable by construction: wrap `h.graph.invoke` to add forged `counsellorId` and `approvalMetadata` to the config, call resumeScribe with a real actor, and assert the written fact source and the claim carry the real actor and never FORGED_CONFIG (the node takes the actor only from the claim winner, `graph.ts:227-230`; resumeScribe pre-checks at `:1076-1078`, so a no-actor variant would refuse before the invoke and prove nothing about config).

R5 Scope is right. The three b18 siblings (`:605-629`, `:776-800`) use the same direct invoke and are masked by the hang, so they are in scope or the file cannot finish green. Other direct invokes in these files are wrappers inside authorized calls and already work (`:809-823`, `:851`, `:862`, `:876`, `:975`; per-fact `:308`, `:670`, `:703`, `:794`). No product code, no runner setting, no new file, no skip: correct, and it keeps the tier at L with one checker. Leaving out the timeout flag, TF-5, B22 command-line test and ISS-t-018-rev-2 is correct: runner setting, product timing and machine speed are different units.

R6 Partly sufficient. One product mutant per repaired criterion, in a copy, restored, is the floor (.8-4). Hostile variants the final check must include are in C5.

## Binding conditions for the repair and the final check
C1 b18 tests 429, 605 and 776 (two): start through startScribe, hold the same leaf authorization read the original held (not startScribe's own pre-check reads; the hold index changes, the target must not), inject a caller signal by wrapper, abort it while held, release, assert 0 provider calls after the abort (the original count per stage) and 0 facts. A deadline-only version may be added, never instead, unless the builder records a failed attempt showing the caller signal cannot reach the node.
C2 Per-fact nested test: Refused plus 0 facts, reached through resumeScribe.
C3 Per-fact forged-config test: through resumeScribe with a real actor and a config-forging wrapper; assert actor is real, FORGED_CONFIG appears in no fact and no claim. Keep `:622-628` untouched.
C4 Any assertion changed beyond entry path gets the plan's four-part record (old proved, new proves, why unreachable, remaining covering test with file and line). Skip count in each file equals base (the builder records both counts from the base commit).
C5 Falsification, each in a separate copy, repaired test red, then restored: (a) remove the abort race or the post-read aborted check at `graph.ts:134,165-166` (b18 abort tests: late provider call or non-error); (b) a repaired abort test with `controller.abort()` removed must not pass (proves the abort is the stopper); (c) node takes actor from `runtime.configurable.approvalMetadata` (`graph.ts:229`): forged-config test red; (d) remove the binding comparison at `graph.ts:143` and the node check at `:228-229` together: nested test red on error type and facts; (e) make the guard accept a missing store (`:140`): an existing guard test must go red, to show the repair did not just hide the guard.

## Contract
Changed: `qa/contracts/counselling-engine.md`, one amendment-log line appended at the end (clarify only; no clause loosened or tightened) recording the bar above. No criterion text edited. Contract edits invalidate any 6c stamp, which this branch needs anyway.

Not established: that a wrapper-injected signal reaches the node `runtime.signal` in this LangGraph version (no test run; reading only).
