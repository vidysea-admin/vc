# Gate: counsellor-panel (T-072), voice for the `gaurav-bhaiya` persona

Written: 2026-11-22T15:32:54+05:30
Status: ANSWERED by Umesh in chat on 2026-11-22 (recorded 2026-11-22T17:56:16+05:30). Asked once in chat on
2026-11-22.

## The question for Umesh (one word: yes or no)
The counsellor panel reference screen (`/sessions/live`) has no voice input, because `apps/web` has no voice
capability at all. Contract row B17 says the `gaurav-bhaiya` persona must be able to finish every flow in Hindi and
by voice, and that a `high` persona finding blocks a PASS.

Is it acceptable for THIS unit that the missing voice input is recorded as a `medium` finding with a Candidates row,
so that it does not block this unit's PASS?

## Recommended default (the checker's, at the fold commit `8d8051a5`; the maker agrees)
Yes. Reasons:
- The screen is read-only: cards, sources, the pre-brief and one Refresh button. Nothing on it needs typing.
- Voice input for the counsellor side is a separate piece of work with its own plan.
- This is a reference screen on synthetic demo data, not the production counsellor screen.

## What each answer does
- Yes: clause B25.12 stays as folded. The checker records the finding as `medium` and adds a Candidates row.
- No: the unit cannot PASS until counsellor-side voice input exists in `apps/web`. That is a new unit with its own
  plan gate. The branch stays local and unmerged meanwhile.

## Where it is recorded
`qa/contracts/counselling-engine.md`, clause B25.12, marked `[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]`.

## Answer
Answered: voice for `gaurav-bhaiya` on this unit — yes, a `medium` finding with a Candidates row is acceptable. Umesh's words (chat, 2026-11-22, recorded 2026-11-22T17:56:16+05:30), in full: "haan voice wala medium finding chalega?"

The maker's reading: yes. The message begins with "haan" and repeats the recommended default. It ends in a question
mark, so the maker told him in chat in the same turn that it was read as yes, and that one word from him reverses it.

What follows: clause B25.12 stays as folded. Removing its `[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]` mark is the
checker's edit, not the maker's (see `qa/feedback-inbox.md`, entry of the same time).
