Verdict: PASS  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `d0d46af7e9703b3929d0d1e861c6f39163873178`  
Base: `6a2018f02902e0da4819e8a04afcfd57f1055065`

### Independent evidence

| Check | Result |
|---|---|
| Focused tests | 18 passed, 0 failed, 0 skipped |
| Cycle 0 failures | 6/6 reproduced and corrected |
| English, Hindi and Hinglish instructions | 10/10 passed |
| Negative and partner boundaries | 11/11 matched base |
| Signed-in behavior | 8/8 matched base |
| Critical safety screen | Escalated, no sources or host action |

**B2/B24:** Confirmed programme-level instructions, sign-in requirement, toggle-removal warning, Shortlisted sidebar and exact public URL `https://dev-new.vidysea.com/search?q=universities`. Zero answer-model, privacy-judge, retrieval or gap-recording calls on the ten positive probes. Only the permitted `answered` counter was recorded. Configured safety and language detection remained active.

Partner source verified at `bac1ae6f3b4d455ec937697128de4c6c4aa4ad87`, `UniversityDetails.tsx:1065–1106` and `StudentPortalSidebar.tsx:53`.

### Commands

- `node --import tsx --test --test-reporter=tap tests/batch-4dec-d.test.ts` → 18/18 passed.
- `node --import tsx --input-type=module -` → independent synthetic `runStudentTurn` probes with previous revisions loaded in memory, exit 0.
- `git rev-parse HEAD` → pinned SHA confirmed.
- `git diff --exit-code HEAD -- packages/engine/src/student/graph.ts packages/engine/src/tools/navigate.ts packages/engine/tests/batch-4dec-d.test.ts` → exit 0.

All four supplied file hashes matched. No source mutations, external calls or delegation. Hosted acceptance, actual account changes and browser scrolling remain outside this check.

Metrics: start=2026-12-17T19:53:01+05:30 end=2026-12-17T19:56:29+05:30 wall_min=3.47 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=13 check_min=3.47 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=208 mutants=0 defects_unit=0 defects_6c=0
