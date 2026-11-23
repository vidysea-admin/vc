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

## Addendum: floor run, 15 mutants (one per criterion D3.1 to D3.15 that a product edit can turn red), full failed-test lists

Run by the follow-up request of the coordinator. Copy `D:/vc/.worktrees/hp-falsify`, detached at 75a44eac (the code head; the later commits add only qa files). One lock acquisition: `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh node <scratch>/hp3.cjs D:/vc/.worktrees/hp-falsify <scratch>/f3`.
Each run is `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` in `apps/api`: one test file per mutant. Started 2026-11-22T14:18:50.465Z, finished 2026-11-22T14:27:55.172Z.
Method: ONE copy, one edit at a time, restored from the saved bytes after each run. The contract asks for a copy per mutant; this is a deliberate deviation. After each mutant the driver checks the file bytes equal the saved original AND `git status --short` of the copy is empty.

Baseline: 63 tests, 63 pass, 0 fail (exit 0); `git status --short` before the first mutant: "". After the last restore: 63 tests, 63 pass, 0 fail (exit 0); `git status --short`: "".

| # | Criterion | Mutant (edit) | Edit at | tests | pass | fail | Named test failing | Restored identical, git clean |
|---|---|---|---|---|---|---|---|---|
| 1 | D3.2 | student id taken from the x-vc-student-id request header | `apps/widget/host-proxy/vc-host-proxy.js:317` | 63 | 59 | 4 | 3 of the tests starting "HP-2:" fail | yes |
| 2 | D3.3 | browser Authorization header copied upstream | `apps/widget/host-proxy/vc-host-proxy.js:367` | 63 | 61 | 2 | 2 of the tests starting "HP-3:" fail | yes |
| 3 | D3.4 | the server key put in a log line | `apps/widget/host-proxy/vc-host-proxy.js:359 and :208 (two hunks, one file)` | 63 | 57 | 6 | 2 of the tests starting "HP-4:" fail | yes |
| 4 | D3.5 | x-vc-student-age taken from the browser, consent sent as false | `apps/widget/host-proxy/vc-host-proxy.js:365 and :366 (two hunks, one file)` | 63 | 59 | 4 | 2 of the tests starting "HP-5:" fail | yes |
| 5 | D3.7 | the Origin check skipped | `apps/widget/host-proxy/vc-host-proxy.js:303 and :304 (two hunks, one file)` | 63 | 58 | 5 | 3 of the tests starting "HP-7:" fail | yes |
| 6 | D3.6 | an upstream 401 passed through | `apps/widget/host-proxy/vc-host-proxy.js:393` | 63 | 59 | 4 | 2 of the tests starting "HP-6:" fail | yes |
| 7 | D3.8 | upstream error text in the 502 | `apps/widget/host-proxy/vc-host-proxy.js:387` | 63 | 56 | 7 | 5 of the tests starting "HP-8:" fail | yes |
| 8 | D3.9 | unknown body fields forwarded | `apps/widget/host-proxy/vc-host-proxy.js:156` | 63 | 59 | 4 | 1 of the tests starting "HP-10:" fail | yes |
| 9 | D3.10 | added threadId dropped on the mint | `apps/widget/host-proxy/vc-host-proxy.js:410` | 63 | 61 | 2 | 2 of the tests starting "HP-11:" fail | yes |
| 10 | D3.11 | access-control-allow-origin header added | `apps/widget/host-proxy/vc-host-proxy.js:103` | 63 | 31 | 32 | 1 of the tests starting "HP-13:" fail | yes |
| 11 | D3.1 | route method not compared: any method reaches a matching path | `apps/widget/host-proxy/vc-host-proxy.js:289` | 63 | 44 | 19 | 3 of the tests starting "HP-1:" fail | yes |
| 12 | D3.12 | a non-fixed field (the route path template) added to every log line | `apps/widget/host-proxy/vc-host-proxy.js:208` | 63 | 58 | 5 | 1 of the tests starting "HP-16:" fail | yes |
| 13 | D3.13 | voice mint forwarded to the wrong upstream path | `apps/widget/host-proxy/vc-host-proxy.js:353` | 63 | 58 | 5 | 1 of the tests starting "HP-14:" fail | yes |
| 14 | D3.14 | the guide stops saying the age must not come from a student-editable field | `docs/partner-integration.md:97` | 63 | 62 | 1 | 1 of the tests starting "HP-15:" fail | yes |
| 15 | D3.15 | a product source file (apps/api/src/main.ts) mentions host-proxy | `apps/api/src/main.ts:2` | 63 | 62 | 1 | 1 of the tests starting "D3.15:" fail | yes |

