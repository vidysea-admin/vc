# Plan — sounding-board (DRAFT, 2026-11-22)

**Spec:** `./spec.md` (draft) · **Intent:** `./intent.md` (draft) · **Status:** slice 1 approved for build on Umesh's chat words of 2026-11-22 (the maker's reading; `qa/gates/plan-approved-sounding-board.md`). What waits on gate sounding-board-q5-q9 is not covered.

Status, as of 2026-11-22. Task: T-070. Code read at `00fe72cf` (this worktree's head).
- Gate `sounding-board-plan` was answered on 2026-11-22 with the recommended defaults. This is the maker's reading of
  Umesh's chat message; he did not name the questions one by one (`qa/gates/sounding-board-plan.md`, section
  `## Answer`).
- Two points are in the OPEN gate `qa/gates/sounding-board-q5-q9.md`: Q-A (option names without a knowledge-base
  source) and Q-B (one new skill file for the student wording). Every unit that depends on them says "waits on gate
  sounding-board-q5-q9".
- The contract criterion exists: B24.10 in `qa/contracts/counselling-engine.md` (commit `0dfd3465`), the acceptance
  text for the first slice.
- The plan approval for slice 1 is `qa/gates/plan-approved-sounding-board.md` (written 2026-11-22; the maker's reading of Umesh's chat words; he has not read this plan line by line). It does not cover what waits on gate sounding-board-q5-q9. No sounding-board product code exists. Every number marked
  [PROPOSED] is the maker's proposal.

Edit in place: every unit names an existing file and function. The only new product file is one skill file, and
only if Umesh answers Q-B with "yes, one new skill file" in gate `sounding-board-q5-q9`. Builders do not touch
`.claude/**`, `docs/DECISIONS.md`, `qa/contracts/**`, `ARCHITECTURE.md`, `packages/engine/src/cards/**` or
`skills/exploration-planner/`.

## Gates before any code
| Gate | What | Owner | State |
|---|---|---|---|
| G1 | Answers to Q1 to Q9 in `qa/gates/sounding-board-plan.md` | Umesh | answered 2026-11-22, defaults, maker's reading (section `## Answer` of that gate file) |
| G1b | Q-A and Q-B in `qa/gates/sounding-board-q5-q9.md` | Umesh | OPEN. Opened 2026-11-22. U2's option part and U3 wait on it |
| G2 | Confirmed user types written into `intent.md` and the spec's flows | maker | done in the T-070 doc pass: three types confirmed, two parked |
| G3 | One new acceptance criterion in `qa/contracts/` | checker | done: B24.10, commit `0dfd3465` |
| G4 | Plan approval for this feature | maker | written 2026-11-22: `qa/gates/plan-approved-sounding-board.md`. Slice 1 only, on Umesh's chat words (the maker's reading). It does not cover U3 or the option part of U2 (G1b) |
| G5 | Sub-agents can be dispatched | session | dispatch works: this doc pass was run by a dispatched agent. A review agent and a checker still have to run before any PASS (not verified for those two) |

## What the code gives us (added to the spec's list)
- Branch choice: `classifyIntent` (`packages/engine/src/student/classify.ts:273`) walks `INTENT_RULES` (`:228`), called
  at `packages/engine/src/student/graph.ts:1351`. The route edge (`graph.ts:1391-1393`) sends `search_kb` to the answer
  node, `coach_draft_feedback` to the coach node, and every other tool to the tool node. The anonymous route uses
  `classifyQuestion` (`classify.ts:60`).
- Each student tool has a registry row with an `anonymous` flag (`graph.ts:676` is the coach row,
  `anonymous: false`). Fixed tool messages are in `TOOL_MESSAGES` (`graph.ts:181`).
- The nearest existing pattern is the coach branch. For "write my SOP for me", `coach()` (`graph.ts:2018`) calls
  the model with the `vc-capabilities` skill and returns a reply plus up to 6 questions (`CoachOutputSchema`,
  `:1051`), with no claims.
