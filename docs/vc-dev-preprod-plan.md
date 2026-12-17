# VC end-to-end validation plan

T-077 · 13 December 2026 · In progress

Scope is the unified counselling journey on Vidysea dev (dev-new.vidysea.com) and PathLynks pre-production (preprodpathlynks.vidysea.com). No production deployment, production database traffic, live credentials in evidence or changes to parent consent. Use synthetic identities only.

## Build order and acceptance

| Step | Owner scope | Acceptance evidence |
|---|---|---|
| T-077.1 | Baseline and environment isolation | Identify trigger, revision, dependency destinations, authentication and rollback. Block release if a shared production dependency cannot be ruled out. |
| T-077.2 | Student requests, independent | Own assessment lists, results, weekly tasks and saved activities reach the appropriate authorised reader. No invented results, no other-student disclosure. |
| T-077.3 | Conversation continuity, independent | Heart poster follow-up survives English and Hinglish time changes. An unrelated topic, another thread or withdrawn permission cannot inherit it. |
| T-077.4 | Linked memory, depends on T-076 | Verified links only. Confirmed preference updates, freshness, conflict, withdrawal and forget must be consistent across both sites. Missing policy or invalid link must fail closed. |
| T-077.5 | Integrate and check | Check unmerged work independently, typecheck, run DB, API, engine and widget tests. Run contract validator and independent reviews. Keep unrelated edits intact. |
| T-077.6 | Dev and pre-prod validation | Verify served revision on both sites. Guest and signed-in journeys cover Explore, Conclude and Execute with human confirmation. Check reports, shortlist, plan, saved activity, handover, history across reload and isolation. Record failures and rollback to previously verified non-production revision on regression. |
| T-077.7 | Score and close | Grade the frozen question sets for both sites and roles. Require complete coverage, no open P0, each feature at least 8/10, then 9/10. Keep local results separate from hosted results. |

## Trace and follow-up

Record route, source availability, number of relevant turns, age of evidence, revision and latency without student text. Validate active-thread summaries, retrieval of relevant older messages, grade changes and cache invalidation before enabling shared memory. A decline or unavailable data must be distinguished from a verified empty result. Treat portal board, academic saving and combined report failures as separate integration dependencies.

## T-077 release candidate, 13 December 2026

Target the approved dev-only release path on vidysea-admin/vc main, based on b48f3949054bfe3cba871525b189c1d9f36b068f. The owner confirmed the two production origins are disabled. Keep the origin settings unchanged. The pre-release readiness endpoint responded ready. The signed-in PathLynks browser reproduced the false refusal on the biology question. The student portal lists three completed assessments under Know Yourself. My Assessments is the upload page.

The local route now distinguishes “study” from student identifiers, uses verified assessment details, and gives a practical exercise with an explicit limitation when only the count is available. It directs the student to Know Yourself. The signed host must still supply the optional progress fields. An unconfirmed chat preference is not an assessment result.

The optional test pairing is off by default. Only use the two dedicated signed synthetic subjects and confirmation switch documented in the example environment. Never pair by email or inferred similarity. Confirm the matching accounts independently. A linked thread from the other site is read-only. If a link changes during retrieval the other site's metadata must disappear.

For release, check the candidate tree and parent, fast-forward only on the approved target and wait for the deployment check. Verify readiness, the signed-in biology question, the report destination, history after reload and the Hinglish follow-up. Recheck isolation before any further rollout. A failure requires a revert of the single candidate commit on the deployment branch followed by the same readiness and student checks. Do not change partner keys, consent or stored records during rollback.

## Earlier local checkpoint, 13 December 2026

Working tree w13-unified-history, base f8f99f9e. The local changes are uncommitted. They coexist with earlier edits to this branch. No push, Cloud Run revision, production traffic change or production data migration was performed.

| T-077 scope | Evidence | Remaining |
|---|---|---|
| .1 | Historical dev-new release records name vidysea-prod-vc. No isolated Cloud Run project or trigger was confirmed. | Verify deployment target, databases and rollback revision before any remote change. |
| .2 | Reproduced the own-assessment pronoun failure. The guarded route and signed progress tests now pass. A signed record wins over a conflicting chat fact. | The inspected PathLynks host code supplies assessment counts, not the new progress detail. Verify the host contract below with the portal team. |
| .3 | English time splitting and Hinglish time reduction preserve the activity on the tested synthetic thread. Unrelated and ambiguous topics are excluded. | Check generated answer quality on hosted models. The tests check routing and provider input, not model quality. |
| .4 | Per-site fact versions, re-confirmation, limited retention and linked-policy checks pass. Unlink, mid-turn revocation, old tagged messages and replay were tested. | Cross-site preference reconciliation, propagation of forget, legacy history, grade-based updates and semantic retrieval remain open. |
| .5 | Two independent reviewers passed the bounded local fixes after the second round. | Other feature branches, guest cache and complete application flows have not been merged or signed off here. |
| .6 and .7 | No hosted test or new product score. | Use synthetic test accounts only after environment isolation is verified. Recheck pending school board, marks saving, combined reports, session and consent behaviour. |

## T-077.2 PathLynks pre-production input

The VC reader accepts the existing signed profile as before. The wider response may also include one progress object. The host must populate this from the signed-in student's authorised records. The example is synthetic.

