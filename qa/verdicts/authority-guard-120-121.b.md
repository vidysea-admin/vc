# authority-guard-120-121 — independent blind checker B

CHECK-PLAN: A1 atomic selector/legacy/tenant controls → affected DB tests + remove-selector falsifier; A2 private graph-to-summary wiring and zero stale leaves → affected persistence tests + drop-wiring falsifier; A3 original authority through materialized reads/recovery/inspect/winners → affected erasure-fence tests + omit-final-authorization falsifier; A4 compatible replay/legacy/concurrency/deadlines → affected positive controls + rotate-on-replay falsifier; A5 bounded regression/types/source scope → four affected files, DB/engine types, validator, hash/diff audit + schema-type falsifier. Library-only synthetic audience: counsellor approval/replay and student erasure/re-enrolment. No full suite or live surface.

Cycle checked: 0
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
VERDICT: PASS
Scope: the approved smaller seven-file guard and A1–A5 only, with the explicit P1/P2 limitations below. No T052 release approval, full privacy closure or issue closing.

## Readiness, independence and identity

- Observed maker `Status: ready-for-check` and `Phase: ready-for-check` before acceptance. Manifest: `qa/manifests/authority-guard-120-121.md`. This is its first scoped submission; historical T052 cycles remain unchanged.
- Root: `D:/vc/.worktrees/vc-completion`; HEAD `52a877e8bf1e7242ba4072617b700b44e9eb5748`. The protected root checkout was not used for execution or mutation.
- Verified original plan SHA256 `31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa` and independent plan-review SHA256 `873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba`. Read supplied plan/review evidence and applicable architecture, D-012/D-016, contract, adapter and pinned manifest. Plan approval and maker green runs were not counted as my acceptance.
- Installed checker SHA256 `835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1`; maker SHA256 `236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39`. Own `node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --policy-check` output: `proportional-verification/2026-10-19.17 targets=2 drift=0 mode=--policy-check`.
- SERIAL: this task explicitly forbids recursive delegation. I read both specialist skill routers and installed senior-software-engineer/data-engineer role instructions and performed their relevant source/data lenses myself as the fresh independent checker. No specialist-agent execution or separate agent verdict is claimed. Tests/types used the existing machine-wide `scripts/vc-testlock.sh`; no peer oracle, verdict, checkpoint or evidence was inspected or reused.
- Own evidence/copy prefix, abbreviated `E` below: `qa/evidence/authority-guard-120-121.b-20261111/`. All execution was in `E/copy`. External dependencies were reused read-only through junctions; each copied package's `@vc` links resolve to copied workspace packages, so DB mutants also affect engine execution. No dependency installation occurred.
- CHECKED-STATE: maker identity `0612691a49e8be3d08d9f25405cb0f75eb6eb5891cdd59a1a250eef5895fbe9d`; all seven raw hashes below independently match. `E/state.b.json` records the 266-file snapshot, actual argv/cwd, runtime, each terminal exit/duration and each command-log hash. `E/audit.b.json` verifies all 266 original and copied files remained byte-identical to that snapshot, all 13 maker supporting-input pins match, plan/protocol pins match and scoped `git diff --check` exits 0. Node v24.13.1; Windows runtime is recorded in that audit.

| File | SHA256 |
| --- | --- |
| packages/db/src/collections.ts | c34396cf0423411064af8639f0efbd0fc68fe712f85083444af0a9f7bcef33de |
| packages/db/src/facts.ts | acc3c1b81b68cd74935374c88a851f5b8e45ead5fe38e12fda7aac7b82a344d7 |
| packages/engine/src/scribe/nodes.ts | a06b771b9ab9063b99397060b06f4872cb2b1bca96e98c78c8a60e1a70f5449a |
| packages/engine/src/scribe/graph.ts | 5d209721bb30f002d41828809003345c8212b1f49aa5fbca833ecb5fc72a662d |
| packages/db/tests/facts.test.ts | febbda3910273a787eb9544583926f1da31c6df0f9217e002461184ab511605d |
| packages/engine/tests/scribe-persistence.test.ts | 550bbcc55413bbbcf0bcb7efba7a15af548d597411dde63185beccc86972e4c5 |
| packages/engine/tests/scribe-erasure-fence.test.ts | 273338ae88b396e5636109cb1eef9c5c8a92946381a42c92d530c7533105219d |

## Own affected execution

Exact common command prefix: `"C:/Program Files/Git/bin/bash.exe" D:/vc/.worktrees/vc-completion/scripts/vc-testlock.sh`. Cwd: `D:/vc/.worktrees/vc-completion/qa/evidence/authority-guard-120-121.b-20261111/copy`. Append each payload below. Full stdout/stderr and terminal statuses are in the named logs; exact argument arrays are retained in `state.b.json`.

