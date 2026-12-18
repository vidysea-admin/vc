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

## T-077 paired guest scorecard, 17 December 2026

The default service routed 100% of traffic to 00209-ham, commit 9e118864. A successful build of ade21b39 or 560339c5 did not switch traffic. The older guest scores and this paired sample describe 9e118864. The service name contains prod. Migration tags awsmongo and gcpmongo remain unchanged. Two test origins accounted for all observed site referrers, but POST requests without a referrer remain unclassified. The hosted partner backend commit was not verified. Disregard the backend label in the two PathLynks grading notes.

Two independent reviewers scored each synthetic guest chain across 375 and 1366 px using the eight dimensions in the product scorecard. The role threshold is 9.5, every row must reach 9, all required journeys must be covered and no P0 or P1 may remain. This is a paired sample. Both signed-in roles remain unscored.

| Journey | PathLynks A | PathLynks B | Vidysea A | Vidysea B |
|---|---:|---:|---:|---:|
| Explore careers | 7.0 | 6.5 | 7.0 | 7.0 |
| Hindi and Hinglish | 6.8 | 6.8 | 6.5 | 6.5 |
| Follow-up | 6.0 | 6.3 | 6.8 | 6.5 |
| Site help | 8.8 | 8.5 | 6.8 | 6.8 |
| Personal information gate | 6.8 | 6.3 | 9.0 | 9.0 |
| Open a page | 9.3 | 9.0 | — | — |
| Study abroad | 6.5 | 6.5 | — | — |
| Compare | — | — | 6.5 | 6.8 |
| Apply | — | — | 4.8 | 5.0 |
| Funding | — | — | 6.5 | 6.5 |
| Tests | — | — | 5.8 | 5.8 |
| Visa | — | — | 6.5 | 6.8 |
| Career facts | — | — | 5.5 | 5.8 |
| Ask before advising | 7.5 | 6.8 | 7.0 | 7.3 |
| Weigh options | 6.5 | 6.0 | 5.8 | 5.5 |
| Reach a conclusion | 5.8 | 6.3 | 5.0 | 5.0 |
| **Guest sample** | **7.1** | **6.9** | **6.4** | **6.5** |

Only the PathLynks page action and the Vidysea sign-in gate reached 9 with both reviewers. The individual evidence and dimension scores are in D:/vc/.goal/verdicts/vc-cmp17-{pl,vs}-{a,b}.md. Raw synthetic captures and screenshots are in D:/vc/.tmp/vc-pair17-*.

- **PathLynks** produced 42 answers or sign-in prompts for 44 planned turns. A rate limit occupied one turn. The harness filled the next question during the countdown and it never went out. A slower repeat returned three correct sign-in prompts. A separate local Chrome fixture at both widths preserved the draft through a six-second cooldown and sent only on manual retry. These controls leave the original score intact. Evidence in vc-pace17-* and vc-retry17*.
- **Vidysea** returned 52 replies. Five first replies took more than five seconds. The application question unexpectedly opened Search at both sizes. The mobile chat closed and required reopening. Each width recorded 26 partner 401 responses and one 400. No form was submitted.
- **Remaining P0 findings** include both failed decision journeys, the unexpected application navigation and hosted retry recovery. P1s include response visibility, follow-up quality, sources, language and comparison of options. The start of 32 of 42 substantive replies on PathLynks and 48 of 52 replies on Vidysea was outside the visible conversation area.
- **Local fixes** include guest composer language at 4256db40 and restoration of signed-in overview wording at 3209c683, each with two independent PASS verdicts. The latter fixes a regression in 560339c5. Keep that revision off default traffic. Local synthetic browser evidence in vc-composer-visible17.json and vc-ov-browser17.json covers six composer turns and eight role/language/width combinations.
- **Still required** are isolated test routing, approved partner identity evidence, authenticated browser journeys with two designated synthetic identities, the user-selected form, a timed saved draft and fresh grading of all roles. A synthetic local guest or student fixture cannot establish any hosted signed-in result.

## T-077 latest local follow-up, 17 December 2026

**Test routing is on hold.** Default traffic remained pinned to 00209-ham at the last Cloud Run readback. The build trigger has a deploy step with no explicit no-traffic flag. Some POST requests had no site referrer. Do not promote 560339c5 or alter migration tags. Confirm test isolation and the migration owner's routing decision before the next release. Preserve the last confirmed default revision for rollback.

### Candidate behavior and reviews

| Change | Local code | Independent result |
|---|---|---|
| Guest composer follows the language of the submitted question or valid restored history. Neutral input retains the last language. | 4256db40 | Both guest-composer verdicts passed. |
| Signed-in English and Hindi site descriptions restore the earlier wording. Guest Compare guidance retains the sign-in instruction. | 3209c683 | Both overview-role verdicts passed. |
| For a Vidysea dev guest comparing Ireland and Germany in a supported subject, an explicit preference for English-speaking countries can lead to a sourced recommendation and an actionable course comparison. | b8889526, c28f3021, 440b37fc | The first checks found a missing anonymous safety screen. The next checks found a missing anonymous outage count. Both language-preference verdicts passed cycle 2 after the repairs. |

