# Manifest — T-077 Compare guest guidance
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 0
Resumes: 0
Phase: ready-for-check
Status: ready-for-check
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/tools/navigate.ts:512
Round: 7 files, 1 criterion, est 8 min — partner navigation
Owners: VC engine and API
Executor: Codex
Executor rationale: shared tool metadata with guest guidance and signed-in routing
Base: ade21b393448c69c21dc024f551669ac86a1b5d9
Head: 013be784f3b6dd465081bd233cba808d4b366513
Plan approval: vc-compare-login-plan17 receipt 82a217d6557ec4b324357469382861e72cb55cad0c22c894dd709ac0473013d2
Audience/personas: Vidysea dev guests and signed-in synthetic students
Gates: local synthetic; no hosted credentials, no real student data
Acceptance + downstream: B2 Both Vidysea Compare pages require student login. Guests get no automatic navigation to these pages, explicit requests retain accurate sign-in guidance when invitations are enabled. When disabled no sign-in invitation or signed-in card. Preserve public search, PL Career Compare, signed-in routes, stable URL mapping and guest isolation.
Tests[B2]: packages/engine/tests/navigate.test.ts, packages/engine/tests/tool-catalog.test.ts, packages/engine/tests/guest-tool-promo.test.ts, packages/engine/tests/pathlynks-tools.test.ts, packages/engine/tests/ingest-routes.test.ts, packages/engine/tests/signed-in-partner-tools.test.ts, packages/engine/tests/retest-3dec-hindi-tools.test.ts, packages/engine/tests/batch-5dec-b25.test.ts, packages/engine/tests/fix-8dec-pl-guest.test.ts, packages/engine/tests/fix-9dec-career-library.test.ts, packages/engine/tests/fix-13dec-r39-followup-safety.test.ts, apps/api/tests/anonymous-route.test.ts — engine and API
SERIAL: API waits on shared engine route changes and machine-wide test lock
Pre-check[B2]: 013be784 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/navigate.test.ts tests/tool-catalog.test.ts tests/guest-tool-promo.test.ts tests/pathlynks-tools.test.ts tests/ingest-routes.test.ts tests/signed-in-partner-tools.test.ts tests/retest-3dec-hindi-tools.test.ts tests/batch-5dec-b25.test.ts tests/fix-8dec-pl-guest.test.ts tests/fix-9dec-career-library.test.ts tests/fix-13dec-r39-followup-safety.test.ts -> exit 0, 260 passed, 0 failed; apps/api node --import tsx --test --test-reporter=tap --test-concurrency=3 tests/anonymous-route.test.ts also passed (54 tests); after expanded invite tests engine tests/tool-catalog.test.ts 45 pass, tsc noEmit exit 0.
Falsify[B2]: Original release fails four engine tests and the direct link API case, D:/vc/.tmp/cmp-red-{engine,api}.tap. Repaired reports cmp-dev2-{engine,api}.tap and cmp-dev3-engine.tap.
Browser: D:/vc/.tmp/vc-compare-17-control.png + vc-nav17-vs-375-compare.json on dev. Partner df99316d CompareWorkspace guards both routes. Hosted retest pending.
Metrics: start=2026-12-17T13:50:30+05:30 end=2026-12-17T14:04:16+05:30 wall_min=14 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
