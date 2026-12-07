# Push record: "how do I get to X" names the platform's own page

Written: before the push.
Answered: standing release order D-151. Asked for: Umesh, 6 Dec, "ok continue, don't stop".

## Push: 91c5f155..HEAD

What (engine, both sites, guest and signed-in): a message that is only "how do I get to / take me to / open <tool>" or Hinglish
"<tool> kahan hai / milega" gets that tool's page as fixed text. From PathLynks r26s (signed-in).

Verified:
- Engine 2809 pass, 0 fail, 45 skip; API 1217 pass, 0 fail; type checks clean. Widget unchanged.
- Two blind sonnet reviews, two medium findings. Fixed: a padded long message matched on its first 300 characters. Not changed: "how can I
  access my career matches" now always gives the page (it went to the data route; pathlynks-preprod has no data reader).
  The fixes were not reviewed again.
- Real browser, dev site, guest, 1280 and 375 px: the local engine's reply in the chat box, Open button right, no sideways overflow. The
  server reply was substituted; this was not the local full stack.

Not verified before the push: a signed-in window; the live server (checked after the deploy).

Known limit: My Roadmap is named without a link (its page is a 404 until the student has a combined report).

Undo: revert the two engine commits and push.

Pushed: 91c5f155..904709ee to vidysea main.
Live, 7 Dec 08:32, guest, both sites: 9 of 9 as intended (7 pages in 0.1 to 0.3 s; 2 near misses keep a normal answer). Signed-in not tested.
Seen: the PathLynks guest reply for the roadmap describes the page but does not name it.
