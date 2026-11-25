# Signed-in chat through a site-signed token: plan for approval

Status: **PROPOSED. Not approved. No code before the owner's answer** in `qa/gates/signed-in-token-hook-plan.md`.
Decision already taken: D-152 item 1, option (b) of `qa/gates/signed-in-hook.md`.
Written 2026-11-25 from a read-only survey of VC at commit ff9db9da and the two site checkouts under `D:/vc/.worktrees`. No test or command was run for this plan.

## What it does, in short
- Behind its own login, each site (Vidysea, Pathlynks) gets one small route that signs a 10-minute token for the signed-in student.
- The chat window fetches that token from the site and sends it straight to VC. VC checks it with the site's public key only.
- VC never holds a site secret, and the site's server key never reaches the browser.

## One finding that shapes the VC work
- Today VC has ONE student-token verifier for the whole deployment, set from `VC_STUDENT_JWT_*` (apps/api/src/auth.ts:354-398, wired at apps/api/src/index.ts:837 and :847). Two sites need two keys.
- `guardStudentVerifier` (index.ts:828; auth.ts:432-445) refuses any token whose tenant equals a partner id. The new per-partner check must therefore run before that guard and be tied to its own partner.

## 1. VC changes (all in existing files; no new source file)
| File | Change |
|---|---|
| apps/api/src/partners.ts:248 `PartnerDoc` | optional `studentToken {issuer, audience, keys[1..2] {kid, pem}}`; mirrored without key material in `PartnerSummary` (:262) and `PartnerPatch` (:291) |
| partners.ts:516, :552, :573 | `setStudentTokenKey` / `removeStudentTokenKey` beside `updatePartner`; a `partner token-key` CLI case |
| partners.ts:649 `PartnerRegistry` | `studentTokenConfig(partnerId)` on the existing 60 s cache (:723) |
| partners.ts:803-821, :846 `withPartnerRoutes` | browser access for `/v1/students/{id}/chat/**`; details in section 4; rewrite the comment at :817-818 |
| apps/api/src/auth.ts after :426 | `createPartnerStudentVerifier(registry)`: picks the partner's key by `kid` and the unverified tenant, then verifies with that one key. The algorithm comes from the key (reuse `publicKeyAlgorithm`, :147), so HS256 and "none" cannot pass. Requires exp, iat, iss, aud, jti, a lifetime of at most 900 s, and tenant equal to that partner id. A partner with no `studentToken` falls to the old guarded verifier; a partner with one never falls back |
| apps/api/src/index.ts:828-847 | partner verifier first, then the guarded global verifier (chat at :837, voice at :847) |
| apps/api/src/voice.ts:488, :505-552, :1945-1949, :1995-2060 | the voice session records the browser origin that asked for it, and the socket is refused from any other origin |
| apps/api/src/chat.ts | no edit: `consent_required` (:1215) already follows the token's age and consent fields |
| apps/widget/src/vc-widget.js:541-546, :826-836, :1366-1395 | a direct mode: `data-vc-token-url` on the script tag; the token is kept in memory only; calls go to VC with `Authorization: Bearer`, no cookies |
| apps/widget/src/voice.js:26-30, :228-231 | the same direct mode for the voice session request |
| docs/partner-integration.md | new section 2b with the two ready site patches |

The admin console (apps/api/src/admin-routes.ts:556) is not touched; managing token keys there is a follow-up.

## 2. Site patches (outline; the ready text goes into docs/partner-integration.md 2b)
- **Vidysea** (`vc-vidysea-backend`): `POST /student/ai-counsellor/vc-token` in app/api/v1/student/ai_counsellor_router.py.
  - It must not be named `/vc/token`: the catch-all `/vc/{resource:path}` (:102) would swallow it.
  - Same guards as the existing pass-through (:104-123, :148-150): student account, active, not disabled, not deleted.
  - `create_vc_student_token()` in app/core/security.py beside `create_token` (:49). The signing key comes from `VC_TOKEN_SIGNING_KEY` with `VC_TOKEN_KID`; the tenant from `VC_PARTNER_ID`.
  - Fields: student id from the site's own verified login; age from `students.date_of_birth` (app/models/student.py:27); guardian consent false (section 5).
  - It never reads `VC_PARTNER_SERVER_KEY` or `VC_DEMO_ELIGIBILITY`. About 10 tokens per student per minute.
- **Pathlynks** (`quest-pathlynks-backend`): `router.post('/ai/vc-token', verifyToken, ...)` in routes/pathlynks_quest_router.js; the handler in controllers/pathlynks_quest_controller.js beside `vcQuestStudent` (:1083).
  - Age from the date-of-birth query already there (:1096-1105); consent from `getParentConsentStatus` (utils/parentConsent.js:176), counted only when it is `granted`.
- Both return `{token, expiresAt, studentId}` with no-store. Each site keeps its own private key in its own secret store. The sites' existing logins are not changed.

