# T-077 — Independent checker A

**Verdict: FAIL**
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Tier: L
Head: `013be784f3b6dd465081bd233cba808d4b366513`
Base: `ade21b393448c69c21dc024f551669ac86a1b5d9`

## Finding

**B2 — Hindi Course Compare requests lose tool-specific sign-in guidance.**

Independently reproduced through both `runStudentTurn` and the anonymous API using synthetic fixtures, `vidysea-dev`, invitations enabled, and no configured privacy judge.

| Question | Actual result |
|---|---|
| कॉलेज की तुलना कहाँ करूँ? | `ok`, College Compare link and accurate Hindi sign-in guidance |
| कोर्स की तुलना कहाँ करूँ? | `sign_in_required`, generic personal-advice invitation, no Course Compare guidance |
| कोर्स की तुलना कहाँ करें? | Same generic response |

`packages/engine/src/tools/catalog.ts:1139-1143` recognizes Hindi college comparisons but omits the equivalent course comparison. `packages/engine/src/tools/navigate.ts:535-539` also lacks that Hindi match. The request reaches the generic fallback in `graph.ts:5229-5233`.

The existing assertion at `tests/tool-catalog.test.ts:60-70` covers Hindi College Compare only. The missing Course Compare behavior falls within the requested Hindi acceptance check. I have not established that this recognition gap was introduced by this diff.

## Verification evidence

| Check | Result |
|---|---|
| Seven-file diff and pinned protocol hashes | Verified |
| Affected engine tests | **260 passed, 0 failed, 0 skipped** |
| Verified-partner anonymous API test with in-memory synthetic fixtures | **1 passed** |
| Guest automatic navigation | No Compare `hostAction` observed |
| Invitation suppression across 20 paired API requests | No sign-in invitation or signed-in Compare card when disabled |
| Signed-in College Compare and Course Compare | Correct destination URLs |
| Public University Finder and PathLynks Career Compare | Preserved |
| Anonymous persistence | Only `anonymous_counters` populated |

**Falsification B2:** An isolated in-memory copy of the Course Compare recipe with its former `public` classification reproduced the incorrect “without signing in” message. The original classification passed before and after the mutation. No source changes.

## Commands

```powershell
git rev-parse HEAD
git diff -U1 ade21b39 013be784
git diff HEAD --stat -- packages/engine apps/api
```

From `packages/engine`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/navigate.test.ts tests/tool-catalog.test.ts tests/guest-tool-promo.test.ts tests/pathlynks-tools.test.ts tests/ingest-routes.test.ts tests/signed-in-partner-tools.test.ts tests/retest-3dec-hindi-tools.test.ts tests/batch-5dec-b25.test.ts tests/fix-8dec-pl-guest.test.ts tests/fix-9dec-career-library.test.ts tests/fix-13dec-r39-followup-safety.test.ts
```

Output `260 passed, 0 failed`, duration 21.81 seconds.

From `apps/api`:

```powershell
node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/anonymous-route.test.ts
```

The sandbox denied temporary fixture creation with `EPERM`. The unrestricted execution approval request failed. The standard API run consequently recorded 10 passes and 44 fixture failures. The supplied maker TAP records 54 passes, which I inspected separately. I independently executed the relevant API case and synthetic matrix using `node --import tsx --input-type=module -` with memory-backed fixture storage.

**Remaining:** Correct Hindi Course Compare guidance and add the corresponding invitation-on/off regression coverage. Standard API execution remains independently unverified.

LIVE-BROWSER: Not applicable under local synthetic-only instructions.
ISSUES-WRITTEN: None. Coordinator records this verdict.
Source and Git state unchanged.

Metrics: start=2026-12-17T08:36:47Z end=2026-12-17T08:42:02Z wall_min=5.25 agent_min=5.25 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=14 check_min=5.25 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=315 mutants=1 defects_unit=1 defects_6c=0
