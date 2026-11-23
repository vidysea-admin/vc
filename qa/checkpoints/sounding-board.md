# Checkpoint - sounding-board, coordinator A (cycle 0)
Written: 2026-11-23T12:26:28+05:30. Fresh checkpoint (no earlier A checkpoint existed at this path).
Bound root: D:/vc/.worktrees/sounding-board. Policy pin: proportional-verification/2026-11-22.19.

## Evidence identity (applies to every line below)
- Base: da97efbb512085de1a25f969b4715a10787b1afc (equals git merge-base HEAD integrate/vc-22nov, verified).
- Code head: 9e86240fc702c898d39bc64c970d1feb7dec8fb0; HEAD 67bcaed7; `git diff 9e86240f HEAD -- . ':!qa'` is empty (checked), so HEAD code = 9e86240f code.
- Environment: Windows 11, node 24.13.1, pnpm; free RAM 0.75 to 2.05 GB (6 readings), free C: 7.0 to 7.4 GB.
- Attribution: coordinator A (this checker) and one read-only Sonnet sub-checker (diff-scope and student-data read).

## Completed checks (reusable on resume only while the identity above is unchanged)
1. Floor recompute: tick.mjs --route da97efbb..HEAD -> floor L, dual true (student-data rule fires on packages/engine/src/student/{graph,classify,lang}.ts). Manifest Tier L and Dual check required with dual-trigger student-data graph.ts:2302 agree; no waiver cited. Gap: none.
2. Step 4c diff scope (sub-checker read of git diff da97efbb..9e86240f, product files, skill files and 7 test files): no function, class, export, route or config key deleted. Removed lines are import widenings, the TOOL_MESSAGES Exclude type, CONFUSABLES/CONFUSABLE_RE/deobfuscate in-place edits, the STUDENT_NODES entry, the route conditional edge (old branches retained), providers ROLE_SKILLS.answer (+"student-explore"). No file outside the manifest "What changed" list. No test assertion deleted or weakened (student-classify.test.ts import widened; student-fixtures.ts adds an optional "explore" response; every other test change is additive).
3. "Unchanged" claim (ask 4): claims.ts (guardClaims), packages/engine/src/cards/, src/guards/: diff empty. classifyQuestion (classify.ts 60-96): no hunk inside. Score limit (graph.ts 835-842 and the filter at 2158): no hunk. Crisis node, gate node, finish node, route node body: no hunk (only the route conditional edge and the new explore node/edge). The one crisis-related added line is explore() reusing violatesCrisisRules.
4. Student-data read (ask 7, graph.ts 2281-2339; I read 2275-2344 myself): the call at graph.ts:2302 sends skillName student-explore, skillPrompt, input {memory (messages and facts) when authenticated, question: input.text, priorFlag, replyLang, quest?, explore:{reasonKnown,namesOption}}, no KB evidence; provider role = ROLE_SKILLS.answer (providers/src/index.ts). explore() and its helpers call no store, memory, record or count dependency; every failure path returns the existing answerFromKb. Anonymous input is refused twice (route node returns search_kb before classifyIntent; explore() returns fallback when mode is not authenticated). No live model call, no real student data used.
5. Routing order (ask 5/6 static part): START -> gate -> crisis -> (result ? finish : route); explore rules are the LAST two INTENT_RULES; JUST_TELL_ME_RULES skip them. Not yet proved by execution (see remaining).
6. Capability-coverage table admissibility (static): every Falsifying-edit cell is one hunk in graph.ts or classify.ts, both listed in "What changed"; no shell command or fixture edit; the MA1/MA2 row is marked UNVERIFIED (debt, no issue id yet). Nothing executed yet.

## NOT completed (blocked at the resource floor before any test ran)
Round 1 (re-run the 9 manifest verify commands), Round 2 (hostile probe), Round 3 (falsification copies). Prepared and ready in D:/_chk_sounding_board_a/: base copy verified byte-identical to the bound src and tests (diff -rq empty), junction to the bound node_modules, run-all.sh, spec.json (14 single-hunk mutants incl. a two-hunk anonymous mutant), mut.mjs, tests/chk-a-probe.test.ts (about 55 must-reject hostile rows, limit probes, routing table, crisis, anonymous, fallback). Copies also under qa/evidence/check-sounding-board-a-20261123/.

## Remaining list for the retry
1. One lock call: bound-tree Pre-check commands (student-graph, student-classify, crisis-defaults, capability-manifest, loader, pathlynks-tools, routing-probe, providers index, api anonymous-zero-persistence); the probe; the mutant rows M1, M1b, M2, M3, M3q, M4, M5, M5g, M6a, M6b, M7a, M7b, M7c, MA2layers (green-before, red-after, each in its own copy).
2. Judge from the probe: routing table (English, Devanagari, Roman Hindi, just-tell-me variants), crisis byte-identical, anonymous no explore call, clause-4 known-fact gaps for topics outside country/budget/intake/level, plain-words steering ("a great choice") in the question, timing tests.
Estimate: 20 to 25 min wall once RAM is at least 3 GB free.

## Retry 1 update (2026-11-23 13:01 IST)
Done: 9 verify commands green; hostile probe 63 of 64 (the one failure is the checker's own anonymous input bug, fixed); 9 of 10 mutants red-after-green on the named test; verdict written (qa/verdicts/sounding-board.md; the first dispatch is qa/verdicts/sounding-board.r0-1.md).
Remaining (resource floors blocked, last read RAM 0.83 GB, commit-free 1.87 GB, C: 5.29 GB): D:/_chk_sounding_board_a/run-r1b.sh = probe re-run with the fixed anonymous input and the MA2layers both-layers copy (hunk 2 now a single-line match). Evidence: qa/evidence/check-sounding-board-a-20261123/retry1/.
