# C10 truth table, coordinator A, head d7d95840 (code unchanged since 4fe6a0a1)
W = apps/widget/src/vc-widget.js, A = apps/api/src/auth.ts, P = apps/api/src/partners.ts, C = apps/api/src/chat.ts, V = apps/api/src/voice.ts.
Two sub-checkers read the code and returned tables; every row cited below that decides a rating was re-opened by the coordinator (marked *).

## Decisive code facts (read by the coordinator)
- *P:1096-1111: a token that VERIFIES, from an address on its own partner's list, gets the access header on every answer of the inner handler (P:1110); a token that does NOT verify gets it only on a 401 and only if some active partner lists the address (readableUnauthorized P:1041-1049, called at P:1108).
- *A:410 throws AuthError("role") for a signed token whose role is not student; A:526 calls it inside the partner verifier, so such a token never "verifies"; C:1198 answers it 403 "forbidden".
- *W:1025 a failed fetch becomes status 0; W:1235 turn text: 401/403 -> "Please sign in again. Your question is kept for Retry.", anything else -> "Could not get a reply. Your question is kept for Retry."; W:1525 load text "Could not load your chats. Please refresh or start a new chat.".
- *W:1387 the greeting is drawn only when `!auth`; W:701 `auth = auth || {}` in token mode; W:887 `dead = !!auth && !authValid`; W:912-917 Send and input disabled when dead; W:1205 submit returns when dead.

## New or changed sentences of this unit (the C10 focus)
| Guide line | Sentence | Code | Rating |
|---|---|---|---|
| 16 | token "opens that one student's chats only" | C:1205 | LOOSE (also profile, decision and voice-session routes of that student) |
| 16 | "VC refuses it at most 15 minutes after it was issued, plus 30 seconds of clock tolerance" | A:515 clockTolerance 30, A:524-525 exp-iat <= 900 | TRUE (upper bound on `iat`; a site clock up to 30 s fast stretches it in real time, line 158 states the iat rule) |
| 114 | manual mount that ignores cfg.ok: "shows no greeting and no error text, its input and Send are disabled, and it sends nothing; never falls back to the anonymous chat" | W:701,703,887,912-917,1205,1387,362 | TRUE for the case the paragraph names (invalid token or VC address). LOOSE edge: another cfg.ok failure (a malformed `data-vc-voice-proxy`, W:98-101) leaves a working window under a manual mount |
| 114 | "`data-vc-voice-proxy` is ignored in this mode" | W:98-101, 144 | LOOSE (a valid value is ignored; a malformed one still sets cfg.ok false) |
| 185 | step 1 (missing page address: no header, window sees a failed request, "Could not get a reply" / "Could not load your chats") | P:1041-1049,1109, W:1025,1235,1525 | TRUE |
| 186 | step 2 (token refused by VC, address on some partner's list: 401 readable, fresh token, one retry, "Please sign in again" / "Could not load your chats") | P:1105-1108, W:492-501 | TRUE (a wrong-role token is a 403, covered by step 5) |
| 189 | step 5 "role other than student: VC answers 403 forbidden. VC adds the cross-origin access header only to a 401, so the browser hides this 403 and the window shows 'Could not get a reply' on a chat turn and 'Could not load your chats' at load. (A 401 or 403 from your own token route ... signed out, step 6)" | C:1198, A:410,526, P:1041-1049,1108, W:1025,1235,1525 | TRUE for the case it describes. LOOSE as a general statement: "only to a 401" holds for tokens that do not verify; a verified token from a listed address gets the header on every status (P:1110), so its 403 and 429 are readable. "On a chat turn" is reachable only if the token worked at load (a wrong-role token fails the list at load first, W:1205 returns silently) |
| 190 | step 6 minor without guardianConsent: 403 consent_required on list and profile routes, shown at load as "Could not load your chats" | C:1215, P:1110, W:1043,1525 | TRUE (the 403 is readable, the window has no consent text) |
| 191 | step 7 token over 4096: window refuses (W:42), VC accepts 8192 (A:100); "Could not get a reply" on a turn, "Could not load your chats" at load | W:42,444-445,1025, A:100,290 | TRUE (a later too-long refresh keeps the held token silently until expiry) |
| 124-126 | step 5 refresh under 60 s, 15 s limit, keep held token, one retry; step 6 texts; step 7 MUST | W:40,41,408,417-422,469-474,492-501,434,1235,1525 | TRUE (LOOSE: "life" is the route's `expiresAt`, renewal is lazy, not a timer) |
| (store outage) | no sentence of the guide in scope mentions a store or registry outage; the behaviour is P:872-878, A:499-503: a 401 with no header, window shows "Could not get a reply" / "Could not load your chats" | | n/a (no sentence) |

## Rest of section 2b (route answer, token table, enforced rules, registering, rotating, troubleshooting 3-4, non-cookie login, patches)
All TRUE: route POST/200/no-store/no redirect/15 s (W:429-437), studentId rule (W:43,444,447), RS256/ES256 and key rules (A:148-154,505-514), claim table (A:405-419,516-527), required claims, 30 s tolerance, kid/issuer/audience formats (P:577-580,617,633-635), partner chosen from tenant (A:497-527), address list is a browser rule and no-Origin is served (P:1097-1109), 60 s cache (P:151,865), 2-key limit (P:576,613-668), `getHeaders` per route request and never to VC (W:424-427,486-489,707). Patch claims about VC behaviour hold (age/isMinor/consent per A:416-419).
LOOSE: rotation step 3 "stop working the moment A is removed" (up to 60 s on a running server, P:669); `expiresAt` "ISO time in the future" (any parseable later date, W:443-444); step 7 MUST "stored under the previous student" (depends on that student's consent state).

## Key table near the top (lines 1-16)
- line 11 page key "Only `POST /v1/public/chat/turns`": FALSE. The page key also opens `POST /v1/public/voice/sessions` (V:2087-2108, P:987), and the same guide says so at line 323. Origin: sentence is in the base (commit bf259dd9, 2026-10-22), not added or changed by this unit; it is not about the signed-in token mode.
- line 11 "from a browser only from your registered origins": TRUE (V:2108, anonymous.ts:467-475). Line 12 server key: TRUE. Line 14 uniform 401: TRUE (body differs slightly on the anonymous route).

## apps/widget/README.md signed-in lines (sub-checker table, 36 rows)
0 FALSE, 8 LOOSE, rest TRUE. LOOSE: line 25 key "ignored when proxy is set" (also ignored in token mode); line 28 "POSTs with the student's session cookie" (credentials same-origin for a path, include for a full address, CORS needed); "renewed when under 60 s" (lazy); "Past chats, memory, decisions and voice all work" (voice needs `data-vc-voice="on"`, a minor without consent gets 403); `data-vc-voice-proxy` "ignored" (malformed value still errors); voice rows 34 and 41 omit token mode (W:215-220); line 66 "401/403 shows 'Chat unavailable' and disables input" is key/open mode only, signed-in modes show "Please sign in again" and keep input enabled (W:1235); pop-out hidden in signed-in modes (W:722) not stated. The README says nothing about a manual mount in token mode.

## Totals (unit-added text + README signed-in lines + key table)
FALSE: 1, pre-existing and outside this unit's diff (line 11). FALSE in text this unit added or changed: 0. LOOSE: 16 (guide 8: lines 16, 114 voice-proxy, 114 manual-mount edge, 189 general "only to a 401", 124 refresh wording, expiresAt, rotation step 3, step 7 MUST; README 8).
