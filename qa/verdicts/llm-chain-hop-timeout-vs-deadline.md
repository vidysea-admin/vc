# Verdict - llm-chain-hop-timeout-vs-deadline
Date: 2026-11-25. Bound to D:/vc/.worktrees/llm-followups (branch wave/llm-followups). Cycle checked: 0. Dual check: no (single coordinator).
Base f8342c5e (merge-base with wave/vidysea-main-merge); code head 2d5f4ff5; manifest commit 790d0f98 (manifest only).

## Check plan (step 0)
Logic changed (one default constant) and a settings comment: affected tests, the falsification floor (4b), my own probe of the outcome, the diff-scope read (4c). No UI, no data artifact, no prompt change, no security path. Floor recompute: `tick.mjs --route f8342c5e..2d5f4ff5` gives floor null, dual false; tier S stands. Criteria C1-C3 compared with the readiness plan lines 15-20: verbatim match.

## Evidence (all in qa/evidence/llm-chain-hop-timeout-vs-deadline-check/)
- Reuse: four Pre-check lines at 2d5f4ff5, test blob 4458225 (I hashed the archive copy: 4458225), commands equal the How-to-verify commands. Identity valid, reused.
- Whole file in a copy, no edit: 65 pass, 0 fail (base-result.txt).
- My probe (probe-output.txt): chain built by loadTextChainConfig with no timing settings (hop 6000, deadline 12000), fake fetch, mock timers, 1 ms steps. Model 1 never answers and is cut at 6000; model 2 starts at 6001.
  - Model 2 answers 5900 ms after its start: answer returned, call ends at 11901. At 5998 ms: answer returned, ends at 11999.
  - Model 2 answers 5999 ms and 6000 ms after its start: cut, AiUnavailableError at 12000, one alert (a tie at 12000 goes to the deadline).
  - Model 2 never answers: AiUnavailableError at 12000, one alert, model 2 aborted at 12000.
- Explicit settings win: 5000/120 loads as written and the call ends at 120; 9000/12000 ends at 12000; 5000/20000 ends at 10001 (the set pair is honoured). One alert each.
- No other default: only loadTextChainConfig (src/index.ts:429-430) and createProvider (:2208, :2225) read the setting or the constants. No source file sets a chain hop limit of 8000 (the other 8000 hits are the litellm attempt limit :786, the safety screen limit, the explore call limit, and string-length caps). The API builds the chain at apps/api/src/index.ts:678 with loadTextChainConfig(env); .env.example and deploy/cloudrun.env.template hold the setting names with no value, so the new default reaches the app when the setting is absent.
- Diff scope (C3): the test file diff has exactly 1 removed line (the 8_000 literal of "p1-lk1 C4b") and 128 added; the src diff is the constant and its comment (2 lines); .env.example holds names and comments only. The bound tree was clean when I started.
- Falsification (floor, in copies): mutant 1 (constant back to 8_000): 4 red = p1-lk1 C4b, first C13 test, C13 invariant, C13 exact (61 pass). That one run covers C1, C2 and C3. Mutant 2 (deadline 16_000): 3 red = p1-lk1 C4b, C13 invariant, C13 exact (62 pass). Copies only; the bound tree was not touched.

