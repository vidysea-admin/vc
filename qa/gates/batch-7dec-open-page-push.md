# Push record: the chat opens the platform's own page

Written: before the push.
Answered: standing release order D-151. Asked for: Umesh, 7 Dec (subject choice and university compare must open our own screens).

## Push: 904709ee..HEAD

What: see D-223.

Verified:
- Engine 2821 pass, 0 fail, 45 skip; API 1217 pass, 0 fail; widget 381 pass, 0 fail; type checks clean.
- Two fresh reviews after the first round's fixes, no blocker or major. Left: after a chat about named universities, "compare the
  universities" opens College Compare; "kon sa subject" (spelling) is not matched; no test that a "possible" safety verdict drops the move.

Not verified before the push: a real browser on the live sites (done after the deploy).

Undo: revert the unit's commit and push.

After the deploy (7 Dec, live): PathLynks subject question moves the page to Subject Selection. Vidysea compare gives the right reply and
Open card, but from /search the page did not move (the search box counted as typed text); fixed in D-224.
