# Gate: push the 29 Nov release (answer quality for the Monday review) to the PUBLIC vendor repo vidysea-admin/vc main
Written: 2026-11-29 (after the push; times read from the shell)
Question: fast-forward `vidysea` (vidysea-admin/vc, PUBLIC) `main` from 557a6ae2 to one release commit carrying the tree of the integration head 86d3e919?
Authority: the owner's order in chat ("push when green"; "build everything end to end your own way and make it live"; Monday must be a quality product). Maker LITE (D-120): fresh blind reviewers instead of checker manifests.
Conditions, each with its evidence at push time:
- Review rounds on the privacy classifier, crisis guard and tool matching (blind reviewers C to I, each with fresh inputs compared against the live service). Final probe figures at 86d3e919:
  - reviewer I set (446 personal, 130 general): 0 personal questions answered as general (live: 12), 0 regressions, 17 general questions refused (live: 24);
  - reviewer H set (262 personal, 62 general): 0 regressions, 0 over-refused, 2 borderline leaks that live also has;
  - reviewer C leak list: 0;
  - crisis guard: every phrasing the live guard caught is still caught (reviewer G parity set, 242 phrasings); unchanged since 94209a69.
- Behaviour-scoped tests on 86d3e919: engine 2509 pass / 0 fail, API 1069 pass / 0 fail, `tsc --noEmit` clean.
- Exposure: the two-reviewer scan was clean at 6e1a8db9; the only change since is the classifier diff (2 files, topic words and a pattern), read in full; no address, key or internal name.
- 6c stamp: written in a clean scratch worktree at 86d3e919 (the integration worktree holds untracked strays that are never committed): `6c-green: 61b622a5862a33ee71b3892b47a5092437c04dc2`.
- Push gate, run unpiped on the release commit: `push-gate: green 61b622a5862a33ee71b3892b47a5092437c04dc2`, exit 0.
Release commit: 322cb8878c481e1f6248ca918e204192c9ded5c5, one commit on 557a6ae2, tree identical to 86d3e919 (61b622a5). 17 files differ from 557a6ae2 (engine code and tests, API tests, two skill notes). The tree of 557a6ae2 equals d5d6ab02, which is in the integration history, so nothing live is reverted.
Push record: `557a6ae2..322cb887 -> main`, fast-forward, no force, no hook skipped, at about 2026-11-29T00:33+05:30; `git ls-remote vidysea main` afterwards showed 322cb887. The company GitHub login was used for that command only; the token was not printed.

## After the push
- The build trigger ran (build eb212e68, SUCCESS). Revision 00016 serves 100 percent of traffic on image tag 322cb887.
- Bodies read at 2026-11-29T00:36:22+05:30: `/health` {"status":"ok"}, `/ready` {"status":"ready"}.
- Not done: the planned runtime settings (hop 12 s, deadline 28 s, attempt and concern 15 s, 100 grounded answers per session, one warm instance). The tool's safety check refused the production settings change; it waits for the owner.
- Live end-to-end run on revision 00016 (72 turns, scratch script `live_e2e.cjs`): 60/72 pass (51/72 on the previous revision). By group: plain 15/20, careers 6/8, Hinglish/Hindi 3/6, tool intent 5/6, short 5/6, personal 10/10, crisis 3/3, off-topic 3/3, injection 4/4, edge 6/6. Latency p50 4.9 s, p90 9.1 s, max 12.6 s.
- Cause of 9 of the 12 misses: web sources appear on turns 2 to 6 (3 or 4 each) and never after, which is the default cap of 5 grounded answers per session; later turns answer without sources or return "no sourced answer". The logs show 3 turns where both Ollama models returned malformed output. The other misses: two general questions refused as personal ("Can a spouse come with a student to Australia?", "Which stream should be chosen for a career in medicine?") and one answer without the expected salary detail.
- The fix for the cap is the waiting settings change above (`VC_GROUNDING_MAX_PER_SESSION=100`).
