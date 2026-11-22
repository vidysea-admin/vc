# Spec: host-proxy-ref (DRAFT, 2026-11-22)

**Acceptance text:** criterion D3 (D3.1 to D3.15) in `qa/contracts/partner-chatbot.md`, section `pc-host-proxy-ref`. Where this spec and D3 differ, D3 wins. This spec names the tests (HP-1 to HP-17); the items marked "tightened by D3" below were added in the second pass, after the plan verdict.

**Intent:** `docs/features/host-proxy-ref/intent.md` · **Plan:** `docs/features/host-proxy-ref/plan.md` · **Task:** T-071 · **Status:** draft, documents only.

Audience: `api-only`. No user types, no persona walk. Every behaviour below is checkable by a test named in its **Proof** line. Tests live in one file, `apps/api/tests/host-proxy-contract.test.ts`, in two parts:
- **Part A (spy):** the handler alone, with a recording fake `fetch` standing in for VC. It proves what the handler sends and refuses.
- **Part B (real API):** the handler with `fetch` pointed at the real chat and voice handlers over a loopback `node:http` server, the real partner registry and the in-memory fake Db, with a fake host session. It proves the routes work end to end.

All keys, students and text are invented. Test names start with the behaviour id.

## The handler's interface (what the tests call)
The handler is one CommonJS file, `apps/widget/host-proxy/vc-host-proxy.js` (placement and reason in `plan.md`).

```
createVcHostProxy({ vcBaseUrl, serverKey, basePath, allowedOrigins, getSession, fetch?, timeoutMs?, log? })
  -> { handle(req) }               // framework-neutral
nodeHandler(proxy) -> (req, res)   // adapter for node:http and Express
```
- `vcBaseUrl`: the VC API origin. `https` only, except a loopback host (`127.0.0.1`, `localhost`, `[::1]`) for tests.
- `serverKey`: a string or a function returning one, from host configuration. It must look like `vck_srv_<id>_<43 chars>`.
- `basePath`: root-relative, the same rule as the widget (`vc-widget.js:454-457`): one leading `/`, no `//`, no `\`, no `?`, `#` or `%`, no control characters, no `.` or `..` segment.
- `allowedOrigins`: the host's own origins, `https://host[:port]`.
- `getSession(req)`: returns `{ studentId, age?, guardianConsent? }` or `null`. It may be async. It is the only source of identity.
- `req`: `{ method, url, headers, readBody(limit) }`, the same shape as VC's own `ApiRequest` (`apps/api/src/server.ts`). `url` is the path and query as received. Header names are lower case.
- `res`: `{ status, headers, body }`, body a string.
- A bad option throws `VcHostProxyConfigError` at construction. Its message never contains the key.

Error bodies are `{"error":"<code>"}` with `content-type: application/json; charset=utf-8`, `cache-control: no-store` and `x-content-type-options: nosniff`. Codes: `not_found` (404), `forbidden_origin` (403), `unauthorized` (401), `unsupported_media_type` (415), `invalid_request` (400), `body_too_large` (413), `upstream_unavailable` (502).

## Order of checks
A request passes these in order and stops at the first refusal. Nothing reaches VC before step 7.

| step | check | refusal |
|---|---|---|
| 1 | path is under `basePath`, and method and path match one row of the route table (HP-1, HP-12) | 404 `not_found` |
| 2 | `Origin`: present and not in `allowedOrigins`, or absent on a POST (HP-7) | 403 `forbidden_origin` |
| 3 | `getSession` returns a session with a usable student id (HP-2, HP-9) | 401 `unauthorized` |
| 4 | POST: `content-type` is `application/json` (HP-7) | 415 `unsupported_media_type` |
| 5 | POST: body size, JSON object, field types (HP-10) | 413 or 400 |
| 6 | route-specific ids and query (HP-12) | 400 `invalid_request` |
| 7 | upstream call, one attempt (HP-3, HP-5, HP-6, HP-8) | 502 on failure |

## Route table (HP-1)
The browser column was read from the widget source, the upstream column from the API source. `{sid}` is always the session's student id. `{tid}` and `{fid}` come from the browser path or body, validated.

