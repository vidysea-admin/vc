# Verdict: PASS
Cycle checked: 0  
Head: 4256db40  
Policy-Version: proportional-verification/2026-11-22.19

**Findings** — No blocking regression identified in T-077.

- **Scope:** Exact diff `560339c5..4256db40` changes only `vc-widget.js` and `floater.test.js`. All five supplied artifact hashes match. No existing assertion was weakened.
- **Behavior:** Guest language selection, neutral input retention, mixed-script questions, English restoration and rendered history handling pass. Authenticated Retry and read-only controls remain intact.
- **Privacy:** Language state stays local to the widget instance. No new storage, network or persistence behavior.

**Independent verification**

`node --test --test-reporter=tap --test-name-pattern="T-077 guest composer|VA18 unchanged|3 Dec reopen" tests/floater.test.js`

Result: **17 passed, 0 failed, 0 skipped**, exit 0.

- In-memory differential check against the previous widget reproduced **3/3 failures on base and 3/3 passes on head**.
- Additional synthetic probes passed for late history during an outstanding request, busy submissions, opposite-language answers, combining marks, accented Latin, 4,000/4,001-character boundaries, session writes and signed-in read-only submission prevention.
- `D:/vc/.tmp/vc-full17-composer.tap` contains 547 consecutive passing results, including all three new tests, with zero failures or skips.
- `D:/vc/.tmp/vc-composer-visible17.json` records six successful states at 375 and 1366 px. All six PNG dimensions match. Two screenshots visually inspected confirm legible, unclipped Hindi controls.

**Confidence:** High for the reviewed local behavior. Full-suite and Chrome results were verified from existing artifacts. Independent browser execution, screen-reader testing and hosted acceptance remain unproven.

No files changed. No external calls or deployment.
