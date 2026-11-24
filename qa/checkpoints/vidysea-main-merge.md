# Checkpoint - vidysea-main-merge, cycle 0 (checker, 2026-11-24)
Completed checks (read-only, head 987ec63c, base e02bf3b5, merge tree fb36aeb6):
- C2 path/secret read: git ls-files + ls + grep over Dockerfile, .dockerignore, deploy/cloudrun.env.template, pnpm-workspace.yaml, package.json:5, apps/api/package.json, package exports, anonymous.ts:68, index.ts:199/546 -> mismatches 0; secret scan over image/template/qa gates+verdicts+evidence -> test sentinels only. No execution. Result: pass.
- C3 diff read: git diff e02bf3b5 -- TASKS.md -> six rows only. Result: pass.
- Security read: admin-routes.ts:181-186,243,286; index.ts:1096-1110; main.ts:93,194 -> admin limiter keyed on X-Real-IP in cloud-run mode. Result: FAIL (ISS-vidysea-main-merge-1).
Remaining (not run, floor): vc-testlock run of apps/api/tests/main.test.ts + partners.test.ts; C1 falsification in a copy outside the root.
Floor reads: commit-free 2.23/2.59/2.81/3.04/2.39/2.60/2.13 GB (< 4), RAM 2.2-3.5 GB, C: 22.3 GiB.
