# Manifest — authority-guard-120-121
Status: checked-PASS
Phase: checked-PASS
Owner: guard-builder
Goal task: guard-build; bounded ISS-120 / ISS-121 mitigation. T052 is not reopened.
Contract: qa/contracts/counselling-engine.md — B3/B4, B8/B11/B12, B14, B15, B23.3-.7, with explicit retained P1/P2 limits below.
Fix cycle: 0 (first build submission for this scoped manifest; no checker verdict exists for it)
Resumes: 0 for this scoped submission; all historical T052/checker cycles remain untouched.
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
Protocol hashes: maker/SKILL.md=236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39; checker/SKILL.md=835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1
Tier: L — student erasure/current authority and the atomic summary driver selector.
Dual check: required — security/authority. Both independent verdicts are required.
dual-trigger: security packages/db/src/facts.ts:820
Round: 7 source/test files, 5 criteria, original estimate 75 min — held-driver races across DB and engine plus private capture/publication binding.
SERIAL: one owned builder; tests/types serialized with scripts/vc-testlock.sh; no per-helper checker or recursive delegation.
Base / checked state: HEAD 52a877e8bf1e7242ba4072617b700b44e9eb5748; seven owned files were clean on entry, alongside pre-existing unrelated dirty work. Source identity 0612691a49e8be3d08d9f25405cb0f75eb6eb5891cdd59a1a250eef5895fbe9d.
Browser: not applicable — library/fake-DB only; no UI/provider/live surface authorized.
Audience/personas: counsellor approval/replay/recovery and student erasure/re-enrolment; cross-student/tenant isolation.
Terminal: ADVANCED — ready-for-check, never checked-PASS.

## Approval, history and source lineage

- Approved original plan: `qa/.delivery/briefs/authority-guard-120-121-plan.md`, SHA256 `31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa`; historical drafting HEAD `10a43628`.
- Independent plan approval: `qa/verdicts/authority-guard-plan-20261111.md`, SHA256 `873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba`, PLAN APPROVE. This authorizes the seven-file incremental build, not issue closure/release PASS.
- Gate verbatim: `Answered: 2026-11-02T19:09:14+05:30 — approve with defaults (P1 incarnation stays in export as non-secret, no erasure.ts edit; P2 applyApprovedDiff residual window becomes a ledger row) — Umesh, chat (AskUserQuestion)` (`qa/gates/authority-guard-120-121-plan.md`).
- Current user dispatch explicitly resumes this worktree on 2026-11-11 and assigns these seven source/tests plus scoped QA evidence. No new scope/product decision was inferred.
- Imported only the three dirty test diffs from the read-only old nested checkout `.worktrees/authority-guard-120-121`, HEAD `d13f4e5c128cc5aa72c94a7a048067679150e3e2`. Original diff SHA256 `f91437bf0be7f7c097c97a3870f46e191615c85a47dcbd2158afb6c504d322c0` (25928 bytes); `git apply --check --ignore-space-change` succeeded before applying. Its original 366 additions/2 deletions and histories were not edited there. No product file or old dependency tree was copied.
- Existing T052 cycle-0 FAIL, later cycle-2 repair, October release FAILs and pending full acceptance stay historical and unchanged. ISS-120/121 remain open. This manifest does not borrow their model/protocol stamps.
- Architecture, relevant D-012/D-016/D-017 and plan/contracts were read. Brain routing: INDEX -> concepts/langgraph/persistence.md. No architecture/contracts/enforcement/dependency/model settings were changed.

## Exact in-place targets

- `packages/db/src/collections.ts`: `SessionDoc` :122.
- `packages/db/src/facts.ts`: `ensureScribeSessionRow` :688, `readScribeSessionIncarnation` :710, `recordApprovedSessionSummary` :792, `undoApprovedSessionSummary` :891.
- `packages/engine/src/scribe/nodes.ts`: `WriteApprovedOptions` :1570, `writeApproved` :1642.
- `packages/engine/src/scribe/graph.ts`: `sessionInvocation` :84, `authorizeSnapshot` :128, `compileScribeGraph` :334, `readOutcome` :464, `invokeFenceAware` :555, `startScribe` :630, `resumeScribe` :953, `resumeUnderDeadline` :977, `recoverUnder` :1165, `inspectScribe` :1225.
- `packages/db/tests/facts.test.ts`: imported stamp/reader/selector/legacy controls, bounded driver teardown, added tenant/student and owned-undo controls.
- `packages/engine/tests/scribe-persistence.test.ts`: imported direct held-summary and positive lifecycle controls; verified purge helper, real graph approval/held-summary control, owned summary compensation under consent loss with a fact driver that refuses before insertion.
- `packages/engine/tests/scribe-erasure-fence.test.ts`: imported held-publication/resume controls; verified purge helper and old persisted-checkpoint readback, exact fenced/refused result, winner preservation; added negative recovery/lease-reread/inspect/completed/duplicate-winner, unreadable capture, concurrent call and wrong checkpoint binding controls.

