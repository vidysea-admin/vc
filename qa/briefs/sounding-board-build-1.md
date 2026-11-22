# Build brief: sounding-board slice 1, part 1 (T-070) — U1 and the parts of U2 that do not wait on the open gate

You are the builder. You write the tests first and then the code, in existing files. You never say PASS: only a
fresh checker can. You end with a report of what is built and the evidence.

## Read first (stable references)
- Worktree `D:/vc/.worktrees/sounding-board`, branch `wave/sounding-board`. The expected head is in your dispatch
  message. If `git rev-parse --short HEAD` differs, stop and report.
- Acceptance: criterion B24.10 in `qa/contracts/counselling-engine.md` (about lines 577-598). Read every clause and
  the proof clause. You never edit `qa/contracts/**`.
- `docs/features/sounding-board/plan.md` (whole file) and `spec.md` (Requirements, Proof, Open points).
- `qa/gates/plan-approved-sounding-board.md` (the approved scope) and `qa/gates/sounding-board-q5-q9.md` (OPEN:
  what you must not build yet).
- Code: `packages/engine/src/student/classify.ts`, `graph.ts`, `lang.ts`; tests
  `packages/engine/tests/student-classify.test.ts`, `student-graph.test.ts`, `student-fixtures.ts`,
  `capability-manifest.test.ts`, `loader.test.ts`.

## Purpose
A signed-in student who states a choice with no reason, or asks a "which" or "should I" question, should get a
reply that helps them think: one question, and nearby options. Today every such turn goes straight to the search
answer. This part builds the routing and the code checks. The student wording comes later.

## Build now
**U1, classify (plan row U1).** In `classify.ts`: add `explore` to `StudentIntentTool`; in `classifyIntent` check a
fixed "just tell me" list first (English, Hindi, Hinglish, including "bas bata do") and return `search_kb`; add two
rules at the END of `INTENT_RULES` so every existing intent still wins: a stated choice with no reason, and
"which / should I". A plain fact question must still go to `search_kb`.

**U2, graph (plan row U2), only these parts:**
- the registry row for `explore` with `anonymous: false`, and `explore` in the excluded names of `TOOL_MESSAGES`;
- the output schema beside `CoachOutputSchema` (plan, "Design in one view"): `move`, `question`, `options`,
  `askedFactKeys`. No `conclude` move and no `reasons` part: they are slice 2;
- a function `explore()` beside `coach()`, its node, and one more arm on the route edge;
- the code checks, each one a B24.10 clause:
  1. exactly one question: a second "?" anywhere in the reply rejects the draft;
  2. when no reason is known, the question must ask for the reason (plan: the rule that matched in
     `classifyIntent` is passed on; a fixed list of reason words decides "known"; a draft whose `move` is not
     `ask_why` is then rejected). You may improve this design, but the check must be code, and you report what you
     chose;
  3. when the turn names one option, the reply names 3 to 5 options, counted by code (0, 2 and 6 are rejected);
  4. a draft that asks for a fact key already in the student's facts is rejected;
  6. a model error, a timeout or a rejected draft returns today's search answer. The student never sees an
     unchecked draft;
- an anonymous turn never reaches `explore`, whatever its text; a crisis-shaped turn reaches the crisis node first.

If any other file lists the student tool names (a schema enum, the capability manifest test, `apps/api`), extend it
in place and name each such file in your report. Read `capability-manifest.test.ts` before U2 (plan, line about it).

## Do NOT build in this part (waits on the open gate `sounding-board-q5-q9`)
- **No new product file.** No `skills/student-explore/SKILL.md`, no new fixture file, no new module.
- **No student wording.** Do not write the prompt for the explore call. Take the prompt the way the graph's deps
  allow (read how `kb-answer` gets its prompt). When no explore prompt is present, the turn returns the search
  answer. Tests supply a short test-only prompt through the existing fixture. Say in your report how you did this.
- **No rule about where option names come from.** Do not add a knowledge-base lookup or a `source` requirement for
  options. Count them only. Keep the option shape easy to extend (name, optional reason, optional fact key).
- No `conclude`, no hand-over to `navigate_steps`, no two-turn limit (slice 2).

