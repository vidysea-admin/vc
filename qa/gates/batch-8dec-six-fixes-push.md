# Push record: batch-8dec six fixes (dev path, option A)

## Pushed
- 2026-12-08T17:48:51+05:30, `git push vidysea HEAD:main` from `D:/vc/.worktrees/batch-4dec-d`, unpiped, no hook bypass.
- `a35cc9a3..8c6fa536`, fast-forward (`HEAD..vidysea/main` empty after `git fetch vidysea`). Exit 0.
- Approval: Umesh via goal-41 (UMESH-SAYS, option A: validate in a visible local browser, push, check on dev-new only, not live).

## Carries
`7d3098ce` (records), `f7dc16cf` + `24925ac1` (fix 1 figures), `194bf399` (fix 2 follow-ups), `2a053ed6` (fix 3 language),
`024b2b15` (fix 4 links), `a769fb9c` (streaming a), `81bed4e9` (release note, settings steps), `8c6fa536` (local
evidence, key record, dev-path note). Per-commit detail and undo: `qa/gates/batch-8dec-six-fixes-release-note.md`.

## Before the push
- Local visible-browser validation, guest only, both pre-prod page keys: 9 of 9 cases pass
  (`qa/evidence/batch-8dec-six-fixes-local/`).
- Production-origin keys narrowed to localhost at 17:44 IST after a read-only traffic check showed no real traffic
  (`qa/gates/partner-keys-narrow-8dec.md`, before/after values and undo).

## Exposure scan
`git diff vidysea/main..HEAD` (2476 lines, screenshots included as binary): 0 addresses outside the 3 safe domains,
0 key patterns (vck_, AIza, sk-, mongodb URL, private key block).

## Build
- Cloud Build check run on `8c6fa536`: started 12:19:59Z, completed success 12:22:22Z, build id
  `7f359cbb-a126-4ff8-bbe8-277ee720c99c` (project vidysea-prod, asia-south1), read from the GitHub check run.
- `/ready` on https://vidysea-prod-vc-5z2zofynhq-el.a.run.app answered `{"status":"ready"}` at 17:52 IST.
- Revision name not read: gcloud is not signed in on this laptop. The live answers below are the proof the new image serves.

## Live (dev only), 17:52-17:54 IST
Visible browser (own Playwright profile), guest, no sign-in, no forms, no OTP or mail, 6 questions.
Evidence: `qa/evidence/batch-8dec-six-fixes-devnew/` (screenshots + results JSON).

| Case | Site | Result |
|---|---|---|
| c1 streaming | dev-new.vidysea.com | "Working on your answer." shown at 8.4 s, answer at 9.2 s (PCM). PASS |
| c2 streaming, Hinglish | preprodpathlynks.vidysea.com | "Aapka jawab taiyaar ho raha hai." at 12.3 s, Hinglish answer at 13.9 s. PASS |
| c4 fix 1 | dev-new | €11,904 / €992 per month with the German Missions in India line, checked 5 Dec 2026, and its link. PASS |
| c6 fix 3 | dev-new | "career library kholo": Hinglish reply naming Career Library. PASS |
| c7 fix 4 | dev-new | "Where is the GPA calculator": names GPA Calculator (after sign-in). PASS |
| c8 fix 4 | dev-new | "How do I talk to a counsellor": Contact, Counselling and Packages & Pricing named as buttons. PASS, see note |

Notes:
- The lead line now shows on the live sites (it did not before this batch for a plain study question).
- Time to first line on live is 8 to 12 s (local 5 to 7 s): the safety screen and judge are still on the slow path.
  The two Cloud Run settings in `qa/gates/d231-fast-guard-settings-steps.md` are Umesh's and unchanged.
- c8 display (not from this batch): on the site's own origin the widget turns same-site links into buttons and cuts
  them out of the text, leaving "described at." and "are on." The same reply on localhost shows the full links.
  Follow-up item for the next batch.

## Rollback
`git revert --no-edit a769fb9c 024b2b15 2a053ed6 194bf399 24925ac1 f7dc16cf`, then the same push (about 3 min to
deploy). Keys: the undo in `qa/gates/partner-keys-narrow-8dec.md`.
