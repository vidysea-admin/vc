# Gate: plan approval, host-proxy-ref (T-071)

Written: 2026-11-22T15:07:58+05:30
Status: approved for the scope below. The approval is the maker's reading of Umesh's chat words. He has not read
`intent.md`, `spec.md` or `plan.md` line by line.

## Umesh's words (chat, 2026-11-22), in full
"जो अभी रिमेनिंग है उन्हें मैक्सिमम पॉसिबल सब एजेंट्स के हेल्प से बिल्ड कर और उसके बाद वैलिडेट कर।"

## Context
- The message came right after the maker's list of what is still remaining. Item 5 of that list was "signed-in chat
  inside the widget (host-site proxy)".
- The maker told him in chat on 2026-11-22 (status of 14:31 IST) that this unit adds one handler file and maybe one
  test file, and recorded its reading in `docs/DECISIONS.md` D-146 (on `integrate/vc-22nov`, commit `90930699`).
- He has not replied to that status. His silence is not an approval of any single choice. The approval is the
  instruction quoted above, as the maker reads it.

## Answers
Answered: intent — approved as written in `docs/features/host-proxy-ref/intent.md` (commit `2e2c98e9`), by the instruction above (the maker's reading).
Answered: spec — approved as written in `docs/features/host-proxy-ref/spec.md` (HP-1 to HP-17, commit `2e2c98e9`), by the instruction above (the maker's reading).
Answered: plan — approved as written in `docs/features/host-proxy-ref/plan.md` (commit `2e2c98e9`), by the instruction above (the maker's reading).

## Scope approved (the maker's reading of "build what is remaining")
- A reference host proxy that serves the seven routes the widget's signed-in mode calls. The student's identity
  comes only from the host site's own login. The server key stays on the host's server.
- A contract test that drives the handler against the real chat API in process.
- `docs/partner-integration.md` and `apps/widget/README.md` corrected in place.
- Acceptance: the criterion proposed in `qa/feedback-inbox.md` (heading "2026-11-22 host-proxy-ref (T-071):
  proposed criterion"), as the checker folds it into the contract. The build starts only after that fold.
- Local branch `wave/host-proxy-ref`. Nothing is merged or pushed before a checker PASS.

## New files (Umesh's rule: a new file needs his say-so)
The maker read the instruction as allowing the two new files below, because a handler that a test imports cannot
live inside a document. Both were reported to him in chat and in D-146.
- `apps/widget/host-proxy/vc-host-proxy.js` (the reference handler).
- `apps/api/tests/host-proxy-contract.test.ts` (the contract test). Fallback, if the checker rules at the fold that
  a new test file is not allowed here: the tests are appended to `apps/api/tests/partners.test.ts`.

## Open points handed to the checker at the fold
- Whether a reference handler counts as a "duplicate product module" under I5 of `qa/contracts/quest-successor.md`.
- Whether Q16's "no new test file" applies to this unit.

## Not covered
- A token route, and CORS on the student routes.
- Any change in the Pathlynks or Vidysea site repos. Any deploy or push.
- A Python or FastAPI version of the handler.
- Deriving the student's age and consent from the host site's data. The handler omits them unless they are valid,
  so Virtual Counsellor treats the student as a minor.

## How Umesh changes this
One line in chat. A change comes back through this file before the code that depends on it is merged. If he rejects
the unit, the branch is dropped and no checked code is affected.