## Implementation invariants

1. `SessionDoc.incarnation` is optional; ensure stamps a random UUID only in `$setOnInsert`. Its return is still exactly `{ created: boolean }`. The new reader distinguishes missing rows from explicit legacy `null`; malformed/unreadable identity fails.
2. The actual summary `updateOne` predicate includes the originally captured string or explicit absent-field predicate for legacy. Mismatch -> `SessionRowMissingError` before fact writes. Deliberately omitted direct-library expectation keeps compatibility. Summary undo retains its own timestamp and optional captured incarnation.
3. Separate AsyncLocalStorage carries the original graph/tenant/student/session/thread/row expectation and deadline through the entire public call. No identity/permission field is added to graph State, raw input, approval requests or schemas. Resume/inspect capture the recorded thread row BEFORE the initial checkpoint read; all re-reads/lease/winner branches retain it. Node binding and returned checkpoint subject/thread are checked.
4. Provider/publication choke points recheck row, current consent/fence and pending approved history. Completed own writes compare current authority plus the same row, without requiring pre-write history equality. Before/after write checks use owned summary undo on lost authority even after fence loss. Independent bounded post-check avoids turning an ordinary unfenced deadline into summary deletion.
5. Incarnation refusal does not authorize broad replacement deletion. Cleanup preserves a mismatching replacement, and missing ownership after fence release. The existing missing-row cleanup is retained while the erasure fence remains active (including MemorySaver). Broader T052 cleanup is not certified here.

## Five criteria, selected controls and pre-checks

- A1 — atomic summary identity: stamp-once/return-shape/recreate/thread reader/missing/legacy matrix; held actual summary driver rejects with SessionRowMissingError and winner row byte-equality; cross-tenant/student mismatch; incarnation-aware own-summary undo. DB selector test is honestly a delete/recreate unit control; the actual erasure lifecycle is in A2/A3.
  Tests[A1]: facts.test.ts `ISS-120 A1*`, `ISS-120 A4 positive controls*`; db-scope.test.ts — selector, reader, legacy and tenant controls.
  Pre-check[A1]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts -> passed (74/74), exit 0; exact dirty source hashes and full logs retained below.
- A2 — no stale leaves for the held-summary path: direct writeApproved and actual start -> approve -> held actual summary update -> real request/double-confirm/approver/execute -> verified receipt/zero residue and old persisted-checkpoint readback -> simulated technical fence release -> identical public consent regrant -> same-ID/thread winner recreation. Refusal, zero stale facts/edges/claim and winner row/checkpoint unchanged. Separate refusal-before-fact-insert control proves owned summary undo without a fence.
  Tests[A2]: scribe-persistence.test.ts `ISS-120 A2*` — direct driver, real graph private capture/wiring and owned summary compensation.
  Pre-check[A2]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts -> passed (66/66), exit 0; exact dirty source hashes and full logs retained below.
- A3 — original authority through publication/re-reads: start final materialized state with absent and recreated row; approval first read; null recovery initial and leased second read; read-only pending/completed inspect; completed already-resolved and duplicate-claim winner return; unreadable lookup; wrong student/session/thread checkpoint. Exactly `{ kind: "fenced" }` or ProviderAuthorizationRefusedError, no private result/request; no stale claim/facts and preserved winner row/checkpoint.
  Tests[A3]: scribe-erasure-fence.test.ts `ISS-121 A3*` — all named branches, real fake-Mongo checkpoint purges, teardown/release and 10s bounds on new held controls.
  Pre-check[A3]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts -> passed (66/66), exit 0; exact dirty source hashes and full logs retained below.
- A4 — no false positives: normal approval/written, pending/completed inspect, same-incarnation replay/null recovery/extra thread, legacy absent/absent; concurrent original call vs another row; existing no-consent/crisis, withheld summary, tenant scope, cited facts/unique indexes, shortened/unfenced deadlines remain green.
  Tests[A4]: facts.test.ts `ISS-120 A4*`; scribe-persistence.test.ts and scribe-erasure-fence.test.ts existing positive controls plus `ISS-120 A4*`/`ISS-121 A4*`; db-scope.test.ts.
  Pre-check[A4]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts ; "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts -> passed (140/140), exit 0; exact dirty source hashes and full logs retained below.
