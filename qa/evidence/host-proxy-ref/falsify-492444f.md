# host-proxy-ref (T-071) falsification, code head 492444f9

Copy: `D:/vc/.worktrees/hp-falsify`, detached at 492444f9, offline install. ONE lock acquisition together with the pre-check batch: `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash <scratch>/final.sh` (the batch, then `node <scratch>/hp3.cjs D:/vc/.worktrees/hp-falsify <scratch>/f4`).
Each run is `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` in `apps/api`: one test file per mutant. Started 2026-11-22T14:54:33.794Z, finished 2026-11-22T15:17:18.748Z.
Method: ONE copy, one edit at a time, restored from the saved bytes after each run. The contract asks for a copy per mutant; this is a deliberate deviation. After each mutant the driver checks that the file bytes equal the saved original and that `git status --short` of the copy is empty. The edit text of each mutant is in the manifest rows and the driver script; mutants 3, 4 and 5 are two hunks in the handler, all others one hunk in one file. Counts and test names only; no key or student text.

Baseline: 67 tests, 67 pass, 0 fail (exit 0); `git status --short` before: "". After the last restore: 67 tests, 67 pass, 0 fail (exit 0); `git status --short`: "".

| # | Criterion | Mutant (edit) | Edit at | tests | pass | fail | Named tests failing | Restored identical, git clean |
|---|---|---|---|---|---|---|---|---|
| 1 | D3.2 | student id taken from the x-vc-student-id request header | `apps/widget/host-proxy/vc-host-proxy.js:317` | 67 | 63 | 4 | 3 (tests starting "HP-2:") | yes |
| 2 | D3.3 | browser Authorization header copied upstream | `apps/widget/host-proxy/vc-host-proxy.js:367` | 67 | 65 | 2 | 2 (tests starting "HP-3:") | yes |
| 3 | D3.4 | the server key put in a log line | `apps/widget/host-proxy/vc-host-proxy.js:359 and :208 (two hunks, one file)` | 67 | 60 | 7 | 2 (tests starting "HP-4:") | yes |
| 4 | D3.5 | x-vc-student-age taken from the browser, consent sent as false | `apps/widget/host-proxy/vc-host-proxy.js:365 and :366 (two hunks, one file)` | 67 | 63 | 4 | 2 (tests starting "HP-5:") | yes |
| 5 | D3.7 | the Origin check skipped | `apps/widget/host-proxy/vc-host-proxy.js:303 and :304 (two hunks, one file)` | 67 | 62 | 5 | 3 (tests starting "HP-7:") | yes |
| 6 | D3.6 | an upstream 401 passed through | `apps/widget/host-proxy/vc-host-proxy.js:393` | 67 | 63 | 4 | 2 (tests starting "HP-6:") | yes |
| 7 | D3.8 | upstream error text in the 502 | `apps/widget/host-proxy/vc-host-proxy.js:387` | 67 | 60 | 7 | 5 (tests starting "HP-8:") | yes |
| 8 | D3.9 | unknown body fields forwarded | `apps/widget/host-proxy/vc-host-proxy.js:156` | 67 | 63 | 4 | 1 (tests starting "HP-10:") | yes |
| 9 | D3.10 | added threadId dropped on the mint | `apps/widget/host-proxy/vc-host-proxy.js:410` | 67 | 65 | 2 | 2 (tests starting "HP-11:") | yes |
| 10 | D3.11 | access-control-allow-origin header added | `apps/widget/host-proxy/vc-host-proxy.js:103` | 67 | 34 | 33 | 1 (tests starting "HP-13:") | yes |
| 11 | D3.1 | route method not compared: any method reaches a matching path | `apps/widget/host-proxy/vc-host-proxy.js:289` | 67 | 48 | 19 | 3 (tests starting "HP-1:") | yes |
| 12 | D3.12 | a non-fixed field (the route path template) added to every log line | `apps/widget/host-proxy/vc-host-proxy.js:208` | 67 | 61 | 6 | 1 (tests starting "HP-16:") | yes |
| 13 | D3.13 | voice mint forwarded to the wrong upstream path | `apps/widget/host-proxy/vc-host-proxy.js:353` | 67 | 62 | 5 | 1 (tests starting "HP-14:") | yes |
| 14 | D3.14 | the guide stops saying the age must not come from a student-editable field | `docs/partner-integration.md:100` | 67 | 66 | 1 | 1 (tests starting "HP-15:") | yes |
| 15 | D3.15 | a product source file (apps/api/src/main.ts) mentions host-proxy | `apps/api/src/main.ts:2` | 67 | 66 | 1 | 1 (tests starting "D3.15:") | yes |
| 16 | D3.1/H1 | nodeHandler ignores originalUrl and uses req.url only | `apps/widget/host-proxy/vc-host-proxy.js:477` | 67 | 66 | 1 | 1 (tests starting "HP-17: mounted") | yes |
| 17 | D3.8/H2 | key function awaited with no timer | `apps/widget/host-proxy/vc-host-proxy.js:270` | 67 | 66 | 1 | 1 (tests starting "HP-8: a key function that never settles") | yes |

