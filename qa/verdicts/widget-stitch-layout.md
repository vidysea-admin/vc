# Verdict: widget-stitch-layout (T-068), cycle 1 repair check
Checker: fresh subagent, bound to D:/vc/.worktrees/widget-stitch-layout. Date: 2026-11-22. Policy-Version: proportional-verification/2026-10-19.17. Cycle checked: 1. Repair base 443cb6b6 (checked: ancestor of HEAD). Final code sha 17b70507; manifest d1791b7a.

## Check plan
TIER: M (shared rendering CSS in one product file; one coordinator, no dual check). Failed criterion A6 (F1). Plan: own real-browser geometry grid on 17b70507, 443cb6b6 (before) and da97efbb (base); states; invariants; A1 keyboard re-check; the new geometry test; README claims; repair diff in full (4c); scope scan. The instrument is my own script (qa/evidence/widget-stitch-layout-checker-c1/measure-c1.cjs): a blank page with the widget injected and a fixture fetch. It is a fixture, not the stub server and not the real API.

VERDICT: PASS
SCOREBOARD: 8/8 criteria met (A6 re-measured, A1 re-checked, A5 composer sizes re-measured, A2 A3 A4 A7 A8 keep cycle-0 results), invariants I1-I4 hold
- A6 MET. The helpline (the text with 14416 and 112) is fully inside the panel, uncovered at every corner and centre of its text lines, and not clipped by any overflow ancestor. Font 11.84 px and colour rgb(10,30,68) are the same as on 443cb6b6 (line height 15.4 px instead of 16.6 only under 420 px high). Full grid of 320 cells (8 widths 320 to 1280 by 8 heights 280 to 640 by 5 modes): every cell from 300 px high up is inside. 443cb6b6 failed 136 of the 320 cells and the base 109.
- Width 360, helpline bottom minus panel bottom px / footer height px / conversation height px (negative = inside). The same table for 443cb6b6 and the base is in qa/evidence/widget-stitch-layout-checker-c1/table-360.md.

| mode | 300 | 320 | 340 | 345 | 400 | 640 |
|---|---|---|---|---|---|---|
| anon | -4.4/69.6/12.4 | -4.4/69.6/32.4 | -4.4/69.6/52.4 | -4.4/69.6/57.4 | -4.4/69.6/112.4 | -8.6/81.3/312.3 |
| voice | -4.4/69.6/20.4 | -4.4/69.6/40.4 | -4.4/69.6/60.4 | -4.4/69.6/65.4 | -4.4/69.6/120.4 | -8.6/81.3/320.3 |
| long title | -4.4/69.6/12.4 | -4.4/69.6/32.4 | -4.4/69.6/52.4 | -4.4/69.6/57.4 | -4.4/69.6/112.4 | -8.6/81.3/312.3 |
| Past chats open | -1.8/69.6/6 | -4.4/69.6/6 | -4.4/69.6/7.4 | -4.4/69.6/12.4 | -4.4/69.6/67.4 | -8.6/81.3/259.3 |
| What I remember open (12 facts) | -4.4/69.6/6 | -4.4/69.6/6 | -4.4/69.6/6 | -4.4/69.6/6 | -4.4/69.6/6 | -8.6/81.3/24 |

Before (443cb6b6), anon at 300/320/340: 43.1/23.1/3.1 px out. Base (da97efbb), anon 300 to 640: inside (-5.1 to -7.5 px, footer 50.1 px).
- Sizes the builder did not measure: widths 320, 375 and 414 at 320 and 340 high, landscape 740x360, desktop 1280x400, in all five modes: all inside (grid file). The base was cut in signed-in at 300 to 345 high; the repaired widget is inside.
- 360x280: the helpline is cut in the repaired widget (anon 9.2 px out, voice 1.2, long title 9.2, signed-in Past chats 18.2, What I remember 9.2) and in the base (anon 14.9 px out). Outside the README guarantee (300 up). See P1.
- States at 360x320 and 360x340 (anon, real clicks): a crisis reply, the typing line during a held reply, a 500 error, a 6-turn long conversation scrolled to its end, a 429 wait. In each the helpline and the composer are inside and Send works; the crisis reply is still a crisis block (class m crisis) with 14416 and 112 in it. Numbers in states-17b70507.json.
- Invariants at 360x640 and 1280x800 (anon, voice, voice with chat, signed-in with each sheet): Close 44x44, new-window 44x44, text box 44, Send 44, mic 44x44, sheet buttons 34x38 (phone) and 38x38, header overflow 0, composer inside, conversation with nothing open 312.3 and 485.5 px (equal to 443cb6b6). All 40 grid cells at 640 px high (the only height in the grid above 420 px) have geometry identical to 443cb6b6.
- Repair diff read in full (git diff 443cb6b6 17b70507: one README line, 4 lines in vc-widget.js, floater.test.js +80 / -0). The only CSS added is one block inside @media (max-height:420px): .head, .log, .status, form, .foot, .sessions, .memory. No rule outside it changed, so nothing changes above 420 px high (measured). Helpline wording and VERSION 1.2.0 unchanged; no storage, cookie, web font, CDN or new request; no package.json or lockfile change; no request-sending line changed.
- A1 re-check, signed-in, keyboard only, 360x640 and 360x400: Enter or Space on Past chats opens its sheet (aria-expanded true), Tab reaches What I remember, Space there switches the sheet (one open at a time, aria-expanded follows), a second press closes it. The aria-controls ids exist in every state. 12 fact rows with their Correct and Forget buttons are present.
- Existing tests: git diff 443cb6b6 17b70507 -- apps/widget/tests removes 0 lines. node --test "apps/widget/tests/*.test.js" on 17b70507: tests 151, pass 151, fail 0, skipped 0, about 26 s (the geometry test ran in Chrome).
- README: the new sentence names widths 320, 360, 400 and 480 and a lowest height of 300 px. My grid agrees at all four widths (and at 375, 414, 740, 1280); at 360 wide below 300 px the helpline is cut (280 confirmed). No contradiction.
- Scope: git diff da97efbb HEAD outside qa/ lists TASKS.md (T-068 row, declared in the manifest at cycle 0), apps/widget README, package.json, src, and three test files. Nothing else.
- Kept from cycle 0 (the repair cannot reach them): A2 welcome card, A3 answer card, A4 memory card and sheet, A7 theme colours and fonts, A8 version and docs. The new CSS block touches none of their rules, and the README only gained the A6 sentence.

