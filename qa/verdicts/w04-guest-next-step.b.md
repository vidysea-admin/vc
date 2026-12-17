# W04 T-077 — Independent checker B

**Verdict: FAIL**
Cycle checked: 1
Policy-Version: proportional-verification/2026-11-22.19
Tier: L
Base: `123a5869f8218897d792e7cd6bab31e9878610c3`
Head: `73fa621f052972d1005345cc9df512812cdbf944`

## Findings

**B2 — Bare Hinglish next steps lose context and bypass tool exclusions on both portals.**

| Follow-up | Expected | Observed |
|---|---|---|
| Mera next step kya hai? | Carry Germany topic | PASS |
| Next step kya? | Carry Germany topic | PASS |
| Next step kya hai? | Carry Germany topic | FAIL |
| Ab mujhe kya karna hai? | Carry Germany topic | FAIL |
| So what should I do next? | Carry Germany topic | PASS |
| What next? | Carry Germany topic | PASS |
| अब आगे क्या करूँ? | Carry Germany topic | PASS |
| मेरा अगला कदम क्या है? | Carry Germany topic | PASS |

**Reproduction:** Supply an answered general question, `What about studying computer science in Germany?`, followed by either failing phrase. The context judge receives only the current question. Neither answer-provider input contains Germany.

With an application-fee question or an unanswered previous turn and a synthetic judge suggesting Career Library, both failing phrases also produce inappropriate final sources.

- PathLynks returns `catalog-career_library`.
- Vidysea returns `catalog-vidysea_career_library`.

**Root cause:** `packages/engine/src/student/classify.ts:661–675` consumes `kya` or `karna` and rejects the remaining `hai` in bare-only matching. Consequently, `graph.ts:2784` skips context resolution and `graph.ts:5332–5354` skips the next-step tool exclusions.

## Verification evidence

Executed from `.worktrees/vc-dec17/packages/engine`:

```powershell
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

```text
tests 42
pass 42
fail 0
cancelled 0
skipped 0
duration_ms 16491.5054
exit 0
```

Independent synthetic falsification executed through `node --import tsx --input-type=module -` using in-memory fixtures, fake providers and the real `runStudentTurn` graph.

| Probe | Cases | Failed |
|---|---:|---:|
| Multilingual context and exclusion matrix | 38 | 4 |
| Downstream tool exclusions | 24 | 12 |
| **Total** | **62** | **16** |

Both independent graph probes exited 1. No previous-answer or older-topic leakage was observed in the tested shadow and answer-provider inputs. Zero provisional leads were emitted across the 62 cases.

**CHECKED-STATE:** HEAD and all six supplied SHA-256 hashes matched before and after verification. An unrelated test-file change appeared during checking, outside the five reviewed files.

**SCOREBOARD:** 0/1 changed acceptance criteria passed.

**REMAINING:** Repair bare Hinglish recognition and rerun the failing context and final-tool cases on both portals.

**LIVE-BROWSER:** Excluded by the synthetic-only handoff.

**ISSUES-WRITTEN:** None. Coordinator owns verdict persistence. No edits, external calls, delegation, or deployment performed.

Metrics: start=2026-12-17T12:47:51+05:30 end=2026-12-17T12:49:58+05:30 wall_min=2.12 agent_min=2.12 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=unavailable check_min=2.12 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
