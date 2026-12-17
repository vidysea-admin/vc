# Manifest — T-077 Restore signed-in overview
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5460
Round: 3 files, 1 criterion, est 8 min — Restore signed-in overview
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: 4300043d9624a09dfb508df5b3edb8b83eaddac8
Head: 3209c683b5c6523b238cead41f28e1f4b496bdfe
Plan approval: vc-role-overview-restore17 d32d7d7fb7065eafe4d1f24023ef0a8988730a2bf6fe2db3355044328e6c8bb8
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: Restore the previous signed-in English and Hindi overview from ade21b39. Keep guest Compare sign-in guidance and unchanged sources, consent, access and pricing behavior. Preserve original assertions.
Tests[B2]: packages/engine/tests/signed-in-site-overview-3dec.test.ts, packages/engine/tests/signed-in-partner-tools.test.ts, packages/engine/tests/navigate.test.ts, packages/engine/tests/guest-tool-promo.test.ts, packages/engine/tests/batch-4dec-d.test.ts, packages/engine/tests/retest-3dec-hindi-tools.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, packages/engine/tests/understand.test.ts, apps/api/tests/anonymous-route.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Pre-check[B2]: 3209c683 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/signed-in-site-overview-3dec.test.ts tests/signed-in-partner-tools.test.ts tests/navigate.test.ts tests/guest-tool-promo.test.ts tests/batch-4dec-d.test.ts tests/retest-3dec-hindi-tools.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/understand.test.ts -> exit 0, 153 passed, 0 failed or skipped. apps/api node --import tsx --test --test-reporter=tap tests/anonymous-route.test.ts -> exit 0, 55 passed. Engine tsc --noEmit clean. D:/vc/.tmp/vc-ov-{engine,api}17.tap
Falsify[B2]: D:/vc/.tmp/vc-full17-engine.tap 3279 and vc-ov-red17.tap two failures. vc-ov-green17.tap 3 passes.
Browser: D:/vc/.tmp/vc-ov-browser17.json and eight PNGs. Local visible Chrome, actual student graph with synthetic fixtures, both widths, both roles, both languages. Hosted unproven.
Metrics: start=2026-12-17T16:01:00+05:30 end=2026-12-17T16:08:00+05:30 wall_min=7 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/overview-role.md and .b.md. Hosted test and score gates remain open.
