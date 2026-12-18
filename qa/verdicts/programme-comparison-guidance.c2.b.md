# T-077 · Independent checker B

Verdict: FAIL  
Cycle checked: 2  
Policy: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `98ddce06698026bba822bd9b89d43a7207551509`  
Base: `ec6a478285ae79e93464364a2dfb80a8593c1eb0`

## Check plan

Verify B2/B24 comparison routing, factual grounding, degree relevance, follow-up safety, privacy and downstream anonymous API serialization using synthetic fixtures.

## Blocking findings

**High — Unsupported claims and chips survive alternate comparison wording.**

`packages/engine/src/student/graph.ts:6968–6974,7051,7113–7114,7135`

Reproduced with “How does a master's in CS in Canada stack up against Australia?”

Both grounded and model-only paths returned:

> Canada accepts every Indian degree. Australia is cheaper.
>
> Can I assume cheap tuition?

Both exposed the generated “Every degree is accepted” chip. The grounded response carried `answerBasis: web` with two programme links. The anonymous API schema accepted both responses. A separate synthetic run also exposed invented AUD 22,000 tuition through the fallback path.

`GroundedSource` contains only title and URL (`packages/providers/src/index.ts:1050–1053`). Neither establishes those claims.

**High — Wrong qualification accepted as a master's reference.**

`packages/engine/src/student/graph.ts:6964,7063–7064,7079–7083`

For “Compare a master's in CS in Canada and Australia”, supplied a synthetic Canadian **Postgraduate Certificate in Computer Science** page alongside the Australian master's page.

Both references survived, including the certificate labelled `Canada · computer science`. The anonymous API schema accepted them. The degree matcher treats `postgraduate` as equivalent to master's.

**Medium — Non-comparison preparation question gets overwritten.**

`packages/engine/src/student/graph.ts:6969,6983–6997`

“How do I prepare for a master's in computer science in Canada or Australia?” replaced valid preparation guidance with the fixed comparison and thesis question on both paths. Changing only `or` to `and` preserved the original preparation guidance.

## Verification evidence

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12:|PL-64|FU-3/FU-4" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**58 passed, 0 failed, 0 skipped** in 27.27 seconds.

```powershell
node --import tsx --test --test-concurrency=1 tests/grounding-stress-skip.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/pl-guest-own-question.test.ts
```

**10 passed, 0 failed, 0 skipped** in 16.26 seconds.

Additional in-memory `node --import tsx --input-type=module` probes reproduced all three findings using mock providers and `runStudentTurn`. API projection and `AnonymousTurnResponseSchema.safeParse` followed `apps/api/src/anonymous.ts:1128,1247`.

Canonical master's/CS, `differ`, valid paired references, bachelor's rejection, explicit cost routing, stress and masking controls passed their respective checks.

| Evidence | Result |
|---|---|
| `Get-FileHash` against `vc-t12-c2-proof18.txt` | 25/25 matched, including both TAP files |
| Supplied contract, manifest and protocol hashes | Matched |
| Cycle 2 red TAP | 19 passed, 31 failed |
| Existing engine TAP | 678 passed, 5 failed |
| Existing API TAP | 60 passed, 0 failed |

The five known budget failures remain on release hold. Base and candidate TAP reports contain the same five failing tests. API fixtures and compiler were not independently rerun.

Local synthetic verification only. No source edits, external calls, deployment or hosted-model quality claims.

Metrics: start=2026-12-18T04:46:49Z end=2026-12-18T04:49:28Z wall_min=2.65 agent_min=unavailable blocked_min=0 suite_runs=2 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=159 mutants=0 defects_unit=3 defects_6c=0
