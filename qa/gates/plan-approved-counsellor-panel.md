# Gate: plan approval, counsellor-panel (T-072)

Written: 2026-11-22T15:12:37+05:30
Status: approved for the scope below. The approval is the maker's reading of Umesh's chat words. He has not read
`intent.md`, `spec.md` or `plan.md` line by line. An independent plan verdict from a fresh checker is asked for
separately (project practice: independent goal-aligned plan approval for routine, reversible work).

## Umesh's words (chat, 2026-11-22), in full
"जो अभी रिमेनिंग है उन्हें मैक्सिमम पॉसिबल सब एजेंट्स के हेल्प से बिल्ड कर और उसके बाद वैलिडेट कर।"

## Context
- The message came right after the maker's list of what is still remaining. Item 3 of that list was "counsellor
  side panel screen".
- The maker told him in chat on 2026-11-22 (status of 14:31 IST) that this screen was built on 27 Sept (commit
  `a252ce11`) and never merged, that about 6 new files come into `apps/web`, that it runs on synthetic demo data
  with no login and is labelled a reference screen, and that it has no thumbs up or down. The reading is recorded
  in `docs/DECISIONS.md` D-146 (on `integrate/vc-22nov`, commit `90930699`).
- He has not replied to that status. His silence is not an approval of any single default. The approval is the
  instruction quoted above, as the maker reads it.

## Answers
Answered: intent — approved as written in `docs/features/counsellor-panel/intent.md` (commit `7308cce6`), by the instruction above (the maker's reading).
Answered: spec — approved as written in `docs/features/counsellor-panel/spec.md` (CP-1 to CP-21, commit `7308cce6`), by the instruction above (the maker's reading).
Answered: plan — approved as written in `docs/features/counsellor-panel/plan.md` (U1 to U4, commit `7308cce6`), by the instruction above (the maker's reading).

## Scope approved (the maker's reading of "build what is remaining")
- A reference screen at `/sessions/live` in `apps/web` that shows the counsellor at most 3 cards, each with its type,
  prompt, confidence and at least one source, plus the pre-brief. It is a port of the web part of T-010.
- It is NOT the production counsellor screen. That screen belongs to the client team (contract
  `qa/contracts/counselling-engine.md`, B21 and the non-goal list).
- Acceptance: the criterion proposed in `qa/feedback-inbox.md` (heading "2026-11-22 counsellor-panel (T-072):
  proposed criterion"), as the checker folds it into the contract. The build starts only after that fold.
- Local branch `wave/counsellor-panel`. Nothing is merged or pushed before a checker PASS.

## New files (Umesh's rule: a new file needs his say-so)
The maker read the instruction as allowing the six new files below, because a screen cannot exist without a page
file. All six were in the 27 Sept commit. They were reported to him in chat and in D-146.
- `apps/web/src/app/sessions/live/page.tsx`
- `apps/web/src/app/api/cards/route.ts`
- `apps/web/src/components/CardsPanel.tsx`
- `apps/web/src/server/cards-service.ts`
- `apps/web/tests/cards-api.test.ts`
- `apps/web/tests/cards-ui.test.tsx`

Edited in place: `apps/web/demo/seed.ts`, `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`,
`apps/web/src/components/labels.ts`, `apps/web/src/server/contracts.ts`, `apps/web/src/server/runtime.ts`.
The feedback route of the 27 Sept commit is not ported.

## Defaults taken (each one is `[ASSUMPTION: maker]`; the last five came from the planner and Umesh has not seen them)
- Synthetic demo data only, through the in-process demo runtime. No login. No network call.
- The screen says "Reference screen" and "Synthetic demo data", in English and Hindi.
- No thumbs up or down and no "saved" mark, because the API cannot save a vote (T-050).
- The Hindi label wording is a proposal. A Hindi reader checks it at the persona walk.
- Sources are open by default (no click needed to see them).
- Live mode has no cards path: the screen says "Cards unavailable right now".
- Two separate messages for "consent required" and "access refused".
- The pre-brief comes from the same result as the cards (no second call).
- On an escalation the screen shows the level and the turn id only. It does not show the engine's message text.

## Not covered
- Voice, real student data, a real login or tenant identity, card feedback.
- Any change under `packages/engine/src/cards`, `apps/api/src`, `apps/web/src/app/admin` or `qa/contracts`.
- Any deploy or push.

## How Umesh changes this
One line in chat. A change comes back through this file before the code that depends on it is merged. If he rejects
the unit, the branch is dropped and no checked code is affected.
