# Manifest — T-077 Trying two fields before choosing
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-18
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/lang.ts:933
Round: 2 files, 1 criterion, est 8 min — Trying two fields before choosing
Owners: VC engine
Executor: Codex
Executor rationale: Shared guidance used by both student answer paths
Base: 745dafc9613eaa0afceaaa92731b718ed8a31546
Head: 6de0ea7604fd8a639ab77a8e942997c54f8194f9
Plan approval: vc-field-trial-plan18 bb8a910d6553778321c4590a810ac44094177754a4b236aa39d6c34ec07d667e
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: T-08 guest Conclude. Both guidance prompts ask for a reversible project, distinct activity in each field, reason for the trial and separate reflection. No unmasking, ranking or extra calls. Test two paths and two field pairs, latest comparison only, signed-in, language, stress and country regressions. No live quality or scoring claim.
Tests[B2]: packages/engine/tests/reply-shape.test.ts, tests/fu34-comparison-ask.test.ts, tests/fix-13dec-r39-followup-safety.test.ts, tests/fix-13dec-signedin-followup-facts.test.ts, tests/followup-signedin-7dec.test.ts, tests/grounding-stress-skip.test.ts, tests/lang.test.ts, tests/pl27-reply-lang.test.ts, tests/scope-advice-3dec.test.ts, tests/judge-fallback-8dec.test.ts, tests/pl-guest-own-question.test.ts, tests/pl03-guest-list-followup.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Pre-check[B2]: 6de0ea76 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/scope-advice-3dec.test.ts tests/judge-fallback-8dec.test.ts tests/pl-guest-own-question.test.ts tests/pl03-guest-list-followup.test.ts -> 209 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. python contracts/verify_contracts.py -> PASS by vacuity. D:/vc/.tmp/vc-t08-{engine,api}18.tap and vc-t08-proof18.txt. Existing five euro budget reds and T-12 release hold unchanged.
Falsify[B2]: packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-08:" tests/reply-shape.test.ts -> 4 missing-instruction failures before, then 4 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-t08-{red,green}18.tap.
Browser: D:/vc/.tmp/vc-t08-recheck18.json and 4 PNGs at 375 and 1366 px in local visible Chrome. First two messages synthetic, final turn real guest graph with mock providers. Both pairs each showed a project and one question. Original design response started 514 and 400 px above view. Initial harness expected ok on the second pair. Rechecked no_sourced_answer with no links as observed before the edit. No hosted score.
Metrics: start=2026-12-18T10:22:50+05:30 end=2026-12-18T10:25:50+05:30 wall_min=3 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/field-trial-guidance.md and .b.md. Hosted test and score gates remain open.
