Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `e4291c7fa3c15322a467dbdc05145368eb46f4be`  
Base: `7f023999e3fe5eb0804884455f112b97a5b6baa5`  
Tier: L · Independent checker B

### CHECK-PLAN
Verify B2/B24 prompt delivery, student safety, comparison precedence, language, agency, downstream response handling and TF-5 baseline identity.

### SCOREBOARD
- **21/21 scoped tests passed**, zero failures, zero skips.
- Both guidance paths require distinct reasons and activities, a separate confidence question and no inference of low ability.
- Explicit measures retain direct-answer precedence. The confirmed-fact recommendation exception remains exclusive to general guidance.
- Guest T-09 preserved the synthetic Hinglish question, made one guidance request per path and displayed the supplied follow-up exactly once.
- Signed-in B24.10 routing regressions passed.

### CHECKED-STATE
Verified all seven supplied file hashes and candidate HEAD. The complete diff contains two files, 34 additions and two deletions.

`lang.ts:926–939,968–969` carries the comparison instructions. `graph.ts:6699–6728,6954–6959,7042–7043,7102–7103,7113–7126,7159–7184` preserves follow-up filtering, deduplication, privacy checks and source handling. No routing, API, schema or additional provider-call changes.

### Commands and evidence

From `D:/vc/.worktrees/vc-compare17/packages/engine`:

```powershell
git diff --stat 7f023999 e4291c7f
git diff 7f023999 e4291c7f -- src/student/lang.ts tests/reply-shape.test.ts
node --import tsx --test --test-name-pattern="T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts
```

Output: `tests 21, pass 21, fail 0, skipped 0, duration_ms 6559.8356`.

Independent falsification using `node --import tsx --input-type=module` with an isolated in-memory prompt copy returned `Both prompt checks green, grounded copy missing stream-fit rejected, originals green`.

### Outstanding release hold

Inspected `D:/vc/.tmp/vc-t09-class-{baseline,actual}17.tap` using `Select-String` and `Get-Content`. Both recorded **68/69**, with TF-5 failing at `student-classify.test.ts:227`.

| Revision | 200 repetitions | 600 repetitions |
|---|---:|---:|
| Baseline | 2.40 ms | 17.22 ms |
| Candidate | 2.23 ms | 14.79 ms |

Verified identical test blob `90d70db7207a97accfaa4c96d4652849f73729f8` and independently recomputed matching normalized assertion SHA-256 `947b9dee08d8e3c9e03bc3bb95b7f48fe7d7f0afaca9e86507774c9fbd935b02`.

**TF-5 remains unresolved and unwaived.** This scoped verdict does not authorize release.

FAILURES: None attributable to the reviewed change.  
REMAINING: No outstanding scoped prompt checks. Live model adherence, hosted quality, scrolling and full-suite execution excluded by assignment.  
ISSUES-WRITTEN: None. Read-only handoff.  
Timing: Identity and diff 20s, scoped execution 9s, downstream and baseline inspection 35s, independent falsification and final verification 15s.

Metrics: start=2026-12-17T21:06:59+05:30 end=2026-12-17T21:08:18+05:30 wall_min=1.32 agent_min=1.32 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=13 check_min=1.32 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=79 mutants=1 defects_unit=0 defects_6c=0
