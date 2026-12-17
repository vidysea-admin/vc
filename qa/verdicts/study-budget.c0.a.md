Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `85061174a6c16f2050a95a41c4cb3456ba672790`  
Base: `6e9e178eb9b7a8a7aad228e7ee6cf29f143a2f0e`  
Tier: L

### Check plan

Verify the pinned diff, rerun the focused engine tests, and independently exercise B2/B24 guest guidance, citations, chronological context, privacy, safety and authenticated boundaries.

### Blocking finding — B2/B24

**An explicitly recognized cost follow-up bypasses the official budget and can expose fabricated tuition.**

`packages/engine/src/student/graph.ts:5410–5414` recognizes “What about the cost?” but requires an exact `follow-up to:` suffix. The resolver at approximately line 4011 produces `(for studying in Ireland)` instead. Consequently, `studyBudget` remains unset and the replacement at lines 5695–5718 never runs.

Independent synthetic reproduction used an empty successful KB search, two general judge verdicts, English, and the immediately preceding answered question “Tell me about a master's in Ireland”. The mock guidance returned `Tuition is 999999 euros per year.`

| Follow-up | Vidysea dev | PathLynks pre-prod |
|---|---|---|
| How much does it cost? | Official budget, both sources | Official budget, both sources |
| What about the cost? | Fabricated amount, `ok`, catalog links only | Fabricated amount, `no_sourced_answer`, zero sources |
| How much does it cost? | Official budget restored | Official budget restored |

The Netherlands equivalent also missed both official references with ordinary generic guidance on both sites.

The repair should recognize the alternate resolved context while preserving exact adjacency, general-verdict and masking requirements. Add regression coverage for both destinations and partners.

### Commands and independent evidence

- `git rev-parse HEAD HEAD^` confirmed both SHAs. All three supplied file hashes matched.
- `git diff --stat 6e9e178e 85061174` → two files, 161 insertions, eight deletions.
- From `packages/engine`, `node --import tsx --test --test-reporter=tap tests/understand.test.ts` → **43 passed, 0 failed, 0 skipped**, 36.202 seconds.
- `node --import tsx --input-type=module -` with independent synthetic `runStudentTurn` fixtures → final unsupported-amount reproduction exited **1**. Control → changed follow-up → restored control reproduced on both partners.
- Positive controls confirmed official amounts and references against supplied facts, single answered accounting, no private-answer canary leakage, preservation of existing grounded answers and exclusion of authenticated turns.
- Rejected, masked, blank and unrelated latest context did not activate the curated budget. Critical and unavailable screening suppressed it.

SERIAL: Independent local synthetic execution only. No full-suite duplication, source edits, delegation, external calls or hosted acceptance claims. Falsification used changed synthetic inputs without modifying source.

Metrics: start=2026-12-17T12:00:36Z end=2026-12-17T12:04:11Z wall_min=3.58 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=215 mutants=0 defects_unit=1 defects_6c=0
