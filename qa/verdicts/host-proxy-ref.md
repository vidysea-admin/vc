# Verdict: host-proxy-ref (coordinator A) -- PASS
Cycle checked: 0
Checked: 2026-11-23T11:20:00+05:30
Code head: 492444f9 (handler sha256 cbaf63f2..., contract test sha256 577c8fc9...). Base 9256b85a. Policy: proportional-verification/2026-11-22.19. Mode A, tier L, dual (this is coordinator A; no side effects, findings are PROPOSED-ISSUE lines only).

## Check plan and what I did
1. Static: handler (498 lines) read in full against D3.1 to D3.15; the doc section and the widget README read against vc-widget.js. D3.15 scope diff (vs 4aea79fe): only the handler, the contract test, docs/partner-integration.md, apps/widget/README.md; qa/contracts differs only by checker commit 3d43a596; no importer but the test; no dependency or lockfile change; no key literal or address.
2. Own runs at 492444f9, through vc-testlock.sh, output on D: (evidence folder): contract file 67 tests, 67 pass, 0 fail, 0 skipped; partners 78/78; partner-voice 40/40; partner-openapi 15/15; widget config.test.js 12/12; node --check exit 0. No skip.
3. Hostile probe (own script, Express 5.2.1 mounted path, hostile headers and paths, chunked 300 KiB body, hostile upstream answers, hung session and key functions, bad construction): 22 rows, 21 ok, 1 not ok, judged below as a probe miscount.
4. Falsification, floor of one per changed criterion (D3.1 to D3.15), 15 runs, strictly sequential, each in its own throwaway copy on the scratchpad, single named test node. Green-before: each copy's handler (or doc, or widget source) and contract test are byte-identical (sha256) to the bound tree, whose full file ran 67/67 above; after the red run the file was restored and re-hashed equal. Red-after: the named test fails with an assertion.
5. Floor recompute: `tick.mjs --route 9256b85a..492444f9` gives floor L, dual false (only rule fired: contracts). Judged at the higher of the tool and the manifest: tier L, dual, as the manifest cites a dual-trigger line (auth, vc-host-proxy.js:364). The tool does not see that line; the gap is a finding, not a failure.
6. Test-selection review (below). Mode D not applicable (apps/widget/src untouched).

## Falsification table (15 of 15 red, 0 survive)
| Criterion | Mutant (one hunk) | Red on |
|---|---|---|
| D3.1 | M11 method check removed | HP-1: DELETE /threads/t1 status 200, expected 404 |
| D3.2 | M1 session student id replaced by browser header value | HP-2: upstream url carries the victim id |
| D3.3 | M2 browser authorization copied upstream | HP-3: upstream authorization is the browser's, not the server's |
| D3.4 | M3 key added to a log line | HP-4: key found in a log line |
| D3.5 | M4 age and consent forced to defaults | HP-5: "age -1 is left out" |
| D3.6 | M6 upstream 401 branch disabled | HP-6: status 401, expected 502 |
| D3.7 | M5 Origin check removed | HP-7: R1 Origin "null" status 200, expected 403 |
| D3.8 | M7 502 body carries the error message | HP-8: body names the upstream host |
| D3.9 | M8 whole browser body forwarded | HP-10: upstream body holds quest, memoryConfirmation |
| D3.10 | M9 mint answer loses the threadId overwrite | HP-11: deep-equal on the mint answer |
| D3.11 | M10 access-control header added | HP-13: R1 carries access-control header |
| D3.12 | M12 route path added to a log line | HP-16: log line has "path" |
| D3.13 | M13 wrong voice route upstream | HP-14: journey gets 500, expected 200 |
| D3.14 | M14 age-rule sentence cut from the doc | HP-15: age rule text missing |
| D3.15 | M15 handler name written into apps/widget/src | D3.15 isolation test: widget source mentions the handler |
All 15 restored and re-hashed equal. Extra manifest mutants (HP-17 mounted path, never-settling key function, throwing log sink) were not re-run by me (beyond my floor); an earlier 18-copy attempt died green-before with V8 out-of-memory (environmental, logs `mut-M*-green.out`, not used). The manifest's rows for D3.12 throwing sink and D3.15 scope are my floor rows' siblings: my D3.12 row (M12) and D3.15 row (M15) are admissible and cover the clauses named; the manifest's D3.15 row edit (apps/api/src/main.ts) is outside What changed, inadmissible, not run, ruled out (my M15 covers D3.15 instead).

## P2 probe row ("upstream: 8 calls", observed 7): probe miscount, not a product defect
The probe sends 8 requests; the first is `GET /threads?` (empty query), which the handler refuses with 400 before any upstream call (D3.1 and the strict query rule). The same run's "P2 statuses" row lists 400 for that request and 200 for the other seven; the "P2 logs fixed shape" row, which passed, counts 8 log lines (1 refused + 7 forwarded). So 7 upstream calls is the correct count and the missing call is the refused `GET /threads?`. The same row's substantive part passed: `bad: []` (every upstream call had only allow-listed headers, session student id stu-A, session age, no browser key, no method override). My expected count was wrong.

## Probe findings of note (all as designed)
Express mount: 11 hostile paths never reach upstream (404 or fall through); body parser first does not hang; chunked 300 KiB body is 413 with no upstream call and the next request is fine; key in header, body, or \u escapes of an upstream answer gives 502; stall after headers and an endless body give 502 within the timeout cap; a hung getSession gives 401 and a hung key function gives 502, neither reaches upstream; key rotation uses the function value; 8 hostile constructions throw the config error with no key in the message. Informational: a client that stalls its request body holds the handler for the host's own server timeout (no handler timer; already in the manifest's Not done).

## Test-selection review
The contract file is the right primary test: Part A pins each clause with a recording fake fetch, Part B runs the real chat and voice handlers behind a loopback server. Each clause row in the manifest names a test that fired in my falsification, so no row is a canary that cannot fail. Weaker tests: D3.15's "no dependency" line is `!A || !B` (weak); HP-15 doc tests are regex-based (my M14 shows the age-rule clause is nonetheless enforced). The four other suites are existing canaries and ran green. No missing selection that changes the verdict.

Metrics: wall_min=40 blocked_min=75 suite_runs=7 mutations=15 cycle=0 policy=proportional-verification/2026-11-22.19

PROPOSED-ISSUE: (low) tick.mjs returns dual:false while the manifest requires dual on the auth line vc-host-proxy.js:364; the router has no rule for a host-side auth handler.
PROPOSED-ISSUE: (low) D3.15 manifest falsification row edits apps/api/src/main.ts, which is outside What changed; D3.12 throwing-sink and D3.15 scope rows were UNVERIFIED in the manifest with no issue id.
PROPOSED-ISSUE: (low) manifest cells M3/M4/M5 say "two hunks" though M4/M5 are adjacent lines.
PROPOSED-ISSUE: (low) checkBasePath is stricter than the widget's own rule; the README snippet omits the voice enabling step.
PROPOSED-ISSUE: (low) no handler-side request-body timer, 413 does not drain, no abort on client disconnect (already in Not done).
PROPOSED-ISSUE: (low) the D3.15 "no dependency" assertion (`!A || !B`) is weak; HP-15 doc tests are regex-based.
