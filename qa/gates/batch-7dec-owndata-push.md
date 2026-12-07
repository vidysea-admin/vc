# Push record: stress + course in one reply, PathLynks own data in chat, closing-name mask

Written: right after the push (pushed 2026-12-08T00:02:37+05:30).
Answered: standing release order D-151.

## Push: 7554b3d2..650d7741

What: see D-229.

Verified:
- API 1221 pass, 0 fail. Engine 2864 pass, 4 fail, 45 skip; all four are wall-clock tests with free RAM at 0.7 GB. The same inputs
  measured equally slow on 7554b3d2 (chain 154 ms on both); the explore rules measured linear (0.14 / 0.26 / 0.64 ms at 200 / 600 / 1800 reps).
- After the review fixes: partner-profile 16/16, pathlynks-own-data 6/6, native-lists 7/7, student-graph 306/307 (one timing test),
  type check clean in engine and api.
- Reviews: safety and privacy (stress + mask), two blind rounds on the own-data path; all findings fixed or recorded in D-229.
- Exposure scan on 7554b3d2..HEAD: two hits, both "sk-" inside the words "mask-followup" and "ask-first" (false positives).

Not verified before the push: a real browser on the live site. The own-data lists show only after the PathLynks backend PR
(not merged by VC) is deployed by their team; until then the old reply shape keeps today's behaviour.

Undo: git revert 650d7741 and push.

## Live

- Cloud Build check on 650d7741: completed, success, 2026-12-07T18:36:03Z (00:06:03 IST); /ready answers ready.
- PathLynks backend PR (VC never merges it): navnit-007/vidyaksh-backend#933, base pre_production_school_mgt_service, commit f46d6ee.
