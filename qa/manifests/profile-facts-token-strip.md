# Manifest: profile-facts-token-strip

Fix cycle: 0 of max 2
Policy-Version: proportional-verification/2026-10-19.17
Tier: L (security, erasure export: removes internal publication metadata from the student export)
Dual check: required
dual-trigger: security packages/db/src/erasure.ts:2042
Base: dba00eff
Branch: wave/profile-facts-token-strip
Source: qa/QUEUE.md row profile-facts-token-strip (approved by Umesh 2026-11-02, chat); issue ISS-export-token-strip-1 (checker A, export-token-strip); method of qa/manifests/export-token-strip.md.
Round: 2 files (1 product, 1 test), 2 criteria (P1 strip, P2 no collateral) plus a report-only check, est 20 min - one failing canary test, a 3-line projection, the db tests plus the engine, api and schemas export tests once.
Owners: export-owner
Live browser evidence: Not UI-touching (db export function and its tests only; no page, route handler or client code changed).

## Acceptance criteria
- P1 (ISS-export-token-strip-1): the object returned by exportStudent (packages/db/src/erasure.ts) has no `proposalToken` and no `proposalPending` key on any profileFacts row, and JSON.stringify of the whole bundle contains no seeded proposalToken value. Row count, ordering by key and every other field of each row (including `pendingChange`, `status`, `value`, `quote`) are unchanged.
- P2 (no collateral): packages/db/tests/erasure.test.ts whole file, every other test file that references exportStudent or the profile-facts export (grep of packages/*/tests and apps/api/tests), and `pnpm exec tsc --noEmit` in packages/db stay green; apps/api openapi is checked for a documented proposalToken/proposalPending (report only).
- P3 (scope): the diff touches only packages/db/src/erasure.ts, packages/db/tests/erasure.test.ts and this manifest; no assertion deleted or weakened, no skip or xfail; approvalClaims.response is checked and reported only.

## Changed files
- packages/db/src/erasure.ts:2041-2043 exportStudent: profileFacts now goes through an in-place projection `({ proposalToken: _proposalToken, proposalPending: _proposalPending, ...row }) => row` placed before the existing key sort, next to the writerToken/lease projections at :2017-2024. No helper, no type change (ProfileFactDoc, StudentExport untouched; the optional fields are simply absent in the export).
- packages/db/tests/erasure.test.ts:870 new test "profile-facts export: ..." placed after the "ISS-122 export" test; additions only (38 insertions, 0 deletions).
- qa/manifests/profile-facts-token-strip.md: this file.

## Evidence
- Seeding: the test stages two facts for student A and one for student B through the REAL write path (`proposeProfileFact` from ../src/profile-facts.js, on a tenantScopedDb over the fake db), which stamps `proposalToken` (randomUUID) on the stored row. That path clears `proposalPending` after a clean publish (profile-facts.ts publish CAS), so no write path leaves `proposalPending: true` on a finished row; the test therefore sets `proposalPending: true` on A's second row by a direct row update (stated in the test, to cover the unpublished-row case) and overwrites one row's token with a distinctive canary so a leak is greppable.
- Premises asserted before the export call: 2 stored rows for A, the canary is stored, every row has a string proposalToken, one row has proposalPending true. After the export call: canary absent from JSON.stringify(bundle), no proposalToken/proposalPending key on any row or anywhere in JSON.stringify(profileFacts), 2 rows, exported rows deep-equal the stored rows (read through the same tenant-scoped view) minus the two keys, `status`/`pendingChange` still exported, student B's fact not in the bundle.
- Throwaway-copy red: the unfixed erasure.ts (`git show dba00eff:packages/db/src/erasure.ts`, byte-identical to base dba00eff) was dropped into a copy of packages/db (src, tests, scripts, package.json, tsconfig.json) outside the repo, node_modules junctioned, and the new test run there: "AssertionError: export leaks the profile fact proposalToken value". The same test was run red in the bound tree before the fix (same message). Junction and copy removed afterwards (junction deleted first, nothing followed).
- openapi: apps/api/src/openapi.ts documents the export response at `/v1/students/{studentId}/export` (:365-371) as a description only, with no property list; grep of apps/api/src, apps/api/tests and packages/schemas/src finds no `proposalToken` or `proposalPending`. Nothing to update; the description already says it excludes write-ownership fields.
- Report-only, approvalClaims.response nested tokens: `response` is written only at packages/engine/src/scribe/graph.ts:1018 as `ApprovalResponseSchema.parse(...)` output (packages/engine/src/scribe/schemas.ts:293, every branch `.strict()`, the per_fact entries and `FactSchema.strict()` strict too), so no token/lease/writerToken key can be stored there through the real writer; the only free-form fields are counsellor/student content (`reason`, fact `value`, `quote`, edited `value`). The collection type is still `Record<string, unknown>` (collections.ts:196) and the export copies it as-is, so a future writer or a seeded row could leak; ISS-export-token-strip-2 (allowlist projection) already tracks that. Not changed here.
- Other raw rows still returned (not changed, listed only): student, sessions, decisions, consents, chatThreads, usage, flags (no token fields declared in their doc types, per the export-token-strip sibling note).

Falsify[P1]: profile-facts export (packages/db/tests/erasure.test.ts:870) red@dba00eff green@9f54c503 bash scripts/vc-testlock.sh npx tsx --test --test-name-pattern="profile-facts export" tests/erasure.test.ts (packages/db) -> unfixed erasure.ts in a throwaway copy outside the repo: "AssertionError: export leaks the profile fact proposalToken value"; bound tree with the fix: passes.

Pre-check[P1]: 9f54c503 cd packages/db && bash ../../scripts/vc-testlock.sh npx tsx --test --test-name-pattern="profile-facts export" tests/erasure.test.ts -> exit 0, 1 passed, 0 failed t=3
Pre-check[P2]: 9f54c503 bash scripts/vc-testlock.sh npx tsx --test over packages/db tests/erasure.test.ts tests/admin-store.test.ts tests/chat-threads.test.ts tests/decisions.test.ts tests/student-store.test.ts tests/tenant.test.ts (211, t=9); packages/engine tests/crisis-escalation.test.ts tests/rank.test.ts tests/scribe-concern.test.ts tests/scribe-persistence.test.ts tests/student-graph.test.ts, apps/api tests/acceptance-student-journey.test.ts tests/chat-rank.test.ts tests/voice-history.test.ts, packages/schemas tests/student-api.test.ts (325, t=11, run with @vc/db and @vc/engine junctioned to THIS worktree's packages so the fixed code is what ran); pnpm exec tsc --noEmit in packages/db (exit 0, t=5) -> exit 0, 536 passed, 0 failed

Pre-check[P3]: 9f54c503 cd packages/db && bash ../../scripts/vc-testlock.sh npx tsx --test tests/erasure.test.ts; then git diff --name-only dba00eff..HEAD (lists only packages/db/src/erasure.ts and packages/db/tests/erasure.test.ts) -> exit 0, 80 passed, 0 failed t=4

Tests[P1]: packages/db/tests/erasure.test.ts "profile-facts export: ..." - real proposeProfileFact rows with a canary proposalToken and proposalPending true, asserts canary absent from the bundle, no proposalToken/proposalPending key, 2 rows, rows deep-equal stored minus the two keys; red on the unfixed code (Falsify[P1]), green with the fix.
Tests[P2]: packages/db/tests/erasure.test.ts whole file (including "B15 export", "S12 export", "ISS-119 export", "ISS-122 export") plus the other 5 db, 5 engine, 3 api and 1 schemas test files that call exportStudent or touch profile facts, all unchanged and green, plus the db typecheck; reason: the projection only removes two optional keys, so any consumer that read them would fail here (none does).
Tests[P3]: git diff --name-only dba00eff..HEAD lists only packages/db/src/erasure.ts and packages/db/tests/erasure.test.ts (plus this manifest in the manifest commit); git diff --numstat shows the test file 38 insertions, 0 deletions and erasure.ts 3 insertions, 1 deletion; reason: no existing assertion touched.

## Capability coverage
| Capability | Red (base dba00eff, unfixed erasure.ts in throwaway copy) | Green (9f54c503) |
|---|---|---|
| P1 profileFacts export has no proposalToken / proposalPending | "AssertionError: export leaks the profile fact proposalToken value" | "profile-facts export ..." passes: canary absent, no key on any row, 2 rows deep-equal stored minus the two keys |
| P2 no collateral | n/a (guard) | 536 tests pass across db, engine, api, schemas files; tsc --noEmit exit 0 |
| approvalClaims.response nested tokens | report only | strict ApprovalResponseSchema output only; allowlist tracked by ISS-export-token-strip-2 |

Metrics: suite_runs=0

Status: checked-PASS (dual, cycle 0: A qa/verdicts/profile-facts-token-strip.md feb8d5fd, B qa/verdicts/profile-facts-token-strip.b.md 87190fdd)
