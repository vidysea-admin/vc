Verdict: FAIL
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
HEAD: `d32c2d411725a4563ce6d20224e76f9d21a298c2`
Base: `13b34dcb3de95180f59b647d7b6afb11da1d40cd`

**CHECK-PLAN** — T-077 SB4, Tier L. Independent synthetic guest-turn checks on both portals, including challenge cases for useful guidance, actual carry, exclusions, sourced responses and safety.

**FAILURES** — B2/SB4 useful guidance preservation. Two independently reproduced defects block acceptance.

1. **Actionable guidance gets overwritten.** `packages/engine/src/student/graph.ts:5592–5594` accepts arbitrary trailing words and commas after an intake phrase. The answer `"Tell me your grade and interests, then pick one course per country and list its compulsory modules."` was replaced with the fixed eligibility/cost answer on both portals. The instruction to list compulsory modules disappeared.
2. **A useful follow-up question and its options get discarded.** `graph.ts:5589,5604–5605` removes `nextAsk` before classifying the remaining text and replaces the options. With generic body `"Tell me your grade and interests."`, ask `"Can you list one course in Germany and one in Ireland so we can compare the modules?"` and options `["Compare modules","Compare internships"]`, both portals lost the question and its options.

**Independent reproduction** — Ran `node --import tsx --input-type=module` from `packages/engine` with an inline synthetic `runStudentTurn` harness using `fakeKb`, an echo privacy judge and mock guidance provider. Current question was `"What should I do next?"`, previous answer `"Both are options."`.

| Previous question | Guidance case | Vidysea | Pathlynks |
|---|---|---|---|
| Germany or Ireland for masters? | Action in body | FAIL | FAIL |
| Germany or Ireland for masters? | Action in separate ask | FAIL | FAIL |
| Germany for masters? | Action in body | Preserved | Preserved |
| Germany for masters? | Action in separate ask | Preserved | Preserved |

All four failing cases returned the fixed eligibility/cost answer. All four single-country controls retained the module guidance. Separate unanswered and masked-choice controls did not trigger replacement.

**SCOREBOARD** — Five focused tests passed. Four independent preservation cases failed across two distinct defects.

**Commands and evidence**

```text
git rev-parse HEAD
d32c2d411725a4563ce6d20224e76f9d21a298c2

git diff --stat 13b34dcb d32c2d41
2 files changed, 103 insertions(+), 1 deletion(-)

node --import tsx --test --test-reporter=tap --test-name-pattern="SB4|next step uses" tests/understand.test.ts
pass 3, fail 0, duration_ms 8506.4815

node --import tsx --test --test-reporter=tap --test-name-pattern="bare next steps|r39 safety" tests/fix-13dec-r39-followup-safety.test.ts
pass 2, fail 0, duration_ms 5370.0567
```

**CHECKED-STATE** — Source, test, manifest and checker SHA-256 hashes matched the supplied pins. Inspected existing `D:/vc/.tmp/decision-verified17-engine.tap` (223 passed, 0 failed) and `decision-verified17-api.tap` (55 passed, 0 failed). Those results are reused maker evidence.

**REMAINING** — Restrict replacement to genuinely generic intake across the complete answer and follow-up question. Add regression coverage for both reproduced cases on both portals.

**LIVE-BROWSER** — Outside the authorized local synthetic scope. No full suite run.

**ISSUES-WRITTEN** — None. Coordinator records this verdict. No source or Git mutations.

Metrics: start=2026-12-17T14:45:30+05:30 end=2026-12-17T14:48:11+05:30 wall_min=2.68 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=4 check_min=2.68 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=161 mutants=0 defects_unit=2 defects_6c=0