~~~json
{
  "progress": {
    "completedTitles": ["Learning Style", "Personality", "Multiple Intelligence"],
    "learningStyle": "Visual",
    "nextStep": "Master NCERT Biology Chapters",
    "extracurriculars": ["Science Club"]
  }
}
~~~

Include all four progress keys together. Send an empty array for missing lists and null for absent scalar values. Use at most ten distinct display labels per list and 90 characters per label. Use the reader's label restrictions. Do not include contact details, report text or student notes. A nonempty title list must agree with the completed count. A style requires a completed Learning Style assessment. The allowed values are Visual, Auditory, Reading/Writing, Kinesthetic and Multimodal. If the host cannot verify the mapping, omit the optional block. Do not derive assessment results from chat preferences.

## Local commands and observed output

Run from each package directory. Test fixtures use synthetic data. Each result below is the last full suite for that package during this checkpoint.

~~~text
packages/db, apps/api, packages/engine and mcp/pathlynks
node --import tsx --test --test-concurrency=3 --test-reporter=tap 'tests/*.test.ts'
packages/db        pass 554   fail 0  skipped 0
apps/api           pass 1260  fail 0  skipped 0
packages/engine    pass 3373  fail 0  skipped 45
mcp/pathlynks      pass 100   fail 0  skipped 1

apps/widget
node --test --test-reporter=tap 'tests/*.test.js'
pass 396  fail 0  skipped 9

node node_modules/typescript/bin/tsc --noEmit --pretty false
db, api, engine, mcp/pathlynks each exit 0

python contracts/verify_contracts.py
verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity

git diff --check
exit 0
~~~

These counts cover 5,683 passes and 55 skipped tests. They cannot establish a hosted score or prove data sync across real services.

## T-077 guest release verification on 17 December 2026

The user assigned Codex the test release stream. The 9e118864 to 548c7c88 change covers the latest eligible guest question for next steps and reference-only exam fallback. The separate APS India work remains held. No hosted acceptance follows from the local checks.

| Working directory | Command | Observed output |
|---|---|---|
| Repository | `python contracts/verify_contracts.py` | verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity |
| packages/engine | `node ./node_modules/typescript/bin/tsc --noEmit --pretty false` | exit 0 |
| packages/engine | `node --import tsx --test --test-reporter=tap tests/fix-14dec-official-exam-sources.test.ts tests/understand.test.ts` | 57 pass, 0 fail, 0 skipped |
| apps/api | `node --import tsx --test --test-reporter=tap tests/anonymous-lead-sse.test.ts` | 5 pass, 0 fail, 0 skipped |
| packages/engine | `node --import tsx --test --test-reporter=tap evals/student-turns.test.ts` | 11 pass, 0 fail, live model comparison skipped |

The integration check in qa/verdicts/vc-release17-6c.md covers 811 scoped checks and collection across 319 files. Visible localhost Chrome rendered three synthetic turns on each portal configuration. The second turn preserved the comparison. The final reply withheld an unsupported GMAT date. Recheck the deployed revision on both test origins and grade guest and signed-in journeys separately. Still open are identity proof, two-account isolation, the designated university form and the timed draft. Never submit.

## T-077 guest candidate on 17 December 2026

The second candidate starts at ade21b39. Four changes passed separate paired checks.

| Change | Source | Independent evidence in qa/verdicts |
|---|---|---|
| Guest Compare guidance keeps both Vidysea account pages behind sign-in. Exact Hindi Course Compare questions work without navigating away. | 013be784 and aec51f95 | compare-login.md and compare-login.b.md |
| A bare pricing question immediately after an answered Vidysea overview returns four package and contact sources. | c88e920b | guest-pricing.md and guest-pricing.b.md |
| A bare next step after an explicit two-country study question can replace an unsourced generic intake prompt. Useful follow-up questions and options are preserved. | d32c2d41 and 15fb93fb | decision-next.md and decision-next.b.md |
| Floating guest chat gets more reading space on portrait phones. The colour check exercises both a linked web answer and a sourceless note. | 189219fc | mobile-guest-layout.md and mobile-guest-layout.b.md |

| Where | Command | Output |
|---|---|---|
| Repository | `python contracts/verify_contracts.py` | No frozen contracts, pass by vacuity |
| packages/engine | `node ./node_modules/typescript/bin/tsc --noEmit --pretty false` | Exit 0 |
| packages/engine | `node --import tsx --test --test-reporter=tap evals/student-turns.test.ts` with live calls disabled | 11 pass, 0 fail, 1 skipped. On 285 questions, rules matched 53.3% of intent labels and 73.0% of record labels. |
| apps/widget | `node --import tsx --test --test-reporter=tap --test-concurrency=4 tests/*.test.js` with local Playwright resolved via NODE_PATH and the ten paths expanded | 544 pass, 0 fail, 0 skipped |

The integration evidence covers 509 engine, 131 API and 544 widget tests. Discovery checked 319 files. Local visible Chrome at 360 × 640 measured 313 px inside the guest log. Long answers can still start above the visible area. Unapproved course-owner masking, APS changes and partner identity work are excluded. The two-account isolation test, student sign-in and the specified form remain open. No applications may be submitted.
