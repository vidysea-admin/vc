# Manifest - host-proxy-ref (T-071: reference host-side proxy for the signed-in widget)
**Contract:** `qa/contracts/partner-chatbot.md`, criterion D3, clauses D3.1 to D3.15 (contract lines 108 to 161), quoted in full below.
**Goal task:** T-071 (TASKS.md)
**Date:** 2026-11-22
**Issues addressed:** none
**Executor:** one Sonnet build agent (handler, contract test, two documents, the repair round after the senior review, the falsification runs). The maker (main session) wrote the plan, the brief and the follow-ups.
**Executor rationale:** one owner for the handler and its contract test, so the test and the code are built clause by clause against each other. Worktree `D:\vc\.worktrees\host-proxy-ref`, branch `wave/host-proxy-ref`, check base 9256b85a, D3.15 scope diff base 4aea79fe.
**Fix cycle:** 0
**Status:** checked-PASS (dual, cycle 0: A qa/verdicts/host-proxy-ref.md at bfc79edd, B qa/verdicts/host-proxy-ref.b.md at c97bfa58; code head 492444f9)

Policy-Version: proportional-verification/2026-11-22.19

## Read this first: what this unit does not prove
- **No Express, no real host site.** The handler was driven in process (a recording fake `fetch`, then the real chat API on a loopback server with the real partner registry and a fake Db) and over a bare `node:http` server. Mounting under Express was proven with a request object that carries both `originalUrl` and `url` the way Express sets them, not with Express itself. The host sites' own proxy deployment is not part of this unit.
- **The pre-check ran on the committed head.** The senior review (`qa/evidence/host-proxy-ref/senior-review.md`, verdict Warning, reviewed head 75a44eac) found one fault; the repair is commit 492444f9, and the whole pre-check and all 17 mutants ran on 492444f9 itself. The earlier files `precheck-75a44ea.md` and `falsify-75a44ea.md` describe the earlier head 75a44eac and are stale for the handler (kept as a record).
- **One copy with restore, not one copy per mutant.** The contract asks for a copy per mutant. I used one copy (`D:/vc/.worktrees/hp-falsify`, detached at 492444f9) and one edit at a time, restored from the saved bytes after each run; the driver checks the bytes are identical and `git status --short` of the copy is empty after every mutant.
- **Red phase, honest record.** HP-16 (a log sink that throws or rejects) and the D3.15 isolation test passed against the empty stub, because they state negative or vacuous properties. Four first-run failures of the new test file on the real handler were faults in the test, fixed in the test and not in the handler (a method-override case, `JSON.stringify` of a function, a non-Latin-1 header value, a replayed crisis answer that VC redacts).
- **17 mutants against a cap of 10 at tier L.** See the `mutant-cap-raise:` line.
- **No full suite, no browser run, no push, no merge.** Free RAM was low and the lock ran one job at a time; the test set is the files named below.
- **Later items, not built:** see "Not done".

