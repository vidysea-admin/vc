# Manifest - widget-stitch-layout
**Contract:** `qa/contracts/partner-chatbot.md` [W1] [W2] [V3] and invariants [I1]-[I4] (kept, not edited). Unit criteria A1-A8 are Step 1 of the plan Umesh approved on 2026-11-20 (`C:\Users\Lenovo\.claude\plans\check-what-all-have-flickering-clock.md`), quoted below.
**Goal task:** T-068 (TASKS.md)
**Date:** 2026-11-20
**Issues addressed:** none
**Executor:** main session (maker), built inline. Sub-agent dispatch is blocked in this session by the compact-handoff hook, so there was no separate builder.
**Executor rationale:** one unit, one product file (`apps/widget/src/vc-widget.js`), one owner. Worktree `d:\vc\.worktrees\widget-stitch-layout`, branch `wave/widget-stitch-layout`, base da97efbb (codex/vc-completion).
**Fix cycle:** 0
**Status:** ready-for-check

Policy-Version: proportional-verification/2026-10-19.17

## Criteria (from the approved plan, Step 1)
- **A1 header:** "Header with a round mark, title, Chats and Memory buttons that open sheets, Chat/Voice, pop-out, close."
- **A2 welcome:** "Welcome card."
- **A3 answer:** "Answer card: each claim on its own row with its source chips, an amber "not verified" tag, a sources row, a "from your profile" row."
- **A4 memory:** ""Should I remember this?" as a card; "What I remember" as a sheet with Correct and Forget."
- **A5 loading and composer:** "Loading line with text; pill composer with mic and send".
- **A6 footer:** "two-line footer". Contract [W2] still holds: "The footer always shows 14416 / 112."
- **A7 theme:** "Colours and fonts from the live Vidysea and Pathlynks sites (navy `#0A1E44`, sky `#3CB2FB`, gradient `#5B6BFF -> #8B5CF6`), not Stitch's orange set. `data-vc-color` still lets a partner override."
- **A8 version and docs:** "version bump in the file and `apps/widget/package.json`; `apps/widget/README.md` updated."
- Standing limits from the plan, for every criterion: "Name stays "Virtual Counsellor". No invented figures. Nothing shown that the code cannot do." One existing file plus its tests, no API change.

## What changed
Code commit eb88fec6 on wave/widget-stitch-layout. 7 tracked files plus the evidence folder:
- `apps/widget/src/vc-widget.js` edited in place (+232 / -86): `normalizeReply` (per-claim `refs`, `profile` from `profileFactsUsed`), `css`, `mount` (mark, sheet buttons, `fitHead`, `setSheets`), `setBusy`, `chip` / `chipRow` / `linksBlock` / `showReply`, `refreshProfile`, `open`. No new file, no second copy of a function.
- No line that sends a request was changed: `git diff da97efbb eb88fec6 -- apps/widget/src/vc-widget.js` has no added or removed line containing fetch, transport, headers, X-VC-Key, credentials, method, JSON.stringify, a resource path, window.open or location (two comment lines match the word "header" only).
- `apps/widget/package.json` version 1.1.0 -> 1.2.0.
- Tests: `floater.test.js` (+11 tests named "T-068 ..."), `request.test.js` (+1 test), `config.test.js`.
- `apps/widget/README.md` (v1.2.0 layout section, `data-vc-color` row), `TASKS.md` (row T-068).
- Not touched: `apps/widget/src/voice.js`, `apps/api/**`, `packages/**`, `qa/contracts/**`, `qa/gates/**`, `.claude/**`, `docs/DECISIONS.md`, `ARCHITECTURE.md`.

### Existing assertions that were changed (7 lines, all listed)
- `config.test.js`: three pins of the default colour, `"#1f5fbf"` -> `"#0a1e44"` (A7 asks for the new default).
- `floater.test.js`: the VA18 version test, title and two values `1.1.0` -> `1.2.0` (A8).
- `request.test.js`: the claims shape now carries `refs` (`{text, unverified}` -> `{text, unverified, refs}`) (A3).
No assertion was deleted, no threshold lowered, no skip added.

### Behaviour changes a reviewer should know
- The Forget button's label is now `Forget <key>`. Before it read `Forget change to <key>`, which was wrong for a saved fact. No existing test pinned the old label.
- "What I remember" is closed by default (it was an always-open list). A pending change, and the "Memory unavailable" warning, stay visible while it is closed.
- The Past chats sheet opens by itself when the chats cannot be loaded or a new chat cannot be started, so New chat stays reachable.
- The plain status line "Waiting for a reply..." is still in the DOM for screen readers but is clipped while the typing card is visible (`:has()`; where `:has()` is not supported both lines show).