| Payload | Own result | Log under E |
| --- | --- | --- |
| `pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts` | exit 0; 74 tests, 74 pass, 0 fail/cancelled/skipped | db-green-local.b.log |
| `pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` | exit 0; 66 tests, 66 pass, 0 fail/cancelled/skipped | engine-green-local.b.log |
| `pnpm --filter @vc/db typecheck` | exit 0; `tsc --noEmit` | db-types-green-local.b.log |
| `pnpm --filter @vc/engine typecheck` | exit 0; `tsc --noEmit && tsc --noEmit -p evals/tsconfig.json && tsc --noEmit -p scripts/tsconfig.json` | engine-types-green-local.b.log |
| `python contracts/verify_contracts.py` | exit 0; `verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity` | contracts-green.b.log |

Initial sandbox launches of the four pnpm commands exited 127 (`pnpm: command not found`); no test/typecheck ran in those attempts. They remain recorded as `db-green`, `engine-green`, `db-types-green`, `engine-types-green`. Approved normal local execution resolved this environment issue. The validator's vacuous PASS is not privacy evidence.

## Required independent falsification floor

Exactly one named falsifier per A1–A5, serially applied in my private copy. Every selected instrument passed immediately before mutation, failed as below, then its source bytes were restored in `finally` and compared exactly. The final 266-file audit also proves restoration. No original product/test file was edited. `E/floors_b.py`, `E/floors.b.json` and the paired `<label>-green.b.log` / `<label>-red.b.log` preserve exact mutations, commands and outputs.

| Criterion / label | Copied change and exact payload after the common prefix | Intended RED reached |
| --- | --- | --- |
| A1 / A1-selector | Remove only the actual summary update's incarnation predicate. `pnpm --filter @vc/db exec tsx --test "--test-name-pattern=ISS-120 A1: a held STALE" tests/facts.test.ts` | exit 1; 1 test fails at facts.test.ts:901: `the stale write must not succeed` |
| A2 / A2-private-wiring | Pass `undefined` instead of the private expectation to recordApprovedSessionSummary in writeApproved. `pnpm --filter @vc/engine exec tsx --test "--test-name-pattern=ISS-120 A2 graph:" tests/scribe-persistence.test.ts` | exit 1; 1 test fails at scribe-persistence.test.ts:768: `no stale facts`, actual 2 vs expected 0 |
| A3 / A3-final-publication | Omit only readOutcome's post-materialization authorization. `pnpm --filter @vc/engine exec tsx --test "--test-name-pattern=ISS-121 A3: the same race" tests/scribe-erasure-fence.test.ts` | exit 1; 1 test fails at assertNotAwaiting:346 / call:406: old `awaiting_approval` request returned instead of fenced/refused |
| A4 / A4-replay-rotation | Move ensureScribeSessionRow's marker from `$setOnInsert` to `$set`, rotating on a legitimate extra-thread replay. `pnpm --filter @vc/engine exec tsx --test "--test-name-pattern=ISS-120 A4: normal" tests/scribe-persistence.test.ts` | exit 1; 1 test fails at scribe-persistence.test.ts:792: same-row incarnation unexpectedly changed |
| A5 / A5-schema-types | Change SessionDoc.incarnation from optional string to optional number. `pnpm --filter @vc/db typecheck` | exit 2; real schema/filter compatibility errors TS2322/TS2339/TS2345 in facts.ts:698,723,823,893; no setup/import failure |

No mutant timed out. All five green-before commands exited 0. All four behavioral REDs had 1 test / 0 pass / 1 fail / 0 cancelled; the fifth was a compiler falsification. No full suite, extra mutation campaign or shared oracle was used.

## Source and data findings

- **Senior engineering lens:** approved behavior replaces a session/student-only summary predicate and insufficient outer publication scope with an atomic original-row selector plus invocation-private authorization. `collections.ts:122`, `facts.ts:688/:710/:792/:891`, `nodes.ts:1642`, and graph capture/authorize/read/recovery/inspection callers were reviewed. UUID stamping is insertion-only; exact ensure return shape remains. Missing capture is distinct from explicit absent legacy `null`; unreadable/malformed identity refuses. Graph/DB/tenant/student/session/thread binding is private AsyncLocalStorage authority, never graph State, approval payload or externally supplied checkpoint permission. Pre/post write checks retain one original capture and deadline; owned summary undo keeps its own timestamp and row predicate. The limited cleanup guard avoids intentionally applying old cleanup to a detected replacement. No new in-scope defect found; the broader cleanup ownership limits below remain.
- **Data engineering lens:** direct and real graph held-summary controls execute real erasure request → double confirmation/approval → purge → verified receipt with totalRemaining 0 → persisted old checkpoint absent → simulated technical fence release → identical public consent regrant → same-ID/thread winner. Settling the stale summary leaves 0 stale facts, 0 edges, 0 old claims and byte-identical winner row/checkpoint. This covers the held-summary window only. Cross-student/cross-tenant reads and writes refuse; stale undo with a matching winner timestamp but different row incarnation preserves the winner. Existing fake `$exists` behavior and tenant predicate injection were inspected; shared fakes were not changed.
- **A3 branch coverage:** own 66-test green includes start final read (missing/recreated row), approval first read, null recovery first read and under-lease reread, duplicate-claim winner, pending/completed inspect, already-resolved return, unreadable identity for start/resume/inspect and six wrong student/session/thread checkpoint controls. Their refusal oracle requires exactly fenced or ProviderAuthorizationRefusedError and checks winner preservation/no stale leaves. This is observed acceptance, not an inference from the plan or a test name alone.
- **A4 regression coverage:** same-incarnation normal approval/written, pending/completed inspect, replay/null recovery, extra thread, legacy absent/absent and concurrent invocations remain green. Affected suites retain no-consent/minimal-crisis behavior, withheld summaries, deadline/retry controls, tenant scope, cited facts and unique-index semantics. Diff inspection found no removed/weakened existing assertion; harness changes strengthen persisted-checkpoint coverage. Product/test diff for this unit remains the four approved product files and three approved tests; unrelated pre-existing peer changes were preserved.

