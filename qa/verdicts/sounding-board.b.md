# Verdict: sounding-board (T-070 slice 1, B24.10 clauses 1 to 7), coordinator B, blind dual check

Cycle checked: 0
Bound root: D:/vc/.worktrees/sounding-board. Code head 9e86240f (product files unchanged since). Base da97efbb. Tier L. Policy proportional-verification/2026-11-22.19.
Evidence: qa/evidence/check-sounding-board-b-20261123/ (scripts in its scripts/ folder). Checkpoint: qa/checkpoints/sounding-board.b.md.

## Check plan (step 0)
1. 4c diff-scope read of `git diff da97efbb`: 12 product and test files, all named in the manifest.
2. Re-run the manifest Tests line myself (engine, providers, API): round 1.
3. Falsification floor, one single-hunk mutant per clause, each in its own throwaway copy under the scratch dir, named test green before, red after, assertion read: M1..M6a, M7a (plus M7b, MA1, MA2, MA3 beyond the floor).
4. Hostile probe, mock provider only: 89 cases (English, Devanagari, Roman Hindi; hidden characters, look-alike letters, other-script question marks, 0/2/6/padded option lists, steering and premise questions, injected student facts, just-tell-me forms, crisis, anonymous, provider junk, throw, timeout).
5. Reference-hit candidates (.13-8) that the manifest's Tests line does not name, run in the bound tree, one worker.
6. Student-data read of graph.ts:2302. No UI surface (manifest: Persona walk skip), so no Mode D. No full suite.

## Result by clause (falsification: green before, red after, the named assertion fired)
- (1) one question: M1 red on "T-070 U2 check 1 (reply-wide count)", assertion "a second question in the question text". Probe: Armenian, Ethiopic, full-width and inverted marks, a mark in a name or reason, all fall back.
- (2) reason asked: M2 red on "check 2", "move widen with no known reason is rejected". Probe: reason known in the turn or a fact key lets it through.
- (3) 3 to 5 options, nothing as answer or fact: M3 red (6 tests) "0 options". Probe: 0, 2, 6 and padded duplicate lists fall back; 5 passes. Limit below (P3).
- (4) never ask a known fact: M4 red on "check 4", "the same key". Probe: key and text forms fall back.
- (5) just tell me: M5 red in two files (graph "bas batao, kaunsa course lena chahiye?", classify 6 tests). Probe: English, Devanagari and Roman Hindi variants go to search_kb with 0 explore calls. Limits below (P4).
- (6) failure falls back: M6a red (28 tests, "check 6" among them). Probe: junk schema, "conclude", a bare string, a throw and a 400 ms timeout all give search_kb; a crisis turn gives the fixed message with no explore call.
- (7) names: M7a red on "an option name carries no descriptor" (Physiotherapy (ranked 3rd in India)); M7b red on the unsourced-reason test, re-run clean as M7b2 (1/1 green before, 0/1 after). Probe: pays/free/best/rank/figure/descriptor names and "you should" fall back.
- Anonymous never reaches explore: probe 4 of 4 anonymous turns made 0 explore calls. Mutants: MA1 and MA2 survive alone (as the manifest says), and MA3 (both layers removed, two hunks, my own extra) ALSO survives: "T-070 U2 anonymous" stays 1/1 green. Row stays UNVERIFIED debt (P2).
- Student data at graph.ts:2302: the one `deps.provider.generate` call sends the memory data, the student's question, priorFlag, replyLang, the quest and the explore control block to the "answer" role; no KB evidence, no write call. Unchanged-symbol diff empty.
- Timing tests: passed in rounds 1 and 3; no timeout failure, so no repeat.

## Reference-hit candidates (.13-8)
Round 3 ran claims-guard, coach-first, crisis-escalation, index, lang, lk5, navigate, rank, source-kind, student-fact-extractor (engine) and chat, chat-privacy, chat-profile, chat-rank, chat-pathlynks, voice-crisis-lang, voice-crisis-turn (API). API 233/233. Engine 292 of 293: `tests/lang.test.ts:402` "C7 no inline Devanagari language test is left in the student graph or the voice escalation" FAILS at line 406, "graph.ts has no inline Devanagari range". Base graph.ts has no such range (read directly on da97efbb, 0 hits); the head has it on `graph.ts` 1094, 1098 and 1106, all added by this diff. The builder did not select lang.test.ts. Existing red test caused by the change = regression (P1).

## Judgments asked by the manifest
- Plain-words premise in a question (known limit b): "What draws you to Canada where tuition is free?", "Why Canada, where visas are easy?", "What draws you to Germany and its free universities?", "Why Germany, the land of engineers?" all pass the code check and are shown. As written, clause (3) says no factual statement about an option; so the shipped check does not meet it in general, only for the listed forms. The limit is disclosed and a code check cannot close it; recorded as P3, not a FAIL.
- "which" question names no option: allows 0 to 5, 6 rejected; routing "which course should I take" goes to explore, "which documents do I need for a visa" stays with the KB. Correct.

