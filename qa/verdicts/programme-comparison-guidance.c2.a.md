# T-077 — Independent checker A

Verdict: FAIL  
Cycle checked: 2  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `98ddce06698026bba822bd9b89d43a7207551509`  
Repair base: `ec6a4782`  
Tier: L · Student-data dual check

## Blocking findings

| Severity | Reproduction | Actual result |
|---|---|---|
| High | “Compare a master's in CS in Canada and Australia without picking a winner” | Both web and model paths displayed invented recognition and affordability claims, the generated follow-up question and an “Every degree is accepted” chip. |
| High | Master's comparison with a Canadian postgraduate diploma page and Australian master's page | Both references survived despite the degree mismatch. |
| Medium | “What is the application deadline for a master's in CS in Canada or Australia?” | Both paths replaced the deadline answer with generic comparison guidance. |

**B2 — Unsupported claims.** `packages/engine/src/student/graph.ts:6968–6974` excludes `without` and `winner` indiscriminately. Independent synthetic probes reproduced the first failure with one web call and zero model calls, and separately with zero web calls and one model call.

**B2 — Reference eligibility.** `graph.ts:6963–6966,7063–7064,7083` treats `postgraduate` as sufficient master's-level evidence. The synthetic postgraduate diploma URL was displayed under `Canada · computer science`.

**B24 — Direct-answer priority.** `graph.ts:6969–6974` accepts standalone `or` as comparison intent without protecting deadline questions. The single-country control preserved the deadline answer.

## Verification evidence

| Check | Result |
|---|---:|
| Requested independent rerun | 58 passed, 0 failed |
| Additional safety and privacy rerun | 9 passed, 0 failed |
| Proof hashes including both TAP files | 25/25 matched |
| Supplied contract, manifest and protocol hashes | Matched |
| Recorded cycle-2 red TAP | 19 passed, 31 failed |
| Recorded affected engine TAP | 678 passed, 5 failed |
| Recorded downstream API TAP | 60 passed, 0 failed |

Canonical master's/CS and “differ from” comparisons suppressed invented content. Correct paired references retained safe titles and `model_knowledge`. Bachelor's references were rejected.

The five known budget failures remain on release hold. Their test identities match the supplied baseline and candidate TAP files.

## Commands independently executed

From `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12:|PL-64|FU-3/FU-4" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

```text
tests 58
pass 58
fail 0
skipped 0
```

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="crisis|stress|masked|privacy|personal|safety" tests/grounding-stress-skip.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/pl-guest-own-question.test.ts tests/reply-shape.test.ts
```

```text
tests 9
pass 9
fail 0
skipped 0
```

Also executed `Get-FileHash -Algorithm SHA256`, `git rev-parse HEAD`, shared `tick.mjs --route`, and in-memory synthetic `runStudentTurn` probes using the existing guest fixtures.

Downstream inspection at `apps/api/src/anonymous.ts:1087–1095,1128–1131` confirms the API forwards the engine message, sources, answer basis and UI. API execution evidence was hash-verified without rerunning its writing fixtures.

**Remaining:** Three reproduced defects require disposition. The cycle-2 repair limit is reached. No live browser, hosted backend, model-quality score, source edits or verdict-file writes were performed.

Metrics: start=2026-12-18T10:16:00+05:30 end=2026-12-18T10:20:03+05:30 wall_min=4 agent_min=4 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable builder_min=47 check_min=4 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19

Timing is approximate.