- A5 — bounded regression and independent readiness: four affected files only, DB+engine types and validator through project lock. No full monorepo suite. Product/source diff limited to the seven named files; QA writes scoped here. Independent security dual checking remains the root's next step.
  Tests[A5]: B, E, DT, ET, V; scoped `git diff --check`; source/hash and scope readback.
  Pre-check[A5]: 52a877e8bf1e7242ba4072617b700b44e9eb5748 "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts ; "C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts -> passed (140/140), exit 0; exact dirty source hashes and full logs retained below.

## Exact final commands and terminal output

- B: `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts` -> exit 0; tests 74, pass 74, fail/cancelled/skipped 0. Full compact log: `qa/evidence/authority-guard-db-ready-20261111.txt`.
- E: `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` -> exit 0; tests 66, pass 66, fail/cancelled/skipped 0. Full compact log: `qa/evidence/authority-guard-engine-ready-20261111.txt`.
- DT: `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db typecheck` -> exit 0; tsc --noEmit. Full compact log: `qa/evidence/authority-guard-db-types-ready-20261111.txt`.
- ET: `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine typecheck` -> exit 0; tsc --noEmit && tsc --noEmit -p evals/tsconfig.json && tsc --noEmit -p scripts/tsconfig.json. Full compact log: `qa/evidence/authority-guard-engine-types-ready-20261111.txt`.
- V: `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh python contracts/verify_contracts.py` -> exit 0; verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity. Full compact log: `qa/evidence/authority-guard-contracts-ready-20261111.txt`.

All commands ran from D:/vc/.worktrees/vc-completion using normal escalated local access because sandbox bash could not find pnpm. No install, external DB, model/provider call, secrets or live service was used. Node v24.13.1. Every test/typecheck/validator used the project lock.

Red commands (same lock prefix, product changes reversed only from this build and restored immediately in finally; no other dirty work reverted):

- `pnpm --filter @vc/db exec tsx --test --test-name-pattern='ISS-120' tests/facts.test.ts` -> exit 1, 3/0/3 tests/pass/fail. `qa/evidence/authority-guard-db-red-20261111.txt` (unchanged product; new reader absent, actual stale driver accepted and expectation rejection missing).
- `pnpm --filter @vc/engine exec tsx --test --test-name-pattern='ISS-120|ISS-121' tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` -> original 7/2/5; strengthened 18/3/15; final lifecycle 19/3/16; all exit 1 and uncancelled. Logs `authority-guard-engine-red-20261111.txt`, `authority-guard-engine-strengthened-red-20261111.txt`, `authority-guard-engine-final-controls-red-20261111.txt` under qa/evidence. Initial unchanged source was tested before any product implementation.
- `pnpm --filter @vc/engine exec tsx --test --test-name-pattern='wrong ' tests/scribe-erasure-fence.test.ts` -> exit 1, 6/2/4; `qa/evidence/authority-guard-binding-red-20261111.txt`.
- Saved reversible product patches: `qa/evidence/authority-guard-implementation-20261111.diff`, then `qa/evidence/authority-guard-binding-product-20261111.diff`. Final source is restored and hash checked; no baseline mutation remains.

## Failed/repair/probe history retained (not release evidence)

- Initial affected engine run: 59 tests, 58 pass / 1 fail, `qa/evidence/authority-guard-engine-affected-20261111.txt`. Regressing cleanup hunk was reverted to the pre-change function, then its guard replaced in place: purged/missing row under active fence still needs MemorySaver cleanup; mismatched replacement/unfenced missing ownership must preserve the winner. Focused failed-control + winner recheck: 15/15, `authority-guard-engine-cleanup-repair-20261111.txt`; later final 66/66 covers it.
- Extra post-summary consent-loss exploratory schedule: 20 tests, 19 pass / 1 fail, `qa/evidence/authority-guard-engine-strengthened-green-20261111.txt`. Owned summary was removed and refusal returned, but 6 fact/edge leaves had already landed. This retained evidence concerns the deferred post-summary leaf-authority/ownership limit; it is not evidence that the separate P2 exact held-fact/recreated-row schedule is fixed. The newly authored compensation control was corrected to refuse the fact driver BEFORE insertion and keep its zero-leaf assertion; 1/1 then final 66/66 green. No old assertion was removed and no P2 product change was added.

## Retained limits and root-owned next actions

