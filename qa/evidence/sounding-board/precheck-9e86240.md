# Pre-check on code head 9e86240f (T-070 sounding-board slice 1, re-review repair N1 to N4 and the R8 row)

Run by the builder under `D:/vc/scripts/vc-testlock.sh` (`VC_TESTLOCK_SLOTS=1`, one round per lock hold). Scratch on D: only: `D:/vc_tmp/sounding-board/`.

## Red round A: the new tests on the UNCHANGED code (14bd77d2 source, tests added)
Free C: 11 GB, free RAM 3.72 GB; src diff against 14bd77d2: 0 changed src files. Log files `D:/vc_tmp/sounding-board/rA_graph.log`, `rA_classify.log`, `rA_probe.log`.
- `tests/student-graph.test.ts` (filtered to the four new tests): 4 tests, pass 1, fail 3. Red: "T-070 N1" (36 rows: 12 names times 3 sentences; B.Tech, M.Tech, B.Sc, M.Sc, B.Com, M.Com, B.Ed, B.Arch, M.Phil, Dr.Sharma -> `link`; B.A. and M.A. -> `more_than_one_sentence`), "T-070 N2", "T-070 N3". Green by design: "T-070 R8 (second-comma row)" (the branch exists; it is shown red by the R8s mutant, see `falsify-9e86240.md`).
- `tests/student-classify.test.ts` (filtered to "T-070 N4"): 1 test, pass 0, fail 1 (all 14 direct rows went to `explore`).
- Probe on 14bd77d2 of the plain fact asks that must keep their route: "fees bata do", "deadline bata do", "bata do", "फीस बता दो" all `search_kb`.

## Round B run 1: ac96aee8 + fix (before the danda repair)
Start 2026-11-23T11:21:47+05:30, free C: 11 GB, free RAM 3.94 GB. `student-classify.test.ts` 25 of 26 (the N4 Devanagari row "प्लीज़ बता दो।" red: the "not followed by a letter" check used the whole Devanagari block and the danda U+0964 is in it). Every other file green. Fixed in 9e86240f (lookahead now U+0900 to U+0963); the whole round was rerun.

## Round B run 2: 9e86240f (final)
Start 2026-11-23T11:24:41+05:30, free C: 11 GB, free RAM 4.12 GB.

| Test file | blob | exit | tests / pass / fail / skipped |
|---|---|---|---|
| packages/engine/tests/student-classify.test.ts | 3fa589f | 0 | 26 / 26 / 0 / 0 |
| packages/engine/tests/student-graph.test.ts | 5b6f451 | 0 | 187 / 187 / 0 / 0 |
| packages/engine/tests/crisis-defaults.test.ts | 56b765e | 0 | 19 / 19 / 0 / 0 |
| packages/engine/tests/capability-manifest.test.ts | 103d430 | 0 | 3 / 3 / 0 / 0 |
| packages/engine/tests/loader.test.ts | 1c8a5c0 | 0 | 23 / 23 / 0 / 0 |
| packages/engine/tests/pathlynks-tools.test.ts | 4f18378 | 0 | 60 / 60 / 0 / 0 |
| packages/engine/tests/routing-probe.test.ts | 8051317 | 0 | 3 / 3 / 0 / 0 |
| apps/api/tests/anonymous-zero-persistence.test.ts | 7bed020 | 0 | 36 / 36 / 0 / 0 |

- Typecheck packages/engine: exit 0, 0 TS errors. Typecheck packages/providers: exit 0, 0 TS errors.
- No timing test failed in either run.
- Providers tests: not rerun; `git diff 14bd77d2..9e86240f -- packages/providers` is empty, so the 14bd77d2 result carries (see `precheck-14bd77d.md`).
- Files whose input changed on this sha: `packages/engine/src/student/graph.ts`, `packages/engine/src/student/classify.ts` and the two test files above; the Pre-check lines of every criterion that runs those inputs were refreshed on 9e86240f.
- Environmental events: none in these rounds (no ENOSPC, memory error, exit 134/137).
