# Checkpoint: host-proxy-ref (coordinator A, cycle 0)
Written: 2026-11-23T11:22:00+05:30. Policy pin: proportional-verification/2026-11-22.19. Tier L, dual (manifest auth line vc-host-proxy.js:364).
Code head 492444f9. Base 9256b85a.

## Done
- Static review, D3.15 scope diff, own suite runs (contract 67/67, partners 78/78, partner-voice 40/40, partner-openapi 15/15, widget config 12/12, node --check 0), hostile probe (21 ok, 1 probe miscount judged), 15 falsifications D3.1 to D3.15 all red on the named test, tick.mjs floor recompute (L, dual false; finding), test-selection review.
- Verdict: qa/verdicts/host-proxy-ref.md (PASS). Earlier BLOCKED-PROCESS verdict kept as qa/verdicts/host-proxy-ref.r0-1.md.

## Left (mine only)
- Scratchpad copies checker-a/copy and copy-M1..M18 (node_modules junctions into the bound tree; remove the junctions with rmdir first, never rm -r through them) under the session scratchpad on C:.
- D:/vc_tmp/host-proxy-ref-checker-a/ (tmp dir, lock logs).
- Evidence: qa/evidence/host-proxy-ref-checker-a/ (mut-M*-green.out are the environmental V8 out-of-memory logs of the failed first attempt; mut2-*-red.out and mutants2.json are the valid falsification record).
