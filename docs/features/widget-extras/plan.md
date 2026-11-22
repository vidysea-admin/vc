# Plan — widget-extras (DRAFT, 2026-11-22)

**Intent:** `intent.md` · **Spec:** `spec.md` (WX-1 to WX-21) · Task: T-073 · Branch: `wave/widget-extras` (from `integrate/vc-22nov`, `9256b85a`).
Status: draft for the plan gate. This unit changes the widget only. Each unit below writes its tests first and shows them red before the code.

## Files
**Edit in place (the builder may touch these and nothing else):**
- `apps/widget/src/vc-widget.js` — the only product file. No new file.
- `apps/widget/package.json` — `version` to `1.3.0`.
- `apps/widget/README.md` — v1.3.0 section and known limits.
- `apps/widget/demo.html` — the `layout`, `theme`, `auth`, `facts` query switches and the page-layout link.
- `apps/widget/tests/stub-server.js` — signed-in routes with made-up facts (demo and real-browser tests only).
- `apps/widget/tests/config.test.js`, `floater.test.js`, `request.test.js` (only if a source-scan pin needs the new code listed; its rules do not loosen) — new tests, and the one version test changed (WX-21).

**Never change (a diff touching any of these fails the unit):**
- `apps/api/`, `packages/`, `mcp/`, `apps/web/`
- `apps/widget/src/voice.js` (it has no colour or style code, so no theme hook is needed; if the builder finds one is, stop and report)
- `qa/contracts/`, `qa/QUEUE.md`, `qa/issues.jsonl`, `docs/DECISIONS.md`, `ARCHITECTURE.md`, `TASKS.md`, `.claude/`, any `.env`
- the pop-out code: `popoutUrl` (`vc-widget.js:126-137`), the pop lines (`:534-538`) and the pop click handler (`:1086-1089`). Check: `git diff -U0 9256b85a -- apps/widget/src/vc-widget.js` shows no hunk in those ranges (line numbers shift; match by content).

**No new test file** unless the builder shows `floater.test.js` is unworkable; new tests go next to the ones they extend. If a real-browser helper is needed, reuse the T-068 footer-geometry helper in `floater.test.js` (`:1205-1271`).

## Verify commands
Tests run only through the lock, from `apps/widget`, each under `timeout`:
```
bash D:/vc/scripts/vc-testlock.sh timeout 600 node --test tests/config.test.js
bash D:/vc/scripts/vc-testlock.sh timeout 900 node --test tests/floater.test.js
bash D:/vc/scripts/vc-testlock.sh timeout 600 node --test tests/request.test.js tests/hosting.test.js tests/voice.test.js
bash D:/vc/scripts/vc-testlock.sh timeout 1200 npm test
```
Name one test with `--test-name-pattern "T-073"`. The lock may be busy: wait, do not give up (a long wait is normal). The builder reports the pass, fail and SKIP counts from the last full run and the skip reason of each skipped real-browser test. A skip proves nothing (spec, Proof).

## Build units
Order: U0, U1, U2, U3, U4, U5. U1 to U4 edit the same file, so they run one after another with one owner. The tests of one unit are written, run and seen red first.

### U0. Baseline (no product change)
- Run the full suite once and record the counts (146 passing after T-068; check against this).
- Capture the v1.2.0 computed colours: with the unchanged file, in a real browser, record at least 40 (element, property) pairs across 30 elements (panel, `.bot`, `.me`, `.typing`, `.foot`, `.help`, `.sessions`, `.facts`, `.fact`, `.ask`, `.err`, `.crisis`, `.flag`, `.note`, `.chip`, `a.chip`, `.used .chip`, `.claims`, `.lbl`, `.status`, `.mic`, `.wt`, inputs and buttons) into the table the "light parity" test freezes. These are the only figures that decide "the light look did not move".
- Capture `THEME.light`'s expected hex values from the v1.2.0 CSS text (spec WX-4 table).
- Evidence: the counts and the captured table, in the manifest.

