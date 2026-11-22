# Gate: plan approval, widget-extras (T-073)

Written: 2026-11-22T15:07:58+05:30
Status: approved for the scope below. The approval is the maker's reading of Umesh's chat words. He has not read
`intent.md`, `spec.md` or `plan.md` line by line.

## Umesh's words (chat, 2026-11-22), in full
"जो अभी रिमेनिंग है उन्हें मैक्सिमम पॉसिबल सब एजेंट्स के हेल्प से बिल्ड कर और उसके बाद वैलिडेट कर।"

## Context
- The message came right after the maker's list of what is still remaining. Item 6 of that list was "widget extras
  (full-page view, starter chips, dark theme)".
- The maker told him the defaults below in chat on 2026-11-22 (status of 14:31 IST) and recorded its reading in
  `docs/DECISIONS.md` D-146 (on `integrate/vc-22nov`, commit `90930699`).
- He has not replied to that status. His silence is not an approval of any single default. The approval is the
  instruction quoted above, as the maker reads it.

## Answers
Answered: intent — approved as written in `docs/features/widget-extras/intent.md` (commit `4e680277`), by the instruction above (the maker's reading).
Answered: spec — approved as written in `docs/features/widget-extras/spec.md` (WX-1 to WX-21, commit `4e680277`), by the instruction above (the maker's reading).
Answered: plan — approved as written in `docs/features/widget-extras/plan.md` (U0 to U5, commit `4e680277`), by the instruction above (the maker's reading).

## Scope approved (the maker's reading of "build what is remaining")
- Three things inside the existing widget file `apps/widget/src/vc-widget.js`: a theme option (`light`, `dark`,
  `auto`), a page layout option, and a memory picture drawn from the profile items. Version `1.3.0`.
- Files the builder may edit are the ones listed under "Files" in `plan.md`. No new file.
- Acceptance: the clauses proposed in `qa/feedback-inbox.md` (heading "2026-11-22 widget-extras (T-073): proposed
  criterion"), as the checker folds them into the contract. The build starts only after that fold.
- Local branch `wave/widget-extras`. Nothing is merged or pushed before a checker PASS.

## Defaults the maker took (each one is `[ASSUMPTION: maker]`)
- The theme is `light` unless the host site asks for another one. The light look does not change.
- The dark colours are chosen by a contrast rule (text 4.5:1, input borders 3:1). They are not from a brand source.
- Audience `external-ui`: the audience gate is not merged on this branch.
- The memory picture is for a signed-in student only. This repo has no host proxy yet (T-071), so it is proved
  against the test stub only.

## Not covered
- Starter and follow-up chips (T-064, another session's plan gate).
- The pop-out page in key mode, the 3-step bar, report and upload, "forget everything", on-device memory, shared
  facts, the language pill, the landing page.
- Any change under `apps/api`, `packages`, `mcp` or `apps/web`. Any deploy or push.

## How Umesh changes this
One line in chat. A change comes back through this file before the code that depends on it is merged. If he rejects
the unit, the branch is dropped and no checked code is affected.
