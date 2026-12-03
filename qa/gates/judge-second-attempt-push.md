# Push record: second privacy-judge attempt when the first is slow; sign-in reply in the question's language (3 Dec)

Written: 2026-12-03T11:18:33+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.

## Push: 6e4269e2..eb0479f8 (f7d20278, eb0479f8)

What:
- eb0479f8 (Vidysea B03, PathLynks PL-54: a harmless guest question got the sign-in reply):
  - cause: one privacy-judge call ran into the 7 s limit, so the gate had no verdict and failed closed. Real judge measured from
    this laptop, 32 calls: all answered "general", median 2.7 s, p95 4.1 s, max 4.6 s;
  - fix: when the first judge call has not answered after 3.5 s, one second identical call starts beside it, inside the same 7 s
    limit. Never more than two calls, never past the limit. The first verdict wins and the other call is cancelled. A rejected mask
    from either call ends the step as a refusal. An outright failure is not retried here, because the provider layer already retries;
  - the gate log line carries judgeAttempts (1 or 2), a number;
  - the Vidysea and no-partner sign-in and reword replies follow the question's language (English, Roman Hinglish, Devanagari).
    On a distress turn they stay English, because the check-in line and the helpline line around them exist in English only.
    PathLynks texts are unchanged;
  - the Hindi example question inside the reply is now one that passes the gate's own word check (the older one did not);
  - an attempt cancelled before it starts makes no judge call.
- f7d20278: the previous push record and D-191 (no code).

Evidence:
- Engine full suite: 2585 tests, 2539 pass, 45 skip, 1 fail. The failure was a new test that found the last point above; after that
  fix the four affected files ran 458 pass, 0 fail. The full suite was not run a further time after that three-line fix.
- apps/api: 1195 pass, 0 fail. Type check clean.
- Reviews: two blind reviewers, two cycles (guest privacy path). No blocker. Fixed and tested: a refusal that arrived after the second
  attempt had started was overridden by the second attempt's answer; doubled calls in an outage; a listener that was never removed;
  a distress reply in two languages (also for the own-data line); the Hindi example; wider test margins.
- Exposure scan of the 479 lines added since vidysea/main: no address, key, token, link, internal host or long number.

Push: `git push vidysea HEAD:main` printed `6e4269e2..eb0479f8  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy: not read; gcloud sign-in on this laptop has expired. To be confirmed by the tester sessions' live answers.

Known limits (not fixed in this push):
- When the two attempts disagree, the faster one wins.
- The judge call for follow-up context is still a single call.
- The offline language check reads some Hinglish ("main 12th mein 60% laya") as English, so that reply stays English.
- The new Hindi and Hinglish texts are not yet read by a Hindi speaker.
- A second attempt adds up to one more judge call on about 1 turn in 10 (those over 3.5 s); cost not yet read from turn_usage.
