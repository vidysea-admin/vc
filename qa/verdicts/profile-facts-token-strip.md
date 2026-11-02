# Verdict: profile-facts-token-strip (coordinator A, blind)

Verdict: PASS
Cycle checked: 0
Commit checked: 9592357e (fix 9f54c503, base dba00eff), branch wave/profile-facts-token-strip
Checker: coordinator A (Mode A, Tier L dual; did not read the B verdict or any other coordinator's checkpoint)
Date: 2026-11-02

Note on environment: the worktree's root `node_modules` is a junction to `D:/vc/.worktrees/vc-completion/node_modules` (third-party deps only; no `@vc` there). Every `@vc/*` workspace link used by engine and api (`packages/engine/node_modules/@vc/*`, `apps/api/node_modules/@vc/*`) points back INTO this worktree, so engine/api tests ran against the fixed `packages/db`. `packages/db/node_modules` is also a junction to the vc-completion copy; the db tests import `../src/*` relatively, so they ran this worktree's code.

## P1 (strip, outcome): PASS
1. `cd packages/db && bash ../../scripts/vc-testlock.sh npx tsx --test tests/erasure.test.ts` -> tests 80, pass 80, fail 0, skipped 0 (the new "profile-facts export" test is in the file).
2. Independent oracle (throwaway, outside the repo: scratchpad `oracle/oracle.ts`, imports the worktree's real `proposeProfileFact`, `decideProfileFact`, `tenantScopedDb`, `exportStudent`). Student A staged through the real write path: a published proposed fact (with `quote` + `sourceLang`), a confirmed fact, a confirmed fact with a fresh pending change, a row with `proposalToken: undefined`, and an in-flight fact whose publish CAS never settles (so `proposalPending: true` is genuinely set by the real writer, no direct update). Student B has one fact with a canary value.
   Output on the bound tree:
   - `stored rows for A: 5 tokens: 4 proposalPending true rows: 1`
   - `exported rows: 5 order sorted by key: true`
   - `leaked key paths anywhere in bundle: []` (walked every nesting level of the whole bundle)
   - `leaked token values: 0` (all 4 stored UUID tokens searched in JSON.stringify(bundle))
   - `exported rows == stored rows minus the two keys: true` (value, quote, sourceLang, status, pendingChange, decidedAt, threadId, turnId, proposedAt all compared)
   - `B's fact in A's export: false`
   - `in-flight row exported: true pendingChange kept on in-flight: true`
   - `RESULT: GREEN`
3. Public fact data lost: none. Row count, key ordering and every other field equal the stored row. `ProfileFactStatus` is only `proposed|confirmed` (no superseded/rejected rows exist; reject deletes), so those two statuses plus the undefined-token row were the full set.
4. proposalPending carries no information the student needs: `listProfileFacts` (profile-facts.ts:215-221) already hides pending rows and strips `proposalPending` from the student-facing view, and `ProfileFactDoc` documents both fields as "Internal publication metadata, never student-confirmed authority" (profile-facts.ts:39). The student's `pendingChange` and `status` still export.

## P1 falsification (throwaway copy outside the repo): PASS
Copy of packages/db (src, tests, scripts, package.json, tsconfig.json) in the scratchpad with ONLY `src/erasure.ts` replaced by `git show dba00eff:packages/db/src/erasure.ts` (a diff of the two erasure.ts files showed exactly the 3-line change). The bound tree was never touched.
- Oracle on the unfixed copy: `leaked key paths anywhere in bundle: ["$.profileFacts.0.proposalToken","$.profileFacts.1.proposalToken","$.profileFacts.2.proposalToken","$.profileFacts.2.proposalPending","$.profileFacts.3.proposalToken","$.profileFacts.4.proposalToken"]`, `leaked token values: 4`, `RESULT: RED`. (Row 2 is the genuinely in-flight row; the leak of `proposalPending` is real.)
- New test on the unfixed copy: `bash scripts/vc-testlock.sh npx tsx --test --test-name-pattern="profile-facts export" tests/erasure.test.ts` -> failing: `AssertionError: export leaks the profile fact proposalToken value` (tests 1, pass 0, fail 1).
- Green on the bound tree: oracle GREEN and erasure.test.ts 80/80 (above). The copy and its junction were removed (junction deleted first; the real node_modules was verified intact afterwards).

## P2 (no collateral): PASS
- Callers of `exportStudent` (grep of packages/*, apps/*, mcp/*, scripts, excluding node_modules/dist): the only production use is `apps/api/src/server.ts:47,668-672` (GET `/v1/students/{studentId}/export`, body returned as-is). The `StudentExport` type is used only inside `packages/db/src/erasure.ts`. No mcp/* or web consumer of the export or of `.profileFacts` on the bundle; `apps/api/src/index.ts:982` and `voice.ts:1311` use the unrelated `deps.profileFacts` reader (listProfileFacts), unaffected because the strip is in the export only.
- Test files that reference exportStudent / the export route / profile facts, run through the testlock:
  - `packages/db`: `tests/*.test.ts` whole dir -> tests 391, pass 391, fail 0, skipped 0.
  - `packages/engine`: crisis-escalation, scribe-concern, scribe-persistence, student-graph, ingest-routes -> tests 248, pass 248, fail 0.
  - `apps/api`: acceptance-student-journey, chat-rank, voice-history, server, anonymous-route, health -> tests 145, pass 145, fail 0.
  - `packages/schemas`: tests/student-api.test.ts -> tests 20, pass 20, fail 0.
- `cd packages/db && bash ../../scripts/vc-testlock.sh pnpm exec tsc --noEmit` -> no diagnostics, exit 0.
- Schema / OpenAPI: `grep -rn "proposalToken\|proposalPending" apps mcp packages/schemas packages/engine` finds nothing. `apps/api/src/openapi.ts:365-371` documents the export response as a description only (no property list) and already says write-ownership fields are excluded. Nothing to update.

## P3 (scope): PASS
- `git diff --name-only dba00eff..9592357e` -> `packages/db/src/erasure.ts`, `packages/db/tests/erasure.test.ts`, `qa/manifests/profile-facts-token-strip.md` only.
- `git diff --numstat dba00eff..9592357e` -> erasure.ts 3/1 (the one removed line is the old `profileFacts: profileFacts.sort(...)`, replaced by map-then-sort), erasure.test.ts 38/0 (additions only; no assertion deleted or weakened), manifest 53/0. The added test has no skip/todo/only; full-file run shows skipped 0.
- Mechanism: pure destructure-and-drop of two optional keys before the existing key sort; no type or helper change.

## Report-only findings
- approvalClaims.response: written only by the strict-schema writer (`packages/engine/src/scribe/graph.ts:1018`, `ApprovalResponseSchema`), typed `Record<string, unknown>` (collections.ts:196) and exported as-is. No token key can come through the real writer. Robustness item already tracked as ISS-export-token-strip-2 (allowlist projection).
- Other row types: I read the doc types of every exported row (collections.ts, chat-threads.ts, decisions.ts, student-logs.ts, facts.ts). The remaining internal tokens/leases are already stripped (`writerToken` on edges, `lease` on approvalClaims, `lease`/`publication`/`publicationLease`/`memorySnapshot` on chatTurns); `ChatThreadDoc`, student, sessions, decisions, consents, usage and flags carry none. No further token leak found.

Metrics: suite_runs=0 (no full-workspace suite; 9 scoped testlock invocations: erasure.test.ts, oracle fixed, oracle unfixed, new test on unfixed copy, db tests dir, tsc, engine 5 files, api 6 files, schemas 1 file); about 20 min wall.

PROPOSED-ISSUE: [low] chatTurns still export `requestHash` (sha256 of the student's redacted request text; chat-threads.ts ChatTurnDoc, compared by the idempotency check). It is derived internal bookkeeping, not an ownership token or secret, and not a defect of this unit; consider it in the ISS-export-token-strip-2 allowlist decision.
PROPOSED-ISSUE: [info] exportStudent includes in-flight, unpublished profile-fact proposals (`proposalPending: true`, hidden from the student's own reader). With `proposalPending` stripped, such a row looks the same as a published proposal in the export. This matches the "export everything VC holds" intent and pre-existing behaviour; note it for the ISS-export-token-strip-2 allowlist design (decide whether in-flight proposals should be exported at all).
