# Push record: "where do I choose my subjects" opens Subject Selection on PathLynks

Written: right after the push (pushed 2026-12-08T06:59:36+05:30).
Answered: standing release order D-151.

## Push: 650d7741..a8dfacac

What: see D-230. Also carries the two D-229 records commits (cefa2874, 0bcb6714).

Verified:
- signed-in-partner-tools 22/22; the new cases failed on the old code first.
- student-graph 307/307, tool-catalog 39, pathlynks-tools 72, pl-tools-6dec 8, navigate 59, guest-tool-promo 6,
  fu-tool-topic-3dec 3, retest-3dec-hindi-tools 4; engine type check clean.
- Worst case 0.05 ms per check at 200 characters (the input cap).
- One fresh reviewer: no blocker, no should-fix; its nit (the "कहां" spelling) fixed before the push.
- Exposure scan on 650d7741..HEAD: one hit, the word "mask-followup" quoted in the D-229 push record (false positive).

Not verified before the push: a real browser on the live PathLynks site, signed in.

Undo: git revert a8dfacac and push.

## Live

- Cloud Build check on a8dfacac: completed, success, 2026-12-08T01:32:52Z (07:02:52 IST); /ready answers 200.