| # | method and path under `basePath` | upstream route (VC) | upstream body | widget call | API route |
|---|---|---|---|---|---|
| R1 | `GET /threads` | `GET /v1/students/{sid}/chat/threads` | none | `vc-widget.js:763` | `chat.ts:372` |
| R2 | `POST /threads` | `POST /v1/students/{sid}/chat/threads` | `{}` | `:906` | `chat.ts:373` |
| R3 | `GET /threads/{tid}` | `GET /v1/students/{sid}/chat/threads/{tid}` | none | `:884` | `chat.ts:374` |
| R4 | `POST /threads/{tid}/turns` | `POST /v1/students/{sid}/chat/threads/{tid}/turns` | `{text, clientTurnId?}` | `:932` | `chat.ts:375` |
| R5 | `GET /profile` and `GET /profile?cursor={c}` | `GET /v1/students/{sid}/chat/profile` with the same `cursor` | none | `:783`, `:787` | `chat.ts:376` |
| R6 | `POST /profile/facts/{fid}/decision` | `POST /v1/students/{sid}/chat/profile/facts/{fid}/decision` | `{action, value?, candidateId?, expectedVersion?, threadId?}` | `:865` | `chat.ts:377` |
| R7 | `POST /voice/session` with `{threadId}` | `POST /v1/students/{sid}/chat/threads/{tid}/voice/sessions` | none (empty) | `:458`, `:1183-1189` | `voice.ts:195`, `:2000` |

Any other method on these paths, any other path, a trailing slash, a case variant, `HEAD`, `OPTIONS` and an absolute-form URL are not in the table. Tightened by D3.1: each of these (and a `{tid}` or `{fid}` that fails `^[A-Za-z0-9_-]{1,128}$`) is 404 with no upstream call and no `getSession` call, and an `X-HTTP-Method-Override` header is ignored. The test of HP-1 reads the voice path from the widget source too.

## Behaviours

### HP-1: the route table, and nothing else
**The handler does:** serves exactly R1 to R7 and forwards each to its upstream route as the table says. Everything else is 404 `not_found` with no upstream call.
**Proof:**
- `HP-1: the seven routes the widget calls are the seven the handler serves`. Part A reads `apps/widget/src/vc-widget.js` with `readFileSync` and collects every `resource('...')` path template and the voice path (`/voice/session`). The set must equal the handler's route table. A new widget call or a removed one fails the test.
- `HP-1: each route reaches its upstream route with the method, path and body of the table`. Part A, a spy `fetch`, one request per route, deep-equal on the recorded method, URL, and body.
- `HP-1: the same seven routes answer through the real chat and voice handlers`. Part B, one walk (HP-14).
- `HP-1: the upstream routes still exist`. Part B. Each of R1 to R7 returns something other than 404 `not_found` for the session's own student (a thread-not-found 404 on R3 or R7 is told apart by its body, which names no route). A renamed API route fails here, not in production.

**Hostile variants:** `DELETE /threads/{tid}`; `PUT /profile`; `GET /threads/{tid}/turns`; `POST /threads/{tid}` ; `GET /voice/session`; `POST /threads/` (trailing slash); `GET /Threads`; `GET /threads/{tid}/voice/sessions`; `GET /admin`; `GET /v1/students/other/chat/threads` under the base path; `HEAD /threads`; `OPTIONS /threads`; a path outside `basePath`. Each is 404 and the spy records zero upstream calls.

