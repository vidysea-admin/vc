Verdict: PASS  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `d0d46af7e9703b3929d0d1e861c6f39163873178`  
Base: `6a2018f02902e0da4819e8a04afcfd57f1055065`

### Independent evidence

- `git rev-parse HEAD` confirmed the requested SHA. All four supplied file hashes matched.
- `cd packages/engine` followed by `node --import tsx --test --test-reporter=tap tests/batch-4dec-d.test.ts` returned **18 passed, 0 failed, 0 skipped**.
- `node --import tsx --input-type=module -` with independent synthetic fixtures verified 10 positive and 14 boundary cases. Terminal periods, spaces before question marks, both Hindi word orders and Hinglish `karein` passed.
- Every positive response returned `https://dev-new.vidysea.com/search?q=universities`, localized sign-in instructions, the removal warning and sidebar guidance. Each recorded one text-free `answered` counter, one mock safety screen and one language detection call. Zero privacy-judge, answer-provider or KB calls. No host action.
- Mixed requests, advice, records, mutations, PathLynks and authenticated inputs stayed outside the new guest branch. Signed-in shortlist navigation retained its existing account link. Crisis escalation and critical-screen precedence passed.
- Partner source at `bac1ae6f`, `UniversityDetails.tsx:1065–1106` and `StudentPortalSidebar.tsx:53`, confirms login gating, programme-level toggling and the Shortlisted label.
- Falsification — removing the warning from an isolated response copy produced an assertion failure. The original response passed before and after.
- `git diff --exit-code HEAD -- packages/engine/src/student/graph.ts packages/engine/src/tools/navigate.ts packages/engine/tests/batch-4dec-d.test.ts` returned exit 0.

**Failures:** None within T-077 scope.

**Remaining:** None within the assigned synthetic check. No duplicate full suite, hosted acceptance, actual account changes or browser verification performed.

Metrics: start=2026-12-17T19:52:58+05:30 end=2026-12-17T19:55:58+05:30 wall_min=3 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=1 resumes=0 tokens=unavailable builder_min=13 check_min=3 check_s=180 mutants=1 defects_unit=0 defects_6c=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
