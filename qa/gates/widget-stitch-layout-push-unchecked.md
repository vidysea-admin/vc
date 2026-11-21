# HUMAN_GATE: push the widget-stitch-layout branch before a checker verdict

**Unit:** widget-stitch-layout (T-068). Manifest at `ready-for-check`, fix cycle 0, no verdict.
**Raised:** 2026-11-21 by the maker.

## Why this is a gate

- `tick.mjs --push-gate` refuses this tree ("no green stamp"). There is no checker PASS and no 6c pre-push check.
- The checker cannot be dispatched from this session (gate `widget-stitch-layout-checker-dispatch`, still open).
- Umesh asked for a push to the git repo twice on 2026-11-21. The second request came after the gate refusal was reported to him.

## What Umesh had been told before the second request (chat, 2026-11-21, about 07:20 IST)

- The push gate refused: no checker verdict, no stamp. Nothing was pushed.
- The checker cannot run while this session is in auto mode.
- `vidysea-admin/vc` is public.

## The two ways forward (the maker's framing)

1. Take the session out of auto mode, run the checker, push on PASS.
2. Push the branch without a checker verdict, as its own branch, with `main` untouched.

## What a push under option 2 is, and is not

- It is a copy of the branch `wave/widget-stitch-layout` on a remote, under the same branch name.
- It is not a PASS, not a merge and not a release. T-068 stays `ready-for-check`. Only `/checker` can PASS it.
- Remote: `origin` (`umeshsugara-ai/vc`, private), with the company GitHub login. Not `vidysea-admin/vc`: that repo is public and DevOps builds its `main`.
- Pre-push scan of the 23 commits that are not on `vidysea/main` (2026-11-21): no key, token, connection-string or mail-address pattern in the added lines. The only number-like hits sit inside SHA-256 strings.

Answered: 2026-11-21 — way 2, push without a checker verdict — Umesh in chat: "Git repo में push कर दे" (second request, after the gate refusal and the public-repo fact were reported). He did not name a repo or a branch; the maker chose `origin`, branch `wave/widget-stitch-layout`, as the least exposed target.
