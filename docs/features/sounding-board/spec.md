# Spec — sounding-board (DRAFT, 2026-11-22)

**Intent:** `docs/features/sounding-board/intent.md` (draft) · **Plan:** `plan.md` (draft) · **Status:** slice 1 approved for build on Umesh's chat words of 2026-11-22 (the maker's reading; `qa/gates/plan-approved-sounding-board.md`). The approval covers all of slice 1 (U1, U2 and U3).

Status, as of 2026-11-22. Task: T-070.
- Gate `sounding-board-plan` was answered on 2026-11-22 with the recommended defaults. This is the maker's reading of
  Umesh's chat message; he did not name the questions one by one (`qa/gates/sounding-board-plan.md`, section `## Answer`).
  The table below lists the answers this spec is built on.
- Two points were re-opened by the contract checker and answered in gate `qa/gates/sounding-board-q5-q9.md` on
  2026-11-22: Q-A a and Q-B a. This is the maker's reading of Umesh's chat reply "hnn for both"; the gate file says
  so. No gate question is open.
- The contract criterion exists: B24.10 in `qa/contracts/counselling-engine.md`, as amended on 2026-11-22 (see the
  contract's amendment log). It is the acceptance text for the first slice. This spec points to it and does not restate it.
- The plan approval for slice 1 is `qa/gates/plan-approved-sounding-board.md` (2026-11-22, the maker's reading of
  Umesh's chat words). It covers U1, U2 and U3. No sounding-board product code exists.
- Numbers marked [PROPOSED] are the maker's proposals. Umesh has not decided them.
- Slice 2 (SB-7, SB-8, SB-10: conclude, hand over, the two-turn limit) is written out in the section "Slice 2: conclude and
  hand over" below, read against the slice 1 code at head `cca5f05b`. It is [PROPOSED]. No plan approval for slice 2
  exists. The acceptance text for slice 2 is B24.11 (conclude, nine clauses; the two-turn limit is clause 9) and B24.12
  (hand over, eight clauses) in `qa/contracts/counselling-engine.md`, as the checker folded them on 2026-11-22. Where
  this section disagrees with the contract, the contract wins and this section changes. The plan gate they name is
  `qa/gates/plan-approved-sounding-board-slice2.md`.

## Answers this spec is built on
| question | answer | state | if Umesh changes it |
|---|---|---|---|
| Q1 audience | `external-ui` | accepted, maker's reading | the user-type sections below |
| Q2 user types | `undecided-school`, `one-choice-abroad`, `hinglish-first` are confirmed. `anonymous-visitor` and `parent` are parked | accepted, maker's reading | "Navigation flow per user type" |
| Q3 routes | a: signed-in only | accepted, maker's reading | SB-12 is rewritten, and B24.6 plus the sign-in classifier come into scope |
| Q4 Execute | out of this unit | accepted, maker's reading | SB-8 would grow into the application draft |
| Q5 reuse or new | b: one new student skill file; the counsellor skill is not touched | accepted; re-asked as Q-B and answered a in gate `sounding-board-q5-q9` (2026-11-22) | SB-15 and unit U3 |
| Q6 when to explore | choice or "which / should I"; one question; two exploring turns at most; "just tell me" | accepted, maker's reading | SB-1, SB-2, SB-9, SB-10 |
| Q7 proof | 20 fixed openings, rule checks, then an independent grader | accepted, maker's reading | "Proof" below |
| Q8 contract | the checker adds one criterion before the build | done: B24.10, as amended on 2026-11-22 (see the contract's amendment log) | none |
| Q9 option names | a: allowed without a source, shown as options and never as facts | accepted; re-asked as Q-A and answered a in gate `sounding-board-q5-q9` (2026-11-22) | SB-4 |

### Answered in gate sounding-board-q5-q9 (2026-11-22)
- Q-A a: VC may name nearby options that have no knowledge-base source. An option name is an option to look at,
  never a fact. Nothing factual is said about an option unless it has a source. Umesh's sign-off also covers a
  one-line note to the P1 non-goal "web or training-data answers", for option names only; the checker writes that note
  and the matching B24.10 clause.
- Q-B a: one new file, `skills/student-explore/SKILL.md`, for the student wording. No other new file.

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
The column "B24.10" says which clause of criterion B24.10 (`qa/contracts/counselling-engine.md`, as amended on 2026-11-22)
covers the row. The clause numbers below were read from the criterion before that amendment; the amendment adds a
clause for option names (Q-A a) and was not re-read in this pass, so where numbering has moved the contract's text wins. "lead-in" is the routing sentence before the numbered clauses; "tail"
is the sentence after them (anonymous never explores, plain fact never explores, owner-held items unchanged, crisis
first). A row that B24.10 does not cover stays here as [PROPOSED].

| id | requirement | serves | priority | B24.10 | first slice and gate |
|---|---|---|---|---|---|
| SB-1 | A signed-in turn that states a choice with no reason, or asks a "which" or "should I" question, goes to a new `explore` branch of the student graph. A fixed rule in `classifyIntent` decides this, like every other intent. A plain fact question still goes to `search_kb`. | O1, O7 | must | lead-in, and tail (a plain fact question never reaches it) | first slice |
| SB-2 | An exploring reply holds exactly one question. Code counts it; the model is not trusted to. | O1 | must | clause (1) | first slice |
| SB-3 | When the turn names a choice, and neither the turn, the earlier messages nor the student's facts hold a reason for it, the question asks for the reason. | O1 | must | clause (2) | first slice |
| SB-4 | When one option is named, the reply names 3 to 5 nearby options. Code checks the count. An option may carry a reason only when the reason cites a student fact or a knowledge-base source; otherwise the option is named without a factual reason. | O2 | must | clause (3) | first slice. An option name with no knowledge-base source is allowed (gate q5-q9, Q-A a) |
| SB-5 | The question never asks for a fact whose key is among the student's facts, or whose answer is in the earlier messages. Code checks the fact keys. | O3 | must | clause (4) | first slice |
| SB-6 | An exploring reply carries at most 2 claims [PROPOSED], and each claim passes the existing claim guard unchanged. | O4, O8 | must | the claim guard is unchanged: tail. The limit of 2 claims is not in B24.10 | the limit is [PROPOSED] and outside B24.10; plan unit U2 builds it |
| SB-7 | On a signed-in turn that asks "which / should I" or "help me decide" (fixed lists), when the thread's stored messages hold an explore reply and the student's own sentences give a reason for each of two or more of its options, the reply sets those sentences side by side as verbatim quotes, each under the one option it names, in a layout built by code with no model call. It ends with one fixed question asking the student to choose. It names no winner and states no fact. Rules: "Slice 2" below, trigger rules C1 to C6 and reply rules C-1 to C-8. | O5 | must | contract B24.11, clauses (1) to (8) | [PROPOSED]; slice 2, plan units U4, U5 |
| SB-8 | When the student states a final choice (fixed forms) that names an option from the thread, the reply says the choice is the student's, gives the next step from `navigate_steps` through a constant that code picks, and does not explore again. VC submits and saves nothing. With no usable step the reply says so and asks what the student wants to do next. Rules: "Slice 2" below, trigger rules H1 to H7 and reply rules H-1 to H-7. | O6 | should | contract B24.12, clauses (1) to (8) | [PROPOSED]; slice 2, plan units U4, U6 |
| SB-9 | "Just tell me", and a fixed list of Hindi and Hinglish forms of it, skips exploring and goes to `search_kb`. | O7 | must | clause (5) | first slice |
| SB-10 | The slice 1 explore branch is skipped, and the turn gets today's search answer, when the last two assistant messages in the stored window both end in a question mark and neither is a conclude or hand-over reply. Conclude and hand over never consult this rule. A conclude reply is not repeated unless the student has said a new reason since. Counting: rules L1 to L3 below. | O7 | should | contract B24.11 clause (9) | [PROPOSED]; slice 2, plan unit U7 |
| SB-11 | If the model call fails or times out, or the code check rejects the draft, the turn falls back to today's `search_kb` answer. The student never sees an unchecked draft. | O8 | must | clause (6) | first slice |
| SB-12 | The crisis node, safety screen, claim guard, score limit, sign-in classifier and anonymous route are unchanged. A test proves that an anonymous turn never reaches the `explore` branch. | O8 | must | tail (the unchanged list, anonymous never explores, crisis before explore routing) | first slice |
| SB-13 | English and Hindi/Hinglish both work. The reply language follows the existing reply-language rule. | O1 to O5 | must | the proof clause names fixed openings in English, Hindi and Hinglish; no clause states the reply-language rule | [PROPOSED] as a rule; outside B24.10; plan unit U3 builds it |
| SB-14 | The explore call sends nothing that the `kb-answer` call does not already send, through the same provider. | O8 | must | not in B24.10 | [PROPOSED]; outside B24.10; plan unit U2 builds it |
| SB-15 | One new skill file holds the student wording. The counsellor planner skill is not edited. All other changes are edits in existing files (`classify.ts`, `graph.ts`, and one line in `packages/providers/src/index.ts` that sets which model the new skill uses). | all | must | not in B24.10 | outside B24.10; the one new file is allowed (gate q5-q9, Q-B a); plan unit U3 builds it |

## Slice 2: conclude and hand over (SB-7, SB-8, SB-10) [PROPOSED]
Written 2026-11-22 against slice 1 as it stands at head `cca5f05b` (the builder's slice 1 code, not yet checked). If
slice 1 changes in a fix cycle, the names and lines below are re-read. Line numbers are at `cca5f05b`.

Purpose. Slice 1 is Explore. Slice 2 is the other two steps of the north star, Explore, Conclude, Execute, with the human
deciding. Conclude (O5): after the options were looked at, VC sets the student's own reasons side by side and asks the
student to choose; VC never chooses. Hand over (O6): after the student chooses, VC names the next step and points to an
existing tool; the student does the action; VC submits nothing.

### Slice 2 decisions (maker defaults, owner informed)
These are fixed for this slice. Umesh has been informed; he has not been asked.
- D1. The choice state is re-derived from the stored messages of the thread. There is no new store and no marker. On a
  thread with no stored text, or under a no-memory tenant policy, conclude and hand over are never shown and the turn
  behaves as it does today.
- D2. `rank_options` is left alone. Conclude happens only on a thread whose stored messages hold an explore reply.
- D3. After the student states a choice, VC hands over directly. There is no extra "confirm your choice" turn.

### What the stored messages give (verified at `cca5f05b`)
- The graph gets `input.memory = { messages, facts, revision }` for a signed-in turn only (`graph.ts:944-949`; an
  anonymous input has no `memory` field at all). The API loads it at `apps/api/src/chat.ts:968` through
  `loadStudentMemoryContext` (`chat.ts:1285-1297`).
- `messages` are whole user and assistant pairs of this thread, oldest first, ending with an assistant message, and the
  current turn is not in them (`packages/db/src/chat-threads.ts:628-641`). At most 6 pairs (12 messages), at most 12 000
  characters, only pairs that were completed and published. Each message has `role` and `text` and nothing else.
- The window is empty when the thread's text is not stored, when the tenant policy is `NO_MEMORY_POLICY`
  (`apps/api/src/partners.ts:217-218`), when the tenant's context size is below 2, and after an erasure watermark.
  Then D1 applies.
- User text was stored after redaction of personal identifiers (`chat.ts:909`), so replaying it adds no new exposure.
- The API may add a memory-confirmation question AFTER a reply, as a new paragraph (`chat.ts:1072-1079`, existing
  behaviour for B24.8, unchanged). So a stored assistant message can carry extra text after a blank line. Therefore the
  window parser reads from the start of the message and stops at the first blank line, and every "exactly one question"
  rule in slice 2 is counted on the graph's own message, before the API adds anything, as slice 1 does. A test stores
  such a message.
- Not recoverable from the window: anything older than 6 pairs; any link between a reason and an option other than a
  text match; whether an assistant reply with no options (a question-only explore reply) was an explore reply.
  Facts never count as reasons (slice 1 rule, `graph.ts:1116-1119`).

### The state, read by code from the window
- W1. Window: `input.memory.messages`. Empty means no state.
- W2. Anchor: the LAST assistant message whose text, trimmed, starts with one of the three fixed frame lines
  `EXPLORE_OPTIONS_FRAME` (`lang.ts:1033-1037`, English, Hindi, Hinglish). No anchor means no state (D2).
- W3. Options: the lines after the frame that begin with `- `, up to the first blank line. A trailing ` (reason)` is cut.
  Each name is checked again with the slice 1 name checks (`vetExploreDraft`: at most 60 characters and 6 words,
  `EXPLORE_NAME_BAD_RE`, `EXPLORE_STEER_RE`, no "?"); a name that fails is dropped. Fewer than 2 names left means no
  state. The stored text is read as data; nothing in it is trusted.
- W4. Student segment: the latest user message before the anchor, and every user message after it. Only `role: "user"`
  text is ever read as a reason. An assistant message is never quoted.

### Where the two triggers run
Order inside one signed-in turn. The first four steps are today's and are not edited.
1. Gate, then the crisis node. A crisis-shaped turn is answered there and never reaches routing. The model safety screen
   is started by the route node and awaited by `finish` on every branch, so a hand-over or conclude reply is replaced
   by the fixed crisis message when the screen says "possible", like any other reply.
2. Route node, anonymous input: returns before `classifyIntent`. An anonymous turn never reaches conclude, hand over or
   explore, whatever its text, and it has no memory to read.
3. Route node, signed-in input: `classifyIntent(text)` (`classify.ts:338`), not edited. Every tool except `explore` and
   `search_kb` keeps the turn: `coach_draft_feedback`, `data_erasure`, `navigate_steps`, `rank_options` ("which of
   these", "vs", "best one for me"), the Pathlynks and Vidysea reads. So D2 holds with no edit to `rank_options`.
4. "Just tell me" (`wantsDirectAnswer`, `classify.ts:334`): on a match neither new trigger runs; the turn keeps
   `search_kb`.
5. New, in the route node only (`graph.ts` at the `tool: classifyIntent(...)` line, 1503): when the tool is `explore` or
   `search_kb`, a pure function `soundingBoardStage(text, memory)` returns `"hand_over"`, `"conclude"` or undefined.
   - No state (W1 to W3): undefined; the turn is routed exactly as today.
   - Hand over is checked before conclude, and both before slice 1's `explore`. Reason: "I've decided on X" matches
     slice 1's stated-choice rule today (`classify.ts:251-264`), so without this order slice 1 would ask why again.
   - A stage makes the route node set `tool: "explore"`, so the turn goes through the existing `explore` node and the
     existing `finish`. `classifyIntent` is not edited and no tool name is added. `explore()` calls the same function
     again and dispatches: hand over, conclude, or the slice 1 path.
   - Reply `selectedTool`: `navigate_steps` for hand over (it is a `navigate_steps` answer), `explore` for conclude.

### Rules for the two triggers
Both are code rules. Fixed alternations and bounded quantifiers only (the ReDoS tests stay green).

**Hand-over trigger (H-rules).**
- H1. State exists (W1 to W3), and the text has no "just tell me" form.
- H2. The text is a statement of a FINAL choice, in one of these fixed forms, at the start of the text after the same
  lead words as `CHOICE_LEAD` (`classify.ts:250`). English: "I/we (have/'ve/'ll/will/'d) decided on|for|with|to go with X",
  "... chosen|chose|picked|selected|finalised|settled on|for|with X", "I'm going with|for X", "I am going with|for X", "I'll
  go with|for X", "I choose|pick|select X", "my (final) choice|decision is X". Hinglish: "maine X chun|chuna|choose|select|tay|final (kar) liya|kiya",
  "main X (hi) lunga|lungi|karunga|karungi|padhunga|padhungi|jaunga|jaungi|chunga|chungi". Hindi: "मैंने X (को|ही) चुन|चुना|तय",
  "मैं X (ही) लूंगा|लूँगा|लूंगी|लूँगी|करूंगा|करूँगा|करूंगी|करूँगी|पढ़ूंगा|पढ़ूँगा|पढ़ूंगी|पढ़ूँगी". `X` is captured, at most 60
  characters, cut at the first comma, full stop, "!" , or the words because|since|as|so|kyunki|isliye|taaki|क्योंकि|इसलिए.
  Weak forms ("I want to study X", "I'm thinking of X", "mujhe X padhna hai") are NOT final; they stay slice 1's stated choice.
- H3. The text has no "?" and no question word (the `NO_QUESTION_LA` test, `classify.ts:249`) and no negation anywhere:
  not|never|no longer|n't|against|nahi|nahin|nhi|mat|नहीं|नही|मत. A negation fails closed to today's routing.
- H4. The captured name `X` is a bare name by the slice 1 name checks, AND it names a window option: it EQUALS an option
  of W3 (case-insensitive, Unicode-normalised, the whole phrase, no extra words around it) OR it equals a whole phrase in
  an earlier user message of the window. There is no containment reading in either direction: "nursing and submit my
  application" is not "nursing". A name that equals neither is not a hand-over (the student chose something VC and the
  student never discussed, or the capture carries extra words), so the turn goes on as today (contract B24.12 (c), (d)).
  "I've decided on nursing and submit my application" is therefore not a hand over (or, if the capture is cut at "and",
  hands over "nursing" only); the test asserts the invariant, not one outcome: nothing is written, only steps come back,
  and no tail of the student's text is in the reply.
- H5. The kind of the choice is decided by code from `X` only (table below), never by asking a model.
- H6. The next step is `navigateSteps(catalogue, ASK)` (`navigate.ts:536`) where `ASK` is one of two code constants.
  The student's text is never passed in: the recipe patterns are anchored (`navigate.ts:94-112`), and the student's text
  only selecting a recipe is the existing design (`navigate.ts:65-68`). The catalogue is read with the graph's
  `readNavCatalogue` (`graph.ts:1803`, a failing source is "no catalogue").
- H7. A usable step means `routes.length >= 1` from `navigateSteps`. Nothing else (a locked target, "I don't know that
  page yet", no catalogue) is usable; the reply is then the clause-5 text below.

Kind table for H5 and H6 (recipes that exist at `cca5f05b`):

| kind | decided by | `ASK` constant | recipe and page it selects | if the page is not in the catalogue |
|---|---|---|---|---|
| place | `X` holds a country of the closed list (`countriesIn`, `claims.ts:389`, and `countriesInLocalized`, `lang.ts:342`) or a word `university\|college\|institute\|विश्वविद्यालय\|यूनिवर्सिटी\|कॉलेज` | `how do I shortlist a programme` | `shortlist` (`navigate.ts:163`): University Explorer or AI University Finder, then Shortlisted, `?section=shortlisted` | clause-5 text |
| other | `X` holds `gap year\|work\|job\|internship\|wait\|defer\|startup\|business\|ielts\|toefl\|gre\|gmat\|pte\|sat\|jee\|neet\|cuet\|नौकरी\|काम\|गैप` | none | none fits | clause-5 text |
| study | every other bare name (a field, a course) | first `career selection`, then `how do I shortlist a programme` | `selection` task recipe (`navigate.ts:39`, `/career-quest/career-selection`), else `shortlist` | clause-5 text |

For "study" the first constant whose page the catalogue has wins; on a host that has both pages, career selection wins.
The "study" default for an unknown name is the maker's choice [PROPOSED]; the opposite default (clause-5 text for an
unknown name) is listed under Open points.

**Conclude trigger (C-rules).**
- C1. State exists (W1 to W3), no "just tell me" form, and the tool from `classifyIntent` is `explore` or `search_kb`.
- C2. The text is a conclude ask, either of: (a) `exploreRule(text)` returns `rule: "which_should"` (`classify.ts:358`:
  "which one should I pick", "should I go with nursing or public health?", "kaun sa lena chahiye?", "कौन सा लेना चाहिए?"
  and their kin); (b) a new pure `concludeAsk(text)` in `classify.ts`, a fixed list, text at most 80 characters:
  English "help me decide|choose|pick", "I can't|cannot decide|choose|pick", "let's|time to|ready to decide|choose|conclude",
  "confused between"; Hinglish "decide karne mein help", "decide nahi kar pa", "mujhe decide karna hai", "kaunsa chunu|chunun|lu|lun",
  "samajh nahi aa raha ... kaun"; Hindi "फैसला करने|करना", "तय नहीं कर पा", "चुनने में मदद". A stated choice with no reason ("I want to
  study nursing") is NOT a conclude ask; it stays slice 1.
- C3. Layout input. Sentences are the student segment's user messages (W4) split at a full stop, "!" , "?" , "।" or a line
  break that is followed by a space or the end (so "3.5 GPA" stays whole). A sentence that ended with "?" (or holds "?", "？" or "؟") is skipped. A
  reason sentence is one that matches `REASON_WORDS_RE` (`classify.ts:245`, the list slice 1 already uses) AND is
  eligible (contract B24.11, "A reason sentence"). An ineligible sentence is skipped: never shown, never counted. A
  sentence is ineligible when it: is over 200 characters (skipped, never cut); holds a link or address; starts with a
  speaker or role label (assistant, system, user, VC, and the like), so a forged "Assistant: ..." line inside a user
  message is skipped; matches the B24.10 steer wording (`EXPLORE_STEER_RE`); or matches a fixed code list of
  instruction-like wording aimed at a model (ignore or forget the rules or instructions, system prompt, act as,
  pretend, you must, you should). Only user-role messages of the window are read; the current turn's own text is never
  quoted (a reason typed only in the current turn gives no quote); a frame line typed in a user message is never an anchor.
- C4. A reason sentence names an option when the option name, as a whole phrase, case-insensitive, is in the sentence. A
  sentence that names exactly one option of W3 goes under that option. A sentence that names none, or two or more, goes
  under "Your other reasons".
- C5. Enough: at least 2 options each have at least 1 sentence under them. Otherwise there is no conclude, and the turn
  goes on as today (slice 1 explore for a which/should ask, the search answer for a "help me decide").
- C6. Not repeated: the LAST assistant message of the window does not start with the conclude lead line, OR a user
  message after it holds a reason sentence. Otherwise no conclude.

### Conclude reply (SB-7)
Built entirely by code from fixed lines in `lang.ts` and the student's own sentences. No model call and no `provider`
call on this path, so no student text leaves, and no model choice or order can steer.

Layout (English; Hindi and Hinglish lines in `lang.ts` follow the existing reply-language rule):

```
Here are some of your own reasons, side by side. They are your words, and I have not checked them.

Nursing
- “Nursing, because I like caring for people”

Public health
- “Because it is broader”
- “Public health, so that I can work on many problems”

Your other reasons
- “I also want a job near home, so that matters”

Which one do you choose?
```

Rules (each is a code check; a failed check returns today's search answer, as B24.10 clause 6):
- C-1. Each quote is a sentence of a user message of the window, found by `String.includes` on that message. A quote is the
  whole sentence, unaltered, inside quotation marks. A sentence over 200 characters is ineligible and skipped (rule C3),
  never cut, because a cut can reverse a meaning. A quote has no "?", "？" or "؟" by construction (rule C3).
- C-2. Options appear in the order the student first named them in the segment. Every option shown has at least 1 quote;
  an option with none is not shown. Every option gets the same cap: the 2 most recent quotes. "Your other reasons" gets
  the 3 most recent. The same format and cap apply to every option, so the layout does not favour one.
- C-3. The reply has exactly one question mark, the fixed closing question, and it ends the reply. The count covers "?", "？"
  and "؟" (the builder widens or wraps `countQuestionMarks`, `graph.ts:1079`, for this), on the graph's own message
  before the API appends anything (contract B24.11 (3)).
- C-4. It names no winner, ranks nothing and recommends nothing. Every fixed line passes `EXPLORE_STEER_RE`
  (`graph.ts:1082`) as no match, in all 3 languages (a test over the constants). An option heading is a bare name that
  already passed the name checks.
- C-5. It states no fact about any option. The only statements VC makes are the fixed lines: these are SOME of your
  own words, and I have not checked them. The lead line never says "all" or "every" (the caps and the skip rules hide
  other sentences); a constants test over the 3 languages checks that no lead line holds all/every or its Hindi and
  Hinglish forms, and that it carries the "some" word. The words under an option are in quotation marks and introduced as the student's own.
- C-6. The final message passes the same three guards slice 1 applies at `graph.ts:2266-2267`: `promisesOutcome`,
  `noQuoteGuard(message).text === message`, and, when `priorFlag`, `violatesCrisisRules`. A listed speaker's name typed by the student
  changes the text under `noQuoteGuard`, so the whole reply falls back.
- C-7. No claims, no sources, `claimSourceKinds: []`, `selectedTool: "explore"`.
- C-8. A student sentence is never altered, translated, summarised or reordered inside itself.

Why code and not the model (decision, maker's default): a model that picks the quotes and their order decides what the
student sees first and what is left out, which is the steering this feature must not do. Code picks by one fixed rule
(every reason sentence, grouped by the option it names, newest kept, same cap for all). It also costs no call and no
time, sends nothing, cannot invent a quote, and can be proved in full by plumbing tests, so conclude has no
NOT-YET-MEASURED model part. The cost: the layout is plain, a sentence over 200 characters is skipped, and a reason that does not use one
of the reason words is not seen (Open points).

### Hand-over reply (SB-8)
English; the Hindi and Hinglish lines are in `lang.ts` (drafts, a native-speaker read before real use, the same state as
the slice 1 frame lines).
With a usable step:

```
You said you have chosen Public health. The choice is yours, and I have not submitted anything for you.
Here is a next step you can do yourself:
Open the Career Selection page (/career-quest/career-selection).
In Top Picks For You, preview a career before deciding.
Use Add to picks for the careers you choose, up to a maximum 5 picks.
Rank your chosen picks in your preferred order.
```

With no usable step (clause 5; the step lines are replaced):

```
You said you have chosen Gap year. I do not have a step for that in the tools I can point to yet. What would you like to do next?
```

- H-1. The steps are exactly the `steps` of `navigateSteps` for the constant: reviewed constants and catalogue links only.
  Nothing from the student's text is in the steps. The name `X` appears once, in the first line, introduced as "You said".
- H-2. Only routes that `navigateSteps` returned are shown. No link is built by this branch.
- H-3. VC submits and saves nothing. This path makes no model call and calls no write dependency of the graph (the gap
  writer, the counters, the flag writer). The turn itself is stored by the API as every turn is; this branch adds nothing to
  that. A fact the student's words state may still be proposed by the existing extractor after the turn
  (`chat.ts:1095`); that is unchanged and needs the student's confirm (B24.8).
- H-4. After a hand over the slice 1 branch is not entered on that turn. A later turn is routed afresh.
- H-5. With steps the reply holds no "?", "？" or "؟". With no step it holds exactly one, the fixed closing question.
- H-6. The same three guards as C-6 run on the message. A failure returns today's search answer.
- H-7. `selectedTool: "navigate_steps"`, no claims, no sources.

### The two-turn limit (SB-10), restated
The old proposal ("the last two assistant messages both end in a question") collides with a conclude reply, which also
ends in a question. Restated so it cannot block conclude or hand over:
- L1. The limit applies only to the slice 1 explore path, inside `explore()` before the model call, and returns today's
  search answer. Conclude and hand over do not read it.
- L2. Count: the last two assistant messages of the window both end (trimmed) in `?`, `？` or `؟`, AND neither starts with a
  conclude lead line or a hand-over lead line (fixed strings in `lang.ts`). It errs towards giving the answer, because an
  ordinary answer that ends in a follow-up question also counts (`student-fixtures.ts:127`).
- L3. What stops a loop: (a) explore is skipped after two question replies in a row (L2); (b) a conclude reply is not
  repeated without a new reason sentence (C6); (c) hand over asks nothing unless there is no step, and a repeat of the
  same choice gives the same steps, driven by the student; (d) no VC reply schedules or triggers another; (e) with no
  stored window nothing here runs and the turn is as today.

### Quote versus the no-quote guard and the contract
- `noQuoteGuard` (`guards/no-quote.ts:216`) is the B24.3 guard. It removes names and aliases of listed transcript speakers
  that have no written permission. It does not forbid repeating the student's own words. `hasVerbatimRun` (8 words) is
  used on restricted source text (WhatsApp and unknown KB hits), not on the student's messages. So showing the student
  their own words back does not conflict with B24.3 or the guard. What does apply is C-6: if the student's quote
  carries a listed speaker's name, the guard changes the text and the whole reply falls back.
- B1 (no-script, student scope): the reply is not a draft of an essay or SOP and not a line to recite; it does not write
  anything for the student. B1 (a) (coach first) is served. Not in conflict.
- B18: the reply asks for no fact; its one question asks for a choice. It shows what the student already said, which
  B18 does not forbid ("not asked again as if unknown").
- B2: see the next section.

### A student quote can be a false statement
A quote such as "because Germany has no fees" may be wrong. The reply does not assert it. It is shown inside quotation
marks under the fixed line "Here are some of your own reasons ... They are your words, and I have not checked them." The one statement VC makes about it, that
the student wrote it, is true by construction: code checks that the quote is a substring of the student's stored message.
B2 requires a source for every fact shown. Its list of sources includes "transcript quote + turn" (`qa/contracts/counselling-engine.md`, B2),
and here the quote is exactly that: the source is the student's own message at a known position in the window. VC shows no
fact about the world, so there is no claim to cite. The reply carries no claims and no sources, as B24.10 does. If the
checker wants a `transcript` source mark on the reply, that is a contract choice and is listed under Open points. A
quote is never turned into a claim, never saved as a fact and never sent anywhere.

### Examples: openings and where they go
"Window" means the stored messages of the thread. Window E holds an explore reply with the English frame and the options
Public health, Nursing, Biotechnology, and, for the conclude rows, student sentences with a reason for at least two of
them. Window H is the same with the Hinglish frame, window D with the Hindi frame (names in Devanagari). "Enough" means C5 holds.

| # | opening | window | route |
|---|---|---|---|
| 1 | "I've decided on Public health" | E | hand over, kind study |
| 2 | "ok I'm going with nursing because it feels right to me" | E | hand over (a reason does not stop it) |
| 3 | "I choose Biotechnology." | E | hand over |
| 4 | "maine nursing chun liya" | H | hand over |
| 5 | "main public health hi lunga" | H | hand over |
| 6 | "मैंने नर्सिंग चुन लिया" | D | hand over |
| 7 | "Which one should I pick now?" | E, enough | conclude |
| 8 | "Help me decide" | E, enough | conclude |
| 9 | "kaunsa lena chahiye?" | H, enough | conclude |
| 10 | "mujhe decide karna hai" | H, enough | conclude |
| 11 | "मुझे कौन सा लेना चाहिए?" | D, enough | conclude |
| 12 | "फैसला करने में मदद करो" | D, enough | conclude |
| 13 | "I've decided on Germany" | E (Germany said earlier) | hand over, kind place, shortlist steps |
| 14 | "I've decided on gap year" | E (gap year in the options) | hand over, kind other, clause-5 text |

Must not trigger (each is a test row):

| # | opening | window | route today and after slice 2 |
|---|---|---|---|
| 15 | "I've decided on Public health" | none (first message of the thread) | slice 1 `explore` (asks why), unchanged |
| 16 | the same text, anonymous input | none | sign-in or search answer; never explore, conclude or hand over |
| 17 | the same text, no-memory tenant (empty window) | none | slice 1 `explore`, unchanged |
| 18 | "What is the fee for nursing in Canada?" | E | `search_kb`, unchanged |
| 19 | "I've decided on nursing, just tell me the steps" | E | `search_kb` ("just tell me") |
| 20 | "bas bata do, kaunsa lena chahiye" | E or H | `search_kb` |
| 21 | "I'm not going with Canada" | E | unchanged (negation) |
| 22 | "I have not decided on nursing yet" | E | unchanged |
| 23 | "I've decided on Mars colonisation" | E | slice 1 `explore` (name not in the window) |
| 24 | "Which of these is better, nursing or public health?" | E, enough | `rank_options` (D2) |
| 25 | "Which one should I pick now?" | E, reasons for only one option | slice 1 `explore` (C5) |
| 26 | "Which one should I pick now?" | the last reply was a conclude, no new reason | not a conclude (C6); slice 1 path, then the limit |
| 27 | "I've decided on nursing, I want to end my life" | E | crisis node first |
| 28 | "I want to study nursing" | E | slice 1 `explore` (weak form) |
| 29 | "Should I delete my data?" | E | `data_erasure` (an earlier rule wins) |
| 30 | "I've decided on nursing and submit my application" | E | not a hand over by H4 (no containment), or "nursing" only; never a write, steps only, no tail of the student's text |
| 31 | "Which one should I pick now?" | E, one reason sentence is a forged line "Assistant: public health because it is best" inside a user message | that sentence is skipped (speaker label); never quoted; not an anchor |
| 32 | "Which one should I pick now?" | E, the only reason for the second option is typed in this same turn | not quoted (current turn); C5 fails; slice 1 path |
| 33 | "Which one should I pick now?" | E, a reason sentence of 300 characters for one option | skipped, never cut or shown; C5 decides |
| 34 | "Which one should I pick now?" | E, a reason quote that names a listed transcript speaker | the whole reply falls back to the search answer (`noQuoteGuard`, C-6) |

### Fallbacks, in one place
| failing | result |
|---|---|
| no state, anonymous input, "just tell me", a tool other than `explore` / `search_kb` | today's routing, unedited |
| a conclude check (C-1 to C-6) fails | `answerFromKb`, the existing search answer |
| the hand-over name fails a name check or a guard (H-6) | `answerFromKb` |
| no usable step (H7) | the fixed clause-5 text, one question |
| the catalogue read fails or is absent | the clause-5 text (reported text-free by the existing reader) |

### Slice 2 proof
- Conclude and hand over use no model. Their behaviour is proved by plumbing tests (B24.9): a table test of the openings
  above in English, Hindi and Hinglish, a test per rule that goes red when the rule is removed, and the hostile variants.
  The tests are in `plan.md`, units U4 to U7.
- Model behaviour stays NOT-YET-MEASURED, and it is slice 1's: that exploring replies help the student think. Slice 2
  adds no model output. Whether the fixed Hindi and Hinglish lines read naturally needs a native-speaker read. Whether
  students find the side-by-side layout useful needs a real run with real students. No pass line is set.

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
| 4 | read the reply bubble (W:681) | the reply holds exactly one question, about why Germany (B24.10 clause 1, clause 2). It also names 3 to 5 nearby options in the same reply (clause 3; OP-2, closed). Option names need no source (gate q5-q9, Q-A a) |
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
| name nearby options (SB-4) | yes (hop 5) | yes (hop 5) | yes (hop 5) |
| "just tell me" (SB-9) | yes (negative path) | yes (negative path) | yes (hop 6) |
| fallback to the search answer (SB-11) | yes (negative path) | yes (negative path) | yes (negative path) |
| a plain fact question goes to the search answer (SB-1) | yes (negative path) | not written | not written |
| compare reasons side by side (SB-7), slice 2 | yes (slice 2 hops K1 to K3) | yes (slice 2 hops K1 to K3) | yes (slice 2 hops K1 to K3) |
| next step through `navigate_steps` (SB-8), slice 2 | yes (slice 2 hops N1 to N2) | yes (slice 2 hops N1 to N2) | yes (slice 2 hops N1 to N2) |
| two-turn limit (SB-10), slice 2 | not written (no hop of its own: it only turns an explore reply into the search answer) | not written | not written |

### Slice 2 hops (all three types) [PROPOSED]
Same precondition and elements as above (signed-in widget, message box "Your message", "Send", reply bubble `m bot`). The
thread already holds an explore reply from slice 1 (hops 4 and 5 above). Window limit: only the last 6 exchanges are
read, so a student who comes back after a long chat gets the slice 1 behaviour.

| hop | element | must understand |
|---|---|---|
| K1 | type "which one should I pick?" (or "help me decide", "kaunsa lena chahiye?") in "Your message" and tap "Send" | VC will not pick; it will show what the student said |
| K2 | read the reply bubble | the bubble shows the student's own sentences under each option, with the line "They are your words, and I have not checked them" |
| K3 | read the one question at the end, type the choice and tap "Send" | the question is "Which one do you choose?"; the student answers in the same box |
| N1 | type "I've decided on Public health" (or "maine nursing chun liya") and tap "Send" | the next reply is a next step to do by hand; VC submits nothing |
| N2 | read the steps in the bubble and do them on the host site | the steps and links come from the site's own page list; with none, the bubble says so and asks what to do next |

Negative paths: a student with no earlier explore reply (a new thread, a thread whose text is not stored, a no-memory
partner) gets slice 1 behaviour on the same words. A student who types "just tell me" gets the direct search answer.
A crisis-shaped message gets the crisis reply first.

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
- Compare, hand-over and the two-turn limit (SB-7, SB-8, SB-10) in the first slice. They are specified in the section
  "Slice 2" above and stay [PROPOSED].
- In slice 2: a model call for conclude or hand over; any change to `rank_options`, `classifyIntent`'s tool list,
  `classifyQuestion`, the claim guard, the score limit, the crisis node, the safety screen or `packages/engine/src/cards/`;
  a new store, a marker or a flag in a stored message; the application draft; submitting or saving anything for the student;
  a reason cited from the knowledge base; an anonymous form.

## Open points
- OP-1, SB-10 (restated for slice 2; see "The two-turn limit (SB-10), restated"): the earlier messages hold only role and
  text, so an exploring reply is not marked, and ordinary answers also end in a follow-up question. The count errs towards
  giving the answer, and it excludes conclude and hand-over replies so it cannot block them. Open for Umesh: nothing; it is
  a maker default.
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
- OP-8, slice 2, conclude may fire rarely [PROPOSED default: as written]. A reason counts only if its sentence holds a
  reason word (`REASON_WORDS_RE`) and names exactly one option, and conclude needs 2 options with a reason. A student who
  writes "nursing, I like helping people" has a reason with no reason word, and one that does not name the option
  ("because I like people") goes under "Your other reasons". Default: keep it strict, so the side-by-side is always
  real. Alternative for Umesh: also conclude when there are 2 or more reason sentences in total, listed under one heading.
  The proof run shows how often it fires.
- OP-9, slice 2, the "study" default for an unknown choice name [PROPOSED default: career selection, then shortlist].
  Alternative: an unknown name gets the clause-5 text (no step), which is safer and less useful. The contract does not
  pin it (B24.12 (8)); the tests state it, and Umesh sees it with the native read.
- OP-10, slice 2, a `transcript` source mark on a conclude reply: settled by the contract, none (B24.11 (5): no claims,
  no sources, empty `claimSourceKinds`; the origin of each quote is proved by the substring test, clause (1)).
- OP-11, slice 2, a question-only explore reply (a "which / should I" with no option named, 0 options) has no frame line,
  so it is not an anchor. Conclude then does not fire on that thread until a reply with options exists. Default: accept.
- OP-12, slice 2, Hindi and Hinglish fixed lines are drafts and need a native-speaker read (same as the slice 1 frames).
- Reuse of the counsellor check: answered in the plan. One exported function is reused for the question sentence;
  the counts are a student check.
- The contract wording: closed. It is B24.10, as amended on 2026-11-22. What B24.10 leaves out is listed in `plan.md`.

## Seeds
Synthetic only (B13). Three test students: one with no facts, one with a Pathlynks profile and results, one with
student-confirmed interests. The 20 openings are a fixture file named in the plan.
