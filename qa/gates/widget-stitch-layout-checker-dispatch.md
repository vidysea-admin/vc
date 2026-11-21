# Gate: widget-stitch-layout checker dispatch

Opened: 2026-11-20T22:52:26+05:30 by the maker.
Blocks: widget-stitch-layout (T-068) at `Status: ready-for-check`, fix cycle 0, code `443cb6b6` (first code commit `eb88fec6`), manifest `a1703e4c`. It blocks nothing else.
gate-late: the refusal did not exist at planning; it appeared at the first dispatch.

## Question

The checker and the senior review for T-068 cannot be dispatched from this session. How should they run?

## Why it is blocked

- In auto mode the Agent call is refused: "a hook changed this call's input after auto mode reviewed it". The compact-handoff hook expands the short reference into the full prompt.
- Re-issuing the expanded prompt, as that refusal asked, is refused by the hook itself: "Compact agent handoff required: bounded reference only".
- Each form was tried once on 2026-11-20 and not retried. No workaround was attempted.

## Options

1. (recommended) Umesh switches this session out of auto mode and says "bhej". The maker re-issues both calls and Umesh approves them.
2. Umesh turns the compact-handoff hook off for this session and says "bhej".
3. Umesh runs `/checker` himself in a fresh session on `d:\vc\.worktrees\widget-stitch-layout` (manifest `qa/manifests/widget-stitch-layout.md`, cycle 0). The senior review has already run (see the 13:14 line below).
4. Hold. The unit stays at ready-for-check and nothing is merged.

## How to answer

In chat: `gate widget-stitch-layout-checker-dispatch: 1` (or 2, 3, 4). The maker then appends an `Answered:` line here before acting.

## Ready to send

Handoff bundles for the current state (code `443cb6b6`, manifest `a1703e4c`). They sit under `d:\vc` (the session folder), not in this worktree, and stay valid while the manifest file is unchanged:

- checker: `qa/.delivery/context/1749d05eb7f2d9a42dcb4ea2524a78998e2c7c5821b719f40e0f37335ad45f1b.handoff.json`
- read-only status sweep of main and vc-completion: `qa/.delivery/context/4face01574eca25b50803688608134cfc8f5720957f94945fcaf4393c7ab550a.handoff.json`

Every other bundle named in the lines below (245b8195, 6488f04f, d580d0af, df8cffa8, d04cbcf3) is stale and must not be sent. No senior-review bundle is needed: that review ran on `eb88fec6` and is in `qa/evidence/widget-stitch-layout-senior-review-20261121.md`.

Answered: 2026-11-21T10:36:58+05:30 by Umesh, through approval of the plan `check-what-all-have-flickering-clock.md` (step 1: run the T-068 checker and the senior review from this session). He did not type `gate …: N`; the maker reads the approval as option 1 (re-issue both calls from this session). If the session mode still refuses the calls, the maker records that below and nothing is merged.

Dispatch attempt 2026-11-21T10:39:13+05:30: refused again in both forms. (1) The four `COMPACT_HANDOFF` calls: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it". (2) Re-issued once with the expanded input, as that refusal asked: "PreToolUse:Agent hook error: Compact agent handoff required: bounded reference only". Not retried. The session is still in auto mode, so option 1 needs the mode changed first. T-068 stays at ready-for-check; nothing is merged.

Dispatch attempt 2026-11-21T11:49:13+05:30 (after the Stop hook asked for a review): refused again. (1) Old bundles: "handoff source/prompt identity mismatch" (session folder now spelled with a capital D); both bundles regenerated once for that spelling (senior review d580d0af, checker df8cffa8). (2) New `COMPACT_HANDOFF` calls: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it". (3) Senior review re-issued once with the expanded input, as that refusal asked: "PreToolUse:Agent hook error: Compact agent handoff required: bounded reference only; no copied history". The checker call could not be re-issued (its changed input was not shown). Not retried. T-068 stays ready-for-check; nothing merged.

Answered: 2026-11-21T13:14:43+05:30 by Umesh ("auto mode off kar diya, review bhej"). Both calls accepted at this dispatch with the bundles from the previous attempt (senior review d580d0af, checker df8cffa8): senior-software-engineer review and the T-068 checker are running. T-068 stays ready-for-check until the verdict file exists; nothing merged.

Re-opened: 2026-11-21T18:34:58+05:30. The checker dispatched at 13:14 IST stopped when that session closed; no verdict was written (its notes: qa/evidence/widget-stitch-layout-checker-c0/, untracked). After Umesh typed /maker resume, a fresh checker call (bundle d04cbcf3) and a read-only status sweep (bundle 4face015) were both refused: the session is in auto mode again, same cause as recorded above. Needs Umesh: switch this session out of auto mode. Until then the maker folds senior-review findings 1-4 into the unit (no check is running on eb88fec6) and regenerates the checker bundle on the new commit.

Dispatch attempt, recorded 2026-11-21T19:05:56+05:30: findings 1-4 are folded in (code `443cb6b6`, manifest `a1703e4c`; tests, mutants and the builder's browser run are in the manifest). A fresh checker call (bundle 1749d05e) and the status sweep (bundle 4face015) were sent once, in one message. Both refused: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it". The expanded form was not re-issued this time: the handoff hook refused it on both earlier attempts (10:39 and 11:49 above), and that hook is not to be worked around. Needs Umesh: switch this session out of auto mode (option 1). The maker waits (one wake-up every 30 min, at most 8, one dispatch try per wake-up) and starts no other unit meanwhile. T-068 stays ready-for-check; nobody but the builder has looked at `443cb6b6`; nothing merged.

Heartbeats exhausted, recorded 2026-11-21T23:06:30+05:30: wake-ups 2 to 8 (2026-11-21, 19:41 IST up to this stamp) each sent the checker bundle 1749d05e and the status sweep 4face015 once, in one message. All were refused with the same auto-mode message; the expanded form was never re-issued. The maker loop (one wake-up every 30 min) is now stopped at 8 of 8, so nothing retries on its own any more. T-068 stays ready-for-check at code `443cb6b6`, manifest `a1703e4c`; no verdict file exists; nothing merged. This gate stays open: the next dispatch happens only when Umesh switches the session out of auto mode and says "bhej", or picks another option above. The per-wake record is in `d:\vc\qa\.last-tick` (main tree, uncommitted).

Answered: 2026-11-22T01:48:13+05:30 by Umesh ("auto mode off kar diya, bhej"): option 1. The maker re-issues both calls now, in one message, with the bundles listed under "Ready to send" (checker 1749d05e, status sweep 4face015). The maker loop was stopped at 8 of 8; this answer is a human-invoked tick. T-068 stays ready-for-check until the verdict file exists; nothing merged.
