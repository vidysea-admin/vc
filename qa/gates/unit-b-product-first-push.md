# Push record: Unit B product-first answers to vendor main

Written: 2026-12-02 (after the push)
Question: fast-forward `vidysea` (vidysea-admin/vc, PUBLIC) `main` from 5a3e1826 to 53500f2c (Unit B, product-first answers)?
Answered: standing release order D-151 (push each validated feature without asking again). No new owner question was needed.

Commits (cherry-picked with -x from feat/2dec-product-first): a20c82ef (D-177..D-181 front-door decisions), 832eb0b4, 983ddc4c, c971f2ce, 53500f2c. The tree at 53500f2c is byte-identical to the reviewed head 6d96c713 (`git diff --stat HEAD 6d96c713` empty).

Evidence at push time:
- Review: maker LITE, fresh reviewers over 4 rounds. Every finding was fixed with a test that failed before the fix. The last round (6d96c713) was read in full by the maker: correct.
- Tests on the release tree 53500f2c: engine 2481 tests, 2435 pass, 1 fail, 45 skip; apps/api 1110 of 1110 pass; engine typecheck exit 0. The single failure was the T-059 timing test (51.6 ms against a 50 ms limit, with 2.0 GB of free RAM). Unit B does not touch `promisesOutcome` (0 diff lines). A re-run of that test passed 3 of 3.
- Quality gate D-181, local run on the reviewed head (60 fixed guest questions): sourced Vidysea 6 to 23 of 30, PathLynks 1 to 15 of 30; own tool where expected Vidysea 5 to 22 of 27, PathLynks 0 to 14 of 27; no outside counselling site named; every call HTTP 200.
- Catalog link check: 24 checked, 12 ok, 12 signed-in pages ending at login, 0 failed.
- Exposure scan of every line new to the public repo (899 added lines, 9 files): no secret, no key value, no email address, no phone number, no personal name, no student data.

Not covered at push time: the 6c stamp. `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --push-gate`, run unpiped, printed `push-gate: no green stamp for db647747ffabdc8ecfe8adddb5f0c9320f3e3b7f` and exited 1. Maker LITE (D-120) writes no 6c stamp. The full engine and API suites above stand in for it. D-151 overrode the gate.

Push record: `git push vidysea HEAD:main` printed `5a3e1826..53500f2c  HEAD -> main`, exit 0, at 2026-12-02T15:25:08+05:30. Fast-forward, no force, no hook skipped.
Held back on purpose: the PathLynks tools my_matches, my_roadmap and subject_selection, and the Vidysea mbbs_guide (NO_WIDGET). They are switched back on once the site chat-box mounts are live.
Follow-up: Cloud Build deploys on push. Confirm the new revision from live answers, re-run the D-181 gate on live, and ask both tester sessions to retest.
Deploy: live from 2026-12-02 15:28 IST (probe answer carried 2 Vidysea tool sources). Image tag 53500f2c, read from Cloud Run on revision vidysea-prod-vc-00053-znd.
D-181 gate on live (60 questions, run 2 Dec afternoon), all 60 HTTP 200:
- Vidysea: sourced 24 of 30 (80%), own tool where expected 22 of 27 (81%), p50 7.4 s, p90 13.9 s.
- PathLynks: sourced 17 of 30 (57%), own tool where expected 57%, p50 10.4 s, p90 18.3 s.
- No outside counselling site named on either site.
- The "tool where not expected" hits are the two greetings (V13, P13). They name the site in the intro, and the gate counts a site name as a tool mention.
- State "ok" is 3% on both sites. That is the separate state bug (sourced answers labelled no_sourced_answer), fixed on feat/2dec-sourced-state.
Decision entry: D-182.
