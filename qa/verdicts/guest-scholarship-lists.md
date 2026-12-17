Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `ffb0dbff907f56452f2b25f2654f089806667a0b`  
Base: `decdd52d3a5025fac587fd075ef109bde4ebabd1`  
Tier: L  
Checker: `vc-guidance-c0-17-a`

### Check plan

Review the three-file diff, verify source identity, rerun both modified test files, and independently exercise B2/B24 guest boundaries and response preservation.

### Independent evidence

- `git rev-parse HEAD` matched the requested SHA. All four supplied file hashes matched.
- From `packages/engine`, ran `node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/fix-10dec-plg072-scholarship-pages.test.ts tests/reply-shape.test.ts` — **52 passed, 0 failed, 0 skipped**, 30.63 seconds.
- `node --import tsx --input-type=module -` — 24 synthetic graph turns across both partners. General English, Hindi and Hinglish questions received the regional guidance. Personal masking, stored-data, site-help, named-award, failed retrieval and crisis cases received no UCD deadlines. Existing Trinity sources retained precedence.
- Both partners preserved identical non-message response fields when comparing isolated pipe lists with equivalent bullet lists. Five additional ambiguous formatting cases remained unchanged.
- B2 falsification using an isolated response copy produced green → assertion failure after removing the UCD terms link → green on fresh output.

The dated scholarship content matches the supplied factual reference. External verification, hosted behavior, full-suite execution, budget and scroll assessment were outside this check. No files changed.

Metrics: start=2026-12-17T18:44:29+05:30 end=2026-12-17T18:47:16+05:30 wall_min=2.78 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=14 check_min=2.78 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=167 mutants=0 defects_unit=0 defects_6c=0