## 3. Token design
- **Fields:** iss (per site), aud (per partner), tenant (the VC partner id), studentId, role "student", age (optional), guardianConsent, iat, exp, jti.
- **Lifetime:** 10 minutes; VC refuses anything longer than 15.
- **How VC learns the public key:** a fixed list on the partner record (at most 2, picked by `kid`), added with the CLI. No key address is fetched, so there is no outbound call to abuse. A key address (JWKS) can come later; auth.ts:228 has it for the global path.
- **Key change with no downtime:** the site makes key B; ops add B (A and B both valid); the site signs with B; ops remove A after 15 minutes. If a key leaks, removing it kills every token within 60 s.
- **Replay:** a token works until it expires. It is not single-use, because one chat makes many calls. Browser calls are tied to the site's address (section 4). The per-student limiter (chat.ts:1160) and the 15-minute cap bound the damage.
- **Refresh in the chat window:** the window asks the site for a new token when under 60 s remain, and once more after a 401 from VC, then retries the call once. If the site says the student is signed out, the window shows the existing sign-in message.
- **Voice:** the site token only opens the voice session. The socket uses VC's own single-use 60-second token, never the site token, never in the address.
- This also answers the open question on token issuer and key rotation (qa/QUEUE.md:74, docs/intent.md:66) for both sites.

## 4. Browser access
- A browser call is allowed only from the addresses on that token's own partner record (`allowedOrigins`, partners.ts:248). The preflight is granted if any active partner lists the address; the real call only if this token's partner does (the same two steps as :849-886).
- Cookies are never sent to VC. No wildcard address; the `null` origin is refused.
- Requests with a server key still never get browser access (apps/api/tests/partners.test.ts:284-304).

## 5. What the Vidysea token can truthfully say
- Today the Vidysea eligibility details exist only in demo mode and hard-code consent as true (app/core/security.py:63-78). In production every student gets 403.
- The token route can state: the student id, that the account is active, and the age from the date of birth. With no date of birth it leaves the age out, and VC then treats the student as a minor (auth.ts:412-414).
- It cannot state guardian consent: no consent store was found in the Vidysea models. It sends false.
- Result: Vidysea adults get everything. Minors, and students with no date of birth, can chat, but their text is not stored and past chats and memory answer 403 `consent_required`.

## 6. Must never happen (the checker's list)
- A token for student A reads or writes student B (must be 404).
- A token signed by one site is accepted for the other, even with a changed tenant field.
- Accepted although: expired, not yet valid, algorithm "none", HS256 (also when signed with the public key as the secret), wrong `kid`, wrong iss or aud, lifetime over 15 minutes, role other than student.
- A tenant whose partner has no token key configured gets through.
- A browser address outside the partner's list gets access; a server key or a staff token gets browser access.
- The token appears in localStorage, sessionStorage, a cookie, an address, the socket address or a log line.
- The site route reads a private VC key or the demo flag, or works without the site's own login.
- A minor without consent gets stored text. The site token is used as the socket credential.

## 7. Acceptance criteria (deterministic tests; keys generated inside the tests)
1. Valid RS256 and ES256 tokens give the right tenant, student, age group and consent (apps/api/tests/student-auth.test.ts).
2. Cross-site tokens are refused with 401 (same file).
3. Each bad token in section 6 fails for its own reason (same file, auth.test.ts).
4. Two keys both work; a removed key fails within the 60 s cache, with an injected clock (partners.test.ts).
5. Student A's token on student B's path gives 404 with no store read (chat.test.ts or chat-pathlynks.test.ts).
6. Browser access: an allowed address gets the header and no credentials header; a foreign address gets none and a 401; server keys never get it. The test at partners.test.ts:746-752 is rewritten to the new rule.
7. Voice: the session records the address; a socket from another address is refused before it opens; the site token is refused as the socket credential (partner-voice.test.ts, voice.test.ts).
8. Chat window: token in memory only, refresh under 60 s, one retry on 401, no cookies, all 7 calls mapped to the VC paths (apps/widget/tests/request.test.js, voice.test.js).
9. Consent: age 17 without consent gets 403 on past chats and memory, while a new chat still works; an adult gets everything (chat-privacy.test.ts).
10. Site patches: their own tests in each site checkout.
11. A real-browser pass on the local full stack for both sites before release (D-151 item 3).

- **Tier L, dual check.** Manifest line: `dual-trigger: auth apps/api/src/auth.ts:<line of createPartnerStudentVerifier>`.
- **Builders, split by file ownership:** B1 API (auth.ts, partners.ts, index.ts, voice.ts and their tests); B2 chat window (vc-widget.js, voice.js and their tests), after B1 fixes the response shape; B3 site patches and docs, beside B1.
- **Size, an estimate only:** about 350 source lines and 450 test lines. Rounds: one build wave, one dual check, one fix cycle, one re-check, one browser pass.

## 8. Questions for the owner
They are in `qa/gates/signed-in-token-hook-plan.md`, each with a recommended default.

## Not verified
- `PartnerDoc` and the CLI bodies beyond the lines cited; the chat window's exact voice request body; test line numbers other than those quoted.
- That no deployment-wide allowed-address list exists for voice (none was found in index.ts or main.ts).
- That python-jose at the pinned version signs with EC keys; that every Pathlynks student has a date of birth; that each site's server receives the browser's Origin header behind its proxy.
- The operating brain has no page on a host-issued identity token for an embedded chat window (one search, no match), so this plan rests on the repo alone.
