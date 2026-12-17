# Manifest — T-077 Guest scholarship answers and plain-text lists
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
dual-trigger: student-data packages/engine/src/student/graph.ts:5507
Round: 3 files, 1 criterion, est 8 min — Guest scholarship answers and plain-text lists
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: decdd52d3a5025fac587fd075ef109bde4ebabd1
Head: ffb0dbff907f56452f2b25f2654f089806667a0b
Plan approval: vc-scholarship-ie-plan17 52d2da1d4b93fee123770e24f10494e30ad04feb32b84e096da8cd71856fc8d7 and vc-plain-list-plan17 763040cc7aa12e4d71ee247d99d528ae1726d544f210a53fecc755d9b2de44b5
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 B24 T-14 (v_j4b) T-16 (v_j6b). After empty retrieval, give the 17 Dec 2026 HEA and UCD guidance with unique links for standalone general questions on Ireland scholarships for Indian students, on both guest sites only. Preserve signed-in, safety, sourced responses, counts and other intents. For guest prose only, convert isolated two or three single-column plain word rows to bullets. Preserve content, sources, chips, actions and context. Exclude ambiguous blocks, stress and crisis. No full feature, release, budget or scroll claim.
Tests[B2]: packages/engine/tests/fix-10dec-plg072-scholarship-pages.test.ts, packages/engine/tests/reply-shape.test.ts, apps/api/tests/anonymous-route.test.ts, apps/api/tests/anonymous-lead-sse.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Pre-check[B2]: ffb0dbff packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/fix-10dec-plg063-australia-cost.test.ts tests/reply-shape.test.ts tests/fix-10dec-vyg037-ireland-living.test.ts tests/fix-10dec-northern-ireland-uk.test.ts tests/fix-10dec-plg070-two-place-cost.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/lk5.test.ts tests/guest-tool-promo.test.ts tests/judge-fallback-8dec.test.ts tests/fu-resolver-00050.test.ts tests/fix-10dec-plg072-scholarship-pages.test.ts -> 257 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-guide-clean{engine,api}17.tap.
Validation: python contracts/verify_contracts.py -> PASS by vacuity. tick.mjs --policy-check -> drift=0.
Falsify[B2]: D:/vc/.tmp/vc-guide-red17.tap 5 failed. vc-guide-green17.tap 2 failed. vc-guide-fixed17.tap 8 passed after also handling a discarded model answer. Screen outage already gives two internal tools. Check exact pre-existing links and no external award. vc-guide-verdictred17.tap site_help got deadlines until the original verdict check.
Browser: D:/vc/.tmp/vc-scholar-clean17.json + vc-list-hi17.json, synthetic screen and mock provider in visible Chrome on local widget plus engine at 375 and 1366 px. Four answers with all three links. Hindi lists survived all four follow-ups and did not add controls. Deliberate scroll for captures. Hosted checks still open.
Metrics: start=2026-12-17T18:28:00+05:30 end=2026-12-17T18:42:00+05:30 wall_min=14 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/guest-scholarship-lists.md and .b.md. Hosted test and score gates remain open.
