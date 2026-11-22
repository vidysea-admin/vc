# Senior review: widget-stitch-layout (T-068), fix cycle 1

Reviewed: `git diff 443cb6b6 17b70507 -- apps` (three files under apps/widget). Reviewer: senior-software-engineer agent, fresh context, read-only. Returned 2026-11-22, about 02:35 IST. Bundle a2a52317. The reviewer changed nothing and ran only `node --test apps/widget/tests/floater.test.js` once (50 real-browser measurements, 25.3 s, 0 skipped).

Held outside the worktree until the repair checker (cycle 1) returns, so the checker stays blind to it. Copy to `qa/evidence/` afterwards.

VERDICT: Warning

## CSS (apps/widget/src/vc-widget.js:424-426)
- Viewports taller than 420 px: none found. The new rule is only `@media (max-height:420px)`; the `.sessions` and `.memory` rules sit inside that block too. 360x640 and 1280x800 are unaffected. The test at 360x640 confirms the conversation still meets the 312 px floor.
- Cascade and specificity: none found. Every selector in the block has the same specificity as the base rule it overrides and comes later.
  - `.head` (line 337): the narrow rule `.head.full` only sets `padding-left`.
  - `form` (line 387): the voice rule `.panel[data-mode=voice] form` only sets padding, border and background, so the new `margin` does not clash.
  - `.sessions[hidden]` (line 407) has higher specificity, so a hidden sheet stays hidden despite the new `overflow-y`.
  - `.log`, `.status`, `.foot`: no conflicting overrides.
  - The resize grip is positioned absolutely and not affected. The 28 px foot side padding is kept.
- Wide short viewports (landscape phone, short desktop window): nothing wrong. Panel width is untouched; only vertical padding and margins shrink; the panel height rule (`100dvh - 100px`) is not changed.
- `.memory{min-height:0}` (line 426) repeats line 412. Harmless dead rule (can wait).
- The comment says "the keyboard up". Current Chrome Android and iOS do not shrink the layout viewport when the keyboard opens, so this media query will not fire for that case. Comment claim only (can wait).

## The new test (apps/widget/tests/floater.test.js:1201-1271)
- What it asserts is correct for the claim: it measures the text-line rectangles of the helpline against the panel's inner box and the window height, hit-tests five points per line (catches a cover), checks that "14416" and "112" are present and that the form is inside the panel. An empty rectangle list gives `Infinity` and a failing check; a missing node throws. A broken layout cannot pass silently.
- Not sufficient for "composer inside": only the form box is measured, not the textarea, Send or the mic. The conversation height is never asserted at short sizes (at 360x300 with a sheet open the log can be about 0 px and the test still passes; the README discloses this). The pending "Should I remember this?" card (`.asks`, inside `.memory`) is not exercised.
- Browser cleanup: mostly fine. `browser.close()` is in a `finally` that covers the loop. Gap at line 1213: `readFileSync(SRC)` and the `inPage` setup run after launch and before the `try`; a throw there would leak the Chrome process and hang `node --test`. Very unlikely (can wait).
- Skip versus measure: it skips only when `require("playwright")` or both launches fail. If playwright resolves and Chrome launches, every case is measured. A broken Chrome install on a machine that has playwright skips quietly rather than fails; by design, stated in the skip message.
- Playwright resolution: resolves here at `d:\node_modules\playwright`, outside the repo and in no `package.json`. Elsewhere, including CI, the test skips with a reason. Safe, but the guard has no effect where nobody has the package. Fine as a local gate; do not count it as CI coverage.
- Run time: adds 25 s to `floater.test.js`. Acceptable.
- Network: none found. `mount` gets a fake `fetch`; the voice script loader sits in `init`, not `mount`; the page is built with `setContent` and an inline script; the key-mode turn URL is never fetched.
- Flakiness (can wait): system font stack, so wrapping differs by OS; the 360x300 case is exactly the README's claimed limit with almost no margin (on Linux fonts the footer could wrap wider and fail); the `logAtPhone >= 312` floor has about 35 px margin on this machine only; a fixed 300 ms sleep; `addInitScript(() => { window.__vcWidgetMounted = true; })` (line 1257) is never read (dead code).

## README (apps/widget/README.md:47)
Fix before merge: the sentence says it was "Measured in a real browser at 320, 360, 400 and 480 px wide" and that "the helpline holds from 300 px upward". The test measures neither fully.
- 320 px wide is not in the test (sizes are 360, 400 and 480 only). 320 is the narrowest width with the longest wrapped footer.
- 300 px high is tested only at 360 wide. At 400 and 480 the lowest height is 320.
- Heights between 420 and 640 are sampled at 360 wide only (345, 400, 640; 421 and 500 are not tested).
- The pending-memory card state is not measured.
- "composer padding tighten" is slightly off: the CSS changes the form margin (`form{margin:2px 8px 4px}`), not its padding.
- Fix: either add 320 wide, 300 high at 400/480, and one 421-500 high case to the test, or reword the sentence to list what the test covers.

## Widget rules and package files
textContent only, no storage, no network, source links, helpline wording, no web font/stylesheet/CDN, no new dependency: all hold. `playwright` is `require`d without being declared anywhere (see resolution point).

## Ranked findings
1. Fix before merge: README.md:47 claims 320 px wide and 300 px high at every width, which the test does not measure.
2. Can wait: the test is blind to the pending-memory card and to the textarea and Send positions.
3. Can wait: font-dependent margins on other OSes, at 360x300 and the 312 floor.
4. Can wait: setup between launch and `try` at line 1213, unused init script at line 1257, redundant `.memory{min-height:0}`, the "keyboard up" comment.