- P2: a held fact driver INSIDE applyApprovedDiff AFTER summary success still lacks original row authority. Regrant/recreation after simulated fence release can allow stale fact/edge leaves. Outer refusal/summary undo is not leaf compensation. Do not close ISS-120/121 or award full B15/B23 based on these A2 tests. Root must append the dedicated canonical residual ledger row; no issue ID is invented here and canonical bookkeeping was explicitly assigned to root.
- P1: user retains the non-secret comparison marker in raw SessionDoc export; no erasure.ts/export-policy edit. This explicit direction is not a full B23.6 compliance verdict or permission for externally supplied authority.
- Legacy absent==absent cannot distinguish two independently recreated unstamped legacy rows. New ensure-created rows are stamped. This marker supplements current consent/fence/history, not the production consent-incarnation writer required by broader B23.2.
- Existing stale rejection audit and broader created-row/thread cleanup limits remain. D-016 constants and real deadlines/90s technical fence hold are unchanged. Tests advance only the fence-release INPUT clock; they do not show the real hold guarantee failed.
- Root remains responsible for canonical issues/decisions, final fresh security dual checking, and any later release governance. No checker-PASS, T052 reopening, source commit, push, deployment or production action occurred.

## Final identities and installed policy

- `packages/db/src/collections.ts` SHA256 `c34396cf0423411064af8639f0efbd0fc68fe712f85083444af0a9f7bcef33de`.
- `packages/db/src/facts.ts` SHA256 `acc3c1b81b68cd74935374c88a851f5b8e45ead5fe38e12fda7aac7b82a344d7`.
- `packages/engine/src/scribe/nodes.ts` SHA256 `a06b771b9ab9063b99397060b06f4872cb2b1bca96e98c78c8a60e1a70f5449a`.
- `packages/engine/src/scribe/graph.ts` SHA256 `5d209721bb30f002d41828809003345c8212b1f49aa5fbca833ecb5fc72a662d`.
- `packages/db/tests/facts.test.ts` SHA256 `febbda3910273a787eb9544583926f1da31c6df0f9217e002461184ab511605d`.
- `packages/engine/tests/scribe-persistence.test.ts` SHA256 `550bbcc55413bbbcf0bcb7efba7a15af548d597411dde63185beccc86972e4c5`.
- `packages/engine/tests/scribe-erasure-fence.test.ts` SHA256 `273338ae88b396e5636109cb1eef9c5c8a92946381a42c92d530c7533105219d`.

Policy check: `node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --policy-check` -> `proportional-verification/2026-10-19.17 targets=2 drift=0 mode=--policy-check`. Protocol bytes pinned above at readiness; no claim of hook/scheduler firing or adoption by other sessions.
Supporting inputs, LF hashes, source lineage and source identity are recorded in `qa/evidence/authority-guard-state-20261111.json`. Pre-existing schema/HANDOFF/queue/request dirty files were left untouched. Contracts, architecture, enforcement and root source/queue were not edited.

Metrics: start=2026-11-11T14:13:58.444709+05:30 end=2026-11-11T14:42:04.621778+05:30 wall_min=28.1 builder_min=28.1 check_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=14 mutations=3 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=0 mutants=0 defects_unit=0 defects_6c=0. Timing measured from first test attempt; initial instruction/source inspection excluded. This builder timing predates final checker dispatch; final checker timings live in their verdicts.

Format-fixup: checker A readiness metadata (1), 2026-11-11. The previous suite_runs=16 counted scoped runner starts, not full repository suites; full-suite runs were zero. All original scoped/red/repair logs remain. Pre-check lines now use the actual base SHA plus exact commands and the separately pinned dirty source identity. Product/tests/dependencies unchanged. A must validate corrected readiness and its prior complete source/selection/runtime closure; metadata alone does not justify another product-suite run. Preserve A's initial BLOCKED record and its independent evidence. Fix cycle stays 0.

Close-out 2026-11-11: both blind independent coordinator verdicts PASS, cycle0: qa/verdicts/authority-guard-120-121.a.md and .b.md. A original readiness-only BLOCKED retained, corrected within the same workflow/cycle; all prior source/execution identities revalidated before final PASS. A receipt14182e414e5654c155b8392c43357242dc511ab2ae5d7a133319bff15ab7fec5, B8f6880d48f0d341a6c59ea7f23af3c562a93bb04f7afdf645e420194f116db75. Root matched all seven current raw hashes. T062 closes only A1-A5 scoped guard; P1/P2, ISS120/121 and fullT052/B15/B23 remain open. No source edits after acceptance.