## Criteria (verbatim from the contract, lines 108 to 161)
> - **[D3] Reference host proxy for the signed-in widget.** (serves: intent#2, intent#3; the importable, local form of K3, K4 and W2 for the widget's `authenticated` mode)
>   - **[D3.1] Seven routes and nothing else.**
>     - `apps/widget/host-proxy/vc-host-proxy.js` serves exactly these under `basePath`, each to the upstream route and body of the spec's route table (R1 to R7), `{sid}` being the session's student: `GET /threads`; `POST /threads`; `GET /threads/{tid}`; `POST /threads/{tid}/turns`; `GET /profile` (one optional `cursor`); `POST /profile/facts/{fid}/decision`; `POST /voice/session`.
>     - Matching is on the raw path, whole path, with no decoding. `{tid}` and `{fid}` must match `^[A-Za-z0-9_-]{1,128}$`. Anything else is 404 `not_found` with no upstream call and no `getSession` call: another method or path, a trailing slash, a case variant, an empty, `.`, `..`, `%` or `;` segment, a path outside or beside `basePath`, `HEAD`, `OPTIONS`, an absolute-form URL. An `X-HTTP-Method-Override` header is ignored.
>     - The upstream URL is the `vcBaseUrl` origin plus a fixed template filled with `encodeURIComponent` of validated pieces. It is never built from the incoming URL string.
>     - A test reads `apps/widget/src/vc-widget.js` and fails when the paths the widget calls differ from the handler's table (tightened: the voice path is read from the widget too).
>   - **[D3.2] Identity comes only from the host session.**
>     - The student id is `getSession(req).studentId` and nothing else. It must match `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`, otherwise there is no session (D3.7).
>     - A student id, tenant, age or consent in a browser header, query, body or cookie, and any thread id the browser names, changes nothing: the upstream path and `x-vc-student-id` both carry the session's id.
>     - Against the real chat API, student B's session cannot read (R3), send (R4) or mint (R7) on student A's thread, cannot decide on A's fact (R6) and cannot page with A's profile cursor (R5). VC refuses each (A's thread: 404; the others a 4xx passed through, never 2xx, the exact status recorded by the test). B's profile holds none of A's facts, A's stored rows are byte-identical afterwards, and `chat_threads` has no row for any id the browser named.
>     - Two sessions interleaved with spy delays each reach VC with their own student in path and header (no state shared between requests).
>     - `getSession` is called once per request, and only after D3.1 and the origin check have passed.
>   - **[D3.3] Upstream headers are built from nothing.**
>     - The header object the handler passes to `fetch` has exactly these names: `authorization` (the server key), `x-vc-student-id`, `x-vc-student-age` and `x-vc-guardian-consent` only by D3.5, `content-type: application/json` only when the upstream call has a body, and `accept: application/json`. (Headers Node adds itself are outside this; Part B also checks the recorder around the real `fetch`.)
>     - Nothing is copied from the browser request: no `Authorization` or `Proxy-Authorization` (any casing, repeated), no `X-VC-*`, `Cookie`, `Host`, `Referer`, `User-Agent`, `Forwarded`, `X-Forwarded-*` or `X-Real-IP`.
>     - The call uses `redirect: "error"` and never `credentials: "include"`. A 3xx answer from VC is the D3.8 502 after one call. The upstream origin is always the configured `vcBaseUrl` origin.
>   - **[D3.4] The server key never leaves the server.**
>     - `serverKey` (a string, or a function read per call so a rotation applies) must match `^vck_srv_[a-z0-9-]{2,32}_[A-Za-z0-9_-]{43}$`. Construction throws `VcHostProxyConfigError` for: a page key (`vck_pub_`), a malformed key, a `vcBaseUrl` that is not a bare origin (https, or http only for the host names exactly `127.0.0.1`, `localhost`, `[::1]`; no userinfo, query, fragment or path other than `/`) (tightened), an `allowedOrigins` list that is empty or holds `*`, `null` or anything but `https://host[:port]` (http only for the same loopback names) (tightened), and a bad `basePath` (the widget's rule, `vc-widget.js:454-457`). No error message holds the key.
>     - The key appears only in the upstream `authorization` header: in no response body or header, no log line (D3.12), no error or thrown message, and no property of the objects `createVcHostProxy` and `nodeHandler` return (`JSON.stringify` and `util.inspect` checks). A key function that throws or returns a bad key gives the D3.8 502.
>     - Tightened: if the upstream answer text contains the key, the handler answers the D3.8 502 instead of passing it. This replaces the "recorded as a limit" paragraph in spec HP-4.
>     - None of the four changed files holds a string matching `vck_(pub|srv)_[a-z0-9-]+_[A-Za-z0-9_-]{43}` (a placeholder with `...` is allowed); the test mints its keys at run time.
>   - **[D3.5] Unknown age and consent are left out, so the student is a minor.**
>     - `x-vc-student-age` is sent only when `session.age` is an integer from 0 to 120, as a decimal string; `x-vc-guardian-consent: true` only when `session.guardianConsent === true`. Otherwise the header is omitted. Never `false`, never a guessed or rounded age, never a browser value.
>     - With no age, VC's own `403 consent_required` on `GET /threads`, `GET /profile` and the decision route reaches the browser unchanged; create and open of a thread still work. With an adult age the same routes answer 200.
>   - **[D3.6] VC's answer reaches the widget.**
>     - VC's status (an integer 200 to 599) and JSON object body arrive unchanged, with `retry-after` only when it matches `^[0-9]{1,6}$` (tightened). The handler adds `cache-control: no-store`, `x-content-type-options: nosniff` and `content-type: application/json; charset=utf-8`; no other upstream header is copied (`set-cookie`, `www-authenticate`, `location`, `server`, `x-powered-by`, `access-control-*`).
>     - Exceptions: an upstream 401 (a rejected server key) is the D3.8 502 with the fixed log event `vc_key_rejected`, so the widget never tells the student to sign in again; the voice mint gains `threadId` (D3.10).
>   - **[D3.7] Refused before any upstream call, in this order.**
>     1. not in the table: 404 `not_found` (D3.1);
>     2. `Origin`: present and not byte-for-byte equal to an entry of `allowedOrigins` (so `null`, a look-alike, another port or scheme, a trailing slash, another case, a repeated or non-string header), or absent on a POST: 403 `forbidden_origin`. A GET may omit `Origin`. `getSession` is not called for a refused origin;
>     3. no session: `getSession` returns null or an unusable id, throws, or does not answer within the session timeout (default 5 s, option `timeoutMs.session`; tightened, plan risk R3 decided): 401 `unauthorized`, no `www-authenticate`, one fixed log event;
>     4. a POST whose media type is not `application/json` (parameters and case ignored): 415 `unsupported_media_type`;
>     5. a POST body over 65536 bytes (the read stops there, nothing beyond is buffered): 413 `body_too_large`;
>     6. invalid JSON, a body that is not an object, a wrong field type or length, a bad `threadId` on the mint, or any query other than one valid `cursor` on `GET /profile`: 400 `invalid_request`. The cursor must match `^[A-Za-z0-9_-]{1,1024}$` (tightened: VC issues base64url only, `chat.ts:716`).
>     - Every refusal body is `{"error":"<code>"}` with `content-type: application/json; charset=utf-8`, `cache-control: no-store`, `x-content-type-options: nosniff`.
>   - **[D3.8] An upstream failure is one plain 502.**
>     - A network error, a timeout, a 3xx, an upstream 401, a body that is not JSON, not a JSON object (tightened: every listed VC route answers an object) or over 2 MiB, a throwing key function, and an upstream answer holding the key all give the same byte-identical `502 {"error":"upstream_unavailable"}` with the D3.7 headers. It carries no upstream status, body, URL, host or error text.
>     - One attempt, no retry. The timeout covers the whole call including reading the body (a body that stalls after its headers is cut), aborts the upstream call, and defaults to 110 s for R4 and 15 s for the other routes, both below the widget's 130 s (`vc-widget.js:739`). The test reads the defaults (an exported constant or accessor of the builder's choice). The body read stops at 2 MiB (an endless body does not hang or fill memory).
>   - **[D3.9] Only allow-listed body fields go up.**
>     - R2: upstream body `{}` whatever the browser sent (empty body = `{}`). R4: `text` (string, 1 to 4000) and optional `clientTurnId` (string, 1 to 128). R6: `action` (one of `confirm`, `correct`, `erase`, `reject`) and optional `value` (string, 1 to 1000), `candidateId`, `expectedVersion`, `threadId` (strings, 1 to 128). R7: no upstream body.
>     - Any other field is dropped, not forwarded and not refused (the VC schemas are `.strict()`, so forwarding would be a 400): `quest`, `memoryConfirmation`, `studentId`, `tenantId`, `isMinor`, `guardianConsent`, `role`, `__proto__`, `constructor`. A wrong type or length is 400. After a request with a `__proto__` key, `Object.prototype` is unpolluted. The cross-field rules (a `correct` needs a `value`, a candidate needs a version) stay VC's; its 400 passes through.
>   - **[D3.10] The voice mint.**
>     - `POST /voice/session` takes `{threadId}` (string matching `^[A-Za-z0-9_-]{1,128}$`) from the browser body, calls `POST /v1/students/{sid}/chat/threads/{tid}/voice/sessions` with an empty body, and on a 2xx JSON object returns VC's answer with `threadId` set to `{tid}`, overwriting any `threadId` VC sent. A 2xx proves VC found the thread under the session's student.
>     - 4xx and 5xx bodies pass through without `threadId`; `403 voice_unavailable` and `429 voice_busy` with `Retry-After` reach the widget (`voice.js:237-252`). The 2xx answer passes `VoiceSessionResponseSchema` plus the widget's own acceptance rules restated from `voice.js:276`.
>   - **[D3.11] No CORS.** No response, success or refusal, carries an `access-control-*` header, and `OPTIONS` is 404 (the widget is same-origin with its host). An upstream `access-control-allow-origin: *` is dropped (D3.6).
>   - **[D3.12] Logs.** `log(line)` (default: none) is called with plain objects whose keys are only `event` (`refused`, `forwarded`, `upstream_failed`, `vc_key_rejected`, `session_failed`), `route` (R1 to R7), `status`, `upstreamStatus`. No student id, thread id, fact id, text, header, URL or error message. A `log` that throws does not change the response.
>   - **[D3.13] Contract test against the real chat API.**
>     - `apps/api/tests/host-proxy-contract.test.ts`, one file, run through `vc-testlock.sh`, red before green. Part A drives the handler with a recording fake `fetch`; Part B puts the real chat and voice handlers behind a loopback `node:http` server, with the real partner registry, the fake Db and a fake host session, and the handler's `fetch` pointed at it.
>     - One journey passes through the proxy: list (empty), create, turn (the same `clientTurnId` again answered once, one stored turn pair), history, list, profile and a decision, voice mint, a crisis message returning VC's fixed crisis reply unchanged; every stored row carries the partner id as tenant and the session's student.
>     - The "upstream routes still exist" test fails when an upstream route is renamed (R1 to R7 are not 404 `not_found` for the session's own student). The real 429 `Retry-After` reaches the browser, a revoked server key shows as the D3.6 502, and the `nodeHandler` adapter serves a GET and a POST over a real `node:http` server, cuts a 200 KiB body near 64 KiB with 413, and answers 400 (not a hang) for an already consumed stream.
>   - **[D3.14] The documents are corrected in place.**
>     - `docs/partner-integration.md`: "Voice sessions are coming" is gone; a new section lists all seven paths and the voice mint, names `apps/widget/host-proxy/vc-host-proxy.js`, says that a host that does not know the age sees `consent_required` on the list and profile routes, says the Express sample serves the older `data-vc-proxy` mode only, and says to mount the adapter before body parsers. `apps/widget/README.md`: names `data-vc-manual`, `authenticated`, `basePath`, `getHeaders`, `transport` and the reference file, and says a script tag cannot turn the mode on. Both are additions in their own sections; nothing else in either file changes.
>     - Neither holds a key literal (D3.4) or an email address. The string checks are necessary, not sufficient: the checker reads the new sections against the code.
>   - **[D3.15] Scope and isolation (the I5 conditions).** From the commit that carries this section to the unit head, `git diff --name-only` lists, among PRODUCT and test files, only `apps/widget/host-proxy/vc-host-proxy.js`, `apps/api/tests/host-proxy-contract.test.ts`, `docs/partner-integration.md` and `apps/widget/README.md`. The unit's own plan, qa and bookkeeping documents are not product files and never fail this check: `docs/features/host-proxy-ref/**`, `qa/manifests/host-proxy-ref.md`, `qa/evidence/host-proxy-ref/**`, `qa/checkpoints/host-proxy-ref*`, `qa/verdicts/**`, `qa/gates/*host-proxy-ref*`, `qa/stage-log.jsonl`, `qa/feedback-inbox.md`, and the maker's bookkeeping (`TASKS.md`, `qa/QUEUE.md`, `qa/issues.jsonl`, `qa/token-ledger.jsonl`, `qa/.last-tick`, `qa/.wave.json`, `qa/.wave.mark`, `docs/DECISIONS.md` appended through its script). `qa/contracts/**` may differ only by the checker's own commits (a builder commit touching it fails). Any other path fails. So `apps/widget/src`, `apps/api/src`, `packages`, `mcp`, `qa/contracts`, every existing test and fixture, `apps/widget/tests/stub-server.js`, `apps/widget/package.json`, the root `package.json` and `pnpm-lock.yaml` are unchanged, and no dependency is added. `git grep` shows that nothing but the contract test imports `host-proxy`, and the nginx snippet does not name it. The handler's header says "reference, copy into the host".

Gates behind it: `qa/gates/plan-approved-host-proxy-ref.md` (answered). Plan verdict: `qa/verdicts/host-proxy-ref-plan.md` (APPROVE after re-read).

## What changed
Code head 492444f9 on `wave/host-proxy-ref`. The commits after it add only files under `qa/`. Against check base 9256b85a (`git diff --numstat 9256b85a 492444f9`), outside `qa/` and `docs/features/`:
- `apps/widget/host-proxy/vc-host-proxy.js` (new, 498 lines): one plain CommonJS file, no dependency; imported only by its contract test; not packaged, not served.
- `apps/api/tests/host-proxy-contract.test.ts` (new, 1649 lines, 67 tests): Part A drives `handle()` with a recording fake fetch; Part B drives it against the real chat API; plus the node adapter over `node:http`, the document checks and the isolation check.
- `docs/partner-integration.md` (+45 / -1): the section "2a. Signed-in mode: the seven host routes", the age and consent paragraph, and the three repair sentences (mount path, student id pattern, `SameSite`).
- `apps/widget/README.md` (+19): the section "Signed-in mode (host proxy, seven routes)" with both age cautions.
- Test files changed: `apps/api/tests/host-proxy-contract.test.ts` (new). No existing test file was edited.
- Not touched: `apps/api/src/**`, `apps/widget/src/**`, `packages/**`, `mcp/**`, `apps/web/**`, `qa/contracts/**`, `docs/DECISIONS.md`, `ARCHITECTURE.md`, `.claude/**`.

Commits in order: 75a44eac (handler, test, two documents); dab416b7 (first precheck and falsification evidence); 492444f9 (repair: `nodeHandler` serves a mounted path through `originalUrl`; a key function that never settles gets the session timer; three guide sentences; four new tests); then the evidence, review file, manifest and stage log of this round.
Evidence: `qa/evidence/host-proxy-ref/precheck-492444f.md`, `falsify-492444f.md`, `senior-review.md` (the independent review, read by the maker, each point proven before any code change), and the older `precheck-75a44ea.md`, `falsify-75a44ea.md`.

### Behaviour a reviewer should know
- **Identity** comes only from `getSession(req).studentId` (handler line 317, the step `const studentId = student.studentId;`). The server key is attached at line 364 (`authorization: 'Bearer ' + serverKey`, written without quotes around `authorization`; the contract's example quotes it; same meaning).
- **Student id pattern** `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$` (VC's own rule). An id with an at-sign, a plus or a colon gets 401; the guide now says so.
- **Path segment pattern** `[A-Za-z0-9_-]{1,128}`; cursor `^[A-Za-z0-9_-]{1,1024}$`.
- **Any query** other than one valid `?cursor=` on R5 is 400, checked after the body-size check.
- **Upstream statuses:** 200 to 299 and 400 to 599 pass through; 1xx and 3xx give the plain 502; an upstream 401 gives the plain 502 with the log event `vc_key_rejected`.
- **Secret scan:** the upstream text, and the re-serialised JSON, are searched for the key's 43-character secret part; a hit is a plain 502. Nothing else is scanned.
- **Mounted path (repair H1).** `nodeHandler` passes `req.originalUrl` when it is a non-empty string, else `req.url`. Who sets it: Express and Connect set `req.originalUrl` from the incoming request line at the start of request handling, before any `app.use` strips the mount path from `req.url`; it comes from the same request line as `req.url`, never from a header, so it carries the same trust as `url`. Still proven: a bare `node:http` request with no `originalUrl` works (HP-17), a full path outside the base path is 404 with no session lookup and no upstream call, and an empty or non-string `originalUrl` is ignored.
- **Key function timer (repair H2).** A key function that never settles is cut at the session timeout (default 5 s): the plain 502, log event `upstream_failed`, no upstream call. The contract's D3.8 lists "a throwing key function"; it names no bound for a function that never settles; I treated a hung one as a failing one, as the maker's follow-up said.
- **Logs:** exactly one line per request with only `event`, `route`, `status`, `upstreamStatus`.
- **Student data.** The handler forwards the student's turn text and the session's age and consent flag to the VC API only; no log line holds text. In every test the upstream is a fake or the in-process real chat API with a fake Db. No student data left this machine.
- **No UI changed.**

## Acceptance criteria and evidence
Tier: L (route floor: contracts; `tick.mjs --route 9256b85a..492444f9` -> `{"floor":"L","dual":false,"rules_fired":[{"id":"contracts","path":"qa/contracts/partner-chatbot.md","rule_text":"Ground truth `qa/contracts/` is never edited by the maker; feedback goes verbatim into `qa/feedback-inbox.md` for `/checker` to fold in."}]}`; the route tool says dual false, the dual check is required here because the handler holds the partner server key and decides which student a request is for)
Dual check: required
dual-trigger: auth apps/widget/host-proxy/vc-host-proxy.js:364
Persona walk: skip (no UI surface changed: `apps/widget/src` is untouched; the handler is host-side server code and the two documents are prose)
Round: 1 (est 60 min)
SERIAL: one builder owned the handler and its contract test, because the test is written clause by clause against the handler; there was no second independent file set to give to another builder.
Final sha for every check below: 492444f9 (code head; later commits add qa files only).

Tests[D3.1]: apps/api/tests/host-proxy-contract.test.ts — HP-1 reads the widget source and derives the seven calls it makes, compares them with the handler's route table, and sends hostile paths and methods; HP-12 (full-path match); HP-17 (mounted path, originalUrl) covers the node adapter
Tests[D3.2]: apps/api/tests/host-proxy-contract.test.ts — HP-2 sends a hostile student id in every header, body and query slot on all routes and reads what reached the fake fetch and the real API's Db
Tests[D3.3]: apps/api/tests/host-proxy-contract.test.ts — HP-3 compares the exact upstream header set with the allow-list and checks the redirect and credentials settings
Tests[D3.4]: apps/api/tests/host-proxy-contract.test.ts — HP-4 searches every response, header, log line and returned property for the key under each hostile case; HP-15 scans the documents and handler for key, token and address shapes
Tests[D3.5]: apps/api/tests/host-proxy-contract.test.ts — HP-5 sends browser age and consent headers and checks only the session's values go up; Part B shows VC treats a student with no age as a minor
Tests[D3.6]: apps/api/tests/host-proxy-contract.test.ts — HP-6 checks status, body bytes, Retry-After and the dropped headers, and the upstream 401 case; Part B passes a real 429 and a revoked key
Tests[D3.7]: apps/api/tests/host-proxy-contract.test.ts — HP-7 runs 15 Origin variants on all seven routes and the stated check order
Tests[D3.8]: apps/api/tests/host-proxy-contract.test.ts — HP-8 runs each failure cause (network, timeout, 3xx, 401, non-JSON, non-object, over 2 MiB, stalled body, throwing key function, echoed key, and now a key function that never settles) and reads the bytes of the 502
Tests[D3.9]: apps/api/tests/host-proxy-contract.test.ts — HP-10 checks the upstream body of every route against the allow-list, with `__proto__` and `constructor`, and the 400 and 413 cases
Tests[D3.10]: apps/api/tests/host-proxy-contract.test.ts — HP-11 checks the empty mint body and that the answer gains the requested threadId; Part B passes the widget's own acceptance rules
Tests[D3.11]: apps/api/tests/host-proxy-contract.test.ts — HP-13 checks no response carries an access-control header and OPTIONS is 404
Tests[D3.12]: apps/api/tests/host-proxy-contract.test.ts — HP-16 checks every log line against the fixed field set and event list, and that a throwing or rejecting sink changes nothing
Tests[D3.13]: apps/api/tests/host-proxy-contract.test.ts — Part B (HP-1, 2, 3, 5, 6, 8, 9, 10, 11, 12, 14) drives the seven routes against the real chat and voice handlers with the real partner registry, ending with HP-14 the whole widget journey
Tests[D3.14]: apps/api/tests/host-proxy-contract.test.ts — HP-15 reads both documents for the route table, the age rule, the verified-record rule and the old sections
Tests[D3.15]: apps/api/tests/host-proxy-contract.test.ts, apps/api/tests/partners.test.ts, apps/api/tests/partner-voice.test.ts, apps/api/tests/partner-openapi.test.ts, apps/widget/tests/config.test.js — the contract test holds the isolation check (nothing but the test imports the handler, no package entry, no nginx mention, one copy); the other four are the existing partner and widget canaries the contract names, run to show nothing existing moved

Pre-check[D3.1]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.2]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.3]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.4]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.5]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.6]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.7]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.8]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.9]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.10]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.11]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.12]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.13]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.14]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.15]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts` -> exit 0, 67 tests, 67 passed, 0 failed, 0 skipped
Pre-check[D3.15]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partners.test.ts` -> exit 0, 78 tests, 78 passed, 0 failed, 0 skipped
Pre-check[D3.15]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partner-voice.test.ts` -> exit 0, 40 tests, 40 passed, 0 failed, 0 skipped
Pre-check[D3.15]: 492444f9 `cd apps/api && pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partner-openapi.test.ts` -> exit 0, 15 tests, 15 passed, 0 failed, 0 skipped
Pre-check[D3.15]: 492444f9 `cd apps/widget && node --test --test-timeout=60000 --test-force-exit tests/config.test.js` -> exit 0, 12 tests, 12 passed, 0 failed, 0 skipped
Also on 492444f9: `cd apps/api && pnpm exec tsc --noEmit` -> exit 0, no output; `cd apps/widget && node --check host-proxy/vc-host-proxy.js` -> exit 0. No skips. The batch ran in one lock call, written to files, never piped. Full record: `qa/evidence/host-proxy-ref/precheck-492444f.md`.

### Falsification (one single-hunk edit per run unless stated, in the copy `D:/vc/.worktrees/hp-falsify`, never in this tree)
Full table with the failed-test lists: `qa/evidence/host-proxy-ref/falsify-492444f.md`. All runs are on 492444f9, `tests/host-proxy-contract.test.ts` only, 67 tests green before and after. A criterion counts as falsified only when a test whose name starts with the contract-named test id is in the failed set.

Falsify[D3.1]: M11 `if (m.route.method !== method) continue;` -> `if (false) continue;`, `apps/widget/host-proxy/vc-host-proxy.js:289` -> red: 19 of 67 tests fail, 3 of them named "HP-1:"; restored, git clean
Falsify[D3.1]: M16 (repair H1) `nodeHandler` url taken from `req.url` only, `apps/widget/host-proxy/vc-host-proxy.js:477` -> red: 1 of 67 tests fail, 1 of them named "HP-17: mounted"; restored, git clean
Falsify[D3.2]: M1 student id taken from the `x-vc-student-id` request header, `apps/widget/host-proxy/vc-host-proxy.js:317` -> red: 4 of 67 tests fail, 3 of them named "HP-2:"; restored, git clean
Falsify[D3.3]: M2 the browser `Authorization` header copied upstream, `apps/widget/host-proxy/vc-host-proxy.js:367` -> red: 2 of 67 tests fail, 2 of them named "HP-3:"; restored, git clean
Falsify[D3.4]: M3 the key put in a log line (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:359 and :208` -> red: 7 of 67 tests fail, 2 of them named "HP-4:"; restored, git clean
Falsify[D3.5]: M4 browser age used and consent sent as false (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:365 and :366` -> red: 4 of 67 tests fail, 2 of them named "HP-5:"; restored, git clean
Falsify[D3.6]: M6 an upstream 401 passed through, `apps/widget/host-proxy/vc-host-proxy.js:393` -> red: 4 of 67 tests fail, 2 of them named "HP-6:"; restored, git clean
Falsify[D3.7]: M5 the Origin check skipped (two hunks, one file), `apps/widget/host-proxy/vc-host-proxy.js:303 and :304` -> red: 5 of 67 tests fail, 3 of them named "HP-7:"; restored, git clean
Falsify[D3.8]: M7 upstream error text added to the 502, `apps/widget/host-proxy/vc-host-proxy.js:387` -> red: 7 of 67 tests fail, 5 of them named "HP-8:"; restored, git clean
Falsify[D3.8]: M17 (repair H2) the key function awaited with no timer, `apps/widget/host-proxy/vc-host-proxy.js:270` -> red: 1 of 67 tests fail, 1 of them named "HP-8: a key function that never settles"; restored, git clean
Falsify[D3.9]: M8 unknown body fields forwarded, `apps/widget/host-proxy/vc-host-proxy.js:156` -> red: 4 of 67 tests fail, 1 of them named "HP-10:"; restored, git clean
Falsify[D3.10]: M9 the added threadId dropped on the mint, `apps/widget/host-proxy/vc-host-proxy.js:410` -> red: 2 of 67 tests fail, 2 of them named "HP-11:"; restored, git clean
Falsify[D3.11]: M10 an `access-control-allow-origin` header added, `apps/widget/host-proxy/vc-host-proxy.js:103` -> red: 33 of 67 tests fail, 1 of them named "HP-13:"; restored, git clean
Falsify[D3.12]: M12 a non-fixed field (the route path template) added to every log line, `apps/widget/host-proxy/vc-host-proxy.js:208` -> red: 6 of 67 tests fail, 1 of them named "HP-16:"; restored, git clean
Falsify[D3.13]: M13 the voice mint forwarded to the wrong upstream path, `apps/widget/host-proxy/vc-host-proxy.js:353` -> red: 5 of 67 tests fail, 1 of them named "HP-14:"; restored, git clean
Falsify[D3.14]: M14 the guide stops saying the age must not come from a student-editable field, `docs/partner-integration.md:100` -> red: 1 of 67 tests fail, 1 of them named "HP-15:"; restored, git clean
Falsify[D3.15]: M15 a product source file mentions `host-proxy`, `apps/api/src/main.ts:2` -> red: 1 of 67 tests fail, 1 of them named "D3.15:"; restored, git clean

mutant-cap-raise: 17 mutants were run, 7 beyond the cap of 10 at tier L. Cause: the contract has 15 criteria and the follow-up asked for one falsification per criterion; the review repairs added one mutant each for H1 and H2. This is a process choice recorded here, not a product claim.

## Capability coverage
| Capability (clause) | Named check | Falsifying edit (single hunk, single file) | Result |
|---|---|---|---|
| D3.1 seven routes, nothing else | HP-1 (drift read, hostile paths), HP-12, HP-17 mounted | M11 `vc-host-proxy.js:289`; M16 `:477` | red, 3 named test(s) of 19 failing; red, 1 named test(s) of 1 failing |
| D3.2 identity only from the session | HP-2 | M1 `vc-host-proxy.js:317` | red, 3 named test(s) of 4 failing |
| D3.3 upstream headers built from nothing | HP-3 | M2 `vc-host-proxy.js:367` | red, 2 named test(s) of 2 failing |
| D3.4 the key never leaves the server | HP-4, HP-15 scan | M3 `vc-host-proxy.js:359` and `:208` (two hunks) | red, 2 named test(s) of 7 failing |
| D3.5 unknown age and consent left out | HP-5 | M4 `vc-host-proxy.js:365`, `:366` (two hunks) | red, 2 named test(s) of 4 failing |
| D3.6 VC's answer reaches the widget | HP-6 | M6 `vc-host-proxy.js:393` | red, 2 named test(s) of 4 failing |
| D3.7 refused before upstream, in order | HP-7 | M5 `vc-host-proxy.js:303`, `:304` (two hunks) | red, 3 named test(s) of 5 failing |
| D3.8 an upstream failure is one plain 502 | HP-8 | M7 `vc-host-proxy.js:387`; M17 `:270` | red, 5 named test(s) of 7 failing; red, 1 named test(s) of 1 failing |
| D3.9 only allow-listed body fields | HP-10 | M8 `vc-host-proxy.js:156` | red, 1 named test(s) of 4 failing |
| D3.10 the voice mint | HP-11 | M9 `vc-host-proxy.js:410` | red, 2 named test(s) of 2 failing |
| D3.11 no CORS | HP-13 | M10 `vc-host-proxy.js:103` | red, 1 named test(s) of 33 failing |
| D3.12 logs (fixed fields) | HP-16 first test | M12 `vc-host-proxy.js:208` | red, 1 named test(s) of 6 failing |
| D3.12 logs (a throwing or rejecting sink changes nothing) | HP-16 second test | none run | UNVERIFIED by a mutant (debt): it passed against the stub; removing the `try`/`catch` in `emit` should turn it red, not run |
| D3.13 contract test against the real chat API | HP-14 and the Part B tests | M13 `vc-host-proxy.js:353` | red, 1 named test(s) of 5 failing (also red in Part A; no edit only Part B can see) |
| D3.14 the documents corrected in place | HP-15 | M14 `docs/partner-integration.md:100` | red, 1 named test(s) of 1 failing (the test reads the sentence's words; a rewording that keeps them would pass) |
| D3.15 isolation: nothing imports the handler | `D3.15:` isolation test | M15 `apps/api/src/main.ts:2` | red, 1 named test(s) of 1 failing |
| D3.15 scope: only the four files change | none (a checker command) | none | UNVERIFIED by a test: `git diff --name-only 4aea79fe HEAD` is the proof, see the pre-check evidence |

## Not done, stated plainly
- **Later items from the senior review (not built, no test):** (3) after a 413 the handler keeps draining the rest of the body until Node's request timeout; (4) a browser disconnect does not abort the upstream call, so a closed tab leaves a turn running up to 110 s; (5) a GET without `Origin` is served and can spend the student's rate limit (the guide now says so and recommends `SameSite=Lax` or stricter; the contract's "does not cover" section already admits it).
- **Real hosts:** the Pathlynks and Vidysea site repos, deployment and a token route are not part of this unit. Q2, Q5, Q15 and Q23 stay UNVERIFIED for them.
- **Express itself** was not installed or run; `originalUrl` was proven with a request that carries both fields.
- **One copy with restore** against the contract's copy per mutant (see the top).
- **Red phase:** HP-16 (throwing sink half) and the D3.15 isolation test passed against the empty stub.
- **No full suite, no browser run, no push, no merge.**
- **Data-boundary check** (`python D:/ai_os/.claude/skills/_shared_validation/data_boundary.py D:/vc/.worktrees/host-proxy-ref`, output to a file, run on the tree with the code head 492444f9): 118 files on the tree are flagged, 0 of them added or changed by this unit (the flagged list was compared, path by path, with `git diff --name-only 9256b85a..HEAD` plus the three files of this round, 16 files, both sorted, in repo-relative forward-slash form). Instrument check: one flagged path, `qa/.delivery/context/<hash>.handoff.json`, and one changed path, `apps/api/tests/host-proxy-contract.test.ts`, are in the same form, and the comparison script printed both before the 0 was trusted. All 118 are tracked or untracked files that came with the base or other units (`qa/.delivery`, mostly); the check exits non-zero for the tree as a whole, which is the open safe-domains question for Umesh, not something this unit changed.
- **Leftovers, not deleted:** `D:/vc/.worktrees/hp-falsify` (detached at 492444f9, clean, with an offline `node_modules` install); the build agent's scratch scripts and logs in the session scratchpad. Nothing else.

## Asks for the checker (outcome, not construction)
1. Identity and key: drive all seven routes with hostile browser input in every slot (student id, tenant, key, cookie, Authorization, age, consent, in headers, body, query and path) and read what reached the upstream and what came back; search every response body, header, log line and thrown error for the key and its 43-character secret part.
2. Origin and order: 15 Origin variants (repeated, `null`, mixed case, trailing slash, port, scheme) on all routes, and a POST with no Origin; check no session lookup happens before the origin check.
3. Failure cases: a hung key function, a hung session, a stalled body after headers, an endless upstream body, a 3xx, a 401, a non-object JSON; each must give the same bytes.
4. Mounted path: try a real Express app if one is available offline (none was installed here): `app.use("/api/vc", nodeHandler(proxy))` and a request to `/api/vc/threads`; also a path with a double slash or encoded dot segments under the base path.
5. Weak spots I know: the doc test (D3.14) reads words, not meaning; the throwing-sink half of HP-16 has no mutant; the 413 drain and the missing abort on disconnect (see Not done); a student id with an at-sign, plus or colon is refused by design.
6. Scope: `git diff --name-only 4aea79fe HEAD` against the four allowed files plus the unit's own documents; `git grep` for importers of `host-proxy`; the nginx snippets do not name it.
7. Machine rules: free memory is low and the test lock runs one job at a time. Put your test files in ONE call of `scripts/vc-testlock.sh`; long waits are normal. Delete nothing outside your own throwaway copy.

## Metrics
Metrics: start=2026-11-22T15:45:25+05:30 end=2026-11-22T20:49:09+05:30 builder_min=unavailable check_min=unavailable wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=1 mutations=17 cycle=0 policy=proportional-verification/2026-11-22.19 tokens=unavailable
Start is the commit time of the plan re-read APPROVE (3d43a596), the point from which the build was allowed. End is the clock time when this manifest was written. Waits for the shared test lock dominated the build and were not timed separately.
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
