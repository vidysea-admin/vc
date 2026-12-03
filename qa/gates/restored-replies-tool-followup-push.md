# Push record: restored guest replies drawn like live ones; tool follow-up keeps the quiz topic

Written: 2026-12-03T18:40:45+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: PathLynks tester retest of d3a1314e: a restored reply showed a raw "(/discover)", and "How long does it take?"
after a career quiz question ignored the quiz although the widget sent the context.

## Push: d3a1314e..44a84021 (592d0bbe, 44a84021)

What:
- Guest read-back (POST /v1/public/chat/history) returns per turn q, a, state (ok, no_sourced_answer, sign_in_required
  only) and sources ({title, url}, https only, at most 8, 500 characters, blank titles dropped). Nothing else from the row.
- The widget redraws restored turns with the live renderer: page buttons instead of "(/discover)", notes as notes. Only
  answered turns with a known state are follow-up context; the newest no-source turn keeps its question; a sign-in prompt
  never does.
- Engine follow-up vocabulary gains quiz, assessment, test, psychometric, aptitude; "career" crosses only beside one of them.
- 592d0bbe: push record and D-199 for the previous release.

Verified:
- Two blind reviewers (A, B), no blocker; should-fix items fixed with tests ("career" alone, guard test, sign-in and
  stateless turns kept out of context, blank titles).
- API 1208/1208, affected API tests 166/166 after the fixes; engine 2656 pass, 2 timing tests failed under load and pass
  alone (171/171), follow-up suites 46/46; widget 321/321; type checks clean.
- Exposure scan of the added lines: no address, key, secret, IP or phone number.

Push: `git push vidysea HEAD:main` -> `d3a1314e..44a84021  HEAD -> main`.

Open (nits, not fixed): "IELTS test fee?" then a pronoun follow-up now carries "ielts test fee"; "careers" plural not in the
set; history fetch not aborted on destroy.

To retest: guest asks "Is there a career quiz?", opens the card, comes back: the restored reply shows a button, not
"(/discover)"; then "How long does it take?" answers about the quiz.

Undo: `git revert 44a84021` and push.