The final change uses only adjacent, answered and individually cleared questions. It handles the two destinations and the approved subjects in English. It does not establish general multi-turn understanding. The sources are [Education in Ireland](https://www.educationinireland.com/en/why-study-in-ireland) and [DAAD](https://www.daad.de/en/studying-in-germany/universities/the-right-degree-programme/).

### Local verification

- On the initial full run the signed-in overview test failed on 560339c5. The fallback timer took 926 ms against its 600 ms limit. It took 453 ms when run on its own. The final full engine run passed both original assertions unchanged.
- In each TypeScript package, expand tests/*.test.ts and where applicable tests/*.test.tsx and engine evals/*.test.ts into paths. Run `node --import tsx --test --test-reporter=tap --test-concurrency=2` with the paths. Earlier unaffected package runs used concurrency 3. The widget used the ten tests/*.test.js paths with the installed Playwright package in NODE_PATH. The PostgreSQL connector used a temporary TLS cluster bound to loopback and synthetic accounts. The cluster was stopped and removed after 101/101 checks.
- Evidence is under D:/vc/.tmp. Use vc-final17-{engine,api}.tap and vc-full17-{composer,db,observability,pathlynks-pg,providers,schemas,student-profile,university-kb,web}.tap. Use only one result per package. Do not add focused reruns to the totals.
- 46 engine skips remain. Of those, 43 live-card examples and two placeholder questions cannot be scored by the existing adapter. One comparison requires a live model. A diagnostic in vc-b18-diagnostic17.json ran 31 examples with a scripted planner, synthetic transcript citation and mock verifier. It matched 18 expected outcomes and differed on 13. Twelve did not map to the harness. This does not resolve B18 or replace its skipped tests.
- The 12 compiler checks were clean. The local demo web build passed. Chrome showed three synthetic threads, four proposed facts and two excluded facts with Submit disabled in both languages and at both widths. No writes. Evidence in vc-web-ui17.json. For the comparison, vc-language-safe17.json contains six turns, including a fresh classifier verdict for each preference and each next step.
- `python contracts/verify_contracts.py` reported no frozen contracts and passed by vacuity.

The local workbook is D:/vc/.goal/scorecard-2026-12-17/VC-scorecard-2026-12-17.xlsx. It records the pinned build only. The third independent Vidysea decision score was 5.5 alongside two scores of 5.0. Treat the 0.5 spread as reviewer variation. These are exploratory AI-persona results. Confirm P0 findings with the product owner or a real user.

### T-077 verification at 3aa08c19

Across 319 test files and 11 package runs, 7,429 passed, 46 skipped, 0 failed. Engine passed 3,941, API 1,439, widget 547, schemas 147, database 586, providers 266, observability 59, web 132, PathLynks 101, student profile 12 and University KB 199. The total combines the latest run for each package through this candidate. The final engine and API runs covered the safety repairs. Earlier runs of unchanged packages are counted once. This is not a single revision rerun of all packages.

With VC_WEB_MODE=demo and telemetry off, `node ./node_modules/next/dist/bin/next build --webpack` in apps/web exited 0 again (vc-web-final17.log). In the final comparison rerun, all six turns rendered at 375 and 1366 px. At each width, the initial synthetic question had no sourced answer. Both follow-ups displayed sources and passed fresh screening (vc-language-c2final17.json). This does not verify hosted KB retrieval.

The independent workbook verdict in D:/vc/.goal/verdicts/vc-accept17-r0.md is **failed, 1 of 9**. Phone and desktop browser coverage passed. The hosted revision, scores, complete coverage, critical issue closure, two-account isolation and timed draft remain unproven or below target. Among the 31 tracked journeys, 2 passed, 18 were partial, 4 failed and 7 were blocked. The workbook includes four guest P0s, 18 guest P1s and five operational P0s. T-077 stays in progress. No application was submitted.

### T-077 widget follow-up, 17 December 2026

At 17:04 IST the remote branch was still 560339c5. The default service was still pinned to 00209-ham. Do not switch traffic or release 560339c5.

The combined changes through 17c270ef passed the independent local integration check in D:/vc/.goal/verdicts/vc-local-17-integrated.md. The later local widget commit 6cae7f13 removes a repeated guest card description only if the same label and purpose occupy an entire line in the displayed answer. Both independent guest-card-description checks passed. Each checker reran the affected tests. In synthetic Chrome the reply height fell from 617 to 508 px at 375 px and from 537 to 464 px at 1366 px. Both links remained. Keyboard selection sent the next question and retained prior text at 360, 375 and 1366 px. This does not resolve scrolling. Evidence in D:/vc/.tmp/vc-card-{baseline,compare,history}17.json and PNGs.

Using the same full widget command as before, the ten test files now returned 550 passed, 0 failed, 0 skipped. Replace the earlier 547 with 550 using D:/vc/.tmp/vc-full17-cards.tap. This gives 7,432 passed, 46 skipped and 0 failed across the latest package runs. The same 46 skips remain. Hosted scores and unresolved findings have not been regraded.

T-15 is open. In a synthetic guest graph test, three bare score questions following a Canada IELTS and TOEFL comparison reached search_kb without the tests or country. With an empty KB and deliberately unsupported model thresholds, all three replies displayed the numbers even though the response state was no_sourced_answer. This local result requires a verified correction. No hosted score claim follows from the mock model.

### T-077 guest budgets, 17 December 2026

The first implementation (85061174) distinguishes Ireland postgraduate tuition examples from annual Dublin costs and Dutch tuition from monthly living costs. It is limited to standalone general questions and immediate, answered, original general-verdict follow-ups on the two guest test routes in English. Consult the four links in the code. Irish tuition figures refer to 2025/26, not a quote for the next intake. Existing sourced and authenticated responses take precedence.

Both independent checks failed on “What about the cost?” after a valid study question. The resolver gives the short country form for this question. The alternate follow-up could show synthetic false prices or a refusal above links to site tools. The repair (f4a152a3) verifies the country against the immediately preceding screened turn and defers settlement of filtered empty guidance for a verified budget when the library search succeeded. Earlier synthetic amounts never establish what a hosted model would say.

- At 85061174 the 190-file full engine invocation `node --import tsx --test --test-reporter=tap --test-concurrency=2` with expanded tests/*.test.ts and evals/*.test.ts returned 3,945 passes, zero failures and 46 unchanged skips. Use D:/vc/.tmp/vc-budget-engine17.tap. A successful package run preceded the checker failures.
- f4a152a3 targeted rerun of the 14 engine files in qa/manifests/study-budget.md returned 243 passes, zero failures, zero skips. The API run of anonymous-route and anonymous-lead-sse returned 60 passes. TypeScript passed with no emit. Do not count these reruns twice.
- D:/vc/.tmp/vc-cost-c117.json shows four alternate follow-ups in local visible Chrome at 375 and 1366 px using synthetic provider fixtures. Each displayed the two relevant official links. The screenshots were scrolled deliberately to read the reply. The first line started above the viewport by 119 and 83 px on PathLynks, 736 and 642 px on Vidysea. No scrolling or hosted acceptance.


### T-077 budget acceptance hold, 17 December 2026

Cycle 2 at 8b150f17 added MSc and study-for-a-master’s wording and covered central prefix euro examples. The fifteen-file command in qa/manifests/study-budget.md returned 248 passed, 0 failed. Engine TypeScript passed. Both anonymous API files returned 60 passed, 0 failed. See D:/vc/.tmp/vc-budget-c2{engine,api}17.tap. The four synthetic cost replies in D:/vc/.tmp/vc-cost-c217.json showed both links, with the same scroll failure. These results cover only the tested formats.

**Release hold.** Both independent checks failed. A number followed by € or an adjacent EUR code can still show unverified prices on failed search. The wording “What is the price?” also escaped the filter after rejected context. Reproduce with the synthetic cases in qa/verdicts/study-budget.c2.{a,b}.md. The maker limit of two repairs is exhausted. Decision requested for resuming the same unit. Status STALLED at decdd52d. Never route this candidate on these results.

### T-077 guest scholarships and lists, 17 December 2026

At ffb0dbff the regional deadlines for Indian students asking about Ireland are limited to a standalone general enquiry after an empty Knowledge Base search without surviving web guidance. The HEA page, UCD award page and 2027/28 terms use distinct source IDs. The answer distinguishes tuition from living costs, fee and offer conditions, undergraduate and taught-graduate deadlines and HEA uncertainty. A site-help decision converted by the general router is ineligible. A safety outage retains only the existing internal tool links in the tested Vidysea case. A crisis gives none.

The guest formatter converts only isolated two- or three-row single-column word lists to bullets. Signed-in, stress, crisis and ambiguous blocks retain previous handling. Claims, sources, controls and the next-turn context were checked independently. Both reviews passed locally. See qa/verdicts/guest-scholarship-lists.md and .b.md. The hosted cases are v_j4b and v_j6b. This is no resolution of visa amount accuracy or scrolling.

- Regression evidence in D:/vc/.tmp/vc-guide-{red,green,fixed,verdictred}17.tap. The final fifteen-file command in qa/manifests/guest-scholarship-lists.md returned 257 passes and 0 failures, not summed with earlier runs. Engine no-emit compiler exit 0. API anonymous-route and anonymous-lead-sse returned 60 passes and 0 failures. See vc-guide-clean{engine,api}17.tap. The Python contract verifier passed by vacuity, policy check drift=0.
- D:/vc/.tmp/vc-scholar-clean17.json and vc-list-hi17.json and corresponding screenshots cover both test configurations in local visible Chrome at 375 and 1366 px with real widget and graph and synthetic inputs. Four of four showed all three scholarship links. All four Hindi follow-ups retained every item with no extra controls. Initial openings still require scrolling. The captures were scrolled. No hosted rerating or release.

### T-077 analyst salary follow-ups, 17 December 2026

Local scope is the guest v_j7a question and a single destination switch. The resolver formerly sent a question about studying in India when asked about pay. The changes at e083bcb8, 13ee5992 and 0d71572d use a job query for verified switches, preserve junior or senior level for retrieval and withhold the general benchmark for those levels. The figures are dated references for valid model-only replies after successful empty retrieval. Germany uses the [Federal Employment Agency Entgeltatlas](https://web.arbeitsagentur.de/entgeltatlas/beruf/138079?alter=1) 2025 occupational group including data analysts, described as full-time monthly gross pay. India uses [Indeed India](https://in.indeed.com/career/data-analyst/salaries) annual data from 459 salaries in job postings, updated 5 Dec 2026. Checked 17 Dec 2026.

The exact final commands in qa/manifests/analyst-pay.md returned 81 engine passes, engine no-emit compiler exit 0 and 60 API passes. See D:/vc/.tmp/vc-pay-c2{engine,api}17.tap. D:/vc/.tmp/vc-pay-c217.json and eight PNGs show correct search, link and currency in both countries on the two local test configurations at 375 and 1366 px. Answer starts still required scrolling.

**Release hold.** Independent cycle 2 A passed 206 synthetic probes. B reproduced an older salary topic reaching retrieval after an intervening rejection if the original occupation was partially masked. The latest complete question fails the general check and the benchmark stays hidden, but a masked query still contributes stale context. See qa/verdicts/analyst-pay.c2.a.md and .c2.b.md. Status STALLED at 6a2018f0. Owner decision requested. Do not route this change.

### T-077 routing and remaining gates, 17 December 2026

At 18:52 IST git ls-remote vidysea refs/heads/main returned 560339c5bd22424515a790c8513ec518039b4bbc. The read-only gcloud run services describe continued to show vidysea-prod-vc-00209-ham, tag gcpmongo, 100% of normal traffic. The awsmongo tag remained on 00206-vpq. The 19:00 IST check of the serving revision showed VC_GROUNDING set to gemini, anonymous enabled, a Knowledge Base base URL and an anonymous credential reference. G7 configuration is present. Its operational quality and per-answer grounding remain unproved. No service change.

At 19:13 IST the dedicated visible pre-prod tab still showed Login without Logout. T-25 to T-31 have no new signed-in evidence. Use two designated synthetic sign-ins, verified switch identity and the user-selected university form. Keep T-038 at its recorded checkpoint pending the owner decision. Never submit. The original 43 live-card skips, two placeholder skips and single live-model comparison retain their original disposition. Keep the 9e118864 workbook unchanged until the release and all four role runs are verified.

### T-077 Vidysea shortlist help, 17 December 2026

e3554de1 changed the guest site-help answer to give programme-level instructions for explicit questions about shortlisting here or on Vidysea. It uses the existing public University Finder link and explains the sign-in requirement and Shortlisted toggle. The local partner checkout at bac1ae6f confirms the login guard and programme action in UniversityDetails.tsx at lines 1065–1106 and the sidebar label in StudentPortalSidebar.tsx at line 53. This is guidance only.

D:/vc/.tmp/vc-short-red17.tap recorded two failures. vc-short-green17.tap recorded three passes. The exact eight-file engine command in qa/manifests/guest-shortlist-help.md passed 239 tests. TypeScript no-emit exited 0. The two downstream API files passed 60 tests with no skips. See vc-short-c0{engine,api}17.tap. In visible Chrome at 375 and 1366 px, the local overview, price follow-up and English, Hindi and Hinglish instructions returned 10 ok replies without account actions or KB reads. Links matched the approved University Finder URL. These synthetic tests used the real widget and graph with mock providers. Captures in vc-short17.json and PNGs were manually scrolled. The signed-in save and hosted case remain pending.

The initial review found common punctuation variants plus Hindi word order and Hinglish spelling could still fall through to a model. d0d46af7 fixes the complete how-to match without accepting a second request. The same command on that revision passed 239 engine and 60 API tests. TypeScript no-emit passed. See vc-short-c1{engine,api}17.tap. The fresh visible local Chrome run at both widths showed all six variants with the exact public link, toggle warning and no host action. First-line offsets of −130 to −222 px remain a failure. See vc-short-c117.json and 10 PNGs.

At 19:53 IST remote main still pointed to 560339c5. Revision 00209-ham retained 100% default traffic and the visible PathLynks pre-prod session still showed Login. The latest five local evidence sets (vc-cost-c217, vc-scholar-clean17, vc-list-hi17, vc-pay-c217 and vc-short-c117) contained 38 rendered turns and 38 corresponding PNGs at 375 and 1366 px. These results span builds and include failed features. Do not present them as 38 accepted cases.

Both independent checks passed at d0d46af7. See qa/verdicts/guest-shortlist-help.md and .b.md. At that same Git revision in packages/engine, `node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/understand.test.ts tests/fix-10dec-plg072-scholarship-pages.test.ts tests/reply-shape.test.ts tests/batch-4dec-d.test.ts` returned 119 passed, 0 failed and 0 skipped. Output in D:/vc/.tmp/vc-joined-local17.tap. This combined run of the four edited test files does not supersede the failed independent budget and salary probes. The release gate remains closed.

### T-077 Knowledge Base reader and recovery, 17 December 2026

At 20:01 and 20:12 IST a read-only configuration check of serving revision 00209-ham returned VC_KB_SOURCE=direct. At 20:12 the guest cache tenant setting was absent. At 20:19 remote main still pointed at 560339c5 and the default route still sent 100% to 00209-ham (9e118864). The designated PathLynks Chrome tab showed Login without Logout. No traffic, setting, account or remote code changed.

The API constructs the direct reader for both the guest and signed-in paths in apps/api/src/main.ts at 377, 405 and 430–432. The presence of the KB service URL and key references does not establish an HTTP request. The direct client has search and source metadata only. The API does not pass a named source list, so unlisted recordings remain restricted. Preserve that restriction. The reader uses the four collections in the approved VC read plan. It excludes reviewed transcripts, WhatsApp, withdrawn sources and incomplete publication attempts. It cannot use native-document revisions through this contract. Checked against D:/KnowledgeBase/docs/VC-DB-READ-CONTRACT.md sections 2–4 and local schemas at working checkout 6d781e85. The KB checkout has local edits. No live database query or corpus measurement was performed.

On a synthetic transcript, using the actual direct reader, student port, graph and a mock paraphrase, the plain question reached score 1. Leading or trailing please yielded 5/6 and the longer polite question 5/7, so all three fell below the full-match threshold. The plain form produced a cited answer. Partial evidence, withdrawn consent, a review and incomplete publication all yielded no sourced answer. The test used an in-memory collection fixture. It measures local behavior only.

The approved KB plan and its three candidate revisions 6a54f6d8, 4c950818 and 70f1c15e are preserved with all six rejection reports. Both final reviewers found imperatives promoted to full matches, for example "Please do the applications for me?" and "Please have my transcript ready?" This was a search relevance regression. The tests showed no disclosure or account mutation. No automatic third repair. In f71ebeaf the three files were restored to 7f4083f7. The polite question gap remains open. Recovery needs the owner under the original kb-courtesy manifest.

After restoration, git diff --exit-code 7f4083f7 -- mcp/university-kb/src/source-kind.ts mcp/university-kb/tests/kb-direct.test.ts mcp/university-kb/tests/student-port.test.ts returned 0. In packages/engine, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/country-kb-3dec.test.ts tests/claims-guard.test.ts returned 39 passed, 0 failed, 0 skipped. In mcp/university-kb, node ./node_modules/typescript/bin/tsc --noEmit --pretty false exited 0. The first restored node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/kb-direct.test.ts tests/student-port.test.ts tests/source-kind.test.ts returned 107 passed and one failure in the 40 ms HTTP fallback case. An isolated repeat with the identical command returned 108 passed, 0 failed and 0 skipped. Timing sensitivity remains possible. See D:/vc/.tmp/vc-kb-restored17.tap and vc-kb-restored-repeat17.tap.

The final visible local Chrome check vc-kb-restored17.json and 16 PNGs used both partner configurations at 375 and 1366 px with an in-memory transcript, a mock reply provider and the actual graph and widget. Eight ordinary replies displayed once, four polite variants abstained, and four withdrawn controls abstained. No hosted score change.

### T-077 duplicate answer text, 17 December 2026

The local mobile capture vc-kb-c017-pathlynks-preprod-375-3.png showed a KB answer duplicated in the message and claim row. At c24555c5 the widget now displays an exact matching paragraph once and keeps individual references, suffix text, profile facts, links and history. Distinct wording, live evidence and unverified claims retain separate rows. W2 received two independent PASS verdicts with seven tests each and separate baseline comparisons. See qa/verdicts/kb-claim-layout.md and qa/verdicts/kb-claim-layout.b.md. The KB restoration did not change those widget files.

In apps/widget, node --check src/vc-widget.js exited 0. The initial focused test reproduced the duplicate. The first broader check had a README heading failure and 11 browser skips. Restored the heading. With NODE_PATH set to D:/vc/node_modules/.pnpm/playwright@1.63.0/node_modules, node --test --test-reporter=tap --test-concurrency=1 tests/floater.test.js tests/chat-cards.test.js tests/request.test.js returned 404 passed, 0 failed, 0 skipped in vc-kb-widget-repeat17.tap. Those automated browser fixtures run headless. An additional README and answer-card check after removing the incidental final newline passed 4/4. The validator python contracts/verify_contracts.py returned PASS by vacuity. The policy check returned proportional-verification/2026-11-22.19 targets=2 drift=0.

Separate visible Chrome runs used the actual local widget at 375 and 1366 px for both partner configurations. D:/vc/.tmp/vc-kb-layout17.json covers 16 guest turns with synthetic direct data and mock providers. vc-kb-owned17.json covers 16 synthetic signed-in responses including multiple claims, warnings, near matches, links and history. Each has 16 screenshots. After the KB restoration the additional 16 guest checks above confirmed the widget improvement. The reply opening and actual hosted account isolation remain separate open gates. No application submitted, real account used, hosting change, production data access or score adjustment.

### T-077 PathLynks T-09 stream choice, 17 December 2026

At 2fcc3898529e4c5a2ee8c1bb993904ae1fa42c9d both general and grounded guidance prompts distinguish personal fit from an explicit comparison measure. For two school streams the requested answer links one practical activity to each alternative and asks one separate question about confidence without assuming ability. Model-only advice keeps the original confirmed-fact exception. The initial regression test failed as expected. The first checker pair caught PL-64 in cycle 0. Repair 1 restored the wording and included that exact case in the regression set.

In packages/engine, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/fix-13dec-signedin-followup-facts.test.ts returned 214 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false exited 0. In apps/api, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts returned 60 passed, 0 failed, 0 skipped. See D:/vc/.tmp/vc-kb-t09c117.tap and vc-kb-t09c1api17.tap. Earlier TF-5 timing failures reproduced on the baseline and first candidate and remain in qa/checkpoints/baseline-reds.md.

D:/vc/.tmp/vc-t09-c117.json and four PNGs record visible local Chrome at 375 and 1366 px. The real PathLynks guest graph and widget passed each question intact to the intended synthetic provider. All four answers displayed both activities and exactly one follow-up. The opening was 400, 556, 325 and 484 px above view before manual scrolling. This confirms prompt transport and rendering only. Live generation, automatic scrolling, both hosted sites and scores still require independent verification.

Independent checks A and B both passed cycle 1 with 22 passing tests each. B also ran six response safety and shape tests. See qa/verdicts/stream-fit-prompt.md and .b.md. No hosted release or score adjustment.

### T-077 PathLynks T-02 career exploration, 17 December 2026

At 7a1472464f751dcaff3fa19c965e6c95969fc74a the existing guidance instruction covers a student who wants to choose a school stream and mentions an interest without naming a stream or comparison measure. It asks for two possible streams, one activity for each and one question about that interest. It rules out ranking, assumed aptitude, eligibility and availability, and keeps the confirmed-memory exception. The change is limited to the first Career exploration question. The separate multi-turn T-08 decision and the scrolling issue remain open.

In packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-02: explore|T-09: both" tests/reply-shape.test.ts -> three missing-instruction failures before, then 3 passed, 0 failed, 0 skipped. See D:/vc/.tmp/vc-t02-{red,green}17.tap.

In packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-02: explore|PL-64|T-09: both|T-070|FU-3/FU-4|both guidance prompts" tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/fix-13dec-signedin-followup-facts.test.ts -> 24 passed, 0 failed, 0 skipped on the repeat after baseline comparison. First run 23 passed, T-070 timing failed. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. Logs D:/vc/.tmp/vc-t02-{focusnew,api}17.tap.
In packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/pl03-guest-list-followup.test.ts -> 245 passed, 1 failed (TF-5 timing), 0 skipped twice. Logs vc-t02-{engine,repeat}17.tap. No threshold changes or release waiver.
Timing: Same focused command on 5cf4bc9e returned 21 passed and T-070 timing failed. The classifier file alone via node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/student-classify.test.ts failed TF-5 on both 5cf4bc9e and candidate (68/69 each, compare + ?). On another run, 67/69 with compare + ! and 00045 chain too slow. With --test-name-pattern="^00045 live|TF-5|T-070 U1" 12 passed including 00045, TF-5 failed. Logs vc-t02-{focus,focusbase,classbase,class,classnew,timing}17.tap. No threshold change.

D:/vc/.tmp/vc-t02-interest17.json and four screenshots. Actual local guest graph and widget, synthetic providers, visible Chrome at 375 and 1366 px, original and paraphrase, grounded and model-only. Both alternatives and one question rendered, no host actions. Openings 375, 492, 262 and 400 px above view before manual scrolling. No hosted score. TypeScript, the anonymous API tests and the guest checks cannot establish production quality. The validator returned PASS by vacuity. The policy check returned proportional-verification/2026-11-22.19 targets=2 drift=0.

### T-077 T-02 verification repair, 17 December 2026

Cycle 0 received two FAIL verdicts. Both observed the intended prompt behavior, but T-070 failed independently. The API tests need temporary fixtures. The reviewers' read-only runners could not create them. The maker's separate writable run passed 60/60. The initial performance repair stopped repeated comparison scans and reused greeting processing only on rules accepting the same prefix. TF-5 then passed. T-070 still failed intermittently. The second approved change checks the existing grammatical prefix of the Know Your Chances route before evaluating exclusions. The thresholds and actual eligibility and destination rules are unchanged.

At 24c0487d80606d0de27016e470f6c55a59795b12, in packages/engine, node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="^00045 live|TF-5|T-070 U1" tests/student-classify.test.ts returned 13 passed and zero failed or skipped in each of three separate processes. Before repair, it returned 11 passed and two failed. See D:/vc/.tmp/vc-t02-repairred17.tap and vc-t02-navtime-{1,2,3}.tap.

Synthetic comparisons against vc-t02-routing-17.json and vc-t02-chances17.json matched 8,352 of 8,352 classifier cases across 15 routes and 3,440 of 3,440 admission cases on both the classifier and the individual route. These generated combinations include repeated questions. This tests equivalence. It does not score correctness or certify every route. An existing edge case remains. A newline before an excluded institution can change the admission route. The comparison preserved the baseline behavior and no hosted test established the final user-visible effect.

In packages/engine, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/pl03-guest-list-followup.test.ts tests/navigate.test.ts returned 305 passed, 0 failed and 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false exited 0. In apps/api, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts returned 60 passed, 0 failed and 0 skipped. D:/vc/.tmp/vc-t02-c1-proof17.txt records the source and test hashes before and after, output hashes and exits. The repair left the four synthetic replies unchanged in visible Chrome at 375 and 1366 px. See vc-t02-c1-chrome17.json and PNGs. The starts still needed manual scrolling.

### T-077 T-02 country query repair, 17 December 2026

Both cycle 1 reviewers verified the recorded source and API evidence. The targeted run failed on a separate 100 ms assertion for the 4,000-character country comparison in 00045. Both recorded FAIL. At 8a908e7a9e21fd4f295ef765ebfa1773cffe9b66, the existing per-question clause analysis checks residence and study cues once and remembers only allowlisted destination words seen in nonclosed clauses. The eight-step limit, exclusions, stricter guest gate, mark handling and thresholds remain in place. plClosedRoman normalizes the text, then skips the Devanagari rules when the script is absent. Country adjectives and whitespace still receive the same treatment.

From packages/engine, node --import tsx --test --test-reporter=tap --test-name-pattern="^00045 live" tests/student-classify.test.ts passed 1/1 even before the repair during the warm regression run. A separate node --import tsx --input-type=module probe timed the first pathlynksTopicQuery(chain) call on the same string with no warmup.

| Local first call | Run 1 ms | Run 2 ms | Run 3 ms |
|---|---:|---:|---:|
| Before | 232.526 | 229.811 | 222.173 |
| Per-question clause analysis | 151.418 | 152.268 | 161.708 |
| Plus script check | 43.169 | 44.918 | 45.439 |

D:/vc/.tmp/vc-t02-cold-{base,repaired,final}-{1,2,3}.log holds the measurements. Synthetic checks preserved all 3,474 queries with and without marks and corresponding guest gate decisions in vc-t02-country17.json. All 3,486 exact conversions in vc-t02-roman17.json matched. These are local measurements. The new equality checks cover Hindi, mixed text, full-width letters and country adjectives. A separate pre-existing word-boundary issue remains in qa/QUEUE.md under demonyms-followed-by-student.

In packages/engine, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/student-classify.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/pl03-guest-list-followup.test.ts tests/navigate.test.ts tests/pl34-closed-roman.test.ts returned 308 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false exited 0. In apps/api, node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts returned 60 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-t02-c2-proof17.txt records the hashes and exits. The visible local Chrome run vc-t02-c2-chrome17.json at both widths showed the original and paraphrased questions reaching both prompt paths intact, four answers and four separate questions. All four required manual scrolling. The contract validator returned PASS by vacuity. No remote release or score change.

Both reviewers independently verified the 10 source and fixture hashes and both TAP hashes. They reran the 35-case selection including the original country limit. Reviewer B passed 35/35. Reviewer A passed 34/35. The T-070 greeting timing check measured 24.46 ms against 20.76 ms and passed alone. The same test and input also failed on 5cf4bc9e. No waiver was applied. See qa/verdicts/stream-interest-prompt.c2.a.md and .c2.b.md. This unit is STALLED pending owner recovery. Do not publish this branch.

### T-077 scorecard retest map for the 17 December guest sample

The original workbook remains tied to 9e118864. The cases below are the Test log IDs. Local evidence covers only the changes described. The two passing rows still need regression checks on the next release.

| Cases | Evidence or open defect | Required hosted check |
|---|---|---|
| T-01, T-20, T-23 | Budget changes stalled at cycle 2. | Check named destination, tuition and living cost definitions, source dates and affordability on both screen sizes. |
| T-02, T-09 | See the stream-choice evidence above. | Check first replies with live models and verify later career topics don't inherit the wrong interest. |
| T-03, T-08 | Career list continuity and the reasoned first project remain open. | Compare only the listed careers on the same measure. Finish the design and computing case with a reasoned trial activity. |
| T-04 | A slower hosted retry returned 3/3 sign-in prompts. Local vc-retry17.json preserved the draft at both widths. | Verify the hosted cooldown, draft and deliberate retry after a natural limit. |
| T-05, T-16, T-21 | Local composer and list repairs cover part of the issue. | Verify Hindi throughout, formatting and consistent sourced financial evidence including alternatives. |
| T-06, T-19 | The two cases with both guest scores at least 9. | Retain the Career Library route and safe sign-in prompts. |
| T-07, T-10, T-11, T-22 | Duplicate cards and exact claim paragraphs reduced locally. The opening can still be hidden. | Verify reading position, substantive answer and controls before and after delayed content. |
| T-12, T-24 | Local comparison and English-preference changes require hosted evidence. | Check matched criteria and personal constraints for the two destinations. Verify that a reply on language leads to a reasoned next step. |
| T-13, T-15 | Application navigation and exam context plans need review recovery. | Keep the chat open, preserve Germany and degree, and keep Canada and both exams in the score follow-up. |
| T-14, T-18 | Scholarship and shortlist guidance passed scoped local checks. | Verify official links, eligibility, site pricing, and real shortlist instructions without acting as a guest. |
| T-17 | Analyst salary changes stalled at cycle 2. | Verify location, year, matched experience level, source and isolation from older topics. |
| T-25 through T-28 | Login visible. No verified test account pair. | Verify owned records, saved programmes, verified switch, history continuity and two-account isolation. |
| T-29 through T-31 | No signed-in evidence or designated acceptance form. | Save and correct a synthetic activity, shortlist, upload a synthetic document and save and reopen the named draft within 15 minutes. Never submit. |

At 22:04 IST the visible PathLynks tab showed Login. Remote main was 560339c5 and default traffic was 100% on 00209-ham. Keep the newer images off traffic. Require an isolated test target and verified rollback before releasing. No change to production data, service settings or traffic.

### Test release check on 18 December 2026

At 10:00 IST, `git ls-remote vidysea refs/heads/main` returned 560339c5bd22424515a790c8513ec518039b4bbc. Read-only Cloud Run service and revision checks in asia-south1 on vidysea-prod found the following.

| Service | Revision taking default traffic | Release consequence |
|---|---|---|
| vidysea-prod-vc | 00209-ham, 100%, gcpmongo | Commit 9e1188644a9409bf7f40b7b676e07a4304cbbae9. The awsmongo tag remains on 00206-vpq. Keep routing unchanged. |
| vc-api | 00008-lah, 100%, gcpmongo | Also has an awsmongo migration tag. No verified separate partner test identity or isolated database. |
| vc-demo | 00004-2w2, 100% | No partner configuration keys returned. Cannot establish an end-to-end test target. |

A build trigger still exists for the shared service. No push, new deployment, traffic change, database access, account action or application submission in this check. In visible Chrome both public test origins showed Login and no Logout, and loaded widget SHA-256 b8a9120ecccab764f272f3f4ef9fc091d8bebbe7e60ddc9559ce40dade7f8c59. No authenticated journey or independent hosted score change. The remaining user inputs include the two synthetic sign-ins, verified pairing, specific university form and owner recovery decisions.

### T-077 programme comparison, 18 December 2026

The T-12 input asked about a computer science master's in Canada and Australia for an Indian student. The hosted guest sample at 9e118864 scored 6.5 and 6.8. No change to these scores. Remote main stayed at 560339c5. Both visible test-site tabs showed Login and the earlier widget. Neither belonged to a confirmed signed-in synthetic pair.

At 605b5ff3 the shared guidance covered equivalent course structure, prior degree recognition and tuition, with a separate preference question. Independent A passed 16 scoped checks, verified all 24 hashes and reproduced the same five budget failures on base and candidate. B also passed 16 checks but failed three of four additional synthetic provider scenarios. Unsupported international tuition and recognition reached the student. See qa/verdicts/programme-comparison-guidance.c0.a.md and .c0.b.md.

The repair checks for relevant university pages from both destinations among the links eligible for display. For missing evidence the guarded guest reply replaces unsupported claims, the question, choices and source list with course checks and one question. It uses the available field and countries without unmasking words. Titles and URLs can establish subject and destination coverage only. They cannot verify individual fees, dates or recognition. Some legitimate sources will fail this conservative check. The hosted model and authenticated journeys have no new acceptance evidence.

From packages/engine, `node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-12:" tests/reply-shape.test.ts` produced 3 passes and 12 failures before repair. A later run with five extra field and country controls returned 16 passes and 4 failures. The final run returned 20 passes with zero failures or skips. See D:/vc/.tmp/vc-t12-c1-{red,aliasred,final}18.tap.

Visible Chrome in D:/vc/.tmp/vc-t12-c1-compare18.json used the local Vidysea widget, actual guest graph and synthetic providers. Four turns, at 375 and 1366 px, suppressed invented amounts, degree acceptance and a fictional campus prompt. One question appeared. The reply started 604 px above view on mobile and 529 or 528 px above on desktop. Screenshots show the result after manual scrolling. No hosted acceptance or release.

At ec6a4782, packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/fix-8dec-figures.test.ts tests/fix-10dec-plg014-rupee-range-rule.test.ts tests/fix-9dec-b31-exam-india.test.ts tests/fix-9dec-pl010-context.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/scope-advice-3dec.test.ts tests/pathlynks-tools.test.ts tests/answer-quality-2dec.test.ts tests/tool-catalog.test.ts tests/student-graph.test.ts tests/judge-fallback-8dec.test.ts tests/pl-guest-own-question.test.ts tests/grounding-stress-skip.test.ts tests/fix-13dec-r39-followup-safety.test.ts -> 648 passed, 5 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. python contracts/verify_contracts.py -> PASS by vacuity. See D:/vc/.tmp/vc-t12-c1-{engine,api}18.tap and vc-t12-c1-proof18.txt. The five test failures match the baseline case names. Six visible local Chrome turns in D:/vc/.tmp/vc-t12-c1-final18.json verified the repair with English, reordered English and masked Hindi. At 375 px, answer openings were 604, 604 and 315 pixels above view. At 1366 px, offsets were 529, 528 and 218 pixels above view. All required manual scrolling. No hosted result is inferred.

### T-077 comparison reference checks, 18 December 2026

Both cycle 1 reviewers rejected ec6a4782. Questions using CS or “differ” could bypass the comparison check. A bachelor's page could count for a master's comparison. Even a pair of matching programme pages left unsupported fees, blanket recognition claims and misleading follow-up options visible.

At 98ddce06 matched open degree comparisons use the guarded checklist and one separate question. VC discards generated prose, the model's question and chips even when it receives two programme URLs. References require a matching academic host, country, field and level. VC uses its own labels, keeps the model_knowledge designation and excludes other sources from this response. This deliberately accepts fewer references when only the provider's redirect is available. It cannot verify a student's qualifications, current fees or degree equivalence.

In packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-12:" tests/reply-shape.test.ts -> 19 passed, 31 failed including unverified claims, wrong degrees, chips and alternate phrasing. After repair 50 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-t12-c2-{red,first}18.tap.

packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/fix-8dec-figures.test.ts tests/fix-10dec-plg014-rupee-range-rule.test.ts tests/fix-9dec-b31-exam-india.test.ts tests/fix-9dec-pl010-context.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/scope-advice-3dec.test.ts tests/pathlynks-tools.test.ts tests/answer-quality-2dec.test.ts tests/tool-catalog.test.ts tests/student-graph.test.ts tests/judge-fallback-8dec.test.ts tests/pl-guest-own-question.test.ts tests/grounding-stress-skip.test.ts tests/fix-13dec-r39-followup-safety.test.ts -> 678 passed, 5 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. python contracts/verify_contracts.py -> PASS by vacuity. See D:/vc/.tmp/vc-t12-c2-{engine,api}18.tap and vc-t12-c2-proof18.txt.

D:/vc/.tmp/vc-t12-c2-final18.json and eight screenshots. Local visible Chrome 375 and 1366, actual widget and guest graph with synthetic adversarial web and model responses. All eight suppressed invented tuition, recognition claims and fictional campus, rendered one question and no host action. Both link controls kept academic references with model_knowledge. Manual scrolling still required. Reply openings were 315–604 px above view at 375 px and 218–529 px above view at 1366 px.

The T-03 plan requires a revision for signed-in isolation, exact financial analysis pair handling through the whole comparison path, duration paraphrases and legitimate ties. The detected error was the final reflection adding mathematics as an option while financial analysis and cryptography were omitted. Keep the recovery request tied to vc-shortlist-duration-plan18.

T-12 STALLED after both reviewers rejected cycle 2. One reproduced an unsupported comparison despite an explicit request to avoid picking a winner. Another did so with the wording “stack up against”. Both found postgraduate diplomas or certificates treated as master's references and unrelated preparation or deadline answers replaced. See qa/verdicts/programme-comparison-guidance.c2.a.md and .c2.b.md.

Local rollback 36863a9f restored graph.ts and reply-shape.test.ts to their state at 605b5ff3. The failed candidate, test cases and evidence remain in Git. Only the unaccepted prompt change remains on this branch. `git diff --exit-code 605b5ff3 HEAD -- packages/engine` returned 0 at the rollback. A synthetic `node --import tsx --input-type=module` probe with runStudentTurn printed “restored” for both the preparation and deadline questions on both answer paths, exit 0. The rollback leaves the original sourcing gap open. No third repair or release. Future work needs an owner decision and a way to verify claims against actual programme evidence beyond metadata.

### T-077 trial activity and hosted replay, 18 December 2026

Local commit 6de0ea76 changes what both guidance prompts request after a choice between two fields. They ask for a small project, a task in each field, a reason for trying both and one reflection question. Existing privacy rules continue to restrict the provider to the most recent eligible question. Earlier interests and answers were excluded.

packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="T-08:" tests/reply-shape.test.ts -> 4 missing-instruction failures before, then 4 passed, 0 failed, 0 skipped. D:/vc/.tmp/vc-t08-{red,green}18.tap.

packages/engine node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/reply-shape.test.ts tests/fu34-comparison-ask.test.ts tests/fix-13dec-r39-followup-safety.test.ts tests/fix-13dec-signedin-followup-facts.test.ts tests/followup-signedin-7dec.test.ts tests/grounding-stress-skip.test.ts tests/lang.test.ts tests/pl27-reply-lang.test.ts tests/scope-advice-3dec.test.ts tests/judge-fallback-8dec.test.ts tests/pl-guest-own-question.test.ts tests/pl03-guest-list-followup.test.ts -> 209 passed, 0 failed, 0 skipped. node ./node_modules/typescript/bin/tsc --noEmit --pretty false -> exit 0. apps/api node --import tsx --test --test-reporter=tap --test-concurrency=1 tests/anonymous-route.test.ts tests/anonymous-lead-sse.test.ts -> 60 passed, 0 failed, 0 skipped. python contracts/verify_contracts.py -> PASS by vacuity. D:/vc/.tmp/vc-t08-{engine,api}18.tap and vc-t08-proof18.txt. Existing five euro budget reds and T-12 release hold unchanged.

D:/vc/.tmp/vc-t08-recheck18.json and 4 PNGs at 375 and 1366 px in local visible Chrome. First two messages synthetic, final turn real guest graph with mock providers. Both pairs each showed a project and one question. Original design response started 514 and 400 px above view. Initial harness expected ok on the second pair. Rechecked no_sourced_answer with no links as observed before the edit. No hosted score. The original case uses design and computer science. The other pair is architecture and engineering. Neither a mock answer nor prompt delivery establishes that a hosted model obeys it.

The separate hosted replay used visible Chrome in fresh guest contexts. There was no release. Both sites still reproduced the problems described by the 17 December independent graders. At 1366 px the T-08 final answer asked about career direction again. The T-12 answer focused on work permits and residency. At 375 px T-08 asked about a career or stream again and T-12 led with immigration, work visas and weather. Neither width produced a small project or a like-for-like academic comparison. No scores were adjusted.

| Case | Viewport | Observed turn times in ms | Answer starts above the viewport in px |
|---|---|---|---|
| T-08 | 1366 | 4365, 3184, 3758 | 157, 350, 46 |
| T-08 | 375 | 3410, 3323, 4080 | 228, 577, 101 |
| T-12 | 1366 | 3552 | 494 |
| T-12 | 375 | 4930 | 822 |

D:/vc/.tmp/vc-guest18-recheck.txt and vc-guest18-mobile.txt contain the observations. See the matching vc-guest18-T08 and T12 PNGs and mobile variants. The initial multiline CLI attempt had a syntax error before any chat. The desktop output collector exited 1 after returning all four results and writing the screenshots. The mobile command completed with exit 0. These timings include browser polling and rendering.

Both T-08 independent reviewers passed the local prompt scope. Each independently reran 14 selected cases and verified 19 hashes. Reviewer A also passed 23 regression checks and B passed 14. See qa/verdicts/field-trial-guidance.md and .b.md.

Two additional public guest replays in visible Chrome at 375 and 1366 px used nine seconds between messages. T-04 returned a sign-in prompt on all six questions and showed no record. No throttle occurred, so the retry path remains unverified. In T-24 both widths dropped the original country pair on the second message and missed the next step on the third. See D:/vc/.tmp/vc-guest18-{desktop,mobile}-priority.txt and the T04 and T24 PNGs. In the four hosted cases there were 20 answers. All 14 substantive replies began above view and the six sign-in replies were visible. No new hosted scoring, no synthetic account pairing, no application submission.
