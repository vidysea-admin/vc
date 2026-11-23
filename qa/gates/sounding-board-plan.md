# Gate: sounding-board plan (T-070)

Opened: 2026-11-22T10:38:53+05:30
Blocks: T-070 `sounding-board` only (spec, plan and code). Nothing else waits on this gate.
Status: answered 2026-11-22, defaults (see the `Answered:` line at the end). This is not a plan approval. The plan approval is written only after these answers, and after a spec
and plan that Umesh has seen.

Draft intent: `docs/features/sounding-board/intent.md`. The recommended defaults below are the maker's proposals,
not decisions.

Updated 2026-11-22 (before any answer): Q5 corrected and a third option added, a note added to Q3, Q9 added. The
Q3 note was extended later the same day, after a code survey of how the widget sends a signed-in turn. The other
questions are unchanged.

## How to answer
- `gate sounding-board-plan: defaults` accepts every recommended default.
- Or name only what differs, for example `gate sounding-board-plan: defaults, Q3=b, Q2 drop parent`.
- To be asked one question at a time instead, run `/grill` on the intent file.

## Questions

**Q1. Who uses this?**
Recommended: `external-ui`. Students use it through the widget on Pathlynks and Vidysea pages.

**Q2. User types.** Accept, edit or reject each row. These rows are proposals from the brief. Language, device and
patience are guesses until confirmed.

| id | who | goal | blocks on | patience | what they already know |
|---|---|---|---|---|---|
| undecided-school | Class 11-12 student, signed in on Pathlynks, has assessment results, English, phone | find which careers or courses are worth a closer look | long replies; being handed "the answer" | 2-3 turns | chat apps; their own Pathlynks report |
| one-choice-abroad | Class 12 or first-year student on Vidysea who has already named one country or course, English, laptop | test whether that choice holds, and see what else is near it | fact dumps; being questioned without getting anything back | 3-4 turns | search engines; university websites |
| hinglish-first | student who types Hindi or Hinglish, phone | the same, in their own language | English-only replies; formal Hindi | 2-3 turns | WhatsApp-style chat |
| anonymous-visitor | not signed in, on a public or partner page | a first sense of options before signing up | "sign in" as the first reply | 1-2 turns | nothing about Pathlynks |
| parent | parent typing for their child | check that the child's choice is sound | jargon; advice with no reasons | 2-3 turns | chat apps |

Recommended: accept the first three. Park `anonymous-visitor` (it depends on Q3) and `parent` (no parent flow is
specified anywhere in the repo today).

**Q3. Which routes?**
- a. Signed-in only.
- b. Signed-in, plus a limited form for anonymous visitors (why and widen from general knowledge, nothing personal).

Recommended: a. "Skip what is known" needs the student's record, and the anonymous route has no memory of earlier
turns. Option b also changes two owner-held things: contract line B24.6 (anonymous answers generic knowledge
questions only) and the sign-in classifier.

Note: the local demo so far used the anonymous route. Under a, the sounding board shows only for a signed-in
student, so it would not appear in that demo.

In the widget, a signed-in turn works only where the host page mounts the widget with its `authenticated` option
and supplies a proxy to the student routes (`apps/widget/src/vc-widget.js:373-374`). The plain script-tag install
sends only the public route (`vc-widget.js:14`), and no such proxy exists in this repo. (These line numbers are at `da97efbb`. At `integrate/vc-22nov`, which has the T-068 layout, they are `:453` and `:15`; checked 2026-11-22.) So under a, students see
the sounding board in the widget only after the host site (Pathlynks or Vidysea) adds that proxy. Until then it is
reachable through the API. Under b, the anonymous form is one turn at a time (ask why, widen), because the public
request carries the current text only.

**Q4. Is Execute (the 15-minute application draft) part of this unit?**
Recommended: no. This unit ends at "the student has chosen, and VC points to the existing tool for the next step".
The draft is P2 in the project intent and no draft code exists on this branch.

**Q5. Reuse or new?**
What exists on the counsellor side (read at `da97efbb`: the first half of each skill file, not the whole of
`verifier.ts`):
- One planner skill, `exploration-planner` (loaded at `packages/engine/src/cards/nodes.ts:196`), proposes cards of
  type `clarify`, `widen`, `challenge`, `compare` and `evidence`.
