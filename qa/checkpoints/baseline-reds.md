# Baseline reds (policy .8-5, .17-2)

Known pre-existing reds, recorded once. A record is reusable only while baseline SHA, test node id and failure-message hash all match and the test file blob is unchanged. Owner: the base branch codex/vc-completion, not any batch merged on top of it. Recorded by the int-22nov-6c checker, 2026-11-22.

Baseline SHA: da97efbb512085de1a25f969b4715a10787b1afc (detached worktree D:/vc/.worktrees/int22nov-base). Reproduced alone on integrate/vc-22nov head too (packages/engine is byte-identical: `git diff --stat da97efbb HEAD -- packages/engine` is empty).

Message hash = first 16 hex of sha256 over the stable failure text (paths, timings and stack frames removed; numbers in timing text replaced by `<n>`).

| Kind | Test node id (package packages/engine) | Test file blob | Message hash | Evidence |
|---|---|---|---|---|
| red | tests/scribe-per-fact.test.ts :: "T046 private invocation metadata cannot authorize nested second graph sharing DB student and thread" | c14ef93266ee764e0ea3b5d9df3ba83e7718b772 | c5b96da3ae27eef1 | file alone on base: 47 tests, 45 pass, 2 fail; same on head. Text: `AssertionError [ERR_ASSERTION]: The validation function is expected to return "true". Received false` caused by `ProviderAuthorizationRefusedError: Provider execution was refused because authorization could not be verified.` (src/scribe/graph.ts:170) |
| red | tests/scribe-per-fact.test.ts :: "T046 serialized configurable actor fields cannot grant edit authority" | c14ef93266ee764e0ea3b5d9df3ba83e7718b772 | c5b96da3ae27eef1 | same run, same message |
| hang | tests/b18-suppression-outcome.test.ts :: "T-045 graph invocation abort during held leaf preflight prevents actual late execution" (file line 414) | 22075fe0a25582e6195b4a26a3689ac73fa7508d | 95efc4c14a0115ec | HANG with no completion and no assertion message. Last passing test: "T-045 approved history: unscoped graph cannot query or disclose even an empty authorized-looking profile" (the 19th passing test). The next test never finishes; the runner has no test timeout. On base `timeout 240` ended the run with exit 124 after 232 s; the first checker saw the same on head (killed after 19 min). Never run this file, or the whole engine `pnpm test`, without `timeout`. |
| flaky (load only) | evals/p1-runners.test.ts :: "B22 offline E1 CLI: actual entrypoint writes parseable scoreless pair for the canonical all-missing collection" | 9acb190123565bccc0eaac6041c8684f90163273 | ebb90f6c591539c7 | red once in the full-suite run (30 s timeout, `null !== 0`); the file alone passes 76/76 on base and on head |
| flaky (load only) | tests/student-classify.test.ts :: "TF-5 (ReDoS): classifyIntent stays linear on hostile input built from the new rule vocabulary" | 4ae3d85b382fc27f44763c8dfc0aa55a831ef42d | 344b42c27404aaa7 | red once in the full-suite run (timing assertion); the file alone passes 14/14 on base and on head |

Source logs for the full run: the first checker's scratchpad logs (packages_engine.test.log, base.b18.log); my own base runs: l2/base.scribe.log, l2/base.b18.log, l2/head.scribe.log (this session's scratchpad).

## T-077 comparison check, 17 December 2026

Baseline SHA 7f023999e3fe5eb0804884455f112b97a5b6baa5. The prior 4ae3d85b test blob above differs. This is a fresh measurement. The worktree ran the same classifier file separately before and after restoring the candidate prompt, verifying the file hashes. The new reply-shape test file was outside that run. No threshold change or test skip.

| Kind | Test node id (package packages/engine) | Test file blob | Message hash | Evidence |
|---|---|---|---|---|
| Timing failure on both revisions | tests/student-classify.test.ts :: "TF-5 (ReDoS): classifyIntent stays linear on hostile input built from the new rule vocabulary" | 90d70db7207a97accfaa4c96d4652849f73729f8 | 947b9dee08d8e3c9 | D:/vc/.tmp/vc-t09-class-baseline17.tap and vc-t09-class-actual17.tap. Each returned 68 passed and one failed. Baseline 2.40 and 17.22 ms. Candidate 2.23 and 14.79 ms. |

Command in packages/engine was node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/student-classify.test.ts. Hash uses the normalized assertion message with each numeric value replaced by <n>. This is an outstanding check, with no release waiver.

At 2fcc3898 TF-5 passed in the 214-test run and in three new processes in packages/engine. Each node --import tsx --test --test-name-pattern="TF-5" tests/student-classify.test.ts returned 4 passed, 0 failed. See D:/vc/.tmp/vc-t09-timing-{1,2,3}.log. No threshold change or release waiver.
