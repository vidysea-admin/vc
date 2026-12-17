# Manifest — T-077 Official tuition and living budgets after empty retrieval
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
dual-trigger: student-data packages/engine/src/student/graph.ts:5404
Round: 2 files, 1 criterion, est 8 min — Official tuition and living budgets after empty retrieval
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: 6e9e178eb9b7a8a7aad228e7ee6cf29f143a2f0e
Head: 8b150f17a4c5e21d3b710b951918daac5516dda8
Plan approval: vc-study-budget-plan17 da5d4d282b8330cefca16565d70d7bf1e34311dec25bc7edf561ac87632727b5
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 and B24. Guest study budget for Ireland masters and Netherlands studies on both test sites after unsourced English guidance only. Require current general verdict and exact immediate answered general context for follow-ups. Keep the original sourced answer and safety processing. Preserve accounting, no stale chips or duplicated living funds. Education in Ireland lists historical 2025/26 non-EU tuition by field. Trinity College Dublin publishes annual postgraduate living costs excluding tuition. Study in NL gives non-EU/EEA tuition by level and average monthly living costs. Four official pages verified 17 Dec 2026.
Tests[B2]: packages/engine/tests/understand.test.ts, apps/api/tests/anonymous-route.test.ts, apps/api/tests/anonymous-lead-sse.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Initial check: 85061174 in packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/*.test.ts evals/*.test.ts (190 paths expanded) -> 3945 passed 46 existing skips 0 failed. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. In apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed 0 failed. D:/vc/.tmp/vc-budget-{engine,api}17.tap. python contracts/verify_contracts.py -> PASS by vacuity.
Falsify[B2]: packages/engine node --import tsx --test --test-reporter=tap --test-name-pattern="Study budget" tests/understand.test.ts -> 3 failed 1 passed. One new assertion originally required an invitation on every turn. Corrected to assert existing first-turn-only rule at graph.ts:5247. Now 4 passed. D:/vc/.tmp/vc-budget-{red,green,checked}17.tap
Browser: D:/vc/.tmp/vc-cost-vis17.json and PNGs. Local visible Chrome with real widget and graph, synthetic judge, no_source screen, empty KB and mock answers. Four cost responses at 375 and 1366 px showed both references. Initial Dutch overview had no sourced answer. Hosted behavior unproven. See vc-cost-reveal17.json for measured offsets and manually scrolled captures. Initial answer visibility is still open.
Metrics: start=2026-12-17T17:12:00+05:30 end=2026-12-17T18:20:47+05:30 wall_min=69 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair 1: Both checkers found the destination-only continuation lost the budget on both guest sites. Verify both the resolved destination and the immediately preceding unmasked general study question. Filtered numeric guidance on an empty successful KB query defers its count until the official reply. Preserve failed search and declined routes.
Cycle 1 check: f4a152a3 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/reply-shape.test.ts tests/fix-10dec-vyg037-ireland-living.test.ts tests/fix-10dec-northern-ireland-uk.test.ts tests/fix-10dec-plg070-two-place-cost.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/lk5.test.ts tests/guest-tool-promo.test.ts tests/judge-fallback-8dec.test.ts tests/fu-resolver-00050.test.ts tests/fix-10dec-plg072-scholarship-pages.test.ts -> 243 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-budget-c1{engine,api}17.tap
Falsification and Chrome C1: D:/vc/.tmp/vc-budget-c1red17.tap two failures. vc-budget-c1green17.tap one remaining failure. vc-budget-c1result17.tap all passed, then expanded to include KB outage and decline. vc-cost-c117.json and 8 screenshots, 4 of 4 follow-ups showed both official sources, zero invented prices. Opening visibility failed at both sizes.
Repair 2: Extended degree phrasing for general enquiries. Require the same privacy checks and filter unverified euro prices in unsourced guest guidance, even on a failed search. A prior question masked by the privacy filter remains ineligible.
Pre-check[B2]: 8b150f17 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/understand.test.ts tests/fix-10dec-plg063-australia-cost.test.ts tests/reply-shape.test.ts tests/fix-10dec-vyg037-ireland-living.test.ts tests/fix-10dec-northern-ireland-uk.test.ts tests/fix-10dec-plg070-two-place-cost.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-8dec-followups.test.ts tests/lk5.test.ts tests/guest-tool-promo.test.ts tests/judge-fallback-8dec.test.ts tests/fu-resolver-00050.test.ts tests/fix-10dec-plg072-scholarship-pages.test.ts -> 248 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-budget-c2{engine,api}17.tap
C2 regression and Chrome: vc-budget-c2red17.tap 2 failures. Six passed with one remaining on a masked destination. Covered both protected and unmasked contexts. vc-cost-c217.json and 8 PNGs. Four rendered follow-ups showed both official sources with no fabricated price. All four needed manual scrolling. python contracts/verify_contracts.py PASS by vacuity. tick.mjs --policy-check drift=0.
HUMAN_GATE: Both independent checks failed at cycle 2. Unsupported currency suffixes, adjacent EUR and the word price can still leak fabricated tuition. Keep off traffic. See qa/verdicts/study-budget.c2.a.md and .c2.b.md. Resume decision requested from Umesh.
