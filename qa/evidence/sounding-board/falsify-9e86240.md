# Falsification run on code head 9e86240f (R8s only; no other mutant was run in this repair)

Script `D:/vc_tmp/sounding-board/falsify_sb.cjs`, result `D:/vc_tmp/sounding-board/falsify-r8s/result.json`. One copy of the tree at `D:/vc/.worktrees/sb-mut/R8s` (junctions to the bound tree; the single edit asserted to occur once; the copy is restored and compared to the bound file).

| Mutant | Rule | File | Edit | Occurrences | Control (unmutated copy) | Mutant | Restored identical |
|---|---|---|---|---|---|---|---|
| R8s | R8 premise: the second-comma branch only | packages/engine/src/student/graph.ts (`hasPremiseComma`, about line 1154) | remove ` || q.indexOf(",", i + 1) >= 0` | 1 | `tests/student-graph.test.ts`, pattern "T-070 R8 \(second": 1 test, pass 1, fail 0, exit 0 | 1 test, pass 0, fail 1, exit 1: "T-070 R8 (second-comma row): a short lead-in followed by a second comma is a premise and rejects; one short lead-in comma still shows" (AssertionError, strict equal) | yes |

Verdict: RED (1 named failing). Started 2026-11-23T05:56:12Z, finished 05:56:20Z. The test row added for the R8 gap therefore goes red without the second-comma branch.

Not mutated (red-first evidence on 14bd77d2 only, see `senior-re-review.md`): N1, N2, N3, N4. MA1 and MA2 are two layers of one defence; the two-hunk mutant was not run and no mutant run was added (as instructed).
