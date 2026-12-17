# Manifest — T-077 Guest site steps for saving a programme
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 1
Resumes: 0
Phase: checked-PASS
Status: checked-PASS
Tier: L
Dual check: required
dual-trigger: student-data packages/engine/src/student/graph.ts:5230
Round: 2 files, 1 criterion, est 8 min — Guest site steps for saving a programme
Owners: VC engine
Executor: Codex
Executor rationale: Guest and authenticated response boundaries in the student graph
Base: 6a2018f02902e0da4819e8a04afcfd57f1055065
Head: d0d46af7e9703b3929d0d1e861c6f39163873178
Plan approval: vc-site-shortlist-plan17 3640e7975e6725963311d681c82c3ed581448fdcdcc03c0d803bcdbdcc63e7ce
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 B24 T-18 v_j8a. Anonymous Vidysea dev explicit here/on-site how-to. Reuse University Finder. Sign in, save the programme once, avoid toggling an existing Shortlisted item and open Shortlisted in the sidebar. Never perform a write or automatic host action. Fixed English, Hindi and Hinglish instructions. Preserve safety, advice, records, mutations, PathLynks and signed-in behavior. No claim of actual shortlist change, hosted score, scrolling or sign-in coverage.
Tests[B2]: packages/engine/tests/batch-4dec-d.test.ts, apps/api/tests/anonymous-route.test.ts, apps/api/tests/anonymous-lead-sse.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Initial check: e3554de1 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/batch-4dec-d.test.ts tests/navigate.test.ts tests/guest-tool-promo.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/rank-fallback-3dec.test.ts tests/signed-in-partner-tools.test.ts tests/lk5.test.ts tests/reply-shape.test.ts -> 239 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-short-c0{engine,api}17.tap.
Falsify[B2]: D:/vc/.tmp/vc-short-red17.tap 2 failed (missing how-to and translated warning), 1 passed. vc-short-green17.tap 3 passed.
Browser: D:/vc/.tmp/vc-short17.json and 10 scrolled PNGs. Actual local widget and graph, mock providers and language detection in visible Chrome. Overview, pricing and three localized shortlist questions at 375 and 1366 px on the Vidysea guest configuration. No host actions or retrieval. Shortlist answers linked the exact public search URL. No account sign-in, save or hosted rerating. Partner source bac1ae6f UniversityDetails.tsx:1065–1106 and StudentPortalSidebar.tsx:53.
Metrics: start=2026-12-17T19:39:00+05:30 end=2026-12-17T19:52:13+05:30 wall_min=13 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair 1: Preserve the exact question boundary while accepting harmless trailing punctuation, space normalization, Hindi word order and Hinglish spellings. Do not match mixed requests.
Pre-check[B2]: d0d46af7 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=2 tests/batch-4dec-d.test.ts tests/navigate.test.ts tests/guest-tool-promo.test.ts tests/fix-13dec-r38-followup-site-help.test.ts tests/rank-fallback-3dec.test.ts tests/signed-in-partner-tools.test.ts tests/lk5.test.ts tests/reply-shape.test.ts -> 239 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed. D:/vc/.tmp/vc-short-c1{engine,api}17.tap.
Falsification C1: vc-short-variantsred17.tap 2 failed, vc-short-variantsok17.tap 3 passed. D:/vc/.tmp/vc-short-c117.json and PNGs showed the six exact punctuation and multilingual variants in the extended flow at 375 and 1366 px. None fired a host action. The beginning still required scrolling. No account changes or hosted acceptance.
Independent verdicts: qa/verdicts/guest-shortlist-help.md and .b.md. Hosted test and score gates remain open.
