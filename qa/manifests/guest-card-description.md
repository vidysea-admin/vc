# Manifest — T-077 Show a repeated guest tool description once
Contract: qa/contracts/partner-chatbot.md W1 W2 W12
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
dual-trigger: student-data apps/widget/src/vc-widget.js:1634
Round: 2 files, 1 criterion, est 8 min — one guest tool description per card
Owners: VC widget
Executor: Codex
Executor rationale: Existing widget and history consumer. No schema or service change.
Base: 17c270efda74499512b93c3d47ccff5c02c8bcbf
Head: 6cae7f1366de7ac4580777fbe7d878b7cf3c7961
Plan approval: vc-card-copy17 9ccab7877af5b46f41a762f764b6255610c8c646d19a55b7d604d2b9764a4003
Audience/personas: Guest Hindi and English speakers on both sites, signed-in controls
Gates: Local synthetic only. No external traffic.
Acceptance + downstream: Guest ToolCard purpose shown once when an entire displayed message line is identical to the label, separator and purpose. Keep title, open action, links, sign-in qualifiers, chips, history, claims and sources. Signed-in, malformed UI, partial and differing lines retain their prior behavior. Scope excludes scrolling and recommendation quality.
Tests[W1]: apps/widget/tests/chat-cards.test.js — guest exact and partial, Hindi, CRLF, source links, signed-in controls, nested controls, keyboard via Chrome
Pre-check[W1]: 6cae7f13 apps/widget NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/chat-cards.test.js tests/config.test.js tests/floater.test.js tests/hosting.test.js tests/lead.test.js tests/portal-journey.test.js tests/programme-cards.test.js tests/request.test.js tests/same-site-link-text.test.js tests/voice.test.js -> exit 0, 550 passed, 0 failed, 0 skipped. TAP D:/vc/.tmp/vc-full17-cards.tap
SERIAL: Floater geometry checks and synthetic sign-in controls. No shared database.
Evidence[W1]: In apps/widget, NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/*.test.js (paths expanded) -> 550 passed, 0 failed or skipped. D:/vc/.tmp/vc-full17-cards.tap. python contracts/verify_contracts.py -> no frozen contracts, PASS by vacuity.
Falsify[W1]: node --test --test-reporter=tap --test-name-pattern="T-077 guest cards" tests/chat-cards.test.js -> 2 failed and 1 passed before, 3 passed after, D:/vc/.tmp/vc-card-{red,green}17.tap
Browser: Visible synthetic Chrome, D:/vc/.tmp/vc-card-{baseline,compare,history}17.json and PNGs. Reply height 617 to 508 at 375, 537 to 464 at 1366. Preserved both link destinations and keyboard chip submission with intact prior answer at 360, 375 and 1366. History screenshots deliberately scrolled. No live or scroll acceptance.
Metrics: start=2026-12-17T16:53:00+05:30 end=2026-12-17T17:03:00+05:30 wall_min=10 agent_min=unavailable blocked_min=0 suite_runs=0 affected_package_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/guest-card-description.md and .b.md. Hosted test and score gates remain open.
