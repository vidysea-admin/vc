Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `ec6a478285ae79e93464364a2dfb80a8593c1eb0`  
Repair base: `605b5ff3886ea8e455fc04941cd4134eefc2101e`

## Blocking findings

**1. B2 — Unsupported claims survive paired university sources.**

[graph.ts:7047–7075](D:/vc/.worktrees/vc-compare17/packages/engine/src/student/graph.ts#L7047) checks country and subject coverage without establishing support for individual claims.

Using the original question and the supplied Waterloo and Queensland fixtures, the synthetic provider returned:

> Canada accepts every Indian degree. Australia is cheaper.

The response retained both claims with `state=ok`, `answerBasis=web` and two web sources. Spelled-out invented tuition also survived. A Canadian bachelor's programme page satisfied coverage for a master's comparison.

**2. B2/B24 — Ordinary paraphrases bypass the fallback.**

[graph.ts:6963–6974](D:/vc/.worktrees/vc-compare17/packages/engine/src/student/graph.ts#L6963) misses these inputs:

- “How does a master's in computer science in Canada differ from one in Australia for an Indian student?”
- “Compare a master's in CS in Canada and Australia”

Both exposed invented CAD 18,000 and AUD 22,000 tuition without web evidence. The first reproduced through model-only and web-enabled paths.

**3. B24 — Unsupported follow-up options reach the student.**

[graph.ts:7103–7104](D:/vc/.worktrees/vc-compare17/packages/engine/src/student/graph.ts#L7103) retains generated follow-ups after paired coverage. Even with a safe answer body, the response included “Can I assume cheap tuition?” and chips asserting “Australia is cheaper” and “Every degree is accepted”.

The downstream `AnonymousTurnResponseSchema.safeParse` independently accepted both failing response shapes, preserving their messages and chips. [anonymous.ts:1128–1247](D:/vc/.worktrees/vc-compare17/apps/api/src/anonymous.ts#L1128) returns the parsed response.

## Independent verification

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12:|PL-64|FU-3/FU-4" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts
```

**27 passed, 0 failed, 0 skipped.**

PL-64 resides in a separate file, so I also ran:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="PL-64" tests/fix-13dec-signedin-followup-facts.test.ts
```

**1 passed, 0 failed.**

Additional synthetic `node --import tsx --input-type=module -` probes confirmed the failures above and these controls:

| Control | Observed |
|---|---|
| Original question without evidence | Useful checks for both countries, one question |
| Invalid second source | Safe fallback, no web citations |
| Stress | Zero grounding calls, no comparison chips |
| Masked synthetic name | Absent from guidance calls and response |
| Explicit cost measure | Direct cost guidance preserved |
| Original no-evidence paths | One guidance call each |

## Evidence integrity

- `Get-FileHash` matched **25/25** proof entries, including both TAP files. Contract, manifest and pinned maker/checker hashes also matched.
- Red TAP recorded 3 passed and 12 failed before repair.
- Verified engine TAP recorded 648 passed and 5 failed. All five failing test names match the baseline. **Existing budget release hold remains.**
- Verified API TAP recorded 60 passed, 0 failed. API fixtures were not rerun because they write files.
- No live calls, hosted quality assessment, source changes or deployment.

**Required repair:** Cover equivalent degree-comparison phrasing, distinguish degree levels, and prevent unsupported factual assertions and generated follow-ups from passing on title/URL coverage alone. Add adversarial regression tests for the reproduced cases.

Metrics: start=2026-12-18T10:05:45+05:30 end=2026-12-18T10:08:27+05:30 wall_min=2.7 agent_min=2.7 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=35 check_min=2.7 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
