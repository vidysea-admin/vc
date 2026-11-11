# authority-guard-120-121 — independent checker A

Cycle checked: 0
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
VERDICT: BLOCKED
Reason: manifest FORMAT-FIXUP / dispatch readiness. Completed independent behavior, source and data checks found no in-scope product defect; the pinned manifest fails mandatory lint. This is neither a product FAIL nor a coordinator PASS.

CHECK-PLAN: A1 atomic summary predicate/legacy/tenant/owned undo → DB affected suite + A-owned driver control + selector falsifier; A2 held-summary graph wiring/zero stale leaves/winner preservation → persistence suite + wiring falsifier; A3 original capture/publication/recovery/inspect/replay/binding → erasure suite + five independently authored held-state controls + publication falsifier; A4 normal lifecycle/legacy/retry/concurrent isolation → both affected suites + legacy falsifier; A5 exact source/scope → independent pin readback, four-file regression, DB/engine types, validator, type/schema falsifier and pinned-policy/manifest lint.

SERIAL: this fresh assigned checker applied the installed senior-software-engineer and data-engineer instructions itself because the task expressly prohibits recursive delegation. No specialist subagent/model substitution is claimed. The five mutants ran serially in five distinct QA trees. All test/type/validator invocations used the existing byte-copied `scripts/vc-testlock.sh`; no lock setting was changed and no holder was killed. Early affected-engine/type invocations could overlap under the existing lock; they used independent commands, not simultaneous mutants.

## Readiness blockers, exact evidence

`node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --lint-manifest qa/manifests/authority-guard-120-121.md` → exit **1** (`qa/evidence/authority-guard-120-121-a/manifest-lint-a.log`):

```text
ERROR no-pre-check: no green Pre-check for a1, a2, a3, a4, a5
ERROR dual-no-trigger: Dual check: required without "dual-trigger: security|auth|tenancy|prod-write <path.ext:line>"
ERROR builder-suite: suite_runs=16
```

- Manifest lines 53/56/59/62/65 abbreviate commands as B/E and do not provide the required `<sha> <command> -> <result>` green records. Reformat using the actual verified source identity and exact existing commands/results; a readiness claim is not a parseable pin.
- Line 13 requires dual checking but omits its mandatory cited trigger. Add the real security/authority driver line (for example `dual-trigger: security packages/db/src/facts.ts:820`); keep dual checking required. The explicit task and approved plan establish the security scope, but the policy explicitly calls this manifest omission a dispatch blocker.
- Line 110 records `suite_runs=16`. The lint interprets this metric as full-suite runs. The named commands are scoped; I did **not** establish that the builder ran a full suite. Reconcile that metric with the scoped-command record rather than inventing a full-suite justification. No full suite was run by checker A.

The current manifest remains `Status: ready-for-check`, not BUILDING/REPAIRING. Status was verified before any acceptance execution. I cannot repair the manifest under this task's write restrictions. Once corrected, run the same lint and have this checker validate the corrected readiness identity. Reuse the completed behavior evidence only if its recorded source/selection/config/runtime/dependency inputs still match; metadata repair alone does not justify repeating product suites.

## Checked identity and ownership

Checkout: `D:/vc/.worktrees/vc-completion`; HEAD `52a877e8bf1e7242ba4072617b700b44e9eb5748`. Root `D:/vc` was never used as a work location or mutated. Seven source/test raw hashes match the final manifest and my initial snapshot. All **259** tracked source/config/test/lock/script inputs copied at setup remained byte-identical in the original worktree at final readback; all **16** local skill fixtures matched their QA copies. Source digest `edc5c00329add79877018c182444a12ef54f6df14575f5a6e6782941332b7adb` is SHA256 of sorted `path + space + raw SHA256`, joined by LF.

Manifest raw SHA256: `afa4136e0b828f7f2d26b447c4e7ee7a5e1a1e331d3aa01582963ecc31b241d5`. Full input hashes, runtime, commands and final readback: `qa/evidence/authority-guard-120-121-a/identity-before.json` and `identity-final-a.json`. Node **v24.13.1**, Windows, existing installed dependencies only; lockfile and package/TS config hashes are in the input snapshot. No network, provider, live DB or secret values were used.

