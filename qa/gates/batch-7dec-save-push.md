# Push record: Save on a programme card (off by default)

Written: before the push.
Answered: standing release order D-151; the design is D-178 (approved by Umesh). Asked for: Umesh, 6 Dec, "ok continue, don't stop".

## Push: f73642fa..HEAD (cb1167eb, 184a75c6, this record)

What (widget, Vidysea dev, signed-in, only when the page was opened with ?vc_save=1; everyone else sees no change):
- Save on a programme card, then a confirm, then one call from the student's browser to the site's favourites route with the student's
  own site login. The login is read at the confirm press, never stored, never sent to VC.

Verified:
- Widget suite: 379 pass, 0 fail, 9 skip. Engine and API code unchanged since f73642fa.
- Two blind sonnet reviews of cb1167eb (security, correctness), no blocker. 184a75c6 fixes their findings and was not reviewed again.
- Real browser on the dev site with this widget swapped in, guest, ?vc_save=1, 1280 and 375 px: 3 cards, no Save, no sideways overflow.
- Exposure scan of the added lines: no address, key or connection string.

Not verified: a real press, and the buttons in a signed-in window. Both need a signed-in student.

To check (signed in on the dev site): open /search?q=universities&vc_save=1, ask the chat "i want btech from germany", press Save and
Yes, save on a card, then open Favourites. Expected: the programme is there.

Pushed: f73642fa..91c5f155 to vidysea main.
Live, 7 Dec 07:44: the served widget contains Save, /ready 200.
