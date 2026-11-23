# engine-stale-tests - checker cycle 0 evidence (own runs, 2026-11-23, one lock call, free C: 8.3 GB, free RAM 3.58 GB)
Head 46e1ad97 (code head bfde391c; test files blob-identical). Round log: D:/_chk_engine_stale_tests/logs/round1.out (11:15:48 to 11:19:14).
Copies: D:/_chk_engine_stale_tests/r-<row>/ (packages/engine + skills + root tsconfig, node_modules junctions to the bound tree, read only). Each row: named test node green in the copy, one single-hunk edit (hunk count asserted by script), same node red, edit never applied to the bound tree (git status clean).

## Step 3 (bound tree, `npx tsx --test --test-timeout=60000 --test-force-exit <file>`)
- scribe-per-fact.test.ts: 48 tests, 48 pass, 0 fail, 0 cancelled, 0 skipped, exit 0
- b18-suppression-outcome.test.ts: 126 tests, 81 pass, 0 fail, 0 cancelled, 45 skipped, exit 0
- `pnpm run typecheck` (packages/engine): exit 0
- no `skip`, `todo`, `.only` or xfail text in `git diff 90930699 HEAD -- packages/engine/tests`

## Falsification table (green before in the copy, red after)
| row | edit (single hunk) | node(s) | before | after | assertion that fired |
|---|---|---|---|---|---|
| c (B2) | graph.ts:229 actor from `runtime.configurable?.approvalMetadata ?? winner` | T046 serialized configurable actor fields | 1/1 pass | 0/1 | ApprovalResponseError: winning decision metadata differs from current proposal (the forged config changed the decision) |
| d1 (B3) | graph.ts:143 binding comparison replaced by `false` (my own single-hunk variant; the manifest cell is two hunks) | T046 private invocation metadata ... nested second graph | 1/1 | 0/1 | the rejection predicate (name === ProviderAuthorizationRefusedError) got ApprovalResponseError from the node check: the test pins the guard at :143 |
| e (B23.3) | graph.ts:139 `if (!authority) return;` inserted | T-062 bare graph invoke (NEW test) | 1/1 | 0/1 | Missing expected rejection |
| b1 (B18) | test file line 448 `controller.abort();` removed | b18 held leaf preflight | 1/1 | 0/1 | a caller abort during the held leaf read cannot end in a result |
| b2 | test file line 646 abort removed | b18 empty-context release read | 1/1 | 0/1 | an aborted release read cannot return a candidate approval |
| b3 | test file line 818 abort removed | b18 held summary generation and verification | 2/2 | 0/2 | assert.ok("error" in await observed) |
| a1 (B23.3/B18) | graph.ts:165-166 race and post-read check -> `await reading;` | the four b18 abort tests | 4/4 | 3/4 | only the leaf test red, by an unhandled AbortError at graph.ts:136 (side effect, as the manifest says) |
| a2 | a1 plus `cancelled.catch(() => undefined)` | the four b18 abort tests | 4/4 | 4/4 (NOT red) | none: outcome unchanged because the node layer also enforces the abort |
Not run: manifest row a3 (five hunks in graph.ts, not a single-hunk edit) and the E1 wrapper-not-installed edit (my b-rows plus step 3 cover its claim). Builder numbers for a3 are unreproduced here.

## Hostile probe (copy r-probe, product code unmutated): forged config variants, all inert
casing (`CounsellorId`, `ApprovalMetadata`, `counsellorid`), blank actor (`counsellorId: ""`), nested key (`nested.approvalMetadata`, `metadata.approvalMetadata`), forged `winner` key: 4 of 4 pass with source.counsellorId "real-actor", claim approvalMetadata.counsellorId "real-actor", and no `FORGED_CONFIG`, forged timestamp or "forged" in any fact or claim. Whole probe run 5/5 (with the repaired test).

## Leftover direct invokes
`git grep "graph.invoke("` in the two files: one hit, the intentional bare invoke in the new T-062 test. No unrepaired sibling.
