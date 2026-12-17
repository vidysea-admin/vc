Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
Head: `c24555c5482d1ea5b3257ac9c4cbba993c062daa`  
Base: `70f1c15e`  
Tier: L

### Independent evidence

- `git rev-parse HEAD` confirmed the requested SHA. All five supplied file hashes matched.
- `node --test --test-name-pattern="T-077 answer card|T-068 answer card|T-073 rules: the README" tests/floater.test.js` → **7 passed, 0 failed, 0 skipped**.
- `git diff 70f1c15e c24555c5 -- src/vc-widget.js` confirmed changes confined to claim presentation and styling.
- `node -` with an in-memory synthetic DOM comparison against `git show 70f1c15e:apps/widget/src/vc-widget.js` → exit 0.

**Falsification[W2]** — A reply matching only after `pageButtons()` rendered its claim twice on the baseline and once on the candidate. History, multiline suffix, page button, claim references and Sources contents remained intact. The claim link moves with its claim ahead of the page button.

Six additional controls produced identical baseline and candidate DOM and history, covering mixed verification, CRLF, spacing differences, whitespace-only claims, non-OK responses and post-transformation mismatches.

Accessibility inspection confirmed `role="list"`, native `LI` elements, the polite conversation log and preserved whitespace styling. Signed live evidence passed its selected regression test. No API, ownership or scrolling code changed.

**Failures:** None.  
**Remaining:** None within assigned scope.  
**Live browser:** Not run. Local synthetic verification only. Actual screen-reader announcements and hosted behavior remain unverified.  
**Issues written:** None.

Metrics: start=2026-12-17T20:44:39+05:30 end=2026-12-17T20:47:02+05:30 wall_min=2.38 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=16 check_min=2.38 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=143 mutants=0 defects_unit=0 defects_6c=0
