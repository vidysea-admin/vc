# T-077 — Programme comparison guidance

Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Tier: L — student-data, dual check required  
SHA: `605b5ff3886ea8e455fc04941cd4134eefc2101e`  
Base: `028f9a3898db2ecc115a18f6ce2e0cad41f058da`

**Scope:** Independent checker A, local synthetic guidance and downstream response handling.

## Acceptance evidence

| Check | Result |
|---|---|
| Shared comparison instructions, degree recognition and tuition comparability | PASS |
| Official examples, missing-evidence guidance and explicit measure priority | PASS |
| Separate follow-up question, length, language, privacy and safety | PASS |
| Requested independent regression run | 16/16 passed |
| Additional synthetic two-source guest turn | 2 sources, 1 question, 1 grounding call, 0 general-provider calls |
| Recorded downstream API evidence | 60/60 passed |
| Proof identity | 24/24 SHA-256 hashes matched, including both TAPs |

`lang.ts:931–942,974` applies the comparison instructions to both answer paths. `graph.ts:6830–6849,6954–6959,7039–7045` retains existing response guards and follow-up handling. `apps/api/src/anonymous.ts:1087–1095,1127–1129,1247` passes the guest request through the graph and validates the returned response.

## Commands and falsification

Independently executed from `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12: Vidysea|PL-64|T-09: both|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

Output: 16 passed, 0 failed, 0 skipped. Exit 0.

Also executed `git rev-parse HEAD`, `git merge-base 028f9a38 HEAD`, scoped `git diff`, `git grep`, `Get-FileHash -Algorithm SHA256`, the policy `tick.mjs --route` check and an in-memory synthetic `node --import tsx --input-type=module` probe.

**Falsification[B2]** — `vc-t12-redmeasure18.tap` contains six intended missing-instruction assertion failures. All six passed independently on the candidate.

**Release hold remains.** Recorded engine results were 630 passed and 5 failed. All five normalized test-name and assertion-error hashes matched across baseline, candidate and broader engine TAPs. No new regression was identified.

**Limitations.** The API evidence was hash-verified and inspected, without rerunning writable fixtures. The comparison rules are prompt instructions. Actual generated factual accuracy, hosted behavior and scrolling remain outside this verdict.

FAILURES: None within the scoped change.  
REMAINING: None within checker A's assigned local scope.  
ISSUES-WRITTEN: None. Read-only handoff.

Metrics: start=2026-12-18T09:38:00+05:30 end=2026-12-18T09:40:12+05:30 wall_min=2.2 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=8 check_min=2.2 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
