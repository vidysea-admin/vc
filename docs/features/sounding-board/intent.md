# Intent — sounding-board (DRAFT, 2026-11-22)

**Originator:** CEO (north star) + Umesh (step 3 of the project plan, approved 21 Nov 2026; that approval is not a plan approval for this feature) · **Date:** 2026-11-22 · **Status:** slice 1 approved for build on Umesh's chat words of 2026-11-22 (the maker's reading; `qa/gates/plan-approved-sounding-board.md`). The approval covers all of slice 1 (U1, U2 and U3).

Status, as of 2026-11-22. Task: T-070.
- Gate `sounding-board-plan` was answered on 2026-11-22 with the recommended defaults. This is the maker's reading of
  Umesh's chat message; he did not name the questions one by one. His words and the reading are in
  `qa/gates/sounding-board-plan.md`, section `## Answer`.
- Two points were re-opened by the contract checker and answered in gate `qa/gates/sounding-board-q5-q9.md` on
  2026-11-22: Q-A a (VC may name nearby options that have no knowledge-base source) and Q-B a (one new skill file,
  `skills/student-explore/SKILL.md`, for the student wording). This is the maker's reading of Umesh's chat reply
  "hnn for both"; the gate file says so.
- The acceptance text for the first slice is criterion B24.10 in `qa/contracts/counselling-engine.md`, as amended on 2026-11-22
  (see the contract's amendment log). This file points to it and does not restate it.
- The plan approval for slice 1 is `qa/gates/plan-approved-sounding-board.md` (2026-11-22, the maker's reading of
  Umesh's chat words). It covers U1, U2 and U3. A spec (`spec.md`) and a plan (`plan.md`) exist. No sounding-board
  product code exists.

Sources: `docs/intent.md` (project O1, O4, O8), `qa/contracts/counselling-engine.md` (B1, B18, B24), and the code read
at `00fe72cf` (this worktree's head) on 2026-11-22. The CEO's north star is cited by reference (Google Doc "Virtual
Counsellor", North star tab). It is not copied here.

Audience: `external-ui` (gate Q1, in the maker's reading of the answer). Students use VC through the widget on
Pathlynks and Vidysea pages.

## Problem
The first outcome of this project is Explore → Conclude → Execute, with the human deciding (project O1). Today that
behaviour exists only on the counsellor side. The student chat answers the question it is given and stops there.

What the code shows at `00fe72cf`:
- The student graph's answering calls run under five prompt names. Two are skill files, `vc-capabilities` and
  `kb-answer` (`packages/engine/src/student/graph.ts:679-680`). Three are constants inside the code, `lang-detect`,
  `kb-query-rewrite` and `kb-general-guidance` (`packages/engine/src/student/lang.ts:430, 512, 557`). Two other prompts
  sit beside them: the safety screen skill `concern-classifier` (`graph.ts:1246`) and a follow-up resolver
  `student-public-followup` (`graph.ts:1910`). None of the seven asks why, offers nearby options or helps the student
  decide.
- The nearest thing on the student side is the coach branch (`graph.ts:2018`). For "write my SOP for me" it
  replies with questions, not a draft. It covers documents only, not the choice of a country, course or career.
- The machinery for this already exists on the counsellor side. `packages/engine/src/cards/nodes.ts:196` loads the
  `exploration-planner` skill, which proposes cards of type `clarify`, `widen`, `challenge`, `compare` and `evidence`.
  A code check (`verifyCards`, `packages/engine/src/cards/verifier.ts:534`) then drops any card that is script-like
  (B1), uncited (B2) or about something already known (B18). These cards are prompts for the counsellor's side
  panel. They are not replies to a student.
- `skills/` also holds one file per card type (`widen-card`, `challenge-card`, `compare-card`, `clarify-card`). A name
  search of `packages/`, `apps/` and `mcp/` (`.ts`, `.tsx`, `.js`, `.json`) finds only a test, `packages/engine/tests/loader.test.ts`,
  that names them.
- The student route has explore wording in two places, both fixed text: the Pathlynks results reply ("starting
  points to explore, not a verdict", `graph.ts:367` and `:421`) and one closing line after a ranked list
  (`graph.ts:1807-1808`). Neither changes with what the student said.
- "Next step" on the student route comes from a fixed table for the progress summary (`graph.ts:542-610`).
- The anonymous route answers generic knowledge questions only (B24.6), and its classifier fails closed. Measured on
  a local run on 21 Nov (not re-run in the T-070 doc pass): "How should I choose between engineering and medicine"
  returned `sign_in_required` in under 1 s. So a visitor who is not signed in cannot explore at all.
- Execute (the 15-minute application draft, project O4) is P2 and draft-only. No application-draft product code is
  named in this branch's file names (a name search of 22 Nov; not re-run).

Not measured: how the signed-in classifier routes a statement of intent such as "I want to study in the UK". Read
in part on 22 Nov: the first half of each skill file, the skill loads in `cards/nodes.ts`, B24.6 and B24.8, and the
script rules of `verifier.ts` (`:72-111`, `:470-501`; what they accept is in `plan.md`; those two ranges were not
re-read in the T-070 doc pass). Not read: the rest of `verifier.ts`, `cards/schemas.ts`, and B24.2 to B24.5, B24.7 and
B24.9 beyond their headings.

## Proposed outcome
Each outcome below is written so that it can be observed in a reply. B24.10 is the acceptance text for the first
slice. O5 (conclude) and O6 (hand over) are not in B24.10 and not in the first slice (plan slice 2).

- **O1: why first.** When a student states a choice (a country, a course, a career, a college) and gives no reason,
  the reply asks one question about the reason before it gives facts. One question per turn.
- **O2: widen.** When the student has named one option, VC names 3 to 5 nearby options. Each has one line that says
  why it is near, and that line traces to the student's own facts or to a cited source. No option is presented as
  the answer. An option name needs no knowledge-base source: it is an option to look at, never a fact (gate q5-q9, Q-A a). Nothing factual is said about an option without a source.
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
  persistence on the anonymous route behave as they do today.

## Affected users and systems

### User types
Three types are confirmed. Each carries the line `Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)`.
The values below come from the gate's Q2 table. The click-level flow per type is in `spec.md`.

**undecided-school**
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- Who: Class 11-12 student, signed in on Pathlynks, has assessment results, English, phone.
- Goal: find which careers or courses are worth a closer look.
- Blocks on: long replies; being handed "the answer".
- Patience: 2-3 turns.
- Already knows: chat apps; their own Pathlynks report.

**one-choice-abroad**
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- Who: Class 12 or first-year student on Vidysea who has already named one country or course, English, laptop.
- Goal: test whether that choice holds, and see what else is near it.
- Blocks on: fact dumps; being questioned without getting anything back.
- Patience: 3-4 turns.
- Already knows: search engines; university websites.

**hinglish-first**
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- Who: student who types Hindi or Hinglish, phone.
- Goal: the same as the types above, in their own language.
- Blocks on: English-only replies; formal Hindi.
- Patience: 2-3 turns.
- Already knows: WhatsApp-style chat.

**Parked** (no flow is written for them):
- `anonymous-visitor` (not signed in, on a public or partner page): parked because it depends on Q3, and Q3 was
  answered "signed-in only".
- `parent` (a parent typing for their child): parked because no parent flow is specified anywhere in the repo today.

### Systems
- `packages/engine/src/student/` (`graph.ts`, `classify.ts`, `lang.ts`): the student turn graph.
- `packages/engine/src/cards/` (`nodes.ts`, `verifier.ts`) and `skills/exploration-planner`: the counsellor cards
  path. It is not edited. One exported check function from it is reused (see `plan.md`).
- `skills/student-explore/SKILL.md`: the one new skill file for the student wording (gate q5-q9, Q-B a). No other
  new file.
- `mcp/pathlynks/src/port.ts`: what is known about a signed-in student.
- `apps/api` chat routes and `apps/widget`, which shows the reply.
- Not touched by the maker: `qa/contracts/` (the checker owns it), `D:\KnowledgeBase`, the Vidysea and Pathlynks
  site repos.

## Constraints
- No script (B1). The questions come from what the student said and what is known about them. A fixed list of
  questions counts as a script.
- Student data never goes to an external service without per-use approval. D-122 covers the local demo only.
- Routes: signed-in only. The anonymous route keeps no text and no thread (B24.6), so it has no memory of earlier
  turns and does not explore. In the widget, a signed-in turn works only where the host page mounts the widget with
  its `authenticated` option and supplies a proxy to the student routes. No such proxy exists in this repo, so until a
  host site (Pathlynks or Vidysea) adds one, the sounding board is reachable through the API only. The widget lines
  are in `spec.md`.
- The score limit, the claim guard and the sign-in classifier are owner decisions. This feature changes none of them.
- Tested languages are English and Hindi/Hinglish (B24.1).
- Edit existing files in place. A new product file needs Umesh's say-so. He gave it for one file only,
  `skills/student-explore/SKILL.md` (gate q5-q9, Q-B a). Any other new file comes back to him first.
- Each exploring turn costs at least one more model call. The spec sets the budget.
- B22-S (student answers judged against counsellors) is `NOT-YET-MEASURED`. This feature cannot claim "as good as a
  counsellor".

## Non-goals
- The application draft itself (project O4, P2). Execute is out of this unit (gate Q4, answered "no" in the maker's
  reading).
- Auto-clicking or submitting for the student.
- A change to how cited answers are found in the knowledge base (a separate unit).
- A new screen. The reply is shown in the existing widget.

## Gate record
All in `qa/gates/sounding-board-plan.md` (answered 2026-11-22, defaults, maker's reading) unless stated.
- [x] Q1 audience: `external-ui`
- [x] Q2 user types: the first three; `anonymous-visitor` and `parent` parked
- [x] Q3 routes: signed-in only
- [x] Q4 Execute: out of this unit
- [x] Q5 reuse or new: one new student skill file. Re-asked as Q-B and answered a in `qa/gates/sounding-board-q5-q9.md` (2026-11-22)
- [x] Q6 when VC explores and when it just answers: as recommended
- [x] Q7 how "it is a sounding board" is proved: as recommended
- [x] Q8 a new contract criterion before the build: written by the checker as B24.10, as amended on 2026-11-22 (see the contract's amendment log)
- [x] Q9 nearby options named without a source: allowed, as starting points and never as facts. Re-asked as Q-A and answered a in `qa/gates/sounding-board-q5-q9.md` (2026-11-22)
- [x] Q-A and Q-B: answered a and a on 2026-11-22. No gate question is open
