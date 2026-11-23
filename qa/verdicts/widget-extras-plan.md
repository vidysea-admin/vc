# Plan verdict: widget-extras (T-073), independent goal-aligned plan check
Plan verdict: CHANGES-NEEDED
Written: 2026-11-22T15:20:24+05:30 by /checker (fresh context; did not write the plan). Subject: `docs/features/widget-extras/plan.md` (U0-U5) against `spec.md` and contract `qa/contracts/partner-chatbot.md` [W5]-[W14] (folded in 3bb43df9).
Practice read: the project's rule is "routine reversible multi-file plans are approved by a fresh goal-aligned checker agent, the maker cannot self-approve" (`qa/feedback-inbox.md:291`, `docs/DECISIONS.md:347`); no fixed verdict path is named, so this file is the place. This is not a PASS of any build; the post-build checker verdict stays mandatory.

## Goal lines checked against
- `.claude/CLAUDE.md` North star: "Explore -> Conclude -> Execute; AI assists, the human decides. It is never a script." The unit is presentation only (theme, layout, a read-only picture of what the student already sees in the list); it adds no decision path and keeps "AI assists. The student decides." in the footer. Aligned.
- Widget rules: textContent only (picture built with createElementNS + textContent, fixed element set); no storage (spy in the matrix test); footer always visible (page rules keep `.foot{flex:none}`, no display:none); crisis stays a crisis block (12-combination test); no external dependency (no matchMedia, no url()). The plan carries each. Aligned.
- Non-goals (`spec.md` "Out of scope", plan "Never change"): chips, 3-step bar, report/upload, API, voice.js, pop-out code all excluded. Inside bounds.
- Buildable by one builder: yes. One product file, U1-U4 serial with one owner, tests first per unit, files listed, never-change list checkable by diff.

## Required changes (the plan does not yet deliver the contract as folded)
1. plan.md / U3 and "Showing it in a real browser" / the real-browser tests: run the full matrix, not two sizes. Contract [W9] needs theme (3) x layout (2) x sign-in (2) = 12 combinations at 360x640, 360x320, 1280x800, 1920x1080 (48 runs, one parametrised loop), plus the hostile sizes 360x300, 400x340, 360x340. The plan has page layout at four sizes and "combined" at two.
2. spec.md WX-18 and plan.md U4 / sizes: "300 x 400" contradicts the rule that the picture is hidden at 420 px height or less. Rewrite: the 10 px text check is run on a taller viewport (for example 360x640) with the panel resized to its 300 px width floor; at 300x400 and 360x340 the picture is asserted NOT displayed; add boundary runs at 420 and 421 px height ([W11]).
3. plan.md / U3 code and tests: add `handle.destroy()` still removes the widget in page layout (close() is a no-op, destroy must not be) ([W8]).
4. plan.md / U2 real-browser dark walk: include the text-box placeholder (`::placeholder`; NOT PROVED if unreachable), disabled controls listed as exempt, and run the walk with a light, a dark and the default partner colour ([W7]).
5. plan.md / "Verify commands" and evidence list: state that a skipped real-browser test is NOT PROVED and a PASS needs 0 skipped; no browser = BLOCKED-CAPABILITY ([W14]). (The `npm test` line is excluded from this verdict, as agreed.)
6. plan.md / U1 existing-test edits: restate that only the version test and literal-colour pin tests may change, each listed with before/after, and any other weakened assertion is a protected change ([W14]).
7. plan.md and spec.md / status lines: the clauses are now folded as [W5]-[W14] in the contract (they say "proposed" and "until the checker folds them in"); update the pointer so the builder reads the contract, not the inbox. Spec WX ids stay as proof names.

Recommended: the maker applies 1-7 (documents only, one round), then the plan is APPROVE on re-read; no human gate needed (reversible, widget-only, no production or outward-facing action).

## Re-read of 2026-11-22T15:45:59+05:30 (after planner commit 1ffcef3e)
Plan verdict: APPROVE
Checked the diff of 1ffcef3e (plan.md, spec.md only) against contract W5-W14, change by change:
1. Matrix: APPLIED. plan U3 and the browser table, spec WX-10: 12 combinations x 4 sizes (48 runs) plus hostile 360x300, 360x340, 400x340 and the Past-chats-open run; matches [W9].
2. Picture sizes: APPLIED and consistent with [W11]. The 10 px text is measured at 360x640 with the panel resized to its 300 px floor; the picture is asserted NOT displayed at 360x340, 300x400 and 420, displayed at 421; "no 300x400 legible case" is stated. The planner's claim matches the contract.
3. destroy() in page layout: APPLIED (plan U3 test and handle note, spec WX-9) per [W8].
4. Dark walk: APPLIED (placeholder with NOT PROVED rule, exempt disabled elements listed, control borders at 3:1, three partner colours) per [W7].
5. Skips: APPLIED (NOT PROVED, 0 skipped for PASS, BLOCKED-CAPABILITY) per [W14]; verify list now names the five test files, no bare npm test.
6. Existing-test edits: APPLIED (only the version test and literal-colour pins, each listed before/after; others protected) per [W14].
7. Status pointers: APPLIED (plan and spec name the folded contract W5-W14; contract wins on a difference).
No new defect found in the diff. Remaining risk is the builder's, not the plan's: the 48-run loop and the placeholder reach depend on the real browser being available. This approves the plan only; the post-build checker verdict stays mandatory.