A criterion counts as falsified only when a test whose name starts with the contract-named test id is in the failed set (the column "Named tests failing"), not only first in the list.

## Failed tests per mutant (full list, names only)

Mutant 1 (D3.2): 4 failed test names. First assertion: AssertionError [ERR_ASSERTION]: https://vc.example/v1/students/victim/chat/threads
- HP-2: the upstream student id and path id are the session's, whatever the browser sends
- HP-3: the upstream request carries only the allow-listed headers
- HP-2: a signed-in student cannot read, write or mint on another student's thread, decide on another's fact or page with another's cursor
- HP-2: the fake Db holds no thread, and no row of any kind, for the student or thread id the browser named

Mutant 2 (D3.3): 2 failed test names. First assertion: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- HP-3: the upstream request carries only the allow-listed headers
- HP-3: the browser's cookie and bearer never reach the real API, and the real API answers as for the session's student

Mutant 3 (D3.4): 7 failed test names. First assertion: AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
- HP-4: the server key is in no response body, response header or log line, and no property of what the builders return
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works
- HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key
- HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call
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

Mutant 10 (D3.11): 33 failed test names. First assertion: AssertionError [ERR_ASSERTION]: DELETE /threads/t1 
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
- HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call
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

Mutant 12 (D3.12): 6 failed test names. First assertion: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line
- HP-6: an upstream 401 is a plain 502 with the fixed vc_key_rejected log event, so the widget never says sign in again
- HP-9: a throwing, rejecting or never-answering session function is a 401 with no detail, and a valid id of 1 or 128 characters works
- HP-16: log lines hold only the fixed fields, and none of the student, thread, text, cookie or key
- HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call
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

Mutant 16 (D3.1/H1): 1 failed test names. First assertion: AssertionError [ERR_ASSERTION]: {"error":"not_found"}
- HP-17: mounted on a path (the framework strips it from req.url and keeps originalUrl), nodeHandler serves the full path

Mutant 17 (D3.8/H2): 1 failed test names. First assertion: AssertionError [ERR_ASSERTION]: the answer did not arrive: the key function was awaited without a timer
- HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call

## Notes
- 17 mutants against a cap of 10 at tier L: one per criterion a product edit can turn red (15 criteria, with D3.1 and D3.8 each having a second mutant for the review repairs H1 and H2).
- Mutants 14 and 15 edit a document and an API source file, not the handler, because D3.14 is about the documents and D3.15 is about nothing importing the handler. Mutant 14 only proves the test reads the age sentence; a rewording that keeps the test words would pass.
- Not mutated (debt): the half of HP-16 that checks a throwing or rejecting log sink changes nothing (a product edit removing the try/catch in `emit` should turn it red; not run); the D3.15 whitelist `git diff --name-only` and the `git grep` are checker commands that no test reads; D3.13 has no mutant that only Part B can see (mutant 13 is red in Part A as well).
- The detector flag "setup error" is computed from the output text (module not found, syntax error, heap out of memory); the field `setupError` in the driver output can be true when a test body itself throws a `SyntaxError` from `JSON.parse` of a missing body (mutant 11 in the earlier run). The first assertion column shows what failed.