## Rulings
- C1 wording: MET. The criterion's own test (answer 5900 ms after model 2 starts) passes, and my probe returns answers up to 5998 ms. Model 2 has 5999 ms (6001 to 12000), and an answer at exactly 5999 loses the tie. "At least 6000 ms" is 1 to 2 ms generous, below the timer jitter of a real call. This is a wording finding (low), not a false claim about product behaviour: the second model gets about 6 s as stated, and the manifest discloses the gap itself. Not a FAIL.
- Deviation (a), builder broke the copy rule: process finding (low). The tree is clean at 2d5f4ff5, the blob equals 4458225, and I showed the exact test red in a copy (mutant 1). Not a blocker.
- Deviation (b), stale title "p1-lk1 C4b ... 8000 ms": wording (low). C3 allows exactly one edited line and the assertion is that line. Not a blocker.
- Deviation (c), 6000 is the maker's value: not a blocker. C1 and C2 fix the bound (second model at least 6000 of 12000 means a hop limit of at most 6000), so 6000 is the largest value the criteria allow; the owner approved the row (D-156 item 6). Listed as a question for the owner.
- Limits section: checked against code, none false. GLM first at index.ts:377; a one-model chain makes one attempt cut at the hop limit (index.ts:1559, :2224); explore limit 8 s (graph.ts:1068); safety screen 8 s (concern-classifier.ts:51) on the base provider (api index.ts:670); language 1500, rewrite 2000, guidance 20000 (lang.ts:434, 516, 561); turn 25000 (chat.ts:155). D-158 item 5 is on wave/vidysea-main-merge, not in this worktree's docs.

## Findings (none blocks)
PROPOSED-ISSUE: {"sev":"low","type":"wording","text":"C1 text, two test names and the source comment say 'at least 6000 ms' for model 2; the true window is 5999 ms and an answer at exactly 5999 ms loses to the deadline. Reword to 'about 6000 ms' at the next edit of those lines."}
PROPOSED-ISSUE: {"sev":"low","type":"process","text":"The exact test was shown red by an edit in the bound tree, not in a copy (manifest note). No product effect; tree clean."}
PROPOSED-ISSUE: {"sev":"low","type":"wording","text":"Test title 'p1-lk1 C4b' still says 8000 ms while the assertion expects 6000; fix at a later wording change."}
PROPOSED-ISSUE: {"sev":"low","type":"owner-question","text":"The 6 s default is the maker's choice (D-158 item 5). Ask the owner once whether he accepts 6 s. A GLM-first chain is cut more often than before; the deploy order should put DeepSeek first (D-108)."}
PROPOSED-ISSUE: {"sev":"low","type":"test-gap","text":"'C13 hop budget: both models hung ... within 12 s' compares with the exported deadline constant, so it stays green with the deadline raised to 16000 (mutant 2; the call still ended at about 12001 ms through the hop limits). Only the invariant test pins the 12000 bound. The manifest's hostile-variant note predicted this test would go red; it does not."}
PROPOSED-ISSUE: {"sev":"low","type":"process","text":"The manifest quotes GLM max 9715 ms and DeepSeek max 2779 ms. D-108 gives p50 and p95 but I found no source for the two maxima in the repo (.15-3: cite the source)."}
Note for the maker: qa/QUEUE.md row llm-base-provider-spend-uncapped edits the same file (packages/providers/src/index.ts); merge order matters (D-158 SERIAL line).

VERDICT: PASS
SCOREBOARD: 3/3 criteria met, 0/0 invariants hold
TIER: S (one default constant and its comment in one module, tests, a settings comment; route floor null)
FAILURES: none
CAPABILITY-COVERAGE: not-applicable (no browser or live service; fake fetch and mock timers)
LIVE-BROWSER: not-applicable (changed paths: packages/providers/src/index.ts, .env.example, a test file)
ISSUES-WRITTEN: none (six PROPOSED-ISSUE lines above; the maker writes the rows)
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
EXPLANATION: With no timing settings the chain gives model 2 about 6 s of the 12 s bound (answers up to 5998 ms after its start are returned), a set pair still wins, and both models hung ends at 12000 ms with one alert. Putting the constant back to 8000 turns four tests red, so the tests do pin the change. The only gap is the 1 ms wording in C1.
slow: protocol read (70 KB policy) and probe build, about 4 min; wall passed the 5 min target but not the 10 min hard checkpoint
Metrics: start=2026-11-25T17:45:59+05:30 end=2026-11-25T17:55:37+05:30 wall_min=10 agent_min=10 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=2 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=578 mutants=2 defects_unit=0 defects_6c=0
