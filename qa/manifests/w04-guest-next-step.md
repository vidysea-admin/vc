# Manifest — W04 guest next steps
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077 W04
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 2
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5327
Round: 5 files, 1 criterion, est 8 min — context and downstream tool selection
Owners: VC engine
Executor: Codex
Executor rationale: one guest resolution path and downstream interaction tests
Base: 123a5869f8218897d792e7cd6bab31e9878610c3
Head: 2a786204
Plan approval: C2 OPUS review 27e13dc1ccde0039300763ac3a1b4cf6d21993e053f7822409a3c3ef6f12713b. repair vc-w04-repair-c1 34405efbf4d7edcd3080ceba316f98757208fa5864487f3bd7e77f928c256a8f. Original: vc-w04-sse 5cf5d16855340cd740cc5047bfa49d74ac2651657dc857923c1116377d8758d8. Includes earlier requested privacy, selection, tool guard and lead exclusions.
Audience/personas: guest students in English, Hindi, Hinglish on both test portals
Gates: synthetic checks only. Hosted release remains separate.
Acceptance + downstream: B2 Bare next step carries only the latest answered and cleared general question, never a previous answer or rejected topic. Protect shadow, provisional leads and final tool links. Other follow-ups and signed-in behavior unchanged.
Tests[B2]: packages/engine/tests/understand.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, packages/engine/tests/fix-12dec-r35-followup.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/guest-tool-promo.test.ts, packages/engine/tests/lead-every-answer.test.ts, packages/engine/tests/mask-followup-7dec-b.test.ts, packages/engine/tests/fix-8dec-followups.test.ts, packages/engine/tests/fix-14dec-official-exam-sources.test.ts, packages/engine/tests/grounding-stress-skip.test.ts, packages/engine/tests/pl03-guest-list-followup.test.ts, packages/engine/tests/followup-vc80-3dec.test.ts, packages/engine/tests/followup-country-7dec.test.ts, packages/engine/tests/routing-probe.test.ts, packages/engine/tests/student-classify.test.ts, packages/engine/tests/tool-catalog.test.ts, packages/engine/tests/fu-tool-topic-3dec.test.ts, packages/engine/tests/pl-tools-6dec.test.ts, packages/engine/tests/retest-3dec-hindi-tools.test.ts, packages/engine/tests/fix-8dec-official-amounts.test.ts, packages/engine/tests/fix-10dec-plg069-nz-official.test.ts — real graph with synthetic providers
Pre-check[B2]: 2a786204 `cd packages/engine && node --import tsx --test --test-concurrency=4 --test-reporter=tap tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-12dec-r35-followup.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/guest-tool-promo.test.ts tests/lead-every-answer.test.ts tests/mask-followup-7dec-b.test.ts tests/fix-8dec-followups.test.ts tests/fix-14dec-official-exam-sources.test.ts tests/grounding-stress-skip.test.ts tests/pl03-guest-list-followup.test.ts tests/followup-vc80-3dec.test.ts tests/followup-country-7dec.test.ts tests/routing-probe.test.ts tests/student-classify.test.ts tests/tool-catalog.test.ts tests/fu-tool-topic-3dec.test.ts tests/pl-tools-6dec.test.ts tests/retest-3dec-hindi-tools.test.ts tests/fix-8dec-official-amounts.test.ts tests/fix-10dec-plg069-nz-official.test.ts` -> exit 0, 337 passed, 0 failed, 0 skipped
Typecheck: node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0
Falsify[B2]: Initial 3 red then green. Cycle 1, two more failing cases reproduced on 7c84117f, then all four green. C2 new forms 2 red then 4 green in 337. D:/vc/.tmp/w04-c2red.tap and w04-c2green.tap. D:/vc/.tmp/w04-repair-red.tap and w04-repair-green.tap.
Browser: baseline Germany/Ireland topic lost in both English and Hinglish. Hosted recheck pending.
Metrics: start=2026-12-17T12:35:40+05:30 end=2026-12-17T12:55:10+05:30 wall_min=20 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Prior: 3fac1519 cycle 0 dual FAIL. Repair includes tool-catalog recognition and named topic questions. Current proof bound to 2a786204.
Cycle 1 evidence: 6ada2dbd. C2 repair dc81006d tested together with APS work at 2a786204.
Both checkers PASS cycle 2. See qa/verdicts/w04-guest-next-step.md and w04-guest-next-step.b.md.
