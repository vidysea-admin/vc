# counsellor-panel (T-072): verdict

Verdict: PASS
Cycle checked: 0
Checker: /checker, fresh context, ONE checker (tier L, route floor contracts, dual false, recomputed by me). Head checked: e6adea72 (product code identical to 60bc3423: `git diff 60bc3423..HEAD` over apps, packages, mcp, skills, config, scripts is empty). Base 9256b85a. Policy proportional-verification/2026-11-22.19. Contract: B25.1 to B25.13 in qa/contracts/counselling-engine.md.

## Plan (written first, followed)
1. Recompute the route; read the diff scope (12 files, B25.10). 2. Re-run the manifest verify commands in the bound tree through the test lock (one round). 3. Falsify in throwaway copies on D: (one single-hunk edit per row, green-before then red-after, single test node). 4. Mode D in my own browser on port 3193, one walk per persona. 5. Prove the two late repairs in the browser. 6. Settle the B25.12 [PROPOSED] mark. 7. Verdict, ledger, checkpoint, narrow commit.
SERIAL: lock rounds waited on the one-slot test lock (other agents held it); no parallel test runs.

## Scoreboard
- Route recompute: tier L, dual false. Matches the dispatch.
- Verify re-run (my own, bound tree, one lock call): cards-api, cards-ui, ui, api, session-api, new-session-ui: 90 tests, 90 pass, 0 fail; tsc --noEmit exit 0. Full-suite trigger: none (scope is 12 files in apps/web; no shared engine or db file changed).
- Falsification in copies, outside the bound root: 13 single-hunk edits, each green-before then red-after as one test node (see CAPABILITY-COVERAGE).
- Mode D: all six persona walks done in the browser, en and hi; console page errors 0; only origin 127.0.0.1:3193.

## CAPABILITY-COVERAGE (13 of 17 table rows reproduced by me; every changed criterion has at least one red)
All are red-after with the green-before run in the same copy. "Fired" is the assertion that failed.
- M1 B25.1: chip shows the title label. Fired: "en: Reference screen chip".
- M2 B25.2: details no longer open. Fired: sources open without a click (strict-equal).
- M3 B25.3: view cap .max(4). Fired: "no card at all" (never renders more than three cards).
- M4 B25.4: escalated view also carries message. RED, but by a ZodError (Unrecognized key message) from the strict view schema, not by the test's own message-absence assertion. The guard that stopped it is real, so B25.4 holds; recorded as a low instrument gap (ISS-counsellor-panel-7).
- M5 B25.5: refused answers 503. Fired: refused result becomes 403 (strict-equal).
- M6 B25.6: Hindi cardSources loses Devanagari. Fired: "hi.cardSources has no Devanagari".
- M7 B25.7: English cardSources becomes "Useful sources". Fired: "no feedback anywhere" / en.cardSources.
- M8 B25.8: quiet opens ticked. Fired: "the page opens unticked even if the request said quiet".
- M9 B25.9: the live runtime gets liveCards. Fired: "createLiveRuntime wires no cards". Note: my first M9 edit string did not match, and the second green-before crashed with a native stack (environmental: RAM and C: exhausted). Rerun once on a fresh copy: green, then red.
- M11 B25.11: success response drops no-store. Fired: strict-equal actual null, expected "no-store".
- M13 B25.13: concern turn becomes a crisis turn. Fired: "the demo window is not escalated or refused" (actual escalated, expected ok).
- P1 B25.8: remove the latest-id guard. Fired: "only the latest request's view is ever shown".
- P2a B25.8: disabled while busy. Fired: "busy must not set disabled: a disabled button under focus drops focus to the page".
Not reproduced by me: P2b, P3 (aria-live), P4 (toggle sends true), M10 (scope guard; I read the 12-file diff scope myself instead), B25.12 (no instrument by design). The 400 path of B25.3 has no mutant; M3 is the floor falsification for B25.3. Floor met; 13 runs, inside the cap.

