## Verdict: FAIL

Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Head: `7c84117f71800c10f46308bdc5c6a9654e8f9b45`
Base: `123a5869`
Tier: L — student data

### Finding — B2, high severity

**Bare Hindi and Hinglish next-step questions lose context and bypass tool exclusions on both portals.**

Reproduced through `runStudentTurn` with synthetic providers on `pathlynks-preprod` and `vidysea-dev`.

| Current question | Previous general topic retained | Guarded tool suppressed |
|---|---|---|
| What should I do next? | Yes | Yes |
| मेरा अगला कदम क्या है? | No | No |
| Mera next step kya hai? | No | No |

With `Germany or Ireland for computer science?` as the previous answered question, both failing variants sent only the current question to KB search and the answer provider. The context judge received zero previous questions.

With `What is the application fee for engineering after 12th?` as the previous question and a mock judge suggesting the portal’s Career Library, both variants returned the catalog link despite the topic exclusion.

**Cause:** `packages/engine/src/student/classify.ts:662,669–670` requires an exact full match, but the patterns omit the trailing `क्या है` and `kya hai`. Both examples return `isNextStepAsk(text) === true` and `isNextStepAsk(text, true) === false`. Consequently, `graph.ts:2784,5327–5330,5348` skips context clearance and the next-step tool guard.

### Independent checks

```text
cd packages/engine
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

```text
exit 0
tests 41
pass 41
fail 0
skipped 0
duration_ms 9989.8469
```

- Synthetic control matrix — **54/54 passed** across both portals, including three languages, rejected context, invalid masks, unanswered turns, distress, saved data, repeated steps and tool exclusions.
- Additional full-graph language probes — **8/24 passed, 16 failed**. Topic loss reproduced even without judge-suggested tools.
- All five supplied source/manifest hashes and the checker protocol hash matched. HEAD remained unchanged.

**SCOREBOARD:** B2 0/1 accepted.
**REMAINING:** Repair bare-question recognition and add full-graph regression coverage for both failing variants, preserving qualified-question rejection.
**LIVE-BROWSER:** Excluded by synthetic-only scope.
**ISSUES-WRITTEN:** None. Read-only verdict for coordinator recording.

Metrics: start=2026-12-17T12:40:18+05:30 end=2026-12-17T12:42:47+05:30 wall_min=2.48 agent_min=unavailable blocked_min=0 suite_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=unavailable check_min=2.48 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
