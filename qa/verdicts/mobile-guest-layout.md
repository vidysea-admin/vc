# T-077 — Independent checker A

Verdict: PASS
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Head: `189219fc1e0aaed99bd74a68a34dffb6a6d1e05d`
Base: `2e2a0072243c9eb599ff03aff06910ec2b0ea60e`

## Evidence

| Check | Result |
|---|---|
| Guest portrait geometry | PASS. Recorded 312 px conversation at 360×640. Footer and composer assertions retained. |
| Signed-in folding | PASS. Browser TAP confirms folded card on reveal and 116 px conversation at 360×640. |
| Launcher, lift and resize | PASS. Independent synthetic check confirmed 72 px lift for a 64 px banner, restoration to zero and inline resize. |
| Page, landscape and desktop | PASS. Guest override restricted to portrait floating layouts up to 480 px wide. Existing browser layout checks green. |
| Parity and reply roles | PASS. Independent synthetic linked `.bot` and sourceless `.note` checks passed. Browser parity test 158 passed. |
| README and W14 | PASS. Recorded signed-in measurements match 169.1/79.8/59.4 px. Three expected files changed. No weakened assertions or pop-out changes. |
| Package coverage | PASS. All 10 widget test files represented in TAP. 544 passed, zero failed, skipped or cancelled. Workspace scope confirmed as 319 test files. |

## Commands and results

- `git rev-parse HEAD` → `189219fc1e0aaed99bd74a68a34dffb6a6d1e05d`
- `git diff --check 2e2a0072 189219fc` → clean.
- `git diff --name-only 2e2a0072 189219fc` → widget README, `vc-widget.js`, `floater.test.js`.
- `git ls-files 'apps/*.test.*' 'packages/*.test.*' 'mcp/*.test.*' | Measure-Object` → 319.
- `Get-Content ../../.tmp/gate-cmp17d-widget.tap -Tail 15` → 544/544 passed.
- `node -` with an in-memory synthetic fixture against both Git revisions → PASS. Guest override absent on base, active only for guest float on HEAD. Both height expressions returned 540/468/560/240 px for the tested inputs. Auth and page excluded.

**Live-browser evidence** reused from the authorized package run. Independent Chrome launch failed because the sandbox denied temporary profile creation and the approval request failed. The independent falsification used the local fake DOM and actual widget source. No full suite rerun.

**Failures:** None within T-077 scope.
**Remaining:** None for this checker verdict.
**Issues written:** None. Coordinator records this verdict.

Metrics: start=2026-12-17T15:23:58+05:30 end=2026-12-17T15:26:50+05:30 wall_min=2.87 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=12 check_min=2.87 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=172 mutants=0 defects_unit=0 defects_6c=0
