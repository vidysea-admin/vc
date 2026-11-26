# Verdict (coordinator B): signed-in-token-hook, cycle 3, dual check
Checker: fresh coordinator B, bound to D:/vc/.worktrees/signed-in-token-hook. Policy-Version: proportional-verification/2026-11-22.19. Cycle checked: 3. Head: 5e4923ec. Code head unchanged since 4fe6a0a1.

## Check plan
Tier L, Mode A, repair re-check, C10 only. `git diff --stat 4fe6a0a1..5e4923ec -- . ':!qa'` shows one file, docs/partner-integration.md (7 insertions, 2 deletions); no code or test file changed, so C1-C8 carry from cycle 0 (met by both coordinators). Re-checked: every behaviour sentence of the key table (lines 9-16), section 2b (lines 106-195, troubleshooting steps 1-7) and the signed-in lines of apps/widget/README.md, each against the deciding lines of vc-widget.js, partners.ts, chat.ts, auth.ts and voice.ts (anonymous.ts for the page-key route), opened by this coordinator. Coordinator A's cycle-2 truth table was treated as a claim, not proof. One run of the guide-reading tests. C9 and C11 are not claimed.
Contract note: qa/contracts/ holds no signed-in-token-hook.md. C10 was read from the manifest (qa/manifests/signed-in-token-hook.md:26-31), the plan section 7 criterion read as "the integration text" (D-158 item 4). That reading stands for this check.

VERDICT: PASS
SCOREBOARD: C1 met (carried), C2 met (carried), C3 met (carried), C4 met (carried), C5 met (carried), C6 met (carried), C7 met (carried), C8 met (carried), C10 met. C9, C11 not claimed.
TIER: L

## C10 result
No FALSE behaviour sentence exists in signed-in text that this unit added or changed. Count over 20 rated rows: TRUE 15, LOOSE 5, FALSE 0.
- Cycle-1 F1 (manual mount, line 114) is repaired and TRUE: vc-widget.js:701 (auth = auth or {}), :887 (dead), :912-917 (Send and input disabled), :1205 (submit returns), :1387 (greeting only when !auth), :1520 (no status text), :362 (never the anonymous route).
- Cycle-1 F2 (non-student 403, step 5, line 189) is repaired and TRUE: auth.ts:408-410 and :526 (role refusal inside the partner verifier, so the token never verifies), partners.ts:1102-1108 and :1041-1042 (the access header goes only to a 401, so this 403 has none), chat.ts:1195-1198 (403 forbidden), vc-widget.js:1025, :1235, :1525 (status 0 gives "Could not get a reply" on a turn and "Could not load your chats" at load).
- Cycle-3 cell (key table, line 11) is TRUE: the page key opens POST /v1/public/chat/turns and POST /v1/public/voice/sessions, read from X-VC-Key only (partners.ts:44, :950-956, :982, :987, :1012), browser Origin must be on the partner list (anonymous.ts:463-475, voice.ts:2097-2108).
- Steps 6 and 7 are TRUE: chat.ts:1215 (403 consent_required, readable because the token verified, partners.ts:1110), vc-widget.js:42 and :444-446 (4096 limit, refusal as a wrong answer), auth.ts:100 (VC accepts 8192).
- "At most 15 minutes after it was issued, plus 30 seconds" (line 16) is TRUE: auth.ts:459 and :525 (exp - iat at most 900), :515 and :97 (clock tolerance 30). Measured from the token's own iat.
Full table with file:line for each row: qa/evidence/signed-in-token-hook-check-c3b/c10-truth-table.md.

## Tests
Run once, one process, under the test lock, in apps/api: `bash ../../scripts/vc-testlock.sh npx tsx --test tests/host-proxy-contract.test.ts tests/main.test.ts tests/partner-voice.test.ts tests/partners.test.ts`. Result: tests 257, pass 257, fail 0, cancelled 0, skipped 0 (exit 0). Output: qa/evidence/signed-in-token-hook-check-c3b/test-output.txt. No test reads the guide text for these sentences beyond the HP-15 and HP-4 scans; the findings above come from the code reading, not from the tests.

## PROPOSED-ISSUE lines (maker writes the rows only after both coordinators PASS)
- PROPOSED-ISSUE: severity=low, wording: docs/partner-integration.md:16 "opens that one student's chats only" understates the routes (the same token also reaches that student's profile, decision and voice-session routes, partners.ts:1001-1003). Say "that one student's chat routes".
- PROPOSED-ISSUE: severity=low, wording: docs/partner-integration.md:189 (step 5) "VC adds the cross-origin access header only to a 401" is right for a token VC did not verify (partners.ts:1041-1048) but not for a verified token from a listed address, whose every status carries the header (partners.ts:1110). Say "to a 401 for a token it could not verify".
- PROPOSED-ISSUE: severity=low, wording: :114 and apps/widget/README.md:28 "data-vc-voice-proxy is ignored": a valid value is, a malformed one still sets cfg.ok false on a script tag (vc-widget.js:98-101).
- PROPOSED-ISSUE: severity=low, wording: apps/widget/README.md:28 "Past chats, memory, decisions and voice all work" omits that voice needs data-vc-voice="on" and that a minor without consent gets 403.
- PROPOSED-ISSUE: severity=low, wording: the guide's "see the README" for a manual mount (:114): README lines 91-98 show the proxy form (vcProxy); only guide line 195 shows the token form.
- PROPOSED-ISSUE: severity=low, wording (older text, from coordinator A's cycle-2 list, not changed by this unit): rotation step 3 "the moment A is removed" (up to 60 s on a running server), `expiresAt` "ISO time in the future", step 7 MUST "stored under the previous student".

## Evidence
qa/evidence/signed-in-token-hook-check-c3b/ (README.txt, c10-truth-table.md, test-output.txt).

Metrics: tier=L coordinator=B cycle=3 end=2026-11-26T16:35:09+05:30 mutants=0 killed=0 survived=0 c10_false=0 c10_loose=5 full_suite=0 subagents=0
