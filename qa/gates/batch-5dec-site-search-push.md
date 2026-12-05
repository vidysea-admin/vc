# Push record: VC opens the site's own search from the chat (Vidysea)

Written: 2026-12-05T16:58:32+05:30, after the push.
Answered: standing release order D-151 (validated features); Umesh 5 Dec: the read-only search opens by itself
("Apne aap khule"), plan approved the same day. Decision D-209 (Approved-by Umesh).
Asked for: Umesh, signed in on dev-new: "i want btech from germany" gave only text; the site's own search must run.

## Push: 35004223..f38b6942 (a1bf8737, 4d524282, 0b833b65, f38b6942)

What:
- f38b6942: a programme-search ask on Vidysea also opens the site's /search page with level, field and country
  filters. Address built from closed lists only. Guest and signed-in. Switch VC_SITE_SEARCH_TENANTS (unset =
  vidysea-dev, empty = off). On /search the address changes with no reload; elsewhere the page changes and the
  chat reopens. Not when the page holds typed text, the panel is closed or the reopen marker cannot be kept;
  never for history, crisis, sign-in or error replies. The stored signed-in turn never holds the action.
- 0b833b65: a guest answer from the model's own knowledge is kept as follow-up context (F12 browser).
- a1bf8737, 4d524282: push record and D-208 for the previous release.

Verified:
- Reviews: two blind (guest privacy; page moving by itself), no blocker. Should-fix items fixed with tests;
  cycle 2 clean. The two new API guard tests were proven to fail with their guard removed.
- Engine 2740 pass, 0 fail, 45 skip; API 1212/1212; widget 336 pass, 0 fail; type checks clean.
- Exposure scan of the added lines: no real address, key or secret; matches are test variable names, the made-up
  test number, a reserved example.com test address and a fake user-name address used to test the rejection.

Push: `git push vidysea HEAD:main` -> `35004223..f38b6942  HEAD -> main` (company GitHub account, this call only).

Known limits: a name word matching a list entry can pick the wrong field; "btech in us" opens nothing (no single
country found); VC's own text can still name universities that differ from the site's list (next: live search
cards, needs the backend team to allow VC's server to call the search API).

To retest (Vidysea dev): as a guest on the home page ask "i want btech from germany" -> the search opens with
Germany and Bachelor, chat reopens with the answer and "Opened on the site". On /search ask "masters in computer
science in Canada" -> results change with no reload. Signed-in: the same two.
