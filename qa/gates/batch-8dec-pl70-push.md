# Push record: PathLynks replies link Vidysea production (PL-70), 8 Dec 2026

- Pushing: `744cbc6c..HEAD` to vidysea main under D-151; decision D-233.
- Carries: `d6c449fa` (PL-70), `83649f11` (test set v2 rules), and this record.
- Evidence: engine full suite 2883 pass, 0 fail, 45 skip; api anonymous-route 53/53; tsc clean (engine, api).
- Review: one reviewer, no blocker; should-fix items fixed before the commit.
- Exposure scan `744cbc6c..HEAD`: no hits.
- Live guest run on 744cbc6c (before): run-8dec-live-744cbc6c-guest.jsonl; the PathLynks part finished before this push.

## Live
- Cloud Build check on a35cc9a3: success, 2026-12-08T09:06:31Z (14:36 IST). `/ready` answered {"status":"ready"}.
- Live guest run, 213 asks with the vidysea-dev and pathlynks-preprod page keys: `qa/testsets/vc-testset-v1/run-8dec-live-a35cc9a3-guest.jsonl`. All HTTP 200. PathLynks 72: 43 ok, 24 no_sourced_answer, 4 sign_in_required, 1 escalated. Vidysea 141: 124 ok, 15 no_sourced_answer, 1 sign_in_required, 1 escalated.
- PL-70 check: 0 of 72 PathLynks replies carry a dev-new.vidysea.com link.
