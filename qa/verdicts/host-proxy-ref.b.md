# Verdict host-proxy-ref, coordinator B (Mode A, tier L, cycle 0)

Verdict: CONTINUE-NEEDED
Cycle checked: 0
Written: 2026-11-22T22:35+05:30. Policy: proportional-verification/2026-11-22.19. Bound root D:/vc/.worktrees/host-proxy-ref, HEAD 0d635127, code head 492444f9. Base 9256b85a (merge-base of HEAD and integrate/vc-22nov); D3.15 base 4aea79fe (ancestor of HEAD).
Reason: the 45 minute wall deadline (excluding lock wait) passed with falsification rows D3.10 to D3.15 not yet judged. Evidence that already exists on disk and is still being produced (the lock call is mine and still running) completes the floor with no new lock wait. This is neither PASS nor FAIL: no defect was found, and no unfinished mandatory row is guessed.

## 1. Plan (written first, kept as run)
1. Recompute the floor with `tick.mjs --route 9256b85a..HEAD --root <bound>` (the first run used the wrong cwd, see Notes). Tier L is the floor; the manifest declares L with dual check required and a dual-trigger line.
2. Scope: `git diff --stat 9256b85a..HEAD`, confirm only the handler file, the contract test, two documents and qa files changed, and that apps/widget/src, apps/api/src, packages and mcp are untouched (so Mode D is skipped: no UI change).
3. Read the 498-line handler in full against D3.1 to D3.13 and judge each clause by outcome; read the HP tests that claim each clause.
4. Re-run the manifest verify commands myself, in the bound tree, through vc-testlock.sh only: the contract file (67 tests), `tsc --noEmit`, `node --check`, the widget config test as a canary.
5. Add my own hostile probes outside the test file: real Express 5.2.1 mounted on `/api/vc` with `nodeHandler`, raw-socket requests (double Origin, absolute-form line, dot-segments, encoded slashes, HEAD/OPTIONS, a chunked 200 KiB body, browser identity headers).
6. Reproduce the Capability coverage falsification floor in throwaway copies outside the bound root: one single-hunk edit per criterion D3.1 to D3.15, green-before, edit, red-after, the named test must be the one that fires, plus 3 extra mutants (D3.12b throwing sink, an Express `req.url` mount edit, a `await key()` without the timer). Mutant cap at L is 10 beyond the floor: 3 used.
7. One read-only sub-checker (of the 2 allowed) for scope, removals, docs against code, key and address scans. It ran no tests.
8. Verdict, checkpoint, narrow-pathspec commit.

## 2. Evidence so far (every line is a command I ran or a read I made, at code head 492444f9)
| Item | Result |
|---|---|
| Floor | `tick.mjs --route ... --root <bound>`: floor L, dual false by the contracts rule; the manifest tier L with dual required is at or above the floor: met. |
| Scope | Only `apps/widget/host-proxy/vc-host-proxy.js`, `apps/api/tests/host-proxy-contract.test.ts`, `docs/partner-integration.md`, `apps/widget/README.md` and qa files. apps/widget/src untouched: Mode D skipped on the diff, as the dispatch allows. The only removed doc text is "Voice sessions are coming". |
| Contract test, bound tree | via vc-testlock.sh: exit 0, 67 tests, 67 pass, 0 fail (run1-contract.log). |
| Typecheck, syntax, canary | `tsc --noEmit` exit 0 with empty output; `node --check` exit 0; `tests/config.test.js` 12 pass 0 fail. |
| Express probe | 22 checks, 0 failed (probe-express.log): mounted route reaches `/v1/students/<session id>/chat/threads` with `Bearer <key>` only; browser `studentId`, `X-VC-Student-Id`, `X-VC-Student-Age`, `Authorization`, `Cookie`, `X-HTTP-Method-Override` never reach upstream; ten hostile paths (double slash, trailing slash, case, `%2e%2e`, `..;`, `%2F`, dot-segments, `thread%73`) get 404 or 400 with no upstream call; two Origin lines 403; absolute-form not served; HEAD not served; OPTIONS 404 with no CORS header; chunked 200 KiB body 413 with no upstream call; non-mount path falls through to the app. |
| Handler read in full | No security or data-loss defect found. Identity comes only from `getSession(req).studentId` (line 317); the upstream header set is built from nothing (line 364); body fields are allow-listed (line 156); the key never reaches a response, header or log (lines 205 to 216, 403 to 407); a single plain 502 for every upstream failure (lines 387, 393); no CORS header is ever written (line 102); the voice mint answer takes its `threadId` from the request (line 410). |
| Docs against code (sub-checker, read-only, I re-read the cited lines) | The new sections in docs/partner-integration.md and apps/widget/README.md match the handler on routes, order of checks, status codes and the 502 rule. D3.14 sentences hold, with the P2 and P6 notes below. |
| Scans | No email address in any file I wrote or in the diff beyond the safe domains; the key shape appears only in fixtures built from random bytes. |
| Falsification D3.1 to D3.9 | m01 to m09 each: green-before clean on the named HP tests, single-hunk edit, red-after on the named tests. m01 3/5 red (HP-1 x3), m02 3/5 (HP-2 x3), m03 2/3 (HP-3 x2), m04 2/6 (HP-4 x2), m05 2/2 (HP-5 x2), m06 2/6 (HP-6 x2), m07 2/4 (HP-7 x2), m08 5/7 (HP-8 x2 shown), m09 (D3.9, HP-10) 1/4. In every row the failing test is the one named for the clause. Details: `mut/results.txt`, `mut/<id>-green.log`, `-edit.diff`, `-red.log`. |
| Falsification D3.10 | m10 (HP-11): green 4/5 clean (teardown note below); red-after 2 named tests fail ("the upstream mint call has an empty body ... gains the requested thread id", "the voice mint answer the widget needs has token, wsUrl"). Row complete. |

