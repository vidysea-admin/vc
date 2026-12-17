# Manifest — T-077 Country-specific data analyst pay guidance
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 2
Resumes: 0
Phase: FEATURE_READY
Status: STALLED
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5455
Round: 2 files, 1 criterion, est 8 min — Country-specific data analyst pay guidance
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: 585109f36a0c408c9acde3d79368ff8ddfa35cc7
Head: 0d71572d8d8687e7c469548fa6b769536ce783da
Plan approval: vc-analyst-pay-plan17 9e1e8c859514b412439287a38c2abf35a181ed35c3e8e28fdfe4130d6c2b2a4e
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 B24 T-17 v_j7a. English guest direct analyst pay for Germany and India and a country-only switch based only on the immediate unmasked, answered, original general question. Keep the job in KB queries. Empty successful search plus surviving valid model-only guidance can receive a dated linked benchmark. No personal, employer, seniority, city, compound, dated or specific asks. Preserve error, safety, affirmative sources, declined, signed-in and counting paths. No claim on other markets, earnings comparisons, live outcomes or scrolling.
Tests[B2]: packages/engine/tests/understand.test.ts, apps/api/tests/anonymous-route.test.ts, apps/api/tests/anonymous-lead-sse.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Initial check: e083bcb8 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/fix-10dec-077-web-range-label.test.ts tests/reply-shape.test.ts tests/fix-10dec-vyg037-ireland-living.test.ts tests/fix-10dec-northern-ireland-uk.test.ts tests/fix-10dec-plg070-two-place-cost.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/lk5.test.ts tests/guest-tool-promo.test.ts tests/judge-fallback-8dec.test.ts tests/fu-resolver-00050.test.ts tests/fix-10dec-plg072-scholarship-pages.test.ts -> 266 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-pay-c0{engine,api}17.tap.
Falsify[B2]: vc-pay-red17.tap got model_knowledge rather than web. vc-pay-first17.tap captured the privacy floor masking a plural query. The masked case stays excluded. vc-pay-focus17.tap 3 passed.
Browser: D:/vc/.tmp/vc-pay17.json plus 8 PNGs. Both 375 and 1366 px at both partner configurations in local visible Chrome with real widget and graph and synthetic judge, no-source screening, empty KB and model. All 4 second turns queried salary of a data analyst in India and showed the India link and annual average. Prior turn showed German monthly pay and agency link. Manually scrolled, opening still above view. No hosted acceptance.
Metrics: start=2026-12-17T18:53:00+05:30 end=2026-12-17T19:33:46+05:30 wall_min=41 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair 1: Both independent checks found bare countries lost the occupation. A rejected latest turn also let a stale topic reach retrieval. Test the KB query. The country-only parser checks the immediately preceding question strictly when the general resolver requires no context. Never retry a rejected topic. Keep legitimate specific roles.
Cycle 1 check: 13ee5992 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/fu-resolver-00050.test.ts -> 81 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-pay-final{engine,api}17.tap
Falsification C1: vc-pay-switchred17.tap 2 failed. vc-pay-switchok17.tap 3 passed. vc-pay-seniorred17.tap exposed a valid specific role initially over-filtered. An earlier run of eleven engine files returned 225 of 226 as the legacy resolver dropped seniority. Its rerun returned 226 passes while further work was in progress. Only use the final targeted command above for this SHA. vc-pay-rolefinal17.tap 3 passed including both senior and junior bare and cued switches, preserving the job but excluding the main benchmark. vc-pay-final17.json and 8 visible Chrome captures. Four bare/preposition-only second turns reached the India analyst salary search with the linked annual average. Initial visibility failed. Only local behavior checked.
Repair 2: Pre-filter relevant context at the original question stage before topic extraction loses the verb. Use a single grammar with optional seniority qualifier for full and abbreviated questions. Never attach a general benchmark when seniority was supplied. Require unchanged original general questions and the most recent answered context only.
Pre-check[B2]: 0d71572d packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/fu-resolver-00050.test.ts -> 81 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-pay-c2{engine,api}17.tap
Falsification C2: vc-pay-c2red17.tap 1 failed, vc-pay-c2ok17.tap 3 passed. vc-pay-c217.json and 8 visible local Chrome captures show country-only switches kept analyst salary in retrieval. The opening still required scrolling. No production, release or grade claim.
HUMAN_GATE: Cycle 2 A PASS, B FAIL. Partially masked older salary question can still supply a stale topic after rejection of the latest turn. Do not release. See qa/verdicts/analyst-pay.c2.a.md and .c2.b.md. Owner recovery requested.
