Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `ec6a478285ae79e93464364a2dfb80a8593c1eb0`  
Base: `605b5ff3`  
Tier: L

## Blocking findings

**1. B2 — Common paraphrases bypass the comparison guard.**

`packages/engine/src/student/graph.ts:6963–6976`

Independently reproduced with synthetic providers and zero sources.

| Question | Actual result |
|---|---|
| Compare a master's in computer science in Canada and Australia for an Indian student | Safe fallback |
| Compare a master's in CS in Canada and Australia for an Indian student | Invented recognition, CAD 18,000 and AUD 22,000 retained |
| How do master's programmes in computer science differ between Canada and Australia for an Indian student? | Unsupported claims retained |

Both failing paraphrases also retained the fabricated follow-up question. The web-only probe reproduced unsupported recognition with one grounding call and zero model calls.

**2. B2 — Incorrect degree-level evidence unlocks unsupported claims.**

`packages/engine/src/student/graph.ts:7047–7074,7099–7104`

For the original master's comparison, I supplied a synthetic Waterloo **bachelor's** computer science page and Queensland master's page.

The response returned `state=ok`, `answerBasis=web`, two sources and the following unsupported text.

> Canada accepts every Indian degree. Australia is cheaper.
>
> Can I assume cheap tuition?

Removing the Canadian page restored the safe fallback. Two relevant master's pages also allowed the unsupported recognition claim. Titles and URLs establish neither degree equivalence nor comparative affordability.

## Verification evidence

Independently executed from `packages/engine`.

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12:|PL-64|FU-3/FU-4" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts
```

**27 passed, 0 failed, 0 skipped.**

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="PL-64|grounding:|a guest turn whose typed text is stressed|a crisis, stress" tests/fix-13dec-signedin-followup-facts.test.ts tests/grounding-stress-skip.test.ts tests/reply-shape.test.ts
```

**5 passed, 0 failed, 0 skipped.**

Additional in-memory synthetic `runStudentTurn` probes verified original fallback, explicit cost priority, filtered sources, one-question behavior, stress web suppression and masked-name privacy controls.

| Evidence | Result |
|---|---|
| Handoff source hashes | 5/5 matched |
| Proof file inputs and TAP hashes via `Get-FileHash` | 25/25 matched |
| Maker/checker protocol hashes | Both matched |
| Pre-repair red TAP | 3 passed, 12 failed |
| Recorded engine TAP | 648 passed, 5 failed |
| Recorded API TAP | 60 passed, 0 failed |
| Recorded compiler exit | 0 |

Downstream inspection at `apps/api/src/anonymous.ts:1128,1247` confirms the API serializes the engine message, sources and answer basis. API evidence was hash-verified without rerunning write-producing fixtures.

The five existing baseline failures remain on release hold. No hosted quality or score assessment was performed.

**Required repair:** Cover equivalent comparison phrasings and degree abbreviations, reject mismatched programme levels, and prevent unsupported recognition and affordability claims from surviving paired-source coverage. Add the reproduced cases as regression tests.

ISSUES-WRITTEN: none, read-only handoff.

Metrics: start=2026-12-18T10:05:30+05:30 end=2026-12-18T10:08:08+05:30 wall_min=2.63 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=35 check_min=2.63 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
