# Senior engineering review, T-071 host-site proxy reference handler

Saved by the maker from the reviewer's hand-back on 2026-11-22. The findings and checks are the reviewer's words; the last section is the maker's.
Reviewer: a fresh `senior-software-engineer` agent (Sonnet), read-only. It read code and git only, ran no test, no typecheck and no Express, and did not read qa/manifests, qa/verdicts, qa/evidence or qa/briefs.
Head reviewed: 75a44eac. Line numbers are in `apps/widget/host-proxy/vc-host-proxy.js` at that head unless another file is named.

## Verdict: Warning

No security defect was found in the handler. One documentation fault makes the handler answer 404 on every route in the Express setup the guide shows.

## Findings

1. Fix before merge. `docs/partner-integration.md` (the wiring snippet, `app.use("/api/vc", nodeHandler(proxy))`) against vc-host-proxy.js:277-281 and 471-476.
   - Express `app.use(path, fn)` strips the mount path from `req.url`, so the handler sees `/threads`. The handler matches `url.indexOf(basePath) === 0` on that value and `nodeHandler` passes `req.url`, so every request is 404 `not_found`.
   - This fails closed. A partner who "fixes" it by mounting with no path would have a handler that answers 404 to the whole site and never calls `next()`.
   - HP-17 uses a bare `node:http` server, so no test catches this.
   - Smallest fix: in `nodeHandler`, pass `req.originalUrl || req.url`, add one test with a fake request that has both fields, and note in the guide that the handler answers 404 for any other path.
   - The reviewer did not run Express. It is confident from Express's documented `app.use` behaviour, but it is unrun.
2. Later. vc-host-proxy.js:270. `await key()` has no timer, unlike `getSession`. A key function that never resolves leaves the request open until the server's own timeout. No test covers it. Fix: wrap it in `within(timeouts.session, null, ...)` and send the D3.8 502.
3. Later. vc-host-proxy.js:438-441 and 447-452. After a 413 the handler calls `req.resume()` and keeps reading and discarding the rest of the body. A client can keep a connection busy until Node's request timeout. This is bandwidth only. Fix: send `connection: close` and `req.destroy()` after the 413 response.
4. Later. vc-host-proxy.js:471-494. A browser disconnect does not abort the upstream call. A closed tab leaves a turn running up to 110 s. Fix: on `res` close, abort the controller. Optional.
5. Later, a documentation addition. The guide does not say that a GET without `Origin` is served. A cross-site no-cors GET is not readable, but it can spend the student's rate limit. The guide also gives no advice on the session cookie's `SameSite`. The contract's "does not cover" section already admits this. Add one sentence recommending `SameSite=Lax` or stricter.

## Checks that held

- Identity. The student id comes only from `getSession(req).studentId` (:316-317), validated with the pattern VC itself uses (`PATH_ID_PATTERN`, server.ts:99). Age and consent come only from the session (:318-320, 365-366). The only browser-chosen values that reach upstream are body fields that passed the whitelist. Path ids and the cursor are regex-checked. R6's `threadId` goes up in the body, but VC scopes it to the session's student.
- Credentials. The key is added only at :364. No `Cookie` or `Authorization` header is copied, because the header object is built from nothing. The key appears in no error message, log, response or returned object (`Object.freeze({ handle })`). A scan of the response text for the key's 43-character secret part gives a 502 (:403-407).
- Forwarding. Routing is on the raw path with anchored regexes. Segments are `[A-Za-z0-9_-]` and the cursor is regex-checked. The URL is built from the validated `vcOrigin` plus the template, with `redirect: "error"` and `credentials: "omit"`. Base URL, origin and base path are all validated at construction. `__proto__` in a body is an own key and is dropped, so nothing is polluted. Unknown fields are dropped.
- Origin. The check is exact-match on all seven routes, runs before `getSession`, and refuses `null`, repeated or non-string values. A POST with no Origin is refused. A GET with no Origin is served, as the contract allows. No CORS header is ever set, and OPTIONS is 404.
- Responses. Only the status, the body, a digit-only `Retry-After` and three fixed headers go to the browser. A 1xx, a 3xx, an upstream 401, non-JSON, a non-object, an oversize body, a stalled body and a timeout each give the same plain 502. The body read is capped at 2 MiB. A reader that is cancelled on failure frees the stream. A 4xx or 5xx JSON object from VC passes through by contract.
- Robustness. Timers are cleared, and a late rejection after a timeout is already handled by `Promise.race`. A throwing or rejecting log function is swallowed. Bad configuration throws at construction.
- Design choices. The student id pattern is identical to VC's, so it is safe. It will 401 a host whose ids contain an at-sign, a plus or a colon, and the guide should say so. The 64 KiB body limit, the 128-character path-segment pattern, the 400 on any non-cursor query, and the 502 for 1xx and 3xx are all safe. The secret scan covers only the server key's secret part, which is what the contract asks for.
- Tests. Part A calls `handle()` with fake request objects and checks both what was sent to the fake `fetch` and what came back: headers, URL and body, 15 Origin variants on all routes, session timing, ordering and logs. Part B repeats the journey against the real chat handlers. Weak spots: Part B calls `handle()` directly, not through `nodeHandler` over HTTP, and there is no Express test (finding 1). A hung key function and a client disconnect have no test. The reviewer found no clause whose test would still pass if its rule were removed, except those two gaps.
- Documents. The README snippet matches `parseConfig` and `mount`. The guide is otherwise sound: it uses a server-side key function and tells the partner to take age only from a verified record. Finding 1 is the only deployment problem.

## Not looked at (reviewer)

The qa manifests, verdicts, evidence and briefs (as instructed); the spec, intent and plan documents; lines 330-494 and 663-983 of the test file (HP-4 construction cases, HP-8 failure causes, HP-9 to HP-12 and the corpus runner); Part B from line 1190 onward (test titles only); VC's chat API source beyond the id and header parsing (partners.ts:793-801, server.ts:99); the widget's voice.js and the D3.15 scope diff. No tests, typecheck or Express run.

## Maker's disposition (not the reviewer's words)

- Repair before the check: finding 1 (the handler must work when mounted on a path, proven with a fake request that carries both `originalUrl` and `url`; no Express install), plus three guide sentences that need no code: the handler answers 404 for any other path, ids with an at-sign, a plus or a colon get 401, and the `SameSite` recommendation of finding 5.
- Finding 2 follows the contract: if D3.8 covers a key function that fails, a key function that never resolves is repaired in this round with a test; if the contract is silent, it is a later item.
- Recorded as later items: findings 3 and 4, and the part of finding 5 about a GET without `Origin`.
