# Intent — sounding-board (DRAFT for Umesh, 2026-11-22)

**Originator:** CEO (north star) + Umesh (plan step 3, approved 21 Nov 2026) · **Date:** 2026-11-22 · **Status:** draft

Not approved. A draft spec (`spec.md`) and a draft plan (`plan.md`) exist, written on the gate's recommended
defaults. No code exists.
The open questions are in `qa/gates/sounding-board-plan.md`, and only Umesh answers them. Task: T-070.

Sources: `docs/intent.md` (project O1, O4, O8), `qa/contracts/counselling-engine.md` (B1, B18, B24), and the code
read at `da97efbb`. The CEO's north star is cited by reference (Google Doc "Virtual Counsellor", North star tab). It
is not copied here.

Audience: not confirmed (proposed in the gate, Q1).

## Problem
The first outcome of this project is Explore → Conclude → Execute, with the human deciding (project O1). Today that
behaviour exists only on the counsellor side. The student chat answers the question it is given and stops there.

What the code shows at `da97efbb`:
- The student graph makes its model calls under five prompt names. Two are skill files, `vc-capabilities` and
  `kb-answer` (`packages/engine/src/student/graph.ts:679-680`). Three are constants inside the code, `lang-detect`,
  `kb-query-rewrite` and `kb-general-guidance` (`packages/engine/src/student/lang.ts:430, 512, 557`). None of them
  asks why, offers nearby options or helps the student decide.
- The nearest thing on the student side is the coach branch (`graph.ts:2018`). For "write my SOP for me" it
  replies with questions, not a draft. It covers documents only, not the choice of a country, course or career.
- The machinery for this already exists on the counsellor side. `packages/engine/src/cards/nodes.ts:196` loads the
  `exploration-planner` skill, which proposes cards of type `clarify`, `widen`, `challenge`, `compare` and `evidence`.
  A code check (`verifyCards`, `packages/engine/src/cards/verifier.ts:534`) then drops any card that is script-like
  (B1), uncited (B2) or about something already known (B18). These cards are prompts for the counsellor's side
  panel. They are not replies to a student.
- `skills/` also holds one file per card type (`widen-card`, `challenge-card`, `compare-card`, `clarify-card`). A name
  search finds no non-test file under `packages/`, `apps/` or `mcp/` that names them.
- The student route has explore wording in two places, both fixed text: the Pathlynks results reply ("starting
  points to explore, not a verdict", `graph.ts:367-371` and `:421`) and one closing line after a ranked list
  (`graph.ts:1807-1808`). Neither changes with what the student said.
- "Next step" on the student route comes from a fixed table for the progress summary (`graph.ts:542-610`).
- The anonymous route answers generic knowledge questions only (B24.6), and its classifier fails closed. Measured on
  a local run on 21 Nov: "How should I choose between engineering and medicine" returned `sign_in_required` in under
  1 s. So a visitor who is not signed in cannot explore at all.
- Execute (the 15-minute application draft, project O4) is P2 and draft-only. A file-name search on this branch finds
  no application-draft product code.

Not measured: how the signed-in classifier routes a statement of intent such as "I want to study in the UK". Read
in part: the first half of each skill file, the skill loads in `cards/nodes.ts`, B24.6 and B24.8, and the script
rules of `verifier.ts` (`:72-111`, `:470-501`; what they accept is in `plan.md`). Not read: the rest of
`verifier.ts`, `cards/schemas.ts`, and B24.2 to B24.5, B24.7 and B24.9 beyond their headings.

## Proposed outcome
Each outcome below is a proposal and is written so that it can be observed in a reply.

- **O1: why first.** When a student states a choice (a country, a course, a career, a college) and gives no reason,
  the reply asks one question about the reason before it gives facts. One question per turn.
- **O2: widen.** When the student has named one option, VC names 3 to 5 nearby options. Each has one line that says
  why it is near, and that line traces to the student's own facts or to a cited source. No option is presented as
  the answer.
- **O3: skip what is known.** VC never asks for a fact that the student's record or this conversation already holds
  (project O8, B18). "Known" means the two sources B24.8 allows: the profile Pathlynks supplies, and facts the
  student has confirmed in chat. For a signed-in student the "why" question uses what is known.
- **O4: no fact dump.** While the student is still deciding, VC does not open with facts the student can find alone
  (dates, fees, lists). Facts come when the student asks for them, or when they separate the options.
- **O5: conclude.** After the options are compared, VC sets the student's own reasons side by side and asks the
  student to choose. VC never chooses, and it shows the reasons behind anything it suggests.
- **O6: hand over.** After the student chooses, VC names the next step and points to the existing tool for it (the
  tool-first steps). The student does the action. VC never submits anything.
- **O7: a way out.** A student who says "just tell me" gets the direct answer. Exploring never blocks a plain
  question.
- **O8: same safety.** Crisis handling, the claim guard, the score limit, the sign-in classifier and zero
  persistence on the anonymous route behave as they do today, unless a gate answer changes one.

## Affected users and systems

### User types
None confirmed yet. Proposed rows are in the gate (Q2). A row enters this file only after Umesh confirms it.

### Systems
- `packages/engine/src/student/` (`graph.ts`, `classify.ts`, `lang.ts`): the student turn graph.
- `skills/exploration-planner` and `packages/engine/src/cards/` (`nodes.ts`, `verifier.ts`): the counsellor cards
  path, a candidate for reuse (gate Q5).
- `mcp/pathlynks/src/port.ts`: what is known about a signed-in student.
- `apps/api` chat routes and `apps/widget`, which shows the reply.
- Not touched by the maker: `qa/contracts/` (the checker owns it), `D:\KnowledgeBase`, the Vidysea and Pathlynks
  site repos.

## Constraints
- No script (B1). The questions come from what the student said and what is known about them. A fixed list of
  questions counts as a script.
- Student data never goes to an external service without per-use approval. D-122 covers the local demo only.
- The anonymous route keeps no text and no thread (B24.6), so it has no memory of earlier turns.
- The score limit, the claim guard and the sign-in classifier are owner decisions. This feature changes none of
  them without a gate answer.
- Tested languages are English and Hindi/Hinglish (B24.1).
- Edit existing files in place. A new product file needs Umesh's say-so.
- Each exploring turn costs at least one more model call. The spec sets the budget.
- B22-S (student answers judged against counsellors) is `NOT-YET-MEASURED`. This feature cannot claim "as good as a
  counsellor".

## Non-goals
- The application draft itself (project O4, P2).
- Auto-clicking or submitting for the student.
- A change to how cited answers are found in the knowledge base (a separate unit).
- A new screen. The reply is shown in the existing widget.

## Open questions
Each is asked once in `qa/gates/sounding-board-plan.md` with a recommended default.
- [ ] Q1 audience class
- [ ] Q2 user types (accept, edit or reject each proposed row)
- [ ] Q3 which routes: signed-in only, or anonymous too
- [ ] Q4 Execute in or out of this unit
- [ ] Q5 a second mode in the counsellor skill, or one new student skill file
- [ ] Q6 when VC explores and when it just answers
- [ ] Q7 how "it is a sounding board" is proved
- [ ] Q8 a new contract criterion before the build
- [ ] Q9 nearby options named without a source