- The answer call (`graph.ts:1957-1978`) is `deps.provider.generate({ skillName, skillPrompt, outputSchema, input })`
  with `...memoryData(input)` (`:943`, memory only for a signed-in turn), then `guardClaims` (`:1971`).
- Skill files the student graph loads: `vc-capabilities`, `kb-answer` (`graph.ts:1127`, `:1129`) and
  `concern-classifier` (`:1246`). Three more prompts are constants inside `lang.ts` (`lang-detect`,
  `kb-query-rewrite`, `kb-general-guidance`), and `student-public-followup` is inline in `graph.ts:1910`.
- Model per skill: `ROLE_SKILLS` (`packages/providers/src/index.ts:324-328`). A skill name not listed there runs
  on the base provider. The constant `kb-general-guidance` is listed there (`:326`), so a constant in `lang.ts` still
  has an entry.
- `packages/engine/tests/loader.test.ts` holds the expected list of skill folders.
- Time limits: general guidance uses 20 s (`lang.ts:558`), cut to what is left of the turn (`graph.ts:1815`). The
  answer call shows no time limit of its own in the lines read.
- `apps/api/src/chat.ts` reads the chosen tool only to special-case `rank_options` (`:1070`).

## Answered: how much of the counsellor check is reused
The maker's reading of 22 Nov. Only the exported name and line below were re-checked in the T-070 doc pass
(`verifier.ts:477`, `:81`, `:83`, `:95`); the behaviour is not re-read.

`liveScriptReason(prompt, type)` is exported from `packages/engine/src/cards/verifier.ts:477`.
- It rejects: "you should / you must / make sure you / go for it / just apply" (`:83`); first-person advice such
  as "I", "me", "my advice", "we recommend" (`:81`); an opening greeting; a line to recite in Hinglish or
  Devanagari; a statement with a "?" added; more than two sentences (`:95`); text longer than a card.
- It accepts a plain question addressed to the student, for example "What draws you to the UK?".
- Reused: the one question sentence of an exploring reply goes through `liveScriptReason(question, "clarify")`.
  `verifier.ts` is not edited.
- Not reused: `verifyCards` (`:534`). Its inputs are counsellor-shaped (session, candidate cards, check-ins,
  evidence index), and its two-sentence limit cannot hold a reply with 3 to 5 options. The counts are a student
  check in `graph.ts`.
- Not read: `INSTRUCTION_TO_COUNSELLOR`, `isImperativeMood`, `isInterrogativeForm`, `isDevanagariRecital`, the card
  length limit, and the `CardSchema` rule behind the last step. See risk R2.

## Design in one view
The model returns parts, and code builds the reply. Proposed output (beside `CoachOutputSchema`):

| part | rule checked in code |
|---|---|
| `move` | one of `ask_why`, `widen`, `conclude` |
| `question` | exactly one sentence ending in "?", passes `liveScriptReason` |
| `options` (0 to 5) | When the student's turn names one option, 3 to 5 are required, whatever the move (B24.10 clause 3). When the turn names no option, 0 to 5 are allowed. Each has a name and an optional reason. A reason must name a fact key that is in the student's facts, otherwise the reason is dropped and the name stays. **Waits on gate sounding-board-q5-q9 (Q-A):** how option names are produced is the point Q-A decides |
| `reasons` (`conclude` only) | each points to one of the student's own earlier messages by position; a position that does not exist rejects the draft. No "best" or "recommended" field exists. `conclude` is outside B24.10 and not in the first slice |
| `askedFactKeys` | any key already in the student's facts rejects the draft (SB-5) |

- A "?" anywhere outside `question` rejects the draft, so the count of questions is decided by code (SB-2).
- A stated choice with no reason meets B24.10 clauses (2) and (3) in the same turn. That reply names 3 to 5 nearby
  options and its one question asks for the reason, so a student is never answered with a bare question.
