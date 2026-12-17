Verdict: PASS
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
SHA: `189219fc1e0aaed99bd74a68a34dffb6a6d1e05d`
Base: `2e2a0072243c9eb599ff03aff06910ec2b0ea60e`

### CHECK-PLAN

Verify guest portrait geometry, signed-in folding, launcher clearance, host lift, page layout, reply parity, README measurements and W14 scope. Reuse supplied browser evidence and independently falsify the guest selector using synthetic data.

### SCOREBOARD

| Check | Evidence | Result |
|---|---|---|
| Guest 360×640 | TAP 157 passed the ≥312 px threshold. Supplied browser JSON records a 540 px panel and 313 px conversation viewport. | PASS |
| Signed-in folding | TAP 148–150 and 189. At 360×640 the pending card remained folded. | PASS |
| Launcher, lift and resize | TAP 163, 171, 210–212. Guest height subtracts host lift. Inline resize retains precedence. | PASS |
| Page, landscape and desktop | TAP 176–177. The added selector requires guest, float, portrait and width ≤480 px. | PASS |
| Answer parity | TAP 158 and independent synthetic rendering confirmed the linked `.bot` reply and unlinked `.note`. Existing colour comparisons remain intact. | PASS |
| README | Signed-in measurements match TAP output of 169.1, 79.8 and 59.4 px. | PASS |
| W14 | Three permitted files changed. Existing assertions and thresholds preserved. | PASS |

### CHECKED-STATE

- `git rev-parse HEAD` returned the exact SHA above.
- `git diff --stat 2e2a0072 HEAD` returned three files, 17 insertions and three deletions.
- `git diff --check 2e2a0072 HEAD` returned no errors.
- `Get-FileHash` matched all five supplied source hashes.
- `git ls-files -- apps packages mcp` with the test-file filter returned 319 files. All ten widget test files were represented in the TAP.
- `Get-Content D:/vc/.tmp/gate-cmp17d-widget.tap -Tail 12` confirmed **544 passed, zero failed, zero skipped**. TAP SHA256 `70c29401b05b01e7212c7dbb42859ac0cd6bb2c0a324138f2c750bff52a36782`.

### Independent falsification

`node` via stdin, using the existing `floater.test.js` FakeEl fixture and isolated in-memory widget copies, exited 0.

```text
original PASS launch, guest float rule, auth/page excluded, bot href, unlinked note
mutant RED: phone guest selector missed mounted float
restored PASS launch, guest float rule, auth/page excluded, bot href, unlinked note
```

The mutant removed the guest attribute assignment at `vc-widget.js:1215`. No source files changed.

LIVE-BROWSER: Reused supplied Chrome geometry evidence as authorized. Independent Chrome launch encountered sandbox `EPERM` creating temporary Playwright artifacts. The escalation request failed. No fresh browser measurement claimed.

FAILURES: None.
REMAINING: None within T-077's requested scope.
ISSUES-WRITTEN: None.
SERIAL: Single independent checker. No delegation or full-suite rerun.

Metrics: start=2026-12-17T15:24:02+05:30 end=2026-12-17T15:26:24+05:30 wall_min=2.37 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=1 cycle=0 resumes=0 tokens=unavailable builder_min=12 check_min=2.37 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=142 mutants=1 defects_unit=0 defects_6c=0
