# Checkpoint - kb-direct-scale-path (checker, cycle 0)
Code head 24003707 · base f8342c5e · policy proportional-verification/2026-11-22.19 · attribution: claude-sonnet-subagent (checker), verdict qa/verdicts/kb-direct-scale-path.md

| Check | Command and scope | Code hash | Test/config hash | Env | Result |
|---|---|---|---|---|---|
| C1 verify | in mcp/university-kb: `bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 --test-name-pattern="C12 scale: corpus-size alarm" tests/kb-direct.test.ts`, 13 collected | kb-direct.ts blob of 24003707 | kb-direct.test.ts dcc3ce3 | node + tsx, package lockfile unchanged | 13 pass, 0 fail |
| Pre-check reuse (maker's) | whole kb-direct.test.ts (81) and `kb-direct A2` of apps/api main.test.ts (20) | head 24003707 | dcc3ce3 and edeed85 equal blobs at head | same | reused, 81 pass and 20 pass (not re-run) |
| Copy probes | 8 PROBE tests in a copy of the head source and test file | head source copy | head test file + probes | copy, node_modules junction | 8 pass, 0 fail |
| Falsification a | base source + head tests, C12 pattern | f8342c5e source | dcc3ce3 | copy | 12 red, 1 green (expected) |
| Falsification b | guard dropped (`elapsed < -1`), C12 pattern | head source, 1-line edit | dcc3ce3 | copy | 3 red |
| Falsification c | `>=` to `>` on near-ceiling, C12 pattern | head source, 1-line edit | dcc3ce3 | copy | 1 red (4000 boundary) |

Evidence folder: qa/evidence/kb-direct-scale-path-check/. No full suite, no live database, no network, no model call. Not run: tsc typecheck (maker recorded exit 0 at 24003707; the check only reads types through tsx).
