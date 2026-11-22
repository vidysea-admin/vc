# Spec — sounding-board (DRAFT for Umesh, 2026-11-22)

Gate `sounding-board-plan` was answered on 2026-11-22 with the recommended defaults (see the `Answered:` line in
`qa/gates/sounding-board-plan.md`, which also says how that answer was read). The defaults listed below are now the
answers this spec is built on.

**Intent:** `docs/features/sounding-board/intent.md` (draft, not approved) · **Status:** draft

This draft is written on the recommended defaults of `qa/gates/sounding-board-plan.md` (Q1 to Q9). An answer that
differs changes the rows marked below. No code exists. Numbers marked [PROPOSED] are the maker's proposals. A draft
plan exists: `plan.md`.

## Defaults this draft assumes
| question | default assumed | what changes if the answer differs |
|---|---|---|
| Q1 audience | `external-ui` | the user-type sections below |
| Q2 user types | none confirmed yet | "Navigation flow per user type" stays empty until then |
| Q3 routes | signed-in only | SB-12 is rewritten, and B24.6 plus the sign-in classifier come into scope |
| Q4 Execute | out | SB-8 would grow into the application draft |
| Q5 reuse | one new student skill file | SB-15 |
| Q6 when to explore | choice or "which / should I"; one question; two turns at most; "just tell me" | SB-1, SB-2, SB-9, SB-10 |
| Q7 proof | 20 fixed openings, rule checks, then an independent grader | "Proof" below |
| Q8 contract | the checker adds one criterion before the build | the plan's first step |
| Q9 option names | allowed without a source, shown as options and never as facts | SB-4 would need a knowledge-base source for every option |

## What the code gives us (read at `da97efbb`)
- One student turn runs gate → crisis → route → (`answer_from_kb` | `coach` | `feature_tool`) → finish
  (`packages/engine/src/student/graph.ts:1274-1399`).
- For a signed-in turn the branch is chosen by `classifyIntent` (`packages/engine/src/student/classify.ts:273`). It
  is a fixed list of text rules, and its fallback is `search_kb`. No model chooses the branch.
- A signed-in turn already carries up to 12 earlier messages and the student's facts with their source
  (`graph.ts:941`, used at `:1803`). Earlier messages never go to tools (`:1912`).
- The graph state lasts one turn. Nothing in it counts turns.
- A reply is `state`, `message`, `claims`, `sources`, `profileFactsUsed` (`graph.ts:2009`).
- The route node starts the safety screen and finish waits for it, on every branch (`graph.ts:1306`).
- Counsellor cards: the planner skill (`packages/engine/src/cards/nodes.ts:196`), then `verifyCards`
  (`packages/engine/src/cards/verifier.ts:534`). Its script rule allows two sentences per card (`:95`) and has voice
  and directive rules (`:81`, `:83`). Read on 22 Nov: they accept a plain question addressed to the student and
  reject "you should" and first-person advice. Details are in `plan.md`.

## Requirements
| id | requirement | serves | priority |
|---|---|---|---|
| SB-1 | A signed-in turn that states a choice with no reason, or asks a "which" or "should I" question, goes to a new `explore` branch of the student graph. A fixed rule in `classifyIntent` decides this, like every other intent. A plain fact question still goes to `search_kb`. | O1, O7 | must |
| SB-2 | An exploring reply holds exactly one question. Code counts it; the model is not trusted to. | O1 | must |
| SB-3 | When the turn names a choice, and neither the turn, the earlier messages nor the student's facts hold a reason for it, the question asks for the reason. | O1 | must |
| SB-4 | When one option is named, the reply names 3 to 5 nearby options. Code checks the count. An option may carry a reason only when the reason cites a student fact or a knowledge-base source; otherwise the option is named without a factual reason. | O2 | must |
| SB-5 | The question never asks for a fact whose key is among the student's facts, or whose answer is in the earlier messages. Code checks the fact keys. | O3 | must |
| SB-6 | An exploring reply carries at most 2 claims [PROPOSED], and each claim passes the existing claim guard unchanged. | O4, O8 | must |
| SB-7 | When the earlier messages hold the student's reasons for two or more options, the reply sets those reasons side by side, each traced to the student's own message, and asks the student to choose. It names no winner. | O5 | must |
| SB-8 | When the student states a final choice, the reply gives the next step through the existing `navigate_steps` tool and does not explore again. | O6 | should |
| SB-9 | "Just tell me", and a fixed list of Hindi and Hinglish forms of it, skips exploring and goes to `search_kb`. | O7 | must |
| SB-10 | After two exploring replies in a row, the next reply gives what was asked. How the two are counted is an open point (below). | O7 | should |
| SB-11 | If the model call fails or times out, or the code check rejects the draft, the turn falls back to today's `search_kb` answer. The student never sees an unchecked draft. | O8 | must |
| SB-12 | The crisis node, safety screen, claim guard, score limit, sign-in classifier and anonymous route are unchanged. A test proves that an anonymous turn never reaches the `explore` branch. | O8 | must |
| SB-13 | English and Hindi/Hinglish both work. The reply language follows the existing reply-language rule. | O1 to O5 | must |
| SB-14 | The explore call sends nothing that the `kb-answer` call does not already send, through the same provider. | O8 | must |
| SB-15 | One new skill file holds the student wording. The counsellor planner skill is not edited. All other changes are edits in existing files (`classify.ts`, `graph.ts`, and one line in `packages/providers/src/index.ts` that sets which model the new skill uses). | all | must |

## Navigation flow per user type
Empty until Q2 is answered. A flow is written only for a user type Umesh has confirmed.

## Flow → user types map
Empty until Q2 is answered.

## Proof
Every number here is [PROPOSED].
- 20 fixed openings on synthetic test students: 10 English, 10 Hindi/Hinglish. 8 state a choice with no reason, 6 ask
  "which" or "should I", 4 are plain fact questions, 2 say "just tell me".
- Rule checks: one question in every exploring reply (14 of 14); the reason is asked in the 8 choice openings (8 of
  8); 3 to 5 options wherever one option is named; no known fact asked again (0 cases); the 4 fact questions and the
  2 "just tell me" turns never reach `explore`.
- An independent grader, with a short rubric, rates each exploring reply as "helps the student think" or "script or
  fact dump". Pass at 12 of 14.
- One falsification per requirement: the check goes red when the rule is removed.
- B22-S stays `NOT-YET-MEASURED`.

## Out of scope
- The application draft (project O4).
- Exploring for anonymous visitors (Q3 default).
- Any change to the counsellor side panel or its skills.
- How cited answers are found in the knowledge base.
- A new screen or widget change.

## Open points for the plan
Each has a proposal in `plan.md`.
- SB-10: the earlier messages hold only role and text, so an exploring reply is not marked, and ordinary answers
  also end in a follow-up question. The plan proposes a count that errs towards giving the answer.
- Reuse of the counsellor check: answered in the plan. One exported function is reused for the question sentence;
  the counts are a student check.
- Time limit and model for the explore call: 8 s [PROPOSED], the same model role as `kb-answer`.
- The wording of the new contract criterion (Q8): proposed in the plan, sent through `qa/feedback-inbox.md` after
  the gate is answered.

## Seeds
Synthetic only (B13). Three test students: one with no facts, one with a Pathlynks profile and results, one with
student-confirmed interests. The 20 openings are a fixture file named in the plan.
