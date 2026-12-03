# Push record: University Finder links open with ?q=; guest follow-up keeps a site_help context turn

Written: 2026-12-03T19:00:05+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Vidysea tester retest 3 Dec (T-CARD-1, P1): the University Finder card opened the site's 404 page. PathLynks
tester retest of 44a84021: "How long does it take?" after a career quiz question kept the quiz only 1 time in 3.

## Push: 44a84021..e7668fdd (c17c260e, e7668fdd)

What:
- The Vidysea search page shows "Page not found" when the address has no ?q= (SearchPageClient.tsx, vidysea-user-frontend
  dev). Every University Finder link VC gives now opens /search?q=universities: the recipe link and tool card, guest site
  help and its sources, the cross-site overview on PathLynks, catalogue service lines and navigateSteps routes and steps.
  Catalogue matching and the locked check still use the bare /search.
- Guest follow-up: the earlier question was kept only when the privacy judge called it "general"; a question about the
  platform's own tool is often judged "site_help", so the turn was dropped. A site_help verdict is now kept when its mask is
  non-empty and only replaces spans of the question. The carried text is the masked text, as for "general", and only topic
  words cross into the follow-up.
- c17c260e: push record and D-200 for the previous release.

Verified:
- Four blind reviews over two cycles (A, B; then C, D on the guest-privacy path), no blocker; should-fix items fixed with
  tests (remaining bare /search in list, single-target and chain branches; name and phone stay masked in a site_help
  context turn; empty mask drops; the bad-mask test now fails with the guard removed).
- Engine 2668 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: only the fixture phone number the test file already uses; no address, key, secret or IP.

Push: `git push vidysea HEAD:main` -> `44a84021..e7668fdd  HEAD -> main`.

Open (nits, not fixed): a site_help mask that hid a country as [CITY] is not restored (fails safe, carries less);
openPath and the recipe openQuery are two mechanisms for one rule.

To retest: Vidysea guest asks "Where can I look at universities?" and opens the University Finder link: the search page
loads, not "Page not found". PathLynks guest asks "Is there a career quiz I can take?" then "How long does it take?":
the answer is about the quiz, every time.

Undo: `git revert e7668fdd` and push.