### HP-2: identity comes only from the session
**The handler does:** takes the student id from `getSession(req)` and from nothing else. The upstream path is built from it with `encodeURIComponent`. The browser's path has no student id, so there is nothing to compare; a browser-supplied student id anywhere (header, query, body) is ignored. A session whose `studentId` does not match VC's path pattern (`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`, `server.ts:99`) is treated as no session (HP-9).
**Proof:**
- `HP-2: the upstream student id and path id are the session's, whatever the browser sends`. Part A. The browser request carries `X-VC-Student-Id: victim`, `?studentId=victim`, and a body with `studentId: "victim"`; the spy sees only the session's id, in the path and in the one student header.
- `HP-2: a signed-in student cannot read, write or mint on another student's thread`. Part B. Student A creates a thread. Student B (a second fake session) asks `GET /threads/{A's tid}`, `POST /threads/{A's tid}/turns`, `POST /voice/session` with A's `tid`. Each answers 404 from VC, passed through, and A's stored data is unchanged.
- `HP-2: student B cannot decide on A's fact or page with A's profile cursor` (tightened by D3.2). Part B. A has a proposed or confirmed fact and a profile cursor; B's session calls R6 with A's fact id and R5 with A's cursor. VC refuses each (a 4xx passed through, never 2xx; the test records the exact status). B's profile holds none of A's facts and A's stored rows are byte-identical afterwards.
- `HP-2: two interleaved sessions each reach VC as their own student` (tightened by D3.2). Part A. Sessions A and B are in flight at once with spy delays that make the answers cross; each upstream call has its own student in the path and in `x-vc-student-id`. No state is shared between requests.
- `HP-2: getSession is called once per request, and only after the route and origin checks pass`. Part A.
- `HP-2: the fake Db holds no thread for the id the browser named`. Part B, with `X-VC-Student-Id: victim` on every call: `chat_threads` has rows only for the session's student.

**Hostile variants:** `X-VC-Student-Id`, `x-vc-student-id` in other casing, a repeated header, `X-Forwarded-User`, a `studentId` query parameter, a `studentId` or `sid` key in the body, a `{tid}` that is another student's, a session student id of `../x`, `a/b`, `a%2Fb`, an empty string, a 129-character string, and a non-string.

### HP-3: the browser's credentials and headers never go upstream
**The handler does:** builds the upstream headers from nothing. The set is exactly: `authorization` (the server key), `x-vc-student-id`, `x-vc-student-age` (only by HP-5), `x-vc-guardian-consent` (only by HP-5), `content-type: application/json` (only when there is a body) and `accept: application/json`. No header is copied from the browser request. The upstream call uses `redirect: "error"` and no credentials mode that sends cookies.
**Proof:**
- `HP-3: the upstream request carries only the allow-listed headers`. Part A. The browser request carries `Authorization: Bearer browser-token`, `Cookie: host_sid=...; other=...`, `X-VC-Key`, `X-VC-Student-Age: 40`, `X-VC-Guardian-Consent: true`, `X-VC-Anything`, `X-Forwarded-For`, `Host`, `Referer`, `User-Agent`, `Proxy-Authorization`, `Forwarded`. The recorded upstream header names, sorted, deep-equal the allow-list; the values of the student headers are the session's.
- `HP-3: the browser's cookie and bearer never reach the real API`. Part B. The recording `fetch` wraps the real one; the same assertion on the real round trip, and the real API answers as for the session's student.
- `HP-3: a redirect from VC is not followed`. Part A. The spy answers 302 with a `location`; the response is a 502 and the spy was called once.

**Hostile variants:** `Authorization` in two casings; a bearer holding a real-looking `vck_srv_` key; a cookie holding the server key string; `X-VC-Guardian-Consent: true` on a session with no consent (HP-5); header names with an embedded newline (the request object is a data structure, so the test checks they are not copied, not that Node rejects them).