### Failed tests per mutant (full list, names only)

Mutant 1 (D3.2): 4 failed test names. First assertion: AssertionError [ERR_ASSERTION]: https://vc.example/v1/students/victim/chat/threads
- HP-2: the upstream student id and path id are the session's, whatever the browser sends
- HP-3: the upstream request carries only the allow-listed headers
- HP-2: a signed-in student cannot read, write or mint on another student's thread, decide on another's fact or page with another's cursor
- HP-2: the fake Db holds no thread, and no row of any kind, for the student or thread id the browser named

Mutant 2 (D3.3): 2 failed test names. First assertion: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- HP-3: the upstream request carries only the allow-listed headers
- HP-3: the browser's cookie and bearer never reach the real API, and the real API answers as for the session's student

Mutant 3 (D3.4): 6 failed test names. First assertion: AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
- HP-4: the server key is in no response body, response header or log line, and no property of what the builders return
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works
- HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key
- HP-6: a 429 from the real API reaches the browser with its Retry-After, and a revoked server key shows as the plain 502 with the fixed log event

Mutant 4 (D3.5): 4 failed test names. First assertion: AssertionError [ERR_ASSERTION]: R1 /threads
- HP-3: the upstream request carries only the allow-listed headers
- HP-5: age and consent headers follow the session exactly
- HP-3: the browser's cookie and bearer never reach the real API, and the real API answers as for the session's student
- HP-5: with no age VC treats the student as a minor (fail closed): create and open work, list, profile and decision answer consent_required; with an adult age they answer 200

Mutant 5 (D3.7): 5 failed test names. First assertion: AssertionError [ERR_ASSERTION]: status {"ok":true}
- HP-2: getSession is called once per request, and only after the path and origin checks have passed
- HP-7: a foreign Origin is refused before any session lookup or upstream call, on all seven routes
- HP-7: a POST with no Origin is refused, a GET with no Origin is served
- HP-7: the checks run in the stated order: 404, origin, session, media type, body size, then field checks
- HP-17: nodeHandler serves a GET and a POST over a real node:http server

Mutant 6 (D3.6): 4 failed test names. First assertion: AssertionError [ERR_ASSERTION]: status {"error":"unauthorized"}
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-8: network error, timeout, redirect, non-JSON, over-size, non-object, 401, a throwing key function and an echoed key each give the same 502
- HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key
- HP-6: a 429 from the real API reaches the browser with its Retry-After, and a revoked server key shows as the plain 502 with the fixed log event

Mutant 7 (D3.8): 7 failed test names. First assertion: AssertionError [ERR_ASSERTION]: network error: the key (or its tail) is in the response
- HP-4: the server key is in no response body, response header or log line, and no property of what the builders return
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-8: network error, timeout, redirect, non-JSON, over-size, non-object, 401, a throwing key function and an echoed key each give the same 502
- HP-8: a timeout aborts the upstream call, and the failed turn was attempted once
- HP-8: a body that stalls after its headers is cut at the timeout, and an endless body stops at 2 MiB
- HP-8: the 502 holds no upstream detail, whatever the failure object looks like
- HP-8: a turn cut after VC answered and retried with the same clientTurnId is answered once by VC: one stored turn pair

Mutant 8 (D3.9): 4 failed test names. First assertion: AssertionError [ERR_ASSERTION]: R4: nothing the browser named reached VC
- HP-2: the upstream student id and path id are the session's, whatever the browser sends
- HP-10: the upstream body holds only the allow-listed fields, and __proto__ and constructor pollute nothing
- HP-17: nodeHandler serves a GET and a POST over a real node:http server
- HP-2: a signed-in student cannot read, write or mint on another student's thread, decide on another's fact or page with another's cursor

