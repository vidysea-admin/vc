# Manifest - llm-chain-hop-timeout-vs-deadline (the first model's default time limit in the text chain goes from 8 s to 6 s, so the second model keeps about 6 s of the 12 s whole-call limit)
**Contract:** none new. Ground truth for the criteria below: criteria C1, C2 and C3 of the readiness plan for this queue row (quoted verbatim), the owner's approval of the row (D-156 item 6) and the maker's value choice (D-158 item 5). `qa/contracts/` was not edited.
**Goal task:** none (queue row `llm-chain-hop-timeout-vs-deadline`, approved 2026-11-25)
**Date:** 2026-11-25
**Issues addressed:** ISS-llm-ollama-primary-1 (the second model had about 4 s and was cut off). The maker closes nothing; the checker rules.
**Executor:** claude-sonnet-subagent (one builder, then a fresh builder for the review repair; worktree `D:/vc/.worktrees/llm-followups`, branch `wave/llm-followups`)
**Fix cycle:** 0
**Dual check:** no (the route tool gives no floor for this diff: `{"floor":null,"dual":false,"rules_fired":[]}`; no auth, tenancy, security or production-write path is touched)
**Persona walk:** skip (no screen changed)
**Status:** checked-PASS

Policy-Version: proportional-verification/2026-11-22.19

