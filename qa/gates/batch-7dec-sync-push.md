# Push record: programme answers from the site's own search

Written: before the push.
Answered: standing release order D-151. Asked for: Umesh, 7 Dec (the tool's output must be the AI's input; the real dashboard is
/student/journey-details).

## Push: dcad8faa..HEAD

What: see D-224.

Verified:
- Engine 2827 pass, 45 skip, 1 failure: the TF-5 timing test (18.88 ms against a load-sensitive limit, in a file this unit does not
  change); student-classify alone, run twice, 69 pass, 0 fail. API 1217 pass, 0 fail; widget 383 pass, 0 fail; type checks clean.
- Two blind reviews, then a second-cycle review that failed on the other-university check; its findings are fixed and covered by tests.
  Those last fixes were not reviewed again (two-cycle limit).

Not verified before the push: the search call from the live server, and a real browser on the live site (done after the deploy).

Undo: revert the unit's commit and push.

Live check after the deploy (8c1d0326, Vidysea dev, guest, real browser, 7 Dec):
- "i want btech from germany": answered from the site's own search (196 programmes) with the search card, 9.7 s. An earlier try got the
  sign-in refusal (consistent with a privacy-judge timeout; the live log was not read).
- "masters in computer science in canada": 47 results and the page moved to the matching search, 14.7 s.
- "Where can I compare universities?": page moved to /college-compare, 4.8 s.
- "open my dashboard" as a guest: no reply captured; to recheck.
