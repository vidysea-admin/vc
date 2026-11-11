# Authority guard build handback — 2026-11-11

Status: ready-for-check. Builder evidence only; independent security dual check pending.
Checkout: `D:/vc/.worktrees/vc-completion`, HEAD `52a877e8bf1e7242ba4072617b700b44e9eb5748`.
Source identity: `0612691a49e8be3d08d9f25405cb0f75eb6eb5891cdd59a1a250eef5895fbe9d`.
Manifest: `qa/manifests/authority-guard-120-121.md`; full source/input/protocol hashes: `qa/evidence/authority-guard-state-20261111.json`.

Implemented the independently approved seven-file mitigation: random insert-only session row marker, missing-vs-legacy reader, atomic summary selector and owned undo, invocation-private capture before initial resume/inspect reads, through outer publication/recovery/winner paths, plus graph/tenant/student/session/thread binding. No new product files/modules, public request schema, dependencies, contracts or enforcement changes.

Changed paths: packages/db/src/collections.ts, packages/db/src/facts.ts, packages/engine/src/scribe/nodes.ts, packages/engine/src/scribe/graph.ts, packages/db/tests/facts.test.ts, packages/engine/tests/scribe-persistence.test.ts, packages/engine/tests/scribe-erasure-fence.test.ts; only scoped QA files in addition. Existing unrelated dirty work preserved. Original three test diffs applied selectively from old nested HEAD `d13f4e5c128cc5aa72c94a7a048067679150e3e2`, kept read-only.

Every command below uses `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh` from this checkout (local normal access escalation; no external DB/model/live service). No installations or secret access.

- `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts` -> 74/74, exit 0; `qa/evidence/authority-guard-db-ready-20261111.txt`.
- `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` -> 66/66, exit 0; `qa/evidence/authority-guard-engine-ready-20261111.txt`.
- `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/db typecheck` -> exit 0; `qa/evidence/authority-guard-db-types-ready-20261111.txt`.
- `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh pnpm --filter @vc/engine typecheck` -> exit 0 (main/evals/scripts); `qa/evidence/authority-guard-engine-types-ready-20261111.txt`.
- `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh python contracts/verify_contracts.py` -> exit 0, PASS by vacuity; no frozen contracts; `qa/evidence/authority-guard-contracts-ready-20261111.txt`.

Red evidence: unchanged product original DB 3/0/3 and engine 7/2/5; strengthened lifecycle 19/3/16; wrong-binding 6/2/4 (tests/pass/fail), all uncancelled, exit 1. Exact locked commands and logs are in the manifest. Product baseline replays reversed only this build's four saved product diffs and immediately restored them; final source hashes verified. Final green affected total: 140/140, no skips/cancellations.

All A1-A5 scoped controls green: held actual summary update (direct and real graph approval), actual verified erasure/purge and zero persisted old-checkpoint readback before simulated fence release/regrant, preserved winner bytes/checkpoint, start final publication and resume/recovery/lease/inspect/already-resolved/duplicate-winner reads, unreadable capture, subject/thread mismatch, concurrency and legacy/normal/deadline controls. Existing assertions retained.

One cleanup regression was detected (initial 58/59); its hunk was reverted and replaced in place, then focused 15/15 and final 66/66 green. Failed logs remain. An extra post-summary consent-loss probe refused and undid the owned summary but left 6 fact/edge leaves; `authority-guard-engine-strengthened-green-20261111.txt` retains that failure. This is evidence of the explicitly deferred post-summary leaf limit; final compensation-only test uses a fact driver that refuses before insertion. It does not claim P2 protection.

P2 remains open: held applyApprovedDiff fact-driver after summary success can still land stale leaves after synthetic release/regrant. Root must record the dedicated canonical residual issue; this task is forbidden from canonical issue/decision writes. P1 retains the exported non-secret marker by explicit user direction; no full B23.6/export/privacy compliance claim. Legacy absent==absent, stale rejection-audit and broader cleanup limits remain; real D-016 hold/deadline constants unchanged.

No local build blocker remains. Fresh dual checking, root residual bookkeeping and broader T052/full B15/B23 acceptance remain outstanding. ISS-120/121 are not closed. No checked-PASS, commit, push, release, deployment or root queue mutation.