- How code knows the case [PROPOSED, the builder's first design step]: the rule that matched in `classifyIntent`
  (the stated-choice rule or the "which / should I" rule) is passed to `explore()`. A reason counts as known only
  when a fixed list of reason words (for example because, so that, kyunki, isliye, taaki) matches the turn or an
  earlier student message. The builder names which fact keys count as a reason after reading the fact keys in use;
  if none do, facts never count as a reason. When no reason is known, a draft whose `move` is not `ask_why` is
  rejected.
- Under Q-A answer a (yes), slice 1 sends no knowledge-base evidence and returns no claims, so nothing uncited can be
  stated as a fact and the explore call sends less than the answer call (SB-6, SB-14). Reasons cited from the
  knowledge base are a later slice with the existing claim guard. Under Q-A answer b (no), each option needs a
  knowledge-base source, and this bullet and the `options` row are redone.
- A rejected draft, an error or a timeout falls through to today's answer branch (SB-11).
- Time limit 8 s [PROPOSED], cut to what is left of the turn, the same way as general guidance. Model: the
  `answer` role, same as `kb-answer`.

## Work units (order and files)
`graph.ts` is one file with one owner, so U1 → U2 → U3 run in sequence. Tests first in every unit. Spec ids are the
requirement ids in `spec.md`.

| Unit | Spec | Gate state | Edit in place | Tests (extend) |
|---|---|---|---|---|
| U1 classify | SB-1, SB-9, SB-12 | does not wait | `classify.ts`: add `explore` to `StudentIntentTool` (`:111-146`). In `classifyIntent` (`:273`) check the "just tell me" list first (English, Hindi, Hinglish) and return `search_kb`. Add two rules at the end of `INTENT_RULES` (`:228`), so that every existing intent still wins: a stated choice with no reason, and "which / should I". `classifyQuestion` (`:60`) is not touched | `packages/engine/tests/student-classify.test.ts`: the 20 openings as a table (14 to `explore`, 4 facts and 2 "just tell me" to `search_kb`); every existing example routes as before; hostile rows such as "should I delete my data" (stays `data_erasure`) and "which page shows my saved careers" (stays `navigate_steps`) |
| U2 graph | SB-2 to SB-5, SB-6, SB-11 to SB-14 | the code checks (one question, fact keys, fallback, anonymous never explores) do not wait. The `options` schema part and its check, and the `loadSkill` line, wait on gate sounding-board-q5-q9 (Q-A, Q-B) | `graph.ts`: registry row for `explore` with `anonymous: false` (beside `:676`); `explore` added to the excluded names of `TOOL_MESSAGES` (`:181`); the output schema beside `:1051`; a function `explore()` beside `coach()` (`:2018`) with the checks above; its node and one more arm on the route edge (`:1391-1393`); one `loadSkill` line beside `:1129` (only under Q-B answer a) | `packages/engine/tests/student-graph.test.ts`; `student-fixtures.ts` (`studentProvider` gains an `explore` response; the 20 openings and three synthetic students live here, so no new fixture file) |
| U3 skill | SB-13, SB-15 | waits on gate sounding-board-q5-q9 (Q-B; the option wording also Q-A) | Under Q-B answer a: new file `skills/student-explore/SKILL.md`, and `packages/providers/src/index.ts:326`: add the name to the `answer` role. Under Q-B answer b: the wording is a constant in `packages/engine/src/student/lang.ts`, no new file, and the `index.ts:326` entry stays [PROPOSED] | `packages/engine/tests/loader.test.ts` (expected list; only under Q-B answer a); `packages/providers/tests/index.test.ts` |
| U4 conclude and limits | SB-7, SB-8, SB-10 | outside B24.10; not in the first slice (slice 2) | `graph.ts` `explore()`: the `conclude` move; a stated final choice hands over to the existing `navigate_steps` path; the two-turn limit | `student-graph.test.ts` |
| U5 proof | Proof | needs the U3 wording, and a REAL run under `qa/gates/g-real.md` | A live run of the 20 openings on the three synthetic students through the signed-in route, then the independent grader with a rubric file in `docs/features/sounding-board/`. If an eval file is needed under `packages/engine/evals/`, it is named and asked for first | counts as in the spec's Proof section |

First test of U2 (decides R2): a table of 12 question sentences, 6 English and 6 Hinglish, through
`liveScriptReason`. If it rejects ordinary Hinglish questions, the fallback is to export the two rule constants
from `verifier.ts` (the word `export` twice, no behaviour change) and check the question in `graph.ts`. Approving
this plan approves that fallback.

Not read, so the builder reads it before U2: `packages/engine/tests/capability-manifest.test.ts`. If it requires
every registry tool to be named in `skills/vc-capabilities/SKILL.md`, that file gets one line.

SB-10 is out of the first slice (U4). Why it is hard: stored messages hold only role and text, and ordinary answers
also end in a follow-up question (`student-fixtures.ts:127`), so counting exploring replies over-triggers. Proposal
for slice 2: if the last two assistant messages both end in a question, answer directly. This over-counts on purpose,
so the error is always towards giving the answer.

### If Umesh changes Q3 to b (anonymous visitors too; not planned)
One more unit, after the checker has amended B24.6: in the route node (`graph.ts:1291-1352`) an explore-shaped
text goes to `explore` before the sign-in reply, with no memory and no facts; the registry row becomes
`anonymous: true`; tests extend `apps/api/tests/anonymous-route.test.ts` and
`anonymous-zero-persistence.test.ts`. This touches the sign-in boundary, so the tier is L and a dual check is
likely. The public request carries the current text only (`packages/schemas/src/student-api.ts:219`, read at
`00fe72cf`: `AnonymousTurnRequestSchema` holds `text` and nothing else), so the anonymous form works one turn at a
time: ask why and widen. Conclude (SB-7) and the two-turn limit (SB-10) need earlier messages and stay signed-in only.

## Contract criterion
The criterion is B24.10, `qa/contracts/counselling-engine.md` (commit `0dfd3465`). It is the acceptance text for the
first slice. Read it there; this plan does not restate it. The maker does not edit `qa/contracts/`.

What B24.10 leaves out (read from its text; the full row mapping is in `spec.md`, Requirements):
- SB-6: the limit of 2 claims per exploring reply [PROPOSED]. B24.10 only says the claim guard is unchanged.
- SB-7, SB-8 and SB-10: compare, hand-over and the two-turn limit. Not in the first slice.
- SB-13: the reply-language rule. B24.10's proof clause names openings in English, Hindi and Hinglish only.
- SB-14: the explore call sends nothing that the `kb-answer` call does not send.
- SB-15: the one new skill file (waits on gate sounding-board-q5-q9, Q-B).
- A rule against directives such as "you should" in the reply. B24.10 names it only as a hostile variant in its proof
  clause, not as a numbered clause.
- Every number of the 20-opening run (14 of 14, 8 of 8, grader pass 12 of 14). B24.10 sets no pass line; these stay
  [PROPOSED] and model behaviour stays NOT-YET-MEASURED.

If Umesh answers Q-A with "yes", the checker adds one clause to B24.10 and a note to the P1 non-goal (gate file).

## Delivery and checks
- Red first, one behaviour per test. Run only the named test files, from `packages/engine`:
  `tsx --test tests/student-classify.test.ts tests/student-graph.test.ts tests/loader.test.ts`, plus the package
  typecheck. No full suite on the laptop.
- One checker for the feature. Reviews by fresh agents in the same message: `senior-software-engineer`, and
  `ai-engineer` for the skill file and output schema.
- The checker brief asks for outcome proof on the 20 openings and for hostile variants: a second question hidden
  in an option line; "you should" inside the question; a known fact asked under another key; an anonymous turn
  with explore-shaped text; the provider throws; the provider returns 6 options; Hinglish "bas bata do".
- The checker brief must also show that these are unchanged: `classifyQuestion` (the sign-in classifier,
  `packages/engine/src/student/classify.ts:60`, read at `00fe72cf`) is untouched; the claim guard (`guardClaims`,
  `packages/engine/src/student/claims.ts:601`); the score limit (B24.2; the function is not located in this
  pass, so the checker names it); the crisis node (`crisisGuard`, `packages/engine/src/guards/crisis.ts:992`, and the
  `crisis` node in `graph.ts:1093`); and the safety screen (`safetyScreen`,
  `packages/engine/src/guards/concern-classifier.ts:421`). The proof is an empty diff on each of these functions.
- Proposed tier M (multi-file behaviour, no security or data-write trigger under Q3 = a). The checker may raise it.
- The decisions-log entry is appended at landplane with `scripts/append_decision.ps1`.
- Local branch only (`wave/sounding-board`). No merge and no push without Umesh.

## Persona walk rule
B24.1 makes the P1 student surface API-only (`qa/contracts/counselling-engine.md:476`), so each confirmed type
(`undecided-school`, `one-choice-abroad`, `hinglish-first`) is walked through the API on a synthetic signed-in student.
The widget flows in `spec.md` describe how the widget will behave once a host site adds the proxy.

How a signed-in turn reaches the widget (`apps/widget/src/vc-widget.js` at `integrate/vc-22nov`, read in the T-070 doc
pass; line numbers differ from the 22 Nov survey, which was taken at `da97efbb`):
- The plain script-tag install sends only the public route (`TURN_PATH`, `vc-widget.js:15`, used at `:101`).
- A host page can mount the widget with an `authenticated` option in proxy mode (`vc-widget.js:453-458`). The widget
  then calls the host's proxy at `<basePath>/threads/<id>/turns` (`:932`), and the proxy adds the student's identity.
  The widget itself never holds a student token or a partner key. No data attribute sets the option, so a host page
  mounts it with `data-vc-manual="true"` (`:1277`, `:1284`).
- No such proxy exists in this repo. It belongs to the host site (Pathlynks or Vidysea).
- The student routes are off unless `VC_CHAT_ENABLED=true` (named in the comment at `apps/api/src/chat.ts:17`).
- Not tried: a local signed-in run through the widget.

## Release slices
1. Slice 1: U1 + U2 + U3, accepted by B24.10. Ask why, widen (names, and reasons only from the student's own facts),
   the way out, and the fallback. Signed-in only. The option part and U3 wait on gate sounding-board-q5-q9.
2. Slice 2: U4 + U5. Conclude, hand over, the two-turn limit, and the proof run.
3. Later, each with its own approval: reasons cited from the knowledge base; the anonymous form (Q3 = b); the
   application draft (Q4).

## Risks
| # | Risk | How it will be noticed |
|---|---|---|
| R1 | The new rules pull plain questions into exploring, so a student gets a question when they wanted an answer | the 20-opening table and every existing example in `student-classify.test.ts`; the hostile rows in U1 |
| R2 | `liveScriptReason` rejects ordinary student or Hinglish questions (parts of it are unread). Every draft would then be rejected, and the feature would silently never show | the first U2 test (12 sentences); the proof run fails if more than 2 of 14 exploring turns fall back [PROPOSED] |
| R3 | The model names a weak or wrong option. Slice 1 has no source behind option names, and code can only check a declared fact key, not the wording of a question | the grader's rubric lines "an option has a factual reason with no student fact behind it" and "asks for something already known"; gate sounding-board-q5-q9 (Q-A) decides whether unsourced names are allowed at all |
| R4 | A slow turn: when exploring times out, the student waits 8 s and then the ordinary answer | the proof run records the time of each of the 14 turns |
| R5 | A stated choice is answered with a bare question, which `one-choice-abroad` blocks on | closed by design: B24.10 clauses (2) and (3) apply together, so that reply names 3 to 5 options and asks for the reason (Design in one view; spec OP-2). The test for clause (3) goes red when a stated-choice reply has fewer than 3 options |

## Open questions for Umesh
Both are in `qa/gates/sounding-board-q5-q9.md` and only Umesh answers them. The plan approval for slice 1
(`qa/gates/plan-approved-sounding-board.md`) does not close them.
- Q-A: may VC name nearby options that have no knowledge-base source?
- Q-B: may one new file, `skills/student-explore/SKILL.md`, be created for the student wording?