### Defect found and fixed inside this unit
In a real browser at 360 px, with the What I remember sheet open, the helpline line (14416 / 112) was cut off at the bottom of the panel (contract [W2], D-110). Cause: the memory box was `flex:none` with a max-height and pushed the fixed-height panel's last rows out. Fix: `.memory{flex:0 1 auto;min-height:0;...overflow-y:auto}` and `flex:none` on `.foot`, `form`, `.head`, `.sessions`. Pinned by source assertions in the T-068 footer test and re-measured in the browser in 12 combinations (report.json).

## Acceptance criteria and evidence
Dual check: no (the diff is rendering and one pure normaliser; no auth, tenancy, key handling or data-write line changed, see "What changed". New untrusted fields are rendered, `profileFactsUsed` and per-claim source ids, so the checker is asked to attack that path.)
Round: 1 (est 15 min)
SERIAL: single unit waits on nothing; one product file with one owner, so there is no second builder to run in parallel.
Final sha for every check below: eb88fec6 (the manifest commit adds only this file).

Tests[A1]: floater.test.js "T-068 header: a round mark sits before the title; an anonymous visitor gets no Past chats / What I remember buttons"; "T-068 sheets: signed in, the header adds Past chats and What I remember before the mode toggle; each opens its sheet, one at a time, and closes it again"; "T-068 sheets: when the chats cannot be loaded, or a new chat cannot be started, the Past chats sheet opens by itself so New chat is reachable" - they mount the real widget in the fake DOM in key mode and in signed-in mode and click the changed header buttons (`sheetButton`, `setSheets`).
Tests[A2]: floater.test.js "T-068 welcome: the first open shows one welcome card that names the Virtual Counsellor and says it is an AI that can make mistakes" - opens the real panel and reads the first message (`open`).
Tests[A3]: floater.test.js "T-068 answer card: each claim is a row with its own source chips; a web source is a safe link; an unverified claim is tagged; the sources row lists every source"; "T-068 answer card: the profile facts an answer used are shown as a From your profile row, with where each came from"; request.test.js "T-068: a reply keeps which sources back each claim, and the profile facts it used" (unknown ids, non-lists, `__proto__` / `constructor` ids, duplicate ids, an undefined origin, caps of 10 facts, 128 and 200 chars) - they feed replies through the changed `normalizeReply` and `showReply`.
Tests[A4]: floater.test.js "T-068 memory: a pending change is a Should I remember this? card that stays visible while the What I remember list is closed"; "T-068 memory: an empty memory says so in the list, and a memory that cannot be read is said outside the closed list" - signed-in mount with a fixture transport, the changed `refreshProfile`.
Tests[A5]: floater.test.js "T-068 loading: while an answer is on its way the typing indicator also says so in words; another wait uses a neutral line" - reads the typing card during a held reply (`setBusy`).
Tests[A6]: floater.test.js "T-068 footer: two lines, the north-star line and the helpline with 14416 and 112, for anonymous and signed-in alike" (also pins `.memory{flex:0 1 auto;min-height:0;...overflow-y:auto`, `.foot{flex:none;`, `form{flex:none;` in the source) - the footer built in `mount` and the rules in `css`.
Tests[A7]: floater.test.js "T-068 theme: the default colour is Vidysea navy, a partner colour still overrides it, and no font or stylesheet is fetched"; config.test.js "title and colour have defaults, are trimmed and capped, and a bad colour falls back" - `DEFAULT_COLOR`, `parseConfig`, `css`.
Tests[A8]: floater.test.js "VA18: VERSION is 1.2.0 (T-068 layout) and the hosted name keeps major 1"; "the file version matches package.json; the hosted name carries the major" - `VERSION` and package.json.

Pre-check[A1]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[A2]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[A3]: eb88fec6 `node --test apps/widget/tests/floater.test.js apps/widget/tests/request.test.js` -> exit 0, 81 passed, 0 failed
Pre-check[A4]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[A5]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[A6]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[A7]: eb88fec6 `node --test apps/widget/tests/floater.test.js apps/widget/tests/config.test.js` -> exit 0, 79 passed, 0 failed
Pre-check[A8]: eb88fec6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 67 passed, 0 failed
Pre-check[regression]: eb88fec6 `node --test "apps/widget/tests/*.test.js"` -> exit 0, 146 passed, 0 failed (the whole `apps/widget` test folder, 5 files: the touched package, not the repo suite). No full suite was run.
TDD red run (tests written before the code change): the 12 new tests and the changed version and colour pins failed against v1.1.0; the rest of the folder stayed green.

