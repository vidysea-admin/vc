# Push record: signed-in follow-ups keep their topic

Written: before the push.
Answered: standing release order D-151.

## Push: a6d4a554..HEAD

What: see D-226.

Verified:
- API 1217 pass, 0 fail; type check clean; the unit's own 11 tests pass. The widget is unchanged.
- Engine 2841 pass, 3 fail, 45 skip on a loaded laptop, all three in time-sensitive tests. Two of the failing files pass alone on rerun.
  B2-2 failed once alone on its wall-clock limit (its safety-order checks run before that and passed), then passed 3 of 3; the committed
  code passed 3 of 3 with the same times.
- One correctness review and two privacy review cycles. The last fix (a home country is never the destination) has tests but was not
  reviewed again.

Not verified before the push: a real browser on the live site (done after the deploy).

Undo: revert the unit's commit and push.
