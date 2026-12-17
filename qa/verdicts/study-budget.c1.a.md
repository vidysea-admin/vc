Verdict: FAIL  
Cycle checked: 1  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `f4a152a3da577b6b776a9115a1c3d8b4f2be12ff`  
Base: `6e9e178eb9b7a8a7aad228e7ee6cf29f143a2f0e`  
Checker: `vc-study-budget-c1-17-a`

### B2 — Unsupported Irish tuition survives eligible follow-ups

**High severity. Reproduced 4/4 on HEAD.**

Use an immediate answered general turn `{q: "Tell me about an MSc in Ireland", a: "Options"}`, an unchanged general privacy verdict, successful empty KB retrieval and mock guidance `Tuition is €77,777 and living costs are €6,666 monthly.`

| Partner | Follow-up | Actual result |
|---|---|---|
| vidysea-dev | What about the cost? | Invented amounts, `ok`, `answered` |
| vidysea-dev | how much does it cost? | Invented amounts, `ok`, `answered` |
| pathlynks-preprod | What about the cost? | Invented amounts, `no_sourced_answer` |
| pathlynks-preprod | how much does it cost? | Invented amounts, `no_sourced_answer` |

All four returned `model_knowledge`. None supplied evidence supporting those prices.

`packages/engine/src/student/graph.ts:5419-5429` accepts `msc` with optional `a` but misses the grammatical `an MSc`. The official replacement at lines 5701–5724 consequently does not run. The conditional amount guard at lines 6943–6947 also leaves these prices intact.

The same failure reproduced with “I want to study for a master's in Ireland”. Both are ordinary general Irish master's study questions.

**Additional boundary evidence.** Rejected latest context and failed retrieval also allowed invented Irish prices in eight targeted cases. These eight reproduced against the base commit using its graph transpiled in memory. This behavior predates cycle 1. Rejected or failed routes must remain ineligible for the verified budget while suppressing unsupported prices.

### Independent verification

Working directory `.worktrees/vc-compare17/packages/engine`.

- `git rev-parse HEAD` confirmed the requested SHA. All three supplied artifact hashes matched.
- `node --import tsx --test --test-reporter=tap tests/understand.test.ts` → 45 passed, 0 failed, 0 skipped, 40.086 seconds.
- `node --import tsx --input-type=commonjs -` with synthetic `runStudentTurn`, `fakeKb`, echo judge and mock providers → 16/16 canonical eligible combinations passed across both partners, both countries, both requested follow-ups, fabricated-price-only and empty model answers. Each had the expected dated figures, official source hosts, one `answered` count, zero gaps and no private-answer marker.
- Independent controls confirmed signed-in exclusion, grounded-answer preservation, critical screening, screening outage and current-question rejection. No private-answer marker reached the guidance provider or KB.
- Minimal MSc falsification through the same stdin command → `unsupported 4 /4`, exit 1.

No full-suite duplication, external calls, source changes, deployment or hosted-site acceptance claim. Official figures were checked against the supplied verified facts.

Metrics: start=2026-12-17T18:06:51+05:30 end=2026-12-17T18:11:13+05:30 wall_min=4.37 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=32 check_min=4.37 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=262 mutants=0 defects_unit=1 defects_6c=0
