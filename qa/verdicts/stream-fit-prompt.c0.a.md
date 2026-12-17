Verdict: FAIL  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: e4291c7fa3c15322a467dbdc05145368eb46f4be  
Base: 7f023999e3fe5eb0804884455f112b97a5b6baa5  
Tier: L

### Blocking finding — B2/B24

`packages/engine/src/student/lang.ts:939` changes the saved-fact instruction from `memory holds a confirmed fact` to `memory holds a relevant confirmed fact`. This breaks the existing PL-64 assertion at `packages/engine/tests/fix-13dec-signedin-followup-facts.test.ts:29`, omitted from the manifest’s selection.

The exception remains semantically present, but the regression test fails before checking memory delivery. The test blob is unchanged across both revisions (`3a602b5150b6471ba5a9a4d80cab9b71b9b9c2a0`).

Restore the compatible wording while retaining relevance, then include PL-64 in the repair check.

### Independent evidence

Commands run from `packages/engine`:

```powershell
node --import tsx --test --test-name-pattern="T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts
```

21 passed, 0 failed, 0 skipped.

```powershell
node --import tsx --test --test-name-pattern="PL-64: the guidance prompt" tests/fix-13dec-signedin-followup-facts.test.ts
```

0 passed, 1 failed, 0 skipped. Exit 1, `ERR_ASSERTION` at line 29.

```powershell
git grep -c -F 'which is best FOR THEM and memory holds a confirmed fact' 7f023999 HEAD -- src/student/lang.ts
```

Baseline has one match. Candidate has none.

### Downstream and safety

Both prompt paths contain distinct stream reasons and activities, confidence exploration, protection against assumed low ability, explicit-measure precedence and student agency. The confirmed-memory recommendation remains general-guidance only.

Inspected `graph.ts:6699–6729,6954–6960,7042,7102,7159–7178` and `apps/api/src/anonymous.ts:1087,1128`. Question separation, duplicate suppression, safety guards, language handling and response consumption remain unchanged. T-09 independently exercised both synthetic provider paths.

Falsification[B2]: `vc-kb-t09red17.tap` records the old prompt failing `/each stream/i`. Independent candidate rerun passed.

### Outstanding TF-5 release hold

Compared both supplied TAP files and independently recomputed the normalized failure hash.

| Revision | Passed | Failed | 200 / 600 reps |
|---|---:|---:|---|
| Baseline | 68 | 1 | 2.40 / 17.22 ms |
| Candidate | 68 | 1 | 2.23 / 14.79 ms |

Both match hash `947b9dee08d8e3c9` and unchanged classifier test blob `90d70db7207a97accfaa4c96d4652849f73729f8`. The timing failure remains outstanding without waiver.

No full suite, live model, hosted quality or scrolling verification. No edits.

Metrics: start=2026-12-17T21:06:58+05:30 end=2026-12-17T21:08:32+05:30 wall_min=1.57 agent_min=1.57 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=13 check_min=1.57 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
