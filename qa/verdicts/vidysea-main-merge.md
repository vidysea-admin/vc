# Verdict - vidysea-main-merge (Mode A repair check, tier M, single checker)
Date: 2026-11-25 · Cycle checked: 1 · Policy-Version: proportional-verification/2026-11-22.19 · Bound root: D:/vc/.worktrees/vmain-merge · Branch wave/vidysea-main-merge, head eee62dca (code head db0ef2b9)
Prior verdict: cycle 0 FAIL (ISS-vidysea-main-merge-1 medium, ISS-vidysea-main-merge-2 low). Repair range read in full: f6a84a37, db0ef2b9, and 9a0d66ad (a merge that brings docs-only D-148: `docs/DECISIONS.md` +7 and one TASKS.md row).

## Check plan (step 0)
api-only, no walks, no live calls. (1) read the repair diff and scan the whole-unit diff for out-of-scope files; (2) re-run typecheck and the affected tests under the shared lock; (3) hostile probes of my own over real HTTP through `launch()`; (4) grep every client-keyed path in apps/api/src; (5) C2/C3 re-read after the fix and the D-148 merge; (6) falsify the fix in the tree and restore. Floors read first: free RAM 2.85 GB, commit-free 14.64 GB, C: 27.05 GiB (all above the floors).

