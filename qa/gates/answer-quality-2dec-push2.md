# Push record: VC-81 live fixes and the MBBS guide (2 Dec)

Written: 2026-12-02, after the push and the live check.
Question: fast-forward `vidysea` (vidysea-admin/vc) `main` from 2884f8c4 to bb5b7c89?
Answered: standing release order D-151 (validated feature). Goal: both sites' /product-scorecard above the threshold.

Commits:
- f65ba2f9: a study country the guest judge masked as [CITY] is put back (restoreMaskedCountries). Pushed on its own first; live on rev 00061 it did not help.
- 04a2934e: VC-74, mbbs_guide offered again (the /mbbs/student page shows the chat since Vidysea site PR #205); judge skill lists it.
- bb5b7c89: the real cause of VC-81. The judge kept the country, but finalGuestMask re-applies the deterministic floor, which masks "for Canada" as [CITY] and Hindi ऑस्ट्रेलिया as [NAME]. keepJudgedCountries runs after it: a [CITY]/[NAME] goes back to the country only when the words are exactly one country (not Dubai), a destination cue is adjacent, the judge's own text holds the words, and the word appears once in the question.

Evidence:
- Cause found by running the real judge locally on three synthetic questions (no student data): judge kept "Canada" and "ऑस्ट्रेलिया"; the floor masked both.
- Tests: packages/engine 2511 tests, 2466 pass, 0 fail, 45 skip; tsc clean. apps/api 1195 pass, 0 fail.
- New end-to-end test fails without bb5b7c89 and passes with it.
- Review: mbbs change, one fresh reviewer, no blocker or should-fix (two comment nits fixed). Country fix, two blind reviewers; both found that a person named like a country could come back with the destination ("My name is Georgia ... in Georgia"); fixed (a country written twice is never put back) and covered by tests.
- Exposure scan of the added lines: nothing found.

Push: `git push vidysea HEAD:main` printed `f65ba2f9..bb5b7c89  HEAD -> main`, exit 0, at 2026-12-02T23:23:44+05:30. Fast-forward, no force, no hook skipped. Push gate not run (maker LITE writes no stamp; D-151).
Deploy: build bb5b7c8 SUCCESS; revision vidysea-prod-vc-00062-5jr created 17:56:28Z, serving.
Live check at 2026-12-02T23:27:42+05:30 (no guest chat id sent, so no guest-log rows):
- Vidysea and PathLynks, "What IELTS band do I need for Australia?": answer names the Australian student visa and Home Affairs (was "your city").
- PathLynks, "Which exam do I need for Canada?": answer is about Canada (was "which country?").
- Vidysea, Hindi Australia IELTS ask: Hindi answer about Australia.
- Vidysea, "Can Georgia become a doctor?": general answer, the name is not repeated.
Times: 6.3 to 8.1 s (speed is the next batch).
Decision entry: D-187.
