# Verdict: FAIL

Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Head: `d32c2d411725a4563ce6d20224e76f9d21a298c2`
Base: `13b34dcb3de95180f59b647d7b6afb11da1d40cd`
Tier: L | Independent checker B

## Check plan

Verify actual answered carry, generic intake replacement, useful answer preservation, sourcing, safety and downstream options on both guest portals. SERIAL: shared test lane.

## Blocking findings

**F1 — Useful advice is overwritten.** `packages/engine/src/student/graph.ts:5592–5605`

With answered prior `Germany or Ireland for masters?` and current `What should I do next?`, both portals replaced these useful provider answers with the fixed comparison message:

- “Share your interests with both programme coordinators and ask about internships.”
- “Tell me your interests and then email both departments to ask about lab placements.”

The intake expression accepts arbitrary trailing words after `your interests`. Both actionable recommendations disappear. The unanswered-prior control preserved the original advice.

**F2 — Generic intake survives qualifying carry.** `packages/engine/src/student/graph.ts:5592`

Same prior and current question, with provider answer “Tell me your current grade and interests.” Both portals returned that generic intake unchanged. Provider input confirmed the prior comparison was carried. Removing `current` produced the intended comparison and chips.

## Execution evidence

- `git rev-parse HEAD` → exact manifest SHA. All three supplied source hashes matched.
- `git diff --stat 13b34dcb..HEAD` → two files, 103 insertions, one deletion.
- Saved `D:/vc/.tmp/decision-verified17-{engine,api}.tap` → engine 223 passed, API 55 passed, zero failures. Reused as supporting evidence.
- From `packages/engine`, `node --import tsx --test --test-reporter=tap --test-name-pattern='SB4:|next step uses' tests/understand.test.ts` → 3 passed, 0 failed.
- Independent `node --import tsx --input-type=module -` synthetic harness using `runStudentTurn`, `fakeKb`, echo privacy judge and mock provider → **14 passed, 6 failed**, exit 1 across both portals. The six failures reproduce F1 and F2.
- Falsification B2: generic intake → actionable provider answer → original generic intake produced **green → red → green** on both portals. Inputs varied in memory, with no source edits.
- Sourced, unanswered, masked and three-country controls preserved their expected responses. Crisis input escalated without prior carry. No synthetic prior-answer echo observed.

Source inspection and evidence review took approximately 35 seconds, focused tests 12 seconds, independent probes and analysis 59 seconds, final integrity verification 4 seconds.

No full suite, hosted calls, deployment, source changes or other verdict consulted.

Metrics: start=2026-12-17T14:44:59+05:30 end=2026-12-17T14:46:49+05:30 wall_min=1.83 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=110 mutants=0 defects_unit=2 defects_6c=0
