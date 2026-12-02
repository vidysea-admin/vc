# Push record: answer-quality batch from the 2 Dec retests (Vidysea 4c907812, PathLynks r19)

Written: 2026-12-02, after the push.
Question: fast-forward `vidysea` (vidysea-admin/vc) `main` from 37c98625 to d26f85cc?
Answered: standing release order D-151 (validated feature). Umesh's goal for this work: both sites' /product-scorecard above the threshold.

Commits: ad07783f and 943acce7 (D-185 records), d26f85cc (the change).

What changed (d26f85cc):
- PathLynks guest turns the privacy judge has cleared keep the guest's own (masked) question for the library search, the model and the web search. Turns with no judge verdict keep the topic-only rebuild (fail closed). The explore and tool nodes are unchanged and still topic-only. (`graph.ts` answer node, `answerFromKb`, `noAnswer`, `expertGuidance`)
- Hindi and Hinglish collective nouns before की/ki (लोगों, बच्चों, logon, samaj …) are no longer masked as names; the same words capitalised are still masked (B03). (`classify.ts`)
- Advice on how to write an SOP is in scope in English, Hinglish and Hindi; asking VC to write it stays out of scope (VC-83). (`lang.ts`)
- A Hindi greeting gets a Hindi reply; Roman "namaste" a Hinglish one; "नमस्ते, आप क्या कर सकते हैं?" reaches the site's own answer (F-HI5, PL-41). (`classify.ts`, `navigate.ts`)
- A Hindi ask for saved universities or the shortlist is a saved-data ask; the sign-in line names universities and the shortlist, not grades and reports (F-HI4, VC-82). (`classify.ts`, `graph.ts`)
- One named destination country outside India adds a fixed sentence to the model and web question so the answer is about that country (VC-81). Two countries, Georgia, or a short second destination (US, UK, NZ, UAE) add nothing. (`graph.ts` `guidanceHint`)

Evidence:
- Tests: packages/engine 2508 tests, 2463 pass, 0 fail, 45 skip. tsc clean.
- Tests: apps/api 1195 pass, 0 fail.
- New tests: `packages/engine/tests/answer-quality-2dec.test.ts` (13), `packages/engine/tests/pl-guest-own-question.test.ts` (4, including a fail-closed case with no judge verdict and a name the judge missed).
- Review: two blind reviewers (guest-privacy path). No blocker. All should-fix items fixed before the commit, except one left on purpose: the explore and tool nodes do not use the judged question (they stay topic-only, which leaks nothing).
- Exposure scan of every added line 37c98625..d26f85cc: no real email address, connection string, password or key. The only hits are a made-up phone number and someone@example.com inside the privacy test that proves they never leave.

Push gate: `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --push-gate`, run unpiped, printed `push-gate: no green stamp for 2dea9578…` and exited 1. Maker LITE (D-120) writes no stamp; D-151 overrode it.
Push: `git push vidysea HEAD:main` printed `37c98625..d26f85cc  HEAD -> main`, exit 0. The time read right after it: 2026-12-02T22:37:56+05:30. Fast-forward, no force, no hook skipped.

Not human-vetted yet: the new Hindi and Hinglish greeting and sign-in lines (marked in code). A Hindi speaker should read them.
Left open for the next batches: see the plan's batch list (speed, follow-up context, signed-in gaps, Hindi script guard, forum sources).
Decision entry: D-186.