## 3. Remaining mandatory evidence (why CONTINUE-NEEDED)
| Remaining | State |
|---|---|
| D3.11 m11 (HP-13) | green-before clean (1/1); red-after run in flight at 22:35. |
| D3.12a m12, D3.12b m12b | queued in the same lock call. |
| D3.13 m13, D3.14 m14, D3.15 m15 | queued. |
| Extras m16 (Express `req.url`), m17 (`await key()` without the timer) | queued, beyond the floor (3 of 10 used). |
| Ruling on the builder's inadmissible cells M3, M4, M5, M15 | after the logs are read. |
Estimate: the runner ends at about 23:10; judging and rewriting this verdict then needs about 10 minutes. No new lock wait: every run is already inside the lock call this coordinator started (wrapper PID 37908, mine). The resume only reads `qa/evidence/host-proxy-ref-checker-b/mut/` (`summary.txt`, `results.txt` via `tools/sum.mjs`, and the per-mutant logs). Checkpoint: qa/checkpoints/host-proxy-ref.b.md. Resumes used: 0 of 2.
If a row does not go red on its named test, or the green-before run is not clean, the unit FAILs on that clause, not on this deadline.

## 4. Findings (none blocks; PROPOSED-ISSUE only, no ledger rows written)
PROPOSED-ISSUE P1 (low): the handler header comment, lines 4 to 5, shows `VCWidget.init({ authenticated: true, basePath })`. The widget `init` takes a script element and reads the authenticated mode from its config; the example is not valid use.
PROPOSED-ISSUE P2 (low): the SameSite advice in the docs ("Lax or stricter") reads as protection, but a top-level GET without an Origin header is served by design; the reader should be told the Origin check does not cover that case.
PROPOSED-ISSUE P3 (low): the dual-trigger line in the manifest cites line 364 (header build); the deciding step is the session to student id at line 317.
PROPOSED-ISSUE P4 (low): Capability coverage cells M3, M4, M5 are two-hunk edits, and M15 edits `apps/api/src/main.ts`, which "What changed" does not list and which is not marked `falsified (unchanged)`. They are not admissible as written, so I did not execute them; my own single-hunk edits m03, m04, m05, m15 replace them. The maker should amend the table.
PROPOSED-ISSUE P5 (low): the manifest left D3.12b (a throwing log sink) UNVERIFIED; this checker queued m12b to close it (result pending, see section 3).
PROPOSED-ISSUE P6 (low): the voice sentence in the docs was edited inside the existing section 3; a reader of the diff sees it as a change of an existing section, not an addition.
PROPOSED-ISSUE P7 (low): the handler header lacks the literal words "reference, copy into the host"; the meaning is present.
PROPOSED-ISSUE P8 (low, known limits, not defects): the 413 path drains the body, there is no abort on browser disconnect, there is no timeout on the request-body read, and a GET without Origin is served.
HUMAN_GATE-REQUEST: none.

## 5. Notes and disclosures
- Blindness: a directory listing of `qa/evidence/` showed the other coordinator's folder name (`host-proxy-ref-checker-a`). I did not open it, and I read no verdict, checkpoint or evidence of the other coordinator.
- Teardown: several named-test runs end with `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), src\win\async.c:76` after every selected test printed its result line, exit code 1 (m03, m05, m06, m08, m09, m10 green-before runs; the red-afters are judged the same way). The full-file run in the bound tree exited 0. I judge by the per-test lines.
- The first `tick.mjs --route` call ran from the wrong cwd and listed unrelated rules; I reran it with `--root <bound>` and use only that result.
- Lock wait of about 65 minutes in total (non-FIFO lock, many waiters) counted as blocked_min, not failure.
- Leftovers (mine, nothing deleted that I did not create): the scratchpad copies `.../scratchpad/cb/base`, `cb/m01` to `cb/m17` (including `m12b`) and the scripts `runner1.sh`, `runner2.sh`, `mutants.json`, `edit.mjs`, `sum.mjs`, `probe-express.cjs`; the untracked evidence dir `qa/evidence/host-proxy-ref-checker-b/`; the lock-holder runner chain (wrapper PID 37908) still running and mine. I did not touch D:/vc/.worktrees/hp-falsify.

Metrics: start=2026-11-22T20:57:12+05:30 end=2026-11-22T22:35:25+05:30 wall_min=~53 agent_min=~58 blocked_min=~44 suite_runs=0 repeat_runs=0 mutations=10 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=n/a mutants=0 defects_unit=0 defects_6c=0
