# Gate: sounding-board, two points that need Umesh's own words (T-070)

Opened: 2026-11-22T11:59:42+05:30
Blocks: T-070 unit U3 (the student wording) and how the nearby options are produced. The routing and code-check
work does not wait on it.
Status: answered 2026-11-22, both recommendations accepted (see the `Answered:` line at the end).
Raised by: the checker's contract report of 2026-11-22 (criterion B24.10, commit 0dfd3465). It said that reading
"sab build kar" as "every default accepted" is weakest on these two points.

## Q-A. May VC name nearby options that have no knowledge-base source? (Q9 of gate sounding-board-plan)

Why it is asked again: two contract lines may bar it.
- B2 says every fact shown carries a source.
- A P1 non-goal says "web or training-data answers".

A bare option name, for example "Germany" as another country to look at, comes from the model.

- a. Yes. Option names are starting points to look at, never facts. Nothing factual is said about an option unless
  it has a source. The checker then adds one clause to B24.10 and a one-line note to the non-goal. The note to the
  non-goal relaxes it for option names only, so it needs Umesh's sign-off.
- b. No. Each option needs a knowledge-base source. The widen step then depends on the knowledge-base search. On
  the local run of 22 Nov that search led to a sourced answer for 0 of 8 questions.

Recommended: a.

## Q-B. May one new file be created for the student wording? (Q5 of gate sounding-board-plan)

Why it is asked again: the project rule is no new file unless Umesh says so.

- a. Yes: one new skill file, `skills/student-explore/SKILL.md`.
- b. No: the wording goes into the existing file `packages/engine/src/student/lang.ts`.

Recommended: a.

## How to answer
`haan dono` accepts both recommendations. Or name them, for example `Q-A a, Q-B b`.

## Answer
Answered: 2026-11-22T12:34:08+05:30 (time recorded) — Q-A a, Q-B a — chat.

Umesh's words, in full: "hnn for both"

Context: this was his reply to the maker's chat message that put Q-A and Q-B to him, gave the recommendation (a)
for each, and asked him to write `haan dono`.

Reading (the maker's): both recommendations are accepted.
- Q-A a: VC may name nearby options that have no knowledge-base source. They are starting points to look at, never
  facts. Nothing factual is said about an option unless it has a source. This is also his sign-off on the one-line
  note to the P1 non-goal, for option names only.
- Q-B a: one new file, `skills/student-explore/SKILL.md`, may be created for the student wording. No other new file.