## Evidence (all commands run by me, on eee62dca)
- `cd apps/api && pnpm typecheck` -> exit 0 (8 s).
- `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/main.test.ts tests/partners.test.ts tests/admin-routes.test.ts` -> exit 0, tests 187, pass 187, fail 0, skipped 0 (21.6 s). No full suite run (6c follows).
- Own probe, throwaway file outside the repo (`<scratch>/checker/probe.test.ts`, 11 tests), real HTTP over loopback through `launch()` with `VC_BIND_HOST=0.0.0.0` + `VC_CLIENT_IP_SOURCE=cloud-run` env (listener pinned to 127.0.0.1 as the maker's test does, so no public port opened) -> exit 0, 11 pass 0 fail. Statuses are for 7 wrong-password logins unless noted:
  - P1 left XFF entry rotating ("10.9.8.i, 203.0.113.9") and X-Real-IP rotating: 401x5 then 429x2.
  - P2 many left entries (IPv4, IPv6, spaces) before the real one: 401x5, 429x2.
  - P3 no XFF, X-Real-IP rotating: one shared bucket, 401x5, 429x2.
  - P4 seven different malformed XFF values (junk, trailing comma, port, ",", 999.1.1.1) with rotating X-Real-IP: 401x5, 429x2.
  - P5 the 6th guess from a new X-Real-IP, same XFF client: 429.
  - P6 correct password after lock-out: 429 (also from a new X-Real-IP); a different real client (XFF right-most differs) with the correct password: 200; a correct password with no prior failures: 200.
  - P7 repeated X-Forwarded-For header lines (Node merges them): right-most wins, 401x5, 429x2.
  - P8 `::ffff:203.0.113.9` and `203.0.113.9` share one bucket: 401x5, 429x2.
  - P9 (observation, see PROPOSED row below) one real client, 5 clean XFF then 5 with "junk, <same ip>" then 2 more: [401 x10, 429, 429].
  - P10 defaults (nginx, loopback, no cloud-run env): same X-Real-IP -> 401x5, 429x2; rotating X-Real-IP -> 401x7 (unchanged old behaviour, as the manifest says); rotating XFF with fixed X-Real-IP -> limited (XFF ignored).
  - P11 `0.0.0.0` alone, `0.0.0.0` + x-real-ip, and cloud-run on loopback are all refused naming a VC_ variable.
- Client-keyed path scan: `grep -rniE "x-real-ip|x-forwarded-for|clientKey|remoteAddress|req\.ip|cf-connecting|true-client" apps/api/src`. Public-bind consumers of a client key: (a) anonymous text route, main.ts:194 `clientKey: binding.clientKey` (right-most XFF on the cloud-run bind); (b) admin login, now `adminOptionsFromEnv` main.ts:225-229 -> index.ts:1109 -> admin-routes.ts:243 (the only reader of `x-real-ip` outside the nginx-mode `clientKeyFromRequest` main.ts:56 and the admin default admin-routes.ts:181-185, which the bound key now replaces on the public bind); (c) anonymous voice mint, voice.ts:2096, takes `http.anonymous.clientKey` (index.ts:967) and otherwise the socket peer `req.remoteAddress` (server.ts:1068), which a client cannot set; with anonymous off the anonymous voice route is not built (index.ts:969). chat.ts:1159 and the voice per-student limiters key on tenant+student from a verified JWT, not a header. `AnonymousRateLimiter(` is constructed only in anonymous.ts, chat.ts, voice.ts and admin-auth.ts; no other limiter. No other reader of a client-controlled header found. `withAdminRoutes` has one mount site (index.ts:1101).
- Falsification (in the tree, restored with `git checkout -- <file>`, `git status --short` shows only an untracked `qa/briefs/vidysea-main-merge-6c.md` that is not mine and was not touched):
  - index.ts:1109 pass-through replaced by a comment -> main.test.ts 22 tests, 20 pass, 2 FAIL (the startApi test and the launch() test: the last two guesses returned [401, 401] instead of [429, 429]).
  - main.ts:227 `if (binding.host !== "0.0.0.0") return over;` removed -> 1 FAIL (the adminOptionsFromEnv unit test).
  - The maker's third mutant (spread order) was not repeated; the floor is one per changed criterion.
- C2: `.dockerignore` lines 28-37 now re-include only `apps/web/package.json` and `apps/widget/package.json`; `apps/student` holds `app.js index.html style.css` and `grep -c apps/student pnpm-lock.yaml` is 0, so dropping its no-op re-include is correct. Dockerfile unchanged since cycle 0 (`COPY . .`, pnpm 10.33.0 = root `packageManager`, entry `apps/api/src/main.ts` exists, `tsx` in apps/api dependencies, six `@vc/*` workspace deps resolve to existing `packages/*` and `mcp/*` dirs, `qa/gates` and `config/sources.json` present and not ignored). No docker build run (not required here).
- C3: `git diff e02bf3b5 HEAD -- TASKS.md` changes T-068, T-069 (now `done`, T-069 outcome line kept), T-071..T-074 (cite the push to the private origin per D-145 and `qa/verdicts/int-22nov-b2-6c.md`) and T-070. The T-070 change is the PARKED note from D-148 (`git diff 72da78c2 HEAD -- TASKS.md` shows only that sentence; `git show 94c3f8b2 --stat` lists the same TASKS.md and DECISIONS.md files), not this unit's C3. No other row changed.

## Findings
- Non-blocking, low (PROPOSED/filed as ISS-vidysea-main-merge-3): a malformed X-Forwarded-For maps to the shared "unknown" bucket (`clientKeyFromForwardedFor` main.ts:71-78 returns undefined), so one real client can alternate clean and "junk, <ip>" headers and get 5 + 5 = 10 admin guesses per minute instead of 5 (probe P9). It is a constant factor of 2, not a bypass: X-Real-IP and left XFF entries cannot buy more. On Cloud Run, Google appends the real address, so the junk form yields the shared bucket for the attacker. The shared bucket is also stricter for everyone who sends a malformed header. Fix direction if wanted: have the cloud-run key take the right-most entry even when left entries are malformed (the left entries are never trusted anyway). Not a C1 failure.

## Criteria
- C1 MET. Public bind + cloud-run: admin login is limited per real client (right-most XFF) however X-Real-IP or the left XFF entries rotate (P1-P8); nginx defaults behave as before (P10); the pairing refusals still hold (P11); the existing 187-test scoped set is green; the fix line falsified red.
- C2 MET after the fix and the D-148 merge.
- C3 MET (the T-070 PARKED sentence comes from D-148, not this unit).

VERDICT: PASS
SCOREBOARD: 3/3 criteria met (C1, C2, C3); ISS-vidysea-main-merge-1 and -2 fixed-verified; 1 new low row (ISS-vidysea-main-merge-3)
TIER: M (not raised; routing floor null, dual false; the repair touches the admin login key path but the change is 20 product lines and the unit was already M with one checker)
CAPABILITY-COVERAGE: not-applicable (api-only)
LIVE-BROWSER: not-applicable (no UI paths changed)
ISSUES-WRITTEN: ISS-vidysea-main-merge-1 (fixed), ISS-vidysea-main-merge-2 (fixed), ISS-vidysea-main-merge-3 (open, low)
EXECUTOR: main session (Opus) for the repair; one Sonnet review agent (checker: claude-sonnet-subagent)
EXPLANATION: The repair binds the admin login limiter to the right-most X-Forwarded-For on the public bind, and the probes I designed (rotating X-Real-IP, left XFF entries, absent and malformed XFF, repeated headers, mapped IPv6, the 6th guess, correct password after lock-out) all end at 401x5 then 429. Behind nginx the limiter is unchanged. No other client-keyed path reads a client-controlled header. Removing the pass-through turns two tests red. Because the repair touches the admin login key path, the 6c step should run the full sharded suite (the .13-2 security trigger the cycle 0 verdict already noted).
Metrics: start=unavailable end=2026-11-25T11:18:00+05:30 wall_min=6 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=2 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=360 mutants=0 defects_unit=0 defects_6c=0
