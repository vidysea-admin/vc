Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Product SHA: `6cae7f1366de7ac4580777fbe7d878b7cf3c7961`  
Base: `17c270efda74499512b93c3d47ccff5c02c8bcbf`  
Checker: `vc-card-c0-17-b` · Tier L

**Acceptance evidence**

- `git diff 17c270ef..6cae7f13 -- apps/widget` — two files changed. Supplied SHA-256 hashes matched. Final HEAD unchanged.
- `node --test --test-reporter=tap tests/chat-cards.test.js tests/same-site-link-text.test.js` — **41 passed, 0 failed, 0 skipped**.
- `node -` with an in-memory synthetic fixture — **12/12 probes passed**, covering nested cards, exact lines, whitespace, qualifiers, URL treatment, proxy guests, signed-in replies, claims, sources, chip submission, history and storage.
- `git show 17c270ef:apps/widget/src/vc-widget.js` with an in-memory differential probe — exact card description count changed from 1 to 0 while the answer retained its description. Qualified card, sign-in link, restored history, follow-up request, link destinations and storage behavior remained unchanged.

**Falsification[W1]** — inspected `vc-card-red17.tap` and `vc-card-green17.tap`. Two original assertion failures became three passing tests. Independent baseline comparison confirmed the behavioral change.

**Package and visual evidence** — inspected `vc-full17-cards.tap`, confirming 550 passing tests with zero failures or skips. Reviewed all seven supplied screenshots and three JSON records. Both tool destinations survived. Reply height decreased from 617 to 508 px at 375 px width and 537 to 464 px at 1366 px width.

**Failures:** None within T-077 scope.  
**Remaining:** None for the requested local check. Browser evidence was supplied and inspected. No independent live browser, hosted backend, scrolling or recommendation-quality acceptance claimed. No files changed.

Metrics: start=2026-12-17T17:04:03+05:30 end=2026-12-17T17:06:40+05:30 wall_min=2.62 agent_min=unavailable blocked_min=0 suite_runs=0 affected_package_runs=1 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=10 check_min=2.62 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=157 mutants=0 defects_unit=0 defects_6c=0
