# Push record: 3 Dec retest fixes (shortlist from the site profile, stress replies)

Written: 2026-12-03T16:06:25+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Umesh, 3 Dec: "ok release kar de reviews ke baad".

## Push: f5b11ef5..0c3d058a (170f4af1, 0c3d058a)

What:
- T-SI-4 (Vidysea dev, signed-in): "compare my shortlist" listed nothing, because Vidysea dev has no database reader. It now
  lists the student's own shortlist from the live profile fact the site sends (source vidysea only; a chat-typed or PathLynks
  fact is never read as the shortlist); with no fact, the shortlist page is named. The rows keep brackets and commas in names
  and drop the site's internal labels; the fact is kept inside the memory fact limit and not name-masked (emails and phone
  numbers still are).
- T-SF-6: a stress turn never carries the "Should I remember/change ...?" question or its card; stress text sent with the card
  reference is answered with the check-in and Tele-MANAS line, not re-asked.
- T-SF-2: the stress check-in follows the reply's language (Hindi with any Devanagari, Hinglish for a Hinglish reply, English
  for an English body). The Hindi and Hinglish lines are not human-vetted.
- 170f4af1: push record and D-196 for the previous release.

Verified:
- Two blind reviewers, two cycles. No blocker. Cycle 1 should-fix items (comma and bracket parsing, cut rows, name masking of
  university names, fact limit dropping the shortlist, bare re-ask on stress text with the card, mixed-script Hindi replies,
  tests that did not run the graph) fixed with tests; cycle 2 should-fix (bracketed university names) fixed with a test.
- Engine 2688 tests, 2643 pass, 0 fail (45 skip); API 1200/1200; type check clean (engine, API); shortlist test file 20/20
  after the last parser fix.
- Exposure scan of the added lines: no address, key or secret (one reserved example.com test address).

Push: `git push vidysea HEAD:main` -> `f5b11ef5..0c3d058a  HEAD -> main`.

Not in this push (next batch): "my applications" and the other signed-in lists on Vidysea dev still name only the page (same
missing reader; to be read from the profile facts the site sends), and phrasings that miss the tool.

Undo: `git revert 0c3d058a` and push.