### Falsification (one change per copy, never in the bound tree)
Runner: scratchpad `falsify/run.cjs` (copies `apps/widget` per mutant, applies one string replacement found exactly once, runs the tests in the copy). Run on eb88fec6, result file `falsify/result-eb88fec6.json` in the session scratchpad.
Control (unmutated copy): tests 98, pass 96, fail 2. The 2 reds are in every copy and are caused by the copy, not by the code: the copy holds only `apps/widget`, and "S13 release URLs keep the widget and voice on one immutable commit ..." and the file `tests/voice.test.js` read files outside that folder. In the real tree both are green (146/146). Each mutant below adds its own reds on top of those 2.
Falsify[A1]: `if (auth) {` -> `if (true) {` before the sheet buttons (an anonymous visitor gets them) -> the T-068 header test fails, and "VA18 toggle by keyboard ..." with it.
Falsify[A2]: the `welcome` class is not added -> the T-068 welcome test fails.
Falsify[A3]: a claim's own sources set to `[]` -> the T-068 answer card test fails. Second mutant, an undefined origin echoed (`FACT_FROM[f.source] || f.source`) -> request.test.js "T-068: a reply keeps which sources ..." fails.
Falsify[A4]: `facts.hidden = false` (the list always open) -> the T-068 sheets test and the T-068 memory test fail.
Falsify[A5]: the typing text always empty -> the T-068 loading test fails.
Falsify[A6]: the helpline span not appended -> the T-068 footer test fails, and "VA18 unchanged: key mode sends X-VC-Key ..." with it. Second mutant, `.memory{flex:none;` put back -> the T-068 footer test fails.
Falsify[A7]: `DEFAULT_COLOR` back to `#1f5fbf` -> the T-068 theme test and the config defaults test fail.
Falsify[A8]: `VERSION` back to `1.1.0` -> the VA18 version test and the package.json match test fail.

### Browser evidence (builder's own run)
`qa/evidence/browser-widget-stitch-layout-2026-11-20/report.json` plus 24 screenshots. Pages on the stub server (port 5181) at 1280x800, 380x640, 360x640, 360x520; signed-in states through an in-page mount with a fixture fetch. 16 interactions recorded: 15 pass, 1 recorded as not passing and accepted as a known limit (title ellipsis in a 329 px panel with both sheet buttons and the voice toggle). Console errors: 3, none from widget code.

## Not done, stated plainly
- No run against the real API with this file. The local API's Gemini key is at its spending cap and the demo page uses the stub key. Signed-in states were driven with fixture replies.
- The 401 `revoke` state was not opened in the browser this round (unit test "401 -> unavailable (chat unavailable)" covers the code path).
- Screenshots 01-08, 10 and 11 predate the last three style changes; 12 onward show the final styles.
- Only Chromium was used; no real phone.
- Known limits left in place and written in the README: message text and claim rows repeat each other with real replies (the API builds the message from the claims; [W2] requires both); title ellipsis in the most crowded phone header; the log shrinks to about 24 px on a 360 px phone while the What I remember sheet is open; touch targets in the crowded phone header are 34 x 38 px.
- No `docs/DECISIONS.md` entry on this branch: codex/vc-completion has uncommitted changes to that append-only file, so the entry is owed at merge there, with the next free id.
- A senior-engineer review has not run yet. It is dispatched with the checker.

## Asks for the checker (outcome, not construction)
1. Open the widget in a real browser yourself, anonymous and signed-in, at desktop and 360 px, and say what a visitor sees for an answer, a no-answer, a crisis reply, a rate limit and an error. Do not accept the screenshots here as proof.
2. Attack the new untrusted inputs: `profileFactsUsed` keys and values, claim `sourceIds`, source titles and addresses (markup, `javascript:` and `data:` addresses, `__proto__`, very long strings, wrong types). Nothing may run, no unsafe link may be a link, nothing may be read from the prototype.
3. Check that the 14416 / 112 line can never leave the panel: small heights, long memory lists, both sheets, voice mode, a long title.
4. Check that an anonymous visitor is never shown the signed-in buttons or sheets, and that a crisis reply is still a crisis block.
5. Keyboard and screen reader: reach and operate both sheet buttons, the card's Confirm and Reject, Correct and Forget; `aria-expanded` matches what is open.

## Metrics
Metrics: start=2026-11-20T21:45:27+05:30 end=2026-11-20T22:40:00+05:30 builder_min=55 check_min=unavailable wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=0 mutations=10 cycle=0 policy=proportional-verification/2026-10-19.17 tokens=unavailable
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