### HP-4: the server key stays server-side
**The handler does:** reads the key from the option (value or function) at call time, puts it only in the upstream `authorization` header, and never writes it to a response, a log line, an error message or a thrown error. At construction it refuses a key that does not match `^vck_srv_[a-z0-9-]{2,32}_[A-Za-z0-9_-]{43}$` (a page key `vck_pub_` would get VC's uniform 401, `partners.ts` scope rule) and refuses (tightened by D3.4): a `vcBaseUrl` that is not a bare origin (`https`, or `http` only for the host names exactly `127.0.0.1`, `localhost` and `[::1]`; no userinfo, query, fragment or path other than `/`); an `allowedOrigins` list that is empty or holds `*`, `null` or anything but `https://host[:port]` (`http` only for the same loopback names); and a bad `basePath`. The key is a property of no object that `createVcHostProxy` or `nodeHandler` returns. If the upstream answer text contains the key, the handler answers the plain 502 of HP-8 instead of passing it (tightened by D3.4; this replaces the earlier "recorded as a limit" paragraph).
**Proof:**
- `HP-4: the server key is in no response body, response header or log line`. Part A, over every route and every refusal in this spec, with a sentinel key. The test joins all responses and all `log` lines and asserts the sentinel and its last 30 characters are absent.
- `HP-4: a failing upstream whose error text holds the key gives a plain 502 and a fixed log line`. Part A. The spy rejects with `new Error("connect failed, Authorization: Bearer " + key)`. The response is the plain 502 of HP-8; the log lines hold the fixed event name only.
- `HP-4: a key function is called per request, so a rotation takes effect`. Part A. The function returns key one, then key two; the spy sees each in turn.
- `HP-4: construction refuses a page key, a malformed key, a bad VC address, a bad allowed-origins list and a bad base path, and the message holds no key`. Part A. VC addresses: userinfo, a path, `http://localhost.other.example`, `http` on a non-loopback host. Origins: an empty list, `*`, `null`, a trailing slash, a path.
- `HP-4: the returned objects hold no key`. Part A, `JSON.stringify` and `util.inspect` of the proxy and of `nodeHandler(proxy)`.
- `HP-4: an upstream 200 whose body holds the key gives the plain 502`. Part A.
- `HP-4: the key is not in the widget-facing files`. Part B reads `apps/widget/host-proxy/vc-host-proxy.js`, `docs/partner-integration.md` and `apps/widget/README.md` and asserts no string of the form `vck_(pub|srv)_[a-z0-9-]+_[A-Za-z0-9_-]{43}` appears (a placeholder with `...` is allowed).

**Hostile variants:** an upstream answer that echoes the request headers, or just the key, in its JSON body (a 502 now, not a pass-through); an upstream error whose text holds the key; `serverKey` as a function that throws or returns a bad key (502, fixed log line, no message). The test mints its keys at run time, so no key literal exists in any of the four changed files.

### HP-5: unknown age and consent are left out
**The handler does:** sends `X-VC-Student-Age` only when `session.age` is an integer from 0 to 120, as a decimal string. It sends `X-VC-Guardian-Consent: true` only when `session.guardianConsent === true`. In every other case it omits the header. It never sends `false`, never rounds, never guesses an adult age and never copies a browser value.
**Proof:**
- `HP-5: age and consent headers follow the session exactly`. Part A, a table: age `17`, `18`, `0`, `120` (sent); `-1`, `121`, `17.5`, `"17"`, `NaN`, `null`, `undefined` (omitted); consent `true` (sent); `false`, `"true"`, `1`, `undefined` (omitted).
- `HP-5: with no age VC treats the student as a minor`. Part B. A session with no age: `POST /threads` answers 201 (create is exempt), `GET /threads` answers `403 consent_required` and `GET /profile` answers `403 consent_required`, passed through. The test names this as the fail-closed result, not a bug.
- `HP-5: with an adult age the same routes answer 200`. Part B.
- `HP-5: a browser that sends age and consent headers does not change the result`. Part B. The session has no age; the browser sends `X-VC-Student-Age: 40` and `X-VC-Guardian-Consent: true`; `GET /threads` is still 403.

**Hostile variants:** a session with `age: "40"` (a string from a bad host query), a negative age, an age of 18 with `guardianConsent: false` (age sent, consent omitted).

### HP-6: VC's answer reaches the widget
**The handler does:** returns VC's status and JSON body unchanged, plus `retry-after` only when it matches `^[0-9]{1,6}$` (tightened by D3.6). The status must be an integer from 200 to 599 and the body a JSON object. It adds `cache-control: no-store`, `x-content-type-options: nosniff` and `content-type: application/json; charset=utf-8`, and copies no other upstream header (no `set-cookie`, `www-authenticate`, `location`, `server`, `access-control-*`). The exceptions: an upstream 401 is a 502 (D-b), and the voice mint body gains `threadId` (HP-11). An upstream body that is not a JSON object, or is over 2 MiB, or a status outside 200 to 599, is a failure (HP-8).
**Proof:**
- `HP-6: status, JSON body and Retry-After pass through`. Part A, for 200, 201, 400, 403, 404, 409 with `retry-after: 2`, 413, 429 with `retry-after: 17`, 503.
- `HP-6: a 429 from the real API reaches the browser with its Retry-After`. Part B. The test spends the student's per-minute limit (30, `chat.ts` limiter) on `GET /threads` and reads the 429 and its header. [If the limit makes this slow, the builder lowers it through the chat deps, as the existing limit tests do.]
- `HP-6: no other upstream header is copied`. Part A. The spy answers with `set-cookie`, `www-authenticate`, `location`, `x-powered-by`, `access-control-allow-origin: *`. None is in the response.
- `HP-6: an upstream 401 is a plain 502`. Part A, and Part B with a revoked server key: the widget gets 502, not 401, and the log line is the fixed `vc_key_rejected`.
- `HP-6: a Retry-After that is not 1 to 6 digits is dropped`. Part A (`retry-after: Wed, 21 Oct`, `-1`, `1e9x`, `1234567`; `0` and `999999` pass).

**Hostile variants:** an upstream `content-type: text/html` with a JSON-looking body; a body of `null`; a body that is a JSON array on a route that returns an object (passed through: shape checking is VC's job and the widget's); a 2 MiB plus 1 byte body.

### HP-7: wrong content type and foreign origin are refused first
**The handler does:** applies HP-7 at steps 2 and 4 of the order. `Origin` must be exactly one of `allowedOrigins` when present. A POST with no `Origin` is refused (D-a); a GET may omit it. A POST must have a `content-type` whose media type is `application/json` (parameters such as `charset=utf-8` are fine); `text/plain`, `application/x-www-form-urlencoded`, `multipart/form-data`, a missing header and `application/json-patch+json` are 415. GET needs no content type (the widget sends one anyway, `vc-widget.js:730`).
**Proof:**
- `HP-7: a foreign Origin is refused before any upstream call`. Part A, on all seven routes, spy count zero, response 403 `forbidden_origin`, no `access-control-*` header.
- `HP-7: a POST with no Origin is refused, a GET with no Origin is served`. Part A.
- `HP-7: a non-JSON content type is refused before any upstream call`. Part A, five media types and a missing header.
- `HP-7: the refusals come before the session lookup`. Part A. `getSession` is a spy: for a foreign origin it is not called, so a cross-site page cannot probe whether a visitor is signed in.

**Hostile variants:** `Origin: null`; `Origin: https://pathlynks.example.evil.example`; `Origin: https://pathlynks.example:444`; `Origin: http://pathlynks.example` when only `https` is listed; mixed-case host; a trailing slash on the origin; two `Origin` headers; an origin that only starts with an allowed one.

### HP-8: an upstream failure is a plain 502
**The handler does:** on a network error, a timeout, a redirect, a body that is not JSON or not a JSON object (tightened by D3.8: an array, `null` or a scalar), an over-size body, a status outside 200 to 599, an upstream 401, an upstream answer holding the key (HP-4) or a throwing or bad key function, answers `502 {"error":"upstream_unavailable"}` and nothing else: no upstream status, body, URL, host name or error text. The timeout defaults are 110 seconds for R4 (below the widget's 130 seconds, `vc-widget.js:739`, so the widget does not give up first) and 15 seconds for the other routes, both settable by `timeoutMs`. The timeout covers the whole call including reading the body, so a body that stalls after its headers is cut. The body read stops at 2 MiB, so an endless body neither hangs nor fills memory. The handler aborts the upstream call at the timeout. It never retries (D-d). The defaults are exported as a constant or accessor so the test reads them.
**Proof:**
- `HP-8: network error, timeout, redirect, non-JSON and over-size answers each give the same 502 body`. Part A. The 502 body is byte-equal across the five causes.
- `HP-8: a JSON array, null or scalar body, a status of 99 or 600, a body that stalls after its headers and an endless body each give the same 502` (tightened by D3.8). Part A; the stalled and endless bodies use a short `timeoutMs` and finish.
- `HP-8: the default timeouts are 110 s for R4 and 15 s for the other routes, both below 130 s`. Part A reads the exported defaults.
- `HP-8: a timeout aborts the upstream call`. Part A, with a tiny `timeoutMs` and a spy that waits on its `AbortSignal`.
- `HP-8: a failed turn is attempted once`. Part A. The spy counts one call.
- `HP-8: a turn retried with the same clientTurnId is answered once by VC`. Part B. The first attempt is cut by a spy wrapper after VC has answered; the second goes through. The fake Db holds one stored turn pair for the id.
- `HP-8: the 502 body and headers hold no upstream detail`. Part A, the spy's error text and URL are sentinels and are absent.

**Hostile variants:** the spy rejects with an object that has a getter that throws; rejects with a non-Error; answers with a body stream that errors half way.

### HP-9: no session is a 401, before any upstream call
**The handler does:** when `getSession` returns `null`, throws, returns something without a usable `studentId`, or does not answer within the session timeout, answers `401 {"error":"unauthorized"}` with no `www-authenticate` header and no upstream call. A throwing `getSession` is a 401 plus a fixed log line, not a 500.
**Proof:**
- `HP-9: no session gives 401 on all seven routes and the spy count is zero`. Part A.
- `HP-9: a throwing session function gives 401 and no detail`. Part A.
- `HP-9: a session function that never answers gives 401 after the session timeout`. Part A. Decided (tightened by D3.7, plan risk R3): the default is 5 seconds, option `timeoutMs.session`, and the test uses a short value.
- `HP-9: a session with an unusable student id gives 401`. Part A, with the ids of HP-2.
- `HP-9: a session that ends mid-flow stops the next call`. Part B. The fake session is deleted after the thread is created; the next call is 401 and VC sees no further request.

**Hostile variants:** `getSession` returning `{}`, `{studentId: 7}`, a string, a Promise that never resolves (the handler wraps `getSession` in the session timeout; decided).

### HP-10: bodies are checked and cut down
**The handler does:** on a POST, reads at most 64 KiB (`MAX_CHAT_BODY_BYTES`, `chat.ts:138`) and answers 413 `body_too_large` beyond it. The body must be a JSON object (an empty body counts as `{}` for R2 only). It then builds the upstream body from allow-listed fields:
- R2: always `{}`.
- R4: `text` (a string, 1 to 4000 characters) and `clientTurnId` (a string, 1 to 128, optional).
- R6: `action` (one of `confirm`, `correct`, `erase`, `reject`), and optionally `value` (string, 1 to 1000), `candidateId`, `expectedVersion`, `threadId` (strings, 1 to 128).
- R7: no upstream body.
Fields outside the list are dropped (D-c). A wrong type or length is 400 `invalid_request`. The cross-field rules (a `correct` needs a `value`, a candidate needs a version) stay VC's job; the proxy passes the 400 through.
**Proof:**
- `HP-10: the upstream body holds only the allow-listed fields`. Part A. The browser sends `quest`, `memoryConfirmation`, `studentId`, `tenantId`, `isMinor`, `guardianConsent`, `role` along with valid fields; the spy body deep-equals the allow-listed subset.
- `HP-10: a wrong type, an empty text, a 4001-character text and a non-object body are 400 with no upstream call`. Part A.
- `HP-10: a body over 64 KiB is 413 with no upstream call`. Part A.
- `HP-10: malformed JSON is 400 with no upstream call`. Part A.
- `HP-10: a decision VC rejects is passed through`. Part B. `correct` with no value returns 400 from VC.

**Hostile variants:** `__proto__` and `constructor` keys; a body that is a JSON array, `null`, a number, a string; duplicate keys; a 4000-character `text` of multi-byte characters; a `clientTurnId` of 129 characters.

### HP-11: the voice session mint
**The handler does:** for `POST /voice/session`, reads `{threadId}` from the browser body (a JSON object with a `threadId` string matching `^[A-Za-z0-9_-]{1,128}$`, the widget's own rule at `vc-widget.js:749`), calls `POST /v1/students/{sid}/chat/threads/{tid}/voice/sessions` with an empty body, and returns VC's status and JSON with `threadId` set to `{tid}`. It adds `threadId` only when VC answered 2xx with a JSON object. 4xx and 5xx bodies pass through unchanged, so `voice_unavailable` (403) and `voice_busy` (429 with `Retry-After`) reach `voice.js:237-252`. The token and `wsUrl` come from VC and pass through untouched; they are a single-use socket credential, not the server key.
**Proof:**
- `HP-11: the mint answer the widget needs has token, wsUrl, expiresAt and the threadId`. Part B. A student with an adult age and a created thread mints; the response passes `VoiceSessionResponseSchema` from `@vc/schemas` plus the added `threadId`, and the widget's own acceptance rules hold (`wsUrl` matches `^wss?://`, no userinfo, query or fragment; `expiresAt` in the future; `threadId` not `anonymous` and at most 200 characters). The test restates those rules from `voice.js:276`.
- `HP-11: the upstream mint call has an empty body`. Part A.
- `HP-11: a missing, empty, non-string or malformed threadId is 400 with no upstream call`. Part A.
- `HP-11: another student's thread id is refused by VC and passed through as 404`. Part B (also HP-2).
- `HP-11: voice off and voice busy reach the widget with their codes`. Part A with spy answers `403 {"error":"voice_unavailable"}` and `429 {"error":"voice_busy"}` with `retry-after: 30`: both pass through unchanged and with no `threadId`.
- `HP-11: a student under erasure gets 409 student_fenced, passed through`. Part B, if the fixture can fence a student cheaply; otherwise Part A with a spy answer.

**Hostile variants:** `threadId` as an array or object; `{threadId, studentId}`; a body with a query-string style value `a/../b`; a 2xx upstream answer that already has a different `threadId` (the proxy overwrites it with the requested one, so the widget starts the thread it asked for); a 2xx upstream answer that is a JSON array (502, HP-8).

### HP-12: path segments and queries
**The handler does:** matches the raw path against the table with no decoding at all: it splits on `/`, and accepts a `{tid}` or `{fid}` segment only when it matches `^[A-Za-z0-9_-]{1,128}$`. A percent sign, a dot, a semicolon or an empty segment makes the route not match (404, step 1). The only query allowed is `cursor` on R5: one value, matching `^[A-Za-z0-9_-]{1,1024}$` (decided by D3.7: VC issues base64url only, `chat.ts:716`), forwarded unchanged. Any other query on any route is 400 `invalid_request` at step 6. The upstream URL is built from the validated pieces with `encodeURIComponent` and is never built from the incoming URL string.
**Proof:**
- `HP-12: a path segment with dots, encoded slashes, percent-escapes, semicolons or empty parts is a 404 with no upstream call`. Part A.
- `HP-12: the upstream URL is built from the session and the validated ids`. Part A. `GET /threads/abc..` (404), `GET /threads/%2e%2e`, `GET /threads/a%2Fb`, `GET /threads/a%252Fb`, `GET /threads//turns`, `POST /threads/{tid}/turns/../..`, `GET //threads`, `GET /threads?limit=50`, `GET /profile?cursor=a&cursor=b`, `GET /profile?cursor=`, `GET /profile?cursor=%0d%0a`, `GET /profile?x=1`, `GET /profile?cursor=` + 1025 characters.
- `HP-12: a valid cursor from the real API fetches the next profile page`. Part B (needs more than 20 facts in the fake Db; if the fixture cannot build that cheaply the builder reports it, and the test is Part A with a realistic cursor string).
- `HP-12: the route table matches the full path, not a prefix`. Part A. `POST /threads/{tid}/turns-extra` and `GET /profilexyz` are 404.

**Hostile variants:** the ones in the proof lines, plus an absolute-form request line (`GET https://evil.example/threads`), a path with a null byte, and a `basePath` look-alike (`/api/vcx/threads` when the base is `/api/vc`).

### HP-13: no CORS, no preflight
**The handler does:** adds no `access-control-*` header to any response and treats `OPTIONS` as an unknown method (404). The widget is same-origin with its host, so no preflight happens. A cross-site page cannot read a response, and HP-7 refuses its POSTs.
**Proof:** `HP-13: no response carries an access-control header and OPTIONS is 404`. Part A, over every route, success and refusal.
**Hostile variants:** `Access-Control-Request-Method` and `Origin` on an `OPTIONS`; an upstream that answers with `access-control-allow-origin: *` (HP-6 drops it).

### HP-14: the contract walk through the real chat API
**The handler does:** nothing new. This is the end-to-end proof that R1 to R7 together do what the widget needs.
**Proof:** `HP-14: a signed-in student's whole widget journey works through the proxy against the real chat API`. Part B, one test with a fake host session:
1. R1 lists no threads (200, empty).
2. R2 creates a thread (201, `threadId` matches the widget's id rule).
3. R4 sends `GERMANY_QUESTION` (the fixture in `chat-fixtures.ts:22`) with a `clientTurnId`: 200, `state: "ok"`, at least one claim. The same call again with the same id returns the same turn and the fake Db holds one turn pair.
4. R3 returns the history with both turns.
5. R1 lists the thread.
6. R5 returns the profile; R6 decides a fact the turn proposed if the mock provider proposes one, otherwise a `confirm` on a seeded fact, and R5 shows the result.
7. R7 mints a voice session for the thread (HP-11).
8. The tenant of every stored row is the partner id (`chat.test`-style check on `chat_threads`), and the stored student is the session's.
9. A crisis message (`CRISIS_TEXT`, `chat-fixtures.ts:23`) through R4 returns the fixed crisis reply and helpline, unchanged by the proxy.

**Hostile variants:** the HP-2 cross-student calls, in the same world.

### HP-15: the two documents are corrected in place
**The handler does:** nothing. The documents change.
**Proof:**
- `HP-15: partner-integration says voice sessions exist and lists the seven routes`. Part B reads `docs/partner-integration.md`: the sentence "Voice sessions are coming with pc-voice" is gone; the new section lists all seven paths of the route table and the voice mint; it names `apps/widget/host-proxy/vc-host-proxy.js`; it says that a host that does not know the age sees `consent_required` on the list and profile routes; it says the Express sample in section 2 serves the older `data-vc-proxy` mode only.
- `HP-15: the widget README documents the signed-in mode`. Part B reads `apps/widget/README.md`: it names `data-vc-manual`, `authenticated`, `basePath`, `getHeaders`, `transport` and the reference file; it says the script-tag install cannot turn the mode on.
- `HP-15: the docs hold no key, token or email address`. Part B, the key regex of HP-4 and an address regex.

### HP-16: what is logged
**The handler does:** calls `options.log(line)` (default: nothing) with plain objects holding only `event` (a fixed name: `refused`, `forwarded`, `upstream_failed`, `vc_key_rejected`, `session_failed`), `route` (`R1` to `R7`), `status` and, for `forwarded`, `upstreamStatus`. It logs no student id, no thread id, no text, no header, no URL and no error message.
**Proof:** `HP-16: log lines hold only the fixed fields`. Part A. Over every route and refusal, `Object.keys` of each line is a subset of the five names, and the joined lines contain none of the session's student id, the turn text, the cookie value, the thread id or the key.
**Hostile variants:** a student id, thread id and text that are recognisable sentinels; a `log` function that throws (the response is unaffected).

### HP-17: the node adapter
**The handler does:** `nodeHandler(proxy)` turns a `node:http` or Express `(req, res)` pair into the `req` object of `handle`. `readBody(limit)` reads the stream and stops with an error as soon as more than `limit` bytes arrive (so a huge body is cut, not buffered), which `handle` maps to 413. It writes `res.status`, the headers and the body. The adapter must be mounted before any body parser (a parser that has consumed the stream leaves nothing to read); the docs say so.
**Proof:**
- `HP-17: nodeHandler serves a GET and a POST over a real node:http server`. Part A, a loopback server with the spy fetch.
- `HP-17: an oversize body is cut at the limit and answered 413`. Part A, the client sends 200 KiB; the server's received byte count stays at or near 64 KiB plus one chunk.
- `HP-17: a request whose stream was already consumed is a 400, not a hang`. Part A.
**Hostile variants:** a slow client that sends the body in single bytes (the test only checks the 413 path finishes); a request with `content-length` that lies.

## What is not specified here
- Rate limiting in the proxy (VC limits, and its 429 passes through).
- The host's session, login, cookie flags and CSRF defences beyond the Origin rule. The docs say the host's cookie should be `SameSite=Lax` or stricter; the proxy cannot enforce it.
- Quest context (role and island), parked in the intent.
- A real browser or the widget mounted over the handler.
- The two real hosts' own code.
