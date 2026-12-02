# Push record: PathLynks My Matches and Subject Selection tool lines switched on (PL-35)

Written: 2026-12-02, after the push.
Question: fast-forward `vidysea` (vidysea-admin/vc) `main` from 4c907812 to 37c98625?
Answered: standing release order D-151 (validated feature). Umesh asked earlier today to push what is validated.

Commits: 96a817db (qa note: guest chat id risk), 37c98625 (the change).

What changed: `packages/engine/src/tools/catalog.ts` NO_WIDGET is now {mbbs_guide, my_roadmap}. The PathLynks tools my_matches and subject_selection are offered again. Both ids were added to the closed list in `skills/guest-privacy-judge/SKILL.md`.

Why: the PathLynks tester session ran a signed-in check on PathLynks pre-prod (2 Dec, desktop, test student):
- /my-matches loads and shows the chat launcher.
- /subject-selection redirects (next.config.js) to /career-quest/career-selection, which loads and shows the launcher.
- /my-roadmap goes to /404 until the student has a combined report (platform access rule). It stays off.

Evidence:
- Tests: packages/engine 2491 tests, 2446 pass, 0 fail, 45 skip. tsc clean.
- Tests: apps/api 1195 tests, 1194 pass, 1 fail. The failure is the timing test "kb-direct A2 fix 1" (main.test.ts); that file re-run alone twice passed 60 of 60. This change touches no api file.
- Review: one fresh reviewer, no blocker. Its should-fix (no test of the guest rendering of a re-enabled id) was added before the commit: "(after sign-in)" on the line and the sign-in line at the end.
- Exposure scan of every added line 4c907812..37c98625: no email address, connection string, password or long number.

Push gate: `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --push-gate`, run unpiped, printed `push-gate: no green stamp for 83468cb5…` and exited 1. Maker LITE (D-120) writes no stamp; D-151 overrode it.
Push: `git push vidysea HEAD:main` printed `4c907812..37c98625  HEAD -> main`, exit 0, at 2026-12-02T18:23:51+05:30. Fast-forward, no force, no hook skipped.

Known left open (reviewer nit): the navigate recipe `my_roadmap` (navigate.ts:579) still links /my-roadmap when a signed-in student asks to open it directly. This was already the case before this change. The roadmap fix goes into the answer-quality batch.
Decision entry: D-185.
