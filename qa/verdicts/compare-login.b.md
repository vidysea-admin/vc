# Verdict: PASS

Cycle checked: 1
Policy-Version: proportional-verification/2026-11-22.19
HEAD: `aec51f95c89c0cb2de08de9829958a21946c798b`
Repair base: `f314572987f03b0f03dbf902c18570b5e2d25cf1`

**CHECK-PLAN** — T-077 B2, Tier L. Independent Hindi guest guidance and privacy-mask verification without a privacy judge.

**SCOREBOARD** — 1/1 affected criterion passed.

| Check | Result |
|---|---|
| Focused engine tests | 2/2 PASS |
| Independent Hindi guest replies | 8/8 PASS |
| Independent masking falsification | 1/1 PASS |
| Reused engine TAP | 284/284 PASS |
| Reused API TAP | 54/54 PASS |

All eight synthetic replies returned `ok`, cited `/course-compare`, omitted automatic navigation and thread IDs, and made zero model calls. Invitations enabled produced accurate Hindi sign-in guidance. Invitations disabled produced neither sign-in guidance nor a signed-in card.

The independent falsification appended a second Hindi question containing a synthetic name and phone number. The location matcher rejected the combined input and masking preserved both `[NAME]` replacements and `[CONTACT]`.

**CHECKED-STATE** — All six supplied file hashes matched. Reviewed `git diff f3145729 HEAD -- packages apps` and the original release routing changes. HEAD remained unchanged.

### Commands and evidence

From `packages/engine`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="Vidysea Compare requires|only an exact Hindi" tests/tool-catalog.test.ts tests/fix-10dec-hi-subject-mask.test.ts
```

Output `# tests 2`, `# pass 2`, `# fail 0`.

Independent `node --import tsx --input-type=module -e` probe using `runStudentTurn`, `maskGuestIdentifiers` and `toolLocation` returned `OK 8 replies, zero provider calls, 1 negative`.

From `apps/api`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="Vidysea guest answers" tests/anonymous-route.test.ts
```

Fresh API execution was blocked by sandbox `EPERM` at `anonymous-fixtures.ts:47`. The approval request failed. Reused the authorized `D:\vc\.tmp\cmp-green1-api.tap` evidence, which explicitly passes the affected case at line 33. The corresponding engine cases pass at lines 112 and 1572 of `cmp-green1-engine.tap`.

**FAILURES** — None identified in the assigned repair scope.
**REMAINING** — No mandatory scoped checks outstanding under authorized TAP reuse.
**LIVE-BROWSER** — Not applicable. Local synthetic scope only.
**ISSUES-WRITTEN** — None. Coordinator records the verdict.

Metrics: start=2026-12-17T14:25:53+05:30 end=2026-12-17T14:27:08+05:30 wall_min=1.25 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=34 check_min=1.25 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
