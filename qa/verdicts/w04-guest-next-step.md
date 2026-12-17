# Verdict: FAIL

Cycle checked: 1
Policy-Version: proportional-verification/2026-11-22.19
Unit: T-077 W04 guest next steps
Tier: L — independent checker A
Base: `123a5869f8218897d792e7cd6bab31e9878610c3`
Head: `73fa621f052972d1005345cc9df512812cdbf944`

## CHECK-PLAN

Verify B2 guest next-step resolution, latest answered general question selection, shadow isolation, provisional leads and final tool exclusions on both portals using synthetic providers.

## SCOREBOARD

| Check | Result |
|---|---|
| Requested regression tests | PASS — 42/42 |
| Independent synthetic matrix | FAIL — 112/128 passed |
| English and Devanagari variants | PASS |
| Hinglish including `Mera next step kya hai?` | PASS |
| Hinglish `Next step kya hai?` | FAIL |
| Shadow isolation | PASS |
| Provisional leads | PASS — zero emitted |
| Final tool exclusions | FAIL |

## FAILURES

**B2 — Bare Hinglish next-step detection loses context and bypasses tool exclusions on both portals.**

`packages/engine/src/student/classify.ts:661,671–675` consumes `kya` in the initial match, leaving `hai` as the suffix. The suffix validator consequently rejects the bare question.

Independently reproduced on `pathlynks-preprod` and `vidysea-dev`.

1. After an answered general question, `What about studying computer science in Germany?`, asking `Next step kya hai?` sends only the current question to the answer provider. The previous question receives no context judgment.
2. After `What is the application fee for engineering after 12th?`, the same follow-up produces a Career Library link despite the prior topic exclusion when the synthetic judge suggests that tool.
3. When `Next step kya hai?` is itself the preceding answered turn, `What next?` incorrectly carries that topicless question.

Affected downstream locations are `graph.ts:2784`, `3614–3618`, `4784–4788` and `5332–5354`.

The positive control `Mera next step kya hai?` carries Germany and suppresses the application-fee tool correctly.

## Commands and evidence

Working directory `D:\vc\.worktrees\vc-dec17\packages\engine`.

```powershell
node --import tsx --test tests/understand.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/lead-every-answer.test.ts
```

```text
tests 42
pass 42
fail 0
cancelled 0
skipped 0
duration_ms 16277.9672
Exit 0
```

Independent synthetic graph matrix executed through `node --import tsx --input-type=module -`, covering eight phrases, eight context scenarios and both portals.

```text
total=128 shadows=98 leads=0 failures=16
Next step kya hai? failures=16
Other seven phrases failures=0
Exit 1
```

Minimal independently executed reproduction:

```powershell
@'
import {isNextStepAsk as step} from './src/student/classify.ts';
import {needsGuestContext as needs,resolveGuestFollowUp as resolve} from './src/student/graph.ts';
const t='Next step kya hai?', ctx=[{q:'What about studying computer science in Germany?',a:'Answered'}];
console.log(step(t),step(t,true),needs(t,ctx),resolve(t,ctx));
console.log(resolve('What next?',[{q:t,a:'Answered'}]));
'@ | node --import tsx --input-type=module -
```

```text
true false false Next step kya hai?
What next? (follow-up to: "Next step kya hai?")
```

## CHECKED-STATE

All six supplied SHA-256 hashes matched before and after checking. HEAD remained unchanged. An unrelated concurrent modification appeared in `fix-14dec-official-exam-sources.test.ts`, outside the executed test set. The judged source and requested tests remained unchanged.

## REMAINING

Repair bare Hinglish recognition and add regression assertions covering both current and preceding `Next step kya hai?` turns, including guarded final tool selection. Recheck the affected behavior independently.

LIVE-BROWSER: Not applicable under the synthetic-only handoff.
ISSUES-WRITTEN: None. Coordinator owns recording.
No source edits, external calls, deployment or full-suite execution.

Metrics: start=2026-12-17T12:47:51+05:30 end=2026-12-17T12:49:53+05:30 wall_min=2.03 agent_min=2.03 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable builder_min=11 check_min=2.03 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
