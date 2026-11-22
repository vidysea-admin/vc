# Gate: counsellor-panel (T-072), voice for the `gaurav-bhaiya` persona

Written: 2026-11-22T15:32:54+05:30
Status: ASKED, not answered. Asked once in chat on 2026-11-22. The build does not wait on this. The checker's PASS
does.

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
None yet. The maker does not answer this gate.