## LIVE-BROWSER
Evidence: qa/evidence/browser-counsellor-panel-2026-11-22-checker/ (report.json, five PNGs) and one persona-walk.md per persona under qa/evidence/persona-counsellor-panel-*/. App: next dev --webpack on 127.0.0.1:3193, demo mode, synthetic tenant only, PID 10572 started and stopped by me (taskkill /T of that PID only).
- Hindi home to live link: ok; 3 cards, Sources open with quote, counts 2 held, 0 hidden, 3 dropped; card text English under Hindi labels (known finding).
- English: chips, 3 details all open, 1 button, 1 input, quiet unticked on load, aria-live polite.
- Quiet on: one check-in card, hidden 4. B25.13 measured at this head: 3 shown, 2 held, 3 dropped, hidden 0 (4 with quiet on), matching the manifest.
- Late repair 1 (newer request wins): first answer delayed 4 s, quiet ticked then unticked 300 ms later: bodies quiet [true,false]; the slow older answer arrived last and did NOT overwrite; box unticked, 3 cards, hidden 0.
- Late repair 2 (Refresh keeps focus): Enter, Enter, Space during a 2.5 s answer: document.activeElement stayed on the button, no disabled attribute, aria-disabled true while busy, exactly 1 request.
- Hostile bodies (own): {}, turns [], extra key, string, null, malformed JSON, duplicate turnId, 201 turns: all 400 with no-store; unknown student id: 403 no-store; crisis turn: 200 with level and turnId only, no message or matched in body or page source.
- Hostile content (own): XSS strings in a quote and two source ids render as literal text, 0 img elements, 0 alert calls; a script-like or 10,000-char prompt is refused by the B1 refine and the panel shows the unavailable state; a 4-card view shows unavailable (not cut to 3); a 500 with a text body shows unavailable and the text is not on screen.
- Mobile 390 px: scrollWidth 375, no horizontal scroll with real demo data. Same-origin network only. Page console errors 0 (the console lines I saw came from my own deliberate hostile requests).
- Not done: a screen reader, a Hindi-reader review of wording, a browser walk through a fake runtime for escalation, 403 and 503 (covered by test and by my mocked route answers).

## B25.12 [PROPOSED] mark: settled
Gate file qa/gates/counsellor-panel-voice-persona.md carries Umesh's chat answer: "haan voice wala medium finding chalega?". I read "haan" as yes (he repeated the recommended default; the maker told him the same reading and one word reverses it). The mark is removed from the contract and an Amendment-log entry added. Voice for gaurav-bhaiya stays a medium finding (ISS-counsellor-panel-6) with a Candidates row in qa/QUEUE.md, and does not block this PASS.
HUMAN_GATE-REQUEST: none open. (If Umesh meant the question mark as a no, one word reverses it and the unit then needs counsellor-side voice input as its own planned unit.)

## Findings (none is a FAIL; all low or accepted; evidence-to-block applied)
- ISS-counsellor-panel-1 low: unknown-error 500 has no explicit no-store (route.ts:21, cards-service.ts:76); B25.11 reads "every response"; the tests cover 200, 400, 403, 503. The failure path is Next's default 500, which carries no body of ours and no secret. Recorded, not blocking.
- ISS-counsellor-panel-2 low: a 10,000-char unbroken quote makes the page about 81,687 px wide (.quote at globals.css:70 has no overflow-wrap).
- ISS-counsellor-panel-3 low: no request or per-turn size cap (a 200 KB turn returns 200).
- ISS-counsellor-panel-4 low: page.tsx:21 can 500 the whole home page.
- ISS-counsellor-panel-5 low: issuesOf echoes request key names into the 400 body (escaped).
- ISS-counsellor-panel-6 medium: no voice input for gaurav-bhaiya (accepted by the gate).
- ISS-counsellor-panel-7 low: mutation instrument gaps (400 path, M4 fired by the schema).
- ISS-counsellor-panel-8 low: environmental, C: and RAM exhaustion; one native crash on a copy, passed on rerun.
No contract clause failed. The one uncovered path of "every response" (B25.11) is a low row, per policy .19 (a wording or coverage finding is a low row, FAIL only on a criterion).

## Left behind (mine, not deleted)
D:/_chk_counsellor_panel/ (base/, m/, m2/, m3/, m4/ copies, each with node_modules, root node_modules and skills junctions to the bound tree, so never rm -rf them; remove the junctions with rmdir first), run-mutants.mjs, round1.sh, round3.sh, round4.sh, logs and mutants*.json, next.log, next.err, next.pid. .playwright-mcp files under D:/vc. No process of mine is running.

Metrics: start=2026-11-22T22:00:35+05:30 end=2026-11-23T10:59:38+05:30 builder_min=unavailable check_min=unavailable wall_min=85 agent_min=unavailable blocked_min=45 suite_runs=2 repeat_runs=1 mutations=13 cycle=0 policy=proportional-verification/2026-11-22.19 tokens=unavailable
