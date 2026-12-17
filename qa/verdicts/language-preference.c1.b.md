Verdict: FAIL  
Cycle checked: 1  
Head: c28f3021  
Policy-Version: proportional-verification/2026-11-22.19

**Finding — anonymous outage counter regression (medium)**

`packages/engine/src/student/graph.ts:5364–5370` returns the fixed refusal on classifier outage without recording `no_answer`. The existing path at lines 6471–6484 and 6551–6557 records it. This violates the manifest’s unchanged-behaviour requirement.

Independent synthetic comparison against `2b615ef2` reproduced the regression on both preference and next-step turns, in both anonymous screening modes.

| Classifier outage | Base | Head |
|---|---|---|
| `no_source`, both turns | `["no_answer"]` | `[]` |
| `true`, both turns | `["no_answer"]` | `[]` |

`understand.test.ts:346` only excludes `answered`, allowing the missing counter to pass. Assert exactly one `no_answer` on outage while preserving the crisis counter on positive classification.

**Checks and evidence**

- Pinned HEAD and all four supplied file hashes matched.
- `node --import tsx --test --test-reporter=tap tests/understand.test.ts` — exit 0, 39 passed, 0 failed, 0 skipped.
- Independent synthetic matrix covered both turns and screening modes with clear, critical, thrown-error and malformed classifier outputs. Critical escalated, unavailable refused, clear returned both official sources.
- Rejected comparisons, rejected preferences, language boundaries and crisis priority behaved correctly in the tested cases. No prior answer content reached the inspected provider inputs.
- Supplied TAP evidence verified — engine 264 passed, API 60 passed, zero skipped. Browser fixture and final screenshots verified at 375 and 1366 px.

**Residual risks**

Hosted acceptance, live classifiers and external source contents remain outside this check. The wider TAP suites were inspected as supplied evidence, not independently rerun.
