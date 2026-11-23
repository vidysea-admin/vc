# Senior engineering review, T-073 widget extras

Saved by the maker from the reviewer's hand-back on 2026-11-22. The findings and checks are the reviewer's words; the last section is the maker's.
Reviewer: a fresh `senior-software-engineer` agent (Sonnet), read-only. It read code and git only, ran no test, no typecheck, no server and no browser, and did not read qa/manifests, qa/verdicts, qa/evidence, qa/briefs or qa/checkpoints.
Commit reviewed: d88f8dde (range 9256b85a..d88f8dde, units U0 to U4). The last unit (U5: rules guard, version, README, demo) was not committed yet and is not covered. Line numbers are in `apps/widget/src/vc-widget.js` at that commit unless another file is named.

## Verdict: Warning

No breach of the six standing widget rules and no high-severity defect was found. Two medium test gaps and a few low items remain.

## Findings

1. Fix before merge, medium. Test gap for W9 and W12.
   - W9 asks for a unit test of the 12 combinations (3 themes x 2 layouts x anonymous or signed in) that mounts, sends an escalated reply, and asserts the footer, the crisis block and the welcome card. `floater.test.js` has no such unit test.
   - The 12-combination coverage lives only in `T-073 combined (real browser)` (floater.test.js:2241), which calls `t.skip` when no playwright or browser resolves (floater.test.js:1211, 1288). On a machine without a browser, the footer and the crisis block in dark and in page layout have no coverage.
   - The unit tests for dark crisis colours (floater.test.js:1801) only check CSS strings and THEME values.
   - Fix: add one DOM-driven loop over theme x layout x auth that sends an escalated reply and asserts the footer text and the crisis block. Also add the W12 storage and cookie spy across page, dark and the picture (the existing VA18 no-storage test at floater.test.js:500 covers only the default config).
   - The `T-073 rules ...` tests of WX-20 are not in this range. The reviewer assumes they are the builder's pending last unit and asks to confirm they land.
2. Later, low. Picture labels are squeezed to the node only when the text is rendered (vc-widget.js:306-313, `if (len > 0)`). On a viewport 420 px high or less the picture is `display:none`, so `getComputedTextLength` returns 0 and no `textLength` is set. There is no re-measure when the window grows, for example on rotating a phone. A wide label is then clipped by the nested svg's overflow instead of squeezed. Layout holds and nothing injects. The same path means a node with an empty text (an empty `key`, which the list accepts) gets no `textLength` attribute, so its attribute set differs slightly from a plain value (W11 "same attribute set"). Fix: call `fitPicture` again from the sheet-open path whenever a label has no `textLength`, or accept the clipping.
3. Later, low. In dark theme with the default navy partner colour, the "You" circle (`.map .you{fill:var(--c)}`, line 190) is about 1.2:1 against the dark card. The "You" text stays legible, but the circle's shape is nearly lost (a WCAG 1.4.11 concern for a graphic). Fix: give `.you` a `stroke:var(--line-2)`.
4. Later, low. In page layout the panel covers the whole host page at the maximum z-index. `.log` has no `overscroll-behavior:contain`, so a wheel or touch scroll that reaches the end of the log scrolls the covered host page behind it. This is by design for a page that fills the viewport, but a small CSS rule would stop the leak.

## Checks that held

