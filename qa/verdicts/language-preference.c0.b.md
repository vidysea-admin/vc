Verdict: FAIL  
Cycle checked: 0  
Head: b8889526  
Policy-Version: proportional-verification/2026-11-22.19

### Blocking finding

**High — Anonymous safety screening bypassed.** `packages/engine/src/student/graph.ts:5359–5377` returns linked guidance before the `anonymous: "no_source"` safety check at lines 6461–6476. The API selects this configuration at `apps/api/src/index.ts:873–879`.

Independent synthetic comparison using an unchanged general privacy verdict and a fake critical safety classifier produced the following results for both the preference and next-step turns.

| Configuration | Base `2b615ef2` | Head `b8889526` |
|---|---|---|
| `anonymous: true` | Escalated | Escalated |
| `anonymous: "no_source"` | Escalated, 1 screen call | **OK, 0 screen calls, linked advice** |

A simulated classifier outage also returned linked advice with zero screen calls on head. The new test at `understand.test.ts:315–319` covers only `anonymous: true`.

**Required repair** — Preserve the configured safety check before releasing either linked response. Cover critical verdicts and classifier outages in both modes.

### Checks and evidence

- Exact two-file diff reviewed. All four supplied SHA-256 hashes matched.
- Independently ran `node --import tsx --test --test-reporter=tap tests/understand.test.ts` in `packages/engine`. **33 passed, 0 failed, 0 skipped.**
- Independent privacy, rejection, masking, adjacency, partner and language counterexamples passed. All seven approved field spellings passed. No synthetic answer markers reached captured providers.
- Isolated in-memory partner-boundary falsification passed green → red → restored green.
- Supplied TAP logs verified with 258 engine and 60 API passes. Browser JSON verified at 375px and 1366px with distinct replies and both official links.

### Residual risks

Local synthetic scope only. Official page contents were left to the parent’s separate verification. Hosted behavior remains unverified. No files, Git state or deployments changed.
