# Push record: a follow-up over a list of names is answered about those names

Push: `git push vidysea HEAD:main` -> `8e2a5314..f73642fa  HEAD -> main` (company GitHub account, this call only). This line and the live result
were added after the push.

Live (f73642fa, Vidysea dev, guest): 2 of 3 compare the named universities; 1 of 3 ("TUM, RWTH Aachen, and KIT") is still generic. Runs 1
and 3 disagree on which is cheapest. Parked. PathLynks not run.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, "ok continue, don't stop".

## Push: 8e2a5314..HEAD (29920cb1, 23a94bd8, this record)

What (engine, guest, both sites):
- "Which of these is the cheapest?" after "TUM, RWTH Aachen and KIT" already carried the names. The model now also gets one fixed
  sentence: compare only those options and name which one it is, or say they are about equal. No name is copied into it.

Verified:
- Engine suite: 2806 pass, 0 fail, 45 skip; type check clean. API and widget code unchanged since 8e2a5314.
- Two blind sonnet reviews, no blocker. One raised that the PathLynks web query can lose the names while keeping the hint: that
  path gives the sign-in reply with no web call, so nothing was changed.
- Exposure scan of the added lines: no address, key or connection string.

Live result for the earlier release (8e2a5314, programme cards): pass. Real served widget, guest, 1280 and 375 px, 3 cards.

To retest (guest, both sites): "Best engineering universities in Germany?" then "Which of these is the cheapest?" -> the answer
compares the universities it named.
