# Verdict B (second coordinator): sounding-board, cycle 1
Date: 2026-11-23. Bound root: D:/vc/.worktrees/sounding-board. Code head 7c8b8f53, manifest commit 16ae8609, repair base 9e86240f, base da97efbb.
Cycle checked: 1
Retry: none (first dispatch of cycle 1)
Policy: proportional-verification/2026-11-22.19. Tier L (student-data, `dual-trigger: student-data packages/engine/src/student/graph.ts:2302`).

VERDICT: BLOCKED-PROCESS
Cited cause: the machine floors never held. Four bounded waits (14:37:50 to 15:16:18 IST, 75 readings, evidence `qa/evidence/check-sounding-board-b-20261123/c1/00-floor-waits.txt`) had 0 readings with all three floors met. Commit-free memory peaked at 3.92 GB (floor 4) and was mostly 1 to 3 GB (low 0.43); free RAM ranged 0.47 to 3.13 GB (floor 1.5); free C: was 5.8 to 10.1 GB (floor 6, met from 14:40). No test ran, so nothing is judged PASS or FAIL.

## Check plan (step 0)
- Tier: the manifest says L with a cited student-data dual trigger; the repair diff touches only that student-data code, so the tier is unchanged. I did not re-run `tick.mjs --route` (no test needed it, and the tier is already at the highest floor).
- Failed criterion to re-run: lang.test.ts "C7 no inline Devanagari language test is left in the student graph or the voice escalation" (needs the lock).
- Criteria whose inputs the repair touches (graph.ts, lang.ts): B24.10 as a whole. Affected tests chosen: lang.test.ts, student-graph.test.ts, crisis-defaults.test.ts, routing-probe.test.ts, pathlynks-tools.test.ts, API anonymous-zero-persistence.test.ts, widget voice.test.js (reads lang.ts as source), engine typecheck.
- Falsification for the repaired item (.13-10c): C7 red on the 9e86240f tree, green on the bound tree, plus one single-hunk edit in a copy (F1) that puts the inline range back.
- Outcome proof: a differential probe, 9e86240f vs 7c8b8f53, through the exported `exploreQuestionReason` and `vetExploreDraft`, with ZWJ, ZWNJ, U+0900, U+097F, U+0980, mixed Latin and Devanagari and the empty string; a probe-teeth run on a copy with the class shrunk by one code point.
- No UI surface (engine only): no Mode D. No real model call and no outside service.
- SERIAL: one-slot test lock and memory floors.

## Done (no lock needed; identities in the checkpoint)
1. Repair diff read in full (step 4c on the repair range). Outside `qa/` only `packages/engine/src/student/graph.ts` and `lang.ts` changed; both are in the manifest. `lang.ts` +3: `export const DEVANAGARI_CHAR_CLASS = "[\\u0900-\\u097F]"`. `graph.ts`: the import, `DEVANAGARI_JOINER_RE` (a `RegExp` built over `String.raw`), `hasHiddenChars` using it, and `EXPLORE_STEER_RE` and `EXPLORE_NAME_VERB_RE` rebuilt as `new RegExp(String.raw ..., flags)` with the class interpolated. The 3 deleted lines are the old inline ranges. No test, contract or skill file changed. Whole-unit diff (`da97efbb..7c8b8f53`, outside qa and docs): 13 files, all named in the manifest; no deleted function, export or test.
2. Regex equivalence by source: a node script compiled the old (9e86240f) and new (7c8b8f53) statements from git blobs. After naming the one difference (inline range vs the class), source and flags are identical for the steer regex (i), the verb regex (iu) and the joiner regex (g), and `HIDDEN_CHARS_RE` is identical. Old had 5 inline ranges, new has 0. This is a source comparison, not the string-level proof asked for; that part is under Remaining. File: `c1/01-srcdiff-outside-lock.json` (ran outside the lock because it reads git blobs only and starts no test).
3. Tests that read these files as source text: only lang.test.ts C7 (graph.ts, voice.ts) and apps/widget voice.test.js R1 (lang.ts, Hindi helpline fragments; `lang.ts` gained a line with no Hindi text). Both are in the Remaining list.

## Remaining (nothing below has a result)
- Lock round 1, prepared as `c1/scripts/run-all.sh` (copies F1 and F2 exist at D:/_chk_sounding_board_b): srcdiff in the lock; the differential probe old vs new (about 9000 strings by 7 sinks; compares the full result of `exploreQuestionReason` and `vetExploreDraft`) with its anchor table for joiners and the U+0900, U+097F, U+0980 edges; the probe-teeth run on F2; the 7 test files above; the engine typecheck; the C7 falsification (old state red; copy F1 green, then red after one hunk, then restored).
- Estimate: 6 to 8 minutes inside one lock hold once free RAM >= 1.5 GB, commit-free >= 4 GB and C: >= 6 GB hold (the maker records 2.5 minutes of tests on 7c8b8f53).
- Judgement of the manifest's "does not prove" and known-limit claims: needs the probe result first.

## Findings
FAILURES: none. No PROPOSED-ISSUE lines. Nothing found so far points to a defect in the repair; the evidence is not complete, so no PASS.
HUMAN_GATE-REQUEST: none. The memory shortage (commit-free 1 to 3 GB for 39 minutes while other sessions run) is the owner's to relieve; dispatch the retry when the three floors hold.

CAPABILITY-COVERAGE: not-applicable (nothing reproduced; the F1 falsification row for the repaired item is prepared, not run)
LIVE-BROWSER: not-applicable (engine package and tests; no UI path changed)
ISSUES-WRITTEN: none (a dual-check coordinator writes no rows)
EXECUTOR: claude-sonnet-subagent
SCOREBOARD: 0/1 criteria evidenced at cycle 1 (B24.10 not judged)
TIER: L (student-data, packages/engine/src/student/graph.ts:2302)

Metrics: start=2026-11-23T14:32:42+05:30 end=2026-11-23T15:19:00+05:30 wall_min=8 agent_min=unavailable blocked_min=39 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=2778 mutants=0 defects_unit=0 defects_6c=0
