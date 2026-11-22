# Checkpoint: host-proxy-ref (coordinator A, cycle 0)
Written: 2026-11-22T22:53:28+05:30. Policy pin: proportional-verification/2026-11-22.19. Tier L (auth trigger vc-host-proxy.js:364).
Code head 492444f9 (handler sha256 cbaf63f2..., contract test sha256 577c8fc9...); branch head at write time 8837c8b2. Base 9256b85a; D3.15 scope-diff base 4aea79fe.

## Done (static, evidence is the repo itself)
- Handler read in full (498 lines); doc section 2a and widget README read against vc-widget.js parseConfig/mount/hostFetch.
- D3.15 scope diff: only the handler, the contract test, docs/partner-integration.md, apps/widget/README.md changed; qa/contracts differs only by checker commit 3d43a596; no importer but the test; no dependency or lockfile change; no key literal or address.
- Test-file and mutant scripts prepared (outside the bound root): 18 single-hunk throwaway copies, probe.js (hostile probes), round1.sh.

## NOT done (needs a working machine)
1. Own run of: host-proxy-contract (67 tests), partners, partner-voice, partner-openapi, widget config.test.js, node --check.
2. probe.js: Express 5 mounted path, hostile headers, chunked 300 KiB body, hostile upstream answers, hung getSession/key function.
3. 18 falsification runs (green-before, red-after, single test node each).
4. tick.mjs --route 9256b85a..HEAD floor recompute (manifest says floor L, dual:false in tool output while it requires dual with a dual-trigger line; verify).
5. Test-selection (candidates) review.
Estimate: 20 to 25 min unblocked once disk and lock are healthy.

## Why stopped
C: volume has 0 bytes free (df: 475G of 475G used; the harness reported "Disk full ... 0 MB free"). The shared test lock owner file shows a runner script holding it since 22:06 (about 46 min), with no child process alive under the holder. Any test run here would fail on pagefile/tmp exhaustion, not on the unit (see memory: environmental failure looks like a code defect). Nothing is PASSed.
Leftovers I created: scratchpad checker-a/ (copy, copy-M1..M18 with node_modules junctions into the bound tree; remove the junctions first, never rm -r through them), this checkpoint, the verdict, empty evidence dir qa/evidence/host-proxy-ref-checker-a/. My queued lock waiter (PID 40148) was killed by me.