## Falsification (in a copy on D:, bound tree untouched, copy deleted)
F-A6: in the short block, form{margin:2px 8px 4px} changed to form{margin:2px 8px 40px} (no source pin covers it). Green before (2 tests pass in the copy). After: the source-pin test stays green and the geometry test goes red because the helpline left the panel (anon 360x300 out 25.2 px, 360x320 out 5.2 px; log falsify-mutant-geometry-red.log). Second edit: require("playwright") renamed in the copy; the geometry test is reported skipped ("no playwright or no browser here, geometry not measured: Cannot find module"), 0 failed, never a pass.

CAPABILITY-COVERAGE: 1/1 rows reproduced
LIVE-BROWSER: qa/evidence/widget-stitch-layout-checker-c1/ (Chrome headless via playwright from D:/node_modules, own script, fixture fetch)
ISSUES-WRITTEN: none (PROPOSED-ISSUE lines below; the maker files them)
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
EXPLANATION: The repair puts the helpline inside the panel at every measured width and mode from 300 px high up, on my own measurement, and leaves every size above 420 px high exactly as it was. The new geometry test really measures: a mutant that no pin covers turns it red.

PROPOSED-ISSUE: P1 low: at 280 px high (360 wide) the helpline is cut in the repaired widget (anon 9.2 px out; signed-in with Past chats open 18.2, with What I remember open 9.2). Base at 360x280: anon 14.9 px out; signed-in the base helpline was inside only because the panel had scrolled its header (title and Close) above the panel (shot-base-auth-360x280.png), and from 300 to 360 px high the base signed-in helpline was cut by 62.9 down to 4.9 px. I judge it not a regression (below the README limit, and the base had its own cut), but the maker may want to look.
PROPOSED-ISSUE: P2 low: at 360x320 the conversation is 32.4 px high (base 37.6), 13.9 px while a reply is awaited (base 34.2) and 6 px with a sheet open; the open What I remember sheet is 26.4 px high at 320 and 6.4 px at 300 (base 17). A visitor can still scroll the log, type, send, close the sheet with its button and close the panel (real clicks at 360x300 and 360x320), but little is readable at once. The builder's trade-off is confirmed.
PROPOSED-ISSUE: P3 low: floater.test.js:1209-1211 turns any launch error (broken Chrome, sandbox) into a skip, not only a missing browser. On CI without playwright only the source pins run, so the size guarantee is then unmeasured. The browser also leaks if readFileSync at line 1212 throws before the try. It does close its browser on pass and on fail (finally, line 1268): the Chrome process ids are identical before and after a green run and a red run (pids-before-after.txt).

## Not checked
Firefox, Safari, a real phone, the real API, the stub demo page, a real microphone, heights under 280, widths other than 320, 360, 375, 400, 414, 480, 740 and 1280. Signed-in states used fixture replies. The geometry test takes about 26 s and my run of the same pattern logged 0 requests beyond the local blank page.
Leftovers: none of mine (D:/tmp-c1-falsify deleted). Untouched: qa/evidence/widget-stitch-layout-checker-c0/ (untracked) and D:/tmp-r2-falsify.

Metrics: start=2026-11-22T02:32:22+05:30 end=2026-11-22T09:02:58+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=2 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=unavailable mutants=0 defects_unit=0 defects_6c=0
