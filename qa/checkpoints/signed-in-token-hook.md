# Checkpoint - signed-in-token-hook (coordinator A, cycle 0)
Code head 4fe6a0a1, base f8342c5e, manifest commit e3f907dc. Policy proportional-verification/2026-11-22.19.
Mandatory checks: all done in this run (no remaining list). Verdict: see qa/verdicts/signed-in-token-hook.md.

Evidence identity (command, scope, result; all taken at head 4fe6a0a1 on the bound tree, tests through vc-testlock):
- C1-C5 own probe: qa/evidence/signed-in-token-hook-check/c1-c5/probe.ts, run from apps/api with `tsx --test` -> pass 3, fail 0 (probe-run.txt). Keys generated at run time.
- C6 own probe, started server over real HTTP: c6/probe.test.ts -> pass 1, TOTAL MISMATCHES=0 (c6/probe-run.txt).
- C7 own probe: c7/probe.ts -> pass 7 (c7/probe-run.txt).
- C8 own probe: widget/probe.test.cjs -> pass 16, baseline request.test.js 39 pass (widget/probe-run.txt, baseline-request.txt).
- C10 line-by-line truth table: c10-doc-truth.md. Diff scope: diff-scope.md.
- Mutants (copies only, bound tree untouched): mutants/*.txt (API: baseline, m1..m4), c7/mutant-m1-run.txt, c7/mutant-m2-run.txt, widget/mutant-m1-*.txt, widget/mutant-m2-*.txt; the C6 sub-checker's three mutants are reported in the verdict.
- Sub-checkers: 5 read-only/probe agents (Sonnet), slices of the agent-minute budget; each returned findings only.
- Original checker attribution: coordinator A, this file's verdict.
