# counsellor-panel (T-072): independent plan verdict

Plan verdict: CHANGES-NEEDED
Date: 2026-11-22T15:26:00+05:30. Checker: /checker, fresh context. Plan: `docs/features/counsellor-panel/plan.md` at `0eceb8e1`. This is a plan verdict, not a product PASS.

## Goal lines checked against
- North star, `.claude/CLAUDE.md`: "Explore → Conclude → Execute; AI assists, the human decides. It is never a script."
- B1 (no script), B5 (typed boundaries), B9 (crisis first), B17 (personas), B18, B21 (apps/web is the reference UI; production UI is the client team's) and the non-goal "the production counsellor UI", all in `qa/contracts/counselling-engine.md`.
- `docs/intent.md:36-45` (the counsellor user types).

## Aligned (no change needed)
- Inside the non-goals: reference screen, synthetic demo data, no login, no feedback (T-050), live mode answers 503. The six new files are the ones `a252ce11` added minus the feedback route, each with a stated reason.
- The screen writes no sentence of its own, and hides the engine's escalation text. That fits B1 and the north star.
- Test-first order U1 to U4, single files under the lock, evidence in a named folder, a persona walk per spec user type. One builder can follow it.
- The criterion is now folded as B25.1 to B25.13 in the contract; the plan's CP rows map onto it.

## Required changes (each is a contradiction that makes the proof fail as written)
1. `plan.md` / "Verify commands", the diff guard, and "Never change": the guard runs `git diff --stat integrate/vc-22nov -- ... qa/contracts ...` and must be empty. The checker's fold commit on this branch edits `qa/contracts`, so the guard is red on a correct build. Replace it with B25.10: `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` lists only the 12 named files, and `git log 9256b85a..HEAD -- qa/contracts` lists only checker commits.
2. `spec.md` / CP-16 hostile variant: "a grep for `fetch(` in the new files (none)" contradicts the panel's Refresh button, which must POST to `/api/cards`. Change to B25.9: no external `http(s)://` literal, no node http/https/net import, no `process.env` read; the only `fetch` is the same-origin relative `/api/cards`; plus the browser network log.
3. `plan.md` / row 7 (CardsPanel) vs `spec.md` / CP-2: the plan says "defensive slice to 3 cards", the spec says the panel "refuses" a 4-card result. Follow B25.3: refuse to the unavailable state, never truncate. The same rule applies to a card with no source, a script-like prompt, and a quiet result holding a non-check-in card. Name the 503 `cards_unavailable` outcome in the U3 test list.
4. `spec.md` / CP-5 and CP-6: CP-5 leaves open whether the panel reorders; B25.2 says the panel renders a check-in first. CP-6 says a quiet result with other cards is shown "no more than the result gives"; B25.3 and B25.8 say it is refused. Align both.
5. `spec.md` / CP-7 and `plan.md` / rows 7 and 10: the escalation view carries only the level and the turn id. `message` and `matched` must be absent from the response body and from the view object passed to the client panel (the page source), not only from the markup (B25.4). Put the marker test in U3 and U4.
6. `plan.md` / "Build units": U1 writes tests into `cards-ui.test.tsx` and U2 into `cards-api.test.ts`, but both files are listed as new files in U3 and U4. Say that the first unit that needs a test file creates it.
7. `plan.md` / "Persona walk rule": the voice limit for `gaurav-bhaiya` is a `medium` finding with a Candidates row and is not a blocker (B25.12, [PROPOSED], pending Umesh). State it, so a later checker does not read B17's "high blocks PASS" into it.
8. `plan.md` / "Gates" and the unit table: cite B25.1 to B25.13 as the criterion, not "the proposal".

## Not covered by this verdict
The plan gate's approval is the maker's reading of Umesh's words; he has not read the files line by line. Real counsellors, real data and the Hindi wording are NOT-YET-MEASURED (listed at the end of B25).

## Re-read after commit 7c541308 (2026-11-22T15:48:36+05:30)
Plan verdict: APPROVE

I read `git show 7c541308` (plan.md and spec.md only) against B25.1 to B25.13. Each required change above:
1. Diff guard: applied. plan.md "Verify commands" now runs the path-filtered `git diff --name-only 9256b85a..HEAD` (12 files) and `git log ... -- qa/contracts` (checker commits only), as B25.10.
2. CP-16 fetch grep: applied. CP-16 and plan allow only the same-origin relative `/api/cards`, ban external hosts, node http/https/net, process.env; browser network log added (B25.9).
3. Slice vs refuse: applied. Row 7 "Defensive slice" is gone (0 hits); CP-2 and row 7 refuse to `cards_unavailable`, never cut, including no-source, script-like, quiet non-check-in and droppedCount mismatch (B25.3); U3 test names added.
4. CP-5 and CP-6: applied. Check-in rendered first whatever the order (B25.2); a quiet result with a non-check-in card is refused (B25.3, B25.8).
5. Escalation view: applied. A new `escalated` state carries only level and turnId; message and matched absent from body and view object; marker tests in U3 and U4 (B25.4).
6. Test file creation: applied. cards-ui.test.tsx in U1, cards-api.test.ts in U2.
7. Voice note: applied. The persona rule states a medium finding with a Candidates row, not a blocker (B25.12).
8. B25 cited: applied. The intro, the unit table and a spec mapping cite B25.x; "B25 wins" on conflict.

Gate file `qa/gates/counsellor-panel-voice-persona.md`: it states my B25.12 request correctly (medium finding, Candidates row, default yes, asked and not answered). Not covered: the plan gate is still the maker's reading of Umesh's words, and the voice answer is pending.