### U1. Config and colour variables (WX-1 to WX-4, WX-5 values)
Tests first (`config.test.js`, `floater.test.js`):
- "T-073 config: data-vc-theme is light, dark or auto; anything else is light with a warning" (hostile list in spec WX-1).
- "T-073 config: data-vc-layout is float or page; anything else is float with a warning" (spec WX-2).
- "T-073 mount: an older caller's config (no theme, no layout) or an unknown one gets light and float".
- "T-073 theme tokens: no colour literal sits outside the variable blocks except the fixed brand colours" (with its doctored-copy hostile cases).
- "T-073 theme tokens: the light block holds exactly the v1.2.0 colours".
- "T-073 theme dark: every text pair is 4.5:1 or better and every input border 3:1 or better (computed)" (with the `#777` doctored case that must fail).
- "T-073 theme: a partner colour still sets --c and --ct in dark".
Code, in place:
- `parseConfig` (`:62-108`): add `theme` and `layout`, and a `warnings` array (empty by default). `init` (`:1246`) logs each warning once with `console.warn` and mounts.
- Add `THEME = { light, dark }` near the constants (`:14-38`) and export it with the other test hooks at the api export (`:1273`).
- `css(cfg)` (`:327-428`): replace each listed colour literal with `var(--x)`; emit the light block on the root, the dark block under `.root[data-theme=dark]`, and (U2) the media block. Keep every pinned CSS text the existing tests read (below).
- `mount` (`:450`): resolve `data-theme` and `data-layout` onto the root (`:475-477`) with exact-match rules (WX-3).
Existing CSS pins to keep matching (the builder greps the tests for them before editing): `.memory{flex:0 1 auto;...overflow-y:auto`, `.foot{flex:none;`, `form{flex:none;`, the short-viewport block `.foot{padding:3px 28px 4px;line-height:1.3}`, the 14 px ring, `.bubble`, `.pop[hidden]`. Where a test pins a literal colour that is now a variable, change the test to read the variable block, and say so in the manifest (the check is "same value", not "same text").
Done when: U1 tests green, the whole suite green, light parity green in a real browser.

### U2. Dark and auto (WX-5 to WX-8)
Tests first:
- "T-073 theme auto: one media query, on the auto root only, and no script reads the system setting".
- "T-073 theme dark: the crisis block, the Not verified tag and the error line keep their own colours".
- Real browser: "T-073 light parity (real browser)" (also under a dark system), "T-073 dark and auto (real browser): computed colours follow the dark table; every visible text is 4.5:1; auto flips live".
Code: the dark block values from the spec table (the builder recomputes the ratios with the existing `contrastText` formula and changes a value only if the computed test says it fails; any change goes in the manifest, `[ASSUMPTION: maker]`); `color-scheme:dark` on the dark root; one `@media (prefers-color-scheme:dark)` block on `.root[data-theme=auto]` generated from `THEME.dark`.
Done when: the dark-readability walk finds no text under 4.5:1 on the signed-in fixture (claims, tag, note, error, crisis, both sheets open, a chip).

### U3. Page layout (WX-9 to WX-12)
Tests first: the three `T-073 layout page: ...` behaviour tests, "the CSS fills the viewport and keeps the footer rules", "the pop-out button is unchanged", and the real-browser "T-073 page layout (real browser)" and "T-073 combined (real browser)" (sizes in spec WX-10).
Code, in place:
- `css`: a `.root[data-layout=page]` block: panel `position:fixed;inset:0;width:auto;height:auto;max-width:none;border:0;border-radius:0;box-shadow:none`; the phone rule's left, right, bottom do not apply (page selectors are more specific); `.bubble[hidden]{display:none}`, `.close[hidden]{display:none}`, `.grip` not drawn; message bubbles `max-width:min(88%,46rem)`.
- `mount`: in page layout, set `bubble.hidden`, `close.hidden`, skip the grips (`:609-614`) and the gesture attachments (`:1046-1058`) and the window resize listener (`:1059-1065`); call `open()` at the end of mount; `open()` (`:1091-1106`) skips the focus line (`:1105`) in page layout; `shut()` (`:1198`) and the Esc handler (`:1213`) return at once in page layout without stopping the event.
- No edit to the pop code (never-change list).
Done when: the geometry tests pass at 360x640, 360x320, 1280x800 and 1920x1080 and the float tests are unchanged.

### U4. Memory picture (WX-13 to WX-19)
Tests first: the picture tests of spec WX-13 to WX-19, including the hostile values and "T-073 picture (real browser): ...".
Code, in place:
- A small function `memoryPicture(doc, items)` inside the IIFE, next to `bubbleIcon` (`:438`), that returns an svg built with `createElementNS`, `setAttribute("class", ...)` (never `el()`, never `className` on an SVG element) and `textContent`; nested `<svg>` per node for clipping; the cut helper from the profile chips (`:282`); at most 8 nodes; the note paragraph above 8.
- `refreshProfile` (`:781-843`): after the list's title and before the first row (`:803-840`), remove any old `.map` and `.mapnote` and add the new ones, only when the list has rows. The anonymous path never reaches this code.
- `css`: `.map`, `.mapnote`, `.map .pr` (dashed), colour classes from the variables, and `display:none` for both in the short-viewport block (`:426`).
Done when: the picture tests and the real-browser fit test are green at the sizes in WX-18, light and dark.

