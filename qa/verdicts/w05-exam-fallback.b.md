# W05 · T-077 · Independent checker B

Verdict: PASS
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Tier: L — student data
Head: `519282518ebef98f61d9159bca88f1debb8ae0cd`
Base: `9e1188644a9409bf7f40b7b676e07a4304cbbae9`

### CHECK-PLAN

Verify B2 and affected B24 invariants through the actual `runStudentTurn` entrypoint, covering both fallback branches, two portals, three languages, privacy masking, safety guards and accepted sources. Use synthetic providers exclusively.

SERIAL: Independent read-only coordinator. Delegation prohibited by handoff.

### SCOREBOARD

| Check | Result |
|---|---:|
| Official exam regression suite | 28/28 PASS |
| Stress, amounts and NZ official-source guards | 37/37 PASS |
| Independent fallback matrix | 12/12 PASS |
| Independent sourced controls | 2/2 PASS |
| Base falsification | 12/12 expected failures |
| Restored candidate | 12/12 PASS |

### CHECKED-STATE

Verified HEAD, both changed files and all three supplied source hashes. Installed checker hash matches the manifest. Candidate diff contains two files, 31 additions and 13 deletions.

### Evidence

Working directory `D:\vc\.worktrees\vc-dec17\packages\engine`, Node `v24.13.1`.

```powershell
node --import tsx --test tests/fix-14dec-official-exam-sources.test.ts
```

Exit 0. 28 passed, 0 failed, 0 skipped. Duration 3.067 seconds.

```powershell
node --import tsx --test tests/grounding-stress-skip.test.ts tests/fix-8dec-official-amounts.test.ts tests/fix-10dec-plg069-nz-official.test.ts | Select-Object -Last 10; exit $LASTEXITCODE
```

Exit 0. 37 passed, 0 failed, 0 skipped. Duration 3.367 seconds.

Independent probe executed through UTF-8 PowerShell stdin using `node --import tsx --input-type=module -`. The in-memory comparison loaded the original graph using `git show 9e118864:packages/engine/src/student/graph.ts`, TypeScript transpilation and a scoped module loader. No filesystem mutation.

- Both `vidysea-dev` and `pathlynks-preprod` exercised English, Hindi and Hinglish GMAT date questions with fabricated guidance and empty guidance.
- All twelve candidate responses preserved `no_sourced_answer`, omitted the `answerBasis` property and excluded both `23 August 2037` and the synthetic `ZZXPRIVATE` marker.
- Every response retained `https://www.mba.com/`. Only Vidysea included `/packages`.
- Both accepted-source controls retained the grounded answer, `state: ok`, `answerBasis: web` and the actual official registration URL.
- Existing masking, stress and crisis tests passed. The changed branches remain downstream of safety screening and use fixed official references.
- The initial independent probe incorrectly required an exact source count. I corrected that assertion to accommodate existing portal navigation links and reran the comparison.

**Falsify[B2] — unsupported exam-date attribution**

```text
summary head 12 pass 0 fail
summary base 0 pass 12 fail
summary restored 12 pass 0 fail
```

Base reproduced fabricated guidance with `model_knowledge` and incorrectly attributed the empty-guidance reference to `web`. Both defects disappeared on the candidate. The restored comparison passed without changing source files.

### Findings

FAILURES: None within the checked scope.
REMAINING: None for this synthetic coordinator check.
LIVE-BROWSER: Excluded by handoff. Hosted acceptance remains pending.
ISSUES-WRITTEN: None. Verdict returned for coordinator recording.

Metrics: start=2026-12-17T06:56:41Z end=2026-12-17T06:58:35Z wall_min=1.9 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=1 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=unavailable check_min=1.9 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=114 mutants=0 defects_unit=0 defects_6c=0
