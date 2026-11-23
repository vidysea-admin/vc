# Spec — widget-extras (2026-11-22, revised after the plan verdict)

**Intent:** `docs/features/widget-extras/intent.md` (draft) · **Plan:** `plan.md` · **Status:** revised for the plan gate; criterion is contract [W5]-[W14]. No product code exists for this feature. Task: T-073.

Status, as of 2026-11-22.
- Code read at `9256b85a` (this worktree's head, the head of `integrate/vc-22nov`). Line numbers below are for that commit.
- The acceptance criterion is the folded contract, `qa/contracts/partner-chatbot.md` clauses [W5] to [W14] (folded 2026-11-22; read the contract, not the inbox proposal). The WX ids here are the proof names the clauses cite. Where this spec and the contract differ, the contract wins. This file was revised after the plan verdict `qa/verdicts/widget-extras-plan.md`.
- Numbers and colours marked `[ASSUMPTION: maker]` are the maker's choice. The owner has not decided them.
- Every behaviour has a test named in this file. "Real browser" tests run through the `playwright` package that resolves from `apps/widget`; with no browser they SKIP with the reason and prove nothing.

## Requirements
| id | behaviour | serves | priority |
|---|---|---|---|
| WX-1 | `data-vc-theme` is `light` (default), `dark` or `auto`; a bad value is `light` with a warning | O3, O4, O7 | must |
| WX-2 | `data-vc-layout` is `float` (default) or `page`; a bad value is `float` with a warning | O6, O7 | must |
| WX-3 | `mount()` falls back to light and float for a config with no value or an unknown one | O5, O7 | must |
| WX-4 | Every colour rule uses a variable; the light values equal v1.2.0 | O5 | must |
| WX-5 | Dark theme: a table of values chosen by a contrast rule | O3 | must |
| WX-6 | `auto` follows the system setting by a CSS media query only | O4 | must |
| WX-7 | In dark, the crisis block, the "Not verified" tag and the error line keep their meaning | O3, O8 | must |
| WX-8 | The partner colour still applies in dark | O3 | must |
| WX-9 | Page layout: open at mount, no bubble, no Close, no drag or resize, Esc does not close | O6 | must |
| WX-10 | Page layout: the helpline footer and the composer stay on screen | O6, O8 | must |
| WX-11 | The pop-out button does not change | O6 | must |
| WX-12 | The float layout does not change | O5, O6 | must |
| WX-13 | The memory picture: "You" and one node per fact, one line each | O1 | must |
| WX-14 | No picture with no items, for an anonymous visitor, or when memory cannot be read | O1, O2 | must |
| WX-15 | At most 8 nodes, list order, no number | O2 | must |
| WX-16 | Fact text is text only: no markup, no link, no extra element | O8 | must |
| WX-17 | A screen reader gets one image and a pointer to the list | O1 | must |
| WX-18 | The picture sits inside the sheet and never pushes the footer or the composer out | O1, O8 | must |
| WX-19 | A proposed fact looks different from a confirmed one; the picture follows the list | O1 | should |
| WX-20 | The widget's seven rules hold in every combination | O8 | must |
| WX-21 | Version 1.3.0, README, and the demo switches | O9 | must |

## What the code gives us (read at `9256b85a`)
- `parseConfig(dataset, scriptSrc)` (`vc-widget.js:62-108`) reads `dataset` keys such as `vcColor`, `vcVoice`; its result object is built at `:107`. No existing test compares the whole object with `deepEqual`, so new fields are safe.
- `css(cfg)` (`:327-428`) returns one string. The root rule sets the text colour and font (`:332`). `--c` (partner colour) and `--ct` (text on it) are set on the root element by `mount` (`:476-477`); the other 85 hex values and 7 `rgba` values are literals. Several existing tests pin exact CSS text (listed in `plan.md`, R1).
- The root is `position:fixed` bottom-right (`:332`); the panel is `position:fixed` above the bubble (`:335`); the phone rule at `max-width:480px` sets the panel's left, right, width and bottom (`:424`).
- Drag and resize are pointer gestures attached at `:1046-1058`; the window resize listener is at `:1059-1065`. `geom` stays `null` until a gesture runs, so a window resize does nothing before then.
- `open()` (`:1091-1106`) shows the panel, draws the welcome card once for an anonymous visitor, and moves focus to the text box. `shut()` (`:1198-1205`) hides the panel and focuses the bubble. Esc is handled at `:1213-1215`.
- The pop-out button is built at `:534-538`, hidden when `popUrl` is `null`, and its click handler is at `:1086-1089`.
- `refreshProfile` (`:781-843`) rebuilds the memory box on every call: a `.asks` div and the `.facts` sheet (`factsSheet`, `:591-596`). Rows are built from `items.slice(0,100)` (`:803`); a row is skipped unless `key` and `value` are strings (`:804`). With no rows the sheet says "Nothing saved yet." (`:840`); when the response has no `memory.items` array the box says "Memory unavailable. Please refresh before making a decision." (`:800`) and returns.
- `.memory` has `max-height:58%` and scrolls (`:412`), so the sheet gives way before the footer and the composer do. With a long list at 360 x 640 the conversation is about 24 px (README, known limits). The `@media (max-height:420px)` block (`:426`) tightens the fixed rows.
- Icons are built with `doc.createElementNS("http://www.w3.org/2000/svg", ...)` (`:438-447`). The source scan allows that one URL and no other (`request.test.js`, "the source never uses storage, cookies, eval or HTML injection").
- `.bubble{display:flex}` (`:333`) and `.pop[hidden]{display:none}` (`:343`): an author `display` rule beats the `hidden` attribute, so every element this unit hides by `hidden` needs its own `[hidden]{display:none}` rule.
- SVG elements: in a real browser `className` of an SVG element is read-only, and the file is in strict mode, so an assignment throws. The existing `el()` helper (`:430`) sets `className` and must not be used for the picture. Use `setAttribute("class", ...)`.

## Behaviours

### Options

**WX-1: theme option.**
- `parseConfig` returns `theme`: `"light"`, `"dark"` or `"auto"`. The value is trimmed and lower-cased, as `data-vc-voice` is. No value: `"light"`.
- Any other value: `theme:"light"`, `ok` stays `true`, and `warnings` holds one line naming `data-vc-theme`. `init` logs each warning once with `console.warn` and mounts anyway.
- Proof: `config.test.js`, "T-073 config: data-vc-theme is light, dark or auto; anything else is light with a warning".
- Hostile variants: `"Dark "` (accepted), `"AUTO"` (accepted), `""`, `"darker"`, `"dark; x"`, `"dark}body{background:red}"`, `"url(x)"`, a number, `null`, `undefined`, an object. All but the first two give `light` and a warning (the empty string gives `light` and no warning, as no value). None reaches the CSS: the CSS never contains the raw value.

**WX-2: layout option.**
- `parseConfig` returns `layout`: `"float"` or `"page"`. Trim and lower-case. No value: `"float"`.
- Any other value: `layout:"float"`, `ok:true`, one warning naming `data-vc-layout`.
- Proof: `config.test.js`, "T-073 config: data-vc-layout is float or page; anything else is float with a warning".
- Hostile variants: `"Page"` (accepted), `"fullscreen"`, `"page; position:absolute"`, `"popup"`, `""`, a number, `null`.

**WX-3: `mount()` does not trust its caller.**
- A config built by hand (the tests do this, and so does a host page that mounts manually) may have no `theme` and no `layout`, or an unknown one. `mount` treats anything that is not exactly `"dark"` or `"auto"` as light, and anything that is not exactly `"page"` as float.
- The root element carries `data-theme` and `data-layout` attributes with the resolved values.
- Proof: `floater.test.js`, "T-073 mount: an older caller's config (no theme, no layout) or an unknown one gets light and float". It also runs the whole existing suite unchanged: every existing test builds its config without the new fields.
- Hostile variants: `theme:"DARK"` (exact match only here, so light), `theme:{}`, `layout:"page "`, `layout:1`.

### Theme

**WX-4: colour variables; the light look does not move.**
- The colours the theme changes are CSS variables on the root element. Light values are the v1.2.0 hex values. After the change, `css()` holds no colour literal outside the variable blocks, except these fixed ones: `#3cb2fb`, `#5b6bff`, `#8b5cf6` (sky and the Pathlynks gradient), `#eaaa43` (gold), `#f0a100` (focus ring), `#fff` and `#b3261e` only inside `.mark` and `.mic[aria-pressed=true]`, and every `rgba(...)` shadow or glow.
- The variable table (light values are today's):

| variable | light (v1.2.0) | dark `[ASSUMPTION: maker]` | used by |
|---|---|---|---|
| `--bg` | `#f5f5f5` | `#141a26` | `.panel` background |
| `--card` | `#fff` | `#1c2433` | `.bot`, `.typing`, `.sessions`, `form`, `.foot`, `.facts`, `.ask`, `.err`, inputs and sheet buttons |
| `--edge` | `#cfd6e2` | `#3a475e` | `.panel` border |
| `--line` | `#dfe3ea` | `#2e394d` | borders of `.bot`, `.typing`, `.foot`, `.sessions`, `.facts` |
| `--line-2` | `#b9c2d0` | `#6a7893` | `form`, `.mic`, select, sheet button and input borders |
| `--rule` | `#e6eaf0` | `#2e394d` | the line above `.src` and `.used` |
| `--rule-2` | `#eef1f5` | `#263044` | the line above `.fact` |
| `--ink` | `#1b1f23` | `#e8ecf3` | body text, text box, select, input |
| `--ink-2` | `#2a3342` | `#cfd6e2` | `.claims` |
| `--muted` | `#55607a` | `#a9b4c8` | `.lbl`, `.typing`, `.foot` |
| `--muted-2` | `#444` | `#a9b4c8` | `.status` |
| `--navy` | `#0a1e44` | `#dbe7ff` | `.wt`, `.foot .help`, `.ask strong`, `.facts>strong`, `.chip` text, sheet button text, `.mic` text, the composer's focus border |
| `--link` | `#0b4aa8` | `#8cc8ff` | `a.chip` |
| `--chip-bg` / `--chip-line` | `#eef6ff` / `#cfe5fb` | `#1a3350` / `#33608f` | `.chip` |
| `--used-bg` / `--used-line` | `#f3f0ff` / `#dcd4fb` | `#2a2552` / `#5a50a0` | `.used .chip`, `.ask` border |
| `--note-bg` | `#fff8e6` | `#33290f` | `.note`, `.memory .warn` |
| `--warn-bg` / `--warn-ink` | `#fff4d6` / `#6b4500` | `#3d2f0c` / `#ffd98a` | `.flag` ("Not verified") |
| `--crisis-bg` | `#fde7e7` | `#411a1c` | `.crisis` |
| `--red` | `#b3261e` | `#ff6b61` | `.crisis` and `.err` borders |
| `--red-ink` | `#8c1d18` | `#ffb4ae` | `.err` text |
| `--mic-bg` | `#f2f6fb` | `#1f2c42` | `.mic` |
| `--grip` | `#5d6773` | `#8a95a8` | the resize grip |

- The light and dark blocks are generated from one JavaScript object each (`THEME.light`, `THEME.dark`, exported for tests). The dark block is emitted twice from the same object (WX-5, WX-6), so the two cannot drift.
- Proof:
  - `floater.test.js`, "T-073 theme tokens: no colour literal sits outside the variable blocks except the fixed brand colours". It reads the style text from the mounted shadow root. Hostile variant, in the same test: the scanner is run on a doctored copy of the CSS with a stray `#1b1f23` in a rule, and on one with `background:#fff` in `.bot`; both must be flagged.
  - `floater.test.js`, "T-073 theme tokens: the light block holds exactly the v1.2.0 colours". It compares `THEME.light` with a table of the v1.2.0 hex values frozen in the test.
  - Real browser, "T-073 light parity (real browser): computed colours of 30 sampled elements equal v1.2.0, also under a dark system". At least 40 (element, property) pairs are compared with the values captured from the v1.2.0 file (`plan.md`, U0). The run is repeated with the browser's colour scheme set to dark and no theme option: the colours must still equal v1.2.0.
- Hostile variants: a variable left undefined (the browser would show the property's initial value, so the parity test fails); a variable used before its block; a rule that kept its literal (the scanner); the light block changed by one digit.

**WX-5: dark theme.**
- `data-vc-theme="dark"` sets `data-theme="dark"` on the root element. The dark block (table above) applies and `color-scheme:dark` is set, so the scroll bars, the select and the text box match.
- The dark values are chosen by this rule, and a test checks it by computation:
  - text against its background, 4.5:1 or better, for these pairs: `--ink`/`--bg`, `--ink`/`--card`, `--ink-2`/`--card`, `--muted`/`--card`, `--muted`/`--bg`, `--muted-2`/`--bg`, `--navy`/`--card`, `--navy`/`--bg`, `--link`/`--chip-bg`, `--navy`/`--chip-bg`, `--navy`/`--used-bg`, `--ink`/`--used-bg`, `--ink`/`--note-bg`, `--warn-ink`/`--warn-bg`, `--ink`/`--crisis-bg`, `--red-ink`/`--card`, `--navy`/`--mic-bg`, `--ink`/`--mic-bg`;
  - a control's border against what it sits on, 3:1 or better: `--line-2`/`--card`, `--line-2`/`--bg`, and the crisis border `--red`/`--crisis-bg` and `--red`/`--bg`.
- The values in the table were computed on 2026-11-22 with the WCAG formula the widget already uses in `contrastText`. The lowest text pair is `--ink-2`/`--card` at 10.65 and `--link`/`--chip-bg` at 7.24 (all pairs above 7). The input border `--line-2` is 3.50 on `--card` and 3.92 on `--bg`; the crisis border `--red` is 5.42 on `--crisis-bg` and 6.24 on `--bg`.
- The brand accents (sky, gradient, gold) and the partner colour are the same in both themes.
- Proof:
  - `floater.test.js`, "T-073 theme dark: every text pair is 4.5:1 or better and every input border 3:1 or better (computed)": computes the pairs above from `THEME.dark`. Hostile variant: a doctored copy with `--muted` set to `#777` must fail the check (the check is proven to be able to fail).
  - Real browser, "T-073 dark and auto (real browser): computed colours follow the dark table; every visible text is 4.5:1; auto flips live". It walks every element in the shadow root that holds text, takes its computed colour and the first non-transparent background up the tree, and asserts 4.5:1. Disabled controls are exempt (WCAG 1.4.3) and the exempt elements are listed in the evidence. It also checks the text-box placeholder (`getComputedStyle(el,"::placeholder")`; unreachable means NOT PROVED, not passed) and control borders at 3:1. It runs with a signed-in fixture that shows a claim list, a "Not verified" tag, a note, an error, a crisis block, the open sheets, a source chip and a used-fact chip, and is run with a light (`#ffee00`), a dark and the default partner colour ([W7]).
- Hostile variants: a text on a gradient (none exist: the mark is the only gradient and holds an icon, not text); a text that inherits a light colour from the root because a rule was missed (the walk catches it).

**WX-6: auto.**
- `data-vc-theme="auto"` sets `data-theme="auto"`. The CSS holds one `@media (prefers-color-scheme:dark)` block, and it targets only `.root[data-theme=auto]`; it sets the same declarations as the dark block. When the system is light, `auto` shows the light look.
- The widget does not call `matchMedia`, does not add a listener for the system setting, and stores nothing. The browser re-evaluates the media query when the system setting changes, so the panel flips with no reload.
- Proof:
  - `floater.test.js`, "T-073 theme auto: one media query, on the auto root only, and no script reads the system setting". It counts the media blocks, checks the selector, and checks the source for `matchMedia`.
  - Real browser (the dark-and-auto test above): colour scheme set to dark gives the dark table; then set to light while the page stays open gives the light table; a root with no theme option stays light in both.
- Hostile variants: dark system with no option (stays light; also proved by "light parity"); `light` with a dark system (stays light); the media block targeting `.root` instead of `.root[data-theme=auto]` (the test fails).

**WX-7: dark keeps meaning.**
- The crisis block (`.crisis`) keeps a 2 px border and a background that differs from every other bubble: `--crisis-bg` against `--card` and `--bg`, and `--red` against `--line`. It still holds the server's message and the helpline line `HELP` ("Tele-MANAS 14416 (24x7) · Emergency 112"). The "Not verified" tag (`.flag`) keeps its gold border (`#eaaa43`) and its own background; the error line (`.err`) keeps a red border and red-tinted text.
- Proof: `floater.test.js`, "T-073 theme dark: the crisis block, the Not verified tag and the error line keep their own colours" (the three differ from the plain bubble in `THEME.dark`; the pair rules of WX-5 apply to each); the real-browser dark test renders all three and checks that each one's computed border colour differs from a plain `.bot` bubble's, that the crisis border is 2 px, and that the crisis block's text contains `14416` and `112`.
- Hostile variants: a crisis reply in dark with page layout (WX-20); an error line over a crisis block; the "Not verified" tag on a claim that also has source chips.

**WX-8: partner colour.**
- `data-vc-color` still sets `--c` and `--ct` on the root in every theme. A light partner colour (for example `#ffee00`) in dark mode keeps its dark text. The dark table does not change `--c` or `--ct`.
- Proof: `floater.test.js`, "T-073 theme: a partner colour still sets --c and --ct in dark" (the existing `T-068 theme` test is kept as it is for light).
- Hostile variants: `#fff` and `#000` as partner colours in dark; an invalid colour (falls back to navy, as today).

### Page layout

**WX-9: page layout, behaviour.** With `layout:"page"`:
- `mount()` calls `open()` at its end: the panel is shown at once. The bubble is hidden (`hidden`, plus a `.bubble[hidden]{display:none}` rule). The Close button is hidden (plus `.close[hidden]{display:none}`).
- The resize grips are not drawn and no drag or resize gesture is attached; the header cursor is the default. A window resize changes nothing the widget does (the browser re-lays the fixed panel out).
- `open()` does not move focus to the text box (no keyboard on a phone at load).
- Esc does not close the panel and the Esc event is not stopped. `handle.close()` does nothing in this layout. `handle.destroy()` still removes the widget (host element and listeners), as in the float layout ([W8]).
- Proof, `floater.test.js`:
  - "T-073 layout page: the panel is open at mount, the bubble and Close are hidden, focus is not taken";
  - "T-073 layout page: header and corner drags and a window resize leave the panel where it is" (the panel's inline `left`, `top`, `width`, `height` stay unset after a header drag, both grip drags and `win.resizeTo`);
  - "T-073 layout page: Esc and close() leave it open; float layout still closes on both" (the float panel is checked in the same test, so the page branch cannot be copied onto the float one);
  - "T-073 layout page: destroy() still removes the widget" (page and float in the same test).
- Hostile variants: `pointerdown` on the header followed by `pointermove` of 500 px; `Escape` keydown with the panel focused; `close()` called twice; the layout set to `page` with voice on (the Chat | Voice toggle still works and stays in the header).

**WX-10: page layout, the footer and the composer.**
- The panel is `position:fixed` with `top:0;left:0;right:0;bottom:0`, `width:auto`, `height:auto`, `max-width:none`, no border radius, no border and no shadow, and the phone rule's left, right and bottom no longer apply (the page rules are more specific than the `max-width:480px` rule). `.foot` and `form` keep `flex:none`, so the log gives way first, as in the float layout. A message bubble is at most `min(88%, 46rem)` wide in this layout.
- The helpline footer (both lines, `14416` and `112`) and the composer are inside the panel and not covered, for all 12 combinations of theme (light, dark, auto) x layout (float, page) x sign-in (anonymous; signed in with the memory sheet and 12 facts open) at each of 360 x 640, 360 x 320, 1280 x 800 and 1920 x 1080 (48 runs, one parametrised loop), and at the hostile sizes 360 x 300, 360 x 340 and 400 x 340, also with the Past chats sheet open as well as the memory sheet ([W9]).
- Proof:
  - `floater.test.js`, "T-073 layout page: the CSS fills the viewport and keeps the footer rules" (source pins: the page rule block; and the old pins still match: `.memory{flex:0 1 auto;...overflow-y:auto`, `.foot{flex:none;`, `form{flex:none;`, the short-viewport block with `.foot{padding:3px 28px 4px;line-height:1.3}`, with no `display:none` on `.foot`);
  - real browser, "T-073 page layout (real browser): the panel is the viewport; the helpline and composer are inside and uncovered at 360x640, 360x320, 1280x800, 1920x1080". It measures the panel rectangle against the viewport (within 1 px), the helpline's text lines against the panel's padding box, the element under each corner and the middle of each helpline line, and the composer.
  - real browser, "T-073 combined (real browser)": the 12-combination x 4-size matrix above, with the page rectangle also checked at 360x300 and 400x340. A skipped run is NOT PROVED.
- Hostile variants: 360 x 300 (the lowest height the float layout is proved at); a page that is itself scrolled and has long content behind (the panel still covers it); a 60-character title; the keyboard up (a 360 x 340 viewport).
- Not measured: a real phone with a browser bar that hides and shows, and the on-screen keyboard. A desktop browser with a small viewport is the stand-in, and the plan says so.

**WX-11: pop-out unchanged.**
- The click handler, `popoutUrl`, the `hidden = !popUrl` rule and `POPOUT_FEATURES` are not edited. In the page layout the button is shown or hidden by the same rule as in the float layout, and a click makes the same `window.open` call.
- Proof: `floater.test.js`, "T-073 layout page: the pop-out button is unchanged": the same URL, name `_blank` and features as the existing `VA18 pop-out` test, with `layout:"page"`; hidden with no site id; absent when signed in. The existing `VA18 pop-out` tests also stay green. A diff check in the plan: no added or removed line in the handler `:1086-1089`, in `popoutUrl` `:126-137`, or in the `pop` lines.
- Hostile variants: `layout:"page"` with a site id and an `https` proxy; signed in (no pop-out, as today).

**WX-12: float unchanged.**
- With no layout option, or `float`, the widget is what v1.2.0 draws and does: the bubble, the closed panel, drag, resize, Esc.
- Proof: every existing test in `floater.test.js`, `request.test.js`, `config.test.js`, `voice.test.js` and `hosting.test.js` passes without edit (except the version test, WX-21). The real-browser test "T-068 footer geometry (real browser)" is unchanged and green.

### Memory picture

**WX-13: what is drawn.**
- Where: inside the "What I remember" sheet (`.facts`), after its title and before the first fact row. Signed-in only.
- What: one `<svg class="map">` with `viewBox` width 320 and a height of `max(64, 8 + 36 x rows)` where `rows = ceil(nodes / 2)`. In the middle, a circle with the word "You" (`.you`). Around it, one node per fact: a 100 x 30 rounded box with two text lines, the fact's `key` and its `value`. A line joins the middle to each node. Nodes fill two columns (left, right), alternating, row by row.
- Source of the data: the same valid items the list shows (`key` and `value` strings; first 100). The response's `nodes` and `edges` are not read.
- Proof: `floater.test.js`, "T-073 picture: three items give You and three fact nodes joined by three lines" (one svg; one "You"; 3 nodes; 3 lines; each node's `<title>` is `key: value`).
- Hostile variants: a response whose `nodes` and `edges` describe other facts (they must not be drawn): "T-073 picture: only items are drawn; the nodes and edges of the response are ignored"; an item with no `key`, one with a numeric `value`, and `null` (skipped, as the list skips them; the picture has one node per list row).

**WX-14: no picture.**
- No `<svg class="map">` when: there are no valid items; the visitor is anonymous; the memory response has no `items` array (the box shows "Memory unavailable..."); the sheet shows "Not loaded yet." (a chat switch).
- Proof: "T-073 picture: nothing is drawn with no items, for an anonymous visitor, or when memory cannot be read".
- Hostile variants: `items:[]`; `items` holding only invalid rows; `memory:{}`; an anonymous mount whose reply carries `profileFactsUsed` (no sheet, no picture).

**WX-15: the limit, and no figures.**
- At most 8 nodes, the first 8 of the list order. When there are more than 8 valid items, a `<p class="mapnote">` follows the svg: "Showing some of what I remember. The list below has all of it." The list still holds every item (up to 100). No number appears anywhere in the picture or the note: no count, score or rank, and the nodes are all the same size and shape.
- With 8 or fewer valid items, there is no note.
- Proof: "T-073 picture: at most 8 nodes, in list order, and no number anywhere". It collects every text string in the picture and the note and asserts that the set is a subset of `{"You", the cut key and value of each drawn item, the note}`, and that the note matches `/^[^0-9]*$/`.
- Hostile variants: 9 items; 100 items; 20 items that all carry the same key; a value that is a number in text ("12th") — it is the fact's own text and is allowed only as a cut value, never as a count (the subset rule covers it).

**WX-16: text only.**
- Every string from an item (key, value) reaches the page through `textContent` of an SVG `<text>` or `<title>`. No attribute of any picture element is set from item data, and the element set is fixed: `svg`, `rect`, `line`, `circle`, `text`, `title`, and the `p.mapnote`. No `a`, no `href`, no `style` attribute, no event attribute, no `foreignObject`, no `image`.
- A label is cut to 14 characters plus an ellipsis (`…`), never inside a two-unit character (the same rule as the profile chips, `:282`). The node clips what is still too wide (each node is a nested `<svg>`), and the `<title>` holds the full `key: value` (the value cut at 1000 characters as the list does).
- Proof:
  - "T-073 picture: fact text is text only; hostile values add no element, attribute or link". Values: `<img src=x onerror="window.__x=1">`, `<script>window.__x=2</script>`, `</text><circle r=999 />`, `"><svg onload=1>`, `javascript:alert(1)`, `https://evil.test/`, `\u0000` and `&amp;`. After each, the element count and the attribute-name set of the picture are the same as for a plain value, and no node has a `href`, `xlink:href`, `style` or `on*` attribute.
  - "T-073 picture: long and wide labels are cut with an ellipsis, whole characters only, and the full text is in the title". A key of 200 letters, a value of 40 emoji (two-unit characters), a Devanagari value.
  - The existing "the source never uses storage, cookies, eval or HTML injection" scan covers the new code.
  - Real browser: after a hostile value is drawn, `window.__x` is undefined, and each node's text bounding box lies inside its node rectangle (the wide-glyph case: a value of `WWWWWWWWWWWWWW`).

**WX-17: screen reader.**
- The `<svg>` has `role="img"` and an `aria-label` of "A picture of what I remember about you: you in the middle, each fact around you. The list below has the details." It has no `tabindex` and `focusable="false"`. The label holds no fact text and no number. The facts themselves are in the list, which is the accessible form; the picture's nodes are presentation (the `role="img"` makes them so).
- Proof: "T-073 picture: a screen reader gets one image with a label that points to the list". Real browser: the accessibility tree of the sheet (`page.accessibility` or the role query) lists one image with that name, and the list rows are present.
- Hostile variants: a fact value that tries to change the label (it is only a `<title>`); keyboard Tab through the sheet reaches the same buttons as before and nothing in the picture.

**WX-18: placement and size.**
- The picture is inside `.facts`, which is inside `.memory`; `.memory` keeps `max-height:58%` and `overflow-y:auto`, so the sheet scrolls and the footer and the composer are never pushed out. The picture adds no row to the fixed parts.
- CSS: `.map{display:block;width:100%;max-width:360px;height:auto;margin:4px auto 8px}`; the fixed 11 px text scales with the width. At the narrowest panel (300 px, content about 276 px) the rendered text is at least 10 px high (11 x 276 / 320 = 9.5; so the node text is 12 units, 10.3 px). On a viewport 420 px high or less (the short-viewport block, `:426`) `.map` and `.mapnote` are `display:none`: the list holds the same facts and the sheet needs the room; at 421 px they are displayed.
- No horizontal scroll: the sheet's `scrollWidth` does not exceed its `clientWidth`.
- Proof: real browser, "T-073 picture (real browser): fits, text legible and inside its nodes, sheet never overflows sideways, footer and composer stay inside". Facts: 1, 3, 8, 12 and a hostile set; sizes 360 x 640, 768 x 1024, 1280 x 800; light and dark. It asserts: the helpline is inside the panel and uncovered; the composer is inside; the sheet has no sideways overflow; the conversation height with the 12-fact sheet open at 360 x 640 is recorded (the number goes into the evidence and the README's known limits, not into a pass line).
  - The 10 px text check is a separate run on a tall viewport (360 x 640) with the panel resized down to its 300 px width floor. It is not run at 300 x 400, where the picture is hidden.
  - Hide rule: boundary runs at 420 px high (picture and note not displayed) and 421 px (displayed); and 360 x 340 and 300 x 400 (not displayed; the list still holds the facts).
- Hostile variants: a viewport of exactly 420 and 421 px high; 12 facts at 360 x 640 (the README's known limit: the conversation shrinks; the footer must still hold); a 60-character title; both sheets toggled quickly.

**WX-19: status, and the picture follows the list.**
- A `proposed` item's node has the extra class `pr` (a dashed outline); a `confirmed` item's does not. The outline is the only difference (not colour alone).
- The picture is rebuilt with the list: after Confirm, Reject, Correct or Forget, after a poll that brings a new proposal, and after a chat switch, the picture shows exactly the items the list shows (up to 8), and there is never more than one picture in the sheet.
- Proof: "T-073 picture: a proposed fact is drawn dashed, a confirmed one solid"; "T-073 picture: after Forget or a chat switch the picture follows the list" (Forget leaves 2 of 3; the next chat's response has another set).
- Hostile variants: a decision that fails (409): the list is rebuilt, so the picture is too, with no stale node; a profile refresh that arrives for a thread the student has left (the existing epoch check discards it, so the picture of the old thread is not drawn).

### Across everything

**WX-20: the seven rules hold, in every combination.** The matrix is theme (`light`, `dark`, `auto`) x layout (`float`, `page`) x sign-in (anonymous, signed in with a memory sheet open).

| rule | test that guards it |
|---|---|
| 1 text through `textContent` only | `request.test.js` "the source never uses storage, cookies, eval or HTML injection" (reads the whole file, so the new code is covered); `floater.test.js` "T-073 picture: fact text is text only; hostile values add no element, attribute or link" |
| 2 no storage | `floater.test.js` "VA18 no storage: drag, resize, toggle, pop-out and a chat turn make zero localStorage / sessionStorage / indexedDB / cookie calls" (unchanged); "T-073 rules: no storage call, no request outside the known paths and no link from a picture, theme or layout" (runs the matrix, with a spy on the storage objects and on `document.cookie`) |
| 3 links http or https only | `request.test.js` "sanitizeUrl allows only http and https absolute URLs"; `floater.test.js` "T-068 answer card: each claim is a row with its own source chips; a web source is a safe link; ..."; the same `T-073 rules` test (the picture has no `a` and no `href`); the URL-literal scan in "the source never uses storage, ..." (the SVG namespace is the only allowed one) |
| 4 helpline footer; crisis stays a crisis block | `floater.test.js` "VA18 unchanged: key mode sends X-VC-Key, proxy mode sends no key, and the footer carries 14416 / 112", "VA18 unchanged: an escalated reply is the crisis block with the helpline", "T-068 footer: two lines, ..."; "T-073 rules: the footer, the crisis block and the product name hold in every theme, layout and sign-in combination"; real browser: "T-068 footer geometry (real browser)" (unchanged), "T-073 page layout (real browser)", "T-073 combined (real browser)", "T-073 picture (real browser)" |
| 5 no external dependency, nothing fetched | `floater.test.js` "T-068 theme: the default colour is Vidysea navy, a partner colour still overrides it, and no font or stylesheet is fetched"; "T-073 rules: the source has no matchMedia, no url() in the CSS and no new URL literal" |
| 6 shows only what the code can do, no invented figures | "T-073 picture: at most 8 nodes, in list order, and no number anywhere"; "T-073 picture: only items are drawn; the nodes and edges of the response are ignored"; the demo's `?auth=on` data is labelled as made up in the demo text |
| 7 product name; light colours | `floater.test.js` "T-068 welcome: the first open shows one welcome card that names the Virtual Counsellor and says it is an AI that can make mistakes" (run in the matrix); "T-073 theme tokens: the light block holds exactly the v1.2.0 colours"; real browser "T-073 light parity (real browser): ..." |

- "T-073 rules: the footer, the crisis block and the product name hold in every theme, layout and sign-in combination": for each of the 12 combinations, mount, open, send a message that returns an `escalated` reply, and assert: the footer holds both lines and `14416` and `112`; a `crisis` block exists, holds the helpline and the server's message; the welcome card (anonymous) names "Virtual Counsellor".
- Each new feature has a test that goes red when it breaks a rule: the picture, "fact text is text only" (rule 1) and "no number anywhere" (rule 6); dark, "every text pair is 4.5:1" and "the crisis block ... keep their own colours" (rule 4) and "light parity" (rule 7); auto, "no script reads the system setting" (rule 2, rule 5); page layout, "the helpline and composer are inside" (rule 4) and "Esc and close() leave it open" together with "float layout still closes" (so the float rule is not lost).

**WX-21: version, README, demo.**
- `VERSION` is `"1.3.0"` in the file, in its header comment and in `apps/widget/package.json`; the hosted name stays `vc-widget.v1.js` (major 1; `hosting.test.js` unchanged and green). The file header comment lists the two new options.
- `README.md` gets a "v1.3.0" section: the two options in the attribute table; the memory picture (what it draws, the limit of 8, the short-viewport rule, signed-in only); the dark theme and `auto` (the dark values are the maker's, with the table); the page layout (what is gone, what is kept, the pop-out button unchanged); the updated known limits: the measured conversation height with the sheet and the picture open, and the not-measured items (a real phone's browser bar and keyboard; the real API).
- `demo.html` carries a link to `demo.html?layout=page` and switches `?theme=dark|auto|light`, `?auth=on` and `?facts=<n>|hostile`. `tests/stub-server.js` gets the signed-in routes (`GET /api/vc/threads`, `POST /api/vc/threads`, `GET /api/vc/threads/<id>`, `GET /api/vc/profile`, `POST /api/vc/threads/<id>/turns`) with made-up facts; the number of facts comes from a request header the demo sets (`x-demo-facts`).
- Proof: `floater.test.js`, "T-073 version: 1.3.0 in the file, the header comment and package.json; hosted name keeps major 1" (replaces "VA18: VERSION is 1.2.0 ..."); `config.test.js` "the file version matches package.json; ..." (unchanged); `hosting.test.js` (unchanged). Real-browser check by the builder (`plan.md`): each demo URL loads and shows the item.
- Hostile variants: a stale 1.2.0 left in the header comment or `package.json` (the version test reads both); a demo link that points at a path the stub does not serve.

## Flow → user types
Two types, both from the project docs (`intent.md`, "User types"). Widget elements are named by their visible label or role, with the line where the element is created in `apps/widget/src/vc-widget.js` at `9256b85a`.

Elements used:
- the launcher button "Open chat: <title>" (`:479-484`; click `:1207`); the default title is "Career Counsellor" (`:26`).
- the chat panel, a dialog named by the title (`:486-490`); the welcome card for an anonymous visitor (`:1097-1103`, "Hi, I am the Virtual Counsellor.").
- the header buttons "Past chats" and "What I remember" (signed in only, `:512-513`), "Open in a new window" (`:534-538`) and "Close chat" (`:539-542`).
- the "What I remember" sheet (`#vc-facts`, `:591-596`), its rows with "Correct" and "Forget" (`:827-837`), its empty line "Nothing saved yet." (`:840`) and the box line "Memory unavailable. Please refresh before making a decision." (`:800`).
- the message box "Your message" (`:565-569`), the "Send" button (`:570`), the conversation log "Conversation" (`:544-547`), the "Sources" row, the "Not verified" tag (`:688`), the crisis block (`:675`).
- the footer: "AI assists. The student decides. Not a substitute for a counsellor." and "In distress? Tele-MANAS 14416 (24x7) · Emergency 112" (`:575-577`).

### Flow: pathlynks-student (signed in)
- Source: `docs/features/partner-chatbot/intent.md`, `docs/features/vc-admin-control/intent.md` (D-111, D-113).
- literacy: not stated · language: not stated · expertise: not stated · scale: not stated · device: not stated.
- Precondition: the host page mounts the widget itself with the `authenticated` option and a proxy to the student routes (no data attribute sets it; no such proxy is in this repo; T-071). The host passes `theme` (and `layout`) in the config it gives `mount`. Until a host does this, the flow can be walked on the demo's `?auth=on` view only.
- Entry: the host's page, with the panel closed (float layout) or open (page layout).
- Goal: talk to VC, and see and correct what VC remembers about them.

| hop | element | must understand |
|---|---|---|
| 1 | float layout: tap the launcher button "Open chat: Career Counsellor" (`:479-484`). Page layout: nothing to tap; the panel is already open and there is no bubble | the chat is the Virtual Counsellor; in a dark theme the panel is dark |
| 2 | tap the header button "What I remember" (`:513`, `:1220`); its `aria-expanded` turns true | the sheet that opens is what VC holds about them |
| 3 | read the picture at the top of the sheet: "You" in the middle, one box around it for each fact, a line to each | each box is one remembered fact; a dashed box is waiting for their confirmation; the picture adds nothing the list does not say |
| 4 | read the list under the picture: each row is `key: value`, with "Correct" and "Forget" | the list is the full and exact record; the picture is a summary of its first facts |
| 5 | tap "Forget" on a row (`:836`) | the fact is removed; the line "Preference forgotten." appears in the log, the row goes, and the box for it goes from the picture |
| 6 | tap "What I remember" again | the sheet closes; the conversation and the helpline footer are back in full |

Negative paths:
- No saved facts: the sheet says "Nothing saved yet." and there is no picture (not an empty one).
- The memory cannot be read: the box says "Memory unavailable. Please refresh before making a decision." and there is no picture.
- A bad theme value (`data-vc-theme="dark-ish"`): the panel is light, exactly as v1.2.0, and the host's console holds one warning. It is not an error screen.
- A phone 340 px high with the sheet open: the picture is not drawn and the list and the footer stay.

### Flow: vidysea-visitor (anonymous)
- Source: the same two files.
- literacy, language, expertise, scale, device: not stated.
- Precondition: the Vidysea page has the one script tag with `data-vc-key` (or `data-vc-proxy`), and the new options where it wants them (`data-vc-layout="page"` on a chat page; `data-vc-theme="auto"` to follow the visitor's system).
- Entry: the Vidysea page. In the page layout the panel fills the window from the first paint; in the float layout the bubble is at the bottom right.
- Goal: ask a question without signing in.

| hop | element | must understand |
|---|---|---|
| 1 | page layout: the welcome card "Hi, I am the Virtual Counsellor." is the first thing in the log (`:1097-1103`) | this is an AI that can make mistakes; there is no bubble and no Close button because this is the page itself |
| 2 | type in "Your message" (`:565-569`) and tap "Send" (`:570`) | one reply is coming (the typing line "Looking for a sourced answer...") |
| 3 | read the answer, its claims, the "Not verified" tag where there is one, and the "Sources" row | what is sourced and what is not; in a dark system (`auto`) all of this is dark and readable |
| 4 | read the footer: "In distress? Tele-MANAS 14416 (24x7) · Emergency 112" | the helpline is always there, at 360 x 640 and on a wide screen |

Negative paths:
- Distress words: the reply is a crisis block with the helpline, red-tinted in dark as in light; the footer is still there (WX-7, WX-20).
- No "What I remember" button and no picture: an anonymous visitor has no memory (WX-14).
- `data-vc-layout="fullscreen"` (a typing mistake): the floating bubble appears as before, with one console warning.
- Esc or a header drag in the page layout does nothing (WX-9); in the float layout Esc closes the panel.

### Flow → user types map
Rows are the flows this unit has. "yes" means the type's flow above uses it.

| flow | pathlynks-student | vidysea-visitor |
|---|---|---|
| open the chat (bubble, or open at once in page layout) | yes (hop 1) | yes (hop 1) |
| the memory sheet and its picture (WX-13 to WX-19) | yes (hops 2 to 6) | not applicable: no memory (negative path) |
| dark or system theme (WX-5 to WX-8) | yes (hop 1) | yes (hop 3) |
| helpline footer always visible (WX-10, WX-20) | yes (hop 6) | yes (hop 4) |
| crisis block in dark and in page layout (WX-7) | not written | yes (negative path) |
| a bad option value falls back (WX-1, WX-2) | yes (negative path) | yes (negative path) |

## Proof
- The tests named above, written first and shown red before the code (`plan.md`). The widget suite had 146 passing tests after T-068; the new tests add to it.
- Real-browser proof for the visual claims (light parity, dark readability, page layout geometry, the picture's fit). A skipped real-browser test is not proof: the builder reports the count of skipped tests and runs the real-browser tests on a machine where they run.
- Not proved by this unit: the picture against the real API (no host proxy in this repo); the page layout on a real phone (browser bar, keyboard); the dark values against a brand source (none exists); a screen reader other than the accessibility tree.

## Out of scope
Starter and follow-up chips (T-064), the 3-step bar, the report card and upload, forget everything, on-device memory, shared public facts, the language pill, a landing page in the style of the design mock-up, the pop-out button in key mode, a theme switch inside the widget, locking the host page's scroll, Hindi words for the picture, any API change.

## Open points
All are listed with their answers or their PARKED reasons in `intent.md`, "Open questions". None blocks the build.