| Pinned existing file | SHA256 |
| --- | --- |
| `packages/db/src/collections.ts` | `c34396cf0423411064af8639f0efbd0fc68fe712f85083444af0a9f7bcef33de` |
| `packages/db/src/facts.ts` | `acc3c1b81b68cd74935374c88a851f5b8e45ead5fe38e12fda7aac7b82a344d7` |
| `packages/engine/src/scribe/nodes.ts` | `a06b771b9ab9063b99397060b06f4872cb2b1bca96e98c78c8a60e1a70f5449a` |
| `packages/engine/src/scribe/graph.ts` | `5d209721bb30f002d41828809003345c8212b1f49aa5fbca833ecb5fc72a662d` |
| `packages/db/tests/facts.test.ts` | `febbda3910273a787eb9544583926f1da31c6df0f9217e002461184ab511605d` |
| `packages/engine/tests/scribe-persistence.test.ts` | `550bbcc55413bbbcf0bcb7efba7a15af548d597411dde63185beccc86972e4c5` |
| `packages/engine/tests/scribe-erasure-fence.test.ts` | `273338ae88b396e5636109cb1eef9c5c8a92946381a42c92d530c7533105219d` |

Installed maker hash `236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39`; checker hash `835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1`. Independent `--policy-check` → exit **0**, `proportional-verification/2026-10-19.17 targets=2 drift=0 mode=--policy-check` (`policy-a.log`). No claim that hooks fired or another session adopted these pins.

Verified approved-plan hash `31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa` and independent plan-review hash `873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba`. Read those allowed plans, the maker manifest, architecture, D-012/D-016, relevant contract/source/fixtures and the installed reviewer instructions. Neither checker B's verdict/checkpoint/evidence nor any peer oracle was opened or used. The following results are my own executions, not plan approval or builder green.

## Independent execution and reached acceptance

All log paths in this section are under `qa/evidence/authority-guard-120-121-a/`. Commands below ran with cwd `.../copy`, prefixed by `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh`.

| Command after lock prefix | Exit / terminal output | Own log |
| --- | --- | --- |
| `pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts` | 0; tests 74, pass 74, fail/cancelled/skipped 0 | `db-green-a.log` |
| `pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` | 0; tests 66, pass 66, fail/cancelled/skipped 0 | `engine-green-fixtures-a.log` |
| `pnpm --filter @vc/db typecheck` | 0; `tsc --noEmit` | `db-types-a.log` |
| `pnpm --filter @vc/engine typecheck` | 0; main, evals and scripts TS projects | `engine-types-a.log` |
| `python contracts/verify_contracts.py` | 0; `no frozen contracts yet (research phase) -- PASS by vacuity` | `contracts-a.log` |
| `pnpm --filter @vc/db exec tsx --test '--test-name-pattern=checker A independent' tests/facts.test.ts` | 0; named A-owned driver predicate/winner assertion passed 1/1 | `own-db-executed-a.log` |
| `pnpm --filter @vc/engine exec tsx --test '--test-name-pattern=checker A independent' tests/scribe-erasure-fence.test.ts` | 0; named start/resume/recover/inspect/replay controls passed 5/5 | `own-engine-executed-a.log` |

`git diff --check -- <the seven pinned paths>` → exit **0** (`scope-a.log`). Selection is the explicitly approved four-file behavior set and both downstream compiler closures, not an unfiltered suite. MockProvider + real MongoDBSaver over the in-process fake DB/local skill files exercise library behavior; this is not live/API/UX verification.

- **A1 VERIFIED behavior:** actual held `updateOne` rejects stale identity with `SessionRowMissingError`; the full replacement row remains byte-identical. Stamp-once/recreation/return shape, absent-vs-missing, explicit legacy absent/absent and both mismatch directions, omitted direct-call compatibility, tenant/student boundaries and stale owned undo assertions passed. My additional control independently inspects the captured identity in the actual driver selector and checks full winner bytes.
- **A2 VERIFIED bounded behavior:** direct `writeApproved` and real `startScribe → resumeScribe(approve)` hold the actual summary driver across request/double-confirm/approver/purge/verified zero residue/simulated release/regrant/recreation. Assertions reach **0 stale facts, 0 stale edges, 0 stale claims**, exact replacement row/checkpoint preservation and refusal. Summary-before-facts is preserved. The separate post-summary fact-driver window is P2, not covered/fixed by this result.
- **A3 VERIFIED behavior:** missing-row and same-ID/same-thread recreated-row final reads; initial approval/recovery/inspect reads; under-lease re-read; duplicate-winner/already-resolved; unreadable lookup; wrong student/session/thread checkpoint; concurrency controls all passed. Stale calls yield exactly `{kind:"fenced"}` or `ProviderAuthorizationRefusedError`, with no private request/result/summary/facts/decision. My independently authored five-mode controls materialize old state, use the actual purge, assert a new stamped row, and compare replacement row/checkpoint plus zero claim/fact/edge counts.
- **A4 VERIFIED behavior:** normal approval/written, same-incarnation replay/null recovery/extra thread, pending/completed inspect, legacy compatibility, concurrent call isolation and existing deadline/no-consent/crisis/withheld-summary/citation/index/tenant controls passed. Two existing transcript fixtures were changed from MemorySaver to in-process MongoDBSaver; their assertions were retained. No existing assertion was weakened. No fake/contract rewrite was required.
- **A5 TECHNICAL EVIDENCE COMPLETE, READINESS BLOCKED:** 140/140 affected tests, 6/6 A-owned controls, both typechecks, validator, scope/hash readback and five falsification floors complete. Mandatory manifest lint is red as above. Vacuous validator success proves no privacy outcome. No independent coordinator PASS or issue closure is awarded.

