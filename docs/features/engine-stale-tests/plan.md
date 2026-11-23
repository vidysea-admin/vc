# Plan: engine-stale-tests (T-074, the fix)

Date: 2026-11-22 (the time is the commit time of this file).
Branch: `wave/engine-stale-tests`, cut from `integrate/vc-22nov` at `90930699`.

## Where this work comes from
- `TASKS.md` row T-074 and `docs/DECISIONS.md` D-146, point 7: "cause first; a fix needs its own plan". This is that plan.
- Umesh's instruction of 2026-11-22 to build what is remaining. Item 8 of the list he answered was "old engine
  tests (1 hang, 2 fail)".

## What the diagnosis found
A read-only agent ran on base `da97efbb` on 2026-11-22. Its findings are not yet checked by anyone else.

- Commit `da97efbb` (D-144, T-062) added a session-invocation guard in `packages/engine/src/scribe/graph.ts`
  (about lines 139 to 144). It did not change the tests below.
- The tests call `h.graph.invoke` directly. That path never goes through the authorized start, so the guard refuses
  the run with `ProviderAuthorizationRefusedError`.
- `packages/engine/tests/b18-suppression-outcome.test.ts`:
  - the test near line 429 hangs. The third consent read never happens, so its `await ready` never resolves;
  - three more tests (one near lines 605 to 620, two near lines 775 to 792) fail for the same reason. They fail
    instead of hanging only because they race `ready` against another promise. The baseline record counts 1 red
    in this file; the diagnosis counts 4.
- `packages/engine/tests/scribe-per-fact.test.ts`: the two T046 tests near lines 671 and 717 fail, because the
  refusal arrives before the `ApprovalResponseError` they expect. In the first one the nested second graph has a
  different binding from the outer graph.
- The property these tests guard still holds in the product: 0 facts and 0 claims are written.
- These tests were last green in evidence dated 2026-10-17 and 2026-10-19, before the guard existed. The runs
  recorded for T-062 and T-063 did not include these two files.

## Research verdict
`extend-existing` -> `packages/engine/tests/b18-suppression-outcome.test.ts` (near 429, 605 to 620, 775 to 792) and
`packages/engine/tests/scribe-per-fact.test.ts` (near 671, 717). No new file and no new function in product code.

## What changes
Two test files, edited in place. Nothing else.

- No change under `packages/engine/src/**` or any other product code.
- No change to `package.json`, the test command or any runner setting.
- No new file. No deleted test. No `skip`, `todo` or expected-failure mark added to an existing test.

## The rule for every repaired test (this is a protected test change)
1. The guard is intended. A repaired test enters through the authorized start path that product code uses, not
   through a direct `invoke`.
2. Keep the test's original trigger and its original expected outcome wherever the authorized path can reach them.
3. Change a trigger or an expected outcome only when the original one cannot be reached through the authorized
   path by construction. For each such test the builder records: what the old assertion proved, what the new one
   proves, why the old one cannot be reached, and which existing test (file and line) still covers the old path.
   If no test covers it any more, the record says so plainly.
4. The assertions on the guarded property itself (0 facts, 0 claims, no write after a refusal or an abort) stay.

Two known cases that the checker must rule on:
- The hung b18 test. The diagnosis tried a version that starts through `historyStart` with a writer deadline of
  2000 ms. It passes, but the abort then comes from the writer deadline and not from a caller signal.
- The two T046 tests. The diagnosis tried expecting `ProviderAuthorizationRefusedError`. Both pass, but they then
  prove the refusal at the guard and no longer the older edit-actor path.

## Acceptance
- The contract criteria in `qa/contracts/counselling-engine.md` that these six tests are instruments for. The
  builder quotes them with line numbers; the plan review confirms which ones they are.
- Both test files, run by name with `--test-timeout=60000 --test-force-exit`, finish with 0 failures. The skip
  count is the same as on the base commit.
- The engine typecheck is green.
- One falsification per repaired criterion, in a separate copy: a product-code change that breaks the guarded
  property turns the repaired test red; the change is then removed.

## Tier and check
Tier L, because a protected test change forces it. One checker, unless the route tool reports a rule that needs
two. An independent plan review by a fresh checker runs alongside the build.

Round: 2 files, 2 or 3 criteria, est 45 min. Basis: both fixes were already tried once on the base commit; the b18
file takes several minutes per run; five agents share the two slots of the test lock.

## Out of scope (reported to Umesh as candidates, not built here)
- Adding `--test-timeout` and `--test-force-exit` to the engine's test command, so that a stale test fails instead
  of hanging the whole run. This is a runner-setting change.
- The TF-5 timing test in `packages/engine/tests/student-classify.test.ts`. The diagnosis measured growth of about
  n^1.9 in `classifyIntent` for one input shape (2 runs only). That is product code.
- The B22 command-line test with a 30 s limit (`p1-runners.test.ts`), which fails on this machine because the
  child process starts slowly.
- The `ISS-t-018-rev-2` test with a 200 ms deadline, which failed 3 of 3 runs alone on this machine.