### U5. Rules guard, version, README, demo (WX-20, WX-21)
Tests first: "T-073 rules: the footer, the crisis block and the product name hold in every theme, layout and sign-in combination" (12 combinations), "T-073 rules: no storage call, no request outside the known paths and no link from a picture, theme or layout", "T-073 rules: the source has no matchMedia, no url() in the CSS and no new URL literal"; the version test now expects `1.3.0` in the file, the header comment and `package.json`.
Code:
- `VERSION`, the header comment (`:1-10`, add the two options), `package.json`.
- `README.md`: v1.3.0 section (WX-21 list), the measured conversation height, the not-measured list.
- `demo.html`: read `layout`, `theme`, `auth`, `facts` from the query and set the matching data attributes or the manual mount; add the link `demo.html?layout=page`. The demo text says the facts are made up.
- `tests/stub-server.js`: the five signed-in routes (spec WX-21), facts from the `x-demo-facts` header (a number, or `hostile` for the hostile set); nothing from a real database, no address, no key.
Done when: the full suite is green with the counts reported.

## Showing it in a real browser (the builder, per item)
Start (from the repo root of the worktree, in the background, one port):
```
node apps/widget/tests/stub-server.js 5174
```
Open each URL in the installed Chrome (or the Playwright MCP browser), at the sizes shown, and capture a screenshot and the checks named in the spec. Stop the server after.
| item | URL | viewports | what the builder shows |
|---|---|---|---|
| light parity | `http://127.0.0.1:5174/demo.html` | 360x640, 1280x800 | same look as v1.2.0 (U0 capture), also with the system set to dark |
| dark | `.../demo.html?theme=dark` | 360x640, 1280x800 | a reply with sources, the "Not verified" tag, an error, the open sheets, readable |
| auto | `.../demo.html?theme=auto` | 360x640 | flips when the browser's colour scheme is switched, no reload |
| page layout | `.../demo.html?layout=page` | 360x640, 360x320, 1280x800, 1920x1080 | no bubble, no Close, helpline and composer inside; pop-out as before |
| picture | `.../demo.html?auth=on&facts=3` and `facts=8`, `facts=12`, `facts=hostile` | 360x640, 360x340, 768x1024, 1280x800 | "What I remember" open: picture, list, footer; picture gone at 340 high; hostile text drawn as text |
| combined | `.../demo.html?layout=page&theme=dark&auth=on&facts=12` | 360x640, 1280x800 | helpline inside, sheet scrolls |
The builder records each result (pass or the fault), the screenshot paths, and the skip count. A browser that cannot be started is reported as NOT PROVED, not as a pass.

## Version and release
`1.3.0`, same major, hosted name `vc-widget.v1.js` unchanged (`hosting.test.js`). No deploy, no push, no API change; the hosting of the file is a separate step (T-071 and the deploy tickets).

## Risks
- Existing tests pin CSS text; turning literals into variables can break them. Mitigation: the builder greps the pins first (U1) and keeps the value check, not the text check.
- Light parity can break by one variable. Mitigation: the computed-colour comparison against the v1.2.0 capture, run under a dark system as well.
- An author `display` rule beats `hidden`; each hidden element needs its own `[hidden]{display:none}` (spec, "What the code gives us").
- `className` on an SVG element throws in strict mode in a real browser but not in the hand-made test DOM. Mitigation: `setAttribute("class", ...)` only, and the real-browser picture test.
- The 12-fact sheet leaves about 24 px for the conversation at 360x640 (known). The picture adds height inside the sheet, which already scrolls; the footer test must still pass. If it does not, the builder hides the picture at a lower height than 420 px and says so.
- The dark values are the maker's choice, not a brand source (`[ASSUMPTION: maker]`).
- No signed-in path exists by data attribute and no host proxy is in this repo (T-071), so the picture is proved against the stub only.

## Evidence the builder must put in the manifest
Red-then-green output for each unit's tests; the final full-suite counts and skips; the U0 capture; the dark contrast table as computed; the screenshots and results of the browser table above; the diff stat showing only the allowed files; and the never-change check.