Harness history is retained honestly: `engine-green-a.log` and `engine-green-repaired-harness-a.log` are failed attempts due to my QA copy omitting the local `skills` fixtures (ENOENT); the latter attempted repair used the wrong relative copy source. After copying/verifying the fixtures, `engine-green-fixtures-a.log` is the valid 66/66 run. Initial `own-db-a.log` / `own-engine-a.log` matched no A-owned test because the QA authoring script hit Windows default-codepage decoding; these file-level exit-0 results are **not acceptance evidence**. UTF-8 authoring was fixed and the six named assertions were then reached in the `*-executed-a.log` runs. Setup's blocked PowerShell file invocation was replaced with executing the same locally authored scriptblock; no execution policy or security setting changed. No baseline product failure is inferred from these setup attempts.

## Five mandatory falsifications — own serial QA trees

Each criterion used a distinct `mutant-A*` copy. Exact same focused command: GREEN, mutate one cause, intended RED, restore original bytes in `finally`, then restored GREEN. No import/setup failure counts as a killed mutant. Exact argv/cwd/time/hash/log records: `falsification-a.json`; driver: `falsify-a.py`.

| Criterion / falsifier | GREEN → RED → restored exit | Restored byte-identical | RED log |
| --- | --- | --- | --- |
| A1-selector | 0 → 1 → 0 | yes | `A1-selector-red-a.log` |
| A2-wiring | 0 → 1 → 0 | yes | `A2-wiring-red-a.log` |
| A3-publication | 0 → 1 → 0 | yes | `A3-publication-red-a.log` |
| A4-legacy | 0 → 1 → 0 | yes | `A4-legacy-red-a.log` |
| A5-types | 0 → 2 → 0 | yes | `A5-types-red-a.log` |

1. **A1:** omit only the atomic summary incarnation selector. `--test-name-pattern='held STALE recordApprovedSessionSummary|checker A independent' tests/facts.test.ts`: **2 tests, 2 intended failures** — stale write succeeds; A-owned selector assertion sees `undefined` instead of the original UUID.
2. **A2:** omit the captured incarnation at the node-to-summary boundary. `--test-name-pattern='ISS-120 A2 graph' tests/scribe-persistence.test.ts`: **1 test, 1 intended failure**, `no stale facts: 2 !== 0`. This independently distinguishes refusal alone from zero surviving stale writes.
3. **A3:** omit only final `readOutcome` authorization. `--test-name-pattern='checker A independent: start|ISS-121 A3: a startScribe' tests/scribe-erasure-fence.test.ts`: **2 tests, 2 intended failures**; actual old `awaiting_approval` request includes summary/facts instead of exact fenced/refused. My own recreated-row control is one of the failures.
4. **A4:** change the explicit legacy summary predicate from absent to present. `--test-name-pattern='ISS-120 A4 positive controls' tests/facts.test.ts`: **1 test, 1 intended failure**, `SessionRowMissingError` on the legitimate legacy write (`facts.test.ts:926`).
5. **A5:** falsify `SessionDoc.incarnation` type to number. `pnpm --filter @vc/db typecheck`: exit **2**, intended `TS2322` at `facts.ts:698` and selector `TS2345`, not a missing import/tool. Same command was exit 0 before and after exact byte restore.

Test commands use `pnpm --filter @vc/db|@vc/engine exec tsx --test` plus the listed pattern/file; all are lock-prefixed. No additional mutants beyond the five-criterion floor, no full suite, no shared peer assertions.

## Completed engineering and data review

**Senior engineering lens:** the pre-change public call could publish old materialized state after equal public consent/recreation. The changed atomic selector and invocation-private row binding correctly deny the specifically approved stale-summary/publication schedules. Reviewed all four product diffs and three test diffs, `start/resume/recover/inspect/readOutcome/writeApproved`, the tenant wrapper, actual driver predicate, private graph/dependency binding, compensation and API callers (`apps/api/src/server.ts:358/403/415/429/434/1136`). No new field is accepted from raw input/checkpoint/config as authority. No product finding above 80% confidence inside the approved scope. **Lens verdict: Warning — readiness metadata blocked; bounded behavior verified.** This is my lens, not a separately delegated verdict.

