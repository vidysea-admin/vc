Verdict: FAIL  
Cycle checked: 0  
Head: b8889526  
Policy-Version: proportional-verification/2026-11-22.19

### Blocking finding

**High — Default anonymous safety screening is bypassed.** `packages/engine/src/student/graph.ts:5359–5376` returns the new linked guidance before the `no_source` screen runs. The new test at `understand.test.ts:316–320` covers only `anonymous: true`.

Independent synthetic comparison using an identical critical classifier and valid comparison history reproduced the regression on both preference and next-step turns.

| Revision | Screen calls per turn | Response | Crisis message |
|---|---:|---|---|
| `2b615ef2` | 1 | `escalated` | Yes |
| `b8889526` | 0 | `ok`, two links | No |

The API selects `no_source` by default with a non-rules screening provider (`apps/api/src/index.ts:873–879`). Although fixed replies ordinarily skip this screen, these previously screened turns now lose that protection. Preserve screening for both branches and add critical-verdict and outage regression tests.

### Checks and evidence

- `git diff 2b615ef2..b8889526` confirmed two changed files. All four supplied SHA-256 hashes matched.
- `node --import tsx --test --test-reporter=tap tests/understand.test.ts` exited 0. **33 passed, 0 failed, 0 skipped.**
- Supplied TAP evidence verified **258/258 engine** and **60/60 API** passes. These suites were inspected, not independently rerun.
- Synthetic probes passed all seven accepted field spellings, rejected context, altered masks, partner isolation, Hindi routing, qualified follow-ups and explicit crisis handling. No synthetic answer content reached the inspected provider inputs.
- Browser JSON and final screenshots confirmed distinct replies and two sources at 375px and 1366px.

**Residual scope:** Local synthetic verification only. Hosted behavior and external source validity were outside this check. No files changed.