## Never change (owner-held; the checker will demand an empty diff on each)
`classifyQuestion` (`classify.ts`, about line 60), `guardClaims` (`packages/engine/src/student/claims.ts`), the
score limit (B24.2), `crisisGuard` (`packages/engine/src/guards/crisis.ts`), `safetyScreen`
(`packages/engine/src/guards/concern-classifier.ts`), anything under `packages/engine/src/cards/**` or
`skills/exploration-planner/`. Also never edit `.claude/**`, `docs/DECISIONS.md`, `ARCHITECTURE.md`,
`qa/contracts/**`, `qa/QUEUE.md`, `qa/issues.jsonl`, `qa/gates/**`, `TASKS.md`. Never delete or weaken an existing
assertion, and never add skip or todo to an existing test.

## Tests first
- One behaviour per test. Write the test, run it, and see it fail for the right reason (the feature is missing, not
  a typo) before you write the code. Keep the failing output line for your report.
- `student-classify.test.ts`: the 20 fixed openings as a table (spec, Proof): 10 English and 10 Hindi or Hinglish
  (a few in Devanagari); 8 state a choice with no reason, 6 ask "which" or "should I", 4 are plain fact questions,
  2 say "just tell me". Expected route: 14 to `explore`, 6 to `search_kb`. Every existing example must route as
  before. Hostile rows: "should I delete my data" stays `data_erasure`; "which page shows my saved careers" stays
  `navigate_steps`; add at least three more of your own where an existing intent must win.
- `student-graph.test.ts` (mock provider, in `student-fixtures.ts`): one test per numbered check above that goes
  red when that check is removed, plus the hostile variants from B24.10's proof clause: a second question hidden in
  an option line; "you should" inside the question; a known fact asked under another key; an anonymous
  explore-shaped turn; the provider throws; 6 options returned; "bas bata do".
- The first U2 test is the plan's 12-sentence table through `liveScriptReason` (6 English, 6 Hinglish). If it
  rejects ordinary Hinglish questions, do NOT edit `verifier.ts`: check the question in `graph.ts` with your own
  small rule and report it.
- If a test file named above does not exist, do not create a new one: put the tests in the nearest existing test
  file for that module and say so.

## How to run things (this machine is short on memory)
- Tests and typecheck run ONLY as `bash D:/vc/scripts/vc-testlock.sh <cmd>`, from `packages/engine` (or the package
  you are testing). The lock is shared with other sessions. A wait of 20 minutes or more is normal: wait, do not
  quit, and report the minutes you waited.
- Run only the named test files, for example
  `bash D:/vc/scripts/vc-testlock.sh pnpm exec tsx --test tests/student-classify.test.ts`. Never the full suite.
- If `node_modules` is missing, run `bash D:/vc/scripts/vc-testlock.sh pnpm install --frozen-lockfile --offline`
  from the worktree root. The lockfile must not change.
- At the end, also run through the lock: the engine typecheck; `tests/loader.test.ts`; and in `apps/api`,
  `tests/anonymous-route.test.ts` and `tests/anonymous-zero-persistence.test.ts`.
- A process that dies with out-of-memory, a heap error or "Aborted" is the machine, not the code. Retry that one
  command once. If it dies again, stop and report. Never change a test to get past it.
- No live service: no Pathlynks, MongoDB, knowledge base or model call. Do not read any `.env` file. Mock provider
  only. Kill only processes you started.
- Work only in this worktree. Do not touch other worktrees or `D:/vc` root. Do not spawn agents. Do not push.

## Commits
Small commits, one per unit, each with a narrow pathspec (exact files). End every commit message with this line:
`Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`

## Report (short, in this order)
1. Head before and after, and the commits.
2. Files changed, each with the function you edited.
3. Per B24.10 clause (1, 2, 3, 4, 5, 6, anonymous, crisis-first, plain fact): the test name, the red-first output
   line, and the green line.
4. The 20 openings with the route each one took.
5. Exact commands run, with pass / fail / skip counts.
6. For each never-change function: the proof that its lines are not in the diff.
7. Design choices you made that the plan did not fix (how the matched rule is passed, the reason-word list, how the
   prompt is supplied, the `liveScriptReason` result).
8. What is not built and waits on the gate. Anything you could not verify.
9. Minutes waited on the lock. Leftovers (files, folders or processes you left behind, with full paths).
