# Gate: kb-content-query checker dispatch (T-069)

Opened: 2026-11-22T10:23:51+05:30
Updated: 2026-11-22T11:11:41+05:30 (the cause changed; the "Why" and "Options" sections below are rewritten, not appended to)
Blocks: T-069 `kb-content-query` only (manifest `qa/manifests/kb-content-query.md`, Status ready-for-check, Fix cycle 0, code d7f95b99, manifest commit 7e63cc68). Nothing else waits on this gate.

## Question
The independent checker and the senior code review for T-069 cannot be started from this session. How should they run?

## Why it is blocked (as of the update above)
- The agent hook in `D:/ai_os` has two parts, and they no longer agree. So every sub-agent call from this session is refused by the hook itself, whether Auto mode is on or off.
  - The helper (`D:/ai_os/.claude/skills/maker/tools/tick.mjs`) has uncommitted changes from another session. For a handoff reference it now answers: "COMPACT_HANDOFF is for Codex/managed runs; Claude agents are not rewritten. Send a fresh agent the polished brief directly".
  - The PowerShell hook (`D:/ai_os/.claude/hooks/agent-model-default.ps1`, last committed 2026-10-18) still requires the helper to return a rewritten prompt (lines 108-111). A direct brief is therefore refused with "Compact agent context verification failed".
- Tried on 2026-11-22: about 11:07 IST with the two handoff references (both refused, first message), and about 11:09 IST with the same two briefs sent directly (both refused, second message). The hook's own log has two `AGENT-CONTEXT-VERIFICATION-FAILED` lines at 11:09.
- Earlier the same day (about 10:04, 10:23, 10:31 and 10:43 IST) the calls were refused for a different reason: Auto mode gave no verdict because the hook rewrote the call after Auto mode had reviewed it. The helper change above looks like a fix for that, landed halfway. This is my reading; I have not read the helper's diff.
- The maker may not check its own work, and only `/checker` can PASS a unit. So the unit stays at ready-for-check.
- Both hook files are enforcement paths outside this repo. I do not edit them without Umesh's approval.

## Options
1. Have the hook change in `D:/ai_os` finished, so that the helper and the PowerShell hook agree again. Then say "bhej". Both calls are sent at once.
2. Say "hook fix ka proposal bana". This session writes the exact change for Umesh to read. It is applied only on his yes, after `/aios-config-auditor`.
3. Run `/checker` yourself in a fresh session on `d:\vc\.worktrees\kb-content-query`.
4. Hold. T-069 stays at ready-for-check.

Turning Auto mode off is no longer enough on its own.

## How to answer
`gate kb-content-query-checker-dispatch: N` (N = 1 to 4), or just "bhej" once the hook is fixed.

## Ready to send
Valid while `qa/manifests/kb-content-query.md` and `mcp/university-kb/src/source-kind.ts` are unchanged; otherwise rebuild them with the generator in the session scratchpad (`handoff/make-t069.cjs`). Which form the hook accepts depends on how its change lands, so both are kept.
- Checker (general-purpose, cycle 0, tier L, one coordinator, verdict to `qa/verdicts/kb-content-query.md`):
  `COMPACT_HANDOFF {"path":"qa/.delivery/context/9c179f478a8321c6df9534026ad0251123aa864e84cbbf8ff443e2459116ee1b.handoff.json","sha256":"9c179f478a8321c6df9534026ad0251123aa864e84cbbf8ff443e2459116ee1b"}`
- Senior code review (senior-software-engineer, read-only, diff da97efbb..d7f95b99):
  `COMPACT_HANDOFF {"path":"qa/.delivery/context/0013985dda2f6925c2089c146bdfe76f130a230756ea1d2845331224d38890e1.handoff.json","sha256":"0013985dda2f6925c2089c146bdfe76f130a230756ea1d2845331224d38890e1"}`
- Direct form: the same brief text is in each of those two files (under `d:\vc`), in `request.shared_instructions` and `request.task`. Each is under 16384 bytes without the embedded source.

## What the checker will find (so the answer is not a surprise)
- B1 to B3 (the search stage) are built and tested: the deployed KnowledgeBase answers 7 of 7 full questions through the real port.
- The plan's outcome line is not met: 0 of 8 full questions got a sourced answer on the anonymous route, at score limits 1.0, 0.75 and 0.5 alike. In all 8 turns where the model was given hits it drafted no claim. This is a separate owner decision (how cited answers should be reached), not part of this gate.
