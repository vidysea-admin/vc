# Manifest — T-077 Guest site pricing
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
dual-trigger: student-data packages/engine/src/student/graph.ts:5166
Round: 3 files, 1 criterion, est 8 min — guest follow-ups
Owners: VC engine and API
Executor: Codex
Executor rationale: anonymous turn context and downstream API contract
Base: 2a241494826e3ee6df93023d8cb2af3b69b574dd
Head: c88e920b8e3a538c279a4749b675d9161259a966
Plan approval: vc-guest-price-plan17 b86da6198a0c4f173a85ff4b99c30f4e55d5d4286069522ee23d7d3b4c0e6a4c
Audience/personas: Both test-site guests and synthetic signed-in controls
Gates: local synthetic only, no hosted credentials or real data
Acceptance + downstream: B2 J8. Only immediately answered anonymous Vidysea overview followed by is it free, is that free, how much does it cost. Four existing pricing sources, no unsupported prices, registration, navigation, history echo, model or judge calls. Preserve tuition, unrelated or unanswered history, distress, saved, authenticated and PathLynks controls.
Tests[B2]: packages/engine/tests/batch-4dec-d.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/fix-9dec-career-library.test.ts, packages/engine/tests/understand.test.ts, packages/engine/tests/vc-self-lang-6dec.test.ts, packages/engine/tests/navigate.test.ts, packages/engine/tests/signed-in-partner-tools.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, apps/api/tests/anonymous-route.test.ts — guest replies, provider calls, privacy, signed-in controls and downstream API
SERIAL: API consumes engine, shared machine test lock
Pre-check[B2]: c88e920b packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/batch-4dec-d.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-9dec-career-library.test.ts tests/understand.test.ts tests/vc-self-lang-6dec.test.ts tests/navigate.test.ts tests/signed-in-partner-tools.test.ts tests/fix-13dec-r39-followup-safety.test.ts -> exit 0, 151 passed, 0 failed; apps/api node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/anonymous-route.test.ts also passed (55 tests); engine tsc --noEmit exit 0.
Falsify[B2]: D:/vc/.tmp/price-red17b-engine.tap and price-red17-api.tap reproduced the wrong answer. price-verified17-{engine,api}.tap after repair.
Browser: D:/vc/.tmp/vc-reopen17-vs-1280-v_j8a.json on dev, .tmp/vc-localcmp17-vidysea-dev-*.json local synthetic. Hosted retest pending.
Metrics: start=2026-12-17T14:30:59+05:30 end=2026-12-17T14:34:04+05:30 wall_min=4 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/guest-pricing.md and .b.md. Test-site release and journey acceptance separate.
