# Checkpoint - llm-chain-hop-timeout-vs-deadline (cycle 0, coordinator single)
Recorded 2026-11-25T17:54:28+05:30. Checked state: base f8342c5e, code head 2d5f4ff5 (manifest commit 790d0f98 changes only the manifest). Tier S. Policy proportional-verification/2026-11-22.19.

## Completed checks (evidence identity)
| id | command and scope | code identity | result | attribution |
|---|---|---|---|---|
| E1 | Pre-check reuse: the manifest's four Pre-check lines. Identity validated: commit 2d5f4ff5 equals the code head, command text equals the manifest How-to-verify commands, test blob packages/providers/tests/ollama.test.ts = 4458225 (checker hash-object of the git archive copy equals it). The same whole-file command was re-run by the checker in a copy (E2) and gave 65 pass. | src/index.ts and tests at 2d5f4ff5; deps unchanged | reused, not re-run on the bound tree | maker lines, validated by checker |
| E2 | whole file tests/ollama.test.ts via the shared lock, in a git-archive copy of 2d5f4ff5 (no edit) | 2d5f4ff5 | 65 tests, 65 pass, 0 fail | checker, qa/evidence/llm-chain-hop-timeout-vs-deadline-check/base-result.txt |
| E3 | own probe, loadTextChainConfig with no timing settings, fake fetch, mock timers, 1 ms steps; hop 2 answers 5900/5998/5999/6000 ms after its start, and hangs | 2d5f4ff5 copy | answers at 5900 and 5998; cut at 12000 for 5999, 6000 and hang (one alert each) | checker, probe-output.txt |
| E4 | own probe, explicit pairs (5000/120, 9000/12000, 5000/20000), both models hung | 2d5f4ff5 copy | loads as written; ends at 120, 12000, 10001 ms; one alert each | checker, probe-output.txt |
| E5 | mutant 1, constant back to 8_000, whole file, copy | m1 copy | 61 pass, 4 fail: p1-lk1 C4b, C13 first test, C13 invariant, C13 exact | checker, m1-result.txt |
| E6 | mutant 2, deadline constant 16_000, whole file, copy | m2 copy | 62 pass, 3 fail: p1-lk1 C4b, C13 invariant, C13 exact | checker, m2-result.txt |
| E7 | git diff f8342c5e 2d5f4ff5: test file 1 removed line (the 8_000 literal), src 2 lines (constant and its comment), .env.example comments only | git | as expected | checker |
| E8 | git grep for other defaults / readers of the setting in non-test source | 2d5f4ff5 | only loadTextChainConfig (src/index.ts:429-430) and createProvider (:2208, :2225) | checker |

## Remaining
none
