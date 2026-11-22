# Gate: plan approval, sounding-board slice 1 (T-070)

Written: 2026-11-22T12:16:11+05:30
Status: approved for the scope below. The approval is the maker's reading of Umesh's chat words. He has not read
`spec.md` or `plan.md` line by line.

## Umesh's words (chat, 2026-11-22), in full
"जो चाहिए प्रॉपरली एक्सप्लेन करो, मेरी तरफ से सारा एक्सेस है, अलाउ है तुझे, सब बिल्ड कर, रन कर, अलाउ है, रन कर दे, Joe validated हो चुका है, उस सबको कमिट करके पुश कर दें।"

## Context
- The message came after the maker told him which features are built and which are not. "Sounding board in the
  student chat" was on the not-built list.
- The same message is recorded as the answer to gate `sounding-board-plan` (defaults).
- The maker told him the scope below in chat on 2026-11-22, after writing this file.

## Scope approved (the maker's reading of "sab build kar")
- Spec and plan: `docs/features/sounding-board/spec.md` and `plan.md`, as committed together with this file.
- Acceptance: B24.10 in `qa/contracts/counselling-engine.md` (commit `0dfd3465`).
- Build now: all of slice 1, which is U1 (classify), U2 (graph and code checks) and U3 (the student wording in one
  new file, `skills/student-explore/SKILL.md`). U3 and the option part of U2 came into scope on 2026-11-22 when
  Umesh answered gate `sounding-board-q5-q9` (Q-A a, Q-B a; his words are in that gate file).
- Signed-in route only. Every confirmed user type is read as a signed-in student (Q3 a). The gate's Q2 table does
  not say this for `one-choice-abroad` and `hinglish-first`; it follows from Q3 a.
- Local branch `wave/sounding-board`. Nothing is merged or pushed before a checker PASS.

## Not covered
- Any new file other than `skills/student-explore/SKILL.md`.
- Any factual statement about an option without a source (Q-A a allows the option's name only).
- Slice 2 (U4, U5), the anonymous form (Q3 b) and the application draft (Q4).
- Any change to the score limit, the claim guard or the sign-in classifier.
- A REAL run (`qa/gates/g-real.md`).

## How Umesh changes this
One line in chat. A change comes back through this file before the code that depends on it is merged.
