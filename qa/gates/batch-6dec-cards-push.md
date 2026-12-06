# Push record: programme cards from the site's own search, under a site-search reply

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, "keep improving with /product-scorecard and
/maker ... dont stop", and "ok continue, don't stop".

## Push: d7c0b128..HEAD (675f3c5b, d92c0bf5, 4a22a5b9, e96aace1, this record)

Push: `git push vidysea HEAD:main` -> `d7c0b128..8e2a5314  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What (widget, Vidysea dev only):
- Under a reply that opens the site search, the chat shows up to 3 programmes from that same search, each with a View link. The
  browser asks the site's public search API. Only the closed-list query VC built is sent: no student text, login or cookie.
- No fees on a card: the search data gives no period and its fee fields disagree (one course: 500, 1500 and 586.4 EUR).
- 675f3c5b: D-219 and the push line for F7.

Verified:
- Widget suite: 376 tests, 367 pass, 0 fail, 9 skip. Engine and API code unchanged since d7c0b128.
- One fresh sonnet review of d92c0bf5, no blocker; fixed: redirects refused, no call or cards when the chat is closed, time limit
  without AbortController. e96aace1 (fees, capitals in links) came from the browser check after that review and was not reviewed.
- Real browser on the dev site with this widget file swapped in, guest, 1280 and 375 px: 3 cards, no sideways overflow; the three
  View links open the named pages.
- Exposure scan of the added lines: no address, key or connection string.

Live results for earlier releases:
- F7 (d7c0b128), Vidysea dev: 3 of 3, UCAT explained with no Canada framing.
- SS-4, not checked before: 375 px, asked on the home page. The search opens with results and the chat stays closed, with the note
  above its button.

Known limits:
- Cards show only when the student is already on the search page or the page cannot move. When the chat moves the page to the
  search, the site's own results are the list.
- The dev site sometimes loads blank in the test browser (1 of 5 runs today).
- The TUM follow-up stays generic although the names are carried; cause open.

To retest (guest, on the Vidysea dev search page): "i want btech from germany" -> "From Vidysea search" with 3 programmes.
