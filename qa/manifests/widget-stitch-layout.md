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

### Second code commit 443cb6b6 (2026-11-21), still fix cycle 0
No check ever finished on eb88fec6: the checker dispatched on 21 Nov at 13:14 IST stopped when its session closed and wrote no verdict. A senior-engineer review of eb88fec6 did return (Warning, no Block, 4 findings: `qa/evidence/widget-stitch-layout-senior-review-20261121.md`). Its 4 findings were folded in before the first check, tests first. 4 files, +84 / -18: `apps/widget/src/vc-widget.js`, `floater.test.js`, `request.test.js`, `apps/widget/README.md`.
- Tap targets (finding 1): Close, the new-window button, the text box, Send and the mic are 44 px again, as in v1.1.0, at every width. The Chat | Voice toggle is 36 px high (was 32). The two sheet buttons stay 38 px, 34 px wide in a narrow phone header; the phone rule no longer narrows Close or the new-window button. In `css`.
- A profile value longer than 200 characters is cut to 199 and ends with an ellipsis; a cut never leaves half of a two-unit character (finding 2). In `normalizeReply`.
- The From your profile row is drawn only for a signed-in student (finding 3). In `showReply`.
- The What I remember button names the list it shows and hides: `aria-controls="vc-facts"` (was the box around it, `vc-memory`). That list is built by one helper, `factsSheet`, and exists from mount, during a chat switch and after every rebuild (finding 4). In `mount`, `refreshProfile`, `selectThread`.
- No line that sends a request was changed in this commit either: `git diff eb88fec6 443cb6b6 -- apps/widget/src/vc-widget.js` (9 hunks) has no added or removed line containing fetch, transport, headers, X-VC-Key, credentials, method, JSON.stringify, /threads, /profile, window.open or location.
- Tests: `floater.test.js` +3 tests, `request.test.js` +1 test (names under Tests[A1], [A3], [A4], [A5]).
superseded: widget-stitch-layout-check-c0 eb88fec6

### Existing assertions that were changed (8 lines, all listed)
- `config.test.js`: three pins of the default colour, `"#1f5fbf"` -> `"#0a1e44"` (A7 asks for the new default).
- `floater.test.js`: the VA18 version test, title and two values `1.1.0` -> `1.2.0` (A8).
- `request.test.js`: the claims shape now carries `refs` (`{text, unverified}` -> `{text, unverified, refs}`) (A3).
- `floater.test.js` (443cb6b6), in the T-068 sheets test written in this unit: the What I remember button's `aria-controls` is compared with the id of the list (`vc-facts`) instead of the id of the memory box (finding 4). The line still requires the button to name an element that exists.
No assertion was deleted, no threshold lowered, no skip added.

### Behaviour changes a reviewer should know
- The Forget button's label is now `Forget <key>`. Before it read `Forget change to <key>`, which was wrong for a saved fact. No existing test pinned the old label.
- "What I remember" is closed by default (it was an always-open list). A pending change, and the "Memory unavailable" warning, stay visible while it is closed.
- The Past chats sheet opens by itself when the chats cannot be loaded or a new chat cannot be started, so New chat stays reachable.
- The plain status line "Waiting for a reply..." is still in the DOM for screen readers but is clipped while the typing card is visible (`:has()`; where `:has()` is not supported both lines show).
- (443cb6b6) A reply that carries `profileFactsUsed` shows no From your profile row to an anonymous visitor. The anonymous API schema rejects that field, so only a partner's own proxy could have sent it.
- (443cb6b6) Before the memory has loaded, the What I remember sheet shows "Not loaded yet." instead of nothing.

### Defect found and fixed inside this unit
In a real browser at 360 px, with the What I remember sheet open, the helpline line (14416 / 112) was cut off at the bottom of the panel (contract [W2], D-110). Cause: the memory box was `flex:none` with a max-height and pushed the fixed-height panel's last rows out. Fix: `.memory{flex:0 1 auto;min-height:0;...overflow-y:auto}` and `flex:none` on `.foot`, `form`, `.head`, `.sessions`. Pinned by source assertions in the T-068 footer test and re-measured in the browser in 12 combinations (report.json).

