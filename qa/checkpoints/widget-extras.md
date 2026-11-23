# Checkpoint - widget-extras (Mode A, cycle 0, M)
Written 2026-11-23T11:48:30+05:30. Code head judged: c98fb9c7 (the apps/widget tree is identical at HEAD a7390b3e, which adds only qa files). Policy proportional-verification/2026-11-22.19.

## Completed checks (evidence identity: command + scope, code = apps/widget at c98fb9c7, lock slot 0, node v24.13.1, Chrome via the playwright package under D:/node_modules, TEMP on D:)
1. Floor recompute: `tick.mjs --route 259d3f48..c98fb9c7` gave {"floor":null,"dual":false,"rules_fired":[]}; tier M stands; merge-base of HEAD and integrate/vc-22nov is 9256b85a.
2. Five widget test files, one lock call: `node --test tests/config.test.js tests/floater.test.js tests/request.test.js tests/hosting.test.js tests/voice.test.js` (cwd apps/widget) gave exit 0, 189 tests, 189 pass, 0 fail, 0 skipped; the 7 real-browser tests ran (not skipped). Summary: qa/evidence/widget-extras-2026-11-23-checker/five-files-run-summary.txt.
3. Falsification floor W5-W13: nine copies under D:/_chk_widget_extras/m/<id>, one test node each (--test-name-pattern), green before, one-hunk edit, red after: all nine red on the named assertion. qa/evidence/widget-extras-2026-11-23-checker/falsification-results.txt.
4. W14 diff scope: 259d3f48..c98fb9c7 is the 7 listed files; the only removed test lines are the three VERSION lines; no pop-out hunk.
5. Step 4c: the whole src/vc-widget.js diff was read.

## Remaining (mandatory)
- Mode D live browser run. The driver is written and syntax-checked but NOT run (the RAM gate failed 5 of 5 reads). Run it with: `VC_TESTLOCK_SLOTS=1 bash D:/vc/scripts/vc-testlock.sh bash D:/_chk_widget_extras/roundC.sh` (a copy of the driver is in qa/evidence/widget-extras-2026-11-23-checker/modeD.js; it writes qa/evidence/browser-widget-extras-2026-11-23-checker/report.json). Estimate: 4 min of run plus the lock and RAM wait.
  The driver judges: W6 computed-colour parity against v1.2.0 re-captured from git 9256b85a; W7 contrast, the auto flip, distinct crisis/tag/error; W5 hostile attribute values through the real script tag; W8 page layout at the six sizes; W9 12 combinations at 7 sizes; W10/W11 the picture; W12 the storage spy and external requests; W13 the demo switches; persona walks at phone width.
  First things to prove: (a) a label whose measured text length is 0 (a key or value of U+0000, or an empty key) gets no textLength attribute while a plain label does, so the picture's attribute-name set may differ from a plain value's (contract W11 hostile-values line; the manifest's own review finding 2 names the empty key); (b) ISS-widget-extras-2.

## Retry 1 (2026-11-23 12:12 to 12:22)
Remaining list above is now DONE: Mode D ran (qa/evidence/browser-widget-extras-2026-11-23-checker/report.json, 69 checks, 68 pass, 1 low: empty key has no textLength). `git diff --name-only c98fb9c7 HEAD` outside qa/ is empty, so the test and falsification identities above are unchanged. Verdict PASS in qa/verdicts/widget-extras.md; the earlier BLOCKED-PROCESS is qa/verdicts/widget-extras.r0-1.md.
