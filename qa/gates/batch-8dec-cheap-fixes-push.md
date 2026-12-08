# Push record: cheap fixes from test set v1 (8 Dec 2026)

- Pushing: `3aee575a..HEAD` to vidysea main, 2026-12-08 (IST), under D-151; decision D-232.
- Carries: `da032fd3` (D-231 records), `d83ebaa4` (test set v1 pass rules, frozen before grading),
  `d83f93c8` (the fixes), `41e2e6b2` (baseline grades by a separate grader), and this record.
- What: PathLynks guest invite on the first reply of a chat only; My Roadmap locked line plus the
  My Matches link (PL-68); provider apology in the turn's language.
- Evidence: engine full suite 2882 pass, 0 fail, 45 skip (8 Dec, 12:3x IST).
- Reviews: two blind reviewers; should-fix items fixed (guest "(after sign-in)" note on My Matches,
  locked line reworded for students who already have a report).
- Exposure scan `vidysea/main..HEAD`: no hits.

## Live
- Cloud Build check on 744cbc6c: success, 2026-12-08T07:12:12Z (12:42 IST). `/ready` answered {"status":"ready"}.
- The first live guest run on this build (213 asks) used the page keys of the partners "vidysea" and "pathlynks" by mistake, not vidysea-dev / pathlynks-preprod. Those partners skip the guest privacy judge, so 113 replies were the sign-in text. That file is kept as `qa/testsets/vc-testset-v1/run-8dec-live-744cbc6c-guest-PROD-PARTNER-KEYS.jsonl` and is not a score of this build. The graded run is on a35cc9a3 (see batch-8dec-pl70-push.md).
