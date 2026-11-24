# Verdict - vidysea-main-merge (Mode A, tier M, single checker)
Date: 2026-11-24 · Cycle checked: 0 · Policy-Version: proportional-verification/2026-11-22.19 · Bound root: D:/vc/.worktrees/vmain-merge · Base e02bf3b5, head 987ec63c

## Check plan (step 0)
Diff = merge ba6ea4d9 (Dockerfile, .dockerignore, deploy/cloudrun.env.template, main.ts +41/-3, main.test.ts +43) + TASKS.md 6 rows. api-only: no walks, no UI, no live calls. Planned: (1) security read of the new public-bind and client-key path, (2) C2 path check, (3) C3 diff read, (4) re-run main.test.ts + partners.test.ts via vc-testlock, (5) one falsification for C1 in a copy.

## Result
- (1) FAIL finding below.
- (2) C2 evidenced by my own reads: entry apps/api/src/main.ts, pnpm 10.33.0 = root packageManager (package.json:5), pnpm-lock.yaml, pnpm-workspace.yaml (apps/*, packages/*, mcp/*), apps/web + apps/widget package.json, config/sources.json, skills/, qa/gates; tsx in apps/api dependencies; the six @vc/* deps resolve to existing dirs; package exports point at ./src (not dist, which .dockerignore drops); runtime path reads (anonymous.ts:68 qa/gates, index.ts:199 skills, index.ts:546 config/sources.json) are not ignored. Image-secret read: .dockerignore drops .env*, *.pem, *.key, credentials json; deploy/cloudrun.env.template holds names only (VC_GATE_APPROVER and VC_KB_BASE_URL are the only values; no key, token or URI); a secret-pattern scan over Dockerfile, .dockerignore, the template, qa/gates, qa/verdicts, qa/evidence found only test sentinels. No docker build run (manifest says none; not required here).
- (3) C3 evidenced: `git diff e02bf3b5 -- TASKS.md` touches T-068, T-069, T-071..T-074 only; T-068/T-069 read `done` (T-069 outcome line kept); T-071..T-074 cite D-145 and `qa/verdicts/int-22nov-b2-6c.md`; T-070 unchanged.
- (4)(5) NOT RUN: BLOCKED-PROCESS on the resource floor, see below. The FAIL does not depend on them.

## FAILURES
- [C1] sev: medium - In the new Cloud Run mode (public bind 0.0.0.0, the image default) the admin login rate limit still keys on the client-controlled `X-Real-IP`, so a client can rotate the header and get unlimited password guesses. Read in this check: apps/api/src/admin-routes.ts:181-185 `defaultClientKey` reads `x-real-ip`; admin-routes.ts:243 `clientKey = deps?.clientKey ?? defaultClientKey`; admin-routes.ts:286 `limiter.check(clientKey(req))` (5 per minute per key, admin-auth.ts:149); apps/api/src/index.ts:1096-1110 mounts `withAdminRoutes` with no `clientKey`, and `StartApiAdminOptions` has no clientKey field; main.ts `bindingFromEnv` hands `binding.clientKey` only to `http.anonymous` (main.ts:194). There is no per-email lockout in `login()` (admin-routes.ts:285-310), so the per-client limiter is the only guard. main.ts:93 itself states the premise ("X-Real-IP is client-controlled without nginx") and refuses 0.0.0.0 with x-real-ip, but the admin route is left on exactly that key. Reachable only when VC_ADMIN_JWT_SECRET and an admin store are configured (the template lists them as "not M1"), so M1 as templated is not exposed; the template and image still ship the combination. Fix direction: pass the bound `clientKey` into `withAdminRoutes` (new option wired in index.ts:1096 and main.ts) plus a test that in cloud-run mode a rotating X-Real-IP does not buy a fresh login bucket; or refuse VC_ADMIN_JWT_SECRET under cloud-run until wired. issue: ISS-vidysea-main-merge-1

## Not run (BLOCKED-PROCESS, cited cause)
Floor commit-free >= 4 GB failed on every read over the 5-min wait: 2.23, 2.59, 2.81, 3.04, 2.39, 2.60, 2.13 GB (RAM free 2.2-3.5 GB and C: 22.3 GiB were fine). So the tests (main.test.ts, partners.test.ts through vc-testlock) and the C1 falsification in a copy were not executed. The repair checker must run them. The manifest's Pre-check[C1] (97/97) is the maker's own and is not counted as mine.
- Low row (non-blocking): manifest C2 says apps/student package.json exists; apps/student has no package.json (static files only), so `!apps/student/package.json` in .dockerignore is a harmless no-op (ISS-vidysea-main-merge-2).
- full-suite trigger: if the repair touches index.ts or admin routes (security path), the 6c step should run the full sharded suite.

VERDICT: FAIL
SCOREBOARD: 2/3 criteria met (C2, C3), C1 failed on a static security read; C1 tests and falsification not run (floor)
TIER: M (new public bind and rate-limit key path in apps/api/src/main.ts plus deploy file set; routing floor null, dual false; not raised)
CAPABILITY-COVERAGE: not-applicable (api-only)
LIVE-BROWSER: not-applicable (no UI paths changed)
ISSUES-WRITTEN: ISS-vidysea-main-merge-1, ISS-vidysea-main-merge-2
EXECUTOR: one Sonnet build agent (checker: claude-sonnet-subagent)
EXPLANATION: The merge is clean and the Dockerfile, .dockerignore, template and TASKS.md edits check out on paper, with no secret entering the image or template. The new 0.0.0.0 mode leaves the admin login limiter on spoofable X-Real-IP, which the commit's own invariant says must not happen on a public bind. Tests and the falsification could not run because commit-free stayed under 4 GB for the full wait.
Metrics: start=2026-11-24T13:52:00+05:30 end=2026-11-24T14:08:00+05:30 wall_min=16 agent_min=unavailable blocked_min=6 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=960 mutants=0 defects_unit=1 defects_6c=0
slow: floor-wait 6 min (blocked); machine slow (git calls timed out at 60-120 s)
