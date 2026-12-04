# Push record: guest safety-check wait is now timed (stage "screen")

Written: 2026-12-04T22:46:51+05:30, after the push.
Answered: standing release order D-151 (validated features); Umesh "ok next batch shuru kar" (4 Dec, speed batch).
Goal: both sites' /product-scorecard above the threshold; Speed scores 1 on nearly every row.
Asked for: live stage log of rev 00084/00085 showed about 5 s per guest turn outside every timed stage.

## Push: 1017ecc5..35004223 (d3820adc, 35004223)

What:
- The anonymous "no_source" safety screen (the production guest setting) ran untimed after the library search and
  before the web call. Its wait is now the closed stage "screen" in the per-turn stage log. Behaviour unchanged:
  same judge-masked text, one call, verdict before any web or model call, same crisis and outage replies.
- Built and dropped in review: starting that screen early, beside the privacy judge. It sent the raw guest text
  (names, phone numbers) instead of the judge-masked text to the screen provider, which can be a separate vendor,
  on every partner guest turn. Not shipped.
- d3820adc: push record and D-207 for the previous release.

Verified:
- Reviews: two blind on the early-start version (guest privacy found the raw-text widening; safety found a possible
  second screen call on some routes), one on the final diff (clean).
- tests/batch-4dec-f.test.ts 7/7: screen sees masked text and is called once; web waits for the verdict; flagged
  turn gives the crisis reply with no web or model call; outage sends nothing to the web; stage "screen" reported;
  fixed replies make no screen call; no-partner guest unchanged.
- Engine 2731 pass, 0 fail, 45 skip; API 1208/1208; type check clean.
- Exposure scan of the added lines: no address, key or secret; the one phone-shaped match is the made-up test number
  already used across the test files on main.

Push: `git push vidysea HEAD:main` -> `1017ecc5..35004223  HEAD -> main` (company GitHub account, for this call only).

Next: read the "screen" stage from the live log. If it is the missing time, the next speed step is a faster screen
model or a parallel start on already-masked text (never raw text), then streaming.

To retest: nothing new for testers in this push (timing only); the Vidysea retest of 1017ecc5 stands.
