# Independent plan verdict: sounding-board slice 2 (T-070, U4 to U8)

Plan verdict: CHANGES-NEEDED
Review kind: independent goal-aligned PLAN review before product edits (the 2026-09-30 rule); not a feature verdict.
Reviewer: fresh /checker session, read-only toward the plan; wrote only the contract fold and this file.
Reviewed-at: 2026-11-22T15:21:02+05:30. Worktree `wave/sounding-board`, head 42c48148.
Plan reviewed: `docs/features/sounding-board/plan.md` (slice 2) and spec section "Slice 2" at 8c851274.
Contract it is judged against: `qa/contracts/counselling-engine.md` B24.11 and B24.12 (folded now; the contract wins).

## Goal lines checked
- `.claude/CLAUDE.md`: "Explore -> Conclude -> Execute; AI assists, the human decides. It is never a script."
- `docs/features/sounding-board/intent.md` O5 (conclude: the student's own reasons side by side, one question), O6 (hand
  over: next step and existing tool, nothing submitted), O7 (way out), O8 (same safety).

## Alignment: yes
Conclude shows only the student's own sentences, same format and same cap per option, no ranking, no fact, no model, one
fixed question. That helps the student see their reasoning and leaves the deciding to them. Hand over points to existing
catalogue steps and says nothing was submitted. The two steps are buildable by one builder, test-first, in three existing
files, with no new file (about 330 product lines, units in sequence on `graph.ts`). The gates G6 (slice 1 PASS first), G7
(now met) and G8 are stated correctly.

## Required changes (the plan text disagrees with the contract as folded)
1. spec.md / C-1 and "Conclude reply"; plan.md / U5 test 3: a sentence over 200 characters is ineligible and skipped, not
   cut at a space (a cut can reverse a meaning). Change the test to "a 300-character sentence is never shown".
2. spec.md / C3 and plan.md / U5 test 11: a reason sentence must also be skipped when it holds a link or address, starts
   with a speaker or role label, or matches the B24.10 steer wording or the instruction-like list (ignore or forget the
   rules, system prompt, act as, pretend, you must or should). Add the hostile rows from B24.11 (forged "Assistant:" line,
   a reason typed only in the current turn, a quote naming a listed speaker).
3. spec.md / H4 ("one may contain the other") and plan.md / U6 test 10: the hand-over name must EQUAL an option or an
   earlier student phrase, with no extra words. "I've decided on nursing and submit my application" is then not a hand
   over (or, if the capture is cut at "and", hands over "nursing" only). The test asserts the invariant, not one outcome:
   no write, steps only, and no tail of the student's text in the reply.
4. spec.md / Conclude layout and `lang.ts` text: the lead line says SOME of your own reasons (never "all"); the caps and
   skips hide others. Add a constants test for that in 3 languages.
5. plan.md / U5 test 5 and U7 test 3: count "?", "？" and "؟" (not only "?"); and the limit sits in B24.11 clause (9).

## My view on the four defaults the owner has not seen
- No model call in conclude: agree. A model that picks and orders the quotes steers; code does not, and it can be proved
  in full.
- Strict conclude (2 options, each with a reason sentence): agree for slice 2. It will fire rarely (a reason needs a
  reason word and one option name), which is the safe side; the U8 real run counts it. Loosening is a later amendment.
- Unknown choice name gets the "study" steps: acceptable but the weakest default. A city or institution outside the
  closed place list would get Career Selection steps. Keep it, make the tests state it, and show it to Umesh with the
  native read. The contract does not pin it.
- No source mark on a quote: agree; the reply asserts no fact, and the substring test proves each quote's origin.
Optional, not required: the fixed closing question gives the student no way to say "not ready"; the native read may
consider wording that stays one question.

## Not blocking
Line numbers are at cca5f05b and will move when slice 1 is fixed or merged; the builder re-reads them. Confirm
`selectedTool: navigate_steps` through the `explore` node does not trip a counter or `TOOL_MESSAGES` lookup (test 6 of U4).

## Re-read after commit 93d6d301 (2026-11-22T15:43:23+05:30)

Plan verdict: APPROVE
Method: read `git show 93d6d301` and judged each hunk against B24.11 and B24.12 as folded in df889860, not the commit message.

| # | Required change | Result | Where |
|---|---|---|---|
| 1 | over-200 sentence skipped, not cut | applied | spec C-1, C3, "cost" line; plan U5 test 3 |
| 2 | skip rules (link, role label, steer, instruction list) and hostile rows | applied | spec C3, rows 31 to 34; plan U5 test 11 |
| 3 | hand-over name equals, no containment | applied | spec H4, row 30; plan U6 test 10 (asserts the invariant) |
| 4 | lead line says SOME, constants test | applied | spec layout and C-5; plan U5 test 7 |
| 5 | count "?", "？", "؟"; limit in clause 9 | applied | spec C-3, H-5; plan U5 test 5, U7 test 3 |

Also applied: the 34-row table count matches 29 plus rows 30 to 34; the builder note on `navigate_steps` through `explore`; OP-10 settled to none; acceptance pointed at the contract, contract wins on conflict.

Slice 1 text: no slice 1 requirement or unit changed. Only pointer wording moved: plan.md line 20 and the "What B24.10 leaves out" bullet (slice 2 acceptance now cites the contract), and spec.md's status header. SB-9 and SB-1 to SB-6 rows are untouched. Remaining gates: G6 (slice 1 checked-PASS) before any slice 2 code; the four defaults stand as in my first view.
