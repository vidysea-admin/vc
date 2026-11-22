# Spec — sounding-board (DRAFT, 2026-11-22)

**Intent:** `docs/features/sounding-board/intent.md` (draft) · **Plan:** `plan.md` (draft) · **Status:** slice 1 approved for build on Umesh's chat words of 2026-11-22 (the maker's reading; `qa/gates/plan-approved-sounding-board.md`). What waits on gate sounding-board-q5-q9 is not covered.

Status, as of 2026-11-22. Task: T-070.
- Gate `sounding-board-plan` was answered on 2026-11-22 with the recommended defaults. This is the maker's reading of
  Umesh's chat message; he did not name the questions one by one (`qa/gates/sounding-board-plan.md`, section `## Answer`).
  The table below lists the answers this spec is built on.
- Two points sit in the OPEN gate `qa/gates/sounding-board-q5-q9.md`: Q-A and Q-B. Each requirement that depends on
  them says "waits on gate sounding-board-q5-q9".
- The contract criterion exists: B24.10 in `qa/contracts/counselling-engine.md` (commit `0dfd3465`). It is the
  acceptance text for the first slice. This spec points to it and does not restate it.
- The plan approval for slice 1 is `qa/gates/plan-approved-sounding-board.md` (2026-11-22, the maker's reading of Umesh's chat words). No sounding-board product code exists.
- Numbers marked [PROPOSED] are the maker's proposals. Umesh has not decided them.

## Answers this spec is built on
| question | answer | state | if Umesh changes it |
|---|---|---|---|
| Q1 audience | `external-ui` | accepted, maker's reading | the user-type sections below |
| Q2 user types | `undecided-school`, `one-choice-abroad`, `hinglish-first` are confirmed. `anonymous-visitor` and `parent` are parked | accepted, maker's reading | "Navigation flow per user type" |
| Q3 routes | a: signed-in only | accepted, maker's reading | SB-12 is rewritten, and B24.6 plus the sign-in classifier come into scope |
| Q4 Execute | out of this unit | accepted, maker's reading | SB-8 would grow into the application draft |
| Q5 reuse or new | b: one new student skill file; the counsellor skill is not touched | default accepted in the maker's reading; re-asked as Q-B in gate `sounding-board-q5-q9` (OPEN) | SB-15 and unit U3 (see below) |
| Q6 when to explore | choice or "which / should I"; one question; two exploring turns at most; "just tell me" | accepted, maker's reading | SB-1, SB-2, SB-9, SB-10 |
| Q7 proof | 20 fixed openings, rule checks, then an independent grader | accepted, maker's reading | "Proof" below |
| Q8 contract | the checker adds one criterion before the build | done: B24.10, commit `0dfd3465` | none |
| Q9 option names | a: allowed without a source, shown as options and never as facts | default accepted in the maker's reading; re-asked as Q-A in gate `sounding-board-q5-q9` (OPEN) | SB-4 (see below) |

### Waits on gate sounding-board-q5-q9
Until Umesh answers, SB-4 (option names without a source) and SB-15 (the new skill file) are on hold, and so is every
plan unit that depends on them. The gate file gives what happens under each answer.

Q-A, may VC name nearby options that have no knowledge-base source?
- Answer a (yes): option names are starting points to look at, never facts. Nothing factual is said about an option
  unless it has a source. The checker then adds one clause to B24.10 and a one-line note to the P1 non-goal "web or
  training-data answers". That note relaxes the non-goal for option names only, so it needs Umesh's sign-off.
- Answer b (no): each option needs a knowledge-base source. The widen step then depends on the knowledge-base search.
  On the local run of 22 Nov that search led to a sourced answer for 0 of 8 questions.

Q-B, may one new file be created for the student wording?
- Answer a (yes): one new skill file, `skills/student-explore/SKILL.md`.
- Answer b (no): the wording goes into the existing file `packages/engine/src/student/lang.ts`, as a constant.

## What the code gives us (read at `00fe72cf`)
- One student turn runs gate → crisis → route → (`answer_from_kb` | `coach` | `feature_tool`) → finish
  (node names `packages/engine/src/student/graph.ts:1093`; graph wiring `:1274-1399`).
- For a signed-in turn the branch is chosen by `classifyIntent` (`packages/engine/src/student/classify.ts:273`), called
  at `graph.ts:1351`. It is a fixed list of text rules (`INTENT_RULES`, `classify.ts:228`), and its fallback is
  `search_kb` (`classify.ts:280`). No model chooses the branch. The anonymous route uses `classifyQuestion`
  (`classify.ts:60`), which fails closed.
