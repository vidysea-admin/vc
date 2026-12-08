# Push record: guest safety screen and privacy judge on Gemini Flash (8 Dec 2026)

- Pushed: `a8dfacac..3aee575a` to vidysea main, 2026-12-08T09:31+05:30, under D-151; decision D-231.
- Carries: `220cce26` (D-230 records) and `3aee575a` (the speed change).
- What: two settings, both off until set on the live service. `VC_SAFETY_SCREEN_PRIMARY=gemini` puts the
  safety screen on gemini-2.5-flash (5 s limit) with the old screen model as fallback.
  `VC_GUEST_JUDGE_PRIMARY=gemini` puts the guest privacy judge on gemini-2.5-flash with the old judge
  model as backup (hedge at 2 s). The release itself changes no live behaviour.
- Evidence: judge-fallback-8dec 9/9, judge-retry-3dec 21/21, api main 61/61, anonymous-route 53/53,
  chat 48/48, anonymous-zero-persistence 37/37, tsc clean (engine, api). Full suites: engine 2870 pass,
  5 timing failures under full load, each passing alone; api 1222 pass, 1 = the test being edited
  mid-run, passing after.
- Reviews: two blind reviewers (screen path, privacy path), no blocker; should-fix items fixed before
  the commit (rules setup unchanged, typo checked on every start, five more judge tests).
- Exposure scan `a8dfacac..HEAD`: one hit, a made-up example.com address in the judge eval set; the set
  was moved out of qa/ to packages/engine/tests/fixtures/ before the push. Nothing else.

## Live
- Cloud Build check on `3aee575a`: completed, success, 2026-12-08T04:04:54Z (09:34 IST).
- `/ready` on the live service at 2026-12-08T10:10+05:30: `{"status":"ready"}`.
- Behaviour unchanged until the two settings are set on the service (they were not set at release).
