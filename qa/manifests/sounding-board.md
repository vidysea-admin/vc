# Manifest - sounding-board (T-070 slice 1: explore before answering a choice question)
**Contract:** `qa/contracts/counselling-engine.md` B24.10, clauses (1) to (7), quoted in full below. B24.11 and B24.12 (slice 2: conclude, hand over) are in the contract but are NOT built in this unit.
**Goal task:** T-070 (TASKS.md), slice 1 of 2
**Date:** 2026-11-22
**Issues addressed:** none
**Executor:** one Sonnet build agent (parts U1, U2, U3 and two repairs), dispatched by the main session (maker). The maker wrote this manifest and did not write the code.
**Executor rationale:** one owner for the three product files of one package (`classify.ts`, `lang.ts`, `graph.ts` share the explore types and the route). Worktree `D:\vc\.worktrees\sounding-board`, branch `wave/sounding-board`, base da97efbb (codex/vc-completion).
**Fix cycle:** 0
**Status:** ready-for-check

Policy-Version: proportional-verification/2026-11-22.19

## Read this first: what this unit does not prove
- **No real model was called.** Every test uses a mock provider (the contract's "plumbing, mock provider, per B24.9"). Whether real replies help a student think, and how often the code check rejects a real draft, is NOT-YET-MEASURED, exactly as the contract says. That run needs `qa/gates/g-real.md` and is not part of this check.
- **Two mutants survived** (the anonymous rule, see "Falsification"). There is no recorded red run for "an anonymous turn never reaches explore".
- **The clause (3) question-text rule is narrow** (see "Behaviour a reviewer should know").
- **The mutants ran on 835a68c0, not on the final code head 13a87b32.** The code added after them (13a87b32) was not mutated.

## Criterion (verbatim from the contract, lines 577 to 607)
> **B24.10 (sounding board: explore before answering a choice question; signed-in only; T-070, gate `qa/gates/sounding-board-plan.md` answered 2026-11-22 with the recommended defaults; clause (7) from gate `qa/gates/sounding-board-q5-q9.md` Q-A, answered 2026-11-22):** On the signed-in student route, when a turn states a choice with no reason, or asks a "which" or "should I" question, the turn goes to an `explore` branch and its reply satisfies all of: (1) it holds exactly one question, counted by code, so a second "?" anywhere in the reply rejects the draft; (2) when the turn, the earlier messages and the student's facts hold no reason for the choice, the question asks for the reason; (3) when one option is named, it names 3 to 5 nearby options (counted by code), presents none of them as the answer or as a fact, and makes no factual statement about an option unless B2 is met (a reason may cite only a student fact or a KB source); (4) it never asks for a fact whose key is among the student's facts (B24.8) or whose answer is in the earlier messages; (5) "just tell me", and its Hindi and Hinglish forms from a fixed list in code, skip exploring and return the existing direct answer (`search_kb`); (6) when the model call fails or times out, or the code check rejects the draft, the turn returns the existing search answer and the student never sees an unchecked draft; (7) an option NAME in an exploring reply needs no knowledge-base source and may come from the model: it is a bare name, an option to look at. The reply never presents a name as the answer, as the best or recommended choice, or as a fact, and a name carries no source mark. Any factual statement about an option (what it is, where it is, cost, rank, fit, admission, a comparison, or a word that asserts one) still needs B2 exactly as clause (3) says; a name may be accompanied only by a reason that cites a student fact or a KB source. Clause (7) covers names only, in the signed-in `explore` branch only: it widens no other reply, route or claim kind, and a draft whose option carries an unsourced statement fails (3) and (7) and falls back under (6). An anonymous turn (B24.6) never reaches the `explore` branch, whatever its text. A plain fact question never reaches it. B24.6, the claim guard (B2), the score limit (B24.2), the sign-in classifier (`classifyQuestion`), and the crisis node and safety screen (B9, B24.7) are unchanged, and a crisis-shaped turn reaches the crisis node before any explore routing. Proof (plumbing, mock provider, per B24.9): a table test of the fixed openings (English, Hindi, Hinglish) showing the route taken for each; a test per numbered rule that goes red when that rule is removed; hostile variants (a second question hidden in an option line, "you should" in the question, a known fact asked under another key, an anonymous explore-shaped turn, the provider throwing, 6 options returned, "bas bata do", an option name with an unsourced descriptor, rank or figure attached, a name presented as "the best" or the answer); and the existing classifier, anonymous-route and zero-persistence tests green, with no existing assertion deleted or weakened. Model behaviour (that the real replies help the student think, and how often the check rejects a real draft) is **NOT-YET-MEASURED**: it needs a REAL run under `qa/gates/g-real.md` and an independent grader, and no pass line is set here. B22-S stays NOT-YET-MEASURED.

Gates behind it: `qa/gates/sounding-board-plan.md`, `qa/gates/sounding-board-q5-q9.md`, `qa/gates/plan-approved-sounding-board.md` (all answered).

## What changed
Code head 13a87b32 on `wave/sounding-board`. The commit after it (c4ab2ee1) adds only the two evidence files under `qa/evidence/sounding-board/`. Against base da97efbb, outside `qa/` and `docs/`: 13 files, +874 / -9 (`git diff --stat da97efbb..13a87b32 -- . ':!qa' ':!docs'`).

Code commits, in order:
- 9db45e5e U1: explore intent (stated choice, which / should I) and the just-tell-me list in `classifyIntent`.
- ec6a8fa5 U3: `student-explore` skill wording, answer-role routing, loader and role tests.
- 41f10520 U2: signed-in explore branch with the B24.10 code checks.
- 835a68c0 U2 fix: an option reason with no source rejects the whole draft (clause 7).
- 13a87b32 U2: a factual statement in the explore question text rejects the draft (clause 3).

Files:
- `packages/engine/src/student/classify.ts` (+83): the explore rules and the just-tell-me list.
- `packages/engine/src/student/graph.ts` (+248 / -9 with tests excluded; see the diff): the route to `explore`, the `explore()` function (line 2217), its one model call (`deps.provider.generate`, line 2238), the code checks on the draft, `exploreQuestionReason` (line 1104) and `exploreReply` (line 1205).
- `packages/engine/src/student/lang.ts` (+15).
- `packages/providers/src/index.ts` (1 line changed): the answer role for the new skill.
- `skills/student-explore/SKILL.md` (new, 53 lines; the one new file Umesh allowed for this unit) and `skills/vc-capabilities/SKILL.md` (+2).
- Test files changed: `packages/engine/tests/student-classify.test.ts` (+126), `student-graph.test.ts` (+333), the shared fixtures module in the same folder (+9 / -1), `capability-manifest.test.ts` (+1), `loader.test.ts` (+2), `packages/providers/tests/index.test.ts` (+8).
- `TASKS.md` (row T-070).
- The maker did not write or edit `qa/contracts/**`. The contract lines for B24.10 to B24.12 on this branch were folded by the checker (commits 0dfd3465, 432e3823, df889860).

### Behaviour a reviewer should know
- **Clause (3), question text (the builder's own statement of the rule and its limits).** `exploreQuestionReason(raw, own)` rejects a draft question as `factual_statement` when it holds a digit run the student did not type in their own message, or matches `EXPLORE_QUESTION_FACT_RE` (currency symbols and words, percent, a spelled-out number with a duration unit, rank words, a comparative with "than", a few Hinglish and Devanagari words). It does NOT catch: a factual claim in plain words with no figure, rank or comparison word; "since X" premises; Hinglish and Devanagari wording beyond the word list. A figure the student typed is allowed. A currency or rank word is always rejected, even when the student used it.
- **The anonymous rule has two layers** in `graph.ts`: the route node returns `search_kb` for every anonymous turn, and `explore()` refuses a non-signed-in input again.
- **"Unchanged" is not proven by the maker.** The contract says the claim guard, the score limit, `classifyQuestion`, the crisis node and the safety screen are unchanged. The builder was told not to touch them. The maker did not compare them symbol by symbol; the checker is asked to (ask 4).
- **Student data.** The explore model call sends the student's turn text and context to the configured provider role. In every test it is a mock. No live call was made in this unit.
- **No UI changed.** A student reaches this branch only on the signed-in route.

## Acceptance criteria and evidence
Tier: L (route floor: student-data; `tick.mjs --route da97efbb..13a87b32` -> floor L, dual true)
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:2238
Persona walk: skip (no UI surface changed)
Round: 1 (est 45 min)
SERIAL: one builder owned classify.ts, lang.ts and graph.ts because they share the explore types and the route; there was no second independent file set to give to another builder.
Final sha for every check below: 13a87b32 (code head; c4ab2ee1 adds evidence files only).

Tests[B24.10]: packages/engine/tests/student-classify.test.ts, packages/engine/tests/student-graph.test.ts, packages/engine/tests/crisis-defaults.test.ts, packages/engine/tests/capability-manifest.test.ts, packages/engine/tests/loader.test.ts, packages/engine/tests/pathlynks-tools.test.ts, packages/engine/tests/routing-probe.test.ts, packages/providers/tests/index.test.ts, apps/api/tests/anonymous-zero-persistence.test.ts — the first two hold the T-070 rule tests for the changed classifier and graph; crisis-defaults, capability-manifest, loader, pathlynks-tools and routing-probe read the changed graph, skill files or route; the providers file covers the changed answer-role line; the API file is the contract's named zero-persistence proof
How the set was chosen: one read-only selector on the diff da97efbb..835a68c0. It reported one gap (clause 3). Commit 13a87b32 closes it with a new test in `student-graph.test.ts` and touches only `graph.ts` and that test file, both already in the set, so no second selection was run.

Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/student-graph.test.ts` -> exit 0, tests 169, pass 169, fail 0, skipped 0
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/student-classify.test.ts` -> first run exit 1, 21 of 22 (only the timing test "TF-5 (ReDoS): classifyIntent stays linear on hostile input built from the new rule vocabulary" at 1775 ms); rerun once alone, same command: exit 0, tests 22, pass 22, fail 0, skipped 0. Both results are recorded; the test and its limit were not changed.
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/crisis-defaults.test.ts` -> exit 0, 19 of 19
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/capability-manifest.test.ts` -> exit 0, 3 of 3
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/loader.test.ts` -> exit 0, 23 of 23
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/pathlynks-tools.test.ts` -> exit 0, 60 of 60
Pre-check[B24.10]: 13a87b32 `cd packages/engine && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/routing-probe.test.ts` -> exit 0, 3 of 3
Pre-check[B24.10]: 13a87b32 `cd packages/providers && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/index.test.ts` -> exit 0, 50 of 50
Pre-check[B24.10]: 13a87b32 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/anonymous-zero-persistence.test.ts` -> exit 0, 36 of 36
Also on 13a87b32: `cd packages/engine && pnpm run typecheck` -> exit 0; `cd packages/providers && pnpm run typecheck` -> exit 0. No skips. No full suite was run.
Full record with wall times and test-file blob ids: `qa/evidence/sounding-board/precheck-13a87b3.md`. The round ran inside one call of `scripts/vc-testlock.sh`; the TF-5 rerun was a second call.

### Falsification (one single-hunk edit per run, in the copy `D:/vc/.worktrees/sb-falsify`, never in this tree)
Full table with the exact edit text, counts and assertion messages: `qa/evidence/sounding-board/falsify-835a68c.md`. All runs are on 835a68c0. Line numbers below are from that head; on 13a87b32 the same lines of `graph.ts` sit a few lines lower (not re-read line by line).

Falsify[B24.10]: M6a, `if (!verdict.ok) return fallback();` in `packages/engine/src/student/graph.ts` replaced so that a rejected draft is shown -> `student-graph.test.ts` goes from 2 red (timing tests only, also red with no edit) to 15 red; 12 of them are rule tests, among them "T-070 U2 check 6 (fallback): a provider error, a timeout and a rejected draft each return today's search answer; the student never sees the draft". Restored; `git status --short` empty.

## Capability coverage
| Capability (clause) | Named check | Falsifying edit (single hunk, single file) | Result |
|---|---|---|---|
| (1) exactly one question | student-graph.test.ts "T-070 U2 check 1 (one question): a second '?' anywhere in the reply rejects the draft - in an option name, an option reason, or a second question sentence" | M1: `return countQuestionMarks(message) === 1 ? message : undefined;` -> `return message;` in `packages/engine/src/student/graph.ts` (1202) | red, 2 rule tests |
| (2) asks for the reason | "T-070 U2 check 2 (ask for the reason): ..." | M2: the clause 2 check line removed, `graph.ts` (1173) | red, 1 rule test |
| (3) 3 to 5 options | "T-070 U2 check 3 (3 to 5 options, counted by code): ..." | M3: the option-count check line removed, `graph.ts` (1193) | red, 5 rule tests |
| (3) no factual statement in the QUESTION text | "T-070 U2" clause-3 question-text test added in 13a87b32 | none run | UNVERIFIED by a mutant (debt; the maker will mint a ledger row at the dual reconcile). Only evidence: the builder's red-first run, 1 fail of 169 before the code change, 169 of 169 after; that log is in the session scratchpad, not committed |
| (4) never asks a known fact | "T-070 U2 check 4 (never ask a known fact): ..." | M4: the `asksKnownFact` check line removed, `graph.ts` (1194) | red, 1 rule test |
| (5) "just tell me" skips exploring | "T-070 U2 check 5 ('just tell me'): ..." and three T-070 U1 tests in student-classify.test.ts | M5: `return JUST_TELL_ME_RULES.some((re) => re.test(t));` -> `return false;` in `packages/engine/src/student/classify.ts` (335) | red in both files |
| (6) fallback, rejected draft | "T-070 U2 check 6 (fallback): ..." | M6a (above) | red, 12 rule tests |
| (6) fallback, model error or timeout | same test | M6b: `if (!draft) return fallback();` replaced so a fixed question is shown, `graph.ts` (2261) | red, 1 rule test |
| (7) reason with no source rejects the draft | "T-070 U2 check 3 / clause (7): an option reason with no source ..." | M7b: `if (!citesFact) return { ok: false, why: "option_reason_unsourced" };` removed, `graph.ts` (1186) | red, 1 rule test |
| (7) sourced reason with a figure, rank or comparison | "T-070 U2 check 3 / clause (7): a reason that cites a real student fact key but also states a figure ..." | M7c: the reason content check line removed, `graph.ts` (1187) | red, 2 rule tests |
| (7) option name is a bare name | "T-070 U2 check 3: an option name carries no descriptor, rank, figure or 'best' mark ..." | M7a: not run (its lock wait timed out, exit 75, and the run was then stopped on the maker's instruction) | UNVERIFIED by a mutant (debt, same ledger row). This test did go red under M6a |
| anonymous never reaches explore | "T-070 U2 anonymous: an anonymous explore-shaped turn never reaches explore" | MA1 (route node layer, `graph.ts` 1502) and MA2 (`explore()` guard, `graph.ts` 2213), one at a time | BOTH SURVIVED: each layer covers for the other, so no single-hunk edit can turn the test red. UNVERIFIED (debt, same ledger row). A run with both layers removed was not made |
| crisis before explore routing | existing crisis tests R1, R7, U6h L5, D-110 C4, G5, H3 | MC: `(s: State) => (s.result ? STUDENT_NODES.finish : STUDENT_NODES.route)` -> `(s: State) => STUDENT_NODES.route`, `graph.ts` (1544) | red, 6 existing crisis tests. The test named "T-070 U2 crisis first" was NOT among the red ones |

mutant-cap-raise: 12 mutants were run, 11 beyond the floor of 1 (the cap at tier L is 10). Cause: the maker's first build brief asked for one mutant per numbered rule; the maker stopped the rest at about 18:00. This is a process fault of the maker, recorded here, not a product claim.

## Not done, stated plainly
- **Real-model behaviour:** not measured (see the top of this file). No student data left this machine in this unit.
- **Hindi and Hinglish lines** (the just-tell-me list, the reply frame lines, the word lists) were written by the build agent and have not been read by a Hindi-speaking human.
- **Timing tests are load-sensitive on this machine.** On the final head, TF-5 failed once at 1775 ms and passed alone. In the falsification copy, with no edit, these timing tests were red under load: S13 fix-c1, T-059, TF-5, T4, and this unit's own "T-070 U1 (ReDoS): the explore rules stay linear on hostile input built from their vocabulary". "T-057 r2 budget" was red only under M6a and M6b and was not re-run. Whether any of the new patterns is truly slow on hostile input was not measured apart from those tests; `EXPLORE_QUESTION_FACT_RE` (added in 13a87b32) has no timing test of its own that the maker knows of.
- **Slice 2** (B24.11 conclude, B24.12 hand over, the two-turn limit) is planned and approved (`qa/gates/plan-approved-sounding-board-slice2.md`) but not built. It starts only after this unit passes.
- **No full suite, no browser run, no push, no merge.**
- **Data-boundary check** (`python D:/ai_os/.claude/skills/_shared_validation/data_boundary.py D:/vc/.worktrees/sounding-board`, run on c4ab2ee1 at 19:28): 117 files on the tree are flagged, 0 of them added or changed by this unit (the flagged list was compared, path by path, with `git diff --name-only da97efbb..HEAD`, 26 files). All 117 are tracked files that came with the base, mostly under `qa/evidence`. An earlier run on this branch had flagged 118; the 1 this unit had added was fixed in cca5f05b. The check still exits non-zero for the tree as a whole; that is the open safe-domains question for Umesh, not something this unit changed.
- **Leftovers, not deleted:** `D:/vc/.worktrees/sb-falsify` (detached at 835a68c0, clean); the build agent's round and mutant logs in the session scratchpad.

## Asks for the checker (outcome, not construction)
1. Prove each numbered clause by what the student would receive, not by reading the check functions: drive the student graph on the signed-in route with a mock provider that returns hostile drafts. Try: a second "?" in an option name, in a reason, as a second sentence, and as a full-width or Devanagari mark; 0, 2, 6 options and padded duplicates; a name with a descriptor, a rank, a figure, "the best"; "you should" and "I recommend" anywhere; a reason with no fact key, with a key the student does not have, and with a real key plus a figure, rank or comparison; a question that asks a known fact under another key.
2. Clause (3), question text: a figure the student did not type, a currency word, a percent, a rank word, a comparative. Then the known limit: a factual claim in plain words with no figure, rank or comparison word (for example a question that states where a course is taught). Say whether the draft passes, and whether that breaks clause (3) as written. The rule and its limits are quoted above as the builder's statement, not as a verified fact.
3. The anonymous rule: prove that an anonymous explore-shaped turn makes no explore model call. Decide what the two surviving mutants mean. A copy with both layers removed is the direct test; it needs two hunks in one file, so the maker did not put it in the table.
4. "Unchanged": show an empty diff, base to head, for `classifyQuestion`, `guardClaims`, the score limit, the crisis guard and the safety screen, and for `packages/engine/src/cards/`. Show that no existing assertion was deleted or weakened in the changed test files.
5. Routing: "just tell me" in English, Hindi and Hinglish, with mixed case, a trailing dot, extra spaces and a hidden zero-width character. A plain fact question that begins with "which" (for example which documents a visa needs): does it reach `explore`? The contract says a "which" question explores and also that a plain fact question never does; say which one the code follows and whether that is a breach.
6. Crisis first: a crisis-shaped explore turn returns the fixed crisis message, byte-identical, with no explore model call. Note that the test named "T-070 U2 crisis first" did not go red under mutant MC.
7. Student data at `packages/engine/src/student/graph.ts:2238`: list exactly what the call sends (turn text, earlier messages, facts) and to which provider role; confirm the branch writes nothing and calls no write dependency. Make no live model call and use no real student data.
8. Timing tests: judge them under the flaky / timing rule. They are a product finding only if a pattern is shown to be slow on hostile input by measurement.
9. Machine rules: free memory is under 1 GB and the test lock runs one job at a time. Put all your test files in ONE call of `scripts/vc-testlock.sh`; long lock waits are normal and are blocked time. Reuse the pre-check results above where their identity holds. Delete nothing outside your own throwaway copy.

## Metrics
Metrics: start=2026-11-22T12:17:55+05:30 end=2026-11-22T19:27:00+05:30 builder_min=unavailable check_min=unavailable wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=1 mutations=12 cycle=0 policy=proportional-verification/2026-11-22.19 tokens=unavailable
Start is the commit time of the build brief (9d7ba537); end is the commit time of the evidence (c4ab2ee1). What is known about builder time: the first build (U1 to U3) took about 68 minutes and 249,256 tokens as reported at its hand-back; the two repairs, the mutant runs and the final round ran inside one long agent life in which waits for the shared test lock dominated (the final round alone waited about 50 minutes), and were not timed separately.
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
