# Gate: how a signed-in student reaches VC (D-151 item 1)
Opened: 2026-11-25T12:11:39+05:30 (maker tick; time read from the shell)
Blocks: Step 3 site packets for signed-in chat (D-150); the Vidysea pass-through repair below. Same question as the GRILL row on JWT issuer and key rotation (qa/QUEUE.md:74).

## Question
Which hook do the site teams get for signed-in chat: (b) one small token route on the site, or (c) the 7-route pass-through already written?

## What the design survey found (25 Nov, VC commit c92dbfcc; site checkouts under D:/vc/.worktrees)
- "One script tag plus the site's existing login token" is NOT viable:
  - both sites sign logins with HS256 shared secrets (vc-vidysea-backend app/core/security.py:13,79; quest-pathlynks-backend utils/managedSessionVerifier.js:101-103);
  - to verify them VC would have to hold that secret, and with it could mint any site login, admin included;
  - neither token carries age or guardian consent, so VC would answer 403 consent_required (apps/api/src/chat.ts:1215).
- Visitors who are not signed in are unaffected: one script tag, and the site's backend needs no new code.

## Options
- **(b) [recommended] One small route on each site.** Behind its own login, the site signs a 5-15 minute RS256/ES256 token with tenant, studentId, role, age, guardianConsent, iss and aud.
  - Host work: about 40-60 lines. VC writes it as a ready patch.
  - VC verifies it with only a public key (apps/api/src/auth.ts:174-217 already supports this).
  - VC work, one maker unit: CORS for student routes (apps/api/src/partners.ts:819-821), plus a direct mode in the widget and voice path (apps/widget/src/vc-widget.js:541-545, apps/widget/src/voice.js:28-30).
  - Trade-off: a short-lived token sits in browser memory.
- **(c) The 7-route host pass-through.** Already written, uncommitted, in both site checkouts.
  - Host work: 150-350 lines. No VC change.
  - The safest option (the server key never leaves the host), but the largest host change.

## Must be fixed whichever option is chosen
- The Vidysea pass-through requires a `vc_eligibility` claim that is minted only when `VC_DEMO_ELIGIBILITY=1` (vc-vidysea-backend app/core/security.py:63-78), so in production every student gets 403 eligibility_required.
- Date of birth is in `students.date_of_birth` (app/models/student.py:27). No guardian-consent store was found in the Vidysea models; Pathlynks has `parent_consent` (utils/parentConsent.js:176).

## Answer format
"b" or "c" in chat. The maker appends `Answered:` here before acting on it.

Answered: 2026-11-25 — b — owner in chat, about 12:45 IST. He left the choice to the maker with the rule "if both are equally reliable and standard practice, go with the smaller one". Both are standard practice; (b) is the smaller change on the site side and fits D-151 item 1. Recorded as D-152 item 1. Next step: a written plan for the VC unit and the two site patches, for the owner's approval before any code.
