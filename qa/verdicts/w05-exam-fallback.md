# W05 — Independent checker A

**Verdict: PASS**
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Tier: L — student data
Head: `519282518ebef98f61d9159bca88f1debb8ae0cd`
Base: `9e1188644a9409bf7f40b7b676e07a4304cbbae9`

### Verification

| Check | Result |
|---|---:|
| Official exam regression tests | 28/28 PASS |
| Stress, amounts and NZ official-source tests | 37/37 PASS |
| Independent synthetic `runStudentTurn` probes | 22/22 PASS |
| Base falsification | 8 expected failures, 20 passed |

**B2/B24 acceptance — PASS.** Both fallback branches suppress fabricated dates, retain `no_sourced_answer`, omit `answerBasis`, and preserve the official reference. Counselling packages appear only on Vidysea.

English, Hindi and Hinglish passed on both portals. Masked synthetic names remained absent from web requests and responses. Accepted web answers retained `state: ok` and `answerBasis: web`. Crisis and stress regressions passed.

The base falsification independently reproduced six fabricated-date failures and two incorrect `web` attribution failures using the unchanged base graph loaded in memory.

### Commands executed

Working directory `D:\vc\.worktrees\vc-dec17\packages\engine`

```powershell
node --import tsx --test tests/fix-14dec-official-exam-sources.test.ts

node --import tsx --test tests/grounding-stress-skip.test.ts tests/fix-8dec-official-amounts.test.ts tests/fix-10dec-plg069-nz-official.test.ts 2>&1 | Select-Object -Last 10

git merge-base 9e118864 HEAD
git rev-parse HEAD
Get-FileHash src/student/graph.ts,tests/fix-14dec-official-exam-sources.test.ts,../../qa/manifests/w05-exam-fallback.md | Format-List Hash
```

Independent probes and base falsification used `node --import tsx --input-type=module -` with inline synthetic scripts. All three supplied file hashes matched before and after verification.

**CHECK-PLAN:** B2 fallback attribution and B24 preservation through the actual student graph entrypoint.
**SCOREBOARD:** 1/1 changed criterion passed, 65 regression tests and 22 independent probes passed.
**FAILURES:** None.
**REMAINING:** None within assigned synthetic scope.
**LIVE-BROWSER:** Excluded by handoff. Hosted acceptance remains separate.
**ISSUES-WRITTEN:** None. Read-only verdict returned for coordinator persistence.

Metrics: start=2026-12-17T12:26:48+05:30 end=2026-12-17T12:29:00+05:30 wall_min=2.2 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=4 check_min=2.2 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=132 mutants=0 defects_unit=0 defects_6c=0

Timing covers the observed test window. No source or Git mutations, external calls, credentials, real student data or deployment were used.
