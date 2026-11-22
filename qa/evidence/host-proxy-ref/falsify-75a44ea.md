# host-proxy-ref (T-071) falsification, code commit 75a44eac

Copy: `D:/vc/.worktrees/hp-falsify`, a detached worktree at `75a44eac`, offline install from the lockfile. Run 2026-11-22 (finished 14:02:46Z) in ONE lock acquisition:
`VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh node <scratch>/hp2.cjs D:/vc/.worktrees/hp-falsify <scratch>/fals.json`.
The driver, for each mutant: edits `apps/widget/host-proxy/vc-host-proxy.js` of the copy in place (each anchor text must occur exactly once or the mutant is not applied), runs `pnpm exec tsx --test tests/host-proxy-contract.test.ts` in `apps/api`, records counts, then restores the original file bytes. Counts and assertion kinds only; no key or student text.

Baseline before the first mutant: 63 tests, 63 pass, 0 fail. After the last restore: 63 tests, 63 pass, 0 fail; handler bytes identical to the original (`restoredIdentical: true`); `git status --short` of the copy is empty.
No mutant was an import or setup error: the driver's setup-error detector (module not found, syntax error) was false for all ten, and every failure is an assertion in a named test.

| # | Mutant (the edit) | Clause, behaviour | tests | pass | fail | First failing test | Failing assertion |
|---|---|---|---|---|---|---|---|
| 1 | student id taken from the `x-vc-student-id` request header | D3.2, HP-2 | 63 | 59 | 4 | HP-2: the upstream student id and path id are the session's | the upstream URL held the browser's student, not the session's (URL assertion) |
| 2 | browser `Authorization` copied upstream | D3.3, HP-3 | 63 | 61 | 2 | HP-3: the upstream request carries only the allow-listed headers | strictEqual on the upstream authorization header |
| 3 | server key put in a log line | D3.4, HP-4 and HP-16 | 63 | 57 | 6 | HP-4: the server key is in no response body, response header or log line | `ok` on the log scan (key found in a log line) |
| 4 | `x-vc-student-age` from the browser, consent sent as `false` | D3.5, HP-5 | 63 | 59 | 4 | HP-3: the upstream request carries only the allow-listed headers | the exact header set for R1 differs |
| 5 | Origin check skipped | D3.7, HP-7 | 63 | 58 | 5 | HP-2: getSession is called once per request, and only after the path and origin checks | status 200 where the refusal 403 was required |
| 6 | upstream 401 passed through | D3.6, HP-6 | 63 | 59 | 4 | HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event | status 401 where 502 was required |
| 7 | upstream error text added to the 502 | D3.8, HP-8 | 63 | 56 | 7 | HP-4: the server key is in no response body, response header or log line | the network-error 502 body held upstream text (key or tail in the response) |
| 8 | unknown body fields forwarded | D3.9, HP-10 | 63 | 59 | 4 | HP-2: the upstream student id and path id are the session's | R4: a name the browser sent reached VC |
| 9 | added `threadId` dropped on the mint | D3.10, HP-11 | 63 | 61 | 2 | HP-11: the upstream mint call has an empty body ... and the answer gains the requested threadId | deepStrictEqual of the mint answer |
| 10 | `access-control-allow-origin` header added | D3.11, HP-13 | 63 | 31 | 32 | HP-1: hostile paths and methods are 404 not_found | the refusal's exact three headers (the added header is on every answer, so 32 tests fail) |

All ten mutants are red (each fails at least 2 tests by assertion) and the restored copy is green again (63 of 63).
Note on mutants 4, 5 and 7: the first failing test in file order is not the test the contract names (HP-5, HP-7, HP-8). The driver records the first failing test only, so these rows do not show whether the named test is in the failed set; a checker re-running the mutant sees the full list. The assertion column is paraphrased from the first assertion message of each run.
