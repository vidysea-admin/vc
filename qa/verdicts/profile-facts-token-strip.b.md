# Verdict (coordinator B, blind): profile-facts-token-strip

Verdict: PASS
Cycle checked: 0
Commit checked: 9592357e (fix 9f54c503, base dba00eff)
Checked at: 2026-11-02T19:16:20+05:30
Checker: coordinator B (Tier L dual; blind: no other verdict or checkpoint for this unit was read)
Mode: A (event-driven), read-only toward the artifact; only this file written.

## Resolution note
node_modules in the worktree are junctions. packages/db/node_modules resolves OUTSIDE the worktree to D:/vc/.worktrees/vc-completion/packages/db/node_modules, whose only @vc entry is schemas (-> D:/vc/.worktrees/vc-completion/packages/schemas). I confirmed that tree has no diff against dba00eff in packages/ apps/ mcp/ (git diff --stat empty), so @vc/schemas is the base-identical package. For packages/engine and apps/api, node_modules/@vc/{db,engine,schemas,providers,...} are junctions into THIS worktree, so the fixed @vc/db is what ran there.

## P1 outcome: PASS
- Ran packages/db/tests/erasure.test.ts myself: 80 tests, 80 pass, 0 fail, 0 skipped (includes "profile-facts export: ...").
- Wrote my own oracle (outside the repo, not committed): scratchpad/oracle/pf-oracle.test.ts, importing the REAL src/erasure.ts + src/profile-facts.ts + tests/fakes.ts from ORACLE_DB_ROOT. It uses the real proposeProfileFact / decideProfileFact path, with no direct row edit for the pending case: a proposal whose publish CAS and compensation both throw (synthetic crash) leaves a genuinely proposalPending:true row with a real randomUUID token. Scenarios: student A published / confirmed / corrected / erased / reject-of-candidate rows, a confirmed fact re-proposed (candidate on a confirmed row), the naturally pending row, two legacy tokenless rows (key absent; key present as undefined), student B with a token and a canary. The whole bundle is walked recursively at every depth for keys proposalToken/proposalPending, and JSON.stringify is checked for every stored token value (5 tokens, A and B).
- Command: cd packages/db && ORACLE_DB_ROOT=<worktree>/packages/db bash ../../scripts/vc-testlock.sh npx tsx --test <scratchpad>/oracle/pf-oracle.test.ts
  Output (bound tree): "stored A rows=6 withToken=4 pendingTrue=1 tokenless=2 B rows=1 tokens=5" / "key hits: []" / 1 pass 0 fail.
- Exported rows deep-equal the stored rows minus exactly the two keys (no public field lost: value, quote, sourceLang, status, pendingChange, decidedAt, proposedAt, key, factId, studentId, _id, source all kept); row count unchanged (6; the erased row is gone in both); ordered by key; B's canary absent from A's export; B's own export has no key hit and none of the 5 token values; the pending row still exports with its pendingChange.
- Hostile variants covered: two students, tokenless rows (absent and undefined), rejected candidate, corrected, erased, confirmed-with-candidate, genuinely pending. No public fact data lost.

