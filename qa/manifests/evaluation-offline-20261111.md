# Manifest — evaluation-offline-20261111
Status: checked-PASS
Phase: checked-PASS
Owner: root
Task: T-063 — runnable offline counsellor B22 collection
Contract: qa/contracts/counselling-engine.md B22/B13; preserve B22-S.
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
Protocol hashes: maker=236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39; checker=835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1
Tier: L — final checker raised collision/retention scrutiny; no dual security/auth/production trigger.
Fix cycle: 0
Resumes: 0
Dual check: no — offline collection/report tooling, no auth, tenancy, provider or production write change.
Round: 3 existing files, 6 independent criteria, est 25 min; implementation and affected checks about 25 minutes; fresh final check estimated 25 minutes, hard bound 35 minutes with 5 minutes closeout reserve. Historical b22-harness acceptance is unchanged and cannot certify this CLI.
SERIAL: shared project test lock; final checker applies fresh senior engineering and AI evaluation review lenses. No screen/persona UI walks: developer CLI only.
Base: completion HEAD 52a877e8bf1e7242ba4072617b700b44e9eb5748. Unrelated dirty work preserved.
Plan approval: qa/verdicts/evaluation-offline-plan-20261111.md, PLAN APPROVE. User explicitly asked for a framework while the expert reference is unavailable.

## Exact implementation scope
- packages/engine/evals/run-eval.ts: P1Args, RunnerOutcome, parseP1Args, validateH2hEvaluationArgs and optional exclusive branch in writeP1Report. Existing four-argument writers remain unchanged.
- packages/engine/evals/run-h2h.ts: imports/input schema helpers and runH2h offline branch before real/default modes. Existing realH2hBody and default branch untouched.
- packages/engine/evals/p1-runners.test.ts: b22Inputs and eight B22 offline test groups added; existing tests/assertions retained.
No new product file/module, schema package, dependency, model setting, contract, architecture, provider/budget implementation or enforcement edit.

## Acceptance criteria and evidence
E1 CLI/default routing: --evaluation=counsellor-b22 reads canonical T-009 or explicitly custom cases, validates walk/rubric options, writes readable B22 JSON/Markdown. Default and explicit student-b22s preserve prior artifacts and gates. Unknown, duplicate selector, blank, orphan and conflicting flags refuse; programmatic runH2h validates too.
E2 truthful measurement: absent, synthetic, wrong-author, partial AND complete self-declared recorded Sapna references all remain unverified; score null, perCase empty, NOT-YET-MEASURABLE, blocksRelease false. No raw walk outcome/criteria text is copied to reports. Existing low-level grader remains unchanged.
E3 collection validation: both personas report expected/supplied/nonempty/missing/empty independently of rubric absence; strict versioned provenance envelope with timestamp and case digest; duplicate/unknown IDs and malformed input refuse. Recorded walks require --anonymised acknowledgement. Metadata is declared, never authenticated. Custom subsets are plumbing-only.
E4 identity: each canonical path reads one byte snapshot; report ID binds case/walk/reference and relevant implementation SHA256, not clock/destination. Same bytes -> byte-identical JSON/Markdown; changed case/outcome bytes -> different identity.
E5 retention: fresh direct output child of this worktree reports directory only, no traversal/root-product/case-alias/file/link/dangling link overwrite; existing ancestors verified, exclusive leaf reserve plus wx writes. Markdown first, JSON completion last. Later failure leaves incomplete evidence and errors, never destroys prior evidence. No claim of protection against a hostile process replacing verified parent directories during the synchronous write.
E6 offline isolation: never calls provider, DB, real body or spend ledger; enabled real environment does not change this. Existing provider-gate, budget and blinding tests retained.

Tests[E1]: packages/engine/evals/p1-runners.test.ts B22 offline E1; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E1 falsifiers and existing default/grader/provider regression.
Pre-check[E1]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Tests[E2]: packages/engine/evals/p1-runners.test.ts B22 offline E2; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E2 falsifiers and existing default/grader/provider regression.
Pre-check[E2]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Tests[E3]: packages/engine/evals/p1-runners.test.ts B22 offline E3; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E3 falsifiers and existing default/grader/provider regression.
Pre-check[E3]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Tests[E4]: packages/engine/evals/p1-runners.test.ts B22 offline E4; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E4 falsifiers and existing default/grader/provider regression.
Pre-check[E4]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Tests[E5]: packages/engine/evals/p1-runners.test.ts B22 offline E5; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E5 falsifiers and existing default/grader/provider regression.
Pre-check[E5]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Tests[E6]: packages/engine/evals/p1-runners.test.ts B22 offline E6; packages/engine/evals/h2h.test.ts; packages/engine/evals/real-bodies.test.ts — criterion E6 falsifiers and existing default/grader/provider regression.
Pre-check[E6]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts -> passed (126/126), exit 0; qa/evidence/evaluation-offline-ready-20261111.txt.
Pre-check[typecheck]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh  pnpm --filter @vc/engine typecheck -> exit 0; qa/evidence/evaluation-offline-types-ready-20261111.txt.
Test chronology: implementation then added falsifiers and first affected run 126/126; no pre-implementation RED claimed. Independent checker must falsify changed behavior in an isolated copy, preserving the original worktree and retained test outputs. One snapshot refinement followed by final affected rerun. No full repository suite.

## Limits and review request
No expert-quality measurement, reference authentication, independent real grader/denominator approval, recorded real counselling benchmark or release-gate satisfaction. The existing lower-level grading API's historical semantics remain separate. No real model, portal, UI, mail, live DB or production action.
Request fresh completed-feature checker with senior-software-engineer and ai-engineer review, actual reruns of selected checks, diff-scope review, mandatory bounded falsification in an isolated copy and source identity in verdict. Preserve all failed evidence; report concrete file/line behavior for any failure. Do not inspect privacy checker results or alter their seven files. Independent PASS is required before checked-PASS.
Metrics: start=2026-11-11T09:28:58.2723432Z end=2026-11-11T09:28:58.2723432Z wall_min=0 agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=1 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=0 mutants=0 defects_unit=0 defects_6c=0
Timing note: start/end measure this readiness record only; prior root implementation elapsed time was not instrumented and is unavailable.

Readiness metadata normalization: final source hashes unchanged after independent PASS. Two scoped affected runs, zero full suites. Exact dirty hashes remain in qa/verdicts/evaluation-offline-20261111.md; no additional product test run or new acceptance claim from this normalization.

Close-out: independent eval-final VERDICT PASS, cycle0, qa/verdicts/evaluation-offline-20261111.md. Receipt649f32fcc86253dc8aa2d3626dafa83e469fbc07c2ff3705e96aecac81bb4fe0; full managed runtime854.703s. Root freshly matched all three final source hashes; metadata-normalized manifest lint passes. Independent126/126, all engine type projects, actual CLI/downstream/race/ancestry and six isolated falsifiers completed. This closes T-063 offline tooling only; expert benchmark and release gates remain open.
