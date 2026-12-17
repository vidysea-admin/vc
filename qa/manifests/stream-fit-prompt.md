# Manifest — T-077 Weighing two school streams by personal fit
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
dual-trigger: student-data packages/engine/src/student/lang.ts:926
Round: 2 files, 1 criterion, est 8 min — Weighing two school streams by personal fit
Owners: VC engine
Executor: Codex
Executor rationale: Personal-fit and measurable questions in two model prompts
Base: 7f023999e3fe5eb0804884455f112b97a5b6baa5
Head: 2fcc3898529e4c5a2ee8c1bb993904ae1fa42c9d
Plan approval: vc-stream-fit-plan17 99d3365d3ff55aa53562e13460e5fe011e6cd82eba15de5adf9669bf3b4b74fb
Audience/personas: Guest and signed-in student on both test sites
Gates: Synthetic only, no external changes or production data.
Acceptance + downstream: B2 B24. T-09 local prompt delivery only. Distinguish weighing two school streams for personal fit from direct comparisons on a specific measure. Include a distinct activity and reason for each stream within two sentences and a separate question exploring the stated subject confidence. Keep confirmed-memory exception for general guidance only, privacy, agency, language, API shape and signed-in B24.10 unchanged. No script, additional model calls or fabricated profile. Actual model adherence, scrolling and hosted score unverified.
Tests[B2]: packages/engine/tests/reply-shape.test.ts, fu34-comparison-ask.test.ts, student-classify.test.ts, followup-signedin-7dec.test.ts, grounding-stress-skip.test.ts, lang.test.ts, pl27-reply-lang.test.ts and fix-13dec-signedin-followup-facts.test.ts — guest, signed-in and downstream response regression checks
SERIAL: API consumes engine
Cycle 0 check: e4291c7f packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts -> 21 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-t09{focus,api}17.tap.
Cycle 0 check: e4291c7f packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts -> 78 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-t09other17.tap.
Release hold: Broader engine run and isolated repeat 192/193, TF-5 timing failed on both versions. See qa/checkpoints/baseline-reds.md. No release waiver.
Falsify[B2]: vc-kb-t09red17.tap failed missing instruction delivered to actual grounded request. Broader run and repeat: node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts -> 192 passed and one timing failure each. Sole classifier file (same command with tests/student-classify.test.ts only) returned 68/69 twice with identical normalized failure on 7f023999 and candidate, vc-t09-class-{baseline,actual}17.tap.
Browser: D:/vc/.tmp/vc-t09-path17.json plus 4 visible Chrome captures at 375 and 1366 px. Actual PathLynks guest graph, widget and both prompt requests with synthetic response providers. The approved synthetic question reached each intact with both sentences and one question displayed in Hinglish. Scroll needed to reveal the start on all 4, recorded offsets -400, -556, -325 and -484. No hosted score claim.
Metrics: start=2026-12-17T20:52:00+05:30 end=2026-12-17T21:11:40+05:30 wall_min=20 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=0 cycle=1 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19
Repair 1: Restore the original signed-in confirmed fact wording in the model-only prompt. Include the pre-existing PL-64 assertion. The grounded prompt has no saved-fact exception.
Pre-check[B2]: 2fcc3898 packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/fix-13dec-signedin-followup-facts.test.ts -> 214 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-kb-t09c1{,api}17.tap.
Falsification C1: vc-kb-t09pl64red17.tap, 1 failed before the repair. Four Chrome turns repeated in vc-t09-c117.json. TF-5 was green in the 214 and the timing group passed in three isolated processes, 4/4 each. The earlier timing failures remain documented and no release waiver is implied.
Independent verdicts: qa/verdicts/stream-fit-prompt.md and .b.md. Hosted test and score gates remain open.