- A. Memory picture, rules 1 to 6. The picture (vc-widget.js:225-240) builds only svg, line, circle, text, title and rect through `createElementNS`. Every attribute is a computed number or a constant; the one data-driven choice is the class "node pr", picked by comparing `f.status === "proposed"`. Fact text enters only through `textContent` of `<text>` or `<title>` (233, 235, 236). There is no href, style, `on*` or foreignObject. It is fed only by `r.body.memory.items` (line 905), filtered by the same valid-item test as the list (first 100, string `key` and `value`); `nodes` and `edges` are never read. It is capped at 8 nodes (`PICTURE_MAX`). Labels are cut to 14 characters with a surrogate-safe ellipsis, and the nested svg clips anything wider. No storage call, no external host, no `url()`. The footer and `.crisis` rules are unchanged, and no rule hides them.
- B. Config (lines 94-109). `choice()` reads `d.vcTheme` and `d.vcLayout`, trims and lower-cases them, and accepts only the allowed set. Empty, whitespace-only and missing values give the default with no warning. Unknown values and non-strings give the default plus one warning; the warning text never echoes the value, and the value never reaches the CSS. `mount()` accepts only exactly "dark", "auto" or "page". A host that sets neither attribute gets the light table and float; the light variable values match the old hex values hunk by hunk.
- C. Auto theme. A single CSS `@media (prefers-color-scheme:dark)` block on `.root[data-theme=auto]` (line 368), built from the same `THEME.dark` object. The diff adds no `matchMedia`, listener, timer or observer, so nothing can be left behind. `destroy()` is unchanged.
- D. Dark colours. The only colour literals left in the CSS are the allowed brand and accent ones, plus `rgba` shadows. `voice.js` has no colours. The placeholder (`--ph`), error, crisis, focus-within and mic all use variables or the fixed accents.
- E. Page layout. Drag, grips and the resize listener are guarded by `if (!page)` (lines 1153-1160, 1171). `shut()` and the Esc handler do nothing in page layout, and Esc is not stopped (lines 1307, 1322). `reveal(false)` opens without taking focus. The pop-out and voice toggle are untouched. The page rule beats the `max-width:480px` rule on specificity. At 360 px the panel is the viewport; `.memory` keeps `max-height:58%` and scrolls.
- F. Accessibility. The picture is one image with `role="img"` and a fixed `aria-label` that holds no fact text or number. The nested nodes are `aria-hidden` with no `tabindex`; the full list stays in the sheet as text. A proposed fact is told apart by a dashed outline, not by colour alone. There are no new controls.
- G. Regressions. The removed lines are colour-to-variable swaps and the guards above. `open()` is now `reveal(true)` with the same behaviour in float. `.fact{overflow-wrap:anywhere}` is a small change for existing installs: long unbroken words now wrap. The added `.bubble[hidden]` and `.close[hidden]` rules do nothing in float. `--ask-edge:var(--c)` resolves to the same value as before in light. No existing test line is removed or weakened.
- H. Tests. The unit tests use a fake DOM (no CSS engine); they drive the real mount and real events, and check element trees, attributes, focus counts and `stopped` flags. Colour, geometry, dasharray, the 420 px hide and the auto flip are proved by CSS-string matching in the unit tests; computed-style proof exists only in the real-browser tests, which skip without playwright. The checker tests prove they can fail (doctored CSS copies). No clause was found whose unit test would still pass with its product rule removed, except the W9 and W12 gaps in finding 1.

## Not looked at (reviewer)

Nothing was run, so the real-browser tests, the computed WCAG ratios and light parity were not verified (dark contrast was only estimated). Not read in depth: the real-browser test bodies, the demo, the README, the stub server, and `voice.js` beyond a colour search. Page layout on a real phone (the on-screen keyboard with `top:0; bottom:0` and no `dvh`) was not checked; the contract lists it as not measured. The qa manifests, verdicts, evidence, briefs and checkpoints were not read, as instructed.

## Maker's disposition (not the reviewer's words)

- Repair before the check: finding 1, unless the builder's last unit (U5) already adds a browser-free, DOM-driven test for the 12 combinations and the storage and cookie spy for the new paths. The builder names the tests either way.
- Optional in the same round, only if each costs one line and no recorded evidence has to be redone: finding 3 (a stroke on the "You" circle) and finding 4 (overscroll containment, in page layout only). Otherwise they are later items.
- Recorded as later items: finding 2 (label re-measure and the empty-key attribute set) and the phone on-screen keyboard point.

## Maker's repair record (23 Nov, after the review)
- Finding 1 (R1): repaired in c98fb9c7. The browser-free DOM loop over the 12 combinations with the storage, IndexedDB and cookie spies is `T-073 rules: all 12 theme x layout x sign-in combinations keep the standing widget rules`; the source scan is `T-073 rules: the source has no matchMedia, no url() ...`. Both can fail: a mutant that drops the helpline in page layout, and one that reads a string-built `localStorage` name, each turn the first test red (manifest, Falsify[W9] and Falsify[W12]).
- Findings 3 and 4: `.map .you` has `stroke:var(--line-2)`; page layout has `overscroll-behavior:contain` on the log (test `T-073 rules: the You circle has an edge ...`).
- Finding 2 and the phone on-screen keyboard: later items, unchanged.