Mutant 9 (D3.10): 2 failed test names. First assertion: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- HP-11: the upstream mint call has an empty body and no content type, and the answer gains the requested threadId over any other
- HP-11: the voice mint answer the widget needs has token, wsUrl, expiresAt and the threadId, and passes the widget's own acceptance rules

Mutant 10 (D3.11): 32 failed test names. First assertion: AssertionError [ERR_ASSERTION]: DELETE /threads/t1 
- HP-1: hostile paths and methods are 404 not_found with no upstream call and no session lookup
- HP-2: the upstream student id and path id are the session's, whatever the browser sends
- HP-2: getSession is called once per request, and only after the path and origin checks have passed
- HP-3: a redirect from VC is not followed, and the call never uses a cookie-sending credentials mode
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-4: an upstream answer that holds the key is a plain 502, never passed to the widget
- HP-4: a key function is read per request so a rotation takes effect, and a bad or throwing function is a plain 502
- HP-6: status, JSON body and Retry-After pass through unchanged, with the handler's own safe headers
- HP-6: no other upstream header is copied
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-6: a status outside 200 to 599, a redirect, an array, a null and a string body are a plain 502; an upstream content-type is not trusted
- HP-7: a foreign Origin is refused before any session lookup or upstream call, on all seven routes
- HP-7: a POST with no Origin is refused, a GET with no Origin is served
- HP-7: a non-JSON content type is refused before any upstream call, and a JSON one with parameters or other case is served
- HP-7: the checks run in the stated order: 404, origin, session, media type, body size, then field checks
- HP-8: network error, timeout, redirect, non-JSON, over-size, non-object, 401, a throwing key function and an echoed key each give the same 502
- HP-8: a timeout aborts the upstream call, and the failed turn was attempted once
- HP-8: a body that stalls after its headers is cut at the timeout, and an endless body stops at 2 MiB
- HP-8: the 502 holds no upstream detail, whatever the failure object looks like
- HP-9: no session gives 401 on all seven routes, with no www-authenticate and no upstream call
- HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works
- HP-10: a wrong type or length, an empty text, a 4001-character text and a non-object body are 400 with no upstream call
- HP-10: a body over 64 KiB is 413 with no upstream call, the read is asked to stop at 65536 bytes, and a reader that ignores its limit is caught
- HP-11: a missing, empty, non-string or malformed threadId is 400 with no upstream call
- HP-11: voice off and voice busy reach the widget with their codes and no threadId; a 2xx array is a plain 502
- HP-12: a path segment with dots, encoded slashes, percent escapes, semicolons or empty parts is a 404 with no upstream call
- HP-12: the upstream URL is built from the session and validated pieces, and the only query is one valid cursor on the profile route
- HP-12: the route table matches the full path, not a prefix
- HP-13: no response carries an access-control header, and OPTIONS is 404
- HP-6: a 429 from the real API reaches the browser with its Retry-After, and a revoked server key shows as the plain 502 with the fixed log event
- HP-8: a turn cut after VC answered and retried with the same clientTurnId is answered once by VC: one stored turn pair
- HP-9: a session that ends mid-flow stops the next call: 401 and VC sees no further request

