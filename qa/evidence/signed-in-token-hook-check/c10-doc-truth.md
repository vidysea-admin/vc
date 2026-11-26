# c10 doc truth check (read-only, code head 4fe6a0a1, base f8342c5e)

Code opened (all under apps/): api/src/auth.ts, partners.ts, chat.ts, voice.ts, index.ts, admin-routes.ts; widget/src/vc-widget.js. No tests run.
Doc = docs/partner-integration.md (D); widget README (R); openapi.ts (O).

## FALSE / LOOSE first

| Sentence | Where | Verdict | Code that decides it |
|---|---|---|---|
| "Only a manual mount that ignores `cfg.ok` ... gets a window, and its chat answers "Chat unavailable right now"" | D:112 | FALSE (the window part is true, the text is not) | vc-widget.js:703-712 (invalid setup leaves authValid false), :887 (`dead = !!auth && !authValid`), :916 (`input.disabled = dead`), :1203/:1258 (submit returns when dead). The string UNAVAILABLE_TEXT is written only at :1273, in the anonymous submit path, which is skipped when `auth` is set (:1258). A dead token window shows no such text: input and Send are disabled and nothing is sent. "Never falls back to anonymous" is true (:362, :1258). No test covers this case. |
| "the 60 seconds of cache" term and "(they stop working the moment A is removed)" | D:174 | LOOSE | partners.ts:151, :856-866, :714 (CLI says "within 60 s"). Removal takes effect up to 60 s after the remove, not at once. The +60 s before removing A is not needed for safety (a slow removal only keeps A longer). Totals are right and rounded up: 900+30+60 = 990 s -> "17 minutes", 600+30+60 = 690 s -> "12 minutes". |
| "...up to about 9 minutes" (sample 600 s lifetime) | D:124 | LOOSE | vc-widget.js:408 (`fresh` = at least 60 s left) gives 540 s when the route answers 401/403 (:434). But a refresh that fails any other way (redirect -> fetch error because `redirect:"error"` :429; 500; timeout) keeps the held token until `exp` (:472), i.e. up to the full 600 s (about 10 min). The window also only asks on its next call, so an idle page asks later. |
| "VC checks ... that the page's own address is on your partner record. Only then does it answer" | D:121 (step 4) | LOOSE | partners.ts:1101-1109: the list is checked only when an `Origin` header is sent; a call with no `Origin` is served (:1101). The bullet at D:159 says this correctly. |
| "When VC refuses the token itself (wrong iss, aud or tenant, kid, lifetime, signature, expiry, clock) ... the window sees the 401" | D:184 | LOOSE | Every listed reason is a 401 with the readable header: auth.ts:496-525 (all AuthError reasons except `role`), chat.ts:1196 (401), partners.ts:1108 (readableUnauthorized). A validly signed token with `role` not "student" is `AuthError("role")` (auth.ts:410) -> chat.ts:1196 gives 403 `forbidden`, which readableUnauthorized does not touch (status != 401, :1042), so the browser gets 403 with no access header and shows "Could not get a reply". "VC refuses the token itself" is wider than the list. |
| "an address that no active partner lists never gets it" / "some partner's list" | D:183, D:184 | LOOSE (ok) | partners.ts:905-907: only ACTIVE, non-reserved partners count; "some partner's list" (D:184) omits "active". |
| O: "One refusal is readable: when a site token does not verify, the 401 ... carries the access header ..." | O (served, new line ~819) | LOOSE (ok) | partners.ts:1099-1108: any bearer that is not a `vck_` key and does not verify against a partner (also a garbage or staff token) gets the readable 401; a missing bearer gets none (:1099). The sentence says "site token", close enough. |

## TRUE (each verified)

