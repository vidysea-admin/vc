# Manifest — T-077 Guest phone layout and parity
Contract: qa/contracts/partner-chatbot.md W12 W13 W14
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
dual-trigger: student-data apps/widget/src/vc-widget.js:1215
Round: 3 files, 1 criterion, est 8 min — responsive layout
Owners: VC widget
Executor: Codex
Executor rationale: guest layout boundary and signed-in regressions
Base: 2e2a0072243c9eb599ff03aff06910ec2b0ea60e
Head: 189219fc1e0aaed99bd74a68a34dffb6a6d1e05d
Plan approval: vc-geometry-plan17 4f62663369e82ac0f289501d6744d23dbde228eceb7e603633b1cf23ae0750c3
Audience/personas: Anonymous phone visitors and signed-in controls
Gates: Synthetic local pages, no external requests or account changes
Acceptance + downstream: W12 W13 W14 and T068 T073. >=312px conversation on 360x640 guest with footer inside. Keep signed-in folding, page layout, landscape, desktop, host lift, inline resize, auth, voice and all previous parity and protection assertions. Actual linked web reply with href and actual sourceless note in browser. Document observed values.
Tests[W12]: apps/widget/tests/floater.test.js, apps/widget/tests/chat-cards.test.js, apps/widget/tests/config.test.js, apps/widget/tests/hosting.test.js, apps/widget/tests/lead.test.js, apps/widget/tests/portal-journey.test.js, apps/widget/tests/programme-cards.test.js, apps/widget/tests/request.test.js, apps/widget/tests/same-site-link-text.test.js, apps/widget/tests/voice.test.js — all widget suites with real Chrome geometry and original assertions
SERIAL: Browser geometry, save card and parity in one floater suite
Pre-check[W12]: 189219fc apps/widget NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --import tsx --test --test-reporter=tap --test-concurrency=4 tests/chat-cards.test.js tests/config.test.js tests/floater.test.js tests/hosting.test.js tests/lead.test.js tests/portal-journey.test.js tests/programme-cards.test.js tests/request.test.js tests/same-site-link-text.test.js tests/voice.test.js -> exit 0, 544 passed, 0 failed, 0 skipped. TAP D:/vc/.tmp/gate-cmp17d-widget.tap
Falsify[W12]: D:/vc/.tmp/gate-cmp17b-widget.tap two regression failures. First change gate-cmp17c-widget.tap failed hidden signed-in card folding. Reverted and applied only to anonymous floating panels.
Browser: Local visible Chrome D:/vc/.tmp/vc-localmobilefinal-17-*.json and PNGs. Tall reply auto-scroll remains separate. Hosted retest pending.
Scope: All 10 widget files explicitly passed as paths per independent plan. The project suite has 319 files. This is the complete widget package only. Prior count of 1 treated the widget package as the whole project. Checker should confirm package scope and gate evidence.
Metrics: start=2026-12-17T15:10:52+05:30 end=2026-12-17T15:22:30+05:30 wall_min=12 agent_min=unavailable blocked_min=0 suite_runs=0 affected_package_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/mobile-guest-layout.md and .b.md. Test-site release and journey acceptance separate.
