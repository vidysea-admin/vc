# Push record: signed-in Vidysea lists from the site's profile, Hindi tool asks, signed-in overview

Written: 2026-12-03T16:41:21+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Umesh, 3 Dec: "I cannot check your individual application status here ... ye tho as per the plan nhi hai naa"
and "ok release kar de reviews ke baad".

## Push: 0c3d058a..94ee9030 (9da3fb28, 94ee9030)

What:
- T-SI-9 / N2: "my applications", "what is my application status", "where is my application", the Hindi forms, "my journey
  map", "my visa applications", "my saved scholarships" list the student's own rows from the profile the site signs
  (source vidysea only), with an "...and N more" line and the page link. A missing fact, a chat-typed fact or a PathLynks
  fact gives the honest "can't read your Vidysea records" line, never another student's data.
- A chat-learned fact named like a site list never hides the live list; favourites comes before the optional facts so the
  20-fact cap cannot drop it; long names are cut on their own (code points) so the status survives.
- Curly apostrophes read as straight ones; "where's my favourites / journey map" open the same page as "where is".
- T-TC-2: Hindi CGPA conversion opens GPA Calculator. N5 / T-TC-1 / S9: named Vidysea tools and Hindi "where is" asks name
  their page. C-S1: "What is Vidysea?" signed in gets the fixed site overview.
- 9da3fb28: push record and D-197 for the previous release.

Verified:
- Two blind reviewers (cycle 1), one fresh reviewer (cycle 2). No blocker. Cycle 1 should-fix items fixed with tests; cycle 2
  apostrophe and "where's" routing fixed with tests. Early list rules that broke the older TF-5 / T4 routing tests were
  removed (the page recipes keep "my scholarships" / "my favourites").
- Engine 2701 tests, 2656 pass, 0 fail (45 skip); API 1200/1200; type check clean (engine, API).
- Exposure scan of the 349 added lines: no address, key, secret or phone number.

Push: `git push vidysea HEAD:main` -> `0c3d058a..94ee9030  HEAD -> main`.

Found while checking T-SI-4 (not code): the live VC has no Vidysea dev profile reader. The 1 Dec rollout stopped at step 3
(VC's public key on the Vidysea dev backend, held while another revision crash-looped) and step 4 (VC_VIDYSEA_DEV_PROFILE_URL
on the VC service). Probe 3 Dec 16:40 IST: no token 401, any bearer 503 (key missing). Until both are set, the shortlist and
the new lists on Vidysea dev show the honest line, not the rows. Needs Umesh (AWS console and Google Cloud).

Not in this push (next batch): signed-in page asks whose page is missing from the stored page list ("I don't know that page
yet", N5) fall back to the built-in recipe; PL-61, PL-58, PL-60, PL-59, follow-ups.

Undo: `git revert 94ee9030` and push.
