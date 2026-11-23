# Checkpoint host-proxy-ref B (checker B, cycle 0), final, written 2026-11-22T22:59+05:30
Policy: proportional-verification/2026-11-22.19. Bound root D:/vc/.worktrees/host-proxy-ref. Code head 492444f9. Base 9256b85a; D3.15 base 4aea79fe.
Resume: 1 of 2 used; the run is complete. Verdict: PASS (qa/verdicts/host-proxy-ref.b.md). The earlier CONTINUE-NEEDED verdict is qa/verdicts/host-proxy-ref.b.r0-1.md.

## Completed (all of it; nothing remains)
- Floor, scope, verify commands in the bound tree (contract 67/67, tsc 0, node --check 0, widget canary 12/12), Express probe 22/22, full handler read, docs against code, scans.
- Falsification rows m01 to m15 (D3.1 to D3.15, with D3.12 split into m12 and m12b), each green before, one single-hunk edit, red after on the named HP or D3.15 test; beyond the floor m16 and m17, also red on their named tests.
- Ruling on builder cells M3, M4, M5, M15 (inadmissible as written, not executed, covered by m04, m05, m07, m15 with the D3.15 limit stated).
## Evidence
qa/evidence/host-proxy-ref-checker-b/ (run1-*.log, probe-express.log, mut/ with green, edit and red logs per row, mut/results.txt, tools/). Scratch copies were removed after the runs because C: was full; the logs and diffs are on D:.
## Remaining
None. A third dispatch is not needed.