## Acceptance criteria (verbatim from the brief)
- **C1** After a first hop that hangs to its own limit, the second hop still has at least 6000 ms with the shipped defaults. Test: chain built through `loadTextChainConfig` with no timing settings, fake fetch, node mock timers; hop 1 never answers, hop 2 answers after 5900 ms of fake time; the chain returns hop 2's value (the test fails on today's defaults, where hop 2 is cut at about 4000 ms). Verify (run in `packages/providers`): `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C13 hop budget" tests/ollama.test.ts`
- **C2** The relationship is pinned so it cannot slide back: a test fails when `TEXT_CHAIN_DEFAULT_DEADLINE_MS - TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS` is under 6000 for a two-model chain. The product bound stays 12000 (deadline unchanged) and explicit settings still win: a user-set pair such as hop 5000 and deadline 120 still loads and still ends at the deadline (existing tests "p1-lk1 C4" and the "GLM timeout" case at `ollama.test.ts:541` and `:587-611` stay green and unedited). Verify: `... --test-name-pattern="C13 hop budget invariant|p1-lk1 C4:" tests/ollama.test.ts`
- **C3** Nothing else moves. In `ollama.test.ts` the ONLY edited existing line is the literal for the default hop timeout in "p1-lk1 C4b" (`:620`, 8_000 becomes the owner's value); the file is otherwise green: 60 existing tests plus the new ones. A model that answers inside its own hop limit still gets the answer; both models hung still ends within 12 s with `AiUnavailableError` and one alert (existing "p1-lk1 C3" and "p1-lk1 C4"). Verify: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/ollama.test.ts` (one file, green) and `git diff` on that file shows the single changed assertion line besides added tests.

## What this unit does not prove
- **The second model gets 5999 ms, not 6000 ms. The checker rules on this.** The failover class waits between two models even when its delay is set to zero (a zero timer still takes 1 ms). With the shipped defaults the first model is cut at 6000 ms, the second starts at 6001 ms and the whole call ends at 12000 ms. C1's own test (an answer 5900 ms after the second model starts) is met. The words "at least 6000 ms" in C1, in two test names and in the source comment are 1 ms generous. The test "C13 hop budget exact" pins the true numbers.
- **The value 6000 is the maker's choice, not the owner's.** C3 says "the owner's value". The owner approved the row; the value was chosen by the maker in D-158 item 5 (the largest first-model limit that keeps 6 s for the second model inside the unchanged 12 s limit). The owner has not been asked about the number itself.
- **A chain with the slower model first is cut more often.** The code default order puts the GLM model first (`TEXT_CHAIN_DEFAULT_SPEC`, `packages/providers/src/index.ts:377`). Measured on 20 calls of the evaluation prompt (D-108, `docs/DECISIONS.md:985`): GLM p50 5355 ms, p95 9310 ms, max 9715 ms; DeepSeek p50 1229 ms, p95 2674 ms, max 2779 ms. With a 6 s limit a GLM-first chain moves to the second model more often than with 8 s. The drafted deploy mail sets DeepSeek first, and `.env.example` now says to put the faster model first.
- **A chain with one model is cut at 6 s instead of 8 s.** There is no second model to use the time saved.
- **Callers with a shorter limit than 12 s still cut the chain earlier.** The explore call has its own 8 s limit (`packages/engine/src/student/graph.ts:1068`, used at `:2297-2318`). If the first model hangs there, the second model gets about 2 s (before this change: none). No file holds a measured duration of the explore call, so whether 2 s is enough there is not known. Other caller limits for chain calls: general guidance up to 20 s, language detection 1.5 s, query rewrite 2 s, follow-up resolver 2 s, whole turn 25 s (`apps/api/src/chat.ts:155`).
- **The safety screen is not affected.** It runs on the base provider with its own 8 s limit (`packages/engine/src/guards/concern-classifier.ts:51`), never on the chain.
- **No live model call.** Every test uses a fake fetch and mock timers. The live figures quoted here are from earlier records: in the live extraction of the parent unit the first model was aborted at 8025 ms and the second was cut at 3966 ms (`qa/verdicts/llm-ollama-primary.md:39-40`).
- **One test title is stale on purpose.** "p1-lk1 C4b" still says "8000 ms hop timeout" in its title while its assertion now expects 6000. C3 allows exactly one edited existing line, and that line is the assertion. The title is left for a later wording change.
- **Tests run:** the whole `packages/providers/tests/ollama.test.ts` (65 tests) and the two criterion patterns. No other file and no full suite. `packages/providers/tests/failover.test.ts` (21 tests) was run green by the first builder before the repair; no source line changed after that run (see "What changed").

## What changed
Five commits on top of f8342c5e: 8787fa42 (tests, red), 99d51dc8 (the constant), e21d203f (test harness: 10 ms steps, one step-sensitive assertion dropped), ab0aa12f (the exact test), 2d5f4ff5 (`.env.example`). `git diff --numstat f8342c5e 2d5f4ff5`: `.env.example` 2 added / 1 removed; `packages/providers/src/index.ts` 2 / 2; `packages/providers/tests/ollama.test.ts` 128 / 1.
- `packages/providers/src/index.ts`, the only source file: `TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS` is `6_000` (was `8_000`) and its doc comment says so. Both lines are in 99d51dc8; no source line changed after it.
- `packages/providers/tests/ollama.test.ts`: five new tests named `C13 hop budget ...`; one existing line edited, the literal in "p1-lk1 C4b" (`8_000` to `6_000`). That edit is in 99d51dc8 together with the constant, not in the tests-first commit.
- `.env.example`: the comment on the two timing settings names the new default (6000) and a second comment line says to put the faster model first. Names only, no values.
- No new file, no new setting, no change to the failover class, the deadline or any caller.

## Decisions
- **6 s, one constant (D-158 item 5).** The other options were a 5 s limit, a 16 s whole-call limit, or a reserve mechanism in the shared failover class. One constant is the smallest change that gives the second model the time the ledger row asks for.
- **The deadline stays 12 s.** The product bound a student waits for one chain call does not move.
- **The 1 ms gap is stated, not hidden.** Closing it would mean a 5999 ms constant or a change in the shared failover class. Neither was built; the exact test documents the real numbers and the checker decides whether C1's wording is met.
- **The stale title is left** (see above): C3's one-line rule wins over a tidy title.

## Verification scope
Tier: S (one default constant and its comment in one module, one settings comment, tests; the route tool gives no floor; no L trigger: no flag or setting is added or renamed, no concurrency primitive changes)
Round: 3 files, 3 criteria, est 30 min - one constant and its comment, one settings comment, five new tests in one test file.
Owners: providers (one builder at a time)
Base / checked state: base f8342c5e; code head 2d5f4ff5 (`git rev-parse 2d5f4ff5` in the worktree gives the full id); the manifest commit follows and changes only this file.
Gate answers: none applies. No data path, provider, setting name or approval changes; the owner's approval of Ollama for chat text (D-155 item 2, D-156 item 1) is untouched.
Affected tests / full-suite trigger: `packages/providers/tests/ollama.test.ts` (whole file, 65 tests, 5 new). No full suite; no full-suite trigger applies.
Tests[C1]: packages/providers/tests/ollama.test.ts::"C13 hop budget: with the shipped defaults a first model that hangs to its own limit still leaves the second model 6000 ms" — the criterion's own case: the first model never answers, the second answers 5900 ms after it starts, the chain returns that answer
Tests[C1]: packages/providers/tests/ollama.test.ts::"C13 hop budget exact: the second model is still alive 5999 ms after it starts, and the call ends at 12000 ms" — the true numbers at 1 ms steps: first model cut at 6000 ms, second alive 5999 ms later, call over at 12000 ms
Tests[C2]: packages/providers/tests/ollama.test.ts::"C13 hop budget invariant: deadline minus default hop timeout leaves a two-model chain at least 6000 ms for the second model" — fails when the two default constants drift so that less than 6000 ms is left
Tests[C2]: packages/providers/tests/ollama.test.ts::"C13 hop budget explicit settings win: a user-set pair (hop 5000, deadline 120) still loads as written" — a pair set by the operator is loaded unchanged
Tests[C2]: packages/providers/tests/ollama.test.ts::"p1-lk1 C4: the product deadline is honoured (configurable) and the in-flight request is aborted" — existing and unedited: a set deadline still ends the call and aborts the request
Tests[C2]: packages/providers/tests/ollama.test.ts (the "GLM timeout" row, line 541, of the existing table-driven failover test, with an explicit 30 ms hop limit; the test name is built from the row label) — existing and unedited: an explicit hop limit still moves to the second model
Tests[C3]: packages/providers/tests/ollama.test.ts::"p1-lk1 C4b: defaults - 12000 ms product deadline and 8000 ms hop timeout when nothing is set; env overrides them" — the one edited existing line: the default literal, now 6000
Tests[C3]: packages/providers/tests/ollama.test.ts::"C13 hop budget: both models hung with the shipped defaults still ends within 12 s with AiUnavailableError and one alert" — both models hung with the new default still ends at the 12 s limit with one alert
Tests[C3]: packages/providers/tests/ollama.test.ts::"p1-lk1 C3: single pass - both hops failing retryably makes exactly one attempt per hop (no wrap-around) then AiUnavailableError + one alert" — existing and unedited: one attempt per model, then unavailable with one alert
Tests[C3]: packages/providers/tests/ollama.test.ts (the other existing tests of the file, run in the same command) — everything else in the file must stay green and unedited
Falsify[C1]: packages/providers/tests/ollama.test.ts::"C13 hop budget: with the shipped defaults a first model that hangs to its own limit still leaves the second model 6000 ms" red@8787fa42 green@e21d203f — red at the tests-first commit (default still 8000). The test body changed in e21d203f (10 ms steps), so the builder re-ran the pattern with the constant put back to 8000: 2 passed, 2 failed (this test and the invariant test). Whether that re-run was made in a copy was not recorded.
Falsify[C2]: packages/providers/tests/ollama.test.ts::"C13 hop budget invariant: deadline minus default hop timeout leaves a two-model chain at least 6000 ms for the second model" red@8787fa42 green@e21d203f — red message at the tests-first commit: "deadline 12000 - hop 8000 leaves 4000 ms for hop 2"
Pre-check[C1]: 2d5f4ff5 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C13 hop budget" tests/ollama.test.ts` (in packages/providers) -> pass 5, 0 failed, 0 skipped t=7.92 blobs=packages/providers/tests/ollama.test.ts:4458225
Pre-check[C2]: 2d5f4ff5 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C13 hop budget invariant|p1-lk1 C4:" tests/ollama.test.ts` (in packages/providers) -> pass 2, 0 failed, 0 skipped t=6.79 blobs=packages/providers/tests/ollama.test.ts:4458225
Pre-check[C2]: 2d5f4ff5 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/ollama.test.ts` (in packages/providers) -> pass 65, 0 failed, 0 skipped t=5.33 blobs=packages/providers/tests/ollama.test.ts:4458225
Pre-check[C3]: 2d5f4ff5 `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/ollama.test.ts` (in packages/providers) -> pass 65, 0 failed, 0 skipped t=5.33 blobs=packages/providers/tests/ollama.test.ts:4458225
Metrics: start=unavailable end=2026-11-25T17:39:21+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=1 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=unavailable mutants=0 defects_unit=unavailable defects_6c=unavailable

Notes on the lines above:
- The three Pre-check commands were run by the maker one after another at 2d5f4ff5 on a clean tree (17:38 to 17:39 IST). The whole-file line appears under two criteria because the "explicit settings" test and the "GLM timeout" row of the second criterion are not inside that criterion's own name pattern.
- **The exact test has a red run, but not as a commit pair, and it broke the copy rule.** Test "C13 hop budget exact: the second model is still alive 5999 ms after it starts, and the call ends at 12000 ms" was added after the constant, so no commit holds it red. The repair builder showed it red by putting the constant back to 8000 for one run (message: "hop 1 was cut at 6000 and hop 2 started"; 0 passed, 1 failed) and green at ab0aa12f. Process deviation: that edit was made in the bound working tree, not in a copy. The file was restored with `git checkout` and the tree was clean afterwards (it is clean at 2d5f4ff5).
- **No red-then-green proof is recorded for the third criterion.** The edited literal in "p1-lk1 C4b" was changed in the same commit as the constant (99d51dc8), so it never stood red on its own. One mutant covers all three criteria at once and is left to the checker, in a copy: put `TEXT_CHAIN_DEFAULT_HOP_TIMEOUT_MS` back to `8_000`; expected red: "p1-lk1 C4b", the first C13 test, the invariant test and the exact test.
- Typecheck: `bash ../../scripts/vc-testlock.sh pnpm typecheck` in `packages/providers`, exit 0, run on the tree of ab0aa12f; 2d5f4ff5 changes only `.env.example`.
- No test reads the comment text of `.env.example`: `apps/api/tests/auth.test.ts:287-289` and `packages/schemas/tests/sources.test.ts:154-169` match `NAME=` lines only.
- The builder was dispatched at about 16:47 IST (D-158, Result line); waits for the shared test slot were not measured, so `blocked_min` is not a measurement.

## How to verify (commands + expected)
- In `packages/providers`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C13 hop budget" tests/ollama.test.ts` -> expected: 5 pass, 0 fail.
- In `packages/providers`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C13 hop budget invariant|p1-lk1 C4:" tests/ollama.test.ts` -> expected: 2 pass, 0 fail.
- In `packages/providers`: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/ollama.test.ts` -> expected: 65 pass, 0 fail.
- `git diff f8342c5e 2d5f4ff5 -- packages/providers/tests/ollama.test.ts` -> expected: exactly one removed line (the `8_000` literal of "p1-lk1 C4b"), everything else added.
- `git diff f8342c5e 2d5f4ff5 -- packages/providers/src/index.ts` -> expected: the constant and its doc comment, nothing else.
- Hostile variants worth trying in a copy: the constant back to `8_000` (see the note above); the deadline constant raised to 16000 (the invariant test stays green, the "both models hung ... within 12 s" test and "p1-lk1 C4b" should go red); an operator-set pair read wrongly (the "explicit settings win" test should go red).

## Test selection (haiku)
One selector agent (Explore, haiku) read the diff of the first build, the three criteria and the candidate list. Its result, condensed by the maker (the selector's own lines were not kept verbatim); the exact test was added by the repair afterwards and is listed by the maker:
- Tests: every changed behaviour is covered inside `packages/providers/tests/ollama.test.ts`; the selected tests are the Tests lines above.
- Dropped: `qa/evidence/p1-lk1w-check/outcome.test.ts` (it sets explicit timing values, so the default does not reach it).
- Sibling: `packages/providers/src/index.ts:429` changed (the default the loader returns is now 6000) and `:2208` changed (the fallback when no value is passed); `:375` and `:2225` not affected. `.env.example:89` changed. `deploy/cloudrun.env.template:63` and `docs/DEVOPS-HANDOVER.md:405` not affected (they name the settings, not the default).

## Capability coverage
Needs only node, tsx and the repo's test-lock script. No browser, no live service, no database, no model call.

## Live browser evidence
Not UI-touching.

## Review
Senior review of the first build at e21d203f (fresh-context agent, read-only): verdict **Warning**, no must-fix, five findings. Handled in ab0aa12f and 2d5f4ff5; the repair itself was not reviewed again, so the checker reads it fresh.
- **Finding 1, `.env.example` still named the old default:** fixed in 2d5f4ff5.
- **Finding 2, the stale title of "p1-lk1 C4b":** left on purpose (C3's one-line rule), recorded above.
- **Finding 3, a chain with the slower model first is cut more often:** recorded above with the measured figures; `.env.example` now says to put the faster model first.
- **Finding 4, no test pinned the exact step at which the second model is cut:** the exact test was added in ab0aa12f; it is the test that showed the 1 ms gap.
- **Finding 5, a one-model chain is cut at 6 s:** recorded above; no code change.