| Sentence | Doc line | Verdict | Code |
|---|---|---|---|
| Token is a JWT, RS256 (RSA >= 2048) or ES256 (P-256); algorithm from the key, never the token; header carries `kid` | D:~138 | TRUE | auth.ts:148-155, :508-513 (`algorithms:[algorithm]`), :505-506 (no string kid -> refused) |
| `exp`,`iat`,`iss`,`aud`,`jti` all required; lifetime `exp-iat` <= 900; `iss`/`aud` must equal registered | D:~144-156 | TRUE | auth.ts:459, :513-525 (requiredClaims, `exp-iat > 900` -> claims, `exp<=iat` refused) |
| 30 s tolerance: `iat` > now+30 refused; expired token refused 30 s after `exp` | D:~155 | TRUE | auth.ts:97, :515, :524 |
| `role` must be "student"; `tenant` must equal the partner id; `studentId` claim | D:146, ~155 | TRUE | auth.ts:320, :410, :526 (`context.tenantId !== config.partnerId`), :394-399 |
| `age` number, `isMinor` true = minor; false = adult unless age < 18; neither = minor; only boolean `true` consent counts | D:~147-149 | TRUE | auth.ts:414-419 |
| studentId: letter/digit first, then letters digits . _ -, up to 128 ("VC's own rule") | D:134 | TRUE (route rule) | server.ts:103, chat.ts:369, widget :43. The token check alone is looser (auth.ts:414), but a non-matching id matches no route. |
| Partner chosen from `tenant`; partner with keys never falls back to other verifiers | D:~158 | TRUE | auth.ts:497-503, :533-540; index.ts:830-835. Revoked partner: no config (partners.ts:921), fallback refuses partner tenants (index.ts:833) |
| `kid` 1-64 chars `[A-Za-z0-9._-]`; issuer/audience 1-200 no space/control | D:157 | TRUE | partners.ts:577-579, :617, :629-631 |
| At most 2 keys; first key needs issuer+audience; second reuses them; RSA>=2048 / P-256 only | D:166, 172 | TRUE | partners.ts:576, :613-642 |
| CLI: `partner token-key add|remove|list`, options `--kid --pem-file --issuer --audience`; list prints issuer, audience, kids, never key text; remove "within 60 s" | D:166-176, 298-300 | TRUE | partners.ts:668-670, :686-732; apps/api/package.json:16 |
| `partner list` shows `origins` | D:183 | TRUE | partners.ts:683 |
| 60 s registry cache; new key usable within 60 s; "wait 60 s before signing with B" | D:160, 173 | TRUE | partners.ts:151, :856, :859-865, :732 |
| Address list: `https://host[:port]`, plain http only localhost/127.0.0.1, no path/wildcard; PATCH `/admin/api/sites/<id>` body `{origins}` replaces whole list; admin role; `sites.update` | D:~168 | TRUE | partners.ts:413-426, :552 (replace); admin-routes.ts:93, :543-556 (minRole admin) |
| Browser rule: Origin sent and not on the token's own partner list -> 401; no Origin -> served; server key never gets browser access | D:159 | TRUE | partners.ts:1101-1109, :1099 (`vck_` -> inner, no header) |
| Troubleshooting 1: address missing -> no cross-origin header (preflight and 401), browser hides answer, window sees no 401, no retry, "Could not get a reply" / "Could not load your chats" | D:183 | TRUE | partners.ts:1062-1085 (preflight only for listed address), :1109 (`unauthorized()` has no ACAO); vc-widget.js:1018-1025 (status 0), :1235, :1525 |
| Address listed by another partner only: preflight ok, then 401 without header | D:183 | TRUE | partners.ts:1109 |
| Sign-in text on chat turn "Please sign in again. Your question is kept for Retry." / load text "Could not load your chats. Please refresh or start a new chat." | D:123 | TRUE | vc-widget.js:1235, :1525, :1025 (signedOut -> 401) |
| Route 401 or 403 means signed out; other status = unavailable; redirects refused; 15 s limit over the whole exchange; keeps held token on non-signed-out failure; studentId change = signed out; `expiresAt` must parse and be in the future | D:122-123, 134 | TRUE | vc-widget.js:41, :417-447, :429 (`redirect:"error"`), :434-435, :447, :472 |
| Refresh when under 60 s remain; VC 401 -> ask route once, retry once; second 401 shown | D:122 | TRUE | vc-widget.js:40, :408, :484-497 |
| https needed for VC address and absolute token route; http only localhost/127.0.0.1/[::1]; path must start with one `/` | D:112, README | TRUE | vc-widget.js:163-173, :141-147, :703 |
| proxy wins (one warning); token mode drops key; voice-proxy ignored; script tag with bad config logs `vc-widget:` error and mounts nothing | D:112 | TRUE | vc-widget.js:118, :141-144, :1542-1545 |
| Token in memory only; bearer to VC with no cookies; token route gets the session cookie (cross-origin route needs `credentials: include`) | D:115-119 | TRUE | vc-widget.js:10, :429, :489 (`credentials:"omit"`), :705 (`include` for absolute) |
| `getHeaders` goes to the token route only | D:190 | TRUE | vc-widget.js:424-428 vs :487 |
| Section 4 added lines (max 2 keys; 60 s; list shows no key text) | D:298-300 | TRUE | partners.ts:576, :714, :708 |
| Section 2a line: proxy mode has no script attribute, 2b does | D:76 | TRUE | vc-widget.js:696-712, :141 |
| README token-url row and Signed-in mode paragraph; "voice works" (student route + mint are in the CORS-eligible set; widget `voiceAvailable` true for token mode) | R:28, R:93 | TRUE | partners.ts:993-1004; vc-widget.js:218 |
| O comment: verified token + listed own origin -> served with access headers; other case = readable 401 | O comment | TRUE | partners.ts:1107-1111 |
| O: "student chat routes also accept a site token ... RS256 or ES256" | O served | TRUE | auth.ts:148-155, index.ts:830-835 |
| O: "A served answer carries the browser access header only for a verified site token whose page address is on that partner's own list" | O served | TRUE (student routes) | partners.ts:1109-1111. Context is the student routes; the anonymous page-key route also gets the header (:1117-1126), a different route. |
| O: "A server key never gets an access header" (also securityScheme: "not even on a 401") | O served x2 | TRUE | partners.ts:1099 (returns inner, no header), :1041-1048 not reached; keyForCors (:1029) |
| O securityScheme: "only student credential a browser may carry" | O served | TRUE (policy) | A global student JWT with Origin falls to `readableUnauthorized(inner)` (:1108): served 200 gets no access header, so a browser cannot read it |

## Preflight (c) and the readable 401 (d)
(c) preflight granted to any address an active, non-reserved partner lists, for the student chat routes: partners.ts:1070-1085, :905-907. TRUE.
(d) readable 401: status 401 only, origin non-empty and listed by an active partner, header is only `access-control-allow-origin` + `vary`, no credentials header: partners.ts:1041-1048. TRUE.

## Not claimed / could not verify
- The docs state no maximum token length (code: server 8192 auth.ts:100; widget refuses a route token over 4096 chars vc-widget.js:42).
- Admin console UI sending the PATCH: only the API action was verified.
- Cookie claim "samesite cross-site" for an absolute route is advice; not checked in code.