## Explicit residuals and disposition

- **P2 remains open and high severity.** After a successful summary, a held driver inside applyApprovedDiff is not bound to the original row incarnation and stale fact/edge leaves can survive a synthetic fence-release/regrant schedule. Outer refusal and summary undo do not compensate leaves. No P2 repair or claim was made. Canonical follow-up `ISS-authority-guard-P2` is present and open at `qa/issues.jsonl:1001` (read-only verified); no ledger row was written by B.
- **P1 retained by explicit user direction:** the non-secret comparison marker remains in raw SessionDoc export; erasure.ts is untouched. This does not certify full B23.6 or change its wider authority-material prohibition.
- Absent==absent legacy compatibility cannot distinguish two independently recreated unstamped legacy rows. This is not the broader persisted server consent-incarnation writer/B23.2 repair. Existing stale rejection-audit and broader cleanup/creation-ownership limitations remain outside this incremental approval.
- Fence-release tests advance the release input clock. D-016's real 60-second writer deadline plus 30-second margin/90-second minimum hold is unchanged; these tests prove defense in depth under a synthetic schedule, not failure of that real bound.
- ISS-120 and ISS-121 remain open (`qa/issues.jsonl:623/:624`). Historical T052 FAIL/repair/release history is not reset. Root closeout still requires the other blind verdict and its existing governance; I neither inspected nor inferred that result. No source commit/push, production/live/provider/network/secret access, product mutation, architecture/contract/history write or dependency change occurred.

SCOREBOARD: A1–A5 5/5 PASS; affected tests 140/140; five mandatory falsifications 5/5 killed and byte-restored; source/policy/scope pins verified.
FAILURES: none in the authorized smaller guard; retained residuals above are not represented as fixed.
REMAINING: none for this B check. Other blind verdict/root closeout and broader privacy work remain separate.
LIVE-BROWSER: not applicable — library/fake-DB only; no UI/live acceptance authorized.
ISSUES-WRITTEN: none. No new finding beyond the accepted open residuals; no issue closing.

Metrics: start=2026-11-11T14:59:01+05:30 end=2026-11-11T15:06:59+05:30 wall_min=7.97 agent_min=unavailable blocked_min=0.09 suite_runs=10 repeat_runs=5 mutations=5 cycle=0 resumes=0 tokens=unavailable builder_min=28.1 check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=706.480 mutants=5 defects_unit=0 defects_6c=0

Timing scope is the measured QA-copy setup through final integrity audit; earlier read-only policy/source review was not instrumented, so aggregate checker minutes/tokens are unavailable, not zero. Command wall totals 104.712 seconds across 19 invocations (4 unresolved-pnpm launches, 5 baseline acceptance commands, 10 floor commands). suite_runs counts actual test-runner starts; repeat_runs counts the five mandatory green-before rechecks including the typecheck. Full-suite runs 0, owned subprocesses left running 0. This is the separately authorized smaller guard, not a new budget/reset for old T052; no efficiency-target or billing claim is inferred from the partial timing telemetry.

Metadata correction by follow-up checker (format only): check_s=706.480 is the full managed guard-final-b runtime from D:/vc/qa/.delivery/8f6880d48f0d341a6c59ea7f23af3c562a93bb04f7afdf645e420194f116db75.receipt.json (elapsed_ms=706480; SHA256 matches its filename), distinct from the original measured QA-copy-only span above. mutants=5 is supported by B's five green/RED/byte-restored records in E/floors.b.json; defects_unit=0 and defects_6c=0 restate B's zero-new-finding disposition, with all listed residuals retained. This is no new B check, acceptance, cycle or budget reset; parent workflow elapsed and old T052 history remain intact. No efficiency or billing claim.
