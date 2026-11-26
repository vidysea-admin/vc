# Verdict - signed-in-token-hook (coordinator A of a dual check, repair re-check)
**Verdict: PASS** (C10 met on the guide at d7d95840: no FALSE sentence in text this unit added or changed; C1 to C8 carried from cycle 0, code unchanged)
Code head d7d95840 (docs-only fix cycles 1 and 2 on top of 4fe6a0a1), base f8342c5e, tier L, policy proportional-verification/2026-11-22.19, Cycle checked: 2. The dispatch first named head 18688ffc and cycle 1; the maker then moved the head to d7d95840 and the manifest says Fix cycle 2, so this verdict judges d7d95840 and stamps cycle 2. Dual check: coordinator A, no PASS side effects, findings are PROPOSED-ISSUE lines. The cycle-0 verdict of this file is in git history (c4ab9f9a).

## Check plan (first section)
Repair re-check, scope C10 plus the mutants the maker asked for. Floor recompute not needed for a docs diff; tier L stays (auth). Step 4c on the repair range: `git diff --stat 4fe6a0a1..HEAD -- . ':!qa'` shows ONE file, docs/partner-integration.md (6 lines added, 1 removed); no file under apps, packages, mcp, config, contracts or a lockfile changed since 4fe6a0a1, so no code or test changed and C1-C8 need no re-proof. Routed checks: sentence-by-sentence truth table of guide section 2b, the key table and the widget README signed-in lines (2 read-only Sonnet sub-checkers, findings only; I re-opened every code line that decides a rating); 4 mutants in a copy outside the bound tree (1 more sub-checker). SERIAL: test runs wait on the single test lock (10 affected-file runs, no full suite).

