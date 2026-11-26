# Verdict: llm-base-provider-spend-uncapped (Mode A, one checker)
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Bound to: D:/vc/.worktrees/llm-spend (branch wave/llm-base-provider-spend), bound head f8da2de3, code head eaf81679, base 790d0f98. Own runs on the bound tree 2026-11-26 13:25 to 13:27 (+05:30); mutants and probes in copies built with git archive of eaf81679, 13:27 to 13:35. The bound tree was not edited (git status: only the evidence folder untracked).

## Check plan
Tier M as dispatched (route tool: floor null, dual false). Own runs: each criterion's verify command, plus the wide files. Falsification: the maker recorded one green/red pair per changed criterion; I re-proved each criterion with a mutant in a copy (6 mutants, over the cap of 3 for M, but one test file each; guidance only). Three own probes beyond the manifest's tests. Every run went through scripts/vc-testlock.sh; no fan-out.

VERDICT: PASS
SCOREBOARD: 4/4 criteria met, 0/0 invariants
TIER: M (as dispatched)

## C1 PASS
- Re-run: litellm.test.ts 29 pass 0 fail (evidence c1-litellm.txt); providers wide 136 pass, 165 with litellm, 0 fail (c1-providers-wide.txt). Diff scope: 10 files in `git diff --numstat 790d0f98..eaf81679`, equal to the manifest list; no assertion deleted or weakened; existing litellm tests unedited.
- Mutant M1 (`litellmSpendHooks` returns {} always, so the hook is never built, providers/src/index.ts:2248): litellm.test.ts 3 red, C14 pattern 12 red. Killed.
- Mutant M2 (`resolveLiteLlmPrice` returns a zero price, index.ts:2160): litellm.test.ts stays green (29), C14 pattern 12 red (unknown-price startup tests and counted-spend tests). Killed by the API tests, not the provider tests; acceptable, the provider tests pass the price in.

## C2 PASS
- Re-run: C14 pattern 17 pass (c2-c14-pattern.txt); engine cards 85 pass (c2-engine-cards.txt). Base calls are reserved before sending, settled to reported usage, feed the per-turn meter, are refused before any request at the cap, and the 80 percent alert fires once.
- Own probe A (copy p1, real code): a scribe with VC_MODEL_SUMMARY on a second litellm model sends 3 requests (1 extraction, 2 on the summary model) and the spend is exactly 3 x 0.0003 = 0.0009 USD, so the summary role is counted. Probe B: scribe at the cap, then resume: 503 ai_unavailable, 0 base requests. Probe C: 1.2 USD base spend in November, 0 at 2026-12-01 00:00:01 UTC, over HTTP (month change resets).
- Mutant M6 (the `mapError` line for ChainBudgetExhaustedError removed, server.ts:759): the scribe-start-at-cap test is red. Killed.
- The manifest's admitted gaps, judged: pre-brief makes no provider call (moot). Resume and the summary role use the same hooked provider and the same `mapError`, and probes A and B show them behaving as the plan says. The contract text names "a scribe/summary call"; it holds (probe A), but no repo test pins the summary role (P1).

## C3 PASS
- Re-run: the whole chat-profile file 90 pass (c4-chatprofile-full.txt), including "C14 base spend: screen". With the cap spent the screen request is sent and counted and the student gets the degraded reply (200), never the crisis text; classifier and screen go through `countOnly`.
- Mutant M4 (`countOnly` replaced by the refusing `beforeRequest` for the screen, apps/api/src/index.ts:686): both C3 student tests red (cap-alert test and the screen test). Killed.
- Mutant M3 (month reset skipped, guard `roll()`, index.ts:339): alerts.test.ts red (the A2 re-arm test and the count-only month test); the pattern run stays green. Killed by alerts.test.ts.

## C4 PASS
- Re-run: alerts.test.ts 18 pass 0 fail (c4-alerts.txt); the "C14 base spend: startup" tests pass inside the 17. Startup refuses a missing or bad cap and an unknown price before any connection. I read the error text at packages/providers/src/index.ts:2160-2181: "no price for a litellm model in use ..." names the settings, no model id and no value. Gemini routes and injected-provider paths (lk7Session, LK1w, gemini :1533, :1567) are in the 90-pass whole file, unedited.
- Mutant M2 above also covers the unknown-price stop (4 startup tests red).

## Mutant table (copies only, never the bound tree)
M1 hook off: red. M2 price 0: red (API tests). M3 no month reset: red (alerts). M4 screen refused at the cap: red. M5 summary role given an unmetered dependency set (apps/api/src/index.ts:701): ALL existing tests stay green (pattern 17 pass); only my probe A turns red (spent 0.0003 for 3 calls). SURVIVED, see P1. M6 503 mapping removed: red.

PROPOSED-ISSUE: P1 low: no test pins that the summary role model is counted. Changing `baseDeps` to `meterDeps` in the `withRoleModels(... ["summary"], ...)` call at apps/api/src/index.ts:701 leaves every test in chat-profile, alerts and litellm green. Repro: make that change in a copy and run the C14 pattern (17 pass); my probe A (evidence probe-append-chat-profile.ts.txt, appended to chat-profile.test.ts in the copy) goes red: "spent 0.0003 for 3". The product code is correct; the gap is a test.
PROPOSED-ISSUE: P2 low: scribe resume at the cap is covered only by my probe B, and it is weak (the start was already refused, so a 503 on resume could mean only "nothing to resume"). The code path is the same provider and `mapError` as scribe start, which a test covers. A test with an already-started scribe whose cap was spent after the start would pin it.
PROPOSED-ISSUE: P3 low: the answer role is counted in a test ("a call through a role model (VC_MODEL_ANSWER)") but the router role has no named test; same family as P1.

## Not checked
Live Gemini or LiteLLM calls (forbidden), production databases, the web process (declared outside the cap in the manifest), a real Ollama gateway, the full suite (backstop and 6c cover it), repeated runs for flakiness (deterministic, one pass each). The manifest's other "does not prove" lines (reservation kept on failure, grounded Gemini outside the cap without a chain, per-process in-memory count, one override price for every model) were read against the code at the cited lines and are as stated; they are declared candidates, not defects of this unit.
Leftovers: scratch copies copy1, m1-m6, p1, p2 under my scratchpad folder only. In the bound tree I added only qa/evidence/llm-base-provider-spend-check/, this verdict and the checkpoint.

EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
EXPLANATION: Calls through the litellm base, including the screen and the summary role, are counted against the monthly cap. At the cap the student gets the degraded reply (never the crisis text) and the counsellor routes answer as an outage. An unknown price or a missing cap stops startup without echoing a value. Five of six mutants turn a test red; the one that survives (summary role unmetered) is a low test gap, not a product defect.

Metrics: start=2026-11-26T13:25:45+05:30 end=2026-11-26T16:09:53+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=6 cycle=0 resumes=1 tokens=unavailable builder_min=unavailable check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=unavailable mutants=6 defects_unit=0 defects_6c=0
