# Manifest — T-077 SB4 country comparison next step
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: ready-for-check
Status: ready-for-check
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5575
Round: 2 files, 1 criterion, est 8 min — guest follow-ups
Owners: VC engine and API
Executor: Codex
Executor rationale: anonymous turn context and downstream API contract
Base: 13b34dcb3de95180f59b647d7b6afb11da1d40cd
Head: d32c2d411725a4563ce6d20224e76f9d21a298c2
Plan approval: vc-decision-guidance-plan17 adef6daa8ea1405baff6856b93aa409e3657e0cc12ff17b5449216ac5d3acfb6
Audience/personas: Both test-site guests and synthetic signed-in controls
Gates: local synthetic only, no hosted credentials or real data
Acceptance + downstream: B2 W04 and SB4. A privacy-cleared guest bare next step after an actual answered explicit two-destination study choice keeps both countries and an actionable step if the answer only restarts intake. English, Hindi and Hinglish options. Preserve useful, sourced, safety, outage, refusals, authentication, tool eligibility, state accounting and unchanged inputs to providers. No echo of prior answer, truncation, injected or masked choices.
Tests[B2]: packages/engine/tests/understand.test.ts, packages/engine/tests/reply-shape.test.ts, packages/engine/tests/lead-every-answer.test.ts, packages/engine/tests/student-classify.test.ts, packages/engine/tests/fix-12dec-r35-followup.test.ts, packages/engine/tests/followup-country-7dec.test.ts, packages/engine/tests/fix-8dec-followups.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/batch-4dec-d.test.ts, packages/engine/tests/pl03-guest-list-followup.test.ts, apps/api/tests/anonymous-route.test.ts — synthetic turns and provider inputs, reply options, safety and API
SERIAL: API consumes engine, shared machine test lock
Pre-check[B2]: d32c2d41 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/understand.test.ts tests/reply-shape.test.ts tests/lead-every-answer.test.ts tests/student-classify.test.ts tests/fix-12dec-r35-followup.test.ts tests/followup-country-7dec.test.ts tests/fix-8dec-followups.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/batch-4dec-d.test.ts tests/pl03-guest-list-followup.test.ts -> exit 0, 223 passed, 0 failed; apps/api node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/anonymous-route.test.ts also passed (55 tests); engine tsc --noEmit exit 0.
Falsify[B2]: D:/vc/.tmp/decision-red17-engine.tap reproduced the generic reply. decision-verified17-{engine,api}.tap after repair.
Browser: D:/vc/.tmp/vc-transport17-*.json on test sites, .tmp/vc-localsb4-17-*.json local synthetic 9/9. Hosted retest pending.
Metrics: start=2026-12-17T14:40:32+05:30 end=2026-12-17T14:43:59+05:30 wall_min=4 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
