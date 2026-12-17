Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: 85061174a6c16f2050a95a41c4cb3456ba672790  
Base: 6e9e178eb9b7a8a7aad228e7ee6cf29f143a2f0e

### B2/B24 — Eligible cost follow-up misses verified budgets

`packages/engine/src/student/graph.ts:5410–5414` explicitly recognizes “What about the cost?” but requires a verbatim previous-question suffix. The resolver at line 4011 produces `(for studying in Ireland)` or `(for studying in Netherlands)` instead. Consequently, the replacement at lines 5695–5718 never runs.

**Independent reproduction:** Empty successful KB search, English, general echo judge, immediately preceding answered general question, identical synthetic guidance.

| Follow-up | Vidysea dev | PathLynks preprod |
|---|---|---|
| What about the cost? | 0/2 verified budgets | 0/2 verified budgets |
| How much does it cost? | 2/2 verified budgets | 2/2 verified budgets |

Both destinations were tested using “Tell me about a master's in Ireland” and “Tell me about studying in the Netherlands”.

With fabricated Irish tuition of €77,777 and living costs of €6,666 monthly, both partners retained the unsupported amounts. Vidysea returned `ok`, counted `answered`, and supplied only calculator and loan-tool links. PathLynks returned `no_sourced_answer` while displaying both amounts.

Repair the recognized follow-up path while retaining immediate-context, privacy, safety and existing-source guards. Add regression coverage for both partners and destinations.

### Commands and evidence

- `git rev-parse HEAD HEAD^` — matched both revisions. All three supplied SHA-256 hashes matched.
- `node --import tsx --test --test-reporter=tap tests/understand.test.ts` — 43 passed, 0 failed, 0 skipped, 37.179 seconds.
- `node --import tsx --input-type=module` — inline synthetic `runStudentTurn` probes reproduced the matrix and unsupported amounts. Signed-in controls received no curated budget. Existing grounded content was preserved. Critical screening escalated, offline screening withheld budgets, and rejected or masked prior turns received no curated budget. The synthetic prior-answer marker was absent from inspected provider and KB calls.
- `git diff --exit-code HEAD -- packages/engine/src/student/graph.ts packages/engine/tests/understand.test.ts` — exit 0.

Local synthetic checks only. No full-suite duplication, external verification, hosted-site acceptance or scrolling claim.

Metrics: start=2026-12-17T17:30:45+05:30 end=2026-12-17T17:34:12+05:30 wall_min=3.45 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=18 check_min=3.45 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