**Data engineering lens:** synthetic input is 3 transcript turns and 2 candidate facts; the approved held-summary erased lifecycle requires 0 old session/fact/edge/claim residue before regrant and 0 stale fact/edge/claim writes after release. Assertions check exact independent winner bytes and checkpoint survival, not only final counts. `ensure` keeps one row identity across retry/extra thread; a recreated row differs; tenant/student scopes do not cross. Optional schema has no index/migration, existing library calls may omit expectation deliberately, graph capture never degrades missing/unreadable to legacy. D-012 fact identity/content-hash replay logic is unchanged. No count-loss/growth finding inside this bounded path. **Lens verdict: Warning — P2 remains open and the ready manifest is invalid.** V3.3 portal compression/source-tier instruments do not apply to this counselling race guard.

## Residuals and exclusions preserved

- **P2 remains open** as canonical `ISS-authority-guard-P2` (`qa/issues.jsonl:1001`, read-only). A held driver inside `applyApprovedDiff` after summary success still has no original-session predicate. After simulated release/regrant it can land stale facts/edges; outer refusal/owned summary undo cannot remove leaves it does not own. This guard does not satisfy full B15/B23 or close ISS-120/121/T052.
- **P1 explicitly retained:** raw SessionDoc export at `packages/db/src/erasure.ts:2014` includes the non-secret comparison marker. No erasure/export edit was made or requested here; this is not B23.6 export compliance approval and cannot authorize external permission material.
- Legacy absent==absent cannot distinguish two recreated unstamped legacy rows. This row marker supplements current consent/history/fence; it does not implement the broader persisted server grant-incarnation writer required by B23.2.
- Broad existing cleanup ownership and stale rejection-audit limits remain outside this unit. No check claims full ownership/privacy closure. Real D-016 deadlines and the 90 s technical hold are unchanged; tests advance the **fence-release input clock**, not product time. Synthetic schedule results are defense-in-depth evidence, not a finding that the actual hold guarantee failed.
- No historical T052 budget/cycle reset, issue closing, contract/architecture/history/ledger/manifest edit, product/original-test mutation, root continuation, dependencies installation, commit/push or live/provider/production action. Writes are only this verdict and A-labelled QA evidence/copies. No `/landplane` commit is attempted because this explicit handoff forbids commits/history writes.

SCOREBOARD: A1-A4 behavior verified; A5 technical checks complete, manifest readiness blocked; five of five floor falsifiers rejected with restored GREEN; 0 in-scope product findings; 3 manifest lint errors.
FAILURES: mandatory readiness metadata only; no product FAIL assigned.
REMAINING: maker manifest FORMAT-FIXUP and same-checker readiness validation. Product tests need no rerun if their full input identity is unchanged. Checker B's independent outcome is intentionally unknown; both required coordinator PASSes remain necessary. Full privacy/T052 release obligations are outside this smaller guard.
LIVE-BROWSER: not applicable — scoped library-only fake-DB work; no UI/live access authorized.
ISSUES-WRITTEN: none. No ledger/queue side effects.

Metrics: start=2026-11-11T14:58:22.570888+05:30 end=2026-11-11T15:14:49.790583+05:30 wall_min=16.45 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=14 mutations=5 cycle=0 resumes=0 tokens=unavailable builder_min=28.1 check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=unavailable mutants=0 defects_unit=0 defects_6c=0
Timing scope: `start` is the recorded QA-copy execution marker, after preliminary instruction/source inspection; complete dispatch-to-verdict time was not recorded, so `check_s`, aggregate `check_min` and usage are unavailable, not zero. `builder_min=28.1` is attributed manifest data, not an independent measurement. Five floor mutations are included in `mutations`; extra mutants are 0. Full `suite_runs=0`; 20 scoped test-command executions (including 2 fixture-failed and 2 no-matching-assertion setup attempts), 5 scoped typecheck executions, 1 validator execution; 10 restored/falsified focused test reruns plus 4 harness retries/no-match attempts explain repeat_runs=14. Falsification subprocesses total 50.200 s. No fabricated new allowance for old T052.

Verification tooling note: native `tick.mjs --lint-verdict` returned `tick: unknown or unsupported flag` (`verdict-lint-a.log`). No automated verdict-lint PASS is claimed. A manual parser verified all 20 required pinned Metrics keys and the cycle/policy/status fields; unavailable dispatch/usage telemetry remains explicit.
