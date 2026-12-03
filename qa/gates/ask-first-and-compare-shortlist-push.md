# Push record: ask first on study tension; "compare my shortlist" reads the student's own shortlist (3 Dec)

Written: 2026-12-03T14:48:07+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.

## Push: 408bbf5e..639093da (0116d000, 639093da)

What:
- 639093da, Umesh live (3 Dec): "bahut tension hai, UK jaana hai" got only the full crisis message. His instruction: ask clearly
  first instead of giving the solution.
  - Tension plus a plain study question gets a short reply asking what the tension is mostly about (study or abroad plan, money
    or loan, exams or applications, family, something else), then Tele-MANAS 14416 and 112 last. English, Hinglish and Hindi
    texts, not yet human-vetted.
  - The turn is still flagged, escalated and counted; no model or library call.
  - Allowed only when every other word in the message is a known study or filler word and the full guard (spaced, joined-up and
    number-spelled forms included) finds nothing else. Any other concern, crisis, disguised or unknown wording keeps the full
    fixed message.
- 639093da, Umesh live and Vidysea tester T-SI-4: "compare my shortlist" answered "As I do not have your shortlist in front of
  you ...".
  - With no ranking connected, a signed-in student's "compare my shortlist" (English; Hinglish with compare/tulna/rank; Hindi
    with तुलना) reads their own Vidysea shortlist, lists it and answers from the library with it.
  - A failed read gives the shortlist page link; an empty shortlist says so; guests and other-student asks make no read.
  - Hinglish and Hindi add, remove, "where is" and "how do I make" asks are not compare asks.

Verified:
- Two blind reviewers, two cycles. Cycle 1 blocker: spaced and number-spelled distress got the softer text. Cycle 2 blocker:
  one allowed unknown word let single words such as "pills" or "maut" through; now no unknown word is allowed. Every repro is
  a test.
- Engine 2678 tests, 2633 pass, 0 fail (45 skip); API 1195/1195; type check clean.
- Exposure scan of the added lines: no address, key or secret (the only hits were the word "ask-first").

Push: `git push vidysea HEAD:main` -> `408bbf5e..639093da  HEAD -> main`.

Undo: `git revert 639093da` and push.
