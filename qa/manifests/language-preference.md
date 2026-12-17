# Manifest — T-077 English preference in a study comparison
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 2
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5342
Round: 2 files, 1 criterion, est 8 min — English preference in a study comparison
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: 2b615ef251ed23577c5169d9741f422b5e3d6b98
Head: 440b37fc2b16619883a1dcd47122a84680efcb8c
Plan approval: vc-vs-language-choice17 85e3ccad106a7d1ca45ebe88f1b99b279b622178a417dfd278dfe5b00cbbd3e0
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: Vidysea dev guest only. Strict, answered adjacent comparison of Germany and Ireland plus English-speaking preference, then a bare next step. Keep both, reason from preference, give a distinct action and verified official links, suppress unrelated tools. Preserve crisis priority and privacy. Do not pass older user text or answer content to model, except the isolated privacy check on exact closed questions. Only the approved fields. Original judge must be general. All other behavior unchanged. Source evidence Education in Ireland Why study in Ireland and DAAD The Right Degree Programme reviewed on 17 December.
Tests[B2]: packages/engine/tests/signed-in-site-overview-3dec.test.ts, packages/engine/tests/signed-in-partner-tools.test.ts, packages/engine/tests/navigate.test.ts, packages/engine/tests/guest-tool-promo.test.ts, packages/engine/tests/batch-4dec-d.test.ts, packages/engine/tests/retest-3dec-hindi-tools.test.ts, packages/engine/tests/fix-13dec-r38-followup-site-help.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, packages/engine/tests/understand.test.ts, packages/engine/tests/lk5.test.ts, packages/engine/tests/batch-6dec-b21.test.ts, packages/engine/tests/mask-followup-7dec-b.test.ts, packages/engine/tests/fix-10dec-possessor-name-leak.test.ts, packages/engine/tests/fix-10dec-hi-subject-mask.test.ts, packages/engine/tests/judge-fallback-8dec.test.ts, apps/api/tests/anonymous-route.test.ts, apps/api/tests/anonymous-lead-sse.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Pre-check[B2]: 440b37fc packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/signed-in-site-overview-3dec.test.ts tests/signed-in-partner-tools.test.ts tests/navigate.test.ts tests/guest-tool-promo.test.ts tests/batch-4dec-d.test.ts tests/retest-3dec-hindi-tools.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/understand.test.ts tests/lk5.test.ts tests/batch-6dec-b21.test.ts tests/mask-followup-7dec-b.test.ts tests/fix-10dec-possessor-name-leak.test.ts tests/fix-10dec-hi-subject-mask.test.ts tests/judge-fallback-8dec.test.ts -> exit 0, 264 passed, 0 failed or skipped. apps/api node --import tsx --test --test-reporter=tap tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> exit 0, 60 passed. Engine tsc --noEmit clean. D:/vc/.tmp/vc-language-c2-{engine,api}17.tap
Falsify[B2]: D:/vc/.tmp/vc-lang-red2-17.tap reproduced failure. vc-lang-green17.tap 2 passes.
Browser: D:/vc/.tmp/vc-language-safe17.json and six PNGs. Visible Chrome with local student graph, synthetic judge and KB, both widths and exact-input checks. The earlier attempt failed due to extra characters at desktop. Hosted unproven.
Metrics: start=2026-12-17T16:15:00+05:30 end=2026-12-17T16:34:00+05:30 wall_min=19 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair: recheck no_source and always-on anonymous screens across clear, critical and unavailable verdicts on both turns. After four failures, eight focused checks now pass. D:/vc/.tmp/vc-lang-screen-{red,green}17.tap. Original cycle verdicts preserved.
Repair 2: exactly one outcome for both anonymous screen modes. Outage no_answer, positive crisis, clear answered. Two failures then eight passes D:/vc/.tmp/vc-lang-counter-{red,green}17.tap. Browser evidence from C1 covers unchanged clear branches.
Independent verdicts: qa/verdicts/language-preference.md and .b.md. Hosted test and score gates remain open.
