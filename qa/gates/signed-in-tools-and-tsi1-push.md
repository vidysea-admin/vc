# Push record: signed-in tool pointers (dfb3cb76) and the T-SI-1 layout fix (2 to 3 Dec)

Written: 2026-12-03, after both pushes.
Answered: standing release order D-151 (validated feature). Goal: both sites' /product-scorecard above the threshold.

## Push 1: dfb3cb76, signed-in partner tool pointers

What: a signed-in student on a partner tenant (pathlynks-preprod, vidysea-dev) has no platform database reader and no synced page
catalogue, so "Where can I see my career matches?" got "I don't know that page yet", and "What are my career matches?" got the
bare "can't see your PathLynks data" line. Now:
- a location ask names the platform's own page from the closed tool catalog (My Matches, Subject Selection, the Vidysea shortlist), with
  no "(after sign-in)" note;
- a data ask with no reader points to the page that shows the data;
- a tenant with a working reader still reads the data;
- crisis is checked first; guests are unchanged.

Evidence:
- Tests: engine 2520 tests, 2474 pass, 1 fail, 45 skip. The one failure is the timing test "t057-walk3 D1 ... < 50 ms" on
  classifyIntent: not in the diff, and it passed 3 of 3 alone (machine load). apps/api 1195 pass, 0 fail; tsc clean.
- New test file packages/engine/tests/signed-in-partner-tools.test.ts (9 tests).
- Review: two blind reviewers (student-data path). They found over-matching (other people's lists, general "shortlist of" questions, a
  guest regression on "Where is the shortlist page?") and a loose subject frame; all fixed and covered by the narrow-negative test.
- Exposure scan of the added lines: nothing found.

Push: `git push vidysea HEAD:main` printed `...  HEAD -> main` for dfb3cb76 on 2 Dec, exit 0. Fast-forward, no force, no hook skipped.
Deploy: build dfb3cb7 SUCCESS; revision vidysea-prod-vc-00064-gsv created 2026-12-02T18:32:09Z.
Live check: not yet done. It needs a signed-in student session on each site; asked of the two tester sessions.

## Push 2: 2330e551, 231dde87, 056ed9f4 (T-SI-1, Vidysea retest 00062)

What: with pending "Save to your profile?" items the conversation was 24 px tall. The conversation now has a flex basis of 30% of the
panel and the memory box shrinks 1.5 times as fast, so both keep room and both scroll; there is no fixed floor, so the footer with the
helpline and the composer stay inside the panel at every size.

Evidence (real Chromium, widget mounted through the test's own fixture, 12 facts with a pending card):
- Floating panel, no sheet open: conversation 54 to 121 px (was 24 to 31), save card 40 to 181 px.
- Page layout: conversation 58 to 343 px (was 6 to 343), save card 75 px or more.
- Footer and composer inside the panel and uncovered in all 40 measured cases (10 sizes x 2 layouts x Past chats closed/open).
- Known limit: a floating panel under 380 px (window 421 to 479 px high) with Past chats open has about 70 px for both; the card yields
  (0 px; it was 16 to 25 px) while the picker is open and comes back when it closes. The test states this limit.
- Tests: apps/widget 313 tests, 311 pass, 2 fail. Both failures ("T-068 footer geometry ... 312 px", "T-073 light parity") fail the
  same on the commit before 2330e551.
- Review: cycle 1 found the first fix (a floor behind min-height:560px) did nothing at 421 to 559 px and squeezed the card to 12 to 29 px;
  replaced. Cycle 2 found the small-panel limit above; documented and pinned in the test.
- Exposure scan of the added lines: nothing found.

Push: `git push vidysea HEAD:main` printed `dfb3cb76..056ed9f4  HEAD -> main`, exit 0, on 2026-12-03. Fast-forward, no force, no hook
skipped. Push gate not run (maker LITE writes no stamp; D-151).
Deploy: build 056ed9f SUCCESS; revision vidysea-prod-vc-00065-ljh created 2026-12-03T01:14:40Z.

Decision entry: D-188.
