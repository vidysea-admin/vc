Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `ffb0dbff907f56452f2b25f2654f089806667a0b`  
Base: `decdd52d3a5025fac587fd075ef109bde4ebabd1`  
Checker: `vc-guidance-c0-17-b`

### Independent evidence

All four supplied file hashes matched the checkout.

From `packages/engine`:

```powershell
$env:TSX_DISABLE_CACHE='1'
node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/fix-10dec-plg072-scholarship-pages.test.ts tests/reply-shape.test.ts
```

**52 passed, 0 failed, 0 skipped, 0 cancelled.** Duration 30.66 seconds.

Independent synthetic probes using `node --import tsx --input-type=module` exercised 22 guest turns across both partners.

- **T-14:** Both eligible guest responses returned the three distinct HEA/UCD sources, supplied eligibility conditions, dated deadlines and one `answered` count. Existing sourced answers retained Trinity. Masked, stored-data, site-help, named-award and multiple-country questions received no regional deadlines.
- **Safety:** Critical screening escalated without links. Screening outages retained only existing partner resources. Stress responses bypassed bullet conversion.
- **T-16:** Eligible lists converted on both partners. Fenced, numeric, multicolumn and four-row blocks remained unchanged. Focused tests confirmed preservation of claims, sources, chips, actions and signed-in replies.

### Falsification[B2]

Compared the original helpers from `git show decdd52d3a5025fac587fd075ef109bde4ebabd1:packages/engine/src/student/graph.ts` in memory against HEAD.

| Check | HEAD | Base | HEAD recheck |
|---|---:|---:|---:|
| Scholarship sources | 3 | 1 | 3 |
| Graduate deadline present | Yes | No | Yes |
| Guest list converted | Yes | No | Yes |

Default helper behavior remained equivalent. Final `git rev-parse HEAD` matched the requested SHA.

No blocking findings within the assigned scope. Dated scholarship facts were checked against the supplied evidence. No external verification, hosted testing, full-suite run, source edits or deployment.

Metrics: start=2026-12-17T18:44:29+05:30 end=2026-12-17T18:48:07+05:30 wall_min=3.63 agent_min=3.63 builder_min=14 check_min=3.63 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tests=52 tokens=unavailable policy=proportional-verification/2026-11-22.19