- A signed-in turn already carries up to 12 earlier messages and the student's facts with their source
  (`graph.ts:941`). Earlier messages never go to tools (`:1912`).
- The graph state lasts one turn. Nothing in it counts turns (maker's reading of 22 Nov; not re-verified).
- A reply is `state`, `message`, `claims`, `sources`, `profileFactsUsed` (`graph.ts:2009`).
- The route node starts the safety screen and finish waits for it, on every branch (`graph.ts:1306`).
- Counsellor cards: the planner skill (`packages/engine/src/cards/nodes.ts:196`), then `verifyCards`
  (`packages/engine/src/cards/verifier.ts:534`). Its script rule allows two sentences per card (`:95`) and has voice
  and directive rules (`:81`, `:83`). The maker's reading of 22 Nov, not re-read in the T-070 doc pass: they accept a
  plain question addressed to the student and reject "you should" and first-person advice. Details are in `plan.md`.

## Requirements
The column "B24.10" says which clause of criterion B24.10 (`qa/contracts/counselling-engine.md`, commit `0dfd3465`)
covers the row, read from the criterion's text. "lead-in" is the routing sentence before the numbered clauses; "tail"
is the sentence after them (anonymous never explores, plain fact never explores, owner-held items unchanged, crisis
first). A row that B24.10 does not cover stays here as [PROPOSED].

| id | requirement | serves | priority | B24.10 | first slice and gate |
|---|---|---|---|---|---|
| SB-1 | A signed-in turn that states a choice with no reason, or asks a "which" or "should I" question, goes to a new `explore` branch of the student graph. A fixed rule in `classifyIntent` decides this, like every other intent. A plain fact question still goes to `search_kb`. | O1, O7 | must | lead-in, and tail (a plain fact question never reaches it) | first slice |
| SB-2 | An exploring reply holds exactly one question. Code counts it; the model is not trusted to. | O1 | must | clause (1) | first slice |
| SB-3 | When the turn names a choice, and neither the turn, the earlier messages nor the student's facts hold a reason for it, the question asks for the reason. | O1 | must | clause (2) | first slice |
| SB-4 | When one option is named, the reply names 3 to 5 nearby options. Code checks the count. An option may carry a reason only when the reason cites a student fact or a knowledge-base source; otherwise the option is named without a factual reason. | O2 | must | clause (3) | first slice; the part "option names with no knowledge-base source" waits on gate sounding-board-q5-q9 (Q-A) |
| SB-5 | The question never asks for a fact whose key is among the student's facts, or whose answer is in the earlier messages. Code checks the fact keys. | O3 | must | clause (4) | first slice |
| SB-6 | An exploring reply carries at most 2 claims [PROPOSED], and each claim passes the existing claim guard unchanged. | O4, O8 | must | the claim guard is unchanged: tail. The limit of 2 claims is not in B24.10 | the limit is [PROPOSED] and outside B24.10; plan unit U2 builds it |
| SB-7 | When the earlier messages hold the student's reasons for two or more options, the reply sets those reasons side by side, each traced to the student's own message, and asks the student to choose. It names no winner. | O5 | must | not in B24.10 | [PROPOSED]; not in the first slice (plan slice 2, unit U4) |
| SB-8 | When the student states a final choice, the reply gives the next step through the existing `navigate_steps` tool and does not explore again. | O6 | should | not in B24.10 | [PROPOSED]; not in the first slice (plan slice 2, unit U4) |
| SB-9 | "Just tell me", and a fixed list of Hindi and Hinglish forms of it, skips exploring and goes to `search_kb`. | O7 | must | clause (5) | first slice |
| SB-10 | After two exploring replies in a row, the next reply gives what was asked. How the two are counted is an open point (below). | O7 | should | not in B24.10 | [PROPOSED]; not in the first slice (plan slice 2, unit U4) |
| SB-11 | If the model call fails or times out, or the code check rejects the draft, the turn falls back to today's `search_kb` answer. The student never sees an unchecked draft. | O8 | must | clause (6) | first slice |
| SB-12 | The crisis node, safety screen, claim guard, score limit, sign-in classifier and anonymous route are unchanged. A test proves that an anonymous turn never reaches the `explore` branch. | O8 | must | tail (the unchanged list, anonymous never explores, crisis before explore routing) | first slice |
| SB-13 | English and Hindi/Hinglish both work. The reply language follows the existing reply-language rule. | O1 to O5 | must | the proof clause names fixed openings in English, Hindi and Hinglish; no clause states the reply-language rule | [PROPOSED] as a rule; outside B24.10; plan unit U3 builds it |
| SB-14 | The explore call sends nothing that the `kb-answer` call does not already send, through the same provider. | O8 | must | not in B24.10 | [PROPOSED]; outside B24.10; plan unit U2 builds it |
| SB-15 | One new skill file holds the student wording. The counsellor planner skill is not edited. All other changes are edits in existing files (`classify.ts`, `graph.ts`, and one line in `packages/providers/src/index.ts` that sets which model the new skill uses). | all | must | not in B24.10 | [PROPOSED]; outside B24.10; waits on gate sounding-board-q5-q9 (Q-B). Under Q-B answer b the wording is a constant in `lang.ts` and this row is rewritten |

## Navigation flow per user type
Widget elements are named by their visible label or role, with the line where the element is created in
`apps/widget/src/vc-widget.js` at `integrate/vc-22nov` (written W:line below; the file was read with
`git show integrate/vc-22nov:apps/widget/src/vc-widget.js`).

**Precondition for all three types.** The student is signed in, and the host page has mounted the widget with its
`authenticated` option and a proxy to the student routes. The mount reads `cfg.authenticated` and its `basePath`
(W:453-458). No data attribute sets it (the word appears only at W:453 and in a comment at W:150), so the host page
calls `VCWidget.mount` itself with `data-vc-manual="true"` (W:1277, W:1284). The plain script-tag install sends only
the public route (`TURN_PATH`, W:15, used at W:101). A signed-in turn is a POST to `<basePath>/threads/<id>/turns`
(W:932). No such proxy exists in this repo. Until a host site (Pathlynks or Vidysea) adds one, the sounding board is
reachable through the API only (B24.1, `qa/contracts/counselling-engine.md:476`). The flows below describe the widget
as it will behave once a host adds the proxy.

Elements used (all in the signed-in widget):
- launcher button "Open chat: <title>" (W:479-484; click handler W:1207). The default title is "Career Counsellor" (W:26).
- the chat panel, a dialog named by the title (W:486-490). A signed-in panel shows no welcome card (W:1097, `!auth`).
- footer text "AI assists. The student decides. Not a substitute for a counsellor." (W:17, drawn at W:575-577).
- the conversation log, role `log`, label "Conversation" (W:544-547).
- the message box, a textarea labelled "Your message", placeholder "Type your question" (W:565-569).
- the "Send" button (W:570; it reads "Retry" after a failed turn, W:648).
- the typing indicator with the words "Looking for a sourced answer..." (W:24, W:548-557, set at W:931).
- a reply bubble, class `m bot` (W:623-631, W:681).
- the "Sources" chip row (W:668-671), the claims list with its "Not verified" flag (W:682-698), the "From your
  profile" chip row (W:701-703).
- the header button "What I remember" and its sheet (W:513, W:591-597), and the header button "Past chats" (W:512).
- the error line "Could not get a reply. Your question is kept for Retry." (W:947).

### Flow: undecided-school
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- literacy: not stated
- language: English
- expertise: chat apps; their own Pathlynks report
- scale: not stated
- device: phone
- Patience (gate Q2 table): 2-3 turns. Blocks on: long replies; being handed "the answer".
- Precondition: as above.
- Entry: the chat panel, signed-in, with the conversation log open (reached from the launcher button).
- Goal: find which careers or courses are worth a closer look.

| hop | element | must understand |
|---|---|---|
| 1 | tap the launcher button "Open chat: <title>" (W:479-484, W:1207) | this is the Virtual Counsellor, an AI; the student decides (footer, W:575-577) |
| 2 | type in the message box "Your message" (W:565-569), for example a stated choice such as "I want to study engineering" (example only) | the box is the only way to talk to VC; there are no preset options to tap |
| 3 | tap "Send" (W:570; submit W:1209, signed-in path W:915) | the dots and "Looking for a sourced answer..." (W:24, W:931) mean one reply is coming |
| 4 | read the reply bubble (W:681) | the reply holds one question about why the student chose this, not a fact list (B24.10 clause 1, clause 2) |
| 5 | type the reason in "Your message" and tap "Send" (W:565-570) | the next reply names 3 to 5 nearby options to look at; they are not the answer (B24.10 clause 3) |
| 6 | optional: tap the header button "What I remember" (W:513, sheet W:591-597) | this list is what VC already knows about the student, so VC should not ask it again (B24.10 clause 4) |
| 7 | name the option worth a closer look by typing it in "Your message" and tapping "Send" | no element today to tap an option (see Open points) |

Negative paths:
- The model call fails or times out, or the code check rejects the draft: the reply bubble holds the ordinary search
  answer and the student never sees a draft (B24.10 clause 6). The student sees no error line.
- The whole turn fails: the error line "Could not get a reply. Your question is kept for Retry." appears (W:947) and
  the "Send" button reads "Retry" (W:648).
- The student types "just tell me" in "Your message": the reply bubble holds the direct answer (B24.10 clause 5).
- The student asks a plain fact in "Your message": the reply bubble holds the ordinary answer, and no exploring.

### Flow: one-choice-abroad
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- literacy: not stated
- language: English
- expertise: search engines; university websites
- scale: not stated
- device: laptop
- Patience (gate Q2 table): 3-4 turns. Blocks on: fact dumps; being questioned without getting anything back.
- Precondition: as above. The gate's Q2 row for this type does not say whether the student is signed in. Under Q3
  (signed-in only) the sounding board applies only when they are (Open points).
- Entry: the chat panel, signed-in, with the conversation log open.
- Goal: test whether the named country or course holds, and see what else is near it.

| hop | element | must understand |
|---|---|---|
| 1 | click the launcher button "Open chat: <title>" (W:479-484, W:1207) | this is the Virtual Counsellor, an AI; the student decides (footer, W:575-577) |
| 2 | type the named choice in "Your message" (W:565-569), for example "I want to do my master's in Germany" (example only) | VC takes one choice at a time in this box |
| 3 | click "Send" (W:570, W:915) | one reply is coming (typing indicator, W:548-557) |
| 4 | read the reply bubble (W:681) | the reply holds exactly one question, about why Germany (B24.10 clause 1, clause 2). It also names 3 to 5 nearby options in the same reply (clause 3; OP-2, closed). How option names are produced waits on gate sounding-board-q5-q9 (Q-A) |
| 5 | type the reason in "Your message" and click "Send" | the reply names 3 to 5 nearby options (for example other countries) as starting points; none is the answer (B24.10 clause 3) |
| 6 | read the reply bubble, and the "Sources" chip row (W:668-671) if the reply has one | an option has a reason only when the reason is the student's own fact or a source; a bare name is only a name |
| 7 | type the option to compare in "Your message" and click "Send" | the student compares the options themselves; VC does not pick (comparison and conclude are not in the first slice) |

Negative paths:
- The model call fails or times out, or the code check rejects the draft: the reply bubble holds the ordinary search
  answer (B24.10 clause 6). The student sees no draft and no error line.
- The student types "just tell me" or "just give me the answer" in "Your message": the reply bubble holds the direct
  answer (B24.10 clause 5).
- The whole turn fails: the error line (W:947) and the "Retry" button (W:648).

### Flow: hinglish-first
- Confirmed: Umesh 2026-11-22 (gate sounding-board-plan, defaults; maker's reading)
- literacy: not stated
- language: Hindi or Hinglish (they type it)
- expertise: WhatsApp-style chat
- scale: not stated
- device: phone
- Patience (gate Q2 table): 2-3 turns. Blocks on: English-only replies; formal Hindi.
- Precondition: as above. The gate's Q2 row for this type does not say whether the student is signed in. Under Q3
  the sounding board applies only when they are (Open points).
- Entry: the chat panel, signed-in, with the conversation log open.
- Goal: the same as the other types, in their own language.

| hop | element | must understand |
|---|---|---|
| 1 | tap the launcher button "Open chat: <title>" (W:479-484, W:1207) | this is the Virtual Counsellor, an AI; the student decides (footer, W:575-577; the labels and the footer are English) |
| 2 | type a stated choice in Hinglish in "Your message" (W:565-569), for example "mujhe UK mein padhna hai" (example only) | the box takes Hindi or Hinglish text |
| 3 | tap "Send" (W:570, W:915) | one reply is coming (typing indicator, W:548-557) |
| 4 | read the reply bubble (W:681) | the reply is in the student's language by the existing reply-language rule (SB-13), and holds one question about why (B24.10 clause 1, clause 2) |
| 5 | type the reason in Hinglish and tap "Send" | the next reply names 3 to 5 nearby options as starting points (B24.10 clause 3) |
| 6 | type "bas bata do" in "Your message" and tap "Send" | the reply bubble holds the direct answer; the Hindi and Hinglish forms come from a fixed list in code (B24.10 clause 5) |

Negative paths:
- The model call fails or times out, or the code check rejects the draft: the reply bubble holds the ordinary search
  answer by the existing reply-language rule (B24.10 clause 6).
- The student types a Hinglish "just tell me" form that is not on the fixed list: it is treated as an ordinary
  turn. Whether that is a defect is for the proof run to show (not verified).
- The whole turn fails: the error line (W:947) and the "Retry" button (W:648), both in English.

## Flow → user types map
Rows are the flows this unit has. "yes" means the type's flow above uses it.

| flow | undecided-school | one-choice-abroad | hinglish-first |
|---|---|---|---|
| ask the reason (SB-1 to SB-3) | yes (hops 2-4) | yes (hops 2-4) | yes (hops 2-4) |
| name nearby options (SB-4; waits on gate sounding-board-q5-q9, Q-A) | yes (hop 5) | yes (hop 5) | yes (hop 5) |
| "just tell me" (SB-9) | yes (negative path) | yes (negative path) | yes (hop 6) |
| fallback to the search answer (SB-11) | yes (negative path) | yes (negative path) | yes (negative path) |
| a plain fact question goes to the search answer (SB-1) | yes (negative path) | not written | not written |
| compare reasons side by side (SB-7), outside the first slice | not written | not written | not written |
| next step through `navigate_steps` (SB-8), outside the first slice | not written | not written | not written |
| two-turn limit (SB-10), outside the first slice | not written | not written | not written |

## Proof
- The first slice is proved as the proof clause of B24.10 says (`qa/contracts/counselling-engine.md`, the end of B24.10):
  plumbing proof with a mock provider, per B24.9. The criterion sets what must be shown. This spec does not restate it.
- Model behaviour is NOT-YET-MEASURED. That the real replies help the student think, and how often the code check
  rejects a real draft, needs a REAL run under `qa/gates/g-real.md` and an independent grader. B24.10 sets no pass
  line. B22-S stays NOT-YET-MEASURED.
- Everything below is [PROPOSED] and is not in B24.10. It is the maker's design for that later run.
  - 20 fixed openings on synthetic test students: 10 English, 10 Hindi/Hinglish. 8 state a choice with no reason, 6
    ask "which" or "should I", 4 are plain fact questions, 2 say "just tell me".
  - Rule checks: one question in every exploring reply (14 of 14); the reason is asked in the 8 choice openings (8 of
    8); 3 to 5 options wherever one option is named; no known fact asked again (0 cases); the 4 fact questions and
    the 2 "just tell me" turns never reach `explore`.
  - An independent grader, with a short rubric, rates each exploring reply as "helps the student think" or "script or
    fact dump". Pass at 12 of 14.
  - One falsification per requirement: the check goes red when the rule is removed.

## Out of scope
- The application draft (project O4).
- Exploring for anonymous visitors (Q3 answer a).
- Any change to the counsellor side panel or its skills.
- How cited answers are found in the knowledge base.
- A new screen or widget change.
- Compare, hand-over and the two-turn limit (SB-7, SB-8, SB-10) in the first slice. They stay in this spec as
  [PROPOSED].

## Open points
- OP-1, SB-10 (open, not in the first slice): the earlier messages hold only role and text, so an exploring reply is
  not marked, and ordinary answers also end in a follow-up question. A count of exploring replies would over-trigger,
  so the plan proposes a count that errs towards giving the answer.
- OP-2, one reply or two (closed 2026-11-22): B24.10 clause (2) asks for the reason when none is known, and clause (3) asks for 3 to 5
  options when one option is named. A stated choice with no reason meets both conditions in one turn. So one
  reply names 3 to 5 nearby options and its one question asks for the reason. The contract decides this, and the
  plan's design was changed to match (`plan.md`, Design in one view). `one-choice-abroad` is never answered with a bare question.
- OP-3, no element today to tap an option: the options are text in the reply bubble. The student answers by typing.
  A tappable option needs a widget change, which is out of scope.
- OP-4, the words beside the typing dots read "Looking for a sourced answer..." for every signed-in turn (W:931,
  W:24). An exploring reply in the first slice carries no source. The wording is a widget text change, which is out of
  scope.
- OP-5, no host proxy: no proxy to the student routes exists in this repo, so there is no signed-in widget run
  to walk today (see the precondition above).
- OP-6, signed-in state of two types: the gate's Q2 rows for `one-choice-abroad` and `hinglish-first` do not say the
  student is signed in. Q3 limits the feature to signed-in students.
- OP-7, time limit and model for the explore call: 8 s [PROPOSED], the same model role as `kb-answer`.
- Reuse of the counsellor check: answered in the plan. One exported function is reused for the question sentence;
  the counts are a student check.
- The contract wording: closed. It is B24.10 (commit `0dfd3465`). What B24.10 leaves out is listed in `plan.md`.

## Seeds
Synthetic only (B13). Three test students: one with no facts, one with a Pathlynks profile and results, one with
student-confirmed interests. The 20 openings are a fixture file named in the plan.
