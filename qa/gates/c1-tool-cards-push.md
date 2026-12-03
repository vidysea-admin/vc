# Push record: C1 slice 1, tool cards with an Open button in the chat (3 Dec)

Written: 2026-12-03T15:16:45+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Umesh, 3 Dec: "ab button wala C1 shuru krr" (plan 2 Dec, Unit C1).

## Push: 639093da..f5b11ef5 (0d216b61, a43264f7, f5b11ef5)

What:
- f5b11ef5: a reply that names a platform tool now also shows it as a card: tool name, one line on what it does (in the reply
  text's language) and an Open button to the tool's own page.
  - Sent as Google's A2UI format v0.9 (stable; v1.0 is still a release candidate), basic catalog only: Card, Column, Row, Text,
    Button. A button can only open an https page (vc_open) or send a follow-up question (vc_ask). The server builds the cards
    from the fixed tool catalog, never from model text.
  - The widget checks the whole surface again and drops all of it on anything outside the closed shape; text only through
    textContent; the site's own page opens in the same tab, any other site in a new tab with no opener.
  - Never on crisis, stress, helpline, possible-crisis, sign-in or error replies; no card for a signed-in tool when the host has
    turned sign-in invitations off; cards are not stored with the chat turn.
- 0d216b61: push record and D-195 for the previous release.
- a43264f7: Hindi and Hinglish wording fixes from the native-reader review of the not-vetted texts.

Verified:
- Two blind reviewers. No blocker. Should-fix (invitations off brought the sign-in note back through the card) fixed with a test
  that fails without the fix; notes fixed: widget as strict as the schema, blank follow-up text rejected, card language follows
  the reply text, cards not stored, a vacuous test made unconditional, stress-turn outcome test.
- Engine 2684 tests, 2639 pass, 0 fail (45 skip); API 1197/1197; widget 321 tests, 312 pass, 0 fail (9 skip); schemas 133/133;
  type check clean (engine, API, schemas).
- Exposure scan of the 602 added lines: no address, key or secret.

Push: `git push vidysea HEAD:main` -> `639093da..f5b11ef5  HEAD -> main`.

Next: live check on Vidysea dev and PathLynks pre-prod once the build is live (a tool question shows a card with Open, at 375 px
and desktop); then ask both tester sessions for a retest.

Undo: `git revert f5b11ef5` and push (the field is optional; widget and API work without it).
