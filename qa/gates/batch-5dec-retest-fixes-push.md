# Push record: retest fixes SS-1, SS-2 (site search) and PL-63 (Hinglish who-won)

Written: 2026-12-05T18:35:01+05:30, before the push (push line added after).
Answered: standing release order D-151 (validated features). Decision D-211.
Asked for: Vidysea tester retest of f38b6942 (SS-1 P1, SS-2 P2); PathLynks tester r31 (PL-63).

## Push: 92ac3083..HEAD (57cbf30e, 96c2ae73, D-211 entry, this record)

What:
- 96c2ae73, SS-1: a signed-in chat reopens on its newest 200 turns (it drew the oldest 200 of a long thread).
- 96c2ae73, SS-2: after the chat moved the page to the site search, the new page shows "Opened on the site: ..."
  under the newest answer (Hindi line for a Hindi answer). The reopen marker gains an "s"; no text is stored.
- 96c2ae73, PL-63: "aaj cricket match kaun jeeta?" reads as Hinglish and gets the Hinglish decline; names such as
  Jeeta, Jeeti and "Aaj Tak" in English sentences stay English.
- 57cbf30e: push line for the batch 1 record.

Verified:
- Reviews: one blind sonnet reviewer per change. Widget: no blocker, nits only; the SS-2 tests fail with the
  redraw removed. PL-63: should-fix (English sentences with those names flipped to Hinglish) fixed with tests.
- Widget 340 pass, 0 fail, 9 skip; engine 2753 pass, 0 fail, 45 skip; API 1212/1212; type checks clean.
- Exposure scan of the added lines (57cbf30e..HEAD): no address, key or connection string.

Push: `git push vidysea HEAD:main` -> `92ac3083..73acc77a  HEAD -> main` (company GitHub account, this call only).
This line was added after the push, in a local commit.

Known limits: the caption sits under the newest reply on the page (the one that moved it, in practice); a
country label with a non-ASCII letter would show no caption. Not in this push: SS-3 (answer links still point at
the generic search), SS-4 (375 px panel covers results).

To retest: Vidysea signed-in with the long thread: ask "i want btech from germany" on the home page -> the search
opens and the chat shows that answer last, with "Opened on the site". Guest the same. PathLynks guest: "aaj
cricket match kaun jeeta?" -> Hinglish decline.
