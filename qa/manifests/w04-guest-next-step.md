# Manifest — W04 guest next steps
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077 W04
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: REPAIRING
Status: REPAIRING
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5327
Round: 4 files, 1 criterion, est 8 min — context and downstream tool selection
Owners: VC engine
Executor: Codex
Executor rationale: one guest resolution path and downstream interaction tests
Base: 123a5869f8218897d792e7cd6bab31e9878610c3
Head: 7c84117f
Plan approval: vc-w04-sse 5cf5d16855340cd740cc5047bfa49d74ac2651657dc857923c1116377d8758d8. Includes earlier requested privacy, selection, tool guard and lead exclusions.
Audience/personas: guest students in English, Hindi, Hinglish on both test portals
Gates: synthetic checks only. Hosted release remains separate.
Acceptance + downstream: B2 Bare next step carries only the latest answered and cleared general question, never a previous answer or rejected topic. Protect shadow, provisional leads and final tool links. Other follow-ups and signed-in behavior unchanged.
Tests[B2]: packages/engine/tests/understand.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, packages/engine/tests/fix-12dec-r35-followup.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/guest-tool-promo.test.ts, packages/engine/tests/lead-every-answer.test.ts, packages/engine/tests/mask-followup-7dec-b.test.ts, packages/engine/tests/fix-8dec-followups.test.ts, packages/engine/tests/fix-14dec-official-exam-sources.test.ts, packages/engine/tests/grounding-stress-skip.test.ts, packages/engine/tests/pl03-guest-list-followup.test.ts, packages/engine/tests/followup-vc80-3dec.test.ts, packages/engine/tests/followup-country-7dec.test.ts, packages/engine/tests/routing-probe.test.ts — real graph with synthetic providers
Pre-check[B2]: 7c84117f `cd packages/engine && node --import tsx --test --test-concurrency=4 --test-reporter=tap tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/guest-tool-promo.test.ts tests/lead-every-answer.test.ts tests/mask-followup-7dec-b.test.ts tests/fix-8dec-followups.test.ts tests/fix-14dec-official-exam-sources.test.ts tests/grounding-stress-skip.test.ts tests/pl03-guest-list-followup.test.ts tests/followup-vc80-3dec.test.ts tests/followup-country-7dec.test.ts tests/routing-probe.test.ts` -> exit 0, 168 passed, 0 failed, 0 skipped
Typecheck: node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0
Falsify[B2]: 3 new failures reproduced on base, 3 green after fix. D:/vc/.tmp/w04-red2.tap and w04-green.tap.
Browser: baseline Germany/Ireland topic lost in both English and Hinglish. Hosted recheck pending.
Metrics: start=2026-12-17T12:35:40+05:30 end=2026-12-17T12:38:29+05:30 wall_min=3 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Cycle 0: FAIL A and B, variants, previous question guard and tool selection.
