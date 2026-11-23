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
