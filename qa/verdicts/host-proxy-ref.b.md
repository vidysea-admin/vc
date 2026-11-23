# Verdict host-proxy-ref, coordinator B (Mode A, tier L, cycle 0, resume 1 of 2)

Verdict: PASS
Cycle checked: 0
Resume: 1 (continues the CONTINUE-NEEDED verdict kept as `qa/verdicts/host-proxy-ref.b.r0-1.md`, and the checkpoint `qa/checkpoints/host-proxy-ref.b.md`)
Written: 2026-11-22T22:58+05:30. Policy: proportional-verification/2026-11-22.19. Bound root D:/vc/.worktrees/host-proxy-ref, code head 492444f9 (handler, contract test and both documents unchanged since; HEAD advanced only by my own qa commit 8837c8b2). Base 9256b85a; D3.15 base 4aea79fe.
This is coordinator B of a dual check. A PASS has no side effects: no ledger rows, no goal task closed, no HOLD removed. Findings are PROPOSED-ISSUE lines only. The unit needs both coordinators; this verdict does not close it alone.

## 1. Plan (as run; the first dispatch and the resume)
1. Recompute the floor with `tick.mjs --route 9256b85a..HEAD --root <bound>`: floor L, manifest declares L with dual required.
2. Scope from `git diff --stat 9256b85a..HEAD`: handler, contract test, two documents, qa files only; apps/widget/src untouched, so Mode D is skipped on the diff.
3. Read the 498-line handler in full against D3.1 to D3.13; judge each clause by outcome.
4. Re-run the manifest verify commands in the bound tree through vc-testlock.sh only: contract file, `tsc --noEmit`, `node --check`, widget config canary.
5. Own hostile probe: real Express 5.2.1 mounted on /api/vc with `nodeHandler`, raw-socket requests.
6. Falsification floor in throwaway copies outside the bound root, one single-hunk edit per criterion D3.1 to D3.15, green-before, edit, red-after on the named test; plus 3 beyond the floor (m12b throwing sink, m16 Express `req.url`, m17 `await key()` without the timer). Cap at L is 10: 3 used.
7. One read-only sub-checker (of 2) for scope, removals, docs against code, scans; it ran no tests.
8. Resume: judge m11 to m15 from the already running runner (no new run), read m16 and m17, rule on the inadmissible builder cells, then PASS or FAIL.

## 2. Evidence, clause by clause (code head 492444f9)
Verify commands re-run by me in the bound tree: contract test 67/67 pass, `tsc --noEmit` exit 0, `node --check` exit 0, widget config canary 12/12. Express probe 22 checks, 0 failed. Full handler read: no security or data-loss defect (identity only from `getSession(req).studentId` at line 317, upstream headers built from nothing at line 364, allow-listed body fields at line 156, one plain 502 at lines 387 and 393, key never in a response, header or log, no CORS header). Documents match the handler (sub-checker, re-read by me). Scope clean; only the "Voice sessions are coming" text was removed.