## Acceptance criteria and evidence
Dual check: no (the diff is rendering and one pure normaliser; no auth, tenancy, key handling or data-write line changed, see "What changed". New untrusted fields are rendered, `profileFactsUsed` and per-claim source ids, so the checker is asked to attack that path.)
Round: 1 (est 15 min)
SERIAL: single unit waits on nothing; one product file with one owner, so there is no second builder to run in parallel.
Final sha for every check below: 443cb6b6 (commits after it on this branch touch only files under qa/).

Tests[A1]: floater.test.js "T-068 header: a round mark sits before the title; an anonymous visitor gets no Past chats / What I remember buttons"; "T-068 sheets: signed in, the header adds Past chats and What I remember before the mode toggle; each opens its sheet, one at a time, and closes it again"; "T-068 sheets: when the chats cannot be loaded, or a new chat cannot be started, the Past chats sheet opens by itself so New chat is reachable"; "T-068 tap targets: Close, the new-window button, the text box, Send and the mic keep the 44 px they had in v1.1.0, also at phone width" - they mount the real widget in the fake DOM in key mode and in signed-in mode and click the changed header buttons (`sheetButton`, `setSheets`); the tap-target test reads the size rules in `css` (source text, so the real sizes are measured in the browser run below).
Tests[A2]: floater.test.js "T-068 welcome: the first open shows one welcome card that names the Virtual Counsellor and says it is an AI that can make mistakes" - opens the real panel and reads the first message (`open`).
Tests[A3]: floater.test.js "T-068 answer card: each claim is a row with its own source chips; a web source is a safe link; an unverified claim is tagged; the sources row lists every source"; "T-068 answer card: the profile facts an answer used are shown as a From your profile row, with where each came from"; request.test.js "T-068: a reply keeps which sources back each claim, and the profile facts it used" (unknown ids, non-lists, `__proto__` / `constructor` ids, duplicate ids, an undefined origin, caps of 10 facts, 128 and 200 chars); floater.test.js "T-068 answer card: without a signed-in student there is no From your profile row, even when a reply carries profile facts"; request.test.js "T-068 answer card: a profile value that had to be cut ends with an ellipsis, so it does not read as the whole value" (201 characters, exactly 200, and a two-unit character at the cut) - they feed replies through the changed `normalizeReply` and `showReply`.
Tests[A4]: floater.test.js "T-068 memory: a pending change is a Should I remember this? card that stays visible while the What I remember list is closed"; "T-068 memory: an empty memory says so in the list, and a memory that cannot be read is said outside the closed list"; "T-068 sheets: the What I remember list is there before the memory has loaded, after a rebuild and during a chat switch, so the open button never points at nothing" - signed-in mount with a fixture transport, the changed `refreshProfile`, `selectThread` and `factsSheet`.
Tests[A5]: floater.test.js "T-068 loading: while an answer is on its way the typing indicator also says so in words; another wait uses a neutral line" - reads the typing card during a held reply (`setBusy`); "T-068 tap targets: Close, the new-window button, the text box, Send and the mic keep the 44 px they had in v1.1.0, also at phone width" - the composer's size rules in `css`.
Tests[A6]: floater.test.js "T-068 footer: two lines, the north-star line and the helpline with 14416 and 112, for anonymous and signed-in alike" (also pins `.memory{flex:0 1 auto;min-height:0;...overflow-y:auto`, `.foot{flex:none;`, `form{flex:none;` in the source) - the footer built in `mount` and the rules in `css`.
Tests[A7]: floater.test.js "T-068 theme: the default colour is Vidysea navy, a partner colour still overrides it, and no font or stylesheet is fetched"; config.test.js "title and colour have defaults, are trimmed and capped, and a bad colour falls back" - `DEFAULT_COLOR`, `parseConfig`, `css`.
Tests[A8]: floater.test.js "VA18: VERSION is 1.2.0 (T-068 layout) and the hosted name keeps major 1"; "the file version matches package.json; the hosted name carries the major" - `VERSION` and package.json.