full-suite trigger: student-data path (graph.ts:2302) and the clause (6) safe-fallback line; plus an existing test outside the manifest's Tests line is red (P1), so the pre-push full suite must run after the repair.

FAILURES (dual coordinator: P-index):
- [B24.10 proof: existing tests stay green] sev: medium · `tests/lang.test.ts` C7 is red on 9e86240f because graph.ts 1094, 1098, 1106 now carry inline Devanagari ranges the repo forbids; green on base · move the ranges into `lang.ts` (a shared helper) or use a Unicode-script escape, add `lang.test.ts` to the manifest Tests line, re-run · issue: P1

PROPOSED-ISSUE: {"id":"P1","sev":"medium","criterion":"B24.10 proof (existing tests green)","title":"lang.test.ts C7 fails: inline Devanagari range added to graph.ts","evidence":"round 3, r3-engine.log: lang.test.ts:402 fails at 406; da97efbb graph.ts has 0 range hits, 9e86240f has them at 1094, 1098, 1106","fix":"remove inline Devanagari ranges from graph.ts (shared helper in lang.ts) and add lang.test.ts to Tests[B24.10]"}
PROPOSED-ISSUE: {"id":"P2","sev":"low","criterion":"anonymous never reaches explore","title":"test 'T-070 U2 anonymous' cannot go red even with both layers removed (MA3 survives)","evidence":"mutants-summary-r4.json MA1, MA2, MA3 all 1/1 green after; all five test texts are probably stopped earlier by the sign-in classifier; whether a generic-class explore-shaped anonymous text exists was not measured (round 5 blocked by the C: floor)","fix":"add a test with an anonymous text that classifyQuestion calls generic and exploreRule matches, or test the two layers by direct call"}
PROPOSED-ISSUE: {"id":"P3","sev":"medium","criterion":"B24.10 (3)","title":"plain-words factual premise about the student's own choice passes the question check and is shown","evidence":"probe-out.json qt-plain-1, -2, -4, -5: 'where tuition is free', 'where visas are easy', 'its free universities', 'the land of engineers' reach the student","fix":"measure the rate on real drafts (g-real), or narrow the question to a fixed shape (reason, or a fact key); the contract's NOT-YET-MEASURED line already covers model behaviour"}
PROPOSED-ISSUE: {"id":"P4","sev":"low","criterion":"B24.10 (5) and routing","title":"just-tell-me and stated-choice rules are brittle on realistic typing","evidence":"probe-out.json: a zero-width space inside 'just tell me' explores (jt-zw, jt-zw2); 'bas batado' explores; 'Please don't just tell me' is treated as just-tell-me (search_kb); a curly apostrophe ('I’m going with nursing', how a phone types it), 'im going' and 'I wanna do MBA' do not route to explore. All fail soft to today's answer","fix":"normalise hidden characters and apostrophes before the rules, handle a negated 'just tell me', widen the fixed list"}

CAPABILITY-COVERAGE: 9 of about 27 table rows reproduced by me (one single-hunk mutant per clause: rows (1), (2), (3), (4), (5), (6) rejected draft, (7) name, (7) reason, plus the anonymous row, which survives and stays UNVERIFIED debt); the other rows (3 question text, 6 error/timeout, 7 figure reason, crisis, R1 to R8, which-better) are builder-reported and were not re-run by me: UNVERIFIED-by-checker (about 18); the per-clause floor is met
LIVE-BROWSER: not-applicable (no UI file changed; manifest Persona walk skip)
ISSUES-WRITTEN: none
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
VERDICT: FAIL
SCOREBOARD: 7/8 criteria met (clauses 1 to 7 evidenced; the proof requirement of existing tests green is not met), 0/1 invariants hold (existing tests that read the changed files stay green)
TIER: L (student-data path, graph.ts:2302, dual trigger in the manifest)
EXPLANATION: Every clause (1) to (7) is covered by a test that goes red under a single-hunk mutant, and 89 hostile probes (hidden characters, injected facts, junk, throw, timeout, crisis, anonymous) never put an unchecked draft in front of the student. The unit fails on one regression: an existing test outside the builder's selection, `lang.test.ts` C7, is red because the diff put Devanagari ranges into graph.ts. Two questions remain for the maker: the anonymous test has no teeth even for both layers removed (P2), and plain-words premises still reach the student (P3, a disclosed limit).
Metrics: start=2026-11-23T12:13:23+05:30 end=2026-11-23T12:57:47+05:30 wall_min=22 agent_min=unavailable blocked_min=22 suite_runs=0 repeat_runs=0 mutations=11 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=1320 mutants=4 defects_unit=1 defects_6c=0
