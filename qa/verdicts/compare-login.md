Verdict: PASS
Cycle checked: 1
Policy-Version: proportional-verification/2026-11-22.19
CHECKED-STATE: `aec51f95c89c0cb2de08de9829958a21946c798b`
Tier: L

**CHECK-PLAN:** Independent B2 verification of Hindi Course Compare routing, invitation settings, source accuracy, guest isolation and identifier masking.

**SCOREBOARD:** 1/1 criterion passed.

| Evidence | Result |
|---|---|
| Independent engine probes, six Hindi variants × both invitation settings | 12/12 PASS |
| Anonymous API graph dependency probes | 4/4 PASS |
| Exact noun exemptions and unrelated privacy controls | 14/14 PASS |
| Reused `cmp-green1-engine.tap` | 284 passed, 0 failed |
| Reused `cmp-green1-api.tap` | 54 passed, 0 failed |

All independently exercised direct requests returned `ok` with the correct `/course-compare` source, no automatic navigation and zero model calls. Disabled invitations suppressed sign-in guidance and signed-in cards. Names, contact numbers and additional personal text retained masking.

**Commands and evidence**

- `git rev-parse HEAD f3145729 ade21b39` confirmed the requested revisions.
- `git diff f3145729 HEAD -- apps/api/tests packages/engine` confirmed the five-file repair.
- `Get-FileHash` confirmed all six supplied source and manifest hashes.
- `node --import tsx --input-type=module -` executed the independent synthetic probes from `packages/engine` and `apps/api`. API counters recorded four `answered` events with zero forbidden writes.

**Falsification[B2]:** Loaded the original `classify.ts` and `catalog.ts` from `git show f3145729:<path>` in memory. The golden assertion for `प्रोग्राम की तुलना कहाँ करें?` failed with `[NAME] की तुलना कहाँ करें?` and an undefined route. Restored HEAD passed the same assertion and resolved `course_compare`. No files changed.

**FAILURES:** None.

**REMAINING:** None within the requested scoped check. The shared test-lock attempt timed out, and escalation approval failed. The TAP totals above are reused evidence. Independent checks ran directly in memory. No full suite was run.

**LIVE-BROWSER:** Outside the authorized local synthetic scope. Hosted verification remains pending.

**ISSUES-WRITTEN:** None. Coordinator owns verdict recording.

Metrics: start=2026-12-17T14:25:55+05:30 end=2026-12-17T14:30:03+05:30 wall_min=4.13 agent_min=unavailable blocked_min=0.22 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=34 check_min=4.13 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
