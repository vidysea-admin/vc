Verdict: PASS  
Cycle checked: 0  
Policy-Version: proportional-verification/2026-11-22.19  
SHA: `c24555c5482d1ea5b3257ac9c4cbba993c062daa`  
Base: `70f1c15ef573a7e46058a06ad495d05c4f7a1c27`  
Tier: L, student-data, independent checker A

### W2 evidence

- All five supplied file hashes matched. The three changed files matched the pinned HEAD.
- `node --test --test-name-pattern="T-077 answer card|T-068 answer card|T-073 rules: the README" tests/floater.test.js` — **7 passed, 0 failed, 0 skipped**.
- `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --route 70f1c15ef573a7e46058a06ad495d05c4f7a1c27..c24555c5482d1ea5b3257ac9c4cbba993c062daa` — exit 0, `{"floor":null,"dual":false,"rules_fired":[]}`. Retained manifest Tier L.
- `node -` with an independent in-memory synthetic DOM comparison against `git show 70f1c15e:apps/widget/src/vc-widget.js` — exit 0. Same-site page removal produced one claim occurrence on HEAD, two on base, and one on HEAD again. History, suffix whitespace, button ordering and source exclusion were preserved.
- Six negative controls matched base behavior, covering raw-path mismatch, trailing whitespace, whitespace-only claims, mixed unverified claims, non-OK state and CRLF separators.

### Source and downstream review

`src/vc-widget.js:1748–1759,1786–1802` limits shared rendering to eligible exact matches after page processing. Existing reference chips, warning handling and source listing remain intact. Reviewed guest rendering, signed-in evidence, restored history and history export at lines 1599, 3607, 3915, 4020 and 4481. No API, ownership or scrolling changes in the diff.

Falsification[W2]: Base reproduced duplicate paragraph rendering. HEAD removed the duplicate while retaining the six negative controls.

No blocking findings. Local synthetic verification only. No browser, hosted backend, full-suite rerun, edits or external calls.

Metrics: start=2026-12-17T20:44:22+05:30 end=2026-12-17T20:46:45+05:30 wall_min=2.38 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable builder_min=16 check_min=2.38 maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19