Falsification floor. Every row: copy under the scratchpad (outside the bound root), `green` run clean on the named tests, one single-hunk edit to a file named in "What changed", `red` run in which the named HP test fails. Logs: `qa/evidence/host-proxy-ref-checker-b/mut/<id>-green.log`, `-edit.diff`, `-red.log`; summary in `mut/results.txt`.
| Clause | Row | Edit (single hunk) | Green before | Red after, the test that fired |
|---|---|---|---|---|
| D3.1 routes, methods | m01 | method match line 289 -> `if (false) continue;` | 5/5 | 3 fail, all HP-1 |
| D3.2 identity from the session | m02 | line 317 takes the id from a browser header | 5/5 | 3 fail, all HP-2 |
| D3.3 upstream headers only the allowed | m03 | line 367 copies the browser authorization | clean (teardown note) | 2 fail, HP-3 |
| D3.4 key never leaves | m04 | line 387 appends the key to the 502 | 6/6 | 2 fail, HP-4 |
| D3.5 age and consent | m05 | line 366 sends `String(consent)` | clean (teardown note) | 2 fail, HP-5 |
| D3.6 upstream 401 -> 502 | m06 | line 393 `if (false) {` | clean (teardown note) | 2 fail, HP-6 |
| D3.7 Origin before everything | m07 | line 304 `else if (false)` | 4/4 | 2 fail, HP-7 |
| D3.8 one plain 502 | m08 | line 387 appends `e.message` | clean (teardown note) | 5 fail, HP-8 |
| D3.9 allow-listed fields | m09 | line 156 `Object.assign({}, o)` | clean (teardown note) | 1 fail, HP-10 |
| D3.10 voice mint | m10 | line 410 `out = text` | clean (teardown note) | 2 fail, HP-11 |
| D3.11 no CORS | m11 | line 102 adds an `access-control-allow-origin` header | 1/1 | 1 fail, HP-13 "no response carries an access-control header, and OPTIONS is 404" |
| D3.12a log fields fixed | m12 | line 207 adds a `path` field to the log line | 2/2 | 1 fail, HP-16 "log lines hold only the fixed fields ..." (the throw test stays green, as it should) |
| D3.12b failing sink | m12b | lines 210 to 215 (try/catch) replaced by an unprotected sink call | 2/2 | 1 fail, HP-16 "a log function that throws, or rejects, does not change the response" (the fixed-fields test stays green) |
| D3.13 voice route | m13 | line 353 `/voice/sessionz` | 1/1 | 1 fail, HP-14 "a signed-in student's whole widget journey works through the proxy against the real chat API" |
| D3.14 docs | m14 | docs/partner-integration.md: "The list and profile routes answer" -> "The lists answer" | 3/3 | 1 fail, HP-15 "partner-integration says voice sessions exist, lists the seven routes and the age rule" |
| D3.15 isolation | m15 | handler line 1 adds `const _dep = require('fs');` | 1/1 | 1 fail, the `D3.15:` isolation test |
Beyond the floor: m16 (line 477 `url: req.url`): green 6/6, red 1 fail, HP-17 "mounted on a path (the framework strips it from req.url and keeps originalUrl) ...". m17 (line 270 `await key()` without the timer): green clean (teardown note), red 1 fail, HP-8 "a key function that never settles gives the plain 502 within the session timeout ...". Both go red on the test named for them, so the mount path and the key-resolution timeout are protected, not just present.
Teardown note: several runs (m03, m05, m06, m08, m09, m10, m17 green-before) exit 1 with `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), src\win\async.c:76` after every selected test printed a result line; environmental, judged on the per-test lines. Rows m11 to m16 show no such assertion. The full-file run in the bound tree exited 0.

Clause scoreboard: D3.1 to D3.15 each evidenced by the contract test passing in the bound tree and by a falsification that went red on the named test. No clause failed, none left unverified, including D3.12b that the manifest listed as UNVERIFIED.

## 3. Ruling on the builder's capability cells that are not admissible as written
Template rule: a cell is admissible only as a single-hunk edit to a single file named in "What changed". Quoted verbatim from the manifest, not executed by me:
- M3 (line 158 and table line 180): "M3 the key put in a log line (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:359 and :208` -> red: 7 of 67 tests fail, 2 of them named "HP-4:"" (clause D3.4). Two hunks: not admissible.
- M4 (lines 159, 181): "M4 browser age used and consent sent as false (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:365 and :366` -> red: 4 of 67 tests fail, 2 of them named "HP-5:"" (D3.5). Two hunks: not admissible.
- M5 (lines 161, 183): "M5 the Origin check skipped (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:303 and :304` -> red: 5 of 67 tests fail, 3 of them named "HP-7:"" (D3.7). Two hunks: not admissible.
- M15 (lines 170, 192): "M15 a product source file mentions `host-proxy`, `apps/api/src/main.ts:2` -> red: 1 of 67 tests fail, 1 of them named "D3.15:"" (D3.15). The file is not one "What changed" names and the row is not marked `falsified (unchanged)`: not admissible.
Ruling: none of the four counts toward the floor, and I rely on none of them. The same clauses are covered by my own single-hunk rows on files named in "What changed": D3.4 by m04, D3.5 by m05, D3.7 by m07, each red on the same named test (HP-4, HP-5, HP-7). D3.15 is covered by m15 on the same `D3.15:` test, with one limit stated plainly: m15 trips the "handler has no dependency" assertion of that test, and the "nothing under src, packages or mcp mentions host-proxy" assertion, which M15 targeted, was not exercised by any row of mine. I read that assertion in the test (it scans those trees for the string) and the bound tree passes it, but I did not falsify it. I judge that sufficient for the one-named-falsification-per-criterion floor (the named test fired, on an edit to an admissible file) and list it as P9 for the maker to improve; it does not change the verdict.

