# Manifest — T-077 Avoid repeated KB paragraphs while retaining claim references
Contract: qa/contracts/partner-chatbot.md W2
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
dual-trigger: student-data apps/widget/src/vc-widget.js:1725
Round: 3 files, 1 criterion, est 8 min — Avoid repeated KB paragraphs while retaining claim references
Owners: VC widget
Executor: Codex
Executor rationale: W2 shared answer and claim rendering, DOM only
Base: 70f1c15ef573a7e46058a06ad495d05c4f7a1c27
Head: c24555c5482d1ea5b3257ac9c4cbba993c062daa
Plan approval: vc-kb-claim-layout-plan17 3b9a1aceab1cb1358189d36524baa4ccb1b6003d2f305154c87704567a1aef94
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: W2. When the exact joined nonempty claim texts match the rendered message or its first paragraph with two following newlines, one shared list presents the text, keeping each claim and references. Only ok answers, no unverified or live evidence cases. Keep the remainder, original history, sources and order, styling, links and warning behavior. No API, signed-in ownership or scroll changes.
Tests[W2]: apps/widget/tests/floater.test.js tests/chat-cards.test.js tests/request.test.js — guest, signed-in and downstream response regression checks
SERIAL: widget rendering consumes KB claim data
Pre-check[W2]: c24555c5 apps/widget node --check src/vc-widget.js -> exit 0. NODE_PATH=D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules node --test --test-reporter=tap --test-concurrency=1 tests/floater.test.js tests/chat-cards.test.js tests/request.test.js -> 404 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-widget-repeat17.tap README final-newline cleanup rerun of T-073 README and T-077 answer card -> 4 passed, 0 failed.
Falsify[W2]: D:/vc/.tmp/vc-kb-widget-red17.tap: 1 failed on duplicate paragraph and 2 controls passed. First rerun 392 passed, 11 skipped (Playwright unavailable in isolated worktree), 1 failed (README Known limits heading). Restored the heading and supplied existing Playwright on NODE_PATH.
Browser: Visible local Chrome, 375 and 1366 px on both partner configurations. 16 anonymous questions with synthetic direct data through the graph and 16 signed-in fixture replies. Check latest DOM, computed style, warnings, source links, history and claim order. See D:/vc/.tmp/vc-kb-layout17.json, vc-kb-owned17.json and PNGs. Local signed-in simulation only. No hosted score.
Metrics: start=2026-12-17T20:26:00+05:30 end=2026-12-17T20:42:00+05:30 wall_min=16 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Independent verdicts: qa/verdicts/kb-claim-layout.md and .b.md. Hosted test and score gates remain open.
