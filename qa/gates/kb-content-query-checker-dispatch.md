# Gate: kb-content-query checker dispatch (T-069)

Opened: 2026-11-22T10:23:51+05:30
Blocks: T-069 `kb-content-query` only (manifest `qa/manifests/kb-content-query.md`, Status ready-for-check, Fix cycle 0, code d7f95b99, manifest commit 7e63cc68). Nothing else waits on this gate.

## Question
The independent checker and the senior code review for T-069 cannot be started from this session. How should they run?

## Why it is blocked
- The session is in Auto mode. Every sub-agent call is refused there: a user-level hook rewrites the call after Auto mode has reviewed it, so Auto mode gives no verdict. The refusal says this is not a judgment that the call is unsafe.
- Tried twice on 2026-11-22: about 10:04 IST (checker and review, both refused) and about 10:23 IST (both refused again, same message).
- The maker may not check its own work, and only `/checker` can PASS a unit. So the unit stays at ready-for-check.
- I cannot change the session's mode, and the hook is an enforcement path that needs Umesh's approval.

## Options
1. Turn Auto mode off in this session and say "bhej". The two calls below are sent at once.
2. Approve a change to the hook so that it checks the handoff reference without rewriting the call. Then Auto mode and sub-agents work together from then on. This is a settings change: it needs `/aios-config-auditor` first.
3. Run `/checker` yourself in a fresh session on `d:\vc\.worktrees\kb-content-query`.
4. Hold. T-069 stays at ready-for-check.

## How to answer
`gate kb-content-query-checker-dispatch: N` (N = 1 to 4), or just "bhej" after turning Auto mode off.

## Ready to send
Valid while `qa/manifests/kb-content-query.md` and `mcp/university-kb/src/source-kind.ts` are unchanged; otherwise rebuild them with the generator in the session scratchpad (`handoff/make-t069.cjs`).
- Checker (general-purpose, cycle 0, tier L, one coordinator, verdict to `qa/verdicts/kb-content-query.md`):
  `COMPACT_HANDOFF {"path":"qa/.delivery/context/5d5e40de307aadaa09fa5502097792aeaaaeda19895d00809db6165ebbbcea40.handoff.json","sha256":"5d5e40de307aadaa09fa5502097792aeaaaeda19895d00809db6165ebbbcea40"}`
- Senior code review (senior-software-engineer, read-only, diff da97efbb..d7f95b99):
  `COMPACT_HANDOFF {"path":"qa/.delivery/context/0013985dda2f6925c2089c146bdfe76f130a230756ea1d2845331224d38890e1.handoff.json","sha256":"0013985dda2f6925c2089c146bdfe76f130a230756ea1d2845331224d38890e1"}`

## What the checker will find (so the answer is not a surprise)
- B1 to B3 (the search stage) are built and tested: the deployed KnowledgeBase answers 7 of 7 full questions through the real port.
- The plan's outcome line is not met: 0 of 8 full questions got a sourced answer on the anonymous route, at score limits 1.0, 0.75 and 0.5 alike. In all 8 turns where the model was given hits it drafted no claim. This is a separate owner decision (how cited answers should be reached), not part of this gate.
