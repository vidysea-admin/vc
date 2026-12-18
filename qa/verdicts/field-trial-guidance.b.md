# T-077 — Independent checker B

Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `6de0ea7604fd8a639ab77a8e942997c54f8194f9`  
Base: `745dafc9613eaa0afceaaa92731b718ed8a31546`

**Scope:** Local synthetic verification of T-08 prompt instructions, transport, rendering and affected safety controls.

## Evidence

| Check | Result |
|---|---|
| Requested independent rerun | 14/14 passed |
| Additional safety and regression rerun | 14/14 passed |
| T-08 field pairs × provider paths | 4/4 passed |
| Proof input and TAP hashes | 19/19 matched |
| Supplied engine TAP | 209 passed, 0 failed |
| Supplied API TAP | 60 passed, 0 failed |
| Independent in-memory falsification | Both prompts detected omission |

### B2 / B24 findings

- `lang.ts:933–945,978` instructs both providers to suggest one safe, reversible project, name both fields, give distinct tasks, explain the benefit and ask one separate reflection question. It prohibits assuming experience, unstated interests or equipment, restarting intake and choosing for the student.
- `reply-shape.test.ts:319–353` verifies design/computer science and architecture/engineering with different follow-up wording. Each case makes exactly one guidance call, carries only the latest comparison, excludes earlier answers and renders the reflection once.
- Independent checks passed for distress, redaction, signed-in context, language selection, explicit measures and country comparisons.
- `apps/api/src/anonymous.ts:1083–1099,1127–1129,1247` preserves partner-scoped context, excludes contextual turns from cache lookup, validates the resulting message and returns it through the existing response schema.

### Commands independently executed

From `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-08:|T-09: both|PL-64|FU-3/FU-4|r39 safety" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

```text
tests 14 | pass 14 | fail 0 | skipped 0
duration_ms 15865.5595
```

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="^bare next steps|^T-12:|^PL-27:|^a crisis, stress|^fix 1: a guest turn|^grounding: a question carrying stress|^signed-in: a crisis" tests/reply-shape.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/pl27-reply-lang.test.ts tests/grounding-stress-skip.test.ts tests/followup-signedin-7dec.test.ts
```

```text
tests 14 | pass 14 | fail 0 | skipped 0
duration_ms 30972.3669
```

### Falsification and integrity

The supplied red TAP contains four genuine missing-instruction assertion failures at `reply-shape.test.ts:347`. The green TAP contains four passes. Independently removing the instruction from in-memory prompt copies produced:

```text
B2 original green / omission red / original green
B2 original green / omission red / original green
```

`Get-FileHash -Algorithm SHA256` matched every recorded input and TAP in `D:/vc/.tmp/vc-t08-proof18.txt`, including:

```text
Engine  6BF2681CD8D506478CD135D1522C3F47A80A49C6BFC787B860CAD9BD983F8111
API     E5BECF4435EF4D7EAB62FDE795C9BC04EACD6E047955FE0A69F90F5A5C0A5BDD
```

All six supplied source/contract/manifest hashes and both pinned protocol hashes matched. Git confirmed the candidate SHA and a two-file, 40-insertion diff.

## Limitations and release holds

- API fixtures require filesystem writes. I inspected the downstream implementation and verified the supplied TAP without independently executing those fixtures.
- The compiler, full affected engine selection and browser evidence were not independently rerun.
- Mock responses establish prompt delivery and rendering. Generated counselling quality, hosted partner behavior and scoring remain unverified.
- Existing five euro-budget failures and the T-12 release hold remain unchanged. All production and paid-run gates remain intact.

**FAILURES:** None within the approved scope.  
**REMAINING:** None for this scoped check.  
**LIVE-BROWSER:** Outside this read-only synthetic assignment.  
**ISSUES-WRITTEN:** None. No files changed.

Metrics: start=2026-12-18T10:26:45+05:30 end=2026-12-18T10:29:37+05:30 wall_min=2.87 agent_min=2.87 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=3 check_min=2.87 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
