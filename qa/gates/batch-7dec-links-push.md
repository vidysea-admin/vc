# Push record: links that open, and a programme wish on a privacy-judge timeout

Written: before the push.
Answered: standing release order D-151.

## Push: 8c1d0326..HEAD

What: see D-225.

Verified:
- Engine 2833 pass, 0 fail, 45 skip; API 1217 pass, 0 fail; type checks clean. The widget is unchanged.
- Dead-link review (3 findings, fixed) and two blind privacy reviews. One privacy reviewer then found two home-town leaks in the new
  timeout rule ("germany kanpur", "germany_kanpur"); both fixed, with the reviewer's cases as tests. The last fix (symbols refused) was
  not reviewed again.

Not verified before the push: a real browser on the live site (done after the deploy).

Undo: revert the unit's commit and push.
