Verdict: PASS
Cycle checked: 0
Head: 3209c683
Policy-Version: proportional-verification/2026-11-22.19

## Check plan

Review the complete three-file diff against `4300043d`, compare authenticated wording with `ade21b39`, independently exercise both roles and languages, and verify downstream evidence.

## Findings

No blocking correctness, privacy, access or safety regression found.

- `graph.ts:5432,5460–5462` restricts the student wording to authenticated Vidysea requests.
- `navigate.ts:1901–1922` preserves guest defaults, intent matching and all three public sources. Both authenticated messages exactly match `ade21b39`.
- `signed-in-site-overview-3dec.test.ts:25–36` adds bilingual role and source assertions without weakening existing assertions.

## Independent reruns

From `packages/engine`, Node v24.13.1:

```text
node --import tsx --test --test-reporter=tap tests/signed-in-site-overview-3dec.test.ts tests/navigate.test.ts tests/signed-in-partner-tools.test.ts
exit 0 | 87 passed | 0 failed | 0 skipped | 4842.975 ms
```

Independent synthetic graph probes passed for four English/Hindi question variants across both roles. Each returned the expected wording, three public sources, zero KB calls and no host action.

PathLynks and unknown tenants received no authenticated Vidysea overview. Mixed and oversized requests did not match. Direct guest Compare guidance retained its sign-in instruction. Pricing returned four sources, crisis escalated and saved-shortlist access required sign-in.

**Falsification B2** — In-memory substitution of the previous guest wording into authenticated responses failed the exact acceptance assertion in both languages. Original responses passed before and after substitution. No source edits.

## Evidence verified

| Saved artifact | Result |
|---|---|
| `vc-ov-engine17.tap` | 153 passed, 0 failed, 0 skipped |
| `vc-ov-api17.tap` | 55 passed, 0 failed, 0 skipped |
| `vc-ov-browser17.json` | 8/8 expected combinations across 375 and 1366 pixels |
| `vc-ov-red17.tap` | Two expected bilingual regression failures |
| `vc-ov-green17.tap` | 3/3 passed |

All five supplied SHA-256 hashes matched. Git HEAD remained `3209c683`. `git diff --check 4300043d..3209c683` returned clean.

## Residual limits

Local synthetic acceptance only. Wider engine, API and browser results were verified from saved artifacts, without independently rerunning those wider checks. Hosted behavior and deployment remain unverified.

Metrics: start=2026-12-17T10:38:39Z end=2026-12-17T10:40:48Z wall_min=2.15 agent_min=2.15 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=129 mutants=0 defects_unit=0 defects_6c=0
