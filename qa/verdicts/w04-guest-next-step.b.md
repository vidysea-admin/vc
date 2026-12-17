# Verdict: FAIL

Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Tier: L — independent blind checker B
Head: `7c84117f71800c10f46308bdc5c6a9654e8f9b45`
Base: `123a5869f8218897d792e7cd6bab31e9878610c3`

## Findings

**F1 — Unanswered prior questions can still produce tool links.**

`classify.ts:669–670`, `graph.ts:5345–5349`, `catalog.ts:241–248`

With an unanswered previous question `"Which career suits me?"`, these bare follow-ups bypass the new context clearance on both portals.

- “So, what should I do next?”
- “What next?”
- “Ab aage kya karun?”
- “अब आगे क्या करूँ?”

The previous question receives no privacy judgment. PathLynks returns `catalog-discover` and `catalog-career_library`. Vidysea returns their corresponding catalogue links. No provisional leads were emitted.

**F2 — Valid general questions are dropped.**

`graph.ts:3614–3618,3846`

An answered, judge-cleared `"What about studying computer science in Germany?"` followed by a recognized bare next-step question loses Germany from the answer-provider input. Reproduced across all three languages on both portals, **6/6 cases**.

**F3 — A previous bare next-step question can become the carried topic.**

`classify.ts:669–670`, `graph.ts:4783,3616`

An answered `"So, what should I do next?"` followed by a recognized bare next-step question passes through as the previous topic. Reproduced across all three languages on both portals, **6/6 cases**.

## Verification

Executed from `packages/engine`:

```text
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

```text
tests 41
pass 41
fail 0
skipped 0
duration_ms 9313.2463
```

Independent synthetic `runStudentTurn` checks using in-memory fake providers and `node --import tsx --input-type=module -`:

| Check | Passed | Failed |
|---|---:|---:|
| Recognized EN/HI/Hinglish forms | 24 | 0 |
| Additional bare next-step forms | 8 | 40 |
| Cleared topic and repeated-step controls | 0 | 12 |
| **Independent total** | **32** | **52** |

No previous-answer markers, older-topic markers or shadow-history contamination were observed in the independent checks.

**SCOREBOARD:** B2 acceptance 0/1. Three reproducible findings.
**CHECKED-STATE:** All five supplied source/manifest hashes and the checker protocol hash matched. HEAD remained unchanged.
**REMAINING:** Repair the demonstrated selection and downstream tool inconsistencies, then recheck.
**LIVE-BROWSER:** Excluded by the synthetic-only handoff.
**ISSUES-WRITTEN:** None. Read-only verdict for coordinator recording.

Metrics: start=2026-12-17T12:40:25+05:30 end=2026-12-17T12:42:14+05:30 wall_min=1.82 agent_min=unavailable blocked_min=0 suite_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=unavailable check_min=1.82 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=109 mutants=0 defects_unit=3 defects_6c=0
