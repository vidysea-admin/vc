# Manifest — T-077 Guest composer language
Contract: qa/contracts/partner-chatbot.md W1 W12 W14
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
dual-trigger: student-data apps/widget/src/vc-widget.js:1592
Round: 2 files, 1 criterion, est 8 min — guest controls
Owners: VC widget
Executor: Codex
Executor rationale: Existing widget and history consumer. No schema or service change.
Base: 560339c5bd22424515a790c8513ec518039b4bbc
Head: 4256db407610fc094db490dedf6cdd2d28a8e939
Plan approval: vc-guest-composer-plan17 5797c35172291050d6f9500069e46af12cc407b1af7d352fb5c02f8aa60cc16c
Audience/personas: Guest Hindi and English speakers on both sites, signed-in controls
Gates: Local synthetic only. No external traffic.
Acceptance + downstream: W1 W12 W14. Guests see input placeholder, accessible label and Send in Hindi on Hindi pages and following an accepted Devanagari question. Neutral questions retain language. Latin changes back. Rendered history only. Ignore escalated and late history, overlong input and answer language. Preserve authenticated Retry and read-only. No other product surfaces or new storage. No existing test removed or weakened.
Tests[W1]: apps/widget/tests/floater.test.js — guest live, restore, race, translated controls and signed-in Retry with original tests
Pre-check[W1]: 4256db40 apps/widget NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/chat-cards.test.js tests/config.test.js tests/floater.test.js tests/hosting.test.js tests/lead.test.js tests/portal-journey.test.js tests/programme-cards.test.js tests/request.test.js tests/same-site-link-text.test.js tests/voice.test.js -> exit 0, 547 passed, 0 failed, 0 skipped. TAP D:/vc/.tmp/vc-full17-composer.tap
SERIAL: Floater geometry checks and synthetic sign-in controls. No shared database.
Evidence[W1]: In apps/widget, NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/*.test.js (paths expanded) -> 547 passed, 0 failed or skipped. D:/vc/.tmp/vc-full17-composer.tap. python contracts/verify_contracts.py -> no frozen contracts, PASS by vacuity.
Falsify[W1]: node --test --test-reporter=tap --test-name-pattern="T-077 guest composer" tests/floater.test.js -> 0/3 before and 3/3 after, D:/vc/.tmp/vc-composer-{red,green}17.tap
Browser: Local visible Chrome, D:/vc/.tmp/vc-composer-visible17.json and six PNGs, 375 & 1366. Both controls tagged, no button clipping. No hosted acceptance.
Metrics: start=2026-12-17T15:48:00+05:30 end=2026-12-17T15:59:00+05:30 wall_min=11 agent_min=unavailable blocked_min=0 suite_runs=0 affected_package_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/guest-composer.md and .b.md. Hosted test and score gates remain open.
