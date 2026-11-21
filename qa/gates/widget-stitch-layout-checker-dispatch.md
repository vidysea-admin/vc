# Gate: widget-stitch-layout checker dispatch

Opened: 2026-11-20T22:52:26+05:30 by the maker.
Blocks: widget-stitch-layout (T-068) at `Status: ready-for-check`, fix cycle 0, code `eb88fec6`, manifest `c26d5077`. It blocks nothing else.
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
3. Umesh runs `/checker` himself in a fresh session on `d:\vc\.worktrees\widget-stitch-layout` (manifest `qa/manifests/widget-stitch-layout.md`, cycle 0), and the senior review separately.
4. Hold. The unit stays at ready-for-check and nothing is merged.

## How to answer

In chat: `gate widget-stitch-layout-checker-dispatch: 1` (or 2, 3, 4). The maker then appends an `Answered:` line here before acting.

## Ready to send

Handoff bundles exist and stay valid while the manifest and `apps/widget/README.md` are unchanged:

- checker: `qa/.delivery/context/245b81952f11008877011541795103334379aba03301fdb1a32882d8b101c9ea.handoff.json`
- senior review: `qa/.delivery/context/6488f04fe42ebfa46c12ed17b1eeedc3ffd3dd9f5e7702f1c3c18b1880e8119e.handoff.json`

Answered: 2026-11-21T10:36:58+05:30 by Umesh, through approval of the plan `check-what-all-have-flickering-clock.md` (step 1: run the T-068 checker and the senior review from this session). He did not type `gate …: N`; the maker reads the approval as option 1 (re-issue both calls from this session). If the session mode still refuses the calls, the maker records that below and nothing is merged.

Dispatch attempt 2026-11-21T10:39:13+05:30: refused again in both forms. (1) The four `COMPACT_HANDOFF` calls: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it". (2) Re-issued once with the expanded input, as that refusal asked: "PreToolUse:Agent hook error: Compact agent handoff required: bounded reference only". Not retried. The session is still in auto mode, so option 1 needs the mode changed first. T-068 stays at ready-for-check; nothing is merged.

Dispatch attempt 2026-11-21T11:49:13+05:30 (after the Stop hook asked for a review): refused again. (1) Old bundles: "handoff source/prompt identity mismatch" (session folder now spelled with a capital D); both bundles regenerated once for that spelling (senior review d580d0af, checker df8cffa8). (2) New `COMPACT_HANDOFF` calls: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it". (3) Senior review re-issued once with the expanded input, as that refusal asked: "PreToolUse:Agent hook error: Compact agent handoff required: bounded reference only; no copied history". The checker call could not be re-issued (its changed input was not shown). Not retried. T-068 stays ready-for-check; nothing merged.

Answered: 2026-11-21T13:14:43+05:30 by Umesh ("auto mode off kar diya, review bhej"). Both calls accepted at this dispatch with the bundles from the previous attempt (senior review d580d0af, checker df8cffa8): senior-software-engineer review and the T-068 checker are running. T-068 stays ready-for-check until the verdict file exists; nothing merged.
