# T-077 dev continuity — independent review B

**Cycle checked:** 0
**Verdict:** PASS
**Scope:** Local implementation and synthetic regression evidence from the manifest against vidysea/main b48f3949 on 13 December 2026. Hosted acceptance and deployment are separate.

The first independent history-list check reproduced a revocation race. The signed-in synthetic subject received metadata from the other site after the pairing disappeared during the request. After the maker added a final check, the same in-memory test returned only the original site's thread. The added regression also covers the continuation cursor.

The combined biology question with a count-only signed profile and an untrusted Visual preference returns the count and a study exercise, acknowledges the missing names and style, and does not assert Visual. Adding a friend's results or another student ID produced an ownership refusal. The signed-details route supplies the assessment names and an appropriate exercise. I checked the default-off test pairing, isolation between tenants, memory expiry and version history, read-only chat recovery, and English and Hinglish follow-ups. No remaining blocker found in that scope.

## Commands and results

Run from the corresponding package directory. Reruns overlap the earlier checks.

~~~text
../vc-vidysea-backend/.venv/Scripts/python.exe -B contracts/verify_contracts.py
verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity
git diff --check vidysea/main
exit 0

packages/db
node --import tsx --test tests/persons.test.ts tests/profile-facts-recency.test.ts tests/erasure.test.ts
107 pass, 0 fail

packages/engine after count-only change
node --import tsx --test tests/own-progress.test.ts tests/student-personal-routing.test.ts tests/activity-continuity.test.ts tests/linked-site-facts.test.ts tests/pathlynks-tools.test.ts
95 pass, 0 fail

apps/api
node --import tsx --test tests/chat-person.test.ts tests/chat-pairing-recovery.test.ts tests/dev-pairing.test.ts tests/linked-policy-cache.test.ts tests/preference-versions.test.ts tests/progress-journey.test.ts tests/chat-profile.test.ts tests/partner-profile.test.ts tests/voice-history.test.ts
187 pass, 0 fail before list revalidation
node --import tsx --test tests/chat-person.test.ts tests/chat-pairing-recovery.test.ts tests/dev-pairing.test.ts tests/linked-policy-cache.test.ts
38 pass, 0 fail after list revalidation
node --import tsx --test tests/progress-journey.test.ts tests/partner-profile.test.ts
18 pass, 0 fail after count-only change
node --import tsx --input-type=module -    (synthetic linked-list revocation with chatWorld)
before { status: 200, reads: 1, active: false, otherVisible: true }
after  { status: 200, reads: 2, active: false, otherVisible: false }

apps/widget
node --test tests/floater.test.js
222 pass, 0 fail, 9 skipped
mcp/pathlynks
node --import tsx --test tests/port.test.ts
80 pass, 0 fail, 1 skipped
~~~

The test account pair requires explicit operator configuration. Site-to-site preference propagation, automatic SSO proof, availability of signed progress on the deployed host and a hosted score were outside this review.
