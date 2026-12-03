# Push record: country kept before "student visa", Hindi country spelling, tool names not carried, save card as a drop-down (3 Dec)

Written: 2026-12-03T10:33+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.

## Push: 5e5411f2..6e4269e2 (8b4367bd, decf1b05, 728850da, 6e4269e2)

What:
- decf1b05: per-step timing in the guest turn log (judge, library, web, model), and "a student in <country> <clause>" keeps the country.
- 728850da (Vidysea scorecard on 80b3a7c7: B19, H-EN4, F-HG3, I-HG7, I-EN4, I-HI6, X6, G-HI1):
  - a country, or a nationality word such as "Australian", in front of "visa", "student visa" or "study permit" is put back in the
    question the model sees when the privacy judge kept it;
  - a country typed in Devanagari comes back in the student's own spelling (not India: the word is also a first name), so a Hindi
    Australia question is no longer answered about Austria;
  - the Hindi words for visa, loan, scholarship, admission, study, fees, course, degree, job, career and exam are no longer masked as a name;
  - the appended tool lines and the catalog's own tool names are removed from the previous answer before a follow-up is resolved
    (guest and signed-in), so "AI University Finder" is never carried as a university.
- 6e4269e2 (Umesh, 3 Dec): the "Save to your profile?" card is a drop-down. Its header is a button with a count and an arrow; a click
  folds it to one line; it arrives open, stays folded over the background refreshes, and goes once every item is answered. The open
  list is capped at 140 px and scrolls.
- 8b4367bd: the previous push record and D-190 (no code).

Evidence:
- Engine full suite: 2568 tests, 2520 pass, 45 skip, 3 fail under load (1 MB hostile inputs, TF-5 ReDoS, T-070 U1 ReDoS; the browser
  tests ran at the same time). Their three files alone: 171 pass, 0 fail. Type check clean.
- apps/api: 1195 pass, 0 fail.
- Widget with a real browser: 316 tests, 314 pass, 2 fail (T-068 footer geometry, T-073 light parity). Both fail the same way with the
  card change stashed; without a browser package in the worktree they are skipped, which is why earlier runs did not show them.
- Real Chromium, [conversation, memory box] px: 375x667 open [88, 97], folded [122, 64]; 360x640 open [82, 87], folded [111, 58];
  1280x800 open [133, 168], folded [235, 66].
- Reviews: two blind reviewers, two cycles, on 728850da (guest privacy path): no blocker; fixed and tested: surname that is also a
  nationality word, the single-tool promo line in three languages, a hyphenated or inline tool name, the Hindi word for India echoed
  as a name, "and/or" in front of a nationality word, a list hyphen read as a tool name. One fresh reviewer on the card: ship; its
  should-fix (focus on the folded header held the refresh back) is fixed and tested.
- Exposure scan of every line added since vidysea/main: no address, key, token or internal host. One 10-digit number, a made-up
  phone number in a test that proves it is masked.

Push: `git push vidysea HEAD:main` printed `5e5411f2..6e4269e2  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy: not read; gcloud sign-in on this laptop has expired. To be confirmed by the tester sessions' live answers.

Known limits (not fixed in this push):
- The Hindi word for exam, a rare given name, is not masked.
- On a 360x421 window the open save card shows only its header until it is scrolled or folded.
- A screen reader does not hear the count change while the card is folded.
- The two real-browser widget failures above are older than this push and still open.
