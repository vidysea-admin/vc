# Gate: plan approval, sounding-board slice 2 (T-070): conclude and hand over

Written: 2026-11-22T15:12:37+05:30
Status: approved for the scope below. The approval is the maker's reading of Umesh's chat words. He has not read
`spec.md` or `plan.md` line by line. An independent plan verdict from a fresh checker is asked for separately
(project practice: independent goal-aligned plan approval for routine, reversible work).

## Umesh's words (chat, 2026-11-22), in full
"जो अभी रिमेनिंग है उन्हें मैक्सिमम पॉसिबल सब एजेंट्स के हेल्प से बिल्ड कर और उसके बाद वैलिडेट कर।"

## Context
- The message came right after the maker's list of what is still remaining. Item 2 of that list was "sounding board
  slice 2 (conclude + hand over)".
- Slice 1 has its own gate, `qa/gates/plan-approved-sounding-board.md`. That file lists slice 2 as not covered. This
  file covers it.
- The maker's reading is recorded in `docs/DECISIONS.md` D-146 (on `integrate/vc-22nov`, commit `90930699`), point 6.
- He has not seen the defaults below. His silence is not an approval of any single default. The approval is the
  instruction quoted above, as the maker reads it.

## Answers
Answered: intent — unchanged: `docs/features/sounding-board/intent.md`, already approved for slice 1.
Answered: spec — approved as written in `docs/features/sounding-board/spec.md` (slice 2 parts, commit `8c851274`), by the instruction above (the maker's reading).
Answered: plan — approved as written in `docs/features/sounding-board/plan.md` (U4 to U8, commit `8c851274`), by the instruction above (the maker's reading).

## Scope approved (the maker's reading of "build what is remaining")
- Conclude: when a signed-in student has given reasons for two options, the reply lays out the student's own
  sentences under each option and asks one fixed question. It names no winner and states no fact.
- Hand over: when the student states a choice, the reply gives the next steps from the existing `navigate_steps`
  catalogue. Virtual Counsellor submits nothing and saves nothing.
- Files: `packages/engine/src/student/classify.ts`, `lang.ts`, `graph.ts` and the existing test files named in
  `plan.md`. No new file.
- Acceptance: the two criteria proposed in `qa/feedback-inbox.md` (B24.11 and B24.12 in the proposal), as the
  checker folds them into the contract.
- The build starts only after slice 1 has a checker PASS, because both slices edit the same files.
- Local branch `wave/sounding-board`. Nothing is merged or pushed before a checker PASS.

## Defaults taken (each one is `[ASSUMPTION: maker]`; Umesh has not seen the last four)
- The stage of the conversation is worked out again from the stored messages on every turn. Nothing new is stored.
- `rank_options` is left alone.
- The hand over follows a stated choice directly.
- Conclude uses no model call. Code lays out the quotes, so no model picks or orders them.
- Conclude is strict: it needs two options, each with a reason sentence in the student's own words.
- A choice whose name is not known to the catalogue gets the "study" steps (career selection, then shortlist).
- A quoted sentence carries no source mark. A fixed line says the words are the student's own and are not checked.
- The Hindi and Hinglish fixed lines are drafts. A native reader has not read them.

## Not covered
- The anonymous route, the application draft, a real-model run (`qa/gates/g-real.md`).
- Any change to `classifyQuestion`, the claim guard, the score limit, the crisis guard, the safety screen or
  `packages/engine/src/cards`.
- Any deploy or push.

## How Umesh changes this
One line in chat. A change comes back through this file before the code that depends on it is merged.
