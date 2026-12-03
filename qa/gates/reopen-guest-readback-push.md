# Push record: chat stays open after a card's Open; guest chat read back

Written: 2026-12-03T17:40:15+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Umesh, 3 Dec: pressing Open on a chat card closed the chat; guest data should come from the separate guest
collection; "ok reviews ke baad release kar de".

## Push: 94ee9030..d3a1314e (68625427, d3a1314e)

What:
- Same-site Open (card button or page button), plain click only: a text-free marker (time of the press, 2 minutes) in the
  tab; the next page's chat box opens by itself. A ctrl/shift/middle click, another site's link, or a click the page
  handled itself leaves nothing.
- Guest: POST /v1/public/chat/history (page key, body {chatId} only) returns the newest 10 unclaimed turns after the last
  crisis turn, question and answer text only, Cache-Control no-store, its own limit 30/min per partner and client. A
  claimed chat, another chat id, another tenant, or a tenant without the guest log reads back nothing. A failed read is
  {turns: []} plus one text-free log line.
- After a crisis reply the tab never reads its chat back; a read-back that arrives after the visitor already asked is
  dropped. Signed-in: the panel opens and loads its own newest thread as before.
- Partner OpenAPI, CORS list and nginx location updated. 68625427: push record and D-198 for the previous release.

Verified:
- Two blind reviewers (A, B), no blocker; should-fix items fixed with tests.
- API 1207/1207; widget 319/319; API type check clean.
- Exposure scan of the 454 added lines: no address, key, secret or phone number (two IPs: 203.0.113.7 documentation
  range in a test, 127.0.0.1 loopback in nginx).

Push: `git push vidysea HEAD:main` -> `94ee9030..d3a1314e  HEAD -> main`.

Open (nits, not fixed): a restored no_sourced_answer note is drawn and used as context as an answer (live keeps only the
question); the history fetch is not aborted on destroy (its result is ignored).

To retest (both sites, 1280 and 375 px): guest asks for a tool, presses Open on the card; the new page shows the chat
open with the same turns. Signed-in: the chat opens on the new page with its thread.

Undo: `git revert d3a1314e` and push.
