# Push record: Hindi distress gets the check-in and helpline; shortlist asks answered when ranking is off (3 Dec)

Written: 2026-12-03T13:25:35+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.

## Push: eb0479f8..4a014d3e (6f8ec0e5, 4a014d3e)

What:
- 4a014d3e, T-SF-1 (Vidysea retest P0: Hindi messages about stress and low mood got no check-in and no helpline):
  - cause: the stress list knew only the borrowed words for stress, pressure and strain, not the everyday Hindi words for tension,
    being troubled, sad or lonely, or "nothing feels good";
  - fix: these words are added in Devanagari and in Roman Hindi, phone spellings included. Each form needs the speaker or a
    state verb, so a how-to question ("how to study under stress") or an opinion about a course or a place stays unflagged.
    Devanagari forms end at a space or the end of the message, so longer words that start the same way do not match;
  - a Devanagari distress turn also gets the Hindi gloss of the helpline. A reply too long for the note is shortened so the
    helpline is never dropped; whether the reply already holds the helpline number is read after the cut.
- 4a014d3e, T-SI-4 (Vidysea signed-in: shortlist asks fell to the ranking reply when no ranking is connected):
  - "show my shortlist" reads the shortlist; an ask that also asks to compare or rank stays a ranking ask;
  - add and remove asks get the page steps and the line "I can't change your shortlist from the chat yet";
  - "how do I / can I add X to my shortlist" gets the steps only;
  - names may carry accented letters, brackets, quotes and up to 10 words, and are never repeated back.
- 6f8ec0e5: the previous push record and D-192 (no code).

Evidence:
- Engine full suite: 2667 tests, 2622 pass, 45 skip, 0 fail. apps/api: 1195 pass, 0 fail. Type check clean (engine, api).
- Reviews: three rounds; round 1 two blind reviewers (safety-guard path), rounds 2-3 one fresh reviewer. Fixed and tested: missed
  spellings, how-to and opinion false positives, "low on budget" / "down to two universities", longer words that start like a
  distress word, a self word before a course name, the helpline dropped on long replies, accented and quoted names, "the shortlist".
- Exposure scan of the added lines: no address, key or secret; one test line names an existing test variable, no value.

Push: `git push vidysea HEAD:main` printed `eb0479f8..4a014d3e  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy: not read (gcloud sign-in expired). To be confirmed by the tester sessions' live answers.

Known limits (not fixed in this push):
- On a Devanagari distress turn outside PathLynks the sign-in sentence stays English (the check-in text is English only).
- An add ask with an emoji or "and RWTH too" still falls to the ranking reply.
- Voice and counsellor paths have no stress tier yet (an existing gap).
- The Hindi and Hinglish texts are not yet read by a Hindi speaker.
