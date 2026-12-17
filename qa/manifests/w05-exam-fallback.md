# Manifest — W05 official exam fallback
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077 W05
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:6343
Round: 2 files, 1 criterion, est 8 min — two existing noAnswer exits
Owners: VC engine
Executor: Codex
Executor rationale: one shared noAnswer implementation and the downstream synthetic graph fixture
Base: 9e1188644a9409bf7f40b7b676e07a4304cbbae9
Head: 51928251
Plan approval: managed vc-w05-exam-plan a449045b3dcf4e9151abc7dfab4b62b187c9b8d1426be68b9dd47cd1a0f9445d
Audience/personas: English, Hindi and Hinglish students on both test portals
Gates: synthetic checks only. Hosted release remains separate.
Acceptance + downstream: B2 When a mapped exam-date fallback is returned with no usable sources, no generated dates survive. Keep official reference and platform-specific counselling link, no answerBasis and state no_sourced_answer. Preserve sourced answers and safety gates.
Tests[B2]: packages/engine/tests/fix-14dec-official-exam-sources.test.ts, packages/engine/tests/grounding-stress-skip.test.ts, packages/engine/tests/fix-8dec-official-amounts.test.ts, packages/engine/tests/fix-10dec-plg069-nz-official.test.ts — exercise both official fallback branches, accepted sources, money and stress guards
Pre-check[B2]: 51928251 `cd packages/engine && node --import tsx --test --test-reporter=tap tests/fix-14dec-official-exam-sources.test.ts tests/grounding-stress-skip.test.ts tests/fix-8dec-official-amounts.test.ts tests/fix-10dec-plg069-nz-official.test.ts` -> exit 0, 65 passed, 0 failed, 0 skipped
Typecheck: node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0
Falsify[B2]: 8 new fabricated date and no-guidance regressions red on base (20 existing pass), green on 51928251. Evidence D:/vc/.tmp/w05-red.tap and w05-green.tap.
Browser: hosted baseline 9e118864, Chrome guest. Patched release verification pending.
Metrics: start=2026-12-17T12:17:45+05:30 end=2026-12-17T12:21:47+05:30 wall_min=4 agent_min=1 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Verdicts: qa/verdicts/w05-exam-fallback.md and qa/verdicts/w05-exam-fallback.b.md. Both PASS cycle 0 on 51928251.
