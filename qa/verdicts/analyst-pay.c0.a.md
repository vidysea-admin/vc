Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
HEAD: `e083bcb86319ad9e2d223ad286fc1419ddbb36c0`  
Base: `585109f36a0c408c9acde3d79368ff8ddfa35cc7`

**T-077 / B2 / B24 — Country-only follow-up loses the employment question.**

Reproduced independently on both `vidysea-dev` and `pathlynks-preprod` with an immediate answered, unmasked general question, successful empty KB search and valid model-only guidance.

| Previous question | Follow-up | Actual KB query | Result |
|---|---|---|---|
| Data analyst salary in Germany | `India?` | `India?` | `no_sourced_answer`, `no_answer` |
| Data analyst salary in India | `Germany?` | `Germany?` | `no_sourced_answer`, `no_answer` |
| Data analyst salary in Germany | `and in India?` | What is the salary of a data analyst in India? | `ok`, `web`, `answered` |
| Data analyst salary in India | `What about Germany?` | What is the salary of a data analyst in Germany? | `ok`, `web`, `answered` |

**Root cause** — `packages/engine/src/student/graph.ts:5461–5465` recognizes bare country names but requires the generic resolver to have already rewritten them. `bareCountryFollowUp` at lines 2940–2946 requires a follow-up cue, so a country alone cannot satisfy that condition.

**Additional finding** — A rejected intervening question or blank last answer suppressed the benchmark, but the generic resolver still carried the older salary topic into the KB query as `and in India? (about salary data analyst for studying in India)`. No synthetic private answer text leaked.

**Independent evidence**

- `git rev-parse HEAD HEAD^` matched both pinned SHAs. Source, test, manifest and protocol hashes matched.
- `node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts` from `packages/engine` — 49 passed, 0 failed, 0 skipped, exit 0.
- `node --import tsx --input-type=module` with inline synthetic `runStudentTurn` probes — reproduced all four cases above on both partners. Verified sourced-answer preservation, signed-in exclusion, counting, masking, stale context, personal and specific-question exclusions, failed search and declined guidance. An unsupported synthetic partner raised `StudentAuthRequiredError`. Remaining probes completed separately with exit 0.

**Required repair** — Handle eligible country-only switches independently of the generic study resolver. Preserve immediate-turn privacy and answer checks. Add regression assertions for both bare-country directions, including the actual KB query and counter.

No edits, external calls, full-suite duplication, browser or hosted acceptance checks performed.

Metrics: start=2026-12-17T19:02:57+05:30 end=2026-12-17T19:06:26+05:30 wall_min=3.48 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=8 check_min=3.48 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
