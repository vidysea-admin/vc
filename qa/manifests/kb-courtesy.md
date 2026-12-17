# Manifest — T-077 Keep exact matches for polite KB questions
Contract: qa/contracts/counselling-engine.md B2 B24
Goal task: T-077
Date: 2026-12-17
Policy-Version: proportional-verification/2026-11-22.19
Protocol hashes: maker cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102 checker d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e
Fix cycle: 2
Resumes: 0
Phase: FEATURE_READY
Status: STALLED
Tier: L
Dual check: required
dual-trigger: student-data mcp/university-kb/src/source-kind.ts:208
Round: 3 files, 1 criterion, est 8 min — Keep exact matches for polite KB questions
Owners: VC university KB
Executor: Codex
Executor rationale: Student KB lexical search and its direct consumer
Base: 7f4083f7b694790e32e4e3472d32047e4f82911c
Head: 70f1c15ef573a7e46058a06ad495d05c4f7a1c27
Plan approval: vc-kb-courtesy-plan17 5048834079e59349979d3e5a922c4565483cdf3284c462b66eebc8523e10a513
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 B24. Only lexical contentWordsQuery strips leading polite question phrases and trailing comma please on explicit English questions. Preserve embedded terms, imperatives, fallback if no content remains, original /route, full-match threshold and visibility. No changes to auth, permissions, evidence, data sources, production or scoring. Test direct reader and student graph with synthetic records.
Tests[B2]: mcp/university-kb/tests/student-port.test.ts and kb-direct.test.ts, source-kind.test.ts. Engine country and claim checks — port and downstream regression checks
SERIAL: student graph consumes university KB
Cycle 0 check: 6a54f6d8 mcp/university-kb node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/kb-direct.test.ts tests/student-port.test.ts tests/source-kind.test.ts -> 112 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. packages/engine same test command tests/country-kb-3dec.test.ts tests/claims-guard.test.ts -> 39 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-{c0,engine}17.tap.
Falsify[B2]: D:/vc/.tmp/vc-kb-red17.tap 3 failed 1 passed. First rerun 110/111 due to second /route inside same 404 cooldown. Isolated client for independent polite case, original route case retained. Default source tagging, paraphrase mock, score 1 for plain and 5/6, 5/7, 5/6 before. All four 1 after, partial 2/3 still abstains.
Browser: D:/vc/.tmp/vc-kb-c017.json, 16 PNGs. Real local widget, graph, port and direct client. Fake DB, synthetic evidence and mock model. Both guest configurations 375 and 1366 px. 12 cited replies plus 4 withheld after withdrawal. Duplicate visual claim line is a separate UI issue. No hosted score or live data.
Metrics: start=2026-12-17T20:08:00+05:30 end=2026-12-17T20:36:56+05:30 wall_min=29 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=2 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair 1: Both cycle 0 checks found contracted negatives missing a match. Recognize auxiliary contractions and preserve negative instructions. Compare lexical query with the plain form without changing existing filler word filtering.
Cycle 1 check: 4c950818 mcp/university-kb node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/kb-direct.test.ts tests/student-port.test.ts tests/source-kind.test.ts -> 112 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. packages/engine same test command tests/country-kb-3dec.test.ts tests/claims-guard.test.ts -> 39 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-c1{,engine}17.tap
Falsification C1: vc-kb-c1red17.tap 2 failed, 2 passed. vc-kb-signedc117.log synthetic student graph gives five verified cites and four abstentions. vc-kb-c117.json with 16 local Chrome captures of contractions, courtesy, consent withdrawal. Mock providers, no hosted score.
Repair 2: Cycle 1 found lost courtesy terms on do and don't imperatives and missed shall. Use explicit subject recognition for ambiguous do forms, preserving unsupported phrases without widening matches. No change to the lexical filler list. Both earlier review pairs and evidence remain on disk.
Pre-check[B2]: 70f1c15e mcp/university-kb node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/kb-direct.test.ts tests/student-port.test.ts tests/source-kind.test.ts -> 112 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. packages/engine same test command tests/country-kb-3dec.test.ts tests/claims-guard.test.ts -> 39 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-c2{,engine}17.tap
Falsification C2: vc-kb-c2red17.tap 3 failed, 1 passed. vc-kb-c217.json with 16 visible local Chrome captures of don't and shall questions plus consent withdrawal. Current working widget, direct client and synthetic model. No hosted score.
HUMAN_GATE: Cycle 2 A FAIL and B FAIL. Imperative requests ending with a question mark could gain an exact match. See qa/verdicts/kb-courtesy.c2.a.md and .c2.b.md. No third cycle. Owner recovery requested. The three files in this unit were restored to 7f4083f7 following the regression, preserving the independently scoped widget work and all failure evidence. The original polite-query miss remains.