## 4. Findings (none blocks; PROPOSED-ISSUE only, no ledger rows written)
PROPOSED-ISSUE P1 (low): the handler header comment, lines 4 to 5, shows `VCWidget.init({ authenticated: true, basePath })`; the widget `init` takes a script element and reads the authenticated mode from its config, so the example is not valid use.
PROPOSED-ISSUE P2 (low): the docs' SameSite "Lax or stricter" advice reads as protection, but a top-level GET without Origin is served by design; the reader should be told the Origin check does not cover it.
PROPOSED-ISSUE P3 (low): the manifest's dual-trigger line cites line 364 (header build); the deciding step is the session-to-student id at line 317.
PROPOSED-ISSUE P4 (low): amend the Capability coverage table: M3 (D3.4), M4 (D3.5) and M5 (D3.7) are two-hunk edits, and M15 edits `apps/api/src/main.ts`, which "What changed" does not list. Replace them with single-hunk rows (m04, m05, m07, m15 in this check are usable models).
PROPOSED-ISSUE P5 (low, closed by this check): D3.12b was UNVERIFIED in the manifest; m12b shows the row goes red on the throwing-sink test.
PROPOSED-ISSUE P6 (low): the voice sentence in the docs was edited inside the existing section 3, so a diff reader sees a change of an existing section, not an addition.
PROPOSED-ISSUE P7 (low): the handler header lacks the literal words "reference, copy into the host"; the meaning is present.
PROPOSED-ISSUE P8 (low, known limits, not defects): the 413 path drains the body, no abort on browser disconnect, no timeout on the request-body read (HP-8 only covers a stalled body after its headers), a GET without Origin is served.
PROPOSED-ISSUE P9 (low): no row falsifies the "nothing under src, packages or mcp mentions host-proxy" sub-assertion of D3.15 in an admissible way; a single-hunk edit to a file named in "What changed" cannot reach it, so either list the touched src file in "What changed" for that row or mark the row as an accepted exception.
HUMAN_GATE-REQUEST: none.

## 5. Notes and disclosures
- Blindness: a directory listing of `qa/evidence/` at the start showed the other coordinator's folder name (host-proxy-ref-checker-a). I did not open it and read no verdict, checkpoint or evidence of the other coordinator.
- First `tick.mjs --route` call ran from the wrong cwd and listed unrelated rules; the result used is the rerun with `--root <bound>`.
- Machine state: C: had 0 bytes free at about 22:53 (a command of mine reported `No space left on device`). I removed my own scratchpad copies (`.../scratchpad/cb`, after unlinking my own junctions with `rmdir`; the repo's node_modules were not touched and still exist), which restored about 377 MB. All logs and diffs of my runs are on D: in the evidence folder and were complete before the cleanup. Anyone running tests on this machine next should read free C: first.
- Lock wait of about 60 minutes in total (the lock is not FIFO) counted as blocked_min, not failure; the m01 to m17 runner was my own and ended at 22:52:47 (`RUN2-DONE`).
- Leftovers (all mine; I deleted nothing I did not create): the scripts in the scratchpad (`runner1.sh`, `runner2.sh`, `mutants.json`, `edit.mjs`, `sum.mjs`, `probe-express.cjs`, `commitmsg.txt`, and `.../tmp` route file `route-b.json`), and the evidence folder `qa/evidence/host-proxy-ref-checker-b/` (committed in this resume). No process of mine is still running. D:/vc/.worktrees/hp-falsify was not touched.

Metrics: start=2026-11-22T20:57:12+05:30 end=2026-11-22T22:58:05+05:30 wall_min=~58 agent_min=~65 blocked_min=~60 suite_runs=0 repeat_runs=0 mutations=18 cycle=0 resumes=1 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=n/a mutants=3 defects_unit=0 defects_6c=0
