# Checkpoint (coordinator B): signed-in-token-hook, cycle 0
Verdict: FAIL (C10, one false guide sentence at docs/partner-integration.md:112; manifest line 38 wrong). Verdict file: qa/verdicts/signed-in-token-hook.b.md.
Bound: base f8342c5e, code head 4fe6a0a1, manifest e3f907dc. Tier L, dual check, second coordinator.

## Evidence identities (qa/evidence/signed-in-token-hook-check-b/)
- probe-b1.ts, probe-b1.out: C1-C6 probe over the real verifier, registry and chat handler (iat and server-key rows in it were probe artifacts, resolved by probe-b2).
- probe-b2.ts: iat +29/+31/+32 with a fresh clock (15 runs each) and server-key-only variants.
- c8/: sub-checker probes and outputs for the chat window (8/8).
- mut.cjs, run.sh: the mutation runner; mut-*.txt: result lines per mutant (M1 red 3, M2 red 1, M3 survived, M4 red 2, M5 red 1, M6 red 1); mut-base-*.txt: green-before (student-auth 15/15, partners 95/95).
- Mutants were applied in my scratch copy of the head tree and restored from the bound tree after each run.

## Not done (for the re-check)
Mutants: readableUnauthorized 401-only, own-partner vs any-partner, vck_ to the readable 401, widget 60 s edge, widget second retry, C10 guide `Bearer ` mutant. C9 parked and C11 maker-owned, not claimed.
