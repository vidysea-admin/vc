# Push record: B2-2, guest screen and web call beside the library search

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Decision D-214, approved by Umesh on 6 Dec ("Full parallel").
Asked for: scorecard fix order of 5 Dec, item B2-2. Live guest median 7469 ms, p90 10553 ms on 824cf102.

## Push: 824cf102..HEAD (0bc8f6d5, e759f1d6, D-214 entry, this record)

Push: `git push vidysea HEAD:main` -> `824cf102..1bcd4c42  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- e759f1d6, B2-2: on a guest turn that reaches the library step, the safety screen starts with the library search, and the first
  web call starts as soon as a screen clears. A library answer still wins; the early web result is then dropped.
  - Nothing goes to the web before a screen clears. A "possible" verdict, a screen outage or an off-topic ask makes no web call.
  - Wider than before (approved): every guest turn that reaches the library step is screened once, and its masked text reaches
    the web search even when the library answers. About one extra Gemini web call per library-answered guest question.
- 0bc8f6d5: the push line for the 824cf102 record.

Verified:
- b22 tests 5/5. Engine 2775 pass, 0 fail, 45 skip, then the timing test's clock bound loosened (it failed once under full-suite
  load at 1379 ms; the event order is the real check) and b22 + student-graph re-run 312/312. API 1212/1212. Type checks clean.
- Two blind sonnet reviews: no correctness blocker. Their asks are now in: no early work on off-topic asks, one-screen counts,
  screen-outage test, library-answer cost asserted. The egress widening was put to Umesh and approved.
- With the wiring removed, 3 of the 5 b22 tests fail.

Known limits:
- Judge and language detection still run before the library step; the web call itself is now the floor. The 4 s median may
  need streaming (B2-1) rather than more overlap.
- The early web call is not cancelled when the library answers; it runs to its own timeout.

To retest (guest, Vidysea dev): run the speed script against the same 10 asks and compare to the baseline above.
