# T-077 — Guest pricing

**Verdict: PASS**
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Tier: L
Head: `c88e920b8e3a538c279a4749b675d9161259a966`
Base: `2a241494826e3ee6df93023d8cb2af3b69b574dd`

## Check plan

Review the approved J8 plan, B2/B24 requirements, three-file diff, deterministic pricing selection, safety precedence, context isolation and downstream API response.

SERIAL: Engine and API checks executed sequentially.

## Evidence

| Independent check | Result |
|---|---|
| `git diff 2a241494 c88e920b` | Three files, 78 insertions, 9 deletions. Matches plan. |
| Engine `node --import tsx --test --test-reporter=tap --test-name-pattern='^(J8\|F3\|F12):' tests/batch-4dec-d.test.ts` | 6 passed, 0 failed, 4.17s |
| Engine `node --import tsx --input-type=module` with synthetic provider spies and copied-context falsification | Exit 0, 5.5s |
| API `node --import tsx --input-type=module` with `buildAnonymousGraphDeps` and request/response schemas | Exit 0, 5.7s |
| `git diff --exit-code c88e920b --` scoped to four reviewed source/test files | Exit 0 |

**Independent findings**

- All three accepted phrases returned exactly `/packages`, `/contact`, `/services/counselling-for-study-abroad` and `/student/packages`.
- Zero provider, primary judge, backup judge, shadow-understanding or KB calls in the tested configuration.
- No registration suggestion, automatic navigation, invented price or injected history content.
- Unanswered overview, intervening unrelated turn, PathLynks and tuition controls returned no pricing carry. Historical crisis content escalated.
- API schema checks passed with both default invitation settings and `invite:false`. Counters recorded only `answered`.

The saved `price-verified17-engine.tap` and `price-verified17-api.tap` reports show 151/151 and 55/55 respectively. These are supplied results.

**Verification limitation.** The focused API route rerun encountered `EPERM` creating temporary fixtures. Escalation failed. Independent in-memory API wiring and schema checks passed. Hosted behavior and optional all-turn model safety screening remain outside this verdict.

No blocking defect found within J8 scope.

Metrics: start=2026-12-17T14:36:11+05:30 end=2026-12-17T14:39:47+05:30 wall_min=3.6 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=1 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=216 mutants=0 defects_unit=0 defects_6c=0