Commands were run with absolute paths to these files in the worktree `D:/vc/.worktrees/widget-stitch-layout`; they are written relative to it here.
Pre-check[A1]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[A2]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[A3]: 443cb6b6 `node --test apps/widget/tests/floater.test.js apps/widget/tests/request.test.js` -> exit 0, 85 passed, 0 failed
Pre-check[A4]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[A5]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[A6]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[A7]: 443cb6b6 `node --test apps/widget/tests/floater.test.js apps/widget/tests/config.test.js` -> exit 0, 82 passed, 0 failed
Pre-check[A8]: 443cb6b6 `node --test apps/widget/tests/floater.test.js` -> exit 0, 70 passed, 0 failed
Pre-check[regression]: 443cb6b6 `node --test "apps/widget/tests/*.test.js"` -> exit 0, 150 passed, 0 failed (the whole `apps/widget` test folder, 5 files: the touched package, not the repo suite). No full suite was run.
TDD red run, first commit (tests written before the code change): the 12 new tests and the changed version and colour pins failed against v1.1.0; the rest of the folder stayed green.
TDD red run, second commit: the 4 new tests and the changed `aria-controls` line (5 failures) failed against eb88fec6 for the expected reasons, then passed after the change.

### Falsification (one change per copy, never in the bound tree)
Runners: scratchpad `falsify/run.cjs` (the first commit's 10 mutants) and `falsify/run-r2.cjs` (6 mutants for the second commit). Each copies `apps/widget` per mutant into a throwaway folder on D:, applies one string replacement found exactly once, and runs the tests in the copy. Both were run on 443cb6b6; result files `falsify/result-r1set-443cb6b6.json` and `falsify/result-443cb6b6.json` in the session scratchpad.
Control (unmutated copy): tests 102, pass 100, fail 2. The 2 reds are in every copy and are caused by the copy, not by the code: the copy holds only `apps/widget`, and "S13 release URLs keep the widget and voice on one immutable commit ..." and the file `tests/voice.test.js` read files outside that folder. In the real tree both are green (150/150). Each mutant below adds its own reds on top of those 2.
Falsify[A1]: `.pop,.close{width:44px;height:44px}` -> 38 px -> the T-068 tap targets test fails. Also, from the first commit and still red on 443cb6b6: `if (auth) {` -> `if (true) {` before the sheet buttons -> the T-068 header test fails, and "VA18 toggle by keyboard ..." with it.
Falsify[A2]: the `welcome` class is not added -> the T-068 welcome test fails.
Falsify[A3]: `if (auth && r.profile ...` -> `if (r.profile ...` (an anonymous visitor gets the row) -> the T-068 "without a signed-in student" test fails. Second mutant, the ellipsis is not added -> the T-068 ellipsis test and the 200-character pin fail. From the first commit, still red: a claim's own sources set to `[]`; an undefined origin echoed.
Falsify[A4]: the list is not built at mount -> the T-068 "list is there before the memory has loaded" test fails. Second mutant, `aria-controls` back to `vc-memory` -> that test and the T-068 sheets test fail. The first commit's A4 mutant (`facts.hidden = false`) no longer has a site: that line is now inside `factsSheet`; it was not re-run.
Falsify[A5]: `.send ... min-height:44px` -> 42 px -> the T-068 tap targets test fails. From the first commit, still red: the typing text always empty -> the T-068 loading test fails.
Falsify[A6]: the helpline span not appended -> the T-068 footer test fails, and "VA18 unchanged: key mode sends X-VC-Key ..." with it. Second mutant, `.memory{flex:none;` put back -> the T-068 footer test fails.
Falsify[A7]: `DEFAULT_COLOR` back to `#1f5fbf` -> the T-068 theme test and the config defaults test fail.
Falsify[A8]: `VERSION` back to `1.1.0` -> the VA18 version test and the package.json match test fail.

### Browser evidence (builder's own run)
On 443cb6b6 (run on the working tree that was then committed unchanged): `qa/evidence/browser-widget-stitch-layout-2026-11-21/report.json` plus 12 screenshots. Stub server (port 5181, a fixture) at 360x640 and 1280x800; anonymous on the demo page, signed-in through an in-page mount with a fixture fetch. Measured: Close 44 x 44 and the new-window button 44 x 44 at both widths; text box, Send and the mic 44 px high; toggle 36 px high; sheet buttons 34 x 38 at 360 px and 38 x 38 at 1280 px; header overflow 0 px; composer and the 14416 / 112 footer inside the panel in all 12 states; each sheet button's `aria-controls` resolves to an element; an anonymous reply carrying `profileFactsUsed` shows no profile row; a 400-character profile value is shown as 200 characters ending with an ellipsis. Page errors: 0. report.json is a hand-made summary of the tool output.
On eb88fec6 (first commit): `qa/evidence/browser-widget-stitch-layout-2026-11-20/report.json` plus 24 screenshots. Pages on the stub server (port 5181) at 1280x800, 380x640, 360x640, 360x520; signed-in states through an in-page mount with a fixture fetch. 16 interactions recorded: 15 pass, 1 recorded as not passing and accepted as a known limit (title ellipsis in a 329 px panel with both sheet buttons and the voice toggle). Console errors: 3, none from widget code. The header and composer sizes in those screenshots are the old ones.

## Not done, stated plainly
- No run against the real API with this file. The local API's Gemini key is at its spending cap and the demo page uses the stub key. Signed-in states were driven with fixture replies.
- The 401 `revoke` state was not opened in the browser this round (unit test "401 -> unavailable (chat unavailable)" covers the code path).
- In the 20 Nov folder, screenshots 01-08, 10 and 11 predate the last three style changes of the first commit, and all 24 predate the second commit. The 21 Nov folder shows the final sizes.
- The 21 Nov browser run did not re-open the crisis, no-answer, rate-limit and error states; the second commit does not touch them. The list "before the memory has loaded" is too fast to catch in the browser; the unit test covers it.
- Only Chromium was used; no real phone.
- Known limits left in place and written in the README: message text and claim rows repeat each other with real replies (the API builds the message from the claims; [W2] requires both); title ellipsis in the most crowded phone header; the conversation shrinks to about 24 px on a 360 x 640 phone while the What I remember sheet is open with a long list (measured again on 21 Nov: 24 px with 8 facts and one pending change). Whether to cap that sheet lower is a product decision for Umesh; it was not changed. The two sheet buttons are 38 px, 34 x 38 px in a narrow phone header; this is deliberate and written in the README.
- No `docs/DECISIONS.md` entry on this branch: codex/vc-completion has uncommitted changes to that append-only file, so the entry is owed at merge there, with the next free id.
- The senior-engineer review ran on eb88fec6 (Warning). Nobody other than the maker has looked at 443cb6b6. The reviewer's three open questions are not addressed: `:has()` on browsers without it (Firefox before 121), a pending-change card that arrives while the sheets are closed is not in a live region (not new in v1.2.0), and the sheet height above.
- Review test gaps still open: memory sheet open across a chat switch (only the list's presence is tested), `selectThread` replaying `profileFactsUsed`, `fitHead` after `voiceFailed`, Esc with a sheet open.

## Asks for the checker (outcome, not construction)
1. Open the widget in a real browser yourself, anonymous and signed-in, at desktop and 360 px, and say what a visitor sees for an answer, a no-answer, a crisis reply, a rate limit and an error. Do not accept the screenshots here as proof.
2. Attack the new untrusted inputs: `profileFactsUsed` keys and values, claim `sourceIds`, source titles and addresses (markup, `javascript:` and `data:` addresses, `__proto__`, very long strings, wrong types). Nothing may run, no unsafe link may be a link, nothing may be read from the prototype.
3. Check that the 14416 / 112 line can never leave the panel: small heights, long memory lists, both sheets, voice mode, a long title.
4. Check that an anonymous visitor is never shown the signed-in buttons or sheets, and that a crisis reply is still a crisis block.
5. Keyboard and screen reader: reach and operate both sheet buttons, the card's Confirm and Reject, Correct and Forget; `aria-expanded` matches what is open.
6. Second commit: measure the tap targets yourself in a browser at 360 px and at desktop width (the unit test only reads the size rules in the source). Check that the element each sheet button names in `aria-controls` exists in every state you can reach, that an anonymous visitor cannot be shown a From your profile row, and that a cut value cannot hide a harmful ending or split a character.
7. The senior review notes (`qa/evidence/widget-stitch-layout-senior-review-20261121.md`) are one reviewer's reading of the first commit, not a check result. Form your own verdict lines first.

## Metrics
Metrics: start=2026-11-20T21:45:27+05:30 end=2026-11-21T19:00:58+05:30 builder_min=81 check_min=unavailable wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=0 mutations=25 cycle=0 policy=proportional-verification/2026-10-19.17 tokens=unavailable
builder_min is 55 for the first commit plus 26 for the second (2026-11-21, from the gate note at 18:34:58 to the clock read at 19:00:58 IST). mutations: 10 on eb88fec6, then 9 of those re-run and 6 new ones on 443cb6b6.
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