- A code check, `verifyCards` (`packages/engine/src/cards/verifier.ts:534`), drops any card that is script-like
  (B1), uncited (B2) or about something already known (B18).
- What fits: the card types and the code check match O1 to O5.
- What does not fit: the cards are prompts for the counsellor's side panel, up to 3 at once, and a widen card
  carries one idea. A student needs one reply addressed to them, and O2 asks for 3 to 5 options in it. The inputs
  differ too: the counsellor path uses counsellor-approved facts and a pre-brief, while the student route knows the
  Pathlynks profile and student-confirmed facts (B24.8).

Options:
- a. Add a student mode to the existing `exploration-planner` skill. No new file. One prompt then serves two
  audiences, so a change made for students can change what counsellors see.
- b. Add one new student skill file in `skills/` that reuses the card types and part of the code check. The
  counsellor skill is not touched.
- c. Keep the student wording as a constant inside `packages/engine/src/student/lang.ts`. No new file. Three
  student prompts already live there this way (`lang-detect`, `kb-query-rewrite`, `kb-general-guidance`).

Recommended: b. The counsellor path is built and checked, so it stays untouched. The student graph already loads
its own skill files (`vc-capabilities`, `kb-answer`), and a skill file can be read and reviewed on its own, which
suits wording this close to the north star. Choosing b is your say-so for that one new file. Under c no say-so is
needed. Any other new file comes back here first.

**Q6. When does VC explore, and when does it just answer?**
Recommended:
- Explore when the student states a choice or asks a "which" or "should I" question.
- Answer directly when the student asks a plain fact.
- At most one question per turn.
- At most two exploring turns in a row; after that VC gives what was asked.
- "Just tell me" always gets the direct answer.

**Q7. How is it proved?**
Recommended: 20 fixed student openings (10 English, 10 Hinglish) run through the signed-in route on test students.
Rule checks count: a why-question is present, 3 to 5 options are offered, no known fact is asked again. An
independent grader then scores the replies against a short rubric. The numbers are proposals, and the spec sets the
pass line. B22-S stays `NOT-YET-MEASURED`.

**Q8. Contract.**
Recommended: yes, the checker adds one acceptance criterion for this behaviour before the build starts. The maker
sends the proposed wording through `qa/feedback-inbox.md` and does not edit `qa/contracts/`.

**Q9. May VC name nearby options without a source?**
A widen reply names 3 to 5 nearby options, for example three other countries. In the first slice these names come
from the model, with no knowledge-base source behind them.
- a. Yes. They are shown as options to look at, never as facts, and an option carries a reason only when the
  reason comes from the student's own facts.
- b. No. An option is named only when a knowledge-base source supports it.

Recommended: a. The student route already gives general guidance without a source, and the Pathlynks results reply
already says "starting points to explore, not a verdict". Under b the widen step depends on the knowledge-base
search, and on the local run of 22 Nov that search led to a sourced answer for 0 of 8 questions.

## What happens after the answer
A draft spec and a draft plan already exist, written on the defaults above:
`docs/features/sounding-board/spec.md` and `docs/features/sounding-board/plan.md`. An answer that differs changes
the rows they mark. Next comes the plan approval for Umesh to read. No product code before that approval.

## Answer
Answered: 2026-11-22T11:54:41+05:30 (time recorded) — defaults — chat.

Umesh's words, in full: "जो चाहिए प्रॉपरली एक्सप्लेन करो, मेरी तरफ से सारा एक्सेस है, अलाउ है तुझे, सब बिल्ड कर, रन कर, अलाउ है, रन कर दे, Joe validated हो चुका है, उस सबको कमिट करके पुश कर दें।"

Context: this came right after the maker asked him three things in chat, the first being "`gate sounding-board-plan: defaults` bol de". He had been shown the recommended defaults in chat and in this file.

Maker's reading (mine, not his words): every recommended default is accepted.
- Q1 `external-ui`.
- Q2 the first three user types (`undecided-school`, `one-choice-abroad`, `hinglish-first`); `anonymous-visitor` and `parent` stay parked.
- Q3 a, signed-in only.
- Q4 no, Execute is not part of this unit.
- Q5 b, one new student skill file; the counsellor skill is not touched.
- Q6, Q7, Q8, Q9 as recommended.

He did not name the questions one by one. Any of them can be changed by him in one line, and a change comes back through this gate before the code that depends on it is merged.
