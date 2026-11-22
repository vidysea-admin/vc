# Contract: partner-chatbot (embeddable VC widget + partner API keys + voice)
**Status:** ACTIVE, initialised 2026-10-22 by /checker (contract maintenance only, no verdict)
**Basis:** D-111 (partner-chatbot plan; voice proceeds on Umesh's owner override of A10). Source of truth for the text below: `docs/features/partner-chatbot/spec.md` (2026-10-22). Outcome numbers in `(serves: ...)` refer to "Proposed outcome" in `docs/features/partner-chatbot/intent.md`: 1 = one-script-tag chatbot bubble, 2 = teams call the same API from their backend, 3 = many partners with their own add/rotate/revoke API key, 4 = voice chat in the widget.
**Owner of this file:** /checker. The maker reads it and never edits it; feedback goes to qa/feedback-inbox.md.
**Criteria are copied verbatim from the spec.** Ids [K1]..[D2] are the spec ids; [I1].. are the spec's "Unchanged" list. Work units: pc-partner-keys (K1-K5), pc-widget (W1-W4), pc-voice (V1-V3, after pc-partner-keys and pc-widget), pc-docs-openapi (D1-D2, after pc-partner-keys).

## pc-partner-keys (apps/api, scripts, infra/ubuntu/nginx-vc.conf)
- **[K1]. Partner registry.** (serves: intent#3)
  - A `partners` collection in the virtual_counsellor DB, with these fields: `partnerId`, `name`, `keyHash`, `keyPrefix`, `allowedOrigins[]`, `status` (active or revoked), `createdAt`, `rotatedAt`.
  - `keyHash` = HMAC-SHA256(key, `VC_PARTNER_KEY_PEPPER`).
  - Key format: `vck_<partnerId>_<43-char base64url random>`.
  - The CLI `pnpm -C apps/api partner add|rotate|revoke|list`:
    - prints the raw key only on add and rotate;
    - stores only the hash and prefix;
    - `rotate` invalidates the old key immediately.
- **[K2]. Partner key on the anonymous chat route.** (serves: intent#3)
  - `POST /v1/public/chat/turns` with header `X-VC-Key` and a valid active key: the turn is limited per partner and client, and the partner's id is carried in usage and logs.
  - A malformed, unknown or revoked key gets a uniform 401.
  - No key: the current behaviour is unchanged, unless `VC_PARTNER_KEY_REQUIRED=true`, in which case it gets 401.
  - Key lookup is constant-time on the hash and cached for at most 60 s. A revoke takes effect within 60 s.
- **[K3]. Server-to-server student chat.** (serves: intent#2)
  - The student chat routes (`/v1/students/{sid}/chat/...`) accept `Authorization: Bearer vck_...` together with the headers `X-VC-Student-Id`, `X-VC-Student-Age` and `X-VC-Guardian-Consent`. The tenant is the partner's id.
  - A key from one partner can never read or write another partner's student: the answer is 404.
  - A missing or invalid age means the student is treated as a minor (fail closed).
  - The existing JWT auth is unchanged.
- **[K4]. CORS.** (serves: intent#1)
  - A request whose `Origin` is in the key's `allowedOrigins` gets `Access-Control-Allow-Origin: <that origin>`, `Vary: Origin`, and an answered `OPTIONS` preflight. This applies to the public chat route, the voice session route and the partner OpenAPI route.
  - Any other origin gets no CORS headers. The response is never `*`.
- **[K5]. nginx and the OpenAPI route.** (serves: intent#1, intent#2)
  - nginx proxies the public chat route, the student chat routes, `/v1/partner/openapi.json`, and the voice stream WebSocket (with Upgrade headers), including OPTIONS.
  - Everything else under /v1/ still returns 404.
  - `GET /v1/partner/openapi.json` serves `PARTNER_OPENAPI`, which is exported from openapi.ts. The first version re-exports `STUDENT_API_DRAFT`; pc-docs-openapi fills it in.

## pc-widget (apps/widget/**)
- **[W1]. The widget.** (serves: intent#1)
  - One script, `vc-widget.js`, with no build step at runtime and no external dependency.
  - It renders a floating bubble inside a shadow DOM, so no CSS leaks in either direction.
  - It works at phone width (360 px) and on desktop, and supports the keyboard and screen readers (aria roles).
  - It is configured with `data-vc-key`, `data-vc-api`, `data-vc-proxy`, `data-vc-title`, `data-vc-color` and `data-vc-voice`.
- **[W2]. Text chat.** (serves: intent#1)
  - In key mode, the widget sends `X-VC-Key` and posts to `/v1/public/chat/turns`. In proxy mode, it posts the same body to the host's `data-vc-proxy` URL.
  - It renders the message, the claims and the source links.
  - The footer always shows 14416 / 112.
  - It shows the 401 and 429 states (Retry-After) and a typing indicator.
  - The conversation is kept in memory only. Nothing goes into `localStorage`.
- **[W3]. Demo and tests.** (serves: intent#1)
  - `apps/widget/demo.html` embeds the widget against a local API.
  - Unit tests cover config parsing, request headers per mode, and the 401/429 handling.
- **[W4]. Hosting.** VC serves the script at `/widget/vc-widget.js` (static via nginx), with a long cache and a version in the file name. (serves: intent#1)

## pc-voice (after pc-partner-keys and pc-widget)
- **[V1]. Owner override of A10.** (serves: intent#4)
  - go-live-gate accepts `Owner-override: <iso> — Umesh — D-111` in a10-voice-gate.md in place of `Result: PASS`.
  - The gate output says "A10 OVERRIDDEN by owner (D-111)". Without that line, the gate behaves as today.
- **[V2]. Key-authenticated voice sessions.** (serves: intent#4)
  - Partner keys (server-to-server with student headers, as in K3) can mint voice sessions.
  - Anonymous key callers get voice sessions with the same zero-persistence and crisis rules as the anonymous text route.
  - The voice WebSocket origin check uses the key's `allowedOrigins`.
- **[V3]. Widget mic.** (serves: intent#4)
  - With `data-vc-voice="on"`, a mic button starts and stops a session and shows the live transcript and the reply.
  - A crisis turn shows the fixed crisis message and the helpline.
  - If mic permission is denied, the widget falls back to text.

## pc-docs-openapi (after pc-partner-keys)
- **[D1].** `PARTNER_OPENAPI` in openapi.ts describes the partner routes, their headers, errors and rate limits, and passes an OpenAPI 3.1 validation test. (serves: intent#2)
- **[D2].** `docs/partner-integration.md` is a one-page guide covering: (serves: intent#2, intent#3)
  - the widget snippet for key mode and for proxy mode;
  - a Node proxy example;
  - curl examples;
  - rotating and revoking keys;
  - limits and crisis behaviour.

## Unchanged invariants (spec "Unchanged"; must hold after every unit)
- **[I1].** crisisGuard and the LK10 wording.
- **[I2].** D-110: Tele-MANAS appears only on distress, and the footer always.
- **[I3].** The anonymous zero-persistence rule.
- **[I4].** Grounding redaction.

## PROPOSED-ISSUE (testability flags; proposals only, not edits to the criteria above)
- PROPOSED-ISSUE K1/K2 conflict: K1 says `rotate` invalidates the old key "immediately", K2 allows the key lookup to be cached up to 60 s and says a revoke takes effect "within 60 s". As written, a rotated old key may still authenticate for up to 60 s, so "immediately" is not testable without choosing one reading. Ask the spec owner: does rotate evict the cache entry (immediate), or is 60 s the bound for rotate too? Revoke and rotate should share one stated bound.
- PROPOSED-ISSUE K1 key format ambiguity: `vck_<partnerId>_<43-char base64url>`. base64url contains `_` and `-`, and `partnerId` is not constrained, so the key cannot be split unambiguously if `partnerId` contains `_`. Needs a `partnerId` charset rule (for example `[a-z0-9-]+`) or parsing from the right (fixed 43-char tail) to make "malformed gets 401" testable.
- PROPOSED-ISSUE K2 "constant-time on the hash": timing behaviour is not testable from a black-box test. Testable proxy: lookup compares with `crypto.timingSafeEqual` (or equivalent) on equal-length digests, asserted by code read plus a test that an unknown key and a wrong-hash key return the identical 401 body and status.
- PROPOSED-ISSUE K2 "carried in usage and logs": the log/usage record shape and field name are not stated. Needs a named field (for example `partnerId` in the usage record) so a test can assert it.
- PROPOSED-ISSUE K2 "a revoke takes effect within 60 s" is testable only with an injectable clock or cache TTL; the criterion should require the TTL to be a config value with a test override.
- PROPOSED-ISSUE K2 "limited per partner and client": the limit values and the client identity (IP? header?) are not stated; the 429 + Retry-After contract that W2 depends on is not defined on the server side. Needs the limit numbers and the client key.
- PROPOSED-ISSUE K3 "Authorization: Bearer vck_..." shares the header with the JWT path: the criterion should state the discrimination rule (the `vck_` prefix) and that a malformed `vck_` bearer gets 401, not a fall-through to JWT verification. Also `X-VC-Guardian-Consent` value format and "invalid age" definition are unspecified.
- PROPOSED-ISSUE K4 preflight: an `OPTIONS` preflight does not carry `X-VC-Key` or the Authorization value, so "the key's `allowedOrigins`" cannot be resolved for it. The criterion must state how the preflight origin is decided (for example the union of active partners' `allowedOrigins`) and the preflight status code (200 or 204) and the `Access-Control-Allow-Headers` / `-Methods` values. Also not stated: CORS for the no-key anonymous mode (is the Vidysea website's origin on the list?).
- PROPOSED-ISSUE K5 "Everything else under /v1/ still returns 404" and "including OPTIONS": nginx behaviour is not testable in the node:test suite. Testable form: a static assertion on `infra/ubuntu/nginx-vc.conf` (location blocks, Upgrade headers) plus `nginx -t` if available; otherwise it needs a live check on the Ubuntu host and should say so.
- PROPOSED-ISSUE W1 "no CSS leaks in either direction", "works at 360 px", "keyboard and screen readers (aria roles)": these need a real browser; W3 only requires unit tests for config parsing, headers and 401/429. Add a browser or DOM-level check (shadow-root mode, aria role/label attributes, viewport 360 px screenshot) or state that the check is manual.
- PROPOSED-ISSUE W3 "embeds the widget against a local API": no pass/fail condition for demo.html; needs a runnable command and an expected observable.
- PROPOSED-ISSUE W4 "long cache" is unquantified (needs a `Cache-Control` value, for example `max-age=31536000, immutable`), and "version in the file name" conflicts with the stated path `/widget/vc-widget.js`, which has no version. Needs the exact versioned URL form (and what the unversioned path does).
- PROPOSED-ISSUE V2 "same zero-persistence and crisis rules as the anonymous text route": testable only by reference to the existing anonymous-route tests; the criterion should name them or require an equivalent voice-route test that asserts no write to Mongo.
- PROPOSED-ISSUE V3 "live transcript", "mic button", permission-denied fallback: need a browser or a stubbed `getUserMedia`/WebSocket in DOM tests; the verification method is not stated. Crisis wording must match LK10 (see [I1]).
- PROPOSED-ISSUE D1 "OpenAPI 3.1 validation test": the validator is unnamed. Needs a named validator (for example a pinned package) so the check is reproducible offline, and an assertion that every partner route in K2-K5 appears in the document.
- PROPOSED-ISSUE D2 "one-page guide": "one page" is unmeasured (needs a line or word cap); the curl and Node examples should be executable against the local API so they can be verified rather than only read.
- PROPOSED-ISSUE I1-I4 are invariants with no named test: each should cite the existing test file(s) that must stay green (crisisGuard/LK10, D-110 footer/Tele-MANAS rule, anonymous zero-persistence, grounding redaction) so "Unchanged" is checkable.

## pc-host-proxy-ref (T-071): reference host proxy for the signed-in widget (added 2026-11-22)
**Status:** ACTIVE acceptance; implementation UNVERIFIED, nothing deployed, no real host site involved. Folded by /checker from `qa/feedback-inbox.md` ("2026-11-22 host-proxy-ref (T-071): proposed criterion"). Sources read as data: `docs/features/host-proxy-ref/{intent,spec,plan}.md`, `qa/gates/plan-approved-host-proxy-ref.md`. Unit slug `host-proxy-ref`. Audience api-only: no persona walk. The spec's behaviour ids HP-1..HP-17 name the tests; this section is the acceptance text, and where the two differ this section wins (differences are marked "tightened").
**Check requirements (.8-3, .18-1):** tier L with a dual check, because the handler decides who the student is and holds the server key. The manifest cites `dual-trigger: auth apps/widget/host-proxy/vc-host-proxy.js:<line of the session-to-student-id step>`; the .10-7 small-security waiver is not available for a new file. One named falsification per criterion changed in the cycle (.8-4); the security clauses D3.2 to D3.5, D3.7 and D3.8 use the mutants listed under Falsification.

**Rulings on the two open points (checker, 2026-11-22)**
- **I5 (`quest-successor.md`) "no duplicate product modules": the handler is NOT one, on four conditions that D3.15 checks.** I5 protects plan ownership of the named source targets and the isolated host checkouts. `apps/widget/host-proxy/vc-host-proxy.js` is not a module of either host, no module in this repo does its job, and it is a copyable reference that nothing ships. The conditions: (1) it is ONE plain CommonJS file with no dependency, under `apps/widget/host-proxy/`; (2) nothing in `apps/api/src`, `packages`, `mcp` or `apps/widget/src` imports it, no package entry (`main`, `exports`, `bin`, `files`) lists it and nginx does not serve it; the only importer is its contract test; (3) its header says "reference, copy into the host" and no second copy, TypeScript port or host-specific variant (Pathlynks, Vidysea) is added in this repo; (4) it is not published (I5). Not allowed under I5: a copy elsewhere in the repo, an `apps/api` route for the same job, a published package. This is an interpretation scoped to D3 and adds nothing to I5's text.
- **D3 closes none of Q2, Q5, Q15, Q23.** Those rows are written for the real host checkouts (Pathlynks route, Vidysea route) and stay UNVERIFIED for them. D3 is their importable, testable form in this repo and nothing more.
- **Q16 "No new product module/collection/test file": does NOT apply.** Q16 sits in the D-115/S1-S6 amendment for Q10-Q15 (T-057 lineage) and limits that amendment's own work. T-071 is a separate task. The builder MUST use the new file `apps/api/tests/host-proxy-contract.test.ts`, not `partners.test.ts` (1935 lines, uncommitted edits in the root checkout, so an append would collide at merge). Conditions: the new test file edits no existing fixture or test, is imported by nothing, and is never cited as T-057 evidence. The `partners.test.ts` fallback is withdrawn.
- **Criticality of this fold:** routine (adds a criterion; weakens nothing; enables no irreversible or outward-facing action). The protocol needs no human signature. See the amendment log.

- **[D3] Reference host proxy for the signed-in widget.** (serves: intent#2, intent#3; the importable, local form of K3, K4 and W2 for the widget's `authenticated` mode)
  - **[D3.1] Seven routes and nothing else.**
    - `apps/widget/host-proxy/vc-host-proxy.js` serves exactly these under `basePath`, each to the upstream route and body of the spec's route table (R1 to R7), `{sid}` being the session's student: `GET /threads`; `POST /threads`; `GET /threads/{tid}`; `POST /threads/{tid}/turns`; `GET /profile` (one optional `cursor`); `POST /profile/facts/{fid}/decision`; `POST /voice/session`.
    - Matching is on the raw path, whole path, with no decoding. `{tid}` and `{fid}` must match `^[A-Za-z0-9_-]{1,128}$`. Anything else is 404 `not_found` with no upstream call and no `getSession` call: another method or path, a trailing slash, a case variant, an empty, `.`, `..`, `%` or `;` segment, a path outside or beside `basePath`, `HEAD`, `OPTIONS`, an absolute-form URL. An `X-HTTP-Method-Override` header is ignored.
    - The upstream URL is the `vcBaseUrl` origin plus a fixed template filled with `encodeURIComponent` of validated pieces. It is never built from the incoming URL string.
    - A test reads `apps/widget/src/vc-widget.js` and fails when the paths the widget calls differ from the handler's table (tightened: the voice path is read from the widget too).
  - **[D3.2] Identity comes only from the host session.**
    - The student id is `getSession(req).studentId` and nothing else. It must match `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`, otherwise there is no session (D3.7).
    - A student id, tenant, age or consent in a browser header, query, body or cookie, and any thread id the browser names, changes nothing: the upstream path and `x-vc-student-id` both carry the session's id.
    - Against the real chat API, student B's session cannot read (R3), send (R4) or mint (R7) on student A's thread, cannot decide on A's fact (R6) and cannot page with A's profile cursor (R5). VC refuses each (A's thread: 404; the others a 4xx passed through, never 2xx, the exact status recorded by the test). B's profile holds none of A's facts, A's stored rows are byte-identical afterwards, and `chat_threads` has no row for any id the browser named.
    - Two sessions interleaved with spy delays each reach VC with their own student in path and header (no state shared between requests).
    - `getSession` is called once per request, and only after D3.1 and the origin check have passed.
  - **[D3.3] Upstream headers are built from nothing.**
    - The header object the handler passes to `fetch` has exactly these names: `authorization` (the server key), `x-vc-student-id`, `x-vc-student-age` and `x-vc-guardian-consent` only by D3.5, `content-type: application/json` only when the upstream call has a body, and `accept: application/json`. (Headers Node adds itself are outside this; Part B also checks the recorder around the real `fetch`.)
    - Nothing is copied from the browser request: no `Authorization` or `Proxy-Authorization` (any casing, repeated), no `X-VC-*`, `Cookie`, `Host`, `Referer`, `User-Agent`, `Forwarded`, `X-Forwarded-*` or `X-Real-IP`.
    - The call uses `redirect: "error"` and never `credentials: "include"`. A 3xx answer from VC is the D3.8 502 after one call. The upstream origin is always the configured `vcBaseUrl` origin.
  - **[D3.4] The server key never leaves the server.**
    - `serverKey` (a string, or a function read per call so a rotation applies) must match `^vck_srv_[a-z0-9-]{2,32}_[A-Za-z0-9_-]{43}$`. Construction throws `VcHostProxyConfigError` for: a page key (`vck_pub_`), a malformed key, a `vcBaseUrl` that is not a bare origin (https, or http only for the host names exactly `127.0.0.1`, `localhost`, `[::1]`; no userinfo, query, fragment or path other than `/`) (tightened), an `allowedOrigins` list that is empty or holds `*`, `null` or anything but `https://host[:port]` (http only for the same loopback names) (tightened), and a bad `basePath` (the widget's rule, `vc-widget.js:454-457`). No error message holds the key.
    - The key appears only in the upstream `authorization` header: in no response body or header, no log line (D3.12), no error or thrown message, and no property of the objects `createVcHostProxy` and `nodeHandler` return (`JSON.stringify` and `util.inspect` checks). A key function that throws or returns a bad key gives the D3.8 502.
    - Tightened: if the upstream answer text contains the key, the handler answers the D3.8 502 instead of passing it. This replaces the "recorded as a limit" paragraph in spec HP-4.
    - None of the four changed files holds a string matching `vck_(pub|srv)_[a-z0-9-]+_[A-Za-z0-9_-]{43}` (a placeholder with `...` is allowed); the test mints its keys at run time.
  - **[D3.5] Unknown age and consent are left out, so the student is a minor.**
    - `x-vc-student-age` is sent only when `session.age` is an integer from 0 to 120, as a decimal string; `x-vc-guardian-consent: true` only when `session.guardianConsent === true`. Otherwise the header is omitted. Never `false`, never a guessed or rounded age, never a browser value.
    - With no age, VC's own `403 consent_required` on `GET /threads`, `GET /profile` and the decision route reaches the browser unchanged; create and open of a thread still work. With an adult age the same routes answer 200.
  - **[D3.6] VC's answer reaches the widget.**
    - VC's status (an integer 200 to 599) and JSON object body arrive unchanged, with `retry-after` only when it matches `^[0-9]{1,6}$` (tightened). The handler adds `cache-control: no-store`, `x-content-type-options: nosniff` and `content-type: application/json; charset=utf-8`; no other upstream header is copied (`set-cookie`, `www-authenticate`, `location`, `server`, `x-powered-by`, `access-control-*`).
    - Exceptions: an upstream 401 (a rejected server key) is the D3.8 502 with the fixed log event `vc_key_rejected`, so the widget never tells the student to sign in again; the voice mint gains `threadId` (D3.10).
  - **[D3.7] Refused before any upstream call, in this order.**
    1. not in the table: 404 `not_found` (D3.1);
    2. `Origin`: present and not byte-for-byte equal to an entry of `allowedOrigins` (so `null`, a look-alike, another port or scheme, a trailing slash, another case, a repeated or non-string header), or absent on a POST: 403 `forbidden_origin`. A GET may omit `Origin`. `getSession` is not called for a refused origin;
    3. no session: `getSession` returns null or an unusable id, throws, or does not answer within the session timeout (default 5 s, option `timeoutMs.session`; tightened, plan risk R3 decided): 401 `unauthorized`, no `www-authenticate`, one fixed log event;
    4. a POST whose media type is not `application/json` (parameters and case ignored): 415 `unsupported_media_type`;
    5. a POST body over 65536 bytes (the read stops there, nothing beyond is buffered): 413 `body_too_large`;
    6. invalid JSON, a body that is not an object, a wrong field type or length, a bad `threadId` on the mint, or any query other than one valid `cursor` on `GET /profile`: 400 `invalid_request`. The cursor must match `^[A-Za-z0-9_-]{1,1024}$` (tightened: VC issues base64url only, `chat.ts:716`).
    - Every refusal body is `{"error":"<code>"}` with `content-type: application/json; charset=utf-8`, `cache-control: no-store`, `x-content-type-options: nosniff`.
  - **[D3.8] An upstream failure is one plain 502.**
    - A network error, a timeout, a 3xx, an upstream 401, a body that is not JSON, not a JSON object (tightened: every listed VC route answers an object) or over 2 MiB, a throwing key function, and an upstream answer holding the key all give the same byte-identical `502 {"error":"upstream_unavailable"}` with the D3.7 headers. It carries no upstream status, body, URL, host or error text.
    - One attempt, no retry. The timeout covers the whole call including reading the body (a body that stalls after its headers is cut), aborts the upstream call, and defaults to 110 s for R4 and 15 s for the other routes, both below the widget's 130 s (`vc-widget.js:739`). The test reads the defaults (an exported constant or accessor of the builder's choice). The body read stops at 2 MiB (an endless body does not hang or fill memory).
  - **[D3.9] Only allow-listed body fields go up.**
    - R2: upstream body `{}` whatever the browser sent (empty body = `{}`). R4: `text` (string, 1 to 4000) and optional `clientTurnId` (string, 1 to 128). R6: `action` (one of `confirm`, `correct`, `erase`, `reject`) and optional `value` (string, 1 to 1000), `candidateId`, `expectedVersion`, `threadId` (strings, 1 to 128). R7: no upstream body.
    - Any other field is dropped, not forwarded and not refused (the VC schemas are `.strict()`, so forwarding would be a 400): `quest`, `memoryConfirmation`, `studentId`, `tenantId`, `isMinor`, `guardianConsent`, `role`, `__proto__`, `constructor`. A wrong type or length is 400. After a request with a `__proto__` key, `Object.prototype` is unpolluted. The cross-field rules (a `correct` needs a `value`, a candidate needs a version) stay VC's; its 400 passes through.
  - **[D3.10] The voice mint.**
    - `POST /voice/session` takes `{threadId}` (string matching `^[A-Za-z0-9_-]{1,128}$`) from the browser body, calls `POST /v1/students/{sid}/chat/threads/{tid}/voice/sessions` with an empty body, and on a 2xx JSON object returns VC's answer with `threadId` set to `{tid}`, overwriting any `threadId` VC sent. A 2xx proves VC found the thread under the session's student.
    - 4xx and 5xx bodies pass through without `threadId`; `403 voice_unavailable` and `429 voice_busy` with `Retry-After` reach the widget (`voice.js:237-252`). The 2xx answer passes `VoiceSessionResponseSchema` plus the widget's own acceptance rules restated from `voice.js:276`.
  - **[D3.11] No CORS.** No response, success or refusal, carries an `access-control-*` header, and `OPTIONS` is 404 (the widget is same-origin with its host). An upstream `access-control-allow-origin: *` is dropped (D3.6).
  - **[D3.12] Logs.** `log(line)` (default: none) is called with plain objects whose keys are only `event` (`refused`, `forwarded`, `upstream_failed`, `vc_key_rejected`, `session_failed`), `route` (R1 to R7), `status`, `upstreamStatus`. No student id, thread id, fact id, text, header, URL or error message. A `log` that throws does not change the response.
  - **[D3.13] Contract test against the real chat API.**
    - `apps/api/tests/host-proxy-contract.test.ts`, one file, run through `vc-testlock.sh`, red before green. Part A drives the handler with a recording fake `fetch`; Part B puts the real chat and voice handlers behind a loopback `node:http` server, with the real partner registry, the fake Db and a fake host session, and the handler's `fetch` pointed at it.
    - One journey passes through the proxy: list (empty), create, turn (the same `clientTurnId` again answered once, one stored turn pair), history, list, profile and a decision, voice mint, a crisis message returning VC's fixed crisis reply unchanged; every stored row carries the partner id as tenant and the session's student.
    - The "upstream routes still exist" test fails when an upstream route is renamed (R1 to R7 are not 404 `not_found` for the session's own student). The real 429 `Retry-After` reaches the browser, a revoked server key shows as the D3.6 502, and the `nodeHandler` adapter serves a GET and a POST over a real `node:http` server, cuts a 200 KiB body near 64 KiB with 413, and answers 400 (not a hang) for an already consumed stream.
  - **[D3.14] The documents are corrected in place.**
    - `docs/partner-integration.md`: "Voice sessions are coming" is gone; a new section lists all seven paths and the voice mint, names `apps/widget/host-proxy/vc-host-proxy.js`, says that a host that does not know the age sees `consent_required` on the list and profile routes, says the Express sample serves the older `data-vc-proxy` mode only, and says to mount the adapter before body parsers. `apps/widget/README.md`: names `data-vc-manual`, `authenticated`, `basePath`, `getHeaders`, `transport` and the reference file, and says a script tag cannot turn the mode on. Both are additions in their own sections; nothing else in either file changes.
    - Neither holds a key literal (D3.4) or an email address. The string checks are necessary, not sufficient: the checker reads the new sections against the code.
  - **[D3.15] Scope and isolation (the I5 conditions).** From the commit that carries this section to the unit head, `git diff --name-only` lists only `apps/widget/host-proxy/vc-host-proxy.js`, `apps/api/tests/host-proxy-contract.test.ts`, `docs/partner-integration.md`, `apps/widget/README.md` and the unit's own `qa/manifests|evidence|verdicts|checkpoints` files. So `apps/widget/src`, `apps/api/src`, `packages`, `mcp`, `qa/contracts`, every existing test and fixture, `apps/widget/tests/stub-server.js`, `apps/widget/package.json`, the root `package.json` and `pnpm-lock.yaml` are unchanged, and no dependency is added. `git grep` shows that nothing but the contract test imports `host-proxy`, and the nginx snippet does not name it. The handler's header says "reference, copy into the host".
- **Proof (instruments, all offline):** from `D:/vc/.worktrees/host-proxy-ref/apps/api`: `bash D:/vc/scripts/vc-testlock.sh timeout 600 pnpm exec tsx --test tests/host-proxy-contract.test.ts` and the same with `pnpm exec tsc --noEmit`; from `apps/widget`: the same lock with `node --check host-proxy/vc-host-proxy.js` and `node --test tests/config.test.js` (canary); the D3.15 `git diff --name-only` and `git grep`; the key and address scans over the four changed files. Tests are named by spec behaviour id (HP-1 to HP-17, test names in `spec.md`). Never piped into `tail` or `head`.
- **Hostile variants (each needs a test; the spec lists most, those marked NEW are added here):** `X-VC-Student-Id` in two casings and repeated; browser `Authorization` (two casings) holding a real-looking server key; a cookie holding the key string; browser `X-VC-Student-Age: 40` and `X-VC-Guardian-Consent: true` on a session with no age; `?studentId=`, body `studentId`/`sid`; another student's thread id, fact id and profile cursor; a session id of `../x`, `a/b`, `a%2Fb`, empty, 129 characters, a non-string; ages `-1`, `121`, `17.5`, `"17"`, `NaN`, `null`, consent `"true"` and `1`; `%2e%2e`, `%2F`, `%252F`, `//threads`, `/threads/abc..`, `/threads/{tid}/turns-extra`, `/threads/`, a `basePath` look-alike, an absolute-form URL, a null byte, repeated and CRLF `cursor`, a 1025-character cursor, `?limit=50`; five wrong content types and none; a body of 64 KiB + 1, malformed JSON, an array, `null`, `__proto__`, an unknown field `isAdmin`, a 4001-character text, a 129-character `clientTurnId`, duplicate keys; `Origin: null`, a look-alike, another port, `http` for an `https` entry, two `Origin` headers; an upstream 401, 302, HTML, an array, 2 MiB + 1, an error whose text holds the key, a 200 body that holds the key (NEW), a body that stalls after its headers (NEW), an endless body (NEW), a status of 99 or 600 (NEW), `retry-after` of `Wed, 21 Oct`, `-1`, `1e9x`, 1234567 (NEW); a `getSession` that never resolves (NEW), throws, returns `{}` or `{studentId: 7}`; interleaved sessions A and B (NEW); a `vcBaseUrl` with userinfo, a path, or `http://localhost.<other>` (NEW); an empty `allowedOrigins`, `*` and `null` entries (NEW); a log scan for the key, the student id, the thread id, the text and the cookie value over every route and refusal.
- **Falsification (the .8-4 floor, a copy per mutant; green before, red after, restored; at most 10 at L):** (1) take the student id from the `x-vc-student-id` request header (D3.2, HP-2); (2) copy the browser `Authorization` upstream (D3.3, HP-3); (3) put the key in a log line or error text (D3.4, HP-4 and HP-16); (4) send `x-vc-student-age` from the browser or send consent `false` (D3.5, HP-5); (5) skip the `Origin` check (D3.7, HP-7); (6) pass an upstream 401 through (D3.6, HP-6); (7) pass upstream error text in the 502 (D3.8, HP-8); (8) forward unknown body fields (D3.9, HP-10); (9) drop the added `threadId` on the mint (D3.10, HP-11); (10) add an `access-control-allow-origin` header (D3.11, HP-13).
- **NOT-YET-MEASURED / does not cover:** deploying or configuring any host; the real Pathlynks and Vidysea sites, their sessions, cookie flags (`SameSite`) and CSRF defences beyond the Origin rule, so Q2, Q5, Q15 and Q23 stay UNVERIFIED for the real hosts; the Vidysea FastAPI host (this section is its specification, not code); how a host derives age and guardian consent (Q2's live-consent proof stays UNVERIFIED); a real-browser walk with the widget mounted over the handler; a live call to VC or a real model, and the 110 s turn timeout under real latency; the proxy's reachability behind a real nginx; Quest role and island context (parked); rate limiting in the proxy (VC's limit passes through); a VC token route and CORS on student routes (not built, by decision). A `GET` with no `Origin` is served by design (a cross-site page cannot read it); that is a stated limit, not a proof of CSRF safety.

## Amendment log (host-proxy-ref)
- 2026-11-22T15:14:09+05:30 · routine/additive · /checker added [D3] (D3.1 to D3.15) from the T-071 feedback-inbox entry, tightened D3.1, D3.4, D3.6, D3.7, D3.8, D3.9, added hostile variants and a falsification list, and ruled on I5 (not a duplicate module, on conditions D3.15 checks) and Q16 (does not apply; the new test file is required). No existing row, invariant or `quest-successor.md` text was edited, renumbered or loosened. Why: the real-host rows Q2, Q5, Q15 and Q23 give this repo's reference handler no checkable criterion.