Mutant 11 (D3.1): 19 failed test names. First assertion: AssertionError [ERR_ASSERTION]: /threads
- HP-1: each route reaches its upstream route with the method, path and body of the table
- HP-1: hostile paths and methods are 404 not_found with no upstream call and no session lookup
- HP-2: getSession is called once per request, and only after the path and origin checks have passed
- HP-3: the upstream request carries only the allow-listed headers
- HP-7: a POST with no Origin is refused, a GET with no Origin is served
- HP-7: a non-JSON content type is refused before any upstream call, and a JSON one with parameters or other case is served
- HP-10: the upstream body holds only the allow-listed fields, and __proto__ and constructor pollute nothing
- HP-10: a wrong type or length, an empty text, a 4001-character text and a non-object body are 400 with no upstream call
- HP-13: no response carries an access-control header, and OPTIONS is 404
- HP-17: nodeHandler serves a GET and a POST over a real node:http server
- HP-1: the same seven routes answer through the real chat and voice handlers, and none of them is the upstream not_found of a renamed route
- HP-2: a signed-in student cannot read, write or mint on another student's thread, decide on another's fact or page with another's cursor
- HP-2: the fake Db holds no thread, and no row of any kind, for the student or thread id the browser named
- HP-3: the browser's cookie and bearer never reach the real API, and the real API answers as for the session's student
- HP-5: with no age VC treats the student as a minor (fail closed): create and open work, list, profile and decision answer consent_required; with an adult age they answer 200
- HP-8: a turn cut after VC answered and retried with the same clientTurnId is answered once by VC: one stored turn pair
- HP-9: a session that ends mid-flow stops the next call: 401 and VC sees no further request
- HP-11: the voice mint answer the widget needs has token, wsUrl, expiresAt and the threadId, and passes the widget's own acceptance rules
- HP-14: a signed-in student's whole widget journey works through the proxy against the real chat API

Mutant 12 (D3.12): 5 failed test names. First assertion: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works
- HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key
- HP-6: a 429 from the real API reaches the browser with its Retry-After, and a revoked server key shows as the plain 502 with the fixed log event

Mutant 13 (D3.13): 5 failed test names. First assertion: AssertionError [ERR_ASSERTION]: /voice/session
- HP-1: each route reaches its upstream route with the method, path and body of the table
- HP-11: the upstream mint call has an empty body and no content type, and the answer gains the requested threadId over any other
- HP-1: the same seven routes answer through the real chat and voice handlers, and none of them is the upstream not_found of a renamed route
- HP-11: the voice mint answer the widget needs has token, wsUrl, expiresAt and the threadId, and passes the widget's own acceptance rules
- HP-14: a signed-in student's whole widget journey works through the proxy against the real chat API

Mutant 14 (D3.14): 1 failed test names. First assertion: AssertionError [ERR_ASSERTION]: never from a field the student can edit
- HP-15: partner-integration says voice sessions exist, lists the seven routes and the age rule

Mutant 15 (D3.15): 1 failed test names. First assertion: AssertionError [ERR_ASSERTION]: D:\vc\.worktrees\hp-falsify\apps/api/src/main.ts mentions the handler
- D3.15: nothing but this test imports the handler, no package entry lists it, nginx does not serve it, and there is exactly one copy
### Reading of the addendum
- No mutant survived. In every run at least one test whose name starts with the id of the contract-named test is in the failed set (column "Named test failing"), not only first in the list. The earlier note about mutants 4, 5 and 7 is settled: HP-5 fails 2 tests under mutant 4, HP-7 fails 3 under mutant 5, HP-8 fails 5 under mutant 7. Because none survived, the test file was not changed and the pre-check set was not rerun.
- Every mutant is a single hunk in a single file, except mutants 3, 4 and 5, which are two hunks in the handler (the key has to be stored and then logged; age and consent are two lines; the Origin check has two branches). They were two-hunk in the first run too.
- Mutants 14 and 15 edit a document and an API source file, not the handler, because D3.14 is about the documents and D3.15 is about nothing importing the handler. Mutant 14 only proves the test reads the age sentence; a rewording that keeps the test's words would pass.
- Mutant 11 first run flagged "setup error" in my detector because a test body threw `SyntaxError: "undefined" is not valid JSON` (JSON.parse of a missing body, a consequence of the mutation); the failures are assertions in the named tests (first assertion: an AssertionError), not an import or load error.
- 15 mutants against a cap of 10 at tier L: one per criterion that a product edit can turn red. Cause: the coordinator asked for one falsification per criterion, D3 has 15.
- Not mutated (debt): the half of HP-16 that checks a throwing or rejecting log sink does not change the answer (it passed against the stub; no mutant was run, a product edit removing the try/catch should turn it red); the D3.15 whitelist `git diff --name-only` and the `git grep` are checker commands, no test reads them; D3.13 has no mutant that only the real-API Part B can see (mutant 13 is also red in Part A).