## P1 falsification: PASS
- Throwaway copy OUTSIDE the repo (scratchpad/redcopy/packages/db: src, tests, scripts, package.json, tsconfig.json; node_modules junctioned to the main tree's), with only src/erasure.ts replaced by git show dba00eff:packages/db/src/erasure.ts (cmp: byte-identical to base; the diff against 9592357e is exactly the 3-line projection).
- Red there: the new test "profile-facts export ..." fails with "AssertionError [ERR_ASSERTION]: export leaks the profile fact proposalToken value". My oracle also fails there: key hits [$.profileFacts[0].proposalToken, [1], [2], [4], [5].proposalToken, [5].proposalPending] (the pending row's proposalPending leaked too).
- Green on the bound tree (above). Junction removed first (rmdir), then the copy deleted; main node_modules verified intact afterwards.

## P2 collateral: PASS
- Callers/consumers (grep packages/*, apps/*, mcp/*, scripts, contracts): the only production caller of exportStudent is apps/api/src/server.ts:672 (passes the bundle through as the response body). No reader of proposalToken/proposalPending exists outside packages/db/src/{profile-facts,erasure}.ts and tests. apps/web, apps/student, apps/widget and mcp/* have no reference to profileFacts, the export route or the two fields.
- Test files referencing exportStudent / profileFacts / proposeProfileFact / listProfileFacts (grep of packages/*/tests, apps/*/tests, mcp/*/tests; 18 files), all run via bash scripts/vc-testlock.sh from the matching package dir:
  - packages/db: erasure, admin-store, chat-threads, decisions, student-store, tenant -> 211 pass 0 fail; db-scope -> 11 pass 0 fail
  - packages/engine: crisis-escalation, rank, scribe-concern, scribe-persistence, student-graph -> 259 pass 0 fail
  - apps/api: acceptance-student-journey, chat-profile, chat-rank, voice-history, voice-readout-turn -> 122 pass 0 fail (chat-profile and voice-readout-turn are two files beyond the manifest list; green)
  - packages/schemas: student-api -> 20 pass 0 fail
- cd packages/db && bash ../../scripts/vc-testlock.sh pnpm exec tsc --noEmit -> no output, exit 0.
- Schema/OpenAPI: grep of apps/api/src/openapi.ts and packages/schemas/src for proposalToken/proposalPending -> no hits. openapi.ts:365-371 documents the export response as a description only (it already says it excludes write-ownership fields). Nothing to update.

## P3 scope: PASS
- git diff --name-only dba00eff..9592357e -> packages/db/src/erasure.ts, packages/db/tests/erasure.test.ts, qa/manifests/profile-facts-token-strip.md (exactly the allowed three).
- numstat: erasure.ts 3+/1-, erasure.test.ts 38+/0-, manifest 53+/0-. Zero removed lines in the test file (no assertion deleted or weakened); no skip/todo/xfail in the test diff; skipped=0 in every run above. git status in the worktree was clean before this verdict.
- proposalPending carries nothing the student needs: it is the internal two-phase publish flag (profile-facts.ts:40-41 "Internal publication metadata"; set true at propose, unset by the publish CAS at :192-193; used only as a read-visibility filter at :200, :215-221, :258). Student-facing state is carried by status and pendingChange, both still exported, and the student-facing reader listProfileFacts already strips proposalPending (:220-221). Losing it is not a regression for the data subject.
- Other row types: student, sessions, decisions, consents, chatThreads, usage, flags, facts, transcripts, checkpoints declare no token/lease/nonce fields in their doc types (grep of collections.ts, chat-threads.ts and siblings). The known internal ones are already stripped (edges writerToken ISS-122, approvalClaims.lease ISS-119, chatTurns publication/publicationLease/memorySnapshot/lease). Residual: approvalClaims (ScribeResolutionDoc.response) is Record<string, unknown> and copied as-is (tracked as ISS-export-token-strip-2); real writer output is a strict schema, so not a present leak.

Metrics: suite_runs=0 (no full-suite run; targeted files only: db 7 files, engine 5, api 5, schemas 1, plus oracle runs and tsc); oracle_runs=3 (bound green; copy red twice, incl. the new test); checker_wall_min~20

## PROPOSED-ISSUE lines (no ledger or QUEUE rows written; a coordinator PASS has no side effects)
- PROPOSED-ISSUE (low, observation): exportStudent returns rows with a pending (unpublished) proposal in full (value, pendingChange) that listProfileFacts deliberately hides (profile-facts.ts:215 filter), and with proposalPending now stripped an export reader can no longer tell those rows from published ones. For a data-subject access copy this is arguably correct (it is the student's data), but decide whether an unpublished proposal should be exported at all or be marked; no test pins either choice.
- PROPOSED-ISSUE (low, hardening): the new test sets proposalPending by a direct row update; a crash-injected real-path variant (as in my oracle) would pin the natural state. Optional.
- PROPOSED-ISSUE (low, already tracked): export copies ScribeResolutionDoc.response (Record<string, unknown>) as-is; the allowlist projection in ISS-export-token-strip-2 remains the durable fix.
