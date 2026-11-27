# Gate: push the 26 Nov release (four units) to the PUBLIC vendor repo vidysea-admin/vc main
Written: 2026-11-26 (after the push; times read from the shell)
Question: fast-forward `vidysea` (vidysea-admin/vc, PUBLIC) `main` from 77891997 to one release commit carrying the tree of the integration head 29bbd734?
Authority: the owner's direct order in chat on 2026-11-26 ("public mein push karo, wait kis cheez ka hai, jo validate ho gaya hai wo sab push kar do; push ke baad live browser mein validate karna hai"). It overrides the D-151 conditions that were not met (6c full suite, push-gate stamp, real-browser pass before the push), as on 2026-11-25 for 3d2b0713.
Conditions, each with its evidence at push time:
- Checker PASS per unit, all four manifests at `checked-PASS`: `kb-direct-scale-path` (verdict 2f4c3789), `llm-chain-hop-timeout-vs-deadline` (verdict 63d6861b), `llm-base-provider-spend-uncapped` (verdict 8588a280), `signed-in-token-hook` (dual: A c3cca32e, B 748789b7).
- Affected tests on the merged branch, 0 failed: providers 262/262, api alerts + chat-profile 108/108, engine cards 85/85 (after the spend merge); api 420/420 and widget 242/242 (after the signed-in merge).
- 6c full suite: NOT run. Push gate, run unpiped at 2026-11-26T16:44:54+05:30: "changed since the stamp: docs/DECISIONS.md", "no green stamp for a70e930b...", exit 1. Overridden by the owner's order.
- Exposure scan by two fresh reviewers on 77891997..29bbd734: code and docs (34 files) CLEAN; qa (132 files) CLEAN. Low notes, not acted on: one test-generated server key in a mutant log, local scratch paths in stack traces (already public in 1063 files), and the open queue rows on database host lines already public (owner question, unchanged).
- Real-browser pass: NOT done before the push. The vendor address served the hosting platform's placeholder page at 16:43 (body read). The vendor's newest message (25 Nov) says the app stops because a JWT setting is missing.
Release commit: b161acf2ec66ffda7612f2820f10995b704028fa, one commit on 77891997, tree identical to 29bbd734 (`git diff` empty); 166 files, 16398 insertions, 109 deletions.
Push record: `77891997..b161acf2 -> main`, fast-forward, no force, no hook skipped, at about 2026-11-26T16:52:00+05:30; `git ls-remote vidysea main` afterwards showed b161acf2. The company GitHub login was used for that command only; the token was not printed.
Next: watch the vendor address for a pipeline build; live browser check once the app starts.

## After the push: the build pipeline and the first live start (2026-11-26)
- The vendor's build trigger on the repo's main branch ran on the push: build at 11:22 UTC, revision 00009 on image tag b161acf2. The trigger's deploy step only updates the image, so it keeps the service settings across pushes.
- Revision 00009 stopped at start: the JWT configuration check found none of its three settings set. Cause: about a dozen setting names had been entered with misnamed keys, so the real names were empty. A port setting that overrides the platform's own port was also set, and test-account settings were present.
- On the owner's word, with the owner's cloud login:
  - 14 secret values went to the cloud secret store, readable only by the service's runtime identity; the service reads them by reference. The older secrets of the earlier service were not touched.
  - 23 plain settings replaced the old list (template names; values from the laptop settings file of 25 Nov; `VC_KB_SOURCE=direct`, `VC_KB_TENANT_ID=toc`, `VC_ANONYMOUS_ENABLED=false`). Misspelled names, test-account settings, `VC_API_PORT`, laptop file paths and the laptop voice address were removed.
  - Revision 00010 then reached MongoDB and timed out (no route through the fixed outbound address).
  - Outbound traffic was routed the same way as the project's other services, so the database connection works.
- Revision 00011 serves 100 percent of traffic at 2026-11-26T17:04:51+05:30. Bodies read at 17:04:54: `/health` {"status":"ok"}, `/ready` {"status":"ready"}, `/widget/vc-widget.js` the real script (v1.3.0). Image tag b161acf2.
- Not yet done: the real-browser pass of a chat turn. Anonymous chat is off; the owner decides whether it goes on.