## Scoreboard
| Criterion | Result | Evidence |
|---|---|---|
| C1 to C8 | met, carried from cycle 0 (this coordinator's own cycle-0 probes, TOTAL MISMATCHES=0 on C6) | code and tests byte-identical since 4fe6a0a1 (diff above) |
| C10 integration text | met | qa/evidence/signed-in-token-hook-check-c1a/c10-truth-table.md |

C10 reading unchanged from cycle 0 (D-158 item 4): the guide and README only; the site patches are checked in each site checkout, so this PASS does not release the unit.

## C10 result
Unit-added or changed text: 0 FALSE. The cycle-1 and cycle-2 sentences hold against the code:
- manual mount (guide :114): no greeting (vc-widget.js:1387, drawn only when `!auth`), no error text, input and Send disabled (:887, :912-917), nothing sent (:1205), no anonymous fallback (:362). TRUE for the case the paragraph names (invalid token or VC address).
- step 5 (:189): a non-student role gets `403 forbidden` (chat.ts:1198, auth.ts:410,526); it never verifies, so the wrapper adds the access header only if the status is 401 (partners.ts:1041-1049, :1108) and the browser hides it; the window then shows "Could not get a reply" on a turn and "Could not load your chats" at load (vc-widget.js:1025, :1235, :1525). TRUE.
- step 6 (consent_required is readable, shown as "Could not load your chats"), step 7 (4096 vs 8192, messages), and "at most 15 minutes after it was issued, plus 30 seconds" (auth.ts:515, :524-525): TRUE.

Counts over everything the brief listed (guide 2b, key table, README signed-in lines): FALSE 1, LOOSE 16 (table: c10-truth-table.md).
- FALSE (1), RULED not a C10 failure of this unit: guide :11 says the page key opens "Only `POST /v1/public/chat/turns`"; it also opens `POST /v1/public/voice/sessions` (voice.ts:2087-2108, partners.ts:987), and the guide says so itself at :323. The sentence is in the base (commit bf259dd9, 2026-10-22), is not added or changed by this unit and is not about the signed-in mode. Filed as a low ledger row; the maker may fix it in one word if the owner wants it in this release.
- LOOSE that could still mislead, all low: step 5 "VC adds the cross-origin access header only to a `401`" holds for tokens that do not verify, not for a verified token from a listed address, whose 403 and 429 carry the header (partners.ts:1110); `data-vc-voice-proxy` "is ignored in this mode" (a malformed value still makes cfg.ok false, vc-widget.js:98-101, so a manual mount that ignores cfg.ok then gets a WORKING window); the "on a chat turn" texts of steps 1, 2, 5, 7 are reachable only when the token worked at load; README :66 says 401/403 shows "Chat unavailable" and disables input, true only in key/open mode.

## Mutants (copy outside the bound tree, restored per mutant, affected test files only; partners.ts identical at d7d95840)
Baseline in the copy: partners.test.ts pass 95 fail 0; partner-voice.test.ts pass 43 fail 0.

| Mutant (partners.ts) | partners.test.ts (pass/fail) | partner-voice.test.ts | Result |
|---|---|---|---|
| (a) :1042 drop `res.status !== 401 \|\|` | 94/1: "C6: an unverified site token gets the access header only on the inner handler's 401, never on another status" | 43/0 | red |
| (b1) :1044 delete the any-active-partner check in readableUnauthorized | 93/2: "C6: a token that does not verify never earns a 401 of the wrapper's own ...", "C6: when the registry cannot be read the 401 stays plain ..." | 42/1: "C6 guard: through the started server a REVOKED partner's validly signed site token gets the uniform 401 and no access header ..." | red |
| (b2) :1109 own-partner list swapped for the any-partner check | 93/2: "C6: a token that does not verify never earns ...", "C6: an allowed address gets Allow-Origin and no credentials header; a foreign address gets none and a 401 ..." | 43/0 | red |
| (c) :1101 let a `vck_` bearer reach the readable-401 branch | 94/1: "C6: a token that does not verify never earns a 401 of the wrapper's own ..." | 43/0 | red |

No survivor. Each is caught in partners.test.ts; partner-voice.test.ts is green for (a), (b2) and (c), so only partners.test.ts pins those three (test gap, low). Outputs and diffs: qa/evidence/signed-in-token-hook-check-c1a/mutants/. Falsification floor: no code criterion changed this cycle (docs only); the four mutants are the C6 guidance the maker asked for (4, under the L cap of 10).

## PROPOSED-ISSUE lines
- PROPOSED-ISSUE low: guide :11 page key "Only POST /v1/public/chat/turns" is false (also the anonymous voice-session route); pre-existing, outside this unit's diff.
- PROPOSED-ISSUE low: guide step 5 "only to a 401" should say "for a token VC could not verify" (a verified token's 403 is readable, partners.ts:1110).
- PROPOSED-ISSUE low: guide :114 "data-vc-voice-proxy is ignored in this mode" is true only for a valid value; README :25, :34, :41, :66 are loose in the ways listed in c10-truth-table.md.
- PROPOSED-ISSUE low: partner-voice.test.ts C6 guard stays green under three of the four C6 mutants; only partners.test.ts pins them. auth.ts:527 (tenant equals partner id) still has no test (defence in depth, cycle-0 ruling).
- PROPOSED-ISSUE low: the carried cycle-0 wording items (rotation "the moment A is removed" is up to 60 s; guide :124 "about 9 minutes" holds only when the site route answers 401 or 403) remain as filed in the cycle-0 verdict.

## Slips and process notes
The session restarted mid-check; evidence was rebuilt from the sub-checkers' reports and the coordinator's own reads. The mutants were run at 18688ffc; partners.ts is unchanged to d7d95840 (the repair range holds only the guide). The cycle-1 verdict this brief asked for was never written (restart); the cycle-2 head supersedes it. No code, test, manifest, contract or decision file was edited; coordinator B's cycle-1 files were not opened.

Metrics: start=2026-11-26T13:22:14+05:30 end=2026-11-26T16:30:00+05:30 wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=0 mutations=4 cycle=2 resumes=1 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=unavailable mutants=4 defects_unit=0 defects_6c=0
