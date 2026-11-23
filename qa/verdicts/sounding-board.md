# Verdict - sounding-board (T-070 slice 1, B24.10 clauses 1-7), coordinator A, Mode A
Cycle checked: 1
Retry: 1
Checker: claude-sonnet-subagent (coordinator A, blind to B). Bound root D:/vc/.worktrees/sounding-board. Code head 7c8b8f53, manifest commit 16ae8609, repair base 9e86240f, base da97efbb. Policy proportional-verification/2026-11-22.19.
The verdict that stood at this path before (cycle 0, BLOCKED-PROCESS retry 1) is in git history at bb6ffd4e; it was not a cycle-1 verdict, so no same-cycle rename was needed.

## Check plan (step 0)
1. Floor recompute (tick.mjs --route) and step 4c diff scope on the repair diff 9e86240f..7c8b8f53.
2. Read the repair (lang.ts DEVANAGARI_CHAR_CLASS, graph.ts regex rebuilds) and prove behaviour identity on real strings.
3. Repair-cycle scope: the failed item C7 (lang.test.ts "no inline Devanagari language test is left in the student graph or the voice escalation") plus every criterion whose input graph.ts or lang.ts touches: re-run all nine manifest verify commands and typecheck in one lock round.
4. Falsification: C7 red on the old state and green on the new (.13-10c); mutants M1 to M7b and the two-hunk anonymous mutant, each in its own copy.
5. Optional: anonymous-reachability probe for the survivor (not run, see Limits).

## Results
- Floor and scope: floor L, dual true (student-data rule); Tier L and the dual-trigger agree. The repair diff touches graph.ts and lang.ts only; no function, export, test assertion or config key deleted or weakened.
- Repair reading: `DEVANAGARI_CHAR_CLASS = "[\u0900-\u097F]"` moves into lang.ts; graph.ts rebuilds DEVANAGARI_JOINER_RE, EXPLORE_STEER_RE and EXPLORE_NAME_VERB_RE with `new RegExp(String.raw...)`. Source and flags are identical to 9e86240f after the substitution (srccmp.out).
- Outcome proof, regexes (rx-probe.out): 0 differences on 225,293 inputs per regex and on 41,371 hidden-character strings, covering ZWJ, ZWNJ, U+0900, U+097F, U+0980 beside Devanagari letters, mixed Latin and Devanagari, and the empty string.
- Outcome proof, graph (mock provider, no outside call): 139/139 probe rows pass and are identical between 9e86240f and 7c8b8f53; hostile probe 64/64 on 7c8b8f53.
- Verify round on 7c8b8f53 (exit 0, 0 fail, 0 skip each): student-graph 187/187, student-classify 26/26, crisis-defaults 19/19, capability-manifest 3/3, loader 23/23, pathlynks-tools 60/60, routing-probe 3/3, lang 58/58, providers index 50/50, api anonymous-zero-persistence 36/36, widget voice 49/49, engine typecheck 0. Counts match the manifest.
- C7 falsification (.13-10c): red on the 9e86240f state (exit 1), green on 7c8b8f53 (exit 0); a one-hunk mutant that puts the inline range back turns it red on the intended assertion.
- Mutants: M1, M2, M3, M4, M5, M6a, M6b, M7a, M7b each green before and red after (9 of 9), plus the C7 mutant (red); cap at L is 10.
- Survivor MA2layers (both anonymous layers removed): stays GREEN. Traced reason: "T-070 U2 anonymous" uses only first-person texts, which `classifyQuestion` stops earlier with sign_in_required. This is the manifest's declared UNVERIFIED debt (MA1, MA2), now measured as a two-hunk survivor. The shipped code is correct on reading: the anonymous route branch returns search_kb or sign_in_required and never calls classifyIntent, and explore() also refuses non-authenticated mode.
- Student-data: explore() sends no KB evidence, calls no store or memory dependency; every failure path returns answerFromKb. No real student data and no real model call were used.

## Limits (not hidden)
- The anonymous-reachability probe (22 generic, explore-shaped anonymous texts through the shipped copy and the MA2layers copy) was NOT RUN. Floors stayed unmet after the one allowed 5-minute wait: RAM 1.06 GB (17:21:34), 0.51 to 0.74 GB through 17:27:54, commit-free 2.2 to 2.8 GB, C: 34 GB. No floor was lowered. The probe could only show whether the two layers are reachable defence-in-depth; it cannot make the shipped behaviour wrong, so it is recorded as debt (P2), not a blocker. If the coordinator rules it mandatory, treat this as BLOCKED-PROCESS on that one item.
- Manifest-declared limits (Hindi and Hinglish lines not vetted by a human, N5 steering-word safe-fail, R8 premise limit, load-sensitive timing tests) are unchanged and were not re-judged.

## Findings
PROPOSED-ISSUE: {"id":"P1","sev":"low","type":"test-gap","criterion":"B24.10 anonymous never reaches explore","summary":"Test 'T-070 U2 anonymous' (student-graph.test.ts 2161) cannot detect loss of the anonymous rule: a two-hunk mutant removing both layers (graph.ts route layer and explore() guard) stays green, because all 5 texts are first-person and classifyQuestion stops them earlier.","evidence":"qa/evidence/check-sounding-board-a-20261123/cycle1/logs/m-MA2layers-green.log and m-MA2layers-red.log (both exit 0)","fix":"add at least one generic, explore-shaped anonymous text that classifyQuestion rates generic, and assert zero explore calls; re-run MA2layers red","status":"declared-debt-in-manifest"}
PROPOSED-ISSUE: {"id":"P2","sev":"low","type":"unmeasured","criterion":"B24.10 anonymous never reaches explore","summary":"Whether any anonymous text is both classifyQuestion-generic and explore-shaped (reachability of the two layers) is unmeasured; probe chk-c1-anon.test.ts is prepared but was blocked by resource floors in this check.","evidence":"qa/evidence/check-sounding-board-a-20261123/cycle1/floors.log, chk-c1-anon.test.ts.txt","fix":"run the probe once when RAM is at least 1.5 GB free and commit-free at least 4 GB, or fold it into the P1 test","status":"open"}

## Verdict
VERDICT: PASS
SCOREBOARD: 7/7 criteria met (clauses 1-7, C7 repair included), invariants hold; anonymous-rule isolation is declared UNVERIFIED debt (P1, P2)
TIER: L (student-data dual trigger, graph.ts model call at 2302)
FAILURES: none (P1 low and P2 low are debt, no defect in shipped code)
CAPABILITY-COVERAGE: MA1/MA2 row UNVERIFIED-by-checker (1), every other row reproduced
LIVE-BROWSER: not-applicable (no UI file changed in 9e86240f..7c8b8f53; the product diff is graph.ts and lang.ts)
ISSUES-WRITTEN: none
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
EXPLANATION: The repair moves the Devanagari range into lang.ts and rebuilds three regexes; they behave identically on 225,293 inputs per regex and on the 139-row graph probe, the C7 test is red on the old state and green on the new, and all nine verify commands and typecheck are green on 7c8b8f53. Nine of ten mutants went red; the anonymous-rule survivor is the manifest's declared debt, filed as P1 and P2.
Metrics: start=2026-11-23T16:57:00+05:30 end=2026-11-23T17:34:00+05:30 wall_min=37 agent_min=unavailable blocked_min=10 suite_runs=1 repeat_runs=0 mutations=12 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=2220 mutants=10 defects_unit=0 defects_6c=0
Evidence: qa/evidence/check-sounding-board-a-20261123/cycle1/ (logs/, rx-probe.out, srccmp.out, floors.log, spec-c1.json, probe sources).
