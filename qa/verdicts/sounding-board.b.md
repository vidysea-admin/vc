# Verdict B (second coordinator): sounding-board, cycle 1 (repair re-check)
Date: 2026-11-23. Bound root: D:/vc/.worktrees/sounding-board. Code head 7c8b8f53, manifest commit 16ae8609, repair base 9e86240f, base da97efbb.
Cycle checked: 1
Retry: 1 (of 2; the first cycle-1 attempt was BLOCKED-PROCESS, kept as `qa/verdicts/sounding-board.b.r1-1.md`)
Policy: proportional-verification/2026-11-22.19. Tier L (student-data, `dual-trigger: student-data packages/engine/src/student/graph.ts:2302`).
Evidence folder: `qa/evidence/check-sounding-board-b-20261123/c1/`. Bound-tree blobs at the lock round: graph.ts 591cff76, lang.ts accadd74 (equal to the 7c8b8f53 blobs); old graph.ts 55dc89a1 (9e86240f).

VERDICT: PASS (coordinator B, cycle 1: the failed item is green, the repair is shown behaviour-neutral on real strings, no defect found; the final PASS is the checker's after both coordinators agree)

## Check plan (step 0)
- Tier: L, unchanged (the repair touches only the student-data graph code that carries the dual trigger).
- Failed item to re-run: lang.test.ts "C7 no inline Devanagari language test is left in the student graph or the voice escalation".
- Criteria whose inputs the repair touches (graph.ts, lang.ts): B24.10 as a whole. Affected tests: engine lang, student-graph, crisis-defaults, routing-probe, pathlynks-tools; API anonymous-zero-persistence; widget voice.test.js (reads lang.ts as source); engine typecheck.
- Falsification for the repaired item (.13-10c): C7 red on the 9e86240f tree and green on the bound tree, plus one single-hunk edit in a throwaway copy (F1) that puts the inline range back.
- Outcome proof: differential probe 9e86240f vs 7c8b8f53 through the exported `exploreQuestionReason` and `vetExploreDraft`, with ZWJ, ZWNJ, U+0900, U+097F, U+0980, mixed Latin and Devanagari and the empty string; probe-teeth run on a copy with the class shrunk by one code point (F2).
- No UI surface (engine only): no Mode D. No real model call, no outside service.
- SERIAL: one-slot test lock and memory floors.

## Lock round (single call, slot 0, 15:28:45 to 15:31:37 IST)
Floors read at the start: free RAM 2.05 GB, commit-free 4.12 GB, free C: 6.08 GB (all three met). No environmental error (no ENOSPC, MemoryError, V8 OOM, exit 134/137, EAGAIN, Win32 1455). Log: `lock-out.txt`, `00-start.txt`. Every `*.log` named below is committed as `<name>.log.txt` (the repo ignores `*.log`).

| # | Item | Command / scope | Result | Evidence |
|---|---|---|---|---|
| 1 | Regex source and flags, old vs new | `scripts/srcdiff.mjs` over git blobs (graph.ts 55dc89a1 vs 591cff76, lang.ts accadd74) | steer (flag i), name-verb (iu), joiner (g): identical source and flags after naming the class; `HIDDEN_CHARS_RE` identical; old 5 inline ranges, new 0 (5 class uses); allEqual true | `01-srcdiff.json`, `.log` |
| 2 | Differential outcome probe, old vs new | `scripts/diffprobe.mts`: old = copy `base` at 9e86240f, new = bound tree; 7 sinks (question start, middle, end, question-only, option name, option reason, fact value) through `exploreQuestionReason` and `vetExploreDraft` | corpus 5316 strings, 37212 comparisons, 0 mismatches, exit 0; all 12 hidden-character anchors (ZWJ and ZWNJ between Devanagari letters, at the edges, beside Latin, beside U+0900, U+097F, U+0980, empty) and 12 name and fact anchors identical; the outputs are spread over all result kinds (null, hidden_characters, steers, factual_statement, more_than_one_sentence, option_name, option_reason, ok), so the probe is not comparing one constant | `02-diffprobe-new.json`, `.log` |
| 3 | Probe teeth | same probe with the bound-tree side replaced by F2 (class `[\u0900-\u097E]`, one hunk, in a copy) | exit 3 as expected, 74 mismatches, first at ZWNJ between a Devanagari letter and U+097F (`hidden_characters` vs null): the probe would catch a one-code-point change of the range | `03-diffprobe-F2.json`, `.log` |
| 4 | The failed item, falsification (.13-10c) | `scripts/falsify.mjs` running lang.test.ts C7 only | old state 9e86240f: RED (assertion "graph.ts has no inline Devanagari range", lang.test.ts:406). Copy F1 of the bound tree: GREEN (1/1); one hunk puts the inline range back (the edit matched exactly once): RED (same assertion); restored byte-identical: GREEN again | `falsify-results.json`, `falsify-c7-*.out`, `08-falsify.log` |
| 5 | Engine tests | lang, student-graph, crisis-defaults, routing-probe, pathlynks-tools, bound tree | 327 tests, 327 pass, 0 fail, 0 cancelled, 0 skipped; C7 green | `04-engine.log` |
| 6 | API | anonymous-zero-persistence | 36/36 | `05-api.log` |
| 7 | Widget | voice.test.js (reads lang.ts as source) | 49/49 | `06-widget.log` |
| 8 | Typecheck | engine `pnpm typecheck` (src, evals, scripts) | exit 0 | `07-typecheck.log` |

## Done without the lock (from the first attempt, still valid)
- Repair diff read in full (4c on 9e86240f..7c8b8f53). Outside `qa/` only `packages/engine/src/student/graph.ts` and `lang.ts` changed; both are named in the manifest. `lang.ts` +3: `export const DEVANAGARI_CHAR_CLASS = "[\\u0900-\\u097F]"`. `graph.ts`: the import, the joiner regex and the two explore regexes rebuilt as `new RegExp(String.raw ..., flags)` with the class interpolated, and `hasHiddenChars` using the joiner regex. The 3 deleted lines are the old inline ranges. No test, contract or skill file changed.
- Source-text readers of graph.ts, lang.ts or voice.ts under packages/*/tests, apps/*/tests, mcp/*/tests: only lang.test.ts C7 (graph.ts, voice.ts) and apps/widget/tests/voice.test.js R1 (lang.ts, Hindi helpline fragments). Both ran green above. `voice.ts` itself was not changed by the repair.

## Judgement of the manifest's "Read this first" claims
- The repair claim (move the range into `lang.ts`, same code points and flags, behaviour unchanged) is supported by the source comparison and by 0 mismatches over 37212 comparisons, and the probe is shown able to fail (F2).
- The "does not prove" list (MA1 and MA2 survivors, the name and question limits N1 to N5, R8, the comma deviation, the skill-text mismatch) is honest and unchanged by this repair: the diff touches none of those rules, and the tests that cover them (the 327 engine tests) are green. I did not re-open them; they were judged in cycle 0 and are quoted by the maker as limits for a real-draft run, not as proven. The model-behaviour part of B24.10 stays NOT-YET-MEASURED, as the contract says.
- "Unchanged" claims for the claim guard, score limit, classifier, crisis node and safety screen: the repair range does not touch them (graph.ts hunks are the three regex statements and the import only).

## Findings
FAILURES: none. No PROPOSED-ISSUE lines.
HUMAN_GATE-REQUEST: none.

CAPABILITY-COVERAGE: reproduced and judged with a real exercise of the exported check path, not constructed from source: the repaired failure (C7) was reproduced red on 9e86240f, green on 7c8b8f53, red again after a single-hunk edit in a copy and green after restore (row 4); the outcome of the three rebuilt regexes was exercised on real strings through `exploreQuestionReason` and `vetExploreDraft` (rows 2 and 3).
LIVE-BROWSER: not-applicable (engine package and tests; no UI path changed)
ISSUES-WRITTEN: none (a dual-check coordinator writes no rows)
EXECUTOR: claude-sonnet-subagent
SCOREBOARD: 1/1 criteria evidenced at cycle 1 (B24.10 repair: failed item green, falsified, outcome proved); 0 findings
TIER: L (student-data, packages/engine/src/student/graph.ts:2302)

Metrics: start=2026-11-23T14:32:42+05:30 end=2026-11-23T15:34:14+05:30 wall_min=21 agent_min=unavailable blocked_min=40 suite_runs=1 repeat_runs=0 mutations=2 cycle=1 resumes=1 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=3692 mutants=2 defects_unit=0 defects_6c=0
