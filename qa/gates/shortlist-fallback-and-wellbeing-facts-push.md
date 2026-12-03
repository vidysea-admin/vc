# Push record: a failed shortlist read answers with the shortlist page; wellbeing never becomes a profile fact (3 Dec)

Written: 2026-12-03T14:06:15+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.

## Push: 4a014d3e..408bbf5e (43a022ea, 408bbf5e)

What:
- 408bbf5e, T-SI-7 (Vidysea signed-in: "show my shortlist" answered "I can't see your data" when the read failed):
  - on the two live sites a shortlist read that fails, throws or stalls answers with the shortlist page line and its link,
    in English, Hinglish (Roman Hindi ask) or Hindi (Devanagari ask);
  - the Devanagari ask "my shortlist, show it" now reaches the shortlist tool; with compare, fees, cost, rank, vs, best or
    cheapest in the same sentence it stays a ranking ask.
- 408bbf5e, add/remove fallback: an add or remove ask with no single matching page step answers with the change line and the
  shortlist page link, never repeating the name.
- 408bbf5e, T-SI-8 (Vidysea: the save card proposed the student's stress as a profile fact):
  - a stress turn proposes no profile facts;
  - keys naming wellbeing, mood or mental health (snake_case or camelCase) are dropped; everyday keys that only contain such a
    word (worried_about_fees, health_insurance, mood_board, blood_pressure, aptitude scores) stay;
  - values naming a mental-health condition are dropped, except in study, course, career and research facts, so
    "MD Psychiatry", "Occupational Therapy" or the career "therapist" stay.
- 43a022ea: the previous push record and D-193 (no code).

Evidence:
- Engine full suite: 2674 tests, 2629 pass, 45 skip, 0 fail. apps/api: 1195 pass, 0 fail. Engine type check clean.
- Reviews: two cycles, each with two blind reviewers (student-data path). Fixed and tested: camelCase and clinical keys, over-matches
  on everyday keys, no value check, missing compare words in the Devanagari guard, English line for Roman Hindi asks, study goals
  dropped by the value check, named conditions missed.
- Exposure scan of the added lines: no address, key or secret.

Push: `git push vidysea HEAD:main` printed `4a014d3e..408bbf5e  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy: not read (gcloud sign-in expired). To be confirmed by the tester sessions' live answers.

Known limits (not fixed in this push):
- A Devanagari ask with a comma after the verb, or with the English word "shortlist" in it, still goes to library search.
- Keys such as stress_reason or mood_today are kept.
- The add/remove fallback line is English only.
- Why the live shortlist read fails is not known yet (deploy logs need the gcloud sign-in).
- The Hindi and Hinglish texts are not yet read by a Hindi speaker.
