# Checkpoint: sounding-board, coordinator B, cycle 0 (fresh; nothing reused from any older head)

Bound root: D:/vc/.worktrees/sounding-board. Code head checked: 9e86240f (the product files are unchanged since; later commits touch qa only).
Base: da97efbb. Tier L. Policy proportional-verification/2026-11-22.19.

## Done
- Plan written (see the verdict). 4c diff-scope read: 12 product and test files, +1347/-19, all named in the manifest; no stray file.
- Round 1 (manifest Tests line, exit 0): engine 321/321, providers 50/50, API 36/36. Logs r1-*.log.
- Round 2: hostile probe (89 cases, probe-out.json, 0 expectation failures) and 8 falsification mutants M1..M7b (mut-*.log, mutants-summary-r2.json).
- Round 3 (reference-hit candidates, one worker): engine 293 tests, 292 pass, 1 FAIL (lang.test.ts C7); API 233/233.
- Round 4: M7b2 (clean re-run of the clause 7 reason mutant) and MA1, MA2, MA3 (anonymous layers). mutants-summary-r4.json.

## Not done
- Round 5 (anonymous probe through the sign-in classifier, intact copy vs both-layers-removed copy) was BLOCKED-PROCESS: free C: was 5.42 GB at the 6th read (floor 6 GB), RAM and commit were above their floors. Nothing ran.

## Waits
- Lock waits and floor waits are blocked_min (see the verdict Metrics line).
- Round 2 acquired the lock with free RAM 1.15 GB, under the then 3 GB floor, because my script did not enforce it; the floors were lowered at about 12:32 by the owner. The probe and mutants are small and every result is a clean pass/fail on a named assertion, so no result looks environmental; I did not re-run it.

## Leftovers
- Scratch only under D:/_chk_sounding_board_b/ (copies base, probecopy, M1..M7b, M7b2, MA, MA1..MA3). No process of mine is left running.

# Cycle 1 (repair re-check), coordinator B
Dispatched 2026-11-23T14:32:42+05:30. Code head 7c8b8f53, manifest commit 16ae8609, repair base 9e86240f (ancestor of HEAD, verified), base da97efbb (equals merge-base with integrate/vc-22nov, verified). Policy proportional-verification/2026-11-22.19. Tier L.

## Done (evidence identity: command, scope, code hashes, result, attribution = this coordinator; files under qa/evidence/check-sounding-board-b-20261123/c1/)
- Repair diff read in full: git diff 9e86240f..7c8b8f53 outside qa touches only packages/engine/src/student/graph.ts (blob 591cff76) and lang.ts (blob accadd74); both are named in the manifest; 3 lines deleted, all three are the old inline Devanagari ranges; no test, contract, skill or other product file changed. Bound-tree blobs equal the 7c8b8f53 blobs (git hash-object).
- Source-text readers of graph.ts, lang.ts or voice.ts under packages/*/tests, apps/*/tests, mcp/*/tests: only packages/engine/tests/lang.test.ts C7 (reads graph.ts and voice.ts) and apps/widget/tests/voice.test.js R1 (reads lang.ts for the Hindi helpline fragments). No other.
- Regex source and flag comparison (node script scripts/srcdiff.mjs, reads git blobs only, run outside the lock; result 01-srcdiff-outside-lock.json; inputs graph.ts blobs 55dc89a1 and 591cff76, lang.ts blob accadd74): EXPLORE_STEER_RE, EXPLORE_NAME_VERB_RE and the joiner regex are identical in source after naming the class (old inline range U+0900 to U+097F vs the class), identical flags (i, iu, g); HIDDEN_CHARS_RE identical; the class is 15 characters. Old had 5 inline ranges (1 + 2 + 2), new has 0 inline and 5 class uses.

## Not done (all need the test lock; the floors never held)
- Round 1, one lock call, script scripts/run-all.sh, copies F1 and F2 made at 7c8b8f53 under D:/_chk_sounding_board_b: srcdiff in the lock; differential probe old (base copy at 9e86240f) vs new on exploreQuestionReason and vetExploreDraft over a corpus with ZWJ, ZWNJ, U+0900, U+097F, U+0980, mixed Latin and Devanagari, empty; probe-teeth run on F2; engine lang, student-graph, crisis-defaults, routing-probe, pathlynks-tools; API anonymous-zero-persistence; widget voice.test.js; engine typecheck; C7 falsification (old state red, copy F1 green then red after one hunk).
- No result exists for any of them.

## Waits (blocked_min about 39)
- Four bounded waits, 14:37:50 to 15:16:18, 75 readings every 30 s. Zero readings met all three floors. Best commit-free 3.92 GB (floor 4); free C: 5.80 to 10.09 GB (floor 6, met from 14:40); free RAM 0.47 to 3.13 GB (floor 1.5). Log: 00-floor-waits.txt.

## Leftovers
- Scratch only under D:/_chk_sounding_board_b/ (cycle1/, F1, F2, base, probecopy, older copies). No process of mine is running.

## Cycle 1, retry 1 (lock round done, 2026-11-23T15:28:45 to 15:31:37 IST; supersedes the "Not done" and "Waits" blocks above)
Floors at the lock start: free RAM 2.05 GB, commit-free 4.12 GB, free C: 6.08 GB. Slot 0, one lock call. Environment fingerprint: Windows 11, node via pnpm exec tsx --test, bound tree D:/vc/.worktrees/sounding-board, code blobs graph.ts 591cff76, lang.ts accadd74 (old graph.ts 55dc89a1). Attribution: this coordinator. Files under qa/evidence/check-sounding-board-b-20261123/c1/.
- srcdiff in the lock: identical regex source and flags after naming the class (01-srcdiff.json). allEqual true.
- Differential probe old (base copy, 9e86240f) vs new, exploreQuestionReason and vetExploreDraft, 7 sinks: 5316 strings, 37212 comparisons, 0 mismatches, 24 anchors identical (02-diffprobe-new.json).
- Probe teeth on F2 (class shrunk by one code point, in a copy): exit 3, 74 mismatches (03-diffprobe-F2.json).
- C7 falsification: old state RED, copy F1 GREEN, one hunk RED, restored identical, GREEN (falsify-results.json, falsify-c7-*.out).
- Engine lang, student-graph, crisis-defaults, routing-probe, pathlynks-tools: 327/327 (04-engine.log). API anonymous-zero-persistence 36/36 (05-api.log). Widget voice.test.js 49/49 (06-widget.log). Engine typecheck exit 0 (07-typecheck.log).
- No environmental error. Result: PASS for coordinator B at cycle 1, no PROPOSED-ISSUE.
- Earlier verdict for the blocked first attempt kept as qa/verdicts/sounding-board.b.r1-1.md.

## Leftovers (retry 1)
- Scratch only under D:/_chk_sounding_board_b/ (cycle1/, F1, F2, base, probecopy, older copies). No process of mine is running. Nothing deleted.
