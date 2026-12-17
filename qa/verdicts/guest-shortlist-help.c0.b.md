Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `e3554de1075d643dfe2d993e1b154f6ac2c42868`  
Base: `6a2018f02902e0da4819e8a04afcfd57f1055065`

### Finding — T-077, B2/B24

`packages/engine/src/student/graph.ts:5230–5232` rejects ordinary punctuation and Hindi word-order variants of the same explicit guest how-to.

| Synthetic input | Observed result |
|---|---|
| How do I shortlist a university here? | Correct instructions |
| How do I shortlist a university here. | `no_sourced_answer` |
| How do I shortlist a university here ? | `no_sourced_answer` |
| यहाँ यूनिवर्सिटी शॉर्टलिस्ट कैसे करूँ? | `no_sourced_answer` |
| Vidysea par university shortlist kaise karu ? | `no_sourced_answer` |

Each failed variant invoked the mock privacy judge, KB and answer provider. The English punctuation failure reproduced between two successful canonical controls.

**Required repair:** Accept harmless terminal punctuation, whitespace and natural Hindi word order while retaining the full-question boundary. Add focused regression cases.

### Evidence

- `git rev-parse HEAD` confirmed the exact SHA before and after checking. All four supplied SHA-256 hashes matched.
- `node --import tsx --test --test-reporter=tap tests/batch-4dec-d.test.ts` from `packages/engine` returned **18 passed, 0 failed, 0 skipped**.
- `node --import tsx --input-type=module` with synthetic `runStudentTurn` fixtures exercised 29 turns across two probe batches.
- Matched questions returned the exact `https://dev-new.vidysea.com/search?q=universities` source, sign-in instructions, toggle warning, sidebar directions, one text-free `answered` counter and no host action. No answer-provider, privacy-judge or KB calls occurred on those matches. The configured language detector remained callable.
- Saved-list reads and removal requests required sign-in. Crisis escalation, PathLynks separation and authenticated routing were preserved in the tested cases.
- `git show` at partner SHA `bac1ae6f3b4d455ec937697128de4c6c4aa4ad87` confirmed the login guard and toggle in `UniversityDetails.tsx:1065–1106` and sidebar label in `StudentPortalSidebar.tsx:53`.

Local synthetic checks only. No source edits, external calls, hosted acceptance or duplicate full suite.

Metrics: start=2026-12-17T19:46:41+05:30 end=2026-12-17T19:49:33+05:30 wall_min=2.87 agent_min=2.87 builder_min=5 check_min=2.87 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
