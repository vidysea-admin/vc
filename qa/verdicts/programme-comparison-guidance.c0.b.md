# T-077 — Programme comparison guidance · Checker B

**Verdict: FAIL**  
Cycle checked: 0  
Policy: proportional-verification/2026-11-22.19  
Tier: L  
SHA: `605b5ff3886ea8e455fc04941cd4134eefc2101e`  
Base: `028f9a3898db2ecc115a18f6ce2e0cad41f058da`

## Blocking finding — B2

**Unsupported programme claims reach students without evidence.** Independently reproduced in three of four synthetic cases using the original T-12 Vidysea guest question.

| Synthetic provider response | Observed result |
|---|---|
| Unsupported web fees, safe model fallback | Correctly returned concrete checks |
| Unsupported web fees, identical model fallback | Displayed invented CAD 18,000 and AUD 22,000 annual tuition |
| Model only, unsupported fees | Displayed both invented amounts |
| Web without sources, invented degree recognition and relative tuition | Displayed unsupported claims |

All three failures returned `model_knowledge` with only catalogue links.

- `graph.ts:7073–7078,7103` conditionally applies the model-only amount guard. This open comparison bypasses it.
- `graph.ts:7014,7043` permits source-free qualitative programme claims.
- `reply-shape.test.ts:285–317` supplies compliant answers, leaving these failure cases untested.

The guard gaps predate this diff. They directly affect the acceptance requirement to provide concrete checks when evidence is unavailable.

## Verification

Executed from `packages/engine`:

```powershell
node --import tsx --test --test-concurrency=1 --test-name-pattern="T-12: Vidysea|PL-64|T-09: both|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts
```

**16 passed, 0 failed, 0 skipped.** All six T-12 cases passed.

Independent `node --import tsx --input-type=module` synthetic graph probe returned exit 1 with `3 of 4 synthetic cases exposed unsupported programme claims`.

- Both prompts contain the required comparison dimensions, fee period, currency, year, evidence fallback and explicit-measure priority. Grounded guidance requests official examples.
- Compliant fixtures preserved two sentences and one separate question. Existing privacy, language, scope and safety instructions remain intact.
- In-memory removal of the comparison instruction produced `true → false → true` for both prompt assertions. Recorded red-before evidence also showed six expected failures.

## Evidence integrity and downstream

`git rev-parse HEAD` confirmed the candidate. `git diff --stat 028f9a38 605b5ff3` showed two files and 43 additions.

`Get-FileHash` matched **24/24** proof entries, all six supplied source hashes and both pinned protocol hashes.

| Recorded evidence | Result |
|---|---|
| Engine TAP `C04CC1FB…6DDAF00C` | 630 passed, 5 failed |
| API TAP `7D4C18C2…1A7AF005` | 60 passed, 0 failed |
| Base versus candidate failures | Zero differences after excluding timing and event telemetry |
| Compiler | Recorded exit 0 |

Inspected `apps/api/src/anonymous.ts:1087–1129,1247`. The API validates and forwards the engine response. Recorded API evidence was used without rerunning writable fixtures.

**Required repair:** enforce the evidence requirement on both answer paths and add negative synthetic regression cases covering unsupported tuition, recognition and named programme examples.

No hosted, scrolling or live-quality assessment. No files modified, external calls or delegation.

Metrics: start=2026-12-18T09:38:00+05:30 end=2026-12-18T09:40:41+05:30 wall_min=2.68 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=8 check_min=2.68 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=161 mutants=0 defects_unit=1 defects_6c=0
