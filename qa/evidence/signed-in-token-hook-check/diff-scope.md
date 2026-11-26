# diff-scope slice - signed-in-token-hook (base f8342c5e, code head 4fe6a0a1)
Read-only check; no tests run.

1. Numstat: `git diff --numstat f8342c5e 4fe6a0a1` = the manifest's 21 files, every pair of numbers identical. name-status: 21 x M, none added/deleted/renamed, `--summary` empty (no mode change). Nothing under qa/, .claude/, docs/DECISIONS.md, contracts/, package.json, lockfile or config in the range. (`.env.example` files tracked but not touched by the range.)
2. 826336f9: title says widget change (dots in student id); `git show --stat` lists 8 files (scripts/partner.ts, auth.ts, index.ts, partners.ts, voice.ts, partners.test.ts, vc-widget.js, request.test.js; 339+/45-). Confirms manifest. Source at head matches the "What changed" text for auth.ts, partners.ts, index.ts, voice.ts, openapi.ts, scripts/partner.ts. No new env var read, no new setting, no new network call, no logging of tokens/keys (only added console.error is the usage line). One undescribed behaviour: voice.ts:2049-2052 applies the Origin rule at the mint to ANY caller, including server-key callers: a server-key call carrying an empty, repeated or >256-char Origin now gets 401 (before: ignored), and a server-key call with a valid Origin gets a socket token bound to that address (socket from another address = 403). Manifest says only "none for a server-to-server call". Low risk, undisclosed change to the existing server-key route.
3. Deleted test lines (all test files that existed at base):
 - partners.test.ts base l.8 `import { createHmac }` -> adds generateKeyPairSync: NEUTRAL
 - partners.test.ts base l.12 `import { AuthError, refuseTenantClaims }` -> adds createPartnerStudentVerifier: NEUTRAL
 - partners.test.ts base l.746-752 old K4 "no student route ever granted CORS" (10 lines) -> new K4 at head l.2313 (same 6 paths split: openapi, scribe, voice stream, plus 4 extra non-chat paths stay "no header"; chat threads, chat profile, VOICE_SESSION now get exact origin and no credentials header): ALLOWED (the C6 rewrite; nothing narrower than before for the still-closed routes)
 - partner-voice.test.ts import `createJwtVerifier, jwtConfigFromEnv` -> adds createPartnerStudentVerifier: NEUTRAL
 - partner-voice.test.ts pvWorld signature -> adds optional siteTokens: NEUTRAL
 - partner-voice.test.ts `withPartnerRoutes(w.handler, registry)` -> adds a verifier argument: NEUTRAL (but every old test in that file now runs behind the new wrapper)
 - partner-voice.test.ts V2 test title "the student voice session route never gets CORS..." -> title narrowed to "a server-key call ... never gets a CORS header; the preflight is the address list's alone": ALLOWED-BY-RULE but a SECOND old-test rewrite (C6 names one)
 - partner-voice.test.ts V2 assertion `preflight.headers[allow-origin] === undefined` -> `=== ORIGIN` plus credentials undefined plus foreign-address preflight undefined: same second rewrite; direct consequence of the new preflight rule; the server-key "no header" assertion is kept. Needs the checker's ruling because C6 allows exactly one rewrite. Not a loosening.
 - chat.test.ts import line (2 lines) -> adds createPartnerStudentVerifier and profilePath: NEUTRAL
 - voice.test.ts import -> adds chatRequest: NEUTRAL
 auth.test.ts, partner-openapi.test.ts, student-auth.test.ts and the four widget tests: 0 deleted lines (numstat). No `.skip/.only/todo/xfail/{skip` added anywhere in the range; floater.test.js has 2 runtime `t.skip(` (no-browser fallback, lines ~1211, ~1288) that exist at base already.
4. Secrets: added-line scan of the whole diff: no PEM marker holding a key (2 `BEGIN ` hits: partners.ts:618 a regex that refuses private keys; partners.test.ts:2020 a deliberately fake "PRIVATE" text with the marker built by concatenation and a dummy body); no `eyJ`; no `vck_` followed by 16+ chars (widget tests use `vck_pub_acme_abc`, 12 chars after prefix, dummy); no `Bearer` + 20+ chars (dummies like "site.tok.SECRET1"); `-----` hits are comment rulers only. No *.pem/*.key/*.jwk/*.p8 file added; `git diff --diff-filter=A` is empty. Test keys are generated at run time: generateKeyPairSync in auth.test.ts (1), chat.test.ts (1), partner-voice.test.ts (3), partners.test.ts (4), student-auth.test.ts (3); partner-openapi.test.ts, voice.test.ts and the widget tests use no signing keys.
5. Item 9: all statements below read at head; see the report text for the table. FALSE: none. IMPRECISE: (b) location (see report).

## Item 9 table (file:line at head)
| Statement | Verdict | Line read |
|---|---|---|
| no Origin = served, no CORS header | TRUE | partners.ts:1098 (also returns inner when no verifier is wired) |
| only a call with Origin held to list | TRUE | partners.ts:1109 |
| jti required, not stored | TRUE | auth.ts:516 (requiredClaims), :523 (non-empty string); no store anywhere |
| verified twice per call with Origin | TRUE | partners.ts:1104; chat.ts:1195 |
| store failure = 401 not 503 | TRUE | auth.ts:499-503; chat.ts:1185 and voice.ts:2029 are the server-key 503 |
| voice allowedOrigins fed by no setting | TRUE | voice.ts:344, :1941; no match in main.ts, index.ts, server.ts (grep, case-insensitive) |
| token_issuer_audience_locked at :164, :635; admin default 400 | TRUE | admin-routes.ts mapError :411-423 default branch; set/removeStudentTokenKey called only inside partners.ts CLI |
| fileSize pre-check only when supplied | TRUE | partners.ts:455, :722; scripts/partner.ts:44 |
| readable 401 (a) student chat route, not preflight | TRUE | :1067, OPTIONS returns before :1096 |
| (b) exactly one Origin header (:1097-1098) | IMPRECISE | outcome true, location wrong: :1097-1098 lets a repeated Origin (null) continue to verification; the no-header result is enforced by `typeof origin !== "string"` at :1042 (and :1109 gives a plain 401 for a verified token) |
| (c) bearer, not vck_ | TRUE | :1099-1101 |
| (d) verifier said not verified or threw | TRUE | :1102-1108 (includes tenant with no key: verifyPartner undefined, auth.ts:504) |
| (e) status 401 only | TRUE | :1042 |
| (f) Origin non-empty string | TRUE | :1042 |
| (g) some active partner lists it, reserved id not counting | TRUE | :1044, :905-909 |
| (h) store unreadable = plain 401 | TRUE | :1045-1047 |
| header = allow-origin + vary only, no credentials | TRUE | :1048 |
| verified token, foreign address = 401 with no header | TRUE | :1109 (unauthorized() at :1034) |
| mint: empty/repeated/over-256 Origin = 401; none records nothing | TRUE | voice.ts:2049-2052; mintVoiceToken :498-508 spreads origin only when non-empty |
| verifyVoiceToken accepts only VC's own token | TRUE | voice.ts:521 |
| upgrade refuses 403 before token spent | TRUE | voice.ts:1958 (before the single-use mark) |
| widget version stays 1.3.0 | TRUE | vc-widget.js:1, :15; floater.test.js pins it |
| guide lines :114, :124, :159 | TRUE | docs/partner-integration.md |
Other manifest line cites (auth.ts :148 :288 :459 :470 :527; partners.ts :616 :648 :1062; index.ts :830-835 :1104; voice.ts :498 :521) match.
