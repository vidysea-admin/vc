# 6c pre-push check: release of 25 Nov (three units)

Policy-Version: proportional-verification/2026-11-22.19

## Read first (stable references)
- Maker skill, step 6c and rules .13-1 to .13-10, .8-2 and .8-5: `C:\Users\Lenovo\.claude\skills\maker\SKILL.md`
- Checker skill: `C:\Users\Lenovo\.claude\skills\checker\SKILL.md`
- The two newest 6c briefs and verdicts, as the pattern to follow: `qa/briefs/vidysea-main-merge-6c.md`, `qa/briefs/vca-6c.md`, `qa/verdicts/vidysea-main-merge-6c.md`, `qa/verdicts/vca-6c.md`
- The three manifests of this batch, all `checked-PASS`: `qa/manifests/widget-served-by-api.md`, `qa/manifests/llm-ollama-primary.md`, `qa/manifests/kb-direct-read.md`, and their verdicts in `qa/verdicts/`
- Baseline reds: `qa/checkpoints/baseline-reds.md`

## Purpose
One pre-push integration check (maker step 6c) on the merged head, before a public push. You are a fresh checker. Judge from the files and from your own runs, not from the maker's summary.

## Facts
- Working tree: `D:\vc\.worktrees\vmain-merge`, branch `wave/vidysea-main-merge`. Read the head with `git rev-parse HEAD` at the start and bind your verdict to it. Expected: the commit that adds this brief, on top of b3faacb6.
- Base: the public head 3d2b0713 (`vidysea/main`). The batch is `3d2b0713..HEAD`.
- Product code was last changed at 1428f0c5; later commits should touch only `qa/` and `docs/`. Verify this yourself with a diff. If it is not true, say so and treat the newer product change as unchecked.
- Free RAM was 2259 MB at 15:35 IST on 2026-11-25.

## What to run
1. The batch's behaviour-scoped test set, taken from the three manifests (rule .13-1), on the bound head.
2. One full collection check: every test file collects. Run the whole suite only if rule .13-2 requires it. Read the closed list in .13-2 and state which item applies, or that none does. If one applies, run the full suite once.
3. Typecheck for every package, and `python contracts/verify_contracts.py`.
4. Reuse earlier evidence only under the identity rules of .8-2. Say for each item whether it was reused or run.

## Machine rules (hard)
- One test process at a time, through the shared lock (`scripts/vc-testlock.sh`; the precedent briefs show the exact form). A busy lock is normal and a wait can take up to 15 minutes. Wait in a bounded loop: at most 15 minutes per wait and at most 3 waits, then report BLOCKED-PROCESS. Never start an unbounded wait loop.
- No process fan-out: no Start-Job, no background jobs, no parallel test runs.
- Read free RAM before each test run. Under 1.0 GB free: do not start. Wait (bounded as above), then stop with INCOMPLETE and the list of what is left.
- A failure caused by the machine (out of memory, a full disk, a lock timeout) is not a code defect. Report it as environmental, with the evidence, and give neither PASS nor FAIL for that item.
- One test compares hashes against the knowledge-base checkout on this machine (`mcp/university-kb/tests/kb-direct.test.ts`, ledger ISS-kb-direct-read-11). If it is the only red and the cause is that checkout having moved, report it as environmental and say what you saw.
- No network call to any database or model. Tests only.
- Take every timestamp from the shell (`date -Iseconds`).
- Never kill a process you did not start. Leave nothing running.

## Do not
- Do not edit product code, tests, `qa/contracts/`, manifests, `.claude/**`, `docs/DECISIONS.md` or `scripts/append_decision.ps1`.
- Do not run the push gate, do not push, do not run a sweep, do not write `qa/.last-sweep`.
- Do not commit `qa/.6c-green`.
- Do not delete anything outside a scratch folder you created yourself. Remove a junction only as a link, never by a recursive delete through it.
- Do not write an email address, a host name or an IP address into any `qa/` file.

## Output
- Verdict file `qa/verdicts/rel-25nov-6c.md`, in the shape of the precedent verdicts: verdict word (PASS, FAIL or INCOMPLETE), head checked, base, each command with its counts (pass, fail, skip), reused versus run, new reds versus baseline reds, RAM readings, wall time.
- Commit that one file by exact path (`git add <path>`, then `git commit ... -- <path>`). The commit trailer is given in the dispatch message.
- On PASS, write the 6c stamp the way step 6c says. Report its full path and what it is bound to.

## Report back (as text, not a file)
1. Verdict word, head, and the commit id of the verdict.
2. Counts per command; anything red, with the first lines of the failure.
3. Where the stamp file is and what it binds to (a commit id or a tree). From the tool's source and the skill text only, with file and line: do later commits that touch only `qa/` invalidate the stamp, and does the push gate compare a commit id or a tree? Do not test this by experiment.
4. Any scratch folder you created (full path), and whether anything is still running.
