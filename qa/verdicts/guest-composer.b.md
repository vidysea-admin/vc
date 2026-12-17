# Verdict: PASS

Cycle checked: 0  
Head: 4256db40  
Policy-Version: proportional-verification/2026-11-22.19

**Independent checks**

- `git diff --check 560339c5..4256db40` passed. Two files changed, 84 insertions and 2 deletions. All five supplied artifact hashes matched. No existing assertions weakened.
- `node --test --test-reporter=tap --test-name-pattern="T-077 guest composer|VA18 unchanged|3 Dec reopen" tests/floater.test.js` passed **17/17**.
- Independent synthetic probes passed for mixed scripts, neutral marks, 4,000/4,001-character boundaries, opposite-language answers, busy submissions, late history during an outstanding reply, and signed-in read-only chats on both sites. No additional storage writes observed.
- Saved `vc-full17-composer.tap` verified **547/547**, zero failures or skips. Saved red/green evidence verified 0/3 → 3/3.
- All six `vc-composer-visible17.json` observations passed at 375 and 1366 px. Spot-checked two screenshots visually.

**Findings**

No blocking regression identified. Guest language remains mount-local. History guards precede language changes (`vc-widget.js:1584–1603`), and authenticated submission bypasses guest detection (`:3982–3988`). Existing tab-storage exceptions remain unchanged. No new persistence, transport, or pop-out changes.

**Confidence:** High for the reviewed local scope. Full-suite and Chrome results were inspected from saved evidence. Independent browser execution, screen-reader testing, hosted acceptance and production behavior remain unverified.
