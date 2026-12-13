# T-077 dev and pre-production continuity

Cycle checked: 0
Date: 2026-12-13
Checker: checkvc
Manifest: qa/manifests/t-077-dev-continuity.md
Base: vidysea/main b48f3949
Reviewed: w13-unified-history f8f99f9e plus local edits and new tests, excluding generated reports

VERDICT: PASS for the manifest's bounded local code and synthetic journeys.
FAILURES: None observed in this scope.

## Consent and identity

The default launcher has no enabled pair. The optional adapter requires explicit same-person attestation, exact pre-production subjects and the two designated tenant IDs. Production IDs, guessed email, partner headers and extra JWT fields confer no link. A signed-in minor without current consent cannot create links or read the linked thread. A missing partner reader cannot fall back to a production database. The partner thread opens read-only, with no automatic resend or new conversation. The policy and replay tests cover revocation during a request, relinking, and cached facts.

## Independent checks

Run from each named package, using synthetic fixtures. Each test name below expands to tests/<name>.test.ts.

~~~text
node --import tsx --test --test-concurrency=2 --test-reporter=tap <files>
apps/api  dev-pairing chat-person chat-pairing-recovery linked-policy-cache preference-versions progress-journey partner-profile chat-profile voice-history
pass 187  fail 0  skipped 0
packages/db  persons profile-facts-recency
pass 17  fail 0  skipped 0
packages/engine  linked-site-facts activity-continuity own-progress student-personal-routing
pass 22  fail 0  skipped 0
mcp/pathlynks  port
pass 80  fail 0  skipped 1

apps/widget
node --test --test-reporter=tap --test-name-pattern='read.only|other site|other.site|linked|guardian|consent|authenticated' tests/floater.test.js
pass 20  fail 0

Repository root
../vc-vidysea-backend/.venv/Scripts/python.exe contracts/verify_contracts.py
verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity
git diff --check vidysea/main
exit 0
~~~

326 targeted tests passed. One MCP test was skipped. The widget run was filtered. The synthetic signed journey covers the downstream use of portal progress and history reload. The engine suite covers assessment ownership, activity follow-ups and learning guidance.

No hosted verification, release authority or product score is implied. An operator still needs to establish that the test subjects belong to the same synthetic student. This review excludes cross-site preference propagation, site switching, production availability and live connector data.
