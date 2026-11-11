# Final independent verdict — evaluation-offline-20261111
Cycle checked: 0
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
Owner: eval-final — fresh managed final reviewer, engineering and AI evaluation lenses
VERDICT: PASS

CHECK-PLAN: E1-E6 -> scoped three-file/base review, independent affected tests/types/validator, actual CLI downstream parsing, six isolated GREEN/RED/restored falsifications. Audience: developer CLI; no browser/persona UI walk applies.
Risk: L, single coordinator — changed exclusive writer collision/race behavior at packages/engine/evals/run-eval.ts:255-267; no auth/tenancy/production-write dual trigger.
SERIAL: shared project vc-testlock.sh; all check batches serialized. Only the deliberate two-child CLI admission instrument runs concurrent writers inside its held slot.
SCOREBOARD: 6/6 criteria evidenced; 6/6 named falsifications; no unresolved in-scope failure. Expert benchmark remains NOT-YET-MEASURABLE.
CHECKED-STATE: HEAD/base 52a877e8bf1e7242ba4072617b700b44e9eb5748, dirty three-file feature; source hashes unchanged after verification. Unrelated peer edits preserved.

| Bound source | SHA256 |
|---|---|
| run-eval.ts | 852005be9a84c774ab937a501bf802110ef5ede1af8fc617068a4c0d82124157 |
| run-h2h.ts | 62caa1101b1dde5991d85a19afd3eb9aa34dcb44a286baaebf66aee6e748189c |
| p1-runners.test.ts | 2d32de4f7c0e2562566a7dbfac96d194a3767bc2f1217bd5164b2184063539b3 |

Protocol hashes verified: checker 835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1; maker 236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39. Manifest/plan match supplied hashes. Full input/runtime/source identities: [final-state](../evidence/evaluation-offline-check-20261111/final-state.json).

| Acceptance | Actual independent result |
|---|---|
| E1 | Invalid/conflicting CLI and programmatic options refuse; explicit/default B22-S artifacts retained; real canonical offline CLI JSON/Markdown parsed. |
| E2 | All reference variants remain scoreless, including complete recorded-looking Sapna reference across 113 canonical cases x two personas. Raw outcome/criterion sentinels absent from reports. |
| E3 | Both persona counts/gaps reconcile independently of reference presence; malformed, duplicate, unknown, digest-mismatched and unacknowledged recorded inputs refuse. Custom cases labelled plumbing-only. |
| E4 | Byte-identical duplicate CLI artifacts, independently recomputed report/source hashes, changed-byte identity tests; canonical case alias reads exactly once. |
| E5 | Retained paths/bytes preserved, Windows existing/dangling junction and case-alias checks passed without skips; actual concurrent CLI codes [0,1]; actual reports-parent junction refused; incomplete write leaves no valid JSON completion. |
| E6 | Poison real/fetch seams uncalled, ledger unchanged, --real conflict rejected; provider/default/blinding/budget regressions green. Original real body/default routing tail matches base exactly. |

Actual locked commands and raw outputs are in [review evidence](../evidence/evaluation-offline-check-20261111/review.md): direct installed `tsx --test` on h2h.test.ts + p1-runners.test.ts + real-bodies.test.ts -> 126/126, exit 0; all three engine `tsc` invocations -> exit 0; `contracts/verify_contracts.py` -> PASS by vacuity (no frozen contracts); `check-local.cjs mutations` -> six intended REDs after GREEN and byte restoration; `acceptance-local.cjs` -> CLI consumer/race/ancestry/snapshot checks pass. No full suite. Runtime Node 24.13.1 / tsx 4.23.15 / TS 5.8.3 / Zod 3.25.76.
Falsification: one owned tree per criterion; [six exact edits and results](../evidence/evaluation-offline-check-20261111/mutations.json), source unchanged. E2 deliberately regresses to PASS; the assertion catches it. No TDD red-before history is claimed.
Senior engineering lens: APPROVE for this slice — routing, existing consumers, failure/retention behavior and downstream artifacts verified.
AI evaluation lens: APPROVE for offline collection only — no declared identity can authenticate an expert reference or unlock quality scoring; denominator/completeness/provenance remain explicit. No external model grading occurred.

FAILURES: none in the checked feature.
REMAINING: none for this offline slice. Authenticated expert reference, approved independent grader/denominator and real benchmark are unavailable; this PASS satisfies neither B22 expert quality nor B22-S/release gates.
LIVE-BROWSER: not applicable; developer CLI only.
ISSUES-WRITTEN: none; user prohibits issue/manifest edits.
Execution exceptions: first launch could not resolve pnpm; explicit launcher then attempted an automatic npm registry lookup and failed before tests. Both logs retained; no download/install. Successful checks use existing local runners directly under Git Bash lock. No successful external request or external provider/DB execution is claimed.
Authority: explicit no-recursive-delegation/no-commit handoff overrides skill dispatch and commit recipes. This is one fresh managed reviewer applying both lenses, not two specialist agents; verdict persisted uncommitted. Root product stays paused; no product, manifest, issues, delivery-registry or other checker edits.
Timing: first observed clock sample is 09:30:41Z; earlier instruction loading and dispatch timestamp unavailable. Instrumented window 12.951 min / 777.053 s; affected runner 4.827 s, types 11.088 s, floor subprocess sum 24.944 s, CLI child sum 12.891 s. Dispatch wall and blocked time are not invented.
Metrics: start=2026-11-11T09:30:41Z end=2026-11-11T09:43:38.0532133Z wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=1 repeat_runs=0 mutations=6 cycle=0 resumes=0 tokens=unavailable builder_min=unavailable check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=unavailable mutants=6 defects_unit=0 defects_6c=0
