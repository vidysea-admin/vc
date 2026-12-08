# Release note: batch-8dec six fixes (waiting for Umesh's release yes)

Written 2026-12-08T17:02+05:30. Branch `batch-4dec-d`, worktree `D:/vc/.worktrees/batch-4dec-d`.
Nothing here is pushed. `git log vidysea/main..HEAD` shows 7 local commits: 6 code commits and 1 records-only commit.
`HEAD..vidysea/main` is empty, so the push is a fast-forward.

## The commits, oldest first

| # | Commit | What changed | Verified | Undo |
|---|---|---|---|---|
| 0 | `7d3098ce` | Records only (no code). The graded live guest run on `a35cc9a3`: PathLynks guest 54/72, Vidysea guest 122/141. Also fills the Live sections of two earlier push records. | Exposure scan of the 6 files: 0 addresses, 0 key patterns. | `git revert 7d3098ce` |
| 1 | `f7dc16cf` | Fix 1: no money figure without an official, dated source. The answer prompts forbid amounts, salaries, rates and limits unless the evidence states them. For Germany, the UK and Canada, the curated official figure and its source are added when a reply mentions a funds amount. | fix-8dec-figures 8/8, batch-5dec-b23 12/12, student-graph 307/307, guard-crisis 967/967, tool-catalog 41/41, lang 62/62 and 11 more files. tsc clean. Two blind reviews: no blocker. | `git revert f7dc16cf` (together with #2) |
| 2 | `24925ac1` | Fix 1, review cycle 2. Amounts qualified after the number (scholarship, per hour, tuition) are ignored, as are Hindi scholarship and job words. "canadian dollars" is caught. | fix-8dec-figures 9/9, batch-5dec-b23 12/12, student-graph 307/307, tsc clean. | `git revert 24925ac1` |
| 3 | `194bf399` | Fix 2: guest follow-ups keep the earlier topic. "and for masters?" carries the earlier topic. Hindi and Hinglish comparison lists, leading fillers, "salary kya milti hai" and Hindi cost fillers are handled. An earlier turn flagged as a crisis is never carried forward. | fix-8dec-followups 10/10 (seen failing 6/7 first). 13 related files pass, including student-graph 307 and guard-crisis 967. tsc clean. Two blind reviews: no high issue. | `git revert 194bf399` |
| 4 | `2a053ed6` | Fix 3: short Roman-Hinglish guest asks get Hinglish replies. Open/show verbs (kholo, dikhao) and "aur" + an amount are read as Hinglish. A multi-country answer no longer lends a stale country to a follow-up. | fix-8dec-language 10/10 (seen failing first). 34 affected files pass, including student-graph 307 and guard-crisis 967. tsc clean. Two blind reviews: no high issue. | `git revert 2a053ed6` |
| 5 | `024b2b15` | Fix 4: "where is <page>" names that page (never opens it). On Vidysea, "how do I talk to a counsellor" names the Packages page. | fix-8dec-links 8/8 (failed 2/6 before). About 25 affected files pass, including navigate 59, tool-catalog 41 and student-graph 307. tsc clean. Two blind reviews: no blocker. | `git revert 024b2b15` |
| 6 | `a769fb9c` | Streaming (a): every guest study answer gets the fixed first line ("Working on your answer.", in Hinglish and Hindi too), not only asks that match a tool. It is never sent for greetings, low mood, stress or crisis text, or without a safety screen. The answer itself is unchanged. | lead-every-answer 9/9, batch-6dec-b21 10/10, stream-turn 2/2, anonymous-lead-sse 5/5, student-graph 307/307, tool-catalog 41/41, navigate 59/59 and 4 more files. Engine and API type checks clean. Two blind reviews; findings fixed with tests. | `git revert a769fb9c` |

Undo for the whole batch, newest first: `git revert --no-edit a769fb9c 024b2b15 2a053ed6 194bf399 24925ac1 f7dc16cf`, then push the same way as below. A single fix is undone by reverting only its commit. Each revert push deploys like a normal release (about 3 min).

Not in this batch: the two Cloud Run settings for the fast safety screen. Those are a separate step that Umesh runs himself, written down in `qa/gates/d231-fast-guard-settings-steps.md`. The batch works with or without them.

## Release steps (about 10 minutes once Umesh says yes)

Run from `D:/vc/.worktrees/batch-4dec-d`.

1. **Check the range is still a fast-forward.**
   `git fetch vidysea && git log --oneline HEAD..vidysea/main` must print nothing.
2. **Exposure scan of the range.**
   `git diff vidysea/main..HEAD` is checked for email addresses outside the 3 safe domains and for key patterns. Expected: 0 and 0.
   Never commit `packages/providers/tests/provider-vendors.test.ts` (untracked, not part of the batch).
3. **Push, unpiped.** `git push vidysea HEAD:main`. Read the whole output. Never pipe it to `tail` or `head`.
4. **Push record.** Write `qa/gates/batch-8dec-six-fixes-push.md` in the usual format (Pushed, Carries, What, Evidence, Reviews, Exposure scan, Live) and commit it.
5. **Build check.** The Cloud Build trigger on vidysea/main deploys the image to `vidysea-prod-vc` (asia-south1). Wait about 3 minutes. Then check that the newest revision is serving:
   `gcloud run revisions list --service vidysea-prod-vc --region asia-south1 --project vidysea-prod --limit 3`
   (If gcloud is not signed in on the laptop, use step 6 as the proof.)
6. **Live check.** `curl -s https://vidysea-prod-vc-5z2zofynhq-el.a.run.app/ready` must answer ready. Then ask 4 guest questions with the pre-prod page keys (vidysea-dev and pathlynks-preprod) and read the body, not just the status:
   - "Which subjects are needed for engineering?" streams the line "Working on your answer." first;
   - "How much money do I need for a German blocked account?" ends with the official Germany line and source;
   - "Where is the GPA calculator on this site?" names GPA Calculator (Vidysea);
   - "career library kholo" gets a Hinglish reply.
   No crisis-text probes on live.
7. **Decision entry** D-234 via `scripts/append_decision.ps1` (released under D-151 with UMESH-SAYS; links to this note and the push record).
8. **Retest request** to the Vidysea and PathLynks tester sessions for a `/product-scorecard` guest retest.

If step 6 fails: revert the commit that caused it (table above), push, and re-run step 6.
