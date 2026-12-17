Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `e3554de1075d643dfe2d993e1b154f6ac2c42868`  
Base: `6a2018f02902e0da4819e8a04afcfd57f1055065`

**T-077 · B2/B24 · Guest shortlist instructions**

One reproducible routing defect at `packages/engine/src/student/graph.ts:5231`. The matcher excludes a terminal period and the common Hinglish spelling `karein`. Both explicit site-scoped questions bypass the fixed instructions.

| Synthetic input | Judge calls | KB calls | Sources | Toggle warning |
|---|---:|---:|---:|---|
| How do I shortlist a university here? | 0 | 0 | 1 | Yes |
| How do I shortlist a university here. | 1 | 1 | 3 | No |
| Vidysea par university shortlist kaise kare? | 0 | 0 | 1 | Yes |
| Vidysea par university shortlist kaise karein? | 1 | 0 | 5 | No |

Both failing variants also omit the sidebar instruction. Extend the existing anchored matcher and add regression cases for these two inputs.

**Independent evidence**

- `git rev-parse HEAD` confirmed the exact reviewed SHA. All four supplied file hashes matched.
- `cd packages/engine` followed by `node --import tsx --test --test-reporter=tap tests/batch-4dec-d.test.ts` returned **18 passed, 0 failed, 0 skipped**.
- `node --import tsx --input-type=module` with synthetic `runStudentTurn`, `fakeKb`, `studentProvider` and a mock `site_help` judge reproduced the table twice for the failing variants.
- Matched English, Hindi and Hinglish instructions returned the exact `https://dev-new.vidysea.com/search?q=universities` source, sign-in requirement, toggle warning and sidebar guidance. No host action or retrieval occurred. The only observed persistence callback was the text-free `answered` counter.
- Signed-in users on both partners and PathLynks guests stayed outside the new branch. Record and removal requests required sign-in. Crisis and critical-screen fixtures escalated.
- Partner source `bac1ae6f`, `UniversityDetails.tsx:1065–1106` and `StudentPortalSidebar.tsx:53`, confirms login, programme-level toggling and the Shortlisted label.
- Removing the warning from an in-memory response copy made the independent assertion fail. The unchanged response passed again.

Local synthetic review only. No source edits, external calls, full-suite rerun or hosted acceptance claim.

Metrics: start=2026-12-17T19:46:05+05:30 end=2026-12-17T19:49:11+05:30 wall_min=3.10 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=5 check_min=3.10 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=186 mutants=0 defects_unit=1 defects_6c=0
